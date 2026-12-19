// The Rhino page (redrawn 6.0.1): surface mining in one place. The ground round you is the Rhino Map's own hologram
// (/assets/rhino-map.js), wide, to drag, zoom and pick from, with the line that says what to do now over it and your six rigs
// beside it. SITES is every mining location you've saved, on one scale, and the one picked with its own ground; DEPOSITS every
// one you've marked, by world, the worked-out ones first when they're due a look; WHERE TO LAND this system's worlds by what's
// in their ground. The words and the clocks are the overlay's and the Navigation HUD's (ground-words.js, words.js).
import {HoloStage} from "./holo-stage.js";
import {groundOf, oreTint} from "/assets/holo/ground-words.js";
import {clock, credits, known, metres, num, plural, turnTo} from "/assets/holo/words.js";
import {LOOKS, lookOf} from "/assets/holo/world-looks.js";

const VIEWS = [["map", "MAP"], ["sites", "SITES"], ["deposits", "DEPOSITS"], ["land", "WHERE TO LAND"]];
const DOING = {rhino: "In the Rhino", srv: "In an SRV", foot: "On foot", docked: "Docked", field: "In a ring", planet: "In your ship", flight: "In flight"};
const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
// A worked-out deposit is due a look after two weeks, and its mark comes off a week after that (mining/regrowth.py).
const HOLD_DAYS = 14, OFF_DAYS = 21, STRIP_RUNS = 12, RETRY_MS = 15000;

let view = "map", last = null, lastUi = null, parts = {}, filter = "";
let selected = null, rigPicked = null;                 // the deposit picked here, on the map or in the list; or a rig
let chosenSite = null, askedSite = null, sitePicked = null, renaming = null, reportOpen = null;
let editing = null, editingIn = "all";                 // a deposit's row opened to edit, and the table it was opened from
let world = null;                                      // the world picked on WHERE TO LAND
let confirming = {key: "", until: 0};
const stage = new HoloStage();
let scene = null;                                      // what the hologram on a view without a map is of

const n = (value) => Number(value) || 0;
const far = (m) => metres(n(m)).join(" ");
const compass = (bearing) => POINTS[Math.floor(((n(bearing) + 22.5) % 360) / 45)];
const DAYS = new Intl.DateTimeFormat("en-GB", {day: "numeric", month: "short", year: "numeric"}), day = (seconds) => n(seconds) ? DAYS.format(n(seconds) * 1000) : "";
const nth = (k) => `${k}${k % 100 >= 11 && k % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][k % 10] || "th"}`;
const same = (a, b) => a !== null && a !== undefined && String(a) === String(b);
// Which way, in the HUD's words, while you're facing somewhere; by the compass when not.
const aside = (turn) => Math.abs(turn) < 12 ? "ahead" : Math.abs(turn) > 150 ? "behind" : `${turn > 0 ? "right" : "left"} ${Math.round(Math.abs(turn))}°`;
function wayTo(m, bearing) {
  if (!known(m)) return "";
  const heading = last?.map?.you?.heading;
  return known(bearing) ? known(heading) ? `${far(m)}, ${aside(turnTo(heading, bearing))}` : `${far(m)} ${compass(bearing)}` : far(m);
}
const oreOf = (row) => { const name = String(row?.materials || row?.commodity || "").split(",")[0].trim(); return /^unknown$/i.test(name) ? "" : name; };
const gem = (name) => `<i class="rh-gem"${name ? ` style="--ore:${oreTint(name)}"` : ""}></i>`;
// A body's name without its system's in front: "3 a".
function shortBody(system, body) {
  const s = String(system || ""), b = String(body || "");
  return s && b.toLowerCase().startsWith(`${s.toLowerCase()} `) ? b.slice(s.length + 1) : b;
}
const bodyName = (system, body) => { const short = shortBody(system, body); return short && short !== String(body || "") ? `Body ${short}` : short; };
// Where a saved thing is: "Prua Phoe YK-E c26-4, body 3".
const whereIs = (row) => [row.system, bodyName(row.system, row.body).replace(/^Body /, "body ")].filter(Boolean).join(", ");

// ---- Pieces ----------------------------------------------------------------------------------------------------------------------
const attrs = (extra) => Object.entries(extra).map(([key, value]) => ` data-${key}="${lastUi.escapeHtml(String(value ?? ""))}"`).join("");
const head = (title, note = "") => `<header><h4>${title}</h4>${note ? `<span>${note}</span>` : ""}</header>`;
const dim = (text) => `<p class="rh-dim">${text}</p>`;
// One of the page's actions: `key` is the app's name for the shortcut shown with it, when it has one.
function act(op, label, {key = "", cls = "", title = "", off = false, ...extra} = {}) {
  const shortcut = key && last.keys?.[key];
  return `<button type="button" class="rh-key${cls ? ` ${cls}` : ""}"${title ? ` title="${title}"` : ""} data-rhino-op="${op}"${attrs(extra)}${off ? " disabled" : ""}><b>${label}</b>${shortcut ? `<kbd>${lastUi.escapeHtml(shortcut)}</kbd>` : ""}</button>`;
}
// One that can't be undone asks again before it's done.
function sure(id, label, op, extra = {}) {
  const armed = confirming.key === id && Date.now() < confirming.until;
  return act(op, armed ? "Sure? Press again" : label, {cls: `rh-danger danger-action${armed ? " armed" : ""}`, "confirm-key": id, ...extra});
}
const send = (ui, operation, extra = {}) => ui.command("workspace", {page: "rhino", operation, ...extra});

// What you're typing stays through a redraw, until what it was typed over has changed: it's been saved.
const drafts = new Map(), under = new Map();
function typed(id, saved) {
  under.set(id, String(saved ?? "")); if (drafts.get(id)?.over !== under.get(id)) drafts.delete(id);
  return drafts.has(id) ? drafts.get(id).value : saved ?? "";
}
const forget = (start) => { for (const id of [...drafts.keys()]) if (id.startsWith(start)) drafts.delete(id); };

// ---- At the top --------------------------------------------------------------------------------------------------------------------
function place(data, esc) {
  const run = data.run, name = bodyName(data.system, data.body);
  const spot = known(data.signal) ? `Mining location ${esc(data.signal)}` : n(data.signals) ? `${plural(data.signals, "mining site")} found here` : "";
  const holds = (data.holds || []).map((hold) => {
    const size = Math.max(0, n(hold.capacity)), share = size ? Math.min(1, n(hold.used) / size) : 0, rhino = hold.name === "RHINO";
    return `<div class="rh-hold${rhino ? " rhino" : ""}${share >= 1 ? " full" : ""}"><span>${rhino ? "Rhino" : "Ship"}</span><i><b style="width:${(share * 100).toFixed(1)}%"></b></i><em>${num(hold.used)} of ${num(size)} t</em></div>`;
  }).join("");
  const ran = run ? `<div class="rh-run"><b>${num(run.refined_t)} t</b><span>${run.active ? "this run" : "your last run"}${n(run.tons_per_hour) ? `, ${num(run.tons_per_hour)} t an hour` : ""}</span>${run.active ? "<em>Live</em>" : ""}</div>` : "";
  return `<div class="rh-place"><b>${esc(name || "Not on a planet")}</b><span>${[spot, DOING[data.where?.mode] || ""].filter(Boolean).join(" · ")}</span></div><div class="rh-now">${holds}${ran}</div>`;
}

function tabs(data) {
  const due = (data.sites || []).filter((row) => row.depleted && row.regrowth?.due).length, many = {sites: (data.saved_sites || []).length, deposits: (data.sites || []).length};
  return VIEWS.map(([id, label]) => `<button type="button" class="${view === id ? "active" : ""}" aria-pressed="${view === id}" data-rhino-op="view" data-view="${id}">${label}${many[id] ? `<em>${num(many[id])}</em>` : ""}${id === "deposits" && due ? `<em class="due">${num(due)} due a look</em>` : ""}</button>`).join("");
}

// Where the planet compass points, and a way to stop it. It clears by itself when you reach what the page sent you to.
function target(data, esc) {
  const to = data.target; if (!to) return "";
  const where = known(to.distance) ? wayTo(to.distance, to.bearing) : to.body ? `on ${esc(to.body)}` : "";
  return `<span>On your compass</span><b>${esc(to.label)}</b>${where ? `<em>${where}</em>` : ""}${act("target_clear", "Clear it")}`;
}

// ---- MAP: the ground ------------------------------------------------------------------------------------------------------------
// The overlay's own drawing, loaded the first time it's shown. There's one, with an element of its own that goes wherever the page
// has left room for it: on MAP it's the ground round you, on SITES the picked one's. Each keeps the zoom and the place you left it at.
const COLOURS = ["bg", "text", "muted", "dim", "accent", "orange", "green", "yellow", "red"], calm = matchMedia("(prefers-reduced-motion: reduce)");
const sheet = Object.assign(document.createElement("div"), {className: "rh-sheet", ariaLabel: "The ground, from above"}), left = new Map(); sheet.setAttribute("role", "group");
const look = {view: "tilted", up: "north"};
try { const kept = JSON.parse(localStorage.getItem("vc-rhino-map") || "{}"); if (kept.view === "above") look.view = "above"; if (kept.up === "heading") look.up = "heading"; } catch { /* nothing kept */ }
let RhinoMap = null, coming = null, map = null, subject = "", failed = false;

