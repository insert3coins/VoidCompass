import logging
import os
import json
import re
from voidcompass.core.platform_support import application_dir, default_screenshot_path, detect_elite_journal_path
from voidcompass.core.overlay_registry import OVERLAY_ENABLE_DEFAULTS, SIZE_DEFAULTS
from voidcompass.core import companions, overlay_places
from voidcompass.core.kept import Kept
from voidcompass.features import catalog as _features


def _get_config_file():
    # Packaged Windows builds are portable and keep writable state beside the
    # executable. Source runs retain the existing working-directory behaviour
    # used by development and tests.
    return str(application_dir() / "config.json")


CONFIG_FILE = _get_config_file()
PROFILE_DIR = str(application_dir() / "profiles")
PROFILE_CONFIG_NAME = "config.json"


def _drop_retired_watcher_settings(values):
    if not isinstance(values, dict):
        return False
    removed = False
    for key in list(values):
        if str(key).startswith("watcher_" + "llm_"):
            values.pop(key)
            removed = True
    for profile in (values.get("commander_profiles") or {}).values():
        removed = _drop_retired_watcher_settings(profile) or removed
    return removed


RETIRED_COMPASS_CONFIG_KEYS = (
    "voice_callouts_enabled",
    "voice_safety_enabled",
    "voice_exploration_enabled",
    "voice_navigation_enabled",
    "voice_objectives_enabled",
    "voice_cache_enabled",
    "voice_cache_auto_prune_enabled",
    "voice_cache_retention_days",
    "voice_name",
    "voice_volume",
    "cockpit_memory_enabled",
    "cockpit_ambient_chatter_enabled",
    "cockpit_session_greetings_enabled",
    "cockpit_memory_callbacks_enabled",
    "cockpit_advisor_enabled",
    "cockpit_advisor_level",
    "cockpit_cognition_enabled",
    "cockpit_cognition_learning_enabled",
    "cockpit_exploration_focus_enabled",
    "cockpit_personality_level",
    "cockpit_persona",
    "cockpit_memory_system_limit",
    "cockpit_memory_species_limit",
    "cockpit_memory_ship_limit",
    "cockpit_memory_episode_limit",
    "adaptive_briefings_enabled",
    "adaptive_debriefings_enabled",
)
RETIRED_SYSTEM_INFO_CONFIG_KEYS = (
    "overlay_hotkey_system_info",
    "system_info_enabled",
    "system_info_timeout_s",
    "system_info_hud_x",
    "system_info_hud_y",
)
# The Hatchling was removed in 5.7.8. Its pet file stays on disk, unread.
RETIRED_HATCHLING_CONFIG_KEYS = (
    "hatchling_overlay_enabled", "hatchling_hud_x", "hatchling_hud_y", "overlay_hotkey_hatchling",
    "hatchling_text_scale_percent", "hatchling_look", "hatchling_pet_size", "hatchling_roam",
    "hatchling_needs", "hatchling_chatter", "hatchling_speech", "hatchling_glow", "hatchling_sounds",
)
# 6.0.1: how the Survey overlay drew itself before it was made new (its switch, place and text size are still its own).
RETIRED_SURVEY_CONFIG_KEYS = (
    "survey_status_show_all_bodies", "survey_species_lists", "survey_grow_to", "survey_spotlight_rotation", "survey_spotlight_threshold",
    "hud_survey_open", "hud_survey_version",
)
DEPRECATED_CONFIG_KEYS = (
    'hud_anim_interval_ms',
    'hud_animation_cadence_version',
    'engineer_window_geometry',
    'bgs_window_geometry',
    'carrier_window_geometry',
    'colonisation_window_geometry',
    'mining_geometry',
    'profile_dashboard_geometry',
    'value_ledger_geometry',
    'colonisation_planner_geometry',
    'achievement_window_geometry',
    'scan_overlay_enabled',
    'scan_hud_x',
    'scan_hud_y',
    'discord_webhook',
    'discord_enabled',
    'discord_live_enabled',
    'discord_fleet_enabled',
    'discord_msg_id',
    'discord_msg_system',
    'discord_fc_msg_id',
    'discord_fc_last_status_note',
    'discord_fc_last_state',
    'fc_watch_name',
    'fc_watch_status',
    'fc_watch_destination',
    'fc_watch_departure',
    'fc_watch_state',
    'fleet_carrier_watcher_geometry',
    'fc_discord_enabled',
    'fc_discord_webhook',
    'fc_discord_public_webhook',
    'fc_discord_user_id',
    'fc_discord_jump_plotted',
    'fc_discord_jump_plotted_ping',
    'fc_discord_jump_completed',
    'fc_discord_jump_completed_ping',
    'fc_discord_jump_cancelled',
    'fc_discord_jump_cancelled_ping',
    'fc_discord_cooldown_finished',
    'fc_discord_cooldown_finished_ping',
    'fc_notes',
    'bio_overlay_enabled',
    'bio_hud_x',
    'bio_hud_y',
    'cockpit_llm_enabled',
    'cockpit_llm_advisor_enabled',
    'cockpit_llm_auto_start',
    'cockpit_llm_unload_on_shutdown',
    'cockpit_llm_model',
    'cockpit_llm_inference_profile',
    'cockpit_llm_advisor_level',
    'cockpit_llm_timeout_s',
    'overlay_hotkey_trade',
    'overlay_hotkey_colony',
    'trade_overlay_enabled',
    'trade_eddn_upload_enabled',
    'trade_log_auto_prune_enabled',
    'trade_hud_x',
    'trade_hud_y',
    'big_trade_profit_threshold',
    'trade_window_geometry',
    'trade_route_form',
    'trade_log_retention_days',
    'colony_overlay_enabled',
    'colony_overlay_show_trips',
    'colony_overlay_site_only',
    'colony_overlay_sort_mode',
    'colony_overlay_x',
    'colony_overlay_y',
    'colony_overlay_w',
    'colony_overlay_h',
    'colony_overlay_font_scale',
    'adaptive_overlay_scenes_enabled',
    'adaptive_overlay_scenes',
    'achievements_disabled_categories',
    'exploration_focus_enabled',
    'exploration_focus_migrated',
    'dashboard_compact_mode',
    'dashboard_compact_geometry',
    'dashboard_expanded_geometry',
    'dashboard_window_geometry_version',
    # Target sounds were removed in 5.8.1; the Rhino Compass and Rhino Status
    # were folded into the Rig Tracker.
    'target_sounds',
    'rhino_compass_overlay_enabled', 'rhino_compass_hud_x', 'rhino_compass_hud_y', 'rhino_compass_width',
    'rhino_compass_span', 'rhino_compass_text_scale_percent', 'overlay_hotkey_rhino_compass',
    'rhino_status_overlay_enabled', 'rhino_status_compass', 'rhino_status_guide', 'rhino_status_deposit',
    'rhino_status_targets', 'rhino_status_status', 'rhino_status_hud_x', 'rhino_status_hud_y', 'rhino_status_width',
    'rhino_status_text_scale_percent', 'overlay_hotkey_rhino_status',
    # 5.8.3: the Rig Tracker's NEAREST and STATUS sections went (the rigs, the
    # deposit and the rig radar's line say what matters; the Rhino Map the rest).
    'rig_tracker_targets', 'rig_tracker_status',
    # 5.8.3: HERE is a fixed 25 m (it's where a collection ends, too).
    'rig_tracker_here_m',
    # 6.0.1: Pocket Deck has no pairing: any device on your home network opens it by its address.
    'pocket_code', 'pocket_devices',
) + RETIRED_COMPASS_CONFIG_KEYS + RETIRED_SYSTEM_INFO_CONFIG_KEYS + RETIRED_HATCHLING_CONFIG_KEYS
# Overlay/HUD colors are seeded from the active theme at startup; the live
# theme bridge rebinds these module constants and repaints open overlays.
from voidcompass.core import themes as _themes

COLOR_BG = _themes.ACTIVE_PALETTE["bg"]
COLOR_PANEL = _themes.ACTIVE_PALETTE["panel"]
COLOR_ACCENT = _themes.ACTIVE_PALETTE["accent"]
COLOR_ORANGE = _themes.ACTIVE_PALETTE["orange"]
COLOR_TEXT = _themes.ACTIVE_PALETTE["text"]
COLOR_GREEN = _themes.ACTIVE_PALETTE["green"]
COLOR_MUTED = _themes.ACTIVE_PALETTE["muted"]
COLOR_YELLOW = _themes.ACTIVE_PALETTE["yellow"]


