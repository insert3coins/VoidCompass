"""Client for the Spansh carrier, neutron, ring and station services."""

import hashlib
import json
import os
import threading
import time
import re
from urllib.parse import quote

import requests

from voidcompass.core.version import APP_VERSION
from voidcompass.exploration.exploration_scout import (
    SIGNAL_MODES,
    normalise_body_prospects,
    scout_mode,
)

BASE = "https://spansh.co.uk/api"
HEADERS = {
    "User-Agent": f"VoidCompass/{APP_VERSION} (Elite Dangerous companion; insert3coins/VoidCompass)"
}
SUBMIT_TIMEOUT = 20
POLL_TIMEOUT = 20
MAX_WAIT_SECONDS = 90
MODULE_RE = None
FLEET_CARRIER_JOB_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)


class SpanshError(Exception):
    pass


class SpanshNotFound(SpanshError):
    """Spansh has no record of it (5.7.9): for a system, nobody has reported it
    yet, the usual case out exploring. Not a failure; your own scans stand."""

    def __init__(self, message="Spansh has no record of it yet."):
        super().__init__(message)


# -- fast lookups (5.5.3.2) -----------------------------------------------------
# One kept-alive connection for every trading request: a new connection costs
# a TLS handshake (about a second) before Spansh even sees the question. A
# busy Spansh (429/503) gets one polite retry. Answers are kept on disk for a
# while, so a repeat search, even after a restart, needs no network at all.
# (The approach of EDNexus, github.com/Signal-Thread/EDNexus.)
_session = None
_session_lock = threading.Lock()
CACHE_TTL_S = 10 * 60
CACHE_KEEP_S = 2 * 86400
CACHE_MAX = 600
_cache_dir = None


class _Session(requests.Session):
    def request(self, method, url, **kwargs):
        response = super().request(method, url, **kwargs)
        if response.status_code in (429, 503):
            try:
                wait = float(response.headers.get("Retry-After") or 1.5)
            except ValueError:
                wait = 1.5
            if wait <= 5:
                response.close()
                time.sleep(max(0.0, wait))
                response = super().request(method, url, **kwargs)
        return response


def http():
    """The shared Spansh session (thread-safe for concurrent requests)."""
    global _session
    with _session_lock:
        if _session is None:
            session = _Session()
            session.headers.update(HEADERS)
            adapter = requests.adapters.HTTPAdapter(pool_connections=2, pool_maxsize=8)
            session.mount("https://", adapter)
            _session = session
        return _session


def warm_up():
    """Open the connection ahead of the first search (the Trading tab calls
    this when it opens), so the first answer isn't waiting on a handshake."""
    try:
        http().get(f"{BASE}/search/systems", params={"q": "Sol"}, timeout=10).close()
        return True
    except requests.RequestException:
        return False


def set_cache_dir(path):
    """Where answers are kept between runs (the app sets this at start-up)."""
    global _cache_dir
    _cache_dir = str(path) if path else None
    if _cache_dir:
        try:
            os.makedirs(_cache_dir, exist_ok=True)
            _trim_cache()
        except OSError:
            _cache_dir = None


def _cache_path(key):
    return os.path.join(_cache_dir, hashlib.sha256(key.encode("utf-8")).hexdigest()[:40] + ".json")


def _cache_get(key, ttl):
    if not _cache_dir or not ttl:
        return None
    try:
        with open(_cache_path(key), "r", encoding="utf-8") as handle:
            entry = json.load(handle)
        if time.time() - float(entry.get("at") or 0) < ttl:
            return entry.get("body")
    except (OSError, ValueError, TypeError, AttributeError):
        pass
    return None


def _cache_put(key, body):
    if not _cache_dir:
        return
    path = _cache_path(key)
    temporary = f"{path}.{os.getpid()}.{threading.get_ident()}.tmp"
    try:
        with open(temporary, "w", encoding="utf-8") as handle:
            json.dump({"at": time.time(), "body": body}, handle, separators=(",", ":"))
        os.replace(temporary, path)
    except OSError:
        try:
            os.remove(temporary)
        except OSError:
            pass


def _trim_cache():
    """Drop answers older than a couple of days, and the oldest past the cap."""
    try:
        entries = []
        for entry in os.scandir(_cache_dir):
            if not entry.is_file():
                continue
            age = time.time() - entry.stat().st_mtime
            if entry.name.endswith(".tmp") and age > 3600 or entry.name.endswith(".json") and age > CACHE_KEEP_S:
                os.remove(entry.path)
            elif entry.name.endswith(".json"):
                entries.append((entry.stat().st_mtime, entry.path))
        for _when, path in sorted(entries)[:max(0, len(entries) - CACHE_MAX)]:
            os.remove(path)
    except OSError:
        pass


# The status tiles' Data tile (5.7.8): when Spansh last answered, and last failed.
HEALTH = {"ok_at": None, "error_at": None, "error": ""}


def _health(error=None):
    if error:
        HEALTH.update(error_at=time.time(), error=str(error)[:200])
    else:
        HEALTH["ok_at"] = time.time()


def _call(method, path, *, params=None, body=None, timeout=45, ttl=CACHE_TTL_S):
    """One Spansh request on the shared session, answered from the disk
    cache when it was asked recently."""
    key = json.dumps([method, path, params, body], sort_keys=True, default=str)
    cached = _cache_get(key, ttl)
    if cached is not None:
        return cached
    try:
        if method == "GET":
            resp = http().get(f"{BASE}/{path}", params=params, timeout=timeout)
        else:
            resp = http().post(f"{BASE}/{path}", json=body, timeout=timeout)
    except requests.RequestException as exc:
        _health(exc)
        raise SpanshError(f"Could not reach Spansh: {exc}") from exc
    if resp.status_code >= 500:
        _health(f"HTTP {resp.status_code}")
    elif resp.status_code < 400:
        _health()
    if resp.status_code == 404:
        raise SpanshNotFound()
    if resp.status_code >= 400:
        raise SpanshError(_error_text(resp))
    try:
        data = resp.json()
    except ValueError as exc:
        raise SpanshError("Spansh sent a reply that could not be read.") from exc
    if ttl:
        _cache_put(key, data)
    return data


