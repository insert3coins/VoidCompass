"""Hulls and modules newer than the ship builder's tables (web/dashboard/materials-ships.json), until
tools/make_ship_data.py has them. Keys are the journal's symbols; fields are named as in those tables.

A hull's figures are its own, as the builder's tables give every other hull's: the shipyard and the store list a
new ship as sold, with its stock modules fitted (the Copperhead's 281 shields and 387 armour there are 220 and 215
with its stock shield generator and Lightweight Alloy).

The Ship Builder fills a hull it learns from your journal with them and fits the modules, and the Discovery Cards
show the hulls.
"""

from __future__ import annotations

# Every hull's armour does the same to it; only its mass and price are the hull's own.
_ARMOUR = (("grade1", "Lightweight Alloy", 0.8, -0.2, 0.0, -0.4), ("grade2", "Reinforced Alloy", 1.52, -0.2, 0.0, -0.4),
           ("grade3", "Military Grade Composite", 2.5, -0.2, 0.0, -0.4),
           ("mirrored", "Mirrored Surface Composite", 2.5, -0.75, 0.5, -0.5),
           ("reactive", "Reactive Surface Composite", 2.5, 0.25, -0.4, 0.2))


def _bulkheads(symbol, masses, costs):
    return [{"id": f"{symbol}_{grade}", "name": name, "mass": mass, "cost": cost, "hullboost": boost,
             "kinres": kin, "thermres": therm, "explres": expl, "causres": 0.0}
            for (grade, name, boost, kin, therm, expl), mass, cost in zip(_ARMOUR, masses, costs)]


NEW_HULLS = {
    "mediumsmuggler01": {   # the Copperhead (5.8.9, Law & Disorder)
        "name": "Copperhead", "manufacturer": "Faulcon DeLacy", "class": 2, "crew": 3, "speed": 270, "boost": 400,
        "baseShieldStrength": 220, "baseArmour": 215, "hullMass": 280, "minthrust": 78, "boostEnergy": 16,
        "heatCapacity": 460, "hardness": 55, "reserveFuelCapacity": 0.63, "hullCost": 71323989, "cost": 73249729,
        # Core slot sizes: power plant, thrusters, FSD, life support, power distributor, sensors, fuel tank. A Loadout
        # only shows the module fitted (a size 5 distributor in this size 7 slot).
        "standard": [6, 6, 5, 4, 7, 6, 5],
        "bulkheads": _bulkheads("mediumsmuggler01", (0, 26, 53, 53, 53), (0, 29299890, 65924760, 155802170, 172649610)),
    },
}

# The kinds of module new with them: (kind, label).
NEW_GROUPS = {
    "ssc": {"kind": "hardpoints", "label": "Scanner Scrambler"},
    "msn": {"kind": "hardpoints", "label": "Manifest Scan Neutraliser"},
    "fdml": {"kind": "hardpoints", "label": "FSD Destabiliser Mine Launcher"},
    "ess": {"kind": "internal", "label": "Emissions Sink Stabiliser"},
}

_COPPERHEAD = ["mediumsmuggler01"]


def _mine_launcher(fdid, size, word, cost, ammo):
    return (f"hardpoints:x{fdid}", {"grp": "fdml", "name": "FSD Destabiliser Mine Launcher", "class": size, "rating": "I",
                                    "mount": "F", "cost": cost, "mass": 4, "integrity": 51, "power": 0.4, "clip": 1,
                                    "ammo": ammo, "reload": 6.6, "symbol": f"hpt_fsddestabiliserminelauncher_fixed_{word}"})


# `ships`: the only hulls that can fit it.
NEW_MODULES = dict([
    ("hardpoints:x129051856", {"grp": "ssc", "name": "Scanner Scrambler", "class": 0, "rating": "F", "cost": 824070,
                               "mass": 0.5, "integrity": 20, "power": 0.2, "symbol": "hpt_scanjammer"}),
    ("hardpoints:x129051855", {"grp": "msn", "name": "Manifest Scan Neutraliser", "class": 0, "rating": "E", "cost": 1041480,
                               "mass": 3, "integrity": 70, "power": 0.4, "symbol": "hpt_manifestscanneutraliser",
                               "ships": _COPPERHEAD}),
    _mine_launcher(129051858, 1, "small", 1849790, 1),
    _mine_launcher(129051857, 2, "medium", 3768230, 2),
    _mine_launcher(129051859, 3, "large", 6256140, 4),
    ("internal:x129055283", {"grp": "ess", "name": "Emissions Sink Stabiliser", "class": 2, "rating": "F", "cost": 1345300,
                             "mass": 0, "integrity": 20, "power": 0.9, "symbol": "int_silentrunning_mkii_size2_class3",
                             "ships": _COPPERHEAD}),
    ("internal:x129055284", {"grp": "crl", "name": "MkII Cargo Rack", "class": 5, "rating": "D", "cost": 190000, "cargo": 48,
                             "mass": 0, "restriction": "Cargo", "symbol": "int_largecargorack_size5_class1"}),
])
for _id, _row in NEW_MODULES.items():
    _row["id"] = _id.split(":", 1)[1]

# Mk II cargo racks go only in a ship's dedicated cargo slots; the Copperhead has none and takes them in any.
ANY_SLOT_ON = {"crl": _COPPERHEAD}
