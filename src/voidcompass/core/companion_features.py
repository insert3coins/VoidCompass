"""Shared state and helpers for native companion features.

This module intentionally contains no Tk code so journal handling, persistence,
and regression tests can exercise the same logic used by the dashboard.
"""

from __future__ import annotations

import base64
import gzip
import io
import json
import math
import os

from voidcompass.core.version import APP_VERSION
from voidcompass.core.persistence_queue import persistence_queue
from voidcompass.powerplay.powerplay_operations import fresh_powerplay_state


DEFAULT_STATE = {
    "loadout": None,
    # Last complete Loadout observed for each ShipID.  Engineering plans bind
    # to these physical slots and stay available while another hull is active.
    "fleet_loadouts": {},
    "stored_ships": None,
    "powerplay": fresh_powerplay_state(),
    "missions": {},
    "statistics": None,
    "statistics_updated": None,
    "unsold_exploration_cr": 0,
    "unsold_bio_cr": 0,
    "unsold_bio_bonus_potential_cr": 0,
    # 6.0.3: each body you've scanned yourself and not sold (exploration/unsold_carto); unsold_exploration_cr is
    # their worth. The journals rebuild it at start-up.
    "unsold_bodies": {},
    "last_exploration_sale": None,
    "last_bio_sale": None,
    "exploration_data_lost_at": None,
    # 5.5.12: each surface vehicle's tank, learnt from the fullest reading
    # seen (the game never says), so its fuel can be a percentage.
    "surface_tanks": {},
}

def unsold_bio_value(state):
    """What the unsold exobiology will sell for at Vista Genomics.

    Each sample is worth its species' base value, and four times that again
    when the commander is the first to log the species on its body. On a
    first-footfall body that is certain (228 of 228 such samples paid it in
    the developer's journals), so that bonus is counted as earned. Bodies
    others had already set foot on usually pay it too, but not always, so it
    is not claimed there.
    """
    state = state or {}
    try:
        return max(0, int(state.get("unsold_bio_cr") or 0)) + max(0, int(state.get("unsold_bio_bonus_potential_cr") or 0))
    except (TypeError, ValueError):
        return 0


MISSION_KINDS = (
    ("delivery", "delivery"), ("collect", "collect"), ("salvage", "salvage"),
    ("mining", "mining"), ("courier", "courier"), ("passenger", "passenger"),
    ("massacre", "combat"), ("assassin", "combat"), ("hack", "combat"),
    ("piracy", "piracy"), ("rescue", "rescue"), ("donation", "donation"),
)

FSD_INJECTION_RECIPES = {
    "basic": {"carbon": 1, "vanadium": 1, "germanium": 1},
    "standard": {"carbon": 1, "vanadium": 1, "germanium": 1, "cadmium": 1, "niobium": 1},
    "premium": {"carbon": 1, "germanium": 1, "niobium": 1, "arsenic": 1,
                "polonium": 1, "yttrium": 1},
}
FSD_INJECTION_BOOST = {"basic": 25, "standard": 50, "premium": 100}

SHIP_CHANGE_EVENTS = {"ShipyardBuy", "ShipyardNew", "ShipyardSwap"}
SHIP_COMPANION_EVENTS = SHIP_CHANGE_EVENTS | {"SetUserShipName", "ShipyardSell"}
SHIP_DETAIL_FIELDS = {
    "ModulesValue": "modules_value",
    "HullHealth": "hull_health",
    "MaxJumpRange": "max_jump_range",
    "Rebuy": "rebuy",
    "CargoCapacity": "cargo_capacity",
    "FuelLevel": "fuel_level",
    "FuelCapacity": "fuel_capacity",
    "GameMode": "game_mode",
    "Group": "group",
}
SHIP_RESET_FIELDS = {
    "ship", "ship_localised", "ship_id", "ship_name", "ship_ident",
    *SHIP_DETAIL_FIELDS.values(),
}


def fresh_state():
    return json.loads(json.dumps(DEFAULT_STATE))


