"""The BGS (5.5.2.4; a feature of its own since 5.8.7): the record behind the
BGS page, kept per commander in bgs.db, and the page itself.

Live journal events go through the same reader as the history import
(bgs.journal), so both count your work the same way and each event once. The
whole history is read in the background once the app is up (later starts only
read new journals). With "BGS online" on (Settings > Integrations), the galaxy
tick is asked for every half hour and systems can be looked up on EDSM.

The page: overview with alerts, factions, systems (and any system looked up on
EDSM), conflicts, your work per tick with a Discord report, and a guide to the
states.
"""

from __future__ import annotations

import logging
import threading
import time
from urllib.parse import quote
import webbrowser

from voidcompass.bgs import ticks as tick_clock
from voidcompass.bgs import views
from voidcompass.features.base import Feature

TICK_REFRESH_MS = 30 * 60 * 1000
VIEWS = ("overview", "factions", "systems", "conflicts", "activity", "states")


def _text(value, limit=200):
    return " ".join(str(value or "").split())[:limit]


def _integer(value, default=None):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def faction_brief(store, name, alerts):
    """One tracked faction in a line: its systems, how many it controls, its alerts."""
    rows = store.query("SELECT COUNT(*) systems, SUM(controlling) controlled, AVG(influence) average FROM presence WHERE faction = ?", (name,))
    row = rows[0] if rows else {}
    mine = [alert for alert in alerts if alert.get("faction") == name]
    return {"name": name, "systems": row.get("systems") or 0, "controlled": row.get("controlled") or 0,
            "average": row.get("average"), "danger": sum(1 for alert in mine if alert["level"] == "danger"),
            "warn": sum(1 for alert in mine if alert["level"] == "warn")}


def lookup_notice(outcome, refresh):
    """Say what the EDSM reply changed, so a refresh never looks dead."""
    if not outcome:
        return ""
    system, edsm_ts = outcome["system"], outcome["edsm_ts"]
    if outcome["status"] == "new":
        return f"Updated {system} from EDSM: its latest report is from {tick_clock.label(edsm_ts)}."
    if outcome["status"] == "older":
        mine = "your own visit" if outcome["record_source"] == "journal" else "what you already have"
        return (f"EDSM's latest report for {system} is from {tick_clock.label(edsm_ts)}, older than {mine} "
                f"({tick_clock.label(outcome['record_ts'])}), so that stays. Its history was still added to the chart.")
    if refresh:
        return f"EDSM has nothing newer for {system}: its latest report is still {tick_clock.label(edsm_ts)}."
    return ""


