"""The cartographic data you carry (6.0.3): what Universal Cartographics will buy, from the journal alone.

The commander's own sales settle what's in it (all 165 whose bodies the journals show): a sale pays for each body
you scanned yourself (an AutoScan, Basic or Detailed Scan), never for what a nav beacon read out, and it names the
systems it bought. A station won't buy the system you're in (your carrier will), so a sale ends only the data of the
systems it names. Dying loses all of it. A body pays the mapped price only when your own probes mapped it: the
game's WasMapped is anybody's map. (Before 6.0.3 a nav beacon's read, priced as maps, made 44,000 CR read 587,000.)

    book = {"<SystemAddress>:<BodyID>": {"system", "planet", "star", "tf", "mass", "first", "first_mapped",
                                          "mapped": True (in the probes asked) | False (more), when you mapped it}}

note(book, raw, system) -> changed; worth(book) -> credits; rebuild(folder, commander, fid) -> book, from the
newest journal back to your last death.
"""

from __future__ import annotations

import json
import logging
import os

from voidcompass.core.discovery import beacon_read, unclaimed
from voidcompass.core.journal_files import is_journal_name, journal_sort_key
from voidcompass.exploration.body_values import body_value

SALES = ("MultiSellExplorationData", "SellExplorationData")
EVENTS = ("Scan", "SAAScanComplete", *SALES, "Died")
# The rebuild also follows where you are and whose journal it is.
_PLACES = ("FSDJump", "CarrierJump", "Location")
_WHO = ("Commander", "LoadGame")
_MARKS = tuple(f'"{name}"'.encode() for name in (*EVENTS, *_PLACES, *_WHO))


def _key(raw):
    if raw.get("SystemAddress") is None or raw.get("BodyID") is None:
        return None
    return f"{raw['SystemAddress']}:{raw['BodyID']}"


def _scan(book, raw, system):
    key = _key(raw)
    if key is None or beacon_read(raw):
        return False
    entry = book.get(key) or {}
    if "mass" in entry:
        return False
    try:
        mass = float(raw.get("MassEM") or raw.get("StellarMass") or 0)
    except (TypeError, ValueError):
        mass = 0.0
    entry.update({
        "system": str(raw.get("StarSystem") or entry.get("system") or system or ""),
        "planet": raw.get("PlanetClass") or None, "star": raw.get("StarType") or None,
        "tf": raw.get("TerraformState") == "Terraformable", "mass": mass,
        "first": unclaimed(raw), "first_mapped": raw.get("WasMapped") is False,
    })
    book[key] = entry
    return True


def _mapped(book, raw, system):
    key = _key(raw)
    if key is None:
        return False
    try:
        efficient = int(raw.get("ProbesUsed")) <= int(raw.get("EfficiencyTarget"))
    except (TypeError, ValueError):
        efficient = False
    entry = book.setdefault(key, {"system": str(system or "")})
    if entry.get("mapped") is True or entry.get("mapped") is efficient:
        return False
    entry["mapped"] = efficient
    return True


def _sold(book, raw):
    if raw.get("event") == "MultiSellExplorationData":
        names = [row.get("SystemName") for row in raw.get("Discovered") or () if isinstance(row, dict)]
    else:
        names = list(raw.get("Systems") or ())
    gone = {str(name).casefold() for name in names if name}
    sold = [key for key, entry in book.items() if str(entry.get("system") or "").casefold() in gone]
    for key in sold:
        del book[key]
    return bool(sold)


def note(book, raw, system=""):
    """Take one journal event into the book (``system``: where you are, for events that don't say). Any event
    may come again, as a start-up catch-up replays the newest journal's end: each leaves the book as once."""
    event = str((raw or {}).get("event") or "")
    if event == "Scan":
        return _scan(book, raw, system)
    if event == "SAAScanComplete":
        return _mapped(book, raw, system)
    if event in SALES:
        return _sold(book, raw)
    if event == "Died":
        had = bool(book)
        book.clear()
        return had
    return False


def worth_of(entry):
    """What one body will sell for, or 0 till its scan is in."""
    if not isinstance(entry, dict) or "mass" not in entry:
        return 0
    mapped = entry.get("mapped")
    return body_value(entry.get("planet"), entry.get("star"), bool(entry.get("tf")), entry.get("mass") or 0,
                      bool(entry.get("first")), mapped is not None, bool(entry.get("first_mapped")), mapped is True)


def worth(book):
    return sum(worth_of(entry) for entry in (book or {}).values())


def _ours(raw, commander, fid):
    fid = str(fid or "").strip().casefold()
    commander = str(commander or "").strip().casefold()
    their_fid = str(raw.get("FID") or "").strip().casefold()
    name = raw.get("Commander") if raw.get("event") == "LoadGame" else raw.get("Name")
    name = str(name or "").strip().casefold()
    if fid and their_fid:
        return fid == their_fid
    if commander and name:
        return commander == name
    return True


def _read(path, commander, fid):
    """One journal's events for the book, with where you were at each; and whether you died in it."""
    events, died, ours, here = [], False, True, ""
    try:
        with open(path, "rb") as handle:
            for line in handle:
                if not any(mark in line for mark in _MARKS):
                    continue
                try:
                    raw = json.loads(line)
                except ValueError:
                    continue
                event = raw.get("event") if isinstance(raw, dict) else None
                if event in _WHO:
                    ours = _ours(raw, commander, fid)
                elif not ours:
                    continue
                elif event in _PLACES:
                    here = str(raw.get("StarSystem") or here)
                elif event in EVENTS:
                    events.append((raw, here))
                    died = died or event == "Died"
    except OSError as exc:
        logging.debug("Unsold cartographic data: %s unread (%s)", path, exc)
    return events, died


def rebuild(folder, commander=None, fid=None):
    """The book from the journals, or None with no journal folder: newest journal first, back to your last death."""
    try:
        names = [name for name in os.listdir(folder) if is_journal_name(name)]
    except (OSError, TypeError):
        return None
    chunks = []
    for name in sorted(names, key=journal_sort_key, reverse=True):
        events, died = _read(os.path.join(folder, name), commander, fid)
        chunks.append(events)
        if died:
            break
    book = {}
    for events in reversed(chunks):
        for raw, here in events:
            note(book, raw, here)
    return book
