"""The plugins' own web server (5.8.7), on 127.0.0.1 and an ephemeral port.

Each plugin is its own origin, http://<id>.localhost:<port> (Chromium sends
*.localhost to this PC), so one plugin can't reach another's frames, storage
or token, and none can reach the deck's. The Host header names the plugin.

  GET  /<path>                a file from the plugin's folder
  GET  /__void/<file>         the SDK (vc.js, vc.css, host.html)
  GET  /__void/three/<file>   Three.js (the copy Void Compass ships: three.module.min.js, three.core.min.js)
  GET  /__void/atlas/<file>   the Galactic Atlas's own drawing (scene.js, camera.js, regions.js, on the same Three.js)
                              and its 42 regions (regions.json), for a plugin's own map
  GET  /__void/crew/<file>    the crew's own displays (the Watcher's eye, Aster, Axiom, Meridian, Lyra, Nova), as their
                              overlay draws them, on the same Three.js: /__void/crew-display.js puts one in a page
  GET  /__void/skins/plugin-skins.css, /__void/fonts/<font>   the skin themes' look and fonts (vc.js wears the skin)
  GET  /__void/ships/<ship>.png   a ship's portrait, as the deck draws it, by its journal symbol (krait_mkii) or its
                              name (Krait Mk II)
  POST /__void/call           {method, args} with X-Void-Token: one SDK call
  POST /__void/save?name=     a file's bytes with X-Void-Token: kept in its saved/ folder (vc.files.save)
  GET  /__void/cache?name=    with X-Void-Token: what it kept in its cache (vc.cache.get), 204 when nothing is
  POST /__void/cache?name=    bytes with X-Void-Token: kept in its cache (vc.cache.set); &remove=1 lets one go
  GET  /__void/events         ?since=&wait= with X-Void-Token: what happened (long poll)
  GET  /__void/music/<id>     with X-Void-Token: a track from your music library, streamed ("music")

Everything goes out with the plugin's Content-Security-Policy: scripts only
from itself, fetches only to itself and the hosts its net: permissions name,
framed only by Void Compass's own pages.
"""
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
import mimetypes
import os
from pathlib import Path
import re
import secrets
import shutil
import threading
from urllib.parse import parse_qs, unquote, urlparse

MAX_BODY_BYTES = 12 * 1024 * 1024     # a file (vc.files, 8 MB) as base64, with room
# The Galactic Atlas's modules a plugin may load (its page's own app, recorder and boot stay the deck's).
ATLAS_MODULES = ("scene.js", "camera.js", "regions.js")
# The crew's displays a plugin may show (web/assets): the Watcher's eye and its housing, and the officers' displays
# with what they're made of. Nothing else of the deck's.
CREW_MODULES = ("heartbeat-life.js", "heartbeat-orb.js", "heartbeat-3d.js", "aster-3d.js", "crew-3d.js", "companion-frame.js",
                "companion-colours.js", "companion-core.js", "companion-mood.js", "officer-robots.js", "lyra-robot.js",
                "nova-hologram.js")

TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
         ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
         ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".ogg": "audio/ogg",
         ".wav": "audio/wav", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
         ".csv": "text/csv; charset=utf-8"}


class PluginError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = int(status)
        self.message = str(message)


class _Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False
    request_queue_size = 128     # Windows refuses a burst of connections past a backlog of 5


def csp(net_hosts=()):
    """A plugin's policy: its own origin, and the hosts it may fetch from."""
    net = " ".join(net_hosts)
    extra = f" {net}" if net else ""
    return ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            f"img-src 'self' data: blob:{extra}; media-src 'self' blob:{extra}; font-src 'self' data:; "
            f"connect-src 'self'{extra}; worker-src 'self'; frame-src 'none'; object-src 'none'; "
            "base-uri 'none'; form-action 'none'; frame-ancestors http://127.0.0.1:*")


