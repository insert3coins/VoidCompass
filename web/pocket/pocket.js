// Pocket Deck (5.9.1, redone 5.9.2): Void Compass on any device on your network, and in a window on this PC for a second
// monitor. A screen for what you're doing (screens.js): on foot, the Rhino, asteroids, flight, surveying a system.
// Your companion sits with it and talks back. A device just opens the PC's address; only when Settings › Pocket Deck asks
// new devices for a code does it pair once and send its token. The window on the PC opens with the deck's own. Its buttons press Elite's keys, while
// they're switched on.
import {playSound, setSounds, startSounds} from "./deck-sounds.js";
import {begin, jumpReading, put, refit, repaint, setHolograms, setZoom, show, tick, esc} from "./screens.js";

const TOKEN_KEY = "voidcompass.pocket.token";
const OPTIONS_KEY = "voidcompass.pocket.options";
const SCREENS = ["foot", "rhino", "rock", "fly", "survey"];
const VEHICLES = {scarab: "Scarab", scorpion: "Scorpion", nomad: "Nomad", srv: "SRV"};
const byId = (id) => document.getElementById(id);
const root = document.documentElement;
// The window on this PC: opened by the deck with its own token in the address.
const here = new URLSearchParams(location.search).get("token") || "";

let token = here;
let ready = false;           // let in: by the deck's token, a paired device's, or the address alone
let options = {follow: true, sounds: false, holograms: true};
let tab = "fly";
let deck = {};
let beatsSeq = 0;
let lastOk = 0;
let started = false;
let version = "";
// The PC's clock less this device's (each answer says the PC's time): the jump is counted on the PC's.
let clockOffset = 0;
const timers = {};
// Your companion's face: console-face.js (the deck header's) with companion-ui.js, once loaded; who's on watch and
// their latest line; whether the crew's 3D displays couldn't start here (no WebGL), when the plain orb stands in.
let faces = null;
let onWatch = {};
let lastLine = "";
// The latest line as the deck has it; the overlay's own thought, when there is one, is shown in its place the moment
// it's said (the face's feed).
let nowLine = "Quiet for now.";
let plain3d = false;
let plainLive = {};
const FACE_STATE = {idle: "On watch", speaking: "Speaking", listening: "Listening", working: "Assessing", alert: "Attention"};

try { if (!here) token = localStorage.getItem(TOKEN_KEY) || ""; } catch (_error) { token = ""; }
try { options = {...options, ...JSON.parse(localStorage.getItem(OPTIONS_KEY) || "{}")}; } catch (_error) { /* defaults */ }
function saveOptions() { try { localStorage.setItem(OPTIONS_KEY, JSON.stringify(options)); } catch (_error) { /* private mode */ } }

async function call(path, body) {
  const sent = Date.now();
  const response = await fetch(`/pocket/api/${path}`, {
    method: body ? "POST" : "GET", cache: "no-store",
    headers: {...(token ? {"X-Pocket-Token": token} : {}), ...(body ? {"Content-Type": "application/json"} : {})},
    body: body ? JSON.stringify(body) : undefined,
  });
  const reply = await response.json().catch(() => ({}));
  if (response.status === 401) { forgotten(); throw new Error("unpaired"); }
  if (!response.ok) throw new Error(reply.error || `HTTP ${response.status}`);
  lastOk = Date.now();
  if (Number(reply.server_ms) > 0) {
    // Half the round trip each way; eased, so one slow answer doesn't jolt the count.
    const offset = Number(reply.server_ms) - (sent + lastOk) / 2;
    clockOffset = clockOffset ? clockOffset + (offset - clockOffset) * .3 : offset;
  }
  // Void Compass was updated while this page stayed open: the new page, once.
  if (reply.version) { if (version && version !== reply.version) location.reload(); version = reply.version; }
  return reply;
}

// -- pairing ------------------------------------------------------------------------------------------------------
function showPairing(message = "") {
  byId("app").hidden = true;
  byId("pair").hidden = false;
  if (here) {
    byId("pair-form").hidden = true;
    byId("pair-status").textContent = "Open Pocket Deck again from Void Compass: this window's from before it was last started.";
    return;
  }
  const code = new URLSearchParams(location.hash.slice(1)).get("pair") || "";
  if (code) byId("pair-code").value = code;
  if (!byId("pair-name").value) byId("pair-name").value = deviceName();
  byId("pair-status").textContent = message;
}

