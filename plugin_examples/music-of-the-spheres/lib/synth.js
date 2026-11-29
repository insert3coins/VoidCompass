/* Music of the Spheres' synthesiser: every note worked out sample by sample, in plain JavaScript, so the same sound
 * comes out of main.js (a Worker, where there's no Web Audio), the pages and Node. Its instruments, a little reverb
 * for space, and WAV files.
 *
 *   Synth.note(instrument, midi, seconds, rate, seed)   one note: a Float32Array, peaking about 0.8
 *   Synth.render(events, seconds, options)              a piece: {left, right, rate}
 *   Synth.wav(piece)                                     its WAV file: a Uint8Array */
(function (root) {
  "use strict";
  const TAU = Math.PI * 2;
  const RATE = 32000;
  const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

  /** The same random numbers for the same seed (mulberry32): a system always sounds the same. */
  function random(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** A text's seed: the same name, the same number. */
  function seedOf(text) {
    let h = 2166136261;
    for (const ch of String(text || "")) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
    return h >>> 0;
  }

  // -- the instruments' sound ----------------------------------------------------------------------------------------
  /** Sine partials [ratio, amplitude, decay seconds], each fading on its own: bells, marimbas, glass. */
  function additive(out, rate, f, partials, attack = 0.004) {
    const rise = Math.max(1, attack * rate);
    for (const [ratio, amp, decay] of partials) {
      if (f * ratio > rate / 2.3) continue;
      const w = (TAU * f * ratio) / rate;
      const k = Math.exp(-1 / (decay * rate));
      let env = amp;
      let phase = 0;
      for (let i = 0; i < out.length; i += 1) {
        out[i] += Math.sin(phase) * env * (i < rise ? i / rise : 1);
        phase += w;
        env *= k;
      }
    }
  }

  /** Frequency modulation, its brightness fading faster than its body: metal. */
  function fm(out, rate, f, ratio, index, decay, brightness) {
    const wc = (TAU * f) / rate;
    const wm = (TAU * f * ratio) / rate;
    const k = Math.exp(-1 / (decay * rate));
    const ki = Math.exp(-1 / (brightness * rate));
    let env = 1;
    let depth = index;
    let pc = 0;
    let pm = 0;
    for (let i = 0; i < out.length; i += 1) {
      out[i] += Math.sin(pc + depth * Math.sin(pm)) * env * Math.min(1, i / 80);
      pc += wc;
      pm += wm;
      env *= k;
      depth *= ki;
    }
  }

  /** Held notes: a rise, a hold and a fall. */
  function shape(out, rate, rise, fall) {
    const a = Math.max(1, rise * rate);
    const r = Math.max(1, fall * rate);
    for (let i = 0; i < out.length; i += 1) {
      const left = out.length - i;
      out[i] *= Math.min(1, i / a, left / r);
    }
  }

  function lowpass(out, rate, cutoff) {
    const a = 1 - Math.exp((-TAU * cutoff) / rate);
    let y = 0;
    for (let i = 0; i < out.length; i += 1) {
      y += a * (out[i] - y);
      out[i] = y;
    }
  }

  /** Band-limited sawtooths, a little apart in pitch: the warm wash of a pad. */
  function saws(out, rate, f, detunes, harmonics = 10, amp = 1) {
    for (const detune of detunes) {
      const base = f * (1 + detune);
      for (let n = 1; n <= harmonics && base * n < rate / 2.6; n += 1) {
        const w = (TAU * base * n) / rate;
        let phase = n * 1.3 + detune * 50;
        for (let i = 0; i < out.length; i += 1) {
          out[i] += (Math.sin(phase) / n) * amp;
          phase += w;
        }
      }
    }
  }

  const INSTRUMENTS = {
    // Icy bodies: a bell.
    bell: (out, rate, f) => additive(out, rate, f, [[1, 1, 1.6], [2.76, 0.5, 0.9], [5.4, 0.28, 0.5], [8.93, 0.14, 0.3], [13.34, 0.07, 0.2]]),
    // Rocky bodies: a marimba.
    marimba: (out, rate, f) => additive(out, rate, f, [[1, 1, 0.5], [3.93, 0.35, 0.13], [9.2, 0.12, 0.05]], 0.002),
    // Rocky ice: a kalimba.
    kalimba: (out, rate, f) => additive(out, rate, f, [[1, 1, 0.8], [5.4, 0.25, 0.09], [8.9, 0.1, 0.05]], 0.002),
    // High metal content: a struck bar of metal.
    metal: (out, rate, f) => fm(out, rate, f, 1.4, 3, 1.7, 0.5),
    // Metal-rich: brighter, harder.
    metalrich: (out, rate, f) => fm(out, rate, f, 3.5, 2.2, 1.3, 0.3),
    // Gas giants: a slow, warm pad, an octave down.
    pad(out, rate, f) {
      saws(out, rate, f, [-0.006, 0, 0.007], 10, 0.33);
      lowpass(out, rate, Math.min(2400, f * 4));
      shape(out, rate, 0.35, 0.9);
    },
    // Earth-likes, water and ammonia worlds: a soft choir of voices.
    choir(out, rate, f) {
      for (const [ratio, amp] of [[0.996, 0.3], [1, 0.32], [1.004, 0.3], [2.002, 0.12], [3.001, 0.06]]) {
        const w = (TAU * f * ratio) / rate;
        let phase = ratio * 7;
        for (let i = 0; i < out.length; i += 1) {
          const vibrato = 1 + 0.003 * Math.sin((TAU * 5.1 * i) / rate);
          out[i] += Math.sin(phase) * amp;
          phase += w * vibrato;
        }
      }
      shape(out, rate, 0.28, 0.9);
    },
    // White dwarfs, and the high air above everything: glass.
    glass(out, rate, f) {
      additive(out, rate, f, [[1, 1, 3], [2, 0.4, 2], [3, 0.2, 1.2], [4.2, 0.08, 0.8]], 0.02);
      for (let i = 0; i < out.length; i += 1) out[i] *= 0.85 + 0.15 * Math.sin((TAU * 3.3 * i) / rate);
    },
    // A star: its root and fifth, breathing slowly.
    drone(out, rate, f) {
      saws(out, rate, f, [-0.003, 0.003], 6, 0.4);
      saws(out, rate, f * 1.5, [0], 4, 0.25);
      lowpass(out, rate, Math.min(1800, f * 3));
      for (let i = 0; i < out.length; i += 1) out[i] *= 0.8 + 0.2 * Math.sin((TAU * 0.13 * i) / rate);
      shape(out, rate, 2.5, 2.5);
    },
    // Life: a quick, high ping.
    ping: (out, rate, f) => additive(out, rate, f, [[1, 1, 0.22], [2, 0.3, 0.1]], 0.002),
    // Rings: a high shimmer that trembles.
    shimmer(out, rate, f, rand) {
      for (let n = 0; n < 6; n += 1) {
        const w = (TAU * f * (2 + rand() * 4)) / rate;
        let phase = rand() * TAU;
        for (let i = 0; i < out.length; i += 1) {
          out[i] += Math.sin(phase) * 0.18;
          phase += w;
        }
      }
      const k = Math.exp(-1 / (1.1 * rate));
      let env = 1;
      for (let i = 0; i < out.length; i += 1) {
        out[i] *= env * (0.6 + 0.4 * Math.sin((TAU * 9 * i) / rate)) * Math.min(1, i / (0.05 * rate));
        env *= k;
      }
    },
    // A neutron star's pulse: a click.
    tick(out, rate, f, rand) {
      const k = Math.exp(-1 / (0.012 * rate));
      let env = 1;
      for (let i = 0; i < out.length; i += 1) {
        out[i] = (rand() * 2 - 1) * env + Math.sin((TAU * f * 4 * i) / rate) * env * 0.5;
        env *= k;
      }
    },
    // A black hole: below hearing, nearly; felt more than heard.
    rumble(out, rate, f) {
      for (const [freq, amp] of [[f, 0.6], [f * 1.27, 0.4], [f * 2.01, 0.15]]) {
        const w = (TAU * freq) / rate;
        let phase = 0;
        for (let i = 0; i < out.length; i += 1) {
          out[i] += Math.sin(phase) * amp * (0.7 + 0.3 * Math.sin((TAU * 0.21 * i) / rate));
          phase += w;
        }
      }
      shape(out, rate, 3, 3);
    },
  };

  /** One note of an instrument, peaking at about 0.8. */
  function note(instrument, midi, seconds, rate = RATE, seed = 1) {
    const out = new Float32Array(Math.max(1, Math.ceil(seconds * rate)));
    (INSTRUMENTS[instrument] || INSTRUMENTS.bell)(out, rate, hz(midi), random(seed));
    let peak = 0;
    for (let i = 0; i < out.length; i += 1) peak = Math.max(peak, Math.abs(out[i]));
    if (peak > 0) {
      const gain = 0.8 / peak;
      for (let i = 0; i < out.length; i += 1) out[i] *= gain;
    }
    return out;
  }

  // -- a piece: notes placed in time, panned, with space round them --------------------------------------------------------
  /** Freeverb, small: four combs and two allpasses a side. */
  function reverb(left, right, rate, wet = 0.25, size = 0.82) {
    const scale = rate / 44100;
    const run = (channel, spread) => {
      const combs = [1116, 1188, 1277, 1356].map((n) => ({buf: new Float32Array(Math.round((n + spread) * scale)), i: 0, store: 0}));
      const passes = [556, 441].map((n) => ({buf: new Float32Array(Math.round((n + spread) * scale)), i: 0}));
      const out = new Float32Array(channel.length);
      for (let s = 0; s < channel.length; s += 1) {
        const input = channel[s] * 0.015;
        let sum = 0;
        for (const comb of combs) {
          const value = comb.buf[comb.i];
          comb.store = value * 0.8 + comb.store * 0.2;
          comb.buf[comb.i] = input + comb.store * size;
          comb.i = (comb.i + 1) % comb.buf.length;
          sum += value;
        }
        for (const pass of passes) {
          const value = pass.buf[pass.i];
          pass.buf[pass.i] = sum + value * 0.5;
          pass.i = (pass.i + 1) % pass.buf.length;
          sum = value - sum;
        }
        out[s] = sum;
      }
      return out;
    };
    const wl = run(left, 0);
    const wr = run(right, 23);
    for (let s = 0; s < left.length; s += 1) {
      left[s] = left[s] * (1 - wet * 0.5) + wl[s] * wet * 3;
      right[s] = right[s] * (1 - wet * 0.5) + wr[s] * wet * 3;
    }
  }

  /** A piece from its events: [{at, instrument, midi, length, gain, pan, seed}] (seconds; pan -1..1). */
  function render(events, seconds, options = {}) {
    const rate = options.rate || RATE;
    const frames = Math.ceil(seconds * rate);
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    const cache = new Map();
    for (const event of events) {
      const key = `${event.instrument}|${event.midi}|${event.length}|${event.seed || 1}`;
      let sound = cache.get(key);
      if (!sound) cache.set(key, sound = note(event.instrument, event.midi, event.length, rate, event.seed || 1));
      const start = Math.round(event.at * rate);
      const pan = Math.max(-1, Math.min(1, event.pan || 0));
      const gl = Math.cos(((pan + 1) * Math.PI) / 4) * (event.gain ?? 1);
      const gr = Math.sin(((pan + 1) * Math.PI) / 4) * (event.gain ?? 1);
      for (let i = 0; i < sound.length && start + i < frames; i += 1) {
        if (start + i < 0) continue;
        left[start + i] += sound[i] * gl;
        right[start + i] += sound[i] * gr;
      }
    }
    if (options.reverb !== false) reverb(left, right, rate, options.wet ?? 0.25);
    // Loud enough, never clipping, and a gentle fade at the end.
    let peak = 0;
    for (let i = 0; i < frames; i += 1) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    const gain = peak > 0 ? Math.min(3, 0.89 / peak) : 1;
    const fade = Math.min(frames, Math.round(rate * 0.6));
    for (let i = 0; i < frames; i += 1) {
      const tail = i > frames - fade ? (frames - i) / fade : 1;
      left[i] *= gain * tail;
      right[i] *= gain * tail;
    }
    return {left, right, rate};
  }

  /** A piece as a 16-bit stereo WAV file. */
  function wav(piece) {
    const {left, right, rate} = piece;
    const frames = left.length;
    const bytes = new Uint8Array(44 + frames * 4);
    const view = new DataView(bytes.buffer);
    const text = (at, value) => { for (let i = 0; i < value.length; i += 1) bytes[at + i] = value.charCodeAt(i); };
    text(0, "RIFF");
    view.setUint32(4, 36 + frames * 4, true);
    text(8, "WAVE");
    text(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    text(36, "data");
    view.setUint32(40, frames * 4, true);
    let at = 44;
    for (let i = 0; i < frames; i += 1) {
      view.setInt16(at, Math.max(-1, Math.min(1, left[i])) * 32767, true);
      view.setInt16(at + 2, Math.max(-1, Math.min(1, right[i])) * 32767, true);
      at += 4;
    }
    return bytes;
  }

  /** Pieces one after another, with a breath between: an album's medley. */
  function join(pieces, gap = 0.8) {
    const rate = pieces[0]?.rate || RATE;
    const pause = Math.round(gap * rate);
    const frames = pieces.reduce((sum, piece) => sum + piece.left.length + pause, 0);
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    let at = 0;
    for (const piece of pieces) {
      left.set(piece.left, at);
      right.set(piece.right, at);
      at += piece.left.length + pause;
    }
    return {left, right, rate};
  }

  root.Synth = {RATE, INSTRUMENTS: Object.keys(INSTRUMENTS), hz, random, seedOf, note, render, wav, join, reverb};
})(typeof self !== "undefined" ? self : globalThis);
