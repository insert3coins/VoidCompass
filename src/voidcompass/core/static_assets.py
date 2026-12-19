"""Deliver bundled web assets reliably to the local WebView2 servers.

A page whose app.js or one of its modules fails to load starts no client at
all: the boot screen stays frozen and overlays never report ready. Two
Windows traps can cause that without any real missing file.
"""

from __future__ import annotations

import hashlib
import mimetypes
import re
import time

# ``mimetypes`` reads the Windows registry, where some installs map .js to
# text/plain. With nosniff on, a browser then refuses every script, so the
# types our pages depend on are pinned here.
_ASSET_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".ico": "image/x-icon",
    ".cur": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".txt": "text/plain; charset=utf-8",
    ".bin": "application/octet-stream",
}

# 6.0.1: the holograms, as paths under web/: the words they go with, our own renderer and models, and the Navigation HUD's
# engine that draws them. Pocket Deck's screens and the deck's own pages show them too, so both servers give them out.
HOLO_FILES = tuple(f"assets/holo/{name}.js" for name in ("words", "holo", "ships", "suits", "mining-models", "flight-models",
                                                            "craft-models", "built-models", "station-models", "life-colours", "life-models", "world-looks", "worlds"))
HUD_FILES = (*(f"navigation_hud/{name}.js" for name in ("says", "survey-says", "own-says", "scene", "scene-three", "kit-three", "moments", "suns",
                                                          "survey-scenes", "own-scenes", "chart")), "galactic_map/flat-map.js", "galactic_map/regions.js",
             "galactic_map/galaxy-paint.js", "galactic_map/galaxy-light.js")
# A ship's own model, by her symbol.
SHIP_MODEL = re.compile(r"assets/holo/ships/[a-z0-9_]{1,40}\.bin")

# Real-time antivirus can hold one of the packaged build's files briefly while
# it scans (the one-file build unpacked them all at every start; 6.0.1 is a
# folder). A short retry rides that out instead of a 404 that kills the page.
READ_ATTEMPTS = 6
READ_RETRY_S = 0.15


def asset_type(path):
    """Return the Content-Type for one bundled asset path."""
    suffix = str(getattr(path, "suffix", "") or "").casefold()
    return _ASSET_TYPES.get(suffix) or mimetypes.guess_type(str(path))[0] or "application/octet-stream"


def asset_tag(payload):
    """A strong ETag from an asset's bytes. A page asks again with it and is told its copy is current (304), instead
    of fetching every file at every start. From the bytes, not the file's time: the one-file build unpacked its
    files afresh each start."""
    return f'"{hashlib.blake2b(payload, digest_size=12).hexdigest()}"'


def unchanged(handler, tag):
    """True when the request's If-None-Match already names ``tag``."""
    headers = getattr(handler, "headers", None)
    sent = str(headers.get("If-None-Match") or "") if headers is not None else ""
    return bool(sent) and any(part.strip().removeprefix("W/") in (tag, "*") for part in sent.split(","))


def read_asset(path, attempts=READ_ATTEMPTS, delay=READ_RETRY_S, sleep=time.sleep):
    """Read one asset, retrying transient OS errors; re-raise the last one."""
    last_error = None
    for attempt in range(max(1, int(attempts))):
        try:
            return path.read_bytes()
        except FileNotFoundError:
            raise
        except OSError as exc:
            last_error = exc
            if attempt + 1 < attempts:
                sleep(delay)
    raise last_error
