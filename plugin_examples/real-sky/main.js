// Real Sky's background (it runs while the plugin is on). It follows where you go and works out where each place sits
// in Earth's sky; keeps "here" for the pages and the panel; collects the constellations you fly into; puts real stars
// where Void Compass shows places (Jump Info along your route, Explore, real planets on the Survey overlay); marks the
// nearest real planet systems on the Galactic Atlas and the minimap; and answers TALK, its keys and !sky in chat.
importScripts("/lib/sky.js", "/lib/catalog.js");
const S = self.Sky;
const R = self.RealSky;
const ALL = 88;

let settings = {};
let here = null;          // where you are, described (storage "here": the pages and the panel draw it)
let info = null;          // what the catalogues know about it
let game = {};            // the game's own star here: {type, absolute}, from the jump and the arrival scan
let bodies = [];          // the game's planets here: {name, period_d}
let collected = {};       // constellation -> {system, at}: the first system you reached in its part of Earth's sky
let visited = {};         // real stars you've been to: HIP number -> {s: system, t: when}
let route = [];           // notes for the real stars on your plotted route
let worlds = [];          // notes for the nearest real planet systems (with coordinates, for the Atlas and the minimap)
let worldsFrom = null;
let jumping = {};         // StartJump: the system you're jumping to and its star class
let placesTimer = 0;

const options = () => ({dust: settings.dust !== false, units: settings.units || "Light years"});
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const count = () => Object.keys(collected).length;

async function keep(key, value) {
  try {
    await vc.storage.set(key, value);
  } catch (error) {
    vc.warn(`Not kept (${key}):`, error);
  }
}

// -- where you are ---------------------------------------------------------------------------------------------------
async function arrive(system, coords, quiet = false) {
  if (!system || !Array.isArray(coords)) return;
  if (here && here.system === system && S.distance(here.coords, coords) < 0.01) return;
  game = {type: jumping.system === system ? jumping.type : ""};
  bodies = [];
  info = await R.identify(system, coords);
  here = R.describe(info, game, options());
  await keep("here", here);
  vc.send({here: true}).catch(() => {});
  collect(quiet);
  if (info.star) {
    const fresh = !visited[info.star.hip];
    visited[info.star.hip] = visited[info.star.hip] || {s: system, t: Date.now()};
    if (fresh) await keep("visited", visited);
    if (!quiet && settings.notify !== false) {
      vc.notify(`Real star: ${here.title}`, (info.star.note || here.sentence).slice(0, 220), {seconds: 10}).catch(() => {});
    }
  }
  cue();
  await nearWorlds(coords);
  schedulePlaces();
}

async function redescribe() {
  if (!info) return;
  const matches = here?.matches || [];
  here = {...R.describe(info, game, options()), matches};
  await keep("here", here);
  vc.send({here: true}).catch(() => {});
}

function collect(quiet) {
  const abbr = info?.constellation?.abbr;
  if (!abbr || collected[abbr]) return;
  collected[abbr] = {system: info.system, at: Date.now()};
  keep("collected", collected);
  vc.send({collection: true}).catch(() => {});
  if (quiet || settings.collect === false) return;
  vc.notify("Real Sky", `New constellation: ${info.constellation.name}. ${count()} of ${ALL} collected.`, {seconds: 8}).catch(() => {});
  if (settings.chime) vc.sound.play("sounds/collect.wav", {volume: 0.6}).catch(() => {});
}

// The game's planets, set beside NASA's as you scan them.
async function scanned(event) {
  if (!here || (event.StarSystem && event.StarSystem !== here.system)) return;
  if (event.StarType && Number(event.DistanceFromArrivalLS) === 0) {
    game = {type: event.StarType, absolute: Number.isFinite(event.AbsoluteMagnitude) ? event.AbsoluteMagnitude : null};
    await redescribe();
    return;
  }
  if (!event.PlanetClass || !Number.isFinite(event.OrbitalPeriod) || !info?.host) return;
  bodies = bodies.filter((row) => row.name !== event.BodyName).concat({name: event.BodyName, period_d: event.OrbitalPeriod / 86400});
  const matches = R.matchPlanets(info.host, bodies);
  if (matches.length === (here.matches || []).length) return;
  here.matches = matches;
  await keep("here", here);
  vc.send({here: true}).catch(() => {});
  for (const match of matches.filter((row) => row.body === event.BodyName)) {
    vc.notify("Real Sky", `${match.body} is ${match.planet}: a real planet, confirmed by NASA.`, {seconds: 10}).catch(() => {});
  }
  cue();
  schedulePlaces();
}

