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

A guest may bring a familiar (its drone, its limpet, its pet): a second
voice, "plugin-<plugin id>.familiar", that speaks its turns of the guest's
lines. A line is written in turns, " || " between them: the guest first, then
its familiar, and so on (an empty first turn: the familiar opens). It shares
the guest's face page, which is told which of them is speaking.
"""
from __future__ import annotations

from pathlib import Path
import re
import threading

PREFIX = "plugin-"
FAMILIAR = ".familiar"      # never in a plugin's id (its letters are a-z, 0-9 and -)
TURN = "||"
_LOCK = threading.Lock()
GUESTS = {}     # "plugin-<id>" (and "plugin-<id>.familiar") -> {"id", "name", "role", "accent", "face_url", "voice", ...}

_GREETING = r"(?:(?:hey|hi|hello|ok|okay)\s+)?"


def key(plugin_id):
    return PREFIX + str(plugin_id)


def familiar_key(plugin_id):
    return key(plugin_id) + FAMILIAR


def is_guest(identity):
    return str(identity or "").startswith(PREFIX)


def is_familiar(identity):
    return is_guest(identity) and str(identity).endswith(FAMILIAR)


def plugin_of(identity):
    """The plugin a guest (or its familiar) came with."""
    name = str(identity or "")
    if not is_guest(name):
        return ""
    name = name[len(PREFIX):]
    return name[: -len(FAMILIAR)] if name.endswith(FAMILIAR) else name


def register(plugin_id, info):
    with _LOCK:
        GUESTS[key(plugin_id)] = dict(info, id=str(plugin_id))


def register_familiar(plugin_id, info):
    """A guest's familiar, or none (``info`` empty): its second voice."""
    with _LOCK:
        if info:
            GUESTS[familiar_key(plugin_id)] = dict(info, id=str(plugin_id), familiar=True)
        else:
            GUESTS.pop(familiar_key(plugin_id), None)


def keep_only(plugin_ids):
    """The guests of these plugins (and their familiars) stay aboard; the rest leave."""
    wanted = {name for plugin_id in plugin_ids for name in (key(plugin_id), familiar_key(plugin_id))}
    with _LOCK:
        for name in [name for name in GUESTS if name not in wanted]:
            GUESTS.pop(name, None)


def get(identity):
    with _LOCK:
        info = GUESTS.get(str(identity or ""))
        return dict(info) if info else None


def familiar_of(identity):
    """The familiar of a guest that has one aboard (its key), else None."""
    if not is_guest(identity) or is_familiar(identity):
        return None
    name = str(identity) + FAMILIAR
    with _LOCK:
        return name if name in GUESTS else None


def turns(text, speaker):
    """A line written in turns ("... || ..."): [(who, words), ...], the speaker and its familiar in turn, the speaker
    first (an empty first turn: the familiar opens). None for a line of one turn. Without a familiar aboard, every
    turn is the speaker's, said as one."""
    words = str(text or "")
    if TURN not in words:
        return None
    parts = [" ".join(part.split()) for part in words.split(TURN)]
    familiar = familiar_of(speaker)
    if not familiar:
        return [(speaker, " ".join(part for part in parts if part))]
    return [(familiar if index % 2 else speaker, part) for index, part in enumerate(parts) if part]


def heading(identity):
    info = get(identity) or {}
    if info.get("familiar"):
        # A familiar is named with what it is: "PIP · SURVEY DRONE".
        return f"{str(info.get('name') or 'FAMILIAR').upper()} · {str(info.get('role') or 'FAMILIAR').upper()}"[:60]
    # One of the crew (it takes the watch) is off watch, like the rest; a guest is a guest.
    return f"{str(info.get('name') or 'GUEST').upper()} · {'OFF WATCH' if info.get('watch') else 'GUEST'}"


def pace(identity):
    """How quickly it speaks: under 1 quicker, over 1 slower (1: as its voice does)."""
    value = (get(identity) or {}).get("pace")
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else 1.0


def pitch(identity):
    """How deep it sounds: under 1 deeper, over 1 higher (1: as its voice is)."""
    value = (get(identity) or {}).get("pitch")
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else 1.0


def effect(identity):
    """What its voice goes through ("vox": the comms' ring), or ""."""
    return str((get(identity) or {}).get("effect") or "")


def respelled(identity, text):
    """5.8.8: the words as its voice should be given them: its plugin's own respellings ("say"), which its familiar
    shares. The words on screen stay as written."""
    say = (get(identity) or {}).get("say") or {}
    if not say:
        return text
    words = {str(word).casefold(): spoken for word, spoken in say.items()}
    pattern = r"\b(" + "|".join(re.escape(word) for word in sorted(words, key=len, reverse=True)) + r")\b"
    return re.sub(pattern, lambda match: words[match.group(1).casefold()], str(text or ""), flags=re.I)


def voice_model(identity):
    """The guest's own Piper model (in its plugin's folder), when it brought one."""
    info = get(identity) or {}
    path = Path(info["voice"]) if info.get("voice") else None
    return path if path is not None and path.is_file() and Path(str(path) + ".json").is_file() else None


def speaker_id(identity):
    """5.8.7: which speaker of a multi-speaker voice the guest speaks with (None: the voice has one)."""
    number = (get(identity) or {}).get("speaker_id")
    return number if isinstance(number, int) and not isinstance(number, bool) else None


def addressed(text):
    """(guest key, what was said) when the words open with a guest's name: "Sable, ...", "hey Sable ...",
    "ask Sable ...", or just "hello Sable"."""
    words = " ".join(str(text or "").split())
    with _LOCK:
        # A familiar speaks its turns; it isn't asked things (its guest is).
        names = sorted(((info["name"], name) for name, info in GUESTS.items() if info.get("name") and not info.get("familiar")),
                       key=lambda row: -len(row[0]))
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
