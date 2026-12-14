// Pocket Deck (5.9.1): Void Compass on any device on your network, drawn as the Navigation HUD is. Pairs once with a
// code from the PC (Settings › Pocket Deck), then shows your companion in the HUD's plate (where the
// HUD has your ship), what you're flying, the system, exploration, organics and Rhino mining, and talks to your
// companion, whose face is the deck header's own. Every request carries this device's token; the PC answers nothing
// without it.
import {playSound, setSounds, startSounds} from "./deck-sounds.js";

const TOKEN_KEY = "voidcompass.pocket.token";
const OPTIONS_KEY = "voidcompass.pocket.options";
const byId = (id) => document.getElementById(id);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (value, digits = 0) => (value === null || value === undefined || !Number.isFinite(Number(value)) ? "—"
  : Number(value).toLocaleString("en-GB", {maximumFractionDigits: digits, minimumFractionDigits: digits}));
const cr = (value) => {
  const n = Number(value) || 0;
  return n >= 1e9 ? `${num(n / 1e9, 1)} BN` : n >= 1e6 ? `${num(n / 1e6, 1)} M` : num(n);
};
const metres = (value) => (value === null || value === undefined ? "—" : value >= 1000 ? `${num(value / 1000, 1)} KM` : `${num(value)} M`);
const known = (value) => value !== null && value !== undefined && value !== "";

let token = "";
let options = {follow: true, sounds: false};
let tab = "now";
let picked = 0;
let now = {};
let beatsSeq = 0;
let lastOk = 0;
let started = false;
// The PC's clock less this device's (each answer says the PC's time): the jump is counted on the PC's.
let clockOffset = 0;
const timers = {};
// Your companion's face: console-face.js (the deck header's) with companion-ui.js, once loaded; who's on watch and
// their latest line; whether the crew's 3D displays couldn't start here (no WebGL), when the plain orb stands in.
let faces = null;
let onWatch = {};
let lastLine = "";
// The latest line as the deck has it (NOW, every few seconds); the overlay's own thought, when there is one, is shown
// in its place the moment it's said (the face's feed).
let nowLine = "Quiet for now.";
let plain3d = false;
let plainLive = {};
const FACE_STATE = {idle: "ON WATCH", speaking: "SPEAKING", listening: "LISTENING", working: "ASSESSING", alert: "ATTENTION"};
const COUNT_FROM = 4;

try { token = localStorage.getItem(TOKEN_KEY) || ""; } catch (_error) { token = ""; }
try { options = {...options, ...JSON.parse(localStorage.getItem(OPTIONS_KEY) || "{}")}; } catch (_error) { /* defaults */ }

function saveOptions() {
  try { localStorage.setItem(OPTIONS_KEY, JSON.stringify(options)); } catch (_error) { /* private mode */ }
}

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
  return reply;
}

// -- pairing ------------------------------------------------------------------------------------------------------
function showPairing(message = "") {
  byId("app").hidden = true;
  byId("pair").hidden = false;
  const code = new URLSearchParams(location.hash.slice(1)).get("pair") || "";
  if (code) byId("pair-code").value = code;
  if (!byId("pair-name").value) byId("pair-name").value = deviceName();
  byId("pair-status").textContent = message;
}

function deviceName() {
  const agent = navigator.userAgent;
  const kind = /iPad/.test(agent) ? "iPad" : /iPhone/.test(agent) ? "iPhone" : /Android/.test(agent) ? (/Mobile/.test(agent) ? "Android phone" : "Android tablet")
    : /Macintosh/.test(agent) ? "Mac" : /Windows/.test(agent) ? "Windows PC" : /Linux/.test(agent) ? "Linux computer" : "A device";
  return kind;
}

function forgotten() {
  token = "";
  try { localStorage.removeItem(TOKEN_KEY); } catch (_error) { /* private mode */ }
  Object.values(timers).forEach((timer) => clearTimeout(timer));
  feedFace();
  showPairing("This device isn't paired any more. Pair it again from Void Compass's Settings › Pocket Deck.");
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

// -- drawing ------------------------------------------------------------------------------------------------------
function theme(palette = {}) {
  for (const [key, value] of Object.entries(palette)) {
    if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) document.documentElement.style.setProperty(`--${key.replaceAll("_", "-")}`, value);
  }
}

