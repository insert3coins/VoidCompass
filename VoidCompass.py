"""Source and PyInstaller entry point for Void Compass."""

from pathlib import Path
import sys


PROJECT_ROOT = Path(__file__).resolve().parent
SRC_ROOT = PROJECT_ROOT / "src"
if str(SRC_ROOT) not in sys.path:
    sys.path.insert(0, str(SRC_ROOT))


def _dispatch():
    # The new release's exe swapping itself in (in-app update): no windows,
    # no instance lock; the app it replaces is closing.
    if "--finish-update" in sys.argv:
        from voidcompass.core.updater import finish_update

        flag_index = sys.argv.index("--finish-update")
        return finish_update(sys.argv[flag_index + 1:])
    # Before any window or screen metric, in every process (app, deck host,
    # overlay host): overlay positions are screen pixels everywhere.
    from voidcompass.core.display_scale import enable_per_monitor_dpi

    enable_per_monitor_dpi()
    # 6.0.1: the splash a double-click puts up belongs to the app's own first
    # process; the deck's and the overlays' (more copies of this exe) have none.
    from voidcompass.core import splash

    if any(flag in sys.argv for flag in ("--html-overlay-host", "--html-dashboard-host")):
        splash.close()
    else:
        splash.quiet_children()
    if "--html-overlay-host" in sys.argv:
        from voidcompass.overlays.html_overlay_host import main

        flag_index = sys.argv.index("--html-overlay-host")
        return main(sys.argv[flag_index + 1:])
    if "--html-dashboard-host" in sys.argv:
        from voidcompass.dashboard.html_dashboard_host import main

        flag_index = sys.argv.index("--html-dashboard-host")
        return main(sys.argv[flag_index + 1:])

    from voidcompass.app import main

    return main()


if __name__ == "__main__":
    raise SystemExit(_dispatch())
