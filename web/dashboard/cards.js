// Discovery Cards (5.8.8): the binder. Each set is a page of numbered slots (the cards you have, painted; the
// ones you haven't, a shadow of them) under the set's own lore and how far through each rarity you are; beside
// it one card at a time, painted whole as it's saved, that turns over to its codex entry and tilts to the
// pointer, its holo foil following (all still with reduced motion). Above: the newest pulls. Below the card:
// gifts from other commanders. The binder comes from /api/data/cards when its revision moves, one card from
// /api/data/cards-one?id=, and the galaxy's regions (the Regions set's pictures) once from /api/data/cards-regions.
// Real pictures (a Codex picture, your own screenshot) come from /api/data/cards-picture?key=; one that isn't
// here yet is asked for once, and the painting shows till it comes. ENLARGE (or a click on the card) shows it as
// big as the window allows, painted sharper for it.

import {CARD_H, asHex, gameDay, paintArt, paintBack, paintCard, themeColours} from "./cards-art.js";

const FILTERS = [["all", "ALL"], ["owned", "OWNED"], ["missing", "MISSING"], ["new", "NEW"]];
const NOTICES = [["all", "EVERY CARD"], ["rare", "RARE AND UP"], ["off", "OFF"]];
const PICTURES = [["codex", "CODEX PICTURE", "Canonn's Codex picture first (life and phenomena), else your own screenshot"],
  ["yours", "YOUR PICTURE", "Your own screenshot from where you found it first, else the Codex picture"],
  ["painted", "PAINTED", "The painted art only: no pictures fetched"]];
const ORDER = {codex: ["codex", "yours"], yours: ["yours", "codex"], painted: []};
const TIER_NAMES = {common: "Common", uncommon: "Uncommon", rare: "Rare", epic: "Epic", legendary: "Legendary"};
const number = (value) => `#${String(value || 0).padStart(3, "0")}`;
const whole = (value) => Math.round(Number(value) || 0).toLocaleString("en-GB");
function credits(value) {
  const n = Number(value) || 0;
  if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B CR`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M CR`;
  return `${whole(n)} CR`;
}

// Each set's mark, 16 x 16, in the text's own colour.
const EMBLEMS = {
  stars: '<path fill="currentColor" d="M8 1l1.6 5.4L15 8l-5.4 1.6L8 15l-1.6-5.4L1 8l5.4-1.6z"/>',
  worlds: '<g fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="8" cy="8" r="6"/><ellipse cx="8" cy="8" rx="2.6" ry="6"/><path d="M2 8h12"/></g>',
  rings: '<circle cx="8" cy="8" r="3.2" fill="currentColor"/><ellipse cx="8" cy="8" rx="7" ry="2.4" fill="none" stroke="currentColor" stroke-width="1.3" transform="rotate(-20 8 8)"/>',
  life: '<g fill="currentColor"><path d="M7.4 15V7h1.2v8z"/><path d="M8 10C4.5 10 2.2 7.8 2 4c3.6.2 5.8 2.4 6 6z"/><path d="M8 7.6c.2-3.5 2.3-5.4 6-5.6-.2 3.6-2.4 5.5-6 5.6z"/></g>',
  phenomena: '<path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M8.6 8.2a.9.9 0 1 1-1-1.2 2.4 2.4 0 0 1 2.9 2.6 3.9 3.9 0 0 1-4.8 2.6A5.4 5.4 0 0 1 3 5.6 6.8 6.8 0 0 1 13.6 4"/>',
  landmarks: '<path fill="currentColor" d="M8 5.5l3 9.5H5z"/><path fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" d="M5.2 4.2a4 4 0 0 1 5.6 0M3 2.4a7 7 0 0 1 10 0"/>',
  ships: '<path fill="currentColor" d="M8 1l6 13.5-6-3.2-6 3.2z"/>',
  regions: '<path fill="none" stroke="currentColor" stroke-width="1.3" d="M8 1.6l5.6 3.2v6.4L8 14.4l-5.6-3.2V4.8z"/><circle cx="8" cy="8" r="1.7" fill="currentColor"/>',
};
const emblem = (set) => `<svg class="cards-emblem" viewBox="0 0 16 16" aria-hidden="true">${EMBLEMS[set] || ""}</svg>`;

let ui = null;
let binder = null;
let binderJson = "";
let rev = null;
let nearestRev = null;
let picturesRev = null;
let pictures = "codex";
const asked = new Set();
let setId = "";
let filter = "all";
let selected = "";
let one = null;
let oneJson = "";
let shown = "best";
let side = "front";
let regions = null;
let theme = null;
let themeKey = "";
let gridKey = "";
let viewKey = "";
let recentKey = "";
let messageAt = null;
let observer = null;
let big = false;
let bigTimer = 0;
const busy = new Set();

function get(path, done) {
  if (busy.has(path)) return;
  busy.add(path);
  fetch(ui.apiUrl(path), {cache: "no-store"})
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null)
    .then((json) => { busy.delete(path); done(json); });
}

