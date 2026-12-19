"""Colonisation (5.5.2; a feature of its own since 5.8.7): the journal, Raven
Colonial, the Construction Needs overlay and the Colonisation page, after
SrvSurvey's colonisation features.

Raven Colonial is only contacted when the commander has entered their key in
Settings > Integrations and left sync on; then deliveries, depot updates,
completion, fleet carrier cargo and the beacon's architect are published as
they happen, under the commander's name. Nothing is sent while the journal is
being replayed at startup.

The page: projects, the construction site you are docked at, fleet carriers,
system sites and the journal's own record (construction depots seen in this
commander's journal, kept in their main database and colonisation_data.json).
Everything here also works from the journal alone when no key is set. The
system planner is system_planner.py.

Others use: colony, raven, cmdr, refresh, toggle_fold, overlay_model,
overlay_wanted, overlay_showing, update_overlay, site_name.
"""

from __future__ import annotations

import json
import logging
import math
import sqlite3
import time
import webbrowser

from voidcompass.colonisation import catalogue
from voidcompass.colonisation.views import overlay_model, overlay_options, project_rows
from voidcompass.features.base import Feature
from voidcompass.features.colonisation.system_planner import SystemPlanner
from voidcompass.services.raven_colonial import SITE_URL, nexus_url, project_url, system_url

# Overlay visibility (SrvSurvey's rules): GuiFocus values.
_GUI_RIGHT_PANEL = 1
_GUI_STATION_SERVICES = 5
_GUI_MAPS = {6, 7, 8}

# The market finder's limits (the website's).
_MAX_MARKET_DISTANCE = 1000
_MAX_MARKET_ARRIVAL = 250_000
_SHIP_SIZES = ("large", "medium", "small")
# Old ids kept so older projects resolve; not offered when editing cargo.
_RETIRED_COMMODITIES = {"microbialfurnaces", "landenrichmentsystems", "muonimager", "combatstabilizers"}


def _text(value, limit=200):
    return str(value if value is not None else "").strip()[:limit]


def _integer(value, default=0):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default




