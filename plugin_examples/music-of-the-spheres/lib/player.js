/* Playing in a page, with Web Audio: a score live (the synth's notes, scheduled as each world comes round), and a
 * rendered piece. Needs lib/synth.js and lib/spheres.js.
 *
 * Live notes are added together as they sound, so they go through headroom and a limiter: a busy system sums past
 * full scale and clipped. Every note is made before the music starts (making one as it came due stalled the page), and
 * notes are scheduled a few seconds ahead, because a page behind the game, or busy drawing, runs its timers late. */
(function (root) {
  "use strict";
  const Y = root.Synth;
  const P = root.Spheres;
  // Seconds of notes scheduled ahead, and how often more are added.
  const AHEAD = 2.5;
  const PUMP_MS = 250;
  let ctx = null;
  let master = null;
  let bus = null;
  let verb = null;
  const buffers = new Map();

  function audio() {
    if (ctx) return ctx;
    // The device's own rate and the larger buffers meant for music: a forced rate with the smallest buffers crackled
    // and dropped out under load (the game running).
    ctx = new AudioContext({latencyHint: "playback"});
    master = ctx.createGain();
    master.connect(ctx.destination);
    // Everything live meets here, with room to spare, and the limiter keeps the sum from clipping.
    bus = ctx.createGain();
    bus.gain.value = 0.5;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 6;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    bus.connect(limiter);
    limiter.connect(master);
    // Space: a convolver on decaying noise.
    verb = ctx.createConvolver();
    const length = Math.round(ctx.sampleRate * 2.6);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    const rand = Y.random(11);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i += 1) data[i] = (rand() * 2 - 1) * Math.pow(1 - i / length, 3.2);
    }
    verb.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    verb.connect(wet);
    wet.connect(bus);
    return ctx;
  }

  const keyOf = (note) => `${note.instrument}|${note.midi}|${note.length}|${note.seed || 1}`;

  function bufferOf(event) {
    const key = keyOf(event);
    let buffer = buffers.get(key);
    if (!buffer) {
      const samples = Y.note(event.instrument, event.midi, event.length, ctx.sampleRate, event.seed || 1);
      buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      buffers.set(key, buffer);
      if (buffers.size > 400) buffers.delete(buffers.keys().next().value);
    }
    return buffer;
  }

  /** Every note a score can play (as P.events gives them), made now, a breath between each so the page keeps drawing. */
  async function warm(score) {
    const notes = [];
    score.voices.forEach((voice, index) => {
      notes.push({instrument: voice.instrument, midi: voice.midi, length: voice.length, seed: index + 1});
      for (const extra of voice.extras) notes.push({instrument: extra.instrument, midi: extra.midi, length: extra.length, seed: index + 101});
    });
    score.drones.forEach((drone, i) => notes.push({instrument: drone.instrument, midi: drone.midi, length: (P.LENGTH || {})[drone.instrument] || 12,
      seed: 900 + i}));
    for (const note of notes) {
      if (buffers.has(keyOf(note))) continue;
      bufferOf(note);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  /** A live score: start(), stop(), and where it is (seconds, at its tempo). */
  class Live {
    constructor(score, options = {}) {
      this.score = score;
      this.bpm = options.bpm || 96;
      this.keepTime = options.keepTime !== false;
      this.muted = options.muted || new Set();
      this.reverb = options.reverb !== false;
      this.volume = options.volume ?? 0.55;
      this.sources = new Set();
      this.playing = false;
      this.onNote = options.onNote || (() => {});
    }

    /** Starts once its notes are made; the promise says when it's sounding. */
    start() {
      audio();
      ctx.resume();
      master.gain.setValueAtTime(this.volume, ctx.currentTime);
      this.playing = true;
      this.cursor = 0;
      this.t0 = Infinity;
      this.ready = warm(this.score).then(() => {
        if (!this.playing) return;
        this.t0 = ctx.currentTime + 0.12;
        this.timer = setInterval(() => this.pump(), PUMP_MS);
        this.pump();
      });
      return this.ready;
    }

    pump() {
      if (!this.playing || !Number.isFinite(this.t0)) return;
      const now = ctx.currentTime - this.t0;
      const until = Math.max(this.cursor, now) + AHEAD;
      for (const event of P.events(this.score, this.cursor, until, this.bpm, {keepTime: this.keepTime, muted: this.muted})) {
        const source = ctx.createBufferSource();
        source.buffer = bufferOf(event);
        const gain = ctx.createGain();
        gain.gain.value = event.gain;
        const pan = ctx.createStereoPanner();
        pan.pan.value = event.pan || 0;
        source.connect(gain).connect(pan);
        pan.connect(bus);
        if (this.reverb) pan.connect(verb);
        source.at = this.t0 + event.at;
        source.voice = event.voice || "";
        source.start(Math.max(ctx.currentTime, source.at));
        this.sources.add(source);
        source.onended = () => this.sources.delete(source);
        if (event.voice) setTimeout(() => this.onNote(event.voice), Math.max(0, (this.t0 + event.at - ctx.currentTime) * 1000));
      }
      this.cursor = until;
    }

    /** Notes scheduled but not yet sounding: dropped, to be scheduled again from now. */
    unschedule() {
      for (const source of this.sources) {
        if (source.at > ctx.currentTime) { try { source.stop(); } catch { /* done */ } this.sources.delete(source); }
      }
    }

    /** Seconds into the piece (0 when stopped). */
    time() {
      return this.playing && ctx && Number.isFinite(this.t0) ? Math.max(0, ctx.currentTime - this.t0) : 0;
    }

    setTempo(bpm) {
      if (!this.playing || !Number.isFinite(this.t0)) { this.bpm = bpm; return; }
      const beat = (this.time() * this.bpm) / 60;
      // Notes already scheduled at the old tempo, still to come: dropped, and scheduled again at the new one.
      this.unschedule();
      this.bpm = bpm;
      this.t0 = ctx.currentTime - (beat * 60) / bpm;
      this.cursor = this.time();
    }

    /** A voice muted or back: what's scheduled ahead follows at once, not a few seconds on. */
    mutesChanged() {
      if (!this.playing || !Number.isFinite(this.t0)) return;
      this.unschedule();
      this.cursor = this.time();
      this.pump();
    }

    setVolume(volume) {
      this.volume = volume;
      if (ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
    }

    stop() {
      this.playing = false;
      clearInterval(this.timer);
      for (const source of this.sources) { try { source.stop(); } catch { /* already done */ } }
      this.sources.clear();
    }
  }

  /** A rendered piece ({left, right, rate}), played once; returns a way to stop it. */
  function playPiece(piece, volume = 0.6) {
    audio();
    ctx.resume();
    const buffer = ctx.createBuffer(2, piece.left.length, piece.rate);
    buffer.copyToChannel(piece.left, 0);
    buffer.copyToChannel(piece.right, 1);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(ctx.destination);
    source.start();
    return {stop: () => { try { source.stop(); } catch { /* done */ } }, seconds: buffer.duration, ended: new Promise((done) => { source.onended = done; })};
  }

  /** A piece saved as a WAV file, without asking where: in its saved folder (plugins/music-of-the-spheres/saved/<you>/).
   *  Gives where it went. */
  async function download(piece, name) {
    const file = `${String(name || "music-of-the-spheres").replace(/[<>:"/\\|?*\x00-\x1f]/g, "").trim().replace(/^\.+/, "").slice(0, 90) || "A song"}.wav`;
    const kept = await vc.files.save(file, new Blob([Y.wav(piece)], {type: "audio/wav"}));
    return `${kept.folder}/${kept.name}`;
  }

  root.Player = {Live, playPiece, download, audio: () => audio(), AHEAD};
})(self);