def submit_and_poll(path, payload, include_job=False, max_wait=MAX_WAIT_SECONDS, on_state=None, should_stop=None):
    """Spansh's async job pattern: POST form payload, then poll results.
    ``on_state`` hears the job's state as it changes ("queued", "started");
    Spansh gives no finer progress. ``should_stop`` ends the wait early."""
    try:
        resp = http().post(f"{BASE}/{path}", data=payload, timeout=SUBMIT_TIMEOUT)
    except requests.RequestException as exc:
        raise SpanshError(f"Could not reach Spansh: {exc}") from exc
    if resp.status_code >= 400:
        raise SpanshError(_error_text(resp))
    job = resp.json().get("job")
    if not job:
        raise SpanshError(f"Spansh did not return a job id: {resp.text[:200]}")

    deadline = time.monotonic() + max_wait
    seen = None
    polls = 0
    if on_state:
        on_state("queued")
    while time.monotonic() < deadline:
        if should_stop and should_stop():
            raise SpanshError("Stopped.")
        try:
            poll = http().get(f"{BASE}/results/{job}", timeout=POLL_TIMEOUT)
        except requests.RequestException as exc:
            raise SpanshError(f"Lost connection to Spansh: {exc}") from exc
        if poll.status_code >= 400:
            raise SpanshError(_error_text(poll))
        data = poll.json()
        status = data.get("status")
        state = data.get("state") or status
        if on_state and state != seen and state in ("queued", "started"):
            seen = state
            on_state(state)
        if status == "ok":
            result = data.get("result")
            return (result, str(job)) if include_job else result
        if status in ("queued", "processing"):
            # Quick polls at first (most jobs finish in a few seconds), then
            # easing off to Spansh's usual pace.
            polls += 1
            time.sleep(0.5 if polls <= 4 else 1.0 if polls <= 10 else 1.5)
            continue
        raise SpanshError(f"Spansh job failed: {data.get('error') or status}")
    raise SpanshError("Spansh took too long to compute a route; try again.")


def resolve_system(system, id64=None):
    """Resolve one exact Elite system through Spansh's public system search."""
    if isinstance(system, dict):
        id64 = system.get("id64") or system.get("system_address") or id64
        name = str(system.get("name") or system.get("system") or "").strip()
    else:
        name = str(system or "").strip()
    if id64 is not None:
        try:
            return {"id64": int(id64), "name": name or str(id64)}
        except (TypeError, ValueError):
            pass
    if not name:
        raise SpanshError("A carrier route system is blank.")
    try:
        response = requests.get(
            f"{BASE}/search/systems", params={"q": name},
            headers=HEADERS, timeout=SUBMIT_TIMEOUT,
        )
    except requests.RequestException as exc:
        raise SpanshError(f"Could not resolve {name} through Spansh: {exc}") from exc
    if response.status_code >= 400:
        raise SpanshError(_error_text(response))
    try:
        results = response.json().get("results") or []
    except (ValueError, AttributeError) as exc:
        raise SpanshError(f"Spansh returned invalid system-search data for {name}.") from exc
    exact = next(
        (row for row in results if str(row.get("name") or "").casefold() == name.casefold()),
        None,
    )
    selected = exact or (results[0] if results else None)
    if not selected or selected.get("id64") is None:
        raise SpanshNotFound(f"Spansh has no record of {name} yet.")
    return {"id64": int(selected["id64"]), "name": selected.get("name") or name}


def system_position(name):
    """5.7.6: a system's name and [x, y, z] from Spansh's system search, or None."""
    name = str(name or "").strip()
    if not name:
        return None
    try:
        response = requests.get(f"{BASE}/search/systems", params={"q": name}, headers=HEADERS, timeout=SUBMIT_TIMEOUT)
    except requests.RequestException as exc:
        raise SpanshError(f"Could not reach Spansh: {exc}") from exc
    if response.status_code >= 400:
        raise SpanshError(_error_text(response))
    try:
        results = response.json().get("results") or []
    except (ValueError, AttributeError) as exc:
        raise SpanshError("Spansh returned invalid system-search data.") from exc
    exact = next((row for row in results if str(row.get("name") or "").casefold() == name.casefold()), None)
    if exact is None or any(exact.get(axis) is None for axis in ("x", "y", "z")):
        return None
    return {"name": str(exact.get("name") or name), "coords": [float(exact["x"]), float(exact["y"]), float(exact["z"])]}


def _normalize_fleet_carrier_result(
    result, job, *, source=None, destinations=None, carrier_type=None,
    used_capacity=None, calculate_starting_fuel=None,
):
    if not isinstance(result, dict) or not isinstance(result.get("jumps"), list):
        raise SpanshError("Spansh returned no Fleet Carrier route.")
    jumps = []
    for index, row in enumerate(result["jumps"]):
        if not isinstance(row, dict) or not row.get("name"):
            continue
        jumps.append({
            "index": index,
            "system": row.get("name"),
            "id64": row.get("id64"),
            "distance_ly": row.get("distance"),
            "distance_to_destination_ly": row.get("distance_to_destination"),
            "fuel_remaining_t": row.get("fuel_in_tank"),
            "fuel_used_t": row.get("fuel_used"),
            "tritium_market_t": row.get("tritium_in_market"),
            "restock_t": row.get("restock_amount"),
            "must_restock": bool(row.get("must_restock")),
            "icy_ring": bool(row.get("has_icy_ring")),
            "pristine": bool(row.get("is_system_pristine")),
            "desired_destination": bool(row.get("is_desired_destination")),
        })
    if len(jumps) < 2:
        raise SpanshError("Spansh returned an empty Fleet Carrier route.")

    source_record = source or {"name": jumps[0]["system"], "id64": jumps[0].get("id64")}
    requested = list(destinations or [])
    if not requested:
        requested = [
            {"name": row["system"], "id64": row.get("id64")}
            for row in jumps[1:] if row.get("desired_destination")
        ]
    if not requested:
        requested = [{"name": jumps[-1]["system"], "id64": jumps[-1].get("id64")}]

    carrier_key = str(carrier_type or result.get("carrier_type") or "fleet").casefold()
    squadron = carrier_key in {"squadron", "squadroncarrier"}
    source_jump = jumps[0]
    normalized_used_capacity = (
        used_capacity if used_capacity is not None else result.get("capacity_used")
    )
    normalized_calculate_fuel = (
        calculate_starting_fuel
        if calculate_starting_fuel is not None
        else result.get("calculate_starting_fuel")
    )
    return {
        "job": str(job),
        "url": f"https://spansh.co.uk/fleet-carrier/results/{job}",
        "source": source_record,
        "destinations": requested,
        "carrier_type": "squadron" if squadron else "fleet",
        "used_capacity_t": normalized_used_capacity,
        "calculate_starting_fuel": normalized_calculate_fuel,
        "total_distance_ly": sum(float(row.get("distance_ly") or 0) for row in jumps[1:]),
        "fuel_required_t": sum(int(float(row.get("fuel_used_t") or 0)) for row in jumps[1:]),
        "starting_tank_t": source_jump.get("fuel_remaining_t"),
        "starting_market_tritium_t": source_jump.get("tritium_market_t"),
        "starting_load_t": source_jump.get("restock_t"),
        "jumps": jumps,
    }


