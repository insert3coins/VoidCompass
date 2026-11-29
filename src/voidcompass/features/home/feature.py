"""Your home system (5.5.4; a feature of its own since 5.8.7): set in Settings,
its coordinates found from your travel history or EDSM. The crew, Orders,
the Galaxy Minimap and "light years from home" read it from config
(core.home_anchor); this keeps it found."""
from __future__ import annotations

import logging

from voidcompass.core import home_anchor
from voidcompass.features.base import Feature


class HomeFeature(Feature):
    id = "home"
    title = "Home"

    def __init__(self, core):
        super().__init__(core)
        self._home_status = None

    def settings_changed(self, keys):
        if "home_system" in set(keys or ()):
            self._home_resolve()

    def _home_resolve(self):
        """The home system just changed: find where it is."""
        config = self.core.config
        name = str(config.get("home_system") or "").strip()
        self._home_status = "sol"
        if not name or name.casefold() == home_anchor.SOL.casefold():
            config["home_system"] = ""
            config["home_system_pos"] = None
            self._home_changed()
            return
        history = self.core.travel_history()
        rows = []
        if history is not None:
            with history.lock:
                rows = list(history.rows)
        position = home_anchor.from_history(rows, name)
        if position is not None:
            config["home_system_pos"] = position
            self._home_status = "found"
            self._home_changed()
            return
        config["home_system_pos"] = None
        edsm = self.core.edsm()
        if edsm is None or not hasattr(edsm, "fetch_system_coords"):
            self._home_status = "unknown"
            self._home_changed()
            return
        self._home_status = "looking"
        asked = name

        def answer(found_name, coords):
            def apply():
                if str(config.get("home_system") or "").strip() != asked:
                    return  # changed again while EDSM answered
                if isinstance(coords, dict) and all(axis in coords for axis in "xyz"):
                    config["home_system"] = str(found_name or asked)
                    config["home_system_pos"] = [float(coords["x"]), float(coords["y"]), float(coords["z"])]
                    self._home_status = "found"
                else:
                    self._home_status = "unknown"
                self._home_changed()
            self.core.post(apply, key="home-system")
        try:
            edsm.fetch_system_coords(name, answer)
        except Exception as exc:
            logging.warning("Home system lookup failed: %s", exc)
            self._home_status = "unknown"
        self._home_changed()

    def _home_changed(self):
        try:
            self.core.save()
        except Exception:
            logging.debug("Home system save skipped", exc_info=True)
        overlay = self.core.overlay("galaxy_minimap_hud")
        if overlay is not None and hasattr(overlay, "apply_settings"):
            overlay.apply_settings()
        self.core.publish()

    def _home_settings(self):
        """For the Settings page: the home in use and how its lookup went."""
        config = self.core.config
        anchor = home_anchor.home(config)
        asked = str(config.get("home_system") or "").strip()
        status = self._home_status or ("found" if anchor["custom"] else ("unknown" if asked else "sol"))
        return {"name": anchor["name"], "asked": asked, "custom": anchor["custom"], "status": status,
                "pos": [round(value, 2) for value in anchor["pos"]]}
