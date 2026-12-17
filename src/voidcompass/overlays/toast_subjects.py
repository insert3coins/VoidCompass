"""What a notification or an achievement is about (5.9.2), so its card can show the thing itself: the world with the signals, the
plant you left behind, your ship as it's hit, the Coriolis an achievement was for. web/toast/things.js draws them.

A subject is ``{"form": ...}`` and whatever else its form needs, or None when there's nothing to show: the card has a symbol then.
Only what's known is in it. A world you haven't scanned is an outline till its scan comes in, which can be a moment after the
notice, so ``of_notice`` is asked again while the card is up.
"""
from __future__ import annotations

import re

from voidcompass.outrider import codex_bodies
from voidcompass.overlays import hud_survey

# What most notices are about, by their titles. "here" is the world you're at.
_SHIP = {
    "OVERHEATING": "heat", "HEAT DAMAGE": "heat", "UNDER ATTACK": "hit", "SHIELDS RESTORED": "shield", "SHIELDS OFFLINE": "bare",
    "HULL DAMAGE": "hit", "HULL CRITICAL": "hit", "CANOPY BREACHED": "hit", "SYSTEMS SHUTDOWN": "dark", "SELF-DESTRUCT": "heat",
    "DESTRUCTION": "hit", "DANGER": "", "INTERDICTION": "pull", "INTERDICTED": "pull", "INTERDICTION ESCAPED": "",
    "CRIME REPORTED": "wanted", "CRIME CONFIRMED": "wanted", "LEGAL STATUS": "wanted", "LOW FUEL": "", "REBUY NOT COVERED": "", "LOW REBUY COVER": "",
    "DATA AT RISK": "",
}
# Your own ship, whatever you're in yourself.
_YOURS = ("YOUR SHIP'S HERE",)
_FORMS = {
    "TOUCHDOWN": "here", "LIFTOFF": "here", "ON FOOT": "suit", "SUIT TEMPERATURE": "suit", "LOW OXYGEN": "suit", "LOW SUIT HEALTH": "suit",
    "CARRIER JUMPED": "carrier", "CARRIER READY": "carrier", "SIGNAL THREAT": "signal", "FSD SUPERCHARGED": "neutron", "JET CONE DAMAGE": "neutron",
    "CONSTRUCTION COMPLETE": "station", "PLACE MARKED": "mark", "YOU'RE THERE": "mark", "ARRIVED": "mark", "TARGET": "mark", "RHINO SITE": "mark", "SITE SAVED": "mark",
    "MISSION ACCEPTED": "mark", "MISSION COMPLETE": "mark", "MISSION FAILED": "mark", "MISSION ABANDONED": "mark",
    "NEW CARD": "card", "SET COMPLETE": "card", "READY TO ENGINEER": "gem", "WANTED": "gem", "WISHLIST READY": "gem",
    "ROUTE": "route", "RIGS FORGOTTEN": "rig", "RIGS LEFT BEHIND": "rig", "RIGS LOST": "rig", "RIGS IT TAKES": "rig", "RIG PLANNER": "area", "RIG PLAN READY": "area", "RIG PLAN FORGOTTEN": "area",
    "TRACING THE DEPOSIT": "area", "PLANNING CIRCLE": "area", "PLANNING CIRCLE CLEARED": "area", "OUTSIDE THE PLANNING CIRCLE": "area",
    "RHINO SURVEY": "area", "MINED OUT": "ore", "STILL WORKED OUT": "ore", "ALREADY WORKED OUT": "ore", "RECHECK DUE": "ore", "NEW MINING LOCATION": "ore",
}
# The rest of a family by how their titles begin.
_STARTS = (("RIG ", "rig"), ("SURVEY ", "area"), ("DEPOSIT", "ore"))
_CARDS = re.compile(r"^\d+ NEW CARDS$")
_CRAFT = (("rhino", "rhino"), ("scorpion", "scorpion"), ("combat", "scorpion"), ("nomad", "nomad"), ("lander", "nomad"), ("fighter", "fighter"), ("scarab", "scarab"),
          ("testbuggy", "scarab"), ("srv", "scarab"))
# What kind of place, in the words web/assets/holo/words.js knows one by (drawnAs).
_STATIONS = (("fleetcarrier", "Fleet carrier"), ("squadroncarrier", "Squadron carrier"), ("asteroid", "Asteroid base"), ("orbis", "Orbis starport"), ("ocellus", "Ocellus starport"),
             ("bernal", "Ocellus starport"), ("dodec", "Dodec starport"), ("outpost", "Outpost"), ("crater", "Planetary port"), ("surface", "Planetary port"), ("megaship", "Megaship"),
             ("coriolis", "Coriolis starport"))


def _text(value):
    return str(value or "").strip()