def plotted_systems(job):
    """The systems of any finished Spansh plotter result (neutron, exact,
    riches or carrier), in order, with their places: for importing a
    community expedition's Spansh link (5.6.1)."""
    data = _call("GET", f"results/{job}", ttl=0)
    if data.get("status") != "ok":
        raise SpanshError("That Spansh route is still plotting, or has expired: try again shortly.")
    result = data.get("result") or {}
    rows = result.get("system_jumps") or result.get("jumps") or result.get("systems") or []
    systems = []
    for row in rows if isinstance(rows, list) else ():
        name = (row.get("system") or row.get("name")) if isinstance(row, dict) else None
        if name:
            systems.append({"name": str(name), "coords": _xyz(row), "neutron": bool(row.get("neutron_star"))})
    if not systems:
        raise SpanshError("Spansh's result has no systems in it.")
    return systems


def fleet_carrier_job_id(reference):
    """Return a real Spansh result UUID, never a plausible system name."""
    value = str(reference or "").strip()
    candidate = value.split("#", 1)[0].split("?", 1)[0].rstrip("/").rsplit("/", 1)[-1]
    return candidate if FLEET_CARRIER_JOB_RE.fullmatch(candidate) else None


def import_fleet_carrier_route(reference):
    """Import a completed Spansh Fleet Carrier result URL or job id."""
    job = fleet_carrier_job_id(reference)
    if not job:
        raise SpanshError(
            "Paste a Spansh Fleet Carrier result URL or UUID; system names are destinations."
        )

    deadline = time.monotonic() + MAX_WAIT_SECONDS
    while time.monotonic() < deadline:
        try:
            response = requests.get(
                f"{BASE}/results/{job}", headers=HEADERS, timeout=POLL_TIMEOUT,
            )
        except requests.RequestException as exc:
            raise SpanshError(f"Could not import the Spansh route: {exc}") from exc
        if response.status_code >= 400:
            raise SpanshError(_error_text(response))
        try:
            data = response.json()
        except ValueError as exc:
            raise SpanshError("Spansh returned invalid route data.") from exc
        status = data.get("status")
        if status == "ok":
            return _normalize_fleet_carrier_result(data.get("result"), job)
        if status in ("queued", "processing"):
            time.sleep(1.5)
            continue
        raise SpanshError(f"Spansh route import failed: {data.get('error') or status}")
    raise SpanshError("The Spansh route is still processing; try the import again.")


def fleet_carrier_route(
    source,
    destinations,
    *,
    source_id64=None,
    used_capacity=0,
    carrier_type="fleet",
    calculate_starting_fuel=True,
    tritium_fuel=0,
    tritium_stored=0,
    refuel_destinations=None,
):
    """Plot a Fleet/Squadron Carrier route using Spansh's live route service.

    The current Spansh web client submits system id64 values to
    ``/api/fleetcarrier/route`` and polls the normal results endpoint. Keep the
    response normalisation here so UI code never depends on its raw shape.
    """
    source_record = resolve_system(source, source_id64)
    requested = []
    seen = {source_record["id64"]}
    for value in destinations or []:
        record = resolve_system(value)
        if record["id64"] in seen:
            continue
        seen.add(record["id64"])
        requested.append(record)
    if not requested:
        raise SpanshError("Add at least one unvisited carrier destination.")

    carrier_key = str(carrier_type or "fleet").casefold()
    squadron = carrier_key in {"squadron", "squadroncarrier"}
    capacity = 60_000 if squadron else 25_000
    mass = 15_000 if squadron else 25_000
    try:
        used = max(0, min(capacity, int(used_capacity or 0)))
    except (TypeError, ValueError):
        used = 0

    payload = {
        "source": source_record["id64"],
        "destinations": [row["id64"] for row in requested],
        "capacity": capacity,
        "mass": mass,
        "capacity_used": used,
        "calculate_starting_fuel": 1 if calculate_starting_fuel else 0,
    }
    if calculate_starting_fuel:
        refuel_ids = []
        for value in refuel_destinations or []:
            refuel_ids.append(resolve_system(value)["id64"])
        if refuel_ids:
            payload["refuel_destinations"] = refuel_ids
    else:
        payload["fuel_loaded"] = max(0, min(1000, int(tritium_fuel or 0)))
        payload["tritium_stored"] = max(0, int(tritium_stored or 0))

    result, job = submit_and_poll("fleetcarrier/route", payload, include_job=True)
    return _normalize_fleet_carrier_result(
        result, job, source=source_record, destinations=requested,
        carrier_type="squadron" if squadron else "fleet", used_capacity=used,
        calculate_starting_fuel=bool(calculate_starting_fuel),
    )


def riches_route(
    from_system,
    to_system=None,
    jump_range=30.0,
    radius=50,
    max_results=30,
    max_distance=1000,
    min_value=300000,
    use_mapping_value=True,
    loop=True,
):
    if not from_system:
        raise SpanshError("No starting system known yet.")
    payload = {
        "from": from_system,
        "to": to_system or from_system,
        "range": float(jump_range),
        "radius": int(radius),
        "max_results": int(max_results),
        "max_distance": int(max_distance),
        "min_value": int(min_value),
        "use_mapping_value": 1 if use_mapping_value else 0,
        "loop": 1 if loop else 0,
    }
    result = submit_and_poll("riches/route", payload)
    systems = []
    for hop in result if isinstance(result, list) else []:
        bodies = []
        for body in hop.get("bodies") or []:
            bodies.append({
                "name": body.get("name"),
                "type": body.get("subtype") or body.get("type"),
                "terraformable": bool(body.get("is_terraformable")),
                "dist_ls": body.get("distance_to_arrival"),
                "map_value": body.get("estimated_mapping_value"),
                "scan_value": body.get("estimated_scan_value"),
            })
        systems.append({
            "system": hop.get("name") or hop.get("system_name"),
            "jumps": hop.get("jumps"),
            "bodies": bodies,
            "total_value": sum((b["map_value"] or b["scan_value"] or 0) for b in bodies),
        })
    return systems


