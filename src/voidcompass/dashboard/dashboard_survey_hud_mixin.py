"""What the Survey overlay shows (5.9.2): the system you're surveying, in a window of its own beside the Navigation HUD.

The facts are the HUD's (_hud_system, in dashboard_hud_moments_mixin.py), so the two always agree. Settled here: when it's up,
and what else its line goes by, that you're on the ground and what you're sampling.
"""
from __future__ import annotations

from voidcompass.core.overlay_registry import overlay_size
from voidcompass.overlays import hud_moments, hud_survey


class DashboardSurveyHudMixin:
    def _survey_moment(self, state):
        """Everything it shows now (SurveyHUD asks with each new state, and twice a second besides)."""
        config, label = getattr(self, "config", None) or {}, str((state or {}).get("label") or "")
        key, about = "foot" if self._survey_on_foot() else "survey", self._hud_moment_about()
        facts = self._hud_moment_facts(key, "standard")       # the signals heard here are the Contact Scope's, or the HUD's
        if key == "survey":
            sampling = getattr(self, "bio_sampling", None) or {}
            facts.update(ground=self._survey_on_ground(), sampling={name: sampling.get(name) for name in ("genus", "species", "progress", "body")} if sampling else None)
        return {
            "key": key, "page": "survey", "size": overlay_size(config, "survey_status_hud"), "ship": {},
            "glass": 1.0 if config.get("overlay_classic_windows") else hud_moments.hud_glass(config) / 100.0,
            "about": {name: about[name] for name in ("system", "at", "region", "crossed")},
            "alerts": hud_moments.alerts(order=self._hud_order("survey")), "facts": facts,
            "hidden": not self._survey_wanted(label),
        }

    def _survey_on_ground(self):
        """Landed, driving or walking on a world."""
        return bool(getattr(self, "on_planet", False)) and any(
            bool(getattr(self, name, False)) for name in ("current_landed", "current_in_srv", "current_on_foot"))

    def _survey_on_foot(self):
        """Sampling, with the map of it nowhere else to be seen: the HUD is off, hidden, or on something else."""
        if getattr(self, "current_docked", False) or not getattr(self, "on_planet", False):
            return False
        sampling = bool(getattr(self, "bio_sampling", None))
        if not sampling and not self._hud_news("logged", hud_survey.LOGGED_SHOWN_S):
            return False
        if not getattr(self, "current_on_foot", False) and not (sampling and self._hud_after_life(self._hud_pages_facts())):
            return False
        shown = (getattr(getattr(self, "hud", None), "moment", None) or {}).get("key")
        return shown != "foot" or "hud" in (getattr(self, "_overlay_hotkey_hidden", None) or ())

    # -- when it's up ------------------------------------------------------------------------------------
    def _survey_visit_here(self):
        """This visit to the system you're in: whether you've started on it, and whether you're on your way out. A new one for
        each system, so nothing of the last comes along."""
        system, visit = str(getattr(self, "current_sys", "") or "").strip(), self.__dict__.setdefault("_survey_visit", {})
        if visit.get("system") != system:
            visit.clear()
            visit.update(system=system, begun=False, leaving=False)
        return visit

    def _survey_observe(self, event, raw):
        """You've started scanning: the scanner or the probes opened (both have this music), or a nav beacon read. The scans
        Elite writes by itself as you arrive don't count. Read at startup too, so it comes back if you were part way through."""
        if event in ("FSDJump", "CarrierJump"):
            self.__dict__.pop("_survey_visit", None)        # a new visit, even where you've been before
        elif event == "NavBeaconScan" or event == "Music" and str((raw or {}).get("MusicTrack") or "") == "SystemAndSurfaceScanner":
            self._survey_visit_here()["begun"] = True

    def _survey_wanted(self, label):
        """Up from when you start scanning a system (or sampling on one of its worlds) until you leave it. Never by itself: not
        for what you found there another day, nor for what others tell of it. It goes as the jump's countdown starts, and is never
        up docked or in witch space. Landed, with no life found here and nowhere to go next, it's in the way."""
        visit, sampling = self._survey_visit_here(), bool(getattr(self, "bio_sampling", None))
        if label in ("FSS", "DSS") or sampling:
            visit["begun"] = True
        phase = str(getattr(self, "_navigation_jump_phase", "") or "")
        counting = getattr(self, "_jump_counting", None)
        if phase == "hyperspace" or phase == "charging" and callable(counting) and counting():
            visit["leaving"] = True
        elif phase not in ("charging", "arrival"):
            visit["leaving"] = False        # you stayed after all ("arrival" comes a moment before the new system does)
        if visit["system"] in ("", "---") or visit["leaving"] or not visit["begun"] or getattr(self, "current_docked", False):
            return False
        survey = self._hud_system()["survey"] if self._survey_on_ground() and not sampling else None
        return survey is None or survey["next"] is not None or any(body["bio_signals"] for body in survey["bodies"])
