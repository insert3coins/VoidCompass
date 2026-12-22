"""The Navigation HUD's pages (5.5.17): which one shows, and the Dashboard's panels.

The HUD follows what you're doing, a page for each part of the game, or stays on the one you picked. Which, and for how
long, is settled here; what it shows there is overlays/hud_moments.py and dashboard_hud_moments_mixin.py (6.0.1). At its
tallest it stands in for the overlays in COVERS, which can stay off.

The builders at the end make the Dashboard's panels for what you're doing now (features/bridge), from a few kinds of block
(hero, stats, bars, list, compass, note) and the models the separate overlays use.
"""

from __future__ import annotations

from voidcompass.core.overlay_registry import OVERLAY_ENABLE_KEYS
from voidcompass.overlays.hud_moments import hud_size, page_of_state

# The route first, then A to Z (5.6.1) by the names you see: Asteroids, Building, Carrier, Expedition, Fight... The page
# key goes round in this order, and Overlay Studio and the HUD's row of icons list them in it.
PAGES = ("nav", "mining", "colony", "carrier", "expedition", "combat", "jump", "planet", "powerplay", "rhino", "station",
         "survey", "trade")
LABELS = {"mining": "MINING", "combat": "COMBAT", "station": "STATION", "colony": "COLONY", "carrier": "CARRIER", "trade": "TRADE",
          "powerplay": "POWER", "expedition": "EXPEDITION"}
# The overlays each page shows, which can stay off while the HUD does. Each of these is about the moment you're in, so that page
# is up whenever the overlay would be.
COVERS = {
    "jump": ("jump_info_hud",),
    "survey": ("contact_scope_hud",),
    "planet": ("planet_materials_hud", "gravity_warning_hud", "ground_popup"),
    "rhino": ("rig_tracker_hud",),
    # Not the Cargo overlay (5.6.1): the pages list what's aboard, but only
    # while they're up, so it stays for the rest of the time.
    "mining": ("prospector_hud",),
    "combat": ("contact_scope_hud",),
    "station": ("station_info_hud",),
}
# Work that goes on while you fly. The HUD's page for it only comes up now and then (an expedition's, with no route plotted), so
# with its overlay on the HUD leaves it to that, at every size, and gets on with flying (6.0.1).
OWN_WINDOW = {"survey": "survey_status_hud", "expedition": "expedition_hud", "trade": "trade_route_hud", "colony": "colony_needs_hud",
              "carrier": "carrier_hud", "powerplay": "powerplay_hud"}
# The ones a Tall HUD can stand in for. Each can keep its window beside it instead (hud_tall_keep, set on the overlay itself in
# Overlay Studio), and the HUD then leaves out what that says. These two are only on a Tall one: its lists have them.
STOOD_IN_FOR = frozenset(attr for attrs in COVERS.values() for attr in attrs)
TALL_ONLY = frozenset(("contact_scope_hud", "planet_materials_hud"))
# A Tall HUD's lists have their own text size (5.6.1), on top of the HUD's.
PAGE_TEXT_SIZES = (85, 100, 115, 130, 150)


def page_text_percent(config):
    try:
        value = int((config or {}).get("hud_pages_text_percent") or 100)
    except (TypeError, ValueError):
        value = 100
    return value if value in PAGE_TEXT_SIZES else 100


# Auto: the HUD follows what you're doing. Manual: the page key chooses, and it stays put. (6.0.1: there's no "off" any more. It
# used to be the HUD without its pages; config.py moves that over.)
MODES = ("auto", "manual")
# A rock prospected this long ago still keeps the Mining page up.
PROSPECT_HOLD_S = 45.0


def pages_apart(config):
    """The pages whose overlay is on (OWN_WINDOW): they aren't the HUD's then."""
    return {page for page, attr in OWN_WINDOW.items() if bool((config or {}).get(OVERLAY_ENABLE_KEYS[attr], False))}


def survey_apart(config):
    """The survey has a window of its own, the Survey overlay."""
    return "survey" in pages_apart(config)


