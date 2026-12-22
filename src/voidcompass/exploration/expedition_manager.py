"""Profile-local, journal-aware expedition missions for VoidCompass."""

from __future__ import annotations

import copy
from datetime import datetime, timezone
import json
import math
import os
import re
import threading
import uuid

from voidcompass.core.discovery import footfall_open, new_ground, unclaimed
from voidcompass.exploration import expedition_plan
from voidcompass.exploration.galactic_regions import find_region
from voidcompass.core.persistence_queue import encoded, persistence_queue


MAX_EXPEDITIONS = 60
MAX_OBJECTIVES = 250
MAX_BOOKMARKS = 600
MAX_EVENTS = 1200
MAX_SEEN = 15000
MAX_FACTS_PER_KIND = 5000

OBJECTIVE_KINDS = {
    "reach_system": "Reach system",
    "fss_system": "Complete system FSS",
    "sector_fss_count": "Complete FSS surveys inside expedition sector",
    "dss_body": "Map body with DSS",
    "dss_count": "Map bodies with DSS",
    "bio_species": "Analyse biological species",
    "bio_genus": "Complete biological genus",
    "bio_count": "Complete biological analyses",
    "codex_category": "Record Codex category",
    "codex_count": "Record Codex entries",
    "screenshot_system": "Capture system screenshot",
    "screenshot_count": "Capture screenshots",
    "visit_region": "Record galactic region",
    "region_count": "Visit distinct galactic regions",
    "valuable_count": "Find valuable worlds",
    "first_discovery_count": "Find undiscovered bodies",
    "recon_system": "Complete system recon",
    "codex_new_count": "Log new Codex species or colours",
    "first_footfall_count": "Make first footfalls",
    "pilgrimage": "Take your companion somewhere",
    # 5.6.1, Part 5: the places on the list.
    "places_all": "Visit every place on the list",
    "places_count": "Visit places",
    "manual": "Manual objective",
}

ODYSSEY_GENERA = (
    "Aleoida", "Bacterium", "Cactoida", "Clypeus", "Concha",
    "Electricae", "Fonticulua", "Frutexa", "Fumerola", "Fungoida",
    "Osseus", "Recepta", "Stratum", "Tubus", "Tussock",
)

OBJECTIVE_TEMPLATES = {
    "regional_passport": {
        "name": "Galactic Region Passport",
        "description": "Visit all 42 Universal Cartographics regions using journal-confirmed arrivals.",
        "tier": "Epic",
        "duration": "Galaxy-spanning passport",
        "objectives": (("region_count", "", 42),),
    },
    "valuable_worlds": {
        "name": "Valuable Worlds Survey",
        "description": "Record ten valuable or terraformable worlds.",
        "tier": "Standard",
        "duration": "Focused survey",
        "objectives": (("valuable_count", "", 10),),
    },
    "biology_collection": {
        "name": "Odyssey Genus Collection",
        "description": "Complete one analysis from each major Odyssey biological genus.",
        "tier": "Extended",
        "duration": "Multi-session collection",
        "objectives": tuple(
            ("bio_genus", genus, 1) for genus in ODYSSEY_GENERA
        ),
    },
    "sector_survey": {
        "name": "Local Sector Survey",
        "description": "Complete the FSS survey in twenty-five systems inside a chosen sector.",
        "tier": "Standard",
        "duration": "Local mapping project",
        "objectives": (("sector_fss_count", "", 25),),
    },
    "codex_fieldwork": {
        "name": "Codex Fieldwork",
        "description": "Record twenty-five distinct Codex entries.",
        "tier": "Standard",
        "duration": "Focused fieldwork",
        "objectives": (("codex_count", "", 25),),
    },
    "photo_chronicle": {
        "name": "Expedition Photo Chronicle",
        "description": "Capture twenty-five journal-confirmed expedition screenshots.",
        "tier": "Standard",
        "duration": "Short chronicle",
        "objectives": (("screenshot_count", "", 25),),
    },
    "deep_survey": {
        "name": "Deep Survey",
        "description": "Combine complete systems, DSS mappings, biology and valuable discoveries.",
        "tier": "Standard",
        "duration": "Balanced expedition",
        "objectives": (
            ("fss_system", "", 20), ("dss_count", "", 20),
            ("bio_count", "", 10), ("valuable_count", "", 5),
        ),
    },
    "long_range_cartography": {
        "name": "Long-Range Cartographic Survey",
        "description": (
            "A sustained charting run balancing complete system surveys, detailed "
            "mapping, valuable worlds, first discoveries and a photographic record."
        ),
        "tier": "Extended",
        "duration": "Long multi-session expedition",
        "objectives": (
            ("fss_system", "", 200), ("dss_count", "", 125),
            ("valuable_count", "", 25), ("first_discovery_count", "", 50),
            ("screenshot_count", "", 40),
        ),
    },
    "exobiology_field_season": {
        "name": "Exobiology Field Season",
        "description": (
            "Build a substantial biological archive with repeated fieldwork across "
            "every major Odyssey genus, backed by surface maps and field photography."
        ),
        "tier": "Extended",
        "duration": "Long biological campaign",
        "objectives": (
            (("bio_count", "", 120),)
            + tuple(("bio_genus", genus, 3) for genus in ODYSSEY_GENERA)
            + (("dss_count", "", 60), ("screenshot_count", "", 40))
        ),
    },
    "sector_mapping_campaign": {
        "name": "Sector Mapping Campaign",
        "description": (
            "Methodically chart a configured expedition sector through FSS completion, "
            "DSS mapping, first discoveries, valuable worlds and VoidCompass recon."
        ),
        "tier": "Extended",
        "duration": "Long regional survey",
        "objectives": (
            ("sector_fss_count", "", 250), ("dss_count", "", 175),
            ("first_discovery_count", "", 75), ("valuable_count", "", 35),
            ("recon_system", "", 100), ("screenshot_count", "", 60),
        ),
    },
    "regional_science_tour": {
        "name": "Regional Science Grand Tour",
        "description": (
            "Cross many galactic regions while building a balanced stellar, planetary, "
            "biological, Codex and photographic science record."
        ),
        "tier": "Epic",
        "duration": "Major cross-region campaign",
        "objectives": (
            ("region_count", "", 18), ("fss_system", "", 300),
            ("dss_count", "", 180), ("bio_count", "", 100),
            ("codex_count", "", 120), ("screenshot_count", "", 90),
        ),
    },
    "outer_rim_discovery": {
        "name": "Outer Rim Discovery Run",
        "description": (
            "A deep-space discovery programme weighted toward untouched systems, "
            "complete surveys, valuable worlds and a durable scientific archive."
        ),
        "tier": "Epic",
        "duration": "Major deep-space expedition",
        "objectives": (
            ("fss_system", "", 500), ("dss_count", "", 300),
            ("first_discovery_count", "", 200), ("valuable_count", "", 75),
            ("bio_count", "", 150), ("codex_count", "", 100),
            ("screenshot_count", "", 100),
        ),
    },
    "galactic_circumnavigation": {
        "name": "Galactic Circumnavigation",
        "description": (
            "The longest Mission Control programme: visit every galactic region while "
            "building a large, mixed exploration archive over an open-ended campaign."
        ),
        "tier": "Epic",
        "duration": "Open-ended galaxy campaign",
        "objectives": (
            ("region_count", "", 42), ("fss_system", "", 1000),
            ("dss_count", "", 600), ("first_discovery_count", "", 300),
            ("valuable_count", "", 150), ("bio_count", "", 300),
            ("codex_count", "", 300), ("screenshot_count", "", 250),
            ("recon_system", "", 200),
        ),
    },
}

SUPPORTED_EVENTS = frozenset({
    "LoadGame", "Shutdown", "Location", "FSDJump", "CarrierJump",
    "FSSDiscoveryScan", "FSSAllBodiesFound", "Scan", "SAAScanComplete", "ScanOrganic",
    "CodexEntry", "FSSSignalDiscovered", "Screenshot",
    # 5.6.1: the streak (deaths and hull scares) and first footfalls.
    "Died", "HullDamage", "RepairAll", "Repair", "Disembark",
    # Part 5: reaching a planet, or a spot on it.
    "ApproachBody", "Touchdown", "SupercruiseExit",
})
# Hull below this is a scare: it ends the streak like a death does.
SCARE_HULL = 0.25
MAX_LEGS = 200
MAX_PLOT_POINTS = 4000
MAX_DAY_NOTES = 400
STATUSES = {"active", "paused", "completed", "failed"}

HIGH_VALUE_WORLDS = {"earthlike body", "earth-like world", "water world", "ammonia world"}

# 5.6.1, Part 5: places along the way, grown from the bookmarks.
PLACE_KINDS = {"system": "System", "planet": "Planet", "surface": "Surface site", "station": "Station",
               "poi": "Point of interest", "note": "Note"}
_PLACE_ALIASES = {"body": "planet", "moon": "planet", "world": "planet", "settlement": "station", "outpost": "station",
                  "megaship": "poi", "nebula": "poi", "site": "surface", "landing": "surface", "point of interest": "poi"}
MAX_FINDS = 200
MAX_SHOTS = 12
# A screenshot this close to a surface place is one of its pictures.
PICTURE_M = 5000.0


def _stamp(raw=None):
    return str((raw or {}).get("timestamp") or datetime.now(timezone.utc).isoformat(timespec="seconds"))


