"""Read a commander's journal history into their years (5.9.1), once, in the background.

Only this commander's play counts (by Frontier ID first). The ledger reads each event once (its mark), so a journal
written before the mark is skipped whole.
"""
from __future__ import annotations

import json
import logging
import os

from voidcompass.core.journal_files import list_journals
from voidcompass.exploration.travel_history import commander_matches
from voidcompass.features.year_turn.ledger import WANTED, YearLedger, epoch
from voidcompass.mining.tonnes import EVENTS as TONNES_EVENTS, MinedTonnes


_READ = WANTED | TONNES_EVENTS


def _wanted(line):
    """The line's event is one the ledger reads, or one the mined tonnes need (found without parsing the line)."""
    start = line.find('"event":')
    if start < 0:
        return False
    first = line.find('"', start + 8)
    end = line.find('"', first + 1) if first >= 0 else -1
    return end > first >= 0 and line[first + 1:end] in _READ


def _structural_ground(raw):
    """A step outside that can be a first footfall, by the journal alone."""
    return not any(raw.get(key) for key in ("Taxi", "Multicrew", "OnStation", "StationName"))


def import_journals(ledger, journal_path, commander=None, fid=None, should_stop=None, progress=None):
    """Read the history into ``ledger``. Returns how many journals were read."""
    if not journal_path or not os.path.isdir(journal_path):
        return 0
    files = list_journals(journal_path)
    mark = epoch(ledger.state["mark"][0]) if ledger.state["mark"][0] else None
    keep_firsts, keep_ground = ledger.firsts, ledger.ground
    ledger.firsts = lambda raw: True
    ledger.ground = _structural_ground
    ledger.rewind()
    mined = MinedTonnes()
    read = 0
    try:
        for index, path in enumerate(files):
            if should_stop and should_stop():
                break
            if progress:
                progress(index, len(files))
            try:
                if mark is not None and os.path.getmtime(path) < mark - 60:
                    continue
            except OSError:
                continue
            active = not (commander or fid)
            try:
                with open(path, "r", encoding="utf-8", errors="ignore") as handle:
                    for line in handle:
                        if not _wanted(line):
                            continue
                        try:
                            raw = json.loads(line)
                        except ValueError:
                            continue
                        if raw.get("event") in ("Commander", "LoadGame"):
                            active = commander_matches(raw, commander, fid)
                        if active:
                            mined.note(raw)
                            if raw.get("event") in WANTED:
                                ledger.observe(raw)
            except OSError as exc:
                logging.info("Year record: %s skipped (%s)", os.path.basename(path), exc)
                continue
            read += 1
    finally:
        ledger.firsts, ledger.ground = keep_firsts, keep_ground
    return read


class _Over(YearLedger):
    """Reads the history again for how far each year's old count (an event a tonne) ran over what came aboard."""

    def __init__(self, until):
        super().__init__()
        self.until = until

    def observe(self, raw):
        if str(raw.get("timestamp") or "") > self.until:
            return None
        number = super().observe(raw)
        if number is not None and raw.get("event") == "MiningRefined":
            self.year(number)["events"] = self.year(number).get("events", 0) + 1
        return number


def count_again(ledger, journal_path, commander=None, fid=None, should_stop=None):
    """Once (6.0.1): the mined tonnes kept before, less what the journals show they ran over by."""
    over = _Over(ledger.state["mark"][0])
    import_journals(over, journal_path, commander, fid, should_stop=should_stop)
    if should_stop and should_stop():
        return False
    for number, read in over.state["years"].items():
        year = ledger.state["years"].get(number)
        if year is not None and read.get("events"):
            year["mined"] = max(0, int(year.get("mined") or 0) - max(0, read["events"] - read["mined"]))
    ledger.state["by_hold"] = True
    ledger.state["mark"][1] = 1_000_000         # the Cargo events weren't read before: nothing of that last second again
    return True
