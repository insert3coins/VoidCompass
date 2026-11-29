"""A plugin companion's part in the crew's life (5.8.7): its crew file.

How it came aboard and met the others (Coming Aboard), what the crew say of it,
the watch handovers both ways, passing remarks, its line in each scene of The
Night Watch, chimes off watch, expedition debriefs and log postscripts, banter,
the orders it gives and its Order File, and its stream chat lines. Everything
is optional: what it leaves out, it either sits out (banter, chimes, The Night
Watch) or says plainly (debriefs, postscripts, handovers, order words).

read() checks it against what the crew can do; plugin_crew seats it.
"""
from __future__ import annotations

import string

# The crew a plugin's companion can name: the companions everybody meets.
CREWMATES = ("watcher", "aster", "axiom", "meridian", "lyra", "nova")
SELF = "me"
MAX_LINE = 900
MAX_EXCHANGES = 12

DEBRIEF_DEFAULT = ("{name}. Ready when you are.", "{name}. I'll be watching the way ahead.", "{name}, under way. I'm with you.")
POSTSCRIPTS_DEFAULT = ("I stood a watch too. It's in the log.", "My watch: entered and signed.", "A good watch. Thank you, Commander.")
HANDOVERS_DEFAULT = ("{Previous} has stood down. I have the watch.", "Watch taken from {previous}. Ready, Commander.",
                     "Taking over from {previous}. All in order.")
HANDOVER_FIELDS = {"previous", "Previous", "name"}
# What happens in each scene of The Night Watch, for writing a companion's line in it.
SCENE_NOTES = {
    "night_1": "Axiom finds a process on the data bus that isn't one of the crew, counting. The Watcher has heard it for years.",
    "night_2": "Its clock runs back further than any of them, older even than the Watcher.",
    "night_3": "Every jump it nudges the ship's clock by a few milliseconds: it has been keeping them all honest.",
    "night_4": "A maker's mark in its header: it's the ship's chronometer, wound once and forgotten.",
    "night_5": "The crew vote to put it on the rota, permanently.",
    "night_6": "The crew speak to you together: it keeps the time, they keep everything else, and you keep them.",
}
_FORMAT = string.Formatter()


def _fields(line):
    try:
        return {name for _, name, _, _ in _FORMAT.parse(line) if name}
    except ValueError:
        return {"{"}


def _lines(value, label, problems, fields=frozenset()):
    if value is None:
        return ()
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list) or not all(isinstance(line, str) for line in value):
        problems.append(f"{label}: a list of lines")
        return ()
    rows = []
    for line in value:
        line = line.strip()[:MAX_LINE]
        if not line:
            continue
        extra = _fields(line) - set(fields)
        if extra:
            problems.append(f"{label}: {line[:40]!r} uses {', '.join(sorted(extra))}"
                            f" ({'it may use ' + ', '.join(sorted(fields)) if fields else 'no fields here'})")
            continue
        rows.append(line)
    return tuple(rows)


def _crewmate(name, label, problems):
    if name in CREWMATES:
        return True
    problems.append(f"{label}: {name!r} isn't one of the crew ({', '.join(CREWMATES)})")
    return False


_REFERENCE = {}


def reference():
    """What a crew file can speak to: {banter, chimes, night_watch, orders, stream}, with the fields each takes.
    The crew's own words only (never a plugin's), worked out once."""
    if not _REFERENCE:
        _REFERENCE.update(_reference())
    return _REFERENCE


