"""plugin.json, read and checked (SDK 1).

```json
{
  "id": "session-log", "name": "Session Log", "version": "1.0.0", "sdk": 1,
  "author": "You", "description": "One line about it.", "homepage": "https://...",
  "permissions": ["journal", "read", "notify", "storage"],
  "events": ["FSDJump", "Scan"],
  "main": "main.js",
  "page": {"file": "page.html", "title": "Session Log", "icon": "✦"},
  "overlays": [{"id": "log", "file": "overlay.html", "title": "Session Log", "width": 320, "height": 140}],
  "settings": [{"key": "every", "type": "number", "label": "Say it every", "default": 10, "min": 1, "max": 100}]
}
```

A manifest that can't be used is kept with its problems (Settings shows why),
never half-loaded.
"""
from __future__ import annotations

import json
import os
import re

SDK_VERSION = 1
MANIFEST = "plugin.json"
MAX_MANIFEST_BYTES = 64 * 1024

# A plugin's id is its own hostname (<id>.localhost), so: a DNS label, lower case.
ID_PATTERN = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$")
NET_PATTERN = re.compile(r"^net:([a-z0-9-]+(?:\.[a-z0-9-]+)+)$")
FILE_PATTERN = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_./-]{0,120}\.(html|js|mjs)$")
EVENT_PATTERN = re.compile(r"^(\*|[A-Za-z][A-Za-z0-9_]{0,63})$")
KEY_PATTERN = re.compile(r"^[a-z][a-z0-9_]{0,39}$")

# What a plugin may ask for. Each is shown to you, in these words, before it's turned on.
PERMISSIONS = {
    "journal": "Read your journal as you play (the events it lists)",
    "read": "Read everything Void Compass knows: every page of the deck, and the Local API's GET calls",
    "control": "Do anything you could on the command deck, and the Local API's actions (never your keys, nor anything outside Void Compass)",
    "settings": "Read your Void Compass settings and change them (never your keys, tokens or webhooks, nor folders on your PC)",
    "speak": "Speak through your companion on watch, and make lines in the crew's own voices for its pages",
    "music": "Play the tracks in your music library in its own pages",
    "notify": "Show cockpit notifications and add lines to the event feed",
    "overlay": "Draw its own overlays in the cockpit",
    "page": "Add its own page to the command deck",
    "storage": "Keep its own data and files, for each commander (in its own folder, nowhere else), and save what it makes for you in its saved folder",
    "companion": "Come aboard as a guest companion: speak in its own name, face and voice, and answer when you talk to it by name",
    "clipboard": "Copy text or pictures to your clipboard when you press one of its buttons",
    "extend": "Add to Void Compass's own pages, overlays and TALK: panels on its pages, notes on systems and bodies, "
              "lines in the Mission Directive and Focused Log, and things to say in TALK",
}
MAX_PANELS = 6
MAX_COMMANDS = 20
PAGE_PATTERN = re.compile(r"^[a-z][a-z0-9-]{1,39}$")
SETTING_TYPES = ("bool", "number", "text", "choice", "secret", "color", "list")
COLOR_PATTERN = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX_HOTKEYS = 8
MAX_STREAM_COMMANDS = 10
STREAM_COMMAND_PATTERN = re.compile(r"^[a-z][a-z0-9]{1,19}$")
# Stream chat's own (features/stream_chat COMMANDS and MOD_COMMANDS): a plugin's would never be heard.
STREAM_RESERVED = frozenset(("where", "ship", "route", "session", "rigs", "crew", "rank", "top", "ask", "name", "vote", "help",
                             "commands", "quiet", "unquiet", "credits"))
MAX_OVERLAYS = 4
MAX_SETTINGS = 30
MAX_PAGES = 6
ACCENT_PATTERN = re.compile(r"^#[0-9a-fA-F]{6}$")
VOICE_PATTERN = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_./-]{0,120}\.onnx$")


