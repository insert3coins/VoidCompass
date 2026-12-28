"""Where the overlays start on the screen you have, and the one move there of those nobody has put anywhere (6.0.3).

6.0.1's are bigger than they were and got new places to start; start-up undid the move there for everyone who updated."""

from voidcompass.core import display_scale
from voidcompass.core.overlay_registry import OVERLAY_SPEC_BY_ATTR, PLACED, SIZE_KEYS, overlay_size, overlay_text_scale

# These start at the right-hand edge of whatever screen you have, this far in.
AT_THE_EDGE, MARGIN = ("toast_hud", "achievement_hud"), 40
# GalNet's Ticker is a bar over everything else at the top, not a box down the side (6.0.4).
TICKER_PLACE = (360, 12)

# Where each has started in versions before this one: until 6.0.1, and in it and 6.0.2. Below 0 it's from the first screen's right-hand edge.
ONCE_PLACED = {
    "prospector_hud": ((30, 600),), "planet_materials_hud": ((820, 80),), "powerplay_hud": ((820, 490),), "cargo_hud": ((800, 400),), "carrier_hud": ((30, 180),), "station_info_hud": ((30, 380),),
    "survey_status_hud": ((30, 520),), "contact_scope_hud": ((1180, 250), (980, 64)), "jump_info_hud": ((680, 64), (980, 64)), "colony_needs_hud": ((1520, 120),), "trade_route_hud": ((1520, 480),),
    "expedition_hud": ((40, 560),), "orders_hud": ((1520, 640),), "rig_tracker_hud": ((1320, 400),), "rhino_map_hud": ((300, 600),), "ground_popup": ((1320, 160), (980, 64)),
    "galnet_ticker_hud": ((360, 12),), "stream_chat_hud": ((40, 300),), "galaxy_minimap_hud": ((40, 600),), "gravity_warning_hud": ((-330, 530),),
    "toast_hud": ((-440, 60),), "achievement_hud": ((-460, 230), (-460, 404))}


def is_ticker(attr, config):
    return attr == "galnet_ticker_hud" and overlay_size(config, attr) == "ticker"


def usual_size(attr, config, least=False):
    """How big an overlay usually is with your text size, in design pixels; or the least a list fits itself into."""
    from voidcompass.overlays.hud_moments import SIZE_BOX, hud_size
    if is_ticker(attr, config):
        from voidcompass.overlays.galnet_ticker_hud import ticker_options
        return ticker_options(config)["width"], round(SIZE_BOX["ticker"][1] * overlay_text_scale(config, attr))
    wide, tall = SIZE_BOX[hud_size(config)] if attr == "hud" else OVERLAY_SPEC_BY_ATTR[attr].default_size
    if least and attr in SIZE_KEYS:
        tall = min(tall, SIZE_BOX["standard"][1])
    larger = overlay_text_scale(config, attr)
    return round(wide * larger), round(tall * larger)


def starting_place(attr, config=None, spot=(0, 0)):
    """Where an overlay starts, in screen pixels, on the screen ``spot`` is on: its place on a screen at 100%, at this one's
    scaling, further out for larger text (the HUD's, or every overlay's), and all of it on there."""
    x, y = TICKER_PLACE if is_ticker(attr, config) else OVERLAY_SPEC_BY_ATTR[attr].default_position
    found = display_scale.screen_at(*spot)
    if found is None:
        return x, y
    (left, top, right, bottom), scale = found
    wide, tall = usual_size(attr, config, least=True)
    if attr in AT_THE_EDGE:
        x = (right - left) / scale - wide - MARGIN
    elif attr in PLACED:
        out = max(1, overlay_text_scale(config, "hud"), overlay_text_scale(config, ""))
        x, y = x * out, y * out
    return (max(left, min(left + round(x * scale), right - round(wide * scale))),
            max(top, min(top + round(y * scale), bottom - round(tall * scale))))


