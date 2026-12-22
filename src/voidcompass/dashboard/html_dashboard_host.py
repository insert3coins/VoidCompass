"""Native pywebview host for the Void Compass command deck."""

from __future__ import annotations

import json
import os
from pathlib import Path
import sys
import threading
import time
import traceback
from urllib.parse import parse_qs, quote, urlparse
from urllib.request import build_opener, ProxyHandler, Request


_OPENER = build_opener(ProxyHandler({}))
_BOOT_RECOVERY_DELAY_S = 7.0  # Browser owns the 5 s hold and 720 ms fade.
_BOOT_RECOVERY_RETRY_S = 1.0
# Navigation errors show no error document (see webview_bootstrap), so a failed
# or stillborn page would otherwise stay an empty window for the whole session.
_PAGE_RETRY_DELAYS_S = (0.5, 1.5, 3.0, 6.0)
_PAGE_START_TIMEOUT_S = 3.0  # A live client polls the API before load completes.
# WebView2 cannot retry a failed start in-process; ask the parent for a new host.
HOST_RELAUNCH_EXIT_CODE = 75
# A renderer that dies again within this long of its last reload is left for
# the page recovery to handle, rather than reloaded in a tight loop.
_RENDERER_RELOAD_GAP_S = 10.0
# OBS's Application Audio Capture records a program and its process tree, but
# Windows does not count WebView2's separate audio process as part of ours:
# capturing Void Compass recorded silence while music played. With Chromium's
# audio service kept inside the WebView2 browser process, the same capture
# hears it (both measured with a WASAPI process-loopback capture). The
# variable replaces pywebview's own browser arguments rather than adding to
# them, so it carries pywebview's ElasticOverscroll setting as well; Chromium
# honours only one --disable-features.
# The deck is this app's own page, so its music may start without a click in
# the window first: a hotkey can start it, and a page that reloads mid-song
# (a lost renderer) can carry on playing.
DASHBOARD_BROWSER_ARGUMENTS = (
    "--disable-features=ElasticOverscroll,AudioServiceOutOfProcess "
    "--autoplay-policy=no-user-gesture-required"
)
# 6.0.1: watching the page's requests also had the browser keep the text of every reply, in case a tool asked to read
# one. The deck's updates come several a second, so its page grew by about 40 MB a minute. Nothing here reads them.
NETWORK_WATCH = '{"maxTotalBufferSize":0,"maxResourceBufferSize":0}'


def configure_browser_arguments(environ=None):
    """Set the command deck's WebView2 arguments before WebView2 starts."""
    environ = os.environ if environ is None else environ
    environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = DASHBOARD_BROWSER_ARGUMENTS


def _request_json(url, payload=None, timeout=2.0):
    body = None
    headers = {}
    method = "GET"
    if payload is not None:
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        headers["Content-Type"] = "application/json"
        method = "POST"
    request = Request(url, data=body, headers=headers, method=method)
    with _OPENER.open(request, timeout=timeout) as response:
        return json.loads(response.read() or b"{}")


def _native_rect(hwnd):
    """The window's rectangle in real screen pixels, or None."""
    if not hwnd or os.name != "nt":
        return None
    import ctypes
    from ctypes import wintypes

    rect = wintypes.RECT()
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    user32.GetWindowRect.argtypes = (ctypes.c_void_p, ctypes.POINTER(wintypes.RECT))
    if not user32.GetWindowRect(ctypes.c_void_p(hwnd), ctypes.byref(rect)):
        return None
    return {"x": int(rect.left), "y": int(rect.top),
            "width": int(rect.right - rect.left), "height": int(rect.bottom - rect.top)}


def _set_native_rect(hwnd, x, y, width, height):
    """Place the window at a rectangle in real screen pixels.

    Done twice: moving onto a monitor with other scaling makes Windows
    rescale the window for that monitor; the second call lands on the same
    monitor and sets the exact size back.
    """
    if not hwnd or os.name != "nt":
        return False
    import ctypes

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    user32.SetWindowPos.argtypes = (ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int, ctypes.c_int,
                                    ctypes.c_int, ctypes.c_int, ctypes.c_uint)
    flags = 0x0004 | 0x0010  # SWP_NOZORDER | SWP_NOACTIVATE
    ok = False
    for _ in range(2):
        ok = bool(user32.SetWindowPos(ctypes.c_void_p(hwnd), None, int(x), int(y), int(width), int(height), flags))
    return ok


