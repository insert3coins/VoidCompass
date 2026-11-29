"""Profile-local specialist workflow reducers for Void Compass.

The workflows mirror the useful local-only roles from elite-trader: mining
analytics, Combat/AX readiness, carrier planning, and exobiology surface pins.
No network service or account is required.
"""

from __future__ import annotations

import copy
import hashlib
import heapq
import json
import math
import os
import threading
import time
import uuid

from voidcompass.core.persistence_queue import persistence_queue
from datetime import datetime

from voidcompass.exploration import bio_values


MINING_EVENTS = {
    "AsteroidCracked", "BuyDrones", "Cargo", "CollectCargo", "Died",
    "EjectCargo", "LaunchDrone", "Loadout", "MarketSell", "MiningRefined",
    "ProspectedAsteroid", "SAASignalsFound", "FSSBodySignals", "SellDrones", "Shutdown",
    "LaunchSRV", "DockSRV", "RestockVehicle", "SRVDestroyed",
}
VEHICLE_EVENTS = {
    "LaunchSRV", "DockSRV", "RestockVehicle", "SRVDestroyed",
}
COMBAT_EVENTS = {
    "Bounty", "CapShipBond", "Cargo", "Died", "Docked",
    "FactionKillBond", "FighterDestroyed", "HeatDamage", "HullDamage",
    "Loadout", "Materials", "PVPKill", "RedeemVoucher", "ShipTargeted",
    "Shutdown", "Synthesis", "UnderAttack",
}
EXOBIO_EVENTS = {
    "ApproachBody", "CodexEntry", "Died", "FSDJump", "Location",
    "SAASignalsFound", "Scan", "ScanOrganic", "SellOrganicData", "Touchdown",
}


def _symbol(value):
    text = str(value or "").strip().strip("$;").lower()
    return text[:-5] if text.endswith("_name") else text


def _int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _float(value, default=None):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _epoch_ms(value=None):
    if isinstance(value, (int, float)):
        return int(value if value > 10_000_000_000 else value * 1000)
    if isinstance(value, str) and value:
        try:
            return int(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() * 1000)
        except ValueError:
            pass
    return int(time.time() * 1000)


def _inventory(event):
    result = {}
    for item in event.get("Inventory") or []:
        symbol = _symbol(item.get("Name") or item.get("Type"))
        if symbol:
            result[symbol] = {
                "name": item.get("Name_Localised") or symbol.replace("_", " ").title(),
                "count": _int(item.get("Count")),
                "stolen": _int(item.get("Stolen")),
            }
    return result


def _named_increment(bucket, symbol, name, count):
    if not symbol or not count:
        return
    row = bucket.setdefault(symbol, {
        "name": name or symbol.replace("_", " ").title(), "count": 0,
    })
    row["count"] += count
    if name:
        row["name"] = name


def _material_key(value):
    """Return a comparison key shared by journal symbols and localised names."""
    return "".join(
        character for character in _symbol(value).casefold()
        if character.isalnum()
    )


def _default_mining_plan():
    return {
        "target_material": "",
        "minimum_percent": 20.0,
        "cargo_goal_t": 0,
        "method": "auto",
    }


def _new_mining_session(ts, context=None):
    context = context or {}
    plan = {**_default_mining_plan(), **copy.deepcopy(context.get("plan") or {})}
    vehicle = str(context.get("vehicle") or "").strip()
    cargo_vessel = str(context.get("cargo_vessel") or "").strip()
    surface_mode = bool(context.get("in_srv") or vehicle or cargo_vessel.casefold() == "srv")
    cargo_count = max(0, _int(context.get("cargo_count")))
    return {
        "session_key": f"{ts}-{uuid.uuid4().hex[:10]}", "active": True,
        "started_ts": ts, "last_event_ts": ts, "ended_ts": None,
        "end_reason": None, "system": context.get("system"),
        "mode": "surface" if surface_mode else "asteroid",
        "vehicle": vehicle, "vehicle_id": context.get("vehicle_id"),
        "cargo_capacity": max(0, _int(context.get("cargo_capacity"))),
        "body": context.get("body"), "asteroids_prospected": 0,
        "asteroids_cracked": 0, "prospector_limpets": 0,
        "collector_limpets": 0, "other_limpets": 0, "limpets_bought": 0,
        "limpets_sold": 0, "limpet_buy_cost_cr": 0, "limpet_sale_cr": 0,
        "cargo_start": {}, "cargo_current": {}, "collected": {},
        "jettisoned": {}, "refined": {}, "prospected_materials": {},
        "motherlodes": {}, "sales": {}, "attributed_revenue_cr": 0,
        "plan": plan, "target_hits": 0, "qualified_rocks": 0,
        "target_total_pct": 0.0, "target_best_pct": 0.0,
        "prospect_log": [], "current_prospect": None,
        "last_refined_ts": None,
        # Rhino MiningRefined events are processing pulses rather than a
        # one-event/one-tonne receipt.  Surface haul accounting therefore
        # follows positive changes in the SRV Cargo count and survives cargo
        # transfers back to the mothership.
        "cargo_count_start": cargo_count,
        "cargo_count_current": cargo_count,
        "cargo_gained_t": 0,
        "cargo_removed_t": 0,
        "cargo_gain_unassigned_t": 0,
        "cargo_gained": {},
    }


def _new_combat_session(ts):
    return {
        "session_key": f"{ts}-{uuid.uuid4().hex[:10]}", "active": True,
        "started_ts": ts, "last_event_ts": ts, "ended_ts": None,
        "end_reason": None, "kills": 0, "pvp_kills": 0, "ax_kills": 0,
        "ax_kills_by_type": {}, "bounty_cr": 0, "bond_cr": 0,
        "redeemed_cr": 0, "damage_events": 0, "deaths": 0,
        "fighter_losses": 0, "synthesis": {}, "synthesis_materials": {},
        "ammo_start": None, "ammo_latest": None,
    }


def _defaults():
    return {
        "version": 1,
        "seen": [],
        "mining": {
            "last_cargo": {}, "loadout": None, "session": None,
            "history": [], "plan": _default_mining_plan(), "ring_scans": [],
            "surface_scans": [], "cargo_context": {},
        },
        "vehicles": {"observed": {}, "history": [], "active": None},
        "combat": {
            "loadout": None, "cargo": {}, "materials": {}, "target": None,
            "synthesis_lifetime": {}, "session": None, "history": [],
        },
        "carrier": {
            "weekly_upkeep_cr": None, "reserve_target_weeks": 8,
            "tritium_per_jump_t": None, "tritium_reserve_t": 0,
            "inventory": {}, "inventory_source": "not supplied", "route": [],
        },
        "exobiology": {
            "system": None, "system_address": None, "body_ids": {},
            "surveys": {}, "sampling": None, "last_sale_ts": None,
        },
    }


