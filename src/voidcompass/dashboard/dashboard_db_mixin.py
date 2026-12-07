import json
import logging
import os
import shutil
import sqlite3
import threading
import time

from voidcompass.core.config import get_active_profile, get_profile_dir, get_profile_file
from voidcompass.core.discovery import own_mapping
from voidcompass.core.journal_files import journal_sort_key
from voidcompass.core.profile_backups import automatic_backup
from voidcompass.exploration.stellar_types import star_value

SCAN_HISTORY_FILE = "scan_history.json"
DB_FILE = "exploration_data.db"
SCAN_CACHE_FILE = "scan_cache.json"

_SCAN_HISTORY_EVENTS = (
    "Commander", "LoadGame", "Location", "FSDJump", "CarrierJump",
    "FSSDiscoveryScan", "FSSAllBodiesFound", "NavBeaconScan", "Scan",
    "ScanBaryCentre", "SAAScanComplete",
)


def _journal_commander_matches(raw, commander=None, fid=None):
    expected_name = str(commander or "").strip().casefold()
    expected_fid = str(fid or "").strip().casefold()
    actual_name = str(raw.get("Commander") or raw.get("Name") or "").strip().casefold()
    actual_fid = str(raw.get("FID") or "").strip().casefold()
    if expected_fid and actual_fid:
        return expected_fid == actual_fid
    if expected_name and actual_name:
        return expected_name == actual_name
    return not bool(expected_name or expected_fid)


