// Your Constellation's background (it runs while the plugin is on). It reads your travels a page at a time (every
// arrival, the Captain's Log, your postcards and time capsules), works out your sky with lib/constellation.js and keeps
// it in sky.json for the page; has your companion name each constellation you finish (on your next jump, never as Void
// Compass starts); marks its stars on the Galactic Atlas and the minimap; and answers TALK, its key and !constellation.
importScripts("/lib/constellation.js", "/lib/lines.js");
const C = self.Constellation;
const L = self.CrewLines;

const SOURCE = {"Every stay": "every"};
const SHAPE = {"True to the map": "map"};
const NIGHTS_EVERY_MS = 10 * 60 * 1000;
const FILE_MAX = 7.5 * 1024 * 1024;

let settings = {};
let arrivals = [];        // [time, system, x, y, z, star class], oldest first: the travel history's
let nights = {sessions: [], postcards: [], capsules: [], at: 0};
let weary = false;        // the Watcher's nature (its legends and lines)
let nature = "normal";    // the legends'
let sky = [];
let regions = {};         // a constellation's centre ("x,y,z") -> the galaxy's region there
let live = false;         // a jump since it started: only then is a finished constellation named aloud
let tonight = null;
let written = "";
let placed = "";
let timer = 0;

const choices = () => C.options({stars: settings.stars, linger_min: settings.linger_min,
  source: SOURCE[settings.source] || "session", shape: SHAPE[settings.shape] || "branching"});
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const hours = (seconds) => (seconds >= 3600 ? `${(seconds / 3600).toFixed(1)} hours` : plural(Math.round(seconds / 60), "minute"));
const centreKey = (centre) => centre.map((value) => C.pyRound(value, 1)).join(",");

async function keep(key, value) {
  try {
    await vc.storage.set(key, value);
  } catch (error) {
    vc.warn(`Not kept (${key}):`, error);
  }
}

// -- reading your travels --------------------------------------------------------------------------------------------
/** A list from the Local API, a page at a time. */
async function pages(path, key, limit) {
  const rows = [];
  let total = Infinity;
  while (rows.length < total) {
    const page = await vc.api.get(path, {limit, offset: rows.length});
    const list = page?.[key] || [];
    if (!list.length) break;
    rows.push(...list);
    total = Number(page.total ?? rows.length);
  }
  return rows;
}

const asRow = (arrival) => [arrival.timestamp, arrival.system, Number(arrival.position?.[0]) || 0, Number(arrival.position?.[1]) || 0,
  Number(arrival.position?.[2]) || 0, arrival.star_class || ""];

async function loadArrivals() {
  arrivals = (await pages("/exploration/route", "arrivals", 5000)).reverse().map(asRow);
}

/** After a jump: the travel history's newest arrivals (all of it again if it changed underneath, a new commander). */
async function newestArrivals() {
  const page = await vc.api.get("/exploration/route", {limit: 50}).catch(() => null);
  if (!page) return;
  const last = arrivals.length ? Date.parse(arrivals[arrivals.length - 1][0]) : -Infinity;
  const fresh = (page.arrivals || []).slice().reverse().filter((row) => Date.parse(row.timestamp) > last).map(asRow);
  if (Number(page.total) !== arrivals.length + fresh.length) await loadArrivals();
  else arrivals.push(...fresh);
}

/** What hangs on the stars: the Captain's Log's sessions, your postcards and time capsules (every ten minutes). */
async function loadNights(force = false) {
  if (!force && Date.now() - nights.at < NIGHTS_EVERY_MS) return;
  const [sessions, postcards, capsules] = await Promise.all([
    pages("/log", "sessions", 200).catch(() => []),
    vc.deck.data("postcards").then((data) => (data?.rows || []).map((row) => ({id: row.id, title: row.title, at: row.at}))).catch(() => []),
    vc.api.get("/capsules").then((data) => data?.capsules || []).catch(() => []),
  ]);
  nights = {sessions, postcards, capsules, at: Date.now()};
}