const send = (operation, extra = {}) => ui.command("workspace", {page: "cards", operation, ...extra});
const esc = (text) => ui.escapeHtml(String(text ?? ""));
const drawn = {};
// Replace a part of the page only when it changed (a redrawn button blinks and can lose its click).
function setHtml(id, html) {
  if (drawn[id] === html) return;
  drawn[id] = html;
  const node = ui.byId(id);
  if (node) node.innerHTML = html;
}

function loadBinder() {
  get("/api/data/cards", (json) => {
    if (!json) return;
    const text = JSON.stringify(json);
    if (text === binderJson) return;
    binderJson = text;
    binder = json;
    if (!binder.sets?.some((row) => row.id === setId)) setId = binder.sets?.[0]?.id || "";
    if (!selected && binder.recent?.length) { selected = binder.recent[0].id; loadOne(); }
    drawBinder();
  });
}

function loadOne() {
  if (!selected) return;
  const id = selected;
  get(`/api/data/cards-one?id=${encodeURIComponent(id)}`, (json) => {
    if (!json || id !== selected) return;
    const text = JSON.stringify(json);
    if (text === oneJson) return;
    oneJson = text;
    one = json;
    drawView();
  });
}

// The galaxy's regions, once: the Regions set's pictures are painted from them.
function loadRegions() {
  if (regions) return;
  get("/api/data/cards-regions", (json) => {
    if (!json?.cells || regions) return;
    regions = json;
    gridKey = ""; viewKey = "";
    drawBinder();
    drawView();
  });
}

// The real picture a copy shows, by the switch (none: painted). A picture not here yet is asked for, once.
function picture(pics) {
  for (const source of ORDER[pictures] || ORDER.codex) {
    const found = pics?.[source];
    if (found && !found.failed) return {...found, source};
  }
  return null;
}

function ask(key) {
  if (!key || asked.has(key)) return;
  asked.add(key);
  send("picture", {key});
}

const pictureUrl = (key, size) => ui.apiUrl(`/api/data/cards-picture?key=${encodeURIComponent(key)}&size=${size}`);

function credit(chosen) {
  if (!chosen) return "";
  if (chosen.source === "yours") return `Your screenshot${chosen.at ? `, ${gameDay(chosen.at)}` : ""}`;
  return chosen.cmdr ? `Photo: CMDR ${chosen.cmdr}` : "Photo: the Codex";
}

function cardRow(id) {
  for (const set of binder?.sets || []) {
    const row = set.cards.find((card) => card.id === id);
    if (row) return row;
  }
  return null;
}

// -- the page's frame, made once ------------------------------------------------------------------------------
function shell(root) {
  root.classList.remove("loading-panel");
  root.innerHTML = `<div class="cards-page">
    <header class="cards-head" aria-label="Your binder">
      <div class="cards-head-mark" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="cards-head-words"><h3>THE BINDER</h3><p id="cards-line">Opening the binder…</p></div>
      <dl class="cards-figures" id="cards-figures"></dl>
      <div class="cards-notices"><span>NOTICES</span><div class="cards-seg" id="cards-notices" role="radiogroup" aria-label="A notice on screen for">${
        NOTICES.map(([value, label]) => `<button type="button" role="radio" data-cards-notices="${value}">${label}</button>`).join("")}</div></div>
    </header>
    <div class="cards-import" id="cards-import" hidden><span id="cards-import-text"></span><i><b id="cards-import-bar"></b></i></div>
    <section class="cards-recent" aria-label="Your newest cards"><h3>NEWEST PULLS</h3><div id="cards-recent"></div></section>
    <div class="cards-body">
      <section class="cards-binder" aria-label="The binder">
        <div class="cards-bar">
          <div class="cards-sets" id="cards-sets" role="tablist" aria-label="Sets"></div>
          <div class="cards-bar-tools">
            <div class="cards-seg" id="cards-filter" role="radiogroup" aria-label="Show">${
              FILTERS.map(([value, label]) => `<button type="button" role="radio" data-cards-filter="${value}">${label}</button>`).join("")}</div>
            <button type="button" id="cards-seen-all" data-cards-seen-all hidden>MARK ALL SEEN</button>
          </div>
        </div>
        <div class="cards-set-intro" id="cards-set-intro"></div>
        <div class="cards-grid" id="cards-grid"></div>
      </section>
      <aside class="cards-side">
        <section class="cards-view" id="cards-view" aria-label="The card"><p class="cards-empty">Pick a card from the binder.</p></section>
        <section class="cards-gift-in" aria-label="Receive a gift">
          <h3>RECEIVE A GIFT</h3>
          <p>A commander sent you a card? Paste their gift code (VCCARD1-…). It goes in your binder as theirs, with their name on it.</p>
          <textarea id="cards-gift-code" rows="2" maxlength="1400" spellcheck="false" placeholder="VCCARD1-…"></textarea>
          <div class="cards-actions"><button type="button" data-cards-gift-accept>ACCEPT THE GIFT</button></div>
        </section>
      </aside>
    </div>
  </div>`;
  root.addEventListener("click", (event) => click(event));
  document.addEventListener("keydown", bigKeys);
  window.addEventListener("resize", bigResize);
  root.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches?.("[role=button][data-card], [role=button][data-cards-copy]")) {
      event.preventDefault();
      event.target.click();
    }
  });
}

