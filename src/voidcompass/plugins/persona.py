"""A plugin companion's persona (5.8.7): its lines, its story, how it learns
your name, its keepsakes and postcards, built from its plugin's files into the
same shape as the crew's own (overlays/companion_personas), so it takes the
watch like them.

  persona/lines.json   {greetings, restrained_greetings, capabilities,
                        plain: {topic: [lines]}, voiced: {topic: [lines]},
                        commands: {outcome: [lines]}, interests: {topic: 0-2},
                        naming, keepsakes, postcards, headings, humour, test}
  persona/story.json   {title, unit, chapters: {numeral: "what this chapter is"},
                        entries: [{chapter, chapter_title, title, lines, need: [kind, amount], ask, objective}]}

Topics are the crew's own (all_topics() lists them, with the fields their
lines may use). A topic the plugin hasn't written is said in the crew's plain
callouts (``"fallback": "plain"``, the default) or not at all (``"none"``);
the crew's own story, handover and wish topics are never borrowed. Command
replies it hasn't written are always the plain ones.
"""
from __future__ import annotations

import json
import os
import re
import string
from types import SimpleNamespace

MAX_BYTES = 4 * 1024 * 1024
MAX_LINE = 600
PLAIN_SOURCE = "axiom"        # the crew's plain callouts come from here (they're plain in every voice)
NEVER_BORROWED = re.compile(r"^(aster_|idle_aster_|echo_|handover_from_|idle_crew_|companion_wish|idle_bond_)|"
                            r"^(idle_self|idle_recall|greet_bond)$")
NAMING_KINDS = ("notice", "ask", "first", "commander", "other", "renamed")
NAMING_DEFAULTS = {
    "notice": ("Your journal calls you {name}. I've been saying Commander. I'd like to get it right.",),
    "ask": ("Would you like me to call you {name}, keep Commander, or something else?",),
    "first": ("{called} it is. I'll use it from now on.",),
    "commander": ("Commander it is.",),
    "other": ("Then tell me: say call me, and the name. Or put it under YOUR NAME on my page.",),
    "renamed": ("Your journal says {name} now, not {old}. What I call you is still up to you.",),
}
FEELING_DEFAULT = {"trust": ("TRUST", ("new", "settled", "certain")), "mood": ("MOOD LATELY", ("quiet", "content", "bright"))}
NOTES_DEFAULT = ("Session closed at {place}. Noted.", "A note from overnight: {thing}.", "We stopped at {place}. I kept watch.")
LOG_DEFAULT = {
    "openings": ("Session log: {flown}, {start} to {end}.", "From {start} to {end}, {flown} of flying."),
    "moments": {"firsts": "{firsts} first discoveries.", "rare": "A rare find {when}: {rare}.",
                "far": "{distance} light years covered.", "died": "We lost the ship {when}. You came back.",
                "credits": "{credits} credits.", "star": "{star} held us longest.", "quiet": "A quiet {part}."},
    "closings": ("Log closed.", "Until next time, Commander."),
}
LOG_FIELDS = {"flown", "start", "end", "firsts", "rare", "distance", "credits", "star", "deaths", "part", "when", "When", "whens"}
POSTCARDS_DEFAULT = {"any": ("{place}.", "A view of {place}, kept.", "{place}, as we saw it.")}
# A borrowed plain line never names one of the crew (some sign their greetings and sign-offs).
CREW_NAMED = re.compile(r"\b(watcher|aster|axiom|meridian|lyra|nova|parallax|rivet)\b", re.I)


def _borrowable(topic, rows):
    return () if NEVER_BORROWED.match(topic) else tuple(line for line in rows if not CREW_NAMED.search(line))


def _feeling(value, default):
    """How its page names trust or mood: ["LABEL", ["low", "middle", "high"]], else the default."""
    if (isinstance(value, list) and len(value) == 2 and isinstance(value[0], str) and isinstance(value[1], list)
            and len(value[1]) == 3 and all(isinstance(word, str) for word in value[1])):
        return value[0][:20].upper(), tuple(word[:20] for word in value[1])
    return default


def _source():
    from voidcompass.overlays import companion_personas
    return companion_personas.get(PLAIN_SOURCE)