async function loadNature() {
  const watcher = await vc.deck.data("watcher").catch(() => null);
  weary = watcher?.nature === "weary";
  const chosen = settings.legends || "As your companion would tell them";
  nature = chosen === "Weary" ? "weary" : chosen === "Plain" ? "normal" : weary ? "weary" : "normal";
}

// -- the sky ---------------------------------------------------------------------------------------------------------
/** sky.json, small enough to keep: the oldest nights go first when a long history makes it too big. */
function bookText(book) {
  let text = JSON.stringify(book);
  for (const keep of [3, 2, 1, 0]) {
    if (text.length <= FILE_MAX) break;
    for (const item of book.sky) for (const star of item.stars) star.nights = (star.nights || []).slice(0, keep);
    text = JSON.stringify(book);
  }
  return text;
}

async function compute() {
  const choice = choices();
  sky = C.constellations(arrivals, nature, choice, nights.sessions, nights.postcards, nights.capsules,
    (centre) => regions[centreKey(centre)] || "");
  // The regions not yet known, asked for at once (Void Compass works them out; nothing goes anywhere).
  const missing = sky.filter((item) => !(centreKey(item.centre) in regions));
  if (missing.length) {
    const found = await vc.galaxy.region(missing.map((item) => item.centre)).catch(() => null);
    if (Array.isArray(found)) {
      missing.forEach((item, index) => {
        item.region = found[index]?.name || "";
        regions[centreKey(item.centre)] = item.region;
      });
      keep("regions", regions);
    }
  }
  const book = {per: choice.per, shape: choice.shape, nature, sky, almanac: C.almanac(sky), arrivals: arrivals.length};
  const text = bookText(book);
  if (text !== written) {
    await vc.files.write("sky.json", text);
    written = text;
    vc.send({sky: Date.now()}).catch(() => {});
  }
  updateTonight();
  await named();
  places();
}

function updateTonight() {
  const next = C.tonight(arrivals.slice(-4000), choices().linger_min * 60);
  if (JSON.stringify(next) === JSON.stringify(tonight)) return;
  tonight = next;
  keep("tonight", tonight);
  vc.send({tonight: true}).catch(() => {});
}

/** A constellation finished since it last looked: your companion names it, on a jump (the first look only counts). */
async function named() {
  const choice = choices();
  const done = sky.filter((item) => item.complete);
  const signature = `${choice.per}|${choice.linger_min}|${choice.source}`;
  const was = await vc.storage.get("named");
  if (!was || typeof was !== "object" || was.signature !== signature || done.length < was.count) {
    await keep("named", {count: done.length, signature});
    return;
  }
  if (done.length === was.count || !live) return;
  await keep("named", {count: done.length, signature});
  const newest = done[done.length - 1];
  const count = newest.stars.length;
  vc.feed(`A new constellation: ${newest.name}, ${plural(count, "star")}`, {tag: "SKY"}).catch(() => {});
  if (settings.companion === false) return;
  try {
    await vc.say(L.named({name: newest.name, count}, weary), {speak: true, heading: "A NEW CONSTELLATION"});
  } catch (_error) {
    vc.notify("A new constellation", `${newest.name}: ${plural(count, "star")}. It's on Your Constellation.`, {seconds: 10}).catch(() => {});
  }
}

/** Its stars on the Galactic Atlas and the minimap: the newest constellation's, or every one's. */
function places() {
  const which = settings.atlas || "Your newest constellation";
  const shown = which === "None" ? [] : which === "Every constellation" ? sky.slice().reverse() : sky.slice(-1);
  const where = new Map();
  for (const row of arrivals) where.set(C.fold(row[1]), [row[2], row[3], row[4]]);
  const notes = [];
  for (const item of shown) {
    item.stars.forEach((star, index) => {
      const coords = where.get(item.keys[index]);
      if (!coords || notes.length >= 480) return;
      notes.push({id: `${item.index}:${item.keys[index]}`, system: star.system, coords,
        label: `✧ ${star.designation} ${item.name.replace(/^The /, "")}`,
        text: `${star.designation} in ${item.name}, your constellation: you stayed ${hours(star.dwell)}${star.visits > 1 ? ` over ${star.visits} visits` : ""}`});
    });
  }
  const text = JSON.stringify(notes);
  if (text === placed) return;
  placed = text;
  vc.places.set(notes).catch((error) => vc.warn("Places not set:", error));
}