function text(id, value, fallback = "—") {
  const node = byId(id);
  const next = value === undefined || value === null || value === "" ? fallback : String(value);
  if (node && node.textContent !== next) node.textContent = next;
}

function width(id, percent) {
  const node = byId(id);
  if (node) node.style.width = `${Math.max(0, Math.min(100, Number(percent) || 0))}%`;
}

function html(id, markup) {
  const node = byId(id);
  if (node && node.dataset.html !== markup) { node.dataset.html = markup; node.innerHTML = markup; }
  return node;
}

function list(id, rows, empty) {
  const node = html(id, rows.length ? rows.join("") : (empty ? `<li class="empty">${esc(empty)}</li>` : ""));
  // Arrows turn by their bearing (set through the style object: the page's policy allows no inline styles).
  node?.querySelectorAll("[data-turn]").forEach((arrow) => { arrow.style.transform = `rotate(${Number(arrow.dataset.turn) || 0}deg)`; });
}

const arrow = (degrees) => (degrees === null || degrees === undefined ? "" : `<i class="arrow" data-turn="${Number(degrees) || 0}">↑</i>`);
const chip = (label, value, tone = "") => `<span class="chip${tone ? ` tone-${tone}` : ""}"><b>${esc(label)}</b><em>${esc(value)}</em></span>`;

// The HUD's stars: the class's family, for its tone.
function starFamily(value) {
  const code = String(value || "").trim().toUpperCase();
  if (!code || code === "?") return "unknown";
  if (["H", "BH", "SUPERMASSIVEBLACKHOLE"].includes(code)) return "blackhole";
  if (["N", "NS"].includes(code)) return "neutron";
  if (code.startsWith("D")) return "dwarf";
  if (code === "TTS") return "tauri";
  if (code === "AEBE") return "a";
  if (code.startsWith("W")) return "wolf";
  if (code.startsWith("C")) return "carbon";
  if (code.startsWith("S")) return "m";
  if (code === "X") return "exotic";
  const primary = code[0].toLowerCase();
  return "obafgkmlty".includes(primary) ? primary : "unknown";
}

function star(id, starClass) {
  const node = byId(id);
  const name = `star-orb star-${starFamily(starClass)}`;
  if (node && node.className !== name) node.className = name;
}

// The plate's lamps: the ship's switches and warnings, each in the HUD's tones (what it's doing is the deck's readout).
const STATE_LAMP = {scooping: ["SCOOPING", "good"], danger: ["DANGER", "danger"]};
const SWITCH_LAMP = {"HARDPOINTS OUT": ["HARDPOINTS", "caution"], "SILENT RUNNING": ["SILENT", "info"], "FLIGHT ASSIST OFF": ["FA OFF", "caution"],
  "MASS LOCKED": ["MASS LOCK", "caution"], "OVERHEATING": ["HEAT", "danger"], "LOW FUEL": ["LOW FUEL", "danger"]};

function lamps(flight) {
  const rows = [];
  const state = STATE_LAMP[flight.ship_state];
  if (state) rows.push(state);
  for (const name of flight.ship_switches || []) if (SWITCH_LAMP[name]) rows.push(SWITCH_LAMP[name]);
  if (flight.shields_up === false) rows.push(["SHIELDS DOWN", "danger"]);
  const legal = String(flight.legal_state || flight.legal || "");
  if (legal && legal !== "Clean") rows.push([legal.toUpperCase(), "danger"]);
  html("lamps", rows.map(([label, tone]) => `<span class="lamp tone-${tone}">${esc(label)}</span>`).join(""));
}

function fuel(flight) {
  const percent = flight.fuel_percent;
  const gauge = byId("fuel-gauge");
  const tone = !known(percent) ? "unknown" : percent < 10 ? "danger" : percent < 25 ? "caution" : "";
  if ((gauge.dataset.tone || "") !== tone) gauge.dataset.tone = tone;
  gauge.classList.toggle("scooping", flight.ship_state === "scooping");
  const lit = known(percent) ? Math.round(Math.max(0, Math.min(100, Number(percent))) / 10) : 0;
  html("fuel-cells", Array.from({length: 10}, (_unused, index) => `<i${index < lit ? ' class="lit"' : ""}></i>`).join(""));
  text("fuel-value", known(percent) ? `${num(percent)}%` : "--", "--");
}

