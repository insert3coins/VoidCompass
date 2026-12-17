"""Ship Biographies (5.8.7): every ship you've owned, its life story from the
journal, from the day you bought it to now (or to the day it was sold or lost).

The record (record.py) is one reader for live play, the startup catch-up and
the history import (importer.py), which reads every journal once per
commander, in the background, on a copy: live events wait for it and are read
after, each exactly once. Kept per commander in ship_history.json.

The Ship Builder shows it (its BIOGRAPHY tab, from /api/data/ships and
/api/data/ships-one); the crew mark the milestones and say goodbye to a ship
sold or lost; TALK and the Local API read it too.
"""
from __future__ import annotations

import copy
import json
import logging
import os
import re
import threading
import time

from voidcompass.features.base import Feature
from voidcompass.features.ship_history.importer import WANTED
from voidcompass.features.ship_history.record import ShipLedger, display_name

SAVE_AFTER_MS = 15_000
# "Which ship has ... the most?": the words, and what they measure.
_LEADERS = {
    "earned": ("earned", lambda ship: sum(int(value or 0) for value in (ship.get("earned") or {}).values())),
    "far": ("light years", lambda ship: ship.get("ly") or 0),
    "jumps": ("jumps", lambda ship: ship.get("jumps") or 0),
    "time": ("time aboard", lambda ship: ship.get("seconds") or 0),
    "firsts": ("first discoveries", lambda ship: (ship.get("firsts") or {}).get("discovered") or 0),
    "rebuys": ("rebuys", lambda ship: ship.get("rebuys") or 0),
    "kills": ("kills", lambda ship: sum(int(value or 0) for value in (ship.get("kills") or {}).values())),
}
_LEADER_WORDS = {
    r"\b(earn\w*|money|credits|profit\w*|made)\b": "earned",
    r"\b(far\w*|light ?years?|distance|travell?ed|flown)\b": "far",
    r"\bjumps?\b": "jumps",
    r"\b(time|hours|longest|most used|flown most)\b": "time",
    r"\b(discover\w*|firsts?)\b": "firsts",
    r"\b(rebuys?|died|destroyed|blown up)\b": "rebuys",
    r"\b(kills?|bount\w*|combat|fought)\b": "kills",
}
_EARNED_WORDS = {"exploration": "exploration data", "exobiology": "exobiology", "trade": "trade",
                 "mining": "mining", "bounties": "bounties", "bonds": "combat bonds", "missions": "missions"}


def _hours(seconds):
    return round(float(seconds or 0) / 3600, 1)


def _spoken(text):
    """Lower case, punctuation gone, single spaces (as TALK compares what you said)."""
    return " ".join(re.sub(r"[?!.,;:'\"]+", " ", str(text or "").casefold()).split())


def _fleet_lines(ships):
    kept = [ship for ship in ships if not ship.get("gone")]
    sold = sum(1 for ship in ships if (ship.get("gone") or {}).get("how") == "sold")
    lost = sum(1 for ship in ships if (ship.get("gone") or {}).get("how") == "lost")
    lines = [f"Ships owned: {len(ships)} in all, {len(kept)} still yours"
             + (f", {sold} sold" if sold else "") + (f", {lost} lost" if lost else "")]
    furthest = max(ships, key=lambda ship: ship.get("ly") or 0)
    if furthest.get("ly"):
        lines.append(f"Furthest flown: {display_name(furthest)} ({furthest.get('type')}), {furthest['ly']:,.0f} light years")
    longest = max(ships, key=lambda ship: ship.get("seconds") or 0)
    if longest.get("seconds"):
        lines.append(f"Most time aboard: {display_name(longest)} ({longest.get('type')}), about {_hours(longest['seconds']):,.0f} hours")
    return lines


def summary(ship, current_id=None):
    """One line of the ship picker."""
    return {"id": ship["id"], "name": (ship.get("names") or [""])[-1], "type": ship.get("type") or ship.get("ship") or "",
            "symbol": ship.get("ship") or "", "ident": ship.get("ident") or "", "ly": round(ship.get("ly") or 0, 1),
            "jumps": ship.get("jumps") or 0, "gone": (ship.get("gone") or {}).get("how") or "",
            "now": str(ship["id"]) == str(current_id), "since": (ship.get("bought") or {}).get("at") or ship.get("first_seen")}


def detail(ship, current_id=None):
    """Everything the BIOGRAPHY tab shows of one ship."""
    out = copy.deepcopy(ship)
    out.pop("said", None)
    out["now"] = str(ship["id"]) == str(current_id)
    out["display"] = display_name(ship)
    out["hours"] = _hours(ship.get("seconds"))
    out["earned_total"] = sum(int(value or 0) for value in (ship.get("earned") or {}).values())
    out["kills_total"] = sum(int(value or 0) for value in (ship.get("kills") or {}).values())
    out["timeline"] = list(reversed(ship.get("timeline") or ()))
    return out


