// Void Wrapped's page. Pick a year (or an expedition); main.js gathers it and makes its film and atlas (lib/year.js);
// the galaxy shows your route, and from the title you play the film, save it as a film, or explore the year. Its
// settings are one set, for watching it here and for a saved film alike: the galaxy it's drawn on (the Galactic Atlas's
// own, or a starfield), who tells it (whoever stood watch, the crew taking turns, or one of them) and who's in it, its
// music (composed from the year, your song of the year, any track from your library, or none) and how loud the music
// and the voices are. The galaxy is always north up, as the Galactic Atlas has it, unless you turn the atlas round. The same panel sits under the title, in the atlas, and
// over the film (⚙); the film's VOICES and ♪ set the same volumes, and a change applies to what's playing at once. Everything it plays goes through one mix, which is
// what a saved film records. Films and posters go straight into the plugin's saved folder.
import {Galaxy} from "./lib/galaxy.js";
import {makePoster} from "./lib/poster.js";
import {Recorder, recordingKind} from "./lib/recorder.js";
import {Film, Voices} from "./film.js";
import {Atlas} from "./atlas.js";

const Y = window.Year;
const $ = (id) => document.getElementById(id);
const esc = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"})[c]);
const NAMES = {watcher: "The Watcher", aster: "Aster", axiom: "Axiom", meridian: "Meridian", lyra: "Lyra", nova: "Nova"};
// The settings' choices (plugin.json) and what they mean.
const NARRATORS = {"Whoever stood watch": "watch", "Taking turns": "turns", "The Watcher": "watcher", Aster: "aster", Axiom: "axiom",
  Meridian: "meridian", Lyra: "lyra", Nova: "nova", "Words only": "words"};
const SOUNDTRACKS = {composed: "Composed from your year", song: "My song of the year", track: "A track from my library", none: "None"};
const LOOKS = {"The Galactic Atlas": "atlas", "A starfield": "stars"};

let settings = {};
let galaxy = null;
let model = null;
let key = "";
let film = null;
let atlas = null;
let music = null;
let years = [];
let trips = [];
let audio = null;      // the page's one mix: {context, mix}
let voices = null;     // the crew's lines, made and kept for this year
let library = null;    // your music library: {tracks, byId, playlists} (or failed)
let track = null;      // the library track you picked: {id, title, artist}
let held = null;       // a library track's audio, fetched once: {id, url} (an object URL)
let hearing = null;    // a track heard in the picker: {id, audio, url, timer}
let saving = null;     // a film being saved: {cancelled, recorder, timer}
let starting = false;
let officer = null;     // the speaker's display (/__void/crew-display.js), made on the first film
// Who can be in the film: the crew Void Compass has (its own, and a plugin's crewmates while they're aboard), as {id, name}.
let roster = Object.entries(NAMES).map(([id, name]) => ({id, name}));

const level = (value, fallback) => Math.max(0, Math.min(1, Number(value ?? fallback) / 100));
const musicVolume = () => level(settings.volume, 70);
const voiceVolume = () => level(settings.voice_volume, 90);
const choice = () => NARRATORS[settings.narrator] ?? "watch";
const several = () => choice() === "watch" || choice() === "turns";
const soundtrack = () => Object.keys(SOUNDTRACKS).find((name) => SOUNDTRACKS[name] === settings.soundtrack) || "composed";
const look = () => LOOKS[settings.galaxy] || "atlas";
// The volume VOICES and ♪ bring back after quietening one.
const before = {volume: 70, voice_volume: 90};
// Settings this page is still saving, kept over the app's word of them: each change comes back as a "settings" event,
// and one for an older value (a slider sends a value per step) mustn't pull it back meanwhile.
const kept = new Map();
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const yearName = () => (model.trip ? model.trip.name : String(model.elite_year));
const nameOf = (id) => roster.find((row) => row.id === id)?.name || NAMES[id] || "your crew";

/** The crew you chose to be in it (the "crew" setting holds their names): their ids; empty is the whole crew. */
function chosenCrew() {
  const names = Array.isArray(settings.crew) ? settings.crew : [];
  const ids = names.map((name) => roster.find((row) => row.id === name || row.name.toLowerCase() === String(name).toLowerCase())?.id).filter(Boolean);
  return [...new Set(ids)];
}