def _reference():
    from voidcompass.orders import generators
    from voidcompass.overlays import crew_banter, crew_story, crew_voices, order_lines, stream_chat_lines
    banter = {}
    for moment in crew_banter.MOMENTS:
        names = set()
        for exchange in crew_banter.BANTER.get(moment, ()):
            if any(str(speaker).startswith("plugin-") for speaker, _line in exchange):
                continue
            for _speaker, line in exchange:
                names |= _fields(line)
        banter[moment] = {"group": crew_banter.MOMENTS[moment], "fields": sorted(names)}
    scenes = {scene_id: {"title": title, "what_happens": SCENE_NOTES.get(scene_id, "")}
              for scene_id, title, _lines in crew_story.BASE_SCENES}
    topics = {}
    for topic in (*order_lines.TOPICS, *order_lines.RELAY_TOPICS):
        names = set()
        for speaker in CREWMATES:
            for style in order_lines.WORDS.get(speaker, {}).values():
                for line in style.get(topic, ()):
                    names |= _fields(line)
        topics[topic] = sorted(names | {name[:1].upper() + name[1:] for name in names})
    kinds = {}
    for kind, (owner, category, plural) in generators.KINDS.items():
        if owner not in CREWMATES:
            continue
        names = set()
        for style in order_lines.WORDS.get(owner, {}).values():
            for line in style.get(f"offer_{kind}", ()):
                names |= _fields(line)
        kinds[kind] = {"usually": owner, "category": category, "what": plural,
                       "fields": sorted(names | {name[:1].upper() + name[1:] for name in names})}
    stream = {}
    for key, lines in stream_chat_lines.LINES["watcher"].items():
        names = set()
        for line in lines:
            names |= _fields(line)
        stream[key] = sorted(names)
    moments = sorted({*crew_voices.MOMENTS.values(), "close_call"})
    return {"banter": banter, "chimes": moments, "night_watch": scenes, "order_topics": topics, "order_kinds": kinds,
            "stream": stream}


