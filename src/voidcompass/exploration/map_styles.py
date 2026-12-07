"""The Galactic Atlas's styles (5.8.8): Standard, or Paper (the galaxy as a pop-up paper chart). The commander's choice
is kept with the Atlas's view (explore_map_view_state, per profile) and the Galaxy Minimap wears the same one. And the
ship you fly as the maps show it: its names, its jump range and its portrait."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
import re

MAP_STYLES = ("standard", "paper")
PAPER_DETAILS = ("Fine", "Balanced", "Light")
PAPER_DEFAULTS = {"detail": "Balanced", "thread": True, "sounds": True, "rest": True}


def normal_style(value):
    style = str(value or "").strip().casefold()
    return style if style in MAP_STYLES else MAP_STYLES[0]


def map_style(config):
    """The style this commander chose on the Galactic Atlas."""
    state = (config or {}).get("explore_map_view_state")
    return normal_style(state.get("style") if isinstance(state, dict) else None)


def paper_options(value):
    """The Paper style's own options: how much stands on the chart, your travels in thread, its sounds, and resting
    when left alone."""
    value = value if isinstance(value, dict) else {}
    detail = str(value.get("detail") or "")
    return {"detail": detail if detail in PAPER_DETAILS else PAPER_DEFAULTS["detail"],
            **{key: value.get(key) is not False for key in ("thread", "sounds", "rest")}}


def _squash(text):
    return re.sub(r"[^a-z0-9]", "", str(text or "").casefold())


@lru_cache(maxsize=4)
def _pictures(folder):
    try:
        return {_squash(path.stem): path.name for path in Path(folder).glob("*.png")}
    except OSError:
        return {}


def ships_folder():
    from voidcompass.core.paths import resource_path
    return resource_path("assets", "images", "ships")


def ship_picture(wanted, folder=None):
    """The portrait's file name for a ship's journal symbol (krait_mkii) or its name (Krait Mk II), or "". Names are
    matched squashed (letters and digits, any case), so "Type-8 Transporter", "type8transporter" and the file
    "Type-8 Transporter.png" meet; the journal's own names go through SHIP_NAMES (type9military: Type 10 Defender)."""
    from voidcompass.core.ship_names import SHIP_NAMES
    key = _squash(wanted)
    if not key:
        return ""
    pictures = _pictures(str(folder or ships_folder()))
    return pictures.get(_squash(SHIP_NAMES.get(key, ""))) or pictures.get(key) or ""


def ship_on_map(app):
    """The ship you fly, for the maps: {symbol, type, name, id, range, picture}, or None before the journal has said.
    A swap names only the ship's type: until its next Loadout, its own name and jump range come from the last Loadout
    kept for it (or its row in your stored ships)."""
    from voidcompass.core.ship_names import SHIP_NAMES
    ship = getattr(app, "cmdr_ship", None)
    ship = ship if isinstance(ship, dict) else {}
    symbol = str(ship.get("ship") or "")
    if not symbol:
        return None
    ship_id = ship.get("ship_id")
    name = str(ship.get("ship_name") or "")
    jump = ship.get("max_jump_range")
    if ship_id is not None and (not name or not jump):
        state = getattr(app, "companion_state", None)
        state = state if isinstance(state, dict) else {}
        kept = (state.get("fleet_loadouts") or {}).get(str(ship_id)) or {}
        stored = state.get("stored_ships") or {}
        rows = [row for key in ("here", "remote") for row in (stored.get(key) or []) if isinstance(row, dict)] \
            if isinstance(stored, dict) else []
        row = next((row for row in rows if str(row.get("ship_id")) == str(ship_id)), {})
        name = name or str(kept.get("ShipName") or row.get("name") or "")
        jump = jump or kept.get("MaxJumpRange")
    try:
        jump = round(float(jump), 2) if jump else None
    except (TypeError, ValueError):
        jump = None
    kind = str(ship.get("ship_localised") or "") or SHIP_NAMES.get(_squash(symbol), "")
    return {"symbol": symbol[:60], "type": kind[:60], "name": name[:60], "id": ship_id if isinstance(ship_id, (int, str)) else None,
            "range": jump, "picture": ship_picture(symbol) or ship_picture(kind)}
