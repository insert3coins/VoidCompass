"""The tonnes that really came aboard while you mined (6.0.1).

Elite writes a MiningRefined each time the refinery turns something out, and writes more of them than it gives tonnes: up to
1.3 for each one in a ring, about 1.1 to 1.25 in the Rhino. The hold's own count is right (it agrees with the game's
Quantity_Mined), and every Cargo event has it. So the tonnes are what the hold gained while you were refining, less everything
else that changed it: limpets out, goods scooped or thrown out, what the Rhino sent to the ship. The count also runs a tonne or
two ahead now and then and is put back, so a change can be negative.

A Cargo event gives one total. Between materials it's shared out by how often each was refined, a burst at a time: within a
tonne a trip of what was then unloaded. A journal from before the game counted as you go is taken a tonne an event.

``MinedTonnes.feed(raw)`` takes the journal in order and returns what changed: [{"srv", "type", "name", "t"}]. ``note(raw)``
puts that on the event itself (nearly always a Cargo), where ``refined(raw)`` finds it: the live app notes every event once,
and so do the history imports, so everything that shows tonnes shows the same ones.
"""
from __future__ import annotations

from datetime import datetime

EVENTS = frozenset((
    "MiningRefined", "Cargo", "CargoTransfer", "CollectCargo", "EjectCargo", "LaunchDrone", "Synthesis", "LaunchSRV", "DockSRV",
    "SRVDestroyed", "BuyDrones", "SellDrones", "MarketBuy", "MarketSell", "Docked", "Undocked", "FSDJump", "Died", "LoadGame",
    "Shutdown"))
KEY = "_refined"
BURST_S = 20            # nothing refined for this long, and the next burst is shared out on its own
SLIP_T = 5              # the count wobbles by less than this; more is cargo moved some way the journal didn't say
LEAD_T = 20             # how far it can run ahead of the events (docked with ore still in the refinery, it all lands at once)
LATE_READS = 2          # goods thrown out can take a count or two to show
QUIET_S = 15            # docked with nothing refined for this long, and a rise isn't ore
LIMPETS_SYNTHESISED = 4
_SIGN = {"BuyDrones": 1, "MarketBuy": 1, "SellDrones": -1, "MarketSell": -1}


def refined(raw):
    """What a noted event says came aboard (nothing, for nearly all of them)."""
    return (raw.get(KEY) if isinstance(raw, dict) else None) or ()


def _int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _plain(kind):
    """"$platinum_name;" as a word, for a journal that gave no name of its own."""
    text = str(kind or "").strip("$; ")
    text = (text[:-5] if text.casefold().endswith("_name") else text).replace("_", " ")
    return text[:1].upper() + text[1:]


def _seconds(stamp):
    try:
        return datetime.fromisoformat(str(stamp).replace("Z", "+00:00")).timestamp()
    except (TypeError, ValueError):
        return None


def _shares(total, weights):
    """``total`` shared out in whole tonnes by weight, the biggest remainders first."""
    every = sum(weights.values())
    if not every:
        return {}
    exact = {key: total * weight / every for key, weight in weights.items()}
    out = {key: int(value) for key, value in exact.items()}
    for key in sorted(exact, key=lambda key: (out[key] - exact[key], -weights[key], key))[:total - sum(out.values())]:
        out[key] += 1
    return out


