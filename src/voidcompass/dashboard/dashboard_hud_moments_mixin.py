"""The Navigation HUD's moments (6.0.1): which one is showing, and its facts.

The HUD asks as it gets a new state, and twice a second besides (you move, rigs fill). Only the moment that's showing is
gathered, from the builders Pocket Deck's screens and the separate overlays use, so every page says the same. Facts only:
overlays/hud_moments.py has the choice and the sums, web/navigation_hud/says.js the words. A reading Elite hasn't given is
None, never a guess.
"""
from __future__ import annotations

import logging
import time

from voidcompass.core import companion_features
from voidcompass.core.ship_names import ship_name
from voidcompass.exploration import stations, survey_model
from voidcompass.outrider import pads
from voidcompass.overlays import galaxy_minimap_hud, hud_moments, hud_pages, hud_survey
from voidcompass.overlays.hud_pages import pages_options

TICK_MS = 500
LIST_ROWS = 16               # the signals a Tall HUD lists; the rest go over whole, and the page counts what doesn't fit
CARRIER_COOL_S = 290         # her drive's rest after a jump, as the Carrier overlay counts it
POWER_SYSTEMS = 60           # on the Powerplay map
TREK_S, WORLD_S = 1.0, 3.0   # how long the slower facts are kept: an expedition's, a world's materials
TRAIL_S, TRAIL_POINTS = 2.0, 400   # this session's jumps, for the galaxy the HUD draws with Elite's galaxy map open


def _text(value):
    return str(value or "").strip()


def _sentence(words):
    return words[:1].upper() + words[1:]


def _short(name, system):
    """A body without its system's name: "A 3" of "Synuefe EU-Q c21-10 A 3"."""
    name, system = _text(name), _text(system)
    return name[len(system) + 1:].strip() if system and name.casefold().startswith(system.casefold() + " ") else name


