// Ship Biographies (5.8.7): the Ship Builder's BIOGRAPHY view. Every ship you've owned, its life from the
// journal: the odometer and two trip meters, time aboard, what it earned, the firsts made in it, its scars,
// the places it reached and a dated timeline. Ships sold or lost stay in the Hangar of Memories.
// The list comes from /api/data/ships, one ship's story from /api/data/ships-one?id=.

const n = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const whole = (value) => Math.round(n(value)).toLocaleString("en-GB");
const money = (value) => n(value) >= 1e9 ? `${(n(value) / 1e9).toFixed(2)}B` : n(value) >= 1e6 ? `${(n(value) / 1e6).toFixed(1)}M` : whole(value);
const day = (at) => at ? new Date(n(at) * 1000).toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric"}) : "";
const ly = (value) => n(value) >= 10 ? whole(value) : n(value).toFixed(1);
const jumps = (value) => `${whole(value)} jump${Math.round(n(value)) === 1 ? "" : "s"}`;
const aboard = (seconds) => n(seconds) >= 3600 ? `${whole(n(seconds) / 3600)} h` : `${Math.round(n(seconds) / 60)} min`;
const REFRESH_MS = 4000;
const GONE = {sold: "SOLD", lost: "LOST", unknown: "LEFT THE FLEET"};
const EARNED = [["exploration", "Exploration data"], ["exobiology", "Exobiology"], ["trade", "Trade"], ["mining", "Mining"],
  ["bounties", "Bounties"], ["bonds", "Combat bonds"], ["missions", "Missions"]];

let list = null;
let listJson = "";
let listAt = 0;
let stories = {};
let storyAt = {};
let selected = "";
let busy = new Set();

function get(ui, path, done) {
  if (busy.has(path)) return;
  busy.add(path);
  fetch(ui.apiUrl(path), {cache: "no-store"})
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null)
    .then((json) => { busy.delete(path); done(json); });
}