class _Hold:
    """The ship's hold, or the Rhino's, while you refine into it."""

    def __init__(self, srv, count=None):
        self.srv = srv
        self.names = {}
        self.open = self.docked = False
        self.settle(count)

    def settle(self, count=None):
        """Count from here: ``due`` is what's known to have changed it since (the next counts may not have it in yet)."""
        self.count = self.seen = count
        self.due = 0

    def start(self):
        if not self.open:
            self.open, self.read = True, False
            self.base, self.moved = self.count, self.due
            self.events = self.given = self.before = self.fresh = self.late = 0
            self.burst, self.shared, self.at = {}, {}, None

    def move(self, tonnes):
        if self.open:
            self.moved += tonnes
            self.fresh += tonnes
        else:
            self.due += tonnes

    def refine(self, raw):
        self.start()
        at = _seconds(raw.get("timestamp"))
        if self.at is not None and at is not None and at - self.at > BURST_S:
            self.before, self.burst, self.shared = self.given, {}, {}
        self.at = at
        key = str(raw.get("Type") or raw.get("Type_Localised") or "")
        self.names[key] = str(raw.get("Type_Localised") or _plain(key))
        count = max(1, _int(raw.get("Count"), 1))
        self.events += count
        self.burst[key] = self.burst.get(key, 0) + count

    def counted(self, count, at=None, last=False):
        self.seen = count
        if not self.open:
            # Ore can land before the first event says so: a few tonnes more than expected is kept as a lead, not settled.
            if self.count is None or count == self.count + self.due \
                    or not min(0, self.due) - SLIP_T < count - self.count < max(0, self.due) + SLIP_T:
                self.settle(count)
            return []
        self.read = True
        if self.base is None:               # joined part way through: what's been refined so far is taken as aboard
            self.base = count - self.moved - self.events
        net = count - self.base - self.moved
        if not last and abs(self.fresh) >= SLIP_T and abs(net - self.given) > abs(self.fresh) / 2 and self.late < LATE_READS:
            self.late += 1
            return []
        self.fresh = self.late = 0
        if net < self.given and (count == 0 or self.given - net >= SLIP_T):
            self.moved += net - self.given
            net = self.given
        elif net > self.events + LEAD_T:
            self.moved += net - self.events
            net = self.events
        elif net > self.given and self.docked and None not in (at, self.at) and at - self.at > QUIET_S:
            self.moved += net - self.given
            net = self.given
        return self._give(min(max(net, 0), self.events))

    def _give(self, total):
        shares = _shares(max(0, total - self.before), self.burst)
        rows = [{"srv": self.srv, "type": key, "name": self.names[key], "t": shares.get(key, 0) - self.shared.get(key, 0)}
                for key in self.burst if shares.get(key, 0) != self.shared.get(key, 0)]
        self.shared = shares
        self.given = self.before + sum(shares.values())
        return rows

    def caught_up(self):
        """The last count stands, if it was being waited on."""
        return self.counted(self.seen, last=True) if self.open and self.late else []

    def close(self):
        """Done refining. With no count at all since it began, an event is the best there is for a tonne."""
        rows = self._give(self.events) if self.open and not self.read else self.caught_up()
        self.open = False
        self.settle(self.seen)
        return rows


class MinedTonnes:
    """One commander's refining, followed through the journal."""

    def __init__(self):
        self.ship = _Hold(False)
        self.rhino = _Hold(True)
        self.in_srv = False

    @property
    def hold(self):
        return self.rhino if self.in_srv else self.ship

    def feed(self, raw):
        event = raw.get("event") if isinstance(raw, dict) else None
        if event not in EVENTS:
            return []
        if event == "MiningRefined":
            self.hold.refine(raw)
        elif event == "Cargo":
            self.in_srv = str(raw.get("Vessel") or "Ship").casefold() == "srv"
            return self.hold.counted(max(0, _int(raw.get("Count"))), _seconds(raw.get("timestamp")))
        elif event == "LaunchDrone":
            self.ship.move(-1)
        elif event == "Synthesis":
            if "limpet" in str(raw.get("Name") or "").casefold():
                self.ship.move(LIMPETS_SYNTHESISED)
        elif event == "CollectCargo":
            self.hold.move(1)
        elif event == "EjectCargo":
            self.hold.move(-max(1, _int(raw.get("Count"), 1)))
        elif event in _SIGN:
            self.ship.move(_SIGN[event] * _int(raw.get("Count")))
        elif event == "CargoTransfer":
            for row in raw.get("Transfers") or ():
                if isinstance(row, dict):
                    way = {"tosrv": 1, "toship": -1 if self.in_srv else 1, "tocarrier": -1}
                    self.hold.move(way.get(str(row.get("Direction") or "").casefold(), 0) * _int(row.get("Count")))
        elif event == "LaunchSRV":
            rows = self.ship.close() + self.rhino.close()
            self.in_srv, self.rhino = True, _Hold(True, 0)      # it always goes out empty
            self.rhino.start()
            return rows
        elif event in ("DockSRV", "SRVDestroyed"):
            rows = self.rhino.close()
            self.in_srv, self.rhino = False, _Hold(True)
            self.ship.settle()              # what it carried is in the ship's hold now
            return rows
        elif event == "Docked":             # the refinery goes on emptying itself into the hold
            self.ship.docked = True
            return self.ship.caught_up()
        else:                               # off the pad, gone elsewhere, dead or logged off
            self.ship.docked = False
            return self.ship.close() + self.rhino.close()
        return []

    def note(self, raw):
        """Follow an event, and put what came aboard on it for everyone who reads it."""
        rows = self.feed(raw)
        if rows:
            raw[KEY] = rows
        return rows
