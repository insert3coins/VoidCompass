// The deck's sounds (Settings › Appearance › SOUNDS, off by default): a soft click on the deck's buttons, and a cue for
// the journal's moments: the drive charging, the jump, the arrival, a first discovery, life, danger, a target lock,
// Guardian and Thargoid signals. Each is made here with Web Audio; a file of the commander's own in the sounds folder
// beside the app (named for its cue: jump.mp3, alert.wav...) plays instead. Which journal event is which cue is the
// server's (core/deck_sounds.py): it comes on the header pulse's beats.

export const CUES = [
  ["click", "Click"], ["lock", "Target lock"], ["alert", "Danger"], ["fsd_charge", "FSD charging"], ["jump", "Jump"],
  ["fsd_exit", "Arrival"], ["discovery", "First discovery"], ["bio", "Bio signals"], ["guardian_signal", "Guardian"],
  ["xeno_detected", "Thargoid"], ["new_year", "New year"],
];
// A burst of beats is one sound: the one that matters most.
const RANK = ["alert", "xeno_detected", "guardian_signal", "discovery", "bio", "jump", "fsd_exit", "fsd_charge", "lock"];
// The shortest gap before a cue plays again (a fight is one lock after another, UnderAttack again and again).
const REST_MS = {alert: 6000, lock: 1200, bio: 4000, discovery: 3000, guardian_signal: 8000, xeno_detected: 8000,
  jump: 2000, fsd_exit: 2000, fsd_charge: 3000, click: 40, new_year: 60000};
const FRESH_S = 5;

let config = {on: false, volume: 50, files: {}};
let apiUrl = (path) => path;
let context = null;
let master = null;
const own = new Map();          // cue -> {stamp, buffer | promise}
const played = new Map();       // cue -> when it last played

function audio() {
  if (!context) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return null;
    context = new Context();
    master = context.createGain();
    master.connect(context.destination);
  }
  master.gain.value = Math.max(0, Math.min(1, Number(config.volume ?? 50) / 100)) * .7;
  if (context.state === "suspended") context.resume().catch(() => {});
  return context;
}

// -- the made sounds ------------------------------------------------------------------------------------------------
function envelope(gain, at, attack, hold, release, peak) {
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.setValueAtTime(peak, at + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release);
  return at + attack + hold + release;
}

function tone(ctx, {type = "sine", from, to = from, at = 0, attack = .005, hold = 0, release = .1, peak = .3, out = master}) {
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, start + attack + hold + release);
  const end = envelope(gain, start, attack, hold, release, peak);
  osc.connect(gain).connect(out);
  osc.start(start);
  osc.stop(end + .02);
  return osc;
}

let noiseBuffer = null;
function noise(ctx, {at = 0, attack = .01, hold = 0, release = .3, peak = .3, kind = "bandpass", from = 800, to = from, q = 1}) {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  }
  const start = ctx.currentTime + at;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = kind;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, start);
  const gain = ctx.createGain();
  const end = envelope(gain, start, attack, hold, release, peak);
  if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, end);
  source.connect(filter).connect(gain).connect(master);
  source.start(start);
  source.stop(end + .02);
}

// A slow wobble on a sound's level (the charge's throb, the Guardian beat).
function wobble(ctx, rate, depth, seconds) {
  const gain = ctx.createGain();
  gain.gain.value = 1 - depth;
  const lfo = ctx.createOscillator();
  const amount = ctx.createGain();
  lfo.frequency.value = rate;
  amount.gain.value = depth;
  lfo.connect(amount).connect(gain.gain);
  lfo.start();
  lfo.stop(ctx.currentTime + seconds + .1);
  gain.connect(master);
  return gain;
}

