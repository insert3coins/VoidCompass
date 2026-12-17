"""The ships' portraits (assets/images/ships), by the journal's name for a ship or its own: plugins draw the ship you fly with them
(/__void/ships/, plugins/server.py)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
import re


def _squash(text):
    return re.sub(r"[^a-z0-9]", "", str(text or "").casefold())


@lru_cache(maxsize=4)
def _pictures(folder):
    try:
        return {_squash(path.stem): path.name for path in Path(folder).glob("*.png")}
    except OSError:
        return {}


def ship_picture(wanted, folder):
    """The portrait's file name for a ship's journal symbol (krait_mkii) or its name (Krait Mk II), or "". Names are
    matched squashed (letters and digits, any case), so "Type-8 Transporter", "type8transporter" and the file
    "Type-8 Transporter.png" meet; the journal's own names go through SHIP_NAMES (type9military: Type 10 Defender)."""
    from voidcompass.core.ship_names import SHIP_NAMES
    key = _squash(wanted)
    if not key:
        return ""
    pictures = _pictures(str(folder))
    return pictures.get(_squash(SHIP_NAMES.get(key, ""))) or pictures.get(key) or ""
