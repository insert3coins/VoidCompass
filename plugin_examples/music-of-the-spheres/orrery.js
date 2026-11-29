// ORRERY: the system as it plays. Each world goes round its star at the pace of its music, and sounds as it crosses the
// line at the top; moons circle their planets; harmonies are linked. Its voices are listed beside it: click one to
// quiet it. ITS SIGNATURE plays the short tune main.js plays you; SAVE A MINUTE AS WAV saves the live piece.
const Y = Synth;
const P = Spheres;
const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[ch]);
const COLOURS = {gas: "#e8b57a", lifegas: "#c6e07a", earthlike: "#59d39a", water: "#5aa8f0", ammonia: "#c49cf0", metalrich: "#f0c060",
  metal: "#d8b48a", rockyice: "#b8d4e8", ice: "#dff3ff", rock: "#b59a86", star: "#ffd27a"};
const STAR_COLOURS = {O: "#9bb0ff", B: "#aabfff", A: "#cad7ff", F: "#f8f7ff", G: "#fff4ea", K: "#ffd2a1", M: "#ffad6b", L: "#d0653a",
  T: "#a8452e", Y: "#7a3a2a", D: "#e9f2ff", N: "#bfe4ff", H: "#222", W: "#c2d4ff", C: "#ff7a4a", S: "#ff9a5a", MS: "#ff9a5a", TTS: "#ffcf8a", AeBe: "#dfe8ff"};

let settings = {};
let mine = null;          // the system you're in (main.js keeps it)
let looked = null;        // a system you listened to by name
let score = null;
let live = null;
let playingPiece = null;
let muted = new Set();
let hits = new Map();     // voice name -> when it last sounded (ms)
let layout = null;

const system = () => looked || mine;

async function load() {
  settings = (await vc.settings.get().catch(() => ({}))) || {};
  $("tempo").value = settings.tempo || 96;
  $("tempo-text").textContent = $("tempo").value;
  $("volume").value = settings.volume ?? 55;
  $("keep-time").checked = settings.keep_time !== false;
  mine = await vc.storage.get("system").catch(() => null);
  const asked = await vc.storage.get("orrery").catch(() => null);
  if (asked?.name) await open(asked.name);
  else await compose();
  requestAnimationFrame(frame);
}

/** The score of what's shown: yours, filled out from EDSM where you haven't scanned. */
async function compose() {
  const sys = system();
  $("back").hidden = !looked;
  $("kicker").textContent = looked ? "LISTENING TO" : "THE SYSTEM YOU'RE IN";
  if (!sys) {
    $("name").textContent = "Somewhere unknown";
    $("key").textContent = "Jump somewhere, or listen to any system by name.";
    score = null;
    draw();
    return;
  }
  let bodies = sys.bodies || [];
  if (!looked && bodies.filter((body) => !body.star).length < 2) {
    const answer = await vc.galaxy.bodies(sys.name).catch(() => null);
    const theirs = (answer?.bodies || []).map(P.fromEdsm);
    if (theirs.length) {
      bodies = P.merge(bodies, theirs);
      $("state").textContent = "Filled out from EDSM where you haven't scanned.";
    }
  }
  score = P.compose({name: sys.name, bodies});
  $("name").textContent = sys.name;
  draw();
  if (live) restart();
}

async function open(name) {
  const kept = await vc.files.readJSON(`album/${name.replace(/[^A-Za-z0-9 _.-]/g, "_").slice(0, 80)}.json`).catch(() => null);
  if (kept?.bodies?.length) {
    looked = {name: kept.name, bodies: kept.bodies};
  } else {
    $("state").textContent = `Asking EDSM for ${name}…`;
    const answer = await vc.galaxy.bodies(name).catch((error) => ({error}));
    const bodies = (answer?.bodies || []).map(P.fromEdsm);
    if (!bodies.length) {
      $("state").textContent = answer?.error ? `EDSM didn't answer: ${answer.error.message || answer.error}` : `EDSM knows no bodies for ${name}.`;
      return;
    }
    looked = {name: answer.name || name, bodies};
    $("state").textContent = "";
  }
  await vc.storage.remove("orrery").catch(() => {});
  muted = new Set();
  await compose();
}

