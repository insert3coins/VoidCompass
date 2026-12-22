"""Rig Tracker (5.5.10): the mining rigs you've set down on a planet, after
SrvSurvey's rig tracker for Rhino mining.

The game writes nothing to the journal when a rig is deployed or collected,
so you tell Void Compass with a hotkey: rig 1's key as you deploy rig 1 marks
it where you stand (Status.json's latitude and longitude); the same key again
as you collect it stops tracking it. The overlay shows a dial for each rig,
pointing the way it lies from where you're facing, with how far it is, how
long it has been down, which one is nearest, and the order to collect them
in. (The hold is the Cargo overlay's.)

Rigs are kept per planet for each commander, so they outlast a restart and
are there again when you come back to that body. The overlay is up as soon
as you're out in the Rhino, before any rig is down.
"""
from __future__ import annotations

import functools
import json
import math
import os
import threading
import time

from voidcompass.core.persistence_queue import persistence_queue
from voidcompass.mining.recount import less
from voidcompass.overlays.colony_needs_hud import ColonyNeedsHUD, _integer

SLOTS = 6
# Closer than this, you're at the rig (Studio can change it, 10 to 200 m).
HERE_M = 25.0
# Rigs want room between them (78 m, the community's working figure); the
# game destroys a rig left 5 km behind, so warn well before; and a rig
# that's worked its time (learnt from your own rigs) is worth collecting.
SPACING_M = 78.0
SPACING_RANGE_M = (20, 300)
WARN_M = 3500.0
WARN_RANGE_M = (0, 4900)
LOST_M = 5000.0
LAST_WARNING_M = 4800.0
# How long a rig takes isn't published and the journal doesn't say; it's
# learnt from your own: from a rig's key down to the first tonne refined round
# it (you only start collecting once it's ready), by the density of the
# deposit it was on. The lower quartile, so a rig left a while doesn't stretch
# it. Key down to key up is no measure: a rig often stays down all run.
MIN_TIMED = 2
TIMED_RANGE_S = (30, 1800)
MAX_TIMINGS = 60
# A rig keeps working after you collect from it, and fills again. A tonne
# refined while you're at it (its HERE distance) starts a collection; the
# collection is over when you leave it (it's no longer HERE), but the fill
# clock counts from the last tonne collected there. The refinery goes on
# turning out tonnes after you've driven
# off: those still count for the rig, but don't touch its clock. Only
# collecting at it again does, and a tonne within SAME_COLLECTION_S of its
# last is still the same collection (not a new fill to time). Waiting at the
# rig for it to fill is common: a collection also ends when nothing has been
# refined round it for QUIET_S, and the clock counts from its last tonne (while
# you collect, a tonne comes every second or two).
SAME_COLLECTION_S = 180.0
QUIET_S = 30.0
# A collection started well before the learnt time (you didn't wait for
# READY) says nothing of how long a rig takes to fill: it isn't timed. Within
# this share of it still counts, so the learnt time can come down if it's long.
EARLY_SHARE = 0.9
# Rigs left untouched this long are forgotten.
FORGET_S = 7 * 86400
# The rig lands behind the Rhino's cockpit, which is where Status.json puts you.
DROP_M = 7.0
DROP_RANGE_M = (0, 20)
# Refined tonnes land round the rig that threw them up, not on it.
BOOK_WITHIN_M = 250.0
# What collected rigs gave: kept to put a value on deposits. No figure until
# a few rigs have been worked; one rig is an anecdote. A visit gives far less:
# a rig left down fills again and again, so each collection is kept too.
MAX_YIELDS = 60
MIN_YIELDS = 3


def rig_here_m(config=None):
    """How close counts as HERE: 25 m, fixed (5.8.3; it was a Studio setting).
    Leaving ends a collection; its clock counts from the last tonne there."""
    return int(HERE_M)


def _key(system, body):
    return f"{str(system or '').strip()}|{str(body or '').strip()}".casefold()


def surface_distance_m(lat1, lon1, lat2, lon2, radius_m):
    """Great-circle distance between two points on a body of ``radius_m``."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * radius_m * math.asin(min(1.0, math.sqrt(a)))


def bearing_deg(lat1, lon1, lat2, lon2):
    """The initial bearing from one point to another, 0-360 (0 is north)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    x = math.cos(p2) * math.sin(dl)
    y = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(x, y)) + 360.0) % 360.0