def load_state(path):
    state = fresh_state()
    if not path or not os.path.exists(path):
        return state
    try:
        with open(path, "r", encoding="utf-8") as handle:
            loaded = json.load(handle)
        if isinstance(loaded, dict):
            state.update({key: value for key, value in loaded.items() if key in state})
            # Older builds stored a single biology estimate that sometimes
            # included a presumed 5x first-footfall bonus. Its exact split
            # cannot be reconstructed, so migrate it to a conservative range.
            if ("unsold_bio_bonus_potential_cr" not in loaded
                    and int(loaded.get("unsold_bio_cr") or 0) > 0):
                legacy = int(loaded.get("unsold_bio_cr") or 0)
                base = (legacy + 4) // 5
                state["unsold_bio_cr"] = base
                state["unsold_bio_bonus_potential_cr"] = legacy - base
    except Exception:
        pass
    return state


def save_state(path, state):
    if not path:
        return
    try:
        persistence_queue().submit_json(path, state, indent=2, delay_s=0.75)
    except Exception:
        pass


def edsy_url(loadout):
    compact = json.dumps(loadout, ensure_ascii=False, sort_keys=True,
                         separators=(",", ":")).encode("utf-8")
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="w") as archive:
        archive.write(compact)
    encoded = base64.urlsafe_b64encode(buf.getvalue()).decode().replace("=", "%3D")
    return "https://edsy.org/#/I=" + encoded


def slef(loadout):
    return json.dumps([{
        "header": {"appName": "VoidCompass", "appVersion": APP_VERSION},
        "data": loadout,
    }], ensure_ascii=False)


def fsd_injections(raw_counts):
    return {
        tier: min(int(raw_counts.get(symbol, 0)) // needed
                  for symbol, needed in recipe.items())
        for tier, recipe in FSD_INJECTION_RECIPES.items()
    }


def surface_distance_m(lat1, lon1, lat2, lon2, radius_m):
    if None in (lat1, lon1, lat2, lon2) or not radius_m:
        return None
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius_m * math.asin(math.sqrt(a))


def sample_clearance(points, position, colony_m):
    if not points or not position:
        return None
    distances = []
    for point in points:
        if point.get("body") != position.get("body"):
            continue
        distance = surface_distance_m(
            point.get("lat"), point.get("lon"), position.get("lat"),
            position.get("lon"), position.get("radius_m"),
        )
        if distance is not None:
            distances.append(distance)
    if not distances:
        return None
    minimum = min(distances)
    return {
        "distances_m": [round(value) for value in distances],
        "min_distance_m": round(minimum),
        "clear": minimum >= colony_m if colony_m else None,
    }


def mission_kind(name):
    lowered = (name or "").lower()
    return next((kind for needle, kind in MISSION_KINDS if needle in lowered), "other")


def mission_from_event(event):
    mission_id = event.get("MissionID")
    if mission_id is None:
        return None
    internal_name = event.get("Name") or ""
    commodity = (event.get("Commodity") or "").strip("$;")
    commodity = commodity.removesuffix("_Name").removesuffix("_name").lower()
    return {
        "id": mission_id,
        "name": event.get("LocalisedName") or event.get("Name_Localised") or internal_name,
        "internal_name": internal_name,
        "kind": mission_kind(internal_name),
        "faction": event.get("Faction"),
        "commodity": event.get("Commodity_Localised") or commodity or None,
        "commodity_symbol": commodity or None,
        "count": event.get("Count"),
        "destination_system": event.get("DestinationSystem"),
        "destination_station": event.get("DestinationStation"),
        "destination_settlement": event.get("DestinationSettlement"),
        "target": event.get("Target") or event.get("Target_Localised"),
        "target_type": event.get("TargetType") or event.get("TargetType_Localised"),
        "target_faction": event.get("TargetFaction"),
        "kill_count": event.get("KillCount"),
        "reward": event.get("Reward") or 0,
        "wing": bool(event.get("Wing")),
        "illegal": bool(event.get("Illegal")) or any(
            marker in internal_name.casefold()
            for marker in ("illegal", "smuggl", "covert")
        ),
        "passenger_count": event.get("PassengerCount"),
        "passenger_vips": bool(event.get("PassengerVIPs")),
        "passenger_wanted": bool(event.get("PassengerWanted")),
        "passenger_type": event.get("PassengerType"),
        "expiry": event.get("Expiry"),
        "accepted": event.get("timestamp"),
    }