// -- in Void Compass's own pages and overlays ---------------------------------------------------------------------------
function routeLine(found) {
  const bright = R.brightness(found, {}, options());
  return [found.star ? `Real star: ${R.title(found)}` : `NASA knows it: ${found.host.name}`,
    found.constellation ? `from Earth in ${found.constellation.name}${bright ? `, magnitude ${S.magText(bright.mag)}` : ""}` : "",
    found.host ? `${plural(found.host.planets.length, "confirmed planet")}` : ""].filter(Boolean).join(" · ");
}

async function plotted(data) {
  const stops = (data?.Route || data?.route || []).slice(1, 80);
  const notes = [];
  for (const stop of stops) {
    const name = stop.StarSystem || stop.system;
    const coords = stop.StarPos || stop.coords;
    if (!name || !Array.isArray(coords) || S.procedural(name)) continue;
    const found = await R.identify(name, coords);
    if (!found.star && !found.host) continue;
    notes.push({id: `route:${name}`, system: name, coords, text: routeLine(found), label: `★ ${found.star?.name || name}`});
  }
  route = notes;
  schedulePlaces();
}

async function nearWorlds(coords) {
  if (settings.atlas === false) {
    worlds = [];
    return;
  }
  if (worldsFrom && S.distance(worldsFrom, coords) < 150) return;
  worldsFrom = coords;
  worlds = (await R.nearestWorlds(coords, 150)).map(({host}) => ({
    id: `world:${host.name}`, system: R.gameNames(null, host)[0] || host.name, coords: host.game, label: `◎ ${host.name}`,
    text: `Real planets: ${host.name}, ${plural(host.planets.length, "planet")} confirmed by NASA`}));
}

function placeNotes() {
  const notes = [];
  if (settings.places !== false && here && (info?.star || info?.host)) {
    notes.push({id: "here", system: here.system, coords: here.coords, label: `★ ${info.star?.name || "Real star"}`,
      text: [here.sentence, info.host ? `NASA has confirmed ${plural(info.host.planets.length, "planet")} here.` : ""].filter(Boolean).join(" ")});
    for (const match of here.matches || []) {
      notes.push({id: `body:${match.body}`, system: here.system, body: match.body, label: `Real: ${match.planet}`,
        text: `${match.planet}: confirmed by NASA. Its year: ${match.period_d.toFixed(2)} days (the game's ${match.game_period_d.toFixed(2)}).`});
    }
    notes.push(...route);
  } else if (settings.places !== false) {
    notes.push(...route);
  }
  if (settings.atlas !== false) notes.push(...worlds);
  return notes.slice(0, 480);
}

function schedulePlaces() {
  clearTimeout(placesTimer);
  placesTimer = setTimeout(() => vc.places.set(placeNotes()).catch((error) => vc.warn("Places not set:", error)), 300);
}

function cue() {
  if (settings.cue === false || !info?.host) return vc.cues.clear("planets").catch(() => {});
  const matched = (here?.matches || []).length;
  return vc.cues.add({id: "planets", title: `NASA has confirmed ${plural(info.host.planets.length, "planet")} at ${info.system}`,
    detail: matched ? `${plural(matched, "of them")} found in the game` : "Scan the planets: Real Sky sets them beside the real ones",
    score: 60, minutes: 120}).catch(() => {});
}

// -- what you say, its keys and your stream chat ---------------------------------------------------------------------------
const reply = (text) => vc.talk.reply(text).catch((error) => vc.warn("No reply:", error));

function realText() {
  if (!here) return "I don't know where we are yet.";
  if (here.sol) return "Sol is as real as it gets.";
  if (here.star) {
    const ly = here.star.ly ? `, ${S.distanceText(here.star.ly, options().units)} from Sol by Hipparcos's measure` : "";
    return `Yes: ${here.title}, a real star${ly}. ${here.star.note || ""}`.trim();
  }
  if (here.host) return `NASA knows it: ${here.host.name}, with ${plural(here.host.planets.length, "confirmed planet")}.`;
  if (here.procedural) return "No: the game's Stellar Forge made this one.";
  return "It isn't in Hipparcos: a real star too faint for it, perhaps, or one the game invented.";
}

