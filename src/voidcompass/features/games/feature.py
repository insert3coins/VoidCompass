"""The Games page (5.6.3; a feature of its own since 5.8.7): the cabinets and
the best runs, kept per commander."""

from __future__ import annotations

import json
import logging
import os
import time

from voidcompass.features.base import Feature
from voidcompass.features.games import library
from voidcompass.features.games.library import GAME_ID, KEEP_RUNS, text, whole


class GamesFeature(Feature):
    id = "games"
    title = "Games"
    page = "games"

    def __init__(self, core):
        super().__init__(core)
        self._cache = None

    # -- the scores ---------------------------------------------------------------------
    def path(self):
        return self.core.profile_file(library.GAMES_FILE)

    def scores(self):
        path = self.path()
        if self._cache and self._cache[0] == path:
            return self._cache[1]
        try:
            with open(path, encoding="utf-8") as handle:
                scores = json.load(handle)
        except (OSError, ValueError):
            scores = {}
        if not isinstance(scores, dict):
            scores = {}
        self._cache = (path, scores)
        return scores

    def save(self, scores):
        path = self.path()
        temp = f"{path}.tmp"
        try:
            with open(temp, "w", encoding="utf-8") as handle:
                json.dump(scores, handle, separators=(",", ":"))
            os.replace(temp, path)
        except OSError as exc:
            logging.warning("Could not save game scores: %s", exc)
            return False
        self._cache = (path, scores)
        return True

    # -- the page -----------------------------------------------------------------------
    def workspace(self):
        scores = self.scores()
        games = []
        for game in library.read_games():
            record = scores.get(game["id"]) if isinstance(scores.get(game["id"]), dict) else {}
            runs = [run for run in record.get("runs") or [] if isinstance(run, dict)]
            games.append({**game, "best": runs[0] if runs else None, "runs": runs[:KEEP_RUNS],
                          "played": whole(record.get("played")), "last": whole(record.get("last")),
                          "live": self.live(game["id"])})
        return {"games": games, "card_size": list(library.CARD_SIZE), "card_folder": str(library.cards_root())}

    def live(self, game_id):
        if game_id in {"touchdown", "scarab-patrol"}:
            return self.gravity()
        return None

    def gravity(self):
        """The world you're at, for Touchdown and Scarab Patrol: its name and surface gravity."""
        here = self.core.here()
        gravity = here["gravity_g"]
        if gravity is None or not 0 < gravity < 50:
            return None
        return {"body": text(here["body"], 60), "gravity": round(gravity, 2)}

    def command(self, operation, payload):
        game_id = str(payload.get("game") or "").casefold()
        if operation != "score" or not GAME_ID.match(game_id):
            return False
        if game_id not in {game["id"] for game in library.read_games()}:
            return False
        run = {
            "score": whole(payload.get("score"), 0, 99_999_999),
            "wave": whole(payload.get("wave") if payload.get("wave") is not None else payload.get("level"), 0, 9999),
            "accuracy": whole(payload.get("accuracy"), 0, 100),
            "rank": text(payload.get("rank"), 24),
            "at": int(time.time()),
        }
        scores = dict(self.scores())
        record = dict(scores.get(game_id) or {})
        runs = [entry for entry in record.get("runs") or [] if isinstance(entry, dict)]
        if run["score"] > 0:
            runs.append(run)
        runs.sort(key=lambda entry: (-whole(entry.get("score")), whole(entry.get("at"))))
        record.update(runs=runs[:KEEP_RUNS], played=whole(record.get("played")) + 1, last=run["at"])
        scores[game_id] = record
        saved = self.save(scores)
        self.core.publish()
        return saved