def local_offset(origin, point, radius_m):
    """(east, north) metres of ``point`` from ``origin`` (both lat/lon), measured
    as the great-circle range along its bearing. A flat lat/lon grid stretches
    east-west away from the anchor's latitude, badly near a pole."""
    return _offset(float(origin[0]), float(origin[1]), float(point[0]), float(point[1]), radius_m)


# The ground map is drawn again with each move, from the same trail, pulses and deposits: only where you are now is new.
@functools.lru_cache(maxsize=8192)
def _offset(lat0, lon0, lat, lon, radius_m):
    metres = surface_distance_m(lat0, lon0, lat, lon, radius_m)
    if metres <= 0:
        return 0.0, 0.0
    theta = math.radians(bearing_deg(lat0, lon0, lat, lon))
    return metres * math.sin(theta), metres * math.cos(theta)


def destination(lat, lon, bearing, metres, radius_m):
    """The point ``metres`` along ``bearing`` from (lat, lon)."""
    if not radius_m or not metres:
        return float(lat), float(lon)
    p1, l1 = math.radians(float(lat)), math.radians(float(lon))
    th, d = math.radians(float(bearing)), float(metres) / float(radius_m)
    p2 = math.asin(max(-1.0, min(1.0, math.sin(p1) * math.cos(d) + math.cos(p1) * math.sin(d) * math.cos(th))))
    l2 = l1 + math.atan2(math.sin(th) * math.sin(d) * math.cos(p1), math.cos(d) - math.sin(p1) * math.sin(p2))
    return math.degrees(p2), (math.degrees(l2) + 540.0) % 360.0 - 180.0


def _middling(rows, minimum):
    """(the median of the last 30 rows' tonnes, how many there are), the first None before ``minimum``."""
    values = sorted(int(row.get("t") or 0) for row in rows[-30:] if int(row.get("t") or 0) > 0)
    if len(values) < minimum:
        return None, len(values)
    middle = len(values) // 2
    return float(values[middle] if len(values) % 2 else (values[middle - 1] + values[middle]) / 2), len(values)