def all_topics():
    """{topic: {"fields": [...], "example": "a plain line", "borrowed": bool}} for every topic the crew speak to:
    what a plugin companion can write lines for."""
    from voidcompass.overlays import companion_personas
    fields, examples = {}, {}
    parser = string.Formatter()
    for identity in ("aster", "axiom", "meridian", "lyra", "nova"):
        lines = companion_personas.get(identity).lines
        for topic, rows in lines.EVENTS.items():
            for line in rows:
                fields.setdefault(topic, set()).update(name for _, name, _, _ in parser.parse(line) if name)
    plain = _source().lines.RESTRAINED_EVENTS
    for topic in fields:
        examples[topic] = (_borrowable(topic, plain.get(topic) or ()) or ("",))[0]
    return {topic: {"fields": sorted(fields[topic]), "example": examples[topic], "borrowed": bool(_borrowable(topic, plain.get(topic) or ()))}
            for topic in sorted(fields)}


_TOPIC_FIELDS = {}


def _topic_fields():
    """{topic: fields its lines may use}, worked out once."""
    if not _TOPIC_FIELDS:
        _TOPIC_FIELDS.update({topic: set(row["fields"]) for topic, row in all_topics().items()})
    return _TOPIC_FIELDS


def _fields_fit(bank, label, problems):
    """Lines for one of the crew's topics may use only that topic's fields."""
    known = _topic_fields()
    parser = string.Formatter()
    for topic, rows in bank.items():
        if topic not in known:
            continue
        for line in rows:
            try:
                names = {name for _, name, _, _ in parser.parse(line) if name}
            except ValueError:
                problems.append(f"{label}.{topic}: {line[:40]!r} has a stray brace")
                continue
            if not names <= known[topic]:
                problems.append(f"{label}.{topic}: {line[:40]!r} uses {', '.join(sorted(names - known[topic]))} "
                                f"(this topic has {', '.join(sorted(known[topic])) or 'no fields'})")


def _lines(value, label, problems):
    if value is None:
        return ()
    if not isinstance(value, list) or not all(isinstance(line, str) for line in value):
        problems.append(f"{label}: a list of lines")
        return ()
    return tuple(line[:MAX_LINE] for line in value if line.strip())


def _bank(value, label, problems):
    if value is None:
        return {}
    if not isinstance(value, dict):
        problems.append(f"{label}: {{topic: [lines]}}")
        return {}
    return {str(topic): rows for topic, raw in value.items() if (rows := _lines(raw, f"{label}.{topic}", problems))}


def _json(folder, relative, label, problems):
    path = os.path.join(folder, *str(relative).split("/"))
    try:
        if os.path.getsize(path) > MAX_BYTES:
            raise ValueError("too big")
        with open(path, encoding="utf-8-sig") as handle:
            data = json.load(handle)
        if not isinstance(data, dict):
            raise ValueError("it must be a JSON object")
        return data
    except (OSError, ValueError) as exc:
        problems.append(f"{label}: {relative} can't be read ({exc})")
        return {}


def _log_lines(value, label, problems):
    """Flight Recorder lines may use only the session's own fields."""
    rows = []
    for line in _lines(value, label, problems):
        try:
            names = {name for _, name, _, _ in string.Formatter().parse(line) if name}
        except ValueError:
            names = {"?"}
        if names <= LOG_FIELDS:
            rows.append(line)
        else:
            problems.append(f"{label}: {line[:40]!r} uses a field the log doesn't have ({', '.join(sorted(names - LOG_FIELDS))})")
    return tuple(rows)


def _log(value, problems):
    """Its Flight Recorder paragraph: {openings, moments: {died, rare, firsts, far, credits, star, quiet}, closings}."""
    if not isinstance(value, dict):
        return LOG_DEFAULT
    moments = value.get("moments") if isinstance(value.get("moments"), dict) else {}
    chosen = {}
    for moment, default in LOG_DEFAULT["moments"].items():
        rows = _log_lines([moments[moment]] if isinstance(moments.get(moment), str) else moments.get(moment), f"keepsakes.log.moments.{moment}", problems)
        chosen[moment] = rows[0] if rows else default
    return {"openings": _log_lines(value.get("openings"), "keepsakes.log.openings", problems) or LOG_DEFAULT["openings"],
            "moments": chosen,
            "closings": _log_lines(value.get("closings"), "keepsakes.log.closings", problems) or LOG_DEFAULT["closings"]}


def check(folder, companion):
    """Problems with a watch-taking companion's files (empty: it can come aboard)."""
    problems = []
    data = _json(folder, companion["lines"], "companion.lines", problems)
    for key in ("plain", "voiced"):
        _fields_fit(_bank(data.get(key), key, problems), key, problems)
    _bank(data.get("commands"), "commands", problems)
    for key in ("greetings", "restrained_greetings", "capabilities"):
        _lines(data.get(key), key, problems)
    if isinstance(data.get("keepsakes"), dict):
        _log(data["keepsakes"].get("log"), problems)
    if companion.get("story"):
        _story_entries(_json(folder, companion["story"], "companion.story", problems), problems)
    if companion.get("crew"):
        from voidcompass.plugins import crew_file
        crew_file.read(_json(folder, companion["crew"], "companion.crew", problems), problems)
    return problems


