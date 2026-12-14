/** The ship's pulse: the line in the header between the wordmark and COMMS.
 * Resting, it's the journal over the last ten minutes, scrolling left: a beat
 * for each event, as tall as it mattered, in the orb's colour for it (a red
 * spike for danger), named on hover; a click opens the Journal Log. When
 * there's more going on, the line shows it instead, in this order: danger,
 * the jump, the drive charging, you talking to your companion (your mic),
 * your companion speaking (their voice), and the music while it plays (if
 * Settings › Appearance lets it). Drawn on a canvas, quickly only while
 * something moves; still frames with reduced motion. */
import {pulseFeed} from "./console-face.js";

const WINDOW_S = 600;
const ACTIVE_FPS = 30;
const RESTING_FPS = 8;
const TONES = {accent: "--accent", orange: "--orange", green: "--green", yellow: "--yellow", red: "--red", muted: "--muted"};
const NAMES = {FSDJump: "Jump", CarrierJump: "Carrier jump", Scan: "Scan", FSSDiscoveryScan: "Honk", FSSAllBodiesFound: "System complete",
  SAAScanComplete: "Mapped", SAASignalsFound: "Signals", FSSBodySignals: "Signals", ScanOrganic: "Bio sample", CodexEntry: "Codex",
  Docked: "Docked", Undocked: "Undocked", Touchdown: "Touchdown", Liftoff: "Liftoff", ApproachBody: "Approach", LeaveBody: "Leaving",
  SupercruiseEntry: "Supercruise", SupercruiseExit: "Drop", Interdicted: "Interdicted", ReceiveText: "Message", MarketSell: "Sold",
  MarketBuy: "Bought", MiningRefined: "Refined", SellExplorationData: "Data sold", MultiSellExplorationData: "Data sold",
  FuelScoop: "Fuel scooped", Died: "Destroyed", HullDamage: "Hull damage", ShieldState: "Shields", FSDTarget: "Target",
  StartJump: "Charging", Location: "Location", Bounty: "Bounty", MissionAccepted: "Mission", MissionCompleted: "Mission done"};

let host = null;
let canvas = null;
let ctx = null;
let tip = null;
let frame = 0;
let timer = 0;
let lastDraw = 0;
let colours = {};
let coloursAt = 0;
let mode = "resting";
let modeSince = 0;
let width = 0;
let height = 0;
let placed = [];
const voice = [];
const streaks = [];