def exploration_body_search(
    reference_system,
    mode="biology",
    max_distance=500,
    min_signals=1,
    max_results=30,
):
    """Search Spansh's known body catalogue for exploration signals.

    The response remains explicitly catalogue-backed: this is not a claim
    that systems absent from EDDN/community records contain no such signals.
    """
    reference = str(reference_system or "").strip()
    if not reference:
        raise SpanshError("No reference system known yet.")
    mode = scout_mode(mode)
    signal = SIGNAL_MODES.get(mode)
    if signal is None and mode != "route":
        raise SpanshError("High-value searches use the riches route service.")
    try:
        radius = max(1, min(10_000, int(float(max_distance))))
        minimum = max(1, min(100, int(float(min_signals))))
        limit = max(1, min(100, int(float(max_results))))
    except (TypeError, ValueError, OverflowError) as exc:
        raise SpanshError("Exploration Scout search values are invalid.") from exc
    filters = {"distance": {"min": 0, "max": radius}}
    if signal:
        filters["signals"] = [{"name": signal, "value": [minimum, 100]}]
    body = {
        "filters": filters,
        "sort": [{"distance": {"direction": "asc"}}],
        "size": limit,
        "page": 0,
        "reference_system": reference,
    }
    try:
        response = requests.post(
            f"{BASE}/bodies/search", json=body, headers=HEADERS,
            timeout=SUBMIT_TIMEOUT,
        )
    except requests.RequestException as exc:
        raise SpanshError(f"Could not reach Spansh: {exc}") from exc
    if response.status_code >= 400:
        raise SpanshError(_error_text(response))
    try:
        payload = response.json()
    except ValueError as exc:
        raise SpanshError("Spansh returned invalid body-search data.") from exc
    if not isinstance(payload, dict):
        raise SpanshError("Spansh returned invalid body-search data.")
    result = normalise_body_prospects(payload, mode)
    result["reference"] = result.get("reference") or reference
    result["results"] = (result.get("results") or [])[:limit]
    return result


def bio_landmarks(reference_system, max_distance=500, size=80):
    """5.7.7: bodies near a system with biology others have logged, nearest
    first, each with its species and colours: ``[{system, body, distance,
    coords, system_id64, variants: [(species, colour), ...]}]``. For Crew
    Orders, which pick out the ones missing from your Codex."""
    reference = str(reference_system or "").strip()
    if not reference:
        raise SpanshError("No reference system known yet.")
    body = {
        "filters": {"distance": {"min": 0, "max": max(1, min(5000, int(max_distance)))},
                    "signals": [{"name": "Biological", "value": [1, 100]}]},
        "sort": [{"distance": {"direction": "asc"}}],
        "size": max(1, min(200, int(size))), "page": 0, "reference_system": reference,
    }
    try:
        response = requests.post(f"{BASE}/bodies/search", json=body, headers=HEADERS, timeout=SUBMIT_TIMEOUT)
    except requests.RequestException as exc:
        raise SpanshError(f"Could not reach Spansh: {exc}") from exc
    if response.status_code >= 400:
        raise SpanshError(_error_text(response))
    try:
        payload = response.json()
    except ValueError as exc:
        raise SpanshError("Spansh returned invalid body-search data.") from exc
    rows = []
    for raw in (payload or {}).get("results") or () if isinstance(payload, dict) else ():
        if not isinstance(raw, dict):
            continue
        variants = []
        for item in raw.get("landmarks") or ():
            if not isinstance(item, dict) or not item.get("variant"):
                continue
            pair = (str(item.get("subtype") or "").strip(), str(item.get("variant") or "").strip())
            if pair[0] and pair not in variants:
                variants.append(pair)
        if not variants:
            continue
        coords = [raw.get("system_x"), raw.get("system_y"), raw.get("system_z")]
        try:
            coords = [float(value) for value in coords]
        except (TypeError, ValueError):
            coords = None
        rows.append({"system": raw.get("system_name"), "body": raw.get("name"), "distance": raw.get("distance"),
                     "coords": coords, "system_id64": raw.get("system_id64"), "variants": variants})
    return rows


def _xyz(row):
    """A Spansh system's [x, y, z], or None."""
    try:
        coords = [float(row.get(axis)) for axis in ("x", "y", "z")]
    except (AttributeError, TypeError, ValueError):
        return None
    return coords


def neutron_route(from_system, to_system, jump_range, efficiency=60, supercharge_multiplier=4):
    if not from_system:
        raise SpanshError("No starting system known yet.")
    if not to_system:
        raise SpanshError("No destination system given.")
    payload = {
        "from": from_system,
        "to": to_system,
        "range": float(jump_range),
        "efficiency": int(efficiency),
        "supercharge_multiplier": 6 if int(supercharge_multiplier) == 6 else 4,
    }
    result = submit_and_poll("route", payload)
    jumps = result.get("system_jumps") if isinstance(result, dict) else None
    if not jumps:
        raise SpanshError("Spansh returned no route.")
    return {
        "total_jumps": result.get("total_jumps"),
        "waypoints": [
            {
                "system": j.get("system"),
                "distance_jumped": j.get("distance_jumped"),
                "distance_left": j.get("distance_left"),
                "neutron": bool(j.get("neutron_star")),
                "jumps": j.get("jumps"),
                # Where it is (the Galaxy Minimap draws the trip, 5.5.3.7).
                "coords": _xyz(j),
                "supercharge_multiplier": 6 if int(supercharge_multiplier) == 6 else 4,
            }
            for j in jumps
        ],
    }


def station_search(reference_system, module=None, ship=None, size=20):
    global MODULE_RE
    if not reference_system:
        raise SpanshError("No reference system known yet.")
    if MODULE_RE is None:
        # (\S.*) instead of (.+): the latter can backtrack polynomially against
        # the preceding \s+ on pathological all-whitespace input (ReDoS).
        MODULE_RE = re.compile(r"^(\d)\s*([A-EI])\s+(\S.*)$", re.IGNORECASE)
    filters = {}
    if module:
        match = MODULE_RE.match(module.strip())
        if match:
            filters["modules"] = [{
                "class": [match.group(1)],
                "rating": [match.group(2).upper()],
                "name": [match.group(3).strip().title()],
            }]
        else:
            filters["modules"] = [{"name": [module.strip().title()]}]
    elif ship:
        filters["ships"] = {"value": [ship.strip()]}
    else:
        raise SpanshError("Give a module or ship to search for.")
    body = {
        "filters": filters,
        "sort": [{"distance": {"direction": "asc"}}],
        "size": int(size),
        "page": 0,
        "reference_system": reference_system,
    }
    try:
        resp = requests.post(f"{BASE}/stations/search", json=body, headers=HEADERS, timeout=SUBMIT_TIMEOUT)
    except requests.RequestException as exc:
        raise SpanshError(f"Could not reach Spansh: {exc}") from exc
    if resp.status_code >= 400:
        raise SpanshError(_error_text(resp))
    return [
        {
            "station": s.get("name"),
            "system": s.get("system_name"),
            "distance": round(s.get("distance") or 0, 1),
            "dist_ls": s.get("distance_to_arrival"),
            "type": s.get("type"),
            "large_pad": bool(s.get("has_large_pad")),
            "updated_at": s.get("outfitting_updated_at") or s.get("shipyard_updated_at") or s.get("updated_at"),
        }
        for s in resp.json().get("results") or []
    ]