function click(event) {
  const target = event.target;
  const card = target.closest("[data-card]");
  if (card) { pick(card.dataset.card); return; }
  const set = target.closest("[data-cards-set]");
  if (set) { setId = set.dataset.cardsSet; drawBinder(); return; }
  const filterButton = target.closest("[data-cards-filter]");
  if (filterButton) { filter = filterButton.dataset.cardsFilter; drawBinder(); return; }
  const notices = target.closest("[data-cards-notices]");
  if (notices) { send("notices", {value: notices.dataset.cardsNotices}); return; }
  const choice = target.closest("[data-cards-pictures]");
  if (choice) {
    pictures = choice.dataset.cardsPictures;
    viewKey = "";
    asked.clear();
    send("pictures", {value: pictures});
    drawView();
    return;
  }
  const copy = target.closest("[data-cards-copy]");
  if (copy) { shown = copy.dataset.cardsCopy; viewKey = ""; drawView(); return; }
  if (target.closest("[data-cards-turn], #cards-big-card")) { turnOver(); return; }
  if (target.closest("[data-cards-big-close]") || target.id === "cards-big" || target.classList?.contains("cards-big-stage")) { closeBig(); return; }
  if (target.closest("[data-cards-big], #cards-card")) { openBig(); return; }
  if (target.closest("[data-cards-seen-all]")) {
    const set = binder?.sets?.find((row) => row.id === setId);
    const ids = (set?.cards || []).filter((row) => row.new).map((row) => row.id);
    if (ids.length) send("seen", {ids});
    return;
  }
  if (target.closest("[data-cards-nearest]")) { send("find_nearest", {id: selected}); return; }
  const copyText = target.closest("[data-cards-copy-text]");
  if (copyText) { send("copy_text", {text: copyText.dataset.cardsCopyText}); return; }
  if (target.closest("[data-cards-gift]")) { send("gift_copy", {id: selected}); return; }
  if (target.closest("[data-cards-folder]")) { send("open_folder"); return; }
  const picture = target.closest("[data-cards-picture]");
  if (picture) {
    const canvas = ui.byId(side === "back" ? "cards-back" : "cards-face");
    if (!canvas || !one) return;
    send(picture.dataset.cardsPicture === "copy" ? "copy_picture" : "save_picture", {id: selected, side, image: canvas.toDataURL("image/jpeg", .92)});
    return;
  }
  if (target.closest("[data-cards-gift-accept]")) {
    const box = ui.byId("cards-gift-code");
    const code = box.value.trim();
    if (!code) { ui.showToast("Paste a gift code first."); return; }
    send("gift_accept", {code});
    box.value = "";
  }
}

function pick(id) {
  if (!id) return;
  if (id !== selected) { selected = id; shown = "best"; one = null; oneJson = ""; viewKey = ""; }
  const row = cardRow(id);
  if (row?.new) send("seen", {ids: [id]});
  ui.byId("cards-workspace")?.querySelectorAll("[data-card]").forEach((node) => node.classList.toggle("picked", node.dataset.card === id));
  drawView();
  loadOne();
}

function turnOver() {
  side = side === "back" ? "front" : "back";
  for (const id of ["cards-card", "cards-big-card"]) ui.byId(id)?.classList.toggle("flipped", side === "back");
  document.querySelectorAll("#cards-workspace [data-cards-turn], #cards-big [data-cards-turn]").forEach((node) => node.setAttribute("aria-pressed", String(side === "back")));
}

// -- the card, big ----------------------------------------------------------------------------------------------
function openBig() {
  if (!one || one.card?.id !== selected) return;
  big = true;
  let layer = ui.byId("cards-big");
  if (!layer) {
    layer = document.createElement("div");
    layer.id = "cards-big";
    layer.className = "cards-big";
    layer.tabIndex = -1;
    layer.setAttribute("role", "dialog");
    layer.setAttribute("aria-modal", "true");
    layer.innerHTML = `<div class="cards-big-stage"><div class="cards-face-wrap" id="cards-big-card" title="Click to turn it over">
        <div class="cards-leaf cards-leaf-front"><canvas id="cards-big-face" class="cards-face" role="img"></canvas><i class="cards-face-sheen" aria-hidden="true"></i></div>
        <div class="cards-leaf cards-leaf-back"><canvas id="cards-big-back" class="cards-face" role="img"></canvas></div></div></div>
      <div class="cards-turn"><button type="button" data-cards-turn aria-pressed="${side === "back"}">TURN OVER</button><button type="button" data-cards-big-close>CLOSE</button></div>
      <p class="cards-big-keys">Click the card or press SPACE to turn it over · ESC closes</p>`;
    // On the page itself it would be held inside the deck's pane: over the whole window instead.
    layer.addEventListener("click", click);
    document.body.appendChild(layer);
  }
  drawBig();
  layer.focus();
}

