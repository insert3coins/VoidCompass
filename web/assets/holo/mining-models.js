// The Rhino (six wheels, a caged cab, a door amidships and the hold behind, after the developer's screenshots), a
// prospected asteroid, the plate things stand on, and the Navigation HUD's own vehicles in the same hologram. z is
// forward.
import {M, V, TAU} from "./holo.js";

const ALONG = M.ry(-Math.PI / 2);      // a shape drawn as (forward, up) set on its side
const ACROSS = M.ry(Math.PI / 2);      // a round piece with its axle across

const AXLES = [2.12, -.12, -2.36], WHEEL = {r: .84, x: 1.5, y: .84};
function rhino(kit) {
  const side = (shape, wide, options) => kit.on({m: ALONG}, () => kit.cut(shape, wide, options));
  // Underbody, cab, the tall middle with its doors, and the hold that falls away behind.
  kit.on({tone: .34}, () => side([[3.0, 1.02], [3.1, 1.26], [-3.3, 1.26], [-3.1, .98]], 1.5, {bevel: .05}));
  kit.on({tone: .55}, () => side([[3.2, 1.22], [3.42, 1.5], [3.3, 1.72], [1.78, 2.98], [.3, 3.06], [.3, 1.22]], 1.86, {bevel: .12}));
  kit.on({tone: .86}, () => side([[.36, 1.14], [.4, 3.16], [-.78, 3.14], [-.82, 1.14]], 2.16, {bevel: .1}));
  kit.on({tone: .74}, () => side([[-.78, 1.2], [-.78, 3.0], [-2.1, 2.78], [-3.3, 2.28], [-3.56, 1.72], [-3.2, 1.2]], 1.94, {bevel: .12}));
  // Glass: the slope ahead, and two panes each side.
  const slope = Math.atan2(2.98 - 1.72, 3.3 - 1.78);
  kit.on({m: M.chain(M.move(0, 2.35, 2.56), M.rx(slope - Math.PI / 2)), kind: 'visor'}, () => kit.cut([[-.74, -.78], [.74, -.78], [.8, .1], [.72, .84], [-.72, .84], [-.8, .1]], .06, {bevel: .02}));
  kit.on({m: M.chain(M.move(0, 2.37, 2.585), M.rx(slope - Math.PI / 2)), tone: .8}, () => kit.box(.06, 1.62, .06));
  kit.both(() => {
    kit.on({m: M.chain(M.move(.95, 0, 0), ALONG), kind: 'visor'}, () => { kit.cut([[2.98, 1.62], [3.02, 1.74], [2.1, 2.5], [1.62, 1.62]], .05, {bevel: .015}); kit.cut([[1.48, 1.64], [1.9, 2.62], [1.68, 2.78], [.62, 2.84], [.58, 1.64]], .05, {bevel: .015}); });
    // The door, its frame and the badge on it.
    kit.on({m: M.chain(M.move(1.09, 0, 0), ALONG)}, () => {
      kit.on({tone: .42}, () => kit.cut([[-.62, 1.34], [.2, 1.34], [.26, 1.5], [.26, 2.66], [.14, 2.8], [-.56, 2.8], [-.68, 2.66], [-.68, 1.5]], .06, {bevel: .02}));
      kit.on({tone: .95}, () => kit.cut([[-.5, 1.46], [.08, 1.46], [.14, 1.58], [.14, 2.56], [.04, 2.68], [-.46, 2.68], [-.56, 2.56], [-.56, 1.58]], .1, {bevel: .02}));
      kit.on({tone: .4}, () => kit.cut([[-.21, 2.28], [-.06, 2.2], [-.12, 1.96], [-.21, 1.86], [-.3, 1.96], [-.36, 2.2]], .13, {bevel: .01}));
    });
    // Panels, louvres and stripes along the hold.
    kit.on({m: M.chain(M.move(.985, 0, 0), ALONG), tone: .5}, () => { kit.cut([[-.95, 2.7], [-.95, 2.0], [-1.6, 2.0], [-2.0, 2.56]], .05, {bevel: .015}); kit.cut([[-1.2, 1.84], [-.95, 1.4], [-2.2, 1.4], [-2.3, 1.84]], .05, {bevel: .015}); });
    kit.on({m: M.chain(M.move(1.0, 0, 0), ALONG), tone: .9}, () => { for (let i = 0; i < 5; i++) kit.on({m: M.move(-2.42 - i * .15, 1.86 - i * .02, 0)}, () => kit.box(.1, .46, .12, {bevel: .02})); });
    for (let i = 0; i < 5; i++) kit.line([[1.02, 2.62 - i * .02, -1.02 - i * .16], [1.02, 2.08, -1.3 - i * .16]], .5);
    // Lamps over the door and on the roof, and the headlamps.
    kit.on({m: M.chain(M.move(1.06, 2.98, -.2), M.ry(Math.PI / 2))}, () => { for (const x of [-.3, .3]) kit.on({m: M.move(x, 0, .04)}, () => { kit.on({tone: .5}, () => kit.box(.34, .2, .16)); kit.on({m: M.move(0, 0, .085), kind: 'lit'}, () => kit.box(.26, .13, .02)); }); });
    kit.on({m: M.move(.52, 3.12, 1.72)}, () => { kit.on({tone: .5}, () => kit.box(.46, .2, .2)); kit.on({m: M.move(0, 0, .105), kind: 'lit'}, () => kit.box(.38, .13, .02)); });
    kit.on({m: M.move(.62, 1.4, 3.4)}, () => { kit.on({tone: .5}, () => kit.box(.42, .24, .12)); kit.on({m: M.move(0, 0, .065), kind: 'lit'}, () => kit.box(.32, .15, .02)); });
    // The cage: over the roof, down the nose, and a rail along each flank.
    const cage = [[3.62, 1.36], [3.74, 1.86], [3.5, 2.12], [1.94, 3.2], [.4, 3.34], [-.78, 3.32], [-2.2, 2.98], [-3.46, 2.42], [-3.74, 1.72]].map(([z, y]) => [1.04, y, z]);
    kit.on({tone: 1}, () => {
      kit.tube(cage, .042); kit.tube([[1.0, 1.2, 3.3], [1.24, 1.28, 2.7], [1.24, 1.28, -3.0], [1.04, 1.5, -3.7]], .05);
      for (const [z, top, low] of [[1.3, 3.22, 1.28], [.36, 3.3, 1.28], [-.8, 3.28, 1.28], [-1.9, 3.02, 1.28]]) kit.tube([[1.04, top, z], [1.17, 2.2, z - .02], [1.24, low, z - .06]], .04);
      kit.tube([[1.24, 1.28, 2.7], [1.1, 2.0, 3.1], [1.04, 2.28, 3.26]], .04);
      kit.tube([[1.17, 2.2, -.82], [1.2, 1.9, -1.9], [1.24, 1.28, -2.7]], .036);
    });
    // Wheels on their arms. Each turns on its own bone.
    AXLES.forEach((z, i) => {
      kit.on({tone: .45}, () => { kit.on({m: M.chain(M.move(1.0, .96, z), M.rz(-.16))}, () => kit.box(.62, .2, .42, {bevel: .04})); kit.tube([[.84, 1.3, z - .16], [1.22, .98, z - .06]], .06); });
      kit.on({m: M.chain(M.move(1.12, 1.28, z + 1.02), ACROSS), tone: .5}, () => i < 2 && (kit.round(.2, .24), kit.on({m: M.move(0, 0, .11), tone: .25}, () => kit.round(.13, .04))));
    });
  });
  for (const sign of [1, -1]) AXLES.forEach((z, i) => kit.on({bone: 1 + i, keep: true, m: M.move(sign * WHEEL.x, WHEEL.y, z)}, () => {
    kit.on({m: ACROSS, tone: .3}, () => kit.round(WHEEL.r, .72, {sides: 40, bevel: .16, ink: .5}));
    for (let k = 0; k < 22; k++) { const a = k / 22 * TAU, b = a + .11, at = (angle, x, r) => [x, Math.cos(angle) * r, Math.sin(angle) * r]; kit.line([at(b, -.36, .75), at(b, -.28, .846), at(a, 0, .846), at(b, .28, .846), at(b, .36, .75)], .55); }
    for (const face of [1, -1]) kit.on({m: M.chain(M.move(face * .355, 0, 0), face > 0 ? ACROSS : M.ry(-Math.PI / 2))}, () => {
      kit.on({kind: 'lit'}, () => kit.round(.54, .03, {sides: 32})); kit.on({m: M.move(0, 0, .012), tone: .3}, () => kit.round(.5, .034, {sides: 32}));
      for (let k = 0; k < 4; k++) kit.on({m: M.chain(M.rz(k * Math.PI / 2 + .4), M.move(0, .28, .045)), tone: .85}, () => kit.box(.15, .34, .05, {bevel: .015}));
      kit.on({m: M.move(0, 0, .06), tone: 1}, () => kit.round(.17, .08, {sides: 6}));
    });
  }));
  // The tail: a hatch, its louvres and two lamps.
  kit.on({m: M.chain(M.move(0, 1.98, -3.43), M.rx(.42), M.ry(Math.PI))}, () => { kit.on({tone: .5}, () => kit.box(1.3, .56, .08, {bevel: .02})); for (let i = 0; i < 4; i++) kit.on({m: M.move(0, .18 - i * .12, .05), tone: .85}, () => kit.box(1.1, .06, .05, {bevel: .01})); });
  kit.both(() => kit.on({m: M.chain(M.move(.78, 1.62, -3.52), M.ry(Math.PI))}, () => { kit.on({tone: .5}, () => kit.box(.24, .2, .1)); kit.on({m: M.move(0, 0, .055), kind: 'lit'}, () => kit.box(.16, .12, .02)); }));
  // Across: cage hoops, the bull bar, the dish behind and the little turret.
  kit.on({tone: 1}, () => {
    for (const [z, y] of [[1.94, 3.2], [.4, 3.34], [-.78, 3.32], [-2.2, 2.98], [-3.46, 2.42], [3.74, 1.86]]) kit.tube([[-1.04, y, z], [1.04, y, z]], .046);
    for (const y of [.98, 1.22]) kit.tube([[-1.02, y + .06, 3.3], [-.78, y, 3.68], [.78, y, 3.68], [1.02, y + .06, 3.3]], .06);
    for (const x of [-.5, 0, .5]) kit.tube([[x, .98, 3.68], [x, 1.22, 3.68], [x, 1.72, 3.6]], .04);
  });
  kit.on({m: M.chain(M.move(0, 3.3, -2.5), M.rx(-Math.PI / 2 + .16)), tone: .8}, () => kit.cut(Array.from({length: 22}, (_, i) => [Math.cos(i / 22 * TAU) * .92, Math.sin(i / 22 * TAU) * 1.12]), .07, {bevel: .03}));
  kit.on({m: M.move(0, 3.1, -2.4), tone: .4}, () => kit.box(.2, .34, .3));
  kit.on({m: M.move(0, 3.3, .86), tone: .6}, () => { kit.on({m: M.rx(Math.PI / 2)}, () => kit.round(.2, .2)); kit.on({m: M.move(0, .16, .1)}, () => kit.box(.24, .18, .4)); for (const x of [-.06, .06]) kit.tube([[x, .17, .3], [x, .17, .82]], .022); });
}
const rhinoPose = (time, still) => { const roll = still ? 0 : time * 1.1, b = [M.id()]; AXLES.forEach((z, i) => { b[1 + i] = M.chain(M.move(0, WHEEL.y, z), M.rx(roll), M.move(0, -WHEEL.y, -z)); }); return b; };

