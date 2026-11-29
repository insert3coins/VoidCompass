// Flight Notebook's background (it runs while the plugin is on): it follows where you are, keeps the overlay
// showing what the notebook has for here, puts your notes where Void Compass shows those places (the Galactic Atlas
// and the minimap too), adds a cue to the Mission Directive where you left some, answers what you say in TALK, its
// shortcut keys and your stream chat's !bookmarks, and tells you when you arrive somewhere noted.
importScripts("/lib/notebook.js");
const N = self.Notebook;
const NOTE_COUNTS = {"None": 0, "One": 1, "Two": 2, "Three": 3};

let here = N.place();
let log = [];
let bookmarks = [];
let settings = {};
let shown = "";
let timer = 0;

async function reload() {
  [log, bookmarks] = await Promise.all([N.load("log"), N.load("bookmarks")]);
  schedule();
  publishPlaces();
  cue();
}

// -- the overlay --------------------------------------------------------------------------------
// Arrows to the spots you saved on the body below, your notes for here, a pinned note, the nearest bookmark.
function model() {
  const notes = N.notesFor(log, here).slice(0, NOTE_COUNTS[settings.overlay_notes] ?? 2)
    .map((row) => ({title: row.title || row.system, text: row.text.slice(0, 160), pinned: row.pinned}));
  const pinned = log.filter((row) => row.pinned && !N.same(row.system, here.system)).slice(0, 1)
    .map((row) => ({title: row.title || row.system, where: N.where(row)}));
  const spots = settings.overlay_spots === false ? [] : N.spots(bookmarks, here).slice(0, 4)
    .map((row) => ({label: row.label, distance: N.metresText(row.metres), bearing: row.bearing === null ? null : Math.round(row.bearing),
      turn: row.turn === null ? null : Math.round(row.turn), close: row.metres !== null && row.metres < 500}));
  const nearest = settings.overlay_nearest === false ? null : N.nearest(bookmarks, here)[0] || null;
  const inSystem = N.bookmarksIn(bookmarks, here.system).length;
  const empty = !notes.length && !spots.length && !inSystem && !pinned.length;
  if (empty && settings.overlay_quiet !== false) return null;
  return {system: here.system, body: here.body && !N.same(here.body, here.system) ? here.body : "", notes, pinned, spots,
    bookmarks: inSystem, nearest: nearest && {label: nearest.label, where: N.where(nearest), ly: N.lyText(nearest.ly)}};
}

function push() {
  timer = 0;
  const next = model();
  const key = JSON.stringify(next);
  if (key === shown) return;
  shown = key;
  (next ? vc.overlay.update(next, "here") : vc.overlay.clear("here")).catch((error) => vc.warn("Overlay not updated:", error));
}

function schedule() {
  if (!timer) timer = setTimeout(push, 400);
}

// -- in Void Compass's own overlays and pages ------------------------------------------------------
// Your notes and bookmarks, as notes on their places: Jump Info shows a system's as you jump there, Explore the
// system you're in, the Survey overlay and the System Map a body's.
// With a system's coordinates, a place shows on the Galactic Atlas and the minimap too.
function publishPlaces() {
  if (settings.places === false) return vc.places.set([]).catch(() => {});
  const known = new Map();
  for (const row of [...bookmarks, ...log]) if (row.coords && row.system) known.set(row.system.toLowerCase(), row.coords);
  const coords = (row) => row.coords || known.get(row.system.toLowerCase()) || undefined;
  const notes = log.filter((row) => row.system).map((row) => ({
    id: `log:${row.id}`, system: row.system, body: row.body, coords: coords(row),
    text: [row.title, row.text].filter(Boolean).join(": ").slice(0, 240), label: row.title || row.text.split(/[.!?\n]/)[0]}));
  const marks = bookmarks.filter((row) => row.system).map((row) => ({
    id: `mark:${row.id}`, system: row.system, body: row.kind === "system" ? "" : row.body, coords: coords(row),
    text: `Bookmark: ${row.label}${row.note ? `. ${row.note}` : ""}${row.kind === "surface" ? ` (${row.lat}, ${row.lon})` : ""}`.slice(0, 240),
    label: `★ ${row.label}`}));
  return vc.places.set([...notes, ...marks]).catch((error) => vc.warn("Notes on places not set:", error));
}

// A cue in the Mission Directive (and the Focused Log) while you're somewhere you left notes.
function cue() {
  const notes = N.notesFor(log, {...here, body: ""});
  const marks = N.bookmarksIn(bookmarks, here.system);
  if (settings.cue === false || !here.system || (!notes.length && !marks.length)) return vc.cues.clear("here").catch(() => {});
  const parts = [notes.length && `${notes.length} note${notes.length === 1 ? "" : "s"}`,
    marks.length && `${marks.length} bookmark${marks.length === 1 ? "" : "s"}`].filter(Boolean);
  const first = notes[0] || marks[0];
  return vc.cues.add({id: "here", title: `Your notebook: ${parts.join(" and ")} for ${here.system}`,
    detail: first.title || first.label || first.text || "", score: 55, minutes: 120}).catch(() => {});
}

