"""What the Navigation HUD shows (6.0.1): the moment you're in, and the sums behind its facts.

One HUD, one moment at a time: a hologram, one big number, one line that says what to do and two rows of facts. Which page
you're on is hud_pages' choice (follow the game, or the one you picked); the moment is that page as things stand now:
PLANET is the ground round you on foot, the height on the way down, and the way to your target once you've landed.

Facts only. The page (web/navigation_hud/says.js) puts them into words, counts the clocks down and draws. A reading Elite
hasn't given is None, never a guess, and an estimate says "about" there.
"""
from __future__ import annotations

import re

from voidcompass.exploration.route_stars import is_scoopable

SIZES = ("slim", "standard", "tall")
GLASS = (25, 100)                # how solid what's behind the words is, in percent
GLASS_DEFAULT = 70
# Each size at 100%, before the small text's own widening: how wide, and how tall until the page has measured itself.
# Compact is an overlay's own (core/overlay_registry.SIZE_KEYS): one row, with its list under it. Ticker is GalNet's (6.0.4): one bar,
# as long as you make it (galnet_ticker_hud.ticker_options).
SIZE_BOX = {"slim": (440, 108), "compact": (440, 240), "standard": (500, 344), "tall": (500, 480), "ticker": (860, 40)}
ROUTE_SHOWN_S = 9.0              # a route you've just plotted, laid out in 3D
FOLD_AFTER_S = 45.0              # nothing plotted and nothing going on for this long: slim, when that's switched on
DONE_SHOWN_S = 30.0              # what a system gave you, once there's nothing left to do in it
OPEN_FOR = ("survey", "world", "landed", "foot")   # the moments whose list at Tall is the survey's
TALLEST, TALLEST_SURVEY = 720, 1000                # in design pixels; a system's worlds are all listed, so they get more
LINE_STOPS = 150                 # stops of a route sent whole; a longer one is thinned in the middle

# The moments, and the page each belongs to (the page key's list, and the switches in Overlay Studio).
PAGE_OF = {"cruise": "nav", "quiet": "nav", "route": "nav", "arrival": "nav", "jump": "jump", "survey": "survey",
           "world": "planet", "landed": "planet", "foot": "planet", "port": "station", "docking": "station", "docked": "station",
           "rhino": "rhino", "rock": "mining", "pulled": "combat", "fight": "combat", "carrier": "carrier", "build": "colony",
           "trade": "trade", "trek": "expedition", "power": "powerplay", "galaxy": "nav", "system": "nav", "waiting": ""}
MOMENTS = tuple(PAGE_OF)

# Every state the HUD knows (TacticalHUD._state_text), by the page that has it. A word ending in a space starts a label
# with more after it ("PAD 07 CLEARED").
_BY_PAGE = {
    "jump": ("FSD CHARGE", "HYPER CHARGE", "FSD INJECTION", "FSD INJECTION ", "HYPERSPACE", "JUMPING"),
    "survey": ("FSS", "DSS", "DSS ", "SYSTEM MAP", "ORRERY", "CODEX", "BODY TARGET", "PHENOMENA"),
    "planet": ("ORBITAL APPROACH", "ORBITAL DEPARTURE", "SURFACE APPROACH", "SURFACE DEPARTURE", "SURFACE HOLD", "GLIDE", "LANDED",
               "ONFOOT", "SETTLEMENT", "NOMAD"),
    "station": ("STATION", "STATION VICINITY", "CARRIER VICINITY", "SURFACE STATION", "DOCK ", "PAD ", "DOCKED", "SERVICES", "CARRIER DECK"),
    "rhino": ("RHINO", "SCARAB", "SCORPION", "SRV", "HANDBRAKE", "TURRET VIEW", "DRIVE ASSIST", "SRV THREAT"),
    "mining": ("ASTEROID FIELD",),
    "combat": ("INTERDICTION", "INTERDICTED", "COMBAT", "HEAVY COMBAT", "SIGNAL THREAT", "SIGNAL THREAT ", "CAPITAL SHIP", "UNIDENTIFIED",
               "FIGHTER"),
    "carrier": ("CARRIER PREPARING", "CARRIER LOCKDOWN", "CARRIER TRANSIT", "CARRIER ARRIVAL"),
    "powerplay": ("POWER MAP",),
}
# A craft changing hands goes by the craft. Getting back aboard your ship, or out of anything, says nothing by itself:
# where you are then decides.
_HANDED_OVER = re.compile(r"^(?:BOARDING (?P<on>.+)|(?P<out>.+) (?:DEPLOY|CONTROL)|.+ (?:RECOVERY|DEPART))$")
_CRAFT_PAGE = {"SRV": "rhino", "SCARAB": "rhino", "SCORPION": "rhino", "RHINO": "rhino", "NOMAD": "planet", "FIGHTER": "combat"}
# What cuts in over any moment, and doesn't change it.
CUTS_IN = ("HEAT CRITICAL", "JET CONE DAMAGE", "SYSTEM REBOOT", "AFMU REPAIR", "SUIT ", "EXTREME ", "MULTICREW LINK", "CREW RETURN",
           "TARGET CLEARED")
