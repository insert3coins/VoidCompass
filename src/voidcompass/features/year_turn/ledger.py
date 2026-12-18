"""A commander's years in the black, from the journal: what each game year held (5.9.1, The Turn of the Year).

Game time is UTC, 1286 years on: 3312 is 2026. Every event counts for the year its timestamp falls in. Each event is
read once (the mark, as Ship Biographies keeps it), live or from the history. Firsts go by the journal's own tags,
as the history import can't ask EDSM. ``state`` is plain data, saved as JSON.
"""
from __future__ import annotations

from datetime import datetime, timezone
import math

from voidcompass.core.discovery import beacon_read, footfall_open, new_ground, our_first, unclaimed
from voidcompass.core.ship_names import ship_name
from voidcompass.mining.tonnes import refined

YEAR_OFFSET = 1286
G = 9.80665
SCANS_KEPT = 4000
GAP_S = 20 * 60           # a longer gap between two events is time away, not play
NAMES_KEPT = 400
RARE = {"earthlike body": "an Earth-like world", "water world": "a water world", "ammonia world": "an ammonia world"}
EARNED = ("exploration", "exobiology", "trade", "mining", "bounties", "bonds", "missions")

# The events read (the rest of a journal is skipped). Music and a few frequent ones only keep time.
WANTED = frozenset((
    "LoadGame", "Commander", "Shutdown", "Music", "FSDJump", "CarrierJump", "Location", "Docked", "Undocked",
    "Touchdown", "Liftoff", "Disembark", "Embark", "Scan", "SAAScanComplete", "FSSDiscoveryScan", "CodexEntry",
    "ScanOrganic", "SellOrganicData", "SellExplorationData", "MultiSellExplorationData", "MarketSell", "MarketBuy",
    "MissionCompleted", "MissionAccepted", "RedeemVoucher", "Bounty", "FactionKillBond", "PVPKill", "Died", "Resurrect",
    "ShipyardBuy", "ShipyardNew", "EngineerCraft", "MiningRefined", "Cargo", "PowerplayMerits", "Screenshot",
    "CommitCrime",
    "CrimeBountyPayoff", "FuelScoop", "SupercruiseEntry", "SupercruiseExit", "ApproachBody", "LeaveBody",
    "ReceiveText", "FSSSignalDiscovered", "NavRoute", "StartJump"))


def epoch(stamp):
    try:
        return datetime.fromisoformat(str(stamp).replace("Z", "+00:00")).timestamp()
    except (TypeError, ValueError):
        return None


def game_year(stamp):
    """The game year an ISO timestamp falls in (2026 → 3312), or None."""
    try:
        return datetime.fromisoformat(str(stamp).replace("Z", "+00:00")).astimezone(timezone.utc).year + YEAR_OFFSET
    except (TypeError, ValueError):
        return None


def year_now(now=None):
    moment = datetime.fromtimestamp(now, timezone.utc) if now is not None else datetime.now(timezone.utc)
    return moment.year + YEAR_OFFSET


def turn_at(year):
    """When this game year begins, as unix time (3313 → 2027-01-01 00:00Z)."""
    return datetime(int(year) - YEAR_OFFSET, 1, 1, tzinfo=timezone.utc).timestamp()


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


def _text(raw, *keys):
    for key in keys:
        value = str((raw or {}).get(key) or "").strip()
        if value and not value.startswith("$"):
            return value
    return ""


def fresh_year():
    return {
        "jumps": 0, "ly": 0.0, "longest": {"ly": 0.0, "system": ""}, "furthest": {"ly": 0.0, "system": ""},
        "regions": {}, "firsts": {"discovered": 0, "mapped": 0, "footfalls": 0}, "rare": [],
        "codex": 0, "codex_names": [], "species": 0, "species_names": [],
        "earned": dict.fromkeys(EARNED, 0), "payday": {"cr": 0, "what": "", "where": ""},
        "kills": 0, "thargoids": 0, "deaths": 0, "killer": "", "rebuys": 0, "ships_bought": [],
        "engineering": 0, "mined": 0, "missions": 0, "merits": 0, "postcards": 0, "crimes": 0, "payoffs": 0,
        "docked": 0, "landings": 0, "heaviest": {"g": 0.0, "body": ""}, "scooped": 0.0,
        "seconds": 0.0, "sessions": 0, "months": {}, "first_at": "", "last_at": "",
    }