class DashboardHudMomentsMixin:
    # -- which moment --------------------------------------------------------------------------------
    def _hud_moment(self, state):
        """Everything the HUD shows now beyond its own state (TacticalHUD.update asks, with the state it has just built)."""
        config = getattr(self, "config", None) or {}
        options = pages_options(config)
        enabled = options["enabled"]
        facts = self._hud_moment_choice(options)
        auto = hud_pages.pick_page(state, facts, enabled)
        # Nothing needs the screen: keep what you were doing (5.5.18).
        memory = self.__dict__.setdefault("_hud_pages_memory", {})
        now = time.monotonic()
        hud_pages.remember_page(memory, auto, state, facts, now)
        auto = hud_pages.hold_page(auto, memory, facts, now, enabled, self._hud_survey_left)
        manual = options["mode"] == "manual"
        page = hud_pages.held_page(config) if manual else auto
        page = page if page in enabled else "nav"
        available = set(self._hud_pages_available(facts))
        moment = hud_moments.moment_of(page, state, facts, held=manual)
        if manual and page not in available:
            moment = "waiting"
        size = hud_moments.hud_size(config)
        answer = {
            "key": moment, "page": page, "auto": auto, "mode": options["mode"], "size": size,
            "glass": 1.0 if config.get("overlay_classic_windows") else hud_moments.hud_glass(config) / 100.0,
            "list_scale": hud_pages.page_text_percent(config) / 100.0,
            "pages": [{"id": item, "there": item in available} for item in enabled],
            "ship": self._hud_moment_ship(), "about": self._hud_moment_about(),
            "alerts": self._hud_moment_alerts(page), "facts": self._hud_moment_facts(moment, size),
            # The survey's list is in a window of its own, so it's left out here; and the overlays up beside it now, whose facts are.
            "apart": hud_pages.survey_apart(config), "beside": self._overlays_up(),
        }
        # Nothing plotted and nothing going on: one row, if you'd rather have the view back.
        quiet = moment == "quiet" and not answer["alerts"]
        since = self.__dict__.setdefault("_hud_quiet_since", now) if quiet else None
        if not quiet:
            self.__dict__.pop("_hud_quiet_since", None)
        answer["folded"] = bool(quiet and config.get("hud_fold") and size != "slim" and now - since > hud_moments.FOLD_AFTER_S)
        return answer

    def _hud_moment_choice(self, options):
        """What the choice goes by: hud_pages' facts, and what makes one page two moments."""
        facts = dict(self._hud_pages_facts())
        way = self._hud_way()
        now = time.monotonic()
        # A route that ends somewhere new has just been plotted: it's laid out for a moment, and again on the page key.
        end, seen = (way or {}).get("final", ""), getattr(self, "_hud_route_end", None)
        if seen is not None and end and end != seen:
            self._hud_route_until = now + hud_moments.ROUTE_SHOWN_S
        if end or seen is not None or not getattr(self, "_startup_restore_active", False):
            self._hud_route_end = end
        facts.update(
            route=bool(way), following=bool(way and way["kind"] == "game"), plotted=now < float(getattr(self, "_hud_route_until", 0.0) or 0.0),
            scooping=bool(getattr(self, "current_scooping_fuel", False)),
            on_foot=bool(getattr(self, "current_on_foot", False)), landed=bool(getattr(self, "current_landed", False)),
            sampling=bool(getattr(self, "bio_sampling", None)), jumping=bool(facts.get("has_jump") and "jump" in options["enabled"]),
        )
        facts["after_life"] = self._hud_after_life(facts)
        return facts

    def _hud_after_life(self, facts):
        """You're in a craft, low over a world whose life you're still after (hud_pages.after_life)."""
        here = getattr(self, "current_body_id", None)
        if here is None or not getattr(self, "on_planet", False) or getattr(self, "current_glide_mode", False) or getattr(self, "current_fsd_charging", False):
            return False
        world = (getattr(self, "current_sys", ""), here)
        if getattr(self, "current_on_foot", False):
            if not facts.get("docked"):
                self._hud_out_on = world
            return False
        sampling = bool(getattr(self, "bio_sampling", None))
        # With nothing it could be, there's nothing to say of what to look for.
        left = not sampling and any(body["body_id"] == here and hud_survey.life_left(body) and any(not one["done"] for one in body["life"])
                                    for body in self._hud_system()["survey"]["bodies"])
        return (sampling or left) and hud_pages.after_life(self._pocket_vehicle(), facts, sampling, left, getattr(self, "_hud_out_on", None) == world,
                                                           getattr(self, "current_altitude_m", None))

    # -- what every moment has ------------------------------------------------------------------------
    def _hud_moment_ship(self):
        ship = self._pocket_ship()
        ship["jumps_left"] = self._hud_tank().get("jumps")
        return ship

    def _hud_tank(self):
        """What your own jumps say of the tank: how many jumps it's good for, how long scooping takes to fill it."""
        try:
            return self._hud_kept("tank", .4, self._fuel_from_jumps) if hasattr(self, "_fuel_from_jumps") else {}
        except Exception:
            return {}

    def _hud_moment_about(self):
        """The system you're in: what takes turns under its name."""
        from voidcompass.overlays.jump_info_hud import elite_date
        facts = self._hud_system_facts() if hasattr(self, "_hud_system_facts") else {}
        region = self._navigation_region_context() or {}
        traffic = getattr(self, "system_traffic", None) or {}
        found, _at = elite_date(traffic.get("discovered_at"))
        system = _text(getattr(self, "current_sys", ""))
        return {
            "system": "" if system == "---" else system, "at": list(getattr(self, "current_coords", None) or ()) or None,
            "region": _text(region.get("name")), "crossed": bool(region.get("crossed")),
            "from": facts.get("from"), "standing": facts.get("standing"),
            "arrived": getattr(self, "_navigation_system_arrival_epoch", None),
            "found_by": _text(traffic.get("discovered_by")), "found_at": found, "found_mine": self._hud_mine(traffic.get("discovered_by")),
            # Once EDSM has answered, none at all is a reading too.
            "traffic": {key: int(traffic.get(key) or 0) for key in ("day", "week", "total")} if getattr(self, "_system_traffic_resolved", False) else None,
        }

    def _hud_moment_alerts(self, page):
        """Warnings from outside the HUD's own state, and the crew's order for this page; nothing the page shows itself."""
        gravity = None
        heavy = getattr(self, "_hud_heavy_body", None)
        flying = not any(getattr(self, name, False) for name in ("current_docked", "current_landed", "current_in_srv", "current_on_foot"))
        if heavy and flying and getattr(self, "current_body_id", None) is not None \
                and _text(getattr(self, "current_body_name", "")).casefold() == _text(heavy[0]).casefold():
            gravity = (_short(heavy[0], getattr(self, "current_sys", "")), heavy[1])
        rigs = None
        if getattr(self, "on_planet", False):
            from voidcompass.overlays.rig_tracker import rig_advice, rig_spacing_m, rig_warn_m
            try:
                model = self.features.of("mining")._rig_model()
                rigs = rig_advice(model.get("slots"), rig_spacing_m(self.config), rig_warn_m(self.config)) if model else None
                # Its own page says which to collect; one about to be lost is worth cutting in for there too.
                rigs = {**rigs, "ready": []} if rigs and page == "rhino" else rigs
            except Exception:
                logging.debug("HUD: the rigs' warnings skipped", exc_info=True)
        return hud_moments.alerts(gravity, rigs, self._hud_order(page) if page in ("survey", "planet") else None)

    def _hud_kept(self, name, seconds, build):
        """A slower fact, worked out again only so often, and at once somewhere new."""
        kept = self.__dict__.setdefault("_hud_facts_kept", {})
        place = (getattr(self, "current_sys", ""), getattr(self, "current_body_name", ""), bool(getattr(self, "current_docked", False)))
        row, now = kept.get(name), time.monotonic()
        if row is None or row[1] != place or now - row[0] >= seconds:
            row = kept[name] = (now, place, build())
        return row[2]

    # -- for the deck's pages ------------------------------------------------------------------------------
    def _page_moment(self, **moments):
        """What a page of the deck opens on (6.0.3): these same facts, for dashboard/moment-hero.js to say in the HUD's words
        and draw with its scenes. ``survey`` is the Survey overlay's; each of ``moments`` is {key, facts, own}."""
        star, sampling = (self._pocket_here() or {}).get("star") or {}, getattr(self, "bio_sampling", None)
        survey = {**self._hud_facts_survey(), "ground": self._survey_on_ground(),
                  "sampling": {name: sampling.get(name) for name in ("genus", "species", "progress", "body")} if sampling else None}
        return {"label": _text(getattr(self, "hud_flight_state", "")), "system": _text(getattr(self, "current_sys", "")).replace("---", ""),
                "star": _text(star.get("class")), "survey": survey, **moments}

    def _page_ground(self):
        """The Planetary page's: the waypoint you're being pointed to, or the ground you're on or coming down to; and the life
        you're after down there. None of it in space, where the survey says which world is worth going to."""
        now, life = None, None
        if getattr(self, "on_planet", False):
            foot, kind = bool(getattr(self, "current_on_foot", False)), self._pocket_vehicle()
            down = "foot" if foot or kind == "srv" else "landed" if getattr(self, "current_landed", False) else "world"
            waypoint = self._own_facts_waypoint(None)
            now = {"key": "waypoint", "own": True, "facts": waypoint} if waypoint else {"key": down, "facts": self._hud_moment_facts(down, "tall")}
            if foot or getattr(self, "bio_sampling", None):
                life = {"key": "foot", "facts": now["facts"] if now["key"] == "foot" else self._hud_moment_facts("foot", "tall")}
        return {"now": now, "life": life}

    # -- the facts of the one that's showing ---------------------------------------------------------------
    def _hud_moment_facts(self, moment, size):
        builder = getattr(self, f"_hud_facts_{moment}", None)
        if not callable(builder):
            return {}
        try:
            return builder(size == "tall") or {}
        except Exception:
            logging.warning("Navigation HUD: the %s moment couldn't be read", moment, exc_info=True)
            return {}

    # The way ahead.
    def _hud_way(self):
        """The route from here, whatever laid it, and how far the tank takes you along it. Worked out again only when
        something in it has changed."""
        entries = getattr(self, "nav_route_entries", None) or []
        manager = getattr(self, "waypoint_manager", None)
        waypoints = list(getattr(manager, "waypoints", None) or [])
        current = _text(getattr(self, "current_sys", ""))
        current = "" if current == "---" else current
        cargo = sum(int(row.get("count") or row.get("Count") or 0) for row in getattr(self, "current_cargo_inventory", None) or ()
                    if isinstance(row, dict))
        key = (current, tuple(_text(row.get("StarSystem")) for row in entries if isinstance(row, dict)),
               tuple((_text(row.get("name")), bool(row.get("visited")), _text(row.get("star_class"))) for row in waypoints if isinstance(row, dict)),
               getattr(self, "current_fuel_main", None), cargo, self._hud_drive_key())
        kept = getattr(self, "_hud_way_kept", None)
        if kept is None or kept[0] != key:
            following = _text(manager.get_next_waypoint(current)) if manager is not None and hasattr(manager, "get_next_waypoint") and waypoints else ""
            way = hud_moments.way_ahead(entries, waypoints, current, getattr(self, "current_coords", None), following)
            if way:
                way["tank"] = hud_moments.tank_reach(way, self._hud_drive(), getattr(self, "current_fuel_main", None), cargo)
                way["uses"] = self._hud_jump_uses(way, cargo)
            kept = self._hud_way_kept = (key, way)
        return kept[1]

    def _hud_drive_key(self):
        loadout = (getattr(self, "companion_state", None) or {}).get("loadout") or {}
        ship = _text(loadout.get("ShipID"))
        samples = (getattr(self, "_fuel_samples", None) or {}).get(ship) or ()
        return (ship, loadout.get("MaxJumpRange"), loadout.get("UnladenMass"), len(samples))

    def _hud_drive(self):
        """The drive's own figures, from the ship's Loadout and your jumps in her (outrider/fsd.py)."""
        key = self._hud_drive_key()
        kept = getattr(self, "_hud_drive_kept", None)
        if kept is None or kept[0] != key:
            model = None
            try:
                from voidcompass.outrider import fsd
                loadout = (getattr(self, "companion_state", None) or {}).get("loadout") or {}
                if loadout.get("Modules"):
                    figures = fsd.fleet_figures(loadout)
                    samples = (getattr(self, "_fuel_samples", None) or {}).get(key[0]) or []
                    model = fsd.fuel_model({name: figures.get(name) for name in ("unladen", "max_range", "booster_ly", "fsd", "max_fuel")}, samples)
            except Exception:
                logging.debug("HUD: the drive's figures skipped", exc_info=True)
            kept = self._hud_drive_kept = (key, model)
        return kept[1]

    def _hud_jump_uses(self, way, cargo):
        """About what the next jump takes, or None."""
        from voidcompass.outrider import fsd
        model, fuel, ly = self._hud_drive(), getattr(self, "current_fuel_main", None), way["stops"][1]["ly"]
        if not model or fuel is None or ly is None or way["stops"][1]["jumps"] > 1:
            return None
        uses = fsd.hop_fuel(model, ly, model["unladen"] + float(fuel) + cargo)
        return round(uses, 1) if uses else None

    def _hud_seen(self):
        """How much of this system you've found."""
        known = _text(getattr(self, "navigation_scan_progress_source", "bodies")) != "unknown"
        return {"scanned": int(getattr(self, "scanned", 0) or 0), "total": int(getattr(self, "total", 0) or 0) if known else 0}

    def _hud_facts_cruise(self, tall=False):
        config = getattr(self, "config", None) or {}
        # Tall stands in for the Contact Scope: without the survey's page, whose list has the signals, this one does.
        return {"signals": self._hud_signals() if tall and hud_pages.survey_apart(config) else None, "way": hud_moments.thinned(self._hud_way()), "here": self._pocket_here(), "seen": self._hud_seen(),
                "copied": bool(config.get("auto_copy_waypoint")), "destination": _text(getattr(self, "current_destination", "")),
                "ride": self._hud_ride()}

    _hud_facts_route = _hud_facts_cruise

    def _hud_facts_galaxy(self, tall=False):
        """Elite's galaxy map is open (6.0.1): the way ahead as the route has it, and this session's jumps, for the galaxy the HUD
        draws them on."""
        history = getattr(self, "travel_history", None)
        rows = self._hud_kept("session", TRAIL_S, history.session_rows) if history is not None and hasattr(history, "session_rows") else []
        # The same count as the Galaxy Minimap's.
        return {**self._hud_facts_cruise(tall), "trail": galaxy_minimap_hud.session_trail(rows, TRAIL_POINTS), "session_jumps": max(0, len(rows) - 1)}


    def _hud_ride(self):
        """The taxi or dropship you're in: {ship, to}; None when you aren't in one."""
        if not getattr(self, "current_in_taxi", False):
            return None
        return dict(((getattr(self, "operational_state", None) or {}).get("ground") or {}).get("ride") or {})

    def _hud_facts_arrival(self, tall=False):
        return {**self._hud_facts_cruise(tall), "full_s": self._hud_tank().get("to_full_s")}

    def _hud_facts_quiet(self, tall=False):
        survey = self._hud_system()
        return {"signals": self._hud_signals() if tall else None, "here": self._pocket_here(), "seen": self._hud_seen(), "row": survey["row"], "worth": survey["worth"], "life": survey["life"],
                "destination": _text(getattr(self, "current_destination", "")), "ride": self._hud_ride()}

    def _hud_facts_jump(self, tall=False):
        way = self._hud_way()
        target = _text(getattr(self, "_navigation_jump_target", "")) or _text((getattr(self, "_jump_info_target", None) or {}).get("name"))
        if not target and way:
            target = way["stops"][1]["name"]
        return self._hud_star_ahead(target, way)

    def _hud_star_ahead(self, target, way):
        """A system you're jumping to: its star, and what EDSM and plugins know of it."""
        from voidcompass.exploration.galactic_regions import find_region
        from voidcompass.overlays.jump_info_hud import elite_date
        from voidcompass.plugins import places
        cached = (getattr(self, "_jump_info_intel", None) or {}).get(target.casefold())
        intel = cached[1] if cached else None
        known, heard = None, "" if intel is None else "known" if intel.get("available", True) else "away"
        if intel and intel.get("available", True):
            law, found = intel.get("law") or {}, elite_date(intel.get("discovered_at"))[0]
            known = {"logged": bool(intel.get("known")), "found_by": _text(intel.get("discovered_by")), "found_at": found, "mine": self._hud_mine(intel.get("discovered_by")),
                     "traffic": {key: int((intel.get("traffic") or {}).get(key) or 0) for key in ("day", "week", "total")},
                     "security": _text(law.get("security")), "government": _text(law.get("government")), "faction": _text(law.get("faction")),
                     "allegiance": _text(law.get("allegiance")), "updated": self._hud_updated(intel),
                     # 5.8.9: an anarchy is a criminal system now, whichever word EDSM still has for it.
                     "criminal": any(word in f"{law.get('security')} {law.get('government')}".casefold() for word in ("anarchy", "criminal")),
                     "ports": {key: int(value or 0) for key, value in (intel.get("ports") or {}).items()}}
        stop = next((row for row in (way or {}).get("stops") or () if row["n"] and row["name"].casefold() == target.casefold()), None)
        star = (stop or {}).get("star") or _text((getattr(self, "_jump_info_target", None) or {}).get("star_class")).upper()
        region = find_region(*stop["at"]) if stop and stop.get("at") else None
        from voidcompass.exploration.route_stars import is_scoopable
        return {"way": hud_moments.thinned(way), "to": {"name": target, "star": star, "scoop": is_scoopable(star) if star else None,
                                                        "ly": (stop or {}).get("ly"), "uses": (way or {}).get("uses") if stop and stop["n"] == 1 else None},
                "known": known, "heard": heard, "been": self._hud_been(target), "region": region[1] if region and region[1] != (self._navigation_region_context() or {}).get("name") else "",
                "notes": [{"text": _text(note.get("text")), "by": _text(note.get("by"))} for note in places.for_system(target)] if target else []}

    def _hud_mine(self, name):
        """6.0.3: EDSM's discoverer is you (your own upload put your name there)."""
        names = getattr(self, "_my_names", None)
        return bool(_text(name)) and callable(names) and _text(name).strip().casefold() in names()

    def _hud_been(self, system):
        """6.0.3: you've been to a system before, from your own travel history: {count, when}, or None. EDSM can know nothing
        of a place you've been (your upload's off, or hasn't reached it); you do. The system you've just reached counts what
        came before this arrival."""
        from voidcompass.overlays.watcher_mind import when_text
        key, history = _text(system).strip().casefold(), getattr(self, "travel_history", None)
        if not key or history is None:
            return None
        before = getattr(self, "_before_here", None)
        seen = before[1] if before and before[0] == key and key == _text(getattr(self, "current_sys", "")).casefold() else history.recall(system)
        return {"count": int(seen["count"]), "when": when_text(seen["last"])} if seen else None

    @staticmethod
    def _hud_updated(intel):
        """When EDSM last heard of a system, if that's later than its discovery."""
        from voidcompass.overlays.jump_info_hud import elite_date
        (said, at), (_found, found_at) = elite_date(intel.get("updated_at")), elite_date(intel.get("discovered_at"))
        return said if said and (found_at is None or at > found_at) else ""

    # What a Tall HUD lists besides: the signals heard here, and what's in a hold.
    def _hud_signals(self, threats=False):
        """This system's signals by name, as the Contact Scope overlay has them: {rows, more}."""
        model = self._hud_contacts() or {}
        rows = [row for row in model.get("rows") or () if not threats or row.get("threat")]
        shown = [{"name": _text(row.get("name") or row.get("label")), "kind": _text(row.get("label")), "count": int(row.get("count") or 1),
                  "threat": int(row.get("threat") or 0), "until": row.get("expires_at"), "faction": _text(row.get("faction"))} for row in rows[:LIST_ROWS]]
        return {"rows": shown, "more": len(rows) - len(shown) + (0 if threats else int(model.get("more") or 0)),
                "carriers": 0 if threats else int((model.get("carriers") or {}).get("count") or 0),
                "unresolved": 0 if threats else int(model.get("unresolved") or 0)}

    def _hud_hold(self, *holds):
        """Each hold's contents, the most first: [{title, rows: [{name, t, mission, stolen}]}]; none with Cargo switched off."""
        return [{"title": title, "rows": [{"name": row["name"], "t": int(row["count"]), "mission": bool(row.get("mission")), "stolen": bool(row.get("stolen"))}
                                          for row in sorted(model["rows"], key=lambda row: (-int(row["count"]), str(row["name"]).casefold()))]}
                for title, model in self._hud_hold_contents(*holds) if model.get("rows")]

    # The system.
    def _hud_system(self):
        """The survey of the system you're in: {survey, row, life, worth}, for the HUD, Pocket Deck and the Local API. Worked
        out again only when something in it has changed."""
        key = self._hud_survey_key()
        kept = getattr(self, "_hud_survey_kept", None)
        if kept is None or kept[0] != key:
            kept = self._hud_survey_kept = (key, self._hud_survey_made())
        mapped = self._hud_news("mapped", hud_survey.MAPPED_SHOWN_S)
        survey = hud_survey.as_it_stands(kept[1]["survey"], self._hud_target_body(), mapped and {name: mapped[name] for name in ("body_id", "used", "allowed")},
                                         getattr(self, "current_body_id", None), _text((getattr(self, "current_destination_details", None) or {}).get("Name")))
        # A world you've targeted is shown as itself for a minute, then as part of its system: Elite never says you've let it go.
        since = getattr(self, "_destination_since", None)
        survey["target_new"] = survey["target"] is not None and since is not None and time.monotonic() - since < hud_survey.TARGET_NEW_S
        return {**kept[1], "survey": survey}

    def _hud_survey_key(self):
        """What the survey goes by: your scans and signals, your Codex, what others have told of it, and plugins' notes."""
        from voidcompass.plugins import places
        config, codex = getattr(self, "config", None) or {}, getattr(self, "codex_index", None)
        items = tuple((item.get("body_id"), item.get("name"), bool(item.get("dss_complete")), item.get("bio_count"), item.get("geo_count"), item.get("organic_complete_count"),
                       tuple(scan.get("sample_idx") for scan in (item.get("organic_scans") or {}).values()), bool(item.get("green_giant")), item.get("dss_reward"),
                       item.get("first_footfall")) for item in getattr(self, "scan_items", None) or () if isinstance(item, dict))
        state = self._survey() if hasattr(self, "_survey") else {}
        return (getattr(self, "current_sys", ""), tuple(self._hud_seen().values()), getattr(self, "current_body_id", None), items,
                repr(getattr(self, "body_signals", None)), getattr(codex, "revision", 0), state.get("rev"),
                places.revision(), tuple(config.get(name) for name in ("survey_codex_flags", "survey_spansh_bodies", "survey_min_body_value")))

    def _hud_survey_made(self):
        system, seen = _text(getattr(self, "current_sys", "")), self._hud_seen()
        explore = self._survey_explore(system) if hasattr(self, "_survey_explore") else None
        model = self._hud_rhino_hints(self._hud_survey_model(focus=False, explore=explore) or {})
        items, signals = getattr(self, "scan_items", None) or [], getattr(self, "body_signals", None)
        facts = hud_survey.survey_facts(
            model, survey_model.survey_bodies(items, signals), system, seen, lookup=getattr(self, "_survey_codex_lookup", None),
            variants=getattr(self, "_survey_codex_variants", None), flags=bool((getattr(self, "config", None) or {}).get("survey_codex_flags", True)),
            walked=self._hud_walked(items), total_cr=((explore or {}).get("meta") or {}).get("value_now"))
        own = [body for body in facts["bodies"] if body["seen"]]
        return {"survey": facts, "row": hud_survey.worlds_row(facts["bodies"], items, seen, getattr(self, "current_body_id", None)),
                "life": sum(1 for body in own if body["bio_signals"] and not body["bio_done"]), "worth": sum(1 for body in own if body["worth_mapping"])}

    def _hud_walked(self, items):
        """The numbers of the worlds here you were the first to walk on."""
        walked = getattr(getattr(self, "walked_bodies", None), "bodies", None) or {}
        system = _text(getattr(self, "current_sys", ""))
        return [item.get("body_id") for item in items if item.get("first_footfall") and any(
            _text(name).casefold() in walked for name in (item.get("full_name"), f"{system} {item.get('name')}", item.get("name")))]

    def _hud_target_body(self):
        """The number of the body targeted in the game, when it's in this system."""
        details = getattr(self, "current_destination_details", None) or {}
        here, there = getattr(self, "current_system_address", None), details.get("System")
        return None if here is not None and there is not None and str(here) != str(there) else details.get("Body")

    def _hud_news(self, name, seconds):
        """Something that's just happened here (dashboard.py notes it: a map finished, a third sample taken), while it's news."""
        news = (getattr(self, "_hud_just", None) or {}).get(name)
        return news if news and news["system"] == _text(getattr(self, "current_sys", "")) and time.monotonic() - news["at"] < seconds else None

    def _hud_note(self, name, **facts):
        self.__dict__.setdefault("_hud_just", {})[name] = {**facts, "system": _text(getattr(self, "current_sys", "")), "at": time.monotonic()}

    def _hud_facts_survey(self, tall=False):
        system, unsold = self._hud_system(), getattr(self, "companion_state", None) or {}
        return {**system, "signals": self._hud_signals() if tall else None, "way": hud_moments.thinned(self._hud_way()) if system["survey"]["gave"] else None,
                "carrying": int(unsold.get("unsold_exploration_cr") or 0) + companion_features.unsold_bio_value(unsold)}

    def _hud_facts_system(self, tall=False):
        """Elite's system map or orrery is open (6.0.1): the system as the survey has it, and the world you've targeted there.
        Beside the Survey overlay, which has every world and what it pays, what the quiet moment has: the system, your tank and
        where you're heading in it."""
        if "survey" in self._overlays_up():
            survey = self._hud_system()["survey"]
            return {**self._hud_facts_quiet(tall), "target": survey.get("target"), "next": survey.get("next")}
        return self._hud_facts_survey(tall)

    # A world.
    def _hud_ground(self):
        """What this world is made of, and what the Rhino's ground is likely to hold (the list's, on a Tall HUD)."""
        from voidcompass.overlays.planet_materials_hud import build_planet_materials_model
        model = build_planet_materials_model(
            self._html_planet_materials_workspace(), latitude=getattr(self, "current_latitude", None),
            longitude=getattr(self, "current_longitude", None), heading=getattr(self, "current_heading", None),
            radius_m=getattr(self, "current_planet_radius", None), vehicle_name=getattr(self, "current_vehicle_name", "")) or {}
        details, volcanism = model.get("details") or {}, _text((model.get("details") or {}).get("volcanism"))
        return {"materials": [{"name": row.get("name"), "percent": row.get("percent"), "rare": bool(row.get("rare"))}
                              for row in model.get("materials") or ()],
                "best": [{"name": _text(row["name"]), "share": row.get("percent"), "value": row.get("median")}
                         for row in model.get("best_materials") or () if row.get("name")],
                "sites": int(details.get("mining_locations") or 0), "volcanism": "" if volcanism.casefold().startswith(("none", "no ")) else volcanism,
                "saved": [{"name": _text(row.get("name")), "distance_m": row.get("distance_m"), "holds": list(row.get("materials") or ()),
                           "left": _text(row.get("tons_left")), "amount": _text(row.get("amount")), "density": _text(row.get("density"))}
                          for row in model.get("sites") or ()]}

    def _hud_life(self):
        """The life on the world you're at: {signals, logged, best, life, also}, or None when there's none to tell."""
        here = getattr(self, "current_body_id", None)
        item = next((body for body in survey_model.survey_bodies(getattr(self, "scan_items", None) or [], getattr(self, "body_signals", None))
                     if here is not None and str(body.get("body_id")) == str(here)), None)
        if not item or not item.get("bio_count"):
            return None
        life, also, left = hud_survey.world_life(item, getattr(self, "_survey_codex_lookup", None), getattr(self, "_survey_codex_variants", None),
                                           bool((getattr(self, "config", None) or {}).get("survey_codex_flags", True)))
        return {"signals": int(item["bio_count"]), "logged": sum(1 for one in life if one["done"]), "best": left[1],
                "life": life, "also": also, "not_there": hud_survey.ruled_out(item)}

    def _hud_facts_world(self, tall=False):
        answer = {"world": self._pocket_world(), "place": self._pocket_place(), "craft": self._hud_craft()}
        answer["world"]["survey"] = self._hud_life()
        if tall:
            answer["ground"] = self._hud_kept("ground", WORLD_S, self._hud_ground)
        return answer

    _hud_facts_landed = _hud_facts_world

    def _hud_facts_foot(self, tall=False):
        answer = {"foot": self._pocket_foot(), "place": self._pocket_place()}
        foot, craft = answer["foot"], self._hud_craft()
        foot.pop("trail", None)
        if craft:
            foot["craft"] = craft
            if craft["kind"] != "srv":
                foot["home"] = None         # where it last set down isn't somewhere to go back to: you're in it
        here = None if foot["inside"] else self._hud_life()
        if here:
            just = self._hud_news("logged", hud_survey.LOGGED_SHOWN_S)
            foot.update(signals=here["signals"], logged=here["logged"], life=here["life"], also=here["also"], not_there=here["not_there"],
                        just=next((one for one in here["life"] if just and one["done"] and one["genus"] == just["genus"]), None))
        return answer

    def _hud_craft(self):
        """What you're flying or driving, where the page is about the world. None on foot. An SRV's own hull and fuel are here; a
        ship's and the Nomad's are in _hud_moment_ship."""
        kind, vehicle = self._pocket_vehicle(), _text(getattr(self, "current_vehicle_name", "")).casefold() or "srv"
        if kind == "foot":
            return None
        ship, driving = getattr(self, "cmdr_ship", None) or {}, kind == "srv"
        hull = getattr(self, "current_srv_hull_percent", None) if driving else None
        return {"kind": kind, "type": _text(ship.get("ship")).casefold() if kind == "ship" else vehicle if driving else kind,
                "landed": bool(getattr(self, "current_landed", False)), "height_m": None if driving else getattr(self, "current_altitude_m", None),
                "hull": None if hull is None else round(hull), "fuel_percent": self._surface_fuel_percent() if driving else None}

    # A station.
    def _hud_facts_port(self, tall=False):
        answer = self._hud_facts_foot()
        answer["pad"] = (getattr(self, "_navigation_pad", None) or {}).get("pad")
        return answer

    def _hud_facts_docked(self, tall=False):
        return {"port": self._pocket_port(), "pad": (getattr(self, "_navigation_pad", None) or {}).get("pad"),
                "holds": self._hud_hold(("Aboard", self._cargo_hold_snapshot()[0])) if tall else [], "way": hud_moments.thinned(self._hud_way()), "here": self._pocket_here()}

    def _hud_facts_docking(self, tall=False):
        """Before you're down: the pad, and what EDSM and your own papers say of the place."""
        state = getattr(self, "_navigation_docking_state", None) or {}
        pad = self._pad_panel() if hasattr(self, "_pad_panel") else None
        station = _text(state.get("station") or (pad or {}).get("station") or getattr(self, "current_local_space_name", ""))
        row = next((row for row in (self._html_system_ports() or {}).get("stations") or ()
                    if _text(row.get("name")).casefold() == station.casefold()), {}) if station else {}
        companion = getattr(self, "companion_state", None) or {}
        return {"station": station, "system": _text(getattr(self, "current_sys", "")), "asked": _text(state.get("phase")),
                "pad": state.get("pad") or (pad or {}).get("pad"), "guide": pad, "type": self._hud_station_type(station, row),
                "carrier_end": pads.carrier_end((getattr(self, "config", None) or {}).get("pad_carrier_end")),
                "services": list(row.get("services") or ()), "faction": _text(row.get("faction")), "distance_ls": row.get("distance_ls"),
                "missions": self._hud_missions_for(station),
                "carrying": {"charts": int(companion.get("unsold_exploration_cr") or 0), "bio": companion_features.unsold_bio_value(companion)}}

    def _hud_station_type(self, station, row):
        """What kind of place this is: the station's own word for it, else what its signal or EDSM said; "" when only that it
        is a station."""
        said, name, ledger = getattr(self, "_navigation_station_type", None), station.casefold(), getattr(self, "contact_ledger", None)
        if said and said[0].casefold() == name:
            return _sentence(stations.station_kind(stations.true_type(said[1], said[0], None, ledger)))
        heard = next((contact["label"] for contact in (getattr(ledger, "contacts", None) or {}).values()
                      if contact.get("kind") in ("station", "outpost", "installation", "megaship", "carrier") and _text(contact.get("name")).casefold() == name), "")
        kind = heard if heard != "Station" else ""
        space = _text(getattr(self, "current_local_space_body_type", ""))
        return kind or _text(row.get("type")) or {"FleetCarrier": "Fleet carrier", "SurfaceStation": "Planetary port"}.get(space, "")

    def _hud_missions_for(self, station):
        here = _text(getattr(self, "current_sys", "")).casefold()
        return sum(1 for row in ((getattr(self, "companion_state", None) or {}).get("missions") or {}).values()
                   if isinstance(row, dict) and station and _text(row.get("destination_station")).casefold() == station.casefold()
                   and _text(row.get("destination_system")).casefold() in ("", here))

    # Mining, on the ground and in the rings.
    def _hud_facts_rhino(self, tall=False):
        ground = self._pocket_ground()
        slots = {row.get("slot"): row for row in (self.features.of("mining")._rig_model() or {}).get("slots") or ()}
        for rig in ground.get("rigs") or ():
            rig["fill_from"] = None if rig.get("collecting") else (slots.get(rig["n"]) or {}).get("fill_from")
            rig.pop("fill_s", None)
        ground.pop("deposits", None)
        ground["extra"] = self._hud_rhino_extra() if ground.get("on_surface") else {}
        return {"rhino": ground, "place": self._pocket_place(), "holds": self._hud_rhino_holds() if tall else []}

    def _hud_rhino_extra(self):
        """What the ground map adds: a deposit being traced, the planning circle you've left, and the best patch near you."""
        surface = self.features.of("mining")._surface_map_model() or {}
        circle, group = surface.get("circle") or {}, next(iter(surface.get("groups") or ()), None)
        return {"tracing": bool(surface.get("tracing")), "outside_m": round(-circle["room"]) if (circle.get("room") or 0) < 0 else None,
                "patch": {"rigs": int(group["rigs"]), "distance_m": group.get("distance"), "bearing": group.get("bearing"), "cr_per_h": group.get("cr_per_h")}
                if group else None}

    def _hud_rhino_holds(self):
        """The Rhino's hold while you drive it, and the ship's as it was last seen."""
        inventory = getattr(self, "current_cargo_inventory", None) or []
        if _text(getattr(self, "current_cargo_vessel", "") or "Ship").casefold() != "srv":
            return self._hud_hold(("In the ship", inventory))
        kept = (getattr(self, "_cargo_inventory_by_hold", None) or {}).get("Ship") or []
        driving = self._pocket_vehicle() == "srv"
        return self._hud_hold((f"In the {_text(getattr(self, 'current_vehicle_name', '')).title() or 'SRV'}", inventory if driving else []), ("In the ship", kept))

    def _hud_facts_rock(self, tall=False):
        return {"rock": self._pocket_rock(), "place": self._pocket_place(),
                "holds": self._hud_hold(("In the hold", self._cargo_hold_snapshot()[0])) if tall else []}

    # A fight, or being pulled out of supercruise for one.
    def _hud_facts_fight(self, tall=False):
        companion = getattr(self, "companion_state", None) or {}
        return {"signals": self._hud_signals(threats=True) if tall else None, "fight": self._pocket_fight(getattr(self, "_hud_target", None), getattr(self, "_pocket_kept", None) or {}),
                "lose": {"data": int(companion.get("unsold_exploration_cr") or 0) + companion_features.unsold_bio_value(companion),
                         "rebuy": int((companion.get("loadout") or {}).get("Rebuy") or (getattr(self, "cmdr_ship", None) or {}).get("rebuy") or 0)}}

    _hud_facts_pulled = _hud_facts_fight

    # Your work.
    def _aboard_carrier(self, carrier):
        """Whether it's that carrier you're docked at."""
        return bool(getattr(self, "current_docked", False)) and carrier.get("carrier_id") is not None and str(getattr(self, "current_station_market_id", "")) == str(carrier["carrier_id"])

    def _aboard_jump(self, carrier):
        """Where that carrier's jump has got to with you aboard: "transit", "arrival" or ""."""
        phase = str(getattr(self, "_navigation_jump_phase", "") or "")
        hers = str((getattr(self, "_navigation_carrier_schedule", None) or {}).get("carrier_id")) == str(carrier.get("carrier_id"))
        return phase.removeprefix("carrier_") if hers and phase in ("carrier_transit", "carrier_arrival") else ""

    def _hud_facts_carrier(self, tall=False, carrier=None):
        tracker = getattr(self, "carrier_tracker", None)
        carrier = carrier or getattr(tracker, "carrier_data", None) or {}
        from voidcompass.overlays.carrier_hud import build_carrier_hud_model
        if not carrier:
            return {}
        model = build_carrier_hud_model(carrier)
        at = _text(model.get("location"))
        route = [row for row in carrier.get("expedition_route") or () if isinstance(row, dict) and not row.get("visited")]
        departs = carrier.get("jump_departure_time")
        engine, heir = getattr(self, "specialist_engine", None), getattr(tracker, "cargo_heir", None)
        stored = engine.carrier_tritium(carrier.get("carrier_id"), heir() if callable(heir) else None) if hasattr(engine, "carrier_tritium") else None
        return {"carrier": {"name": _text(model.get("name")), "callsign": _text(model.get("callsign")), "at": "" if at.startswith("Unknown") else at,
                            "squadron": model.get("carrier_type") == "SQUADRON CARRIER", "status": _text(carrier.get("status") or "idle").lower(),
                            "to": _text(carrier.get("jump_destination")), "departs": _text(departs) or None,
                            "stored": stored, "fuel": model.get("fuel"), "estimated": bool(model.get("fuel_estimated")), "tank": model.get("fuel_capacity") or 1000,
                            "cargo": model.get("cargo"), "free": model.get("free"), "range": model.get("range"), "at_most": bool(model.get("range_is_max")),
                            "route_name": _text(carrier.get("expedition_name")), "jumps": model.get("route_total"), "orders": int(model.get("orders") or 0), "cancelled": carrier.get("status") == "cooldown_cancel",
                            "cool_s": CARRIER_COOL_S, "route_fuel": int(model.get("remaining_fuel") or 0)},
                "route": [{"system": _text(row.get("system")), "ly": row.get("distance_ly"), "fuel": row.get("fuel_used_t")} for row in route],
                "stops": len(route), "ly": round(sum(float(row.get("distance_ly") or 0) for row in route))}

    def _hud_facts_build(self, tall=False):
        feature = self.features.get("colonisation")
        model = feature.overlay_model() if feature is not None and feature.colony is not None else None
        if not model:
            return {}
        rows = sorted(({"name": row["name"], "need": int(row.get("need") or 0), "ship": int(row.get("ship") or 0), "carrier": int(row.get("fc") or 0),
                        # Whose it is to bring, and, docked at a market that has been read, whether it's sold there.
                        "assigned": _text(row.get("assigned")), "sold": None if not model.get("shopping") else row.get("state") != "dim",
                        "almost": bool(row.get("almost"))}
                       for group in model.get("groups") or () for row in group.get("rows") or ()), key=lambda row: -row["need"])
        aboard = sum(min(row["ship"], row["need"]) for row in rows)
        carriers = model.get("carriers") or {}
        project = feature.hud_project() if hasattr(feature, "hud_project") else {}
        hold = self._pocket_ship()
        return {"build": {"name": _text(model.get("header")), "where": _text(model.get("subheader")), "complete": bool(model.get("complete")),
                          "at_site": bool(model.get("at_site")), "progress": project.get("progress"), "type": _text(project.get("type")),
                          "remaining": int(model.get("remaining") or 0), "trips": model.get("trips"), "needs": rows,
                          "projects": list(model.get("projects") or ()), "sending": bool(model.get("pending")),
                          # The Construction Needs overlay's own options: what a carrier lacks rather than has, and the ship's first.
                          "lacks": bool((model.get("columns") or {}).get("fc_delta")), "ship_first": bool((model.get("columns") or {}).get("inline")),
                          # What your carrier has all of, with those folded away (the Construction Needs overlay's own setting).
                          "covered": [_text(group.get("name")) for group in model.get("groups") or () if group.get("collapsed")],
                          "warnings": [_text(words) for words in model.get("warnings") or ()],
                          "carriers": {"count": int(carriers.get("count") or 0), "deficit": int(carriers.get("deficit") or 0), "trips": carriers.get("trips"),
                                       "names": list(carriers.get("names") or ())} if carriers else None,
                          "wanted": aboard, "hold": hold.get("hold"), "hold_size": hold.get("hold_size")}}

    def _hud_facts_trade(self, tall=False):
        from voidcompass.trading import route as trade_route
        route = getattr(self.features.get("trading"), "route", None)
        step = trade_route.next_step(route) if route else None
        if not step:
            return {}
        holds = self._hud_hold(("In the hold", self._cargo_hold_snapshot()[0])) if tall else []
        hops = (route.get("plan") or {}).get("hops") or []
        ahead = hops[route["hop"]:] if not step.get("done") else []
        ports = []
        if ahead:
            step["distance"] = self._hud_trade_away(step, ahead[0])
            ports = [{"name": _text(ahead[0]["from"]["station"]), "ly": None}, *({"name": _text(hop["to"]["station"]), "ly": hop.get("distance")} for hop in ahead)]
        return {"holds": holds, "trade": {**step, "ports": ports, "goods": [{key: item.get(key) for key in ("name", "amount", "buy", "sell")}
                                                            for item in (ahead[0].get("goods") or ())] if ahead else [],
                          "legs": [{"to": _text(hop["to"]["station"]), "goods": ", ".join(_text(item.get("name")) for item in hop.get("goods") or ()),
                                    "profit": hop.get("profit")} for hop in ahead]}}

    def _hud_trade_away(self, step, hop):
        """How far the port you're going to is, in light years: none when it's in this system, by your plotted route when that ends
        there, or the leg's own length while you're still where it starts. None when it isn't known."""
        here, to = _text(getattr(self, "current_sys", "")).casefold(), _text(step.get("system")).casefold()
        if here == to:
            return 0.0
        way = self._hud_way()
        if way and way["final"].casefold() == to:
            return way["ly"]
        return hop.get("distance") if step["phase"] == "sell" and here == _text(hop["from"].get("system")).casefold() else None

    def _hud_facts_trek(self, tall=False):
        feature = self.features.get("expeditions")
        facts = self._hud_kept("trek", TREK_S, feature.hud_facts) if feature is not None and hasattr(feature, "hud_facts") else None
        return {"trek": facts} if facts else {}

    def _hud_facts_power(self, tall=False):
        from voidcompass.overlays.powerplay_hud import build_powerplay_overlay_model
        feature = self.features.get("powerplay")
        if feature is None:
            return {}
        workspace = self._hud_kept("powerplay", WORLD_S, feature.workspace) or {}
        model = build_powerplay_overlay_model(workspace)
        location = workspace.get("location") or {}
        return {"power": {**model, "relation": _text(location.get("relation")), "systems": self._hud_power_map(workspace.get("intel") or ()),
                          "earned": [[row["system"], row["merits"]] for row in (workspace.get("cycle") or {}).get("system_rows") or ()
                                     if row.get("merits")]}}

    def _hud_power_map(self, intel):
        """The systems you've been to that a power holds, nearest first: {at (from you, in light years), name, side}. Where each
        one lies is in your travel history; which side it's on, in what the journal said as you arrived."""
        history, here = getattr(self, "travel_history", None), getattr(self, "current_coords", None)
        if history is None or not here:
            return []
        wanted = {_text(row.get("system")).casefold(): row for row in intel if row.get("controlling_power")}
        # Scanned from the newest jump back, once for each set of systems: a quarter of a million jumps can be kept.
        key = tuple(sorted(wanted))
        kept = getattr(self, "_hud_power_places", None)
        if kept is None or kept[0] != key:
            left, places = set(wanted), {}
            with history.lock:
                rows = history.rows
                for index in range(len(rows) - 1, -1, -1):
                    if not left:
                        break
                    name = str(rows[index][1]).casefold()
                    if name in left:
                        left.discard(name)
                        places[name] = [float(value) for value in rows[index][2:5]]
            kept = self._hud_power_places = (key, places)
        try:
            near = [{"at": [round(a - float(b), 1) for a, b in zip(place, here)], "name": _text(wanted[name].get("system")),
                     "side": "ours" if wanted[name].get("relation") == "ours" else "theirs"} for name, place in kept[1].items() if name in wanted]
        except (TypeError, ValueError):
            return []
        near.sort(key=lambda row: sum(value * value for value in row["at"]))
        return near[:POWER_SYSTEMS]

    def _hud_facts_waiting(self, tall=False):
        craft = getattr(self, "cmdr_ship", None) or {}
        return {"ship": ship_name(craft.get("ship"), craft.get("ship_localised"))}

    # -- keeping it up to date ---------------------------------------------------------------------------------
    def _tick_hud_moment(self, reschedule=True):
        """Twice a second, whatever else happens: you move, rigs fill, a hold runs out. The HUD first: the Survey overlay goes by
        what that's showing."""
        if not getattr(self, "is_running", True):
            return
        for attr in ("hud", "survey_status_hud"):
            hud = getattr(self, attr, None)
            if hud is not None and hasattr(hud, "refresh_moment"):
                try:
                    hud.refresh_moment()
                except Exception:
                    logging.debug("%s: moment tick skipped", attr, exc_info=True)
        if reschedule:
            self.root.call_later(TICK_MS, self._tick_hud_moment)

    def _hud_pages_apply_settings(self):
        """Another size, or a moment switched on or off: the overlays it stands in for follow."""
        self._apply_runtime_feature_toggles()
        self.ground_popup_enabled = self._overlay_enabled("ground_popup")
        if not self.ground_popup_enabled and getattr(self, "ground_popup", None) is not None:
            self._destroy_ground_popup()
        self._tick_hud_moment(reschedule=False)

    # -- its keys --------------------------------------------------------------------------------------------------
    # The next page (which then stays, with a pin), back to following what you're doing, and the next size.
    def _hud_setting_changed(self, **settings):
        """Set by a key: kept, shown at once, and right in Overlay Studio too."""
        self.config.update(settings)
        persist = getattr(self, "_persist_config", None)
        if callable(persist):
            persist()
        self._hud_pages_apply_settings()
        self._schedule_html_dashboard_publish(immediate=True)

    def _hud_page_now(self):
        hud = getattr(self, "hud", None)
        return _text((getattr(hud, "moment", None) or {}).get("page")) or "nav"

    def _hud_rail(self):
        hud = getattr(self, "hud", None)
        if hud is not None and hasattr(hud, "show_rail"):
            hud.show_rail()

    def _hud_pages_mode_key(self):
        """Follow what you're doing, or hold the page you're on."""
        if getattr(self, "hud", None) is None:
            return False
        if pages_options(self.config)["mode"] == "auto":
            self.config["hud_page_held"] = self._hud_page_now()
            self._hud_setting_changed(hud_pages="manual")
        else:
            self._hud_setting_changed(hud_pages="auto")
        self._hud_rail()
        return True

    def _hud_page_next(self):
        """Round the pages with something on them now, starting from the one you're on."""
        if getattr(self, "hud", None) is None:
            return False
        options = pages_options(self.config)
        there = [page for page in self._hud_pages_available(self._hud_pages_facts()) if page in options["enabled"]]
        self.config["hud_page_held"] = hud_pages.next_page(self._hud_page_now(), "nav", there)
        if self.config["hud_page_held"] == "nav":
            self._hud_route_until = time.monotonic() + hud_moments.ROUTE_SHOWN_S
        self._hud_setting_changed(hud_pages="manual")
        self._hud_rail()
        return True

    def _hud_size_next(self):
        """The next size from the one you see: slim, standard, tall, then round again."""
        hud = getattr(self, "hud", None)
        if hud is None:
            return False
        # One that has folded itself away opens, and has its quiet to go through again before it folds.
        self.__dict__.pop("_hud_quiet_since", None)
        self._hud_setting_changed(hud_size=hud_moments.next_size(hud.size()))
        return True
