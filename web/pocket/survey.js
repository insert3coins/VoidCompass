// Pocket Deck's Survey (6.0.1): the system you're in as the Survey overlay has it, on a big screen. The deck sends the overlay's own
// facts, what they say is the overlay's words (navigation_hud/says.js), and the hologram is the overlay's scene, drawn by the HUD's
// engine; both are loaded the first time it's shown. Here the world you're asked about is in the middle with all the life on it, and
// every other one is beside it. Nothing's counted instead of shown.
import {again, alarm, big, card, leftShip, list, look, put, tile, title, verdict, view} from "./screens.js";
import * as W from "./assets/holo/words.js";
import {colourOf, flag} from "./assets/holo/life-colours.js";
import {LOOKS} from "./assets/holo/world-looks.js";
const {credits, esc, known, num, plural, secured, sentence, starFamily, starTint, warmth} = W;

const byId = (id) => document.getElementById(id);
let says = null, engine = null, scene = null, coming = {}, last = null, resting = 0;
// A module that couldn't be had is asked for again the next time, not for ever after one bad moment on the network.
const load = (name, ask) => coming[name] ||= ask().then(again, (error) => { console.warn(`Pocket Deck: the survey's ${name} couldn't load`, error); setTimeout(() => { delete coming[name]; }, 15000); });
const wanted = () => load("words", () => import("./navigation_hud/says.js").then(async (made) => { says = {...made, ...await import("./navigation_hud/survey-says.js")}; }));

// ---- The pieces ---------------------------------------------------------------------------------------------------------------
const tint = (one) => LOOKS[one.look]?.tint || "#a68b76";
const orb = (one, more = "") => `<i class="globe${one.seen === false ? " told" : ""}${one.rings === true || one.rings?.length ? " ringed" : ""}${more}" data-star="${tint(one)}"></i>`;
const dot = (one) => `<i class="kind ${one.how}" data-star="${colourOf(`${one.name} - ${one.colour}`) || look().colour("muted")}"></i>`;
const marked = (shades) => shades.map((one) => `<u>${flag(one.flag)}${esc(one.name)}</u>`).join(" · ");
// One kind of life: what it is or could be, the colours it comes in with what your Codex still lacks of them, and what it pays.
function kin(one) {
  const may = one.species.length ? one.species.map((x) => x.colours.length ? `<span>${esc(x.name)}: ${marked(x.colours)}</span>` : `<span>${marked([x])}</span>`).join("") : one.colours.length ? `<span>${marked(one.colours)}</span>` : "";
  return `<li class="${one.dot.how}">${dot(one.dot)}<b>${flag(one.flag)}${esc(one.name)}${one.hue ? ` <small>${esc(one.hue)}</small>` : ""}</b><em>${esc(one.words)}</em><small>${esc(one.note)}</small>${may ? `<p>${may}</p>` : ""}</li>`;
}
const life = (world) => world && (world.kinds.length || world.also) ? `<ul class="life">${world.said ? `<li class="guess"><p>${esc(world.said)}</p></li>` : ""}${world.kinds.map(kin).join("")}${world.also ? `<li class="also"><p>${esc(world.also)}</p></li>` : ""}</ul>` : "";
const noted = (one) => one.notes.map((note) => `<i class="note">${esc(note)}</i>`).join("");
// A world on the list: which it is, what's there, how far out and what it could pay; and its life, but for the one in the middle.
const worldly = (one) => `<li class="${[one.on && "on", one.orb.seen === false && "told", one.rare && "rare"].filter(Boolean).join(" ")}"><div>${orb(one.orb)}<b>${esc(one.id)}</b><span>${flag(one.flag)}${esc(one.name)}</span><em>${one.upTo ? "<small>up to</small> " : ""}${esc(one.pay)}</em></div>
  <p>${[one.map && '<i class="todo">Map it</i>', one.times && `<i class="go">First footfall ×${one.times}</i>`, ...one.extra.map((x) => `<i>${esc(x)}</i>`), noted(one)].filter(Boolean).join("")}<small class="${one.far ? "far" : ""}">${esc(one.note)}</small></p>${one.on ? "" : life(one)}</li>`;
