"""Engineering into a kept Loadout (5.9.1).

The game writes no Loadout after EngineerCraft: only after outfitting, a ship change or a login. Anything that keeps
the ship's Loadout (the Ship Builder's fleet, the EDSY and Coriolis links) would show the ship as it was until then,
so each craft goes into the kept Loadout as the next one will have it.
"""

from __future__ import annotations

# What a craft says about the module, under the names a Loadout's Engineering uses.
_NOT_ENGINEERING = {"event", "timestamp", "Slot", "Module", "Ingredients", "ApplyExperimentalEffect"}


def _mass(engineering, base=None):
    return next((float(mod["Value"]) for mod in engineering.get("Modifiers") or ()
                 if isinstance(mod, dict) and mod.get("Label") == "Mass" and mod.get("Value") is not None), base)


def craft_into(loadout, raw, keep=None):
    """One EngineerCraft into a Loadout of the ship it was done on: its module's engineering (only the `keep` fields,
    when given), and the ship's mass with it. True when it changed."""
    if not isinstance(loadout, dict):
        return False
    at = str(raw.get("timestamp") or "")
    if str(loadout.get("timestamp") or "") > at:
        return False  # a later Loadout already has it
    slot, item = str(raw.get("Slot") or ""), str(raw.get("Module") or "").lower()
    row = next((row for row in loadout.get("Modules") or () if isinstance(row, dict) and row.get("Slot") == slot), None)
    if row is None or (item and str(row.get("Item") or "").lower() != item):
        return False
    old = row.get("Engineering") if isinstance(row.get("Engineering"), dict) else {}
    new = {key: value for key, value in raw.items()
           if value is not None and key not in _NOT_ENGINEERING and (keep is None or key in keep)}
    # A roll names no experimental; the module keeps the one it has while the blueprint stays the same.
    if not new.get("ExperimentalEffect") and old.get("ExperimentalEffect") and old.get("BlueprintName") == new.get("BlueprintName"):
        for key in ("ExperimentalEffect", "ExperimentalEffect_Localised"):
            if key in old and (keep is None or key in keep):
                new[key] = old[key]
    if new == old:
        return False
    base = next((float(mod["OriginalValue"]) for eng in (new, old) for mod in eng.get("Modifiers") or ()
                 if isinstance(mod, dict) and mod.get("Label") == "Mass" and mod.get("OriginalValue") is not None), None)
    if base is not None and isinstance(loadout.get("UnladenMass"), (int, float)):
        loadout["UnladenMass"] = round(loadout["UnladenMass"] + _mass(new, base) - _mass(old, base), 6)
    row["Engineering"] = new
    loadout["timestamp"] = at
    # The game's own jump range was for the ship as it was.
    loadout.pop("MaxJumpRange", None)
    return True