def _on_a_monitor(rect):
    """Whether a saved rectangle still lands on a connected monitor."""
    if not rect or os.name != "nt":
        return False
    import ctypes
    from ctypes import wintypes

    area = wintypes.RECT(int(rect["x"]), int(rect["y"]), int(rect["x"] + rect["width"]), int(rect["y"] + rect["height"]))
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    user32.MonitorFromRect.argtypes = (ctypes.POINTER(wintypes.RECT), wintypes.DWORD)
    user32.MonitorFromRect.restype = ctypes.c_void_p
    return bool(user32.MonitorFromRect(ctypes.byref(area), 0))   # MONITOR_DEFAULTTONULL


class _PopOutWindow:
    """5.7.8: a popped-out page's window remembers where you put it, as the
    deck's own window does (real screen pixels, read back from Windows)."""

    def __init__(self, host, page, rect):
        self.host, self.page, self.rect = host, page, rect
        self.hwnd = 0
        self.timer = None
        self.lock = threading.Lock()

    def attach(self, window):
        """The window exists (pywebview builds a later window before it
        returns, so before_show has been and gone): find its handle, put it
        where it was, then show it."""
        try:
            handle = window.native.Handle
            self.hwnd = int(handle.ToInt64() if hasattr(handle, "ToInt64") else handle)
        except Exception:
            self.hwnd = 0
        if self.hwnd and _on_a_monitor(self.rect):
            _set_native_rect(self.hwnd, self.rect["x"], self.rect["y"], self.rect["width"], self.rect["height"])
        window.events.moved += self.changed
        window.events.resized += self.changed
        window.events.closed += self.closed
        window.show()

    def changed(self, *_args):
        rect = _native_rect(self.hwnd)
        if not rect or rect["x"] <= -30000 or rect["y"] <= -30000:
            return   # minimized: keep the last real place
        with self.lock:
            self.rect = rect
            if self.timer is not None:
                self.timer.cancel()
            self.timer = threading.Timer(0.4, self.save)
            self.timer.daemon = True
            self.timer.start()

    def save(self):
        with self.lock:
            self.timer = None
            rect = dict(self.rect or {})
        if {"x", "y", "width", "height"}.issubset(rect):
            self.host.post("popout_geometry", page=self.page, **rect)

    def closed(self):
        with self.lock:
            timer, self.timer = self.timer, None
        if timer is not None:
            timer.cancel()
        self.save()


