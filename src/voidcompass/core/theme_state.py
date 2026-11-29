"""Renderer-neutral palette selection and live model colour rebinding."""
from types import SimpleNamespace
import sys
from voidcompass.core import themes

THEME = SimpleNamespace(**themes.normalize_theme(themes.ACTIVE_PALETTE))

def apply_ui_scale(runtime, percent=100):
    percent = max(75, min(200, int(float(percent))))
    runtime.ui_scale_percent = percent
    return percent

def apply_theme_live(runtime, theme_name, palette, skin=None):
    palette = themes.normalize_theme(palette)
    themes.ACTIVE_PALETTE = dict(palette)
    themes.ACTIVE_THEME_NAME = theme_name
    try:
        # A skin theme's whole look reaches every overlay with its next snapshot.
        from voidcompass.overlays.html_overlay_server import HtmlOverlayServer
        HtmlOverlayServer.set_skin(themes.theme_skin(theme_name) if skin is None else skin)
    except Exception:
        pass
    for key, value in palette.items():
        setattr(THEME, key, value)
    slots = {'COLOR_BG':'bg','COLOR_PANEL':'panel','COLOR_ACCENT':'accent',
             'COLOR_ORANGE':'orange','COLOR_TEXT':'text','COLOR_MUTED':'muted',
             'COLOR_GREEN':'green','COLOR_YELLOW':'yellow', 'COLOR_RED':'red'}
    # Modules that imported these constants by value need their own bindings refreshed.
    for name in (
        'voidcompass.core.config',
        'voidcompass.dashboard.dashboard',
        'voidcompass.dashboard.dashboard_scan_mixin',
        'voidcompass.dashboard.dashboard_core_mixin',
        'voidcompass.overlays.hud',
        'voidcompass.exploration.route_strip',
    ):
        module = sys.modules.get(name)
        if module:
            for attr, key in slots.items():
                if hasattr(module, attr):
                    setattr(module, attr, palette[key])
    app = getattr(runtime, '_voidcompass_app', None)
    if app:
        for attr in ('hud','cargo_hud','carrier_hud','prospector_hud','planet_materials_hud','station_info_hud',
                     'survey_status_hud','toast_hud','achievement_hud','heartbeat_hud','galnet_ticker_hud','music_player_hud',
                     'contact_scope_hud','gravity_warning_hud','jump_info_hud','colony_needs_hud','trade_route_hud','expedition_hud','rig_tracker_hud','rhino_map_hud',
                     'galaxy_minimap_hud','postcard_hud','plugin_hud_1','plugin_hud_2','plugin_hud_3','plugin_hud_4'):
            overlay = getattr(app, attr, None)
            if overlay is not None:
                overlay.apply_theme(palette)
    return palette
