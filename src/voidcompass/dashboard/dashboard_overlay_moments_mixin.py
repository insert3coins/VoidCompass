"""What each overlay with a window of its own shows (6.0.1): Expedition, Station Information, Cargo, Crew Orders, GalNet, the
Galaxy Minimap, Stream Chat and Postcards (6.0.3) and the rest, drawn as the Navigation HUD is (overlays/hud_page_overlay.py has the windows).

Each is about one thing: the station, the star ahead, the rock, the rigs. The facts come from the builders the HUD's moments use
(dashboard_hud_moments_mixin.py), so they always agree, and the HUD, told which are up (``_overlays_up``), leaves out what they say.
Facts only: web/navigation_hud/own-says.js has the words. No facts means there's nothing to show, and the window stays away.
"""
from __future__ import annotations

import logging
import time

from voidcompass.core.closing import Closing
from voidcompass.core.overlay_registry import OVERLAY_SPEC_BY_ATTR, overlay_size
from voidcompass.core.ship_names import ship_name
from voidcompass.exploration import stations
from voidcompass.overlays import galnet_ticker_hud, hud_moments, hud_pages
from voidcompass.overlays.hud import TacticalHUD, dock_place
from voidcompass.overlays.rig_tracker import rig_advice, rig_spacing_m, rig_warn_m

# Each overlay's moment: what it shows, as the page knows it.
OVERLAY_MOMENTS = {
    "expedition_hud": "trek", "trade_route_hud": "trade", "colony_needs_hud": "build", "carrier_hud": "carrier", "powerplay_hud": "power",
    "prospector_hud": "rock", "station_info_hud": "place", "jump_info_hud": "ahead", "planet_materials_hud": "ground", "ground_popup": "waypoint",
    "rig_tracker_hud": "rigs", "contact_scope_hud": "signals", "gravity_warning_hud": "heavy", "cargo_hud": "hold",
    "orders_hud": "orders", "galnet_ticker_hud": "news", "galaxy_minimap_hud": "minimap",
    "stream_chat_hud": "chat", "postcard_hud": "postcard",
}
_CARRIER_LABELS = {"carrier_preparing": "CARRIER PREPARING", "carrier_lockdown": "CARRIER LOCKDOWN", "carrier_transit": "CARRIER TRANSIT",
                   "carrier_arrival": "CARRIER ARRIVAL"}
EVERY = 100000                   # no list here is cut short
WORTH_S = 2.0                    # how long what the hold might fetch is kept
CAME_S, ASKED_S = 20.0, 5.0      # how long what came aboard is news, and how soon the hold has to be read again for it to be


def _text(value):
    return str(value or "").strip()


