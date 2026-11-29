// Music of the Spheres' background (it runs while the plugin is on). It follows the bodies you scan and keeps the system
// you're in for the pages and the panel; plays the system's tune when you've scanned it all (or as you arrive, or only
// when you ask); listens for harmonies in its orbits, tells you of them and keeps those systems in your album; puts
// harmonies where Void Compass shows places; and answers TALK, its keys and !song in your stream chat.
importScripts("/lib/synth.js", "/lib/spheres.js");
const Y = self.Synth;
const P = self.Spheres;
const ALBUM_MOST = 300;
const HARMONIES_MOST = 1000;

let settings = {};
let system = null;         // {name, coords, bodies, count, complete}
let harmonies = [];        // every harmony you've found: {system, coords, kind, ratio, bodies, off, at}
let album = [];            // the systems you've kept: {name, key, voices, harmonies, at}
let saveTimer = 0;
let placesTimer = 0;

const volume = () => Math.max(0, Math.min(1, Number(settings.volume ?? 55) / 100));
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const fileOf = (name) => `album/${name.replace(/[^A-Za-z0-9 _.-]/g, "_").slice(0, 80)}.json`;

async function keep(key, value) {
  try {
    await vc.storage.set(key, value);
  } catch (error) {
    vc.warn(`Not kept (${key}):`, error);
  }
}

function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await keep("system", system);
    vc.send({system: true}).catch(() => {});
  }, 250);
}

// -- where you are, and what's in it -----------------------------------------------------------------------------------------
function arrive(name, coords) {
  if (!name || system?.name === name) return;
  system = {name, coords: Array.isArray(coords) ? coords : null, bodies: [], count: null, complete: false};
  saveSoon();
  schedulePlaces();
  if (settings.play === "When I arrive") playSoon(true);
}

function scanned(event) {
  if (!system || (event.StarSystem && event.StarSystem !== system.name) || !event.BodyName) return;
  const body = P.fromScan(event);
  const old = system.bodies.find((row) => row.name === body.name);
  body.bio = old?.bio || 0;
  system.bodies = system.bodies.filter((row) => row.name !== body.name).concat(body);
  saveSoon();
  listen();
}

function signals(event) {
  if (!system || !event.BodyName) return;
  const bio = (event.Signals || []).filter((row) => /Biological/i.test(String(row.Type))).reduce((sum, row) => sum + (row.Count || 0), 0);
  const body = system.bodies.find((row) => row.name === event.BodyName);
  if (body && bio) {
    body.bio = Math.max(body.bio || 0, bio);
    saveSoon();
  }
}

// A harmony not heard before: told, kept, and the system kept in the album.
function listen() {
  const found = P.resonances(system.bodies);
  const fresh = found.filter((row) => !harmonies.some((old) => old.system === system.name && old.kind === row.kind
    && old.ratio === row.ratio && old.bodies.join("|") === row.bodies.join("|")));
  if (!fresh.length) return;
  for (const row of fresh) harmonies.push({...row, system: system.name, coords: system.coords, at: Date.now()});
  harmonies = harmonies.slice(-HARMONIES_MOST);
  keep("harmonies", harmonies);
  keepInAlbum(system, "harmony");
  vc.send({harmonies: true}).catch(() => {});
  schedulePlaces();
  if (settings.harmonies === false) return;
  const best = [...fresh].sort((a, b) => P.RARITY[b.kind] - P.RARITY[a.kind])[0];
  const title = best.kind === "laplace" ? "A Laplace chain!" : best.kind === "chain" ? "A chain of resonances" : best.kind === "spin" ? "A spin-orbit resonance" : `A ${best.ratio} resonance`;
  vc.notify(`♪ ${title}`, P.harmonyText(best).slice(0, 220), {seconds: 12}).catch(() => {});
}

async function keepInAlbum(sys, why) {
  if (!sys?.bodies?.length) return false;
  const score = P.compose(sys);
  await vc.files.write(fileOf(sys.name), {name: sys.name, coords: sys.coords, bodies: sys.bodies}).catch((error) => vc.warn("Not kept in the album:", error));
  album = album.filter((row) => row.name !== sys.name).concat({name: sys.name, key: score.key.name, voices: score.voices.length,
    harmonies: score.harmonies.length, why, at: Date.now(), file: fileOf(sys.name)}).slice(-ALBUM_MOST);
  await keep("album", album);
  vc.send({album: true}).catch(() => {});
  return true;
}

// -- its song --------------------------------------------------------------------------------------------------------------
/** The bodies to play: yours, and EDSM's where you haven't scanned (if it knows the system). */
async function filled(sys) {
  if (!sys) return null;
  if (sys.bodies.filter((body) => !body.star).length >= 2) return sys;
  const answer = await vc.galaxy.bodies(sys.name).catch(() => null);
  const theirs = (answer?.bodies || []).map(P.fromEdsm);
  return theirs.length ? {...sys, bodies: P.merge(sys.bodies, theirs)} : sys;
}

async function play(sys = system, why = "") {
  const full = await filled(sys);
  if (!full?.bodies?.length) return null;
  const score = P.compose(full);
  const song = P.signature(score, settings.length === "Long");
  const bytes = Y.wav(Y.render(song.events, song.seconds, {reverb: settings.reverb !== false}));
  await vc.sound.play(bytes, {volume: volume()}).catch((error) => vc.warn("The song didn't play:", error));
  if (why) vc.log(`Played the song of ${full.name} (${why}).`);
  return score;
}

let playTimer = 0;
function playSoon(fill) {
  clearTimeout(playTimer);
  playTimer = setTimeout(() => (fill ? play(system, "arriving") : play(system, "scanned")), 1500);
}

