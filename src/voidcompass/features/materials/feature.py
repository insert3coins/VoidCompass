"""Materials (5.8.4; a feature of its own since 5.8.7): the Materials page and
the Ship Builder page (5.8.5), from Python's side. Journal events keep the
commander's engineering record (the deck's engineer_materials, through
core.engineering) up to date; the pages get their state with each refresh and
their fixed tables once, from /api/data/materials-reference and
/materials-ships.json."""
from __future__ import annotations

import json
import logging
import os
import threading
import time

from voidcompass.core.new_hulls import NEW_GROUPS, NEW_HULLS, NEW_MODULES, REMOVED_GROUPS, builder_blueprints
from voidcompass.engineering import material_sites
from voidcompass.engineering import materials_page as mp
from voidcompass.features.base import Feature

_NEW_MODULES = {"modules": NEW_MODULES, "groups": NEW_GROUPS, "removed": REMOVED_GROUPS, **builder_blueprints()}

LOCKER_EVENTS = {"ShipLocker", "Backpack", "BackpackChange", "ShipLockerMaterials"}
SUIT_EVENTS = {"SuitLoadout", "CreateSuitLoadout", "SwitchSuitLoadout", "RenameSuitLoadout", "DeleteSuitLoadout",
               "LoadoutEquipModule", "LoadoutRemoveModule"}
NEAREST = {"raw": ("Raw material trader", "Raw"), "manufactured": ("Manufactured material trader", "Manufactured"),
           "encoded": ("Encoded material trader", "Encoded"), "broker": ("Technology broker", None),
           # Guardian and Human brokers unlock different things: each can be looked up on its own.
           "broker_guardian": ("Guardian technology broker", None), "broker_human": ("Human technology broker", None)}
BROKER_KIND = {"broker_guardian": "Guardian", "broker_human": "Human"}
NEAREST_TTL_S = 600
BUILD_BYTES = 40_000
WANTED_GAP_S = 15
OPTIONS = {"materials_wanted_toast": True, "materials_ready_toast": True, "materials_hide_unused": False,
           "materials_locker_sort": "name", "materials_roll": 100}


def _int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default




