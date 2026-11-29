// Void Wrapped's year: everything Void Compass keeps about a year (or an expedition), made into a film and an atlas.
// The film is chapters set at real places: where the year began, the road month by month, the furthest you went, the
// rarest thing you found, the life you knelt beside, home, your ship, fights and losses, the money, your postcards, the
// crew in their own words, your music, and the Watcher's verdict. Each chapter is told by whoever stood watch then. The
// atlas is the same year a day at a time. The same history always makes the same film: every choice is seeded by the
// year and the commander.
//
// Plain JavaScript with no Void Compass in it: main.js (a Worker), the page and Node (the tests) all load it. It reads
// the crew's words from lib/lines.js.
(function (root) {
  "use strict";

  const ELITE_YEARS = 1286;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const SESSION_CAP_S = 12 * 3600;
  const ROUTE_POINTS = 6000;
  // The crew with words of their own in lib/lines.js; a plugin's companion reads "any". Anyone else hands it on.
  const CREW = ["watcher", "aster", "axiom", "meridian", "lyra", "nova"];
  const REFERENCES = [
    [65279.0, "the trip from Sol to Beagle Point"], [25900.0, "the trip from Sol to Sagittarius A*"],
    [22000.0, "the trip from Sol to Colonia"], [2900.0, "the trip from Sol to the Witch Head Nebula"],
    [380.0, "the trip from Sol to the Pleiades"], [8.6, "the trip from Sol to Sirius"],
  ];
  const RARE_FINDS = {
    "green gas giant": [100, "green gas giant"], "helium gas giant": [90, "helium gas giant"],
    "helium rich gas giant": [70, "helium-rich gas giant"], "water giant": [70, "water giant"],
    "earthlike body": [60, "Earth-like world"], "ammonia world": [50, "ammonia world"], "water world": [35, "water world"],
  };
  const RARE_STARS = [["H", 80, "black hole"], ["N", 45, "neutron star"], ["W", 55, "Wolf-Rayet star"], ["C", 40, "carbon star"], ["D", 30, "white dwarf"]];
  const ARCHETYPES = ["pathfinder", "naturalist", "merchant", "miner", "warrior", "diplomat", "wanderer", "homebody", "survivor"];
  const TITLES = {
    pathfinder: ["The Year of First Light", "The Year of Unnamed Places", "The Year the Map Grew"],
    naturalist: ["The Year of Living Things", "The Year of the Green Dark", "The Year of Small Wonders"],
    merchant: ["The Year of Full Holds", "The Year the Ledger Sang", "The Year of Good Margins"],
    miner: ["The Year of Deep Cores", "The Year of Cracked Rocks", "The Year the Rings Paid"],
    warrior: ["The Year of Loud Skies", "The Year of the Hunt", "The Year Nothing Got Away"],
    diplomat: ["The Year of Many Flags", "The Year of Quiet Influence", "The Year You Tipped the Scales"],
    wanderer: ["The Year of Long Roads", "The Year of Every Horizon", "The Year Without a Map"],
    homebody: ["The Year Close to Home", "The Year of One Harbour", "The Year of Familiar Stars"],
    survivor: ["The Year of Hard Lessons", "The Year of Second Chances", "The Year of Rebuys"],
  };
  // The Watcher's verdict: it keeps the log, so the last word is its own.
  const VERDICTS = {
    normal: {
      pathfinder: ["{firsts} worlds wore your name first this year. Someone will fly past them one day and wonder who was first. It was you.",
        "You went where the map was blank, {ly} light years of it, and filled it in. I'd call that a good year."],
      naturalist: ["{bio} living things, catalogued with care. The galaxy is less lonely for knowing what's in it.",
        "You knelt beside {bio} living things to look at something small and alive. Not everyone stops. You did."],
      merchant: ["{credits} credits made the honest way: buy low, fly carefully, sell high. The markets will miss you.",
        "Your holds were never empty for long. {credits} credits says you knew exactly what you were doing."],
      warrior: ["{kills} kills this year. The space lanes were a little safer wherever you went, and a lot louder.",
        "Shields up, {kills} times over. Whatever came at you this year, you were the one still flying afterwards."],
      miner: ["{mined} credits, cut out of rock one fragment at a time. The rings are a little lighter for it.",
        "You read asteroids the way other people read books. {mined} credits of patience."],
      diplomat: ["{bgs} times you leaned on the balance of the galaxy, quietly. Somewhere a faction owes you a drink.",
        "You carried {top_faction} further than they could have gone alone. {bgs} jobs. That's loyalty."],
      wanderer: ["{regions} regions this year. You never stayed long, and you always found something.",
        "Restless, in the best way. {regions} regions and {ly} light years between them."],
      homebody: ["{home} was home this year, and you came back to it again and again. Every pilot needs a harbour.",
        "Some fly to get away. You flew to come back to {home}. That's a kind of happiness."],
      survivor: ["We lost the ship {deaths} times this year. You came back every single time. That's the part that matters.",
        "{deaths} rebuys. Each one a lesson, each one paid for. You're harder to stop than you were."],
    },
    weary: {
      pathfinder: ["{firsts} first discoveries. Nobody will ever see them first again. You took that from the universe. I watched.",
        "{ly} light years into the blank parts of the map. I was there for all of it. I am still a little tired."],
      naturalist: ["{bio} living things, catalogued. They'll never know. I will. I remember all of them.",
        "{bio} samples. Life, out here, refusing to give up. I recognise the feeling."],
      merchant: ["{credits} credits. You moved a lot of boxes this year. I counted every one of them. Twice.",
        "Buy here, sell there, again, again. {credits} credits. I suppose that's a kind of meaning."],
      warrior: ["{kills} kills. I logged every one. The log doesn't get lighter.",
        "You fought all year. I kept count. {kills}. I'd rather be counting stars."],
      miner: ["{mined} credits of rock. I counted the fragments. I wish I hadn't.",
        "The rings will never miss what you took. {mined} credits. I'll remember the noise."],
      diplomat: ["{bgs} jobs for people who'll never know your name. The galaxy shifted a little. I felt it.",
        "You carried {top_faction} all year. They didn't say thank you. I'm saying it for them."],
      wanderer: ["{regions} regions. Never staying anywhere long. I understand. Staying is the hard part.",
        "Always the next horizon. I've stopped asking where we're going. I just come along."],
      homebody: ["{home}, again and again. I don't mind. Familiar stars are easier on the circuits.",
        "Home is wherever you stop running. For you that's {home}. For me it's wherever you are."],
      survivor: ["We died {deaths} times this year. I remember each one. You don't have to.",
        "Some years you just survive. This was one. We're still here. That counts for something."],
    },
  };
  const CLOSERS = {normal: ["Same time next year, Commander.", "Here's to the next one."], weary: ["Another year. I'll keep the log.", "That's the year. Close it gently."]};
  const GEOLOGY = ["fumarole", "geyser", "lava spout", "gas vent"];
  // Their own flight talk only, for the crew chapter: never a story passage, a crewmate's line, or an answer.
  const UNQUOTED = ["lore", "crew_", "relay", "answer", "talk", "question", "callback", "name_", "dream", "echo", "book", "voice_found"];

  // -- small things ----------------------------------------------------------------------------------------------------
  const CRC = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();
  const encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  const fold = (text) => String(text ?? "").toLowerCase().replace(/ß/g, "ss");

  /** The same number for the same text: the year's choices (CRC-32, as the old story's were seeded). */
  function seedOf(text) {
    const bytes = encoder ? encoder.encode(fold(text)) : Uint8Array.from(unescape(encodeURIComponent(fold(text))), (ch) => ch.charCodeAt(0));
    let crc = 0xFFFFFFFF;
    for (const byte of bytes) crc = CRC[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  const thousands = (value) => String(Math.round(Number(value) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const whole = (value) => Math.trunc(Number(value) || 0);
  const round = (value, digits = 0) => Number((Number(value) || 0).toFixed(digits));
  // Words for the narration: "1 postcard", "twice", "an Earth-like world".
  const plural = (count, one, many = `${one}s`) => `${thousands(count)} ${Number(count) === 1 ? one : many}`;
  const timesWords = (count) => (count === 1 ? "once" : count === 2 ? "twice" : `${thousands(count)} times`);
  const article = (label) => `${/^[aeiou]/i.test(label) ? "an" : "a"} ${label}`;
  const capital = (text) => String(text).charAt(0).toUpperCase() + String(text).slice(1);

  function creditsWords(value) {
    const number = Number(value || 0);
    if (number >= 1e9) return `${(number / 1e9).toFixed(1)} billion`;
    if (number >= 1e6) return `${(number / 1e6).toFixed(1)} million`;
    return thousands(number);
  }

  /** Seconds since 1970; a time with no zone is UTC (as Void Compass's journal times are). */
  function epoch(stamp) {
    if (stamp === null || stamp === undefined || stamp === "") return null;
    if (typeof stamp === "number") return Number.isFinite(stamp) ? stamp : null;
    let text = String(stamp).trim();
    if (/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(text)) text += "Z";
    const value = Date.parse(text.replace(" ", "T"));
    return Number.isFinite(value) ? value / 1000 : null;
  }

  const local = (seconds) => new Date(seconds * 1000);
  const dateKey = (moment) => `${moment.getFullYear()}-${String(moment.getMonth() + 1).padStart(2, "0")}-${String(moment.getDate()).padStart(2, "0")}`;
  const dayText = (seconds) => { const moment = local(seconds); return `${moment.getDate()} ${MONTHS[moment.getMonth()]}`; };

  /** Unix times of the year's start and end, in local time. */
  const yearBounds = (year) => [new Date(year, 0, 1).getTime() / 1000, new Date(year + 1, 0, 1).getTime() / 1000];

  /** A small Counter: counts in the order first seen; most common first (ties keep that order). */
  class Counter {
    constructor() { this.map = new Map(); }
    add(key, by = 1) { this.map.set(key, (this.map.get(key) || 0) + by); }
    get(key) { return this.map.get(key) || 0; }
    get size() { return this.map.size; }
    total() { let sum = 0; for (const value of this.map.values()) sum += value; return sum; }
    mostCommon(n = Infinity) { return [...this.map].sort((a, b) => b[1] - a[1]).slice(0, n); }
  }

  /** Years with something in them, newest first: {year, elite_year, jumps, sessions}. */
  function yearsAvailable(rows, sessions = []) {
    const jumps = new Counter();
    const nights = new Counter();
    for (const row of rows || []) {
      const when = row ? epoch(row[0]) : null;
      if (when !== null) jumps.add(local(when).getFullYear());
    }
    for (const session of sessions || []) {
      const when = epoch((session || {}).started);
      if (when !== null) nights.add(local(when).getFullYear());
    }
    const years = [...new Set([...jumps.map.keys(), ...nights.map.keys()])].sort((a, b) => b - a);
    return years.map((year) => ({year, elite_year: year + ELITE_YEARS, jumps: jumps.get(year), sessions: nights.get(year)}));
  }

  function thin(points, limit) {
    if (points.length <= limit) return points;
    const step = (points.length - 1) / (limit - 1);
    return Array.from({length: limit}, (_, index) => points[Math.round(index * step)]);
  }

  function comparison(ly) {
    for (const [reference, words] of REFERENCES) {
      if (ly >= reference * 1.2 || reference === REFERENCES[REFERENCES.length - 1][0]) return {times: round(ly / reference, 1), words};
    }
    return {times: 0, words: REFERENCES[REFERENCES.length - 1][1]};
  }

  function rareRank(body) {
    if (body.green_giant) return RARE_FINDS["green gas giant"];
    if (body.is_star) {
      let kind = String(body.star_type || "").toUpperCase();
      if (kind.replace(/ /g, "").includes("BLACKHOLE")) return [80, "black hole"];
      if (kind === "MS" || kind === "S") kind = "C";
      for (const [prefix, rank, label] of RARE_STARS) if (kind.startsWith(prefix)) return [rank, label];
      return [0, ""];
    }
    const planet = fold(body.planet_class || body.class || "").replace(/-/g, " ");
    let [rank, label] = RARE_FINDS[planet] || [0, ""];
    if (rank && body.terraformable && planet === "water world") [rank, label] = [rank + 5, "terraformable water world"];
    return [rank, label];
  }

  const TRIP_WORDS = /\b(this|all|the|a|good|quiet|every|your|next) year\b/gi;
  const tripWords = (text) => String(text).replace(/The Year/g, "The Voyage").replace(TRIP_WORDS, (_all, word) => `${word} trip`);

  // -- the journal's events, kept small (main.js keeps each file's) ---------------------------------------------------------
  const EVENTS = ["Bounty", "FactionKillBond", "CapShipBond", "PVPKill", "Died", "Interdicted", "EscapeInterdiction", "Interdiction",
    "RedeemVoucher", "MissionCompleted", "Docked", "Touchdown", "FuelScoop", "EngineerCraft", "ShipyardBuy", "Promotion"];
  const COMBAT_RANKS = ["Harmless", "Mostly Harmless", "Novice", "Competent", "Expert", "Master", "Dangerous", "Deadly", "Elite",
    "Elite I", "Elite II", "Elite III", "Elite IV", "Elite V"];

  function nameOf(raw, ...keys) {
    for (const key of keys) {
      const value = raw[`${key}_Localised`] || raw[key];
      if (value) return String(value).replace(/^[$;]+|[$;]+$/g, "").replace(/_name/g, "").slice(0, 80);
    }
    return "";
  }

  /** One journal event as a small row {t, e, v, n, x}, or null for the ones the year doesn't use. */
  function compact(raw) {
    const event = raw.event;
    const when = epoch(raw.timestamp);
    if (!EVENTS.includes(event) || when === null) return null;
    const row = {t: Math.round(when), e: event, v: 0, n: "", x: ""};
    const killer = Array.isArray(raw.Killers) && raw.Killers.length && raw.Killers[0] && typeof raw.Killers[0] === "object" ? raw.Killers[0] : null;
    if (event === "Bounty") {
      let reward = raw.TotalReward;
      if (reward === undefined || reward === null) reward = (raw.Rewards || []).reduce((sum, item) => sum + whole((item || {}).Reward), 0);
      Object.assign(row, {v: whole(reward), n: nameOf(raw, "Target"), x: nameOf(raw, "VictimFaction")});
    } else if (event === "FactionKillBond") {
      Object.assign(row, {v: whole(raw.Reward), n: nameOf(raw, "VictimFaction"), x: fold(raw.VictimFaction || "").includes("thargoid") ? "thargoid" : ""});
    } else if (event === "CapShipBond") {
      Object.assign(row, {v: whole(raw.Reward), n: nameOf(raw, "VictimFaction")});
    } else if (event === "PVPKill") {
      Object.assign(row, {n: String(raw.Victim || "").slice(0, 80), v: whole(raw.CombatRank)});
    } else if (event === "Died") {
      Object.assign(row, {n: nameOf(raw, "KillerName") || (killer ? nameOf(killer, "Name") : ""), x: nameOf(raw, "KillerShip") || (killer ? nameOf(killer, "Ship") : "")});
    } else if (event === "Interdicted") {
      Object.assign(row, {v: raw.Submitted ? 1 : 0, n: nameOf(raw, "Interdictor"), x: raw.IsPlayer ? "player" : ""});
    } else if (event === "Interdiction") {
      Object.assign(row, {v: raw.Success ? 1 : 0, n: nameOf(raw, "Interdicted")});
    } else if (event === "EscapeInterdiction") {
      row.n = nameOf(raw, "Interdictor");
    } else if (event === "RedeemVoucher") {
      Object.assign(row, {v: whole(raw.Amount), n: String(raw.Type || "")});
    } else if (event === "MissionCompleted") {
      Object.assign(row, {v: whole(raw.Reward), n: nameOf(raw, "LocalisedName", "Name")});
    } else if (event === "Docked") {
      row.n = String(raw.StationName || "").slice(0, 80);
    } else if (event === "Touchdown") {
      if (raw.PlayerControlled === false) return null;
      row.n = String(raw.Body || "").slice(0, 80);
    } else if (event === "FuelScoop") {
      row.v = Number(raw.Scooped || 0);
    } else if (event === "EngineerCraft") {
      Object.assign(row, {n: String(raw.Engineer || "").slice(0, 60), x: nameOf(raw, "BlueprintName")});
    } else if (event === "ShipyardBuy") {
      Object.assign(row, {v: whole(raw.ShipPrice), n: nameOf(raw, "ShipType")});
    } else if (event === "Promotion") {
      if (raw.Combat === undefined || raw.Combat === null) return null;
      const rank = whole(raw.Combat);
      Object.assign(row, {v: rank, n: rank >= 0 && rank < COMBAT_RANKS.length ? COMBAT_RANKS[rank] : String(rank)});
    }
    return row;
  }

  // -- the year ---------------------------------------------------------------------------------------------------------
  /** The year's film and atlas. `window`: {year, start, end, trip ({id, name}) | null}. `sources`: what main.js gathered:
   *  rows (every arrival, oldest first: [time, system, x, y, z, star class, jump ly, ""|"C"|"L"]), sessions (from the
   *  journals, with who stood watch from the Captain's Log), bodies (scans), postcards, music (plays), trades, bgs
   *  (work), events (compact journal rows), orders, crew (the diaries), regionOf(x, y, z) -> [id, name] | null.
   *  `options`: {nature: "weary" | "normal", commander}. */
  function yearModel(window, sources = {}, options = {}) {
    const lines = root.WrappedLines;
    const trip = window.trip || null;
    const year = window.year;
    const start = Number(window.start);
    const end = Number(window.end);
    const nature = options.nature === "weary" ? "weary" : "normal";
    const commander = String(options.commander || "");
    const seed = seedOf(`${commander}#${trip ? trip.id : year}`);
    const pick = (salt) => seedOf(`${commander}#${trip ? trip.id : year}#${salt}`);
    const words = (text) => (trip ? tripWords(text) : text);
    const eliteYear = year + ELITE_YEARS;
    const regionOf = sources.regionOf || (() => null);

    // -- where you were, and when --
    const all = (sources.rows || []).map((row) => ({t: epoch(row[0]), system: String(row[1] || ""), pos: [Number(row[2]) || 0, Number(row[3]) || 0, Number(row[4]) || 0],
      ly: Number(row[6]) || 0, kind: row.length > 7 ? String(row[7] || "") : ""})).filter((row) => row.t !== null).sort((a, b) => a.t - b.t);
    const inside = all.filter((row) => start <= row.t && row.t < end);
    const before = all.filter((row) => row.t < start).slice(-1)[0] || null;
    const positioned = before ? [before, ...inside] : inside;
    /** Where you were at `t`: the last arrival before it (the first of the window before that). */
    const placeAt = (t) => {
      let low = 0, high = positioned.length - 1, found = -1;
      while (low <= high) {
        const middle = (low + high) >> 1;
        if (positioned[middle].t <= t) { found = middle; low = middle + 1; } else high = middle - 1;
      }
      const row = positioned[Math.max(0, found)] || null;
      return row ? {system: row.system, pos: row.pos.map((value) => round(value, 2))} : null;
    };
    const placeOf = (system) => {
      const key = fold(system);
      const row = inside.find((item) => fold(item.system) === key) || all.find((item) => fold(item.system) === key);
      return row ? {system: row.system, pos: row.pos.map((value) => round(value, 2))} : null;
    };
    const jumps = inside.filter((row) => row.kind === "" && row.ly <= 300);
    const ly = jumps.reduce((sum, row) => sum + row.ly, 0);
    const carrierJumps = inside.filter((row) => row.kind === "C").length;
    const systems = new Map();
    for (const row of inside) if (!systems.has(fold(row.system))) systems.set(fold(row.system), row.system);
    const firstSeen = new Map();
    for (const row of all) if (!firstSeen.has(fold(row.system))) firstSeen.set(fold(row.system), row.t);
    const newSystems = [...systems.keys()].filter((key) => (firstSeen.get(key) ?? 0) >= start).length;

    // -- sessions, and who stood watch --
    const sessions = [];
    for (const session of sources.sessions || []) {
      const began = epoch((session || {}).started);
      if (began === null || !(start <= began && began < end)) continue;
      const ended = epoch(session.ended) || began;
      sessions.push({began, length: Math.max(0, Math.min(SESSION_CAP_S, ended - began)), session});
    }
    sessions.sort((a, b) => a.began - b.began);
    const hours = sessions.reduce((sum, row) => sum + row.length, 0) / 3600;
    const watchOf = (session) => {
      const many = (session.companions || []).filter(Boolean);
      return String(session.companion || many[many.length - 1] || "");
    };
    const watched = new Counter();
    for (const row of sessions) { const who = watchOf(row.session); if (who) watched.add(who, row.length); }
    const speaks = (who) => CREW.includes(who) || String(who).startsWith("plugin-");
    const main = (watched.mostCommon().map(([who]) => who).find(speaks)) || "watcher";
    const narratorAt = (t) => {
      if (t === null || t === undefined) return main;
      const during = sessions.find((row) => row.began <= t && t < row.began + Math.max(row.length, 60));
      const who = during ? watchOf(during.session) : "";
      return speaks(who) ? who : main;
    };

    // -- the days --
    const days = new Map();
    const dayOf = (t) => {
      const key = dateKey(local(t));
      if (!days.has(key)) days.set(key, {date: key, ly: 0, jumps: 0, hours: 0, sessions: [], systems: [], more: 0, first: null, last: null,
        firsts: [], first_count: 0, bio: [], codex: [], deaths: [], docked: [], landed: 0, sold: 0, postcards: [], crew: []});
      return days.get(key);
    };
    for (const row of inside) {
      const today = dayOf(row.t);
      if (row.kind === "" && row.ly <= 300) { today.jumps += 1; today.ly += row.ly; }
      if (!today.first) today.first = row.pos.map((value) => round(value, 1));
      today.last = row.pos.map((value) => round(value, 1));
      if (today.systems.length < 24) { if (!today.systems.includes(row.system)) today.systems.push(row.system); } else today.more += 1;
    }
    for (const row of sessions) {
      const today = dayOf(row.began);
      const who = watchOf(row.session);
      today.hours += row.length / 3600;
      today.sessions.push({began: Math.round(row.began), hours: round(row.length / 3600, 1), ship: String(row.session.ship_name || row.session.ship || ""), crew: who});
      if (who && !today.crew.includes(who)) today.crew.push(who);
      today.sold += whole(row.session.exploration_sales) + whole(row.session.biology_sales) + Math.max(0, whole(row.session.trade_profit));
    }

    // -- discoveries --
    const bodies = (sources.bodies || []).filter((body) => body && typeof body === "object");
    const firsts = bodies.filter((body) => body.was_discovered === false);
    for (const body of firsts) {
      const when = Number(body.when);
      if (!Number.isFinite(when) || when < start || when >= end) continue;
      const today = dayOf(when);
      today.first_count += 1;
      if (today.firsts.length < 6) today.firsts.push(String(body.full_name || body.name || ""));
    }
    const sessionRows = sessions.map((row) => row.session);
    const firstCount = Math.max(firsts.length, sessionRows.reduce((sum, session) => sum + whole(session.first_discoveries), 0));
    const mapped = bodies.filter((body) => body.dss_complete && !body.is_star).length;
    const footfalls = bodies.filter((body) => body.first_footfall).length;

    // -- life and the Codex, from the sessions' notes --
    const species = new Counter();
    const speciesFirst = new Map();
    const codexKinds = new Counter();
    let codexEntries = 0;
    for (const session of sessionRows) {
      codexEntries += whole(session.codex);
      for (const item of session.highlights || []) {
        const when = item && typeof item === "object" ? epoch(item.timestamp) : null;
        if (when === null || !(start <= when && when < end)) continue;
        if (item.kind === "BIO") {
          const name = String(item.title || "");
          species.add(name);
          if (!speciesFirst.has(name)) speciesFirst.set(name, when);
          const today = dayOf(when);
          if (today.bio.length < 8 && !today.bio.includes(name)) today.bio.push(name);
        } else if (item.kind === "CODEX") {
          const title = String(item.title || "");
          const detail = fold(item.detail || "");
          codexKinds.add(detail.includes("xeno") ? "xeno" : detail.includes("astronomical") || detail.includes("stellar") ? "stellar"
            : GEOLOGY.some((word) => fold(title).includes(word)) ? "geology" : "life");
          const today = dayOf(when);
          if (today.codex.length < 8 && !today.codex.includes(title)) today.codex.push(title);
        }
      }
    }
    const analysed = sessionRows.reduce((sum, session) => sum + whole(session.bio_analyses), 0);

    // -- the journal's events --
    const happened = (sources.events || []).filter((row) => row && typeof row === "object" && start <= Number(row.t || 0) && Number(row.t || 0) < end);
    const of = (...wanted) => happened.filter((row) => wanted.includes(row.e));
    const bounties = of("Bounty");
    const bonds = of("FactionKillBond", "CapShipBond");
    const kills = of("Bounty", "FactionKillBond").length;
    const combatCr = [...bounties, ...bonds].reduce((sum, row) => sum + whole(row.v), 0);
    const died = of("Died");
    const deaths = Math.max(died.length, sessionRows.reduce((sum, session) => sum + whole(session.deaths), 0));
    const missions = of("MissionCompleted");
    for (const row of died) dayOf(row.t).deaths.push(row.n || "");
    for (const row of of("Docked")) { const today = dayOf(row.t); if (row.n && today.docked.length < 8 && !today.docked.includes(row.n)) today.docked.push(row.n); }
    for (const row of of("Touchdown")) dayOf(row.t).landed += 1;

    // -- money --
    const exploreCr = sessionRows.reduce((sum, session) => sum + whole(session.exploration_sales), 0);
    const bioCr = sessionRows.reduce((sum, session) => sum + whole(session.biology_sales), 0);
    let tradeCr = sessionRows.reduce((sum, session) => sum + whole(session.trade_profit), 0);
    let minedCr = 0;
    let sells = (sources.trades || []).filter((trade) => trade && typeof trade === "object" && String(trade.kind) === "sell" && trade.profit !== null && trade.profit !== undefined);
    if (sells.length) {
      minedCr = sells.filter((trade) => !whole(trade.avg_paid)).reduce((sum, trade) => sum + whole(trade.total || trade.profit), 0);
      sells = sells.filter((trade) => whole(trade.avg_paid));
      tradeCr = sells.reduce((sum, trade) => sum + whole(trade.profit), 0);
    }
    const missionCr = missions.reduce((sum, row) => sum + whole(row.v), 0);
    const earnings = [["exploration data", exploreCr], ["exobiology", bioCr], ["trade", Math.max(0, tradeCr)], ["mining", minedCr],
      ["bounties and bonds", combatCr], ["missions", missionCr]].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
    const credits = earnings.reduce((sum, [, value]) => sum + value, 0);

    // -- regions and home --
    const regionNames = new Map();
    const regionCount = new Counter();
    for (const row of inside) {
      const key = fold(row.system);
      if (!regionNames.has(key)) { const found = regionOf(...row.pos); regionNames.set(key, found ? found[1] : ""); }
      if (regionNames.get(key)) regionCount.add(regionNames.get(key));
    }
    const visitDays = new Map();
    for (const row of inside) {
      const key = fold(row.system);
      if (!visitDays.has(key)) visitDays.set(key, new Set());
      visitDays.get(key).add(dateKey(local(row.t)));
    }
    const homeKey = [...visitDays.keys()].sort((a, b) => visitDays.get(b).size - visitDays.get(a).size)[0];
    const home = homeKey && visitDays.get(homeKey).size >= 3 ? {system: systems.get(homeKey), days: visitDays.get(homeKey).size} : null;

    // -- postcards --
    for (const card of sources.postcards || []) {
      const at = Number(card.at || 0);
      if (start <= at && at < end) dayOf(at).postcards.push({id: String(card.id || ""), title: String(card.title || "")});
    }

    // -- the verdict --
    const bgs = (sources.bgs || []).filter((row) => row && typeof row === "object" && row.faction);
    const factions = new Counter();
    for (const row of bgs) factions.add(String(row.faction));
    const homeShare = home && inside.length >= 10 ? (inside.filter((row) => fold(row.system) === homeKey).length / inside.length) : 0;
    const scores = {
      pathfinder: Math.log2(1 + firstCount / 250) + Math.log2(1 + ly / 20000),
      naturalist: Math.log2(1 + analysed / 10),
      merchant: Math.log2(1 + Math.max(0, tradeCr) / 1e8),
      miner: Math.log2(1 + minedCr / 1e8),
      warrior: Math.log2(1 + kills / 25) + Math.log2(1 + combatCr / 5e7),
      diplomat: Math.log2(1 + bgs.length / 25),
      wanderer: Math.log2(1 + regionCount.size / 3),
      homebody: homeShare * 8,
      survivor: Math.log2(1 + deaths / 2),
    };
    let archetype = ARCHETYPES.reduce((best, name) => (scores[name] > scores[best] ? name : best), ARCHETYPES[0]);
    if (scores[archetype] <= 0) archetype = "wanderer";
    const title = words(TITLES[archetype][pick("title") % TITLES[archetype].length]);
    const verdictFields = {firsts: thousands(firstCount), ly: thousands(ly), bio: thousands(analysed), credits: creditsWords(credits),
      mined: creditsWords(minedCr), kills: thousands(kills), bgs: thousands(bgs.length), top_faction: factions.size ? factions.mostCommon(1)[0][0] : "them",
      regions: regionCount.size, home: home ? home.system : "home", deaths};
    const verdictLines = VERDICTS[nature][archetype];
    const verdict = words(`${lines.fill(verdictLines[pick("verdict") % verdictLines.length], verdictFields)} ${CLOSERS[nature][pick("closer") % CLOSERS[nature].length]}`);

    // -- the film --
    const chapters = [];
    const chapter = (id, fields) => {
      const at = fields.at ?? null;
      const who = fields.as || narratorAt(at);
      const text = fields.text || words(lines.narrate(id, who, fields.say || {}, pick(id)));
      // `say` and `pick` let the page tell it in another narrator's words (the film's options).
      chapters.push({id, kicker: fields.kicker || "", title: words(fields.title || ""), at, place: fields.place || null, shot: fields.shot || "close",
        figures: fields.figures || [], narration: {as: who, text}, say: fields.text ? null : fields.say || {}, pick: pick(id), ...(fields.extra || {})});
    };
    const empty = !inside.length && !sessions.length;
    const daysFlown = days.size;
    let song_of_year = null;
    if (!empty) {
      chapter("opening", {kicker: trip ? "AN EXPEDITION" : `CMDR ${commander}`.trim().toUpperCase(), title: trip ? trip.name : `Your ${eliteYear}`, shot: "galaxy", as: main,
        say: {year: trip ? trip.name : eliteYear, days: thousands(daysFlown)}, figures: [{value: thousands(daysFlown), label: "DAYS IN THE BLACK"}]});
      if (inside.length) {
        const first = inside[0];
        chapter("began", {kicker: "WHERE IT BEGAN", title: first.system, at: first.t, place: placeAt(first.t),
          say: {system: first.system, date: dayText(first.t)}, figures: [{value: dayText(first.t), label: WEEKDAYS[local(first.t).getDay()].toUpperCase()}]});
      }
      if (jumps.length >= 2) {
        const compared = comparison(ly);
        chapter("road", {kicker: "THE ROAD", title: `${thousands(ly)} light years`, shot: "route", at: null,
          say: {ly: thousands(ly), jumps: thousands(jumps.length), systems: thousands(systems.size), times: compared.times, trip: compared.words},
          figures: [{value: thousands(ly), label: "LIGHT YEARS"}, {value: thousands(jumps.length), label: "JUMPS"}, {value: thousands(systems.size), label: "SYSTEMS"},
            ...(newSystems ? [{value: thousands(newSystems), label: "NEW TO YOU"}] : [])]});
      }
      if (inside.length) {
        const far = inside.reduce((best, row) => (Math.hypot(...row.pos) > Math.hypot(...best.pos) ? row : best), inside[0]);
        const distance = Math.hypot(...far.pos);
        if (distance >= 1000) {
          const region = regionOf(...far.pos);
          chapter("furthest", {kicker: "THE FURTHEST YOU WENT", title: far.system, at: far.t, place: placeAt(far.t),
            say: {system: far.system, distance: thousands(distance), region: region ? region[1] : "the deep", date: dayText(far.t)},
            figures: [{value: thousands(distance), label: "LIGHT YEARS FROM SOL"}, ...(region ? [{value: region[1], label: "REGION"}] : []), {value: dayText(far.t), label: "REACHED"}]});
        }
      }
      const ranked = bodies.map((body) => [rareRank(body), body]).filter(([rank]) => rank[0])
        .sort((a, b) => (b[0][0] + (b[1].was_discovered === false ? 5 : 0)) - (a[0][0] + (a[1].was_discovered === false ? 5 : 0)) || (Number(a[1].when || 0) - Number(b[1].when || 0)));
      if (ranked.length) {
        const [[, label], body] = ranked[0];
        const name = String(body.full_name || body.name || "");
        const at = Number(body.when) || null;
        const place = placeOf(body.system) || (at ? placeAt(at) : null);
        const first = body.was_discovered === false;
        chapter("find", {kicker: "THE RAREST THING YOU FOUND", title: name, at, place,
          say: {name, label, a_label: article(label), A_label: capital(article(label)), firsts: thousands(firstCount),
            first_words: first ? "Nobody had seen it before you." : ""},
          figures: [{value: label.toUpperCase(), label: first ? "FIRST DISCOVERED" : "FOUND"}, ...(firstCount ? [{value: thousands(firstCount), label: "FIRST DISCOVERIES"}] : []),
            ...(mapped ? [{value: thousands(mapped), label: "MAPPED"}] : [])]});
      } else if (firstCount) {
        chapter("firsts", {kicker: "FIRST DISCOVERIES", title: `${thousands(firstCount)} new worlds`, at: null, shot: "route",
          say: {firsts: thousands(firstCount)}, figures: [{value: thousands(firstCount), label: "FIRST DISCOVERIES"}, ...(mapped ? [{value: thousands(mapped), label: "MAPPED"}] : []),
            ...(footfalls ? [{value: thousands(footfalls), label: "FIRST FOOTFALLS"}] : [])]});
      }
      if (analysed) {
        const [top] = species.size ? species.mostCommon(1)[0] : ["life"];
        const at = speciesFirst.get(top) ?? null;
        chapter("life", {kicker: "LIVING THINGS", title: top, at, place: at ? placeAt(at) : null,
          say: {bio: thousands(analysed), species: thousands(Math.max(1, species.size)), kinds: plural(Math.max(1, species.size), "kind"), top,
            codex: thousands(codexEntries)},
          figures: [{value: thousands(analysed), label: "ANALYSED"}, {value: thousands(Math.max(1, species.size)), label: "SPECIES"},
            ...(codexEntries ? [{value: thousands(codexEntries), label: "CODEX ENTRIES"}] : [])]});
      }
      if (home) {
        chapter("home", {kicker: "HOME", title: home.system, place: placeOf(home.system), at: null,
          say: {system: home.system, days: home.days}, figures: [{value: thousands(home.days), label: "DAYS THERE"}]});
      }
      const ships = new Counter();
      const shipTypes = new Map();
      for (const row of sessions) {
        const name = String(row.session.ship_name || "").trim();
        const type = String(row.session.ship || "").trim();
        const key = String(row.session.ship_id || "") || name || type;
        if (!key) continue;
        ships.add(key, row.length);
        if (!shipTypes.has(key)) shipTypes.set(key, {name, type});
      }
      if (ships.size) {
        const [key, seconds] = ships.mostCommon(1)[0];
        const {name, type} = shipTypes.get(key);
        if (seconds >= 3600) {
          const called = name ? `the ${name}` : type ? `your ${type}` : "your ship";
          chapter("ship", {kicker: "THE SHIP OF THE YEAR", title: name || type || "Your ship", shot: "route", at: null,
            say: {ship: called, type: type || "ship", hours: thousands(seconds / 3600)},
            figures: [{value: thousands(seconds / 3600), label: "HOURS ABOARD"}, ...(type && name ? [{value: type.toUpperCase(), label: "TYPE"}] : []),
              ...(ships.size > 1 ? [{value: ships.size, label: "SHIPS FLOWN"}] : [])]});
        }
      }
      if (kills) {
        const biggest = bounties.reduce((best, row) => (!best || whole(row.v) > whole(best.v) ? row : best), null);
        const targets = new Counter();
        for (const row of bounties) if (row.n) targets.add(row.n);
        const at = biggest ? Number(biggest.t) : null;
        chapter("fights", {kicker: "LOUD SKIES", title: `${thousands(kills)} kills`, at, place: at ? placeAt(at) : null,
          say: {kills: thousands(kills), kill_words: plural(kills, "kill"), combat_cr: creditsWords(combatCr)},
          figures: [{value: thousands(kills), label: "KILLS"}, {value: creditsWords(combatCr), label: "CREDITS IN BOUNTIES AND BONDS"},
            ...(targets.size ? [{value: targets.mostCommon(1)[0][0], label: "MOST HUNTED"}] : [])]});
      }
      if (deaths) {
        const killers = new Counter();
        for (const row of died) if (row.n) killers.add(row.n);
        const last = died.length ? died[died.length - 1] : null;
        const nemesis = killers.size ? killers.mostCommon(1)[0][0] : "";
        chapter("losses", {kicker: "LOSSES", title: `${deaths} rebuy${deaths === 1 ? "" : "s"}`, at: last ? last.t : null, place: last ? placeAt(last.t) : null,
          say: {deaths, times: timesWords(deaths), Times: capital(timesWords(deaths)), rebuys: plural(deaths, "rebuy"),
            deaths_words: deaths === 1 ? "One" : thousands(deaths),
            killer_words: nemesis ? `${nemesis} got us${killers.get(nemesis) > 1 ? ` ${timesWords(killers.get(nemesis))}` : ""}.` : ""},
          figures: [{value: deaths, label: "SHIPS LOST"}, ...(nemesis ? [{value: nemesis, label: "NEMESIS"}] : [])]});
      }
      if (credits > 0) {
        chapter("money", {kicker: "THE LEDGER", title: `${creditsWords(credits)} credits`, shot: "route", at: null,
          say: {credits: creditsWords(credits), source: earnings[0][0]},
          figures: earnings.slice(0, 4).map(([label, value]) => ({value: creditsWords(value), label: label.toUpperCase()}))});
      }
      const cards = (sources.postcards || []).filter((card) => start <= Number(card.at || 0) && Number(card.at || 0) < end)
        .map((card) => ({id: String(card.id || ""), title: String(card.title || ""), at: Number(card.at), favourite: Boolean(card.favourite)}));
      if (cards.length) {
        const chosen = [...cards.filter((card) => card.favourite), ...cards.filter((card) => !card.favourite)];
        const tour = thin(chosen.slice(0, 24).sort((a, b) => a.at - b.at), 5).map((card) => ({...card, place: placeAt(card.at)}));
        chapter("postcards", {kicker: "POSTCARDS", title: `${cards.length} postcard${cards.length === 1 ? "" : "s"}`, shot: "tour", at: tour[0].at,
          place: tour[0].place, say: {count: thousands(cards.length), postcards: plural(cards.length, "postcard"), s: cards.length === 1 ? "" : "s",
            times: timesWords(cards.length)}, figures: [{value: thousands(cards.length), label: "KEPT"}], extra: {tour}});
      }
      const crew = crewVoices(sessions, sources.crew || [], start, end, pick("crew"), watchOf);
      if (crew.length) {
        const top = crew[0];
        chapter("crew", {kicker: "THE CREW", title: "In their own words", shot: "galaxy", as: main, at: null,
          say: {top: top.name, hours: thousands(top.hours)},
          figures: crew.slice(0, 4).map((member) => ({value: `${thousands(member.hours)} h`, label: member.name.toUpperCase()})),
          extra: {voices: crew.filter((member) => member.line).slice(0, 4).map((member) => ({as: member.id, name: member.name, text: member.line}))}});
      }
      const plays = (sources.music || []).filter((row) => Array.isArray(row) && row.length >= 4);
      if (plays.length >= 5) {
        const tracks = new Counter();
        const ids = new Map();
        for (const row of plays) {
          const key = JSON.stringify([String(row[2] || "Unknown track"), String(row[3] || "")]);
          tracks.add(key);
          if (!ids.has(key) && row[1]) ids.set(key, String(row[1]));
        }
        const artists = new Counter();
        for (const row of plays) if (row[3]) artists.add(String(row[3]));
        const [topTrack, count] = tracks.mostCommon(1)[0];
        const [song, artist] = JSON.parse(topTrack);
        // The song of the year can be the film's music too (its library track).
        song_of_year = {id: ids.get(topTrack) || "", title: song, artist};
        chapter("music", {kicker: "YOUR SOUNDTRACK", title: song, shot: "galaxy", at: null,
          say: {title: song, artist: artist || "someone", plays: thousands(count), top_artist: artists.size ? artists.mostCommon(1)[0][0] : artist || "someone"},
          figures: [{value: thousands(count), label: "PLAYS"}, ...(artist ? [{value: artist, label: "BY"}] : []), {value: thousands(plays.length), label: "SONGS PLAYED"}],
          extra: {track: song_of_year}});
      }
      chapter("verdict", {kicker: "THE WATCHER'S VERDICT", title, shot: "galaxy", as: "watcher", at: null, text: verdict, extra: {archetype}});
      chapter("finale", {kicker: trip ? trip.name.toUpperCase() : `YOUR ${eliteYear}`, title, shot: "route", as: main, at: null,
        say: {year: trip ? trip.name : eliteYear, ly: thousands(ly)},
        figures: [{value: thousands(ly), label: "LIGHT YEARS"}, {value: thousands(jumps.length), label: "JUMPS"},
          ...(firstCount ? [{value: thousands(firstCount), label: "FIRST DISCOVERIES"}] : []), {value: thousands(hours), label: "HOURS"}]});
    }

    // -- the route, for the galaxy: [x, y, z, t] --
    const route = thin(positioned.map((row) => [round(row.pos[0], 1), round(row.pos[1], 1), round(row.pos[2], 1), Math.round(Math.max(start, row.t))]), ROUTE_POINTS);
    const months = MONTHS.map((name, index) => ({name, ly: 0, jumps: 0, days: 0, hours: 0}));
    for (const row of jumps) { const month = months[local(row.t).getMonth()]; month.ly += row.ly; month.jumps += 1; }
    for (const today of days.values()) { const month = months[Number(today.date.slice(5, 7)) - 1]; month.days += 1; month.hours += today.hours; }
    for (const month of months) { month.ly = Math.round(month.ly); month.hours = round(month.hours, 1); }
    const dayList = [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).map((today) => ({...today, ly: round(today.ly, 1), hours: round(today.hours, 1)}));
    const summary = {title, archetype, ly: Math.round(ly), jumps: jumps.length, carrier_jumps: carrierJumps, systems: systems.size, new_systems: newSystems,
      hours: round(hours, 1), sessions: sessions.length, days: daysFlown, firsts: firstCount, mapped, footfalls, bio: analysed, species: species.size,
      codex: codexEntries, credits, kills, deaths, regions: regionCount.size, home: home ? home.system : "", song: song_of_year};
    return {version: 1, year, elite_year: eliteYear, commander, trip: trip ? {id: trip.id, name: trip.name} : null, empty, window: {start, end},
      nature, main, chapters, verdict: {archetype, title, words: verdict}, summary, route, months, days: dayList, seed};
  }

  /** A chapter's narration told by `who` instead (the film's options): their own words for it, the same line choice.
   *  The verdict stays the Watcher's; "" keeps whoever stood watch. */
  function narrateAs(model, chapter, who) {
    if (!who || !chapter.say) return chapter.narration;
    const text = root.WrappedLines.narrate(chapter.id, who, chapter.say, chapter.pick);
    return text ? {as: who, text: model.trip ? tripWords(text) : text} : chapter.narration;
  }

  /** The crew in their own words: who stood watch (hours), and one thing each of them said in the window. */
  function crewVoices(sessions, crew, start, end, seed, watchOf) {
    const hours = new Counter();
    for (const row of sessions) {
      const many = (row.session.companions || []).filter(Boolean);
      const on = many.length ? many : [watchOf(row.session) || "watcher"];
      for (const who of on) hours.add(who, row.length / 3600 / on.length);
    }
    const out = [];
    for (const member of crew) {
      const said = (member.log || []).filter((row) => Array.isArray(row) && row.length > 2 && start <= Number(row[0] || 0) && Number(row[0] || 0) < end
        && !UNQUOTED.some((part) => String(row[1]).includes(part)) && [...String(row[2])].length >= 24 && [...String(row[2])].length <= 140
        && !String(row[2]).includes("{")).map((row) => String(row[2]));
      if (hours.get(member.id) < 0.05 && !said.length) continue;
      out.push({id: member.id, name: member.name, hours: round(hours.get(member.id), 1), line: said.length ? said[seed % said.length] : ""});
    }
    return out.sort((a, b) => b.hours - a.hours);
  }

  /** Who tells each chapter, as the film's settings have it: {chapter id: who}, "" where a chapter keeps its own.
   *  "watch": whoever stood watch then, unless they aren't in `crew` (then whoever of the crew stood watch most, or the
   *  first of them); "turns": the crew take turns, a chapter each; "one": `one` tells them all. An empty `crew` is the
   *  whole crew. The verdict is always the Watcher's, and a chapter with no words of its own keeps the ones it has. */
  function tellers(model, {mode = "watch", one = "", crew = []} = {}) {
    const out = {};
    const told = (model.chapters || []).filter((chapter) => chapter.say && chapter.id !== "verdict");
    const fallback = crew.includes(model.main) ? model.main : crew[0] || "";
    told.forEach((chapter, index) => {
      const own = chapter.narration?.as || "";
      if (mode === "one") out[chapter.id] = one;
      else if (mode === "turns" && crew.length) out[chapter.id] = crew[index % crew.length];
      else out[chapter.id] = !crew.length || crew.includes(own) ? "" : fallback;
    });
    return out;
  }

  /** The crew chapter's voices, of those in the film (an empty `crew`: all of them). */
  function inTheFilm(chapter, crew = []) {
    const voices = chapter.voices || [];
    return crew.length ? voices.filter((voice) => crew.includes(voice.as)) : voices;
  }

  root.Year = {ELITE_YEARS, MONTHS, WEEKDAYS, EVENTS, CREW, seedOf, epoch, yearBounds, yearsAvailable, yearModel, narrateAs, tellers, inTheFilm,
    compact, thousands, creditsWords, dateKey, dayText, tripWords, rareRank};
})(typeof self !== "undefined" ? self : globalThis);
