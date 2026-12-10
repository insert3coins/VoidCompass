"""Every Discovery Card there is (5.8.8), set by set: its number, its name, how
rare it is in the galaxy, the words on it and what its picture is drawn from.

Stars, worlds and rings come from the journal's own words (StarType,
PlanetClass, RingClass). Life and phenomena come from the Codex reference
(data/codexRef.json): a card per species (its colours collected on it) and a
card per kind of phenomenon. Landmarks are a short list of famous places,
ships are every hull the game has, and regions are Universal Cartographics'
42 named regions of the galaxy.

Each card carries a line for its face (``text``), a codex entry for its back
(``lore``), where to look for one (``hint``) and ``facts``: [label, value]
pairs from real data (lore.py has the words; the facts are worked out here).
Life's lines come from where each species grows (bio_requirements).

Rarity is how rare the thing is out there, not what it pays; for life it is
Vista Genomics' price, which follows how hard a species is to find, and for a
region how far its nearest edge is from Sol.
"""
from __future__ import annotations

from functools import lru_cache
import json
import logging
import re

from voidcompass.core.paths import resource_path
from voidcompass.core.new_hulls import NEW_HULLS
from voidcompass.core.ship_names import SHIP_NAMES
from voidcompass.exploration import stellar_types
from voidcompass.features.discovery_cards import lore

TIERS = ("common", "uncommon", "rare", "epic", "legendary")
SETS = (
    ("stars", "Stars"), ("worlds", "Worlds"), ("rings", "Rings"), ("life", "Life"), ("phenomena", "Phenomena"),
    ("landmarks", "Landmarks"), ("ships", "Ships"), ("regions", "Regions"),
)
SET_TITLES = dict(SETS)
# Life by what Vista Genomics pays for a species (credits): below each, the tier before it.
LIFE_BANDS = ((1_500_000, "common"), (3_000_000, "uncommon"), (7_000_000, "rare"), (15_000_000, "epic"))
# Ships by the light years you've flown in that hull.
SHIP_BANDS = ((1_000, "common"), (10_000, "uncommon"), (50_000, "rare"), (150_000, "epic"))


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", str(text or "").casefold()).strip("-")


def credits(value):
    """A value in credits, to two figures: 1,700 CR, 280,000 CR, 1.5M CR."""
    value = float(value or 0)
    if value >= 1e6:
        return f"{value / 1e6:.1f}M CR".replace(".0M", "M")
    figures = max(0, len(str(int(value))) - 2)
    return f"{int(round(value, -figures)):,} CR"


def _ly(value):
    return f"{value:,} ly" if isinstance(value, int) else f"{value:,.1f} ly"


# -- stars: (journal StarType, name, tier, picture) ---------------------------------------------------------------
_STARS = (
    ("O", "O (blue-white) star", "epic", "o"), ("B", "B (blue-white) star", "rare", "b"),
    ("A", "A (blue-white) star", "uncommon", "a"), ("F", "F (white) star", "uncommon", "f"),
    ("G", "G (white-yellow) star", "uncommon", "g"), ("K", "K (yellow-orange) star", "common", "k"),
    ("M", "M (red dwarf) star", "common", "m"), ("L", "L (brown dwarf) star", "common", "l"),
    ("T", "T (brown dwarf) star", "common", "t"), ("Y", "Y (brown dwarf) star", "common", "y"),
    ("TTS", "T Tauri star", "uncommon", "tts"), ("AeBe", "Herbig Ae/Be star", "rare", "aebe"),
    ("B_BlueWhiteSuperGiant", "B blue-white supergiant", "epic", "bsg"),
    ("A_BlueWhiteSuperGiant", "A blue-white supergiant", "epic", "asg"),
    ("F_WhiteSuperGiant", "F white supergiant", "epic", "fsg"), ("G_WhiteSuperGiant", "G white-yellow supergiant", "epic", "gsg"),
    ("K_OrangeGiant", "K orange giant", "rare", "kg"), ("M_RedGiant", "M red giant", "rare", "mg"),
    ("M_RedSuperGiant", "M red supergiant", "epic", "msg"),
    ("C", "Carbon star", "epic", "c"), ("CN", "CN carbon star", "epic", "c"), ("CJ", "CJ carbon star", "epic", "c"),
    ("CH", "CH carbon star", "epic", "c"), ("CHd", "CHd carbon star", "epic", "c"), ("CS", "CS star", "epic", "s"),
    ("MS", "MS-type star", "epic", "s"), ("S", "S-type star", "epic", "s"),
    ("W", "Wolf-Rayet star", "legendary", "w"), ("WN", "Wolf-Rayet N star", "legendary", "w"),
    ("WNC", "Wolf-Rayet NC star", "legendary", "w"), ("WC", "Wolf-Rayet C star", "legendary", "w"),
    ("WO", "Wolf-Rayet O star", "legendary", "w"),
    ("D", "White dwarf (D)", "epic", "d"), ("DA", "White dwarf (DA)", "rare", "d"), ("DAB", "White dwarf (DAB)", "epic", "d"),
    ("DAO", "White dwarf (DAO)", "epic", "d"), ("DAZ", "White dwarf (DAZ)", "epic", "d"), ("DAV", "White dwarf (DAV)", "epic", "d"),
    ("DB", "White dwarf (DB)", "rare", "d"), ("DBZ", "White dwarf (DBZ)", "epic", "d"), ("DBV", "White dwarf (DBV)", "epic", "d"),
    ("DO", "White dwarf (DO)", "epic", "d"), ("DOV", "White dwarf (DOV)", "epic", "d"), ("DQ", "White dwarf (DQ)", "epic", "d"),
    ("DC", "White dwarf (DC)", "rare", "d"), ("DCV", "White dwarf (DCV)", "epic", "d"), ("DX", "White dwarf (DX)", "epic", "d"),
    ("N", "Neutron star", "rare", "n"), ("H", "Black hole", "epic", "h"),
    ("SupermassiveBlackHole", "Supermassive black hole", "legendary", "smbh"),
)
# Spansh's name for each (to find the nearest one you haven't got).
_SPANSH_STARS = {
    "O": "O (Blue-White) Star", "B": "B (Blue-White) Star", "A": "A (Blue-White) Star", "F": "F (White) Star",
    "G": "G (White-Yellow) Star", "K": "K (Yellow-Orange) Star", "M": "M (Red dwarf) Star",
    "L": "L (Brown dwarf) Star", "T": "T (Brown dwarf) Star", "Y": "Y (Brown dwarf) Star", "TTS": "T Tauri Star",
    "AeBe": "Herbig Ae/Be Star", "W": "Wolf-Rayet Star", "WN": "Wolf-Rayet N Star", "WNC": "Wolf-Rayet NC Star",
    "WC": "Wolf-Rayet C Star", "WO": "Wolf-Rayet O Star", "C": "C Star", "CN": "CN Star", "CJ": "CJ Star",
    "CH": "CH Star", "CHd": "CHd Star", "MS": "MS-type Star", "S": "S-type Star", "N": "Neutron Star",
    "H": "Black Hole", "SupermassiveBlackHole": "Supermassive Black Hole",
    "A_BlueWhiteSuperGiant": "A (Blue-White super giant) Star", "B_BlueWhiteSuperGiant": "B (Blue-White super giant) Star",
    "F_WhiteSuperGiant": "F (White super giant) Star", "G_WhiteSuperGiant": "G (White-Yellow super giant) Star",
    "K_OrangeGiant": "K (Yellow-Orange giant) Star", "M_RedGiant": "M (Red giant) Star",
    "M_RedSuperGiant": "M (Red super giant) Star",
    **{code: f"White Dwarf ({code}) Star" for code in ("D", "DA", "DAB", "DAO", "DAZ", "DAV", "DB", "DBZ", "DBV", "DO",
                                                       "DOV", "DQ", "DC", "DCV", "DX")},
}
# What a black hole or a neutron star has in place of a surface temperature.
_STAR_SIZE = {"N": ("SIZE", "About 20 km"), "H": ("MASS", "Several suns"), "SupermassiveBlackHole": ("MASS", "4 million suns")}