PROFILE_TEXT_SETTINGS = (
    # 5.7.8: the page the deck opens on: "last", "overview" or "explore".
    "start_page",
    # 5.7.8: what's said as you target a system: "crew", "tone" (a toast) or "off".
    "target_remarks",
    # 6.0.1: the side a starport's green lights are on as you fly in: "right" or "left".
    "pad_lights",
    # 6.0.1: the end of a carrier that's nearest as you come in to land: "tower" or "engines".
    "pad_carrier_end",
    # 5.8.1: Rhino surface commodities you never mine, comma separated (Settings).
    "rhino_commodities_hidden",
    # 5.7.7: Crew Orders, how often and which kinds.
    "orders_frequency",
    # 5.7.7: crew banter, how often and how many talk.
    "crew_banter",
    "crew_banter_size",
    "crew_banter_length",
    # 5.7.6: who takes each duty on the watch rota.
    "crew_rota_docked",
    "crew_rota_scanning",
    "crew_rota_surface",
    "crew_rota_route",
    "crew_rota_deep",
    "crew_rota_flight",
    "edsm_cmdr_name",
    "edsm_api_key",
    "inara_api_key",
    "inara_cmdr_name",
    "edsm_game_version",
    "edsm_game_build",
    "carrier_discord_webhook_url",
    "carrier_discord_pictures",
    "screenshots_path",
    "ui_theme_name",
    "hud_crt_intensity",
    "hud_animation_intensity",
    "heartbeat_eye_color",
    "heartbeat_liveliness",
    "heartbeat_thoughts",
    "heartbeat_personality",
    "heartbeat_thought_colour",
    "heartbeat_thought_size",
    "heartbeat_thought_hold",
    "heartbeat_thought_side",
    "companion_identity",
    *companions.NEW_TEXT_KEYS,
    "aster_thoughts",
    "aster_humour",
    "aster_hud_accent",
    "aster_hud_liveliness",
    "aster_hud_focus",
    "heartbeat_focus_movement",
    "aster_voice_speed",
    "aster_voice_level",
    "watcher_voice_speed",
    "watcher_voice_level",
    # 5.7.1: its own words (experimental).
    # Talking to it by voice: which microphone, hold or tap the key.
    "watcher_listen_mic",
    "watcher_listen_mode",
    "watcher_listen_model",
    "home_system",
    "hud_scene_mode",
    "hud_size",
    "hud_page_held",
    *SIZE_DEFAULTS,          # each overlay's own size, for those drawn as the HUD is (6.0.1)
    "hud_distance_from",
    "hud_font_face",
    "hud_label_size",
    "galnet_ticker_speed",
    "galnet_ticker_content",
    "music_repeat",
    "music_playlist_id",
    "music_track_id",
    "music_player_layout",
    "music_player_skin",
    "music_player_visualizer",
    "music_player_colour",
    "music_player_palette",
    "adaptive_mode_lock",
    "exploration_doctrine",
    "explore_active_page",
    "explore_survey_filter",
    "explore_discovery_filter",
    "explore_expedition_section",
    "explore_map_scope",
    "overlay_hotkey_layout_studio",
    "overlay_hotkey_toggle_all",
    "overlay_hotkey_navigation",
    "overlay_hotkey_navigation_layout",
    "overlay_hotkey_hud_page_next",
    "overlay_hotkey_hud_pages_mode",
    "overlay_hotkey_hud_size_next",
    "hud_pages",
    "overlay_hotkey_survey",
    "overlay_hotkey_contact_scope",
    "overlay_hotkey_station_info",
    "overlay_hotkey_cargo",
    "overlay_hotkey_carrier",
    "overlay_hotkey_prospector",
    "overlay_hotkey_planet_materials",
    "overlay_hotkey_powerplay",
    "overlay_hotkey_gravity",
    "overlay_hotkey_notifications",
    "overlay_hotkey_achievements",
    "overlay_hotkey_heartbeat",
    "overlay_hotkey_galnet_ticker",
    "overlay_hotkey_jump_info",
    "overlay_hotkey_colony_needs",
    "overlay_hotkey_trade_route",
    *(f"overlay_hotkey_plugin_{n}" for n in range(1, 5)),
    "overlay_hotkey_crew_orders",
    "overlay_hotkey_stream_chat",
    "overlay_hotkey_stream_mute",
    "overlay_hotkey_stream_credits",
    # 5.8.3: stream chat (Settings › Integrations).
    "stream_chat_channel",
    "stream_chat_where",
    "stream_chat_blocked",
    # 5.8.4: the Materials page (Settings › Flight & exploration › Materials).
    "materials_locker_sort",
    "overlay_hotkey_orders_accept",
    "overlay_hotkey_orders_decline",
    "overlay_hotkey_expedition",
    "overlay_hotkey_rig_tracker",
    "overlay_hotkey_rig_1",
    "overlay_hotkey_rig_2",
    "overlay_hotkey_rig_3",
    "overlay_hotkey_rig_4",
    "overlay_hotkey_rig_5",
    "overlay_hotkey_rig_6",
    "overlay_hotkey_rig_clear",
    "overlay_hotkey_rhino_survey_centre",
    "overlay_hotkey_rhino_survey_edge",
    "overlay_hotkey_rhino_survey_clear",
    "overlay_hotkey_rhino_deposit_mark",
    "overlay_hotkey_rhino_deposit_mined_out",
    "overlay_hotkey_rhino_trace",
    "overlay_hotkey_rhino_trace_forget",
    "overlay_hotkey_rhino_circle",
    "overlay_hotkey_rhino_site_save",
    "overlay_hotkey_group_1",
    "overlay_hotkey_group_2",
    "overlay_hotkey_group_3",
    "overlay_hotkey_group_4",
    "overlay_hotkey_group_5",
    "overlay_hotkey_group_6",
    "overlay_hotkey_group_7",
    "overlay_hotkey_group_8",
    "overlay_hotkey_galaxy_minimap",
    "overlay_hotkey_galaxy_minimap_view",
    "overlay_hotkey_rhino_map",
    "overlay_hotkey_rhino_map_range",
    "overlay_hotkey_postcards",
    "galaxy_minimap_view",
    "rhino_map_show",
    "rhino_map_up",
    "rhino_map_range",
    "rhino_map_size",
    "rhino_map_view",
    "rhino_map_spacing",
    "postcard_style",
    # Time Capsules (5.5.3.7).
    "capsule_delivery",
    # The postcards' lettering (5.5.3.8).
    "postcard_greeting",
    "postcard_greeting_text",
    "postcards_path",
    "postcard_note_mode",
    "postcard_note_text",
    "postcard_signature",
    "overlay_hotkey_colony_refresh",
    "overlay_hotkey_colony_fold",
    "raven_api_key",
    "overlay_hotkey_music_player",
    "overlay_hotkey_music_play_pause",
    "overlay_hotkey_music_next",
    "overlay_hotkey_music_previous",
    "overlay_hotkey_planet_waypoint",
    "overlay_hotkey_field_bookmark",
    "overlay_hotkey_watcher_poke",
    "overlay_hotkey_watcher_answer_1",
    "overlay_hotkey_watcher_answer_2",
    "overlay_hotkey_watcher_answer_3",
    "overlay_hotkey_watcher_talk",
    # 5.7.3: where Elite is installed, when it isn't found by itself.
    "elite_game_folder",
    "ground_target_system",
    "ground_target_body",
    "ground_target_label",
)

PROFILE_BOOL_SETTINGS = (
    # 5.7.7: Crew Orders.
    "orders_enabled",
    # 5.7.7: crew banter, when they talk.
    "crew_banter_flight",
    "crew_banter_exploring",
    "crew_banter_port",
    "crew_banter_crew",
    "crew_banter_quiet",
    # 5.7.8: the smaller moments from ED-Outrider.
    "crew_warnings",
    "pad_location",
    "mining_recap",
    "canonn_reports",
    "orders_campaigns",
    "orders_watcher",
    "orders_copy_target",
    "orders_open_map",
    "orders_kind_exobiology",
    "orders_kind_exploration",
    "orders_kind_travel",
    "orders_kind_trade",
    "orders_kind_colonisation",
    "orders_kind_powerplay",
    "overlay_hide_when_game_closed",
    "overlay_transparency_fix",
    # The old (windowed) overlay windows, for a PC where visual hosting
    # fails (5.5.3.4.1). Read when the overlay host starts.
    "overlay_classic_windows",
    "edsm_upload_enabled",
    "inara_upload_enabled",
    "edsm_backfill_on_cache_rebuild",
    "eddn_market_upload_enabled",
    "automatic_profile_backups_enabled",
    "galnet_enabled",
    "galnet_auto_rotate_enabled",
    # The deck header's pulse follows the music while it plays.
    "console_pulse_music",
    # The deck's sounds: a click, and cues for the journal's moments.
    "deck_sounds",
    "overlay_enabled",
    "overlay_mouse_passthrough",
    "overlay_hotkeys_enabled",
    "hud_pages_takeover",
    "hud_fold",
    "hud_hold_lists",
    "hud_page_expedition",
    "hud_page_jump",
    "hud_page_survey",
    "hud_page_planet",
    "hud_page_rhino",
    "hud_page_mining",
    "hud_page_combat",
    "hud_page_station",
    "hud_page_colony",
    "hud_page_carrier",
    "hud_page_trade",
    "hud_page_powerplay",
    "hud_bright_labels",
    "heartbeat_idle_motion",
    "heartbeat_thought_backdrop",
    "heartbeat_thought_heading",
    # 5.7.6: the watch rota (the companion follows what you're doing).
    "crew_rota",
    "aster_voice_enabled",
    *companions.NEW_BOOL_KEYS,
    "aster_hud_motion",
    "watcher_voice_enabled",
    "watcher_listen_enabled",
    "watcher_ship_enabled",
    "controller_hotkeys_enabled",
    "cargo_overlay_enabled",
    "carrier_overlay_enabled",
    "prospector_overlay_enabled",
    "planet_materials_overlay_enabled",
    "powerplay_overlay_enabled",
    "gravity_warning_overlay_enabled",
    "station_info_overlay_enabled",
    "station_info_auto_hide_enabled",
    "survey_status_overlay_enabled",
    "survey_codex_flags",
    "survey_spansh_bodies",
    "contact_scope_overlay_enabled",
    "jump_info_overlay_enabled",
    "colony_needs_overlay_enabled",
    "trade_route_overlay_enabled",
    *(f"plugin_overlay_{n}_enabled" for n in range(1, 5)),
    "crew_orders_overlay_enabled",
    "stream_chat_overlay_enabled",
    "stream_chat_enabled",
    "stream_chat_voice",
    "stream_chat_welcomes",
    "stream_chat_naming",
    "materials_wanted_toast",
    "materials_ready_toast",
    "materials_hide_unused",
    "stream_chat_hint",
    "stream_chat_show_chat",
    "expedition_overlay_enabled",
    "rig_tracker_overlay_enabled",
    "galaxy_minimap_overlay_enabled",
    "rhino_map_overlay_enabled",
    "galaxy_minimap_route",
    "galaxy_minimap_labels",
    "galaxy_minimap_spansh",
    # Time Capsules (5.5.3.7).
    "capsule_open_on_login",
    "capsule_blur_sealed",
    "capsule_sign_shares",
    "capsule_hide_received",
    "on_this_day_watcher",
    "galaxy_minimap_capsules",
    "galaxy_minimap_orders",
    # Music that flies with you (5.5.3.8).
    "music_follow_game",
    "music_jump_duck",
    # Session flight logs (5.5.3.8).
    "flight_log_notice",
    # Sell cargo's "near me" (5.5.10).
    "trading_sell_large",
    "trading_sell_carriers",
    "trading_sell_planetary",
    "postcard_overlay_enabled",
    "postcard_photo",
    "postcard_facts",
    "postcard_note",
    "postcard_doing",
    "postcard_postmark",
    "postcard_size_lettering",
    "postcard_size_note",
    "postcard_size_details",
    "raven_sync_enabled",
    "bgs_online_enabled",
    "trading_online_enabled",
    "raven_share_ship_cargo",
    "colony_show_carriers",
    "colony_carrier_delta",
    "colony_collapse_covered",
    "colony_highlight_almost",
    "colony_show_on_right_panel",
    "colony_inline_carriers",
    "colony_hide_other_overlays",
    "colony_planner_include_planned",
    "colony_planner_buff_nerf",
    "toast_overlay_enabled",
    "achievement_overlay_enabled",
    "rebuy_warnings_enabled",
    "toast_fss_signals_enabled",
    "toast_dss_signals_enabled",
    "data_risk_warnings_enabled",
    "heartbeat_overlay_enabled",
    "galnet_ticker_overlay_enabled",
    "galnet_ticker_show_date",
    "rig_tracker_show_holds",
    "rig_tracker_guide",
    "rig_tracker_deposit",
    "music_player_overlay_enabled",
    "music_player_show_art",
    "music_player_show_details",
    "music_player_show_next",
    "music_shuffle",
    "music_normalise",
    "screenshots_enabled",
    "screenshot_captions",
    "screenshot_postcards",
    "ground_popup_enabled",
    "ground_popup_position_migrated",
    "ground_target_active",
    "auto_copy_waypoint",
    "route_auto_note_from_edsm",
    "achievements_enabled",
    "achievement_notifications_enabled",
    "hud_crt_enabled",
    "hud_crt_motion_enabled",
    "adaptive_command_enabled",
    "reduced_motion_enabled",
    "flight_log_mode_enabled",
)