// -- bookmarking where you are: from TALK and from its shortcut key -------------------------------------
async function bookmarkHere() {
  if (!here.system) return "I don't know where we are yet.";
  const body = here.body && !N.same(here.body, here.system) ? here.body : "";
  const spot = here.onSurface && body;
  bookmarks = await N.update("bookmarks", (rows) => [...rows, N.bookmark(spot
    ? {kind: "surface", label: `A spot on ${body}`, system: here.system, body, lat: Number(here.lat.toFixed(6)),
      lon: Number(here.lon.toFixed(6)), coords: here.coords}
    : {kind: "system", label: here.system, system: here.system, coords: here.coords})]);
  return spot ? `Bookmarked this spot on ${body}.` : `Bookmarked ${here.system}.`;
}

function nearestText() {
  const nearest = N.nearest(bookmarks, here)[0];
  return nearest ? `Your nearest bookmark is ${nearest.label}, ${N.where(nearest)}: ${N.lyText(nearest.ly)}.`
    : "No bookmark with coordinates yet.";
}

// -- what you say in TALK (plugin.json "commands") ----------------------------------------------------
const reply = (text) => vc.talk.reply(text).catch((error) => vc.warn("No reply:", error));

vc.on("command", async ({id, text}) => {
  if (id === "nearest") return reply(nearestText());
  if (id === "note") {
    const words = String(text || "").replace(/^[,:\s]+/, "").trim();
    if (!words) return reply("What should I write? Say: take a note, then the note.");
    log = await N.update("log", (rows) => [...rows, N.entry({text: words, system: here.system, coords: here.coords,
      body: here.body && !N.same(here.body, here.system) ? here.body : ""})]);
    return reply(here.system ? `Noted, for ${here.system}.` : "Noted.");
  }
  if (id === "bookmark") return reply(await bookmarkHere());
  if (id === "here") {
    const notes = N.notesFor(log, here);
    if (!notes.length) return reply(`Nothing in the notebook for ${here.system || "here"}.`);
    return reply(notes.slice(0, 2).map((row) => [row.title, row.text].filter(Boolean).join(": ")).join(" Also: ").slice(0, 380));
  }
  return undefined;
});

// -- its shortcut keys (plugin.json "hotkeys"; you choose the keys in Settings › Plugins) ----------------
vc.on("hotkey", async ({id}) => {
  if (id === "bookmark") return vc.notify("Flight Notebook", await bookmarkHere()).catch(() => {});
  if (id === "nearest") return vc.notify("Flight Notebook", nearestText(), {seconds: 8}).catch(() => {});
  return undefined;
});

// -- your stream chat's !bookmarks (plugin.json "stream"): only when you let it answer ----------------
vc.on("stream", ({id, ask}) => {
  if (id !== "bookmarks" || !settings.stream) return undefined;
  const count = bookmarks.length;
  const nearest = N.nearest(bookmarks, here)[0];
  const text = count ? `${count} bookmark${count === 1 ? "" : "s"} in the notebook${nearest
    ? `; the nearest is ${nearest.label}, ${N.lyText(nearest.ly)} away` : ""}.` : "No bookmarks in the notebook yet.";
  return vc.stream.reply(ask, text).catch((error) => vc.warn("No answer in chat:", error));
});

// -- arriving ---------------------------------------------------------------------------------------
// Arriving somewhere with notes or bookmarks, a cockpit notification says so (Settings › Plugins turns it off).
function arrived() {
  cue();
  if (settings.remind === false || !here.system) return;
  const notes = N.notesFor(log, {...here, body: ""}).length;
  const marks = N.bookmarksIn(bookmarks, here.system).length;
  if (!notes && !marks) return;
  const parts = [notes && `${notes} note${notes === 1 ? "" : "s"}`, marks && `${marks} bookmark${marks === 1 ? "" : "s"}`].filter(Boolean);
  vc.notify("Flight Notebook", `${parts.join(" and ")} for ${here.system}`).catch(() => {});
  if (settings.chime) vc.sound.play("sounds/arrive.wav", {volume: 0.6}).catch(() => {});
}

function approached() {
  if (settings.remind === false || !here.body) return;
  const count = bookmarks.filter((row) => row.kind === "surface" && N.same(row.body, here.body)).length;
  if (count) vc.notify("Flight Notebook", `${count} saved spot${count === 1 ? "" : "s"} on ${here.body}`).catch(() => {});
}

vc.on("journal", (event) => {
  const moved = N.hear(here, event);
  if (moved === "system") arrived();
  if (event.event === "ApproachBody") approached();
  if (moved) schedule();
});
vc.on("status", (status) => { if (N.hearStatus(here, status)) schedule(); });
vc.on("message", (data) => { if (data && data.changed) reload(); });
vc.on("settings", (next) => { settings = next || {}; shown = ""; reload(); });
vc.on("commander", () => start());

async function start() {
  settings = (await vc.settings.get()) || {};
  await N.migrate();
  here = await N.locate();
  shown = "";
  await reload();
}

start().catch((error) => vc.error("Flight Notebook didn't start:", error));
