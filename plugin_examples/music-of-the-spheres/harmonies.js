// HARMONIES: every resonance you've found in a system's orbits, rarest first if you like; play a system's signature,
// or open it in the orrery.
const Y = Synth;
const P = Spheres;
const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[ch]);
const KINDS = {all: "All", orbit: "Two worlds", chain: "Chains", laplace: "Laplace chains", spin: "Spin-orbit"};
let harmonies = [];
let kind = "all";
let playing = null;

async function load() {
  harmonies = (await vc.storage.get("harmonies").catch(() => null)) || [];
  draw();
}

function draw() {
  const systems = new Set(harmonies.map((row) => row.system));
  $("total").textContent = harmonies.length.toLocaleString("en-GB");
  $("systems").textContent = systems.size.toLocaleString("en-GB");
  $("laplace").textContent = harmonies.filter((row) => row.kind === "laplace").length.toLocaleString("en-GB");
  $("spin").textContent = harmonies.filter((row) => row.kind === "spin").length.toLocaleString("en-GB");
  $("chips").innerHTML = Object.entries(KINDS).map(([key, label]) => {
    const count = key === "all" ? harmonies.length : harmonies.filter((row) => row.kind === key).length;
    return `<button type="button" class="ms-chip${kind === key ? " on" : ""}" data-kind="${key}">${esc(label)} ${count}</button>`;
  }).join("");
  const rows = harmonies.filter((row) => kind === "all" || row.kind === kind).slice().reverse();
  $("rows").innerHTML = rows.map((row) => `<tr class="ms-${esc(row.kind)}">
      <td>${esc(new Date(row.at).toLocaleDateString("en-GB"))}</td>
      <td><b>${esc(row.system)}</b></td>
      <td><b class="ms-ratio">${esc(row.ratio)}</b> ${row.kind === "laplace" ? "<span class=\"ms-rare\">RARE</span>" : ""}</td>
      <td>${esc(P.harmonyText(row))}</td>
      <td class="num"><button type="button" class="ghost" data-play="${esc(row.system)}">PLAY</button>
        <button type="button" class="ghost" data-open="${esc(row.system)}">ORRERY</button></td></tr>`).join("")
    || `<tr><td colspan="5" class="vc-dim">No harmonies yet. They're rare: scan systems with many worlds, and gas giants with many moons.</td></tr>`;
}

async function playSystem(name) {
  playing?.stop();
  const kept = await vc.files.readJSON(`album/${name.replace(/[^A-Za-z0-9 _.-]/g, "_").slice(0, 80)}.json`).catch(() => null);
  let bodies = kept?.bodies || [];
  if (!bodies.length) bodies = ((await vc.galaxy.bodies(name).catch(() => null))?.bodies || []).map(P.fromEdsm);
  if (!bodies.length) return;
  const settings = (await vc.settings.get().catch(() => ({}))) || {};
  const song = P.signature(P.compose({name, bodies}), settings.length === "Long");
  playing = Player.playPiece(Y.render(song.events, song.seconds, {reverb: settings.reverb !== false}), (settings.volume ?? 55) / 100);
}

document.addEventListener("click", async (event) => {
  const chip = event.target.closest("[data-kind]");
  if (chip) { kind = chip.dataset.kind; draw(); return; }
  const play = event.target.closest("[data-play]");
  if (play) { playSystem(play.dataset.play); return; }
  const open = event.target.closest("[data-open]");
  if (open) {
    await vc.storage.set("orrery", {name: open.dataset.open});
    vc.send({orrery: open.dataset.open}).catch(() => {});
    open.textContent = "IN THE ORRERY TAB";
  }
});
vc.on("message", (data) => { if (data?.harmonies) load(); });
vc.on("commander", load);
load();