def material_traders(reference_system, kind, size=8, coords=None):
    """Return nearby Raw, Manufactured, or Encoded material traders."""
    if not reference_system and not (coords and len(coords) == 3):
        raise SpanshError("No reference system known yet.")
    body = {
        "filters": {"material_trader": {"value": [str(kind).title()]}},
        "sort": [{"distance": {"direction": "asc"}}],
        "size": int(size),
        "page": 0,
    }
    if reference_system:
        body["reference_system"] = reference_system
    else:
        body["reference_coords"] = {"x": coords[0], "y": coords[1], "z": coords[2]}
    try:
        resp = requests.post(f"{BASE}/stations/search", json=body, headers=HEADERS, timeout=SUBMIT_TIMEOUT)
        if resp.status_code >= 400 and coords and len(coords) == 3 and reference_system:
            body.pop("reference_system", None)
            body["reference_coords"] = {"x": coords[0], "y": coords[1], "z": coords[2]}
            resp = requests.post(f"{BASE}/stations/search", json=body, headers=HEADERS, timeout=SUBMIT_TIMEOUT)
    except requests.RequestException as exc:
        raise SpanshError(f"Could not reach Spansh: {exc}") from exc
    if resp.status_code >= 400:
        raise SpanshError(_error_text(resp))
    return [
        {
            "station": row.get("name"),
            "system": row.get("system_name"),
            "distance": round(row.get("distance") or 0, 1),
            "dist_ls": row.get("distance_to_arrival"),
            "large_pad": bool(row.get("has_large_pad")),
        }
        for row in resp.json().get("results") or []
    ]


def service_stations(reference_system, service, size=8, coords=None, broker=None):
    """Return nearby stations offering a named service; ``broker`` ("Guardian" or "Human") keeps to that
    kind of technology broker. Each row says which kind its broker or material trader is."""
    if not reference_system and not (coords and len(coords) == 3):
        raise SpanshError("No reference system known yet.")
    if not service:
        raise SpanshError("Enter a station service to search for.")
    body = {
        "filters": {"services": [{"name": [service]}], **({"technology_broker": {"value": [broker]}} if broker else {})},
        "sort": [{"distance": {"direction": "asc"}}],
        "size": int(size), "page": 0,
    }
    if reference_system:
        body["reference_system"] = reference_system
    else:
        body["reference_coords"] = {"x": coords[0], "y": coords[1], "z": coords[2]}
    try:
        resp = requests.post(f"{BASE}/stations/search", json=body, headers=HEADERS, timeout=SUBMIT_TIMEOUT)
        if resp.status_code >= 400 and coords and len(coords) == 3 and reference_system:
            body.pop("reference_system", None)
            body["reference_coords"] = {"x": coords[0], "y": coords[1], "z": coords[2]}
            resp = requests.post(f"{BASE}/stations/search", json=body, headers=HEADERS, timeout=SUBMIT_TIMEOUT)
    except requests.RequestException as exc:
        raise SpanshError(f"Could not reach Spansh: {exc}") from exc
    if resp.status_code >= 400:
        raise SpanshError(_error_text(resp))
    return [{
        "station": row.get("name"), "system": row.get("system_name"),
        "distance": round(row.get("distance") or 0, 1),
        "dist_ls": row.get("distance_to_arrival"), "type": row.get("type"),
        "large_pad": bool(row.get("has_large_pad")), "updated_at": row.get("updated_at"),
        "carrier": (row.get("type") or "") == "Drake-Class Carrier",
        # Which kind of technology broker (Guardian or Human) or material trader (Raw, Manufactured, Encoded) it is.
        "broker": row.get("technology_broker") or "", "trader": row.get("material_trader") or "",
        "market_id": row.get("market_id"),
    } for row in resp.json().get("results") or []]


# -- trading (5.5.2.6): the endpoints spansh.co.uk/trade itself uses ----------
TRADE_ROUTE_FIELDS = (
    "system", "station", "starting_capital", "max_cargo", "max_hop_distance", "max_hops",
    "max_system_distance", "max_price_age", "requires_large_pad", "allow_planetary",
    "allow_player_owned", "allow_prohibited", "allow_restricted_access", "permit", "unique",
)


def trade_route(form, on_state=None, should_stop=None):
    """The trade router: hops from a station, each with what to buy and sell.
    Returns ``(result, job)``; ``form`` uses TRADE_ROUTE_FIELDS."""
    payload = {key: form[key] for key in TRADE_ROUTE_FIELDS if form.get(key) not in (None, "")}
    if not payload.get("system") or not payload.get("station"):
        raise SpanshError("A trade route starts from a station: give its system and station.")
    return submit_and_poll("trade/route", payload, include_job=True, max_wait=180, on_state=on_state, should_stop=should_stop)


def _get_json(path, ttl=CACHE_TTL_S):
    return _call("GET", path, ttl=ttl)


def station_types():
    """Every kind of station Spansh lists (kept for a day)."""
    reply = _call("GET", "stations/field_values/type", ttl=86400)
    return [str(value) for value in (reply or {}).get("values") or () if value]


def commodity_stations(kind, reference_system, commodity, amount=1, size=30,
                       large_pad=False, carriers=True, planetary=True, radius=None, sort="distance", max_age_days=None):
    """Stations near a system that buy (``kind`` "sell": where to sell it) or
    sell (``kind`` "buy": where to buy it) a commodity, by Spansh's exact
    English name, nearest first, each with its whole market.

    One ``stations/search`` that asks Spansh for just the nearest stations
    with enough demand (or supply), about half a second, where the old
    ``/commodity`` lookup sent megabytes and took 15 to 30 seconds. The pad,
    carrier and planetary choices are filtered by Spansh too, so the nearest
    ``size`` are all ones you can use. ``radius`` (light years) keeps the
    search within that distance; ``sort`` "price" asks for the best payers
    (or the cheapest sellers) first instead of the nearest. ``max_age_days``
    limits market reports using Spansh's relative timestamp filter."""
    if kind not in ("buy", "sell"):
        raise ValueError(kind)
    if not reference_system or not commodity:
        raise SpanshError("Give a system and a commodity to search for.")
    side = "demand" if kind == "sell" else "supply"
    price = "sell_price" if kind == "sell" else "buy_price"
    wanted = {"name": str(commodity),
              side: {"value": [max(1, int(amount or 1)), 999999999], "comparison": "<=>"},
              price: {"value": [1, 999999999], "comparison": "<=>"}}
    filters = {"market": [wanted]}
    if max_age_days is not None:
        days = max(1, int(max_age_days))
        filters["market_updated_at"] = {"comparison": "<=>", "value": [f"now-{days}d", "now"]}
    if large_pad:
        filters["has_large_pad"] = {"value": True}
    if not planetary:
        filters["is_planetary"] = {"value": False}
    if not carriers:
        try:
            types = [name for name in station_types() if "carrier" not in name.casefold()]
        except SpanshError:
            types = []
        if types:
            filters["type"] = {"value": types}
    if radius:
        filters["distance"] = {"min": 0, "max": max(1, min(20_000, int(float(radius))))}
    order = [{"distance": {"direction": "asc"}}]
    if sort == "price":
        order = [{f"market_{price}": [{"name": str(commodity), "direction": "desc" if kind == "sell" else "asc"}]}]
    body = {"filters": filters, "sort": order,
            "size": max(1, min(100, int(size or 30))), "reference_system": str(reference_system)}
    return _call("POST", "stations/search", body=body)


