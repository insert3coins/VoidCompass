"""Powerplay (5.4.9.8; a feature of its own since 5.8.7): the Powerplay page,
its record from the journal and the Powerplay overlay.

The record (pledge, rank, merits, the systems you worked, your objectives) is
part of the commander's record the deck keeps (companion_state.json, under
"powerplay"), so the API, the Bridge, Crew Orders and TALK read it there; this
feature keeps it up to date and draws it.
"""

from __future__ import annotations

import logging
import time

from voidcompass.features.base import Feature
from voidcompass.powerplay import powerplay_operations


class PowerplayFeature(Feature):
    id = "powerplay"
    title = "Powerplay"
    page = "powerplay"
    events = frozenset(powerplay_operations.POWERPLAY_EVENTS)
    replay = True               # the record counts the startup catch-up too
    hooks = {"overlay.opened": "overlay_opened"}

    def state(self):
        return self.core.record("powerplay") or {}

    # -- the journal --------------------------------------------------------------------
    def observe(self, event, raw):
        previous = self.core.record("powerplay")
        power = powerplay_operations.reduce_event(previous, event, raw, current_system=self.core.here()["system"])
        if power != previous:
            self.core.keep_record("powerplay", power)
            self.update_overlay()
            self.core.publish(now=False)

    # -- the page and the overlay -------------------------------------------------------
    def workspace(self):
        """Made again when the record changes, or each minute (a cycle ends by the clock). The Bridge asks with every update."""
        record, started, minute = self.core.record("powerplay"), self.core.session_started(), int(time.time() // 60)
        held = getattr(self, "_workspace_held", None)
        if held is None or held[0] is not record or held[1] != (started, minute):
            held = self._workspace_held = (record, (started, minute), powerplay_operations.build_workspace(record or {}, session_started=started))
        return held[2]

    def overlay_opened(self, name):
        if name == "powerplay_hud":
            self.update_overlay()

    def update_overlay(self):
        overlay = self.core.overlay("powerplay_hud")
        if overlay is None:
            return
        try:
            overlay.update(self.workspace())
        except Exception as exc:
            logging.warning("Powerplay overlay refresh failed: %s", exc)

    def command(self, operation, payload):
        if operation == "copy_system":
            return self.core.copy(str(payload.get("system") or "").strip()[:140])
        state = self.state()
        if operation == "add_objective":
            state, changed = powerplay_operations.add_objective(state, payload)
        elif operation in {"select_objective", "toggle_objective", "delete_objective", "step_objective"}:
            if operation == "delete_objective" and not payload.get("confirmed"):
                return False
            # step_objective moves a hand-counted assignment by the
            # button's data-offset (the journal can't count those).
            state, changed = powerplay_operations.change_objective(
                state, payload.get("objective_id"), operation, step=payload.get("offset") or 0)
        elif operation == "select_dossier":
            state, changed = powerplay_operations.select_dossier(state, payload.get("dossier"))
        else:
            return False
        if not changed:
            return False
        self.core.keep_record("powerplay", state)
        self.update_overlay()
        return True
