/* Music of the Spheres: a star system as music, and the harmonies in its orbits.
 *
 * The main star sets the key (a hot blue star bright and open, a red dwarf dark and close); each world is a voice whose
 * instrument is what it's made of (ice rings like a bell, rock like a marimba, a gas giant is a warm pad, a world with
 * life sings), whose pitch is how close it orbits (nearer, higher), and which plays once each time round its orbit,
 * as it passes the top of its circle. Worlds round the same parent keep their real timing against each other, so two
 * whose orbits are in resonance (one going round twice while the other goes round once) play a rhythm that locks.
 *
 * Needs lib/synth.js (for its seeds). Everything is on self.Spheres. */
(function (root) {
  "use strict";
  const Y = root.Synth;
  const AU_M = 1.495978707e11;
  const NOTE = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  const finite = (value) => typeof value === "number" && Number.isFinite(value);

  // -- a system's bodies, from the journal or from EDSM, in one shape -------------------------------------------------------
  /** What a planet is made of, as the voice it plays. */
  function family(text) {
    const t = String(text || "").toLowerCase();
    if (/(water|ammonia)[- ]based life/.test(t)) return "lifegas";
    if (/gas giant|water giant|helium/.test(t)) return "gas";
    if (/earth/.test(t)) return "earthlike";
    if (/water world/.test(t)) return "water";
    if (/ammonia world/.test(t)) return "ammonia";
    if (/metal.?rich/.test(t)) return "metalrich";
    if (/high metal/.test(t)) return "metal";
    if (/rocky ice/.test(t)) return "rockyice";
    if (/icy/.test(t)) return "ice";
    return "rock";
  }

  /** A star's type as a short code: "K", "D", "N", "H", "giant:M", "supergiant:A", "TTS"... (the journal's or EDSM's words). */
  function starCode(text) {
    const t = String(text || "").trim();
    if (!t) return "";
    if (/black hole|^H$|SupermassiveBlackHole/i.test(t)) return "H";
    if (/neutron|^N$/i.test(t)) return "N";
    if (/white dwarf|^D[A-Z]*$/i.test(t)) return "D";
    if (/t tauri|^TTS$/i.test(t)) return "TTS";
    if (/herbig|^AeBe$/i.test(t)) return "AeBe";
    if (/wolf-rayet|^W[NCO]*$/i.test(t)) return "W";
    if (/^MS/i.test(t)) return "MS";
    if (/^S[- ]type|^S$/i.test(t)) return "S";
    if (/^C[NJH]?(d)?([ -]|$)|carbon/i.test(t)) return "C";
    const letter = (t.match(/^([OBAFGKMLTY])/) || [])[1] || "";
    if (!letter) return "";
    if (/super ?giant/i.test(t)) return `supergiant:${letter}`;
    if (/giant/i.test(t)) return `giant:${letter}`;
    return letter;
  }

  const parentOf = (parents) => {
    const first = Array.isArray(parents) && parents[0] ? Object.entries(parents[0])[0] : null;
    return first ? `${first[0]}:${first[1]}` : "";
  };
  const notBelt = (ring) => !/belt/i.test(String(ring?.name || ring?.Name || ""));

  /** A body from a journal Scan event. */
  function fromScan(event) {
    const star = Boolean(event.StarType);
    return {
      id: finite(event.BodyID) ? event.BodyID : null, name: String(event.BodyName || ""), star,
      cls: String(event.StarType || event.PlanetClass || ""), code: star ? starCode(event.StarType) : "",
      family: star ? "star" : family(event.PlanetClass), parent: parentOf(event.Parents),
      period_d: finite(event.OrbitalPeriod) ? Math.abs(event.OrbitalPeriod) / 86400 : null,
      a_au: finite(event.SemiMajorAxis) ? event.SemiMajorAxis / AU_M : null, ecc: finite(event.Eccentricity) ? event.Eccentricity : null,
      rotation_d: finite(event.RotationPeriod) ? Math.abs(event.RotationPeriod) / 86400 : null, tidal: Boolean(event.TidalLock),
      rings: (event.Rings || []).filter(notBelt).length, terraform: /terraform/i.test(String(event.TerraformState || "")),
      landable: Boolean(event.Landable), radius_km: finite(event.Radius) ? event.Radius / 1000 : null,
      distance_ls: finite(event.DistanceFromArrivalLS) ? event.DistanceFromArrivalLS : null,
      anomaly: finite(event.MeanAnomaly) ? event.MeanAnomaly : null, bio: 0,
    };
  }

  /** A body as EDSM lists it (vc.galaxy.bodies). */
  function fromEdsm(row) {
    const star = row.type === "Star";
    return {
      id: finite(row.bodyId) ? row.bodyId : null, name: String(row.name || ""), star, cls: String(row.subType || ""),
      code: star ? starCode(row.subType) : "", family: star ? "star" : family(row.subType), parent: parentOf(row.parents),
      period_d: finite(row.orbitalPeriod) ? Math.abs(row.orbitalPeriod) : null, a_au: finite(row.semiMajorAxis) ? row.semiMajorAxis : null,
      ecc: finite(row.orbitalEccentricity) ? row.orbitalEccentricity : null,
      rotation_d: finite(row.rotationalPeriod) ? Math.abs(row.rotationalPeriod) : null, tidal: Boolean(row.rotationalPeriodTidallyLocked),
      rings: (row.rings || []).filter(notBelt).length, terraform: /candidate|terraform/i.test(String(row.terraformingState || "")),
      landable: Boolean(row.isLandable), radius_km: finite(row.radius) ? row.radius * (star ? 695700 : 1) : null,
      distance_ls: finite(row.distanceToArrival) ? row.distanceToArrival : null, anomaly: null, bio: 0, main: Boolean(row.isMainStar),
    };
  }

  /** Bodies merged by name: the journal's (what you scanned) over EDSM's (what others did). */
  function merge(mine, theirs) {
    const byName = new Map((theirs || []).map((body) => [body.name, body]));
    for (const body of mine || []) byName.set(body.name, {...byName.get(body.name), ...body, bio: Math.max(body.bio || 0, byName.get(body.name)?.bio || 0)});
    return [...byName.values()];
  }

  /** The system's main star: the one at the arrival point. */
  function mainStar(bodies) {
    return bodies.find((body) => body.star && (body.main || body.distance_ls === 0)) || bodies.find((body) => body.star) || null;
  }

  const shortName = (system, body) => (body.name.toLowerCase().startsWith(String(system).toLowerCase())
    ? body.name.slice(String(system).length).trim() || body.name : body.name);

  // -- the harmonies: orbits that keep time with each other -------------------------------------------------------------------
  const RATIOS = [[2, 1], [3, 2], [4, 3], [5, 3], [3, 1], [5, 2]];
  const TOLERANCE = 0.0015;
  const SPIN = [[3, 2], [2, 1], [5, 2]];

  /** The worlds that go round the same parent, slowest last. */
  function groups(bodies) {
    const byParent = new Map();
    for (const body of bodies) {
      if (!body.parent || !finite(body.period_d) || body.period_d <= 0) continue;
      if (!byParent.has(body.parent)) byParent.set(body.parent, []);
      byParent.get(body.parent).push(body);
    }
    return [...byParent.values()].map((list) => list.sort((a, b) => a.period_d - b.period_d));
  }

  /** Mean-motion resonances (two orbits in a whole-number ratio, within 0.15%), chains of them (three or more in a row;
   *  1:2:4 is a Laplace chain, like Jupiter's moons Io, Europa and Ganymede), and spin-orbit resonances (a world that
   *  turns 3 times every 2 orbits, as Mercury does). */
  function resonances(bodies) {
    const found = [];
    for (const group of groups(bodies)) {
      const links = [];
      for (let i = 0; i < group.length; i += 1) {
        for (let j = i + 1; j < group.length && j <= i + 2; j += 1) {
          const ratio = group[j].period_d / group[i].period_d;
          for (const [p, q] of RATIOS) {
            const off = ratio / (p / q) - 1;
            if (Math.abs(off) < TOLERANCE) {
              found.push({kind: "orbit", ratio: `${p}:${q}`, bodies: [group[i].name, group[j].name], off});
              if (j === i + 1) links.push({at: i, p, q});
              break;
            }
          }
        }
      }
      // Chains: resonances between neighbours, three or more worlds in a row.
      let run = [];
      const flush = () => {
        if (run.length >= 2) {
          const names = [group[run[0].at].name, ...run.map((link) => group[link.at + 1].name)];
          const laplace = run.every((link) => link.p === 2 && link.q === 1);
          found.push({kind: laplace ? "laplace" : "chain", ratio: laplace ? [1, ...run.map((_, i) => 2 ** (i + 1))].join(":")
            : run.map((link) => `${link.p}:${link.q}`).join(", "), bodies: names, off: 0});
        }
        run = [];
      };
      for (const link of links) {
        if (run.length && run[run.length - 1].at + 1 !== link.at) flush();
        run.push(link);
      }
      flush();
    }
    for (const body of bodies) {
      if (body.tidal || !finite(body.rotation_d) || !finite(body.period_d) || body.rotation_d <= 0) continue;
      const turns = body.period_d / body.rotation_d;
      for (const [p, q] of SPIN) {
        const off = turns / (p / q) - 1;
        if (Math.abs(off) < TOLERANCE) {
          found.push({kind: "spin", ratio: `${p}:${q}`, bodies: [body.name], off});
          break;
        }
      }
    }
    return found;
  }

  const TIMES = ["", "once", "twice", "three times", "four times", "five times"];
  const COUNT = ["", "one", "two", "three", "four", "five"];
  const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] || "");

  /** A harmony in words. */
  function harmonyText(harmony) {
    const names = harmony.bodies;
    const [p, q] = String(harmony.ratio).split(":").map(Number);
    const within = harmony.off ? `, within ${(Math.abs(harmony.off) * 100).toFixed(2)}%` : "";
    if (harmony.kind === "spin") return `${names[0]} turns ${TIMES[p] || `${p} times`} on its axis every ${COUNT[q] || q} orbits (${harmony.ratio}, as Mercury does${within})`;
    if (harmony.kind === "laplace") return `${list(names)} make a Laplace chain, ${harmony.ratio}, like Jupiter's moons Io, Europa and Ganymede`;
    if (harmony.kind === "chain") return `${list(names)} make a chain of resonances (${harmony.ratio})`;
    return `${names[0]} goes round ${TIMES[p] || `${p} times`} while ${names[1]} goes round ${TIMES[q] || `${q} times`} (${harmony.ratio}${within})`;
  }

  const RARITY = {laplace: 3, chain: 2, spin: 1.5, orbit: 1};

  // -- the music ------------------------------------------------------------------------------------------------------------
  // The key: a scale, and a root (MIDI), for each kind of main star. Hot stars bright and open, cool ones dark and close.
  const KEYS = {
    O: ["Lydian", [0, 2, 4, 6, 7, 9, 11], 57], B: ["Lydian", [0, 2, 4, 6, 7, 9, 11], 55], A: ["major", [0, 2, 4, 5, 7, 9, 11], 53],
    F: ["Mixolydian", [0, 2, 4, 5, 7, 9, 10], 52], G: ["major pentatonic", [0, 2, 4, 7, 9], 50], K: ["Dorian", [0, 2, 3, 5, 7, 9, 10], 50],
    M: ["minor pentatonic", [0, 3, 5, 7, 10], 45], L: ["Aeolian", [0, 2, 3, 5, 7, 8, 10], 43], T: ["Aeolian", [0, 2, 3, 5, 7, 8, 10], 41],
    Y: ["Aeolian", [0, 2, 3, 5, 7, 8, 10], 40], D: ["whole-tone", [0, 2, 4, 6, 8, 10], 59], N: ["Phrygian", [0, 1, 3, 5, 7, 8, 10], 47],
    H: ["in scale", [0, 1, 5, 7, 8], 38], W: ["Hungarian minor", [0, 2, 3, 6, 7, 8, 11], 50], C: ["harmonic minor", [0, 2, 3, 5, 7, 8, 11], 47],
    S: ["harmonic minor", [0, 2, 3, 5, 7, 8, 11], 46], MS: ["harmonic minor", [0, 2, 3, 5, 7, 8, 11], 46],
    TTS: ["major pentatonic", [0, 2, 4, 7, 9], 55], AeBe: ["Lydian", [0, 2, 4, 6, 7, 9, 11], 57],
  };

  const INSTRUMENT = {gas: "pad", lifegas: "pad", earthlike: "choir", water: "choir", ammonia: "choir", metalrich: "metalrich",
    metal: "metal", rockyice: "kalimba", ice: "bell", rock: "marimba", star: "drone"};
  const SOUNDS_LIKE = {pad: "a warm pad", choir: "a choir", metalrich: "a hard metal bar", metal: "a metal bar", kalimba: "a kalimba",
    bell: "a bell", marimba: "a marimba", drone: "a drone", glass: "glass", rumble: "a rumble", tick: "a pulse"};
  const LENGTH = {pad: 3.2, choir: 3, metalrich: 1.6, metal: 2, kalimba: 1, bell: 2.4, marimba: 0.9, glass: 3, drone: 12, rumble: 12, ping: 0.4, shimmer: 1.4, tick: 0.05};

  const noteName = (midi) => `${NOTE[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

  /** The key the main star sets: {name, root, scale, words}. */
  function keyOf(star) {
    const code = star?.code || "G";
    const base = code.replace(/^(super)?giant:/, "");
    const [mode, scale, root] = KEYS[base] || KEYS.G;
    const shift = code.startsWith("supergiant:") ? -7 : code.startsWith("giant:") ? -5 : 0;
    const tonic = root + shift;
    return {name: `${NOTE[((tonic % 12) + 12) % 12]} ${mode}`, root: tonic, scale, mode, code};
  }

  const scaleNote = (key, degree) => key.root + key.scale[((degree % key.scale.length) + key.scale.length) % key.scale.length]
    + 12 * Math.floor(degree / key.scale.length);
  const clampMidi = (midi) => Math.max(31, Math.min(98, midi));

  /** A system's score: its key, a voice for each world (and each star), its drones and its harmonies.
   *  Each voice: {name, short, instrument, midi, beats (between notes), first (beat of its first note), gain, pan,
   *  extras: [{instrument, midi, length, gain, delay}], length, words}. */
  function compose(system) {
    const bodies = system.bodies || [];
    const main = mainStar(bodies);
    const key = keyOf(main);
    const rand = Y.random(Y.seedOf(system.name));
    const voices = [];
    const drones = [];
    // The main star: a drone (a black hole rumbles, a white dwarf rings like glass, a neutron star pulses too).
    const code = key.code.replace(/^(super)?giant:/, "");
    if (code === "H") drones.push({instrument: "rumble", midi: key.root - 12, gain: 0.9});
    else if (code === "D") drones.push({instrument: "glass", midi: key.root + 12, gain: 0.35}, {instrument: "drone", midi: key.root - 12, gain: 0.4});
    else drones.push({instrument: "drone", midi: key.root - 12, gain: 0.55});
    // Other stars: drones on the chord's third and fifth.
    bodies.filter((body) => body.star && body !== main).slice(0, 3).forEach((star, index) => {
      drones.push({instrument: "drone", midi: clampMidi(scaleNote(key, [2, 4, 6][index] ?? 4) - 12), gain: 0.3, name: star.name});
    });

    // Worlds round a star (or a pair of stars) ladder up the scale, the farthest lowest; moons ring above their planet.
    const orbiting = bodies.filter((body) => !body.star && (finite(body.distance_ls) || finite(body.a_au)));
    const byId = new Map(bodies.filter((body) => finite(body.id)).map((body) => [body.id, body]));
    const isMoon = (body) => /^Planet:/.test(body.parent);
    const planets = orbiting.filter((body) => !isMoon(body))
      .sort((a, b) => (b.distance_ls ?? b.a_au * 499) - (a.distance_ls ?? a.a_au * 499));
    const span = key.scale.length * 2;
    const pitch = new Map();
    let last = -1;
    planets.forEach((body, i) => {
      const degree = Math.max(last + 1, Math.round((i * span) / Math.max(1, planets.length - 1)));
      last = degree;
      pitch.set(body, clampMidi(scaleNote(key, degree) + 12 - (body.family === "gas" || body.family === "lifegas" ? 12 : 0)));
    });
    const moonsOf = new Map();
    for (const moon of orbiting.filter(isMoon).sort((a, b) => (a.period_d ?? 0) - (b.period_d ?? 0))) {
      const parentId = Number(moon.parent.split(":")[1]);
      if (!moonsOf.has(parentId)) moonsOf.set(parentId, []);
      moonsOf.get(parentId).push(moon);
    }
    for (const [parentId, moons] of moonsOf) {
      const parent = byId.get(parentId);
      const base = parent && pitch.has(parent) ? pitch.get(parent) + 12 : scaleNote(key, span) + 12;
      moons.forEach((moon, i) => {
        // The innermost moon highest: up the scale from the planet's octave.
        const degreeOfBase = key.scale.indexOf(((base - key.root) % 12 + 12) % 12);
        const lift = degreeOfBase >= 0 ? scaleNote(key, degreeOfBase + (moons.length - 1 - i)) - scaleNote(key, degreeOfBase) : 0;
        pitch.set(moon, clampMidi(base + lift));
      });
    }

    // Time: worlds round the same parent keep their real ratio; the quickest plays once a beat (moons twice).
    for (const group of groups(orbiting)) {
      const quickest = group[0].period_d;
      for (const body of group) {
        const raw = (body.period_d / quickest) * (isMoon(body) ? 0.5 : 1);
        body._beats = raw <= 16 ? raw : 16 * Math.pow(raw / 16, 0.4);
      }
    }
    const harmonies = resonances(bodies);
    const harmonious = new Set(harmonies.flatMap((row) => row.bodies));
    [...planets, ...orbiting.filter(isMoon)].forEach((body, i) => {
      if (!pitch.has(body)) return;
      const instrument = INSTRUMENT[body.family] || "marimba";
      const midi = pitch.get(body);
      const beats = finite(body._beats) ? body._beats : 4 + rand() * 12;
      const first = finite(body.anomaly) ? ((360 - body.anomaly) / 360) * beats : rand() * beats;
      const size = finite(body.radius_km) ? Math.min(1, Math.max(0, Math.log10(body.radius_km / 500) / 2)) : 0.4;
      const extras = [];
      if (body.rings) extras.push({instrument: "shimmer", midi: midi + 12, length: LENGTH.shimmer, gain: 0.28, delay: 0.02});
      for (let n = 0; n < Math.min(4, body.bio || 0); n += 1) {
        extras.push({instrument: "ping", midi: clampMidi(scaleNote(key, span + 2 + n * 2) + 12), length: LENGTH.ping, gain: 0.3, delay: 0.12 + n * 0.09});
      }
      if (body.terraform) {
        const fifth = key.scale.includes(7) ? midi + 7 : midi + 5;
        extras.push({instrument: "glass", midi: clampMidi(fifth), length: 2, gain: 0.22, delay: 0});
      }
      delete body._beats;
      voices.push({name: body.name, short: shortName(system.name, body), family: body.family, instrument, midi, note: noteName(midi),
        beats, first, period_d: body.period_d, length: LENGTH[instrument] * (body.tidal ? 1.4 : 1),
        gain: (0.42 + 0.38 * size) * (isMoon(body) ? 0.7 : 1), pan: ((i % 5) - 2) / 3, extras, moon: isMoon(body),
        harmony: harmonious.has(body.name), tidal: body.tidal, rings: body.rings, bio: body.bio || 0, terraform: body.terraform,
        words: SOUNDS_LIKE[instrument]});
    });
    if (code === "N") voices.push({name: main?.name || system.name, short: "pulsar", family: "star", instrument: "tick", midi: key.root + 24,
      note: noteName(key.root + 24), beats: 0.25, first: 0, length: LENGTH.tick, gain: 0.35, pan: 0, extras: [], words: "a pulse", pulsar: true});
    return {system: system.name, key, main: main ? {name: main.name, code: key.code, cls: main.cls} : null, voices, drones, harmonies};
  }

  /** The notes of a score from `from` to `to` seconds, at `bpm` (with "keep time", each world's gap rounded to the
   *  nearest quarter beat): [{at, instrument, midi, length, gain, pan, seed, voice}]. */
  /** When a voice plays: every `beats` beats from beat `first` (with "keep time", both rounded to quarter beats). */
  function timing(voice, keepTime = true) {
    if (keepTime === false) return {beats: voice.beats, first: voice.first};
    const beats = Math.max(0.25, Math.round(voice.beats * 4) / 4);
    return {beats, first: (Math.round(voice.first * 4) / 4) % beats};
  }

  function events(score, from, to, bpm = 96, options = {}) {
    const spb = 60 / bpm;
    const out = [];
    const muted = options.muted || new Set();
    score.voices.forEach((voice, index) => {
      if (muted.has(voice.name)) return;
      const {beats, first} = timing(voice, options.keepTime);
      const gap = beats * spb;
      let k = Math.max(0, Math.ceil((from - first * spb) / gap));
      for (let at = first * spb + k * gap; at < to; k += 1, at = first * spb + k * gap) {
        out.push({at, instrument: voice.instrument, midi: voice.midi, length: voice.length, gain: voice.gain, pan: voice.pan, seed: index + 1, voice: voice.name});
        for (const extra of voice.extras) {
          out.push({at: at + extra.delay, instrument: extra.instrument, midi: extra.midi, length: extra.length, gain: extra.gain * voice.gain, pan: voice.pan, seed: index + 101});
        }
      }
    });
    if (options.drones !== false) {
      for (let at = Math.ceil(from / 10) * 10; at < to; at += 10) {
        score.drones.forEach((drone, i) => out.push({at, instrument: drone.instrument, midi: drone.midi, length: LENGTH[drone.instrument] || 12,
          gain: drone.gain, pan: (i % 2 ? 0.25 : -0.25), seed: 900 + i, drone: true}));
      }
    }
    return out.sort((a, b) => a.at - b.at);
  }

  /** A system's signature: its star rises, then each world sounds once, nearest first; then those in harmony
   *  sound together. With `long`, a few bars of its orbits follow. {events, seconds}. */
  function signature(score, long = false) {
    const out = [];
    score.drones.forEach((drone, i) => out.push({at: 0, instrument: drone.instrument, midi: drone.midi, length: long ? 24 : 10,
      gain: drone.gain, pan: i % 2 ? 0.25 : -0.25, seed: 900 + i}));
    const order = [...score.voices].filter((voice) => !voice.pulsar).sort((a, b) => b.midi - a.midi);
    const step = Math.max(0.16, Math.min(0.32, 5 / Math.max(1, order.length)));
    let at = 0.9;
    order.forEach((voice, index) => {
      out.push({at, instrument: voice.instrument, midi: voice.midi, length: voice.length, gain: voice.gain, pan: voice.pan, seed: index + 1});
      for (const extra of voice.extras) {
        out.push({at: at + extra.delay, instrument: extra.instrument, midi: extra.midi, length: extra.length, gain: extra.gain * voice.gain, pan: voice.pan, seed: index + 101});
      }
      at += step;
    });
    at += 0.5;
    for (const harmony of score.harmonies) {
      const together = score.voices.filter((voice) => harmony.bodies.includes(voice.name));
      together.forEach((voice, index) => out.push({at: at + index * 0.03, instrument: voice.instrument, midi: voice.midi, length: voice.length,
        gain: voice.gain, pan: voice.pan, seed: index + 1}));
      if (together.length) at += 1.1;
    }
    if (score.voices.some((voice) => voice.pulsar)) {
      const pulsar = score.voices.find((voice) => voice.pulsar);
      for (let t = 0.4; t < at; t += 0.25) out.push({at: t, instrument: "tick", midi: pulsar.midi, length: 0.05, gain: 0.3, pan: 0, seed: 7});
    }
    let seconds = Math.max(6, at + 3);
    if (long) {
      const bars = events(score, 0, 14, 96, {drones: false}).map((event) => ({...event, at: event.at + seconds - 1}));
      out.push(...bars);
      seconds += 15;
    }
    return {events: out.sort((a, b) => a.at - b.at), seconds};
  }

  /** The main star in words: "K star" (the journal's class), "K (Yellow-Orange) Star" (EDSM's). */
  const starWords = (main) => (!main?.cls ? "star" : /star|black hole/i.test(main.cls) ? main.cls : `${main.cls} star`);

  /** A score in one sentence: its key and voices, and its harmonies. */
  function describe(score) {
    if (!score.voices.length && !score.drones.length) return `${score.system}: nothing to play yet. Scan its bodies and they join in.`;
    const counts = {};
    for (const voice of score.voices) counts[voice.words] = (counts[voice.words] || 0) + 1;
    const voices = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([words, n]) => (n > 1 ? `${n} × ${words.replace(/^an? /, "")}` : words));
    const best = [...score.harmonies].sort((a, b) => RARITY[b.kind] - RARITY[a.kind])[0];
    const harmonies = best ? ` ${score.harmonies.length === 1 ? "A harmony" : `${score.harmonies.length} harmonies`}: ${harmonyText(best)}.` : "";
    return `The song of ${score.system} is in ${score.key.name} (its ${starWords(score.main)} sets the key)`
      + `${voices.length ? `, played by ${list(voices)}` : ""}.${harmonies}`;
  }

  root.Spheres = {family, starCode, fromScan, fromEdsm, merge, mainStar, shortName, groups, resonances, harmonyText, RARITY, keyOf,
    compose, timing, events, signature, describe, starWords, noteName, INSTRUMENT, SOUNDS_LIKE, LENGTH};
})(typeof self !== "undefined" ? self : globalThis);