class Manifest:
    """One plugin's description. ``problems`` empty means it can be turned on."""

    def __init__(self, folder, data, problems):
        self.folder = str(folder)
        self.data = data
        self.problems = list(problems)
        self.id = str(data.get("id") or os.path.basename(folder))
        self.name = str(data.get("name") or self.id)[:60]
        self.version = str(data.get("version") or "")[:20]
        self.author = str(data.get("author") or "")[:60]
        self.description = str(data.get("description") or "")[:500]
        self.homepage = str(data.get("homepage") or "")[:200] if str(data.get("homepage") or "").startswith("https://") else ""
        self.permissions = tuple(data.get("permissions") or ())
        self.requested = self.permissions
        self.events = tuple(data.get("events") or ())
        self.main = data.get("main") or ""
        self.pages = tuple(data.get("pages") or ())
        self.page = self.pages[0] if self.pages else None
        self.companion = data.get("companion") or None
        self.overlays = tuple(data.get("overlays") or ())
        self.panels = tuple(data.get("panels") or ())
        self.commands = tuple(data.get("commands") or ())
        self.hotkeys = tuple(data.get("hotkeys") or ())
        self.stream = tuple(data.get("stream") or ())
        self.update = str(data.get("update") or "")
        self.settings = tuple(data.get("settings") or ())

    @property
    def ok(self):
        return not self.problems

    def limited(self, allowed):
        """This plugin as you allowed it (5.8.7): only the permissions you granted, and only the parts they cover."""
        import copy
        allowed = set(allowed or ())
        out = copy.copy(self)
        out.requested = self.requested
        out.permissions = tuple(item for item in self.requested if item in allowed)
        if "page" not in out.permissions:
            out.pages, out.page = (), None
        if "overlay" not in out.permissions:
            out.overlays = ()
        if "companion" not in out.permissions:
            out.companion = None
        if "extend" not in out.permissions:
            out.panels, out.commands, out.hotkeys, out.stream = (), (), (), ()
        if "journal" not in out.permissions:
            out.events = ()
        return out

    def allows(self, permission):
        return permission in self.permissions

    def net_hosts(self):
        """The hosts it may fetch from (net:<host>), as https origins."""
        return tuple(f"https://{NET_PATTERN.match(item).group(1)}" for item in self.permissions if NET_PATTERN.match(item))

    def wants_event(self, name):
        return "*" in self.events or str(name) in self.events

    def setting_defaults(self):
        return {row["key"]: row.get("default") for row in self.settings}

    def overlay(self, overlay_id):
        return next((row for row in self.overlays if row["id"] == overlay_id), None)

    def describe(self):
        """What Settings shows of it."""
        asks = [PERMISSIONS[item] for item in self.permissions if item in PERMISSIONS]
        asks += [f"Fetch from {host.removeprefix('https://')}" for host in self.net_hosts()]
        asks += [f"A panel on the deck's {row['page']} page: {row['title']}" for row in self.panels]
        if self.commands:
            asks.append("Answer in TALK when you say: " + ", ".join(f"“{row['say'][0]}”" for row in self.commands[:6])
                        + ("…" if len(self.commands) > 6 else ""))
        if self.hotkeys:
            asks.append("Shortcut keys of its own (you choose the keys): " + ", ".join(row["label"] for row in self.hotkeys))
        if self.stream:
            asks.append("Answer stream chat: " + ", ".join(f"!{row['command']}" for row in self.stream))
        if self.update:
            asks.append(f"Look for its newer versions at {self.update.split('/')[2]}, when you ask")
        voice = (self.companion or {}).get("voice")
        if isinstance(voice, dict) and voice.get("model"):
            host = voice["model"]["url"].split("/")[2]
            speaker = (self.companion or {}).get("speaker")
            asks.append(f"Download a voice for its companion from {host}, when you ask ({_megabytes(voice)} MB)"
                        + (f": its speaker {speaker}" if speaker not in (None, "") else ""))
        familiar = (self.companion or {}).get("familiar")
        if familiar:
            own = familiar.get("voice")
            asks.append(f"Its companion brings {familiar['name']} ({familiar['role']}), who speaks in turn with it"
                        + (f": a voice of its own, downloaded from {own['model']['url'].split('/')[2]} when you ask "
                           f"({_megabytes(own)} MB)" if isinstance(own, dict) and own.get("model") else ""))
        return {"id": self.id, "name": self.name, "version": self.version, "author": self.author,
                "description": self.description, "homepage": self.homepage, "permissions": list(self.permissions),
                "asks": asks, "page": bool(self.page), "pages": len(self.pages), "overlays": [dict(row) for row in self.overlays],
                "panels": [{"page": row["page"], "title": row["title"]} for row in self.panels],
                "hotkeys": [dict(row) for row in self.hotkeys], "stream": [dict(row) for row in self.stream],
                "update": self.update,
                "ask_list": [{"permission": item, "text": PERMISSIONS.get(item) or
                              (f"Fetch from {NET_PATTERN.match(item).group(1)}" if NET_PATTERN.match(item) else item)}
                             for item in self.requested],
                "commands": [row["say"][0] for row in self.commands],
                "companion": {key: self.companion.get(key) for key in ("name", "role", "accent")} if self.companion else None,
                "settings": [dict(row) for row in self.settings], "problems": list(self.problems), "ok": self.ok}