class ColonisationFeature(SystemPlanner, Feature):
    id = "colonisation"
    title = "Colonisation"
    page = "colonisation"
    events = frozenset({"*"})
    replay = True               # the journal's record and the docked site count the catch-up too
    hooks = {"overlay.opened": "overlay_opened", "game.market": "market_file",
             "game.cargo": "cargo_file", "game.destination": "on_destination"}

    def __init__(self, core):
        super().__init__(core)
        self.colony = None
        self.raven = None
        self.raven_worker = None
        self.journal = None
        self.local = {}             # the journal's record: market id -> construction depot
        self.market = None
        self.market_seen = False
        self.docked = None
        # The fold hotkey flips "fold covered groups" until pressed again.
        self.fold_flipped = False
        self.overlay_showing = False
        self._ui = None

    # -- lifecycle ----------------------------------------------------------------------
    def start(self):
        from voidcompass.colonisation.colony import ColonyState
        from voidcompass.colonisation.system_journal import SystemJournal
        from voidcompass.services.raven_colonial import RavenColonialClient, RavenWorker
        self.colony = ColonyState(self.core.profile_file("colony.json"))
        self.raven = RavenColonialClient()
        self.raven_worker = RavenWorker()
        self.raven.set_api_key(self.core.config.get("raven_api_key"))
        self.journal = SystemJournal()

    def ready(self):
        self.load_local()
        # Raven Colonial projects (only with a key and sync on).
        self.refresh()

    def profile_changed(self, profile):
        from voidcompass.colonisation.colony import ColonyState
        from voidcompass.colonisation.system_journal import SystemJournal
        if self.colony is not None:
            self.colony.save()
        self.colony = ColonyState(self.core.profile_file("colony.json", profile))
        self.raven.set_api_key(self.core.config.get("raven_api_key"))
        self.docked = None
        self.journal = SystemJournal()
        self.load_local()
        self.refresh()

    def stop(self):
        if self.raven_worker is not None:
            self.raven_worker.shutdown()

    def settings_changed(self, keys):
        if {"raven_api_key", "raven_sync_enabled"} & set(keys or ()):
            # A new key or sync switch takes effect now.
            self.raven.set_api_key(self.core.config.get("raven_api_key"))
            self.refresh()

    def cmdr(self):
        return str(self.core.commander().get("name") or "").strip()

    def changed(self):
        """Repaint the tab and the overlay after any colonisation change."""
        self.core.publish(now=False)
        self.update_overlay()

    def ui_state(self):
        """What the page has open, for this commander, until the app closes."""
        profile = self.core.profile()
        if not isinstance(self._ui, dict) or self._ui.get("profile") != profile:
            self._ui = {"profile": profile,
                        "selected": None, "site_plans": None, "site_plans_system": "",
                        "planner": None, "planner_system": "", "planner_mine": None, "notice": "", "error": "",
                        "stats": {}, "markets": None, "carrier_search": None, "global_stats": None,
                        "nexuses": None, "nexus": None}
        return self._ui

    # -- the journal --------------------------------------------------------------------
    def observe(self, event, raw):
        if self.colony is None:
            return
        startup_replay = self.core.catching_up
        if self.journal is not None and self.journal.observe(event, raw) and not startup_replay:
            self.planner_on_journal(event, raw)
        handler = getattr(self, f"on_{event}", None)
        if callable(handler):
            try:
                handler(raw, startup_replay)
            except Exception as exc:
                logging.warning("Colonisation %s skipped: %s", event, exc)
        if event in ("ColonisationConstructionDepot", "ColonisationContribution"):
            self.record_local(event, raw, startup_replay)

    def on_destination(self, destination):
        """Status.json's target changed (the station identifier listens)."""
        if self.colony is not None:
            self.planner_on_destination(destination)

    # -- the journal's own record (construction depots seen) ----------------------------
    def load_local(self):
        """The record from the main database, with colonisation_data.json's extra fields (notes)."""
        from voidcompass.core.field_state import load_colonisation_data
        projects = {}
        database = self.core.database()
        if database is not None:
            conn, lock = database
            try:
                with lock:
                    rows = conn.execute(
                        "SELECT market_id, system_name, body_name, progress, complete, failed, "
                        "resources_json, last_updated FROM colonisation_projects ORDER BY last_updated DESC").fetchall()
                for row in rows:
                    try:
                        resources = json.loads(row[6] or "[]")
                    except Exception:
                        resources = []
                    projects[row[0]] = {"market_id": row[0], "system_name": row[1], "body_name": row[2],
                                        "progress": float(row[3] or 0), "complete": bool(row[4]), "failed": bool(row[5]),
                                        "resources": resources, "last_updated": int(row[7] or 0)}
            except sqlite3.Error:
                pass
        for market_id, saved in load_colonisation_data(self.core.config.get("colonisation_data_file")).items():
            if market_id in projects:
                for key, value in saved.items():
                    if key not in projects[market_id] or not projects[market_id].get(key):
                        projects[market_id][key] = value
            else:
                projects[market_id] = saved
        self.local = projects

    def _save_local_row(self, project):
        market_id = project.get("market_id")
        database = self.core.database()
        if market_id is None or database is None:
            return
        conn, lock = database
        with lock:
            try:
                conn.execute(
                    "INSERT OR REPLACE INTO colonisation_projects "
                    "(market_id, system_name, body_name, progress, complete, failed, resources_json, last_updated) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (int(market_id), project.get("system_name", ""), project.get("body_name", ""),
                     float(project.get("progress", 0)), 1 if project.get("complete") else 0,
                     1 if project.get("failed") else 0, json.dumps(project.get("resources") or []),
                     int(project.get("last_updated") or 0)))
                self.core.db_commit("colonisation")
            except sqlite3.Error as exc:
                self.core.log(f"❌ DB ERROR (Colonisation): {exc}")

    def _save_local_file(self):
        from voidcompass.core.field_state import save_colonisation_data
        save_colonisation_data(self.local, self.core.config.get("colonisation_data_file"))

    def record_local(self, event, raw, startup_replay):
        market_id = raw.get("MarketID")
        if event == "ColonisationConstructionDepot":
            if market_id is None:
                return
            existing = self.local.get(market_id, {})
            was_complete, was_failed = bool(existing.get("complete")), bool(existing.get("failed"))
            project = self.local[market_id] = {
                "market_id": market_id,
                "system_name": raw.get("SystemName", "") or existing.get("system_name") or self.core.here()["system"] or "",
                "body_name": raw.get("BodyName", "") or existing.get("body_name") or "",
                "site_name": existing.get("site_name") or self.site_name(market_id),
                "progress": float(raw.get("ConstructionProgress", raw.get("Progress", 0)) or 0),
                "complete": bool(raw.get("ConstructionComplete", False)),
                "failed": bool(raw.get("ConstructionFailed", False)),
                "resources": _depot_resources(raw),
                "last_updated": time.time(),
                "notes": existing.get("notes", ""),
                "activity": list(existing.get("activity") or []),
            }
            old_progress, new_progress = float(existing.get("progress") or 0), float(project.get("progress") or 0)
            if new_progress != old_progress or project["complete"] != was_complete or project["failed"] != was_failed:
                kind = "COMPLETE" if project["complete"] else "FAILED" if project["failed"] else "PROGRESS"
                project["activity"].append({"timestamp": raw.get("timestamp") or time.time(), "type": kind,
                                            "detail": f"Depot progress {new_progress * 100:.1f}%"})
                project["activity"] = project["activity"][-120:]
            self._save_local_row(project)
            if not startup_replay:
                self._save_local_file()
                self.core.publish(now=False)
                if not was_complete and project["complete"]:
                    site = raw.get("BodyName", "") or raw.get("SystemName", "") or "construction site"
                    self.core.toast("CONSTRUCTION COMPLETE", site, severity="success", duration=15)
            return
        project = self.local.get(market_id)
        if project is None:
            return
        project["last_updated"] = time.time()
        delivered = {}
        for row in raw.get("Contributions") or ():
            name = str((row or {}).get("Name", "")).lower()
            delivered[name] = int((row or {}).get("Amount", (row or {}).get("Count", 0)) or 0)
        for resource in project.get("resources", []):
            delta = delivered.get(resource["name"].lower(), 0)
            if delta:
                resource["provided"] = min(resource["required"], resource.get("provided", 0) + delta)
        if sum(int(value or 0) for value in delivered.values()):
            detail = ", ".join(f"{name}: {int(count):,}" for name, count in delivered.items() if count)
            activity = project.setdefault("activity", [])
            activity.append({"timestamp": raw.get("timestamp") or time.time(), "type": "DELIVERY", "detail": detail})
            project["activity"] = activity[-120:]
        self._save_local_row(project)
        if not startup_replay:
            self._save_local_file()
            self.core.publish(now=False)

    # -- Market.json and Cargo.json -----------------------------------------------------
    def market_file(self, data):
        """Market.json: what is in stock here, and a linked carrier's cargo."""
        if self.colony is None or not isinstance(data, dict):
            return
        market_id = data.get("MarketID")
        items = data.get("Items") or []
        self.market = {"market_id": market_id, "at": time.time(),
                       "items": {catalogue.commodity_id(item.get("Name")) for item in items
                                 if int(item.get("Stock") or 0) > 0}}
        self.market_seen = True
        if self.colony.has_carrier(market_id):
            raven = self.raven

            def reconcile():
                carrier = raven.carrier(market_id) or {}
                known = {catalogue.commodity_id(key): int(value or 0) for key, value in (carrier.get("cargo") or {}).items()}
                changes = {}
                for item in items:
                    name = catalogue.commodity_id(item.get("Name"))
                    stock = int(item.get("Stock") or 0)
                    if item.get("Producer") and known.get(name) != stock:
                        changes[name] = stock
                    elif not item.get("Producer") and not item.get("Consumer") and known.get(name, 0) > 0:
                        changes[name] = stock  # for sale, now sold out
                return raven.set_carrier_cargo(market_id, changes) if changes else carrier.get("cargo") or known
            self.raven_call(reconcile, lambda cargo: self.colony.apply_carrier_cargo(market_id, cargo), pending={}, label="Carrier market")
        self.update_overlay()

    def cargo_file(self):
        """Cargo.json: optionally share the ship's cargo with Raven Colonial."""
        if self.colony is None:
            return
        if self.core.config.get("raven_share_ship_cargo", False) and self.colony.visible_projects():
            cmdr, raven = self.cmdr(), self.raven
            known = self.core.ship()
            ship = {"cmdr": cmdr,
                    "name": str(known.get("ship_name") or known.get("ship_ident") or "Ship"),
                    "type": str(known.get("ship") or ""),
                    "maxCargo": int(known.get("active_capacity") or 0),
                    "cargo": {catalogue.commodity_id(row.get("Name")): int(row.get("Count") or 0)
                              for row in known["cargo"] if isinstance(row, dict)}}
            self.raven_call(lambda: raven.publish_current_ship(ship), label="Ship cargo")
        self.update_overlay()

    # -- the Construction Needs overlay -------------------------------------------------
    def overlay_opened(self, name):
        if name == "colony_needs_hud":
            self.update_overlay()

    def update_overlay(self):
        hud = self.core.overlay("colony_needs_hud")
        if hud is None or self.colony is None:
            return False
        try:
            model = self.overlay_model()
        except Exception as exc:
            logging.warning("Construction Needs model failed: %s", exc)
            model = None
        showing = self.overlay_wanted(model)
        if showing != self.overlay_showing:
            # "Hide other overlays while colonising" follows the panel.
            self.overlay_showing = showing
            if self.core.config.get("colony_hide_other_overlays", False):
                self.core.refresh_overlay_hiding()
        if showing:
            return hud.update(model)
        return hud.clear()

    # -- the record of Raven Colonial ---------------------------------------------------
    # -- lifecycle -------------------------------------------------------
    def raven_active(self):
        return bool(str(self.core.config.get("raven_api_key") or "").strip()
                    and self.core.config.get("raven_sync_enabled", True)
                    and self.raven is not None)

    def raven_call(self, call, on_done=None, pending=None, label="Raven Colonial"):
        """Run a Raven Colonial call in the background; results come back on
        the UI thread. ``pending`` marks the overlay "Updating..."."""
        if not self.raven_active():
            return False
        self.raven.set_commander(self.cmdr())
        colony = self.colony
        if pending is not None:
            colony.start_pending(pending)
            self.update_overlay()

        def done(result):
            def apply():
                if pending is not None:
                    colony.end_pending()
                colony.sync_error = ""
                if on_done is not None and colony is self.colony:
                    on_done(result)
                self.changed()
            self.core.post(apply)

        def failed(exc):
            def apply():
                if pending is not None:
                    colony.end_pending()
                colony.sync_error = f"{label}: {exc}"[:240]
                self.changed()
            self.core.post(apply)

        self.raven_worker.submit(call, on_done=done, on_error=failed)
        return True

    def refresh(self, build_id=None):
        """Fetch the commander's projects, primary, hidden ids and carriers
        (or one project) from Raven Colonial."""
        cmdr = self.cmdr()
        if not cmdr or not self.raven_active():
            return False
        raven = self.raven
        if build_id:
            return self.raven_call(lambda: raven.project(build_id), self.colony.replace_project, pending={})

        def fetch():
            return {"projects": raven.active_projects(cmdr), "primary": raven.primary(cmdr) or "",
                    "hidden": raven.hidden_ids(cmdr), "carriers": raven.commander_carriers(cmdr)}

        return self.raven_call(fetch, lambda data: self.colony.apply_sync(**data), pending={}, label="Raven sync")

    # -- journal ---------------------------------------------------------
    def on_LoadGame(self, raw, startup_replay):
        if not startup_replay:
            self.refresh()

    def on_Docked(self, raw, startup_replay):
        self.docked = {
            "station_name": raw.get("StationName") or "", "station_type": raw.get("StationType") or "",
            "market_id": raw.get("MarketID"), "system_address": raw.get("SystemAddress"),
            "system_name": raw.get("StarSystem") or "", "services": list(raw.get("StationServices") or ()),
            "faction": (raw.get("StationFaction") or {}).get("Name") or "",
        }
        self.market_seen = False
        self.colony.last_depot = None
        self.colony.untracked_project = None
        docked = self.docked
        if not catalogue.is_construction_site(docked["station_name"], docked["services"]):
            self.update_overlay()
            return
        # Keep the site's name on the local (journal) project record.
        local = self.local.get(docked["market_id"])
        if isinstance(local, dict):
            local["site_name"] = catalogue.default_project_name(docked["station_name"])
            local["system_address"] = docked["system_address"]
        if startup_replay:
            # Launched while docked here: the panel shows from the journal alone.
            self.update_overlay()
            return
        project = self.colony.project_at(docked["system_address"], docked["market_id"])
        raven = self.raven
        if project is None:
            # Someone else may be tracking this site.
            self.raven_call(lambda: raven.project_at(docked["system_address"], docked["market_id"]),
                             lambda found: setattr(self.colony, "untracked_project", found), pending={})
        else:
            changes = {}
            if docked["faction"] and project.get("factionName") != docked["faction"]:
                changes["factionName"] = docked["faction"]
            body_id = self.core.here()["body_id"]
            body_name = (self.core.here()["body"] or None)
            if body_id is not None and body_name and (project.get("bodyNum") != body_id or project.get("bodyName") != body_name):
                changes.update(bodyNum=body_id, bodyName=body_name)
            if changes:
                build_id = project["buildId"]
                self.raven_call(lambda: raven.update_project(build_id, changes), self.colony.replace_project, pending={})
        self.update_overlay()

    def site_name(self, market_id):
        """The docked construction site's name, for the journal's record."""
        docked = self.docked or {}
        if str(docked.get("market_id")) != str(market_id):
            return ""
        if not catalogue.is_construction_site(docked.get("station_name"), docked.get("services")):
            return ""
        return catalogue.default_project_name(docked.get("station_name"))

    def on_Undocked(self, raw, startup_replay):
        self.docked = None
        self.market_seen = False
        self.colony.last_depot = None
        self.colony.untracked_project = None
        self.update_overlay()

    def on_ColonisationConstructionDepot(self, raw, startup_replay):
        previous = self.colony.last_depot
        self.colony.last_depot = raw
        docked = self.docked or {}
        address = docked.get("system_address") or self.core.here()["system_address"]
        if startup_replay:
            self.update_overlay()
            return
        market_id = raw.get("MarketID")
        raven = self.raven
        if raw.get("ConstructionComplete"):
            project = next((row for row in self.colony.projects if str(row.get("marketId")) == str(market_id)), None)
            if project and not project.get("complete"):
                build_id = project["buildId"]

                def finished(_result):
                    project["complete"] = True
                    self.colony.save()
                    self.refresh()
                self.raven_call(lambda: raven.complete_project(build_id), finished, pending={})
            self.update_overlay()
            return
        unchanged = bool(previous and previous.get("MarketID") == market_id
                         and previous.get("ConstructionProgress") == raw.get("ConstructionProgress")
                         and catalogue.depot_needs(previous.get("ResourcesRequired")) == catalogue.depot_needs(raw.get("ResourcesRequired")))
        project = self.colony.project_at(address, market_id)
        if project is None and self.colony.untracked_project and str(self.colony.untracked_project.get("marketId")) == str(market_id):
            project = self.colony.untracked_project
        needed = catalogue.depot_needs(raw.get("ResourcesRequired"))
        if project and not unchanged:
            current = {catalogue.commodity_id(key): int(value or 0) for key, value in (project.get("commodities") or {}).items()}
            if sum(needed.values()) != sum(current.get(key, 0) for key in needed) or needed != {key: current.get(key, 0) for key in needed}:
                build_id = project["buildId"]
                fields = {"commodities": needed, "maxNeed": catalogue.depot_total(raw.get("ResourcesRequired")),
                          "colonisationConstructionDepot": raw}

                def saved(result):
                    if not self.colony.replace_project(result):
                        self.refresh()  # newly joined: fetch everything
                self.raven_call(lambda: raven.update_project(build_id, fields), saved, pending={})
        self.update_overlay()

    def on_ColonisationContribution(self, raw, startup_replay):
        docked = self.docked
        if startup_replay or not docked or not catalogue.is_construction_site(docked["station_name"], docked["services"]):
            return
        delivered = {}
        for row in raw.get("Contributions") or ():
            name = catalogue.commodity_id((row or {}).get("Name"))
            if name:
                delivered[name] = delivered.get(name, 0) + int((row or {}).get("Amount", 0) or 0)
        project = self.colony.project_at(docked["system_address"], docked["market_id"]) or self.colony.untracked_project
        if not delivered or not project or not project.get("buildId"):
            return
        build_id, cmdr, raven = project["buildId"], self.cmdr(), self.raven
        self.raven_call(lambda: raven.contribute(build_id, cmdr, delivered),
                         lambda _r: self.refresh(build_id), pending=delivered, label="Delivery")

    def on_ColonisationBeaconDeployed(self, raw, startup_replay):
        system = self.core.here()["system"]
        if startup_replay or not system:
            return
        cmdr, raven = self.cmdr(), self.raven
        self.raven_call(lambda: raven.update_system(system, {"update": [], "delete": [], "architect": cmdr}),
                         label="Architect")

    def linked_carrier(self, market_id):
        docked = self.docked or {}
        return (str(docked.get("station_type") or "").casefold() == "fleetcarrier"
                and self.colony.has_carrier(market_id))

    def supply_carrier(self, market_id, delta):
        raven = self.raven
        self.raven_call(lambda: raven.supply_carrier(market_id, delta),
                         lambda cargo: self.colony.apply_carrier_cargo(market_id, cargo),
                         pending=delta, label="Carrier cargo")

    def on_MarketBuy(self, raw, startup_replay):
        market_id = raw.get("MarketID")
        if not startup_replay and self.linked_carrier(market_id):
            self.supply_carrier(market_id, {catalogue.commodity_id(raw.get("Type")): -int(raw.get("Count") or 0)})
        self.update_overlay()

    def on_MarketSell(self, raw, startup_replay):
        market_id = raw.get("MarketID")
        if not startup_replay and self.linked_carrier(market_id):
            self.supply_carrier(market_id, {catalogue.commodity_id(raw.get("Type")): int(raw.get("Count") or 0)})
        self.update_overlay()

    def on_CargoTransfer(self, raw, startup_replay):
        docked = self.docked or {}
        market_id = docked.get("market_id")
        if startup_replay or not self.linked_carrier(market_id):
            return
        delta = {}
        for row in raw.get("Transfers") or ():
            name = catalogue.commodity_id((row or {}).get("Type"))
            count = int((row or {}).get("Count") or 0)
            direction = str((row or {}).get("Direction") or "").casefold()
            if direction == "tocarrier":
                delta[name] = delta.get(name, 0) + count
            elif direction == "toship":
                delta[name] = delta.get(name, 0) - count
        if delta:
            self.supply_carrier(market_id, delta)

    # -- Market.json and Cargo.json --------------------------------------
    def market_items(self):
        market = self.market
        docked = self.docked
        if not market or not docked or str(market.get("market_id")) != str(docked.get("market_id")):
            return None
        return market["items"]

    def toggle_fold(self):
        self.fold_flipped = not self.fold_flipped
        self.update_overlay()

    def overlay_options(self):
        options = overlay_options(self.core.config)
        if self.fold_flipped:
            options["colony_collapse_covered"] = not options["colony_collapse_covered"]
        return options

    def overlay_model(self):
        return overlay_model(
            self.colony, self.cmdr(), docked=self.docked,
            current_address=self.core.here()["system_address"],
            ship_cargo=self.core.ship()["cargo"],
            capacity=self.core.ship()["active_capacity"], market_items=self.market_items(),
            options=self.overlay_options(),
        )

    def hud_project(self):
        """The site the Navigation HUD's Building moment is about: what's being built, and how far along it is (0 to 1; None
        when neither the site nor its project says). The overlay's own choice: the one you're at, else your primary."""
        colony, docked = self.colony, self.docked or {}
        at_site = bool(docked) and catalogue.is_construction_site(docked.get("station_name"), docked.get("services"))
        project = colony.project_at(docked.get("system_address"), docked.get("market_id")) if at_site else colony.project(colony.primary_build_id)
        visible = colony.visible_projects()
        project = project or (visible[0] if not at_site and len(visible) == 1 else None) or {}
        return {"type": catalogue.build_type_label(project.get("buildType")) if project.get("buildType") else "",
                "progress": self.project_progress(project, at_site)}

    def project_progress(self, project, here=None):
        """How far along a project is, 0 to 1: the site's own word for it while you're docked there (``here``), else how much of
        what it needed has been brought. None when neither says, and for a carrier being loaded, which isn't being built."""
        docked = self.docked or {}
        if str(project.get("buildType") or "").casefold() == catalogue.FC_LOADING:
            return None
        if here is None:
            here = bool(docked) and catalogue.is_construction_site(docked.get("station_name"), docked.get("services")) \
                and self.colony.project_at(docked.get("system_address"), docked.get("market_id")) is project
        depot = self.colony.last_depot or {}
        progress = depot.get("ConstructionProgress") if here and str(depot.get("MarketID")) == str(docked.get("market_id")) else None
        if progress is None and project.get("maxNeed"):
            left = project.get("sumNeed")
            left = left if left is not None else sum(int(value or 0) for value in (project.get("commodities") or {}).values())
            progress = 1 - left / project["maxNeed"]
        return max(0.0, min(1.0, float(progress))) if progress is not None else None

    def overlay_wanted(self, model):
        """SrvSurvey's rules for showing the panel on its own."""
        if model is None:
            return False
        focus = self.core.here()["gui_focus"]
        if focus in _GUI_MAPS:
            return False
        docked = self.docked
        if docked and catalogue.is_construction_site(docked["station_name"], docked["services"]):
            return True
        has_projects = bool(self.colony.visible_projects())
        if docked and focus == _GUI_STATION_SERVICES:
            if (self.market_seen and has_projects) or self.colony.project_at(docked["system_address"], docked["market_id"]):
                return True
            if "squadronbank" in {str(item).casefold() for item in docked["services"]}:
                return True
        if self.core.config.get("colony_show_on_right_panel", True) and focus == _GUI_RIGHT_PANEL and has_projects:
            return True
        return False


    # -- the page -----------------------------------------------------------------------
    def workspace(self):
        colony = self.colony
        ui = self.ui_state()
        capacity = int(self.core.ship()["active_capacity"] or 0)
        cmdr = self.cmdr()
        has_key = bool(str(self.core.config.get("raven_api_key") or "").strip())
        data = {
            "raven": {
                "has_key": has_key, "sync": bool(self.core.config.get("raven_sync_enabled", True)),
                "active": self.raven_active(), "cmdr": cmdr, "site": SITE_URL,
                "synced_at": getattr(colony, "synced_at", 0) or 0,
                "error": getattr(colony, "sync_error", "") or "", "pending": bool(getattr(colony, "pending", 0)),
            },
            "capacity": capacity, "notice": ui.get("notice") or "", "error": ui.get("error") or "",
            "projects": [], "totals": {}, "selected": None, "site": None,
            "carriers": [], "local": self.local_projects(),
            "build_types": [{"build_type": row.get("buildType"), "name": row.get("displayName"), "tier": row.get("tier"),
                             "location": row.get("location"), "layouts": list(row.get("layouts") or ())}
                            for row in catalogue.build_types()],
            "planner": self.planner_snapshot(),
            "stats": ui.get("stats") or {}, "markets": ui.get("markets"), "carrier_search": ui.get("carrier_search"),
            "global_stats": ui.get("global_stats"), "nexuses": ui.get("nexuses"), "nexus": self.nexus_snapshot(ui.get("nexus")),
            "assignments": [], "current_system": self.core.here()["system"],
            "build_commodities": sorted(({"id": key, "name": row["name"]} for key, row in catalogue.commodities().items()
                                         if key not in _RETIRED_COMMODITIES), key=lambda row: row["name"].casefold()),
            "market_limits": {"distance": _MAX_MARKET_DISTANCE, "arrival": _MAX_MARKET_ARRIVAL, "sizes": list(_SHIP_SIZES)},
        }
        if colony is None:
            return data
        rows = project_rows(colony, capacity)
        data["projects"] = rows
        remaining = sum(row["remaining"] for row in rows if row["visible"] and not row["complete"])
        data["totals"] = {"remaining": remaining, "trips": math.ceil(remaining / capacity) if capacity and remaining else None,
                          "visible": sum(1 for row in rows if row["visible"])}
        selected_id = ui.get("selected") or colony.primary_build_id or (rows[0]["build_id"] if rows else None)
        project = colony.project(selected_id)
        if project:
            data["selected"] = self.project_detail(project, cmdr)
        data["assignments"] = self.assignments(cmdr)
        data["carriers"] = [{
            "market_id": carrier.get("marketId"), "name": carrier.get("name") or "",
            "display_name": carrier.get("displayName") or "", "system": carrier.get("systemName") or "",
            "access": carrier.get("access") or "", "last_refresh": carrier.get("lastRefresh"),
            "sales": [{"id": catalogue.commodity_id(row.get("name")), "name": catalogue.commodity_name(row.get("name")),
                       "price": row.get("price"), "total": row.get("total"), "outstanding": row.get("outstanding")}
                      for row in carrier.get("sales") or () if isinstance(row, dict)],
            "purchases": [{"id": catalogue.commodity_id(row.get("name")), "name": catalogue.commodity_name(row.get("name")),
                           "price": row.get("price"), "total": row.get("total"), "outstanding": row.get("outstanding")}
                          for row in carrier.get("purchases") or () if isinstance(row, dict)],
            "cargo_total": sum(int(value or 0) for value in (carrier.get("cargo") or {}).values()),
            "cargo": sorted(({"id": key, "name": catalogue.commodity_name(key), "count": int(value or 0)}
                             for key, value in (carrier.get("cargo") or {}).items() if int(value or 0)),
                            key=lambda item: item["name"].casefold()),
        } for carrier in colony.carriers.values()]
        data["site"] = self.site_snapshot(ui)
        return data

    def project_detail(self, project, cmdr):
        colony = self.colony
        ship = {}
        for row in self.core.ship()["cargo"]:
            if isinstance(row, dict):
                name = catalogue.commodity_id(row.get("Name"))
                ship[name] = ship.get(name, 0) + int(row.get("Count") or 0)
        carrier_ids = {str(fc.get("marketId")) for fc in project.get("linkedFC") or ()}
        fc_cargo = colony.carrier_cargo(carrier_ids) if carrier_ids else {}
        needs = colony.needs([project], cmdr)
        commanders = project.get("commanders") or {}
        groups = {}
        for name, need in (project.get("commodities") or {}).items():
            name = catalogue.commodity_id(name)
            need = int(need or 0)
            if need <= 0:
                continue
            assigned = sorted(who for who, items in commanders.items()
                              if name in {catalogue.commodity_id(item) for item in items or ()})
            groups.setdefault(catalogue.commodity_category(name), []).append({
                "id": name, "name": catalogue.commodity_name(name), "need": need,
                "fc": fc_cargo.get(name, 0), "ship": ship.get(name, 0), "assigned": assigned,
                "mine": name in needs["assigned_me"], "ready": name in set(project.get("ready") or ()),
            })
        me = cmdr.casefold()
        return {
            "build_id": project.get("buildId"), "name": project.get("buildName") or "Project",
            "type": catalogue.build_type_label(project.get("buildType")), "build_type": project.get("buildType") or "",
            "system": project.get("systemName") or "", "body": project.get("bodyName") or "",
            "faction": project.get("factionName") or "", "architect": project.get("architectName") or "",
            "notes": project.get("notes") or "", "discord": project.get("discordLink") or "",
            "ready": [catalogue.commodity_id(item) for item in project.get("ready") or ()],
            "loading": str(project.get("buildType") or "").casefold() == catalogue.FC_LOADING,
            "architect_is_me": str(project.get("architectName") or "").casefold() == cmdr.casefold(),
            "time_due": project.get("timeDue"), "time_started": project.get("timestarted") or project.get("timeStarted"),
            "stats": None,
            "max_need": int(project.get("maxNeed") or 0), "progress": self.project_progress(project),
            "remaining": sum(int(value or 0) for value in (project.get("commodities") or {}).values()),
            "complete": bool(project.get("complete")), "primary": project.get("buildId") == colony.primary_build_id,
            "visible": project.get("buildId") not in set(colony.hidden_ids),
            "url": project_url(project.get("buildId")), "system_url": system_url(project.get("systemName")),
            "groups": [{"name": name, "rows": sorted(rows, key=lambda row: row["name"].casefold())}
                       for name, rows in sorted(groups.items(), key=lambda item: item[0].casefold())],
            "commanders": [{"name": who, "assigned": [catalogue.commodity_name(item) for item in items or ()], "me": who.casefold() == me}
                           for who, items in sorted(commanders.items(), key=lambda item: item[0].casefold())],
            "member": any(who.casefold() == me for who in commanders),
            "carriers": [{"market_id": fc.get("marketId"), "name": fc.get("name") or "", "display_name": fc.get("displayName") or ""}
                         for fc in project.get("linkedFC") or ()],
        }

    def site_snapshot(self, ui):
        docked = self.docked
        if not docked:
            return None
        colony = self.colony
        at_site = catalogue.is_construction_site(docked["station_name"], docked["services"])
        at_carrier = str(docked.get("station_type") or "").casefold() == "fleetcarrier"
        if not at_site and not at_carrier:
            return None
        site = {"station": docked["station_name"], "system": docked["system_name"], "market_id": docked["market_id"],
                "at_site": at_site, "at_carrier": at_carrier,
                "carrier_linked": colony.has_carrier(docked["market_id"]) if at_carrier else False}
        if not at_site:
            return site
        project = colony.project_at(docked["system_address"], docked["market_id"])
        depot = colony.last_depot if colony.last_depot and str(colony.last_depot.get("MarketID")) == str(docked["market_id"]) else None
        site.update({
            "name": catalogue.default_project_name(docked["station_name"]),
            "primary_port": catalogue.is_primary_port_site(docked["station_name"]),
            "tracked": bool(project), "build_id": (project or {}).get("buildId"),
            "untracked": bool(colony.untracked_project), "untracked_name": (colony.untracked_project or {}).get("buildName") or "",
            "untracked_id": (colony.untracked_project or {}).get("buildId"),
            "depot_known": bool(depot),
            "needs": [{"id": key, "name": catalogue.commodity_name(key), "need": value}
                      for key, value in sorted(catalogue.depot_needs((depot or {}).get("ResourcesRequired")).items(),
                                               key=lambda item: catalogue.commodity_name(item[0]).casefold()) if value],
            "suggested_type": (catalogue.match_by_cargo(catalogue.depot_needs((depot or {}).get("ResourcesRequired"))) or {}).get("buildType") if depot else None,
            "orbital": not bool((self.core.here()["body"] or None)),
            "bodies": [{"id": item.get("body_id"), "name": item.get("name") or ""}
                       for item in self.core.bodies()
                       if isinstance(item, dict) and item.get("body_id") is not None and not item.get("is_belt")],
            "body_id": self.core.here()["body_id"],
            "architect": self.cmdr(),
            "site_plans": [plan for plan in ui.get("site_plans") or () if plan.get("status") == "plan"]
            if ui.get("site_plans_system") == docked["system_name"] else None,
        })
        return site

    def local_projects(self):
        """Construction depots seen in this commander's journal."""
        rows = []
        for market_id, project in self.local.items():
            if not isinstance(project, dict):
                continue
            resources = []
            for row in project.get("resources") or ():
                required, provided = int(row.get("required") or 0), int(row.get("provided") or 0)
                resources.append({"id": catalogue.commodity_id(row.get("name")),
                                  "name": catalogue.commodity_name(row.get("name")),
                                  "required": required, "provided": provided, "need": max(0, required - provided)})
            rows.append({
                "market_id": market_id, "name": project.get("site_name") or project.get("body_name") or "Construction site",
                "system": project.get("system_name") or "", "progress": float(project.get("progress") or 0),
                "complete": bool(project.get("complete")), "failed": bool(project.get("failed")),
                "remaining": sum(row["need"] for row in resources),
                "resources": sorted(resources, key=lambda row: (not row["need"], row["name"].casefold())),
                "last_updated": project.get("last_updated") or 0,
                "activity": list(project.get("activity") or ())[-8:],
            })
        return sorted(rows, key=lambda row: (row["complete"], -float(row["last_updated"] or 0)))

    # -- commands --------------------------------------------------------
    def command(self, operation, payload):
        ui = self.ui_state()
        ui["notice"], ui["error"] = "", ""
        colony = self.colony
        if colony is None:
            return False
        cmdr = self.cmdr()
        raven = self.raven
        build_id = _text(payload.get("build_id"), 80) or None
        if operation == "select":
            ui["selected"] = build_id
            return True
        if operation == "open_raven":
            webbrowser.open_new_tab(project_url(build_id) if build_id else SITE_URL)
            return True
        if operation == "open_link":
            url = _text(payload.get("url"), 400)
            if url.startswith(("https://", "http://")):
                webbrowser.open_new_tab(url)
            return True
        if operation == "open_system":
            webbrowser.open_new_tab(system_url(_text(payload.get("system"), 120)))
            return True
        if not self.raven_active():
            ui["error"] = "Add your Raven Colonial key in Settings > Integrations (and leave sync on) first."
            return True
        if operation.startswith("planner_"):
            return self.planner_command(operation, payload, ui)
        if operation.startswith(("nexus_", "carrier_", "project_", "markets_", "stats_")):
            return self.command_extra(operation, payload, ui, cmdr, build_id)
        if operation == "refresh":
            return self.refresh()
        if operation == "set_primary":
            primary = None if colony.primary_build_id == build_id else build_id
            return self.raven_call(lambda: raven.set_primary(cmdr, primary),
                                    lambda _r: (setattr(colony, "primary_build_id", primary), colony.save()), pending={})
        if operation == "toggle_visible" and build_id:
            hidden = set(colony.hidden_ids)
            hidden.symmetric_difference_update({build_id})
            return self.raven_call(lambda: raven.set_hidden_ids(cmdr, sorted(hidden)),
                                    lambda ids: colony.apply_sync(hidden=ids), pending={})
        if operation in {"assign", "unassign"} and build_id:
            commodity = catalogue.commodity_id(payload.get("commodity"))
            call = raven.assign if operation == "assign" else raven.unassign
            return self.raven_call(lambda: call(build_id, cmdr, commodity), lambda _r: self.refresh(build_id), pending={})
        if operation in {"join", "leave"} and build_id:
            call = raven.link_commander if operation == "join" else raven.unlink_commander
            return self.raven_call(lambda: call(build_id, cmdr), lambda _r: self.refresh(), pending={})
        if operation == "save_details" and build_id:
            fields = {key: _text(payload.get(source), limit) for key, source, limit in (
                ("buildName", "name", 120), ("notes", "notes", 2000), ("architectName", "architect", 80),
                ("factionName", "faction", 120), ("discordLink", "discord", 300)) if source in payload}
            return self.raven_call(lambda: raven.update_project(build_id, fields), colony.replace_project, pending={})
        if operation == "complete" and build_id and payload.get("confirmed"):
            return self.raven_call(lambda: raven.complete_project(build_id), lambda _r: self.refresh(), pending={})
        if operation == "load_site_plans":
            system = _text(self.docked and self.docked.get("system_name"), 160)
            if not system:
                return False

            def plans(sites):
                ui["site_plans"], ui["site_plans_system"] = list(sites or ()), system
            return self.raven_call(lambda: raven.system_sites(system), plans)
        if operation == "create_project":
            return self.create_project(payload, ui)
        if operation == "link_carrier":
            return self.link_docked_carrier(ui)
        if operation == "unlink_carrier":
            market_id = _integer(payload.get("market_id"), 0)
            return bool(market_id) and self.raven_call(lambda: raven.unlink_carrier(cmdr, market_id),
                                                        lambda _r: self.refresh(), pending={})
        if operation == "link_project_carrier" and build_id:
            market_id = _integer(payload.get("market_id"), 0)
            return bool(market_id) and self.raven_call(lambda: raven.link_project_carrier(build_id, market_id),
                                                        lambda _r: self.refresh(build_id), pending={})
        return False

    # -- projects, carriers, markets, stats, nexus -----------------------
    def assignments(self, cmdr):
        """Everything assigned to this commander, across their projects."""
        me = cmdr.casefold()
        rows = []
        for project in self.colony.projects:
            mine = next((items for who, items in (project.get("commanders") or {}).items() if who.casefold() == me), None)
            needs = {catalogue.commodity_id(key): int(value or 0) for key, value in (project.get("commodities") or {}).items()}
            for item in mine or ():
                commodity = catalogue.commodity_id(item)
                if needs.get(commodity, 0) > 0:
                    rows.append({"build_id": project.get("buildId"), "project": project.get("buildName") or "",
                                 "system": project.get("systemName") or "", "id": commodity,
                                 "name": catalogue.commodity_name(commodity), "need": needs[commodity]})
        return sorted(rows, key=lambda row: (row["name"].casefold(), row["project"].casefold()))

    def nexus_snapshot(self, nexus):
        if not isinstance(nexus, dict):
            return None
        systems = []
        for row in nexus.get("systems") or ():
            if isinstance(row, dict):
                total, progress = int(row.get("total") or 0), int(row.get("progress") or 0)
                systems.append({"name": row.get("name"), "nickname": row.get("nickname") or "", "id64": row.get("id64"),
                                "type": row.get("type") or "", "total": total, "progress": progress,
                                "builds": len(row.get("builds") or ()), "fcs": list(row.get("fcs") or ()),
                                "url": system_url(row.get("name"))})
        return {"id": nexus.get("id"), "name": nexus.get("name") or "", "open": bool(nexus.get("open")),
                "owner": nexus.get("owner") or "", "notes": nexus.get("notes") or "", "cmdrs": list(nexus.get("cmdrs") or ()),
                "fcs": [{"market_id": fc.get("marketId"), "name": fc.get("name"), "display_name": fc.get("displayName") or ""}
                        for fc in nexus.get("fcs") or () if isinstance(fc, dict)],
                "systems": systems, "url": nexus_url(nexus.get("id")),
                "mine": str(nexus.get("owner") or "").casefold() == self.cmdr().casefold()}

    def command_extra(self, operation, payload, ui, cmdr, build_id):
        colony, raven = self.colony, self.raven
        if operation == "project_delete" and build_id and payload.get("confirmed"):
            def deleted(_result):
                ui["selected"] = None
                ui["notice"] = "Project deleted."
                self.refresh()
            return self.raven_call(lambda: raven.delete_project(build_id), deleted, pending={}, label="Delete project")
        if operation == "project_stats" and build_id:
            def got(stats):
                ui.setdefault("stats", {})[build_id] = _stats_summary(stats or {})
            return self.raven_call(lambda: raven.project_stats(build_id), got, label="Project stats")
        if operation == "project_ready" and build_id:
            commodity = catalogue.commodity_id(payload.get("commodity"))
            ready = bool(payload.get("ready"))
            return bool(commodity) and self.raven_call(lambda: raven.set_ready(build_id, [commodity], ready),
                                                        lambda _r: self.refresh(build_id), pending={}, label="Ready")
        if operation == "project_fc_loading":
            name = _text(payload.get("name"), 120)
            if not name:
                ui["error"] = "Name the loading project."
                return True

            def created(project):
                if isinstance(project, dict) and project.get("buildId"):
                    ui["selected"] = project["buildId"]
                    ui["notice"] = f"Fleet carrier loading project created: {name}."
                self.refresh()
            return self.raven_call(lambda: raven.create_fc_loading_project(name), created, pending={}, label="Create loading project")
        if operation == "markets_find":
            project = colony.project(build_id) if build_id else None
            needs = {catalogue.commodity_id(key): int(value or 0) for key, value in ((project or {}).get("commodities") or {}).items()} \
                if project else dict(colony.needs(colony.visible_projects(), cmdr)["commodities"])
            needs = {key: value for key, value in needs.items() if value > 0}
            if not needs:
                ui["error"] = "Nothing left to buy."
                return True
            size = _text(payload.get("ship_size"), 10)
            options = {
                "refSystem": _text(payload.get("ref_system"), 160) or self.core.here()["system"] or (project or {}).get("systemName") or "Sol",
                "maxDistance": max(0, min(_MAX_MARKET_DISTANCE, _integer(payload.get("max_distance"), 100))),
                "maxArrival": max(0, min(_MAX_MARKET_ARRIVAL, _integer(payload.get("max_arrival"), 10000))),
                "shipSize": size if size in _SHIP_SIZES else "large",
                "noSurface": bool(payload.get("no_surface")), "noFC": bool(payload.get("no_fc")),
                "requireNeed": bool(payload.get("require_need")), "hasShipyard": bool(payload.get("has_shipyard")),
                "commodities": needs,
            }

            def found(result):
                ui["markets"] = _markets_summary(result or {}, needs, options, build_id)
            return self.raven_call(lambda: raven.find_markets(options), found, label="Find markets")
        if operation == "markets_clear":
            ui["markets"] = None
            return True
        if operation == "carrier_cargo":
            market_id = _integer(payload.get("market_id"), 0)
            cargo = {catalogue.commodity_id(key): max(0, _integer(value, 0)) for key, value in (payload.get("cargo") or {}).items()
                     if catalogue.commodity_id(key)}
            return bool(market_id) and self.raven_call(lambda: raven.set_carrier_cargo(market_id, cargo),
                                                        lambda result: colony.apply_carrier_cargo(market_id, result),
                                                        pending={}, label="Carrier cargo")
        if operation == "carrier_rename":
            market_id = _integer(payload.get("market_id"), 0)
            name = _text(payload.get("display_name"), 80)
            return bool(market_id) and self.raven_call(lambda: raven.rename_carrier(market_id, name),
                                                        lambda _r: self.refresh(), label="Rename carrier")
        if operation == "carrier_search":
            name = _text(payload.get("name"), 60)
            if len(name) < 3:
                ui["error"] = "Type at least 3 characters of the carrier's callsign or name."
                return True

            def found(rows):
                ui["carrier_search"] = {"query": name, "results": [
                    {"market_id": row.get("market_id"), "name": row.get("name") or "", "carrier_name": row.get("carrier_name") or "",
                     "linked": colony.has_carrier(row.get("market_id"))} for row in rows or () if isinstance(row, dict)][:25]}
            return self.raven_call(lambda: raven.find_carriers(name), found, label="Find carrier")
        if operation == "carrier_link_found":
            market_id = _integer(payload.get("market_id"), 0)

            def link():
                if not raven.carrier(market_id):
                    raven.check_carrier(market_id)
                raven.link_carrier(cmdr, market_id)
                return True

            def linked(_result):
                ui["carrier_search"] = None
                ui["notice"] = "Fleet carrier linked."
                self.refresh()
            return bool(market_id) and self.raven_call(link, linked, pending={}, label="Link carrier")
        if operation == "carrier_refresh":
            market_id = _integer(payload.get("market_id"), 0)
            return bool(market_id) and self.raven_call(lambda: raven.refresh_carrier(market_id),
                                                        lambda _r: self.refresh(), label="Refresh carrier")
        if operation == "stats_load":
            def got(stats):
                ui["global_stats"] = _global_stats(stats or {})
            return self.raven_call(raven.global_stats, got, label="Raven statistics")
        if operation == "nexus_list":
            def got(rows):
                ui["nexuses"] = [{"id": row.get("id"), "name": row.get("name"), "open": bool(row.get("open")),
                                  "owner": row.get("owner"), "destination": row.get("destination")}
                                 for row in rows or () if isinstance(row, dict)]
            return self.raven_call(raven.my_nexuses, got, label="Your nexuses")
        if operation == "nexus_open":
            nexus_id = _text(payload.get("id"), 80)

            def got(nexus):
                ui["nexus"] = nexus
            return bool(nexus_id) and self.raven_call(lambda: raven.nexus(nexus_id), got, label="Nexus")
        if operation == "nexus_close":
            ui["nexus"] = None
            return True
        if operation == "nexus_create":
            name = _text(payload.get("name"), 80)
            if not name:
                ui["error"] = "Name the nexus."
                return True

            def created(nexus):
                ui["nexus"] = nexus
                ui["nexuses"] = None
            return self.raven_call(lambda: raven.create_nexus(name), created, label="Create nexus")
        if operation == "nexus_delete" and payload.get("confirmed"):
            nexus_id = _text(payload.get("id"), 80)

            def deleted(_result):
                ui["nexus"], ui["nexuses"] = None, None
                ui["notice"] = "Nexus deleted."
            return bool(nexus_id) and self.raven_call(lambda: raven.delete_nexus(nexus_id), deleted, label="Delete nexus")
        if operation == "nexus_set":
            nexus = ui.get("nexus") or {}
            nexus_id = nexus.get("id")
            field = payload.get("field")
            if not nexus_id:
                return False
            if field == "name":
                call = ("setName", _text(payload.get("value"), 80))
            elif field == "notes":
                call = ("setNotes", _text(payload.get("value"), 4000))
            elif field == "open":
                call = ("setPrivate", bool(payload.get("value")))
            elif field == "systems":
                call = ("setSystems", [_text(item, 160) for item in payload.get("value") or () if _text(item, 160)][:200])
            elif field == "cmdrs":
                call = ("setCmdrs", [_text(item, 80) for item in payload.get("value") or () if _text(item, 80)][:100])
            elif field == "fcs":
                call = ("setFCs", [_integer(item, 0) for item in payload.get("value") or () if _integer(item, 0)][:50])
            else:
                return False

            def saved(result):
                if isinstance(result, dict):
                    ui["nexus"] = result
            return self.raven_call(lambda: raven.update_nexus(nexus_id, *call), saved, label="Nexus")
        if operation == "nexus_open_raven":
            webbrowser.open_new_tab(nexus_url((ui.get("nexus") or {}).get("id")))
            return True
        return False

    def create_project(self, payload, ui):
        docked = self.docked
        colony = self.colony
        depot = colony.last_depot
        if not docked or not catalogue.is_construction_site(docked["station_name"], docked["services"]):
            ui["error"] = "Dock at a construction site to create its project."
            return True
        if not depot or str(depot.get("MarketID")) != str(docked["market_id"]):
            ui["error"] = "Open Construction Services first, so the site's needs are known."
            return True
        layout = _text(payload.get("layout"), 60).casefold()
        if catalogue.build_type_for(layout) is None:
            ui["error"] = "Choose a build type."
            return True
        cmdr = self.cmdr()
        body_id = payload.get("body_id")
        body_id = None if body_id in (None, "", "-1", -1) else _integer(body_id, None)
        body_name = next((item.get("name") for item in self.core.bodies()
                          if isinstance(item, dict) and item.get("body_id") == body_id), None)
        coords = list(self.core.here()["coords"] or ())[:3]
        project = {
            "buildType": layout, "buildName": _text(payload.get("name"), 120) or catalogue.default_project_name(docked["station_name"]),
            "architectName": _text(payload.get("architect"), 80) or cmdr, "factionName": docked.get("faction") or "",
            "notes": _text(payload.get("notes"), 2000), "isPrimaryPort": catalogue.is_primary_port_site(docked["station_name"]),
            "marketId": docked["market_id"], "systemAddress": docked["system_address"], "systemName": docked["system_name"],
            "starPos": coords, "bodyNum": body_id, "bodyName": body_name,
            "commanders": {cmdr: []}, "systemSiteId": _text(payload.get("site_id"), 80) or None,
            "commodities": catalogue.depot_needs(depot.get("ResourcesRequired")),
            "maxNeed": catalogue.depot_total(depot.get("ResourcesRequired")),
            "colonisationConstructionDepot": depot,
        }
        raven = self.raven

        def created(result):
            if isinstance(result, dict) and result.get("buildId"):
                ui["selected"] = result["buildId"]
                ui["notice"] = f"Project created: {result.get('buildName')}."
            self.refresh()
        return self.raven_call(lambda: raven.create_project(project), created, pending={}, label="Create project")

    def link_docked_carrier(self, ui):
        docked = self.docked
        if not docked or str(docked.get("station_type") or "").casefold() != "fleetcarrier":
            ui["error"] = "Dock at the fleet carrier to link it."
            return True
        cmdr, raven = self.cmdr(), self.raven
        carrier = {"marketId": docked["market_id"], "name": docked["station_name"],
                   "displayName": self.carrier_display_name(docked["station_name"]), "cargo": None}

        def link():
            raven.publish_carrier(carrier)
            raven.link_carrier(cmdr, carrier["marketId"])
            return True
        return self.raven_call(link, lambda _r: self.refresh(), pending={}, label="Link carrier")

    def carrier_display_name(self, callsign):
        """A carrier's name from what the journal heard (SrvSurvey's way):
        a ReceiveText from it, or its FSS signal."""
        for name in reversed(self.core.contact_names()):
            name = str(name or "")
            if name.endswith(callsign) and name != callsign:
                return name[: -len(callsign)].strip(" |")
        return ""