function closeBig(refocus = true) {
  const open = big;
  big = false;
  clearTimeout(bigTimer);
  ui?.byId("cards-big")?.remove();
  if (open && refocus) ui?.byId("cards-workspace")?.querySelector("[data-cards-big]")?.focus();
}

function bigResize() {
  if (!big) return;
  clearTimeout(bigTimer);
  bigTimer = setTimeout(drawBig, 120);
}

function bigKeys(event) {
  if (!big || !ui?.byId("cards-big")?.getClientRects().length) return;
  if (event.key === "Escape") { event.preventDefault(); closeBig(); return; }
  if ((event.key === " " || event.key === "ArrowLeft" || event.key === "ArrowRight") && !event.target?.closest?.("button")) {
    event.preventDefault();
    turnOver();
  }
}

// Painted for its size on screen (the text as sharp as the screen can show it), the copy on show.
function drawBig() {
  const layer = ui?.byId("cards-big");
  if (!big || !layer || !one) return;
  const card = one.card;
  const choice = onShow();
  const [, , copy, giver] = choice || ["", "", null, ""];
  ui.byId("cards-big-card").className = `cards-face-wrap tier-${card.tier}${copy?.h ? " holo" : ""}${side === "back" ? " flipped" : ""}`;
  layer.classList.toggle("missing", !choice);
  layer.setAttribute("aria-label", `${card.name}, enlarged`);
  const face = ui.byId("cards-big-face"), back = ui.byId("cards-big-back");
  face.setAttribute("aria-label", `${card.name}: ${TIER_NAMES[card.tier] || card.tier} ${card.set_title} card`);
  back.setAttribute("aria-label", `The back of the ${card.name} card: its codex entry and facts`);
  const scale = Math.min(3, Math.max(1, (face.clientHeight || CARD_H) * (window.devicePixelRatio || 1) / CARD_H));
  paintPair(face, back, copy, giver, scale);
}

// -- the binder -----------------------------------------------------------------------------------------------
function drawBinder() {
  if (!binder) return;
  drawHead();
  drawRecent();
  const sets = binder.sets || [];
  setHtml("cards-sets", sets.map((set) => {
    const fresh = set.cards.some((row) => row.new);
    return `<button type="button" role="tab" aria-selected="${set.id === setId}" class="${set.id === setId ? "active" : ""}${set.done ? " done" : ""}" data-cards-set="${esc(set.id)}">
      ${emblem(set.id)}${esc(set.title.toUpperCase())}<small>${set.owned}/${set.total}</small>${set.done ? "<b aria-label=\"complete\">✓</b>" : ""}${fresh ? "<i aria-label=\"new cards\"></i>" : ""}</button>`;
  }).join(""));
  ui.byId("cards-filter").querySelectorAll("[data-cards-filter]").forEach((node) => node.setAttribute("aria-checked", String(node.dataset.cardsFilter === filter)));
  const set = sets.find((row) => row.id === setId);
  if (!set) return;
  const fresh = set.cards.filter((row) => row.new).length;
  ui.byId("cards-seen-all").hidden = !fresh;
  drawIntro(set);
  const rows = set.cards.filter((row) => filter === "all" || (filter === "owned" ? row.n || row.gift : filter === "missing" ? !row.n && !row.gift : row.new));
  // A picture arriving repaints its own slot, not the grid.
  const key = JSON.stringify([setId, filter, rows.map(({pk, pr, ...rest}) => rest), themeKey, Boolean(regions)]);
  if (key === gridKey) {
    ui.byId("cards-grid").querySelectorAll("canvas[data-painted]").forEach((canvas) => {
      const row = cardRow(canvas.dataset.art);
      if (row && (row.pr ? row.pk : "") !== (canvas.dataset.pic || "")) paintSlot(canvas);
    });
    return;
  }
  gridKey = key;
  const grid = ui.byId("cards-grid");
  observer?.disconnect();
  grid.innerHTML = rows.length ? rows.map(slot).join("") : `<p class="cards-empty">${filter === "new" ? "No new cards in this set." : filter === "owned" ? "None of this set yet." : "Nothing missing: the set is complete."}</p>`;
  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      paintSlot(entry.target);
    }
  }, {rootMargin: "300px"});
  grid.querySelectorAll("canvas[data-art]").forEach((canvas) => observer.observe(canvas));
}