def pages_options(config):
    config = config or {}
    away = pages_apart(config)
    return {
        "mode": "manual" if str(config.get("hud_pages") or "").casefold() == "manual" else "auto",
        "takeover": bool(config.get("hud_pages_takeover", True)),
        "enabled": [page for page in PAGES if page not in away and (page == "nav" or bool(config.get(f"hud_page_{page}", True)))],
    }


def held_page(config):
    """The page you picked, for when it shows only that."""
    page = str((config or {}).get("hud_page_held") or "nav").casefold()
    return page if page in PAGES else "nav"


def kept_beside_tall(config):
    """The overlays that keep their window beside a Tall HUD."""
    keep = (config or {}).get("hud_tall_keep")
    return STOOD_IN_FOR & {str(attr) for attr in keep} if isinstance(keep, (list, tuple, set)) else frozenset()


def covered_overlays(config):
    """The overlays a Tall HUD shows for you (so they stay off): the other sizes leave out what they'd show."""
    options = pages_options(config)
    if hud_size(config) != "tall" or not options["takeover"]:
        return set()
    return {attr for page in options["enabled"] for attr in COVERS.get(page, ())} - kept_beside_tall(config)


def on_the_hud(config):
    """The overlays the HUD shows for you now: the ones a Tall one stands in for, and any that are off but have a page on it."""
    config = config or {}
    if not config.get("overlay_enabled", True):
        return set()
    pages, tall = pages_options(config)["enabled"], hud_size(config) == "tall"
    off = {attr for page in pages for attr in (*COVERS.get(page, ()), *((OWN_WINDOW[page],) if page in OWN_WINDOW else ())) if not config.get(OVERLAY_ENABLE_KEYS[attr], False)}
    return covered_overlays(config) | (off if tall else off - TALL_ONLY)


# With a target locked these are part of the fight; without one they're a warning, and change nothing.
_FIGHTING = {"HEAT CRITICAL", "JET CONE DAMAGE", "SYSTEM REBOOT", "SRV THREAT"}


# Down among a world's life, where you'd look for it. Any higher and you're on your way somewhere.
LOW_M = 3000


def after_life(craft, facts, sampling=False, left=False, been_out=False, height=None):
    """Back in a craft and still after this world's life, so the HUD keeps what it told you on foot (6.0.1): partway through a
    sample in anything, or with some of it still to find (``left``) in the Nomad or an SRV, or in your own ship once you've
    ``been_out`` there. The Rhino with its rigs down is for those."""
    facts = facts or {}
    if craft not in ("nomad", "srv", "ship") or facts.get("docked") or height is not None and height > LOW_M:
        return False
    if sampling:
        return not (facts.get("in_rhino") and facts.get("rigs_here"))
    return bool(left and (craft != "ship" or been_out) and not any(facts.get(name) for name in ("in_rhino", "rigs_here", "waypoint")))


def pick_page(state, facts, enabled):
    """The page for this moment. ``state`` is the HUD's own state (its label); ``facts`` what else is known (docked, in the
    Rhino...). A state that changes nothing (a panel, a warning) leaves it to the facts."""
    label = str((state or {}).get("label") or "").upper()
    wants = page_of_state(label)
    facts = facts or {}
    allowed = set(enabled or ())

    def first(*pages):
        return next((page for page in pages if page in allowed and facts.get(f"has_{page}", True)), None)

    def choose():
        if wants == "combat" or label in _FIGHTING and facts.get("target"):
            yield first("combat")
        if wants in ("jump", "carrier"):
            yield first(wants)
        if facts.get("docked") or wants == "station":
            if not facts.get("on_foot"):
                yield first("colony") if facts.get("at_colony") else None
                yield first("carrier") if facts.get("on_own_carrier") else None
            yield first("station")
        # Sampling beats the rigs filling behind you: they say when they're ready over any page.
        after = facts.get("after_life") and "planet" in allowed
        if not after and not (facts.get("on_foot") and facts.get("sampling")) and (facts.get("in_rhino") or facts.get("rigs_here") or wants == "rhino"):
            yield first("rhino")
        # A planet waypoint set for the body below counts from the ship too.
        if after or wants == "planet" or facts.get("on_planet") or facts.get("waypoint"):
            yield first("planet")
        if facts.get("prospecting") or wants == "mining":
            yield first("mining")
        if wants in ("survey", "powerplay"):
            yield first(wants)
        # With a route to fly, the next jump is what you need: a trade run shows once you're there, or before you plot.
        if facts.get("trading") and not facts.get("following"):
            yield first("trade")

    return next((page for page in choose() if page), "nav")


