"""Pocket Deck on the deck's side (5.9.1, redone 5.9.2): the server's settings, the companion, the buttons and the
window on this PC (services/pocket_deck.py serves them, to paired devices and to that window; what each screen shows is
dashboard_pocket_screens_mixin.py)."""
from __future__ import annotations

import logging
import time

from voidcompass.core import elite_keys, elite_macros, pocket_buttons
from voidcompass.core.paths import resource_path
from voidcompass.exploration.galactic_regions import find_region
from voidcompass.core.version import APP_VERSION
from voidcompass.dashboard.dashboard_pocket_screens_mixin import DashboardPocketScreensMixin
from voidcompass.overlays import watcher_ship
from voidcompass.services.pocket_deck import DEFAULT_PORT, PocketDeck

LIVE_KEYS = ("identity", "speech", "hearing", "vitals", "jumping", "working", "beats")

# The flag a lit switch is read from (the ship's "lit", dashboard_pocket_screens_mixin._pocket_ship).
LIT = {"gear": "gear", "hardpoints": "hardpoints", "scoop": "scoop", "lights": "lights", "flight_assist": "flight_assist",
       "silent_running": "silent_running", "night_vision": "night_vision", "analysis_mode": "analysis_mode",
       "drive_assist": "drive_assist", "handbrake": "handbrake", "turret": "turret", "supercruise": "supercruise", "fss": "fss"}
NOT_FROM_HERE = "Not from this device: choose it in Void Compass on your PC, Settings › Helm › POCKET DECK."
KEYS_FRESH_S = 10.0          # a key changed in Elite's controls shows this soon


