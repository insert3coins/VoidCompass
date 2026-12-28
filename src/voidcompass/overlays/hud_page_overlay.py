"""The overlays drawn as the Navigation HUD is (6.0.1), each in a window of its own: Expedition, Station Information, Prospector,
Cargo, Crew Orders, GalNet, the Galaxy Minimap, Stream Chat and Postcards (6.0.3) and the rest (core/overlay_registry.SIZE_KEYS).

When one is up, and for how long, is still its own class's to say (station_info_hud.py, prospector_hud.py...). What's in it is
the HUD's page: the deck gathers its facts (dashboard_overlay_moments_mixin.py) and web/navigation_hud/own-says.js puts them into
words. The model its class builds goes along too, under the name it has always had, for the Local API's readers.
"""
from __future__ import annotations

import json
import time

from voidcompass.core.overlay_registry import OVERLAY_SPEC_BY_ATTR
from voidcompass.overlays import galnet_ticker_hud, hud_moments
from voidcompass.overlays.html_model_overlay import HtmlModelOverlayBridge, _json_safe
from voidcompass.overlays.hud import HudPage

REFRESH_S = 0.5                  # how often an overlay that's up is asked what it shows now, besides when its class has news
# Where the Local API's readers have always found each one's model (GET /api/v1/overlays/{id}, "data").
MODEL_KEYS = {
    "expedition_hud": "expedition", "trade_route_hud": "route", "colony_needs_hud": "needs", "carrier_hud": "carrier", "powerplay_hud": "powerplay",
    "prospector_hud": "prospector", "station_info_hud": "station", "jump_info_hud": "jump", "planet_materials_hud": "planet_materials",
    "ground_popup": "navigation", "rig_tracker_hud": "rigs", "contact_scope_hud": "contacts", "gravity_warning_hud": "gravity", "cargo_hud": "cargo",
    "orders_hud": "orders", "galnet_ticker_hud": "ticker", "galaxy_minimap_hud": "minimap",
    "stream_chat_hud": "stream", "postcard_hud": "postcards",
}


class HudPageBridge(HudPage, HtmlModelOverlayBridge):
    def __init__(self, deck, attr, overlay):
        spec = self.SPEC = OVERLAY_SPEC_BY_ATTR[attr]
        self.deck, self.attr = deck, attr
        self.moment, self._asked_at, self._asked_of, self._shown, self._was_up = None, float("-inf"), None, False, False
        # The ground popup is a window by itself.
        self._own = overlay
        window = getattr(overlay, "win", None)
        super().__init__(
            overlay if window is not None else _Window(overlay, deck), spec.overlay_id, spec.title, spec.enabled_key, spec.x_key, spec.y_key,
            template="hud_page", snapshot_key=MODEL_KEYS[attr], model_attr="", log_name=spec.label, width=0, min_height=0, default_height=0, max_height=0)

    # What it shows. Before it has ever come up it's empty, which only Layout mode sees.
    def _html_base_model(self):
        if self.moment is None:
            self.moment = self.deck._overlay_moment(self.attr, self._own, empty=True)
        return super()._html_base_model()

    def _model(self):
        return self.deck._overlay_model(self.attr, self._own) or {}

    def _away(self):
        return not (self.moment or {}).get("facts")

    def _refresh(self):
        """Ask the deck for the moment: at once when it comes up or its class has news, then twice a second while it's there."""
        try:
            shown = str(self.win.state()) not in {"withdrawn", "iconic"}
        except Exception:
            shown = False
        now, model = time.monotonic(), json.dumps(self._model(), sort_keys=True, ensure_ascii=False, default=str) if shown else None
        if shown and (not self._shown or model != self._asked_of or now - self._asked_at >= REFRESH_S):
            self.moment, self._asked_at, self._asked_of = self.deck._overlay_moment(self.attr, self._own), now, model
        self._shown = shown
        if self.up != self._was_up:
            self._was_up = self.up
            self.deck._overlay_came_or_went()

    # A postcard's picture (6.0.3): its hologram asks for it by name, at /api/file?name=photo-<id>.
    def set_enabled(self, enabled):
        live = super().set_enabled(enabled)
        register = getattr(getattr(self.surface, "server", None), "set_file_provider", None)
        if live and callable(register) and callable(getattr(self._own, "photo", None)):
            register(self.overlay_id, self._photo_file)
        return live

    def _photo_file(self, name):
        if not str(name).startswith("photo-"):
            return None
        found = self._own.photo(str(name)[6:])
        return (found, "image/jpeg") if found else None

    @property
    def up(self):
        """On the screen now, as far as it goes by its own rules."""
        return self._shown and not self._away()

    # The window, sized as the HUD's is; one with a list has as much room for it as the survey's. GalNet's Ticker is as long as
    # you make it: larger text makes it taller, not longer.
    def _target_width(self):
        return galnet_ticker_hud.ticker_options(self.config)["width"] if self.size() == "ticker" else super()._target_width()

    def _tallest(self):
        return hud_moments.TALLEST_SURVEY if self.size() in ("compact", "tall") else hud_moments.TALLEST

    def _measured_height(self):
        return min(self._tallest(), int(self._browser_content_height or 0))

    def _window_payload(self):
        window = self._html_window_payload()
        self._own._html_window_size = self._html_window_size
        return window

    def _snapshot(self):
        page = self._html_base_model()
        page["state"] = {"label": "", **((self.moment or {}).get("state") or {})}
        page["system"]["name"] = str(getattr(self.deck, "current_sys", "") or "---")
        return {**page, "kind": self.template, "name": self.overlay_id, self.snapshot_key: _json_safe(self._model())}

    def _quick_fingerprint(self):
        self._refresh()
        snapshot = self._html_base_model()
        return json.dumps([snapshot, self._asked_of], sort_keys=True, default=str)


class _Window:
    """A window with no class of its own, as the rest have theirs."""

    def __init__(self, window, deck):
        self.win, self.config = window, deck.config


def attach_hud_page(deck, attr, overlay):
    """Give an overlay its page, once."""
    if overlay is None or getattr(overlay, "_hud_page", None) is not None:
        return overlay
    bridge = overlay._hud_page = HudPageBridge(deck, attr, overlay)
    overlay._html_ready = False

    def set_html_renderer(enabled):
        result = bridge.set_enabled(enabled)
        overlay._html_ready = bridge.ready
        return result

    overlay.set_html_renderer = set_html_renderer
    overlay.sync_html_window = bridge.sync_window
    return overlay