function regionLine(region) {
  if (!region?.name) return "REGION UNKNOWN";
  return `REGION ${String(Number(region.id) || 0).padStart(2, "0")} // ${String(region.name).toUpperCase()}`;
}

function renderNow(data) {
  now = data;
  theme(data.theme?.palette);
  byId("app").classList.toggle("no-crt", data.theme?.crt === false);
  const companion = data.companion || {};
  text("who-name", companion.name || "Your companion");
  text("who-role", (faces?.COMPANIONS?.[companion.identity]?.role || "Companion").toUpperCase());
  nowLine = data.line?.text ? `“${data.line.text}”${data.line.name && data.line.speaker !== companion.identity ? ` — ${data.line.name}` : ""}` : "Quiet for now.";
  setSounds({...(companion.sounds || {}), on: options.sounds});
  onWatch = companion;
  lastLine = String(data.line?.text || "");
  feedFace();
  const f = data.flight || {};
  lamps(f);
  fuel(f);
  // Where you are, as the HUD's location line has it.
  const facts = data.facts || {};
  const status = data.status || {};
  text("sys-name", f.system || facts.system || "—");
  star("sys-star", facts.star?.class);
  const starChip = byId("sys-star-chip");
  starChip.hidden = !facts.star?.class;
  text("sys-star-chip", facts.star?.class ? `STAR ${facts.star.class}` : "", "");
  text("sys-region", regionLine(f.region));
  text("ship-where", f.station ? `DOCKED // ${f.station}` : f.landed && f.body ? `LANDED // ${f.body}` : f.body || "", "");
  // The route: the next jump and its star, the line to the destination with the next stars on it.
  const route = data.route || {};
  const hops = route.hops || [];
  const block = byId("route-block");
  const routeState = !route.next ? "empty" : route.remaining === 0 ? "complete" : "active";
  if (block.dataset.routeState !== routeState) block.dataset.routeState = routeState;
  text("route-next", route.next || "NO ROUTE");
  star("route-star", hops[0]?.star_class);
  text("route-leg", known(hops[0]?.distance_ly) ? `${num(hops[0].distance_ly, 1)} LY` : route.distance || "", "");
  width("route-bar", route.percent);
  const from = Math.max(0, Math.min(100, Number(route.percent) || 0));
  html("route-hops", hops.map((hop, index) => `<span class="star-orb star-${starFamily(hop.star_class)}${hop.scoopable === false ? " no-fuel" : ""}"
    data-at="${(from + ((100 - from) * (index + 1)) / (hops.length + 1)).toFixed(2)}" title="${esc(`${hop.system} (${hop.star_class || "?"})`)}"><i></i></span>`).join(""));
  byId("route-hops").querySelectorAll("[data-at]").forEach((orb) => { orb.style.left = `${orb.dataset.at}%`; });
  text("route-left", route.next ? `${num(route.remaining)} ${route.remaining === 1 ? "JUMP" : "JUMPS"} LEFT` : "", "");
  text("route-final", route.final ? `TO ${String(route.final).toUpperCase()}${route.distance ? ` · ${route.distance}` : ""}` : "PLOT A ROUTE IN THE GAME", "");
  const warning = byId("route-warning");
  warning.hidden = !route.fuel_warning;
  text("route-warning", route.fuel_warning, "");
  // Your ship.
  // What it's doing is the plate's readout already: the chip is its shields.
  text("ship-state", f.shields_up === true ? "SHIELDS UP" : f.shields_up === false ? "SHIELDS DOWN" : "", "");
  text("ship-name", f.ship || f.ship_type || "Your ship");
  text("ship-type", f.ship && f.ship_type && f.ship !== f.ship_type ? f.ship_type : "", "");
  text("ship-hull", known(f.hull) ? `${num(f.hull)}%` : "—");
  byId("chip-hull").className = `chip${known(f.hull) ? (f.hull < 30 ? " tone-danger" : f.hull < 60 ? " tone-caution" : " tone-good") : ""}`;
  text("ship-cargo", `${num(f.cargo_t)} T`);
  const legal = String(f.legal || "Clean");
  text("ship-legal", legal.toUpperCase());
  byId("chip-legal").className = `chip ${legal === "Clean" ? "tone-good" : "tone-danger"}`;
  // This system.
  text("sys-population", facts.population ? `${cr(facts.population)} PEOPLE` : facts.system ? "UNINHABITED" : "", "");
  const factRows = [["SECURITY", status.security], ["GOVERNMENT", status.government], ["ALLEGIANCE", status.allegiance],
    ["ECONOMY", [status.economy, facts.economy2].filter(Boolean).join(" / ")],
    ["STAR", facts.star ? `${facts.star.label || facts.star.class}${facts.star.scoopable === false ? " · no fuel" : facts.star.scoopable ? " · scoopable" : ""}` : ""],
    ["SHIPS, 7 DAYS", facts.traffic ? num(facts.traffic.week) : ""]].filter(([, value]) => value);
  html("sys-facts", factRows.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join(""));
  list("sys-factions", (facts.factions || []).slice(0, 4).map((row) => `<li${row.controls ? ' data-tone="good"' : ""}><b>${esc(row.name)}</b>
    <small>${esc([row.controls ? "CONTROLS" : "", ...(row.states || [])].filter(Boolean).join(" · "))}</small><em>${num(row.influence, 1)}%</em></li>`));
  const sites = data.sites || {};
  list("sys-sites", (sites.groups || []).slice(0, 4).map((group) => `<li><b><i class="tag">${esc(String(group.kind).toUpperCase())}</i>${esc(group.body || "In space")}</b>
    <small>${esc((group.sites || []).map((site) => site.name + (site.new ? " (new)" : "")).join(" · "))}</small><em></em></li>`));
  // Data aboard.
  const unsold = data.unsold || {};
  text("unsold-total", `${cr((unsold.carto || 0) + (unsold.bio || 0))} CR`);
  html("unsold", [chip("CARTO", `${cr(unsold.carto)} CR`, unsold.carto ? "info" : ""), chip("ORGANIC", `${cr(unsold.bio)} CR`, unsold.bio ? "good" : ""),
    chip("SAMPLES", num(unsold.samples), unsold.samples ? "good" : "")].join(""));
}

