"""Trading (5.5.2.6; a feature of its own since 5.8.7): the record, the Spansh
work and the Trading page.

The commander's own trades go through one reader for live play and the
history import (trading.journal), kept per profile in trading.db. Prices,
routes and stations come from Spansh, only when the commander asks (and
"Trading searches" is on in Settings > Integrations); replies are kept for a
few minutes so moving between views doesn't ask again. The docked station's
own market comes from the game's Market.json, which is always the freshest.

A followed route ticks along from live MarketBuy/MarketSell events (never
from the startup replay, which would count trades twice), and when you dock
at one of its stations its prices there are checked again on Spansh.

The page: your trading at a glance with charts, the Spansh trade router and
loop routes, selling what's in your hold, finding any commodity, the market
where you're docked, and your trade history.

Others use its public side: task (a Spansh request), online, cargo,
cargo_options, spansh_names, local_market, warm_up, names, store, route.
"""

from __future__ import annotations

import json
import logging
import math
import os
import threading
import time
from urllib.parse import quote
import webbrowser

from voidcompass.features.base import Feature
from voidcompass.services import spansh
from voidcompass.trading import market as trade_market
from voidcompass.trading import route as trade_route
from voidcompass.trading import views
from voidcompass.trading.commodities import CommodityNames, symbol
from voidcompass.trading.journal import journal_ts

_CACHE_S = 10 * 60

_VIEWS = ("overview", "route", "cargo", "find", "station", "history")
# Ships that need a large landing pad (journal Ship symbols, folded).
LARGE_SHIPS = {"anaconda", "anacondamkii", "cutter", "federation_corvette", "belugaliner", "type7", "type9", "type9_military",
               "panthermkii", "empire_trader", "explorer_nx", "orca"}


def _text(value, limit=200):
    return str(value if value is not None else "").strip()[:limit]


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


# The most stations a system search starts from at once (5.5.3.4).
MAX_STARTS = 6


def _left_out_text(left_out):
    parts = [f"{count} {trade_market.LEFT_OUT[key]}" for key, count in (left_out or {}).items() if key in trade_market.LEFT_OUT]
    return f" (left out: {', '.join(parts)})" if parts else ""


def _flag(value):
    return 1 if value in (True, 1, "1", "true", "on") else 0




