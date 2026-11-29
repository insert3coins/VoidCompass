// Void Wrapped's background (it runs while the plugin is on). It keeps your travels and the Captain's Log to hand; when
// the page asks for a year (or an expedition), it gathers everything Void Compass keeps about it, a page at a time
// (your scans, the journals of that year, a file at a time, and every session in them, your music, trades, factions,
// the crew's diaries and orders, postcards), makes the film and the atlas with lib/year.js, and keeps them in
// years/<year>.json for the page. In December your companion tells you the year is wrapped. TALK and !year answer.
importScripts("/lib/lines.js", "/lib/year.js", "/lib/sessions.js");
const Y = self.Year;
const L = self.WrappedLines;
const F = self.Sessions;

const JOURNAL_EVENTS = [...Y.EVENTS, "Commander", "LoadGame"];
const SESSION_QUERY = {event: [...F.EVENTS, "Commander"].join(","), fields: F.FIELDS.join(",")};
const FRESH_MS = 10 * 60 * 1000;
const CACHE_MAX = 7.5 * 1024 * 1024;
// 3: the film and the atlas (lib/year.js), and each session's ship.
const VERSION = 3;

let settings = {};
let arrivals = [];          // [time, system, x, y, z, star class, jump ly, ""|"C"|"L"], oldest first
let sessions = [];          // the Captain's Log's (its newest 250), newest first
let counted = {};           // year -> its sessions, as the journals had them when it was last told
let commander = {name: "", fid: ""};
let nature = "weary";
let years = [];
let regions = {};           // "x,y,z" -> [id, name] | null
let live = false;
let telling = Promise.resolve();
let timer = 0;
let ready = false;          // your travels read (the page waits for this before it says there's nothing)

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const fmt = (value) => Y.thousands(value);
const coordsKey = (x, y, z) => `${x},${y},${z}`;

async function keep(key, value) {
  try {
    await vc.storage.set(key, value);
  } catch (error) {
    vc.warn(`Not kept (${key}):`, error);
  }
}

async function readJSON(name, fallback) {
  try {
    return await vc.files.readJSON(name);
  } catch (_error) {
    return fallback;
  }
}

/** A list from the Local API, a page at a time: by offset (`total` or `done` says when it's all there). */
async function pages(path, key, query = {}, limit = 2000) {
  const rows = [];
  for (;;) {
    const page = await vc.api.get(path, {...query, limit, offset: rows.length});
    const list = page?.[key] || [];
    rows.push(...list);
    if (!list.length || page.done || (page.total !== undefined && rows.length >= Number(page.total))) break;
  }
  return rows;
}

const asRow = (row) => [row.timestamp, row.system, Number(row.position?.[0]) || 0, Number(row.position?.[1]) || 0, Number(row.position?.[2]) || 0,
  row.star_class || "", Number(row.jump_ly) || 0, row.kind === "carrier" ? "C" : row.kind === "location" ? "L" : ""];

/** Your years for the page: a year's sessions as its journals had them, once it's been told (the Log has only 250). */
function listYears() {
  return Y.yearsAvailable(arrivals, sessions).map((row) => ({...row, sessions: Math.max(row.sessions || 0, Number(counted[row.year]) || 0)}));
}

async function loadTravels() {
  arrivals = (await pages("/exploration/route", "arrivals", {}, 5000)).reverse().map(asRow);
  sessions = await pages("/log", "sessions", {}, 200).catch(() => []);
  years = listYears();
  await keep("years", years);
}

async function newestArrivals() {
  const page = await vc.api.get("/exploration/route", {limit: 50}).catch(() => null);
  if (!page) return;
  const last = arrivals.length ? Date.parse(arrivals[arrivals.length - 1][0]) : -Infinity;
  const fresh = (page.arrivals || []).slice().reverse().filter((row) => Date.parse(row.timestamp) > last).map(asRow);
  if (Number(page.total) !== arrivals.length + fresh.length) await loadTravels();
  else arrivals.push(...fresh);
}

async function loadTrips() {
  const answer = await vc.api.get("/expeditions").catch(() => null);
  const trips = (answer?.expeditions || []).filter((row) => Number(row.stats?.jumps || 0) > 0).slice(0, 40)
    .map((row) => ({id: row.id, name: row.name || "Expedition", status: row.status, started: row.started, ended: row.ended,
      jumps: Number(row.stats?.jumps || 0)}));
  await keep("trips", trips);
  return trips;
}