class DashboardOverlayMomentsMixin:
    def _overlay_moment(self, attr, overlay, empty=False):
        """Everything an overlay shows now (HudPageBridge asks, while it's up)."""
        config, key, ship = getattr(self, "config", None) or {}, OVERLAY_MOMENTS[attr], getattr(self, "cmdr_ship", None) or {}
        try:
            facts = {} if empty else getattr(self, f"_own_facts_{key}")(overlay) or {}
        except Exception:
            logging.warning("%s: what it shows couldn't be read", OVERLAY_SPEC_BY_ATTR[attr].label, exc_info=True)
            facts = {}
        return {
            "key": key, "own": True, "size": overlay_size(config, attr), "ship": {"symbol": _text(ship.get("ship")).casefold()}, "alerts": [], "facts": facts,
            "glass": 1.0 if config.get("overlay_classic_windows") else hud_moments.hud_glass(config) / 100.0,
            "about": {"system": "" if _text(getattr(self, "current_sys", "")) == "---" else _text(getattr(self, "current_sys", ""))},
            **({"state": self._own_carrier_state()} if key == "carrier" else {}),
        }

    def _overlays_up(self):
        """The overlays on the screen beside the HUD now, by their ids."""
        hidden, up = set(getattr(self, "_overlay_hotkey_hidden", None) or ()), []
        for attr in OVERLAY_MOMENTS:
            page = getattr(getattr(self, attr, None), "_hud_page", None)
            if page is not None and page.up and attr not in hidden:
                up.append(OVERLAY_SPEC_BY_ATTR[attr].overlay_id)
        survey = getattr(getattr(self, "survey_status_hud", None), "moment", None) or {}
        return [*up, "survey"] if survey.get("hidden") is False and hud_pages.survey_apart(getattr(self, "config", None)) else up

    def _hud_flies(self):
        """The HUD is on the screen, saying what you need to fly by: the star ahead, and whether you can scoop it."""
        hud, config = getattr(self, "hud", None), getattr(self, "config", None) or {}
        spec = OVERLAY_SPEC_BY_ATTR["hud"]
        return (hud is not None and bool(config.get(spec.enabled_key, spec.default_enabled)) and "hud" not in (getattr(self, "_overlay_hotkey_hidden", None) or ())
                and (getattr(hud, "moment", None) or {}).get("key") in ("cruise", "route", "jump", "arrival"))

    def _overlay_came_or_went(self):
        """One of them has just come up or gone: the HUD says more or less at once."""
        hud = getattr(self, "hud", None)
        if hud is not None and hasattr(hud, "refresh_moment") and not getattr(self, "_startup_restore_active", False):
            hud.refresh_moment()

    # -- the models their classes have always built, for the Local API's readers -----------------------------------------
    def _overlay_model(self, attr, overlay):
        if attr == "ground_popup":
            return self._waypoint_model()
        if attr == "gravity_warning_hud":
            return self._gravity_model(overlay)
        return getattr(overlay, "_last_model" if attr == "station_info_hud" else "_html_render_model", None)

    def _waypoint_model(self):
        """Your planet waypoint: where it is, which way and how far, how fast you're closing on it."""
        on = lambda name: bool(getattr(self, name, False))
        solution = self._ground_target_solution() or {}
        distance = solution.get("distance_m") if solution.get("state") == "OK" else None
        mode = "foot" if on("current_on_foot") else "srv" if on("current_in_srv") else "fighter" if on("current_in_fighter") else \
            "passenger" if on("current_in_taxi") or on("current_in_multicrew") else "ship"
        body, system = _text(getattr(self, "current_body_name", "")), _text(getattr(self, "current_sys", ""))
        rate = self.__dict__.setdefault("_waypoint_closing", Closing())
        closing, eta = rate.read((getattr(self, "target_lat", None), getattr(self, "target_lon", None), body), distance, time.monotonic())
        return {
            "active": bool(self._ground_target_should_show(solution)), "state": str(solution.get("state") or "OFF"),
            "body": body or "SURFACE FIX", "body_short": body[len(system) + 1:].strip() if system and body.casefold().startswith(system.casefold() + " ") else body,
            "target_label": _text(getattr(self, "ground_target_label", "")), "target_lat": getattr(self, "target_lat", None), "target_lon": getattr(self, "target_lon", None),
            "current_lat": getattr(self, "current_latitude", None), "current_lon": getattr(self, "current_longitude", None),
            "heading": getattr(self, "current_heading", None), "bearing": solution.get("bearing"), "heading_delta": solution.get("heading_delta"),
            "distance_m": solution.get("distance_m"), "distance_label": self._format_ground_distance(solution.get("distance_m")),
            "direction": str(solution.get("direction") or "HEADING N/A"), "mode": mode, "landed": on("current_landed"),
            # Only a pilot in flight has a height: SRVs and suits stand on the surface.
            "altitude_m": getattr(self, "current_altitude_m", None) if mode == "ship" and not on("current_landed") else None,
            "closing_mps": closing, "eta_s": eta,
        }

    def _gravity_model(self, overlay):
        """The world it's warning about, against your limit."""
        g, limit = overlay._last_gravity, float(overlay._threshold())
        ratio = max(0.0, float(g or 0.0)) / max(0.1, limit)
        body, system = _text(overlay._last_body), _text(getattr(self, "current_sys", ""))
        telemetry = getattr(overlay, "_telemetry", None) or {}
        return {
            "body": body, "body_short": body[len(system) + 1:].strip() if system and body.casefold().startswith(system.casefold() + " ") else body, "system": system,
            "g": None if g is None else round(float(g), 2), "threshold": round(limit, 1),
            "severity": "critical" if ratio >= 1.75 else "high" if ratio >= 1.25 else "warning", "ratio": min(2.0, ratio),
            "phase": str(getattr(overlay, "_phase", "approach") or "approach"), "altitude_m": telemetry.get("altitude_m"), "descent_mps": telemetry.get("descent_mps"),
        }

    # -- work that goes on while you fly: the HUD's own moments ------------------------------------------------------------
    def _own_facts_trek(self, overlay):
        return self._hud_facts_trek(True)

    def _own_facts_trade(self, overlay):
        facts = self._hud_facts_trade(False)         # what's in the hold is the Cargo overlay's, or the HUD's
        ship = self._pocket_ship() if facts else {}
        return {**facts, "hold": {"used": ship["hold"], "size": ship["hold_size"]}} if facts else {}

    def _own_facts_build(self, overlay):
        return self._hud_facts_build(True)

    def _own_facts_carrier(self, overlay):
        carrier = self.carrier_tracker.display_carrier() if getattr(self, "carrier_tracker", None) is not None else {}
        if not any(carrier.get(key) for key in ("carrier_id", "callsign", "name")):
            return {}
        return {**self._hud_facts_carrier(True, carrier), "aboard": self._aboard_carrier(carrier)}

    def _own_carrier_state(self):
        """How far along her jump is, with you aboard: the HUD's own word for it, and her clock."""
        travel = self._navigation_fsd_readiness_context() if hasattr(self, "_navigation_fsd_readiness_context") else {}
        return {"label": _CARRIER_LABELS.get(_text(travel.get("state")), ""), "carrier_clock": TacticalHUD._carrier_clock(travel)}

    def _own_facts_power(self, overlay):
        facts = self._hud_facts_power(True)
        return facts if (facts.get("power") or {}).get("active") else {}

    # -- the thing itself ----------------------------------------------------------------------------------------------------
    def _own_facts_rock(self, overlay):
        """The rock you last prospected, and what you've had out of it."""
        rock = self._pocket_rock()
        if not rock.get("rock"):
            return {}
        refined = (getattr(overlay, "_html_render_model", None) or {}).get("refined") or ()
        return {"rock": rock, "place": self._pocket_place(), "refined": [{"name": _text(row.get("name")), "t": int(row.get("tonnes") or 0)} for row in refined]}

    def _own_facts_place(self, overlay):
        """The station you're docked at."""
        port = self._pocket_port() if getattr(overlay, "_docked_context", False) else None
        if not port:
            return {}
        companion, carrier = getattr(self, "companion_state", None) or {}, getattr(getattr(self, "carrier_tracker", None), "carrier_data", None) or {}
        # Your own carrier goes by her name; the journal calls her by her callsign.
        port = {**port, "named": _text(carrier.get("name")) if port.get("own") else ""}
        return {"port": port, "place": dock_place(stations.type_now(self)), "samples": int(companion.get("unsold_bio_samples") or 0),
                "holds": self._hud_hold_worth()}

    def _hud_hold_worth(self):
        """What the mined goods aboard might fetch, when there are any: {t, cr}."""
        worth = self._own_worth()
        return {"t": sum(row[0] for row in worth.values()), "cr": sum(row[1] for row in worth.values())} if worth else None

    def _own_facts_ahead(self, overlay):
        """The system you're jumping to, or have just reached."""
        model = getattr(overlay, "_html_render_model", None) or {}
        name = _text(model.get("system"))
        return {**self._hud_star_ahead(name, self._hud_way()), "phase": _text(model.get("phase")), "alone": not self._hud_flies()} if name else {}

    def _own_facts_ground(self, overlay):
        """The world you're at, and what's in its ground."""
        model = getattr(overlay, "_html_render_model", None) or {}
        details = model.get("details") or {}
        ground = _text(details.get("ground"))
        if not model.get("active"):
            return {}
        return {"world": {"body": _text(getattr(self, "current_body_name", "")) or _text(model.get("body")), "facts": self._pocket_body()},
                "ground": self._hud_ground(), "kind": "" if ground.startswith("Ground unclassified") else ground, "seen": int(details.get("ground_sample") or 0),
                "place": self._pocket_place(), "target": self._pocket_target()}

    def _own_facts_waypoint(self, overlay):
        """Which way, how far, and what you're going there in. With no overlay it's for the Planetary page, which has it whether
        the overlay's switched on or not."""
        model = self._waypoint_model()
        if not (model["active"] if overlay is not None else model["state"] == "OK"):
            return {}
        foot = (getattr(self, "companion_state", None) or {}).get("odyssey_loadout") or {}
        return {"waypoint": model, "vehicle": _text(getattr(self, "current_vehicle_name", "")).casefold(), "suit": _text(foot.get("suit")),
                "facts": self._pocket_body()}

    def _own_facts_rigs(self, overlay):
        """Your rigs, and the Rig Tracker's own sections (overlays/rig_sections.py)."""
        model = getattr(overlay, "_html_render_model", None) or {}
        if not model:
            return {}
        facts, far = self._hud_facts_rhino(False), rig_advice(model.get("slots"), rig_spacing_m(self.config), rig_warn_m(self.config))["too_far"]
        return {**facts, "far": next(iter(far), None), "tracker": {key: model.get(key) for key in ("sections", "survey", "aboard", "hint", "holds", "order", "body")}}

    def _own_facts_signals(self, overlay):
        """Every signal heard in this system but its bodies, by name."""
        ledger = getattr(self, "contact_ledger", None)
        model = (ledger.model(max_rows=EVERY, carrier_names=EVERY) if ledger is not None else None) or {}
        if not model:
            return {}
        carriers, tracker = model.get("carriers"), getattr(self, "carrier_tracker", None)
        if carriers:
            calls = [_text(row.get("callsign")) for row in (tracker.carriers() if tracker is not None else ())]
            carriers = {**carriers, "yours": [name for name in carriers["names"] if any(call and name.endswith(call) for call in calls)]}
        return {"signals": [{"name": _text(row.get("name") or row.get("label")), "kind": _text(row.get("kind")), "label": _text(row.get("label")),
                             "detail": _text(row.get("detail")), "count": int(row.get("count") or 1), "threat": int(row.get("threat") or 0),
                             "until": row.get("expires_at"), "faction": _text(row.get("faction"))} for row in model.get("rows") or ()],
                "carriers": carriers, "groups": model.get("groups") or [], "threat": int(model.get("threat") or 0), "named": int(model.get("named") or 0),
                "unresolved": model.get("unresolved"), "honked": bool(model.get("honked")), "bodies_done": bool(model.get("bodies_done"))}

    def _own_facts_heavy(self, overlay):
        """A heavy world you're coming up on."""
        if overlay._last_body is None or overlay._last_gravity is None:
            return {}
        ship = self._pocket_ship()
        return {"gravity": self._gravity_model(overlay), "world": self._pocket_body(), "yours": {key: ship.get(key) for key in ("shields", "hull")}}

    # -- your crew's orders (6.0.3) -------------------------------------------------------------------------------------------
    def _own_facts_orders(self, overlay):
        """Every order on the board, the one waiting for your answer first (features/orders, _orders_overlay_model), the keys
        that answer it, and where you are, for the way to its target."""
        model = getattr(overlay, "_html_render_model", None) or {}
        if not model.get("items"):
            return {}
        return {"orders": model["items"], "keys": {"accept": _text(model.get("accept_key")), "decline": _text(model.get("decline_key"))},
                "here": list(getattr(self, "current_coords", None) or ()) or None}

    # -- GalNet (6.0.3) --------------------------------------------------------------------------------------------------------
    def _own_facts_news(self, overlay):
        """GalNet's latest dispatches (features/galnet, kept by GalnetTickerHUD), and which is up now: they take turns, each for
        as long as its headline takes to read, and its story too at the sizes with a list. One that's just come in goes up at once.
        On the Ticker they all go by, at ``run`` pixels a second; ``on`` is the one it holds still with less motion."""
        model = getattr(overlay, "_html_render_model", None) or {}
        stories = [row for row in model.get("stories") or () if isinstance(row, dict) and row.get("title")]
        if not stories or model.get("status") == "off":
            return {}
        options = model.get("options") or {}
        size, speed = overlay_size(getattr(self, "config", None), "galnet_ticker_hud"), options.get("speed") or "standard"
        whole = size in ("compact", "tall")
        on, left = galnet_ticker_hud.story_on(stories, speed, whole)
        came = getattr(overlay, "_new_ids", None) or {}
        latest = max(((came[row["id"]], index) for index, row in enumerate(stories) if row.get("new") and row.get("id") in came), default=None)
        if latest:
            stay = galnet_ticker_hud.stay_s(stories[latest[1]], speed, whole) - (time.time() - latest[0])
            if stay > 0:
                on, left = latest[1], stay
        dated = bool(options.get("show_date", True))
        return {"news": {"stories": [{**row, "days": galnet_ticker_hud.days_ago(row.get("published")) if dated else None} for row in stories],
                         "on": on, "left": max(1, round(left)), "new": sum(1 for row in stories if row.get("new")), "dates": dated,
                         **({"run": galnet_ticker_hud.TICKER_RUNS[speed]} if size == "ticker" else {})}}

    # -- the Galaxy Minimap (6.0.3) -------------------------------------------------------------------------------------------
    def _own_facts_minimap(self, overlay):
        """Where you are in the galaxy, the way you've come this session and the way ahead, and what's marked on the map
        (GalaxyMinimapHUD's model, what the old map drew), with the view Overlay Studio has."""
        model = getattr(overlay, "_html_render_model", None) or {}
        if not model.get("here"):
            return {}
        options = model.get("options") or {}
        kept = ("here", "home", "trail", "session_jumps", "route", "trip", "capsules", "orders", "marks", "regions_visited", "regions_total")
        return {"minimap": {**{key: model.get(key) for key in kept}, "view": options.get("view") or "route", "labels": bool(options.get("labels", True))}}

    # -- Stream Chat (6.0.3) -----------------------------------------------------------------------------------------------------
    def _own_facts_chat(self, overlay):
        """Your companion answering your stream's chat (features/stream_chat, _stream_overlay_model): its answers, the game chat's
        playing, a banner for raids and subs, the end credits, and the chat as the old chat box had it: each viewer's badges and
        colour, whether it's their first chat or they're back, and their words with their emotes (`parts`, when there are any)."""
        model = getattr(overlay, "_html_render_model", None) or {}
        if not model:
            return {}
        said = lambda line: _text(line.get("text")) or " ".join("".join(str(part.get("text") or "") for part in line.get("fragments") or () if isinstance(part, dict)).split())

        def spoken(line):
            out = {key: line.get(key) for key in ("id", "kind", "who", "identity", "to", "asked", "type", "first", "back", "color")}
            out |= {"badges": [str(name) for name in line.get("badges") or () if name][:4], "text": said(line)}
            fragments = [part for part in line.get("fragments") or () if isinstance(part, dict)]
            if any(part.get("type") == "emote" and part.get("url") for part in fragments):
                out["parts"] = [{"text": str(part.get("text") or ""), **({"emote": str(part["url"])} if part.get("type") == "emote" and part.get("url") else {})}
                                for part in fragments]
            return out
        lines = [spoken(line) for line in model.get("lines") or () if isinstance(line, dict)]
        kept = ("status", "channel", "on_air", "companion", "identity", "muted", "holding", "cards", "game", "banner", "credits", "hint", "commands")
        return {"chat": {**{key: model.get(key) for key in kept}, "lines": lines if (model.get("look") or {}).get("show_chat", True) else [line for line in lines if line["kind"] != "chat"]}}

    # -- Postcards (6.0.3) -------------------------------------------------------------------------------------------------------
    def _own_facts_postcard(self, overlay):
        """The screenshot you've just taken as a postcard, and the rest of a quick run of them, newest first (PostcardHUD's cards:
        where, what you were doing, Elite's date, your companion's note); whether its picture is in and wanted."""
        model = getattr(overlay, "_html_render_model", None) or {}
        cards = [card for card in model.get("cards") or () if isinstance(card, dict)]
        if not cards:
            return {}
        kept = ("id", "title", "place", "region", "doing", "coordinates", "date", "time", "file", "high_res", "photo", "greeting", "kind", "facts", "note", "signed")
        return {"postcard": {"cards": [{key: card.get(key) for key in kept} for card in cards],
                             "photo": bool((model.get("options") or {}).get("photo", True))}}

    # -- the hold --------------------------------------------------------------------------------------------------------------
    def _own_worth(self):
        """The mined goods aboard, by name: (tonnes, what they might fetch, "yours" or "typical" prices)."""
        def build():
            mining = self.features.of("mining")
            rows, _limpets = mining._mining_haul((mining._mining_income() or {}).get("prices") or {})
            return {row["name"]: (row["ship"] + row["rhino"], int(row["value"] or 0), row["source"]) for row in rows if row["mined"] and row["value"]}
        try:
            return self._hud_kept("worth", WORTH_S, build)
        except Exception:
            logging.debug("Cargo: what it might fetch skipped", exc_info=True)
            return {}

    def _own_hold_news(self, hold):
        """What's come aboard a hold lately, or gone from it: {name: tonnes}. Its first reading isn't news, nor what changed
        while nobody was looking."""
        now, key, counts = time.monotonic(), hold.get("hold_key"), {row["name"]: int(row["count"]) for row in hold.get("rows") or ()}
        read = bool(getattr(self, "last_cargo_event_ts", 0)) and not getattr(self, "_startup_restore_active", False)
        kept = self.__dict__.setdefault("_holds_seen", {})
        was = kept.get(key)
        if not read or was is None or not was["read"] or now - was["at"] > ASKED_S:
            kept[key] = {"read": read, "at": now, "counts": counts, "news": {}}
            return {}
        news = {name: one for name, one in was["news"].items() if now - one[1] <= CAME_S}
        for name in {*counts, *was["counts"]}:
            if moved := counts.get(name, 0) - was["counts"].get(name, 0):
                news[name] = ((news.get(name) or (0, 0))[0] + moved, now)
        kept[key] = {"read": True, "at": now, "counts": counts, "news": news}
        return {name: tonnes for name, (tonnes, _at) in news.items() if tonnes}

    def _own_facts_hold(self, overlay):
        """The hold of what you're in, and the ship's while you're out in the Rhino. By name, so each is where you expect it."""
        model = getattr(overlay, "_html_render_model", None) or {}
        worth = self._own_worth()

        def rows(hold):
            found, news = [], self._own_hold_news(hold)
            for row in hold.get("rows") or ():
                tonnes, value, source = worth.get(row["name"]) or (0, 0, "")
                found.append({"name": row["name"], "t": int(row["count"]), "mission": int(row.get("mission") or 0), "stolen": int(row.get("stolen") or 0),
                              "worth": round(value * int(row["count"]) / tonnes) if tonnes else None, "source": source, "came": news.pop(row["name"], 0)})
            return [*found, *({"name": name, "t": 0, "mission": 0, "stolen": 0, "worth": None, "source": "", "came": came} for name, came in sorted(news.items()))]
        ship, srv = getattr(self, "cmdr_ship", None) or {}, _text(model.get("vessel")).casefold() == "srv"
        return {"hold": {"in": _text(model.get("owner")).title() if srv else "Ship", "craft": _text(model.get("owner")).casefold() if srv else "ship",
                         "name": _text(ship.get("ship_name") or ship.get("user_ship_name")), "type": ship_name(ship.get("ship"), ship.get("ship_localised")),
                         "used": int(model.get("total") or 0), "size": int(model.get("capacity") or 0) or None,
                         "none": not srv and ship.get("cargo_capacity") == 0, "rows": rows(model)},
                "others": [{"in": "Ship", "used": int(hold.get("total") or 0), "size": int(hold.get("capacity") or 0) or None, "partial": bool(hold.get("partial")),
                            "rows": rows(hold)} for hold in model.get("related_holds") or ()]}
