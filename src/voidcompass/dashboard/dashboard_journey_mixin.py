"""Your journey, told back (5.5.10), for MainDashboard: the Flight Recorder,
and the music diary. (Void Wrapped, told from here until 5.8.7, is an example
plugin now: it reads a year through the Local API.)

The heavy reading (a year of scanned bodies and journal events) happens off
the app's loop, and the answers are kept until something they're made from
changes. The deck asks for the big pieces by name through the dashboard
server's /api/data/ route; its snapshot carries only what each page shows
at rest.
"""
from __future__ import annotations

from datetime import datetime
import json
import logging
import sqlite3
import time

from voidcompass.core.config import get_profile_file
from voidcompass.core.discovery import own_mapping
from voidcompass.core.platform_support import application_dir
from voidcompass.exploration.flight_recorder import recorder_sessions, tape
from voidcompass.overlays import watcher_mind
from voidcompass.features.registry import EMPTY as NO_FEATURES

WRAPPED_FOLDER = "wrapped"
# A year's scanned bodies are read at most this many rows deep.
YEAR_BODY_ROWS = 400_000


def scan_body(system, payload, saved):
    """One scanned body from the scan record, as a year's story reads it; None when it can't be read. When it was
    scanned is its journal time where it has one, else when it was saved."""
    try:
        item = json.loads(payload)
    except (TypeError, ValueError):
        return None
    when = None
    stamp = item.get("scan_timestamp")
    if stamp:
        try:
            when = datetime.fromisoformat(str(stamp).replace("Z", "+00:00")).timestamp()
        except ValueError:
            when = None
    when = when if when is not None else float(saved or 0)
    return {
        "system": system, "name": item.get("name") or "", "full_name": item.get("full_name") or item.get("name") or "",
        "class": item.get("class") or "", "planet_class": item.get("planet_class") or "",
        "star_type": item.get("star_type") or "", "is_star": bool(item.get("is_star")),
        "was_discovered": item.get("was_discovered"), "dss_complete": own_mapping(item),
        "first_footfall": bool(item.get("first_footfall")), "terraformable": bool(item.get("terraformable")),
        "green_giant": bool(item.get("green_giant")), "reward": int(item.get("reward") or 0),
        "dss_reward": int(item.get("dss_reward") or 0), "when": when,
    }


class _NoMusic:
    """The music diary when there's no Music feature: nothing played."""
    revision = 0

    @staticmethod
    def between(start, end):
        return []

    @staticmethod
    def playing_at(moment):
        return None


_NO_MUSIC = _NoMusic()