class ShipHistoryFeature(Feature):
    id = "ships"
    title = "Ship Biographies"
    events = WANTED
    replay = True               # the catch-up is history too (each event is read once)
    data_prefix = "ships"

    def __init__(self, core):
        super().__init__(core)
        self.ledger = ShipLedger()
        self.lock = threading.RLock()
        self.path = None
        self.importing = False
        self.imported_for = None
        self.queued = []
        self.progress = {"running": False, "done": 0, "total": 0}
        self._save_job = None
        self._generation = 0

    # -- the record on disk -----------------------------------------------------------------
    def _load(self, profile=None):
        self.path = self.core.profile_file("ship_history.json", profile)
        state = None
        try:
            with open(self.path, encoding="utf-8") as handle:
                state = json.load(handle)
        except (OSError, ValueError):
            state = None
        with self.lock:
            self.ledger = ShipLedger(state)
            self.imported_for = (state or {}).get("imported_for")

    def save(self):
        self._save_job = None
        if not self.path:
            return
        with self.lock:
            state = copy.deepcopy(self.ledger.state)
        state["imported_for"] = self.imported_for
        try:
            folder = os.path.dirname(self.path)
            if folder:
                os.makedirs(folder, exist_ok=True)
            with open(self.path + ".part", "w", encoding="utf-8") as handle:
                json.dump(state, handle, separators=(",", ":"))
            os.replace(self.path + ".part", self.path)
        except OSError as exc:
            logging.warning("Ship history not saved: %s", exc)

    def _save_soon(self):
        if self._save_job is None:
            self._save_job = self.core.later(SAVE_AFTER_MS, self.save) or None
            if self._save_job is None:
                self.save()

    # -- lifecycle --------------------------------------------------------------------------
    def start(self):
        self._load()

    def ready(self):
        self._import_if_needed()

    def profile_changed(self, profile):
        self.save()
        self._generation += 1
        self.importing, self.queued = False, []
        self._load(profile)
        self._import_if_needed()

    def stop(self):
        self._generation += 1
        if self._save_job is not None:
            self.core.cancel(self._save_job)
        self.save()

    # -- the history import -----------------------------------------------------------------
    def _who(self):
        commander = self.core.commander()
        return commander.get("name"), commander.get("fid")

    def _import_if_needed(self):
        name, fid = self._who()
        key = str(fid or name or "")
        if self.importing or not key or (self.imported_for == key and self.ledger.state.get("by_hold")):
            return False
        folder = self.core.journal_folder()
        if not folder or not os.path.isdir(folder):
            return False
        self.importing = True
        generation = self._generation
        with self.lock:
            working = ShipLedger(copy.deepcopy(self.ledger.state))
        self.progress = {"running": True, "done": 0, "total": 0}

        def progress(done, total):
            self.progress = {"running": True, "done": done, "total": total}

        def work():
            from voidcompass.features.ship_history.importer import count_again, import_journals

            def stop():
                return generation != self._generation or self.core.closing
            try:
                if not working.state.get("by_hold"):
                    count_again(working, folder, name, fid, should_stop=stop)
                if self.imported_for != key:
                    import_journals(working, folder, name, fid, should_stop=stop, progress=progress)
                failed = None
            except Exception as exc:
                logging.exception("Ship history import failed")
                failed = exc
            self.core.post(lambda: self._imported(generation, working, key, failed), key="ship-history-import")

        threading.Thread(target=work, name="ship-history-import", daemon=True).start()
        return True

    def _imported(self, generation, working, key, failed):
        if generation != self._generation:
            return
        self.importing = False
        self.progress = {"running": False, "done": self.progress.get("total", 0), "total": self.progress.get("total", 0)}
        if failed is None:
            with self.lock:
                working.rewind()
                self.ledger = working
                self.imported_for = key
        queued, self.queued = self.queued, []
        for raw in queued:
            self._read(raw, live=False)
        self.save()
        self.core.publish(now=False)

    # -- the journal ------------------------------------------------------------------------
    def observe(self, event, raw):
        if self.importing:
            self.queued.append(raw)
            return
        self._read(raw, live=not self.core.catching_up)
        if event in ("Commander", "LoadGame") and not (self.imported_for and self.ledger.state.get("by_hold")):
            self._import_if_needed()

    def _read(self, raw, live):
        with self.lock:
            moments = self.ledger.observe(raw)
            if live and raw.get("event") == "LoadGame":
                anniversary = self.ledger.anniversary(time.time())
                if anniversary:
                    moments.append(anniversary)
        if live:
            for kind, fields in moments[:1]:
                self.core.say(kind, fields)
        self._save_soon()
        if self.core.viewing("ship-builder"):
            self.core.publish(now=False)

    # -- the Ship Builder's BIOGRAPHY tab ---------------------------------------------------
    def data(self, name, query):
        """/api/data/ships (every ship, for the picker) and /api/data/ships-one?id= (one ship's story)."""
        with self.lock:
            current = self.ledger.state.get("current")
            ships = self.ledger.state["ships"]
            if name == "ships":
                rows = [summary(ship, current) for ship in ships.values() if ship.get("type")]
                rows.sort(key=lambda row: (bool(row["gone"]), not row["now"], -(row["since"] or 0)))
                return {"ships": rows, "current": current, "importing": dict(self.progress)}
            if name == "ships-one":
                ship = ships.get(str((query or {}).get("id") or current or ""))
                return detail(ship, current) if ship is not None else None
        return None

    def command(self, operation, payload):
        if operation == "trip_reset":
            with self.lock:
                done = self.ledger.reset_trip(str(payload.get("id") or ""), str(payload.get("meter") or ""), time.time())
            if done:
                self._save_soon()
            return done
        return False

    # -- TALK and the Local API -------------------------------------------------------------
    def ship_names(self):
        """Your ships' names as TALK hears them (lower case, no punctuation), for "how old is the Dawn Treader?"."""
        with self.lock:
            names = {_spoken(name) for ship in self.ledger.state["ships"].values() if ship.get("type")
                     for name in ship.get("names") or ()}
        return sorted(name for name in names if len(name) >= 3)

    def talk_lines(self, question=""):
        """TALK's answer about your ships, as plain lines of fact: the ship you named, the one that did
        most of what you asked about ("which ship has flown furthest?"), how many you've had, or the one
        you're in."""
        text = _spoken(question)
        with self.lock:
            ships = [ship for ship in self.ledger.state["ships"].values() if ship.get("type")]
            if not ships:
                return []
            current = self.ledger.current()
            named = [ship for ship in ships for name in ship.get("names") or () if len(_spoken(name)) >= 3
                     and f" {_spoken(name)} " in f" {text} "]
            if named:
                return self._ship_facts(max(named, key=lambda ship: ship.get("last_seen") or 0))
            if re.search(r"\b(how many ships|ships? (i'?ve|i have|we'?ve|we have) (owned|had)|(my|our) (other |old )?ships|(sold|lost) ships?)\b", text):
                return _fleet_lines(ships)
            measure = _LEADERS.get(next((key for pattern, key in _LEADER_WORDS.items() if re.search(pattern, text)), ""))
            if measure and re.search(r"\b(which|what) ship\b", text):
                label, value = measure
                leader = max(ships, key=value)
                lines = [f"Most {label}: {display_name(leader)} ({leader.get('type')})"]
                return lines + self._ship_facts(leader)[1:]
            return self._ship_facts(current) if current is not None and current.get("type") else []

    def _ship_facts(self, ship):
        figures = self.ledger.figures(ship)
        gone = ship.get("gone") or {}
        head = f"Ship: {display_name(ship)} ({ship.get('type')})"
        if figures["since"]:
            head += f", since {figures['since']} ({figures['years']})"
        if gone:
            head += {"sold": ", sold", "lost": ", lost"}.get(gone.get("how"), ", no longer yours")
        lines = [head, f"Odometer: {figures['ly']} in {figures['jumps']} jumps"
                 + (f" ({ship['boosted']:,} boosted)" if ship.get("boosted") else "")]
        hours = _hours(ship.get("seconds"))
        if hours >= 1:
            lines.append(f"Time aboard: about {hours:,.0f} hours")
        earned = {kind: int(value or 0) for kind, value in (ship.get("earned") or {}).items() if value}
        if earned:
            top = max(earned, key=earned.get)
            lines.append(f"Earned aboard: {sum(earned.values()):,} credits" + (f", mostly {_EARNED_WORDS.get(top, top)}" if len(earned) > 1 else f" from {_EARNED_WORDS.get(top, top)}"))
        firsts = ship.get("firsts") or {}
        if any(firsts.values()):
            lines.append(f"Firsts made in her: {firsts.get('discovered', 0):,} discovered, {firsts.get('mapped', 0):,} mapped, "
                         f"{firsts.get('footfalls', 0):,} first footfalls")
        furthest = ship.get("furthest") or {}
        if furthest.get("ly"):
            lines.append(f"Furthest from Sol: {furthest['ly']:,.0f} light years ({furthest.get('system')})")
        if ship.get("landmarks"):
            lines.append("Landmarks reached: " + ", ".join(ship["landmarks"]))
        if ship.get("rebuys"):
            lines.append(f"Rebuys: {ship['rebuys']}")
        return lines

    def api_ships(self, ship_id=None):
        """GET /api/v1/ships (every ship's story) and /api/v1/ships/{id} (one)."""
        with self.lock:
            current = self.ledger.state.get("current")
            ships = self.ledger.state["ships"]
            if ship_id is not None:
                ship = ships.get(str(ship_id))
                if ship is None or not ship.get("type"):
                    from voidcompass.services.local_api import ApiError
                    raise ApiError(404, "No ship with that id: GET /api/v1/ships lists them")
                return detail(ship, current)
            return {"current": current, "importing": dict(self.progress),
                    "ships": [detail(ship, current) for ship in ships.values() if ship.get("type")]}
