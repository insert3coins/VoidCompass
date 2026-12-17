"""The hops of the route ahead, from Elite's own route or your saved stops: each system's name, star and distance, and how
far they come to. (The HUD's waypoint line is drawn from overlays/hud_moments.way_ahead.)"""

import math
from voidcompass.exploration.route_stars import is_scoopable


def _xyz(point):
    """Coordinates as a list, a tuple or a waypoint's {x, y, z}."""
    if isinstance(point, dict):
        point = (point.get("x"), point.get("y"), point.get("z"))
    return point


def _distance(a, b):
    a, b = _xyz(a), _xyz(b)
    if not a or not b:
        return None
    try:
        return math.sqrt(sum((float(x) - float(y)) ** 2 for x, y in zip(a, b)))
    except Exception:
        return None


def _waypoints_beyond(waypoints, route, entries):
    """5.7.8: Elite's route to the next stop of a longer one (a plotted route,
    an expedition), and the stops after it: [(waypoint, coords of the game
    route's last system)], or [] when the game route doesn't end on a stop."""
    if not route or not waypoints:
        return [], None
    end = str(route[-1] or "").strip().casefold()
    at = next((index for index, waypoint in enumerate(waypoints)
               if str(waypoint.get("name") or "").strip().casefold() == end), -1)
    if at < 0:
        return [], None
    last = entries[len(route) - 1] if len(entries) >= len(route) else {}
    return [waypoint for waypoint in waypoints[at + 1:] if not waypoint.get("visited")], (last or {}).get("StarPos")


def build_route_hops(current_coords, route_list, nav_route_entries, current_sys=None,
                      waypoint_manager=None, max_hops=12):
    """Returns (hops, truncated_count) for the upcoming route ahead of current position.

    Each hop is {"name": str, "dist": float|None, "scoopable": bool|None,
    "star_class": str}, where
    "dist" is the LY distance from the previous point (current position for
    the first hop). The game's active NavRoute.json is authoritative because it
    describes what the ship will actually fly. A pending commander-authored
    profile route is used only when Elite has no route plotted.
    """
    route = list(route_list or [])
    entries = list(nav_route_entries or [])
    waypoints = list(getattr(waypoint_manager, "waypoints", None) or [])
    pending = [wp for wp in waypoints if not wp.get("visited")]
    if pending and not route:
        hops = []
        prev_coords = current_coords
        for wp in pending[:max_hops]:
            coords = wp.get("coords")
            dist = waypoint_manager.get_distance(prev_coords, coords) if prev_coords and coords else None
            hops.append({
                "name": wp.get("name"), "dist": dist,
                "scoopable": wp.get("scoopable"), "star_class": str(wp.get("star_class") or ""),
            })
            if coords:
                prev_coords = coords
        return hops, max(0, len(pending) - len(hops))

    route_idx = -1
    if current_sys and current_sys != "---" and route:
        try:
            route_idx = route.index(current_sys)
        except ValueError:
            route_idx = -1

    if route_idx >= 0:
        upcoming_names = route[route_idx + 1:]
        upcoming_entries = entries[route_idx + 1:]
    else:
        upcoming_names = route
        upcoming_entries = entries

    hops = []
    prev_coords = current_coords
    beyond, _end = _waypoints_beyond(waypoints, route, entries)
    total_upcoming = len(upcoming_names) + len(beyond)
    for name, entry in zip(upcoming_names, upcoming_entries):
        coords = (entry or {}).get("StarPos")
        star_class = str((entry or {}).get("StarClass") or "").strip()
        hops.append({
            "name": name,
            "dist": _distance(prev_coords, coords),
            "scoopable": is_scoopable(star_class),
            "star_class": star_class,
        })
        if coords:
            prev_coords = coords
        if len(hops) >= max_hops:
            break
    # Then the rest of the plotted route, stop by stop.
    for waypoint in beyond:
        if len(hops) >= max_hops:
            break
        coords = waypoint.get("coords")
        hops.append({"name": waypoint.get("name"), "dist": _distance(prev_coords, coords),
                     "scoopable": waypoint.get("scoopable"), "star_class": str(waypoint.get("star_class") or ""), "plotted": True})
        if coords:
            prev_coords = coords

    truncated = max(0, total_upcoming - len(hops))
    return hops, truncated


def total_distance_text(hops, truncated=0):
    dists = [h["dist"] for h in hops if h.get("dist")]
    if not dists:
        return ""
    total = sum(dists)
    suffix = "+" if truncated else ""
    return f"{total:,.1f}{suffix} LY"
