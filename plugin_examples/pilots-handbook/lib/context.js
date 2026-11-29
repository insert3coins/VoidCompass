/* Pilot's Handbook: what you're doing, from the journal, as the articles that fit it ("right now"). No vc here: main.js
 * feeds it events and keeps what it answers; Node's tests feed it events too.
 *
 * Each item: {key, why, ids, scope, specific, at, since, system}. `scope` says when it stops being right now: "dock" when you
 * undock or leave, "system" when you jump elsewhere, "time" after a while. `specific` items (an engineer's workshop you're
 * docked at, a species you're scanning) are what the page opens straight to. Engineering stays reading: nothing here
 * keeps track of who you've unlocked. */
(function (root) {
  "use strict";
  const MINUTE = 60e3;
  const LIFE = {time: 45 * MINUTE, system: 3 * 60 * MINUTE, dock: 3 * 60 * MINUTE};
  const MOST = 6;

  const BIO = ["Exobiology", "How to Choose an Exobiology Search Area with a Detailed Surface Scanner", "Detailed Surface Scanner"];
  const LASER = ["How to Laser Mine", "How to Use a Prospector Limpet", "How to Use Collector Limpets", "How to Use a Refinery",
    "How to Find Somewhere to Sell Mined Commodities"];
  const CORE = ["How to Core Mine", "Core Mining", "Seismic Charge Launcher"];
  const RINGS = ["How to Scan Planetary Rings for Mining Hotspots", "Mining Hotspot", "How to Start Mining"];
  const THARGOIDS = ["Thargoid", "Thargoid War History", "Xeno Scanner"];
  const GUARDIANS = ["Guardian", "Guardian Frame Shift Drive Booster"];
  const MISSION_KINDS = [
    [/massacre/i, "Massacre Missions"], [/courier/i, "Courier Missions"],
    [/passenger|sightseeing|longdistanceexpedition|disaster|evacuat/i, "Passenger Missions"],
    [/onfoot/i, "Odyssey Missions"], [/deliver|collect|mining|salvage|source/i, "Delivery and Source Missions"],
  ];
  const MISSIONS = ["Reading a Mission", "Mission Influence and BGS Effects", "Mission Stacking"];
  const CARRIERS = ["Fleet Carriers", "Fleet Carrier Administration Systems"];
  const COLONISATION = ["Colonisation", "Trailblazers"];
  const SRV = ["Surface Recon Vehicles", "How to Mine Surface Deposits"];
  const POWERPLAY = ["Powerplay"];
  /** Every page the rules name, by title (a test checks each is in the handbook). */
  const TITLES = [...new Set([BIO, LASER, CORE, RINGS, THARGOIDS, GUARDIANS, MISSION_KINDS.map(([, title]) => title), MISSIONS,
    CARRIERS, COLONISATION, SRV, POWERPLAY].flat())];
  const GEAR_SHELVES = new Set(["ships", "xeno", "mining", "exploration"]);

  const fold = (text) => String(text ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const when = (event, fallback) => {
    const at = Date.parse(event?.timestamp || "");
    return Number.isFinite(at) ? at : fallback;
  };

  /** `data` is context.json; `kept` what was kept last time. `clock` for tests. */
  function create(data, kept = [], clock = () => Date.now()) {
    const titles = data?.titles || {};
    const shelves = data?.shelves || {};
    const engineers = data?.engineers || [];
    let items = Array.isArray(kept) ? kept.filter((item) => item && item.key && Array.isArray(item.ids)) : [];
    let system = items.find((item) => item.system)?.system || null;

    const id = (title) => titles[fold(title)] || null;
    const pick = (...names) => [...new Set(names.flat().map((name) => id(name)).filter(Boolean))];
    const workshop = (name) => name && engineers.find((row) => row.facility && fold(row.facility) === fold(name));
    const engineer = (name) => name && engineers.find((row) => fold(row.name) === fold(name));
    const place = (name) => {
      const found = id(name);
      return found && shelves[found] === "places" ? found : null;
    };

    /** Puts it first. `since` stays from the first time (the page opens to an item once); `at` is the latest. True when
     *  what shows changed. */
    function put(item, at) {
      const ids = [...new Set(item.ids.filter(Boolean))];
      if (!ids.length) return false;
      const old = items.find((each) => each.key === item.key);
      const fresh = {key: item.key, why: item.why, ids, scope: item.scope || "time", specific: Boolean(item.specific), at,
        since: old ? (old.since ?? old.at) : at, system};
      const changed = !old || items[0] !== old || old.why !== fresh.why || old.ids.join() !== ids.join() || old.specific !== fresh.specific;
      items = [fresh, ...items.filter((each) => each !== old)].slice(0, MOST);
      return changed;
    }

    function drop(test) {
      const before = items.length;
      items = items.filter((item) => !test(item));
      return items.length !== before;
    }

    function expire(now = clock()) {
      return drop((item) => now - item.at > (LIFE[item.scope] || LIFE.time));
    }

    function mining(key, why, list, at) {
      return put({key, why, ids: pick(list), scope: "system"}, at);
    }

    /** One journal event. True when what's right now changed. */
    function event(e) {
      if (!e || typeof e !== "object") return false;
      const at = when(e, clock());
      switch (e.event) {
        case "Docked": {
          // Docked somewhere else: the last dock's pages go. Docked at the same place again (or Void Compass started
          // while you're there): its item stays, with when it began, so the page doesn't open at it again.
          const row = workshop(e.StationName);
          const placeId = row ? null : place(e.StationName);
          const key = row ? `engineer:${row.id}` : placeId ? `place:${placeId}` : "";
          let changed = drop((item) => item.scope === "dock" && item.key !== key);
          if (row) {
            changed = put({key, why: `Docked at ${row.facility}`, ids: [row.unlock, row.id], scope: "dock", specific: true}, at) || changed;
          } else if (placeId) {
            changed = put({key, why: `Docked at ${e.StationName}`, ids: [placeId], scope: "dock"}, at) || changed;
          }
          return changed;
        }
        case "ApproachSettlement": {
          const row = workshop(e.Name);
          return row ? put({key: `engineer:${row.id}`, why: `At ${row.facility}`, ids: [row.unlock, row.id], scope: "system", specific: true}, at) : false;
        }
        case "Undocked":
          return drop((item) => item.scope === "dock");
        case "FSDJump":
        case "CarrierJump":
        case "Location": {
          const here = e.StarSystem;
          let changed = false;
          if (here && system && fold(here) !== fold(system)) {
            changed = drop((item) => item.scope === "dock" || (item.scope === "system" && fold(item.system) !== fold(here)));
          }
          system = here || system;
          if (!here) return changed;
          const working = engineers.filter((row) => fold(row.system) === fold(here));
          const placeId = place(here);
          if (placeId || working.length) {
            const why = working.length ? `In ${here}, where ${working.map((row) => row.name).join(" and ")} work${working.length === 1 ? "s" : ""}` : `In ${here}`;
            changed = put({key: `place:${fold(here)}`, why, ids: [placeId, ...working.map((row) => row.id)], scope: "system"}, at) || changed;
          }
          const war = e.ThargoidWar;
          if (war && (war.CurrentState || war.WarProgress > 0)) {
            changed = put({key: "xeno:thargoid", why: `${here}: a Thargoid war system`, ids: pick(THARGOIDS), scope: "system"}, at) || changed;
          }
          return changed;
        }
        case "ScanOrganic": {
          const species = e.Species_Localised || "";
          const verb = {Log: "Logged", Sample: "Sampling", Analyse: "Analysed"}[e.ScanType] || "Scanning";
          const found = id(species);
          if (found) return put({key: `bio:${found}`, why: `${verb} ${species}`, ids: [found, ...pick(BIO)], scope: "system", specific: true}, at);
          return put({key: "bio", why: `${verb} ${species || "a species"}`, ids: pick(BIO), scope: "system"}, at);
        }
        case "SAASignalsFound": {
          const signals = e.Signals || [];
          if (/ring/i.test(e.BodyName || "") && signals.some((signal) => !/\$SAA_SignalType/i.test(signal.Type || ""))) {
            return mining("mining:rings", `Hotspots in ${e.BodyName}`, RINGS, at);
          }
          if ((e.Genuses || []).length) return put({key: "bio:planet", why: `Biology on ${e.BodyName}`, ids: pick(BIO), scope: "system"}, at);
          return false;
        }
        case "LaunchDrone":
          if (e.Type === "Prospector") return mining("mining:laser", "Prospecting", LASER, at);
          if (e.Type === "Collection") return mining("mining:laser", "Collecting", LASER, at);
          return false;
        case "ProspectedAsteroid":
          if (e.MotherlodeMaterial) return mining("mining:core", `A motherlode: ${e.MotherlodeMaterial_Localised || e.MotherlodeMaterial}`, CORE, at);
          return mining("mining:laser", "Prospecting", LASER, at);
        case "AsteroidCracked":
          return mining("mining:core", "Cracked an asteroid", CORE, at);
        case "MiningRefined":
          return mining("mining:laser", `Refined ${e.Type_Localised || "ore"}`, LASER, at);
        case "MissionAccepted": {
          const name = `${e.Name || ""} ${e.LocalisedName || ""}`;
          const kind = MISSION_KINDS.find(([pattern]) => pattern.test(name));
          return put({key: "missions", why: `Mission: ${e.LocalisedName || e.Name || "accepted"}`,
            ids: pick(kind ? [kind[1]] : [], MISSIONS), scope: "time"}, at);
        }
        case "CodexEntry": {
          const text = [e.Category, e.SubCategory, e.Name, e.Category_Localised, e.SubCategory_Localised, e.Name_Localised].join(" ");
          if (/thargoid/i.test(text)) return put({key: "xeno:thargoid", why: `Codex: ${e.Name_Localised || "Thargoid"}`, ids: pick(THARGOIDS), scope: "system"}, at);
          if (/guardian/i.test(text)) return put({key: "xeno:guardian", why: `Codex: ${e.Name_Localised || "Guardian"}`, ids: pick(GUARDIANS), scope: "system"}, at);
          return false;
        }
        case "USSDrop":
          return /nonhuman/i.test(e.USSType || "") ? put({key: "xeno:thargoid", why: "A non-human signal source", ids: pick(THARGOIDS), scope: "system"}, at) : false;
        case "LaunchSRV":
          return put({key: "srv", why: "In the SRV", ids: pick(SRV), scope: "system"}, at);
        case "CarrierStats":
        case "CarrierJumpRequest":
        case "CarrierBuy":
        case "CarrierFinance":
        case "CarrierCrewServices":
          return put({key: "carrier", why: "Your fleet carrier", ids: pick(CARRIERS), scope: "time"}, at);
        case "ColonisationConstructionDepot":
        case "ColonisationContribution":
        case "ColonisationSystemClaim":
        case "ColonisationBeaconDeployed":
          return put({key: "colonisation", why: "Colonisation", ids: pick(COLONISATION), scope: "time"}, at);
        case "PowerplayJoin":
        case "PowerplayMerits":
        case "PowerplayRank":
          return put({key: "powerplay", why: `Powerplay${e.Power ? `: ${e.Power}` : ""}`, ids: pick(e.Power || "", POWERPLAY), scope: "time"}, at);
        case "EngineerCraft": {
          const row = engineer(e.Engineer);
          return row ? put({key: `engineer:${row.id}`, why: `Engineering with ${row.name}`, ids: [row.id, row.unlock], scope: "dock"}, at) : false;
        }
        case "ModuleBuy": {
          const found = id(e.BuyItem_Localised);
          return found && GEAR_SHELVES.has(shelves[found])
            ? put({key: `gear:${found}`, why: `Bought: ${e.BuyItem_Localised}`, ids: [found], scope: "dock"}, at) : false;
        }
        default:
          return false;
      }
    }

    /** Where Void Compass says you are now (the Local API's /commander/location), as events. */
    function where(here) {
      if (!here || typeof here !== "object") return false;
      let changed = false;
      if (here.system) changed = event({event: "Location", StarSystem: here.system}) || changed;
      if (here.docked && here.station?.name) changed = event({event: "Docked", StationName: here.station.name, StarSystem: here.system}) || changed;
      return changed;
    }

    return {
      event, where, expire,
      list: () => items.map((item) => ({...item, ids: [...item.ids]})),
      get system() { return system; },
    };
  }

  root.HandbookContext = {create, LIFE, TITLES};
})(typeof self !== "undefined" ? self : globalThis);