const chipped = (one) => `<li class="${[one.on && "on", one.orb.seen === false && "told", one.rare && "rare"].filter(Boolean).join(" ")}">${orb(one.orb, one.did ? " did" : "")}<b>${esc(one.id)}</b> ${flag(one.flag)}<span>${esc(one.name)}</span>${one.extra.length ? `<small>${esc(one.extra.join(", "))}</small>` : ""}${noted(one)}</li>`;
// The system in a row, as its worlds lie: which has life, which is worth mapping, which you've done.
const SIZE = [0, 13, 17, 22, 30];
function system(row) {
  const worlds = row?.worlds || [], k = Math.min(1, 22 / Math.max(1, worlds.length + (row?.left || 0)));
  return worlds.length || row?.left ? `<div class="system"><div>${worlds.map((one) => `<i class="globe${one.k === "star" ? " sun" : ""}${one.seen === false ? " told" : ""}${one.rings?.length ? " ringed" : ""}${one.on ? " now" : ""}${one.did ? " did" : one.life ? " life" : one.worth ? " worth" : ""}" data-star="${one.k === "star" ? starTint(one.star) : tint(one)}" data-h="${Math.max(9, (one.k === "star" ? 20 : SIZE[one.s] || 13) * Math.max(.6, k)).toFixed(1)}"></i>`).join("")}${'<i class="todo"></i>'.repeat(Math.min(60, row.left || 0))}</div><small>${esc(row.words)}</small></div>` : "";
}
// What the world's like, from its scan.
const like = (x) => [known(x.ls) ? `${num(x.ls)} Ls out` : "", known(x.g) ? `${num(x.g, 2)} g` : "", known(x.t) ? `${warmth(x.t)}°C` : "", sentence(x.air) || (x.land ? "No atmosphere" : ""), x.tf ? "Terraformable" : "", x.rings?.length ? "Ringed" : "", x.first ? "First found by you" : ""].filter(Boolean).map(esc).join(" &nbsp;·&nbsp; ");

// What else is there, on a world with no life to name: the signals, what mapping it would pay, and what you've noted.
const spoken = (name, parts) => parts.length ? `<div class="there"><small>${esc(name)}</small><p>${parts.map((one) => `<span>${one}</span>`).join("")}</p></div>` : "";
function there(x) {
  const count = (n, name) => n ? `<b>${num(n)}</b> ${name}` : "", signals = [count(x.bio_signals, "biology"), count(x.geo_signals, "geology"), count(x.mining_sites, "mining"), ...W.siteList(x.sites).map(([name, n]) => count(n, /^[GT]/.test(name) ? name : name.toLowerCase()))].filter(Boolean);
  return spoken(x.seen === false ? "Others report" : "Found there", signals) + (x.worth_mapping ? spoken("It pays", [x.scan_cr ? `<b>${credits(x.scan_cr)}</b> now` : "", `<b>${credits(x.map_value_cr)}</b> mapped`].filter(Boolean)) : "") + spoken("Noted", (x.notes || []).map(esc));
}

