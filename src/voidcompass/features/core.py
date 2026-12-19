"""What every feature may use (5.8.7): settings, where you are, the deck, the
crew and the other features' hooks. Nothing else of the deck is theirs to touch.

This is the one place that knows the deck's insides, so features don't. Keep it
small: a service belongs here when more than one feature could use it.
"""

from __future__ import annotations

import logging


# The deck's own services features may call until those parts are features themselves:
# service name -> the deck's method.
_SERVICES = {
    # 5.8.7: the plugin runtime's needs.
    "local_api": "_api_server",                 # the Local API (plugins call it inside the app)
    "deck_theme": "_html_dashboard_theme",      # the deck's colours, for a plugin's pages
    "apply_overlay_toggles": "_apply_runtime_feature_toggles",  # make or close overlays as their switches say
    "companion_refresh": "_companion_refresh",  # the crew changed: whoever's chosen takes the watch, if aboard
    # plugins change what you could from the deck, and read what it shows (plugins/access says what's closed)
    "deck_command": "_handle_html_workspace_command",
    "deck_action": "handle_html_dashboard_command",
    "deck_workspace": "_html_workspace",
    "persist_config": "_persist_config",
    "deck_publish": "_schedule_html_dashboard_publish",
    "apply_theme": "_apply_active_profile_theme",
    "places_refresh": "_plugin_places_changed",      # a plugin's notes on places changed: show them again
    "configure_hotkeys": "_configure_overlay_hotkeys",  # plugins' shortcut keys changed: register them again
    "galaxy_lookup": "_plugin_galaxy_lookup",        # a system as Void Compass looks it up (EDSM, Spansh)
    "stream_reply": "_plugin_stream_reply",          # a plugin answers a viewer's !command
    "route_plot": "_route_plot",            # plot a Spansh route (Explore's route tools)
    "route_adopt": "_route_adopt",          # make a plotted route the one you're following
    "route_forget": "_route_forget",        # stop following it
    "route_tools": "_html_route_tools",     # the route tools' state, for a page
    "recorder_open": "_recorder_open",      # open the Flight Recorder on a session
    "journey_sessions": "_journey_sessions",
    "journey_postcards": "_journey_postcards",
    "show_page": "_request_html_dashboard_page",
    "nav_context": "_build_navigation_hud_context",   # what the Navigation HUD knows of here
    "rock_facts": "_pocket_rock",                     # the rock you've just prospected, as the Navigation HUD has it
    # the Navigation HUD's pages and the cockpit's panels, for the Bridge
    "hud_page_build": "_hud_page_build",
    "hud_pages_facts": "_hud_pages_facts",
    "crew_rota_status": "_crew_rota_status",
    "watcher_thought": "_html_watcher_thought",
    "pad_panel": "_pad_panel",
    # the voices and the crew (until the companions are a feature)
    "watcher_voice_on": "_watcher_voice_on",
    "crewmate_voice_on": "_crewmate_voice_on",
    "crew_rota_facts": "_crew_rota_facts",
    "watcher_ship": "_watcher_ship",              # carry out a ship command (open the galaxy map...)
    "listen_for_control": "_listen_for_control",  # be told when one of Elite's own controls is pressed
    # what the journal and EDSM say of a place (Explore's, until it's a feature)
    "system_quiet": "_system_quiet",
    "someone_else_found": "_someone_else_found",
    "walked_before": "_walked_before",
}

# Overlays the deck still feeds itself, and how it redraws them.
_REDRAWS = {"hud": "update_hud", "galaxy_minimap_hud": "_update_galaxy_minimap_safely",
            "planet_materials_hud": "_refresh_planet_materials_overlay"}


