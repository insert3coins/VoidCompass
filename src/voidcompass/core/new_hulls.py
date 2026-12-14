"""Hulls and modules newer than the ship builder's tables (web/dashboard/materials-ships.json), until
tools/make_ship_data.py has them, and modules the game has taken away since. Keys are the journal's symbols; fields
are named as in those tables.

A hull's figures are its own, as the builder's tables give every other hull's: the shipyard and the store list a
new ship as sold, with its stock modules fitted (the Copperhead's 281 shields and 387 armour there are 220 and 215
with its stock shield generator and Lightweight Alloy).

The Ship Builder lists them in its shipyard, fills a hull it learns from your journal with them and fits the modules,
and the Discovery Cards show the hulls. A hull's slots are given whole (a Loadout names only the slots with something
fitted), by the game's slot names, and its stock fit by slot: the shipyard's price is the hull's and those modules'.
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


_SIZE_WORD = {0: "Tiny", 1: "Small", 2: "Medium", 3: "Large", 4: "Huge"}


def _slots(hardpoints, internal, cargo=()):
    """Hardpoints and utility mounts (size 0) and optional internals, in the game's order and by its names
    (LargeHardpoint1, TinyHardpoint3, Slot04_Size5...), as the builder's tables give every other hull's. `cargo`: the
    optional internals, by number, that take a Mk II cargo rack too, as a hull's own cargo slots do."""
    counts = {}
    mounts = []
    for size in hardpoints:
        counts[size] = counts.get(size, 0) + 1
        mounts.append({"class": size, "jname": f"{_SIZE_WORD[size]}Hardpoint{counts[size]}"})
    optional = [{"class": size, "jname": f"Slot{index:02d}_Size{size}", **({"alsoTakes": "Cargo"} if index in cargo else {})}
                for index, size in enumerate(internal, 1)]
    # Every hull's Planetary Approach Suite.
    optional.append({"class": 1, "eligible": {"pas": 1}, "name": "PlanetaryApproachSuite"})
    return {"hardpoints": mounts, "internal": optional}


NEW_HULLS = {
    "mediumsmuggler01": {   # the Copperhead (5.8.9, Law & Disorder)
        "name": "Copperhead", "manufacturer": "Faulcon DeLacy", "class": 2, "crew": 3, "speed": 270, "boost": 400,
        "baseShieldStrength": 220, "baseArmour": 215, "hullMass": 280, "minthrust": 78, "boostEnergy": 16,
        "heatCapacity": 460, "hardness": 55, "reserveFuelCapacity": 0.63, "hullCost": 71323989, "cost": 73249729,
        # Core slot sizes: power plant, thrusters, FSD, life support, power distributor, sensors, fuel tank. A Loadout
        # only shows the module fitted (a size 5 distributor in this size 7 slot).
        "standard": [6, 6, 5, 4, 7, 6, 5],
        # 5.9.1: two large and four medium hardpoints, four utility mounts and ten optional internals, as a Copperhead's
        # Loadout names them (Slot02_Size6 and Slot03_Size5 take Mk II cargo racks too); her handling and mass lock as
        # the game has them.
        "slots": _slots((3, 3, 2, 2, 2, 2, 0, 0, 0, 0), (6, 6, 5, 5, 5, 5, 4, 4, 2, 1), cargo=(2, 3)),
        "pitch": 31, "yaw": 21, "roll": 90, "boostInt": 5, "masslock": 16,
        # As the shipyard sells her, with Lightweight Alloy.
        "stock": {"MediumHardpoint1": "hpt_pulselaser_fixed_small", "MediumHardpoint2": "hpt_pulselaser_fixed_small",
                  "PowerPlant": "int_powerplant_size6_class1", "MainEngines": "int_engine_size6_class1",
                  "FrameShiftDrive": "int_hyperdrive_overcharge_size5_class1", "LifeSupport": "int_lifesupport_size4_class1",
                  "PowerDistributor": "int_powerdistributor_size7_class1", "Radar": "int_sensors_size6_class1",
                  "FuelTank": "int_fueltank_size5_class3", "Slot01_Size6": "int_shieldgenerator_size6_class1",
                  "Slot02_Size6": "int_cargorack_size5_class1", "Slot03_Size5": "int_cargorack_size5_class1",
                  "Slot04_Size5": "int_cargorack_size4_class1", "Slot08_Size4": "int_cargorack_size3_class1",
                  "Slot09_Size2": "int_supercruiseassist", "Slot10_Size1": "int_dockingcomputer_advanced",
                  "PlanetaryApproachSuite": "int_planetapproachsuite_advanced"},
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
    ("internal:x129055284", {"grp": "crl", "name": "Mk II Cargo Rack", "class": 5, "rating": "D", "cost": 190000, "cargo": 48,
                             "mass": 0, "restriction": "Cargo", "symbol": "int_largecargorack_size5_class1"}),
])
for _id, _row in NEW_MODULES.items():
    _row["id"] = _id.split(":", 1)[1]

