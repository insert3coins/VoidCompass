"""The commander's biological Codex record, for the survey's flags (5.5.1.6).

Like SrvSurvey's bio panel, the survey can mark the species worth
logging for the Codex: never logged anywhere, or never logged in the current
galactic region. That needs every Codex entry the commander has made, so this
keeps one compact row per biological CodexEntry, imported once from every
journal file (only new or changed files are read again) and extended live.

A row is ``[timestamp, entry, region, system address, body id]``. ``entry`` is
the game's own identifier, such as ``$Codex_Ent_Bacterial_01_G_Name;`` (one
colour variant of Bacterium Aurasus), which reads the same in every game
language. A variant's identifier starts with its species' identifier
(``$Codex_Ent_Bacterial_01``), which is how species-level flags are found.
"""

from __future__ import annotations

from functools import lru_cache
import json
import os
import re
import threading

from voidcompass.core.journal_files import journal_sort_key
from voidcompass.core.paths import resource_path
from voidcompass.core.persistence_queue import persistence_queue
from voidcompass.exploration.galactic_regions import find_region
from voidcompass.exploration.travel_history import commander_matches

# 2 (5.7.8): every other Codex entry kept as its EntryID per region (body and
# geology types for the new-to-Codex marks), so older files are read again.
# 4 (6.0.1): what you've scanned and sampled, by region (``had``). Elite logs a
# kind of star or world the moment you scan one and life as you sample it, so one
# with no entry was in your Codex before your journals begin. The files are read
# again for it; the rows are kept.
SCHEMA, KEPT_SCHEMAS = 4, (3, 4)
MARKERS = tuple(
    marker
    for event in ("CodexEntry", "Commander", "LoadGame", "ScanOrganic")
    for marker in (f'"event":"{event}"', f'"event": "{event}"')
) + ('"PlanetClass"', '"StarType"', '"StarPos"')      # scans of worlds and stars, and arrivals
_REGION = re.compile(r"_(\d+);?$")
NEW, REGION = "new", "region"


def region_id(value):
    """``$Codex_RegionName_18;`` (or 18) as 18; None when unknown."""
    if isinstance(value, int):
        return value
    match = _REGION.search(str(value or "").strip())
    return int(match.group(1)) if match else None


