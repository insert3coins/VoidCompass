"""Guest crew (5.8.7): companions that come aboard with a plugin.

A guest speaks in its own name, with its own face (the plugin's face page,
shown in the companion overlay while it talks, the way a crewmate off watch
steps in) and, if the plugin brings a Piper voice, its own voice. You talk to
it by name in TALK ("Sable, how are we doing?") and its plugin answers. One
whose plugin says it can ("watch") is a full officer too: it's in the crew
(core/companions) with a persona of its own (plugins/persona), and takes the
watch like the rest.

The plugin runtime registers each guest of a plugin that's on, as
"plugin-<plugin id>"; the crew's heading, the voice, the overlay and TALK look
them up here.
"""
from __future__ import annotations

from pathlib import Path
import re
import threading

PREFIX = "plugin-"
_LOCK = threading.Lock()
GUESTS = {}     # "plugin-<id>" -> {"id", "name", "role", "accent", "face", "voice"}

_GREETING = r"(?:(?:hey|hi|hello|ok|okay)\s+)?"


def key(plugin_id):
    return PREFIX + str(plugin_id)


def is_guest(identity):
    return str(identity or "").startswith(PREFIX)


def register(plugin_id, info):
    with _LOCK:
        GUESTS[key(plugin_id)] = dict(info, id=str(plugin_id))


def keep_only(plugin_ids):
    """The guests of these plugins stay aboard; the rest leave."""
    wanted = {key(plugin_id) for plugin_id in plugin_ids}
    with _LOCK:
        for name in [name for name in GUESTS if name not in wanted]:
            GUESTS.pop(name, None)


def get(identity):
    with _LOCK:
        info = GUESTS.get(str(identity or ""))
        return dict(info) if info else None


def heading(identity):
    info = get(identity) or {}
    # One of the crew (it takes the watch) is off watch, like the rest; a guest is a guest.
    return f"{str(info.get('name') or 'GUEST').upper()} · {'OFF WATCH' if info.get('watch') else 'GUEST'}"


def voice_model(identity):
    """The guest's own Piper model (in its plugin's folder), when it brought one."""
    info = get(identity) or {}
    path = Path(info["voice"]) if info.get("voice") else None
    return path if path is not None and path.is_file() and Path(str(path) + ".json").is_file() else None


def addressed(text):
    """(guest key, what was said) when the words open with a guest's name: "Sable, ...", "hey Sable ...",
    "ask Sable ...", or just "hello Sable"."""
    words = " ".join(str(text or "").split())
    with _LOCK:
        names = sorted(((info["name"], name) for name, info in GUESTS.items() if info.get("name")), key=lambda row: -len(row[0]))
    for name, guest in names:
        escaped = re.escape(name)
        for pattern in (rf"^{_GREETING}{escaped}\s*[,;:!]\s*(?P<rest>.+)$", rf"^ask\s+{escaped}\s+(?:(?:to|about)\s+)?(?P<rest>.+)$",
                        rf"^{_GREETING}{escaped}\s+(?P<rest>.+)$"):
            match = re.match(pattern, words, re.I)
            if match:
                return guest, match["rest"].strip()
        if re.match(rf"^(?:hey|hi|hello)\s+{escaped}\s*[!?.]*$", words, re.I):
            return guest, "hello"
    return None
