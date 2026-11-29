// BACKUP: backups Void Compass keeps with this commander's profile (vc.files), an export to a file of your own, and
// reading one back (merged with yours, or in place of it).
const N = Notebook;
const $ = (id) => document.getElementById(id);
const KEPT = "backups/";
let chosen = null;
let confirmReplace = false;
let confirmDelete = "";

async function counts() {
  const [log, bookmarks, checklist, used] = await Promise.all([N.load("log"), N.load("bookmarks"), N.load("checklist"), N.usage()]);
  $("notes").textContent = String(log.length);
  $("bookmarks").textContent = String(bookmarks.length);
  $("checklist").textContent = String(checklist.length);
  const percent = Math.min(100, Math.round(used.share * 1000) / 10);
  $("used").textContent = `${percent}%`;
  $("meter").style.width = `${percent}%`;
  $("meter").classList.toggle("high", percent >= 80);
}

// -- kept by Void Compass -------------------------------------------------------------------------
async function kept() {
  const listing = await vc.files.list().catch(() => ({files: []}));
  const rows = (listing.files || []).filter((row) => row.name.startsWith(KEPT)).reverse();
  $("kept").innerHTML = rows.length ? rows.map((row) => `<tr data-name="${N.escape(row.name)}">
      <td>${N.escape(row.name.slice(KEPT.length).replace(/\.json$/, ""))}</td>
      <td class="num">${Math.max(1, Math.round(row.bytes / 1024))} KB</td>
      <td class="nb-actions"><button type="button" class="ghost" data-op="restore">RESTORE</button>
        <button type="button" class="ghost danger" data-op="delete">${confirmDelete === row.name ? "SURE?" : "DELETE"}</button></td></tr>`).join("")
    : `<tr><td colspan="3" class="vc-dim">None yet.</td></tr>`;
}

$("keep").addEventListener("click", async () => {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  try {
    await vc.files.write(`${KEPT}flight-notebook-${stamp}.json`, await N.exportAll());
    $("kept-state").textContent = "Kept.";
  } catch (error) {
    $("kept-state").textContent = `Not kept: ${error.message}`;
  }
  kept();
});

$("kept").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-op]");
  if (!button) return;
  const name = button.closest("[data-name]").dataset.name;
  if (button.dataset.op === "restore") {
    try {
      const done = await N.importAll(await vc.files.readJSON(name), "merge");
      $("kept-state").textContent = `Restored: ${done.log} notes and ${done.bookmarks} bookmarks merged with yours.`;
      counts();
    } catch (error) {
      $("kept-state").textContent = `Not restored: ${error.message}`;
    }
    return;
  }
  if (confirmDelete !== name) {
    confirmDelete = name;
    return kept();
  }
  confirmDelete = "";
  await vc.files.remove(name);
  kept();
});

// -- export and import ----------------------------------------------------------------------------
$("export").addEventListener("click", async () => {
  const data = await N.exportAll();
  const blob = new Blob([JSON.stringify(data, null, 2)], {type: "application/json"});
  $("exported").textContent = await vc.files.save(`flight-notebook-${new Date().toISOString().slice(0, 10)}.json`, blob)
    .then((kept) => `Saved in ${kept.folder}/${kept.name}`, (error) => `It wasn't saved: ${error.message || error}`);
});

$("file").addEventListener("change", async () => {
  chosen = null;
  confirmReplace = false;
  $("replace").textContent = "REPLACE";
  const file = $("file").files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || data.app !== "Flight Notebook") throw new Error("not a Flight Notebook backup");
    chosen = data;
    $("state").textContent = `${(data.log || []).length} notes and ${(data.bookmarks || []).length} bookmarks, exported ${N.whenText(Date.parse(data.exported))}.`;
  } catch (error) {
    $("state").textContent = `That file can't be read: ${error.message}.`;
  }
  $("merge").disabled = $("replace").disabled = !chosen;
});

async function bring(mode) {
  try {
    const done = await N.importAll(chosen, mode);
    $("state").textContent = `Done: ${done.log} notes and ${done.bookmarks} bookmarks ${mode === "replace" ? "in place of what was here" : "merged with yours"}.`;
    await counts();
  } catch (error) {
    $("state").textContent = /full/i.test(error.message) ? "That's more than the notebook can hold." : `Not imported: ${error.message}`;
  }
}

$("merge").addEventListener("click", () => chosen && bring("merge"));
$("replace").addEventListener("click", () => {
  if (!chosen) return;
  if (!confirmReplace) {
    confirmReplace = true;
    $("replace").textContent = "SURE? REPLACE";
    return;
  }
  confirmReplace = false;
  $("replace").textContent = "REPLACE";
  bring("replace");
});

vc.on("message", (data) => { if (data && data.changed) counts(); });
vc.on("commander", () => location.reload());
counts();
kept();
