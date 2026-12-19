import os
import sys

# HTML cockpit overlays share a separate WinForms/WebView2 message loop.
# Dispatch it before importing backend modules or acquiring the primary
# Void Compass instance lock. PyInstaller retains this direct import for the
# one-file helper invocation used by the frozen executable.
if __name__ == "__main__" and "--html-overlay-host" in sys.argv:
    from voidcompass.overlays.html_overlay_host import main as _run_html_overlay_host

    _flag_index = sys.argv.index("--html-overlay-host")
    raise SystemExit(_run_html_overlay_host(sys.argv[_flag_index + 1:]))

# The main HTML command deck owns a normal taskbar window and therefore runs
# in its own WebView2 message loop independently of the Python application event loop.
if __name__ == "__main__" and "--html-dashboard-host" in sys.argv:
    from voidcompass.dashboard.html_dashboard_host import main as _run_html_dashboard_host

    _flag_index = sys.argv.index("--html-dashboard-host")
    raise SystemExit(_run_html_dashboard_host(sys.argv[_flag_index + 1:]))

from voidcompass.core.application_runtime import ApplicationRuntime
from voidcompass.core.native_services import messagebox
import logging
import atexit
import tempfile
import time
from voidcompass.core import app_backups, crash_reporter, earlier_install, profile_backups
from voidcompass.core.config import PROFILE_DIR, load_config, rename_commander_profile, resolve_commander_profile, save_config
from voidcompass.dashboard.dashboard import MainDashboard
from voidcompass.core.journal_watcher import JournalWatcher
from voidcompass.core.onboarding import should_show as should_show_onboarding
from voidcompass.core.platform_support import application_dir
from voidcompass.dashboard.html_dashboard_runtime import HtmlDashboardRuntime
from voidcompass.core.version import APP_VERSION
from voidcompass.core import debug_tap

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
# The live debugger's view of the log (tools/debug), kept in memory only.
debug_tap.install()

_INSTANCE_LOCK_FILE = None


def _lock_file(lock_file, unlock=False):
    """Acquire or release the platform-native non-blocking process lock."""
    if os.name == "nt":
        import msvcrt
        lock_file.seek(0)
        mode = msvcrt.LK_UNLCK if unlock else msvcrt.LK_NBLCK
        msvcrt.locking(lock_file.fileno(), mode, 1)
        return
    import fcntl
    operation = fcntl.LOCK_UN if unlock else (fcntl.LOCK_EX | fcntl.LOCK_NB)
    fcntl.flock(lock_file.fileno(), operation)

def acquire_single_instance_lock(wait_s=0.0):
    """The one Void Compass on this PC. ``wait_s``: how long to wait for one that's closing (its backup on close
    keeps the lock for a moment after its windows have gone)."""
    global _INSTANCE_LOCK_FILE
    lock_path = os.path.join(tempfile.gettempdir(), "void_compass.instance.lock")
    lock_file = open(lock_path, "a+")
    deadline = time.monotonic() + wait_s
    while True:
        try:
            _lock_file(lock_file)
            _INSTANCE_LOCK_FILE = lock_file
            return True
        except OSError:
            if time.monotonic() >= deadline:
                lock_file.close()
                return False
            time.sleep(0.25)

def release_single_instance_lock():
    global _INSTANCE_LOCK_FILE
    if _INSTANCE_LOCK_FILE is None:
        return
    try:
        _lock_file(_INSTANCE_LOCK_FILE, unlock=True)
    except OSError:
        pass
    try:
        _INSTANCE_LOCK_FILE.close()
    except OSError:
        pass
    _INSTANCE_LOCK_FILE = None

