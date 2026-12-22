// The top of a page that opens on one of the Navigation HUD's moments (6.0.3): its hologram, the number that matters and the
// line that says what to do. The facts are the overlays' own (dashboard_hud_moments_mixin._page_moment) and so are the words
// (navigation_hud/says.js), loaded with the first page that needs them: a page never puts it another way.
import {HoloStage} from "./holo-stage.js";
import {colourOf, flag} from "/assets/holo/life-colours.js";
import {esc} from "/assets/holo/words.js";
import {LOOKS} from "/assets/holo/world-looks.js";

const RETRY_MS = 15000;
let made = null, coming = null;
const waiting = new Set();
const again = () => { const asked = [...waiting]; waiting.clear(); for (const one of asked) one(); };
function load() {
  coming ||= Promise.all([import("/navigation_hud/says.js"), import("/navigation_hud/survey-says.js")]).then(([says, survey]) => { made = {...says, ...survey}; again(); }, (error) => {
    console.warn("Void Compass: the overlays' words couldn't be loaded", error);
    setTimeout(() => { coming = null; again(); }, RETRY_MS);
  });
}
// The words themselves, or null till they're here (`ready` is called then).
export function words(ready) {
  if (made) return made;
  waiting.add(ready); load();
  return null;
}
// What the HUD would say of one moment of `page` (its label, the system it's about and its star): {label, figure, call, strips, scene, ...}.
export const saying = (page, one) => made.say({size: "tall", window: {most: 9999}, system: {name: page.system, star_class: page.star}, state: {label: page.label, dynamics: {}},
  moment: {page: one.key, about: {}, ship: {}, ...one}}, Date.now());

// ---- Written out -------------------------------------------------------------------------------------------------------------
const MOOD = {go: "go", act: "act", stop: "stop", warm: "act"};
// A kind of life in its own colour: an open dot while it's only likely, full once it's certain. And a world, as its scan has it.
export const kindDot = (one) => `<i class="mh-kind ${esc(one?.how || "")}" style="--tint:${colourOf(`${one?.name} - ${one?.colour}`) || "var(--muted)"}"></i>`;
export const orb = (one) => `<i class="mh-orb${one.seen === false ? " told" : ""}${one.rings?.length ? " ringed" : ""}" style="--tint:${LOOKS[one.look]?.tint || "#a68b76"}"></i>`;
const lifeOf = (items) => `<ul>${items.map((one) => `<li class="${esc(one.dot?.how || "")}">${kindDot(one.dot)}${flag(one.flag)}<b>${esc(one.full)}</b>${one.words ? `<em>${esc(one.words)}</em>` : ""}</li>`).join("")}</ul>`;
const bar = (one) => `<i class="mh-bar ${esc(one.fill || "")}"><b style="width:${Math.max(0, Math.min(100, Number(one.v) || 0)).toFixed(1)}%"></b></i>`;
const row = (name, body, cls = "") => `<div class="mh-row ${cls}"><small>${esc(name)}</small>${body}</div>`;
// The HUD's second line of rows. The system itself is what the hologram shows, and a route is the deck's top bar's.
const ROWS = {
  life: (one) => row(one.name, lifeOf(one.items), "life"),
  words: (one) => row(one.name, `<p>${one.parts ? one.parts.map((part) => `<span>${part}</span>`).join("") : one.words}</p>`),
  steps: (one) => row(one.name, `<p><i class="mh-steps">${Array.from({length: Number(one.of) || 0}, (_, i) => `<i class="${i < one.done ? "done" : ""}"></i>`).join("")}</i>${/ of /.test(one.words || "") ? "" : `<span><b>${Number(one.done) || 0}</b> of ${Number(one.of) || 0}</span>`}${one.words ? `<span>${one.words}</span>` : ""}</p>`),
  bar: (one) => row(one.name, `${bar(one)}<p><b>${esc(one.words)}</b>${one.note ? ` <span>${esc(one.note)}</span>` : ""}</p>`, "level"),
  two: (all) => `<div class="mh-two">${all.map((one) => row(one.name, `${bar(one)}<p><b>${esc(one.words)}</b></p>`, "level")).join("")}</div>`,
};
function written(said, {title, aside, extra}) {
  const facts = [said.sub ? [`${flag(said.flag)}${esc(said.sub)}`, ""] : null, ...(said.facts || [])].filter(Boolean), call = said.call;
  return `<header><h4>${esc(title)}</h4>${aside ? `<span>${esc(aside)}</span>` : ""}</header>
    <div class="holo-figure ${MOOD[said.figureMood] || ""}"><small>${esc(said.label)}</small><strong${said.big === "words" ? ' class="words"' : ""}>${esc(said.figure)}${said.unit ? `<u>${esc(said.unit)}</u>` : ""}</strong></div>
    ${facts.length ? `<ul class="mh-facts">${facts.map(([words, tone]) => `<li class="${MOOD[tone] || tone || ""}">${words}</li>`).join("")}</ul>` : ""}
    ${call?.words ? `<div class="holo-call ${MOOD[call.mood] || ""}"><b>${esc(call.words)}</b><span>${esc(call.note || "")}</span></div>` : ""}
    ${(said.strips || []).map(([name, one]) => ROWS[name]?.(one) || "").join("")}${extra || ""}`;
}

// One of these to a page: its place is written once and filled in, so the hologram turns on while the words beside it change.
export class MomentHero {
  constructor() { this.stage = new HoloStage(); this.drawn = ""; }
  // `host` is its place on the page as it stands, and `said` from saying(): null takes it off, and with undefined its place is
  // kept while the words are on their way.
  draw(host, said, {title = "", aside = "", extra = ""} = {}) {
    if (!host || said === null) { if (host?.firstElementChild) host.replaceChildren(); this.drawn = ""; this.stage.show(null); return; }
    if (!host.querySelector(":scope > .holo-hero")) { host.innerHTML = '<section class="mn-panel holo-hero mh"><div class="holo-view"></div><div class="holo-said"></div></section>'; this.drawn = ""; }
    if (!said) return;
    const markup = written(said, {title, aside, extra}), text = host.querySelector(".holo-said");
    if (markup !== this.drawn) { this.drawn = markup; text.innerHTML = markup; }
    this.stage.show(host.querySelector(".holo-view"), {...said.scene, stage: said.scene.stage || said.key});
  }
}
