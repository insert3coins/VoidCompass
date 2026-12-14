// Ship Biographies (5.8.7): the Ship Builder's BIOGRAPHY view. Every ship you've owned, its life from the
// journal: the odometer and two trip meters, time aboard, what it earned, the firsts made in it, its scars,
// the places it reached and a dated timeline. Ships sold or lost stay in the Hangar of Memories.
// The list comes from /api/data/ships, one ship's story from /api/data/ships-one?id=.
// 5.9.1 redo: a nameplate (her picture, who she is, the odometer and trip meters) over a strip of her headline
// figures, cards for the rest (only what she has done), and her timeline across the page. Every ship's story is
// fetched once in the background, so picking one shows it at once instead of emptying the page while it loads.

const n = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const whole = (value) => Math.round(n(value)).toLocaleString("en-GB");
const money = (value) => n(value) >= 1e9 ? `${(n(value) / 1e9).toFixed(2)}B` : n(value) >= 1e6 ? `${(n(value) / 1e6).toFixed(1)}M` : whole(value);
const day = (at) => at ? new Date(n(at) * 1000).toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric"}) : "";
const ly = (value) => n(value) >= 10 ? whole(value) : n(value).toFixed(1);
const jumps = (value) => `${whole(value)} jump${Math.round(n(value)) === 1 ? "" : "s"}`;
const aboard = (seconds) => n(seconds) >= 3600 ? `${whole(n(seconds) / 3600)} h` : n(seconds) >= 60 ? `${Math.round(n(seconds) / 60)} min` : n(seconds) ? "<1 min" : "0 h";
const REFRESH_MS = 4000;
const GONE = {sold: "SOLD", lost: "LOST", unknown: "LEFT THE FLEET"};
const EARNED = [["exploration", "Exploration data"], ["exobiology", "Exobiology"], ["trade", "Trade"], ["mining", "Mining"],
  ["bounties", "Bounties"], ["bonds", "Combat bonds"], ["missions", "Missions"]];
const SPANS = [[365.25 * 86400, "year"], [30.44 * 86400, "month"], [7 * 86400, "week"], [86400, "day"], [3600, "hour"], [60, "minute"]];

let list = null;
let listJson = "";
let listAt = 0;
let stories = {};
let storyAt = {};
let rowSeen = {};
let queue = [];
let prefetching = false;
let reading = false;
let selected = "";
let busy = new Set();
let generation = 0;
let kit = {};

// A redraw between a button's press and its release would lose the click (the deck holds its own redraws the
// same way): one that comes then waits for the release.
let held = false;
let waiting = null;
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", (event) => { held = Boolean(event.target.closest?.(".sb-page button")); }, true);
  const release = () => {
    held = false;
    const redraw = waiting;
    waiting = null;
    if (redraw) setTimeout(redraw, 0);
  };
  document.addEventListener("pointerup", release, true);
  document.addEventListener("pointercancel", release, true);
  window.addEventListener("blur", release);
}
const later = (redraw) => { if (held) waiting = redraw; else redraw(); };

function get(ui, path, done) {
  if (busy.has(path)) return false;
  const asked = generation;
  busy.add(path);
  fetch(ui.apiUrl(path), {cache: "no-store"})
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null)
    .then((json) => {
      // An answer from before a reset (another commander's ships) is dropped.
      if (asked !== generation) return;
      busy.delete(path);
      done(json);
    });
  return true;
}

const storyPath = (id) => `/api/data/ships-one?id=${encodeURIComponent(id)}`;

function take(id, json, redraw) {
  if (!json) return;
  const changed = JSON.stringify(json) !== JSON.stringify(stories[id]);
  stories[id] = json;
  if (changed && id === shown()) later(redraw);
}

// The other ships' stories, one at a time in the background: each is there before it's picked.
function prefetch(ui, redraw) {
  if (prefetching) return;
  const id = queue.find((key) => !busy.has(storyPath(key)));
  if (!id) return;
  queue = queue.filter((key) => key !== id);
  prefetching = true;
  storyAt[id] = Date.now();
  get(ui, storyPath(id), (json) => {
    prefetching = false;
    take(id, json, redraw);
    prefetch(ui, redraw);
  });
}