function deviceName() {
  const agent = navigator.userAgent;
  return /iPad/.test(agent) ? "iPad" : /iPhone/.test(agent) ? "iPhone" : /Android/.test(agent) ? (/Mobile/.test(agent) ? "Android phone" : "Android tablet")
    : /Macintosh/.test(agent) ? "Mac" : /Windows/.test(agent) ? "Windows PC" : /Linux/.test(agent) ? "Linux computer" : "A device";
}

function forgotten() {
  const paired = Boolean(token);
  token = ""; ready = false;
  if (!here) try { localStorage.removeItem(TOKEN_KEY); } catch (_error) { /* private mode */ }
  Object.values(timers).forEach((timer) => clearTimeout(timer));
  feedFace();
  showPairing(paired ? "This device isn't paired any more. Pair it again from Void Compass's Settings › Pocket Deck." : "");
}

byId("pair-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = byId("pair-status");
  status.textContent = "Pairing…";
  try {
    const reply = await call("pair", {code: byId("pair-code").value.trim(), name: byId("pair-name").value.trim()});
    token = reply.token;
    try { localStorage.setItem(TOKEN_KEY, token); } catch (_error) { /* private mode: paired for this visit */ }
    history.replaceState(null, "", location.pathname);
    start();
  } catch (error) {
    status.textContent = error.message === "unpaired" ? "" : error.message;
  }
});

// -- the look: the deck's theme and skin, and the room there is -----------------------------------------------------
let dressed = "";
function dress(theme = {}) {
  const key = JSON.stringify(theme);
  if (key === dressed) return;
  dressed = key;
  for (const [name, value] of Object.entries(theme.palette || {})) {
    if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) root.style.setProperty(`--${name.replaceAll("_", "-")}`, value);
  }
  if (theme.skin) root.dataset.skin = theme.skin; else delete root.dataset.skin;
  document.querySelector('meta[name="theme-color"]').content = theme.palette?.bg || "#05080c";
  repaint();
}

// Four layouts. Wide is drawn for 1920 across and scaled to the window; a tablet's is its own, with everything bigger
// for its size; a tall tablet and a phone are one column that scrolls.
const WIDE = [1920, 940], TABLET = 1180;
function fit() {
  // The page's own room, not innerWidth: a phone counts that zoomed out while something's wider than it.
  const w = root.clientWidth, h = root.clientHeight, touch = matchMedia("(pointer: coarse)").matches;
  const layout = w < 760 || (h < 520 && w < 1000) ? "phone" : w / h < 1.15 ? "tall" : w >= (touch ? 1500 : 1200) ? "wide" : "tablet";
  const zoom = layout === "wide" ? Math.max(.6, Math.min(w / WIDE[0], h / WIDE[1])) : layout === "tablet" ? Math.max(.84, Math.min(1.3, w / TABLET)) : layout === "tall" ? Math.max(.94, Math.min(1.3, w / 834)) : 1;
  root.dataset.layout = layout;
  const app = byId("app");
  app.style.zoom = zoom;
  app.style.width = `${w / zoom}px`;
  app.style.height = `${h / zoom}px`;
  setZoom(zoom);
  if (started) { place(); refit(); }
}

// -- screens --------------------------------------------------------------------------------------------------------
const TITLES = {cruise: "Supercruise", flight: "Normal space", surface: "Planetary flight", landed: "Landed", docked: "Docked", glide: "Glide", danger: "In danger",
  scooping: "Scooping fuel", charging: "FSD charging", jump: "Witch space", foot: "On foot", srv: "Driving", fighter: "In the fighter", taxi: "In a taxi"};
const SCANNING = {FSS: "Full spectrum scan", DSS: "Surface scan"};
function setText(id, value) { const node = byId(id), next = String(value ?? ""); if (node.textContent !== next) node.textContent = next; }

