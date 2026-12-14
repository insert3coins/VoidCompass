// The Turn of the Year (5.9.1): the companion page's YEAR tab. The year in figures, what the crew said when they
// gathered for it, GATHER THE CREW to hear it again, and their resolutions for the new year (accept or not; the
// journal keeps count). Its data is /api/data/year (features/year_turn), asked while the tab is open.

let ui = null;
let data = null;
let timer = 0;
let shown = false;
let asking = false;

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function until(seconds) {
  if (seconds <= 0) return "";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days ? `${days} DAY${days === 1 ? "" : "S"} ${hours} H` : hours ? `${hours} H ${minutes} MIN` : `${minutes} MIN ${Math.floor(seconds % 60)} S`;
}

function hero(d) {
  const left = d.turn_at - Date.now() / 1000;
  const after = d.now_year > d.year;
  const when = after ? `${d.next_year} · UNDER WAY` : left > 0 ? `${d.next_year} IN ${until(left)}` : `${d.next_year}`;
  const told = d.told ? `The crew gathered ${d.told.mode === "missed" ? "the first time you were aboard after midnight" : "at midnight"}.`
    : after ? "The crew will gather the first time you're aboard." : "A few minutes before midnight, galactic standard, the crew gather on the bridge.";
  return `<section class="year-hero" aria-label="The turn of the year">
    <div class="year-hero-copy"><small>THE TURN OF THE YEAR</small><h2>${esc(d.year)}</h2><b class="year-when">${esc(when)}</b><p>${esc(told)}</p></div>
    <div class="year-hero-actions">
      <button type="button" class="primary" data-year-op="gather"${d.gathering ? " disabled" : ""}>${d.gathering ? "THE CREW ARE GATHERED" : "GATHER THE CREW"}</button>
      <label class="year-switch"><input type="checkbox" data-year-op="switch"${d.enabled ? " checked" : ""}><span>Gather at midnight</span></label>
      ${d.crew_ready ? "" : `<small class="year-warn">Your companion's overlay is off, so the crew can't speak. Turn it on in Overlay Studio.</small>`}
    </div>
  </section>`;
}

function figures(d) {
  if (d.importing?.running) {
    const done = d.importing.total ? Math.round(100 * d.importing.done / d.importing.total) : 0;
    return `<p class="year-reading">Reading your journals for the year… ${done}%</p>`;
  }
  return `<div class="year-figures">${(d.figures || []).map((row) => `<div><small>${esc(row.label)}</small><strong>${esc(row.value)}</strong>${row.note ? `<span>${esc(row.note)}</span>` : ""}</div>`).join("")}</div>`;
}

const PARTS = {opening: "", look_back: "", toast: "toast", not_yet: "", offer: "resolution", closing: ""};
function sceneCard(d) {
  const lines = d.scene || [];
  const body = lines.length
    ? `<ol class="year-scene">${lines.map((row) => `<li data-speaker="${esc(row.speaker)}" data-part="${esc(row.part)}"><b>${esc(row.name)}</b>${PARTS[row.part] ? `<em>${PARTS[row.part]}</em>` : ""}<span>${esc(row.text)}</span></li>`).join("")}</ol>`
    : `<p class="year-empty">Nothing said yet. GATHER THE CREW to hear them look back on ${esc(d.year)}.</p>`;
  return `<section class="watcher-card year-scene-card" aria-label="What the crew said"><header><span>WHAT THE CREW SAID</span><b>${lines.length ? `${lines.length} LINES` : ""}</b></header>${body}</section>`;
}

