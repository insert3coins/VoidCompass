"""Pocket Deck on the deck's side (5.9.1): the server's settings, and each of its views put together on the app's
thread from what the Dashboard already shows (services/pocket_deck.py serves them to paired devices)."""
from __future__ import annotations

import logging

from voidcompass.core.paths import resource_path
from voidcompass.exploration.galactic_regions import find_region
from voidcompass.core.version import APP_VERSION
from voidcompass.services.pocket_deck import DEFAULT_PORT, PocketDeck

LIVE_KEYS = ("identity", "speech", "hearing", "vitals", "jumping", "working", "beats")


def fuel_warning(tiles, docked=False):
    """The route card's word on the tank (as app.js says it): only when it won't reach the next star to scoop."""
    ahead = (tiles or {}).get("route") or None
    fuel = (tiles or {}).get("fuel") or {}
    tank = (fuel.get("own") or {}).get("jumps", fuel.get("jumps"))
    if not ahead or tank is None or docked:
        return ""
    try:
        tank = float(tank)
    except (TypeError, ValueError):
        return ""
    jumps = int(ahead.get("jumps") or 0)
    to_scoop = ahead.get("to_scoop")
    if to_scoop is None:
        return f"NO STAR TO SCOOP AHEAD · FUEL FOR ≈{tank:,.0f} OF {jumps:,} JUMPS" if tank < jumps else ""
    return f"NEXT STAR TO SCOOP IS {int(to_scoop):,} JUMPS AWAY · FUEL FOR ≈{tank:,.0f}" if tank < int(to_scoop) else ""


