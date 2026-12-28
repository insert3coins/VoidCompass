"""Nova's Prologue on the deck (5.8.6.1; a feature of its own since 5.8.7).

It's Lyra's alone. Nova starts locked; her voice can be fetched from her
button in the companion picker, and once it's on disk, Lyra (on watch, in
play) notices and finds the archive. Arriving at the installation in LFT 1748
starts the rest: she connects, recovers and installs the software, a few
seconds apart, and Nova takes the watch. The other companions never notice
any of it, and nothing moves while Lyra is off watch.

How far it has gone is kept per commander (the ``nova_prologue`` setting). A
commander who already had Nova aboard before the Prologue existed keeps her.

Her locked button says what's left to do, a step at a time, and can bring her
aboard without the trip (6.0.4: it said only "not aboard", and nobody could
tell why or what to do about it).
"""

from __future__ import annotations

import os
import time

from voidcompass.core import companions
from voidcompass.features.base import Feature
from voidcompass.features.prologue import story

PLAY_GAP_S = 300.0        # five minutes without a journal event isn't play (AFK)
LINE_WAIT_S = 900.0       # how long her lines wait for a quiet moment
HEADING = "LYRA · PROLOGUE"
TELLER = "lyra"


class PrologueFeature(Feature):
    id = "prologue"
    title = "Nova's Prologue"
    events = frozenset({"FSSSignalDiscovered", "SupercruiseDestinationDrop", "SupercruiseExit"})
    tick_s = 5.0
    settings = {"nova_prologue": {}}
    hooks = {
        "companion.locked": "locked",
        "companion.reset": "reset",
        "companion.lore": "lore",
        "companion.page": "page_extras",
        "voice.downloading": "downloading",
    }

    def __init__(self, core):
        super().__init__(core)
        self._profile = object()
        self._hush = None
        self._download = None

    def start(self):
        self.sync_lock()

    # -- its state ------------------------------------------------------------------
    def state(self):
        config = self.core.config
        state = config.get("nova_prologue")
        state = dict(state) if isinstance(state, dict) else {}
        profile = self.core.profile()
        if self._profile != profile:
            self._profile = profile
            if "state" not in state:
                # Asked once per commander: Nova already aboard from before her
                # Prologue stays. Never again after (a reset leaves her memory file).
                met = self._met_before(profile)
                state = {**state, "state": "installed", "met_before": True} if met else {**state, "state": ""}
                self.write(state)
            state, moved = story.revised(state)
            if moved:
                self.write(state)
            self.sync_lock(state)
        return state

    def _met_before(self, profile):
        """Nova aboard before her Prologue: on watch, or with a memory of her own."""
        if self.core.companion() == "nova":
            return True
        try:
            path = self.core.profile_file("nova_memory.json", profile) if profile else None
            return bool(path) and os.path.exists(path)
        except Exception:
            return False

    def write(self, state):
        self.core.config["nova_prologue"] = dict(state)
        self.core.save()

    def reset(self, identity):
        """RESET on Nova's page: she leaves the ship and her Prologue starts
        over. Her voice stays, so Lyra, on watch, notices it again."""
        if identity != "nova":
            return False
        state = {"state": "", "restarted": round(time.time(), 1), "revision": story.REVISION}
        self.write(state)
        self.sync_lock(state)
        if self.core.companion() == "nova":
            self.core.switch_companion(TELLER)
        self.core.publish()
        return True

    def locked(self, selected):
        return selected == "nova" and self.state().get("state") != "installed"

    def sync_lock(self, state=None):
        state = self.state() if state is None else state
        if state.get("state") == "installed":
            companions.LOCKED.discard("nova")
        else:
            companions.LOCKED.add("nova")

    # -- her voice, fetched while she's locked ---------------------------------------------
    def voice_ready(self):
        from voidcompass.voice import voice_assets
        try:
            return bool(voice_assets.installed(model="nova"))
        except Exception:
            return False

    def downloading(self):
        return self._download is not None and self._download.running()

    def command(self, operation, payload):
        if operation == "voice":
            return self.download_voice()
        if operation == "board":
            return self.board()
        return False

    def board(self):
        """BRING HER ABOARD: Nova takes the watch without the trip. What Lyra
        has told so far stays in her book, and RESET starts it over."""
        if not self.locked("nova") or self.downloading() or self.core.voice_downloading():
            return False
        self._hush = None
        state = self.state()
        state.update(state="installed", boarded=True, on_watch=True)
        self.write(state)
        self.sync_lock(state)
        if self.core.switch_companion("nova"):
            state.pop("on_watch", None)
            self.write(state)
        self.core.publish()
        return True

    def download_voice(self):
        """Fetch Nova's voice from her locked button. False while another
        voice is downloading (they share the engine)."""
        from voidcompass.voice import voice_assets
        if not self.locked("nova") or self.voice_ready():
            return False
        if self.core.voice_downloading():
            return False
        if self.downloading():
            return True
        download = self._download = voice_assets.VoiceDownload(model="nova")

        def done(state):
            if state.get("stage") == "done":
                # Fetched on purpose: she'll speak once she's aboard.
                self.core.config["nova_voice_enabled"] = True
                self.core.save()
            self.core.post(self.core.publish, key="prologue-voice-download")

        started = download.start(done)
        self._voice_progress()
        return started is not False

    def _voice_progress(self):
        if self._download is None or self.core.closing:
            return
        self.core.publish()
        if self._download.running():
            self.core.later(700, self._voice_progress)

    def locked_view(self):
        """For the picker: who isn't aboard, and how far Nova's voice has got."""
        if not self.locked("nova"):
            return {}
        state = self._download.state() if self._download is not None else {}
        return {"nova": {"voice": self.voice_ready(), "stage": str(state.get("stage") or "idle"),
                         "done": int(state.get("done") or 0), "total": int(state.get("total") or 0),
                         "error": str(state.get("error") or "")[:160] if state.get("stage") == "failed" else "",
                         "steps": self.steps()}}

    def steps(self):
        """What's left before she's aboard, in order: {"text", "done", "do"}.
        ``do`` is the button that does it: voice, lyra or copy (with ``system``)."""
        stage = self.state().get("state") or ""
        found = stage != ""
        steps = [{"text": "Download her voice.", "done": self.voice_ready() or found, "do": "voice"},
                 {"text": "Put Lyra on watch. She's the one who finds Nova.", "done": self.core.companion() == TELLER, "do": "lyra"}]
        if self.core.companion_mind() is None:
            # No overlay, no mind to tell it.
            steps.append({"text": "Switch on the Companion overlay in Overlay Studio, so Lyra can talk to you.", "done": False, "do": ""})
        steps.append({"text": "Fly with Lyra on watch. In a quiet moment, she'll tell you what she has found.", "done": found, "do": ""})
        if found:
            there = stage != "found"
            steps.append({"text": f"Fly to {story.SYSTEM}, target the Scientific Installation and drop out at it with Lyra on watch.",
                          "done": there, "do": "copy", "system": story.SYSTEM})
            steps.append({"text": story.STAY, "done": False, "do": ""})
        else:
            steps.append({"text": "Follow where it leads.", "done": False, "do": ""})
        return steps

    # -- telling it -------------------------------------------------------------------
    def lyra(self):
        """Lyra's mind while she's on watch; None otherwise (nobody else notices)."""
        mind = self.core.companion_mind()
        if self.core.companion() != TELLER or getattr(mind, "identity", "") != TELLER:
            return None
        return mind

    @staticmethod
    def playing(mind):
        if getattr(mind, "_session_start", None) is None:
            return False
        last = getattr(mind, "_last_event_at", None)
        try:
            return last is not None and mind.clock() - float(last) <= PLAY_GAP_S
        except Exception:
            return False

    def quiet(self, mind):
        if getattr(mind, "_in_danger", False) or getattr(mind, "_crew_queue", None):
            return False
        return not self.core.voice_busy()

    def scene(self, state, key, mind, now=None):
        """Lyra's lines for one scene, queued in order; the scene kept as told."""
        now = time.time() if now is None else now
        if mind is not None and callable(getattr(mind, "crew_say", None)):
            for line in story.LINES[key]:
                # Said with her Thoughts off too: unsaid, each scene waited its lines out, an hour in all (6.0.4).
                mind.crew_say(TELLER, line, heading=HEADING, topic="nova_prologue", wait=LINE_WAIT_S, asked=True)
        state.setdefault("scenes", {})[key] = round(now, 1)

    def tick(self, now):
        state = self.state()
        self.sync_lock(state)
        stage = state.get("state") or ""
        if stage == "installed":
            if state.get("on_watch"):
                # Retry until the watch changes hands (a voice download holds it).
                if self.core.companion() == "nova" or self.core.switch_companion("nova"):
                    state.pop("on_watch", None)
                    self.write(state)
            return
        lyra = self.lyra()
        if lyra is None:
            return
        if stage == "":
            # She notices Nova's voice aboard, in play, at a quiet moment.
            if self.voice_ready() and self.playing(lyra) and self.quiet(lyra):
                self.scene(state, "found", lyra, now)
                state["state"] = "found"
                self.write(state)
                self.core.publish()
            return
        # She's working: each scene follows the last once she's finished
        # speaking and its pause has passed.
        if stage in story.NEXT:
            if not self.quiet(lyra):
                self._hush = None
                return
            if self._hush is None:
                self._hush = now
                return
            following, pause = story.NEXT[stage]
            if now - self._hush >= pause:
                self._hush = None
                self.scene(state, following, lyra, now)
                state["state"] = following
                self.write(state)
                self.core.publish()
            return
        if stage == "installing" and self.quiet(lyra):
            # Installation complete, said: Nova takes the watch.
            state.update(state="installed", on_watch=True)
            self.write(state)
            self.sync_lock(state)
            self.core.toast("SYSTEM", story.SYSTEM_MESSAGE, duration=10)
            if self.core.switch_companion("nova"):
                state.pop("on_watch", None)
                self.write(state)

    # -- the journal --------------------------------------------------------------------
    def observe(self, event, raw):
        state = self.state()
        if state.get("state") != "found":
            return
        lyra = self.lyra()
        if lyra is None:
            return
        system = raw.get("StarSystem") or self.core.here()["system"]
        name = story.installation_name(event, raw, system)
        if name:
            seen = list(state.get("installations") or ())
            if name not in seen:
                state["installations"] = (seen + [name])[-10:]
                self.write(state)
            return
        moved = story.step(state, event, raw, system)
        if not moved:
            return
        self._hush = None
        self.scene(state, moved, lyra)
        state["state"] = moved
        self.write(state)
        self.core.publish()

    # -- the companion page -------------------------------------------------------------
    def told(self, state):
        """The scenes told, in order; Scene 4's two parts as one."""
        scenes = state.get("scenes") or {}
        told = []
        for key in story.ORDER:
            if key not in scenes:
                continue
            if told and told[-1]["title"] == story.TITLES[key]:
                told[-1]["lines"] += list(story.LINES[key])
                continue
            told.append({"key": key, "title": story.TITLES[key], "lines": list(story.LINES[key]), "at": scenes[key]})
        return told

    def hello(self):
        """Whether Nova has said hello (Scene 5, her Entry 01, which ends the
        Prologue and opens Chapter I); None when she isn't on watch to ask."""
        mind = self.core.companion_mind()
        progress = getattr(mind, "_progress", None)
        if getattr(mind, "identity", "") != "nova" or progress is None:
            return None
        return progress.order[0] in progress.told(mind.memory)

    def page_extras(self):
        return {"prologue": self.card(), "locked_voice": self.locked_view()}

    def card(self):
        """The BRIDGE card: on Lyra's page while it's under way, then on
        Nova's ("Initializing") until her first words. None otherwise."""
        state = self.state()
        stage = state.get("state") or ""
        if not stage or state.get("met_before"):
            return None
        if stage == "installed":
            if self.hello() is not False:
                return None
            return {"title": story.TITLE, "state": stage, "told": self.told(state),
                    "initializing": story.SYSTEM_MESSAGE, **({"note": story.QUIET} if state.get("boarded") else {})}
        if self.core.companion() != TELLER:
            return None
        return {"title": story.TITLE, "state": stage, "told": self.told(state),
                "objective": story.OBJECTIVES.get(stage, ""),
                "system": story.SYSTEM if stage == "found" else ""}

    def chapter(self):
        """Nova's book opens with her Prologue, as Lyra told it."""
        state = self.state()
        if state.get("met_before"):
            return None
        told = self.told(state)
        if not told:
            return None
        rows = [{"id": f"prologue:{row['key']}", "text": " ".join(row["lines"]), "at": row["at"], "entry": 0, "label": "",
                 "title": row["title"], "place": None} for row in told]
        return {"numeral": "P", "title": story.TITLE.split(" · ", 1)[-1], "book": 1, "begun": True,
                # It ends with her first words, Chapter I's opening entry; brought straight aboard, with what had been told.
                "complete": (bool(state.get("boarded")) or "installing" in (state.get("scenes") or {})) and bool(self.hello()), "told": rows,
                "told_count": len(rows), "total": len(rows) if state.get("boarded") else len(dict.fromkeys(story.TITLES.values())), "about": "", "account": "",
                "narrator": "LYRA", "prologue": True}

    def lore(self, lore):
        """Nova's story page with her Prologue first and how she grows."""
        if not isinstance(lore, dict) or lore.get("identity") != "nova":
            return lore
        chapter = self.chapter()
        if chapter:
            lore = {**lore, "chapters": [chapter, *(lore.get("chapters") or ())]}
        return {**lore, "guide": dict(story.GETTING_TO_KNOW, activities=list(story.GETTING_TO_KNOW["activities"]))}