async function nearestText() {
  if (!here?.coords) return "I don't know where we are yet.";
  const list = await R.nearestWorlds(here.coords, 2);
  const inside = here.host && list[0] && list[0].host.name === here.host.name;
  const nearest = inside ? list[1] : list[0];
  if (!nearest) return "I can't find one.";
  const name = R.gameNames(null, nearest.host)[0] || nearest.host.name;
  return `${inside ? `We're at one: ${here.host.name}. The next ` : "The "}nearest system with planets NASA has confirmed is ${nearest.host.name}, `
    + `${S.distanceText(nearest.ly, options().units)} away, with ${plural(nearest.host.planets.length, "planet")}. In the galaxy map, try ${name}.`;
}

const skyText = () => (here ? `${here.sentence}${here.best_month ? ` Best seen from Earth around ${here.best_month}.` : ""}` : "I don't know where we are yet.");

vc.on("command", async ({id}) => {
  if (id === "sky") return reply(skyText());
  if (id === "real") return reply(realText());
  if (id === "constellation") {
    if (!here?.constellation) return reply(here?.sol ? "From Sol, every constellation is around us." : "I don't know where we are yet.");
    return reply(`${here.constellation.name}, seen from Earth. You've collected ${count()} of ${ALL} constellations.`);
  }
  if (id === "worlds") return reply(await nearestText());
  if (id === "collection") return reply(`${count()} of ${ALL} constellations collected: ${ALL - count()} to go.`);
  return undefined;
});

vc.on("hotkey", async ({id}) => {
  if (id === "sky") return vc.notify("Real Sky", skyText().slice(0, 240), {seconds: 10}).catch(() => {});
  if (id === "worlds") return vc.notify("Real Sky", (await nearestText()).slice(0, 240), {seconds: 10}).catch(() => {});
  return undefined;
});

vc.on("stream", ({id, ask}) => {
  if (id !== "sky" || !settings.stream || !here) return undefined;
  return vc.stream.reply(ask, here.sentence.replace(/^From Earth, /, "From Earth, our star, ")).catch((error) => vc.warn("No answer in chat:", error));
});

// -- your travels so far: the constellations and real stars of the systems you've visited ---------------------------------
async function catchUp() {
  if ((await vc.storage.get("caught_up")) === 1) return;
  const table = await R.constellations();
  let offset = 0;
  let total = Infinity;
  while (offset < total) {
    const page = await vc.api.get("/exploration/systems", {limit: 1000, offset}).catch(() => null);
    if (!page || !page.systems?.length) break;
    total = Number(page.total) || 0;
    for (const row of page.systems) {
      const where = S.sky(row.position);
      if (!where) continue;
      const at = Date.parse(row.first) || Date.now();
      const abbr = S.constellation(where.ra, where.dec, table);
      if (abbr && (!collected[abbr] || collected[abbr].at > at)) collected[abbr] = {system: row.system, at};
      if (S.procedural(row.system)) continue;
      const found = await R.identify(row.system, row.position);
      if (found.star && (!visited[found.star.hip] || visited[found.star.hip].t > at)) visited[found.star.hip] = {s: row.system, t: at};
    }
    offset += page.systems.length;
  }
  await keep("collected", collected);
  await keep("visited", visited);
  await keep("caught_up", 1);
  vc.send({collection: true}).catch(() => {});
  vc.log(`Caught up with your travels: ${count()} of ${ALL} constellations, ${plural(Object.keys(visited).length, "real star")}.`);
}

// -- listening ------------------------------------------------------------------------------------------------------------
vc.on("journal", (event) => {
  if (event.event === "StartJump" && event.JumpType === "Hyperspace") jumping = {system: event.StarSystem, type: event.StarClass || ""};
  else if (["FSDJump", "CarrierJump", "Location"].includes(event.event)) arrive(event.StarSystem, event.StarPos);
  else if (event.event === "Scan") scanned(event);
});
vc.on("navroute", (data) => plotted(data));
vc.on("settings", async (next) => {
  settings = next || {};
  worldsFrom = null;
  if (here?.coords) await nearWorlds(here.coords);
  await redescribe();
  cue();
  schedulePlaces();
});
vc.on("commander", () => start());

async function start() {
  settings = (await vc.settings.get()) || {};
  collected = (await vc.storage.get("collected")) || {};
  visited = (await vc.storage.get("visited")) || {};
  here = null;
  const where = await vc.api.get("/commander/location").catch(() => null);
  if (where?.system) await arrive(where.system, where.coordinates, true);
  const plot = await vc.api.get("/journal/navroute").catch(() => null);
  if (plot) await plotted(plot);
  catchUp().catch((error) => vc.warn("Couldn't read your travels:", error));
}

start().catch((error) => vc.error("Real Sky didn't start:", error));
