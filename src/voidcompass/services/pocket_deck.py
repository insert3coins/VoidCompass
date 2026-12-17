"""Pocket Deck (5.9.1, redone 5.9.2): Void Compass on any device on your home network: a phone, a tablet, a laptop or
another computer's browser, at http://<this PC>:<port>. The same page in a window on this PC, for a second monitor, comes
from the deck's own server instead (``local``), and this server needn't be on.

Off until switched on (Settings › Pocket Deck). Then a device only needs the address (5.9.2, the user's wish: no code, no
fuss). What keeps it at home: an address out on the internet is refused; so is a Host that isn't this PC's address or a
home name (a website can't point its own name here and read it), and a POST from another site's page. Browsers keep other
sites' pages from reading the answers.

With ``pocket_code`` on (a network you share with strangers), only paired devices see anything: Settings shows a six-digit
code (and a QR code holding the link with it) for five minutes; the device sends it once and gets a token of its own, kept
on the device. Wrong codes lock pairing for a minute after a few tries. A device can be forgotten from Settings.

It reads (a screen for what you're doing: on foot, in the Rhino, among asteroids, flying; and the system), shows your
companion's face as the deck's header has it, and talks to them. Its buttons press Elite's keys: from this PC's window, and
from other devices only once that's chosen (``pocket_buttons``: "pc", "all" or "off"); the deck decides, told which it is
(``here``). The page's files are the app's own (web/pocket); its data comes from the deck's own methods, called on the
app's thread through the Local API's call (run whether or not the API is switched on).
"""
from __future__ import annotations

import hashlib
import hmac
import ipaddress
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
from pathlib import Path
import re
import secrets
import socket
import sys
import threading
import time
from urllib.parse import parse_qs, urlparse

from voidcompass.core.static_assets import asset_type, read_asset
from voidcompass.services import qr

DEFAULT_PORT = 7390
PAIR_S = 300                 # a pairing code lasts this long
TRIES = 5                    # wrong codes before pairing locks
LOCK_S = 60
BODY_MAX = 8 * 1024
SEEN_SAVE_S = 300            # how often a device's "last seen" is saved
DEVICES_MAX = 12
# Names a home network gives its computers: none of these endings can be bought, so no website can have one.
HOME_NAMES = (".local", ".lan", ".home", ".internal", ".localdomain", ".home.arpa")

# The page's files: what /pocket/<name> may serve, from web/.
STATIC = {
    "": "pocket/index.html",
    "index.html": "pocket/index.html",
    "pocket.js": "pocket/pocket.js",
    "pocket.css": "pocket/pocket.css",
    "deck-sounds.js": "dashboard/deck-sounds.js",
    "screens.js": "pocket/screens.js",
    "survey.js": "pocket/survey.js",
}
# 5.9.2: the words its screens say and the holograms on them (our own renderer and models), shared with the Navigation
# HUD: at the same paths under /pocket/ as under the deck's root, so their imports of each other resolve.
HOLO_FILES = tuple(f"assets/holo/{name}.js" for name in ("words", "holo", "ships", "suits", "mining-models", "flight-models",
                                                            "craft-models", "built-models", "station-models", "life-colours", "life-models", "world-looks", "worlds"))
# The Survey screen has the Survey overlay's own words and holograms, and the HUD's engine to draw them.
HUD_FILES = (*(f"navigation_hud/{name}.js" for name in ("says", "survey-says", "own-says", "scene", "scene-three", "kit-three", "moments", "suns",
                                                          "survey-scenes", "own-scenes", "chart")), "galactic_map/flat-map.js", "galactic_map/regions.js")
