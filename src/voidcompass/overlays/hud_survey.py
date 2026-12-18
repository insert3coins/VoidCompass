"""The survey as the Survey overlay has it, or the Navigation HUD without that (6.0.1): every world of the system as itself, the
life on it with what your Codex still lacks, the one to go to next, and what the system has given you. Facts only:
exploration/survey_model.py has the sums, web/navigation_hud/survey-says.js the words."""
from __future__ import annotations

import re

from voidcompass.exploration import bio_values, survey_model
from voidcompass.exploration.survey_model import living, map_value, survey_order, worth_mapping, worth_the_trip
from voidcompass.plugins import places

# What a world looks like, by Elite's name for it (or Spansh's): the keys web/assets/holo/world-looks.js draws.
LOOKS = tuple((re.compile(words, re.I), look) for words, look in (
    (r"^metal[ -]rich", "metal"), (r"^high metal", "hmc"), (r"^rocky ice", "rockice"), (r"^rocky", "rock"), (r"^icy", "ice"),
    (r"^earth", "earth"), (r"^water giant", "watergiant"), (r"^water world", "water"), (r"^ammonia world", "ammonia"),
    (r"water[ -]based life", "gaswater"), (r"ammonia[ -]based life", "gasammonia"), (r"helium", "helium"), (r"class v\b", "gas5"),
    (r"class iv\b", "gas4"), (r"class iii\b", "gas3"), (r"class ii\b", "gas2"), (r"giant", "gas1")))
PRIZES = frozenset({"earth", "water", "ammonia"})       # they pay, whoever has been there before you
GIANTS = frozenset({"watergiant", "gas1", "gas2", "gas3", "gas4", "gas5", "gaswater", "gasammonia", "helium"})
# Rock that flows glows, the more there is of it; ice and vapour don't.
MAGMA = re.compile(r"(metallic|rocky|silicate) magma", re.I)
MOLTEN_K = 1200
MAPPED_SHOWN_S = 15.0   # how long "Mapped" stays up
LOGGED_SHOWN_S = 8.0    # and a third sample
TARGET_NEW_S = 60.0     # a world you've just targeted, as itself (Elite never says when a target's let go)
RARE = ("guardian", "thargoid")


def _number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _whole(value):
    return int(_number(value) or 0)


def body_look(planet_class):
    return next((look for words, look in LOOKS if words.search(str(planet_class or "").strip())), "")


def body_air(item):
    """"thin carbon dioxide", from the scan's words or its type (CarbonDioxide); "" for none."""
    words = re.sub(r"\s*atmosphere$", "", str(item.get("atmosphere") or ""), flags=re.I).strip() or \
        re.sub(r"(?<=[a-z])(?=[A-Z])", " ", str(item.get("atmosphere_type") or "")).strip()
    words = words.lower().replace("sulfur", "sulphur")      # the journal has it both ways
    return "" if words in ("none", "no") else words


def body_lava(item):
    """How much of a world glows, 0 to 1."""
    volcanism = str(item.get("volcanism") or "")
    flows = (1.0 if volcanism.casefold().startswith("major") else .35 if volcanism.casefold().startswith("minor") else .65) if MAGMA.search(volcanism) else 0.0
    return max(flows, .8) if (_number(item.get("surface_temp")) or 0) >= MOLTEN_K and body_look(item.get("planet_class")) not in GIANTS else flows


def body_rings(item):
    """Its rings by class: icy, rocky, metalrich, metallic."""
    kinds = []
    for ring in item.get("rings") or ():
        if isinstance(ring, dict) and "belt" not in str(ring.get("Name") or ring.get("name") or "").casefold():
            kind = re.sub(r"[^a-z]", "", str(ring.get("RingClass") or ring.get("type") or "").casefold().replace("eringclass", ""))
            kinds.append("metallic" if kind == "metalic" else kind or "icy")
    return kinds


def body_size(look, item):
    """1 to 4: how big it's drawn in the row of worlds."""
    radius = (_number(item.get("radius")) or 0.0) / 1000.0
    return 4 if look in GIANTS else 3 if radius > 6000 else 2 if radius > 2500 else 1


