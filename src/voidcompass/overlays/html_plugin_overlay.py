"""Semantic HTML renderer attachment for the plugin overlay slots (5.8.7)."""

from voidcompass.overlays.html_model_overlay import HtmlModelOverlayBridge, _integer, attach_html_model_overlay


class PluginSlotBridge(HtmlModelOverlayBridge):
    """The window's design width and starting height are the plugin's (plugin.json), not one size for all."""

    def _dimensions(self):
        model = self._model()
        self.width = max(120, min(900, _integer(model.get("width"), 320)))
        self.default_height = max(40, min(900, _integer(model.get("height"), 160)))
        return super()._dimensions()


def attach_html_plugin_overlay(overlay, overlay_id, title, enabled_key, x_key, y_key):
    return attach_html_model_overlay(
        overlay, overlay_id, title, enabled_key, x_key, y_key,
        bridge_attr="_html_plugin_bridge", template="plugin_slot",
        snapshot_key="plugin", model_attr="_html_render_model",
        log_name="Plugin overlay", width=320,
        min_height=30, default_height=160, max_height=900,
        bridge_class=PluginSlotBridge,
    )
