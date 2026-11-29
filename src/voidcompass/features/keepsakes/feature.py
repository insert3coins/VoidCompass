"""Keepsakes (5.5.3.7 on; a feature of its own since 5.8.7): Postcards, the
Screenshots page and Time Capsules (with On this day). The Constellation
that was here is the Your Constellation example plugin since 5.8.7.

Three deck pages, one feature: they share the postcard album, the favourites
(keepsakes.json) and each other's pictures (On this day shows that day's
postcards). The parts: postcards.py, studio.py, capsules.py.

The Galaxy Minimap stays the deck's (it follows the route and orders too);
it asks this feature for the sealed capsules' marks (_capsule_marks) and is
told to redraw through core.redraw_overlay. The deck's page server gets the
albums from postcard_album and screenshot_album.
"""

from __future__ import annotations

from voidcompass.features.base import Feature
from voidcompass.features.keepsakes.capsules import CapsulesPart
from voidcompass.features.keepsakes.postcards import PostcardsPart
from voidcompass.features.keepsakes.studio import StudioPart

# What each page's own state starts as (the parts read it with getattr defaults too).
_STATE = ("_capsule_store", "_capsule_preview", "_capsule_shared_out", "_on_this_day_cache", "_keepsake_favourites",
          "_postcard_album_cache", "_postcard_album_instance", "_postcard_companion_recent_notes", "_postcard_draft",
          "_postcard_edit_draft", "_postcard_editing", "_postcard_open_next", "_postcard_preview_cache",
          "_postcard_preview_found", "_screenshot_album_cache", "_screenshot_album_instance",
          "_postcard_edit_preview_cache", "_postcard_restore_state")


class KeepsakesFeature(CapsulesPart, PostcardsPart, StudioPart, Feature):
    id = "keepsakes"
    overlays = {'postcards': '/postcards/index.html'}
    title = "Keepsakes"
    pages = {
        "postcards": ("_html_postcards_workspace", "_handle_postcards_command"),
        "screenshots": ("_html_screenshots_workspace", "_handle_screenshots_command"),
        "capsules": ("_html_capsules_workspace", "_handle_capsules_command"),
    }
    # Live only: a screenshot, an arrival (capsules, On this day), docking or landing.
    events = frozenset({"Screenshot", "FSDJump", "CarrierJump", "Location", "Docked", "Touchdown", "ApproachBody"})

    def __init__(self, core):
        super().__init__(core)
        for name in _STATE:
            setattr(self, name, None)
        self._postcard_serial = 0

    def observe(self, event, raw):
        startup_replay = self.core.catching_up
        self._postcard_observe(event, raw, startup_replay=startup_replay)
        if event == "FSDJump" and not startup_replay:
            # Where you were on this date (once a day).
            self._on_this_day_watcher(startup_replay)
        # A note you left for this system, handed back.
        self._capsule_arrival(event, raw, startup_replay)