// The set's page head: its mark, its lore, where you are in it and in each of its rarities.
function drawIntro(set) {
  const holo = set.holo ?? set.cards.filter((row) => row.h).length;
  const line = set.done
    ? `Complete: all ${set.total}${holo ? `, ${holo} of them holo` : ""}.`
    : `${set.owned} of ${set.total}${holo ? `, ${holo} holo` : ""}. ${set.id === "ships" ? "A hull's card grows rarer with the light years you fly in it." : `${set.total - set.owned} still to find.`}`;
  const tiers = (set.tiers || []).map(([tier, have, total]) => `<span class="cards-tier tier-${esc(tier)}" title="${esc(`${TIER_NAMES[tier] || tier}: ${have} of ${total}`)}">
      <b>${esc(TIER_NAMES[tier] || tier)}</b><small>${have}/${total}</small><i><s style="width:${total ? Math.round(100 * have / total) : 0}%"></s></i></span>`).join("");
  setHtml("cards-set-intro", `<div class="cards-set-mark" aria-hidden="true">${emblem(set.id)}</div>
    <div class="cards-set-words"><h4>${esc(set.title.toUpperCase())}${set.paid ? ` · ${esc(credits(set.paid))} PAID` : ""}</h4>
      ${set.lore ? `<p class="cards-set-lore">${esc(set.lore)}</p>` : ""}<p class="cards-set-line" id="cards-set-line">${esc(line)}</p></div>
    ${tiers ? `<div class="cards-tiers" aria-label="By rarity">${tiers}</div>` : ""}`);
}

function slot(row) {
  const owned = Boolean(row.n), gift = !owned && row.gift;
  const marks = [row.h ? `<abbr title="Your own first discovery">HOLO</abbr>` : "", row.m ? `<abbr title="Mapped by you">MAP</abbr>` : "",
    row.w ? `<abbr title="Your first footfall">FOOT</abbr>` : ""].filter(Boolean).join("");
  const label = `${row.name}, ${TIER_NAMES[row.tier] || row.tier}${owned ? `, ${row.n} cop${row.n === 1 ? "y" : "ies"}` : gift ? `, a gift from CMDR ${row.gift}` : ", not found yet"}`;
  return `<span class="card-slot tier-${esc(row.tier)}${owned ? " owned" : gift ? " gifted" : " missing"}${row.h ? " holo" : ""}${row.id === selected ? " picked" : ""}"
      role="button" tabindex="0" data-card="${esc(row.id)}" aria-label="${esc(label)}" title="${esc(label)}">
    <span class="card-slot-art"><canvas data-art="${esc(row.id)}" aria-hidden="true"></canvas></span>
    <span class="card-slot-top"><b>${number(row.no)}</b>${row.new ? "<em>NEW</em>" : ""}${gift ? "<em class=\"gift\">GIFT</em>" : ""}</span>
    <span class="card-slot-name">${esc(row.name)}</span>
    <span class="card-slot-foot"><i class="card-gems" data-tier="${esc(row.tier)}" aria-hidden="true"></i>${marks}${owned && row.n > 1 ? `<small>×${row.n}</small>` : ""}</span>
  </span>`;
}

function paintSlot(canvas) {
  if (!canvas.isConnected) return;
  const row = cardRow(canvas.dataset.art);
  if (!row) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(40, Math.round((canvas.clientWidth || 140) * ratio));
  canvas.height = Math.max(30, Math.round((canvas.clientHeight || 100) * ratio));
  const pic = row.pk && row.pr ? row.pk : "";
  if (row.pk && !row.pr) ask(row.pk);
  canvas.dataset.pic = pic;
  paintArt(canvas, row.art, {id: row.id, name: row.name, tint: asHex(theme[row.tier]), apiUrl: ui.apiUrl, regions, variant: row.x || "",
    photo: pic ? pictureUrl(pic, "thumb") : "", again: () => paintSlot(canvas)});
  canvas.dataset.painted = "1";
}

