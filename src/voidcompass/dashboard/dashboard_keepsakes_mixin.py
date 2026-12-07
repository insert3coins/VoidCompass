"""The Galaxy Minimap (5.5.3.7): feeding it from the app; and the game's
screenshot folder, found where Elite really saves.

The minimap follows the travel history (every arrival), where the ship is
and where a plotted route ends, with the sealed time capsules' marks from the
Keepsakes feature (Postcards, Screenshots and Time Capsules live in
features/keepsakes since 5.8.7).
"""
from __future__ import annotations

import logging

from voidcompass.core.platform_support import repaired_screenshot_path
from voidcompass.features.registry import EMPTY as NO_FEATURES


class DashboardKeepsakesMixin:
    features = NO_FEATURES

    # -- The screenshot folder (5.5.3.7) -------------------------------------
    def _repair_screenshot_path(self):
        """Point at the folder Elite really saves to. With OneDrive (or other
        folder backup) Windows keeps Pictures in OneDrive, but Void Compass
        used to assume the user folder's Pictures and saved that guess, so it
        watched an empty or missing folder. A folder chosen in Settings that
        exists is left alone."""
        configured = str(self.config.get("screenshots_path") or "")
        found = repaired_screenshot_path(configured, self.config.get("journal_path"))
        if found and found != configured:
            self.config["screenshots_path"] = found
            if configured:
                logging.info("Screenshot folder moved from %s to %s", configured, found)
                log = getattr(self, "log", None)
                if callable(log):
                    log(f"📸 Screenshot folder found at {found}")
            persist = getattr(self, "_persist_config", None)
            if callable(persist):
                try:
                    persist()
                except Exception:
                    pass
            return True
        return False

    # -- Galaxy Minimap ------------------------------------------------------
    def _galaxy_minimap_position(self):
        """The ship's [x, y, z], when the journal has given one for the
        system it is in (0, 0, 0 is only believed in Sol)."""
        coords = getattr(self, "current_coords", None)
        system = str(getattr(self, "current_sys", "") or "")
        try:
            position = [float(value) for value in coords]
        except (TypeError, ValueError):
            return None
        if len(position) != 3 or not system or system == "---":
            return None
        if not any(position) and system.casefold() != "sol":
            return None
        return position

    def _update_galaxy_minimap(self):
        """This session's trail (from the travel history), where the ship is,
        and the plotted route (NavRoute.json), for the minimap."""
        hud = getattr(self, "galaxy_minimap_hud", None)
        if hud is None:
            return False
        history = getattr(self, "travel_history", None)
        session, rows, revision = [], [], None
        if history is not None:
            session = history.session_rows()
            with history.lock:
                rows, revision = list(history.rows), history.revision
        position = self._galaxy_minimap_position()
        system = getattr(self, "current_sys", "") or ""
        try:
            from voidcompass.exploration.map_styles import ship_on_map
            return hud.update(session, rows, revision, position, system,
                              list(getattr(self, "nav_route_entries", None) or []),
                              self._galaxy_minimap_trip(position, system),
                              self._galaxy_minimap_capsules(),
                              self.features.of("orders")._orders_map_targets() if callable(getattr(self.features.get("orders"), "_orders_map_targets", None)) else None,
                              ship_on_map(self))
        except Exception as exc:
            logging.debug("Galaxy minimap update skipped: %s", exc)
            return False

    def _maps_follow_ship(self):
        """A ship boarded, bought, swapped into or renamed (5.8.8): the Paper style stands it on both maps."""
        self._update_galaxy_minimap_safely()
        refresh = getattr(self, "_refresh_exploration_window", None)
        if callable(refresh) and getattr(self, "atlas", None) is not None:
            refresh()

    def _galaxy_minimap_trip(self, position, system):
        """The whole trip from Spansh (5.5.3.7): the waypoint route, which a
        plotted route becomes (5.7.8)."""
        from voidcompass.overlays.galaxy_minimap_hud import spansh_trip
        manager = getattr(self, "waypoint_manager", None)
        waypoints = list(getattr(manager, "waypoints", None) or [])
        route = getattr(self, "_route", lambda: None)()
        plot = None
        if route and not route.get("done_at"):
            plot = {"waypoints": [{"system": row["system"], "coords": row.get("coords"), "neutron": bool(row.get("neutron")),
                                   "jumps": row.get("jumps")} for row in route.get("rows") or () if row.get("system")]}
            if not route.get("waypoint_note"):
                waypoints = []   # a route plotted before 5.7.8 followed on its own
        try:
            return spansh_trip(waypoints, plot, position, system)
        except Exception as exc:
            logging.debug("Galaxy minimap trip skipped: %s", exc)
            return None

    def _galaxy_minimap_capsules(self):
        """Where your sealed time capsules wait (the Keepsakes feature's)."""
        marks = getattr(self.features.get("keepsakes"), "_capsule_marks", None)
        try:
            return marks() if callable(marks) else []
        except Exception as exc:
            logging.debug("Galaxy minimap capsules skipped: %s", exc)
            return []

    def _update_galaxy_minimap_safely(self):
        """After a route change from the deck (a neutron plot, waypoint
        edits): the minimap's trip again."""
        try:
            self._update_galaxy_minimap()
        except Exception as exc:
            logging.debug("Galaxy minimap refresh skipped: %s", exc)

    def _galaxy_minimap_next_view(self):
        """The minimap's view hotkey: Your route, Around you, Whole galaxy,
        round again (5.5.3.7). Kept like Overlay Studio's View setting."""
        from voidcompass.overlays.galaxy_minimap_hud import minimap_options, next_view
        view = next_view(minimap_options(self.config)["view"])
        self.config["galaxy_minimap_view"] = view
        persist = getattr(self, "_persist_config", None)
        if callable(persist):
            persist()
        hud = getattr(self, "galaxy_minimap_hud", None)
        if hud is not None:
            hud.apply_settings()
        publish = getattr(self, "_schedule_html_dashboard_publish", None)
        if callable(publish):
            publish(immediate=True)
        feed = getattr(self, "add_event_feed_entry", None)
        if callable(feed):
            names = {"route": "Your route", "local": "Around you", "galaxy": "Whole galaxy"}
            feed("SYSTEM", f"Galaxy Minimap: {names[view]}", severity="INFO")
        return view

    # -- The deck's page server ----------------------------------------------
    def _attach_postcard_album(self, runtime):
        """The deck's page server serves the Keepsakes feature's albums (made when first asked)."""
        server = getattr(runtime, "server", None)
        keepsakes = self.features.get("keepsakes")
        if server is not None:
            from voidcompass.dashboard.html_dashboard_server import Later
            plugins = self.features.get("plugins")
            if plugins is not None and hasattr(plugins, "install_zip"):
                server.plugin_installer = plugins.install_zip
            if keepsakes is not None:
                server.postcards = Later(keepsakes.postcard_album)
                server.screenshots = Later(keepsakes.screenshot_album)
                server.postcard_saver = keepsakes._postcard_design_save
            # The book, the recorder and system tunes (5.5.10).
            data = getattr(self, "_html_data", None)
            if callable(data):
                server.data_provider = data