/** Who tells the film, as the settings have it (for Film): its tellers, the crew in it, their names. */
function telling() {
  const mode = choice();
  const names = Object.fromEntries(roster.map((row) => [row.id, row.name]));
  if (mode === "words") return {words: true, tellers: {}, crew: [], names};
  if (mode === "watch") return {tellers: Y.tellers(model, {mode: "watch", crew: chosenCrew()}), crew: chosenCrew(), names};
  if (mode === "turns") {
    const crew = chosenCrew().length ? chosenCrew() : roster.map((row) => row.id);
    return {tellers: Y.tellers(model, {mode: "turns", crew}), crew: chosenCrew(), names};
  }
  return {tellers: Y.tellers(model, {mode: "one", one: mode}), crew: [], names};
}

/** "told by ...", for the title. */
function toldBy() {
  const mode = choice();
  const crew = chosenCrew();
  const them = crew.length && crew.length < roster.length ? crew.map(nameOf).join(", ").replace(/, ([^,]*)$/, " and $1") : "";
  if (mode === "words") return "in words only";
  if (mode === "turns") return them ? `told in turns by ${them}` : "told by the crew in turns";
  if (mode === "watch") return them ? `told by ${them}, whoever stood watch` : "told by whoever stood watch";
  return `told by ${nameOf(mode)}`;
}

/** The crew aboard (Void Compass's own and a plugin's crewmates), for who's in the film. */
async function loadRoster() {
  const answer = await vc.api.get("/companions").catch(() => null);
  const rows = (answer?.data || []).filter((row) => row.identity in NAMES || String(row.identity).startsWith("plugin-"))
    .map((row) => ({id: row.identity, name: String(row.name || NAMES[row.identity] || row.identity)}));
  if (rows.length) roster = rows;
  if (model && !model.empty) {
    options();
    $("t-sub").textContent = $("t-sub").textContent.replace(/(told |in words).*$/, toldBy());
  }
}

/** A crewmate in or out of the film (one always stays in); everyone in is the whole crew (an empty list). */
function toggleCrew(id) {
  const all = roster.map((row) => row.id);
  let crew = chosenCrew().length ? chosenCrew() : [...all];
  crew = crew.includes(id) ? crew.filter((other) => other !== id) : [...crew, id];
  if (!crew.length) return;
  crew = all.filter((other) => crew.includes(other));
  setOption("crew", crew.length === all.length ? [] : crew.map(nameOf));
}

function note(text) {
  $("note").textContent = text || "";
}

function loading(on, what = "", share = 0) {
  $("loading").hidden = !on;
  if (on) {
    $("loading-text").textContent = what || "Gathering your year…";
    $("loading-bar").style.width = `${Math.round(Math.max(0.03, Math.min(1, share)) * 100)}%`;
  }
}

/** The page's mix (made on the first play: browsers want a click first), and the crew's voices playing into it. */
function mixer() {
  if (!audio) {
    const context = new AudioContext({latencyHint: "playback"});
    const mix = context.createGain();
    mix.connect(context.destination);
    audio = {context, mix};
    voices = new Voices({context, output: mix, volume: voiceVolume()});
  }
  if (audio.context.state === "suspended") audio.context.resume();
  return audio;
}

// -- your years ---------------------------------------------------------------------------------------------------------
async function loadYears() {
  years = (await vc.storage.get("years").catch(() => null)) || [];
  years = Array.isArray(years) ? years : [];
  trips = (await vc.storage.get("trips").catch(() => null)) || [];
  $("years").innerHTML = years.map((row) => `<button type="button" data-year="${row.year}" class="${key === String(row.year) ? "active" : ""}"
    title="${Y.thousands(row.jumps)} jumps · ${Y.thousands(row.sessions)} sessions">${row.elite_year}<small>${row.year}</small></button>`).join("");
  $("trips").hidden = !trips.length;
  $("trips").innerHTML = `<option value="">Or an expedition…</option>${trips.map((trip) =>
    `<option value="${esc(trip.id)}"${key === `trip-${trip.id}` ? " selected" : ""}>${esc(trip.name)} (${Y.thousands(trip.jumps)} jumps)</option>`).join("")}`;
}

function ask(asked, again = false) {
  if (saving) return;
  key = asked.trip ? `trip-${asked.trip}` : String(asked.year);
  document.querySelectorAll("#years button").forEach((button) => button.classList.toggle("active", button.dataset.year === key));
  if (!asked.trip) $("trips").value = "";
  halt();
  atlas?.close();
  $("title").hidden = true;
  $("empty").hidden = true;
  loading(true, "Gathering your year…", 0.02);
  vc.send({tell: asked, again}).catch((error) => { loading(false); note(`It couldn't be asked for: ${error.message || error}`); });
}