function renderExplore(data) {
  const survey = data.survey || {};
  text("survey-title", survey.system ? String(survey.system).toUpperCase() : "THE SYSTEM");
  text("survey-count", survey.total ? `${num(survey.scanned)} / ${num(survey.total)} BODIES` : `${num(survey.scanned)} BODIES`);
  text("survey-percent", survey.total ? `${Math.round((survey.scanned * 100) / survey.total)}%` : "", "");
  width("survey-fill", survey.total ? (survey.scanned * 100) / survey.total : 0);
  list("survey-bodies", (survey.bodies || []).map((body) => {
    const tags = [body.bio_signals ? `<i class="tag bio">${body.bio_done ? "BIO DONE" : `BIO ${body.bio_signals}`}</i>` : "",
      body.geo_signals ? `<i class="tag geo">GEO ${body.geo_signals}</i>` : "", body.needs_mapping ? `<i class="tag map">MAP</i>` : "",
      body.rhino ? `<i class="tag geo">RHINO</i>` : ""].join("");
    const done = body.bio_signals && body.bio_done && !body.needs_mapping;
    return `<li${done ? ' data-tone="dim"' : ""}><b>${esc(body.body)}</b><small>${tags}</small><em>${body.value_cr ? `${cr(body.value_cr)} CR` : ""}</em></li>`;
  }), "Scan the system (honk, then the FSS) and its bodies appear here.");
}

