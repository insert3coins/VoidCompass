// Flight's holograms: a route through real star positions, a world, a Coriolis and the way into witch space.
import {M, V, TAU} from "./holo.js";

const hash = (x, y = 0, z = 0) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const noise = (p) => {
  const i = p.map(Math.floor), f = p.map((v, k) => { const t = v - i[k]; return t * t * (3 - 2 * t); }); let out = 0;
  for (let c = 0; c < 8; c++) { const o = [c & 1, c >> 1 & 1, c >> 2 & 1]; out += hash(i[0] + o[0], i[1] + o[1], i[2] + o[2]) * o.reduce((w, bit, k) => w * (bit ? f[k] : 1 - f[k]), 1); }
  return out;
};
function sphere(passes) {
  const t = (1 + Math.sqrt(5)) / 2, v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(V.norm);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let pass = 0; pass < passes; pass++) { const seen = new Map(), half = (a, b) => { const key = a < b ? a * 1e5 + b : b * 1e5 + a; if (!seen.has(key)) { seen.set(key, v.length); v.push(V.norm(V.add(v[a], v[b]))); } return seen.get(key); }; f = f.flatMap(([a, b, c]) => { const x = half(a, b), y = half(b, c), z = half(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); }
  return {v, f};
}

// ---- The route ------------------------------------------------------------------------------------------------
// Star positions, turned so the whole run climbs from the lower left to the upper right, and kept to scale.
function layRoute(stars) {
  const first = stars[0].at, along = V.norm(V.sub(stars[stars.length - 1].at, first)), long = Math.hypot(...V.sub(stars[stars.length - 1].at, first)) || 1;
  const off = stars.map((star) => { const d = V.sub(star.at, first); return V.sub(d, V.mul(along, V.dot(d, along))); }), widest = off.reduce((a, b) => Math.hypot(...a) > Math.hypot(...b) ? a : b);
  // A straight line (always, with one jump left) has no widest bend, only rounding: any way across it will do.
  const bent = Math.hypot(...widest) > long * 1e-6, up = V.norm(bent ? widest : V.cross(along, Math.abs(along[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), side = V.cross(along, up), tilt = M.rz(.66);
  return stars.map((star) => { const d = V.sub(star.at, first), k = 2.5 / long; return M.point(tilt, [V.dot(d, along) * k - 1.25, V.dot(d, up) * k, V.dot(d, side) * k]); });
}
const ball = (kit) => { const {v, f} = sphere(3); kit.on({kind: 'lit'}, () => { for (const t of f) kit.triangle(...t.map((i) => v[i]), ...t.map((i) => v[i])); }); };
const halo = (kit) => { for (const [r, ink] of [[1.7, .7], [2.3, .28]]) kit.line(Array.from({length: 40}, (_, i) => [Math.cos(i / 40 * TAU) * r, Math.sin(i / 40 * TAU) * r, 0]), ink, true); };
const dust = (kit) => { for (let i = 0; i < 170; i++) { const p = [(hash(i, 1) - .5) * 5, (hash(i, 2) - .5) * 4, (hash(i, 3) - .5) * 4 - .6], s = .004 + hash(i, 4) * .006; kit.line([V.add(p, [-s, 0, 0]), V.add(p, [s, 0, 0])], .15 + hash(i, 5) * .5); } };
const leg = (a, b, dashed, ink) => (kit) => {
  const d = V.sub(b, a), long = Math.hypot(...d), n = V.mul(d, 1 / long), from = .1, to = long - .1; if (!dashed) { kit.line([V.add(a, V.mul(n, from)), V.add(a, V.mul(n, to))], ink); return; }
  for (let t = from; t < to; t += .055) kit.line([V.add(a, V.mul(n, t)), V.add(a, V.mul(n, Math.min(to, t + .032)))], ink);
};

// ---- The world below, with the place you're heading for pinned on it --------------------------------------------
const onGlobe = (lat, lon, r = 1) => { const a = lat * Math.PI / 180, b = lon * Math.PI / 180; return [Math.cos(a) * Math.sin(b) * r, Math.sin(a) * r, Math.cos(a) * Math.cos(b) * r]; };
function globe(kit, {lat = null, lon = null, seed = 0} = {}) {
  // Its craters are made up, the same each time for one world.
  const {v, f} = sphere(5), craters = Array.from({length: 46}, (_, i) => ({at: V.norm([hash(i, 1, seed) - .5, hash(i, 2, seed) - .5, hash(i, 3, seed) - .5]), r: .05 + hash(i, 4, seed) ** 3 * .22}));
  const shade = [], p = v.map((n, i) => {
    let r = 1 + (noise(n.map((x) => x * 3 + 4)) - .5) * .03 + (noise(n.map((x) => x * 9 + 2)) - .5) * .016; let tone = .5 + (noise(n.map((x) => x * 2.1 + 9)) - .5) * 1.1;
    for (const c of craters) { const d = Math.acos(Math.min(1, V.dot(n, c.at))) / c.r; if (d < 1.25) { r -= d < 1 ? .05 * c.r * (1 - d * d) * 4 : -.035 * c.r * 2; tone += d < 1 ? -.12 : .16; } }
    shade[i] = Math.max(.3, Math.min(.95, tone + .12)); return V.mul(n, r);
  });
  const normals = p.map(() => [0, 0, 0]); for (const [a, b, c] of f) { const n = V.cross(V.sub(p[b], p[a]), V.sub(p[c], p[a])); for (const i of [a, b, c]) normals[i] = V.add(normals[i], n); }
  for (const t of f) kit.triangle(...t.map((i) => p[i]), ...t.map((i) => normals[i]), t.map((i) => shade[i]));
  for (let a = -60; a <= 60; a += 30) kit.line(Array.from({length: 73}, (_, i) => onGlobe(a, i * 5, 1.012)), a ? .26 : .5);
  for (let b = 0; b < 180; b += 30) kit.line(Array.from({length: 73}, (_, i) => onGlobe(i * 5, b, 1.012)), .22);
  if (lat === null || lon === null) return;
  // The pin: a lit stem, a head and two rings on the ground.
  const base = onGlobe(lat, lon, 1.015), up = V.norm(base), side = V.norm(V.cross([0, 1, 0], up)), over = V.cross(up, side);
  kit.on({kind: 'warm'}, () => { kit.tube([base, V.mul(up, 1.2)], .008); const {v: w, f: g} = sphere(2); for (const t of g) kit.triangle(...t.map((i) => V.add(V.mul(up, 1.22), V.mul(w[i], .036))), ...t.map((i) => w[i])); });
  for (const [r, ink] of [[.075, 1], [.14, .6]]) kit.line(Array.from({length: 36}, (_, i) => { const a = i / 36 * TAU; return V.add(V.mul(up, 1.022), V.add(V.mul(side, Math.cos(a) * r), V.mul(over, Math.sin(a) * r))); }), ink, true);
}

// ---- A Coriolis: the cuboctahedron of our Nav HUD's, with its plating, city lights and mail slot ----------------
function coriolis(kit) {
  const q = Math.SQRT1_2, spin = (p) => [(p[0] - p[1]) * q, (p[0] + p[1]) * q, p[2]], v = [];
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) v.push([a, b, 0], [a, 0, b], [0, a, b]);
  const faces = [];
  for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) { const [p, r] = [0, 1, 2].filter((o) => o !== axis); faces.push(v.filter((n) => n[axis] === sign).sort((a, b) => Math.atan2(a[r], a[p]) - Math.atan2(b[r], b[p]))); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) faces.push([[x, y, 0], [x, 0, z], [0, y, z]]);
  faces.map((face) => face.map(spin)).forEach((face, index) => {
    const c = V.mul(face.reduce(V.add, [0, 0, 0]), 1 / face.length), n = V.norm(c), square = face.length === 4, slot = square && c[2] > .9;
    const grow = (k, lift) => face.map((p) => V.add(V.add(c, V.mul(V.sub(p, c), k)), V.mul(n, lift))), fan = (loop) => { for (let i = 1; i < loop.length - 1; i++) kit.triangle(loop[0], loop[i], loop[i + 1], n); };
    const wall = (low, high) => low.forEach((a, i) => { const b = low[(i + 1) % low.length], e = high[(i + 1) % low.length], d = high[i]; let m = V.cross(V.sub(b, a), V.sub(d, a)); if (V.dot(m, V.sub(a, c)) < 0) m = V.mul(m, -1); kit.quad(a, b, e, d, m); });
    kit.on({tone: square ? .62 : .46}, () => fan(face)); kit.line(face, 1, true);
    if (square) {
      const a = grow(.8, 0), b = grow(.76, .035); kit.on({tone: .86}, () => { wall(a, b); fan(b); }); kit.line(b, .9, true); kit.line(a, .45, true);
      if (!slot) {
        const d = grow(.4, .036), e = grow(.36, .07); kit.on({tone: .95}, () => { wall(d, e); fan(e); }); kit.line(e, .9, true);
        for (let i = 0; i < 4; i++) { const m = V.mix(b[i], b[(i + 1) % 4], .5), o = V.mix(d[i], d[(i + 1) % 4], .5); kit.line([V.add(m, V.mul(n, .002)), V.add(o, V.mul(n, .002))], .5); for (const k of [.25, .75]) kit.line([V.mix(b[i], b[(i + 1) % 4], k), V.mix(d[i], d[(i + 1) % 4], k)].map((p) => V.add(p, V.mul(n, .002))), .3); }
      }
    } else {
      kit.line(grow(.82, .004), .5, true); kit.line(grow(.4, .004), .35, true);
      // City lights over each triangle.
      const [A, B, C] = grow(.76, .004), across = V.norm(V.sub(B, A)), down = V.cross(n, across);
      kit.on({kind: 'lit'}, () => { for (let i = 0; i < 46; i++) { let s = hash(index, i, 1), t = hash(index, i, 2); if (s + t > 1) { s = 1 - s; t = 1 - t; } const p = V.add(A, V.add(V.mul(V.sub(B, A), s), V.mul(V.sub(C, A), t))), w = .008 + hash(index, i, 3) * .022, h = .006 + hash(index, i, 4) * .008; kit.quad(...[[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => V.add(p, V.add(V.mul(across, x), V.mul(down, y)))), n); } });
    }
    if (slot) {
      kit.on({m: M.move(0, 0, 1.05)}, () => { kit.on({tone: .95}, () => kit.box(1.16, .42, .05, {bevel: .015, corner: .08})); kit.on({m: M.move(0, 0, .027), tone: .08}, () => kit.box(.94, .2, .012, {bevel: .003, corner: .03}));
        for (const y of [-.145, .145]) kit.on({m: M.move(0, y, .03), kind: 'lit'}, () => kit.box(.9, .024, .01, {bevel: .002, corner: .004})); });
      for (const x of [-.36, 0, .36]) kit.line([[x - .03, -.06, 1.085], [x + .03, 0, 1.085], [x - .03, .06, 1.085]], .55);
    }
  });
}
// Witch space, piece by piece: broken rings, streaks and the sparks round the aperture, each on a bone of its own.
const rings = (kit) => { for (let i = 0; i < 18; i++) kit.on({bone: i}, () => { const long = TAU * (.5 + hash(i, 21) * .42), from = hash(i, 22) * TAU; kit.line(Array.from({length: 49}, (_, k) => [Math.cos(from + long * k / 48), Math.sin(from + long * k / 48), 0]), i % 4 ? .45 : .95); }); };
const streaks = (kit) => { for (let i = 0; i < 18; i++) kit.on({bone: i}, () => kit.line([[0, 0, 0], [0, 0, 1]], .4 + hash(i, 23) * .6)); };
const sparks = (kit) => { for (let i = 0; i < 18; i++) kit.on({bone: i}, () => kit.line([[-.11, 0, 0], [.11, 0, 0]], .35 + hash(i, 24) * .65)); };
export const FlightModels = {hash, rings, streaks, sparks, layRoute, ball, halo, dust, leg, globe, onGlobe, coriolis};
