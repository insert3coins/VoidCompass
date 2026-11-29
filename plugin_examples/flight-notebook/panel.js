// The panel on Explore: what the notebook has for the system you're in, a quick note, a bookmark.
const N = Notebook;
const $ = (id) => document.getElementById(id);
let here = N.place();
let log = [];
let bookmarks = [];

async function load() {
  [log, bookmarks, here] = await Promise.all([N.load("log"), N.load("bookmarks"), N.locate()]);
  draw();
}

function draw() {
  $("where").textContent = here.system || "Somewhere unknown";
  const notes = N.notesFor(log, {...here, body: ""}).concat(log.filter((row) => N.same(row.system, here.system) && row.body
    && !N.notesFor([row], {...here, body: ""}).length));
  const marks = N.bookmarksIn(bookmarks, here.system);
  $("counts").textContent = `${notes.length} note${notes.length === 1 ? "" : "s"} · ${marks.length} bookmark${marks.length === 1 ? "" : "s"}`;
  const rows = [
    ...notes.slice(0, 4).map((row) => `<li><i>✎</i><b>${N.escape(row.title || row.text.slice(0, 80))}</b>${row.body ? `<small>${N.escape(row.body)}</small>` : ""}</li>`),
    ...marks.slice(0, 4).map((row) => `<li><i>${N.KINDS[row.kind].icon}</i><b>${N.escape(row.label)}</b>${row.note ? `<small>${N.escape(row.note)}</small>` : ""}</li>`),
  ];
  $("notes").innerHTML = rows.join("") || `<li class="vc-dim">Nothing in the notebook for this system yet.</li>`;
  $("mark").disabled = !here.system || marks.some((row) => row.kind === "system");
}

$("quick").addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = $("text").value.trim();
  if (!text || !here.system) return;
  log = await N.update("log", (rows) => [...rows, N.entry({text, system: here.system, coords: here.coords})]);
  $("text").value = "";
  draw();
});

$("mark").addEventListener("click", async () => {
  if (!here.system) return;
  bookmarks = await N.update("bookmarks", (rows) => [...rows, N.bookmark({kind: "system", label: here.system, system: here.system, coords: here.coords})]);
  draw();
});

vc.on("journal", (event) => { if (N.hear(here, event)) draw(); });
vc.on("message", async (data) => {
  if (!data || !data.changed) return;
  [log, bookmarks] = await Promise.all([N.load("log"), N.load("bookmarks")]);
  draw();
});
vc.on("commander", () => location.reload());

load();
