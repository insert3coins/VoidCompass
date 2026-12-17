"""Bounded, per-commander expedition chronicle built from Elite journals."""

from __future__ import annotations

import copy
import hashlib
import json
import math
import os
import threading
from datetime import datetime, timezone
from voidcompass.core.discovery import unclaimed
from voidcompass.core.journal_files import journal_sort_key
from voidcompass.core.persistence_queue import persistence_queue
from voidcompass.exploration.notable_bodies import is_green_giant_codex, rarity
from voidcompass.outrider import codex_bodies


MAX_SESSIONS = 250
MAX_HIGHLIGHTS = 180
# Sessions older than the latest few keep their moments (codex, biology, sales,
# photos, losses, milestones, orders) but not each jump and survey: their counts
# stay in the session, and every jump is in the flight record anyway.
FULL_SESSIONS = 30
ROUTINE_KINDS = {"JUMP", "FSS"}
MAX_SEEN = 6000
TRACKED_EVENTS = {
    "LoadGame", "Shutdown", "FSDJump", "CarrierJump", "CodexEntry", "ScanOrganic",
    "Screenshot", "MarketBuy", "MarketSell", "SellExplorationData",
    "MultiSellExplorationData", "SellOrganicData", "Died", "Scan",
    "FSSAllBodiesFound", "SAAScanComplete",
}

NOTABLE_WORLDS = {"Earthlike body", "Water world", "Ammonia world"}


def _short_key(text):
    """An event's fingerprint for the "seen" list: 12 characters instead of the whole key."""
    text = str(text or "")
    if len(text) == 12 and "|" not in text:
        return text
    return hashlib.blake2b(text.encode("utf-8"), digest_size=6).hexdigest()


def _stamp(raw):
    return str((raw or {}).get("timestamp") or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))