function header(data) {
  const p = data.place || {}, j = jumpReading(), witch = j?.phase === "witch" && j.kind !== "supercruise";
  setText("place", witch ? "Witch space" : p.station || (p.on_planet || p.landed ? p.body : p.ring) || p.system || "—");
  const doing = data.doing === "rhino" ? `In the ${VEHICLES[data.rhino?.vehicle] || "Rhino"}` : data.doing === "rock" ? "In the ring" : data.doing === "foot" ? p.station ? "On foot, inside" : "On foot" : SCANNING[data.survey?.label] || (j ? j.words : TITLES[p.state] || "");
  setText("doing", [doing, p.station || p.on_planet || p.ring ? p.system : p.region].filter(Boolean).join(" · "));
  for (const [id, value] of [["lat", p.lat], ["lon", p.lon]]) { byId(id).parentElement.hidden = value === null || value === undefined; setText(id, value === null || value === undefined ? "" : `${Number(value).toFixed(4).replace("-", "−")}°`); }
  byId("heading").parentElement.hidden = p.heading === null || p.heading === undefined; setText("heading", p.heading === null || p.heading === undefined ? "" : `${String(Math.round(p.heading) % 360).padStart(3, "0")}°`);
  const legal = String(p.legal || "").replace(/([a-z])([A-Z])/g, "$1 $2"); byId("legal-box").hidden = !legal; setText("legal", legal); byId("legal").className = legal === "Clean" ? "ok" : "bad";
  setText("tab-vehicle", data.rhino?.vehicle ? VEHICLES[data.rhino.vehicle] || "Rhino" : byId("tab-vehicle").textContent);
  byId("tab-keys").hidden = !data.buttons;
}

function render(data) {
  deck = data;
  dress(data.theme);
  for (const button of document.querySelectorAll("[data-tab]")) { const live = String(button.dataset.tab === data.doing); if (button.dataset.live !== live) button.dataset.live = live; }
  // Follow the game: the screen changes with what you're doing. The answer is the new screen's already.
  if (options.follow && SCREENS.includes(tab) && tab !== data.doing && data.screen === data.doing) choose(data.doing, {follow: true});
  companion(data);
  header(data);
  const live = faces ? faces.pulseFeed().live : plainLive;
  if (data.screen === tab || tab === "keys") show(data, {name: tab === "keys" ? data.screen : tab, now: live || {}, offset: clockOffset});
}

function choose(name, {follow = false} = {}) {
  tab = name;
  for (const button of document.querySelectorAll("[data-tab]")) button.setAttribute("aria-selected", String(button.dataset.tab === tab));
  byId("stage").dataset.tab = tab;
  for (const part of document.querySelectorAll("[data-part]")) if (part.id !== "alarm") part.hidden = part.dataset.part !== (tab === "talk" ? "talk" : "data");
  if (tab === "talk") byId("alarm").hidden = true;
  place();
  if (!follow) { byId("stage").scrollTop = 0; if (tab === "talk") poll("talk"); else poll("deck"); }
}

// The face moves into Talk while it's open, large, and back beside its words after: one display, one 3D view.
function place() {
  const home = tab === "talk" ? byId("talk-face") : byId("comp-bay");
  if (byId("face").parentElement !== home) home.prepend(byId("face"));
}

function following(on) {
  options.follow = on; saveOptions();
  byId("follow").setAttribute("aria-pressed", String(on)); byId("opt-follow").checked = on;
  setText("follow-words", on ? "Following you" : "Held here");
  byId("follow").title = on ? "The screen changes with what you're doing. Choose one to hold it there." : "Held on the screen you chose. Press to follow the game again.";
}

// -- polling (only while the page is on screen) --------------------------------------------------------------------
function poll(name) {
  clearTimeout(timers[name]);
  if (!ready) return;
  const visible = document.visibilityState === "visible";
  let run = Promise.resolve();
  if (visible && name === "deck") {
    // The screen held, or the game's own while following.
    const wanted = tab === "talk" || tab === "keys" || options.follow ? "" : tab;
    run = call(`deck?screen=${wanted}`).then(render);
  } else if (visible && name === "talk" && tab === "talk") run = call("talk").then(renderTalk);
  run.catch(() => {}).finally(() => { timers[name] = setTimeout(() => poll(name), name === "talk" ? 3000 : 1000); });
}