def body_rare(row):
    """What's rare about a world, in words: "Green gas giant"; "" for most."""
    return "Green gas giant" if row.get("green") else str((row.get("notable") or {}).get("rare_label") or "").replace("-", " ").capitalize()


def told_notes(system, designation):
    """Plugins' notes on a world you haven't scanned (yours come with its scan)."""
    names = dict.fromkeys((f"{system} {designation}".strip(), designation))
    return [f"✎ {note['label']}" for name in names for note in places.for_body(name, system)]


def body_title(body):
    """A world as a list names it, with whether it could be terraformed: "7 · Water world · TF"."""
    return body["body"] + (" · TF" if body["tf"] else "")


def named(designation):
    """"body 5" for one that only has a number, else the name it goes by."""
    return f"body {designation}" if re.fullmatch(r"([A-Z]{1,4} )?\d+( [a-z])*", designation or "") else designation


# -- the life on one world ------------------------------------------------------------------------------------------------
def world_life(item, lookup=None, variants=None, flags=True):
    """(life, also, left) of a scanned world: each kind of life it has or could have, the dearest first and what's finished
    last; the names of those that are possible but not likely; and the least and the most that what you haven't finished
    could pay.

    Each: name, genus, colour (when there's only one it could be), sure (False: likely; True: the probes named its genus;
    "species": you've scanned one), done, progress, value and low (the most and least it could pay, a first footfall's five
    times over counted), colony_m, flag (what your Codex lacks: "new", "region", "logged" for nothing, "" unknown or with
    ``flags`` off) and could: every species it could be, with the same for it and for each colour."""
    rows = survey_model.body_detail_rows(item)
    other = [row for row in rows if row.get("also")]
    also = next((list(row["also"]) for row in other), [])
    rows = [row for row in rows if not row.get("also")]
    survey_model.annotate_codex({"mode": "body", "body": {"body_id": item.get("body_id"), "bio_count": 0}, "rows": rows},
                                lookup if callable(lookup) else (lambda *_asked: ""), variants)
    bonus = bio_values.FIRST_LOGGED_MULTIPLIER if item.get("first_footfall") else 1
    shown = (lambda flag: flag or "") if flags and callable(lookup) else (lambda flag: "")
    life = []
    for row in rows:
        scanned = row["kind"] in ("complete", "sample")
        genus, flag = str(row.get("genus") or row.get("name") or ""), shown(row.get("codex"))
        if scanned:
            name, _, colour = str(row.get("display_name") or row["name"]).partition(" - ")
            epithet = name[len(genus):].strip() if name.casefold().startswith(genus.casefold() + " ") else name
            could = [{"name": epithet, "value": _whole(row.get("value")), "flag": flag, "colours": [{"name": colour, "flag": flag}] if colour else []}]
        else:
            could = _could(row, bonus, shown)
            # Settled only when every species it could be would have that one colour.
            colours = [tuple(one["name"] for one in species["colours"]) for species in could]
            colour = colours[0][0] if colours and len(colours[0]) == 1 and len(set(colours)) == 1 else ""
            name = _likely_name(genus, could, row)
        value = _whole(row.get("value") or row.get("max_value"))
        life.append({"name": name, "genus": genus, "colour": colour, "sure": "species" if scanned else row["kind"] == "detected",
                     "done": row["kind"] == "complete", "progress": _whole(row.get("progress")), "value": value,
                     "low": _whole(row.get("value") or row.get("min_value")), "colony_m": bio_values.GENUS_COLONY_M.get(genus), "flag": flag, "could": could})
    life.sort(key=lambda one: (one["done"], -one["value"], one["name"]))
    # By the prices in the list: the Codex's own criteria can say which species a kind is where the scan's rules couldn't.
    return life, also, survey_model.rows_value_range([*rows, *other], item.get("bio_count"), left=True)


