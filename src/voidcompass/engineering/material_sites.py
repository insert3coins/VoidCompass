"""Where materials come from (5.8.7, from a commander's field test): known raw material sites, and which faction
states and allegiances give each High Grade Emission material, so the Materials page can say where to go.

Both are community knowledge, gathered by commanders and reported between 2021 and 2026, and checked by commanders
who went to look (sources are listed in THIRD_PARTY_NOTICES.md). The game can change; the page says to check a site
in game. Positions are the systems' galactic coordinates (EDSM), so a site's distance from you can be worked out.
"""
from __future__ import annotations

import math
import re

# Once there: the game no longer lists these sites in the left panel, so you fly to a spot by its coordinates.
_WRECK = "Map the planet, take the SRV to the wreck and shoot its cargo racks. Log out and in to farm again."
_TREES = ("Shoot the brain trees' pods from the SRV and scoop what falls. Drive on to the next tree: relogging doesn't "
          "bring them back.")


def _shards(material, note=""):
    return (f"Land by the crystals and shoot their tips off from the SRV: every shard is {material}. Drive on to the next "
            f"cluster: relogging doesn't bring them back.{f' {note}' if note else ''}")


_HIP_36601 = (337.8125, 562.96875, -1457.84375)
_OUTOTZ_LS_K = (526.3125, 238.46875, -1613.75)
_CARINAE = (395.5, -126.59375, -44.3125)

