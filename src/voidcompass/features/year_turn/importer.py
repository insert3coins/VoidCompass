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
from voidcompass.features.year_turn.ledger import WANTED, epoch


def _wanted(line):
    """The line's event is one the ledger reads (found without parsing the line)."""
    start = line.find('"event":')
    if start < 0:
        return False
    first = line.find('"', start + 8)
    end = line.find('"', first + 1) if first >= 0 else -1
    return end > first >= 0 and line[first + 1:end] in WANTED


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
                            ledger.observe(raw)
            except OSError as exc:
                logging.info("Year record: %s skipped (%s)", os.path.basename(path), exc)
                continue
            read += 1
    finally:
        ledger.firsts, ledger.ground = keep_firsts, keep_ground
    return read