function renderBio(data) {
  const sampling = data.sampling;
  text("bio-body", data.body || "", "");
  text("bio-species", sampling ? [sampling.species || sampling.genus, sampling.variant && sampling.variant !== sampling.species ? `(${sampling.variant.split(" - ").pop()})` : ""].filter(Boolean).join(" ") : "Nothing being sampled");
  const progress = sampling ? Number(sampling.progress) || 0 : 0;
  byId("bio-steps").querySelectorAll("i").forEach((step, index) => step.classList.toggle("done", index < progress));
  const gauge = byId("bio-gauge");
  const state = !sampling ? "idle" : data.nearest_m === null || data.nearest_m === undefined ? "idle" : data.clear ? "clear" : "close";
  if (gauge.dataset.state !== state) gauge.dataset.state = state;
  text("bio-distance", sampling && data.nearest_m !== null && data.nearest_m !== undefined ? metres(data.nearest_m) : "—");
  text("bio-need", !sampling ? "TAKE A SAMPLE TO BEGIN" : sampling.colony_m
    ? (data.clear ? `CLEAR: ${metres(sampling.colony_m)} FROM EVERY SAMPLE` : `MOVE ${metres(sampling.colony_m)} FROM THE LAST SAMPLE`)
    : "KEEP YOUR DISTANCE FROM THE SAMPLES");
  list("bio-samples", (data.samples || []).map((row) => `<li><b>Sample ${esc(row.progress || "")}</b><small>${row.relative !== null && row.relative !== undefined ? "Turn to face it" : "Bearing"} ${arrow(row.relative ?? row.bearing)}</small><em>${metres(row.distance_m)}</em></li>`));
  text("bio-done-count", data.completed?.length ? String(data.completed.length) : "", "");
  list("bio-done", (data.completed || []).map((row) => `<li data-tone="good"><b>${esc(row.species || row.genus)}</b><small>${esc(row.variant || "")}</small><em>${row.count > 1 ? `×${row.count}` : "✓"}</em></li>`),
    "Nothing analysed on this world yet.");
  liveTab("bio", Boolean(sampling));
}

function renderRhino(data) {
  text("rig-body", data.body || (data.on_surface ? "" : "NOT ON A SURFACE"), "");
  text("rig-spot", data.rig_spot || (data.on_surface ? "" : "Take the Rhino out on a planet's surface and your rigs show here."), "");
  list("rigs", (data.rigs || []).map((rig) => {
    const tone = rig.ready ? "good" : rig.here ? "warn" : "";
    const state = rig.ready ? "READY" : rig.here ? "HERE" : rig.fill_s && rig.ready_s ? `${Math.round((rig.fill_s / rig.ready_s) * 100)}%` : "";
    return `<li${tone ? ` data-tone="${tone}"` : ""}><b>Rig ${esc(rig.slot)} ${arrow(rig.relative ?? rig.bearing)}</b><small>${esc([rig.commodity, rig.tonnes ? `${num(rig.tonnes)} t` : "", state].filter(Boolean).join(" · "))}</small><em>${metres(rig.distance_m)}</em></li>`;
  }), data.on_surface ? "No rigs out. Mark one with your rig key as you deploy it." : "");
  text("deposit-value", data.value ? `${cr(data.value)} CR` : "", "");
  list("deposits", (data.deposits || []).map((row) => `<li${row.depleted ? ' data-tone="dim"' : ""}><b>${esc(row.commodity || "Deposit")} ${arrow(row.bearing)}</b><small>${esc([row.density, row.depleted ? "mined out" : ""].filter(Boolean).join(" · "))}</small><em>${row.distance !== null && row.distance !== undefined ? metres(row.distance) : ""}</em></li>`),
    data.on_surface ? "Refine some ore and the deposits you find are kept here." : "");
  liveTab("rhino", Boolean(data.in_rhino));
}

function renderTalk(data) {
  text("talk-who", now.companion?.name || "", "");
  const log = byId("talk-log");
  const rows = (data.talk || []).slice(-30).map((row) => `<li>${row.you ? `<span class="you">${esc(row.you)}</span>` : ""}${row.it ? `<span class="it">${esc(row.it)}</span>` : ""}</li>`);
  const markup = rows.join("") || `<li><span class="it">Ask anything: where's the nearest Interstellar Factors, how far to Colonia, how are my resolutions going…</span></li>`;
  if (log.dataset.html !== markup) { log.dataset.html = markup; log.innerHTML = markup; log.scrollTop = log.scrollHeight; }
}

// Follow the game: open BIO or RHINO when it starts, unless you picked a tab in the last minute.
const liveTabs = {};
function liveTab(name, live) {
  const button = document.querySelector(`.tabs [data-tab="${name}"]`);
  if (button && button.dataset.live !== String(live)) button.dataset.live = String(live);
  if (live && !liveTabs[name] && options.follow && tab !== name && Date.now() - picked > 60000) show(name);
  liveTabs[name] = live;
}