class DashboardPocketMixin:
    # -- the server --------------------------------------------------------------------
    def _pocket_server(self):
        pocket = getattr(self, "_pocket", None)
        if pocket is None:
            pocket = self._pocket = PocketDeck(self._api_server(), lambda: self.config, self._persist_config,
                                               resource_path("web"), version=APP_VERSION, changed=self._pocket_changed)
        return pocket

    def _pocket_changed(self):
        # A device paired or forgotten (the server's thread): Settings is published again on the app's.
        self._ui_post(self._schedule_html_dashboard_publish, immediate=True, key="pocket-changed")

    def _pocket_sync(self):
        config = self.config
        try:
            self._pocket_server().configure(enabled=bool(config.get("pocket_enabled")),
                                            port=config.get("pocket_port", DEFAULT_PORT))
        except Exception:
            logging.exception("Pocket Deck settings could not be applied")

    def _pocket_close(self):
        pocket = getattr(self, "_pocket", None)
        if pocket is not None:
            pocket.stop()

    def _pocket_state(self):
        pocket = getattr(self, "_pocket", None)
        return pocket.state() if pocket is not None else {"running": False, "urls": [], "devices": [], "pairing": None,
                                                          "error": "", "port": self.config.get("pocket_port", DEFAULT_PORT)}

    # -- its views (each on the app's thread) -------------------------------------------
    def _pocket_now(self):
        """The ship, where you are, your companion and their latest word, the system and the route."""
        flight = {}
        try:
            ship = getattr(self, "cmdr_ship", None) or {}
            fuel_main, capacity = getattr(self, "current_fuel_main", None), getattr(self, "fuel_capacity_main", None)
            percent = round(float(fuel_main) * 100 / float(capacity)) if fuel_main is not None and capacity else None
            flight = {"system": str(getattr(self, "current_sys", "") or ""), "state": str(getattr(self, "hud_flight_state", "") or ""),
                      "station": str(getattr(self, "current_station_name", "") or "") if getattr(self, "current_docked", False) else "",
                      "body": str(getattr(self, "current_body_name", "") or ""),
                      "docked": bool(getattr(self, "current_docked", False)), "landed": bool(getattr(self, "current_landed", False)),
                      "on_foot": bool(getattr(self, "current_on_foot", False)),
                      "ship": str(ship.get("ship_name") or ship.get("user_ship_name") or ""),
                      "ship_type": str(ship.get("ship_localised") or ship.get("ship") or ""),
                      "hull": self._html_hull_percent(ship.get("hull_health")), "fuel_percent": percent,
                      "cargo_t": int(getattr(self, "current_cargo_tons", 0) or 0),
                      "legal": str(getattr(self, "current_legal_state", "") or ""), **self._html_ship_live()}
            flight["region"] = self._pocket_region()
        except Exception:
            logging.debug("Pocket Deck: flight skipped", exc_info=True)
        tiles = {}
        try:
            tiles = self._status_tiles() if hasattr(self, "_status_tiles") else {}
        except Exception:
            tiles = {}
        route = {}
        try:
            route = self._html_dashboard_route()
        except Exception:
            logging.debug("Pocket Deck: route skipped", exc_info=True)
        companion = self._html_companion_face()
        state = getattr(self, "companion_state", None) or {}
        horizon = route.get("horizon") if isinstance(route.get("horizon"), dict) else {}
        theme = dict(self._html_dashboard_theme() or {})
        # The Navigation HUD's look (5.9.1): its scanlines follow the HUD's own setting.
        theme["crt"] = self.config.get("hud_crt_enabled", True) is not False
        return {
            "commander": str(getattr(self, "cmdr_name", "") or ""),
            "theme": theme,
            "companion": {key: companion.get(key) for key in ("identity", "name", "voice", "sounds", "accent", "motion",
                                                              "focus", "liveliness")},
            "line": self._html_watcher_thought(),
            "flight": flight,
            "status": self._html_system_status(), "facts": self._html_system_facts(), "sites": self._html_system_sites(),
            "route": {"next": route.get("next"), "final": route.get("final"), "remaining": route.get("remaining"),
                      "distance": route.get("distance_text"), "percent": route.get("percent"),
                      "fuel_warning": fuel_warning(tiles, bool(flight.get("docked"))),
                      # The next few jumps with their stars, as the Navigation HUD's route line has them.
                      "hops": [{key: row.get(key) for key in ("system", "star_class", "scoopable", "hazard", "distance_ly")}
                               for row in (horizon.get("jumps") or [])[:5] if isinstance(row, dict)],
                      "more": int(horizon.get("more") or 0)},
            "fuel": tiles.get("fuel") or {},
            "unsold": {"carto": int(state.get("unsold_exploration_cr") or 0),
                       "bio": int(state.get("unsold_bio_cr") or 0), "samples": len(state.get("unsold_bio_samples") or [])},
        }

    def _pocket_region(self):
        """The galactic region you're in, by name (the Navigation HUD's REGION line)."""
        try:
            position = tuple(float(value) for value in getattr(self, "current_coords", None) or ())[:3]
            region = find_region(*position) if len(position) == 3 else None
        except (TypeError, ValueError):
            region = None
        return {"id": region[0], "name": region[1]} if region else {}

    def _pocket_live(self, since=0, model=False):
        """Your companion as they are this moment (speaking, listening, the ship's vitals) and the journal's beats since
        ``since``, for the device's own sounds; with ``model``, what their face is given on the deck's header too (the
        overlay's events, the thought with its words and mood, the story, standing, memory and the music), so it moves
        and speaks as the overlay's and the header's do."""
        live = self._watcher_live_levels({"beats_since": since, **({"model": "1"} if model else {})})
        # With the model: the music too, so the Watcher's eye follows it on the device as on the overlay and the header.
        answer = {key: live.get(key) for key in LIVE_KEYS + (("model", "playing", "bands") if model else ()) if key in live}
        # The jump, timed as the game counts it (jump_clock.py), for the plate's countdown.
        view = getattr(self, "_jump_clock_view", None)
        answer["jump_clock"] = view() if callable(view) else None
        return answer

    # Asked several times a second while the face is shown: answered on the server's thread, as the deck's own is.
    _pocket_live.off_main = True

    def _pocket_explore(self):
        """The system you're in, body by body in the survey order, and what you're carrying."""
        survey = self.api_exploration_survey()
        explored = self.api_exploration()
        return {"survey": survey, "unsold": explored.get("unsold") or {}, "records": explored.get("records") or {}}

    def _pocket_bio(self):
        """The organic you're sampling: its species, how many samples, and how far you are from each one taken, against
        the distance its genus needs between samples."""
        engine = getattr(self, "specialist_engine", None)
        snapshot = engine.exobiology_snapshot() if engine is not None else {}
        sampling = snapshot.get("sampling") or None
        current = snapshot.get("current_map") or {}
        samples = []
        if sampling:
            group = sampling.get("sample_group")
            for pin in current.get("pins") or ():
                meta = pin.get("metadata") or {}
                if pin.get("kind") == "organic_sample" and meta.get("sample_group") == group:
                    samples.append({"progress": meta.get("progress"), "distance_m": pin.get("distance_m"),
                                    "bearing": pin.get("bearing_deg"), "relative": pin.get("relative_bearing_deg")})
        distances = [row["distance_m"] for row in samples if isinstance(row.get("distance_m"), (int, float))]
        nearest = min(distances) if distances else None
        colony = (sampling or {}).get("colony_m")
        done = sorted((row for row in (current.get("completed") or {}).values() if isinstance(row, dict)),
                      key=lambda row: -(row.get("last_completed_ts") or 0))
        return {
            "body": current.get("body") or (sampling or {}).get("body") or "",
            "sampling": {key: sampling.get(key) for key in ("genus", "species", "variant", "progress", "colony_m")} if sampling else None,
            "samples": samples, "nearest_m": round(nearest) if nearest is not None else None,
            "clear": bool(nearest is not None and colony and nearest >= colony),
            "completed": [{key: row.get(key) for key in ("genus", "species", "variant", "count")} for row in done[:20]],
        }

    def _pocket_rhino(self):
        """Rhino mining: your rigs (where, how full, ready) and the deposits round you."""
        mining = self.features.of("mining")
        rigs = mining.api_rigs() if hasattr(mining, "api_rigs") else {}
        rhino = mining.api_rhino() if hasattr(mining, "api_rhino") else {}
        rows = [{key: row.get(key) for key in ("slot", "distance_m", "bearing", "relative", "tonnes", "ready", "here", "commodity",
                                               "fill_s", "ready_s")} for row in (rigs or {}).get("rigs") or ()]
        return {"on_surface": bool((rigs or {}).get("on_surface")), "in_rhino": bool((rigs or {}).get("in_rhino")),
                "body": (rigs or {}).get("body"), "rigs": rows, "order": (rigs or {}).get("collect_order") or [],
                "deposits": (rhino or {}).get("deposits") or [], "rig_spot": (rhino or {}).get("rig_spot"),
                "site": (rhino or {}).get("site"), "value": (rhino or {}).get("value")}

    def _pocket_talk_log(self):
        mind = self._watcher_mind()
        return {"talk": self._html_watcher_talk(mind).get("talk") or []}

    def _pocket_talk(self, text):
        return bool(self._handle_html_workspace_command({"page": "watcher", "operation": "talk", "text": str(text)[:300]}))