# -- worlds: (key, journal PlanetClass, terraformable, name, tier, picture) -------------------------------------------
_WORLDS = (
    ("elw", "Earthlike body", False, "Earth-like world", "legendary", "elw"),
    ("ww", "Water world", False, "Water world", "rare", "ww"),
    ("tf-ww", "Water world", True, "Terraformable water world", "epic", "ww"),
    ("aw", "Ammonia world", False, "Ammonia world", "epic", "aw"),
    ("hmc", "High metal content body", False, "High metal content world", "common", "hmc"),
    ("tf-hmc", "High metal content body", True, "Terraformable high metal content world", "uncommon", "hmc"),
    ("rocky", "Rocky body", False, "Rocky body", "common", "rocky"),
    ("tf-rocky", "Rocky body", True, "Terraformable rocky world", "rare", "rocky"),
    ("mr", "Metal rich body", False, "Metal-rich body", "uncommon", "mr"),
    ("icy", "Icy body", False, "Icy body", "common", "icy"),
    ("rockyice", "Rocky ice body", False, "Rocky ice world", "uncommon", "rockyice"),
    ("gg1", "Sudarsky class I gas giant", False, "Class I gas giant", "common", "gg1"),
    ("gg2", "Sudarsky class II gas giant", False, "Class II gas giant", "uncommon", "gg2"),
    ("gg3", "Sudarsky class III gas giant", False, "Class III gas giant", "uncommon", "gg3"),
    ("gg4", "Sudarsky class IV gas giant", False, "Class IV gas giant", "rare", "gg4"),
    ("gg5", "Sudarsky class V gas giant", False, "Class V gas giant", "rare", "gg5"),
    ("ggw", "Gas giant with water based life", False, "Gas giant with water-based life", "uncommon", "ggw"),
    ("gga", "Gas giant with ammonia based life", False, "Gas giant with ammonia-based life", "rare", "gga"),
    ("wg", "Water giant", False, "Water giant", "rare", "wg"),
    ("wgl", "Water giant with life", False, "Water giant with life", "epic", "wgl"),
    ("hrgg", "Helium rich gas giant", False, "Helium-rich gas giant", "epic", "hrgg"),
    ("hgg", "Helium gas giant", False, "Helium gas giant", "legendary", "hgg"),
)
_SPANSH_WORLDS = {
    "Earthlike body": "Earth-like world", "Water world": "Water world", "Ammonia world": "Ammonia world",
    "High metal content body": "High metal content world", "Rocky body": "Rocky body", "Metal rich body": "Metal-rich body",
    "Icy body": "Icy body", "Rocky ice body": "Rocky Ice world", "Water giant": "Water giant",
    "Gas giant with water based life": "Gas giant with water-based life",
    "Gas giant with ammonia based life": "Gas giant with ammonia-based life",
    "Sudarsky class I gas giant": "Class I gas giant", "Sudarsky class II gas giant": "Class II gas giant",
    "Sudarsky class III gas giant": "Class III gas giant", "Sudarsky class IV gas giant": "Class IV gas giant",
    "Sudarsky class V gas giant": "Class V gas giant", "Helium rich gas giant": "Helium-rich gas giant",
    "Helium gas giant": "Helium gas giant",
}
TERRAFORMABLE = frozenset(("Terraformable", "Terraforming"))