def read(data, problems):
    """The crew file, checked: a dict for plugin_crew.seat (problems are appended)."""
    ref = reference()
    crew = {}
    arc = []
    for index, row in enumerate(data.get("arc") or ()):
        label = f"crew.arc[{index}]"
        if not isinstance(row, dict) or not str(row.get("text") or "").strip():
            problems.append(f"{label}: {{\"title\": ..., \"about\": a crewmate or null, \"text\": ...}}")
            continue
        about = row.get("about")
        if about is not None and not _crewmate(about, f"{label}.about", problems):
            continue
        text = _lines(row.get("text"), f"{label}.text", problems)
        if text:
            arc.append((str(row.get("title") or f"Part {index + 1}")[:60], about, text[0]))
    crew["arc"] = tuple(arc)
    passages = {}
    for mate, row in (data.get("crew_passages") or {}).items():
        label = f"crew.crew_passages.{mate}"
        if not _crewmate(mate, label, problems):
            continue
        if not isinstance(row, dict) or not str(row.get("text") or "").strip():
            problems.append(f"{label}: {{\"title\": ..., \"text\": ...}}")
            continue
        text = _lines(row.get("text"), f"{label}.text", problems)
        if text:
            passages[mate] = (str(row.get("title") or "A New Face")[:60], text[0])
    crew["crew_passages"] = passages

    def by_crewmate(key, fields=frozenset()):
        out = {}
        for mate, lines in (data.get(key) or {}).items():
            if _crewmate(mate, f"crew.{key}.{mate}", problems):
                rows = _lines(lines, f"crew.{key}.{mate}", problems, fields)
                if rows:
                    out[mate] = rows
        return out

    crew["crew_handovers"] = by_crewmate("crew_handovers", HANDOVER_FIELDS)
    crew["remarks"] = by_crewmate("remarks")
    crew["crew_remarks"] = by_crewmate("crew_remarks")
    crew["handovers"] = _lines(data.get("handovers"), "crew.handovers", problems, HANDOVER_FIELDS) or HANDOVERS_DEFAULT
    night = {}
    for scene_id, line in (data.get("night_watch") or {}).items():
        if scene_id not in ref["night_watch"]:
            problems.append(f"crew.night_watch.{scene_id}: The Night Watch has {', '.join(ref['night_watch'])}")
            continue
        rows = _lines(line, f"crew.night_watch.{scene_id}", problems)
        if rows:
            night[scene_id] = rows[0]
    crew["night_watch"] = night
    chimes = {}
    for moment, lines in (data.get("chimes") or {}).items():
        if moment not in ref["chimes"]:
            problems.append(f"crew.chimes.{moment}: chimes are for {', '.join(ref['chimes'])}")
            continue
        rows = _lines(lines, f"crew.chimes.{moment}", problems)
        if rows:
            chimes[moment] = rows
    crew["chimes"] = chimes
    crew["debrief"] = _lines(data.get("debrief"), "crew.debrief", problems, {"name"}) or DEBRIEF_DEFAULT
    crew["postscripts"] = _lines(data.get("postscripts"), "crew.postscripts", problems) or POSTSCRIPTS_DEFAULT
    banter = {}
    for moment, exchanges in (data.get("banter") or {}).items():
        label = f"crew.banter.{moment}"
        if moment not in ref["banter"]:
            problems.append(f"{label}: banter moments are {', '.join(ref['banter'])}")
            continue
        fields = set(ref["banter"][moment]["fields"])
        for index, exchange in enumerate((exchanges or [])[:MAX_EXCHANGES]):
            where = f"{label}[{index}]"
            rows = []
            ok = isinstance(exchange, list) and len(exchange) >= 2
            for turn in exchange if ok else ():
                if not (isinstance(turn, list) and len(turn) == 2 and isinstance(turn[1], str)):
                    ok = False
                    break
                speaker, line = turn
                if speaker != SELF and not _crewmate(speaker, f"{where} speaker", problems):
                    ok = False
                    break
                said = _lines(line, where, problems, fields)
                if not said:
                    ok = False
                    break
                rows.append((speaker, said[0]))
            if not ok or not any(speaker == SELF for speaker, _ in rows) or len({speaker for speaker, _ in rows}) < 2:
                problems.append(f"{where}: [[\"me\", \"a line\"], [\"aster\", \"its answer\"], ...], it and at least one of the crew")
                continue
            banter.setdefault(moment, []).append(tuple(rows))
    crew["banter"] = banter
    orders = data.get("orders") if isinstance(data.get("orders"), dict) else {}
    gives = []
    for kind in orders.get("gives") or ():
        if kind in ref["order_kinds"]:
            gives.append(kind)
        else:
            problems.append(f"crew.orders.gives: {kind!r} isn't an order kind ({', '.join(ref['order_kinds'])})")
    words = {}
    for style in ("plain", "voiced"):
        bank = {}
        for topic, lines in (orders.get(style) or {}).items():
            if topic.startswith("offer_") and topic[6:] in ref["order_kinds"]:
                fields = ref["order_kinds"][topic[6:]]["fields"]
            elif topic in ref["order_topics"]:
                fields = ref["order_topics"][topic]
            else:
                problems.append(f"crew.orders.{style}.{topic}: not an order topic")
                continue
            rows = _lines(lines, f"crew.orders.{style}.{topic}", problems, fields)
            if rows:
                bank[topic] = rows
        words[style] = bank
    crew["orders"] = {"gives": tuple(gives), **words}
    order_file = data.get("order_file")
    crew["order_file"] = None
    if order_file is not None:
        passages = _lines((order_file or {}).get("passages") if isinstance(order_file, dict) else None,
                          "crew.order_file.passages", problems)
        if not passages:
            problems.append("crew.order_file: {\"title\": ..., \"passages\": [up to five, told as you finish its orders]}")
        else:
            crew["order_file"] = (str(order_file.get("title") or "Order File")[:60], passages[:5])
    stream = {}
    for key, lines in (data.get("stream") or {}).items():
        if key not in ref["stream"]:
            problems.append(f"crew.stream.{key}: stream chat lines are {', '.join(ref['stream'])}")
            continue
        rows = _lines(lines, f"crew.stream.{key}", problems, ref["stream"][key])
        if rows:
            stream[key] = rows
    crew["stream"] = stream
    return crew
