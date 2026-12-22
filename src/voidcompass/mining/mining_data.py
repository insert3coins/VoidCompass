import math
import os
import sqlite3
from datetime import datetime, timezone
from urllib.parse import quote

import requests


MINING_DB_FILE = "mining_data.db"
SPANSH_BODIES_SEARCH_URL = "https://spansh.co.uk/api/bodies/search"
SPANSH_STATIONS_SEARCH_URL = "https://spansh.co.uk/api/stations/search"

MINING_MATERIALS = {
    "Alexandrite", "Bauxite", "Benitoite", "Bertrandite", "Bromellite",
    "Cobalt", "Coltan", "Gallite", "Gold", "Grandidierite", "Indite",
    "Lepidolite", "Lithium Hydroxide", "Low Temperature Diamonds",
    "Methanol Monohydrate Crystals", "Monazite", "Musgravite", "Osmium",
    "Painite", "Palladium", "Platinum", "Praseodymium", "Rhodplumsite",
    "Rutile", "Samarium", "Serendibite", "Silver", "Tritium", "Uraninite",
    "Void Opals",
}

SPANSH_COMMODITY_MAP = {
    "Void Opals": "Void Opal",
    "Low Temperature Diamonds": "Low Temperature Diamond",
    "Painite": "Painite",
    "Platinum": "Platinum",
    "Bromellite": "Bromellite",
    "Alexandrite": "Alexandrite",
    "Benitoite": "Benitoite",
    "Grandidierite": "Grandidierite",
    "Monazite": "Monazite",
    "Musgravite": "Musgravite",
    "Rhodplumsite": "Rhodplumsite",
    "Serendibite": "Serendibite",
    "Tritium": "Tritium",
    "Osmium": "Osmium",
    "Palladium": "Palladium",
}

MATERIAL_CANONICAL = {
    "void opal": "Void Opals",
    "void opals": "Void Opals",
    "low temperature diamond": "Low Temperature Diamonds",
    "low temperature diamonds": "Low Temperature Diamonds",
    "low temp diamonds": "Low Temperature Diamonds",
    "painite": "Painite",
    "platinum": "Platinum",
    "bromellite": "Bromellite",
    "alexandrite": "Alexandrite",
    "benitoite": "Benitoite",
    "grandidierite": "Grandidierite",
    "monazite": "Monazite",
    "musgravite": "Musgravite",
    "osmium": "Osmium",
    "palladium": "Palladium",
    "rhodplumsite": "Rhodplumsite",
    "serendibite": "Serendibite",
    "tritium": "Tritium",
}

RING_TYPE_CANONICAL = {
    "metallic": "Metallic",
    "metalic": "Metallic",
    "metal rich": "Metal Rich",
    "metalrich": "Metal Rich",
    "rocky": "Rocky",
    "icy": "Icy",
}


def normalize_material_name(value):
    text = str(value or "").strip().strip(";").lstrip("$")
    if not text:
        return ""
    text = text.replace("_", " ")
    text = text.replace("SAA SignalType", "")
    text = " ".join(text.split())
    return MATERIAL_CANONICAL.get(text.lower(), text.title())


def normalize_ring_type(value):
    text = str(value or "").strip()
    if not text:
        return None
    text = text.replace("eRingClass_", "")
    text = text.replace("Ring", "")
    text = text.replace("_", " ")
    text = " ".join(text.split())
    return RING_TYPE_CANONICAL.get(text.lower(), text.title())


class _ClosingConnection(sqlite3.Connection):
    """Commit or roll back a context block, then release its file handle."""

    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return super().__exit__(exc_type, exc_value, traceback)
        finally:
            self.close()