# -- rings and belts: (key, journal RingClass, belt, name, tier) -------------------------------------------------------
_RINGS = (
    ("rocky-ring", "eRingClass_Rocky", False, "Rocky ring", "common"),
    ("metalrich-ring", "eRingClass_MetalRich", False, "Metal-rich ring", "common"),
    ("metallic-ring", "eRingClass_Metalic", False, "Metallic ring", "uncommon"),
    ("icy-ring", "eRingClass_Icy", False, "Icy ring", "uncommon"),
    ("rocky-belt", "eRingClass_Rocky", True, "Rocky belt", "common"),
    ("metalrich-belt", "eRingClass_MetalRich", True, "Metal-rich belt", "common"),
    ("metallic-belt", "eRingClass_Metalic", True, "Metallic belt", "uncommon"),
    ("icy-belt", "eRingClass_Icy", True, "Icy belt", "rare"),
)
_SPANSH_RINGS = {"eRingClass_Rocky": "Rocky", "eRingClass_MetalRich": "Metal Rich", "eRingClass_Metalic": "Metallic",
                 "eRingClass_Icy": "Icy"}
_RING_BEST = {"rocky": "Gem cores", "metalrich": "Painite", "metallic": "Platinum", "icy": "Diamonds"}

# -- life the Codex logs but no sampler takes (legacy organic structures): sub_class -> (card name, tier) -------
_LEGACY_LIFE = {
    "Amphora Plant": ("Amphora Plant", "epic"), "Anemone": ("Anemone", "uncommon"),
    "Bark Mounds": ("Bark Mounds", "uncommon"), "Brain Tree": ("Brain Tree", "uncommon"),
    "Shards": ("Crystalline Shards", "rare"), "Tubers": ("Sinuous Tubers", "rare"),
}
# Where the rules for a legacy card's species are (all of a genus's, together).
_LEGACY_RULES = {"Anemone": "$Codex_Ent_Sphere_Name;", "Brain Tree": "$Codex_Ent_Brancae_Name;",
                 "Sinuous Tubers": "$Codex_Ent_Tube_Name;", "Crystalline Shards": "$Codex_Ent_Ground_Struct_Ice_Name;"}

# -- phenomena: (key, name, tier, picture, what it gathers) ------------------------------------------------------------
# A card gathers Codex entries by sub_class ("sub:"), or by exact English name ("name:").
_PHENOMENA = (
    ("lagrange-cloud", "Lagrange Cloud", "uncommon", "cloud", ("sub:Lagrange Cloud",)),
    ("storm-cloud", "Lagrange Storm Cloud", "rare", "storm", ("sub:Storm Cloud",)),
    *((f"{kind.lower()}-anomaly", f"{kind}-Type Anomaly", "rare", "anomaly", (f"sub:{kind}-Type Anomaly",)) for kind in "EKLPQT"),
    ("fumarole", "Fumaroles", "common", "vent", ("sub:Fumarole",)),
    ("geyser", "Geysers", "common", "geyser", ("sub:Geyser",)),
    ("gas-vent", "Gas Vents", "uncommon", "vent", ("sub:Gas Vent",)),
    ("lava-spout", "Lava Spouts", "rare", "lava", ("sub:Lava Spout",)),
    ("molluscs", "Space Molluscs", "uncommon", "mollusc", ("sub:Mollusc",)),
    ("ice-crystals", "Ice Crystals", "uncommon", "crystal", ("sub:Ice Crystals",)),
    ("silicate-crystals", "Silicate Crystals", "uncommon", "crystal", ("sub:Silicate Crystals",)),
    ("metallic-crystals", "Metallic Crystals", "rare", "crystal", ("sub:Metallic Crystals",)),
    ("calcite-plates", "Calcite Plates", "rare", "crystal", ("sub:Calcite Plates",)),
    ("mineral-spheres", "Mineral Spheres", "rare", "sphere", ("sub:Mineral Spheres",)),
    ("aster", "Aster Pods and Trees", "rare", "pod", ("sub:Aster",)),
    ("chalice", "Chalice Pods", "rare", "pod", ("sub:Chalice Pod",)),
    ("collared", "Collared Pods", "rare", "pod", ("sub:Collared Pod",)),
    ("gyre", "Gyre Pods and Trees", "rare", "pod", ("sub:Gyre",)),
    ("peduncle", "Peduncle Pods and Trees", "rare", "pod", ("sub:Peduncle",)),
    ("quadripartite", "Quadripartite Pods", "rare", "pod", ("sub:Quadripartite",)),
    ("rhizome", "Rhizome Pods", "rare", "pod", ("sub:Rhizome",)),
    ("stolon", "Stolon Pod and Tree", "epic", "pod", ("sub:Stolon",)),
    ("void", "Octahedral Pods and the Void Heart", "epic", "pod", ("sub:Void",)),
    ("guardian-codex", "Guardian Codex", "epic", "guardian", ("name:Guardian Codex",)),
    ("guardian-terminal", "Guardian Data Terminal", "epic", "guardian", ("name:Guardian Data Terminal",)),
    ("guardian-pylon", "Guardian Pylon", "epic", "guardian", ("name:Guardian Pylon",)),
    ("guardian-relic", "Guardian Relic Tower", "epic", "guardian", ("name:Guardian Relic Tower",)),
    ("guardian-sentinel", "Guardian Sentinel", "epic", "guardian", ("name:Guardian Sentinel",)),
    ("guardian-beacon", "Guardian Beacon", "epic", "guardian", ("name:Guardian Beacon",)),
    ("thargoid-interceptors", "Thargoid Interceptors", "epic", "thargoid",
     ("name:Thargoid Interceptor Cyclops", "name:Thargoid Interceptor Basilisk", "name:Thargoid Interceptor Medusa",
      "name:Thargoid Interceptor Hydra", "name:Thargoid Interceptor Orthrus")),
    ("thargoid-scouts", "Thargoid Scouts", "rare", "thargoid",
     ("name:Thargoid Scout Marauder", "name:Thargoid Scout Berserker", "name:Thargoid Scout Inciter",
      "name:Thargoid Scout Regenerator")),
    ("thargoid-hunters", "Thargoid Hunters", "epic", "thargoid", ("name:Thargoid Hunter Glaive", "name:Thargoid Hunter Scythe")),
    ("thargoid-revenants", "Revenants and Banshees", "epic", "thargoid", ("name:Thargoid Revenants", "name:Thargoid Banshees")),
    ("thargoid-scavengers", "Thargoid Scavengers", "rare", "thargoid", ("name:Thargoid Scavengers",)),
    ("thargoid-barnacles", "Thargoid Barnacles", "rare", "thargoid",
     ("name:Common Thargoid Barnacle", "name:Large Thargoid Barnacle", "name:Thargoid Barnacle Barbs",
      "name:Thargoid Barnacle Matrix", "name:Thargoid Mega Barnacles")),
    ("thargoid-coral", "Thargoid Coral", "rare", "thargoid", ("name:Coral Tree", "name:Coral Root", "name:Toughened Spear Roots")),
    ("thargoid-spires", "Thargoid Spires", "epic", "thargoid",
     ("name:Minor Thargoid Spire", "name:Thargoid Spire", "name:Major Thargoid Spire", "name:Primary Thargoid Spire",
      "name:Thargoid Spires")),
    ("thargoid-wrecks", "Thargoid Wrecks", "rare", "thargoid",
     ("name:Thargoid Interceptor Shipwreck", "name:Thargoid Scout Shipwreck")),
    ("thargoid-devices", "Thargoid Devices", "rare", "thargoid",
     ("name:Thargoid Uplink Device", "name:Thargoid Pod", "name:Thargoid Device", "name:Thargoid Caustic Generator")),
    ("green-giant", "Green Gas Giant", "legendary", "green", ("sub:Planets",)),
)