def station_market(market_id, fresh=False):
    """One station and its market (``/api/station/<market id>``): kept a few
    minutes, or asked again when ``fresh`` (checking a route's prices)."""
    return _get_json(f"station/{int(market_id)}", ttl=0 if fresh else 180)


def system_id64(system_name):
    """A system's exact name and id64, from Spansh's system search (kept a
    day). The name must match: Spansh's first guess is not good enough."""
    wanted = str(system_name or "").strip()
    if not wanted:
        raise SpanshError("Give a system name.")
    found = _call("GET", "search/systems", params={"q": wanted}, ttl=86400)
    match = next((row for row in found.get("results") or () if str(row.get("name") or "").casefold() == wanted.casefold()), None)
    if not match or match.get("id64") is None:
        raise SpanshError(f"Spansh doesn't know a system called {wanted}. Check the spelling.")
    return str(match.get("name") or wanted), int(match["id64"])


def _dump_station(row, body=None):
    """One station of a system dump, cut to what trading needs."""
    market = row.get("market") if isinstance(row.get("market"), dict) else {}
    goods = [{key: item.get(key) for key in ("name", "category", "buyPrice", "sellPrice", "supply", "demand")}
             for item in market.get("commodities") or () if isinstance(item, dict) and item.get("name")]
    if not goods or not row.get("name"):
        return None
    return {"name": row["name"], "id": row.get("id"), "type": row.get("type"),
            "distanceToArrival": row.get("distanceToArrival"), "landingPads": row.get("landingPads") or {},
            "body": body, "updateTime": market.get("updateTime") or row.get("updateTime"), "commodities": goods}


def system_body_dump(system_name, id64=None):
    """Full public architecture for the System Map; separate from market-only dumps."""
    if id64 is None:
        _name, id64 = system_id64(system_name)
    return (_call("GET", f"dump/{int(id64)}", timeout=30) or {}).get("system") or {}


def system_dump(id64):
    """Every station in a system with its whole market, in one request
    (``/api/dump/<id64>``): orbital stations at the top level, surface
    ports and settlements under their bodies. The dump is big (about 2 MB
    for Sol), so it is trimmed to the stations with a market and kept,
    trimmed, for ten minutes. Fleet carriers parked there are listed too."""
    key = f"dump-markets/{int(id64)}"
    cached = _cache_get(key, CACHE_TTL_S)
    if cached is not None:
        return cached
    system = (_call("GET", f"dump/{int(id64)}", ttl=0, timeout=60) or {}).get("system") or {}
    stations = [_dump_station(row) for row in system.get("stations") or () if isinstance(row, dict)]
    for body in system.get("bodies") or ():
        if isinstance(body, dict):
            stations += [_dump_station(row, body.get("name")) for row in body.get("stations") or () if isinstance(row, dict)]
    out = {"name": system.get("name") or "", "id64": system.get("id64") or int(id64),
           "stations": [row for row in stations if row]}
    _cache_put(key, out)
    return out


def system_stations(system_name):
    """A system's stations that have a market, by Spansh's exact names:
    ``(system, [{"name", "type", "market_id", "arrival_ls", "carrier"}])``.
    The trade router only accepts a station it knows, spelled its way."""
    name, id64 = system_id64(system_name)
    record = _get_json(f"system/{id64}", ttl=3600).get("record") or {}
    stations = []
    for row in record.get("stations") or ():
        if not row.get("has_market") or not row.get("name"):
            continue
        kind = str(row.get("type") or "")
        stations.append({"name": row["name"], "type": kind, "market_id": row.get("market_id"),
                         "arrival_ls": row.get("distance_to_arrival"), "carrier": "carrier" in kind.casefold()})
    stations.sort(key=lambda row: (row["carrier"], row["arrival_ls"] if row["arrival_ls"] is not None else 1e12))
    return record.get("name") or name, stations


def market_field_values():
    """Every commodity Spansh knows, with the best buy and sell prices anywhere."""
    return _get_json("stations/field_values/market", ttl=6 * 3600)


def _error_text(resp):
    try:
        detail = resp.json().get("error")
    except ValueError:
        detail = None
    return f"Spansh error ({resp.status_code}): {detail or resp.text[:200]}"


# -- 5.7.8: Explore & Survey's Nearby, Search and Plot Route ------------------------------------------
# The calls and their answers' shapes follow ED-Outrider (github.com/weslocke/ED-Outrider, GPLv3), which
# checked each one against the live site.

SEARCH_PAGE = 100
SPHERE_MAX_PAGES = 12
LEGACY_CUTOFF = "2022-11-29"


def _coords(coords):
    try:
        x, y, z = (float(value) for value in coords[:3])
    except (TypeError, ValueError, IndexError):
        raise SpanshError("No position for that system yet.")
    return {"x": x, "y": y, "z": z}


def systems_sphere(coords, radius, max_pages=SPHERE_MAX_PAGES, ttl=600):
    """Every system Spansh knows within ``radius`` ly of ``coords``, nearest
    first, with the search's own body list (types and values, no signals)."""
    centre = _coords(coords)
    results, page, count = [], 0, None
    while page < max_pages:
        body = {"filters": {"distance": {"min": "0", "max": str(float(radius) + 0.5)}},
                "reference_coords": centre, "sort": [{"distance": {"direction": "asc"}}],
                "size": SEARCH_PAGE, "page": page}
        data = _call("POST", "systems/search", body=body, ttl=ttl)
        batch = data.get("results") or []
        results += [row for row in batch if isinstance(row, dict)]
        count = data.get("count", 0)
        if len(results) >= count or not batch:
            break
        page += 1
    return {"results": results, "count": count if count is not None else len(results),
            "complete": count is None or len(results) >= count}