// Fetch what's older than a few seconds; redraw only when something changed.
export function biographyRefresh(ui, redraw, force = false) {
  const now = Date.now();
  if (force || now - listAt > REFRESH_MS) {
    listAt = now;
    get(ui, "/api/data/ships", (json) => {
      if (!json) return;
      const text = JSON.stringify(json);
      if (text === listJson) return;
      listJson = text;
      list = json;
      redraw();
    });
  }
  const id = shown();
  if (id && (force || now - (storyAt[id] || 0) > REFRESH_MS)) {
    storyAt[id] = now;
    get(ui, `/api/data/ships-one?id=${encodeURIComponent(id)}`, (json) => {
      if (!json) return;
      if (JSON.stringify(json) === JSON.stringify(stories[id])) return;
      stories[id] = json;
      redraw();
    });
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

function odometer(value, digits = 7) {
  const [int, frac] = n(value).toFixed(1).split(".");
  const padded = int.padStart(digits, "0");
  const lead = padded.length - int.length;
  return `<span class="sbio-odo" aria-label="${esc(whole(value))} light years">${[...padded].map((digit, index) =>
    `<i${index < lead ? ` class="lead"` : ""}>${digit}</i>`).join("")}<b class="dot" aria-hidden="true">.</b><i class="tenth">${frac}</i></span>`;
}

let esc = (value) => String(value ?? "");

function row(ship) {
  const status = ship.now ? "FLYING" : ship.gone ? (GONE[ship.gone] || "GONE") : "";
  return `<button type="button" class="mt-rail-item sbio-pick${ship.id === shown() ? " on" : ""}" data-ms-op="sbio_pick" data-id="${esc(ship.id)}">
    <b>${esc(ship.name || ship.type)}${status ? ` <em class="sbio-flag ${esc(ship.gone || "now")}">${status}</em>` : ""}</b>
    <small>${esc(ship.name ? ship.type : "")}${ship.name ? " · " : ""}${ly(ship.ly)} ly · ${jumps(ship.jumps)}</small></button>`;
}

function tiles(story) {
  const furthest = story.furthest || {};
  const heaviest = story.heaviest_landing || {};
  const hull = story.lowest_hull;
  const kills = story.kills || {};
  const items = [
    ["TIME ABOARD", aboard(story.seconds)],
    ["EARNED", `${money(story.earned_total)} CR`],
    ["FIRST DISCOVERIES", whole(story.firsts?.discovered)],
    ["FIRST MAPPED", whole(story.firsts?.mapped)],
    ["FIRST FOOTFALLS", whole(story.firsts?.footfalls)],
    ["KILLS", whole(story.kills_total), story.kills_total ? `${whole(kills.bounties)} bounties · ${whole(kills.bonds)} bonds · ${whole(kills.commanders)} commanders` : ""],
    ["REBUYS", whole(story.rebuys), story.rebuy_cost ? `${money(story.rebuy_cost)} CR paid` : ""],
    ["DOCKINGS", whole(story.docked)],
    ["LANDINGS", whole(story.landings)],
    ["FURTHEST FROM SOL", furthest.ly ? `${whole(furthest.ly)} ly` : "—", furthest.system || ""],
    ["HEAVIEST LANDING", heaviest.g ? `${n(heaviest.g).toFixed(2)} g` : "—", heaviest.body || ""],
    ["LOWEST HULL", hull ? `${Math.round(n(hull.value) * 100)}%` : "—", hull?.system || ""],
    ["FUEL SCOOPED", `${whole(story.fuel_scooped_t)} t`],
    ["REFINED", `${whole(story.mined_t)} t`],
    ["REFITS", whole(story.refits), story.engineered ? `${whole(story.engineered)} engineered` : ""],
  ];
  return `<div class="mt-tiles sbio-tiles">${items.map(([label, value, note]) => `<div class="mt-tile"><span>${label}</span><b>${esc(value)}</b>${
    note ? `<small>${esc(note)}</small>` : ""}</div>`).join("")}</div>`;
}

function earnings(story) {
  const earned = story.earned || {};
  const top = Math.max(1, ...EARNED.map(([key]) => n(earned[key])));
  const rows = EARNED.filter(([key]) => n(earned[key]) > 0);
  if (!rows.length) return `<p class="mt-dim">Nothing earned in her yet.</p>`;
  return `<table class="mt-table sbio-earned"><tbody>${rows.map(([key, label]) => `<tr><td>${label}</td><td class="num">${whole(earned[key])} CR</td>
    <td class="sbio-bar-cell"><span class="mt-bar"><i style="width:${(n(earned[key]) / top * 100).toFixed(1)}%"></i></span></td></tr>`).join("")}</tbody></table>`;
}

function scars(story) {
  const inter = story.interdictions || {};
  const rows = [["Interdictions escaped", whole(inter.escaped)], ["Interdictions submitted to", whole(inter.submitted)],
    ["Interdictions lost", whole(inter.lost)], ["Shields knocked down", whole(story.shields_lost)],
    ["Repairs paid", `${whole(story.repairs_cost)} CR`], ["Fuel bought", `${whole(story.fuel_bought_t)} t`],
    ["Boosted jumps (neutron, white dwarf, injection)", whole(story.boosted)], ["Carried by fleet carrier", `${ly(story.carried_ly)} ly`],
    ["Synthesis", whole(story.synthesis)], ["Transfers", whole(story.transfers)]];
  return `<table class="mt-table"><tbody>${rows.map(([label, value]) => `<tr><td>${label}</td><td class="num">${esc(value)}</td></tr>`).join("")}</tbody></table>`;
}

function trips(story) {
  return `<div class="sbio-trips">${["A", "B"].map((meter) => {
    const trip = story.trips?.[meter] || {};
    return `<div class="sbio-trip"><span>TRIP ${meter}</span>${odometer(trip.ly, 6)}
      <small>${jumps(trip.jumps)} · ${trip.since ? `since ${esc(day(trip.since))}` : "never reset"}</small>
      ${story.gone ? "" : `<button type="button" class="ghost" data-ms-op="sbio_trip" data-meter="${meter}">RESET</button>`}</div>`;
  }).join("")}</div>`;
}

function timeline(story) {
  const rows = story.timeline || [];
  if (!rows.length) return `<p class="mt-dim">Her timeline fills as she flies: bought, first jump, first discovery, milestones, landmarks, rebuys.</p>`;
  return `<ol class="sbio-timeline">${rows.map((entry) => `<li class="${esc(entry.kind)}"><time>${esc(day(entry.at))}</time><span>${esc(entry.text)}</span></li>`).join("")}</ol>`;
}

function hero(story, artFor) {
  const gone = story.gone;
  const bought = story.bought;
  const kicker = story.now ? "FLYING NOW" : gone ? `${GONE[gone.how] || "GONE"}${gone.at ? ` · ${day(gone.at)}` : ""}` : "IN YOUR FLEET";
  const names = story.names || [];
  const lines = [
    bought ? `Bought ${day(bought.at)}${bought.station || bought.system ? ` at ${bought.station || bought.system}` : ""}${bought.price ? `, ${whole(bought.price)} CR` : ""}`
      : story.first_seen ? `In your journals since ${day(story.first_seen)}` : "",
    gone?.how === "sold" && gone.price ? `Sold for ${whole(gone.price)} CR${gone.station ? ` at ${gone.station}` : ""}` : "",
    names.length > 1 ? `Names she's had: ${names.join(" → ")}` : "",
    story.ident ? `Ident ${story.ident}` : "",
  ].filter(Boolean);
  return `<header class="sbio-hero${gone ? " gone" : ""}">
    <div class="sb-hero-art">${artFor(story.ship)}</div>
    <div class="sb-hero-id"><p class="sb-kicker">${esc(kicker)}</p>
      <h2 class="sb-hull">${esc(names[names.length - 1] || story.type)}</h2>
      ${names.length ? `<p class="sbio-type">${esc(story.type)}</p>` : ""}
      ${lines.map((line) => `<p class="mt-dim">${esc(line)}</p>`).join("")}</div>
    <div class="sbio-odometer"><span>ODOMETER</span>${odometer(story.ly)}<small>light years · ${jumps(story.jumps)}</small></div>
  </header>`;
}

function landmarks(story) {
  const rows = Object.entries(story.landmarks || {});
  return rows.length ? `<ul class="mt-list">${rows.map(([name, at]) => `<li><b>${esc(name)}</b> · ${esc(day(at))}</li>`).join("")}</ul>` : "";
}

// The BIOGRAPHY view: the ships down the side, the picked one's story beside them.
export function biographyView(ui, escape, artFor, redraw) {
  esc = escape;
  biographyRefresh(ui, redraw);
  if (!list) return `<p class="mt-loading">Reading your ships' stories…</p>`;
  const rows = list.ships || [];
  const importing = list.importing?.running
    ? `<p class="mt-note">Reading your journals for your ships' stories (${whole(list.importing.done)} of ${whole(list.importing.total)})… the figures fill in when it's done.</p>` : "";
  if (!rows.length) return `${importing}<p class="mt-empty">No ships yet: each one's story starts the first time you fly it.</p>`;
  const kept = rows.filter((ship) => !ship.gone);
  const gone = rows.filter((ship) => ship.gone);
  const story = stories[shown()];
  return `${importing}<div class="sbio">
    <nav class="sbio-rail"><h4>YOUR FLEET <small>${kept.length}</small></h4>${kept.map(row).join("")}
      ${gone.length ? `<h4>HANGAR OF MEMORIES <small>${gone.length}</small></h4>${gone.map(row).join("")}` : ""}</nav>
    <div class="sbio-story">${story ? `${hero(story, artFor)}
      <section><h4>TRIP METERS</h4>${trips(story)}</section>
      <section><h4>HER LIFE IN FIGURES</h4>${tiles(story)}</section>
      <div class="sbio-cols"><section><h4>EARNED IN HER</h4>${earnings(story)}</section><section><h4>SCARS AND UPKEEP</h4>${scars(story)}</section></div>
      ${landmarks(story) ? `<section><h4>LANDMARKS REACHED</h4>${landmarks(story)}</section>` : ""}
      <section><h4>TIMELINE</h4>${timeline(story)}</section>` : `<p class="mt-loading">Opening her log…</p>`}</div></div>`;
}

// HANGAR's last shelf: ships sold or lost, each with its story a click away.
export function memoriesShelf(ui, escape, artFor, redraw) {
  esc = escape;
  biographyRefresh(ui, redraw);
  const gone = (list?.ships || []).filter((ship) => ship.gone);
  if (!gone.length) return "";
  return `<section><h4>HANGAR OF MEMORIES <small>${gone.length}</small></h4><div class="sb-bays">${gone.map((ship) => `<article class="sb-bay sbio-memory">
    <div class="sb-bay-art">${artFor(ship.symbol, "sb-bay-illustration")}<span class="sb-badge sbio-flag ${esc(ship.gone)}">${GONE[ship.gone] || "GONE"}</span></div>
    <h3>${esc(ship.name || ship.type)}</h3><p>${[ship.name ? ship.type : "", `${ly(ship.ly)} ly`, jumps(ship.jumps)].filter(Boolean).map(esc).join(" · ")}</p>
    <button type="button" class="ghost" data-ms-op="story" data-id="${esc(ship.id)}">HER STORY</button></article>`).join("")}</div></section>`;
}

export function biographyReset() {
  list = null; listJson = ""; listAt = 0; stories = {}; storyAt = {}; selected = "";
}
