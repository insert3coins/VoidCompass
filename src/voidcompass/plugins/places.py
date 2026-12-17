"""Notes on places from plugins (5.8.7): a line of text about a system or a body, shown where Void Compass
already shows that place, in its own look: the Jump Info overlay for the system you're jumping to, Explore for
the system you're in, the Navigation HUD's survey and the System Map for a body, and the Local API (/plugins/places).
A note with the system's coordinates is also a marker on the Galactic Atlas and the galaxy minimap.

A plugin sets its notes while it runs (vc.places.note); they go with it when it's turned off. Text only: Void
Compass's own overlays never run a plugin's code.
"""
from __future__ import annotations

import threading

MAX_NOTES = 500           # for each plugin
MAX_TEXT = 240
MAX_LABEL = 32
_LOCK = threading.Lock()
_NOTES = {}               # plugin id -> {note id: note}
_REVISION = [0]
# By system and by body, rebuilt when the notes change: the survey and the System Map ask for every body.
_INDEX = {"revision": -1, "systems": {}, "bodies": {}}


def _key(value):
    return " ".join(str(value or "").split()).casefold()


def _coords(value):
    """[x, y, z] in light years, or None."""
    try:
        point = [float(item) for item in value][:3] if isinstance(value, (list, tuple)) else None
    except (TypeError, ValueError):
        return None
    return point if point and len(point) == 3 and all(abs(item) < 1e6 for item in point) else None


def note(plugin_id, by, accent, note_id, system, body="", text="", label="", coords=None):
    """Sets (or replaces) one of a plugin's notes. Returns it, or raises ValueError."""
    system, body = " ".join(str(system or "").split())[:80], " ".join(str(body or "").split())[:80]
    text = " ".join(str(text or "").split())[:MAX_TEXT]
    if not system or not text:
        raise ValueError("A note needs a system and some text")
    label = " ".join(str(label or "").split())[:MAX_LABEL] or (text if len(text) <= MAX_LABEL else text[:MAX_LABEL - 1].rstrip() + "…")
    row = {"id": str(note_id or f"{_key(system)}|{_key(body)}")[:80], "system": system, "body": body, "text": text,
           "label": label, "by": str(by or plugin_id)[:60], "plugin": plugin_id, "accent": str(accent or ""),
           "coords": _coords(coords)}
    with _LOCK:
        notes = _NOTES.setdefault(plugin_id, {})
        if row["id"] not in notes and len(notes) >= MAX_NOTES:
            raise ValueError(f"A plugin keeps at most {MAX_NOTES} notes on places")
        notes[row["id"]] = row
        _REVISION[0] += 1
    return dict(row)


def replace(plugin_id, by, accent, rows):
    """All of a plugin's notes at once (the ones it had go): how many it now has. Bad rows are left out."""
    kept = {}
    for row in list(rows or ())[:MAX_NOTES]:
        if not isinstance(row, dict):
            continue
        system = " ".join(str(row.get("system") or "").split())[:80]
        body = " ".join(str(row.get("body") or "").split())[:80]
        text = " ".join(str(row.get("text") or "").split())[:MAX_TEXT]
        if not system or not text:
            continue
        label = " ".join(str(row.get("label") or "").split())[:MAX_LABEL] or (text if len(text) <= MAX_LABEL else text[:MAX_LABEL - 1].rstrip() + "…")
        note_id = str(row.get("id") or f"{_key(system)}|{_key(body)}|{len(kept)}")[:80]
        kept[note_id] = {"id": note_id, "system": system, "body": body, "text": text, "label": label,
                         "by": str(by or plugin_id)[:60], "plugin": plugin_id, "accent": str(accent or ""),
                         "coords": _coords(row.get("coords"))}
    with _LOCK:
        if _NOTES.get(plugin_id) != kept:
            _NOTES[plugin_id] = kept
            _REVISION[0] += 1
    return len(kept)


def clear(plugin_id, note_id=None):
    with _LOCK:
        notes = _NOTES.get(plugin_id) or {}
        if note_id is None:
            removed = len(notes)
            _NOTES.pop(plugin_id, None)
        else:
            removed = 1 if notes.pop(str(note_id), None) else 0
        if removed:
            _REVISION[0] += 1
    return removed


def keep_only(plugin_ids):
    """The notes of plugins that are off go."""
    with _LOCK:
        for plugin_id in [key for key in _NOTES if key not in set(plugin_ids)]:
            _NOTES.pop(plugin_id, None)
            _REVISION[0] += 1


def _all():
    with _LOCK:
        return [dict(row) for notes in _NOTES.values() for row in notes.values()]


def _index():
    with _LOCK:
        if _INDEX["revision"] != _REVISION[0]:
            systems, bodies = {}, {}
            for notes in _NOTES.values():
                for row in notes.values():
                    systems.setdefault(_key(row["system"]), []).append(row)
                    if row["body"]:
                        bodies.setdefault(_key(row["body"]), []).append(row)
            _INDEX.update(revision=_REVISION[0], systems=systems, bodies=bodies)
        return _INDEX


def for_system(system, with_bodies=False):
    """Notes on a system (and, asked, on its bodies), oldest plugin first."""
    rows = _index()["systems"].get(_key(system)) or ()
    return [dict(row) for row in rows if with_bodies or not row["body"]]


def for_body(body, system=""):
    system_key = _key(system)
    rows = _index()["bodies"].get(_key(body)) or ()
    return [dict(row) for row in rows if not system_key or _key(row["system"]) == system_key]


def labels_for_body(body):
    """A body's notes as the Navigation HUD and the System Map show notes: short."""
    return [f"✎ {row['label']}" for row in for_body(body)]


def revision():
    return _REVISION[0]


def markers(limit=300):
    """Notes with coordinates, one for each plugin and system (its first), for the Atlas and the minimap."""
    seen, out = set(), []
    for row in _all():
        if not row.get("coords") or (row["plugin"], _key(row["system"])) in seen:
            continue
        seen.add((row["plugin"], _key(row["system"])))
        out.append(row)
    return out[:limit]


def every():
    return _all()
