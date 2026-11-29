// Your flight sessions, from the journals themselves. The Captain's Log keeps only its newest 250, and a busy year has
// more, so Void Wrapped works every one of them out the Log's way (exploration/captains_log.py in Void Compass): a
// LoadGame starts a session, a Shutdown or the next LoadGame ends it, and what happens between is counted in it. Each
// journal file is boiled down once to its marks, kept with the journal cache; strung together in file order, they're
// the sessions. Who was on watch is only in the Log, so a session it still has lends that.
(function (root) {
  "use strict";

  // The events the Log follows, and Location (where a carrier's jump is measured from).
  const EVENTS = ["LoadGame", "Shutdown", "FSDJump", "CarrierJump", "CodexEntry", "ScanOrganic", "Screenshot", "MarketBuy",
    "MarketSell", "SellExplorationData", "MultiSellExplorationData", "SellOrganicData", "Died", "Scan", "FSSAllBodiesFound",
    "SAAScanComplete", "Location"];
  // Only these fields of them (/journal/history's `fields`): a year of scans is a lot of text otherwise.
  const FIELDS = ["Commander", "Name", "FID", "Ship", "Ship_Localised", "ShipID", "ShipName", "StarSystem", "StarPos", "JumpDist", "Name_Localised",
    "Category_Localised", "EntryID", "ScanType", "Species", "Species_Localised", "Genus_Localised", "TotalSale",
    "AvgPricePaid", "Count", "TotalEarnings", "BioData", "WasDiscovered"];
  const NAV_BEACON_SCANS = new Set(["navbeacondetail", "navbeacon"]);

  const epoch = (stamp) => {
    const when = Date.parse(String(stamp || ""));
    return Number.isFinite(when) ? when / 1000 : null;
  };
  const iso = (seconds) => new Date(seconds * 1000).toISOString().replace(".000Z", "Z");
  const whole = (value) => Math.trunc(Number(value) || 0);

  function starPos(raw) {
    const value = raw.StarPos;
    if (!Array.isArray(value) || value.length < 3) return null;
    const pos = value.slice(0, 3).map(Number);
    return pos.every(Number.isFinite) ? pos : null;
  }

  const apart = (a, b) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : null);

  // A green gas giant's Codex entry (the game names one only there): the Log makes it a rare world, not a Codex find.
  function greenGiant(raw) {
    if (String(raw.Name || "").startsWith("$Codex_Ent_Green_")) return true;
    const entry = whole(raw.EntryID);
    return entry >= 1200102 && entry <= 1200902 && entry % 100 === 2;
  }

  /** One journal file's marks, in order: ["L", t, ship, commander, ship id, ship's name] a session starts, ["S", t] one ends, ["D", t, {…}]
   *  what happened between, counted (t: when its first event was). `matches(raw)`: whether a Commander or LoadGame
   *  is the commander's; `everyone`: no commander to match (each file starts at that, as the Log reads them). */
  function marks(raws, matches = () => true, everyone = true) {
    const out = [];
    let active = everyone;
    let pos = null;
    let delta = null;
    const flush = () => {
      if (delta) out.push(["D", delta.t, delta]);
      delta = null;
    };
    for (const raw of raws || []) {
      if (!raw || typeof raw !== "object") continue;
      const event = raw.event;
      if (event === "Commander" || event === "LoadGame") active = Boolean(matches(raw));
      if (!active || !EVENTS.includes(event)) continue;
      const when = epoch(raw.timestamp);
      if (when === null) continue;
      if (event === "Location") {
        pos = starPos(raw) || pos;
        continue;
      }
      if (event === "LoadGame") {
        flush();
        pos = null;
        out.push(["L", when, String(raw.Ship_Localised || raw.Ship || ""), String(raw.Commander || ""),
          raw.ShipID === undefined || raw.ShipID === null ? "" : String(raw.ShipID), String(raw.ShipName || "").trim()]);
        continue;
      }
      if (event === "Shutdown") {
        flush();
        out.push(["S", when]);
        continue;
      }
      if (!delta) {
        delta = {t: when, system: String(raw.StarSystem || ""), jumps: 0, ly: 0, end: "", codex: 0, bio: 0, firsts: 0,
          trade: 0, exploration: 0, organic: 0, deaths: 0, notes: []};
      }
      if (event === "FSDJump" || event === "CarrierJump") {
        const to = starPos(raw);
        let distance = null;
        if (event === "FSDJump" && raw.JumpDist !== undefined && raw.JumpDist !== null && Number.isFinite(Number(raw.JumpDist))) {
          distance = Number(raw.JumpDist);
        }
        if (distance === null) distance = apart(pos, to);
        delta.jumps += 1;
        if (distance !== null) delta.ly += distance;
        delta.end = String(raw.StarSystem || "Unknown system");
        pos = to || pos;
      } else if (event === "CodexEntry") {
        delta.codex += 1;
        if (!greenGiant(raw)) delta.notes.push([when, "CODEX", String(raw.Name_Localised || raw.Name || "Codex discovery"), String(raw.Category_Localised || "")]);
      } else if (event === "Scan") {
        if (raw.WasDiscovered === false && !NAV_BEACON_SCANS.has(String(raw.ScanType || "").toLowerCase())) delta.firsts += 1;
      } else if (event === "ScanOrganic" && String(raw.ScanType || "").toLowerCase() === "analyse") {
        delta.bio += 1;
        delta.notes.push([when, "BIO", String(raw.Species_Localised || raw.Species || raw.Genus_Localised || "Biological analysis"), ""]);
      } else if (event === "MarketSell") {
        delta.trade += whole(raw.TotalSale) - whole(raw.AvgPricePaid) * whole(raw.Count);
      } else if (event === "SellExplorationData" || event === "MultiSellExplorationData") {
        delta.exploration += whole(raw.TotalEarnings || raw.TotalSale || 0);
      } else if (event === "SellOrganicData") {
        let value = whole(raw.TotalEarnings);
        if (!value) value = (raw.BioData || []).reduce((sum, row) => sum + whole((row || {}).Value) + whole((row || {}).Bonus), 0);
        delta.organic += value;
      } else if (event === "Died") {
        delta.deaths += 1;
      }
    }
    flush();
    return out;
  }

  /** The sessions, oldest first, from each file's marks in file order (a session can run on into the next file). */
  function build(lists) {
    const sessions = [];
    const open = () => {
      const last = sessions[sessions.length - 1];
      return last && !last.ended ? last : null;
    };
    const begin = (when, system = "", ship = "", commander = "", shipId = "", shipName = "") => {
      const session = {started: iso(when), ended: null, commander, ship, ship_id: shipId, ship_name: shipName, start_system: system, end_system: system, jumps: 0,
        distance_ly: 0, codex: 0, bio_analyses: 0, first_discoveries: 0, trade_profit: 0, exploration_sales: 0,
        biology_sales: 0, deaths: 0, highlights: [], from: "journal"};
      sessions.push(session);
      return session;
    };
    for (const list of lists || []) {
      for (const mark of list || []) {
        const [kind, when] = mark;
        if (kind === "L") {
          const current = open();
          if (current) current.ended = iso(when);
          begin(when, "", mark[2], mark[3], mark[4] || "", mark[5] || "");
        } else if (kind === "S") {
          (open() || begin(when)).ended = iso(when);
        } else if (kind === "D") {
          const delta = mark[2];
          const session = open() || begin(when, delta.system);
          session.jumps += delta.jumps;
          session.distance_ly = Math.round((session.distance_ly + delta.ly) * 100) / 100;
          if (delta.end) session.end_system = delta.end;
          session.codex += delta.codex;
          session.bio_analyses += delta.bio;
          session.first_discoveries += delta.firsts;
          session.trade_profit += delta.trade;
          session.exploration_sales += delta.exploration;
          session.biology_sales += delta.organic;
          session.deaths += delta.deaths;
          for (const [at, note, title, detail] of delta.notes) session.highlights.push({timestamp: iso(at), kind: note, title, detail});
        }
      }
    }
    return sessions;
  }

  /** The journals' sessions with who stood watch in each, from the Captain's Log where it still has the session; and
   *  the Log's sessions whose journal files are gone, as it kept them. */
  function merge(built, logged) {
    const byStart = new Map();
    for (const row of logged || []) {
      const when = epoch(row && row.started);
      if (when !== null) byStart.set(when, row);
    }
    const lent = new Set();
    const out = (built || []).map((session) => {
      const when = epoch(session.started);
      const log = byStart.get(when);
      if (!log) return session;
      lent.add(when);
      const watch = {};
      if (log.companion) watch.companion = log.companion;
      if (Array.isArray(log.companions)) watch.companions = log.companions.slice();
      return {...session, ...watch};
    });
    const spans = out.map((session) => [epoch(session.started), epoch(session.ended) ?? epoch(session.started)]);
    for (const [when, log] of byStart) {
      if (lent.has(when) || spans.some(([from, to]) => from - 60 <= when && when <= to + 60)) continue;
      out.push(log);
    }
    return out;
  }

  root.Sessions = {EVENTS, FIELDS, marks, build, merge};
})(typeof self !== "undefined" ? self : globalThis);