async function open(wanted) {
  const kept = await vc.files.readJSON(`years/${wanted}.json`).catch(() => null);
  if (wanted !== key) return;
  loading(false);
  if (!kept?.model) { note("That year couldn't be read. Try ↻ AGAIN."); return; }
  model = kept.model;
  film?.dispose();
  film = null;
  voices?.cache.clear();
  atlas?.close();
  atlas = null;
  if (model.empty) {
    galaxy.setRoute([], 0, 1);
    galaxy.setMarkers([]);
    $("empty").hidden = false;
    return;
  }
  showYear();
  title();
}

/** The year on the galaxy: its route, its places, the whole of it in view. */
function showYear() {
  galaxy.setRoute(model.route, model.window.start, model.window.end);
  galaxy.setMarkers(model.chapters.filter((chapter) => chapter.place).map((chapter) =>
    ({id: chapter.id, pos: chapter.place.pos, label: chapter.place.system || chapter.title, kind: chapter.id})));
  galaxy.setReveal(1, 0);
  galaxy.flyTo(galaxy.fitView({pitch: 0.95}), 3);
}

/** The galaxy, drawn in the look you chose, on a fresh canvas (a canvas keeps the one WebGL it was given). */
async function makeGalaxy() {
  let canvas = $("sky");
  if (galaxy) {
    canvas = document.createElement("canvas");
    canvas.id = "sky";
    canvas.setAttribute("aria-label", "Your year across the galaxy");
    $("sky").replaceWith(canvas);
    galaxy.dispose();
  }
  galaxy = new Galaxy(canvas, {labels: $("labels")});
  galaxy.compass = $("a-north");
  await galaxy.load("data", {look: look()}).catch((error) => vc.warn("The galaxy couldn't be drawn:", error));
}

/** The other look, now (or once the film or a recording is done). */
async function relook() {
  if (!galaxy || galaxy.asked === look() || saving || starting || film?.playing) return;
  const exploring = document.body.classList.contains("atlas");
  atlas?.close();
  atlas = null;
  film?.dispose();
  film = null;
  await makeGalaxy();
  if (model && !model.empty) {
    showYear();
    if (exploring) explore();
  } else {
    galaxy.flyTo(galaxy.galaxyView(), 0.01);
  }
}

function title() {
  const sum = model.summary || {};
  $("t-kicker").textContent = model.trip ? "AN EXPEDITION" : (model.commander ? `CMDR ${model.commander}` : "YOUR YEAR").toUpperCase();
  $("t-year").textContent = yearName();
  $("t-title").textContent = model.verdict?.title || "";
  $("t-sub").textContent = [`${Y.thousands(sum.days)} days`, `${Y.thousands(sum.ly)} light years`, `${model.chapters.length} chapters`,
    toldBy()].join(" · ");
  $("save-film").disabled = !recordingKind();
  placeOptions("t-options");
  $("title").hidden = false;
  loadLibrary();
}

// -- the film's options -------------------------------------------------------------------------------------------------
function options() {
  $("o-look").innerHTML = Object.entries(LOOKS).map(([label, name]) =>
    `<option${name === look() ? " selected" : ""}>${esc(label)}</option>`).join("");
  const told = settings.narrator && settings.narrator in NARRATORS ? settings.narrator : "Whoever stood watch";
  $("o-narrator").innerHTML = Object.keys(NARRATORS).map((label) =>
    `<option${label === told ? " selected" : ""}>${esc(label)}</option>`).join("");
  // Who's in it: when whoever stood watch tells it, or the crew take turns (one crewmate, or words only, needs no choosing).
  const crew = chosenCrew();
  $("o-crew-row").hidden = !several();
  $("o-crew").innerHTML = roster.map((row) =>
    `<button type="button" data-crew="${esc(row.id)}" aria-pressed="${!crew.length || crew.includes(row.id)}">${esc(row.name)}</button>`).join("");
  const song = model?.summary?.song;
  const songThere = Boolean(song?.id && (!library || (library.byId.get(song.id) && !library.byId.get(song.id).missing)));
  const kind = soundtrack();
  const choice = (name, label, enabled = true) => `<option value="${name}"${kind === name ? " selected" : ""}${enabled ? "" : " disabled"}>${esc(label)}</option>`;
  $("o-music").innerHTML = [
    choice("composed", "Composed from your year"),
    choice("song", song ? `My song of the year: ${song.title}` : "My song of the year", songThere),
    choice("track", track ? `From my library: ${track.title}` : "A track from my library", !library?.failed),
    choice("none", "None"),
  ].join("");
  $("o-track-row").hidden = kind !== "track";
  $("o-track-name").textContent = track ? labelOf(track) : "None picked yet";
  $("o-track-change").textContent = track ? "CHANGE…" : "CHOOSE…";
  // Not the slider in your hand.
  if (document.activeElement !== $("o-volume")) $("o-volume").value = String(Math.round(musicVolume() * 100));
  if (document.activeElement !== $("o-voices")) $("o-voices").value = String(Math.round(voiceVolume() * 100));
  $("o-voices").disabled = choice() === "words";
  $("o-officer").checked = settings.crew_display !== false;
  buttons();
  hint();
}

