// LOG: the Commander's Log. Notes with tags, kept where you wrote them (a system, a body) or for anywhere,
// searchable, pinned to the top. Notes for where you are show on the overlay too.
const N = Notebook;
const $ = (id) => document.getElementById(id);
let log = [];
let here = N.place();
let editing = "";
let chosenTag = "";
let confirmDelete = "";

async function load() {
  await N.migrate().catch(() => {});
  [log, here] = await Promise.all([N.load("log"), N.locate()]);
  showHere();
  draw();
}

function showHere() {
  $("here").textContent = here.system ? [here.system, here.station || (here.body && !N.same(here.body, here.system) ? here.body : "")].filter(Boolean).join(" · ") : "Somewhere unknown";
  $("use-here").disabled = !here.system;
}

function matches(row, words) {
  if (chosenTag && !row.tags.includes(chosenTag)) return false;
  if ($("only-here").checked && !N.notesFor([row], here).length) return false;
  if (!words) return true;
  return [row.title, row.text, row.system, row.body, row.tags.join(" ")].join(" ").toLowerCase().includes(words);
}

function draw() {
  const words = $("search").value.trim().toLowerCase();
  const rows = log.filter((row) => matches(row, words)).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
  $("count-notes").textContent = String(log.length);
  $("count-here").textContent = String(N.notesFor(log, here).length);
  const allTags = [...new Set(log.flatMap((row) => row.tags))].sort();
  $("tag-filter").innerHTML = allTags.length ? [`<button type="button" class="nb-chip${chosenTag ? "" : " on"}" data-tag="">ALL</button>`,
    ...allTags.map((tag) => `<button type="button" class="nb-chip${tag === chosenTag ? " on" : ""}" data-tag="${N.escape(tag)}">${N.escape(tag)}</button>`)].join("") : "";
  $("notes").innerHTML = rows.length ? rows.map(card).join("")
    : `<p class="nb-empty">${log.length ? "No notes match." : "No notes yet. Write one above: it remembers where you were."}</p>`;
}

function card(row) {
  const place = N.where(row);
  const forHere = N.notesFor([row], here).length > 0;
  return `<article class="nb-note${row.pinned ? " pinned" : ""}${forHere ? " here" : ""}" data-id="${N.escape(row.id)}">
    <header><h3>${row.pinned ? "<i title=\"Pinned\">📌</i> " : ""}${N.escape(row.title || place || "A note")}</h3>
      <small>${N.escape(N.whenText(row.at))}${row.edited ? " · edited" : ""}</small></header>
    ${place ? `<p class="nb-place">${forHere ? "<em>HERE</em> " : ""}${N.escape(place)}</p>` : ""}
    <p class="nb-text">${N.escape(row.text)}</p>
    ${row.tags.length ? `<div class="nb-chips">${row.tags.map((tag) => `<span class="nb-chip">${N.escape(tag)}</span>`).join("")}</div>` : ""}
    <div class="nb-actions">
      ${row.system ? `<button type="button" class="ghost" data-op="copy">COPY SYSTEM</button>` : ""}
      <button type="button" class="ghost" data-op="pin">${row.pinned ? "UNPIN" : "PIN"}</button>
      <button type="button" class="ghost" data-op="edit">EDIT</button>
      <button type="button" class="ghost danger" data-op="delete">${confirmDelete === row.id ? "SURE? DELETE" : "DELETE"}</button>
    </div>
  </article>`;
}

function startEdit(row) {
  editing = row ? row.id : "";
  $("compose-title").textContent = row ? "Edit note" : "New note";
  $("title").value = row ? row.title : "";
  $("text").value = row ? row.text : "";
  $("tags").value = row ? row.tags.join(", ") : "";
  $("system").value = row ? row.system : "";
  $("body").value = row ? row.body : "";
  $("pinned").checked = Boolean(row && row.pinned);
  $("cancel").hidden = !row;
  $("save").textContent = row ? "SAVE CHANGES" : "SAVE NOTE";
  if (row) $("title").focus();
}

$("use-here").addEventListener("click", () => {
  $("system").value = here.system;
  $("body").value = here.body && !N.same(here.body, here.system) ? here.body : "";
});

$("compose").addEventListener("submit", async (event) => {
  event.preventDefault();
  const fields = {title: $("title").value, text: $("text").value, tags: $("tags").value, system: $("system").value,
    body: $("body").value, pinned: $("pinned").checked};
  if (!N.text(fields.title) && !N.text(fields.text)) {
    $("compose-state").textContent = "A title or some words first.";
    return;
  }
  try {
    log = await N.update("log", (rows) => {
      const old = rows.find((row) => row.id === editing);
      // Where it is in the galaxy: here's, for a note about here (so it shows on the Atlas and the minimap).
      fields.coords = N.same(fields.system, here.system) ? here.coords : old && N.same(old.system, fields.system) ? old.coords : null;
      if (old) return rows.map((row) => (row.id === editing ? N.entry({...old, ...fields, edited: Date.now()}) : row));
      return [...rows, N.entry(fields)];
    });
    $("compose-state").textContent = editing ? "Saved." : "Noted.";
    startEdit(null);
    draw();
  } catch (error) {
    $("compose-state").textContent = /full/i.test(error.message) ? "The notebook is full: export a backup and tidy up." : `Not saved: ${error.message}`;
  }
});

$("cancel").addEventListener("click", () => startEdit(null));
$("search").addEventListener("input", draw);
$("only-here").addEventListener("change", draw);
$("tag-filter").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-tag]");
  if (!chip) return;
  chosenTag = chip.dataset.tag;
  draw();
});

$("notes").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-op]");
  const id = button && button.closest("[data-id]").dataset.id;
  const row = log.find((item) => item.id === id);
  if (!row) return;
  const op = button.dataset.op;
  if (op === "edit") return startEdit(row);
  if (op === "copy") {
    button.textContent = (await vc.copy(row.system)) ? "COPIED" : "COULDN'T COPY";
    return setTimeout(() => { button.textContent = "COPY SYSTEM"; }, 1600);
  }
  if (op === "pin") log = await N.update("log", (rows) => rows.map((item) => (item.id === id ? {...item, pinned: !item.pinned} : item)));
  if (op === "delete") {
    if (confirmDelete !== id) { confirmDelete = id; return draw(); }
    confirmDelete = "";
    log = await N.update("log", (rows) => rows.filter((item) => item.id !== id));
    if (editing === id) startEdit(null);
  }
  draw();
});

// The page follows you while it's open, and picks up what its other tabs (and main.js) changed.
vc.on("journal", (event) => { if (N.hear(here, event)) { showHere(); draw(); } });
vc.on("message", async (data) => { if (data && data.changed === "log") { log = await N.load("log"); draw(); } });
vc.on("commander", () => location.reload());

load();