def ruled_out(item):
    """The kinds the scan predicted that your probes then didn't find (6.0.1), by genus: none till they've been. What's
    predicted is said as that, and this is why one goes from the list once you've mapped the world."""
    found = {str(survey_model._genus_name(raw) or "").casefold() for raw in item.get("genuses") or ()} - {""}
    if not found:
        return []
    predicted = bio_values.likely_genera([raw for raw in item.get("predicted_genuses") or () if isinstance(raw, dict)])
    names = [str(survey_model._genus_name(raw) or "") for raw in predicted]
    return [name for index, name in enumerate(names) if name and name.casefold() not in found and name not in names[:index]]


def _could(row, bonus, shown):
    """Every species a kind not scanned yet could be, the dearest first, with the colours it would have here."""
    lines = {line["species"]: line for line in row.get("codex_lines") or ()}
    species = row.get("codex_species") or [{"epithet": name, "name": f"{row['name']} {name}"} for name in lines]
    answer = []
    for one in species:
        line = lines.get(one["epithet"]) or {}
        value = bio_values.species_value(one["name"]) or bio_values.species_value(f"{row['name']} {one['epithet']}")
        answer.append({"name": one["epithet"], "value": _whole(value) * bonus, "flag": shown(line.get("flag") or (row.get("codex") if len(species) == 1 else "")),
                       "colours": [{"name": str(part.get("text") or ""), "flag": shown(part.get("flag"))} for part in line.get("variants") or ()]})
    return sorted(answer, key=lambda one: (-one["value"], one["name"]))


def _likely_name(genus, could, row):
    """What it's called before you've scanned one: "Stratum Tectonicas", "Prasinum Bioluminescent Anemone", "Stratum
    Excutitus/Paleas", or only its genus when it could be more than two."""
    names = [one["name"] for one in could]
    if not names or len(names) > 2:
        return genus or str(row.get("display_name") or "")
    if names == [genus]:
        return genus
    # An anemone's or a brain tree's own name comes first, as the Codex has it.
    last = any(str(one.get("name") or "").casefold().endswith(" " + genus.casefold()) for one in row.get("codex_species") or ())
    return " ".join(("/".join(sorted(names)), genus) if last else (genus, "/".join(sorted(names))))


# -- the system -----------------------------------------------------------------------------------------------------------
def world(row, item, system, life=()):
    """One world, from its row of the survey and its scan (``item``, {} for one only others have scanned)."""
    told = row.get("source") == "spansh"
    look, designation = body_look(row.get("planet_class")), str(row.get("designation") or "")
    out = row.get("distance_ls") if told else item.get("distance_to_arrival")
    mapped = not told and not row.get("needs_dss")
    map_cr = max(map_value(row), _whole(item.get("dss_reward")), _whole(item.get("reward")))
    land = row.get("landable") if row.get("landable_known") else None
    return {
        "body_id": row.get("body_id"), "body": " · ".join(part for part in (designation, survey_model.planet_label(row.get("planet_class"))) if part), "designation": designation,
        "full": f"{system} {designation}".strip(), "look": look, "size": body_size(look, item), "ls": None if _number(out) is None else round(float(out)),
        "g": None if _number(row.get("gravity_g")) is None else round(float(row["gravity_g"]), 2), "t": row.get("temperature_k"),
        "air": body_air(item or {"atmosphere": row.get("atmosphere_label")}), "lava": body_lava(item), "land": None if land is None else bool(land),
        "rings": body_rings({"rings": [{"type": kind} for kind in row.get("ring_kinds") or ()]} if told else item),
        "tf": bool(row.get("terraformable")), "seen": not told, "first": bool(row.get("first_discovered")) if "first_discovered" in row else item.get("was_discovered") is False,
        "mapped": mapped, "walked": False, "footfall": bool(row.get("first_footfall")),
        "bio_signals": _whole(row.get("bio_count")), "bio_done": bool(row.get("bio_complete")), "geo_signals": _whole(row.get("geo_count")),
        "mining_sites": _whole(row.get("mining_count")), "sites": dict(row.get("sites") or {}), "rhino": str(row.get("rhino") or ""),
        "needs_mapping": not told and bool(row.get("needs_dss")), "worth_mapping": not told and worth_mapping(row),
        # Others tell of it and you haven't scanned it: worth a look for its life, or because it's of a kind that pays.
        "worth_scanning": told and bool(row.get("bio_count") or row.get("terraformable") or look in PRIZES),
        "map_value_cr": 0 if told else map_cr, "scan_cr": 0 if told else _whole(item.get("reward")),
        "value_cr": 0 if told else _whole(row.get("left_high")) if living(row) else 0, "low_cr": 0 if told else _whole(row.get("left_low")) if living(row) else 0,
        "gave": 0 if told else _whole(row.get("value_now")) or (_whole(item.get("dss_reward")) if mapped else _whole(item.get("reward"))) + sum(one["value"] for one in life if one["done"]),
        "rare": body_rare(row), "notes": told_notes(system, designation) if told else [str(note) for note in row.get("notes") or () if note != "Volcanism"], "type_flag": str(row.get("codex_type") or ""), "type_name": str(row.get("codex_type_name") or ""), "life": list(life),
        "not_there": [] if told else ruled_out(item),
    }