// Fetch what's older than a few seconds; redraw only when something changed.
export function biographyRefresh(ui, redraw, force = false) {
  const now = Date.now();
  if (force || now - listAt > REFRESH_MS) {
    listAt = now;
    get(ui, "/api/data/ships", (json) => {
      if (!json) return;
      const text = JSON.stringify(json);
      const changed = text !== listJson;
      if (changed) { listJson = text; list = json; }
      // A ship whose line changed (or that's new) has her story read again, in the background (the one on show
      // is read every few seconds anyway).
      for (const row of json.ships || []) {
        const line = JSON.stringify(row);
        if (rowSeen[row.id] === line) continue;
        rowSeen[row.id] = line;
        if (row.id !== shown() && !queue.includes(row.id)) queue.push(row.id);
      }
      if (reading) prefetch(ui, redraw);
      if (changed) later(redraw);
    });
  }
  const id = shown();
  if (id && (force || now - (storyAt[id] || 0) > REFRESH_MS)) {
    storyAt[id] = now;
    queue = queue.filter((key) => key !== id);
    get(ui, storyPath(id), (json) => take(id, json, redraw));
  }
}

export function biographySelect(id) {
  if (id) selected = String(id);
}

// The ship on show: the one picked, else the one you're flying, else the first.
function shown() {
  const rows = list?.ships || [];
  if (selected && rows.some((row) => row.id === selected)) return selected;
  if (selected && !list) return selected;
  return (rows.find((row) => row.now) || rows[0])?.id || "";
}

export async function biographyClick(action, dataset, ui, redraw) {
  if (action === "sbio_pick") { selected = String(dataset.id || ""); biographyRefresh(ui, redraw, true); return; }
  if (action !== "sbio_trip") return;
  const id = shown();
  if (!window.confirm(`Reset trip meter ${dataset.meter}?`)) return;
  try {
    await fetch(ui.apiUrl("/api/command"), {
      method: "POST", cache: "no-store", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({action: "workspace", page: "ships", operation: "trip_reset", id, meter: dataset.meter}),
    });
  } catch { /* the next refresh shows whether it took */ }
  biographyRefresh(ui, redraw, true);
}

let esc = (value) => String(value ?? "");

function odometer(value, digits = 7) {
  const [int, frac] = n(value).toFixed(1).split(".");
  const padded = int.padStart(digits, "0");
  const lead = padded.length - int.length;
  return `<span class="sbio-odo" aria-label="${esc(whole(value))} light years">${[...padded].map((digit, index) =>
    `<i${index < lead ? ` class="lead"` : ""}>${digit}</i>`).join("")}<b class="dot" aria-hidden="true">.</b><i class="tenth">${frac}</i></span>`;
}

// "3 months", "2 years": how long between two moments, in the largest unit that fits.
function span(from, to) {
  const seconds = Math.max(0, n(to) - n(from));
  for (const [size, word] of SPANS) {
    const count = Math.floor(seconds / size);
    if (count >= 1) return `${count} ${word}${count === 1 ? "" : "s"}`;
  }
  return "under a minute";
}

function pick(ship) {
  const on = ship.id === shown();
  const status = ship.now ? "FLYING" : ship.gone ? (GONE[ship.gone] || "GONE") : "";
  return `<button type="button" class="mt-rail-item sbio-pick${on ? " on" : ""}${ship.gone ? " gone" : ""}" data-ms-op="sbio_pick" data-id="${esc(ship.id)}"${on ? ` aria-current="true"` : ""}>
    <span class="sbio-pick-art">${kit.artFor?.(ship.symbol, "sbio-pick-illustration") || ""}</span>
    <span class="sbio-pick-text"><b>${esc(ship.name || ship.type)}${status ? ` <em class="sbio-flag ${esc(ship.gone || "now")}">${status}</em>` : ""}</b>
    <small>${esc(ship.name ? ship.type : "")}${ship.name ? " · " : ""}${ly(ship.ly)} ly · ${jumps(ship.jumps)}</small></span></button>`;
}

// A ship's line from the list, drawn as her nameplate while her full story is still on its way.
function sketch(row) {
  return {id: row.id, ship: row.symbol, type: row.type, names: row.name ? [row.name] : [], ident: row.ident, ly: row.ly, jumps: row.jumps,
    now: row.now, gone: row.gone ? {how: row.gone} : null, first_seen: row.since, sketch: true};
}

function trips(story) {
  return `<div class="sbio-trips"><h4>TRIP METERS</h4>${["A", "B"].map((meter) => {
    const trip = story.trips?.[meter] || {};
    return `<div class="sbio-trip"><span>TRIP ${meter}</span>${odometer(trip.ly, 6)}
      <small>${jumps(trip.jumps)} · ${trip.since ? `since ${esc(day(trip.since))}` : "never reset"}</small>
      ${story.gone || story.sketch ? "" : `<button type="button" class="ghost" data-ms-op="sbio_trip" data-meter="${meter}">RESET</button>`}</div>`;
  }).join("")}</div>`;
}