function load() {
  coming ||= import("/assets/rhino-map.js").then((module) => { RhinoMap = module.RhinoMap; failed = false; drawGround(); }, (error) => {
    console.warn("Void Compass: the Rhino's map couldn't be loaded", error); failed = true; drawGround(); setTimeout(() => { coming = null; drawGround(); }, RETRY_MS);
  });
}
const still = () => calm.matches || document.body.classList.contains("reduced-motion");
function dress() {
  const style = getComputedStyle(document.documentElement), read = (name) => style.getPropertyValue(name).trim();
  // The names on it grow with the deck's text.
  sheet.style.setProperty("--small", Math.max(parseFloat(read("--text-scale")) || 1, (parseFloat(read("--text-min")) || 0) / 12).toFixed(3));
  map.wear(Object.fromEntries(COLOURS.map((name) => [name, read(`--${name}`)])), null);
}
new MutationObserver(() => { if (map) { dress(); map.set({calm: still()}); } }).observe(document.documentElement, {attributes: true, attributeFilter: ["style", "data-skin"]});
calm.addEventListener("change", () => map?.set({calm: still()}));
const watch = new IntersectionObserver((seen) => map?.see(seen.at(-1).isIntersecting));

// The picked site's ground, as the app last sent it: kept, so another window showing another site doesn't take it away.
const grounds = new Map(), siteGround = () => grounds.get(String(chosenId(last))) || null;
function drawGround() {
  const slot = document.querySelector("#rhino-workspace .rh-map"), sites = view === "sites", model = sites ? siteGround() : last?.map;
  if (!slot) { sheet.remove(); return; }
  const ready = Boolean(model && (sites || model.you)); slot.dataset.says = ready ? failed ? "The map couldn’t be drawn: trying again" : "" : sites ? "" : "The ground shows as soon as Elite says where you are"; slot.classList.toggle("bare", !ready);
  if (!ready) { sheet.remove(); return; }
  if (sheet.parentElement !== slot) slot.prepend(sheet);
  if (!RhinoMap) { load(); return; }
  if (!map) {
    map = new RhinoMap(sheet, {view: look.view, free: true, onPick: pickedOn}); dress(); watch.observe(sheet);
    // The rigs beside it count on its beat, so a clock never reads a second apart in the two.
    map.onDraw = () => { const root = document.getElementById("rhino-workspace"); if (last && root?.offsetParent) live(root); };
    // Nobody's on a saved site's ground.
    const names = map.name.bind(map); map.name = () => { const shown = map.stage(); if (shown?.you) shown.you.visible = Boolean(map.data?.you); names(); };
  }
  const now = sites ? `site ${chosenId(last)}` : "here";
  if (subject !== now) {
    if (subject) left.set(subject, [map.zoom, map.pan, map.site, map.whole]);
    [map.zoom, map.pan, map.site, map.whole] = left.get(now) || [1, null, null, false]; subject = now; map.names.replaceChildren(); map.drawn = "";      // the last one's names go with it
  }
  const tools = slot.querySelector(".rh-tools"); map.corner = tools ? [slot.clientWidth - tools.offsetLeft + 4, tools.offsetTop + tools.offsetHeight + 4] : null;
  if (map.view !== look.view || map.calm !== still()) map.set({view: look.view, calm: still()});
  map.show(model, {ship: model.ship_symbol || "", up: sites ? "north" : look.up});
  const on = sites ? sitePicked : selected, key = on === null ? null : `deposit ${on}`;
  if (!String(map.chosen || "").startsWith("rig") && map.chosen !== key) on === null ? map.pick(null) : map.pick("deposit", on);
}
// A click on the map: a deposit is the one to set, a rig lights its row, bare ground lets go.
function pickedOn(hit) {
  if (view === "sites") sitePicked = hit?.kind === "deposit" ? hit.one.id : null;
  else { selected = hit?.kind === "deposit" ? hit.one.id : null; rigPicked = hit?.kind === "rig" ? hit.one.slot : null; }
  if (last) renderRhino(last, lastUi);
}
window.__rhinoPageView = () => map ? {...map.state, view: map.view, up: look.up, on: map.chosen, things: map.spots.map(({kind, one, q}) => ({kind, id: one.id ?? one.slot, at: q}))} : null;

// With rigs out the map's on them, or on the whole site: whichever you pressed last.
const rigsOut = () => view === "map" && (last.map?.rigs || []).length > 0;
function tools() {
  const out = rigsOut(), whole = !out || Boolean(map?.whole), frame = (label, all, title) => act("map_centre", label, {cls: out && whole === all ? "live" : "", title, all});
  return `${act("map_view", look.view === "above" ? "From above" : "Tilted", {title: "Looked at from a little behind, or from straight above"})}${view === "map" ? act("map_up", look.up === "north" ? "North up" : "Your way up", {title: "What’s at the top: north, or the way you’re facing"}) : ""}
  ${act("map_zoom", "+", {title: "Closer (the wheel does it too)", step: "in"})}${act("map_zoom", "−", {title: "Further out", step: "out"})}${out ? frame("Your rigs", false, "The ground your rigs are on, and where you’re going next") : ""}${frame("Whole site", true, out ? "All of it: the survey and every deposit" : "Back to all of it (a double-click does it too)")}`;
}

// ---- The line, and what else is worth knowing ------------------------------------------------------------------------------------
const ground = () => groundOf(last.map || {vehicle: last.in_rhino ? "RHINO" : "", holds: last.holds, order: last.rigs?.collect_order, next_rig: last.rigs?.collect_order?.[0], rigs: last.rigs?.rigs || []}, {up: look.up});
function says() {
  const card = last.aboard; if (!card) return ground().says;
  const lost = (card.lost || []).length; return {mood: lost ? "stop" : "plain", words: lost ? `${plural(lost, "rig")} lost` : "Back aboard", note: card.next || "", go: null};
}
const call = (said, esc) => `<div class="holo-call ${said.mood === "plain" ? "" : said.mood}"><b>${esc(said.words)}</b><span>${esc(said.note)}</span></div>`;

function facts(data, esc) {
  const f = data.facts || {}, said = says(), going = said.go?.kind, out = [], add = (words, cls = "") => out.push(`<span${cls ? ` class="${cls}"` : ""}>${words}</span>`), next = f.deposits?.next;
  if (data.tracing && !/round it/i.test(said.words)) add("Tracing an edge: <b>drive round it, back to the start</b>", "go");
  if (next && going !== "deposit") add(`Next deposit <b>${esc(next.commodity)}</b> ${wayTo(next.distance, next.bearing)}`);
  for (const group of data.map?.groups || []) add(`${group.n > 1 ? `Patch ${group.n}` : "Best patch"}: <b>${plural(group.rigs, "rig")}</b>${group.cr_per_h ? `, about <b>${credits(group.cr_per_h)} cr</b> an hour` : ""}, ${wayTo(group.distance, group.bearing)}`, "gold");
  if (f.survey?.next && going !== "sweep") add(`Sweep next <b>${wayTo(f.survey.next.distance, f.survey.next.bearing)}</b>`);
  if (f.patch && !(data.map?.groups || []).length) add(`Best patch <b>${n(f.patch.distance) < 40 ? "right here" : wayTo(f.patch.distance, f.patch.bearing)}</b>`);
  if (f.circle) n(f.circle.room) >= 0 ? add(`<b>${far(f.circle.room)}</b> to your circle’s edge`) : add(`<b>${far(-n(f.circle.room))}</b> outside your circle`, "stop");
  if (known(data.map?.ship?.distance) && going !== "ship") add(`Ship <b>${wayTo(data.map.ship.distance, data.map.ship.bearing)}</b>`);
  if (n(data.map?.elsewhere)) add(`<b>${num(data.map.elsewhere)}</b> marked elsewhere on this world`);
  return out.join("");
}

// ---- The rigs ----------------------------------------------------------------------------------------------------------------------
// One of the map's rigs, from the side: its drum fills as it does, with what it's working at its feet.
const drum = (slot) => `<svg class="rh-drum" viewBox="0 0 48 54" aria-hidden="true"><path class="legs" d="M16 38 8 50M32 38l8 12M20 40l-3 11M28 40l3 11M24 12V5M18 7h12"/><path class="ore" d="M2 52l4-11 4 11zM8 52l2.500-7 2.500 7zM38 52l4-12 4 12zM35 52l2.500-6 2.500 6z"/>
  <rect class="shell" x="12" y="12" width="24" height="28" rx="3"/><rect class="load" x="13.500" y="13.500" width="21" height="25" rx="2"/><path class="hoops" d="M12 18h24M12 34h24"/><text x="24" y="31">${slot}</text></svg>`;
