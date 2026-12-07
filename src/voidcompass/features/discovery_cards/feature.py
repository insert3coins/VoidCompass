"""Discovery Cards (5.8.8): everything you find becomes a card in a binder.

The book (record.py) is one reader for live play, the startup catch-up and the
history import (importer.py), which reads every journal once per commander, in
the background, on a copy: live events wait for it and are read after, each
exactly once. Kept per commander in discovery_cards.json.

The Discovery Cards page shows the binder (/api/data/cards: each set with its
lore and tier progress) and one card at a time (/api/data/cards-one: its face
line, codex entry, facts, where to look and your record), with the galaxy's
regions for the Regions set's pictures (/api/data/cards-regions). A new card is
a notice on screen (Settings: the page's NOTICES switch), a line in the Event
Feed and a word from whoever is on watch; so is a set completed. TALK ("tell
me about my Earth-like world card"), stream chat's !ask, and the Local API
(/api/v1/cards) read it too. A card can be saved as a picture, copied, or given
to another commander as a gift code (no server: the code is the card).

Real pictures (pictures.py): a life or phenomenon card can show Canonn's Codex
picture of it (a commander's screenshot, credited on the card), and any card
but a ship or a region your own screenshot from where you found it. The page's
PICTURE switch says which comes first, or the painted art only. Each is fetched
once, when a card that shows it is on screen, one at a time in the background,
and kept shrunk in the cache folder (/api/data/cards-picture?key=&size=).

A book from before the 5.8.8 rework (record.BOOK_VERSION) is read again from
the journals; its gifts and NEW marks are kept.
"""
from __future__ import annotations

import base64
import copy
import hashlib
import io
import json
import logging
import os
import re
import secrets
import threading
import time
import zlib
from functools import lru_cache

from voidcompass.features.base import Feature
from voidcompass.features.discovery_cards import catalog, lore, pictures
from voidcompass.features.discovery_cards.importer import WANTED
from voidcompass.features.discovery_cards.record import CardBook

SAVE_AFTER_MS = 15_000
NOTICES = ("all", "rare", "off")
RECENT_PULLS = 12
GIFT_PREFIX = "VCCARD1-"
GIFT_MAX_CHARS = 1200
GIFTS_KEPT = 300
PICTURE_FOLDER = "Discovery Cards"
PICTURE_MAX_CHARS = 8_000_000
_BAD_FILE = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
PICTURE_RETRY_S = 3600      # a picture that couldn't be had is tried again after this
PICTURE_QUEUE_MAX = 60
PICTURE_SOURCES_MAX = 6000


def _spoken(text):
    return " ".join(re.sub(r"[?!.,;:'\"]+", " ", str(text or "").casefold()).split())


def _clean(value, limit):
    return " ".join(str(value or "").split())[:limit]


def _flag(value):
    return 1 if value in (1, True, "1") else 0


def _when(at):
    return time.strftime("%d %b %Y", time.localtime(at)).lstrip("0") if at else ""


# Ships as commanders say them (besides their names).
_SHIP_SAID = {"anaconda": "conda", "fer-de-lance": "fdl", "diamondback-explorer": "dbx", "diamondback-scout": "dbs",
              "federal-corvette": "corvette", "imperial-cutter": "cutter", "federal-dropship": "dropship",
              "federal-gunship": "gunship", "federal-assault-ship": "assault ship", "imperial-courier": "courier",
              "alliance-chieftain": "chieftain", "alliance-challenger": "challenger", "alliance-crusader": "crusader",
              "beluga-liner": "beluga", "krait-phantom": "phantom", "lynx-highliner": "highliner"}
_NUMBERS = {"one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7", "eight": "8",
            "nine": "9", "ten": "10", "eleven": "11", "ii": "2", "iii": "3", "iv": "4", "v": "5", "i": "1"}


def _plain(text):
    """Words as TALK hears them: no punctuation, numbers as digits, "mk" as "mark"."""
    words = re.sub(r"[^a-z0-9 ]+", " ", str(text or "").casefold().replace("'s", "s").replace("&", " and ")).split()
    return " ".join("mark" if word == "mk" else _NUMBERS.get(word, word) for word in words)


@lru_cache(maxsize=1)
def _talk_names():
    """[(the words of a card's name as said, card id)], longest first."""
    named = {}
    for card in catalog.catalogue()["cards"].values():
        name = card["name"]
        forms = {name, re.sub(r"\s*\([^)]*\)", "", name)}
        inner = re.findall(r"\(([^)]*)\)", name)
        if card["set"] == "stars" and inner:
            code = str(card.get("code") or "")
            if name.startswith("White dwarf"):
                forms = {name, f"white dwarf {inner[0]}", f"{inner[0]} white dwarf"} | ({"white dwarf"} if code == "D" else set())
            else:
                forms |= {f"{code} type star", f"{code} class star", f"class {code} star"}
                if code == "A":
                    forms.discard("A star")
        if card["set"] == "ships":
            key = card["id"].split(":", 1)[1]
            forms |= {_SHIP_SAID[key]} if key in _SHIP_SAID else set()
            if name.startswith("Type-"):
                forms.add(name.split()[0])
        for form in forms:
            words = _plain(form)
            if len(words) >= 3:
                named.setdefault(words, card["id"])
    return sorted(named.items(), key=lambda pair: -len(pair[0]))