def _story_entries(data, problems):
    from voidcompass.overlays.progress_story import UNITS
    entries = []
    for index, row in enumerate(data.get("entries") or ()):
        label = f"story.entries[{index}]"
        if not isinstance(row, dict):
            problems.append(f"{label}: an object")
            continue
        lines = _lines(row.get("lines"), f"{label}.lines", problems)
        need = row.get("need") or ["play", 30]
        needs = need.get("any") if isinstance(need, dict) else [need]
        clean_needs = []
        for item in needs or ():
            if not (isinstance(item, (list, tuple)) and len(item) == 2 and item[0] in UNITS and isinstance(item[1], (int, float))):
                problems.append(f"{label}.need: [kind, amount], kind one of {', '.join(UNITS)}")
                continue
            clean_needs.append((str(item[0]), float(item[1])))
        if not lines or not clean_needs:
            if not lines:
                problems.append(f"{label}: it needs lines")
            continue
        entry = {"chapter": str(row.get("chapter") or "I")[:8], "chapter_title": str(row.get("chapter_title") or "")[:60],
                 "title": str(row.get("title") or f"Entry {index + 1}")[:60], "lines": lines,
                 "need": clean_needs[0] if len(clean_needs) == 1 else {"any": tuple(clean_needs)}}
        ask = row.get("ask")
        if isinstance(ask, dict):
            entry["ask"] = {key: _lines(ask.get(key), f"{label}.ask.{key}", problems) for key in ("reply", "yes", "no", "silent")
                            if ask.get(key)}
        if row.get("objective"):
            entry["objective"] = str(row["objective"])[:200]
        if row.get("recall"):
            entry["recall"] = _lines(row.get("recall"), f"{label}.recall", problems)
        entries.append(entry)
    return entries


