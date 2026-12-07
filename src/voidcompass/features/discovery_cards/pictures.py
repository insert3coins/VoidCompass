"""Real pictures on the Discovery Cards (5.8.8): Canonn's Codex pictures (commanders' own screenshots from the
game, each credited to its commander, for life and phenomena) and your own screenshots from where you found a card.

Which Codex entry has which picture comes from the Codex reference the app carries (data/codexRef.json), and
from Canonn's newest list, fetched into the cache at most once a day (latest_ref).

Each picture is shrunk once into two JPEGs in Void Compass's cache folder, one for the card (CARD_WIDTH wide) and
one for the binder's slots (THUMB_WIDTH). A picture goes by a key, a hash of where it came from, so the page only
ever asks for a key: never a path or an address.

Your screenshots are matched to a card's copies by the journal's Screenshot events: taken at the copy's body (a
ring's planet too; a system's main star goes by the system's name), or in its system for a landmark (a station's
screenshot is named after the body it's near) or a phenomenon out in space. Life and phenomena only count a screenshot from about when you found them (a world can hold several
species). Ships and regions have pictures of their own.
"""
from __future__ import annotations

import hashlib
import io
import json
import logging
import os
import re
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit

CARD_WIDTH = 960
THUMB_WIDTH = 320
MAX_BYTES = 40 * 1024 * 1024      # Canonn's animated pictures run to about 20 MB
TIMEOUT_S = 40
HOSTS = frozenset({"storage.googleapis.com"})   # where Canonn keeps its pictures: nothing else is fetched
REF_URL = "https://us-central1-canonn-api-236217.cloudfunctions.net/query/codex/ref"
REF_HOSTS = frozenset({"us-central1-canonn-api-236217.cloudfunctions.net"})
REF_EVERY_S = 24 * 3600
REF_MAX_BYTES = 8 * 1024 * 1024
REF_FILE = "codex-ref.json"
SHOT_WINDOW_S = {"life": 2 * 3600, "phenomena": 3600}
NO_SHOTS = frozenset({"ships", "regions"})
SHOT_FILE_WINDOW_S = 300           # the game's BMP is written as it's taken; its name is used again later
PREFERENCES = ("codex", "yours", "painted")
_ORDER = {"codex": ("codex", "yours"), "yours": ("yours", "codex"), "painted": ()}
_KEY = re.compile(r"^[0-9a-f]{20}$")
_RING = re.compile(r"\s+[A-Z]\s+(?:Ring|Belt)$", re.IGNORECASE)


def _key(*parts):
    return hashlib.sha1("\x1f".join(str(part) for part in parts).encode("utf-8")).hexdigest()[:20]


def codex_key(url):
    return _key("codex", url)


def shot_key(at, file):
    return _key("shot", int(at or 0), str(file or "").casefold())


def valid_key(key):
    return bool(_KEY.fullmatch(str(key or "")))


def choose(pics, preference):
    """The picture a card shows of those it has ({"codex": {...}, "yours": {...}}), by the preference (codex first,
    yours first, or none: painted), or None for the painted one."""
    for source in _ORDER.get(preference, _ORDER["codex"]):
        found = (pics or {}).get(source)
        if found and not found.get("failed"):
            return {**found, "source": source}
    return None


# -- your screenshots ----------------------------------------------------------------------------------------------
def index_shots(shots):
    """Screenshots ([at, system, body, file]) by body and by system, casefolded."""
    by_body, by_system = {}, {}
    for shot in shots or ():
        if isinstance(shot, list) and len(shot) >= 4:
            if shot[2]:
                by_body.setdefault(str(shot[2]).casefold(), []).append(shot)
            by_system.setdefault(str(shot[1]).casefold(), []).append(shot)
    return by_body, by_system


def shot_matches(card_set, copy, by_body, by_system, limit=3):
    """The screenshots ([at, system, body, file], nearest in time first) taken where a copy was found."""
    if card_set in NO_SHOTS or not isinstance(copy, dict):
        return []
    at = int(copy.get("at") or 0)
    body, system = str(copy.get("body") or ""), str(copy.get("sys") or "")
    if body and card_set != "landmarks":
        found = list(by_body.get(body.casefold(), ()))
        parent = _RING.sub("", body)
        if parent != body:
            found += by_body.get(parent.casefold(), ())
    elif card_set == "stars":
        found = list(by_body.get(system.casefold(), ()))
    else:
        found = list(by_system.get(system.casefold(), ()))
    window = SHOT_WINDOW_S.get(card_set)
    if window:
        found = [shot for shot in found if abs(int(shot[0]) - at) <= window]
    found.sort(key=lambda shot: abs(int(shot[0]) - at))
    return found[:limit]