// -- polling (only while the page is on screen) --------------------------------------------------------------------
const VIEWS = {now: [renderNow, 3000], explore: [renderExplore, 3000], bio: [renderBio, 1000], rhino: [renderRhino, 2000], talk: [renderTalk, 3000]};
function poll(name) {
  clearTimeout(timers[name]);
  if (!token) return;
  const [render, every] = VIEWS[name];
  const visible = document.visibilityState === "visible";
  const wanted = name === "now" || name === tab || name === "bio" || name === "rhino";
  const run = visible && wanted ? call(name).then(render).catch(() => {}) : Promise.resolve();
  run.finally(() => {
    // BIO and RHINO are asked slowly in the background so Follow the game can notice them.
    const pace = name === tab || name === "now" ? every : 6000;
    timers[name] = setTimeout(() => poll(name), pace);
  });
}

// -- your companion's face -----------------------------------------------------------------------------------------
// The deck header's own (console-face.js): the Watcher's eye, Aster's and the crew's displays, given what the
// overlay's display is given, through this device's live call. Loaded on its own, so the deck works without it.
async function loadFaces() {
  try {
    const [face, ui] = await Promise.all([import("./dashboard/console-face.js"), import("./dashboard/companion-ui.js")]);
    face.startFaces([byId("face")], (path) => `${path.replace("/api/data/companion-live?beats_since=", "/pocket/api/live?since=")}&t=${encodeURIComponent(token)}`);
    faces = {...face, registerPluginCompanions: ui.registerPluginCompanions, COMPANIONS: ui.COMPANIONS};
  } catch (_error) { faces = null; }
  feedFace();
  if (now.companion) text("who-role", (faces?.COMPANIONS?.[now.companion.identity]?.role || "Companion").toUpperCase());
}

// Who's on watch and how their display is set. A plugin's companion has its face page on the PC alone: the plain orb,
// in its colour, stands in. The face asks for its feed only while this device is paired.
function feedFace() {
  const who = String(onWatch.identity || "watcher");
  if (who.startsWith("plugin-")) byId("orb").style.setProperty("--orb", /^#[0-9a-f]{6}$/i.test(onWatch.accent || "") ? onWatch.accent : "");
  else byId("orb").style.removeProperty("--orb");
  if (!faces) return;
  if (who.startsWith("plugin-")) faces.registerPluginCompanions([{identity: who, name: onWatch.name, accent: onWatch.accent}]);
  faces.updateFaces({...onWatch, live: Boolean(token), pulse_music: false, sounds: {on: options.sounds}}, lastLine ? {text: lastLine} : null);
}

// Without the face: the live call once a second for the plain orb and the device's sounds.
async function plainPoll() {
  clearTimeout(timers.plain);
  if (!token || faces) return;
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

// The jump as the game counts it (the PC's jump clock, on the PC's time): the charge, four numbers from StartJump, the
// drive engaging, then witch space (or supercruise). As the Navigation HUD's own readout reads it.
function jumpReading(clock, at) {
  if (!clock) return null;
  if (!clock.exact || clock.jump == null) return {text: "FSD CHARGING"};
  const leaving = clock.kind === "supercruise" ? "SUPERCRUISE" : "WITCH SPACE";
  if (clock.jumped || at >= clock.jump) return {text: leaving};
  const left = ((clock.engage ?? clock.jump) - at) / 1000;
  if (left > COUNT_FROM) return {text: "FSD CHARGING"};
  if (left <= 0) return {text: "ENGAGE"};
  const count = Math.ceil(left);
  return {text: `${clock.kind === "supercruise" ? "SUPERCRUISE" : "JUMP"} IN ${count}`, count};
}

// The deck's corner: the jump while there is one, else what the ship is doing; and the rail filling to the jump.
function readout(live) {
  const node = byId("ship-readout");
  const clock = live.jump_clock || null;
  const at = Date.now() + clockOffset;
  const reading = jumpReading(clock, at);
  const next = reading ? reading.text : String(now.flight?.ship_state_label || "");
  if (node.textContent !== next) {
    node.textContent = next;
    if (reading?.count) { node.classList.remove("count-pop"); void node.offsetWidth; node.classList.add("count-pop"); }
  }
  node.classList.toggle("counting", Boolean(reading?.count));
  const from = clock ? clock.press ?? clock.start ?? clock.count : null;
  const timed = Boolean(clock?.exact && from != null && clock.jump > from && !clock.jumped && at < clock.jump);
  byId("comms").classList.toggle("timed", timed);
  byId("comms").classList.toggle("quiet", !next);
  byId("ship-rail").style.transform = `scaleX(${timed ? Math.max(0, Math.min(1, (at - from) / (clock.jump - from))).toFixed(4) : 0})`;
}

// Four times a second, from what the face last heard: the notice (your companion's state, in its colour), the deck's
// readout, the plain orb's glow while they speak, the ship's moment (for the sounds) and the link light.
function watch() {
  clearTimeout(timers.watch);
  const live = (faces ? faces.pulseFeed().live : plainLive) || {};
  const vitals = live.vitals || {};
  const state = faces ? faces.faceState() : vitals.danger || vitals.overheating || vitals.low_fuel ? "alert" : live.speech ? "speaking" : "idle";
  const label = byId("who-state");
  if (label.dataset.state !== state) {
    label.dataset.state = state;
    label.textContent = FACE_STATE[state] || "ON WATCH";
    byId("app").dataset.state = state;
    const notice = byId("notice");
    notice.classList.remove("changing"); void notice.offsetWidth; notice.classList.add("changing");
  }
  readout(live);
  // The words with the voice: the thought the overlay is showing (a crewmate off watch named), else the latest line.
  const said = live.model?.thought;
  const speaker = String(said?.speaker || "");
  const by = speaker && speaker !== String(onWatch.identity || "") ? said.speaker_name || faces?.COMPANIONS?.[speaker]?.name || "" : "";
  text("who-line", said?.text ? `“${said.text}”${by ? ` — ${by}` : ""}` : nowLine);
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
  if ((document.documentElement.dataset.shipMoment || "") !== moment) document.documentElement.dataset.shipMoment = moment;
  const link = byId("link");
  const ok = Date.now() - lastOk < 8000;
  if (link.dataset.state !== (ok ? "ok" : "lost")) { link.dataset.state = ok ? "ok" : "lost"; link.textContent = ok ? "LIVE" : "NO LINK"; }
  timers.watch = setTimeout(watch, 250);
}

// No WebGL here: the crew's displays can't start, so the plain orb stands in for them (the Watcher's eye draws without).
for (const name of ["aster-renderer-error", "crew-renderer-error"]) window.addEventListener(name, () => { plain3d = true; });

function show(name) {
  tab = VIEWS[name] ? name : "now";
  document.querySelectorAll(".tabs [data-tab]").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.tab === tab)));
  document.querySelectorAll("[data-pane]").forEach((pane) => { pane.hidden = pane.dataset.pane !== tab; });
  // The face moves into TALK while it's open, large, and back to the plate after: one display, one 3D view.
  const home = tab === "talk" ? byId("talk-face") : byId("core").querySelector(".holo-bay");
  if (byId("face").parentElement !== home) home.prepend(byId("face"));
  byId("core").hidden = tab === "talk";
  byId("plate").classList.toggle("talking", tab === "talk");
  poll(tab);
}

