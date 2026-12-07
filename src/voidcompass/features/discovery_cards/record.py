"""Your Discovery Cards (5.8.8), from the journal: one reader for live play, the
startup catch-up and the history import, so all three agree.

Each kind of thing has one card (catalog.py) and each time you find one is a
copy of it. A card keeps how many copies you have, the first, the best and the
last few. Best: holo (your own first discovery) before MAPPED (your own map)
before FIRST FOOTFALL (your own), then what it pays, then the earliest.

A body is counted once, however often it's scanned; the bodies you scanned
are remembered for good ({SystemAddress: [BodyID]}, your own first
discoveries as ~BodyID), so the life and the phenomena on a world you found
first are holo too. A world mapped or walked on after its scan upgrades its
copy (the last bodies scanned are kept for that).

Events are read once, as in Ship Biographies: the book keeps the newest
journal second it has read and how many events of that second.

Each copy keeps how far from Sol it was found (``d``, light years) and each
card adds up what its copies paid, its holo copies and the farthest one. A
region card gets a copy each time you cross into that region.

``observe`` returns what's news: ("card_new" | "card_rare" | "card_set", fields).
"""
from __future__ import annotations

import math

from voidcompass.core.discovery import beacon_read, footfall_open, new_ground, our_first, unclaimed
from voidcompass.exploration.system_table import carto_value
from voidcompass.features.discovery_cards import catalog
from voidcompass.features.ship_history.record import epoch, is_ship

BOOK_VERSION = 3            # 2 (5.8.8 rework): distances, totals, the regions set; 3: screenshots. An older book is read again
RECENT_COPIES = 5           # copies kept on a card besides its first and best
RECENT_BODIES = 800         # bodies scanned lately, for a map or a first footfall after the scan
CODEX_KEPT = 6000           # Codex finds already counted (each thing at each place once)
NEW_KEPT = 120              # cards marked NEW on the page until it's opened
SHIP_IDS_KEPT = 60
SHOTS_KEPT = 3000           # your screenshots: [when, system, body, file]
# "Another one" is news only for these sets (a landmark visited again, or a second hull of a kind, isn't).
RARE_AGAIN = frozenset(("stars", "worlds", "rings", "life", "phenomena"))
PRISTINE = "PristineResources"


def _num(value, default=0.0):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return number if math.isfinite(number) else default


def _int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def score(copy):
    """How good a copy is: holo, then mapped, then first footfall; then what it pays; then the earliest."""
    copy = copy or {}
    return (4 * bool(copy.get("h")) + 2 * bool(copy.get("m")) + bool(copy.get("w")), int(copy.get("v") or 0),
            -int(copy.get("at") or 0))


def fresh_state():
    return {"cards": {}, "bodies": {}, "recent": {}, "codex": [], "hulls": {}, "hull": "", "ship": "",
            "system": "", "address": None, "pos": None, "region": "", "mark": ["", 0], "sets_done": [], "new": [],
            "gifts": [], "shots": [], "rev": 0, "v": BOOK_VERSION}