class DashboardHost:
    def __init__(self, dashboard_url):
        self.dashboard_url = dashboard_url
        parsed = urlparse(str(dashboard_url))
        self.origin = f"{parsed.scheme}://{parsed.netloc}"
        self.token = (parse_qs(parsed.query).get("token") or [""])[0]
        self.dashboard_url = dashboard_url
        self.window = None
        self.closing_from_backend = False
        # pywebview runs the closed handler on a thread of its own; the process
        # waits for it so its last posts (geometry, window_closed) aren't cut off.
        self.closed_done = threading.Event()
        self._geometry = {}
        self._geometry_lock = threading.Lock()
        self._geometry_timer = None
        # The deck's geometry in real screen pixels, read from the window
        # itself. pywebview reports and restores it divided and multiplied by
        # different monitors' scaling, which put the window in the wrong place
        # on mixed-scaling setups.
        self._hwnd = 0
        self._physical_rect = None
        self.host_revision = -1
        self.monitor_failures = 0
        self.boot_released = False
        self.boot_release_started_at = 0.0
        self._last_boot_recovery_at = 0.0
        self.page_requests_mark = 0
        self.page_started = False
        self.page_retries = 0
        self.page_reloaded_at = 0.0
        self.page_gave_up = False
        self.relaunch_requested = False
        self.renderer_reloads = 0
        self._renderer_reload_at = -_RENDERER_RELOAD_GAP_S
        # Pocket Deck's window on this PC (6.0.1), one at a time, and whether it's been opened with the app.
        self.pocket = None
        self.pocket_started = False

    def open_pocket(self, rect=None):
        """Pocket Deck in a window of its own, for a second monitor: where it was last put, or brought forward if it's
        open already."""
        import webview
        if self.pocket is not None:
            try:
                self.pocket.restore()
                self.pocket.show()
                return True
            except Exception:
                self.pocket = None
        try:
            rect = {key: int(rect[key]) for key in ("x", "y", "width", "height")} if isinstance(rect, dict) else None
        except (KeyError, TypeError, ValueError):
            rect = None
        api = PocketWindowApi()
        window = webview.create_window("Void Compass · Pocket Deck", f"{self.origin}/pocket/?token={quote(self.token)}", js_api=api,
                                       width=1500, height=820, min_size=(420, 480), background_color="#070b10", hidden=True)
        if window is None:
            return False
        api._window = window
        self.pocket = window

        def gone():
            self.pocket = None
        window.events.closed += gone
        _PopOutWindow(self, "pocket-deck", rect).attach(window)
        return True

    def url(self, path):
        return f"{self.origin}{path}?token={quote(self.token)}"

    def host_state(self):
        return _request_json(self.url("/api/host"), timeout=3.0)

    def post(self, action, **payload):
        try:
            return _request_json(
                self.url("/api/command"),
                {"action": action, **payload},
                timeout=1.0,
            )
        except Exception:
            return {}

    def before_show(self, window):
        """On the UI thread, after the window exists and before it first
        shows: remember its handle and put it at its saved real rectangle."""
        try:
            handle = window.native.Handle
            self._hwnd = int(handle.ToInt64() if hasattr(handle, "ToInt64") else handle)
        except Exception:
            self._hwnd = 0
        rect = self._physical_rect
        if self._hwnd and rect:
            _set_native_rect(self._hwnd, rect["x"], rect["y"], rect["width"], rect["height"])

    def _record_native_geometry(self):
        rect = _native_rect(self._hwnd)
        if not rect:
            return False
        if rect["x"] <= -30000 or rect["y"] <= -30000:
            # Minimized windows sit at -32000: keep the last real position.
            return True
        with self._geometry_lock:
            self._geometry.update(rect, physical=True)
        return True

    def moved(self, x, y):
        if not self._record_native_geometry():
            with self._geometry_lock:
                self._geometry.update({"x": int(x), "y": int(y)})
        self._schedule_geometry_post()

    def resized(self, width, height):
        if not self._record_native_geometry():
            with self._geometry_lock:
                self._geometry.update({"width": int(width), "height": int(height)})
        self._schedule_geometry_post()

    def _schedule_geometry_post(self):
        """Coalesce the high-rate WebView move/resize event stream."""
        with self._geometry_lock:
            timer = self._geometry_timer
            if timer is not None:
                timer.cancel()
            timer = threading.Timer(0.16, self._post_geometry)
            timer.daemon = True
            self._geometry_timer = timer
            timer.start()

    def _post_geometry(self):
        required = {"x", "y", "width", "height"}
        with self._geometry_lock:
            self._geometry_timer = None
            geometry = dict(self._geometry)
        if required.issubset(geometry):
            self.post("window_geometry", **geometry)

    def closed(self):
        try:
            with self._geometry_lock:
                timer = self._geometry_timer
                self._geometry_timer = None
                geometry = dict(self._geometry)
            if timer is not None:
                timer.cancel()
            # Where the window was goes first: the close saves settings.
            if {"x", "y", "width", "height"}.issubset(geometry):
                self.post("window_geometry", **geometry)
            if not self.closing_from_backend and not self.relaunch_requested:
                self.post("window_closed")
        finally:
            self.closed_done.set()
            # Its window goes with the deck's: while one is open this process stays up (6.0.1).
            pocket, self.pocket = self.pocket, None
            if pocket is not None:
                try:
                    pocket.destroy()
                except Exception:
                    pass

    def _service_boot_release(self, boot_active, onboarding_active, now):
        """Nudge a stalled client after its own handoff window; never paint it."""
        if boot_active or onboarding_active:
            self.boot_released = False
            self.boot_release_started_at = 0.0
            self._last_boot_recovery_at = 0.0
            return
        if self.boot_released:
            return
        if not self.boot_release_started_at:
            self.boot_release_started_at = now
            return
        if now - self.boot_release_started_at < _BOOT_RECOVERY_DELAY_S:
            return
        if now - self._last_boot_recovery_at < _BOOT_RECOVERY_RETRY_S:
            return
        self._last_boot_recovery_at = now
        status = self.window.evaluate_js(
            "(()=>{const boot=document.getElementById('boot');"
            "if(document.body.classList.contains('ready')&&(!boot||boot.hidden))return 'ready';"
            "window.dispatchEvent(new Event('voidcompass:boot-recover'));"
            "return 'pending';})()"
        )
        if status == "ready":
            self.boot_released = True
            print("HTML dashboard boot release guard settled", flush=True)

    def _service_page_recovery(self, page_requests, now):
        """Reload a page that failed or never started its client.

        Returns True when WebView2 itself failed and only a new host can help.
        """
        window = self.window
        if getattr(window, "_voidcompass_renderer_failed", False):
            if not self.relaunch_requested:
                self.relaunch_requested = True
                print("Dashboard WebView2 failed to start; requesting a new host", flush=True)
            return True
        if page_requests > self.page_requests_mark:
            self.page_requests_mark = page_requests
            if not self.page_started and self.page_retries:
                print(f"Dashboard page recovered after {self.page_retries} reload(s)", flush=True)
            self.page_started = True
            return False
        if self.page_started or self.page_gave_up:
            return False
        completed_at = float(getattr(window, "_voidcompass_navigation_completed_at", 0.0) or 0.0)
        if completed_at <= self.page_reloaded_at:
            return False  # The current load is still in flight.
        if getattr(window, "_voidcompass_navigation_failed", False):
            reason = "failed to load"
            wait = _PAGE_RETRY_DELAYS_S[min(self.page_retries, len(_PAGE_RETRY_DELAYS_S) - 1)]
        else:
            reason = "loaded without starting its client"
            wait = _PAGE_START_TIMEOUT_S
        if now - completed_at < wait:
            return False
        if self.page_retries >= len(_PAGE_RETRY_DELAYS_S):
            self.page_gave_up = True
            print(f"Dashboard page {reason}; giving up after {self.page_retries} reloads", flush=True)
            return False
        self.page_retries += 1
        self.page_reloaded_at = now
        window._voidcompass_navigation_failed = False
        print(f"Dashboard page {reason}; reloading ({self.page_retries})", flush=True)
        window.load_url(f"{self.dashboard_url}&host_retry={self.page_retries}")
        return False

    def after_ready(self, webview_control):
        """Attach the host's WebView2 listeners once the core exists."""
        self._webview_control = webview_control
        self.watch_network(webview_control)
        self.watch_process(webview_control)

    def apply_zoom(self, percent):
        """Zoom the deck the way Ctrl+ does in Edge: the page lays out at the
        new size, crisp, with canvases and the mouse kept right (CSS zoom
        would blur the orrery and the atlas and shift their clicks).
        Settings > Appearance > Command deck scale."""
        control = getattr(self, "_webview_control", None)
        try:
            percent = max(75, min(200, int(percent)))
        except (TypeError, ValueError):
            return False
        if control is None or percent == getattr(self, "_zoom_applied", None):
            return False
        try:
            from System import Action

            def set_zoom():
                control.ZoomFactor = percent / 100.0

            control.BeginInvoke(Action(set_zoom))
            self._zoom_applied = percent
            return True
        except Exception as exc:
            print(f"Dashboard zoom failed: {type(exc).__name__}: {exc}", flush=True)
            return False

    def watch_process(self, webview_control):
        """Log every lost WebView2 process, and bring the deck back from one.

        A dead renderer leaves the window blank and logs nothing, while the
        backend and the overlays carry on; only the page needs to come back,
        so the page is reloaded (music resumes paused, as on any reload). A
        lost browser process takes WebView2 with it: the monitor then asks
        for a new host, as for a WebView2 that never started.
        """
        core = getattr(webview_control, "CoreWebView2", None)
        if core is None:
            return False

        def failed(_sender, args):
            try:
                kind = str(getattr(args, "ProcessFailedKind", "") or "UnknownProcessExited")
                reason = str(getattr(args, "Reason", "") or "no reason given")
                print(f"Dashboard WebView2 {kind} ({reason}, exit code "
                      f"{getattr(args, 'ExitCode', '?')})", flush=True)
                if kind == "BrowserProcessExited":
                    if self.window is not None:
                        self.window._voidcompass_renderer_failed = True
                    return
                # A frame's renderer (the Galactic Atlas) takes only its frame.
                if kind not in {"RenderProcessExited", "RenderProcessUnresponsive"}:
                    return
                now = time.monotonic()
                if now - self._renderer_reload_at < _RENDERER_RELOAD_GAP_S:
                    print("Dashboard renderer lost again straight after a reload; "
                          "leaving it to page recovery", flush=True)
                    return
                self._renderer_reload_at = now
                self.renderer_reloads += 1
                print(f"Dashboard renderer lost; reloading the page ({self.renderer_reloads})", flush=True)
                core.Reload()
            except Exception as exc:
                print(f"Dashboard process watch failed: {type(exc).__name__}", flush=True)

        core.ProcessFailed += failed
        # pythonnet delegates must outlive this call.
        self._process_handler = failed
        return True

    def watch_network(self, webview_control):
        """Log each failed page request with Chromium's own error code.

        Some launches lose a burst of the deck's files in its first second.
        The page can only see that a file failed; the DevTools network events
        say why (refused, reset, aborted...), which is what this records.
        """
        core = getattr(webview_control, "CoreWebView2", None)
        if core is None:
            return False
        urls = {}

        def payload(args):
            return json.loads(str(args.ParameterObjectAsJson or "{}"))

        def remember(_sender, args):
            try:
                data = payload(args)
                urls[data.get("requestId")] = str((data.get("request") or {}).get("url") or "")
                while len(urls) > 500:
                    urls.pop(next(iter(urls)))
            except Exception:
                pass

        def finished(_sender, args):
            try:
                urls.pop(payload(args).get("requestId"), None)
            except Exception:
                pass

        def failed(_sender, args):
            try:
                data = payload(args)
                path = urlparse(urls.pop(data.get("requestId"), "")).path or "?"
                canceled = bool(data.get("canceled"))
                if canceled and path.startswith("/api/"):
                    return  # A long-poll ended by a reload or close.
                detail = str(data.get("errorText") or "unknown error")
                if canceled:
                    detail += " (canceled)"
                if data.get("blockedReason"):
                    detail += f" (blocked: {data['blockedReason']})"
                print(f"Dashboard request failed: {path} {detail}", flush=True)
            except Exception:
                pass

        handlers = (
            ("Network.requestWillBeSent", remember),
            ("Network.loadingFinished", finished),
            ("Network.loadingFailed", failed),
        )
        for event, handler in handlers:
            core.GetDevToolsProtocolEventReceiver(event).DevToolsProtocolEventReceived += handler
        # pythonnet delegates must outlive this call.
        self._network_handlers = handlers
        core.CallDevToolsProtocolMethodAsync("Network.enable", NETWORK_WATCH)
        return True

    def monitor(self):
        while self.window is not None:
            try:
                state = _request_json(self.url("/api/host"), timeout=2.0)
                if state.get("closing"):
                    self.closing_from_backend = True
                    self.window.destroy()
                    return
                self.monitor_failures = 0
                if self._service_page_recovery(
                    int(state.get("page_requests") or 0), time.monotonic(),
                ):
                    self.window.destroy()
                    return
                if state.get("zoom_percent") is not None:
                    self.apply_zoom(state.get("zoom_percent"))
                boot_active = bool(state.get("boot_active", True))
                onboarding_active = bool(state.get("onboarding_active", False))
                # Only a running client can answer the release nudge; a page
                # that never started belongs to the recovery above.
                if self.page_started:
                    self._service_boot_release(
                        boot_active, onboarding_active, time.monotonic(),
                    )
                # 6.0.1: Pocket Deck's window comes back with the app, once the deck itself is up.
                if state.get("pocket_window") is not None and self.page_started and not boot_active and not onboarding_active \
                        and not self.pocket_started:
                    self.pocket_started = True
                    self.open_pocket(state.get("pocket_window"))
                host_revision = int(state.get("host_revision") or 0)
                if host_revision != self.host_revision:
                    self.host_revision = host_revision
                    width = max(980, int(state.get("width") or self._geometry.get("width") or 1440))
                    height = max(680, int(state.get("height") or self._geometry.get("height") or 900))
                    x, y = state.get("x"), state.get("y")
                    if state.get("physical") and self._hwnd and x is not None and y is not None:
                        _set_native_rect(self._hwnd, int(x), int(y), width, height)
                    else:
                        self.window.resize(width, height)
                        if x is not None and y is not None:
                            self.window.move(int(x), int(y))
            except Exception as exc:
                # Cache rebuilds and security software can briefly delay a
                # loopback response. Require a sustained outage before
                # treating the Python backend as gone.
                self.monitor_failures += 1
                if self.monitor_failures < 8:
                    time.sleep(0.35)
                    continue
                print(
                    f"Dashboard backend monitor failed {self.monitor_failures} times: {exc}",
                    file=sys.stderr,
                )
                self.closing_from_backend = True
                try:
                    self.window.destroy()
                except Exception:
                    pass
                return
            time.sleep(0.35)


