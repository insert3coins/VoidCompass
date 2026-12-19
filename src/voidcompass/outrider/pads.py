"""Where your landing pad is (NEXT-VERSION #12): the pad layouts of starports and carriers, what to call a pad's place
("at the back, up on your right") and what the pad diagrams draw. Pure.

The layouts are taken from bgol's LandingPad plugin for EDMC (https://github.com/bgol/LandingPad, Copyright (c)
2018-2026 Bernd Gollesch, GNU GPL version 2 or later), used here under GPL-3.0-or-later: the starport pattern (which of
the 12 wall sectors and which depth band each of the 45 pads is in), its sector directions, the carriers' pad boxes,
the station types each layout covers and the colonisation ships' market ids. The words and the drawing code are our own.

Elite never says which way up you are in space, so left and right are always said with something you can see (6.0.1):

* A starport: the side the slot's green lights are on as you fly in. Go in the other way up and every pad is half a turn
  round, so Settings has which side you keep them on. Checked pad by pad against two other people's maps.
* A carrier: the end nearest you. Ships sit on its pads facing the tower, with pads 1 and 2 by the engines and 7 and 8 by
  the tower, but you come in from either end, and from the tower end it's all the other way round: on 16 Dec 2026 a
  commander saw pad 5 on their right and pad 6 on their left. Settings has which end you usually meet first, the tower
  unless it's changed, and the other end is always shown too.

Read, both are there. Aloud there's only ever one side (19 Dec 2026): a line that went on to the other one, or to where the
lights are, ended on the wrong side, and that's the one you hear as you fly in.

tests/test_pad_sides_592.py has pads from both, by the side the pilot sees them on."""
import math

# ---- which layout a station has ----

STARPORT_TYPES = frozenset({"bernal", "coriolis", "orbis", "asteroidbase", "ocellus", "dodec"})   # the journal's StationType, lower case
CARRIER_TYPES = frozenset({"fleetcarrier"})
COLONISATION_SHIP_NAME = "$EXT_PANEL_ColonisationShip"
COLONISATION_SHIP_MARKETS = frozenset({
    129032183,   # Trailblazer Dream
    129032283,   # Surveyor's Reach
    129032439,   # Trailblazer Song
    129032695,   # Trailblazer Wish
    129032951,   # Trailblazer Star
    129033207,   # Trailblazer Promise
    129033463,   # Trailblazer Faith
})
KINDS = ("starport", "fleet", "squadron", "colonisation")


def layout(station_type, station_name="", market_id=None):
    """The layout of a station a DockingGranted names: "starport", "fleet" (a fleet carrier), "squadron" (a squadron
    carrier: a four-letter name, as the plugin tells them), "colonisation" (a colonisation ship: a surface-station or
    unknown type with one of their market ids or names), or None (outposts, megaships and depots: plain(); ports and
    settlements: learnt as you land)."""
    typ = str(station_type or "unknown").lower()
    name = str(station_name or "")
    if typ == "colonisationship" or (typ in ("surfacestation", "unknown") and (market_id in COLONISATION_SHIP_MARKETS
                                                                               or name.startswith(COLONISATION_SHIP_NAME))):
        return "colonisation"
    if typ in STARPORT_TYPES:
        return "starport"
    if typ in CARRIER_TYPES:
        return "squadron" if len(name) == 4 else "fleet"
    return None


# ---- the starport: 45 pads round a 12-sided wall, 3 depths deep (the plugin's tables) ----

# (sector 0-3, depth 0-2) of 15 pads; pads 16-30 and 31-45 repeat it four sectors on each time. The plugin has pad 3 at
# the back; both other maps have it halfway in, level with pad 7.
STARPORT_PATTERN = ((0, 0), (0, 0), (0, 1), (0, 2), (1, 0), (1, 0), (1, 1), (1, 2), (2, 0), (2, 2),
                    (3, 0), (3, 0), (3, 1), (3, 2), (3, 2))
STARPORT_PADS = 45
# each sector's direction as you fly in: (right, down), y pointing down
_S60 = math.sqrt(3) / 2
SECTORS = ((0, 1), (-0.5, _S60), (-_S60, 0.5), (-1, 0), (-_S60, -0.5), (-0.5, -_S60),
           (0, -1), (0.5, -_S60), (_S60, -0.5), (1, 0), (_S60, 0.5), (0.5, _S60))
DEPTH_WORDS = ("near the slot", "halfway in", "at the back")


def lights_side(value):
    """Which side the slot's green lights are on as you fly in: "left", or "right" for anything else."""
    return "left" if str(value or "").strip().lower() == "left" else "right"