// -- in Void Compass's own pages and overlays -----------------------------------------------------------------------------
function schedulePlaces() {
  clearTimeout(placesTimer);
  placesTimer = setTimeout(() => {
    if (settings.places === false) return vc.places.set([]).catch(() => {});
    const notes = [];
    const bySystem = new Map();
    for (const row of harmonies) {
      if (!bySystem.has(row.system)) bySystem.set(row.system, []);
      bySystem.get(row.system).push(row);
    }
    for (const [name, rows] of [...bySystem].slice(-380)) {
      const best = [...rows].sort((a, b) => P.RARITY[b.kind] - P.RARITY[a.kind])[0];
      notes.push({id: `system:${name}`, system: name, coords: best.coords || undefined, label: `♪ ${best.ratio}`,
        text: `${rows.length === 1 ? "A harmony" : `${rows.length} harmonies`} in its orbits: ${P.harmonyText(best)}`.slice(0, 240)});
    }
    if (system) {
      for (const row of harmonies.filter((item) => item.system === system.name)) {
        for (const body of row.bodies) {
          const others = row.bodies.filter((item) => item !== body).map((item) => P.shortName(system.name, {name: item}));
          notes.push({id: `body:${body}:${row.kind}:${row.ratio}`, system: system.name, body, label: `♪ ${row.ratio}${others.length ? ` with ${others.join(", ")}` : ""}`,
            text: P.harmonyText(row).slice(0, 240)});
        }
      }
    }
    return vc.places.set(notes.slice(0, 490)).catch((error) => vc.warn("Places not set:", error));
  }, 400);
}

// -- what you say, its keys and your stream chat ------------------------------------------------------------------------------
const reply = (text) => vc.talk.reply(text).catch((error) => vc.warn("No reply:", error));

async function describeHere() {
  const full = await filled(system);
  if (!full?.bodies?.length) return "Nothing to play yet: scan the system and its worlds join in.";
  return P.describe(P.compose(full));
}

function harmoniesHere() {
  const here = system ? P.resonances(system.bodies) : [];
  if (!here.length) return `No harmonies here${system ? ` (of ${plural(system.bodies.filter((body) => !body.star).length, "world")} scanned)` : ""}. `
    + `${harmonies.length ? `You've found ${plural(harmonies.length, "harmony")} so far.` : "Scan a system's worlds and I'll listen for them."}`;
  return here.map((row) => P.harmonyText(row)).join(". ").slice(0, 380);
}

vc.on("command", async ({id}) => {
  if (id === "play") {
    const score = await play(system, "you asked");
    return reply(score ? P.describe(score) : "Nothing to play yet: scan the system and its worlds join in.");
  }
  if (id === "stop") {
    await vc.sound.stop();
    return reply("Stopped.");
  }
  if (id === "describe") return reply(await describeHere());
  if (id === "harmonies") return reply(harmoniesHere());
  if (id === "keep") return reply((await keepInAlbum(system, "you")) ? `Kept the song of ${system.name} in your album.` : "Nothing to keep yet.");
  return undefined;
});

vc.on("hotkey", async ({id}) => {
  if (id === "play") return play(system, "your key");
  if (id === "stop") return vc.sound.stop();
  return undefined;
});

vc.on("stream", async ({id, ask}) => {
  if (id !== "song" || !settings.stream) return undefined;
  const score = await play(system, "stream chat");
  return vc.stream.reply(ask, score ? `♪ ${P.describe(score)}` : "Nothing to play yet: we haven't scanned this system.")
    .catch((error) => vc.warn("No answer in chat:", error));
});

// The pages ask main.js to play for them only when they have nothing of their own to play with.
vc.on("message", (data) => {
  if (data?.play === "here") play(system, "the panel");
  if (data?.stop) vc.sound.stop();
});

// -- listening --------------------------------------------------------------------------------------------------------------
vc.on("journal", (event) => {
  switch (event.event) {
    case "FSDJump": case "CarrierJump": case "Location":
      arrive(event.StarSystem, event.StarPos);
      break;
    case "Scan":
      scanned(event);
      break;
    case "FSSBodySignals": case "SAASignalsFound":
      signals(event);
      break;
    case "FSSDiscoveryScan":
      if (system && (!event.SystemName || event.SystemName === system.name)) {
        system.count = event.BodyCount ?? system.count;
        saveSoon();
      }
      break;
    case "FSSAllBodiesFound":
      if (system && (!event.SystemName || event.SystemName === system.name)) {
        system.complete = true;
        saveSoon();
        if ((settings.play || "When I've scanned the whole system") === "When I've scanned the whole system") playSoon(false);
      }
      break;
    default:
  }
});
vc.on("settings", (next) => {
  settings = next || {};
  schedulePlaces();
});
vc.on("commander", () => start());

async function start() {
  settings = (await vc.settings.get()) || {};
  harmonies = (await vc.storage.get("harmonies")) || [];
  album = (await vc.storage.get("album")) || [];
  system = (await vc.storage.get("system")) || null;
  const where = await vc.api.get("/commander/location").catch(() => null);
  if (where?.system && where.system !== system?.name) {
    system = {name: where.system, coords: Array.isArray(where.coordinates) ? where.coordinates : null, bodies: [], count: null, complete: false};
    saveSoon();
  } else if (system && !system.coords && Array.isArray(where?.coordinates)) {
    system.coords = where.coordinates;
  }
  schedulePlaces();
}

start().catch((error) => vc.error("Music of the Spheres didn't start:", error));