/** The speaker's own display, as their overlay draws them (made once, on the first film; none if WebGL can't). */
async function officerDisplay() {
  if (officer === null) {
    officer = import("/__void/crew-display.js").then((kit) => kit.createCrewDisplay($("f-officer")))
      .catch((error) => { vc.warn("The crew's displays couldn't start:", error); return false; });
  }
  return officer;
}

/** Each frame of a film: the crewmate speaking on show, moving as they speak (with their voice, or as you read). */
function officerFrame(now) {
  requestAnimationFrame(officerFrame);
  const display = officer && typeof officer.then !== "function" ? officer : null;
  const on = Boolean(film?.playing && display && settings.crew_display !== false && film.speaker);
  $("f-officer").hidden = !on;
  if (!on) return;
  display.show(film.speaker);
  const talking = film.talking && !film.paused;
  const level = !talking ? 0 : film.voiced && voices ? voices.level()
    : 0.2 + 0.55 * Math.abs(Math.sin(now / 170) * Math.cos(now / 317));
  display.state(talking ? "speaking" : "idle", level);
}

/** The settings panel where you are: under the title, in the atlas, or over the film. */
function placeOptions(host) {
  if ($("options").parentElement !== $(host)) $(host).append($("options"));
  options();
}

/** The film's VOICES and ♪, as the settings have them. */
function buttons() {
  $("f-music").classList.toggle("off", !music || musicVolume() === 0);
  $("f-voices").classList.toggle("off", voiceVolume() === 0);
  $("f-voices").disabled = choice() === "words";
}

/** VOICES and ♪: that volume to nothing, or back to what it was. */
function quieten(name, fallback) {
  const now = Number(settings[name] ?? fallback);
  if (now > 0) {
    before[name] = now;
    setOption(name, 0);
  } else {
    setOption(name, before[name] || fallback);
  }
}

/** The music changed while the film plays: the new music in, the old faded out. */
async function swapMusic() {
  if (!film?.playing || saving) return;
  const {context, mix} = mixer();
  const next = await soundtrackFor(context, mix);
  if (!film?.playing) { next?.stop(0); return; }
  music?.stop(1.2);
  music = next;
  film.music = next;
  next?.start();
  buttons();
}

function hint() {
  if (!model) return;
  const mode = choice();
  const told = mode === "words" ? "The crew's words on screen, no voices"
    : mode === "watch" || mode === "turns" ? `${toldBy()[0].toUpperCase()}${toldBy().slice(1)}, in their own voices`
    : `Told by ${nameOf(mode)}, the crew speaking for themselves`;
  const kind = soundtrack();
  const song = model.summary?.song;
  const tune = kind === "none" ? "no music"
    : kind === "song" && song?.id ? `${song.title} under it`
    : kind === "track" && track ? `${track.title} under it`
    : kind === "track" ? "pick a track (or it's composed music)" : "music composed from your year";
  $("t-hint").textContent = `${told}; ${tune}.${recordingKind() ? "" : " Films can't be saved here."}`;
}

function labelOf(row) {
  return row.artist ? `${row.title} — ${row.artist}` : row.title;
}

/** Your music library (once, when the title first shows). */
async function loadLibrary() {
  if (library) return library.loaded;
  library = {tracks: [], byId: new Map(), playlists: [], failed: false};
  library.loaded = (async () => {
    try {
      const answer = await vc.music.library();
      library.tracks = (answer.tracks || []).filter((row) => !row.missing).sort((a, b) => labelOf(a).localeCompare(labelOf(b)));
      for (const row of answer.tracks || []) library.byId.set(row.id, row);
      library.playlists = (answer.playlists || []).filter((list) => list?.tracks?.length);
    } catch (_error) {
      library.failed = true;
    }
    if (track && !library.byId.has(track.id)) track = null;
    if (model && !model.empty) options();
  })();
  return library.loaded;
}

// -- the track picker: find a track in your library, hear a little of it, pick it (and pick again whenever you like) ----
const SHOWN = 300;
const minutes = (seconds) => (seconds ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}` : "");

async function openPicker() {
  $("picker").hidden = false;
  $("p-tracks").innerHTML = `<li class="more">Reading your library…</li>`;
  await loadLibrary();
  if (library.failed) {
    $("p-tracks").innerHTML = `<li class="more">Your music library couldn't be read (is the Music page set up?).</li>`;
    return;
  }
  $("p-list").innerHTML = `<option value="">All tracks</option>${library.playlists.map((list) =>
    `<option value="${esc(list.id)}">${esc(list.name)} (${list.tracks.length})</option>`).join("")}`;
  $("p-find").value = "";
  listTracks();
  $("p-find").focus();
}