def starport_pad(n, lights="right"):
    """(sector 0-11, depth 0-2) of starport pad n (1-45) with the green lights on that side, or None. Sector 0 is straight
    below you and they go round to your left; with the lights on your left you're the other way up, half a turn round."""
    if not isinstance(n, int) or isinstance(n, bool) or not 1 <= n <= STARPORT_PADS:
        return None
    s, d = STARPORT_PATTERN[(n - 1) % 15]
    return (s + (n - 1) // 15 * 4 + (6 if lights_side(lights) == "left" else 0)) % 12, d


def starport_pads(lights="right"):
    """Every pad's [sector, depth, place, count]: place 1..count among the pads sharing that sector and depth (two
    side by side), for the drawings."""
    spots, seen, out = [starport_pad(n, lights) for n in range(1, STARPORT_PADS + 1)], {}, []
    for spot in spots:
        seen[spot] = seen.get(spot, 0) + 1
        out.append([*spot, seen[spot], spots.count(spot)])
    return out


def side_words(sector):
    """Where a sector lies, as you look in: "up on your right", "on your left", "above you"..."""
    dx, dy = SECTORS[sector]
    up = "up" if dy < -0.3 else "down" if dy > 0.3 else ""
    if abs(dx) <= 0.3:
        return "above you" if dy < 0 else "below you"
    return f"{up} on your {'right' if dx > 0 else 'left'}".strip()


# ---- carriers: 16 pads a deck, the end nearest you at the bottom of the page ----

CARRIERS = ("fleet", "squadron", "colonisation")
ENDS = ("tower", "engines")
# a deck's outline, with every pad inside it and room for the line
CARRIER_OUTLINE = ((-26, 40), (-26, -36), (-21, -41), (21, -41), (26, -36), (26, 40))
CARRIER_ROWS = ("first", "second", "third", "last")


def carrier_end(value):
    """Which end of a carrier is nearest as you come in: "engines", or "tower" for anything else."""
    return "engines" if str(value or "").strip().lower() == "engines" else "tower"


def carrier_decks(kind, end="tower"):
    """How far right of the middle each deck is, pads 1-16's first: a squadron carrier has two, side by side."""
    return () if kind not in CARRIERS else (0,) if kind != "squadron" else (26, -26) if carrier_end(end) == "engines" else (-26, 26)


def carrier_boxes(kind, end="tower"):
    """The pads' boxes [x, y, w, h], pad 1 first: each deck has 8 large, 4 medium and 4 small. The plugin's, which has the
    engines nearest; with the tower nearest they're half a turn round."""
    small = (-24, 14, 20, -18) if kind == "fleet" else (-24, -18, 14, 20)
    out = []
    for xo in carrier_decks(kind, "engines"):
        out += [[x + xo, y, 10, 16] for y in (22, 2, -18, -38) for x in (-12, 2)]
        out += [[x + xo, y, 7, 11] for x in (-22, 15) for y in (25, 10)]
        out += [[x + xo, 0, 4, 6] for x in small]
    return out if carrier_end(end) == "engines" else [[-x - w, -y - h, w, h] for x, y, w, h in out]


def carrier_place(kind, n, end="tower"):
    """Where carrier pad n is with that end nearest you: (how far along, which side, the side in a sentence, the side in a
    word or two), as ("second row in", "on your right", "on your right", "right") or, out on the side decks, ("first medium
    pad", "on your far right", "on your far right", "far right"). A squadron carrier's deck comes first: ("second row in",
    "left deck, right side", "on the left deck, right side", "left deck, right"). None for a pad the layout has not."""
    boxes = carrier_boxes(kind, end)
    if not isinstance(n, int) or isinstance(n, bool) or not 1 <= n <= len(boxes):
        return None
    deck, spot = divmod(n - 1, 16)
    x, y, w, _h = boxes[n - 1]
    at = carrier_decks(kind, end)[deck]
    across = x + w / 2 - at
    if spot < 8:
        row = spot // 2
        along = f"{CARRIER_ROWS[row if carrier_end(end) == 'engines' else 3 - row]} row in"
    elif spot < 12:
        beside = boxes[deck * 16 + (spot ^ 1)]   # the other one on that side deck
        along = f"{'first' if y > beside[1] else 'second'} medium pad"
    else:
        along = f"{'outer' if abs(across) > 20 else 'inner'} small pad"
    side = f"{'far ' if spot >= 8 else ''}{'left' if across < 0 else 'right'}"
    if kind != "squadron":
        return along, f"on your {side}", f"on your {side}", side
    brief = f"{'left' if at < 0 else 'right'} deck, {side}"
    words = brief if spot >= 8 else f"{brief} side"
    return along, words, f"on the {words}", brief


# What each end is called: nearest you, the same in brief, in a sentence, and to come in from. Nobody has said which end of
# a colonisation ship has what, so there it's by the pads.
END_WORDS = {"tower": ("tower", "tower", "the tower", "tower end"), "engines": ("engines", "engines", "the engines", "engine end")}
END_PADS = {"tower": ("pads 7 and 8", "pads 7, 8", "pads 7 and 8", "other end"), "engines": ("pads 1 and 2", "pads 1, 2", "pads 1 and 2", "other end")}


# ---- the words and what the drawings need ----

def where(kind, n, lights="right", end="tower"):
    """Pad n at a station of this layout, or None (no layout, or no such pad). ``lights``: the side the slot's green lights
    are on as you fly in. ``end``: the end of a carrier that's nearest you. {words (shown: "at the back · up on your right"),
    way and note (what that goes by, in two short lines), less (the same two where there's no room), about (in a sentence),
    say (aloud: the one side, never the other), map (what the diagrams draw)}, and for a carrier other (the far end nearest, and where the pad is then)."""
    if kind == "starport":
        lights = lights_side(lights)
        spot = starport_pad(n, lights)
        if not spot:
            return None
        depth, side = DEPTH_WORDS[spot[1]], side_words(spot[0])
        # The colour it's on is the same whichever way up you go in. Straight above or below there's none.
        across = SECTORS[spot[0]][0]
        lit = f"on the {'green' if (across > 0) == (lights == 'right') else 'red'} side" if abs(across) > 0.3 else f"with the green lights on your {lights}"
        return {"words": f"{depth} · {side}", "way": "in through the slot", "note": f"green lights on your {lights}",
                "less": ["through the slot", f"green lights {lights}"],
                "about": f"In through the slot, green lights on your {lights}",
                "say": f"{depth}, {side}, {lit}",
                "map": {"kind": kind, "pad": n, "pads": starport_pads(lights), "lights": lights}}
    if kind in CARRIERS:
        end = carrier_end(end)
        far = ENDS[1 - ENDS.index(end)]
        place, other = carrier_place(kind, n, end), carrier_place(kind, n, far)
        if not place:
            return None
        along, side, said, _brief = place
        called = END_PADS if kind == "colonisation" else END_WORDS
        turn = 1 if end == "engines" else -1
        return {"words": f"{along} · {side}", "way": f"{called[end][0]} nearest you", "note": f"{called[far][0]} nearest: {other[1]}",
                "less": [f"{called[end][1]} nearest", f"{called[far][3]}: {other[3]}"],
                "about": f"{called[end][0].capitalize()} nearest you. With {called[far][2]} nearest, it's {other[2]}, {other[0]}",
                "other": [f"{called[far][0]} nearest", f"{other[1]}, {other[0]}"],
                "say": f"{said}, {along}, with {called[end][2]} nearest you",
                "map": {"kind": kind, "pad": n, "end": end, "pads": carrier_boxes(kind, end), "decks": list(carrier_decks(kind, end)),
                        "outline": [[x * turn, y * turn] for x, y in CARRIER_OUTLINE]}}
    return None


# ---- stations out in space with no plan (5.8.8): outposts, megaships, construction depots ----

# Nobody has published where their pads are, and in space the game never says where you are, so they can't be learnt by
# landing either (surface stations' pads are: core/surface_pads.py). The journal does say how many pads of each size
# there are (DockingRequested's LandingPads), and an orbital outpost numbers its small pads first and its one medium
# pad last: every grant to a medium ship in 20 outpost dockings (Dec 2026) was the highest number.
SPACE_TYPES = {"outpost": "outpost", "megaship": "megaship", "spaceconstructiondepot": "construction depot"}
SIZES = ("small", "medium", "large")


def in_space(station_type):
    """True for a station out in space with no plan here: an outpost, a megaship, a construction depot."""
    return str(station_type or "").lower() in SPACE_TYPES


def pad_counts(landing_pads):
    """(small, medium, large) from the journal's LandingPads, or None."""
    if not isinstance(landing_pads, dict):
        return None
    try:
        counts = tuple(max(0, int(landing_pads.get(size.title()) or 0)) for size in SIZES)
    except (TypeError, ValueError):
        return None
    return counts if any(counts) else None


def outpost_sizes(counts):
    """Each pad's size at an orbital outpost, pad 1 first; None without its counts, or with a large pad (an outpost
    has none, so the order would be a guess)."""
    if not counts or counts[2] or sum(counts) > 12:
        return None
    return [size for size, count in zip(SIZES, counts) for _ in range(count)]


def plain(station_type, landing_pads, n):
    """Pad n at a station out in space with no plan. An outpost: which size it is and how it stands among the rest
    ({words, say, map: {kind "outpost", pad, sizes}}); a megaship or construction depot: how many pads of each size it
    has ({words}). None when it isn't one of them or its pads aren't known."""
    typ = str(station_type or "").lower()
    counts = pad_counts(landing_pads)
    if typ not in SPACE_TYPES or not counts or not isinstance(n, int) or isinstance(n, bool) or n < 1:
        return None
    sizes = outpost_sizes(counts) if typ == "outpost" else None
    if not sizes or n > len(sizes):
        total = sum(counts)
        each = ", ".join(f"{count} {size}" for size, count in zip(SIZES, counts) if count)
        return {"words": f"{SPACE_TYPES[typ]} · {total} pad{'s' if total != 1 else ''}: {each}"}
    size = sizes[n - 1]
    same = sizes.count(size)
    if size == max(sizes, key=SIZES.index) and same == 1:
        detail, say = "the biggest pad here", f"the {size} pad, the biggest one here"
    elif same == 1:
        detail = say = f"the only {size} pad"
    else:
        detail, say = f"one of {same} {size} pads", f"one of the {same} {size} pads"
    return {"words": f"{size} · {detail}", "say": say, "map": {"kind": "outpost", "pad": n, "sizes": sizes}}