def main():
    startup_config = load_config()
    crash_reporting_enabled = bool(startup_config.get("crash_reporting_enabled", True))
    if crash_reporting_enabled:
        crash_reporter.install()
    if not acquire_single_instance_lock(wait_s=15.0):
        logging.warning("Void Compass is already running. Exiting duplicate instance.")
        sys.exit(0)
    atexit.register(release_single_instance_lock)
    if crash_reporting_enabled:
        atexit.register(crash_reporter.close)
    # A RESTORE asked for goes back before anything opens the profiles, and only once this is the one Void Compass
    # running: a commander's profile (the Profile page), then a whole backup (Settings › Diagnostics & recovery).
    restored = False
    try:
        restored = profile_backups.apply_pending_restore(PROFILE_DIR) is not None
    except Exception:
        logging.exception("The profile restore failed")
    if app_backups.supported():
        restored = app_backups.apply_pending_restore() is not None or restored
    if restored:
        startup_config = load_config()
    if app_backups.supported():
        # This folder, for a new version unzipped somewhere else to find (earlier_install).
        try:
            earlier_install.record(application_dir(), APP_VERSION)
        except Exception:
            logging.debug("This folder wasn't noted for later installs", exc_info=True)

    dashboard_runtime = None
    try:
        root = ApplicationRuntime()
        if crash_reporting_enabled:
            crash_reporter.install_runtime(root)
        root._voidcompass_startup_presentation_held = True
        root._voidcompass_first_commissioning = False
        if not HtmlDashboardRuntime.supported():
            messagebox.showerror("Void Compass", "Void Compass requires Windows WebView2 and pywebview.")
            root.close()
            return
        dashboard_runtime = HtmlDashboardRuntime(root, startup_config, APP_VERSION)
        root._voidcompass_html_dashboard_runtime = dashboard_runtime

        def launch_dashboard(splash):
            try:
                root._voidcompass_startup_splash = splash
                boot = getattr(splash, "_voidcompass_boot", None)
                if boot is not None:
                    boot.set_runtime_status(
                        "BUILDING DASHBOARD CORE",
                        "Loading profile, databases and flight systems",
                        0.18,
                    )

                app = MainDashboard(root)
                # Retain an explicit reference for the callback-driven startup
                # path; application callbacks alone should not own the application.
                root._voidcompass_app = app
                if dashboard_runtime is not None:
                    app.start_html_dashboard_bridge()
                # Withdraw and remember intended overlay visibility before
                # update_idletasks is allowed to process any pending maps.
                app._hold_startup_presentation()
                app._startup_boot_update(
                    "RESTORING JOURNAL HISTORY",
                    "Catching cached exploration records up to the live tail",
                    0.46,
                )
                # Flush final geometry while the root is still hidden. This
                # prevents the default Tk size from flashing before the
                # dashboard receives its saved dimensions.

                return True
            except BaseException:
                if crash_reporting_enabled:
                    crash_reporter.log_exception(*sys.exc_info(), source="startup")
                try:
                    root.close()
                except RuntimeError:
                    pass
                raise

        startup_splash = dashboard_runtime.splash

        def commissioning_complete(values):
            if values.get("brought_over"):
                # Everything came over from the folder used before (earlier_install): its settings, commanders and
                # crew, setup done long ago. The deck starts as after an update, not as a first run.
                startup_config.clear()
                startup_config.update(load_config())
                dashboard_runtime.set_runtime_status(
                    "WELCOME BACK",
                    "Your commanders, crew and settings came over; bringing the cockpit online",
                    0.17,
                )
                root.call_later(120, lambda: launch_dashboard(startup_splash))
                return
            startup_config.update(values)
            detected = JournalWatcher.detect_latest_commander(
                startup_config.get("journal_path")
            )
            if detected:
                name = detected.get("commander") or "Unknown Commander"
                fid = detected.get("fid") or ""
                key, previous = resolve_commander_profile(startup_config, name, fid)
                if previous:
                    rename_commander_profile(startup_config, key, name, previous)
                profile = startup_config.setdefault("commander_profiles", {}).setdefault(
                    key, {},
                )
                profile.update({"commander_name": name, "fid": fid})
                startup_config.update({
                    "active_commander_profile": key,
                    "active_commander_name": name,
                    "active_commander_fid": fid,
                })
            save_config(startup_config)
            # 5.8.7: the features that became plugins, there to turn on (off, and only on this first run).
            try:
                from voidcompass.plugins.starters import install_starters
                install_starters()
            except Exception:
                logging.exception("Plugins: the first run's plugins weren't copied in")
            root._voidcompass_first_commissioning = True
            dashboard_runtime.set_runtime_status(
                "PROFILE VAULT COMMISSIONED",
                "Local settings saved; bringing the exploration core online",
                0.17,
            )
            root.call_later(120, lambda: launch_dashboard(startup_splash))

        def begin_startup():
            # The event loop is already live before either presented startup
            # path begins, keeping WebView2 motion and form input responsive
            # while the Python state engine performs synchronous construction.
            if should_show_onboarding(startup_config):
                dashboard_runtime.begin_commissioning(
                    startup_config, commissioning_complete,
                )
            else:
                launch_dashboard(startup_splash)

        root.call_later(0, begin_startup)
        root.run()
        crash_reporter.stop_watching()
        # Closed as asked (not a crash): everything is written by now, so this is the moment for the backup.
        app = getattr(root, "_voidcompass_app", None)
        if app is not None and getattr(app, "_closing", False):
            app_backups.backup_on_close(getattr(app, "config", None))
    except BaseException:
        if crash_reporting_enabled:
            crash_reporter.log_exception(*sys.exc_info(), source="main")
        raise
    finally:
        if dashboard_runtime is not None:
            try:
                dashboard_runtime.dispose()
            except Exception:
                pass


if __name__ == "__main__":
    main()
