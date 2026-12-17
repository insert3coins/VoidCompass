"""Counting again, once (5.9.2).

Before 5.9.2 a tonne was one of Elite's MiningRefined events, which run 10 to 30% over what comes aboard, and a Rhino run added
every wobble of its hold as well. What was saved that way is put right from the journals, once for each record (each keeps a
``by_hold`` mark). What the journals no longer cover is brought down by what they show on the whole, or left when they show
nothing.
"""
from __future__ import annotations


class Counted:
    """The Rhino's refining events, and the tonnes that came of them (MiningRecord.every)."""

    def __init__(self, events, aboard):
        self.aboard = aboard
        self.events = [row for row in events if row[1]]
        self.rhino = [row for row in aboard if row[1]]
        every = {}
        for _at, _srv, _type, name in self.events:
            every.setdefault(name.casefold(), [0, 0])[0] += 1
        for _at, _srv, _type, name, tonnes in self.rhino:
            every.setdefault(name.casefold(), [0, 0])[1] += tonnes
        self.by_name = {name: tonnes / count for name, (count, tonnes) in every.items() if count}
        self.overall = sum(row[4] for row in self.rhino) / len(self.events) if self.events else None

    def covers(self, at):
        """The journals go back that far (as far as the Rhino's concerned)."""
        return bool(self.events) and self.events[0][0] <= at

    def run(self, begin, end):
        """(events, {commodity: tonnes}) between two times."""
        taken = {}
        for at, _srv, _type, name, tonnes in self.rhino:
            if begin <= at <= end:
                taken[name] = taken.get(name, 0) + tonnes
        return sum(1 for row in self.events if begin <= row[0] <= end), {name: t for name, t in taken.items() if t > 0}

    def share(self, name="", begin=None, end=None):
        """Tonnes for each event: between two times when the journals have them, else of this commodity, else of all."""
        if begin is not None:
            count, taken = self.run(begin, end)
            if count and taken:
                return min(1.0, sum(taken.values()) / count)
        return self.by_name.get(str(name or "").casefold(), self.overall)


def less(tonnes, share):
    return int(tonnes or 0) if share is None else round(int(tonnes or 0) * share)
