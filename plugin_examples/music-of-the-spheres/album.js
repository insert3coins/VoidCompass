// ALBUM: the systems' songs you've kept (main.js keeps every system with a harmony; you keep the rest). Play one, save
// it as a WAV, open it in the orrery; or tick several for a medley, the soundtrack of a trip.
const Y = Synth;
const P = Spheres;
const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[ch]);
const fileOf = (name) => `album/${name.replace(/[^A-Za-z0-9 _.-]/g, "_").slice(0, 80)}.json`;
const MEDLEY_MOST = 12;
let album = [];
let ticked = new Set();
let playing = null;
let settings = {};

async function load() {
  settings = (await vc.settings.get().catch(() => ({}))) || {};
  album = (await vc.storage.get("album").catch(() => null)) || [];
  draw();
}

function draw() {
  $("rows").innerHTML = album.slice().reverse().map((row) => `<tr>
      <td><input type="checkbox" data-tick="${esc(row.name)}"${ticked.has(row.name) ? " checked" : ""}></td>
      <td><b>${esc(row.name)}</b></td><td>${esc(row.key)}</td><td class="num">${row.voices}</td>
      <td class="num">${row.harmonies ? `<b class="ms-ratio">♪ ${row.harmonies}</b>` : "—"}</td>
      <td><small>${esc(row.why === "harmony" ? "for its harmony" : "by you")} · ${esc(new Date(row.at).toLocaleDateString("en-GB"))}</small></td>
      <td class="num"><button type="button" class="ghost" data-play="${esc(row.name)}">PLAY</button>
        <button type="button" class="ghost" data-wav="${esc(row.name)}">WAV</button>
        <button type="button" class="ghost" data-open="${esc(row.name)}">ORRERY</button>
        <button type="button" class="ghost danger" data-remove="${esc(row.name)}">REMOVE</button></td></tr>`).join("")
    || `<tr><td colspan="7" class="vc-dim">Nothing kept yet. Systems where you find a harmony are kept for you; KEEP THE SYSTEM I'M IN keeps any.</td></tr>`;
}

async function songOf(name, long = settings.length === "Long") {
  const kept = await vc.files.readJSON(fileOf(name)).catch(() => null);
  if (!kept?.bodies?.length) return null;
  const song = P.signature(P.compose({name, bodies: kept.bodies}), long);
  return Y.render(song.events, song.seconds, {reverb: settings.reverb !== false});
}

async function medley() {
  const names = (ticked.size ? album.filter((row) => ticked.has(row.name)) : album.slice(-MEDLEY_MOST)).slice(-MEDLEY_MOST).map((row) => row.name);
  $("state").textContent = `Writing a medley of ${names.length} song${names.length === 1 ? "" : "s"}…`;
  const pieces = [];
  for (const name of names) {
    const piece = await songOf(name, false);
    if (piece) pieces.push(piece);
    await new Promise((done) => setTimeout(done, 0));
  }
  $("state").textContent = pieces.length ? `A medley of ${pieces.length}: ${names.join(", ")}.` : "Nothing to play.";
  return pieces.length ? Y.join(pieces) : null;
}

document.addEventListener("click", async (event) => {
  const target = event.target;
  if (target.dataset.tick !== undefined) {
    if (target.checked) ticked.add(target.dataset.tick); else ticked.delete(target.dataset.tick);
    return;
  }
  if (target.id === "all") {
    ticked = target.checked ? new Set(album.map((row) => row.name)) : new Set();
    draw();
    return;
  }
  const volume = (settings.volume ?? 55) / 100;
  if (target.dataset.play) {
    playing?.stop();
    const piece = await songOf(target.dataset.play);
    if (piece) playing = Player.playPiece(piece, volume);
  } else if (target.dataset.wav) {
    const piece = await songOf(target.dataset.wav);
    if (piece) $("state").textContent = await Player.download(piece, `${target.dataset.wav} (Music of the Spheres)`)
      .then((where) => `Saved in ${where}`, (error) => `It wasn't saved: ${error.message || error}`);
  } else if (target.dataset.open) {
    await vc.storage.set("orrery", {name: target.dataset.open});
    vc.send({orrery: target.dataset.open}).catch(() => {});
    target.textContent = "IN THE ORRERY TAB";
  } else if (target.dataset.remove) {
    const name = target.dataset.remove;
    album = album.filter((row) => row.name !== name);
    await vc.storage.set("album", album);
    await vc.files.remove(fileOf(name)).catch(() => {});
    draw();
  } else if (target.id === "medley") {
    playing?.stop();
    const piece = await medley();
    if (piece) playing = Player.playPiece(piece, volume);
  } else if (target.id === "medley-wav") {
    const piece = await medley();
    if (piece) $("state").textContent = await Player.download(piece, "A medley (Music of the Spheres)")
      .then((where) => `Saved in ${where}`, (error) => `It wasn't saved: ${error.message || error}`);
  } else if (target.id === "stop") {
    playing?.stop();
  } else if (target.id === "keep-here") {
    const here = await vc.storage.get("system");
    if (!here?.bodies?.length) { $("state").textContent = "Nothing scanned here yet."; return; }
    const score = P.compose(here);
    await vc.files.write(fileOf(here.name), {name: here.name, coords: here.coords || null, bodies: here.bodies});
    album = album.filter((row) => row.name !== here.name).concat({name: here.name, key: score.key.name, voices: score.voices.length,
      harmonies: score.harmonies.length, why: "you", at: Date.now(), file: fileOf(here.name)}).slice(-300);
    await vc.storage.set("album", album);
    $("state").textContent = `Kept ${here.name}.`;
    draw();
  }
});
vc.on("message", (data) => { if (data?.album) load(); });
vc.on("settings", (next) => { settings = next || {}; });
vc.on("commander", load);
load();