function closePicker() {
  stopHearing();
  $("picker").hidden = true;
}

/** The tracks that match what you've typed (and the playlist): your song of the year first. */
function matching() {
  const words = $("p-find").value.toLowerCase().split(/\s+/).filter(Boolean);
  const list = library.playlists.find((row) => row.id === $("p-list").value);
  const within = list ? new Set(list.tracks) : null;
  const song = model?.summary?.song?.id;
  const rows = library.tracks.filter((row) => (!within || within.has(row.id))
    && words.every((word) => `${row.title} ${row.artist || ""} ${row.album || ""}`.toLowerCase().includes(word)));
  return rows.sort((a, b) => (b.id === song) - (a.id === song));
}

function listTracks() {
  const rows = matching();
  const song = model?.summary?.song?.id;
  $("p-count").textContent = `${Y.thousands(rows.length)} of ${Y.thousands(library.tracks.length)} tracks`;
  $("p-tracks").innerHTML = rows.slice(0, SHOWN).map((row) => `<li class="${row.id === track?.id ? "chosen" : ""}">
      <button type="button" class="ghost hear${hearing?.id === row.id ? " on" : ""}" data-hear="${esc(row.id)}" title="Hear a little of it">${hearing?.id === row.id ? "■" : "▶"}</button>
      <button type="button" class="pick" data-pick="${esc(row.id)}">${row.id === song ? "<em>YOUR SONG OF THE YEAR</em>" : ""}<b>${esc(row.title)}</b>
        <span>${esc([row.artist, row.album].filter(Boolean).join(" · ") || "—")}</span></button>
      <i>${minutes(row.duration)}</i></li>`).join("")
    + (rows.length > SHOWN ? `<li class="more">${Y.thousands(rows.length - SHOWN)} more: type to narrow it down.</li>` : "")
    + (rows.length ? "" : `<li class="more">Nothing in your library matches that.</li>`);
}

async function pickTrack(id) {
  const row = library?.byId.get(id);
  if (!row) return;
  closePicker();
  track = {id: row.id, title: row.title, artist: row.artist || ""};
  await vc.storage.set("track", track).catch(() => {});
  if (soundtrack() !== "track") setOption("soundtrack", SOUNDTRACKS.track);
  else { options(); swapMusic(); }
}

/** A few seconds of a track, to know it's the one (straight to the speakers, not the film). */
async function hear(id) {
  const again = hearing?.id === id;
  stopHearing();
  if (again) { listTracks(); return; }
  hearing = {id};
  listTracks();
  try {
    const url = URL.createObjectURL(await vc.music.track(id));
    if (hearing?.id !== id) { URL.revokeObjectURL(url); return; }
    const audio = new Audio(url);
    audio.volume = Math.max(0.15, musicVolume());
    hearing = {id, audio, url};
    audio.addEventListener("loadedmetadata", () => { if (audio.duration > 40) audio.currentTime = audio.duration * 0.3; }, {once: true});
    await audio.play();
    hearing.timer = setTimeout(() => { stopHearing(); listTracks(); }, 12000);
  } catch (error) {
    stopHearing();
    $("p-note").textContent = `That one couldn't be played here (${error.message || error}).`;
    listTracks();
  }
}

function stopHearing() {
  if (!hearing) return;
  clearTimeout(hearing.timer);
  hearing.audio?.pause();
  if (hearing.url) URL.revokeObjectURL(hearing.url);
  hearing = null;
}

function setOption(name, value) {
  settings[name] = value;
  kept.set(name, value);
  vc.settings.set(name, value)
    .catch((error) => note(`That setting wasn't saved: ${error.message || error}`))
    .finally(() => { if (kept.get(name) === value) kept.delete(name); });
  // A track from your library, and none picked yet: the picker opens to choose one.
  if (name === "soundtrack" && value === SOUNDTRACKS.track && !track) openPicker();
  music?.setVolume(musicVolume());
  voices?.setVolume(voiceVolume());
  if (name === "galaxy") relook();
  if ((name === "narrator" || name === "crew") && film?.playing) film.setTelling(telling(), voices);
  if (name === "soundtrack") swapMusic();
  if (model) {
    options();
    $("t-sub").textContent = $("t-sub").textContent.replace(/(told |in words).*$/, toldBy());
  }
}