def populated_systems(coords, radius, max_pages=8, ttl=1800):
    """5.8.7: every populated system within ``radius`` ly of ``coords``, nearest first, with its factions, their
    states and allegiances (``minor_faction_presences``): for the Materials page's High Grade Emission search."""
    centre = _coords(coords)
    results, page, count = [], 0, None
    while page < max_pages:
        body = {"filters": {"distance": {"min": "0", "max": str(float(radius))},
                            "population": {"comparison": "<=>", "value": [1, 100_000_000_000]}},
                "reference_coords": centre, "sort": [{"distance": {"direction": "asc"}}], "size": SEARCH_PAGE, "page": page}
        data = _call("POST", "systems/search", body=body, ttl=ttl)
        batch = data.get("results") or []
        results += [row for row in batch if isinstance(row, dict)]
        count = data.get("count", 0)
        if len(results) >= count or not batch:
            break
        page += 1
    return {"results": results, "count": count if count is not None else len(results),
            "complete": count is None or len(results) >= count}


def system_dump_full(id64, ttl=6 * 3600):
    """One system's whole Spansh dump (bodies with signals, rings, landability),
    kept a few hours on disk; stations cut out, they're big and unused here."""
    key = f"dump-bodies/{int(id64)}"
    cached = _cache_get(key, ttl)
    if cached is not None:
        return cached
    system = (_call("GET", f"dump/{int(id64)}", ttl=0, timeout=45) or {}).get("system") or {}
    keep = {k: v for k, v in system.items() if k not in ("stations", "factions", "controllingFaction", "powers")}
    bodies = []
    for body in system.get("bodies") or ():
        if isinstance(body, dict):
            bodies.append({k: v for k, v in body.items() if k not in ("stations", "materials", "solidComposition")})
    keep["bodies"] = bodies
    _cache_put(key, keep)
    return keep


def body_search(filters, coords, radius, size=SEARCH_PAGE, max_pages=5, sort=None, ttl=600):
    """Spansh's body search round a point: (bodies, count, cut). ``cut`` is the
    distance of the last body fetched when more matched than were fetched."""
    centre = _coords(coords)
    results, page, count = [], 0, 0
    while page < max_pages:
        body = {"filters": dict(filters or {}, distance={"min": "0", "max": str(float(radius))}),
                "reference_coords": centre, "sort": sort or [{"distance": {"direction": "asc"}}],
                "size": int(size), "page": page}
        data = _call("POST", "bodies/search", body=body, ttl=ttl)
        batch = [row for row in data.get("results") or [] if isinstance(row, dict)]
        results += batch
        count = data.get("count", 0)
        if len(results) >= count or not batch:
            return results, count, None
        page += 1
    return results, count, results[-1].get("distance") if results else None


def systems_search(filters, coords, radius, size=SEARCH_PAGE, max_pages=3, ttl=600):
    """Spansh's system search with filters round a point: (systems, count)."""
    centre = _coords(coords)
    results, page, count = [], 0, 0
    while page < max_pages:
        body = {"filters": dict(filters or {}, distance={"min": "0", "max": str(float(radius))}),
                "reference_coords": centre, "sort": [{"distance": {"direction": "asc"}}],
                "size": int(size), "page": page}
        data = _call("POST", "systems/search", body=body, ttl=ttl)
        batch = [row for row in data.get("results") or [] if isinstance(row, dict)]
        results += batch
        count = data.get("count", 0)
        if len(results) >= count or not batch:
            break
        page += 1
    return results, count


def systems_by_name(names, ttl=3600):
    """Spansh's search rows (with their bodies) for up to 100 systems by exact name."""
    names = [str(name) for name in names if name][:100]
    if not names:
        return []
    body = {"filters": {"name": {"value": names}}, "sort": [], "size": len(names), "page": 0}
    return [row for row in (_call("POST", "systems/search", body=body, ttl=ttl).get("results") or []) if isinstance(row, dict)]


def system_lookup(name):
    """{name, id64, coords} for a system Spansh knows, by exact name."""
    exact, id64 = system_id64(name)
    record = _get_json(f"system/{id64}", ttl=86400).get("record") or {}
    return {"name": record.get("name") or exact, "id64": str(id64),
            "coords": [record.get("x"), record.get("y"), record.get("z")] if record.get("x") is not None else None,
            "record": record}


def _job(path, params, method="POST", max_wait=120, should_stop=None):
    """A Spansh route job with form fields (a list value repeats the field) or a query."""
    try:
        if method == "GET":
            resp = http().get(f"{BASE}/{path}", params=params, timeout=SUBMIT_TIMEOUT)
        else:
            resp = http().post(f"{BASE}/{path}", data=params, timeout=SUBMIT_TIMEOUT)
    except requests.RequestException as exc:
        raise SpanshError(f"Could not reach Spansh: {exc}") from exc
    try:
        data = resp.json()
    except ValueError:
        data = {}
    if isinstance(data, dict) and data.get("error"):
        raise SpanshError(f"Spansh: {data['error']}")
    if resp.status_code >= 400:
        raise SpanshError(_error_text(resp))
    if isinstance(data, dict) and data.get("result") is not None:
        return data["result"]
    job = data.get("job") if isinstance(data, dict) else None
    if not job:
        raise SpanshError("Spansh sent neither a route nor a job to wait for.")
    deadline = time.monotonic() + max_wait
    polls = 0
    while time.monotonic() < deadline:
        if should_stop and should_stop():
            raise SpanshError("Stopped.")
        try:
            poll = http().get(f"{BASE}/results/{job}", timeout=POLL_TIMEOUT)
        except requests.RequestException as exc:
            raise SpanshError(f"Lost connection to Spansh: {exc}") from exc
        try:
            answer = poll.json()
        except ValueError:
            answer = {}
        if isinstance(answer, dict) and answer.get("error"):
            raise SpanshError(f"Spansh: {answer['error']}")
        if poll.status_code >= 400:
            raise SpanshError(_error_text(poll))
        if answer.get("status") == "ok" or answer.get("result") is not None:
            return answer.get("result")
        polls += 1
        time.sleep(0.5 if polls <= 4 else 1.0 if polls <= 10 else 1.5)
    raise SpanshError("Spansh took too long to plot the route: try again later.")