function rigSays(rig) {
  const gave = rig.haul ? `gave ${num(rig.haul)} t last` : "";
  return rig.busy ? ["Collecting", rig.haul ? `${num(rig.haul)} t so far` : ""] : rig.ready ? ["Ready", gave] : known(rig.left) ? [clock(rig.left), gave] : [clock(rig.gone), "so far"];
}
function rigs(data, esc) {
  const g = ground(), rows = new Map(g.rigs.map((rig) => [n(rig.slot), rig])), order = (g.order || []).filter((slot) => rows.has(n(slot)));
  const cards = [1, 2, 3, 4, 5, 6].map((slot) => {
    const rig = rows.get(slot), toggle = act("rig", `Rig ${slot} ${rig ? "up" : "down"}`, {key: `rig_${slot}`, title: rig ? "It’s picked up, or lost: off the map" : "You’ve just put it down here", slot});
    if (!rig) return `<li class="rh-rig free">${drum(slot)}<div><strong>Free</strong></div>${toggle}</li>`;
    const ore = rig.commodity || "";
    return `<li class="rh-rig" data-rhino-op="rig_show" data-slot="${slot}" style="--ore:${ore ? oreTint(ore) : "var(--muted)"}">${drum(slot)}<div><p><strong data-rig-clock></strong><em data-rig-note></em></p><span><b>${esc(ore || "Working")}</b><span data-rig-gave></span></span><span data-rig-way></span></div>${toggle}</li>`;
  }).join("");
  const learning = g.rigs.some((rig) => !rig.busy && !rig.ready && !known(rig.left)), foot = learning ? "Still learning how long your rigs take" : order.length > 1 ? `Rig <b>${num(order[0])}</b> is ready first, then <b>${order.slice(1).map((slot) => num(slot)).join(", ")}</b>` : "";
  return `${head("YOUR RIGS", "<span data-rigs-note></span>")}<ol class="rh-rigs">${cards}</ol>${foot ? `<p class="rh-order">${foot}</p>` : ""}`;
}
// What moves by itself, and the tonnes as they come in, is put in where it stands, so a button's never redrawn under your hand.
const put = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };
function live(root) {
  if (view !== "map" || !root.querySelector('[data-part="call"]')) return;
  const esc = lastUi.escapeHtml; part(root, "call", call(says(), esc)); part(root, "facts", facts(last, esc));
  for (const node of root.querySelectorAll("[data-way]")) { const row = (last.deposits || []).find((one) => same(one.id, node.dataset.way)); put(node, known(row?.distance) ? wayTo(row.distance, row.bearing) : ""); }
  const g = ground(), ways = new Map((last.rigs?.rigs || []).map((rig) => [n(rig.slot), rig])), taken = g.rigs.reduce((sum, rig) => sum + n(rig.tonnes), 0);
  put(root.querySelector("[data-rigs-note]"), g.rigs.length ? `${g.rigs.length} of 6 down${taken ? `, ${num(taken)} t from them` : ""}` : "None down");
  for (const row of root.querySelectorAll(".rh-rig[data-slot]")) {
    const slot = n(row.dataset.slot), rig = g.rigs.find((one) => n(one.slot) === slot), at = ways.get(slot); if (!rig) continue;
    const [big, small] = rigSays(rig); put(row.querySelector("[data-rig-clock]"), big); put(row.querySelector("[data-rig-note]"), small); put(row.querySelector("[data-rig-way]"), rig.here || at?.here ? "Right here" : wayTo(at?.distance_m ?? rig.distance, at?.bearing));
    put(row.querySelector("[data-rig-gave]"), n(rig.tonnes) ? `, ${num(rig.tonnes)} t` : "");
    // Just drawn, its drum stands at its level at once; after that it creeps up.
    const load = row.querySelector(".load"), fresh = !row.risen; if (fresh) { row.risen = true; load.style.transition = "none"; }
    row.style.setProperty("--fill", (rig.busy ? 0 : rig.fill ?? 0).toFixed(3));
    for (const [name, on] of [["ready", rig.ready], ["busy", rig.busy], ["learning", !rig.ready && !rig.busy && !known(rig.left)], ["next", slot === n(g.next_rig)], ["on", slot === n(rigPicked)]]) row.classList.toggle(name, Boolean(on));
    if (fresh) { load.getBoundingClientRect(); load.style.transition = ""; }
  }
}

// ---- The keys, in the order you work a site ------------------------------------------------------------------------------------------
function keys(data) {
  const out = ((data.rigs || {}).rigs || []).length, set = data.settings || {}, group = (name, buttons) => `<div><span>${name}</span>${buttons}</div>`;
  return `<div>${act("deposit_mark", "Mark deposit", {key: "rhino_deposit_mark", cls: "primary", title: "Where you are goes on the map, with what’s being refined round it"})}</div>
    ${group("Survey", `${act("survey_centre", "Survey centre", {key: "rhino_survey_centre", title: "Where you are is the middle of the mining location"})}${act("survey_edge", "Survey edge", {key: "rhino_survey_edge", title: "Drive out to where the location ends, then mark it"})}${data.facts?.survey ? sure("survey", "Clear survey", "survey_clear") : ""}`)}
    ${group("Plan", `${act("trace", data.tracing ? "Close trace" : "Trace edge", {key: "rhino_trace", cls: data.tracing ? "live" : "", title: "Drive round a deposit and its rigs are placed for you"})}${act("circle", "Planning circle", {key: "rhino_circle", title: "4.5 km round where you are: rig and drive inside it and no rig is left 5 km behind. Again by its middle clears it"})}${data.facts?.plan ? act("trace_forget", "Forget plan") : ""}${out ? sure("rigs", "Forget rigs", "forget_rigs") : ""}`)}
    <p class="rh-dim">The keys work in the game too: they’re in Settings, under Shortcuts. A rig drops ${num(set.drop_m)} m behind the cockpit, and they want ${num(set.spacing_m)} m between them.</p>`;
}

// ---- The site you're at, and its deposits ------------------------------------------------------------------------------------------------
function site(data, esc) {
  const here = data.site_here, id = `site ${here?.id || ""}`;
  return `${head(here ? "THE SITE YOU’RE AT" : "THIS SPOT", here ? `Saved ${day(here.updated)}` : "Not saved yet")}<form class="rh-site-form" data-rhino-form="site-save">
    <input name="name" data-draft="${esc(id)}" data-refresh-on-change value="${esc(typed(id, here?.name || ""))}" maxlength="80" placeholder="Name it, if you like" aria-label="The site’s name">
    <button type="submit" class="rh-key"><b>${here ? "Save its name" : "Save this site"}</b>${data.keys?.rhino_site_save ? `<kbd>${esc(data.keys.rhino_site_save)}</kbd>` : ""}</button></form>
    ${dim(here ? `It’s kept up to date as you work it. <button type="button" class="rh-link" data-rhino-op="site_open" data-id="${esc(here.id)}">See it in Sites</button>` : "It’s saved by itself once it has a survey or a deposit marked.")}`;
}
function sums(data) {
  const f = data.facts || {}, v = f.survey, plan = f.plan, worth = data.map?.value || {}, row = (name, words) => `<dt>${name}</dt><dd>${words}</dd>`;
  return `<dl class="rh-lines">${row("Survey", !v ? "Not begun: stand in its middle and mark the centre" : !v.edge ? `Its centre’s marked${known(v.centre_m) ? `, ${far(v.centre_m)} away` : ""}. Drive out and mark the edge` : `<b>${Math.floor(n(v.percent))}%</b> swept, out to ${far(v.radius_m)}<i class="rh-bar"><b style="width:${Math.min(100, n(v.percent)).toFixed(1)}%"></b></i>`)}
    ${plan ? row("Rig plan", n(plan.filled) >= n(plan.pins) ? `All <b>${num(plan.pins)}</b> down` : `<b>${num(plan.filled)} of ${num(plan.pins)}</b> down${plan.next ? `, the next is ${wayTo(plan.next.distance, plan.next.bearing)}` : ""}`) : ""}
    ${row("Worth", worth.credits ? `About <b>${credits(worth.credits)} cr</b>: ${plural(worth.deposits, "deposit")} for ${plural(worth.rigs, "rig")}, at about ${num(worth.per_rig)} t a rig${n(worth.unpriced) ? `, ${num(worth.unpriced)} with no price yet` : ""}` : "Worked out once you’ve collected from a few rigs")}</dl>`;
}

