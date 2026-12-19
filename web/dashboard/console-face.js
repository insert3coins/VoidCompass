/** The selected companion's live face, in the header's corner on every
 * page: the same displays as the companion overlay, given the overlay's own
 * model, so the two keep in step. The Watcher's orb, Aster's and the crew's
 * displays, or a plugin companion's own face page. */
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

// What the overlay's display shows (web/heartbeat/app.js), from the overlay's own model: whoever's on watch, or a
// crewmate off watch while they speak, with the journal's events, the HUD's state, the thought (its mood, its effect),
// its story, your standing and its memory. 5.9.1: the header's face was given next to none of it, so it sat idle
// while the overlay's reacted.
const GUESTS = new Set(["watcher", ...CREW]);

function shownModel(who) {
  const heart = live.model && typeof live.model === "object" ? live.model : {};
  const orb = {accent: face.accent, motion: face.motion !== false, focus_movement: face.focus || "tracking",
    liveliness: face.liveliness || "standard", ...(heart.orb || {}), identity: who};
  // The header's face at 30 frames a second at most, whatever the overlay's own frame rate.
  orb.frame_rate = Math.min(30, Number(orb.frame_rate) || 30);
  const model = {...heart, orb, vitals: live.vitals || heart.vitals || {}, events: heart.events || []};
  const said = heart.thought || null;
  const speaker = String(said?.speaker || "");
  const guest = speaker && speaker !== who && GUESTS.has(speaker) ? speaker : "";
  if (!guest) return {showing: who, model};
  const eye = said.speaker_accent || (guest === "watcher" ? orb.eye : "signature");
  return {showing: guest, model: {...model, orb: {...orb, identity: guest, accent: eye, ...(guest === "watcher" ? {eye} : {})},
    moment: {...(heart.moment || {}), service: Number(said.speaker_service) || 0}}};
}

// A new thought plays on the Watcher's eye as it does on the overlay's: its effect, then its mood.
function playThought(current, said) {
  const id = said?.id ?? null;
  if (id === current.thoughtId) return;
  current.thoughtId = id;
  if (id === null) return;
  if (said.effect && !reduced()) current.orb.play?.({effect: said.effect, tone: "accent", weight: 1}, performance.now());
  current.orb.showMood?.(said.mood);
}

function feed(holder) {
  const current = view(holder);
  const who = identity();
  const {showing, model} = shownModel(who);
  const visible = shown(holder);
  holder.dataset.companion = showing;
  if (showing === "watcher" && !current.orb && window.HeartbeatOrb) current.orb = new window.HeartbeatOrb(current.canvas);
  current.orb?.setSuspended(!visible || showing !== "watcher");
  if (showing === "watcher" && current.orb) {
    const orb = model.orb;
    current.orb.update({palette: {}, eye: orb.eye || face.accent || "theme", crt: false, reducedMotion: reduced(),
      stalled: Boolean(model.stalled), events: model.events, statusSeq: model.status_seq, liveliness: orb.liveliness,
      idle: orb.idle !== false, frameRate: orb.frame_rate, focusMovement: orb.focus_movement, vitals: model.vitals,
      state: model.state, personality: model.personality, memory: model.memory, story: orb.story, service: model.moment?.service});
    current.orb.voice?.(live.speech ? Number(live.speech.level) || 0 : null);
    current.orb.music?.(live.playing && Array.isArray(live.bands) && live.bands.length ? live.bands : null);
    playThought(current, model.thought);
  }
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
  // The deck's sounds (deck-sounds.js) hear the journal's beats even with the face out of sight.
  const sounding = face.live === true && face.sounds?.on === true;
  if ((watching || sounding) && !asking) {
    asking = true;
    const asked = identity();
    try {
      const response = await fetch(apiUrl(`/api/data/companion-live?beats_since=${beatsSeq}${watching ? "&model=1" : ""}`), {cache: "no-store"});
      if (response.ok) {
        const reply = await response.json();
        takeBeats(reply.beats);
        live = asked === identity() && (!reply.identity || reply.identity === asked) ? reply : {};
      } else { await response.arrayBuffer(); live = {}; }
    } catch (_error) { live = {}; }
    finally { asking = false; }
    feedAll();
  }
  // Quicker while there's a voice, a mic or (on the pulse) music to follow; and often enough while shown to keep in
  // step with the overlay, which is told at once.
  const quick = live.speech || live.hearing || (face.pulse_music !== false && live.playing);
  poll = setTimeout(livePoll, watching && quick ? 100 : watching ? 350 : sounding ? 1000 : 2000);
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
  const woke = next?.live === true && face.live !== true;
  face = next || {identity: "watcher"};
  thought = line;
  if (changed) live = {};
  feedAll();
  // Switched on (the deck's first snapshot, a device let in): ask now, not on the idle poll's next turn.
  if (woke && !asking) livePoll();
}

function takeBeats(rows) {
  if (!Array.isArray(rows) || !rows.length) return;
  const fresh = [];
  for (const row of rows) {
    if (!row || !(Number(row.seq) > beatsSeq)) continue;
    beatsSeq = Number(row.seq);
    beats.push(row);
    fresh.push(row);
  }
  if (fresh.length) window.dispatchEvent(new CustomEvent("vc-beats", {detail: fresh}));
  const oldest = Date.now() / 1000 - BEATS_KEPT_S;
  beats = beats.filter((row) => Number(row.at) >= oldest).slice(-240);
}

/** What the header's pulse draws: the live feed, the journal's beats, and whether music may take the line. */
export function pulseFeed() {
  return {live, beats, music: face.pulse_music !== false, turn: face.year_turn || null};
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
