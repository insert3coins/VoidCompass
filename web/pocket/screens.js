// Pocket Deck's screens (6.0.1): on foot, the Rhino (or another SRV), asteroids and flight; the survey's is survey.js. The deck sends the
// facts (dashboard_pocket_screens_mixin.py); here they're laid out and the holograms drawn. What they say in words, and
// the sums that move with the clock, are words.js, shared with the Navigation HUD. A reading Elite hasn't given is left
// out or says so. No inline styles: the page's policy allows none, so sizes and colours that come from the data are set
// through the style object (see put).
import {Stage, M, V} from "./assets/holo/holo.js";
import {Suits} from "./assets/holo/suits.js";
import {MiningModels} from "./assets/holo/mining-models.js";
import {FlightModels} from "./assets/holo/flight-models.js";
import {CraftModels} from "./assets/holo/craft-models.js";
import {BuiltModels} from "./assets/holo/built-models.js";
import {StationModels} from "./assets/holo/station-models.js";
import * as Ships from "./assets/holo/ships.js";
import * as W from "./assets/holo/words.js";
import {restSurvey, showSurvey} from "./survey.js";
import {airWords, away, clock, coolLeft, credits, esc, known, metres, num, plural, sentence, starChip as STAR_CHIP, starName, starTint, steepness, three, turnWords, warmth} from "./assets/holo/words.js";
export {esc};

const byId = (id) => document.getElementById(id);
const hashOf = (text) => [...String(text)].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7);

const ring = '<circle cx="23" cy="23" r="20" fill="none" stroke="currentColor" stroke-width="4"/>';
const ICON = {
  yes: `<svg viewBox="0 0 46 46">${ring}<path d="M13 24l7 7 13-15" fill="none" stroke="currentColor" stroke-width="5"/></svg>`,
  no: `<svg viewBox="0 0 46 46">${ring}<path d="M9.5 36.5l27-27" stroke="currentColor" stroke-width="4"/></svg>`,
  wait: `<svg viewBox="0 0 46 46">${ring}<path d="M23 11v13l9 6" fill="none" stroke="currentColor" stroke-width="4.5"/></svg>`,
  turn: `<svg viewBox="0 0 46 46">${ring}<path d="M16 33V23q0-5 5-5h9M25 12l6 6-6 6" fill="none" stroke="currentColor" stroke-width="4.5"/></svg>`,
  aim: '<svg viewBox="0 0 46 46"><circle cx="23" cy="23" r="15" fill="none" stroke="currentColor" stroke-width="4"/><path d="M23 2v13M23 31v13M2 23h13M31 23h13" stroke="currentColor" stroke-width="4"/></svg>',
  alarm: '<svg viewBox="0 0 34 34" aria-hidden="true"><path d="M17 3 32 30H2Z" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round"/><path d="M17 12v9M17 24.4v2.6" stroke="currentColor" stroke-width="3.4"/></svg>',
};
// Markup put in only when it's changed, then whatever it says about sizes and colours set through the style object.
const LATE = {w: ["width", "%"], h: ["height", "px"], left: ["left", "%"]};
export function put(host, html) {
  if (typeof host === "string") host = byId(host);
  if (!host || host._put === html) return false;
  host._put = html; host.innerHTML = html;
  for (const [key, [property, unit]] of Object.entries(LATE)) for (const node of host.querySelectorAll(`[data-${key}]`)) node.style[property] = `${Number(node.dataset[key]) || 0}${unit}`;
  for (const name of ["fill", "star"]) for (const node of host.querySelectorAll(`[data-${name}]`)) node.style.setProperty(`--${name}`, node.dataset[name]);
  return true;
}
const text = (id, value) => { const node = byId(id), next = String(value ?? ""); if (node && node.textContent !== next) node.textContent = next; };
// The attribute, not the property: an SVG has no hidden of its own.
const hide = (id, hidden) => byId(id)?.toggleAttribute("hidden", Boolean(hidden));
const mark = (node, key, value) => { const next = String(value); if (node.dataset[key] !== next) node.dataset[key] = next; };

// ---- The pieces the screens are made of -----------------------------------------------------------------------------
const gauge = (percent) => `<span class="gauge"><i data-w="${Math.max(0, Math.min(100, percent))}"></i></span>`;
// A tile: a reading with its unit, a bar and a note; or a word. `value` unknown: a dash, and no bar.
export const tile = ({name, value, unit = "", bar, note = "", bad = false, word = false}) =>
  `<div class="vital" data-alarm="${bad}"><small>${esc(name)}</small><strong class="${word ? "word" : ""}">${known(value) ? esc(value) : "—"}${known(value) && unit ? `<u>${esc(unit)}</u>` : ""}</strong>${known(bar) && known(value) ? gauge(bar) : ""}${note ? `<p>${esc(note)}</p>` : ""}</div>`;
export const big = (label, value, unit = "", fill = null, name = "", note = "", at = null) =>
  `<div class="near"><small>${esc(label)}</small><strong><span>${esc(value)}</span><u>${esc(unit)}</u></strong></div>${fill === null ? "" : `<div class="need"><span class="need-bar"><i data-w="${Math.max(0, Math.min(100, fill))}"></i>${at === null ? "" : `<u data-left="${Math.min(100, at)}"></u>`}</span><p><span>${esc(name)}</span><b>${esc(note)}</b></p></div>`}`;