class CaptainsLog:
    def __init__(self, path):
        self.path = path
        self.lock = threading.RLock()
        self.data = {"schema": 2, "sessions": [], "seen": [], "imported_files": {}}
        self.load()
        self._seen_set = set(self.data.get("seen") or [])
        self._last_star_pos = None
        self._body_names = {}

    def switch(self, path):
        with self.lock:
            self.path = path
            self.data = {"schema": 2, "sessions": [], "seen": [], "imported_files": {}}
            self.load()
            self._seen_set = set(self.data.get("seen") or [])
            self._last_star_pos = None
            self._body_names = {}

    def load(self):
        if not self.path or not os.path.exists(self.path):
            return
        try:
            with open(self.path, "r", encoding="utf-8") as handle:
                loaded = json.load(handle)
            if isinstance(loaded, dict):
                self.data.update(loaded)
                if int(loaded.get("schema") or 1) < 2:
                    self.data["schema"] = 2
                    self.data["imported_files"] = {}
        except Exception:
            return
        # Logs written before 5.8.4 kept whole event keys and every jump of every session.
        self.data["seen"] = list(dict.fromkeys(_short_key(key) for key in self.data.get("seen") or []))[-MAX_SEEN:]
        self._compact()

    def _compact(self):
        """Older sessions keep their moments, not each jump and survey."""
        for session in (self.data.get("sessions") or [])[:-FULL_SESSIONS]:
            rows = session.get("highlights") or []
            if any(row.get("kind") in ROUTINE_KINDS for row in rows if isinstance(row, dict)):
                session["highlights"] = [row for row in rows if not isinstance(row, dict) or row.get("kind") not in ROUTINE_KINDS]

    def _persist_snapshot(self):
        """Produce the log payload on the persistence worker."""
        with self.lock:
            return copy.deepcopy(self.data)

    def save(self):
        try:
            # save() runs for every journal event, and copying the whole log
            # each time was wasted on all but the write that actually happens.
            persistence_queue().submit_json(
                self.path, indent=None, delay_s=1.0, source=self._persist_snapshot,
            )
        except Exception:
            pass

    def sessions(self):
        with self.lock:
            return list(reversed(self.data.get("sessions") or []))

    def _session(self, raw, create=True):
        sessions = self.data.setdefault("sessions", [])
        if sessions and not sessions[-1].get("ended"):
            return sessions[-1]
        if not create:
            return None
        session = {
            "started": _stamp(raw), "ended": None,
            "commander": raw.get("Commander") or "", "ship": raw.get("Ship_Localised") or raw.get("Ship") or "",
            "start_system": raw.get("StarSystem") or "", "end_system": raw.get("StarSystem") or "",
            "jumps": 0, "distance_ly": 0.0, "codex": 0, "bio_analyses": 0, "screenshots": 0,
            "fss_surveys": 0, "dss_maps": 0, "valuable_worlds": 0,
            "first_discoveries": 0, "rare_worlds": 0,
            "trade_bought": 0, "trade_sold": 0, "trade_profit": 0,
            "exploration_sales": 0, "biology_sales": 0, "deaths": 0, "highlights": [],
        }
        sessions.append(session)
        self.data["sessions"] = sessions[-MAX_SESSIONS:]
        self._compact()
        return session

    @staticmethod
    def _event_key(raw):
        return _short_key("|".join(str(raw.get(k) or "") for k in (
            "timestamp", "event", "StarSystem", "BodyName", "Species", "Filename", "MarketID", "Type"
        )))

    def _highlight(self, session, raw, kind, title, detail=""):
        rows = session.setdefault("highlights", [])
        rows.append({"timestamp": _stamp(raw), "kind": kind, "title": title, "detail": detail})
        session["highlights"] = rows[-MAX_HIGHLIGHTS:]

    @staticmethod
    def _star_pos(raw):
        value = (raw or {}).get("StarPos")
        if not isinstance(value, (list, tuple)) or len(value) < 3:
            return None
        try:
            return tuple(float(value[index]) for index in range(3))
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _distance(left, right):
        if not left or not right:
            return None
        return math.sqrt(sum((a - b) ** 2 for a, b in zip(left, right)))

    def _remember_scan_body(self, raw):
        address = raw.get("SystemAddress")
        body_id = raw.get("BodyID")
        body_name = raw.get("BodyName")
        if address is None or body_id is None or not body_name:
            return
        self._body_names[(str(address), str(body_id))] = str(body_name)
        while len(self._body_names) > 4096:
            self._body_names.pop(next(iter(self._body_names)))

    def process_event(self, raw, save=True, context=None):
        if not isinstance(raw, dict):
            return False
        ev = raw.get("event")
        context = context if isinstance(context, dict) else {}
        if ev == "Scan":
            self._remember_scan_body(raw)
        if ev == "Location":
            self._last_star_pos = self._star_pos(raw) or self._last_star_pos
            return False
        if ev not in TRACKED_EVENTS:
            return False
        key = self._event_key(raw)
        with self.lock:
            seen = self.data.setdefault("seen", [])
            if key in self._seen_set:
                return False
            seen.append(key)
            self._seen_set.add(key)
            if len(seen) > MAX_SEEN:
                self.data["seen"] = seen[-MAX_SEEN:]
                self._seen_set = set(self.data["seen"])

            if ev == "LoadGame":
                self._last_star_pos = None
                current = self._session(raw, create=False)
                if current:
                    current["ended"] = _stamp(raw)
                session = self._session(raw, create=True)
                self._highlight(session, raw, "SESSION", "Flight session started", session.get("ship") or "")
            else:
                session = self._session(raw, create=True)

            changed = True
            if ev in ("FSDJump", "CarrierJump"):
                system = raw.get("StarSystem") or "Unknown system"
                destination_pos = self._star_pos(raw)
                distance = None
                if ev == "FSDJump" and raw.get("JumpDist") is not None:
                    try:
                        distance = float(raw.get("JumpDist"))
                    except (TypeError, ValueError):
                        distance = None
                if distance is None:
                    distance = self._distance(self._last_star_pos, destination_pos)
                session["jumps"] += 1
                if distance is not None:
                    session["distance_ly"] = round(
                        float(session.get("distance_ly") or 0) + distance, 2
                    )
                session["end_system"] = system
                detail = f"{distance:.1f} ly" if distance is not None else "Distance unavailable"
                self._highlight(session, raw, "JUMP", f"Arrived in {system}", detail)
                self._last_star_pos = destination_pos or self._last_star_pos
            elif ev == "CodexEntry":
                name = codex_bodies.entry_name(raw) or "Codex discovery"
                session["codex"] += 1
                if is_green_giant_codex(raw):
                    # The game names a green gas giant only here (5.5.3.1).
                    session["rare_worlds"] = int(session.get("rare_worlds") or 0) + 1
                    self._highlight(session, raw, "RARE", "Green gas giant", raw.get("System") or "")
                else:
                    self._highlight(session, raw, "CODEX", name, raw.get("Category_Localised") or "")
            elif ev == "FSSAllBodiesFound":
                session["fss_surveys"] = int(session.get("fss_surveys") or 0) + 1
                count = int(raw.get("Count") or raw.get("BodyCount") or 0)
                self._highlight(
                    session, raw, "FSS", "Full spectrum survey complete",
                    f"{count} bodies" if count else "All reported bodies resolved",
                )
            elif ev == "SAAScanComplete":
                session["dss_maps"] = int(session.get("dss_maps") or 0) + 1
            elif ev == "Scan":
                planet_class = str(raw.get("PlanetClass") or "")
                terraformable = str(raw.get("TerraformState") or "") == "Terraformable"
                if unclaimed(raw):
                    session["first_discoveries"] = int(session.get("first_discoveries") or 0) + 1
                if planet_class in NOTABLE_WORLDS or terraformable:
                    session["valuable_worlds"] = int(session.get("valuable_worlds") or 0) + 1
                rare, rare_label = rarity({"planet_class": planet_class})
                if rare:
                    session["rare_worlds"] = int(session.get("rare_worlds") or 0) + 1
                    self._highlight(session, raw, "RARE", rare_label.capitalize(), raw.get("BodyName") or "")
                elif planet_class in {"Earthlike body", "Ammonia world"}:
                    self._highlight(
                        session, raw, "VALUABLE", f"{planet_class} recorded",
                        raw.get("BodyName") or "",
                    )
            elif ev == "ScanOrganic" and str(raw.get("ScanType") or "").lower() == "analyse":
                name = raw.get("Species_Localised") or raw.get("Species") or raw.get("Genus_Localised") or "Biological analysis"
                body_name = context.get("body_name") or raw.get("BodyName") or self._body_names.get((
                    str(raw.get("SystemAddress")), str(raw.get("Body")),
                ), "")
                session["bio_analyses"] += 1
                self._highlight(session, raw, "BIO", name, body_name)
            elif ev == "Screenshot":
                session["screenshots"] += 1
                detail = raw.get("Body") or raw.get("System") or raw.get("Filename") or ""
                self._highlight(session, raw, "PHOTO", "Screenshot captured", detail)
            elif ev == "MarketBuy":
                session["trade_bought"] += int(raw.get("TotalCost") or 0)
            elif ev == "MarketSell":
                sale = int(raw.get("TotalSale") or 0)
                cost = int(raw.get("AvgPricePaid") or 0) * int(raw.get("Count") or 0)
                session["trade_sold"] += sale
                session["trade_profit"] += sale - cost
            elif ev in ("SellExplorationData", "MultiSellExplorationData"):
                value = int(raw.get("TotalEarnings") or raw.get("TotalSale") or 0)
                session["exploration_sales"] += value
                self._highlight(session, raw, "SALE", "Exploration data sold", f"{value:,} cr")
            elif ev == "SellOrganicData":
                value = int(raw.get("TotalEarnings") or 0)
                if not value:
                    value = sum(int(row.get("Value") or 0) + int(row.get("Bonus") or 0) for row in (raw.get("BioData") or []))
                session["biology_sales"] += value
                self._highlight(session, raw, "SALE", "Biological data sold", f"{value:,} cr")
            elif ev == "Died":
                session["deaths"] += 1
                self._highlight(session, raw, "LOSS", "Ship destroyed")
            elif ev == "Shutdown":
                session["ended"] = _stamp(raw)
                detail = (
                    f"{session.get('jumps', 0)} jumps · {float(session.get('distance_ly') or 0):.1f} ly · "
                    f"FSS {session.get('fss_surveys', 0)} · DSS {session.get('dss_maps', 0)} · "
                    f"BIO {session.get('bio_analyses', 0)}"
                )
                self._highlight(session, raw, "DEBRIEF", "Flight session ended", detail)
            elif ev not in ("LoadGame",):
                changed = False

            if save and changed:
                self.save()
            return changed

    def add_manual_highlight(self, kind, title, detail=""):
        """Add a deliberate commander action without fabricating a journal event."""
        raw = {"timestamp": _stamp({}), "event": "VoidCompassNote"}
        with self.lock:
            session = self._session(raw, create=True)
            self._highlight(session, raw, str(kind or "NOTE"), str(title or "Log note"), str(detail or ""))
            self.save()
        return True

    @staticmethod
    def _commander_matches(raw, commander=None, fid=None):
        expected_name = str(commander or "").strip().casefold()
        expected_fid = str(fid or "").strip().casefold()
        actual_name = str(
            raw.get("Commander") or raw.get("Name") or raw.get("commander") or raw.get("name") or ""
        ).strip().casefold()
        actual_fid = str(raw.get("FID") or raw.get("fid") or "").strip().casefold()
        if expected_fid and actual_fid:
            # A commander renamed in game keeps their Frontier ID.
            return actual_fid == expected_fid
        if expected_name and actual_name != expected_name:
            return False
        return bool(actual_name or actual_fid)

    def import_journals(self, journal_path, commander=None, fid=None):
        if not journal_path or not os.path.isdir(journal_path):
            return 0
        count = 0
        rebuilt = CaptainsLog("")
        files = sorted((
            os.path.join(journal_path, name) for name in os.listdir(journal_path)
            if name.startswith("Journal.") and name.endswith(".log")
        ), key=journal_sort_key)
        imported = self.data.setdefault("imported_files", {})
        for path in files:
            try:
                signature = f"{os.path.getsize(path)}:{int(os.path.getmtime(path))}"
            except OSError:
                signature = ""
            name = os.path.basename(path)
            if signature and imported.get(name) == signature:
                continue
            try:
                active_commander = not bool(commander or fid)
                with open(path, "r", encoding="utf-8", errors="ignore") as handle:
                    for line in handle:
                        try:
                            raw = json.loads(line)
                            if raw.get("event") in ("Commander", "LoadGame"):
                                active_commander = self._commander_matches(raw, commander, fid)
                            if active_commander and rebuilt.process_event(raw, save=False):
                                count += 1
                        except Exception:
                            continue
            except Exception:
                continue
            if signature:
                imported[name] = signature
        with self.lock:
            # Parsing happens in an isolated model so live journal callbacks can
            # continue safely while history is imported. Live sessions win when
            # both sources contain the same LoadGame timestamp.
            merged = {
                str(row.get("started") or ""): row
                for row in rebuilt.data.get("sessions") or []
            }
            for current in self.data.get("sessions") or []:
                key = str(current.get("started") or "")
                combined = dict(merged.get(key) or {})
                rebuilt_highlights = list(combined.get("highlights") or [])
                combined.update(current)
                highlights = rebuilt_highlights + list(current.get("highlights") or [])
                unique = {}
                for row in highlights:
                    if not isinstance(row, dict):
                        continue
                    identity = (
                        row.get("timestamp"), row.get("kind"),
                        row.get("title"), row.get("detail"),
                    )
                    unique[identity] = row
                combined["highlights"] = list(unique.values())[-MAX_HIGHLIGHTS:]
                merged[key] = combined
            self.data["sessions"] = sorted(
                merged.values(), key=lambda row: str(row.get("started") or "")
            )[-MAX_SESSIONS:]
            self.data["seen"] = list(dict.fromkeys(
                (rebuilt.data.get("seen") or []) + (self.data.get("seen") or [])
            ))[-MAX_SEEN:]
            self._compact()
            self._seen_set = set(self.data["seen"])
            # Keep every journal read (see deep_survey's LIMITS): at 400 the
            # oldest files were read again at every start.
            self.data["imported_files"] = dict(list(imported.items())[-10000:])
            self.data["schema"] = 2
            self.save()
        return count

    @staticmethod
    def markdown(session):
        if not session:
            return ""
        lines = [
            f"# Captain's Log — {session.get('started', '')[:10]}", "",
            f"- Route: {session.get('start_system') or 'Unknown'} → {session.get('end_system') or 'Unknown'}",
            f"- Jumps: {session.get('jumps', 0)} ({float(session.get('distance_ly') or 0):.1f} ly)",
            f"- Discoveries: {session.get('codex', 0)} Codex, {session.get('bio_analyses', 0)} biological analyses",
            f"- Survey: {session.get('fss_surveys', 0)} complete FSS, {session.get('dss_maps', 0)} DSS maps, {session.get('valuable_worlds', 0)} notable worlds",
            f"- Firsts: {session.get('first_discoveries', 0)} bodies reported as undiscovered",
            f"- Sales: {int(session.get('exploration_sales') or 0):,} cr exploration, {int(session.get('biology_sales') or 0):,} cr biology",
            "", "## Chronicle", "",
        ]
        for row in session.get("highlights") or []:
            suffix = f" — {row.get('detail')}" if row.get("detail") else ""
            lines.append(f"- {row.get('timestamp', '')[11:19]} [{row.get('kind')}] {row.get('title')}{suffix}")
        return "\n".join(lines)
