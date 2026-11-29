"""Plugin overlays (5.8.7): four slots in the overlay engine, each bound to one
plugin's overlay while that plugin is on (the "plugins" feature binds them).

A slot is an ordinary overlay (Overlay Studio places it; groups, hide in menus,
opacity and text size all apply). Its page, web/plugin_slot, frames the
plugin's own overlay.html and hands it the model the plugin set, the theme and
the effects; the plugin page's height comes back for the window's
(html_plugin_overlay). It shows while the plugin's overlay has a model, like
Construction Needs.
"""
from __future__ import annotations

from voidcompass.core.overlay_registry import OVERLAY_SPEC_BY_ATTR
from voidcompass.overlays.colony_needs_hud import ColonyNeedsHUD, _integer


class PluginOverlayHUD(ColonyNeedsHUD):
    """Native window proxy for a plugin overlay slot."""

    def __init__(self, root, config, attr):
        self.attr = str(attr)
        super().__init__(root, config)

    def _position(self):
        spec = OVERLAY_SPEC_BY_ATTR[self.attr]
        return (_integer(self.config.get(spec.x_key), spec.default_position[0]),
                _integer(self.config.get(spec.y_key), spec.default_position[1]))