# Your companion's face: the deck header's own (console-face.js) and the displays it draws, the same way.
FACE_FILES = (
    "dashboard/console-face.js", "dashboard/companion-ui.js", "assets/companion-colours.js",
    "assets/heartbeat-life.js", "assets/heartbeat-orb.js", "assets/heartbeat-3d.js",
    "assets/aster-companion.js", "assets/aster-3d.js", "assets/crew-companion.js", "assets/crew-3d.js",
    "assets/companion-frame.js", "assets/companion-core.js", "assets/companion-mood.js",
    "assets/officer-robots.js", "assets/lyra-robot.js", "assets/nova-hologram.js",
    "galactic_map/vendor/three.module.min.js", "galactic_map/vendor/three.core.min.js",
)
STATIC.update({name: name for name in HOLO_FILES + HUD_FILES + FACE_FILES})
# The sprite companions' sheets (Nova, Parallax, Rivet): a sheet or its index, by a plain name, in their own folders.
SPRITE_FOLDERS = ("assets/nova", "assets/parallax-cat", "assets/rivet-dog")
SPRITE_NAME = re.compile(r"^[a-z0-9-]{1,40}\.(?:webp|json)$")
# 5.9.2: the skins' fonts (the page wears the deck's theme), and a ship's model and picture by its symbol.
FONT_NAME = re.compile(r"^fonts/[A-Za-z0-9-]{1,60}\.ttf$")
SHIP_ART = re.compile(r"^ship-art/[a-z0-9_]{1,40}\.webp$")
SHIP_MODEL = re.compile(r"^assets/holo/ships/[a-z0-9_]{1,40}\.bin$")
# GET /pocket/api/<view> -> the deck's method (its answer, as JSON). "deck" takes the screen wanted.
VIEWS = {"deck": "_pocket_deck", "talk": "_pocket_talk_log"}
PAGE_POLICY = ("default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; "
               "media-src 'self' blob:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")


class PocketError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def _digest(token):
    return hashlib.sha256(str(token).encode("utf-8")).hexdigest()


def lan_addresses():
    """This PC's addresses on its local networks (private IPv4), the likeliest first."""
    found = []
    try:
        # The address a connection would leave from (nothing is sent: a UDP "connect" only picks the route).
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            probe.connect(("10.255.255.255", 1))
            found.append(probe.getsockname()[0])
        finally:
            probe.close()
    except OSError:
        pass
    try:
        for row in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            found.append(row[4][0])
    except OSError:
        pass
    out = []
    for address in found:
        try:
            ip = ipaddress.ip_address(address)
        except ValueError:
            continue
        if ip.is_private and not ip.is_loopback and not ip.is_link_local and address not in out:
            out.append(address)
    return out


def at_home(client, host):
    """Whether a request came from this network, and to this PC by an address or a home name of its."""
    try:
        if ipaddress.ip_address(str(client)).is_global:
            return False
    except ValueError:
        return False
    name = re.sub(r":\d+$", "", str(host or "").strip()).strip("[]").rstrip(".").casefold()
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return bool(re.fullmatch(r"[a-z0-9_-]+(?:\.[a-z0-9_-]+)*", name)) and ("." not in name or name.endswith(HOME_NAMES))


class _Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False
    request_queue_size = 64

    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            return
        super().handle_error(request, client_address)