class DashboardPocketMixin(DashboardPocketScreensMixin):
    # -- the server --------------------------------------------------------------------
    def _pocket_server(self):
        pocket = getattr(self, "_pocket", None)
        if pocket is None:
            pocket = self._pocket = PocketDeck(self._api_server(), lambda: self.config, self._persist_config,
                                               resource_path("web"), version=APP_VERSION, changed=self._pocket_changed)
            # 5.9.2: the deck's own server has it too, behind the deck's token, for its window on this PC.
            server = self._pocket_deck_server()
            if server is not None:
                server.pocket = pocket
        return pocket

    def _pocket_deck_server(self):
        return getattr(getattr(getattr(self, "root", None), "_voidcompass_html_dashboard_runtime", None), "server", None)

    def _pocket_changed(self):
        # A device paired or forgotten (the server's thread): Settings is published again on the app's.
        self._ui_post(self._schedule_html_dashboard_publish, immediate=True, key="pocket-changed")

    def _pocket_sync(self):
        config = self.config
        try:
            self._pocket_server().settle_code()
            self._pocket_server().configure(enabled=bool(config.get("pocket_enabled")),
                                            port=config.get("pocket_port", DEFAULT_PORT))
        except Exception:
            logging.exception("Pocket Deck settings could not be applied")

    def _pocket_close(self):
        pocket = getattr(self, "_pocket", None)
        if pocket is not None:
            pocket.stop()

    def _pocket_state(self):
        pocket = getattr(self, "_pocket", None)
        return pocket.state() if pocket is not None else {"running": False, "urls": [], "devices": [], "pairing": None,
                                                          "error": "", "port": self.config.get("pocket_port", DEFAULT_PORT)}

    # -- its views (each on the app's thread; the screens are dashboard_pocket_screens_mixin's) ------------
    def _pocket_region(self):
        """The galactic region you're in, by name (the Navigation HUD's REGION line)."""
        try:
            position = tuple(float(value) for value in getattr(self, "current_coords", None) or ())[:3]
            region = find_region(*position) if len(position) == 3 else None
        except (TypeError, ValueError):
            region = None
        return {"id": region[0], "name": region[1]} if region else {}

    def _pocket_live(self, since=0, model=False):
        """Your companion as they are this moment (speaking, listening, the ship's vitals) and the journal's beats since
        ``since``, for the device's own sounds; with ``model``, what their face is given on the deck's header too (the
        overlay's events, the thought with its words and mood, the story, standing, memory and the music), so it moves
        and speaks as the overlay's and the header's do."""
        live = self._watcher_live_levels({"beats_since": since, **({"model": "1"} if model else {})})
        # With the model: the music too, so the Watcher's eye follows it on the device as on the overlay and the header.
        answer = {key: live.get(key) for key in LIVE_KEYS + (("model", "playing", "bands") if model else ()) if key in live}
        # The jump, timed as the game counts it (jump_clock.py), for the plate's countdown.
        view = getattr(self, "_jump_clock_view", None)
        answer["jump_clock"] = view() if callable(view) else None
        # 5.9.2: where it's going, and the drive cooling after it (Flight's own countdowns).
        cool = getattr(self, "_jump_clock_cooldown_view", None)
        answer["jump_cool"] = cool() if callable(cool) else None
        answer["jump_to"] = str(getattr(self, "_navigation_jump_target", "") or "")
        return answer

    # Asked several times a second while the face is shown: answered on the server's thread, as the deck's own is.
    _pocket_live.off_main = True

    def _pocket_talk_log(self):
        mind = self._watcher_mind()
        return {"talk": self._html_watcher_talk(mind).get("talk") or []}

    def _pocket_talk(self, text, here=False):
        """Said to your companion from a device (``here``: from this PC's window). What presses Elite's keys goes by the
        buttons' setting too (_watcher_ship asks), or typing "boost" would get round it."""
        self._pocket_talk_only = not self._pocket_may_press(here)
        try:
            return bool(self._handle_html_workspace_command({"page": "watcher", "operation": "talk", "text": str(text)[:300]}))
        finally:
            self._pocket_talk_only = False

    # -- its window on this PC (5.9.2) ----------------------------------------------------------------------
    def _pocket_window_at_start(self):
        """Open it with the app, for a second monitor (Settings › Pocket Deck): the deck's window process does, once
        the deck itself is up."""
        server = self._pocket_deck_server()
        if server is not None and self.config.get("pocket_window_at_start"):
            server.set_host_value("pocket_window", dict((self.config.get("popout_geometry") or {}).get("pocket-deck") or {}))

    # -- the buttons (5.9.2): Settings › Helm › POCKET DECK has them, their keys and who may press them ("pc", this PC's window
    # alone; "all"; "off") -------
    def _pocket_may_press(self, here):
        who = self.config.get("pocket_buttons")
        return who == "all" or (bool(here) and who != "off")

    def _pocket_buttons(self, shown="", here=True):
        """What the row under this screen holds, or None while it's off: each button's key, whether it's lit (from what
        the game says is on, never from a press) and, when it can't be pressed now, why. ``locked``: this device may see
        them, not press them."""
        if self.config.get("pocket_buttons") == "off":
            return None
        locked = not self._pocket_may_press(here)
        if shown not in pocket_buttons.SCREENS:
            return {"groups": [], "power": False, "locked": locked}
        where = {"foot": "foot", "srv": "srv"}.get(self._pocket_vehicle(), "ship")
        lit = self._pocket_ship()["lit"]
        out = []
        for name, rows in pocket_buttons.groups(self.config, shown):
            keys = []
            for ident, label, hold in rows:
                key, why = self._pocket_key(ident, where)
                keys.append({"id": ident, "label": label, "hold": hold, "key": key, "why": why,
                             "lit": lit.get(LIT.get(ident, "")) if ident in LIT else None})
            out.append({"name": name, "keys": keys})
        return {"groups": out, "power": where in watcher_ship.POWER_ACTIONS, "locked": locked}

    def _pocket_presses(self, ident, where):
        """Every one of Elite's controls a button presses there, in order: several for a sequence, the crew's own or one you've
        recorded for it in Settings › Voice."""
        action = pocket_buttons.control(ident, where)
        if action is None:
            return ()
        try:
            steps = self._ship_macro_steps(pocket_buttons.command(ident), where, "on")
        except ValueError:
            steps = ()
        return elite_macros.actions_in(steps) or (action,)

    def _pocket_key(self, ident, where):
        """(the key or keys Elite has for a button, or "", why it can't be pressed, or "")."""
        if ident.startswith("vc_"):
            return "", "" if where == "srv" or ident != "vc_rig" else "Out in the Rhino"
        kept = self.__dict__.setdefault("_pocket_keys", {})
        now = time.monotonic()
        held = kept.get((ident, where))
        if held and now - held[0] < KEYS_FRESH_S:
            return held[1]
        presses = [(action, *self._ship_binding(action)) for action in self._pocket_presses(ident, where)]
        without = next(((action, problem) for action, binding, problem in presses if binding is None), None)
        if not presses:
            found = ("", {"foot": "Not on foot", "srv": "Not in the SRV", "ship": "Not in the ship"}[where])
        elif without:
            waiting = getattr(self, "_helm_waiting", None)
            found = ("", "APPLY it in Helm" if callable(waiting) and waiting(without[0]) else "No key set" if without[1] == "no_key" else "Can't press that key")
        else:
            found = (", ".join(elite_keys.label(*binding) for _action, binding, _problem in presses), "")
        kept[(ident, where)] = (now, found)
        return found

    def _pocket_press(self, ident, pips=None, here=False):
        """One button pressed on Pocket Deck: {"ok", "said"}. It goes the way a spoken command does, with the same
        checks (where you are, Elite in front, the switch already there, a keyboard key to press)."""
        if not self._pocket_may_press(here):
            return {"ok": False, "said": NOT_FROM_HERE}
        if self._ship_recording():
            return {"ok": False, "said": "Finish recording your sequence in Void Compass first."}
        ident = str(ident or "")
        if ident == "power":
            return self._pocket_power(pips)
        if ident not in pocket_buttons.on_any(self.config):
            return {"ok": False, "said": "There's no such button."}
        if ident.startswith("vc_"):
            return self._pocket_own_button(ident)
        # As you've made it in Settings › Voice, if you have: its own sequence is kept by the command's name.
        command = pocket_buttons.command(ident)
        ok, said = self._ship_ask(command, "press" if command.kind == "press" else "toggle")
        return {"ok": ok, "said": said}

    def _pocket_own_button(self, ident):
        mining = self.features.of("mining")
        if ident == "vc_rig":
            taken = {row["slot"] for row in (mining.api_rigs() or {}).get("rigs") or ()}
            slot = next((number for number in range(1, 7) if number not in taken), None)
            if slot is None:
                return {"ok": False, "said": "All six rigs are down."}
            return {"ok": bool(mining._rig_mark(slot)), "said": f"Rig {slot} marked here."}
        done = mining.api_rhino_action(pocket_buttons.OWN[ident])
        return {"ok": bool(done.get("done")), "said": ""}

    def _pocket_power(self, pips):
        """Pips as [system, how many] (0 to 4), or None to balance them: the rest is shared between the other two."""
        where = self._ship_live_status()[1]
        if pips is None:
            power = {"reset": True}
        else:
            try:
                system, count = int(pips[0]), int(pips[1])
            except (TypeError, ValueError, IndexError):
                return {"ok": False, "said": "Those aren't pips."}
            if system not in (0, 1, 2) or not 0 <= count <= 4:
                return {"ok": False, "said": "Those aren't pips."}
            left = 12 - 2 * count
            others = [index for index in range(3) if index != system]
            target = [0, 0, 0]
            target[system] = 2 * count
            for index, other in enumerate(others):
                target[other] = left // 2 + (1 if index < left % 2 else 0)
            power = {"target": tuple(target)}
        ok, said = self._ship_power_ask(power, where)
        return {"ok": ok, "said": said}