function readouts(story) {
  const kills = story.kills || {};
  const firsts = story.firsts || {};
  const furthest = story.furthest || {};
  const earned = EARNED.filter(([key]) => n(story.earned?.[key]) > 0).sort(([a], [b]) => n(story.earned[b]) - n(story.earned[a]));
  const parts = (...items) => items.filter(([count]) => n(count) > 0).map(([count, word]) => `${whole(count)} ${word}`).join(" · ");
  const cell = (label, value, sub, empty) => `<div class="sb-readout${empty ? " none" : ""}"><span>${label}</span><b>${value}</b>${
    sub ? `<small title="${esc(sub)}">${esc(sub)}</small>` : ""}</div>`;
  const days = n(story.seconds) / 86400;
  return `<div class="sb-readouts sbio-readouts">
    ${cell("TIME ABOARD", aboard(story.seconds), days >= 2 ? `about ${whole(days)} days` : "", !n(story.seconds))}
    ${cell("EARNED", `${money(story.earned_total)}<small> CR</small>`, earned.length ? `${earned.length > 1 ? "mostly" : "all"} ${earned[0][1].toLowerCase()}` : "", !n(story.earned_total))}
    ${cell("FIRST DISCOVERIES", whole(firsts.discovered), parts([firsts.mapped, "mapped"], [firsts.footfalls, firsts.footfalls === 1 ? "footfall" : "footfalls"]), !n(firsts.discovered))}
    ${cell("FURTHEST FROM SOL", furthest.ly ? `${whole(furthest.ly)}<small> ly</small>` : "—", furthest.system || "", !furthest.ly)}
    ${cell("DOCKINGS", whole(story.docked), "", !n(story.docked))}
    ${cell("LANDINGS", whole(story.landings), "", !n(story.landings))}
    ${cell("KILLS", whole(story.kills_total), parts([kills.bounties, kills.bounties === 1 ? "bounty" : "bounties"], [kills.bonds, kills.bonds === 1 ? "bond" : "bonds"],
      [kills.commanders, kills.commanders === 1 ? "commander" : "commanders"]), !n(story.kills_total))}
    ${cell("REBUYS", whole(story.rebuys), story.rebuy_cost ? `${money(story.rebuy_cost)} CR paid` : "", !n(story.rebuys))}</div>`;
}