class DashboardJourneyMixin:
    features = NO_FEATURES

    # -- the music diary (the Music feature's) -----------------------------------
    def music_diary(self):
        music = self.features.get("music")
        return music.diary() if music is not None else _NO_MUSIC

    # -- shared readers ------------------------------------------------------------
    def _journey_rows(self):
        history = getattr(self, "travel_history", None)
        if history is None:
            return []
        with history.lock:
            return list(history.rows)

    def _journey_sessions(self):
        log = getattr(self, "captains_log", None)
        try:
            return list(log.sessions()) if log is not None else []
        except Exception:
            return []

    def _journey_postcards(self):
        album = getattr(self.features.get("keepsakes"), "postcard_album", None)
        try:
            return album().rows() if callable(album) else []
        except Exception:
            return []

    def _journey_bodies(self, start, end, firsts_only=False, limit=YEAR_BODY_ROWS):
        """Bodies scanned from ``start`` to ``end`` (unix times), from the scan
        record: when each was scanned is its journal time where it has one."""
        conn = getattr(self, "conn", None)
        lock = getattr(self, "db_lock", None)
        if conn is None or lock is None:
            return []
        out = []
        with lock:
            try:
                cursor = conn.execute("SELECT system_name, data_json, ts FROM scan_hud_items WHERE ts >= ? LIMIT ?",
                                      (int(start) - 86400, int(limit)))
                rows = cursor.fetchall()
            except sqlite3.Error as exc:
                logging.debug("Scanned bodies not read: %s", exc)
                return []
        for system, payload, saved in rows:
            body = scan_body(system, payload, saved)
            if body is None or not start <= body["when"] < end:
                continue
            if firsts_only and body["was_discovered"] is not False and not body["first_footfall"]:
                continue
            out.append(body)
        return out

    # -- the wrapped folder: the Watcher's book is saved there (Void Wrapped kept its cards there until 5.8.7) ----------
    def wrapped_folder(self):
        return str(application_dir() / WRAPPED_FOLDER)

    # -- The Flight Recorder ------------------------------------------------------------------
    def _recorder_data(self, query):
        """For the Galactic Atlas: the sessions it can play, or one's tape."""
        wanted = str((query or {}).get("id") or "")
        sessions = self._journey_sessions()
        if not wanted:
            return {"sessions": recorder_sessions(sessions, rows=self._journey_rows())}
        if wanted.startswith("expedition:"):
            # 5.6.1: a whole expedition, played as one long session.
            manager = getattr(self, "expedition_manager", None)
            expedition = manager.get(wanted.split(":", 1)[1]) if manager is not None else None
            session = {"started": expedition.get("started"), "ended": expedition.get("ended"),
                       "jumps": int((expedition.get("stats") or {}).get("jumps") or 0),
                       "highlights": [{"kind": row.get("kind"), "title": row.get("title"), "detail": row.get("detail"),
                                       "timestamp": row.get("timestamp")} for row in expedition.get("events") or ()
                                      if row.get("kind") not in {"JUMP", "SESSION"}]} if expedition else None
        else:
            session = next((row for row in sessions if str(row.get("started") or "") == wanted), None)
        if session is None:
            return None
        cached = getattr(self, "_recorder_cache", None)
        key = (wanted, str(session.get("ended")), int(session.get("jumps") or 0), len(session.get("highlights") or ()))
        if cached and cached[0] == key:
            return cached[1]
        from voidcompass.exploration.flight_recorder import epoch
        start = epoch(session.get("started")) or 0.0
        end = epoch(session.get("ended")) or time.time()
        finds = []
        deep = getattr(self, "deep_survey", None)
        if deep is not None and hasattr(deep, "discovery_state"):
            try:
                finds = deep.discovery_state(1200)
            except Exception:
                finds = []
        bodies = []
        for body in self._journey_bodies(start, end + 60, firsts_only=True, limit=60_000):
            kind = "footfall" if body["first_footfall"] and body["was_discovered"] is not False else "first"
            bodies.append({"name": body["full_name"] or body["name"], "when": body["when"], "kind": kind,
                           "value": body["dss_reward"] or body["reward"]})
        music = self.music_diary().between(start - 1800, end)
        playing = self.music_diary().playing_at(start)
        if playing and (not music or music[0] != playing) and start - float(playing[0]) < 1800:
            music = [playing] + [row for row in music if row != playing]
        config = getattr(self, "config", None) or {}
        recorded = tape(session, self._journey_rows(), finds, self._journey_postcards(), music, bodies,
                        watcher_mind.personality(config))
        self._recorder_cache = (key, recorded)
        return recorded

    def _recorder_open(self, session_id):
        """WATCH AGAIN on a flight log: the Atlas opens the recorder on it."""
        previous = getattr(self, "_recorder_request", None) or {"seq": 0}
        self._recorder_request = {"seq": int(previous.get("seq") or 0) + 1, "id": str(session_id or "")[:40],
                                  "at": time.time()}
        refresh = getattr(getattr(self, "atlas", None), "refresh", None)
        if callable(refresh):
            refresh()
        request = getattr(self, "_request_html_dashboard_page", None)
        return bool(request("map")) if callable(request) else True

    def _recorder_music(self, payload):
        """The night's music, played again while the recorder plays."""
        operation = str((payload or {}).get("op") or "")
        if operation == "queue":
            tracks = [str(track)[:16] for track in list((payload or {}).get("tracks") or [])[:200] if track]
            music = self.features.get("music")
            if music is None or not music.queue(tracks):
                return False
        elif operation == "pause":
            music = self.features.get("music")
            if music is None or not music.remote("pause"):
                return False
        else:
            return False
        return True

    # -- the deck's /api/data/ route ------------------------------------------------------------------
    def _html_data(self, name, query):
        """Answers the deck asks for by name (on the dashboard server's
        thread): (content type, bytes) or None."""
        query = query or {}
        if name == "recorder":
            answer = self._recorder_data(query)
            return self._json_answer(answer) if answer is not None else None
        if name == "sequence-recording":
            return self._json_answer(self._ship_recorder_state())
        if name == "companion-live":
            return self._json_answer(self._watcher_live_levels(query))
        if name == "deck-sound":
            # Your own file for one of the deck's sounds (core/deck_sounds).
            from voidcompass.core import deck_sounds
            return deck_sounds.read(query.get("cue"))
        if name == "controllers":
            # Settings › Hotkeys' live readout (5.7.3): the controllers seen, and what's held.
            return self._json_answer(self._controller_live())
        if name in ("listen", "listen-test"):
            # Talking to the Watcher (5.7.1): the level meter, and the mic test to hear back.
            return self._watcher_listen_data(name)
        if name.startswith("helm-"):
            # Helm's tables and the capture dialog (5.8.6).
            answer = self._helm_data(name, query)
            return self._json_answer(answer) if answer is not None else None
        if name.startswith("materials-"):
            # The Materials page's tables (5.8.4).
            materials = self.features.get("materials")
            answer = materials._materials_data(name, query) if materials is not None else None
            return self._json_answer(answer) if answer is not None else None
        # The features' own (5.8.7): e.g. Ship Biographies' ships.
        answer = self.features.data(name, query)
        if isinstance(answer, tuple) and len(answer) == 2 and isinstance(answer[1], bytes):
            return answer                       # a picture: (its type, its bytes)
        if answer is not None:
            return self._json_answer(answer)
        # Explore & Survey, CMDR and History's tables (5.7.8).
        survey = getattr(self, "_survey_data", None)
        answer = survey(name, query) if callable(survey) else None
        return self._json_answer(answer) if answer is not None else None

    # -- the Local API (5.5.10) -------------------------------------------------------------------------
    def api_recorder_sessions(self):
        return {"sessions": recorder_sessions(self._journey_sessions(), rows=self._journey_rows())}

    def api_recorder_tape(self, session):
        from voidcompass.services.local_api import ApiError
        if not session:
            raise ApiError(400, "Say which session: ?session=<its start time>, from /api/v1/recorder")
        recorded = self._recorder_data({"id": session})
        if recorded is None:
            raise ApiError(404, f"No session started at {session}")
        return recorded

    @staticmethod
    def _json_answer(value):
        return "application/json; charset=utf-8", json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
