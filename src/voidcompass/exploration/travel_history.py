"""Every jump the commander has made, from the journals, for the Galactic Atlas.

Deep Survey keeps rich facts about the most recent 5,000 jumps and lets the
rest go; the atlas's "where you have been" needs the whole journey, and only
where and when. This keeps one compact row per arrival (FSDJump, CarrierJump,
or a Location that finds the ship somewhere new), imported once from every
journal file and extended live.

A row is ``[timestamp, system, x, y, z, star class, jump ly]``; the star class
comes from the StartJump that announced the jump.
"""

from __future__ import annotations

import json
import math
import os
import threading

from voidcompass.core.journal_files import journal_sort_key
from voidcompass.core.persistence_queue import persistence_queue

SCHEMA = 1
MAX_ROWS = 250_000
ARRIVALS = frozenset({"FSDJump", "CarrierJump", "Location"})
MARKERS = tuple(
    marker
    for event in ("FSDJump", "CarrierJump", "Location", "StartJump", "Commander", "LoadGame")
    for marker in (f'"event":"{event}"', f'"event": "{event}"')
)
# A carrier's longest jump, and a little over for the rounding.
CARRIER_REACH_LY = 600.0


def travelled(row, before=None):
    """How far an arrival took you (6.0.1), counted the same wherever a total is.

    A ship's jump ("") and a carrier's ("C") count as the journal gave them,
    and a login ("L") counts nothing. Rows from before 5.8 carry no kind, and
    some of their figures are wrong (a carrier's 500 ly kept as 35,397, worked
    out from the wrong row): those count the jump when it's no further than
    the move from the row before, the move when that's within a carrier's
    reach, and nothing when it's further (a rebuy, or a relog far away).
    """
    kind = row[7] if len(row) > 7 else None
    try:
        jump = max(0.0, float(row[6] or 0.0)) if len(row) > 6 else 0.0
    except (TypeError, ValueError):
        jump = 0.0
    if kind == "L":
        return 0.0
    if kind == "":
        return jump
    try:
        move = math.dist([float(v) for v in row[2:5]], [float(v) for v in before[2:5]]) if before else jump
    except (TypeError, ValueError):
        move = jump
    if kind == "C" and jump <= CARRIER_REACH_LY:
        return jump
    if move <= CARRIER_REACH_LY:
        return min(jump, move) if kind is None else move
    return jump if kind is None and jump <= 300.0 else 0.0


def distance_of(rows):
    """The light years a run of rows took you, each against the row before it."""
    total, before = 0.0, None
    for row in rows:
        total += travelled(row, before)
        before = row
    return total


def _position(value):
    if not isinstance(value, (list, tuple)) or len(value) < 3:
        return None
    try:
        position = tuple(float(value[index]) for index in range(3))
    except (TypeError, ValueError):
        return None
    return position if all(math.isfinite(axis) for axis in position) else None


def commander_matches(raw, commander=None, fid=None):
    """Whether a Commander/LoadGame event is the wanted commander (FID first)."""
    if raw.get("event") == "Commander":
        name, event_fid = raw.get("Name"), raw.get("FID")
    else:
        name, event_fid = raw.get("Commander"), raw.get("FID")
    if fid and event_fid:
        return str(fid).casefold() == str(event_fid).casefold()
    if commander and name:
        return str(commander).casefold() == str(name).casefold()
    return not bool(commander or fid)