class CardBook:
    """One commander's cards. ``state`` is plain data (saved as JSON)."""

    def __init__(self, state=None, firsts=our_first, ground=new_ground):
        self.state = state if isinstance(state, dict) and "cards" in state else fresh_state()
        # A book from before the rework has no "v": it stays 1 so the feature reads it again.
        self.state.setdefault("v", 1)
        for key, value in fresh_state().items():
            self.state.setdefault(key, value)
        # How a Scan or a step outside counts as yours: live play asks EDSM and your walked bodies too;
        # the history import can't (it reads the journal's own tags).
        self.firsts = firsts
        self.ground = ground
        # Who's on watch (live play only: the history doesn't know).
        self.crew = ""
        self._codex = set(self.state["codex"])
        self._pass = ["", 0]

    @property
    def outdated(self):
        return int(self.state.get("v") or 1) < BOOK_VERSION

    # -- reading once (as Ship Biographies) ------------------------------------------------
    def fresh(self, raw):
        stamp = str(raw.get("timestamp") or "")
        if not stamp:
            return True
        mark = self.state["mark"]
        if stamp < mark[0]:
            return False
        if stamp != self._pass[0]:
            self._pass = [stamp, 0]
        self._pass[1] += 1
        if stamp == mark[0]:
            if self._pass[1] <= mark[1]:
                return False
            mark[1] = self._pass[1]
            return True
        self.state["mark"] = [stamp, self._pass[1]]
        return True

    def rewind(self):
        self._pass = ["", 0]

    def observe(self, raw):
        """Read one journal event; returns the news [(kind, fields)]."""
        if not isinstance(raw, dict) or not self.fresh(raw):
            return []
        handler = getattr(self, f"_on_{raw.get('event')}", None)
        return (handler(raw, epoch(raw.get("timestamp"))) or []) if callable(handler) else []

    # -- what you have ---------------------------------------------------------------------
    def slot(self, card_id):
        return self.state["cards"].get(card_id)

    def owned(self, set_id):
        cards = self.state["cards"]
        return sum(1 for card in catalog.set_cards(set_id) if card["id"] in cards)

    def tier(self, card):
        """A card's rarity; a ship's is how far you've flown in her kind."""
        if card["set"] == "ships":
            return catalog.ship_tier((self.state["hulls"].get(card["id"]) or {}).get("ly") or 0)
        return card["tier"]

    def _fields(self, card, slot, copy):
        set_id = card["set"]
        return {"id": card["id"], "card": card["name"], "tier": self.tier(card),
                "set": catalog.SET_TITLES[set_id].casefold(), "where": copy.get("body") or copy.get("sys") or "",
                "owned": self.owned(set_id), "total": len(catalog.set_cards(set_id)), "copies": slot["n"]}

    def _add(self, card_id, copy, variant=""):
        card = catalog.card(card_id)
        if card is None:
            return []
        cards = self.state["cards"]
        slot = cards.get(card_id)
        news = []
        if slot is None:
            slot = cards[card_id] = {"n": 0, "first": copy, "best": copy, "recent": [], "var": {}}
            new = True
        else:
            new = False
            if score(copy) > score(slot["best"]):
                slot["best"] = copy
        slot["n"] += 1
        slot["paid"] = int(slot.get("paid") or 0) + int(copy.get("v") or 0)
        if copy.get("h"):
            slot["holos"] = int(slot.get("holos") or 0) + 1
        far = slot.get("far")
        if copy.get("d") is not None and (not far or copy["d"] > far.get("d", 0)):
            slot["far"] = {"d": copy["d"], "sys": copy.get("sys") or ""}
        if variant:
            slot["var"][variant] = slot["var"].get(variant, 0) + 1
        slot["recent"].insert(0, copy)
        del slot["recent"][RECENT_COPIES:]
        self.state["rev"] += 1
        fields = self._fields(card, slot, copy)
        if new:
            marks = self.state["new"]
            if card_id in marks:            # a mark kept from an older book, found again
                marks.remove(card_id)
            marks.append(card_id)
            del marks[:-NEW_KEPT]
            news.append(("card_new", fields))
            set_id = card["set"]
            if set_id not in self.state["sets_done"] and fields["owned"] >= fields["total"]:
                self.state["sets_done"].append(set_id)
                news.append(("card_set", fields))
        elif card["set"] in RARE_AGAIN and card["tier"] == "legendary":
            news.append(("card_rare", fields))
        return news

    def _copy(self, at, body="", address=None, body_id=None, value=0, holo=False, extra=""):
        system = str(self.state.get("system") or "")
        copy = {"at": int(at or 0), "sys": system}
        if body and str(body).casefold() != system.casefold():
            copy["body"] = str(body)
        pos = self.state.get("pos")
        if pos and (address is None or address == self.state.get("address")):
            copy["d"] = round(math.hypot(*pos), 1)
        if address is not None:
            copy["a"] = address
        if body_id is not None:
            copy["i"] = body_id
        if value:
            copy["v"] = int(value)
        if holo:
            copy["h"] = 1
        if extra:
            copy["x"] = str(extra)
        if self.state.get("ship"):
            copy["ship"] = self.state["ship"]
        if self.crew:
            copy["crew"] = self.crew
        return copy

    # -- bodies: counted once, your own firsts remembered ----------------------------------
    def _seen(self, address, body_id):
        ids = self.state["bodies"].get(str(address))
        return bool(ids) and (body_id in ids or ~body_id in ids)

    def _remember(self, address, body_id, first):
        self.state["bodies"].setdefault(str(address), []).append(~body_id if first else body_id)

    def first_here(self, address, body_id):
        """The body was your own first discovery."""
        body_id = _int(body_id)
        return body_id is not None and ~body_id in (self.state["bodies"].get(str(address)) or ())

    def _recent(self, address, body_id, card_id, copy, mapped_value, footfall):
        recent = self.state["recent"]
        recent[f"{address}:{body_id}"] = {"c": card_id, "copy": copy, "vm": int(mapped_value or 0),
                                          "fo": 1 if footfall else 0}
        if len(recent) > RECENT_BODIES:
            for key in list(recent)[: len(recent) - RECENT_BODIES]:
                del recent[key]

    def _recent_entry(self, address, body_id):
        return self.state["recent"].get(f"{address}:{_int(body_id)}") if address is not None else None

    def body_name(self, address, body_id):
        entry = self._recent_entry(address, body_id)
        return ((entry or {}).get("copy") or {}).get("body") or ""

    def _upgrade(self, entry, **changes):
        """A world mapped or walked on after its scan: its copy (wherever the card keeps it) gets the stamp."""
        copy = entry["copy"]
        before = int(copy.get("v") or 0)
        if changes.get("m") and entry.get("vm"):
            changes["v"] = entry["vm"]
        copy.update(changes)
        slot = self.slot(entry["c"])
        if slot is None:
            return
        if "v" in changes:
            slot["paid"] = int(slot.get("paid") or 0) + int(changes["v"]) - before
        same = (copy.get("a"), copy.get("i"), copy.get("at"))
        for stored in (slot["first"], slot["best"], *slot["recent"]):
            if stored is not copy and (stored.get("a"), stored.get("i"), stored.get("at")) == same:
                stored.update(changes)
        if score(copy) > score(slot["best"]):
            slot["best"] = copy
        self.state["rev"] += 1

    # -- your ships ------------------------------------------------------------------------
    def _board(self, symbol, ship_id, name, at):
        if not is_ship(symbol):
            return []
        card_id = catalog.ship_card(symbol)
        if card_id is None:
            return []
        hull = self.state["hulls"].setdefault(card_id, {"ly": 0.0, "ids": []})
        name = str(name or "").strip()
        self.state["hull"] = card_id
        self.state["ship"] = name or catalog.card(card_id)["name"]
        key = str(ship_id) if ship_id is not None else ""
        if key:
            if key in hull["ids"]:
                return []
            hull["ids"].append(key)
            del hull["ids"][:-SHIP_IDS_KEPT]
        elif card_id in self.state["cards"]:
            return []
        return self._add(card_id, self._copy(at, extra=name))

    def _on_LoadGame(self, raw, at):
        return self._board(raw.get("Ship"), raw.get("ShipID"), raw.get("ShipName"), at)

    def _on_Loadout(self, raw, at):
        return self._board(raw.get("Ship"), raw.get("ShipID"), raw.get("ShipName"), at)

    def _on_ShipyardSwap(self, raw, at):
        return self._board(raw.get("ShipType"), raw.get("ShipID"), "", at)

    def _on_ShipyardNew(self, raw, at):
        return self._board(raw.get("ShipType"), raw.get("NewShipID"), "", at)

    # -- places ----------------------------------------------------------------------------
    def _arrive(self, raw):
        if raw.get("StarSystem"):
            self.state["system"] = str(raw["StarSystem"])
        if raw.get("SystemAddress") is not None:
            self.state["address"] = raw["SystemAddress"]
        pos = raw.get("StarPos")
        if isinstance(pos, (list, tuple)) and len(pos) >= 3:
            self.state["pos"] = [round(_num(value), 2) for value in pos[:3]]
        else:
            self.state["pos"] = None

    def _region(self, at, only_new=False):
        """Crossing into a region: a copy of its card (where a session starts counts only the first time)."""
        pos = self.state.get("pos")
        card_id = catalog.region_card(pos[0], pos[2]) if pos else None
        if not card_id or card_id == self.state.get("region"):
            return []
        self.state["region"] = card_id
        if only_new and card_id in self.state["cards"]:
            return []
        return self._add(card_id, self._copy(at))

    def _landmark(self, at, system="", station="", only_new=False):
        card_id = catalog.landmark(station=station) if station else catalog.landmark(system=system)
        if not card_id or (only_new and card_id in self.state["cards"]):
            return []
        return self._add(card_id, self._copy(at, body=station))

    def _on_FSDJump(self, raw, at):
        self._arrive(raw)
        if not raw.get("Taxi") and not raw.get("Multicrew"):
            hull = self.state["hulls"].get(self.state.get("hull"))
            if hull is not None:
                before = catalog.ship_tier(hull["ly"])
                hull["ly"] = round(hull["ly"] + _num(raw.get("JumpDist")), 2)
                if catalog.ship_tier(hull["ly"]) != before:
                    self.state["rev"] += 1
        return self._region(at) + self._landmark(at, raw.get("StarSystem"))

    def _on_CarrierJump(self, raw, at):
        self._arrive(raw)
        return self._region(at) + self._landmark(at, raw.get("StarSystem"))

    def _on_Location(self, raw, at):
        # Where a session starts isn't a visit: a landmark or a region counts from here only the first time.
        self._arrive(raw)
        return self._region(at, only_new=True) + self._landmark(at, raw.get("StarSystem"), only_new=True)

    def _on_Docked(self, raw, at):
        if raw.get("StarSystem"):
            self.state["system"] = str(raw["StarSystem"])
        return self._landmark(at, station=str(raw.get("StationName") or ""))

    # -- discoveries -----------------------------------------------------------------------
    def _on_Scan(self, raw, at):
        star_type, planet_class = raw.get("StarType"), raw.get("PlanetClass")
        if beacon_read(raw) or not (star_type or planet_class):
            return []
        address, body_id = raw.get("SystemAddress"), _int(raw.get("BodyID"))
        first = bool(unclaimed(raw) and self.firsts(raw))
        if address is not None and body_id is not None:
            if self._seen(address, body_id):
                return []
            self._remember(address, body_id, first)
        if raw.get("StarSystem"):
            self.state["system"] = str(raw["StarSystem"])
        body = str(raw.get("BodyName") or "")
        news = []
        if star_type:
            card_id = catalog.star_card(star_type)
            value = mapped_value = catalog.star_value(star_type, raw.get("StellarMass"))
        else:
            card_id = catalog.world_card(planet_class, raw.get("TerraformState"))
            record = {"type": "Planet", "subtype": planet_class, "mass": raw.get("MassEM"),
                      "terraformable": str(raw.get("TerraformState") or "") in catalog.TERRAFORMABLE}
            value, mapped_value = carto_value(record, mapped=False), carto_value(record, mapped=True)
        if card_id:
            copy = self._copy(at, body, address, body_id, value, first)
            news += self._add(card_id, copy)
            if address is not None and body_id is not None:
                self._recent(address, body_id, card_id, copy, mapped_value, footfall_open(raw))
        pristine = "pristine" if str(raw.get("ReserveLevel") or "") == PRISTINE else ""
        for ring in raw.get("Rings") or ():
            if not isinstance(ring, dict):
                continue
            ring_id = catalog.ring_card(ring.get("RingClass"), ring.get("Name"))
            if ring_id:
                news += self._add(ring_id, self._copy(at, str(ring.get("Name") or body), address, body_id, 0, first,
                                                      pristine))
        return news

    def _on_SAAScanComplete(self, raw, at):
        # Your own map: MAPPED on the world's copy, at what a mapped world pays.
        entry = self._recent_entry(raw.get("SystemAddress"), raw.get("BodyID"))
        if entry is not None and not entry["copy"].get("m"):
            self._upgrade(entry, m=1)
        return []

    def _on_Disembark(self, raw, at):
        if raw.get("SRV") or not raw.get("OnPlanet") or not self.ground(raw):
            return []
        entry = self._recent_entry(raw.get("SystemAddress"), raw.get("BodyID"))
        if entry is not None and entry.get("fo") and not entry["copy"].get("w"):
            self._upgrade(entry, w=1)
        return []

    def _on_ScanOrganic(self, raw, at):
        if str(raw.get("ScanType") or "") != "Analyse":
            return []
        found = catalog.codex_card(name=raw.get("Variant"), species=raw.get("Species_Localised"))
        if not found:
            return []
        card_id, colour, _how = found
        if not colour:
            colour = str(raw.get("Variant_Localised") or "").partition(" - ")[2]
        address, body_id = raw.get("SystemAddress"), _int(raw.get("Body"))
        card = catalog.card(card_id) or {}
        copy = self._copy(at, self.body_name(address, body_id), address, body_id, card.get("value") or 0,
                          self.first_here(address, body_id), colour)
        return self._add(card_id, copy, variant=colour)

    def _on_CodexEntry(self, raw, at):
        found = catalog.codex_card(entry_id=raw.get("EntryID"), name=raw.get("Name"))
        if not found or found[2] != "codex":
            return []           # a species you can sample counts when you've sampled it
        card_id, variant, _how = found
        address, body_id = raw.get("SystemAddress"), _int(raw.get("BodyID"))
        key = f"{raw.get('EntryID') or raw.get('Name')}:{address}:{'' if body_id is None else body_id}"
        if key in self._codex:
            return []
        self._codex.add(key)
        kept = self.state["codex"]
        kept.append(key)
        if len(kept) > CODEX_KEPT:
            for old in kept[: len(kept) - CODEX_KEPT]:
                self._codex.discard(old)
            del kept[: len(kept) - CODEX_KEPT]
        if raw.get("System"):
            self.state["system"] = str(raw["System"])
        # Out in space (a cloud, a wreck): holo when the system's main star was your own first discovery.
        holo = self.first_here(address, 0 if body_id is None else body_id)
        copy = self._copy(at, self.body_name(address, body_id), address, body_id, _int(raw.get("VoucherAmount")) or 0,
                          holo, variant)
        return self._add(card_id, copy, variant=variant)

    def _on_Screenshot(self, raw, at):
        file = str(raw.get("Filename") or "").replace("\\", "/").rsplit("/", 1)[-1]
        if not file:
            return []
        shots = self.state["shots"]
        shots.append([int(at or 0), str(raw.get("System") or self.state.get("system") or ""), str(raw.get("Body") or ""),
                      file])
        del shots[:-SHOTS_KEPT]
        self.state["rev"] += 1
        return []