// -- the list and the words -----------------------------------------------------------------------------------------------
function draw() {
  if (!score) {
    $("voices").innerHTML = "";
    $("empty").hidden = false;
    $("harmonies-card").hidden = true;
    return;
  }
  $("key").innerHTML = `In <b>${esc(score.key.name)}</b>${score.main ? `, set by its ${esc(P.starWords(score.main))}` : ""} · ${score.voices.length} voice${score.voices.length === 1 ? "" : "s"}`;
  $("empty").hidden = score.voices.length > 0;
  $("voices").innerHTML = score.voices.map((voice) => {
    const badges = [voice.harmony ? "♪" : "", voice.rings ? "◌ rings" : "", voice.bio ? `✿ ${voice.bio}` : "", voice.terraform ? "terraformable" : "",
      voice.tidal ? "tidally locked" : "", voice.moon ? "moon" : ""].filter(Boolean);
    return `<tr data-voice="${esc(voice.name)}" class="${muted.has(voice.name) ? "muted" : ""}">
      <td><i class="ms-dot" style="background:${voice.pulsar ? "#bfe4ff" : COLOURS[voice.family] || "#ccc"}"></i></td>
      <td><b>${esc(voice.short)}</b>${badges.length ? `<br><small>${esc(badges.join(" · "))}</small>` : ""}</td>
      <td>${esc(voice.words)}</td><td>${esc(voice.note)}</td>
      <td class="num">${voice.period_d ? esc(yearText(voice.period_d)) : "—"}</td>
      <td class="num"><small class="vc-dim">every ${esc(P.timing(voice, $("keep-time").checked).beats)} beat${P.timing(voice, $("keep-time").checked).beats === 1 ? "" : "s"}</small></td></tr>`;
  }).join("");
  $("harmonies-card").hidden = !score.harmonies.length;
  $("harmonies").innerHTML = score.harmonies.map((row) => `<li><b>${esc(row.ratio)}</b> ${esc(P.harmonyText(row))}</li>`).join("");
}

function yearText(days) {
  if (days < 1) return `${(days * 24).toFixed(1)} h`;
  if (days < 400) return `${days.toFixed(days < 10 ? 2 : 1)} d`;
  return `${(days / 365.25).toFixed(1)} y`;
}

// -- the orrery ---------------------------------------------------------------------------------------------------------------
function place() {
  const canvas = $("orrery");
  const size = canvas.clientWidth;
  const planets = score.voices.filter((voice) => !voice.moon && !voice.pulsar);
  const moons = score.voices.filter((voice) => voice.moon);
  const radius = new Map();
  const ring = (size / 2) - 26;
  // Nearest innermost: the voices are ordered farthest first, so the ladder runs outwards from the star.
  const order = [...planets].reverse();
  order.forEach((voice, i) => radius.set(voice.name, 34 + ((ring - 34) * (i + 1)) / Math.max(1, order.length)));
  const parentOf = new Map();
  for (const moon of moons) {
    const body = (system()?.bodies || []).find((row) => row.name === moon.name);
    const parentId = body ? Number(String(body.parent).split(":")[1]) : NaN;
    const parent = (system()?.bodies || []).find((row) => row.id === parentId);
    parentOf.set(moon.name, parent?.name || "");
  }
  return {size, radius, parentOf, moonIndex: new Map(moons.map((moon, i) => [moon.name, moons.filter((other) => parentOf.get(other.name) === parentOf.get(moon.name)).indexOf(moon)]))};
}

function angleOf(voice, seconds, bpm) {
  const {beats, first} = P.timing(voice, $("keep-time").checked);
  const beat = (seconds * bpm) / 60;
  const fraction = (((beat - first) / beats) % 1 + 1) % 1;
  return fraction * Math.PI * 2 - Math.PI / 2;
}