const MADE = {
  click(ctx) {
    noise(ctx, {release: .025, peak: .12, kind: "highpass", from: 2400, q: .7});
    tone(ctx, {type: "triangle", from: 1900, to: 1400, release: .03, peak: .05});
  },
  lock(ctx) {
    tone(ctx, {type: "square", from: 880, release: .05, peak: .06});
    tone(ctx, {type: "square", from: 1320, at: .07, release: .07, peak: .06});
    tone(ctx, {from: 2640, at: .07, release: .12, peak: .05});
  },
  alert(ctx) {
    for (let n = 0; n < 3; n += 1) {
      tone(ctx, {type: "sawtooth", from: 620, at: n * .22, attack: .01, hold: .08, release: .04, peak: .09});
      tone(ctx, {type: "sawtooth", from: 465, at: n * .22 + .11, attack: .01, hold: .07, release: .04, peak: .09});
    }
  },
  fsd_charge(ctx) {
    const throb = wobble(ctx, 7, .45, 1.8);
    tone(ctx, {type: "sawtooth", from: 70, to: 260, attack: .25, hold: 1, release: .45, peak: .08, out: throb});
    tone(ctx, {from: 220, to: 1100, attack: .3, hold: 1, release: .4, peak: .07, out: throb});
    noise(ctx, {attack: .6, hold: .8, release: .3, peak: .05, kind: "bandpass", from: 400, to: 2400, q: 4});
  },
  jump(ctx) {
    noise(ctx, {attack: .08, hold: .25, release: .9, peak: .3, kind: "bandpass", from: 300, to: 3600, q: 1.4});
    tone(ctx, {from: 150, to: 38, attack: .02, hold: .1, release: 1.1, peak: .35});
    tone(ctx, {type: "triangle", from: 900, to: 2600, attack: .05, hold: .1, release: .5, peak: .05});
  },
  fsd_exit(ctx) {
    noise(ctx, {attack: .02, hold: .05, release: .7, peak: .22, kind: "bandpass", from: 3000, to: 260, q: 1.2});
    tone(ctx, {from: 523.25, at: .25, attack: .02, release: .8, peak: .08});
    tone(ctx, {from: 783.99, at: .32, attack: .02, release: .9, peak: .06});
  },
  discovery(ctx) {
    [1046.5, 1318.5, 1568, 2093].forEach((freq, n) => {
      tone(ctx, {type: "triangle", from: freq, at: n * .075, attack: .005, release: .45, peak: .09});
      tone(ctx, {from: freq * 2.005, at: n * .075 + .01, release: .3, peak: .025});
    });
  },
  bio(ctx) {
    const wet = wobble(ctx, 11, .5, .8);
    tone(ctx, {from: 392, to: 440, attack: .03, hold: .08, release: .25, peak: .14, out: wet});
    tone(ctx, {from: 587.3, to: 659.3, at: .16, attack: .03, hold: .08, release: .4, peak: .13, out: wet});
  },
  guardian_signal(ctx) {
    const pulse = wobble(ctx, 3.2, .6, 1.6);
    tone(ctx, {from: 311.1, attack: .35, hold: .55, release: .6, peak: .09, out: pulse});
    tone(ctx, {from: 466.2, attack: .4, hold: .5, release: .6, peak: .07, out: pulse});
    tone(ctx, {type: "triangle", from: 932.3, to: 1244.5, at: .3, attack: .2, hold: .3, release: .5, peak: .03});
  },
  // Midnight at the turn of the year: a rising fanfare over the crackle of fireworks.
  new_year(ctx) {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, n) => {
      tone(ctx, {type: "triangle", from: freq, at: n * .11, attack: .01, hold: .05, release: .9, peak: .09});
      tone(ctx, {from: freq * 2, at: n * .11 + .02, release: .5, peak: .02});
    });
    for (let n = 0; n < 7; n += 1) {
      const at = .7 + n * (.18 + Math.random() * .2);
      noise(ctx, {at, attack: .003, release: .25 + Math.random() * .3, peak: .12, kind: "highpass", from: 2500 + Math.random() * 2500, q: .8});
      tone(ctx, {from: 1800 + Math.random() * 1600, to: 700, at, attack: .004, release: .35, peak: .02});
    }
  },
  xeno_detected(ctx) {
    const growl = wobble(ctx, 23, .7, 1.4);
    tone(ctx, {type: "sawtooth", from: 55, to: 42, attack: .15, hold: .6, release: .5, peak: .16, out: growl});
    tone(ctx, {type: "square", from: 1760, to: 1180, attack: .05, hold: .2, release: .7, peak: .025});
    noise(ctx, {attack: .2, hold: .4, release: .6, peak: .07, kind: "lowpass", from: 500, to: 160, q: 6});
  },
};