# Spansh's names for the ground's own features (the rest of the phenomena it can't search for).
_SPANSH_GROUND = {"fumarole": "Fumarole", "geyser": "Geyser", "gas-vent": "Gas Vent", "lava-spout": "Lava Spout"}

# -- landmarks: (key, name, tier, picture, systems, systems starting with, stations; the system it's in) ---------------
_LANDMARKS = (
    ("sirius", "Sirius", "common", "star", ("Sirius",), (), ()),
    ("vega", "Vega", "common", "star", ("Vega",), (), ()),
    ("canopus", "Canopus", "common", "star", ("Canopus",), (), ()),
    ("deciat", "Deciat", "common", "star", ("Deciat",), (), ()),
    ("ceos", "Ceos", "common", "star", ("Ceos",), (), ()),
    ("sothis", "Sothis", "common", "star", ("Sothis",), (), ()),
    ("robigo", "Robigo", "common", "station", ("Robigo",), (), ()),
    ("alioth", "Alioth", "uncommon", "star", ("Alioth",), (), ()),
    ("hutton", "Hutton Orbital", "uncommon", "station", ("Alpha Centauri",), (), ("Hutton Orbital",)),
    ("maia", "Maia", "uncommon", "nebula", ("Maia",), (), ()),
    ("merope", "Merope", "uncommon", "nebula", ("Merope",), (), ()),
    ("witch-head", "Witch Head Nebula", "uncommon", "nebula", ("Witch Head Sector",), ("witch head sector",), ()),
    ("synuefe", "Synuefe", "uncommon", "guardian", ("Synuefe",), ("synuefe ",), ()),
    ("lave", "Lave", "uncommon", "station", ("Lave",), (), ()),
    ("sol", "Sol", "rare", "sol", ("Sol",), (), ()),
    ("achenar", "Achenar", "rare", "star", ("Achenar",), (), ()),
    ("shinrarta", "Shinrarta Dezhra", "rare", "star", ("Shinrarta Dezhra",), (), ()),
    ("jameson", "Jameson Memorial", "rare", "station", ("Shinrarta Dezhra",), (), ("Jameson Memorial",)),
    ("eta-carinae", "Eta Carinae", "rare", "nebula", ("Eta Carinae",), (), ()),
    ("colonia", "Colonia", "rare", "nebula", ("Colonia",), (), ()),
    ("explorers-anchorage", "Explorer's Anchorage", "epic", "core", ("Stuemeae FG-Y d7561",), (), ()),
    ("great-annihilator", "Great Annihilator", "epic", "hole", ("Great Annihilator",), (), ()),
    ("sagittarius", "Sagittarius A*", "legendary", "core", ("Sagittarius A*",), (), ()),
    ("beagle-point", "Beagle Point", "legendary", "edge", ("Beagle Point",), (), ()),
)
# Systems a landmark is matched by (its stations aside): the place is the system itself, not where it's visited from.
_LANDMARK_BY_SYSTEM = {"hutton": False, "jameson": False, "witch-head": False, "synuefe": False}


def tier_index(tier):
    return TIERS.index(tier) if tier in TIERS else 0


def _band(value, bands):
    for limit, tier in bands:
        if value < limit:
            return tier
    return "legendary"


def life_tier(value):
    return _band(value, LIFE_BANDS)


def ship_tier(ly):
    return _band(ly, SHIP_BANDS)


def region_tier(nearest):
    return _band(nearest, lore.REGION_BANDS)


def _card(set_id, key, name, tier, art, words=("", "", ""), facts=(), **more):
    text, codex, hint = words
    return {"id": f"{set_id}:{key}", "set": set_id, "no": 0, "name": name, "tier": tier, "text": text, "lore": codex,
            "hint": hint, "facts": [list(fact) for fact in facts if fact and fact[1]], "art": art, **more}


def _codex_rows():
    try:
        with open(resource_path("data", "codexRef.json"), encoding="utf-8") as handle:
            raw = json.load(handle)
    except (OSError, ValueError) as exc:
        logging.warning("Discovery Cards: no Codex reference (%s)", exc)
        return []
    return [row for row in raw.values() if isinstance(row, dict)]


