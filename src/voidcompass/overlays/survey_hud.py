"""The Survey overlay (made new in 6.0.1): the system you're surveying, in a window of its own beside the Navigation HUD.

The page is the HUD's, and so are the words and the holograms (web/navigation_hud). What's here is the window: the size you
chose for it, the room there is where you put it, and a state that only ever says you're surveying. What it shows comes from
dashboard_survey_hud_mixin.py.
"""
from __future__ import annotations

from voidcompass.core.overlay_registry import OVERLAY_SPEC_BY_ATTR
from voidcompass.overlays import hud_moments
from voidcompass.overlays.html_overlay_runtime import HtmlOverlaySurface
from voidcompass.overlays.hud import HudPage, TacticalHUD, focused_state

# The scanners and maps that change what it shows. The rest of what you're doing is the HUD's to tell.
LOOKING = ("FSS", "DSS", "SYSTEM MAP", "ORRERY")


class SurveyHUD(TacticalHUD):
    SPEC = OVERLAY_SPEC_BY_ATTR["survey_status_hud"]
    # The size chosen for it, and the room below where it was put: not the HUD's.
    _size_chosen, _most = HudPage._size_chosen, HudPage._most

    def _bridge(self):
        return HtmlOverlaySurface(self.win.master, self.SPEC.overlay_id, template="survey", title=self.SPEC.title)

    def _away(self):
        return bool((self.moment or {"hidden": True}).get("hidden"))

    def _tallest(self):
        return hud_moments.TALLEST_SURVEY if self.size() in ("compact", "tall") else hud_moments.TALLEST

    def _build_html_model(self, current_sys, nav_context=None):
        nav_context = nav_context or {}
        model, looking = self._html_base_model(), focused_state(nav_context) or ("FSS" if nav_context.get("in_fss") else "")
        model["state"] = {"label": looking if looking in LOOKING else "SURVEY"}
        model["system"] = {"name": str(nav_context.get("current") or current_sys or "---"),
                           "star_class": str(nav_context.get("current_star_class") or "").strip()[:40]}
        return model
