"""Read the commander's journal history into their Discovery Cards (5.8.8), as
Ship Biographies does: only this commander's play counts (by Frontier ID
first), and each event is read once (the book's mark), so a journal that
ends before the mark is skipped whole.
"""
from __future__ import annotations

import json
import logging
import os

from voidcompass.core.journal_files import list_journals
from voidcompass.exploration.travel_history import commander_matches
from voidcompass.features.discovery_cards.record import epoch

# Only these events are parsed (the rest of a journal is skipped unread).
WANTED = frozenset((
    "LoadGame", "Commander", "Loadout", "ShipyardNew", "ShipyardSwap", "FSDJump", "CarrierJump", "Location",
    "Docked", "Scan", "SAAScanComplete", "Disembark", "ScanOrganic", "CodexEntry", "Screenshot"))


def _wanted(line):
    """The line's event is one of WANTED (read off the line, without parsing it)."""
    start = line.find('"event":')
    if start < 0:
        return False
    first = line.find('"', start + 8)
    end = line.find('"', first + 1) if first >= 0 else -1
    return end > first >= 0 and line[first + 1:end] in WANTED


def _structural_ground(raw):
    """A step outside that can be a first footfall, by the journal alone."""
    return not any(raw.get(key) for key in ("Taxi", "Multicrew", "OnStation", "StationName"))


def import_journals(book, journal_path, commander=None, fid=None, should_stop=None, progress=None):
    """Read the history into ``book``. Returns how many journals were read."""
    if not journal_path or not os.path.isdir(journal_path):
        return 0
    files = list_journals(journal_path)
    mark = epoch(book.state["mark"][0]) if book.state["mark"][0] else None
    keep_firsts, keep_ground, keep_crew = book.firsts, book.ground, book.crew
    # The live checks for a first ask EDSM and your walked bodies; history can't, so the journal's tags decide.
    book.firsts = lambda raw: True
    book.ground = _structural_ground
    book.crew = ""
    book.rewind()
    read = 0
    try:
        for index, path in enumerate(files):
            if should_stop and should_stop():
                break
            if progress:
                progress(index, len(files))
            try:
                if mark is not None and os.path.getmtime(path) < mark - 60:
                    continue            # written before the mark: read already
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
                            book.observe(raw)
            except OSError as exc:
                logging.info("Discovery Cards: %s skipped (%s)", os.path.basename(path), exc)
                continue
            read += 1
    finally:
        book.firsts, book.ground, book.crew = keep_firsts, keep_ground, keep_crew
    return read
