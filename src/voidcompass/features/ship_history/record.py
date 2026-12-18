"""Every ship's life, from the journal (5.8.7): one reader for live play, the
startup catch-up and the history import, so all three agree.

A ship is known by its ShipID (one commander's). What it keeps: who it is (its
type, every name it has had, where it was bought and sold), its odometer and
trip meters, its time in the seat, what it earned, the firsts made from it,
kill marks, scars (rebuys, repairs, the hull's lowest point), places (docks,
landings, landmarks) and a short dated timeline.

Events are read once: the ledger keeps the newest journal timestamp it has
read (and how many events at that second), and skips anything older, so the
catch-up and the history import can overlap with live play safely.

``observe`` returns the moments worth a word from the crew: (kind, fields).
"""
from __future__ import annotations

from datetime import datetime, timezone
import math

from voidcompass.core.discovery import beacon_read, footfall_open, new_ground, our_first, unclaimed
from voidcompass.core.ship_names import ship_name
from voidcompass.mining.tonnes import refined

# Light years and jumps worth a word (each once per ship).
LY_MILESTONES = (1_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000)
JUMP_MILESTONES = (100, 500, 1_000, 5_000, 10_000, 25_000)
LANDMARKS = {"sagittarius a*": "Sagittarius A*", "colonia": "Colonia", "beagle point": "Beagle Point"}
TIMELINE_MAX = 80
SCANS_KEPT = 4000             # bodies remembered for mapping and footfalls (and not counting a first twice)
G = 9.80665
# A death you came back from without losing the ship (on foot, a crew seat, recovered).
KEPT_SHIP = frozenset(("rebuy", "rejoin", "handin", "recover"))


def epoch(stamp):
    try:
        return datetime.fromisoformat(str(stamp).replace("Z", "+00:00")).timestamp()
    except (TypeError, ValueError):
        return None


def _int(value, default=0):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def _num(value, default=0.0):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return number if math.isfinite(number) else default


def is_ship(symbol):
    """A ship of one's own (not a suit, an SRV or the Nomad (lander01), the Rhino (mev_rhino), a fighter or a taxi)."""
    text = str(symbol or "").casefold()
    if not text:
        return False
    return not any(part in text for part in ("suit", "srv", "testbuggy", "buggy", "lander", "mev_", "fighter", "taxi", "_npc"))


def fresh_ship(ship_id, symbol=""):
    return {
        "id": str(ship_id), "ship": str(symbol or "").casefold(), "type": ship_name(symbol) if symbol else "",
        "names": [], "ident": "", "first_seen": None, "last_seen": None, "bought": None, "gone": None,
        "ly": 0.0, "jumps": 0, "boosted": 0, "carried_ly": 0.0, "furthest": None, "seconds": 0.0,
        "trips": {"A": {"ly": 0.0, "jumps": 0, "since": None}, "B": {"ly": 0.0, "jumps": 0, "since": None}},
        "earned": {"exploration": 0, "exobiology": 0, "trade": 0, "mining": 0, "bounties": 0, "bonds": 0, "missions": 0},
        "mined_t": 0,
        "firsts": {"discovered": 0, "mapped": 0, "footfalls": 0},
        "kills": {"bounties": 0, "bonds": 0, "commanders": 0},
        "interdictions": {"escaped": 0, "submitted": 0, "lost": 0},
        "rebuys": 0, "rebuy_cost": 0, "repairs_cost": 0, "fuel_bought_t": 0.0, "fuel_scooped_t": 0.0,
        "lowest_hull": None, "shields_lost": 0, "docked": 0, "landings": 0, "heaviest_landing": None,
        "landmarks": {}, "refits": 0, "engineered": 0, "synthesis": 0, "transfers": 0,
        "said": [], "timeline": [],
    }


def fresh_state():
    return {"ships": {}, "current": None, "mark": ["", 0], "seat_since": None, "last_at": None, "aboard": True,
            "pos": None, "system": "", "station": "", "pending_buy": None, "died": None, "by_hold": True}


def display_name(ship):
    """"the Dawn Treader", or "your Krait Mk II" for a ship you never named."""
    name = (ship.get("names") or [""])[-1]
    return f"the {name}" if name else f"your {ship.get('type') or 'ship'}"


