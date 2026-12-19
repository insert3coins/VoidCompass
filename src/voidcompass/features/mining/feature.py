"""Mining (5.5.12 on; a feature of its own since 5.8.7): the Mining page, the
Rhino page and the rigs, deposits and survey sites the Rhino work keeps.

The parts: mining.py (the Mining page: your record, ground and sale searches,
the live run the specialist engine keeps), rhino.py (the Rhino page) and
rigs.py (rig tracking, deposits, the survey store, the rig tracker overlay and
the Rhino map). The deck still hears the journal's surface moments (launching
and docking the SRV, leaving a body, prospector pulses, Status ticks) and tells
this feature through features.get("mining").
"""

from __future__ import annotations

from voidcompass.features.base import Feature
from voidcompass.features.mining.mining import MiningPart
from voidcompass.features.mining.rhino import RhinoPart
from voidcompass.features.mining.rigs import RigsPart


class MiningFeature(MiningPart, RhinoPart, RigsPart, Feature):
    id = "mining"
    overlays = {'rhino_map': '/rhino_map/index.html'}
    assets = ('/assets/rhino-map.js', '/assets/rhino-map.css', '/assets/holo/ground-words.js', '/navigation_hud/ground.js')
    title = "Mining"
    pages = {"mining": ("_html_mining_workspace", "_mining_command"),
             "rhino": ("_html_rhino_workspace", "_html_rhino_operation")}
    hooks = {"overlay.opened": "overlay_opened"}

    def __init__(self, core):
        super().__init__(core)
        # The parts' own state (they read it with getattr defaults too).
        self._circle_out_said = False
        self._deposit_due_said = None
        self._deposit_expiry_at = -1e9
        self._html_mining_data_store = None
        self._mining_record = None
        self._rhino_aboard = None
        self._rhino_page_published = 0.0
        self._rhino_price_cache = None
        self._rhino_report_open = None
        self._rhino_run_started = None
        self._rhino_site_kept = None
        self._rhino_surface_last = None
        self._rhino_target = None
        self._rig_far_warned = None
        self._rig_last_place = None
        self._rig_ready_said = None
        self._rig_store_instance = None
        self._rig_store_key = None
        self._rig_trace = None
        self._surface_pulses = None
        self._survey_patch_said = None
        self._survey_store_instance = None

    def ready(self):
        # The rigs' "ready" clock (it keeps itself going).
        self._tick_rig_ready()
        self._count_again()

    def profile_changed(self, profile):
        self.core.later(5000, self._count_again)        # once the new commander's runs are loaded too

    def overlay_opened(self, name):
        if name == "rig_tracker_hud":
            self._rig_update_overlay()
        elif name == "rhino_map_hud":
            self._update_rhino_map()
