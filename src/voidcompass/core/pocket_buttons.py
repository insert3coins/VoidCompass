"""The buttons under each of Pocket Deck's screens (6.0.1): the rows as they come, and what you've made of them in Settings › Helm ›
POCKET DECK. A button presses one of Elite's controls with the key Helm has for it, so it never has a key of its own to set.

A button is one of the crew's ship commands by its id ("gear": overlays/watcher_ship.py), which lights up with the switch it is and
knows when there's nothing to press; or any other of Elite's controls, "bind:<its tag>"; or one of Void Compass's own ("vc_rig").
"""
from __future__ import annotations

import re

from voidcompass.helm import catalog, rules
from voidcompass.overlays import watcher_ship

SCREENS = {"foot": "On foot", "rhino": "Rhino and other SRVs", "rock": "Asteroids", "fly": "Flight", "survey": "Survey"}
PLACES = {"foot": "foot", "rhino": "srv"}                       # where each is pressed; the rest are the ship's
SECTIONS = {"foot": "onfoot", "srv": "srv", "ship": "ship"}     # and Helm's name for that
MOST_ADDED = 16
WHO = ("all", "pc", "off")
# (group, ((button, what it says, hold it to fire), ...)). Costly ones are held.
ROWS = {
    "foot": (
        ("Suit", (("lights", "Torch", False), ("night_vision", "Night vision", False), ("suit_shields", "Shield", False))),
        ("Tools and weapons", (("suit_tool", "Suit tool", False), ("composition_scanner", "Profile analyser", False),
                               ("energy_link", "Energylink", False), ("primary_weapon", "Primary", False),
                               ("secondary_weapon", "Secondary", False), ("holster", "Holster", False), ("reload", "Reload", False))),
        ("Use", (("medkit", "Medkit", True), ("battery", "Energy cell", True), ("throw_grenade", "Grenade", True))),
        ("View", (("galaxy_map", "Galaxy map", False), ("system_map", "System map", False), ("comms_panel", "Comms", False),
                  ("camera", "Camera", False))),
    ),
    "rhino": (
        ("Vehicle", (("lights", "Lights", False), ("drive_assist", "Drive assist", False), ("handbrake", "Handbrake", False),
                     ("scoop", "Cargo scoop", False), ("turret", "Turret", False))),
        ("Void Compass", (("vc_rig", "Rig down", False), ("vc_deposit", "Deposit", False), ("vc_mined_out", "Mined out", False))),
        ("Ship and view", (("recall_ship", "Recall ship", True), ("target_ahead", "Target ahead", False),
                           ("galaxy_map", "Galaxy map", False), ("system_map", "System map", False))),
    ),
    "rock": (
        ("Ship", (("hardpoints", "Hardpoints", False), ("scoop", "Cargo scoop", False), ("analysis_mode", "Analysis mode", False),
                  ("lights", "Lights", False), ("night_vision", "Night vision", False))),
        ("Fire groups", (("previous_fire_group", "Previous", False), ("next_fire_group", "Next", False),
                         ("target_ahead", "Target ahead", False))),
        ("Leave and view", (("supercruise", "Supercruise", True), ("left_panel", "Left panel", False),
                            ("right_panel", "Right panel", False), ("galaxy_map", "Galaxy map", False))),
    ),
    "fly": (
        ("Ship", (("gear", "Landing gear", False), ("hardpoints", "Hardpoints", False), ("scoop", "Cargo scoop", False),
                  ("lights", "Lights", False), ("flight_assist", "Flight assist", False), ("silent_running", "Silent running", True))),
        ("Drive", (("supercruise", "Supercruise", True), ("jump", "Jump", True), ("boost", "Boost", False),
                   ("next_route_system", "Next system", False))),
        ("Defence", (("shield_cell", "Shield cell", True), ("heat_sink", "Heat sink", True), ("chaff", "Chaff", False))),
        ("Go and look", (("request_docking", "Ask to dock", False), ("galaxy_map", "Galaxy map", False),
                         ("system_map", "System map", False), ("right_panel", "Right panel", False))),
    ),
    "survey": (
        ("Scan", (("fss", "Spectrum scan", False), ("analysis_mode", "Analysis mode", False), ("next_fire_group", "Next fire group", False),
                  ("orbit_lines", "Orbit lines", False))),
        ("Fly", (("supercruise", "Supercruise", True), ("throttle_0", "Stop", False), ("throttle_75", "75%", False), ("target_ahead", "Target ahead", False),
                 ("next_route_system", "Next system", False), ("jump", "Jump", True))),
        ("Ship and view", (("gear", "Landing gear", False), ("lights", "Lights", False), ("galaxy_map", "Galaxy map", False), ("system_map", "System map", False))),
    ),
}
OWN = {"vc_deposit": "deposit", "vc_mined_out": "mined-out"}
# Controls you've put there yourself that are held too: they spend something, shoot, or take you somewhere.
_HELD = re.compile(r"^(Hyper|Supercruise|UseShieldCell|DeployHeatSink|ToggleButtonUpInput|TriggerFieldNeutraliser|RecallDismissShip|ToggleReverseThrottle|"
                   r"Humanoid(ThrowGrenade|HealthPack|Battery|PrimaryFire|SecondaryFire)|(Buggy)?(Primary|Secondary)Fire|Order(FocusTarget|AggressiveBehaviour))")