// The big reading when it's a name, not a number: smaller, and it may take two lines.
const named = (label, name) => `<div class="near"><small>${esc(label)}</small><strong class="named"><span>${esc(name)}</span></strong></div>`;
export const list = (rows) => `<ul class="list">${rows.filter(([, value]) => known(value)).map(([name, value, tone]) => `<li class="${tone || ""}"><span>${esc(name)}</span><b>${esc(value)}</b></li>`).join("")}</ul>`;
const twos = (rows) => `<ul class="twos">${rows.filter(([, value]) => known(value)).map(([name, value, tone]) => `<li data-tone="${tone || ""}"><span>${esc(name)}</span><b>${esc(value)}</b></li>`).join("")}</ul>`;
const total = (value, unit, note) => `<div class="carry-total"><strong>${esc(value)}<u>${esc(unit)}</u></strong><span>${esc(note)}</span></div>`;
export const card = (id, heading, note, body) => { put(id, heading ? `<header><span>${esc(heading)}</span>${note ? `<b>${esc(note)}</b>` : ""}</header>${body}` : ""); hide(id, !heading); };
// A system, body or station keeps its own letters (c3-5196 isn't C3-5196), whatever the skin does to headings.
export const title = (name, under, extra = "", own = true) => put("title", `<div><h2 class="${own ? "own" : ""}">${esc(name)}</h2><p>${under}</p></div>${extra}`);
export const chip = (small, value) => `<div class="chip"><small>${esc(small)}</small><b>${esc(value)}</b></div>`;
// One answer from words.js. Red here is also for someone you may fire on.
const MOOD = {go: "go", stop: "stop", act: "wait", plain: "wait"};
export function verdict({icon, mood, words, note, small}) {
  mood = icon === "aim" && mood === "act" ? "stop" : MOOD[mood];
  put("verdict", `${ICON[icon]}<strong>${esc(words)}</strong><p>${esc(note)}${small ? `<span>${esc(small)}</span>` : ""}</p>`); mark(byId("main"), "mood", mood);
}
export function alarm(words, note = "", tone = "danger") {
  hide("alarm", !words); mark(byId("stage"), "alarm", Boolean(words)); mark(byId("stage"), "tone", words ? tone : "");
  if (words) put("alarm", `${ICON.alarm}<strong>${esc(words)}</strong><p>${esc(note)}</p>`);
}
function dial(heading, turn) {
  const ticks = Array.from({length: 24}, (_, i) => `<path class="tick" opacity="${i % 6 ? .4 : 0}" transform="rotate(${i * 15 - heading} 73 73)" d="M73 8v${i % 2 ? 4 : 7}"/>`).join("");
  const letters = ["N", "E", "S", "W"].map((letter, i) => { const a = (i * 90 - heading) * Math.PI / 180; return `<text x="${(73 + Math.sin(a) * 58).toFixed(1)}" y="${(73 - Math.cos(a) * 58).toFixed(1)}">${letter}</text>`; }).join("");
  return `<svg class="dial" viewBox="0 0 146 146" aria-hidden="true"><circle class="rim" cx="73" cy="73" r="70"/>${ticks}${letters}<path class="arrow" transform="rotate(${turn} 73 73)" d="M73 29L91 73L79 69V105H67V69L55 73Z"/></svg>`;
}
// The way to a place: how far, which way to turn, its bearing.
function way(from, heading, to) {
  const go = W.way(from, heading, to); if (!go) return null;
  return {...go, html: `<div class="back-body">${dial(heading ?? 0, go.turn)}<div><strong>${go.m}<u>${go.u}</u></strong><b>${known(heading) ? go.words : ""}</b><p>Bearing ${three(go.at)}</p></div></div>`};
}
const pips = (grade) => `<span class="pips">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= grade ? "on" : ""}"></i>`).join("")}</span>`;
function pipset(halves, press) {
  if (!halves) return "";
  return `<div class="pipset" data-press="${press}">${["Systems", "Engines", "Weapons"].map((name, i) => `<div><small>${name}</small><span>${[0, 1, 2, 3].map((n) => `<button type="button" data-pip="${i},${n + 1}" class="${halves[i] >= n * 2 + 2 ? "on" : halves[i] === n * 2 + 1 ? "half" : ""}" aria-label="${name} ${n + 1}"${press ? "" : " disabled"}></button>`).join("")}</span></div>`).join("")}${press ? '<button type="button" class="even" data-pip="">Balance</button>' : ""}</div>`;
}
const bars = (rows) => `<ul class="gauges">${rows.filter((row) => row).map(([name, percent, value, low]) => `<li data-low="${Boolean(low)}"><small>${esc(name)}</small>${known(percent) ? gauge(percent) : "<span></span>"}<b>${esc(value)}</b></li>`).join("")}</ul>`;

// ---- The maps, north up ---------------------------------------------------------------------------------------------
// Everything in `points` (each with the room round it) on a map w by h; what's far off is left out, and the card with
// the way to it says where it is.
function frame(w, h, points) {
  const xs = points.flatMap(([p, r = 0]) => [p[0] - r, p[0] + r]), ys = points.flatMap(([p, r = 0]) => [p[1] - r, p[1] + r]);
  const wide = Math.max(40, Math.max(...xs) - Math.min(...xs)), tall = Math.max(40, Math.max(...ys) - Math.min(...ys)), pad = Math.min(46, w * .09);
  const scale = Math.min((w - pad * 2) / wide, (h - pad * 2) / tall), mx = (Math.max(...xs) + Math.min(...xs)) / 2, my = (Math.max(...ys) + Math.min(...ys)) / 2;
  const at = (p) => [w / 2 + (p[0] - mx) * scale, h / 2 - (p[1] - my) * scale];
  const rough = 90 / scale, power = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough) || rough;
  return {w, h, scale, at, step};
}
function ground({w, h, scale, at, step}) {
  const [ox, oy] = at([0, 0]), s = step * scale; let out = "";
  for (let x = ((ox % s) + s) % s; x < w; x += s) out += `<path class="grid" d="M${x.toFixed(1)} 0V${h}"/>`;
  for (let y = ((oy % s) + s) % s; y < h; y += s) out += `<path class="grid" d="M0 ${y.toFixed(1)}H${w}"/>`;
  return out;
}
const furniture = ({h, scale, step}) => { const bar = (step * scale).toFixed(1), [m, u] = step >= 1000 ? [num(step / 1000), "km"] : [num(step), "m"]; return `<path class="furn-line" d="M24 44V20M18 27L24 18L30 27"/><text class="furn" x="24" y="61" text-anchor="middle">N</text><path class="furn-line" d="M18 ${h - 22}v6h${bar}v-6"/><text class="furn" x="${18 + Number(bar) + 10}" y="${h - 13}">${m} ${u}</text>`; };
const youMark = ([x, y], heading) => `<g class="you"><circle cx="${x}" cy="${y}" r="19"/><path transform="translate(${x} ${y}) rotate(${heading || 0})" d="M0 -14L10 11L0 5L-10 11Z"/></g>`;
const shipMark = ([x, y]) => `<g class="ship"><path d="M${x} ${y - 11}L${x + 10} ${y + 8}L${x} ${y + 3}L${x - 10} ${y + 8}Z"/></g>`;
// The names beside the marks, each on the first side that's on the map and over nothing else. `round`: how far the mark
// itself reaches; one with no `text` is only in the way.
const along = ([x, y], [a, b]) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({at: [x + (a - x) * n / 9, y + (b - y) * n / 9], round: 3}));       // a line is in the way too
function names(marks, {w, h, scale, step}) {
  const all = marks.filter(Boolean), box = ([x, y, anchor], long, size) => { const left = x - (anchor === "end" ? long : anchor === "middle" ? long / 2 : 0); return [left, y - size * .85, left + long, y + size * .25]; };
  const taken = [[0, 0, 44, 68], [0, h - 34, 90 + step * scale, h], ...all.map(({at: [x, y], round = 14, box: own}) => own || [x - round, y - round, x + round, y + round])], over = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  return all.filter((one) => one.text).map(({at: [x, y], round = 14, text: said, kind = "", size = 14}) => {
    const long = String(said).length * size * .6, gap = round + 5, mid = y + size * .36, low = y + gap + size * .85;
    const spots = [[x + gap, mid, "start"], [x - gap, mid, "end"], [x, low, "middle"], [x, y - gap, "middle"], [x + gap, low, "start"], [x - gap, low, "end"], [x + gap, y - gap, "start"], [x - gap, y - gap, "end"]].map((at) => ({at, b: box(at, long, size)}));
    // Nearer another place's mark than its own, it reads as that one's.
    const off = (b, [mx, my]) => Math.hypot((b[0] + b[2]) / 2 - mx, (b[1] + b[3]) / 2 - my), astray = (b) => Math.max(0, ...all.filter((one) => one.text && (one.at[0] !== x || one.at[1] !== y)).map((one) => 1 - off(b, one.at) / off(b, [x, y])));
    const wrong = ({b}) => (b[0] < 4 || b[1] < 4 || b[2] > w - 4 || b[3] > h - 4 ? 100 : 0) + taken.filter((one) => over(b, one)).length + astray(b) * .9, best = spots.reduce((a, b) => wrong(b) < wrong(a) ? b : a);
    taken.push(best.b); return `<text class="${kind}" x="${best.at[0].toFixed(1)}" y="${best.at[1].toFixed(1)}" text-anchor="${best.at[2]}">${esc(said)}</text>`;
  }).join("");
}
const hatched = (id, circles) => `<defs><pattern id="${id}-lines" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path class="hatch" d="M0 0V10"/></pattern><clipPath id="${id}-zone">${circles}</clipPath></defs>`;
const svg = ({w, h}, label, body) => put("view-map", `<svg viewBox="0 0 ${w} ${h}" aria-label="${esc(label)}">${body}</svg>`);
function room() { const view = byId("view"); return [view.clientWidth || 640, view.clientHeight || 420]; }

// ---- What's on now ----------------------------------------------------------------------------------------------
let deck = {};               // the last answer
let live = {};               // the last live answer (the jump)
let kind = "";               // what the middle shows: which hologram, map or list
let screen = "";
let offset = 0;              // the PC's clock less this device's
let jumpPhase = "";
let jumpKey = "";
let holograms = true;
let noGl = false;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const ship = () => deck.ship || {};
const theirs = () => Ships.ship(deck.fly?.fight?.target?.symbol);
// What you're flying: an Apex taxi is an Adder, Frontline's dropship a Vulture.
const flown = () => ship().craft === "ship" ? ship().symbol : ship().craft === "taxi" ? ship().ride || "adder" : "";
const buttonsOn = () => Boolean(deck.buttons?.power) && !deck.buttons.locked;

// What the middle's view holds: a canvas, a map, a picture with its arcs.
export function view(next, note = "") {
  kind = next; mark(byId("main"), "kind", next);
  const map = ["samples", "rigs"].includes(next), foe = next === "foe", survey = next === "survey";
  hide("view-map", !map); hide("view-arcs", !foe); hide("view-scene", !survey);
  if (foe) theirShip(); else { hide("view-canvas", map || survey || noGl); hide("view-art", true); }
  if (!map) put("view-map", "");
  if (next !== "route" && !survey) put("view-names", "");
  if (next !== "jump") { text("count", ""); byId("count").className = "count"; }
  put("view-note", note); hide("view-note", !note);
}
// A ship you've targeted is solid when there's a model of it, else its picture.
function theirShip() {
  const symbol = deck.fly?.fight?.target?.symbol, solid = !noGl && Boolean(theirs()), art = Boolean(symbol) && !solid && (noGl || !Ships.coming(symbol));
  hide("view-canvas", !solid); hide("view-art", !art); if (art) picture("view-art", symbol); return solid;
}
function log(rows) {
  const host = byId("log");
  put(host, (rows || []).map(([time, words, tone]) => `<li class="${esc(tone || "")}"><time>${esc(time)}</time><span>${esc(words)}</span></li>`).join("") || '<li class="none"><span>Nothing yet.</span></li>');
  trim();
}
// Only whole rows: the list shows as many events as there's room for.
function trim() {
  const host = byId("log"), floor = host.clientHeight; for (const row of host.children) row.hidden = false;
  if (floor > 20) for (const row of [...host.children].reverse()) if (row.offsetTop - host.offsetTop + row.offsetHeight > floor + 1) row.hidden = true;
  // A long route's stops beside it, on a tablet: as many as fit, the nearest first.
  const read = byId("read"), rows = [...read.querySelectorAll(".rows > li")]; for (const row of rows) row.hidden = false;
  while (rows.length && read.scrollHeight > read.clientHeight + 1) rows.pop().hidden = true;
}
function lamp(up, words) { const node = byId("left-lamp"); hide("left-lamp", up === null || up === undefined); if (!known(up)) return; mark(node, "on", up); const said = node.lastElementChild; if (said.textContent !== words) said.textContent = words; }

// ---- On foot ------------------------------------------------------------------------------------------------------
const PART = {"Night Vision": "visor", "Enhanced Tracking": "visor", "Improved Battery Capacity": "pack", "Increased Air Reserves": "pack", "Extra Backpack Capacity": "pack",
  "Reduced Tool Battery Consumption": "pack", "Improved Jump Assist": "jets", "Increased Sprint Duration": "leg", "Combat Movement Speed": "leg", "Damage Resistance": "chest",
  "Faster Shield Regen": "shoulder", "Added Melee Damage": "shoulder", "Extra Ammo Capacity": "belt", "Quieter Footsteps": "boot"};
// A weapon's outline, laid on its side: the two we've drawn.
const guns = {};
function gun(name) {
  const shape = /aphelion/i.test(name) ? "aphelion" : /zenith/i.test(name) ? "zenith" : ""; if (!shape) return "";
  if (guns[shape]) return guns[shape];
  const flat = Suits.SHAPES[shape].parts.map((part) => part.map(([x, y]) => [y, x])), all = flat.flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), k = 100 / (Math.max(...xs) - x0);
  return guns[shape] = `<svg viewBox="-2 -2 104 ${((Math.max(...ys) - y0) * k + 4).toFixed(1)}" preserveAspectRatio="xMaxYMid meet" aria-hidden="true">${flat.map((part) => `<path d="M${part.map(([x, y]) => `${((x - x0) * k).toFixed(1)} ${((y - y0) * k).toFixed(1)}`).join("L")}Z"/>`).join("")}</svg>`;
}
const suitKind = (suit) => /dominator/i.test(suit?.name) ? "dominator" : /maverick/i.test(suit?.name) ? "maverick" : "artemis";
function leftSuit(d) {
  const suit = d.suit; batteries = []; mark(byId("left"), "armed", false);
  text("left-name", suit?.name || "Your suit"); put("left-under", suit ? `Grade ${esc(suit.grade ?? "?")} ${pips(suit.grade || 0)}${suit.loadout ? ` &nbsp;“${esc(suit.loadout)}”` : ""}` : "Elite says which when you next put it on");
  lamp(d.shield, d.shield ? "Shield up" : "Shield down");
  document.querySelectorAll("#bay .call").forEach((call, i) => { const label = suit?.mods?.[i] || ""; call.hidden = !label; if (call.textContent !== label) call.textContent = label; call.dataset.part = PART[label] || "chest"; });
  const arms = (suit?.weapons || []).map((row) => { const shape = gun(row.name); return `<li class="${shape ? "gun" : ""}"><small>${esc(row.slot)}</small><b>${esc(row.name)}</b>${shape}<span>${known(row.grade) ? `G${esc(row.grade)}` : ""}</span></li>`; }).join("");
  put("left-below", `${d.hand ? `<div class="hand"><small>In hand</small><strong>${esc(d.hand)}</strong></div>` : ""}${arms ? `<ul class="arms">${arms}</ul>` : ""}${d.pack?.length ? `<ul class="pack" aria-label="Backpack">${d.pack.map((row) => `<li><b>${num(row.count)}</b>${esc(row.name)}</li>`).join("")}</ul>` : ""}`);
}
function showFoot(d) {
  const body = d.body || {}, cold = /cold|hot/i.test(d.warning), severe = /^Very/.test(d.warning || ""), home = d.home && d.you ? way(d.you.at, d.you.heading, d.home.at) : null;
  leftSuit(d);
  put("vitals", tile({name: "Health", value: d.health, unit: "%", bar: d.health, bad: d.low_health, note: d.out ? "" : "Only on foot"})
    + tile({name: "Oxygen", value: d.oxygen, unit: "%", bar: d.oxygen, bad: d.low_oxygen, note: d.out ? "" : "Only on foot"})
    + tile({name: "Outside", value: warmth(d.temperature_k ?? body.temperature_k), unit: "°C", bad: severe, note: d.warning || (known(d.temperature_k ?? body.temperature_k) ? "No warning" : "Not read yet")})
    + tile({name: "Gravity", value: known(d.gravity_g) ? num(d.gravity_g, 2) : null, unit: "g", note: body.class || ""})
    + tile({name: "Air", value: d.breathable === null || d.inside ? (d.inside ? "Station air" : "—") : d.breathable ? "Breathable" : "Not breathable", word: true, note: d.inside ? "" : airWords(d) || "Not scanned yet"}));
  const warnings = [d.low_oxygen && "Low oxygen", d.low_health && "Low health", severe && d.warning].filter(Boolean), pack = Object.fromEntries((d.pack || []).map((row) => [row.name.toLowerCase(), row.count]));
  const help = [d.low_health && pack.medkit ? `You have ${plural(pack.medkit, "medkit")}.` : "", (d.low_oxygen || cold) && pack["energy cell"] ? `You have ${plural(pack["energy cell"], "energy cell")}.` : ""].join(" ").trim();
  alarm(sentence(warnings.join(", ").toLowerCase()), [home && `${d.home.name} ${home.m} ${home.u}, ${home.words.toLowerCase()}.`, help].filter(Boolean).join(" "));
  if (d.inside && d.port) { showPort(d.port, ship()); } else if (d.sample?.taken) samples(d, home); else search(d);
  card("side-a", d.home ? "Way back" : "", d.home ? (d.home.ship ? d.home.name : d.home.name.toUpperCase() === "NOMAD" ? "Nomad" : d.home.name) : "", home ? home.html : '<p class="none">Where you left it isn\'t known yet.</p>');
  mark(byId("side-a"), "alarm", warnings.length > 0);
  const c = d.carrying || {};
  card("side-b", "Carrying", d.signals ? `${num(d.logged)} of ${num(d.signals)} here` : "", c.samples ? total(credits(c.total), "cr", plural(c.samples, "sample"))
    + list([...(c.here || []).map((row) => [row.name, credits(row.value)]), d.sample ? [`${d.sample.species}, ${d.sample.progress} of 3`, `+${credits(d.sample.value)}`, "pending"] : ["", null]]) : '<p class="none">No organic data aboard.</p>');
}
function steps(progress) { return `<ul class="steps">${[1, 2, 3].map((n) => `<li class="${n <= progress ? "done" : n === progress + 1 ? "next" : ""}"><b>${n}</b><small>${n <= progress ? "Taken" : n === progress + 1 ? "Next" : ""}</small></li>`).join("")}</ul>`; }
function samples(d, home) {
  const s = d.sample, need = s.colony_m, taken = s.taken || [], you = d.you?.at, heading = d.you?.heading;
  title(s.species, [s.colour && esc(s.colour), s.value ? `<b>${credits(s.value)} cr</b>` : "", s.footfall ? "first footfall" : ""].filter(Boolean).join(" &nbsp;·&nbsp; "), steps(s.progress), false);
  const at = W.sampling(d), {reach, near, out} = at;
  const [value, unit] = known(near) ? metres(near) : ["—", ""];
  put("read", big("From your nearest sample", value, unit, known(near) && need ? near / need * 100 : null, `${s.genus || "It"} needs`, need ? `${num(need)} m` : "")
    + `<ul class="rows">${[...reach].sort((a, b) => b.n - a.n).map((row) => `<li data-ok="${need ? row.m >= need : true}"><span>Sample ${row.n}</span><b>${metres(row.m).join(" ")}</b><em>${!need ? "" : row.m >= need ? "Clear" : "Too close"}</em></li>`).join("")}</ul>`);
  verdict(W.sampleSays(d, at));
  if (!taken.length) { around(d); return; }
  view("samples"); if (!you) { put("view-map", ""); return; }
  const [w, h] = room(), far = d.home && away(d.home.at, you) < (need || 300) * 2.6, map = frame(w, h, [...taken.map((one) => [one.at, need || 60]), [you, 30], ...(far ? [[d.home.at, 20]] : []), ...(out ? [[out.at, 20]] : [])]), {at: on, scale} = map;
  const r = (need || 0) * scale, nearest = taken.reduce((a, b) => (away(a.at, you) <= away(b.at, you) ? a : b)), [yx, yy] = on(you), [nx, ny] = on(nearest.at), circles = need ? taken.map((one) => { const [x, y] = on(one.at); return `<circle cx="${x}" cy="${y}" r="${r}"/>`; }).join("") : "", outAt = out && on(out.at), ring = `${num(need)} m round sample ${nearest.n}`, over = Math.max(16, ny - r - 9);
  svg(map, "Map of your samples, north up", `${hatched("sample", circles)}${ground(map)}<g class="zone" opacity="${out ? .13 : .05}">${circles}</g><rect width="${w}" height="${h}" clip-path="url(#sample-zone)" fill="url(#sample-lines)" opacity="${out ? .5 : .2}"/>
    ${need ? taken.map((one) => { const [x, y] = on(one.at); return `<circle class="ring${one === nearest ? " near" : ""}" cx="${x}" cy="${y}" r="${r}"/>`; }).join("") : ""}<polyline class="trail" points="${(d.trail || []).map((p) => on(p).map((n) => n.toFixed(1)).join()).join(" ")}"/><path class="tie" d="M${nx} ${ny}L${yx} ${yy}"/>
    ${out ? `<path class="out" d="M${yx} ${yy}L${outAt[0]} ${outAt[1]}"/>` : ""}${taken.map((one) => { const [x, y] = on(one.at); return `<g class="pin"><circle cx="${x}" cy="${y}" r="13"/><text x="${x}" y="${y + 5}">${one.n}</text></g>`; }).join("")}${far ? shipMark(on(d.home.at)) : ""}
    ${need ? `<text class="furn" x="${nx}" y="${over}" text-anchor="middle">${ring}</text>` : ""}${youMark([yx, yy], heading)}${furniture(map)}
    ${names([...taken.map((one) => ({at: on(one.at)})), ...along([nx, ny], [yx, yy]), ...(out ? along([yx, yy], outAt) : []), need ? {at: [nx, over], box: [nx - ring.length * 4, over - 12, nx + ring.length * 4, over + 4]} : null, out ? {at: outAt, round: 4, text: `${num(out.m)} m`, kind: "out-label", size: 17} : null, {at: [yx, yy], round: 20, text: "You"}, far ? {at: on(d.home.at), round: 11, text: d.home.name, kind: "ship"} : null], map)}`);
}
// Nothing being sampled: what's still here to find, and the ground round you.
function search(d) {
  const left = d.left || [], done = d.signals && d.logged >= d.signals, you = d.you?.at, world = deck.place?.body || "", t = d.target, [far, unit] = t ? metres(t.distance_m) : [];
  title(world || "On foot", done ? "Everything here is logged" : d.signals ? `<b>${num(d.logged)} of ${num(d.signals)}</b> biological signals logged` : d.out ? "No biological signals known here" : "You're not on foot");
  put("read", t ? big(`To ${t.label}`, far, unit) + twos([["Bearing", three(t.bearing)], ["Turn", known(t.turn) ? turnWords(t.turn) : "—"], ["At this pace", t.eta_s ? `About ${W.soon(t.eta_s)}` : "—"], ["Still to find here", left.length && !done ? plural(left.length, "species", "species") : null]]) : left.length && !done ? `<div class="near small"><small>Still to find, the most valuable first</small></div><ul class="rows finds">${left.map((row) => `<li data-ok="${row.sure}"><span>${esc(row.name)}</span><b>${row.value ? `${credits(row.value)} cr` : ""}</b><em>${row.sure ? "Found" : "Predicted"}</em></li>`).join("")}</ul>` : big("From where you landed", d.home && you ? metres(away(d.home.at, you))[0] : "—", d.home && you ? metres(away(d.home.at, you))[1] : ""));
  verdict(t ? W.footGoing(t) : W.searchSays(d)); around(d);
}
// Just the ground round you: the way you've walked and where you left your ship.
function around(d) {
  const you = d.you?.at; view("samples"); if (!you) { put("view-map", '<p class="none">The map starts when you\'re on the ground.</p>'); return; }
  const t = d.target?.at && away(d.target.at, you) < 8000 ? d.target : null, near = Boolean(d.home && away(d.home.at, you) < 4000), [w, h] = room(), map = frame(w, h, [[you, 60], ...(t ? [[t.at, 40]] : []), ...(near ? [[d.home.at, 40]] : []), ...(d.trail || []).slice(-60).map((p) => [p, 10])]);
  svg(map, "Map round you, north up", `${ground(map)}${t ? `<path class="go" d="M${map.at(you).join(" ")}L${map.at(t.at).join(" ")}"/>${(([x, y]) => `<g class="spot"><circle cx="${x}" cy="${y}" r="10"/></g>`)(map.at(t.at))}` : ""}<polyline class="trail" points="${(d.trail || []).map((p) => map.at(p).map((n) => n.toFixed(1)).join()).join(" ")}"/>${near ? shipMark(map.at(d.home.at)) : ""}${youMark(map.at(you), d.you.heading)}${furniture(map)}
    ${names([...(t ? along(map.at(you), map.at(t.at)) : []), t ? {at: map.at(t.at), round: 10, text: t.label, kind: "spot"} : null, {at: map.at(you), round: 20, text: "You"}, near ? {at: map.at(d.home.at), round: 11, text: d.home.name, kind: "ship"} : null], map)}`);
}

// ---- The Rhino, or another SRV --------------------------------------------------------------------------------------
const VEHICLE = {rhino: "Rhino", scarab: "Scarab", scorpion: "Scorpion", nomad: "Nomad", srv: "SRV"};
const PLAIN_VEHICLE = (name) => VEHICLE[name] || sentence(name) || "SRV";
function showRhino(d) {
  const rhino = d.vehicle === "rhino", name = PLAIN_VEHICLE(d.vehicle), s = ship(), mother = d.holds?.SHIP || {}, round = W.rigRound(d), {own, rigs, you, heading, full, next, to, spot, left} = round;
  text("left-name", name); put("left-under", esc([s.name && `From the ${s.name}`, s.type].filter(Boolean).join(", ")) || "");
  lamp(d.inside ? s.shields : null, s.shields ? "Shield up" : "Shield down"); calls(false);
  put("left-below", bars([["Hull", d.hull, known(d.hull) ? `${num(d.hull)}%` : "No damage", known(d.hull) && d.hull < 40], d.inside ? ["Fuel", d.fuel_percent, known(d.fuel_percent) ? `${num(d.fuel_percent)}%` : known(d.fuel_t) ? `${num(d.fuel_t, 2)} t` : "—", known(d.fuel_percent) && d.fuel_percent < 20] : null]) + (d.inside ? pipset(s.pips, buttonsOn()) : ""));
  const home = d.home && you ? way(you, heading, d.home.at) : null, run = d.run;
  const tiles = rhino ? [{name: "Rhino hold", value: own.capacity ? num(own.used) : null, unit: `of ${num(own.capacity)} t`, bar: own.capacity ? own.used / own.capacity * 100 : null, bad: full, note: own.capacity ? `${num(round.free)} t free` : d.inside ? "Not read yet" : "Aboard the ship"}] : [{name: "Cargo", value: num(own.used ?? 0), unit: "t"}];
  tiles.push({name: "Ship hold", value: known(mother.used) ? num(mother.used) : null, unit: `of ${num(mother.capacity)} t`, bar: mother.capacity ? mother.used / mother.capacity * 100 : null, note: mother.partial ? "At least this much" : known(round.room) ? `${num(round.room)} t free` : ""});
  tiles.push(rhino ? {name: "This run", value: run ? num(run.tonnes) : null, unit: "t", note: run?.taken?.[0]?.name || "From your rigs"} : {name: "Gravity", value: known(d.body?.gravity_g) ? num(d.body.gravity_g, 2) : null, unit: "g", note: d.body?.class || ""});
  tiles.push(rhino ? {name: "Rate", value: known(run?.rate) ? num(run.rate) : null, unit: "t an hour", note: known(run?.rate) ? "Over this run" : "After five minutes"} : {name: "Outside", value: warmth(d.body?.temperature_k), unit: "°C", note: known(d.body?.temperature_k) ? "From the scan" : "Not scanned yet"});
  tiles.push(rhino ? {name: "A rig gives", value: known(d.per_visit) ? num(d.per_visit) : null, unit: "t a visit", note: known(d.per_visit) ? "Your own average" : "Learnt as you collect"} : {name: "Rigs out", value: num(rigs.length)});
  put("vitals", tiles.map(tile).join(""));
  alarm(full ? "Rhino hold full" : "", full && round.loses ? `${round.loses}.` : "", "note");
  // Once it's gone up, or come down again when called, where it is isn't known.
  if (d.home || !rhino || !d.inside || !you) card("side-a", d.home ? "Way back" : "", d.home_name || "", home ? home.html : "");
  else card("side-a", "Your ship", d.home_name || "", `<p class="none">${round.there ? "Down near you. Elite doesn't say where." : "Up, until you call it."}</p>`);
  mark(byId("side-a"), "alarm", Boolean(full));
  const aboard = d.aboard;
  if (run) card("side-b", "Taken this run", `${num(run.minutes)} min out`, total(num(run.tonnes), "t", "From your rigs") + list(run.taken.map((row) => [row.name, `${num(row.t)} t`])));
  else if (aboard) card("side-b", "Your last run", known(aboard.minutes) ? `${num(aboard.minutes)} min` : "", total(num(aboard.refined_t), "t", known(aboard.tph) ? `${num(aboard.tph)} t an hour` : "") + list([...(aboard.taken || []).map((row) => [row.commodity, `${num(row.t)} t`]), (aboard.lost || []).length ? ["Lost by going aboard", sentence(W.rigNames(aboard.lost.map((rig) => rig.slot))), "bad"] : ["", null]]) + `<p class="none">${esc(aboard.next || "")}</p>`);
  else card("side-b", "Deposits here", (d.deposits || []).length ? num(d.deposits.length) : "", (d.deposits || []).length ? list(d.deposits.slice(0, 6).map((row) => [row.commodity || "Deposit", row.depleted ? "Mined out" : you ? metres(away(you, row.at)).join(" ") : ""])) : '<p class="none">Refine some ore and the deposits you find are kept here.</p>');
  if (!d.on_surface) { title(name, "Rigs, deposits and the way back, on a planet's surface"); put("read", ""); verdict(W.rhinoSays(d, round)); view("samples"); put("view-map", '<p class="none">The map starts when you\'re on the ground.</p>'); return; }
  const mineral = next?.commodity || rigs.find((rig) => rig.commodity)?.commodity || run?.taken?.[0]?.name || "";
  const boxes = `<ul class="rigs">${[1, 2, 3, 4, 5, 6].map((n) => { const rig = rigs.find((one) => one.n === n); if (!rig) return `<li class="out" data-fill="0"><b>Rig ${n}</b><small>Not out</small></li>`; const part = rig.ready_s ? Math.min(100, (rig.fill_s || 0) / rig.ready_s * 100) : 0; return `<li class="${rig.ready ? "ready" : ""}" data-fill="${part.toFixed(0)}"><b>Rig ${n}</b><small>${rig.ready ? "Ready" : rig.collecting ? "Collecting" : rig.ready_s ? clock(rig.ready_s - rig.fill_s) : clock(rig.fill_s || 0)}</small></li>`; }).join("")}</ul>`;
  title(mineral || (rigs.length ? "Your rigs" : rhino ? "No rigs down" : name), [rigs.length ? `${plural(rigs.length, "rig")} down` : "", known(d.learnt_s) && rhino ? `${rigs.length ? "a" : "A"} rig of yours fills in about <b>${clock(d.learnt_s)}</b>` : ""].filter(Boolean).join(" &nbsp;·&nbsp; ") || esc(d.body?.class || ""), rhino || rigs.length ? boxes : "", false);
  const far = (p) => you ? away(you, p) : null, rows = (skip) => `<ul class="rows">${rigs.filter((rig) => rig !== skip).map((rig) => `<li data-ok="${Boolean(rig.ready)}"><span>Rig ${rig.n}</span><b>${you ? metres(far(rig.at)).join(" ") : ""}</b><em class="${rig.ready ? "" : "soon"}">${rig.ready ? "Ready" : rig.collecting ? "Collecting" : rig.ready_s ? clock(rig.ready_s - rig.fill_s) : "Filling"}</em></li>`).join("")}</ul>`;
  if (full) put("read", (home ? big("To your ship", home.m, home.u, 100, "Rhino hold", "No room left") : big("Rhino hold", num(own.used), "t", 100, "No room left")) + rows(rigs.find((rig) => !rig.ready)));
  else if (next?.ready && to) put("read", big(`To rig ${next.n}`, to.m, to.u, 100, to.words, "Ready") + rows(next));
  else if (next?.collecting) put("read", big(`From rig ${next.n} so far`, num(next.haul || 0), "t") + rows(next));
  else if (next?.ready_s) put("read", big(`Rig ${next.n} is ready in`, clock(left), "", next.fill_s / next.ready_s * 100, to ? `${to.m} ${to.u} away` : "", `${clock(next.fill_s)} of ${clock(next.ready_s)}`) + rows(next));
  else if (next) put("read", big(`Rig ${next.n} has been filling`, clock(next.fill_s || 0)) + rows(next) + '<p class="none">How long yours take is learnt as you collect them.</p>');
  else if (d.target && you) { const go = way(you, heading, d.target.at); put("read", big(`To ${d.target.label}`, go.m, go.u) + twos([["Bearing", three(go.at)], ["Turn", go.words]])); }
  else put("read", home ? big("To your ship", home.m, home.u) : "");
  verdict(W.rhinoSays(d, round, deck.buttons && !deck.buttons.locked ? "With your rig key, or the button below" : "With your rig key"));
  view("rigs");
  const [w, h] = room(), gap = d.spacing_m || 78, shipNear = d.home && you && away(d.home.at, you) < 1200, points = [...rigs.map((rig) => [rig.at, gap]), ...(you ? [[you, rigs.length ? 14 : 80]] : []), ...(shipNear ? [[d.home.at, 30]] : []), ...(spot?.at && rigs.length ? [[spot.at, 20]] : []), ...(d.target && you && away(d.target.at, you) < 5000 ? [[d.target.at, 30]] : [])];
  if (!points.length) { put("view-map", '<p class="none">The map starts when you drive out.</p>'); return; }
  const map = frame(w, h, points), {at, scale} = map, r = gap * scale, circles = rigs.map((rig) => { const [x, y] = at(rig.at); return `<circle cx="${x}" cy="${y}" r="${r}"/>`; }).join(""), dot = Math.max(11, Math.min(20, r * .34)), rim = dot + 4 + dot * .05, arc = 2 * Math.PI * rim, goal = full ? shipNear ? d.home.at : null : next ? next.at : d.target?.at;
  svg(map, "Map of your rigs, north up", `${hatched("rig", circles)}${ground(map)}<g class="zone" opacity=".06">${circles}</g><rect width="${w}" height="${h}" clip-path="url(#rig-zone)" fill="url(#rig-lines)" opacity=".2"/>${rigs.map((rig) => { const [x, y] = at(rig.at); return `<circle class="ring" cx="${x}" cy="${y}" r="${r}"/>`; }).join("")}
    ${goal && you ? `<path class="go" d="M${at(you).join(" ")}L${at(goal).join(" ")}"/>` : ""}${(d.deposits || []).filter((row) => row.at[0] !== undefined).map((row) => { const [x, y] = at(row.at); return x < 0 || y < 0 || x > w || y > h ? "" : `<g class="lode${row.depleted ? " gone" : ""}"><path d="M${x} ${y - 7}l7 7l-7 7l-7-7z"/></g>`; }).join("")}${shipNear ? shipMark(at(d.home.at)) : ""}
    ${spot?.at && rigs.length && !spot.here && !full ? (([x, y]) => `<g class="spot"><path d="M${x - 8} ${y}H${x + 8}M${x} ${y - 8}V${y + 8}"/><circle cx="${x}" cy="${y}" r="13"/></g>`)(at(spot.at)) : ""}${d.target && map ? (([x, y]) => x < 0 || y < 0 || x > w || y > h ? "" : `<g class="spot"><circle cx="${x}" cy="${y}" r="10"/></g>`)(at(d.target.at)) : ""}
    ${rigs.map((rig) => { const part = rig.ready ? arc : rig.ready_s ? Math.min(1, rig.fill_s / rig.ready_s) * arc : 0, [x, y] = at(rig.at); return `<g class="rig${rig.ready ? " ready" : ""}"><circle class="body" cx="${x}" cy="${y}" r="${dot.toFixed(1)}"/><circle class="track" cx="${x}" cy="${y}" r="${rim.toFixed(1)}"/><circle class="fill" cx="${x}" cy="${y}" r="${rim.toFixed(1)}" stroke-dasharray="${part.toFixed(1)} ${arc.toFixed(1)}" transform="rotate(-90 ${x} ${y})"/><text class="n" x="${x}" y="${y + 6}">${rig.n}</text>${dot > 16 ? `<text class="say" x="${x}" y="${y + 46}">${rig.ready ? "Ready" : rig.ready_s && !rig.collecting ? clock(rig.ready_s - rig.fill_s) : ""}</text>` : ""}</g>`; }).join("")}
    ${you ? youMark(at(you), heading) : ""}${furniture(map)}
    ${names([...(goal && you ? along(at(you), at(goal)) : []), ...rigs.map((rig) => { const [x, y] = at(rig.at); return {at: [x, y], box: [x - rim, y - rim, x + rim, y + (dot > 16 ? 50 : rim)]}; }), spot?.at && rigs.length && !spot.here && !full ? {at: at(spot.at), text: "Room for a rig", kind: "spot"} : null,
      you ? {at: at(you), round: 20, text: "You"} : null, d.target ? (([x, y]) => x < 0 || y < 0 || x > w || y > h ? null : {at: [x, y], round: 10, text: d.target.label, kind: "spot"})(at(d.target.at)) : null, shipNear ? {at: at(d.home.at), round: 11, text: d.home_name, kind: "ship"} : null], map)}`);
}

// ---- The asteroids ---------------------------------------------------------------------------------------------------
// The Nomad's tank holds half a tonne, so hers goes by how full it is.
const fuelOf = (s) => !known(s.fuel) ? null : s.craft === "nomad" && s.tank ? [num(s.fuel / s.tank * 100), "%"] : [num(s.fuel, 1), known(s.tank) ? `of ${num(s.tank)} t` : "t"];
export function leftShip(word = true) {
  const s = ship(), craft = s.craft, name = craft === "nomad" ? "Nomad" : craft === "fighter" ? "Your fighter" : craft === "taxi" ? s.ride === "vulture" ? "Frontline dropship" : "Apex taxi" : s.name || s.type || "Your ship";
  text("left-name", name); put("left-under", esc(craft === "nomad" || craft === "fighter" ? `From the ${s.name || s.type || "ship"}` : s.name && s.type ? s.type : "")); calls(false);
  lamp(s.shields, s.shields ? "Shields up" : "Shields down"); armed();
  const state = flightState();
  put("left-below", `${word ? `<div class="doing" data-danger="${Boolean(s.danger)}"><strong>${esc(state[0])}</strong><span>${esc(state[1])}</span></div>` : bars([["Hull", s.hull, known(s.hull) ? `${num(s.hull)}%` : "—", s.hull < 40], ["Fuel", s.tank ? s.fuel / s.tank * 100 : null, !known(s.fuel) ? "—" : craft === "nomad" && s.tank ? fuelOf(s).join("") : `${num(s.fuel, 1)} t`, s.low_fuel]])}${craft === "taxi" ? "" : pipset(s.pips, buttonsOn())}`);
}
// Her guns, named at their mounts while they're out: the heaviest first, alike ones together.
const HEAVY = {huge: 4, large: 3, medium: 2, small: 1}, weight = (slot) => HEAVY[/^(huge|large|medium|small)/i.exec(slot)?.[1].toLowerCase()] || 0;
let batteries = [];
function armed() {
  const s = ship(), out = s.craft === "ship" && s.lit?.hardpoints && (s.weapons || []).length, sets = new Map(); batteries = [];
  if (out) { for (const gun of s.weapons) { const key = `${gun.name} ${weight(gun.slot)}`; if (!sets.has(key)) sets.set(key, {name: gun.name, weight: weight(gun.slot), slots: []}); sets.get(key).slots.push(gun.slot); } batteries = [...sets.values()].sort((a, b) => b.weight - a.weight || b.slots.length - a.slots.length).slice(0, 4); }
  mark(byId("left"), "armed", Boolean(batteries.length));
  document.querySelectorAll("#bay .call").forEach((call, i) => { const set = batteries[[0, 2, 1, 3][i]], words = set ? `${set.slots.length > 1 ? `${set.slots.length} × ` : ""}${set.name}`.replace("-", "-\u2060") : ""; call.hidden = !words; if (call.textContent !== words) call.textContent = words; });
  if (!batteries.length) put("calls", "");
}
function showRock(d) {
  const s = ship(), want = d.wanted || "", rock = d.rock, worth = W.rockShare(d), {share, least, good, lead, leadShare, missing} = worth, low = known(d.limpets) && d.limpets > 0 && d.limpets <= 5, none = d.limpets === 0;
  const judged = known(least) && !missing;     // the figure's what you're after, so your least goes with it
  leftShip(false);
  put("vitals", tile({name: "Hold", value: known(s.hold) ? num(s.hold) : null, unit: `of ${num(s.hold_size)} t`, bar: s.hold_size ? s.hold / s.hold_size * 100 : null, bad: s.hold_size && s.hold >= s.hold_size})
    + tile({name: "Limpets", value: known(d.limpets) ? num(d.limpets) : null, unit: "left", bad: low || none, note: "In the hold"})
    + tile({name: "This run", value: d.active ? num(d.refined) : null, unit: "t", note: d.active ? `Refined in ${num(d.minutes)} min` : "From your first rock"})
    + tile({name: "Rate", value: known(d.rate) ? num(d.rate) : null, unit: "t an hour", note: "Over this run"})
    + tile({name: "Worth", value: d.worth ? credits(d.worth) : null, unit: "cr", note: d.worth ? d.worth_from === "yours" ? "At your own prices" : "At a typical price" : "Nothing mined aboard"}));
  alarm(none ? "No limpets left" : low ? `${plural(d.limpets, "limpet")} left` : "", none ? "Nothing more can be prospected or collected." : "Make this rock the last one, or buy more.", "note");
  title(want || "Asteroids", d.target ? "What you're after in this ring" : want ? "The best seller in this rock" : "Prospect a rock and it shows here", rock ? chip("Material content", sentence(rock.content.toLowerCase().replace("med", "medium"))) : "", false);
  view("rock", lead && rock ? `<i></i>${esc(lead)}. The rock's shape is made up` : "The rock's shape is made up");
  const top = Math.max(50, ...(rock?.ores || []).map(([, part]) => part)) * 1.15;
  if (!rock) put("read", '<p class="none">Nothing prospected yet. Send a prospector limpet at a rock.</p>');
  else put("read", (rock.core ? named("A core of", rock.core) : big(`${lead || "Nothing"} in this rock`, num(leadShare, 1), "%", leadShare / top * 100, judged ? "Worth mining from" : "Best of what's in it", judged ? `${num(least)}%` : "", judged ? least / top * 100 : null))
      + `<ul class="ores">${(rock.ores || []).slice(0, 5).map(([name, part]) => `<li class="${name === want ? "want" : ""}"><span>${esc(name)}</span><span class="bar"><i data-w="${(part / top * 100).toFixed(1)}"></i></span><b>${num(part, 1)}%</b></li>`).join("")}</ul>`);
  verdict(W.rockSays(d, worth));
  const rocks = d.rocks || [], hits = known(least) ? rocks.filter((p) => p >= least).length : null;
  if (rocks.length > 1) {
    const wide = 366, high = 118, gap = 5, w = (wide - gap * (rocks.length - 1)) / Math.max(rocks.length, 8), head = 24, floor = 96, most = Math.max(30, least || 0, ...rocks), y = (p) => floor - p / most * (floor - head), lastX = (rocks.length - 1) * (w + gap), mood = good === false ? "stop" : "go";
    card("side-a", "Your last rocks", hits === null ? "" : `${num(hits)} of ${num(rocks.length)} good`, `<div class="bars"><svg viewBox="0 0 ${wide} ${high}" role="img" aria-label="${esc(want)} in each of the last ${rocks.length} rocks">${rocks.map((p, i) => `<rect class="${i === rocks.length - 1 ? `now ${mood}` : known(least) && p >= least ? "hit" : ""}" x="${(i * (w + gap)).toFixed(1)}" y="${Math.min(y(p), floor - 2).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(2, floor - y(p)).toFixed(1)}"/>`).join("")}${known(least) ? `<line x1="0" x2="${wide}" y1="${y(least)}" y2="${y(least)}"/>` : ""}<text class="now ${mood}" x="${(lastX + w).toFixed(1)}" y="${(y(share || 0) - 7).toFixed(1)}" text-anchor="${lastX < 40 ? "start" : "end"}">${num(share, 1)}%</text><text x="0" y="${high - 5}">Oldest</text>${known(least) ? `<text x="${wide / 2}" y="${high - 5}" text-anchor="middle">Dashed: your ${num(least)}%</text>` : ""}<text x="${wide}" y="${high - 5}" text-anchor="end">Newest</text></svg></div>`);
  } else card("side-a", "Your last rocks", "", '<p class="none">They line up here as you prospect them.</p>');
  card("side-b", "In the hold", "", (d.haul || []).length ? total(num(d.haul.reduce((sum, row) => sum + row.t, 0)), "t", known(d.limpets) ? `and ${plural(d.limpets, "limpet")}` : "") + list(d.haul.map((row) => [row.name, `${num(row.t)} t`])) + (d.hotspots?.length ? `<p class="spots">Hotspots in this ring: ${d.hotspots.map((row) => `<span><b>${num(row.count)}</b> ${esc(row.name)}</span>`).join("")}</p>` : "")
    : `<p class="none">Nothing mined aboard yet.</p>${d.hotspots?.length ? `<p class="spots">Hotspots in this ring: ${d.hotspots.map((row) => `<span><b>${num(row.count)}</b> ${esc(row.name)}</span>`).join("")}</p>` : ""}`);
}