def import_scan_journal_history(db_path, journal_path, commander=None, fid=None):
    """Incrementally restore authoritative scan totals from profile journals.

    A dedicated SQLite connection keeps this background repair tied to the
    profile that started it, even if the live UI changes commander mid-scan.
    File signatures make the history pass a one-time cost; later starts only
    revisit journals that have grown or changed.
    """
    result = {"files": 0, "systems": set(), "completed": 0}
    if not db_path or not journal_path or not os.path.isdir(journal_path):
        return result
    try:
        files = sorted((
            os.path.join(journal_path, name)
            for name in os.listdir(journal_path)
            if name.startswith("Journal.") and name.endswith(".log")
        ), key=journal_sort_key)
    except OSError:
        return result

    conn = sqlite3.connect(db_path, timeout=10.0)
    try:
        conn.execute("PRAGMA busy_timeout=10000")
        conn.execute(
            "CREATE TABLE IF NOT EXISTS systems ("
            "name TEXT PRIMARY KEY, total INTEGER, scanned_count INTEGER)"
        )
        conn.execute(
            "CREATE TABLE IF NOT EXISTS bodies ("
            "system_name TEXT, body_id INTEGER, PRIMARY KEY (system_name, body_id))"
        )
        conn.execute(
            "CREATE TABLE IF NOT EXISTS scan_hud_items ("
            "system_name TEXT, body_id INTEGER, data_json TEXT, ts INTEGER, "
            "PRIMARY KEY (system_name, body_id))"
        )
        conn.execute(
            "CREATE TABLE IF NOT EXISTS scan_journal_imports ("
            "journal_file TEXT PRIMARY KEY, signature TEXT NOT NULL, imported_at REAL NOT NULL)"
        )
        conn.execute(
            "CREATE TABLE IF NOT EXISTS scan_barycentres ("
            "system_name TEXT, body_id INTEGER, data_json TEXT, ts INTEGER, "
            "PRIMARY KEY (system_name, body_id))"
        )
        conn.execute(
            "CREATE TABLE IF NOT EXISTS scan_history_meta (key TEXT PRIMARY KEY, value TEXT)"
        )
        # 3 (5.8.7): your own maps from SAAScanComplete; the game's WasMapped had counted as yours.
        # 4 (5.8.8): stars valued by the journal's own codes; a sweep of the saved stars, no re-index.
        feature_version = 4
        old_version = conn.execute(
            "SELECT value FROM scan_history_meta WHERE key='feature_version'"
        ).fetchone()
        try:
            imported_feature_version = int(old_version[0] or 0) if old_version else 0
        except (TypeError, ValueError):
            imported_feature_version = 0
        sweep_mapped = imported_feature_version < 3
        sweep_stars = imported_feature_version < 4
        if imported_feature_version < 3:
            # One deliberate re-index adds historical ScanBaryCentre support;
            # event-derived body totals remain idempotent. The new version is
            # written with the results, so an interrupted pass runs again.
            conn.execute("DELETE FROM scan_journal_imports")
            conn.commit()
        imported = dict(conn.execute(
            "SELECT journal_file, signature FROM scan_journal_imports"
        ).fetchall())
        aggregate = {}
        signatures = {}
        wanted = tuple(f'"{event}"' for event in _SCAN_HISTORY_EVENTS)

        for path in files:
            try:
                signature = f"{os.path.getsize(path)}:{int(os.path.getmtime(path))}"
            except OSError:
                continue
            name = os.path.basename(path)
            if imported.get(name) == signature:
                continue
            active = not bool(commander or fid)
            context = None
            parsed = False
            try:
                with open(path, "r", encoding="utf-8", errors="ignore") as handle:
                    for line in handle:
                        if not any(marker in line for marker in wanted):
                            continue
                        try:
                            raw = json.loads(line)
                        except (ValueError, TypeError):
                            continue
                        event = raw.get("event")
                        if event in ("Commander", "LoadGame"):
                            active = _journal_commander_matches(raw, commander, fid)
                            context = None
                            continue
                        if not active:
                            continue
                        if event in ("Location", "FSDJump") or (
                                event == "CarrierJump" and raw.get("Docked")):
                            context = raw.get("StarSystem") or context
                            continue

                        system = raw.get("SystemName") or raw.get("StarSystem") or context
                        if not system:
                            continue
                        row = aggregate.setdefault(system, {
                            "total": 0, "scanned": 0, "bodies": set(), "complete": False,
                            "barycentres": {}, "materials": {}, "mapped": {},
                        })
                        if event == "FSSDiscoveryScan":
                            count = int(raw.get("BodyCount") or 0)
                            row["total"] = max(row["total"], count)
                            try:
                                complete = float(raw.get("Progress")) >= 1.0
                            except (TypeError, ValueError):
                                complete = False
                            if complete:
                                row["complete"] = True
                                row["scanned"] = max(row["scanned"], count)
                        elif event == "FSSAllBodiesFound":
                            count = int(raw.get("Count") or raw.get("BodyCount") or 0)
                            row["total"] = max(row["total"], count)
                            row["scanned"] = max(row["scanned"], count)
                            row["complete"] = True
                        elif event == "NavBeaconScan":
                            count = int(raw.get("NumBodies") or 0)
                            row["total"] = max(row["total"], count)
                            row["scanned"] = max(row["scanned"], count)
                            row["complete"] = True
                        elif event == "Scan" and (
                                "StarType" in raw or "PlanetClass" in raw):
                            body_id = raw.get("BodyID")
                            if body_id is not None:
                                try:
                                    body_id = int(body_id)
                                    row["bodies"].add(body_id)
                                    composition = []
                                    for material in raw.get("Materials") or []:
                                        if not isinstance(material, dict):
                                            continue
                                        symbol = str(material.get("Name") or "").strip().strip("$;")
                                        if symbol.casefold().endswith("_name"):
                                            symbol = symbol[:-5]
                                        label = material.get("Name_Localised") or symbol.replace("_", " ").title()
                                        try:
                                            percent = round(max(0.0, float(material.get("Percent") or 0)), 3)
                                        except (TypeError, ValueError):
                                            percent = 0.0
                                        if symbol or label:
                                            composition.append({
                                                "symbol": symbol.casefold(), "name": str(label),
                                                "percent": percent,
                                            })
                                    if composition:
                                        composition.sort(key=lambda item: (-item["percent"], item["name"]))
                                        row["materials"][body_id] = composition
                                except (TypeError, ValueError):
                                    pass
                        elif event == "SAAScanComplete" and raw.get("BodyID") is not None:
                            try:
                                body_id = int(raw.get("BodyID"))
                                probes = int(raw.get("ProbesUsed") or 0)
                                target = int(raw.get("EfficiencyTarget") or 0)
                            except (TypeError, ValueError):
                                continue
                            row["mapped"][body_id] = {
                                "dss_probes_used": probes, "dss_efficiency_target": target,
                                "dss_efficiency_met": bool(probes and target and probes <= target),
                            }
                        elif event == "ScanBaryCentre" and raw.get("BodyID") is not None:
                            try:
                                body_id = int(raw.get("BodyID"))
                            except (TypeError, ValueError):
                                continue
                            row["barycentres"][body_id] = {
                                "body_id": body_id,
                                "system_address": raw.get("SystemAddress"),
                                "semi_major_axis": raw.get("SemiMajorAxis"),
                                "orbital_period": raw.get("OrbitalPeriod"),
                                "eccentricity": raw.get("Eccentricity"),
                                "orbital_inclination": raw.get("OrbitalInclination"),
                                "periapsis": raw.get("Periapsis"),
                                "ascending_node": raw.get("AscendingNode"),
                                "mean_anomaly": raw.get("MeanAnomaly"),
                                "scan_timestamp": raw.get("timestamp"),
                                "_ts": int(time.time()),
                            }
                        parsed = True
            except OSError:
                continue
            if parsed or os.path.exists(path):
                signatures[name] = signature

        # Nothing new to read: only the stars' sweep, which needs no journal, still runs (once).
        if not signatures and (sweep_mapped or not sweep_stars):
            return result

        now = time.time()
        conn.execute("BEGIN")
        try:
            for system, evidence in aggregate.items():
                old = conn.execute(
                    "SELECT total, scanned_count FROM systems WHERE name=?", (system,),
                ).fetchone() or (0, 0)
                body_count = len(evidence["bodies"])
                total = max(int(old[0] or 0), int(evidence["total"] or 0), body_count)
                scanned = max(int(old[1] or 0), int(evidence["scanned"] or 0), body_count)
                if evidence["complete"] and total > 0:
                    scanned = max(scanned, total)
                total = max(total, scanned)
                for body_id in evidence["bodies"]:
                    conn.execute(
                        "INSERT OR IGNORE INTO bodies (system_name, body_id) VALUES (?, ?)",
                        (system, body_id),
                    )
                if (total, scanned) != (int(old[0] or 0), int(old[1] or 0)):
                    conn.execute(
                        "INSERT OR REPLACE INTO systems (name, total, scanned_count) VALUES (?, ?, ?)",
                        (system, total, scanned),
                    )
                    result["systems"].add(system)
                    if evidence["complete"]:
                        result["completed"] += 1
                for body_id, barycentre in evidence.get("barycentres", {}).items():
                    conn.execute(
                        "INSERT OR REPLACE INTO scan_barycentres "
                        "(system_name, body_id, data_json, ts) VALUES (?, ?, ?, ?)",
                        (system, body_id, json.dumps(barycentre), barycentre["_ts"]),
                    )
                for body_id, materials in evidence.get("materials", {}).items():
                    cached = conn.execute(
                        "SELECT data_json, ts FROM scan_hud_items "
                        "WHERE system_name=? AND body_id=?", (system, body_id),
                    ).fetchone()
                    if not cached:
                        continue
                    try:
                        payload = json.loads(cached[0])
                    except (TypeError, ValueError):
                        continue
                    if isinstance(payload, dict) and payload.get("materials") != materials:
                        payload["materials"] = materials
                        conn.execute(
                            "UPDATE scan_hud_items SET data_json=? "
                            "WHERE system_name=? AND body_id=?",
                            (json.dumps(payload), system, body_id),
                        )
                for body_id, record in evidence.get("mapped", {}).items():
                    cached = conn.execute(
                        "SELECT data_json FROM scan_hud_items "
                        "WHERE system_name=? AND body_id=?", (system, body_id),
                    ).fetchone()
                    try:
                        payload = json.loads(cached[0]) if cached else None
                    except (TypeError, ValueError):
                        payload = None
                    if not isinstance(payload, dict):
                        continue
                    if payload.get("dss_complete") is True and all(
                            payload.get(key) == value for key, value in record.items()):
                        continue
                    payload.update(record, dss_complete=True)
                    conn.execute(
                        "UPDATE scan_hud_items SET data_json=? WHERE system_name=? AND body_id=?",
                        (json.dumps(payload), system, body_id),
                    )
                    result["systems"].add(system)
                if evidence.get("barycentres") or evidence.get("materials"):
                    result["systems"].add(system)
            if sweep_mapped:
                # Once: a world someone else had mapped before your scan stays yours only with your own map.
                for system, body_id, data_json in conn.execute(
                        "SELECT system_name, body_id, data_json FROM scan_hud_items "
                        "WHERE data_json LIKE '%\"dss_complete\": true%' "
                        "AND data_json LIKE '%\"was_mapped\": true%'").fetchall():
                    try:
                        payload = json.loads(data_json)
                    except (TypeError, ValueError):
                        continue
                    if isinstance(payload, dict) and payload.get("dss_complete") and not own_mapping(payload):
                        payload["dss_complete"] = False
                        conn.execute(
                            "UPDATE scan_hud_items SET data_json=? WHERE system_name=? AND body_id=?",
                            (json.dumps(payload), system, body_id),
                        )
                        result["systems"].add(system)
                        result["unmapped"] = result.get("unmapped", 0) + 1
            if sweep_stars:
                # Once: white dwarfs, neutron stars and black holes had been saved at an ordinary star's value.
                for system, body_id, data_json in conn.execute(
                        "SELECT system_name, body_id, data_json FROM scan_hud_items "
                        "WHERE data_json LIKE '%\"star_type\": \"%'").fetchall():
                    try:
                        payload = json.loads(data_json)
                    except (TypeError, ValueError):
                        continue
                    if not isinstance(payload, dict) or not payload.get("star_type"):
                        continue
                    mass = payload.get("mass")
                    value = star_value(payload["star_type"], 1.0 if mass is None else mass)
                    if all(payload.get(key) == value for key in ("reward", "dss_reward", "dss_reward_plain")):
                        continue
                    payload.update(reward=value, dss_reward=value, dss_reward_plain=value, value_table={"base": value})
                    conn.execute(
                        "UPDATE scan_hud_items SET data_json=? WHERE system_name=? AND body_id=?",
                        (json.dumps(payload), system, body_id),
                    )
                    result["systems"].add(system)
                    result["stars"] = result.get("stars", 0) + 1
            for name, signature in signatures.items():
                conn.execute(
                    "INSERT OR REPLACE INTO scan_journal_imports "
                    "(journal_file, signature, imported_at) VALUES (?, ?, ?)",
                    (name, signature, now),
                )
            if imported_feature_version < feature_version:
                conn.execute(
                    "INSERT OR REPLACE INTO scan_history_meta (key, value) VALUES ('feature_version', ?)",
                    (str(feature_version),),
                )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        result["files"] = len(signatures)
        return result
    finally:
        conn.close()