# Raw material sites: the system, the body, what kind of site, what it gives, and where on the body when known
# (latitude, longitude: the spots most sources agree on, at most three, the best first).
RAW_SITES = (
    {"system": "Koli Discii", "pos": (108.84375, 83.53125, -58.71875), "body": "C 6 a", "kind": "Crashed Anaconda",
     "materials": ("Antimony", "Ruthenium", "Tellurium", "Tungsten", "Zirconium"), "how": _WRECK},
    {"system": "Orrere", "pos": (68.84375, 48.75, 76.75), "body": "2 b", "kind": "Crashed Anaconda",
     "materials": ("Antimony", "Ruthenium", "Tellurium", "Tungsten", "Zirconium"), "how": _WRECK},
    {"system": "HIP 36601", "pos": _HIP_36601, "body": "C 1 a", "kind": "Crystalline shards",
     "materials": ("Polonium",), "how": _shards("polonium"),
     "points": ((-57.4599, 126.9543), (37.74, 7.40), (-28.25, -2.54))},
    {"system": "HIP 36601", "pos": _HIP_36601, "body": "C 1 d", "kind": "Crystalline shards",
     "materials": ("Ruthenium",), "how": _shards("ruthenium", "The first spot is between mountains: come in low."),
     "points": ((-24.6, 105.35), (-47.48, 133.95), (-51.2639, 14.7291))},
    {"system": "HIP 36601", "pos": _HIP_36601, "body": "C 3 b", "kind": "Crystalline shards",
     "materials": ("Tellurium",), "how": _shards("tellurium"),
     "points": ((67.00, 131.75), (-17.6429, -55.1679), (-37.73, 8.32))},
    {"system": "HIP 36601", "pos": _HIP_36601, "body": "C 5 a", "kind": "Crystalline shards",
     "materials": ("Technetium",), "how": _shards("technetium"),
     "points": ((3.746, 78.68), (3.5500, 111.5415), (-71.13, 116.04))},
    {"system": "Outotz LS-K d8-3", "pos": _OUTOTZ_LS_K, "body": "B 5 a", "kind": "Crystalline shards",
     "materials": ("Yttrium",), "how": _shards("yttrium"), "points": ((-1.9216, -145.7013), (16.7966, -40.1293))},
    {"system": "Outotz LS-K d8-3", "pos": _OUTOTZ_LS_K, "body": "B 5 c", "kind": "Crystalline shards",
     "materials": ("Antimony",), "how": _shards("antimony"), "points": ((-62.4905, 80.2426), (-66.01, 83.66))},
    {"system": "Outotz GZ-M c21-0", "pos": (288.53125, 320.125, -1414.65625), "body": "B 3 c", "kind": "Crystalline shards",
     "materials": ("Yttrium",), "how": _shards("yttrium"), "points": ((37.37, -30.23),)},
    {"system": "Outotz JI-J d9-4", "pos": (406.59375, 413.8125, -1471.1875), "body": "B 7 b", "kind": "Crystalline shards",
     "materials": ("Antimony",), "how": _shards("antimony"), "points": ((32.35, 176.73), (52.23, -116.25))},
    {"system": "LHS 417", "pos": (-18.3125, 18.1875, 4.90625), "body": "9 e a", "kind": "Geological sites",
     "materials": ("Selenium",), "how": "Land at a geological site: its outcrops are selenium."},
    {"system": "HR 3230", "pos": (394.15625, 19.25, -152.375), "body": "3 a a", "kind": "Brain trees",
     "materials": ("Selenium",), "how": _TREES, "points": ((45.66, -30.49), (52.64, -165.74))},
    {"system": "Synuefe SE-V b49-4", "pos": (387.78125, -180.90625, -4.5625), "body": "B 3 a", "kind": "Brain trees",
     "materials": ("Tellurium", "Selenium"),
     "how": "Shoot the brain trees' pods from the SRV and scoop what falls: tellurium at the first spot, selenium at the "
            "second. Drive on to the next tree: relogging doesn't bring them back.",
     "points": ((-50.97, 63.98), (-51.48, 63.90))},
    {"system": "Synuefe AA-P c22-7", "pos": (420.75, -172.78125, -75.0625), "body": "5 c", "kind": "Brain trees",
     "materials": ("Polonium",), "how": _TREES, "points": ((28.97, 133.48),)},
    {"system": "35 G. Carinae", "pos": _CARINAE, "body": "1 e", "kind": "Brain trees",
     "materials": ("Antimony",), "how": _TREES, "points": ((-45.4, -136.0),)},
    {"system": "35 G. Carinae", "pos": _CARINAE, "body": "2 a", "kind": "Brain trees",
     "materials": ("Technetium",), "how": _TREES, "points": ((42.95, -155.74),)},
    {"system": "35 G. Carinae", "pos": _CARINAE, "body": "2 c", "kind": "Brain trees",
     "materials": ("Ruthenium",), "how": _TREES, "points": ((-48.82, 2.72),)},
    {"system": "35 G. Carinae", "pos": _CARINAE, "body": "2 d", "kind": "Brain trees",
     "materials": ("Yttrium",), "how": _TREES, "points": ((37.92, -136.93),)},
    {"system": "Wregoe SB-Z b41-2", "pos": (415.375, 19.40625, -145.1875), "body": "A 1 a", "kind": "Brain trees",
     "materials": ("Technetium",), "how": _TREES},
    {"system": "HIP 34958", "pos": (369.1875, -109.28125, -68.625), "body": "AB 1 a", "kind": "Brain trees",
     "materials": ("Antimony",), "how": _TREES},
    {"system": "HIP 34958", "pos": (369.1875, -109.28125, -68.625), "body": "AB 1 d a", "kind": "Brain trees",
     "materials": ("Ruthenium",), "how": _TREES},
    {"system": "Synuefe FS-X b48-1", "pos": (364.09375, -89.84375, -13.71875), "body": "A 1 a", "kind": "Brain trees",
     "materials": ("Tellurium",), "how": _TREES},
    {"system": "Synuefe BY-F d12-39", "pos": (381.3125, -71.4375, -7.25), "body": "A 2", "kind": "Brain trees",
     "materials": ("Polonium",), "how": _TREES},
    {"system": "Synuefe AN-H d11-101", "pos": (432.625, -129.28125, -90.15625), "body": "AB 1 c", "kind": "Brain trees",
     "materials": ("Yttrium",), "how": _TREES},
)

# High Grade Emission materials: the faction state(s) that give each, and the faction's allegiance ("Any" for any).
# It's the HGE's own faction (named in its info panel) that counts, not the system's state, and since 3.3 the
# system's population doesn't.
HGE_STATES = (
    {"name": "Core Dynamics Composites", "grade": 5, "states": ("None", "Boom"), "allegiances": ("Federation",)},
    {"name": "Proprietary Composites", "grade": 4, "states": ("None",), "allegiances": ("Federation",)},
    {"name": "Imperial Shielding", "grade": 5, "states": ("None", "Election"), "allegiances": ("Empire",)},
    {"name": "Military Grade Alloys", "grade": 5, "states": ("War", "Civil War"), "allegiances": ("Any",)},
    {"name": "Military Supercapacitors", "grade": 5, "states": ("War", "Civil War"), "allegiances": ("Any",)},
    {"name": "Pharmaceutical Isolators", "grade": 5, "states": ("Outbreak",), "allegiances": ("Any",),
     "note": "Rare: Alliance or Independent factions are the best chance."},
    {"name": "Proto Heat Radiators", "grade": 5, "states": ("Boom",), "allegiances": ("Any",)},
    {"name": "Proto Light Alloys", "grade": 4, "states": ("Boom",), "allegiances": ("Alliance", "Independent")},
    {"name": "Proto Radiolic Alloys", "grade": 5, "states": ("Boom",), "allegiances": ("Alliance", "Independent")},
    {"name": "Improvised Components", "grade": 5, "states": ("Civil Unrest",), "allegiances": ("Independent",),
     "note": "Independent factions in civil unrest are rare: often easier to trade for."},
)
HGE_BY_NAME = {row["name"].casefold(): row for row in HGE_STATES}