// -- your companion --------------------------------------------------------------------------------------------------
function companion(data) {
  const who = data.companion || {};
  setText("who-name", who.name || "Your companion"); setText("talk-name", who.name || "Your companion");
  nowLine = data.line?.text ? `${data.line.text}${data.line.name && data.line.speaker !== who.identity ? ` (${data.line.name})` : ""}` : "Quiet for now.";
  setSounds({...(who.sounds || {}), on: options.sounds});
  onWatch = who;
  lastLine = String(data.line?.text || "");
  feedFace();
}

function renderTalk(data) {
  const rows = (data.talk || []).slice(-30).map((row) => `<li>${row.you ? `<span class="you">${esc(row.you)}</span>` : ""}${row.it ? `<span class="it">${esc(row.it)}</span>` : ""}</li>`);
  const log = byId("talk-log");
  if (put(log, rows.join("") || '<li><span class="it">Ask anything: where\'s the nearest Interstellar Factors, how far to Colonia, how are my resolutions going…</span></li>')) log.scrollTop = log.scrollHeight;
}

// The deck header's own face (console-face.js): the Watcher's eye, Aster's and the crew's displays, given what the
// overlay's display is given, through this device's live call. Loaded on its own, so the deck works without it.
async function loadFaces() {
  try {
    const [face, ui] = await Promise.all([import("./dashboard/console-face.js"), import("./dashboard/companion-ui.js")]);
    face.startFaces([byId("face")], (path) => `${path.replace("/api/data/companion-live?beats_since=", "/pocket/api/live?since=")}&t=${encodeURIComponent(token)}`);
    faces = {...face, registerPluginCompanions: ui.registerPluginCompanions, COMPANIONS: ui.COMPANIONS};
  } catch (_error) { faces = null; }
  feedFace();
}