async function loadWho() {
  const found = await vc.api.get("/commander").catch(() => null);
  commander = {name: String(found?.name || ""), fid: String(found?.fid || "")};
  const watcher = await vc.api.get("/watcher").catch(() => null);
  nature = watcher?.personality === "weary" ? "weary" : watcher?.personality ? "normal" : "weary";
}

// -- gathering a year ------------------------------------------------------------------------------------------------
/** The galaxy's region at each place, looked up once (Void Compass works them out; nothing leaves the PC). */
async function resolveRegions(rows) {
  const missing = [];
  const seen = new Set();
  for (const row of rows) {
    const key = coordsKey(row[2], row[3], row[4]);
    if (key in regions || seen.has(key)) continue;
    seen.add(key);
    missing.push([row[2], row[3], row[4]]);
  }
  for (let index = 0; index < missing.length; index += 2000) {
    const batch = missing.slice(index, index + 2000);
    const found = await vc.galaxy.region(batch).catch(() => null);
    if (!Array.isArray(found)) break;
    batch.forEach((point, at) => { regions[coordsKey(...point)] = found[at] ? [found[at].id, found[at].name] : null; });
  }
  if (missing.length) {
    const text = JSON.stringify(regions);
    if (text.length < CACHE_MAX) await vc.files.write("regions.json", text).catch(() => {});
  }
  return (x, y, z) => regions[coordsKey(x, y, z)] ?? null;
}

/** The journals' events from `start` to `end`, a file at a time; each file's are kept until it grows. */
async function journalEvents(start, end, step) {
  const listing = await pages("/journal/files", "files", {}, 1000).catch(() => []);
  const files = listing.filter((file) => {
    const began = file.started ? Date.parse(file.started) / 1000 : null;
    return began === null || (began >= start - 86400 && began < end);
  });
  const buckets = new Map();
  const bucketOf = (file) => (file.started ? String(file.started).slice(0, 4) : "undated");
  for (const file of files) {
    const name = bucketOf(file);
    if (!buckets.has(name)) buckets.set(name, {cache: await readJSON(`events/${name}.json`, {}), dirty: false});
  }
  const matches = (raw) => {
    const [name, fid] = raw.event === "Commander" ? [raw.Name, raw.FID] : [raw.Commander, raw.FID];
    if (commander.fid && fid) return String(commander.fid).toLowerCase() === String(fid).toLowerCase();
    if (commander.name && name) return String(commander.name).toLowerCase() === String(name).toLowerCase();
    return !(commander.name || commander.fid);
  };
  let done = 0;
  const work = files.slice();
  const read = async () => {
    for (let file = work.shift(); file; file = work.shift()) {
      const bucket = buckets.get(bucketOf(file));
      const held = bucket.cache[file.name];
      if (!held || held.bytes !== file.bytes || held.v !== VERSION) {
        const [answer, marked] = await Promise.all([
          vc.api.get("/journal/history", {file: file.name, event: JOURNAL_EVENTS.join(",")}).catch(() => null),
          vc.api.get("/journal/history", {file: file.name, ...SESSION_QUERY}).catch(() => null)]);
        if (answer && marked) {
          const rows = [];
          let active = !(commander.name || commander.fid);
          for (const raw of answer.events || []) {
            if (raw.event === "Commander" || raw.event === "LoadGame") {
              active = matches(raw);
              continue;
            }
            if (!active) continue;
            const row = Y.compact(raw);
            if (row) rows.push(row);
          }
          bucket.cache[file.name] = {v: VERSION, bytes: answer.bytes, rows,
            marks: F.marks(marked.events || [], matches, !(commander.name || commander.fid))};
          bucket.dirty = true;
        }
      }
      done += 1;
      if (done % 10 === 0 || done === files.length) step("Reading your journals", done / Math.max(1, files.length));
    }
  };
  await Promise.all([read(), read(), read(), read()]);
  for (const [name, bucket] of buckets) {
    if (!bucket.dirty) continue;
    const text = JSON.stringify(bucket.cache);
    if (text.length < CACHE_MAX) await vc.files.write(`events/${name}.json`, text).catch((error) => vc.warn("Journal cache not kept:", error));
  }
  const out = [];
  for (const file of files) for (const row of buckets.get(bucketOf(file)).cache[file.name]?.rows || []) if (start <= row.t && row.t < end) out.push(row);
  // The sessions run on from file to file, so they're strung together oldest first.
  const ordered = files.slice().sort((a, b) => String(a.started || "").localeCompare(String(b.started || "")) || a.name.localeCompare(b.name));
  const journeys = F.build(ordered.map((file) => buckets.get(bucketOf(file)).cache[file.name]?.marks || []));
  return {events: out.sort((a, b) => a.t - b.t), sessions: journeys};
}