class RigStore:
    """Rigs per body: ``{key: {"system", "body", "rigs": {slot: {"lat", "lon", "at"}}}}``."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.RLock()
        self.bodies = {}
        self.yields = []
        self.visits = []
        self.timings = []
        self.by_hold = True         # its tonnes are the hold's (older files counted Elite's refining events)
        self.load()

    def load(self):
        if not self.path or not os.path.exists(self.path):
            return
        try:
            with open(self.path, "r", encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, ValueError):
            return
        self.by_hold = bool(data.get("by_hold")) if isinstance(data, dict) else True
        bodies = data.get("bodies") if isinstance(data, dict) else None
        if isinstance(bodies, dict):
            with self.lock:
                self.bodies = {str(key): value for key, value in bodies.items() if isinstance(value, dict)}
                for entry in self.bodies.values():
                    for rig in (entry.get("rigs") or {}).values():
                        if not isinstance(rig, dict) or rig.get("last_tonne_at") is None or "last_collected_at" in rig:
                            continue
                        last = float(rig["last_tonne_at"])
                        if not rig.get("collecting"):
                            # Older clocks started on departure. A later refinery
                            # tail must not restart that already-running clock.
                            last = min(last, float(rig.get("fill_from", rig["at"])))
                            rig["fill_from"] = last
                        rig["last_collected_at"] = last
        yields = data.get("yields") if isinstance(data, dict) else None
        if isinstance(yields, list):
            with self.lock:
                self.yields = [row for row in yields if isinstance(row, dict)][-MAX_YIELDS:]
        visits = data.get("visits") if isinstance(data, dict) else None
        if isinstance(visits, list):
            with self.lock:
                self.visits = [row for row in visits if isinstance(row, dict)][-MAX_YIELDS:]
        timings = data.get("timings") if isinstance(data, dict) else None
        if isinstance(timings, list):
            with self.lock:
                self.timings = [row for row in timings if isinstance(row, dict)][-MAX_TIMINGS:]

    def _payload(self):
        with self.lock:
            return {"schema": 1, "bodies": json.loads(json.dumps(self.bodies)), "yields": list(self.yields),
                    "visits": list(self.visits), "timings": list(self.timings), "by_hold": self.by_hold}

    def count_again(self, counted):
        """What rigs gave before 6.0.1, brought to what the hold took (mining/recount.py)."""
        if self.by_hold:
            return False
        with self.lock:
            for row in self.yields:
                at = float(row.get("at") or 0)
                row["t"] = less(row.get("t"), counted.share(row.get("commodity"), at - float(row.get("down_s") or 0), at))
            for entry in self.bodies.values():
                for rig in (entry.get("rigs") or {}).values():
                    if isinstance(rig, dict):
                        rig["tonnes"] = {name: less(t, counted.share(name)) for name, t in (rig.get("tonnes") or {}).items()}
                        rig["haul"] = less(rig.get("haul"), counted.overall)
            self.by_hold = True
        self.save()
        return True

    def save(self):
        if self.path:
            persistence_queue().submit_json(self.path, source=self._payload, indent=None, delay_s=0.5)

    def rigs(self, system, body, now=None):
        """The rigs on a body, by slot (forgetting old ones)."""
        now = now if now is not None else time.time()
        with self.lock:
            entry = self.bodies.get(_key(system, body)) or {}
            rigs = {int(slot): dict(rig) for slot, rig in (entry.get("rigs") or {}).items()
                    if isinstance(rig, dict) and now - float(rig.get("at") or 0) < FORGET_S}
        return rigs

    def mark(self, slot, system, body, lat, lon, now=None, commodity="", density=""):
        """The rig hotkey: "placed" (now tracked here) or "collected" (no longer)."""
        slot = int(slot)
        if not 1 <= slot <= SLOTS:
            raise ValueError(slot)
        now = now if now is not None else time.time()
        key = _key(system, body)
        with self.lock:
            entry = self.bodies.setdefault(key, {"system": str(system or ""), "body": str(body or ""), "rigs": {}})
            rigs = entry.setdefault("rigs", {})
            if str(slot) in rigs:
                self._book_yield(rigs.pop(str(slot)), key, now)
                outcome = "collected"
            else:
                # One rig per number: a rig of that number elsewhere was left behind.
                for other_key, other in self.bodies.items():
                    if other_key != key:
                        (other.get("rigs") or {}).pop(str(slot), None)
                rigs[str(slot)] = {"lat": round(float(lat), 6), "lon": round(float(lon), 6), "at": round(now, 1),
                                   "fill_from": round(now, 1)}
                if commodity:
                    rigs[str(slot)]["commodity"] = str(commodity)[:40]
                if density:
                    rigs[str(slot)]["density"] = str(density)[:20]
                outcome = "placed"
            self.bodies = {name: value for name, value in self.bodies.items() if value.get("rigs")}
        self.save()
        return outcome

    def _book_visit(self, rig):
        """What the last collection from a rig came to, once it's over."""
        if int(rig.get("haul") or 0) > 0:
            self.visits = (self.visits + [{"t": int(rig["haul"]), "at": rig.get("last_tonne_at")}])[-MAX_YIELDS:]

    def _book_yield(self, rig, key, now, **more):
        """What a worked rig gave in all, for the value of the deposits still to work."""
        if not (more.get("lost") and rig.get("collecting")):
            self._book_visit(rig)
        tonnes = sum(int(value or 0) for value in (rig.get("tonnes") or {}).values())
        if tonnes > 0:
            self.yields = (self.yields + [{"t": tonnes, "commodity": rig_commodity(rig), "at": round(now, 1), "body": key,
                                           "down_s": round(now - float(rig.get("at") or now)),
                                           "density": str(rig.get("density") or ""), **more}])[-MAX_YIELDS:]

    def book(self, system, body, slot, commodity, now=None, at_rig=True):
        """Something refined from what the rig threw up; ``at_rig`` when you're
        at it (else the refinery's still finishing what you collected there).
        Its tonnes come with the hold's next count (``gave``)."""
        name = str(commodity or "").strip()[:40]
        if not name:
            return False
        with self.lock:
            rig = ((self.bodies.get(_key(system, body)) or {}).get("rigs") or {}).get(str(int(slot)))
            if not isinstance(rig, dict):
                return False
            rig.setdefault("tonnes", {}).setdefault(name, 0)
            now = time.time() if now is None else now
            last = rig.get("last_tonne_at")
            if now < float(rig["at"]) or (last is not None and now < float(last)):
                # A late journal delivery isn't timed.
                self.save()
                return True
            same = last is not None and now - float(last) <= SAME_COLLECTION_S
            if rig.get("collecting") and last is not None and not same:
                rig["collecting"] = False
                rig["fill_from"] = float(rig.get("last_collected_at", last))
            if not rig.get("collecting") and at_rig:
                if not same and rig.get("at") is not None:
                    # A collection starting: it was full by now, since it went
                    # down (or since its last collected tonne), unless
                    # you came for it before it was due.
                    since = float(rig.get("fill_from", rig["at"]))
                    expected = self.ready_s(rig.get("density") or "")
                    if TIMED_RANGE_S[0] <= now - since <= TIMED_RANGE_S[1] and (expected is None or now - since >= expected * EARLY_SHARE):
                        self.timings = (self.timings + [{"s": round(now - since), "density": str(rig.get("density") or ""),
                                                         "at": round(now, 1)}])[-MAX_TIMINGS:]
                    self._book_visit(rig)
                    rig["haul"] = 0
                rig["collecting"] = True
            if at_rig:
                rig["last_collected_at"] = round(now, 1)
            rig.pop("left_at", None)
            rig["last_tonne_at"] = round(now, 1)
        self.save()
        return True

    def gave(self, system, body, slot, commodity, tonnes):
        """Tonnes from the rig, as the hold counts them: what it's given in
        all, and this collection's (the refinery's last ones included). The
        count can go back a tonne or two."""
        name = str(commodity or "").strip()[:40]
        with self.lock:
            rig = ((self.bodies.get(_key(system, body)) or {}).get("rigs") or {}).get(str(int(slot)))
            if not name or not tonnes or not isinstance(rig, dict):
                return False
            held = rig.setdefault("tonnes", {})
            held[name] = max(0, int(held.get(name) or 0) + int(tonnes))
            rig["haul"] = max(0, int(rig.get("haul") or 0) + int(tonnes))
        self.save()
        return True

    def left_behind(self, system, body, lat, lon, radius_m, now=None, here_m=HERE_M):
        """End a collection after leaving HERE or QUIET_S without a tonne.
        Both paths count from the last tonne collected at that rig."""
        now = time.time() if now is None else now
        started = []
        with self.lock:
            for slot, rig in ((self.bodies.get(_key(system, body)) or {}).get("rigs") or {}).items():
                if not isinstance(rig, dict) or not rig.get("collecting"):
                    continue
                last = float(rig.get("last_collected_at", rig.get("last_tonne_at", rig["at"])))
                if surface_distance_m(lat, lon, float(rig["lat"]), float(rig["lon"]), radius_m) <= here_m and now - last < QUIET_S:
                    continue
                rig["collecting"] = False
                rig.pop("left_at", None)
                rig["fill_from"] = round(last, 1)
                started.append(int(slot))
        if started:
            self.save()
        return started

    def ready_s(self, density=""):
        """How long your rigs take to be ready, in seconds, learnt from the ones
        you've collected: on deposits of this density once there are a few,
        else on any; None before there are MIN_TIMED."""
        low, high = TIMED_RANGE_S
        with self.lock:
            timed = [(int(row["s"]), str(row.get("density") or "")) for row in self.timings
                     if row.get("s") is not None and low <= int(row["s"]) <= high]
        same = sorted(seconds for seconds, kind in timed if density and kind.casefold() == str(density).casefold())
        values = same if len(same) >= MIN_TIMED else sorted(seconds for seconds, _kind in timed)
        if len(values) < MIN_TIMED:
            return None
        return int(round(values[len(values) // 4] / 5.0) * 5)

    def tonnes_per_rig(self, minimum=MIN_YIELDS):
        """(median tonnes a worked rig gave in all, rigs measured), or (None, n) before ``minimum``."""
        with self.lock:
            return _middling([row for row in self.yields if not row.get("lost")], minimum)

    def tonnes_per_visit(self, minimum=MIN_YIELDS):
        """The same for one collection from a rig: what there is to pick up when it's ready."""
        with self.lock:
            return _middling(self.visits, minimum)

    def tonnes_on(self, system, body, since=None):
        """{commodity: tonnes} your rigs have given on this body: the ones
        collected, and what the ones still down have refined so far; with
        ``since``, only from then (one Rhino run)."""
        key = _key(system, body)
        out = {}
        since = None if since is None else float(since) - 1.0  # times are kept to a tenth of a second
        with self.lock:
            for row in self.yields:
                if row.get("body") == key and row.get("commodity") and (since is None or float(row.get("at") or 0) >= since):
                    out[row["commodity"]] = out.get(row["commodity"], 0) + int(row.get("t") or 0)
            for rig in ((self.bodies.get(key) or {}).get("rigs") or {}).values():
                if since is not None and float(rig.get("at") or 0) < since:
                    continue
                for name, tonnes in (rig.get("tonnes") or {}).items():
                    out[name] = out.get(name, 0) + int(tonnes or 0)
        return out

    def everywhere(self, now=None):
        """Every planet with rigs on it: [{system, body, rigs}]."""
        now = now if now is not None else time.time()
        with self.lock:
            entries = [(entry.get("system") or "", entry.get("body") or "") for entry in self.bodies.values()]
        out = []
        for system, body in entries:
            rigs = self.rigs(system, body, now)
            if rigs:
                out.append({"system": system, "body": body, "rigs": rigs})
        return out

    def forget(self, system, body, slot, now=None):
        """A rig the game has taken: left 5 km behind, or still out when you went aboard. What it gave stays counted, but it isn't
        what a rig worked to its end gives."""
        key = _key(system, body)
        with self.lock:
            gone = ((self.bodies.get(key) or {}).get("rigs") or {}).pop(str(int(slot)), None)
            if gone:
                self._book_yield(gone, key, time.time() if now is None else now, lost=True)
            self.bodies = {name: value for name, value in self.bodies.items() if value.get("rigs")}
        if gone:
            self.save()
        return bool(gone)

    def clear(self, system, body):
        with self.lock:
            removed = self.bodies.pop(_key(system, body), None)
        self.save()
        return bool(removed and removed.get("rigs"))


def collect_order(rows):
    """The order to collect them, from the model's rows: as each is ready, the one that's waited longest first. It's the order
    they went down until you collect from one and it fills again (6.0.1); one you're still collecting from comes last."""
    return [row["slot"] for row in sorted((row for row in rows or () if row.get("tracked")), key=lambda row: (
        bool(row.get("collecting")), float(row.get("fill_from") or 0) + float(row.get("ready_s") or 0), row["slot"]))]


def _setting(config, key, default, low, high):
    try:
        value = float((config or {}).get(key, default))
    except (TypeError, ValueError):
        value = default
    return int(round(max(low, min(high, value))))


def rig_spacing_m(config):
    return _setting(config, "rig_tracker_spacing_m", SPACING_M, *SPACING_RANGE_M)


def rig_warn_m(config):
    """How far a rig may be before the warning (0: never warn)."""
    return _setting(config, "rig_tracker_warn_m", WARN_M, *WARN_RANGE_M)


def rig_drop_m(config):
    """How far behind you a rig lands (0: under you)."""
    return _setting(config, "rig_tracker_drop_m", DROP_M, *DROP_RANGE_M)


def drop_point(lat, lon, heading, radius_m, metres):
    """Where a rig lands: ``metres`` behind you when your heading is known."""
    if heading is None or not metres:
        return float(lat), float(lon)
    return destination(lat, lon, (float(heading) + 180.0) % 360.0, metres, radius_m)


def rig_commodity(rig):
    """What a rig is working: the deposit it was dropped on, else what it has
    refined most of (by-products come out in smaller numbers)."""
    if rig.get("commodity") and str(rig["commodity"]).casefold() != "unknown":
        return str(rig["commodity"])
    tonnes = rig.get("tonnes") or {}
    return max(tonnes, key=lambda name: (int(tonnes[name] or 0), name)) if tonnes else ""


def booking_rig(rigs, lat, lon, radius_m, within_m=BOOK_WITHIN_M, here_m=None, now=None):
    """The rig a tonne refined here came from: the one you're at; else (with
    ``here_m``) the one you were just collecting from, as the refinery goes on
    working after you drive off; else the nearest within reach."""
    best = None
    for slot, rig in (rigs or {}).items():
        distance = surface_distance_m(lat, lon, rig["lat"], rig["lon"], radius_m)
        if distance <= within_m and (best is None or distance < best[0]):
            best = (distance, slot)
    if here_m is not None and not (best and best[0] <= here_m):
        now = time.time() if now is None else now
        recent = [(float(rig.get("last_tonne_at") or 0), slot) for slot, rig in (rigs or {}).items()
                  if rig.get("collecting") or now - float(rig.get("last_tonne_at") or 0) <= SAME_COLLECTION_S]
        if recent:
            return max(recent)[1]
    return best[1] if best else None


def rig_advice(rows, spacing_m=SPACING_M, warn_m=WARN_M):
    """What to tell you about your rigs, from the model's rows: too close to
    place another, too far (lost at 5 km), ready to collect."""
    tracked = [row for row in rows or () if row.get("tracked") and row.get("distance_m") is not None]
    close = sorted((row for row in tracked if row["distance_m"] < spacing_m), key=lambda row: row["distance_m"])
    far = sorted((row for row in tracked if warn_m and row["distance_m"] >= warn_m), key=lambda row: -row["distance_m"])
    full = {row["slot"] for row in tracked if row.get("ready")}
    ready = [slot for slot in collect_order(tracked) if slot in full]
    return {
        "too_close": close[0]["slot"] if close else None,
        "too_far": [{"slot": row["slot"], "distance": round(row["distance_m"]),
                     "last": row["distance_m"] >= LAST_WARNING_M} for row in far],
        "ready": ready,
    }


def placed_order(rigs):
    """The order they went down: the others are spaced from the first."""
    return [slot for slot, _rig in sorted(rigs.items(), key=lambda item: (float(item[1].get("at") or 0), item[0]))]


def hold_row(name, used, capacity, partial=False):
    """One hold as the tracker shows it: how full, never what's in it. A
    partial ship hold only knows what was unloaded into it this trip."""
    used, capacity = max(0, int(used or 0)), max(0, int(capacity or 0))
    return {"name": str(name), "used": used, "capacity": capacity,
            "free": None if partial else max(0, capacity - used), "partial": bool(partial)}


def build_rig_model(rigs, lat, lon, heading, radius_m, body="", now=None, in_rhino=False, hint="", holds=(),
                    here_m=HERE_M, ready_for=None):
    """The overlay's model, or None when there are no rigs here and you're
    not out in the Rhino (then: six empty dials and the key to press)."""
    if lat is None or lon is None or not radius_m or not (rigs or in_rhino):
        return None
    now = now if now is not None else time.time()
    slots, nearest = [], None
    for slot in range(1, SLOTS + 1):
        rig = rigs.get(slot)
        if not rig:
            slots.append({"slot": slot, "tracked": False})
            continue
        distance = surface_distance_m(lat, lon, rig["lat"], rig["lon"], radius_m)
        bearing = bearing_deg(lat, lon, rig["lat"], rig["lon"])
        relative = (bearing - heading) % 360.0 if heading is not None else bearing
        # Filling since it went down, or since its last collected tonne;
        # nothing while you're still collecting from it.
        collecting = bool(rig.get("collecting"))
        fill_from = float(rig.get("fill_from", rig["at"]))
        row = {"slot": slot, "tracked": True, "distance_m": round(distance, 1), "bearing": round(bearing, 1),
               "relative": round(relative, 1), "here": distance <= here_m, "at": float(rig["at"]),
               "age_s": round(max(0.0, now - float(rig["at"]))), "fill_from": fill_from, "collecting": collecting,
               "fill_s": 0 if collecting else round(max(0.0, now - fill_from)), "commodity": rig_commodity(rig),
               "haul": int(rig.get("haul") or 0),
               "tonnes": sum(int(value or 0) for value in (rig.get("tonnes") or {}).values())}
        # When it's ready, if your rigs have taught us (``ready_for(rig)``).
        row["ready_s"] = ready_for(rig) if ready_for else None
        row["ready"] = bool(row["ready_s"]) and not collecting and row["fill_s"] >= row["ready_s"]
        slots.append(row)
        if nearest is None or distance < nearest["distance_m"]:
            nearest = row
    if nearest:
        nearest["nearest"] = True
    order = collect_order(slots)
    for row in slots:
        if order and row.get("slot") == order[0] and row.get("tracked"):
            row["next"] = True
    return {"body": str(body or ""), "slots": slots, "tracked": len(rigs), "order": order,
            "heading_known": heading is not None, "hint": "" if rigs else str(hint or ""),
            "holds": [dict(row) for row in holds or () if row.get("capacity")]}


class RigTrackerHUD(ColonyNeedsHUD):
    """Native window proxy for the Rig Tracker page: shown while there are
    rigs on the body you're on."""

    def _position(self):
        return (_integer(self.config.get("rig_tracker_hud_x"), 1320),
                _integer(self.config.get("rig_tracker_hud_y"), 400))