def _key(text):
    return re.sub(r"[^a-z]", "", str(text or "").casefold())


def distance(pos, here):
    try:
        return round(math.dist(tuple(float(v) for v in pos), tuple(float(v) for v in here[:3])), 1)
    except (TypeError, ValueError, IndexError):
        return None


def raw_sites(here=None, short=()):
    """Every known raw site, those with a material you're short of first, then nearest first."""
    short = {str(name).casefold() for name in short or ()}
    rows = []
    for site in RAW_SITES:
        rows.append({**{key: value for key, value in site.items() if key != "pos"},
                     "materials": list(site["materials"]), "points": [list(point) for point in site.get("points") or ()],
                     "ly": distance(site["pos"], here) if here else None,
                     "short": [name for name in site["materials"] if name.casefold() in short]})
    rows.sort(key=lambda row: (not row["short"], row["ly"] if row["ly"] is not None else 1e9, row["system"], row["body"]))
    return rows


def nearest_site(material, here=None):
    """The nearest known site for one raw material, or None."""
    rows = [row for row in raw_sites(here) if any(name.casefold() == str(material).casefold() for name in row["materials"])]
    rows.sort(key=lambda row: row["ly"] if row["ly"] is not None else 1e9)
    return rows[0] if rows else None


def is_hge_material(name):
    """True for the materials High Grade Emissions give."""
    return str(name or "").casefold() in HGE_BY_NAME


def hge_guide():
    """The table of which states give what, for the page."""
    return [{**row, "states": list(row["states"]), "allegiances": list(row["allegiances"])} for row in HGE_STATES]


def hge_hint(material):
    """'Boom factions (Alliance or Independent)' for an HGE material, or ""."""
    row = HGE_BY_NAME.get(str(material or "").casefold())
    if not row:
        return ""
    sides = "" if row["allegiances"] == ("Any",) else f" ({' or '.join(row['allegiances'])})"
    states = " or ".join("no state" if state == "None" else state for state in row["states"])
    return f"HGEs from factions in {states}{sides}"


def faction_matches(faction, material):
    """Whether a faction (Spansh's minor faction presence) would give this material in its HGEs."""
    row = HGE_BY_NAME.get(str(material or "").casefold())
    if not row or not isinstance(faction, dict):
        return False
    states = [state for state in faction.get("active_states") or () if state] or [faction.get("state") or "None"]
    wanted = {_key(state) for state in row["states"]}
    in_state = any(_key(state) in wanted for state in states) or ("none" in wanted and all(_key(s) == "none" for s in states))
    sides = {_key(side) for side in row["allegiances"]}
    return in_state and ("any" in sides or _key(faction.get("allegiance")) in sides)


def hge_systems(results, material, limit=30):
    """Spansh's populated systems -> the ones with a faction whose HGEs give this material, nearest first."""
    rows = []
    for system in results or ():
        factions = [faction for faction in system.get("minor_faction_presences") or () if faction_matches(faction, material)]
        if not factions:
            continue
        rows.append({"system": system.get("name") or "", "ly": round(float(system.get("distance") or 0), 1),
                     "allegiance": system.get("allegiance") or "", "population": int(system.get("population") or 0),
                     "updated": str(system.get("updated_at") or "")[:10],
                     "factions": [{"name": faction.get("name") or "", "allegiance": faction.get("allegiance") or "",
                                   "states": [state for state in faction.get("active_states") or () if state]
                                   or [faction.get("state") or "None"]} for faction in factions][:4]})
    rows.sort(key=lambda row: row["ly"])
    return rows[:limit]