function hero(story) {
  const gone = story.gone;
  const bought = story.bought;
  const names = story.names || [];
  const hull = kit.hull?.(story.ship);
  const status = story.now ? "FLYING NOW" : gone ? `${GONE[gone.how] || "GONE"}${gone.at ? ` · ${day(gone.at)}` : ""}` : "IN YOUR FLEET";
  const kicker = [status, hull?.maker, hull?.pad ? `${hull.pad} landing pad` : ""].filter(Boolean).join(" · ");
  const since = bought?.at || story.first_seen;
  const lines = [
    bought ? `Bought ${day(bought.at)}${bought.station || bought.system ? ` at ${bought.station || bought.system}` : ""}${bought.price ? ` for ${whole(bought.price)} CR` : ""}`
      : story.first_seen ? `In your journals since ${day(story.first_seen)}` : "",
    gone?.how === "sold" && gone.price ? `Sold for ${whole(gone.price)} CR${gone.station ? ` at ${gone.station}` : ""}` : "",
    names.length > 1 ? `Names she's had: ${names.join(" → ")}` : "",
    since && !story.sketch ? `Yours for ${span(since, gone?.at || Date.now() / 1000)}${bought ? "" : " at least"}` : "",
  ].filter(Boolean);
  const badge = story.now ? `<span class="sb-badge sbio-flag now">FLYING</span>` : gone ? `<span class="sb-badge sbio-flag ${esc(gone.how)}">${GONE[gone.how] || "GONE"}</span>` : "";
  const picture = kit.artFor?.(story.ship, "sbio-art-illustration") || `<span class="sbio-art-none">${esc(story.type)}</span>`;
  return `<header class="sb-hero sbio-hero${gone ? " gone" : ""}">
    <div class="sbio-art">${picture}${badge}</div>
    <div class="sbio-id"><p class="sb-kicker">${esc(kicker.toUpperCase())}</p>
      <h2 class="sb-hull">${esc(names[names.length - 1] || story.type)}</h2>
      <p class="sbio-type">${names.length ? esc(story.type) : ""}${story.ident ? `<span>Ident ${esc(story.ident)}</span>` : ""}</p>
      ${lines.length ? `<ul class="sbio-lines">${lines.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>` : ""}
      ${!gone && kit.outfit?.(story.id) ? `<div class="sbio-acts"><button type="button" class="ghost" data-ms-op="open_ship" data-id="${esc(story.id)}">OUTFIT HER</button></div>` : ""}</div>
    <div class="sbio-meters"><div class="sbio-odometer"><span>ODOMETER</span>${odometer(story.ly)}<small>light years · ${jumps(story.jumps)}${
      story.boosted ? ` · ${whole(story.boosted)} boosted` : ""}</small></div>${trips(story)}</div>
    ${story.sketch ? "" : readouts(story)}
  </header>`;
}

// One card's rows: [label, value, note]; a row with nothing to say is left out.
function facts(rows) {
  const kept = rows.filter(([, value]) => value);
  return kept.length ? `<dl class="sbio-facts">${kept.map(([label, value, note]) => `<div class="sbio-fact"><dt>${esc(label)}</dt><dd>${esc(value)}</dd>${
    note ? `<small>${esc(note)}</small>` : ""}</div>`).join("")}</dl>` : "";
}

function cards(story) {
  const earned = story.earned || {};
  const total = n(story.earned_total);
  const inter = story.interdictions || {};
  const heaviest = story.heaviest_landing || {};
  const hull = story.lowest_hull;
  const count = (value, unit = "") => n(value) > 0 ? `${whole(value)}${unit}` : "";
  const made = EARNED.filter(([key]) => n(earned[key]) > 0).sort(([a], [b]) => n(earned[b]) - n(earned[a]));
  const share = (value) => total ? n(value) / total * 100 : 0;
  const percent = (value) => { const part = share(value); return part < 1 ? "<1" : part > 99 && part < 100 ? ">99" : Math.round(part); };
  const out = [];
  if (made.length) {
    out.push(`<section class="sbio-card earned"><header><h4>EARNED IN HER</h4><b>${money(total)} CR</b></header><dl class="sbio-facts">${made.map(([key, label]) =>
      `<div class="sbio-fact"><dt>${label}</dt><dd>${whole(earned[key])} CR</dd><span class="sbio-share"><span class="mt-bar"><i style="width:${share(earned[key]).toFixed(1)}%"></i></span>
        <em>${percent(earned[key])}%</em></span></div>`).join("")}</dl></section>`);
  }
  const landmarks = Object.entries(story.landmarks || {}).sort(([, a], [, b]) => n(a) - n(b));
  const places = facts([
    ["Heaviest landing", heaviest.g ? `${n(heaviest.g).toFixed(2)} g` : "", heaviest.body || ""],
    ["Carried by fleet carrier", n(story.carried_ly) >= 0.1 ? `${ly(story.carried_ly)} ly` : ""],
  ]);
  if (landmarks.length || places) {
    out.push(`<section class="sbio-card places"><header><h4>FAR PLACES</h4></header>${landmarks.length ? `<h5>LANDMARKS REACHED</h5>${facts(landmarks.map(([name, at]) =>
      [name, day(at) || "reached"]))}` : ""}${places}</section>`);
  }
  const scars = facts([
    ["Interdictions escaped", count(inter.escaped)], ["Submitted to interdiction", count(inter.submitted)], ["Interdictions lost", count(inter.lost)],
    ["Shields knocked down", count(story.shields_lost)],
    ["Lowest hull", hull ? `${Math.round(n(hull.value) * 100)}%` : "", hull?.system ? `at ${hull.system}` : ""],
    ["Repairs paid", count(story.repairs_cost, " CR")],
  ]);
  if (scars) out.push(`<section class="sbio-card scars"><header><h4>SCARS</h4></header>${scars}</section>`);
  const upkeep = facts([
    ["Fuel scooped", n(story.fuel_scooped_t) >= 1 ? `${whole(story.fuel_scooped_t)} t` : ""], ["Fuel bought", n(story.fuel_bought_t) >= 1 ? `${whole(story.fuel_bought_t)} t` : ""],
    ["Refined", count(story.mined_t, " t"), "mined and refined in her"], ["Refits", count(story.refits), "modules bought for her"],
    ["Engineering rolls", count(story.engineered)], ["Synthesis", count(story.synthesis)], ["Transfers", count(story.transfers), "shipped to you between stations"],
  ]);
  if (upkeep) out.push(`<section class="sbio-card upkeep"><header><h4>UPKEEP</h4></header>${upkeep}</section>`);
  if (!out.length) {
    const words = story.gone ? `She left the fleet before her story got going: ${aboard(story.seconds)} aboard.`
      : `Her story has barely begun: ${aboard(story.seconds)} aboard so far. Fly her and it fills in: jumps, earnings, firsts and scars.`;
    return `<div class="sbio-cards n1"><section class="sbio-card quiet"><p>${esc(words)}</p></section></div>`;
  }
  return `<div class="sbio-cards n${out.length}">${out.join("")}</div>`;
}

function logbook(story) {
  const rows = story.timeline || [];
  if (!rows.length) {
    return `<section class="sbio-logbook"><header><h4>TIMELINE</h4></header>
      <p class="mt-dim">Her timeline fills as she flies: bought, first jump, first discovery, milestones, landmarks, rebuys.</p></section>`;
  }
  const first = rows[rows.length - 1]?.at;
  // Columns that all have entries (four entries balance into two columns of two, not three with one empty).
  let cols = Math.min(3, rows.length);
  while (cols > 1 && Math.ceil(rows.length / cols) * (cols - 1) >= rows.length) cols -= 1;
  return `<section class="sbio-logbook"><header><h4>TIMELINE <small>${rows.length}</small></h4>${first ? `<span>${esc(day(first))} → ${
    story.gone?.at ? esc(day(story.gone.at)) : "today"}</span>` : ""}</header>
    <ol class="sbio-timeline" style="--cols:${cols}">${rows.map((entry) => `<li class="${esc(entry.kind)}"><time>${esc(day(entry.at))}</time><span>${esc(entry.text)}</span></li>`).join("")}</ol></section>`;
}

// The BIOGRAPHY view: the ships down the side, the picked one's story beside them. `more` is the builder's
// knowledge of the hulls: {hull(symbol) → {maker, pad}, outfit(id) → whether OUTFITTING can open that ship}.
export function biographyView(ui, escape, artFor, redraw, more = {}) {
  esc = escape;
  kit = {artFor, ...more};
  reading = true;
  biographyRefresh(ui, redraw);
  prefetch(ui, redraw);
  if (!list) return `<p class="mt-loading">Reading your ships' stories…</p>`;
  const rows = list.ships || [];
  const importing = list.importing?.running
    ? `<p class="mt-note">Reading your journals for your ships' stories (${whole(list.importing.done)} of ${whole(list.importing.total)})… the figures fill in when it's done.</p>` : "";
  if (!rows.length) return `${importing}<p class="mt-empty">No ships yet: each one's story starts the first time you fly it.</p>`;
  const kept = rows.filter((ship) => !ship.gone);
  const gone = rows.filter((ship) => ship.gone);
  const id = shown();
  const row = rows.find((ship) => ship.id === id);
  const story = stories[id] || (row ? sketch(row) : null);
  return `${importing}<div class="sbio">
    <nav class="sbio-rail" aria-label="Your ships"><h4>YOUR FLEET <small>${kept.length}</small></h4>${kept.map(pick).join("")}
      ${gone.length ? `<h4>HANGAR OF MEMORIES <small>${gone.length}</small></h4>${gone.map(pick).join("")}` : ""}</nav>
    <div class="sbio-story${story?.sketch ? " sketch" : ""}">${!story ? `<p class="mt-loading">Opening her log…</p>`
      : story.sketch ? `${hero(story)}<p class="mt-loading">Opening her log…</p>` : `${hero(story)}${cards(story)}${logbook(story)}`}</div></div>`;
}

// HANGAR's last shelf: ships sold or lost, each with its story a click away.
export function memoriesShelf(ui, escape, artFor, redraw) {
  esc = escape;
  reading = false;
  biographyRefresh(ui, redraw);
  const gone = (list?.ships || []).filter((ship) => ship.gone);
  if (!gone.length) return "";
  return `<section><h4>HANGAR OF MEMORIES <small>${gone.length}</small></h4><div class="sb-bays">${gone.map((ship) => `<article class="sb-bay sbio-memory">
    <div class="sb-bay-art">${artFor(ship.symbol, "sb-bay-illustration")}<span class="sb-badge sbio-flag ${esc(ship.gone)}">${GONE[ship.gone] || "GONE"}</span></div>
    <h3>${esc(ship.name || ship.type)}</h3><p>${[ship.name ? ship.type : "", `${ly(ship.ly)} ly`, jumps(ship.jumps)].filter(Boolean).map(esc).join(" · ")}</p>
    <button type="button" class="ghost" data-ms-op="story" data-id="${esc(ship.id)}">HER STORY</button></article>`).join("")}</div></section>`;
}

export function biographyReset() {
  generation += 1;
  list = null; listJson = ""; listAt = 0; stories = {}; storyAt = {}; rowSeen = {}; queue = []; prefetching = false; selected = ""; waiting = null;
  busy = new Set();
}
