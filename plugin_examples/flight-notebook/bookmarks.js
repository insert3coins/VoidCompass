// BOOKMARKS: systems, bodies, stations and surface spots, with their coordinates and how far they are from you.
// The buttons at the top keep where you are; the form takes any place by name (its coordinates come from your
// own travels, or EDSM when the setting allows). Surface spots get arrows on the overlay when you're on that body.
const N = Notebook;
const $ = (id) => document.getElementById(id);
let bookmarks = [];
let here = N.place();
let settings = {};
let editing = "";
let kindFilter = "";
let confirmDelete = "";

async function load() {
  [bookmarks, here, settings] = await Promise.all([N.load("bookmarks"), N.locate(), vc.settings.get().catch(() => ({}))]);
  showHere();
  showKind();
  draw();
}

function showHere() {
  $("here").textContent = here.system ? [here.system, here.station || (here.body && !N.same(here.body, here.system) ? here.body : "")].filter(Boolean).join(" · ") : "Somewhere unknown";
  $("surface").textContent = here.onSurface ? ` ${here.lat.toFixed(4)}, ${here.lon.toFixed(4)}` : "";
  const can = {system: Boolean(here.system), body: Boolean(here.body && !N.same(here.body, here.system)), station: Boolean(here.station), surface: here.onSurface};
  document.querySelectorAll("[data-quick]").forEach((button) => { button.disabled = !can[button.dataset.quick]; });
}

function showKind() {
  const kind = $("kind").value;
  document.querySelectorAll("[data-for]").forEach((label) => { label.hidden = !label.dataset.for.split(" ").includes(kind); });
}

function fill(row) {
  for (const key of ["label", "system", "body", "station", "note"]) $(key).value = row[key] || "";
  $("kind").value = row.kind || "system";
  $("lat").value = row.lat ?? "";
  $("lon").value = row.lon ?? "";
  $("tags").value = (row.tags || []).join(", ");
  $("coords").textContent = row.coords ? `Coordinates ${row.coords.map((value) => Number(value).toFixed(2)).join(" / ")}` : "";
  showKind();
}

function startEdit(row) {
  editing = row && row.id ? row.id : "";
  $("form-title").textContent = editing ? "Edit bookmark" : "New bookmark";
  $("save").textContent = editing ? "SAVE CHANGES" : "SAVE BOOKMARK";
  $("cancel").hidden = !row;
  fill(row || {kind: "system"});
  if (row) $("label").focus();
}

// A quick bookmark of where you are: the form, filled in, for a name and a note before you save it.
document.querySelector(".nb-quick").addEventListener("click", (event) => {
  const button = event.target.closest("[data-quick]");
  if (!button || button.disabled) return;
  const kind = button.dataset.quick;
  const body = here.body && !N.same(here.body, here.system) ? here.body : "";
  const label = {system: here.system, body, station: here.station, surface: `A spot on ${body || here.system}`}[kind];
  startEdit({kind, label, system: here.system, body: kind === "system" ? "" : body, station: here.station,
    lat: kind === "surface" ? Number(here.lat.toFixed(6)) : null, lon: kind === "surface" ? Number(here.lon.toFixed(6)) : null,
    coords: here.coords});
  editing = "";
  $("form-title").textContent = "New bookmark";
  $("save").textContent = "SAVE BOOKMARK";
});

$("kind").addEventListener("change", showKind);

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const fields = {kind: $("kind").value, label: $("label").value, system: $("system").value, body: $("body").value,
    station: $("station").value, lat: $("lat").value, lon: $("lon").value, note: $("note").value, tags: $("tags").value};
  if (!N.text(fields.system)) {
    $("form-state").textContent = "Which system is it in?";
    return;
  }
  if (fields.kind === "surface" && (!Number.isFinite(Number(fields.lat)) || !Number.isFinite(Number(fields.lon)) || fields.lat === "" || fields.lon === "")) {
    $("form-state").textContent = "A surface spot needs its latitude and longitude.";
    return;
  }
  $("form-state").textContent = "Finding its coordinates…";
  const old = bookmarks.find((row) => row.id === editing);
  let coords = old && N.same(old.system, fields.system) ? old.coords : null;
  if (!coords && N.same(fields.system, here.system)) coords = here.coords;
  if (!coords) coords = await N.coordsOf(fields.system, settings.edsm !== false);
  try {
    bookmarks = await N.update("bookmarks", (rows) => {
      if (old) return rows.map((row) => (row.id === editing ? N.bookmark({...row, ...fields, coords}) : row));
      return [...rows, N.bookmark({...fields, coords})];
    });
    $("form-state").textContent = coords ? "Saved." : "Saved, without coordinates (so no distance): a system you haven't visited, with EDSM off or unsure.";
    startEdit(null);
    draw();
  } catch (error) {
    $("form-state").textContent = /full/i.test(error.message) ? "The notebook is full: export a backup and tidy up." : `Not saved: ${error.message}`;
  }
});