def named_card(question):
    """The card a question names ("tell me about my Earth-like world card"), or None."""
    heard = f" {_plain(question)} "
    return next((card_id for words, card_id in _talk_names() if f" {words} " in heard), None)


@lru_cache(maxsize=1)
def regions_grid():
    """The galaxy's regions as the card pictures draw them: a square of cells (one character each, "0" + region id),
    rows from the south (Z0) and columns from the west (X0), each cell ``cell`` light years across; ``names`` in id
    order (the first is region 1)."""
    from voidcompass.exploration.galactic_regions import SOURCE_SCALE, X0, Z0, _sampled_grid, region_names
    step = 8
    size, grid = _sampled_grid(step)
    return {"size": size, "cells": "".join(chr(48 + int(value)) for row in grid for value in row),
            "x0": X0, "z0": Z0, "cell": SOURCE_SCALE * step, "names": list(region_names())}


class DiscoveryCardsFeature(Feature):
    id = "cards"
    title = "Discovery Cards"
    page = "cards"
    events = WANTED
    replay = True               # the catch-up is history too (each event is read once)
    data_prefix = "cards"
    settings = {"cards_notices": "all", "cards_pictures": "codex"}
    cache_folder = None         # None: <app folder>/cache/card-pictures

    def __init__(self, core):
        super().__init__(core)
        self.book = CardBook()
        self.lock = threading.RLock()
        self.path = None
        self.importing = False
        self.imported_for = None
        self.queued = []
        self.progress = {"running": False, "done": 0, "total": 0}
        self.nearest = {}
        self.nearest_rev = 0
        self.message = {"text": "", "at": 0}
        self._save_job = None
        self._generation = 0
        self.pictures_rev = 0
        self._cache = None
        self._pic_lock = threading.Lock()
        self._pic_sources = {}      # key: ("codex", url) | ("shot", file, system, at)
        self._pic_queue = []
        self._pic_failed = {}
        self._pic_busy = False
        self._shots_at = None
        self._shots_by = ({}, {})
        self._codex_table = None    # from Canonn's newest list, once it's been fetched
        self._ref_checked = 0

    # -- the book on disk -------------------------------------------------------------------
    def _load(self, profile=None):
        self.path = self.core.profile_file("discovery_cards.json", profile)
        state = None
        try:
            with open(self.path, encoding="utf-8") as handle:
                state = json.load(handle)
        except (OSError, ValueError):
            state = None
        book, imported_for = CardBook(state), (state or {}).get("imported_for")
        if state is not None and book.outdated:
            # From before the rework: read it all again (gifts and NEW marks kept; the page redraws).
            fresh = CardBook()
            fresh.state["gifts"] = list(book.state.get("gifts") or [])
            fresh.state["new"] = [card_id for card_id in book.state.get("new") or () if catalog.card(card_id)]
            fresh.state["rev"] = int(book.state.get("rev") or 0) + 1
            book, imported_for = fresh, None
            logging.info("Discovery Cards: an older book; it's read again from the journals")
        with self.lock:
            self.book = book
            self.imported_for = imported_for
            self.nearest = {}
            self._shots_at = None

    def save(self):
        self._save_job = None
        if not self.path:
            return
        with self.lock:
            state = copy.deepcopy(self.book.state)
        state["imported_for"] = self.imported_for
        try:
            folder = os.path.dirname(self.path)
            if folder:
                os.makedirs(folder, exist_ok=True)
            with open(self.path + ".part", "w", encoding="utf-8") as handle:
                json.dump(state, handle, separators=(",", ":"))
            os.replace(self.path + ".part", self.path)
        except OSError as exc:
            logging.warning("Discovery Cards not saved: %s", exc)

    def _save_soon(self):
        if self._save_job is None:
            self._save_job = self.core.later(SAVE_AFTER_MS, self.save) or None
            if self._save_job is None:
                self.save()

    # -- lifecycle --------------------------------------------------------------------------
    def start(self):
        self._load()

    def ready(self):
        self._import_if_needed()

    def profile_changed(self, profile):
        self.save()
        self._generation += 1
        self.importing, self.queued = False, []
        self._load(profile)
        self._import_if_needed()

    def stop(self):
        self._generation += 1
        if self._save_job is not None:
            self.core.cancel(self._save_job)
        self.save()

    # -- the history import -----------------------------------------------------------------
    def _who(self):
        commander = self.core.commander()
        return commander.get("name"), commander.get("fid")

    def _import_if_needed(self):
        name, fid = self._who()
        key = str(fid or name or "")
        if self.importing or not key or self.imported_for == key:
            return False
        folder = self.core.journal_folder()
        if not folder or not os.path.isdir(folder):
            return False
        self.importing = True
        generation = self._generation
        with self.lock:
            working = CardBook(copy.deepcopy(self.book.state))
        self.progress = {"running": True, "done": 0, "total": 0}

        def progress(done, total):
            self.progress = {"running": True, "done": done, "total": total}

        def work():
            from voidcompass.features.discovery_cards.importer import import_journals
            try:
                import_journals(working, folder, name, fid,
                                should_stop=lambda: generation != self._generation or self.core.closing, progress=progress)
                failed = None
            except Exception as exc:
                logging.exception("Discovery Cards import failed")
                failed = exc
            self.core.post(lambda: self._imported(generation, working, key, failed), key="discovery-cards-import")

        threading.Thread(target=work, name="discovery-cards-import", daemon=True).start()
        return True

    def _imported(self, generation, working, key, failed):
        if generation != self._generation:
            return
        self.importing = False
        self.progress = {"running": False, "done": self.progress.get("total", 0), "total": self.progress.get("total", 0)}
        if failed is None:
            with self.lock:
                before = len(self.book.state["cards"])
                marked = set(self.book.state["new"])
                working.rewind()
                # Your history isn't a pull: only cards found as you play are marked NEW.
                working.state["new"] = [card_id for card_id in working.state["new"] if card_id in marked]
                self.book = working
                self._shots_at = None
                self.imported_for = key
                found = len(working.state["cards"])
            if found > before:
                self.core.feed("CARD", f"Discovery Cards: {found} cards from your journals", severity="INFO")
        queued, self.queued = self.queued, []
        for raw in queued:
            self._read(raw, live=False)
        self.save()
        self.core.publish(now=False)

    # -- the journal ------------------------------------------------------------------------
    def observe(self, event, raw):
        if self.importing:
            self.queued.append(raw)
            return
        self._read(raw, live=not self.core.catching_up)
        if event in ("Commander", "LoadGame") and not self.imported_for:
            self._import_if_needed()

    def _crew_name(self):
        try:
            from voidcompass.core import companions
            return companions.name(self.core.config)
        except Exception:
            return ""

    def _read(self, raw, live):
        with self.lock:
            rev = self.book.state["rev"]
            self.book.crew = self._crew_name() if live else ""
            try:
                news = self.book.observe(raw)
            finally:
                self.book.crew = ""
            changed = self.book.state["rev"] != rev
        if not changed:
            return
        self._save_soon()
        if live and news:
            self._announce(news)
        if self.core.viewing("cards"):
            self.core.publish(now=False)

    def _notices(self):
        value = str(self.core.config.get("cards_notices") or "all")
        return value if value in NOTICES else "all"

    def _announce(self, news):
        """A new card, another legendary one or a set completed: on screen, in the feed, and a word from the crew."""
        new = [fields for kind, fields in news if kind == "card_new"]
        done = [fields for kind, fields in news if kind == "card_set"]
        again = [fields for kind, fields in news if kind == "card_rare"]
        notices = self._notices()
        shown = [fields for fields in new if notices == "all" or (notices == "rare" and catalog.tier_index(fields["tier"]) >= 2)]
        if shown:
            title = "NEW CARD" if len(shown) == 1 else f"{len(shown)} NEW CARDS"
            text = " · ".join(f"{fields['card']} ({fields['tier']})" for fields in shown[:3])
            face = (catalog.card(shown[0].get("id")) or {}).get("text") if len(shown) == 1 else ""
            self.core.toast(title, f"{text}: {face}" if face else text, severity="success", duration=10 if face else 8)
        for fields in done:
            if notices != "off":
                self.core.toast("SET COMPLETE", f"{fields['set'].capitalize()}: all {fields['total']} cards", severity="success",
                                duration=10)
            self.core.feed("CARD", f"Set complete: {fields['set']}, all {fields['total']} cards", severity="INFO")
        for fields in new:
            self.core.feed("CARD", f"New card: {fields['card']} ({fields['tier']}), {fields['set']} "
                                   f"{fields['owned']}/{fields['total']}", severity="INFO")
        for fields in again:
            self.core.feed("CARD", f"Another {fields['card']}: {fields['copies']} now", severity="INFO")
        if done:
            kind, fields = "card_set", done[0]
        elif any(catalog.tier_index(fields["tier"]) >= 3 for fields in new):
            kind, fields = "card_new", max(new, key=lambda row: catalog.tier_index(row["tier"]))
        elif again:
            kind, fields = "card_rare", again[0]
        elif new:
            kind, fields = "card_new", max(new, key=lambda row: catalog.tier_index(row["tier"]))
        else:
            return
        self.core.say(kind, {key: value for key, value in fields.items() if key != "id"})
        self.core.broadcast("cards", {"news": [{"kind": item_kind, **item} for item_kind, item in news]})

    # -- the page ---------------------------------------------------------------------------
    def workspace(self):
        with self.lock:
            rev, new = self.book.state["rev"], len(self.book.state["new"])
        return {"rev": rev, "new": new, "importing": dict(self.progress), "notices": self._notices(),
                "nearest_rev": self.nearest_rev, "message": dict(self.message), "pictures": self._preference(),
                "pictures_rev": self.pictures_rev}

    def _row(self, card, slot, gift, gift_copy=None):
        row = {"id": card["id"], "no": card["no"], "name": card["name"], "tier": self.book.tier(card), "art": card["art"]}
        if slot:
            best = slot["best"]
            row.update(n=slot["n"], h=_flag(best.get("h")), m=_flag(best.get("m")), w=_flag(best.get("w")))
            if card["set"] == "life" and best.get("x"):
                row["x"] = best["x"]            # painted in the colour you found it in, as on the card
        if gift:
            row["gift"] = gift
        shown = slot["best"] if slot else gift_copy
        chosen = pictures.choose(self._pics(card, shown, shots=bool(slot)), self._preference()) if shown else None
        if chosen:
            row.update(pk=chosen["key"], pr=chosen["ready"])     # the picture its slot shows (when it's here)
        return row

    def _gifts_by_card(self):
        found = {}
        for gift in self.book.state["gifts"]:
            found.setdefault(gift["card"], (gift["from"], gift.get("copy")))
        return found

    def _binder(self):
        with self.lock:
            state = self.book.state
            cards, new, gifts = state["cards"], set(state["new"]), self._gifts_by_card()
            sets, owned_all, total_all, paid_all, far = [], 0, 0, 0, None
            for set_id, title, members in catalog.catalogue()["sets"]:
                rows, tiers, paid, holo_here = [], {}, 0, 0
                for card in members:
                    slot = cards.get(card["id"])
                    giver, given = gifts.get(card["id"]) or (None, None)
                    row = self._row(card, slot, giver, given)
                    if card["id"] in new:
                        row["new"] = 1
                    rows.append(row)
                    have, of = tiers.get(row["tier"], (0, 0))
                    tiers[row["tier"]] = (have + (slot is not None), of + 1)
                    if slot:
                        paid += int(slot.get("paid") or 0)
                        holo_here += 1 if slot["best"].get("h") else 0
                        reach = slot.get("far")
                        if reach and (far is None or reach["d"] > far["d"]):
                            far = {**reach, "card": card["name"]}
                owned = sum(1 for card in members if card["id"] in cards)
                owned_all, total_all, paid_all = owned_all + owned, total_all + len(members), paid_all + paid
                sets.append({"id": set_id, "title": title, "owned": owned, "total": len(members), "cards": rows,
                             "done": set_id in state["sets_done"], "lore": lore.SET_LORE.get(set_id, ""),
                             "tiers": [[tier, *tiers[tier]] for tier in catalog.TIERS if tier in tiers],
                             "paid": paid, "holo": holo_here})
            pulls = sorted(((slot["recent"][0] if slot["recent"] else slot["first"], card_id)
                            for card_id, slot in cards.items()), key=lambda pair: -int(pair[0].get("at") or 0))
            recent = []
            for pulled, card_id in pulls[:RECENT_PULLS]:
                card = catalog.card(card_id)
                if card is not None:
                    recent.append({"id": card_id, "name": card["name"], "tier": self.book.tier(card), "at": pulled.get("at"),
                                   "where": pulled.get("body") or pulled.get("sys") or "", "h": _flag(pulled.get("h"))})
            holo = sum(1 for slot in cards.values() if slot["best"].get("h"))
            legendary = [catalog.card(card_id)["name"] for card_id in cards
                         if catalog.card(card_id) and self.book.tier(catalog.card(card_id)) == "legendary"]
            return {"rev": state["rev"], "sets": sets, "recent": recent, "importing": dict(self.progress),
                    "totals": {"owned": owned_all, "total": total_all, "holo": holo, "legendary": len(legendary),
                               "gifts": len(state["gifts"]), "paid": paid_all, "far": far}}

    def _one(self, card_id, pictures=True):
        card = catalog.card(card_id)
        if card is None:
            return None
        with self.lock:
            state = self.book.state
            slot = copy.deepcopy(state["cards"].get(card["id"]))
            gifts = [copy.deepcopy(gift) for gift in state["gifts"] if gift["card"] == card["id"]]
            hull = copy.deepcopy(state["hulls"].get(card["id"])) if card["set"] == "ships" else None
            tier = self.book.tier(card)
            new = card["id"] in state["new"]
            here = card["set"] == "regions" and state.get("region") == card["id"]
        out = {"card": {**card, "tier": tier, "set_title": catalog.SET_TITLES[card["set"]],
                        "total": len(catalog.set_cards(card["set"]))},
               "owned": slot is not None, "new": new, "gifts": gifts[-20:], "nearest": self.nearest.get(card["id"])}
        if here:
            out["here"] = True
        if slot:
            out.update(n=slot["n"], first=slot["first"], best=slot["best"], recent=slot["recent"],
                       paid=int(slot.get("paid") or 0), holos=int(slot.get("holos") or 0), far=slot.get("far"))
            if card.get("variants"):
                out["variants"] = [{"name": name, "n": slot["var"].get(name, 0)} for name in card["variants"]]
        elif card.get("variants"):
            out["variants"] = [{"name": name, "n": 0} for name in card["variants"]]
        if hull is not None:
            ly = round(hull.get("ly") or 0)
            out["hull"] = {"ly": ly, "ships": len(hull.get("ids") or ())}
            for limit, band in catalog.SHIP_BANDS:
                if ly < limit:
                    out["hull"]["next"] = {"tier": catalog.TIERS[catalog.tier_index(band) + 1], "ly": limit}
                    break
        out["postcard"] = self._postcard_for(slot) if slot and pictures else None
        if pictures:
            out["pictures"] = self._preference()
            with self.lock:
                out["pics"] = self._pics(card, None, shots=False)
                for found in ((slot["first"], slot["best"], *slot["recent"]) if slot else ()):
                    found["pics"] = self._pics(card, found)
                for gift in gifts:
                    gift["copy"]["pics"] = self._pics(card, gift["copy"], shots=False)
        return out

    def _postcard_for(self, slot):
        """A postcard you saved of the place one of the card's copies is (its best first)."""
        names = []
        for found in (slot.get("best"), slot.get("first"), *(slot.get("recent") or ())):
            for key in ("body", "sys"):
                name = _BAD_FILE.sub("", str((found or {}).get(key) or "")).strip(" .")[:80].casefold()
                if name and name not in names:
                    names.append(name)
        if not names:
            return None
        keepsakes = self.core.feature("keepsakes")
        album = getattr(keepsakes, "postcard_album", None)
        if not callable(album):
            return None
        try:
            rows = album().rows()
        except Exception:
            logging.debug("Discovery Cards: postcards not read", exc_info=True)
            return None
        titles = {str(row.get("title") or "").casefold(): row for row in rows}
        for name in names:
            row = titles.get(name)
            if row:
                return {"id": row["id"], "title": row["title"]}
        return None

    def data(self, name, query):
        """/api/data/cards (the binder), /api/data/cards-one?id= (one card, all of it), /api/data/cards-regions."""
        if name == "cards":
            return self._binder()
        if name == "cards-regions":
            return regions_grid()
        if name == "cards-one":
            one = self._one(str((query or {}).get("id") or ""))
            if one is not None:
                one["cmdr"] = _clean(self.core.commander().get("name"), 40)
            return one
        if name == "cards-picture":
            data = self._picture_cache().read(str((query or {}).get("key") or ""), str((query or {}).get("size") or ""))
            return ("image/jpeg", data) if data else None
        return None

    def command(self, operation, payload):
        payload = payload if isinstance(payload, dict) else {}
        if operation == "seen":
            ids = payload.get("ids")
            with self.lock:
                marks = self.book.state["new"]
                kept = [card_id for card_id in marks if isinstance(ids, list) and card_id not in ids]
                if kept == marks:
                    return True
                marks[:] = kept
                self.book.state["rev"] += 1
            self._save_soon()
            return True
        if operation == "notices":
            value = str(payload.get("value") or "")
            if value not in NOTICES:
                return False
            self.core.config["cards_notices"] = value
            self.core.save()
            return True
        if operation == "pictures":
            value = str(payload.get("value") or "")
            if value not in pictures.PREFERENCES:
                return False
            self.core.config["cards_pictures"] = value
            self.core.save()
            if value == "painted":
                with self._pic_lock:
                    self._pic_queue.clear()
            self.pictures_rev += 1
            self.core.publish(now=True)
            return True
        if operation == "picture":
            return self._want_picture(str(payload.get("key") or ""))
        if operation == "find_nearest":
            return self._find_nearest(str(payload.get("id") or ""))
        if operation == "copy_text":
            text = _clean(payload.get("text"), 120)
            return bool(text) and self.core.copy(text, f"Copied: {text}")
        if operation == "gift_copy":
            code = self.gift_code(str(payload.get("id") or ""))
            return bool(code) and self.core.copy(code, "Gift code copied: send it to another commander")
        if operation == "gift_accept":
            done, text = self.accept_gift(payload.get("code"))
            self._say_back(text)
            return done
        if operation in ("save_picture", "copy_picture"):
            return self._picture(operation, payload)
        if operation == "open_folder":
            from voidcompass.core.platform_support import open_path
            folder = self._picture_folder()
            try:
                os.makedirs(folder, exist_ok=True)
            except OSError:
                return False
            return bool(open_path(folder))
        return False

    def _say_back(self, text):
        self.message = {"text": str(text or ""), "at": time.time()}
        self.core.publish(now=True)

    # -- the nearest one of its kind (Spansh) -----------------------------------------------
    def _find_nearest(self, card_id):
        card = catalog.card(card_id)
        if card is None or not card.get("spansh"):
            return False
        if (self.nearest.get(card_id) or {}).get("status") == "searching":
            return True
        position = self.core.position()
        if position is None:
            self._found(card_id, {"status": "failed", "detail": "Where you are isn't known yet."})
            return True
        self.nearest[card_id] = {"status": "searching"}
        self.nearest_rev += 1
        filters = card["spansh"]

        def work():
            try:
                from voidcompass.services import spansh
                body = {"filters": filters, "reference_coords": {"x": position[0], "y": position[1], "z": position[2]},
                        "sort": [{"distance": {"direction": "asc"}}], "size": 1, "page": 0}
                rows = spansh._call("POST", "bodies/search", body=body, ttl=3600).get("results") or []
                row = rows[0] if rows and isinstance(rows[0], dict) else None
                result = {"status": "none"} if row is None else {
                    "status": "found", "system": str(row.get("system_name") or ""), "body": str(row.get("name") or ""),
                    "distance": round(float(row.get("distance") or 0), 1)}
            except Exception as exc:
                logging.info("Discovery Cards: nearest %s not found (%s)", card_id, exc)
                result = {"status": "failed", "detail": "Spansh didn't answer. Try again in a while."}
            self.core.post(lambda: self._found(card_id, result), key=f"cards-nearest-{card_id}")

        threading.Thread(target=work, name="discovery-cards-nearest", daemon=True).start()
        self.core.publish(now=True)
        return True

    def _found(self, card_id, result):
        self.nearest[card_id] = {**result, "at": time.time()}
        self.nearest_rev += 1
        self.core.publish(now=True)

    # -- gifts --------------------------------------------------------------------------------
    def gift_code(self, card_id):
        """A code that carries your best copy of a card to another commander (no server: the code is the card)."""
        card = catalog.card(card_id)
        with self.lock:
            slot = self.book.state["cards"].get(card_id)
            best = dict(slot["best"]) if slot else None
        if card is None or best is None:
            return ""
        payload = {"c": card_id, "f": _clean(self.core.commander().get("name"), 40), "at": int(best.get("at") or 0),
                   "s": _clean(best.get("sys"), 60), "b": _clean(best.get("body"), 80), "h": _flag(best.get("h")),
                   "m": _flag(best.get("m")), "w": _flag(best.get("w")), "x": _clean(best.get("x"), 40),
                   "k": secrets.token_hex(3)}
        raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        text = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
        return f"{GIFT_PREFIX}{text}-{zlib.crc32(raw) & 0xFFFFFF:06X}"

    def accept_gift(self, code):
        """(done, what to say). Checked: its own checksum, a card that exists, not your own, not twice."""
        code = "".join(str(code or "").split())
        if not code.upper().startswith(GIFT_PREFIX) or len(code) > GIFT_MAX_CHARS:
            return False, "That isn't a card gift code (they start VCCARD1-)."
        body, _sep, check = code[len(GIFT_PREFIX):].rpartition("-")
        try:
            raw = base64.urlsafe_b64decode(body + "=" * (-len(body) % 4))
            payload = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return False, "That gift code is damaged: copy it again, all of it."
        if not isinstance(payload, dict) or f"{zlib.crc32(raw) & 0xFFFFFF:06X}" != check.upper():
            return False, "That gift code is damaged: copy it again, all of it."
        card = catalog.card(payload.get("c"))
        if card is None:
            return False, "That gift is a card this version doesn't know."
        giver = _clean(payload.get("f"), 40) or "another commander"
        if giver.casefold() == _clean(self.core.commander().get("name"), 40).casefold():
            return False, "That's your own gift code: send it to someone else."
        key = hashlib.sha1(code.encode("utf-8")).hexdigest()[:16]
        try:
            at = max(0, int(payload.get("at") or 0))
        except (TypeError, ValueError):
            at = 0
        gift = {"key": key, "card": card["id"], "from": giver, "got": int(time.time()),
                "copy": {"at": at, "sys": _clean(payload.get("s"), 60), "body": _clean(payload.get("b"), 80),
                         "h": _flag(payload.get("h")), "m": _flag(payload.get("m")), "w": _flag(payload.get("w")),
                         "x": _clean(payload.get("x"), 40)}}
        with self.lock:
            gifts = self.book.state["gifts"]
            if any(kept.get("key") == key for kept in gifts):
                return False, "You've already had that gift."
            gifts.append(gift)
            del gifts[:-GIFTS_KEPT]
            self.book.state["rev"] += 1
        self._save_soon()
        self.core.feed("CARD", f"A gift from CMDR {giver}: {card['name']}", severity="INFO")
        return True, f"A gift from CMDR {giver}: {card['name']}."

    # -- pictures -----------------------------------------------------------------------------
    def _picture_folder(self):
        from voidcompass.features.keepsakes.postcards import postcards_folder
        return os.path.join(postcards_folder(self.core.config), PICTURE_FOLDER)

    def _picture(self, operation, payload):
        """The card as the page drew it, face or back (a JPEG): saved as a PNG beside your postcards, or onto the clipboard."""
        card = catalog.card(payload.get("id"))
        text = str(payload.get("image") or "")
        head, _sep, data = text.partition(",")
        if card is None or not head.startswith("data:image/") or len(data) > PICTURE_MAX_CHARS:
            return False
        try:
            from PIL import Image
            with Image.open(io.BytesIO(base64.b64decode(data, validate=True))) as image:
                picture = image.convert("RGB")
        except Exception as exc:
            logging.info("Discovery Cards: picture unreadable (%s)", exc)
            return False
        if operation == "copy_picture":
            from voidcompass.services.postcard_album import copy_dib
            out = io.BytesIO()
            picture.save(out, "BMP")
            done = copy_dib(out.getvalue()[14:])   # a BMP without its file header is a DIB
            self._say_back("Card copied: paste it anywhere." if done else "The card couldn't be copied.")
            return bool(done)
        folder = self._picture_folder()
        name = _BAD_FILE.sub("", card["name"]).strip(" .") or "Card"
        back = " (back)" if payload.get("side") == "back" else ""
        path = os.path.join(folder, f"Card - {name}{back} - {time.strftime('%Y-%m-%d %H-%M-%S')}.png")
        try:
            os.makedirs(folder, exist_ok=True)
            picture.save(path, "PNG")
        except OSError as exc:
            logging.warning("Discovery Cards: picture not saved (%s)", exc)
            self._say_back("The card couldn't be saved.")
            return False
        self._say_back(f"Saved: {os.path.basename(path)}")
        self.core.feed("CARD", f"Card saved: {os.path.basename(path)}", severity="INFO")
        return True

    # -- real pictures (pictures.py) ----------------------------------------------------------
    def _preference(self):
        value = str(self.core.config.get("cards_pictures") or "codex")
        return value if value in pictures.PREFERENCES else "codex"

    def _picture_cache(self):
        if self._cache is None:
            from voidcompass.core.platform_support import application_dir
            self._cache = pictures.PictureCache(self.cache_folder or application_dir() / "cache" / "card-pictures")
        return self._cache

    def _screenshot_folder(self):
        from voidcompass.core.platform_support import default_screenshot_path
        config = self.core.config
        return str(config.get("screenshots_path") or "") or default_screenshot_path(config.get("journal_path"))

    def _shots_index(self):
        """Your screenshots by body and by system (casefolded), made again when one is added. Called under the lock."""
        shots = self.book.state.get("shots") or []
        mark = (len(shots), tuple(shots[-1]) if shots else None)
        if mark != self._shots_at:
            self._shots_at, self._shots_by = mark, pictures.index_shots(shots)
        return self._shots_by

    def _picture_state(self, key, source, **extra):
        if len(self._pic_sources) > PICTURE_SOURCES_MAX:
            self._pic_sources.clear()
        self._pic_sources[key] = source
        out = {"key": key, "ready": 1 if self._picture_cache().has(key) else 0, **extra}
        failed = self._pic_failed.get(key)
        if not out["ready"] and failed and time.time() - failed < PICTURE_RETRY_S:
            out["failed"] = 1
        return out

    def _pics(self, card, found, shots=True):
        """The real pictures a card's copy can show: Canonn's Codex picture of it (its colour's, for life) and your
        own screenshot from where it was found. Called under the lock."""
        out = {}
        found = found if isinstance(found, dict) else {}
        codex = catalog.codex_picture(card["id"], found.get("x") or "", self._codex_table)
        if codex:
            out["codex"] = self._picture_state(pictures.codex_key(codex["url"]), ("codex", codex["url"]),
                                               cmdr=codex["cmdr"], variant=codex["variant"])
        if shots and found:
            for at, system, _body, file in pictures.shot_matches(card["set"], found, *self._shots_index()):
                mine = self._picture_state(pictures.shot_key(at, file), ("shot", file, system, at), at=int(at))
                if not mine.get("failed"):
                    out["yours"] = mine
                    break
        return out

    def _want_picture(self, key):
        """The page shows a picture that isn't here yet: fetch it (one at a time, the newest asked first)."""
        if self._preference() == "painted" or not pictures.valid_key(key) or key not in self._pic_sources:
            return False
        if self._picture_cache().has(key):
            return True
        failed = self._pic_failed.get(key)
        if failed and time.time() - failed < PICTURE_RETRY_S:
            return False
        with self._pic_lock:
            if key in self._pic_queue:
                self._pic_queue.remove(key)
            self._pic_queue.append(key)
            del self._pic_queue[:-PICTURE_QUEUE_MAX]
            if self._pic_busy:
                return True
            self._pic_busy = True
        threading.Thread(target=self._fetch_pictures, name="discovery-cards-pictures", daemon=True).start()
        return True

    def _fetch_pictures(self):
        cache = self._picture_cache()
        if time.time() - self._ref_checked > pictures.REF_EVERY_S:
            self._ref_checked = time.time()
            rows = pictures.latest_ref(cache.folder)
            if rows:
                table = catalog.pictures_from(rows)
                self.core.post(lambda: self._new_codex_table(table), key="cards-codex-table")
        while True:
            with self._pic_lock:
                if not self._pic_queue or self.core.closing:
                    self._pic_busy = False
                    return
                key = self._pic_queue.pop()
            source = self._pic_sources.get(key)
            kept = False
            try:
                if source and source[0] == "codex":
                    data = pictures.download(source[1])
                    kept = bool(data) and cache.store(key, data)
                elif source and source[0] == "shot":
                    path = pictures.find_shot(self._screenshot_folder(), source[1], source[2], source[3])
                    kept = bool(path) and cache.store_file(key, path)
            except Exception as exc:        # offline, a slow answer: the painted art stays
                logging.info("Discovery Cards: a picture wasn't fetched (%s)", exc)
            self.core.post(lambda key=key, kept=kept: self._picture_done(key, kept), key=f"cards-picture-{key}")

    def _new_codex_table(self, table):
        if table != self._codex_table:
            self._codex_table = table
            self.pictures_rev += 1
            self.core.publish(now=True)

    def _picture_done(self, key, kept):
        if not kept:
            self._pic_failed[key] = time.time()
        self.pictures_rev += 1
        self.core.publish(now=True)

    # -- TALK and the Local API -------------------------------------------------------------
    def talk_lines(self, question=""):
        """TALK's answer about your cards, as lines of fact: what's missing, the rarest, the newest, or all of it."""
        text = _spoken(question)
        with self.lock:
            state = self.book.state
            cards = state["cards"]
            if not cards:
                return []
            sets = [(set_id, title, members, [card for card in members if card["id"] in cards])
                    for set_id, title, members in catalog.catalogue()["sets"]]
            owned = sum(len(have) for *_rest, have in sets)
            total = sum(len(members) for _set_id, _title, members, _have in sets)
            named = None if re.search(r"\b(missing|gaps?)\b", text) else named_card(question)
            if named:
                return self._talk_card(named)
            if re.search(r"\b(missing|need|still to (find|get)|haven'?t (got|found)|left to (find|get)|gaps?)\b", text):
                lines = []
                for set_id, title, members, have in sorted(sets, key=lambda row: len(row[2]) - len(row[3])):
                    lacking = [card for card in members if card["id"] not in cards]
                    if lacking and set_id != "ships":
                        lacking.sort(key=lambda card: (catalog.tier_index(card["tier"]), card["no"]))
                        names = ", ".join(card["name"] for card in lacking[:3])
                        more = f" and {len(lacking) - 3} more" if len(lacking) > 3 else ""
                        lines.append(f"Missing from {title}: {names}{more}")
                return lines[:5] or [f"Discovery Cards: every card, {owned} of {total}"]
            newest = max(cards, key=lambda card_id: int(cards[card_id]["first"].get("at") or 0))
            newest_card, newest_slot = catalog.card(newest), cards[newest]
            legendary = [catalog.card(card_id)["name"] for card_id in cards
                         if catalog.card(card_id) and self.book.tier(catalog.card(card_id)) == "legendary"]
            holo = sum(1 for slot in cards.values() if slot["best"].get("h"))
            lines = [f"Discovery Cards: {owned} of {total} ({round(100 * owned / max(1, total))}%), {holo} holo"]
            if re.search(r"\b(rarest|legendar\w*|best|rare)\b", text):
                return lines + [f"Legendary cards: {', '.join(legendary) if legendary else 'none yet'}"]
            if re.search(r"\b(newest|latest|last|recent)\b", text):
                return [f"Newest card: {newest_card['name']} ({self.book.tier(newest_card)}), "
                        f"{newest_slot['first'].get('body') or newest_slot['first'].get('sys')}, "
                        f"{_when(newest_slot['first'].get('at'))}"]
            lines.append("By set: " + ", ".join(f"{title} {len(have)}/{len(members)}" for _id, title, members, have in sets))
            if legendary:
                lines.append(f"Legendary cards: {', '.join(legendary[:6])}")
            lines.append(f"Newest card: {newest_card['name']} ({self.book.tier(newest_card)})")
            return lines

    def _talk_card(self, card_id):
        """One card for TALK: what it is, what it says, and your copies (or where to look). Called under the lock."""
        card = catalog.card(card_id)
        slot = self.book.state["cards"].get(card_id)
        tier = self.book.tier(card)
        lines = [f"{card['name']}: {catalog.SET_TITLES[card['set']]} card {card['no']} of "
                 f"{len(catalog.set_cards(card['set']))}, {tier}. {card['text']}", card["lore"]]
        facts = "; ".join(f"{label.capitalize().replace('Fsd', 'FSD')} {value}" for label, value in card["facts"][:4])
        if facts:
            lines.append(f"Facts: {facts}")
        if slot:
            first = slot["first"]
            said = [f"You have {slot['n']} {'copy' if slot['n'] == 1 else 'copies'}",
                    f"the first at {first.get('body') or first.get('sys') or 'an unknown place'}, {_when(first.get('at'))}"]
            if slot.get("holos"):
                said.append(f"{slot['holos']} holo (your own first discoveries)")
            if slot.get("paid"):
                said.append(f"{catalog.credits(slot['paid'])} paid in all")
            reach = slot.get("far")
            if reach and reach.get("d"):
                said.append(f"the farthest {reach['d']:,.0f} ly from Sol, at {reach.get('sys')}")
            lines.append(", ".join(said))
            if card.get("variants"):
                found = [name for name in card["variants"] if slot["var"].get(name)]
                lines.append(f"Colours found: {len(found)} of {len(card['variants'])}" + (f" ({', '.join(found)})" if found else ""))
        else:
            look = " ".join(part for part in re.split(r"(?<=\.)\s+", card["hint"]) if "FIND THE NEAREST" not in part)
            lines.append("Not in your binder yet." + (f" Where to look: {look}" if look else ""))
        return lines

    def api_cards(self, set_id=None):
        """GET /api/v1/cards (the binder: each set, its cards, the newest) and /api/v1/cards/{set} (one set, every copy)."""
        if set_id is None:
            binder = self._binder()
            for found in binder["sets"]:
                for row in found["cards"]:
                    for key in ("art", "pk", "pr"):
                        row.pop(key, None)
            return binder
        members = catalog.set_cards(str(set_id))
        if not members:
            from voidcompass.services.local_api import ApiError
            raise ApiError(404, "No such set: " + ", ".join(set_id for set_id, _title in catalog.SETS))
        out = []
        for card in members:
            one = self._one(card["id"], pictures=False) or {}
            one.pop("postcard", None)
            one.pop("nearest", None)
            one["card"] = {key: value for key, value in one.get("card", {}).items() if key not in ("art", "spansh")}
            out.append(one)
        return {"set": str(set_id), "title": catalog.SET_TITLES[str(set_id)], "cards": out}