def _megabytes(voice):
    return round(sum(int((voice.get(part) or {}).get("size") or 0) for part in ("model", "config")) / 1048576)


def _json_file(value, folder, label, problems):
    text = str(value or "")
    if not re.match(r"^[A-Za-z0-9_][A-Za-z0-9_./-]{0,120}\.json$", text) or ".." in text.split("/"):
        problems.append(f"{label}: a .json file inside the plugin")
        return ""
    if not os.path.isfile(os.path.join(folder, *text.split("/"))):
        problems.append(f"{label}: {text} is missing")
    return text


def _file(value, folder, label, problems):
    text = str(value or "")
    if not FILE_PATTERN.match(text) or ".." in text.split("/"):
        problems.append(f"{label}: '{text}' isn't a file name inside the plugin (letters, numbers, / . _ -; .html or .js)")
        return ""
    if not os.path.isfile(os.path.join(folder, *text.split("/"))):
        problems.append(f"{label}: {text} is missing")
    return text


def _setting(row, problems):
    if not isinstance(row, dict) or not KEY_PATTERN.match(str(row.get("key") or "")):
        problems.append("settings: each needs a key (lower case letters, numbers and _)")
        return None
    kind = row.get("type", "text")
    if kind not in SETTING_TYPES:
        problems.append(f"settings.{row['key']}: type must be one of {', '.join(SETTING_TYPES)}")
        return None
    clean = {"key": row["key"], "type": kind, "label": str(row.get("label") or row["key"])[:80],
             "help": str(row.get("help") or "")[:200]}
    if kind == "choice":
        choices = [str(choice)[:60] for choice in row.get("choices") or () if str(choice)]
        if not choices:
            problems.append(f"settings.{row['key']}: a choice needs choices")
            return None
        clean["choices"] = choices
    if kind == "list":
        clean["max"] = max(1, min(200, int(row.get("max") or 50))) if isinstance(row.get("max"), int) else 50
        if row.get("default") is not None and not isinstance(row.get("default"), list):
            problems.append(f"settings.{row['key']}: a list's default is a list, [\"Sol\"]")
    if kind == "color" and row.get("default") is not None and not COLOR_PATTERN.match(str(row.get("default"))):
        problems.append(f"settings.{row['key']}: a colour's default is #rrggbb")
    if kind == "secret" and row.get("default"):
        problems.append(f"settings.{row['key']}: a secret has no default (each commander types their own)")
    if kind == "number":
        for bound in ("min", "max", "step"):
            if isinstance(row.get(bound), (int, float)) and not isinstance(row.get(bound), bool):
                clean[bound] = row[bound]
    clean["default"] = coerce_setting(clean, row.get("default"))
    return clean


SHA_PATTERN = re.compile(r"^[0-9a-f]{64}$")
MAX_VOICE_BYTES = 400 * 1024 * 1024