function list(data, esc) {
  const rows = data.deposits || []; if (!rows.length) return `${head("DEPOSITS HERE")}${dim("Drive onto one and press Mark deposit: it goes on the map with what’s being refined round it, and you set the rest here.")}`;
  return `${head(`DEPOSITS HERE`, "numbered in the order to drive them")}<ul class="rh-picks" role="listbox" aria-label="Deposits here">${rows.map((row) => {
    const worth = (data.map?.deposits || []).find((one) => same(one.id, row.id))?.value, ore = oreOf(row);
    return `<li class="${row.depleted ? "mined" : ""}" role="option" tabindex="0" aria-selected="${same(row.id, shownDeposit(data)?.id)}" data-rhino-op="select" data-id="${esc(row.id)}"><u>${row.n || ""}</u>${gem(ore)}<div><b>${esc(ore || "Not said yet")}</b><span>${row.depleted ? esc(row.regrowth?.due ? "Due a look" : "Mined out") : [n(row.rigs) ? plural(row.rigs, "rig") : "", row.amount ? `${esc(row.amount.toLowerCase())} amount` : "", worth ? `about ${credits(worth)} cr` : ""].filter(Boolean).join(", ") || "Set its rigs and amount"}</span></div><em data-way="${esc(row.id)}"></em></li>`;
  }).join("")}</ul>`;
}
const shownDeposit = (data) => (data.deposits || []).find((row) => same(row.id, selected)) || (data.deposits || [])[0] || null;

// The commodity box: the Rhino's own first (less the ones hidden in Settings), then yours, then every other.
function commodities(data, esc) {
  const kinds = Array.isArray(data.catalogue) ? {rhino: data.catalogue} : data.catalogue || {};
  return [["rhino", "RHINO"], ["found", "YOURS"], ["others", "other"]].flatMap(([key, label]) => (kinds[key] || []).map((name) => `<option value="${esc(name)}" label="${label}">`)).join("");
}
function editor(data, esc, row = null) {
  const inRow = Boolean(row); row ||= shownDeposit(data); if (!row) return "";
  const ore = oreOf(row), id = `deposit ${row.id}`, field = (name, saved) => `name="${name}" data-draft="${esc(`${id} ${name}`)}" data-refresh-on-change`, value = (name, saved) => typed(`${id} ${name}`, saved);
  const choose = (name, list, saved, blank = "—") => { const on = value(name, saved); return `<select ${field(name)}>${blank === null ? "" : `<option value="">${blank}</option>`}${list.map((item) => { const [at, words] = Array.isArray(item) ? item : [item, item]; return `<option value="${esc(at)}"${same(at, on) ? " selected" : ""}>${esc(words)}</option>`; }).join("")}</select>`; };
  const told = row.depleted && row.regrowth?.text ? `<p class="rh-regrowth${row.regrowth.due ? " due" : ""}">${esc(row.regrowth.text[0].toUpperCase() + row.regrowth.text.slice(1))}</p>` : "";
  return `${inRow ? "" : head(`${esc((ore || "DEPOSIT").toUpperCase())}${row.depleted ? " · MINED OUT" : ""}`, [known(row.signal) ? `mining location ${esc(row.signal)}` : "", esc(row.estimate || "")].filter(Boolean).join(" · "))}${told}
    <form class="rh-form" data-rhino-form="deposit" data-id="${esc(row.id)}">
      <label class="what"><span>What it holds</span><input ${field("materials")} list="rh-commodities" value="${esc(value("materials", ore))}" placeholder="A commodity"></label>
      <label><span>Rigs it takes</span>${choose("rigs", Array.from({length: 13}, (_, i) => [String(i), i ? String(i) : "—"]), String(n(row.rigs)), null)}</label>
      <label><span>Amount</span>${choose("amount", data.amounts || [], row.amount || "")}</label>
      <label><span>Density</span>${choose("density", data.densities || [], row.density || "")}</label>
      <label class="wide"><span>Notes</span><input ${field("notes")} value="${esc(value("notes", row.notes || ""))}" placeholder="Anything to remember"></label>
      <datalist id="rh-commodities">${commodities(data, esc)}</datalist>
      <div class="rh-acts wide"><button type="submit" class="rh-key primary"><b>Save</b></button>${act("deposit_navigate", "Target it", {title: "Puts it on the planet compass", id: row.id})}
        ${row.depleted ? `${act("deposit_mined_out", "Still depleted", {title: "You looked, and it’s still empty", id: row.id})}${act("deposit_regrown", "Regrown", {title: "It has grown back", id: row.id})}` : act("deposit_mined_out", "Mined out", {key: inRow ? "" : "rhino_deposit_mined_out", id: row.id})}
        ${sure(`del-${row.id}`, "Delete", "deposit_delete", {id: row.id})}${inRow ? act("sites_edit_done", "Done") : ""}</div></form>`;
}

// ---- Back aboard: what the run gave, what it cost, what's next ------------------------------------------------------------------------------
function aboard(data, esc) {
  const card = data.aboard || {}, taken = card.taken || [], lost = card.lost || [], most = Math.max(...taken.map((row) => n(row.t)), 1), past = card.history, hold = (data.holds || []).find((row) => row.name === "SHIP");
  const when = [known(card.minutes) ? `${num(card.minutes)} min` : "", card.tph ? `${num(card.tph)} t an hour` : "", past ? `your ${nth(past.run)} run here${past.best_tph ? `, best before ${num(past.best_tph)} t an hour` : ""}` : ""].filter(Boolean).join(", ");
  return `${head("BACK ABOARD", card.site ? `${esc(card.site.name)}${known(card.site.swept) ? `, ${Math.floor(n(card.site.swept))}% swept` : ""}` : "")}
    <div class="holo-figure${n(card.refined_t) ? " go" : ""}"><small>Refined this run</small><strong>${num(card.refined_t)}<u>t</u></strong></div>${when ? `<p class="rh-sub">${when[0].toUpperCase()}${when.slice(1)}</p>` : ""}
    ${taken.length ? `<ul class="rh-taken">${taken.map((row) => `<li style="--ore:${oreTint(row.commodity)}">${gem(row.commodity)}<b>${esc(row.commodity)}</b><em>${num(row.t)} t</em><i><u style="width:${(n(row.t) / most * 100).toFixed(1)}%"></u></i></li>`).join("")}</ul>` : ""}
    ${lost.length ? `<div class="rh-lost">${lost.map((rig) => `<p><b>Rig ${esc(rig.slot)} lost</b>${[rig.commodity ? esc(rig.commodity) : "", known(rig.distance_m) ? `${far(rig.distance_m)} off` : ""].filter(Boolean).map((words) => `, ${words}`).join("")}</p>`).join("")}<span>Going aboard or logging out loses the rigs still out. With a full hold, call your ship, request to board, and transfer the cargo without going in.</span></div>` : `<p class="rh-sub">No rigs left behind.</p>`}
    ${hold ? `<p class="rh-sub">${n(hold.free) ? `Your ship has room for <b>${num(hold.free)} t</b> more.` : "Your ship’s hold is <b>full</b>."}</p>` : ""}`;
}

// ---- Not in the Rhino: what to do, and where else to look ----------------------------------------------------------------------------------------
const worldOf = (row) => ({stage: "globe", form: row.body, world: {look: lookOf(row.ground || row.class), name: row.body, rings: [], air: "", known: true}, sites: n(row.mining_count)});
// The Rhino over its own hold, as it was last read; by itself while that isn't known.
function parked(data) {
  const hold = (data.holds || []).find((row) => row.name === "RHINO"), size = n(hold?.capacity);
  return size ? {stage: "hold", form: `rhino|${size}`, craft: "rhino", size, used: n(hold.used), rows: n(hold.used) ? [{t: n(hold.used), how: "orange"}] : []} : {stage: "rhino", form: "waiting", vehicle: "rhino", you: [0, 0], heading: 0, rigs: []};
}
function waiting(data, esc) {
  const best = (data.prospects || [])[0], here = data.on_surface, name = esc(bodyName(data.system, data.body)), ship = data.ship || data.map?.ship_symbol || "", aboard = data.where?.mode === "planet";
  // In your ship it's her: down, or over the ground looking for somewhere.
  scene = here && aboard && ship ? data.landed ? {stage: "landed", ship} : {stage: "descent", form: "low", ship, altitude: null} : here || !best ? parked(data) : worldOf(best);
  const note = "The ground round you, your rigs and the deposits come up here", out = here ? (data.map?.rigs || []).length : 0;
  // With rigs still out it's the line the map and the HUD have.
  const [small, big, said] = out ? ["You’re at", name || "The surface", groundOf(data.map).says] : here ? ["You’re at", name || "The surface", {mood: "act", words: aboard && !data.landed ? "Land and deploy the Rhino" : "Deploy the Rhino", note}]
    : best ? ["The best ground in this system", esc(bodyName(data.system, best.body)), {mood: "act", words: "Land and deploy the Rhino", note: n(best.mining_count) ? `${plural(best.mining_count, "mining site")} found on it: ${best.ground}` : best.ground}]
      : ["No ground known here yet", "Not on a planet", {mood: "plain", words: "Find some ground", note: "Scan this system’s worlds and the ones worth the Rhino are listed under Where to land"}];
  return `<header><h4>WAITING FOR THE RHINO</h4><span>${DOING[data.where?.mode] || ""}</span></header><div class="holo-figure"><small>${small}</small><strong class="words">${big}</strong></div>${call(said, esc)}${out && !aboard ? `<p class="rh-sub"><b>${plural(out, "rig")}</b> still out here: take the Rhino to collect.</p>` : ""}`;
}
function ways(data, esc) {
  const sites = data.saved_sites || [], best = sites.filter((row) => n(row.runs?.usual_tph)).sort((a, b) => n(b.runs.usual_tph) - n(a.runs.usual_tph))[0], marked = data.sites || [], due = marked.filter((row) => row.regrowth?.due).length, ground = (data.prospects || [])[0];
  const way = (to, title, big, small) => `<button type="button" class="rh-way" data-rhino-op="view" data-view="${to}"><small>${title}</small><b>${big}</b><span>${small}</span></button>`;
  return `${way("sites", "Sites", sites.length ? `${num(sites.length)} saved` : "None saved yet", best ? `${esc(best.name || "Mining location")} pays best: ${num(best.runs.usual_tph)} t an hour` : "Work a site and it’s kept, with its runs")}
    ${way("deposits", "Deposits", marked.length ? `${num(marked.length)} marked` : "None marked yet", due ? `${num(due)} worked out long enough ago to be worth a look` : marked.length ? `on ${plural(new Set(marked.map((row) => row.body)).size, "world")}` : "Every one you mark is kept")}
    ${way("land", "Where to land", ground ? esc(bodyName(data.system, ground.body)) : "Nothing scanned yet", ground ? `${esc(ground.materials?.[0]?.material || "")} turns up at ${num(ground.materials?.[0]?.pct)}% of sites on ground like this` : "Scan this system’s worlds to see what’s in their ground")}`;
}

