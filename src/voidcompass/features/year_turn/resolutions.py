"""The crew's resolutions for the new year (5.9.1): each companion offers one, from what they look after, set a little
past last year's figure (or a first step where last year had none of it), and the journal keeps track all year."""
from __future__ import annotations

import math

from voidcompass.features.year_turn import words
from voidcompass.features.year_turn.ledger import value

# What each companion looks after, the first preferred when it's a tie.
OWNERS = {
    "meridian": ("regions", "furthest", "ly", "jumps"),
    "axiom": ("mapped", "codex", "discovered"),
    "aster": ("missions", "earned"),
    "lyra": ("engineering", "scooped"),
    "nova": ("postcards", "footfalls", "species"),
    "watcher": ("hours",),
    "parallax": ("landings",),
    "rivet": ("kills", "mined"),
}
# A first step, for a measure last year had little or none of.
STARTER = {"ly": 5000, "jumps": 100, "furthest": 5000, "regions": 3, "discovered": 10, "mapped": 5, "codex": 5,
           "species": 10, "footfalls": 3, "postcards": 10, "earned": 100_000_000, "missions": 10, "scooped": 500,
           "engineering": 10, "hours": 50, "landings": 10, "docked": 25, "kills": 10, "mined": 50}
# As far as a measure can go: the galaxy's far edge is about 65,000 light years from Sol; there are 42 regions.
LIMIT = {"furthest": 65000, "regions": 42}
GROWTH = 1.2


def nice(number):
    """A round target: two significant figures (14,515 → 15,000; 36 stays 36)."""
    number = max(1, int(math.ceil(number)))
    if number < 100:
        return number
    step = 10 ** (len(str(number)) - 2)
    return int(math.ceil(number / step) * step)


def target(metric, last):
    goal = nice(max(STARTER[metric], last * GROWTH))
    return min(goal, LIMIT[metric]) if metric in LIMIT else goal


def amount(metric, number):
    """The target as said: credits in words, the rest with commas."""
    number = int(number)
    if metric == "earned":
        if number >= 1_000_000_000:
            return f"{number / 1e9:.1f}".rstrip("0").rstrip(".") + " billion"
        if number >= 1_000_000:
            return f"{number / 1e6:.0f} million"
    return f"{number:,}"


def goal(metric, number):
    return words.GOALS[metric].format(n=amount(metric, number))


def offer(speaker, facts, year):
    """This companion's resolution for ``year``, from last year's ``facts``, or None."""
    metrics = OWNERS.get(speaker)
    if not metrics:
        return None
    open_ = [metric for metric in metrics if not (metric in LIMIT and value(facts, metric) >= LIMIT[metric] * .95)]
    if not open_:
        return None
    # The measure least done against its first step: something new beats more of the same.
    metric = min(open_, key=lambda key: (value(facts, key) / STARTER[key], metrics.index(key)))
    number = target(metric, value(facts, metric))
    phrase = goal(metric, number)
    return {"id": f"{speaker}:{metric}", "speaker": speaker, "metric": metric, "target": number, "year": int(year),
            "goal": phrase, "state": "offered", "kept_at": None, "last": value(facts, metric)}


def offers(crew, facts, year):
    rows = [offer(speaker, facts, year) for speaker in crew]
    return [row for row in rows if row]


def progress(item, facts):
    """(this year's figure, percent of the target)."""
    done = value(facts, item.get("metric"))
    goal_ = max(1, int(item.get("target") or 1))
    return done, min(100, int(done * 100 / goal_))


def kept_now(items, facts):
    """The accepted resolutions this year's ``facts`` have just met (not marked kept before)."""
    return [item for item in items or () if item.get("state") == "accepted" and not item.get("kept_at")
            and value(facts, item.get("metric")) >= int(item.get("target") or 0) > 0]