class PocketWindowApi:
    """What Pocket Deck's window on this PC may ask of it (6.0.1): the whole screen, and back."""

    __slots__ = ("_window",)

    def __init__(self):
        self._window = None

    def full_screen(self):
        if self._window is None:
            return False
        self._window.toggle_fullscreen()
        return True


class DashboardApi:
    """Small native capability surface exposed only to bundled dashboard JS."""

    __slots__ = ("_host",)

    def __init__(self, host):
        # pywebview recursively walks every public attribute on a JS API object.
        # Keeping the native host private prevents it from descending through
        # window.native.AccessibilityObject and exhausting Python's recursion
        # limit before the dashboard can finish its startup handoff.
        self._host = host

    def pop_out(self, page, rect=None):
        """5.7.8: a page in a window of its own, for a second monitor, where
        that page's window was last put (``rect``: the deck's saved one)."""
        import re as _re
        import webview
        page = str(page or "")
        if not _re.fullmatch(r"[a-z][a-z0-9-]{1,39}", page):
            return False
        if page == "pocket-deck":
            return self._host.open_pocket(rect)
        try:
            rect = {key: int(rect[key]) for key in ("x", "y", "width", "height")} if isinstance(rect, dict) else None
        except (KeyError, TypeError, ValueError):
            rect = None
        if rect and (rect["width"] < 400 or rect["height"] < 300):
            rect = None
        url = self._host.dashboard_url
        url += ("&" if "?" in url else "?") + f"solo=1&page={page}"
        keeper = _PopOutWindow(self._host, page, rect)
        # The Focused Log is made for a small window beside the game.
        small = page == "focused-log"
        window = webview.create_window(f"Void Compass · {page.replace('-', ' ').title()}", url, js_api=self,
                                       width=820 if small else 1400, height=680 if small else 900,
                                       min_size=(480, 420) if small else (720, 480), background_color="#070b10",
                                       text_select=True, hidden=True)
        if window is None:
            return False
        keeper.attach(window)
        return True

    def choose_journal_folder(self):
        return self.choose_folder()

    def choose_replay_file(self):
        window = self._host.window
        if window is None:
            return ''
        import webview
        selected = window.create_file_dialog(webview.FileDialog.SAVE,
            save_filename='VoidCompass-Replay.html', file_types=('Interactive HTML (*.html)',))
        return str(selected[0]) if selected else ''

    def choose_music_files(self):
        """Pick audio files for a playlist, several at once, from anywhere."""
        window = self._host.window
        if window is None:
            return []
        try:
            import webview

            selected = window.create_file_dialog(
                webview.FileDialog.OPEN, allow_multiple=True,
                file_types=("Audio (*.mp3;*.flac;*.m4a;*.aac;*.ogg;*.oga;*.opus;*.wav;*.webm)",
                            "All files (*.*)"),
            )
        except Exception:
            return []
        return [str(path) for path in (selected or []) if path]

    def choose_picture_file(self):
        """Pick a picture: a postcard's own, when its screenshot is gone (5.5.4)."""
        window = self._host.window
        if window is None:
            return ""
        try:
            import webview

            selected = window.create_file_dialog(
                webview.FileDialog.OPEN, file_types=("Pictures (*.png;*.jpg;*.jpeg;*.bmp;*.webp)", "All files (*.*)"),
            )
        except Exception:
            return ""
        return str(selected[0]) if selected else ""

    def choose_playlist_file(self):
        """Pick an M3U/M3U8 playlist to import."""
        window = self._host.window
        if window is None:
            return ""
        try:
            import webview

            selected = window.create_file_dialog(
                webview.FileDialog.OPEN, file_types=("Playlists (*.m3u;*.m3u8)", "All files (*.*)"),
            )
        except Exception:
            return ""
        return str(selected[0]) if selected else ""

    def choose_playlist_export(self, name="Playlist"):
        """Choose where to save a playlist as M3U8."""
        window = self._host.window
        if window is None:
            return ""
        safe = "".join(char for char in str(name or "") if char not in '<>:"/\\|?*').strip() or "Playlist"
        try:
            import webview

            selected = window.create_file_dialog(
                webview.FileDialog.SAVE, save_filename=f"{safe[:60]}.m3u8",
                file_types=("M3U8 playlist (*.m3u8)", "M3U playlist (*.m3u)"),
            )
        except Exception:
            return ""
        if not selected:
            return ""
        return str(selected[0] if isinstance(selected, (list, tuple)) else selected)

    def choose_pad_files(self):
        """Choose other commanders' pad layout exports to pool with yours (5.8.3)."""
        window = self._host.window
        if window is None:
            return []
        try:
            import webview

            selected = window.create_file_dialog(webview.FileDialog.OPEN, allow_multiple=True,
                                                 file_types=("Pad layouts (*.json)", "All files (*.*)"))
        except Exception:
            return []
        return [str(path) for path in selected or ()]

    def choose_folder(self):
        """Choose a local directory for profile backup/restore and paths."""
        window = self._host.window
        if window is None:
            return ""
        try:
            import webview

            selected = window.create_file_dialog(webview.FileDialog.FOLDER)
        except Exception:
            return ""
        if not selected:
            return ""
        return str(selected[0] or "")