def community_goal(row):
    """5.7.6: one community goal from the journal's CommunityGoal event."""
    row = row or {}
    top = row.get("TopTier") if isinstance(row.get("TopTier"), dict) else {}

    def tier(value):
        digits = "".join(ch for ch in str(value or "") if ch.isdigit())
        return int(digits) if digits else 0

    return {"title": str(row.get("Title") or "").strip(), "system": str(row.get("SystemName") or ""),
            "market": str(row.get("MarketName") or ""), "expiry": row.get("Expiry"),
            "complete": bool(row.get("IsComplete")), "contribution": row.get("PlayerContribution"),
            "contributors": row.get("NumContributors"), "percentile": row.get("PlayerPercentileBand"),
            "tier": tier(row.get("TierReached")), "top_tier": tier(top.get("Name"))}


def normalise_stored_ship(record):
    return {
        "type": record.get("ShipType_Localised") or record.get("ShipType") or "Unknown ship",
        "type_symbol": record.get("ShipType"), "ship_id": record.get("ShipID"),
        "name": record.get("Name"), "value": record.get("Value"),
        "hot": bool(record.get("Hot")), "system": record.get("StarSystem"),
        "transfer_cr": record.get("TransferPrice"), "transfer_s": record.get("TransferTime"),
        "in_transit": bool(record.get("InTransit")),
    }


def _same_ship_id(left, right):
    if left is None or right is None:
        return False
    return str(left) == str(right)


def _same_ship_symbol(left, right):
    if not left or not right:
        return False
    return str(left).casefold() == str(right).casefold()


def is_ship(symbol):
    """A ship of one's own (not a suit, an SRV or the Nomad (lander01), the Rhino (mev_rhino), a fighter or a taxi)."""
    text = str(symbol or "").casefold()
    if not text:
        return False
    return not any(part in text for part in ("suit", "srv", "testbuggy", "buggy", "lander", "mev_", "fighter", "taxi", "_npc"))


def update_active_ship(current, event, raw):
    """Reduce one journal ship event into the active mothership identity."""
    ship = dict(current or {})
    raw = raw if isinstance(raw, dict) else {}
    before = dict(ship)

    if event == "SetUserShipName":
        # Elite also emits this event for SRVs. Only the active ship ID may
        # update the mothership shown throughout the Commander Profile.
        if not _same_ship_id(ship.get("ship_id"), raw.get("ShipID")):
            return ship, False
        if "UserShipName" in raw:
            ship["ship_name"] = raw.get("UserShipName")
        if "UserShipId" in raw:
            ship["ship_ident"] = raw.get("UserShipId")
        return ship, ship != before

    if event not in ("Loadout", "LoadGame") and event not in SHIP_CHANGE_EVENTS:
        return ship, False

    # LoadGame's Ship is whatever you logged in in: your suit on foot, or the
    # SRV, the Rhino or the Nomad you were driving (6.0.1). None of them is
    # your ship. Retain the last journal-confirmed one until a real
    # Loadout/shipyard event arrives.
    if event == "LoadGame" and raw.get("Ship") and not is_ship(raw.get("Ship")):
        return ship, False

    if event in ("ShipyardBuy", "ShipyardSwap"):
        incoming_type = raw.get("ShipType")
        incoming_localised = raw.get("ShipType_Localised")
        incoming_id = raw.get("ShipID") if event == "ShipyardSwap" else None
        identity_changed = True
    elif event == "ShipyardNew":
        incoming_type = raw.get("ShipType")
        incoming_localised = raw.get("ShipType_Localised")
        incoming_id = raw.get("NewShipID")
        identity_changed = True
    else:
        incoming_type = raw.get("Ship")
        incoming_localised = raw.get("Ship_Localised")
        incoming_id = raw.get("ShipID")
        current_id = ship.get("ship_id")
        current_type = ship.get("ship")
        identity_changed = bool(
            (incoming_id is not None and current_id is not None
             and not _same_ship_id(incoming_id, current_id))
            or (incoming_type and current_type
                and not _same_ship_symbol(incoming_type, current_type))
        )

    if identity_changed:
        for key in SHIP_RESET_FIELDS:
            ship.pop(key, None)

    if incoming_type is not None:
        ship["ship"] = incoming_type
    if incoming_localised is not None:
        ship["ship_localised"] = incoming_localised
    if incoming_id is not None:
        ship["ship_id"] = incoming_id

    if event in ("Loadout", "LoadGame"):
        # Empty names and identifiers are real values for newly purchased
        # ships; never retain the outgoing vessel's identity in their place.
        if "ShipName" in raw:
            ship["ship_name"] = raw.get("ShipName")
        if "ShipIdent" in raw:
            ship["ship_ident"] = raw.get("ShipIdent")
        for source, target in SHIP_DETAIL_FIELDS.items():
            if source in raw:
                ship[target] = raw.get(source)

    return ship, ship != before