def starting_places():
    """{setting: number} for where each overlay starts for someone new."""
    places = {}
    for attr in PLACED:
        spec = OVERLAY_SPEC_BY_ATTR[attr]
        places[spec.x_key], places[spec.y_key] = starting_place(attr)
    return places


def once_placed(attr):
    """Every spot an overlay has started at in versions before this one, on the screens you have."""
    found = display_scale.screen_at(0, 0)
    return [(x if x >= 0 else found[0][2] + x, y) for x, y in ONCE_PLACED.get(attr, ()) if x >= 0 or found is not None]


def resized_place(attr, before, after):
    """Where an overlay goes when its size changes the place it starts at (GalNet's box and its Ticker), or None: one you've
    put somewhere yourself stays there."""
    if is_ticker(attr, before) == is_ticker(attr, after):
        return None
    spot = _spot(before, attr)
    started = {starting_place(attr, before, spot or (0, 0)), starting_place(attr, {key: before.get(key) for key in SIZE_KEYS.values()}), *once_placed(attr)}
    return starting_place(attr, after, spot or (0, 0)) if spot is None or spot in started else None


def _spot(profile, attr):
    """Where an overlay is, or None when that isn't saved."""
    spec = OVERLAY_SPEC_BY_ATTR[attr]
    try:
        return int(float(profile.get(spec.x_key))), int(float(profile.get(spec.y_key)))
    except (TypeError, ValueError):
        return spec.default_position if attr == "hud" else None


def _box(profile, attr, spot):
    """An overlay as it's drawn at ``spot``: (left, top, right, bottom) in screen pixels, or None off every screen."""
    (wide, tall), (x, y) = usual_size(attr, profile), spot
    if attr in SIZE_KEYS:           # its list fits the room below
        room = display_scale.room_below(x, y)
        tall = tall if room is None else max(usual_size(attr, profile, least=True)[1], min(tall, room))
    if attr in SIZE_KEYS or attr == "hud":          # the HUD's page keeps its window on the screen
        x, y = display_scale.keep_on_screen(x, y, wide, tall)
    found = display_scale.screen_at(x, y)
    if found is None:
        return x, y, x + wide, y + tall
    (left, top, right, bottom), scale = found
    return (x, y, x + round(wide * scale), y + round(tall * scale)) if left <= x < right and top <= y < bottom else None


def _covered(box, other):
    """How much of a box lies over another, in tenths."""
    if box is None or other is None:
        return 0
    wide, tall = min(box[2], other[2]) - max(box[0], other[0]), min(box[3], other[3]) - max(box[1], other[1])
    return round(10 * wide * tall / ((box[2] - box[0]) * (box[3] - box[1]))) if wide > 0 and tall > 0 else 0


def make_room(profile):
    """Each overlay nobody has moved goes to where it starts now. It stays where it is if more of it would lie over your HUD
    there, or as much over that and more over another you've put somewhere."""
    spots = {attr: _spot(profile, attr) for attr in OVERLAY_SPEC_BY_ATTR}
    on = {attr for attr, spec in OVERLAY_SPEC_BY_ATTR.items() if profile.get(spec.enabled_key, spec.default_enabled)}
    untouched = [attr for attr in ONCE_PLACED if spots[attr] in once_placed(attr)]
    hud = _box(profile, "hud", spots["hud"]) if "hud" in on else None
    yours = [_box(profile, attr, spot) for attr, spot in spots.items()
             if spot is not None and attr != "hud" and attr in on and attr not in untouched and spot != OVERLAY_SPEC_BY_ATTR[attr].default_position]

    def in_the_way(attr, spot):
        box = _box(profile, attr, spot)
        return box is None, _covered(box, hud), max((_covered(box, other) for other in yours), default=0)

    for attr in untouched:
        place = starting_place(attr, profile, spots[attr])
        if in_the_way(attr, place) <= in_the_way(attr, spots[attr]):
            spec = OVERLAY_SPEC_BY_ATTR[attr]
            profile[spec.x_key], profile[spec.y_key] = place
