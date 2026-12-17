"""Navigation state and HTML publication; no native drawing or widgets."""
import json
import logging
import math
import os
import time
from voidcompass.core import display_scale, theme_state as ui_theme
from voidcompass.core.application_runtime import OverlayWindowState
from voidcompass.core.overlay_registry import OVERLAY_SPEC_BY_ATTR, overlay_size, overlay_text_percent
from voidcompass.overlays import hud_moments
from voidcompass.overlays.html_navigation_hud import HtmlNavigationHudBridge
from voidcompass.overlays.html_overlay_runtime import overlay_opacity_ratio

# Overlay Studio's type choices for the Navigation HUD. Cockpit is the
# original Bahnschrift; Clear is Segoe UI, easiest to read at small sizes;
# Terminal is a fixed-width face. The small-text size puts a floor under
# every label (standard keeps the designed sizes).
HUD_FONT_FACES = ("cockpit", "clear", "terminal")
HUD_LABEL_SIZES = ("standard", "large", "larger")
# Larger small text gets a wider plate rather than squeezing into the same one.
HUD_LABEL_WIDTHS = {"standard": 500, "large": 540, "larger": 580}
# How long another size has its whole box, for the page to draw itself there and say how tall it is.
RESIZE_S = 0.6


HUD_SCENE_MODES = ("full", "still", "off")


def hud_scene_mode(config):
    """The hologram: full, still (animates only on a state change; for
    low-end PCs) or off."""
    value = str((config or {}).get("hud_scene_mode") or "full").casefold()
    return value if value in HUD_SCENE_MODES else "full"


def hud_typography(config):
    """The Navigation HUD's typeface, small-text size and label brightness."""
    face = str((config or {}).get("hud_font_face") or "cockpit").casefold()
    labels = str((config or {}).get("hud_label_size") or "standard").casefold()
    return {
        "face": face if face in HUD_FONT_FACES else "cockpit",
        "labels": labels if labels in HUD_LABEL_SIZES else "standard",
        "bright": bool((config or {}).get("hud_bright_labels", False)),
    }


# Docked and on foot look different by place (5.5.17), from Docked's
# StationType and Status.json's Flags2.
_DOCK_PLACES = {
    "fleetcarrier": "carrier", "squadroncarrier": "carrier", "outpost": "outpost", "megaship": "outpost", "spaceconstructiondepot": "outpost",
    "colonisationship": "outpost",
    "craterport": "surface", "crateroutpost": "surface", "surfacestation": "surface", "onfootsettlement": "surface",
    "planetaryconstructiondepot": "surface",
}
_FOOT_IN_STATION, _FOOT_ON_PLANET, _FOOT_IN_HANGAR, _FOOT_SOCIAL = 0x8, 0x10, 0x2000, 0x4000


def dock_place(station_type):
    """orbital (Coriolis, Orbis, Ocellus, asteroid base...), outpost, carrier or surface."""
    key = str(station_type or "").replace(" ", "").replace("_", "").casefold()
    return _DOCK_PLACES.get(key, "orbital")


def foot_place(flags2, station_type="", on_carrier_deck=False):
    """Where you are on foot: hangar, concourse, carrier or planet."""
    flags2 = int(flags2 or 0)
    if on_carrier_deck or (flags2 & _FOOT_IN_STATION and dock_place(station_type) == "carrier"):
        return "carrier"
    if flags2 & _FOOT_IN_HANGAR:
        return "hangar"
    if flags2 & (_FOOT_SOCIAL | _FOOT_IN_STATION):
        return "concourse"
    return "planet"


def hud_text_scale_percent(config):
    """The HUD's own text size when set, else the overlay-wide one (75-200)."""
    return overlay_text_percent(config, "hud")