class Core:
    api_version = 1

    def __init__(self, deck):
        self._deck = deck
        self.features = None     # the registry, set when it starts

    # -- settings ---------------------------------------------------------------------
    @property
    def config(self):
        config = getattr(self._deck, "config", None)
        if config is None:   # a bare deck (tests): settings of its own from now on
            config = self._deck.config = {}
        return config

    def save(self):
        """Keep the settings changed in ``config``."""
        try:
            self._deck._persist_config()
        except Exception:
            logging.debug("Settings not saved", exc_info=True)

    def profile(self):
        """The commander being flown (their profile key)."""
        from voidcompass.core.config import get_active_profile
        try:
            return get_active_profile(self.config)
        except Exception:
            return None

    def profile_file(self, name, profile=None):
        """A file in the commander's own profile folder."""
        from voidcompass.core.config import get_profile_file
        return get_profile_file(profile or self.profile(), name)

    def commander(self):
        """The commander flying, as the journal names them."""
        return {"name": getattr(self._deck, "cmdr_name", None), "fid": getattr(self._deck, "cmdr_fid", None),
                "credits": getattr(self._deck, "cmdr_balance", None)}

    def journal_folder(self):
        return self.config.get("journal_path") or getattr(getattr(self._deck, "watcher", None), "journal_path", None)

    def edsm_get(self, url, params=None, timeout=15, retries=1):
        """A GET from EDSM through the app's one rate-limited client (a worker thread's job)."""
        return self._deck.edsm._limited_get(url, params=params, timeout=timeout, retries=retries)

    # -- where you are -----------------------------------------------------------------
    def here(self):
        """The system and world you're at, as the journal last said."""
        deck = self._deck
        body_id = getattr(deck, "current_body_id", None)
        item = (getattr(deck, "scan_items_by_id", None) or {}).get(body_id) if body_id is not None else None
        item = item if isinstance(item, dict) else {}
        try:
            gravity = float(item.get("gravity_g"))
        except (TypeError, ValueError):
            gravity = None
        return {"system": getattr(deck, "current_sys", "") or "",
                "system_address": getattr(deck, "current_system_address", None),
                "body_id": body_id,
                "body": getattr(deck, "current_body_name", "") or item.get("name") or "",
                "planet_class": str(item.get("planet_class") or item.get("class") or ""),
                "gravity_g": gravity,
                "docked": bool(getattr(deck, "current_docked", False)),
                "station": (getattr(deck, "current_station_name", "") or "") if getattr(deck, "current_docked", False) else "",
                "market_id": getattr(deck, "current_station_market_id", None),
                "coords": getattr(deck, "current_coords", None),
                "gui_focus": getattr(deck, "current_gui_focus", -1),
                # The last station named (also on foot there, or just undocked), and how you're flying.
                "station_name": getattr(deck, "current_station_name", "") or "",
                "flight_state": str(getattr(deck, "hud_flight_state", "") or ""),
                # The body's name as the journal last said it ("" between bodies), the local space
                # (a ring, a belt), the asteroid field kind, what the game's target is, where you touched down.
                "body_name": str(getattr(deck, "current_body_name", "") or ""),
                "local_space": str(getattr(deck, "current_local_space_name", "") or ""),
                "asteroid_field": str(getattr(deck, "current_asteroid_field_kind", "") or ""),
                "destination": getattr(deck, "current_destination_details", None),
                "touchdown": getattr(deck, "_rhino_touchdown_location", None),
                "star_class": str(getattr(deck, "star_class", "") or ""),
                "undiscovered": bool(getattr(deck, "system_undiscovered", False))}

    def surface(self):
        """On a planet's surface: where (lat, lon, heading, the planet's radius in metres), in what
        (in_srv, on_foot, vehicle) and the surface vehicle's fuel."""
        deck = self._deck

        def ask(name):
            method = getattr(deck, name, None)
            try:
                return method() if callable(method) else None
            except Exception:
                return None
        return {"on_planet": bool(getattr(deck, "on_planet", False)),
                "lat": getattr(deck, "current_latitude", None), "lon": getattr(deck, "current_longitude", None),
                "heading": getattr(deck, "current_heading", None), "radius": getattr(deck, "current_planet_radius", None),
                "in_srv": bool(getattr(deck, "current_in_srv", False)), "on_foot": bool(getattr(deck, "current_on_foot", False)),
                "vehicle": str(getattr(deck, "current_vehicle_name", "") or ""),
                "fuel_reservoir": getattr(deck, "current_surface_fuel_reservoir", None),
                "vehicle_fuel": bool(ask("_surface_vehicle_fuel_active")), "fuel_percent": ask("_surface_fuel_percent"),
                "landed": bool(getattr(deck, "current_landed", False)), "altitude_m": getattr(deck, "current_altitude_m", None),
                # Where your ship stands, while you're out of it and that's known.
                "ship": getattr(deck, "surface_ship_position", None)}

    def ship_stands(self, at=None):
        """Your ship is on the ground at (lat, lon), or None: it's up, or down somewhere nobody's said."""
        self._deck.surface_ship_position = {"lat": float(at[0]), "lon": float(at[1]), "kind": "ship"} if at else None
        self._deck._ground_ui_needs_update = True

    def target(self):
        """The planet compass's target: a lat/lon (and the body, label and saved site it's for)."""
        deck = self._deck
        return {"active": bool(getattr(deck, "target_latlon_active", False)),
                "lat": getattr(deck, "target_lat", None), "lon": getattr(deck, "target_lon", None),
                "body": getattr(deck, "ground_target_body", "") or "", "label": getattr(deck, "ground_target_label", "") or "",
                "site_id": getattr(deck, "ground_target_site_id", "") or ""}

    def set_target(self, latitude, longitude, **where):
        """Point the planet compass (``system``, ``body``, ``label``, ``site_id`` as the deck's set_ground_target)."""
        return self._deck.set_ground_target(latitude, longitude, **where)

    def clear_target(self):
        return self._deck.clear_ground_target()

    def signals(self):
        """The bodies' signals the journal reported (SAASignalsFound/FSSBodySignals), by body."""
        return getattr(self._deck, "body_signals", None) or {}

    def body(self, body_id):
        """This system's scan of a body by its id, or None."""
        item = (getattr(self._deck, "scan_items_by_id", None) or {}).get(body_id)
        return item if isinstance(item, dict) else None

    def planet_materials(self):
        """The commander's planet materials store (surface deposits and what they hold)."""
        return self._deck._planet_materials_store()

    def planetary_map(self):
        """(the surface map in one frame, its plane) from the Planetary page, or (None, None)."""
        planetary = getattr(self._deck, "_planetary_map", None)
        plane_map = planetary() if callable(planetary) else None
        return plane_map, getattr(self._deck, "_planetary_plane", None)

    def specialists(self):
        """The specialist engine: the live mining run, exobiology and combat sessions, or None."""
        return getattr(self._deck, "specialist_engine", None)

    def mining_snapshot(self):
        engine = self.specialists()
        return engine.mining_snapshot() if engine is not None else {}

    def field_intelligence(self):
        """What the deck knows of the trip so far (exploration_intelligence): the way home, endurance, risk."""
        from voidcompass.exploration.exploration_intelligence import build_field_intelligence
        return build_field_intelligence(self._deck)

    def codex(self):
        """Your codex finds (exploration.codex_index.CodexIndex), or None."""
        return getattr(self._deck, "codex_index", None)

    def captains_log(self):
        """The Captain's Log (sessions and highlights), or None."""
        return getattr(self._deck, "captains_log", None)

    def expeditions(self):
        """The expedition record (exploration.expedition_manager.ExpeditionManager), or None."""
        return getattr(self._deck, "expedition_manager", None)

    def waypoints(self):
        """The waypoint route you follow (the HUD and the minimap's), or None."""
        return getattr(self._deck, "waypoint_manager", None)

    def nav_route(self):
        """The game's plotted route (NavRoute.json) as rows."""
        return list(getattr(self._deck, "nav_route_entries", None) or ())

    def edsm(self):
        """The app's EDSM client, or None."""
        return getattr(self._deck, "edsm", None)

    def carrier_record(self):
        """Your fleet carrier as the tracker keeps it ({} until known)."""
        return getattr(getattr(self._deck, "carrier_tracker", None), "carrier_data", None) or {}

    def records(self):
        """The commander's whole record (companion_state), read only."""
        return getattr(self._deck, "companion_state", None) or {}

    def page(self):
        """The deck page open now ("" when none)."""
        return str(getattr(self._deck, "_html_dashboard_active_page", "") or "")

    def position(self):
        """The ship's [x, y, z], when the journal has given one for the system it is in
        (0, 0, 0 is only believed in Sol), or None."""
        here = self.here()
        system = here["system"]
        try:
            position = [float(value) for value in here["coords"]]
        except (TypeError, ValueError):
            return None
        if len(position) != 3 or not system or system == "---":
            return None
        if not any(position) and system.casefold() != "sol":
            return None
        return position

    def odyssey(self):
        """The game being played is Odyssey (as the journal said; Odyssey until told otherwise)."""
        return bool(getattr(self._deck, "game_odyssey", True))

    def carrier(self):
        """Your fleet carrier as the carrier page shows it, or None."""
        tracker = getattr(self._deck, "carrier_tracker", None)
        return tracker.display_carrier() if tracker is not None else None

    def engineering(self):
        """The commander's engineering record (materials, wishlists, builds, fleet: engineer_materials.json).
        Change it in place and save with save_engineering."""
        state = getattr(self._deck, "engineer_materials", None)
        if not isinstance(state, dict):
            state = self._deck.engineer_materials = {}
        return state

    def save_engineering(self, state=None):
        save = getattr(self._deck, "_save_engineer_materials", None)
        if callable(save):
            save(self.engineering() if state is None else state)

    def body_details(self, body_id):
        """What the journal said of a body's conditions (landable, gravity_g, ...), or {}."""
        found = (getattr(self._deck, "body_scan_data", None) or {}).get(body_id)
        return dict(found) if isinstance(found, dict) else {}

    def sessions(self):
        """The Captain's Log's sessions, newest first."""
        log = getattr(self._deck, "captains_log", None)
        try:
            return list(log.sessions()) if log is not None else []
        except Exception:
            logging.debug("Captain's Log sessions skipped", exc_info=True)
            return []

    def record(self, key):
        """A part of the commander's record the deck keeps (companion_state.json), or None. Read only:
        change it with keep_record."""
        return (getattr(self._deck, "companion_state", None) or {}).get(key)

    def keep_record(self, key, value):
        """Change a part of the commander's record, and save it."""
        state = getattr(self._deck, "companion_state", None)
        if not isinstance(state, dict):
            return False
        state[key] = value
        save = getattr(self._deck, "_save_companion_state", None)
        if callable(save):
            save()
        return True

    def talk_lookup(self, topic):
        """TALK's answer-maker for a topic ("ship", "cargo", "galnet"...): a function giving its lines, or None."""
        lookup = getattr(self._deck, f"_watcher_lookup_{topic}", None) if str(topic).isidentifier() else None
        return lookup if callable(lookup) else None

    def danger_quiet_until(self):
        """Until when (monotonic) "in danger" is the game's jump/supercruise flicker, not a fight."""
        return float(getattr(self._deck, "_danger_quiet_until", 0.0) or 0.0)

    def session_started(self):
        """When this session began (unix time), or None."""
        return getattr(self._deck, "session_start_ts", None)

    def flags(self):
        """Status.json's Flags and Flags2, as last read."""
        return (int(getattr(self._deck, "current_status_flags", 0) or 0),
                int(getattr(self._deck, "current_status_flags2", 0) or 0))

    def travel_history(self):
        """Where you've been: the deck's TravelHistory (rows of [utc, system, ...] under its lock), or None. Read only."""
        return getattr(self._deck, "travel_history", None)

    def bodies(self):
        """The bodies scanned in this system (the deck's scan rows: body_id, name, is_belt, ...)."""
        items = getattr(self._deck, "scan_items", None) or list((getattr(self._deck, "scan_items_by_id", None) or {}).values())
        return [item for item in items if isinstance(item, dict)]

    def contact_names(self):
        """Names heard on comms and the FSS this session (ships, carriers, stations)."""
        ledger = getattr(self._deck, "contact_ledger", None)
        try:
            return list(ledger.names()) if ledger is not None else []
        except Exception:
            return []

    def ship(self):
        """The ship you're flying: its symbol, hold size, jump range and what's in the hold (Cargo.json)."""
        deck = self._deck
        ship = dict(getattr(deck, "cmdr_ship", None) or {})
        ship["cargo_capacity"] = ship.get("cargo_capacity") or getattr(deck, "cargo_capacity", 0) or 0
        ship["cargo"] = list(getattr(deck, "current_cargo_inventory", None) or ())
        ship["vessel"] = str(getattr(deck, "current_cargo_vessel", "") or "Ship")   # whose hold: Ship, SRV, ...
        ship["by_hold"] = getattr(deck, "_cargo_inventory_by_hold", None)              # each vehicle's hold, kept apart
        ship["partial"] = bool(getattr(deck, "_ship_hold_partial", False))              # the hold isn't fully known yet
        ship["fuel"] = getattr(deck, "current_fuel_main", None)                         # tonnes in the main tank
        ship["fuel_capacity"] = getattr(deck, "fuel_capacity_main", None)
        # The hold of whatever you're in now (ship, SRV or fighter).
        capacity = getattr(deck, "_active_cargo_capacity", None)
        try:
            ship["active_capacity"] = int(capacity() or 0) if callable(capacity) else ship["cargo_capacity"]
        except Exception:
            ship["active_capacity"] = ship["cargo_capacity"]
        return ship

    # -- the app -----------------------------------------------------------------------
    @property
    def closing(self):
        return bool(getattr(self._deck, "_closing", False))

    @property
    def restoring(self):
        """The deck is still putting itself back together at startup (say nothing yet)."""
        return bool(getattr(self._deck, "_startup_restore_active", False))

    @property
    def running(self):
        """The app is up (and not closing)."""
        return bool(getattr(self._deck, "is_running", True)) and not self.closing

    @property
    def catching_up(self):
        """Reading history (the startup catch-up or an import), not live play."""
        return bool(getattr(self._deck, "batch_mode", False) or getattr(self.features, "replaying", False))

    def publish(self, now=True):
        """Send the deck fresh data: now, or with the next regular update."""
        publish = getattr(self._deck, "_schedule_html_dashboard_publish", None)
        if callable(publish):
            publish(immediate=bool(now))

    def viewing(self, page):
        """That page is open on the deck, or popped out into a window of its own."""
        showing = getattr(self._deck, "_html_page_open", None)
        return bool(showing(page)) if callable(showing) else getattr(self._deck, "_html_dashboard_active_page", "") == page

    def log(self, text):
        """A line in the app's log."""
        log = getattr(self._deck, "log", None)
        if callable(log):
            log(text)
        else:
            logging.info("%s", text)

    def copy(self, text, label=""):
        """Copy to the clipboard (a failure, or with a ``label`` a success, is said in the Event Feed)."""
        copy = getattr(self._deck, "_html_copy_text", None)
        if not callable(copy):
            return False
        return bool(copy(str(text or ""), label) if label else copy(str(text or "")))

    def overlay(self, name):
        """An overlay window by its name (e.g. "trade_route_hud"), to hand it fresh data; None when it's off."""
        return getattr(self._deck, name, None) if name.endswith("_hud") or name.startswith("plugin_hud_") else None

    def refresh_overlay_hiding(self):
        """Work out again which overlays hide (maps, menus, a panel that asks the others to step aside)."""
        apply = getattr(self._deck, "_apply_map_overlay_hiding", None)
        if callable(apply):
            apply()

    def database(self):
        """The commander's main database as (connection, lock), or None before it opens.
        For built-in features with tables there; a plugin keeps its own files."""
        conn, lock = getattr(self._deck, "conn", None), getattr(self._deck, "db_lock", None)
        return (conn, lock) if conn is not None and lock is not None else None

    def db_commit(self, reason=""):
        """Ask for the main database's next batched commit (none while catching up)."""
        commit = getattr(self._deck, "_db_maybe_commit", None)
        if callable(commit):
            commit(reason=reason)

    def broadcast(self, topic, data):
        """Tell the Local API's live event stream (and its listeners)."""
        publish = getattr(self._deck, "_api_publish", None)
        if callable(publish):
            try:
                publish(topic, data)
            except Exception:
                logging.debug("API publish skipped", exc_info=True)

    def toast(self, title, text, severity="info", duration=12, about=None):
        """A notification on screen. False when the notifications overlay is off. ``about``: the thing it's about, for its
        hologram, when its title doesn't say (overlays/toast_subjects.py)."""
        toast = getattr(self._deck, "_toast_on_main", None)
        if callable(toast):
            if getattr(self._deck, "toast_hud", None) is None:
                return False
            toast(title, text, severity=severity, duration=duration, about=about)
            return True
        hud = getattr(self._deck, "toast_hud", None)
        if hud is not None and hasattr(hud, "push"):
            hud.push(title, text, severity=severity, duration_s=duration, about=about)
            return True
        return False

    def feed(self, kind, text, severity="INFO", **extra):
        """A line in the Event Feed (``copy_text=`` makes it copyable)."""
        feed = getattr(self._deck, "add_event_feed_entry", None)
        if callable(feed):
            feed(kind, text, severity=severity, **extra)

    def companion_notes(self):
        """Something to tell the companion on watch about a moment (.note(kind, fields)), or None."""
        hud = getattr(self._deck, "heartbeat_hud", None)
        return _Notes(self) if hud is not None and hasattr(hud, "note") else None

    def service(self, name):
        """One of the deck's own services (see _SERVICES), or None."""
        method = getattr(self._deck, _SERVICES.get(name, ""), None)
        return method if callable(method) else None

    def say(self, kind, fields):
        """The companion on watch says a line of this kind (their own words), or None when they can't."""
        heartbeat = getattr(self._deck, "heartbeat_hud", None)
        if heartbeat is None or not hasattr(heartbeat, "note"):
            return None
        try:
            return heartbeat.note(kind, fields)
        except Exception as exc:
            logging.debug("Companion %s skipped: %s", kind, exc)
            return None

    def redraw_overlay(self, name):
        """An overlay the deck feeds itself (e.g. the Galaxy Minimap) has new data to show."""
        update = getattr(self._deck, _REDRAWS.get(name, ""), None)
        if callable(update):
            update()

    def screenshot_converter(self):
        """Settings > Screenshots' converter (it captions the PNGs it writes), or None."""
        return getattr(self._deck, "screenshots", None)

    def open_screenshots_folder(self):
        opener = getattr(self._deck, "open_screenshots_folder", None)
        if callable(opener):
            opener()
            return True
        return False

    def later(self, milliseconds, callback):
        """Run ``callback`` on the UI thread after a while. False when it can't."""
        call_later = getattr(getattr(self._deck, "root", None), "call_later", None)
        if not callable(call_later):
            return False
        try:
            return call_later(int(milliseconds), callback)
        except Exception:
            return False

    def cancel(self, job):
        """Cancel something ``later`` scheduled."""
        cancel = getattr(getattr(self._deck, "root", None), "cancel", None)
        if callable(cancel) and job is not None:
            try:
                cancel(job)
            except Exception:
                pass

    def post(self, callback, key=None):
        """Run ``callback`` on the UI thread soon (from a worker thread)."""
        post = getattr(self._deck, "_ui_post", None)
        if callable(post):
            return post(callback, key=key)
        callback()
        return True

    # -- the crew ----------------------------------------------------------------------
    def companion(self):
        """Who's on watch."""
        from voidcompass.core import companions
        return companions.identity(self.config)

    def companion_mind(self):
        """The mind of whoever's on watch, or None."""
        return getattr(getattr(self._deck, "heartbeat_hud", None), "mind", None)

    def switch_companion(self, identity):
        switch = getattr(self._deck, "_companion_switch", None)
        return bool(callable(switch) and switch(identity))

    def voice_downloading(self):
        """A companion's voice is downloading (one at a time: they share the engine)."""
        download = getattr(self._deck, "_watcher_voice_download", None)
        try:
            return bool(download is not None and download.running())
        except Exception:
            return False

    def voice_busy(self):
        """Somebody of the crew is speaking."""
        speaker = getattr(self._deck, "_watcher_voice", None)
        try:
            return bool(speaker is not None and speaker.busy())
        except Exception:
            return False

    # -- the other features ------------------------------------------------------------
    def feature(self, feature_id):
        """Another feature, for built-ins that work together (e.g. Spansh searches through Trading), or None."""
        return self.features.get(feature_id) if self.features else None

    def ask(self, hook, *args):
        """Whether any feature says yes."""
        return bool(self.features and self.features.any(hook, *args))

    def emit(self, hook, *args):
        if self.features:
            self.features.emit(hook, *args)


class _Notes:
    """What companion_notes hands a feature: the one way to tell the companion a moment."""

    def __init__(self, core):
        self._core = core

    def note(self, kind, fields):
        return self._core.say(kind, fields)