class PluginServer:
    """``runtime`` answers: plugin(host_id) -> manifest or None (enabled only), token(plugin_id),
    call(manifest, method, args), poll(manifest, since, wait)."""

    def __init__(self, runtime, sdk_root, three_root=None, assets_root=None, atlas_root=None, ships_root=None):
        self.runtime = runtime
        self.sdk_root = Path(sdk_root).resolve()
        self.three_root = Path(three_root).resolve() if three_root else None
        self.assets_root = Path(assets_root).resolve() if assets_root else None
        self.atlas_root = Path(atlas_root).resolve() if atlas_root else None
        self.ships_root = Path(ships_root).resolve() if ships_root else None
        self._server = None
        self._thread = None
        self.port = 0
        self.lock = threading.Lock()

    @property
    def running(self):
        return self._server is not None

    def origin(self, plugin_id):
        return f"http://{plugin_id}.localhost:{self.port}"

    def start(self):
        with self.lock:
            if self._server is not None:
                return True
            try:
                server = _Server(("127.0.0.1", 0), self._handler_type())
            except OSError as exc:
                logging.warning("Plugins: the plugin server couldn't start: %s", exc)
                return False
            self._server, self.port = server, server.server_address[1]
            self._thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.5},
                                            name="plugin-server", daemon=True)
            self._thread.start()
            return True

    def stop(self):
        with self.lock:
            server, self._server = self._server, None
            self.port = 0
        if server is not None:
            try:
                server.shutdown()
                server.server_close()
            except Exception:
                pass

    # -- requests ---------------------------------------------------------------------
    def _handler_type(self):
        owner = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            server_version = "VoidCompassPlugins/1"
            timeout = 60

            def log_message(self, _format, *_args):
                return

            def do_GET(self):
                owner._handle(self, "GET")

            def do_POST(self):
                owner._handle(self, "POST")

            def do_OPTIONS(self):
                owner._refuse(self, 405, "No cross-origin calls")

            do_PUT = do_DELETE = do_PATCH = do_OPTIONS

        return Handler

    def _plugin(self, handler):
        host = str(handler.headers.get("Host") or "").casefold()
        name, _, port = host.rpartition(":")
        if not name.endswith(".localhost") or port != str(self.port):
            return None
        return self.runtime.plugin(name[: -len(".localhost")])

    def _body(self, handler):
        try:
            length = int(handler.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length > MAX_BODY_BYTES:
            handler.close_connection = True
            raise PluginError(413, "That call is too big")
        raw = handler.rfile.read(length) if length > 0 else b""
        if not raw:
            return {}
        try:
            body = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            raise PluginError(400, "The body must be JSON")
        if not isinstance(body, dict):
            raise PluginError(400, "The body must be a JSON object")
        return body

    def _save(self, handler, parsed, manifest):
        """5.8.7: something it made, saved where you'll find it (plugins/<id>/saved/<commander>/), the bytes
        streamed to disk: a video is far past what a call carries."""
        try:
            if manifest is None:
                raise PluginError(404, "No such plugin, or it's switched off")
            supplied = str(handler.headers.get("X-Void-Token") or "")
            if not secrets.compare_digest(supplied, self.runtime.token(manifest.id) or "-"):
                raise PluginError(403, "This call isn't from the plugin")
            try:
                length = int(handler.headers.get("Content-Length") or 0)
            except ValueError:
                length = 0
            name = (parse_qs(parsed.query).get("name") or [""])[0]
            value = self.runtime.save(manifest, name, handler.rfile, length)
            return self._json(handler, 200, {"value": value}, manifest)
        except PluginError as exc:
            # The body may be unread: this connection can't carry another request.
            handler.close_connection = True
            self._refuse(handler, exc.status, exc.message, manifest)
        except Exception as exc:
            handler.close_connection = True
            logging.exception("Plugins: a save failed")
            self._refuse(handler, 500, f"{type(exc).__name__}: {exc}", manifest)

    def _cache(self, handler, parsed, manifest, method):
        """5.8.7: its cache (vc.cache), from one run to the next: GET what it kept, POST bytes to keep (streamed to
        disk), POST with remove=1 to let one go."""
        try:
            if manifest is None:
                raise PluginError(404, "No such plugin, or it's switched off")
            supplied = str(handler.headers.get("X-Void-Token") or "")
            if not secrets.compare_digest(supplied, self.runtime.token(manifest.id) or "-"):
                raise PluginError(403, "This call isn't from the plugin")
            query = parse_qs(parsed.query)
            name = (query.get("name") or [""])[0]
            if method == "GET":
                data = self.runtime.cache_get(manifest, name)
                # Nothing kept: 204, not an error (a page's console would call a 404 a failure).
                return self._send(handler, 200 if data is not None else 204, data or b"", "application/octet-stream", manifest)
            if method != "POST":
                raise PluginError(405, "GET what it kept, POST what it keeps")
            try:
                length = int(handler.headers.get("Content-Length") or 0)
            except ValueError:
                length = 0
            if (query.get("remove") or [""])[0] == "1":
                if 0 < length <= 4096:
                    handler.rfile.read(length)
                elif length:
                    raise PluginError(400, "Letting one go takes no body")
                return self._json(handler, 200, {"value": self.runtime.cache_remove(manifest, name)}, manifest)
            return self._json(handler, 200, {"value": self.runtime.cache_put(manifest, name, handler.rfile, length)}, manifest)
        except PluginError as exc:
            if method == "POST":
                handler.close_connection = True     # its body may be unread
            self._refuse(handler, exc.status, exc.message, manifest)
        except Exception as exc:
            handler.close_connection = True
            logging.exception("Plugins: a cache call failed")
            self._refuse(handler, 500, f"{type(exc).__name__}: {exc}", manifest)

    def _handle(self, handler, method):
        parsed = urlparse(handler.path)
        manifest = self._plugin(handler)
        if method == "POST" and parsed.path == "/__void/save":
            return self._save(handler, parsed, manifest)
        if parsed.path == "/__void/cache" and method in ("GET", "POST"):
            return self._cache(handler, parsed, manifest, method)
        body = None
        try:
            if method == "POST":
                body = self._body(handler)        # read first: an unread body breaks the connection
            if manifest is None:
                raise PluginError(404, "No such plugin, or it's switched off")
            path = parsed.path
            if path.startswith("/__void/"):
                if path in ("/__void/call", "/__void/events") or path.startswith("/__void/music/"):
                    supplied = str(handler.headers.get("X-Void-Token") or "")
                    if not secrets.compare_digest(supplied, self.runtime.token(manifest.id) or "-"):
                        raise PluginError(403, "This call isn't from the plugin")
                    if path.startswith("/__void/music/") and method == "GET":
                        return self._music(handler, manifest, path[len("/__void/music/"):])
                    if path == "/__void/call" and method == "POST":
                        value = self.runtime.call(manifest, str(body.get("method") or ""), body.get("args"))
                        return self._json(handler, 200, {"value": value}, manifest)
                    if path == "/__void/events" and method == "GET":
                        query = parse_qs(parsed.query)
                        since = _number(query.get("since", ["0"])[0], 0)
                        wait = min(20.0, max(0.0, _number(query.get("wait", ["12"])[0], 12)))
                        return self._json(handler, 200, self.runtime.poll(manifest, int(since), wait), manifest)
                    raise PluginError(405, "Use POST for calls and GET for events")
                if method != "GET":
                    raise PluginError(405, "Files are fetched with GET")
                if path.startswith("/__void/three/"):
                    name = path[len("/__void/three/"):]
                    if self.three_root is None or not name.startswith("three.") or not name.endswith(".js"):
                        raise PluginError(404, "No such file")
                    return self._file(handler, self.three_root, name, manifest)
                if path.startswith("/__void/atlas/"):
                    return self._atlas(handler, path[len("/__void/atlas/"):], manifest)
                if path.startswith("/__void/crew/"):
                    return self._crew(handler, path[len("/__void/crew/"):], manifest)
                if path.startswith("/__void/ships/"):
                    return self._ship(handler, path[len("/__void/ships/"):], manifest)
                # 5.8.7: the skin themes, as the deck and the overlays wear them.
                if path == "/__void/skins/plugin-skins.css" and self.assets_root is not None:
                    return self._file(handler, self.assets_root / "skins", "plugin-skins.css", manifest)
                if path.startswith("/__void/fonts/"):
                    name = path[len("/__void/fonts/"):]
                    if self.assets_root is None or not re.fullmatch(r"[A-Za-z0-9-]+\.ttf", name):
                        raise PluginError(404, "No such file")
                    return self._file(handler, self.assets_root / "fonts", name, manifest)
                return self._file(handler, self.sdk_root, path[len("/__void/"):], manifest)
            if method != "GET":
                raise PluginError(405, "Files are fetched with GET")
            return self._file(handler, Path(manifest.folder), path.lstrip("/") or "index.html", manifest)
        except PluginError as exc:
            self._refuse(handler, exc.status, exc.message, manifest)
        except Exception as exc:
            logging.exception("Plugins: a request failed (%s)", parsed.path)
            self._refuse(handler, 500, f"{type(exc).__name__}: {exc}", manifest)

    def _file(self, handler, root, relative, manifest):
        root = Path(root).resolve()
        if not relative or any(part in ("", ".", "..") or part.startswith(".") for part in relative.split("/")):
            raise PluginError(404, "No such file")
        candidate = (root / relative).resolve()
        try:
            candidate.relative_to(root)
        except ValueError:
            raise PluginError(404, "No such file")
        if not candidate.is_file():
            raise PluginError(404, f"No such file: {relative}")
        kind = TYPES.get(candidate.suffix.casefold()) or mimetypes.guess_type(candidate.name)[0]
        if kind is None:
            raise PluginError(404, f"Not a file a plugin serves: {relative}")
        payload = candidate.read_bytes()
        self._send(handler, 200, payload, kind, manifest)

    def _atlas(self, handler, name, manifest):
        """5.8.7: the Galactic Atlas's drawing, for a plugin's own map. Its modules import Three.js from beside them;
        here they import the copy plugins already load (/__void/three/), so a page has one Three.js, not two."""
        if name == "regions.json":
            regions = getattr(self.runtime, "atlas_regions", None)
            if not callable(regions):
                raise PluginError(404, "No such file")
            return self._send(handler, 200, regions(), "application/json; charset=utf-8", manifest)
        if self.atlas_root is None or name not in ATLAS_MODULES:
            raise PluginError(404, "No such file")
        try:
            text = (self.atlas_root / name).read_text(encoding="utf-8")
        except OSError:
            raise PluginError(404, f"No such file: {name}")
        text = text.replace("'./vendor/three.module.min.js'", "'/__void/three/three.module.min.js'")
        return self._send(handler, 200, text.encode("utf-8"), TYPES[".js"], manifest)

    def _crew(self, handler, name, manifest):
        """5.8.7: the crew's displays, for a plugin's page (crew-display.js): their modules, importing the Three.js
        plugins already load, and Nova's frames beside hers."""
        if self.assets_root is None:
            raise PluginError(404, "No such file")
        if name in CREW_MODULES:
            try:
                text = (self.assets_root / name).read_text(encoding="utf-8")
            except OSError:
                raise PluginError(404, f"No such file: {name}")
            for quote in ("'", '"'):
                text = text.replace(f"{quote}../galactic_map/vendor/three.module.min.js{quote}", f"{quote}/__void/three/three.module.min.js{quote}")
            return self._send(handler, 200, text.encode("utf-8"), TYPES[".js"], manifest)
        if re.fullmatch(r"nova/[a-z0-9-]+\.(webp|json)", name):
            return self._file(handler, self.assets_root, name, manifest)
        raise PluginError(404, "No such file")

    def _ship(self, handler, name, manifest):
        """5.8.8: a ship's portrait, the one the deck shows, by its journal symbol (Loadout's Ship, /commander's
        ship.ship: krait_mkii) or its name (Krait Mk II): a plugin can draw the ship you're flying."""
        if self.ships_root is None:
            raise PluginError(404, "No such file")
        wanted = unquote(name)
        if wanted.casefold().endswith(".png"):
            wanted = wanted[:-4]
        found = self.ship_file(wanted)
        if found is None:
            raise PluginError(404, f"No picture of that ship: {wanted}")
        return self._file(handler, self.ships_root, found, manifest)

    def ship_file(self, wanted):
        """The portrait's file name for a ship's journal symbol or name, or None (the maps find theirs the same way)."""
        from voidcompass.exploration.map_styles import ship_picture
        return ship_picture(wanted, self.ships_root) or None

    def _music(self, handler, manifest, identifier):
        """5.8.7: a track from your music library, streamed to its page ("music"): a film's soundtrack."""
        source, kind = self.runtime.music_file(manifest, identifier)
        try:
            stream = open(source, "rb")
            size = os.fstat(stream.fileno()).st_size
        except OSError as exc:
            raise PluginError(404, f"That track couldn't be read ({exc.strerror or exc})")
        with stream:
            handler.send_response(200)
            handler.send_header("Content-Type", kind)
            handler.send_header("Content-Length", str(size))
            handler.send_header("Cache-Control", "no-store")
            handler.send_header("X-Content-Type-Options", "nosniff")
            handler.send_header("Content-Security-Policy", csp(manifest.net_hosts()))
            handler.end_headers()
            try:
                shutil.copyfileobj(stream, handler.wfile, 1 << 20)
            except OSError:
                # Gone mid-way (the page left, or the file went): the headers are sent, so just end it.
                handler.close_connection = True

    def _send(self, handler, status, payload, kind, manifest=None):
        try:
            handler.send_response(status)
            handler.send_header("Content-Type", kind)
            handler.send_header("Content-Length", str(len(payload)))
            handler.send_header("Cache-Control", "no-store")
            handler.send_header("X-Content-Type-Options", "nosniff")
            handler.send_header("Referrer-Policy", "no-referrer")
            handler.send_header("Content-Security-Policy", csp(manifest.net_hosts() if manifest is not None else ()))
            handler.end_headers()
            handler.wfile.write(payload)
        except (BrokenPipeError, ConnectionResetError, OSError):
            handler.close_connection = True

    def _json(self, handler, status, value, manifest=None):
        payload = json.dumps(value, ensure_ascii=False, default=str).encode("utf-8")
        self._send(handler, status, payload, "application/json; charset=utf-8", manifest)

    def _refuse(self, handler, status, message, manifest=None):
        self._json(handler, status, {"error": {"status": status, "message": message}}, manifest)


def _number(value, default):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default
