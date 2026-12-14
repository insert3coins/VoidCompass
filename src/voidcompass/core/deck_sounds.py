"""The deck's sounds (Settings › Appearance, off by default): which journal moments get a cue, and the commander's own
sound files. The page makes every sound itself. A file in the sounds folder beside the app, named for its cue
(jump.mp3, alert.wav...), plays instead of the made one. No sound files ship with the app."""
from __future__ import annotations

import time
from pathlib import Path

from voidcompass.core.diagnostic_logs import application_base_dir
from voidcompass.core.discovery import our_first
from voidcompass.core.jump_countdown import COUNTDOWN_S

CUES = ("click", "lock", "alert", "fsd_charge", "jump", "fsd_exit", "discovery", "bio", "guardian_signal", "xeno_detected",
        "new_year")
# What each cue is for, in Settings.
CUE_NAMES = {"click": "Button click", "lock": "Target lock", "alert": "Danger", "fsd_charge": "FSD charging",
             "jump": "Jump", "fsd_exit": "Arrival", "discovery": "First discovery", "bio": "Bio signals",
             "guardian_signal": "Guardian signal", "xeno_detected": "Thargoid signal",
             # 5.9.1: midnight at the turn of the year, with the crew gathered (The Turn of the Year).
             "new_year": "New year"}
EXTENSIONS = (".mp3", ".wav", ".ogg")
TYPES = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg"}
MAX_BYTES = 4 * 1024 * 1024
FOLDER = "sounds"

# 5.9.1: a cue that belongs to a later moment than its event, in seconds. The jump is as the ship leaves, at the end of
# the game's countdown, which StartJump begins.
LATER = {"jump": COUNTDOWN_S}

_ALERT = {"Interdicted", "UnderAttack", "HeatWarning", "HeatDamage", "HullDamage", "CockpitBreached", "SystemsShutdown"}
# Worth a sound when they're yours first: the rest of a new system's worlds would be one cue after another.
_RARE = {"earthlike body", "water world", "ammonia world"}


def _words(raw, *keys):
    return " ".join(str(raw.get(key) or "") for key in keys).casefold()


def _alien(text):
    """guardian_signal or xeno_detected for a signal's or a Codex entry's words, else ""."""
    if "guardian" in text:
        return "guardian_signal"
    if "thargoid" in text or "nonhuman" in text or "titan" in text:
        return "xeno_detected"
    return ""


def cue(event, raw):
    """The cue a journal event gets, or ""."""
    raw = raw if isinstance(raw, dict) else {}
    if event == "StartJump":
        return "jump" if raw.get("JumpType") == "Hyperspace" else ""
    if event == "FSDJump":
        return "fsd_exit"
    if event in _ALERT:
        return "alert"
    if event == "ShieldState":
        return "" if raw.get("ShieldsUp") else "alert"
    if event == "ShipTargeted":
        # Locking on is ScanStage 0 (or none); the scan's later stages are the same target.
        return "lock" if raw.get("TargetLocked") and not raw.get("ScanStage") else ""
    if event in ("FSSSignalDiscovered", "USSDrop"):
        return _alien(_words(raw, "SignalName", "SignalName_Localised", "SignalType", "USSType", "USSType_Localised"))
    if event in ("FSSBodySignals", "SAASignalsFound"):
        kinds = " ".join(_words(row, "Type", "Type_Localised") for row in raw.get("Signals") or () if isinstance(row, dict))
        # After a mapping, SAASignalsFound names the same life again: only the FSS's first word of it is a cue.
        return _alien(kinds) or ("bio" if "biological" in kinds and event == "FSSBodySignals" else "")
    if event == "ScanOrganic":
        return "bio" if raw.get("ScanType") == "Analyse" else ""
    if event == "CodexEntry":
        return _alien(_words(raw, "SubCategory", "SubCategory_Localised", "Category")) or (
            "discovery" if raw.get("IsNewEntry") else "")
    if event == "Scan" and raw.get("PlanetClass") and str(raw["PlanetClass"]).casefold() in _RARE and our_first(raw):
        return "discovery"
    return ""


def later(name):
    """How long after its event a cue plays (0: at once)."""
    return LATER.get(name, 0.0)


def folder():
    return application_base_dir() / FOLDER


def _found(where):
    """{cue: (path, stamp)} for the files in the folder named for a cue."""
    out = {}
    try:
        entries = sorted(Path(where).iterdir()) if Path(where).is_dir() else []
    except OSError:
        return out
    for path in entries:
        name, suffix = path.stem.casefold(), path.suffix.casefold()
        if name in CUES and suffix in EXTENSIONS and name not in out:
            try:
                stat = path.stat()
            except OSError:
                continue
            if 0 < stat.st_size <= MAX_BYTES:
                out[name] = (path, int(stat.st_mtime))
    return out


_CACHE = {"at": 0.0, "where": None, "files": {}}


def files(where=None, ttl=10.0):
    """{cue: stamp} for the commander's own sounds (looked at once every ten seconds at most)."""
    where = Path(where) if where is not None else folder()
    if _CACHE["where"] != where or time.monotonic() - _CACHE["at"] > ttl:
        _CACHE.update(at=time.monotonic(), where=where, files=_found(where))
    return {name: stamp for name, (_, stamp) in _CACHE["files"].items()}


def read(name, where=None):
    """(content type, bytes) of the commander's own sound for this cue, or None."""
    found = _found(Path(where) if where is not None else folder()).get(str(name or "").casefold())
    if not found:
        return None
    try:
        payload = found[0].read_bytes()
    except OSError:
        return None
    return (TYPES[found[0].suffix.casefold()], payload) if len(payload) <= MAX_BYTES else None
