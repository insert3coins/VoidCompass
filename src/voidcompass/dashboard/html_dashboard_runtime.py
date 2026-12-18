"""Lifecycle bridge between the Python application and HTML command deck."""

from __future__ import annotations

import atexit
import importlib.util
import logging
import os
from pathlib import Path
import queue
import re
import subprocess
import sys
import threading
import time

from voidcompass.dashboard.html_dashboard_host import HOST_RELAUNCH_EXIT_CODE
from voidcompass.dashboard.html_dashboard_server import HtmlDashboardServer
from voidcompass.core.diagnostic_logs import (
    LOG_ARCHIVE_LIMIT, application_base_dir, log_clock, prepare_log, resolve_log_path,
)
from voidcompass.core import earlier_install, loopback, onboarding, splash, themes
from voidcompass.core.platform_support import application_dir
from voidcompass.core.paths import resource_path, source_launcher_path


# A WebView2 start failure is usually transient (a runtime update in progress,
# or the previous session's browser still releasing its profile folder).
_HOST_RELAUNCH_LIMIT = 2

_GEOMETRY_RE = re.compile(
    r"^(?P<width>\d+)x(?P<height>\d+)(?P<x>[+-]-?\d+)?(?P<y>[+-]-?\d+)?$"
)


def _resource_path(relative_path):
    return resource_path(relative_path)


def _geometry_payload(value, physical=False):
    """The deck window's saved geometry. ``physical`` marks one saved in real
    screen pixels by the host (5.5.1.4); older saves are pywebview's own."""
    match = _GEOMETRY_RE.fullmatch(str(value or ""))
    if not match:
        return {"width": 1440, "height": 900, "x": None, "y": None, "physical": False}
    payload = {
        "width": max(980, int(match.group("width"))),
        "height": max(680, int(match.group("height"))),
        "x": None,
        "y": None,
        "physical": bool(physical),
    }
    for key in ("x", "y"):
        raw = match.group(key)
        if raw:
            try:
                payload[key] = int(raw)
            except ValueError:
                pass
    return payload


SPLASH_LIMIT_MS = 30000


class StartupPresentation:
    """Reference to the browser-owned boot presentation."""
    def __init__(self, runtime):
        self._voidcompass_boot = runtime