// Who's on watch and how their display is set. A plugin's companion has its face page on the PC alone: the plain orb,
// in its colour, stands in. The face asks for its feed only while this device is paired.
function feedFace() {
  const who = String(onWatch.identity || "watcher");
  if (who.startsWith("plugin-")) byId("orb").style.setProperty("--orb", /^#[0-9a-f]{6}$/i.test(onWatch.accent || "") ? onWatch.accent : "");
  else byId("orb").style.removeProperty("--orb");
  if (!faces) return;
  if (who.startsWith("plugin-")) faces.registerPluginCompanions([{identity: who, name: onWatch.name, accent: onWatch.accent}]);
  faces.updateFaces({...onWatch, live: ready, pulse_music: false, sounds: {on: options.sounds}}, lastLine ? {text: lastLine} : null);
}

// Without the face: the live call once a second for the plain orb, the jump and the device's sounds.
async function plainPoll() {
  clearTimeout(timers.plain);
  if (!ready || faces) return;
  if (document.visibilityState === "visible") {
    try {
      plainLive = await call(`live?since=${beatsSeq}`);
      const fresh = (plainLive.beats || []).filter((beat) => Number(beat.seq) > beatsSeq);
      if (fresh.length) {
        beatsSeq = Math.max(...fresh.map((beat) => Number(beat.seq)));
        window.dispatchEvent(new CustomEvent("vc-beats", {detail: fresh}));
      }
    } catch (_error) { plainLive = {}; }
  }
  timers.plain = setTimeout(plainPoll, 1000);
}

// Eight times a second, from what the face last heard: your companion's state and words, the jump's count, the plain
// orb's glow while they speak, the ship's moment (for the sounds) and the link light.
function watch() {
  clearTimeout(timers.watch);
  const live = (faces ? faces.pulseFeed().live : plainLive) || {};
  const vitals = live.vitals || {};
  const state = faces ? faces.faceState() : vitals.danger || vitals.overheating || vitals.low_fuel ? "alert" : live.speech ? "speaking" : "idle";
  const label = byId("who-state");
  if (label.dataset.state !== state) { label.dataset.state = state; label.textContent = FACE_STATE[state] || "On watch"; byId("comp").dataset.state = state; setText("talk-state", label.textContent); }
  if (tab !== "talk") tick(live, clockOffset);
  if (live.jump_clock && deck.place) header(deck);
  // The words with the voice: the thought the overlay is showing (a crewmate off watch named), else the latest line.
  const said = live.model?.thought;
  const speaker = String(said?.speaker || "");
  const by = speaker && speaker !== String(onWatch.identity || "") ? said.speaker_name || faces?.COMPANIONS?.[speaker]?.name || "" : "";
  setText("who-line", said?.text ? `${said.text}${by ? ` (${by})` : ""}` : nowLine);
  const holder = byId("face");
  const showing = holder.dataset.companion || String(onWatch.identity || "watcher");
  const plain = !faces || showing.startsWith("plugin-") || (plain3d && showing !== "watcher");
  if (holder.dataset.plain !== String(plain)) holder.dataset.plain = String(plain);
  if (plain) {
    const orb = byId("orb");
    orb.style.setProperty("--level", String(Math.min(1, Number(live.speech?.level) || (live.speech ? .5 : 0))));
    const danger = vitals.danger ? "danger" : "";
    if ((orb.dataset.state || "") !== danger) orb.dataset.state = danger;
  }
  const moment = vitals.jumping || live.jumping ? "jump" : vitals.fsd_charging ? "charging" : vitals.danger ? "danger" : "";
  if ((root.dataset.shipMoment || "") !== moment) root.dataset.shipMoment = moment;
  const link = byId("link"), ok = Date.now() - lastOk < 8000;
  if (link.dataset.state !== (ok ? "ok" : "lost")) { link.dataset.state = ok ? "ok" : "lost"; link.textContent = ok ? "Live" : "No link"; }
  timers.watch = setTimeout(watch, live.jump_clock ? 60 : 125);
}

// No WebGL here: the crew's displays can't start, so the plain orb stands in for them (the Watcher's eye draws without).
for (const name of ["aster-renderer-error", "crew-renderer-error"]) window.addEventListener(name, () => { plain3d = true; });

// -- the buttons: pressed in Elite, through the crew's own ship commands ----------------------------------------------
let saidTimer = 0;
function say(words, bad = false) {
  const node = byId("said");
  node.textContent = words; node.dataset.bad = String(bad); node.hidden = !words;
  clearTimeout(saidTimer); saidTimer = setTimeout(() => { node.hidden = true; }, 3600);
}
async function press(body) {
  try {
    const reply = await call("press", body);
    if (reply.said) say(reply.said, !reply.ok);
    if (reply.ok) { playSound("click"); setTimeout(() => poll("deck"), 350); }
  } catch (error) { say(error.message === "unpaired" ? "" : `That didn't get through: ${error.message}`, true); }
}
const HOLD_MS = 650;
function wireKeys(host) {
  let held = null;
  const drop = () => { if (!held) return; clearTimeout(held.timer); held.button.removeAttribute("data-holding"); held = null; };
  host.addEventListener("pointerdown", (event) => {
    const button = event.target.closest("[data-press].key"); if (!button || host.dataset.locked === "true" || button.dataset.hold !== "true" || button.getAttribute("aria-disabled") === "true") return;
    drop(); button.dataset.holding = "true";
    held = {button, timer: setTimeout(() => { const id = button.dataset.press; drop(); press({id}); }, HOLD_MS)};
  });
  for (const name of ["pointerup", "pointercancel", "pointerleave"]) host.addEventListener(name, drop);
  host.addEventListener("contextmenu", (event) => { if (event.target.closest(".key")) event.preventDefault(); });
  host.addEventListener("click", (event) => {
    const button = event.target.closest("[data-press].key"); if (!button) return;
    if (host.dataset.locked === "true") { say(LOOK_ONLY, true); return; }
    const why = button.getAttribute("aria-disabled") === "true";
    if (why) say(`${button.querySelector("b").textContent}: ${(button.querySelector("small")?.textContent || "not now").toLowerCase()}.`, true);
    else if (button.dataset.hold === "true") { if (event.detail === 0) press({id: button.dataset.press}); else say("Hold it to fire."); }
    else press({id: button.dataset.press});
  });
}
wireKeys(byId("keys"));
const LOOK_ONLY = "These only show what's on. To press them from here: Void Compass on your PC, Settings › Helm › POCKET DECK.";
for (const id of ["left", "keys"]) byId(id).addEventListener("click", (event) => {
  const pip = event.target.closest("[data-pip]"); if (!pip || pip.disabled) return;
  if (!pip.dataset.pip) { press({id: "power"}); return; }
  const [system, count] = pip.dataset.pip.split(",").map(Number), now = deck.ship?.pips?.[system];
  // The pip that's already the top one takes itself away again.
  press({id: "power", pips: [system, now === count * 2 ? count - 1 : count]});
});

// -- starting -----------------------------------------------------------------------------------------------------------
function start() {
  ready = true;
  byId("pair").hidden = true;
  fit();
  byId("app").hidden = false;
  byId("opt-sounds").checked = options.sounds;
  byId("opt-holograms").checked = options.holograms;
  byId("unpair").hidden = Boolean(here) || !token;
  byId("full-screen").hidden = !(window.pywebview || document.documentElement.requestFullscreen);
  following(options.follow); setHolograms(options.holograms);
  if (!started) {
    started = true;
    repaint();
    // The deck's own sounds (made here; your own files come from the PC with this device's token).
    startSounds((path) => path.replace("/api/data/deck-sound", "/pocket/api/sound") + `&t=${encodeURIComponent(token)}`);
    loadFaces().then(() => plainPoll());
    begin();
  } else {
    feedFace();
    plainPoll();
  }
  choose(tab, {follow: true});
  poll("deck");
  watch();
}

document.querySelector(".tabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-tab]");
  if (!button) return;
  const name = button.dataset.tab;
  // Choosing the screen the game is on follows it; any other is held.
  if (SCREENS.includes(name)) following(name === deck.doing);
  choose(name);
});
byId("follow").addEventListener("click", () => { following(!options.follow); if (options.follow && deck.doing) choose(deck.doing); });
const talk = () => choose("talk");
byId("comp").addEventListener("click", talk);
byId("comp").addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); talk(); } });
byId("menu-button").addEventListener("click", () => {
  const menu = byId("menu");
  menu.hidden = !menu.hidden;
  byId("menu-button").setAttribute("aria-expanded", String(!menu.hidden));
});
byId("opt-follow").addEventListener("change", (event) => { following(event.target.checked); if (options.follow && deck.doing && SCREENS.includes(tab)) choose(deck.doing); });
byId("opt-holograms").addEventListener("change", (event) => { options.holograms = event.target.checked; saveOptions(); setHolograms(options.holograms); });
byId("opt-sounds").addEventListener("change", (event) => {
  options.sounds = event.target.checked;
  saveOptions();
  setSounds({...(deck.companion?.sounds || {}), on: options.sounds});
  feedFace();
  if (options.sounds) playSound("click", {force: true});
});
byId("full-screen").addEventListener("click", () => {
  if (window.pywebview?.api?.full_screen) window.pywebview.api.full_screen();
  else if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
});
if (here) addEventListener("keydown", (event) => { if (event.key === "F11") { event.preventDefault(); window.pywebview?.api?.full_screen?.(); } });
byId("unpair").addEventListener("click", async () => {
  if (!window.confirm("Forget this device? You'd need a new code from Void Compass to pair it again.")) return;
  try { await call("unpair", {}); } catch (_error) { /* forgotten either way */ }
  forgotten();
});
byId("talk-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = byId("talk-text");
  const said = input.value.trim();
  if (!said) return;
  input.value = "";
  try {
    await call("talk", {text: said});
    setTimeout(() => poll("talk"), 1500);
  } catch (_error) { input.value = said; }
});
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && ready) { poll("deck"); if (tab === "talk") poll("talk"); plainPoll(); } });
let fitting = 0;
addEventListener("resize", () => { clearTimeout(fitting); fitting = setTimeout(fit, 60); });
document.fonts?.ready.then(() => { if (started) refit(); });

// Let in with the address alone, unless Void Compass asks for a code: the first answer says (call() shows the pairing).
fit();
if (here || token) start();
else call("deck").then(start, (error) => { if (error.message !== "unpaired") start(); });
