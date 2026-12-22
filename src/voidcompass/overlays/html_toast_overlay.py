"""Purpose-built HTML renderer bridge for cockpit notifications."""

from __future__ import annotations

import logging
import os

from voidcompass.core import display_scale
from voidcompass.core.overlay_registry import OVERLAY_ATTR_BY_ENABLED, overlay_text_percent, overlay_text_scale
from voidcompass.overlays import hud_moments
from voidcompass.overlays.hud import hud_scene_mode, hud_typography
from voidcompass.overlays.html_overlay_runtime import (
    HtmlOverlayBridgeLifecycle,
    HtmlOverlaySurface,
    overlay_opacity_ratio,
)


def _safe_int(value, default=0):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return int(default)


class HtmlToastOverlayBridge(HtmlOverlayBridgeLifecycle):
    """Publish ToastHUD's semantic queue to a dedicated HTML surface."""

    def __init__(self, overlay, overlay_id, title, enabled_key, x_key, y_key):
        self.overlay = overlay
        self.win = overlay.win
        self.config = overlay.config
        self.overlay_id = str(overlay_id)
        self.title = str(title)
        self.enabled_key = str(enabled_key)
        self.x_key = str(x_key)
        self.y_key = str(y_key)
        self.surface = None
        self._ready = False
        self._disposed = False
        self._sync_job = None
        self._last_fingerprint = None
        self._last_quick_fingerprint = None
        self._browser_content_height = 0
        try:
            self.win.on_destroy(self._on_destroy)
        except Exception:
            pass
        self.set_enabled(True)
        self._schedule()

    @property
    def ready(self):
        return self._ready

    def _notifications(self):
        result = []
        for item in list(getattr(self.overlay, "_toasts", ())):
            result.append({
                "id": _safe_int(item.get("id")),
                "title": str(item.get("title") or ""),
                "message": str(item.get("message") or ""),
                "icon": str(item.get("icon") or ""),
                "severity": str(item.get("severity") or "info"),
                "kind": str(item.get("kind") or "notice"),
                "created_at": float(item.get("created_at") or 0.0),
                "expire_at": float(item.get("expire_at") or 0.0),
                # 5.8.8: how many times it came while it was up (one card, counted)
                "repeat": max(1, _safe_int(item.get("repeat"), 1)),
                "meta": dict(item.get("meta") or {}),
                # 6.0.1: the thing itself, for its hologram (toast_subjects.py); None for a symbol
                "about": item.get("about"),
            })
        return result

    def _dimensions(self, notifications=None):
        notifications = notifications if notifications is not None else self._notifications()
        # The notification page zooms by the text size, so it widens with it
        # (toast_height already grows each notification's height).
        scale = overlay_text_scale(self.config, getattr(self.overlay, "STUDIO_ID", "toast_hud"))
        width = int(round(_safe_int(getattr(self.overlay, "WIDTH", 400), 400) * scale))
        height_for = getattr(self.overlay, "toast_height", None)
        heights = [
            _safe_int(height_for(item) if callable(height_for) else 68, 68)
            for item in notifications
        ]
        gap = _safe_int(getattr(self.overlay, "GAP", 7), 7)
        estimate = sum(heights) + max(0, len(heights) - 1) * gap
        # The page measures its cards (long messages wrap onto more lines at
        # a large text size); the window takes whichever is taller.
        measured = _safe_int(self._browser_content_height, 0) if notifications else 0
        return width, max(24, estimate, measured)

    def _window_payload(self, notifications=None):
        notifications = notifications if notifications is not None else self._notifications()
        width, height = self._dimensions(notifications)
        self.overlay._html_window_size = (width, height)
        try:
            shown = str(self.win.state()) not in {"withdrawn", "iconic"}
            fallback_x, fallback_y = self.win.winfo_x(), self.win.winfo_y()
        except Exception:
            shown = False
            fallback_x = fallback_y = 0
        config_x = _safe_int(self.config.get(self.x_key), fallback_x)
        config_y = _safe_int(self.config.get(self.y_key), fallback_y)
        use_live = (fallback_x, fallback_y) != (0, 0) or (config_x, config_y) == (0, 0)
        startup_held = bool(getattr(
            self.win.master, "_voidcompass_startup_presentation_held", False,
        ))
        # Larger text, or a screen Windows scales up, can make it too wide for where it is.
        x, y = display_scale.keep_on_screen(*((fallback_x, fallback_y) if use_live else (config_x, config_y)), width, height)
        return {
            "x": x,
            "y": y,
            "width": width,
            "height": height,
            "visible": bool(
                notifications
                and shown
                and not startup_held
                and self.config.get(self.enabled_key, False)
            ),
            "click_through": bool(self.config.get("overlay_mouse_passthrough", True)),
        }

    def _look(self):
        """The typeface, the background and the hologram are the Navigation HUD's."""
        return {"face": hud_typography(self.config)["face"], "scene": hud_scene_mode(self.config),
                "glass": 1.0 if self.config.get("overlay_classic_windows") else hud_moments.hud_glass(self.config) / 100.0}

    def _snapshot(self):
        notifications = self._notifications()
        try:
            text_scale = overlay_text_scale(self.config, getattr(self.overlay, "STUDIO_ID", "toast_hud"))
        except Exception:
            text_scale = 1.0
        return {
            "schema": 1,
            "kind": "notifications",
            "name": self.overlay_id,
            "notifications": notifications,
            # The width the page is laid out for (notifications 400, achievements 420).
            "design_width": _safe_int(getattr(self.overlay, "WIDTH", 400), 400),
            "theme": dict(getattr(self.overlay, "_palette", {}) or {}),
            "look": self._look(),
            "effects": {
                "crt": bool(self.config.get("hud_crt_enabled", True)),
                "reduced_motion": bool(self.config.get("reduced_motion_enabled", False)),
                "text_scale": text_scale,
                "opacity": overlay_opacity_ratio(self.config),
            },
            "window": self._window_payload(notifications),
        }

    def _quick_fingerprint(self):
        try:
            state = str(self.win.state())
            live_position = (int(self.win.winfo_x()), int(self.win.winfo_y()))
        except Exception:
            state, live_position = "gone", ()
        return (
            _safe_int(getattr(self.overlay, "_html_revision", 0)),
            state, live_position,
            self.config.get(self.x_key), self.config.get(self.y_key),
            bool(self.config.get(self.enabled_key, False)),
            bool(getattr(self.win.master, "_voidcompass_startup_presentation_held", False)),
            tuple(sorted((getattr(self.overlay, "_palette", {}) or {}).items())),
            overlay_text_percent(self.config, getattr(self.overlay, "STUDIO_ID", "toast_hud")),
            self.config.get("overlay_opacity_percent", 100),
            bool(self.config.get("hud_crt_enabled", True)),
            bool(self.config.get("reduced_motion_enabled", False)),
            tuple(self._look().values()),
        )

    def set_enabled(self, enabled):
        enabled = bool(enabled and os.name == "nt")
        if not enabled:
            surface, self.surface = self.surface, None
            self._ready = False
            self.overlay._html_ready = False
            if surface is not None:
                surface.dispose()
            pass
            self._last_fingerprint = None
            self._last_quick_fingerprint = None
            return False
        if self.surface is not None:
            return True
        try:
            self.surface = HtmlOverlaySurface(
                self.win.master, self.overlay_id, template="toast", title=self.title,
            )
            snapshot = self._snapshot()
            self._last_fingerprint = repr(snapshot)
            self._last_quick_fingerprint = self._quick_fingerprint()
            self.surface.publish(snapshot)
            return True
        except Exception as exc:
            self.surface = None
            pass
            logging.warning("HTML notifications unavailable; overlay suppressed: %s", exc)
            return False

    def _schedule(self):
        try:
            self._sync_job = self.win.call_later(100, self._sync)
        except Exception:
            self._sync_job = None

    def _sync(self):
        self._sync_job = None
        surface = self.surface
        if surface is not None:
            if surface.startup_failed:
                logging.warning(
                    "HTML notifications unavailable; overlay remains suppressed (%s)",
                    surface.host_status or "renderer did not connect",
                )
                self.set_enabled(False)
            else:
                was_ready = self._ready
                self._ready = surface.ready
                self.overlay._html_ready = self._ready
                pass
                measured = surface.server.rendered_content_height(self.overlay_id)
                if measured != self._browser_content_height:
                    self._browser_content_height = measured
                    self._last_quick_fingerprint = None
                if self._ready:
                    if not was_ready:
                        logging.info("HTML cockpit notification renderer is live")
                quick = self._quick_fingerprint()
                if quick != self._last_quick_fingerprint:
                    self._last_quick_fingerprint = quick
                    snapshot = self._snapshot()
                    fingerprint = repr(snapshot)
                    if fingerprint != self._last_fingerprint:
                        self._last_fingerprint = fingerprint
                        surface.publish(snapshot)
        self._schedule()

    def _on_destroy(self, event):
        if event.widget is self.win:
            self.dispose()

def attach_html_toast_overlay(overlay, overlay_id, title, enabled_key, x_key, y_key):
    """Attach the semantic notification renderer once."""
    if overlay is None or getattr(overlay, "_html_toast_bridge", None) is not None:
        return overlay
    bridge = HtmlToastOverlayBridge(
        overlay, overlay_id, title, enabled_key, x_key, y_key,
    )
    overlay._html_toast_bridge = bridge
    overlay._html_ready = False

    def set_html_renderer(enabled):
        result = bridge.set_enabled(enabled)
        overlay._html_ready = bridge.ready
        return result

    overlay.set_html_renderer = set_html_renderer
    overlay.sync_html_window = bridge.sync_window
    return overlay