// ---- Finding one ------------------------------------------------------------------------------------------------------------------------------------------
const words = () => filter.split(",").map((word) => word.trim().toLowerCase()).filter(Boolean);
const matches = (text, wanted = words()) => !wanted.length || wanted.some((word) => text.toLowerCase().includes(word));
const find = (data, esc) => `<form class="rh-filter" data-rhino-form="filter"><input name="filter" data-refresh-on-change value="${esc(filter)}" placeholder="${view === "sites" ? "Find a site: its name, system, world or commodity" : "Find a deposit: its system, world or commodity"}; commas mean any of them" aria-label="Find"></form>`;
function chips(data, esc) {
  const wanted = words(); return [...(data.catalogue?.rhino || []), ...(data.catalogue?.found || [])].map((name) => { const on = wanted.includes(name.toLowerCase()); return `<button type="button" class="rh-chip${on ? " on" : ""}" style="--ore:${oreTint(name)}" data-rhino-op="filter_chip" data-name="${esc(name)}" aria-pressed="${on}"><i class="rh-gem"></i>${esc(name)}</button>`; }).join("");
}

// ---- SITES: every one on one scale, and the one picked ---------------------------------------------------------------------------------------------------------
// The one you're at first, then by what they usually give.
const rated = (row) => row.runs && (row.runs.runs || []).some((run) => n(run.tph) > 0);
function shownSites(data) {
  const wanted = words(); return (data.saved_sites || []).filter((row) => matches([row.name, row.note, row.system, row.body, ...(row.deposits?.commodities || []), ...Object.keys(row.tonnes || {})].join(" "), wanted))
    .sort((a, b) => Number(Boolean(b.here)) - Number(Boolean(a.here)) || n(b.runs?.usual_tph) - n(a.runs?.usual_tph) || n(b.updated) - n(a.updated));
}
// Yours if you picked one, else the one you're at, else the best.
const chosenId = (data) => { const rows = shownSites(data); return (rows.find((row) => same(row.id, chosenSite)) || rows[0])?.id ?? null; };
const chosen = (data) => (data.saved_sites || []).find((row) => same(row.id, chosenId(data)));
// Its ground comes with the page's data once it's asked for; only when another's shown, so two windows never argue over it.
let asking = 0;
function ask(soon = false) {
  clearTimeout(asking); const row = view === "sites" && last ? chosen(last) : null; if (!row || same(row.id, askedSite)) return;
  if (!soon) { asking = setTimeout(() => ask(true), 250); return; }
  askedSite = row.id; send(lastUi, "site_show", {id: row.id, system: row.system, body: row.body});
}

// Its runs as dots, oldest to newest, all of them against the best rate on the page. `from` leaves room at the left for a figure.
function strip(runs, top, esc, label, from = 4) {
  const shown = runs.filter((run) => n(run.tph) > 0).slice(0, STRIP_RUNS).reverse(), x = (i) => shown.length < 2 ? 50 : from + i * (96 - from) / (shown.length - 1), y = (run) => 88 - n(run.tph) / top * 74, whole = (value) => Math.round(n(value));
  return `<svg class="rh-strip" role="img" aria-label="${esc(label)}">${shown.slice(1).map((run, i) => `<line x1="${x(i).toFixed(1)}%" y1="${y(shown[i]).toFixed(1)}%" x2="${x(i + 1).toFixed(1)}%" y2="${y(run).toFixed(1)}%"/>`).join("")}${shown.map((run, i) => `<g><circle class="near" cx="${x(i).toFixed(1)}%" cy="${y(run).toFixed(1)}%" r="10"/><circle class="run${i === shown.length - 1 ? " latest" : ""}" cx="${x(i).toFixed(1)}%" cy="${y(run).toFixed(1)}%" r="4"/><title>${day(run.docked)}: ${whole(run.tph)} t an hour, ${whole(run.refined_t)} t in ${whole(run.minutes)} min</title></g>`).join("")}</svg>`;
}
function sites(data, esc) {
  const all = data.saved_sites || [], rows = shownSites(data), on = chosenId(data), top = Math.max(1, ...rows.map((row) => n(row.runs?.best_tph)));
  const items = rows.map((row) => {
    const runs = row.runs, usual = n(runs?.usual_tph), best = n(runs?.best_tph), has = rated(row), said = `Usually ${num(usual)} t an hour over ${plural(runs?.count || 0, "run")}, ${num(best)} at best`;
    return `<li class="${row.here ? "here" : ""}" role="option" tabindex="0" aria-selected="${same(row.id, on)}" data-rhino-op="site_pick" data-id="${esc(row.id)}">
      <div><b>${esc(row.name || "Mining location")}</b><small>${row.here ? "<em>You’re here</em>" : ""}${esc(whereIs(row))}</small></div>${has ? strip(runs.runs || [], top, esc, `Runs at ${row.name}, oldest to newest`) : ""}
      ${has ? `<span class="rh-rate" title="${esc(said)}"><i><b style="width:${(usual / top * 100).toFixed(1)}%"></b><u style="left:${(best / top * 100).toFixed(1)}%"></u></i><strong>${num(usual)}</strong> t an hour</span>` : `<span class="rh-rate none">No runs yet</span>`}</li>`;
  }).join("");
  if (!rows.length) return dim(words().length ? "No saved site matches that." : "None yet. A mining location is kept by itself once you’ve surveyed it or marked a deposit there, with its ground, its deposits, its rig plan and what your rigs took.");
  return `${head("SAVED SITES", rows.length < all.length ? `${num(rows.length)} of ${num(all.length)}` : num(all.length))}${rows.some(rated) ? `<p class="rh-legend"><span><i class="bar"></i>usual rate</span><span><i class="tick"></i>best run</span><span><i class="dot"></i>each run, newest bright</span></p>` : ""}<ul class="rh-sites" role="listbox" aria-label="Saved sites">${items}</ul>`;
}

