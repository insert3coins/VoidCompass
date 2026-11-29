"""The Games page's cabinets (5.6.3): a card per game under web/games, each
played in the deck (the scores: feature.py).

A game is a folder holding a game.json (its card's words) and the page it
plays in. Its card picture, when there is one, is assets/gamecards/<id>.*,
a screenshot of the game taken by tools/game_cards.py.

A game can be told what the journal knows (its "live" data): Touchdown and
Scarab Patrol the gravity of the world you're at.
"""

from __future__ import annotations

import json
import re

from voidcompass.core.paths import resource_path

GAMES_FILE = "games.json"
CARD_TYPES = (".webp", ".png", ".jpg", ".jpeg")
# What the card pictures are drawn at: 8:9, an arcade screen's shape, shown
# filling the card.
CARD_SIZE = (1200, 1350)
KEEP_RUNS = 10
GAME_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")


def games_root():
    return resource_path("web", "games")


def cards_root():
    return resource_path("assets", "gamecards")


def text(value, limit):
    return " ".join(str(value or "").split())[:limit]


def whole(value, low=0, high=10 ** 9):
    try:
        number = int(float(value))
    except (TypeError, ValueError):
        return low
    return max(low, min(high, number))


def card_picture(game_id, folder=None):
    folder = folder or cards_root()
    for suffix in CARD_TYPES:
        if (folder / f"{game_id}{suffix}").is_file():
            return f"{game_id}{suffix}"
    return ""


def read_games(root=None, cards=None):
    """Every arcade cabinet, A to Z. Companions use their own workspace."""
    root = root or games_root()
    games = []
    try:
        folders = sorted(path for path in root.iterdir() if path.is_dir())
    except OSError:
        return games
    for folder in folders:
        game_id = folder.name.casefold()
        if not GAME_ID.match(game_id):
            continue
        try:
            manifest = json.loads((folder / "game.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(manifest, dict):
            continue
        # Companion experiences have their own Cockpit workspace, not an
        # arcade card. Keep the manifest entry point for direct compatibility.
        if manifest.get("catalog", True) is False:
            continue
        entry = str(manifest.get("entry") or "index.html")
        if "/" in entry or "\\" in entry or entry.startswith(".") or not (folder / entry).is_file():
            continue
        controls = [[text(pair[0], 24), text(pair[1], 60)] for pair in manifest.get("controls") or []
                    if isinstance(pair, (list, tuple)) and len(pair) == 2]
        picture = card_picture(game_id, cards)
        games.append({
            "id": game_id,
            "title": text(manifest.get("title") or game_id, 40),
            "tagline": text(manifest.get("tagline"), 200),
            "description": text(manifest.get("description"), 600),
            "genre": text(manifest.get("genre"), 30),
            "stage": text(manifest.get("stage") or "wave", 12).upper(),
            "players": text(manifest.get("players") or "1 player", 20),
            # Keys only or mouse only, chosen on the page (a game built on clicks says no).
            "input_modes": manifest.get("input_modes") is not False,
            "controls": controls[:8],
            "accent": text(manifest.get("accent"), 9) if re.match(r"^#[0-9a-fA-F]{6}$", str(manifest.get("accent") or "")) else "",
            "entry": f"/games/{game_id}/{entry}",
            "card": f"/gamecards/{picture}" if picture else "",
            "card_name": f"{game_id}.png",
        })
    games.sort(key=lambda game: game["title"].casefold())
    return games