# When nothing needs the screen, the HUD keeps what you were doing rather
# than falling back to NAV (5.5.18): a fight for a little while after it,
# where you fought; a mining visit until you leave the rocks; a system's
# survey until you jump or it's done. Anything that needs the screen still
# takes it.
COMBAT_HOLD_S = 30.0
_CRUISING = {"SUPERCRUISE", "SCO OVERCHARGE", "SC ASSIST", "FSD CHARGE", "HYPER CHARGE", "HYPERSPACE", "JUMPING"}
_GOT_AWAY = {"SUPERCRUISE", "SCO OVERCHARGE", "SC ASSIST", "HYPERSPACE", "JUMPING"}


def remember_page(memory, picked, state, facts, now):
    """Note what the HUD has been showing, for ``hold_page``."""
    if picked == "combat":
        memory["combat_at"] = now
    label = str((state or {}).get("label") or "").upper()
    # 6.0.3: got away (in supercruise or witch space, not while still charging to) or docked, the fight's over.
    if label in _GOT_AWAY or facts.get("docked"):
        memory.pop("combat_at", None)
    # 6.0.3: cruising, docked or down on a world, the visit's over, whatever's showing. Only seeing supercruise with something
    # else picked used to end it, and a run's last minutes of prospecting covered that: the HUD stayed on mining wherever you went.
    if label in _CRUISING or facts.get("docked") or facts.get("on_planet"):
        memory["mining_visit"] = False
    elif picked == "mining":
        memory["mining_visit"] = True
    if picked == "survey" and facts.get("system"):
        memory["survey_system"] = str(facts["system"])
    return memory


def hold_page(picked, memory, facts, now, enabled, survey_left=lambda: True):
    """The page to keep on screen when ``picked`` is NAV, else ``picked``.
    ``survey_left`` says whether this system still has survey work in it.
    On an expedition (5.6.1) its page stands in for NAV after all of these, while there's no route to fly."""
    if picked != "nav":
        return picked
    allowed = set(enabled or ())
    if "combat" in allowed and now - float(memory.get("combat_at", float("-inf"))) < COMBAT_HOLD_S:
        return "combat"
    if "mining" in allowed and memory.get("mining_visit"):
        return "mining"
    system = str(facts.get("system") or "")
    if "survey" in allowed and system and memory.get("survey_system") == system and survey_left():
        return "survey"
    if "expedition" in allowed and facts.get("expedition") and not facts.get("following"):
        return "expedition"
    return "nav"


def next_page(current, auto, available):
    """The page after ``current`` for the page hotkey: round ``available``
    (every page switched on), starting from ``auto`` and back to it."""
    pages = [page for page in PAGES if page in set(available or ()) or page == auto]
    ring = pages[pages.index(auto):] + pages[:pages.index(auto)] if auto in pages else pages
    if current not in ring:
        return ring[1] if len(ring) > 1 else auto
    return ring[(ring.index(current) + 1) % len(ring)]


# -- blocks ------------------------------------------------------------------------
def hero(title, value="", sub="", tone="hud"):
    return {"type": "hero", "title": str(title or ""), "value": str(value or ""), "sub": str(sub or ""), "tone": tone}


def stats(*items):
    return {"type": "stats", "items": [{"label": label, "value": str(value), "tone": tone}
                                      for label, value, tone in items if value not in (None, "")]}