def own_ship(ship, loadout=None):
    """``ship`` if it is one, not an SRV an earlier version took for it when you logged in sitting in one (6.0.1). Else your last
    loadout's, or nothing until Elite names it."""
    kept = ship if isinstance(ship, dict) else {}
    if is_ship(kept.get("ship")):
        return kept
    if isinstance(loadout, dict) and is_ship(loadout.get("Ship")):
        return update_active_ship({}, "Loadout", loadout)[0]
    return {} if kept.get("ship") else kept


def _remove_stored_ship(rows, ship_id):
    if ship_id is None:
        return list(rows or []), False
    filtered = [row for row in rows or []
                if not _same_ship_id((row or {}).get("ship_id"), ship_id)]
    return filtered, len(filtered) != len(rows or [])


def update_ship_companion_state(state, event, raw):
    """Keep the cached loadout and stored fleet aligned with shipyard events."""
    raw = raw if isinstance(raw, dict) else {}
    changed = False

    if event in SHIP_CHANGE_EVENTS:
        # Shipyard events arrive before the new ship's complete Loadout. Keep a
        # provisional current ship so HTML workspaces switch immediately, then
        # replace it with the authoritative physical slots on Loadout.
        incoming_id = raw.get("ShipID") if event == "ShipyardSwap" else raw.get("NewShipID")
        incoming_type = raw.get("ShipType")
        provisional = {
            "event": event,
            "ShipID": incoming_id if incoming_id is not None else "pending-current",
            "Ship": incoming_type or "",
            "Ship_Localised": raw.get("ShipType_Localised"),
            "ShipName": raw.get("ShipName") or raw.get("UserShipName") or "",
            "ShipIdent": raw.get("ShipIdent") or raw.get("UserShipId") or "",
            "Modules": [],
            "Provisional": True,
        }
        if state.get("loadout") != provisional:
            state["loadout"] = provisional
            changed = True
    elif event == "SetUserShipName" and isinstance(state.get("loadout"), dict):
        loadout = state["loadout"]
        if _same_ship_id(loadout.get("ShipID"), raw.get("ShipID")):
            if "UserShipName" in raw and loadout.get("ShipName") != raw.get("UserShipName"):
                loadout["ShipName"] = raw.get("UserShipName")
                changed = True
            if "UserShipId" in raw and loadout.get("ShipIdent") != raw.get("UserShipId"):
                loadout["ShipIdent"] = raw.get("UserShipId")
                changed = True

    fleet = state.get("stored_ships")
    if not isinstance(fleet, dict):
        return changed

    fleet_changed = False
    here = list(fleet.get("here") or [])
    remote = list(fleet.get("remote") or [])
    target_id = {
        "ShipyardNew": raw.get("NewShipID"),
        "ShipyardSwap": raw.get("ShipID"),
        "ShipyardSell": raw.get("SellShipID") or raw.get("ShipID"),
    }.get(event)
    if target_id is not None:
        here, here_changed = _remove_stored_ship(here, target_id)
        remote, remote_changed = _remove_stored_ship(remote, target_id)
        fleet_changed = fleet_changed or here_changed or remote_changed

    if event in ("ShipyardBuy", "ShipyardSwap") and raw.get("StoreShipID") is not None:
        stored_id = raw.get("StoreShipID")
        here, _ = _remove_stored_ship(here, stored_id)
        remote, _ = _remove_stored_ship(remote, stored_id)
        here.append(normalise_stored_ship({
            "ShipID": stored_id,
            "ShipType": raw.get("StoreOldShip"),
            "StarSystem": raw.get("StarSystem"),
        }))
        fleet_changed = True

    if fleet_changed:
        fleet["here"] = here
        fleet["remote"] = remote
        fleet["updated"] = raw.get("timestamp") or fleet.get("updated")
    return changed or fleet_changed