function start() {
  byId("pair").hidden = true;
  byId("app").hidden = false;
  byId("opt-follow").checked = options.follow;
  byId("opt-sounds").checked = options.sounds;
  if (!started) {
    started = true;
    // The deck's own sounds (made here; your own files come from the PC with this device's token).
    startSounds((path) => path.replace("/api/data/deck-sound", "/pocket/api/sound") + `&t=${encodeURIComponent(token)}`);
    loadFaces().then(() => plainPoll());
  } else {
    feedFace();
    plainPoll();
  }
  Object.keys(VIEWS).forEach((name) => poll(name));
  watch();
  show(tab);
}

document.querySelector(".tabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-tab]");
  if (!button) return;
  picked = Date.now();
  show(button.dataset.tab);
});
byId("core").addEventListener("click", () => { picked = Date.now(); show("talk"); });
byId("menu-button").addEventListener("click", () => {
  const menu = byId("menu");
  menu.hidden = !menu.hidden;
  byId("menu-button").setAttribute("aria-expanded", String(!menu.hidden));
});
byId("opt-follow").addEventListener("change", (event) => { options.follow = event.target.checked; saveOptions(); });
byId("opt-sounds").addEventListener("change", (event) => {
  options.sounds = event.target.checked;
  saveOptions();
  setSounds({...(now.companion?.sounds || {}), on: options.sounds});
  feedFace();
  if (options.sounds) playSound("click", {force: true});
});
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
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && token) { Object.keys(VIEWS).forEach((name) => poll(name)); plainPoll(); } });

if (token) start(); else showPairing();
