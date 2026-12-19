"""What your carrier's posts to Discord show and say (6.0.1): the facts for the picture, and the line of text over it.

The deck draws the picture (web/dashboard/carrier-picture.js), with the Navigation HUD's hologram, in the theme you're using. It's
asked to through a PictureDesk: carrier_tracker waits for it a few seconds, and posts in text if it doesn't come. A picture can't
be clicked or copied, count down, or show a time in each reader's own time zone, so the line over it does: where she is and where
she's going as links, and Discord's own clock.
"""
from __future__ import annotations

from datetime import datetime, timezone
import math
import re
import secrets
import threading
from urllib.parse import quote_plus

PICTURE_WAIT_S = 12.0                 # the first one loads the hologram's engine; after that they take under half a second
PNG = b"\x89PNG\r\n\x1a\n"
LOCKDOWN_S = 200                      # her pads lock this long before she goes (web/assets/holo/words.js has the same)
# A system's name as Elite makes them up: "Wregoe JU-E c25-18".
_MADE_UP = re.compile(r".+ [A-Z]{2}-[A-Z] [a-h]\d+(?:-\d+)?", re.I)


def _words(value):
    return " ".join(str(value or "").split())


def _number(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def _whole(value):
    value = _number(value)
    return None if value is None else round(value)


def _ms(stamp):
    """A journal time, or seconds, as the page's milliseconds."""
    if isinstance(stamp, (int, float)):
        return int(stamp * 1000)
    try:
        return int(datetime.fromisoformat(str(stamp).replace("Z", "+00:00")).timestamp() * 1000) if stamp else None
    except ValueError:
        return None


def _same(one, other):
    return bool(one) and _words(one).casefold() == _words(other).casefold()


def _apart(one, other, places):
    """Light years between two systems, from where your own journey has had them, or None."""
    here, there = (places(name) if name and callable(places) else None for name in (one, other))
    try:
        return round(math.dist([float(v) for v in here], [float(v) for v in there]), 1) if here and there else None
    except (TypeError, ValueError):
        return None


def headed(carrier, places=None):
    """Where you've said she's going, until she's there, and whether that's a system to click or only your words: where she's set to
    jump, on her route, somewhere you've been, or named as Elite names them."""
    said = _words(carrier.get("destination_note"))
    if not said or _same(said, carrier.get("system")):
        return "", False
    route = [row.get("system") for row in carrier.get("expedition_route") or () if isinstance(row, dict)]
    ours = (carrier.get("jump_destination"), *route, *(carrier.get("expedition_requested_destinations") or ()))
    return said, any(_same(said, name) for name in ours) or bool(_MADE_UP.fullmatch(said)) or bool(callable(places) and places(said))


def facts(event, carrier, *, ship="", places=None):
    """Everything the picture is drawn from, for the page. ``ship``: your own, when it's on her deck. ``places``: a system's position
    by name, when that's known. Nothing here changes by itself with the clock: the page redraws whenever it's different."""
    from voidcompass.services.carrier_tracker import _next_pending_route
    route = [row for row in carrier.get("expedition_route") or () if isinstance(row, dict) and _words(row.get("system"))]
    at, to, before = (_words(carrier.get(key)) for key in ("system", "jump_destination", "previous_system"))
    if event == "jump_cancelled":
        to = _words(carrier.get("_runtime_cancelled_to"))
    if event == "jump_completed" and to and not _same(to, at):
        # She's gone, and Elite hasn't written where she came out: that's where she was going.
        at, to, before = to, "", at
        body = _words(carrier.get("jump_body"))
    else:
        body = _words(carrier.get("body"))
    ahead = _next_pending_route({**carrier, "system": at, "system_address": carrier.get("system_address") if at == _words(carrier.get("system")) else None})
    leg = None
    if event == "jump_plotted" or to and carrier.get("status") == "jumping":
        leg = next((row for row in route if not row.get("visited") and _same(row["system"], to)), None)
    elif event == "jump_completed":
        leg = next((row for row in reversed(route) if _same(row["system"], at)), None)
    far = _number((leg or {}).get("distance_ly"))
    if far is None and event in ("jump_plotted", "jump_completed"):
        far = _apart(at, to or before, places)
    done = sum(1 for row in route if row.get("visited") or event == "jump_completed" and row is leg)
    bound, system = headed(carrier, places)
    return {
        "event": event,
        "carrier": {
            "name": _words(carrier.get("name")) or _words(carrier.get("callsign")) or "Your carrier", "callsign": _words(carrier.get("callsign")),
            "squadron": carrier.get("carrier_type") == "SquadronCarrier", "squadron_name": _words(carrier.get("squadron_name")), "status": _words(carrier.get("status")) or "idle",
            "at": at, "body": body, "to": to, "to_body": _words(carrier.get("jump_body")) if to else "", "from": "" if _same(before, at) else before,
            "fuel": _whole(carrier.get("fuel_level")), "tank": _whole(carrier.get("fuel_capacity")) or 1000, "estimated": bool(carrier.get("fuel_level_estimated")),
            "cargo": _whole(carrier.get("space_cargo")), "free": _whole(carrier.get("space_free")),
            "access": _words(carrier.get("docking_access") or "all").replace("_", "").casefold(), "notorious": bool(carrier.get("allow_notorious")), "scrapped": bool(carrier.get("pending_decom")),
        },
        "departs": _ms(carrier.get("jump_departure_time")) if to else None, "planned": _ms(carrier.get("_manual_departure_ts")), "ly": far,
        "route": {"name": _words(carrier.get("expedition_name")), "done": done, "all": len(route), "last": _words(route[-1]["system"]),
                  "next": {"system": _words(ahead["system"]), "ly": _number(ahead.get("distance_ly")), "fuel": _whole(ahead.get("fuel_used_t"))} if ahead else None} if route else None,
        "headed": bound, "headed_known": system,
        "services": [_words(row.get("CrewRole")) for row in carrier.get("crew") or () if isinstance(row, dict) and row.get("Activated") and row.get("Enabled") and row.get("CrewRole") != "Captain"],
        "note": str(carrier.get("notes") or "").strip(), "ship": _words(ship).casefold(),
    }


# -- the line over it ---------------------------------------------------------------------------------------------------------
def _plain(value):
    """Names and notes as they're written, not as Discord's marks. A web address is left alone: it has to work."""
    text = str(value or "").replace("\r", "").replace("\x00", "").strip()
    parts = re.split(r"(https?://\S+)", text)
    parts[::2] = [re.sub(r"(?m)([\\*_~`|\[\]<>]|^[#-])", r"\\\1", part) for part in parts[::2]]
    return "".join(parts)


def link(system, body=""):
    """A system you can click, on EDSM, by the body she's at when Elite gives it. In angle brackets, so Discord adds no preview."""
    system, body = _words(system), _words(body)
    if not system:
        return ""
    name = body if body.casefold().startswith(system.casefold()) else system
    return f"**[{_plain(name)}](<https://www.edsm.net/show-system?systemName={quote_plus(system)}>)**"


def _when(ms):
    return f"<t:{ms // 1000}:R>, at <t:{ms // 1000}:t>"


def line(post):
    """What goes over the picture, with both systems to click: where she is and where she's going."""
    k, event, route = post["carrier"], post["event"], post.get("route") or {}
    name, here, there, before = f"**{_plain(k['name'])}**", link(k["at"], k["body"]), link(k["to"], k["to_body"]), link(k["from"])
    onward = f"\nNext on her route: {link(route['next']['system'])}" if route.get("next") else ""
    jumping = there and post.get("departs") and (event == "jump_plotted" or event in ("status_update", "test") and k["status"] == "jumping")
    if jumping or event == "jump_plotted":
        return f"{name} jumps{f' from {here}' if here else ''}{f' to {there}' if there else ''} {_when(post['departs']) if post.get('departs') else 'soon'}"
    if event == "jump_completed":
        return f"{name} has arrived{f' at {here}' if here else ''}{f', from {before}' if before else ''}{onward}"
    if event == "jump_cancelled":
        return f"{name} {f'isn’t jumping to {there} after all' if there else 'has called off her jump'}.{f' She’s staying at {here}' if here else ''}"
    if event == "cooldown_finished":
        return f"{name} is ready to jump{f', at {here}' if here else ''}{onward}"
    if event == "test":
        return f"Your webhook works. {name}{f' is at {here}' if here else ' is ready to post'}"
    bound = link(post["headed"]) if post["headed_known"] else f"**{_plain(post['headed'])}**" if post["headed"] else ""
    if post.get("planned"):
        said = f"{name} leaves{f' {here}' if here else ''}{f' for {bound}' if bound else ''} {_when(post['planned'])}"
    else:
        said = f"{name} is {f'at {here}' if here else 'out there'}{f', bound for {bound}' if bound else ''}"
    # A web address in the note can only be followed from the text.
    noted = f"\n{_plain(post['note'])}" if re.search(r"https?://", post["note"]) else ""
    return (said + ("" if bound else onward) + noted)[:1900]


def spoken(post):
    """The picture in words, for anyone who can't see it (Discord's description of an attachment)."""
    k, text = post["carrier"], re.sub(r"(?<!\\)\[((?:\\.|[^\[\]\\])+)\]\(<[^>]*>\)", r"\1", line(post)).replace("\n", ". ").replace("**", "").replace("\\", "")
    if post.get("departs") or post.get("planned"):
        at = datetime.fromtimestamp((post.get("departs") or post["planned"]) / 1000, tz=timezone.utc)
        text = re.sub(r"<t:\d+:R>, at <t:\d+:t>", f"at {at:%H:%M} UTC on {at.day} {at:%b} {at.year + 1286}", text)
    tritium = f" Tritium: {'about ' if k['estimated'] else ''}{k['fuel']:,} of {k['tank']:,} t." if k["fuel"] is not None else ""
    return f"{' '.join(text.split())}.{tritium}"[:1000]


# -- asking the deck for it ---------------------------------------------------------------------------------------------------
class PictureDesk:
    """Pictures wanted of the deck's page. Whoever asks waits; the page fetches what to draw, and hands the picture back
    (html_dashboard_server's /api/picture/<id>)."""

    def __init__(self, wake=None):
        self.wake = wake
        self._lock = threading.Lock()
        self._jobs = {}

    def ask(self, post, wait=PICTURE_WAIT_S):
        """The picture as a PNG, or None when it can't be drawn, or not in time."""
        name, job = secrets.token_hex(8), {"post": post, "done": threading.Event(), "png": None}
        with self._lock:
            self._jobs[name] = job
        try:
            if callable(self.wake):
                self.wake()
            job["done"].wait(wait)
            return job["png"]
        finally:
            with self._lock:
                self._jobs.pop(name, None)

    def wanted(self):
        with self._lock:
            return [name for name, job in self._jobs.items() if not job["done"].is_set()]

    def post(self, name):
        with self._lock:
            job = self._jobs.get(name)
        return job["post"] if job else None

    def deliver(self, name, png):
        """The page's answer. Anything that isn't a picture means it couldn't: whoever asked needn't wait longer."""
        with self._lock:
            job = self._jobs.get(name)
        if job is None or job["done"].is_set():
            return False
        job["png"] = bytes(png) if bytes(png or b"").startswith(PNG) else None
        job["done"].set()
        return job["png"] is not None