class MiningDataStore:
    def __init__(self, db_path=None):
        self.db_path = db_path or os.path.abspath(MINING_DB_FILE)
        self._init_db()

    def _connect(self):
        conn = sqlite3.connect(self.db_path, factory=_ClosingConnection)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS hotspots (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    system_name TEXT NOT NULL,
                    body_name TEXT NOT NULL,
                    material_name TEXT NOT NULL,
                    hotspot_count INTEGER DEFAULT 0,
                    ring_type TEXT,
                    ls_distance REAL,
                    x_coord REAL,
                    y_coord REAL,
                    z_coord REAL,
                    overlap_tag TEXT,
                    res_tag TEXT,
                    data_source TEXT,
                    scan_date TEXT,
                    updated_at TEXT NOT NULL,
                    UNIQUE(system_name, body_name, material_name)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mining_bookmarks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    system_name TEXT NOT NULL,
                    body_name TEXT NOT NULL,
                    material_name TEXT,
                    notes TEXT,
                    created_at TEXT NOT NULL,
                    UNIQUE(system_name, body_name, material_name)
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS mining_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    started_at TEXT NOT NULL,
                    ended_at TEXT,
                    system_name TEXT,
                    body_name TEXT,
                    prospected_count INTEGER DEFAULT 0,
                    core_count INTEGER DEFAULT 0,
                    mined_tons INTEGER DEFAULT 0,
                    cargo_json TEXT,
                    material_json TEXT,
                    report_path TEXT
                )
                """
            )
            conn.execute("CREATE INDEX IF NOT EXISTS idx_hotspots_material ON hotspots(material_name)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_hotspots_system ON hotspots(system_name)")
            # hotspots_in matches names case-blind: without this it read the whole table.
            conn.execute("CREATE INDEX IF NOT EXISTS idx_hotspots_system_nocase ON hotspots(system_name COLLATE NOCASE)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_hotspots_ring ON hotspots(ring_type)")
            self._normalize_existing_hotspots(conn)
            conn.commit()

    def _normalize_existing_hotspots(self, conn):
        # Few names on many rows: with every name as we write it, there's nothing to look through (34,000 rows took 0.2 s).
        if all((material, ring) == (normalize_material_name(material), normalize_ring_type(ring))
               for material, ring in conn.execute("SELECT DISTINCT material_name, ring_type FROM hotspots")):
            return
        rows = conn.execute("SELECT id, system_name, body_name, material_name, ring_type, hotspot_count FROM hotspots").fetchall()
        for row in rows:
            material_name = normalize_material_name(row["material_name"])
            ring_type = normalize_ring_type(row["ring_type"])
            if material_name != row["material_name"] or ring_type != row["ring_type"]:
                try:
                    conn.execute(
                        "UPDATE hotspots SET material_name=?, ring_type=? WHERE id=?",
                        (material_name, ring_type, row["id"]),
                    )
                except sqlite3.IntegrityError:
                    existing = conn.execute(
                        """
                        SELECT id, hotspot_count FROM hotspots
                        WHERE system_name=? AND body_name=? AND material_name=? AND id<>?
                        """,
                        (row["system_name"], row["body_name"], material_name, row["id"]),
                    ).fetchone()
                    if existing:
                        conn.execute(
                            "UPDATE hotspots SET hotspot_count=max(hotspot_count, ?) WHERE id=?",
                            (int(row["hotspot_count"] or 0), existing["id"]),
                        )
                        conn.execute("DELETE FROM hotspots WHERE id=?", (row["id"],))

    @staticmethod
    def distance_ly(a, b):
        if not a or not b:
            return None
        try:
            return math.sqrt(sum((float(x) - float(y)) ** 2 for x, y in zip(a, b)))
        except Exception:
            return None

    def upsert_hotspot(self, hotspot):
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        material_name = normalize_material_name(hotspot.get("material_name") or hotspot.get("material"))
        ring_type = normalize_ring_type(hotspot.get("ring_type"))
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO hotspots (
                    system_name, body_name, material_name, hotspot_count, ring_type,
                    ls_distance, x_coord, y_coord, z_coord, overlap_tag, res_tag,
                    data_source, scan_date, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(system_name, body_name, material_name) DO UPDATE SET
                    hotspot_count=excluded.hotspot_count,
                    ring_type=COALESCE(excluded.ring_type, hotspots.ring_type),
                    ls_distance=COALESCE(excluded.ls_distance, hotspots.ls_distance),
                    x_coord=COALESCE(excluded.x_coord, hotspots.x_coord),
                    y_coord=COALESCE(excluded.y_coord, hotspots.y_coord),
                    z_coord=COALESCE(excluded.z_coord, hotspots.z_coord),
                    overlap_tag=COALESCE(excluded.overlap_tag, hotspots.overlap_tag),
                    res_tag=COALESCE(excluded.res_tag, hotspots.res_tag),
                    data_source=COALESCE(excluded.data_source, hotspots.data_source),
                    scan_date=COALESCE(excluded.scan_date, hotspots.scan_date),
                    updated_at=excluded.updated_at
                """,
                (
                    hotspot.get("system_name") or hotspot.get("system") or "",
                    hotspot.get("body_name") or hotspot.get("body") or "",
                    material_name,
                    int(hotspot.get("hotspot_count") or hotspot.get("count") or 0),
                    ring_type,
                    hotspot.get("ls_distance") or hotspot.get("distance"),
                    hotspot.get("x_coord"),
                    hotspot.get("y_coord"),
                    hotspot.get("z_coord"),
                    hotspot.get("overlap_tag"),
                    hotspot.get("res_tag"),
                    hotspot.get("data_source"),
                    hotspot.get("scan_date"),
                    now,
                ),
            )
            conn.commit()

    def hotspots_in(self, system_name):
        """Every hotspot logged in one system: ring name, material and count."""
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT body_name, material_name, hotspot_count, ring_type FROM hotspots"
                " WHERE system_name = ? COLLATE NOCASE ORDER BY hotspot_count DESC",
                (str(system_name or ""),),
            ).fetchall()
        return [dict(row) for row in rows]

    def search_hotspots(self, material=None, ring_type=None, reference_coords=None, max_distance=None, limit=250):
        clauses = []
        params = []
        if material and material != "All":
            material = normalize_material_name(material)
            clauses.append("lower(material_name) = lower(?)")
            params.append(material)
        if ring_type and ring_type != "All":
            ring_type = normalize_ring_type(ring_type)
            clauses.append("lower(ring_type) = lower(?)")
            params.append(ring_type)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        limit = max(1, min(int(limit or 250), 1000))
        rows = []
        with self._connect() as conn:
            for row in conn.execute(
                f"""
                SELECT * FROM hotspots
                {where}
                ORDER BY hotspot_count DESC, system_name COLLATE NOCASE, body_name COLLATE NOCASE
                LIMIT ?
                """,
                (*params, limit * 3 if reference_coords and max_distance else limit),
            ):
                item = dict(row)
                coords = self._coords_from_row(item)
                item["distance_ly"] = self.distance_ly(reference_coords, coords)
                if reference_coords and max_distance is not None:
                    if item["distance_ly"] is None or item["distance_ly"] > float(max_distance):
                        continue
                rows.append(item)
                if len(rows) >= limit:
                    break
        rows.sort(key=lambda r: (r["distance_ly"] is None, r["distance_ly"] or 0, -int(r.get("hotspot_count") or 0)))
        return rows

    @staticmethod
    def _coords_from_row(row):
        if row.get("x_coord") is None or row.get("y_coord") is None or row.get("z_coord") is None:
            return None
        return (row.get("x_coord"), row.get("y_coord"), row.get("z_coord"))

    def add_bookmark(self, system_name, body_name, material_name=None, notes=None):
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO mining_bookmarks
                (system_name, body_name, material_name, notes, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    system_name,
                    body_name,
                    material_name,
                    notes,
                    datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                ),
            )
            conn.commit()

    def list_bookmarks(self):
        with self._connect() as conn:
            return [
                dict(row)
                for row in conn.execute(
                    """
                    SELECT * FROM mining_bookmarks
                    ORDER BY created_at DESC
                    """
                )
            ]

    def remove_bookmark(self, bookmark_id):
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM mining_bookmarks WHERE id=?", (int(bookmark_id),),
            )
            conn.commit()
            return cur.rowcount > 0

    def create_session(self, started_at, system_name=None, body_name=None):
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO mining_sessions (started_at, system_name, body_name)
                VALUES (?, ?, ?)
                """,
                (started_at, system_name, body_name),
            )
            conn.commit()
            return cur.lastrowid

    def finish_session(self, session_id, summary):
        self.update_session(session_id, summary, ended_at=summary.get("ended_at"))

    def update_session(self, session_id, summary, ended_at=None):
        if not session_id:
            return
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE mining_sessions
                SET ended_at = ?, system_name = ?, body_name = ?, prospected_count = ?,
                    core_count = ?, mined_tons = ?, cargo_json = ?, material_json = ?,
                    report_path = ?
                WHERE id = ?
                """,
                (
                    ended_at,
                    summary.get("system_name"),
                    summary.get("body_name"),
                    int(summary.get("prospected_count") or 0),
                    int(summary.get("core_count") or 0),
                    int(summary.get("mined_tons") or 0),
                    summary.get("cargo_json"),
                    summary.get("material_json"),
                    summary.get("report_path"),
                    session_id,
                ),
            )
            conn.commit()

    def list_sessions(self, limit=100):
        with self._connect() as conn:
            return [
                dict(row)
                for row in conn.execute(
                    """
                    SELECT * FROM mining_sessions
                    ORDER BY started_at DESC
                    LIMIT ?
                    """,
                    (int(limit or 100),),
                )
            ]

    def import_elitemining_user_db(self, source_db_path):
        if not source_db_path or not os.path.exists(source_db_path):
            raise FileNotFoundError(source_db_path)
        imported = 0
        source = sqlite3.connect(f"file:{source_db_path}?mode=ro", uri=True)
        source.row_factory = sqlite3.Row
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        try:
            source_table = self._find_source_hotspot_table(source)
            if not source_table:
                raise sqlite3.Error("No hotspot table found in imported database")
            cursor = source.execute(self._build_hotspot_import_query(source, source_table))
            rows = [dict(row) for row in cursor]
            with self._connect() as conn:
                conn.executemany(
                    """
                    INSERT INTO hotspots (
                        system_name, body_name, material_name, hotspot_count, ring_type,
                        ls_distance, x_coord, y_coord, z_coord, overlap_tag, res_tag,
                        data_source, scan_date, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(system_name, body_name, material_name) DO UPDATE SET
                        hotspot_count=excluded.hotspot_count,
                        ring_type=COALESCE(excluded.ring_type, hotspots.ring_type),
                        ls_distance=COALESCE(excluded.ls_distance, hotspots.ls_distance),
                        x_coord=COALESCE(excluded.x_coord, hotspots.x_coord),
                        y_coord=COALESCE(excluded.y_coord, hotspots.y_coord),
                        z_coord=COALESCE(excluded.z_coord, hotspots.z_coord),
                        overlap_tag=COALESCE(excluded.overlap_tag, hotspots.overlap_tag),
                        res_tag=COALESCE(excluded.res_tag, hotspots.res_tag),
                        data_source=COALESCE(excluded.data_source, hotspots.data_source),
                        scan_date=COALESCE(excluded.scan_date, hotspots.scan_date),
                        updated_at=excluded.updated_at
                    """,
                    [
                        (
                            row.get("system_name") or "",
                            row.get("body_name") or "",
                            normalize_material_name(row.get("material_name")),
                            int(row.get("hotspot_count") or 0),
                            normalize_ring_type(row.get("ring_type")),
                            row.get("ls_distance"),
                            row.get("x_coord"),
                            row.get("y_coord"),
                            row.get("z_coord"),
                            row.get("overlap_tag"),
                            row.get("res_tag"),
                            row.get("data_source") or "EliteMining Import",
                            row.get("scan_date"),
                            now,
                        )
                        for row in rows
                    ],
                )
                conn.commit()
            imported = len(rows)
        finally:
            source.close()
        return imported

    @staticmethod
    def _find_source_hotspot_table(conn):
        tables = {
            row[0]
            for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")
        }
        for name in ("hotspot_data", "hotspots"):
            if name in tables:
                return name
        return None

    @staticmethod
    def _build_hotspot_import_query(conn, table_name):
        columns = {
            row[1]
            for row in conn.execute(f"PRAGMA table_info({table_name})")
        }

        def expr(alias, *candidates):
            for candidate in candidates:
                if candidate in columns:
                    return f'"{candidate}" AS "{alias}"'
            return f'NULL AS "{alias}"'

        select_parts = [
            expr("system_name", "system_name", "system"),
            expr("body_name", "body_name", "body", "ring_name"),
            expr("material_name", "material_name", "material", "hotspot"),
            expr("hotspot_count", "hotspot_count", "count", "signals"),
            expr("scan_date", "scan_date", "updated_at", "timestamp"),
            expr("x_coord", "x_coord", "x"),
            expr("y_coord", "y_coord", "y"),
            expr("z_coord", "z_coord", "z"),
            expr("ring_type", "ring_type", "type"),
            expr("ls_distance", "ls_distance", "distance", "distance_to_arrival"),
            expr("overlap_tag", "overlap_tag", "overlap"),
            expr("res_tag", "res_tag", "res"),
            expr("data_source", "data_source", "source"),
        ]
        return f'SELECT {", ".join(select_parts)} FROM "{table_name}"'


