"""Pocket Deck's screens (6.0.1): what each of them shows, from the builders the Dashboard, the Navigation HUD, Planetary
Operations and the Mining page already use, so every page says the same. Facts only: the page does the words, the sums
that move with the clock, and the drawing. A reading Elite hasn't given is None, never a guess.

Screens: "foot" (on foot), "rhino" (the Rhino, or another SRV), "rock" (asteroid mining), "fly" (the ship, whatever it's
doing) and "survey" (the system you're scanning, as the Survey overlay has it). ``_pocket_doing`` says which one the game is on."""
from __future__ import annotations

from datetime import datetime
import logging
import math
import re
import time

from voidcompass.core import companion_features
from voidcompass.core.closing import Closing
from voidcompass.core.ship_names import ship_name
from voidcompass.exploration import stations
from voidcompass.exploration.route_stars import is_scoopable
from voidcompass.exploration.stellar_types import star_type_label

SCREENS = ("foot", "rhino", "rock", "fly", "survey")
# Elite's own screens that the survey goes by (GuiFocus), in the Navigation HUD's words for them.
SCANNERS = {7: "SYSTEM MAP", 8: "ORRERY", 9: "FSS", 10: "DSS"}
LOG_ROWS = 12
# The feed's housekeeping, which isn't what happened to you out there.
LOG_SKIP = {"SYSTEM", "ACHIEVEMENT", "CARD", "PROFILE", "BACKUP", "UPDATE", "INARA", "PADS", "CLIPBOARD", "MUSIC"}
ROUTE_STOPS = 6              # the stops drawn ahead of you, with one behind
ROCK_FRESH_S = 600           # still mining this long after the last rock prospected or tonne refined
HULL_MARKS = 5
IN_DANGER, LIGHTS_ON = 0x00400000, 0x00000100
BREATHABLE = 0x00010000      # Flags2
# A ship's weapons: a part of the module's symbol (less its size and mount: hpt_mininglaser_fixed_small_advanced is
# mininglaser_advanced), what outfitting calls it, and how ships.js draws it. The first that fits, so the longer come first.
WEAPONS = (
    ("pulselaserburst_scatter", "Cytoscrambler", "laser"), ("pulselaserburst", "Burst Laser", "laser"),
    ("pulselaser_disruptor", "Pulse Disruptor", "laser"), ("pulselaser", "Pulse Laser", "laser"),
    ("beamlaser_heat", "Retributor", "laser"), ("beamlaser", "Beam Laser", "laser"),
    ("mininglaser_advanced", "Mining Lance", "mining"), ("mininglaser", "Mining Laser", "mining"),
    ("miningtoolv2", "Mining Volley Repeater", "mining"), ("abrblstr", "Abrasion Blaster", "mining"),
    ("subsurfdispmisle", "Displacement Missile", "missile"), ("seismchrgwarhd", "Seismic Charges", "missile"),
    ("human_extraction", "Extraction Missile", "missile"),
    ("atmulticannon", "AX Multi-Cannon", "multi"), ("multicannon_strong", "Enforcer", "multi"),
    ("multicannon_advanced", "Advanced Multi-Cannon", "multi"), ("multicannon", "Multi-Cannon", "multi"),
    ("gausscannon", "Gauss Cannon", "rail"), ("shardcannon", "Shard Cannon", "cannon"),
    ("guardian_plasmalauncher", "Plasma Charger", "plasma"), ("plasmashockautocannon", "Plasma Shock Autocannon", "cannon"),
    ("plasmashock", "Shock Cannon", "cannon"), ("plasmaaccelerator", "Plasma Accelerator", "plasma"), ("cannon_burst", "Concord Cannon", "cannon"),
    ("cannon", "Cannon", "cannon"), ("slugshot_range", "Pacifier", "cannon"), ("slugshot", "Fragment Cannon", "cannon"),
    ("railgun_burst", "Imperial Hammer", "rail"), ("railgun", "Rail Gun", "rail"),
    ("drunkmissilerack", "Pack-Hound", "missile"), ("basicmissilerack", "Seeker Missiles", "missile"),
    ("atdumbfiremissile", "AX Missiles", "missile"), ("causticmissile", "Enzyme Missiles", "missile"),
    ("missilerack_lasso", "FSD Disruptor", "missile"), ("missilerack", "Missile Rack", "missile"),
    ("atventdisruptorpylon", "Nanite Torpedo", "missile"), ("torppylon", "Torpedo Pylon", "missile"),
    ("minelauncher_impulse", "Shock Mines", "missile"), ("minelauncher", "Mine Launcher", "missile"), ("flakmortar", "Flak Launcher", "cannon"),
    ("flechettelauncher", "Flechette Launcher", "cannon"),
)
WEAPON_SLOT = re.compile(r"^(?:Small|Medium|Large|Huge)Hardpoint\d+$")
WEAPON_FIT = re.compile(r"_(?:fixed|gimbal|turret|small|medium|large|huge)(?:free)?(?=_|$)")