def bars(items, columns=1):
    return {"type": "bars", "columns": columns, "items": [
        {"label": str(label), "value": str(value), "ratio": max(0.0, min(1.0, float(ratio or 0))), "tone": tone}
        for label, value, ratio, tone in items]}


# A list shows this many rows, then "+n MORE"; ``rows=None`` shows every row.
LIST_ROWS = 10


def listing(items, more=0, title="", rows=LIST_ROWS, columns=1):
    items = list(items)
    shown = items if rows is None else items[:rows]
    more = int(more or 0) + len(items) - len(shown)
    return {"type": "list", "title": title, "more": more, "columns": columns, "items": [
        {"name": str(name), "detail": str(detail or ""), "value": str(value or ""), "tone": tone}
        for name, detail, value, tone in shown]}


def note(text, tone="dim", wrap=False):
    return {"type": "note", "text": str(text or ""), "tone": tone, "wrap": bool(wrap)}


def hold_list(cargo, title="IN THE HOLD"):
    """What's in a hold, heaviest first, every item (5.6.1). Mission cargo and stolen goods are marked as the Cargo
    overlay marks them."""
    rows = sorted((row for row in (cargo or {}).get("rows") or () if row.get("count")),
                  key=lambda row: (-int(row["count"]), str(row["name"]).casefold()))
    items = [(row["name"], "STOLEN" if row.get("stolen") else "MISSION" if row.get("mission") else "", f"{row['count']:,} T",
              "red" if row.get("stolen") else "accent" if row.get("mission") else "text") for row in rows]
    return listing(items, title=title, rows=None, columns=2 if len(items) > 4 else 1) if items else None


def contents_blocks(contents):
    """``contents`` is ((title, cargo model), ...); none when switched off."""
    return [hold_list(cargo, title) for title, cargo in contents or ()]


def _page(page_id, title, *blocks, tone="hud"):
    return {"id": page_id, "label": LABELS.get(page_id, page_id.upper()), "title": title, "tone": tone,
            "blocks": [block for block in blocks if _shown(block)]}


def _shown(block):
    if not block:
        return False
    if block["type"] in {"hero", "note"}:
        return bool(block.get("title") or block.get("text"))
    return bool(block.get("items")) if "items" in block else True


def _ly(value):
    try:
        return f"{float(value):,.1f} LY"
    except (TypeError, ValueError):
        return ""