# -- stars and worlds ---------------------------------------------------------------------------------------------------
def _star_facts(code):
    surface, scoop, boost, mass = lore.STAR_FACTS.get(code, ("", False, "", 1))
    scan = ("SCAN PAYS", credits(star_value(code, mass)))
    first = ("SURFACE", surface) if surface else _STAR_SIZE.get(code, ("", ""))
    return [first, ("FUEL", "Scoopable" if scoop else "None to scoop"), ("FSD BOOST", boost) if boost else scan,
            scan if boost else ("CLASS", code if len(code) <= 4 else "")]


def _world_facts(key, planet_class, terraformable):
    from voidcompass.exploration.system_table import carto_value
    record = {"type": "Planet", "subtype": planet_class, "mass": lore.WORLD_MASS.get(key, 1), "terraformable": terraformable}
    facts = [("SCAN PAYS", credits(carto_value(record, mapped=False))), ("MAPPED", credits(carto_value(record, mapped=True))),
             ("LANDABLE", lore.LANDABLE.get(key, "Never"))]
    if terraformable:
        facts.append(("TERRAFORM", "A candidate"))
    return facts


# -- life: where each species grows, from its rules -------------------------------------------------------------------
_AIR = {"CarbonDioxide": "carbon dioxide", "CarbonDioxideRich": "carbon dioxide-rich", "SulphurDioxide": "sulphur dioxide",
        "Ammonia": "ammonia", "Water": "water", "WaterRich": "water-rich", "Argon": "argon", "ArgonRich": "argon-rich",
        "Neon": "neon", "NeonRich": "neon-rich", "Nitrogen": "nitrogen", "Oxygen": "oxygen", "Methane": "methane",
        "MethaneRich": "methane-rich", "Helium": "helium", "None": "no"}
_GROUND = {"Rocky body": "rocky", "High metal content body": "high metal content", "Icy body": "icy",
           "Rocky ice body": "rocky ice", "Metal rich body": "metal-rich"}
_STAR_NAMES = {"N": "neutron stars", "D": "white dwarfs", "H": "black holes", "AeBe": "Herbig stars"}
_ARMS = {"orion-cygnus": "Orion-Cygnus", "orion-cygnus-core": "Orion-Cygnus", "perseus": "Perseus",
         "perseus-core": "Perseus", "sagittarius-carina": "Sagittarius-Carina", "sagittarius-carina-core-9": "Sagittarius-Carina",
         "scutum-centaurus": "Scutum-Centaurus", "scutum-centaurus-core": "Scutum-Centaurus", "outer": "Outer"}


def _or(words):
    words = [word for word in dict.fromkeys(words) if word]
    if len(words) <= 1:
        return "".join(words)
    return f"{', '.join(words[:-1])} or {words[-1]}"


def _kelvin(low, high):
    if low is not None and high is not None:
        return f"{low:g}–{high:g} K"
    if low is not None:
        return f"Above {low:g} K"
    return f"Below {high:g} K" if high is not None else ""


@lru_cache(maxsize=1)
def _rules():
    from voidcompass.exploration.bio_requirements import CATALOG
    by_name, by_genus = {}, {}
    for genus, species in CATALOG.items():
        for row in species.values():
            rulesets = list(row.get("rulesets") or ())
            by_name[str(row.get("name") or "").casefold()] = rulesets
            by_genus.setdefault(genus, []).extend(rulesets)
    return by_name, by_genus


def where_it_grows(rulesets):
    """{"air", "ground", "temp", "gravity", "notes": [...], "airs": [journal names]} from a species' rules."""
    airs, ground, notes = [], [], []
    lows, highs, gravity = [], [], []
    volcanic = set()
    for rule in rulesets:
        airs += [air for air in rule.get("atmosphere") or () if air in _AIR]
        ground += [_GROUND[body] for body in rule.get("body_type") or () if body in _GROUND]
        lows.append(rule.get("min_temperature"))
        highs.append(rule.get("max_temperature"))
        gravity.append(rule.get("max_gravity"))
        lava = rule.get("volcanism")
        volcanic.add("none" if lava in (None, "None") else "some")
        for star in (rule.get("star") or ()) if isinstance(rule.get("star"), (list, tuple)) else ():
            code = star[0] if isinstance(star, (list, tuple)) else star
            notes.append(("star", _STAR_NAMES.get(str(code), f"{code} stars")))
        for star in rule.get("parent_star") or ():
            notes.append(("parent", _STAR_NAMES.get(str(star), f"{star} stars")))
        for region in [*(rule.get("regions") or ()), *(rule.get("region") or ())]:
            if region in _ARMS:
                notes.append(("arm", _ARMS[region]))
            elif region == "exterior":
                notes.append(("arm", "outer galaxy"))
        if rule.get("nebula"):
            notes.append(("near", "a nebula"))
        if rule.get("guardian"):
            notes.append(("near", "Guardian sites"))
        if rule.get("bodies"):
            notes.append(("system", "a living or watery world"))
        if rule.get("atmosphere_component"):
            notes.append(("air", "where the air holds " + _or([_AIR.get(gas, gas.casefold()) for gas in rule["atmosphere_component"]])))
        if rule.get("distance"):
            notes.append(("far", f"{float(rule['distance']):,.0f} ls or more from the arrival star"))
    low = min(lows) if lows and None not in lows else None
    high = max(highs) if highs and None not in highs else None
    heavy = max(gravity) if gravity and None not in gravity else None
    said = []
    for kind, label in (("star", "near {}"), ("parent", "round {}"), ("near", "near {}"), ("system", "beside {}"), ("air", "{}"), ("far", "{}")):
        found = [value for found_kind, value in notes if found_kind == kind]
        if found:
            said.append(label.format(_or(found)))
    arms = [value for kind, value in notes if kind == "arm"]
    if arms:
        outer = "outer galaxy" in arms
        named = [arm for arm in arms if arm != "outer galaxy"]
        said.append("in the " + (_or(named) + (" arm" if len(set(named)) == 1 else " arms") if named else "outer galaxy")
                    + (" or the outer galaxy" if named and outer else ""))
    if volcanic == {"some"}:
        said.insert(0, "volcanic")
    distinct = list(dict.fromkeys(airs))
    named = [_AIR[air] for air in distinct if air != "None"]
    shown = named[:3] + (["other"] if len(named) > 3 else [])
    airless = "None" in distinct
    line = " or ".join(part for part in ("no air" if airless else "", f"thin {_or(shown)} air" if shown else "") if part)
    return {"air": _or((["none"] if airless else []) + shown), "air_line": line, "airs": distinct,
            "ground": _or(list(dict.fromkeys(ground))[:3]), "temp": _kelvin(low, high),
            "gravity": f"Up to {heavy:.2g} g" if heavy is not None else "", "notes": said}