$("cancel").addEventListener("click", () => startEdit(null));
$("search").addEventListener("input", draw);
$("sort").addEventListener("change", draw);
$("kinds").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-kind]");
  if (!chip) return;
  kindFilter = chip.dataset.kind;
  draw();
});

function distance(row) {
  if (row.kind === "surface" && here.onSurface && N.same(row.body, here.body) && here.radius) {
    const way = N.surface({lat: here.lat, lon: here.lon}, {lat: row.lat, lon: row.lon}, here.radius);
    return {sort: way.metres / 9.461e15, text: `${N.metresText(way.metres)} · ${Math.round(way.bearing)}°`};
  }
  if (N.same(row.system, here.system)) return {sort: 0, text: "Here"};
  const ly = N.lightYears(here.coords, row.coords);
  return ly === null ? {sort: Infinity, text: ""} : {sort: ly, text: N.lyText(ly)};
}

function draw() {
  const words = $("search").value.trim().toLowerCase();
  const counts = Object.fromEntries(Object.keys(N.KINDS).map((kind) => [kind, bookmarks.filter((row) => row.kind === kind).length]));
  $("kinds").innerHTML = bookmarks.length ? [`<button type="button" class="nb-chip${kindFilter ? "" : " on"}" data-kind="">ALL ${bookmarks.length}</button>`,
    ...Object.entries(N.KINDS).filter(([kind]) => counts[kind]).map(([kind, info]) =>
      `<button type="button" class="nb-chip${kind === kindFilter ? " on" : ""}" data-kind="${kind}">${info.icon} ${info.label.toUpperCase()} ${counts[kind]}</button>`)].join("") : "";
  const rows = bookmarks.filter((row) => (!kindFilter || row.kind === kindFilter)
      && (!words || [row.label, row.system, row.body, row.station, row.note, row.tags.join(" ")].join(" ").toLowerCase().includes(words)))
    .map((row) => ({row, away: distance(row)}));
  const order = $("sort").value;
  rows.sort((a, b) => (order === "near" ? a.away.sort - b.away.sort : 0) || (order === "name" ? a.row.label.localeCompare(b.row.label) : b.row.at - a.row.at));
  $("rows").innerHTML = rows.length ? rows.map(({row, away}) => `<tr data-id="${N.escape(row.id)}" class="${N.same(row.system, here.system) ? "here" : ""}">
      <td class="nb-kind" title="${N.KINDS[row.kind].label}">${N.KINDS[row.kind].icon}</td>
      <td><b>${N.escape(row.label)}</b>${row.note ? `<small class="nb-sub">${N.escape(row.note)}</small>` : ""}
        ${row.tags.length ? `<div class="nb-chips">${row.tags.map((tag) => `<span class="nb-chip">${N.escape(tag)}</span>`).join("")}</div>` : ""}</td>
      <td>${N.escape(N.where(row))}${row.kind === "surface" ? `<small class="nb-sub">${row.lat}, ${row.lon}</small>` : ""}</td>
      <td class="num">${N.escape(away.text)}</td>
      <td class="nb-actions"><button type="button" class="ghost" data-op="copy">COPY</button><button type="button" class="ghost" data-op="edit">EDIT</button>
        <button type="button" class="ghost danger" data-op="delete">${confirmDelete === row.id ? "SURE?" : "DELETE"}</button></td></tr>`).join("")
    : `<tr><td colspan="5" class="vc-dim">${bookmarks.length ? "No bookmarks match." : "No bookmarks yet. The buttons above keep where you are."}</td></tr>`;
}

$("rows").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-op]");
  const id = button && button.closest("[data-id]").dataset.id;
  const row = bookmarks.find((item) => item.id === id);
  if (!row) return;
  if (button.dataset.op === "edit") return startEdit(row);
  if (button.dataset.op === "copy") {
    button.textContent = (await vc.copy(row.system)) ? "COPIED" : "NO";
    return setTimeout(() => { button.textContent = "COPY"; }, 1600);
  }
  if (button.dataset.op === "delete") {
    if (confirmDelete !== id) { confirmDelete = id; return draw(); }
    confirmDelete = "";
    bookmarks = await N.update("bookmarks", (rows) => rows.filter((item) => item.id !== id));
    if (editing === id) startEdit(null);
    draw();
  }
});

let statusTimer = 0;
vc.on("journal", (event) => { if (N.hear(here, event)) { showHere(); draw(); } });
vc.on("status", (status) => {
  if (!N.hearStatus(here, status) || statusTimer) return;
  statusTimer = setTimeout(() => { statusTimer = 0; showHere(); draw(); }, 1000);
});
vc.on("message", async (data) => { if (data && data.changed === "bookmarks") { bookmarks = await N.load("bookmarks"); draw(); } });
vc.on("settings", (next) => { settings = next || {}; });
vc.on("commander", () => location.reload());

load();