def _num(value, conv=float):
    try:
        out = conv(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return out


def route_rows(plotter, result):
    """A finished exact or neutron route as rows, the start first:
    {system, id64, coords, distance, fuel_used, fuel_left, neutron, refuel, jumps, remaining}."""
    if not isinstance(result, dict):
        raise SpanshError("Spansh sent a route in a shape we don't know.")
    raw = result.get("jumps") if plotter == "exact" else result.get("system_jumps")
    if not isinstance(raw, list):
        raise SpanshError("Spansh sent a route in a shape we don't know.")
    rows = []
    for hop in raw:
        if not isinstance(hop, dict):
            continue
        name = hop.get("name") if plotter == "exact" else hop.get("system")
        if not isinstance(name, str) or not name.strip():
            continue
        row = {"system": name.strip(), "id64": str(hop.get("id64") or "") or None, "coords": _xyz(hop)}
        if plotter == "exact":
            row.update(distance=_num(hop.get("distance")), fuel_used=_num(hop.get("fuel_used")),
                       fuel_left=_num(hop.get("fuel_in_tank")), neutron=bool(hop.get("has_neutron")),
                       refuel=bool(hop.get("must_refuel")), jumps=0 if not rows else 1,
                       remaining=_num(hop.get("distance_to_destination")))
        else:
            row.update(distance=_num(hop.get("distance_jumped")), fuel_used=None, fuel_left=None,
                       neutron=bool(hop.get("neutron_star")), refuel=False,
                       jumps=max(0, _num(hop.get("jumps"), int) or 0) if rows else 0,
                       remaining=_num(hop.get("distance_left")))
        rows.append(row)
    if len(rows) < 2:
        raise SpanshError("Spansh found no route between those systems.")
    return rows


def exact_route(source, destination, figures, cargo=0, *, supercharged=False, use_supercharge=True,
                injections=False, exclude_secondary=False, optimal_mass=None, should_stop=None):
    """Spansh's exact plotter (generic/route): every jump with its fuel and
    refuel stops, from the ship's own figures (outrider.fsd.fleet_figures)."""
    reserve = figures.get("fuel_reserve") or 0
    params = {"source": source, "destination": destination, "is_supercharged": int(bool(supercharged)),
              "use_supercharge": int(bool(use_supercharge)), "use_injections": int(bool(injections)),
              "exclude_secondary": int(bool(exclude_secondary)), "fuel_power": figures["fuel_power"],
              "fuel_multiplier": figures["fuel_multiplier"], "optimal_mass": optimal_mass or figures["optimal_mass"],
              "supercharge_multiplier": figures.get("supercharge") or 4,
              "base_mass": round(figures["unladen"] + reserve, 3), "tank_size": figures["fuel_main"],
              "internal_tank_size": reserve, "max_fuel_per_jump": figures["max_fuel"],
              "range_boost": figures.get("booster_ly") or 0, "cargo": int(cargo or 0)}
    return route_rows("exact", _job("generic/route", params, method="GET", should_stop=should_stop))


def neutron_rows(source, destination, jump_range, efficiency=60, supercharge_multiplier=4, should_stop=None):
    params = {"from": source, "to": destination, "range": round(float(jump_range), 2), "efficiency": int(efficiency),
              "supercharge_multiplier": 6 if int(supercharge_multiplier) == 6 else 4}
    return route_rows("neutron", _job("route", params, should_stop=should_stop))


# Road to Riches and its relatives. The worlds' routes are the riches router
# asked for one body type, as Spansh's own pages do.
SURVEY_KINDS = {
    "riches": {"label": "Road to Riches", "path": "riches/route", "send": {}},
    "exo": {"label": "Expressway to Exomastery", "path": "exobiology/route", "send": {}},
    "elw": {"label": "Earth-like worlds", "path": "riches/route", "send": {"min_value": 1, "body_types": ["Earth-like world"], "use_mapping_value": 1}},
    "aw": {"label": "Ammonia worlds", "path": "riches/route", "send": {"min_value": 1, "body_types": ["Ammonia world"], "use_mapping_value": 1}},
    "tf": {"label": "Terraformable worlds", "path": "riches/route",
           "send": {"min_value": 100_000, "body_types": ["Rocky body", "High metal content world"], "use_mapping_value": 1}},
}


def survey_route(kind, source, jump_range, *, destination=None, radius=25, max_results=100, max_distance=50,
                 min_value=1_000_000, use_mapping_value=True, avoid_thargoids=True, loop=True, should_stop=None):
    spec = SURVEY_KINDS[kind]
    params = {"from": source, "range": round(float(jump_range), 2), "radius": int(radius),
              "max_results": int(max_results), "max_distance": int(max_distance), "min_value": int(min_value),
              "use_mapping_value": int(bool(use_mapping_value)), "avoid_thargoids": int(bool(avoid_thargoids)),
              "loop": int(bool(loop))}
    if destination:
        params["to"] = destination
    if kind == "exo":
        params.pop("use_mapping_value", None)
    params.update(spec["send"])
    result = _job(spec["path"], params, should_stop=should_stop)
    return survey_rows(result)


def tourist_route(source, systems, jump_range, loop=False, should_stop=None):
    """A sweep: Spansh's tourist router flies the ticked systems in the best order."""
    params = {"source": source, "range": round(float(jump_range), 2), "loop": int(bool(loop)),
              "destination": [name for name in systems if name][:100]}
    result = _job("tourist/route", params, should_stop=should_stop)
    rows = []
    hops = result.get("system_jumps") if isinstance(result, dict) else result
    for hop in hops or ():
        if not isinstance(hop, dict):
            continue
        name = hop.get("system") or hop.get("name")
        if not name:
            continue
        rows.append({"system": name, "id64": str(hop.get("id64") or "") or None, "coords": _xyz(hop),
                     "jumps": _num(hop.get("jumps"), int) or 0, "distance": _num(hop.get("distance_jumped")),
                     "remaining": _num(hop.get("distance_left")), "bodies": [], "neutron": False, "refuel": False})
    if not rows:
        raise SpanshError("Spansh found no sweep through those systems.")
    return rows


def survey_rows(result):
    """Road to Riches' answer (a list of systems with bodies) as route rows."""
    if isinstance(result, dict):
        result = result.get("result") or result.get("systems") or []
    rows = []
    for hop in result or ():
        if not isinstance(hop, dict) or not hop.get("name"):
            continue
        bodies = []
        for body in hop.get("bodies") or ():
            if not isinstance(body, dict) or not body.get("name"):
                continue
            species = [{"name": lm.get("subtype"), "genus": lm.get("type"), "value": lm.get("value")}
                       for lm in body.get("landmarks") or () if isinstance(lm, dict)]
            bodies.append({"name": body.get("name"), "type": body.get("subtype") or body.get("type"),
                           "ls": body.get("distance_to_arrival"), "scan": body.get("estimated_scan_value"),
                           "map": body.get("estimated_mapping_value"), "terraformable": bool(body.get("is_terraformable")),
                           "species": species, "value": body.get("landmark_value")})
        rows.append({"system": hop["name"], "id64": str(hop.get("id64") or "") or None, "coords": _xyz(hop),
                     "jumps": _num(hop.get("jumps"), int) or 0, "bodies": bodies, "neutron": False, "refuel": False,
                     "distance": None, "remaining": None})
    if not any(row["bodies"] for row in rows):
        raise SpanshError("Spansh found nothing to visit with those settings: try further from the bubble, "
                          "a larger radius or a lower minimum value.")
    return rows