def _epoch(value):
    if isinstance(value, (int, float)):
        return float(value)
    try:
        parsed = datetime.fromisoformat(str(value or "").replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.timestamp()
    except (TypeError, ValueError):
        return 0.0


def _integer(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _number(value, default=0.0):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _same(left, right):
    return bool(left and right and str(left).strip().casefold() == str(right).strip().casefold())


def _place_kind(kind, body="", lat=None):
    key = str(kind or "").strip().casefold()
    key = _PLACE_ALIASES.get(key, key)
    if key in PLACE_KINDS:
        return "surface" if key == "planet" and lat is not None else key
    if lat is not None:
        return "surface"
    return "planet" if body else ("system" if not key else "poi")


def _bounded_place(row):
    """A place (a bookmark grown up): what it is, where, and the pictures
    taken there. Old bookmarks come through with their kind worked out."""
    lat, lon = expedition_plan.latitude(row.get("lat")), expedition_plan.longitude(row.get("lon"))
    if lat is None or lon is None:
        lat = lon = None
    place = dict(row)
    url = str(row.get("url") or "")
    place.update({
        "kind": _place_kind(row.get("kind"), row.get("body"), lat),
        "lat": lat, "lon": lon,
        "radius": _number(row.get("radius")) or None,
        "url": url[:300] if url.startswith("https://") else "",
        "shots": [shot for shot in row.get("shots") or () if isinstance(shot, dict)][-MAX_SHOTS:],
        "found": str(row.get("found") or "")[:40] or None,
    })
    return place


def _localized(raw, key, default=""):
    return str(raw.get(f"{key}_Localised") or raw.get(key) or default)


class ExpeditionManager:
    def __init__(self, path, examples=False):
        self.path = path
        self.lock = threading.RLock()
        self._save_timer = None
        self.data = self._empty()
        self._seen = set()
        self.load()
        if examples:
            self.seed_examples()

    @staticmethod
    def _empty():
        return {
            "schema": 1,
            "active_id": None,
            "expeditions": [],
            "bookmarks": [],
            "seen": [],
            # The example expeditions already added (5.6.1), each only once.
            "examples": [],
        }

    def load(self):
        if not self.path or not os.path.exists(self.path):
            return
        try:
            with open(self.path, "r", encoding="utf-8") as handle:
                payload = json.load(handle)
            if not isinstance(payload, dict):
                return
            with self.lock:
                self.data.update({key: payload.get(key, self.data[key]) for key in self.data})
                self.data["expeditions"] = [
                    self._bounded_expedition(row)
                    for row in (self.data.get("expeditions") or []) if isinstance(row, dict)
                ][-MAX_EXPEDITIONS:]
                self.data["bookmarks"] = [
                    _bounded_place(row) for row in (self.data.get("bookmarks") or []) if isinstance(row, dict)
                ][-MAX_BOOKMARKS:]
                self.data["seen"] = list(self.data.get("seen") or [])[-MAX_SEEN:]
                self._seen = set(self.data["seen"])
        except (OSError, ValueError, TypeError):
            return

    def _bounded_stats(self, source):
        source = source if isinstance(source, dict) else {}
        clean = self._stats()
        for key in clean:
            if key in {"systems", "facts", "last_incident", "start_pos", "jump_times", "jump_ly"}:
                continue
            if key in {"distance_ly", "streak_ly", "furthest_ly"}:
                clean[key] = round(max(0.0, _number(source.get(key))), 2)
            else:
                clean[key] = max(0, _integer(source.get(key)))
        clean["last_incident"] = str(source["last_incident"])[:40] if source.get("last_incident") else None
        start = source.get("start_pos")
        if isinstance(start, (list, tuple)) and len(start) >= 3:
            try:
                clean["start_pos"] = [round(float(start[index]), 5) for index in range(3)]
            except (TypeError, ValueError):
                clean["start_pos"] = None
        clean["jump_times"] = [_number(value) for value in (source.get("jump_times") or [])[-600:] if _number(value)]
        clean["jump_ly"] = [round(_number(value), 2) for value in (source.get("jump_ly") or [])[-600:] if _number(value)]
        systems = []
        seen_systems = set()
        source_systems = source.get("systems") if isinstance(source.get("systems"), list) else []
        for value in source_systems:
            value = str(value or "").strip()[:120]
            folded = value.casefold()
            if value and folded not in seen_systems:
                systems.append(value)
                seen_systems.add(folded)
        clean["systems"] = systems[-5000:]
        facts = {}
        source_facts = source.get("facts") if isinstance(source.get("facts"), dict) else {}
        for raw_kind, raw_bucket in list(source_facts.items())[:32]:
            kind = str(raw_kind or "fact")[:50]
            if isinstance(raw_bucket, dict):
                items = list(raw_bucket.items())
            elif isinstance(raw_bucket, list):
                items = [(value, True) for value in raw_bucket]
            else:
                items = []
            facts[kind] = {
                str(key or "")[:400].casefold(): True
                for key, _value in items[-MAX_FACTS_PER_KIND:] if str(key or "").strip()
            }
        clean["facts"] = facts
        return clean

    def _bounded_expedition(self, row):
        row = copy.deepcopy(row)
        row["objectives"] = [
            objective for objective in (row.get("objectives") or [])
            if isinstance(objective, dict)
        ][-MAX_OBJECTIVES:]
        for objective in row["objectives"]:
            objective["evidence"] = [
                evidence for evidence in (objective.get("evidence") or [])
                if isinstance(evidence, dict)
            ][-12:]
        row["events"] = [
            event for event in (row.get("events") or []) if isinstance(event, dict)
        ][-MAX_EVENTS:]
        row["stats"] = self._bounded_stats(row.get("stats"))
        row["legs"] = [self._bounded_leg(leg) for leg in (row.get("legs") or []) if isinstance(leg, dict)][-MAX_LEGS:]
        row["ironman"] = bool(row.get("ironman"))
        row["finds"] = [find for find in (row.get("finds") or []) if isinstance(find, dict)][-MAX_FINDS:]
        notes = row.get("day_notes") if isinstance(row.get("day_notes"), dict) else {}
        row["day_notes"] = {str(day)[:10]: str(text)[:2000] for day, text in list(notes.items())[-MAX_DAY_NOTES:] if str(text).strip()}
        if row.get("status") not in STATUSES:
            row["status"] = "paused"
        plan = row.get("sector_plan")
        if isinstance(plan, dict) and isinstance(plan.get("center"), (list, tuple)):
            try:
                row["sector_plan"] = {
                    "name": str(plan.get("name") or "Expedition sector")[:100],
                    "center": [round(float(plan["center"][index]), 5) for index in range(3)],
                    "radius_ly": max(25.0, min(5000.0, _number(plan.get("radius_ly"), 500))),
                    "cell_size_ly": max(10.0, min(1000.0, _number(plan.get("cell_size_ly"), 100))),
                    "updated": str(plan.get("updated") or _stamp()),
                }
            except (IndexError, TypeError, ValueError):
                row["sector_plan"] = None
        else:
            row["sector_plan"] = None
        return row

    @staticmethod
    def _bounded_leg(leg):
        coords = leg.get("coords")
        try:
            coords = [round(float(coords[index]), 5) for index in range(3)] if isinstance(coords, (list, tuple)) and len(coords) >= 3 else None
        except (TypeError, ValueError):
            coords = None
        plot = leg.get("plot") if isinstance(leg.get("plot"), dict) else None
        if plot:
            plot = {
                "kind": str(plot.get("kind") or "neutron")[:20], "range": _number(plot.get("range")),
                "total_jumps": _integer(plot.get("total_jumps")), "at": str(plot.get("at") or "")[:40],
                "tritium": _integer(plot.get("tritium")) if plot.get("tritium") is not None else None,
                "waypoints": [
                    {"system": str(row.get("system") or "")[:120], "neutron": bool(row.get("neutron")),
                     "jumps": _integer(row.get("jumps")), "coords": row.get("coords") if isinstance(row.get("coords"), list) else None}
                    for row in (plot.get("waypoints") or [])[:MAX_PLOT_POINTS] if isinstance(row, dict) and row.get("system")
                ],
            }
        lat, lon = expedition_plan.latitude(leg.get("lat")), expedition_plan.longitude(leg.get("lon"))
        if lat is None or lon is None:
            lat = lon = None
        return {
            "id": str(leg.get("id") or uuid.uuid4().hex[:10])[:16],
            "system": str(leg.get("system") or "")[:120],
            "kind": leg.get("kind") if leg.get("kind") in ("stop", "destination", "home", "carrier") else "stop",
            "coords": coords, "note": str(leg.get("note") or "")[:400],
            "reached": str(leg["reached"])[:40] if leg.get("reached") else None,
            "plot": plot,
            # Part 5: a planet, or a spot on it, and the place it came from.
            "body": str(leg.get("body") or "")[:160], "lat": lat, "lon": lon,
            "radius": _number(leg.get("radius")) or None, "place_id": str(leg.get("place_id") or "")[:16],
        }

    def snapshot(self):
        with self.lock:
            return copy.deepcopy(self.data)

    def _encoded(self):
        with self.lock:
            return encoded(self.data)

    def save(self, immediate=False):
        if not self.path:
            return
        if not immediate:
            with self.lock:
                if self._save_timer is None:
                    self._save_timer = threading.Timer(0.5, self._save_due)
                    self._save_timer.name = "expedition-save"
                    self._save_timer.daemon = True
                    self._save_timer.start()
            return
        persistence_queue().submit_json(
            self.path, indent=None, delay_s=0.1, immediate=True, source=self._encoded,
        )

    def _save_due(self):
        with self.lock:
            self._save_timer = None
        persistence_queue().submit_json(
            self.path, indent=None, delay_s=0.2, source=self._encoded,
        )

    def flush(self, wait=False):
        with self.lock:
            timer = self._save_timer
            self._save_timer = None
            if timer:
                timer.cancel()
        self.save(immediate=True)
        if wait and self.path:
            persistence_queue().flush(self.path, timeout=1.0)

    def _find_ref(self, expedition_id):
        for row in self.data.get("expeditions") or []:
            if row.get("id") == expedition_id:
                return row
        return None

    def active(self):
        with self.lock:
            row = self._find_ref(self.data.get("active_id"))
            return copy.deepcopy(row) if row else None

    def get(self, expedition_id):
        with self.lock:
            row = self._find_ref(expedition_id)
            return copy.deepcopy(row) if row else None

    def expeditions(self):
        with self.lock:
            return list(reversed(copy.deepcopy(self.data.get("expeditions") or [])))

    @staticmethod
    def _stats():
        return {
            "jumps": 0, "distance_ly": 0.0, "systems": [], "sessions": 0,
            "fss_scans": 0, "bodies_reported": 0, "dss_maps": 0,
            "dss_efficient": 0, "bio_analyses": 0, "codex": 0,
            "signals": 0, "screenshots": 0, "valuable_worlds": 0,
            "first_discoveries": 0, "recon": 0,
            "regions": 0,
            # 5.6.1
            "deaths": 0, "scares": 0, "streak_jumps": 0, "streak_ly": 0.0, "best_streak_jumps": 0,
            "furthest_ly": 0.0, "first_footfalls": 0, "codex_new": 0, "scare_open": 0,
            "last_incident": None, "start_pos": None, "jump_times": [], "jump_ly": [],
            "facts": {},
        }

    def create(self, name, description="", start_system="", destination="", return_system="", start_pos=None):
        name = str(name or "").strip() or f"Expedition {datetime.now().strftime('%Y-%m-%d')}"
        with self.lock:
            active = self._find_ref(self.data.get("active_id"))
            if active and active.get("status") == "active":
                active["status"] = "paused"
                active["updated"] = _stamp()
            expedition = {
                "id": uuid.uuid4().hex[:12], "name": name[:100],
                "description": str(description or "").strip()[:1000],
                "status": "active", "started": _stamp(), "ended": None,
                "updated": _stamp(), "start_system": str(start_system or "")[:120],
                "end_system": str(start_system or "")[:120],
                "destination": str(destination or "")[:120],
                "return_system": str(return_system or "")[:120],
                "objectives": [], "events": [], "stats": self._stats(),
                "sector_plan": None, "ironman": False, "day_notes": {},
                "legs": [self._bounded_leg({"system": system, "kind": kind})
                         for system, kind in ((destination, "destination"), (return_system, "home"))
                         if str(system or "").strip()],
            }
            # A named expedition is always created during an active
            # VoidCompass session. Future LoadGame records count subsequent
            # Elite sessions without requiring synthetic journal evidence.
            expedition["stats"]["sessions"] = 1
            # Where it starts (5.6.1): the route's distances are measured from here.
            expedition["stats"]["start_pos"] = expedition_plan.position(start_pos)
            if start_system:
                expedition["stats"]["systems"] = [str(start_system)]
            rows = self.data.setdefault("expeditions", [])
            rows.append(expedition)
            self.data["expeditions"] = rows[-MAX_EXPEDITIONS:]
            self.data["active_id"] = expedition["id"]
        self.save()
        return copy.deepcopy(expedition)

    def seed_examples(self):
        """The example expeditions, each added once per commander: delete
        one and it stays deleted (the NEW form can add it back)."""
        from voidcompass.exploration.expedition_examples import EXAMPLES
        for key, example in EXAMPLES.items():
            if not example.get("seed"):
                continue
            with self.lock:
                added = key in (self.data.get("examples") or [])
            if not added:
                self.add_example(key)

    def add_example(self, key):
        """A real expedition, paused: its waypoints are the legs, each landing
        site a place, with Visit every place on the list to aim for."""
        from voidcompass.exploration.expedition_examples import EXAMPLES
        example = EXAMPLES.get(str(key or ""))
        if not example:
            return None
        with self.lock:
            expedition = {
                "id": uuid.uuid4().hex[:12], "name": example["name"], "description": example["description"],
                "status": "paused", "started": _stamp(), "ended": None, "updated": _stamp(),
                "start_system": example["start_system"], "end_system": example["start_system"],
                "destination": example["stops"][-1]["name"], "return_system": "",
                "objectives": [], "events": [], "stats": self._stats(), "sector_plan": None, "ironman": False, "day_notes": {},
                "legs": [], "example": key, "source_url": example["source_url"], "credit": example["credit"],
            }
            expedition["stats"]["start_pos"] = expedition_plan.position(example.get("start_pos"))
            self.data.setdefault("expeditions", []).append(expedition)
            self.data["expeditions"] = self.data["expeditions"][-MAX_EXPEDITIONS:]
            examples = self.data.setdefault("examples", [])
            if key not in examples:
                examples.append(key)
        self.replace_legs(expedition["id"], example["stops"], keep_home=False)
        self.add_objective(expedition["id"], "places_all")
        self.refresh_place_objectives(expedition["id"])
        return self.get(expedition["id"])

    def set_status(self, expedition_id, status):
        status = str(status or "").casefold()
        if status not in STATUSES:
            return False
        with self.lock:
            row = self._find_ref(expedition_id)
            if not row:
                return False
            if status == "active":
                other = self._find_ref(self.data.get("active_id"))
                if other and other is not row and other.get("status") == "active":
                    other["status"] = "paused"
                self.data["active_id"] = expedition_id
                row["ended"] = None
            elif self.data.get("active_id") == expedition_id:
                self.data["active_id"] = None
            row["status"] = status
            row["updated"] = _stamp()
            if status in {"completed", "failed"}:
                row["ended"] = _stamp()
        self.save()
        return True

    # -- the route (5.6.1) ---------------------------------------------------------------------
    def _change(self, expedition_id, change):
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return False
            result = change(expedition)
            if result is False:
                return False
            expedition["updated"] = _stamp()
        self.save()
        return True if result is None else result

    def add_leg(self, expedition_id, system, kind="stop", coords=None, note="", index=None,
                body="", lat=None, lon=None, radius=None, place_id=""):
        system = str(system or "").strip()
        if not system:
            return False

        def change(expedition):
            legs = expedition.setdefault("legs", [])
            leg = self._bounded_leg({"system": system, "kind": kind, "coords": coords, "note": note,
                                     "body": body, "lat": lat, "lon": lon, "radius": radius, "place_id": place_id})
            if index is None:
                # A stop goes before the destination and the way home.
                at = next((position for position, row in enumerate(legs) if row.get("kind") in {"destination", "home"}), len(legs))
                at = len(legs) if kind in {"destination", "home"} else at
            else:
                at = max(0, min(len(legs), int(index)))
            legs.insert(at, leg)
            expedition["legs"] = legs[-MAX_LEGS:]
            return leg["id"]
        return self._change(expedition_id, change)

    def update_leg(self, expedition_id, leg_id, **fields):
        def change(expedition):
            for leg in expedition.get("legs") or []:
                if leg.get("id") == leg_id:
                    merged = self._bounded_leg({**leg, **fields})
                    leg.clear()
                    leg.update(merged)
                    return None
            return False
        return self._change(expedition_id, change)

    def remove_leg(self, expedition_id, leg_id):
        def change(expedition):
            before = len(expedition.get("legs") or [])
            expedition["legs"] = [leg for leg in expedition.get("legs") or [] if leg.get("id") != leg_id]
            return None if len(expedition["legs"]) != before else False
        return self._change(expedition_id, change)

    def move_leg(self, expedition_id, leg_id, step):
        def change(expedition):
            legs = expedition.get("legs") or []
            index = next((position for position, leg in enumerate(legs) if leg.get("id") == leg_id), None)
            target = None if index is None else index + (1 if int(step) > 0 else -1)
            if index is None or not 0 <= target < len(legs):
                return False
            legs[index], legs[target] = legs[target], legs[index]
            return None
        return self._change(expedition_id, change)

    def replace_legs(self, expedition_id, systems, keep_home=True):
        """A community expedition's list: its stops, then the destination,
        then your way home if you'd set one."""
        def change(expedition):
            home = [leg for leg in expedition.get("legs") or [] if leg.get("kind") == "home"] if keep_home else []
            rows = [row for row in systems or () if str((row or {}).get("name") or "").strip()]
            legs = []
            for index, row in enumerate(rows):
                # A landing site or a named place on the list is a place too (Part 5).
                place_id = ""
                if row.get("body") or row.get("lat") is not None or row.get("title"):
                    place_id = self.add_bookmark(row.get("kind"), row["name"], row.get("body"), row.get("title"),
                                                 notes=row.get("note") or "", position=row.get("coords"), source="import",
                                                 expedition_id=expedition["id"], lat=row.get("lat"), lon=row.get("lon"))["id"]
                legs.append(self._bounded_leg({"system": row["name"], "coords": row.get("coords"),
                                               "kind": "destination" if index == len(rows) - 1 else "stop",
                                               "note": row.get("title") or row.get("note") or "", "body": row.get("body"),
                                               "lat": row.get("lat"), "lon": row.get("lon"), "place_id": place_id}))
            if not legs:
                return False
            expedition["legs"] = (legs + home)[-MAX_LEGS:]
            expedition["destination"] = legs[-1]["system"]
            return len(legs)
        return self._change(expedition_id, change)

    def rename(self, expedition_id, name, description=None):
        """A new name (and what it's for) for an expedition that already exists."""
        name = str(name or "").strip()[:100]
        if not name:
            return False

        def change(expedition):
            expedition["name"] = name
            if description is not None:
                expedition["description"] = str(description or "").strip()[:1000]
        return self._change(expedition_id, change)

    def set_ironman(self, expedition_id, on):
        return self._change(expedition_id, lambda expedition: expedition.__setitem__("ironman", bool(on)))

    def set_day_note(self, expedition_id, day, text):
        day = str(day or "")[:10]
        if not re.match(r"^\d{4}-\d{2}-\d{2}$", day):
            return False

        def change(expedition):
            notes = expedition.setdefault("day_notes", {})
            if str(text or "").strip():
                notes[day] = str(text).strip()[:2000]
            else:
                notes.pop(day, None)
        return self._change(expedition_id, change)

    def note_milestone(self, expedition_id, name):
        """Mark a milestone said, once; True the first time."""
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return False
            fresh = self._new_fact(expedition.setdefault("stats", self._stats()), "milestones", name)
        if fresh:
            self.save()
        return fresh

    def delete(self, expedition_id):
        with self.lock:
            before = len(self.data.get("expeditions") or [])
            self.data["expeditions"] = [
                row for row in self.data.get("expeditions") or [] if row.get("id") != expedition_id
            ]
            self.data["bookmarks"] = [
                row for row in self.data.get("bookmarks") or [] if row.get("expedition_id") != expedition_id
            ]
            if self.data.get("active_id") == expedition_id:
                self.data["active_id"] = None
            changed = len(self.data["expeditions"]) != before
        if changed:
            self.save()
        return changed

    @staticmethod
    def _objective_title(kind, target, count):
        label = OBJECTIVE_KINDS.get(kind, "Objective")
        if target:
            return f"{label}: {target}"
        if _integer(count, 1) > 1:
            return f"{label}: {_integer(count, 1)}"
        return label

    def add_objective(self, expedition_id, kind, target="", system="", body="", count=1, notes=""):
        kind = kind if kind in OBJECTIVE_KINDS else "manual"
        count = max(1, min(100000, _integer(count, 1)))
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return None
            rows = expedition.setdefault("objectives", [])
            objective = {
                "id": uuid.uuid4().hex[:10], "kind": kind,
                "title": self._objective_title(kind, str(target or "").strip(), count),
                "target": str(target or "").strip()[:200],
                "system": str(system or "").strip()[:120],
                "body": str(body or "").strip()[:160],
                "count": count, "progress": 0, "status": "pending",
                "automatic": kind != "manual", "notes": str(notes or "").strip()[:1000],
                "created": _stamp(), "completed": None, "evidence": [],
            }
            rows.append(objective)
            expedition["objectives"] = rows[-MAX_OBJECTIVES:]
            expedition["updated"] = _stamp()
        self.save()
        return copy.deepcopy(objective)

    def apply_objective_template(self, expedition_id, template_key):
        template = OBJECTIVE_TEMPLATES.get(str(template_key or ""))
        if not template:
            return []
        affected = []
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return []
            rows = expedition.setdefault("objectives", [])
            existing = {
                (str(row.get("kind") or ""), str(row.get("target") or "").casefold()): row
                for row in rows
            }
            for kind, target, count in template["objectives"]:
                identity = (kind, str(target or "").casefold())
                count = max(1, min(100000, _integer(count, 1)))
                current = existing.get(identity)
                if current:
                    # A commander can start with a focused template and later
                    # grow the same expedition into a long-haul campaign. Raise
                    # the target in place so verified progress and evidence are
                    # retained without creating two objectives that advance from
                    # the same journal fact.
                    if count <= max(1, _integer(current.get("count"), 1)):
                        continue
                    current["count"] = count
                    current["title"] = self._objective_title(kind, target, count)
                    if _integer(current.get("progress")) < count:
                        current["status"] = "pending"
                        current["completed"] = None
                    current["template"] = template["name"]
                    current["template_tier"] = template.get("tier") or "Standard"
                    if not current.get("notes") or str(current.get("notes")).startswith("Template:"):
                        current["notes"] = f"Template: {template['name']}"
                    affected.append(copy.deepcopy(current))
                    continue
                objective = {
                    "id": uuid.uuid4().hex[:10], "kind": kind,
                    "title": self._objective_title(kind, target, count),
                    "target": str(target or "")[:200], "system": "", "body": "",
                    "count": count, "progress": 0,
                    "status": "pending", "automatic": True,
                    "notes": f"Template: {template['name']}",
                    "template": template["name"],
                    "template_tier": template.get("tier") or "Standard",
                    "created": _stamp(), "completed": None, "evidence": [],
                }
                rows.append(objective)
                affected.append(copy.deepcopy(objective))
                existing[identity] = objective
            expedition["objectives"] = rows[-MAX_OBJECTIVES:]
            if affected:
                expedition["updated"] = _stamp()
        if affected:
            self.save()
        return affected

    def set_sector_plan(self, expedition_id, center, radius_ly=500, cell_size_ly=100,
                        name="Expedition sector"):
        if not isinstance(center, (list, tuple)) or len(center) < 3:
            raise ValueError("A three-coordinate sector centre is required")
        plan = {
            "name": str(name or "Expedition sector").strip()[:100],
            "center": [round(float(center[index]), 5) for index in range(3)],
            "radius_ly": max(25.0, min(5000.0, _number(radius_ly, 500))),
            "cell_size_ly": max(10.0, min(1000.0, _number(cell_size_ly, 100))),
            "updated": _stamp(),
        }
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return None
            expedition["sector_plan"] = plan
            expedition["updated"] = _stamp()
        self.save()
        return copy.deepcopy(plan)

    def clear_sector_plan(self, expedition_id):
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return False
            expedition["sector_plan"] = None
            expedition["updated"] = _stamp()
        self.save()
        return True

    def set_return_system(self, expedition_id, system):
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return False
            expedition["return_system"] = str(system or "").strip()[:120]
            expedition["updated"] = _stamp()
        self.save()
        return True

    def toggle_objective(self, expedition_id, objective_id):
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return False
            objective = next((row for row in expedition.get("objectives") or [] if row.get("id") == objective_id), None)
            if not objective:
                return False
            if objective.get("status") == "complete":
                objective["status"] = "pending"
                objective["progress"] = 0
                objective["completed"] = None
            else:
                objective["status"] = "complete"
                objective["progress"] = max(1, _integer(objective.get("count"), 1))
                objective["completed"] = _stamp()
            expedition["updated"] = _stamp()
        self.save()
        return True

    def remove_objective(self, expedition_id, objective_id):
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return False
            before = len(expedition.get("objectives") or [])
            expedition["objectives"] = [
                row for row in expedition.get("objectives") or [] if row.get("id") != objective_id
            ]
            changed = len(expedition["objectives"]) != before
        if changed:
            self.save()
        return changed

    def add_bookmark(self, kind, system="", body="", title="", priority="Normal", tags=None,
                     notes="", position=None, source="", expedition_id=None, lat=None, lon=None,
                     radius=None, url="", found=False):
        lat, lon = expedition_plan.latitude(lat), expedition_plan.longitude(lon)
        if lat is None or lon is None:
            lat = lon = None
        kind = _place_kind(kind, body, lat)
        system = str(system or "").strip()[:120]
        body = str(body or "").strip()[:160]
        title = str(title or body or system or kind).strip()[:200]
        expedition_id = expedition_id or self.data.get("active_id")
        tag_rows = [str(tag).strip()[:40] for tag in (tags or []) if str(tag).strip()][:12]
        pos = None
        if isinstance(position, (list, tuple)) and len(position) >= 3:
            try:
                pos = [round(float(position[index]), 5) for index in range(3)]
            except (TypeError, ValueError):
                pos = None
        with self.lock:
            duplicate = next((
                row for row in self.data.get("bookmarks") or []
                if row.get("expedition_id") == expedition_id and (
                    (url and row.get("url") == url)
                    or (_same(row.get("system"), system) and _same(row.get("body") or "-", body or "-")
                        and _same(row.get("title"), title)
                        and (lat is None or (expedition_plan.surface_distance(row.get("lat"), row.get("lon"), lat, lon, radius)
                                             or 0) <= expedition_plan.ARRIVE_M)))
            ), None)
            if duplicate:
                duplicate.update({
                    "priority": str(priority or "Normal").title(), "tags": tag_rows,
                    "notes": str(notes or duplicate.get("notes") or "")[:1000],
                    "position": pos or duplicate.get("position"), "updated": _stamp(),
                })
                bookmark = duplicate
            else:
                bookmark = {
                    "id": uuid.uuid4().hex[:10], "expedition_id": expedition_id,
                    "kind": kind, "system": system, "body": body, "title": title,
                    "priority": str(priority or "Normal").title(), "tags": tag_rows,
                    "notes": str(notes or "").strip()[:1000], "position": pos,
                    "source": str(source or "")[:80], "status": "pending",
                    "created": _stamp(), "updated": _stamp(), "visited": None,
                    "lat": lat, "lon": lon, "radius": radius, "url": url, "found": _stamp() if found else None,
                }
                bookmark = _bounded_place(bookmark)
                rows = self.data.setdefault("bookmarks", [])
                rows.append(bookmark)
                self.data["bookmarks"] = rows[-MAX_BOOKMARKS:]
        self.save()
        return copy.deepcopy(bookmark)

    def bookmarks(self, expedition_id=None):
        with self.lock:
            rows = copy.deepcopy(self.data.get("bookmarks") or [])
        if expedition_id is not None:
            rows = [row for row in rows if row.get("expedition_id") == expedition_id]
        return list(reversed(rows))

    def update_bookmark(self, bookmark_id, **updates):
        allowed = {"priority", "tags", "notes", "status", "title", "kind"}
        with self.lock:
            bookmark = next((row for row in self.data.get("bookmarks") or [] if row.get("id") == bookmark_id), None)
            if not bookmark:
                return False
            for key, value in updates.items():
                if key not in allowed:
                    continue
                if key == "tags":
                    value = [str(tag).strip()[:40] for tag in (value or []) if str(tag).strip()][:12]
                elif key == "priority":
                    value = str(value or "Normal").title()
                elif key == "kind":
                    value = _place_kind(value, bookmark.get("body"), bookmark.get("lat"))
                else:
                    value = str(value or "").strip()[:1000]
                bookmark[key] = value
            bookmark["updated"] = _stamp()
            if bookmark.get("status") == "visited" and not bookmark.get("visited"):
                bookmark["visited"] = _stamp()
            elif bookmark.get("status") != "visited":
                bookmark["visited"] = None
        self.save()
        return True

    def place_to_route(self, expedition_id, place_id, next_stop=False):
        """A place becomes a stop on the route: next, or before the destination."""
        with self.lock:
            place = next((row for row in self.data.get("bookmarks") or () if row.get("id") == place_id), None)
            expedition = self._find_ref(expedition_id)
            if not place or not expedition or not place.get("system"):
                return False
            legs = expedition.get("legs") or []
            if any(leg.get("place_id") == place_id for leg in legs):
                return False
            index = next((position for position, leg in enumerate(legs) if not leg.get("reached")), len(legs)) if next_stop else None
        return self.add_leg(expedition_id, place["system"], "stop", coords=place.get("position"), note=place.get("title") or "",
                            index=index, body=place.get("body") or "", lat=place.get("lat"), lon=place.get("lon"),
                            radius=place.get("radius"), place_id=place_id)

    def keep_find(self, expedition_id, find_id, dismiss=False):
        """One of the trip's finds kept as a place, or let go."""
        with self.lock:
            expedition = self._find_ref(expedition_id)
            find = next((row for row in (expedition or {}).get("finds") or () if row.get("id") == find_id), None)
            if not find:
                return False
            find["state"] = "dismissed" if dismiss else "kept"
        if dismiss:
            self.save()
            return True
        return self.add_bookmark("poi" if find.get("kind") == "codex" else "planet" if find.get("body") else "system",
                                 find.get("system"), find.get("body"), find.get("title"), notes=find.get("detail") or "",
                                 position=find.get("position"), source="find", expedition_id=expedition_id, found=True)

    def visit_near(self, system, body, lat, lon, radius=None, raw=None, *, grounded=False):
        """On the ground (from Status.json), visit nearby places and stops."""
        if not grounded:
            return {"places": [], "legs": []}
        titles, reached = [], []
        with self.lock:
            for place in self.data.get("bookmarks") or []:
                if place.get("status") == "visited" or place.get("lat") is None or not _same(place.get("system"), system):
                    continue
                if not _same(place.get("body"), body):
                    continue
                metres = expedition_plan.surface_distance(place["lat"], place["lon"], lat, lon, radius or place.get("radius"))
                if metres is not None and metres <= expedition_plan.ARRIVE_M:
                    place["status"], place["visited"] = "visited", _stamp(raw)
                    titles.append(place.get("title") or "A place")
            expedition = self._find_ref(self.data.get("active_id"))
            if expedition and expedition.get("status") == "active":
                for leg in expedition.get("legs") or []:
                    if leg.get("reached") or not leg.get("body") or not _same(leg.get("system"), system) or not _same(leg.get("body"), body):
                        continue
                    metres = (expedition_plan.surface_distance(leg["lat"], leg["lon"], lat, lon, radius or leg.get("radius"))
                              if leg.get("lat") is not None else None)
                    if leg.get("lat") is None or (metres is not None and metres <= expedition_plan.ARRIVE_M):
                        leg["reached"] = _stamp(raw)
                        self._record(expedition, raw or {}, "LEG", f"Reached {leg.get('note') or body}", "SURFACE")
                        reached.append(leg.get("note") or body)
                        break
                if titles or reached:
                    completed = self._place_objectives(expedition, raw)
                    for title in completed:
                        self._record(expedition, raw or {}, "OBJECTIVE", f"Objective complete: {title}")
                    expedition["updated"] = _stamp(raw)
        if titles or reached:
            self.save()
        return {"places": titles, "legs": reached}

    def refresh_place_objectives(self, expedition_id):
        """After places are added, kept or ticked by hand: the place
        objectives counted again."""
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return []
            completed = self._place_objectives(expedition)
            for title in completed:
                self._record(expedition, {}, "OBJECTIVE", f"Objective complete: {title}")
        self.save()
        return completed

    def _place_objectives(self, expedition, raw=None):
        """Visit every place on the list; visit N places (of a kind)."""
        places = [row for row in self.data.get("bookmarks") or () if row.get("expedition_id") == expedition.get("id")]
        visited = [row for row in places if row.get("status") == "visited"]
        completed = []
        for objective in expedition.get("objectives") or []:
            kind = objective.get("kind")
            if kind not in ("places_all", "places_count") or objective.get("status") == "complete":
                continue
            if kind == "places_all":
                objective["count"] = max(1, len(places))
                objective["progress"] = len(visited)
                done = bool(places) and len(visited) == len(places)
            else:
                target = _place_kind(objective.get("target")) if objective.get("target") else ""
                count = max(1, _integer(objective.get("count"), 1))
                objective["progress"] = min(count, sum(1 for row in visited if not target or row.get("kind") == target))
                done = objective["progress"] >= count
            if done:
                objective["status"] = "complete"
                objective["completed"] = _stamp(raw)
                completed.append(objective.get("title") or OBJECTIVE_KINDS.get(kind, kind))
        return completed

    def _picture_places(self, raw, system, body):
        """A screenshot taken at a place (same body, within a few km) is one
        of its pictures. Kept as the time and file, matched to the album later."""
        shot = {"at": _epoch(raw.get("timestamp")), "file": os.path.basename(str(raw.get("Filename") or "").replace("\\", "/"))}
        added = 0
        for place in self.data.get("bookmarks") or []:
            if not _same(place.get("system"), system) or place.get("kind") == "note":
                continue
            if place.get("body") and not _same(place.get("body"), body):
                continue
            if place.get("lat") is not None:
                metres = expedition_plan.surface_distance(place["lat"], place["lon"], raw.get("Latitude"), raw.get("Longitude"), place.get("radius"))
                if metres is None or metres > PICTURE_M:
                    continue
            shots = [row for row in place.get("shots") or () if row.get("at") != shot["at"]]
            place["shots"] = (shots + [shot])[-MAX_SHOTS:]
            added += 1
        return added

    @staticmethod
    def _add_find(expedition, raw, kind, system, body, title, detail="", position=None):
        """A find worth keeping (Part 5): offered on the page, kept with a click."""
        finds = expedition.setdefault("finds", [])
        if any(_same(row.get("system"), system) and _same(row.get("body"), body) and _same(row.get("title"), title) for row in finds):
            return
        finds.append({"id": uuid.uuid4().hex[:10], "kind": kind, "system": str(system or "")[:120], "body": str(body or "")[:160],
                      "title": str(title or "")[:200], "detail": str(detail or "")[:300], "at": _stamp(raw),
                      "position": expedition_plan.position(position), "state": "new"})
        expedition["finds"] = finds[-MAX_FINDS:]

    def remove_bookmark(self, bookmark_id):
        with self.lock:
            before = len(self.data.get("bookmarks") or [])
            self.data["bookmarks"] = [row for row in self.data.get("bookmarks") or [] if row.get("id") != bookmark_id]
            changed = len(self.data["bookmarks"]) != before
        if changed:
            self.save()
        return changed

    @staticmethod
    def _event_key(raw, event_uid=None):
        if event_uid:
            return str(event_uid)
        return "|".join(str(raw.get(key) or "") for key in (
            "timestamp", "event", "StarSystem", "SystemAddress", "BodyName",
            "BodyID", "Species", "EntryID", "Filename",
        ))

    @staticmethod
    def _context(raw, context=None):
        context = context if isinstance(context, dict) else {}
        raw_body = raw.get("BodyName")
        generic_body = raw.get("Body")
        if not raw_body and isinstance(generic_body, str) and not generic_body.isdigit():
            raw_body = generic_body
        return {
            "system": (
                raw.get("StarSystem") or raw.get("SystemName") or raw.get("System")
                or context.get("system") or ""
            ),
            # ScanOrganic reports a numeric Body ID, while Screenshot reports a
            # body name in the same field. Prefer the normalized live body name
            # for numeric records so body-scoped objectives remain usable.
            "body": (
                raw_body or context.get("body") or context.get("body_name")
                or generic_body or ""
            ),
            "position": raw.get("StarPos") or context.get("star_pos") or context.get("position"),
        }

    @staticmethod
    def _new_fact(stats, kind, key):
        """Record one semantic fact so repeated scans cannot inflate goals."""
        key = str(key or "").strip().casefold()
        if not key:
            return True
        facts = stats.setdefault("facts", {})
        bucket = facts.get(kind)
        if isinstance(bucket, list):
            bucket = {str(value).casefold(): True for value in bucket[-MAX_FACTS_PER_KIND:]}
        elif not isinstance(bucket, dict):
            bucket = {}
        facts[kind] = bucket
        if key in bucket:
            return False
        bucket[key] = True
        while len(bucket) > MAX_FACTS_PER_KIND:
            bucket.pop(next(iter(bucket)))
        return True

    @staticmethod
    def _body_fact_key(raw, system, body, suffix=""):
        system_key = raw.get("SystemAddress") or system
        body_key = raw.get("BodyID")
        if body_key is None:
            body_key = raw.get("Body") if isinstance(raw.get("Body"), (int, float)) else body
        return f"{system_key}|{body_key}|{suffix}"

    @staticmethod
    def _record(expedition, raw, kind, title, detail=""):
        rows = expedition.setdefault("events", [])
        rows.append({
            "timestamp": _stamp(raw), "kind": str(kind or "LOG"),
            "title": str(title or "Expedition event")[:240], "detail": str(detail or "")[:500],
        })
        expedition["events"] = rows[-MAX_EVENTS:]

    @staticmethod
    def _add_system(stats, system):
        if system and system not in stats.setdefault("systems", []):
            stats["systems"].append(system)
            stats["systems"] = stats["systems"][-5000:]

    @staticmethod
    def _objective_matches_context(objective, system, body):
        return (
            (not objective.get("system") or _same(objective.get("system"), system))
            and (not objective.get("body") or _same(objective.get("body"), body))
        )

    def _advance(self, expedition, raw, kind, match, evidence, amount=1):
        completed = []
        for objective in expedition.get("objectives") or []:
            if objective.get("status") == "complete" or objective.get("kind") != kind:
                continue
            if not match(objective):
                continue
            count = max(1, _integer(objective.get("count"), 1))
            objective["progress"] = min(count, _integer(objective.get("progress")) + max(1, amount))
            objective.setdefault("evidence", []).append({"timestamp": _stamp(raw), "detail": evidence})
            objective["evidence"] = objective["evidence"][-12:]
            if objective["progress"] >= count:
                objective["status"] = "complete"
                objective["completed"] = _stamp(raw)
                completed.append(objective.get("title") or OBJECTIVE_KINDS.get(kind, kind))
        return completed

    def _visit_bookmarks(self, system, body="", raw=None):
        visited = []
        event_epoch = _epoch((raw or {}).get("timestamp"))
        for bookmark in self.data.get("bookmarks") or []:
            if bookmark.get("status") == "visited" or not _same(bookmark.get("system"), system):
                continue
            if bookmark.get("body") and not _same(bookmark.get("body"), body):
                continue
            # A surface site needs you there, not just at its planet.
            if bookmark.get("lat") is not None:
                if (raw or {}).get("event") != "Touchdown" or (raw or {}).get("PlayerControlled") is False:
                    continue
                metres = expedition_plan.surface_distance(bookmark["lat"], bookmark["lon"], (raw or {}).get("Latitude"),
                                                          (raw or {}).get("Longitude"), bookmark.get("radius"))
                if metres is None or metres > expedition_plan.ARRIVE_M:
                    continue
            if event_epoch and event_epoch < _epoch(bookmark.get("created")):
                continue
            bookmark["status"] = "visited"
            bookmark["visited"] = _stamp(raw)
            visited.append(bookmark.get("title") or bookmark.get("kind") or "Bookmark")
        return visited

    def observe_event(self, raw, context=None, event_uid=None, historical=False):
        if not isinstance(raw, dict):
            return None
        event = raw.get("event")
        if event not in SUPPORTED_EVENTS:
            return None
        with self.lock:
            expedition = self._find_ref(self.data.get("active_id"))
            key = self._event_key(raw, event_uid)
            if key in self._seen:
                return None
            facts = self._context(raw, context)
            system, body = facts["system"], facts["body"]
            bookmark_visited = []
            if event in {"Location", "FSDJump", "CarrierJump"}:
                bookmark_visited = self._visit_bookmarks(system, raw=raw)
            elif event in {"Scan", "SAAScanComplete", "ScanOrganic", "CodexEntry", "Screenshot",
                           "ApproachBody", "Touchdown", "SupercruiseExit", "Disembark"}:
                bookmark_visited = self._visit_bookmarks(system, body, raw=raw)
            pictured = self._picture_places(raw, system, body) if event == "Screenshot" else 0
            bookmark_visited = list(bookmark_visited)
            if not expedition or expedition.get("status") != "active":
                if bookmark_visited or pictured:
                    self.save()
                    return {"changed": True, "completed": [], "bookmarks_visited": bookmark_visited,
                            "historical": bool(historical)}
                return None
            if _epoch(raw.get("timestamp")) and _epoch(raw.get("timestamp")) < _epoch(expedition.get("started")):
                if bookmark_visited or pictured:
                    self.save()
                    return {"changed": True, "completed": [], "bookmarks_visited": bookmark_visited,
                            "historical": bool(historical)}
                return None
            self._seen.add(key)
            seen = self.data.setdefault("seen", [])
            seen.append(key)
            if len(seen) > MAX_SEEN:
                expired = seen[:-MAX_SEEN]
                self.data["seen"] = seen[-MAX_SEEN:]
                for old in expired:
                    self._seen.discard(old)

            stats = expedition.setdefault("stats", self._stats())
            completed = []
            milestones = []
            changed = bool(bookmark_visited or pictured)
            if bookmark_visited:
                completed += self._place_objectives(expedition, raw)
            if event == "LoadGame":
                stats["sessions"] = _integer(stats.get("sessions")) + 1
                self._record(expedition, raw, "SESSION", "Expedition session resumed", system)
                changed = True
            elif event == "Shutdown":
                self._record(expedition, raw, "SESSION", "Expedition session closed", expedition.get("end_system") or system)
                changed = True
            elif event in {"Location", "FSDJump", "CarrierJump"}:
                self._add_system(stats, system)
                expedition["end_system"] = system or expedition.get("end_system")
                if event in {"FSDJump", "CarrierJump"}:
                    stats["jumps"] = _integer(stats.get("jumps")) + 1
                    stats["distance_ly"] = round(_number(stats.get("distance_ly")) + _number(raw.get("JumpDist")), 2)
                    self._record(expedition, raw, "JUMP", f"Arrived in {system or 'Unknown'}", f"{_number(raw.get('JumpDist')):.1f} ly")
                    if _integer(stats.get("jumps")) == 1:
                        milestones.append("set_out")
                    if event == "FSDJump":
                        stats["streak_jumps"] = _integer(stats.get("streak_jumps")) + 1
                        stats["streak_ly"] = round(_number(stats.get("streak_ly")) + _number(raw.get("JumpDist")), 2)
                        stats["best_streak_jumps"] = max(_integer(stats.get("best_streak_jumps")), stats["streak_jumps"])
                        stats["jump_times"] = (list(stats.get("jump_times") or []) + [_epoch(raw.get("timestamp"))])[-600:]
                        stats["jump_ly"] = (list(stats.get("jump_ly") or []) + [round(_number(raw.get("JumpDist")), 2)])[-600:]
                for leg in expedition.get("legs") or []:
                    # A leg with a planet waits for the planet (Part 5).
                    if not leg.get("reached") and not leg.get("body") and _same(leg.get("system"), system):
                        leg["reached"] = _stamp(raw)
                        self._record(expedition, raw, "LEG", f"Reached {system}", str(leg.get("kind") or "stop").upper())
                        if leg.get("kind") == "home" and _integer(stats.get("jumps")):
                            milestones.append("home")
                        break
                completed += self._advance(
                    expedition, raw, "reach_system",
                    lambda objective: _same(objective.get("target") or objective.get("system"), system),
                    f"Arrived in {system}",
                )
                position = facts.get("position")
                region = None
                here = expedition_plan.position(position)
                if here is not None:
                    if not stats.get("start_pos"):
                        stats["start_pos"] = here
                    far = expedition_plan.distance(stats.get("start_pos"), here) or 0.0
                    if far > _number(stats.get("furthest_ly")):
                        # Said each time you pass another thousand light years out.
                        if int(far // 1000) > int(_number(stats.get("furthest_ly")) // 1000):
                            milestones.append(f"furthest_{int(far // 1000)}")
                        stats["furthest_ly"] = round(far, 2)
                if isinstance(position, (list, tuple)) and len(position) >= 3:
                    try:
                        region = find_region(*(float(position[index]) for index in range(3)))
                    except (TypeError, ValueError):
                        region = None
                if region and self._new_fact(stats, "regions", region[0]):
                    stats["regions"] = _integer(stats.get("regions")) + 1
                    if _integer(stats.get("jumps")):
                        milestones.append(f"region_{region[0]}")
                    completed += self._advance(
                        expedition, raw, "region_count", lambda _objective: True,
                        f"Entered region {region[0]:02d} {region[1]}",
                    )
                    completed += self._advance(
                        expedition, raw, "visit_region",
                        lambda objective: _same(objective.get("target"), region[1])
                        or _same(objective.get("target"), str(region[0])),
                        f"Entered region {region[0]:02d} {region[1]}",
                    )
                changed = True
            elif event == "Touchdown" and raw.get("PlayerControlled") is not False:
                for leg in expedition.get("legs") or []:
                    if leg.get("reached") or not leg.get("body") or not _same(leg.get("system"), system) or not _same(leg.get("body"), body):
                        continue
                    if leg.get("lat") is not None:
                        metres = expedition_plan.surface_distance(leg["lat"], leg["lon"], raw.get("Latitude"), raw.get("Longitude"), leg.get("radius"))
                        if metres is None or metres > expedition_plan.ARRIVE_M:
                            continue
                    leg["reached"] = _stamp(raw)
                    self._record(expedition, raw, "LEG", f"Reached {leg.get('note') or body}", "SURFACE" if leg.get("lat") is not None else "BODY")
                    changed = True
                    break
            elif event == "FSSDiscoveryScan":
                fact = raw.get("SystemAddress") or system
                if self._new_fact(stats, "honks", fact):
                    stats["bodies_reported"] = _integer(stats.get("bodies_reported")) + _integer(raw.get("BodyCount"))
                    changed = True
            elif event == "FSSAllBodiesFound":
                fact = raw.get("SystemAddress") or system
                if self._new_fact(stats, "fss_systems", fact):
                    stats["fss_scans"] = _integer(stats.get("fss_scans")) + 1
                    completed += self._advance(
                        expedition, raw, "fss_system",
                        lambda objective: (not objective.get("target") or _same(objective.get("target"), system))
                        and self._objective_matches_context(objective, system, body),
                        f"FSS identified all {_integer(raw.get('Count'))} bodies in {system}",
                    )
                    plan = expedition.get("sector_plan") or {}
                    position = facts.get("position")
                    inside_sector = False
                    if (
                        isinstance(position, (list, tuple)) and len(position) >= 3
                        and isinstance(plan.get("center"), (list, tuple))
                        and len(plan["center"]) >= 3
                    ):
                        try:
                            dx = float(position[0]) - float(plan["center"][0])
                            dz = float(position[2]) - float(plan["center"][2])
                            inside_sector = math.hypot(dx, dz) <= float(plan.get("radius_ly") or 0)
                        except (TypeError, ValueError):
                            inside_sector = False
                    if inside_sector:
                        completed += self._advance(
                            expedition, raw, "sector_fss_count", lambda _objective: True,
                            f"Completed sector FSS survey in {system}",
                        )
                    changed = True
            elif event == "Scan":
                planet_class = _localized(raw, "PlanetClass").casefold()
                terraformable = str(raw.get("TerraformState") or "").casefold() == "terraformable"
                valuable = terraformable or planet_class in HIGH_VALUE_WORLDS
                first = unclaimed(raw)
                body_fact = self._body_fact_key(raw, system, body)
                if valuable and self._new_fact(stats, "valuable_bodies", body_fact):
                    stats["valuable_worlds"] = _integer(stats.get("valuable_worlds")) + 1
                    label = "Terraformable " + (planet_class or "world") if terraformable and planet_class not in HIGH_VALUE_WORLDS else (planet_class or "world")
                    self._add_find(expedition, raw, "valuable", system, body, f"{body or system}",
                                   f"{label[:1].upper()}{label[1:]}{', first discovered' if first else ''}", facts.get("position"))
                    completed += self._advance(
                        expedition, raw, "valuable_count", lambda _objective: True,
                        f"{body or planet_class} in {system}",
                    )
                if footfall_open(raw) and raw.get("Landable"):
                    self._new_fact(stats, "unwalked", self._body_fact_key(raw, system, raw.get("BodyName") or body))
                if first and self._new_fact(stats, "first_bodies", body_fact):
                    stats["first_discoveries"] = _integer(stats.get("first_discoveries")) + 1
                    completed += self._advance(
                        expedition, raw, "first_discovery_count", lambda _objective: True,
                        f"Undiscovered body {body or raw.get('BodyID')} in {system}",
                    )
                changed = valuable or first or changed
            elif event == "SAAScanComplete":
                fact = self._body_fact_key(raw, system, body)
                if self._new_fact(stats, "dss_bodies", fact):
                    stats["dss_maps"] = _integer(stats.get("dss_maps")) + 1
                    probes, target = _integer(raw.get("ProbesUsed")), _integer(raw.get("EfficiencyTarget"))
                    if target and probes and probes <= target:
                        stats["dss_efficient"] = _integer(stats.get("dss_efficient")) + 1
                    completed += self._advance(
                        expedition, raw, "dss_body",
                        lambda objective: _same(objective.get("target") or objective.get("body"), body)
                        and self._objective_matches_context(objective, system, body),
                        f"Mapped {body or raw.get('BodyID')} in {system}",
                    )
                    completed += self._advance(expedition, raw, "dss_count", lambda _objective: True, f"Mapped {body} in {system}")
                    changed = True
            elif event == "ScanOrganic" and str(raw.get("ScanType") or "").casefold() == "analyse":
                species = _localized(raw, "Species") or _localized(raw, "Genus")
                genus = _localized(raw, "Genus") or str(species).split(" ", 1)[0]
                fact = self._body_fact_key(raw, system, body, species)
                if self._new_fact(stats, "bio_analyses", fact):
                    stats["bio_analyses"] = _integer(stats.get("bio_analyses")) + 1
                    completed += self._advance(
                        expedition, raw, "bio_species",
                        lambda objective: _same(objective.get("target"), species)
                        and self._objective_matches_context(objective, system, body),
                        f"Analysed {species} on {body or system}",
                    )
                    completed += self._advance(
                        expedition, raw, "bio_genus",
                        lambda objective: _same(objective.get("target"), genus),
                        f"Completed genus {genus} on {body or system}",
                    )
                    completed += self._advance(expedition, raw, "bio_count", lambda _objective: True, f"Analysed {species}")
                    changed = True
            elif event == "CodexEntry":
                category = _localized(raw, "Category") or _localized(raw, "SubCategory")
                region = _localized(raw, "Region")
                fact = raw.get("EntryID") or self._body_fact_key(raw, system, body, _localized(raw, "Name"))
                if self._new_fact(stats, "codex_entries", fact):
                    stats["codex"] = _integer(stats.get("codex")) + 1
                    completed += self._advance(
                        expedition, raw, "codex_category",
                        lambda objective: _same(objective.get("target"), category),
                        f"{_localized(raw, 'Name', 'Codex entry')} · {category}",
                    )
                    completed += self._advance(expedition, raw, "codex_count", lambda _objective: True, _localized(raw, "Name", "Codex entry"))
                    if raw.get("IsNewEntry"):
                        stats["codex_new"] = _integer(stats.get("codex_new")) + 1
                        self._add_find(expedition, raw, "codex", system, body, _localized(raw, "Name", "Codex entry"),
                                       f"New to your codex · {category}", facts.get("position"))
                        completed += self._advance(expedition, raw, "codex_new_count", lambda _objective: True,
                                                   f"New to your codex: {_localized(raw, 'Name', 'Codex entry')}")
                    completed += self._advance(
                        expedition, raw, "visit_region",
                        lambda objective: _same(objective.get("target"), region),
                        f"Codex region fact: {region}",
                    )
                    changed = True
            elif event == "FSSSignalDiscovered":
                stats["signals"] = _integer(stats.get("signals")) + 1
                changed = True
            elif event == "Died":
                stats["deaths"] = _integer(stats.get("deaths")) + 1
                self._incident(expedition, raw, "DEATH", "The ship was lost")
                milestones.append("close_call")
                if expedition.get("ironman"):
                    expedition["status"] = "failed"
                    expedition["ended"] = _stamp(raw)
                    self.data["active_id"] = None
                    self._record(expedition, raw, "IRONMAN", "Ironman expedition failed", "One life, and it was lost")
                changed = True
            elif event == "HullDamage":
                health = _number(raw.get("Health"), 1.0)
                if raw.get("PlayerPilot", True) and not raw.get("Fighter") and health < SCARE_HULL and not stats.get("scare_open"):
                    stats["scares"] = _integer(stats.get("scares")) + 1
                    stats["scare_open"] = 1
                    self._incident(expedition, raw, "SCARE", f"Hull down to {health * 100:.0f}%")
                    milestones.append("close_call")
                    changed = True
            elif event in {"RepairAll", "Repair"}:
                stats["scare_open"] = 0
            elif event == "Disembark" and raw.get("OnPlanet") and not raw.get("OnStation"):
                # A first footfall: the body's Scan said nobody had walked it.
                key = self._body_fact_key(raw, system, raw.get("Body") or body)
                if key and key in (stats.get("facts") or {}).get("unwalked", {}) and new_ground(raw) and self._new_fact(stats, "footfalls", key):
                    stats["first_footfalls"] = _integer(stats.get("first_footfalls")) + 1
                    completed += self._advance(expedition, raw, "first_footfall_count", lambda _objective: True,
                                               f"First footfall on {raw.get('Body') or body}")
                    self._record(expedition, raw, "FOOTFALL", f"First footfall on {raw.get('Body') or body}")
                    self._add_find(expedition, raw, "footfall", system, raw.get("Body") or body, raw.get("Body") or body,
                                   "Your first footfall: nobody had walked here", facts.get("position"))
                    changed = True
            elif event == "Screenshot":
                fact = raw.get("Filename") or self._body_fact_key(raw, system, body, raw.get("timestamp"))
                if self._new_fact(stats, "screenshots", fact):
                    stats["screenshots"] = _integer(stats.get("screenshots")) + 1
                    completed += self._advance(
                        expedition, raw, "screenshot_system",
                        lambda objective: _same(objective.get("target") or objective.get("system"), system),
                        f"Screenshot in {system}",
                    )
                    completed += self._advance(expedition, raw, "screenshot_count", lambda _objective: True, f"Screenshot in {system}")
                    changed = True

            # A place the Watcher asked to be taken (5.6.1).
            from voidcompass.overlays import watcher_places
            place = watcher_places.place_of(event, raw)
            if place:
                completed += self._advance(expedition, raw, "pilgrimage", lambda objective: _same(objective.get("target"), place),
                                           f"Reached {watcher_places.words(place)}")
            if event in {"Location", "FSDJump", "CarrierJump"}:
                completed += self._advance(
                    expedition, raw, "pilgrimage",
                    lambda objective: objective.get("target") == "first_place" and _same(objective.get("system"), system),
                    f"Back where it first woke: {system}")
            if completed:
                for title in completed:
                    self._record(expedition, raw, "OBJECTIVE", f"Objective complete: {title}")
                changed = True
            if changed:
                expedition["updated"] = _stamp(raw)
        if changed:
            self.save()
            return {
                "changed": True, "completed": completed,
                "bookmarks_visited": bookmark_visited, "historical": bool(historical),
                "milestones": [] if historical else milestones,
                "expedition_id": expedition.get("id"),
            }
        return None

    def _incident(self, expedition, raw, kind, title):
        """A death or a hull scare: the streak starts again."""
        stats = expedition.setdefault("stats", self._stats())
        stats["last_incident"] = _stamp(raw)
        stats["streak_jumps"] = 0
        stats["streak_ly"] = 0.0
        self._record(expedition, raw, kind, title, expedition.get("end_system") or "")

    def observe_recon(self, system, score=0):
        with self.lock:
            expedition = self._find_ref(self.data.get("active_id"))
            if not expedition or expedition.get("status") != "active":
                return []
            raw = {"timestamp": _stamp(), "event": "VoidCompassRecon"}
            stats = expedition.setdefault("stats", self._stats())
            if not self._new_fact(stats, "recon_systems", system):
                return []
            stats["recon"] = _integer(stats.get("recon")) + 1
            completed = self._advance(
                expedition, raw, "recon_system",
                lambda objective: (
                    not objective.get("target") and not objective.get("system")
                ) or _same(objective.get("target") or objective.get("system"), system),
                f"Recon {score}/100 for {system}",
            )
            self._record(expedition, raw, "RECON", f"Recon saved for {system}", f"{_integer(score)}/100")
            expedition["updated"] = _stamp()
        self.save()
        return completed

    @staticmethod
    def progress(expedition):
        objectives = list((expedition or {}).get("objectives") or [])
        complete = sum(1 for row in objectives if row.get("status") == "complete")
        return complete, len(objectives)

    def status_snapshot(self, next_waypoint=None):
        expedition = self.active()
        if not expedition:
            return {"active": False}
        complete, total = self.progress(expedition)
        pending = next((row for row in expedition.get("objectives") or [] if row.get("status") != "complete"), None)
        stats = expedition.get("stats") or {}
        return {
            "active": True, "id": expedition.get("id"), "name": expedition.get("name"),
            "status": expedition.get("status"), "destination": expedition.get("destination"),
            "return_system": expedition.get("return_system"), "objectives_complete": complete,
            "objectives_total": total, "next_objective": pending.get("title") if pending else None,
            "next_waypoint": next_waypoint, "jumps": _integer(stats.get("jumps")),
            "distance_ly": round(_number(stats.get("distance_ly")), 1),
            "systems": len(stats.get("systems") or []),
            "sessions": _integer(stats.get("sessions")),
        }

    def resume_briefing(self, next_waypoint=None):
        snapshot = self.status_snapshot(next_waypoint=next_waypoint)
        if not snapshot.get("active"):
            return None
        progress = f"{snapshot['objectives_complete']} of {snapshot['objectives_total']} objectives complete"
        next_action = snapshot.get("next_objective") or (
            f"Next waypoint {snapshot['next_waypoint']}" if snapshot.get("next_waypoint") else "No pending objective"
        )
        return (
            f"Expedition {snapshot['name']} resumed. {progress}. "
            f"{next_action}. {snapshot['systems']} systems and {snapshot['distance_ly']:.1f} light years recorded."
        )

    def export_payload(self, expedition_id):
        with self.lock:
            expedition = self._find_ref(expedition_id)
            if not expedition:
                return None
            bookmarks = [
                row for row in self.data.get("bookmarks") or []
                if row.get("expedition_id") == expedition_id
            ]
            return {
                "format": "voidcompass-expedition", "schema": 1,
                "exported": _stamp(), "expedition": copy.deepcopy(expedition),
                "bookmarks": copy.deepcopy(bookmarks),
            }

    def import_payload(self, payload):
        if not isinstance(payload, dict) or payload.get("format") != "voidcompass-expedition":
            raise ValueError("Not a VoidCompass expedition export")
        source = payload.get("expedition")
        if not isinstance(source, dict):
            raise ValueError("Expedition record is missing")
        expedition = copy.deepcopy(source)
        old_id = expedition.get("id")
        expedition["id"] = uuid.uuid4().hex[:12]
        expedition["name"] = str(expedition.get("name") or "Imported expedition")[:100]
        expedition["description"] = str(expedition.get("description") or "")[:1000]
        expedition["status"] = "paused"
        expedition["ended"] = None
        expedition["updated"] = _stamp()
        expedition = self._bounded_expedition(expedition)
        with self.lock:
            self.data.setdefault("expeditions", []).append(expedition)
            self.data["expeditions"] = self.data["expeditions"][-MAX_EXPEDITIONS:]
            for source_bookmark in payload.get("bookmarks") or []:
                if not isinstance(source_bookmark, dict):
                    continue
                bookmark = copy.deepcopy(source_bookmark)
                bookmark["id"] = uuid.uuid4().hex[:10]
                bookmark["expedition_id"] = expedition["id"]
                bookmark["source"] = f"import:{old_id or 'unknown'}"
                self.data.setdefault("bookmarks", []).append(bookmark)
            self.data["bookmarks"] = self.data["bookmarks"][-MAX_BOOKMARKS:]
        self.save()
        return copy.deepcopy(expedition)

    def waypoint_lines(self, expedition_id):
        expedition = self.get(expedition_id)
        if not expedition:
            return []
        names = []
        for name in (expedition.get("start_system"), expedition.get("destination"), expedition.get("return_system")):
            if name and name not in names:
                names.append(name)
        for objective in expedition.get("objectives") or []:
            name = objective.get("system") or (objective.get("target") if objective.get("kind") == "reach_system" else None)
            if name and name not in names:
                names.append(name)
        for bookmark in reversed(self.bookmarks(expedition_id)):
            name = bookmark.get("system")
            if name and name not in names:
                names.append(name)
        return names

    def report_session(self, expedition):
        expedition = expedition or {}
        stats = expedition.get("stats") or {}
        return {
            "started": expedition.get("started"), "ended": expedition.get("ended"),
            "start_system": expedition.get("start_system"),
            "end_system": expedition.get("end_system"), "jumps": _integer(stats.get("jumps")),
            "distance_ly": _number(stats.get("distance_ly")),
            "fss_surveys": _integer(stats.get("fss_scans")),
            "dss_maps": _integer(stats.get("dss_maps")),
            "bio_analyses": _integer(stats.get("bio_analyses")),
            "codex": _integer(stats.get("codex")),
            "screenshots": _integer(stats.get("screenshots")),
            "highlights": copy.deepcopy(expedition.get("events") or []),
        }

    def markdown_appendix(self, expedition):
        expedition = expedition or {}
        complete, total = self.progress(expedition)
        stats = expedition.get("stats") or {}
        lines = [
            "", "## Expedition Mission Control", "",
            f"- Expedition: {expedition.get('name') or 'Unnamed'}",
            f"- Status: {str(expedition.get('status') or 'unknown').title()}",
            f"- Objective progress: {complete}/{total}",
            f"- Sessions: {_integer(stats.get('sessions'))}",
        ]
        if expedition.get("description"):
            lines.append(f"- Purpose: {expedition['description']}")
        objectives = expedition.get("objectives") or []
        if objectives:
            lines.extend(["", "### Objectives", ""])
            for row in objectives:
                marker = "x" if row.get("status") == "complete" else " "
                progress = f" ({_integer(row.get('progress'))}/{max(1, _integer(row.get('count'), 1))})"
                lines.append(f"- [{marker}] {row.get('title') or 'Objective'}{progress}")
        bookmarks = list(reversed(self.bookmarks(expedition.get("id"))))
        if bookmarks:
            lines.extend(["", "### Bookmarks and revisit targets", ""])
            for row in bookmarks:
                location = " · ".join(filter(None, (row.get("system"), row.get("body"))))
                tags = f" [{', '.join(row.get('tags') or [])}]" if row.get("tags") else ""
                lines.append(
                    f"- {row.get('priority') or 'Normal'} · {row.get('title') or row.get('kind')}"
                    f" — {location or 'Location unspecified'}{tags}"
                )
        return "\n".join(lines)