def build(identity, manifest):
    """The persona for a plugin companion that takes the watch (check() found no problems)."""
    from voidcompass.overlays import companion_name, companion_postcards, persona_lines
    from voidcompass.overlays.progress_story import ProgressStory

    companion = manifest.companion
    name = companion["name"]
    slug = re.sub(r"[^a-z0-9]+", "_", identity.lower()).strip("_")
    problems = []
    data = _json(manifest.folder, companion["lines"], "companion.lines", problems)
    source = _source().lines
    plain, voiced = _bank(data.get("plain"), "plain", problems), _bank(data.get("voiced"), "voiced", problems)
    if companion.get("fallback", "plain") == "plain":
        for topic, rows in source.RESTRAINED_EVENTS.items():
            borrowed = _borrowable(topic, rows) if topic not in plain and topic not in voiced else ()
            if borrowed:
                plain[topic] = borrowed
    commands = {key: rows for key, raw in source.COMMANDS.items() if (rows := tuple(line for line in raw if not CREW_NAMED.search(line)))}
    commands.setdefault("unavailable", ("That isn't something I can do from here.",))
    commands.update(_bank(data.get("commands"), "commands", problems))

    story_data = _json(manifest.folder, companion["story"], "companion.story", problems) if companion.get("story") else {}
    entries = _story_entries(story_data, problems)
    title = str(story_data.get("title") or f"{name}'s story")[:60]
    story = ProgressStory(identity=identity, title=title, prefix=f"{slug}_entry", unit=str(story_data.get("unit") or "Entry")[:20],
                          entries=entries, key=f"{slug}_story", settle_s=3 * 60, gap_s=float(story_data.get("gap_minutes") or 30) * 60,
                          lull_s=60, quiet_start=bool(story_data.get("quiet_start", False)), personality={str(key): str(value)[:300] for key, value in (story_data.get("chapters") or {}).items()},
                          musings=_lines(story_data.get("musings"), "story.musings", problems),
                          after=_lines(story_data.get("after"), "story.after", problems),
                          empty_note=str(story_data.get("empty_note") or f"{name}'s story begins after a little time together.")[:300],
                          paused_note=str(story_data.get("paused_note") or f"That's {name}'s story so far.")[:300],
                          complete_note=str(story_data.get("complete_note") or f"{name}'s story is complete.")[:300])
    from voidcompass.plugins import crew_file
    crew = crew_file.read(_json(manifest.folder, companion["crew"], "companion.crew", problems) if companion.get("crew") else {},
                          problems)
    for mate, rows in crew["remarks"].items():
        # Its passing remarks about a crewmate, once it has told how they met.
        voiced[f"idle_crew_{mate}"] = rows
    bank = persona_lines.Bank(
        greetings=_lines(data.get("greetings"), "greetings", problems) or (f"Hello, Commander. {name} here.", "Ready when you are, Commander."),
        restrained_greetings=_lines(data.get("restrained_greetings"), "restrained_greetings", problems) or ("Hello, Commander.",),
        capabilities=_lines(data.get("capabilities"), "capabilities", problems) or source.CAPABILITIES,
        plain=plain, voiced=voiced, commands=commands, story=story)
    interests = {str(topic): max(0, min(2, int(weight))) for topic, weight in (data.get("interests") or {}).items()
                 if isinstance(weight, (int, float))}
    lines = SimpleNamespace(EVENTS=bank.EVENTS, RESTRAINED_EVENTS=bank.RESTRAINED_EVENTS, GREETINGS=bank.GREETINGS,
                            RESTRAINED_GREETINGS=bank.RESTRAINED_GREETINGS, CAPABILITIES=bank.CAPABILITIES, COMMANDS=bank.COMMANDS,
                            INTERESTS=interests, BANK=bank, event_lines=bank.event_lines, answer=bank.answer,
                            command_reply=bank.command_reply)

    naming_data = data.get("naming") if isinstance(data.get("naming"), dict) else {}
    naming_lines = {kind: _lines(naming_data.get(kind), f"naming.{kind}", problems) or NAMING_DEFAULTS[kind] for kind in NAMING_KINDS}
    naming = companion_name.NameArc(title=str(naming_data.get("title") or "YOUR NAME")[:40], arc_key=f"{slug}_arc",
                                    lines=naming_lines, prefix=slug)

    keep = data.get("keepsakes") if isinstance(data.get("keepsakes"), dict) else {}
    keepsakes = SimpleNamespace(
        FEELING={key: _feeling((keep.get("feeling") or {}).get(key) if isinstance(keep.get("feeling"), dict) else None, default)
                 for key, default in FEELING_DEFAULT.items()},
        NOTES_TITLE=str(keep.get("notes_title") or "OVERNIGHT NOTES")[:40],
        NOTES=_lines(keep.get("notes"), "keepsakes.notes", problems) or NOTES_DEFAULT,
        WISH=None, LOG=_log(keep.get("log"), problems), PLAIN={}, VOICED={})

    cards = data.get("postcards") if isinstance(data.get("postcards"), dict) else {}
    card_plain = _bank(cards.get("plain"), "postcards.plain", problems) or POSTCARDS_DEFAULT
    card_dry = _bank(cards.get("dry"), "postcards.dry", problems) or {}

    def postcard_note(card, *, restrained=False, from_sol=None, state="", rng=None, recent=()):
        return companion_postcards.postcard_note(card_plain, card_dry, card, restrained=restrained, from_sol=from_sol,
                                                 state=state, rng=rng, recent=recent)

    postcards = SimpleNamespace(SIGNATURE=name, PLAIN=card_plain, DRY=card_dry, postcard_note=postcard_note)
    headings = data.get("headings") if isinstance(data.get("headings"), dict) else {}
    upper = name.upper()
    humour = data.get("humour") if isinstance(data.get("humour"), list) and len(data.get("humour")) == 2 else None
    return SimpleNamespace(
        identity=identity, lines=lines, lore=SimpleNamespace(STORY=story), story=story, naming=naming, postcards=postcards,
        keepsakes=keepsakes, humour_key=f"{identity}_humour",
        humour_label=str(humour[0])[:40] if humour else f"{name}'s commentary",
        humour_choices=tuple((str(key), str(label)) for key, label in humour[1])[:2] if humour else (("dry", "In character"), ("off", "Plain")),
        watch_heading=str(headings.get("watch") or f"{upper} · ON WATCH")[:40],
        advisory_heading=str(headings.get("advisory") or f"{upper} · ADVISORY")[:40],
        reply_heading=str(headings.get("reply") or f"{upper}'S REPLY")[:40],
        asks_heading=str(headings.get("asks") or f"{upper} ASKS")[:40],
        lore_pace=1.0, signature=name, test_line=str(data.get("test") or f"{name} here. This is my voice.")[:300],
        interests=interests, crew=crew, talk=companion.get("talk", "crew"), plugin=manifest.id, problems=problems)