/** The film's music, into the mix: a library track (decoded once), or music composed from the year, or none. */
async function soundtrackFor(context, output) {
  const kind = soundtrack();
  if (kind === "none") return null;
  const id = kind === "song" ? model.summary?.song?.id : kind === "track" ? track?.id : "";
  if (id) {
    let music = null;
    try {
      if (held?.id !== id) {
        loading(true, "Loading the music…", 0.2);
        const blob = await vc.music.track(id);
        if (held?.url) URL.revokeObjectURL(held.url);
        held = {id, url: URL.createObjectURL(blob)};
      }
      loading(true, "Loading the music…", 0.6);
      music = new WrappedTrackMusic({url: held.url, volume: musicVolume(), context, output});
      return await music.ready();
    } catch (error) {
      music?.stop(0);
      const why = `That track couldn't be played (${error.message || error}), so the film has its own music.`;
      note(why);
      if (!$("title").hidden) $("t-hint").textContent = why;
    } finally {
      loading(false);
    }
  }
  return new WrappedMusic({seed: model.seed, archetype: model.verdict?.archetype, volume: musicVolume(), context, output});
}

// -- the film and the atlas ---------------------------------------------------------------------------------------------
/** Whatever is playing, stopped (no atlas after). */
function halt() {
  film?.stop(false);
  music?.stop(0.6);
  music = null;
}

async function play(from = 0) {
  if (!model || model.empty || saving || starting) return;
  starting = true;
  try {
    atlas?.close();
    $("title").hidden = true;
    galaxy.controls = false;
    halt();
    film?.dispose();
    film = null;
    const {context, mix} = mixer();
    music = await soundtrackFor(context, mix);
    voices.setVolume(voiceVolume());
    if (settings.crew_display !== false) officer = await officerDisplay();
    film = new Film({galaxy, model, music, voices, context, telling: telling(),
      onEnd: () => { music?.stop(3); music = null; explore(); relook(); }});
    placeOptions("f-options");
    $("f-options").hidden = true;
    buttons();
    film.play(from);
  } finally {
    starting = false;
  }
}

function explore() {
  if (!model || model.empty || saving) return;
  if (film?.playing) halt();
  $("title").hidden = true;
  atlas = atlas || new Atlas({galaxy, model, onPlay: play, onPoster: poster, onAgain: again});
  $("a-kicker").textContent = model.trip ? "AN EXPEDITION" : `YOUR ${model.elite_year}`;
  atlas.open();
  placeOptions("a-options");
}

// -- saving the film: the crew's lines made first, then the film recorded as it plays (as long as it lasts) ------------
async function saveFilm() {
  if (!model || model.empty || saving || starting) return;
  if (!recordingKind()) { note("Films can't be recorded here."); return; }
  const session = saving = {cancelled: false, recorder: null, timer: 0};
  atlas?.close();
  halt();
  film?.dispose();
  film = null;
  $("title").hidden = true;
  galaxy.controls = false;
  document.body.classList.add("recording");
  $("rec").hidden = false;
  $("rec-what").textContent = "GETTING READY";
  $("rec-time").textContent = "";
  try {
    const {context, mix} = mixer();
    voices.setVolume(voiceVolume());
    music = await soundtrackFor(context, mix);
    if (settings.crew_display !== false) officer = await officerDisplay();
    if (session.cancelled) return;
    film = new Film({galaxy, model, music, voices, context, telling: telling(), recording: true, onEnd: () => finish(session)});
    if (!film.words) {
      await voices.prepare(film.lines(), (done, all) => {
        $("rec-what").textContent = `THE CREW'S VOICES ${done}/${all}`;
        loading(true, `Making the crew's voices (${done} of ${all})…`, done / all);
      });
      loading(false);
    }
    if (session.cancelled) return;
    const accent = getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#00d1ff";
    session.recorder = new Recorder({galaxy, context, mix, accent, brand: `VOID WRAPPED · ${yearName().toUpperCase()}`,
      officer: () => (!$("f-officer").hidden && officer ? officer.canvas : null)});
    $("stage").insertBefore(session.recorder.start(), $("rec"));
    $("rec-what").textContent = "RECORDING";
    session.timer = setInterval(() => { $("rec-time").textContent = clock(session.recorder?.seconds || 0); }, 500);
    film.play(0);
  } catch (error) {
    stopSaving(session);
    tell(`The film couldn't be saved: ${error.message || error}`);
  }
}