class MaterialsFeature(Feature):
    id = "materials"
    title = "Materials"
    pages = {"materials": ("_html_materials_workspace", "_html_materials_operation"),
             "ship-builder": ("_html_ship_builder_workspace", "_html_materials_operation")}
    events = frozenset({"*"})
    replay = True               # the record reads the startup catch-up too (no toasts then)
    hooks = {"game.ship_locker": "_materials_ship_locker_file"}

    def __init__(self, core):
        super().__init__(core)
        self._materials_where = None
        self._materials_station = None
        self._materials_hge_open = None
        self._materials_ready_seen = None
        self._materials_wanted_at = {}
        self._materials_learn_running = False
        self._materials_nearest_cache = None
        self._materials_hge_search = None

    def observe(self, event, raw):
        self._materials_event(event, raw, self.core.catching_up)

    def api(self):
        return self.api_materials()

    # -- state ---------------------------------------------------------------
    def _materials_state(self):
        state = self.core.engineering()
        # The ship's hold as the deck last read it (the SRV's doesn't count at a broker).
        ship = self.core.ship()
        inventory = ship["cargo"]
        if isinstance(inventory, list) and str(ship.get("vessel") or "Ship").lower() == "ship":
            cargo = {}
            for row in inventory:
                if isinstance(row, dict) and row.get("Name", row.get("name")):
                    symbol = str(row.get("Name", row.get("name"))).lower()
                    cargo[symbol] = cargo.get(symbol, 0) + int(row.get("Count", row.get("count", 0)) or 0)
            state["cargo"] = cargo
        return state

    def _materials_changed(self, check=True, quiet=False):
        state = self._materials_state()
        state["last_updated"] = time.time()
        self.core.save_engineering(state)
        if check:
            self._materials_ready_check(quiet=quiet)
        self.core.publish(now=False)

    def _materials_ready_check(self, quiet=False):
        """A toast when a wishlist item becomes ready to make (live only)."""
        state = self._materials_state()
        ready = set()
        for game in ("odyssey", "horizons"):
            lists = ((state.get("wishlists") or {}).get(game) or {}).get("lists") or ()
            for row in lists:
                summary = mp.summary(state, game, row["id"])
                for item in (summary or {}).get("items") or ():
                    if item["ready"] and item.get("visible", True):
                        ready.add((game, row["name"], item["label"]))
        before = getattr(self, "_materials_ready_seen", None)
        self._materials_ready_seen = ready
        if before is None or quiet or self.core.restoring or not self._materials_option("materials_ready_toast"):
            return
        for game, name, label in sorted(ready - before)[:3]:
            self.core.toast("WISHLIST READY", f"{label} · {name}", severity="info", duration=12)
            self.core.feed("ENGINEERING", f"Ready to make: {label} ({name})", severity="INFO")

    def _materials_option(self, key):
        value = self.core.config.get(key)
        return OPTIONS[key] if value is None else value

    def _materials_options(self):
        return {key.removeprefix("materials_"): self._materials_option(key) for key in OPTIONS}

    def _materials_wanted(self, game, picked):
        """A toast when you pick up something a wishlist is short of: {symbol: count} picked."""
        if not picked or not self._materials_option("materials_wanted_toast") or self.core.restoring:
            return
        summary = mp.summary(self._materials_state(), game)
        rows = {row["symbol"]: row for row in (summary or {}).get("materials") or ()}
        last = self._materials_wanted_at
        now = time.monotonic()
        for symbol, count in picked.items():
            row = rows.get(symbol)
            if not row or row["missing"] <= 0 or now - last.get(symbol, -1e9) < WANTED_GAP_S:
                continue
            last[symbol] = now
            have = row["have"] + count
            text = f"{row['name']} +{count} · {min(have, row['need'])}/{row['need']} for {summary['name']}"
            self.core.toast("WANTED", text, severity="info", duration=8)

    def _materials_locker(self, where, counts):
        locker = self._materials_state().setdefault("locker", {})
        if locker.get(where) == counts:
            return False
        locker[where] = counts
        locker["seen"] = time.time()
        return True

    def _materials_ship_locker_file(self, data):
        """ShipLocker.json (the watcher hands it over on the UI thread)."""
        if any(key in (data or {}) for key in ("Items", "Components", "Data", "Consumables")):
            if self._materials_locker("shiplocker", mp.locker_from_event(data)):
                self._materials_changed()

    def _materials_backpack_file(self):
        folder = str(self.core.config.get("journal_path") or "")
        path = os.path.join(folder, "Backpack.json") if folder else ""
        try:
            with open(path, encoding="utf-8") as handle:
                return json.load(handle)
        except (OSError, ValueError):
            return None

    def _materials_event(self, ev, raw, startup_replay=False):
        if not isinstance(raw, dict):
            return
        try:
            self._materials_event_now(ev, raw, startup_replay)
        except Exception:
            logging.debug("Materials page skipped %s", ev, exc_info=True)

    def _materials_event_now(self, ev, raw, startup_replay):
        state = self._materials_state()
        changed = False
        if ev in ("FSDJump", "Location", "CarrierJump"):
            self._materials_where = mp.system_factions(raw)
        if ev in ("Docked", "Location"):
            self._materials_station = mp.docked_station(raw)
        elif ev == "Undocked":
            self._materials_station = None
        if ev == "TechnologyBroker":
            changed = mp.note_broker(state, raw, self._materials_station) or changed
        if ev in ("SupercruiseEntry", "FSDJump", "Shutdown", "Died", "LoadGame"):
            self._materials_hge_open = None
        if ev == "USSDrop" and mp.is_hge(raw):
            visit = mp.note_hge_drop(state, raw, self._materials_where)
            self._materials_hge_open = (visit["id"], time.monotonic())
            changed = True
        elif ev == "MaterialCollected":
            opened = self._materials_hge_open
            if opened and time.monotonic() - opened[1] < mp.HGE_OPEN_S:
                visit = next((row for row in reversed(state.get("hge") or ()) if row["id"] == opened[0]), None)
                changed = mp.note_hge_material(visit, raw)
            if not startup_replay:
                symbol = str(raw.get("Name") or "").lower()
                self._materials_wanted("horizons", {symbol: max(1, _int(raw.get("Count"), 1))} if symbol else {})
        elif ev == "CollectItems" and not startup_replay:
            symbol = str(raw.get("Name") or "").lower()
            self._materials_wanted("odyssey", {symbol: max(1, _int(raw.get("Count"), 1))} if symbol else {})
        if ev == "ShipLocker" and any(key in raw for key in ("Items", "Components", "Data")):
            changed = self._materials_locker("shiplocker", mp.locker_from_event(raw))
        elif ev == "Backpack":
            data = raw if any(key in raw for key in ("Items", "Components", "Data")) else self._materials_backpack_file()
            if data:
                changed = self._materials_locker("backpack", mp.locker_from_event(data))
        elif ev == "BackpackChange":
            if not startup_replay:
                # Data downloads (goods and assets are told by CollectItems).
                self._materials_wanted("odyssey", {str(row.get("Name") or "").lower(): _int(row.get("Count"), 1)
                                                   for row in raw.get("Added") or () if str(row.get("Type") or "").lower() == "data"})
            pack = dict((state.get("locker") or {}).get("backpack") or {})
            for sign, key in ((1, "Added"), (-1, "Removed")):
                for row in raw.get(key) or ():
                    symbol = str(row.get("Name") or "").lower()
                    if symbol:
                        pack[symbol] = max(0, pack.get(symbol, 0) + sign * _int(row.get("Count")))
            changed = self._materials_locker("backpack", {k: v for k, v in pack.items() if v})
        elif ev in SUIT_EVENTS:
            changed = mp.note_suit_loadout(state, ev, raw)
        elif ev == "Loadout":
            state["ship_loadout"] = mp.compact_loadout(raw)
            mp.note_loadout_figures(state, state["ship_loadout"]["Modules"])
            mp.note_hull(state, raw)
            mp.note_fleet(state, ev, raw)
            changed = True
        elif ev == "CommunityGoal":
            mp.note_goals(state, raw)
            changed = True
        elif ev in ("EngineerCraft", "UpgradeSuit", "UpgradeWeapon"):
            # Engineering done in the game moves the wishlists on (once per event, restarts included).
            said = mp.note_craft(state, raw) if ev == "EngineerCraft" else mp.note_upgrade(state, raw)
            if ev == "EngineerCraft":
                changed = mp.note_craft_figures(state, raw) or changed
                # The Ship Builder's ship as engineered now: the game writes no Loadout until the next ship change.
                changed = mp.apply_craft(state, raw) or changed
            changed = bool(said) or changed
            if said and not startup_replay:
                for line in said:
                    self.core.feed("ENGINEERING", line, severity="INFO")
        if ev in mp._SHIPYARD_NAMES:
            changed = mp.note_hull_name(state, raw) or changed
        if ev in mp.FLEET_EVENTS and ev != "Loadout":
            changed = mp.note_fleet(state, ev, raw) or changed
        if changed:
            # Read back at startup, readiness is noted without a toast for it.
            self._materials_changed(quiet=startup_replay)

    # -- the page ------------------------------------------------------------
    def _materials_here(self):
        position = self.core.position()
        return {"system": self.core.here()["system"], "coords": list(position) if position else None}

    _HISTORY_SCAN = 4   # 1: blueprint figures; 2: and the ship types you've flown; 3: and every ship you own; 4: and brokers you've used

    def _materials_learn_from_history(self, state):
        """Once per commander: read the journal history for blueprint figures and ship types from before 5.8.4."""
        if _int(state.get("history_scan")) >= self._HISTORY_SCAN or self._materials_learn_running:
            return
        folder = str(self.core.config.get("journal_path") or "")
        if not folder or not os.path.isdir(folder):
            return
        self._materials_learn_running = True
        from voidcompass.core.journal_files import list_journals

        def done(learned):
            self._materials_learn_running = False
            current = self._materials_state()
            current["history_scan"] = self._HISTORY_SCAN
            mp.merge_journal_history(current, learned)
            self._materials_changed(check=False)

        def work():
            try:
                learned = mp.scan_journal_history(list_journals(folder), self.core.commander()["fid"] or "")
            except Exception:
                logging.debug("Materials history scan failed", exc_info=True)
                learned = {}
            self.core.post(lambda: done(learned))

        threading.Thread(target=work, name="materials-figures", daemon=True).start()

    def _html_materials_workspace(self):
        state = self._materials_state()
        self._materials_learn_from_history(state)
        here = self._materials_here()
        wishes, routes = {}, {}
        for game in ("odyssey", "horizons"):
            summary = mp.summary(state, game)
            wishes[game] = {**mp.wishlist_index(state, game), "summary": summary}
            routes[game] = mp.engineer_route((summary or {}).get("items") or (), game, here["coords"], state.get("engineers"), state.get("pins"))
        locker = state.get("locker") or {}
        carrier = None
        try:
            shown = self.core.carrier()
            if shown:
                carrier = {"name": shown.get("name") or shown.get("callsign") or "", "orders": shown.get("trade_orders") or [],
                           "space_cargo": shown.get("space_cargo")}
        except Exception:
            carrier = None
        goals = sorted((state.get("goals") or {}).values(), key=lambda row: (row.get("complete", False), row.get("expiry") or ""))
        return {
            "here": here,
            "odyssey_game": self.core.odyssey(),
            "have": {"odyssey": mp.odyssey_have(state), "backpack": locker.get("backpack") or {},
                     "shiplocker": locker.get("shiplocker") or {}, "horizons": mp.horizons_have(state)},
            "locker_seen": locker.get("seen"),
            "progress": state.get("engineers") or {},
            "wishlists": wishes, "routes": routes,
            "loadouts": state.get("loadouts") or [], "suit_loadouts": list((state.get("suit_loadouts") or {}).values()),
            "ship_builds": state.get("ship_builds") or [], "ship_loadout": state.get("ship_loadout"),
            "cargo": self.core.ship()["cargo"][:200],
            "cargo_capacity": self.core.ship()["cargo_capacity"],
            "carrier": carrier, "goals": goals[:40],
            "nearest": self._materials_nearest_cache or {},
            "relevance": state.get("relevance") or {},
            "pins": state.get("pins") or [],
            "hge": mp.hge_summary(state, {row["symbol"]: row["missing"] for row in (wishes["horizons"]["summary"] or {}).get("materials") or ()
                                          if row["missing"]}),
            # 5.8.7: where raw materials are found, which states give which HGE material, and a search near you.
            "raw_sites": material_sites.raw_sites(here["coords"], [row["name"] for row in (wishes["horizons"]["summary"] or {}).get("materials") or ()
                                                                  if row["missing"]]),
            "hge_guide": material_sites.hge_guide(),
            "hge_search": self._materials_hge_search,
            "imported_build": state.get("imported_build"),
            # What your own rolls showed each blueprint grade does (for blueprints with no published figures).
            "learned_figures": mp.learned_figures(state),
            # The latest Loadout of each ship type you've flown, for hulls the builder's tables don't have yet, and the
            # figures for the newest hulls and their modules.
            "seen_hulls": state.get("seen_hulls") or {}, "ship_names": state.get("ship_names") or {}, "new_hulls": NEW_HULLS,
            "new_modules": _NEW_MODULES,
            # Every ship you own as its latest Loadout, the one you're in first.
            "fleet": mp.fleet_list(state),
            # What to do next, worked out from all of the above (NEXT RUN on both sides).
            "plan": {game: mp.next_steps(state, game, here["coords"], self._materials_nearest_cache,
                                         mp.hge_summary(state) if game == "horizons" else None) for game in ("odyssey", "horizons")},
            "options": self._materials_options(),
            "online": bool(self.core.feature("trading").online()) if self.core.feature("trading") is not None else False,
        }

    def _html_ship_builder_workspace(self):
        """The Ship Builder page (5.8.5): your ships, your builds and what the builder learns, without the wishlists."""
        state = self._materials_state()
        self._materials_learn_from_history(state)
        return {
            "ship_builds": state.get("ship_builds") or [], "ship_loadout": state.get("ship_loadout"),
            "fleet": mp.fleet_list(state), "seen_hulls": state.get("seen_hulls") or {}, "ship_names": state.get("ship_names") or {},
            "new_hulls": NEW_HULLS, "new_modules": _NEW_MODULES, "learned_figures": mp.learned_figures(state),
            "imported_build": state.get("imported_build"), "have": {"horizons": mp.horizons_have(state)},
            "options": self._materials_options(),
        }

    def _materials_data(self, name, query):
        """GET /api/data/materials-reference: the page's fixed tables."""
        if name == "materials-reference":
            return mp.reference()
        if name == "materials-summary":
            game = "horizons" if query.get("game") == "horizons" else "odyssey"
            return mp.summary(self._materials_state(), game, str(query.get("list") or "")[:16])
        if name == "materials-ship":
            # One of your ships, its whole latest Loadout (the one you're in: as engineered since).
            state = self._materials_state()
            ship_id = str(query.get("id") or "")
            now = state.get("ship_loadout") or {}
            if ship_id and str(now.get("ShipID")) == ship_id:
                return now
            return (state.get("fleet") or {}).get(ship_id) or {}
        return None

    HGE_RADII = (25, 50, 100)

    def _materials_hge_find(self, material, radius):
        """5.8.7: populated systems near you with a faction whose High Grade Emissions give this material (its state
        and allegiance), nearest first, from Spansh."""
        trading = self.core.feature("trading")
        if trading is None or material_sites.HGE_BY_NAME.get(str(material or "").casefold()) is None:
            return False
        here = self._materials_here()
        if not here["coords"]:
            return False
        radius = min(self.HGE_RADII, key=lambda value: abs(value - _int(radius, 50)))
        material = material_sites.HGE_BY_NAME[str(material).casefold()]["name"]
        self._materials_hge_search = {"material": material, "radius": radius, "system": here["system"], "waiting": True,
                                      "rows": [], "hint": material_sites.hge_hint(material)}

        def work():
            from voidcompass.services import spansh
            return spansh.populated_systems(here["coords"], radius, max_pages=12)

        def done(result, error):
            found = result or {}
            self._materials_hge_search = {"material": material, "radius": radius, "system": here["system"], "waiting": False,
                                          "rows": material_sites.hge_systems(found.get("results"), material),
                                          "searched": len(found.get("results") or ()), "complete": bool(found.get("complete", True)),
                                          "hint": material_sites.hge_hint(material), "error": str(error or "")[:200], "at": time.time()}
            self.core.publish(now=False)

        trading.task("materials-hge", work, lambda result, error: self.core.post(lambda: done(result, error)),
                     cache_key=("materials-hge", material, radius, here["system"], int(time.time() // NEAREST_TTL_S)))
        return True

    def _materials_nearest(self, kind):
        """Spansh's nearest material trader or technology broker, kept for ten minutes."""
        trading = self.core.feature("trading")
        if kind not in NEAREST or trading is None:
            return False
        from voidcompass.services import spansh
        here = self._materials_here()
        label, trader = NEAREST[kind]
        cache = self._materials_nearest_cache = self._materials_nearest_cache or {}
        cache[kind] = {"label": label, "waiting": True, "rows": (cache.get(kind) or {}).get("rows") or [],
                       "system": here["system"]}

        def work():
            if trader:
                return spansh.material_traders(here["system"], trader, size=5, coords=here["coords"])
            rows = spansh.service_stations(here["system"], "Technology Broker", size=5, coords=here["coords"], broker=BROKER_KIND.get(kind))
            if kind in BROKER_KIND and self._materials_state().get("brokers"):
                # Brokers Spansh can't type but you've used: the nearby ones, sorted in below.
                rows += spansh.service_stations(here["system"], "Technology Broker", size=25, coords=here["coords"])
            return rows

        def done(result, error):
            state = self._materials_state()
            rows, seen = [], set()
            for row in sorted(result or (), key=lambda row: row.get("distance") or 0):
                if row.get("carrier") or (row.get("station"), row.get("system")) in seen:
                    continue
                if not row.get("broker") and mp.broker_kind(state, row.get("market_id")):
                    row = {**row, "broker": mp.broker_kind(state, row.get("market_id")), "learned": True}
                if kind in BROKER_KIND and row.get("broker") != BROKER_KIND[kind]:
                    continue
                seen.add((row.get("station"), row.get("system")))
                rows.append(row)
            cache[kind] = {"label": label, "waiting": False, "rows": rows[:5],
                           "error": str(error or "")[:200], "system": here["system"], "at": time.time()}
            self.core.publish(now=False)

        trading.task("materials-nearest", work, lambda result, error: self.core.post(lambda: done(result, error)),
                           cache_key=("materials-nearest", kind, here["system"], int(time.time() // NEAREST_TTL_S)))
        return True

    def _html_materials_operation(self, operation, payload):
        state = self._materials_state()
        game = "horizons" if payload.get("game") == "horizons" else "odyssey"
        if operation.startswith("wish_") and operation not in ("wish_share", "wish_import", "wish_from_design"):
            done = mp.wishlist_operation(state, game, operation, payload)
            if done:
                self._materials_changed()
            return done
        if operation == "wish_share":
            chosen = mp.wishlist(state, game, str(payload.get("list_id") or "")[:16])
            if chosen is None:
                return False
            code = mp.share_code("wishlist", {"game": game, "name": chosen["name"], "items": chosen.get("items") or []})
            return self.core.copy(code, "wishlist code")
        if operation == "wish_import":
            data = mp.read_share_code(payload.get("code"))
            if not data or data.get("kind") != "wishlist":
                return False
            body = data.get("data") or {}
            game = "horizons" if body.get("game") == "horizons" else "odyssey"
            if not mp.wishlist_operation(state, game, "wish_new", {"name": body.get("name")}):
                return False
            mp.wishlist_operation(state, game, "wish_add", {"items": body.get("items") or []})
            self._materials_changed()
            return True
        if operation == "wish_from_design":
            design = next((row for row in state.get("loadouts") or () if row.get("id") == payload.get("design_id")), None)
            items = mp.design_wishlist_items(design) if design else []
            done = bool(items) and mp.wishlist_operation(state, "odyssey", "wish_add", {"items": items})
            if done:
                self._materials_changed()
            return done
        if operation == "design_save":
            design = mp.clean_design(payload.get("design"))
            rows = [row for row in state.get("loadouts") or () if row.get("id") != design["id"]]
            if len(rows) >= mp.LOADOUT_LIMIT:
                return False
            rows.append(design)
            state["loadouts"] = rows
            self._materials_changed(check=False)
            return True
        if operation == "design_delete":
            before = len(state.get("loadouts") or ())
            state["loadouts"] = [row for row in state.get("loadouts") or () if row.get("id") != payload.get("design_id")]
            if len(state["loadouts"]) != before:
                self._materials_changed(check=False)
                return True
            return False
        if operation == "build_save":
            build = payload.get("build")
            if not isinstance(build, dict) or len(json.dumps(build)) > BUILD_BYTES:
                return False
            build = {**build, "id": str(build.get("id") or mp._new_id())[:16], "name": str(build.get("name") or "Build")[:40],
                     "updated": time.time()}
            rows = [row for row in state.get("ship_builds") or () if row.get("id") != build["id"]]
            if len(rows) >= mp.BUILD_LIMIT:
                return False
            rows.append(build)
            state["ship_builds"] = rows
            self._materials_changed(check=False)
            return True
        if operation == "build_delete":
            before = len(state.get("ship_builds") or ())
            state["ship_builds"] = [row for row in state.get("ship_builds") or () if row.get("id") != payload.get("build_id")]
            if len(state["ship_builds"]) != before:
                self._materials_changed(check=False)
                return True
            return False
        if operation in ("share_design", "share_build"):
            rows = state.get("loadouts" if operation == "share_design" else "ship_builds") or ()
            row = next((r for r in rows if r.get("id") == payload.get("id")), None)
            if row is None:
                return False
            code = mp.build_code(row) if operation == "share_build" else mp.share_code("design", row)
            return self.core.copy(code, "share code")
        if operation == "import_code":
            data = mp.read_share_code(payload.get("code"))
            if not data:
                # A materials-helper link, an EDSY or Coriolis wishlist, SLEF, a Loadout or a build link.
                lists, _ = mp.read_import(payload.get("code"))
                added = False
                for game, name, items in lists:
                    if items and mp.wishlist_operation(state, game, "wish_new", {"name": name}):
                        added = mp.wishlist_operation(state, game, "wish_add", {"items": items}) or added
                if added:
                    self._materials_changed()
                return added
            if data.get("kind") == "pins":
                added = mp.import_pins(state, data.get("data"))
                if added:
                    self._materials_changed(check=False)
                return bool(added)
            if data.get("kind") not in ("design", "build", "wishlist"):
                return False
            if data["kind"] == "wishlist":
                return self._html_materials_operation("wish_import", {"code": payload.get("code")})
            body = dict(data.get("data") or {})
            body["id"] = mp._new_id()
            return self._html_materials_operation("design_save" if data["kind"] == "design" else "build_save",
                                                  {"design": body, "build": body})
        if operation in ("pin_add", "pin_remove", "pin_clear"):
            done = mp.pin_operation(state, operation, payload)
            if done:
                self._materials_changed(check=False)
            return done
        if operation == "share_pins":
            pins = state.get("pins") or []
            return bool(pins) and self.core.copy(mp.share_code("pins", [{k: p[k] for k in ("module", "name", "engineer")} for p in pins]), "pins code")
        if operation == "relevance_set":
            done = mp.set_relevance(state, payload.get("symbol"), str(payload.get("value") or "auto"))
            if done:
                self._materials_changed(check=False)
            return done
        if operation == "hge_forget":
            before = len(state.get("hge") or ())
            state["hge"] = [row for row in state.get("hge") or () if row.get("id") != payload.get("visit_id")]
            if len(state["hge"]) != before:
                self._materials_changed(check=False)
                return True
            return False
        if operation == "build_import":
            _, build = mp.read_import(payload.get("code"))
            if not build:
                return False
            state["imported_build"] = {"at": time.time(), "loadout": build}
            self._materials_changed(check=False)
            return True
        if operation == "copy_text":
            text = str(payload.get("text") or "")[:20000]
            return bool(text) and self.core.copy(text, str(payload.get("label") or "text")[:40])
        if operation == "nearest":
            return self._materials_nearest(str(payload.get("kind") or ""))
        if operation == "hge_find":
            return self._materials_hge_find(str(payload.get("material") or ""), payload.get("radius"))
        if operation == "goal_forget":
            goals = state.get("goals") or {}
            if goals.pop(str(payload.get("goal_id") or ""), None) is not None:
                self._materials_changed(check=False)
                return True
            return False
        return False

    # -- the Local API --------------------------------------------------------
    def api_materials(self):
        state = self._materials_state()
        here = self._materials_here()
        out = {"odyssey": {"have": mp.odyssey_have(state)}, "horizons": {"have": mp.horizons_have(state)},
               "engineers": state.get("engineers") or {}}
        for game in ("odyssey", "horizons"):
            summary = mp.summary(state, game)
            out[game]["wishlist"] = summary
            out[game]["route"] = mp.engineer_route((summary or {}).get("items") or (), game, here["coords"], state.get("engineers"), state.get("pins"))
        out["horizons"]["high_grade_emissions"] = mp.hge_summary(state)
        # 5.8.7: known raw material sites (nearest first) and which faction states give each HGE material.
        out["horizons"]["raw_sites"] = material_sites.raw_sites(here["coords"])
        out["horizons"]["hge_guide"] = material_sites.hge_guide()
        return out