def told_life(row):
    """What others have reported living on a world you haven't scanned: the kinds by name, with no pay and no flags."""
    return [{"name": str(one.get("name") or ""), "genus": str(one.get("name") or "").split(" ")[0], "colour": "", "sure": one.get("kind") == "detected",
             "done": False, "progress": 0, "value": 0, "low": 0, "colony_m": None, "flag": "", "could": []}
            for one in (*(row.get("bio_details") or ()), *(row.get("bio_guesses") or ())) if one.get("name")]


def survey_facts(model, items, system, seen, *, lookup=None, variants=None, flags=True, walked=(), total_cr=None):
    """Everything the survey shows of a system. ``model`` is build_survey_model's (or None), ``items`` its worlds with their
    signals (survey_model.survey_bodies), ``seen`` the count of bodies, ``walked`` the numbers of the worlds you were first
    to walk, ``total_cr`` what the whole system has paid you, its stars counted."""
    scans = {str(item.get("body_id")): item for item in items or () if item.get("body_id") is not None}
    rows = [dict(row) for row in (model or {}).get("rows") or () if isinstance(row, dict)]
    lives, others = {}, {}
    for row in rows:
        if row.get("source") != "spansh" and row.get("bio_count"):
            lives[id(row)], others[id(row)], (row["left_low"], row["left_high"]) = world_life(scans.get(str(row.get("body_id"))) or {}, lookup, variants, flags)
    far = {row.get("body_id"): row.get("distance_ls") if row.get("source") == "spansh" else (scans.get(str(row.get("body_id"))) or {}).get("distance_to_arrival") for row in rows}
    bodies, going, walked = [], [], {str(one) for one in walked}
    for row in survey_order(rows, far):
        told = row.get("source") == "spansh"
        life = told_life(row) if told and row.get("bio_count") else lives.get(id(row)) or []
        one = world(row, scans.get(str(row.get("body_id"))) or {}, system, life)
        one["walked"] = str(row.get("body_id")) in walked
        # More signals than likely kinds: one of the others is there too, and the number counts it.
        one["also"] = others.get(id(row)) or [] if not told and one["bio_signals"] > len(life) else []
        bodies.append(one)
        if worth_the_trip(row):
            going.append(one)
    left = bool(going) or not seen.get("total") or seen.get("scanned", 0) < seen["total"]
    newest = next((row.get("body_id") for row in rows if row.get("recent_scan")), None)
    return {
        "system": system, "scanned": _whole(seen.get("scanned")), "total": _whole(seen.get("total")), "total_known": bool(seen.get("total")),
        "next": going[0]["body_id"] if going else None, "latest": newest, "target": None, "here": None, "mapped": None,
        "gave": None if left else _gave(bodies, total_cr), "notes": _notes(rows, bodies), "bodies": bodies,
    }


def life_left(body):
    """Life there that you haven't logged yet."""
    return bool(body["seen"] and body["bio_signals"] and not body["bio_done"])


def to_do(body):
    """Something for you there: life not logged yet, or a map worth making."""
    return life_left(body) or bool(body["worth_mapping"])