// ---- Flight ------------------------------------------------------------------------------------------------------------
const STATE = {foot: "On foot", taxi: "In a taxi", srv: "Out in the SRV", fighter: "In the fighter", docked: "Docked", landed: "Landed", jump: "Witch space", danger: "In danger", charging: "FSD charging",
  scooping: "Scooping fuel", glide: "Glide", cruise: "Supercruise", surface: "Planetary flight", flight: "Normal space"};
// The jump as the game counts it (words.js), on the PC's time.
export const jumpReading = (now = Date.now() + offset) => W.jumpReading(live.jump_clock, now);
const hyperjump = () => { const j = jumpReading(); return j && j.kind !== "supercruise" ? j : null; };
const cooling = () => ship().cooling ? {left: coolLeft(live.jump_cool, Date.now() + offset)} : null;
function flightState() {
  const s = ship(), j = jumpReading(), route = deck.fly?.route, next = route?.stops?.[route.at + 1], going = live.jump_to || next?.name;
  if (j) return [j.words, j.phase === "witch" && j.left ? `Out in about ${j.left} s` : j.kind === "supercruise" ? "" : going ? `For ${going}` : ""];
  const word = STATE[s.state] || sentence(String(s.state_label || "").toLowerCase()) || "—", cool = cooling(), place = deck.place || {};
  const more = s.interdicted ? "Being interdicted" : s.hot ? "Overheating" : s.locked && !place.docked ? "Mass locked" : cool ? cool.left ? `Drive ready in ${cool.left}` : "Drive cooling" : place.docked ? place.station : place.on_planet ? `Over ${place.body}` : "";
  return [word, more];
}
function showFly(d) {
  const s = ship(), j = hyperjump(), any = jumpReading(), cool = cooling(), docked = deck.place?.docked;
  leftShip();
  put("vitals", tile({name: "Shields", value: !known(s.shields) ? null : s.shields ? "Up" : "Down", word: true, bad: s.shields === false && !docked, note: known(s.shields) ? "" : "Not read yet"})
    + tile({name: "Hull", value: known(s.hull) ? num(s.hull) : null, unit: "%", bar: s.hull, bad: known(s.hull) && s.hull < 50})
    + tile({name: "Fuel", value: fuelOf(s)?.[0] ?? null, unit: fuelOf(s)?.[1] || "t", bar: s.tank ? s.fuel / s.tank * 100 : null, bad: s.low_fuel})
    + tile({name: "Cargo", value: known(s.hold) ? num(s.hold) : null, unit: `of ${num(s.hold_size)} t`, bar: s.hold_size ? s.hold / s.hold_size * 100 : null, note: s.hold_size ? "" : s.hold_size === 0 ? "No cargo racks" : "Not read yet"})
    + tile({name: "Drive", value: any ? any.drive : docked ? "Docked" : s.locked ? "Mass locked" : cool ? cool.left ? `Ready in ${cool.left}` : "Cooling" : "Ready", word: true}));
  mark(byId("stage"), "danger", Boolean(s.danger));
  if (!docked && (s.danger || s.hot || s.low_fuel)) alarm(s.interdicted ? "Interdiction" : s.danger ? sentence([s.shields === false && "shields down", known(s.hull) && s.hull < 100 && `hull ${num(s.hull)}%`].filter(Boolean).join(", ")) || "In danger" : s.hot ? "Overheating" : "Low on fuel",
    s.interdicted ? "Submit and run, or fight the tether." : s.danger ? s.locked ? "You're mass locked: get clear before you charge the drive." : "Nothing is mass locking you. Supercruise gets you out." : s.hot ? "Modules are taking damage. Cut the heat." : fuelWords(d.route)); else alarm("");
  if (j) showJump(d, j); else if (d.mode === "port" && d.port) showPort(d.port, s); else if (d.mode === "fight") showFight(d.fight || {}, s); else if (d.mode === "world") showWorld(d.world || {}); else if (d.mode === "route" && d.route) showRoute(d, cool); else showSpace(d);
}
const fuelWords = (route) => !route ? "Find a star you can scoop." : route.to_scoop ? `The next star you can scoop is ${plural(route.to_scoop, "jump")} away.` : "No star to scoop on the rest of your route.";
function strip(route) {
  const stops = route.stops || [];
  return `<ul class="stars">${stops.slice(0, 7).map((stop, i) => `<li class="${i < route.at ? "past" : i === route.at ? "here" : i === route.at + 1 ? "next" : ""}" data-star="${starTint(stop.star)}">${esc(STAR_CHIP(stop.star))}</li>`).join("")}${route.jumps > stops.length - 1 - route.at ? '<li class="more" data-star="#8fa3b8">+</li>' : ""}</ul>`;
}
function hereCard(d, more = false) {
  const h = d.here || {}, star = h.star;
  card("side-b", "Where you are", h.system || "", list([["Star", star ? `${star.class}, ${star.scoopable ? "you can scoop" : "no scoop"}` : "Not known yet"], ["Security", h.security], ["Run by", h.faction], ["Allegiance", more ? h.allegiance : null], ["Economy", h.economy === "None" ? null : h.economy], ["Population", h.population ? credits(h.population) : h.security ? "None" : null]]) || "");
}
function showRoute(d, cool) {
  const r = d.route, ahead = r.stops.slice(r.at + 1), next = ahead[0], s = ship();
  title(r.final, `${plural(r.jumps, "jump")}, ${num(r.ly)} ly to go`, strip(r));
  put("read", big(`Next: ${next.name}`, num(next.ly, 1), "ly", s.tank ? s.fuel / s.tank * 100 : null, known(next.uses) ? `Uses about ${num(next.uses, 1)} t` : "Fuel", `You have ${num(s.fuel, 1)} t`, known(next.uses) && s.tank ? next.uses / s.tank * 100 : null)
    + `<ul class="rows stops">${ahead.slice(0, 5).map((stop) => `<li data-ok="${stop.scoop === true || stop.star === "N"}"><span>${esc(stop.name)}</span><b>${esc(STAR_CHIP(stop.star))}</b><em>${stop.star === "N" ? "Boost" : stop.scoop ? "Scoop" : stop.scoop === false ? "No scoop" : "?"}</em></li>`).join("")}</ul>`);
  verdict(W.routeSays(r, s, cool));
  card("side-a", "Route", `${num(r.done)} of ${num(r.all)} done`, total(num(r.ly), "ly", "still to go") + list([["Fuel at the end", known(r.fuel_left) ? r.fuel_left > 0 ? `about ${num(r.fuel_left, 1)} t` : "scoop on the way" : null], ["Tank good for", known(r.tank_jumps) ? `about ${plural(Math.floor(r.tank_jumps), "jump")}` : null], ["Stars you can scoop", `${num(r.scoops)} of ${num(r.jumps)}`], ["The next one", r.to_scoop ? r.to_scoop === 1 ? "the next jump" : `${num(r.to_scoop)} jumps on` : "none"]]));
  hereCard(d); view("route");
}
function showSpace(d) {
  const h = d.here || {}, sp = d.space || {}, star = h.star;
  title(h.system || deck.place?.system || "Open space", "No route plotted", star ? chip("Star", `${star.class}`) : "");
  put("read", big("Bodies scanned", num(sp.scanned), sp.total ? `of ${num(sp.total)}` : "", sp.total ? sp.scanned / sp.total * 100 : null, sp.total ? "This system" : "", sp.total ? `${num(Math.max(0, sp.total - sp.scanned))} left` : "") + twos([["Star", star ? star.label || star.class : null], ["Fuel there", star ? star.scoopable ? "You can scoop" : "None" : null]]));
  verdict(W.spaceSays(ship(), cooling()));
  card("side-a", ""); hereCard(d, true); view("star");
}
function showWorld(d) {
  const body = d.facts || {}, t = d.target, heading = deck.place?.heading, altitude = d.altitude_m, [high, unit] = known(altitude) ? metres(altitude) : ["—", ""];
  const down = steepness(d);
  title(t ? t.label : d.body, [t ? `On ${esc(d.body)}` : esc(body.class || ""), deck.place?.system ? `in ${esc(deck.place.system)}` : ""].filter(Boolean).join(", "), d.survey ? chip("Biology", `${num(d.survey.logged)} of ${num(d.survey.signals)}`) : "");
  put("read", (d.landed ? big("Landed on", d.body.replace(`${deck.place?.system || ""} `, ""), "") : big("Above the ground", high, unit)) + twos([["Angle down to it", known(down) ? `${down}°` : null], ["Gravity", known(body.gravity_g) ? `${num(body.gravity_g, 2)} g` : "Not scanned yet", known(body.gravity_g) ? body.gravity_g >= 2 ? "warm" : "" : "dim"], ["Air", airWords({body}) || "Not scanned yet", body.class ? "" : "dim"], ["Outside", known(body.temperature_k) ? `${warmth(body.temperature_k)}°C` : null]]));
  verdict(W.worldSays(d, down));
  if (t) { const [m, u] = metres(t.distance_m); card("side-a", t.label, "Your target", `<div class="back-body">${dial(heading ?? 0, t.turn ?? 0)}<div><strong>${m}<u>${u}</u></strong><b>${known(t.turn) ? turnWords(t.turn) : ""}</b><p>Bearing ${three(t.bearing)}</p></div></div>`); } else card("side-a", "The world", "", list([["Class", body.class || "Not scanned yet"], ["Gravity", known(body.gravity_g) ? `${num(body.gravity_g, 2)} g` : null], ["Pressure", known(body.pressure_atm) && body.atmosphere ? `${num(body.pressure_atm, 3)} atm` : null]]));
  card("side-b", d.survey ? "Biology here" : "Where you are", d.survey ? `${num(d.survey.logged)} of ${num(d.survey.signals)} logged` : "", d.survey ? (d.survey.best ? total(credits(d.survey.best), "cr", "All of it, at best") : "") + list([["Signals", num(d.survey.signals)], ["Logged", num(d.survey.logged)]]) : list([["System", deck.place?.system], ["Region", deck.place?.region], ["Heading for", d.destination || null]]));
  view("world", "The planet's surface is made up");
}
function showFight(d, s) {
  const t = d.target, name = t?.pilot || t?.ship || "", locked = s.locked;
  title(name || "In danger", t ? esc([t.pilot ? t.ship : "", t.faction].filter(Boolean).join(", ")) : "Nothing targeted", t?.rank ? chip("Rank", t.rank) : "");
  if (t) {
    const arc = (r, share, tone) => { const round = 2 * Math.PI * r; return `<circle class="track" cx="200" cy="200" r="${r}"/><circle class="${tone}" cx="200" cy="200" r="${r}" stroke-dasharray="${(round * share).toFixed(1)} ${round.toFixed(1)}" transform="rotate(-90 200 200)"/>`; };
    put("view-arcs", (known(t.shields) ? arc(190, t.shields / 100, "shield") : "") + (known(t.hull) ? arc(176, t.hull / 100, "hull") : ""));
    view("foe", known(t.shields) ? '<i class="shield"></i>Shields <i class="hull"></i>Hull, at the last scan' : "Scanning: hold it in your sights");
    put("read", (known(t.shields) ? big(t.shields > 0 ? "Their shields" : "Their hull", num(t.shields > 0 ? t.shields : t.hull), "%", t.shields > 0 ? t.shields : t.hull, t.shields > 0 ? "Their hull" : "Their shields", t.shields > 0 ? `${num(t.hull)}%` : "Down") : big("Their shields", "—", "")) + twos([["Bounty on them", t.bounty ? `${num(t.bounty)} cr` : t.unconfirmed ? `${num(t.unconfirmed)} cr, unconfirmed` : t.stage >= 3 ? "None" : null, t.bounty ? "warm" : ""], ["Scan", t.stage >= 3 ? "Complete" : `${num(t.stage)} of 3`, t.stage >= 3 ? "" : "dim"], [t.subsystem || "Subsystem", t.subsystem ? `${num(t.subsystem_health)}%` : "None picked", t.subsystem ? "" : "dim"]]));
  } else { view("star"); put("read", big("Your hull", known(s.hull) ? num(s.hull) : "—", "%", s.hull, "Your shields", s.shields ? "Up" : "Down")); }
  verdict(W.fightSays(d, s));
  const marks = d.marks || [];
  card("side-a", "Your hull this fight", known(s.hull) ? `${num(s.hull)}%` : "", marks.length ? `<div class="hits">${marks.slice(-4).map(([at, h], i, all) => `<div><b>${num(h)}%</b><i data-h="${Math.max(2, h * .62).toFixed(0)}" class="${i === all.length - 1 ? "now" : ""}"></i><small>${esc(at)}</small></div>`).join("")}</div>` : '<p class="none">Not hit yet.</p>');
  const won = d.session; card("side-b", "Getting away", "", list([["Mass locked", locked ? "Yes" : "No", locked ? "bad" : ""], ["Drive", s.cooling ? "Cooling" : "Ready"], ["Kills", won ? num(won.kills) : null], ["Bounties earned", won?.bounty_cr ? `${num(won.bounty_cr)} cr` : null], ["Bonds earned", won?.bond_cr ? `${num(won.bond_cr)} cr` : null]]));
}
function showPort(p, s) {
  title(p.name || "Docked", esc(sentence([p.type && `${p.type} in ${p.system}`, p.state, p.faction && `run by ${p.faction}`].filter(Boolean).join(", "))), p.pads ? chip("Pads", p.pads) : "");
  const wear = known(s.hull) && s.hull < 100, fuel = known(s.fuel) && s.tank ? s.tank - s.fuel : null;
  put("read", big("Your hull", known(s.hull) ? num(s.hull) : "—", "%", known(s.hull) ? s.hull : null, p.services?.Repair ? "They repair here" : "No repairs here", wear ? `${num(100 - s.hull)}% to fix` : "Nothing to fix") + twos([...(p.to_sell || []).map((row) => [row.label, `${row.value}${row.here ? "" : ", not here"}`, row.here ? "warm" : "dim"]), ["Fuel to take on", known(fuel) ? `${num(fuel, 1)} t` : null], ["Missions that end here", p.missions ? num(p.missions) : "None", p.missions ? "warm" : "dim"]]));
  verdict(W.portSays(p, s));
  const rows = Object.entries(p.services || {}), there = rows.filter(([, on]) => on).length;
  card("side-a", "Services", `${num(there)} of ${num(rows.length)}`, `<ul class="services">${rows.sort((a, b) => b[1] - a[1]).map(([name, on]) => `<li class="${on ? "" : "not"}">${esc(sentence(name.toLowerCase()).replace("Universal cartographics", "Cartographics").replace("Vista genomics", "Vista Genomics").replace("And rescue", "and rescue"))}</li>`).join("")}</ul>`);
  card("side-b", "The station", p.own ? "Yours" : "", list([["Economy", p.economy || null], ["Government", p.government || null], ["From the star", p.distance ? p.distance.toLowerCase() : null]]));
  view("port", W.dockModel(p.type) ? "" : "Drawn as a Coriolis");
}
// The jump, on the clock the Nav HUD and the Dashboard count by.
function showJump(d, j) {
  const r = d.route, next = r?.stops?.[r.at + 1], here = r?.stops?.[r.at], to = next && (!live.jump_to || live.jump_to === next.name) ? next : {name: live.jump_to || "the next star"}, s = ship(), times = d.timing || {};
  title(to.name, r && to === next ? `Jump ${num(r.done + 1)} of ${num(r.all)}, ${num(next.ly, 1)} ly` : "", r ? strip(r) : "");
  const count = byId("count"), says = j.count ? String(j.count) : j.phase === "engage" ? "Engage" : ""; if (count.textContent !== says) { count.textContent = says; count.className = `count ${j.phase}`; if (!still && says) { void count.offsetWidth; count.classList.add("pop"); } }
  const facing = twos([["Star", to.star ? `${starName(to.star)}, ${to.scoop ? "you can scoop" : "no scoop"}` : null, to.scoop ? "warm" : ""], ["Uses", known(to.uses) ? `about ${num(to.uses, 1)} t` : null], ["Fuel left after", known(to.uses) && known(s.fuel) && j.phase !== "witch" ? `about ${num(s.fuel - to.uses, 1)} t` : null]]);
  put("read", (j.phase === "charge" ? known(j.left) ? big("The countdown starts in about", j.left, "s", j.fill, "Drive charge", "From your own jumps") : big("Drive", "Charging", "") : j.phase === "witch" ? known(j.left) ? big("Out in about", j.left, "s", j.fill, "Witch space", "From your own jumps") : big("Witch space", clock(j.age), "") : big("Jump in", j.count || "Now", "", j.fill, "In time with the game", "")) + facing);
  verdict(W.jumpSays(j, to));
  const steps = [["Drive charges", known(times.charge_s) ? `about ${num(times.charge_s, 0)} s` : ""], ["The game counts down", "5 s"], ["Witch space", known(times.tunnel_s) ? `about ${num(times.tunnel_s)} s` : ""], ["Arrive, drive cools", ""]], at = {charge: 0, count: 1, engage: 1, witch: 2}[j.phase];
  card("side-a", "The jump", here?.name ? `From ${here.name}` : "", `<ul class="timeline">${steps.map(([name, long], i) => `<li class="${i < at ? "done" : i === at ? "now" : ""}"><span>${name}</span><b>${long}</b></li>`).join("")}</ul>`);
  const after = r?.stops?.[r.at + 2]; card("side-b", "Then", after ? after.name : "", after ? list([["Distance", known(after.ly) ? `${num(after.ly, 1)} ly` : null], ["Star", after.star ? `${starName(after.star)}, ${after.scoop ? "you can scoop" : "no scoop"}` : null], ["Jumps left", num(Math.max(0, r.jumps - 1))]]) : '<p class="none">That\'s the end of your route.</p>');
  view("jump");
}

