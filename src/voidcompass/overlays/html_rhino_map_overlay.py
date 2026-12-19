"""The Rhino Map's window (5.5.18; redrawn 6.0.1): the HUD's theme, type and hologram settings, at a size of its own."""

from voidcompass.core.overlay_registry import OVERLAY_SPEC_BY_ATTR
from voidcompass.overlays.html_model_overlay import HtmlModelOverlayBridge, _json_safe, attach_html_model_overlay
from voidcompass.overlays.hud import HudPage
from voidcompass.overlays.hud_moments import hud_glass
from voidcompass.overlays.rhino_map_hud import SIZES, rhino_map_size


class HtmlRhinoMapBridge(HudPage, HtmlModelOverlayBridge):
    """One size whatever's on it, so it never moves as it finds more to say. It stays on its screen when it's a bigger one
    than where you put it has room for."""

    SPEC = OVERLAY_SPEC_BY_ATTR["rhino_map_hud"]

    def size(self):
        return rhino_map_size(self.config)

    def _target_width(self):
        return int(round(SIZES[self.size()][0] * self._text_scale_percent() / 100.0))

    def _target_dimensions(self):
        return self._target_width(), int(round(SIZES[self.size()][1] * self._text_scale_percent() / 100.0))

    def _most(self):
        return SIZES[self.size()][1]

    def _window_payload(self):
        window = self._html_window_payload()
        self.overlay._html_window_size = self._html_window_size
        return window

    def _snapshot(self):
        page = self._html_base_model()
        return {**{key: page[key] for key in ("schema", "size", "theme", "effects", "window")}, "kind": self.template, "name": self.overlay_id,
                "glass": hud_glass(self.config) / 100.0, self.snapshot_key: _json_safe(self._model()), "soon": _json_safe(getattr(self.overlay, "soon", None)) or None}

    def _quick_fingerprint(self):
        return repr(self._snapshot())


def attach_html_rhino_map_overlay(overlay, overlay_id, title, enabled_key, x_key, y_key):
    width, height = SIZES[rhino_map_size(getattr(overlay, "config", {}))]
    return attach_html_model_overlay(
        overlay, overlay_id, title, enabled_key, x_key, y_key, bridge_attr="_html_rhino_map_bridge", template="rhino_map", snapshot_key="rhino",
        model_attr="_html_render_model", log_name="Rhino Map", width=width, min_height=height, default_height=height, max_height=height, bridge_class=HtmlRhinoMapBridge)