function soon(delay = 4000) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      await newestArrivals();
      await loadNights();
      await compute();
    } catch (error) {
      vc.warn("The sky wasn't worked out:", error);
    }
  }, delay);
}

// -- what you say, its key and your stream chat ----------------------------------------------------------------------
function newestText() {
  const item = sky[sky.length - 1];
  if (!item) return "No constellations yet. Stay somewhere a while and it becomes your first star.";
  const brightest = item.stars.find((star) => star.designation === "α") || item.stars[0];
  const growth = item.complete ? `finished, ${plural(item.stars.length, "star")}` : `${item.stars.length} of ${choices().per} stars so far`;
  return `Your newest constellation is ${item.name}: ${growth}. Its brightest star is ${brightest.system}.`;
}

function tonightText() {
  if (!tonight) return "We're not flying just now.";
  const linger = choices().linger_min;
  return `${tonight.when} so far: ${tonight.system}, ${plural(tonight.minutes, "minute")}${tonight.here ? " and counting" : ""}. `
    + (tonight.lingering ? "That's your next star, unless you stay somewhere longer."
      : `Stay ${linger} minutes somewhere and it becomes a star.`);
}

function countText() {
  if (!sky.length) return "None yet: your first star comes from the first place you stay a while.";
  const finished = sky.filter((item) => item.complete).length;
  const stars = sky.reduce((sum, item) => sum + item.stars.length, 0);
  return `${plural(sky.length, "constellation")}, ${finished} finished, ${plural(stars, "star")} in all. `
    + `The first was ${sky[0].name}${sky.length > 1 ? `; the newest is ${sky[sky.length - 1].name}` : ""}.`;
}

const reply = (text) => vc.talk.reply(text).catch((error) => vc.warn("No reply:", error));

vc.on("command", ({id}) => {
  if (id === "newest") return reply(newestText());
  if (id === "tonight") return reply(tonightText());
  if (id === "count") return reply(countText());
  return undefined;
});

vc.on("hotkey", ({id}) => {
  if (id !== "tonight") return undefined;
  return vc.notify("Your Constellation", `${tonightText()} ${newestText()}`.slice(0, 280), {seconds: 10}).catch(() => {});
});

vc.on("stream", ({id, ask}) => {
  if (id !== "constellation" || !settings.stream) return undefined;
  const item = sky[sky.length - 1];
  const text = item ? `${newestText().replace(/^Your newest/, "Our newest")} ${tonight?.lingering ? `Tonight's star so far: ${tonight.system}.` : ""}`
    : "No constellations yet: the first star comes from the first place we stay a while.";
  return vc.stream.reply(ask, text.trim()).catch((error) => vc.warn("No answer in chat:", error));
});

// -- listening ---------------------------------------------------------------------------------------------------------
vc.on("journal", (event) => {
  if (event.event === "FSDJump" || event.event === "CarrierJump") live = true;
  soon();
});
vc.on("message", async (data) => {
  if (!data?.refresh) return;
  await loadNights(true);
  await loadNature();
  written = "";
  await compute();
});
vc.on("settings", async (next) => {
  settings = next || {};
  await loadNature();
  await compute();
});
vc.on("commander", () => start());
setInterval(updateTonight, 60 * 1000);

async function start() {
  settings = (await vc.settings.get()) || {};
  regions = (await vc.storage.get("regions")) || {};
  tonight = null;
  written = "";
  placed = "";
  live = false;
  await Promise.all([loadArrivals(), loadNights(true), loadNature()]);
  await compute();
  vc.log(`Your sky: ${countText()}`);
}

start().catch((error) => vc.error("Your Constellation didn't start:", error));
