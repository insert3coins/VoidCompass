"""5.6.9: the jump clock, timed from the game itself.

The game writes no journal event when the jump key is pressed: Status.json's
charging flags show it. When the charge is done the journal writes StartJump
and the game counts down; Status' FsdJump bit rises with it, and the ship
leaves COUNTDOWN_S later (core/jump_countdown.py). FSDJump (or SupercruiseEntry)
says it has arrived. The clock notes those moments for each jump and learns
from the commander's own jumps how long the charge and the journey take, so the
Navigation HUD counts down with the game. Status moments use the file's own
write time; journal moments the time they were read (the watcher polls quickly
while a jump is under way).

5.9.1: until now the FsdJump bit was taken for the tunnel, so the HUD's count
ended as the game's began. The samples saved before keep their meaning: "lead"
and "countdown" end at the bit, "tunnel" runs from the bit to the arrival.
"""

import json
import os
import statistics

from voidcompass.core.jump_countdown import COUNTDOWN_S, ENGAGE_S

KINDS = ("hyperspace", "supercruise")
# press -> StartJump (the charge), press -> FsdJump bit, StartJump -> FsdJump bit, FsdJump bit -> arrival.
SEGMENTS = ("charge", "lead", "countdown", "tunnel")
# Anything outside these (a charge held by mass lock, a stalled load) is not learned from.
LIMITS = {"charge": (0.5, 40.0), "lead": (0.5, 40.0), "countdown": (0.0, 25.0), "tunnel": (0.5, 60.0)}
# StartJump to arrival in a commander's journals: 18-19 s in 931 of 953
# hyperspace jumps, 5 s in 107 of 113 supercruise entries.
TRANSIT = {"hyperspace": 18.5, "supercruise": 5.0}
KEEP = 9
# A charge or jump with no outcome after this long is forgotten.
STALE_S = 90.0
# The charging flag fell and no StartJump came: the charge was cancelled.
CANCEL_S = 2.0
# The FSD cooldown (Status' FsdCooldown bit), learned by what came before it.
AFTER = ("hyperspace", "supercruise", "drop", "other")
COOL_LIMITS = (1.0, 120.0)
# A jump, supercruise entry or drop this close to the bit rising caused it.
CAUSE_S = 8.0