// ---- The screen ---------------------------------------------------------------------------------------------------------------
export function showSurvey(d) {
  const v = d.survey || {}, h = d.here || {}, facts = d.facts || {}, un = d.unsold || {}, all = v.bodies || [], own = all.filter((x) => x.seen !== false), going = W.worthwhile(own), sum = (key) => own.reduce((n, x) => n + (x[key] || 0), 0), star = h.star?.class || "";
  leftShip(); alarm(""); view("survey");
  const worth = going.reduce((n, x) => n + W.bodyWorth(x), 0), signals = sum("bio_signals"), geology = sum("geo_signals");
  put("vitals", tile({name: "Scanned", value: num(v.scanned || 0), unit: v.total ? `of ${num(v.total)}` : "bodies", bar: v.total ? v.scanned / v.total * 100 : null, note: v.total ? "" : "Honk to count them"})
    + tile({name: "Worth the trip", value: num(going.length), unit: going.length === 1 ? "world" : "worlds", note: worth ? `Up to ${credits(worth)} cr` : ""})
    + tile({name: "Biology", value: num(signals), unit: signals === 1 ? "signal" : "signals", note: [signals ? `On ${plural(own.filter((x) => x.bio_signals).length, "world")}` : "", geology ? `${num(geology)} geology` : ""].filter(Boolean).join(", ")})
    + tile({name: "Charts aboard", value: credits(un.carto || 0), unit: "cr", note: "Not sold yet"}) + tile({name: "Samples aboard", value: credits(un.bio || 0), unit: "cr", note: plural(un.samples || 0, "sample")}));
  around(facts, h, d.sites);
  if (!says) { wanted(); title(v.system || h.system || "This system", "", ""); put("read", ""); card("side-a", "Worth the trip", "", ""); verdict(W.surveySays(v)); return; }
  const m = says.say({size: "tall", window: {most: 9999}, system: {name: v.system, star_class: star}, state: {label: d.label, dynamics: {}}, moment: {key: "survey", page: "survey", world: true, facts: d, about: {}, ship: {}}}, Date.now());
  const worlds = m.list?.worlds || [], mine = worlds.find((x) => x.on), chips = (m.also || []).find((one) => one?.chips)?.chips || [], id = mine?.id ?? chips.find((x) => x.on)?.id, x = id === undefined ? null : all.find((one) => one.designation === id), row = (m.strips || []).find(([kind]) => kind === "system")?.[1], said = (m.strips || []).find(([kind]) => kind === "words")?.[1];
  title(x ? `${x.designation} · ${says.kindOf(x)}` : v.system || h.system || "This system", x ? like(x) : [h.star ? esc(h.star.label || h.star.class) : "", facts.population ? `<b>${credits(facts.population)}</b> people` : h.system ? "Uninhabited" : "", facts.population ? esc(secured(h.security)) : ""].filter(Boolean).join(" &nbsp;·&nbsp; "), system(row));
  // What the title says already isn't said again.
  const kind = x && says.kindOf(x), figure = m.big !== "words" ? big(m.label, m.figure, m.unit) : m.figure === kind ? "" : `<div class="near spoken"><small>${esc(m.label)}</small><strong>${esc(m.figure)}</strong></div>`, tags = m.facts.filter(([words, tone]) => tone || !/ Ls out$/.test(words));
  put("read", `${figure}${m.sub && m.sub !== kind ? `<p class="under">${esc(m.sub)}</p>` : ""}${tags.length ? `<ul class="facts">${tags.map(([words, tone]) => `<li class="${tone || ""}">${words}</li>`).join("")}</ul>` : ""}${life(mine) || (x ? there(x) : said ? spoken(said.name, said.parts || [said.words]) : "")}`);
  verdict({...m.call, small: ""});
  const bare = !m.list && !worlds.length && chips.length;
  card("side-a", bare ? "What's here" : m.list?.title || "Worth the trip", m.list?.side || "", `<div class="scroll">${worlds.length ? `<ol class="worlds">${worlds.map(worldly).join("")}</ol>` : m.list?.text ? `<p class="none">${esc(m.list.text)}</p>` : ""}${chips.length ? `${bare ? "" : "<h4>Also here</h4>"}<ul class="chips">${chips.map(chipped).join("")}</ul>` : ""}</div>`);
  play(m, star);
}
// Who lives here, and the sites others have found.
function around(facts, h, sites) {
  const groups = sites?.groups || [], factions = facts.factions || [];
  if (groups.length) card("side-b", "Sites others found", num(groups.reduce((n, g) => n + (g.sites || []).length, 0)), `<ul class="list">${groups.map((g) => `<li><span>${esc(g.body || "In space")}</span><b>${esc((g.sites || []).map((site) => site.name).join(", "))}</b></li>`).join("")}</ul>`);
  else if (factions.length) card("side-b", "Who's here", h.faction || "", list(factions.slice(0, 5).map((row) => [row.name, `${num(row.influence, 1)}%`])));
  else card("side-b", "", "", "");
}

// ---- The hologram ---------------------------------------------------------------------------------------------------------------
const REST_MS = 240000;
function play(m, star) {
  clearTimeout(resting); resting = 0;
  if (!engine) { load("hologram", () => Promise.all([import("./navigation_hud/scene.js"), import("./navigation_hud/moments.js")]).then(([made]) => { engine = made; })); return; }
  if (!scene) { scene = new engine.NavigationScene({deck: byId("view-scene"), alone: true}); scene.drawn = names; window.surveyScene = scene; }
  const {holograms, still, zoom, colour} = look(), palette = {...Object.fromEntries(["accent", "orange", "text", "bg", "green", "yellow", "red"].map((name) => [name, colour(name)])), hud: colour("accent"), state: colour("accent")};
  last = {stage: m.scene.stage, data: m.scene, form: m.scene.form || "", palette, mode: holograms ? "full" : "still", reduced: still, textScale: zoom, dynamics: {}, targetTone: star ? starTint(star) : "", targetFamily: starFamily(star)};
  scene.update({...last, visible: true});
}
// The names over what's in it.
function names(drawn) {
  const host = byId("view-names"), canvas = byId("view-scene"); if (canvas.hidden) return;
  host.setAttribute("viewBox", `0 0 ${canvas.clientWidth} ${canvas.clientHeight}`);
  put(host, drawn.labels().map(({x, y, text, tone}) => `<text class="over ${esc(tone)}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle">${esc(text)}</text>`).join(""));
}
// Another screen's up: it stops, and after a while it's let go altogether.
export function restSurvey() {
  if (!scene || resting) return; scene.update({...last, visible: false});
  resting = setTimeout(() => { resting = 0; scene.dispose(); scene = null; const canvas = byId("view-scene"); canvas.replaceWith(canvas.cloneNode()); }, REST_MS);
}
