"""Overlay Layout Studio model and command controller."""

import threading
from voidcompass.features.registry import EMPTY as NO_FEATURES

from voidcompass.core.display_scale import monitor_bounds, monitor_handle_scale, monitor_scale
from voidcompass.core.overlay_registry import (
    OVERLAY_SPEC_BY_ATTR, PAGE_SIZES, SIZE_DEFAULTS, SIZE_KEYS, TEXT_SIZE_KEYS, TEXT_SIZES, overlay_size, overlay_when, text_size_choice,
)
from voidcompass.overlays.html_overlay_server import HtmlOverlayServer
from voidcompass.overlays.html_overlay_runtime import overlay_opacity_ratio

from voidcompass.dashboard.html_workspace_support import (
    integer as _integer,
    number as _number,
    text as _text,
)
from voidcompass.overlays.overlay_layout_model import (
    DEFAULT_POSITIONS,
    DEFAULT_SIZES,
    OVERLAY_CARD_LABELS,
    OVERLAY_ENABLE_KEYS,
    OVERLAY_LABELS,
)
from voidcompass.overlays import watcher_mind
from voidcompass.overlays.heartbeat_hud import (
    EYE_COLORS, FRAME_RATES as HEARTBEAT_FRAME_RATES, LIVELINESS, ORB_SIZES, THOUGHT_SIDES, eye_color,
    frame_rate_setting as heartbeat_frame_rate, idle_motion, liveliness, orb_size,
    heartbeat_text_size, thought_side_setting,
)
from voidcompass.core import companions
from voidcompass.overlays.hud import HUD_FONT_FACES, HUD_LABEL_SIZES, HUD_SCENE_MODES, hud_scene_mode, hud_typography

# How lively the Navigation HUD's holographic scenes are.
HUD_ANIMATION_LEVELS = ("Calm", "Standard", "Energetic")
from voidcompass.overlays.html_heartbeat_overlay import thought_zone
from voidcompass.overlays import galaxy_minimap_hud, hud_moments, hud_pages, postcards, rig_sections, surface_map
from voidcompass.overlays.jump_info_hud import LINGER_CHOICES as JUMP_INFO_LINGER_CHOICES, linger_seconds
from voidcompass.overlays.galnet_ticker_hud import (
    TICKER_CONTENT, TICKER_CRT, TICKER_GLITCH, TICKER_GLITCH_STRENGTH, TICKER_SPEEDS,
    TICKER_STORIES, TICKER_WIDTH_RANGE, ticker_options,
)
from voidcompass.overlays.music_player_hud import (
    MUSIC_AUTO_HIDE, MUSIC_COLOURS, MUSIC_LAYOUTS, MUSIC_NEXT_COUNTS, MUSIC_PALETTES, MUSIC_SKINS, MUSIC_VISUALIZERS,
    music_overlay_options,
)
from voidcompass.overlays.rhino_map_hud import SIZES as RHINO_MAP_SIZES, rhino_map_size
from voidcompass.overlays.rig_tracker import (
    DROP_M, DROP_RANGE_M, SPACING_M, SPACING_RANGE_M, WARN_M, WARN_RANGE_M,
    rig_drop_m, rig_spacing_m, rig_warn_m,
)
from voidcompass.colonisation.views import overlay_options as colony_overlay_options



# Overlay animation frame rates: 60 (full), 30 (standard), 15 (light).
OVERLAY_FRAME_RATES = (60, 30, 15)


def overlay_frame_rate(config):
    rate = _integer((config or {}).get("overlay_frame_rate"), 30)
    return rate if rate in OVERLAY_FRAME_RATES else 30

