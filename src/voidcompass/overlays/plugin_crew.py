"""A plugin's companion in the crew's shared life (5.8.7), while its plugin is on.

seat() puts it in every table the crew share, from its crew file
(plugins/crew_file): Coming Aboard (its arc, and what each crewmate says of
it), handovers and passing remarks both ways, its line in each scene of The
Night Watch, chimes, debriefs and log postscripts, banter, the orders it gives
with their words and its Order File, and its stream chat lines. unseat() takes
it out again. Each time, every table is rebuilt from the crew's own (taken the
first time) plus whoever is seated, so turning a plugin off leaves nothing
behind, and the crew's own story never waits on it.
"""
from __future__ import annotations

import threading

from voidcompass.plugins.crew_file import SELF

_LOCK = threading.Lock()
SEATED = {}      # identity -> {"name": ..., "crew": crew_file.read()}
_BASE = {}
_INJECTED = []   # (bank, topic) the crew's own line banks were given


def _modules():
    from voidcompass.orders import generators, ledger
    from voidcompass.overlays import (crew_banter, crew_debrief, crew_lore, crew_story, crew_voices, order_files,
                                      order_lines, stream_chat_lines)
    return generators, ledger, crew_banter, crew_debrief, crew_lore, crew_story, crew_voices, order_files, order_lines, \
        stream_chat_lines


def _take_base():
    if _BASE:
        return
    generators, ledger, banter, debrief, lore, story, voices, files, orders, stream = _modules()
    _BASE.update(
        lore_crew=lore.CREW, lore_names=dict(lore.NAMES), passages=dict(lore.PASSAGES),
        handovers={key: dict(value) for key, value in lore.HANDOVERS.items()}, generic=dict(lore.GENERIC_HANDOVERS),
        remarks={key: dict(value) for key, value in lore.REMARKS.items()},
        scenes=story.SCENES, chimes=dict(voices.CHIMES), order=debrief.ORDER, debrief=dict(debrief.DEBRIEF),
        postscripts=dict(debrief.POSTSCRIPTS), banter_speakers=banter.SPEAKERS, banter_names=dict(banter.NAMES),
        banter={key: list(value) for key, value in banter.BANTER.items()}, words=dict(orders.WORDS),
        order_speakers=orders.SPEAKERS, order_names=dict(orders.NAMES), offers=dict(orders.OFFERS),
        ledger_speakers=ledger.SPEAKERS, claims=dict(generators.CLAIMS), files=dict(files.FILES), stream=dict(stream.LINES))


def _reset(table, base):
    table.clear()
    table.update(base)


def _plain_order_words(gives=()):
    """The crew's plain order words with nobody named, for what a companion didn't write: everything said about an
    order (from Axiom), and the offers of the kinds it gives (from the officer who usually gives them)."""
    from voidcompass.orders import generators
    from voidcompass.plugins.persona import CREW_NAMED, PLAIN_SOURCE

    def unnamed(lines):
        return tuple(line for line in lines if not CREW_NAMED.search(line))

    source = _BASE["words"].get(PLAIN_SOURCE, {}).get("plain", {})
    words = {topic: rows for topic, raw in source.items() if not topic.startswith("offer_") and (rows := unnamed(raw))}
    for kind in gives:
        usual = generators.KINDS[kind][0]
        rows = unnamed(_BASE["words"].get(usual, {}).get("plain", {}).get(f"offer_{kind}", ()))
        if rows:
            words[f"offer_{kind}"] = rows
    return words


def _crew_banks():
    """The line banks of the crew's own minds: {identity: (events, restrained)} and the Watcher's topics."""
    from voidcompass.overlays import companion_personas, watcher_mind
    banks = {}
    for identity in ("aster", "axiom", "meridian", "lyra", "nova"):
        persona = companion_personas.get(identity)
        if persona is not None:
            banks[identity] = (persona.lines.EVENTS, persona.lines.RESTRAINED_EVENTS)
    return banks, watcher_mind.TOPICS


