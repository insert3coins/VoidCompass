"""The Turn of the Year (5.9.1): the crew see the year out with you.

A few minutes before midnight, galactic standard (game time is UTC), the crew you've flown with gather: each looks
back on your year in their own voice, from the journal (ledger.py), and at midnight they see the new one in and each
offers a resolution for it. Missed the turn? They keep it for the first time you're aboard in the new year. The
companion page's YEAR tab shows the year in figures and what was said, plays it again on request (GATHER THE CREW), and
keeps the resolutions you accept, which the journal then keeps track of all year: whoever offered one says so when
it's kept. TALK ("how are my resolutions going?") and the Local API (GET /api/v1/year) read it too.

The record is per commander (year_turn.json), read from the whole history once, in the background, as Ship
Biographies is.
"""
from __future__ import annotations

import copy
from datetime import datetime, timezone
import json
import logging
import os
import re
import threading
import time

from voidcompass.core import companions
from voidcompass.features.base import Feature
from voidcompass.features.year_turn import resolutions, scene
from voidcompass.features.year_turn.ledger import WANTED, YearLedger, busiest_month, fresh_year, turn_at, value, year_now

SAVE_AFTER_MS = 15_000
LEAD_S = 8 * 60            # the crew gather this long before midnight
MISSED_S = 31 * 86400      # a turn you missed is kept for you through the new year's first month
SETTLE_S = 90              # after you log in, before they gather for one you missed
PLAYING_S = 600            # the journal spoke this recently: you're playing
WAIT_S = 1800              # a line may wait this long for its turn (a fight, a long speech before it)
SHOWN_S = 120              # the header's countdown and fireworks, around midnight
HEADING = "THE TURN OF THE YEAR"


def look_back_year(now):
    """The year a look back is about: this one in its last month, else the one before."""
    moment = datetime.fromtimestamp(now, timezone.utc)
    return year_now(now) if moment.month == 12 else year_now(now) - 1


def _cr(number):
    number = int(number or 0)
    if number >= 1_000_000_000:
        return f"{number / 1e9:.1f} BN"
    if number >= 1_000_000:
        return f"{number / 1e6:.1f} M"
    return f"{number:,}"


def figures(facts):
    """The YEAR tab's figures: (label, value, note), only the ones the year has (the first four always)."""
    facts = facts or fresh_year()
    ships = facts.get("ships_bought") or []
    payday = facts.get("payday") or {}
    furthest = facts.get("furthest") or {}
    rows = [
        ("JUMPS", f"{value(facts, 'jumps'):,}", f"{value(facts, 'ly'):,} light years", True),
        ("FIRST DISCOVERIES", f"{value(facts, 'discovered'):,}", f"{value(facts, 'mapped'):,} first mapped", True),
        ("CREDITS EARNED", _cr(value(facts, "earned")), "", True),
        ("HOURS ABOARD", f"{value(facts, 'hours'):,}", busiest_month(facts) and f"busiest: {busiest_month(facts)}", True),
        ("FURTHEST FROM SOL", f"{value(facts, 'furthest'):,} LY", furthest.get("system") or "", value(facts, "furthest")),
        ("LONGEST JUMP", f"{(facts.get('longest') or {}).get('ly') or 0:,.1f} LY", (facts.get("longest") or {}).get("system") or "",
         (facts.get("longest") or {}).get("ly")),
        ("REGIONS", f"{value(facts, 'regions')}", "of 42", value(facts, "regions")),
        ("NEW IN THE CODEX", f"{value(facts, 'codex'):,}", "", value(facts, "codex")),
        ("LIFE ANALYSED", f"{value(facts, 'species'):,}", f"{len(facts.get('species_names') or ()):,} species", value(facts, "species")),
        ("FIRST FOOTFALLS", f"{value(facts, 'footfalls'):,}", "", value(facts, "footfalls")),
        ("BEST PAYDAY", _cr(payday.get("cr")), " · ".join(part for part in (payday.get("what"), payday.get("where")) if part),
         payday.get("cr")),
        ("SHIPS BOUGHT", f"{len(ships)}", f"last: {ships[-1]['type']}" if ships else "", ships),
        ("DESTROYED", f"{value(facts, 'deaths')}", f"last by {facts.get('killer')}" if facts.get("killer") else "", value(facts, "deaths")),
        ("FUEL SCOOPED", f"{value(facts, 'scooped'):,} T", "", value(facts, "scooped")),
        ("LANDINGS", f"{value(facts, 'landings'):,}", "", value(facts, "landings")),
        ("ENGINEERING ROLLS", f"{value(facts, 'engineering'):,}", "", value(facts, "engineering")),
        ("MINED", f"{value(facts, 'mined'):,} T", "", value(facts, "mined")),
        ("BOUNTIES AND BONDS", f"{value(facts, 'kills'):,}", f"{value(facts, 'thargoids'):,} Thargoids" if value(facts, "thargoids") else "",
         value(facts, "kills")),
        ("MISSIONS", f"{value(facts, 'missions'):,}", "", value(facts, "missions")),
        ("POSTCARDS", f"{value(facts, 'postcards'):,}", "", value(facts, "postcards")),
        ("CRIMES", f"{value(facts, 'crimes'):,}", "", value(facts, "crimes")),
    ]
    return [{"label": label, "value": shown, "note": note} for label, shown, note, has in rows if has]