class TravelHistory:
    def __init__(self, path):
        self.path = path
        self.lock = threading.RLock()
        self.rows = []
        self.files = {}
        self.revision = 0
        self._keys = set()
        self._pending_star = ("", "")
        # When the latest game session began (its LoadGame), for the Galaxy
        # Minimap's trail of this session's jumps (5.5.3.7).
        self.session_start = ""
        # The Watcher's memory of places and records (5.5.3.2), built on
        # first use and kept up to date as jumps arrive.
        self._visits = None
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
        rows = [row for row in data.get("rows") or [] if isinstance(row, list) and len(row) >= 7]
        with self.lock:
            self.rows = rows[-MAX_ROWS:]
            self.files = {str(key): str(value) for key, value in (data.get("files") or {}).items()}
            self.session_start = str(data.get("session") or "")
            self._keys = {(str(row[0]), str(row[1]).casefold()) for row in self.rows}
            self._visits = None
            self.revision += 1

    def _payload(self):
        with self.lock:
            return {"schema": SCHEMA, "rows": list(self.rows), "files": dict(self.files),
                    "session": self.session_start}

    def save(self, immediate=False):
        if self.path:
            persistence_queue().submit_json(self.path, source=self._payload, indent=None,
                                            delay_s=0.25 if immediate else 3.0, immediate=immediate)

    def flush(self, wait=False):
        self.save(immediate=True)
        if wait and self.path:
            persistence_queue().flush(self.path, timeout=1.0)

    # -- recording -------------------------------------------------------------
    def _note_session(self, raw):
        """A LoadGame: the game session it starts, if it's the latest."""
        stamp = str(raw.get("timestamp") or "")
        if stamp and stamp > self.session_start:
            self.session_start = stamp
            return True
        return False

    def _record(self, raw):
        """Add one arrival; True when it was new."""
        event = raw.get("event")
        if event == "StartJump":
            self._pending_star = (str(raw.get("StarSystem") or "").casefold(), str(raw.get("StarClass") or ""))
            return False
        if event not in ARRIVALS:
            return False
        position = _position(raw.get("StarPos"))
        system = str(raw.get("StarSystem") or "").strip()
        timestamp = str(raw.get("timestamp") or "")
        if position is None or not system or not timestamp:
            return False
        key = (timestamp, system.casefold())
        if key in self._keys:
            return False
        previous = self.rows[-1] if self.rows else None
        if event == "Location" and previous and str(previous[1]).casefold() == system.casefold():
            return False  # Logged in where the last jump left the ship.
        # Where it goes: at the end, or for an older journal read after newer ones, where it falls in time. It's
        # measured from the row it follows there, not from the newest.
        index = len(self.rows)
        while index and str(self.rows[index - 1][0]) > timestamp:
            index -= 1
        previous = self.rows[index - 1] if index else None
        jump = raw.get("JumpDist")
        if jump is None and previous is not None:
            jump = math.dist(position, previous[2:5]) if event != "Location" else 0.0
        star = self._pending_star[1] if self._pending_star[0] == system.casefold() else ""
        self._pending_star = ("", "")
        row = [timestamp, system, round(position[0], 5), round(position[1], 5), round(position[2], 5),
               star, round(float(jump or 0.0), 2), "C" if event == "CarrierJump" else "L" if event == "Location" else ""]
        self.rows.insert(index, row)
        self._keys.add(key)
        if self._visits is not None:
            self._index(row)
        return True

    # -- the Watcher's memory (5.5.3.2) -------------------------------------
    def _index(self, row):
        key = str(row[1]).casefold()
        count, first, last = self._visits.get(key, (0, str(row[0]), str(row[0])))
        self._visits[key] = (count + 1, min(first, str(row[0])), max(last, str(row[0])))
        self._far = max(self._far, math.hypot(float(row[2]), float(row[3]), float(row[4])))
        kind = row[7] if len(row) > 7 else None
        jump = float(row[6] or 0.0)
        # Only the ship's own jumps count (older rows carry no kind: a carrier
        # jump there is longer than any ship's).
        if kind == "" or (kind is None and jump <= 300):
            self._jump = max(self._jump, jump)

    def _ensure_index(self):
        if self._visits is None:
            self._visits, self._far, self._jump = {}, 0.0, 0.0
            for row in self.rows:
                self._index(row)

    def recall(self, system):
        """{count, first, last} of earlier arrivals in ``system``, or None."""
        with self.lock:
            self._ensure_index()
            seen = self._visits.get(str(system or "").casefold())
        return {"count": seen[0], "first": seen[1], "last": seen[2]} if seen else None

    def records(self):
        """The furthest from Sol and the longest jump so far, and the first
        arrival's timestamp."""
        with self.lock:
            self._ensure_index()
            return {"far": self._far, "jump": self._jump, "first": str(self.rows[0][0]) if self.rows else None,
                    "systems": len(self._visits)}

    def observe(self, raw):
        """A live journal event."""
        if not isinstance(raw, dict):
            return False
        with self.lock:
            session = raw.get("event") == "LoadGame" and self._note_session(raw)
            added = self._record(raw)
            if added:
                if len(self.rows) > MAX_ROWS:
                    del self.rows[:len(self.rows) - MAX_ROWS]
            if added or session:
                self.revision += 1
        if added or session:
            self.save()
        return added

    def import_journals(self, journal_path, commander=None, fid=None):
        """Read every journal file not read before (or changed since)."""
        if not journal_path or not os.path.isdir(journal_path):
            return 0
        names = sorted((name for name in os.listdir(journal_path)
                        if name.startswith("Journal.") and name.endswith(".log")), key=journal_sort_key)
        added = 0
        added_session = False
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
            with self.lock:
                self._pending_star = ("", "")
                for line in lines:
                    try:
                        raw = json.loads(line)
                    except ValueError:
                        continue
                    if raw.get("event") in ("Commander", "LoadGame"):
                        active = commander_matches(raw, commander, fid)
                        if active and raw.get("event") == "LoadGame" and self._note_session(raw):
                            added_session = True
                        continue
                    if active and self._record(raw):
                        added += 1
                self.files[name] = signature
        with self.lock:
            if len(self.rows) > MAX_ROWS:
                del self.rows[:len(self.rows) - MAX_ROWS]
            if added or added_session:
                self.revision += 1
        self.save(immediate=bool(added or added_session))
        return added

    # -- reading ---------------------------------------------------------------------
    def session_rows(self):
        """This game session's arrivals, starting from where it began (the
        last arrival before its LoadGame), oldest first (5.5.3.7)."""
        with self.lock:
            return self.rows_since(self.session_start) if self.session_start else list(self.rows[-1:])

    def rows_since(self, utc):
        """The arrivals since a moment (written as the journal does), from the last one before it, oldest first (6.0.1)."""
        with self.lock:
            index = len(self.rows)
            while index and str(self.rows[index - 1][0]) >= utc:
                index -= 1
            return list(self.rows[max(0, index - 1):])

    def route_rows(self):
        """The journey as the atlas takes it, oldest first."""
        with self.lock:
            rows, before = [], None
            for row in self.rows:
                rows.append({"system": row[1], "pos": [row[2], row[3], row[4]], "timestamp": row[0],
                             "star_class": row[5], "jump_dist": round(travelled(row, before), 2)})
                before = row
            return rows
