"""The Mining page (5.5.12), rebuilt for asteroid and Rhino mining alike:
where you are and what you're mining with, the live run, finding rings and
Rhino ground, selling the haul, and your whole mining record.

The live run itself is the specialist engine's (mining/specialist_engine.py);
this adds what the page shows around it."""
from __future__ import annotations

from datetime import datetime, timezone
import logging
import os
import threading
import time
import webbrowser

from voidcompass.mining.mining_data import GROUND_SPANSH, MINING_MATERIALS, search_spansh_grounds
from voidcompass.mining.mining_record import MiningRecord, material_name
from voidcompass.mining.planet_materials import mining_material_catalogue
from voidcompass.mining.rhino_intelligence import GROUND_LABELS, describe_tons, ground_intelligence, mining_sheet

# The record is read again at most this often while the page is open.
RECORD_FRESH_S = 120


def _key(name):
    return "".join(char for char in str(name or "").casefold() if char.isalnum())


def _int(value, default=0, low=None, high=None):
    try:
        number = int(float(value))
    except (TypeError, ValueError):
        number = default
    if low is not None:
        number = max(low, number)
    if high is not None:
        number = min(high, number)
    return number


def _float(value, default=None):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _mined_keys():
    keys = {_key(name) for name in mining_material_catalogue()}
    # Trading symbols that aren't their names.
    return keys | {"opal", "lowtemperaturediamond"}


def material_grounds():
    """For each material, the Rhino grounds it turns up on, likeliest first."""
    out = {}
    for ground, rows in (mining_sheet().get("grounds") or {}).items():
        for row in rows or ():
            if not isinstance(row, dict) or not row.get("material"):
                continue
            out.setdefault(row["material"], []).append({
                "ground": ground, "label": GROUND_LABELS.get(ground, ground),
                "pct": _float(row.get("pct"), 0.0), "median": _int(row.get("median")), "best": _int(row.get("best")),
                "searchable": ground in GROUND_SPANSH})
    for rows in out.values():
        rows.sort(key=lambda row: (-row["pct"], -row["median"]))
    return out


def typical_prices():
    """The best median sale price the mining sheet saw for each material."""
    out = {}
    for rows in (mining_sheet().get("grounds") or {}).values():
        for row in rows or ():
            if isinstance(row, dict) and row.get("material"):
                out[row["material"]] = max(out.get(row["material"], 0), _int(row.get("median")))
    return out


def mining_prices(trades):
    """What you've been paid for what you mined: sales with nothing paid for
    them, kept to mining commodities. ``trades`` oldest first."""
    wanted = _mined_keys()
    prices, months = {}, {}
    total = 0
    for trade in trades or ():
        symbol = str(trade.get("commodity") or "")
        if _key(symbol) not in wanted:
            continue
        name = material_name(trade.get("name") or symbol)
        count, credits = _int(trade.get("count")), _int(trade.get("total"))
        row = prices.setdefault(name, {"sold_t": 0, "credits": 0, "best": 0, "last": 0, "last_at": 0})
        row["sold_t"] += count
        row["credits"] += credits
        row["best"] = max(row["best"], _int(trade.get("price")))
        row["last"], row["last_at"] = _int(trade.get("price")), _float(trade.get("ts"), 0.0)
        total += credits
        month = datetime.fromtimestamp(_float(trade.get("ts"), 0.0), timezone.utc).strftime("%Y-%m")
        months[month] = months.get(month, 0) + credits
    for row in prices.values():
        row["avg"] = round(row["credits"] / row["sold_t"]) if row["sold_t"] else 0
    return {"prices": prices, "total": total,
            "months": [{"month": month, "credits": credits} for month, credits in sorted(months.items())]}
from voidcompass.dashboard.html_workspace_support import integer as _integer, number as _number, text as _text
from voidcompass.mining.mining_data import (
    MINING_MATERIALS, MiningDataStore, normalize_material_name, search_spansh_buyers, search_spansh_rings,
)