class YearTurnFeature(Feature):
    id = "year"
    title = "The Turn of the Year"
    events = WANTED
    replay = True               # the catch-up is history too (each event is read once)
    data_prefix = "year"
    tick_s = 5.0
    settings = {"year_turn": True}

    def __init__(self, core):
        super().__init__(core)
        self.ledger = YearLedger()
        self.lock = threading.RLock()
        self.path = None
        self.importing = False
        self.imported_for = None
        self.queued = []
        self.progress = {"running": False, "done": 0, "total": 0}
        self._save_job = None
        self._generation = 0
        self._loaded_at = None      # your LoadGame this run, live
        self._live_at = None        # the journal's last live word
        self._gathering = None      # the gathering under way: {year, mode, at, toast_at, later, toasted}
        self._toast_job = None

    # -- the record on disk -----------------------------------------------------------------
    def _load(self, profile=None):
        self.path = self.core.profile_file("year_turn.json", profile)
        state = None
        try:
            with open(self.path, encoding="utf-8") as handle:
                state = json.load(handle)
        except (OSError, ValueError):
            state = None
        with self.lock:
            self.ledger = YearLedger(state)
            self.ledger.state.setdefault("turns", {})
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
            logging.warning("The year's record not saved: %s", exc)

    def _save_soon(self):
        if self._save_job is None:
            self._save_job = self.core.later(SAVE_AFTER_MS, self.save) or None
            if self._save_job is None:
                self.save()

    def _turns(self):
        return self.ledger.state.setdefault("turns", {})

    # -- lifecycle --------------------------------------------------------------------------
    def start(self):
        self._load()

    def ready(self):
        self._import_if_needed()

    def profile_changed(self, profile):
        self.save()
        self._generation += 1
        self.importing, self.queued = False, []
        self._gathering = None
        self._loaded_at = self._live_at = None
        self._load(profile)
        self._import_if_needed()

    def stop(self):
        self._generation += 1
        for job in (self._save_job, self._toast_job):
            if job is not None:
                self.core.cancel(job)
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
            working = YearLedger(copy.deepcopy(self.ledger.state))
        self.progress = {"running": True, "done": 0, "total": 0}

        def progress(done, total):
            self.progress = {"running": True, "done": done, "total": total}

        def work():
            from voidcompass.features.year_turn.importer import count_again, import_journals

            def stop():
                return generation != self._generation or self.core.closing
            try:
                if not working.state.get("by_hold"):
                    count_again(working, folder, name, fid, should_stop=stop)
                if self.imported_for != key:
                    import_journals(working, folder, name, fid, should_stop=stop, progress=progress)
                failed = None
            except Exception as exc:
                logging.exception("The year's record: import failed")
                failed = exc
            self.core.post(lambda: self._imported(generation, working, key, failed), key="year-turn-import")

        threading.Thread(target=work, name="year-turn-import", daemon=True).start()
        return True

    def _imported(self, generation, working, key, failed):
        if generation != self._generation:
            return
        self.importing = False
        self.progress = {"running": False, "done": self.progress.get("total", 0), "total": self.progress.get("total", 0)}
        if failed is None:
            with self.lock:
                working.rewind()
                # What the crew said and the resolutions taken while it read are this run's, not the history's.
                working.state["turns"] = self.ledger.state.get("turns") or working.state.get("turns") or {}
                self.ledger = working
                self.imported_for = key
                for year in list(self._turns()):
                    self._mark_kept(int(year), live=False)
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
        live = not self.core.catching_up
        self._read(raw, live=live)
        if live:
            self._live_at = time.time()
            if event == "LoadGame":
                self._loaded_at = self._live_at
        if event in ("Commander", "LoadGame") and not (self.imported_for and self.ledger.state.get("by_hold")):
            self._import_if_needed()

    def _read(self, raw, live):
        with self.lock:
            year = self.ledger.observe(raw)
            kept = self._mark_kept(year, live=live) if year is not None else []
        for item in kept:
            self._say_kept(item)
        self._save_soon()

    def _resolutions(self, year):
        return (self._turns().get(str(int(year))) or {}).get("resolutions") or []

    def _mark_kept(self, year, live):
        """Mark the accepted resolutions this year's figures have met (under the lock). The live ones, to be said."""
        items = resolutions.kept_now(self._resolutions(year), self.ledger.year(year) if self.ledger.has(year) else {})
        for item in items:
            item["kept_at"] = time.time()
        return items if live else []

    def _say_kept(self, item):
        text = scene.kept_line(item)
        mind = self.core.companion_mind()
        if text and mind is not None and hasattr(mind, "crew_say"):
            try:
                mind.crew_say(item["speaker"], text, heading=f"{HEADING} · RESOLUTION KEPT", topic="year_turn",
                              converse=True, wait=WAIT_S, key=f"year:kept:{item['id']}")
            except Exception:
                logging.debug("A kept resolution not said", exc_info=True)
        self.core.toast("RESOLUTION KEPT", f"{companions.NAMES.get(item['speaker'], item['speaker'])}: {item['goal']}", "success", 14)

    # -- the turn -----------------------------------------------------------------------------
    def _enabled(self):
        return self.core.config.get("year_turn", True) is not False

    def _thoughts_off(self):
        from voidcompass.overlays.watcher_mind import FREQUENCIES, frequency
        return FREQUENCIES.get(frequency(self.core.config)) is None

    def _told(self, year):
        return bool((self._turns().get(str(int(year))) or {}).get("told"))

    def _in_danger(self):
        return bool(getattr(self.core.companion_mind(), "_in_danger", False))

    def tick(self, now):
        gathering = self._gathering
        if gathering is not None and gathering.get("toast_at") and now >= gathering["toast_at"] and not gathering.get("toasted"):
            self._toast()
        if gathering is not None and now - gathering["at"] > 3600:
            self._gathering = None
        if not self._enabled() or self.importing or self.core.catching_up or self.core.restoring or self._thoughts_off():
            return
        year = year_now(now)
        turn = turn_at(year + 1)
        playing = self._live_at is not None and now - self._live_at < PLAYING_S
        if turn - LEAD_S <= now < turn:
            if playing and not self._told(year):
                self._gather("turn", year, now)
            return
        settled = playing and self._loaded_at is not None and now - self._loaded_at >= SETTLE_S and not self._in_danger()
        if settled and now < turn_at(year) + MISSED_S and not self._told(year - 1) and self.ledger.has(year - 1):
            self._gather("missed", year - 1, now)

    def _gather(self, mode, year, now):
        """The crew gather: the scene's lines queued (at the turn, the toast and the resolutions wait for midnight)."""
        mind = self.core.companion_mind()
        if mind is None or not hasattr(mind, "crew_say"):
            return False
        on_watch = self.core.companion()
        flown = set(getattr(mind, "_crew_flown", ()) or ())
        crew = scene.present(on_watch, flown, companions.aboard, companions.plugin_identities())
        with self.lock:
            facts = copy.deepcopy(self.ledger.year(year)) if self.ledger.has(year) else fresh_year()
            turns = self._turns()
            offered = turns.setdefault(str(year + 1), {}).setdefault("resolutions", [])
            known = {item["speaker"] for item in offered}
            offered.extend(row for row in resolutions.offers(crew, facts, year + 1) if row["speaker"] not in known)
            open_offers = [dict(item) for item in offered if item.get("state") == "offered"]
            lines = scene.lines(mode, on_watch, crew, facts, year, open_offers, now)
            row = turns.setdefault(str(year), {})
            if mode != "asked":
                row["told"] = {"at": now, "mode": mode}
            row["scene"] = [{"speaker": speaker, "name": companions.NAMES.get(speaker, speaker), "text": text, "part": part}
                            for speaker, text, part in lines]
            row["crew"] = list(crew)
        toast_at = turn_at(year + 1) if mode == "turn" else None
        first = [line for line in lines if not (toast_at and line[2] in ("toast", "offer", "closing"))]
        later = [line for line in lines if toast_at and line[2] in ("toast", "offer", "closing")]
        asked = mode == "asked"
        self._queue(mind, first, year, asked, start=0)
        self._gathering = {"year": year, "mode": mode, "at": now, "toast_at": toast_at, "later": later,
                           "toasted": not later, "first": len(first), "asked": asked}
        if later:
            self._toast_job = self.core.later(max(0, int((toast_at - time.time()) * 1000)), self._toast) or None
        self._save_soon()
        self.core.publish(now=True)
        return True

    def _queue(self, mind, lines, year, asked, start):
        for index, (speaker, text, part) in enumerate(lines, start=start):
            heading = f"{HEADING} · {year + 1 if part in ('toast', 'offer', 'closing') else year}"
            try:
                mind.crew_say(speaker, text, heading=heading, topic="year_turn", converse=True, wait=WAIT_S,
                              key=f"year:{year}:{part}:{index}", asked=asked)
            except Exception:
                logging.debug("A line of the turn of the year not queued", exc_info=True)

    def _toast(self):
        """Midnight: the toast, the resolutions and the word on where to find them."""
        self._toast_job = None
        gathering = self._gathering
        if gathering is None or gathering.get("toasted"):
            return
        gathering["toasted"] = True
        mind = self.core.companion_mind()
        if mind is not None and hasattr(mind, "crew_say"):
            self._queue(mind, gathering["later"], gathering["year"], gathering.get("asked", False), start=gathering["first"])
        self.core.publish(now=True)

    def pulse_state(self, now=None):
        """For the header's pulse: midnight's time, and whether the crew are gathered for it (the countdown and the
        fireworks show only then)."""
        now = time.time() if now is None else now
        gathering = self._gathering
        at = turn_at(year_now(now) + 1)
        if gathering is not None and gathering.get("mode") == "turn" and gathering.get("toast_at"):
            at = gathering["toast_at"]
        shown = bool(gathering and gathering.get("mode") == "turn" and now < at + SHOWN_S)
        return {"at": at, "shown": shown, "year": year_now(at + 1)}

    # -- the YEAR tab -------------------------------------------------------------------------
    def command(self, operation, payload):
        now = time.time()
        if operation == "gather":
            year = look_back_year(now)
            with self.lock:
                if not self.ledger.has(year) and self.ledger.has(year_now(now)):
                    year = year_now(now)
            return self._gather("asked", year, now)
        if operation in ("accept", "decline"):
            return self._answer(str(payload.get("id") or ""), operation == "accept", payload.get("year"))
        if operation == "switch":
            self.core.config["year_turn"] = bool(payload.get("on"))
            self.core.save()
            return True
        return False

    def _answer(self, item_id, accept, year=None):
        kept = []
        with self.lock:
            years = [str(int(year))] if str(year or "").isdigit() else list(self._turns())
            item = next((row for key in years for row in self._resolutions(key) if row.get("id") == item_id), None)
            if item is None:
                return False
            item["state"] = "accepted" if accept else "declined"
            item["answered_at"] = time.time()
            if accept and self.ledger.has(item["year"]):
                kept = self._mark_kept(item["year"], live=True)
        for row in kept:
            self._say_kept(row)
        self._save_soon()
        return True

    def data(self, name, query):
        if name != "year":
            return None
        return self.payload()

    def payload(self, now=None):
        now = time.time() if now is None else now
        look = look_back_year(now)
        with self.lock:
            if not self.ledger.has(look) and self.ledger.has(year_now(now)):
                look = year_now(now)
            facts = copy.deepcopy(self.ledger.year(look)) if self.ledger.has(look) else fresh_year()
            row = copy.deepcopy(self._turns().get(str(look)) or {})
            items = copy.deepcopy(self._resolutions(look + 1))
            ahead = copy.deepcopy(self.ledger.year(look + 1)) if self.ledger.has(look + 1) else fresh_year()
        rows = []
        for item in items:
            done, percent = resolutions.progress(item, ahead)
            rows.append({**item, "name": companions.NAMES.get(item["speaker"], item["speaker"]), "value": done,
                         "percent": percent, "shown": resolutions.amount(item["metric"], done)})
        gathering = self._gathering
        return {"year": look, "next_year": look + 1, "now_year": year_now(now), "turn_at": turn_at(year_now(now) + 1),
                "enabled": self._enabled(), "importing": dict(self.progress), "figures": figures(facts),
                "told": row.get("told"), "scene": row.get("scene") or [], "resolutions": rows,
                "gathering": bool(gathering is not None and now - gathering["at"] < 600),
                "crew_ready": self.core.companion_mind() is not None}

    # -- TALK and the Local API -------------------------------------------------------------
    def talk_lines(self, question=""):
        """TALK's answer about the year: the resolutions when asked about them, else the year in figures."""
        data = self.payload()
        if re.search(r"\bresolutions?\b", str(question or ""), re.I):
            if not data["resolutions"]:
                return ["No resolutions yet: gather the crew on the companion page's YEAR tab"]
            lines = []
            for item in data["resolutions"]:
                state = {"accepted": "accepted", "declined": "declined", "offered": "not answered yet"}.get(item["state"], item["state"])
                done = "kept" if item.get("kept_at") else f"{item['shown']} so far ({item['percent']}%)"
                lines.append(f"{item['name']}'s resolution for {item['year']}: {item['goal']}; {state}, {done}")
            return lines
        lines = [f"The year {data['year']}" + (" so far" if data["year"] == data["now_year"] else "")]
        lines += [f"{row['label'].capitalize()}: {row['value']}" + (f" ({row['note']})" if row["note"] else "")
                  for row in data["figures"][:10]]
        return lines

    def api_year(self):
        """GET /api/v1/year: the year in figures, what the crew said, the resolutions and how they're going."""
        return self.payload()