def _life_line(where):
    """The face line: what air, what ground, how warm."""
    volcanic = "volcanic " if where["notes"] and where["notes"][0] == "volcanic" else ""
    ground = f"{volcanic}{where['ground']} worlds" if where["ground"] else ("volcanic worlds" if volcanic else "")
    line = " on ".join(part for part in (where["air_line"], ground) if part) or "Wherever the ground suits it"
    temp = where["temp"]
    if temp:
        line += f", {temp[0].lower()}{temp[1:]}"
    return f"{line[0].upper()}{line[1:]}."


def _life_words(name, genus, value, rulesets, count, codex_only):
    from voidcompass.exploration.bio_values import GENUS_COLONY_M
    where = where_it_grows(rulesets) if rulesets else None
    colony = GENUS_COLONY_M.get(genus) or GENUS_COLONY_M.get(name)
    about = lore.GENUS.get(genus) or lore.GENUS.get(name) or f"A species of {genus}."
    if codex_only:
        tail = "Logged with the Codex: it can't be sampled for Vista Genomics."
    else:
        tail = (f"One of {count} {genus} species; Vista Genomics pays {value:,} CR for a full sample."
                if count > 1 else f"Vista Genomics pays {value:,} CR for a full sample.")
    text = _life_line(where) if where else about.split(". ")[0].rstrip(".") + "."
    extra = [note for note in (where or {}).get("notes", ()) if note != "volcanic"]
    hint = (f"Look {', '.join(extra)}. " if extra else "") + "FIND THE NEAREST asks Spansh where others found it."
    where = where or {}
    facts = [("VISTA PAYS", "Codex only" if codex_only else credits(value)), ("COLONY", f"{colony} m" if colony else ""),
             ("TEMPERATURE", where.get("temp", "")), ("GRAVITY", where.get("gravity", "")),
             ("AIR", where.get("air", "").capitalize()), ("GROUND", where.get("ground", "").capitalize()), ("GENUS", genus)]
    return (text, f"{about} {tail}", hint), facts, where.get("airs", [])


def _life_cards(rows):
    """A card per species (its colours on it), and the codes that earn each: {code: (card id, colour)}."""
    from voidcompass.exploration.bio_values import species_value
    species, legacy, codes = {}, {}, {}
    for row in rows:
        if row.get("hud_category") != "Biology":
            continue
        english = str(row.get("english_name") or "").strip()
        code = str(row.get("name") or "")
        if str(row.get("platform") or "").casefold() == "odyssey":
            name, _sep, colour = english.partition(" - ")
            card = species.setdefault(name, {"genus": name.split()[0] if name else "", "colours": [], "reward": 0})
            if colour and colour not in card["colours"]:
                card["colours"].append(colour)
            card["reward"] = max(card["reward"], int(row.get("reward") or 0))
            codes[code] = (f"life:{slug(name)}", colour, "sample")
        else:
            group = str(row.get("sub_class") or "")
            if group not in _LEGACY_LIFE:
                continue
            name, _tier = _LEGACY_LIFE[group]
            card = legacy.setdefault(group, {"colours": []})
            if english not in card["colours"]:
                card["colours"].append(english)
            codes[code] = (f"life:{slug(name)}", english, "codex")
            codes[str(row.get("entryid") or "")] = codes[code]
    by_name, by_genus = _rules()
    per_genus = {}
    for info in species.values():
        per_genus[info["genus"]] = per_genus.get(info["genus"], 0) + 1
    cards = []
    for name, info in species.items():
        value = int(species_value(name) or info["reward"] or 0)
        genus = info["genus"]
        words, facts, airs = _life_words(name, genus, value, by_name.get(name.casefold()), per_genus.get(genus, 1), False)
        cards.append(_card("life", slug(name), name, life_tier(value), {"kind": "life", "genus": genus, "air": airs[:1]},
                           words, facts, variants=sorted(info["colours"]), value=value, genus=genus,
                           spansh={"landmarks": [{"type": genus, "subtype": name}]}))
    for group, info in legacy.items():
        name, tier = _LEGACY_LIFE[group]
        words, facts, airs = _life_words(name, name, 0, by_genus.get(_LEGACY_RULES.get(name, "")), 1, True)
        cards.append(_card("life", slug(name), name, tier, {"kind": "life", "genus": name, "air": airs[:1]}, words, facts,
                           variants=sorted(info["colours"]), value=0, genus=name, codex=True,
                           spansh={"landmarks": [{"type": name}]}))
    cards.sort(key=lambda card: card["name"].casefold())
    return cards, codes