/** Everything Void Compass keeps about `start` to `end`. */
async function gather(start, end, step) {
  const window = {since: start, until: end};
  step("Your scans", 0);
  const bodies = [];
  for (let after = 0; ;) {
    const page = await vc.api.get("/exploration/scans", {...window, after, limit: 5000}).catch(() => null);
    if (!page) break;
    bodies.push(...(page.bodies || []));
    step("Your scans", Math.min(.95, bodies.length / 50000));
    if (page.done || page.next === after) break;
    after = page.next;
  }
  step("Your music, trades and factions", 0);
  const [music, trades, bgs, crew, orders, postcards] = await Promise.all([
    vc.api.get("/music/diary", window).then((answer) => answer.plays || []).catch(() => []),
    pages("/trading/trades", "trades", window, 5000).catch(() => []),
    pages("/bgs/work", "work", window, 5000).catch(() => []),
    vc.api.get("/crew/diary", window).then((answer) => answer.crew || []).catch(() => []),
    vc.api.get("/orders/history", window).catch(() => ({})),
    vc.deck.data("postcards").then((data) => (data?.rows || []).map((row) => ({id: row.id, title: row.title, at: row.at, favourite: row.favourite})))
      .catch(() => []),
  ]);
  const journals = await journalEvents(start, end, step);
  step("Where you went", 0);
  const regionOf = await resolveRegions(arrivals);
  return {rows: arrivals, sessions: F.merge(journals.sessions, sessions), bodies, postcards, music, trades, bgs, events: journals.events,
    orders, crew, regionOf};
}

// -- telling it --------------------------------------------------------------------------------------------------------
function windowOf(asked) {
  if (asked.trip) {
    const start = Y.epoch(asked.trip.started) || Date.now() / 1000;
    const end = (Y.epoch(asked.trip.ended) || Date.now() / 1000) + 60;
    return {key: `trip-${asked.trip.id}`, year: new Date(start * 1000).getFullYear(), start, end,
      trip: {id: asked.trip.id, name: asked.trip.name || "Expedition", start, end}};
  }
  const [start, end] = Y.yearBounds(asked.year);
  return {key: String(asked.year), year: asked.year, start, end, trip: null};
}

/** What a told year was made from, cheaply: when it changes, it's made again. */
function signature(window) {
  const inside = arrivals.filter((row) => { const when = Y.epoch(row[0]); return when !== null && window.start <= when && when < window.end; });
  const nights = sessions.filter((row) => { const when = Y.epoch(row.started); return when !== null && window.start <= when && when < window.end; });
  return JSON.stringify([VERSION, commander.fid || commander.name, nature, inside.length, inside.length ? inside[inside.length - 1][0] : "",
    nights.length, nights[0]?.ended || "", nights[0]?.jumps || 0]);
}

async function tell(asked, again = false, quiet = false) {
  const window = windowOf(asked);
  const sign = signature(window);
  const held = again ? null : await readJSON(`years/${window.key}.json`, null);
  const current = !window.trip && window.year === new Date().getFullYear();
  if (held && held.sign === sign && (!current || Date.now() - held.at < FRESH_MS)) {
    if (!quiet) vc.send({told: window.key}).catch(() => {});
    return held.model;
  }
  const step = (what, share) => { if (!quiet) vc.send({telling: {key: window.key, what, share}}).catch(() => {}); };
  const sources = await gather(window.start, window.end, step);
  if (!window.trip) {
    const nights = sources.sessions.filter((row) => { const when = Y.epoch(row.started); return when !== null && window.start <= when && when < window.end; }).length;
    if (counted[window.year] !== nights) {
      counted = {...counted, [window.year]: nights};
      await keep("counted", counted);
      years = listYears();
      await keep("years", years);
      if (!quiet) vc.send({years: true}).catch(() => {});
    }
  }
  step("Making the film", 0);
  const model = Y.yearModel(window, sources, {nature, commander: commander.name});
  await vc.files.write(`years/${window.key}.json`, JSON.stringify({sign, at: Date.now(), model}));
  if (!quiet) vc.send({told: window.key}).catch(() => {});
  return model;
}