class TradingFeature(Feature):
    id = "trading"
    overlays = {'trade_route': '/trade_route/index.html'}
    title = "Trading"
    page = "trading"
    events = frozenset({"*"})
    replay = True               # the record counts the startup catch-up too
    hooks = {"overlay.opened": "overlay_opened"}

    def __init__(self, core):
        super().__init__(core)
        self.store = None
        self.journal = None
        self.names = CommodityNames({})
        self.route = None
        self.importing = {"running": False, "done": False}
        self.cache = {}
        self.busy = {}
        self.generation = 0
        self.warmed = False
        self.price_ranges = None
        self.route_token = 0
        self.station_lists = {}
        self._ui = None

    # -- the record ---------------------------------------------------------------------
    def start(self):
        self._open(self.core.profile())
        # Spansh answers kept on disk between runs (5.5.3.2).
        try:
            from voidcompass.core.platform_support import application_dir
            spansh.set_cache_dir(application_dir() / "cache" / "spansh")
        except Exception:
            logging.debug("Spansh cache unavailable", exc_info=True)

    def _open(self, profile):
        from voidcompass.trading.journal import TradeJournal
        from voidcompass.trading.store import TradeStore
        self.store = TradeStore(self.core.profile_file("trading.db", profile))
        self.journal = TradeJournal()
        self.names = CommodityNames(self.store.names())
        self.route = self.store.value("route")
        self.importing = {"running": False, "done": False}
        self.cache = {}
        self.busy = {}
        self.generation += 1
        self.warmed = False

    def ready(self):
        self.start_import()
        self.update_overlay()

    def profile_changed(self, profile):
        old = self.store
        self._open(profile)
        if old is not None:
            old.close()
        self.start_import()

    def stop(self):
        self.generation += 1
        if self.store is not None:
            self.store.close()

    def online(self):
        return bool(self.core.config.get("trading_online_enabled", True))

    def publish(self):
        if self.core.viewing("trading"):
            self.core.publish(now=False)

    # -- the journal --------------------------------------------------------------------
    def observe(self, event, raw):
        if self.journal is None or self.store is None:
            return
        replaying = self.core.catching_up
        try:
            records = self.journal.observe(raw)
            for kind, value in records:
                if kind == "name":
                    self.names.learn(*value)
            changed = self.store.apply(records)
        except Exception as exc:
            logging.debug("Trading event skipped [%s]: %s", raw.get("event"), exc)
            return
        if not replaying:
            changed = self.follow_route(raw) or changed
        if changed and not replaying:
            self.publish()

    # -- the overlay --------------------------------------------------------------------
    def overlay_opened(self, name):
        if name == "trade_route_hud":
            self.update_overlay()

    def update_overlay(self):
        hud = self.core.overlay("trade_route_hud")
        if hud is not None:
            try:
                hud.update_route(trade_route.next_step(self.route))
            except Exception:
                logging.exception("Trade overlay update failed")

    # -- the page's state ---------------------------------------------------------------
    def ui(self):
        """What the page has open, for this commander, until the app closes."""
        profile = self.core.profile()
        if not isinstance(self._ui, dict) or self._ui.get("profile") != profile:
            self._ui = {"profile": profile, "view": "overview", "days": 30, "form": None, "route": {}, "loop": {}, "cargo": {},
                        "find": {"kind": "sell", "commodity": "", "system": "", "amount": 1, "sort": "price",
                                 "large": 0, "carriers": 1, "planetary": 1},
                        "station": {}, "notice": "", "error": "", "report": "", "cargo_sort": "price"}
        return self._ui

    def form_defaults(self):
        """The route form, filled from the journal: where you are, your hold,
        your credits, your pad size and jump range. All of it editable."""
        ship = self.core.ship()
        here = self.core.here()
        station, system = here["station"], here["system"]
        if not station and self.store is not None:
            last = self.store.query("SELECT station, system FROM markets ORDER BY ts DESC LIMIT 1")
            if last and (not system or last[0]["system"] == system):
                station, system = last[0]["station"], last[0]["system"]
        jump = ship.get("max_jump_range") or 0
        return {
            "system": system, "station": station or "",
            "max_cargo": _int(ship.get("cargo_capacity"), 0, 0),
            "starting_capital": _int(self.core.commander().get("credits"), 0, 0),
            "max_hop_distance": max(10, math.floor(float(jump))) if jump else 20,
            "max_hops": 3, "max_system_distance": 5000, "max_price_age_days": 3,
            "requires_large_pad": 1 if str(ship.get("ship") or "").casefold() in LARGE_SHIPS else 0,
            "allow_planetary": 1, "allow_player_owned": 0, "allow_prohibited": 0,
            "allow_restricted_access": 0, "permit": 0, "unique": 0,
            # From the best few stations in the system instead of one (5.5.3.4).
            "whole_system": 0, "try_stations": 3,
        }
    def warm_up(self):
        """The Trading tab opened: open the Spansh connection and learn its
        commodity names in the background, so the first search is quick."""
        if self.warmed or not self.online():
            return
        self.warmed = True

        def run():
            spansh.warm_up()
            try:
                self.spansh_names()
            except Exception:
                logging.debug("Spansh names warm-up skipped", exc_info=True)
        threading.Thread(target=run, name="trading-warm-up", daemon=True).start()

    def follow_route(self, raw):
        state = self.route
        if not state or not trade_route.observe(state, raw, self.names):
            return False
        self.store.set_value("route", state)
        step = trade_route.next_step(state)
        if raw.get("event") == "Docked" and step and step.get("here") and self.online():
            self.recheck_route(step["market_id"])
        self.update_overlay()
        return True

    def recheck_route(self, market_id):
        """Docked at a route station: are its prices still what was planned?"""
        def done(station, error):
            state = self.route
            if station and state:
                trade_route.check_prices(state, station)
                self.store.set_value("route", state)
                self.update_overlay()
        self.task("recheck", lambda: trade_market.parse_station(spansh.station_market(market_id, fresh=True)), done,
                           cache_key=None)

    def start_import(self):
        from voidcompass.trading.importer import import_journals
        store, state = self.store, self.importing
        if store is None or state is None or state.get("running"):
            return False
        journal_path = self.core.journal_folder()
        commander, fid = self.core.commander()["name"], self.core.commander()["fid"]
        generation = self.generation
        state["running"] = True

        def run():
            try:
                import_journals(store, journal_path, commander, fid,
                                should_stop=lambda: generation != self.generation)
            except Exception:
                logging.exception("Trading history import failed")
            if generation != self.generation:
                return
            for key, name in store.names().items():
                self.names.learn(key, name)

            def finish():
                state.update(running=False, done=True)
                self.publish()
            self.core.post(finish)
        threading.Thread(target=run, name="trading-import", daemon=True).start()
        return True

    # -- Spansh ------------------------------------------------------------
    def task(self, name, work, on_done, cache_key=None):
        """Run one Spansh request in the background. ``on_done(result,
        error)`` runs on the UI thread; a cached reply answers at once."""
        if not self.online():
            on_done(None, "Trading searches are off. Turn them on in Settings > Integrations.")
            return True
        if cache_key is not None:
            cached = self.cache.get(cache_key)
            if cached and time.time() - cached[0] < _CACHE_S:
                on_done(cached[1], "")
                return True
        generation = self.generation
        self.busy[name] = True

        def run():
            result, error = None, ""
            try:
                result = work()
                if cache_key is not None:
                    self.cache[cache_key] = (time.time(), result)
            except spansh.SpanshError as exc:
                error = str(exc)
            except Exception as exc:
                logging.exception("Trading %s failed", name)
                error = f"Spansh request failed: {exc}"
            if generation != self.generation:
                return

            def finish():
                self.busy.pop(name, None)
                on_done(result, error)
                self.core.publish()
            self.core.post(finish)
        threading.Thread(target=run, name=f"trading-{name}", daemon=True).start()
        return True

    def spansh_names(self):
        """Spansh's own commodity names (and best prices anywhere), once a
        session, so journal symbols become names Spansh can search by."""
        cached = self.price_ranges
        if cached is None:
            cached = trade_market.price_ranges(spansh.market_field_values())
            self.price_ranges = cached
            self.names.add_spansh_names(cached)
        return cached

    # -- the game's own files ----------------------------------------------
    def local_market(self):
        """The docked station's market from Market.json (written by the game
        when the commodity market is opened), if it is this station's."""
        market_id = self.core.here()["market_id"]
        journal_path = self.core.journal_folder()
        if not market_id or not journal_path:
            return None
        try:
            with open(os.path.join(journal_path, "Market.json"), "r", encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, ValueError):
            return None
        if data.get("MarketID") != market_id:
            return None
        rows = []
        for item in data.get("Items") or ():
            self.names.learn(item.get("Name"), item.get("Name_Localised"))
            rows.append({"name": self.names.name(item.get("Name")),
                         "category": item.get("Category_Localised") or "",
                         "buy": int(item.get("BuyPrice") or 0), "sell": int(item.get("SellPrice") or 0),
                         "supply": int(item.get("Stock") or 0), "demand": int(item.get("Demand") or 0),
                         "mean": int(item.get("MeanPrice") or 0)})
        return {"station": data.get("StationName") or "", "system": data.get("StarSystem") or "",
                "market_id": market_id, "updated": journal_ts(data.get("timestamp")), "source": "game",
                "market": sorted(rows, key=lambda row: (row["category"], row["name"]))}

    def cargo(self):
        """The ship's hold now (Cargo.json), by commodity."""
        rows = {}
        for item in self.core.ship()["cargo"]:
            key = symbol(item.get("Name"))
            if not key:
                continue
            self.names.learn(item.get("Name"), item.get("Name_Localised"))
            row = rows.setdefault(key, {"symbol": key, "name": self.names.name(item.get("Name")),
                                        "count": 0, "stolen": 0})
            row["count"] += int(item.get("Count") or 0)
            row["stolen"] += int(item.get("Stolen") or 0)
        return sorted(rows.values(), key=lambda row: -row["count"])

    def workspace(self):
        ui = self.ui()
        self.warm_up()
        store = self.store
        data = {"view": ui["view"], "notice": ui["notice"], "error": ui["error"], "online": self.online(),
                "ready": store is not None, "busy": sorted(self.busy)}
        if store is None:
            return data
        if ui["form"] is None:
            ui["form"] = self.form_defaults()
        state = self.importing
        data["import"] = {"running": bool(state.get("running")), "done": bool(state.get("done"))}
        here = self.core.here()
        data["where"] = {"system": here["system"], "station": here["station"], "docked": here["docked"],
                         "credits": self.core.commander().get("credits"),
                         "cargo_capacity": ui["form"]["max_cargo"]}
        data["followed"] = trade_route.next_step(self.route)
        names = self.names
        view = ui["view"]
        if view == "overview":
            data["summary"] = views.summary(store, names, ui["days"])
            data["summary"]["recent"] = data["summary"]["recent"][:8]
        elif view == "route":
            data["form"] = ui["form"]
            data["route"] = ui["route"]
            data["loop"] = ui["loop"]
        elif view == "cargo":
            data["cargo_options"] = self.cargo_options()
            data["hold"] = self.cargo()
            data["cargo"] = ui["cargo"]
            data["cargo_sort"] = ui.get("cargo_sort") or "price"
        elif view == "find":
            data["find"] = ui["find"]
            data["names"] = names.all_names()
        elif view == "station":
            local = self.local_market()
            data["station"] = {"local": local, "remote": ui["station"].get("remote"),
                               "pending": bool(ui["station"].get("pending")),
                               "error": ui["station"].get("error", ""), "list": ui.get("markets") or {}}
        elif view == "history":
            summary = views.summary(store, names, ui["days"])
            data["summary"] = summary
            data["report"] = views.report(summary)
        data["days"] = ui["days"]
        return data

    # -- commands ------------------------------------------------------------
    def command(self, operation, payload):
        ui = self.ui()
        ui["notice"], ui["error"] = "", ""
        if self.store is None:
            return False
        if ui["form"] is None:
            ui["form"] = self.form_defaults()
        if operation == "view":
            view = _text(payload.get("view"), 20)
            ui["view"] = view if view in _VIEWS else "overview"
            return True
        if operation == "days":
            days = _int(payload.get("days"), 30)
            ui["days"] = days if days in views.RANGES else 30
            return True
        if operation == "form_reset":
            ui["form"] = self.form_defaults()
            return True
        if operation == "plan":
            return self.plan(ui, payload)
        if operation == "loop":
            return self.loop(ui, _int(payload.get("market_a")), _int(payload.get("market_b")))
        if operation == "stop_plan":
            return self.stop_route(ui)
        if operation == "pick_start":
            return self.pick_start(ui, _int(payload.get("index"), -1))
        if operation == "pick_station":
            return self.plan(ui, {"system": _text(payload.get("system"), 120), "station": _text(payload.get("station"), 120)})
        if operation == "follow":
            result = ui["route"].get("result")
            if not result or not result.get("hops"):
                return False
            self.route = trade_route.start(result, ui["form"], time.time())
            self.store.set_value("route", self.route)
            self.update_overlay()
            ui["notice"] = "Following this route: it ticks along as you buy and sell."
            return True
        if operation == "follow_loop":
            return self.follow_loop(ui)
        if operation == "skip_hop":
            trade_route.skip(self.route)
            self.store.set_value("route", self.route)
            self.update_overlay()
            return True
        if operation == "stop_route":
            self.route = None
            self.store.set_value("route", None)
            self.update_overlay()
            return True
        if operation == "cargo":
            return self.sell_cargo(ui, payload)
        if operation == "find":
            return self.find(ui, payload)
        if operation == "cargo_sort":
            # Sell cargo by price or by distance (5.5.3.5): both lists are
            # kept with each result, so it switches without a new search.
            sort = _text(payload.get("sort"), 20)
            ui["cargo_sort"] = sort if sort in ("price", "distance") else "price"
            return True
        if operation == "find_sort":
            sort = _text(payload.get("sort"), 20)
            ui["find"]["sort"] = sort if sort in ("price", "distance") else "price"
            return True
        if operation == "station":
            return self.station(ui, _int(payload.get("market_id")))
        if operation == "system_markets":
            return self.system_markets(ui, _text(payload.get("system"), 120))
        if operation == "sell_here":
            ui["view"] = "find"
            ui["find"].update(kind="sell", commodity=_text(payload.get("commodity"), 80),
                              system=self.core.here()["system"], amount=1)
            return self.find(ui, ui["find"])
        if operation == "plan_from":
            ui["form"].update(system=_text(payload.get("system"), 120), station=_text(payload.get("station"), 120))
            ui["view"] = "route"
            return True
        if operation == "copy":
            return self.core.copy(_text(payload.get("text"), 300))
        if operation == "copy_report":
            summary = views.summary(self.store, self.names, ui["days"])
            return self.core.copy(views.report(summary))
        if operation == "open":
            kind, name = _text(payload.get("kind"), 20), _text(payload.get("name"), 160)
            market_id = _int(payload.get("market_id"))
            if kind == "station" and market_id:
                webbrowser.open_new_tab(f"https://spansh.co.uk/station/{market_id}")
            elif kind == "system" and name:
                webbrowser.open_new_tab(f"https://spansh.co.uk/search/{quote(name)}")
            return True
        return False

    def plan(self, ui, payload):
        form = dict(ui["form"])
        for key in ("system", "station"):
            form[key] = _text(payload.get(key, form[key]), 120)
        for key, low, high in (("max_cargo", 1, 2000), ("starting_capital", 0, 10 ** 13), ("max_hop_distance", 1, 1000),
                               ("max_hops", 1, 20), ("max_system_distance", 10, 10 ** 6), ("max_price_age_days", 1, 365),
                               ("try_stations", 1, MAX_STARTS)):
            form[key] = _int(payload.get(key, form.get(key, 3)), form.get(key, 3), low, high)
        for key in ("requires_large_pad", "allow_planetary", "allow_player_owned", "allow_prohibited",
                    "allow_restricted_access", "permit", "unique", "whole_system"):
            form[key] = _flag(payload.get(key, form.get(key, 0)))
        ui["form"] = form
        request = {key: form[key] for key in spansh.TRADE_ROUTE_FIELDS if key in form}
        request["max_price_age"] = form["max_price_age_days"] * 86400
        if form["whole_system"]:
            if not form["system"]:
                ui["error"] = "Give the system to start from."
                return True
            return self.plan_system(ui, form, request)
        if not form["system"] or not form["station"]:
            ui["error"] = "A trade route starts from a station: give its system and station."
            return True
        started = time.time()
        progress = {"pending": True, "stage": "station", "started": started, "hops": form["max_hops"]}
        ui["route"] = progress
        ui["loop"] = {}
        token = self.route_token = self.route_token + 1

        def stage(name):
            # From the worker thread: the deck shows each step as it happens.
            progress.update(stage=name, stage_at=time.time())
            self.core.post(self.core.publish, key="trading-progress")

        def work():
            system, station = request["system"], request["station"]
            # Planned from where you're docked: the game's names are Spansh's.
            here = self.core.here()["station"]
            if here and station.casefold() == here.casefold() \
                    and system.casefold() == str(self.core.here()["system"]).casefold():
                system, station = self.core.here()["system"] or system, here
            else:
                # Otherwise the router only knows a station by its exact name
                # in that system: match what was typed (any case) first.
                system, stations = self.system_stations(system)
                match = next((row for row in stations if row["name"].casefold() == station.casefold()), None)
                if match is None:
                    return {"choices": {"system": system, "typed": station, "stations": stations[:40]}}
                station = match["name"]
            exact = {**request, "system": system, "station": station}
            result, job = spansh.trade_route(exact, on_state=stage,
                                             should_stop=lambda: self.route_token != token)
            return {"result": trade_market.parse_route(result), "job": job, "system": system, "station": station,
                    "took": round(time.time() - started)}

        def done(result, error):
            if self.route_token != token:
                return  # stopped, or a newer search took over
            if result and "choices" in result:
                ui["route"] = {"choices": result["choices"]}
                return
            ui["route"] = {"error": error} if error else {**result, "planned_at": time.time()}
            if result:
                ui["form"].update(system=result["system"], station=result["station"])
                if not result["result"]["hops"]:
                    ui["route"]["error"] = "Spansh found no profitable route with these settings. Try more hops, a longer hop distance or older prices."
        return self.task("route", work, done, cache_key=("route", tuple(sorted(request.items()))))

    def plan_system(self, ui, form, request):
        """Trade routes from any station in a system (5.5.3.4). One request
        brings every station's market in the system; the ones the form's
        rules allow are ranked, and the router runs from the best few. They
        are all sent at once, but Spansh works through them one after
        another (seen live: three from Sol took 90 s, one about 30 s), so
        each adds about one search's time. Never from every station: Sol
        alone has over 60 markets, and Spansh is run by a volunteer."""
        started = time.time()
        # Every key is there from the start: the deck reads this while the
        # searches run, so the workers only ever change values.
        progress = {"pending": True, "whole": True, "stage": "markets", "started": started,
                    "hops": form["max_hops"], "system": form["system"], "starts": []}
        ui["route"] = progress
        ui["loop"] = {}
        token = self.route_token = self.route_token + 1

        def stopped():
            return self.route_token != token

        def publish():
            self.core.post(self.core.publish, key="trading-progress")

        def work():
            name, id64 = spansh.system_id64(request["system"])
            found = trade_market.parse_dump(spansh.system_dump(id64))
            system = found["system"] or name
            picks, fitting, left_out = trade_market.start_candidates(found["stations"], form, time.time(), form["try_stations"])
            summary = {"system": system, "markets": len(found["stations"]), "fitting": fitting, "left_out": left_out}
            if not picks or stopped():
                return {**summary, "starts": []}
            lines = [{"station": pick["station"], "state": "queued"} for pick in picks]
            progress.update(stage="routes", system=system, starts=lines)
            publish()

            def run(index):
                pick, line = picks[index], lines[index]

                def state(name):
                    line["state"] = name
                    publish()
                try:
                    result, job = spansh.trade_route({**request, "system": system, "station": pick["station"]},
                                                     on_state=state, should_stop=stopped)
                    out = {**pick, "result": trade_market.parse_route(result), "job": job}
                    line["state"] = "done"
                except spansh.SpanshError as exc:
                    out = {**pick, "error": str(exc)}
                    line["state"] = "failed"
                publish()
                return out
            if len(picks) == 1:
                starts = [run(0)]
            else:
                from concurrent.futures import ThreadPoolExecutor
                with ThreadPoolExecutor(max_workers=len(picks), thread_name_prefix="trading-start") as pool:
                    starts = list(pool.map(run, range(len(picks))))
            if stopped():
                raise spansh.SpanshError("Stopped.")
            # Best first; then a start with no profitable route, then one that failed.
            starts.sort(key=lambda row: (0, -row["result"]["profit"]) if (row.get("result") or {}).get("hops")
                        else (1 if "result" in row else 2, 0))
            return {**summary, "starts": starts, "took": round(time.time() - started)}

        def done(result, error):
            if stopped():
                return  # stopped, or a newer search took over
            if error:
                ui["route"] = {"error": error}
                return
            ui["form"]["system"] = result["system"]
            route = {**result, "whole": True, "planned_at": time.time(), "pick": None}
            ui["route"] = route
            good = [index for index, row in enumerate(result["starts"]) if (row.get("result") or {}).get("hops")]
            if good:
                self.pick_start(ui, good[0])
            elif not result["fitting"]:
                route["error"] = (f"None of the {result['markets']} stations with a market in {result['system']} fit these settings"
                                  f"{_left_out_text(result['left_out'])}. Try planetary ports, older prices or no large pad.")
            elif all("error" in row for row in result["starts"]):
                route["error"] = f"Spansh couldn't plan from any of them: {result['starts'][0]['error']}"
            else:
                route["error"] = "Spansh found no profitable route from these stations. Try more hops, a longer hop distance or older prices."
        key = {**request, "whole_system": 1, "try_stations": form["try_stations"]}
        return self.task("route", work, done, cache_key=("route", tuple(sorted(key.items()))))

    def pick_start(self, ui, index):
        """Show the route from one of a system search's starts."""
        route = ui.get("route") or {}
        starts = route.get("starts") or []
        if not 0 <= index < len(starts) or not (starts[index].get("result") or {}).get("hops"):
            return False
        route.update(pick=index, result=starts[index]["result"], station=starts[index]["station"])
        return True

    def stop_route(self, ui):
        """Stop waiting for Spansh (the job finishes on their side unseen)."""
        self.route_token = self.route_token + 1
        self.busy.pop("route", None)
        ui["route"] = {}
        ui["notice"] = "Stopped the route search."
        return True

    def system_stations(self, system):
        """A system's stations with markets, from Spansh, once a session."""
        cache = self.station_lists
        key = system.casefold()
        if key not in cache:
            cache[key] = spansh.system_stations(system)
        return cache[key]

    def loop(self, ui, market_a, market_b):
        if not market_a or not market_b:
            return False
        form = ui["form"]
        ui["loop"] = {"pending": True}

        def work():
            a = trade_market.parse_station(spansh.station_market(market_a))
            b = trade_market.parse_station(spansh.station_market(market_b))
            if not a or not b:
                raise spansh.SpanshError("Spansh has no market for one of these stations.")
            return trade_market.loop_route(a, b, form["max_cargo"], form["starting_capital"])

        def done(result, error):
            ui["loop"] = {"error": error} if error else {"result": result}
        return self.task("loop", work, done, cache_key=("loop", market_a, market_b, form["max_cargo"],
                                                                 form["starting_capital"]))

    def follow_loop(self, ui):
        loop = (ui["loop"] or {}).get("result")
        if not loop or not (loop["out"] or loop["back"]):
            return False
        hops = []
        for leg, a, b in ((loop["out"], loop["a"], loop["b"]), (loop["back"], loop["b"], loop["a"])):
            if leg:
                hops.append({"from": {**a, "arrival_ls": None}, "to": {**b, "arrival_ls": None}, "distance": 0,
                             "goods": [leg], "profit": leg["total"], "cumulative": 0})
        plan = {"hops": hops, "profit": loop["profit"], "distance": 0}
        self.route = trade_route.start(plan, ui["form"], time.time())
        self.store.set_value("route", self.route)
        self.update_overlay()
        ui["notice"] = "Following this loop: it ticks along as you buy and sell."
        return True

    def cargo_options(self, payload=None):
        """How far "near me" reaches, and which markets count: kept for the
        commander, changed from the Sell cargo view."""
        config = self.core.config
        if payload:
            config["trading_sell_radius"] = _int(payload.get("radius"), 50, 5, 1000)
            for key in ("large", "carriers", "planetary"):
                config[f"trading_sell_{key}"] = _flag(payload.get(key))
            self.core.save()
        return {"radius": _int(config.get("trading_sell_radius"), 50, 5, 1000),
                "large": bool(config.get("trading_sell_large", False)),
                "carriers": bool(config.get("trading_sell_carriers", False)),
                "planetary": bool(config.get("trading_sell_planetary", True))}

    def sell_cargo(self, ui, payload=None):
        options = self.cargo_options(payload)
        hold = [row for row in self.cargo() if row["count"] > 0][:12]
        system = self.core.here()["system"]
        if not hold or not system:
            ui["cargo"] = {"error": "Your hold is empty." if system else "Waiting for your location from the journal."}
            return True
        progress = {"pending": True, "done": 0, "total": len(hold), "current": ""}
        ui["cargo"] = progress

        def work():
            from concurrent.futures import ThreadPoolExecutor
            self.spansh_names()
            finished = []
            seen = {}

            def look_up(item):
                # Each commodity asked side by side on the shared connection
                # (5.5.3.2), not one after another.
                name = self.names.spansh_name(self.names.name(item["symbol"]))
                choice = {"large_pad": options["large"], "carriers": options["carriers"],
                          "planetary": options["planetary"], "radius": options["radius"]}
                # The best payers within your radius, and the nearest ones.
                best_reply = spansh.commodity_stations("sell", system, name, item["count"], size=10, sort="price", **choice)
                close_reply = spansh.commodity_stations("sell", system, name, item["count"], size=10, **choice)
                stations = trade_market.parse_commodity(best_reply, name, "sell")
                close = trade_market.parse_commodity(close_reply, name, "sell")
                # Every station seen, with its whole market, for Sell all (5.7.8).
                for record in [*((best_reply or {}).get("results") or ()), *((close_reply or {}).get("results") or ())]:
                    if isinstance(record, dict) and record.get("market_id") is not None:
                        seen[record["market_id"]] = record
                stations.sort(key=lambda row: -row["price"])
                here = trade_market.in_system(stations + close, system, "sell", 1)
                finished.append(name)
                progress.update(done=len(finished), current=name)
                self.core.post(self.core.publish, key="trading-progress")
                nearest = sorted(close, key=lambda row: row.get("distance") or 0.0)[:5]
                return {**item, "name": name, "stations": stations[:5], "nearest": nearest,
                        "here": here[0] if here else None}
            if len(hold) == 1:
                rows = [look_up(hold[0])]
            else:
                with ThreadPoolExecutor(max_workers=4, thread_name_prefix="trading-cargo") as pool:
                    rows = list(pool.map(look_up, hold))
            return {"rows": rows, "system": system, "at": time.time(), "radius": options["radius"],
                    "sell_all": trade_market.sell_all(seen.values(), rows)}

        def done(result, error):
            ui["cargo"] = {"error": error} if error else result
        key = ("cargo", system, tuple((row["symbol"], row["count"]) for row in hold), tuple(sorted(options.items())))
        return self.task("cargo", work, done, cache_key=key)

    def find(self, ui, payload):
        find = ui["find"]
        kind = _text(payload.get("kind"), 10)
        find.update(kind=kind if kind in ("buy", "sell") else "sell",
                    commodity=_text(payload.get("commodity"), 80),
                    system=_text(payload.get("system"), 120) or self.core.here()["system"],
                    amount=_int(payload.get("amount"), 1, 1, 100000),
                    large=_flag(payload.get("large", find.get("large"))),
                    carriers=_flag(payload.get("carriers", find.get("carriers"))),
                    planetary=_flag(payload.get("planetary", find.get("planetary"))))
        if not find["commodity"] or not find["system"]:
            find["error"] = "Give a commodity and a system."
            return True
        find.update(pending=True, error="")
        request = (find["kind"], find["system"], find["commodity"], find["amount"],
                   bool(find["large"]), bool(find["carriers"]), bool(find["planetary"]))

        def work():
            self.spansh_names()
            name = self.names.spansh_name(request[2])
            rows = trade_market.parse_commodity(
                spansh.commodity_stations(request[0], request[1], name, request[3],
                                          large_pad=request[4], carriers=request[5], planetary=request[6]),
                name, request[0])
            return {"name": name, "rows": rows}

        def done(result, error):
            find.update(pending=False, error=error, results=(result or {}).get("rows") or [],
                        resolved=(result or {}).get("name") or "", searched=request,
                        here=trade_market.in_system((result or {}).get("rows"), request[1], request[0]))
            if result and not result["rows"]:
                find["error"] = (f"No station near {request[1]} {'sells' if request[0] == 'buy' else 'buys'} "
                                 f"{result['name']} in Spansh's data. Check the spelling, or try another system.")
        return self.task("find", work, done, cache_key=("find",) + request)

    def station(self, ui, market_id):
        if not market_id:
            return False
        ui["view"] = "station"
        # Only the station asked for last is shown (5.5.3.6): opening one,
        # then another (or searching a new system) before Spansh answered let
        # the first one's market land late.
        ui["station_want"] = market_id
        ui["station"] = {"pending": True, "market_id": market_id}

        def work():
            self.spansh_names()
            station = trade_market.parse_station(spansh.station_market(market_id))
            if not station:
                raise spansh.SpanshError("Spansh has no market for this station.")
            return station

        def done(result, error):
            if ui.get("station_want") != market_id:
                return
            ui["station"] = {"error": error} if error else {"remote": result}
        return self.task("station", work, done, cache_key=("station", market_id))

    def system_markets(self, ui, system):
        """Every station with a market in a system, from one request, so any
        of them can be opened in the Market view (5.5.3.4)."""
        system = system or self.core.here()["system"]
        if not system:
            ui["markets"] = {"error": "Give a system name."}
            return True
        # Only the system asked for last is listed, and a market opened in
        # another system goes (5.5.3.6): two searches in a row could list the
        # first one's stations under the second one's name, beside a market
        # from the system before.
        want = system.casefold()
        ui["markets_want"] = want
        remote = (ui.get("station") or {}).get("remote") or {}
        if ui.get("station", {}).get("pending") or str(remote.get("system") or "").casefold() != want:
            ui["station"] = {}
            ui["station_want"] = None
        ui["markets"] = {"pending": True, "system": system}

        def work():
            name, id64 = spansh.system_id64(system)
            found = trade_market.parse_dump(spansh.system_dump(id64))
            rows = [{**{key: value for key, value in row.items() if key != "market"},
                     "in_stock": sum(1 for item in row["market"] if item["buy"] > 0 and item["supply"] > 0),
                     "wanted": sum(1 for item in row["market"] if item["sell"] > 0 and item["demand"] > 0)}
                    for row in found["stations"]]
            return {"system": found["system"] or name, "stations": rows, "at": time.time()}

        def done(result, error):
            if ui.get("markets_want") != want:
                return
            ui["markets"] = {"error": error, "system": system} if error else result
        return self.task("markets", work, done, cache_key=("markets", want))