def main(argv=None):
    argv = list(argv or [])
    from voidcompass.core.diagnostic_logs import TimestampedStream
    for name in ("stdout", "stderr"):
        stream = getattr(sys, name, None)
        if stream is not None and not isinstance(stream, TimestampedStream):
            setattr(sys, name, TimestampedStream(stream))
    if not argv:
        return 2
    dashboard_url = str(argv[0])
    host = DashboardHost(dashboard_url)
    try:
        state = host.host_state()
    except Exception as exc:
        print(f"Dashboard host could not read its startup state: {exc}", file=sys.stderr)
        traceback.print_exc()
        return 3

    configure_browser_arguments()
    import webview

    from voidcompass.core.webview_bootstrap import configure_embedded_navigation
    configure_embedded_navigation()
    # A page's download (a CSV, a plugin's picture or sound) asks where to save it; pywebview cancels them otherwise.
    try:
        webview.settings["ALLOW_DOWNLOADS"] = True
    except (AttributeError, TypeError):
        pass

    width = max(980, int(state.get("width") or 1440))
    height = max(680, int(state.get("height") or 900))
    x = state.get("x")
    y = state.get("y")
    host._geometry = {"width": width, "height": height}
    if x is not None and y is not None:
        host._geometry.update({"x": int(x), "y": int(y)})
    if state.get("physical") and x is not None and y is not None:
        # Saved in real pixels: before_show puts it there exactly. pywebview
        # gets that monitor's design size so its own first placement is close.
        from voidcompass.core.display_scale import monitor_scale_now as monitor_scale

        host._physical_rect = {"x": int(x), "y": int(y), "width": width, "height": height}
        host._geometry["physical"] = True
        scale = monitor_scale(int(x) + width // 2, int(y) + height // 2)
        width, height = max(980, round(width / scale)), max(680, round(height / scale))
        x, y = round(int(x) / scale), round(int(y) / scale)
    api = DashboardApi(host)
    window = webview.create_window(
        str(state.get("title") or "Void Compass"),
        dashboard_url,
        js_api=api,
        width=width,
        height=height,
        x=int(x) if x is not None else None,
        y=int(y) if y is not None else None,
        min_size=(980, 680),
        background_color=str(state.get("background") or "#070b10"),
        text_select=True,
    )
    host.window = window
    window._voidcompass_after_ready = host.after_ready
    host.host_revision = int(state.get("host_revision") or 0)
    window.events.before_show += host.before_show
    window.events.moved += host.moved
    window.events.resized += host.resized
    window.events.closed += host.closed
    threading.Thread(target=host.monitor, name="dashboard-host-monitor", daemon=True).start()
    storage = Path(str(state.get("storage_path") or "")).resolve()
    storage.mkdir(parents=True, exist_ok=True)
    try:
        webview.start(gui='edgechromium', private_mode=False, storage_path=str(storage))
    except Exception:
        print("Dashboard WebView2 message loop failed", file=sys.stderr)
        traceback.print_exc()
        return 4
    host.closed_done.wait(3.0)
    return HOST_RELAUNCH_EXIT_CODE if host.relaunch_requested else 0


if __name__ == "__main__":
    raise SystemExit(main())