def search_spansh_rings(system_name, material=None, ring_type=None, max_results=100,
                        max_distance=300):
    """Return known ring hotspots near ``system_name`` from Spansh.

    Spansh expects the reference system at the top level and numeric ranges as
    ``min``/``max`` objects.  Keeping those details here gives both the Mining
    tools and Carrier Command one reliable, shared search implementation.
    """
    filters = {}
    wanted_material = str(material or "").strip()
    if wanted_material and wanted_material != "All":
        spansh_material = SPANSH_COMMODITY_MAP.get(wanted_material, wanted_material)
        filters["ring_signals"] = [{"name": spansh_material, "value": [1, 50]}]
    else:
        filters["rings"] = {"value": [True]}
    if max_distance is not None:
        try:
            distance_limit = max(0.0, float(max_distance))
        except (TypeError, ValueError):
            distance_limit = 300.0
        filters["distance"] = {"min": 0, "max": distance_limit}

    payload = {
        "filters": filters,
        "sort": [{"distance": {"direction": "asc"}}],
        "size": max(1, min(int(max_results or 100), 250)),
        "page": 0,
    }
    if system_name:
        payload["reference_system"] = str(system_name).strip()
    response = requests.post(SPANSH_BODIES_SEARCH_URL, json=payload, timeout=18)
    response.raise_for_status()
    data = response.json()

    rows = []
    for item in data.get("results", []):
        system = item.get("system_name") or item.get("systemName") or ""
        distance_ly = item.get("distance")
        body_name = item.get("name") or item.get("body_name") or ""
        reserve = item.get("reserve_level") or item.get("reserve") or ""
        for ring in item.get("rings", []) or []:
            rtype = ring.get("type") or ring.get("ring_type") or ""
            if ring_type and ring_type != "All" and rtype.casefold() != str(ring_type).casefold():
                continue
            ring_name = ring.get("name") or body_name
            hotspots = ring.get("hotspots") or ring.get("signals") or []
            if isinstance(hotspots, dict):
                hotspots = hotspots.get("signals") or hotspots.get("values") or []
            if hotspots:
                for hotspot in hotspots:
                    if not isinstance(hotspot, dict):
                        continue
                    hmat = hotspot.get("name") or hotspot.get("type") or hotspot.get("material") or ""
                    if wanted_material and wanted_material != "All" and hmat.casefold() not in {
                            wanted_material.casefold(), spansh_material.casefold()}:
                        continue
                    rows.append(
                        {
                            "system_name": system,
                            "body_name": ring_name,
                            "material_name": hmat or material or "",
                            "hotspot_count": int(hotspot.get("count") or 1),
                            "ring_type": rtype,
                            "ls_distance": item.get("distance_to_arrival") or item.get("distanceToArrival"),
                            "distance_ly": distance_ly,
                            "reserve_level": reserve,
                            "body_id64": item.get("id64"),
                            "system_id64": item.get("system_id64"),
                            "updated_at": item.get("updated_at"),
                            "data_source": "Spansh",
                        }
                    )
            elif not material or material == "All":
                rows.append(
                    {
                        "system_name": system,
                        "body_name": ring_name,
                        "material_name": "",
                        "hotspot_count": 0,
                        "ring_type": rtype,
                        "ls_distance": item.get("distance_to_arrival") or item.get("distanceToArrival"),
                        "distance_ly": distance_ly,
                        "reserve_level": reserve,
                        "body_id64": item.get("id64"),
                        "system_id64": item.get("system_id64"),
                        "updated_at": item.get("updated_at"),
                        "data_source": "Spansh",
                    }
                )
    if max_distance is not None:
        rows = [
            row for row in rows
            if row.get("distance_ly") is None or float(row["distance_ly"]) <= distance_limit
        ]
    return sorted(
        rows,
        key=lambda row: (
            float(row.get("distance_ly")) if row.get("distance_ly") is not None else float("inf"),
            -int(row.get("hotspot_count") or 0),
            str(row.get("system_name") or "").casefold(),
        ),
    )


