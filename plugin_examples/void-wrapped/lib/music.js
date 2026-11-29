// The film's music: composed from the year itself (Music), or a track from your music library (TrackMusic). Composed,
// the kind of year it was picks the mode (a pathfinder's Lydian, a warrior's Phrygian, a naturalist's Dorian...), the
// year and the commander the key and the tempo: a warm pad, an arpeggio and a bass, each chapter moving the harmony on
// with a bell and a swell. Either way the music steps back while the crew speak. Web Audio, in the page, into the
// film's own mix (so a saved film carries it).
//
// Notes are scheduled two seconds ahead, with buffers sized for music: a page behind the game, or busy drawing the
// galaxy, runs its timers late, and the music shouldn't stutter for it.
(function (root) {
  "use strict";

  const MODES = {
    pathfinder: [0, 2, 4, 6, 7, 9, 11], naturalist: [0, 2, 3, 5, 7, 9, 10], merchant: [0, 2, 4, 5, 7, 9, 11],
    miner: [0, 2, 4, 5, 7, 9, 10], warrior: [0, 1, 3, 5, 7, 8, 10], diplomat: [0, 2, 4, 5, 7, 9, 11],
    wanderer: [0, 2, 3, 5, 7, 8, 10], homebody: [0, 2, 4, 5, 7, 9, 11], survivor: [0, 2, 3, 5, 7, 8, 10],
  };
  const PROGRESSIONS = [[0, 5, 3, 4], [0, 3, 5, 4], [0, 4, 5, 3], [5, 3, 0, 4]];
  // How much of the music each chapter wants: 0 the pad alone, 1 everything.
  const INTENSITY = {opening: .4, began: .5, road: 1, furthest: .8, find: .7, firsts: .8, life: .6, home: .5, ship: .65, fights: 1,
    losses: .3, money: .75, postcards: .55, crew: .5, music: .45, verdict: .22, finale: .75, atlas: .35};
  const AHEAD = 2;

  const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

  function random(seed) {
    let state = seed >>> 0 || 1;
    return () => {
      state = Math.imul(state ^ (state >>> 15), 2246822507) ^ Math.imul(state ^ (state >>> 13), 3266489909);
      state ^= state >>> 16;
      return (state >>> 0) / 4294967296;
    };
  }

  class Music {
    /** `seed`: the year's (lib/year.js); `archetype`: the kind of year it was; `volume` 0..1; `context` and `output`:
     *  the film's mix (its own, to the speakers, without them). */
    constructor({seed = 1, archetype = "wanderer", volume = .7, context = null, output = null} = {}) {
      this.rng = random(seed);
      this.mode = MODES[archetype] || MODES.wanderer;
      this.root = 45 + (seed % 12);
      this.tempo = 70 + (seed >>> 4) % 16;
      this.progression = PROGRESSIONS[(seed >>> 8) % PROGRESSIONS.length];
      this.pattern = Array.from({length: 8}, () => Math.floor(this.rng() * 6));
      this.chord = 0;
      this.intensity = .4;
      this.volume = volume;
      this.ducked = false;
      this.own = !context;
      this.context = context || new (root.AudioContext || root.webkitAudioContext)({latencyHint: "playback"});
      const c = this.context;
      this.out = c.createGain();
      this.out.gain.value = 0;
      this.compressor = c.createDynamicsCompressor();
      this.out.connect(this.compressor).connect(output || c.destination);
      this.reverb = c.createConvolver();
      this.reverb.buffer = this.impulse(3.4);
      this.wet = c.createGain();
      this.wet.gain.value = .38;
      this.reverb.connect(this.wet).connect(this.out);
      this.dry = c.createGain();
      this.dry.connect(this.out);
      this.delay = c.createDelay(1.5);
      this.delay.delayTime.value = 60 / this.tempo * .75;
      this.feedback = c.createGain();
      this.feedback.gain.value = .3;
      this.delay.connect(this.feedback).connect(this.delay);
      this.delay.connect(this.reverb);
      this.beat = 0;
      this.next = 0;
      this.timer = 0;
    }

    impulse(seconds) {
      const c = this.context;
      const length = Math.round(c.sampleRate * seconds);
      const buffer = c.createBuffer(2, length, c.sampleRate);
      for (let channel = 0; channel < 2; channel += 1) {
        const data = buffer.getChannelData(channel);
        for (let index = 0; index < length; index += 1) data[index] = (this.rng() * 2 - 1) * (1 - index / length) ** 2.6;
      }
      return buffer;
    }

    note(degree, octave = 0) {
      const steps = this.mode.length;
      const step = ((degree % steps) + steps) % steps;
      return this.root + 12 * (octave + Math.floor(degree / steps)) + this.mode[step];
    }

    chordNotes(octave = 1) {
      const base = this.progression[this.chord % this.progression.length];
      return [this.note(base, octave), this.note(base + 2, octave), this.note(base + 4, octave), this.note(base + 7, octave)];
    }

    voice(type, frequency, at, length, peak, {attack = .01, to = this.dry, detune = 0, filter = 0} = {}) {
      const c = this.context;
      const oscillator = c.createOscillator();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      oscillator.detune.value = detune;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(peak, at + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      let tail = oscillator.connect(gain);
      if (filter) {
        const low = c.createBiquadFilter();
        low.type = "lowpass";
        low.frequency.value = filter;
        tail = tail.connect(low);
      }
      tail.connect(to);
      tail.connect(this.reverb);
      oscillator.start(at);
      oscillator.stop(at + length + .05);
    }

    pad(at, length) {
      for (const midi of this.chordNotes(1)) {
        for (const detune of [-9, 0, 9]) this.voice("sawtooth", hz(midi), at, length, .016, {attack: 1.6, detune, filter: 800 + this.intensity * 900});
      }
    }

    bell(at) {
      const top = this.chordNotes(3);
      for (const [index, midi] of [top[0], top[2]].entries()) {
        for (const [ratio, level] of [[1, .06], [2.76, .022], [5.4, .01]]) {
          this.voice("sine", hz(midi) * ratio, at + index * .14, 3.6, level, {attack: .005, to: this.delay});
        }
      }
    }

    swell(at) {
      const c = this.context;
      const length = 1.8;
      const buffer = c.createBuffer(1, Math.round(c.sampleRate * length), c.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < data.length; index += 1) data[index] = this.rng() * 2 - 1;
      const noise = c.createBufferSource();
      noise.buffer = buffer;
      const band = c.createBiquadFilter();
      band.type = "bandpass";
      band.Q.value = 1.4;
      band.frequency.setValueAtTime(260, at);
      band.frequency.exponentialRampToValueAtTime(3800, at + length);
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(.045, at + length * .8);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      noise.connect(band).connect(gain).connect(this.reverb);
      noise.start(at);
    }

    schedule() {
      const c = this.context;
      const beat = 60 / this.tempo;
      while (this.next < c.currentTime + AHEAD) {
        const at = this.next;
        const inBar = this.beat % 4;
        if (inBar === 0) this.pad(at, beat * 4.4);
        if (inBar === 0 || inBar === 2) {
          this.voice("sine", hz(this.chordNotes(-1)[0]), at, beat * 1.8, .08 * (.4 + this.intensity * .6), {attack: .02, filter: 400});
        }
        if (this.intensity >= .5) {
          const tones = [...this.chordNotes(2), ...this.chordNotes(3)];
          for (const half of [0, 1]) {
            const pick = this.pattern[(this.beat * 2 + half) % this.pattern.length];
            this.voice("triangle", hz(tones[pick % tones.length]), at + half * beat / 2, beat * .9, .03 * this.intensity, {attack: .004, to: this.delay});
          }
        }
        this.beat += 1;
        this.next += beat;
      }
    }

    level() { return this.volume * (this.ducked ? .38 : 1); }

    start() {
      const c = this.context;
      if (c.state === "suspended") c.resume();
      this.next = c.currentTime + .1;
      this.out.gain.cancelScheduledValues(c.currentTime);
      this.out.gain.setValueAtTime(this.out.gain.value, c.currentTime);
      this.out.gain.linearRampToValueAtTime(this.level(), c.currentTime + 2);
      clearInterval(this.timer);
      this.schedule();
      this.timer = setInterval(() => this.schedule(), 250);
    }

    /** A new chapter: the harmony moves on, with a bell and a swell. */
    chapter(index, kind) {
      const c = this.context;
      this.chord = index;
      this.intensity = INTENSITY[kind] ?? .6;
      const at = c.currentTime + .05;
      if (kind !== "verdict") this.bell(at);
      if (index > 0 && kind !== "verdict") this.swell(Math.max(c.currentTime, at - .9));
      if (kind === "finale") {
        for (const midi of [...this.chordNotes(1), ...this.chordNotes(2)]) this.voice("sine", hz(midi), at, 10, .028, {attack: .9});
      }
    }

    /** The crew speak: the music steps back, then returns. */
    duck(on) {
      if (this.ducked === Boolean(on)) return;
      this.ducked = Boolean(on);
      const c = this.context;
      this.out.gain.cancelScheduledValues(c.currentTime);
      this.out.gain.setValueAtTime(this.out.gain.value, c.currentTime);
      this.out.gain.linearRampToValueAtTime(this.level(), c.currentTime + (on ? .4 : 1.6));
    }

    setVolume(volume) {
      this.volume = volume;
      const c = this.context;
      this.out.gain.setTargetAtTime(this.level(), c.currentTime, .2);
    }

    pause() { this.context.suspend(); }
    resume() { this.context.resume(); }

    stop(fade = 2) {
      const c = this.context;
      this.out.gain.cancelScheduledValues(c.currentTime);
      this.out.gain.setValueAtTime(this.out.gain.value, c.currentTime);
      this.out.gain.linearRampToValueAtTime(0, c.currentTime + fade);
      setTimeout(() => {
        clearInterval(this.timer);
        if (this.own) this.context.close().catch(() => {});
        else this.compressor.disconnect();
      }, fade * 1000 + 200);
    }
  }

  /** A track from your music library under the film: played by an <audio> element, as Void Compass's own player plays
   *  it (so any track it plays, however long, plays here: nothing is decoded whole into memory), into the film's mix
   *  (so a saved film carries it). It plays on through the chapters, round again if the film is longer, and steps
   *  back while the crew speak. `url`: the track's audio (an object URL of vc.music.track's Blob). */
  class TrackMusic {
    constructor({url, volume = .7, context, output}) {
      this.context = context;
      this.volume = volume;
      this.ducked = false;
      this.element = new Audio();
      this.element.preload = "auto";
      this.element.loop = true;
      this.element.src = url;
      this.source = context.createMediaElementSource(this.element);
      this.out = context.createGain();
      this.out.gain.value = 0;
      this.source.connect(this.out);
      this.out.connect(output || context.destination);
    }

    /** Ready to play, or why it can't be (its format, or a file that isn't audio). */
    ready(seconds = 20) {
      const element = this.element;
      if (element.readyState >= 3) return Promise.resolve(this);
      return new Promise((resolve, reject) => {
        const done = (error) => {
          clearTimeout(timer);
          element.removeEventListener("canplay", ok);
          element.removeEventListener("error", bad);
          if (error) reject(error); else resolve(this);
        };
        const ok = () => done();
        const bad = () => done(new Error(MEDIA_ERRORS[element.error?.code] || "it couldn't be played"));
        const timer = setTimeout(() => done(new Error("it took too long to load")), seconds * 1000);
        element.addEventListener("canplay", ok);
        element.addEventListener("error", bad);
      });
    }

    level() { return this.volume * (this.ducked ? .3 : 1); }

    start() {
      const c = this.context;
      if (c.state === "suspended") c.resume();
      this.element.currentTime = 0;
      this.element.play().catch(() => {});
      this.out.gain.setValueAtTime(0, c.currentTime);
      this.out.gain.linearRampToValueAtTime(this.level(), c.currentTime + 2.5);
    }

    chapter() { /* the track plays on */ }

    duck(on) {
      if (this.ducked === Boolean(on)) return;
      this.ducked = Boolean(on);
      const c = this.context;
      this.out.gain.cancelScheduledValues(c.currentTime);
      this.out.gain.setValueAtTime(this.out.gain.value, c.currentTime);
      this.out.gain.linearRampToValueAtTime(this.level(), c.currentTime + (on ? .5 : 1.8));
    }

    setVolume(volume) {
      this.volume = volume;
      this.out.gain.setTargetAtTime(this.level(), this.context.currentTime, .2);
    }

    // The element plays on by itself when the mix is held, so it's paused with the film.
    pause() { this.element.pause(); }
    resume() { this.element.play().catch(() => {}); }

    stop(fade = 2) {
      const c = this.context;
      this.out.gain.cancelScheduledValues(c.currentTime);
      this.out.gain.setValueAtTime(this.out.gain.value, c.currentTime);
      this.out.gain.linearRampToValueAtTime(0, c.currentTime + fade);
      setTimeout(() => {
        this.element.pause();
        this.source.disconnect();
        this.out.disconnect();
      }, fade * 1000 + 200);
    }
  }

  const MEDIA_ERRORS = {1: "its loading was stopped", 2: "it couldn't be read", 3: "its audio couldn't be decoded",
    4: "its format can't be played here"};

  root.WrappedMusic = Music;
  root.WrappedTrackMusic = TrackMusic;
})(typeof self !== "undefined" ? self : globalThis);
