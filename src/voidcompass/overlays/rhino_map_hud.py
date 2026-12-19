"""Rhino Map (5.5.18; redrawn 6.0.1): the ground round you while you work the Rhino, in an overlay of its own. It shows only while
there's ground to map (surface_map.wants_surface): in the Rhino, or while your rigs are out. The model is
surface_map.build_surface_map; web/rhino_map draws it."""

from voidcompass.overlays.colony_needs_hud import ColonyNeedsHUD, _integer

# Each size at 100%: how wide, and how tall with the line under it (and, but for Small, the row under that). The page has the same.
SIZES = {"small": (264, 284), "standard": (360, 404), "large": (500, 538)}
DEFAULT_SIZE = "standard"
# What the sizes were before 6.0.1: the map's width in pixels.
_ONCE = {"180": "small", "240": "standard", "320": "large"}


def rhino_map_size(config):
    size = str((config or {}).get("rhino_map_size") or "").casefold()
    size = _ONCE.get(size, size)
    return size if size in SIZES else DEFAULT_SIZE


class RhinoMapHUD(ColonyNeedsHUD):
    """Native window proxy for the Rhino Map page: shown while it has ground to map."""

    soon = None         # what it'll have on it before long, for its page to get ready with (rigs.py's _rhino_map_soon)

    def _position(self):
        return (_integer(self.config.get("rhino_map_hud_x"), 612),
                _integer(self.config.get("rhino_map_hud_y"), 660))