// -- your own sounds --------------------------------------------------------------------------------------------------
function ownSound(cue) {
  const stamp = config.files?.[cue];
  if (!stamp) return null;
  const kept = own.get(cue);
  if (kept && kept.stamp === stamp) return kept.buffer || null;
  const entry = {stamp, buffer: null};
  own.set(cue, entry);
  const ctx = audio();
  if (!ctx) return null;
  fetch(apiUrl(`/api/data/deck-sound?cue=${encodeURIComponent(cue)}&v=${encodeURIComponent(stamp)}`), {cache: "no-store"})
    .then((response) => (response.ok ? response.arrayBuffer() : null))
    .then((bytes) => (bytes ? ctx.decodeAudioData(bytes) : null))
    .then((buffer) => { entry.buffer = buffer; })
    .catch(() => { entry.buffer = null; });
  return null;
}

/** Play a cue now (Settings' TRY plays it whether the sounds are on or not). */
export function playSound(cue, {force = false} = {}) {
  if (!force && config.on !== true) return false;
  if (!MADE[cue]) return false;
  const now = performance.now();
  if (!force && now - (played.get(cue) || -1e9) < (REST_MS[cue] || 500)) return false;
  played.set(cue, now);
  const ctx = audio();
  if (!ctx) return false;
  const buffer = ownSound(cue);
  if (buffer) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(master);
    source.start();
  } else {
    MADE[cue](ctx);
  }
  return true;
}

/** The snapshot's sounds: {on, volume, files: {cue: stamp}}. */
export function setSounds(next) {
  config = {on: next?.on === true, volume: Number(next?.volume ?? 50), files: next?.files || {}};
  if (context && master) master.gain.value = Math.max(0, Math.min(1, config.volume / 100)) * .7;
  // Your own files load ahead of their first use.
  if (config.on) Object.keys(config.files).forEach(ownSound);
}

export function soundsConfig() {
  return config;
}

function onBeats(event) {
  if (config.on !== true) return;
  const now = Date.now() / 1000;
  const beats = (event.detail || []).filter((beat) => beat?.sound);
  // 5.9.1: a sound for a later moment waits for it: the jump plays as the ship leaves, at the end of the game's
  // countdown (StartJump begins it), not as it starts.
  for (const beat of beats.filter((row) => Number(row.sound_in) > 0)) {
    const wait = Number(beat.at) + Number(beat.sound_in) - now;
    if (wait > -FRESH_S) setTimeout(() => playSound(beat.sound), Math.max(0, wait) * 1000);
  }
  const cues = beats.filter((beat) => !(Number(beat.sound_in) > 0) && now - Number(beat.at) < FRESH_S).map((beat) => beat.sound);
  const best = RANK.find((cue) => cues.includes(cue));
  if (best) playSound(best);
}

export function startSounds(api) {
  if (api) apiUrl = api;
  window.addEventListener("vc-beats", onBeats);
  // 5.9.1: midnight, with the crew gathered for the turn of the year (console-pulse.js says when).
  window.addEventListener("vc-year-turned", () => playSound("new_year"));
  // The drive charging is Status.json's (the header's ship moment), before the journal says anything.
  let moment = document.documentElement.dataset.shipMoment || "";
  new MutationObserver(() => {
    const next = document.documentElement.dataset.shipMoment || "";
    if (next === "charging" && moment !== "charging") playSound("fsd_charge");
    moment = next;
  }).observe(document.documentElement, {attributes: true, attributeFilter: ["data-ship-moment"]});
  // A click on one of the deck's buttons (not the TRY buttons, which play their own).
  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button, [role='button'], summary") : null;
    if (!button || button.disabled || button.closest("[data-sound-try]")) return;
    playSound("click");
  }, true);
  // Browsers start sound only after the first touch of the page.
  const wake = () => { if (config.on && context?.state === "suspended") context.resume().catch(() => {}); };
  window.addEventListener("pointerdown", wake, true);
  window.addEventListener("keydown", wake, true);
}