PROFILE_VALUE_SETTINGS = (
    # 5.7.8: lines from the crew you've muted, as their folded text.
    "muted_lines",
    # 5.7.8: the value left in a system worth a word before you jump (0: never).
    "leave_behind_cr",
    "explore_nearby_radius",
    "crew_rota_deep_ly",
    "crew_banter_gap",
    "nav_collapsed_groups",
    "galnet_rotation_seconds",
    # How loud the deck's sounds are (percent).
    "deck_sounds_volume",
    "galnet_refresh_minutes",
    "prospector_hud_timeout_s",
    "prospector_hud_x",
    "prospector_hud_y",
    "planet_materials_hud_x",
    "planet_materials_hud_y",
    "powerplay_hud_x",
    "powerplay_hud_y",
    "hud_x",
    "hud_y",
    "cargo_hud_x",
    "cargo_hud_y",
    "carrier_hud_x",
    "carrier_hud_y",
    "gravity_warning_hud_x",
    "gravity_warning_hud_y",
    "gravity_warning_hud_timeout_s",
    "gravity_warning_threshold_g",
    "station_info_hud_x",
    "station_info_hud_y",
    "station_info_timeout_s",
    "station_info_timeout_semantics_version",
    "survey_codex_flags_version",
    "ui_text_min_version",
    "overlay_hide_when_game_closed_version",
    "overlay_visibility_version",
    "survey_status_hud_x",
    "survey_status_hud_y",
    "survey_text_scale_percent",
    "hud_text_scale_percent",
    "contact_scope_hud_x",
    "contact_scope_hud_y",
    "contact_scope_timeout_s",
    "jump_info_hud_x",
    "jump_info_hud_y",
    "jump_info_linger_s",
    "colony_needs_hud_x",
    "colony_needs_hud_y",
    *(f"plugin_hud_{n}_{axis}" for n in range(1, 5) for axis in ("x", "y")),
    "trade_route_hud_x",
    "trade_route_hud_y",
    "orders_hud_x",
    "stream_chat_hud_x",
    "stream_chat_hud_y",
    "stream_chat_cooldown_s",
    "stream_chat_game_gap_min",
    "materials_roll",
    "helm_daily_days",
    "helm_before_keep",
    "stream_chat_text_scale_percent",
    "orders_hud_y",
    "expedition_hud_x",
    "expedition_hud_y",
    "rig_tracker_hud_x",
    "rig_tracker_hud_y",
    "galaxy_minimap_hud_x",
    "galaxy_minimap_hud_y",
    "galaxy_minimap_text_scale_percent",
    "rhino_map_hud_x",
    "rhino_map_hud_y",
    "rhino_map_text_scale_percent",
    "postcard_hud_x",
    "postcard_hud_y",
    "postcard_hold_s",
    "postcard_themes",
    # Time Capsules (5.5.3.7).
    "capsule_notice_s",
    # Sell cargo's radius (5.5.10).
    "trading_sell_radius",
    "music_scene_playlists",
    "music_follow_fade_s",
    "music_scene_tracks",
    "dss_efficiency_stats",
    "toast_hud_x",
    "toast_hud_y",
    "achievement_hud_x",
    "achievement_hud_y",
    "heartbeat_hud_x",
    "heartbeat_hud_y",
    "heartbeat_orb_size",
    "heartbeat_frame_rate",
    "heartbeat_text_scale_percent",
    "aster_voice_volume",
    *companions.NEW_VALUE_KEYS,
    "aster_hud_size",
    "watcher_voice_volume",
    "home_system_pos",
    "galnet_ticker_hud_x",
    "galnet_ticker_hud_y",
    "galnet_ticker_width",
    "rig_tracker_spacing_m",
    "rig_tracker_warn_m",
    "rig_tracker_drop_m",
    "galnet_ticker_stories",
    "galnet_ticker_text_scale_percent",
    "music_player_hud_x",
    "music_player_hud_y",
    "music_player_text_scale_percent",
    "cargo_text_scale_percent",
    "carrier_text_scale_percent",
    "prospector_text_scale_percent",
    "planet_materials_text_scale_percent",
    "powerplay_text_scale_percent",
    "gravity_text_scale_percent",
    "station_text_scale_percent",
    "toast_text_scale_percent",
    "achievement_text_scale_percent",
    "contact_scope_text_scale_percent",
    "jump_info_text_scale_percent",
    "colony_needs_text_scale_percent",
    "trade_route_text_scale_percent",
    *(f"plugin_{n}_text_scale_percent" for n in range(1, 5)),
    "crew_orders_text_scale_percent",
    "expedition_text_scale_percent",
    "rig_tracker_text_scale_percent",
    "postcard_text_scale_percent",
    "ground_text_scale_percent",
    "music_player_auto_hide",
    "music_player_next_count",
    "music_volume",
    "music_position",
    "low_fuel_threshold_pct",
    "expedition_risk_cr",
    "expedition_gec_enabled",
    "expedition_poi_range_ly",
    "hud_pages_text_percent",
    "hud_glass",
    "hud_moments_version",
    "ground_target_window_geometry",
    "ground_popup_geometry",
    "ground_popup_x",
    "ground_popup_y",
    "ground_target_lat",
    "ground_target_lon",
    "ground_target_site_id",
    "route_plotter_geometry",
    "edit_dialog_geometry",
    "import_dialog_geometry",
    "exploration_window_geometry",
    "system_plotter_form",
    "exploration_scout_form",
    "stellar_survey_queue_state",
    "ui_custom_themes",
    "ui_scale_percent",
    "ui_text_scale_percent",
    "ui_text_min_px",
    "overlay_text_scale_percent",
    "overlay_frame_rate",
    "overlay_map_keep_visible",
    "overlay_menu_hide",
    # 6.0.1: the overlays that keep their window beside a Tall Navigation HUD.
    "hud_tall_keep",
    # 5.8.1: overlay groups and which are on.
    "overlay_groups",
    "overlay_group_state",
    "overlay_opacity_percent",
    "overlay_opacity_by_overlay",
    # 5.7.3: a controller button (or combination) for each shortcut.
    "overlay_controller_bindings",
    "watcher_ship_macros",
    "watcher_ship_commands",
    "overlay_layout_presets",
    "overlay_layout_studio_geometry",
    "dashboard_module_order",
    "dashboard_hidden_modules",
    "dashboard_module_lanes",
    "dashboard_page_layouts",
    "dashboard_window_geometry",
    "dashboard_window_physical",
    "flight_log_geometry",
    "explore_map_view_state",
    "explore_map_annotations",
    "explore_map_annotation_geometry",
) + _features.profile_settings()  # 5.8.7: each feature's own (features/catalog.py)

PROFILE_SETTINGS = PROFILE_TEXT_SETTINGS + PROFILE_BOOL_SETTINGS + PROFILE_VALUE_SETTINGS
# 5.8.7: plugin companions' settings, kept per commander by this prefix (companions.PLUGIN_PREFIX).
PLUGIN_SETTING_PREFIX = "plugin-"
GLOBAL_ONLY_KEYS = (
    "journal_path",
    "main_geometry",
    # 5.7.8: where each popped-out page's window was last put (this PC's).
    "popout_geometry",
    "settings_geometry",
    "perf_spike_threshold_ms",
    "ui_watchdog_spike_ms",
    "ui_stall_sampler_enabled",
    "ui_stall_sample_ms",
    "db_commit_interval_ms",
    "screenshot_max_convert_per_cycle",
    "overlay_topmost_refresh_ms",
    "runtime_trace_enabled",
    "runtime_trace_path",
    "crash_reporting_enabled",
    "watcher_renderer_logging",
    "watcher_max_journal_lines_per_cycle",
    "watcher_startup_max_lines_per_cycle",
    "watcher_startup_tail_bytes",
    "watcher_special_file_settle_ms",
    "active_commander_profile",
    "active_commander_name",
    "active_commander_fid",
    "commander_profiles",
    "onboarding_complete",
    "recovery_safe_mode_enabled",
    # 5.9.1: the backup as the app closes holds every commander, so it's this PC's switch, not one commander's.
    "app_backups_on_close",
    "last_app_version",
    # The local API (5.5.7) is one server on this PC, whichever commander is
    # flying: tools shouldn't lose it on a profile switch.
    "api_enabled",
    "api_port",
    "api_allow_lan",
    "api_allow_control",
    # 5.9.1: Pocket Deck is one server on this PC.
    "pocket_enabled",
    "pocket_port",
    # 6.0.1: its window on this PC, opened with the app; and its buttons, which press Elite's keys.
    "pocket_window_at_start",
    "pocket_buttons",
    "pocket_button_rows",
    # 5.8.7: plugins are installed on this PC (beside the exe), so which are on, and what each was
    # allowed, is this PC's too; each plugin's own data and settings are kept per commander.
    "plugins_enabled",
    "plugins_granted",
    "plugins_declined",
    "plugin_overlay_slots",
    "plugin_hotkeys",
    "plugins_dev",
)


def commander_profile_key(commander_name=None, fid=None):
    """Return a filesystem-safe stable profile key for a commander."""
    name = str(commander_name or "Unknown Commander").strip() or "Unknown Commander"
    fid_text = str(fid or "").strip()
    base = re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("._-").lower()
    if not base:
        base = "unknown_commander"
    if fid_text:
        fid_slug = re.sub(r"[^A-Za-z0-9._-]+", "_", fid_text).strip("._-").lower()
        if fid_slug:
            base = f"{base}_{fid_slug}"
    return base[:80]


def resolve_commander_profile(config, commander_name=None, fid=None):
    """The profile a journal's commander belongs to, and the name it had.

    A commander is their Frontier ID: one renamed in game keeps the FID, so
    they keep their profile (its folder is still named for the old name)
    rather than starting an empty one. Returns ``(key, previous_name)``;
    ``previous_name`` is set only when the commander has been renamed.
    """
    name = str(commander_name or "").strip()
    fid_text = str(fid or "").strip().casefold()
    profiles = (config or {}).get("commander_profiles") or {}
    if fid_text:
        matches = [(key, profile) for key, profile in profiles.items()
                   if isinstance(profile, dict) and str(profile.get("fid") or "").strip().casefold() == fid_text]
        if matches:
            # The profile already under this name wins; else the one in use;
            # else the first made.
            exact = next(((key, profile) for key, profile in matches
                          if str(profile.get("commander_name") or "").casefold() == name.casefold()), None)
            active = next(((key, profile) for key, profile in matches
                           if key == (config or {}).get("active_commander_profile")), None)
            key, profile = exact or active or matches[0]
            previous = str(profile.get("commander_name") or "")
            renamed = bool(name and previous and previous.casefold() != name.casefold())
            return key, (previous if renamed else None)
    return commander_profile_key(name or "Unknown Commander", fid), None


def rename_commander_profile(config, key, new_name, previous_name):
    """Carry a renamed commander's profile over to the new name."""
    profile = config.setdefault("commander_profiles", {}).setdefault(key, {})
    profile["commander_name"] = new_name
    for setting in ("edsm_cmdr_name",):
        current = str(profile.get(setting) or "")
        if not current or current.casefold() == str(previous_name or "").casefold():
            profile[setting] = new_name
            if config.get("active_commander_profile") == key:
                config[setting] = new_name
    renames = profile.setdefault("previous_names", [])
    if previous_name and previous_name not in renames:
        renames.append(previous_name)
    return profile


def resolve_hotkey_clashes(values, defaults):
    """Two actions on one shortcut: the one still on its shipped default gives
    way to the one the commander chose, so a new default never takes a key
    already in use. Neither one would work, and Settings refuses every save
    while they clash. Returns the settings cleared."""
    owners = {}
    for key in sorted(name for name in values if name.startswith("overlay_hotkey_")):
        chord = str(values.get(key) or "").strip().casefold()
        if chord:
            owners.setdefault(chord, []).append(key)
    cleared = []
    for chord, keys in owners.items():
        if len(keys) < 2:
            continue
        chosen = [key for key in keys if str(defaults.get(key) or "").strip().casefold() != chord]
        keep = chosen[0] if chosen else keys[0]
        for key in keys:
            if key != keep:
                values[key] = ""
                cleared.append(key)
    return cleared


_FOLDERS_THERE = Kept(5.0)


def get_profile_dir(profile_key):
    key = commander_profile_key(profile_key or "Unknown Commander")
    path = os.path.abspath(os.path.join(PROFILE_DIR, key))
    _FOLDERS_THERE.get(path, lambda: os.makedirs(path, exist_ok=True) or True)
    return path


def get_profile_file(profile_key, filename):
    return os.path.join(get_profile_dir(profile_key), filename)


def get_profile_config_file(profile_key):
    return get_profile_file(profile_key, PROFILE_CONFIG_NAME)


def get_active_profile(config):
    key = config.get("active_commander_profile") or commander_profile_key(
        config.get("active_commander_name") or "Unknown Commander",
        config.get("active_commander_fid"),
    )
    return key