async function finish(session) {
  if (session.cancelled) return;
  // The end: the whole route a moment longer while the music fades.
  $("rec-what").textContent = "FINISHING";
  music?.stop(2.5);
  music = null;
  await new Promise((resolve) => setTimeout(resolve, 2800));
  if (session.cancelled) return;
  try {
    const blob = await session.recorder.stop();
    session.recorder = null;
    $("rec-what").textContent = "SAVING";
    const kept = await vc.files.save(`Void Wrapped ${yearName()}.${blob.type.includes("mp4") ? "mp4" : "webm"}`, blob);
    stopSaving(session);
    await relook();
    explore();
    note(`The film is saved in ${kept.folder}/${kept.name} (${(kept.bytes / 1048576).toFixed(1)} MB).`);
  } catch (error) {
    stopSaving(session);
    explore();
    note(`The film wasn't saved: ${error.message || error}`);
  }
}

function cancelSaving() {
  const session = saving;
  if (!session) return;
  session.cancelled = true;
  film?.stop(false);
  music?.stop(0.3);
  music = null;
  stopSaving(session);
  tell("The film wasn't saved.");
}

function stopSaving(session) {
  clearInterval(session.timer);
  session.recorder?.cancel();
  session.recorder = null;
  if (saving === session) saving = null;
  loading(false);
  document.body.classList.remove("recording");
  $("rec").hidden = true;
}

/** A word where it'll be seen: on the title, or in the atlas. */
function tell(text) {
  note(text);
  if (model && !model.empty && !document.body.classList.contains("atlas")) { title(); $("t-hint").textContent = text; }
}

async function poster() {
  if (!model || model.empty) return;
  const button = $("a-poster");
  button.disabled = true;
  note("Drawing the poster…");
  try {
    const blob = await makePoster(galaxy, model);
    const kept = await vc.files.save(`Void Wrapped ${yearName()} poster.png`, blob);
    note(`The poster is saved in ${kept.folder}/${kept.name}`);
  } catch (error) {
    note(`The poster wasn't saved: ${error.message || error}`);
  } finally {
    button.disabled = false;
  }
}

function again() {
  if (key.startsWith("trip-")) ask({trip: key.slice(5)}, true);
  else if (key) ask({year: Number(key)}, true);
}

// -- wiring -------------------------------------------------------------------------------------------------------------
function wire() {
  $("years").addEventListener("click", (event) => {
    const button = event.target.closest("[data-year]");
    if (button) ask({year: Number(button.dataset.year)});
  });
  $("trips").addEventListener("change", () => { if ($("trips").value) ask({trip: $("trips").value}); });
  $("again").addEventListener("click", again);
  $("play").addEventListener("click", () => play(0));
  $("explore").addEventListener("click", explore);
  $("save-film").addEventListener("click", saveFilm);
  $("a-play").addEventListener("click", () => play(0));
  $("a-film").addEventListener("click", saveFilm);
  $("a-poster").addEventListener("click", poster);
  $("rec-cancel").addEventListener("click", cancelSaving);
  $("atlas-side").addEventListener("click", (event) => atlas?.click(event));
  $("atlas-time").addEventListener("click", (event) => atlas?.click(event));
  $("a-scrub").addEventListener("input", () => atlas?.scrub($("a-scrub").value));
  $("options").addEventListener("submit", (event) => event.preventDefault());
  $("o-look").addEventListener("change", () => setOption("galaxy", $("o-look").value));
  $("o-narrator").addEventListener("change", () => setOption("narrator", $("o-narrator").value));
  $("o-crew").addEventListener("click", (event) => {
    const chip = event.target.closest("[data-crew]");
    if (chip) toggleCrew(chip.dataset.crew);
  });
  // North back up: the compass, or N in the atlas.
  $("a-north").addEventListener("click", () => galaxy.north());
  document.addEventListener("keydown", (event) => {
    if ((event.key === "n" || event.key === "N") && document.body.classList.contains("atlas") && !event.target.closest?.("input, select, textarea")) galaxy.north();
  });
  $("o-music").addEventListener("change", () => setOption("soundtrack", SOUNDTRACKS[$("o-music").value]));
  $("o-track-change").addEventListener("click", openPicker);
  $("p-close").addEventListener("click", closePicker);
  $("p-find").addEventListener("input", () => listTracks());
  $("p-list").addEventListener("change", () => listTracks());
  $("p-tracks").addEventListener("click", (event) => {
    const listen = event.target.closest("[data-hear]");
    if (listen) { hear(listen.dataset.hear); return; }
    const pick = event.target.closest("[data-pick]");
    if (pick) pickTrack(pick.dataset.pick);
  });
  $("picker").addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.stopPropagation(); closePicker(); }
    if (event.key === "Enter" && event.target === $("p-find")) { const first = matching()[0]; if (first) pickTrack(first.id); }
  });
  $("o-volume").addEventListener("input", () => setOption("volume", Number($("o-volume").value)));
  $("o-voices").addEventListener("input", () => setOption("voice_volume", Number($("o-voices").value)));
  $("o-officer").addEventListener("change", async () => {
    setOption("crew_display", $("o-officer").checked);
    if ($("o-officer").checked && film?.playing) officer = await officerDisplay();
  });
  $("f-prev").addEventListener("click", () => film?.previous());
  $("f-pause").addEventListener("click", () => film?.toggle());
  $("f-next").addEventListener("click", () => film?.next());
  $("f-end").addEventListener("click", () => film?.stop(true));
  $("f-dots").addEventListener("click", (event) => {
    const dot = event.target.closest("[data-chapter]");
    if (dot) film?.go(Number(dot.dataset.chapter));
  });
  $("f-voices").addEventListener("click", () => quieten("voice_volume", 90));
  $("f-music").addEventListener("click", () => { if (music) quieten("volume", 70); });
  $("f-settings").addEventListener("click", () => {
    const open = $("f-options").hidden;
    $("f-options").hidden = !open;
    $("f-settings").classList.toggle("on", open);
    if (open) options();
  });
  // Esc in the settings over the film closes them (a second Esc ends the film).
  $("f-options").addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    $("f-options").hidden = true;
    $("f-settings").classList.remove("on");
    $("f-settings").focus();
  });
  // Leaving the page while a film records stalls its picture (a hidden page doesn't draw): say so.
  document.addEventListener("visibilitychange", () => {
    if (saving?.recorder && document.hidden) vc.notify("Void Wrapped is recording", "Come back to its page while your film records, or the picture stops.").catch(() => {});
  });
}