def find_shot(folder, file, system, at):
    """The picture a Screenshot event made: the game's BMP by its name (when it's from then: the game names them
    again), the same name converted, or the converter's PNG named after the system and the time."""
    if not folder or not os.path.isdir(folder):
        return None
    name = os.path.basename(str(file or "").replace("\\", "/"))
    stem = os.path.splitext(name)[0]
    for candidate in ([name] if name else []) + ([stem + ext for ext in (".png", ".jpg", ".jpeg")] if stem else []):
        path = os.path.join(folder, candidate)
        try:
            if os.path.isfile(path) and abs(os.path.getmtime(path) - float(at)) <= SHOT_FILE_WINDOW_S:
                return path
        except (OSError, ValueError):
            continue
    from voidcompass.overlays.postcard_restore import find_picture
    return find_picture(folder, {"System": system}, float(at or 0))


# -- Canonn's pictures ---------------------------------------------------------------------------------------------
def download(url, get=None, hosts=HOSTS, limit=MAX_BYTES):
    """A Codex picture's bytes (or the list of them), from Canonn only, or None."""
    parts = urlsplit(str(url or ""))
    if parts.scheme != "https" or parts.hostname not in hosts:
        return None
    if get is None:
        import requests
        from voidcompass.core.version import APP_VERSION
        headers = {"User-Agent": f"VoidCompass/{APP_VERSION} (Elite Dangerous companion; insert3coins/VoidCompass)"}

        def get(address):
            with requests.get(address, headers=headers, timeout=TIMEOUT_S, stream=True) as reply:
                if reply.status_code != 200:
                    return None
                data = bytearray()
                for chunk in reply.iter_content(65536):
                    data += chunk
                    if len(data) > limit:
                        return None
                return bytes(data)
    data = get(url)
    return data if data and len(data) <= limit else None


def _ref_rows(data):
    try:
        raw = json.loads(data)
    except (TypeError, ValueError):
        return None
    rows = [row for row in raw.values() if isinstance(row, dict)] if isinstance(raw, dict) else []
    return rows if len(rows) > 100 else None        # a broken answer isn't a list of the Codex


def latest_ref(folder, get=None, now=None):
    """Canonn's newest Codex list (its rows), fetched into the cache folder at most once a day; None when there's
    none to be had (the one the app carries stays)."""
    path = Path(folder) / REF_FILE
    now = time.time() if now is None else now
    try:
        fresh = now - path.stat().st_mtime < REF_EVERY_S
        kept = path.read_bytes()
    except OSError:
        fresh, kept = False, None
    if not fresh:
        try:
            data = download(REF_URL, get=get, hosts=REF_HOSTS, limit=REF_MAX_BYTES)
        except Exception as exc:
            logging.info("Discovery Cards: Canonn's Codex list not fetched (%s)", exc)
            data = None
        if data and _ref_rows(data) is not None:
            try:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.with_suffix(".part").write_bytes(data)
                os.replace(path.with_suffix(".part"), path)
            except OSError:
                pass
            kept = data
        elif kept is not None:
            try:
                os.utime(path, (now, now))          # tried today: the kept one does till tomorrow
            except OSError:
                pass
    return _ref_rows(kept) if kept else None


# -- the cache -----------------------------------------------------------------------------------------------------
class PictureCache:
    """Pictures shrunk for the cards: <key>.jpg (the card's) and <key>-t.jpg (the binder's)."""

    def __init__(self, folder):
        self.folder = Path(folder)
        self._have = None
        self._lock = threading.Lock()

    def _known(self):
        if self._have is None:
            try:
                names = {path.name for path in self.folder.iterdir()}
            except OSError:
                names = set()
            self._have = {name[:-4] for name in names if name.endswith(".jpg") and f"{name[:-4]}-t.jpg" in names}
        return self._have

    def has(self, key):
        with self._lock:
            return key in self._known()

    def read(self, key, size="card"):
        if not valid_key(key) or not self.has(key):
            return None
        try:
            return (self.folder / f"{key}{'-t' if size == 'thumb' else ''}.jpg").read_bytes()
        except OSError:
            return None

    def store(self, key, data):
        """Shrink a picture (its bytes) into the cache. True when it's there."""
        return self._store(key, lambda: io.BytesIO(data))

    def store_file(self, key, path):
        return self._store(key, lambda: path)

    def _store(self, key, source):
        if not valid_key(key):
            return False
        try:
            from PIL import Image
            with Image.open(source()) as image:
                image.seek(0)                     # an animated picture: its first frame
                image.load()
                ground = Image.new("RGB", image.size, (6, 9, 14))
                picture = image.convert("RGBA")
                ground.paste(picture, (0, 0), picture)
            self.folder.mkdir(parents=True, exist_ok=True)
            for suffix, width, quality in (("", CARD_WIDTH, 86), ("-t", THUMB_WIDTH, 80)):
                shrunk = ground.copy()
                shrunk.thumbnail((width, width * 3))
                part = self.folder / f"{key}{suffix}.jpg.part"
                shrunk.save(part, "JPEG", quality=quality, optimize=True)
                os.replace(part, self.folder / f"{key}{suffix}.jpg")
        except Exception as exc:      # a picture that won't open, a full disk: the painted one stays
            logging.info("Discovery Cards: a picture wasn't kept (%s)", exc)
            return False
        with self._lock:
            self._known().add(key)
        return True