# Panels: whatever was on before stays.
NO_CHANGE = ("LEFT PANEL", "RIGHT PANEL", "ROLE PANEL", "COMMS")
ARRIVING = ("ARRIVAL",)          # out of witch space; dropping out of supercruise is flying, as it was
MAPS = ("GALAXY MAP", "MAP")
SYSTEM_MAPS = ("SYSTEM MAP", "ORRERY")


def _fits(label, word):
    return label.startswith(word) if word.endswith(" ") else label == word


def page_of_state(label):
    """The page a state belongs to: "nav" for flying, "" for one that changes nothing."""
    label = str(label or "FLIGHT").strip().upper()
    if label in NO_CHANGE or any(_fits(label, word) for word in CUTS_IN):
        return ""
    handed = _HANDED_OVER.match(label)
    if handed:
        return _CRAFT_PAGE.get(handed["on"] or handed["out"] or "", "")
    return next((page for page, words in _BY_PAGE.items() if any(_fits(label, word) for word in words)), "nav")


def hud_size(config):
    value = str((config or {}).get("hud_size") or "standard").casefold()
    return value if value in SIZES else "standard"


def next_size(size):
    """The one after it: slim, standard, tall, then round again."""
    return SIZES[(SIZES.index(size) + 1) % len(SIZES)]


def hud_glass(config):
    """How solid the HUD's background is, in percent."""
    try:
        value = int(float((config or {}).get("hud_glass", GLASS_DEFAULT)))
    except (TypeError, ValueError):
        value = GLASS_DEFAULT
    return max(GLASS[0], min(GLASS[1], value))


def moment_of(page, state, facts, held=False):
    """The page as things stand now. ``state`` is the HUD's own (label, motion); ``facts`` what hud_pages chose by, and
    ``route`` (there's one to follow), ``plotted`` (just now, or you asked to see it), ``scooping``, ``on_foot``, ``after_life``.
    Elite's galaxy map and its system map (or orrery) have moments of their own, whatever the page, unless you've ``held`` one."""
    label = str((state or {}).get("label") or "").upper()
    facts = facts or {}
    if not held and label in MAPS:
        return "galaxy"
    if not held and label in SYSTEM_MAPS:
        return "system"
    if page == "combat":
        return "pulled" if label == "INTERDICTION" else "fight"
    if page == "planet":
        return "foot" if facts.get("on_foot") or facts.get("after_life") else "landed" if facts.get("landed") else "world"
    if page == "station":
        return "port" if facts.get("on_foot") else "docked" if facts.get("docked") else "docking"
    if page == "nav":
        if facts.get("jumping"):
            return "jump"
        if label in ARRIVING or facts.get("scooping"):
            return "arrival"
        if facts.get("route") and (facts.get("plotted") or label in MAPS):
            return "route"
        return "cruise" if facts.get("route") else "quiet"
    return {"jump": "jump", "survey": "survey", "rhino": "rhino", "mining": "rock", "colony": "build", "carrier": "carrier",
            "trade": "trade", "expedition": "trek", "powerplay": "power"}.get(page, "quiet")