/** The year to open: this one, or the newest you flew. */
function firstYear() {
  const here = new Date().getFullYear();
  return years.find((row) => row.year === here) || years[0];
}

/** Your years are read (or read again): open one if nothing is open yet; only then is there nothing flown. */
async function yearsArrived(data = {}) {
  await loadYears();
  if (key) return;
  const pick = firstYear();
  if (pick) { ask({year: pick.year}); return; }
  loading(false);
  $("empty").hidden = false;
  if (data.error) note(`Your travels couldn't be read: ${data.error}`);
}

/** Another commander: their years, from the start. */
function newCommander() {
  if (saving) cancelSaving();
  halt();
  film?.dispose();
  film = null;
  atlas?.close();
  atlas = null;
  model = null;
  key = "";
  voices?.cache.clear();
  $("title").hidden = true;
  $("empty").hidden = true;
  galaxy?.setRoute([], 0, 1);
  galaxy?.setMarkers([]);
  loading(true, "Looking through your travels…", 0.05);
}

vc.on("commander", newCommander);
vc.on("message", async (data) => {
  if (data?.years) await yearsArrived(data);
  if (data?.telling && data.telling.key === key) {
    if (data.telling.error) { loading(false); note(`It couldn't be made: ${data.telling.error}`); }
    else loading(true, data.telling.what, data.telling.share || 0.05);
  }
  if (data?.told && data.told === key && !saving) await open(key);
});
vc.on("settings", (next) => {
  settings = {...(next || {}), ...Object.fromEntries(kept)};
  music?.setVolume(musicVolume());
  voices?.setVolume(voiceVolume());
  if (model && !model.empty) options();
  if (film?.playing && model) film.setTelling(telling(), voices);
  relook();
});

async function boot() {
  settings = (await vc.settings.get().catch(() => ({}))) || {};
  track = (await vc.storage.get("track").catch(() => null)) || null;
  window.__wrapped = {get galaxy() { return galaxy; }, get model() { return model; }, get film() { return film; }, get atlas() { return atlas; },
    get voices() { return voices; }, get music() { return music; }, get saving() { return saving; }, get officer() { return officer; },
    saveFilm, cancelSaving};
  requestAnimationFrame(officerFrame);
  await makeGalaxy();
  galaxy.flyTo(galaxy.galaxyView(), 0.01);
  wire();
  loadRoster();
  await loadYears();
  if (key) return;          // the background's word came first, and a year is already on its way
  const pick = firstYear();
  if (pick) {
    ask({year: pick.year});
  } else {
    // Nothing read yet (the background may still be reading your travels, or the commander isn't known yet):
    // it says when it's done, and only then is there nothing flown.
    loading(true, "Looking through your travels…", 0.05);
    vc.send({hello: true}).catch(() => {});
  }
}

boot().catch((error) => vc.error("Void Wrapped's page didn't start:", error));