class PocketDeck:
    """The server. ``api`` is the deck's LocalApi (its ``_call`` runs a deck method on the app's thread);
    ``settings()`` gives the app's settings, ``save()`` keeps them; ``web`` is the app's web folder.
    ``changed()`` is told when a device pairs or is forgotten, from the server's thread too, so Settings shows it."""

    def __init__(self, api, settings, save, web, version="", changed=None):
        self.api = api
        self.settings = settings
        self.save = save
        self.changed = changed
        self.web = Path(web)
        self.version = str(version or "")
        self.port = DEFAULT_PORT
        self.error = ""
        self.pairing = None
        self.failures = 0
        self.locked_until = 0.0
        self.lock = threading.RLock()
        self._server = None
        self._thread = None
        self._seen_saved = 0.0
        self._qr = ("", "")
        self.clock = time.time

    # -- lifecycle -----------------------------------------------------------
    @property
    def running(self):
        return self._server is not None

    @property
    def asks_code(self):
        return self.settings().get("pocket_code") is True

    def settle_code(self):
        """Once, coming from 5.9.1, where every device was paired: whoever had paired one keeps the code; else it's off."""
        if not isinstance(self.settings().get("pocket_code"), bool):
            self.settings()["pocket_code"] = bool(self._devices())
            self.save()

    def configure(self, *, enabled, port=DEFAULT_PORT):
        try:
            port = max(1024, min(65535, int(port)))
        except (TypeError, ValueError):
            port = DEFAULT_PORT
        if not enabled:
            self.stop()
            self.error = ""
            self.pairing = None
            return True
        if self.running and port != self.port:
            self.stop()
        self.port = port
        return True if self.running else self.start()

    def start(self):
        handler = self._handler_type()
        try:
            self._server = _Server(("0.0.0.0", self.port), handler)
        except OSError as exc:
            self._server = None
            self.error = f"Port {self.port} is in use or blocked ({exc.strerror or exc})"
            logging.warning("Pocket Deck could not start: %s", self.error)
            return False
        self.error = ""
        self._thread = threading.Thread(target=self._server.serve_forever, kwargs={"poll_interval": 0.1},
                                        name="pocket-deck", daemon=True)
        self._thread.start()
        logging.info("Pocket Deck listening on port %s", self.port)
        return True

    def stop(self):
        server, self._server = self._server, None
        if server is None:
            return
        try:
            server.shutdown()
            server.server_close()
        except Exception:
            pass
        self._save_seen(force=True)

    # -- devices --------------------------------------------------------------
    def _devices(self):
        devices = self.settings().get("pocket_devices")
        if not isinstance(devices, list):
            devices = []
            self.settings()["pocket_devices"] = devices
        return devices

    def devices(self):
        with self.lock:
            return [{key: row.get(key) for key in ("id", "name", "paired_at", "last_seen", "address")}
                    for row in self._devices() if isinstance(row, dict)]

    def urls(self):
        return [f"http://{address}:{self.port}" for address in lan_addresses()]

    def pair_start(self):
        """A fresh code for five minutes, and the link a device opens with it (as a QR code too)."""
        with self.lock:
            self.pairing = {"code": f"{secrets.randbelow(1_000_000):06d}", "until": self.clock() + PAIR_S}
            self.failures, self.locked_until = 0, 0.0
        return self.pairing_state()

    def pair_stop(self):
        with self.lock:
            self.pairing = None

    def pairing_state(self):
        with self.lock:
            pairing = self.pairing
            if pairing is None or self.clock() > pairing["until"]:
                self.pairing = None
                return None
            urls = self.urls()
            link = f"{urls[0]}/pocket/#pair={pairing['code']}" if urls else ""
            return {"code": pairing["code"], "until": pairing["until"], "link": link, "qr": qr.svg(link) if link else ""}

    def forget(self, device_id=None):
        """Forget one device (by its id), or every device."""
        with self.lock:
            devices = self._devices()
            kept = [row for row in devices if device_id is not None and isinstance(row, dict) and row.get("id") != device_id]
            if len(kept) == len(devices):
                return False
            devices[:] = kept
        self.save()
        self._tell()
        return True

    def _tell(self):
        if self.changed is not None:
            try:
                self.changed()
            except Exception:
                logging.debug("Pocket Deck change not passed on", exc_info=True)

    def _pair(self, code, name, address):
        now = self.clock()
        with self.lock:
            if now < self.locked_until:
                raise PocketError(429, "Too many wrong codes: wait a minute, then try again")
            pairing = self.pairing
            if pairing is None or now > pairing["until"]:
                raise PocketError(403, "No pairing code is waiting: press PAIR A DEVICE in Void Compass's Settings › Pocket Deck")
            if not hmac.compare_digest(str(code or "").strip(), pairing["code"]):
                self.failures += 1
                if self.failures >= TRIES:
                    self.locked_until, self.failures = now + LOCK_S, 0
                raise PocketError(403, "That code isn't right")
            self.pairing = None
            token = secrets.token_urlsafe(32)
            device = {"id": secrets.token_hex(6), "name": " ".join(str(name or "").split())[:40] or "A device",
                      "hash": _digest(token), "paired_at": round(now), "last_seen": round(now), "address": address}
            devices = self._devices()
            devices.append(device)
            del devices[:-DEVICES_MAX]
        self.save()
        self._tell()
        return {"token": token, "device": {"id": device["id"], "name": device["name"]}}

    def _device(self, token):
        if not token:
            return None
        digest = _digest(token)
        with self.lock:
            for row in self._devices():
                if isinstance(row, dict) and hmac.compare_digest(str(row.get("hash") or ""), digest):
                    row["last_seen"] = round(self.clock())
                    self._save_seen()
                    return row
        return None

    def _save_seen(self, force=False):
        if force or self.clock() - self._seen_saved > SEEN_SAVE_S:
            self._seen_saved = self.clock()
            try:
                self.save()
            except Exception:
                logging.debug("Pocket Deck devices not saved", exc_info=True)

    def state(self):
        """For Settings: listening where, or why not (and its address as a QR code); the devices paired; a code waiting."""
        urls = self.urls() if self.running else []
        if urls and self._qr[0] != urls[0]:
            self._qr = (urls[0], qr.svg(urls[0]))
        return {"running": self.running, "port": self.port, "error": self.error, "urls": urls, "qr": self._qr[1] if urls else "",
                "code": self.asks_code, "devices": self.devices(), "pairing": self.pairing_state() if self.running else None}

    # -- answers -------------------------------------------------------------
    def _static(self, name):
        """A page file's path and its stamp (sent as its ETag: a device asks again with it and is told
        it hasn't changed, so the face's Three.js and sprite sheets cross the network once)."""
        relative = STATIC.get(name)
        if relative is None:
            folder, _, leaf = name.rpartition("/")
            if folder in SPRITE_FOLDERS and SPRITE_NAME.match(leaf) or SHIP_MODEL.match(name):
                relative = name
            elif FONT_NAME.match(name):
                relative = f"assets/{name}"
            elif SHIP_ART.match(name):
                relative = f"dashboard/ship-art/{leaf[:-5]}/illustration.webp"
        if relative is None:
            raise PocketError(404, "Not here")
        path = self.web / relative
        try:
            stat = path.stat()
        except OSError:
            raise PocketError(404, "Not here")
        return path, f'"{stat.st_mtime_ns:x}-{stat.st_size:x}"'

    def _view(self, name, query, here):
        if name == "live":
            try:
                since = int((query.get("since") or ["0"])[0])
            except ValueError:
                since = 0
            # model=1: what the face is given on the deck too (the device's face asks for it while it's shown).
            return self.api._call("_pocket_live", since, bool((query.get("model") or [""])[0]))
        method = VIEWS.get(name)
        if method is None:
            raise PocketError(404, "No such view")
        return self.api._call(method, str((query.get("screen") or [""])[0])[:20], here) if name == "deck" else self.api._call(method)

    def _sound(self, query):
        from voidcompass.core import deck_sounds
        found = deck_sounds.read((query.get("cue") or [""])[0])
        if found is None:
            raise PocketError(404, "No such sound")
        return found

    def _handler_type(self):
        deck = self

        class Handler(BaseHTTPRequestHandler):
            server_version = "VoidCompassPocket"
            sys_version = ""
            protocol_version = "HTTP/1.1"

            def log_message(self, format, *args):
                return

            def do_GET(self):
                deck._answer(self, "GET")

            def do_POST(self):
                deck._answer(self, "POST")

            def do_HEAD(self):
                self.send_error(405)

        return Handler

    def local(self, handler, method, allowed):
        """A request that came to the deck's own server, for the window on this PC (5.9.2): ``allowed`` when it carried
        the deck's token. The deck's token opens nothing here from the network: only the deck's server calls this."""
        self._answer(handler, method, local=bool(allowed))

    def _answer(self, handler, method, local=None):
        parsed = urlparse(handler.path)
        path, query = parsed.path, parse_qs(parsed.query)
        try:
            if local is None:
                host, origin = handler.headers.get("Host"), handler.headers.get("Origin")
                if not at_home(handler.client_address[0] if handler.client_address else "", host):
                    raise PocketError(403, "Open it by the address in Void Compass's Settings › Pocket Deck, on your home network")
                if method == "POST" and origin and origin.casefold() != f"http://{str(host).strip()}".casefold():
                    raise PocketError(403, "Not from another page")
            if path in ("/", "/pocket"):
                return self._send(handler, 302, b"", "text/plain", location="/pocket/")
            if path.startswith("/pocket/api/"):
                return self._api(handler, method, path[len("/pocket/api/"):], query, local)
            if path.startswith("/pocket/") and method == "GET":
                file, etag = self._static(path[len("/pocket/"):])
                page = path in ("/pocket/", "/pocket/index.html")
                kind = asset_type(file)
                if handler.headers.get("If-None-Match") == etag:
                    return self._send(handler, 304, b"", kind, page=page, etag=etag)
                try:
                    body = read_asset(file)
                except OSError:
                    raise PocketError(404, "Not here")
                return self._send(handler, 200, body, kind, page=page, etag=etag)
            raise PocketError(404, "Not here")
        except PocketError as exc:
            self._json(handler, exc.status, {"error": exc.message})
        except Exception as exc:
            status = getattr(exc, "status", 500)
            message = getattr(exc, "message", "") or f"{type(exc).__name__}"
            if status == 500:
                logging.exception("Pocket Deck answer failed")
            self._json(handler, status, {"error": message})

    def _api(self, handler, method, name, query, local=None):
        address = handler.client_address[0] if handler.client_address else ""
        if local is not None:
            if not local:
                raise PocketError(401, "Open Pocket Deck from Void Compass")
            device = {"name": "This PC"}
        else:
            if name == "pair" and method == "POST":
                body = self._body(handler)
                return self._json(handler, 200, self._pair(body.get("code"), body.get("name"), address))
            token = handler.headers.get("X-Pocket-Token") or (query.get("t") or [""])[0]
            device = self._device(token)
            if device is not None:
                device["address"] = address
            elif self.asks_code:
                raise PocketError(401, "This device isn't paired: pair it in Void Compass's Settings › Pocket Deck")
            else:
                device = {"name": ""}
        here = local is not None
        if name == "unpair" and method == "POST" and not here:
            if device.get("id"):
                self.forget(device["id"])
            return self._json(handler, 200, {"ok": True})
        if name == "talk" and method == "POST":
            text = " ".join(str(self._body(handler).get("text") or "").split())[:300]
            if not text:
                raise PocketError(400, "Say something")
            return self._json(handler, 200, {"ok": bool(self.api._call("_pocket_talk", text, here))})
        if name == "press" and method == "POST":
            # 5.9.2: one of its buttons. The deck refuses it where they're switched off.
            body = self._body(handler)
            pips = body.get("pips") if isinstance(body.get("pips"), list) else None
            return self._json(handler, 200, self.api._call("_pocket_press", str(body.get("id") or "")[:40], pips, here))
        if method != "GET":
            raise PocketError(405, "Not that way")
        if name == "sound":
            kind, body = self._sound(query)
            return self._send(handler, 200, body, kind)
        # server_ms: the PC's time, so a device counts the jump on the PC's clock, not its own.
        return self._json(handler, 200, {"version": self.version, "device": device.get("name"), "server_ms": int(time.time() * 1000),
                                         **(self._view(name, query, here) or {})})

    def _body(self, handler):
        try:
            length = int(handler.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length > BODY_MAX:
            raise PocketError(413, "Too much")
        raw = handler.rfile.read(length) if length else b""
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
        except ValueError:
            raise PocketError(400, "Not JSON")
        return body if isinstance(body, dict) else {}

    def _json(self, handler, status, value):
        self._send(handler, status, json.dumps(value, default=str, separators=(",", ":")).encode("utf-8"),
                   "application/json; charset=utf-8")

    def _send(self, handler, status, body, kind, page=False, location=None, etag=None):
        try:
            handler.send_response(status)
            if status != 304:
                handler.send_header("Content-Type", kind)
                handler.send_header("Content-Length", str(len(body)))
            # The page's files are checked each time and sent again only when changed; answers are never kept.
            handler.send_header("Cache-Control", "no-cache" if etag else "no-store")
            if etag:
                handler.send_header("ETag", etag)
            if handler.close_connection:
                handler.send_header("Connection", "close")
            handler.send_header("X-Content-Type-Options", "nosniff")
            handler.send_header("Referrer-Policy", "no-referrer")
            if page:
                handler.send_header("Content-Security-Policy", PAGE_POLICY)
                handler.send_header("X-Frame-Options", "DENY")
            if location:
                handler.send_header("Location", location)
            handler.end_headers()
            if body:
                handler.wfile.write(body)
        except (ConnectionError, TimeoutError):
            pass