@lru_cache(maxsize=1)
def reference():
    """codexRef.json (Canonn's Codex reference): each entry's identifier
    (``$Codex_Ent_Bacterial_01_O_Name;``) -> (English name, HUD category),
    such as ("Bacterium Aurasus - Turquoise", "Biology")."""
    try:
        with open(resource_path("data", "codexRef.json"), "r", encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return {}
    return {row["name"]: (str(row.get("english_name") or ""), str(row.get("hud_category") or ""))
            for row in (data.values() if isinstance(data, dict) else ()) if isinstance(row, dict) and row.get("name")}


def body_entry(raw):
    """The EntryID a journal Scan's star or world goes under in the Codex, or ""."""
    from voidcompass.outrider import codex_bodies
    if raw.get("StarType"):
        entry = codex_bodies.star_entry(raw["StarType"], raw.get("Luminosity"))
    else:
        air = raw.get("AtmosphereType")
        entry = codex_bodies.planet_entry(raw.get("PlanetClass"), raw.get("TerraformState") == "Terraformable", raw.get("Atmosphere") or "" if air is None else air)
    return str(entry or "")


def species_prefix(species_key):
    """``$Codex_Ent_Bacterial_01_Name;`` -> ``$Codex_Ent_Bacterial_01``."""
    key = str(species_key or "").strip()
    return key[:-len("_Name;")] if key.endswith("_Name;") else ""


class CodexIndex:
    def __init__(self, path):
        self.path = path
        self.lock = threading.RLock()
        self.rows = []
        self.files = {}
        self.revision = 0
        self._by_entry = {}
        # {EntryID: [region, ...]}: stars, planets, geology and the rest (5.7.8).
        self.types = {}
        # {EntryID or variant: [region, ...]}: scanned or sampled there, so logged there by now (6.0.1).
        self.had = {}
        self.load()

    # -- storage -------------------------------------------------------------
    def load(self):
        if not self.path or not os.path.exists(self.path):
            return
        try:
            with open(self.path, "r", encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, ValueError):
            return
        if not isinstance(data, dict):
            return
        with self.lock:
            # An index older than that filed geology as biology (5.7.8): rebuilt from the files.
            self.rows = [row for row in data.get("rows") or [] if isinstance(row, list) and len(row) >= 5] if data.get("schema") in KEPT_SCHEMAS else []
            # An older index hasn't everything this one keeps: read every file again.
            self.files = ({str(key): str(value) for key, value in (data.get("files") or {}).items()}
                          if data.get("schema") == SCHEMA else {})
            self.types, self.had = ({str(key): list(value) for key, value in (data.get(kept) or {}).items() if isinstance(value, list)}
                                    for kept in ("types", "had"))
            self._reindex()

    def _reindex(self):
        self._by_entry = {}
        for row in self.rows:
            self._by_entry.setdefault(str(row[1]), []).append(row)
        self.revision += 1

    def _payload(self):
        with self.lock:
            return {"schema": SCHEMA, "rows": list(self.rows), "files": dict(self.files),
                    "types": {key: list(value) for key, value in self.types.items()},
                    "had": {key: list(value) for key, value in self.had.items()}}

    def save(self, immediate=False):
        if self.path:
            persistence_queue().submit_json(self.path, source=self._payload, indent=None,
                                            delay_s=0.25 if immediate else 3.0, immediate=immediate)

    def flush(self, wait=False):
        self.save(immediate=True)
        if wait and self.path:
            persistence_queue().flush(self.path, timeout=1.0)

    # -- recording -----------------------------------------------------------
    def _record_type(self, raw):
        """Any other CodexEntry: its EntryID, once per region."""
        try:
            entry_id = str(int(raw.get("EntryID")))
        except (TypeError, ValueError):
            return False
        region = region_id(raw.get("Region"))
        regions = self.types.setdefault(entry_id, [])
        if region in regions:
            return False
        regions.append(region)
        return True

    def _record_had(self, raw, region):
        """A star or world you've scanned, or life you've sampled, in this region; True when that's new to the index."""
        if raw.get("event") == "ScanOrganic":
            key = str(raw.get("Variant") or raw.get("Species") or "").strip()
            key = key if key.startswith("$Codex_Ent_") else ""
        else:
            key = body_entry(raw)
        if not key or region is None or region in self.had.get(key, ()):
            return False
        self.had.setdefault(key, []).append(region)
        return True

    def _record(self, raw):
        """Add one biological CodexEntry; True when it was new to the index."""
        if raw.get("event") != "CodexEntry":
            return False
        # Geology and anomalies share the Biology category with the organics
        # (5.7.8): only Organic Structures are species; the rest are types.
        subcategory = str(raw.get("SubCategory") or "").casefold()
        biology = "organic_structures" in subcategory if subcategory else "biology" in str(raw.get("Category") or "").casefold()
        if not biology:
            return self._record_type(raw)
        entry = str(raw.get("Name") or "").strip()
        timestamp = str(raw.get("timestamp") or "")
        if not entry.startswith("$Codex_Ent_") or not timestamp:
            return False
        row = [timestamp, entry, region_id(raw.get("Region")), raw.get("SystemAddress"), raw.get("BodyID")]
        known = self._by_entry.setdefault(entry, [])
        if any(existing[0] == timestamp for existing in known):
            return False
        self.rows.append(row)
        known.append(row)
        return True

    def observe(self, raw, region=None):
        """A live journal event; ``region``: the one you're in, for a Scan or a ScanOrganic."""
        if not isinstance(raw, dict):
            return False
        with self.lock:
            if raw.get("event") in ("Scan", "ScanOrganic"):
                # The first of three samples can come just before its entry: the next one says whether there was one.
                added = raw.get("ScanType") != "Log" and self._record_had(raw, region)
            else:
                added = self._record(raw)
            if added:
                self.revision += 1
        if added:
            self.save()
        return added

    def import_journals(self, journal_path, commander=None, fid=None):
        """Read every journal file not read before (or changed since)."""
        if not journal_path or not os.path.isdir(journal_path):
            return 0
        names = sorted((name for name in os.listdir(journal_path)
                        if name.startswith("Journal.") and name.endswith(".log")), key=journal_sort_key)
        added, had = 0, False
        for name in names:
            path = os.path.join(journal_path, name)
            try:
                signature = f"{os.path.getsize(path)}:{int(os.path.getmtime(path))}"
            except OSError:
                continue
            if self.files.get(name) == signature:
                continue
            active = not bool(commander or fid)
            try:
                with open(path, "r", encoding="utf-8", errors="ignore") as handle:
                    lines = [line for line in handle if any(marker in line for marker in MARKERS)]
            except OSError:
                continue
            events = []
            for line in lines:
                try:
                    events.append(json.loads(line))
                except ValueError:
                    continue
            address = region = None
            with self.lock:
                for raw in events:
                    event = raw.get("event")
                    if event in ("Commander", "LoadGame"):
                        active = commander_matches(raw, commander, fid)
                    elif raw.get("StarPos"):
                        address, region = raw.get("SystemAddress"), (find_region(*raw["StarPos"]) or (None,))[0]
                    elif event in ("Scan", "ScanOrganic"):
                        had = (active and raw.get("SystemAddress", address) == address and self._record_had(raw, region)) or had
                    elif active and self._record(raw):
                        added += 1
                self.files[name] = signature
        with self.lock:
            if added or had:
                self.revision += 1
        self.save(immediate=bool(added or had))
        return added

    # -- reading -------------------------------------------------------------
    def _species_rows(self, species_key):
        prefix = species_prefix(species_key)
        if not prefix:
            return []
        rows = list(self._by_entry.get(str(species_key), ()))
        for entry, entry_rows in self._by_entry.items():
            if entry.startswith(prefix + "_") and entry != species_key:
                rows.extend(entry_rows)
        return rows

    def species_flag(self, species_key, region):
        """For a species still to find: never logged (NEW), never in this
        region (REGION), or "" when the Codex already has it here."""
        if not species_prefix(species_key):
            return ""
        prefix = species_prefix(species_key)
        with self.lock:
            regions = {row[2] for row in self._species_rows(species_key)}
            regions.update(place for key, places in self.had.items() if key == species_key or key.startswith(prefix + "_") for place in places)
        return self._state(regions, region)

    @staticmethod
    def _state(regions, region):
        """What's still to log of something had in these ``regions``."""
        return NEW if not regions else REGION if region is not None and region not in regions else ""

    def entries(self):
        """Every row, as kept: ``[timestamp, entry, region, address, body id]``."""
        with self.lock:
            return [list(row) for row in self.rows]

    def sampled(self):
        """Life you've sampled in a region with no entry for it there (you had it before your journals begin), as rows with no
        time or place."""
        with self.lock:
            return [["", entry, place, None, None] for entry, places in self.had.items() if entry.startswith("$") for place in places
                    if not any(row[2] == place for row in self._by_entry.get(entry, ()))]

    def type_state(self, entry_id, region):
        """A body or geology type (EntryID) still to log: "new" never anywhere,
        "region" not in this region, "" logged. "" too with nothing to compare."""
        with self.lock:
            if not self.types:
                return ""
            return self._state({*self.types.get(str(entry_id), ()), *self.had.get(str(entry_id), ())}, region)

    def entries_on(self, address, body_id):
        """Codex entries the commander logged on one body, oldest first."""
        with self.lock:
            rows = [row for row in self.rows
                    if str(row[3]) == str(address) and str(row[4]) == str(body_id)]
        seen, entries = set(), []
        for row in sorted(rows, key=lambda row: row[0]):
            if row[1] not in seen:
                seen.add(row[1])
                entries.append(row[1])
        return entries

    def entry_flag(self, entry, region):
        """For a predicted colour variant: never logged (NEW), never in this
        region (REGION), or "" when the Codex already has it here."""
        entry = str(entry or "").strip()
        if not entry.startswith("$Codex_Ent_"):
            return ""
        with self.lock:
            return self._state({*(row[2] for row in self._by_entry.get(entry, ())), *self.had.get(entry, ())}, region)

    def variant_flag(self, variant_key, region, address=None, body_id=None):
        """For a variant being sampled. Logging it writes its Codex entry, so
        it stays flagged on the body where it was first logged (anywhere, or
        in this region) rather than losing the flag with the first sample."""
        variant_key = str(variant_key or "").strip()
        if not variant_key.startswith("$Codex_Ent_"):
            return ""
        with self.lock:
            rows, sampled = list(self._by_entry.get(variant_key, ())), self.had.get(variant_key, ())
            # Sampled in a region without an entry for it there: you had it already.
            before = {place for place in sampled if not any(row[2] == place for row in rows)}

        def here(row):
            return (address is not None and str(row[3]) == str(address)
                    and body_id is not None and str(row[4]) == str(body_id))

        if not before and (not rows or here(min(rows, key=lambda row: row[0]))):
            return NEW
        if region is None and not rows or region in before:
            return ""
        in_region = [row for row in rows if region is None or row[2] == region]
        if not in_region:
            return REGION
        if region is not None and here(min(in_region, key=lambda row: row[0])):
            return REGION
        return ""