function drawHead() {
  const totals = binder.totals || {};
  const share = totals.total ? Math.round(100 * totals.owned / totals.total) : 0;
  const newest = binder.recent?.[0];
  ui.byId("cards-line").textContent = totals.owned
    ? `${whole(totals.owned)} of ${whole(totals.total)} cards (${share}%).${newest ? ` Newest: ${newest.name}, ${gameDay(newest.at)}.` : ""}`
    : "No cards yet. Scan a star and it's your first.";
  const far = totals.far;
  const figures = [["CARDS", `${whole(totals.owned)} / ${whole(totals.total)}`], ["HOLO", whole(totals.holo)],
    ["LEGENDARY", whole(totals.legendary)], ["PAID", totals.paid ? credits(totals.paid) : "—", "What your cards' copies paid: scans, maps, samples and Codex finds"],
    ["FARTHEST", far?.d ? `${whole(far.d)} ly` : "—", far?.d ? `Your farthest find from Sol: ${far.card}, in ${far.sys}` : ""], ["GIFTS", whole(totals.gifts)]];
  setHtml("cards-figures", figures.map(([label, value, title]) => `<div${title ? ` title="${esc(title)}"` : ""}><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join(""));
}

function drawRecent() {
  const rows = binder.recent || [];
  const key = JSON.stringify([rows, selected]);
  if (key === recentKey) return;
  recentKey = key;
  ui.byId("cards-recent").innerHTML = rows.length ? rows.map((row) => `<span class="cards-pull tier-${esc(row.tier)}${row.h ? " holo" : ""}${row.id === selected ? " picked" : ""}"
      role="button" tabindex="0" data-card="${esc(row.id)}" title="${esc(`${row.name}: ${row.where}, ${gameDay(row.at)}`)}">
      <b>${esc(row.name)}</b><small>${esc(row.where)} · ${esc(gameDay(row.at))}</small></span>`).join("")
    : `<p class="cards-empty">Your newest cards show here as you find them.</p>`;
}

// -- one card -------------------------------------------------------------------------------------------------
function copies() {
  if (!one) return [];
  const out = [];
  if (one.owned) {
    out.push(["best", "BEST", one.best]);
    if (one.first && JSON.stringify(one.first) !== JSON.stringify(one.best)) out.push(["first", "FIRST", one.first]);
    (one.recent || []).forEach((copy, index) => {
      if (![one.best, one.first].some((kept) => JSON.stringify(kept) === JSON.stringify(copy))) out.push([`recent:${index}`, "LATELY", copy]);
    });
  }
  (one.gifts || []).forEach((gift, index) => out.push([`gift:${index}`, "GIFT", gift.copy, gift.from]));
  return out;
}

function onShow() {
  const all = copies();
  return all.find(([key]) => key === shown) || all[0] || null;
}

function stamps(copy) {
  return [copy?.h ? "FIRST DISCOVERY" : "", copy?.m ? "MAPPED" : "", copy?.w ? "FIRST FOOTFALL" : ""].filter(Boolean);
}

// The card tilts to the pointer and its foil follows; not with reduced motion.
const still = () => document.body.classList.contains("reduced-motion") || Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

function tilt(event) {
  const stage = event.currentTarget, card = stage.querySelector(".cards-face-wrap");
  if (!card || still()) return;
  const box = stage.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const px = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
  const py = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
  card.style.setProperty("--rx", `${((.5 - py) * 14).toFixed(2)}deg`);
  card.style.setProperty("--ry", `${((px - .5) * 18).toFixed(2)}deg`);
  card.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
  card.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
  card.classList.add("tilting");
}

function untilt(event) {
  const card = event.currentTarget.querySelector(".cards-face-wrap");
  if (!card) return;
  for (const name of ["--rx", "--ry", "--mx", "--my"]) card.style.removeProperty(name);
  card.classList.remove("tilting");
}

function drawView() {
  const view = ui.byId("cards-view");
  if (!view) return;
  if (!selected) { view.innerHTML = `<p class="cards-empty">Pick a card from the binder.</p>`; return; }
  const row = cardRow(selected);
  if (!one || one.card?.id !== selected) {
    if (!row) return;
    const key = `wait:${selected}`;
    if (key === viewKey) return;
    viewKey = key;
    view.innerHTML = `<p class="cards-empty">Turning to ${esc(row.name)}…</p>`;
    return;
  }
  const choice = onShow();
  view.classList.toggle("missing", !choice);
  const [shownKey, , copy, giver] = choice || ["", "", null, ""];
  const key = JSON.stringify([oneJson, shownKey, themeKey, Boolean(regions), pictures]);
  if (key === viewKey) return;
  viewKey = key;
  const card = one.card;
  const tier = TIER_NAMES[card.tier] || card.tier;
  const holo = Boolean(copy?.h);
  const near = one.nearest || {};
  const nearLine = near.status === "searching" ? "Asking Spansh…"
    : near.status === "found" ? `${esc(near.body || near.system)}${near.body && near.system && !String(near.body).startsWith(near.system) ? ` in ${esc(near.system)}` : ""} · ${esc(near.distance)} ly`
      : near.status === "none" ? "None known near you." : near.status === "failed" ? esc(near.detail || "Spansh didn't answer.") : "";
  const variants = one.variants?.length ? `<div class="cards-variants"><h4>${card.set === "life" ? "COLOURS" : "KINDS"}</h4>${
    one.variants.map((item) => `<span class="${item.n ? "got" : ""}">${esc(item.name)}${item.n ? `<small>×${item.n}</small>` : ""}</span>`).join("")}</div>` : "";
  const hull = one.hull ? `<p class="cards-fact">Flown ${whole(one.hull.ly)} ly in ${one.hull.ships > 1 ? `${one.hull.ships} of these hulls` : "this hull"}.${
    one.hull.next ? ` ${TIER_NAMES[one.hull.next.tier]} at ${whole(one.hull.next.ly)} ly.` : ""}</p>` : "";
  const postcard = one.postcard ? `<figure class="cards-postcard" data-page="postcards" title="Your postcard of ${esc(one.postcard.title)}: open the Postcards page">
      <img src="${ui.apiUrl(`/media/postcard-thumb/${encodeURIComponent(one.postcard.id)}.jpg`)}" alt="" loading="lazy">
      <figcaption>Your postcard of ${esc(one.postcard.title)}</figcaption></figure>` : "";
  const record = one.owned ? `<dl class="cards-record" aria-label="Your record">${[
    ["COPIES", whole(one.n)], ["HOLO", whole(one.holos || 0), "Copies that were your own first discoveries"],
    ["PAID", one.paid ? credits(one.paid) : "—", "What all its copies paid"],
    ["FARTHEST", one.far?.d ? `${whole(one.far.d)} ly` : "—", one.far?.sys ? `From Sol: ${one.far.sys}` : ""],
    ["FIRST", gameDay(one.first?.at) || "—", one.first?.body || one.first?.sys || ""],
  ].map(([label, value, title]) => `<div${title ? ` title="${esc(title)}"` : ""}><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>` : "";
  const stats = card.facts?.length ? `<div class="cards-stats"><h4>FACTS</h4><dl>${
    card.facts.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl></div>` : "";
  const nearest = card.spansh ? `<div class="cards-near"><button type="button" data-cards-nearest${near.status === "searching" ? " disabled" : ""}>FIND THE NEAREST</button>${
    nearLine ? `<span>${nearLine}</span>` : ""}${near.status === "found" && near.system ? `<button type="button" data-cards-copy-text="${esc(near.system)}">COPY SYSTEM</button>` : ""}</div>` : "";
  const look = card.hint || nearest ? `<div class="cards-look${one.owned ? "" : " wanted"}"><h4>WHERE TO LOOK</h4>${card.hint ? `<p>${esc(card.hint)}</p>` : ""}${nearest}</div>` : "";
  const list = copies();
  view.innerHTML = `
    <div class="cards-stage" id="cards-stage">
      <div class="cards-face-wrap tier-${esc(card.tier)}${holo ? " holo" : ""}${side === "back" ? " flipped" : ""}" id="cards-card">
        <div class="cards-leaf cards-leaf-front">
          <canvas id="cards-face" class="cards-face" role="img" aria-label="${esc(`${card.name}: ${tier} ${card.set_title} card`)}"></canvas>
          <i class="cards-face-sheen" aria-hidden="true"></i><i class="cards-glare" aria-hidden="true"></i>
        </div>
        <div class="cards-leaf cards-leaf-back">
          <canvas id="cards-back" class="cards-face" role="img" aria-label="${esc(`The back of the ${card.name} card: its codex entry and facts`)}"></canvas>
          <i class="cards-glare" aria-hidden="true"></i>
        </div>
      </div>
    </div>
    <div class="cards-turn"><button type="button" data-cards-turn aria-pressed="${side === "back"}" title="The card's back: its codex entry, its facts and your record">TURN OVER</button>
      <button type="button" data-cards-big title="The card as big as the window allows (or click the card)">ENLARGE</button>
      <div class="cards-seg cards-pictures" role="radiogroup" aria-label="The card's picture">${PICTURES.map(([value, label, title]) => `<button type="button" role="radio"
        data-cards-pictures="${value}" aria-checked="${value === pictures}" title="${esc(title)}">${label}</button>`).join("")}</div></div>
    ${pictureLine(copy)}
    <div class="cards-facts">
      <h3 class="tier-text tier-${esc(card.tier)}">${esc(card.name)}</h3>
      <p class="cards-fact">${esc(card.set_title)} ${number(card.no)} of ${card.total} · ${esc(tier)}${one.owned ? ` · ${whole(one.n)} cop${one.n === 1 ? "y" : "ies"}` : ""}${
        one.here ? ` · <b class="cards-here">YOU ARE HERE</b>` : ""}</p>
      ${card.text ? `<p class="cards-words">${esc(card.text)}</p>` : ""}
      ${record}
      ${hull}
      ${card.lore ? `<div class="cards-codex"><h4>CODEX</h4><p>${esc(card.lore)}</p></div>` : ""}
      ${stats}
      ${look}
      ${list.length ? `<div class="cards-copies"><h4>COPIES</h4>${list.map(([itemKey, label, item, from]) => `<span role="button" tabindex="0" data-cards-copy="${esc(itemKey)}" class="${itemKey === shownKey ? "picked" : ""}">
        <b>${label}</b><span>${esc(item?.body || item?.sys || "")}${from ? ` · from CMDR ${esc(from)}` : ""}</span><small>${esc(gameDay(item?.at))}${
          stamps(item).length ? ` · ${stamps(item).join(" · ")}` : ""}${item?.d != null ? ` · ${whole(item.d)} ly from Sol` : ""}</small></span>`).join("")}</div>` : ""}
      ${variants}
      ${postcard}
      <div class="cards-actions">
        <button type="button" data-cards-picture="save"${copy ? "" : " disabled"}>SAVE AS PICTURE</button>
        <button type="button" data-cards-picture="copy"${copy ? "" : " disabled"}>COPY PICTURE</button>
        ${one.owned ? `<button type="button" data-cards-gift title="A code another commander can paste into their binder">GIFT CODE</button>` : ""}
        <button type="button" data-cards-folder>PICTURE FOLDER</button>
      </div>
    </div>`;
  const stage = ui.byId("cards-stage");
  stage.addEventListener("pointermove", tilt);
  stage.addEventListener("pointerleave", untilt);
  paintPair(ui.byId("cards-face"), ui.byId("cards-back"), copy, giver, 1);
  if (big) drawBig();
}

// Under the switch: whose picture is on the card, or why it's painted.
function pictureLine(copy) {
  if (pictures === "painted") return "";
  const pics = copy?.pics || one?.pics || {};
  const chosen = picture(pics);
  let line;
  if (!chosen) line = one?.card?.set === "ships" || one?.card?.set === "regions" ? "" : "No picture of this one yet: painted.";
  else if (!chosen.ready) line = "Fetching the picture…";
  else {
    const other = chosen.source !== (ORDER[pictures] || ORDER.codex)[0];
    line = `${credit(chosen)}${other ? (chosen.source === "yours" ? " (no Codex picture of it)" : " (none of yours from there)") : ""}`;
  }
  return line ? `<p class="cards-photo-line">${esc(line)}</p>` : "";
}

function paintPair(face, back, copy, giver, scale) {
  if (!face || !one) return;
  const again = () => { if (face.isConnected) paintPair(face, back, copy, giver, scale); };
  const chosen = picture(copy?.pics || one.pics);
  if (chosen && !chosen.ready) ask(chosen.key);
  const shown = chosen?.ready ? chosen : null;
  paintCard(face, one, copy, {theme, cmdr: one.cmdr, gift: giver || "", apiUrl: ui.apiUrl, again, regions,
    photo: shown ? pictureUrl(shown.key, "card") : "", credit: credit(shown), scale});
  if (back) paintBack(back, one, {theme, credit: shown ? credit(shown) : "", scale});
}

// -- the page -------------------------------------------------------------------------------------------------
export function renderCards(data = {}, workshopUi) {
  ui = workshopUi;
  const root = ui.byId("cards-workspace");
  if (!root) return;
  if (!root.querySelector(".cards-page")) shell(root);
  loadRegions();
  theme = themeColours();
  const nextThemeKey = JSON.stringify(theme);
  if (nextThemeKey !== themeKey) { themeKey = nextThemeKey; gridKey = ""; viewKey = ""; }
  ui.byId("cards-notices").querySelectorAll("[data-cards-notices]").forEach((node) => node.setAttribute("aria-checked", String(node.dataset.cardsNotices === (data.notices || "all"))));
  if (data.pictures && data.pictures !== pictures) { pictures = data.pictures; viewKey = ""; }
  const importing = data.importing || {};
  const bar = ui.byId("cards-import");
  bar.hidden = !importing.running;
  if (importing.running) {
    ui.byId("cards-import-text").textContent = importing.total ? `Reading your journals for cards: ${whole(importing.done)} of ${whole(importing.total)}` : "Reading your journals for cards…";
    ui.byId("cards-import-bar").style.width = `${importing.total ? Math.round(100 * importing.done / importing.total) : 4}%`;
  }
  const message = data.message || {};
  if (messageAt === null) messageAt = message.at || 0;
  else if (message.at && message.at !== messageAt) { messageAt = message.at; if (message.text) ui.showToast(message.text); }
  if (data.rev !== rev || !binder || (picturesRev !== null && data.pictures_rev !== picturesRev)) { rev = data.rev; loadBinder(); if (selected) loadOne(); }
  else if (data.nearest_rev !== nearestRev) loadOne();
  nearestRev = data.nearest_rev;
  picturesRev = data.pictures_rev ?? null;
  if (binder) drawBinder();
  drawView();
}

export function resetCards() {
  binder = null; binderJson = ""; rev = null; nearestRev = null; picturesRev = null; setId = ""; filter = "all"; selected = "";
  asked.clear();
  closeBig(false);
  one = null; oneJson = ""; shown = "best"; gridKey = ""; viewKey = ""; recentKey = ""; messageAt = null;
  observer?.disconnect();
  observer = null;
  const root = ui?.byId("cards-workspace");
  if (root?.querySelector(".cards-page")) {
    ui.byId("cards-grid").innerHTML = "";
    ui.byId("cards-view").innerHTML = `<p class="cards-empty">Pick a card from the binder.</p>`;
  }
  Object.keys(drawn).forEach((id) => delete drawn[id]);
}