def _phenomena_cards(rows):
    by_sub, by_name = {}, {}
    for row in rows:
        if row.get("hud_category") == "Biology" and str(row.get("platform") or "").casefold() == "odyssey":
            continue
        by_sub.setdefault(str(row.get("sub_class") or ""), []).append(row)
        by_name.setdefault(str(row.get("english_name") or "").casefold(), []).append(row)
    cards, codes = [], {}
    for key, name, tier, picture, gathers in _PHENOMENA:
        members = []
        for rule in gathers:
            kind, _sep, value = rule.partition(":")
            members += by_sub.get(value, []) if kind == "sub" else by_name.get(value.casefold(), [])
        variants = []
        for row in members:
            english = str(row.get("english_name") or "").strip()
            if english and english not in variants:
                variants.append(english)
            for code in (str(row.get("name") or ""), str(row.get("entryid") or "")):
                if code:
                    codes.setdefault(code, (f"phenomena:{key}", english, "codex"))
        ground = _SPANSH_GROUND.get(key)
        face, codex, hint, category, where = lore.PHENOMENA[key]
        facts = [("TYPE", category), ("WHERE", where), ("KINDS", f"{len(variants)}" if len(variants) > 1 else "One")]
        cards.append(_card("phenomena", key, name, tier, {"kind": "phenomenon", "look": picture}, (face, codex, hint), facts,
                           variants=variants if len(variants) > 1 else [],
                           spansh={"landmarks": [{"type": ground}]} if ground else None))
    return cards, codes


@lru_cache(maxsize=1)
def _hulls():
    """The ship builder's hulls by journal symbol (squashed): maker, pad, seats, speeds, mass and price."""
    try:
        with open(resource_path("web", "dashboard", "materials-ships.json"), encoding="utf-8") as handle:
            ships = json.load(handle).get("ships") or {}
    except (OSError, ValueError, AttributeError) as exc:
        logging.info("Discovery Cards: no hull data (%s)", exc)
        return {}
    return {re.sub(r"[^a-z0-9]", "", str(hull.get("symbol") or "").casefold()): hull
            for hull in ships.values() if isinstance(hull, dict)}


def _ship_facts(symbols):
    keys =[re.sub(r"[^a-z0-9]", "", str(symbol).casefold()) for symbol in symbols]
    hull = next((_hulls()[key] for key in keys if key in _hulls()), None) or next(
        (NEW_HULLS[key] for key in keys if key in NEW_HULLS), None)
    if not hull:
        return []
    pad = {1: "Small", 2: "Medium", 3: "Large"}.get(hull.get("class"), "")
    return [("MAKER", str(hull.get("manufacturer") or "")), ("PAD", pad), ("SEATS", str(hull.get("crew") or "")),
            ("TOP SPEED", f"{hull['speed']} m/s" if hull.get("speed") else ""),
            ("BOOST", f"{hull['boost']} m/s" if hull.get("boost") else ""),
            ("HULL MASS", f"{hull['hullMass']:,} t" if hull.get("hullMass") else ""),
            ("PRICE", credits(hull["cost"]) if hull.get("cost") else "")]


def _ship_cards():
    """A card per hull; its picture is the first of its journal names the ship art has a folder for."""
    names = {}
    for symbol, name in SHIP_NAMES.items():
        names.setdefault(name, []).append(symbol)
    cards = []
    for name in sorted(names, key=str.casefold):
        key = slug(name)
        words = lore.SHIPS.get(key) or ("", "", "Sold at shipyards.")
        cards.append(_card("ships", key, name, "common", {"kind": "ship", "symbols": names[name]}, words,
                           _ship_facts(names[name])))
    return cards


def _region_cards():
    from voidcompass.exploration.galactic_regions import region_names
    cards = []
    for region_id, name in enumerate(region_names(), 1):
        nearest, middle, core, share = lore.REGION_STATS.get(name, (0, 0, 0, 0))
        face, codex = lore.REGIONS.get(name, ("", ""))
        hint = ("You're in it, or near: the Bubble's region." if nearest < 1000 else
                f"Its nearest edge is about {nearest:,} ly from Sol.")
        facts = [("NEAREST EDGE", f"{nearest:,} ly"), ("ITS MIDDLE", f"{middle:,} ly"), ("OF THE GALAXY", f"{share:g}%"),
                 ("FROM THE CORE", f"{core:,} ly")]
        cards.append(_card("regions", slug(name), name, region_tier(nearest), {"kind": "region", "region": region_id},
                           (face, codex, hint), facts, region=region_id))
    return cards