def _when(at):
    return datetime.fromtimestamp(at, timezone.utc).strftime("%d %b %Y").lstrip("0") if at else ""


def _ly(value):
    return f"{value:,.0f} light years" if value >= 10 else f"{value:.1f} light years"


class ShipLedger:
    """One commander's ships. ``state`` is plain data (saved as JSON)."""

    def __init__(self, state=None, firsts=our_first, ground=new_ground):
        self.state = state if isinstance(state, dict) and "ships" in state else fresh_state()
        self.state.setdefault("by_hold", not self.state["ships"])       # before 6.0.1 mined tonnes were Elite's refining events
        for key, value in fresh_state().items():
            self.state.setdefault(key, value)
        # A hull the name table didn't know when she was first seen (the Copperhead was "mediumsmuggler01")
        # goes by her name once it does.
        for ship in self.state["ships"].values():
            if ship.get("ship"):
                ship["type"] = ship_name(ship["ship"])
        # How a Scan or a step outside counts as yours: live play asks EDSM and your walked bodies too;
        # the history import can't (it reads the journal's own tags).
        self.firsts = firsts
        self.ground = ground
        self.scans = {}
        self._pass = ["", 0]
        self._before = None

    # -- reading once ---------------------------------------------------------------------
    def fresh(self, raw):
        """True (and remembered) when this event is newer than anything read before. The mark is the
        newest second read and how many events of that second; a pass counts that second's events again
        from one, so the ones already read are skipped and the rest are read."""
        stamp = str(raw.get("timestamp") or "")
        if not stamp:
            return True
        mark = self.state["mark"]
        if stamp < mark[0]:
            return False
        if stamp != self._pass[0]:
            self._pass = [stamp, 0]
        self._pass[1] += 1
        if stamp == mark[0]:
            if self._pass[1] <= mark[1]:
                return False
            mark[1] = self._pass[1]
            return True
        self.state["mark"] = [stamp, self._pass[1]]
        return True

    def rewind(self):
        """Before reading the journal again from older events (the history import, a restart)."""
        self._pass = ["", 0]

    # -- the ships ------------------------------------------------------------------------
    def ship(self, ship_id, symbol="", new=False):
        """The ship with this ID (made if new). The game gives a sold or lost ship's ID to the next one
        bought, so a new ship (or another type) under a known ID puts the old one's story aside first."""
        if ship_id in (None, ""):
            return None
        key = str(ship_id)
        kind = str(symbol or "").casefold() if is_ship(symbol) else ""
        ship = self.state["ships"].get(key)
        if ship is not None and ((new and ship.get("gone")) or (kind and ship.get("ship") and ship["ship"] != kind)):
            self._retire(key)
            ship = None
        if ship is None:
            ship = self.state["ships"][key] = fresh_ship(key, kind)
        elif kind and not ship.get("type"):
            ship.update(ship=kind, type=ship_name(symbol))
        return ship

    def _retire(self, key):
        """Keep a ship's story under a key of its own, freeing its ID for the ship that has it now."""
        ships = self.state["ships"]
        old = ships.pop(key)
        if not old.get("gone"):
            old["gone"] = {"at": old.get("last_seen"), "how": "unknown", "price": 0, "station": "", "system": ""}
        stamp = int((old.get("gone") or {}).get("at") or old.get("last_seen") or 0)
        archived, count = f"{key}-{stamp}", 1
        while archived in ships:
            count += 1
            archived = f"{key}-{stamp}-{count}"
        old["id"] = archived
        ships[archived] = old
        if str(self.state.get("current")) == key:
            self.state["current"] = None
            self.state["seat_since"] = None

    def current(self):
        key = self.state.get("current")
        return self.state["ships"].get(str(key)) if key is not None else None

    def _flying(self):
        """The ship you're in, while you're in it (not on foot, in the SRV, a taxi or someone's crew)."""
        return self.current() if self.state.get("aboard") else None

    def _note(self, ship, at, kind, text):
        timeline = ship["timeline"]
        timeline.append({"at": at, "kind": kind, "text": text})
        del timeline[:-TIMELINE_MAX]

    def _board(self, ship_id, symbol, at, name="", ident=""):
        if not is_ship(symbol):
            return None
        self._leave(at)
        ship = self.ship(ship_id, symbol)
        gone = ship.get("gone")
        if gone and gone.get("how") == "lost":
            # Flying again: it wasn't lost after all (a death the journal told us too little about).
            ship["gone"] = None
            ship["timeline"] = [entry for entry in ship["timeline"] if not (entry["kind"] == "lost" and entry["at"] == gone.get("at"))]
        elif gone:
            self._retire(ship["id"])
            ship = self.ship(ship_id, symbol)
        self.state["current"] = ship["id"]
        self.state["aboard"] = True
        self.state["seat_since"] = at
        ship["first_seen"] = ship["first_seen"] or at
        if name and (not ship["names"] or ship["names"][-1] != name):
            ship["names"].append(name)
        if ident:
            ship["ident"] = ident
        return ship

    def _leave(self, at):
        since = self.state.get("seat_since")
        ship = self.current()
        if since is not None and ship is not None and at is not None and at >= since:
            ship["seconds"] += at - since
        self.state["seat_since"] = None

    # -- the journal ----------------------------------------------------------------------
    def observe(self, raw):
        """Read one journal event; returns the crew's moments [(kind, fields)]."""
        if not isinstance(raw, dict) or not self.fresh(raw):
            return []
        event = raw.get("event")
        at = epoch(raw.get("timestamp"))
        self._before = self.state.get("last_at")
        if at is not None:
            self.state["last_at"] = at
        for row in refined(raw):
            if not row["srv"] and self.current() is not None:
                self.current()["mined_t"] = max(0, self.current()["mined_t"] + row["t"])
        handler = getattr(self, f"_on_{event}", None)
        moments = handler(raw, at) if callable(handler) else None
        ship = self.current()
        if ship is not None and at is not None:
            ship["last_seen"] = max(ship["last_seen"] or at, at)
        return moments or []

    def _on_Commander(self, raw, at):
        # The last session's seat ends where its journal did (a crash writes no Shutdown, and nor does closing Void
        # Compass first). This comes before LoadGame, so it's this one that still knows when that was.
        self._leave(self._before)
        return None

    def _on_LoadGame(self, raw, at):
        self._leave(self._before)
        self.state["died"] = None
        self.state["aboard"] = is_ship(raw.get("Ship"))       # or on foot, or in the SRV
        if self.state["aboard"] and raw.get("ShipID") is not None:
            self._board(raw.get("ShipID"), raw.get("Ship"), at, raw.get("ShipName") or "", raw.get("ShipIdent") or "")
        return None

    def _on_Music(self, raw, at):
        if str(raw.get("MusicTrack") or "") == "MainMenu":
            self._leave(at)
        return None

    def _on_Loadout(self, raw, at):
        ship = self.ship(raw.get("ShipID"), raw.get("Ship")) if is_ship(raw.get("Ship")) else None
        if ship is None:
            return None
        if str(self.state.get("current")) != ship["id"] or ship.get("gone"):
            ship = self._board(ship["id"], raw.get("Ship"), at)
        name = str(raw.get("ShipName") or "").strip()
        if name and (not ship["names"] or ship["names"][-1] != name):
            ship["names"].append(name)
        if raw.get("ShipIdent"):
            ship["ident"] = str(raw.get("ShipIdent"))
        ship["first_seen"] = ship["first_seen"] or at
        return None

    def _on_ShipyardBuy(self, raw, at):
        self.state["pending_buy"] = {"price": _int(raw.get("ShipPrice")), "at": at, "station": self.state.get("station", ""),
                                     "system": self.state.get("system", ""), "ship": str(raw.get("ShipType") or "")}
        return self._sold_old(raw, at)

    def _sold_old(self, raw, at):
        """Buying or swapping to another ship can sell the one you were in."""
        if raw.get("SellShipID") is None:
            return None
        return self._gone(raw.get("SellShipID"), at, "sold", _int(raw.get("SellPrice")))

    def _on_ShipyardNew(self, raw, at):
        ship = self.ship(raw.get("NewShipID"), raw.get("ShipType"), new=True)
        if ship is None:
            return None
        bought = self.state.get("pending_buy") or {}
        ship["bought"] = {"at": at, "price": _int(bought.get("price")), "station": bought.get("station", ""),
                          "system": bought.get("system", "")}
        self.state["pending_buy"] = None
        where = ship["bought"]["station"] or ship["bought"]["system"]
        self._note(ship, at, "bought", f"Bought{' at ' + where if where else ''}, {ship['bought']['price']:,} CR")
        self._board(ship["id"], raw.get("ShipType"), at)
        return None

    def _on_ShipyardSwap(self, raw, at):
        moments = self._sold_old(raw, at)
        self._board(raw.get("ShipID"), raw.get("ShipType"), at)
        return moments

    def _gone(self, ship_id, at, how, price=0):
        ship = self.state["ships"].get(str(ship_id))
        if ship is None or ship.get("gone"):
            return None
        if str(self.state.get("current")) == ship["id"]:
            self._leave(at)
        ship["gone"] = {"at": at, "how": how, "price": price, "station": self.state.get("station", ""),
                        "system": self.state.get("system", "")}
        self._note(ship, at, how, {"sold": f"Sold for {price:,} CR", "lost": "Lost"}.get(how, how.title()))
        return [("ship_lost" if how == "lost" else "ship_farewell", self.figures(ship))]

    def _on_ShipyardSell(self, raw, at):
        return self._gone(raw.get("SellShipID"), at, "sold", _int(raw.get("ShipPrice")))

    def _on_SellShipOnRebuy(self, raw, at):
        return self._gone(raw.get("SellShipId", raw.get("SellShipID")), at, "sold", _int(raw.get("ShipPrice")))

    def _on_ShipyardTransfer(self, raw, at):
        ship = self.state["ships"].get(str(raw.get("ShipID")))
        if ship is not None:
            ship["transfers"] += 1
        return None

    def _on_SetUserShipName(self, raw, at):
        if not is_ship(raw.get("Ship")):
            return None             # the SRV, the Nomad and the Rhino take names too
        ship = self.ship(raw.get("ShipID"), raw.get("Ship"))
        if ship is None:
            return None
        name = str(raw.get("UserShipName") or "").strip()
        if name and (not ship["names"] or ship["names"][-1] != name):
            if ship["names"]:
                self._note(ship, at, "renamed", f"Renamed {name}")
            ship["names"].append(name)
        if raw.get("UserShipId"):
            ship["ident"] = str(raw.get("UserShipId"))
        return None

    # coming and going
    def _on_Shutdown(self, raw, at):
        self._leave(at)
        return None

    def _on_Disembark(self, raw, at):
        if raw.get("SRV"):
            return None
        self._leave(at)
        self.state["aboard"] = False
        ship = self.current()
        if ship is not None and raw.get("OnPlanet") and self.ground(raw):
            seen = self.scans.get(raw.get("Body") or "", {})
            if seen.get("footfall_open") and not seen.get("walked"):
                seen["walked"] = True
                ship["firsts"]["footfalls"] += 1
        return None

    def _on_Embark(self, raw, at):
        if raw.get("SRV") or raw.get("Taxi") or raw.get("Multicrew"):
            self.state["aboard"] = False
            return None
        ship = self.state["ships"].get(str(raw.get("ID")))
        if ship is not None and not ship.get("gone"):
            self.state["current"] = ship["id"]
        self.state["aboard"] = True
        self.state["seat_since"] = at
        return None

    def _on_LaunchSRV(self, raw, at):
        if raw.get("PlayerControlled", True):
            self._leave(at)
            self.state["aboard"] = False
        return None

    def _on_DockSRV(self, raw, at):
        self.state["aboard"] = True
        self.state["seat_since"] = at
        return None

    # travel
    def _arrive(self, raw):
        self.state["system"] = str(raw.get("StarSystem") or self.state.get("system") or "")
        pos = raw.get("StarPos")
        if isinstance(pos, (list, tuple)) and len(pos) >= 3:
            self.state["pos"] = [_num(pos[0]), _num(pos[1]), _num(pos[2])]

    def _on_Location(self, raw, at):
        self._arrive(raw)
        self.state["station"] = str(raw.get("StationName") or "") if raw.get("Docked") else ""
        return None

    def _on_CarrierJump(self, raw, at):
        before = self.state.get("pos")
        self._arrive(raw)
        ship = self.current()
        if ship is not None and before and self.state.get("pos"):
            ship["carried_ly"] += math.dist(before, self.state["pos"])
        return None

    def _on_FSDJump(self, raw, at):
        self._arrive(raw)
        self.state["station"] = ""
        ship = self._flying()
        if ship is None or raw.get("Taxi") or raw.get("Multicrew"):
            return None
        moments = []
        before_ly, before_jumps = ship["ly"], ship["jumps"]
        distance = _num(raw.get("JumpDist"))
        ship["ly"] += distance
        ship["jumps"] += 1
        if _int(raw.get("BoostUsed")):
            ship["boosted"] += 1
        for meter in ship["trips"].values():
            meter["ly"] += distance
            meter["jumps"] += 1
        if ship["jumps"] == 1:
            self._note(ship, at, "first_jump", f"First jump: {self.state['system']}")
        pos = self.state.get("pos")
        if pos:
            from_sol = math.dist(pos, (0.0, 0.0, 0.0))
            if not ship["furthest"] or from_sol > ship["furthest"]["ly"]:
                ship["furthest"] = {"ly": round(from_sol, 1), "system": self.state["system"], "at": at}
        landmark = LANDMARKS.get(self.state["system"].casefold())
        if landmark and landmark not in ship["landmarks"]:
            ship["landmarks"][landmark] = at
            self._note(ship, at, "landmark", f"Reached {landmark}")
            moments.append(("ship_milestone", {**self.figures(ship), "what": f"reached {landmark}"}))
        for mark in LY_MILESTONES:
            if before_ly < mark <= ship["ly"] and f"ly{mark}" not in ship["said"]:
                ship["said"].append(f"ly{mark}")
                self._note(ship, at, "milestone", f"{mark:,} light years")
                moments.append(("ship_milestone", {**self.figures(ship), "what": f"{mark:,} light years"}))
        for mark in JUMP_MILESTONES:
            if before_jumps < mark <= ship["jumps"] and f"jumps{mark}" not in ship["said"]:
                ship["said"].append(f"jumps{mark}")
                self._note(ship, at, "milestone", f"{mark:,} jumps")
                moments.append(("ship_milestone", {**self.figures(ship), "what": f"{mark:,} jumps"}))
        return moments[-1:]            # one word a jump, the biggest news

    def _on_Docked(self, raw, at):
        self.state["station"] = str(raw.get("StationName") or "")
        self.state["system"] = str(raw.get("StarSystem") or self.state.get("system") or "")
        ship = self._flying()
        if ship is not None and not raw.get("Taxi") and not raw.get("Multicrew"):
            ship["docked"] += 1
        return None

    def _on_Undocked(self, raw, at):
        self.state["station"] = ""
        return None

    def _on_Touchdown(self, raw, at):
        ship = self._flying()
        if ship is None or not raw.get("PlayerControlled", True) or raw.get("Taxi") or raw.get("Multicrew"):
            return None
        ship["landings"] += 1
        gravity = self.scans.get(raw.get("Body") or "", {}).get("g")
        if gravity and (not ship["heaviest_landing"] or gravity > ship["heaviest_landing"]["g"]):
            ship["heaviest_landing"] = {"g": round(gravity, 2), "body": str(raw.get("Body") or ""), "at": at}
        return None

    # discoveries
    def _on_Scan(self, raw, at):
        body = str(raw.get("BodyName") or "")
        if not body or beacon_read(raw):
            return None
        seen = self.scans.get(body)
        if seen is None:
            seen = self.scans[body] = {}
            if len(self.scans) > SCANS_KEPT:
                for old in list(self.scans)[: len(self.scans) - SCANS_KEPT]:
                    del self.scans[old]
        gravity = _num(raw.get("SurfaceGravity"), 0.0)
        if gravity:
            seen["g"] = gravity / G
        seen["map_open"] = raw.get("WasMapped") is False
        seen["footfall_open"] = footfall_open(raw)
        ship = self._flying()
        if ship is not None and not seen.get("discovered") and unclaimed(raw) and self.firsts(raw):
            seen["discovered"] = True
            ship["firsts"]["discovered"] += 1
            if ship["firsts"]["discovered"] == 1:
                self._note(ship, at, "first_discovery", f"First discovery: {body}")
        return None

    def _on_SAAScanComplete(self, raw, at):
        ship = self._flying()
        seen = self.scans.get(str(raw.get("BodyName") or ""), {})
        if ship is not None and seen.get("map_open") and not seen.get("mapped"):
            seen["mapped"] = True
            ship["firsts"]["mapped"] += 1
        return None

    # money
    def _earn(self, kind, amount):
        ship = self.current()
        if ship is not None and amount:
            ship["earned"][kind] = ship["earned"].get(kind, 0) + int(amount)

    def _on_SellExplorationData(self, raw, at):
        self._earn("exploration", _int(raw.get("TotalEarnings")) or _int(raw.get("BaseValue")) + _int(raw.get("Bonus")))
        return None

    def _on_MultiSellExplorationData(self, raw, at):
        self._earn("exploration", _int(raw.get("TotalEarnings")) or _int(raw.get("BaseValue")) + _int(raw.get("Bonus")))
        return None

    def _on_SellOrganicData(self, raw, at):
        self._earn("exobiology", sum(_int(row.get("Value")) + _int(row.get("Bonus")) for row in raw.get("BioData") or () if isinstance(row, dict)))
        return None

    def _on_MarketSell(self, raw, at):
        count = _int(raw.get("Count"))
        if not _int(raw.get("AvgPricePaid")):
            # Nothing paid for it: mined (or found), unless it's stolen.
            if not raw.get("StolenGoods") and not raw.get("BlackMarket"):
                self._earn("mining", _int(raw.get("TotalSale")))
            return None
        profit = _int(raw.get("TotalSale")) - _int(raw.get("AvgPricePaid")) * count
        if profit > 0:
            self._earn("trade", profit)
        return None

    def _on_MissionCompleted(self, raw, at):
        self._earn("missions", _int(raw.get("Reward")))
        return None

    # combat
    def _on_Bounty(self, raw, at):
        ship = self._flying()
        if ship is not None:
            ship["kills"]["bounties"] += 1
            ship["earned"]["bounties"] += _int(raw.get("TotalReward", raw.get("Reward")))
        return None

    def _on_FactionKillBond(self, raw, at):
        ship = self._flying()
        if ship is not None:
            ship["kills"]["bonds"] += 1
            ship["earned"]["bonds"] += _int(raw.get("Reward"))
        return None

    def _on_PVPKill(self, raw, at):
        ship = self._flying()
        if ship is not None:
            ship["kills"]["commanders"] += 1
        return None

    def _on_Interdicted(self, raw, at):
        ship = self._flying()
        if ship is not None:
            ship["interdictions"]["submitted" if raw.get("Submitted") else "lost"] += 1
        return None

    def _on_EscapeInterdiction(self, raw, at):
        ship = self._flying()
        if ship is not None:
            ship["interdictions"]["escaped"] += 1
        return None

    def _on_HullDamage(self, raw, at):
        ship = self._flying()
        if ship is None or raw.get("Fighter") or raw.get("PlayerPilot") is False:
            return None
        health = _num(raw.get("Health"), 1.0)
        if not ship["lowest_hull"] or health < ship["lowest_hull"]["value"]:
            ship["lowest_hull"] = {"value": round(health, 3), "at": at, "system": self.state.get("system", "")}
        return None

    def _on_ShieldState(self, raw, at):
        ship = self._flying()
        if ship is not None and raw.get("ShieldsUp") is False:
            ship["shields_lost"] += 1
        return None

    def _on_Died(self, raw, at):
        ship = self._flying()           # dying on foot or in the SRV costs the ship nothing
        self._leave(at)
        self.state["died"] = ship["id"] if ship is not None else None
        if ship is not None:
            ship["lowest_hull"] = {"value": 0.0, "at": at, "system": self.state.get("system", "")}
        return None

    def _on_Resurrect(self, raw, at):
        ship = self.state["ships"].get(str(self.state.get("died")))
        self.state["died"] = None
        if ship is None:
            return None
        option = str(raw.get("Option") or "").casefold()
        if raw.get("Bankrupt") or option not in KEPT_SHIP:
            return self._gone(ship["id"], at, "lost")
        self.state["current"], self.state["aboard"], self.state["seat_since"] = ship["id"], True, at
        if option != "rebuy":
            return None
        first = ship["rebuys"] == 0
        ship["rebuys"] += 1
        ship["rebuy_cost"] += _int(raw.get("Cost"))
        cost = _int(raw.get("Cost"))
        self._note(ship, at, "rebuy", f"Rebuy, {cost:,} CR" if cost else "Rebuy, free")
        return [("ship_milestone", {**self.figures(ship), "what": "survived its first rebuy"})] if first else None

    # upkeep
    def _on_RepairAll(self, raw, at):
        ship = self.current()
        if ship is not None:
            ship["repairs_cost"] += _int(raw.get("Cost"))
        return None

    _on_Repair = _on_RepairAll

    def _on_RefuelAll(self, raw, at):
        ship = self.current()
        if ship is not None:
            ship["fuel_bought_t"] += _num(raw.get("Amount"))
        return None

    _on_RefuelPartial = _on_RefuelAll

    def _on_FuelScoop(self, raw, at):
        ship = self._flying()
        if ship is not None:
            ship["fuel_scooped_t"] += _num(raw.get("Scooped"))
        return None

    def _on_ModuleBuy(self, raw, at):
        ship = self.state["ships"].get(str(raw.get("ShipID"))) or self.current()
        if ship is not None:
            ship["refits"] += 1
        return None

    def _on_EngineerCraft(self, raw, at):
        ship = self.current()
        if ship is not None:
            ship["engineered"] += 1
        return None

    def _on_Synthesis(self, raw, at):
        ship = self.current()
        if ship is not None:
            ship["synthesis"] += 1
        return None

    # -- what's shown ---------------------------------------------------------------------
    def figures(self, ship):
        """The fields a crew line can quote."""
        bought = (ship.get("bought") or {}).get("at") or ship.get("first_seen")
        name = display_name(ship)
        return {"ship": name, "Ship": name[:1].upper() + name[1:], "type": ship.get("type") or "ship", "ly": _ly(ship["ly"]),
                "jumps": f"{ship['jumps']:,}", "since": _when(bought), "years": _years(bought, ship)}

    def anniversary(self, now):
        """The current ship's years since it was bought, on that day (else None)."""
        ship = self.current()
        bought = ((ship or {}).get("bought") or {}).get("at")
        if not bought or (ship or {}).get("gone"):
            return None
        then, today = datetime.fromtimestamp(bought), datetime.fromtimestamp(now)
        years = today.year - then.year
        if years < 1 or (today.month, today.day) != (then.month, then.day) or f"year{years}" in ship["said"]:
            return None
        ship["said"].append(f"year{years}")
        self._note(ship, now, "anniversary", f"{years} year{'s' if years != 1 else ''} since she was bought")
        return ("ship_milestone", {**self.figures(ship), "what": f"{years} year{'s' if years != 1 else ''} since you bought her"})

    def reset_trip(self, ship_id, meter, now):
        ship = self.state["ships"].get(str(ship_id))
        if ship is None or meter not in ship["trips"]:
            return False
        ship["trips"][meter] = {"ly": 0.0, "jumps": 0, "since": now}
        return True


def _years(start, ship):
    if not start:
        return ""
    end = (ship.get("gone") or {}).get("at") or ship.get("last_seen") or start
    years = (end - start) / (365.25 * 86400)
    if years >= 1:
        return f"{years:.0f} year{'s' if round(years) != 1 else ''}" if years >= 1.5 else "a year"
    months = years * 12
    return f"{max(1, round(months))} month{'s' if round(months) != 1 else ''}" if months >= 1 else "a few days"