def trip_order(facts):
    """{body number: its place} of the worlds still worth the trip, for the pages that list them another way."""
    return {body_id: place for place, body_id in enumerate(body["body_id"] for body in facts["bodies"] if to_do(body))}


def as_it_stands(facts, target=None, mapped=None, here=None, named=""):
    """The same, with the world you've targeted in the game (``named``: what the game calls the target), the one you've just
    mapped ({body_id, used, allowed}) and the one you're at."""
    known = {body["body_id"]: body for body in facts["bodies"]}
    aim = known.get(target)
    # A station or a settlement is targeted by its world: that's only news for the survey where there's something for you.
    if aim and named and named.casefold() not in (aim["full"].casefold(), aim["designation"].casefold()) and not (to_do(aim) or aim["worth_scanning"]):
        aim = None
    return {**facts, "target": target if aim else None, "here": here if here in known else None,
            "mapped": mapped if mapped and mapped["body_id"] in known else None}


def _gave(bodies, total_cr=None):
    logged = [one for body in bodies for one in body["life"] if one["done"]]
    return {"total": _whole(total_cr) or sum(body["gave"] for body in bodies), "species": len({one["name"] for one in logged}),
            "mapped": sum(1 for body in bodies if body["mapped"]), "footfalls": sum(1 for body in bodies if body["walked"]),
            "firsts": sum(1 for body in bodies if body["first"]), "fresh": sum(1 for one in logged if one["flag"] == "new")}


def _notes(rows, bodies):
    """What's rare here, a line each: they take turns under the system's name."""
    notes, by_id = [], {row.get("body_id"): row for row in rows}
    say = lambda body, text, tone: notes.append({"text": text, "body_id": body["body_id"], "tone": tone})
    for body in bodies:
        row, name = by_id.get(body["body_id"]) or {}, named(body["designation"])
        if body["rare"]:
            say(body, f"{body['rare']}: {name}", "go")
        elif row.get("ggg"):
            say(body, f"{name[:1].upper()}{name[1:]} could be a green gas giant", "go")
        for kind in RARE:
            count = _whole(body["sites"].get(kind))
            if count:
                say(body, f"{count} {kind.capitalize()} signal{'s' if count != 1 else ''} on {name}", "go")
        if _whole(row.get("hotspots")):
            say(body, f"Mining hotspots in the rings of {name}", "go")
        if row.get("record"):
            say(body, f"Your record: {row['record']}, {name}", "go")
    return notes


def worlds_row(bodies, items, seen, here=None):
    """Every body as the row of worlds has it, in the order they lie, and how many are still to find."""
    found = []
    for body in bodies:
        alive = life_left(body)
        found.append({"id": body["body_id"], "k": _family(body["look"]), "look": body["look"], "s": body["size"], "life": alive, "worth": body["worth_mapping"],
                      "seen": body["seen"], "rings": body["rings"], "did": bool((body["mapped"] or body["bio_done"]) and not alive and not body["worth_mapping"]),
                      "name": body["designation"], "ls": body["ls"], "now": here is not None and body["body_id"] == here})
    for item in items or ():
        if item.get("is_star") and (_number(item.get("distance_to_arrival")) or 0) > 0:
            found.append({"id": item.get("body_id"), "k": "star", "star": str(item.get("star_type") or ""), "look": "", "s": 2, "life": False, "worth": False,
                          "seen": True, "rings": [], "did": False, "name": str(item.get("name") or ""), "ls": round(_number(item.get("distance_to_arrival"))), "now": False})
    found.sort(key=lambda one: (one["ls"] is None, one["ls"] or 0))
    told = sum(1 for body in bodies if not body["seen"])
    total, scanned = _whole(seen.get("total")), _whole(seen.get("scanned"))
    # The count is every star and world; those others have told of are shown already.
    return {"worlds": found, "left": max(0, total - max(scanned, len(found) - told) - told) if total else 0}


def _family(look):
    """The kind of world, for a page that only tells the plain kinds apart."""
    return "gas" if look in GIANTS else {"rockice": "ice", "hmc": "metal", "": "rock"}.get(look, look)
