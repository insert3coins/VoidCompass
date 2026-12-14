"""The plugin runtime (5.8.7), as a feature of the app.

It finds the plugins beside the exe (plugins/<id>/plugin.json; the examples ship beside it in
plugin_examples, and a first run copies six in, off: voidcompass.plugins.starters), keeps which ones you turned on (and what you
allowed each: a plugin that later asks for more is switched off until you
look again), serves them (voidcompass.plugins.server) and answers their SDK
calls:

  api            the whole Local API (api.md), dispatched inside the app: GET needs "read",
                 the API's control routes need "control"
  storage.*      its own data, per commander
  settings.*     its settings (declared in plugin.json, shown in Settings › Plugins)
  say            a line from the companion on watch ("speak")
  companion.*    a guest companion's own lines and answers ("companion": its own name, face and voice)
  notify / feed  a cockpit notification or an event feed line ("notify")
  overlay.update the model its overlay draws ("overlay")
  message        to its other parts (main, page, overlays)
  log / info     its log (Settings shows it) and who it is

Events reach plugins through one bus fed by everything the Local API's own
bus hears (journal, status, exploration, thoughts...), even with the API off,
filtered by each plugin's manifest.
"""
from __future__ import annotations

from collections import deque
import logging
import os
from pathlib import Path
import re
import secrets
import threading
import time

from voidcompass.features.base import Feature
from voidcompass.plugins import access
from voidcompass.plugins import manifest as manifests
from voidcompass.plugins import files as files_module
from voidcompass.plugins.files import FilesError, PluginFiles
from voidcompass.plugins.bus import PluginBus
from voidcompass.plugins.server import PluginError, PluginServer
from voidcompass.plugins.store import PluginStore, StoreFull

EVENT_LIMIT = 200
LOG_KEPT = 200
# How often a plugin may put words in the crew's mouth, or a notification on screen.
PACE_S = {"say": 8.0, "narrate": 1.0, "render": 0.2, "notify": 3.0, "feed": 1.0, "guest": 8.0, "reply": 1.0, "sound": 0.5, "stream": 2.0, "galaxy": 0.25}
MAX_GENERATED_SOUND = 24 * 1024 * 1024
SOUND_FILE = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_./-]{0,120}\.(mp3|ogg|wav)$", re.I)
GALAXY_KINDS = ("system", "bodies", "traffic", "position", "stations")
GALAXY_REGIONS_MAX = 2000
PICTURE_ID = re.compile(r"[0-9a-f]{16}")
BLOCKED_PATHS = re.compile(r"^/(debug|events)(/|$)")
MAIN_TIMEOUT_S = 8.0


def plugins_dir():
    """Where your plugins live: beside the exe (source runs: the working folder)."""
    from voidcompass.core.platform_support import application_dir
    return str(application_dir() / "plugins")


def sdk_dir():
    from voidcompass.core.paths import resource_path
    return str(resource_path("web", "plugin-sdk"))


def assets_dir():
    """The deck's assets: the skin themes' stylesheet for plugins and their fonts."""
    from voidcompass.core.paths import resource_path
    return str(resource_path("web", "assets"))


def three_dir():
    """Three.js as Void Compass ships it (the Atlas and the crew's displays use it), offered to plugins."""
    from voidcompass.core.paths import resource_path
    return str(resource_path("web", "galactic_map", "vendor"))


def atlas_dir():
    """The Galactic Atlas's page, whose drawing (scene.js, camera.js, regions.js) plugins may use for their maps."""
    from voidcompass.core.paths import resource_path
    return str(resource_path("web", "galactic_map"))


def ships_dir():
    """The ships' portraits the deck shows (the Nav HUD's), offered to plugins by journal symbol or name."""
    from voidcompass.core.paths import resource_path
    return str(resource_path("assets", "images", "ships"))