# -- the things themselves ---------------------------------------------------------------------------------------------------
def star(kind):
    """A star by its class; None while that isn't known."""
    kind = _text(kind)
    return {"form": "star", "star": kind} if kind else None


def world(item, marks=()):
    """A body from its scan (the app's own record of it), and what's on it: ``marks`` is ((colour, how many), ...)."""
    item = item if isinstance(item, dict) else {}
    if item.get("is_star"):
        return star(item.get("star_type"))
    kind = _text(item.get("planet_class") or item.get("class"))
    return {"form": "world", "class": kind, "known": bool(kind), "name": _text(item.get("name")), "rings": hud_survey.body_rings(item), "air": hud_survey.body_air(item),
            "lava": hud_survey.body_lava(item), "marks": [[tint, min(8, int(count))] for tint, count in marks if count]}


def body(deck, body_id, marks=()):
    """One of this system's bodies by its number: an outline till it's been scanned."""
    item = (getattr(deck, "scan_items_by_id", None) or {}).get(body_id)
    return world(item, marks) if item else {**world({}, marks), "waiting": True}


def here(deck):
    """The world you're at, or your ship before that's been scanned."""
    item = (getattr(deck, "scan_items_by_id", None) or {}).get(getattr(deck, "current_body_id", None))
    return world(item) if item else ship(deck)


def ship(deck, fx="", symbol="", yours=False):
    """Your ship, or the one named, and what's happening to it. From an SRV that's the SRV, but for ``yours``."""
    if not symbol and not yours and any(getattr(deck, name, False) for name in ("current_in_srv",)):
        return {**craft(_text(getattr(deck, "current_vehicle_name", "")) or "srv"), "fx": fx}
    name = _text(symbol or (getattr(deck, "cmdr_ship", None) or {}).get("ship")).casefold()
    return {"form": "ship", "ship": name, "fx": fx} if name else None


def craft(name):
    """An SRV, the Nomad or a fighter, by any of Elite's names for it."""
    key = _text(name).casefold().replace(" ", "")
    return {"form": "craft", "craft": next((kind for part, kind in _CRAFT if part in key), "scarab")}


def life(name):
    """A plant, by its species and colour: "Tubus Cavas - Maroon"."""
    name = _text(name)
    return {"form": "life", "name": name} if name else None


def suit(deck):
    kit = (getattr(deck, "companion_state", None) or {}).get("odyssey_loadout") or {}
    return {"form": "suit", "suit": _text(kit.get("suit"))}


def station(kind="", built=1.0):
    """A station by its StationType; a carrier is one too."""
    key = re.sub(r"[^a-z]", "", _text(kind).casefold())
    name = next((words for part, words in _STATIONS if part in key), "Coriolis starport")
    return {"form": "carrier"} if "carrier" in name else {"form": "station", "type": name, "built": round(max(.05, min(1.0, float(built or 0))), 2)}


def _kinds():
    """Each star's type and world's class by its Codex entry's number (outrider/codex_bodies.py): {number: (form, kind)}."""
    found = {entry: ("star", kind) for kind, entry in codex_bodies.OTHER_STARS.items()}
    found.update({entry: ("star", kind) for kind, entries in codex_bodies.STARS.items() for entry in entries if entry})
    found.update({1102201 + place: ("star", kind) for place, kind in enumerate(codex_bodies.WHITE_DWARFS)})
    found.update({entry: ("world", kind) for kind, entry in codex_bodies.GIANTS.items()})
    found.update({entry: ("world", kind) for kind, entries in codex_bodies.WORLDS.items() for entry in entries if entry})
    found.update({entry: ("world", kind) for kind, pairs in codex_bodies.SOLIDS.items() for pair in pairs for entry in pair if entry})
    return found


CODEX_KINDS = _kinds()


def codex(deck, raw):
    """A Codex entry: the plant, the star or world it's for, or the world it was found on."""
    raw = raw if isinstance(raw, dict) else {}
    name, group = _text(raw.get("Name_Localised")), f"{raw.get('SubCategory')} {raw.get('Category')}".casefold()
    if "organic" in group or "biology" in group and "geolog" not in group:
        return life(name)
    form, kind = CODEX_KINDS.get(raw.get("EntryID")) or ("", "")
    if not form and (named := re.match(r"^\$Codex_Ent_([A-Z]{1,4})_Type", _text(raw.get("Name")))):
        form, kind = "star", named[1]               # one whose number isn't known yet
    if form == "star":
        return star(kind)
    if form == "world":
        # The one whose scan logged it, when that's the last to come in: with its own rings and air.
        seen = _last_scanned(deck) or {}
        return seen if seen.get("class") == kind else {**world({"planet_class": kind}), "name": kind}
    return here(deck)