# The panel, map or scanner that has the screen, by Status.json's number or name for it or by the journal's name for its music.
FOCUS_STATES = {
    "1": "RIGHT PANEL", "INTERNALPANEL": "RIGHT PANEL", "2": "LEFT PANEL", "EXTERNALPANEL": "LEFT PANEL", "3": "COMMS", "COMMSPANEL": "COMMS",
    "4": "ROLE PANEL", "ROLEPANEL": "ROLE PANEL", "5": "SERVICES", "STATIONSERVICES": "SERVICES", "6": "GALAXY MAP", "GALAXYMAP": "GALAXY MAP",
    "7": "SYSTEM MAP", "SYSTEMMAP": "SYSTEM MAP", "8": "ORRERY", "ORRERY": "ORRERY", "9": "FSS", "FSS": "FSS",
    "10": "DSS", "SAA": "DSS", "SURFACEANALYSIS": "DSS", "11": "CODEX", "CODEX": "CODEX",
}


def focused_state(nav_context):
    """What you have open, or "". Status.json is authoritative for scanner focus: Elite uses the shared
    SystemAndSurfaceScanner music track for both FSS and DSS, while GuiFocus distinguishes FSS (9) from DSS/SAA (10). Exact
    journal music names remain a useful fallback for map-to-map handoffs while the next Status snapshot is still arriving."""
    keys = (str(nav_context.get(name) or "").replace(" ", "").replace("_", "").upper() for name in ("gui_focus", "music_track"))
    return next((FOCUS_STATES[key] for key in keys if key in FOCUS_STATES), "")