// ---- Buttons ----------------------------------------------------------------------------------------------------------
const WORDS = {gear: ["Down", "Up"], hardpoints: ["Out", "In"], scoop: ["Open", "Closed"]};
function showKeys() {
  // What's here, its keys and who may press them: Settings › Helm › POCKET DECK on the PC. Locked: another device on the
  // network, which shows what's on but may not press. More than one row holds go in two.
  const groups = deck.buttons?.groups || [], host = byId("keys"), locked = Boolean(deck.buttons?.locked), many = groups.reduce((sum, group) => sum + group.keys.length, 0) > 20;
  const round = screen === "rhino" && deck.rhino?.vehicle === "rhino" && deck.rhino.on_surface ? W.rigRound(deck.rhino) : null, next = round?.full && !round.there && round.room !== 0 ? "recall_ship" : "";
  host.dataset.locked = String(locked); mark(host, "many", many);
  put(host, (locked && groups.length ? '<p class="look">These aren\'t set to work from here. To change that, on your PC: Settings › Helm › <b>POCKET DECK</b>.</p>' : "") + groups.map((group) => `<div class="group" data-count="${group.keys.length}"><small>${esc(group.name)}</small><div>${group.keys.map((key) => { const note = key.why || (key.lit === null || key.lit === undefined ? "" : (WORDS[key.id] || ["On", "Off"])[key.lit ? 0 : 1]); return `<button type="button" class="key" data-press="${esc(key.id)}" data-lit="${Boolean(key.lit)}" data-hold="${Boolean(key.hold)}" data-next="${key.id === next}" aria-disabled="${Boolean(key.why)}" title="${esc([key.key && `Your key: ${key.key}`, key.hold && "Hold it to fire", key.why].filter(Boolean).join(". ") || key.label)}"><b>${esc(key.label)}</b>${note ? `<small>${esc(note)}</small>` : ""}</button>`; }).join("")}</div></div>`).join("") + (deck.buttons?.power && ship().pips ? `<div class="group power" data-count="3"><small>Power</small>${pipset(ship().pips, !locked)}</div>` : "") || '<p class="none">No buttons on this screen.</p>');
  for (const group of host.querySelectorAll(".group")) group.style.setProperty("--n", many ? Math.ceil(group.dataset.count / 2) : group.dataset.count);
}