def _survey_comes_back(profile):
    """A build between 5.9.1 and 6.0.1 had the survey in the Navigation HUD and dropped the overlay's own settings. It's back:
    on, and on the other side of the HUD's screen, as low as the HUD or as high as its longest list needs."""
    from voidcompass.core import display_scale
    from voidcompass.core.overlay_registry import OVERLAY_SPEC_BY_ATTR
    from voidcompass.overlays.hud_moments import SIZE_BOX, TALLEST_SURVEY
    hud, spot = OVERLAY_SPEC_BY_ATTR["hud"].default_position, OVERLAY_SPEC_BY_ATTR["survey_status_hud"].default_position
    try:
        x, y = int(float(profile.get("hud_x", hud[0]))), int(float(profile.get("hud_y", hud[1])))
    except (TypeError, ValueError):
        x, y = hud
    screen = display_scale.monitor_bounds(x + SIZE_BOX["tall"][0] // 2, y)
    if screen is not None:
        left, top, right, bottom = screen
        scale = display_scale.monitor_scale(x + SIZE_BOX["tall"][0] // 2, y)
        wide, tall = round(SIZE_BOX["tall"][0] * scale), round(TALLEST_SURVEY * scale)
        spot = (max(left, left + right - x - wide), max(top, min(y, bottom - tall)))
    profile.update(survey_status_overlay_enabled=True, survey_status_hud_x=spot[0], survey_status_hud_y=spot[1])


def apply_profile_config(config, profile_key=None):
    """Overlay commander-specific settings onto the mutable runtime config."""
    key = profile_key or get_active_profile(config)
    profiles = config.setdefault("commander_profiles", {})
    profile = profiles.setdefault(key, {})
    profile_config_file = get_profile_config_file(key)
    profile_config_exists = os.path.exists(profile_config_file)
    if profile_config_exists:
        try:
            with open(profile_config_file, "r") as f:
                saved = json.load(f)
            # Start-up reads a profile twice before anything saves it. What the first reading left in memory goes: with their
            # marks still there, the one-time changes below would be skipped and the file's old values kept for good.
            if isinstance(saved, dict):
                for setting in PROFILE_SETTINGS:
                    profile.pop(setting, None)
                profile.update(saved)
        except Exception:
            pass
    _drop_retired_watcher_settings(config)
    _drop_retired_watcher_settings(profile)
    # Speech/persona settings were retired in v5.3.6. Memory and cached audio
    # files remain on disk for rollback, but their old switches are no longer
    # copied into the live profile or written back to configuration.
    for setting in RETIRED_COMPASS_CONFIG_KEYS:
        profile.pop(setting, None)
        config.pop(setting, None)
    # System Intelligence was retired as a standalone overlay. Its system and
    # survey facts remain available through the dashboard and the Navigation
    # HUD, but its old switch, hotkey and geometry must not leak
    # back into commander profiles written by earlier releases.
    for setting in RETIRED_SYSTEM_INFO_CONFIG_KEYS + RETIRED_HATCHLING_CONFIG_KEYS:
        profile.pop(setting, None)
        config.pop(setting, None)
    # Trade Assist was retired, but its independent EDDN publisher remains.
    # Preserve each commander's previous upload preference under the clearer
    # integration-only setting name.
    if "eddn_market_upload_enabled" not in profile:
        profile["eddn_market_upload_enabled"] = bool(
            profile.get(
                "trade_eddn_upload_enabled",
                config.get("trade_eddn_upload_enabled", True),
            )
        )
    # v5.2.9.2 moved the three shipped shortcuts away from common game/GPU
    # bindings. Only migrate the exact retired defaults; commander-customised
    # assignments remain untouched.
    hotkey_default_migration = {
        "overlay_hotkey_layout_studio": ("Ctrl+Shift+L", "Ctrl+Alt+Shift+F10"),
        "overlay_hotkey_toggle_all": ("Ctrl+Shift+O", "Ctrl+Alt+Shift+F11"),
        "overlay_hotkey_field_bookmark": ("Ctrl+Shift+B", "Ctrl+Alt+Shift+F12"),
    }
    for setting, (retired, replacement) in hotkey_default_migration.items():
        for values in (profile, config):
            if str(values.get(setting) or "").casefold() == retired.casefold():
                values[setting] = replacement
    # v5.3.3.1 changed Station Link from a transient arrival card into docked
    # context. Migrate only the retired shipped 25-second default; commanders
    # can still select 25 (or any positive value) after this one-time step.
    try:
        station_timeout_semantics = int(
            profile.get("station_info_timeout_semantics_version") or 0
        )
    except (TypeError, ValueError):
        station_timeout_semantics = 0
    if station_timeout_semantics < 1:
        old_timeout = profile.get("station_info_timeout_s", config.get("station_info_timeout_s"))
        try:
            if int(float(old_timeout)) == 25:
                profile["station_info_timeout_s"] = 0
        except (TypeError, ValueError):
            pass
        profile["station_info_timeout_semantics_version"] = 1
    # v5.5.3 made the survey's Codex flags per colour and on by default.
    # Switch them on once for profiles saved while they were off by default;
    # a commander who turns them off afterwards keeps that choice.
    try:
        codex_flags_version = int(profile.get("survey_codex_flags_version") or 0)
    except (TypeError, ValueError):
        codex_flags_version = 0
    if codex_flags_version < 1:
        profile["survey_codex_flags"] = True
        profile["survey_codex_flags_version"] = 1
    # v6.0.3: no text on the deck is smaller than 12 px, as on the overlays. Lifted once for profiles saved while the smallest
    # text was off by default; a size you'd picked stays, and so does turning it off afterwards.
    try:
        text_min_version = int(profile.get("ui_text_min_version") or 0)
    except (TypeError, ValueError):
        text_min_version = 0
    if text_min_version < 1:
        try:
            if int(float(profile.get("ui_text_min_px") or 0)) <= 0:
                profile["ui_text_min_px"] = 12
        except (TypeError, ValueError):
            profile["ui_text_min_px"] = 12
        profile["ui_text_min_version"] = 1
    # v6.0.1 redrew the Navigation HUD: it shows what you're doing for everyone. Once: a profile that had its pages on keeps
    # them in place of the other overlays, which is now its tallest size; one that had them off gets the standard size, with
    # its other overlays left on beside it. A page held, or switched off, only ever stopped the old HUD's lower half: the
    # rest went on following you. Now it would keep all of it on the route, so everyone starts out following, with each
    # moment that comes up by itself on. (An expedition, a trade run and Powerplay only stand in for the route: as you had them.)
    # An overlay you'd kept by switching its page off would go with that, so then none of yours are stood in for.
    try:
        moments_version = int(profile.get("hud_moments_version") or 0)
    except (TypeError, ValueError):
        moments_version = 0
    # v6.0.4 brought GalNet's ticker back. Coming straight from a version that had it (no size saved yet), it's still a ticker.
    if profile_config_exists and "galnet_size" not in profile and profile.get("galnet_ticker_overlay_enabled"):
        profile["galnet_size"] = "ticker"
    if moments_version < 1:
        had_pages = str(profile.get("hud_pages") or "off").casefold() in ("auto", "manual")
        from voidcompass.core.overlay_registry import OVERLAY_ENABLE_KEYS, OVERLAY_SPECS
        from voidcompass.overlays.hud_pages import OWN_WINDOW, covered_overlays
        # Its pages stood in for the overlays of work that goes on while you fly (the survey, an expedition, a trade run, a site,
        # your carrier, Powerplay). With one of those on the HUD leaves that to it now, so they stay off and the HUD keeps them.
        if had_pages and profile.get("hud_pages_takeover", True):
            for page, attr in OWN_WINDOW.items():
                if profile.get(f"hud_page_{page}", True):
                    profile[OVERLAY_ENABLE_KEYS[attr]] = False
        profile.update(hud_size="tall" if had_pages else "standard", hud_pages="auto", hud_moments_version=2)
        overlay_places.make_room(profile)
        covered = covered_overlays(profile)
        for moment in ("jump", "survey", "planet", "rhino", "mining", "combat", "station", "colony", "carrier"):
            profile[f"hud_page_{moment}"] = True
        covered = covered_overlays(profile) - covered
        if any(spec.attr in covered and profile.get(spec.enabled_key, config.get(spec.enabled_key, spec.default_enabled)) for spec in OVERLAY_SPECS):
            profile["hud_pages_takeover"] = False
    elif moments_version < 2:
        # v6.0.3: that never took. Start-up read the profile twice, and the second time put the old choices back beside this mark.
        # Where the next page key had been pressed in 5.9.1 that left a Tall HUD held on the route, whatever you were doing.
        if (str(profile.get("hud_pages") or "").casefold(), str(profile.get("hud_size") or "").casefold(), str(profile.get("hud_page_held") or "nav").casefold()) == ("manual", "tall", "nav"):
            profile["hud_pages"] = "auto"
        overlay_places.make_room(profile)
        profile["hud_moments_version"] = 2
    if "hud_survey_version" in profile:
        _survey_comes_back(profile)
    for retired in ("hud_pages_tip_shown", "hud_compact_mode", *RETIRED_SURVEY_CONFIG_KEYS):
        profile.pop(retired, None)
        config.pop(retired, None)
    # v5.8.2 hides the overlays with the game closed (or at its main menu) by
    # default. Switched on once for profiles saved while it was off by default;
    # a commander who turns it off afterwards keeps that choice.
    try:
        closed_version = int(profile.get("overlay_hide_when_game_closed_version") or 0)
    except (TypeError, ValueError):
        closed_version = 0
    if closed_version < 1:
        profile["overlay_hide_when_game_closed"] = True
        profile["overlay_hide_when_game_closed_version"] = 1
    profile.setdefault("overlay_hide_when_game_closed", True)
    # v5.8.4: Hide on maps and Hide in menus are each overlay's own choice, with
    # no switch for all. Once, a profile's old all-overlays switches become the
    # overlays' own choices, so nothing hides or shows differently.
    try:
        visibility_version = int(profile.get("overlay_visibility_version") or 0)
    except (TypeError, ValueError):
        visibility_version = 0
    if visibility_version < 1:
        from voidcompass.core.overlay_registry import OVERLAY_SPECS
        every = sorted(spec.attr for spec in OVERLAY_SPECS)

        def old(key, default):
            value = profile.get(key, config.get(key, default))
            return default if value is None else bool(value)

        if not old("overlay_hide_on_maps", True):
            profile["overlay_map_keep_visible"] = every
        keep = profile.get("overlay_menu_keep_visible", config.get("overlay_menu_keep_visible", ["colony_needs_hud"]))
        keep = set(keep) if isinstance(keep, (list, tuple, set)) else set()
        profile["overlay_menu_hide"] = [attr for attr in every if attr not in keep] if old("overlay_hide_in_menus", False) else []
        profile["overlay_visibility_version"] = 1
    for retired in ("overlay_hide_on_maps", "overlay_hide_in_menus", "overlay_menu_keep_visible"):
        profile.pop(retired, None)
        config.pop(retired, None)
    # Replace the implicit "0 means persistent" control with an explicit switch.
    # Existing positive timeouts remain enabled; persistent profiles remain
    # persistent and receive a useful delay ready for the switch to be turned on.
    if "station_info_auto_hide_enabled" not in profile:
        station_timeout = profile.get(
            "station_info_timeout_s", config.get("station_info_timeout_s", 30)
        )
        try:
            station_timeout = int(float(station_timeout))
        except (TypeError, ValueError):
            station_timeout = 30
        profile["station_info_auto_hide_enabled"] = station_timeout > 0
        if station_timeout <= 0:
            profile["station_info_timeout_s"] = 30
    is_initial_profile = len(profiles) <= 1
    # The short-lived Compact Dashboard has been retired. Preserve the
    # commander's Expanded footprint as the one authoritative Dashboard size,
    # then discard the split-mode settings so they cannot revive on restart.
    if "dashboard_window_geometry" not in profile:
        profile["dashboard_window_geometry"] = str(
            profile.get("dashboard_expanded_geometry")
            or (
                config.get("dashboard_expanded_geometry")
                or config.get("main_geometry")
                if is_initial_profile else None
            )
            or "1720x1120"
        )
    for retired_dashboard_key in (
        "dashboard_compact_mode",
        "dashboard_compact_geometry",
        "dashboard_expanded_geometry",
        "dashboard_window_geometry_version",
    ):
        profile.pop(retired_dashboard_key, None)
        config.pop(retired_dashboard_key, None)
    # Manual activity modes belonged to the retired split dashboard. The HTML
    # command deck still observes activity for contextual emphasis and
    # decisions, but it always does so automatically.
    profile["adaptive_mode_lock"] = "auto"
    config["adaptive_mode_lock"] = "auto"
    if "flight_log_geometry" not in profile:
        dashboard_geometry = str(
            profile.get("dashboard_window_geometry")
            or config.get("dashboard_window_geometry")
            or "1720x1120"
        )
        position = re.search(r"([+-]\d+[+-]\d+)$", dashboard_geometry)
        profile["flight_log_geometry"] = "820x650" + (position.group(1) if position else "")
    config["active_commander_profile"] = key
    config["active_commander_name"] = profile.get("commander_name", config.get("active_commander_name", "Unknown Commander"))
    config["active_commander_fid"] = profile.get("fid", config.get("active_commander_fid", ""))
    text_defaults = {
        "edsm_cmdr_name": profile.get("commander_name", ""),
        "orders_frequency": "session",
        "start_page": "last", "target_remarks": "crew", "pad_lights": "right", "pad_carrier_end": "tower", "rhino_commodities_hidden": "",
        "crew_banter": "sometimes", "crew_banter_size": "three", "crew_banter_length": "short",
        # 5.7.7: a duty never chosen showed blank; it starts at its default.
        "crew_rota_docked": "aster", "crew_rota_scanning": "axiom", "crew_rota_surface": "axiom",
        "crew_rota_route": "meridian", "crew_rota_deep": "watcher", "crew_rota_flight": "lyra",
        "edsm_api_key": "",
        "inara_api_key": "",
        "inara_cmdr_name": "",
        "edsm_game_version": "",
        "edsm_game_build": "",
        "carrier_discord_webhook_url": "",
        "carrier_discord_pictures": True,       # her posts are pictures in your theme; off, they're text
        "screenshots_path": default_screenshot_path(config.get("journal_path")),
        "ui_theme_name": _themes.DEFAULT_THEME_NAME,
        "hud_crt_intensity": "Subtle",
        "hud_animation_intensity": "Standard",
        "heartbeat_eye_color": "theme",
        "heartbeat_liveliness": "standard",
        "heartbeat_thoughts": "rare",
        "heartbeat_personality": "weary",
        "heartbeat_thought_colour": "bright",
        "heartbeat_thought_size": "standard",
        "heartbeat_thought_hold": "standard",
        "heartbeat_thought_side": "auto",
        "companion_identity": "watcher",
        "aster_thoughts": "occasional",
        **companions.new_defaults(),
        "aster_humour": "dry",
        "aster_hud_accent": "signature",
        "aster_hud_liveliness": "standard",
        "aster_hud_focus": "tracking",
        "heartbeat_focus_movement": "tracking",
        "aster_voice_speed": "standard",
        "aster_voice_level": "every",
        "aster_voice_enabled": False,
        "aster_hud_motion": True,
        "aster_voice_volume": 80,
        "aster_hud_size": 144,
        "watcher_voice_speed": "standard",
        "watcher_voice_level": "every",
        "watcher_listen_mic": "",
        "watcher_listen_mode": "hold",
        "watcher_listen_model": "accurate",
        "home_system": "",
        "hud_scene_mode": "full",
        "hud_size": "standard",
        "hud_page_held": "nav",
        **SIZE_DEFAULTS,
        "hud_distance_from": "sol",
        "hud_font_face": "cockpit",
        "hud_label_size": "standard",
        "galnet_ticker_speed": "standard",
        "galnet_ticker_content": "summary",
        "music_repeat": "all",
        "music_playlist_id": "",
        "music_track_id": "",
        "music_player_layout": "card",
        "music_player_skin": "deck",
        "music_player_visualizer": "bars",
        "music_player_colour": "theme",
        "music_player_palette": "neon",
        "adaptive_mode_lock": "auto",
        "exploration_doctrine": "balanced",
        "explore_active_page": "System Survey",
        "explore_survey_filter": "All bodies",
        "explore_discovery_filter": "All",
        "explore_expedition_section": "Overview",
        "explore_map_scope": "All History",
        "overlay_hotkey_layout_studio": "Ctrl+Alt+Shift+F10",
        "overlay_hotkey_toggle_all": "Ctrl+Alt+Shift+F11",
        "overlay_hotkey_navigation": "",
        "overlay_hotkey_navigation_layout": "",
        "overlay_hotkey_hud_page_next": "",
        "overlay_hotkey_hud_pages_mode": "",
        "overlay_hotkey_hud_size_next": "",
        "hud_pages": "auto",
        "hud_pages_takeover": True,
        "hud_fold": False,
        "hud_hold_lists": True,
        "hud_page_expedition": True,
        "hud_page_jump": True,
        "hud_page_survey": True,
        "hud_page_planet": True,
        "hud_page_rhino": True,
        "hud_page_mining": True,
        "hud_page_combat": True,
        "hud_page_station": True,
        "hud_page_colony": True,
        "hud_page_carrier": True,
        "hud_page_trade": True,
        "hud_page_powerplay": True,
        "overlay_hotkey_survey": "",
        "overlay_hotkey_contact_scope": "",
        "overlay_hotkey_station_info": "",
        "overlay_hotkey_cargo": "",
        "overlay_hotkey_carrier": "",
        "overlay_hotkey_prospector": "",
        "overlay_hotkey_planet_materials": "",
        "overlay_hotkey_powerplay": "",
        "overlay_hotkey_gravity": "",
        "overlay_hotkey_notifications": "",
        "overlay_hotkey_achievements": "",
        "overlay_hotkey_heartbeat": "",
        "overlay_hotkey_galnet_ticker": "",
        "overlay_hotkey_jump_info": "",
        "overlay_hotkey_colony_needs": "",
        "overlay_hotkey_trade_route": "",
        "overlay_hotkey_crew_orders": "",
        "overlay_hotkey_stream_chat": "",
        "overlay_hotkey_stream_mute": "",
        "overlay_hotkey_stream_credits": "",
        "stream_chat_channel": "",
        "stream_chat_where": "region",
        "stream_chat_blocked": "",
        "materials_locker_sort": "name",
        "overlay_hotkey_orders_accept": "",
        "overlay_hotkey_orders_decline": "",
        "overlay_hotkey_expedition": "",
        "overlay_hotkey_rig_tracker": "",
        "overlay_hotkey_rig_1": "Ctrl+Alt+1",
        "overlay_hotkey_rig_2": "Ctrl+Alt+2",
        "overlay_hotkey_rig_3": "Ctrl+Alt+3",
        "overlay_hotkey_rig_4": "Ctrl+Alt+4",
        "overlay_hotkey_rig_5": "Ctrl+Alt+5",
        "overlay_hotkey_rig_6": "Ctrl+Alt+6",
        "overlay_hotkey_rig_clear": "",
        "overlay_hotkey_rhino_survey_centre": "Ctrl+Alt+7",
        "overlay_hotkey_rhino_survey_edge": "Ctrl+Alt+8",
        "overlay_hotkey_rhino_deposit_mark": "Ctrl+Alt+9",
        "overlay_hotkey_rhino_deposit_mined_out": "",
        "overlay_hotkey_rhino_trace": "Ctrl+Alt+0",
        "overlay_hotkey_rhino_trace_forget": "",
        "overlay_hotkey_rhino_circle": "",
        "overlay_hotkey_rhino_site_save": "",
        "overlay_hotkey_group_1": "",
        "overlay_hotkey_group_2": "",
        "overlay_hotkey_group_3": "",
        "overlay_hotkey_group_4": "",
        "overlay_hotkey_group_5": "",
        "overlay_hotkey_group_6": "",
        "overlay_hotkey_group_7": "",
        "overlay_hotkey_group_8": "",
        "overlay_hotkey_rhino_survey_clear": "",
        "overlay_hotkey_galaxy_minimap": "",
        "overlay_hotkey_galaxy_minimap_view": "",
        "overlay_hotkey_rhino_map": "",
        "overlay_hotkey_rhino_map_range": "",
        "overlay_hotkey_postcards": "",
        "galaxy_minimap_view": "route",
        "rhino_map_show": "rhino",
        "rhino_map_up": "heading",
        "rhino_map_range": "auto",
        "rhino_map_size": "standard",
        "rhino_map_view": "tilted",
        "rhino_map_spacing": "placing",
        "postcard_style": "polaroid",
        "capsule_delivery": "both",
        "postcard_greeting": "greetings",
        "postcard_note_mode": "",
        "postcard_note_text": "",
        "postcard_signature": "",
        "postcard_greeting_text": "",
        "postcards_path": "",
        "overlay_hotkey_colony_refresh": "",
        "overlay_hotkey_colony_fold": "",
        "raven_api_key": "",
        "overlay_hotkey_music_player": "",
        "overlay_hotkey_music_play_pause": "",
        "overlay_hotkey_music_next": "",
        "overlay_hotkey_music_previous": "",
        "overlay_hotkey_planet_waypoint": "",
        "overlay_hotkey_field_bookmark": "Ctrl+Alt+Shift+F12",
        "overlay_hotkey_watcher_poke": "Ctrl+Alt+Shift+F9",
        "overlay_hotkey_watcher_answer_1": "",
        "overlay_hotkey_watcher_answer_2": "",
        "overlay_hotkey_watcher_answer_3": "",
        "overlay_hotkey_watcher_talk": "Ctrl+Alt+Shift+F8",
        "elite_game_folder": "",
    }
    bool_defaults = {
        **OVERLAY_ENABLE_DEFAULTS,
        "orders_enabled": True, "orders_campaigns": True, "orders_watcher": True,
        "stream_chat_enabled": False, "stream_chat_voice": True, "stream_chat_welcomes": True,
        "stream_chat_naming": True, "stream_chat_hint": True, "stream_chat_show_chat": True,
        "materials_wanted_toast": True, "materials_ready_toast": True, "materials_hide_unused": False,
        "orders_copy_target": True, "orders_open_map": False,
        "crew_banter_flight": True, "crew_banter_exploring": True, "crew_banter_port": True, "crew_banter_crew": True,
        "crew_banter_quiet": True,
        "crew_warnings": True, "pad_location": True, "mining_recap": True, "canonn_reports": True,
        "orders_kind_exobiology": True, "orders_kind_exploration": True, "orders_kind_travel": True, "orders_kind_trade": True, "orders_kind_colonisation": True, "orders_kind_powerplay": True,
        "watcher_voice_enabled": False,
        "watcher_listen_enabled": False,
        "watcher_ship_enabled": True,
        "controller_hotkeys_enabled": True,
        "overlay_hide_when_game_closed": True,
        "edsm_upload_enabled": False,
        "inara_upload_enabled": False,
        "edsm_backfill_on_cache_rebuild": True,
        "eddn_market_upload_enabled": True,
        "automatic_profile_backups_enabled": True,
        "galnet_enabled": True,
        "galnet_auto_rotate_enabled": True,
        "console_pulse_music": True,
        "deck_sounds": False,
        "deck_sounds_volume": 50,
        "galnet_ticker_show_date": True,
        "rig_tracker_show_holds": True,
        "rig_tracker_guide": True,
        "rig_tracker_deposit": True,
        "music_player_show_art": True,
        "music_player_show_details": True,
        "music_player_show_next": True,
        "music_shuffle": False,
        "music_normalise": True,
        "overlay_mouse_passthrough": os.name == "nt",
        "overlay_hotkeys_enabled": os.name == "nt",
        # Existing profile files without the old boolean retain Expanded;
        # genuinely new commander profiles begin with the everyday Standard
        # layout. Stored True/False choices remain authoritative either way.
        "station_info_auto_hide_enabled": False,
        "survey_codex_flags": True,
        "survey_spansh_bodies": True,
        "raven_sync_enabled": True,
        "bgs_online_enabled": True,
        "trading_online_enabled": True,
        "raven_share_ship_cargo": False,
        "colony_show_carriers": True,
        "colony_carrier_delta": False,
        "colony_collapse_covered": True,
        "colony_highlight_almost": False,
        "colony_show_on_right_panel": True,
        "colony_inline_carriers": False,
        "colony_hide_other_overlays": False,
        "colony_planner_include_planned": False,
        "colony_planner_buff_nerf": True,
        "rebuy_warnings_enabled": True,
        "toast_fss_signals_enabled": True,
        "toast_dss_signals_enabled": True,
        "data_risk_warnings_enabled": True,
        "screenshots_enabled": False,
        "screenshot_captions": False,
        "screenshot_postcards": False,
        "galaxy_minimap_route": True,
        "galaxy_minimap_labels": True,
        "galaxy_minimap_spansh": True,
        "capsule_open_on_login": False,
        "capsule_blur_sealed": True,
        "capsule_sign_shares": True,
        "capsule_hide_received": True,
        "on_this_day_watcher": True,
        "galaxy_minimap_capsules": True,
        "galaxy_minimap_orders": True,
        "music_follow_game": False,
        "music_jump_duck": True,
        "flight_log_notice": True,
        "trading_sell_large": False,
        "trading_sell_carriers": False,
        "trading_sell_planetary": True,
        "postcard_photo": True,
        "postcard_facts": True,
        "postcard_note": True,
        "postcard_doing": True,
        "postcard_postmark": True,
        "postcard_size_lettering": 100,
        "postcard_size_note": 100,
        "postcard_size_details": 100,
        "ground_popup_position_migrated": False,
        "ground_target_active": False,
        "auto_copy_waypoint": False,
        "expedition_gec_enabled": True,
        "route_auto_note_from_edsm": True,
        "achievements_enabled": True,
        "achievement_notifications_enabled": True,
        "hud_crt_enabled": True,
        "hud_crt_motion_enabled": True,
        "adaptive_command_enabled": True,
        "reduced_motion_enabled": False,
        "flight_log_mode_enabled": False,
    }
    for setting in PROFILE_TEXT_SETTINGS:
        if setting not in profile:
            profile[setting] = config.get(setting, text_defaults.get(setting, "")) if is_initial_profile else text_defaults.get(setting, "")
    for setting in PROFILE_BOOL_SETTINGS:
        if setting not in profile:
            profile[setting] = bool(config.get(setting, bool_defaults.get(setting, False))) if is_initial_profile else bool_defaults.get(setting, False)
    for setting in PROFILE_VALUE_SETTINGS:
        if setting not in profile and setting in config:
            profile_defaults = {
                "ui_custom_themes": {},
                "nav_collapsed_groups": [],
                "galnet_rotation_seconds": 7,
                "galnet_refresh_minutes": 30,
                "deck_sounds_volume": 50,
                "ui_scale_percent": 100,
                "ui_text_scale_percent": 100,
                "ui_text_min_px": 12,
                "overlay_text_scale_percent": 100,
                "overlay_frame_rate": 30,
                # Black areas see-through (WebView2 without the GPU): 5.5.3.3.1.
                "overlay_transparency_fix": False,
                "overlay_classic_windows": False,
                "overlay_map_keep_visible": [],
                "hud_tall_keep": [],
                "overlay_groups": [],
                "overlay_group_state": {},
                # Overlays that hide while a menu is open: each overlay's own choice (5.8.4).
                "overlay_menu_hide": [],
                # Overlays with their own opacity (Studio id: percent).
                "overlay_opacity_by_overlay": {},
                "overlay_controller_bindings": {},
                "watcher_ship_macros": {},
                "watcher_ship_commands": {},
                "overlay_opacity_percent": 100,
                "overlay_layout_presets": {},
                "overlay_layout_studio_geometry": "1080x720",
                "dashboard_module_order": ["system", "activity", "route", "session", "priorities", "codex", "feed"],
                "dashboard_hidden_modules": [],
                "dashboard_module_lanes": {},
                "dashboard_page_layouts": {},
                "dashboard_window_geometry": "1720x1120",
                "dashboard_window_physical": False,
                "flight_log_geometry": "820x650",
                "explore_map_view_state": {},
                "explore_map_annotations": [],
                "explore_map_annotation_geometry": "470x360",
                "stellar_survey_queue_state": {},
                "survey_text_scale_percent": 0,
                "hud_text_scale_percent": 0,
                "contact_scope_timeout_s": 45,
                "jump_info_linger_s": 0,
                "heartbeat_orb_size": 54,
                "heartbeat_frame_rate": 0,
                "heartbeat_text_scale_percent": 0,
                "watcher_voice_volume": 80,
                "home_system_pos": None,
                "galaxy_minimap_text_scale_percent": 0,
                "expedition_risk_cr": 100_000_000,
                "expedition_poi_range_ly": 150,
                "hud_pages_text_percent": 100,
                "hud_glass": 70,
                "rhino_map_text_scale_percent": 0,
                "postcard_hold_s": 10,
                "postcard_themes": {},
                "capsule_notice_s": 25,
                "trading_sell_radius": 50,
                "music_scene_playlists": {},
                "music_follow_fade_s": 2,
                "music_scene_tracks": {},
                "rig_tracker_spacing_m": 78,
                "rig_tracker_warn_m": 3500,
                "rig_tracker_drop_m": 7,
                "galnet_ticker_stories": 5,
                "galnet_ticker_width": 860,
                "galnet_ticker_text_scale_percent": 0,
                "music_player_text_scale_percent": 0,
                "cargo_text_scale_percent": 0,
                "carrier_text_scale_percent": 0,
                "prospector_text_scale_percent": 0,
                "planet_materials_text_scale_percent": 0,
                "powerplay_text_scale_percent": 0,
                "gravity_text_scale_percent": 0,
                "station_text_scale_percent": 0,
                "toast_text_scale_percent": 0,
                "achievement_text_scale_percent": 0,
                "contact_scope_text_scale_percent": 0,
                "jump_info_text_scale_percent": 0,
                "colony_needs_text_scale_percent": 0,
                "trade_route_text_scale_percent": 0,
                "crew_orders_text_scale_percent": 0,
                "stream_chat_text_scale_percent": 0,
                "stream_chat_cooldown_s": 20,
                "stream_chat_game_gap_min": 3,
                "materials_roll": 100,
                "helm_daily_days": 30,
                "helm_before_keep": 100,
                "expedition_text_scale_percent": 0,
                "rig_tracker_text_scale_percent": 0,
                "postcard_text_scale_percent": 0,
                "ground_text_scale_percent": 0,
                "music_player_auto_hide": 0,
                "music_player_next_count": 1,
                "music_volume": 80,
                "music_position": 0,
                "dss_efficiency_stats": {
                    "mapped": 0, "efficient": 0, "probes": 0,
                    "target": 0, "seen": [],
                },
                # A new commander starts each feature afresh (5.8.7).
                **_features.setting_defaults(),
            }
            profile[setting] = (
                profile_defaults[setting] if not is_initial_profile and setting in profile_defaults
                else config.get(setting)
            )
    # A new commander starts where the one before had things, but at GalNet's own size: a Ticker's place is no place for its box.
    if not profile_config_exists and overlay_places.is_ticker("galnet_ticker_hud", config) != overlay_places.is_ticker("galnet_ticker_hud", profile):
        spot = overlay_places.starting_place("galnet_ticker_hud", profile, (profile.get("galnet_ticker_hud_x") or 0, profile.get("galnet_ticker_hud_y") or 0))
        profile["galnet_ticker_hud_x"], profile["galnet_ticker_hud_y"] = spot
    cleared = resolve_hotkey_clashes(profile, text_defaults)
    if cleared:
        logging.info("Hotkeys cleared where a default clashed with your own: %s", ", ".join(cleared))
    for setting in PROFILE_TEXT_SETTINGS:
        config[setting] = profile.get(setting, "")
    for setting in PROFILE_BOOL_SETTINGS:
        config[setting] = bool(profile.get(setting, False))
    for setting in PROFILE_VALUE_SETTINGS:
        if setting in profile:
            config[setting] = profile.get(setting)
    # 5.8.7: a plugin companion's settings ("plugin-<id>_thoughts" and the rest) are each commander's own too.
    for setting in [key for key in config if str(key).startswith(PLUGIN_SETTING_PREFIX)]:
        config.pop(setting, None)
    for setting, value in profile.items():
        if str(setting).startswith(PLUGIN_SETTING_PREFIX):
            config[setting] = value
    return config


def save_active_profile_config(config):
    _drop_retired_watcher_settings(config)
    key = get_active_profile(config)
    profiles = config.setdefault("commander_profiles", {})
    profile = profiles.setdefault(key, {})
    profile["commander_name"] = config.get("active_commander_name", "Unknown Commander")
    profile["fid"] = config.get("active_commander_fid", "")
    for setting in PROFILE_TEXT_SETTINGS:
        profile[setting] = config.get(setting, "")
    for setting in PROFILE_BOOL_SETTINGS:
        profile[setting] = bool(config.get(setting, False))
    for setting in PROFILE_VALUE_SETTINGS:
        if setting in config:
            profile[setting] = config.get(setting)
    plugin_settings = tuple(key for key in config if str(key).startswith(PLUGIN_SETTING_PREFIX))
    for setting in plugin_settings:
        profile[setting] = config.get(setting)
    profile_payload = {k: profile.get(k) for k in ("commander_name", "fid") + PROFILE_SETTINGS + plugin_settings if k in profile}
    try:
        with open(get_profile_config_file(key), "w") as f:
            json.dump(profile_payload, f, indent=4)
    except Exception:
        pass
    profiles[key] = {
        "commander_name": profile.get("commander_name", "Unknown Commander"),
        "fid": profile.get("fid", ""),
    }
    config["active_commander_profile"] = key
    return profile


def save_config(config):
    """Persist global config plus the active commander's profile config."""
    save_active_profile_config(config)
    root_payload = {}
    for key in GLOBAL_ONLY_KEYS:
        if key in config:
            root_payload[key] = config.get(key)
    profiles = {}
    for key, profile in config.get("commander_profiles", {}).items():
        profiles[key] = {
            "commander_name": profile.get("commander_name", "Unknown Commander"),
            "fid": profile.get("fid", ""),
        }
    root_payload["commander_profiles"] = profiles
    for key in DEPRECATED_CONFIG_KEYS:
        root_payload.pop(key, None)
    with open(CONFIG_FILE, "w") as f:
        json.dump(root_payload, f, indent=4)


def load_config():
    """Loads configuration from file or returns defaults.

    A profile RESTORE is not applied here (5.9.1): this also runs before the
    single-instance check, so a second copy started while the app was live
    put the backup back under it. app.main applies it once it holds the lock."""
    config_existed = os.path.exists(CONFIG_FILE)
    detected_journal = detect_elite_journal_path()
    defaults = {
        **OVERLAY_ENABLE_DEFAULTS,
        'journal_path': '',
        'watcher_renderer_logging': False,
        'api_enabled': False,
        'api_port': 7380,
        'api_allow_lan': False,
        'api_allow_control': True,
        'pocket_enabled': False,
        'pocket_port': 7390,
        'pocket_window_at_start': False,
        'pocket_buttons': 'all',        # 'all' (here and any device it's open to), 'pc' (this PC only) or 'off'
        'pocket_button_rows': {},       # what you've taken off a row or put on it (core/pocket_buttons.py)
        'plugins_enabled': [],
        'plugins_granted': {},
        'plugins_declined': {},
        'plugin_overlay_slots': {},
        'plugin_hotkeys': {},
        'plugins_dev': [],
        'nav_collapsed_groups': [],
        'overlay_mouse_passthrough': os.name == 'nt',
        'overlay_hotkeys_enabled': os.name == 'nt',
        'overlay_hotkey_layout_studio': 'Ctrl+Alt+Shift+F10',
        'overlay_hotkey_toggle_all': 'Ctrl+Alt+Shift+F11',
        'overlay_hotkey_navigation': '',
        'overlay_hotkey_navigation_layout': '',
        'overlay_hotkey_hud_page_next': '',
        'overlay_hotkey_hud_pages_mode': '',
        'overlay_hotkey_hud_size_next': '',
        'hud_pages': 'auto',
        'hud_pages_takeover': True,
        'hud_hold_lists': True,
        'hud_page_expedition': True,
        'hud_page_jump': True,
        'hud_page_survey': True,
        'hud_page_planet': True,
        'hud_page_rhino': True,
        'hud_page_mining': True,
        'hud_page_combat': True,
        'hud_page_station': True,
        'hud_page_colony': True,
        'hud_page_carrier': True,
        'hud_page_trade': True,
        'hud_page_powerplay': True,
        'overlay_hotkey_survey': '',
        'overlay_hotkey_contact_scope': '',
        'overlay_hotkey_station_info': '',
        'overlay_hotkey_cargo': '',
        'overlay_hotkey_carrier': '',
        'overlay_hotkey_prospector': '',
        'overlay_hotkey_planet_materials': '',
        'overlay_hotkey_powerplay': '',
        'overlay_hotkey_gravity': '',
        'overlay_hotkey_notifications': '',
        'overlay_hotkey_achievements': '',
        'overlay_hotkey_heartbeat': '',
        'overlay_hotkey_galnet_ticker': '',
        'overlay_hotkey_jump_info': '',
        'overlay_hotkey_colony_needs': '',
        'overlay_hotkey_trade_route': '',
        **{f'overlay_hotkey_plugin_{n}': '' for n in range(1, 5)},
        'overlay_hotkey_crew_orders': '',
        'overlay_hotkey_stream_chat': '',
        'overlay_hotkey_stream_mute': '',
        'overlay_hotkey_stream_credits': '',
        'stream_chat_channel': '',
        'stream_chat_where': 'region',
        'stream_chat_blocked': '',
        'materials_locker_sort': 'name',
        'overlay_hotkey_orders_accept': '',
        'overlay_hotkey_orders_decline': '',
        'overlay_hotkey_expedition': '',
        'overlay_hotkey_rig_tracker': '',
        'overlay_hotkey_rig_1': 'Ctrl+Alt+1',
        'overlay_hotkey_rig_2': 'Ctrl+Alt+2',
        'overlay_hotkey_rig_3': 'Ctrl+Alt+3',
        'overlay_hotkey_rig_4': 'Ctrl+Alt+4',
        'overlay_hotkey_rig_5': 'Ctrl+Alt+5',
        'overlay_hotkey_rig_6': 'Ctrl+Alt+6',
        'overlay_hotkey_rig_clear': '',
        'overlay_hotkey_rhino_survey_centre': 'Ctrl+Alt+7',
        'overlay_hotkey_rhino_survey_edge': 'Ctrl+Alt+8',
        'overlay_hotkey_rhino_deposit_mark': 'Ctrl+Alt+9',
        'overlay_hotkey_rhino_deposit_mined_out': '',
        'overlay_hotkey_rhino_trace': 'Ctrl+Alt+0',
        'overlay_hotkey_rhino_trace_forget': '',
        'overlay_hotkey_rhino_circle': '',
        'overlay_hotkey_rhino_site_save': '',
        'overlay_hotkey_group_1': '',
        'overlay_hotkey_group_2': '',
        'overlay_hotkey_group_3': '',
        'overlay_hotkey_group_4': '',
        'overlay_hotkey_group_5': '',
        'overlay_hotkey_group_6': '',
        'overlay_hotkey_group_7': '',
        'overlay_hotkey_group_8': '',
        'overlay_hotkey_rhino_survey_clear': '',
        'overlay_hotkey_galaxy_minimap': '',
        'overlay_hotkey_galaxy_minimap_view': '',
        'overlay_hotkey_rhino_map': '',
        'overlay_hotkey_rhino_map_range': '',
        'overlay_hotkey_postcards': '',
        'overlay_hotkey_colony_refresh': '',
        'overlay_hotkey_colony_fold': '',
        'raven_api_key': '',
        'overlay_hotkey_music_player': '',
        'overlay_hotkey_music_play_pause': '',
        'overlay_hotkey_music_next': '',
        'overlay_hotkey_music_previous': '',
        'overlay_hotkey_planet_waypoint': '',
        'overlay_hotkey_field_bookmark': 'Ctrl+Alt+Shift+F12',
        'overlay_hotkey_watcher_poke': 'Ctrl+Alt+Shift+F9',
        'overlay_hotkey_watcher_answer_1': '',
        'overlay_hotkey_watcher_answer_2': '',
        'overlay_hotkey_watcher_answer_3': '',
        'overlay_hotkey_watcher_talk': 'Ctrl+Alt+Shift+F8',
        # New installs start with Standard. An older root config that somehow
        # lacks the setting keeps the historical Expanded default.
        'prospector_hud_timeout_s': 45,
        'hud_x': 100,
        'hud_y': 100,
        **overlay_places.starting_places(),
        'gravity_warning_hud_timeout_s': 20,
        'gravity_warning_threshold_g': 3.0,
        'station_info_auto_hide_enabled': False,
        'station_info_timeout_s': 30,
        'station_info_timeout_semantics_version': 1,
        **SIZE_DEFAULTS,                 # each overlay's own size, for those drawn as the HUD is (6.0.1)
        'survey_text_scale_percent': 0,
        'survey_codex_flags': True,
        'survey_spansh_bodies': True,
        'survey_codex_flags_version': 1,
        'ui_text_min_version': 1,
        'overlay_hide_when_game_closed_version': 1,
        'overlay_visibility_version': 1,
        'raven_sync_enabled': True,
        'bgs_online_enabled': True,
        'trading_online_enabled': True,
        'raven_share_ship_cargo': False,
        'colony_show_carriers': True,
        'colony_carrier_delta': False,
        'colony_collapse_covered': True,
        'colony_highlight_almost': False,
        'colony_show_on_right_panel': True,
        'colony_inline_carriers': False,
        'colony_hide_other_overlays': False,
        'colony_planner_include_planned': False,
        'colony_planner_buff_nerf': True,
        'hud_text_scale_percent': 0,
        'hud_font_face': 'cockpit',
        'hud_label_size': 'standard',
        'hud_bright_labels': False,
        # Navigation HUD hologram: full, still (low-end PCs) or off (5.5.3).
        'hud_scene_mode': 'full',
        # 6.0.1: one row (slim), as designed (standard), or with the moment's list, in place of other overlays (tall); folding
        # to one row by itself when nothing's going on; and how solid what's behind its words is, in percent.
        'hud_size': 'standard',
        'hud_page_held': 'nav',
        'hud_fold': False,
        'hud_glass': 70,
        # 5.7.8: the Nav HUD's distance, from Sol or your home system.
        'hud_distance_from': 'sol',
        'contact_scope_timeout_s': 45,
        'jump_info_linger_s': 0,
        **{f'plugin_hud_{n}_{axis}': value for n in range(1, 5) for axis, value in (("x", 80 + 40 * n), ("y", 200 + 70 * n))},
        'stream_chat_cooldown_s': 20,
        'stream_chat_game_gap_min': 3,
        'materials_roll': 100,
        'helm_daily_days': 30,
        'helm_before_keep': 100,
        # 5.5.3.7: the Galaxy Minimap (size, whole galaxy or around you, the
        # plotted route) and Postcards (hold, photo, size).
        'galaxy_minimap_view': 'route',
        'rhino_map_show': 'rhino',
        'rhino_map_up': 'heading',
        'rhino_map_range': 'auto',
        'rhino_map_size': 'standard',
        'rhino_map_view': 'tilted',
        'rhino_map_spacing': 'placing',
        'galaxy_minimap_route': True,
        'galaxy_minimap_labels': True,
        'galaxy_minimap_spansh': True,
        'capsule_open_on_login': False,
        'capsule_blur_sealed': True,
        # Sharing capsules (5.5.4): sign the ones you share with your name, and
        # keep the ones others send you unread until you get there.
        'capsule_sign_shares': True,
        'capsule_hide_received': True,
        'on_this_day_watcher': True,
        'galaxy_minimap_capsules': True,
        'galaxy_minimap_orders': True,
        'music_follow_game': False,
        'music_jump_duck': True,
        'flight_log_notice': True,
        'trading_sell_large': False,
        'trading_sell_carriers': False,
        'trading_sell_planetary': True,
        'galaxy_minimap_text_scale_percent': 0,
        # The region names' own size (5.5.4); 0 follows the minimap's text size.
        'rhino_map_text_scale_percent': 0,
        'postcard_hud_x': 1700,
        'postcard_hud_y': 640,
        'postcard_hold_s': 10,
        'capsule_notice_s': 25,
        'trading_sell_radius': 50,
        'music_scene_playlists': {},
        'music_follow_fade_s': 2,
        'music_scene_tracks': {},
        'postcard_photo': True,
        'postcard_facts': True,
        'postcard_note': True,
        'postcard_doing': True,
        'postcard_postmark': True,
        'postcard_size_lettering': 100,
        'postcard_size_note': 100,
        'postcard_size_details': 100,
        'postcard_style': 'polaroid',
        'capsule_delivery': 'both',
        'postcard_greeting': 'greetings',
        # 5.5.4: the note's words (the Watcher's, your own, none) and your themes.
        'postcard_note_mode': '',
        'postcard_note_text': '',
        'postcard_signature': '',
        'postcard_themes': {},
        'postcard_greeting_text': '',
        # Where saved postcards go; empty is the postcards folder in Void
        # Compass's own folder.
        'postcards_path': '',
        'heartbeat_orb_size': 54,
        # The Watcher's own Frame rate (5.5.7); 0 follows every overlay's.
        'heartbeat_frame_rate': 0,
        'heartbeat_eye_color': 'theme',
        # The Watcher between events (todo-watcher-life.md, 5.5.3).
        'heartbeat_liveliness': 'standard',
        'heartbeat_idle_motion': True,
        # Its inner voice: off, rare, occasional or chatty; and its nature.
        'heartbeat_thoughts': 'rare',
        'heartbeat_personality': 'weary',
        # How its thoughts look: a backdrop behind them, colour, size, stay.
        'heartbeat_thought_backdrop': True,
        'heartbeat_thought_colour': 'bright',
        'heartbeat_thought_size': 'standard',
        'heartbeat_thought_hold': 'standard',
        # Which side of the orb they go (5.5.3.5), the heading above them,
        # and the Watcher's own text size (0 follows all overlays).
        'heartbeat_thought_side': 'auto',
        'heartbeat_thought_heading': True,
        'crew_rota': False,
        'crew_rota_docked': 'aster',
        'crew_rota_scanning': 'axiom',
        'crew_rota_surface': 'axiom',
        'crew_rota_route': 'meridian',
        'crew_rota_deep': 'watcher',
        'crew_rota_flight': 'lyra',
        'crew_rota_deep_ly': 1000,
        # Crew Orders (5.7.7).
        'orders_enabled': True,
        # Crew banter (5.7.7).
        'crew_banter': 'sometimes',
        'crew_banter_size': 'three',
        'crew_banter_length': 'short',
        'crew_banter_gap': 20,
        'crew_banter_flight': True,
        'crew_banter_exploring': True,
        'crew_banter_port': True,
        'crew_banter_crew': True,
        'crew_banter_quiet': True,
        'orders_frequency': 'session',
        'start_page': 'last',
        'target_remarks': 'crew',
        'pad_lights': 'right',
        'pad_carrier_end': 'tower',
        'rhino_commodities_hidden': '',
        'crew_warnings': True,
        'pad_location': True,
        'stream_chat_enabled': False,
        'stream_chat_voice': True,
        'stream_chat_welcomes': True,
        'stream_chat_naming': True,
        'materials_wanted_toast': True,
        'materials_ready_toast': True,
        'materials_hide_unused': False,
        'stream_chat_hint': True,
        'stream_chat_show_chat': True,
        'mining_recap': True,
        'canonn_reports': True,
        'leave_behind_cr': 2000000,
        'muted_lines': [],
        **_features.setting_defaults(),
        'explore_nearby_radius': 25,
        'orders_kind_exobiology': True,
        'orders_kind_exploration': True,
        'orders_kind_travel': True,
        'orders_kind_trade': True,
        'orders_kind_colonisation': True,
        'orders_kind_powerplay': True,
        'orders_campaigns': True,
        'orders_watcher': True,
        'orders_copy_target': True,
        'orders_open_map': False,
        'heartbeat_text_scale_percent': 0,
        # The Watcher's voice (5.5.4): Piper with the HAL model, off until
        # the commander turns it on; how loud, how fast, and how much it says.
        'watcher_voice_enabled': False,
        # Talking to it by voice (5.7.1): off until downloaded and turned on.
        'watcher_listen_enabled': False,
        'watcher_listen_mic': '',
        'watcher_listen_mode': 'hold',
        'watcher_listen_model': 'fast',
        # The Watcher working the ship (5.7.3): only when you ask, with Elite's own keys.
        'watcher_ship_enabled': True,
        'watcher_ship_macros': {},
        'watcher_ship_commands': {},
        'watcher_voice_volume': 80,
        'companion_identity': 'watcher',
        'aster_thoughts': 'occasional',
        **companions.new_defaults(),
        'aster_humour': 'dry',
        'aster_hud_accent': 'signature',
        'aster_hud_liveliness': 'standard',
        'aster_hud_focus': 'tracking',
        'heartbeat_focus_movement': 'tracking',
        'aster_voice_speed': 'standard',
        'aster_voice_level': 'every',
        'aster_voice_enabled': False,
        'aster_hud_motion': True,
        'aster_voice_volume': 80,
        'aster_hud_size': 144,
        'watcher_voice_speed': 'standard',
        'watcher_voice_level': 'every',
        # Home (5.5.4): distances "from home" start here. Empty is Sol; the
        # coordinates are looked up when it's set.
        'home_system': '',
        'home_system_pos': None,
        'galnet_ticker_stories': 5,
        'galnet_ticker_width': 860,
        'galnet_ticker_text_scale_percent': 0,
        'galnet_ticker_speed': 'standard',
        'galnet_ticker_content': 'summary',
        'galnet_ticker_show_date': True,
        'rig_tracker_show_holds': True,
        'rig_tracker_guide': True,
        'rig_tracker_deposit': True,
        'rig_tracker_spacing_m': 78,
        'rig_tracker_warn_m': 3500,
        'rig_tracker_drop_m': 7,
        'music_player_hud_x': 40,
        'music_player_hud_y': 880,
        'music_player_layout': 'card',
        'music_player_skin': 'deck',
        'music_player_visualizer': 'bars',
        'music_player_colour': 'theme',
        'music_player_palette': 'neon',
        'music_player_show_art': True,
        'music_player_show_details': True,
        'music_player_show_next': True,
        'music_player_text_scale_percent': 0,
        'cargo_text_scale_percent': 0,
        'carrier_text_scale_percent': 0,
        'prospector_text_scale_percent': 0,
        'planet_materials_text_scale_percent': 0,
        'powerplay_text_scale_percent': 0,
        'gravity_text_scale_percent': 0,
        'station_text_scale_percent': 0,
        'toast_text_scale_percent': 0,
        'achievement_text_scale_percent': 0,
        'contact_scope_text_scale_percent': 0,
        'jump_info_text_scale_percent': 0,
        'colony_needs_text_scale_percent': 0,
        'trade_route_text_scale_percent': 0,
        **{f'plugin_{n}_text_scale_percent': 0 for n in range(1, 5)},
        'crew_orders_text_scale_percent': 0,
        'stream_chat_text_scale_percent': 0,
        'expedition_text_scale_percent': 0,
        'rig_tracker_text_scale_percent': 0,
        'postcard_text_scale_percent': 0,
        'ground_text_scale_percent': 0,
        'music_player_auto_hide': 0,
        'music_player_next_count': 1,
        'music_volume': 80,
        'music_shuffle': False,
        'music_normalise': True,
        'music_repeat': 'all',
        'music_playlist_id': '',
        'music_track_id': '',
        'music_position': 0,
        'dss_efficiency_stats': {
            'mapped': 0, 'efficient': 0, 'probes': 0,
            'target': 0, 'seen': [],
        },
        'low_fuel_threshold_pct': 0.25,
        'expedition_risk_cr': 100_000_000,
        # 5.6.1: points of interest near the route, from EDAstro's catalogue.
        'expedition_gec_enabled': True,
        'expedition_poi_range_ly': 150,
        'hud_pages_text_percent': 100,
        'main_geometry': '1000x700',
        'dashboard_window_geometry': '1720x1120',
        'dashboard_window_physical': False,
        'dashboard_module_order': ['system', 'activity', 'route', 'session', 'priorities', 'codex', 'feed'],
        'dashboard_hidden_modules': [],
        'dashboard_module_lanes': {},
        'dashboard_page_layouts': {},
        'flight_log_geometry': '820x650',
        'flight_log_mode_enabled': False,
        'settings_geometry': '980x800',
        'ground_target_window_geometry': '430x230+1220+260',
        'ground_popup_geometry': '340x140+1320+160',
        'ground_popup_position_migrated': False,
        'ground_target_active': False,
        'ground_target_lat': None,
        'ground_target_lon': None,
        'ground_target_system': '',
        'ground_target_body': '',
        'ground_target_label': '',
        'ground_target_site_id': None,
        'perf_spike_threshold_ms': 45.0,
        'ui_watchdog_spike_ms': 120.0,
        'ui_stall_sampler_enabled': True,
        'ui_stall_sample_ms': 200.0,
        'db_commit_interval_ms': 250,
        'screenshot_max_convert_per_cycle': 2,
        'overlay_topmost_refresh_ms': 12000,
        'runtime_trace_enabled': True,
        'runtime_trace_path': 'logs/runtime_trace.log',
        'crash_reporting_enabled': True,
        'watcher_max_journal_lines_per_cycle': 40,
        'watcher_startup_max_lines_per_cycle': 20,
        'watcher_startup_tail_bytes': 131072,
        'watcher_special_file_settle_ms': 200,
        'screenshots_enabled': False,
        # 5.5.3.7: a caption file beside each screenshot (its postcard in words).
        'screenshot_captions': False,
        # ... and each postcard drawn into a PNG in a Postcards folder there.
        'screenshot_postcards': False,
        'screenshots_path': default_screenshot_path(detected_journal),
        'edsm_cmdr_name': '',
        'edsm_api_key': '',
        'edsm_upload_enabled': False,
        # Inara (5.5.4): the commander's own Inara API key and name on Inara.
        'inara_api_key': '',
        'inara_cmdr_name': '',
        'inara_upload_enabled': False,
        'edsm_backfill_on_cache_rebuild': True,
        'automatic_profile_backups_enabled': True,
        'galnet_enabled': True,
        'galnet_auto_rotate_enabled': True,
        'console_pulse_music': True,
        'deck_sounds': False,
        'deck_sounds_volume': 50,
        'galnet_rotation_seconds': 7,
        'galnet_refresh_minutes': 30,
        'edsm_game_version': '',
        'edsm_game_build': '',
        'active_commander_profile': 'unknown_commander',
        'active_commander_name': 'Unknown Commander',
        'active_commander_fid': '',
        'commander_profiles': {},
        'route_plotter_geometry': '920x700',
        'edit_dialog_geometry': '420x220',
        'import_dialog_geometry': '440x540',
        'exploration_window_geometry': '1040x680',
        'system_plotter_form': {},
        'exploration_scout_form': {},
        'stellar_survey_queue_state': {},
        'route_auto_note_from_edsm': True,
        'auto_copy_waypoint': False,
        'eddn_market_upload_enabled': True,
        'achievements_enabled': True,
        'achievement_notifications_enabled': True,
        'hud_crt_enabled': True,
        'hud_crt_motion_enabled': True,
        'hud_crt_intensity': 'Subtle',
        'hud_animation_intensity': 'Standard',
        'adaptive_command_enabled': True,
        'adaptive_mode_lock': 'auto',
        'exploration_doctrine': 'balanced',
        'explore_active_page': 'System Survey',
        'explore_survey_filter': 'All bodies',
        'explore_discovery_filter': 'All',
        'explore_expedition_section': 'Overview',
        'explore_map_scope': 'All History',
        'explore_map_view_state': {},
        'explore_map_annotations': [],
        'explore_map_annotation_geometry': '470x360',
        'ui_scale_percent': 100,
        'ui_text_scale_percent': 100,
        'ui_text_min_px': 12,
        'overlay_text_scale_percent': 100,
        'overlay_hide_when_game_closed': True,
        'overlay_frame_rate': 30,
        'overlay_transparency_fix': False,
        'overlay_classic_windows': False,
        'overlay_map_keep_visible': [],
        'hud_tall_keep': [],
        'overlay_groups': [],
        'overlay_group_state': {},
        'overlay_menu_hide': [],
        'overlay_opacity_by_overlay': {},
        # Controller buttons as shortcuts (5.7.3): on, none bound yet.
        'overlay_controller_bindings': {},
        'controller_hotkeys_enabled': True,
        'elite_game_folder': '',
        'overlay_opacity_percent': 100,
        'overlay_layout_presets': {},
        'overlay_layout_studio_geometry': '1080x720',
        'reduced_motion_enabled': False,
        'ui_theme_name': _themes.DEFAULT_THEME_NAME,
        'ui_custom_themes': {},
        # Existing installations migrate silently; only a genuinely new
        # config receives the guided public-release setup.
        'onboarding_complete': bool(config_existed),
        'recovery_safe_mode_enabled': True,
        'app_backups_on_close': True,
        'last_app_version': '',
    }
    if os.path.exists(CONFIG_FILE):
        try:
            with open(CONFIG_FILE, 'r') as f:
                data = json.load(f)
                _drop_retired_watcher_settings(data)
                for key in DEPRECATED_CONFIG_KEYS:
                    data.pop(key, None)
                defaults.update(data)
                if "watcher_listen_model" not in data:
                    defaults["watcher_listen_model"] = "accurate"
        except Exception:
            pass
    if not defaults['journal_path']:
        defaults['journal_path'] = detected_journal
    apply_profile_config(defaults)
    return defaults