def scan_single_system_journal_evidence(journal_path, system_name, commander=None, fid=None):
    """Read only the journal facts needed to repair one system record."""
    result = {
        "system": str(system_name or "").strip(), "files": 0, "events": 0,
        "total": 0, "scanned": 0, "complete": False, "bodies": set(),
        "latest_timestamp": "",
    }
    if not result["system"] or not journal_path or not os.path.isdir(journal_path):
        return result
    try:
        files = sorted((
            os.path.join(journal_path, name) for name in os.listdir(journal_path)
            if name.startswith("Journal.") and name.endswith(".log")
        ), key=journal_sort_key)
    except OSError:
        return result
    wanted_system = result["system"].casefold()
    markers = tuple(f'"{event}"' for event in _SCAN_HISTORY_EVENTS)
    for path in files:
        active = not bool(commander or fid)
        context = None
        matched_file = False
        try:
            with open(path, "r", encoding="utf-8", errors="ignore") as handle:
                for line in handle:
                    if not any(marker in line for marker in markers):
                        continue
                    try:
                        raw = json.loads(line)
                    except (ValueError, TypeError):
                        continue
                    event = raw.get("event")
                    if event in ("Commander", "LoadGame"):
                        active = _journal_commander_matches(raw, commander, fid)
                        context = None
                        continue
                    if not active:
                        continue
                    if event in ("Location", "FSDJump") or (event == "CarrierJump" and raw.get("Docked")):
                        context = raw.get("StarSystem") or context
                        continue
                    system = raw.get("SystemName") or raw.get("StarSystem") or context
                    if str(system or "").casefold() != wanted_system:
                        continue
                    matched_file = True
                    result["events"] += 1
                    result["latest_timestamp"] = max(
                        result["latest_timestamp"], str(raw.get("timestamp") or ""),
                    )
                    if event == "FSSDiscoveryScan":
                        count = int(raw.get("BodyCount") or 0)
                        result["total"] = max(result["total"], count)
                        try:
                            complete = float(raw.get("Progress")) >= 1.0
                        except (TypeError, ValueError):
                            complete = False
                        if complete:
                            result["complete"] = True
                            result["scanned"] = max(result["scanned"], count)
                    elif event == "FSSAllBodiesFound":
                        count = int(raw.get("Count") or raw.get("BodyCount") or 0)
                        result["total"] = max(result["total"], count)
                        result["scanned"] = max(result["scanned"], count)
                        result["complete"] = True
                    elif event == "NavBeaconScan":
                        count = int(raw.get("NumBodies") or 0)
                        result["total"] = max(result["total"], count)
                        result["scanned"] = max(result["scanned"], count)
                        result["complete"] = True
                    elif event == "Scan" and ("StarType" in raw or "PlanetClass" in raw):
                        try:
                            result["bodies"].add(int(raw.get("BodyID")))
                        except (TypeError, ValueError):
                            pass
        except OSError:
            continue
        if matched_file:
            result["files"] += 1
    body_count = len(result["bodies"])
    result["scanned"] = max(result["scanned"], body_count)
    result["total"] = max(result["total"], result["scanned"])
    if result["complete"] and result["total"]:
        result["scanned"] = result["total"]
    return result