/** The newest of your travels and the Captain's Log, before a story is told. */
async function catchUp() {
  await newestArrivals().catch(() => {});
  sessions = await pages("/log", "sessions", {}, 200).catch(() => sessions);
  years = listYears();
  await keep("years", years);
}

function queue(asked, again) {
  telling = telling.then(async () => { await catchUp(); return tell(asked, again); }).catch((error) => {
    vc.warn("The year wasn't told:", error);
    vc.send({telling: {key: windowOf(asked).key, error: String(error?.message || error)}}).catch(() => {});
  });
  return telling;
}

// -- December: your year is wrapped ------------------------------------------------------------------------------------
async function notice() {
  const now = new Date();
  const year = now.getMonth() === 11 ? now.getFullYear() : now.getMonth() === 0 ? now.getFullYear() - 1 : null;
  if (year === null || !live || settings.notice === false) return;
  const noticed = Number(await vc.storage.get("noticed_year")) || 0;
  if (noticed >= year) return;
  const row = years.find((item) => item.year === year);
  if (!row || row.jumps < 20) return;
  await keep("noticed_year", year);
  const elite = year + Y.ELITE_YEARS;
  vc.say(L.wrapped({year: elite}, nature === "weary"), {speak: true, heading: `YOUR ${elite}, WRAPPED`}).catch(() => {});
  vc.notify(`YOUR ${elite} IS WRAPPED`, "Your year in the black, as a film across the galaxy: Void Wrapped, under PLUGINS.", {seconds: 14}).catch(() => {});
}

// -- TALK and your stream chat ----------------------------------------------------------------------------------------
function summaryText(model, our = false) {
  const summary = model?.summary;
  if (!summary || model.empty) return "Nothing flown this year yet.";
  const parts = [`${fmt(summary.ly)} light years in ${plural(summary.jumps, "jump")}`,
    summary.firsts ? `${fmt(summary.firsts)} first discover${summary.firsts === 1 ? "y" : "ies"}` : "",
    summary.hours ? `${fmt(summary.hours)} hours` : ""].filter(Boolean);
  return `${our ? "Our" : "Your"} ${model.elite_year} so far: ${parts.join(", ")}. ${summary.title}.`;
}

vc.on("command", async ({id}) => {
  if (id !== "year") return;
  const model = await tell({year: new Date().getFullYear()}, false, true).catch(() => null);
  vc.talk.reply(model ? summaryText(model) : "I couldn't gather your year just now.").catch(() => {});
});

vc.on("stream", async ({id, ask}) => {
  if (id !== "year" || !settings.stream) return;
  const model = await tell({year: new Date().getFullYear()}, false, true).catch(() => null);
  if (model) vc.stream.reply(ask, summaryText(model, true)).catch((error) => vc.warn("No answer in chat:", error));
});

// -- listening -----------------------------------------------------------------------------------------------------------
vc.on("message", async (data) => {
  // A page that opened before your travels were read asks; it's told once they are (start() tells it then too).
  if (data?.hello && ready) vc.send({years: true}).catch(() => {});
  if (data?.tell) {
    const asked = data.tell.trip ? {trip: ((await vc.storage.get("trips")) || []).find((row) => row.id === data.tell.trip) || {id: data.tell.trip}}
      : {year: Number(data.tell.year)};
    queue(asked, Boolean(data.again));
  }
});
vc.on("journal", (event) => {
  if (event.event !== "FSDJump" && event.event !== "CarrierJump") return;
  live = true;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    await newestArrivals().catch(() => {});
    years = listYears();
    await keep("years", years);
    notice();
  }, 4000);
});
vc.on("settings", (next) => { settings = next || {}; });
vc.on("commander", () => start());

async function start() {
  ready = false;
  try {
    settings = (await vc.settings.get()) || {};
    regions = await readJSON("regions.json", {});
    counted = (await vc.storage.get("counted")) || {};
    live = false;
    await loadWho();
    await loadTravels();
    await loadTrips().catch(() => []);
    vc.log(`Your years: ${years.map((row) => row.elite_year).join(", ") || "none yet"}.`);
  } catch (error) {
    vc.error("Void Wrapped didn't start:", error);
    vc.send({years: true, error: String(error?.message || error)}).catch(() => {});
    return;
  } finally {
    ready = true;
  }
  vc.send({years: true}).catch(() => {});
}

start();