class HudPage:
    """The HUD's page in a window: how big it is, where it goes, and what every window of it is sent. The Navigation HUD, the
    Survey overlay (survey_hud.py) and the overlays drawn the same way (hud_page_overlay.py) share it. ``config``, ``win`` and
    ``_html_bridge`` are theirs."""
    SPEC = OVERLAY_SPEC_BY_ATTR["hud"]
    # What it shows now (overlays/hud_moments.py), and the size it last had and since when.
    moment = None
    _sized, _sized_at = None, 0.0

    # The HUD sizes itself (5.5.17): the page reports how tall its content is
    # at the design width (its size, larger small text, a Tall one's list), and
    # the window follows.
    def _tallest(self):
        return hud_moments.TALLEST

    def _measured_height(self):
        bridge = getattr(self, "_html_bridge", None)
        server = getattr(getattr(bridge, "runtime", None), "server", None) or getattr(bridge, "server", None)
        try:
            measured = int(server.rendered_content_height(self.SPEC.overlay_id)) if server is not None else 0
        except Exception:
            measured = 0
        return min(self._tallest(), measured) if measured > 0 else 0

    def _most(self):
        """The tallest the page may be, in its own pixels: the room below where you put it, so its top never moves as it finds
        more to say. Its lists fit themselves into that."""
        x, y = self._placed()
        room = display_scale.room_below(x + self._target_width() // 2, y)
        least = hud_moments.SIZE_BOX["standard"][1]
        return self._tallest() if room is None else max(least, min(self._tallest(), room * 100 // self._text_scale_percent()))

    @staticmethod
    def _safe_int(value, default):
        try:
            return int(float(value))
        except Exception:
            return int(default)

    def _placed(self):
        """Where you put it: (x, y)."""
        x, y = self.SPEC.default_position
        return self._safe_int(self.config.get(self.SPEC.x_key), x), self._safe_int(self.config.get(self.SPEC.y_key), y)

    def _size_chosen(self):
        return overlay_size(self.config, self.SPEC.attr)

    def size(self):
        """slim, compact, standard or tall: the size you chose, or slim while it has folded itself away."""
        moment = self.moment or {}
        return "slim" if moment.get("folded") else moment.get("size") or self._size_chosen()

    def _away(self):
        """Switched on, with nothing to show just now."""
        return False

    def _target_width(self):
        wider = HUD_LABEL_WIDTHS[hud_typography(self.config)["labels"]] / HUD_LABEL_WIDTHS["standard"]
        return int(round(hud_moments.SIZE_BOX[self.size()][0] * wider * self._text_scale_percent() / 100.0))

    def _target_dimensions(self):
        size, now = self.size(), time.monotonic()
        if size != self._sized:
            self._sized, self._sized_at = size, now
        height = hud_moments.SIZE_BOX[size][1]
        # As tall as the page says it is. Just after a change that's still the last size, so a bigger one isn't cut off by it.
        measured = self._measured_height()
        height = max(height, measured) if now - self._sized_at < RESIZE_S else measured or height
        # The page zooms its layout by the overlay text size, so the window
        # grows by the same factor instead of clipping larger type.
        return self._target_width(), int(round(height * self._text_scale_percent() / 100.0))

    def _html_window_payload(self):
        width, height = self._target_dimensions()
        # Overlay Studio draws its drag footprint from this, not the proxy
        # window, which keeps its first size across layout and text changes.
        self._html_window_size = (int(width), int(height))
        try:
            state = str(self.win.state())
            shown = state not in {"withdrawn", "iconic"}
        except Exception:
            shown = False
        startup_held = bool(
            getattr(self.win.master, "_voidcompass_startup_presentation_held", False)
        )
        # Where you put it, or as far up or left of there as a bigger size needs to stay on the screen.
        x, y = display_scale.keep_on_screen(*self._placed(), width, height)
        return {
            "x": x,
            "y": y,
            "width": int(width),
            "height": int(height),
            "visible": bool(
                shown and not startup_held
                and self.config.get(self.SPEC.enabled_key, self.SPEC.default_enabled)
                and not self._away()
            ),
            "click_through": bool(self.config.get("overlay_mouse_passthrough", True)),
            "most": self._most(),
        }

    def _html_base_model(self):
        theme = ui_theme.THEME
        return {
            "schema": 1,
            "size": self.size(),
            "moment": self.moment,
            "theme": {
                "accent": str(theme.accent), "orange": str(theme.orange),
                "green": str(theme.green), "yellow": str(theme.yellow),
                "red": str(theme.red), "text": str(theme.text),
                "muted": str(theme.muted), "dim": str(theme.dim),
                "bg": str(theme.bg), "panel": str(theme.panel),
                "border": str(theme.border), "inset": str(theme.inset),
                "text_scale": self._text_scale_percent() / 100.0,
                "type": hud_typography(self.config),
            },
            "effects": {
                "reduced_motion": bool(self.config.get("reduced_motion_enabled", False)),
                "scene": hud_scene_mode(self.config),
                "opacity": overlay_opacity_ratio(self.config),
                "energy": {
                    "Calm": 0.72, "Standard": 1.0, "Energetic": 1.28,
                }.get(str(self.config.get("hud_animation_intensity") or "Standard").title(), 1.0),
            },
            "state": {"label": "FLIGHT"},
            "system": {"name": "---", "star_class": ""},
            "next_star": {"name": "", "star_class": ""},
            "window": self._html_window_payload(),
        }

    def _text_scale_percent(self):
        return overlay_text_percent(self.config, self.SPEC.attr)


class TacticalHUD(HudPage):
    def _size_chosen(self):
        return hud_moments.hud_size(self.config)

    def _tallest(self):
        moment = self.moment or {}
        return hud_moments.TALLEST_SURVEY if self.size() == "tall" and moment.get("key") in hud_moments.OPEN_FOR and not moment.get("apart") else hud_moments.TALLEST

    def _most(self):
        """Up to its screen's own height: it moves up from where you put it when a bigger size wouldn't fit."""
        screen = display_scale.screen_height(*self._placed())
        return self._tallest() if screen is None else min(self._tallest(), screen * 100 // self._text_scale_percent())

    def __init__(self, root, config):
        self.config = config
        # 5.9.2: what it shows now (overlays/hud_moments.py), asked of the deck with each new state. ``moment_source`` takes
        # the state and gives the moment; without one (a HUD on its own) there's only the state.
        self.moment = None
        self.moment_source = None
        self._moment_key = None
        self._rail = 0
        self.width, self.base_height = self._target_dimensions()
        self._desired_pos = self._placed()
        self.win = OverlayWindowState(root, self.width, self.base_height, *self._desired_pos)
        self._html_bridge = None
        self._html_ready = False
        self._html_last_model = None
        self._html_sync_job = None
        self._html_last_window_fingerprint = None
        self._last_update_args = None
        self.win.on_destroy(self._on_window_destroyed)
        self._schedule_html_sync()

    def update(self, current_sys, nav_context=None):
        self._last_update_args = (current_sys, nav_context)
        self._html_last_model = self._build_html_model(current_sys, nav_context)
        self._take_moment(self._html_last_model["state"])
        self._html_last_model.update(moment=self.moment, size=self.size(), rail=self._rail, window=self._html_window_payload())
        if self._html_bridge is not None:
            self._html_bridge.publish(self._html_last_model)

    def _take_moment(self, state):
        """Ask for the moment as things stand; True when it has changed."""
        moment = self.moment
        if callable(self.moment_source):
            try:
                moment = self.moment_source(state)
            except Exception:
                logging.warning("%s: the moment couldn't be read", self.SPEC.label, exc_info=True)
        key = json.dumps(moment, sort_keys=True, default=str)
        changed = key != self._moment_key
        self.moment, self._moment_key = moment, key
        return changed

    def _republish(self, **changes):
        if self._html_last_model is None:
            return
        self._html_last_model = {**self._html_last_model, **changes, "size": self.size(), "window": self._html_window_payload()}
        if self._html_bridge is not None:
            self._html_bridge.publish(self._html_last_model)

    def refresh_moment(self):
        """Between the HUD's own updates: you've moved, a rig has filled, a hold has run out."""
        if self._html_last_model is None or not self._take_moment(self._html_last_model["state"]):
            return False
        self._republish(moment=self.moment)
        return True

    def show_rail(self):
        """The row of page icons, for a moment: a page key was pressed."""
        self._rail += 1
        self._republish(rail=self._rail)

    def _bridge(self):
        return HtmlNavigationHudBridge(self.win.master, self.config)

    def set_html_renderer(self, enabled):
        """Enable the isolated WebView2 HUD using the Python state model."""
        enabled = bool(enabled and os.name == "nt")
        if not enabled:
            bridge, self._html_bridge = self._html_bridge, None
            self._html_ready = False
            if bridge is not None:
                bridge.dispose()
            if self._last_update_args is not None:
                self.update(*self._last_update_args)
            return False
        if self._html_bridge is not None:
            return True
        try:
            self._html_bridge = self._bridge()
            model = self._html_last_model or self._html_base_model()
            model = dict(model)
            model["window"] = self._html_window_payload()
            self._html_bridge.publish(model)
            return True
        except Exception as exc:
            self._html_bridge = None
            self._html_ready = False
            logging.warning("HTML %s unavailable; overlay suppressed: %s", self.SPEC.label, exc)
            return False

    def _schedule_html_sync(self):
        try:
            self._html_sync_job = self.win.call_later(180, self._sync_html_renderer)
        except Exception:
            self._html_sync_job = None

    def sync_html_window(self, x=None, y=None):
        """Move the WebView2 surface immediately during Layout Studio drags."""
        bridge = self._html_bridge
        if bridge is None:
            return False
        window = self._html_window_payload()
        if x is not None:
            window["x"] = int(round(float(x)))
        if y is not None:
            window["y"] = int(round(float(y)))
        previous_window = (self._html_last_model or {}).get("window") or {}
        if previous_window.get("visible") != window.get("visible"):
            # The browser's state animation also consumes visibility. Keep
            # its model in sync with the host during startup and hotkey shows.
            model = dict(self._html_last_model or self._html_base_model())
            model["window"] = window
            self._html_last_model = model
            bridge.publish(model)
        else:
            bridge.update_window(window)
        self._html_last_window_fingerprint = repr(window)
        return True

    def _sync_html_renderer(self):
        self._html_sync_job = None
        bridge = self._html_bridge
        if bridge is not None:
            if bridge.startup_failed:
                logging.warning(
                    "HTML %s unavailable; overlay remains suppressed (%s)",
                    self.SPEC.label, bridge.host_status or "host exited or renderer did not connect",
                )
                self.set_html_renderer(False)
            else:
                was_ready = self._html_ready
                ready = bridge.ready
                self._html_ready = ready
                if ready:
                    if not was_ready:
                        logging.info("HTML %s renderer is live", self.SPEC.label)
                window = self._html_window_payload()
                fingerprint = repr(window)
                if fingerprint != self._html_last_window_fingerprint:
                    self._html_last_window_fingerprint = fingerprint
                    model = dict(self._html_last_model or self._html_base_model())
                    model["window"] = window
                    self._html_last_model = model
                    bridge.publish(model)
        self._schedule_html_sync()

    def _on_window_destroyed(self, event):
        if event.widget is not self.win:
            return
        if self._html_sync_job is not None:
            try:
                self.win.cancel(self._html_sync_job)
            except Exception:
                pass
            self._html_sync_job = None
        bridge, self._html_bridge = self._html_bridge, None
        if bridge is not None:
            bridge.dispose()

    def _state_text(self, nav_context):
        flight_state = str(nav_context.get("flight_state") or "").upper()
        vehicle_name = str(nav_context.get("vehicle_name") or "").upper()
        music_mode = str(nav_context.get("music_mode") or "").upper()
        music_track = str(nav_context.get("music_track") or "")
        track_key = music_track.replace(" ", "").replace("_", "").upper()
        fsd = nav_context.get("fsd_readiness") or {}
        fsd_state = str(fsd.get("state") or "ready")
        asteroid_context = bool(
            fsd_state == "asteroid_field" or fsd.get("asteroid_kind")
        )
        normal_ship_flight = bool(
            flight_state in {"", "FLIGHT"}
            and not any(nav_context.get(key) for key in (
                "docked", "landed", "in_fighter", "in_srv", "on_foot",
                "in_taxi", "in_multicrew",
            ))
        )
        ship_config = nav_context.get("ship_config") or {}
        suit_status = nav_context.get("suit_status") or {}
        docking_state = nav_context.get("docking_state") or {}
        journal_event = nav_context.get("journal_event") or {}
        journal_kind = str(journal_event.get("kind") or "")
        transition_label = str(journal_event.get("state_label") or "").strip()

        # A scanner you've opened comes before what the drive's doing: you're often in the FSS before it has cooled.
        focused = focused_state(nav_context)
        scanning = focused in ("FSS", "DSS")

        # StartJump starts the game's countdown and Status' FsdJump bit rises
        # with it; HYPERSPACE begins as the countdown ends (the jump phase, 5.9.1),
        # and FSDJump supplies the bounded ARRIVAL phase.
        if fsd_state in {"carrier_preparing", "carrier_lockdown"}:
            return "CARRIER PREPARING" if fsd_state == "carrier_preparing" else "CARRIER LOCKDOWN"
        if fsd_state == "carrier_transit":
            return "CARRIER TRANSIT"
        if fsd_state == "carrier_arrival":
            return "CARRIER ARRIVAL"
        if fsd_state == "arrival" and not scanning:
            return "ARRIVAL"
        if fsd_state == "hyperspace":
            return "HYPERSPACE"
        if journal_kind in {"system_reboot", "jet_cone_damage"} and transition_label:
            return transition_label.upper()
        if ship_config.get("overheating"):
            return "HEAT CRITICAL"
        if fsd_state == "supercruise_entry" and not scanning:
            return "SUPERCRUISE"
        if fsd_state in {"charge", "hyper_charge"}:
            return str(fsd.get("label") or "FSD CHARGE").upper()
        if fsd_state == "cooldown" and not scanning:
            return "FSD COOLDOWN"
        if flight_state in ("HYPERSPACE", "JUMPING"):
            return flight_state
        if (nav_context.get("supercruise_overcharge")
                and flight_state == "SUPERCRUISE"):
            return "SCO OVERCHARGE"
        if journal_kind in {
                "vehicle_deploy", "vehicle_board", "vehicle_switch",
                "interdiction", "interdiction_clear", "signal_drop",
                "dock_request", "dock_denied", "maintenance",
                "target_lock", "target_body", "target_signal", "target_system",
                "target_clear", "dss_efficiency", "dss_complete", "fsd_injection"}:
            if transition_label:
                return transition_label.upper()
        if nav_context.get("interdicted") or track_key == "INTERDICTION":
            return "INTERDICTION"

        on_foot = bool(
            flight_state == "ONFOOT" or nav_context.get("on_foot")
            or music_mode == "ONFOOT"
        )
        if on_foot:
            if suit_status.get("low_oxygen"):
                return "SUIT OXYGEN LOW"
            if suit_status.get("low_health"):
                return "SUIT HEALTH LOW"
            if suit_status.get("very_hot"):
                return "EXTREME HEAT"
            if suit_status.get("very_cold"):
                return "EXTREME COLD"
            if suit_status.get("hot"):
                return "SUIT HEAT"
            if suit_status.get("cold"):
                return "SUIT COLD"

        if focused:
            return focused
        if track_key == "GALACTICPOWERS":
            return "POWER MAP"
        if music_mode == "MAP":
            return "MAP"
        if nav_context.get("in_fss"):
            return "FSS"
        if docking_state.get("phase") in {"requested", "granted"}:
            docking_label = str(docking_state.get("label") or "").strip()
            if docking_label:
                return docking_label.upper()
        music_states = {
            "LIFEFORMFOGCLOUD": "PHENOMENA",
            "COMBATSRV": "SRV THREAT",
            "CAPITALSHIP": "CAPITAL SHIP",
            "UNKNOWNENCOUNTER": "UNIDENTIFIED",
            "COMBATLARGEDOGFIGHT": "HEAVY COMBAT",
            "DOCKINGCOMPUTER": "DOCK ASSIST",
            "UNKNOWNSETTLEMENT": "SETTLEMENT",
            "DESTINATIONFROMSUPERCRUISE": "LOCAL ARRIVAL",
        }
        music_state = None if nav_context.get("docked") else music_states.get(track_key)
        # Threat, docking and the brief post-drop acquisition window need to
        # surface before ordinary environmental states such as mass lock. FSD,
        # map and scanner evidence above still retains absolute precedence.
        if music_state in {
                "SRV THREAT", "CAPITAL SHIP", "UNIDENTIFIED",
                "HEAVY COMBAT", "DOCK ASSIST", "LOCAL ARRIVAL"}:
            return music_state

        # Pilot-selected ship modes are more useful than the persistent local
        # environment.  In a ring/cluster they should temporarily animate in
        # place of ASTEROID FIELD, which returns as soon as the mode is cleared.
        # Short-lived hazards, scanner/map focus and journal transitions above
        # still retain first refusal.
        if normal_ship_flight:
            if ship_config.get("silent_running"):
                return "SILENT RUNNING"
            if ship_config.get("flight_assist_off"):
                return "FLIGHT ASSIST OFF"
        if asteroid_context and normal_ship_flight:
            return "ASTEROID FIELD"
        if fsd_state == "surface_station_vicinity" and normal_ship_flight:
            # A surface port is more specific than the parent planet's generic
            # approach phase, but maps, scanners, clearance and pilot-selected
            # ship modes above still retain priority.
            return "SURFACE STATION"
        approach = nav_context.get("surface_approach") or {}
        if approach.get("active"):
            phase = str(approach.get("phase") or "surface").casefold()
            if phase == "orbital_departure":
                return "ORBITAL DEPARTURE"
            if phase == "surface_departure":
                return "SURFACE DEPARTURE"
            if phase == "glide":
                return "GLIDE"
            if phase == "orbital":
                return "ORBITAL APPROACH"
            if phase == "hold":
                return "SURFACE HOLD"
            return "SURFACE APPROACH"
        if (ship_config.get("supercruise_assist")
                and flight_state == "SUPERCRUISE"):
            return "SC ASSIST"
        # Phenomena and settlement music provides context only after exact
        # surface motion has had first refusal, but is still more informative
        # than a generic mass-lock state while the mood remains current.
        if music_state:
            return music_state
        if fsd_state == "carrier_vicinity" and normal_ship_flight:
            return "CARRIER VICINITY"
        if fsd_state == "station_vicinity" and normal_ship_flight:
            return "STATION VICINITY"
        if fsd_state == "mass_lock" and normal_ship_flight:
            return "MASS LOCK"
        if flight_state == "TAXI" or nav_context.get("in_taxi"):
            return "TAXI"
        if on_foot:
            if nav_context.get("on_carrier_deck"):
                return "CARRIER DECK"
            return "ONFOOT"
        if nav_context.get("docked"):
            return "DOCKED"
        if flight_state in {"SRV", "SCARAB", "SCORPION", "RHINO", "NOMAD"} or nav_context.get("in_srv"):
            if ship_config.get("srv_handbrake"):
                return "HANDBRAKE"
            if ship_config.get("srv_turret"):
                return "TURRET VIEW"
            if ship_config.get("srv_drive_assist"):
                return "DRIVE ASSIST"
        if flight_state == "NOMAD" or vehicle_name == "NOMAD":
            return "NOMAD"
        if flight_state == "FIGHTER" or nav_context.get("in_fighter"):
            return "FIGHTER"
        if flight_state in {"SRV", "SCARAB", "SCORPION", "RHINO"} or nav_context.get("in_srv"):
            return vehicle_name if vehicle_name in {"SCARAB", "SCORPION", "RHINO"} else "SRV"
        if flight_state == "MULTICREW" or nav_context.get("in_multicrew"):
            return "MULTICREW"
        if flight_state == "LANDED" or nav_context.get("landed"):
            return "LANDED"
        if flight_state == "SUPERCRUISE":
            return "SUPERCRUISE"
        if music_mode in ("MAP", "COMBAT", "EXPLORATION", "STATION"):
            return music_mode
        return "FLIGHT"

    # The journal's news the HUD tells; says.js has the words. Signals heard, bodies scanned and tonnes refined come by the
    # thousand, and the screen counts them.
    _NEWS = ("honk", "codex", "data_sale", "arrival_valuable", "valuable_discovery", "first_discovery", "footfall_candidate",
             "prospector_rich", "prospector_core", "warning")

    @classmethod
    def _navigation_event_notice(cls, journal_event, system_name=""):
        """The last live journal event, when it's news: what it is, what it's about and how it counts."""
        event = journal_event if isinstance(journal_event, dict) else {}
        kind, sequence = str(event.get("kind") or ""), event.get("seq")
        if kind not in cls._NEWS or not isinstance(sequence, int):
            return None
        detail = str(event.get("motherlode_material") or event.get("name") or "").strip()
        if kind in {"valuable_discovery", "first_discovery", "footfall_candidate"}:
            # "A 3" of "Synuefe EU-Q c21-10 A 3"; nothing for a star that goes by its system's name.
            detail, system = str(event.get("body_name") or "").strip(), str(system_name or "").strip()
            if system and detail.casefold().startswith(system.casefold()):
                detail = detail[len(system):].strip()
        tone = "red" if kind == "warning" else str(event.get("tone") or "accent")
        return {"seq": sequence, "kind": kind, "event": str(event.get("event") or ""), "detail": detail[:48], "value": event.get("value"),
                "tone": tone if tone in {"accent", "green", "yellow", "orange", "red"} else "accent"}

    @staticmethod
    def _carrier_clock(travel):
        """The carrier's departure for the HUD's rail, in epoch ms (5.6.9)."""
        if str(travel.get("state") or "") not in {"carrier_preparing", "carrier_lockdown", "carrier_transit"}:
            return None
        schedule = travel.get("carrier_schedule") or {}
        try:
            departure = int(float(schedule["departure_epoch"]) * 1000)
        except (KeyError, TypeError, ValueError):
            return None
        try:
            requested = int(float(schedule.get("requested_epoch")) * 1000)
        except (TypeError, ValueError):
            requested = None
        return {"departure": departure, "requested": requested if requested and requested < departure else None,
                "squadron": schedule.get("carrier_type") == "SquadronCarrier"}

    def _build_html_model(self, current_sys, nav_context=None):
        """What you're doing, for the page: the state, its clocks, the switches and what the hologram draws from. The words
        and the numbers are the moment's."""
        nav_context = nav_context or {}
        model = self._html_base_model()
        current_display = str(nav_context.get("current") or current_sys or "---")
        journal_event = nav_context.get("journal_event") or {}
        approach = nav_context.get("surface_approach") or {}
        ship_config = nav_context.get("ship_config") or {}
        readiness = nav_context.get("fsd_readiness") or {}
        boost, injection = nav_context.get("neutron_boost") or {}, nav_context.get("fsd_injection") or {}

        def finite_number(value, default=None):
            try:
                number = float(value)
            except (TypeError, ValueError):
                return default
            return number if math.isfinite(number) else default

        model["state"] = {
            "label": self._state_text(nav_context),
            # 5.6.9: when the jump will happen, from the commander's own jumps;
            # when the drive will be ready again; when the carrier leaves.
            "jump_clock": readiness.get("clock"),
            "cooldown_clock": readiness.get("cooldown_clock"),
            "carrier_clock": self._carrier_clock(readiness),
            "vehicle": {
                "ship_symbol": str(nav_context.get("ship_symbol") or "").casefold(),
                "surface": str(nav_context.get("vehicle_name") or "").upper(),
            },
            "notice": self._navigation_event_notice(journal_event, current_display),
            # Every live journal pulse also plays a one-shot accent in the
            # state's scene, including the ones that aren't news.
            "event_sequence": journal_event.get("seq"),
            "event_kind": str(journal_event.get("kind") or ""),
            "dynamics": {
                "dock_place": dock_place(nav_context.get("station_type")),
                "foot_place": foot_place(nav_context.get("status_flags2"), nav_context.get("station_type"),
                                         bool(nav_context.get("on_carrier_deck"))),
                "vertical_mps": finite_number(approach.get("descent_mps"), 0.0),
                "landing_gear": bool(ship_config.get("landing_gear")),
                "cargo_scoop": bool(ship_config.get("cargo_scoop")),
                "analysis_mode": bool(ship_config.get("analysis_mode")),
                "hardpoints_deployed": bool(ship_config.get("hardpoints_deployed")),
                "shields_known": ship_config.get("shields_up") is not None,
                "shields_up": bool(ship_config.get("shields_up")),
                "night_vision": bool(ship_config.get("night_vision")),
                "in_main_ship": bool(ship_config.get("in_main_ship")),
                "parked": bool(nav_context.get("docked") or nav_context.get("landed")),
                "low_fuel": bool(ship_config.get("low_fuel")),
                "flight_assist_off": bool(ship_config.get("flight_assist_off")),
                "silent_running": bool(ship_config.get("silent_running")),
                "overheating": bool(ship_config.get("overheating")),
                "supercruise_assist": bool(ship_config.get("supercruise_assist")),
                "fuel_scooping": bool(nav_context.get("fuel_scooping")),
                "neutron_boost": bool(boost.get("armed")),
                "neutron_boost_value": finite_number(boost.get("value"), 0.0),
                "fsd_injection": bool(injection.get("armed")),
                "fsd_injection_percent": finite_number(injection.get("percent"), 0.0),
                # 5.6.9: how hot her engines run, and the world you're at.
                "pips": nav_context.get("pips"),
                "body": nav_context.get("body_form"),
            },
        }
        model["system"] = {"name": current_display,
                           "star_class": str(nav_context.get("current_star_class") or "").strip()[:40]}
        next_star = nav_context.get("next_star") or {}
        model["next_star"] = {"name": str(next_star.get("name") or "")[:120],
                              "star_class": str(next_star.get("star_class") or "").strip()[:40]}
        return model

    def apply_theme(self, palette=None):
        """Force an immediate repaint after the shared palette is rebound."""
        del palette
        if self._last_update_args is not None:
            self.update(*self._last_update_args)