function resolutionRow(row) {
  const kept = Boolean(row.kept_at);
  const state = kept ? "kept" : row.state;
  const actions = row.state === "offered"
    ? `<div class="year-res-actions"><button type="button" class="primary" data-year-op="accept" data-id="${esc(row.id)}" data-year="${esc(row.year)}">ACCEPT</button><button type="button" data-year-op="decline" data-id="${esc(row.id)}" data-year="${esc(row.year)}">NOT THIS YEAR</button></div>`
    : row.state === "declined" ? `<div class="year-res-actions"><button type="button" data-year-op="accept" data-id="${esc(row.id)}" data-year="${esc(row.year)}">ACCEPT AFTER ALL</button></div>` : "";
  const meter = row.state === "accepted" ? `<i class="year-res-meter" aria-hidden="true"><em style="width:${Math.max(0, Math.min(100, Number(row.percent) || 0))}%"></em></i>
    <small class="year-res-progress">${kept ? "KEPT" : `${esc(row.shown)} so far · ${esc(row.percent)}%`}</small>` : "";
  return `<li data-state="${esc(state)}" data-speaker="${esc(row.speaker)}"><b>${esc(row.name)}</b><span>${esc(row.goal[0].toUpperCase() + row.goal.slice(1))}</span>${meter}${actions}</li>`;
}

function resolutionsCard(d) {
  const rows = d.resolutions || [];
  const accepted = rows.filter((row) => row.state === "accepted").length;
  const kept = rows.filter((row) => row.kept_at).length;
  const body = rows.length ? `<ol class="year-resolutions">${rows.map(resolutionRow).join("")}</ol>`
    : `<p class="year-empty">Each of the crew offers one when they gather.</p>`;
  return `<section class="watcher-card year-res-card" aria-label="Resolutions"><header><span>RESOLUTIONS FOR ${esc(d.next_year)}</span><b>${rows.length ? `${kept} KEPT · ${accepted} ACCEPTED` : ""}</b></header>${body}
    <p class="watcher-note">The journal keeps count from midnight. Whoever offered one says so when it's kept.</p></section>`;
}

function render() {
  const root = ui?.byId("year-turn");
  if (!root || !data) return;
  const html = `${hero(data)}${figures(data)}<div class="year-columns">${sceneCard(data)}${resolutionsCard(data)}</div>`;
  if (root.dataset.html !== html) {
    root.dataset.html = html;
    root.innerHTML = html;
    root.classList.remove("loading-panel");
  }
  const badge = ui.byId("watcher-year-badge");
  const waiting = (data.resolutions || []).filter((row) => row.state === "offered").length;
  if (badge) badge.textContent = waiting ? String(waiting) : "";
}

async function load() {
  if (!ui || asking) return;
  asking = true;
  try {
    const response = await fetch(ui.apiUrl("/api/data/year"), {cache: "no-store"});
    if (response.ok) { data = await response.json(); render(); } else { await response.arrayBuffer(); }
  } catch (_error) { /* the deck's server is busy; the next look will do */ }
  finally { asking = false; }
}

function poll() {
  clearTimeout(timer);
  if (!shown) return;
  load().finally(() => { timer = setTimeout(poll, data?.gathering ? 2000 : 5000); });
}

export function showYearTurn(visible) {
  shown = Boolean(visible);
  if (shown) poll(); else clearTimeout(timer);
}

export function mountYearTurn(nextUi, root) {
  ui = nextUi;
  if (shown && !data && !asking) poll();
  if (!root || root.dataset.yearWired) return;
  root.dataset.yearWired = "1";
  root.addEventListener("click", async (event) => {
    const button = event.target instanceof Element ? event.target.closest("[data-year-op]") : null;
    if (!button || button.matches("input")) return;
    const operation = button.dataset.yearOp;
    button.disabled = true;
    const payload = {page: "year", operation, ...(button.dataset.id ? {id: button.dataset.id, year: button.dataset.year} : {})};
    const done = await ui.command("workspace", payload);
    if (operation === "gather") ui.showToast(done ? "The crew are gathering" : "The crew couldn't gather: is your companion's overlay on?");
    await load();
    button.disabled = false;
  });
  root.addEventListener("change", async (event) => {
    const input = event.target instanceof Element ? event.target.closest("input[data-year-op=switch]") : null;
    if (!input) return;
    await ui.command("workspace", {page: "year", operation: "switch", on: input.checked});
    ui.showToast(input.checked ? "The crew will gather at midnight" : "The crew won't gather at midnight");
    await load();
  });
}