def fresh_state():
    return {"years": {}, "mark": ["", 0], "last_at": None, "station": "", "system": "", "pos": None, "by_hold": True}


class YearLedger:
    """One commander's years. ``state`` is plain data (saved as JSON)."""

    def __init__(self, state=None, firsts=our_first, ground=new_ground):
        self.state = state if isinstance(state, dict) and "years" in state else fresh_state()
        self.state.setdefault("by_hold", not self.state["years"])       # before 6.0.1 mined tonnes were Elite's refining events
        for key, value in fresh_state().items():
            self.state.setdefault(key, value)
        # Live play may ask more of a first (EDSM, your walked bodies); the history goes by the journal's tags.
        self.firsts = firsts
        self.ground = ground
        self.scans = {}
        self._pass = ["", 0]

    # -- reading once ---------------------------------------------------------------------
    def fresh(self, raw):
        """True (and remembered) when this event is newer than anything read before (as ShipLedger.fresh)."""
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
        self._pass = ["", 0]

    def year(self, number):
        """One year's facts (made if new). Older saves gain the facts added since."""
        row = self.state["years"].setdefault(str(int(number)), fresh_year())
        for key, value in fresh_year().items():
            row.setdefault(key, value)
        return row

    def has(self, number):
        return str(int(number)) in self.state["years"]

    # -- the journal ----------------------------------------------------------------------
    def observe(self, raw):
        """Read one journal event (once). Returns the year it counted for, or None."""
        if not isinstance(raw, dict) or not self.fresh(raw):
            return None
        stamp = str(raw.get("timestamp") or "")
        number = game_year(stamp)
        if number is None:
            return None
        year = self.year(number)
        at = epoch(stamp)
        self._time(year, raw, stamp, at)
        for row in refined(raw):
            year["mined"] = max(0, year["mined"] + row["t"])
        handler = getattr(self, f"_on_{raw.get('event')}", None)
        if handler is not None:
            handler(year, raw)
        return number

    def _time(self, year, raw, stamp, at):
        """Time played: the gaps between events, a long gap left out (away from the game)."""
        event = raw.get("event")
        last = self.state.get("last_at")
        if event == "LoadGame":
            year["sessions"] += 1
        elif last is not None and at is not None and 0 < at - last <= GAP_S:
            gap = at - last
            year["seconds"] += gap
            month = stamp[5:7]
            year["months"][month] = round(year["months"].get(month, 0.0) + gap, 1)
        self.state["last_at"] = None if event == "Shutdown" else at
        if not year["first_at"]:
            year["first_at"] = stamp
        year["last_at"] = stamp

    # where you are
    def _arrive(self, year, raw):
        self.state["system"] = str(raw.get("StarSystem") or self.state.get("system") or "")
        pos = raw.get("StarPos")
        if isinstance(pos, (list, tuple)) and len(pos) >= 3:
            try:
                self.state["pos"] = [float(pos[0]), float(pos[1]), float(pos[2])]
            except (TypeError, ValueError):
                return
            from voidcompass.exploration.galactic_regions import find_region
            found = find_region(*self.state["pos"])
            if found and found[1] and found[1] not in year["regions"]:
                year["regions"][found[1]] = str(raw.get("timestamp") or "")

    def _on_Location(self, year, raw):
        self._arrive(year, raw)
        if raw.get("Docked"):
            self.state["station"] = str(raw.get("StationName") or "")

    def _on_CarrierJump(self, year, raw):
        self._arrive(year, raw)

    def _on_FSDJump(self, year, raw):
        self._arrive(year, raw)
        self.state["station"] = ""
        if raw.get("Taxi") or raw.get("Multicrew"):
            return
        distance = _num(raw.get("JumpDist"))
        year["jumps"] += 1
        year["ly"] = round(year["ly"] + distance, 2)
        system = self.state.get("system") or ""
        if distance > year["longest"]["ly"]:
            year["longest"] = {"ly": round(distance, 2), "system": system}
        pos = self.state.get("pos")
        if pos:
            from_sol = math.dist(pos, (0.0, 0.0, 0.0))
            if from_sol > year["furthest"]["ly"]:
                year["furthest"] = {"ly": round(from_sol, 1), "system": system}

    def _on_Docked(self, year, raw):
        self.state["station"] = str(raw.get("StationName") or "")
        if not raw.get("Taxi") and not raw.get("Multicrew"):
            year["docked"] += 1

    def _on_Undocked(self, year, raw):
        self.state["station"] = ""

    def _on_Touchdown(self, year, raw):
        if not raw.get("PlayerControlled", True) or raw.get("Taxi") or raw.get("Multicrew"):
            return
        year["landings"] += 1
        body = str(raw.get("Body") or "")
        gravity = self.scans.get(body, {}).get("g")
        if gravity and gravity > year["heaviest"]["g"]:
            year["heaviest"] = {"g": round(gravity, 2), "body": body}

    # discoveries
    def _on_Scan(self, year, raw):
        body = str(raw.get("BodyName") or "")
        if not body or beacon_read(raw):
            return
        seen = self.scans.get(body)
        if seen is None:
            seen = self.scans[body] = {}
            if len(self.scans) > SCANS_KEPT:
                for old in list(self.scans)[: len(self.scans) - SCANS_KEPT]:
                    del self.scans[old]
        gravity = _num(raw.get("SurfaceGravity"))
        if gravity:
            seen["g"] = gravity / G
        seen["map_open"] = raw.get("WasMapped") is False
        seen["footfall_open"] = footfall_open(raw)
        if seen.get("discovered") or not unclaimed(raw) or not self.firsts(raw):
            return
        seen["discovered"] = True
        year["firsts"]["discovered"] += 1
        kind = RARE.get(str(raw.get("PlanetClass") or "").casefold())
        if kind and len(year["rare"]) < 12:
            year["rare"].append({"body": body, "kind": kind, "at": str(raw.get("timestamp") or "")})

    def _on_SAAScanComplete(self, year, raw):
        seen = self.scans.get(str(raw.get("BodyName") or ""), {})
        if seen.get("map_open") and not seen.get("mapped"):
            seen["mapped"] = True
            year["firsts"]["mapped"] += 1

    def _on_Disembark(self, year, raw):
        if raw.get("SRV") or not raw.get("OnPlanet") or not self.ground(raw):
            return
        seen = self.scans.get(str(raw.get("Body") or ""), {})
        if seen.get("footfall_open") and not seen.get("walked"):
            seen["walked"] = True
            year["firsts"]["footfalls"] += 1

    def _on_CodexEntry(self, year, raw):
        if not raw.get("IsNewEntry"):
            return
        year["codex"] += 1
        name = _text(raw, "Name_Localised", "Name")
        if name and len(year["codex_names"]) < NAMES_KEPT:
            year["codex_names"].append(name)

    def _on_ScanOrganic(self, year, raw):
        if raw.get("ScanType") != "Analyse":
            return
        year["species"] += 1
        name = _text(raw, "Species_Localised", "Species")
        if name and name not in year["species_names"] and len(year["species_names"]) < NAMES_KEPT:
            year["species_names"].append(name)

    # money
    def _earn(self, year, kind, amount, what):
        amount = _int(amount)
        if amount <= 0:
            return
        year["earned"][kind] = year["earned"].get(kind, 0) + amount
        if amount > year["payday"]["cr"]:
            year["payday"] = {"cr": amount, "what": what, "where": self.state.get("station") or self.state.get("system") or ""}

    def _on_SellExplorationData(self, year, raw):
        self._earn(year, "exploration", _int(raw.get("TotalEarnings")) or _int(raw.get("BaseValue")) + _int(raw.get("Bonus")),
                   "exploration data")

    def _on_MultiSellExplorationData(self, year, raw):
        self._on_SellExplorationData(year, raw)

    def _on_SellOrganicData(self, year, raw):
        self._earn(year, "exobiology", sum(_int(row.get("Value")) + _int(row.get("Bonus"))
                                           for row in raw.get("BioData") or () if isinstance(row, dict)), "exobiology data")

    def _on_MarketSell(self, year, raw):
        count = _int(raw.get("Count"))
        name = _text(raw, "Type_Localised", "Type").lower() or "cargo"
        if not _int(raw.get("AvgPricePaid")):
            if not raw.get("StolenGoods") and not raw.get("BlackMarket"):
                self._earn(year, "mining", raw.get("TotalSale"), name)
            return
        self._earn(year, "trade", _int(raw.get("TotalSale")) - _int(raw.get("AvgPricePaid")) * count, name)

    def _on_MissionCompleted(self, year, raw):
        year["missions"] += 1
        self._earn(year, "missions", raw.get("Reward"), "a mission")

    def _on_RedeemVoucher(self, year, raw):
        kind = {"bounty": "bounties", "CombatBond": "bonds"}.get(str(raw.get("Type") or ""))
        if kind:
            self._earn(year, kind, raw.get("Amount"), "bounty vouchers" if kind == "bounties" else "combat bonds")

    # fights and the law
    def _on_Bounty(self, year, raw):
        year["kills"] += 1

    def _on_FactionKillBond(self, year, raw):
        year["kills"] += 1
        if "thargoid" in str(raw.get("VictimFaction") or "").casefold():
            year["thargoids"] += 1

    def _on_PVPKill(self, year, raw):
        year["kills"] += 1

    def _on_Died(self, year, raw):
        year["deaths"] += 1
        killers = raw.get("Killers") if isinstance(raw.get("Killers"), list) else []
        killer = _text(raw, "KillerName_Localised", "KillerName") or (_text(killers[0], "Name_Localised", "Name") if killers else "")
        year["killer"] = killer

    def _on_Resurrect(self, year, raw):
        if str(raw.get("Option") or "").casefold() == "rebuy":
            year["rebuys"] += 1

    def _on_CommitCrime(self, year, raw):
        year["crimes"] += 1

    def _on_CrimeBountyPayoff(self, year, raw):
        year["payoffs"] += 1

    # ships and the rest
    def _on_ShipyardBuy(self, year, raw):
        name = ship_name(raw.get("ShipType"), raw.get("ShipType_Localised"))
        if name:
            year["ships_bought"].append({"type": name, "at": str(raw.get("timestamp") or "")})

    def _on_EngineerCraft(self, year, raw):
        year["engineering"] += 1

    def _on_PowerplayMerits(self, year, raw):
        year["merits"] += max(0, _int(raw.get("MeritsGained")))

    def _on_Screenshot(self, year, raw):
        year["postcards"] += 1

    def _on_FuelScoop(self, year, raw):
        year["scooped"] = round(year["scooped"] + max(0.0, _num(raw.get("Scooped"))), 2)


# -- one year, as figures ----------------------------------------------------------------
def value(facts, metric):
    """A year's figure for a resolution's measure."""
    facts = facts or {}
    if metric == "furthest":
        return round(_num((facts.get("furthest") or {}).get("ly")))
    if metric == "regions":
        return len(facts.get("regions") or {})
    if metric in ("discovered", "mapped", "footfalls"):
        return _int((facts.get("firsts") or {}).get(metric))
    if metric == "earned":
        return sum(_int(amount) for amount in (facts.get("earned") or {}).values())
    if metric == "hours":
        return int(_num(facts.get("seconds")) // 3600)
    if metric in ("ly", "scooped"):
        return int(_num(facts.get(metric)))
    return _int(facts.get(metric))


def busiest_month(facts):
    months = (facts or {}).get("months") or {}
    if not months:
        return ""
    month = max(months, key=lambda key: months[key])
    try:
        return datetime(2000, int(month), 1).strftime("%B")
    except ValueError:
        return ""