def _metres(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return ""
    return f"{value / 1000:,.1f} KM" if value >= 1000 else f"{value:,.0f} M"


def _credits(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return ""
    if value >= 1e9:
        return f"{value / 1e9:,.2f} BN CR"
    if value >= 1e6:
        return f"{value / 1e6:,.1f} M CR"
    return f"{value:,.0f} CR"


def threat_list(contacts):
    """The dangerous signals heard here by name, as Contact Scope lists them (5.6.1)."""
    rows = [row for row in (contacts or {}).get("rows") or () if row.get("threat")]
    items = [(row.get("name") or row.get("label"),
              " · ".join(part for part in (str(row.get("label") or "").upper(), f"×{row['count']}" if (row.get("count") or 1) > 1 else "")
                         if part),
              f"THREAT {row['threat']}", "red" if row["threat"] >= 3 else "yellow") for row in rows]
    return listing(items, title="THREATS HERE", rows=None) if items else None


_CONTENT_WORDS = {"HIGH": "HIGH CONTENT", "MED": "MEDIUM CONTENT", "LOW": "LOW CONTENT"}


def hold_bar(cargo):
    if not cargo or not cargo.get("capacity_known"):
        return None
    used, capacity = cargo.get("total") or 0, cargo.get("capacity") or 0
    return bars([("HOLD", f"{used} / {capacity} T", used / capacity if capacity else 0, "red" if cargo.get("free") == 0 else "green")])


def mining_page(prospect=None, cargo=None, contents=()):
    if not prospect and not cargo:
        return None
    blocks = []
    if prospect and prospect.get("materials"):
        core = prospect.get("core_material")
        remaining = prospect.get("remaining")
        label = str(prospect.get("content_label") or "")
        best = prospect["materials"][0]
        # The rock's content in words, and what's best in it: its motherlode,
        # or the richest material.
        blocks.append(hero(_CONTENT_WORDS.get(label.upper(), label.upper() or "ROCK"),
                           f"MOTHERLODE · {core}".upper() if core else f"{best['name']} {best['proportion']:.1f}%".upper(),
                           " · ".join(part for part in (f"{remaining:.0f}% LEFT" if remaining is not None else "",
                                                        str(prospect.get("mining_type") or "").upper()) if part),
                           prospect.get("content_tone") or "hud"))
        materials = prospect["materials"]
        blocks.append(bars([(row["name"], f"{row['proportion']:.1f}%", row["proportion"] / 50.0,
                             "yellow" if index == 0 else "text") for index, row in enumerate(materials)],
                           columns=2 if len(materials) >= 4 else 1))
    refined = (prospect or {}).get("refined") or ()
    if refined:
        total = (prospect or {}).get("refined_total") or sum(row["tonnes"] for row in refined)
        blocks.append(listing([(row["name"].upper(), "", f"{row['tonnes']} T", "green") for row in refined],
                              title=f"REFINED FROM THIS ROCK · {total} T", rows=None, columns=2 if len(refined) > 4 else 1))
    blocks.append(hold_bar(cargo))
    blocks.extend(contents_blocks(contents))
    if not blocks:
        return None
    return _page("mining", "MINING", *blocks, tone=(prospect or {}).get("content_tone") or "hud")


# ShipTargeted reveals more as your scanner works on the target, each stage repeating what came before. Before Law &
# Disorder: the pilot at stage 1, shields and hull at 2, faction, legal status, bounty and the subsystem you've picked
# at 3. Since (journals of 9 Dec): the faction, its Power, the legal status and the unconfirmed amounts at 2 already,
# the pilot and the global amounts at 3, and no local Bounty.
_STAGE_FIELDS = {
    1: (("pilot", "PilotName_Localised", str), ("rank", "PilotRank", str)),
    2: (("shields", "ShieldHealth", float), ("hull", "HullHealth", float),
        ("faction", "Faction", str), ("legal_status", "LegalStatus", str), ("power", "Power", str),
        # 5.8.9 (Law & Disorder): bounties and fines not yet confirmed
        ("unconfirmed_bounty", "LocalUnconfirmedFactionBounty", float), ("unconfirmed_fine", "LocalUnconfirmedFactionFine", float),
        ("unconfirmed_power_bounty", "LocalUnconfirmedPowerBounty", float), ("unconfirmed_power_fine", "LocalUnconfirmedPowerFine", float)),
    3: (("bounty", "Bounty", float), ("subsystem", "Subsystem_Localised", str), ("subsystem_health", "SubsystemHealth", float),
        ("global_bounty", "GlobalBounty", float), ("global_fine", "GlobalFine", float)),
}
_HOSTILE = ("WANTED", "ENEMY", "HOSTILE", "WARRANT", "HUNTER")
# A Power's unconfirmed bounty is shown but doesn't make the target fair game: who may act on it isn't known yet.
LAW = (("global_bounty", "GLOBAL BOUNTY"), ("unconfirmed_bounty", "UNCONFIRMED BOUNTY"),
       ("unconfirmed_power_bounty", "UNCONFIRMED POWER BOUNTY"), ("global_fine", "GLOBAL FINE"),
       ("unconfirmed_fine", "UNCONFIRMED FINE"), ("unconfirmed_power_fine", "UNCONFIRMED POWER FINE"))


def target_wanted(target):
    """A target you may fire on: wanted by its legal status, or carrying a global or an unconfirmed bounty (since Law &
    Disorder, other commanders may attack a ship with an unconfirmed bounty)."""
    target = target or {}
    legal = str(target.get("legal_status") or "").upper()
    return any(word in legal for word in _HOSTILE) or any((target.get(key) or 0) > 0 for key in ("global_bounty", "unconfirmed_bounty"))


def ship_name(symbol, localised=None):
    """The ship's name: the journal's own, else its symbol made readable
    (Ship_Localised is missing for anaconda, python, mandalay...)."""
    if localised:
        return str(localised)
    words = str(symbol or "").replace("_", " ").split()
    return " ".join(word.upper() if word in {"mkii", "mkiii", "mkiv", "mkv", "nx"} else word.capitalize() for word in words)


def read_target(raw, previous=None):
    """Your target from a ShipTargeted event, or None when the lock is lost.
    A different ship, or the same type with another pilot, starts afresh;
    fields a stage no longer reports (a subsystem let go) are dropped."""
    if not raw.get("TargetLocked") or not raw.get("Ship"):
        return None
    symbol = str(raw.get("Ship")).casefold()
    pilot = raw.get("PilotName_Localised") or raw.get("PilotName")
    previous = previous or {}
    same = previous.get("symbol") == symbol and (not pilot or previous.get("pilot") in (None, str(pilot)))
    target = dict(previous) if same else {}
    try:
        stage = int(raw.get("ScanStage") or 0)
    except (TypeError, ValueError):
        stage = 0
    target.update(symbol=symbol, ship=ship_name(symbol, raw.get("Ship_Localised")), stage=max(stage, target.get("stage", 0)))
    for level, fields in _STAGE_FIELDS.items():
        if stage < level:
            continue
        for key, field, kind in fields:
            value = raw.get(field)
            if value in (None, ""):
                target.pop(key, None)
                continue
            try:
                target[key] = kind(value)
            except (TypeError, ValueError):
                target.pop(key, None)
    return target


def combat_page(target=None, session=None, contacts=None):
    if not target and not session and not (contacts or {}).get("threat"):
        return None
    blocks = []
    if target:
        legal = str(target.get("legal_status") or "").upper()
        # Its bounty: the local one, or since Law & Disorder (no local Bounty any more) the global one.
        shown = next((key for key in ("bounty", "global_bounty") if (target.get(key) or 0) > 0), "")
        blocks.append(hero(target.get("ship") or "TARGET", _credits(target[shown]) if shown else "",
                           " · ".join(part for part in (target.get("pilot"), str(target.get("rank") or "").upper(), legal) if part),
                           "red" if target_wanted(target) else "hud"))
        health = [(label, f"{value:.0f}%", value / 100.0, "accent" if label == "SHIELDS" else "hud")
                  for label, value in (("SHIELDS", target.get("shields")), ("HULL", target.get("hull")),
                                       (str(target.get("subsystem") or "").upper(), target.get("subsystem_health")))
                  if label and value is not None]
        if health:
            blocks.append(bars(health, columns=min(3, len(health))))
        if target.get("faction"):
            blocks.append(note(str(target["faction"]).upper(), "dim"))
        law = [f"{label} {_credits(target[key])}" for key, label in LAW if (target.get(key) or 0) > 0 and key != shown]
        if law:
            bounty = any((target.get(key) or 0) > 0 for key in ("global_bounty", "unconfirmed_bounty"))
            blocks.append(note(" · ".join(law), "red" if bounty else "dim", wrap=True))
    if session and session.get("active"):
        blocks.append(stats(("KILLS", session.get("kills") or 0, "text"),
                            ("BOUNTIES", _credits(session.get("bounty_cr")) if session.get("bounty_cr") else "", "green"),
                            ("BONDS", _credits(session.get("bond_cr")) if session.get("bond_cr") else "", "green"),
                            ("THARGOIDS", session.get("ax_kills") or "", "red")))
    blocks.append(threat_list(contacts))
    return _page("combat", "COMBAT", *blocks, tone="red")


def station_page(model=None, trade_step=None, contents=()):
    if not model or not model.get("station"):
        return None
    services = [str(row.get("label") or "").upper() for key in ("core_services", "exploration_services")
                for row in model.get(key) or () if row.get("available")]
    services += [str(label).upper() for label in model.get("special_services") or ()]
    data = [(row["label"], row.get("service") or "", row["value"], "green" if row.get("available") else "yellow")
            for row in model.get("data_rows") or ()]
    economies = model.get("economies")
    economies = " · ".join(str(part) for part in economies) if isinstance(economies, (list, tuple)) else str(economies or "")
    blocks = [hero(model.get("station"), model.get("pads") or "", model.get("type") or "", "accent"),
              note(" · ".join(part for part in (model.get("authority"), economies, model.get("distance")) if part), "dim", wrap=True)]
    if trade_step and not trade_step.get("done") and trade_step.get("here"):
        blocks.append(stats(("TRADE ROUTE", str(trade_step.get("action") or "").upper(), "green")))
    if data:
        blocks.append(listing(data, title="TO SELL HERE", rows=None))
    blocks.extend(contents_blocks(contents))
    if services:
        # Every service, wrapping onto more lines rather than cut off.
        blocks.append(note(" · ".join(services), "text", wrap=True))
    return _page("station", model.get("badge") or "DOCKED", *blocks, tone="accent")


def colony_page(model=None):
    if not model:
        return None
    if model.get("complete"):
        return _page("colony", "CONSTRUCTION", hero(model.get("header") or "PROJECT", "COMPLETE", "", "green"), tone="green")
    rows = [row for group in model.get("groups") or () for row in group.get("rows") or ()]
    rows.sort(key=lambda row: -int(row.get("need") or 0))
    needs = [(row["name"], f"{row['need']:,} T" + (f" · {row['ship']} ABOARD" if row.get("ship") else ""),
              (row.get("ship") or 0) / row["need"] if row.get("need") else 1, "green" if row.get("ship") else "hud")
             for row in rows]
    return _page("colony", "CONSTRUCTION NEEDS",
                 hero(model.get("header") or "PROJECT", f"{int(model.get('remaining') or 0):,} T",
                      f"{model['trips']} TRIPS" if model.get("trips") else model.get("subheader") or "", "hud"),
                 bars(needs, columns=2), tone="hud")


def carrier_page(model=None):
    if not model or not model.get("name"):
        return None
    blocks = [hero(model.get("name"), model.get("callsign") or "", model.get("location") or "", "accent")]
    if model.get("movement_visible"):
        blocks.append(stats((model.get("movement_label") or "JUMP", model.get("movement_value"), model.get("movement_tone") or "hud"),
                            ("", model.get("movement_detail") or "", "text")))
    if model.get("fuel") is not None:
        blocks.append(bars([("TRITIUM", f"{model['fuel']:,.0f} / {model.get('fuel_capacity') or 1000:,.0f} T",
                             model.get("fuel_ratio") or 0, model.get("fuel_tone") or "green")]))
    blocks.append(stats(("STATUS", model.get("badge") or "", model.get("badge_tone") or "text"),
                        ("RANGE", _ly(model.get("range")) if model.get("range") is not None else "", "text"),
                        ("CARGO", f"{model['cargo']:,.0f} T" if model.get("cargo") is not None else "", "text"),
                        ("FREE", f"{model['free']:,.0f} T" if model.get("free") is not None else "", "text")))
    return _page("carrier", model.get("carrier_type") or "FLEET CARRIER", *blocks, tone="accent")


def trade_page(step=None, cargo=None, contents=()):
    if not step:
        return None
    if step.get("done"):
        return _page("trade", "TRADE ROUTE", hero("ROUTE COMPLETE", _credits(step.get("profit")), "PROFIT", "green"), tone="green")
    blocks = [hero(step.get("station") or "STATION", _credits(step.get("expected")),
                   f"{step.get('system') or ''} · {_ly(step.get('distance'))}".strip(" ·"), "green"),
              stats(("LEG", f"{step.get('hop')} / {step.get('hops')}", "text"),
                    ("NOW", "BUY" if step.get("phase") == "buy" else "SELL", "hud"),
                    ("MADE SO FAR", _credits(step.get("profit")) if step.get("profit") else "", "green")),
              note(str(step.get("action") or "").upper(), "text")]
    blocks.append(hold_bar(cargo))
    blocks.extend(contents_blocks(contents))
    for warning in step.get("warnings") or ():
        blocks.append(note(str(warning).upper(), "yellow"))
    return _page("trade", "TRADE ROUTE", *blocks, tone="green")


def expedition_page(expedition, live):
    """An expedition (5.6.1): the next stop and how far to go, the data you're carrying, the streak, and anything running
    low, from the Expedition overlay's own model."""
    from voidcompass.overlays.expedition_hud import build_expedition_model
    model = build_expedition_model(expedition, live)
    if not model:
        return None
    upcoming = model["next"]
    to_go = model["to_go_ly"]
    sub = f"NEXT · {upcoming['name']}" + (f" · {upcoming['where']}" if upcoming["where"] else "") if upcoming else "EVERY LEG REACHED"
    blocks = [hero(model["name"], f"{to_go:,.0f} LY TO GO" if to_go else "", sub.upper(), "green")]
    # Part 5: a stop on a planet. In its system, which body; on it, which way.
    surface = model["surface"] or {}
    target = surface.get("target")
    if target:
        altitude = surface.get("altitude_m")
        blocks.append({"type": "compass", "label": str(surface.get("title") or "SURFACE TARGET").upper(),
                       "distance": "HERE" if target.get("arrived") else _metres(target.get("distance_m")), "relative": target.get("turn"),
                       "detail": f"BEARING {int(target.get('bearing') or 0):03d}°" + (f" · ALT {_metres(altitude)}" if altitude else ""),
                       "tone": "green"})
    elif surface.get("here") and surface.get("body") and not surface.get("on_body"):
        where = f" · LAND AT {surface['lat']:.4f}, {surface['lon']:.4f}" if surface.get("lat") is not None else ""
        blocks.append(note(f"FLY TO {surface['body']}{where}".upper(), "green", wrap=True))
    if model["share"] is not None:
        done = model["done_ly"]
        blocks.append(bars([("ROUTE", f"{model['share'] * 100:.0f}%" + (f" · {done:,.0f} LY" if done else ""), model["share"], "green")]))
    blocks.append(stats(("DATA AT RISK", _credits(model["risk"]) if model["risk"] else "", "red" if model["risk_over"] else "yellow"),
                        ("STREAK", f"{model['streak']:,} JUMPS", "text"),
                        ("ETA", f"{model['eta_hours']:,.0f} H" if model["eta_hours"] else "", "text"),
                        ("HULL", f"{model['hull']:.0f}%" if model["hull"] is not None else "", "text")))
    for run in model["fuel_runs"]:
        blocks.append(note(f"NO STAR TO SCOOP: {run['jumps']} NEUTRON JUMPS FROM {run['from']}".upper(), "yellow"))
    if model["low"]:
        blocks.append(note(f"RUNNING LOW · {' · '.join(model['low'])}".upper(), "yellow", wrap=True))
    if model["ironman"]:
        blocks.append(note("IRONMAN · ONE LIFE", "red"))
    return _page("expedition", "EXPEDITION", *blocks, tone="green")


def powerplay_page(model=None):
    if not model or not model.get("active"):
        return None
    objective = model.get("objective") or {}
    blocks = [hero(model.get("power"), f"RANK {model['rank']}" if model.get("rank") is not None else "",
                   f"{model.get('cycle_merits', 0):,} MERITS THIS CYCLE", "hud")]
    if objective.get("title"):
        current, target = int(objective.get("current") or 0), max(1, int(objective.get("target") or 1))
        blocks.append(bars([(objective["title"], f"{current:,} / {target:,}", current / target, "hud")]))
    blocks.append(stats(("SYSTEM", model.get("controlling_power") or "", "text"),
                        ("STATE", str(model.get("system_state") or "").upper(), "text"),
                        ("COLLECTED", model.get("cargo_collected") or "", "text"),
                        ("DELIVERED", model.get("cargo_delivered") or "", "text")))
    return _page("powerplay", "POWERPLAY", *blocks, tone="hud")