class DashboardDBMixin:
    def _profile_file(self, filename):
        return get_profile_file(get_active_profile(self.config), filename)

    def _copy_legacy_profile_file(self, filename):
        src = os.path.abspath(filename)
        dst = self._profile_file(filename)
        if os.path.exists(dst) or not os.path.exists(src):
            return dst
        if len(self.config.get("commander_profiles", {})) > 1:
            return dst
        try:
            shutil.copy2(src, dst)
        except Exception:
            pass
        return dst

    def import_scan_journal_history(self, journal_path, commander=None, fid=None,
                                    db_path=None):
        return import_scan_journal_history(
            db_path or getattr(self, "db_path", None),
            journal_path, commander, fid,
        )

    def survey_evidence_snapshot(self, system=None):
        system = str(system or getattr(self, "current_sys", "") or "Unknown")
        db = {"total": 0, "scanned": 0, "body ids": 0, "cached body details": 0,
              "cached barycentres": 0,
              "latest cached detail": "-", "journal imports indexed": 0}
        with self.db_lock:
            try:
                row = self.conn.execute(
                    "SELECT total, scanned_count FROM systems WHERE name=?", (system,),
                ).fetchone() or (0, 0)
                db["total"], db["scanned"] = int(row[0] or 0), int(row[1] or 0)
                db["body ids"] = int(self.conn.execute(
                    "SELECT COUNT(*) FROM bodies WHERE system_name=?", (system,),
                ).fetchone()[0] or 0)
                detail = self.conn.execute(
                    "SELECT COUNT(*), MAX(ts) FROM scan_hud_items WHERE system_name=?", (system,),
                ).fetchone() or (0, None)
                db["cached body details"] = int(detail[0] or 0)
                db["latest cached detail"] = (
                    time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(float(detail[1])))
                    if detail[1] else "-"
                )
                db["cached barycentres"] = int(self.conn.execute(
                    "SELECT COUNT(*) FROM scan_barycentres WHERE system_name=?", (system,),
                ).fetchone()[0] or 0)
                db["journal imports indexed"] = int(self.conn.execute(
                    "SELECT COUNT(*) FROM scan_journal_imports"
                ).fetchone()[0] or 0)
            except sqlite3.Error as exc:
                db["database error"] = str(exc)
        tracker = getattr(self, "deep_survey", None)
        deep = tracker.snapshot() if tracker else {}
        route_rows = [
            row for row in (deep.get("route_points") or [])
            if str(row.get("system") or "").casefold() == system.casefold()
        ]
        edsm = {}
        try:
            cache_path = self._profile_file("exploration_edsm_cache.json")
            with open(cache_path, "r", encoding="utf-8") as handle:
                edsm = (json.load(handle) or {}).get(system) or {}
        except (OSError, ValueError, TypeError):
            pass
        return {
            "system": system,
            "live_ui": {
                "scanned": int(getattr(self, "scanned", 0) or 0),
                "total": int(getattr(self, "total", 0) or 0),
                "body details": len(getattr(self, "scan_items", []) or []),
                "navigation progress": getattr(self, "navigation_scan_progress", None),
                "navigation source": getattr(self, "navigation_scan_progress_source", "-") or "-",
            },
            "profile_database": db,
            "deep_survey": {
                "route observations": len(route_rows),
                "latest event": str(route_rows[-1].get("timestamp") or "-") if route_rows else "-",
            },
            "edsm_cache": {
                "record present": bool(edsm),
                "body count": edsm.get("bodyCount") or edsm.get("bodies") or "-",
                "estimated value": edsm.get("estimatedValue") or "-",
                "estimated mapped value": edsm.get("estimatedValueMapped") or "-",
            },
            "traffic": dict(getattr(self, "system_traffic", {}) or {}),
        }

    def repair_system_from_journals(self, system):
        """Repair one system from authoritative local journals without EDSM activity."""
        system = str(system or "").strip()
        evidence = scan_single_system_journal_evidence(
            self.config.get("journal_path") or getattr(getattr(self, "watcher", None), "journal_path", ""),
            system, getattr(self, "cmdr_name", None), getattr(self, "cmdr_fid", None),
        )
        if not evidence.get("events"):
            return evidence
        with self.db_lock:
            try:
                old = self.conn.execute(
                    "SELECT total, scanned_count FROM systems WHERE name=?", (system,),
                ).fetchone() or (0, 0)
                for body_id in evidence.get("bodies") or ():
                    self.conn.execute(
                        "INSERT OR IGNORE INTO bodies (system_name, body_id) VALUES (?, ?)",
                        (system, body_id),
                    )
                total = max(int(old[0] or 0), int(evidence.get("total") or 0))
                scanned = max(int(old[1] or 0), int(evidence.get("scanned") or 0))
                total = max(total, scanned)
                self.conn.execute(
                    "INSERT OR REPLACE INTO systems (name, total, scanned_count) VALUES (?, ?, ?)",
                    (system, total, scanned),
                )
                self.conn.commit()
                evidence["total"], evidence["scanned"] = total, scanned
            except sqlite3.Error:
                self.conn.rollback()
                raise
        repaired = {"systems": {system}, "files": evidence.get("files", 0)}
        post = getattr(self, "_ui_post", None)
        if callable(post):
            post(self._apply_scan_history_repair, repaired, get_active_profile(self.config),
                 key=f"system-evidence-repair:{system.casefold()}")
        return evidence

    def init_db(self):
        """Initialize SQLite database and migrate JSON if needed."""
        db_path = self._copy_legacy_profile_file(DB_FILE)
        self.db_path = db_path
        self.conn = sqlite3.connect(db_path, check_same_thread=False)
        self._db_last_commit_ts = time.time()
        self._db_commit_interval_s = max(0.05, float(self.config.get("db_commit_interval_ms", 250)) / 1000.0)
        with self.db_lock:
            self.conn.execute("PRAGMA journal_mode=WAL")
            # NORMAL+WAL significantly reduces fsync spikes while preserving good durability.
            self.conn.execute("PRAGMA synchronous = NORMAL")
            self.conn.execute("CREATE TABLE IF NOT EXISTS systems (name TEXT PRIMARY KEY, total INTEGER, scanned_count INTEGER)")
            self.conn.execute("CREATE TABLE IF NOT EXISTS bodies (system_name TEXT, body_id INTEGER, PRIMARY KEY (system_name, body_id))")
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS scan_journal_imports ("
                "journal_file TEXT PRIMARY KEY, signature TEXT NOT NULL, imported_at REAL NOT NULL)"
            )
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS scan_hud_items (system_name TEXT, body_id INTEGER, data_json TEXT, ts INTEGER, PRIMARY KEY (system_name, body_id))"
            )
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS scan_barycentres (system_name TEXT, body_id INTEGER, data_json TEXT, ts INTEGER, PRIMARY KEY (system_name, body_id))"
            )
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS edsm_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, queued_ts REAL NOT NULL, event_json TEXT NOT NULL)"
            )
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS edsm_backfill (journal_file TEXT PRIMARY KEY, backfilled_ts REAL NOT NULL)"
            )
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS colonisation_projects "
                "(market_id INTEGER PRIMARY KEY, system_name TEXT, body_name TEXT, "
                " progress REAL, complete INTEGER, failed INTEGER, "
                " resources_json TEXT, last_updated INTEGER)"
            )
            self.conn.execute(
                "CREATE TABLE IF NOT EXISTS visited_systems ("
                " system_name TEXT PRIMARY KEY,"
                " system_address INTEGER,"
                " last_visited_at REAL NOT NULL"
                ")"
            )
            self.conn.commit()

        if os.path.exists(self._profile_file(SCAN_HISTORY_FILE)) or os.path.exists(SCAN_HISTORY_FILE):
            self.migrate_json_history()
        self._start_db_commit_worker()

    def _start_db_commit_worker(self):
        """Commit routine journal writes away from Tk's event thread."""
        conn = self.conn
        db_lock = self.db_lock
        event = threading.Event()
        stopping = threading.Event()
        reasons_lock = threading.Lock()
        reasons = set()
        state = {
            "conn": conn,
            "event": event,
            "stopping": stopping,
            "reasons_lock": reasons_lock,
            "reasons": reasons,
            "close": False,
        }

        def _worker():
            while True:
                event.wait()
                if not stopping.is_set():
                    stopping.wait(self._db_commit_interval_s)
                event.clear()
                with reasons_lock:
                    reason = "+".join(sorted(reasons)) or "background"
                    reasons.clear()
                try:
                    with db_lock:
                        self._commit_connection(conn, reason=reason, background=True)
                except Exception as exc:
                    logging.warning("Background exploration DB commit failed: %s", exc)
                if stopping.is_set():
                    if state.get("close"):
                        try:
                            with db_lock:
                                conn.execute("PRAGMA wal_checkpoint(PASSIVE)")
                                conn.close()
                        except Exception as exc:
                            logging.warning("Exploration DB background close failed: %s", exc)
                    return

        thread = threading.Thread(
            target=_worker, name="exploration-db-commit", daemon=True,
        )
        state["thread"] = thread
        self._db_commit_worker_state = state
        thread.start()

    def _request_db_commit(self, reason=""):
        state = getattr(self, "_db_commit_worker_state", None)
        if not state or state.get("stopping").is_set():
            # Lightweight test doubles and early startup use the synchronous
            # path; the live app installs the worker during init_db().
            self._db_commit(reason=reason)
            return
        with state["reasons_lock"]:
            state["reasons"].add(reason or "general")
        state["event"].set()

    def _stop_db_commit_worker(self, *, close=False, timeout=0.35):
        state = getattr(self, "_db_commit_worker_state", None)
        if not state:
            return True
        state["close"] = bool(close)
        state["stopping"].set()
        state["event"].set()
        state["thread"].join(timeout=max(0.0, float(timeout)))
        finished = not state["thread"].is_alive()
        if finished and getattr(self, "_db_commit_worker_state", None) is state:
            self._db_commit_worker_state = None
        return finished

    def _commit_connection(self, conn, reason="", background=False):
        t0 = time.perf_counter()
        conn.commit()
        self._db_last_commit_ts = time.time()
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        if hasattr(self, "_trace_record_ms"):
            try:
                self._trace_record_ms(f"db_commit:{reason or 'general'}", elapsed_ms)
            except Exception:
                pass
        if elapsed_ms >= 25.0:
            message = f"PERF SPIKE [db_commit:{reason or 'general'}] {elapsed_ms:.1f} ms"
            if background:
                logging.warning(message)
            else:
                self.log(message)

    def _db_commit(self, reason=""):
        self._commit_connection(self.conn, reason=reason)

    def _db_maybe_commit(self, reason=""):
        if self.batch_mode:
            return
        self._request_db_commit(reason=reason)

    def import_scan_cache_json(self):
        scan_cache_file = self._copy_legacy_profile_file(SCAN_CACHE_FILE)
        if not os.path.exists(scan_cache_file):
            return
        try:
            with open(scan_cache_file, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            return

        if not isinstance(data, dict):
            return

        now = int(time.time())
        with self.db_lock:
            try:
                bodies_per_system = {}
                for system_name, items in data.items():
                    if not isinstance(items, list):
                        continue
                    for idx, item in enumerate(items):
                        if not isinstance(item, dict):
                            continue
                        body_id = item.get("body_id")
                        if body_id is None:
                            continue
                        ts = item.get("_ts")
                        if not isinstance(ts, int):
                            ts = now - idx
                            item["_ts"] = ts
                        payload = json.dumps(item)
                        self.conn.execute(
                            "INSERT OR REPLACE INTO scan_hud_items (system_name, body_id, data_json, ts) VALUES (?, ?, ?, ?)",
                            (system_name, int(body_id), payload, int(ts)),
                        )
                        bodies_per_system.setdefault(system_name, set()).add(int(body_id))
                # Populate bodies and systems tables so scan_stat loads correctly
                # on the next startup without requiring a full cache rebuild.
                cur = self.conn.cursor()
                for system_name, body_ids in bodies_per_system.items():
                    for bid in body_ids:
                        self.conn.execute(
                            "INSERT OR IGNORE INTO bodies (system_name, body_id) VALUES (?, ?)",
                            (system_name, bid),
                        )
                    scanned_count = len(body_ids)
                    cur.execute("SELECT total, scanned_count FROM systems WHERE name=?", (system_name,))
                    row = cur.fetchone()
                    if row:
                        new_total = max(int(row[0] or 0), scanned_count)
                        new_sc = max(int(row[1] or 0), scanned_count)
                    else:
                        new_total = scanned_count
                        new_sc = scanned_count
                    self.conn.execute(
                        "INSERT OR REPLACE INTO systems (name, total, scanned_count) VALUES (?, ?, ?)",
                        (system_name, new_total, new_sc),
                    )
                self.conn.commit()
            except sqlite3.Error:
                self.conn.rollback()
                return

        try:
            os.rename(scan_cache_file, scan_cache_file + ".bak")
        except Exception:
            pass

    def load_scan_items_from_db(self, system_name):
        items = []
        with self.db_lock:
            try:
                cur = self.conn.cursor()
                cur.execute(
                    "SELECT data_json FROM scan_hud_items WHERE system_name=? ORDER BY ts DESC",
                    (system_name,),
                )
                rows = cur.fetchall()
                for (data_json,) in rows:
                    try:
                        item = json.loads(data_json)
                        if isinstance(item, dict):
                            repair = getattr(self, "_repair_scan_item_gravity", None)
                            if repair:
                                repair(item)
                            items.append(item)
                    except Exception:
                        pass
            except sqlite3.Error:
                return []
        return items

    def save_scan_item_to_db(self, system_name, item):
        try:
            body_id = item.get("body_id")
            ts = item.get("_ts")
            if body_id is None or ts is None:
                return
            payload = json.dumps(item)
            try:
                body_id = int(body_id)
            except Exception:
                return
            with self.db_lock:
                self.conn.execute(
                    "INSERT OR REPLACE INTO scan_hud_items (system_name, body_id, data_json, ts) VALUES (?, ?, ?, ?)",
                    (system_name, body_id, payload, int(ts)),
                )
                self._db_maybe_commit(reason="scan_item")
                if hasattr(self, "_refresh_value_ledger_window"):
                    self._refresh_value_ledger_window()
                if hasattr(self, "_refresh_exploration_window"):
                    self._refresh_exploration_window()
        except Exception as e:
            try:
                self.log(f"Scan item save skipped: {e}")
            except Exception:
                pass
            return

    def load_barycentres_from_db(self, system_name):
        """Load retained ScanBaryCentre orbital elements for one system."""
        rows = []
        if not system_name:
            return rows
        with self.db_lock:
            try:
                cur = self.conn.cursor()
                cur.execute(
                    "SELECT data_json FROM scan_barycentres "
                    "WHERE system_name=? ORDER BY body_id",
                    (system_name,),
                )
                for (payload,) in cur.fetchall():
                    try:
                        row = json.loads(payload)
                        if isinstance(row, dict):
                            rows.append(row)
                    except (TypeError, ValueError):
                        continue
            except sqlite3.Error:
                return []
        return rows

    def save_barycentre_to_db(self, system_name, row):
        """Persist one journal-backed barycentre without blocking on commit."""
        if not system_name or not isinstance(row, dict):
            return
        try:
            body_id = int(row.get("body_id"))
            ts = int(row.get("_ts") or time.time())
            payload = json.dumps(row)
        except (TypeError, ValueError):
            return
        with self.db_lock:
            try:
                self.conn.execute(
                    "INSERT OR REPLACE INTO scan_barycentres "
                    "(system_name, body_id, data_json, ts) VALUES (?, ?, ?, ?)",
                    (system_name, body_id, payload, ts),
                )
                self._db_maybe_commit(reason="scan_barycentre")
            except sqlite3.Error:
                return

    def migrate_json_history(self):
        self.log("📦 MIGRATING HISTORY TO DATABASE...")
        try:
            scan_history_file = self._copy_legacy_profile_file(SCAN_HISTORY_FILE)
            with open(scan_history_file, "r") as f:
                data = json.load(f)

            with self.db_lock:
                try:
                    for sys_name, info in data.items():
                        total = info.get("total", 0)
                        bodies = info.get("bodies", [])
                        scanned_count = info.get("scanned_count", len(bodies))

                        self.conn.execute(
                            "INSERT OR REPLACE INTO systems (name, total, scanned_count) VALUES (?, ?, ?)",
                            (sys_name, total, scanned_count),
                        )
                        for bid in bodies:
                            self.conn.execute("INSERT OR IGNORE INTO bodies (system_name, body_id) VALUES (?, ?)", (sys_name, bid))
                    self.conn.commit()
                except sqlite3.Error:
                    self.conn.rollback()
                    raise

            os.rename(scan_history_file, scan_history_file + ".bak")
            self.log("✅ MIGRATION COMPLETE.")
        except Exception as e:
            self.log(f"❌ MIGRATION FAILED: {e}")

    def scan_all_logs_threaded(self, upload_history_to_edsm=None):
        lock = getattr(self, "_cache_rebuild_lock", None)
        if lock is None:
            lock = threading.Lock()
            self._cache_rebuild_lock = lock
        with lock:
            if getattr(self, "_cache_rebuild_running", False):
                already_running = True
            else:
                already_running = False
                self._cache_rebuild_running = True
        if already_running:
            self._cache_rebuild_feed("Cache rebuild is already in progress.")
            self._publish_cache_rebuild_state()
            return False

        # Snapshot the profile preference on the UI thread so this rebuild is
        # not affected by a later profile switch or checkbox change.
        if upload_history_to_edsm is None:
            upload_history_to_edsm = bool(
                self.config.get("edsm_backfill_on_cache_rebuild", True)
            )
        self._set_cache_rebuild_state(
            running=True,
            status="working",
            phase="Preparing",
            detail="Preparing the active profile before scanning journal history.",
            percent=0,
            processed=0,
            total=0,
            systems=0,
            started_at=time.time(),
            finished_at=0.0,
        )
        threading.Thread(
            target=self.scan_all_logs,
            kwargs={"upload_history_to_edsm": upload_history_to_edsm},
            name="CacheRebuild",
            daemon=True,
        ).start()
        return True

    def _cache_rebuild_feed(self, message, severity="INFO"):
        publish = getattr(self, "add_event_feed_entry", None)
        if callable(publish):
            publish("CACHE", message, severity=severity)

    def _publish_cache_rebuild_state(self):
        publish = getattr(self, "_schedule_html_dashboard_publish", None)
        post = getattr(self, "_ui_post", None)
        if callable(publish) and callable(post):
            post(
                lambda: publish(immediate=True),
                key="cache-rebuild-state",
            )

    def _set_cache_rebuild_state(self, **changes):
        """Replace the cross-thread rebuild snapshot used by the HTML UI."""
        profile = get_active_profile(self.config)
        current = getattr(self, "_cache_rebuild_state", None)
        if not isinstance(current, dict) or current.get("profile") != profile:
            current = {
                "profile": profile,
                "running": False,
                "status": "ready",
                "phase": "Ready",
                "detail": "No cache rebuild has run for this profile this session.",
                "percent": 0,
                "processed": 0,
                "total": 0,
                "systems": 0,
                "started_at": 0.0,
                "finished_at": 0.0,
            }
        next_state = {**current, **changes, "profile": profile}
        self._cache_rebuild_state = next_state
        self._publish_cache_rebuild_state()
        return next_state

    def _post_cache_rebuild_progress(self, running, percent=None, **details):
        changes = {"running": bool(running), **details}
        if percent is not None:
            changes["percent"] = max(0, min(100, int(percent)))
        return self._set_cache_rebuild_state(**changes)

    def scan_all_logs(self, upload_history_to_edsm=None):
        if upload_history_to_edsm is None:
            upload_history_to_edsm = bool(
                self.config.get("edsm_backfill_on_cache_rebuild", True)
            )
        self._cache_rebuild_running = True
        started_at = time.monotonic()
        state = getattr(self, "_cache_rebuild_state", None)
        if not isinstance(state, dict) or not state.get("running"):
            self._set_cache_rebuild_state(
                running=True, status="working", phase="Preparing",
                detail="Preparing the active profile before scanning journal history.",
                percent=0, processed=0, total=0, systems=0,
                started_at=time.time(), finished_at=0.0,
            )
        edsm_enabled = bool(self.config.get("edsm_upload_enabled"))
        edsm_requested = edsm_enabled and bool(upload_history_to_edsm)
        edsm_mode = "EDSM history enabled" if edsm_requested else "local cache only"
        self._cache_rebuild_feed(f"Cache rebuild started · {edsm_mode}.")
        journal_path = str(getattr(self.watcher, "journal_path", "") or "")
        if not journal_path or not os.path.isdir(journal_path):
            detail = "The configured journal folder is unavailable; cache rebuild did not run."
            self._cache_rebuild_feed(detail, severity="FAIL")
            self._set_cache_rebuild_state(
                status="failed", phase="Journal folder unavailable", detail=detail,
                percent=0,
            )
            self._cache_rebuild_running = False
            self._set_cache_rebuild_state(running=False, finished_at=time.time())
            return
        if bool(self.config.get("automatic_profile_backups_enabled", True)):
            try:
                profile_key = get_active_profile(self.config)
                backup = automatic_backup(
                    profile_key, get_profile_dir(profile_key), reason="before_cache_rebuild", keep=5,
                )
                if backup:
                    self._cache_rebuild_feed("Profile safety snapshot ready; scanning journals.")
            except Exception as exc:
                self._cache_rebuild_feed(
                    f"Profile safety snapshot skipped: {exc}", severity="WARN",
                )
        else:
            self._cache_rebuild_feed(
                "Automatic profile safety snapshot disabled; scanning journals.",
            )

        self._set_cache_rebuild_state(
            status="working", phase="Scanning journals",
            detail="Reading journal history for the active commander.",
            percent=0, processed=0, total=0,
        )

        last_progress_milestone = -10

        def report_progress(processed, total):
            nonlocal last_progress_milestone
            try:
                processed = max(0, int(processed))
                total = max(0, int(total))
                percent = max(0, min(88, int((processed / total) * 88))) if total else 0
            except (TypeError, ValueError, ZeroDivisionError):
                return
            self._post_cache_rebuild_progress(
                True, percent,
                status="working", phase="Scanning journals",
                detail=(
                    f"Read {min(processed, total):,} of {total:,} journal files."
                    if total else "No journal files were found in the configured folder."
                ),
                processed=processed, total=total,
            )
            scan_percent = int((processed / total) * 100) if total else 0
            milestone = (scan_percent // 10) * 10
            if milestone >= 10 and milestone > last_progress_milestone:
                last_progress_milestone = milestone
                self._cache_rebuild_feed(
                    f"Cache rebuild progress · {milestone}% "
                    f"({min(processed, total)}/{total} journal files)."
                )

        try:
            try:
                new_history = self.watcher.scan_history(report_progress)
            except Exception as exc:
                logging.exception("History cache rebuild failed while scanning journals")
                detail = f"Cache rebuild failed while scanning journals: {exc}"
                self._cache_rebuild_feed(detail, severity="FAIL")
                self._set_cache_rebuild_state(
                    status="failed", phase="Journal scan failed", detail=detail,
                )
                return

            if not new_history:
                detail = "No matching commander journal history was found; the existing cache was left unchanged."
                self._cache_rebuild_feed(detail, severity="WARN")
                self._set_cache_rebuild_state(
                    status="warning", phase="No matching history", detail=detail,
                    percent=100,
                )
                return

            self._post_cache_rebuild_progress(
                True, 90,
                status="working", phase="Updating cache",
                detail=f"Writing survey history for {len(new_history):,} systems.",
                systems=len(new_history),
            )
            self._cache_rebuild_feed(
                f"Journal scan complete · {len(new_history):,} systems found; updating cache."
            )
            with self.db_lock:
                try:
                    for sys_name, data in new_history.items():
                        bodies = set(data.get("bodies", []))
                        cursor = self.conn.cursor()
                        cursor.execute("SELECT total, scanned_count FROM systems WHERE name=?", (sys_name,))
                        row = cursor.fetchone()
                        existing_total = row[0] if row else 0
                        existing_scanned = row[1] if row else 0
                        cursor.execute("SELECT COUNT(*) FROM bodies WHERE system_name=?", (sys_name,))
                        existing_body_count = cursor.fetchone()[0] or 0

                        scanned_count = max(
                            int(data.get("scanned_count", 0) or 0),
                            len(bodies),
                            int(existing_scanned or 0),
                            int(existing_body_count or 0),
                        )
                        total = max(
                            int(data.get("total", 0) or 0),
                            scanned_count,
                            int(existing_total or 0),
                        )
                        if total <= 0 and scanned_count <= 0 and not bodies:
                            continue

                        for body_id in bodies:
                            self.conn.execute("INSERT OR IGNORE INTO bodies (system_name, body_id) VALUES (?, ?)", (sys_name, body_id))
                        self.conn.execute(
                            "INSERT OR REPLACE INTO systems (name, total, scanned_count) VALUES (?, ?, ?)",
                            (sys_name, total, scanned_count),
                        )
                    self.conn.commit()
                except sqlite3.Error as exc:
                    self.conn.rollback()
                    detail = f"Cache rebuild database update failed: {exc}"
                    self._cache_rebuild_feed(detail, severity="FAIL")
                    self._set_cache_rebuild_state(
                        status="failed", phase="Database update failed", detail=detail,
                    )
                    return

            self.load_system_from_db(self.current_sys)
            self._ui_post(
                lambda: self._schedule_html_dashboard_publish(),
                key="cache-rebuild-scan-progress",
            )
            self.update_hud()

            if edsm_requested:
                self._post_cache_rebuild_progress(
                    True, 96,
                    status="working", phase="Queuing EDSM history",
                    detail="The local cache is ready; requesting the optional EDSM backfill.",
                )
                self.edsm.run_backfill(self.config.get("journal_path", ""))

            elapsed = max(0.0, time.monotonic() - started_at)
            if edsm_requested:
                completion = "EDSM history backfill requested"
            elif edsm_enabled:
                completion = "EDSM history skipped"
            else:
                completion = "EDSM upload disabled"
            self._cache_rebuild_feed(
                f"Cache rebuild complete · {len(new_history):,} systems · "
                f"{elapsed:.1f}s · {completion}."
            )
            self._set_cache_rebuild_state(
                status="ready", phase="Complete",
                detail=(
                    f"Rebuilt {len(new_history):,} systems in {elapsed:.1f}s · {completion}."
                ),
                percent=100, systems=len(new_history),
                elapsed_seconds=round(elapsed, 1),
            )
        except Exception as exc:
            logging.exception("Cache rebuild failed")
            detail = f"Cache rebuild failed: {exc}"
            self._cache_rebuild_feed(detail, severity="FAIL")
            self._set_cache_rebuild_state(
                status="failed", phase="Rebuild failed", detail=detail,
            )
        finally:
            lock = getattr(self, "_cache_rebuild_lock", None)
            if lock is not None:
                with lock:
                    self._cache_rebuild_running = False
            else:
                self._cache_rebuild_running = False
            self._post_cache_rebuild_progress(
                False, finished_at=time.time(),
            )

    def load_system_from_db(self, sys_name, preserve_total_confirmation=False):
        with self.db_lock:
            try:
                cursor = self.conn.cursor()
                cursor.execute("SELECT total, scanned_count FROM systems WHERE name=?", (sys_name,))
                row = cursor.fetchone()
                if row:
                    self.total = row[0] or 0
                    if not preserve_total_confirmation:
                        self.scan_total_confirmed = self.total > 0
                    # scanned_count may have been set by FSSAllBodiesFound or history
                    # builder without individual body IDs being written; use it as a floor.
                    db_scanned_count = row[1] or 0
                    cursor.execute("SELECT body_id FROM bodies WHERE system_name=?", (sys_name,))
                    self.scanned_bodies = set(r[0] for r in cursor.fetchall())
                    bodies_count = len(self.scanned_bodies)
                    # Clamp stored count to total so we never present scanned > total here.
                    self.scanned = max(bodies_count, min(db_scanned_count, self.total or db_scanned_count))
                    if self.scanned > self.total:
                        self.total = self.scanned
                        self.conn.execute(
                            "INSERT OR REPLACE INTO systems (name, total, scanned_count) VALUES (?, ?, ?)",
                            (sys_name, self.total, self.scanned),
                        )
                        self._db_maybe_commit(reason="system_reconcile")
                    elif preserve_total_confirmation and self.total > self.scanned:
                        # An N/M cache row (N < M) necessarily contains a
                        # separately observed system total, so it is safe to
                        # improve an older unconfirmed shutdown snapshot.
                        self.scan_total_confirmed = True
                else:
                    self.scan_total_confirmed = False
                    cursor.execute("SELECT body_id FROM bodies WHERE system_name=?", (sys_name,))
                    self.scanned_bodies = set(r[0] for r in cursor.fetchall())
                    self.scanned = len(self.scanned_bodies)
                    self.total = self.scanned
                    if self.scanned:
                        self.conn.execute(
                            "INSERT OR REPLACE INTO systems (name, total, scanned_count) VALUES (?, ?, ?)",
                            (sys_name, self.total, self.scanned),
                        )
                        self._db_maybe_commit(reason="system_reconcile")
            except sqlite3.Error as e:
                self.log(f"❌ DB READ ERROR: {e}")
                self.total = 0
                self.scanned = 0
                self.scanned_bodies = set()
        # Every caller now receives matching Navigation HUD progress as well
        # as the raw counts. This covers startup snapshots, profile switches,
        # history repairs and manual database rebuilds from one source.
        if hasattr(self, "_seed_navigation_scan_progress"):
            self._seed_navigation_scan_progress()

    def db_update_system(self, sys_name, total, scanned):
        with self.db_lock:
            try:
                cursor = self.conn.cursor()
                cursor.execute("SELECT total, scanned_count FROM systems WHERE name=?", (sys_name,))
                row = cursor.fetchone()
                if row:
                    total = max(int(total or 0), int(row[0] or 0))
                    # Survey knowledge is cumulative. A return visit may emit
                    # Location before any Scan events, but that must never erase
                    # a previous FSSAllBodiesFound/NavBeacon completion.
                    scanned = max(int(scanned or 0), int(row[1] or 0))
                else:
                    total = int(total or 0)
                    scanned = int(scanned or 0)
                total = max(total, scanned)
                self.conn.execute(
                    "INSERT OR REPLACE INTO systems (name, total, scanned_count) VALUES (?, ?, ?)",
                    (sys_name, total, scanned),
                )
                self._db_maybe_commit(reason="system")
                if hasattr(self, "_refresh_exploration_window"):
                    self._refresh_exploration_window()
            except sqlite3.Error as e:
                self.log(f"❌ DB ERROR (System): {e}")

    def db_add_body(self, sys_name, body_id):
        with self.db_lock:
            try:
                self.conn.execute("INSERT OR IGNORE INTO bodies (system_name, body_id) VALUES (?, ?)", (sys_name, body_id))
                self._db_maybe_commit(reason="body")
            except sqlite3.Error as e:
                self.log(f"❌ DB ERROR (Body): {e}")

    # ── Colonization ──────────────────────────────────────────────────────────

    def db_record_visit(self, system_name: str, system_address, ts: float = None):
        """Record that the commander visited system_name. Called on every jump."""
        if not system_name or system_name in ("---", "Unknown"):
            return
        now = ts or time.time()
        with self.db_lock:
            try:
                self.conn.execute(
                    "INSERT INTO visited_systems (system_name, system_address, last_visited_at) "
                    "VALUES (?, ?, ?) "
                    "ON CONFLICT(system_name) DO UPDATE SET "
                    "last_visited_at=excluded.last_visited_at, "
                    "system_address=excluded.system_address",
                    (system_name, system_address, now),
                )
                self._db_maybe_commit(reason="visit")
                if hasattr(self, "_refresh_exploration_window"):
                    self._refresh_exploration_window()
            except sqlite3.Error as e:
                self.log(f"❌ DB ERROR (visit): {e}")