class JumpClock:
    def __init__(self, samples=None, cooldown=None):
        self.cooldown = {after: [float(v) for v in (cooldown or {}).get(after) or [] if isinstance(v, (int, float))][-KEEP:]
                         for after in AFTER} if isinstance(cooldown, dict) else {after: [] for after in AFTER}
        self.recent = []
        self.cool = None
        self.samples = {kind: {segment: [] for segment in SEGMENTS} for kind in KINDS}
        for kind, rows in (samples or {}).items():
            if kind not in self.samples or not isinstance(rows, dict):
                continue
            for segment, values in rows.items():
                if segment in SEGMENTS and isinstance(values, list):
                    self.samples[kind][segment] = [float(v) for v in values if isinstance(v, (int, float))][-KEEP:]
        self.jump = None

    @classmethod
    def load(cls, path):
        try:
            with open(path, "r", encoding="utf-8") as handle:
                saved = json.load(handle)
                return cls(saved.get("samples"), saved.get("cooldown"))
        except (OSError, ValueError, AttributeError):
            return cls()

    def save(self, path):
        if not path:
            return
        try:
            os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
            temp = f"{path}.tmp"
            with open(temp, "w", encoding="utf-8") as handle:
                json.dump({"samples": self.samples, "cooldown": self.cooldown}, handle)
            os.replace(temp, path)
        except OSError:
            pass

    def expected(self, kind, segment):
        values = self.samples.get(kind, {}).get(segment) or []
        return statistics.median(values) if values else None

    # --------------------------------------------------------------- moments
    def charging(self, kind, at):
        """Status: the drive is charging (the jump key was pressed)."""
        kind = kind if kind in KINDS else "supercruise"
        jump = self.jump
        if jump and jump.get("bit") and at - jump["bit"] < LIMITS["tunnel"][1]:
            return
        if jump and not jump.get("bit") and at - jump["seen"] < STALE_S and not self._cancelled(jump, at):
            # The hyperdrive bit can arrive a write later than the charging bit.
            if kind == "hyperspace":
                jump["kind"] = kind
            jump["dropped"] = None
            jump["seen"] = at
            return
        self.jump = {"kind": kind, "press": at, "start": None, "bit": None, "dropped": None, "seen": at}

    def charge_dropped(self, at):
        """Status: the charging flag fell (the charge was done, or cancelled)."""
        if self.jump and not self.jump.get("bit") and not self.jump.get("dropped"):
            self.jump["dropped"] = at

    def started(self, kind, at):
        """Journal: StartJump. The charge is done and the game's countdown begins."""
        kind = kind if kind in KINDS else "hyperspace"
        jump = self.jump
        fresh = (not jump or (jump.get("bit") and jump.get("start")) or (jump["kind"] != kind and jump.get("start"))
                 or at - jump["seen"] > STALE_S or self._cancelled(jump, at))
        if fresh:
            jump = self.jump = {"kind": kind, "press": None, "start": None, "bit": None, "dropped": None, "seen": at}
        jump["kind"] = kind
        jump["start"] = at
        jump["dropped"] = None
        jump["seen"] = at
        if jump.get("press") is not None:
            self._learn(kind, "charge", at - jump["press"])
        if jump.get("bit") is not None:
            # The bit was read first, a moment before StartJump: the countdown began at the earlier of the two.
            jump["start"] = min(at, jump["bit"])

    def counting(self, at):
        """Status: the FsdJump bit rose, with StartJump: the game's countdown has begun."""
        jump = self.jump
        if not jump or jump.get("bit") or at - jump["seen"] > STALE_S:
            return
        jump["bit"] = at
        jump["seen"] = at
        if jump.get("press") is not None:
            self._learn(jump["kind"], "lead", at - jump["press"])
        if jump.get("start") is not None:
            self._learn(jump["kind"], "countdown", at - jump["start"])

    def arrived(self, kind, at):
        """Journal: FSDJump or SupercruiseEntry. Returns True if it learned something."""
        self._happened(kind, at)
        jump, self.jump = self.jump, None
        if not jump or jump["kind"] != kind or at - jump["seen"] > STALE_S:
            return False
        if jump.get("bit") is not None:
            self._learn(kind, "tunnel", at - jump["bit"])
        return True

    def cancel(self):
        self.jump = self.cool = None

    def dropped(self, at):
        """Journal: SupercruiseExit, which starts a cooldown of its own."""
        self._happened("drop", at)

    def cooling(self, at):
        """Status: the FsdCooldown bit rose."""
        self.cool = {"start": at}

    def cooled(self, at):
        """Status: the FsdCooldown bit fell. Returns True if it learned the length."""
        cool, self.cool = self.cool, None
        if not cool:
            return False
        low, high = COOL_LIMITS
        length = at - cool["start"]
        if not low <= length <= high:
            return False
        rows = self.cooldown[self._cause(cool["start"])]
        rows.append(round(length, 3))
        del rows[:-KEEP]
        return True

    def cool_view(self, now):
        """The cooldown for the HUD, as epoch milliseconds, or None."""
        cool = self.cool
        if not cool or now - cool["start"] > COOL_LIMITS[1] + 30:
            return None
        after = self._cause(cool["start"])
        rows = self.cooldown[after]
        ready = cool["start"] + statistics.median(rows) if rows else None
        return {"after": after, "start": int(round(cool["start"] * 1000)),
                "ready": int(round(ready * 1000)) if ready is not None else None, "exact": ready is not None}

    def charge_expected(self, kind):
        """How long the charge takes (the press to StartJump), from this commander's jumps; older files measured
        only the press to the FsdJump bit, a moment after StartJump."""
        charge = self.expected(kind, "charge")
        if charge is None:
            lead = self.expected(kind, "lead")
            charge = lead - (self.expected(kind, "countdown") or 0.0) if lead is not None else None
        return charge

    # ----------------------------------------------------------------- view
    def view(self, now):
        """What the HUD needs, as epoch milliseconds, or None between jumps: when the game's countdown begins
        ("count"), when its numbers are done ("engage") and when the ship leaves ("jump")."""
        jump = self.jump
        if not jump or now - jump["seen"] > STALE_S or self._cancelled(jump, now):
            return None
        kind = jump["kind"]
        # StartJump, or the FsdJump bit when it was read first; before either, the press and the measured charge.
        begun = jump["start"] if jump.get("start") is not None else jump.get("bit")
        anchored = begun is not None
        if begun is None and jump.get("press") is not None:
            charge = self.charge_expected(kind)
            begun = jump["press"] + charge if charge is not None else None
        leaves = begun + COUNTDOWN_S if begun is not None else None
        jumped = anchored and now >= leaves
        tunnel = self.expected(kind, "tunnel")
        arrive = None
        if jump.get("bit") is not None and tunnel is not None:
            arrive = jump["bit"] + tunnel
        elif jump.get("start") is not None:
            arrive = jump["start"] + TRANSIT[kind]
        elif begun is not None and tunnel is not None:
            arrive = begun + tunnel

        def ms(value):
            return int(round(value * 1000)) if value is not None else None

        return {
            "kind": kind,
            "press": ms(jump.get("press")),
            "start": ms(jump.get("start")),
            "count": ms(begun),
            "engage": ms(leaves - ENGAGE_S if leaves is not None else None),
            "jump": ms(leaves),
            "jumped": jumped,
            "arrive": ms(arrive),
            # Timed: by the game itself (StartJump), or by this commander's measured charge.
            "exact": leaves is not None,
            # The game's countdown is running (it began, and the ship hasn't left).
            "counting": anchored and not jumped,
        }

    def countdown_left(self, now):
        """Seconds until the ship leaves while the game's countdown runs, else None."""
        view = self.view(now)
        if not view or not view["counting"]:
            return None
        return max(0.0, view["jump"] / 1000.0 - now)

    # -------------------------------------------------------------- private
    def _happened(self, kind, at):
        self.recent = (self.recent + [(kind, at)])[-4:]

    def _cause(self, start):
        # Status and the journal are read apart, so the cause may be noted
        # just before or just after the bit rises.
        near = [kind for kind, at in self.recent if abs(at - start) <= CAUSE_S]
        return near[-1] if near else "other"

    def _cancelled(self, jump, now):
        return bool(jump.get("dropped") and not jump.get("start") and not jump.get("bit")
                    and now - jump["dropped"] > CANCEL_S)

    def _learn(self, kind, segment, value):
        low, high = LIMITS[segment]
        if not low <= value <= high:
            return False
        rows = self.samples[kind][segment]
        rows.append(round(float(value), 3))
        del rows[:-KEEP]
        return True
