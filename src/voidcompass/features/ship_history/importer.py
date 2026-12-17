"""Read the commander's journal history into their ships' record (5.8.7).

Only this commander's play counts (by Frontier ID first). The ledger reads each
event once (its mark), so a journal already read is skipped whole when it ends
before the mark, and the rest are read from where the mark stands.
"""
from __future__ import annotations

import json
import logging
import os

from voidcompass.core.journal_files import list_journals
from voidcompass.exploration.travel_history import commander_matches
from voidcompass.features.ship_history.record import ShipLedger, epoch
from voidcompass.mining.tonnes import EVENTS as TONNES_EVENTS, MinedTonnes

# Only these events are parsed (the rest of a journal is skipped unread).
WANTED = frozenset((
    "LoadGame", "Commander", "Loadout", "ShipyardBuy", "ShipyardNew", "ShipyardSwap", "ShipyardSell", "SellShipOnRebuy",
    "ShipyardTransfer", "SetUserShipName", "Shutdown", "Disembark", "Embark", "LaunchSRV", "DockSRV", "Location",
    "CarrierJump", "FSDJump", "Docked", "Undocked", "Touchdown", "Scan", "SAAScanComplete", "SellExplorationData",
    "MultiSellExplorationData", "SellOrganicData", "MarketSell", "MissionCompleted", "MiningRefined", "Cargo", "Bounty",
    "FactionKillBond", "PVPKill", "Interdicted", "EscapeInterdiction", "HullDamage", "ShieldState", "Died", "Resurrect",
    "RepairAll", "Repair", "RefuelAll", "RefuelPartial", "FuelScoop", "ModuleBuy", "EngineerCraft", "Synthesis", "Music"))

_READ = WANTED | TONNES_EVENTS


def _wanted(line):
    """The line's event is one of WANTED, or one the mined tonnes need (read off the line, without parsing it)."""
    start = line.find('"event":')
    if start < 0:
        return False
    first = line.find('"', start + 8)
    end = line.find('"', first + 1) if first >= 0 else -1
    if not end > first >= 0:
        return False
    name = line[first + 1:end]
    # Music only for the main menu (the seat ends there); there's a lot of it otherwise.
    return name in _READ and (name != "Music" or '"MainMenu"' in line)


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
    # The live checks for a first ask EDSM and your walked bodies; history can't, so the journal's tags decide.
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
                            mined.note(raw)
                            if raw.get("event") in WANTED:
                                ledger.observe(raw)
            except OSError as exc:
                logging.info("Ship history: %s skipped (%s)", os.path.basename(path), exc)
                continue
            read += 1
    finally:
        ledger.firsts, ledger.ground = keep_firsts, keep_ground
    return read


class _Over(ShipLedger):
    """Reads the history again, for how far each ship's old count (an event a tonne) ran over what came aboard."""

    def __init__(self, until):
        super().__init__()
        self.until = until

    def observe(self, raw):
        if str(raw.get("timestamp") or "") > self.until:
            return []
        out = super().observe(raw)
        ship = self._flying() if raw.get("event") == "MiningRefined" else None
        if ship is not None:
            ship["events"] = ship.get("events", 0) + 1
        return out


def count_again(ledger, journal_path, commander=None, fid=None, should_stop=None):
    """Once (5.9.2): the mined tonnes kept before, less what the journals show they ran over by; and the hours aboard, which
    had the time between two logins in them when the first had no Shutdown."""
    over = _Over(ledger.state["mark"][0])
    import_journals(over, journal_path, commander, fid, should_stop=should_stop)
    if should_stop and should_stop():
        return False
    for key, read in over.state["ships"].items():
        ship = ledger.state["ships"].get(key)
        if ship is not None and read.get("events"):
            ship["mined_t"] = max(0, int(ship.get("mined_t") or 0) - max(0, read["events"] - read["mined_t"]))
        if ship is not None and ship.get("first_seen") == read["first_seen"]:       # the journals still have all of her
            ship["seconds"] = read["seconds"]
    ledger.state["by_hold"] = True
    ledger.state["mark"][1] = 1_000_000         # the Cargo events weren't read before: nothing of that last second again
    return True
