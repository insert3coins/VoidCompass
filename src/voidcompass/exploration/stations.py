"""What kind of place a station is: the journal's StationType, made certain and put into words.

Elite writes SurfaceStation for places it has no better word for, and most of those are out in space: a starport that's still
being built, a Stronghold Carrier, the colonisation ships. Their signal says what they are, so it's asked first."""
from __future__ import annotations

import re

from voidcompass.outrider import pads

# As you'd say it in the middle of a sentence. The Navigation HUD, Pocket Deck, Station Information and the companions all
# say it this way.
STATION_KINDS = {
    "coriolis": "Coriolis starport", "orbis": "Orbis starport", "ocellus": "Ocellus starport",
    "bernal": "Ocellus starport", "dodec": "Dodec starport", "outpost": "outpost", "asteroidbase": "asteroid base",
    "megaship": "megaship", "fleetcarrier": "fleet carrier", "squadroncarrier": "squadron carrier", "craterport": "planetary port",
    "crateroutpost": "planetary outpost", "surfacestation": "planetary port", "onfootsettlement": "settlement",
    "planetaryconstructiondepot": "planetary construction site", "spaceconstructiondepot": "orbital construction site",
    "colonisationship": "colonisation ship",
}
# The StationType docking gives for each station signal, as journals pair them (an Orbis has two signals).
SIGNAL_STATIONS = {
    "StationCoriolis": "Coriolis", "StationONeilOrbis": "Orbis", "StationONeilCylinder": "Orbis", "StationBernalSphere": "Ocellus",
    "StationAsteroid": "AsteroidBase", "StationDodec": "Dodec", "StationMegaShip": "MegaShip",
}
# StationState, when it's one worth saying.
STATES = {"construction": "still being built", "underrepairs": "under repair", "damaged": "damaged", "abandoned": "abandoned", "underattack": "under attack"}
COLONISATION_SHIP = "System Colonisation Ship"


def _key(value):
    return re.sub(r"[\s_]", "", str(value or "")).casefold()


def allegiance(value):
    """Who a place answers to, in words: Elite runs one of them together ("PilotsFederation")."""
    text = str(value or "").strip()
    return "Pilots' Federation" if text == "PilotsFederation" else text


def station_kind(station_type):
    """"Orbis starport" for Orbis; a type not known here as its own words; "" for none."""
    return STATION_KINDS.get(_key(station_type)) or re.sub(r"(?<=[a-z])(?=[A-Z])", " ", str(station_type or "").replace("_", " ")).strip().lower()


def station_state(state):
    """"still being built" for Construction; "" for the ordinary ones."""
    return STATES.get(_key(state), "")


def station_name(name, localised=""):
    """A station's name as it's shown: a colonisation ship's comes as one of the game's own keys."""
    name, localised = str(name or "").strip(), str(localised or "").strip()
    if not name.startswith("$"):
        return name
    return localised or (COLONISATION_SHIP if name.startswith(pads.COLONISATION_SHIP_NAME) else name.strip("$;").split(":")[0].replace("_", " "))


def true_type(station_type, name="", market_id=None, contacts=None):
    """The StationType, with SurfaceStation made certain where it can be. ``contacts``: the system's ContactLedger."""
    said = str(station_type or "").strip()
    if _key(said) != "surfacestation":
        return said
    # A colonisation ship first: its signal only says megaship, and its pads are known.
    if pads.layout(said, name, market_id) == "colonisation":
        return "ColonisationShip"
    return (contacts.station_type(name) if contacts is not None and name else "") or said


def type_now(deck):
    """The type of the station the deck is docked at."""
    return true_type(getattr(deck, "current_station_type", ""), getattr(deck, "current_station_name", ""), getattr(deck, "current_station_market_id", None),
                     getattr(deck, "contact_ledger", None))