def _rebuild():
    _take_base()
    generators, ledger, banter, debrief, lore, story, voices, files, orders, stream = _modules()
    # Back to the crew's own.
    lore.CREW = _BASE["lore_crew"]
    _reset(lore.NAMES, _BASE["lore_names"])
    _reset(lore.PASSAGES, _BASE["passages"])
    _reset(lore.HANDOVERS, {key: dict(value) for key, value in _BASE["handovers"].items()})
    _reset(lore.GENERIC_HANDOVERS, _BASE["generic"])
    _reset(lore.REMARKS, {key: dict(value) for key, value in _BASE["remarks"].items()})
    story.SCENES = _BASE["scenes"]
    _reset(voices.CHIMES, _BASE["chimes"])
    debrief.ORDER = _BASE["order"]
    _reset(debrief.DEBRIEF, _BASE["debrief"])
    _reset(debrief.POSTSCRIPTS, _BASE["postscripts"])
    banter.SPEAKERS = _BASE["banter_speakers"]
    _reset(banter.NAMES, _BASE["banter_names"])
    _reset(banter.BANTER, {key: list(value) for key, value in _BASE["banter"].items()})
    _reset(orders.WORDS, _BASE["words"])
    orders.SPEAKERS = _BASE["order_speakers"]
    _reset(orders.NAMES, _BASE["order_names"])
    _reset(orders.OFFERS, _BASE["offers"])
    ledger.SPEAKERS = _BASE["ledger_speakers"]
    _reset(generators.CLAIMS, _BASE["claims"])
    _reset(files.FILES, _BASE["files"])
    _reset(stream.LINES, _BASE["stream"])
    banks, watcher_topics = _crew_banks()
    for bank, topic in _INJECTED:
        bank.pop(topic, None)
    _INJECTED.clear()

    scene_lines = {}
    for identity, row in SEATED.items():
        name, crew = row["name"], row["crew"]
        # Coming Aboard: its arc, and what the crew say of it (told last).
        lore.CREW = lore.CREW + (identity,)
        lore.NAMES[identity] = name
        lore.PASSAGES[identity] = tuple((f"crew_{identity}_{index + 1:02}", title, about, text)
                                        for index, (title, about, text) in enumerate(crew["arc"]))
        for mate, (title, text) in crew["crew_passages"].items():
            lore.PASSAGES[mate] = lore.PASSAGES.get(mate, ()) + ((f"crew_{mate}_{identity}", title, identity, text),)
        # Handovers both ways: its own general ones, and the crew's when they take the watch from it.
        lore.GENERIC_HANDOVERS[identity] = crew["handovers"]
        for mate, lines in crew["crew_handovers"].items():
            lore.HANDOVERS.setdefault(mate, {})[identity] = lines
        lore.HANDOVERS[identity] = {}
        lore.REMARKS[identity] = dict(crew["remarks"])
        # The crew's passing remarks about it, in their own line banks, once their passage about it is told.
        for mate, lines in crew["crew_remarks"].items():
            lore.REMARKS.setdefault(mate, {})[identity] = lines
            topic = f"idle_crew_{identity}"
            if mate == "watcher":
                watcher_topics[topic] = (1, list(lines))
                _INJECTED.append((watcher_topics, topic))
            elif mate in banks:
                for bank in banks[mate]:
                    bank[topic] = tuple(lines)
                    _INJECTED.append((bank, topic))
        for scene_id, line in crew["night_watch"].items():
            scene_lines.setdefault(scene_id, []).append((identity, line))
        if crew["chimes"]:
            voices.CHIMES[identity] = dict(crew["chimes"])
        # Debriefs: before the Watcher, who always speaks last.
        order = list(debrief.ORDER)
        order.insert(order.index("watcher") if "watcher" in order else len(order), identity)
        debrief.ORDER = tuple(order)
        debrief.DEBRIEF[identity] = crew["debrief"]
        debrief.POSTSCRIPTS[identity] = crew["postscripts"]
        # Banter: "me" is itself.
        banter.SPEAKERS = banter.SPEAKERS + (identity,)
        banter.NAMES[identity] = name.upper()
        for moment, exchanges in crew["banter"].items():
            banter.BANTER.setdefault(moment, []).extend(
                tuple((identity if speaker == SELF else speaker, line) for speaker, line in exchange) for exchange in exchanges)
        # Orders: its words (the crew's plain ones where it wrote none), the kinds it gives, its Order File.
        own = crew["orders"]
        orders.WORDS[identity] = {"plain": {**_plain_order_words(own["gives"]), **own.get("plain", {})},
                                  "voiced": dict(own.get("voiced", {}))}
        orders.SPEAKERS = orders.SPEAKERS + (identity,)
        orders.NAMES[identity] = name
        orders.OFFERS[identity] = tuple(own["gives"])
        for kind in own["gives"]:
            generators.CLAIMS[kind] = identity
        ledger.SPEAKERS = ledger.SPEAKERS + (identity,)
        if crew["order_file"]:
            title, passages = crew["order_file"]
            files.FILES[identity] = (title, tuple((f"{identity}_file_{index + 1}", numeral, text) for index, (numeral, text)
                                                  in enumerate(zip(("I", "II", "III", "IV", "V"), passages))))
        if crew["stream"]:
            stream.LINES[identity] = dict(crew["stream"])
    if scene_lines:
        story.SCENES = tuple((scene_id, title, tuple(lines) + tuple(scene_lines.get(scene_id, ())))
                             for scene_id, title, lines in story.SCENES)


def seat(identity, name, crew):
    """Its plugin is on: it joins the crew's shared life."""
    with _LOCK:
        SEATED[identity] = {"name": str(name), "crew": crew}
        _rebuild()


def unseat(identity):
    """Its plugin is off: it leaves, and the crew's tables are their own again."""
    with _LOCK:
        if SEATED.pop(identity, None) is not None:
            _rebuild()


def seated():
    with _LOCK:
        return tuple(SEATED)