function detail(data, esc) {
  const row = chosen(data); if (!row) return "";
  const ids = {id: row.id, system: row.system, body: row.body}, editing = same(renaming, row.id), at = Array.isArray(row.centre) && row.centre.length === 2 ? `${n(row.centre[0]).toFixed(4)}, ${n(row.centre[1]).toFixed(4)}` : "", id = `rename ${row.id}`;
  const title = editing ? `<form class="rh-rename" data-rhino-form="site"${attrs(ids)}><input name="name" data-draft="${esc(`${id} name`)}" data-refresh-on-change value="${esc(typed(`${id} name`, row.name || ""))}" maxlength="80" placeholder="Its name" aria-label="Its name"><input name="note" data-draft="${esc(`${id} note`)}" data-refresh-on-change value="${esc(typed(`${id} note`, row.note || ""))}" maxlength="400" placeholder="A note" aria-label="A note"><button type="submit" class="rh-key primary"><b>Keep</b></button></form>`
    : `<h3>${esc(row.name || "Mining location")}${row.here ? "<em>You’re here</em>" : ""}</h3>${row.note ? `<p class="rh-note">${esc(row.note)}</p>` : ""}`;
  return `<div class="rh-title">${title}<p class="rh-sub">${esc(whereIs(row))}${known(row.signal) ? ` · mining location ${esc(row.signal)}` : ""}${at ? ` · ${at}` : ""}</p></div>
    <div class="rh-acts">${act("site_target", "Target it", {cls: "primary", title: "Puts its middle on the planet compass", ...ids})}${row.here ? act("site_resume", "Resume", {title: "Carries its survey on from where you left it", ...ids}) : ""}${act("copy_system", "Copy system", {system: row.system})}${act("site_rename_open", editing ? "Cancel" : "Rename", ids)}${act("site_report", "Report", {cls: same(reportOpen, row.id) ? "live" : "", title: "Writes it up, for Discord or a file", ...ids})}${sure(`site-${row.id}`, "Delete", "site_forget", ids)}</div>`;
}
const figure = (name, big, small = "", cls = "") => `<div${cls ? ` class="${cls}"` : ""}><span>${name}</span><b>${big}</b>${small ? `<small>${small}</small>` : ""}</div>`;
function siteSums(data, esc) {
  const row = chosen(data); if (!row) return "";
  const d = row.deposits || {}, runs = row.runs, marked = n(d.live) || n(d.mined);
  return `${figure("Swept", known(row.swept) ? `${Math.floor(n(row.swept))}%` : "—", known(row.swept) ? row.edge ? n(row.radius_m) ? `out to ${far(row.radius_m)}` : "of its survey" : "its edge isn’t marked" : "no survey")}
    ${figure("Deposits", marked ? `${num(d.live)} live` : "—", marked ? [n(d.mined) ? `${num(d.mined)} worked out` : "", n(d.rigs) ? `room for ${plural(d.rigs, "rig")}` : ""].filter(Boolean).join(", ") || esc((d.commodities || []).join(", ")) : "none marked")}
    ${!runs ? figure("Runs", "None yet", "one’s kept each time you dock") : `${figure("Runs", num(runs.count), `${num(runs.tonnes)} t in all`)}${runs.usual_tph ? figure("Usually", `${num(runs.usual_tph)} t`, `an hour, ${num(runs.best_tph)} at best`) : ""}`}
    ${n(row.earned_total) ? figure("What it took", `${credits(row.earned_total)} cr`, "about, at your price or the usual one", "worth") : ""}`;
}
// The site written up, to copy for Discord or keep as a file.
function report(data, esc) {
  const row = chosen(data); if (!row || !same(reportOpen, row.id)) return "";
  const ids = {id: row.id, system: row.system, body: row.body}, text = same(data.report?.id, row.id) ? data.report.text : "";
  return `<section class="rh-panel rh-report-panel">${head("ITS REPORT", text ? `${num(text.length)} characters, one Discord message` : "")}${text ? `<pre class="rh-report">${esc(text)}</pre>` : dim("Writing it up…")}
    <div class="rh-acts">${act("site_report_copy", "Copy for Discord", {cls: "primary", off: !text, ...ids})}${act("site_report_save", "Save as a file", {off: !text, title: "A .md file, in a folder you choose", ...ids})}${act("site_report", "Close", ids)}</div></section>`;
}
function runsOf(data, esc) {
  const row = chosen(data), runs = row?.runs; if (!row) return ""; if (!runs) return `${head("ITS RUNS")}${dim("Each Rhino run here is kept as you dock back aboard: how long it took, what it refined and its tonnes an hour.")}`;
  const list = runs.runs || [], best = n(runs.best_tph);
  return `${head("ITS RUNS", `best ${num(best)} t an hour${runs.best_commodity ? `, mostly ${esc(runs.best_commodity)}` : ""}`)}${list.filter((run) => n(run.tph) > 0).length > 1 ? `<div class="rh-run-chart"><em>${num(best)}</em>${strip(list, Math.max(best, 1), esc, `Runs at ${row.name}, oldest to newest`, 11)}<span>oldest</span><span>newest</span></div>` : ""}
    <ul class="rh-runs">${list.map((run) => `<li><b>${day(run.docked)}</b><span>${run.tph ? `<em${n(run.tph) === best ? ' class="best"' : ""}>${num(run.tph)} t an hour</em>, ` : ""}${num(run.refined_t)} t in ${num(run.minutes)} min</span><small>${Object.entries(run.taken || {}).sort((a, b) => n(b[1]) - n(a[1])).map(([name, t]) => `<i class="rh-gem" style="--ore:${oreTint(name)}"></i>${num(t)} t ${esc(name)}`).join(" ")}</small></li>`).join("")}</ul>`;
}
function takenOf(data, esc) {
  const row = chosen(data), rows = row?.earned || []; if (!rows.length) return "";
  const top = Math.max(1, ...rows.map((one) => n(one.credits)));
  return `${head("WHAT IT TOOK", n(row.earned_total) ? `worth about ${credits(row.earned_total)} cr` : "")}<ul class="rh-taken">${rows.map((one) => `<li style="--ore:${oreTint(one.commodity)}">${gem(one.commodity)}<b>${esc(one.commodity)}</b><span>${num(one.t)} t</span><em>${one.credits ? `${credits(one.credits)} cr` : "no price yet"}</em><i><u style="width:${(n(one.credits) / top * 100).toFixed(1)}%"></u></i></li>`).join("")}</ul>${dim("At what you’ve been paid for it, else its usual price.")}`;
}

// ---- DEPOSITS ------------------------------------------------------------------------------------------------------------------------------------------------------
// A row opens under itself to be edited, in the table it was opened from.
const opened = (row, where) => same(editing, row.id) && editingIn === where;
const edit = (row, where) => act(opened(row, where) ? "sites_edit_done" : "sites_edit", opened(row, where) ? "Close" : "Edit", {cls: opened(row, where) ? "live" : "", id: row.id, where});
const editRow = (data, esc, row, where, columns) => opened(row, where) ? `<tr class="rh-edit-row"><td colspan="${columns}"><div class="rh-editor">${editor(data, esc, row)}</div></td></tr>` : "";
const status = (row, esc) => !row.depleted ? row.amount ? `${esc(row.amount)} amount` : "" : row.regrowth?.due ? '<b class="rh-due">Due a look</b>' : `Mined out${known(row.regrowth?.age_days) ? `, ${plural(row.regrowth.age_days, "day")} ago` : ""}`;
// What you've set of it; what you haven't is left out.
const details = (row, esc) => !row.depleted && !n(row.rigs) && !row.amount && !row.density ? `<td colspan="3" class="unset">Its rigs, amount and density aren’t set yet</td>`
  : `<td>${n(row.rigs) ? plural(row.rigs, "rig") : ""}</td><td>${status(row, esc)}</td><td>${row.density ? `${esc(row.density)} density` : ""}</td>`;
const aim = (row) => act("deposit_navigate", "Target", {title: "Puts it on the planet compass", id: row.id}), gone = (row) => sure(`del-${row.id}`, "Delete", "deposit_delete", {id: row.id});

function siteDeposits(data, esc) {
  const ids = new Set((chosen(data)?.deposits?.ids || []).map(String)), rows = (data.sites || []).filter((row) => ids.has(String(row.id))); if (!rows.length) return "";
  return `${head("ITS DEPOSITS", num(rows.length))}<table class="rh-table"><tbody>${rows.map((row) => `<tr class="${row.depleted ? "mined" : ""}${same(row.id, sitePicked) ? " on" : ""}" data-rhino-op="site_deposit" data-id="${esc(row.id)}"><td class="what">${gem(oreOf(row))}<b>${esc(oreOf(row) || "Not said yet")}</b>${row.notes ? `<small>${esc(row.notes)}</small>` : ""}</td>${details(row, esc)}
    <td class="rh-acts">${edit(row, "site")}${aim(row)}</td></tr>${editRow(data, esc, row, "site", 5)}`).join("")}</tbody></table>`;
}