class HtmlOverlayStudioMixin:
    features = NO_FEATURES

    def _stream_studio_look(self):
        """The Stream Chat overlay's look, for the inspector (5.8.3)."""
        look = self.features.of("stream_chat")._stream_look() if callable(getattr(self.features.get("stream_chat"), "_stream_look", None)) else {}
        return {"stream_chat_style": look.get("style", "neon"), "stream_chat_card": look.get("card", "synthwave"),
                "stream_chat_accent": look.get("accent", "#FF2BD6"), "stream_chat_height": look.get("height", 480),
                "stream_chat_show_chat": bool(look.get("show_chat", True))}

    def _html_overlay_desktop(self):
        """Return the complete Windows virtual desktop in screen coordinates."""
        try:
            import ctypes

            user32 = ctypes.windll.user32
            left = int(user32.GetSystemMetrics(76))
            top = int(user32.GetSystemMetrics(77))
            width = int(user32.GetSystemMetrics(78))
            height = int(user32.GetSystemMetrics(79))
            primary_width = int(user32.GetSystemMetrics(0))
            primary_height = int(user32.GetSystemMetrics(1))
            if width > 0 and height > 0:
                return {
                    "left": left,
                    "top": top,
                    "width": width,
                    "height": height,
                    "primary": {
                        "left": 0, "top": 0,
                        "width": max(1, primary_width),
                        "height": max(1, primary_height),
                    },
                }
        except (AttributeError, OSError):
            pass
        try:
            width = max(1, int(self.root.winfo_screenwidth()))
            height = max(1, int(self.root.winfo_screenheight()))
        except Exception:
            width, height = 1920, 1080
        return {
            "left": 0, "top": 0, "width": width, "height": height,
            "primary": {"left": 0, "top": 0, "width": width, "height": height},
        }

    def _html_overlay_monitors(self):
        """Every display, left to right, in the overlays' screen coordinates.

        Overlay positions are stored in virtual-desktop coordinates, so the
        Studio shows one display at a time and still places surfaces on it
        exactly. Without the Windows API the whole desktop is one display.
        """
        monitors = []
        try:
            import ctypes
            import re
            from ctypes import wintypes

            class MonitorInfo(ctypes.Structure):
                _fields_ = [
                    ("cbSize", wintypes.DWORD), ("rcMonitor", wintypes.RECT),
                    ("rcWork", wintypes.RECT), ("dwFlags", wintypes.DWORD),
                    ("szDevice", wintypes.WCHAR * 32),
                ]

            user32 = ctypes.windll.user32
            found = []

            def collect(handle, _dc, _rect, _data):
                info = MonitorInfo()
                info.cbSize = ctypes.sizeof(MonitorInfo)
                if user32.GetMonitorInfoW(handle, ctypes.byref(info)):
                    bounds, work = info.rcMonitor, info.rcWork
                    match = re.search(r"DISPLAY(\d+)", str(info.szDevice or ""))
                    found.append({
                        # Windows display scaling: overlays on it are this
                        # much bigger on screen than their design size.
                        "scale": monitor_handle_scale(handle),
                        "number": int(match.group(1)) if match else 0,
                        "primary": bool(info.dwFlags & 1),
                        "left": int(bounds.left), "top": int(bounds.top),
                        "width": int(bounds.right - bounds.left),
                        "height": int(bounds.bottom - bounds.top),
                        "work": {
                            "left": int(work.left), "top": int(work.top),
                            "width": int(work.right - work.left),
                            "height": int(work.bottom - work.top),
                        },
                    })
                return 1

            callback = ctypes.WINFUNCTYPE(
                ctypes.c_int, wintypes.HANDLE, wintypes.HANDLE,
                ctypes.POINTER(wintypes.RECT), wintypes.LPARAM,
            )(collect)
            user32.EnumDisplayMonitors(None, None, callback, 0)
            monitors = [row for row in found if row["width"] > 0 and row["height"] > 0]
        except (AttributeError, OSError, TypeError, ValueError):
            monitors = []
        if not monitors:
            desktop = self._html_overlay_desktop()
            monitors = [{
                "scale": 1.0, "number": 1, "primary": True,
                "left": desktop["left"], "top": desktop["top"],
                "width": desktop["width"], "height": desktop["height"],
                "work": {key: desktop[key] for key in ("left", "top", "width", "height")},
            }]
        monitors.sort(key=lambda row: (row["left"], row["top"]))
        used = set()
        for index, row in enumerate(monitors, 1):
            # Windows' own display number where it is unique, so the Studio's
            # labels match Display settings; otherwise left-to-right order.
            number = row["number"] if row["number"] and row["number"] not in used else index
            while number in used:
                number += 1
            used.add(number)
            row.update({"id": f"display-{number}", "number": number, "label": f"DISPLAY {number}"})
        return monitors

    @staticmethod
    def _html_overlay_monitor_for(row, monitors):
        """The display holding most of a surface, or the nearest one."""
        best, best_area = None, 0
        for monitor in monitors:
            width = (min(row["x"] + row["width"], monitor["left"] + monitor["width"])
                     - max(row["x"], monitor["left"]))
            height = (min(row["y"] + row["height"], monitor["top"] + monitor["height"])
                      - max(row["y"], monitor["top"]))
            area = max(0, width) * max(0, height)
            if area > best_area:
                best, best_area = monitor, area
        if best is None and monitors:
            cx, cy = row["x"] + row["width"] / 2, row["y"] + row["height"] / 2
            best = min(monitors, key=lambda monitor: (
                (monitor["left"] + monitor["width"] / 2 - cx) ** 2
                + (monitor["top"] + monitor["height"] / 2 - cy) ** 2
            ))
        return best

    @staticmethod
    def _html_overlay_window_shown(window):
        try:
            return str(window.state()) not in {"withdrawn", "iconic"}
        except Exception:
            return False

    def _overlay_on_screen(self, attr):
        """Whether an overlay can be seen now: up, with something in it, and not hidden for a map, a menu or a group."""
        spec, overlay = OVERLAY_SPEC_BY_ATTR[attr], getattr(self, attr, None)
        if overlay is None or spec.overlay_id in HtmlOverlayServer.overlays_hidden or not self._html_overlay_window_shown(getattr(overlay, "win", overlay)):
            return False
        runtime = getattr(getattr(self, "root", None), "_voidcompass_html_overlay_runtime", None)
        server = getattr(runtime, "server", None)
        if server is not None:
            return bool(server.window_visible(spec.overlay_id))
        return not (getattr(overlay, "moment", None) or {}).get("hidden") and bool(getattr(getattr(overlay, "_hud_page", None), "up", True))

    def _overlay_waits(self, attr, label):
        """What to say of one that's on and can't be seen just now."""
        if attr in hud_pages.on_the_hud(self.config):
            return f"{label} is on your Navigation HUD just now"
        if OVERLAY_SPEC_BY_ATTR[attr].overlay_id in HtmlOverlayServer.overlays_hidden:
            return f"{label} is on: your map, menu or group settings hide it just now"
        return f"{label} is on: it comes up {overlay_when(attr, self.config) or 'when there is something to show'}"

    def _overlay_bring_back(self, attr):
        """Undo its shortcut's hiding. False when that isn't what hides it."""
        if attr not in (getattr(self, "_overlay_hotkey_hidden", None) or ()):
            return False
        self._overlay_hotkey_hidden.discard(attr)
        self._overlay_hotkey_restore.discard(attr)
        if not getattr(self, "_overlay_hotkey_global_hidden", False):
            self._restore_overlay_hotkey_windows({attr})
        else:
            self._overlay_hotkey_restore.add(attr)
        self._schedule_html_dashboard_publish(immediate=True)
        return True

    def _html_overlay_records(self, *, live=True):
        records, on_hud, kept = [], hud_pages.on_the_hud(self.config), hud_pages.kept_beside_tall(self.config)
        by_key = set(getattr(self, "_overlay_hotkey_hidden", None) or ())
        for attr, x_key, y_key in self._OVERLAY_POSITION_SPECS:
            if not OVERLAY_SPEC_BY_ATTR[attr].available:
                continue
            # 5.8.7: a plugin overlay slot, only while a plugin's overlay is in it.
            plugin_label = self.features.of("plugins").slot_label(attr) if attr.startswith("plugin_hud_") else None
            if attr.startswith("plugin_hud_") and not plugin_label:
                continue
            default_x, default_y = DEFAULT_POSITIONS.get(attr, (30, 30))
            default_width, default_height = DEFAULT_SIZES.get(attr, (320, 160))
            x = _integer(self.config.get(x_key), default_x)
            y = _integer(self.config.get(y_key), default_y)
            width, height = default_width, default_height
            overlay = getattr(self, attr, None)
            window = getattr(overlay, "win", overlay)
            shown = live and self._overlay_on_screen(attr)
            html_size = getattr(overlay, "_html_window_size", None)
            if html_ready := bool(getattr(overlay, "_html_ready", False)):
                if isinstance(html_size, (tuple, list)) and len(html_size) == 2:
                    if attr in {"toast_hud", "achievement_hud"} and not getattr(overlay, "_toasts", None):
                        # The host shrinks to 24 px when the queue is empty,
                        # but keep a useful placement card in the Studio.
                        width, height = default_width, default_height
                    else:
                        width = max(24, _integer(html_size[0], default_width))
                        height = max(20, _integer(html_size[1], default_height))
            elif live and window is not None:
                try:
                    if window.winfo_exists():
                        if attr in {"toast_hud", "achievement_hud"} and not getattr(overlay, "_toasts", None):
                            # Keep a useful draggable footprint in Studio even
                            # while the transient notification queue is empty.
                            width, height = default_width, default_height
                        else:
                            width = max(24, int(window.winfo_width()), int(window.winfo_reqwidth()))
                            height = max(20, int(window.winfo_height()), int(window.winfo_reqheight()))
                except Exception:
                    pass
            thought = None
            if attr == "heartbeat_hud":
                # The orb alone, and where its words go beside it (5.5.3.5):
                # its window grows while a thought shows, and the card grew
                # with it, off the display when the words went left.
                width = height = orb_size(self.config)
                try:
                    thought = thought_zone(self.config, x, y)
                except Exception:
                    thought = None
            enabled = bool(self.config.get(OVERLAY_ENABLE_KEYS.get(attr, ""), False))
            # This flag is ordinary Python state, so it is safe to expose even
            # while avoiding higher-frequency compatibility geometry calls off-page.
            html_ready = bool(getattr(overlay, "_html_ready", False))
            records.append({
                "id": attr,
                "label": plugin_label[0] if plugin_label else companions.name(self.config) if attr == "heartbeat_hud" else OVERLAY_LABELS.get(attr, attr.replace("_", " ").title()),
                "short_label": plugin_label[1] if plugin_label else companions.name(self.config).upper() if attr == "heartbeat_hud" else OVERLAY_CARD_LABELS.get(attr, attr.upper()),
                "x": x, "y": y, "width": width, "height": height,
                **({"thought": thought} if thought else {}),
                "enabled": enabled,
                "hide_on_maps": attr not in self._map_keep_visible(),
                "hide_in_menus": attr in self._menu_hidden(),
                "own_opacity": self._own_opacities().get(attr, 0),
                "own_text": text_size_choice(self.config.get(TEXT_SIZE_KEYS.get(attr, ""))),
                "shown": shown,
                # Hidden for now by its own shortcut, and which that is.
                "hidden": enabled and attr in by_key, "hotkey": _text(self.config.get(OVERLAY_SPEC_BY_ATTR[attr].hotkey_key), 60),
                "when": overlay_when(attr, self.config),
                "html_ready": html_ready,
                # The Navigation HUD shows it now instead, or would with this one off; and whether it keeps its window beside a
                # Tall one (None: the HUD never hides it).
                "in_hud": attr in on_hud, "hud_can": attr in hud_pages.STOOD_IN_FOR or attr in hud_pages.OWN_WINDOW.values(),
                "tall_keep": attr in kept if attr in hud_pages.STOOD_IN_FOR else None,
                "state": (
                    "OFF" if not enabled else
                    "HTML" if html_ready else
                    "SHOWN" if shown else "READY"
                ),
            })
        return records

    def _html_overlay_studio(self):
        presets = self.config.get("overlay_layout_presets") or {}
        preset_names = sorted(
            (_text(name, 50) for name in presets if str(name).strip()),
            key=str.casefold,
        )
        try:
            ground_solution = self._ground_target_solution() or {}
            ground_configured = bool(self._ground_target_configured())
            ground_ready = bool(self._ground_target_should_show(ground_solution))
        except Exception:
            ground_solution = {}
            ground_configured = False
            ground_ready = False
        monitors = self._html_overlay_monitors()
        overlays = self._html_overlay_records(
            live=getattr(self, "_html_dashboard_active_page", "") == "overlay-studio",
        )
        for row in overlays:
            monitor = self._html_overlay_monitor_for(row, monitors)
            row["monitor"] = monitor["id"] if monitor else ""
            # Studio draws and bounds each overlay at its real on-screen size,
            # which the overlay host makes design size x display scale.
            scale = float((monitor or {}).get("scale") or 1.0)
            if scale != 1.0:
                for key in ("width", "height"):
                    if isinstance(row.get(key), (int, float)):
                        row[key] = round(row[key] * scale)
        return {
            "desktop": self._html_overlay_desktop(),
            "monitors": monitors,
            "overlays": overlays,
            "presets": preset_names,
            "groups": self._overlay_groups_studio(),
            "visibility": {
                "game_running": getattr(self, "_game_process_running", None),
                "session_closed": getattr(self, "_game_closed", None),
                "main_menu": getattr(self, "_menu_music", "") in {"MainMenu", "CQCMenu"},
                "in_map": getattr(self, "current_gui_focus", -1) in self._MAP_GUI_FOCUS or bool(getattr(self, "_map_music", False)),
                "in_menu": self._in_game_menu(),
            },
            "ground_target": {
                "active": ground_configured,
                "lat": _number(getattr(self, "target_lat", None)) if ground_configured else None,
                "lon": _number(getattr(self, "target_lon", None)) if ground_configured else None,
                "on_planet": bool(getattr(self, "on_planet", False)),
                "navigation_ready": ground_ready,
                "state": _text(ground_solution.get("state") or "OFF", 30),
                "current_available": bool(
                    getattr(self, "current_latitude", None) is not None
                    and getattr(self, "current_longitude", None) is not None
                ),
            },
            "options": {
                "overlay_mouse_passthrough": bool(self.config.get("overlay_mouse_passthrough", True)),
                "hud_animation_intensity": (
                    str(self.config.get("hud_animation_intensity") or "Standard").title()
                    if str(self.config.get("hud_animation_intensity") or "Standard").title() in HUD_ANIMATION_LEVELS
                    else "Standard"
                ),
                "hud_text_scale_percent": _integer(self.config.get("hud_text_scale_percent"), 0),
                "hud_font_face": hud_typography(self.config)["face"],
                "hud_label_size": hud_typography(self.config)["labels"],
                "hud_bright_labels": hud_typography(self.config)["bright"],
                "hud_scene_mode": hud_scene_mode(self.config),
                "hud_distance_from": "home" if self.config.get("hud_distance_from") == "home" else "sol",
                # 6.0.1: its size, whether it folds itself away, how solid its background is and what it shows.
                "hud_size": hud_moments.hud_size(self.config), "hud_fold": bool(self.config.get("hud_fold", False)),
                "hud_glass": hud_moments.hud_glass(self.config), "hud_page_held": hud_pages.held_page(self.config),
                "hud_pages": hud_pages.pages_options(self.config)["mode"],
                # Each overlay's own size, and the HUD's pages whose overlay is on: those aren't the HUD's then.
                **{key: overlay_size(self.config, attr) for attr, key in SIZE_KEYS.items()}, "hud_pages_apart": sorted(hud_pages.pages_apart(self.config)),
                "hud_pages_takeover": hud_pages.pages_options(self.config)["takeover"],
                "hud_pages_text_percent": hud_pages.page_text_percent(self.config),
                "hud_hold_lists": bool(self.config.get("hud_hold_lists", True)),
                # 5.8.3: the Stream Chat overlay's commands strip.
                "stream_chat_hint": bool(self.config.get("stream_chat_hint", True)),
                "stream_chat_show_chat": bool(self.config.get("stream_chat_show_chat", True)),
                **self._stream_studio_look(),
                **{f"hud_page_{page}": page in hud_pages.pages_options(self.config)["enabled"] for page in hud_pages.PAGES[1:]},
                "overlay_text_scale_percent": _integer(self.config.get("overlay_text_scale_percent"), 100),
                "overlay_frame_rate": overlay_frame_rate(self.config),
                "overlay_hide_when_game_closed": bool(self.config.get("overlay_hide_when_game_closed", True)),
                # The page redraws every switch from these (5.5.3.4: the Dark
                # box fix's switch went back to off without it).
                "overlay_transparency_fix": bool(self.config.get("overlay_transparency_fix", False)),
                "overlay_classic_windows": bool(self.config.get("overlay_classic_windows", False)),
                "layout_mode": HtmlOverlayServer.layout_mode,
                # The show/hide-all curtain (the header's ALL switch and the
                # all-overlays hotkey share it).
                "all_hidden": bool(getattr(self, "_overlay_hotkey_global_hidden", False)),
                "overlay_opacity_percent": round(overlay_opacity_ratio(self.config) * 100),
                "rebuy_warnings_enabled": bool(self.config.get("rebuy_warnings_enabled", True)),
                "toast_fss_signals_enabled": bool(self.config.get("toast_fss_signals_enabled", True)),
                "toast_dss_signals_enabled": bool(self.config.get("toast_dss_signals_enabled", True)),
                "data_risk_warnings_enabled": bool(self.config.get("data_risk_warnings_enabled", True)),
                "prospector_hud_timeout_s": _integer(self.config.get("prospector_hud_timeout_s"), 45),
                "gravity_warning_hud_timeout_s": _integer(self.config.get("gravity_warning_hud_timeout_s"), 20),
                "station_info_auto_hide_enabled": bool(self.config.get("station_info_auto_hide_enabled", False)),
                "survey_codex_flags": bool(self.config.get("survey_codex_flags", True)),
                "survey_spansh_bodies": bool(self.config.get("survey_spansh_bodies", True)),
                "station_info_timeout_s": _integer(self.config.get("station_info_timeout_s"), 30),
                "contact_scope_timeout_s": _integer(self.config.get("contact_scope_timeout_s"), 45),
                "jump_info_linger_s": linger_seconds(self.config),
                **colony_overlay_options(self.config),
                "colony_show_on_right_panel": bool(self.config.get("colony_show_on_right_panel", True)),
                "colony_hide_other_overlays": bool(self.config.get("colony_hide_other_overlays", False)),
                "heartbeat_orb_size": orb_size(self.config),
                **companions.display_options(self.config),
                "aster_hud_size": _integer(self.config.get("aster_hud_size"), 144),
                "aster_hud_accent": companions.display_accent({**self.config, "companion_identity": "aster"}),
                "aster_hud_motion": bool(self.config.get("aster_hud_motion", True)),
                "aster_hud_liveliness": self.config.get("aster_hud_liveliness", "standard"),
                "galaxy_minimap_size": galaxy_minimap_hud.minimap_options(self.config)["size"],
                "galaxy_minimap_view": galaxy_minimap_hud.minimap_options(self.config)["view"],
                "rhino_map_show": surface_map.surface_options(self.config)["mode"],
                "rhino_map_up": surface_map.surface_options(self.config)["up"],
                "rhino_map_range": surface_map.surface_options(self.config)["range"],
                "rhino_map_size": rhino_map_size(self.config),
                "rhino_map_view": surface_map.surface_options(self.config)["view"],
                "rhino_map_spacing": surface_map.surface_options(self.config)["spacing"],
                "galaxy_minimap_route": galaxy_minimap_hud.minimap_options(self.config)["route"],
                "galaxy_minimap_labels": galaxy_minimap_hud.minimap_options(self.config)["labels"],
                "galaxy_minimap_spansh": galaxy_minimap_hud.minimap_options(self.config)["spansh"],
                "galaxy_minimap_capsules": galaxy_minimap_hud.minimap_options(self.config)["capsules"],
                "galaxy_minimap_orders": galaxy_minimap_hud.minimap_options(self.config)["orders"],
                "galaxy_minimap_text_scale_percent": heartbeat_text_size(self.config.get("galaxy_minimap_text_scale_percent")),
                "galaxy_minimap_region_text_percent": heartbeat_text_size(self.config.get("galaxy_minimap_region_text_percent")),
                "rig_tracker_show_holds": bool(self.config.get("rig_tracker_show_holds", True)),
                **{f"rig_tracker_{name}": shown for name, shown in rig_sections.section_options(self.config).items()},
                "rig_tracker_spacing_m": rig_spacing_m(self.config),
                "rig_tracker_warn_m": rig_warn_m(self.config),
                "rig_tracker_drop_m": rig_drop_m(self.config),
                "postcard_hold_s": postcards.postcard_options(self.config)["hold"],
                "postcard_photo": postcards.postcard_options(self.config)["photo"],
                "postcard_size": postcards.postcard_options(self.config)["size"],
                **{f"galnet_ticker_{key}": value for key, value in ticker_options(self.config).items()},
                **{f"music_player_{key}": value for key, value in music_overlay_options(self.config).items()},
                "heartbeat_eye_color": eye_color(self.config),
                "heartbeat_liveliness": liveliness(self.config),
                "heartbeat_idle_motion": idle_motion(self.config),
                "heartbeat_frame_rate": heartbeat_frame_rate(self.config),
                "heartbeat_thoughts": watcher_mind.frequency(self.config),
                "heartbeat_personality": watcher_mind.personality(self.config),
                "heartbeat_thought_backdrop": watcher_mind.thought_style(self.config)["backdrop"],
                "heartbeat_thought_heading": watcher_mind.thought_style(self.config)["heading"],
                "heartbeat_thought_side": thought_side_setting(self.config),
                "heartbeat_text_scale_percent": heartbeat_text_size(self.config.get("heartbeat_text_scale_percent")),
                "heartbeat_thought_colour": watcher_mind.thought_style(self.config)["colour"],
                "heartbeat_thought_size": watcher_mind.thought_style(self.config)["size"],
                "heartbeat_thought_hold": watcher_mind.thought_style(self.config)["hold"],
                "gravity_warning_threshold_g": _number(self.config.get("gravity_warning_threshold_g"), 3.0),
                "hud_crt_enabled": bool(self.config.get("hud_crt_enabled", True)),
                "hud_crt_motion_enabled": bool(self.config.get("hud_crt_motion_enabled", True)),
                "hud_crt_intensity": _text(self.config.get("hud_crt_intensity") or "Subtle", 20).title(),
            },
        }

    def _html_overlay_row(self, overlay_id):
        overlay_id = _text(overlay_id, 50)
        spec = next(
            (item for item in self._OVERLAY_POSITION_SPECS if item[0] == overlay_id),
            None,
        )
        if spec is None:
            return None
        return spec

    def _html_overlay_position(self, overlay_id, x, y, *, persist=False, preview=False):
        spec = self._html_overlay_row(overlay_id)
        if spec is None:
            return False
        attr, _x_key, _y_key = spec
        records = {row["id"]: row for row in self._html_overlay_records()}
        record = records.get(attr) or {}
        desktop = self._html_overlay_desktop()
        width = max(20, _integer(record.get("width"), DEFAULT_SIZES.get(attr, (320, 160))[0]))
        height = max(20, _integer(record.get("height"), DEFAULT_SIZES.get(attr, (320, 160))[1]))
        # Bound by the size the overlay really takes on screen there.
        scale = monitor_scale(_integer(x, 0) + width // 2, _integer(y, 0) + height // 2)
        width, height = round(width * scale), round(height * scale)
        left, top = desktop["left"], desktop["top"]
        right, bottom = left + desktop["width"], top + desktop["height"]
        x = max(left, min(_integer(x, left), right - width))
        y = max(top, min(_integer(y, top), bottom - height))
        # Geometry and the lightweight HTML-host window channel stay live
        # during the drag, but the expensive full Dashboard model and config
        # write are deferred until pointer-up.
        self._set_overlay_position(attr, x, y, authority_s=3.0)
        if persist:
            self._persist_config()
        if not preview or persist:
            self._schedule_html_dashboard_publish(immediate=True)
        return True

    def _html_overlay_snap(self, overlay_id):
        records = {row["id"]: row for row in self._html_overlay_records()}
        selected = records.get(overlay_id)
        if selected is None:
            return False
        # Snap to the edges of the display the surface is on, not the whole
        # desktop: the seam between two monitors is an edge too.
        monitor = self._html_overlay_monitor_for(selected, self._html_overlay_monitors())
        area = monitor or self._html_overlay_desktop()
        left, top = area["left"], area["top"]
        right, bottom = left + area["width"], top + area["height"]
        scale = float((monitor or {}).get("scale") or 1.0)
        width, height = round(selected["width"] * scale), round(selected["height"] * scale)
        x, y = selected["x"], selected["y"]
        candidates_x = [left, max(left, right - width)]
        candidates_y = [top, max(top, bottom - height)]
        for attr, row in records.items():
            if attr == overlay_id:
                continue
            ox, oy = row["x"], row["y"]
            ow, oh = round(row["width"] * scale), round(row["height"] * scale)
            candidates_x.extend((ox, ox + ow, ox - width, ox + ow - width))
            candidates_y.extend((oy, oy + oh, oy - height, oy + oh - height))
        nearest_x = min(candidates_x, key=lambda value: abs(value - x))
        nearest_y = min(candidates_y, key=lambda value: abs(value - y))
        if abs(nearest_x - x) <= 20:
            x = nearest_x
        if abs(nearest_y - y) <= 20:
            y = nearest_y
        return self._html_overlay_position(overlay_id, x, y, persist=True)

    def _html_overlay_toggle(self, overlay_id):
        spec = self._html_overlay_row(overlay_id)
        key = OVERLAY_ENABLE_KEYS.get(overlay_id)
        if spec is None or not key:
            return False
        previous = bool(self.config.get(key, False))
        self.config[key] = not previous
        # Switched on, it's there: a shortcut that hid it earlier doesn't still.
        for names in (getattr(self, "_overlay_hotkey_hidden", None), getattr(self, "_overlay_hotkey_restore", None)):
            if names:
                names.discard(overlay_id)
        # Switched on by you, it has its window, even where a Tall HUD would have stood in for it.
        kept = self.config.get("hud_tall_keep")
        if not previous and self.config.get("overlay_enabled", True) and overlay_id in hud_pages.covered_overlays(self.config):
            self.config["hud_tall_keep"] = sorted({*hud_pages.kept_beside_tall(self.config), overlay_id})
        try:
            if overlay_id == "ground_popup":
                self.ground_popup_enabled = not previous
                self.update_ground_target_ui()
            self._apply_runtime_feature_toggles()
        except Exception:
            self.config[key], self.config["hud_tall_keep"] = previous, kept or []
            if overlay_id == "ground_popup":
                self.ground_popup_enabled = previous
            return False
        self._persist_config()
        try:
            self.add_event_feed_entry(
                "SYSTEM",
                f"{OVERLAY_LABELS.get(overlay_id, overlay_id)} "
                f"{'enabled' if not previous else 'disabled'} in Overlay Studio",
                severity="INFO",
            )
        except Exception:
            pass
        spec = OVERLAY_SPEC_BY_ATTR.get(overlay_id)
        if spec is not None and hasattr(self, "_api_publish"):
            self._api_publish("overlay", {"id": spec.overlay_id, "studio_id": overlay_id, "enabled": not previous})
        self._schedule_html_dashboard_publish(immediate=True)
        return True

    # An overlay's own opacity (5.5.3.3): 40-100%, or 0 to follow the one
    # set for all overlays.
    _OWN_OPACITY_CHOICES = (0, 100, 90, 80, 70, 60, 50, 40)

    def _own_opacities(self):
        """{Studio id: percent} for the overlays with their own opacity."""
        mapping = self.config.get("overlay_opacity_by_overlay")
        out = {}
        for attr, percent in (mapping.items() if isinstance(mapping, dict) else ()):
            value = _integer(percent, 0)
            if attr in OVERLAY_SPEC_BY_ATTR and 40 <= value <= 100:
                out[attr] = value
        return out

    def _apply_own_opacities(self):
        return HtmlOverlayServer.set_overlay_opacities(
            {OVERLAY_SPEC_BY_ATTR[attr].overlay_id: value / 100.0 for attr, value in self._own_opacities().items()})

    def _set_overlay_own_opacity(self, overlay_id, percent):
        """Overlay Studio inspector: this overlay's own opacity, or 0 to
        follow the one for all overlays."""
        if overlay_id not in OVERLAY_SPEC_BY_ATTR:
            return False
        value = _integer(percent, 0)
        if value not in self._OWN_OPACITY_CHOICES:
            return False
        own = self._own_opacities()
        if value:
            own[overlay_id] = value
        else:
            own.pop(overlay_id, None)
        self.config["overlay_opacity_by_overlay"] = own
        self._persist_config()
        self._apply_own_opacities()
        self._schedule_html_dashboard_publish(immediate=True)
        return True

    def _set_overlay_own_text(self, overlay_id, size):
        """Overlay Studio inspector: this overlay's own text size, or 0 to
        follow the one for all overlays (5.5.4). The Watcher's words keep
        theirs on the Watcher page."""
        key = TEXT_SIZE_KEYS.get(overlay_id)
        if key is None or overlay_id == "heartbeat_hud":
            return False
        value = _integer(size, -1)
        if value not in TEXT_SIZES:
            return False
        self.config[key] = value
        # The same refresh the Studio's other settings run: windows resize.
        self._html_overlay_settings_save({})
        return True

    # Status.json GuiFocus: the Galaxy Map, the System Map and the Orrery.
    _MAP_GUI_FOCUS = {6, 7, 8}
    # Menus (5.7.1). GuiFocus: the four ship panels, station services and the
    # Codex. Screens with no GuiFocus of their own are told by the journal's
    # Music event: the main menus, carrier management, Powerplay, Squadrons.
    # The game says nothing when the pause (Esc) menu opens.
    _MENU_GUI_FOCUS = {1, 2, 3, 4, 5, 11}
    MENU_MUSIC = frozenset({"MainMenu", "CQCMenu", "FleetCarrier_Managment", "FleetCarrier_Management",
                            "GalacticPowers", "Squadrons", "Codex"})
    MAP_MUSIC = frozenset({"GalaxyMap", "SystemMap"})

    def _map_keep_visible(self):
        """Overlays (Studio ids) that stay on screen with a map open."""
        keep = self.config.get("overlay_map_keep_visible")
        return {str(item) for item in keep} if isinstance(keep, (list, tuple, set)) else set()

    def _menu_hidden(self):
        """Overlays (Studio ids) that hide while a menu is open: each overlay's own choice (5.8.4)."""
        hide = self.config.get("overlay_menu_hide")
        return {str(item) for item in hide} if isinstance(hide, (list, tuple, set)) else set()

    def _in_game_menu(self):
        return (getattr(self, "current_gui_focus", -1) in self._MENU_GUI_FOCUS
                or bool(getattr(self, "_menu_music", "")))

    def _observe_menu_music(self, track):
        """The journal's Music event (and LoadGame/Shutdown, with no track):
        a menu screen opened or closed. Hides or shows the overlays when it did."""
        # Status.json's GuiFocus can lag the galaxy map by seconds; the
        # journal's Music event doesn't (5.7.8), so a map track hides at once.
        map_music = track in self.MAP_MUSIC
        if map_music != bool(getattr(self, "_map_music", False)) and track is not None:
            self._map_music = map_music
            self._apply_map_overlay_hiding()
        menu = track if track in self.MENU_MUSIC else ""
        if menu == getattr(self, "_menu_music", ""):
            return
        self._menu_music = menu
        self._apply_map_overlay_hiding()

    def _apply_map_overlay_hiding(self):
        """While a map or a menu is open, hide the overlays that chose to hide
        there (each overlay's own Hide on maps / Hide in menus in Overlay Studio)."""
        focus = getattr(self, "current_gui_focus", -1)
        hidden = set()
        if focus in self._MAP_GUI_FOCUS or getattr(self, "_map_music", False):
            keep = self._map_keep_visible()
            hidden = {spec.overlay_id for attr, spec in OVERLAY_SPEC_BY_ATTR.items() if attr not in keep}
        if self._in_game_menu():
            menu = self._menu_hidden()
            hidden |= {spec.overlay_id for attr, spec in OVERLAY_SPEC_BY_ATTR.items() if attr in menu}
        if bool(self.config.get("overlay_hide_when_game_closed", True)):
            if getattr(self, "_game_process_running", None) is False:
                hidden |= {spec.overlay_id for attr, spec in OVERLAY_SPEC_BY_ATTR.items() if attr not in self.GAME_OFF_KEEP}
            elif getattr(self, "_game_closed", False) or getattr(self, "_menu_music", "") in {"MainMenu", "CQCMenu"}:
                keep = self.GAME_CLOSED_KEEP | self.GAME_OFF_KEEP
                hidden |= {spec.overlay_id for attr, spec in OVERLAY_SPEC_BY_ATTR.items() if attr not in keep}
        # Overlay groups (5.8.1): what the groups that are on (and off) leave hidden.
        groups_hidden = getattr(self, "_overlay_groups_hidden", None)
        if callable(groups_hidden):
            hidden |= groups_hidden()
        if self.config.get("colony_hide_other_overlays", False) and getattr(self.features.get("colonisation"), "overlay_showing", False):
            # While the Construction Needs panel is up: it, the Navigation
            # HUD, notifications, gravity warnings and the heartbeat stay.
            hidden |= {spec.overlay_id for attr, spec in OVERLAY_SPEC_BY_ATTR.items() if attr not in self._COLONY_FOCUS_KEEP}
        return HtmlOverlayServer.set_overrides(hidden=hidden)

    GAME_CLOSED_KEEP = frozenset({"music_player_hud"})
    # 5.8.6.2: the companion keeps you company with Elite closed too.
    GAME_OFF_KEEP = frozenset({"heartbeat_hud"})

    def _init_game_visibility(self):
        from voidcompass.core.elite_binds import game_running

        self._game_closed = True
        self._game_process_running = None
        self._game_session_revision = 0
        self._game_process_pending = False
        running = game_running()
        if running:
            # 5.8.6: started mid-session, the journal catch-up resumes after the
            # session's LoadGame and never replays it, so every overlay stayed
            # hidden as if the game were closed. The journal says whether it is.
            from voidcompass.core.journal_files import session_open
            from voidcompass.core.platform_support import detect_elite_journal_path
            try:
                folder = self.config.get("journal_path") or detect_elite_journal_path()
                self._game_closed = session_open(folder) is not True
            except Exception:
                pass
        self._observe_game_process(running)
        self._apply_map_overlay_hiding()

    def _observe_game_session(self, event, startup_replay=False):
        if event not in {"LoadGame", "Shutdown"}:
            return
        self._game_session_revision = getattr(self, "_game_session_revision", 0) + 1
        self._game_closed = event == "Shutdown"
        if event == "LoadGame":
            if startup_replay:
                # Old journal state cannot reopen overlays with no game running.
                self._game_closed = getattr(self, "_game_process_running", None) is False
            else:
                self._game_process_running = True
        if not startup_replay:
            self.current_gui_focus = -1
        self._menu_music = ""
        self._map_music = False
        self._apply_map_overlay_hiding()

    def _observe_game_process(self, running):
        if running is None:
            return
        before = (getattr(self, "_game_process_running", None), getattr(self, "_game_closed", None))
        self._game_process_running = bool(running)
        if not running:
            self._game_closed = True
        # Launching the executable alone doesn't mean a commander has loaded.
        self._apply_map_overlay_hiding()
        if before != (self._game_process_running, getattr(self, "_game_closed", None)):
            publish = getattr(self, "_schedule_html_dashboard_publish", None)
            if callable(publish):
                publish(immediate=True)

    def _tick_game_process(self):
        """Keep watching through exits and launches, including crashes."""
        if not getattr(self, "is_running", False):
            return
        if not getattr(self, "_game_process_pending", False):
            from voidcompass.core.elite_binds import game_running

            self._game_process_pending = True
            revision = getattr(self, "_game_session_revision", 0)

            def deliver(running):
                self._game_process_pending = False
                if (getattr(self, "is_running", False)
                        and revision == getattr(self, "_game_session_revision", 0)):
                    self._observe_game_process(running)

            def worker():
                try:
                    running = game_running()
                except Exception:
                    running = None
                if self._ui_post(lambda: deliver(running), key="game-process") is False:
                    self._game_process_pending = False

            threading.Thread(target=worker, name="GameProcessCheck", daemon=True).start()
        self.root.call_later(2000, self._tick_game_process)

    def _overlay_groups_studio(self):
        """The groups for Overlay Studio and the header: theirs, the activities
        and each group hotkey's key."""
        from voidcompass.core import overlay_groups
        brief = self._overlay_groups_brief() if callable(getattr(self, "_overlay_groups_brief", None)) else {"groups": []}
        keys = {slot: str(self.config.get(f"overlay_hotkey_group_{slot}") or "") for slot in range(1, overlay_groups.MAX_GROUPS + 1)}
        return {**brief, "activities": [list(item) for item in overlay_groups.ACTIVITIES], "max": overlay_groups.MAX_GROUPS,
                "keys": {slot: key for slot, key in keys.items() if key}}

    def _set_overlay_map_hiding(self, overlay_id, hide):
        """Overlay Studio inspector: whether one overlay hides on the maps."""
        if overlay_id not in OVERLAY_SPEC_BY_ATTR:
            return False
        keep = self._map_keep_visible()
        if hide:
            keep.discard(overlay_id)
        else:
            keep.add(overlay_id)
        self.config["overlay_map_keep_visible"] = sorted(keep)
        self._persist_config()
        self._apply_map_overlay_hiding()
        self._schedule_html_dashboard_publish(immediate=True)
        return True

    def _set_overlay_tall_keep(self, overlay_id, keep):
        """Overlay Studio inspector: whether one overlay keeps its window beside a Tall Navigation HUD."""
        if overlay_id not in hud_pages.STOOD_IN_FOR:
            return False
        kept = set(hud_pages.kept_beside_tall(self.config)) - {overlay_id}
        self.config["hud_tall_keep"] = sorted(kept | {overlay_id} if keep else kept)
        self._persist_config()
        self._hud_pages_apply_settings()
        self._schedule_html_dashboard_publish(immediate=True)
        return True

    def _set_overlay_menu_hiding(self, overlay_id, hide):
        """Overlay Studio inspector: whether one overlay hides in the menus."""
        if overlay_id not in OVERLAY_SPEC_BY_ATTR:
            return False
        menu = self._menu_hidden()
        if hide:
            menu.add(overlay_id)
        else:
            menu.discard(overlay_id)
        self.config["overlay_menu_hide"] = sorted(menu)
        self._persist_config()
        self._apply_map_overlay_hiding()
        self._schedule_html_dashboard_publish(immediate=True)
        return True

    def _set_every_overlay_hiding(self, where, hide):
        """VISIBILITY's HIDE ALL / SHOW ALL: set every overlay's own map or menu choice at once."""
        ids = sorted(OVERLAY_SPEC_BY_ATTR)
        if where == "maps":
            self.config["overlay_map_keep_visible"] = [] if hide else ids
        elif where == "menus":
            self.config["overlay_menu_hide"] = ids if hide else []
        else:
            return False
        self._persist_config()
        self._apply_map_overlay_hiding()
        self._schedule_html_dashboard_publish(immediate=True)
        return True

    def _set_overlay_layout_mode(self, enabled):
        """Overlay Studio's layout mode: every enabled overlay on screen with
        its outline, so ones that are empty right now can be placed too."""
        if HtmlOverlayServer.set_overrides(layout=bool(enabled)):
            self._schedule_html_dashboard_publish(immediate=True)

    _COLONY_FOCUS_KEEP = frozenset({"colony_needs_hud", "hud", "toast_hud", "achievement_hud", "gravity_warning_hud", "heartbeat_hud"})

    def _html_overlay_option_toggle(self, key, requested_value=None):
        if key == "companion_motion":
            key = companions.display_key(self.config, key)
        allowed = {
            "overlay_mouse_passthrough",
            "rebuy_warnings_enabled",
            "toast_fss_signals_enabled", "toast_dss_signals_enabled",
            "data_risk_warnings_enabled", "station_info_auto_hide_enabled",
            "survey_codex_flags", "survey_spansh_bodies",
            "hud_crt_enabled", "hud_crt_motion_enabled", "hud_bright_labels",
            "heartbeat_idle_motion", "heartbeat_thought_backdrop", "heartbeat_thought_heading", "aster_hud_motion", "axiom_hud_motion", "meridian_hud_motion", "lyra_hud_motion", "nova_hud_motion",
            "parallax_hud_motion", "rivet_hud_motion",
            "galaxy_minimap_route", "galaxy_minimap_labels", "galaxy_minimap_spansh", "galaxy_minimap_capsules", "galaxy_minimap_orders", "postcard_photo",
            "galnet_ticker_show_date", "galnet_ticker_crt_motion", "galnet_ticker_glitch_on_news",
            "rig_tracker_show_holds", "rig_tracker_guide", "rig_tracker_deposit", "stream_chat_hint", "stream_chat_show_chat",
            "hud_pages_takeover", "hud_fold", "hud_hold_lists", "hud_page_expedition", "hud_page_jump", "hud_page_survey", "hud_page_planet", "hud_page_rhino", "hud_page_mining", "hud_page_combat", "hud_page_station", "hud_page_colony", "hud_page_carrier", "hud_page_trade", "hud_page_powerplay",
            "music_player_show_art", "music_player_show_details", "music_player_show_next",
            "overlay_hide_when_game_closed", "overlay_transparency_fix", "overlay_classic_windows",
            "colony_show_carriers", "colony_carrier_delta", "colony_collapse_covered",
            "colony_highlight_almost", "colony_show_on_right_panel",
            "colony_inline_carriers", "colony_hide_other_overlays",
        }
        key = _text(key, 80)
        if key not in allowed:
            return False
        self.config[key] = (
            requested_value if isinstance(requested_value, bool)
            else not bool(self.config.get(key, False))
        )
        if key in companions.shared_display("companion_motion", True):
            self.config.update(companions.shared_display("companion_motion", self.config[key]))
        self._persist_config()
        if key == "overlay_mouse_passthrough":
            self._apply_overlay_mouse_passthrough()
        elif key == "overlay_hide_when_game_closed":
            self._apply_map_overlay_hiding()
        elif key == "overlay_transparency_fix":
            HtmlOverlayServer.set_shape_windows(bool(self.config[key]))
        elif key == "overlay_classic_windows":
            # Takes effect when the overlay host next starts (a restart).
            HtmlOverlayServer.set_classic_windows(bool(self.config[key]))
        elif key in {"hud_crt_enabled", "hud_crt_motion_enabled", "hud_bright_labels"}:
            self.update_hud()
        elif key in {"hud_pages_takeover", "hud_fold", "hud_hold_lists", "survey_codex_flags", "survey_spansh_bodies"} \
                or key.startswith("hud_page_"):
            self._hud_pages_apply_settings()
        elif key in {"heartbeat_idle_motion", "heartbeat_thought_backdrop", "heartbeat_thought_heading", "aster_hud_motion", "axiom_hud_motion", "meridian_hud_motion", "lyra_hud_motion", "nova_hud_motion",
                     "parallax_hud_motion", "rivet_hud_motion"}:
            heartbeat = getattr(self, "heartbeat_hud", None)
            if heartbeat is not None and hasattr(heartbeat, "apply_settings"):
                heartbeat.apply_settings()
        elif key in {"galaxy_minimap_route", "galaxy_minimap_labels", "galaxy_minimap_spansh", "galaxy_minimap_capsules", "galaxy_minimap_orders", "postcard_photo", "postcard_facts", "postcard_note", "postcard_doing"}:
            for attr in ("galaxy_minimap_hud", "postcard_hud"):
                overlay = getattr(self, attr, None)
                if overlay is not None and hasattr(overlay, "apply_settings"):
                    overlay.apply_settings()
        elif key == "station_info_auto_hide_enabled":
            station = getattr(self, "station_info_hud", None)
            if station is not None:
                apply_setting = getattr(station, "apply_auto_hide_setting", None)
                if callable(apply_setting):
                    apply_setting(self, self.config[key])
                elif getattr(self, "current_docked", False) and getattr(self, "current_station_name", None):
                    station.on_docked(self)
                else:
                    station.hide()
        elif key.startswith("music_player_"):
            music = getattr(self, "music_player_hud", None)
            if music is not None:
                music.apply_settings()
        elif key in ("stream_chat_hint", "stream_chat_show_chat"):
            update_stream = getattr(self.features.get("stream_chat"), "_stream_overlay_update", None)
            if callable(update_stream):
                update_stream()
        elif key.startswith("rig_tracker_"):
            update_rigs = getattr(self.features.get("mining"), "_rig_update_overlay", None)
            if callable(update_rigs):
                update_rigs()
        elif key in {"galnet_ticker_show_date", "galnet_ticker_crt_motion", "galnet_ticker_glitch_on_news"}:
            ticker = getattr(self, "galnet_ticker_hud", None)
            if ticker is not None:
                ticker.apply_settings()
        elif key.startswith("colony_"):
            colony = self.features.get("colonisation")
            if colony is not None:
                colony.update_overlay()
            if key == "colony_hide_other_overlays":
                self._apply_map_overlay_hiding()
        self._schedule_html_dashboard_publish(immediate=True)
        return True

    def _html_overlay_settings_save(self, payload):
        payload = dict(payload)
        selected = companions.identity(self.config)
        for key, choices in {
            "companion_size": companions.DISPLAY_SIZES[selected],
            "companion_accent": companions.accent_choices(selected),
            "companion_liveliness": LIVELINESS,
            "companion_focus": ("off", "tracking", "expressive"),
        }.items():
            if key not in payload:
                continue
            value = _integer(payload[key], 0) if key == "companion_size" else payload[key]
            if key == "companion_accent" and selected != "watcher" and value == "hal":
                value = "signature"
            if value not in choices:
                return False
            if key in companions.SHARED_DISPLAY:
                payload.update(companions.shared_display(key, value))
            else:
                # Colour is each companion's own.
                payload[companions.display_key(self.config, key)] = value
        numeric = {
            "overlay_text_scale_percent": (75.0, 200.0, 100.0, True),
            "overlay_opacity_percent": (40.0, 100.0, 100.0, True),
            "prospector_hud_timeout_s": (5.0, 3600.0, 45.0, True),
            "gravity_warning_hud_timeout_s": (5.0, 3600.0, 20.0, True),
            "station_info_timeout_s": (5.0, 3600.0, 30.0, True),
            "contact_scope_timeout_s": (0.0, 3600.0, 45.0, True),
            "gravity_warning_threshold_g": (0.5, 20.0, 3.0, False),
            "rig_tracker_spacing_m": (*SPACING_RANGE_M, SPACING_M, True),
            "rig_tracker_warn_m": (*WARN_RANGE_M, WARN_M, True),
            "rig_tracker_drop_m": (*DROP_RANGE_M, DROP_M, True),
        }
        # Studio saves one field as it changes, so a key missing from the
        # payload keeps the commander's current value rather than resetting.
        for key, (low, high, default, integer) in numeric.items():
            if key not in payload:
                continue
            value = _number(payload.get(key), default)
            value = max(low, min(high, value if value is not None else default))
            self.config[key] = int(round(value)) if integer else round(value, 2)
        if {"rig_tracker_spacing_m", "rig_tracker_warn_m", "rig_tracker_drop_m"} & set(payload):
            for refresh in ("_rig_update_overlay", "_update_rhino_map"):
                update = getattr(self.features.get("mining"), refresh, None)
                if callable(update):
                    update()
        if "overlay_frame_rate" in payload:
            rate = _integer(payload.get("overlay_frame_rate"), 30)
            self.config["overlay_frame_rate"] = rate if rate in OVERLAY_FRAME_RATES else 30
        if "heartbeat_frame_rate" in payload:
            # The Watcher's own Frame rate (5.5.7), for older PCs; 0 follows all overlays.
            rate = _integer(payload.get("heartbeat_frame_rate"), 0)
            self.config["heartbeat_frame_rate"] = rate if rate in HEARTBEAT_FRAME_RATES else 0
        # Applied every save (and at start), so new overlay windows follow it.
        HtmlOverlayServer.frame_rate = overlay_frame_rate(self.config)
        HtmlOverlayServer.set_overlay_frame_rates({"heartbeat": heartbeat_frame_rate(self.config)})
        HtmlOverlayServer.set_opacity(overlay_opacity_ratio(self.config))
        if "hud_crt_intensity" in payload:
            intensity = _text(payload.get("hud_crt_intensity") or "Subtle", 20).title()
            self.config["hud_crt_intensity"] = (
                intensity if intensity in {"Subtle", "Standard", "Strong"} else "Subtle"
            )
        # Navigation HUD type: its own text size (0 follows all overlays; the
        # window grows with it), typeface and small-text size.
        if "hud_text_scale_percent" in payload:
            self.config["hud_text_scale_percent"] = text_size_choice(payload.get("hud_text_scale_percent"))
        if "hud_animation_intensity" in payload:
            intensity = _text(payload.get("hud_animation_intensity"), 20).title()
            self.config["hud_animation_intensity"] = intensity if intensity in HUD_ANIMATION_LEVELS else "Standard"
        if "hud_font_face" in payload:
            face = _text(payload.get("hud_font_face"), 20).casefold()
            self.config["hud_font_face"] = face if face in HUD_FONT_FACES else "cockpit"
        if "hud_label_size" in payload:
            labels = _text(payload.get("hud_label_size"), 20).casefold()
            self.config["hud_label_size"] = labels if labels in HUD_LABEL_SIZES else "standard"
        # 5.8.3: the Stream Chat overlay's look.
        from voidcompass.features.stream_chat.feature import ACCENTS, CARD_STYLES, HEIGHTS, STYLES
        looked = False
        for key, allowed, default in (("stream_chat_style", STYLES, "neon"), ("stream_chat_card", CARD_STYLES, "synthwave"),
                                      ("stream_chat_accent", ACCENTS, "#FF2BD6")):
            if key in payload:
                value = _text(payload.get(key), 40)
                self.config[key] = value if value in allowed else default
                looked = True
        if "stream_chat_height" in payload:
            height = _integer(payload.get("stream_chat_height"), 480)
            self.config["stream_chat_height"] = height if height in HEIGHTS else 480
            looked = True
        if looked:
            stream = self.features.get("stream_chat")
            if stream is not None:
                stream._stream_overlay_last = None
            update_stream = getattr(stream, "_stream_overlay_update", None)
            if callable(update_stream):
                update_stream()
        # Galnet ticker: its length, scroll speed and how much it reads.
        if "galnet_ticker_width" in payload:
            low, high = TICKER_WIDTH_RANGE
            width = _integer(payload.get("galnet_ticker_width"), ticker_options(self.config)["width"])
            self.config["galnet_ticker_width"] = max(low, min(high, width))
        if "galnet_ticker_speed" in payload:
            speed = _text(payload.get("galnet_ticker_speed"), 20).casefold()
            self.config["galnet_ticker_speed"] = speed if speed in TICKER_SPEEDS else "standard"
        if "galnet_ticker_content" in payload:
            content = _text(payload.get("galnet_ticker_content"), 20).casefold()
            self.config["galnet_ticker_content"] = content if content in TICKER_CONTENT else "summary"
        if "galnet_ticker_stories" in payload:
            stories = _integer(payload.get("galnet_ticker_stories"), 5)
            self.config["galnet_ticker_stories"] = stories if stories in TICKER_STORIES else 5
        if "galnet_ticker_text_scale_percent" in payload:
            # 0 follows the overlay-wide text size; otherwise 75-200 %.
            self.config["galnet_ticker_text_scale_percent"] = text_size_choice(payload.get("galnet_ticker_text_scale_percent"))
        # Its CRT screen and signal glitches.
        for key, choices, default in (
            ("galnet_ticker_crt", TICKER_CRT, "follow"),
            ("galnet_ticker_glitch", TICKER_GLITCH, "occasional"),
            ("galnet_ticker_glitch_strength", TICKER_GLITCH_STRENGTH, "standard"),
        ):
            if key in payload:
                choice = _text(payload.get(key), 20).casefold()
                self.config[key] = choice if choice in choices else default
        # The music player overlay: layout, visualizer and colours, text size
        # and how long a pause lasts before it hides.
        for key, choices, default in (
            ("music_player_layout", tuple(MUSIC_LAYOUTS), "card"),
            ("music_player_skin", tuple(MUSIC_SKINS), "deck"),
            ("music_player_visualizer", MUSIC_VISUALIZERS, "bars"),
            ("music_player_colour", MUSIC_COLOURS, "theme"),
            ("music_player_palette", MUSIC_PALETTES, "neon"),
        ):
            if key in payload:
                choice = _text(payload.get(key), 20).casefold()
                self.config[key] = choice if choice in choices else default
        if "music_player_text_scale_percent" in payload:
            self.config["music_player_text_scale_percent"] = text_size_choice(payload.get("music_player_text_scale_percent"))
        if "music_player_auto_hide" in payload:
            wait = _integer(payload.get("music_player_auto_hide"), 0)
            self.config["music_player_auto_hide"] = wait if wait in MUSIC_AUTO_HIDE else 0
        if "music_player_next_count" in payload:
            count = _integer(payload.get("music_player_next_count"), 1)
            self.config["music_player_next_count"] = count if count in MUSIC_NEXT_COUNTS else 1
        # Journal heartbeat orb: its window size and resting eye colour.
        if "jump_info_linger_s" in payload:
            linger = _integer(payload.get("jump_info_linger_s"), 0)
            self.config["jump_info_linger_s"] = linger if linger in JUMP_INFO_LINGER_CHOICES else 0
        if "heartbeat_orb_size" in payload:
            size = _integer(payload.get("heartbeat_orb_size"), orb_size(self.config))
            self.config["heartbeat_orb_size"] = size if size in ORB_SIZES else orb_size(self.config)
        for identity in companions.IDENTITIES[1:]:
            size_key, accent_key, lively_key = (f"{identity}_hud_{suffix}" for suffix in ("size", "accent", "liveliness"))
            if size_key in payload:
                size = _integer(payload[size_key], 144)
                self.config[size_key] = size if size in companions.DISPLAY_SIZES[identity] else 144
            if accent_key in payload:
                self.config[accent_key] = companions.normalize_accent(identity, payload[accent_key])
            if lively_key in payload:
                self.config[lively_key] = payload[lively_key] if payload[lively_key] in LIVELINESS else "standard"
        for focus_key in (*[f"{identity}_hud_focus" for identity in companions.IDENTITIES[1:]], "heartbeat_focus_movement"):
            if focus_key in payload:
                value = payload[focus_key]
                self.config[focus_key] = value if value in ("off", "tracking", "expressive") else "tracking"
        if "heartbeat_eye_color" in payload:
            eye = _text(payload.get("heartbeat_eye_color"), 20).casefold()
            self.config["heartbeat_eye_color"] = eye if eye in EYE_COLORS else "theme"
        if "hud_scene_mode" in payload:
            mode = _text(payload.get("hud_scene_mode"), 10).casefold()
            self.config["hud_scene_mode"] = mode if mode in HUD_SCENE_MODES else "full"
        if "hud_distance_from" in payload:
            self.config["hud_distance_from"] = "home" if _text(payload.get("hud_distance_from"), 10).casefold() == "home" else "sol"
        if "heartbeat_thoughts" in payload:
            thoughts = _text(payload.get("heartbeat_thoughts"), 20).casefold()
            self.config["heartbeat_thoughts"] = thoughts if thoughts in watcher_mind.FREQUENCIES else watcher_mind.DEFAULT_FREQUENCY
        if "heartbeat_personality" in payload:
            nature = _text(payload.get("heartbeat_personality"), 20).casefold()
            self.config["heartbeat_personality"] = nature if nature in watcher_mind.PERSONALITIES else watcher_mind.DEFAULT_PERSONALITY
        for key, choices, default in (
            ("heartbeat_thought_colour", watcher_mind.THOUGHT_COLOURS, "bright"),
            ("heartbeat_thought_size", tuple(watcher_mind.THOUGHT_SIZES), "standard"),
            ("heartbeat_thought_hold", tuple(watcher_mind.THOUGHT_HOLDS), "standard"),
            ("heartbeat_thought_side", THOUGHT_SIDES, "auto"),
        ):
            if key in payload:
                value = _text(payload.get(key), 20).casefold()
                self.config[key] = value if value in choices else default
        # The Galaxy Minimap and Postcards (5.5.3.7).
        for key, choices, default in (
            ("galaxy_minimap_size", galaxy_minimap_hud.SIZES, galaxy_minimap_hud.DEFAULT_SIZE),
            ("postcard_hold_s", postcards.HOLDS, postcards.DEFAULT_HOLD),
            ("hud_pages_text_percent", hud_pages.PAGE_TEXT_SIZES, 100),
        ):
            if key in payload:
                value = _integer(payload.get(key), default)
                self.config[key] = value if value in choices else default
        for key, choices, default in (
            ("galaxy_minimap_view", galaxy_minimap_hud.VIEWS, "route"),
            ("hud_pages", hud_pages.MODES, "auto"),
            ("hud_size", hud_moments.SIZES, "standard"), *((key, PAGE_SIZES, default) for key, default in SIZE_DEFAULTS.items()),
            ("hud_page_held", hud_pages.PAGES, "nav"),
            # The Rhino Map (5.5.18): its size, when it shows, how you look at it, which way is up, its range and the rigs' spacing.
            ("rhino_map_size", tuple(RHINO_MAP_SIZES), "standard"),
            ("rhino_map_show", surface_map.MODES, surface_map.DEFAULT_MODE),
            ("rhino_map_view", surface_map.VIEWS, surface_map.VIEWS[0]),
            ("rhino_map_up", surface_map.ORIENTATIONS, "heading"),
            ("rhino_map_range", surface_map.RANGES, "auto"),
            ("rhino_map_spacing", surface_map.SPACINGS, surface_map.SPACINGS[0]),
            ("postcard_size", tuple(postcards.SIZES), "standard"),
        ):
            if key in payload:
                value = _text(payload.get(key), 20).casefold()
                self.config[key] = value if value in choices else default
        if "hud_glass" in payload:
            self.config["hud_glass"] = _integer(payload.get("hud_glass"), hud_moments.GLASS_DEFAULT)
            self.config["hud_glass"] = hud_moments.hud_glass(self.config)
        if "galaxy_minimap_text_scale_percent" in payload:
            self.config["galaxy_minimap_text_scale_percent"] = heartbeat_text_size(payload.get("galaxy_minimap_text_scale_percent"))
        if "galaxy_minimap_region_text_percent" in payload:
            self.config["galaxy_minimap_region_text_percent"] = heartbeat_text_size(payload.get("galaxy_minimap_region_text_percent"))
        if "heartbeat_text_scale_percent" in payload:
            # The Watcher's own text size (5.5.3.5): one of its list's sizes,
            # 0 following all overlays.
            self.config["heartbeat_text_scale_percent"] = heartbeat_text_size(payload.get("heartbeat_text_scale_percent"))
        if "heartbeat_liveliness" in payload:
            lively = _text(payload.get("heartbeat_liveliness"), 20).casefold()
            self.config["heartbeat_liveliness"] = lively if lively in LIVELINESS else "standard"
        self._persist_config()
        heartbeat = getattr(self, "heartbeat_hud", None)
        if heartbeat is not None and hasattr(heartbeat, "apply_settings"):
            heartbeat.apply_settings()
        ticker = getattr(self, "galnet_ticker_hud", None)
        if ticker is not None and hasattr(ticker, "apply_settings"):
            ticker.apply_settings()
        music = getattr(self, "music_player_hud", None)
        if music is not None and hasattr(music, "apply_settings"):
            music.apply_settings()
        for attr in ("galaxy_minimap_hud", "postcard_hud"):
            overlay = getattr(self, attr, None)
            if overlay is not None and hasattr(overlay, "apply_settings"):
                overlay.apply_settings()
        if {"hud_pages", "hud_pages_text_percent", "hud_size", "hud_glass", "hud_page_held"} & set(payload):
            self._hud_pages_apply_settings()
        if {"rhino_map_show", "rhino_map_view", "rhino_map_up", "rhino_map_range", "rhino_map_size", "rhino_map_spacing"} & set(payload):
            surface = getattr(self.features.get("mining"), "_update_rhino_map", None)
            if callable(surface):
                surface()
        self.update_hud()
        station = getattr(self, "station_info_hud", None)
        if station is not None and getattr(self, "current_docked", False):
            station.on_docked(self)
        contact_scope = getattr(self, "contact_scope_hud", None)
        if contact_scope is not None:
            apply_timer = getattr(contact_scope, "apply_auto_hide_setting", None)
            if callable(apply_timer):
                apply_timer()
        self._schedule_html_dashboard_publish(immediate=True)
        return True

    def _handle_html_overlay_studio_command(self, payload):
        operation = _text(payload.get("operation"), 40).casefold()
        overlay_id = _text(payload.get("overlay_id"), 50)
        if operation == "set_opacity":
            sequence = max(0, _integer(payload.get("sequence"), 0))
            if sequence and sequence < getattr(self, "_html_overlay_opacity_sequence", 0):
                return True
            if sequence:
                self._html_overlay_opacity_sequence = sequence
            current = _integer(self.config.get("overlay_opacity_percent"), 100)
            requested = _number(payload.get("value"), current)
            opacity = int(round(max(40, min(100, requested))))
            if opacity != current:
                self.config["overlay_opacity_percent"] = opacity
                HtmlOverlayServer.set_opacity(opacity / 100.0)
                self._persist_config()
                self.update_hud()
                self._schedule_html_dashboard_publish(immediate=True)
            return True
        if operation == "move":
            sequence = max(0, _integer(payload.get("sequence"), 0))
            seen = getattr(self, "_html_overlay_move_sequences", None)
            if not isinstance(seen, dict):
                seen = self._html_overlay_move_sequences = {}
            if sequence and sequence < _integer(seen.get(overlay_id), 0):
                return True
            if sequence:
                seen[overlay_id] = sequence
            return self._html_overlay_position(
                overlay_id, payload.get("x"), payload.get("y"),
                persist=bool(payload.get("commit")),
                preview=not bool(payload.get("commit")),
            )
        if operation == "hide_all":
            # The command deck header's ALL switch: the all-overlays hotkey's
            # curtain. Every overlay keeps its own on/off setting underneath.
            self._handle_overlay_hotkey("toggle_all")
            return True
        if operation == "tall_keep":
            return self._set_overlay_tall_keep(overlay_id, bool(payload.get("keep")))
        if operation == "map_hiding":
            return self._set_overlay_map_hiding(overlay_id, bool(payload.get("hide")))
        if operation == "menu_hiding":
            return self._set_overlay_menu_hiding(overlay_id, bool(payload.get("hide")))
        if operation == "every_hiding":
            return self._set_every_overlay_hiding(str(payload.get("where") or ""), bool(payload.get("hide")))
        if operation == "own_opacity":
            return self._set_overlay_own_opacity(overlay_id, payload.get("value"))
        if operation == "own_text":
            return self._set_overlay_own_text(overlay_id, payload.get("value"))
        if operation == "layout_mode":
            self._set_overlay_layout_mode(bool(payload.get("enabled")))
            return True
        if operation == "toggle":
            return self._html_overlay_toggle(overlay_id)
        if operation == "bring_back":
            return self._overlay_bring_back(overlay_id)
        if operation == "group_save":
            return self._overlay_group_save(payload.get("group") or {})
        if operation == "group_delete":
            return self._overlay_group_delete(_text(payload.get("group_id"), 40))
        if operation == "group_toggle":
            return self._overlay_group_toggle(_text(payload.get("group_id"), 40))
        if operation == "group_member":
            return self._overlay_group_member(_text(payload.get("group_id"), 40), _text(payload.get("overlay_id"), 50),
                                              bool(payload.get("member")))
        if operation == "group_move":
            return self._overlay_group_move(_text(payload.get("group_id"), 40), payload.get("step"))
        if operation == "snap":
            return self._html_overlay_snap(overlay_id)
        if operation == "reset":
            x, y = DEFAULT_POSITIONS.get(overlay_id, (30, 30))
            return self._html_overlay_position(overlay_id, x, y, persist=True)
        if operation == "toggle_option":
            return self._html_overlay_option_toggle(
                payload.get("key"), payload.get("value"),
            )
        if operation == "save_settings":
            return self._html_overlay_settings_save(payload)
        if operation == "save_preset":
            name = _text(payload.get("name"), 50)
            if not name:
                return False
            presets = self.config.setdefault("overlay_layout_presets", {})
            presets[name] = {
                row["id"]: {"x": row["x"], "y": row["y"]}
                for row in self._html_overlay_records()
            }
            self._persist_config()
            self._schedule_html_dashboard_publish(immediate=True)
            return True
        if operation == "apply_preset":
            name = _text(payload.get("name"), 50)
            preset = (self.config.get("overlay_layout_presets") or {}).get(name)
            if not isinstance(preset, dict):
                return False
            applied = False
            for attr, position in preset.items():
                if not isinstance(position, dict) or self._html_overlay_row(attr) is None:
                    continue
                applied = self._html_overlay_position(
                    attr, position.get("x"), position.get("y"), persist=False,
                ) or applied
            if applied:
                self._persist_config()
            return applied
        if operation == "delete_preset":
            name = _text(payload.get("name"), 50)
            presets = self.config.get("overlay_layout_presets") or {}
            if name not in presets:
                return False
            presets.pop(name, None)
            self._persist_config()
            self._schedule_html_dashboard_publish(immediate=True)
            return True
        return False