def _voice(value, folder, problems, label="companion.voice"):
    """A companion's Piper voice: a file in the plugin ("voice/my.onnx", its .onnx.json beside it), or where it's
    downloaded from: {"model": {"url", "sha256", "size"}, "config": {...}, "credit": "..."} (https only)."""
    if not value:
        return ""
    if isinstance(value, str):
        if not VOICE_PATTERN.match(value) or ".." in value.split("/"):
            problems.append(f"{label}: a Piper .onnx file inside the plugin, or where to download it")
        elif not (os.path.isfile(os.path.join(folder, *value.split("/")))
                  and os.path.isfile(os.path.join(folder, *(value + ".json").split("/")))):
            problems.append(f"{label}: {value} and {value}.json must both be in the plugin")
        return value
    if not isinstance(value, dict):
        problems.append(f"{label}: a file name, or {{model, config}} to download")
        return ""
    clean = {"credit": str(value.get("credit") or "")[:300]}
    for part, ending in (("model", ".onnx"), ("config", ".json")):
        row = value.get(part)
        if not isinstance(row, dict):
            problems.append(f"{label}.{part}: {{\"url\": \"https://...\", \"sha256\": \"...\", \"size\": bytes}}")
            continue
        url, sha, size = str(row.get("url") or ""), str(row.get("sha256") or "").lower(), row.get("size")
        if not url.startswith("https://") or not url.split("?", 1)[0].endswith(ending):
            problems.append(f"{label}.{part}.url: an https address of the {ending} file")
        if not SHA_PATTERN.match(sha):
            problems.append(f"{label}.{part}.sha256: the file's SHA-256 (64 hex characters)")
        if not isinstance(size, int) or isinstance(size, bool) or not 0 < size <= MAX_VOICE_BYTES:
            problems.append(f"{label}.{part}.size: its size in bytes")
        clean[part] = {"url": url, "sha256": sha, "size": size if isinstance(size, int) else 0}
    return clean


SPEAKER_PATTERN = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_ .'-]{0,39}$")


def _speaker(value, voice, folder, problems, label="companion.speaker"):
    """One speaker of a multi-speaker Piper voice (5.8.7): a name from its .onnx.json's speaker_id_map, or its number.
    A voice in the plugin is checked now; one downloaded when you ask is checked once it's here."""
    if value is None or value == "":
        return None
    if not voice:
        problems.append(f"{label}: name a speaker of the companion's voice (it has no voice)")
        return None
    if isinstance(value, bool) or not (isinstance(value, int) and 0 <= value <= 9999
                                       or isinstance(value, str) and SPEAKER_PATTERN.match(value.strip())):
        problems.append(f"{label}: a speaker's name from the voice's .onnx.json (its speaker_id_map), or its number")
        return None
    value = value.strip() if isinstance(value, str) else value
    if isinstance(voice, str):
        speakers, count = voice_speakers(os.path.join(folder, *(voice + ".json").split("/")))
        if voice_speaker_id(value, speakers, count) is None:
            names = ", ".join(sorted(speakers, key=speakers.get)) or "only one"
            problems.append(f"{label}: {value} isn't one of the voice's speakers ({names})")
    return value


EFFECTS = ("vox", "machine")
PACE_RANGE = (0.85, 1.2)
PITCH_RANGE = (0.75, 1.25)


def _pitch(value, label, problems):
    """How deep or high a voice sounds (5.8.7): under 1 deeper, over 1 higher, at the same pace; 1 as the voice is."""
    if value is None:
        return 1.0
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not PITCH_RANGE[0] <= value <= PITCH_RANGE[1]:
        problems.append(f"{label}: a number from {PITCH_RANGE[0]} (deeper) to {PITCH_RANGE[1]} (higher)")
        return 1.0
    return float(value)


def _effect(value, label, problems):
    """What a voice goes through (5.8.7): "vox", the comms' ring; "machine", a voice of the machine (a growl an
    octave below it, a metal throat); none by default."""
    if value in (None, ""):
        return ""
    if value not in EFFECTS:
        problems.append(f"{label}: {', '.join(EFFECTS)}, or leave it out")
        return ""
    return value


SAY_LIMIT = 200