// Worked-out ones and when to look again: due a look first, then those whose mark comes off, then the freshest.
const ORDER = {due: 0, expired: 1, unknown: 2, waiting: 3, fresh: 4};
function worked(data, esc) {
  const all = (data.sites || []).filter((row) => row.depleted), rows = all.filter((row) => matches(`${row.system} ${row.body} ${row.materials}`)).sort((a, b) => (ORDER[a.regrowth?.state] ?? 9) - (ORDER[b.regrowth?.state] ?? 9) || n(b.regrowth?.age_days) - n(a.regrowth?.age_days)), due = all.filter((row) => row.regrowth?.due).length;
  if (!all.length) return "";
  const next = (info) => ({due: "Go and look", expired: "Its mark comes off", waiting: `Its mark comes off in ${plural(info.off_in_days || 0, "day")}`, unknown: "Since when isn’t known", fresh: `Look in ${plural(Math.max(0, HOLD_DAYS - n(info.age_days)), "day")}`})[info.state] || "";
  return `${head("WORKED-OUT DEPOSITS", due ? `${num(due)} due a look` : num(all.length))}${rows.length ? `<table class="rh-table rh-depleted"><tbody>${rows.map((row) => { const info = row.regrowth || {}; return `<tr class="${info.due ? "due" : ""}"><td class="what">${gem(oreOf(row))}<b>${esc(oreOf(row) || "Not said yet")}</b><small>${esc(whereIs(row))}</small></td>
    <td class="rh-when"><i class="rh-wait"><b style="width:${(Math.min(OFF_DAYS, n(info.age_days)) / OFF_DAYS * 100).toFixed(1)}%"></b><u style="left:${(HOLD_DAYS / OFF_DAYS * 100).toFixed(1)}%"></u></i><span>${known(info.age_days) ? `${plural(info.age_days, "day")} ago` : ""}${n(info.looks) ? `, looked at ${n(info.looks) === 1 ? "once" : `${num(info.looks)} times`}` : ""}</span></td><td class="next">${next(info)}</td>
    <td class="rh-acts">${edit(row, "depleted")}${aim(row)}${act("deposit_regrown", "Regrown", {title: "It has grown back", id: row.id})}${gone(row)}</td></tr>${editRow(data, esc, row, "depleted", 4)}`; }).join("")}</tbody></table>` : dim("No worked-out deposit matches that.")}
    ${dim("They grow back, though nobody knows quite how fast. After two weeks one’s due a look: press Mined out again (or Still depleted here) if it’s still empty, and its mark comes off a week later. A rig refining it again marks it regrown by itself.")}`;
}
function marked(data, esc) {
  const all = data.sites || [], rows = all.filter((row) => matches(`${row.system} ${row.body} ${row.materials}`)), here = String(data.body || "").toLowerCase(), worlds = new Map();
  for (const row of rows) { const key = String(row.body || ""); if (!worlds.has(key)) worlds.set(key, []); worlds.get(key).push(row); }
  const order = [...worlds].sort(([a], [b]) => Number(b.toLowerCase() === here) - Number(a.toLowerCase() === here));
  if (!rows.length) return `${head("EVERY DEPOSIT YOU’VE MARKED")}${dim(words().length ? "Nothing marked matches that." : "Deposits you mark show here, whatever world they’re on.")}`;
  return `${head("EVERY DEPOSIT YOU’VE MARKED", `${rows.length < all.length ? `${num(rows.length)} of ${num(all.length)}` : num(all.length)}, on ${plural(worlds.size, "world")}`)}<table class="rh-table rh-marked">${order.map(([body, group]) => { const on = body.toLowerCase() === here && here; return `<tbody${on ? ' class="here"' : ""}><tr class="rh-world"><th colspan="5"><b>${esc(bodyName(group[0].system, body) || "Somewhere")}</b><span>${esc(group[0].system || "")}${on ? " · you’re here" : ""}</span></th><th class="rh-acts">${act("copy_system", "Copy system", {system: group[0].system})}</th></tr>
    ${group.map((row) => `<tr class="${row.depleted ? "mined" : ""}"><td class="what">${gem(oreOf(row))}<b>${esc(oreOf(row) || "Not said yet")}</b>${row.notes ? `<small>${esc(row.notes)}</small>` : ""}</td>${details(row, esc)}<td>${known(row.signal) ? `location ${esc(row.signal)}` : ""}</td><td class="rh-acts">${edit(row, "all")}${aim(row)}${gone(row)}</td></tr>${editRow(data, esc, row, "all", 6)}`).join("")}</tbody>`; }).join("")}</table>`;
}

// ---- WHERE TO LAND --------------------------------------------------------------------------------------------------------------------------------------------------------
const shownWorld = (data) => (data.prospects || []).find((row) => row.body === world) || (data.prospects || [])[0] || null;
const often = (rows, esc) => `<ul class="rh-often">${rows.map((row) => `<li style="--ore:${oreTint(row.material)}">${gem(row.material)}<b>${esc(row.material)}</b><i><u style="width:${Math.min(100, n(row.pct)).toFixed(1)}%"></u></i><strong>${num(row.pct)}%</strong><em>${row.median ? `${num(row.median)} cr a t` : ""}</em></li>`).join("")}</ul>`;
function land(data, esc) {
  const row = shownWorld(data), first = row && row === data.prospects[0];
  scene = row ? worldOf(row) : parked(data);
  if (!row) return `<header><h4>WHERE TO LAND</h4></header><div class="holo-figure"><strong class="words">Nothing scanned yet</strong></div>${call({mood: "plain", words: "Scan this system", note: "Its worlds you can land on are listed here by what’s in their ground"}, esc)}`;
  return `<header><h4>${first ? "THE BEST GROUND IN THIS SYSTEM" : "GROUND IN THIS SYSTEM"}</h4><span>${known(row.gravity) ? `${num(row.gravity, 2)} g` : ""}</span></header><div class="holo-figure"><small>${esc(row.ground)}</small><strong class="words">${esc(bodyName(data.system, row.body))}</strong></div>
    ${call(n(row.mining_count) ? {mood: "go", words: plural(row.mining_count, "mining site"), note: "Your probes found them: aim for one and set down beside it"} : row.mapped ? {mood: "plain", words: "No mining sites", note: "You’ve mapped it, and your probes found none"} : {mood: "act", words: "Map it first", note: "Your probes show where its mining sites are, if it has any"}, esc)}
    ${often(row.materials || [], esc)}${dim("How often each turns up at a mining site on ground like this, and its usual price.")}`;
}
function worlds(data, esc) {
  const rows = data.prospects || [], on = shownWorld(data); if (!rows.length) return "";
  return `${head("THIS SYSTEM’S GROUND", "those with mining sites first, then by what their best is likely worth")}<ul class="rh-worlds" role="listbox" aria-label="Worlds you can land on">${rows.map((row) => { const look = LOOKS[lookOf(row.ground)]; return `<li role="option" tabindex="0" aria-selected="${row === on}" data-rhino-op="world_pick" data-body="${esc(row.body)}"><i style="--tint:${look.tint}"></i><div><b>${esc(bodyName(data.system, row.body))}</b><span>${esc(row.ground)}</span></div><p>${(row.materials || []).map((item) => `${gem(item.material)}${esc(item.material)} ${num(item.pct)}%`).join(" ")}</p><em${n(row.mining_count) ? ' class="has"' : ""}>${n(row.mining_count) ? plural(row.mining_count, "mining site") : row.mapped ? "No mining sites" : "Not mapped yet"}</em><strong>${num(row.expected)} <small>cr a t</small></strong></li>`; }).join("")}</ul>`;
}
function groundHere(data, esc) {
  const ground = data.ground; if (!ground) return "";
  const rows = [...(ground.expected_materials || [])].sort((a, b) => n(b.pct) - n(a.pct)).slice(0, 10);
  return `${head("THE GROUND YOU’RE AT", `${esc(bodyName(data.system, ground.body))}${known(ground.gravity) ? `, ${num(ground.gravity, 2)} g` : ""}`)}<p class="rh-sub"><b>${esc(ground.ground_label)}</b></p>${often(rows, esc)}${dim("From EDIntel’s ground mining table. A guide, not a promise.")}`;
}

// ---- Drawing it ------------------------------------------------------------------------------------------------------------------------------------------------------------------
const hole = (name, cls = "", tag = "div") => `<${tag}${cls ? ` class="${cls}"` : ""} data-part="${name}"></${tag}>`, box = (name, cls = "") => hole(name, `rh-panel${cls ? ` ${cls}` : ""}`, "section");
const TOP = `${hole("place", "rh-top")}${hole("tabs", "co-tabs rh-tabs", "nav")}${hole("target", "rh-target")}`, MAP = `<div class="rh-map">${hole("tools", "rh-tools")}</div>`;
const HERO = (name) => `<section class="rh-panel holo-hero rh-hero"><div class="holo-view"></div>${hole(name, "holo-said")}</section>`, FIND = `<div class="rh-find">${hole("find")}${hole("chips", "rh-chips")}</div>`;
const BELOW = `<div class="rh-below"><section class="rh-panel">${hole("site")}${hole("sums")}</section>${box("list")}${box("editor")}</div>`;
// Each view as it stands, and what's written into it. A part is only written again when what it says has changed, and never with
// your cursor in it or your hand on it.
const SHAPES = {
  rhino: [`<section class="rh-panel rh-work">${hole("call")}${MAP}${hole("facts", "rh-facts")}${hole("rigs", "rh-side")}</section>${hole("keys", "rh-keys")}${BELOW}`, {tools, call: (data, esc) => call(says(), esc), facts, rigs, keys, site, sums, list, editor}],
  aboard: [`<section class="rh-panel rh-work">${hole("call")}${MAP}${hole("facts", "rh-facts")}${hole("aboard", "rh-side rh-aboard")}</section>${BELOW}`, {tools, call: (data, esc) => call(says(), esc), facts, aboard, site, sums, list, editor}],
  waiting: [`${HERO("waiting")}${hole("ways", "rh-ways")}`, {waiting, ways}],
  sites: [`${FIND}<div class="rh-two-ways">${box("sites", "rh-scroll")}<div class="rh-detail"><section class="rh-panel rh-one">${hole("detail", "rh-head")}${MAP}${hole("siteSums", "rh-sums")}</section>${hole("report")}<div class="rh-two">${box("runsOf")}${box("takenOf")}</div>${box("siteDeposits")}</div></div>`, {find, chips, sites, detail, tools, siteSums, report, runsOf, takenOf, siteDeposits}],
  deposits: [`${FIND}${box("worked")}${box("marked")}`, {find, chips, worked, marked}],
  land: [`${HERO("land")}<div class="rh-two">${box("worlds")}${box("groundHere")}</div>`, {land, worlds, groundHere}],
};
let pressed = null;
function part(root, name, markup) {
  const node = root.querySelector(`[data-part="${name}"]`); if (!node || parts[name] === markup || node.contains(pressed)) return;
  if (node.contains(document.activeElement) && document.activeElement.matches("input, select, textarea")) return;
  const focus = node.contains(document.activeElement) ? document.activeElement : null, again = focus?.dataset.rhinoOp && `[data-rhino-op="${focus.dataset.rhinoOp}"]${focus.dataset.id ? `[data-id="${CSS.escape(focus.dataset.id)}"]` : ""}${focus.dataset.slot ? `[data-slot="${focus.dataset.slot}"]` : ""}`, top = node.scrollTop;
  parts[name] = markup; node.innerHTML = markup; node.scrollTop = top; if (again) node.querySelector(again)?.focus({preventScroll: true});
}

