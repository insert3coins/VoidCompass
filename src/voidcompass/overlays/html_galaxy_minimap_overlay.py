"""Semantic HTML renderer attachment for the Galaxy Minimap (5.5.3.7)."""

from voidcompass.overlays.galaxy_minimap_hud import STRIP_PX, minimap_options, minimap_text_scale
from voidcompass.overlays.html_model_overlay import HtmlModelOverlayBridge, attach_html_model_overlay


class HtmlGalaxyMinimapBridge(HtmlModelOverlayBridge):
    """A square map of the size chosen in Overlay Studio, with a strip under
    it for the region's name (the strip grows with the overlay text size)."""

    def _text_scale(self):
        """Its own text size from Overlay Studio, or all overlays' (5.5.3.7):
        the strip and the region names. The snapshot carries it to the page."""
        return minimap_text_scale(getattr(self, "config", {}))

    def _dimensions(self):
        size = minimap_options(self.config)["size"]
        return size, size + int(round(STRIP_PX * self._text_scale()))


def attach_html_galaxy_minimap_overlay(overlay, overlay_id, title, enabled_key, x_key, y_key):
    size = minimap_options(getattr(overlay, "config", {}))["size"]
    return attach_html_model_overlay(
        overlay, overlay_id, title, enabled_key, x_key, y_key,
        bridge_attr="_html_galaxy_minimap_bridge", template="galaxy_minimap",
        snapshot_key="minimap", model_attr="_html_render_model",
        log_name="Galaxy Minimap", width=size,
        min_height=size, default_height=size + STRIP_PX, max_height=size + STRIP_PX * 2,
        bridge_class=HtmlGalaxyMinimapBridge,
    )