const reduced = () => document.body.classList.contains("reduced-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches;
const visible = () => host?.isConnected && host.getClientRects().length > 0 && !document.hidden;
const nameOf = (event) => NAMES[event] || String(event || "Journal").replace(/([a-z])([A-Z])/g, "$1 $2");

function readColours(now) {
  if (now - coloursAt < 1000 && colours.accent) return;
  coloursAt = now;
  const css = getComputedStyle(document.documentElement);
  for (const [tone, name] of Object.entries(TONES)) colours[tone] = css.getPropertyValue(name).trim() || "#00d1ff";
}

function resize() {
  const box = host.getBoundingClientRect();
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  width = Math.max(1, box.width);
  height = Math.max(1, box.height);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

// The Turn of the Year (5.9.1): with the crew gathered for it, the last minute counts down and midnight bursts.
const COUNTDOWN_S = 60;
const FIREWORKS_S = 30;
let turned = 0;
function turnMoment(feed) {
  const turn = feed.turn;
  if (!turn?.shown || !Number(turn.at)) return "";
  const left = Number(turn.at) - Date.now() / 1000;
  return left > 0 && left <= COUNTDOWN_S ? "countdown" : left <= 0 && left > -FIREWORKS_S ? "fireworks" : "";
}

function pickMode(feed) {
  const live = feed.live || {};
  const vitals = live.vitals || {};
  const hearing = live.hearing && ["listening", "opening", "test", "hearing", "working", "transcribing"].includes(live.hearing.stage);
  return vitals.danger ? "danger" : vitals.jumping ? "jump" : vitals.fsd_charging ? "charging" : turnMoment(feed)
    || (hearing ? "listening" : live.speech ? "speaking" : feed.music && live.playing && (live.wave?.length || live.bands?.length) ? "music" : "resting");
}

function line(points, colour, alpha = 1, widthPx = 1.2, glow = 0) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = colour;
  ctx.lineWidth = widthPx;
  ctx.lineJoin = "round";
  if (glow) { ctx.shadowColor = colour; ctx.shadowBlur = glow; }
  ctx.beginPath();
  points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.restore();
}

// The journal's beats, over the last ten minutes; faint when another mode has the line.
function drawBeats(feed, now, faint) {
  const mid = height * .58;
  line([[0, mid], [width, mid]], colours.accent, faint ? .12 : .28);
  placed = [];
  for (const beat of feed.beats) {
    const age = now / 1000 - Number(beat.at);
    if (age < 0 || age > WINDOW_S) continue;
    const x = width - 8 - age / WINDOW_S * (width - 16);
    const tall = (.22 + Math.min(1, Number(beat.weight) || 0) * .78) * height * (beat.rare ? .5 : .42);
    const colour = colours[beat.tone] || colours.accent;
    const fade = 1 - age / WINDOW_S * .55;
    line([[x - 7, mid], [x - 3.5, mid + tall * .22], [x, mid - tall], [x + 3, mid + tall * .38], [x + 6.5, mid]],
      colour, (faint ? .25 : .95) * fade, 1.3, faint ? 0 : 6);
    if (beat.rare && !faint) {
      ctx.save();
      ctx.fillStyle = colour;
      ctx.shadowColor = colour;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(x, mid - tall - 3, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    placed.push({x, beat});
  }
  // Life along the line between beats, every few seconds.
  if (!faint && !reduced()) {
    const at = (now % 5200) / 5200;
    const x = at * width;
    const gradient = ctx.createLinearGradient(x - 60, 0, x + 6, 0);
    gradient.addColorStop(0, "transparent");
    gradient.addColorStop(1, colours.accent);
    line([[Math.max(0, x - 60), mid], [x, mid]], gradient, .7, 1.6);
  }
}

// A voice: bars from the right, the newest first, as loud as it is.
function drawVoice(level, colour, now) {
  const target = Math.max(0, Math.min(1, Number(level) || 0));
  const previous = voice.length ? voice[voice.length - 1] : 0;
  const wobble = reduced() ? 0 : (Math.sin(now / 47) + Math.sin(now / 31)) * .08 * target;
  voice.push(Math.max(0, previous * .45 + target * .55 + wobble));
  const bars = Math.floor(width / 5);
  while (voice.length > bars) voice.shift();
  const mid = height * .5;
  ctx.save();
  ctx.fillStyle = colour;
  ctx.shadowColor = colour;
  ctx.shadowBlur = 6;
  voice.forEach((amp, index) => {
    const x = width - (voice.length - index) * 5;
    const tall = Math.max(1, amp * height * .44);
    ctx.globalAlpha = .35 + .65 * (index / voice.length);
    ctx.fillRect(x, mid - tall, 3, tall * 2);
  });
  ctx.restore();
}

// The drive charging: the line fills to the right, trembling more as it goes.
function drawCharge(now) {
  const done = Math.min(1, (now - modeSince) / 5000);
  const mid = height * .55;
  const points = [];
  for (let x = 0; x <= width * done; x += 3) {
    const shake = reduced() ? 0 : Math.sin(x / 6 + now / 40) * (x / width) * height * .18 * done;
    points.push([x, mid + shake]);
  }
  line([[0, mid], [width, mid]], colours.orange, .2);
  if (points.length > 1) line(points, colours.orange, .95, 1.6, 8);
  ctx.save();
  ctx.fillStyle = colours.orange;
  ctx.shadowColor = colours.orange;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(width * done, mid, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Witch space: streaks rushing past.
function drawJump(now, dt) {
  while (streaks.length < 26) streaks.push({x: Math.random() * width, y: Math.random() * height, length: 18 + Math.random() * 50, speed: .6 + Math.random() * 1.2});
  ctx.save();
  ctx.strokeStyle = colours.accent;
  ctx.shadowColor = colours.accent;
  ctx.shadowBlur = 6;
  for (const streak of streaks) {
    if (!reduced()) streak.x -= streak.speed * width * dt / 1000;
    if (streak.x + streak.length < 0) Object.assign(streak, {x: width + Math.random() * 40, y: Math.random() * height});
    ctx.globalAlpha = .35 + streak.speed * .35;
    ctx.lineWidth = 1 + streak.speed * .5;
    ctx.beginPath();
    ctx.moveTo(streak.x, streak.y);
    ctx.lineTo(streak.x + streak.length, streak.y);
    ctx.stroke();
  }
  ctx.restore();
}

// Danger: a racing red trace.
function drawDanger(now) {
  const mid = height * .58;
  const shift = reduced() ? 0 : (now / 1000 * 140) % 64;
  const points = [[0, mid]];
  for (let x = -shift; x < width + 64; x += 64) {
    points.push([x + 26, mid], [x + 30, mid + height * .1], [x + 34, mid - height * .4], [x + 38, mid + height * .2], [x + 42, mid]);
  }
  points.push([width, mid]);
  line(points.filter(([x]) => x >= 0 && x <= width), colours.red, .95, 1.4, 8);
}

// The music: its waveform across the line, swelling with the bass.
function drawMusic(live) {
  const bands = Array.isArray(live.bands) ? live.bands : [];
  const low = bands.slice(0, Math.max(1, Math.round(bands.length / 6)));
  const bass = low.length ? low.reduce((sum, value) => sum + Number(value || 0), 0) / low.length / 255 : 0;
  const mid = height * .55;
  const wave = Array.isArray(live.wave) && live.wave.length > 1 ? live.wave : null;
  const points = wave ? wave.map((value, index) => [index / (wave.length - 1) * width, mid + (Number(value) - 128) / 128 * height * (.25 + bass * .25)])
    : [[0, mid], [width, mid]];
  line(points, colours.accent, .45 + bass * .5, 1.2 + bass * 1.4, 4 + bass * 10);
}

// The last minute: the line closes in on the middle, where the seconds count down.
function drawCountdown(feed, now) {
  const left = Math.max(0, Number(feed.turn.at) - Date.now() / 1000);
  const mid = height * .55;
  const reach = (left / COUNTDOWN_S) * width / 2;
  line([[0, mid], [width / 2 - reach, mid]], colours.accent, .9, 1.4, 8);
  line([[width / 2 + reach, mid], [width, mid]], colours.accent, .9, 1.4, 8);
  const seconds = Math.ceil(left);
  const label = `${feed.turn.year ? `${feed.turn.year} IN ` : ""}0:${String(seconds).padStart(2, "0")}`;
  ctx.save();
  ctx.font = `700 ${Math.max(11, Math.min(22, height * .5))}px ${getComputedStyle(host).fontFamily || "sans-serif"}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = colours.yellow;
  ctx.shadowColor = colours.yellow;
  ctx.shadowBlur = reduced() ? 0 : 10 + 6 * Math.sin(now / 160);
  ctx.fillText(label, width / 2, mid);
  ctx.restore();
}

// Midnight: bursts along the line, in the theme's colours.
const sparks = [];
let nextBurst = 0;
function drawFireworks(feed, now, dt) {
  if (!turned) {
    turned = now;
    // The deck's sound for it, when its sounds are on (deck-sounds.js).
    window.dispatchEvent(new CustomEvent("vc-year-turned"));
  }
  const tones = [colours.accent, colours.orange, colours.yellow, colours.green];
  if (!reduced() && now >= nextBurst) {
    nextBurst = now + 280 + Math.random() * 420;
    const x = width * (.08 + Math.random() * .84);
    const y = height * (.25 + Math.random() * .45);
    const colour = tones[Math.floor(Math.random() * tones.length)];
    for (let index = 0; index < 26; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 18 + Math.random() * 60;
      sparks.push({x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed * .55, life: 1, colour});
    }
  }
  ctx.save();
  for (let index = sparks.length - 1; index >= 0; index -= 1) {
    const spark = sparks[index];
    spark.x += spark.vx * dt / 1000;
    spark.y += spark.vy * dt / 1000;
    spark.vy += 40 * dt / 1000;
    spark.life -= dt / 1100;
    if (spark.life <= 0) { sparks.splice(index, 1); continue; }
    ctx.globalAlpha = spark.life;
    ctx.fillStyle = spark.colour;
    ctx.shadowColor = spark.colour;
    ctx.shadowBlur = 6;
    ctx.fillRect(spark.x, spark.y, 2, 2);
  }
  ctx.globalAlpha = 1;
  ctx.font = `700 ${Math.max(11, Math.min(22, height * .5))}px ${getComputedStyle(host).fontFamily || "sans-serif"}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = colours.yellow;
  ctx.shadowColor = colours.yellow;
  ctx.shadowBlur = 14;
  ctx.fillText(feed.turn.year ? `HAPPY ${feed.turn.year}` : "HAPPY NEW YEAR", width / 2, height * .55);
  ctx.restore();
}

function draw(now) {
  frame = 0;
  // Hidden (the header folded, a popped-out page, the window minimised): look again in a second.
  if (!visible()) { timer = setTimeout(() => { timer = 0; schedule(); }, 1000); return; }
  const feed = pulseFeed();
  const next = pickMode(feed);
  if (next !== mode) {
    mode = next;
    modeSince = now;
    voice.length = 0;
    host.dataset.mode = mode;
  }
  const fps = mode === "resting" ? RESTING_FPS : ACTIVE_FPS;
  if (now - lastDraw < 1000 / fps - 2 && !reduced()) { schedule(); return; }
  const dt = lastDraw ? Math.min(100, now - lastDraw) : 16;
  lastDraw = now;
  readColours(now);
  resize();
  ctx.clearRect(0, 0, width, height);
  drawBeats(feed, Date.now(), mode !== "resting");
  if (mode === "danger") drawDanger(now);
  else if (mode === "jump") drawJump(now, dt);
  else if (mode === "charging") drawCharge(now);
  else if (mode === "listening") drawVoice(feed.live.hearing?.level, colours.orange, now);
  else if (mode === "speaking") drawVoice(feed.live.speech?.level, colours.accent, now);
  else if (mode === "music") drawMusic(feed.live);
  else if (mode === "countdown") drawCountdown(feed, now);
  else if (mode === "fireworks") drawFireworks(feed, now, dt);
  if (mode !== "fireworks") { turned = 0; sparks.length = 0; }
  host.dataset.beats = String(placed.length);
  schedule();
}

function schedule() {
  if (frame || timer) return;
  // Reduced motion: a still frame a second, not an animation.
  if (reduced()) { timer = setTimeout(() => { timer = 0; draw(performance.now()); }, 1000); return; }
  frame = requestAnimationFrame(draw);
}

function showTip(event) {
  if (mode !== "resting" || !placed.length) { tip.hidden = true; return; }
  const box = host.getBoundingClientRect();
  const x = event.clientX - box.left;
  const near = placed.reduce((best, row) => (Math.abs(row.x - x) < Math.abs((best?.x ?? Infinity) - x) ? row : best), null);
  if (!near || Math.abs(near.x - x) > 9) { tip.hidden = true; return; }
  const minutes = Math.max(0, Math.round((Date.now() / 1000 - Number(near.beat.at)) / 60));
  tip.textContent = [nameOf(near.beat.event).toUpperCase(), near.beat.about, minutes < 1 ? "JUST NOW" : `${minutes} MIN AGO`].filter(Boolean).join("  ·  ");
  tip.hidden = false;
  tip.style.left = `${Math.max(0, Math.min(box.width - tip.offsetWidth, near.x - tip.offsetWidth / 2))}px`;
}

/** Draws the pulse in its holder (the header band's .console-pulse). */
export function startPulse(holder) {
  if (!holder || host) return;
  host = holder;
  canvas = document.createElement("canvas");
  canvas.className = "console-pulse-canvas";
  canvas.setAttribute("aria-hidden", "true");
  tip = document.createElement("span");
  tip.className = "console-pulse-tip";
  tip.hidden = true;
  host.replaceChildren(canvas, tip);
  ctx = canvas.getContext("2d");
  host.dataset.mode = mode;
  host.addEventListener("mousemove", showTip);
  host.addEventListener("mouseleave", () => { tip.hidden = true; });
  host.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); host.click(); }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(); });
  schedule();
}