def _say(value, label, problems):
    """5.8.8: words its voice says wrong, respelled the way Piper says them right ({"Merope": "Merra-pee"}). Only what
    Piper is given changes; the words on screen stay as written."""
    if value in (None, {}):
        return {}
    if not isinstance(value, dict) or len(value) > SAY_LIMIT:
        problems.append(f"{label}: {{\"word\": \"how to say it\", ...}}, up to {SAY_LIMIT}")
        return {}
    say = {}
    for word, spoken in value.items():
        if (isinstance(word, str) and isinstance(spoken, str) and re.fullmatch(r"[A-Za-z][A-Za-z'-]{0,39}", word)
                and re.fullmatch(r"[A-Za-z]+(?:[ '-][A-Za-z]+){0,5}", spoken) and len(spoken) <= 60):
            say[word] = spoken
        else:
            problems.append(f"{label}: \"{str(word)[:40]}\" needs a word and how to say it, in letters (\"Maygoss\")")
    return say


def _familiar(value, companion_voice, accent, folder, problems):
    """A companion's familiar (5.8.7): a second voice that speaks its turns of the companion's lines ("... || ...").
    {name, role, accent, voice (its own, or the companion's), speaker (of whichever voice), pace (0.85 quicker to 1.2
    slower), effect}."""
    if not isinstance(value, dict) or not str(value.get("name") or "").strip():
        problems.append("companion.familiar: {\"name\": \"...\"} and how it sounds (see PLUGINS.md)")
        return None
    name = " ".join(str(value["name"]).split())[:24]
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9' -]{0,23}", name):
        problems.append("companion.familiar.name: letters, numbers, spaces, ' and -")
    own = _voice(value.get("voice"), folder, problems, "companion.familiar.voice")
    familiar_accent = str(value.get("accent") or accent)
    if not ACCENT_PATTERN.match(familiar_accent):
        problems.append("companion.familiar.accent: a colour like #9ad0ff")
    pace = value.get("pace", 1)
    if isinstance(pace, bool) or not isinstance(pace, (int, float)) or not PACE_RANGE[0] <= pace <= PACE_RANGE[1]:
        problems.append(f"companion.familiar.pace: a number from {PACE_RANGE[0]} (quicker) to {PACE_RANGE[1]} (slower)")
        pace = 1
    return {"name": name, "role": " ".join(str(value.get("role") or "Familiar").split())[:24], "accent": familiar_accent,
            "voice": own, "speaker": _speaker(value.get("speaker"), own or companion_voice, folder, problems, "companion.familiar.speaker"),
            "pace": float(pace), "pitch": _pitch(value.get("pitch"), "companion.familiar.pitch", problems),
            "effect": _effect(value.get("effect"), "companion.familiar.effect", problems)}


def voice_speakers(config_path):
    """A Piper voice's speakers, from its .onnx.json: ({name: id}, how many)."""
    try:
        with open(config_path, encoding="utf-8") as handle:
            config = json.load(handle)
    except (OSError, ValueError):
        return {}, 0
    speakers = config.get("speaker_id_map") if isinstance(config.get("speaker_id_map"), dict) else {}
    speakers = {str(name): int(number) for name, number in speakers.items() if isinstance(number, int) and not isinstance(number, bool)}
    count = config.get("num_speakers")
    count = count if isinstance(count, int) and not isinstance(count, bool) else max(speakers.values(), default=0) + 1
    return speakers, count


def voice_speaker_id(speaker, speakers, count):
    """The number Piper wants for a speaker (a name, case aside, or a number it has), or None."""
    if isinstance(speaker, int) and not isinstance(speaker, bool):
        return speaker if 0 <= speaker < max(1, count) else None
    wanted = str(speaker or "").casefold()
    return next((number for name, number in speakers.items() if name.casefold() == wanted), None)


def coerce_setting(spec, value):
    """A setting's value as its type (the default when it can't be)."""
    kind = spec["type"]
    if kind == "bool":
        return bool(value) if isinstance(value, bool) else str(value).casefold() in ("1", "true", "yes", "on")
    if kind == "number":
        try:
            number = float(value)
        except (TypeError, ValueError):
            number = float(spec.get("default") or spec.get("min") or 0)
        if "min" in spec:
            number = max(float(spec["min"]), number)
        if "max" in spec:
            number = min(float(spec["max"]), number)
        return int(number) if number.is_integer() else number
    if kind == "choice":
        text = str(value or "")
        return text if text in spec["choices"] else spec["choices"][0]
    if kind == "color":
        text = str(value or "")
        return text.lower() if COLOR_PATTERN.match(text) else str(spec.get("default") or "#00d1ff").lower() \
            if COLOR_PATTERN.match(str(spec.get("default") or "")) else "#00d1ff"
    if kind == "list":
        items = value if isinstance(value, list) else re.split(r"[\n,]", str(value or ""))
        return [" ".join(str(item).split())[:200] for item in items if str(item).strip()][:spec.get("max", 50)]
    return str(value if value is not None else "")[:500]


