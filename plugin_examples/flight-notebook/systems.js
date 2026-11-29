// SYSTEMS: every system you've been to, from Void Compass's own record of your travels (the Local API, so the
// notebook keeps none of it). Bookmark one, or copy its name for the galaxy map.
const N = Notebook;
const $ = (id) => document.getElementById(id);
const LIMIT = 200;
let systems = [];
let total = 0;
let bookmarks = [];
let log = [];
let here = N.place();
let searchTimer = 0;

async function fetchSystems() {
  const query = $("search").value.trim();
  const answer = await vc.api.get("/exploration/systems", {query, limit: LIMIT}).catch((error) => ({error}));
  if (answer.error) {
    $("rows").innerHTML = `<tr><td colspan="7" class="vc-bad">Couldn't read your travels: ${N.escape(answer.error.message)}</td></tr>`;
    return;
  }
  systems = answer.systems || [];
  total = Number(answer.total) || systems.length;
  if (!query) $("visited").textContent = total.toLocaleString("en-GB");
  draw();
}

async function load() {
  [bookmarks, log, here] = await Promise.all([N.load("bookmarks"), N.load("log"), N.locate()]);
  $("here").textContent = here.system || "…";
  await fetchSystems();
}

function draw() {
  const marked = new Set(bookmarks.map((row) => row.system.toLowerCase()));
  const noted = new Set(log.filter((row) => row.system).map((row) => row.system.toLowerCase()));
  $("marked").textContent = String(marked.size);
  $("noted").textContent = String(noted.size);
  $("rows").innerHTML = systems.length ? systems.map((row) => {
    const key = row.system.toLowerCase();
    const ly = N.lightYears(here.coords, row.position);
    const bodies = row.bodies ? `${row.bodies_scanned ?? 0} / ${row.bodies}` : "";
    return `<tr data-system="${N.escape(row.system)}" class="${N.same(row.system, here.system) ? "here" : ""}">
      <td><b>${N.escape(row.system)}</b> ${marked.has(key) ? "<i title=\"Bookmarked\">✦</i>" : ""}${noted.has(key) ? "<i title=\"Has notes\">✎</i>" : ""}</td>
      <td class="num">${Number(row.visits) || 1}</td>
      <td>${N.escape(N.whenText(row.last))}</td>
      <td class="num">${N.same(row.system, here.system) ? "Here" : N.escape(N.lyText(ly))}</td>
      <td>${N.escape(row.star_class || "")}</td>
      <td class="num">${bodies}</td>
      <td class="nb-actions"><button type="button" class="ghost" data-op="copy">COPY</button>
        ${marked.has(key) ? "" : `<button type="button" class="ghost" data-op="bookmark">BOOKMARK</button>`}</td></tr>`;
  }).join("") : `<tr><td colspan="7" class="vc-dim">${$("search").value.trim() ? "No system you've visited matches." : "No travels yet."}</td></tr>`;
  $("more").textContent = systems.length >= LIMIT ? `The newest ${LIMIT} of ${total.toLocaleString("en-GB")}: search to find the rest.` : "";
}

$("search").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(fetchSystems, 300);
});

$("rows").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-op]");
  if (!button) return;
  const name = button.closest("[data-system]").dataset.system;
  const row = systems.find((item) => item.system === name);
  if (button.dataset.op === "copy") {
    button.textContent = (await vc.copy(name)) ? "COPIED" : "NO";
    return setTimeout(() => { button.textContent = "COPY"; }, 1600);
  }
  if (button.dataset.op === "bookmark" && row) {
    bookmarks = await N.update("bookmarks", (rows) => [...rows, N.bookmark({kind: "system", label: name, system: name,
      coords: Array.isArray(row.position) ? row.position : null})]);
    draw();
  }
});

vc.on("journal", async (event) => {
  if (N.hear(here, event) === "system") {
    $("here").textContent = here.system;
    await fetchSystems();
  }
});
vc.on("message", async (data) => {
  if (!data || !data.changed) return;
  [bookmarks, log] = await Promise.all([N.load("bookmarks"), N.load("log")]);
  draw();
});
vc.on("commander", () => location.reload());

load();