def _shown(value):
    """A setting's value, short, for the activity log."""
    import json
    try:
        text = json.dumps(value, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        text = str(value)
    return text if len(text) <= 60 else text[:57] + "…"


def _no_tokens(value, depth=0):
    """A plugin frame's address carries its token: never handed to another plugin."""
    if depth > 30:
        return None
    if isinstance(value, dict):
        return {key: _no_tokens(item, depth + 1) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_no_tokens(item, depth + 1) for item in value]
    if isinstance(value, str) and "#vc=" in value:
        return re.sub(r"#vc=[^&\s\"']*", "#vc=<hidden>", value)
    return value


class PluginsFeature(Feature):
    id = "plugins"
    title = "Plugins"
    data_prefix = "plugins"
    overlays = {"plugin_slot": "/plugin_slot/index.html"}
    hooks = {"overlay.opened": "overlay_opened"}

    def __init__(self, core):
        super().__init__(core)
        self.lock = threading.RLock()
        self.found = {}             # id -> Manifest (installed)
        self.tokens = {}
        self.stores = {}
        self.logs = {}
        self.paced = {}
        self.bus = PluginBus()
        self.server = None
        self.rev = 0
        self.handled = 0            # Settings › Plugins' commands done (the deck queues them)
        self.overlay_models = {}    # (plugin id, overlay id) -> model
        self.voice_jobs = {}        # plugin id -> its companion's voice download
        self.personas = {}          # "plugin-<id>" -> (manifest, persona) for companions that take the watch
        self.plugin_cues = {}       # (plugin id, cue id) -> a cue for the Mission Directive (vc.cues.add)
        self._active = {}           # plugin id -> ((manifest id, granted), manifest as you allowed it)
        self.generations = {}       # plugin id -> how often it's been reloaded (its frames' ?v=)
        self._activity_cache = None  # (profile, rows): what plugins changed (Settings › Plugins › ACTIVITY)
        self._activity_seq = 0
        self.alive = {}             # plugin id -> when its main.js last said it's alive (the watchdog)
        self.started = {}           # plugin id -> when it was last started
        self.restarts = {}          # plugin id -> how often the watchdog started it again
        self.call_times = {}        # plugin id -> deque of its recent calls
        self._main_ident = threading.main_thread().ident   # the app's thread (learnt from the first task run there)
        self._hotkeys_shown = None   # the plugin keys the deck last registered
        self.stream_asks = {}        # ask id -> the viewer's !command a plugin hasn't answered yet
        self._stream_seq = 0
        self.last_install = None     # what the last install, update or new plugin did (Settings shows it)
        self.updates = {}            # plugin id -> its newer version ({version, notes, url, sha256, size} or {error})
        self.updates_checked = None
        self.hotkey_refused = {}     # plugin id -> {id, keys}: the key you chose that was taken
        self._dev_thread = None
        self._dev_stop = threading.Event()
        self.voice_base = None      # where models/ is (the app's folder; tests use their own)
        self.voice_opener = None    # how a voice is fetched (urllib; tests hand their own)
        self.cache_base = None      # 5.8.7: where plugins' caches are (cache/ beside the app; tests use their own)
        self._listening = False

    # -- what's installed and what's on ------------------------------------------------
    def discover(self):
        with self.lock:
            self.found = manifests.discover(plugins_dir())
            self.rev += 1
        return self.found

    def _answered(self, plugin_id):
        """What you allowed it, and what you said no to (5.8.7: each permission is yours to choose)."""
        config = self.core.config
        return (set((config.get("plugins_granted") or {}).get(plugin_id) or ()),
                set((config.get("plugins_declined") or {}).get(plugin_id) or ()))

    def enabled_ids(self):
        """On, every permission it asks for now answered (allowed or not), and sound."""
        out = []
        for plugin_id in self.core.config.get("plugins_enabled") or ():
            manifest = self.found.get(plugin_id)
            granted, declined = self._answered(plugin_id)
            if manifest is not None and manifest.ok and set(manifest.permissions) <= granted | declined:
                out.append(plugin_id)
        return out

    def active(self, plugin_id):
        """An enabled plugin as you allowed it (manifest.limited), or None."""
        if plugin_id not in self.enabled_ids():
            return None
        manifest = self.found[plugin_id]
        granted, _declined = self._answered(plugin_id)
        key = (id(manifest), frozenset(granted))
        cached = self._active.get(plugin_id)
        if cached is None or cached[0] != key:
            cached = self._active[plugin_id] = (key, manifest.limited(granted))
        return cached[1]

    def generation(self, plugin_id):
        """Bumped when it's reloaded or its permissions change: its frames load again."""
        return self.generations.get(plugin_id, 0)

    def _bump(self, plugin_id):
        self.generations[plugin_id] = self.generations.get(plugin_id, 0) + 1

    def plugin(self, plugin_id):
        """An enabled plugin's manifest, as you allowed it (the server asks), or None."""
        with self.lock:
            return self.active(plugin_id)

    def token(self, plugin_id):
        with self.lock:
            return self.tokens.setdefault(plugin_id, secrets.token_urlsafe(24))

    def store(self, plugin_id):
        profile = self.core.profile()
        with self.lock:
            key = (profile, plugin_id)
            if key not in self.stores:
                self.stores[key] = PluginStore(self.core.profile_file(os.path.join("plugins", f"{plugin_id}.json"), profile))
            return self.stores[key]

    # -- lifecycle ---------------------------------------------------------------------
    def start(self):
        self.discover()
        self._sync()
        if self.core.config.get("plugins_dev"):
            self._dev_start()

    def ready(self):
        self._sync()

    def settings_changed(self, keys):
        if {"plugins_enabled", "plugins_granted", "plugins_declined"} & set(keys or ()):
            self._sync()

    def profile_changed(self, profile):
        self.bus.publish("plugin", {"kind": "commander"})
        self._seat_guests()         # another commander: their plugin companions' settings
        self.rev += 1

    def stop(self):
        self._dev_stop.set()
        from voidcompass.overlays import guest_crew
        guest_crew.keep_only(())
        self._seat_officers(())
        from voidcompass.plugins import places
        places.keep_only(())
        if self.server is not None:
            self.server.stop()

    def _sync(self):
        """The server runs while any plugin is on; the app's events flow to the plugins' bus."""
        enabled = self.enabled_ids()
        if enabled and self.server is None:
            self.server = PluginServer(self, sdk_dir(), three_dir(), assets_dir(), atlas_dir(), ships_dir())
        if enabled and self.server is not None and not self.server.running:
            self.server.start()
        if not self._listening:
            api = self._api()
            if api is not None and hasattr(api, "listeners"):
                api.listeners.append(self._heard)
                self._listening = True
        self._bind_slots()
        self._seat_guests()
        self._hotkeys_changed()
        # 5.8.7: a plugin turned off takes its notes on places with it.
        from voidcompass.plugins import places
        before = places.revision()
        places.keep_only(enabled)
        if places.revision() != before:
            self._places_changed()
        self.rev += 1
        self.core.publish(now=False)

    # -- guest companions ----------------------------------------------------------------------
    def _seat_guests(self):
        """Each plugin on with a companion is aboard as a guest; the rest leave."""
        from voidcompass.overlays import guest_crew
        aboard = []
        port = self.server.port if self.server is not None and self.server.running else 0
        for plugin_id in self.enabled_ids() if port else ():
            manifest = self.active(plugin_id)
            guest = manifest.companion
            if not guest:
                continue
            face = (f"http://{plugin_id}.localhost:{port}/{guest['face']}?v={self.generation(plugin_id)}#vc={self.token(plugin_id)}&role=face"
                    if guest.get("face") else "")
            voice = self._voice_path(manifest)
            guest_crew.register(plugin_id, {"name": guest["name"], "role": guest["role"], "accent": guest["accent"],
                                            "face_url": face, "voice": voice, "speaker_id": self._speaker_id(manifest, voice),
                                            "effect": guest.get("effect") or "", "pitch": guest.get("pitch", 1.0),
                                            "say": guest.get("say") or {}, "watch": bool(guest.get("watch"))})
            # 5.8.7: its familiar, a second voice that speaks its turns of its lines, sharing its face page.
            familiar = guest.get("familiar")
            if familiar:
                sound = self._familiar_voice_path(manifest)
                guest_crew.register_familiar(plugin_id, {
                    "name": familiar["name"], "role": familiar["role"], "accent": familiar["accent"], "face_url": face,
                    "voice": sound, "speaker_id": self._speaker_id(manifest, sound, familiar.get("speaker"), "Its familiar's voice"),
                    "pace": familiar["pace"], "pitch": familiar.get("pitch", 1.0), "effect": familiar["effect"],
                    "say": guest.get("say") or {}, "watch": bool(guest.get("watch"))})
            else:
                guest_crew.register_familiar(plugin_id, None)
            aboard.append(plugin_id)
        guest_crew.keep_only(aboard)
        self._seat_officers([plugin_id for plugin_id in aboard if (self.active(plugin_id).companion or {}).get("watch")])

    def _seat_officers(self, plugin_ids):
        """A plugin companion that takes the watch joins the crew: chosen on its page, in the rota, with its own
        lines and story (plugins/persona). Its plugin turned off, it leaves (and the Watcher takes the watch)."""
        from voidcompass.core import companions
        from voidcompass.overlays import companion_personas, guest_crew, plugin_crew
        from voidcompass.plugins import persona as personas
        wanted = {}
        for plugin_id in plugin_ids:
            manifest = self.active(plugin_id)
            identity = guest_crew.key(plugin_id)
            built = self.personas.get(identity)
            if built is None or built[0] is not manifest:
                try:
                    built = self.personas[identity] = (manifest, personas.build(identity, manifest))
                except Exception as exc:
                    logging.exception("Plugin companion %s couldn't come aboard", plugin_id)
                    self._call_log(manifest, {"level": "error", "text": f"Couldn't take the watch: {exc}", "from": "void"})
                    continue
                for problem in built[1].problems:
                    self._call_log(manifest, {"level": "warn", "text": problem, "from": "void"})
            wanted[identity] = (manifest, built[1])
        changed = False
        config = self.core.config
        for identity, (manifest, persona) in wanted.items():
            for key, value in companions.defaults_for(identity).items():
                config.setdefault(key, value)
            guest = manifest.companion
            known = companions.PROFILES.get(identity)
            companions.register_plugin(identity, guest["name"], guest["role"], guest["description"], voice=bool(guest.get("voice")))
            companion_personas.register_plugin(identity, persona)
            if plugin_crew.SEATED.get(identity, {}).get("crew") is not persona.crew:
                # Its part in the crew's shared life: Coming Aboard, The Night Watch, banter, debriefs, orders...
                plugin_crew.seat(identity, guest["name"], persona.crew)
            changed = changed or known != companions.PROFILES.get(identity)
        for identity in companions.plugin_identities():
            if identity not in wanted:
                plugin_crew.unseat(identity)
                companions.unregister_plugin(identity)
                companion_personas.unregister_plugin(identity)
                changed = True
        if changed:
            refresh = self.core.service("companion_refresh")
            if callable(refresh):
                self.core.post(refresh, key="plugin-companions")

    # -- a guest's voice: a file in the plugin, or downloaded (when you ask) from where the plugin says ---
    @staticmethod
    def _voice_files(manifest):
        """What its voices download: the companion's model and config, then its familiar's (5.8.7), named for where
        they're kept beside each other."""
        from voidcompass.voice import voice_assets
        companion = manifest.companion or {}
        rows = []
        voice = companion.get("voice")
        if isinstance(voice, dict) and voice.get("model") and voice.get("config"):
            rows += [voice["model"], voice["config"]]
        own = (companion.get("familiar") or {}).get("voice")
        if isinstance(own, dict) and own.get("model") and own.get("config"):
            rows += [dict(own["model"], name=voice_assets.PLUGIN_FAMILIAR_NAMES[0]), dict(own["config"], name=voice_assets.PLUGIN_FAMILIAR_NAMES[1])]
        return rows

    def _voice_path(self, manifest):
        from voidcompass.voice import voice_assets
        voice = (manifest.companion or {}).get("voice")
        if isinstance(voice, str) and voice:
            return os.path.join(manifest.folder, *voice.split("/"))
        files = self._voice_files(manifest)
        if isinstance(voice, dict) and files and voice_assets.plugin_voice_installed(self.voice_base, manifest.id, files):
            return str(voice_assets.plugin_voice_model(self.voice_base, manifest.id))
        return ""

    def _familiar_voice_path(self, manifest):
        """5.8.7: its familiar's voice: its own (a file in the plugin, or downloaded with the companion's), else the
        companion's."""
        from voidcompass.voice import voice_assets
        own = ((manifest.companion or {}).get("familiar") or {}).get("voice")
        if isinstance(own, str) and own:
            return os.path.join(manifest.folder, *own.split("/"))
        if isinstance(own, dict):
            files = self._voice_files(manifest)
            installed = files and voice_assets.plugin_voice_installed(self.voice_base, manifest.id, files)
            return str(voice_assets.plugin_familiar_model(self.voice_base, manifest.id)) if installed else ""
        return self._voice_path(manifest)

    def _speaker_id(self, manifest, voice_path, speaker=None, whose="Its voice"):
        """5.8.7: the number Piper wants for a speaker (the companion's, or the one named), in a multi-speaker voice
        (None: its only one). A downloaded voice without that speaker speaks with its first, and its log says so."""
        if speaker is None:
            speaker = (manifest.companion or {}).get("speaker")
        if speaker in (None, "") or not voice_path:
            return None
        speakers, count = manifests.voice_speakers(voice_path + ".json")
        number = manifests.voice_speaker_id(speaker, speakers, count)
        if number is None:
            names = ", ".join(sorted(speakers, key=speakers.get)) or "only one"
            self._call_log(manifest, {"level": "warn", "text": f"{whose} has no speaker {speaker} ({names}): it speaks with its first."})
        return number

    def _voice_state(self, manifest):
        from voidcompass.voice import voice_assets
        companion = manifest.companion or {}
        voice = companion.get("voice")
        own = (companion.get("familiar") or {}).get("voice")
        files = self._voice_files(manifest)
        if not files:
            return {"kind": "file", "installed": True} if voice or own else None
        job = self.voice_jobs.get(manifest.id)
        credits = [row.get("credit") for row in (voice, own) if isinstance(row, dict) and row.get("credit")]
        return {"kind": "download", "installed": voice_assets.plugin_voice_installed(self.voice_base, manifest.id, files),
                "host": files[0]["url"].split("/")[2], "credit": "; ".join(credits),
                "bytes": sum(int(row["size"]) for row in files), "state": job.state() if job is not None else None}

    def companion_voice(self, identity):
        """5.8.7: a plugin companion's voice, for its page on the deck: whether its plugin brings one, whether it's on
        this PC, how big, whose, and the download under way. None when it isn't a plugin's companion that's on."""
        from voidcompass.overlays import guest_crew
        manifest = self.active(guest_crew.plugin_of(identity)) if guest_crew.is_guest(identity) else None
        if manifest is None or not manifest.companion:
            return None
        state = self._voice_state(manifest)
        if state is None:
            return {"plugin": manifest.id, "available": False}
        job = self.voice_jobs.get(manifest.id)
        return {"plugin": manifest.id, "available": True, "kind": state["kind"], "installed": bool(state["installed"]),
                "bytes": int(state.get("bytes") or 0), "credit": state.get("credit") or "", "host": state.get("host") or "",
                "download": job.state() if job is not None else None, "running": bool(job is not None and job.running())}

    def companion_voice_command(self, operation, identity):
        """5.8.7: DOWNLOAD, CANCEL or REMOVE on a plugin companion's page: its plugin's voice, as Settings › Plugins
        does it."""
        from voidcompass.overlays import guest_crew
        if operation not in ("voice_download", "voice_cancel", "voice_remove") or not guest_crew.is_guest(identity):
            return False
        return bool(self._voice_command(operation, guest_crew.plugin_of(identity)))

    def _voice_done(self, plugin_id, state):
        self._seat_guests()
        self.rev += 1
        if state.get("stage") == "failed":
            manifest = self.found.get(plugin_id)
            if manifest is not None:
                self._call_log(manifest, {"level": "error", "text": f"The voice didn't download: {state.get('error')}", "from": "void"})

    def _voice_command(self, operation, plugin_id):
        from voidcompass.voice import voice_assets
        manifest = self.found.get(plugin_id)
        files = self._voice_files(manifest) if manifest is not None else []
        if not files:
            return False
        job = self.voice_jobs.get(plugin_id)
        if operation == "voice_download":
            if job is not None and job.running():
                return False
            job = self.voice_jobs[plugin_id] = voice_assets.PluginVoiceDownload(plugin_id, files, base=self.voice_base, opener=self.voice_opener)
            return job.start(on_done=lambda state: self.core.post(lambda: self._voice_done(plugin_id, state),
                                                                  key=f"plugin-voice:{plugin_id}"))
        if operation == "voice_cancel":
            if job is not None:
                job.cancel()
            return True
        if operation == "voice_remove":
            if job is not None and job.running():
                return False
            done = voice_assets.remove_plugin_voice(self.voice_base, plugin_id)
            self.voice_jobs.pop(plugin_id, None)
            self._seat_guests()
            return done
        return False

    def guest_talk(self, text, voice=False):
        """TALK words that open with a guest's name go to its plugin (it answers with companion.reply)."""
        if self.talk_command(text, voice):
            return True                 # 5.8.7: one of a plugin's commands
        from voidcompass.overlays import guest_crew
        found = guest_crew.addressed(text)
        if found is None:
            return False
        key, rest = found
        plugin_id = key[len(guest_crew.PREFIX):]
        if self.plugin(plugin_id) is None:
            return False
        from voidcompass.core import companions
        if companions.identity(self.core.config) == key:
            return False            # on watch, it answers TALK like any of the crew (commands, lookups, its lines)
        persona = (self.personas.get(key) or (None, None))[1]
        if key in companions.IDENTITIES and getattr(persona, "talk", "crew") == "crew":
            return False            # one of the crew: off watch it answers as they do, in its own words
        mind = self.core.companion_mind()
        if mind is not None and hasattr(mind, "memory"):
            with mind.lock:
                history = mind.memory.setdefault("talk", [])
                history.append({"at": round(time.time(), 1), "you": " ".join(str(text or "").split())[:400], "it": "",
                                "guest": (guest_crew.get(key) or {}).get("name", ""), **({"voice": True} if voice else {})})
                del history[:-50]
        self.bus.publish("plugin", {"kind": "talk", "text": rest, "said": " ".join(str(text or "").split())[:400],
                                    "voice": bool(voice)}, plugin_id)
        return True

    # -- overlay slots ----------------------------------------------------------------------
    def slots(self):
        """{slot attr: "<plugin id>/<overlay id>"}."""
        from voidcompass.core.overlay_registry import PLUGIN_SLOT_ATTRS
        return {attr: str(bound) for attr, bound in (self.core.config.get("plugin_overlay_slots") or {}).items()
                if attr in PLUGIN_SLOT_ATTRS}

    def _bound(self, attr):
        """The (manifest, overlay row) in a slot, when its plugin is on."""
        plugin_id, _, overlay_id = self.slots().get(attr, "").partition("/")
        manifest = self.active(plugin_id)
        row = manifest.overlay(overlay_id) if manifest is not None else None
        return (manifest, row) if row is not None else (None, None)

    def _bind_slots(self):
        """Each overlay of a plugin that's on gets a slot (and is switched on); a slot whose plugin went off is freed."""
        from voidcompass.core.overlay_registry import OVERLAY_SPEC_BY_ATTR, PLUGIN_SLOT_ATTRS
        config = self.core.config
        slots = self.slots()
        enabled = set(self.enabled_ids())
        changed = False
        for attr, bound in list(slots.items()):
            plugin_id, _, overlay_id = bound.partition("/")
            if plugin_id not in enabled or self.active(plugin_id).overlay(overlay_id) is None:
                slots.pop(attr)
                config[OVERLAY_SPEC_BY_ATTR[attr].enabled_key] = False
                changed = True
        for plugin_id in sorted(enabled):
            for row in self.active(plugin_id).overlays:
                key = f"{plugin_id}/{row['id']}"
                if key in slots.values():
                    continue
                free = next((attr for attr in PLUGIN_SLOT_ATTRS if attr not in slots), None)
                if free is None:
                    self._call_log(self.active(plugin_id), {"level": "warn", "text": f"No overlay slot left for {row['title']} "
                                                                   f"({len(PLUGIN_SLOT_ATTRS)} plugin overlays at once)", "from": "void"})
                    continue
                slots[free] = key
                config[OVERLAY_SPEC_BY_ATTR[free].enabled_key] = True
                changed = True
        if changed:
            config["plugin_overlay_slots"] = slots
            self.core.save()
            apply = self.core.service("apply_overlay_toggles")
            if callable(apply):
                self.core.post(apply, key="plugin-overlay-toggles")
        for attr in slots:
            self.core.post(lambda attr=attr: self._push_slot(attr), key=f"plugin-slot:{attr}")

    def slot_label(self, attr):
        """Overlay Studio's (label, short label) for a bound slot, else None."""
        manifest, row = self._bound(attr)
        if manifest is None:
            return None
        return f"{row['title']} ({manifest.name})", row["title"].upper()[:14]

    def slot_model(self, attr):
        """What a slot's page draws: the plugin overlay's address and its model; None hides it."""
        manifest, row = self._bound(attr)
        if manifest is None or self.server is None or not self.server.running:
            return None
        with self.lock:
            model = self.overlay_models.get((manifest.id, row["id"]))
        if model is None:
            return None
        url = (f"http://{manifest.id}.localhost:{self.server.port}/{row['file']}?v={self.generation(manifest.id)}"
               f"#vc={self.token(manifest.id)}&role=overlay&overlay={row['id']}")
        return {"url": url, "model": model, "plugin": manifest.id, "overlay": row["id"], "title": row["title"],
                "sound": "notify" in manifest.permissions,
                "width": row["width"], "height": row["height"]}

    def _push_slot(self, attr):
        hud = self.core.overlay(attr)
        if hud is not None and hasattr(hud, "update"):
            hud.update(self.slot_model(attr))

    def push_overlay(self, plugin_id, overlay_id):
        for attr, bound in self.slots().items():
            if bound == f"{plugin_id}/{overlay_id}":
                self._push_slot(attr)

    def overlay_opened(self, attr):
        if attr in self.slots():
            self._push_slot(attr)

    def _api(self):
        get = self.core.service("local_api")
        try:
            return get() if callable(get) else None
        except Exception:
            return None

    def _heard(self, kind, data):
        """Everything the Local API hears (any thread), passed on while plugins are on."""
        if self.server is not None and self.server.running:
            self.bus.publish(kind, data)

    # -- the server's questions --------------------------------------------------------
    def poll(self, manifest, since, wait):
        """What this plugin may hear after ``since`` (-1: from now)."""
        if since < 0:
            return {"seq": self.bus.seq, "events": []}
        deadline = time.monotonic() + wait
        while True:
            # Everything up to ``latest`` is looked at, so nothing published meanwhile is skipped.
            latest = self.bus.seq
            seen = [row for row in self.bus.since(since) if row["seq"] <= latest]
            if len(seen) > EVENT_LIMIT:
                seen = seen[:EVENT_LIMIT]
                latest = seen[-1]["seq"]
            rows = [row for row in (self._for(manifest, row) for row in seen) if row is not None]
            if rows or time.monotonic() >= deadline or self.server is None or not self.server.running:
                return {"seq": latest, "events": rows}
            since = latest
            self.bus.wait(latest, max(0.0, deadline - time.monotonic()))

    def _for(self, manifest, row):
        kind = row["type"]
        if kind == "plugin":
            if row["plugin"] not in (None, manifest.id):
                return None
        elif kind == "journal":
            if not manifest.allows("journal") or not manifest.wants_event((row["data"] or {}).get("event")):
                return None
        elif not manifest.allows("read"):
            return None
        return {"seq": row["seq"], "type": kind, "at": row["at"], "data": row["data"]}

    def call(self, manifest, method, args):
        """One SDK call (on the server's thread). Raises PluginError."""
        args = args if isinstance(args, dict) else {}
        handler = getattr(self, "_call_" + method.replace(".", "_"), None) if re.fullmatch(r"[a-z]+(\.[a-z_]+)?", method) else None
        if handler is None:
            raise PluginError(404, f"No SDK call named {method!r}")
        if method not in ("alive", "log"):
            self.call_times.setdefault(manifest.id, deque(maxlen=600)).append(time.monotonic())
        return handler(manifest, args)

    def _need(self, manifest, permission):
        if not manifest.allows(permission):
            raise PluginError(403, f"{manifest.name} didn't ask for the {permission} permission (plugin.json)")

    def _pace(self, manifest, kind):
        now = time.monotonic()
        key = (manifest.id, kind)
        if now - self.paced.get(key, -1e9) < PACE_S[kind]:
            raise PluginError(429, f"Too often: one {kind} every {PACE_S[kind]:g} s")
        self.paced[key] = now

    def _on_main(self, function, *args):
        api = self._api()
        run = getattr(api, "run_on_main", None)
        # Already on the app's thread (a Settings button: undo), it runs now; waiting for itself would never end.
        if not callable(run) or threading.get_ident() == self._main_ident:
            return function(*args)
        done, box = threading.Event(), {}

        def task():
            self._main_ident = threading.get_ident()
            try:
                box["value"] = function(*args)
            except Exception as exc:
                box["error"] = exc
            finally:
                done.set()

        if run(task) is False or not done.wait(MAIN_TIMEOUT_S):
            raise PluginError(503, "Void Compass is busy; try again")
        if "error" in box:
            error = box["error"]
            status = getattr(error, "status", 500)
            raise PluginError(status, getattr(error, "message", str(error)))
        return box.get("value")

    # The whole Local API, as documented in api.md.
    def _call_api(self, manifest, args):
        api = self._api()
        if api is None:
            raise PluginError(503, "The Local API isn't there")
        method = str(args.get("method") or "GET").upper()
        path = "/" + str(args.get("path") or "").strip().removeprefix("/api/v1").lstrip("/")
        path = path.split("?", 1)[0].rstrip("/") or "/"
        if BLOCKED_PATHS.match(path):
            raise PluginError(403, f"{path} isn't for plugins (events come through void.on)")
        from voidcompass.services.local_api import ApiError, PREFIX, _Raw, _Request, _Stream, redact
        try:
            route, groups = api._match(method, PREFIX + ("" if path == "/" else path))
        except ApiError as exc:
            raise PluginError(exc.status, exc.message)
        _method, _pattern, function, control = route
        self._need(manifest, "control" if control or method != "GET" else "read")
        query = {str(key): str(value) for key, value in (args.get("query") or {}).items()}
        body = args.get("body") if isinstance(args.get("body"), dict) else {}
        try:
            result = function(_Request(query, body, "plugin:" + manifest.id), *groups)
        except ApiError as exc:
            raise PluginError(exc.status, exc.message)
        if control or method != "GET":
            self._activity(manifest.id, "api", f"{method} {path}")
        if isinstance(result, _Stream):
            raise PluginError(403, "Streams aren't for plugins (events come through void.on)")
        if isinstance(result, _Raw):
            return result.body
        return redact(result if result is not None else {"ok": True})

    # -- everything you could do from the deck (5.8.7): plugins/access says what's closed -------------------
    def _deck(self, name):
        service = self.core.service(name)
        if not callable(service):
            raise PluginError(503, "The command deck isn't there")
        return service

    def _call_deck_command(self, manifest, args):
        self._need(manifest, "control")
        page, operation = str(args.get("page") or "").casefold(), str(args.get("operation") or "").casefold()
        payload = args.get("payload") if isinstance(args.get("payload"), dict) else {}
        why = access.check_command(page, operation, payload, manifest.permissions)
        if why:
            raise PluginError(403, why)
        done = bool(self._on_main(self._deck("deck_command"), {**payload, "page": page, "operation": operation}))
        if done:
            self._activity(manifest.id, "command", f"{page} › {operation}")
        return done

    def _call_deck_action(self, manifest, args):
        """One of the deck's own actions (Overlay Studio's, the music player's, themes, layouts...)."""
        self._need(manifest, "control")
        action = str(args.get("action") or "").casefold()
        payload = args.get("payload") if isinstance(args.get("payload"), dict) else {}
        why = access.check_action(action, payload, manifest.permissions)
        if why:
            raise PluginError(403, why)
        done = bool(self._on_main(self._deck("deck_action"), {**payload, "action": action}))
        if done:
            self._activity(manifest.id, "command", f"{action}" + (f" › {payload['operation']}" if payload.get("operation") else ""))
        return done

    def _call_deck_commands(self, manifest, args):
        """What vc.deck.command and vc.deck.action can send (web/plugin-sdk/deck-commands.json)."""
        import json
        try:
            with open(os.path.join(sdk_dir(), "deck-commands.json"), encoding="utf-8") as handle:
                return json.load(handle)
        except (OSError, ValueError):
            raise PluginError(404, "The deck's command list isn't there")

    def _call_deck_data(self, manifest, args):
        self._need(manifest, "read")
        page = str(args.get("page") or "overview").casefold()
        if page in ("settings", "plugins"):
            raise PluginError(403, "Settings are read with vc.config.get (keys hidden)")
        if page in ("overview", "dashboard"):
            return self._call_api(manifest, {"method": "GET", "path": "/dashboard"})
        workspace = self._on_main(self._deck("deck_workspace"), page) or {}
        if not workspace.get("ready"):
            raise PluginError(404, str(workspace.get("error") or f"No page called {page!r}"))
        from voidcompass.services.local_api import redact
        return redact(_no_tokens(workspace.get("data")))

    def _call_deck_picture(self, manifest, args):
        """A postcard's or a screenshot's picture, small, as their albums show it (an id from vc.deck.data)."""
        import base64
        self._need(manifest, "read")
        kind = str(args.get("kind") or "")
        album = {"postcard": "postcard_album", "postcard-full": "postcard_album", "screenshot": "screenshot_album"}.get(kind)
        picture_id = str(args.get("id") or "")
        if album is None or not PICTURE_ID.fullmatch(picture_id):
            raise PluginError(400, "vc.deck.picture: a postcard (small, or postcard-full) or a screenshot, by its id")
        keepsakes = self.core.feature("keepsakes")
        try:
            found = getattr(keepsakes, album)() if keepsakes is not None else None
            data = (found.full(picture_id) if kind == "postcard-full" else found.thumb(picture_id)) if found is not None else None
        except Exception as exc:
            logging.debug("Plugin picture %s skipped: %s", picture_id, exc)
            data = None
        if not data:
            raise PluginError(404, "There's no picture with that id")
        return {"base64": base64.b64encode(data).decode("ascii"), "type": "image/png" if data[:4] == b"\x89PNG" else "image/jpeg"}

    def _call_deck_show(self, manifest, args):
        self._need(manifest, "control")
        page = str(args.get("page") or "").casefold()
        if page in access.CLOSED_PAGES:
            raise PluginError(403, "Plugins don't open the plugins' own settings")
        return bool(self._on_main(self._deck("show_page"), page))

    def _call_config_get(self, manifest, args):
        self._need(manifest, "settings")
        import json
        from voidcompass.services.local_api import redact
        config = self.core.config
        keys = args.get("keys")
        chosen = {key: config[key] for key in (keys if isinstance(keys, list) else list(config)) if key in config}
        return redact(json.loads(json.dumps(chosen, default=str)))

    def _call_config_set(self, manifest, args):
        """Settings, as you'd change them: Settings' own (checked and applied there), and any other setting that keeps
        its kind. Never keys, the PC's paths, the plugins' switches, the Local API's doors or the updater."""
        self._need(manifest, "settings")
        values = args.get("values") if isinstance(args.get("values"), dict) else {}
        changed, refused, before = self._apply_settings(values)
        for key in changed:
            self._activity(manifest.id, "setting", f"{key}: {_shown(before.get(key))} → {_shown(self.core.config.get(key))}",
                           undo={"key": key, "value": before.get(key)})
        return {"changed": changed, "refused": refused}

    def _apply_settings(self, values):
        """(changed, refused, before): Settings' own through its save, any other existing setting that keeps its kind."""
        from voidcompass.dashboard.html_dashboard import SETTINGS_FIELDS
        config = self.core.config
        refused, through_settings, direct = {}, {}, {}
        for key, value in values.items():
            key = str(key)
            why = access.check_setting(key)
            if why is None and key not in SETTINGS_FIELDS:
                if key not in config:
                    why = "There's no such setting"
                elif not access.same_kind(config[key], value):
                    why = f"It takes a {type(config[key]).__name__}, as it has now"
            if why:
                refused[key] = why
            elif key in SETTINGS_FIELDS:
                through_settings[key] = value
            else:
                direct[key] = value
        before = {key: config.get(key) for key in (*through_settings, *direct)}

        def apply():
            changed = []
            if through_settings:
                self._deck("deck_command")({"page": "settings", "operation": "save", "values": through_settings})
                for key, value in through_settings.items():
                    if config.get(key) == value or config.get(key) != before[key]:
                        changed.append(key)
                    else:
                        refused[key] = "Settings didn't take that value"
            if direct:
                config.update(direct)
                changed.extend(direct)
                self._deck("persist_config")()
                if any(key.startswith("ui_theme") or key.startswith("ui_custom") for key in direct):
                    self._deck("apply_theme")()
                toggles = self.core.service("apply_overlay_toggles")
                if callable(toggles):
                    toggles()
                self._deck("deck_publish")(immediate=True)
            return [key for key in changed if before.get(key) != config.get(key)]

        changed = self._on_main(apply) if through_settings or direct else []
        return changed, refused, before

    # -- what plugins did (5.8.7): Settings › Plugins › ACTIVITY, kept per commander ---------------------------
    ACTIVITY_KEPT = 400

    def _activity_path(self):
        return self.core.profile_file("plugin-activity.json")

    def _activity_rows(self):
        import json
        profile = self.core.profile()
        if self._activity_cache is None or self._activity_cache[0] != profile:
            try:
                with open(self._activity_path(), encoding="utf-8") as handle:
                    rows = json.load(handle)
                rows = rows if isinstance(rows, list) else []
            except (OSError, ValueError):
                rows = []
            self._activity_cache = (profile, rows)
        return self._activity_cache[1]

    def _activity(self, plugin_id, kind, text, undo=None, by_you=False):
        """One thing a plugin changed (or you changed about it), with how to put it back when there's a way."""
        import json
        with self.lock:
            rows = self._activity_rows()
            self._activity_seq += 1
            manifest = self.found.get(plugin_id)
            rows.append({"id": f"{int(time.time() * 1000)}-{self._activity_seq}", "at": round(time.time(), 1),
                         "plugin": plugin_id, "name": manifest.name if manifest else plugin_id, "kind": kind,
                         "text": str(text)[:300], **({"undo": undo} if undo else {}), **({"by_you": True} if by_you else {})})
            del rows[:-self.ACTIVITY_KEPT]
            try:
                part = self._activity_path() + ".part"
                with open(part, "w", encoding="utf-8") as handle:
                    json.dump(rows, handle)
                os.replace(part, self._activity_path())
            except OSError:
                logging.debug("Plugin activity not saved", exc_info=True)

    def activity(self, plugin_id=None, limit=60):
        with self.lock:
            rows = [dict(row) for row in self._activity_rows() if plugin_id is None or row["plugin"] == plugin_id]
        return rows[-limit:][::-1]

    def _undo(self, activity_id):
        """Puts a setting a plugin changed back, if nothing changed it since."""
        with self.lock:
            row = next((row for row in self._activity_rows() if row.get("id") == activity_id), None)
        undo = (row or {}).get("undo")
        if not undo or row.get("undone"):
            return False
        changed, _refused, _before = self._apply_settings({undo["key"]: undo["value"]})
        if undo["key"] not in changed:
            return False
        with self.lock:
            row["undone"] = True
        self._activity(row["plugin"], "undo", f"You put {undo['key']} back: {_shown(undo['value'])}", by_you=True)
        return True

    # -- forgetting a plugin: its data, files, settings and voice, for every commander --------------------------
    def _forget(self, plugin_id):
        import json
        import shutil
        from voidcompass.core.config import PROFILE_CONFIG_NAME
        from voidcompass.plugins import places
        if plugin_id in self.enabled_ids() or not manifests.ID_PATTERN.match(plugin_id):
            return False
        config = self.core.config
        profiles = {self.core.profile(), *((config.get("commander_profiles") or {}).keys())}
        prefix = f"plugin-{plugin_id}_"
        for profile in [item for item in profiles if item]:
            for name in (os.path.join("plugins", f"{plugin_id}.json"), os.path.join("plugin-files", plugin_id)):
                target = self.core.profile_file(name, profile)
                if os.path.isdir(target):
                    shutil.rmtree(target, ignore_errors=True)
                elif os.path.isfile(target):
                    os.remove(target)
            settings_file = self.core.profile_file(PROFILE_CONFIG_NAME, profile)
            try:
                with open(settings_file, encoding="utf-8") as handle:
                    saved = json.load(handle)
                if isinstance(saved, dict) and any(key.startswith(prefix) for key in saved):
                    with open(settings_file, "w", encoding="utf-8") as handle:
                        json.dump({key: value for key, value in saved.items() if not key.startswith(prefix)}, handle, indent=2)
            except (OSError, ValueError):
                pass
        for key in [key for key in config if key.startswith(prefix)]:
            config.pop(key, None)
        for key in ("plugins_granted", "plugins_declined", "plugin_hotkeys"):
            value = dict(config.get(key) or {})
            for item in [item for item in value if item == plugin_id or str(item).startswith(plugin_id + "/")]:
                value.pop(item, None)
            config[key] = value
        config["plugins_dev"] = [item for item in config.get("plugins_dev") or () if item != plugin_id]
        with self.lock:
            self.stores = {key: store for key, store in self.stores.items() if key[1] != plugin_id}
            rows = self._activity_rows()
            rows[:] = [row for row in rows if row["plugin"] != plugin_id]
            self.logs.pop(plugin_id, None)
        places.clear(plugin_id)
        try:
            from voidcompass.voice import voice_assets
            voice_assets.remove_plugin_voice(self.voice_base, plugin_id)
        except Exception:
            logging.debug("No voice to forget for %s", plugin_id, exc_info=True)
        shutil.rmtree(self.cache_root(plugin_id), ignore_errors=True)       # 5.8.7: its cache
        self.core.save()
        return True

    # -- the watchdog: a main.js that stops answering is started again (once), then shown as stuck --------------
    tick_s = 10.0
    QUIET_S = 45.0

    def _call_alive(self, manifest, args):
        self.alive[manifest.id] = time.monotonic()
        return True

    def health(self, plugin_id):
        """running, starting, not answering (stuck), or off; and its calls in the last minute."""
        manifest = self.active(plugin_id)
        now = time.monotonic()
        calls = [at for at in self.call_times.get(plugin_id, ()) if now - at < 60]
        if manifest is None:
            return {"state": "off", "calls_per_minute": 0}
        if not manifest.main:
            return {"state": "running", "calls_per_minute": len(calls)}
        seen = self.alive.get(plugin_id)
        started = self.started.get(plugin_id, now)
        if seen is None:
            state = "starting" if now - started < self.QUIET_S else "stuck"
        else:
            state = "running" if now - seen < self.QUIET_S else "stuck"
        return {"state": state, "calls_per_minute": len(calls), "restarts": self.restarts.get(plugin_id, 0)}

    def _restart(self, plugin_id, by_you=False):
        self._bump(plugin_id)
        self.alive.pop(plugin_id, None)
        self.started[plugin_id] = time.monotonic()
        self._call_log(self.found[plugin_id], {"level": "warn", "from": "void",
                                               "text": "Started again" + (" (you asked)" if by_you else ": main.js stopped answering")})
        self.rev += 1
        self.core.publish(now=False)

    def tick(self, now):
        for plugin_id in self.enabled_ids():
            manifest = self.active(plugin_id)
            if manifest is None or not manifest.main:
                continue
            self.started.setdefault(plugin_id, time.monotonic())
            if self.health(plugin_id)["state"] == "stuck" and self.restarts.get(plugin_id, 0) < 1:
                self.restarts[plugin_id] = self.restarts.get(plugin_id, 0) + 1
                self._restart(plugin_id)

    # -- adding to Void Compass's own pages, overlays and TALK (5.8.7) ---------------------------------------
    def _call_places_note(self, manifest, args):
        """A line about a system or a body, where Void Compass shows that place (plugins/places)."""
        self._need(manifest, "extend")
        from voidcompass.plugins import places
        try:
            row = places.note(manifest.id, manifest.name, (manifest.companion or {}).get("accent"), args.get("id"),
                              args.get("system"), args.get("body"), args.get("text"), args.get("label"), args.get("coords"))
        except ValueError as exc:
            raise PluginError(400, str(exc))
        self._places_changed()
        return row

    def _call_places_set(self, manifest, args):
        """All its notes at once, in place of the ones it had."""
        self._need(manifest, "extend")
        from voidcompass.plugins import places
        before = places.revision()
        count = places.replace(manifest.id, manifest.name, (manifest.companion or {}).get("accent"), args.get("notes"))
        if places.revision() != before:
            self._places_changed()
        return count

    def _call_places_clear(self, manifest, args):
        self._need(manifest, "extend")
        from voidcompass.plugins import places
        removed = places.clear(manifest.id, args.get("id"))
        if removed:
            self._places_changed()
        return removed

    def _call_places_list(self, manifest, args):
        self._need(manifest, "extend")
        from voidcompass.plugins import places
        return [row for row in places.every() if row["plugin"] == manifest.id]

    def _places_changed(self):
        refresh = self.core.service("places_refresh")
        if callable(refresh):
            self.core.post(refresh, key="plugin-places")

    def _call_cues_add(self, manifest, args):
        """Something to do now, in the Mission Directive and the Focused Log (until it's done or its minutes pass)."""
        self._need(manifest, "extend")
        cue_id = str(args.get("id") or "cue")[:40]
        title = " ".join(str(args.get("title") or "").split())[:120]
        if not title:
            raise PluginError(400, "A cue needs a title")
        minutes = max(1.0, min(720.0, float(args.get("minutes") or 30)))
        with self.lock:
            self.plugin_cues[(manifest.id, cue_id)] = {
                "plugin": manifest.id, "id": cue_id, "title": title, "by": manifest.name,
                "detail": " ".join(str(args.get("detail") or "").split())[:240], "score": args.get("score") or 60,
                "severity": "warn" if args.get("severity") == "warn" else "info", "body": str(args.get("body") or "")[:80],
                "until": time.time() + minutes * 60}
        self._deck_redraw()
        return True

    def _call_cues_clear(self, manifest, args):
        self._need(manifest, "extend")
        with self.lock:
            keys = [key for key in self.plugin_cues if key[0] == manifest.id and (args.get("id") is None or key[1] == str(args["id"]))]
            for key in keys:
                self.plugin_cues.pop(key, None)
        if keys:
            self._deck_redraw()
        return len(keys)

    def cues(self):
        """The plugins' cues still standing, for the Mission Directive's field cues."""
        now = time.time()
        enabled = set(self.enabled_ids())
        with self.lock:
            for key in [key for key, row in self.plugin_cues.items() if row["until"] < now or key[0] not in enabled]:
                self.plugin_cues.pop(key, None)
            return [dict(row) for row in self.plugin_cues.values()]

    def _deck_redraw(self):
        publish = self.core.service("deck_publish")
        if callable(publish):
            self.core.post(lambda: publish(immediate=True), key="plugin-deck-redraw")

    # Things you say in TALK (plugin.json "commands"): the plugin hears "command", answers with vc.talk.reply.
    _CALL_WORDS = re.compile(r"^(?:(?:hey|hi|ok|okay)\s+)?")

    @staticmethod
    def _words(text):
        return " ".join(re.sub(r"[^a-z0-9' ]+", " ", str(text or "").casefold()).split())

    def talk_command(self, text, voice=False):
        """TALK words that are one of a plugin's commands go to it: True when one was."""
        from voidcompass.core import companions
        words = self._CALL_WORDS.sub("", self._words(text))
        for name in sorted({self._words(name) for name in companions.NAMES.values()} | {"watcher"}, key=len, reverse=True):
            if name and (words.startswith(name + " ")):
                words = words[len(name) + 1:]
                break
        best = None
        for plugin_id in self.enabled_ids():
            manifest = self.active(plugin_id)
            if "extend" not in manifest.permissions:
                continue
            for command in manifest.commands:
                for phrase in command["say"]:
                    phrase = self._words(phrase)
                    if phrase and (words == phrase or words.startswith(phrase + " ")) and (best is None or len(phrase) > len(best[2])):
                        best = (manifest, command, phrase)
        if best is None:
            return False
        manifest, command, phrase = best
        mind = self.core.companion_mind()
        said = " ".join(str(text or "").split())[:400]
        if mind is not None and hasattr(mind, "memory"):
            with mind.lock:
                history = mind.memory.setdefault("talk", [])
                history.append({"at": round(time.time(), 1), "you": said, "it": "", "plugin": manifest.name,
                                **({"voice": True} if voice else {})})
                del history[:-50]
        self.bus.publish("plugin", {"kind": "command", "id": command["id"], "text": words[len(phrase):].strip(),
                                    "said": said, "voice": bool(voice)}, manifest.id)
        return True

    def _call_talk_reply(self, manifest, args):
        """Its answer to something you said (a command): the companion on watch says it, and TALK keeps it."""
        self._need(manifest, "extend")
        text = " ".join(str(args.get("text") or "").split())[:400]
        if not text:
            raise PluginError(400, "Give it some words")
        self._pace(manifest, "reply")
        api = self._api()

        def answer():
            api.provider.api_watcher_thought(text, str(args.get("heading") or manifest.name)[:40].upper(), bool(args.get("aloud")))
            mind = self.core.companion_mind()
            if mind is not None and hasattr(mind, "memory"):
                with mind.lock:
                    history = mind.memory.setdefault("talk", [])
                    for row in reversed(history[-5:]):
                        if row.get("plugin") == manifest.name and not row.get("it"):
                            row["it"] = text
                            break
            return True

        return self._on_main(answer)

    # -- its own shortcut keys (5.8.7): you choose the keys in Settings › Plugins; the deck registers them -------
    def hotkey_bindings(self):
        """{"plugin:<id>/<hotkey id>": "Ctrl+Alt+B"}: the keys you chose for the plugins that are on."""
        chosen = self.core.config.get("plugin_hotkeys") or {}
        out = {}
        for plugin_id in self.enabled_ids():
            for row in self.active(plugin_id).hotkeys:
                key = f"{plugin_id}/{row['id']}"
                if chosen.get(key):
                    out[f"plugin:{key}"] = chosen[key]
        return out

    def hotkey(self, action):
        """One of a plugin's keys was pressed: it hears "hotkey"."""
        plugin_id, _, hotkey_id = str(action).removeprefix("plugin:").partition("/")
        manifest = self.active(plugin_id)
        if manifest is None or not any(row["id"] == hotkey_id for row in manifest.hotkeys):
            return False
        self.bus.publish("plugin", {"kind": "hotkey", "id": hotkey_id}, plugin_id)
        return True

    def _set_hotkey(self, plugin_id, hotkey_id, keys):
        """Your key for one of its shortcuts ("" clears it): refused when it's taken."""
        from voidcompass.core.global_hotkeys import normalize_hotkey, validate_hotkey_bindings
        from voidcompass.core.overlay_registry import OVERLAY_HOTKEY_SPECS
        manifest = self.found.get(plugin_id)
        if manifest is None or not any(row["id"] == hotkey_id for row in manifest.hotkeys):
            return False
        try:
            canonical = normalize_hotkey(keys) if keys else ""
        except ValueError:
            return False
        config = self.core.config
        chosen = dict(config.get("plugin_hotkeys") or {})
        key = f"{plugin_id}/{hotkey_id}"
        if canonical:
            others = {action: config.get(config_key, "") for action, config_key, _label, _attr in OVERLAY_HOTKEY_SPECS}
            others.update({f"plugin:{name}": value for name, value in chosen.items() if name != key})
            _normal, errors = validate_hotkey_bindings({**others, f"plugin:{key}": canonical})
            if f"plugin:{key}" in errors:
                return False
            chosen[key] = canonical
        else:
            chosen.pop(key, None)
        config["plugin_hotkeys"] = chosen
        self.core.save()
        self._hotkeys_changed()
        return True

    def _hotkeys_changed(self):
        bindings = self.hotkey_bindings()
        if bindings == self._hotkeys_shown:
            return
        self._hotkeys_shown = bindings
        configure = self.core.service("configure_hotkeys")
        if callable(configure):
            self.core.post(lambda: configure(announce=False), key="plugin-hotkeys")

    # -- sounds (5.8.7): a file of its own, played in its frame (main.js asks its host page) -----------------
    def _call_sound(self, manifest, args):
        self._need(manifest, "notify")
        if args.get("generated"):
            # Sound it made (a WAV, MP3 or OGG it built): played by its own page, never touching the PC.
            size = int(args.get("bytes") or 0) if str(args.get("bytes") or "0").isdigit() else 0
            if not 0 < size <= MAX_GENERATED_SOUND:
                raise PluginError(400, f"A sound it made is 1 byte to {MAX_GENERATED_SOUND // 1048576} MB")
            self._pace(manifest, "sound")
            return {"generated": True}
        name = str(args.get("file") or "").replace("\\", "/")
        if not SOUND_FILE.match(name) or ".." in name.split("/"):
            raise PluginError(400, "A sound is a .mp3, .ogg or .wav file in the plugin")
        if not os.path.isfile(os.path.join(manifest.folder, *name.split("/"))):
            raise PluginError(404, f"There's no {name} in the plugin")
        self._pace(manifest, "sound")
        return {"file": name}

    # -- the galaxy, as Void Compass looks it up (5.8.7): its EDSM and Spansh lookups, cached and paced --------
    def _call_galaxy(self, manifest, args):
        self._need(manifest, "read")
        kind = str(args.get("kind") or "")
        if kind == "region":
            return self._galaxy_regions(args.get("position"))
        name = " ".join(str(args.get("system") or "").split())[:80]
        if kind not in GALAXY_KINDS or not name:
            raise PluginError(400, f"vc.galaxy: one of {', '.join(GALAXY_KINDS)}, for a system by name")
        self._pace(manifest, "galaxy")
        lookup = self._deck("galaxy_lookup")
        try:
            return lookup(kind, name, {"service": str(args.get("service") or "")[:60], "size": args.get("size")})
        except TimeoutError:
            raise PluginError(504, "The galaxy didn't answer in time")
        except LookupError as exc:
            raise PluginError(404, str(exc))

    @staticmethod
    def _galaxy_regions(position):
        """The Codex's regions of the galaxy (worked out here, nothing asked of anyone): {id, name} for a position
        [x, y, z], or a list of them for a list of positions (null outside the galaxy)."""
        from voidcompass.exploration.galactic_regions import find_region

        def one(point):
            try:
                found = find_region(float(point[0]), float(point[1]), float(point[2]))
            except (TypeError, ValueError, IndexError, KeyError):
                return None
            return {"id": found[0], "name": found[1]} if found else None

        if isinstance(position, list) and position and all(isinstance(point, (list, tuple)) for point in position):
            if len(position) > GALAXY_REGIONS_MAX:
                raise PluginError(400, f"vc.galaxy.region: up to {GALAXY_REGIONS_MAX} positions at once")
            return [one(point) for point in position]
        if isinstance(position, (list, tuple)) and len(position) == 3:
            return one(position)
        raise PluginError(400, "vc.galaxy.region: a position [x, y, z], or a list of them")

    # -- stream chat (5.8.7): its own !commands; it answers with vc.stream.reply, as the companion does -------------
    def stream_command(self, command, rest, who):
        """A viewer's !command that's one of a plugin's: it hears "stream". True when one was."""
        for plugin_id in self.enabled_ids():
            manifest = self.active(plugin_id)
            row = next((row for row in manifest.stream if row["command"] == str(command).casefold()), None)
            if row is None:
                continue
            with self.lock:
                self._stream_seq += 1
                ask = f"{self._stream_seq}"
                self.stream_asks[ask] = {"plugin": plugin_id, "who": dict(who), "command": row["command"], "at": time.time()}
                for old in [key for key, value in self.stream_asks.items() if time.time() - value["at"] > 120]:
                    self.stream_asks.pop(old, None)
            self.bus.publish("plugin", {"kind": "stream", "id": row["id"], "ask": ask, "text": str(rest or "")[:200],
                                        "who": str(who.get("name") or ""), "mod": who.get("badge") in ("mod", "broadcaster")},
                             plugin_id)
            return True
        return False

    def stream_help(self):
        return [f"!{row['command']}" for plugin_id in self.enabled_ids() for row in self.active(plugin_id).stream]

    def _call_stream_reply(self, manifest, args):
        self._need(manifest, "extend")
        text = " ".join(str(args.get("text") or "").split())[:300]
        key = str(args.get("ask") or "")
        with self.lock:
            ask = self.stream_asks.get(key)
            if not text or ask is None or ask["plugin"] != manifest.id:
                raise PluginError(400, "stream.reply answers a viewer's command it heard (its ask), once")
            self._pace(manifest, "stream")
            self.stream_asks.pop(key, None)
        reply = self.core.service("stream_reply")
        if not callable(reply):
            raise PluginError(409, "Stream chat isn't on")
        return bool(self._on_main(reply, ask["who"], f"!{ask['command']}", text))

    # -- getting plugins (5.8.7): from a zip, and their newer versions ---------------------------------------------
    def install_zip(self, data, replace=False):
        """A plugin's zip, unpacked into the plugins folder (plugins/installer). {"ok", "id", "message"}."""
        from voidcompass.plugins import installer
        try:
            done = installer.install(bytes(data or b""), plugins_dir(), replace=bool(replace))
        except installer.InstallError as exc:
            self.last_install = {"ok": False, "id": exc.plugin_id, "message": exc.message,
                                 "installed": bool(exc.plugin_id and exc.plugin_id in self.found)}
            return dict(self.last_install)
        manifest = self.found.get(done["id"])
        self.last_install = {"ok": True, "id": done["id"],
                             "message": ("Updated" if done["replaced"] else "Installed") + f" {done['id']} {done['version']}".rstrip()
                                        + (": turn it on when you're ready" if not done["replaced"] else "")}
        self._bump(done["id"])
        self.core.post(self._rediscover, key="plugin-rediscover")
        if manifest is not None:
            self._activity(done["id"], "install", self.last_install["message"], by_you=True)
        return dict(self.last_install)

    def _rediscover(self):
        self.discover()
        self._sync()

    # -- the examples beside Void Compass (5.9.1): listed in Settings › Plugins, installed on a click ---------------
    def _examples(self):
        """Each example, and whether it's in your plugins folder yet (or yours is older). Looked for every 10 s at most:
        Settings › Plugins asks for its data every second or so while something downloads."""
        from voidcompass.plugins import installer, starters
        now = time.monotonic()
        cached = getattr(self, "_examples_seen", None)
        if cached is None or now - cached[0] > 10:
            cached = (now, starters.examples())
            self._examples_seen = cached
        rows = []
        for example in cached[1]:
            have = self.found.get(example.id)
            rows.append({"id": example.id, "name": example.name, "version": example.version, "author": example.author,
                         "description": example.description,
                         "companion": (example.companion or {}).get("name") if isinstance(example.companion, dict) else None,
                         "installed": have is not None or os.path.isdir(os.path.join(plugins_dir(), example.id)),
                         "installed_version": getattr(have, "version", "") if have is not None else "",
                         "newer": bool(have is not None and installer.newer(example.version, have.version))})
        return rows

    def _install_example(self, plugin_id):
        """An example into the plugins folder (off, like any plugin installed), or its newer version over yours."""
        from voidcompass.plugins import installer, starters
        data = starters.example_zip(plugin_id)
        if data is None:
            return False
        have = self.found.get(plugin_id)
        example = next((row for row in starters.examples() if row.id == plugin_id), None)
        replace = have is not None and example is not None and installer.newer(example.version, have.version)
        if have is not None and not replace:
            self.last_install = {"ok": False, "id": plugin_id, "message": f"{have.name or plugin_id} is installed already"}
            return False
        self._examples_seen = None
        return bool(self.install_zip(data, replace=replace).get("ok"))

    def _check_updates(self):
        """Each plugin that says where its newer versions are: what's there (in the background)."""
        import requests
        from voidcompass.plugins import installer
        found = {}
        for plugin_id, manifest in sorted(self.found.items()):
            if not manifest.update:
                continue
            try:
                response = requests.get(manifest.update, timeout=12, headers={"User-Agent": "VoidCompass-plugins"})
                offer = response.json() if response.ok else {}
                archive = offer.get("zip") or {}
                if (installer.newer(offer.get("version"), manifest.version) and str(archive.get("url") or "").startswith("https://")
                        and manifests.SHA_PATTERN.match(str(archive.get("sha256") or "").lower())):
                    found[plugin_id] = {"version": str(offer["version"])[:20], "notes": str(offer.get("notes") or "")[:400],
                                        "url": archive["url"], "sha256": archive["sha256"].lower(),
                                        "size": int(archive.get("size") or 0)}
            except Exception as exc:
                found[plugin_id] = {"error": f"Couldn't look: {exc}"[:200]}
        with self.lock:
            self.updates = found
            self.updates_checked = time.time()
        self.rev += 1
        self.core.publish(now=False)

    def _update(self, plugin_id):
        """Its newer version: downloaded, checked against its SHA-256 and size, unpacked in its place."""
        import hashlib
        import requests
        offer = (self.updates or {}).get(plugin_id) or {}
        if not offer.get("url"):
            return False

        def fetch():
            try:
                response = requests.get(offer["url"], timeout=60, stream=True, headers={"User-Agent": "VoidCompass-plugins"})
                response.raise_for_status()
                data = bytearray()
                for chunk in response.iter_content(65536):
                    data.extend(chunk)
                    if len(data) > 64 * 1024 * 1024:
                        raise ValueError("bigger than a plugin may be")
                if offer.get("size") and len(data) != offer["size"]:
                    raise ValueError(f"{len(data)} bytes, not the {offer['size']} it should be")
                if hashlib.sha256(bytes(data)).hexdigest() != offer["sha256"]:
                    raise ValueError("it doesn't match its SHA-256: not installed")
                from voidcompass.plugins import installer
                if installer.peek(bytes(data))[0] != plugin_id:
                    raise ValueError("its zip holds another plugin")
                result = self.install_zip(bytes(data), replace=True)
                if result.get("ok"):
                    with self.lock:
                        self.updates.pop(plugin_id, None)
            except Exception as exc:
                self.last_install = {"ok": False, "id": plugin_id, "message": f"Not updated: {exc}"[:240]}
            self.rev += 1
            self.core.publish(now=False)

        threading.Thread(target=fetch, name=f"plugin-update-{plugin_id}", daemon=True).start()
        return True

    def _new_plugin(self, name):
        """A new plugin to start from (plugins/template), in the plugins folder: its id."""
        from voidcompass.plugins import template
        name = " ".join(str(name or "").split())[:40] or "My Plugin"
        base = re.sub(r"[^a-z0-9]+", "-", name.casefold()).strip("-")[:30] or "my-plugin"
        plugin_id, number = base, 2
        while os.path.exists(os.path.join(plugins_dir(), plugin_id)):
            plugin_id, number = f"{base}-{number}", number + 1
        folder = os.path.join(plugins_dir(), plugin_id)
        os.makedirs(folder)
        for file_name, text in template.files(plugin_id, name).items():
            with open(os.path.join(folder, file_name), "w", encoding="utf-8", newline="\n") as handle:
                handle.write(text)
        self.last_install = {"ok": True, "id": plugin_id, "message": f"Made {plugin_id}: open its folder, and turn it on"}
        self._rediscover()
        return True

    # -- reloading on save (5.8.7): a plugin you're working on loads again when its files change -------------------
    def _dev_signature(self, plugin_id):
        manifest = self.found.get(plugin_id)
        if manifest is None:
            return None
        newest, count = 0.0, 0
        for folder, dirs, names in os.walk(manifest.folder):
            if os.path.samefile(folder, manifest.folder) and "saved" in dirs:
                dirs.remove("saved")        # what it saved for you isn't its code
            for name in names:
                try:
                    newest = max(newest, os.path.getmtime(os.path.join(folder, name)))
                    count += 1
                except OSError:
                    pass
        return newest, count

    def _dev_watch(self):
        signatures = {}
        while not self._dev_stop.wait(1.0):
            watched = [item for item in self.core.config.get("plugins_dev") or () if item in self.found]
            for plugin_id in watched:
                signature = self._dev_signature(plugin_id)
                if plugin_id in signatures and signature != signatures[plugin_id]:
                    self._bump(plugin_id)
                    self.core.post(self._rediscover, key=f"plugin-dev-{plugin_id}")
                    self._call_log(self.found[plugin_id], {"level": "info", "from": "void", "text": "Loaded again: its files changed"})
                signatures[plugin_id] = signature
            for plugin_id in [item for item in signatures if item not in watched]:
                signatures.pop(plugin_id, None)

    def _dev_start(self):
        if self._dev_thread is None or not self._dev_thread.is_alive():
            self._dev_stop = threading.Event()
            self._dev_thread = threading.Thread(target=self._dev_watch, name="plugin-dev-reload", daemon=True)
            self._dev_thread.start()

    # -- its own files, for each commander (plugins/files): nothing else on the PC ---------------------------
    def files(self, plugin_id):
        return PluginFiles(self.core.profile_file(os.path.join("plugin-files", plugin_id)))

    def _files_call(self, manifest, action):
        self._need(manifest, "storage")
        try:
            return action(self.files(manifest.id))
        except FilesError as exc:
            raise PluginError(exc.status, exc.message)

    def _call_files_write(self, manifest, args):
        import base64
        if "base64" in args:
            try:
                data = base64.b64decode(str(args.get("base64") or ""), validate=True)
            except ValueError:
                raise PluginError(400, "That isn't base64")
        else:
            data = str(args.get("text") or "").encode("utf-8")
        written = self._files_call(manifest, lambda files: files.write(args.get("name"), data))
        self._activity(manifest.id, "file", f"Saved {written['name']} ({max(1, len(data) // 1024)} KB), in its own folder")
        return written

    def _call_files_read(self, manifest, args):
        import base64
        data = self._files_call(manifest, lambda files: files.read(args.get("name")))
        if args.get("binary"):
            return {"base64": base64.b64encode(data).decode("ascii"), "bytes": len(data)}
        return {"text": data.decode("utf-8", errors="replace"), "bytes": len(data)}

    def _call_files_list(self, manifest, args):
        return self._files_call(manifest, lambda files: {"files": files.list(), **files.usage()})

    def _call_files_remove(self, manifest, args):
        removed = self._files_call(manifest, lambda files: files.remove(args.get("name")))
        if removed:
            self._activity(manifest.id, "file", f"Deleted {args.get('name')}, from its own folder")
        return removed

    # -- what it makes for you (5.8.7): saved straight into plugins/<id>/saved/<commander>/, no asking where -------
    SAVE_MAX = 512 * 1024 * 1024        # a file: a story's video fits
    SAVED_MAX = 4 * 1024 * 1024 * 1024  # all it has saved, for every commander

    def saved_root(self, plugin_id):
        manifest = self.found.get(plugin_id)
        return Path(manifest.folder) / "saved" if manifest is not None else None

    def _saved_folder(self, manifest):
        """The commander's own folder in it: their name, as the game spells it (their profile's key without one)."""
        who = re.sub(r"[^A-Za-z0-9 _.\-]+", "_", str(self.core.commander().get("name") or self.core.profile() or "")).strip(" ._")[:60]
        return Path(manifest.folder) / "saved" / (who or "commander")

    # A saved file's name is for you to read: anything Windows allows in one ("Void Wrapped 3312 (story).png"), up to
    # four folders deep, and never a way out of its folder.
    SAVED_PART = re.compile(r'^[^<>:"/\\|?*\x00-\x1f]{1,120}$')

    def _saved_path(self, folder, name):
        parts = str(name or "").replace("\\", "/").strip().split("/")
        if (not 1 <= len(parts) <= 5 or any(not self.SAVED_PART.match(part) or part != part.strip() or part.startswith(".")
                                              or part.endswith(".") or files_module.RESERVED.match(part) for part in parts)):
            raise PluginError(400, f"{name!r} isn't a file name it can save (no < > : \" / \\ | ? *, and / only between its folders)")
        target = folder.joinpath(*parts)
        try:
            target.resolve().relative_to(folder.resolve())
        except ValueError:
            raise PluginError(400, "What it saves stays in its saved folder")
        return target

    def save(self, manifest, name, stream, length):
        """Streams a file it made into its saved folder: {"name", "folder", "bytes"}. Never over another file."""
        self._need(manifest, "storage")
        if length <= 0:
            raise PluginError(400, "There's nothing to save")
        if length > self.SAVE_MAX:
            raise PluginError(413, f"A saved file is at most {self.SAVE_MAX // 1048576} MB")
        folder = self._saved_folder(manifest)
        target = self._saved_path(folder, name)
        root = folder.parent
        with self.lock:
            used = sum(item.stat().st_size for item in root.rglob("*") if item.is_file()) if root.is_dir() else 0
            if used + length > self.SAVED_MAX:
                raise PluginError(413, f"A plugin keeps at most {self.SAVED_MAX // 1073741824} GB in its saved folder")
            stem, suffix, count = target.stem, target.suffix, 1
            while target.exists() or target.with_name(target.name + ".part").exists():
                count += 1
                target = target.with_name(f"{stem} ({count}){suffix}")
            target.parent.mkdir(parents=True, exist_ok=True)
            part = target.with_name(target.name + ".part")
            part.touch()
        remaining = length
        try:
            with open(part, "wb") as out:
                while remaining > 0:
                    chunk = stream.read(min(1 << 20, remaining))
                    if not chunk:
                        break
                    out.write(chunk)
                    remaining -= len(chunk)
            if remaining:
                raise PluginError(400, "The file didn't all arrive")
            os.replace(part, target)
        except BaseException:
            part.unlink(missing_ok=True)
            raise
        shown = f"plugins/{manifest.id}/saved/{target.parent.relative_to(root).as_posix()}"
        self._activity(manifest.id, "file", f"Saved {target.name} ({max(1, length // 1024):,} KB) in {shown}")
        return {"name": target.relative_to(folder).as_posix(), "folder": shown, "bytes": length}

    # -- 5.8.7: its cache (vc.cache), what it worked out and would rather not work out again: kept beside Void
    #    Compass in cache/plugins/<id>/, for every commander, from one run to the next. No permission: it's the
    #    plugin's own working, nobody's data, and the oldest goes first when it's full. -----------------------------
    CACHE_ENTRY_MAX = 64 * 1024 * 1024
    CACHE_MAX = 256 * 1024 * 1024
    CACHE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$")

    def cache_root(self, plugin_id):
        from voidcompass.core.diagnostic_logs import application_base_dir
        base = Path(self.cache_base) if self.cache_base is not None else application_base_dir() / "cache"
        return base / "plugins" / str(plugin_id)

    def _cache_path(self, manifest, name):
        name = str(name or "")
        if not self.CACHE_NAME.match(name) or name.endswith(".part"):
            raise PluginError(400, f"{name!r} isn't a cache name (letters, numbers, _ . and -, up to 80)")
        return self.cache_root(manifest.id) / name

    def cache_get(self, manifest, name):
        """Its cached bytes under ``name``, or None. Reading one keeps it longer (the oldest goes first)."""
        target = self._cache_path(manifest, name)
        try:
            data = target.read_bytes()
        except OSError:
            return None
        try:
            os.utime(target)
        except OSError:
            pass
        return data

    def cache_put(self, manifest, name, stream, length):
        """Streams bytes into its cache under ``name`` (over what was there), making room by letting the oldest go."""
        target = self._cache_path(manifest, name)
        if length <= 0:
            raise PluginError(400, "There's nothing to keep")
        if length > self.CACHE_ENTRY_MAX:
            raise PluginError(413, f"A cached thing is at most {self.CACHE_ENTRY_MAX // 1048576} MB")
        root = target.parent
        with self.lock:
            root.mkdir(parents=True, exist_ok=True)
            kept = sorted((item for item in root.iterdir() if item.is_file() and item != target), key=lambda item: item.stat().st_mtime)
            used = sum(item.stat().st_size for item in kept)
            while kept and used + length > self.CACHE_MAX:
                oldest = kept.pop(0)
                used -= oldest.stat().st_size
                oldest.unlink(missing_ok=True)
            part = target.with_name(target.name + f".{secrets.token_hex(4)}.part")
        remaining = length
        try:
            with open(part, "wb") as out:
                while remaining > 0:
                    chunk = stream.read(min(1 << 20, remaining))
                    if not chunk:
                        break
                    out.write(chunk)
                    remaining -= len(chunk)
            if remaining:
                raise PluginError(400, "It didn't all arrive")
            os.replace(part, target)
        except BaseException:
            part.unlink(missing_ok=True)
            raise
        return {"name": target.name, "bytes": length}

    def cache_remove(self, manifest, name):
        target = self._cache_path(manifest, name)
        try:
            target.unlink()
            return True
        except FileNotFoundError:
            return False

    # -- your music library (5.8.7): its tracks, for a plugin's pages ("music"), never their files' paths ------------
    def _library(self):
        music = self.core.feature("music")
        library = music.library() if music is not None and callable(getattr(music, "library", None)) else None
        if library is None:
            raise PluginError(409, "The music library isn't ready yet")
        return library

    def _call_music_library(self, manifest, args):
        self._need(manifest, "music")
        payload = self._library().payload()
        keep = ("title", "artist", "album", "duration", "missing")
        return {"tracks": [{"id": key, **{name: row.get(name) for name in keep}} for key, row in payload.get("tracks", {}).items()],
                "playlists": payload.get("playlists", [])}

    def atlas_regions(self):
        """5.8.7: the 42 regions as the Galactic Atlas draws them (its raster, names and labels), for a plugin's map:
        the same payload the Atlas loads, made once."""
        if getattr(self, "_atlas_regions", None) is None:
            import json
            from voidcompass.exploration.expedition_map_view import galactic_region_payload
            self._atlas_regions = json.dumps(galactic_region_payload(), separators=(",", ":")).encode("utf-8")
        return self._atlas_regions

    def music_file(self, manifest, identifier):
        """The file a library track plays from, and its type, for the plugin server to stream."""
        self._need(manifest, "music")
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", str(identifier or "")):
            raise PluginError(404, "No such track")
        path = self._library().track_file(identifier)
        if path is None:
            raise PluginError(404, "No such track in your library (or its file has gone)")
        from voidcompass.services.music_library import audio_type
        return path, audio_type(path)

    def _call_storage_get(self, manifest, args):
        return self.store(manifest.id).get(args.get("key"))

    def _call_storage_set(self, manifest, args):
        key = str(args.get("key") or "")
        if not key:
            raise PluginError(400, "storage.set needs a key")
        try:
            return self.store(manifest.id).set(key, args.get("value"))
        except StoreFull as exc:
            raise PluginError(413, str(exc))
        except (TypeError, ValueError):
            raise PluginError(400, "storage keeps JSON values only")

    def _call_settings_get(self, manifest, args):
        return self.store(manifest.id).settings(manifest)

    def _call_settings_set(self, manifest, args):
        value = self.store(manifest.id).set_setting(manifest, str(args.get("key") or ""), args.get("value"))
        if value is None:
            raise PluginError(404, "plugin.json declares no such setting")
        self.bus.publish("plugin", {"kind": "settings", "settings": self.store(manifest.id).settings(manifest)}, manifest.id)
        return value

    def _call_say(self, manifest, args):
        self._need(manifest, "speak")
        text = args.get("text")
        if isinstance(text, dict):
            text = self._crew_line(text)
        text = " ".join(str(text or "").split())[:400]
        if not text:
            raise PluginError(400, "say needs some words")
        self._pace(manifest, "say")
        api = self._api()
        return self._on_main(api.provider.api_watcher_thought, text, str(args.get("heading") or manifest.name)[:40].upper(),
                             bool(args.get("speak")))

    def _call_narrate(self, manifest, args):
        """5.8.7: words read aloud for its page (a film's narration), in a crewmate's own voice: whoever you name
        ({"as": "aster"}), or whoever is on watch. Nothing shows on the overlay; the voice events say when it's done."""
        self._need(manifest, "speak")
        text = " ".join(str(args.get("text") or "").split())[:600]
        if not text:
            raise PluginError(400, "narrate needs some words")
        api = self._api()
        if args.get("audio"):
            # Made, not said: the line's WAV for its page (a film it records). Made here, off the app's own thread.
            import base64
            self._pace(manifest, "render")
            speaker, who = self._on_main(api.provider.api_narration_voice, str(args.get("as") or "")[:60])
            wav = speaker.render(text, who) if speaker is not None else None
            return {"audio": base64.b64encode(wav).decode("ascii") if wav else None, "voice": who, "bytes": len(wav or b"")}
        self._pace(manifest, "narrate")
        return self._on_main(api.provider.api_narrate, text, str(args.get("as") or "")[:60])

    def _crew_line(self, lines):
        """Lines for each crewmate ({"watcher": [...], "aster": [...], "any": [...]}): one for whoever is on watch."""
        import random
        from voidcompass.core import companions
        chosen = lines.get(companions.identity(self.core.config))
        if not chosen:
            chosen = lines.get("any")
        if isinstance(chosen, list):
            chosen = random.choice([line for line in chosen if isinstance(line, str)] or [""])
        return chosen if isinstance(chosen, str) else ""

    def _call_notify(self, manifest, args):
        self._need(manifest, "notify")
        title = str(args.get("title") or manifest.name)[:80]
        self._pace(manifest, "notify")
        api = self._api()
        return self._on_main(api.provider.api_notify, title, str(args.get("text") or "")[:300],
                             str(args.get("severity") or "info"), max(2.0, min(30.0, float(args.get("seconds") or 8))))

    def _call_feed(self, manifest, args):
        self._need(manifest, "notify")
        self._pace(manifest, "feed")
        api = self._api()
        return self._on_main(api.provider.api_add_feed, str(args.get("tag") or manifest.name)[:16],
                             str(args.get("text") or "")[:300], str(args.get("severity") or "info"))

    def _guest_line(self, manifest, args, reply):
        from voidcompass.overlays import guest_crew
        self._need(manifest, "companion")
        if not manifest.companion:
            raise PluginError(404, "plugin.json has no companion")
        text = " ".join(str(args.get("text") or "").split())[:400]
        if not text:
            raise PluginError(400, "Give it some words")
        self._pace(manifest, "reply" if reply else "guest")
        key = guest_crew.key(manifest.id)
        mood = str(args.get("mood") or "")[:20]

        def speak():
            mind = self.core.companion_mind()
            if mind is None or not hasattr(mind, "crew_say"):
                raise PluginError(409, "Your companion's overlay is off (Overlay Studio)")
            mind.crew_say(key, text, heading=guest_crew.heading(key), topic="plugin_guest", converse=bool(reply),
                          wait=60.0, key=f"plugin_guest:{manifest.id}:{time.time():.3f}",
                          extra={"speak": bool(args.get("aloud")), **({"mood": mood} if mood else {})})
            if reply:
                with mind.lock:
                    history = mind.memory.setdefault("talk", [])
                    if history and history[-1].get("guest") == manifest.companion["name"] and not history[-1].get("it"):
                        history[-1]["it"] = text
            return True

        return self._on_main(speak)

    def _call_companion_on_watch(self, manifest, args):
        """Whether its companion has the watch now (then the crew's own callouts are its lines)."""
        from voidcompass.core import companions
        from voidcompass.overlays import guest_crew
        return companions.identity(self.core.config) == guest_crew.key(manifest.id)

    def _call_companion_say(self, manifest, args):
        return self._guest_line(manifest, args, reply=False)

    def _call_companion_reply(self, manifest, args):
        return self._guest_line(manifest, args, reply=True)

    def _call_overlay_update(self, manifest, args):
        self._need(manifest, "overlay")
        overlay_id = str(args.get("id") or (manifest.overlays[0]["id"] if manifest.overlays else ""))
        if manifest.overlay(overlay_id) is None:
            raise PluginError(404, f"plugin.json declares no overlay {overlay_id!r}")
        model = args.get("model")
        with self.lock:
            if model is None:
                self.overlay_models.pop((manifest.id, overlay_id), None)
            else:
                self.overlay_models[(manifest.id, overlay_id)] = model
        self.core.post(lambda: self.push_overlay(manifest.id, overlay_id), key=f"plugin-overlay:{manifest.id}:{overlay_id}")
        self.bus.publish("plugin", {"kind": "overlay", "id": overlay_id, "model": model}, manifest.id)
        return True

    def _call_message(self, manifest, args):
        self.bus.publish("plugin", {"kind": "message", "from": str(args.get("from") or "")[:20], "data": args.get("data")},
                         manifest.id)
        return True

    def _call_log(self, manifest, args):
        line = {"at": round(time.time(), 1), "level": str(args.get("level") or "info")[:8],
                "text": str(args.get("text") or "")[:500], "from": str(args.get("from") or "")[:20]}
        with self.lock:
            self.logs.setdefault(manifest.id, deque(maxlen=LOG_KEPT)).append(line)
        if line["level"] == "error":
            logging.info("Plugin %s: %s", manifest.id, line["text"])
        return True

    def _call_info(self, manifest, args):
        from voidcompass.core.version import APP_VERSION
        theme = {}
        try:
            theme = self._on_main(lambda: self.core.service("deck_theme")() if callable(self.core.service("deck_theme")) else {})
        except PluginError:
            pass
        return {"id": manifest.id, "name": manifest.name, "version": manifest.version, "sdk": manifests.SDK_VERSION,
                "companion": {key: manifest.companion.get(key) for key in ("name", "role", "accent")} if manifest.companion else None,
                "app": APP_VERSION, "permissions": list(manifest.permissions), "theme": theme or {}, "main": manifest.main,
                "overlays": [row["id"] for row in manifest.overlays]}

    def overlay_model(self, plugin_id, overlay_id):
        with self.lock:
            return self.overlay_models.get((plugin_id, overlay_id))

    # -- the deck ---------------------------------------------------------------------
    def deck_state(self):
        """For the deck's snapshot: each plugin on, where its frames are (tokens in the fragment)."""
        rows = []
        port = self.server.port if self.server is not None and self.server.running else 0
        for plugin_id in self.enabled_ids() if port else ():
            manifest = self.active(plugin_id)
            origin = f"http://{plugin_id}.localhost:{port}"
            secret = self.token(plugin_id)
            gen = self.generation(plugin_id)
            pages = [{"title": row["title"], "icon": row["icon"], "url": f"{origin}/{row['file']}?v={gen}#vc={secret}&role=page"}
                     for row in manifest.pages]
            rows.append({"id": plugin_id, "name": manifest.name,
                         "host": f"{origin}/__void/host.html?v={gen}#vc={secret}&role=main" if manifest.main else "",
                         "page": pages[0] if pages else None, "pages": pages,
                         # 5.8.7: its pages may write the clipboard (on a press: the browser asks for one).
                         "clipboard": "clipboard" in manifest.permissions,
                         "sound": "notify" in manifest.permissions,
                         # 5.8.7: its panels on the deck's own pages.
                         "panels": [{"id": row["id"], "page": row["page"], "title": row["title"], "height": row["height"],
                                     "url": f"{origin}/{row['file']}?v={gen}#vc={secret}&role=panel&overlay={row['id']}"}
                                    for row in manifest.panels] if "extend" in manifest.permissions else []})
        # 5.8.7: plugin companions in the crew (the deck's picker, their page and their face).
        from voidcompass.core import companions
        from voidcompass.overlays import guest_crew
        crew = []
        for identity in companions.plugin_identities():
            info = guest_crew.get(identity) or {}
            profile = companions.PROFILES.get(identity) or {}
            crew.append({"identity": identity, "name": profile.get("name", ""), "role": profile.get("role", ""),
                         "description": profile.get("description", ""), "accent": info.get("accent", ""),
                         "face": info.get("face_url", "")})
        return {"rev": self.rev, "port": port, "plugins": rows, "companions": crew}

    def api_plugins(self):
        """GET /api/v1/plugins (5.8.7): the plugins installed and which are on, for stream tools and other apps.
        Only what Settings › Plugins shows anyone: never a plugin's token, secrets, settings or log."""
        enabled = set(self.enabled_ids())
        rows = []
        for plugin_id, manifest in sorted(self.found.items()):
            rows.append({"id": plugin_id, "name": getattr(manifest, "name", "") or plugin_id, "version": getattr(manifest, "version", ""),
                         "author": getattr(manifest, "author", ""), "description": getattr(manifest, "description", ""),
                         "homepage": getattr(manifest, "homepage", ""), "on": plugin_id in enabled,
                         "ok": bool(getattr(manifest, "ok", False)),
                         "state": self.health(plugin_id)["state"] if plugin_id in enabled else "off",
                         "pages": [row["title"] for row in getattr(manifest, "pages", ())],
                         "overlays": [row["id"] for row in getattr(manifest, "overlays", ())],
                         "companion": (manifest.companion or {}).get("name") if getattr(manifest, "companion", None) else None,
                         "permissions": list(getattr(manifest, "permissions", ()))})
        return {"folder": plugins_dir(), "count": len(rows), "on": sum(1 for row in rows if row["on"]), "plugins": rows}

    def data(self, name, query):
        """/api/data/plugins: Settings › Plugins."""
        if name != "plugins":
            return None
        enabled = set(self.enabled_ids())
        config = self.core.config
        wanted = set(config.get("plugins_enabled") or ())
        granted = config.get("plugins_granted") or {}
        rows = []
        for plugin_id, manifest in sorted(self.found.items()):
            row = manifest.describe()
            row.update(voice=self._voice_state(manifest) if manifest.ok else None)
            allowed, declined = self._answered(plugin_id)
            row.update(on=plugin_id in enabled, wanted=plugin_id in wanted,
                       needs_approval=plugin_id in wanted and not set(manifest.permissions) <= allowed | declined,
                       granted=sorted(set(manifest.permissions) & allowed), declined=sorted(set(manifest.permissions) & declined),
                       generation=self.generation(plugin_id), health=self.health(plugin_id),
                       activity=self.activity(plugin_id, 40), update_offer=(self.updates or {}).get(plugin_id),
                       dev=plugin_id in (config.get("plugins_dev") or ()),
                       hotkeys_chosen={row["id"]: (config.get("plugin_hotkeys") or {}).get(f"{plugin_id}/{row['id']}", "")
                                       for row in manifest.hotkeys},
                       hotkey_refused=self.hotkey_refused.get(plugin_id),
                       log=list(self.logs.get(plugin_id) or ())[-30:])
            # Its secrets stay where they are: the deck only learns whether each is set.
            values = self.store(plugin_id).settings(manifest) if manifest.ok else {}
            secrets = [spec["key"] for spec in manifest.settings if spec["type"] == "secret"]
            row["secrets_set"] = {key: bool(values.get(key)) for key in secrets}
            # Something to forget: it was turned on once, or kept data or files for this commander.
            row["kept"] = bool(plugin_id in granted or plugin_id in (config.get("plugins_declined") or {})
                               or os.path.isfile(self.core.profile_file(os.path.join("plugins", f"{plugin_id}.json")))
                               or os.path.isdir(self.core.profile_file(os.path.join("plugin-files", plugin_id))))
            row["settings_values"] = {key: ("" if key in secrets else value) for key, value in values.items()}
            saved = self.saved_root(plugin_id)
            row["saved"] = bool(saved is not None and saved.is_dir() and any(saved.iterdir()))
            rows.append(row)
        return {"folder": plugins_dir(), "plugins": rows, "examples": self._examples(), "last_install": self.last_install,
                "updates_checked": self.updates_checked, "handled": self.handled,
                "running": bool(self.server is not None and self.server.running), "sdk": manifests.SDK_VERSION}

    def _grant(self, plugin_id, manifest, grant=None):
        """Allowed: what you ticked (everything it asks for, when you didn't choose); declined: the rest."""
        config = self.core.config
        asked = list(manifest.permissions)
        allowed = [item for item in asked if grant is None or item in set(grant)]
        config["plugins_granted"] = {**(config.get("plugins_granted") or {}), plugin_id: allowed}
        config["plugins_declined"] = {**(config.get("plugins_declined") or {}),
                                      plugin_id: [item for item in asked if item not in allowed]}

    def command(self, operation, payload):
        try:
            return self._command(operation, payload)
        finally:
            # The deck answers a command before the app has done it: Settings › Plugins waits for this to move.
            self.handled += 1

    def _command(self, operation, payload):
        payload = payload if isinstance(payload, dict) else {}
        plugin_id = str(payload.get("id") or "")
        config = self.core.config
        if operation == "enable":
            manifest = self.found.get(plugin_id)
            if manifest is None or not manifest.ok:
                return False
            config["plugins_enabled"] = sorted(set(config.get("plugins_enabled") or ()) | {plugin_id})
            self._grant(plugin_id, manifest, payload.get("grant"))
            self.core.save()
            self._sync()
            return True
        if operation == "permissions":
            # 5.8.7: what you allow it, changed while it's on: its frames load again with what's allowed now.
            manifest = self.found.get(plugin_id)
            if manifest is None or not isinstance(payload.get("grant"), list):
                return False
            self._grant(plugin_id, manifest, payload["grant"])
            self._bump(plugin_id)
            self.core.save()
            self._sync()
            self._activity(plugin_id, "permissions", "You allowed: " + (", ".join(payload["grant"]) or "nothing"), by_you=True)
            return True
        if operation == "disable":
            config["plugins_enabled"] = [item for item in config.get("plugins_enabled") or () if item != plugin_id]
            self.core.save()
            with self.lock:
                for key in [key for key in self.overlay_models if key[0] == plugin_id]:
                    self.overlay_models.pop(key, None)
            self._sync()
            return True
        if operation == "check_updates":
            threading.Thread(target=self._check_updates, name="plugin-updates", daemon=True).start()
            return True
        if operation == "update":
            return self._update(plugin_id)
        if operation == "new_plugin":
            return self._new_plugin(payload.get("name"))
        if operation == "install_example":
            return self._install_example(plugin_id)
        if operation == "dev":
            # Reload when its files change: for a plugin you're writing.
            if plugin_id not in self.found:
                return False
            watched = [item for item in self.core.config.get("plugins_dev") or () if item != plugin_id]
            self.core.config["plugins_dev"] = watched + ([plugin_id] if payload.get("on") else [])
            self.core.save()
            if self.core.config["plugins_dev"]:
                self._dev_start()
            return True
        if operation == "hotkey":
            hotkey_id, keys = str(payload.get("hotkey") or ""), str(payload.get("keys") or "")
            done = self._set_hotkey(plugin_id, hotkey_id, keys)
            if done:
                self.hotkey_refused.pop(plugin_id, None)
            else:
                self.hotkey_refused[plugin_id] = {"id": hotkey_id, "keys": keys[:40]}
            return done
        if operation == "undo":
            return self._undo(str(payload.get("activity") or ""))
        if operation == "forget":
            if payload.get("confirm") != "FORGET":
                return False
            done = self._forget(plugin_id)
            self.rev += 1
            return done
        if operation == "restart":
            if plugin_id not in self.enabled_ids():
                return False
            self._restart(plugin_id, by_you=True)
            return True
        if operation == "reload":
            self.discover()
            self._sync()
            return True
        if operation == "open_saved":
            # 5.8.7: what a plugin saved for you (Void Compass opens it; a plugin can't open folders).
            root = self.saved_root(plugin_id)
            if root is None or not root.is_dir():
                return False
            from voidcompass.core.platform_support import open_path
            return bool(open_path(str(root)))
        if operation == "open_folder":
            os.makedirs(plugins_dir(), exist_ok=True)
            from voidcompass.core.platform_support import open_path
            return bool(open_path(plugins_dir()))
        if operation in ("voice_download", "voice_cancel", "voice_remove"):
            return self._voice_command(operation, plugin_id)
        if operation == "homepage":
            manifest = self.found.get(plugin_id)
            if manifest is None or not manifest.homepage:
                return False
            import webbrowser
            return bool(webbrowser.open(manifest.homepage))
        if operation == "setting":
            manifest = self.found.get(plugin_id)
            if manifest is None:
                return False
            value = self.store(plugin_id).set_setting(manifest, str(payload.get("key") or ""), payload.get("value"))
            if value is None:
                return False
            self.bus.publish("plugin", {"kind": "settings", "settings": self.store(plugin_id).settings(manifest)}, plugin_id)
            return True
        return False
