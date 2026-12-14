"""The Turn of the Year as a scene (5.9.1): who's there, and their lines in order. Pure: the feature hands in the
year's facts, the crew and the time, and queues what comes back."""
from __future__ import annotations

from voidcompass.features.year_turn import words
from voidcompass.features.year_turn.ledger import busiest_month, turn_at, value

# The look-back in this order (the Watcher has the last word); the toast with the one on watch last.
ORDER = ("meridian", "axiom", "aster", "lyra", "nova", "parallax", "rivet", "watcher")
BUILT_IN = frozenset(ORDER)


def present(on_watch, flown, aboard=lambda identity: True, guests=()):
    """The one on watch, then every crewmate you've flown with who's aboard (built-in first, then guests)."""
    flown = set(flown or ())
    crew = [on_watch]
    for identity in (*ORDER, *guests):
        if identity != on_watch and identity in flown and aboard(identity):
            crew.append(identity)
    return crew


def _count(number):
    number = int(number or 0)
    if number >= 1_000_000:
        return f"{number / 1e6:.1f}".rstrip("0").rstrip(".") + " million"
    return f"{number:,}"


def _credits(number):
    number = int(number or 0)
    if number >= 1_000_000_000:
        return f"{number / 1e9:.1f}".rstrip("0").rstrip(".") + " billion"
    if number >= 1_000_000:
        return f"{number / 1e6:.0f} million"
    return f"{number:,}"


def fields(facts, year):
    """(the words a line is filled with, the figures its ``needs`` are checked against)."""
    facts = facts or {}
    ships = facts.get("ships_bought") or []
    payday = facts.get("payday") or {}
    have = {
        "jumps": value(facts, "jumps"), "ly": value(facts, "ly"), "furthest_ly": value(facts, "furthest"),
        "furthest_system": (facts.get("furthest") or {}).get("system") or "", "regions": value(facts, "regions"),
        "discovered": value(facts, "discovered"), "mapped": value(facts, "mapped"), "footfalls": value(facts, "footfalls"),
        "codex": value(facts, "codex"), "species": value(facts, "species"), "postcards": value(facts, "postcards"),
        "earned": value(facts, "earned"), "payday": int(payday.get("cr") or 0), "payday_what": payday.get("what") or "",
        "ship_bought": ships[-1]["type"] if ships else "", "kills": value(facts, "kills"), "deaths": value(facts, "deaths"),
        "engineering": value(facts, "engineering"), "mined": value(facts, "mined"), "missions": value(facts, "missions"),
        "scooped": value(facts, "scooped"), "landings": value(facts, "landings"), "docked": value(facts, "docked"),
        "hours": value(facts, "hours"), "busiest_month": busiest_month(facts),
    }
    said = {key: (_count(number) if isinstance(number, int) else number) for key, number in have.items()}
    for key, number in have.items():
        if isinstance(number, int):
            said[f"{key}_s"], said[f"{key}_ies"] = ("", "y") if number == 1 else ("s", "ies")
    said.update(earned=_credits(have["earned"]), payday=f"{_credits(have['payday'])} credits",
                year=str(year), next_year=str(int(year) + 1))
    return said, have


class _Blank(dict):
    def __missing__(self, key):
        return ""


def _fill(text, said):
    filled = text.format_map(_Blank(said))
    return filled[:1].upper() + filled[1:]


def look_back(speaker, said, have):
    """This companion's line about the year, or None (a guest has none)."""
    for needs, text in words.LOOK_BACK.get(speaker, ()):
        if all(have.get(name) for name in needs):
            return _fill(text, said)
    return None


def _own(table, speaker):
    return table.get(speaker) or table.get("guest") or ""


def lines(mode, on_watch, crew, facts, year, offered, now):
    """The scene: [(speaker, text, part)], part being opening, look_back, toast, not_yet, offer or closing.
    ``mode``: "turn" (midnight's), "missed" (the first time aboard after it) or "asked" (on the deck)."""
    said, have = fields(facts, year)
    out = [(on_watch, _fill(_own(words.OPENINGS[mode], on_watch), said), "opening")]
    for speaker in [identity for identity in ORDER if identity in crew]:
        line = look_back(speaker, said, have)
        if line:
            out.append((speaker, line, "look_back"))
    if mode == "asked" and now < turn_at(int(year) + 1):
        out.append((on_watch, _fill(_own(words.NOT_YET, on_watch), said), "not_yet"))
    else:
        for speaker in [identity for identity in crew if identity != on_watch] + [on_watch]:
            out.append((speaker, _fill(_own(words.TOAST, speaker), said), "toast"))
    for item in offered or ():
        if item.get("speaker") in crew and item["speaker"] in words.OFFER:
            text = words.OFFER[item["speaker"]].format(goal=item["goal"], Goal=item["goal"][:1].upper() + item["goal"][1:])
            out.append((item["speaker"], text, "offer"))
    if any(part == "offer" for _speaker, _text, part in out):
        out.append((on_watch, _fill(_own(words.CLOSING, on_watch), said), "closing"))
    return out


def kept_line(item):
    speaker = item.get("speaker")
    text = words.KEPT.get(speaker)
    if not text:
        return None
    phrase = str(item.get("goal") or "")
    return text.format(goal=phrase, Goal=phrase[:1].upper() + phrase[1:])