class BgsFeature(Feature):
    id = "bgs"
    title = "BGS"
    page = "bgs"
    events = frozenset({"*"})
    replay = True               # the record counts the startup catch-up too

    def __init__(self, core):
        super().__init__(core)
        self.store = None
        self.journal = None
        self.importing = {"running": False, "done": False, "files": 0}
        self.generation = 0
        self._ui = None

    # -- the record ---------------------------------------------------------------------
    def start(self):
        self._open(self.core.profile())

    def _open(self, profile):
        from voidcompass.bgs.journal import BgsJournal
        from voidcompass.bgs.store import BgsStore
        self.store = BgsStore(self.core.profile_file("bgs.db", profile))
        self.journal = BgsJournal(missions=self.store.missions())
        self.importing = {"running": False, "done": False, "files": 0}
        self.generation += 1

    def ready(self):
        self.import_history()
        self.refresh_tick()

    def profile_changed(self, profile):
        old = self.store
        self._open(profile)
        if old is not None:
            old.close()
        self.import_history()

    def stop(self):
        self.generation += 1
        if self.store is not None:
            self.store.close()

    def online(self):
        return bool(self.core.config.get("bgs_online_enabled", True))

    def settings_changed(self, keys):
        if "bgs_online_enabled" in keys and self.online():
            self.refresh_tick(reschedule=False)

    # -- the journal --------------------------------------------------------------------
    def observe(self, event, raw):
        if self.journal is None or self.store is None:
            return
        try:
            changed = self.store.apply(self.journal.observe(raw))
        except Exception as exc:
            logging.debug("BGS event skipped [%s]: %s", raw.get("event"), exc)
            return
        if changed and not self.core.catching_up and self.core.viewing("bgs"):
            self.core.publish(now=False)

    # -- history ------------------------------------------------------------------------
    def import_history(self):
        store, state = self.store, self.importing
        if store is None or state.get("running"):
            return False
        from voidcompass.bgs.importer import import_journals
        journal_path = self.core.journal_folder()
        commander = self.core.commander()
        generation = self.generation
        state["running"] = True

        def run():
            files = 0
            try:
                files = import_journals(store, journal_path, commander["name"], commander["fid"],
                                        should_stop=lambda: generation != self.generation)
            except Exception as exc:
                logging.warning("BGS history import skipped: %s", exc)
            if generation != self.generation:
                return

            def done():
                state.update(running=False, done=True, files=files)
                if files:
                    self.core.log(f"BGS record read {files:,} journals")
                self.core.publish(now=False)
            self.core.post(done)
        threading.Thread(target=run, name="bgs-history", daemon=True).start()
        return True

    # -- the tick -----------------------------------------------------------------------
    def refresh_tick(self, reschedule=True):
        if reschedule:
            self.core.later(TICK_REFRESH_MS, self.refresh_tick)
        if not self.online() or self.store is None:
            return False
        store, generation = self.store, self.generation

        def run():
            ts = tick_clock.fetch_latest_tick()
            if ts and generation == self.generation and store.add_tick(ts):
                self.core.post(self.core.publish, key="bgs-tick")
        threading.Thread(target=run, name="bgs-tick", daemon=True).start()
        return True

    # -- EDSM lookups -------------------------------------------------------------------
    def lookup(self, system_name, on_done, refresh=False):
        """Ask EDSM for a system's factions and their history. ``on_done`` gets
        ``(address, error, outcome)``; outcome says whether EDSM had anything
        newer than the record ("new", "same", or "older" than our own visit).

        A refresh adds a parameter EDSM ignores: its CDN keeps each reply a
        day per URL, so asking the same URL again would only repeat it."""
        if not self.online():
            on_done(None, "Turn on BGS online in Settings > Integrations to look systems up on EDSM.", None)
            return False
        from voidcompass.bgs import edsm as bgs_edsm
        store, generation = self.store, self.generation
        name = str(system_name or "").strip()
        params = {"systemName": name, "showHistory": 1}
        if refresh:
            params["recheck"] = int(time.time())

        def run():
            error, address, outcome = "", None, None
            try:
                reply = self.core.edsm_get(bgs_edsm.URL, params=params, timeout=15, retries=1)
                data = reply.json() if reply is not None else None
                snapshot, points = bgs_edsm.from_edsm(data)
                if snapshot is None:
                    error = f"EDSM has no faction data for {name}."
                    if isinstance(data, dict) and data.get("id64") and not data.get("factions"):
                        error = f"{data.get('name') or name} has no factions (unpopulated)."
                elif generation == self.generation:
                    added = store.add_snapshot(snapshot)
                    store.add_edsm_points(snapshot["system_address"], points)
                    address = snapshot["system_address"]
                    rows = store.query("SELECT ts, source FROM systems WHERE system_address = ?", (address,))
                    current = rows[0] if rows else {}
                    status = "same"
                    if current.get("ts") is not None and current["ts"] > snapshot["ts"]:
                        status = "older"
                    elif added:
                        status = "new"
                    outcome = {"status": status, "edsm_ts": snapshot["ts"], "system": snapshot["system"] or name,
                               "record_ts": current.get("ts"), "record_source": current.get("source") or ""}
            except Exception as exc:
                error = f"EDSM lookup failed: {exc}"
            if generation == self.generation:
                self.core.post(lambda: on_done(address, error, outcome))
        threading.Thread(target=run, name="bgs-lookup", daemon=True).start()
        return True

    # -- the page -----------------------------------------------------------------------
    def ui(self):
        """What the page has open, for this commander, until the app closes."""
        profile = self.core.profile()
        if not isinstance(self._ui, dict) or self._ui.get("profile") != profile:
            self._ui = {"profile": profile, "view": "overview", "faction": None, "system": None, "faction_query": "",
                        "system_query": "", "system_filter": "", "tick": None,
                        "lookup": {"pending": False, "name": "", "error": ""}, "notice": "", "error": "", "chart_days": 90}
        return self._ui

    def workspace(self):
        ui = self.ui()
        store = self.store
        data = {"view": ui["view"], "notice": ui["notice"], "error": ui["error"], "lookup": ui["lookup"],
                "online": self.online(), "ready": store is not None}
        if store is None:
            return data
        known_ticks = store.ticks()
        last_tick = known_ticks[-1] if known_ticks else None
        tick_start, estimated = tick_clock.tick_for(time.time(), known_ticks)
        tracked = store.tracked("faction")
        state = self.importing
        here = self.core.here()
        data.update({
            "import": {"running": bool(state.get("running")), "done": bool(state.get("done"))},
            "tick": {"last": last_tick, "last_label": tick_clock.label(last_tick) if last_tick else "",
                     "current": tick_start, "current_label": tick_clock.label(tick_start), "estimated": estimated},
            "tracked_factions": tracked, "tracked_systems": [str(item) for item in store.tracked("system")],
            "current_system": here["system"],
            "counts": store.query("SELECT (SELECT COUNT(*) FROM systems) systems, "
                                  "(SELECT COUNT(DISTINCT faction) FROM presence) factions, "
                                  "(SELECT COUNT(*) FROM activity) activity")[0],
        })
        alerts = views.alerts(store)
        data["alert_count"] = sum(1 for row in alerts if row["level"] in ("danger", "warn"))
        view = ui["view"]
        if view == "overview":
            address = here["system_address"]
            data["current"] = views.system_picture(store, address, tracked) if address is not None else None
            data["alerts"] = alerts[:40]
            data["tracked"] = [faction_brief(store, name, alerts) for name in tracked]
            data["this_tick"] = views.activity(store, tick_start, known_ticks)["detail"]
        elif view == "factions":
            rows, total = views.factions_list(store, ui["faction_query"])
            data["factions"] = {"rows": rows, "total": total, "query": ui["faction_query"]}
            if ui["faction"]:
                data["faction"] = views.faction_detail(store, ui["faction"], tick_start)
                if data["faction"]:
                    data["faction"]["alerts"] = [row for row in alerts if row.get("faction") == ui["faction"]]
        elif view == "systems":
            rows, total = views.systems_list(store, ui["system_query"], ui["system_filter"])
            data["systems"] = {"rows": rows, "total": total, "query": ui["system_query"], "filter": ui["system_filter"]}
            if ui["system"] is not None:
                picture = views.system_picture(store, ui["system"], tracked)
                if picture:
                    picture["history"] = views.history(store, ui["system"], days=ui["chart_days"])
                    picture["chart_days"] = ui["chart_days"]
                    picture["activity"] = views._kind_rows(store.query(
                        "SELECT kind, SUM(amount) amount, SUM(count) count FROM activity WHERE system_address = ? GROUP BY kind",
                        (ui["system"],)))
                    picture["visits"] = (store.query("SELECT visits FROM systems WHERE system_address = ?", (ui["system"],)) or [{}])[0].get("visits")
                data["system"] = picture
        elif view == "conflicts":
            data["conflicts"] = views.conflicts(store)
        elif view == "activity":
            data["activity"] = views.activity(store, ui["tick"], known_ticks)
        elif view == "states":
            data["states"] = views.state_catalogue()
        return data

    def command(self, operation, payload):
        ui = self.ui()
        ui["notice"], ui["error"] = "", ""
        store = self.store
        if store is None:
            return False
        if operation == "view":
            view = _text(payload.get("view"), 20)
            ui["view"] = view if view in VIEWS else "overview"
            return True
        if operation == "faction":
            ui["faction"] = _text(payload.get("name"), 160) or None
            ui["view"] = "factions"
            return True
        if operation == "system":
            ui["system"] = _integer(payload.get("address"))
            ui["view"] = "systems"
            return True
        if operation == "search_factions":
            ui["faction_query"] = _text(payload.get("query"), 80)
            return True
        if operation == "search_systems":
            ui["system_query"] = _text(payload.get("query"), 80)
            only = _text(payload.get("only"), 20)
            ui["system_filter"] = only if only in ("", "tracked", "conflicts") else ""
            return True
        if operation == "chart_days":
            days = _integer(payload.get("days"), 90)
            ui["chart_days"] = days if days in (1, 7, 30, 90, 365, 3650) else 90
            return True
        if operation == "track_faction":
            name = _text(payload.get("name"), 160)
            if name:
                store.set_tracked("faction", name, bool(payload.get("value")))
            return bool(name)
        if operation == "track_system":
            address = _integer(payload.get("address"))
            if address is not None:
                store.set_tracked("system", str(address), bool(payload.get("value")))
            return address is not None
        if operation == "tick":
            ui["tick"] = float(payload["start"]) if payload.get("start") not in (None, "") else None
            ui["view"] = "activity"
            return True
        if operation == "refresh_tick":
            return self.refresh_tick(reschedule=False)
        if operation == "copy_report":
            detail = views.activity(store, ui["tick"], store.ticks())["detail"]
            if not detail or not detail["systems"]:
                ui["error"] = "No BGS work in that tick to report."
                return True
            return self.core.copy(detail["report"])
        if operation == "lookup":
            return self._lookup_command(_text(payload.get("system"), 160), ui, store, refresh=bool(payload.get("refresh")))
        if operation == "open":
            kind, name = _text(payload.get("kind"), 20), _text(payload.get("name"), 160)
            urls = {
                "inara_faction": f"https://inara.cz/elite/minorfaction/?search={quote(name)}",
                "inara_system": f"https://inara.cz/elite/starsystem/?search={quote(name)}",
                "edsm_system": f"https://www.edsm.net/en/search/systems/index/name/{quote(name)}",
            }
            if kind in urls and name:
                webbrowser.open_new_tab(urls[kind])
            return True
        return False

    def _lookup_command(self, name, ui, store, refresh=False):
        if not name:
            ui["error"] = "Type a system name to look up."
            return True
        local = store.find_system(name)
        ui["view"] = "systems"
        if local:
            ui["system"] = local["system_address"]
        ui["lookup"] = {"pending": True, "name": name, "error": ""}

        def done(address, error, outcome=None):
            ui["lookup"] = {"pending": False, "name": name, "error": error or ""}
            if address is not None:
                ui["system"] = address
            elif not local and error:
                ui["error"] = error
            ui["notice"] = lookup_notice(outcome, refresh)
            self.core.publish()
        if not self.lookup(name, done, refresh=refresh):
            ui["lookup"] = {"pending": False, "name": name, "error": ""}
            if not local:
                ui["error"] = "Not in your journal record. Turn on BGS online in Settings > Integrations to look it up on EDSM."
        return True