# -- the way ahead -------------------------------------------------------------------------------------------------------
def _spot(value):
    """[x, y, z] from the journal's list or a waypoint's {x, y, z}."""
    if isinstance(value, dict):
        value = (value.get("x"), value.get("y"), value.get("z"))
    try:
        spot = [round(float(part), 2) for part in value or ()]
    except (TypeError, ValueError):
        return None
    return spot if len(spot) == 3 else None


def _apart(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** .5 if a and b else None


def way_ahead(entries, waypoints, current, position=None, next_stop=""):
    """The route from where you are, whatever laid it: Elite's own, a plotted one (a neutron route), your own stops, or
    Elite's to the next stop of a longer one and then the rest of that. None when there's nothing ahead.

    ``stops`` runs from the system you're in. Each: name, star (its class, when known), scoop (None: not known), boost (a
    neutron star), stop (one of your own places), ly (from the stop before), jumps (to reach it), at (where it lies) and
    n (how many stops from here)."""
    here_key = str(current or "").strip().casefold()
    entries = [row for row in entries or () if isinstance(row, dict) and row.get("StarSystem")]
    waypoints = [row for row in waypoints or () if isinstance(row, dict) and row.get("name")]
    key = lambda name: str(name or "").strip().casefold()
    here = {"name": str(current or ""), "star": "", "scoop": None, "boost": False, "stop": False, "ly": None, "jumps": 0,
            "at": _spot(position), "n": 0}
    stops, done, kind = [here], 0, ""

    def add(name, star, at, scoop=None, boost=False, own=False, jumps=1):
        star = str(star or "").strip().upper()
        before = stops[-1]["at"]
        hop = _apart(before, at)
        stops.append({"name": str(name), "star": star, "scoop": is_scoopable(star) if star else scoop, "boost": bool(boost or star == "N"),
                      "stop": bool(own and not star), "ly": round(hop, 1) if hop is not None else None, "jumps": max(1, int(jumps or 1)),
                      "at": at, "n": len(stops)})

    index = next((i for i, row in enumerate(entries) if key(row["StarSystem"]) == here_key), None)
    if len(entries) > 1 and (index is None or index < len(entries) - 1):
        kind = "game"
        # A route Elite plotted from somewhere else runs from its first system.
        if index is not None:
            here["star"] = str(entries[index].get("StarClass") or "").strip().upper()
            here["scoop"] = is_scoopable(here["star"]) if here["star"] else None
            here["at"] = _spot(entries[index].get("StarPos")) or here["at"]
            done = index
        for row in entries[(index if index is not None else -1) + 1:]:
            add(row["StarSystem"], row.get("StarClass"), _spot(row.get("StarPos")))
        # Then the rest of the longer route this one is a leg of.
        end = key(entries[-1]["StarSystem"])
        at = next((i for i, row in enumerate(waypoints) if key(row["name"]) == end), None)
        beyond = [row for row in waypoints[at + 1:] if not row.get("visited")] if at is not None else []
        done += sum(1 for row in waypoints[:at] if row.get("visited")) if beyond else 0
    else:
        beyond = [row for row in waypoints if not row.get("visited") and key(row["name"]) != here_key]
        done = sum(1 for row in waypoints if row.get("visited"))
        # Where you're standing may be one of them, not ticked off yet.
        standing = next((row for row in waypoints if key(row["name"]) == here_key), None)
        if standing is not None and standing.get("star_class"):
            here["star"] = str(standing["star_class"]).strip().upper()
            here["scoop"] = is_scoopable(here["star"])
        if next_stop:
            # The order is yours to change: the next one is the manager's say.
            first = next((i for i, row in enumerate(beyond) if key(row["name"]) == key(next_stop)), 0)
            beyond = beyond[first:]
        kind = "plot" if any(row.get("star_class") or row.get("neutron") for row in beyond) else "stops"
    for row in beyond:
        add(row["name"], row.get("star_class") or ("N" if row.get("neutron") else ""), _spot(row.get("coords")), row.get("scoopable"),
            row.get("neutron"), own=True, jumps=row.get("jumps"))
    if len(stops) < 2:
        return None
    ahead = stops[1:]
    known = [stop["ly"] for stop in ahead]
    return {"kind": kind, "stops": stops, "count": len(ahead), "jumps": sum(stop["jumps"] for stop in ahead), "done": done,
            "ly": round(sum(known)) if known and None not in known else None, "final": ahead[-1]["name"],
            "scoops": sum(1 for stop in ahead if stop["scoop"]), "neutron": any(stop["boost"] for stop in ahead),
            "more": bool(beyond and kind == "game")}


def tank_reach(way, model, fuel, other=0.0):
    """How far the tank goes along the route, and where to scoop by then: {reach, fuel_left, scoop_by, sure}.

    ``model`` is fsd.fuel_model's, ``other`` the tonnes aboard that don't burn. ``reach`` is the last stop the tank pays
    for, ``fuel_left`` what's in it there when that's the end, ``scoop_by`` the last star you can scoop at on the way to it
    (0: none). A stop more than one jump away, or one out of range without a boost, ends what can be worked out: ``sure`` is
    then False and nothing past it is claimed. None without your drive's figures."""
    from voidcompass.outrider import fsd
    if not way or not model or not model.get("max_fuel") or not model.get("power") or fuel is None:
        return None
    left, reach, sure = float(fuel), 0, True
    for stop in way["stops"][1:]:
        if stop["ly"] is None or stop["jumps"] > 1:
            sure = False
            break
        need = fsd.hop_fuel(model, stop["ly"], model["unladen"] + left + other)
        if need is None:
            sure = False
            break
        if need > left + 1e-9:
            break
        left -= need
        reach = stop["n"]
    scoops = [stop["n"] for stop in way["stops"][1:reach + 1] if stop["scoop"]]
    return {"reach": reach, "fuel_left": round(left, 1) if reach == way["count"] else None, "scoop_by": scoops[-1] if scoops else 0, "sure": sure}


def thinned(way, most=LINE_STOPS):
    """The route for the page: a very long one keeps its first stops and its last, and an even share of the rest (each
    stop's ``n`` still says which it is)."""
    stops = (way or {}).get("stops") or ()
    if len(stops) <= most:
        return way
    head, last = list(stops[:6]), stops[-1]
    rest = stops[6:-1]
    step = len(rest) / (most - 7)
    return {**way, "stops": [*head, *(rest[int(i * step)] for i in range(most - 7)), last]}


# -- what cuts in ---------------------------------------------------------------------------------------------------------
def alerts(gravity=None, rigs=None, order=None):
    """What can cut in over any moment, from outside the HUD's own state: heavy gravity on the way down, a rig about to be
    lost or ready to collect, and the crew's order for what you're doing."""
    found = []
    if gravity:
        found.append({"kind": "gravity", "body": str(gravity[0] or ""), "g": round(float(gravity[1]), 2)})
    if rigs:
        far = next(iter(rigs.get("too_far") or ()), None)
        if far:
            found.append({"kind": "rig_far", "rig": far["slot"], "m": round(far["distance"])})
        elif rigs.get("ready"):
            found.append({"kind": "rig_ready", "rigs": list(rigs["ready"])})
    if order and order.get("title"):
        found.append({"kind": "order", "officer": str(order.get("officer") or ""), "title": str(order["title"]),
                      "next": str(order.get("next") or ""), "distance": str(order.get("distance") or "")})
    return found