def _stats_summary(stats):
    """A project's deliveries: per commander and over time."""
    cmdrs = stats.get("cmdrs") or {}
    timeline = []
    for row in stats.get("stats") or ():
        if isinstance(row, dict):
            timeline.append({"time": row.get("time"), "cargo": int(row.get("countCargo") or 0),
                             "deliveries": int(row.get("countDeliveries") or 0)})
    return {"total_cargo": int(stats.get("totalCargo") or 0), "total_deliveries": int(stats.get("totalDeliveries") or 0),
            "start": stats.get("start"), "end": stats.get("end"),
            "cmdrs": sorted(({"name": name, "cargo": int(value or 0)} for name, value in cmdrs.items()),
                            key=lambda row: -row["cargo"]),
            "timeline": timeline[-60:]}


def _markets_summary(result, needs, options, build_id):
    rows = []
    for market in result.get("markets") or ():
        if not isinstance(market, dict):
            continue
        supplies = {catalogue.commodity_id(key): int(value or 0) for key, value in (market.get("supplies") or {}).items()}
        covers = [{"id": key, "name": catalogue.commodity_name(key), "stock": supplies[key], "need": need}
                  for key, need in needs.items() if supplies.get(key)]
        rows.append({"station": market.get("stationName") or "", "system": market.get("systemName") or "",
                     "body": market.get("bodyName") or "", "type": market.get("type") or "", "economy": market.get("economy") or "",
                     "distance": market.get("distance"), "arrival": market.get("distanceToArrival"),
                     "pad": market.get("padSize") or "", "surface": bool(market.get("surface")),
                     "updated": market.get("updatedAt"), "covers": sorted(covers, key=lambda row: row["name"].casefold()),
                     "covered": sum(1 for row in covers if row["stock"] >= row["need"])})
    rows.sort(key=lambda row: (-row["covered"], -len(row["covers"]), float(row["distance"] or 0)))
    return {"build_id": build_id, "options": options, "prepared_at": result.get("preparedAt"), "markets": rows[:40],
            "needs": [{"id": key, "name": catalogue.commodity_name(key), "need": value}
                      for key, value in sorted(needs.items(), key=lambda item: catalogue.commodity_name(item[0]).casefold())]}