# -- which one it is ------------------------------------------------------------------------------------------------------------
def _form(deck, form, title=""):
    if form == "here":
        return here(deck)
    if form == "suit":
        return suit(deck)
    if form == "neutron":
        return star(getattr(deck, "star_class", "") or "N")
    if form == "route":
        return {"form": "galaxy"}
    if form == "station":
        return station()
    if form == "rig":
        done, gone = "COLLECTED" in title, re.search(r"LOST|LEFT BEHIND|FORGOTTEN", title)
        return {"form": "rig", "state": "gone" if gone else "far" if "TOO FAR" in title else "full" if done or "READY" in title else "new"}
    if form == "ore":
        return {"form": "ore", "state": "out" if "OUT" in title else "new"}
    return {"form": form}


def of_notice(deck, title, about=None):
    """What a cockpit notification is about. ``about`` is what its sender knew: a subject, {"body": its number, "marks": ...} for
    one of this system's bodies, or False for nothing (a plugin's or a script's own words)."""
    if about is False:
        return None
    if isinstance(about, dict):
        return body(deck, about["body"], about.get("marks") or ()) if "body" in about else about if about.get("form") else None
    title = _text(title).upper()
    if title in _YOURS:
        return ship(deck, yours=True)
    if title in _SHIP:
        return ship(deck, _SHIP[title])
    form = _FORMS.get(title) or ("card" if _CARDS.match(title) else next((form for start, form in _STARTS if title.startswith(start)), None))
    return _form(deck, form, title) if form else None


def _last_scanned(deck):
    """The body that has just been scanned, as itself."""
    items = [item for item in getattr(deck, "scan_items", None) or () if isinstance(item, dict)]
    return world(max(items, key=lambda item: item.get("_ts") or 0)) if items else None


def _last_sample(deck, genus=""):
    """The plant you sampled last, of that genus when it's said."""
    samples = [entry for entry in (getattr(deck, "last_bio_scan", None) or {}).values() if isinstance(entry, dict)]
    names = [_text(entry.get("variant") or entry.get("species")) for entry in reversed(samples)]
    return life(next((name for name in names if name and name.casefold().startswith(genus.casefold())), ""))


def of_achievement(deck, achievement):
    """What an achievement was for, by what earns it (data/achievements.json): the neutron star, the Tubus, the Coriolis."""
    rule = (achievement or {}).get("trigger") or {}
    kind, event, field, value = (_text(rule.get(name)) for name in ("type", "event", "field", "value"))
    category, now_at = _text((achievement or {}).get("category")), star(getattr(deck, "star_class", ""))
    if kind in ("route", "distance", "distance_traveled", "distance_return") or event == "VoidCompassRegionPassport":
        return {"form": "galaxy"}
    if event == "Scan":
        if field == "StarType" and value:
            return star(value)
        if field == "PlanetClass" and value:
            return {**world({"planet_class": value}), "name": value}
        return _last_scanned(deck)
    if event in ("SAAScanComplete", "SAASignalsFound", "FSSBodySignals") and category != "Exobiology":
        return _last_scanned(deck)
    if event in ("FSSDiscoveryScan", "FSSAllBodiesFound", "DiscoveryScan", "ScanBaryCentre", "DataScanned", "FSDTarget"):
        return {"form": "signal"}
    if category == "Exobiology" or event in ("ScanOrganic", "SellOrganicData"):
        # Its own colour, when it's the one you've just sampled.
        return _last_sample(deck, value) or life(value) if field == "Genus" and value else _last_sample(deck) or life("Stratum Tectonicas")
    if event == "CodexEntry":
        return _last_sample(deck) if not value else here(deck)
    if event == "Docked":
        if field == "StationType" and value:
            return station(value)
        return {"form": "carrier"} if "carrier" in _text((achievement or {}).get("title")).casefold() else station(getattr(deck, "current_station_type", ""))
    if event in ("FSDJump", "JetConeBoost", "FuelScoop"):
        return now_at
    if event.startswith("Carrier"):
        return {"form": "carrier"}
    if event.startswith("Colonisation"):
        return station("Coriolis", float(rule.get("target") or 100) / 100 if field == "ConstructionProgress" else 1.0)
    if event in ("LaunchSRV", "DockSRV", "SRVDestroyed"):
        return craft(value or getattr(deck, "_last_surface_vehicle_name", "") or "scarab")
    if event == "Touchdown":
        return here(deck)
    if category == "Mining":
        return {"form": "ore", "state": "new"} if field == "Type" and "Tritium" not in value and value else {"form": "rock"}
    if event in ("MultiSellExplorationData", "SellExplorationData", "MarketSell", "MarketBuy"):
        return {"form": "cans"} if event.startswith("Market") else station(getattr(deck, "current_station_type", ""))
    if event in ("SupercruiseEntry", "EscapeInterdiction", "FSDBoost"):
        return ship(deck)
    return None