class MiningPart:
    """The Mining page: the record, ground and sale searches (html_mining, 5.5.12) and the live run (the deck's
    page until 5.8.7)."""

    # -- where, and what with -----------------------------------------------------
    def _mining_where(self):
        system = self.core.here()["system"]
        body = self.core.here()["body_name"]
        field = str(self.core.here()["asteroid_field"] or "")
        in_rhino = callable(getattr(self, "_rig_in_rhino", None)) and self._rig_in_rhino()
        if in_rhino:
            mode = "rhino"
        elif self.core.surface()["in_srv"]:
            mode = "srv"
        elif self.core.surface()["on_foot"]:
            mode = "foot"
        elif self.core.here()["docked"]:
            mode = "docked"
        elif field:
            mode = "field"
        elif self.core.surface()["on_planet"]:
            mode = "planet"
        else:
            mode = "flight"
        return {"system": system, "body": body, "mode": mode, "field": field,
                "field_name": str(self.core.here()["local_space"] or "") if field else "",
                "station": str(self.core.here()["station_name"] or "") if mode == "docked" else ""}

    def _mining_haul(self, prices):
        """What's in the holds now, with what it might fetch."""
        vessel = str(self.core.ship()["vessel"] or "Ship").casefold()
        inventory = list(self.core.ship()["cargo"] or [])
        ship = inventory if vessel != "srv" else list(((self.core.ship()["by_hold"] or {}).get("Ship")) or [])
        rhino = inventory if vessel == "srv" else []
        typical = typical_prices()
        rows, limpets = {}, 0
        for hold, items in (("ship", ship), ("rhino", rhino)):
            for item in items:
                if not isinstance(item, dict):
                    continue
                symbol = str(item.get("Name") or item.get("name") or "")
                count = _int(item.get("Count", item.get("count")))
                if _key(symbol) == "drones":
                    limpets += count if hold == "ship" else 0
                    continue
                if count <= 0:
                    continue
                name = material_name(symbol, item.get("Name_Localised"))
                row = rows.setdefault(name, {"name": name, "ship": 0, "rhino": 0, "mined": _key(symbol) in _mined_keys()})
                row[hold] += count
        out = []
        for row in rows.values():
            mine = (prices.get(row["name"]) or {}).get("avg") or 0
            each, source = (mine, "yours") if mine else ((typical.get(row["name"]) or 0), "typical")
            out.append({**row, "each": each, "source": source if each else "", "value": each * (row["ship"] + row["rhino"])})
        out.sort(key=lambda row: (not row["mined"], -row["value"], -(row["ship"] + row["rhino"])))
        return out, limpets

    def _mining_ground_here(self, where):
        body = where.get("body")
        if not body:
            return None
        for item in self.core.bodies():
            if item.get("is_star") or item.get("star_type"):
                continue
            name = str(item.get("full_name") or item.get("name") or "")
            if body not in (name, str(item.get("name") or "")):
                continue
            details = {"class": item.get("planet_class") or item.get("class"), "volcanism": item.get("volcanism"),
                       "landable": item.get("landable")}
            intel = ground_intelligence(details)
            if not intel.get("ground"):
                return None
            return {"body": name, "gravity": _float(item.get("gravity_g")), "class": details["class"] or "",
                    "volcanism": details["volcanism"] or "", **intel}
        return None

    def _mining_system_grounds(self):
        """This system's landable bodies, best Rhino ground first (5.5.17)."""
        from voidcompass.mining.rhino_intelligence import rhino_forecast
        signals = {str((value or {}).get("body_name") or "").casefold(): value
                   for value in (self.core.signals() or {}).values() if isinstance(value, dict)}
        out = []
        for item in self.core.bodies():
            if item.get("is_star") or item.get("star_type") or not item.get("landable"):
                continue
            details = {"class": item.get("planet_class") or item.get("class"), "volcanism": item.get("volcanism"),
                       "landable": True}
            forecast = rhino_forecast(details)
            if not forecast:
                continue
            name = str(item.get("full_name") or item.get("name") or "")
            intel = ground_intelligence(details)
            out.append({"body": name, "short": str(item.get("name") or name), "ground": intel["ground_label"],
                        "mining_count": int((signals.get(name.casefold()) or {}).get("mining") or 0),
                        "gravity": _float(item.get("gravity_g")), "materials": forecast,
                        "expected": forecast[0]["expected"]})
        # Bodies with mining sites found come first, then the richest ground.
        out.sort(key=lambda row: (not row["mining_count"], -row["expected"]))
        return out[:8]

    # -- your record ----------------------------------------------------------------
    def _mining_record_view(self, refresh=False):
        state = self.page_state("_html_mining_record", {"status": "idle", "summary": None, "at": 0.0})
        due = state["status"] == "idle" or (state["status"] == "ready" and time.time() - state["at"] > RECORD_FRESH_S)
        if (refresh and state["status"] != "reading") or due:
            self._mining_record_read(state)
        return {"status": state["status"], "summary": state["summary"], "at": state["at"]}

    def _mining_reader(self):
        """(the reader, what to ask it for): every journal's mining, for the commander flying."""
        config = self.core.config
        journal_path = str(self.core.journal_folder() or "")
        commander = str(config.get("active_commander_name") or self.core.commander()["name"] or "") or None
        fid = str(config.get("active_commander_fid") or "") or None
        record = getattr(self, "_mining_record", None)
        if record is None:
            record = self._mining_record = MiningRecord()
        return record, (journal_path, commander, fid)

    def _count_again(self):
        """Rigs, sites and runs kept before 6.0.1 counted Elite's refining events as tonnes: put right once, in the background."""
        record, asked = self._mining_reader()
        rigs, survey, engine = self.rig_store(), self.survey_store(), self.core.specialists()
        if not any(asked[1:]) or not os.path.isdir(asked[0]) \
                or (rigs.by_hold and survey.by_hold and not (engine is not None and engine.to_count_again())):
            return False

        def work():
            from voidcompass.mining.recount import Counted
            try:
                counted = Counted(*record.every(*asked))
            except Exception as exc:
                logging.warning("Older mining tonnes not counted again: %s", exc)
                return

            def finish():
                rigs.count_again(counted)
                survey.count_again(counted)
                if engine is not None:
                    engine.count_again(counted)
                self.core.publish()
            self.core.post(finish, key="mining-count-again")

        threading.Thread(target=work, name="MiningCountAgain", daemon=True).start()
        return True

    def _mining_record_read(self, state):
        record, asked = self._mining_reader()
        state["status"] = "reading" if state["summary"] is None else "refreshing"

        def work():
            try:
                summary = record.summary(*asked)
            except Exception as exc:
                logging.warning("Mining record not read: %s", exc)
                summary = None

            def finish():
                state.update(status="ready", at=time.time(), summary=summary if summary is not None else state["summary"])
                self.core.publish()
            self.core.post(finish, key="html-mining-record")

        threading.Thread(target=work, name="MiningRecord", daemon=True).start()

    def _mining_income(self):
        store = getattr(self.core.feature("trading"), "store", None)
        if store is None:
            return mining_prices(())
        # The HUD wants this every second while you mine: read again only when there's been a trade.
        now, held = (store, getattr(store, "revision", None)), getattr(self, "_income_held", None)
        if held and now[1] is not None and held[0] == now:
            return held[1]
        try:
            trades = store.query(
                "SELECT t.ts, t.commodity, t.count, t.price, t.total, n.name FROM trades t "
                "LEFT JOIN names n ON n.symbol = t.commodity "
                "WHERE t.kind = 'sell' AND COALESCE(t.avg_paid, 0) = 0 AND COALESCE(t.stolen, 0) = 0 ORDER BY t.ts")
        except Exception as exc:
            logging.debug("Mining income skipped: %s", exc)
            return mining_prices(())
        self._income_held = (now, mining_prices(trades))
        return self._income_held[1]

    # -- the page -------------------------------------------------------------------
    def _mining_extras(self):
        where = self._mining_where()
        income = self._mining_income()
        haul, limpets = self._mining_haul(income["prices"])
        holds = self._rig_holds() if callable(getattr(self, "_rig_holds", None)) else []
        finder = self.page_state("_html_mining_ground", {"status": "ready", "detail": "", "results": []})
        sell = self.page_state("_html_mining_sell", {"status": "ready", "detail": "", "commodity": "", "results": []})
        options = self.core.feature("trading").cargo_options() if self.core.feature("trading") is not None else {"radius": 50}
        return {
            "where": where, "holds": holds, "limpets": limpets, "haul": haul,
            "income": {"total": income["total"], "months": income["months"],
                       "prices": [{"name": name, **row} for name, row in
                                  sorted(income["prices"].items(), key=lambda item: -item[1]["credits"])]},
            "record": self._mining_record_view(),
            "material_grounds": material_grounds(),
            "grounds": [{"key": key, "label": GROUND_LABELS.get(key, key)} for key in GROUND_SPANSH],
            "ring_materials": sorted(MINING_MATERIALS), "surface_materials": mining_material_catalogue(),
            "finder": {key: finder.get(key) for key in ("status", "detail", "results", "ground", "reference")},
            "sell": {key: sell.get(key) for key in ("status", "detail", "commodity", "results", "nearest", "radius")},
            "sell_radius": options.get("radius", 50),
            "srv_fuel": self._mining_srv_fuel(), "ship_there": bool(callable(getattr(self, "_rhino_ship_now", None)) and self._rhino_ship_now()["there"]),
        }

    def _mining_srv_fuel(self):
        surface = self.core.surface()
        if not surface["vehicle_fuel"]:
            return None
        return {"tonnes": surface["fuel_reservoir"], "percent": surface["fuel_percent"]}

    def api_mining_record(self):
        record = self._mining_record_view()
        income = self._mining_income()
        return {"status": record["status"], "read_at": record["at"] or None, "record": record["summary"],
                "income": {"total": income["total"], "months": income["months"],
                           "prices": [{"name": name, **row} for name, row in sorted(income["prices"].items())]}}

    # -- what the page asks for --------------------------------------------------------
    def _html_mining_operation(self, operation, payload):
        """The page's own operations; None for the ones the run handles."""
        if operation == "record_refresh":
            self._mining_record_view(refresh=True)
            self.core.publish()
            return True
        if operation in ("ring_clear", "ground_clear", "sell_clear"):
            return self._mining_clear(operation)
        if operation == "ground_search":
            return self._mining_ground_search(payload)
        if operation in ("ground_copy", "ground_open"):
            rows = (self.page_state("_html_mining_ground", {}).get("results") or [])
            index = _int(payload.get("result_index"), -1)
            if not 0 <= index < len(rows):
                return False
            if operation == "ground_copy":
                return self.core.copy(rows[index].get("system"))
            body_id = rows[index].get("body_id64")
            webbrowser.open_new_tab(f"https://spansh.co.uk/body/{body_id}" if body_id else "https://spansh.co.uk/bodies")
            return True
        if operation == "sell_search":
            return self._mining_sell_search(payload)
        if operation == "sell_copy":
            rows = self.page_state("_html_mining_sell", {}).get("results") or []
            index = _int(payload.get("result_index"), -1)
            return self.core.copy(rows[index].get("system")) if 0 <= index < len(rows) else False
        return None

    def _mining_clear(self, operation):
        """Done with a search: its results go, and one still running is
        dropped when it answers (a new generation)."""
        generation = time.time_ns()
        if operation == "ring_clear":
            self.page_state("_html_mining_tool_state", {}).update(
                ring_generation=generation, ring_status="ready", ring_detail="", ring_results=[])
        elif operation == "ground_clear":
            self.page_state("_html_mining_ground", {}).update(
                generation=generation, status="ready", detail="", results=[], ground="", reference="")
        else:
            self.page_state("_html_mining_sell", {}).update(
                generation=generation, status="ready", detail="", commodity="", results=[], nearest=[])
        self.core.publish()
        return True

    def _mining_ground_search(self, payload):
        reference = str(payload.get("reference") or self.core.here()["system"]).strip()[:140]
        ground = str(payload.get("ground") or "")
        if not reference or ground not in GROUND_SPANSH:
            return False
        max_distance = _int(payload.get("range"), 200, 1, 5000)
        gravity = _float(payload.get("gravity"))
        max_ls = _int(payload.get("max_ls"), 0, 0, 10_000_000) or None
        profile = self.core.profile()
        generation = time.time_ns()
        tool = self.page_state("_html_mining_ground", {})
        label = GROUND_LABELS.get(ground, ground)
        tool.update(generation=generation, status="working", results=[], ground=ground, reference=reference,
                    detail=f"Looking for {label} planets within {max_distance:,} ly of {reference}…")
        self.core.publish()

        def work():
            try:
                rows = search_spansh_grounds(reference, ground, max_distance, gravity if gravity and gravity > 0 else None, max_ls)
                result, error = [{
                    "system": str(row.get("system_name") or "")[:140], "body": str(row.get("body_name") or "")[:180],
                    "volcanism": str(row.get("volcanism") or "")[:80], "gravity": _float(row.get("gravity")),
                    "distance": _float(row.get("distance_ly")), "arrival": _float(row.get("ls_distance")),
                    "body_id64": row.get("body_id64"),
                } for row in rows], None
            except Exception as exc:
                result, error = [], exc

            def finish():
                active = self.page_state("_html_mining_ground", {})
                if active.get("profile") != profile or active.get("generation") != generation:
                    return
                if error:
                    active.update(status="failed", results=[], detail=f"Spansh didn't answer: {error}")
                else:
                    active.update(status="ready", results=result,
                                  detail=f"{len(result):,} {label} planets you can land on, nearest first.")
                self.core.publish()
            self.core.post(finish, key="html-mining-ground")

        threading.Thread(target=work, name="HtmlMiningGround", daemon=True).start()
        return True

    def _mining_sell_search(self, payload):
        """Best payers for one mined commodity within your Sell cargo radius,
        and the nearest that will take it."""
        from voidcompass.services import spansh
        from voidcompass.trading import market as trade_market
        commodity = str(payload.get("commodity") or "").strip()[:80]
        system = self.core.here()["system"]
        amount = _int(payload.get("amount"), 1, 1, 100_000)
        if not commodity or not system:
            return False
        options = self.core.feature("trading").cargo_options() if self.core.feature("trading") is not None else {"radius": 50}
        profile = self.core.profile()
        generation = time.time_ns()
        tool = self.page_state("_html_mining_sell", {})
        tool.update(generation=generation, status="working", commodity=commodity, results=[], nearest=[],
                    radius=options.get("radius", 50),
                    detail=f"Finding who pays most for {amount:,} t of {commodity} within {options.get('radius', 50):,} ly…")
        self.core.publish()

        def work():
            try:
                names = getattr(self.core.feature("trading"), "spansh_names", None)
                if callable(names):
                    names()
                lookup = getattr(getattr(self.core.feature("trading"), "names", None), "spansh_name", None)
                name = lookup(commodity) if callable(lookup) else commodity
                choice = {"large_pad": bool(options.get("large")), "carriers": bool(options.get("carriers")),
                          "planetary": bool(options.get("planetary", True)), "radius": options.get("radius", 50)}
                best = trade_market.parse_commodity(
                    spansh.commodity_stations("sell", system, name, amount, size=10, sort="price", **choice), name, "sell")
                close = trade_market.parse_commodity(
                    spansh.commodity_stations("sell", system, name, amount, size=10, **choice), name, "sell")
                best.sort(key=lambda row: -row["price"])
                result, nearest, error = best[:10], sorted(close, key=lambda row: row.get("distance") or 0.0)[:5], None
            except Exception as exc:
                result, nearest, error = [], [], exc

            def finish():
                active = self.page_state("_html_mining_sell", {})
                if active.get("profile") != profile or active.get("generation") != generation:
                    return
                if error:
                    active.update(status="failed", results=[], nearest=[], detail=f"Spansh didn't answer: {error}")
                else:
                    active.update(status="ready", results=result, nearest=nearest,
                                  detail=f"{len(result)} buyers for {commodity} within {choice['radius']:,} ly." if result
                                  else f"Nobody within {choice['radius']:,} ly wants {amount:,} t of {commodity}.")
                self.core.publish()
            self.core.post(finish, key="html-mining-sell")

        threading.Thread(target=work, name="HtmlMiningSell", daemon=True).start()
        return True

    # -- the page, as the deck drew it -----------------------------------------------------
    def _html_mining_store(self):
        path = os.path.abspath(self.core.config.get("mining_db_file") or "mining_data.db")
        store = getattr(self, "_html_mining_data_store", None)
        if store is None or os.path.abspath(store.db_path) != path:
            store = MiningDataStore(path)
            self._html_mining_data_store = store
        return store

    def _record_mining_ring_signal(self, raw):
        """Persist a journal-confirmed ring hotspot in the active profile."""
        raw = raw if isinstance(raw, dict) else {}
        body = _text(raw.get("BodyName"), 180)
        if "ring" not in body.casefold():
            return False
        signals = [row for row in raw.get("Signals") or [] if isinstance(row, dict)]
        if not signals:
            return False
        coords = self.core.here()["coords"] or ()
        if not isinstance(coords, (list, tuple)):
            coords = ()
        changed = False
        store = self._html_mining_store()
        for signal in signals:
            material = normalize_material_name(
                signal.get("Type_Localised") or signal.get("Type")
            )
            if not material or material.casefold() in {"biological", "geological", "human"}:
                continue
            store.upsert_hotspot({
                "system_name": (self.core.here()["system"] or None),
                "body_name": body, "material_name": material,
                "hotspot_count": _integer(signal.get("Count")),
                "x_coord": coords[0] if len(coords) >= 3 else None,
                "y_coord": coords[1] if len(coords) >= 3 else None,
                "z_coord": coords[2] if len(coords) >= 3 else None,
                "data_source": "Commander DSS",
                "scan_date": raw.get("timestamp"),
            })
            changed = True
        return changed

    @staticmethod
    def _html_mining_missions(companion):
        missions = (companion or {}).get("missions") or {}
        rows = missions.values() if isinstance(missions, dict) else missions
        mining_names = {name.casefold() for name in MINING_MATERIALS}
        result = []
        for mission in rows or []:
            if not isinstance(mission, dict):
                continue
            internal = str(mission.get("internal_name") or mission.get("name") or "")
            commodity = _text(
                mission.get("commodity") or mission.get("commodity_symbol"), 100,
            )
            if "mining" not in internal.casefold() and commodity.casefold() not in mining_names:
                continue
            required = _integer(mission.get("to_deliver") or mission.get("count"))
            delivered = _integer(mission.get("delivered"))
            result.append({
                "commodity": commodity or "Mining commodity",
                "required": required, "delivered": delivered,
                "remaining": max(0, required - delivered),
                "destination": _text(
                    mission.get("destination_station") or mission.get("destination_system"), 160,
                ),
                "expiry": mission.get("expiry"),
            })
        return result[:20]

    def _html_mining_workspace(self):
        try:
            snapshot = self.core.mining_snapshot()
        except Exception:
            snapshot = {}
        session = snapshot.get("session") or {}
        plan = snapshot.get("plan") or {}
        readiness = snapshot.get("readiness") or {}
        current = session.get("current_prospect") or {}
        tool = self.page_state(
            "_html_mining_tool_state",
            {
                "ring_status": "ready", "ring_detail": "Search commander and Spansh ring intelligence.",
                "ring_results": [], "buyer_status": "ready",
                "buyer_detail": "Find a market for the planned mining haul.",
                "buyer_results": [],
            },
        )
        try:
            bookmarks = self._html_mining_store().list_bookmarks()
        except Exception:
            bookmarks = []
        companion = self.core.records()
        return {
            "active": bool(snapshot.get("active")),
            "system": _text((self.core.here()["system"] or None), 140),
            "materials": sorted(MINING_MATERIALS),
            "plan": {
                "target": _text(plan.get("target_material"), 100),
                "minimum": _number(plan.get("minimum_percent"), 20),
                "cargo_goal": _integer(plan.get("cargo_goal_t")),
                "method": _text(plan.get("method") or "auto", 30),
            },
            "readiness": {
                "ready": bool(readiness.get("ready")),
                "method": _text(readiness.get("method") or "auto", 30),
                "ship": _text(readiness.get("ship"), 100),
                "symbol": _text(self.core.ship().get("ship"), 60).casefold(),
                "cargo_capacity": _integer(readiness.get("cargo_capacity")),
                "limpets": _integer(readiness.get("limpets")),
                "missing": [_text(row, 100) for row in readiness.get("missing") or []],
                "equipment": dict(readiness.get("equipment") or {}),
                "dss_recommended": bool(readiness.get("dss_recommended")),
                "surface_vehicle": bool(readiness.get("surface_vehicle")),
            },
            "session": {
                "mode": _text(session.get("mode") or "asteroid", 30),
                "vehicle": _text(session.get("vehicle"), 100),
                "vehicle_id": session.get("vehicle_id"),
                "cargo_capacity": _integer(session.get("cargo_capacity")),
                "started": session.get("started_ts"),
                "duration": _integer(session.get("duration_s")),
                "prospected": _integer(session.get("asteroids_prospected")),
                "cracked": _integer(session.get("asteroids_cracked")),
                "refined_t": _integer(session.get("refined_t")),
                "processing_events": _integer(session.get("processing_events")),
                "cargo_current_t": _integer(session.get("cargo_current_t")),
                "cargo_removed_t": _integer(session.get("cargo_removed_t")),
                "tons_per_hour": _number(session.get("tons_per_hour")),
                "tons_per_asteroid": _number(session.get("tons_per_asteroid")),
                "asteroids_per_hour": _number(session.get("asteroids_per_hour")),
                "revenue": _number(session.get("attributed_revenue_cr")),
                "net": _number(session.get("net_after_limpet_cash_cr")),
                "revenue_per_hour": _number(session.get("revenue_per_hour_cr")),
                "hit_rate": _number(session.get("target_hit_rate")),
                "qualified_rate": _number(session.get("qualified_rate")),
                "target_average": _number(session.get("target_average_pct")),
                "target_best": _number(session.get("target_best_pct"), 0),
                "cargo_goal": _integer(session.get("cargo_goal_t")),
                "cargo_goal_remaining": _integer(session.get("cargo_goal_remaining_t")),
                "cargo_goal_percent": _number(session.get("cargo_goal_percent")),
                "goal_minutes": _integer(session.get("estimated_goal_minutes")),
                "limpets": session.get("limpets") or {},
                "current": {
                    "decision": _text(current.get("decision") or "AWAITING", 30),
                    "target": _text(current.get("target"), 100),
                    "target_percent": _number(current.get("target_pct"), 0),
                    "content": _text(current.get("content"), 100),
                    "remaining": _number(current.get("remaining")),
                    "motherlode": _text(current.get("motherlode"), 100),
                    "refined_since_prospect": _integer(current.get("refined_since_prospect")),
                    "materials": [
                        {"name": _text(row.get("name"), 100), "percent": _number(row.get("percent"), 0)}
                        for row in current.get("materials") or [] if isinstance(row, dict)
                    ],
                },
                "prospects": [
                    {
                        "decision": _text(row.get("decision"), 30),
                        "target": _text(row.get("target"), 100),
                        "target_percent": _number(row.get("target_pct"), 0),
                        "motherlode": _text(row.get("motherlode"), 100),
                        "refined": _integer(row.get("refined_since_prospect")),
                        "timestamp": row.get("timestamp"),
                    }
                    for row in reversed((session.get("prospect_log") or [])[-20:])
                    if isinstance(row, dict)
                ],
                "materials": [
                    {
                        "name": _text(row.get("name") or row.get("symbol"), 100),
                        "sightings": _integer(row.get("sightings")),
                        "best": _number(row.get("best_pct"), 0),
                        "average": _number(row.get("average_pct"), 0),
                    }
                    for row in (session.get("prospected_materials") or [])[:80]
                ],
                "yield": [
                    {
                        "name": _text(row.get("name") or row.get("symbol"), 100),
                        "count": _integer(row.get("count")),
                        "cargo_delta": _integer(row.get("cargo_delta")),
                        "sold": _integer(row.get("sold_t")),
                    }
                    for row in (session.get("cargo_yield") or [])[:80]
                ],
            },
            "rock": self._mining_rock(session),
            "history": [
                {
                    "started": row.get("started_ts"),
                    "ended": row.get("ended_ts"),
                    "system": _text(row.get("system"), 140),
                    "refined": _integer(row.get("refined_t")),
                    "prospected": _integer(row.get("asteroids_prospected")),
                    "revenue": _number(row.get("attributed_revenue_cr")),
                    "duration": _integer(row.get("duration_s")),
                    "tons_per_hour": _number(row.get("tons_per_hour")),
                    "hit_rate": _number(row.get("target_hit_rate")),
                    "qualified_rate": _number(row.get("qualified_rate")),
                    "target_best": _number(row.get("target_best_pct"), 0),
                    "target": _text((row.get("plan") or {}).get("target_material"), 100),
                }
                for row in (snapshot.get("history") or [])[:80] if isinstance(row, dict)
            ],
            "ring_scans": [
                {
                    "system": _text(row.get("system"), 140),
                    "body": _text(row.get("body"), 180),
                    "timestamp": row.get("timestamp"),
                    "signals": [
                        {"name": _text(signal.get("name"), 100), "count": _integer(signal.get("count"))}
                        for signal in row.get("signals") or [] if isinstance(signal, dict)
                    ],
                }
                for row in (snapshot.get("ring_scans") or [])[:30] if isinstance(row, dict)
            ],
            "surface_scans": [
                {
                    "system": _text(row.get("system"), 140),
                    "body": _text(row.get("body"), 180),
                    "body_id": row.get("body_id"),
                    "timestamp": row.get("timestamp"),
                    "mining_locations": _integer(row.get("mining_locations")),
                    "signals": [
                        {"name": _text(signal.get("name"), 100), "count": _integer(signal.get("count"))}
                        for signal in row.get("signals") or [] if isinstance(signal, dict)
                    ],
                }
                for row in (snapshot.get("surface_scans") or [])[:30] if isinstance(row, dict)
            ],
            "bookmarks": [
                {
                    "id": _integer(row.get("id")), "system": _text(row.get("system_name"), 140),
                    "body": _text(row.get("body_name"), 180),
                    "material": _text(row.get("material_name"), 100),
                    "notes": _text(row.get("notes"), 500), "created": row.get("created_at"),
                }
                for row in bookmarks[:100] if isinstance(row, dict)
            ],
            "missions": self._html_mining_missions(companion),
            # 5.5.12: everything the rebuilt page shows around the run.
            **self._mining_extras(),
            "tools": {
                "ring_status": _text(tool.get("ring_status") or "ready", 30),
                "ring_detail": _text(tool.get("ring_detail"), 500),
                "ring_results": list(tool.get("ring_results") or [])[:250],
                "buyer_status": _text(tool.get("buyer_status") or "ready", 30),
                "buyer_detail": _text(tool.get("buyer_detail"), 500),
                "buyer_results": list(tool.get("buyer_results") or [])[:250],
            },
        }

    def _mining_rock(self, session):
        """The rock you've just prospected, by the Navigation HUD's own facts, so the page and the HUD always say the same.
        After a restart it's the run's record of it."""
        ask = self.core.service("rock_facts")
        if ask is None:
            return None
        facts, kept = ask(), session.get("current_prospect") or {}
        if not facts["rock"] and (kept.get("materials") or kept.get("motherlode")):
            facts = ask({"raw": {"Materials": [{"Name": row.get("name"), "Proportion": row.get("percent")} for row in kept.get("materials") or ()],
                                 "Content_Localised": kept.get("content"), "Remaining": kept.get("remaining"), "MotherlodeMaterial": kept.get("motherlode")},
                         "refined": {"since": kept.get("refined_since_prospect")}})
        return {key: facts[key] for key in ("wanted", "lead", "least", "rock", "rocks", "seed", "hotspots")}

    def _mining_command(self, operation, payload):
        """The Mining page's buttons: the record's own, then the live run's (the specialist engine)."""
        changed = False
        handled = self._html_mining_operation(operation, payload)
        if handled is not None:
            return handled
        engine = self.core.specialists()
        if engine is None:
            return False
        if operation == "save_plan":
            engine.configure_mining(
                _text(payload.get("target"), 100),
                _number(payload.get("minimum"), 20),
                _integer(payload.get("cargo_goal")),
                _text(payload.get("method") or "auto", 30),
            )
            changed = True
        elif operation == "start_run":
            changed = engine.start_mining({
                "system": (self.core.here()["system"] or None),
                "body": (self.core.here()["body_name"] or None),
            })
        elif operation == "end_run":
            changed = engine.end_mining("manual")
        elif operation == "ring_search":
            reference = _text(payload.get("reference") or self.core.here()["system"], 140)
            material = _text(payload.get("material"), 100)
            ring_type = _text(payload.get("ring_type"), 50)
            max_distance = max(1, min(5000, _integer(payload.get("range"), 300)))
            if not reference:
                return False
            profile = self.core.profile()
            generation = time.time_ns()
            tool = self.page_state("_html_mining_tool_state", {})
            tool.update({
                "ring_generation": generation, "ring_status": "working",
                "ring_detail": f"Searching ring intelligence near {reference}…",
                "ring_results": [],
            })
            self.core.publish()

            def worker():
                try:
                    store = self._html_mining_store()
                    current = self.core.here()["system"]
                    coords = self.core.here()["coords"] if reference.casefold() == current.casefold() else None
                    local_rows = store.search_hotspots(
                        material=material or None, ring_type=ring_type or None,
                        reference_coords=coords,
                        max_distance=max_distance if coords else None,
                        limit=250,
                    )
                    if not coords:
                        local_rows = [
                            row for row in local_rows
                            if str(row.get("system_name") or "").casefold() == reference.casefold()
                        ]
                    remote_rows = search_spansh_rings(
                        reference, material=material or None,
                        ring_type=ring_type or None, max_results=200,
                        max_distance=max_distance,
                    )
                    combined = []
                    seen = set()
                    for source, rows in (("COMMANDER DSS", local_rows), ("SPANSH", remote_rows)):
                        for row in rows:
                            if not isinstance(row, dict):
                                continue
                            clean = {
                                "system": _text(row.get("system_name"), 140),
                                "body": _text(row.get("body_name"), 180),
                                "material": _text(row.get("material_name") or material, 100),
                                "hotspots": _integer(row.get("hotspot_count")),
                                "ring_type": _text(row.get("ring_type"), 60),
                                "distance": _number(row.get("distance_ly")),
                                "arrival": _number(row.get("ls_distance")),
                                "reserve": _text(row.get("reserve_level"), 60),
                                "updated": row.get("updated_at") or row.get("scan_date"),
                                "source": source,
                                "body_id64": row.get("body_id64"),
                            }
                            key = (
                                clean["system"].casefold(), clean["body"].casefold(),
                                clean["material"].casefold(),
                            )
                            if not clean["system"] or key in seen:
                                continue
                            seen.add(key)
                            combined.append(clean)
                    combined.sort(key=lambda row: (
                        row.get("distance") is None,
                        row.get("distance") if row.get("distance") is not None else 0,
                        -_integer(row.get("hotspots")),
                    ))
                    result, error = combined[:250], None
                except Exception as exc:
                    result, error = [], exc

                def finish():
                    active = self.page_state("_html_mining_tool_state", {})
                    if active.get("profile") != profile or active.get("ring_generation") != generation:
                        return
                    if error:
                        active.update({"ring_status": "failed", "ring_detail": str(error), "ring_results": []})
                    else:
                        active.update({
                            "ring_status": "ready", "ring_results": result,
                            "ring_detail": f"Found {len(result):,} ring records near {reference}.",
                        })
                    self.core.publish()

                self.core.post(finish, key="html-mining-rings")

            threading.Thread(target=worker, name="HtmlMiningRings", daemon=True).start()
            return True
        elif operation == "buyer_search":
            reference = _text(payload.get("reference") or self.core.here()["system"], 140)
            commodity = _text(payload.get("commodity"), 100)
            quantity = max(1, min(100000, _integer(payload.get("quantity"), 1)))
            max_distance = max(1, min(5000, _integer(payload.get("range"), 500)))
            max_ls = max(1, min(10000000, _integer(payload.get("max_ls"), 10000)))
            if not reference or not commodity:
                return False
            profile = self.core.profile()
            generation = time.time_ns()
            tool = self.page_state("_html_mining_tool_state", {})
            tool.update({
                "buyer_generation": generation, "buyer_status": "working",
                "buyer_detail": f"Finding {commodity} demand around {reference}…",
                "buyer_results": [],
            })
            self.core.publish()

            def worker():
                try:
                    rows = search_spansh_buyers(
                        commodity, reference_system=reference,
                        max_distance=max_distance, max_results=200,
                        exclude_carriers=bool(payload.get("exclude_carriers", True)),
                        quantity=quantity, large_pad=bool(payload.get("large_pad")),
                        max_ls=max_ls, min_demand=quantity,
                    )
                    result = [
                        {
                            "system": _text(row.get("system_name"), 140),
                            "station": _text(row.get("station_name"), 180),
                            "station_type": _text(row.get("station_type"), 80),
                            "distance": _number(row.get("distance_ly")),
                            "arrival": _number(row.get("ls_distance")),
                            "price": _integer(row.get("price")),
                            "demand": _integer(row.get("demand")),
                            "updated": row.get("updated_at"),
                            "large_pad": bool(row.get("large_pad")),
                            "planetary": bool(row.get("planetary")),
                            "market_id": row.get("market_id"),
                        }
                        for row in rows[:200] if isinstance(row, dict)
                    ]
                    error = None
                except Exception as exc:
                    result, error = [], exc

                def finish():
                    active = self.page_state("_html_mining_tool_state", {})
                    if active.get("profile") != profile or active.get("buyer_generation") != generation:
                        return
                    if error:
                        active.update({"buyer_status": "failed", "buyer_detail": str(error), "buyer_results": []})
                    else:
                        active.update({
                            "buyer_status": "ready", "buyer_results": result,
                            "buyer_detail": f"Found {len(result):,} markets with demand for {quantity:,} T of {commodity}.",
                        })
                    self.core.publish()

                self.core.post(finish, key="html-mining-buyers")

            threading.Thread(target=worker, name="HtmlMiningBuyers", daemon=True).start()
            return True
        elif operation in {"ring_copy", "ring_open", "ring_bookmark"}:
            tool = self.page_state("_html_mining_tool_state", {})
            index = _integer(payload.get("result_index"), -1)
            rows = tool.get("ring_results") or []
            if not 0 <= index < len(rows):
                return False
            row = rows[index]
            if operation == "ring_copy":
                return self.core.copy(row.get("system"))
            if operation == "ring_open":
                body_id64 = row.get("body_id64")
                webbrowser.open_new_tab(
                    f"https://spansh.co.uk/body/{body_id64}" if body_id64 else "https://spansh.co.uk/bodies"
                )
                return True
            self._html_mining_store().add_bookmark(
                row.get("system"), row.get("body"), row.get("material"),
                f"{row.get('ring_type') or 'Ring'} · {row.get('reserve') or 'reserve unknown'}",
            )
            changed = True
        elif operation in {"buyer_copy", "buyer_open"}:
            tool = self.page_state("_html_mining_tool_state", {})
            index = _integer(payload.get("result_index"), -1)
            rows = tool.get("buyer_results") or []
            if not 0 <= index < len(rows):
                return False
            row = rows[index]
            if operation == "buyer_copy":
                return self.core.copy(row.get("system"))
            market_id = row.get("market_id")
            webbrowser.open_new_tab(
                f"https://spansh.co.uk/station/{market_id}" if market_id else "https://spansh.co.uk/stations"
            )
            return True
        elif operation == "delete_bookmark":
            if not payload.get("confirmed"):
                return False
            changed = self._html_mining_store().remove_bookmark(
                _integer(payload.get("bookmark_id")),
            )
        return bool(changed)