def _num(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def _text(value):
    return str(value or "").strip()


def _clock(ts):
    try:
        return datetime.fromtimestamp(float(ts)).strftime("%H:%M")
    except (TypeError, ValueError, OSError, OverflowError):
        return ""


class DashboardPocketScreensMixin:
    # -- what only these screens keep ---------------------------------------------------------------
    def _pocket_observe(self, event, raw, startup_replay=False):
        """The suit's shield, the SRV or Nomad you stepped out of, and the hull through a fight."""
        if startup_replay or not isinstance(raw, dict):
            return
        kept = self.__dict__.setdefault("_pocket_kept", {})
        if event == "ShieldState" and getattr(self, "current_on_foot", False):
            kept["suit_shield"] = bool(raw.get("ShieldsUp"))
        elif event == "Disembark":
            kept["suit_shield"] = None
            lat, lon = _num(getattr(self, "current_latitude", None)), _num(getattr(self, "current_longitude", None))
            kept["left"] = ({"lat": lat, "lon": lon, "body": _text(raw.get("Body")),
                             "name": _text(getattr(self, "current_vehicle_name", "")).title().replace("Srv", "SRV") or "SRV"}
                            if raw.get("SRV") and raw.get("OnPlanet") and lat is not None and lon is not None else None)
        elif event in {"Embark", "LaunchSRV", "DockSRV"}:
            kept["suit_shield"] = None
            kept["left"] = None
        elif event == "HullDamage" and not raw.get("Fighter") and "Fighter" in raw:
            health = _num(raw.get("Health"))
            if health is not None:
                kept["hull_marks"] = ([*(kept.get("hull_marks") or ()), [time.time(), round(health * 100)]])[-HULL_MARKS:]
        elif event in {"FSDJump", "Docked", "Died", "LoadGame", "RepairAll", "Repair"}:
            kept["hull_marks"] = []

    # -- which screen --------------------------------------------------------------------------------
    def _pocket_vehicle(self):
        """What you're in or on: "foot", "nomad", "srv", "fighter", "taxi" or "ship"."""
        on = lambda name: bool(getattr(self, name, False))
        vehicle = _text(getattr(self, "current_vehicle_name", "")).casefold()
        if on("current_on_foot"):
            return "foot"
        if vehicle == "nomad" and (on("current_in_srv") or on("current_in_fighter")):
            return "nomad"
        return "srv" if on("current_in_srv") else "fighter" if on("current_in_fighter") else \
            "taxi" if on("current_in_taxi") else "ship"

    def _pocket_doing(self):
        """The screen the game is on now."""
        craft = self._pocket_vehicle()
        if craft == "foot":
            return "foot"
        if craft == "srv":
            return "rhino"
        # The way into a jump is Flight's, from a ring too.
        jumping = _text(getattr(self, "_navigation_jump_phase", "")) in ("charging", "hyperspace")
        # A fight in a ring is a fight first.
        danger = bool(int(getattr(self, "current_status_flags", 0) or 0) & IN_DANGER) and bool(getattr(self, "_hud_target", None))
        if craft == "ship" and not jumping and not danger and self._pocket_mining_now():
            return "rock"
        if craft in ("ship", "nomad") and not jumping and not danger and self._pocket_surveying():
            return "survey"
        return "fly"

    def _pocket_surveying(self):
        """Your scanner or your probes are open, or you've begun on this system (the Survey overlay's rule) and you're out between
        its worlds. Coming down to one, landed or docked, Flight has what you need."""
        if SCANNERS.get(int(getattr(self, "current_gui_focus", 0) or 0)) in ("FSS", "DSS"):
            return True
        if any(bool(getattr(self, name, False)) for name in ("on_planet", "current_docked", "current_landed")):
            return False
        wanted = getattr(self, "_survey_wanted", None)
        return bool(wanted("")) if callable(wanted) else False

    def _pocket_mining_now(self):
        """Mining a ring or a belt: a run is on, you're out among the rocks, and it isn't long since the last one."""
        if getattr(self, "current_docked", False) or getattr(self, "on_planet", False) \
                or int(getattr(self, "current_status_flags", 0) or 0) & 0x10:
            return False
        prospect = getattr(self, "_hud_prospect", None)
        if not prospect:
            return False
        return bool(_text(getattr(self, "current_asteroid_field_kind", ""))) or time.monotonic() - prospect["at"] < ROCK_FRESH_S

    # -- the page: everything round the screen, and the screen asked for ------------------------------
    def _pocket_deck(self, screen="", here=True):
        doing = self._pocket_doing()
        shown = screen if screen in SCREENS else doing
        theme = dict(self._html_dashboard_theme() or {})
        companion = self._html_companion_face() or {}
        answer = {
            "doing": doing, "screen": shown, "commander": _text(getattr(self, "cmdr_name", "")),
            "theme": {"palette": theme.get("palette") or {}, "skin": _text(theme.get("skin"))},
            "companion": {key: companion.get(key) for key in ("identity", "name", "voice", "sounds", "accent", "motion",
                                                              "focus", "liveliness")},
            "line": self._html_watcher_thought(),
            "place": self._pocket_place(), "log": self._pocket_log(), "ship": self._pocket_ship(),
            "buttons": self._pocket_buttons(shown, here),
        }
        builder = {"foot": self._pocket_foot, "rhino": self._pocket_ground, "rock": self._pocket_rock,
                   "fly": self._pocket_fly, "survey": self._pocket_survey}[shown]
        try:
            answer[shown] = builder()
        except Exception:
            logging.warning("Pocket Deck: the %s screen couldn't be read", shown, exc_info=True)
            answer[shown] = {}
        return answer

    def _pocket_place(self):
        on_planet = bool(getattr(self, "on_planet", False))
        live = self._html_ship_live()
        docked = bool(getattr(self, "current_docked", False))
        return {
            "system": _text(getattr(self, "current_sys", "")), "body": _text(getattr(self, "current_body_name", "")),
            "station": stations.station_name(getattr(self, "current_station_name", "")) if docked else "", "docked": docked,
            "landed": bool(getattr(self, "current_landed", False)), "on_planet": on_planet,
            "ring": _text(getattr(self, "current_local_space_name", "")) if _text(getattr(self, "current_asteroid_field_kind", "")) else "",
            "state": live.get("ship_state"), "legal": live.get("legal_state") or "",
            "lat": _num(getattr(self, "current_latitude", None)) if on_planet else None,
            "lon": _num(getattr(self, "current_longitude", None)) if on_planet else None,
            "heading": _num(getattr(self, "current_heading", None)) if on_planet else None,
            "region": (self._pocket_region() or {}).get("name") or "",
        }

    def _pocket_log(self):
        """What happened last, as the deck's feed says it."""
        rows = []
        for row in getattr(self, "event_feed_entries", None) or ():
            if not isinstance(row, dict) or str(row.get("tag") or "") in LOG_SKIP:
                continue
            said = _text(row.get("message"))
            if str(row.get("tag") or "") == "SCAN" and ":" not in said:
                said = f"Scanned {said}"
            rows.append([_clock(row.get("ts")), said[:120],
                         "bad" if str(row.get("severity") or "") == "FAIL" else ""])
            if len(rows) >= LOG_ROWS:
                break
        return rows

    def _pocket_ship(self):
        """The ship (or the Nomad or fighter you're flying): its name, hull, shields, fuel, hold, pips and switches."""
        ship = getattr(self, "cmdr_ship", None) or {}
        live = self._html_ship_live()
        fuel, tank, hull = _num(getattr(self, "current_fuel_main", None)), _num(getattr(self, "fuel_capacity_main", None)), self._html_hull_percent(ship.get("hull_health"))
        craft = self._pocket_vehicle()
        if craft == "nomad":            # she has a tank of her own (the fullest it's been read), and Elite doesn't tell her hull
            fuel, hull = _num(getattr(self, "current_surface_fuel_reservoir", None)), None
            tank = _num(((getattr(self, "companion_state", None) or {}).get("surface_tanks") or {}).get("NOMAD"))
        flags = int(getattr(self, "current_status_flags", 0) or 0)
        on = lambda name: bool(getattr(self, name, False))
        own = craft in ("ship", "taxi")
        # Cargo.json is whatever you're in: the ship's hold is the one kept while you're out of it.
        holds = {}
        try:
            holds = {row["name"]: row for row in self.features.of("mining")._rig_holds()}
        except Exception:
            logging.debug("Pocket Deck: holds skipped", exc_info=True)
        hold = holds.get("SHIP") or {}
        symbol = _text(ship.get("ship")).casefold()
        return {
            "craft": craft, "ride": self._hud_ride().get("ship") if craft == "taxi" else None, "symbol": symbol, "weapons": self._pocket_weapons(symbol) if craft == "ship" else [],
            "name": _text(ship.get("ship_name") or ship.get("user_ship_name")),
            "type": ship_name(ship.get("ship"), ship.get("ship_localised")),
            "hull": hull,
            "shields": live.get("shields_up") if own else (on("current_shields_up") if craft in ("srv", "nomad", "fighter") else None),
            "fuel": round(fuel, 4 if craft == "nomad" else 2) if fuel is not None else None, "tank": tank,
            "hold": hold.get("used"),
            "hold_size": hold["capacity"] if hold else 0 if ship.get("cargo_capacity") == 0 else None, "hold_part": bool(hold.get("partial")),
            "pips": live.get("pips"), "state": live.get("ship_state"), "state_label": live.get("ship_state_label"),
            "cooling": on("current_fsd_cooldown"), "locked": on("current_fsd_mass_locked"),
            "danger": bool(flags & IN_DANGER) or on("current_interdicted"), "interdicted": on("current_interdicted"),
            "hot": on("current_overheating"), "low_fuel": on("current_low_fuel"),
            "lit": {
                "gear": on("current_landing_gear_down"), "hardpoints": on("current_hardpoints_deployed"),
                "scoop": on("current_cargo_scoop_deployed"), "lights": bool(flags & LIGHTS_ON),
                "flight_assist": not on("current_flight_assist_off"), "silent_running": on("current_silent_running"),
                "night_vision": on("current_night_vision"), "analysis_mode": on("current_analysis_mode"),
                "supercruise": bool(flags & 0x10), "drive_assist": on("current_srv_drive_assist"),
                "handbrake": on("current_srv_handbrake"), "turret": on("current_srv_turret"),
                "fss": int(getattr(self, "current_gui_focus", 0) or 0) == 9,
            },
        }

    def _pocket_weapons(self, symbol):
        """What's on your ship's hardpoints, by her last Loadout: the slot, the weapon's name and how it's drawn.
        Nothing when that Loadout was another ship's."""
        loadout = (getattr(self, "engineer_materials", None) or {}).get("ship_loadout") or {}
        if not symbol or _text(loadout.get("Ship")).casefold() != symbol:
            return []
        found = []
        for row in loadout.get("Modules") or ():
            slot, item = _text(row.get("Slot")), WEAPON_FIT.sub("", _text(row.get("Item")).casefold())
            if WEAPON_SLOT.match(slot) and item.startswith("hpt_"):
                name, kind = next(((name, kind) for part, name, kind in WEAPONS if part in item), ("Weapon", "cannon"))
                found.append({"slot": slot, "name": name, "kind": kind})
        return found

    def _pocket_body(self):
        """What the scan said of the world you're at; {} before it's scanned."""
        item = (getattr(self, "scan_items_by_id", None) or {}).get(getattr(self, "current_body_id", None))
        item = item if isinstance(item, dict) else {}
        # "thin carbon dioxide", from the scan's words or its type (CarbonDioxide).
        air = re.sub(r"\s*atmosphere$", "", _text(item.get("atmosphere")), flags=re.I) or \
            re.sub(r"(?<=[a-z])(?=[A-Z])", " ", _text(item.get("atmosphere_type"))).lower()
        pressure = _num(item.get("surface_pressure"))
        return {
            "class": _text(item.get("planet_class") or item.get("class")),
            "gravity_g": _num(item.get("gravity_g")),
            "atmosphere": "" if air.casefold() in ("none", "no") else air, "volcanism": None if item.get("volcanism") is None else "" if _text(item["volcanism"]).casefold().startswith(("none", "no ")) else _text(item["volcanism"]),
            # The journal's pascals as atmospheres.
            "pressure_atm": round(pressure / 101325.0, 4) if pressure is not None else None,
            "temperature_k": _num(item.get("surface_temp")), "footfall": bool(item.get("first_footfall")),
        }

    # -- on foot -------------------------------------------------------------------------------------
    def _pocket_foot(self):
        companion = getattr(self, "companion_state", None) or {}
        ground = (getattr(self, "operational_state", None) or {}).get("ground") or {}
        kit = companion.get("odyssey_loadout") or {}
        flags, flags2 = (int(getattr(self, name, 0) or 0) for name in ("current_status_flags", "current_status_flags2"))
        on = lambda name: bool(getattr(self, name, False))
        kept = getattr(self, "_pocket_kept", None) or {}
        here = on("current_on_foot")
        inside = bool(flags2 & 0x6008) or on("current_docked")
        body = self._pocket_body()
        warning = next((word for name, word in (("current_suit_very_cold", "Very cold"), ("current_suit_very_hot", "Very hot"),
                                                ("current_suit_cold", "Cold"), ("current_suit_hot", "Hot")) if on(name)), "")
        answer = {
            "out": here, "inside": inside,
            "suit": {"name": _text(kit.get("suit")), "grade": kit.get("grade"), "loadout": _text(kit.get("loadout")),
                     "mods": list(kit.get("suit_mods") or ())[:4],
                     "weapons": [{key: row.get(key) for key in ("slot", "name", "grade")} for row in kit.get("weapons") or ()][:3]}
            if kit else None,
            "hand": _text(ground.get("selected_weapon")) if here else "",
            "pack": [row for row in (companion.get("odyssey_backpack") or {}).get("consumables") or () if row.get("count")][:6],
            "shield": kept.get("suit_shield") if here else None,
            "torch": bool(flags & LIGHTS_ON) if here else False, "night_vision": on("current_night_vision") if here else False,
            "health": ground.get("health_percent") if here else None, "oxygen": ground.get("oxygen_percent") if here else None,
            "temperature_k": ground.get("temperature_k") if here else None, "warning": warning,
            "low_oxygen": on("current_suit_low_oxygen"), "low_health": on("current_suit_low_health"),
            "gravity_g": ground.get("gravity_g") if here and ground.get("gravity_g") is not None else body["gravity_g"],
            "breathable": bool(flags2 & BREATHABLE) if here else None, "body": body,
            "carrying": self._pocket_carrying(companion),
            "port": self._pocket_port() if inside else None,
        }
        if not inside:
            answer.update(self._pocket_samples(kept, body))
            answer["target"] = self._pocket_target(getattr(self, "_planetary_plane", None))
        return answer

    def _pocket_target(self, plane=None):
        """Your planet waypoint, when it's on this world: how far, which way, about when you'd be there at this pace, and
        with ``plane`` its place on the on-foot map."""
        try:
            solution = self._ground_target_solution() if getattr(self, "target_latlon_active", False) else None
        except Exception:
            solution = None
        if not solution or solution.get("state") != "OK":
            return None
        lat, lon = _num(getattr(self, "target_lat", None)), _num(getattr(self, "target_lon", None))
        rate = self.__dict__.setdefault("_pocket_closing", Closing())
        _mps, eta = rate.read((lat, lon, _text(getattr(self, "current_body_name", ""))), solution["distance_m"], time.monotonic())
        return {"label": _text(getattr(self, "ground_target_label", "")) or "Your target",
                "distance_m": round(solution["distance_m"]), "bearing": round(solution["bearing"], 1),
                "turn": solution.get("heading_delta"), "lat": lat, "lon": lon, "eta_s": eta,
                "at": plane((lat, lon)) if plane is not None and lat is not None and lon is not None else None}

    def _pocket_carrying(self, companion):
        """The organic data aboard: what it sells for, and what was logged on this world."""
        from voidcompass.exploration import bio_values
        engine = getattr(self, "specialist_engine", None)
        current = (engine.exobiology_snapshot() if engine is not None else {}).get("current_map") or {}
        body = _text(getattr(self, "current_body_name", ""))
        rows = []
        if body and _text(current.get("body")).casefold() == body.casefold():
            done = sorted((row for row in (current.get("completed") or {}).values() if isinstance(row, dict)),
                          key=lambda row: -(row.get("last_completed_ts") or 0))
            rows = [{"name": _text(row.get("species") or row.get("genus")), "value": self._pocket_bio_value(bio_values, row.get("species"))}
                    for row in done[:6]]
        return {"total": companion_features.unsold_bio_value(companion),
                "samples": int(companion.get("unsold_bio_samples") or 0), "here": rows}

    def _pocket_bio_value(self, bio_values, species):
        """What this species sells for here: five times over on a world nobody had set foot on."""
        base = int(bio_values.species_value(species) or 0)
        return base * 5 if base and self._pocket_body()["footfall"] else base

    def _pocket_samples(self, kept, body):
        """The species being sampled and the ground round you, in metres, from the Planetary page's own map."""
        from voidcompass.exploration import bio_values
        plane = self._planetary_map() or {}
        frame = getattr(self, "_planetary_plane", None)
        engine = getattr(self, "specialist_engine", None)
        sampling = (engine.exobiology_snapshot() if engine is not None else {}).get("sampling") or None
        ship = (plane.get("ship") or {}).get("at")
        left = kept.get("left")
        home = None
        if left and frame is not None and (not left["body"] or left["body"].casefold() == _text(getattr(self, "current_body_name", "")).casefold()):
            home = {"at": frame((left["lat"], left["lon"])), "name": left["name"], "ship": False}
        elif ship:
            craft = getattr(self, "cmdr_ship", None) or {}
            home = {"at": ship, "name": _text(craft.get("ship_name")) or ship_name(craft.get("ship"), craft.get("ship_localised")) or "Your ship", "ship": True}
        answer = {"you": plane.get("you"), "home": home, "trail": (plane.get("trail") or [])[-120:], "sample": None,
                  "radius": _num(getattr(self, "current_planet_radius", None))}
        here = []
        from voidcompass.exploration.survey_model import PREDICTED_KINDS
        try:
            world = (self._planetary_exobiology() or {}).get("here") or {}
            answer["signals"], answer["logged"] = int(world.get("bio_count") or 0), int(world.get("complete") or 0)
            here = world.get("rows") or []
        except Exception:
            logging.debug("Pocket Deck: the world's biology skipped", exc_info=True)
        # Not logged here yet, the most valuable first: the species once it's been seen, else the genus's best.
        answer["left"] = sorted(({"name": row["name"], "value": row.get("value") or row.get("max_value") or 0,
                                  "sure": row["kind"] not in PREDICTED_KINDS}
                                 for row in here if row["kind"] != "complete"), key=lambda row: -row["value"])[:6]
        if sampling:
            group = str(sampling.get("sample_group") or "")
            variant = _text(sampling.get("variant"))
            answer["sample"] = {
                "species": _text(sampling.get("species") or sampling.get("genus")), "genus": _text(sampling.get("genus")),
                "colour": variant.split(" - ")[-1] if " - " in variant else "", "progress": int(sampling.get("progress") or 0),
                "colony_m": _num(sampling.get("colony_m")), "footfall": body["footfall"],
                "value": self._pocket_bio_value(bio_values, sampling.get("species")),
                "taken": sorted(({"n": int(pin.get("progress") or 0), "at": pin["at"]} for pin in plane.get("pins") or ()
                                 if pin["kind"] == "organic_sample" and pin["group"] == group), key=lambda row: row["n"]),
            }
        return answer

    # -- the Rhino, or another SRV -------------------------------------------------------------------
    def _pocket_ground(self):
        mining = self.features.of("mining")
        vehicle = _text(getattr(self, "current_vehicle_name", "")).casefold() or "rhino"
        inside = self._pocket_vehicle() == "srv"
        hull = _num(getattr(self, "current_srv_hull_percent", None))
        fuel = self._surface_fuel_percent() if inside and hasattr(self, "_surface_fuel_percent") else None
        answer = {"vehicle": vehicle if inside else "rhino", "inside": inside, "hull": round(hull) if hull is not None else None,
                  "fuel_percent": fuel, "fuel_t": _num(getattr(self, "current_surface_fuel_reservoir", None)) if inside else None,
                  "body": self._pocket_body()}
        rigs = mining.api_rigs() if hasattr(mining, "api_rigs") else {}
        answer["holds"] = {row["name"]: {key: row.get(key) for key in ("used", "capacity", "partial")} for row in (rigs or {}).get("holds") or ()}
        answer["aboard"] = (rigs or {}).get("aboard")
        if inside and vehicle == "rhino" and hasattr(mining, "_rhino_ship_now"):
            answer["ship"] = mining._rhino_ship_now()
        place = mining._rig_place() if hasattr(mining, "_rig_place") else None
        surface = mining._surface_map_model(force=True) if place else None
        answer["on_surface"] = place is not None
        if surface:
            slots = {row.get("slot"): row for row in (rigs or {}).get("rigs") or ()}
            spot = surface.get("next_spot")
            answer.update({
                "you": surface.get("you"), "home": surface.get("ship"), "spacing_m": surface.get("spacing_m"),
                "rigs": [{"n": row["slot"], "at": row["at"], "commodity": row.get("commodity") or "", "tonnes": row.get("tonnes") or 0,
                          **{key: (slots.get(row["slot"]) or {}).get(key) for key in ("fill_s", "ready_s", "ready", "here", "collecting", "haul")}}
                         for row in surface.get("rigs") or ()],
                "order": surface.get("order") or [],
                "spot": {"at": spot["at"], "here": bool(spot.get("here")), "distance": spot.get("distance")} if spot and spot.get("at") else None,
                "full": (surface.get("radar") or {}).get("state") == "full",
                "deposits": [{"at": row["at"], "commodity": row.get("commodity") or "", "depleted": bool(row.get("depleted"))}
                             for row in (surface.get("deposits") or ())[:12]],
                "sites": [{"at": row["at"], "label": row.get("label")} for row in (surface.get("sites") or ())[:8]],
                "target": surface.get("target"),
            })
            craft = getattr(self, "cmdr_ship", None) or {}
            answer["home_name"] = _text(craft.get("ship_name")) or ship_name(craft.get("ship"), craft.get("ship_localised")) or "Your ship"
        store = mining.rig_store() if hasattr(mining, "rig_store") else None
        answer["per_visit"] = store.tonnes_per_visit()[0] if store is not None else None
        answer["learnt_s"] = store.ready_s() if store is not None else None
        since = getattr(mining, "_rhino_run_started", None)
        if store is not None and place and since and inside:
            total, taken = mining._rhino_gave(place[0], place[1], since)
            minutes = max(0.0, (time.time() - float(since)) / 60)
            answer["run"] = {"minutes": round(minutes), "tonnes": total, "rate": round(total / minutes * 60) if total and minutes >= 5 else None,
                             "taken": [{"name": name, "t": tonnes} for name, tonnes in sorted(taken.items(), key=lambda pair: -pair[1]) if tonnes]}
        return answer

    # -- asteroid mining -----------------------------------------------------------------------------
    def _pocket_rock(self, prospect=None):
        """``prospect``: a rock to answer for instead of the last one prospected (the run's own record of it)."""
        from voidcompass.mining.specialist_engine import material_key
        from voidcompass.overlays.prospector_hud import _mat_name, build_prospector_model
        engine = getattr(self, "specialist_engine", None)
        kept = engine.mining_session() if engine is not None and hasattr(engine, "mining_session") else None
        session = (kept or {}).get("session") or {}
        if str(session.get("mode") or "") == "surface":
            session = {}
        plan = session.get("plan") or (kept or {}).get("plan") or {}
        target, least = _text(plan.get("target_material")), _num(plan.get("minimum_percent"))
        prospect = prospect or getattr(self, "_hud_prospect", None)
        rock = build_prospector_model(prospect["raw"], prospect["refined"]) if prospect else None
        if rock and target:
            # What you're after is found however the journal names it: "Low Temp. Diamonds", or in your game's language.
            mine = {_mat_name(item) for item in prospect["raw"].get("Materials") or () if isinstance(item, dict)
                    and material_key(target) in {material_key(item.get("Name")), material_key(item.get("Name_Localised"))}}
            for row in rock["materials"]:
                row["name"] = target if row["name"] in mine else row["name"]
        mining = self.features.of("mining")
        prices, haul, limpets = {}, [], None
        try:
            prices = mining._rhino_prices()
            haul, limpets = mining._mining_haul((mining._mining_income() or {}).get("prices") or {})
        except Exception:
            logging.debug("Pocket Deck: the haul skipped", exc_info=True)
        if not limpets and not getattr(self, "last_cargo_event_ts", 0):
            limpets = None   # Elite hasn't said what's aboard yet: not "none left"
        # What you're after: the plan's material, else the best seller in this rock.
        best = max((row["name"] for row in (rock or {}).get("materials") or ()), key=lambda name: prices.get(name, 0), default="")
        wanted = target or best
        # 6.0.2: the figure is the rock you've just prospected. What you're after leads it when it's in there; when it isn't
        # (a core's own material never is), the best seller in it does, and the call still goes by what you're after.
        lead = best if rock and target and target not in {row["name"] for row in rock["materials"]} else wanted
        answer = {
            "active": bool(session), "target": target, "wanted": wanted, "lead": lead, "least": least if target else None,
            "rock": None, "seed": 0, "limpets": limpets, "minutes": round(_num(session.get("duration_s") or 0) / 60),
            "refined": int(session.get("refined_t") or 0),
            # A rate only once a run is long enough to have one.
            "rate": _num(session.get("tons_per_hour")) if (_num(session.get("duration_s")) or 0) >= 300 else None,
            "haul": [{"name": row["name"], "t": row["ship"], "value": row["value"], "source": row["source"]}
                     for row in haul if row["ship"] and row["mined"]][:6],
            "rocks": [], "hotspots": [],
        }
        answer["worth"] = sum(row["value"] for row in answer["haul"])
        answer["worth_from"] = "yours" if answer["haul"] and all(row["source"] == "yours" for row in answer["haul"]) else "typical"
        if rock:
            answer["seed"] = int(session.get("asteroids_prospected") or 1)
            answer["rock"] = {"content": rock["content_label"], "core": rock["core_material"] or "", "remaining": rock["remaining"],
                              "ores": [[row["name"], row["proportion"]] for row in rock["materials"]][:12],
                              "refined": rock["refined_total"]}
        key = material_key(wanted)
        for row in (session.get("prospect_log") or [])[-14:]:
            share = next((item.get("percent") for item in row.get("materials") or () if material_key(item.get("name")) == key), None)
            # The run's own sum knows it by its symbol too.
            share = (row.get("target_pct") if target and not row.get("motherlode") else 0) if share is None else share
            answer["rocks"].append(round(float(share or 0), 1))
        ring = _text(getattr(self, "current_local_space_name", "")) or _text(getattr(self, "current_body_name", ""))
        for scan in (kept or {}).get("ring_scans") or ():
            if ring and _text(scan.get("body")).casefold() == ring.casefold():
                answer["hotspots"] = [{"name": _text(row.get("name")), "count": int(row.get("count") or 0)} for row in scan.get("signals") or ()][:6]
                break
        return answer

    # -- flight --------------------------------------------------------------------------------------
    def _pocket_fly(self):
        """The middle changes with what you're doing: docked, in a fight, over a planet, on a route, or none of them.
        The route comes every time, since the jump is drawn over any of them."""
        flags = int(getattr(self, "current_status_flags", 0) or 0)
        target = getattr(self, "_hud_target", None)
        fighting = bool(target) and (bool(flags & IN_DANGER) or bool(getattr(self, "current_hardpoints_deployed", False)))
        route = self._pocket_route()
        kept = getattr(self, "_pocket_kept", None) or {}
        if getattr(self, "current_docked", False):
            mode = "port"
        elif fighting or flags & IN_DANGER:
            mode = "fight"
        elif getattr(self, "on_planet", False):
            mode = "world"
        else:
            mode = "route" if route and route["jumps"] else "space"
        answer = {"mode": mode, "route": route, "here": self._pocket_here(), "timing": self._pocket_jump_times()}
        if mode == "port":
            answer["port"] = self._pocket_port()
        elif mode == "fight":
            answer["fight"] = self._pocket_fight(target, kept)
        elif mode == "world":
            answer["world"] = self._pocket_world()
        elif mode == "space":
            survey = self._hud_survey_model(focus=False) or {}
            answer["space"] = {"scanned": int(survey.get("scanned") or 0), "total": int(survey.get("total") or 0),
                               "known": bool(survey.get("total_known"))}
        return answer

    def _pocket_jump_times(self):
        """How long your own jumps take, once the jump clock has learnt them (jump_clock.py)."""
        try:
            clock = self._jump_clock()
            from voidcompass.dashboard import jump_clock
            charge, tunnel = clock.charge_expected("hyperspace"), clock.expected("hyperspace", "tunnel")
            return {"charge_s": round(charge, 1) if charge else None,
                    "tunnel_s": round(tunnel - jump_clock.COUNTDOWN_S, 1) if tunnel else None}
        except Exception:
            return {}

    def _pocket_here(self):
        """The system you're in: its star, who runs it and how it's policed."""
        status, facts = self._html_system_status() or {}, self._html_system_facts() or {}
        star = facts.get("star") or None
        name = _text(getattr(self, "current_sys", ""))
        # The route says what the star here is before it's been scanned.
        said = next((_text(row.get("StarClass")).upper() for row in getattr(self, "nav_route_entries", None) or ()
                     if isinstance(row, dict) and _text(row.get("StarSystem")).casefold() == name.casefold()), "")
        if said and name and (star or {}).get("class") != said:
            star = {"class": said, "label": star_type_label(said, said), "scoopable": is_scoopable(said)}
        return {"system": name, "star": star,
                "security": _text(status.get("security")), "faction": _text(status.get("controlling")),
                "allegiance": stations.allegiance(status.get("allegiance")), "government": _text(status.get("government")),
                "economy": _text(status.get("economy")), "population": facts.get("population")}

    def _pocket_route(self):
        """The plotted route from the stop before you: where the stars are, and about what each jump takes."""
        rows = [row for row in getattr(self, "nav_route_entries", None) or () if isinstance(row, dict) and row.get("StarSystem")]
        current = _text(getattr(self, "current_sys", "")).casefold()
        index = next((i for i, row in enumerate(rows) if str(row["StarSystem"]).casefold() == current), None)
        if len(rows) < 2 or index is None:
            return None
        model = samples = None
        fuel = _num(getattr(self, "current_fuel_main", None))
        mass = 0.0
        try:
            from voidcompass.outrider import fsd
            loadout = (getattr(self, "companion_state", None) or {}).get("loadout") or {}
            if loadout.get("Modules") and fuel is not None:
                figures = fsd.fleet_figures(loadout)
                samples = (getattr(self, "_fuel_samples", None) or {}).get(str(loadout.get("ShipID") or "")) or []
                model = fsd.fuel_model({key: figures.get(key) for key in ("unladen", "max_range", "booster_ly", "fsd", "max_fuel")}, samples)
                cargo = sum(int(row.get("count") or row.get("Count") or 0) for row in getattr(self, "current_cargo_inventory", None) or ()
                            if isinstance(row, dict))
                mass = (model["unladen"] if model else 0.0) + cargo
        except Exception:
            model = None
        stops, left, total = [], fuel, 0.0
        for at in range(max(0, index - 1), len(rows)):
            row = rows[at]
            spot = [_num(value) for value in row.get("StarPos") or ()]
            spot = spot if len(spot) == 3 and None not in spot else None
            before = [_num(value) for value in rows[at - 1].get("StarPos") or ()] if at else []
            hop = math.dist(before, spot) if spot and len(before) == 3 and None not in before else None
            star = _text(row.get("StarClass")).upper()
            stop = {"name": _text(row["StarSystem"]), "star": star, "scoop": is_scoopable(star), "at": spot,
                    "ly": round(hop, 1) if hop is not None else None, "here": at == index}
            if at > index:
                total += hop or 0.0
                if model and left is not None and hop is not None:
                    try:
                        uses = fsd.hop_fuel(model, hop, mass + max(0.0, left))
                    except Exception:
                        uses = None
                    stop["uses"] = round(uses, 1) if uses else None
                    left = left - uses if uses else None
                else:
                    left = None
            if at <= index + ROUTE_STOPS:
                stops.append(stop)
        ahead = rows[index + 1:]
        fuel_own = {}
        try:
            fuel_own = ((self._status_tiles() or {}).get("fuel") or {}) if hasattr(self, "_status_tiles") else {}
        except Exception:
            fuel_own = {}
        tank = (fuel_own.get("own") or {}).get("jumps", fuel_own.get("jumps"))
        scoops = [is_scoopable(_text(row.get("StarClass")).upper()) for row in ahead]
        return {"stops": stops, "at": next((i for i, stop in enumerate(stops) if stop["here"]), 0), "jumps": len(ahead),
                "all": len(rows) - 1, "done": index, "ly": round(total), "final": _text(rows[-1]["StarSystem"]),
                "scoops": sum(1 for value in scoops if value), "to_scoop": next((i + 1 for i, value in enumerate(scoops) if value), None),
                "fuel_left": round(left, 1) if left is not None and ahead else None, "tank_jumps": tank}

    def _pocket_world(self):
        """Coming down to a planet, or flying over one: how high, where to, and what the scan said."""
        body = self._pocket_body()
        answer = {"body": _text(getattr(self, "current_body_name", "")), "facts": body,
                  "altitude_m": _num(getattr(self, "current_altitude_m", None)), "landed": bool(getattr(self, "current_landed", False)),
                  "glide": bool(getattr(self, "current_glide_mode", False)), "target": self._pocket_target(),
                  "destination": _text(getattr(self, "current_destination", "")), "survey": None}
        try:
            world = (self._planetary_exobiology() or {}).get("here") or {}
            if world.get("bio_count"):
                answer["survey"] = {"signals": int(world["bio_count"]), "logged": int(world.get("complete") or 0),
                                    "best": int(world.get("max_value") or 0)}
        except Exception:
            logging.debug("Pocket Deck: the world's biology skipped", exc_info=True)
        return answer

    def _pocket_fight(self, target, kept):
        from voidcompass.overlays.hud_pages import LAW, target_wanted
        engine = getattr(self, "specialist_engine", None)
        session = (engine.combat_snapshot() or {}).get("session") if engine is not None and hasattr(engine, "combat_snapshot") else None
        answer = {"target": None, "marks": [[_clock_seconds(at), percent] for at, percent in kept.get("hull_marks") or ()],
                  "session": {key: int(session.get(key) or 0) for key in ("kills", "bounty_cr", "bond_cr")}
                  if session and session.get("active") else None}
        if target:
            # The local bounty, or since Law & Disorder the global one (hud_pages.combat_page).
            bounty = next((target[key] for key in ("bounty", "global_bounty") if (target.get(key) or 0) > 0), None)
            answer["target"] = {"pilot": _text(target.get("pilot")), "ship": _text(target.get("ship")), "symbol": _text(target.get("symbol")),
                                "rank": _text(target.get("rank")), "shields": target.get("shields"), "hull": target.get("hull"),
                                "faction": _text(target.get("faction")), "legal": _text(target.get("legal_status")),
                                "wanted": target_wanted(target), "bounty": bounty, "unconfirmed": target.get("unconfirmed_bounty"),
                                "subsystem": _text(target.get("subsystem")), "subsystem_health": target.get("subsystem_health"),
                                "stage": int(target.get("stage") or 0),
                                # The rest of what the law says of them (5.8.9): what's confirmed, and what isn't yet.
                                "law": [{"name": label.capitalize(), "cr": int(target[key]), "bounty": "BOUNTY" in label}
                                        for key, label in LAW if (target.get(key) or 0) > 0 and target[key] != bounty]}
        return answer

    def _pocket_port(self):
        """The station you're at: what it does, whose it is, what you could do there."""
        from voidcompass.overlays.station_info_hud import build_station_model
        if not getattr(self, "current_docked", False):
            return None
        model = build_station_model(self)
        rows = [*model["core_services"], *model["exploration_services"]]
        services = {row["label"].title().replace(" & ", " and "): bool(row["available"]) for row in rows}
        services.update({label.title(): True for label in model["special_services"]})
        station, system = _text(getattr(self, "current_station_name", "")), _text(getattr(self, "current_sys", ""))
        missions = [row for row in ((getattr(self, "companion_state", None) or {}).get("missions") or {}).values()
                    if isinstance(row, dict) and _text(row.get("destination_station")).casefold() == station.casefold()
                    and _text(row.get("destination_system")).casefold() in ("", system.casefold())] if station else []
        faction, kind = getattr(self, "current_station_faction", None) or {}, stations.station_kind(stations.type_now(self))
        return {"name": stations.station_name(station), "system": system, "type": kind[:1].upper() + kind[1:], "pads": model["pads"],
                "state": stations.station_state(getattr(self, "current_station_state", "")),
                "distance": model["distance"], "services": services, "faction": _text(faction.get("name")),
                "government": _text(getattr(self, "current_station_government", "")), "allegiance": stations.allegiance(getattr(self, "current_station_allegiance", "")),
                "economy": model["economies"],
                "own": bool(model["is_personal_carrier"]), "missions": len(missions),
                "to_sell": [{"label": "Cartographic data" if row["label"] == "EXPLORATION" else "Organic data", "value": row["value"],
                             "cr": row["cr"], "here": bool(row["available"])} for row in model["data_rows"]]}

    # -- the survey ----------------------------------------------------------------------------------
    def _pocket_survey(self):
        """The system you're in with the Survey overlay's own facts, so the two always say the same; and who lives there, what
        others found there, and what you're carrying."""
        companion, sampling = getattr(self, "companion_state", None) or {}, getattr(self, "bio_sampling", None) or {}
        return {**self._hud_facts_survey(False), "label": SCANNERS.get(int(getattr(self, "current_gui_focus", 0) or 0), ""), "ground": self._survey_on_ground(),
                "sampling": {name: sampling.get(name) for name in ("genus", "species", "progress", "body")} if sampling else None,
                "here": self._pocket_here(), "facts": self._html_system_facts() or {}, "sites": self._html_system_sites() or {},
                "unsold": {"carto": int(companion.get("unsold_exploration_cr") or 0), "bio": companion_features.unsold_bio_value(companion),
                           "samples": int(companion.get("unsold_bio_samples") or 0)}}


def _clock_seconds(ts):
    try:
        return datetime.fromtimestamp(float(ts)).strftime("%H:%M:%S")
    except (TypeError, ValueError, OSError, OverflowError):
        return ""