function frame() {
  requestAnimationFrame(frame);
  const canvas = $("orrery");
  if (!score || !canvas.clientWidth) return;
  const ratio = devicePixelRatio || 1;
  const size = canvas.clientWidth;
  if (canvas.width !== Math.round(size * ratio)) { canvas.width = Math.round(size * ratio); canvas.height = Math.round(size * ratio); layout = null; }
  if (!layout || layout.score !== score) layout = {...place(), score};
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;
  const bpm = Number($("tempo").value);
  // Without music, the orrery turns slowly on its own.
  const seconds = live?.playing ? live.time() : performance.now() / 1000 / 3;
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#00d1ff";
  // The line each world sounds on.
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.35;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(cx, cy - 18);
  ctx.lineTo(cx, 8);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  // The star.
  const code = (score.key.code || "G").replace(/^(super)?giant:/, "");
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 26);
  glow.addColorStop(0, STAR_COLOURS[code] || "#fff4ea");
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.fill();
  if (code === "H") { ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill(); }
  const where = new Map();
  const now = performance.now();
  for (const voice of score.voices) {
    if (voice.pulsar) continue;
    const angle = angleOf(voice, seconds, bpm);
    let x;
    let y;
    if (voice.moon) {
      const parent = where.get(layout.parentOf.get(voice.name));
      if (!parent) continue;
      const r = 12 + 7 * (layout.moonIndex.get(voice.name) || 0);
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.beginPath();
      ctx.arc(parent[0], parent[1], r, 0, Math.PI * 2);
      ctx.stroke();
      x = parent[0] + Math.cos(angle) * r;
      y = parent[1] + Math.sin(angle) * r;
    } else {
      const r = layout.radius.get(voice.name);
      ctx.strokeStyle = voice.harmony ? accent : "rgba(255,255,255,0.12)";
      ctx.globalAlpha = voice.harmony ? 0.45 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      x = cx + Math.cos(angle) * r;
      y = cy + Math.sin(angle) * r;
    }
    where.set(voice.name, [x, y]);
    const quiet = muted.has(voice.name);
    const dot = voice.family === "gas" || voice.family === "lifegas" ? 6.5 : voice.moon ? 2.6 : 4.2;
    const since = now - (hits.get(voice.name) || -1e9);
    if (since < 900 && !quiet) {
      ctx.strokeStyle = COLOURS[voice.family] || "#fff";
      ctx.globalAlpha = 1 - since / 900;
      ctx.beginPath();
      ctx.arc(x, y, dot + 4 + since / 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (voice.rings) {
      ctx.strokeStyle = "rgba(230,220,200,0.6)";
      ctx.beginPath();
      ctx.ellipse(x, y, dot + 5, dot * 0.45 + 1, -0.4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = quiet ? "rgba(140,150,160,0.35)" : COLOURS[voice.family] || "#ddd";
    ctx.beginPath();
    ctx.arc(x, y, dot, 0, Math.PI * 2);
    ctx.fill();
    if (voice.bio) { ctx.fillStyle = "#59d39a"; ctx.beginPath(); ctx.arc(x + dot + 2, y - dot - 1, 1.8, 0, Math.PI * 2); ctx.fill(); }
    if (!voice.moon) {
      ctx.fillStyle = "rgba(220,235,243,0.55)";
      ctx.font = "10px Consolas, monospace";
      ctx.fillText(voice.short, x + dot + 4, y + 3);
    }
  }
  // Harmonies: a line between the worlds in step.
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.5;
  for (const harmony of score.harmonies.filter((row) => row.bodies.length >= 2)) {
    ctx.beginPath();
    harmony.bodies.forEach((name, i) => {
      const at = where.get(name);
      if (at) (i ? ctx.lineTo(at[0], at[1]) : ctx.moveTo(at[0], at[1]));
    });
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  $("caption").textContent = live?.playing ? `${bpm} BEATS A MINUTE · EACH WORLD SOUNDS AT THE TOP OF ITS CIRCLE` : "PRESS PLAY TO HEAR IT";
}

// -- playing -----------------------------------------------------------------------------------------------------------------
function options() {
  return {bpm: Number($("tempo").value), keepTime: $("keep-time").checked, muted, reverb: settings.reverb !== false,
    volume: Number($("volume").value) / 100, onNote: (name) => hits.set(name, performance.now())};
}

function restart() {
  live?.stop();
  live = new Player.Live(score, options());
  live.start();
}

$("play").addEventListener("click", () => {
  if (!score) return;
  playingPiece?.stop();
  if (live?.playing) {
    live.stop();
    $("play").textContent = "▶ PLAY";
  } else {
    restart();
    $("play").textContent = "■ STOP";
  }
});
$("signature").addEventListener("click", () => {
  if (!score) return;
  live?.stop();
  $("play").textContent = "▶ PLAY";
  playingPiece?.stop();
  const song = P.signature(score, settings.length === "Long");
  playingPiece = Player.playPiece(Y.render(song.events, song.seconds, {reverb: settings.reverb !== false}), Number($("volume").value) / 100);
  // The worlds flash as they sound in it.
  for (const event of song.events) if (event.instrument !== "drone") setTimeout(() => {
    const voice = score.voices.find((row) => row.midi === event.midi && row.instrument === event.instrument);
    if (voice) hits.set(voice.name, performance.now());
  }, event.at * 1000);
});
$("tempo").addEventListener("input", () => {
  $("tempo-text").textContent = $("tempo").value;
  live?.setTempo(Number($("tempo").value));
});
$("volume").addEventListener("input", () => live?.setVolume(Number($("volume").value) / 100));
$("keep-time").addEventListener("change", () => { draw(); if (live?.playing) restart(); });
$("voices").addEventListener("click", (event) => {
  const row = event.target.closest("[data-voice]");
  if (!row) return;
  const name = row.dataset.voice;
  if (muted.has(name)) muted.delete(name); else muted.add(name);
  live?.mutesChanged();
  draw();
});
$("wav").addEventListener("click", () => {
  if (!score) return;
  $("state").textContent = "Writing a minute of it…";
  setTimeout(async () => {
    const piece = Y.render(P.events(score, 0, 60, Number($("tempo").value), {keepTime: $("keep-time").checked, muted}), 61,
      {reverb: settings.reverb !== false});
    $("state").textContent = await Player.download(piece, `${score.system} (Music of the Spheres)`)
      .then((where) => `Saved in ${where}`, (error) => `It wasn't saved: ${error.message || error}`);
  }, 30);
});
$("keep").addEventListener("click", async () => {
  const sys = system();
  if (!sys) return;
  await vc.files.write(`album/${sys.name.replace(/[^A-Za-z0-9 _.-]/g, "_").slice(0, 80)}.json`, {name: sys.name, coords: sys.coords || null, bodies: score ? (sys.bodies || []) : []});
  const album = (await vc.storage.get("album")) || [];
  const row = {name: sys.name, key: score?.key.name || "", voices: score?.voices.length || 0, harmonies: score?.harmonies.length || 0,
    why: "you", at: Date.now(), file: `album/${sys.name.replace(/[^A-Za-z0-9 _.-]/g, "_").slice(0, 80)}.json`};
  await vc.storage.set("album", album.filter((item) => item.name !== sys.name).concat(row).slice(-300));
  vc.send({album: true}).catch(() => {});
  $("state").textContent = `Kept ${sys.name} in your album.`;
});
$("look").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("look-name").value.trim();
  if (name) open(name);
});
$("back").addEventListener("click", () => { looked = null; muted = new Set(); $("state").textContent = ""; compose(); });

vc.on("message", async (data) => {
  if (data?.system && !looked) {
    const before = mine?.bodies?.length || 0;
    mine = await vc.storage.get("system");
    if (mine?.bodies?.length !== before || !score || score.system !== mine?.name) compose();
  }
  if (data?.orrery) open(data.orrery);
});
vc.on("settings", (next) => { settings = next || {}; });
vc.on("commander", () => { looked = null; load(); });
addEventListener("resize", () => { layout = null; });

load().catch((error) => { $("key").textContent = `Couldn't listen: ${error.message || error}`; });