def read(folder):
    """The plugin in ``folder`` (its plugin.json), checked."""
    folder = str(folder)
    problems = []
    data = {}
    path = os.path.join(folder, MANIFEST)
    try:
        if os.path.getsize(path) > MAX_MANIFEST_BYTES:
            raise ValueError("plugin.json is too big")
        with open(path, encoding="utf-8-sig") as handle:
            data = json.load(handle)
        if not isinstance(data, dict):
            raise ValueError("plugin.json must be a JSON object")
    except (OSError, ValueError) as exc:
        return Manifest(folder, {"id": os.path.basename(folder)}, [f"plugin.json can't be read: {exc}"])

    clean = {key: data.get(key) for key in ("name", "version", "author", "description", "homepage")}
    plugin_id = str(data.get("id") or "")
    if not ID_PATTERN.match(plugin_id):
        problems.append("id: lower case letters, numbers and - (2 to 40), like session-log")
        plugin_id = os.path.basename(folder)
    elif os.path.basename(os.path.normpath(folder)) != plugin_id:
        problems.append(f"id: '{plugin_id}' must match its folder's name ('{os.path.basename(os.path.normpath(folder))}')")
    clean["id"] = plugin_id
    if not str(data.get("name") or "").strip():
        problems.append("name: give it a name")
    if data.get("sdk") != SDK_VERSION:
        problems.append(f"sdk: this Void Compass runs SDK {SDK_VERSION} plugins (plugin.json says {data.get('sdk')!r})")

    permissions = []
    for item in data.get("permissions") or ():
        item = str(item)
        if item in PERMISSIONS or NET_PATTERN.match(item):
            if item not in permissions:
                permissions.append(item)
        else:
            problems.append(f"permissions: '{item}' isn't one ({', '.join(PERMISSIONS)}, or net:<host>)")
    clean["permissions"] = permissions

    events = [str(name) for name in data.get("events") or () if EVENT_PATTERN.match(str(name))]
    if len(events) != len(data.get("events") or ()):
        problems.append("events: journal event names (like FSDJump), or * for every event")
    if events and "journal" not in permissions:
        problems.append("events: reading journal events needs the journal permission")
    clean["events"] = events

    if data.get("main"):
        clean["main"] = _file(data["main"], folder, "main", problems)
    # Its deck page: "page" for one, "pages" for several (the first is its sidebar entry, all are tabs).
    pages = data.get("pages") if data.get("pages") is not None else ([data["page"]] if data.get("page") else [])
    if pages:
        if not isinstance(pages, list) or not all(isinstance(row, dict) for row in pages):
            problems.append("page: {\"file\": \"page.html\", \"title\": \"...\"}, or pages: a list of those")
            pages = []
        elif "page" not in permissions:
            problems.append("page: a page needs the page permission")
        if len(pages) > MAX_PAGES:
            problems.append(f"pages: at most {MAX_PAGES}")
        clean["pages"] = [{"file": _file(row.get("file"), folder, f"pages[{index}].file", problems),
                           "title": str(row.get("title") or clean.get("name") or plugin_id)[:40],
                           "icon": str(row.get("icon") or "✦")[:2]} for index, row in enumerate(pages[:MAX_PAGES])]
    companion = data.get("companion")
    if companion:
        if not isinstance(companion, dict) or not str(companion.get("name") or "").strip():
            problems.append("companion: it needs a name")
        else:
            if "companion" not in permissions:
                problems.append("companion: coming aboard needs the companion permission")
            name = " ".join(str(companion["name"]).split())[:24]
            if not re.fullmatch(r"[A-Za-z][A-Za-z0-9' -]{0,23}", name):
                problems.append("companion.name: letters, numbers, spaces, ' and - (you'll say it in TALK)")
            accent = str(companion.get("accent") or "#9ad0ff")
            if not ACCENT_PATTERN.match(accent):
                problems.append("companion.accent: a colour like #9ad0ff")
            voice = _voice(companion.get("voice"), folder, problems)
            clean["companion"] = {"name": name, "role": str(companion.get("role") or "Guest companion")[:60],
                                  "description": str(companion.get("description") or "")[:300], "accent": accent,
                                  "face": _file(companion.get("face"), folder, "companion.face", problems) if companion.get("face") else "",
                                  "voice": voice, "speaker": _speaker(companion.get("speaker"), voice, folder, problems),
                                  "effect": _effect(companion.get("effect"), "companion.effect", problems),
                                  "pitch": _pitch(companion.get("pitch"), "companion.pitch", problems),
                                  "say": _say(companion.get("say"), "companion.say", problems),
                                  "watch": bool(companion.get("watch"))}
            if companion.get("familiar") is not None:
                clean["companion"]["familiar"] = _familiar(companion["familiar"], voice, accent, folder, problems)
            if companion.get("watch"):
                # Taking the watch: its own lines (and story), for everything the crew speak to.
                clean["companion"]["lines"] = _json_file(companion.get("lines"), folder, "companion.lines", problems)
                if companion.get("story"):
                    clean["companion"]["story"] = _json_file(companion.get("story"), folder, "companion.story", problems)
                if companion.get("crew"):
                    # Its part in the crew's life: Coming Aboard, The Night Watch, banter, debriefs, orders...
                    clean["companion"]["crew"] = _json_file(companion.get("crew"), folder, "companion.crew", problems)
                talk = str(companion.get("talk") or "crew")
                if talk not in ("crew", "plugin"):
                    problems.append("companion.talk: crew (it answers TALK as the crew do) or plugin (main.js answers it off watch)")
                clean["companion"]["talk"] = talk
                fallback = str(companion.get("fallback") or "plain")
                if fallback not in ("plain", "none"):
                    problems.append("companion.fallback: plain (the crew's plain callouts for topics it hasn't written) or none")
                clean["companion"]["fallback"] = fallback
                if clean["companion"]["lines"] and not problems:
                    from voidcompass.plugins import persona
                    problems.extend(persona.check(folder, clean["companion"]))
    overlays = []
    for row in data.get("overlays") or ():
        if not isinstance(row, dict) or not KEY_PATTERN.match(str(row.get("id") or "")):
            problems.append("overlays: each needs an id (lower case letters, numbers and _)")
            continue
        overlays.append({"id": row["id"], "file": _file(row.get("file"), folder, f"overlays.{row['id']}", problems),
                         "title": str(row.get("title") or row["id"])[:40],
                         "width": max(120, min(900, int(row.get("width") or 320))),
                         "height": max(40, min(900, int(row.get("height") or 160)))})
    if overlays and "overlay" not in permissions:
        problems.append("overlays: drawing overlays needs the overlay permission")
    if len(overlays) > MAX_OVERLAYS:
        problems.append(f"overlays: at most {MAX_OVERLAYS}")
    clean["overlays"] = overlays[:MAX_OVERLAYS]
    # 5.8.7: adding to Void Compass's own pages (a panel) and to TALK (things you say).
    panels = []
    for row in data.get("panels") or ():
        if not isinstance(row, dict) or not KEY_PATTERN.match(str(row.get("id") or "")) or not PAGE_PATTERN.match(str(row.get("page") or "")):
            problems.append("panels: each needs an id (lower case letters, numbers and _) and the page it goes on (explore, mining...)")
            continue
        panels.append({"id": row["id"], "page": row["page"], "file": _file(row.get("file"), folder, f"panels.{row['id']}", problems),
                       "title": str(row.get("title") or clean.get("name") or row["id"])[:40],
                       "height": max(40, min(1200, int(row.get("height") or 160)))})
    if len(panels) > MAX_PANELS:
        problems.append(f"panels: at most {MAX_PANELS}")
    clean["panels"] = panels[:MAX_PANELS]
    commands = []
    for row in data.get("commands") or ():
        phrases = [" ".join(str(phrase).casefold().split()) for phrase in (row.get("say") or ()) if str(phrase).strip()] \
            if isinstance(row, dict) and isinstance(row.get("say"), list) else []
        if not isinstance(row, dict) or not KEY_PATTERN.match(str(row.get("id") or "")) or not phrases:
            problems.append('commands: each needs an id and what you say, {"id": "nearest", "say": ["nearest bookmark"]}')
            continue
        commands.append({"id": row["id"], "say": [phrase[:60] for phrase in phrases[:10]], "help": str(row.get("help") or "")[:120]})
    if len(commands) > MAX_COMMANDS:
        problems.append(f"commands: at most {MAX_COMMANDS}")
    clean["commands"] = commands[:MAX_COMMANDS]
    # 5.8.7: its own shortcut keys (you choose the keys, in Settings › Plugins), its stream chat commands.
    hotkeys = []
    for row in data.get("hotkeys") or ():
        if not isinstance(row, dict) or not KEY_PATTERN.match(str(row.get("id") or "")):
            problems.append('hotkeys: each needs an id and a label, {"id": "mark", "label": "Bookmark here"}')
            continue
        hotkeys.append({"id": row["id"], "label": str(row.get("label") or row["id"])[:60]})
    if len(hotkeys) > MAX_HOTKEYS:
        problems.append(f"hotkeys: at most {MAX_HOTKEYS}")
    clean["hotkeys"] = hotkeys[:MAX_HOTKEYS]
    stream = []
    for row in data.get("stream") or ():
        command = str((row or {}).get("command") or "").lstrip("!").casefold() if isinstance(row, dict) else ""
        if not isinstance(row, dict) or not KEY_PATTERN.match(str(row.get("id") or "")) or not STREAM_COMMAND_PATTERN.match(command):
            problems.append('stream: each needs an id and its chat command, {"id": "notes", "command": "!notes", "help": "..."}')
            continue
        if command in STREAM_RESERVED:
            problems.append(f"stream: !{command} is Void Compass's own")
            continue
        if any(item["command"] == command for item in stream):
            problems.append(f"stream: !{command} is there twice")
            continue
        stream.append({"id": row["id"], "command": command, "help": str(row.get("help") or "")[:120]})
    if len(stream) > MAX_STREAM_COMMANDS:
        problems.append(f"stream: at most {MAX_STREAM_COMMANDS}")
    clean["stream"] = stream[:MAX_STREAM_COMMANDS]
    update = str(data.get("update") or "")
    if update and not re.match(r"^https://[^\s]{4,400}$", update):
        problems.append("update: where its newest version is described, an https:// address")
    clean["update"] = update
    if (panels or commands or hotkeys or stream) and "extend" not in permissions:
        problems.append("panels, commands, hotkeys and stream commands add to Void Compass: they need the extend permission")
    if stream and not clean.get("main"):
        problems.append("stream: main.js answers them (vc.on(\"stream\"))")
    settings = [spec for spec in (_setting(row, problems) for row in (data.get("settings") or ())[:MAX_SETTINGS]) if spec]
    if len({spec["key"] for spec in settings}) != len(settings):
        problems.append("settings: two have the same key")
    clean["settings"] = settings
    if not (clean.get("main") or clean.get("pages") or overlays or panels):
        problems.append("it needs something to run: main, a page, an overlay or a panel")
    if commands and not clean.get("main"):
        problems.append("commands: main.js answers them (vc.on(\"command\"))")
    if clean.get("companion") and not clean.get("main"):
        problems.append("companion: a companion needs main.js (it hears the journal and decides what to say)")
    return Manifest(folder, clean, problems)


def discover(*roots):
    """Every plugin folder under these roots (each its own folder with a plugin.json), by id; the first root wins."""
    found = {}
    for root in roots:
        try:
            names = sorted(os.listdir(root))
        except OSError:
            continue
        for name in names:
            folder = os.path.join(root, name)
            if name.startswith((".", "_")) or not os.path.isfile(os.path.join(folder, MANIFEST)):
                continue
            manifest = read(folder)
            found.setdefault(manifest.id, manifest)
    return found