def _global_stats(stats):
    def ranked(mapping, limit=10):
        return [{"name": name, "value": value} for name, value in sorted((mapping or {}).items(), key=lambda item: -float(item[1] or 0))][:limit]
    top_systems = []
    for score, row in sorted(((int(key), value) for key, value in (stats.get("topSystemScores") or {}).items()
                              if str(key).lstrip("-").isdigit()), reverse=True)[:10]:
        for system, architect in (row or {}).items():
            top_systems.append({"score": score, "system": system, "architect": architect})
    return {
        "at": stats.get("timeStamp"),
        "totals": {key: stats.get(key) for key in ("activeProjects", "completeProjects", "commanders", "commanders7d",
                                                   "fleetCarriers", "countDeliveries7d", "totalDelivered7d",
                                                   "countDeliveriesEver", "totalDeliveredEver", "totalArchitects",
                                                   "totalPlannedSystems")},
        "contributors": ranked(stats.get("topContributors7d")), "helpers": ranked(stats.get("topHelpers7d")),
        "architects": ranked(stats.get("topArchitects")), "systems": top_systems[:10],
    }


def _depot_resources(raw):
    """ColonisationConstructionDepot's ResourcesRequired, as the journal's record keeps them."""
    resources = []
    for row in raw.get("ResourcesRequired") or []:
        name = row.get("Name", "")
        display = row.get("Name_Localised") or name
        if display.startswith("$") and "_Name;" in display:
            display = display.split("_Name;")[0].lstrip("$").replace("_", " ").title()
        resources.append({"name": name, "display": display, "required": int(row.get("RequiredAmount") or 0),
                          "provided": int(row.get("ProvidedAmount") or 0), "payment": int(row.get("Payment") or 0)})
    return resources
