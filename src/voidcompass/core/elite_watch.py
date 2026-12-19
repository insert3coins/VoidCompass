"""One of Elite's own controls, listened for where the game writes nothing down (6.0.1).

You send your ship off from the Rhino and neither the journal nor Status.json says a word, so the way back to it stayed up.
Only the control that's asked for is looked at, wherever it's bound (a pad, a stick, the keyboard), only while Elite's window
is in front, and only until it's told to stop."""
from __future__ import annotations

import logging
import threading
import time

from voidcompass.core import elite_recorder

POLL_S = 0.02


def wanted_bindings(bindings, action):
    """That control's bindings, and any other that starts with the same button or key: the longer combination is the one Elite takes."""
    triggers = {row.trigger for row in bindings if row.action == action}
    return tuple(row for row in bindings if row.trigger in triggers)


def pressed(bindings, action, before, down):
    """What it was pressed with, if it has just been: its button or key went down with the rest of its combination held, and no
    longer combination is. "" when it wasn't."""
    for trigger in sorted(set(down) - set(before)):
        held = [row for row in bindings if row.trigger == trigger and row.modifiers <= set(down)]
        most = max((len(row.modifiers) for row in held), default=0)
        if any(row.action == action and len(row.modifiers) == most for row in held):
            return trigger
    return ""


class ControlWatch:
    """``snapshot()``: what's held now, in elite_recorder's words. ``in_front()``: Elite's window is. ``call(trigger)`` comes on
    this thread."""

    def __init__(self, bindings, action, snapshot, in_front, call, sleep=time.sleep):
        self.action, self.bindings = action, wanted_bindings(bindings, action)
        self.snapshot, self.in_front, self.call, self.sleep = snapshot, in_front, call, sleep
        self._before, self._running = None, False

    @property
    def running(self):
        return self._running

    def start(self):
        if self._running or not self.bindings:
            return False
        self._running = True
        threading.Thread(target=self._loop, name=f"elite-control-{self.action}", daemon=True).start()
        return True

    def stop(self):
        self._running = False

    def look(self):
        """Once. Nothing's read while another window has the keyboard, and what was held as you came back isn't a press."""
        if not self.in_front():
            self._before = None
            return ""
        down = set(self.snapshot())
        before, self._before = self._before, down
        trigger = pressed(self.bindings, self.action, before, down) if before is not None else ""
        if trigger:
            self.call(trigger)
        return trigger

    def _loop(self):
        while self._running:
            try:
                self.look()
            except Exception:
                logging.warning("Elite's %s can't be listened for", self.action, exc_info=True)
                self._running = False
                return
            self.sleep(POLL_S)


def listen(binds, hub, game, place, action, call):
    """A watch on ``action`` as it's bound now for ``place`` ("ship", "srv", "foot"), started; None when it isn't bound to anything
    we can read."""
    binds.refresh()
    bindings = wanted_bindings(elite_recorder.bindings_for(binds, place), action)
    if not any(row.action == action for row in bindings):
        return None
    tokens = {token for row in bindings for token in (row.trigger, *row.modifiers)}
    keyboard = elite_recorder.BoundKeyboard(bindings) if any(token.startswith("key:") for token in tokens) else None
    pads = any(not token.startswith("key:") for token in tokens)

    def snapshot():
        down = keyboard.snapshot() if keyboard is not None else set()
        if pads:
            hub.refresh()
            down |= hub.snapshot() & tokens
        return down
    game.find()
    watch = ControlWatch(bindings, action, snapshot, game.in_front, call)
    return watch if watch.start() else None