class HtmlDashboardRuntime:
    """Own the private server, native WebView2 window and command queue."""

    def __init__(self, root, config, app_version):
        self.root = root
        self.config = config
        self.app_version = str(app_version)
        self.app = None
        self.process = None
        self._closing_process = None
        self._disposed = False
        self._commands = queue.SimpleQueue()
        self._command_job = None
        self._command_pump_last_tick = time.monotonic()
        # The host process starting does not mean its boot page has painted.
        self._ready_emitted = False
        self._host_watchdog_job = None
        self._host_exit_seen_at = 0.0
        self._host_relaunches = 0
        self._host_log = None
        self._host_log_lock = threading.Lock()
        theme_name, palette = themes.resolve_theme(
            config.get("ui_theme_name"), config.get("ui_custom_themes") or {},
        )
        theme_names = list(themes.BUILTIN_THEMES)
        theme_names.extend(
            name for name in (config.get("ui_custom_themes") or {})
            if name not in theme_names
        )
        self._latest_app_model = {
            "theme": {
                "name": theme_name,
                "palette": palette,
                "available": theme_names,
                "skin": themes.theme_skin(theme_name, config.get("ui_custom_themes")),
            },
        }
        self._commissioning_callback = None
        self._commissioning_session = 0
        self._onboarding = {"active": False, "session": 0}
        self._boot = {
            "active": True,
            "status": "INITIALISING FLIGHT COMPUTER",
            "detail": "Starting the private command deck",
            "progress": 0.06,
        }
        geometry = _geometry_payload(
            config.get("dashboard_window_geometry") or config.get("main_geometry"),
            physical=bool(config.get("dashboard_window_physical", False)),
        )
        host_state = {
            **geometry,
            "title": f"VOID COMPASS // v{self.app_version}",
            "storage_path": str(application_base_dir() / "webview" / "dashboard"),
            "background": "#070b10",
        }
        self.window_geometry = geometry
        browser_data = application_base_dir() / "webview"
        self.server = HtmlDashboardServer(
            _resource_path(Path("web") / "dashboard"),
            image_root=_resource_path(Path("assets") / "images"),
            games_root=_resource_path(Path("web") / "games"),
            gamecard_root=_resource_path(Path("assets") / "gamecards"),
            command_callback=self._receive_command,
            host_state=host_state,
            on_asset_error=self._write_host_log,
            port=loopback.remembered_port(browser_data, "dashboard"),
        )
        loopback.remember_port(browser_data, "dashboard", self.server.port)
        self._open_host_log()
        self.splash = StartupPresentation(self)
        # Should the deck never draw, the splash goes anyway.
        try:
            self.root.call_later(SPLASH_LIMIT_MS, splash.close)
        except Exception:
            pass
        self._publish()
        self._launch()
        self._schedule_host_watchdog()
        atexit.register(self._force_process_exit)

    @staticmethod
    def supported():
        return bool(os.name == "nt" and importlib.util.find_spec("webview") is not None)

    def _open_host_log(self):
        try:
            path = prepare_log(
                resolve_log_path("html_dashboard_host.log"),
                keep=LOG_ARCHIVE_LIMIT,
            )
            self._host_log = open(path, "ab", buffering=0)
            self._write_host_log(
                f"\n=== Void Compass HTML dashboard host // {time.strftime('%Y-%m-%d %H:%M:%S')} ==="
            )
        except Exception:
            self._host_log = None

    def _write_host_log(self, message):
        handle = self._host_log
        if handle is None:
            return
        try:
            text = str(message or "")
            # Time-stamp entries (not the session banner) so a slow or dead
            # page can be lined up against the runtime trace.
            if text.strip() and not text.lstrip().startswith("==="):
                text = f"{log_clock()} {text}"
            payload = (text + "\n").encode("utf-8", "replace")
            with self._host_log_lock:
                handle.write(payload)
        except Exception:
            pass

    def _launch(self):
        if not self.supported():
            raise RuntimeError("The HTML dashboard requires Windows WebView2/pywebview")
        if getattr(sys, "frozen", False):
            command = [sys.executable, "--html-dashboard-host", self.server.url]
            cwd = str(Path(sys.executable).resolve().parent)
        else:
            entry = source_launcher_path()
            command = [sys.executable, str(entry), "--html-dashboard-host", self.server.url]
            cwd = str(entry.parent)
        kwargs = {
            "cwd": cwd,
            "stdin": subprocess.DEVNULL,
            "stdout": self._host_log or subprocess.DEVNULL,
            "stderr": subprocess.STDOUT if self._host_log else subprocess.DEVNULL,
            "close_fds": True,
        }
        if os.name == "nt":
            kwargs["creationflags"] = subprocess.CREATE_NO_WINDOW
        self.process = subprocess.Popen(command, **kwargs)

    def attach_app(self, app):
        self.app = app
        self._schedule_command_pump()
        self.publish_app(app.html_dashboard_snapshot())

    def begin_commissioning(self, config, callback):
        """Present first-run/setup commissioning entirely inside WebView2."""
        # Setup (first run, or run again from Settings) shows the boot screen
        # on purpose, so it may bring it back after startup finished.
        self._boot_finished = False
        self._commissioning_session += 1
        self._commissioning_callback = callback
        custom = (config or {}).get("ui_custom_themes")
        custom = custom if isinstance(custom, dict) else {}
        theme_name, _palette = themes.resolve_theme((config or {}).get("ui_theme_name"), custom)
        # Every theme the setup screen can preview, by name.
        palettes = {name: dict(palette) for name, palette in themes.BUILTIN_THEMES.items()}
        palettes.update({name: themes.normalize_theme(palette) for name, palette in custom.items()
                         if name not in palettes and isinstance(palette, dict)})
        self._onboarding = {
            "active": True,
            "session": self._commissioning_session,
            "theme": theme_name,
            "themes": palettes,
            "probe": None,
            "journal_path": str((config or {}).get("journal_path") or "")[:2048],
            "adaptive_command_enabled": bool(
                (config or {}).get("adaptive_command_enabled", True)
            ),
            "overlay_enabled": bool((config or {}).get("overlay_enabled", True)),
            "overlay_mouse_passthrough": bool(
                (config or {}).get("overlay_mouse_passthrough", True)
            ),
            "error": "",
            "submitting": False,
            # 5.9.1: the folder used before, when this one is new (earlier_install), and bringing it over.
            "earlier": None,
            "bringing": None,
        }
        self._boot.update({
            "active": True,
            "status": "FIRST COMMISSIONING",
            "detail": "Connect the local Frontier journal and initialise the flight deck",
            "progress": 0.10,
        })
        self._publish()
        self._schedule_command_pump()
        self._probe_journals(self._onboarding["journal_path"])
        self._look_for_earlier()
        return True

    def _earlier_folder(self):
        return earlier_install.offer(application_dir())

    def _look_for_earlier(self):
        """A new folder: find the one used before, off the UI thread (a remembered folder can be on a slow drive)."""
        session = self._onboarding.get("session")

        def work():
            try:
                earlier = self._earlier_folder()
            except Exception:
                logging.exception("Looking for an earlier Void Compass folder failed")
                earlier = None

            def done():
                if self._disposed or not earlier or self._onboarding.get("session") != session:
                    return
                self._onboarding["earlier"] = earlier
                self._publish()

            try:
                self.root.call_later(0, done)
            except Exception:
                done()

        threading.Thread(target=work, name="setup-earlier-folder", daemon=True).start()

    def _bring_over(self, path):
        """BRING IT ALL OVER: copy the earlier folder's data in, then start as that folder would have."""
        earlier = self._onboarding.get("earlier") or {}
        bringing = self._onboarding.get("bringing") or {}
        if bringing.get("running") or self._onboarding.get("submitting") or not earlier.get("path") \
                or os.path.normcase(str(path or "")) != os.path.normcase(str(earlier["path"])):
            return False
        source = str(earlier["path"])
        self._onboarding["bringing"] = {"running": True, "percent": 0, "error": ""}
        self._publish()
        shown = {"at": 0.0}

        def progress(done_bytes, total_bytes):
            percent = int(done_bytes * 100 / total_bytes) if total_bytes else 100
            now = time.monotonic()
            if now - shown["at"] < 0.25 and percent < 100:
                return
            shown["at"] = now

            def show():
                current = self._onboarding.get("bringing")
                if isinstance(current, dict) and current.get("running"):
                    current["percent"] = percent
                    self._publish()

            try:
                self.root.call_later(0, show)
            except Exception:
                pass

        def work():
            error = ""
            try:
                earlier_install.bring_over(source, application_dir(), progress)
            except Exception as exc:
                logging.exception("Bringing the earlier folder over failed")
                error = str(exc)[:300] or type(exc).__name__

            def done():
                if self._disposed:
                    return
                if error:
                    self._onboarding["bringing"] = {"running": False, "percent": 0, "error": error}
                    self._publish()
                    return
                self._onboarding.update(bringing={"running": False, "percent": 100, "error": "", "done": True},
                                        active=False)
                callback = self._commissioning_callback
                self._commissioning_callback = None
                self._publish()
                if callable(callback):
                    callback({"brought_over": source})

            try:
                self.root.call_later(0, done)
            except Exception:
                done()

        threading.Thread(target=work, name="setup-bring-over", daemon=True).start()
        return True

    def _probe_journals(self, path):
        """Check a journal folder off the UI thread; the newest request wins."""
        self._probe_seq = getattr(self, "_probe_seq", 0) + 1
        seq = self._probe_seq
        self._onboarding["probing"] = True
        self._publish()

        def work():
            try:
                probe = onboarding.probe_journal_folder(path)
            except Exception as exc:
                probe = {"path": str(path or ""), "status": "invalid", "message": f"The folder could not be checked: {exc}"}

            def done():
                if self._disposed or seq != self._probe_seq or not self._onboarding.get("active"):
                    return
                self._onboarding.update(probe=probe, probing=False)
                self._publish()

            try:
                self.root.call_later(0, done)
            except Exception:
                done()

        threading.Thread(target=work, name="setup-journal-probe", daemon=True).start()

    def set_runtime_status(self, status, detail="", progress=None, events=None):
        if getattr(self, "_boot_finished", False):
            # Startup already handed over (5.5.3.4). A late progress report
            # (the journal replay reaching its tail after the startup timeout
            # went live without it) must not turn the boot screen back on: the
            # deck refuses a booting snapshot once it has gone live, so it
            # froze on its last state for the rest of the session.
            return
        self._boot.update({
            "active": True,
            "status": str(status or "PREPARING COMMAND DECK"),
            "detail": str(detail or ""),
        })
        if progress is not None:
            try:
                self._boot["progress"] = max(0.0, min(1.0, float(progress)))
            except (TypeError, ValueError):
                pass
        if events is not None:
            # Journal events restored so far; the boot screen's watcher takes
            # each batch in as it arrives.
            try:
                self._boot["events"] = max(0, int(events))
            except (TypeError, ValueError):
                pass
        self._publish()

    def stop(self):
        self._boot_finished = True
        self._onboarding["active"] = False
        self._boot.update({
            "active": False,
            "status": "VOID COMPASS LIVE",
            "detail": "Local flight deck is ready",
            "progress": 1.0,
        })
        self._publish()

    def publish_app(self, model):
        self._latest_app_model = dict(model or {})
        self._publish()

    @property
    def origin(self):
        return self.server.origin

    def allow_frame_source(self, origin):
        return self.server.allow_frame_source(origin)

    def _boot_snapshot(self):
        app = getattr(self, "app", None)
        config = getattr(app, "config", None) or getattr(self, "config", {})
        pending = bool(getattr(app, "_startup_history_pending", set()))
        offline = bool(getattr(app, "_startup_journal_offline", False))
        journal_live = bool(getattr(app, "_startup_live_tail_ready", False)) and not offline
        overlay_runtime = getattr(getattr(self, "root", None), "_voidcompass_html_overlay_runtime", None)
        surfaces = list(getattr(overlay_runtime, "surfaces", {}).keys())
        server = getattr(overlay_runtime, "server", None)
        ready = sum(bool(server.is_ready(key) and server.rendered_revision(key) >= 0) for key in surfaces) if server else 0
        return {
            **self._boot,
            "commander": str(config.get("active_commander_name") or "")[:120],
            "eye": "hal" if config.get("heartbeat_eye_color") == "hal" else "theme",
            # 5.7.4: the boot screen presents the commander's selected companion.
            "companion": self._boot_companion(config),
            "journal_live": journal_live,
            # Where you last were, for the painted galaxy behind it (6.0.1); none until the journal says.
            "at": self._boot_position(app),
            "overlays_ready": ready,
            "overlays_total": len(surfaces),
            "systems": {
                "profile": "ready" if app else "working",
                "survey": ("background" if getattr(app, "_startup_history_handoff_bypassed", False) else "working") if pending else "ready" if app else "waiting",
                "journal": "cached" if offline else "ready" if journal_live else "working" if app else "waiting",
                "cockpit": ("ready" if ready == len(surfaces) else "working") if surfaces else "off" if app else "waiting",
            },
        }

    @staticmethod
    def _boot_position(app):
        coords = getattr(app, "current_coords", None)
        try:
            x, y, z = (float(value) for value in coords)
        except (TypeError, ValueError):
            return None
        return [round(x, 2), round(y, 2), round(z, 2)]

    @staticmethod
    def _boot_companion(config):
        from voidcompass.core import companions
        try:
            options = companions.display_options(config or {})
        except Exception:
            return {"identity": "watcher", "name": "The Watcher"}
        return {"identity": options["companion_identity"], "name": options["companion_name"],
                "accent": options["companion_accent"], "motion": bool(options["companion_motion"]),
                "focus": str(options["companion_focus"] or "tracking"),
                "liveliness": str(options["companion_liveliness"] or "standard")}

    def _publish(self):
        payload = dict(self._latest_app_model)
        payload.setdefault("app", {})
        payload["app"] = {
            "name": "Void Compass",
            "version": self.app_version,
            **dict(payload.get("app") or {}),
        }
        payload["boot"] = self._boot_snapshot()
        payload["onboarding"] = dict(self._onboarding)
        payload["transport"] = {"renderer": "webview2", "private": True}
        payload["watcher_renderer_logging"] = getattr(self, "config", {}).get("watcher_renderer_logging") is True
        # Mirror the presentation gate into the native host channel. The host
        # can release a stale browser curtain even if its long-poll client was
        # delayed during the final journal/overlay handoff.
        self.server.update_host_state({
            "boot_active": bool(self._boot.get("active")),
            "onboarding_active": bool(self._onboarding.get("active")),
        })
        # Settings > Appearance > Command deck scale: the host zooms WebView2.
        zoom = (payload.get("ui") or {}).get("zoom_percent")
        if zoom is not None:
            self.server.set_host_value("zoom_percent", zoom)
        self.server.publish(payload)

    def _receive_command(self, payload):
        action = str((payload or {}).get("action") or "").strip().casefold()
        if action == "watcher_renderer":
            if self.config.get("watcher_renderer_logging") is not True:
                return False
            from voidcompass.core.watcher_renderer_diagnostics import record
            surface = str(payload.get("surface") or "")
            return surface in {"boot", "dashboard"} and record(surface, str(payload.get("renderer") or ""), str(payload.get("reason") or ""))
        if action == "client_error":
            message = str(payload.get("message") or "unknown renderer error")[:2000]
            source = str(payload.get("source") or "dashboard-js")[:160]
            self._write_host_log(f"[renderer:{source}] {message}")
            return True
        if action == "window_geometry":
            try:
                width = max(980, int(payload.get("width") or 0))
                height = max(680, int(payload.get("height") or 0))
                x = int(payload.get("x") or 0)
                y = int(payload.get("y") or 0)
            except (TypeError, ValueError):
                return False
            self.window_geometry = {"width": width, "height": height, "x": x, "y": y,
                                    "physical": bool(payload.get("physical"))}
            return True
        if action == "popout_geometry":
            # A popped-out page's window, moved or resized (5.7.8).
            page = str(payload.get("page") or "")[:40]
            try:
                rect = {key: int(payload.get(key)) for key in ("x", "y", "width", "height")}
            except (TypeError, ValueError):
                return False
            save = getattr(self.app, "_save_popout_geometry", None)
            if not page or not callable(save):
                return False
            try:
                self.root.call_later(0, lambda: save(page, rect))
            except Exception:
                return False
            return True
        if action == "window_closed":
            try:
                self.root.call_later(0, self._close_from_window)
            except Exception:
                pass
            return True
        if action in {"boot_presented", "boot_handoff_complete"}:
            self._commands.put(dict(payload))
            return True
        if action == "music_levels":
            # The visualizer's levels arrive many times a second; they are
            # kept for the music overlay here, not queued behind app work.
            music = self.app.features.get("music") if self.app is not None else None
            receive = getattr(music, "receive_levels", None)
            return bool(callable(receive) and receive(payload))
        if action not in {
            "open", "copy_next", "set_auto_copy", "set_theme", "rebuild_cache",
            "open_screenshots", "open_journal", "open_postcards", "open_logs", "open_sounds", "quit",
            "page_changed", "overlay_studio", "workspace", "music",
            "set_flight_log_mode",
            "set_exploration_doctrine", "save_dashboard_layout",
            "refresh_galnet", "clear_galnet_cache",
            "check_updates", "install_update", "restart_to_update",
            "save_page_layout", "reset_page_layout",
            "add_codex_objective", "open_codex_atlas",
            "onboarding_submit", "onboarding_cancel", "onboarding_probe", "onboarding_bring_over",
        }:
            return False
        self._commands.put(dict(payload))
        return True

    def _close_from_window(self):
        if self._disposed:
            return
        app = self.app
        if app is not None:
            app.on_close()
        else:
            try:
                self.root.close()
            except Exception:
                pass

    def _schedule_command_pump(self):
        if self._disposed or self._command_job is not None:
            return
        try:
            self._command_job = self.root.call_later(40, self._drain_commands)
        except Exception:
            self._command_job = None

    def _schedule_host_watchdog(self):
        if self._disposed or self._host_watchdog_job is not None:
            return
        try:
            self._host_watchdog_job = self.root.call_later(500, self._check_host_process)
        except Exception:
            self._host_watchdog_job = None

    def _check_host_process(self):
        self._host_watchdog_job = None
        if self._disposed:
            return
        process = self.process
        if process is None or process.poll() is not None:
            exit_code = process.poll() if process is not None else None
            if exit_code == HOST_RELAUNCH_EXIT_CODE and self._relaunch_host():
                self._schedule_host_watchdog()
                return
            # A normal window close posts its command immediately before the
            # host exits. Give the application loop one turn to consume that command before
            # treating an unannounced exit as a renderer failure.
            now = time.monotonic()
            if not self._host_exit_seen_at:
                self._host_exit_seen_at = now
                self._schedule_host_watchdog()
                return
            if now - self._host_exit_seen_at < 0.45:
                self._schedule_host_watchdog()
                return
            if exit_code == 0:
                # The host only exits 0 once its window has closed: a normal close
                # whose message didn't arrive. Close quietly, as the message would have.
                self._write_host_log("HTML command-deck window closed (exit 0, no close message)")
                logging.info("HTML command-deck host exited 0 without its close message; closing normally")
                self._close_from_window()
                return
            self._write_host_log(
                f"HTML command-deck host exited unexpectedly (code {exit_code})"
            )
            logging.error(
                "HTML command-deck host exited unexpectedly (code %s)", exit_code,
            )
            try:
                from voidcompass.core.native_services import messagebox

                messagebox.showerror(
                    "Void Compass",
                    "The HTML command deck closed unexpectedly. Void Compass "
                    "will now close so its profile state remains consistent.",
                    parent=self.root,
                )
            except Exception:
                pass
            self._close_from_window()
            return
        self._host_exit_seen_at = 0.0
        # A delayed or cancelled application callback can leave a
        # stale job id behind while the HTML deck continues accepting commands.
        # Recover the pump here so page changes and live settings never remain
        # queued until the next application restart.
        if time.monotonic() - self._command_pump_last_tick > 1.5:
            stale_job, self._command_job = self._command_job, None
            if stale_job is not None:
                try:
                    self.root.cancel(stale_job)
                except Exception:
                    pass
            self._schedule_command_pump()
        self._schedule_host_watchdog()

    def _relaunch_host(self):
        """Start a new host after its WebView2 failed to start, a few times."""
        if self._disposed or self._host_relaunches >= _HOST_RELAUNCH_LIMIT:
            return False
        self._host_relaunches += 1
        self._host_exit_seen_at = 0.0
        self._write_host_log(
            "Dashboard WebView2 failed to start; relaunching the host "
            f"({self._host_relaunches}/{_HOST_RELAUNCH_LIMIT})"
        )
        try:
            self._launch()
        except Exception as exc:
            self._write_host_log(f"Dashboard host relaunch failed: {type(exc).__name__}: {exc}")
            return False
        return True

    def _drain_commands(self):
        self._command_job = None
        self._command_pump_last_tick = time.monotonic()
        try:
            app = self.app
            for _index in range(24):
                try:
                    payload = self._commands.get_nowait()
                except queue.Empty:
                    break
                action = str(payload.get("action") or "").strip().casefold()
                try:
                    if action == "boot_presented":
                        self._ready_emitted = True
                        # The boot screen (or setup) is up: the splash a double-click put up goes.
                        splash.close()
                        self._write_host_log("Browser boot frame presented")
                        if app is not None:
                            app._maybe_complete_startup_presentation()
                    elif action == "boot_handoff_complete":
                        if app is not None and not self._boot.get("active"):
                            self._write_host_log("Browser dashboard handoff complete")
                            app._complete_startup_overlay_handoff()
                    elif action in {"onboarding_submit", "onboarding_cancel", "onboarding_probe", "onboarding_bring_over"}:
                        self._handle_commissioning_command(payload)
                    elif app is not None:
                        app.handle_html_dashboard_command(payload)
                except Exception as exc:
                    logging.exception("HTML dashboard command failed: %s", action)
                    self._write_host_log(
                        f"[command:{action or 'unknown'}] "
                        f"{type(exc).__name__}: {exc}"
                    )
        finally:
            self._command_pump_last_tick = time.monotonic()
            self._schedule_command_pump()

    def _handle_commissioning_command(self, payload):
        if not self._onboarding.get("active"):
            return False
        action = str(payload.get("action") or "").strip().casefold()
        if action == "onboarding_cancel":
            self._close_from_window()
            return True
        if action == "onboarding_probe":
            self._probe_journals(str(payload.get("journal_path") or "").strip()[:2048])
            return True
        if action == "onboarding_bring_over":
            return self._bring_over(str(payload.get("path") or "")[:2048])
        if action != "onboarding_submit" or self._onboarding.get("submitting") \
                or (self._onboarding.get("bringing") or {}).get("running"):
            return False

        journal_path = str(payload.get("journal_path") or "").strip()[:2048]
        if journal_path and not os.path.isabs(journal_path):
            self._onboarding["error"] = (
                "Use the full journal-folder path, such as C:\\Users\\…\\Elite Dangerous."
            )
            self._publish()
            return False
        values = {
            "journal_path": journal_path,
            "adaptive_command_enabled": bool(
                payload.get("adaptive_command_enabled", True)
            ),
            "overlay_enabled": bool(payload.get("overlay_enabled", True)),
            "overlay_mouse_passthrough": bool(
                payload.get("overlay_mouse_passthrough", True)
            ),
            "onboarding_complete": True,
        }
        theme = str(payload.get("ui_theme_name") or "")
        palettes = self._onboarding.get("themes") or {}
        if theme in palettes:
            values["ui_theme_name"] = theme
            # The boot screen that follows wears the chosen theme too.
            self._latest_app_model["theme"] = {
                **dict(self._latest_app_model.get("theme") or {}), "name": theme, "palette": dict(palettes[theme]),
            }
        self._onboarding.update({
            "submitting": True,
            "error": "",
        })
        self._boot.update({
            "status": "COMMISSIONING FLIGHT DECK",
            "detail": "Saving the local profile and preparing journal recovery",
            "progress": 0.15,
        })
        self._publish()

        def complete():
            if self._disposed:
                return
            self._onboarding["active"] = False
            callback = self._commissioning_callback
            self._commissioning_callback = None
            self._publish()
            if callable(callback):
                callback(values)

        try:
            self.root.call_later(280, complete)
        except Exception:
            complete()
        return True

    def geometry_string(self):
        geometry = self.window_geometry or {}
        try:
            return (
                f"{int(geometry['width'])}x{int(geometry['height'])}"
                f"{int(geometry['x']):+d}{int(geometry['y']):+d}"
            )
        except (KeyError, TypeError, ValueError):
            return ""

    def geometry_is_physical(self):
        return bool((self.window_geometry or {}).get("physical"))

    def apply_profile_geometry(self, value, physical=False):
        geometry = _geometry_payload(value, physical=physical)
        self.window_geometry = geometry
        self.server.update_host_state(geometry)
        return True

    def dispose(self):
        if self._disposed:
            return
        self._disposed = True
        if self._command_job is not None:
            try:
                self.root.cancel(self._command_job)
            except Exception:
                pass
            self._command_job = None
        if self._host_watchdog_job is not None:
            try:
                self.root.cancel(self._host_watchdog_job)
            except Exception:
                pass
            self._host_watchdog_job = None
        self.server.request_shutdown()
        process = self.process
        self.process = None
        self._closing_process = process
        threading.Thread(
            target=self._finish_dispose,
            args=(process,),
            name="html-dashboard-dispose",
            daemon=True,
        ).start()

    def _finish_dispose(self, process):
        try:
            if process is not None and process.poll() is None:
                try:
                    process.wait(timeout=1.2)
                except subprocess.TimeoutExpired:
                    process.terminate()
                    try:
                        process.wait(timeout=0.3)
                    except subprocess.TimeoutExpired:
                        process.kill()
        except Exception:
            try:
                if process is not None and process.poll() is None:
                    process.kill()
            except Exception:
                pass
        finally:
            self._closing_process = None
            self.server.stop()
            handle = self._host_log
            self._host_log = None
            if handle is not None:
                try:
                    handle.close()
                except Exception:
                    pass

    def _force_process_exit(self):
        process = self.process or self._closing_process
        try:
            if process is not None and process.poll() is None:
                process.kill()
        except Exception:
            pass