// The map and the keys are for the Rhino, and the run's summary for the ship after it; till then the page says what it's waiting for.
const shapeOf = (data) => view !== "map" ? view : data.in_rhino ? "rhino" : data.aboard ? "aboard" : "waiting";
export function renderRhino(data, ui) {
  const root = ui.byId("rhino-workspace"); if (!root) return;
  last = data || {}; lastUi = ui; root.classList.remove("loading-panel"); bind(root); if (last.site_map) grounds.set(String(last.site_map.id), last.site_map.map);
  if (selected !== null && !(last.deposits || []).some((row) => same(row.id, selected))) selected = null;
  if (reportOpen !== null && !(last.saved_sites || []).some((row) => same(row.id, reportOpen))) reportOpen = null;
  const shape = shapeOf(last), [markup, writes] = SHAPES[shape], esc = ui.escapeHtml;
  if (root.dataset.shape !== shape || !root.querySelector("[data-part]")) { root.dataset.shape = shape; root.innerHTML = `${TOP}${markup}`; parts = {}; scene = null; }
  for (const [name, write] of Object.entries({place, tabs, target, ...writes})) part(root, name, write(last, esc));
  live(root); drawGround(); ask(askedSite === null);
  stage.show(scene && root.querySelector(".holo-hero > .holo-view"), scene);
}

export function resetRhino() {
  selected = rigPicked = renaming = editing = chosenSite = askedSite = sitePicked = reportOpen = world = scene = null; filter = ""; view = "map"; parts = {}; drafts.clear(); left.clear(); grounds.clear(); subject = "";
  if (map) { map.zoom = 1; map.pan = map.site = null; map.whole = false; }
  const root = document.getElementById("rhino-workspace"); if (root) delete root.dataset.shape;
}

function bind(root) {
  if (root.dataset.bound) return; root.dataset.bound = "1";
  root.addEventListener("pointerdown", (event) => { pressed = event.target; });
  for (const done of ["pointerup", "pointercancel"]) window.addEventListener(done, () => { if (pressed) { pressed = null; setTimeout(() => { if (last && root.offsetParent) renderRhino(last, lastUi); }, 60); } });
  // The lists are picked from with the keyboard too.
  root.addEventListener("keydown", (event) => { if ((event.key === "Enter" || event.key === " ") && event.target.matches('[role="option"]')) { event.preventDefault(); event.target.click(); } });
}
setInterval(() => { const root = document.getElementById("rhino-workspace"); if (last && root?.offsetParent && !document.hidden) live(root); }, 1000);

// ---- What you press ------------------------------------------------------------------------------------------------------------------------------------------------------------------
const show = (selector) => lastUi.byId("rhino-workspace")?.querySelector(selector)?.scrollIntoView({block: "nearest"});
// What only the page itself answers to.
const OWN = {
  view: (d) => { view = d.view || "map"; },
  select: (d) => { selected = d.id; rigPicked = null; forget("deposit "); map?.pick("deposit", d.id); },
  rig_show: (d) => { rigPicked = same(rigPicked, d.slot) ? null : d.slot; selected = null; rigPicked === null ? map?.pick(null) : map?.pick("rig", d.slot); },
  map_view: () => { look.view = look.view === "above" ? "tilted" : "above"; keep(); },
  map_up: () => { look.up = look.up === "north" ? "heading" : "north"; keep(); },
  map_zoom: (d) => { map?.closer(d.step === "in" ? 1 / 1.4 : 1.4); },
  map_centre: (d) => { map?.recentre(d.all === "true" && rigsOut()); },
  site_pick: (d) => { chosenSite = d.id; renaming = sitePicked = null; },
  site_deposit: (d) => { sitePicked = same(sitePicked, d.id) ? null : Number(d.id) || d.id; },
  site_open: (d) => { chosenSite = d.id; filter = ""; view = "sites"; },
  site_rename_open: (d) => { renaming = same(renaming, d.id) ? null : d.id; forget("rename "); },
  sites_edit: (d) => { editing = d.id; editingIn = d.where || "all"; forget("deposit "); },
  sites_edit_done: () => { editing = null; forget("deposit "); },
  world_pick: (d) => { world = d.body; },
  filter_chip: (d) => {
    const name = String(d.name || "").toLowerCase(), all = filter.split(",").map((word) => word.trim()).filter(Boolean), rest = all.filter((word) => word.toLowerCase() !== name);
    filter = (rest.length === all.length ? [...all, d.name] : rest).join(", ");
  },
};
const keep = () => { try { localStorage.setItem("vc-rhino-map", JSON.stringify(look)); } catch { /* it's as you left it till the page is closed */ } };

export function handleRhinoClick(event, ui) {
  if (!event.target.closest?.('[data-page-name="rhino"]')) return false;
  const control = event.target.closest("[data-rhino-op]"); if (!control || control.disabled) return false;
  event.preventDefault(); pressed = null;
  const op = control.dataset.rhinoOp, data = {...control.dataset};
  if (OWN[op]) {
    OWN[op](data); if (op === "view" || op === "site_open") askedSite = null; renderRhino(last, ui); if (op === "site_pick") ask(true);
    if (op === "sites_edit") show(".rh-edit-row"); if (op === "site_pick") show(".rh-one");
    return true;
  }
  if (op === "site_report_save") {
    (async () => { try { const path = await window.pywebview?.api?.choose_folder?.(); if (path) send(ui, op, {id: data.id, system: data.system, body: data.body, path}); } catch (error) { console.warn("No folder picker", error); } })();
    return true;
  }
  // Its write-up opens under the site's name; the app writes it.
  if (op === "site_report") { reportOpen = same(reportOpen, data.id) ? null : data.id; renderRhino(last, ui); }
  if (data.confirmKey) {
    const id = data.confirmKey;
    if (confirming.key !== id || Date.now() > confirming.until) {
      confirming = {key: id, until: Date.now() + 4000}; renderRhino(last, ui); setTimeout(() => { if (confirming.key === id) renderRhino(last, lastUi); }, 4100); return true;
    }
    confirming = {key: "", until: 0};
  }
  const extra = Object.fromEntries(Object.entries(data).filter(([name]) => !["rhinoOp", "confirmKey", "draft"].includes(name)).map(([name, value]) => [name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), value]));
  send(ui, op, data.confirmKey ? {...extra, confirmed: true} : extra);
  return true;
}

export function handleRhinoSubmit(event, ui) {
  const form = event.target.closest?.("[data-rhino-form]"); if (!form || !ui.byId("rhino-workspace")?.contains(form)) return false;
  event.preventDefault(); const kind = form.dataset.rhinoForm; if (kind === "filter") return true;
  const values = {}; for (const field of form.elements) if (field.name) values[field.name] = field.value;
  if (kind === "site-save") send(ui, "site_save", {name: String(values.name || "").trim()});
  else if (kind === "site") { renaming = null; forget("rename "); send(ui, "site_rename", {id: form.dataset.id, ...values, system: form.dataset.system, body: form.dataset.body}); }
  else send(ui, "deposit_save", {id: form.dataset.id, ...values});
  document.activeElement?.blur?.(); if (kind === "site") renderRhino(last, ui);
  return true;
}

export function handleRhinoInput(event, ui) {
  const field = event.target; if (!field.closest?.("[data-rhino-form]") || !ui.byId("rhino-workspace")?.contains(field)) return false;
  if (field.dataset.draft) {
    drafts.set(field.dataset.draft, {value: field.value, over: under.get(field.dataset.draft) ?? ""});
    // The nearest one is there to set till you pick another; once you've begun on it, it stays.
    const form = field.closest('[data-rhino-form="deposit"]'); if (form && view === "map") selected = form.dataset.id;
    return true;
  }
  if (field.name !== "filter") return false;
  filter = field.value || ""; renderRhino(last, ui); return true;
}