@lru_cache(maxsize=1)
def catalogue():
    """{"sets": [(id, title, [cards])], "cards": {id: card}, and the lookups the reader uses}."""
    rows = _codex_rows()
    stars = [_card("stars", code, name, tier, {"kind": "star", "look": look}, lore.STARS[code], _star_facts(code), code=code,
                   spansh=({"subtype": {"value": [_SPANSH_STARS[code]]}} if code in _SPANSH_STARS else None))
             for code, name, tier, look in _STARS]
    worlds = []
    for key, planet_class, terraformable, name, tier, look in _WORLDS:
        spansh = None
        if planet_class in _SPANSH_WORLDS:
            spansh = {"subtype": {"value": [_SPANSH_WORLDS[planet_class]]}}
            if terraformable:
                spansh["terraforming_state"] = {"value": ["Terraformable"]}
        worlds.append(_card("worlds", key, name, tier, {"kind": "world", "look": look, "tf": terraformable}, lore.WORLDS[key],
                            _world_facts(key, planet_class, terraformable), spansh=spansh))
    rings = []
    for key, ring_class, belt, name, tier in _RINGS:
        look, kind = ring_class.split("_", 1)[-1].casefold(), key.split("-", 1)[0]
        facts = [("ORBITS", "A star" if belt else "A planet"), ("BEST FOR", _RING_BEST[kind]),
                 ("HOTSPOTS", "None" if belt else "Mappable"), ("MINED FOR", lore.RING_MINING[kind])]
        rings.append(_card("rings", key, name, tier, {"kind": "ring", "look": look, "belt": belt}, lore.RINGS[key], facts,
                           spansh=None if belt else {"rings": [{"type": _SPANSH_RINGS[ring_class]}]}))
    life, life_codes = _life_cards(rows)
    phenomena, phenomena_codes = _phenomena_cards(rows)
    landmarks = []
    for key, name, tier, look, systems, _within, _stations in _LANDMARKS:
        face, codex, hint, distance, permit = lore.LANDMARKS[key]
        facts = [("FROM SOL", _ly(distance) if distance is not None else "Far"), ("PERMIT", "Needed" if permit else "None"),
                 ("SYSTEM", systems[0])]
        landmarks.append(_card("landmarks", key, name, tier, {"kind": "landmark", "look": look}, (face, codex, hint), facts,
                               distance=distance))
    ships = _ship_cards()
    regions = _region_cards()
    sets, cards = [], {}
    for set_id, title in SETS:
        members = {"stars": stars, "worlds": worlds, "rings": rings, "life": life, "phenomena": phenomena,
                   "landmarks": landmarks, "ships": ships, "regions": regions}[set_id]
        for number, card in enumerate(members, 1):
            card["no"] = number
            cards[card["id"]] = card
        sets.append((set_id, title, members))
    codes = dict(phenomena_codes)
    codes.update(life_codes)
    return {
        "sets": sets, "cards": cards, "codes": codes,
        "stars": {card["code"]: card["id"] for card in stars},
        "worlds": {(planet_class, terraformable): f"worlds:{key}"
                   for key, planet_class, terraformable, *_rest in _WORLDS},
        "rings": {(ring_class, belt): f"rings:{key}" for key, ring_class, belt, *_rest in _RINGS},
        "species": {card["name"].casefold(): card["id"] for card in life},
        "landmark_systems": {system.casefold(): f"landmarks:{key}" for key, *_x, systems, _within, _stations in _LANDMARKS
                             if _LANDMARK_BY_SYSTEM.get(key, True) for system in systems},
        "landmark_within": tuple((part, f"landmarks:{key}") for key, *_x, _systems, within, _stations in _LANDMARKS
                                 for part in within),
        "landmark_stations": {station.casefold(): f"landmarks:{key}" for key, *_x, _systems, _within, stations in _LANDMARKS
                              for station in stations},
        "ships": {re.sub(r"[^a-z0-9]", "", symbol): f"ships:{slug(name)}" for symbol, name in SHIP_NAMES.items()},
        "regions": {card["region"]: card["id"] for card in regions},
    }


def card(card_id):
    return catalogue()["cards"].get(str(card_id or ""))


def set_cards(set_id):
    for found, _title, members in catalogue()["sets"]:
        if found == set_id:
            return members
    return []


def star_card(star_type):
    return catalogue()["stars"].get(str(star_type or ""))


def world_card(planet_class, terraform_state=""):
    lookup = catalogue()["worlds"]
    terraformable = str(terraform_state or "") in TERRAFORMABLE
    return lookup.get((str(planet_class or ""), terraformable)) or lookup.get((str(planet_class or ""), False))


def ring_card(ring_class, name):
    belt = str(name or "").casefold().endswith("belt")
    return catalogue()["rings"].get((str(ring_class or ""), belt))


@lru_cache(maxsize=1)
def codex_pictures():
    """{card id: [{variant, url, cmdr}]}: the commanders' own pictures from the game that Canonn's Codex reference
    keeps for its entries (life and phenomena), each under the colour or kind it shows."""
    return pictures_from(_codex_rows())


def pictures_from(rows):
    """codex_pictures from a Codex reference's rows (the one the app carries, or Canonn's newest)."""
    codes, out = catalogue()["codes"], {}
    for row in rows:
        url = str(row.get("image_url") or "").strip()
        found = codes.get(str(row.get("name") or ""))
        if not found or not url.startswith("https://"):
            continue
        card_id, variant, _how = found
        out.setdefault(card_id, []).append({"variant": str(variant or ""), "url": url,
                                            "cmdr": re.sub(r"\s+", " ", str(row.get("image_cmdr") or "")).strip()[:40]})
    for pictures in out.values():
        pictures.sort(key=lambda picture: picture["variant"].casefold())
    return out


def codex_picture(card_id, variant="", table=None):
    """The codex picture of a card in a colour or kind (that one if there is one, else its first), or None."""
    pictures = (codex_pictures() if table is None else table).get(str(card_id or "")) or []
    wanted = str(variant or "").casefold()
    return next((picture for picture in pictures if wanted and picture["variant"].casefold() == wanted),
                pictures[0] if pictures else None)


def codex_card(entry_id="", name="", species=""):
    """(card id, variant, how it's earned: "sample" or "codex") for a Codex entry or a sample, or None."""
    codes = catalogue()["codes"]
    found = codes.get(str(name or "")) or codes.get(str(entry_id or ""))
    if found is None and species:
        card_id = catalogue()["species"].get(str(species).strip().casefold())
        found = (card_id, "", "sample") if card_id else None
    return found


def landmark(system="", station=""):
    data = catalogue()
    if station:
        found = data["landmark_stations"].get(str(station).casefold())
        if found:
            return found
    text = str(system or "").casefold()
    if not text:
        return None
    found = data["landmark_systems"].get(text)
    if found:
        return found
    return next((card_id for part, card_id in data["landmark_within"] if text.startswith(part)), None)


def ship_card(symbol):
    return catalogue()["ships"].get(re.sub(r"[^a-z0-9]", "", str(symbol or "").casefold()))


def region_card(x, z):
    """The region card for a position on the galactic plane (StarPos x and z), or None outside every region."""
    from voidcompass.exploration.galactic_regions import find_region
    found = find_region(x, 0.0, z)
    return catalogue()["regions"].get(found[0]) if found else None


def star_value(star_type, mass):
    """What a star pays scanned, as the Survey overlay and Explore have it."""
    return stellar_types.star_value(star_type, mass)
