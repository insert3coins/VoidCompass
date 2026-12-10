"""Hulls newer than the ship builder's table (web/dashboard/materials-ships.json), with the game shipyard's figures,
until tools/make_ship_data.py has them. Keys are the journal's ship symbols; fields are named as in that table.

The Ship Builder fills a hull it learns from your journal with them, and the Discovery Cards show them.
"""

from __future__ import annotations

NEW_HULLS = {
    "mediumsmuggler01": {   # the Copperhead (5.8.9, Law & Disorder)
        "name": "Copperhead", "manufacturer": "Faulcon DeLacy", "class": 2, "crew": 3, "speed": 277, "boost": 410, "baseShieldStrength": 281,
        "baseArmour": 387, "hullMass": 280, "cost": 73246730,
        # Core slot sizes: power plant, thrusters, FSD, life support, power distributor, sensors, fuel tank. A Loadout
        # only shows the module fitted (a size 5 distributor in this size 7 slot).
        "standard": [6, 6, 5, 4, 7, 6, 5],
    },
}