def search_spansh_buyers(commodity, reference_system=None, max_distance=500,
                         max_results=100, exclude_carriers=True, quantity=1,
                         large_pad=False, max_ls=None, min_demand=0):
    """Find stations buying a mined commodity through Spansh's commodity API.

    The station search filter previously returned an effectively unfiltered
    catalogue.  The purpose-built ``commodity/sell`` route applies the demand
    quantity server-side and orders candidates around the reference system.
    """
    spansh_name = SPANSH_COMMODITY_MAP.get(commodity, commodity)
    reference = str(reference_system or "Sol").strip() or "Sol"
    amount = max(1, int(quantity or 1))
    url = (
        "https://spansh.co.uk/api/commodity/sell/"
        f"{quote(reference, safe='')}/{quote(str(spansh_name), safe='')}/{amount}"
    )
    response = requests.get(url, timeout=45)
    response.raise_for_status()
    rows = []
    for station in response.json().get("results", []):
        distance = station.get("distance")
        if max_distance and distance is not None and float(distance) > float(max_distance):
            continue
        arrival = station.get("distance_to_arrival") or 0
        if max_ls is not None and arrival is not None and float(arrival) > float(max_ls):
            continue
        station_type = station.get("type") or ""
        if exclude_carriers and ("carrier" in station_type.lower() or station_type == "Drake-Class Carrier"):
            continue
        if large_pad and not station.get("has_large_pad"):
            continue
        market = station.get("market") or []
        entry = next(
            (item for item in market if str(item.get("commodity", "")).lower() == spansh_name.lower()),
            None,
        )
        if not entry:
            continue
        price = entry.get("sell_price") or 0
        demand = int(entry.get("demand") or 0)
        if not price or demand < max(amount, int(min_demand or 0)):
            continue
        rows.append(
            {
                "system_name": station.get("system_name") or "",
                "station_name": station.get("name") or "",
                "station_type": station_type,
                "distance_ly": distance,
                "ls_distance": arrival,
                "price": int(price or 0),
                "demand": demand,
                "updated_at": station.get("market_updated_at") or "",
                "market_id": station.get("market_id"),
                "large_pad": bool(station.get("has_large_pad")),
                "planetary": bool(station.get("is_planetary")),
            }
        )
    rows.sort(key=lambda r: (-r["price"], r["distance_ly"] is None, r["distance_ly"] or 0))
    return rows[: int(max_results or 100)]