class SpecialistEngine:
    """Thread-safe JSON-backed reducer scoped to one commander profile."""

    def __init__(self, path):
        self._lock = threading.RLock()
        self.path = path
        self.position = None
        self.state = _defaults()
        self._dirty = False
        self._load()

    def switch(self, path):
        with self._lock:
            if self._dirty:
                self._save()
            self.path = path
            self.position = None
            self.state = _defaults()
            self._dirty = False
            self._load()

    def _load(self):
        try:
            with open(self.path, "r", encoding="utf-8") as handle:
                value = json.load(handle)
            if isinstance(value, dict):
                base = _defaults()
                for key in ("seen", "mining", "combat", "carrier", "exobiology", "vehicles"):
                    if isinstance(value.get(key), type(base[key])):
                        if isinstance(base[key], dict):
                            base[key].update(value[key])
                        else:
                            base[key] = value[key]
                base["mining"]["plan"] = {
                    **_default_mining_plan(),
                    **(base["mining"].get("plan") or {}),
                }
                self.state = base
        except (OSError, ValueError, TypeError):
            self.state = _defaults()

    def _save(self, immediate=False):
        self._revision = getattr(self, "_revision", 0) + 1
        persistence_queue().submit_json(
            self.path, indent=None, source=self._persistence_snapshot,
            delay_s=0.75, immediate=immediate,
        )
        self._dirty = False

    def _persistence_snapshot(self):
        with self._lock:
            return copy.deepcopy(self.state)

    def flush(self, wait=True):
        with self._lock:
            if self._dirty:
                self._save(immediate=wait)
        if wait:
            persistence_queue().flush(self.path, timeout=5.0)

    @staticmethod
    def _fallback_uid(event):
        raw = json.dumps(event, ensure_ascii=False, sort_keys=True, separators=(",", ":"), default=str)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def observe_event(self, event, event_uid=None, context=None, defer_save=False):
        if not isinstance(event, dict) or not event.get("event"):
            return False
        kind = event["event"]
        relevant = kind in MINING_EVENTS or kind in COMBAT_EVENTS or kind in EXOBIO_EVENTS or kind == "CargoTransfer"
        if not relevant:
            return False
        uid = str(event_uid or self._fallback_uid(event))
        with self._lock:
            if uid in self.state["seen"]:
                return False
            changed = False
            ts = _epoch_ms(event.get("timestamp"))
            if kind in MINING_EVENTS:
                changed |= self._observe_mining(event, ts, context or {})
            if kind in VEHICLE_EVENTS:
                changed |= self._observe_vehicle(event, ts, context or {})
            if kind in COMBAT_EVENTS:
                changed |= self._observe_combat(event, ts)
            if kind in EXOBIO_EVENTS:
                changed |= self._observe_exobiology(event, ts, context or {})
            if kind == "CargoTransfer" and (context or {}).get("at_own_carrier"):
                changed |= self._observe_carrier_transfer(event)
            if changed:
                self.state["seen"].append(uid)
                self.state["seen"] = self.state["seen"][-8000:]
                if defer_save:
                    self._dirty = True
                else:
                    self._save()
            return changed

    def update_cargo(self, inventory, vessel=None, capacity=None, vehicle=None):
        cargo = _inventory({"Inventory": list(inventory or [])})
        with self._lock:
            self._update_mining_cargo(
                cargo,
                vessel=vessel,
                count=sum(_int(row.get("count")) for row in cargo.values()),
                capacity=capacity,
                vehicle=vehicle,
            )
            self.state["combat"]["cargo"] = cargo
            self._save()

    def _update_mining_cargo(self, cargo=None, *, vessel=None, count=None,
                             capacity=None, vehicle=None):
        """Apply one cargo observation without confusing capacity and yield.

        Journal Cargo rows reliably expose the total count while Cargo.json
        supplies the commodity inventory.  Either can arrive first, so total
        gains are accumulated once and assigned to commodities when the
        detailed inventory becomes available.
        """
        state = self.state["mining"]
        previous_context = state.get("cargo_context") or {}
        vessel_name = str(vessel or previous_context.get("vessel") or "Ship")
        cargo_count = (
            max(0, _int(count)) if count is not None
            else sum(_int(row.get("count")) for row in (cargo or {}).values())
        )
        context = {
            "vessel": vessel_name,
            "capacity": max(0, _int(
                previous_context.get("capacity") if capacity is None else capacity
            )),
            "vehicle": str(
                previous_context.get("vehicle") if vehicle is None else vehicle
                or ""
            ),
            "count": cargo_count,
        }
        state["cargo_context"] = context
        if cargo is not None:
            state["last_cargo"] = copy.deepcopy(cargo)

        session = state.get("session") or {}
        if not session.get("active"):
            return
        surface = str(session.get("mode") or "").casefold() == "surface"
        applies = (
            vessel_name.casefold() == "srv" if surface
            else vessel_name.casefold() != "srv"
        )
        if not applies:
            return

        if surface and "cargo_gained_t" not in session:
            # Keep an active pre-5.4.2.3 Rhino session continuous.  Earlier
            # builds retained current/start inventories but did not accumulate
            # transfers, so preserve their truthful positive delta as the
            # migration baseline before accepting new live cargo changes.
            legacy_gained = {}
            for symbol in set(session.get("cargo_start") or {}) | set(session.get("cargo_current") or {}):
                current_row = (session.get("cargo_current") or {}).get(symbol) or {}
                gained = max(
                    0,
                    _int(current_row.get("count"))
                    - _int(((session.get("cargo_start") or {}).get(symbol) or {}).get("count")),
                )
                if gained:
                    legacy_gained[symbol] = {
                        "name": current_row.get("name") or symbol.replace("_", " ").title(),
                        "count": gained,
                    }
            legacy_total = sum(_int(row.get("count")) for row in legacy_gained.values())
            legacy_current = sum(
                _int(row.get("count"))
                for row in (session.get("cargo_current") or {}).values()
            )
            session.update(
                cargo_gained=legacy_gained,
                cargo_gained_t=legacy_total,
                cargo_removed_t=0,
                cargo_gain_unassigned_t=0,
                cargo_count_start=sum(
                    _int(row.get("count"))
                    for row in (session.get("cargo_start") or {}).values()
                ),
                cargo_count_current=legacy_current,
            )

        previous_count = session.get("cargo_count_current")
        if previous_count is None:
            previous_count = session.get("cargo_count_start")
        if previous_count is None:
            previous_count = cargo_count
        delta = cargo_count - max(0, _int(previous_count))
        session["cargo_count_current"] = cargo_count
        if surface and delta > 0:
            session["cargo_gained_t"] = _int(session.get("cargo_gained_t")) + delta
            session["cargo_gain_unassigned_t"] = (
                _int(session.get("cargo_gain_unassigned_t")) + delta
            )
        elif surface and delta < 0:
            session["cargo_removed_t"] = _int(session.get("cargo_removed_t")) - delta

        if cargo is None:
            return
        previous_cargo = session.get("cargo_current") or {}
        if surface:
            increases = []
            for symbol, row in cargo.items():
                gained = max(
                    0,
                    _int(row.get("count"))
                    - _int((previous_cargo.get(symbol) or {}).get("count")),
                )
                if gained:
                    increases.append((symbol, row, gained))
            budget = max(0, _int(session.get("cargo_gain_unassigned_t")))
            gained_bucket = session.setdefault("cargo_gained", {})
            for symbol, row, observed in increases:
                attributed = min(observed, budget)
                if not attributed:
                    continue
                _named_increment(
                    gained_bucket, symbol, row.get("name") or symbol, attributed,
                )
                budget -= attributed
            session["cargo_gain_unassigned_t"] = budget
        session["cargo_current"] = copy.deepcopy(cargo)

    def _observe_vehicle(self, event, ts, context):
        """Retain vehicles actually observed in this commander's journals."""
        state = self.state["vehicles"]
        kind = str(event.get("event") or "")
        vehicle_id = event.get("ID")
        event_symbol = _symbol(
            event.get("SRVType") or event.get("Type") or event.get("Vehicle")
        )
        symbol = event_symbol or _symbol(context.get("vehicle"))
        name = str(
            event.get("SRVType_Localised") or event.get("Type_Localised")
            or context.get("vehicle") or symbol.replace("_", " ").title()
        ).strip()
        if not symbol and vehicle_id is None and kind != "SRVDestroyed":
            return False
        key = (
            str(vehicle_id) if vehicle_id is not None
            else str(state.get("active")) if kind == "SRVDestroyed" and state.get("active")
            else symbol or "active"
        )
        observed = state.setdefault("observed", {})
        existing = observed.get(key) or {}
        record = {
            **existing,
            "id": vehicle_id if vehicle_id is not None else existing.get("id"),
            "symbol": symbol or existing.get("symbol") or "",
            "name": name or existing.get("name") or "Surface vehicle",
            "loadout": event.get("Loadout") or existing.get("loadout") or "",
            "last_event": kind, "last_seen_ts": ts,
            "destroyed": kind == "SRVDestroyed",
            "restocks": _int(existing.get("restocks")) + (1 if kind == "RestockVehicle" else 0),
            "launches": _int(existing.get("launches")) + (1 if kind == "LaunchSRV" else 0),
        }
        observed[key] = record
        history = state.setdefault("history", [])
        history.append({
            "timestamp": event.get("timestamp"), "ts": ts, "event": kind,
            "id": record.get("id"), "name": record.get("name"),
            "system": context.get("system"), "body": context.get("body"),
        })
        state["history"] = history[-200:]
        if kind == "LaunchSRV":
            state["active"] = key
        elif kind in {"DockSRV", "SRVDestroyed"}:
            state["active"] = None
        return True

    def update_position(self, position):
        lat = _float((position or {}).get("lat"))
        lon = _float((position or {}).get("lon"))
        radius = _float((position or {}).get("radius_m"))
        if lat is None or lon is None or not radius or radius <= 0:
            self.position = None
            return
        self.position = {
            "lat": lat, "lon": ((lon + 180) % 360) - 180,
            "radius_m": radius, "heading": _float((position or {}).get("heading")),
            "alt_m": _float((position or {}).get("alt_m")),
            "body": (position or {}).get("body"),
        }

    # Mining ---------------------------------------------------------
    def _ensure_mining(self, ts, context):
        state = self.state["mining"]
        session = state.get("session")
        if not session or not session.get("active"):
            context = dict(context or {})
            cargo_context = state.get("cargo_context") or {}
            if not context.get("vehicle"):
                context["vehicle"] = cargo_context.get("vehicle")
            if not context.get("cargo_vessel"):
                context["cargo_vessel"] = cargo_context.get("vessel")
            if not context.get("cargo_capacity"):
                context["cargo_capacity"] = cargo_context.get("capacity")
            if context.get("cargo_count") is None:
                context["cargo_count"] = cargo_context.get("count")
            context.setdefault("plan", state.get("plan") or {})
            session = _new_mining_session(ts, context)
            session["cargo_start"] = copy.deepcopy(state.get("last_cargo") or {})
            session["cargo_current"] = copy.deepcopy(state.get("last_cargo") or {})
            state["session"] = session
        session["last_event_ts"] = max(session.get("last_event_ts") or ts, ts)
        return session

    def _archive(self, workflow, reason, ts):
        state = self.state[workflow]
        session = state.get("session")
        if not session or not session.get("active"):
            return False
        session.update(active=False, ended_ts=ts, last_event_ts=ts, end_reason=str(reason))
        state["history"].insert(0, copy.deepcopy(session))
        state["history"] = state["history"][:30]
        return True

    def start_mining(self, context=None):
        with self._lock:
            if (self.state["mining"].get("session") or {}).get("active"):
                return False
            start_context = dict(context or {})
            start_context.setdefault("plan", self.state["mining"].get("plan") or {})
            self._ensure_mining(_epoch_ms(), start_context)
            self._save()
            return True

    def end_mining(self, reason="manual"):
        with self._lock:
            changed = self._archive("mining", reason, _epoch_ms())
            if changed:
                self._save()
            return changed

    def mining_active(self):
        with self._lock:
            session = self.state.get("mining", {}).get("session") or {}
            return bool(session.get("active"))

    def configure_mining(self, target_material="", minimum_percent=20,
                         cargo_goal_t=0, method="auto"):
        """Persist one commander mining plan and apply it to an active run."""
        method = str(method or "auto").strip().casefold()
        if method not in {"auto", "laser", "core", "subsurface", "surface"}:
            method = "auto"
        plan = {
            "target_material": str(target_material or "").strip()[:100],
            "minimum_percent": max(0.0, min(100.0, _float(minimum_percent, 20.0))),
            "cargo_goal_t": max(0, min(100000, _int(cargo_goal_t))),
            "method": method,
        }
        with self._lock:
            self.state["mining"]["plan"] = plan
            session = self.state["mining"].get("session")
            if session and session.get("active"):
                session["plan"] = copy.deepcopy(plan)
            self._save()
        return copy.deepcopy(plan)

    @staticmethod
    def _prospector_decision(plan, materials, motherlode=None):
        target = _material_key((plan or {}).get("target_material"))
        minimum = max(0.0, _float((plan or {}).get("minimum_percent"), 20.0))
        target_pct = 0.0
        target_name = str((plan or {}).get("target_material") or "").strip()
        if target:
            for item in materials or []:
                names = (item.get("Name"), item.get("Name_Localised"))
                if target in {_material_key(value) for value in names if value}:
                    target_pct = max(0.0, _float(item.get("Proportion"), 0.0))
                    target_name = item.get("Name_Localised") or item.get("Name") or target_name
                    break
            core_match = target in {
                _material_key(motherlode),
            } if motherlode else False
            if core_match:
                return "MINE", target_name, max(target_pct, 100.0), True
            if target_pct >= minimum:
                return "MINE", target_name, target_pct, True
            if target_pct > 0:
                return "OPTIONAL", target_name, target_pct, False
            return "SKIP", target_name, 0.0, False
        if motherlode:
            return "CORE", str(motherlode), 100.0, True
        return "ASSESS", "", 0.0, False

    def _observe_mining(self, event, ts, context):
        state = self.state["mining"]
        kind = event["event"]
        if kind == "Loadout":
            state["loadout"] = copy.deepcopy(event)
            return True
        if kind in {"SAASignalsFound", "FSSBodySignals"}:
            body = str(event.get("BodyName") or "")
            signals = []
            surface_mining = 0
            for item in event.get("Signals") or []:
                if not isinstance(item, dict):
                    continue
                name = item.get("Type_Localised") or item.get("Type")
                if name:
                    signals.append({"name": str(name), "count": max(0, _int(item.get("Count")))})
                if (str(item.get("Type") or "") == "$PlanetaryMiningLocation_Name;"
                        or str(name or "").casefold() == "planetary mining location"):
                    surface_mining += max(0, _int(item.get("Count")))
            if not signals:
                return False
            record = {
                "timestamp": event.get("timestamp"),
                "system": context.get("system"), "body": body,
                "system_address": event.get("SystemAddress"),
                "body_id": event.get("BodyID"), "signals": signals,
            }
            key = (str(record.get("system") or "").casefold(), body.casefold())
            if "ring" not in body.casefold():
                if not surface_mining:
                    return False
                record["mining_locations"] = surface_mining
                retained = [
                    row for row in state.get("surface_scans") or []
                    if (str(row.get("system") or "").casefold(),
                        str(row.get("body") or "").casefold()) != key
                ]
                state["surface_scans"] = [record, *retained][:200]
                return True
            retained = [
                row for row in state.get("ring_scans") or []
                if (str(row.get("system") or "").casefold(), str(row.get("body") or "").casefold()) != key
            ]
            state["ring_scans"] = [record, *retained][:200]
            return True
        if kind == "Cargo":
            inventory = event.get("Inventory")
            cargo = _inventory(event) if isinstance(inventory, list) else None
            self._update_mining_cargo(
                cargo,
                vessel=event.get("Vessel") or context.get("cargo_vessel"),
                count=event.get("Count"),
                capacity=context.get("cargo_capacity"),
                vehicle=context.get("vehicle"),
            )
            if state.get("session") and state["session"].get("active"):
                state["session"]["last_event_ts"] = ts
            return True
        if kind == "LaunchSRV":
            vehicle = str(
                event.get("SRVType_Localised") or event.get("SRVType")
                or context.get("vehicle") or "Surface vehicle"
            )
            capacity = 72 if "rhino" in vehicle.casefold() else 0
            state["cargo_context"] = {
                "vessel": "SRV", "capacity": capacity, "vehicle": vehicle,
                "count": 0,
            }
            session = state.get("session") or {}
            if session.get("active") and session.get("mode") != "surface":
                self._archive("mining", "surface_vehicle_launch", ts)
            return True
        if kind == "DockSRV":
            session = state.get("session") or {}
            state["cargo_context"] = {
                "vessel": "Ship", "capacity": 0, "vehicle": "", "count": 0,
            }
            if session.get("active") and session.get("mode") == "surface":
                self._archive("mining", "dock_srv", ts)
            return True
        if kind in {"RestockVehicle", "SRVDestroyed"}:
            if kind == "SRVDestroyed":
                session = state.get("session") or {}
                if session.get("active") and session.get("mode") == "surface":
                    self._archive("mining", "srv_destroyed", ts)
                state["cargo_context"] = {
                    "vessel": "Ship", "capacity": 0, "vehicle": "", "count": 0,
                }
                return True
            return False
        if kind in {"Died", "Shutdown"}:
            return self._archive("mining", kind.lower(), ts)
        session = state.get("session")
        if kind == "LaunchDrone":
            drone = str(event.get("Type") or "").casefold()
            if drone not in {"prospector", "collection"} and not session:
                return False
            session = self._ensure_mining(ts, context)
            key = "prospector_limpets" if drone == "prospector" else "collector_limpets" if drone == "collection" else "other_limpets"
            session[key] += 1
            return True
        if kind in {"ProspectedAsteroid", "MiningRefined", "AsteroidCracked", "BuyDrones"}:
            session = self._ensure_mining(ts, context)
        elif not session or not session.get("active"):
            return False
        else:
            session["last_event_ts"] = max(session.get("last_event_ts") or ts, ts)
        if kind == "BuyDrones":
            count = _int(event.get("Count"))
            session["limpets_bought"] += count
            session["limpet_buy_cost_cr"] += _int(event.get("TotalCost"), count * _int(event.get("BuyPrice")))
        elif kind == "SellDrones":
            count = _int(event.get("Count"))
            session["limpets_sold"] += count
            session["limpet_sale_cr"] += _int(event.get("TotalSale"), count * _int(event.get("SellPrice")))
        elif kind == "ProspectedAsteroid":
            session["asteroids_prospected"] += 1
            motherlode = _symbol(
                event.get("MotherlodeMaterial")
                or event.get("MotherlodeMaterial_Localised")
            )
            _named_increment(session["motherlodes"], motherlode, event.get("MotherlodeMaterial_Localised"), 1)
            raw_materials = [item for item in event.get("Materials") or [] if isinstance(item, dict)]
            for item in raw_materials:
                symbol = _symbol(item.get("Name") or item.get("Name_Localised"))
                if not symbol:
                    continue
                row = session["prospected_materials"].setdefault(symbol, {
                    "name": item.get("Name_Localised") or item.get("Name") or symbol,
                    "sightings": 0, "total_pct": 0.0, "best_pct": 0.0,
                })
                pct = max(0.0, _float(item.get("Proportion"), 0.0))
                row["sightings"] += 1
                row["total_pct"] += pct
                row["best_pct"] = max(row["best_pct"], pct)
            motherlode_name = event.get("MotherlodeMaterial_Localised") or event.get("MotherlodeMaterial")
            plan = {**_default_mining_plan(), **(session.get("plan") or state.get("plan") or {})}
            decision, target_name, target_pct, qualified = self._prospector_decision(
                plan, raw_materials, motherlode_name,
            )
            if target_pct > 0:
                session["target_hits"] = _int(session.get("target_hits")) + 1
                session["target_total_pct"] = _float(session.get("target_total_pct"), 0.0) + target_pct
                session["target_best_pct"] = max(_float(session.get("target_best_pct"), 0.0), target_pct)
            if qualified:
                session["qualified_rocks"] = _int(session.get("qualified_rocks")) + 1
            prospect = {
                "timestamp": event.get("timestamp"), "ts": ts,
                "decision": decision, "target": target_name,
                "target_pct": round(target_pct, 2), "qualified": bool(qualified),
                "content": event.get("Content_Localised") or event.get("Content"),
                "remaining": _float(event.get("Remaining")),
                "motherlode": motherlode_name,
                "materials": [
                    {
                        "name": item.get("Name_Localised") or item.get("Name"),
                        "percent": round(max(0.0, _float(item.get("Proportion"), 0.0)), 2),
                    }
                    for item in raw_materials
                ],
                # Refinery events can overlap collector work from older rocks;
                # this counter is explicitly "since this prospect", not an
                # invented per-asteroid yield claim.
                "refined_since_prospect": 0,
            }
            session["current_prospect"] = prospect
            session.setdefault("prospect_log", []).append(prospect)
            session["prospect_log"] = session["prospect_log"][-250:]
        elif kind == "AsteroidCracked":
            session["asteroids_cracked"] += 1
            current = session.get("current_prospect")
            if isinstance(current, dict):
                current["cracked"] = True
        elif kind == "MiningRefined":
            symbol = _symbol(event.get("Type") or event.get("Type_Localised"))
            _named_increment(session["refined"], symbol, event.get("Type_Localised") or event.get("Type"), max(1, _int(event.get("Count"), 1)))
            session["last_refined_ts"] = ts
            current = session.get("current_prospect")
            if isinstance(current, dict):
                current["refined_since_prospect"] = _int(current.get("refined_since_prospect")) + max(1, _int(event.get("Count"), 1))
        elif kind in {"CollectCargo", "EjectCargo"}:
            bucket = session["collected"] if kind == "CollectCargo" else session["jettisoned"]
            symbol = _symbol(event.get("Type") or event.get("Type_Localised"))
            _named_increment(bucket, symbol, event.get("Type_Localised") or event.get("Type"), max(1, _int(event.get("Count"), 1)))
        elif kind == "MarketSell":
            symbol = _symbol(event.get("Type") or event.get("Type_Localised"))
            refined = (session["refined"].get(symbol) or {}).get("count", 0)
            previous = (session["sales"].get(symbol) or {}).get("count", 0)
            sold = max(0, _int(event.get("Count")))
            attributable = min(max(0, refined - previous), sold)
            if attributable:
                total = _int(event.get("TotalSale"), sold * _int(event.get("SellPrice")))
                revenue = round(total * attributable / max(1, sold))
                _named_increment(session["sales"], symbol, event.get("Type_Localised") or event.get("Type"), attributable)
                session["sales"][symbol]["revenue_cr"] = session["sales"][symbol].get("revenue_cr", 0) + revenue
                session["attributed_revenue_cr"] += revenue
        return True

    # Combat ---------------------------------------------------------
    @staticmethod
    def _ammo_total(loadout):
        if not loadout:
            return None
        return sum(_int(row.get("AmmoInClip")) + _int(row.get("AmmoInHopper")) for row in loadout.get("Modules") or [] if row.get("AmmoInClip") is not None or row.get("AmmoInHopper") is not None)

    def _ensure_combat(self, ts):
        state = self.state["combat"]
        session = state.get("session")
        if not session or not session.get("active"):
            session = _new_combat_session(ts)
            ammo = self._ammo_total(state.get("loadout"))
            session.update(ammo_start=ammo, ammo_latest=ammo)
            state["session"] = session
        session["last_event_ts"] = max(session.get("last_event_ts") or ts, ts)
        return session

    def start_combat(self):
        with self._lock:
            if (self.state["combat"].get("session") or {}).get("active"):
                return False
            self._ensure_combat(_epoch_ms())
            self._save()
            return True

    def end_combat(self, reason="manual"):
        with self._lock:
            changed = self._archive("combat", reason, _epoch_ms())
            if changed:
                self._save()
            return changed

    @staticmethod
    def _is_thargoid(*values):
        text = " ".join(str(value or "") for value in values).casefold()
        return "thargoid" in text or "xeno" in text

    def _observe_combat(self, event, ts):
        state = self.state["combat"]
        kind = event["event"]
        if kind == "Loadout":
            state["loadout"] = copy.deepcopy(event)
            session = state.get("session")
            if session and session.get("active"):
                ammo = self._ammo_total(event)
                session["ammo_latest"] = ammo
                session["ammo_start"] = ammo if session.get("ammo_start") is None else session["ammo_start"]
            return True
        if kind == "Cargo":
            state["cargo"] = _inventory(event)
            return True
        if kind == "Materials":
            state["materials"] = {key: copy.deepcopy(event.get(key) or []) for key in ("Raw", "Manufactured", "Encoded")}
            return True
        if kind == "ShipTargeted":
            state["target"] = None if event.get("TargetLocked") is False else {
                "ship": event.get("Ship_Localised") or event.get("Ship"),
                "pilot": event.get("PilotName_Localised") or event.get("PilotName"),
                "faction": event.get("Faction"), "legal_status": event.get("LegalStatus"),
                "is_thargoid": self._is_thargoid(event.get("Faction"), event.get("Ship"), event.get("PilotName")),
            }
            return True
        if kind in {"Docked", "Shutdown"}:
            return self._archive("combat", kind.lower(), ts)
        if kind == "Died":
            session = state.get("session")
            if not session or not session.get("active"):
                return False
            session["deaths"] += 1
            return self._archive("combat", "died", ts)
        if kind == "Synthesis":
            name = _symbol(event.get("Name")) or "unknown"
            state["synthesis_lifetime"][name] = state["synthesis_lifetime"].get(name, 0) + 1
            session = state.get("session")
            if session and session.get("active"):
                session["synthesis"][name] = session["synthesis"].get(name, 0) + 1
                for item in event.get("Materials") or []:
                    material = _symbol(item.get("Name"))
                    if material:
                        session["synthesis_materials"][material] = session["synthesis_materials"].get(material, 0) + _int(item.get("Count"))
            return True
        starts = {"Bounty", "FactionKillBond", "CapShipBond", "PVPKill", "UnderAttack", "HeatDamage", "HullDamage", "FighterDestroyed"}
        if kind in starts:
            session = self._ensure_combat(ts)
        else:
            session = state.get("session")
            if not session or not session.get("active"):
                return False
        if kind in {"Bounty", "FactionKillBond"}:
            target = state.get("target") or {}
            session["kills"] += 1
            if kind == "Bounty":
                reward = event.get("TotalReward")
                if reward is None:
                    reward = sum(_int(row.get("Reward")) for row in event.get("Rewards") or [])
                session["bounty_cr"] += _int(reward)
            else:
                session["bond_cr"] += _int(event.get("Reward"))
            if self._is_thargoid(event.get("VictimFaction")) or target.get("is_thargoid"):
                session["ax_kills"] += 1
                ship = target.get("ship") or "Unknown Thargoid"
                session["ax_kills_by_type"][ship] = session["ax_kills_by_type"].get(ship, 0) + 1
            state["target"] = None
        elif kind == "CapShipBond":
            session["bond_cr"] += _int(event.get("Reward"))
        elif kind == "PVPKill":
            session["pvp_kills"] += 1
        elif kind in {"HeatDamage", "HullDamage"}:
            session["damage_events"] += 1
        elif kind == "FighterDestroyed":
            session["fighter_losses"] += 1
        elif kind == "RedeemVoucher":
            session["redeemed_cr"] += _int(event.get("Amount"))
        return True

    # Carrier explicit planning -------------------------------------
    def configure_carrier(self, weekly_upkeep_cr, target_weeks):
        with self._lock:
            plan = self.state["carrier"]
            plan["weekly_upkeep_cr"] = max(0, _int(weekly_upkeep_cr))
            plan["reserve_target_weeks"] = max(0, min(520, _int(target_weeks, 8)))
            self._save()

    def set_carrier_inventory(self, rows, source="commander inventory input"):
        inventory = {}
        for row in rows or []:
            name = str(row.get("name") or row.get("symbol") or "").strip()
            symbol = _symbol(row.get("symbol") or name.replace(" ", "_"))
            if symbol:
                inventory[symbol] = {"symbol": symbol, "name": name or symbol.title(), "count": max(0, _int(row.get("count")))}
        with self._lock:
            self.state["carrier"]["inventory"] = inventory
            self.state["carrier"]["inventory_source"] = source
            self._save()

    def plan_carrier_route(self, legs, per_jump=None, reserve=0):
        clean = []
        for row in legs or []:
            system = str(row.get("system") or "").strip()
            distance = _float(row.get("distance_ly"))
            fuel = _float(row.get("tritium_t"))
            if system or distance is not None or fuel is not None:
                clean.append({"system": system, "distance_ly": distance, "tritium_t": fuel})
        with self._lock:
            plan = self.state["carrier"]
            plan["route"] = clean
            plan["tritium_per_jump_t"] = _float(per_jump)
            plan["tritium_reserve_t"] = max(0, _int(reserve))
            self._save()

    def _observe_carrier_transfer(self, event):
        inventory = self.state["carrier"]["inventory"]
        changed = False
        for row in event.get("Transfers") or []:
            symbol = _symbol(row.get("Type"))
            if not symbol:
                continue
            count = _int(row.get("Count"))
            direction = str(row.get("Direction") or "").casefold()
            delta = count if direction == "tocarrier" else -count if direction == "toship" else 0
            current = inventory.setdefault(symbol, {"symbol": symbol, "name": row.get("Type_Localised") or symbol.title(), "count": 0})
            current["count"] = max(0, _int(current.get("count")) + delta)
            changed = changed or bool(delta)
        if changed:
            self.state["carrier"]["inventory_source"] = "commander input plus own-carrier CargoTransfer deltas"
        return changed

    # Exobiology -----------------------------------------------------
    @staticmethod
    def _survey_key(system_address, system, body):
        return f"{system_address if system_address is not None else system or 'unknown'}|{body or 'Unknown body'}"

    def _survey(self, body, radius=None, body_id=None):
        state = self.state["exobiology"]
        body = body or "Unknown body"
        key = self._survey_key(state.get("system_address"), state.get("system"), body)
        survey = state["surveys"].setdefault(key, {
            "key": key, "system": state.get("system"), "system_address": state.get("system_address"),
            "body": body, "body_id": body_id, "radius_m": radius,
            "signal_count": None, "genuses": [], "pins": [], "completed": {}, "updated_ts": None,
        })
        if radius:
            survey["radius_m"] = radius
        if body_id is not None:
            survey["body_id"] = body_id
        return survey

    def _body_name(self, event, context):
        explicit = event.get("BodyName")
        if explicit:
            return explicit
        body = event.get("Body")
        if isinstance(body, str):
            return body
        mapped = self.state["exobiology"].get("body_ids", {}).get(str(body))
        return (mapped or {}).get("name") or context.get("body") or (self.position or {}).get("body")

    def _add_surface_pin(self, survey, kind, label, ts, source, metadata=None, position=None):
        point = position or self.position
        if not point:
            return None
        pin = {
            "id": uuid.uuid4().hex, "kind": kind, "label": label,
            "lat": point["lat"], "lon": point["lon"], "heading": point.get("heading"),
            "alt_m": point.get("alt_m"), "timestamp": ts, "source": source,
            "metadata": metadata or {},
        }
        survey["pins"].append(pin)
        survey["pins"] = survey["pins"][-500:]
        survey["updated_ts"] = ts
        return pin

    def _observe_exobiology(self, event, ts, context):
        state = self.state["exobiology"]
        kind = event["event"]
        if kind in {"Location", "FSDJump"}:
            old = state.get("system_address")
            state["system"] = event.get("StarSystem") or event.get("SystemName")
            state["system_address"] = event.get("SystemAddress")
            if old is not None and old != state["system_address"]:
                state["body_ids"] = {}
                state["sampling"] = None
            return True
        if kind == "ApproachBody":
            self._survey(self._body_name(event, context), body_id=event.get("BodyID"))["updated_ts"] = ts
            return True
        if kind == "Scan":
            body = self._body_name(event, context)
            body_id = event.get("BodyID")
            radius = _float(event.get("Radius"))
            if body_id is not None and body:
                state["body_ids"][str(body_id)] = {"name": body, "radius_m": radius}
            self._survey(body, radius, body_id)["updated_ts"] = ts
            return True
        if kind == "SAASignalsFound":
            survey = self._survey(self._body_name(event, context), body_id=event.get("BodyID"))
            for row in event.get("Signals") or []:
                if "biological" in str(row.get("Type") or "").casefold():
                    survey["signal_count"] = _int(row.get("Count"))
            survey["genuses"] = [{"symbol": row.get("Genus"), "name": row.get("Genus_Localised") or row.get("Genus")} for row in event.get("Genuses") or [] if row.get("Genus")]
            survey["updated_ts"] = ts
            return True
        if kind == "ScanOrganic":
            body = self._body_name(event, context)
            body_id = event.get("Body") if not isinstance(event.get("Body"), str) else None
            mapped = state["body_ids"].get(str(body_id)) if body_id is not None else None
            radius = (self.position or {}).get("radius_m") or (mapped or {}).get("radius_m")
            survey = self._survey(body, radius, body_id)
            scan_type = event.get("ScanType")
            genus = event.get("Genus_Localised") or event.get("Genus")
            species = event.get("Species_Localised") or event.get("Species")
            variant = event.get("Variant_Localised") or event.get("Variant")
            previous = state.get("sampling") or {}
            same = previous.get("species") == species and previous.get("survey_key") == survey["key"]
            group = previous.get("sample_group") if same else uuid.uuid4().hex
            progress = 3 if scan_type == "Analyse" else 1 if scan_type == "Log" or not same else min(3, _int(previous.get("progress"), 1) + 1)
            # Startup catch-up has no trustworthy historic Status position. Keep
            # the sample/completion record, but never pin it at today's location.
            if not context.get("historical"):
                self._add_surface_pin(survey, "organic_sample", variant or species or genus or "Organic sample", ts, "ScanOrganic", {
                    "scan_type": scan_type, "sample_group": group, "progress": progress,
                    "genus": genus, "species": species, "variant": variant,
                })
            if scan_type == "Analyse":
                key = str(species or genus or "unknown")
                completed = survey["completed"].setdefault(key, {"genus": genus, "species": species, "variant": variant, "count": 0})
                completed["count"] += 1
                completed["last_completed_ts"] = ts
                state["sampling"] = None
            else:
                state["sampling"] = {
                    "survey_key": survey["key"], "body": survey["body"],
                    "sample_group": group, "genus": genus, "species": species,
                    "variant": variant, "progress": progress,
                    "colony_m": bio_values.GENUS_COLONY_M.get(genus),
                }
            return True
        if kind in {"Touchdown", "CodexEntry"}:
            if context.get("historical") or not self.position:
                return False
            survey = self._survey(self._body_name(event, context), self.position.get("radius_m"))
            label = "Landing site" if kind == "Touchdown" else event.get("Name_Localised") or event.get("Name") or "Codex discovery"
            self._add_surface_pin(survey, "landing" if kind == "Touchdown" else "codex", label, ts, kind)
            return True
        if kind == "Died":
            state["sampling"] = None
            return True
        if kind == "SellOrganicData":
            state["last_sale_ts"] = ts
            return True
        return False

    def add_pin(self, label, kind="waypoint"):
        with self._lock:
            if not self.position:
                raise ValueError("A live surface position is required")
            survey = self._survey(self.position.get("body"), self.position.get("radius_m"))
            pin = self._add_surface_pin(survey, str(kind), str(label or "Waypoint"), _epoch_ms(), "manual")
            self._save()
            return pin

    def remove_pin(self, pin_id):
        with self._lock:
            for survey in self.state["exobiology"]["surveys"].values():
                before = len(survey.get("pins") or [])
                survey["pins"] = [row for row in survey.get("pins") or [] if row.get("id") != pin_id or row.get("source") != "manual"]
                if len(survey["pins"]) != before:
                    self._save()
                    return True
            return False

    @staticmethod
    def _surface_vector(origin, destination, radius):
        if not origin or not radius:
            return {"distance_m": None, "bearing_deg": None, "east_m": None, "north_m": None}
        lat1, lon1 = math.radians(origin["lat"]), math.radians(origin["lon"])
        lat2, lon2 = math.radians(destination["lat"]), math.radians(destination["lon"])
        dlat, dlon = lat2 - lat1, lon2 - lon1
        a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
        distance = radius * 2 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1 - a)))
        y = math.sin(dlon) * math.cos(lat2)
        x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dlon)
        bearing = math.degrees(math.atan2(y, x)) % 360
        return {"distance_m": round(distance, 1), "bearing_deg": round(bearing, 1), "east_m": round(distance * math.sin(math.radians(bearing)), 1), "north_m": round(distance * math.cos(math.radians(bearing)), 1)}

    # Presentation ---------------------------------------------------
    @staticmethod
    def _mining_readiness(loadout, cargo, plan, cargo_context=None):
        loadout = loadout if isinstance(loadout, dict) else {}
        cargo_context = cargo_context if isinstance(cargo_context, dict) else {}
        surface_vehicle = str(cargo_context.get("vehicle") or "").strip()
        if str(cargo_context.get("vessel") or "").casefold() == "srv" or surface_vehicle:
            return {
                "ready": True, "method": "surface", "equipment": {
                    "vehicle": True, "surface_drill": "rhino" in surface_vehicle.casefold(),
                },
                "missing": [], "cargo_capacity": max(0, _int(cargo_context.get("capacity"))),
                "limpets": 0, "dss_recommended": False,
                "ship": surface_vehicle or "Surface vehicle",
                "surface_vehicle": True,
            }
        modules = [
            _symbol(row.get("Item")) for row in loadout.get("Modules") or []
            if isinstance(row, dict) and row.get("On", True)
        ]
        has = lambda *needles: any(
            any(needle in item for needle in needles) for item in modules
        )
        multi_mining = has("multidronecontrol_mining")
        equipment = {
            "refinery": has("int_refinery"),
            "prospector": multi_mining or has("dronecontrol_prospector"),
            "collector": multi_mining or has("dronecontrol_collection"),
            "dss": has("detailedsurfacescanner"),
            "laser": has("mininglaser", "miningtool"),
            "seismic": has("seism"),
            "abrasion": has("abrasion"),
            "subsurface": has("subsurf"),
        }
        method = str((plan or {}).get("method") or "auto").casefold()
        extraction_ready = {
            "laser": equipment["laser"],
            "core": equipment["seismic"] and equipment["abrasion"],
            "subsurface": equipment["subsurface"],
            "surface": equipment["abrasion"],
        }.get(method, any(equipment[key] for key in ("laser", "seismic", "abrasion", "subsurface")))
        missing = [
            label for key, label in (
                ("refinery", "Refinery"), ("prospector", "Prospector controller"),
                ("collector", "Collector controller"),
            ) if not equipment[key]
        ]
        if not extraction_ready:
            missing.append({
                "laser": "Mining laser", "core": "Seismic launcher + abrasion blaster",
                "subsurface": "Sub-surface displacement missile",
                "surface": "Abrasion blaster",
            }.get(method, "Mining extraction tool"))
        cargo_capacity = max(0, _int(loadout.get("CargoCapacity")))
        limpets = _int((cargo.get("drones") or {}).get("count")) if isinstance(cargo, dict) else 0
        return {
            "ready": not missing, "method": method, "equipment": equipment,
            "missing": missing, "cargo_capacity": cargo_capacity,
            "limpets": limpets,
            "dss_recommended": not equipment["dss"],
            "ship": loadout.get("ShipName") or loadout.get("Ship"),
            "surface_vehicle": False,
        }

    @staticmethod
    def _present_mining_session(source):
        session = copy.deepcopy(source or {})
        if not session:
            return None
        has_surface_cargo_accounting = "cargo_gained_t" in session
        session.setdefault("refined", {})
        session.setdefault("prospected_materials", {})
        session.setdefault("cargo_start", {})
        session.setdefault("cargo_current", {})
        session.setdefault("sales", {})
        session["plan"] = {
            **_default_mining_plan(), **(session.get("plan") or {}),
        }
        for key, default in (
            ("started_ts", _epoch_ms()), ("last_event_ts", _epoch_ms()),
            ("asteroids_prospected", 0), ("asteroids_cracked", 0),
            ("prospector_limpets", 0), ("collector_limpets", 0),
            ("other_limpets", 0), ("limpets_bought", 0),
            ("limpets_sold", 0), ("limpet_buy_cost_cr", 0),
            ("limpet_sale_cr", 0), ("attributed_revenue_cr", 0),
            ("target_hits", 0), ("qualified_rocks", 0),
            ("target_total_pct", 0.0), ("target_best_pct", 0.0),
            ("prospect_log", []), ("current_prospect", None),
            ("cargo_gained_t", 0), ("cargo_removed_t", 0),
            ("cargo_gain_unassigned_t", 0), ("cargo_gained", {}),
        ):
            session.setdefault(key, copy.deepcopy(default))
        processing = [{"symbol": key, **row} for key, row in session["refined"].items()]
        processing.sort(key=lambda row: (-row["count"], row["name"]))
        processing_events = sum(row["count"] for row in processing)
        surface_mode = str(session.get("mode") or "").casefold() == "surface"
        if surface_mode:
            gained_bucket = copy.deepcopy(session.get("cargo_gained") or {})
            if not has_surface_cargo_accounting:
                # Migration path for sessions captured before Rhino cargo-gain
                # accounting existed.  The current-minus-start inventory is a
                # truthful lower bound, unlike MiningRefined event counts.
                for key in set(session["cargo_start"]) | set(session["cargo_current"]):
                    current_row = session["cargo_current"].get(key) or {}
                    gained = max(
                        0,
                        _int(current_row.get("count"))
                        - _int((session["cargo_start"].get(key) or {}).get("count")),
                    )
                    if gained:
                        gained_bucket[key] = {
                            "name": current_row.get("name") or key.replace("_", " ").title(),
                            "count": gained,
                        }
                session["cargo_gained_t"] = sum(
                    _int(row.get("count")) for row in gained_bucket.values()
                )
            refined_t = max(0, _int(session.get("cargo_gained_t")))
            attributed_t = sum(
                _int(row.get("count")) for row in gained_bucket.values()
            )
            unattributed_t = max(0, refined_t - attributed_t)
            if unattributed_t:
                if len(processing) == 1:
                    row = processing[0]
                    _named_increment(
                        gained_bucket, row["symbol"], row.get("name"), unattributed_t,
                    )
                else:
                    _named_increment(
                        gained_bucket, "surface_cargo",
                        "Recovered surface cargo", unattributed_t,
                    )
            refined = [{"symbol": key, **row} for key, row in gained_bucket.items()]
            refined.sort(key=lambda row: (-row["count"], row["name"]))
        else:
            refined = processing
            refined_t = processing_events
        targets = []
        for key, row in session["prospected_materials"].items():
            sightings = row.get("sightings") or 0
            targets.append({"symbol": key, "name": row.get("name") or key, "sightings": sightings, "best_pct": round(row.get("best_pct") or 0, 2), "average_pct": round((row.get("total_pct") or 0) / sightings, 2) if sightings else 0})
        targets.sort(key=lambda row: (-row["best_pct"], row["name"]))
        duration = max(0, (session.get("ended_ts") or session.get("last_event_ts") or _epoch_ms()) - session["started_ts"]) / 1000
        if session.get("active"):
            duration = max(duration, (_epoch_ms() - session["started_ts"]) / 1000)
        prospectors = max(session["asteroids_prospected"], session["prospector_limpets"])
        start_limpets = (session["cargo_start"].get("drones") or {}).get("count")
        current_limpets = (session["cargo_current"].get("drones") or {}).get("count")
        inventory_used = None if start_limpets is None or current_limpets is None else max(0, start_limpets + session["limpets_bought"] - session["limpets_sold"] - current_limpets)
        deployed = prospectors + session["collector_limpets"] + session["other_limpets"]
        used = max(deployed, inventory_used or 0)
        avg_buy = session["limpet_buy_cost_cr"] / session["limpets_bought"] if session["limpets_bought"] else None
        consumed_cost = round(used * avg_buy) if avg_buy is not None else None
        cash_cost = session["limpet_buy_cost_cr"] - session["limpet_sale_cr"]
        cargo_yield = []
        for row in refined:
            key = row["symbol"]
            cargo_yield.append({**row, "cargo_delta": (session["cargo_current"].get(key) or {}).get("count", 0) - (session["cargo_start"].get(key) or {}).get("count", 0), "sold_t": (session["sales"].get(key) or {}).get("count", 0)})
        plan = {**_default_mining_plan(), **(session.get("plan") or {})}
        target_hits = _int(session.get("target_hits"))
        qualified = _int(session.get("qualified_rocks"))
        cargo_goal = max(0, _int(plan.get("cargo_goal_t")))
        remaining_goal = max(0, cargo_goal - refined_t)
        tph = round(refined_t / (duration / 3600), 2) if duration and refined_t else None
        cargo_current_t = session.get("cargo_count_current")
        if cargo_current_t is None:
            cargo_current_t = sum(
                _int(row.get("count")) for row in session["cargo_current"].values()
            )
        session.update(
            duration_s=round(duration), refined_t=refined_t, refined=refined,
            processing=processing, processing_events=processing_events,
            cargo_current_t=max(0, _int(cargo_current_t)),
            cargo_yield=cargo_yield, prospected_materials=targets,
            tons_per_hour=tph,
            tons_per_asteroid=round(refined_t / prospectors, 2) if prospectors else None,
            asteroids_per_hour=round(prospectors / (duration / 3600), 2) if duration and prospectors else None,
            attributed_revenue_cr=_int(session.get("attributed_revenue_cr")),
            net_after_limpet_cash_cr=_int(session.get("attributed_revenue_cr")) - cash_cost,
            revenue_per_hour_cr=round(_int(session.get("attributed_revenue_cr")) / (duration / 3600)) if duration and session.get("attributed_revenue_cr") else None,
            target_hit_rate=round(target_hits * 100 / prospectors, 1) if prospectors else None,
            qualified_rate=round(qualified * 100 / prospectors, 1) if prospectors else None,
            target_average_pct=round(_float(session.get("target_total_pct"), 0.0) / target_hits, 2) if target_hits else None,
            target_best_pct=round(_float(session.get("target_best_pct"), 0.0), 2),
            cargo_goal_t=cargo_goal, cargo_goal_remaining_t=remaining_goal,
            cargo_goal_percent=round(min(100, refined_t * 100 / cargo_goal), 1) if cargo_goal else None,
            estimated_goal_minutes=round(remaining_goal / tph * 60) if remaining_goal and tph else None,
            limpets={
                "prospectors_used": prospectors,
                "collectors_launched": _int(session.get("collector_limpets")),
                "other_launched": _int(session.get("other_limpets")),
                "estimated_used": used, "inventory_accounting": inventory_used,
                "bought": _int(session.get("limpets_bought")),
                "sold": _int(session.get("limpets_sold")), "remaining": current_limpets,
                "cash_net_cost_cr": cash_cost, "estimated_consumed_cost_cr": consumed_cost,
                "cost_source": "observed purchase price" if avg_buy is not None else "unknown",
                "limpets_per_tonne": round(used / refined_t, 2) if refined_t else None,
                "cost_per_tonne_cr": round(consumed_cost / refined_t) if consumed_cost is not None and refined_t else None,
            },
        )
        return session

    def _mining_snapshot(self):
        state = self.state["mining"]
        session = self._present_mining_session(state.get("session"))
        history = [
            row for row in (
                self._present_mining_session(item) for item in state.get("history") or []
            ) if row
        ]
        plan = {**_default_mining_plan(), **copy.deepcopy(state.get("plan") or {})}
        readiness = self._mining_readiness(
            state.get("loadout") or self.state.get("combat", {}).get("loadout"),
            state.get("last_cargo") or {}, plan, state.get("cargo_context") or {},
        )
        return {
            "active": bool(session and session.get("active")), "session": session,
            "history": history, "plan": plan, "readiness": readiness,
            "ring_scans": copy.deepcopy(state.get("ring_scans") or []),
            "surface_scans": copy.deepcopy(state.get("surface_scans") or []),
        }

    @staticmethod
    def _ax_readiness(loadout, materials, cargo):
        groups = {key: [] for key in ("ax_weapons", "flak", "xeno_scanners", "shutdown_neutralisers", "caustic_sinks", "heat_sinks", "repair_or_decon", "hull_reinforcement", "module_reinforcement")}
        ammo = []
        for module in (loadout or {}).get("Modules") or []:
            item = _symbol(module.get("Item"))
            row = {"slot": module.get("Slot"), "item": item, "clip": _int(module.get("AmmoInClip")), "hopper": _int(module.get("AmmoInHopper"))}
            row["total"] = row["clip"] + row["hopper"]
            is_ax = any(value in item for value in ("guardian_gauss", "guardian_shard", "guardian_plasma", "ax_multicannon", "ax_missile", "xenokinetic", "causticmissile", "guardian_nanite"))
            checks = (("ax_weapons", is_ax), ("flak", "flakmortar" in item), ("xeno_scanners", "xenoscanner" in item), ("shutdown_neutralisers", any(v in item for v in ("shutdownfieldneutral", "antiunknownshutdown"))), ("caustic_sinks", "causticsink" in item), ("heat_sinks", "heatsinklauncher" in item), ("repair_or_decon", any(v in item for v in ("dronecontrol_repair", "dronecontrol_decontamination", "multidronecontrol_xeno"))), ("hull_reinforcement", "hullreinforcement" in item), ("module_reinforcement", "modulereinforcement" in item))
            for key, present in checks:
                if present:
                    groups[key].append(row)
            if is_ax or any(value in item for value in ("flakmortar", "heatsinklauncher", "causticsink")):
                ammo.append(row)
        present = {key: bool(value) for key, value in groups.items()}
        limpets = _int((cargo.get("drones") or {}).get("count")) if isinstance(cargo, dict) else 0
        score = 35 * present["ax_weapons"] + 15 * present["heat_sinks"] + 10 * present["xeno_scanners"] + 10 * present["flak"] + 10 * present["shutdown_neutralisers"] + 5 * present["hull_reinforcement"] + 5 * present["module_reinforcement"] + 5 * present["caustic_sinks"] + 3 * present["repair_or_decon"] + 2 * bool(limpets)
        level = "not_ax_equipped" if not present["ax_weapons"] else "limited" if not present["heat_sinks"] else "interceptor_tooling_present" if present["flak"] and present["xeno_scanners"] and present["shutdown_neutralisers"] else "scout_or_support_ready"
        raw_materials = (materials or {}).get("Raw") or []
        raw_units = sum(_int(row.get("Count", row.get("count"))) for row in raw_materials if isinstance(row, dict))
        return {"level": level, "score": score, "checklist": present, "modules": groups, "ammo": {"observed_total": sum(row["total"] for row in ammo), "by_module": ammo, "precision": "latest Loadout snapshot; weapon firing is not journaled"}, "cargo_limpets": limpets, "raw_material_units": raw_units}

    def _combat_snapshot(self):
        state = self.state["combat"]
        session = copy.deepcopy(state.get("session"))
        if session:
            stopped = session.get("ended_ts") or session.get("last_event_ts") or _epoch_ms()
            if session.get("active"):
                stopped = _epoch_ms()
            session["duration_s"] = round(max(0, stopped - session["started_ts"]) / 1000)
        return {"active": bool(session and session.get("active")), "session": session, "target": copy.deepcopy(state.get("target")), "readiness": self._ax_readiness(state.get("loadout"), state.get("materials"), state.get("cargo")), "synthesis_lifetime": copy.deepcopy(state.get("synthesis_lifetime")), "history": copy.deepcopy(state["history"])}

    def _carrier_snapshot(self, carrier_data):
        cd = copy.deepcopy(carrier_data or {})
        plan = copy.deepcopy(self.state["carrier"])
        weekly, reserve = plan.get("weekly_upkeep_cr"), cd.get("reserve_balance")
        target = max(0, _int(plan.get("reserve_target_weeks"), 8))
        runway = round(reserve / weekly, 1) if reserve is not None and weekly else None
        shortfall = max(0, weekly * target - reserve) if reserve is not None and weekly else None
        max_range = _float(cd.get("jump_range_curr")) or _float(cd.get("jump_range_max"), 500.0) or 500.0
        issues, rendered, total_distance, total_fuel, fuel_known = [], [], 0.0, 0.0, True
        fuel_sources = set()
        for idx, row in enumerate(plan.get("route") or []):
            distance, fuel = _float(row.get("distance_ly")), _float(row.get("tritium_t"))
            if distance is None or distance <= 0:
                issues.append({"leg": idx + 1, "reason": "distance must be positive"})
            else:
                total_distance += distance
                if distance > max_range:
                    issues.append({"leg": idx + 1, "reason": f"distance exceeds observed {max_range:g} ly range"})
            if fuel is None:
                fuel = _float(plan.get("tritium_per_jump_t"))
                if fuel is not None:
                    fuel_sources.add("configured per-jump estimate")
            else:
                fuel_sources.add("per-leg input")
            if fuel is None:
                fuel_known = False
            else:
                total_fuel += max(0, fuel)
            rendered.append({**row, "distance_ly": distance, "tritium_t": fuel})
        tank = _int(cd.get("fuel_level")) if cd.get("fuel_level") is not None else None
        cargo_tritium = _int((plan["inventory"].get("tritium") or {}).get("count"))
        available = tank + cargo_tritium if tank is not None else None
        required = round(total_fuel, 2) if fuel_known else None
        route_reserve = _int(plan.get("tritium_reserve_t"))
        deficit = max(0, round(required + route_reserve - available, 2)) if required is not None and available is not None else None
        orders = []
        exposure = 0
        for row in cd.get("trade_orders") or []:
            side = str(row.get("type") or "").casefold()
            quantity, price = _int(row.get("amount")), _int(row.get("price"))
            orders.append({"name": row.get("commodity"), "side": side, "quantity": quantity, "price_cr": price, "black_market": bool(row.get("black_market"))})
            if side == "buy":
                exposure += quantity * price
        return {"carrier": cd, "upkeep": {"weekly_cr": weekly, "reserve_weeks": runway, "target_weeks": target, "target_shortfall_cr": shortfall}, "inventory": plan["inventory"], "inventory_source": plan["inventory_source"], "route": {"legs": rendered, "leg_count": len(rendered), "total_distance_ly": round(total_distance, 2), "tritium_required_t": required, "tritium_per_jump_t": plan.get("tritium_per_jump_t"), "tritium_source": ", ".join(sorted(fuel_sources)) if fuel_sources else "unknown; supply per-leg or per-jump input", "tank_t": tank, "cargo_tritium_t": cargo_tritium, "available_t": available, "reserve_t": route_reserve, "deficit_t": deficit, "valid": not issues and (required is not None or not rendered), "issues": issues}, "orders": {"items": orders, "buy_order_exposure_cr": exposure}}

    def _exobio_snapshot(self):
        # Read in place and copy only what goes out (5.5.13): a long career
        # holds thousands of surveys, and copying and sorting them all on
        # every call cost ~190 ms, several times a second while driving.
        state = self.state["exobiology"]
        surveys = state.get("surveys") or {}
        stamp = lambda row: row.get("updated_ts") or 0
        chosen = None
        body = (self.position or {}).get("body")
        if body:
            chosen = max((row for row in surveys.values() if row.get("body") == body), key=stamp, default=None)
        if chosen is None and state.get("sampling"):
            chosen = surveys.get(state["sampling"].get("survey_key"))
        if chosen is None and surveys:
            chosen = max(surveys.values(), key=stamp)
        rendered = None
        if chosen:
            rendered = copy.deepcopy(chosen)
            radius = (self.position or {}).get("radius_m") or rendered.get("radius_m")
            center = self.position if self.position and (not self.position.get("body") or self.position.get("body") == rendered.get("body")) else None
            if center is None and rendered.get("pins"):
                first = rendered["pins"][0]
                center = {"lat": first["lat"], "lon": first["lon"], "radius_m": radius}
            pins = []
            for pin in rendered.get("pins") or []:
                vector = self._surface_vector(center, pin, radius)
                relative = None
                if center and center.get("heading") is not None and vector["bearing_deg"] is not None:
                    relative = round((vector["bearing_deg"] - center["heading"] + 540) % 360 - 180, 1)
                pins.append({**pin, **vector, "relative_bearing_deg": relative})
            rendered.update(radius_m=radius, center=copy.deepcopy(center), pins=pins, pins_total=len(pins))
        index = [{"key": row["key"], "system": row.get("system"), "body": row.get("body"), "pins": len(row.get("pins") or []),
                  "completed": len(row.get("completed") or {}), "updated_ts": row.get("updated_ts")}
                 for row in heapq.nlargest(50, surveys.values(), key=stamp)]
        return {"system": state.get("system"), "system_address": state.get("system_address"), "position": copy.deepcopy(self.position),
                "sampling": copy.deepcopy(state.get("sampling")), "current_map": rendered, "surveys": index,
                "last_sale_ts": state.get("last_sale_ts")}

    def snapshot(self, carrier_data=None):
        with self._lock:
            return {
                "mining": self._mining_snapshot(), "combat": self._combat_snapshot(),
                "carrier": self._carrier_snapshot(carrier_data),
                "exobiology": self._exobio_snapshot(),
                "vehicles": self._vehicle_snapshot(),
            }

    def _vehicle_snapshot(self):
        state = copy.deepcopy(self.state.get("vehicles") or {})
        observed = list((state.get("observed") or {}).values())
        observed.sort(key=lambda row: _int(row.get("last_seen_ts")), reverse=True)
        return {
            "active": state.get("active"), "observed": observed[:80],
            "history": list(reversed(state.get("history") or []))[:80],
        }

    def vehicle_snapshot(self):
        with self._lock:
            return self._vehicle_snapshot()

    def mining_snapshot(self):
        with self._lock:
            return self._mining_snapshot()

    def combat_snapshot(self):
        with self._lock:
            return self._combat_snapshot()

    def combat_active(self):
        """A fight on, without waiting for a save in progress: the Bridge asks on
        every publish, and combat_snapshot held the UI up to 0.85 s at startup (5.8.7)."""
        session = (self.state.get("combat") or {}).get("session") or {}
        return bool(session.get("active"))

    def carrier_snapshot(self, carrier_data=None):
        """Return only Carrier workflow state without rebuilding every Specialist view."""
        with self._lock:
            return self._carrier_snapshot(carrier_data)

    def exobiology_snapshot(self):
        # One page refresh asks several times; the answer only changes with
        # the state (every change saves) or where you are.
        with self._lock:
            key = (getattr(self, "_revision", 0), json.dumps(self.position, sort_keys=True, default=str))
            held = getattr(self, "_exobio_held", None)
            if held is None or held[0] != key:
                held = self._exobio_held = (key, self._exobio_snapshot())
            return copy.deepcopy(held[1])

    def geojson(self):
        current = self.exobiology_snapshot().get("current_map") or {}
        return {"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [row["lon"], row["lat"]]}, "properties": {key: row.get(key) for key in ("id", "kind", "label", "timestamp", "source", "heading", "alt_m")}} for row in current.get("pins") or []], "properties": {"system": current.get("system"), "body": current.get("body"), "radius_m": current.get("radius_m")}}