// ---- The asteroid ---------------------------------------------------------------------------------------------
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const noise = (p) => {
  const i = p.map(Math.floor), f = p.map((v, k) => { const t = v - i[k]; return t * t * (3 - 2 * t); }); let out = 0;
  for (let c = 0; c < 8; c++) { const o = [c & 1, c >> 1 & 1, c >> 2 & 1]; out += hash(i[0] + o[0], i[1] + o[1], i[2] + o[2]) * o.reduce((w, bit, k) => w * (bit ? f[k] : 1 - f[k]), 1); }
  return out;
};
// `rich` (0 to 1): how much of the surface shows the vein of what you're after.
function rock(kit, seed, rich) {
  const t = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(V.norm);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let pass = 0; pass < 5; pass++) { const seen = new Map(), half = (a, b) => { const key = a < b ? a * 1e5 + b : b * 1e5 + a; if (!seen.has(key)) { seen.set(key, v.length); v.push(V.norm(V.add(v[a], v[b]))); } return seen.get(key); }; f = f.flatMap(([a, b, c]) => { const x = half(a, b), y = half(b, c), z = half(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); }
  const craters = Array.from({length: 9}, (_, i) => ({at: V.norm([hash(i, seed, 1) - .5, hash(i, seed, 2) - .5, hash(i, seed, 3) - .5]), r: .16 + hash(i, seed, 4) * .3}));
  const shaped = v.map((n) => {
    let r = 1 + (noise(n.map((x) => x * 1.4 + seed)) - .5) * .85 + (noise(n.map((x) => x * 3.4 + seed * 2)) - .5) * .34 + (noise(n.map((x) => x * 8.5 + seed)) - .5) * .11 + (noise(n.map((x) => x * 21 + seed)) - .5) * .035;
    for (const c of craters) { const d = Math.acos(Math.min(1, V.dot(n, c.at))) / c.r; if (d < 1.3) r -= d < 1 ? .1 * (1 - d * d) * c.r * 3 : -.05 * (1 - Math.abs(d - 1.12) / .18) * c.r; }
    return [n[0] * r * 1.22, n[1] * r * .86, n[2] * r];
  });
  const normals = shaped.map(() => [0, 0, 0]);
  for (const [a, b, c] of f) { const n = V.cross(V.sub(shaped[b], shaped[a]), V.sub(shaped[c], shaped[a])); for (const i of [a, b, c]) normals[i] = V.add(normals[i], n); }
  const vein = (n) => { const a = noise(n.map((x) => x * 2.6 + seed * 3)), b = noise(n.map((x) => x * 7 + seed * 5)); return Math.abs(a - .5) * 5 + (b - .5) * 1.1; };
  const seam = v.map((n) => vein(n) - rich * 1.5);
  for (const [a, b, c] of f) {
    const flat = V.norm(V.add(V.add(V.norm(normals[a]), V.norm(normals[b])), V.norm(normals[c])));
    // The stone's facets stay flat; how far each corner is from the vein goes along, so its edge is drawn smooth.
    kit.on({kind: 'ore'}, () => { const n = (i) => V.mix(V.norm(normals[i]), flat, .9); kit.triangle(shaped[a], shaped[b], shaped[c], n(a), n(b), n(c), [seam[a], seam[b], seam[c]]); });
  }
  // The prospector limpet, dug in on the near side, with its ring of light.
  const spot = V.norm([.32, .34, .88]); let best = 0; v.forEach((n, i) => { if (V.dot(n, spot) > V.dot(v[best], spot)) best = i; });
  const up = V.norm(V.add(V.norm(normals[best]), spot)), side = V.norm(V.cross([0, 1, 0], up)), over = V.cross(up, side), p = shaped[best];
  const place = [...side, 0, ...over, 0, ...up, 0, ...V.add(p, V.mul(up, .1)), 1];
  kit.on({m: M.mul(place, M.size(.62)), tone: 1}, () => {
    kit.round(.13, .12, {sides: 6}); kit.on({m: M.move(0, 0, .09), tone: .5}, () => kit.round(.08, .08, {sides: 6})); kit.on({m: M.move(0, 0, .14), kind: 'lit'}, () => kit.round(.045, .03, {sides: 12}));
    for (let i = 0; i < 3; i++) kit.on({m: M.rz(i / 3 * TAU + .3)}, () => kit.tube([[.1, 0, .02], [.24, 0, .06], [.3, 0, -.17]], .018));
  });
  const circle = (r, h) => Array.from({length: 48}, (_, i) => { const a = i / 48 * TAU; return V.add(V.add(p, V.mul(up, h)), V.add(V.mul(side, Math.cos(a) * r), V.mul(over, Math.sin(a) * r))); });
  kit.line(circle(.34, .07), .95, true); kit.line(circle(.42, .09), .4, true);
  // Chunks adrift round it.
  for (let i = 0; i < 16; i++) {
    const a = hash(i, 5, seed) * TAU, r = 1.6 + hash(i, 6, seed) * .7, s = .025 + hash(i, 7, seed) ** 2 * .085, c = [Math.cos(a) * r, (hash(i, 8, seed) - .5) * 1.5, Math.sin(a) * r * .8];
    kit.on({bone: 1, m: M.chain(M.move(...c), M.rx(i), M.rz(i * 2), M.size(s)), tone: .7}, () => { for (const [x, y, z] of [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]) { const q = [x, y, z].map((k) => V.mul(v[k], .7 + hash(k, i, 3) * .6)), n = V.cross(V.sub(q[1], q[0]), V.sub(q[2], q[0])); kit.triangle(q[0], q[1], q[2], V.dot(n, q[0]) < 0 ? V.mul(n, -1) : n); } });
  }
}
const rockPose = (time, still) => { const t = still ? 0 : time; return [M.chain(M.ry(Math.sin(t * .16) * .5), M.rz(Math.sin(t * .11) * .1)), M.ry(t * .05)]; };

// The plate a hologram stands on: rings and ticks.
function pad(kit) {
  const ring = (r, ink, from = 0, to = 96) => kit.line(Array.from({length: to - from + 1}, (_, i) => { const a = (from + i) / 96 * TAU; return [Math.cos(a) * r, 0, Math.sin(a) * r]; }), ink);
  ring(1, .9); ring(1.12, .35);
  for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, long = i % 6 ? .03 : .07; kit.line([[Math.cos(a) * 1.0, 0, Math.sin(a) * 1.0], [Math.cos(a) * (1 - long), 0, Math.sin(a) * (1 - long)]], .5); }
  kit.on({bone: 1}, () => { for (const start of [0, 32, 64]) ring(1.24, 1, start, start + 14); });
}
export const MiningModels = {rhino, rhinoPose, rock, rockPose, pad};