# Mercenary recipes newer than the tables (Law & Disorder). Each starts as an article sold for Merc Coins (grade 1, as
# bought; `article` is its price), and an engineer takes it up a grade at a time for the materials and Merc Coins
# (`coins`) each grade asks; the engineers are the module's own at that grade. `features` are the changes as the
# builder's tables give every blueprint's (a weapon's `rof` is its time between shots: -0.2 fires a quarter faster);
# a grade always comes out the same, so there's no roll.
def _recipe(name, module, grp, symbols, article, grades):
    return {"name": name, "module": module, "grp": grp, "symbols": symbols, "article": article,
            "grades": {grade: {"features": dict(zip(keys, values)), **extra}
                       for grade, (keys, values, extra) in grades.items()}}


_RAPID = ("damage", "rof", "reload", "shotspeed", "thermload")
_COOL = ("eff", "integrity", "mass", "pgen")


def _heat_efficient(size):
    return _recipe("Heat Efficient", "Power Plant", "pp", f"_size{size}_class5$", 300, {
        1: (_COOL, (-0.1875, -0.0625, -0.05, -0.0375), {}),
        2: (_COOL, (-0.25, -0.0625, -0.0667, -0.0375),
            {"materials": {"sulphur": 1, "iron": 1, "conductivecomponents": 1}, "coins": 5}),
        3: (_COOL, (-0.375, -0.0833, -0.1, -0.05),
            {"materials": {"iron": 1, "conductivecomponents": 1, "heatexchangers": 1}, "coins": 8}),
        4: (_COOL, (-0.5639, -0.125, -0.1504, -0.075),
            {"materials": {"conductivecomponents": 1, "heatexchangers": 1, "conductiveceramics": 1, "heatvanes": 1},
             "coins": 15}),
        5: (_COOL, (-0.75, -0.188, -0.2, -0.1128),
            {"materials": {"decodedemissiondata": 1, "chemicalmanipulators": 1, "protoheatradiators": 1,
                           "exquisitefocuscrystals": 1}, "coins": 20}),
    })


NEW_BLUEPRINTS = {
    # The Rapid Plasma Accelerator: a large fixed plasma accelerator, 850 Merc Coins. What its upgrades cost in coins
    # isn't known yet.
    "PlasmaAccelerator_Rapid": _recipe("Rapid Plasma", "Plasma Accelerator", "pa", "^hpt_plasmaaccelerator_fixed_large$", 850, {
        1: (_RAPID, (-0.05, -0.05, -0.05, 0.101928, 0.01), {}),
        2: (_RAPID, (-0.066667, -0.066667, -0.066667, 0.140684, 0.01),
            {"materials": {"mechanicalscrap": 1, "vanadium": 1, "conductivecomponents": 1}}),
        3: (_RAPID, (-0.1, -0.1, -0.1, 0.226994, 0.013333),
            {"materials": {"mechanicalscrap": 1, "vanadium": 1, "electrochemicalarrays": 1}}),
        4: (_RAPID, (-0.150376, -0.150376, -0.150376, 0.385417, 0.02),
            {"materials": {"mechanicalequipment": 1, "highdensitycomposites": 1, "tin": 1, "polymercapacitors": 1}}),
        5: (_RAPID, (-0.2, -0.2, -0.2, 0.587302, 0.030075),
            {"materials": {"mechanicalcomponents": 1, "fedproprietarycomposites": 1, "embeddedfirmware": 1,
                           "militarysupercapacitors": 1}}),
    }),
    # The Heat Efficient Power Plants: 5A and 6A, 300 Merc Coins each.
    "PowerPlant_HeatEfficientS5C5": _heat_efficient(5),
    "PowerPlant_HeatEfficientS6C5": _heat_efficient(6),
}


def builder_blueprints():
    """NEW_BLUEPRINTS as the builder's tables give blueprints: {"blueprints": {key: {fdname, name, grades}}, "eligible":
    {grp: {key: {grades, symbols}}}}, each figure a [low, high] range (here the same: no roll)."""
    blueprints, eligible = {}, {}
    for key, recipe in NEW_BLUEPRINTS.items():
        blueprints[key] = {"fdname": key, "name": recipe["name"], "mercenary": recipe["article"],
                           "grades": {str(grade): {"features": {field: [value, value] for field, value in row["features"].items()}}
                                      for grade, row in recipe["grades"].items()}}
        eligible.setdefault(recipe["grp"], {})[key] = {"grades": {str(grade): {} for grade in recipe["grades"]},
                                                       "symbols": recipe["symbols"]}
    return {"blueprints": blueprints, "eligible": eligible}

# Kinds of module the game has taken away, refunded, since the tables were made: no longer sold. A saved build or a
# Loadout still reads one; the builder offers none, and the Materials page has no blueprints for them. Law & Disorder
# (4.5.0.0) took the Kill Warrant Scanner.
REMOVED_GROUPS = {"kw": "Kill Warrant Scanner"}