# The Rhino mining sheet's grounds as Spansh names them (5.5.12): a planet
# type, and for rocky worlds the volcanism that makes the difference.
GROUND_SPANSH = {
    "metal-rich": ("Metal-rich body", None),
    "high-metal-content": ("High metal content world", None),
    "rocky-ice": ("Rocky Ice world", None),
    "icy": ("Icy body", None),
    "rock 80%+ [metallic magma]": ("Rocky body", ("Metallic Magma", "Major Metallic Magma", "Minor Metallic Magma")),
    "rock 80%+ [rocky magma]": ("Rocky body", ("Rocky Magma", "Major Rocky Magma", "Minor Rocky Magma")),
    "rock 80%+ [silicate vapour geysers]": ("Rocky body", ("Silicate Vapour Geysers", "Major Silicate Vapour Geysers",
                                                           "Minor Silicate Vapour Geysers")),
    "rock 80%+ [silicate magma]": ("Rocky body", ("Silicate Magma", "Major Silicate Magma", "Minor Silicate Magma")),
    "rock 80%+ [none]": ("Rocky body", ("No volcanism",)),
}


def search_spansh_grounds(system_name, ground, max_distance=200, max_gravity=None, max_ls=None, max_results=50):
    """Landable planets of one Rhino ground near ``system_name``, nearest first."""
    if ground not in GROUND_SPANSH:
        raise ValueError(f"Unknown ground {ground!r}")
    subtype, volcanism = GROUND_SPANSH[ground]
    filters = {"subtype": {"value": [subtype]}, "is_landable": {"value": True},
               "distance": {"min": 0, "max": max(1.0, min(5000.0, float(max_distance or 200)))}}
    if volcanism:
        filters["volcanism_type"] = {"value": list(volcanism)}
    if max_gravity:
        filters["gravity"] = {"min": 0, "max": float(max_gravity)}
    if max_ls:
        filters["distance_to_arrival"] = {"min": 0, "max": float(max_ls)}
    payload = {"filters": filters, "sort": [{"distance": {"direction": "asc"}}],
               "size": max(1, min(int(max_results or 50), 100)), "page": 0,
               "reference_system": str(system_name or "Sol").strip() or "Sol"}
    response = requests.post(SPANSH_BODIES_SEARCH_URL, json=payload, timeout=25)
    response.raise_for_status()
    rows = []
    for item in response.json().get("results") or ():
        rows.append({
            "system_name": item.get("system_name") or "",
            "body_name": item.get("name") or "",
            "subtype": item.get("subtype") or subtype,
            "volcanism": item.get("volcanism_type") or "",
            "gravity": item.get("gravity"),
            "distance_ly": item.get("distance"),
            "ls_distance": item.get("distance_to_arrival"),
            "body_id64": item.get("id64"),
        })
    return rows