_HOLDS = {ident: hold for groups in ROWS.values() for _group, keys in groups for ident, _label, hold in keys}
_LABELS = {ident: label for groups in ROWS.values() for _group, keys in groups for ident, label, _hold in keys}


def who(config):
    """Where they can be pressed: "all", this PC and every device Pocket Deck is open to, as it comes; "pc", this PC only; "off"."""
    kept = config.get("pocket_buttons")
    return kept if kept in WHO else "all"


def place(screen):
    return PLACES.get(screen, "ship")


def control(ident, where):
    """The Elite control a button presses there, by its tag; None for one of ours, or one that isn't for there."""
    if ident.startswith("vc_"):
        return None
    if ident.startswith("bind:"):
        tag = ident[5:]
        return tag if tag in catalog.known() and tag not in rules.LEFT_TO_THE_COMMANDER and catalog.section_of(tag) in (SECTIONS[where], "general") else None
    command = watcher_ship.BY_ID.get(ident)
    return command.action(where, "on") if command else None


def button_for(tag, where):
    """The button that presses a control: the crew's own command for it when they have one, so it lights up as theirs does."""
    for command in watcher_ship.COMMANDS:
        if not (command.macro or command.menu or command.docked) and command.actions.get(where) == tag:
            return command.id
    return f"bind:{tag}"


def described(ident, where):
    """(button, what it says, hold it to fire)."""
    tag = control(ident, where) or ident[5:]
    return ident, _LABELS.get(ident) or catalog.lookup(tag).name, _HOLDS.get(ident, bool(_HELD.match(tag)))


def choice(config, screen):
    """What you've taken off a row and put on it: (off, more)."""
    saved = (config or {}).get("pocket_button_rows")
    row = saved.get(screen) if isinstance(saved, dict) else None
    row = row if isinstance(row, dict) else {}
    listed = lambda name: [str(one) for one in row.get(name) or ()] if isinstance(row.get(name), (list, tuple)) else []
    return listed("off"), listed("more")


def groups(config, screen):
    """A screen's row, group by group, as ROWS has them. Yours come last."""
    off, more = choice(config, screen)
    out = [(name, tuple(key for key in keys if key[0] not in off)) for name, keys in ROWS.get(screen) or ()]
    where, there = place(screen), {key[0] for _name, keys in out for key in keys}
    mine = tuple(described(ident, where) for ident in dict.fromkeys(more) if ident not in there and control(ident, where))[:MOST_ADDED]
    return [(name, keys) for name, keys in (*out, ("Yours", mine)) if keys]


def on_any(config):
    """Every button on any of the screens."""
    return {key[0] for screen in SCREENS for _name, keys in groups(config, screen) for key in keys}


def command(ident):
    """What pressing it asks of Elite, as a ship command."""
    if not ident.startswith("bind:"):
        return watcher_ship.BY_ID.get(ident)
    tag = ident[5:]
    name, section = catalog.lookup(tag).name, catalog.section_of(tag)
    return watcher_ship.Command(ident, name.lower(), "press", {where: tag for where, its in SECTIONS.items() if section in (its, "general")},
                                re.escape(name), "Pocket Deck", done=(f"{name}.",))


def changed(config, screen, **lists):
    """The saved choice with one screen's lists changed; a row with nothing changed isn't kept."""
    saved = (config or {}).get("pocket_button_rows")
    saved = {name: row for name, row in (saved if isinstance(saved, dict) else {}).items() if name in SCREENS}
    off, more = choice(config, screen)
    row = {"off": off, "more": more, **lists}
    saved[screen] = {name: list(dict.fromkeys(row[name])) for name in ("off", "more") if row[name]}
    return {name: row for name, row in saved.items() if row}