// ---- The page asks for -----------------------------------------------------------------------------------------------------
const SHOW = {foot: showFoot, rhino: showRhino, rock: showRock, fly: showFly, survey: showSurvey};
function calls(on) { for (const call of document.querySelectorAll("#bay .call")) call.hidden = !on; if (!on) put("calls", ""); }
export function show(answer, {name, now = live, offset: clockOffset = offset} = {}) {
  deck = answer || {}; live = now || {}; offset = clockOffset; screen = name || deck.screen; jumpKey = "";
  const stage = byId("stage"); mark(stage, "screen", screen); if (screen !== "fly") mark(stage, "danger", false);
  hide("keys", !deck.buttons); mark(stage, "buttons", Boolean(deck.buttons)); if (deck.buttons) showKeys();
  if (screen !== "survey") restSurvey();
  if (deck[screen] && SHOW[screen]) SHOW[screen](deck[screen]);
  log(deck.log);
}
// What the survey's hologram is drawn with, and the screen again once what it needs has loaded.
export const look = () => ({holograms, still, zoom, colour: (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()});
export const again = () => { if (deck.screen) show(deck, {name: screen}); };
// Between answers: the jump counts down on the PC's clock, and the cooldown after it.
export function tick(now, clockOffset) {
  live = now || {}; offset = clockOffset; if (screen !== "fly" || !deck.fly) return;
  const j = jumpReading(), cool = cooling(), key = j ? `${j.phase} ${j.count || ""} ${j.left || ""} ${j.kind}` : cool ? `cool ${cool.left}` : "";
  if (key !== jumpKey) {
    jumpKey = key; const phase = j ? j.phase : "";
    if (phase !== jumpPhase) { if (!still && j?.kind !== "supercruise" && (phase === "witch" || (jumpPhase === "witch" && !phase))) { const flash = byId("flash"); flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go"); } jumpPhase = phase; }
    showFly(deck.fly);
  }
  const bar = kind === "jump" && known(j?.fill) && byId("read").querySelector(".need-bar i"); if (bar) bar.style.width = `${j.fill}%`;
}
export function refit() { if (deck.screen) { const maps = byId("view-map"); if (maps) maps._put = null; show(deck, {name: screen}); trim(); } }
export function setHolograms(on) { holograms = on; document.documentElement.dataset.holograms = String(on); drawnOnce = ""; }

// ---- The holograms. Drag one to turn it. ----------------------------------------------------------------------------------
const hex = (value) => { const v = /^#[0-9a-f]{6}$/i.test(value) ? value : "#8fa3b8"; return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255); };
const tone = (name) => hex(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
let paint = null;
export function repaint() { const bg = tone("--bg"), ink = tone("--text"), set = (tint) => ({tint, deep: V.mix(bg, tint, .1), pale: V.mix(ink, [1, 1, 1], .5), warm: tone("--orange")}); paint = {calm: set(tone("--accent")), alarm: set(tone("--red"))}; drawnOnce = ""; }
const stages = {}, held = {};
function stage(id) {
  if (stages[id]) return stages[id];
  const canvas = byId(id); stages[id] = new Stage(canvas);
  if (!held[id]) {
    held[id] = {turn: 0, tilt: 0, drag: null};
    canvas.addEventListener("pointerdown", (event) => { held[id].drag = event.clientX; held[id].from = event.clientY; canvas.setPointerCapture(event.pointerId); });
    canvas.addEventListener("pointermove", (event) => { const h = held[id]; if (h.drag === null) return; h.turn += (event.clientX - h.drag) * .011; h.tilt = Math.max(-1.5, Math.min(.9, h.tilt + (event.clientY - h.from) * .008)); h.drag = event.clientX; h.from = event.clientY; });
    for (const name of ["pointerup", "pointercancel"]) canvas.addEventListener(name, () => { held[id].drag = null; });
    // A phone takes the 3D away when the page has been behind another app: started again when it's given back.
    canvas.addEventListener("webglcontextlost", (event) => { event.preventDefault(); delete stages[id]; });
  }
  return stages[id];
}
let zoom = 1;
export function setZoom(next) { zoom = next; }
const ratio = () => Math.min(2.5, zoom * devicePixelRatio);
const placed = (bones, place) => bones.map((bone) => M.mul(place, bone));
const FOV = .42, SPAN = 2 * Math.tan(FOV / 2);
// Far enough back for a thing this tall and wide, clear of the name above it; its foot sits `low` from the bottom.
const back = (w, h, tall, wide, low, head) => { const far = Math.max(tall * h / Math.max(1, h - head) / SPAN, wide / (SPAN * w / h)); return {far, at: [0, low + far * SPAN / 2, 0]}; };
const size = (canvas) => [canvas.clientWidth, canvas.clientHeight];
const sway = (speed, span, t) => Math.sin(t * speed) * span;
// What you drive, and what flies besides a ship: its model, how its wheels go round, its reach against the Rhino's (k),
// how far its middle is from the model's own (mid), and how high it hangs (up).
const CRAFT = {rhino: {build: MiningModels.rhino, pose: MiningModels.rhinoPose, k: 1, mid: 0}, scarab: {build: CraftModels.scarab, pose: CraftModels.scarabPose, k: .83, mid: .35}, scorpion: {build: CraftModels.scorpion, pose: CraftModels.scorpionPose, k: .84, mid: .63},
  nomad: {build: CraftModels.nomad, k: .98, mid: .63, up: .7}, fighter: {build: CraftModels.fighter, k: .72, mid: .63, up: 1.4}};
function drawCraft(s, w, h, t, name, turn, moving) {
  const {build, pose, k, mid, up} = CRAFT[name], {far} = back(w, h, 5.4 * k, 7.9 * k, 0, 70), y = 1.15 * k;
  s.begin({width: w, height: h, ratio: ratio(), eye: [0, y + 3.6 * k, far], at: [0, y, 0], fov: FOV, depth: 7 * k, colours: paint.calm, time: t, sweep: still ? -99 : (((t * .22) % 1.6) * 4 - .4) * k});
  s.draw(s.model("pad", MiningModels.pad), [M.size(3.1 * k), M.chain(M.size(3.1 * k), M.ry(t * .3))], {only: "lines", wide: 1.4});
  s.draw(s.model(name, build), placed(pose ? pose(moving ? t : 0, still) : [M.id()], M.chain(M.move(0, up ? up + sway(.8, .05, t) : 0, 0), M.ry(.72 + sway(.3, .3, t) + turn), up ? M.rz(sway(.5, .04, t)) : M.id(), M.move(0, 0, mid))), {outline: .02 * k});
}
// Where you're docked, as its own model (words.drawnAs): its size here and how it sits. A starport rolls about its slot.
const DOCKS = {
  coriolis: {build: FlightModels.coriolis, size: 1, tip: .1, roll: .12}, orbis: {build: StationModels.orbis, size: .84, tip: .12, roll: .12}, ocellus: {build: StationModels.ocellus, size: .95, tip: .12, roll: .12}, dodec: {build: StationModels.dodec, size: 1.1, tip: .1, roll: .12},
  asteroid: {build: StationModels.asteroid, size: .98, tip: .1, roll: .06}, carrier: {build: BuiltModels.carrier, size: .22, low: -.3, tip: .2, yaw: -.9, wide: .9}, megaship: {build: StationModels.megaship, size: .95, tip: .24, yaw: -.8}, site: {build: StationModels.site, size: .86, low: -.1, tip: .18},
  outpost: {build: CraftModels.outpost, size: .6, low: -.1, tip: .16}, port: {build: CraftModels.port, size: .58, low: -.62, tip: .3}, settlement: {build: StationModels.settlement, size: .78, low: -.4, tip: .34},
};
function plate(s, w, h, t, wide = .6, eye = [0, 1.25, 4.4], at = [0, .28, 0]) { s.begin({width: w, height: h, ratio: ratio(), eye, at, fov: .56, colours: paint.calm, time: t}); s.draw(s.model("pad", MiningModels.pad), [M.size(wide), M.chain(M.size(wide), M.ry(t * .35))], {only: "lines", wide: 1.4}); }
function picture(id, symbol) {
  const node = byId(id), name = /^[a-z0-9_]{1,40}$/.test(symbol || "") ? symbol : ""; if (node.dataset.ship === name) return; node.dataset.ship = name;
  node.style.setProperty("--art", name ? `url("ship-art/${name}.webp")` : "none");
}
// One hull kept at a time on each canvas: built once, dropped when there's another to draw.
function hullModel(s, m) { const name = `hull ${m.symbol}`; if (s.hull && s.hull !== name) for (const part of [...s.models.keys()]) if (/^(hull|glow|gear|guns) /.test(part)) s.drop(part); s.hull = name; return s.model(name, (kit) => Ships.hull(kit, m)); }
const ease = {}, toward = (key, want, rate) => ease[key] = frozen || ease[key] === undefined ? want : ease[key] + (want - ease[key]) * rate;
// A ship, whole: her hull, her engines as bright as they're burning, her gear and her guns when they're out.
// `scan`: how far down her the light has got, nose to tail, none under nought.
function drawHull(s, m, place, {colours, scan = -1, burn = .5, hot = false, down = 0, fitted = null, outline = .0052, wide = 1}) {
  s.frame.along = M.dir(place, [0, 0, -1]); s.frame.sweep = scan < 0 ? -99 : V.dot(s.frame.along, M.point(place, [0, 0, 0])) - 1.2 + 2.6 * scan;
  s.frame.colours = colours; s.draw(hullModel(s, m), [place], {outline, wide});
  if (down > .02 && m.legs.length) s.draw(s.model(`gear ${m.symbol}`, (kit) => Ships.gear(kit, m)), [M.chain(place, M.move(0, (1 - down) * (-Ships.floor(m) - m.half[1]), 0))], {outline: outline * .7, wide});
  if (fitted?.length) s.draw(s.model(`guns ${m.symbol} ${fitted.map((g) => g.slot + g.kind).join()}`, (kit) => Ships.guns(kit, m, fitted)), [place], {outline: outline * .6, wide});
  if (m.glow.length) { const heat = hot ? colours.warm : colours.tint; s.frame.colours = {...colours, tint: V.mul(heat, .25 + burn), pale: V.mul(V.mix(heat, [1, 1, 1], .4 + .4 * Math.min(1, burn)), .3 + .8 * burn)}; s.draw(s.model(`glow ${m.symbol}`, (kit) => Ships.glow(kit, m)), [place], {outline: 0, wide: 1.2}); s.frame.colours = colours; }
}
// How she's moving, for her engines and the wind past her: nought to one.
const PACE = {docked: 0, landed: 0, flight: .34, surface: .4, danger: .5, scooping: .42, glide: .8, cruise: 1, charging: .6, jump: 1};
function drawShip(s, w, h, t, m, {turn, tilt}) {
  const c = ship(), state = c.state, parked = state === "docked" || state === "landed", pace = toward("pace", PACE[state] ?? .3, .05), down = toward("gear", parked || c.lit?.gear ? 1 : 0, .07), bad = c.danger || (known(c.hull) && c.hull < 40);
  const head = 62, far = Math.max(2.1 * m.round / (SPAN * w / h), 1.75 * m.round * h / Math.max(1, h - head) / SPAN), high = Math.max(-.75, Math.min(1.5, .7 + tilt)), ground = Ships.floor(m), lift = parked ? 0 : .05 + sway(.8, .012, t), eye = [0, Math.sin(high) * far, Math.cos(high) * far];
  s.begin({width: w, height: h, ratio: ratio(), eye, at: [0, 0, 0], fov: FOV, depth: 1.9, colours: bad ? paint.alarm : paint.calm, time: t, shift: [0, -(head * .75) / h]});
  const colours = s.frame.colours, place = M.chain(M.move(0, lift, 0), M.ry(-.7 + sway(.23, parked ? .12 : .3, t) + turn), M.rz(parked ? 0 : sway(.31, .035, t)), M.rx(parked ? 0 : sway(.27, .02, t)));
  s.draw(s.model("pad", MiningModels.pad), [M.chain(M.move(0, ground, 0), M.size(m.round * .85)), M.chain(M.move(0, ground, 0), M.size(m.round * .85), M.ry(t * .3))], {only: "lines", wide: 1.3});
  const charge = jumpReading()?.phase === "charge" ? .5 + .5 * Math.abs(Math.sin(t * 5)) : 0, burn = (parked ? .06 : .3 + pace * .8) + charge * .5 + (parked || still ? 0 : sway(11, .05, t));
  drawHull(s, m, place, {colours, scan: frozen || parked ? -1 : (t * .16) % 1.6, burn, hot: c.hot, down, fitted: c.lit?.hardpoints && !parked ? c.weapons : null});
  if (!frozen && pace > .02) { ease.run = (ease.run || 0) + .004 + pace * .022; s.draw(s.model("stroke", Ships.stroke), Ships.wind(m, place, ease.run, .1 + pace * .5), {only: "lines", wide: 1}); }
  const ink = [];
  if (batteries.length) [...document.querySelectorAll("#bay .call")].forEach((call, i) => {
    const set = batteries[[0, 2, 1, 3][i]]; if (!set || call.hidden) return; const right = call.classList.contains("right"), base = call.offsetTop + call.offsetHeight + 5, a = right ? call.offsetLeft + call.offsetWidth : call.offsetLeft, b = right ? call.offsetLeft : call.offsetLeft + call.offsetWidth; ink.push(`<path d="M${a} ${base}H${b}"/>`);
    for (const slot of set.slots) {
      const at = Ships.gunAt(m, slot); if (!at) continue; const [x, y] = s.spot(M.point(place, at)), long = Math.hypot(x - b, y - base) || 1, r = 6.5, k = Math.max(0, 1 - r / long);
      ink.push(`<g class="gun${m.mounts[slot].up < 0 ? " under" : ""}"><path d="M${b} ${base}L${(b + (x - b) * k).toFixed(1)} ${(base + (y - base) * k).toFixed(1)}"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/></g>`);
    }
  });
  const lines = byId("calls"); if (ink.length) { lines.setAttribute("viewBox", `0 0 ${w} ${h}`); lines.innerHTML = ink.join(""); lines._put = null; } else if (screen !== "foot") put("calls", ""); mark(lines, "alarm", Boolean(bad));
}
function drawLeft(t) {
  const foot = screen === "foot", rhino = screen === "rhino", craft = ship().craft, name = foot || rhino ? "" : flown(), solid = name && !noGl ? Ships.ship(name) : null, art = Boolean(name) && craft === "ship" && !solid && (noGl || !Ships.coming(name));
  hide("left-art", !art); if (art) picture("left-art", name); mark(byId("left"), "kind", foot ? "suit" : solid || art ? "ship" : "model");
  if (noGl) return; const canvas = byId("left-canvas"), [w, h] = size(canvas); if (!w || !h) return; const s = stage("left-canvas"), turn = held["left-canvas"].turn;
  if (foot) {
    const d = deck.foot || {}, suit = suitKind(d.suit), bad = d.low_oxygen || d.low_health || /^Very/.test(d.warning || ""), sampling = Boolean(d.sample) && byId("main").dataset.mood === "go", {far, at} = back(w, h, 2.1, 1.5, -.15, 58);
    s.begin({width: w, height: h, ratio: ratio(), eye: [0, at[1] + .34, far], at, fov: FOV, colours: bad ? paint.alarm : paint.calm, time: t, sweep: still ? -99 : ((t * .34) % 1.5) * 2.1 - .2});
    s.draw(s.model("pad", MiningModels.pad), [M.size(.46), M.chain(M.size(.46), M.ry(t * .35))], {only: "lines", wide: 1.4});
    const world = placed(Suits.pose(t, {walking: d.out && !sampling, hold: sampling ? 1 : 0, still, tool: suit !== "dominator"}), M.ry(-.42 + sway(.4, .3, t) + turn)); s.draw(s.model(suit, Suits.build[suit]), world);
    const ink = [];
    for (const call of document.querySelectorAll("#bay .call:not([hidden])")) { const [bone, point] = Suits.PARTS[call.dataset.part] || Suits.PARTS.chest, [x, y] = s.spot(M.point(world[bone], point)).map((n) => n.toFixed(1)), right = call.classList.contains("right"), base = call.offsetTop + call.offsetHeight + 7, a = right ? call.offsetLeft + call.offsetWidth : call.offsetLeft, b = right ? call.offsetLeft : call.offsetLeft + call.offsetWidth; ink.push(`<path d="M${a} ${base}H${b}L${x} ${y}"/><circle cx="${x}" cy="${y}" r="3.4"/>`); }
    const lines = byId("calls"); lines.setAttribute("viewBox", `0 0 ${w} ${h}`); lines.innerHTML = ink.join(""); lines._put = null; mark(lines, "alarm", Boolean(bad)); return;
  }
  const which = rhino ? (CRAFT[deck.rhino?.vehicle || "rhino"] ? deck.rhino?.vehicle || "rhino" : "scarab") : craft;
  if (rhino || CRAFT[craft]) { drawCraft(s, w, h, t, which, turn, rhino && deck.rhino?.inside); return; }
  if (solid) drawShip(s, w, h, t, solid, held["left-canvas"]); else plate(s, w, h, t);
}
let laid = null, laidKey = "";
function drawView(t) {
  if (noGl || !["rock", "route", "star", "world", "port", "jump", "foe"].includes(kind) || (kind === "foe" && !theirShip())) return;
  const canvas = byId("view-canvas"), [w, h] = size(canvas); if (!w || !h) return; const s = stage("view-canvas"), turn = held["view-canvas"].turn, r = ratio();
  if (kind === "jump") { drawJump(s, w, h, t); return; }
  if (kind === "foe") {   // the ship in your sights, inside the rings that say how she's holding up
    const m = theirs(), far = m.round / (SPAN * .365 * Math.min(1, w / h)) + m.half[1], high = Math.max(-.75, Math.min(1.5, .42 + held["view-canvas"].tilt));
    s.begin({width: w, height: h, ratio: r, eye: [0, Math.sin(high) * far, Math.cos(high) * far], at: [0, 0, 0], fov: FOV, depth: 1.9, colours: paint.alarm, time: t, shift: [0, .06]});
    drawHull(s, m, M.chain(M.ry(-.6 + t * .16 + turn), M.rz(sway(.4, .05, t))), {colours: paint.alarm, scan: frozen ? -1 : (t * .3) % 1.4, burn: .7}); return;
  }
  if (kind === "rock") {
    const d = deck.rock || {}, share = W.rockShare(d).leadShare || 0, far = Math.max(3.5 / (SPAN * w / h), 2.7 / SPAN) + .9, seed = (d.seed || 1) % 40 + 1;
    s.begin({width: w, height: h, ratio: r, eye: [0, .35, far], at: [0, 0, 0], fov: FOV, colours: paint.calm, time: t, sweep: still ? -99 : ((t * .2) % 1.7) * 2.4 - 1.4});
    // One rock kept at a time: a run prospects hundreds.
    const name = `rock ${seed} ${share}`; if (s.rock && s.rock !== name) s.drop(s.rock); s.rock = name;
    s.draw(s.model(name, (kit) => MiningModels.rock(kit, seed, share / 190)), placed(MiningModels.rockPose(t, still), M.ry(turn)), {outline: .008}); return;
  }
  if (kind === "star") {
    const star = (deck.fly?.here || {}).star, tint = hex(starTint(star?.class)), far = 3.4 / Math.min(SPAN, SPAN * w / h); s.begin({width: w, height: h, ratio: r, eye: [0, 0, far], at: [0, 0, 0], fov: FOV, colours: paint.calm, time: t});
    s.draw(s.model("dust", FlightModels.dust), [M.ry(t * .02 + turn)], {only: "lines", wide: 1}); s.frame.colours = {...paint.calm, tint, pale: V.mix(tint, [1, 1, 1], .6)};
    s.draw(s.model("ball", FlightModels.ball), [M.size(.46)], {outline: .03}); s.draw(s.model("halo", FlightModels.halo), [M.size(.46 * (1 + sway(1.1, .03, t)))], {only: "lines", wide: 1.5}); return;
  }
  if (kind === "route") {
    const route = deck.fly?.route; if (!route) return; const stops = route.stops.filter((stop) => stop.at), key = stops.map((stop) => stop.name).join("|"), here = stops.findIndex((stop) => stop.here);
    if (stops.length < 2 || here < 0) return; if (key !== laidKey) { laid = FlightModels.layRoute(stops); laidKey = key; for (const name of [...s.models.keys()]) if (name.startsWith("leg ")) s.drop(name); }
    const far = Math.max(2.9 / (SPAN * w / h), 2.5 / SPAN), place = M.chain(M.rx(sway(.23, .1, t)), M.ry(sway(.19, .32, t) + turn)), at = laid.map((p) => M.point(place, p));
    s.begin({width: w, height: h, ratio: r, eye: [0, 0, far], at: [.06, -.03, 0], fov: FOV, depth: 3, colours: paint.calm, time: t}); s.draw(s.model("dust", FlightModels.dust), [M.ry(t * .01)], {only: "lines", wide: 1});
    for (let i = 0; i < laid.length - 1; i++) { s.frame.colours = i === here ? {...paint.calm, tint: tone("--green"), pale: [1, 1, 1]} : paint.calm; s.draw(s.model(`leg ${i} ${here}`, FlightModels.leg(laid[i], laid[i + 1], i > here, i < here ? .4 : 1)), [place], {only: "lines", wide: i === here ? 2.6 : 1.8}); }
    stops.forEach((stop, i) => { const ball = i === here + 1 ? .05 : .034, tint = hex(starTint(stop.star)); s.frame.colours = {...paint.calm, tint, pale: V.mix(tint, [1, 1, 1], .6)}; s.draw(s.model("ball", FlightModels.ball), [M.mul(M.move(...at[i]), M.size(ball))], {outline: .006}); if (i === here || i === here + 1) s.draw(s.model("halo", FlightModels.halo), [M.mul(M.move(...at[i]), M.size(ball * (i === here ? 1 : 1.1 + sway(2.4, .12, t))))], {only: "lines", wide: 1.5}); });
    const names = byId("view-names"); names.setAttribute("viewBox", `0 0 ${w} ${h}`); 
    // Each name on its own line: those on the left are pushed up out of each other's way, those on the right down.
    const spots = stops.map((_stop, i) => { if (w < 420 && i !== here && i !== here + 1 && i !== stops.length - 1) return null; const [x, y] = s.spot(at[i]), left = x > w * .56; return {x: x + (left ? -20 : 20), y: y + (left ? -12 : 22), left}; });
    for (const [left, step] of [[true, -19], [false, 19]]) { let last = null; for (const spot of spots.filter((one) => one && one.left === left).sort((a, b) => (a.y - b.y) * step)) { if (last !== null && (spot.y - last) * Math.sign(step) < Math.abs(step)) spot.y = last + step; last = spot.y; } }
    names.innerHTML = stops.map((stop, i) => { if (!spots[i]) return ""; const {x, y, left} = spots[i]; return `<text class="${i < here ? "past" : i === here + 1 ? "next" : ""}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${left ? "end" : "start"}">${i === here ? "You, at " : ""}${esc(stop.name)}${stop.star && i !== here ? `<tspan> ${esc(STAR_CHIP(stop.star))}</tspan>` : ""}</text>`; }).join(""); names._put = null; return;
  }
  if (kind === "world") {
    const d = deck.fly?.world || {}, pin = d.target && known(d.target.lat) ? d.target : known(deck.place?.lat) ? deck.place : {}, seed = hashOf(d.body), key = `globe ${seed} ${d.target ? `${num(pin.lat, 2)} ${num(pin.lon, 2)}` : ""}`, far = Math.max(2.75 / (SPAN * w / h), 2.75 / SPAN) + 1;
    if (s.globe && s.globe !== key) s.drop(s.globe); s.globe = key;
    const place = M.chain(M.rx(.3), M.ry(-(Number(pin.lon) || 0) * Math.PI / 180 + sway(.2, .3, t) + turn)); s.begin({width: w, height: h, ratio: r, eye: [0, 0, far], at: [0, .02, 0], fov: FOV, colours: paint.calm, time: t, sweep: still ? -99 : ((t * .16) % 1.8) * 1.6 - 1.4});
    s.draw(s.model(key, (kit) => FlightModels.globe(kit, {lat: d.target ? pin.lat : null, lon: d.target ? pin.lon : null, seed})), [place], {outline: .008}); return;
  }
  const port = deck[screen]?.port || deck.fly?.port || {}, {build, size: big, low = 0, tip, roll = 0, yaw = -.5, wide} = DOCKS[W.drawnAs(port.type)], far = Math.max(3.2 / (SPAN * w / h), 3.1 / SPAN) + 1;
  s.begin({width: w, height: h, ratio: r, eye: [0, .5, far], at: [0, 0, 0], fov: FOV, colours: paint.calm, time: t, sweep: still ? -99 : ((t * .16) % 1.8) * 2 - 1.8});
  s.draw(s.model(`dock ${build.name}`, build), [M.chain(M.move(0, low, 0), M.rx(tip), M.ry(yaw + sway(.21, .22, t) + turn), M.rz(t * roll), M.size(big))], {outline: .01, wide: wide || 1.15});
}
// The way into witch space: an aperture that opens round the star you're going to as the drive charges, then the tunnel.
let run = 0, spun = 0, drawn = 0;
function drawJump(s, w, h, t) {
  const j = hyperjump(); if (!j) return; const F = FlightModels, inside = j.phase === "witch", real = performance.now() / 1000, step = still ? 0 : Math.min(.1, real - drawn); drawn = real;
  const route = deck.fly?.route, to = route?.stops?.[route.at + 1], charge = j.phase === "charge" ? (j.fill ?? 50) / 100 : 1, beat = j.count ? 1 - (j.beat || 0) : 0, warp = inside ? 1 + 5 * Math.exp(-(j.age || 0) / 1.5) : 0;
  spun += step * (.5 + 1.6 * charge + (j.phase === "engage" ? 4 : 0)); run += step * (inside ? .16 * warp : 0);
  s.begin({width: w, height: h, ratio: ratio(), eye: [0, 0, 0], at: [0, 0, -10], fov: .95, depth: 9.8, colours: paint.calm, time: t});
  const far = inside ? -17 : -12, grow = inside ? .5 + 2.1 * ((j.fill ?? 30) / 100) ** 3 : .3 + .34 * charge, tint = hex(starTint(to?.star)), part = (x) => x - Math.floor(x);
  if (inside) {
    s.draw(s.model("rings", F.rings), Array.from({length: 18}, (_, i) => { const z = -18 + part(i / 18 + run) * 18; return M.chain(M.move(0, 0, z), M.rz(t * .25 + i * .8), M.size(1.9 + (i % 3) * .22)); }), {only: "lines", wide: 1.5});
    for (let set = 0; set < 4; set++) s.draw(s.model("streaks", F.streaks), Array.from({length: 18}, (_, i) => { const k = set * 18 + i, z = -18 + part(F.hash(k, 1) + run * 1.7) * 18, a = F.hash(k, 2) * 6.283 + t * .06, r = .45 + F.hash(k, 3) * 1.35; return M.chain(M.move(Math.cos(a) * r, Math.sin(a) * r, z), M.size(1, 1, (.22 + F.hash(k, 4) * .5) * (1 + warp * .7))); }), {only: "lines", wide: 1.7});
  } else {
    const open = 1 + 1.5 * charge + beat * .18;
    for (let set = 0; set < 5; set++) s.draw(s.model("sparks", F.sparks), Array.from({length: 18}, (_, i) => { const k = set * 18 + i, u = (F.hash(k, 5) + spun * .12) % 1, a = (k % 3) * 2.094 + u * 6.5 - spun * .9, r = (.25 + u * 1.5) * open; return M.chain(M.move(Math.cos(a) * r, Math.sin(a) * r, -12), M.rz(a + 1.75), M.size(.5 + u * .9)); }), {only: "lines", wide: 1.4 + charge});
    s.draw(s.model("rings", F.rings), Array.from({length: 18}, (_, i) => i < 4 ? M.chain(M.move(0, 0, -12), M.rz(spun * (i % 2 ? -.5 : .4) + i), M.size(open * (1.5 + i * .16) * (1 + beat * .07 * i))) : M.size(0)), {only: "lines", wide: 1.6});
  }
  s.frame.colours = {...paint.calm, tint, pale: [1, 1, 1]}; s.draw(s.model("ball", F.ball), [M.mul(M.move(0, 0, far), M.size(grow))], {outline: .03}); s.draw(s.model("halo", F.halo), [M.mul(M.move(0, 0, far + .1), M.size(grow * (1 + beat * .25)))], {only: "lines", wide: 1.6});
  // Your ship from behind: steady through the count, away as the drive engages, then riding the tunnel.
  const mine = Ships.ship(flown()); if (!mine) return;
  const off = j.phase === "engage" ? Math.max(0, ((j.fill ?? 80) - 80) / 20) ** 2 : inside ? Math.exp(-(j.age || 0) * 1.6) : 0, shake = frozen ? 0 : inside ? .012 * warp : .004 * charge, wide = Math.min(1, w / h / 1.1);
  drawHull(s, mine, M.chain(M.move(sway(17, shake, t) + sway(.5, .05, t), -.66 + sway(.7, .02, t) + sway(23, shake, t), -3.3 - off * 5), M.rx(.2), M.rz(sway(.6, .06, t)), M.ry(Math.PI), M.size(.62 * wide)), {colours: paint.calm, burn: .55 + charge * .6 + off, outline: .004});
}
// Thirty frames a second while it's being looked at. With animations off in the system, or holograms off here, they
// stand still, drawn again only when what they show changes.
let last = -99, drawnOnce = "", frozen = false;
function loop(time) {
  requestAnimationFrame(loop);
  if (time - last < 30 || document.hidden || byId("app").hidden || byId("left").hidden || !paint || !deck.screen) return;
  const s = ship(); frozen = still || !holograms;
  last = time; const key = `${screen} ${kind} ${zoom} ${JSON.stringify(deck[screen] || {}).length} ${JSON.stringify([s.symbol, s.state, s.danger, s.hull, s.hot, s.lit, s.weapons])} ${Boolean(Ships.ship(flown()))} ${kind === "foe" && Boolean(theirs())} ${innerWidth}x${innerHeight} ${byId("main").dataset.mood}`;
  if (frozen && key === drawnOnce && kind !== "jump" && held["left-canvas"]?.drag == null && held["view-canvas"]?.drag == null) return;
  try { const t = frozen ? 0 : time / 1000; drawLeft(t); drawView(t); drawnOnce = key; }
  catch (error) { noGl = true; document.documentElement.dataset.gl = "off"; console.warn("Pocket Deck: no holograms here", error); drawnOnce = ""; }
}
export function begin() { requestAnimationFrame(loop); }
