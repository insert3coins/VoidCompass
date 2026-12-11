/** The selected companion's live face: in the header's corner on every
 * page, and on the Dashboard's companion card. The same displays as the
 * companion page and the boot screen, fed the same way: the Watcher's orb,
 * Aster's and the crew's displays, or a plugin companion's own face page. */
import {COMPANIONS, pluginFace} from "./companion-ui.js";

const CREW = ["aster", "axiom", "meridian", "lyra", "nova", "parallax", "rivet"];
const mounts = new Map();   // holder element -> {canvas, orb}
let face = {identity: "watcher"};
let thought = null;
let live = {};
let poll = 0;
let asking = false;
// The header pulse's beats (console-pulse.js): the journal's, newest last, asked for after the last one seen.
let beats = [];
let beatsSeq = 0;
const BEATS_KEPT_S = 900;
let apiUrl = (path) => path;

const reduced = () => document.body.classList.contains("reduced-motion");
const shown = (holder) => holder.isConnected && holder.getClientRects().length > 0 && !document.hidden;
const identity = () => (CREW.includes(face.identity) || String(face.identity || "").startsWith("plugin-")) && Object.hasOwn(COMPANIONS, face.identity) ? face.identity : "watcher";

function view(holder) {
  let current = mounts.get(holder);
  if (current) return current;
  // The adapters make the source canvas's parent relative: a box that fills the holder.
  const box = document.createElement("div");
  box.className = "console-face-box";
  const canvas = document.createElement("canvas");
  canvas.className = "console-face-source";
  canvas.setAttribute("aria-hidden", "true");
  box.append(canvas);
  holder.prepend(box);
  current = {box, canvas, orb: null};
  mounts.set(holder, current);
  return current;
}

function feed(holder) {
  const current = view(holder);
  const who = identity();
  const visible = shown(holder);
  holder.dataset.companion = who;
  if (who === "watcher" && !current.orb && window.HeartbeatOrb) current.orb = new window.HeartbeatOrb(current.canvas);
  current.orb?.setSuspended(!visible || who !== "watcher");
  if (who === "watcher") {
    current.orb?.update({palette: {}, eye: face.accent || "theme", crt: false, reducedMotion: reduced(), stalled: false, events: [], statusSeq: 0,
      vitals: live.vitals || {}});
    current.orb?.voice?.(live.speech ? Number(live.speech.level) || 0 : null);
  }
  const model = {
    orb: {identity: who, accent: face.accent, motion: face.motion !== false, focus_movement: face.focus || "tracking",
      liveliness: face.liveliness || "standard", frame_rate: 30},
    vitals: live.vitals || {}, events: [],
  };
  const options = {visible, reducedMotion: reduced()};
  window.AsterCompanion?.update(current.canvas, model, live, options);
  window.CrewCompanion?.update(current.canvas, model, live, options);
  pluginFace(current.box, who, thought);
}

function feedAll() {
  for (const holder of [...mounts.keys()]) {
    if (!holder.isConnected) { mounts.delete(holder); continue; }
    feed(holder);
  }
}

async function livePoll() {
  clearTimeout(poll); poll = 0;
  const watching = face.live === true && [...mounts.keys()].some(shown);
  if (watching && !asking) {
    asking = true;
    const asked = identity();
    try {
      const response = await fetch(apiUrl(`/api/data/companion-live?beats_since=${beatsSeq}`), {cache: "no-store"});
      if (response.ok) {
        const reply = await response.json();
        takeBeats(reply.beats);
        live = asked === identity() && (!reply.identity || reply.identity === asked) ? reply : {};
      } else { await response.arrayBuffer(); live = {}; }
    } catch (_error) { live = {}; }
    finally { asking = false; }
    feedAll();
  }
  // Quicker while there's a voice, a mic or (on the pulse) music to follow.
  const quick = live.speech || live.hearing || (face.pulse_music !== false && live.playing);
  poll = setTimeout(livePoll, watching && quick ? 100 : watching ? 700 : 2000);
}

/** The face goes in each holder; `api` signs the deck's own requests. */
export function startFaces(holders, api) {
  if (api) apiUrl = api;
  holders.filter(Boolean).forEach(view);
  window.addEventListener("aster-three-ready", feedAll);
  window.addEventListener("crew-three-ready", feedAll);
  document.addEventListener("visibilitychange", feedAll);
  if (!poll) livePoll();
}

/** Who's on watch and how their display is set (the snapshot's companion),
 * and their latest line for a plugin face. Call again after a page change. */
export function updateFaces(next = face, line = thought) {
  const changed = (next?.identity || "watcher") !== identity();
  face = next || {identity: "watcher"};
  thought = line;
  if (changed) live = {};
  feedAll();
}

function takeBeats(rows) {
  if (!Array.isArray(rows) || !rows.length) return;
  for (const row of rows) {
    if (!row || !(Number(row.seq) > beatsSeq)) continue;
    beatsSeq = Number(row.seq);
    beats.push(row);
  }
  const oldest = Date.now() / 1000 - BEATS_KEPT_S;
  beats = beats.filter((row) => Number(row.at) >= oldest).slice(-240);
}

/** What the header's pulse draws: the live feed, the journal's beats, and whether music may take the line. */
export function pulseFeed() {
  return {live, beats, music: face.pulse_music !== false};
}

/** The ship as the face feels it (Status.json's vitals, and the jump). */
export function shipVitals() {
  return live.vitals || {};
}

/** What the face is doing, for the labels beside it. */
export function faceState() {
  const vitals = live.vitals || {};
  if (vitals.danger || vitals.overheating || vitals.low_fuel) return "alert";
  if (live.hearing && ["listening", "opening", "test"].includes(live.hearing.stage)) return "listening";
  if (live.hearing || live.working) return "working";
  return live.speech ? "speaking" : "idle";
}
