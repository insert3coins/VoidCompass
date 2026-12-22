"""The Navigation HUD's pages (5.5.17): what the choice of one goes by, and the Dashboard's panels.

overlays/hud_pages has the rules for which page shows; dashboard_hud_moments_mixin.py (6.0.1) gathers what the HUD shows on
it. The blocks built here are the Dashboard's: its panels for what you're doing now (features/bridge).
"""

from __future__ import annotations
from voidcompass.features.registry import EMPTY as NO_FEATURES

import logging
import time

from voidcompass.mining.tonnes import refined
from voidcompass.overlays import hud_moments, hud_pages

# Signals heard here, by name (5.6.1): a Tall HUD's lists, and the Dashboard's fight panel.
CONTACT_ROWS = 60
# Leaving the rocks you last prospected (6.0.3).
LEFT_THE_ROCKS = frozenset(("StartJump", "SupercruiseEntry", "FSDJump", "CarrierJump", "Docked", "Touchdown", "Died", "LoadGame", "Shutdown"))


class DashboardHudPagesMixin:
    features = NO_FEATURES

    # -- what the journal tells only the pages ------------------------------------------
    def _hud_pages_observe(self, event, raw, startup_replay=False):
        """Your target in a fight, and the rock you last prospected."""
        if startup_replay or not isinstance(raw, dict):
            return
        if event == "ShipTargeted":
            before = getattr(self, "_hud_target", None)
            self._hud_target = hud_pages.read_target(raw, before)
            # The combat scene flies your target's own hull (5.6.9).
            if self._hud_target != before and callable(getattr(self, "update_hud", None)):
                self.update_hud()
        elif event in {"FSDJump", "SupercruiseEntry", "Docked", "Died", "LoadGame"}:
            self._hud_target = None
        elif event == "ProspectedAsteroid":
            self._hud_prospect = {"raw": raw, "at": time.monotonic(), "refined": {}}
        prospect = getattr(self, "_hud_prospect", None)
        # 6.0.3: gone from the rocks, you're not prospecting, however recently you did. The rock is kept for what shows it.
        if prospect and event in LEFT_THE_ROCKS:
            prospect["left"] = True
        for row in refined(raw) if prospect else ():
            if not row["srv"]:
                prospect["refined"][row["name"]] = max(0, prospect["refined"].get(row["name"], 0) + row["t"])
                if not prospect.get("left"):     # ore still in the refinery lands in the hold after you dock
                    prospect["at"] = time.monotonic()

    # -- the takeover ---------------------------------------------------------------------
    def _hud_pages_covered(self):
        """The overlays the HUD shows instead, at its tallest."""
        config = getattr(self, "config", None) or {}
        if not config.get("overlay_enabled", True):
            return set()
        return hud_pages.covered_overlays(config)

    # -- the facts the page choice needs -------------------------------------------------
    def _hud_pages_facts(self):
        docked = bool(getattr(self, "current_docked", False))
        surface = bool(getattr(self, "on_planet", False)) and bool(
            getattr(self, "current_in_srv", False) or getattr(self, "current_on_foot", False)
            or getattr(self, "current_landed", False))
        prospect = getattr(self, "_hud_prospect", None)
        hold = float((getattr(self, "config", None) or {}).get("prospector_hud_timeout_s") or hud_pages.PROSPECT_HOLD_S)
        # Rigs out on this planet count from the ship or on foot too.
        place = self.features.of("mining")._rig_place() if getattr(self, "on_planet", False) else None
        rigs_here = bool(place and self.features.of("mining").rig_store().rigs(place[0], place[1]))
        phase = str(getattr(self, "_navigation_jump_phase", "") or "")
        colony = False
        feature = self.features.get("colonisation")
        if docked and feature is not None and feature.colony is not None:
            try:
                colony = bool(feature.overlay_wanted(feature.overlay_model()))
            except Exception:
                colony = False
        carrier = getattr(getattr(self, "carrier_tracker", None), "carrier_data", None) or {}
        own_carrier = bool(docked and carrier.get("carrier_id") is not None
                           and str(getattr(self, "current_station_market_id", "")) == str(carrier.get("carrier_id")))
        route = getattr(self.features.get("trading"), "route", None)
        try:
            waypoint = bool(getattr(self, "on_planet", False) and self._ground_target_configured()
                            and self._ground_target_matches_current_body())
        except Exception:
            waypoint = False
        return {
            "docked": docked, "on_planet": surface, "waypoint": waypoint, "in_rhino": self.features.of("mining")._rig_in_rhino(), "rigs_here": rigs_here,
            "at_colony": colony, "on_own_carrier": own_carrier,
            "prospecting": bool(prospect and not prospect.get("left") and time.monotonic() - prospect["at"] < hold),
            "target": bool(getattr(self, "_hud_target", None)),
            "trading": bool(route),
            "has_jump": phase in {"charging", "hyperspace"},
            "system": str(getattr(self, "current_sys", "") or ""),
            "expedition": self._hud_expedition_active(),
            "has_carrier": bool(carrier.get("name") or carrier.get("callsign")),
        }

    def _hud_pages_available(self, facts):
        """Pages with something to show now, for the page hotkey's round."""
        config = getattr(self, "config", None) or {}
        available = ["nav", "survey"]
        if facts["has_jump"]:
            available.append("jump")
        if facts["on_planet"] or getattr(self, "on_planet", False):
            available.append("planet")
        if facts["in_rhino"] or facts["rigs_here"]:
            available.append("rhino")
        if facts["prospecting"] or (getattr(self, "current_cargo_inventory", None) and not facts["docked"]):
            available.append("mining")
        session = (((getattr(getattr(self, "specialist_engine", None), "state", None) or {}).get("combat") or {})
                   .get("session") or {})
        if facts["target"] or session.get("active"):
            available.append("combat")
        if facts["docked"]:
            available.append("station")
        if facts["at_colony"] or self._hud_building():
            available.append("colony")
        if facts["has_carrier"]:
            available.append("carrier")
        if facts["trading"]:
            available.append("trade")
        if facts.get("expedition"):
            available.append("expedition")
        if config.get("hud_page_powerplay", True):
            available.append("powerplay")
        return [page for page in hud_pages.PAGES if page in set(available)]

    def _hud_building(self):
        """Whether there's a construction site of yours to show, wherever you are (6.0.1: you load up for it elsewhere)."""
        feature = self.features.get("colonisation")
        try:
            return bool(feature is not None and feature.colony is not None and feature.colony.visible_projects())
        except Exception:
            return False

    # -- building a page ----------------------------------------------------------------------
    def _hud_page_build(self, page):
        builder = getattr(self, f"_hud_page_{page}", None)
        if not callable(builder):
            return None
        try:
            return builder()
        except Exception:
            logging.debug("HUD page %s skipped", page, exc_info=True)
            return None

    def _hud_expedition_active(self):
        manager = getattr(self, "expedition_manager", None)
        try:
            return bool(manager is not None and (manager.active() or {}).get("status") == "active")
        except Exception:
            return False

    def _hud_survey_left(self):
        """Whether the survey still belongs on screen: there are bodies left to find, or worlds left to do. Once there's
        nothing, what you found stays up for a while, from when it's first shown."""
        survey = self._hud_system()["survey"]
        kept, system = self.__dict__.setdefault("_hud_done_since", {}), survey["system"]
        if survey["gave"] is None:
            kept.pop(system, None)
            return True
        now = time.monotonic()
        return now - kept.setdefault(system, now) < hud_moments.DONE_SHOWN_S

    def _hud_survey_model(self, focus=True, explore=None):
        """The survey's model: the body you're at, else the system; ``focus`` off, always the system (6.0.1: the Local API's
        and Pocket Deck's list of bodies turned into species as you came down to one). ``explore``: Explore & Survey's table,
        for what it knows besides and for the worlds only others have scanned."""
        from voidcompass.exploration.survey_model import build_survey_model
        minimum = self._survey_min_value() if hasattr(self, "_survey_min_value") else 50000
        return build_survey_model(
            getattr(self, "current_sys", ""), getattr(self, "scan_items", None) or [],
            getattr(self, "current_body_id", None) if focus else None, getattr(self, "current_body_name", None) if focus else None,
            self._sampling_snapshot() if focus else None, getattr(self, "scanned", 0), getattr(self, "total", 0), minimum, None,
            bool(getattr(self, "scan_total_confirmed", False)), body_signals=getattr(self, "body_signals", None),
            belt_clusters=list(getattr(self, "belt_clusters", None) or ()), dss_stats=self._dss_efficiency_snapshot(), explore=explore)

    def _hud_contacts(self):
        ledger = getattr(self, "contact_ledger", None)
        return ledger.model(max_rows=CONTACT_ROWS) if ledger is not None else None

    def _hud_hold_contents(self, *holds):
        """((title, cargo model), ...) for the pages' hold lists, or nothing
        with the Cargo switch off (Overlay Studio › Navigation HUD)."""
        from voidcompass.overlays.cargo_hud import build_cargo_model
        if not (getattr(self, "config", None) or {}).get("hud_hold_lists", True):
            return ()
        return tuple((title, build_cargo_model(inventory)) for title, inventory in holds if inventory)

    def _hud_rhino_hints(self, model):
        """Each body row's Rhino hint, from the scans."""
        from voidcompass.mining.rhino_intelligence import rhino_hint
        scans = {}
        for item in getattr(self, "scan_items", None) or ():
            for name in (item.get("full_name"), item.get("name")):
                if name:
                    scans[str(name).casefold()] = item
        for row in (model or {}).get("rows") or ():
            item = scans.get(str(row.get("name") or row.get("display_name") or "").casefold()) or {}
            if item.get("landable"):
                row["rhino"] = rhino_hint({"class": item.get("planet_class") or item.get("class"),
                                           "volcanism": item.get("volcanism"), "landable": True})
        return model

    def _hud_order(self, page):
        """5.7.7: the crew order that belongs on this page, or None. 6.0.3: none while the Crew Orders overlay is up: it has them."""
        up = getattr(self, "_overlays_up", None)
        if callable(up) and "crew-orders" in up():
            return None
        pick = getattr(self.features.get("orders"), "_orders_page_line", None)
        try:
            return pick(page) if callable(pick) else None
        except Exception:
            return None

    def _hud_page_mining(self):
        from voidcompass.overlays.cargo_hud import build_cargo_model
        from voidcompass.overlays.prospector_hud import build_prospector_model
        prospect = getattr(self, "_hud_prospect", None)
        model = build_prospector_model(prospect["raw"], prospect["refined"]) if prospect else None
        inventory, capacity, vessel, owner = self._cargo_hold_snapshot()
        return hud_pages.mining_page(model, build_cargo_model(inventory, capacity, vessel, owner),
                                     self._hud_hold_contents(("IN THE HOLD", inventory)))

    def _hud_page_combat(self):
        engine = getattr(self, "specialist_engine", None)
        session = None
        if engine is not None and hasattr(engine, "combat_snapshot"):
            session = (engine.combat_snapshot() or {}).get("session")
        return hud_pages.combat_page(getattr(self, "_hud_target", None), session, self._hud_contacts())

    def _hud_page_station(self):
        from voidcompass.overlays.station_info_hud import build_station_model
        from voidcompass.trading import route as trade_route
        if not getattr(self, "current_docked", False):
            return None
        route = getattr(self.features.get("trading"), "route", None)
        inventory = self._cargo_hold_snapshot()[0]
        return hud_pages.station_page(build_station_model(self), trade_route.next_step(route) if route else None,
                                      self._hud_hold_contents(("ABOARD", inventory)))

    def _hud_page_colony(self):
        feature = self.features.get("colonisation")
        if feature is None or feature.colony is None:
            return None
        return hud_pages.colony_page(feature.overlay_model())

    def _hud_page_carrier(self):
        from voidcompass.overlays.carrier_hud import build_carrier_hud_model
        carrier = getattr(getattr(self, "carrier_tracker", None), "carrier_data", None) or {}
        return hud_pages.carrier_page(build_carrier_hud_model(carrier) if carrier else None)

    def _hud_page_trade(self):
        from voidcompass.overlays.cargo_hud import build_cargo_model
        from voidcompass.trading import route as trade_route
        route = getattr(self.features.get("trading"), "route", None)
        if not route:
            return None
        inventory, capacity, vessel, owner = self._cargo_hold_snapshot()
        return hud_pages.trade_page(trade_route.next_step(route), build_cargo_model(inventory, capacity, vessel, owner),
                                    self._hud_hold_contents(("IN THE HOLD", inventory)))

    def _hud_page_powerplay(self):
        from voidcompass.overlays.powerplay_hud import build_powerplay_overlay_model
        powerplay = self.features.get("powerplay")
        if powerplay is None:
            return None
        return hud_pages.powerplay_page(build_powerplay_overlay_model(powerplay.workspace()))
