// The life you can sample, a model for each species (5.9.2): our own, shaped by eye after the Codex's pictures, in the same
// hologram as the ships. Each stands on y = 0, at most 1.7 high and 1 out from the middle, and comes out the same every
// time. `warm` is for what's another colour than the rest of it: flowers, fruit, what glows inside.
import {M, V, TAU} from './holo.js';

const hash = (n, k = 0) => { const s = Math.sin(n * 127.1 + k * 311.7 + 74.7) * 43758.5453; return s - Math.floor(s); };
const lerp = (a, b, t) => a + (b - a) * t, held = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), range = (n, f) => Array.from({length: n}, (_, i) => f(i, n > 1 ? i / (n - 1) : 0));
const ease = (a, b, x) => { const t = held((x - a) / (b - a)); return t * t * (3 - 2 * t); }, hump = (t, k = 1) => Math.max(0, Math.sin(held(t) * Math.PI)) ** k;
// A smooth run through a few numbers or points, t from 0 to 1, and a path of n points along one.
const run = (list, t) => {
  if (!Array.isArray(list)) return typeof list === 'function' ? list(t) : list; if (list.length === 2) return Array.isArray(list[0]) ? V.mix(...list, held(t)) : lerp(...list, held(t));
  const n = list.length - 1, x = held(t) * n, i = Math.min(n - 1, Math.floor(x)), k = x - i, g = (j) => list[held(j, 0, n)], f = (a, b, c, d) => .5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k);
  const [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)]; return Array.isArray(b) ? b.map((_, q) => f(a[q], b[q], c[q], d[q])) : f(a, b, c, d);
};
const way = (points, n = 9) => range(n, (_, t) => run(points, t));
const at = (kit, place, build, {turn = 0, lean = 0, size = 1, ...more} = {}) => kit.on({m: M.chain(M.move(...place), M.ry(turn), M.rx(lean), M.size(...[size].flat())), ...more}, build);
// Set down at `place` with its own up along `up`.
const stand = (kit, place, up, build, {turn = 0, size = 1, ...more} = {}) => { const y = V.norm(up), x = V.norm(V.cross(Math.abs(y[1]) > .95 ? [0, 0, -1] : [0, 1, 0], y)), z = V.cross(x, y); return kit.on({m: M.chain([...x, 0, ...y, 0, ...z, 0, ...place, 1], M.ry(turn), M.size(...[size].flat())), ...more}, build); };
// Round the middle, `n` of them facing out, a little uneven.
const around = (kit, n, r, build, {seed = 1, loose = .25, size = 1, lean = 0, turn = 0, ...more} = {}) => { const [least, most = least] = [size].flat(); for (let i = 0; i < n; i++) { const a = turn + (i + (hash(i, seed) - .5) * loose) / n * TAU, k = r * (1 + (hash(i, seed + 1) - .5) * loose); at(kit, [Math.sin(a) * k, 0, Math.cos(a) * k], () => build(i, hash(i, seed + 2)), {turn: a, lean, size: lerp(least, most, hash(i, seed + 3)), ...more}); } };

// ---- Surfaces -------------------------------------------------------------------------------------------------------------
// A smooth surface over a grid of points, `round` when its last column is its first again. Gives the grid back, for inking.
function mesh(kit, P, {round = false} = {}) {
  const rows = P.length - 1, cols = P[0].length - 1, mid = V.mul(P.flat().reduce((a, p) => V.add(a, p)), 1 / (rows + 1) / (cols + 1));
  const N = P.map((row, i) => row.map((_, k) => V.cross(V.sub(P[Math.min(rows, i + 1)][k], P[Math.max(0, i - 1)][k]), round ? V.sub(row[(k + 1) % cols], row[(k + cols - 1) % cols]) : V.sub(row[Math.min(cols, k + 1)], row[Math.max(0, k - 1)]))));
  N.forEach((row, i) => { if (row.every((n) => V.dot(n, n) < 1e-18)) row.fill(N[i ? i - 1 : 1].reduce((a, n) => V.add(a, V.norm(n)), [0, 0, 0])); });
  let way = 0; P.forEach((row, i) => row.forEach((p, k) => { way += V.dot(V.norm(N[i][k]), V.sub(p, mid)); })); const turn = way < 0 ? -1 : 1, n = N.map((row) => row.map((v) => V.mul(v, turn)));
  for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) { kit.triangle(P[i][k], P[i][k + 1], P[i + 1][k + 1], n[i][k], n[i][k + 1], n[i + 1][k + 1]); kit.triangle(P[i][k], P[i + 1][k + 1], P[i + 1][k], n[i][k], n[i + 1][k + 1], n[i + 1][k]); }
  return P;
}
const skin = (kit, spot, rows, cols, options = {}) => mesh(kit, range(rows + 1, (i) => range(cols + 1, (k) => spot(i / rows, options.round && k === cols ? 0 : k / cols))), options);
const column = (P, v) => P.map((row) => row[Math.round(v * (row.length - 1))]), ring = (P, u) => P[Math.round(u * (P.length - 1))];
// Turned about y from a few [radius, height] points. `wave(a, t)` swells it round the middle; `rings` inks it across, `ribs` down.
function turned(kit, profile, {rows = 10, sides = 20, wave = null, rings = [], ribs = 0, rib = .45} = {}) {
  const P = skin(kit, (t, v) => { const a = v * TAU, [r, y] = run(profile, t), k = Math.max(0, r) * (wave ? wave(a, t) : 1); return [Math.sin(a) * k, y, Math.cos(a) * k]; }, rows, sides, {round: true});
  for (const [t, ink] of rings) kit.line(ring(P, t), ink); for (let k = 0; k < ribs; k++) kit.line(column(P, k / ribs), rib); return P;
}
const ridged = (n, by) => (a) => 1 + Math.cos(a * n) * by, lobed = (n, by) => (a) => 1 - by * (1 - Math.abs(Math.cos(a * n / 2)));
// A ball about `c`, `r` a number or one for each way; under 1, `square` fills its corners out.
function ball(kit, c, r, {sides = 10, rows = 6, ink = 0, ribs = 0, rib = .4, square = 1} = {}) {
  const q = [r].flat(), s = q.length > 1 ? q : [r, r, r], full = (v) => Math.sign(v) * Math.abs(v) ** square, n = (i, k) => { const b = Math.PI * i / rows, a = TAU * k / sides; return [Math.sin(b) * full(Math.sin(a)), Math.cos(b), Math.sin(b) * full(Math.cos(a))]; }, put = (v) => [c[0] + v[0] * s[0], c[1] + v[1] * s[1], c[2] + v[2] * s[2]], out = (v) => [v[0] / s[0], v[1] / s[1], v[2] / s[2]];
  for (let i = 0; i < rows; i++) for (let k = 0; k < sides; k++) { const [a, b, d, e] = [n(i, k), n(i, k + 1), n(i + 1, k + 1), n(i + 1, k)]; if (i) kit.triangle(put(a), put(b), put(d), out(a), out(b), out(d)); if (i < rows - 1) kit.triangle(put(a), put(d), put(e), out(a), out(d), out(e)); }
  if (ink) kit.line(range(sides, (k) => put(n(rows / 2, k))), ink, true); for (let k = 0; k < ribs; k++) kit.line(range(rows + 1, (i) => put(n(i, k / ribs * sides))), rib);
}
// Little balls packed over a bigger one: a berry, a seed head.
const berry = (kit, c, r, {n = 20, bead = .36, from = 1, to = -1, sides = 6, rows = 4} = {}) => { for (let i = 0; i < n; i++) { const y = lerp(from, to, (i + .5) / n), q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996; ball(kit, V.add(c, V.mul([Math.sin(a) * q, y, Math.cos(a) * q], r * (1 - bead * .4))), r * bead, {sides, rows}); } };
// A stalk along `path`, as thick as `r` says (a number, or a run of them). `flat` squashes it, `wave(a, t)` ridges it, and
// `floor` keeps its foot from going through the ground.
function stalk(kit, path, r, {sides = 8, flat = 1, wave = null, lines = 3, ink = .6, ribs = 0, rib = .35, floor = false} = {}) {
  const n = path.length; let x = null;
  const P = path.map((p, i) => {
    const t = V.norm(V.sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])); x = V.norm(x ? V.sub(x, V.mul(t, V.dot(x, t))) : Math.abs(t[0]) > .9 ? V.cross([0, 1, 0], t) : V.sub([1, 0, 0], V.mul(t, t[0]))); const y = V.cross(t, x), w = run(r, i / (n - 1));
    return range(sides + 1, (k) => { const a = k % sides / sides * TAU, q = w * (wave ? wave(a, i / (n - 1)) : 1); const at = V.add(p, V.add(V.mul(x, Math.cos(a) * q), V.mul(y, Math.sin(a) * q * flat))); return floor ? [at[0], Math.max(0, at[1]), at[2]] : at; });
  });
  mesh(kit, [...P, range(sides + 1, () => path[n - 1])], {round: true});
  if (ribs) for (let i = 1; i < n - 1; i += ribs) kit.line(P[i], rib); if (ink) for (let k = 0; k < lines; k++) kit.line(column(P, k / lines), ink);
  return P;
}
// A leaf along `path`, `wide` across (a run of widths), its edges raised by `cup` of its half width, or waved by `frill`.
function leaf(kit, path, wide, {cup = .25, crease = 1.3, cols = 4, ink = .9, vein = .45, veins = 0, slant = 1, side = [1, 0, 0], frill = 0, waves = 4} = {}) {
  const n = path.length - 1, P = path.map((p, i) => {
    const t = V.norm(V.sub(path[Math.min(n, i + 1)], path[Math.max(0, i - 1)])), x = V.norm(V.sub(side, V.mul(t, V.dot(side, t)))), up = V.cross(t, x), w = Math.max(0, run(wide, i / n)) / 2;
    return range(cols + 1, (_, v) => { const s = v * 2 - 1, h = Math.abs(s); return V.add(p, V.add(V.mul(x, s * w), V.mul(up, w * (cup * h ** crease + frill * h * Math.sin(i / n * waves * TAU + (s > 0 ? 1.3 : 0)))))); });
  });
  mesh(kit, P); if (ink) kit.line([...column(P, 0), ...column(P, 1).reverse()], ink); if (vein) kit.line(column(P, .5), vein);
  if (veins) for (let i = 1; i < n - slant; i += veins) for (const v of [0, 1]) kit.line(range(cols / 2 + 1, (j, t) => P[Math.round(i + t * slant)][v ? cols / 2 + j : cols / 2 - j]), vein * .8);
  return P;
}
// A petal wrapped round the middle: how far out, how high and how much of a turn it takes, each a run from foot to tip.
function petal(kit, far, high, turn, {rows = 9, cols = 6, curl = 0, ink = .95, vein = .45, frill = 0, waves = 3} = {}) {
  const P = skin(kit, (u, v) => { const s = v * 2 - 1, a = s * run(turn, u) / 2, r = run(far, u) - curl * s * s + frill * s * s * Math.sin(u * waves * TAU); return [Math.sin(a) * r, run(high, u), Math.cos(a) * r]; }, rows, cols);
  if (ink) kit.line([...column(P, 0), ...column(P, 1).reverse()], ink); if (vein) kit.line(column(P, .5), vein); return P;
}
// An arching path: out `far`, up `high`, its tip down by `drop`.
const arch = (far, high, drop = 0, n = 8, bow = .5) => range(n, (_, t) => [0, high * Math.sin(t * Math.PI * bow) - drop * t * t, far * t]);

// ---- What lies on the ground ----------------------------------------------------------------------------------------------
// The ground where inside(x, z) is over nothing (about how far in from the edge), raised as high(d, x, z) says, its edge inked.
function land(kit, inside, high, {wide = 1, deep = wide, step = .045, ink = .9} = {}) {
  const tall = (x, z) => { const d = inside(x, z); return d > 0 ? high(d, x, z) : 0; }, e = step * .5, nx = Math.ceil(wide * 2 / step), nz = Math.ceil(deep * 2 / step);
  const spot = (x, z) => ({x, z, d: inside(x, z)}), set = (s) => { if (!s.p) { s.p = [s.x, s.edge ? 0 : high(s.d, s.x, s.z), s.z]; s.n = V.norm([tall(s.x - e, s.z) - tall(s.x + e, s.z), 2 * e, tall(s.x, s.z - e) - tall(s.x, s.z + e)]); } return s; };
  const G = range(nx + 1, (i) => range(nz + 1, (k) => spot(-wide + i * step, -deep + k * step)));
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) for (const tri of [[G[i][k], G[i + 1][k], G[i + 1][k + 1]], [G[i][k], G[i + 1][k + 1], G[i][k + 1]]]) {
    if (tri.every((s) => s.d <= 0)) continue; const kept = [], cut = [];
    tri.forEach((s, j) => { const q = tri[(j + 1) % 3]; if (s.d > 0) kept.push(set(s)); if (s.d > 0 !== q.d > 0) { const t = s.d / (s.d - q.d), c = set({x: lerp(s.x, q.x, t), z: lerp(s.z, q.z, t), d: 0, edge: true}); kept.push(c); cut.push(c.p); } });
    for (let j = 1; j < kept.length - 1; j++) kit.triangle(kept[0].p, kept[j].p, kept[j + 1].p, kept[0].n, kept[j].n, kept[j + 1].n); if (ink && cut.length === 2) kit.line(cut.map((p) => V.add(p, [0, .004, 0])), ink);
  }
  return tall;
}
// Lines drawn where field(x, z) passes each of `levels`, laid on ground that's tall(x, z), wherever keep(x, z) says.
function etched(kit, field, levels, tall, {keep = () => true, wide = 1, deep = wide, step = .04, ink = .6, lift = .006} = {}) {
  const nx = Math.ceil(wide * 2 / step), nz = Math.ceil(deep * 2 / step), G = range(nx + 1, (i) => range(nz + 1, (k) => { const x = -wide + i * step, z = -deep + k * step; return {x, z, f: field(x, z)}; }));
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) for (const tri of [[G[i][k], G[i + 1][k], G[i + 1][k + 1]], [G[i][k], G[i + 1][k + 1], G[i][k + 1]]]) for (const level of levels) {
    const cut = []; tri.forEach((s, j) => { const q = tri[(j + 1) % 3]; if (s.f > level !== q.f > level) { const t = (level - s.f) / (q.f - s.f); cut.push([lerp(s.x, q.x, t), lerp(s.z, q.z, t)]); } });
    if (cut.length === 2 && cut.every((p) => keep(...p))) kit.line(cut.map(([x, z]) => [x, tall(x, z) + lift, z]), ink);
  }
}
// Spots over the ground `step` apart, shaken a little, where keep(x, z) says; and the ground split into what's nearest to each.
const scatter = (step, keep, {seed = 1, loose = .7, reach = 1} = {}) => { const out = [], n = Math.ceil(reach / step) + 1; for (let k = -n; k <= n; k++) for (let i = -n; i <= n; i++) { const j = (i + 60) * 131 + k + 60, x = (i + (k & 1) / 2 + (hash(j, seed) - .5) * loose) * step, z = (k * .87 + (hash(j, seed + 1) - .5) * loose) * step; if (keep(x, z)) out.push([x, z]); } return out; };
const cells = (spots, reach) => spots.map((s, i) => {
  let edge = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [s[0] + x * reach, s[1] + z * reach]);
  spots.forEach((q, j) => { const dx = q[0] - s[0], dz = q[1] - s[1]; if (j === i || Math.hypot(dx, dz) > reach * 2.9 || !edge.length) return; const mx = (q[0] + s[0]) / 2, mz = (q[1] + s[1]) / 2, off = (p) => (p[0] - mx) * dx + (p[1] - mz) * dz, out = []; edge.forEach((p, k) => { const r = edge[(k + 1) % edge.length], a = off(p), b = off(r); if (a <= 0) out.push(p); if (a <= 0 !== b <= 0) { const t = a / (a - b); out.push([lerp(p[0], r[0], t), lerp(p[1], r[1], t)]); } }); edge = out; });
  return edge;
});
// A cobble with the outline `edge`, drawn in by `gap`, its corners rounded, swelling to `high` over ground that's tall(x, z).
function cobble(kit, edge, high, tall, {gap = .1, ink = .55, flat = .62} = {}) {
  const n = edge.length; if (n < 3) return; const c = [edge.reduce((a, p) => a + p[0], 0) / n, edge.reduce((a, p) => a + p[1], 0) / n], soft = edge.flatMap((p, i) => { const q = edge[(i + 1) % n]; return [[lerp(p[0], q[0], .22), lerp(p[1], q[1], .22)], [lerp(p[0], q[0], .78), lerp(p[1], q[1], .78)]]; });
  const put = (p, k, h) => { const x = lerp(c[0], p[0], k), z = lerp(c[1], p[1], k); return [x, tall(x, z) + h, z]; }, low = soft.map((p) => put(p, 1 - gap, 0)), top = soft.map((p) => put(p, (1 - gap) * flat, high * .86)), mid = put(c, 0, high), out = (p, k) => [(p[0] - c[0]) * k, 1, (p[2] - c[1]) * k], wide = Math.hypot(low[0][0] - c[0], low[0][2] - c[1]) || 1;
  low.forEach((p, i) => { const j = (i + 1) % low.length; kit.triangle(p, low[j], top[j], out(p, 2.4 / wide), out(low[j], 2.4 / wide), out(top[j], .9 / wide)); kit.triangle(p, top[j], top[i], out(p, 2.4 / wide), out(top[j], .9 / wide), out(top[i], .9 / wide)); kit.triangle(top[i], top[j], mid, out(top[i], .9 / wide), out(top[j], .9 / wide), [0, 1, 0]); });
  if (ink) kit.line(low.map((p) => V.add(p, [0, .004, 0])), ink, true);
}
// How far inside a round spot, and several of them run together.
const disc = (x, z, cx, cz, r, squash = 1) => r - Math.hypot(x - cx, (z - cz) / squash), joined = (list, soft = .12) => list.reduce((a, b) => { const h = held(.5 + (a - b) / soft / 2); return lerp(b, a, h) + soft * h * (1 - h); });
// How near a point is to a line from a to b.
const near = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = held(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
// A slow wandering height over the ground, about -1 to 1, `size` across from hill to hill; and one that folds into a maze.
const noise = (seed, size = 1, waves = 7) => { const w = range(waves, (i) => { const a = hash(i, seed) * TAU, k = TAU / size * lerp(.6, 1.35, hash(i, seed + 1)); return [Math.cos(a) * k, Math.sin(a) * k, hash(i, seed + 2) * TAU]; }); return (x, z) => w.reduce((sum, [a, b, c]) => sum + Math.sin(a * x + b * z + c), 0) / Math.sqrt(waves * .9); };
const maze = (seed, size, waves = 14) => { const w = range(waves, (i) => { const a = (i + hash(i, seed) * .8) / waves * Math.PI, k = TAU / size; return [Math.cos(a) * k, Math.sin(a) * k, hash(i, seed + 2) * TAU]; }); return (x, z) => w.reduce((sum, [a, b, c]) => sum + Math.sin(a * x + b * z + c), 0) / Math.sqrt(waves); };
// A point on a grid of points, between its rows and columns.
const on = (P, u, v) => { const y = held(u) * (P.length - 1), x = held(v) * (P[0].length - 1), i = Math.min(P.length - 2, Math.floor(y)), k = Math.min(P[0].length - 2, Math.floor(x)); return V.mix(V.mix(P[i][k], P[i][k + 1], x - k), V.mix(P[i + 1][k], P[i + 1][k + 1], x - k), y - i); };
// A line across such a grid, through run(u) and run(v).
const trace = (kit, P, u, v, ink, n = 12) => kit.line(range(n, (_, t) => on(P, typeof u === 'function' ? u(t) : u, typeof v === 'function' ? v(t) : v)), ink);
// A small open flower, `r` across its petals.
const bloom = (kit, r, {n = 7, open = .5, seed = 1, rows = 3} = {}) => around(kit, n, r * .18, () => leaf(kit, way([[0, 0, 0], [0, r * .7, r * open * .5], [0, r * 1.15, r * open * 1.4]], rows + 1), [r * .3, r * .6, r * .5, 0], {ink: .5, vein: 0, cols: 2}), {seed, loose: .2});
// A lump of rock about the origin.
const lump = (kit, r, {seed = 1, rows = 7, sides = 11, squash = .75, rough = .13, ink = .35} = {}) => { const n = noise(seed, 2.4, 5), P = skin(kit, (u, v) => { const b = u * Math.PI, a = v * TAU, d = [Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)], k = r * (1 + rough * n(d[0] * 1.3 + d[1], d[2] * 1.3 - d[1])); return [d[0] * k, d[1] * k * squash, d[2] * k]; }, rows, sides, {round: true}); if (ink) for (const [u, v] of [[.35, .1], [.5, .55]]) trace(kit, P, (t) => u + .08 * Math.sin(t * 6 + seed), (t) => v + t * .4, ink, 8); return P; };
// A low heap on the ground.
const mound = (kit, r, high, {seed = 1, rough = .1, sides = 24, rows = 6, ink = .7, cracks = 3} = {}) => { const n = noise(seed, 1.1, 5), P = turned(kit, [[r, 0], [r * .93, high * .38], [r * .66, high * .82], [r * .3, high * .98], [0, high]], {rows, sides, wave: (a, t) => 1 + rough * n(Math.sin(a), Math.cos(a) + t)}); if (ink) kit.line(ring(P, 0), ink); for (let k = 0; k < cracks; k++) trace(kit, P, (t) => .05 + t * .7, (t) => ((hash(k, seed) + .1 * Math.sin(t * 5 + k)) % 1 + 1) % 1, .35, 7); return P; };
// A stem with a round end.
const finger = (kit, path, r, options = {}) => { const n = path.length, t = V.norm(V.sub(path[n - 1], path[n - 2])), w = run(r, 1), p = V.sub(path[n - 1], V.mul(t, w)); return stalk(kit, [...path.slice(0, -1), p, V.add(p, V.mul(t, w * .62)), V.add(p, V.mul(t, w * .93))], (q) => { const i = q * (n + 1); return i <= n - 1 ? run(r, i / (n - 1)) : w * (i < n + .5 ? .78 : .36); }, options); };
// Something too thin to be a tube: two ribbons crossed, and a line down it.
const wire = (kit, path, wide = .012, ink = .8) => { const w = (t) => run(wide, t) / 2, n = path.length; for (const d of [[1, 0, 0], [0, 0, 1]]) for (let i = 0; i < n - 1; i++) { const a = V.mul(d, w(i / (n - 1))), b = V.mul(d, w((i + 1) / (n - 1))); kit.quad(V.sub(path[i], a), V.add(path[i], a), V.add(path[i + 1], b), V.sub(path[i + 1], b), [d[2], 0, d[0]]); } if (ink) kit.line(path, ink); return path; };
// A sprig: a stem along `path` with `n` leaves up it, `long` and `wide`, leaning forward by `rise`, turning `spin` from each to the next.
const sprig = (kit, path, n, long, {wide = .02, stem = .02, from = .12, spin = 2.39996, rise = .8, taper = .4, ink = .7, curl = 0, seed = 1, full = false} = {}) => {
  wire(kit, path, [stem, stem * .4], .9);
  for (let i = 0; i < n; i++) {
    const t = from + (1 - from) * (i + .5) / n, c = run(path, t), fwd = V.norm(V.sub(run(path, Math.min(1, t + .04)), run(path, t - .04))), x = V.norm(V.sub([1, 0, 0], V.mul(fwd, fwd[0]))), y = V.cross(fwd, x), a = i * spin + seed, out = V.add(V.mul(x, Math.cos(a)), V.mul(y, Math.sin(a))), d = V.norm(V.add(out, V.mul(fwd, rise))), s = long * (1 - taper * t) * (.85 + hash(i, seed) * .3), w = V.mul(V.norm(V.cross(d, fwd)), wide / 2);
    const mid = V.add(c, V.mul(d, s * .46)), tip = V.add(V.add(c, V.mul(d, s)), V.mul(fwd, curl * s)), n1 = V.cross(w, d);
    if (full) { kit.triangle(c, V.add(mid, w), tip, n1); kit.triangle(c, tip, V.sub(mid, w), n1); kit.line([c, V.add(mid, w), tip, V.sub(mid, w)], ink, true); } else { kit.triangle(V.sub(c, w), V.add(c, w), tip, n1); kit.line([c, tip], ink); }
  }
};
// How far round `up` to turn so that a thing's length lies `along` a direction.
const lying = (up, along) => { const y = V.norm(up), x = V.norm(V.cross(Math.abs(y[1]) > .95 ? [0, 0, -1] : [0, 1, 0], y)), z = V.cross(x, y); return Math.atan2(V.dot(along, x), V.dot(along, z)); };
// A dark hole drawn on a surface: where, which way it faces, how wide and long.
const hole = (kit, p, up, w, h = w, {turn = 0, along = null, ink = .7, sides = 8, tone = .1} = {}) => stand(kit, p, up, () => { const edge = range(sides, (k) => [Math.sin(k / sides * TAU) * w, .004, Math.cos(k / sides * TAU) * h]); kit.on({tone, kind: 'solid'}, () => { for (let k = 1; k < sides - 1; k++) kit.triangle(edge[0], edge[k], edge[k + 1], [0, 1, 0]); }); if (ink) kit.line(edge, ink, true); }, {turn: along ? lying(up, along) : turn});
// A saucer opening upward, `r` at its rim, its underside gilled.
const saucer = (kit, r, high, {seed = 1, sides = 28, gills = 14, foot = .3, rim = .95, ruffle = .05} = {}) => { const n = noise(seed, 1.5, 4), P = skin(kit, (u, v) => { const a = v * TAU, [q, y] = run([[foot, 0], [foot + .34, .3], [.96, .86], [1, 1], [.84, .98], [.4, .78], [0, .7]], u), w = 1 + ruffle * (n(Math.sin(a), Math.cos(a)) * 1.4 + .4 * Math.cos(a * 9 + seed)) * Math.min(1, q * 1.4); return [Math.sin(a) * q * r * w, high * (y + ruffle * 1.6 * q * Math.sin(a * 2 + seed)), Math.cos(a) * q * r * w]; }, 12, sides, {round: true}); kit.line(ring(P, .5), rim); for (let k = 0; k < gills; k++) kit.line(column(P, k / gills).slice(1, 6), .35); return P; };
// A jointed pipe along `path`: `joints` knuckles up it, each inked, and an open end unless it's shut.
const pipe = (kit, path, r, joints, {sides = 9, bump = .16, narrow = 0, open = true, ink = .7, lines = 1, grain = 0} = {}) => {
  const step = 4, n = joints * step, spine = range(n + 1, (_, t) => run(path, t)), P = stalk(kit, spine, (t) => { const i = Math.round(t * n), w = run(r, t) * (1 - narrow * (Math.floor(i / step) % joints) / joints); return i % step === 0 && i < n ? w * (1 + bump) : w; }, {sides, ink: .4, lines});
  for (let i = step; i <= n; i += step) kit.line(P[i], ink); if (grain) for (let k = 0; k < grain; k++) for (let i = 0; i < joints; i++) trace(kit, P, (t) => (i + .2 + t * .6) / joints, (k + hash(i, k) * .4) / grain, .35, 4);
  if (open) { const a = spine[n], b = spine[n - 1]; hole(kit, V.add(a, V.mul(V.norm(V.sub(a, b)), .003)), V.sub(a, b), run(r, 1) * .78, run(r, 1) * .78, {sides: 9, ink: .9}); } return P;
};
// Spots thrown down no nearer to each other than apart(x, z); spots mirrored past the edge, so cells end at it; and the
// borders between cells, each once.
const darts = (apart, keep, {seed = 1, tries = 3500, reach = 1} = {}) => { const out = []; for (let i = 0; i < tries; i++) { const x = (hash(i, seed) * 2 - 1) * reach, z = (hash(i, seed + 1) * 2 - 1) * reach; if (!keep(x, z)) continue; const d = apart(x, z); if (out.every((q) => Math.hypot(q[0] - x, q[1] - z) > (d + q[2]) / 2)) out.push([x, z, d]); } return out; };
const mirrored = (spots, inside, wide) => spots.flatMap(([x, z]) => { const d = inside(x, z), e = .01, g = [inside(x + e, z) - inside(x - e, z), inside(x, z + e) - inside(x, z - e)], n = Math.hypot(...g) || 1; return d < wide ? [[x - g[0] / n * d * 2, z - g[1] / n * d * 2]] : []; });
const borders = (shapes) => { const seen = new Set(), out = []; for (const edge of shapes) edge.forEach((p, i) => { const q = edge[(i + 1) % edge.length], key = `${Math.round((p[0] + q[0]) * 400)} ${Math.round((p[1] + q[1]) * 400)}`; if (!seen.has(key) && Math.hypot(p[0] - q[0], p[1] - q[1]) > .008) { seen.add(key); out.push([p, q]); } }); return out; };
// A cell's corners brought in to where inside(x, z) is over `off`.
const fitted = (edge, c, inside, off = .02) => edge.map((p) => { if (inside(...p) > off) return p; let near = 0, far = 1; for (let j = 0; j < 9; j++) { const m = (near + far) / 2; if (inside(lerp(c[0], p[0], m), lerp(c[1], p[1], m)) > off) near = m; else far = m; } return [lerp(c[0], p[0], near), lerp(c[1], p[1], near)]; });
// A true maze: noise, drawn out and sharpened until it settles into corridors `wide` across. About -1 to 1.
const labyrinth = (seed, wide, {reach = 1.1, rounds = 16} = {}) => {
  const n = 72, cell = reach * 2 / n, blur = (f, s) => { const k = Math.ceil(s * 2.4), w = range(k * 2 + 1, (i) => Math.exp(-((i - k) ** 2) / 2 / s / s)), sum = w.reduce((a, b) => a + b), pass = (src, dx, dz) => { const out = new Float64Array(n * n); for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { let t = 0; for (let i = -k; i <= k; i++) t += w[i + k] * src[(z + i * dz + n * 4) % n * n + (x + i * dx + n * 4) % n]; out[z * n + x] = t / sum; } return out; }; return pass(pass(f, 1, 0), 0, 1); };
  let f = Float64Array.from({length: n * n}, (_, i) => hash(i, seed) - .5); const s = wide / cell / 4.6; for (let r = 0; r < rounds; r++) { const a = blur(f, s), b = blur(f, s * 1.9); f = a.map((v, i) => Math.tanh((v - b[i]) * 7)); }
  return (x, z) => { const u = (x + reach) / cell - .5, v = (z + reach) / cell - .5, i = Math.floor(u), k = Math.floor(v), g = (a, b) => f[((b % n) + n) % n * n + ((a % n) + n) % n]; return lerp(lerp(g(i, k), g(i + 1, k), u - i), lerp(g(i, k + 1), g(i + 1, k + 1), u - i), v - k); };
};
// A low ridge along [x, z] points, `wide` across (a run of widths).
const vein = (kit, path, wide, {high = .55, ink = .8, tall = () => 0} = {}) => {
  const n = path.length - 1, at = path.map((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(n, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = run(wide, i / n) / 2, s = [(b[1] - a[1]) / l * w, -(b[0] - a[0]) / l * w], y = tall(...p); return [[p[0] + s[0], y, p[1] + s[1]], [p[0], y + w * 2 * high + .004, p[1]], [p[0] - s[0], y, p[1] - s[1]]]; });
  for (let i = 0; i < n; i++) { const [a, b, c] = at[i], [d, e, f] = at[i + 1], l = V.norm([a[0] - b[0], .5 * Math.hypot(a[0] - b[0], a[2] - b[2]), a[2] - b[2]]), r = [-l[0], l[1], -l[2]]; kit.quad(a, b, e, d, l); kit.quad(b, c, f, e, r); } if (ink) kit.line(at.map((row) => row[1]), ink);
};
// A film over the ground. Gives back how high it stands.
const film = (kit, inside, {high = .05, tone = .34, wide = 1.02, step = .07, ink = .85} = {}) => { const rise = (d) => high * (1 - Math.exp(-d * 11)) + .004; kit.on({tone}, () => land(kit, inside, rise, {wide, step, ink})); return (x, z) => { const d = inside(x, z); return d > 0 ? rise(d) : 0; }; };
// `n` blades of grass from one foot: upright in the middle, `lean` out at the rim, bending over by `bend` on the way up.
const grass = (kit, n, {high = [1, .7], lean = [.05, .6], bend = [.1, .6], wide = [.03, .045, .03, 0], r = .06, rows = 6, seed = 1, uneven = .25, sway = .2, ink = .75, vein = 0, cup = .35, tone = .7, shade = .16} = {}) => {
  for (let i = 0; i < n; i++) {
    const q = Math.sqrt((i + .5) / n), a = i * 2.39996 + hash(i, seed) * .5, h = lerp(high[0], high[1], q) * (1 + (hash(i, seed + 1) - .5) * 2 * uneven), from = lerp(lean[0], lean[1], q) * (.8 + hash(i, seed + 2) * .4), over = lerp(bend[0], bend[1], q) * (.7 + hash(i, seed + 3) * .6), side = (hash(i, seed + 4) - .5) * sway; let p = [0, 0, 0]; const path = [p];
    for (let j = 0; j < rows; j++) { const t = (j + .5) / rows, th = from + over * t * t * 1.5; p = V.add(p, [side * h / rows * t, Math.cos(th) * h / rows, Math.sin(th) * h / rows]); p = [p[0], Math.max(.012, p[1]), Math.min(.96, p[2])]; path.push(p); }
    at(kit, [Math.sin(a) * r * q, 0, Math.cos(a) * r * q], () => leaf(kit, path, wide, {cols: 2, cup, ink, vein}), {turn: a, tone: tone + (hash(i, seed + 5) - .5) * shade});
  }
};

// ---- Aleoida: rosettes ----------------------------------------------------------------------------------------------------
// Saw-edged blades in a V, and over them two thin stalks, each with a round head of pods.
function arcus(kit) {
  for (const [n, long, lean, seed] of [[6, 1.12, .13, 2], [8, .98, .4, 5], [6, .62, .78, 9]]) around(kit, n, .05, (i, k) => leaf(kit, way([[0, 0, 0], [0, long * .5, .02], [0, long * (.92 + k * .12), long * .16]], 7), [.05, .09, .07, .045, 0], {cup: .5, cols: 2, vein: .3, ink: .85}), {seed, loose: .6, lean, tone: .7 + seed * .015});
  for (const [x, y, z, r, b] of [[.07, 1.5, .02, .15, .02], [-.13, 1.14, .1, .13, .04]]) { wire(kit, way([[0, .02, 0], [x * .3, y * .5, z * .3 + b], [x, y, z]], 7), .03, .9); kit.on({kind: 'warm'}, () => { ball(kit, [x, y, z], r * .72, {sides: 8, rows: 5}); berry(kit, [x, y, z], r, {n: 24, bead: .3, sides: 5}); }); }
}
// Tall pointed petals, a maze drawn on them, shut round a few seed stalks; broad low leaves at their feet.
function coronamus(kit) {
  for (const [n, far, high, turn, seed, tone] of [[6, [.1, .46, .7, .84], [.02, .08, .2, .42], [.6, .86, .62, 0], 3, .58], [6, [.1, .44, .6, .68], [.04, .2, .44, .76], [.6, 1.08, .84, 0], 7, .66]]) around(kit, n, 0, () => petal(kit, far, high, turn, {cols: 4, rows: 7, curl: .05}), {seed, loose: .2, turn: seed * .13, size: [.92, 1.06], tone});
  for (const [n, size, seed, tone] of [[3, .84, 4, .6], [4, 1, 9, .78]]) around(kit, n, 0, (i, k) => {
    const P = petal(kit, [.08, .42, .54, .52, .5], [.05, .3, .66, .98 + k * .08, 1.24 + k * .14], [.6, 1.5, 1.5, .95, 0], {rows: 10, curl: .06, vein: 0});
    for (let j = 0; j < 8; j++) { const from = j % 2 ? .1 : .34; trace(kit, P, (t) => .15 + j * .094 + .032 * Math.sin(t * 12 + j * 2.3 + i * 1.7), (t) => from + t * .56, .72, 13); if (j < 7) trace(kit, P, (t) => .15 + j * .094 + .032 * Math.sin((j % 2 ? .12 : .9) * 12 + j * 2.3 + i * 1.7) + t * .075, (t) => from + (j % 2 ? .07 : .5) + .03 * Math.sin(t * 3), .72, 4); }
  }, {seed, loose: .14, turn: seed * .5, size, tone});
  for (const [a, h, r] of [[.4, 1.5, .07], [2.3, 1.34, .1], [4.4, 1.4, .06]]) { const p = [Math.sin(a) * r, h, Math.cos(a) * r]; wire(kit, way([[0, .3, 0], [p[0] * .5, h * .7, p[2] * .5], p], 6), .022, .9); ball(kit, V.add(p, [0, .05, 0]), [.034, .075, .034], {sides: 6, rows: 4, ink: .6}); }
}
// A great flat rose of broad leaves, a scaled ball in its heart.
function gravis(kit) {
  for (const [n, far, high, wide, seed] of [[6, 1, .34, .58, 1], [6, .84, .47, .54, 4], [5, .58, .54, .46, 8]]) around(kit, n, .05, () => leaf(kit, way([[0, .04, 0], [0, high * .34, far * .34], [0, high * .52, far * .7], [0, high, far * .96]], 8), [wide * .4, wide * .84, wide, wide * .7, 0], {cup: .34, crease: 1.1, veins: 0, vein: .6}), {seed, loose: .18, turn: seed * .13, size: [.9, 1.02], tone: .6 + seed * .025});
  kit.on({kind: 'warm'}, () => ball(kit, [0, .33, 0], [.19, .2, .19], {sides: 16, rows: 10})); for (const way of [1, -1]) for (let k = 0; k < 9; k++) kit.line(range(9, (_, t) => { const b = .25 + t * 1.7, a = k / 9 * TAU + way * b * .7; return [Math.sin(b) * Math.sin(a) * .193, .33 + Math.cos(b) * .203, Math.sin(b) * Math.cos(a) * .193]; }), .7);
}
// Thick blunt leaves, pale feathers marked inside them, round a great ribbed egg.
function laminiae(kit) {
  const fat = (path, wide) => { const p = way(path, 8); stalk(kit, p, wide, {sides: 8, flat: .3, ink: .9, lines: 2}); kit.on({kind: 'lit'}, () => { for (let i = 0; i < 5; i++) { const t = .22 + i * .135, c = run(path, t), f = V.norm(V.sub(run(path, t + .05), c)), up = V.cross(f, [1, 0, 0]), w = run(wide, t); for (const s of [1, -1]) { const put = (x, y) => V.add(c, V.add([s * w * x, 0, 0], V.add(V.mul(f, y), V.mul(up, w * .31 * Math.sqrt(1 - x * x) + .004)))), q = [put(.08, 0), put(.5, .03), put(.84, .115), put(.56, .125), put(.1, .08)]; for (let k = 1; k < 4; k++) kit.triangle(q[0], q[k], q[k + 1], up); } } }); };
  around(kit, 8, .06, () => fat([[0, .04, .05], [0, .12, .42], [0, .3, .72], [0, .56, .92]], [.12, .2, .22, .17, .03]), {seed: 2, loose: .2, size: [.9, 1.06], tone: .58});
  around(kit, 7, .05, () => fat([[0, .05, .05], [0, .24, .34], [0, .54, .48], [0, .88, .52]], [.12, .21, .22, .15, .02]), {seed: 5, loose: .2, turn: .4, size: [.92, 1.04], tone: .7});
  kit.on({kind: 'warm'}, () => turned(kit, [[.14, .08], [.26, .34], [.28, .66], [.22, .94], [.1, 1.1], [0, 1.13]], {rows: 14, sides: 40, wave: lobed(10, .16), ribs: 10, rib: .55}));
}
// A shut sheaf of tall spears with a cob standing in it.
function spica(kit) {
  for (const [n, r, high, seed, bow] of [[5, .12, 1.68, 3, .12], [7, .16, 1.44, 6, .16]]) around(kit, n, r, (i, k) => { const h = high * (.76 + k * .24); leaf(kit, way([[0, 0, 0], [0, h * .34, bow], [0, h * .72, bow * .9], [0, h, bow * .1]], 8), [.13, .2, .17, .1, 0], {cup: .45, vein: .4}); }, {seed, loose: .3, tone: .62 + seed * .02});
  around(kit, 9, .13, (i, k) => leaf(kit, way([[0, 0, 0], [0, .2, .12], [0, .34 + k * .12, .16 + k * .08]], 5), [.15, .17, .1, 0], {cup: .5, vein: 0}), {seed: 9, loose: .4, tone: .56});
  stalk(kit, [[0, 0, 0], [0, .5, 0], [0, .96, 0]], .04, {sides: 6, ink: .4}); kit.on({kind: 'warm'}, () => { turned(kit, [[.03, .84], [.1, .98], [.1, 1.16], [.055, 1.36], [0, 1.46]], {rows: 9, sides: 12}); for (let i = 0; i < 46; i++) { const t = (i + .5) / 46, a = i * 2.39996, r = run([.07, .105, .1, .06, .02], t); ball(kit, [Math.sin(a) * r, .88 + t * .54, Math.cos(a) * r], .022, {sides: 4, rows: 3}); } });
}

// ---- Cactoida: fat and jointed --------------------------------------------------------------------------------------------
// A prickly pear: jointed pods with pale veins, a red tuft on every tip.
function cortexum(kit) {
  const pod = (a, b, r, tone = .74) => { const h = Math.hypot(...V.sub(b, a)); stand(kit, a, V.sub(b, a), () => { const P = turned(kit, [[r * .42, 0], [r * .92, h * .22], [r, h * .56], [r * .72, h * .86], [r * .06, h * 1.02]], {rows: 9, sides: 14}); for (let k = 0; k < 5; k++) trace(kit, P, (t) => t, (t) => held(k / 5 + .06 * Math.sin(t * 11 + k * 2) + .05), .66, 10); for (const u of [.28, .52, .76]) trace(kit, P, (t) => u + .07 * Math.sin(t * 19 + u * 30), (t) => t, .66, 19); }, {tone}); };
  const tuft = (p, up, r) => stand(kit, p, up, () => { bloom(kit, r, {n: 8, open: .34}); ball(kit, [0, r * .12, 0], r * .26, {sides: 7, rows: 4}); }, {kind: 'warm'});
  pod([0, -.01, 0], [.07, .4, 0], .13, .48); pod([-.1, -.01, .05], [-.03, .2, .02], .08, .48); pod([.06, .31, 0], [-.04, .72, .02], .165); pod([.03, .5, .02], [.34, .7, .05], .12); pod([.31, .65, .05], [.56, .97, .06], .125);
  pod([-.06, .64, .02], [-.16, 1.08, 0], .155); pod([-.15, 1.0, 0], [-.04, 1.42, -.01], .11); pod([-.24, .92, .03], [-.36, 1.12, .06], .075);
  tuft([-.035, 1.4, -.01], [.2, 1, 0], .14); tuft([.56, .96, .06], [.5, 1, .05], .13); tuft([-.37, 1.11, .06], [-.6, 1, .1], .1); tuft([-.07, 1.12, .1], [.4, .8, .6], .08);
}
// A dome of big smooth cobbles set in pale stuff, small ones heaped on its head.
function lapis(kit) {
  const dome = [[.5, 0], [.76, .16], [.84, .42], [.7, .78], [.42, .99], [0, 1.06]], spot = (t, a) => { const [r, y] = run(dome, t); return [Math.sin(a) * r, y, Math.cos(a) * r]; };
  const set = (t, a, w, h, deep, tone) => { const p = spot(t, a), q = V.sub(spot(Math.min(1, t + .03), a), spot(t - .03, a)), out = V.norm(V.cross(q, [Math.cos(a), 0, -Math.sin(a)])); stand(kit, p, V.dot(out, [p[0], .3, p[2]]) < 0 ? V.mul(out, -1) : out, () => ball(kit, [0, 0, 0], [w, deep, h], {sides: 16, rows: 6, ink: .85, square: .72}), {tone}); };
  kit.on({kind: 'lit'}, () => turned(kit, dome, {rows: 12, sides: 26}));
  for (const [n, t, w, h, off, tone] of [[9, .12, .28, .15, 0, .5], [9, .35, .292, .195, .5, .7], [9, .55, .235, .15, .1, .76], [8, .71, .2, .13, .6, .8]]) for (let i = 0; i < n; i++) set(t + (hash(i, t * 9) - .5) * .05, (i + off + (hash(i, t * 50) - .5) * .24) / n * TAU, w * (.9 + hash(i, 4) * .16), h * (.88 + hash(i, 6) * .2), .1, tone);
  for (let i = 0; i < 34; i++) { const q = Math.sqrt((i + .4) / 34), a = i * 2.39996, r = .54 * q; ball(kit, [Math.sin(a) * r, 1.0 + (1 - q * q) * .2 - q * .03, Math.cos(a) * r], [.085, .075, .085].map((v) => v * (.8 + hash(i, 2) * .45)), {sides: 8, rows: 5, ink: .7}); }
}
// A frilled vase on a narrow foot, a pink dome shut in its mouth with knobs round it.
function peperatis(kit) {
  const body = (more) => {
    const shape = [[.16, 0], [.18, .18], [.32, .56], [.46, .98], [.5, 1.26], [.42, 1.38]], swell = (a, t) => 1 + Math.cos(a * 6) * .13 * ease(0, .5, t);
    turned(kit, shape, {rows: 12, sides: 36, wave: swell});
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, P = skin(kit, (t, v) => { const [r, y] = run(shape, t), q = r * swell(a, t) - .02 + v * .1 * ease(0, .25, t), b = a + Math.sin(t * 34 + k * 2) * v * .05 / Math.max(.3, q); return [Math.sin(b) * q, y + v * .02, Math.cos(b) * q]; }, 24, 1); kit.line(column(P, 1), .95); }
    kit.on({kind: 'warm'}, () => turned(kit, [[.43, 1.34], [.4, 1.46], [.24, 1.56], [0, 1.6]], {rows: 7, sides: 28, ribs: 7, rib: .9}));
    if (more) for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * TAU, p = [Math.sin(a) * .42, 1.43, Math.cos(a) * .42]; stalk(kit, [V.mul(p, .96), V.add(p, [Math.sin(a) * .04, .04, Math.cos(a) * .04])], .016, {sides: 5, ink: 0}); ball(kit, V.add(p, [Math.sin(a) * .05, .06, Math.cos(a) * .05]), .036, {sides: 7, rows: 5, ink: .4}); }
  };
  kit.on({tone: .7}, () => { at(kit, [-.12, 0, 0], () => body(true), {lean: .05}); at(kit, [.7, 0, .12], () => body(false), {size: .3, turn: 1, lean: .1}); at(kit, [.5, 0, -.42], () => body(false), {size: .46, turn: 2}); });
}
// Smooth posts out of a heap of boulders, red fruit in rows up them.
function pullulanta(kit) {
  for (const [x, y, z, r, s] of [[0, .18, .02, .25, 1], [.26, .15, .06, .2, 4], [-.27, .14, .1, .19, 6], [.04, .12, .28, .17, 8], [-.06, .15, -.24, .2, 11]]) at(kit, [x, y, z], () => lump(kit, r, {seed: s}), {tone: .45});
  for (const [path, r, n, seed] of [[[[-.02, .1, 0], [-.13, .34, 0], [-.15, .9, .01], [-.12, 1.56, 0]], .105, 15, 2], [[[.06, .1, .03], [.2, .24, .05], [.25, .6, .05], [.24, 1.14, .04]], .085, 10, 7]]) {
    const p = way(path, 12); stalk(kit, p, r, {sides: 12, ink: .72, lines: 4}); ball(kit, p[11], r, {sides: 12, rows: 6, ink: .6, ribs: 4, rib: .72});
    kit.on({kind: 'warm'}, () => { for (let i = 0; i < n; i++) { const t = .48 + .5 * (i + hash(i, seed)) / n, a = (i % 4) * 1.35 - 1.6 + (hash(i, seed + 1) - .5) * .3, c = run(path, t); ball(kit, V.add(c, [Math.sin(a) * r * 1.06, 0, Math.cos(a) * r * 1.06]), .034, {sides: 7, rows: 5}); } });
  }
}
// Grooved pipes leaning together into a cone, cut off at every height, dark berries on them and over the top.
function vermis(kit) {
  const top = [.07, 1.5, 0], grooves = (a) => 1 + Math.cos(a * 6) * .1, pipes = [[0, .1, 1, .115, 0], ...range(4, (i) => [.2, .9 + i * 1.6, .78 + hash(i, 2) * .12, .098, i + 3]), ...range(6, (i) => [.33, .4 + i * 1.05, .5 + hash(i, 5) * .16, .092, i + 11]), ...range(7, (i) => [.41, i * .9 + .1, .2 + hash(i, 8) * .16, .084, i + 21])];
  for (const [r, a, h, w, s] of pipes) { const foot = [Math.sin(a) * r, 0, Math.cos(a) * r], head = V.mix(foot, V.add(top, [Math.sin(a) * .07, 0, Math.cos(a) * .07]), h); if (r) { foot[0] += Math.sin(a) * .03; foot[2] += Math.cos(a) * .03; } const p = way([foot, V.add(V.mix(foot, head, .5), [Math.sin(a) * .02, 0, Math.cos(a) * .02]), head], 7); kit.on({tone: .54 + hash(s, 4) * .24}, () => { stalk(kit, p, [w * 1.08, w, w * .94], {sides: 12, wave: grooves, lines: 4, ink: .62, ribs: 2, rib: .5}); if (r) hole(kit, V.add(head, [0, .003, 0]), V.sub(p[6], p[5]), w * .86, w * .86, {sides: 12, ink: .95, tone: .3}); }); }
  for (const [p, r] of [[[top[0], 1.54, 0], .115], [[.27, .5, .2], .12], [[-.24, .74, .1], .09], [[.15, 1.04, .11], .075], [[.0, .34, -.36], .11]]) kit.on({kind: 'warm'}, () => berry(kit, p, r, {n: 18, bead: .4, sides: 5}));
  for (const [h, r, s] of [[.36, .42, 1], [.6, .33, 3], [.98, .2, 5], [1.22, .15, 7]]) stalk(kit, range(17, (_, t) => { const a = t * 4.4 + s, q = r * (1 + .1 * Math.sin(t * 13 + s)); return [.07 * h / 1.5 + Math.sin(a) * q, h + .05 * Math.sin(t * 8 + s), Math.cos(a) * q]; }), .016, {sides: 4, ink: .85, lines: 1});
}

// ---- Clypeus: shields -----------------------------------------------------------------------------------------------------
// A hood round the back of something, `open(u)` of it cut away in front, its rim rolled.
function hood(kit, far, high, back, open, {rows = 14, cols = 20, rim = .022, ribs = 4} = {}) {
  const spot = (u, v) => { const a = Math.PI + (v * 2 - 1) * (Math.PI - run(open, u)), r = run(far, u); return [Math.sin(a) * r, run(high, u), Math.cos(a) * r - run(back, u)]; }, P = skin(kit, spot, rows, cols);
  for (let k = 1; k < ribs; k++) kit.line(column(P, k / ribs), .3); if (rim) stalk(kit, [...range(26, (_, t) => spot(t, 0)), ...range(26, (_, t) => spot(1 - t, 1)).slice(1)], rim, {sides: 5, ink: .95, lines: 1, ribs: 1, rib: .5}); return P;
}
// A teardrop hood on a short foot, its tip curled, a pink trumpet inside.
function lacrimam(kit) {
  kit.on({tone: .6}, () => { hood(kit, [.1, .42, .52, .46, .3, .1, .03], [.2, .34, .62, .95, 1.26, 1.5, 1.58], [-.04, -.02, .02, .06, .1, .14, .12], [.2, .75, 1.08, 1.12, 1, .7, .3], {rim: .03}); turned(kit, [[.26, 0], [.15, .06], [.1, .18], [.12, .28]], {rows: 5, sides: 14}); });
  const curl = range(9, (_, t) => [0, 1.57 + Math.sin(t * 4.2) * .07, -.12 + t * .05 + (1 - Math.cos(t * 4.2)) * .05]); kit.on({tone: .7}, () => stalk(kit, curl, [.045, .035, .03], {sides: 6, ribs: 1, rib: .6}));
  at(kit, [0, 0, .04], () => { turned(kit, [[.1, .26], [.1, .5], [.13, .74], [.23, .92], [.31, .98]], {rows: 9, sides: 20, rings: [[1, 1]], ribs: 5, rib: .5}); for (const [x, z] of [[.03, .02], [-.05, .03], [0, -.04]]) stalk(kit, [[x, .7, z], [x * 1.6, 1.16, z * 1.6]], [.02, .012], {sides: 5}); }, {kind: 'warm'});
}
// A round smooth shell with a point on top, a clutch of eggs in it and a broken lip at its foot.
function margaritus(kit) {
  kit.on({tone: .74}, () => hood(kit, [.5, .74, .8, .72, .5, .2, .02], [0, .18, .48, .82, 1.06, 1.22, 1.32], [0, 0, 0, 0, -.04, -.08, -.1], [.75, 1.0, 1.08, 1.02, .86, .6, .2], {rim: .032, ribs: 7}));
  kit.on({tone: .3}, () => mound(kit, .66, .05, {seed: 2, rough: .04, cracks: 0, ink: 0}));
  for (const [x, y, z, r, lean] of [[0, .3, -.06, .2, 0], [-.24, .26, .08, .17, -.3], [.23, .25, .1, .17, .3], [.03, .22, .24, .16, 0], [-.08, .58, -.1, .17, -.1], [.17, .54, -.08, .15, .2]]) kit.on({m: M.chain(M.move(x, y, z), M.rz(-lean)), kind: 'warm'}, () => ball(kit, [0, 0, 0], [r, r * 1.5, r], {sides: 12, rows: 8, ribs: 4, rib: .62}));
  for (const [x, z, h, w, turn, lean] of [[0, .52, .34, .34, 0, .1], [-.32, .48, .26, .28, -.5, .3], [.32, .46, .28, .28, .5, .3], [-.12, .66, .16, .3, -.2, 1], [.22, .64, .12, .26, .3, 1.1]]) at(kit, [x, .02, z], () => leaf(kit, way([[0, -.04, 0], [0, h * .6, .05], [0, h, .02]], 4), [w, w * .95, w * .5, .02], {cup: .4, vein: .5}), {turn, lean, tone: .6});
}
// A standing slab with a hollow mirror for a face, red blades at its foot.
function speculumi(kit) {
  const left = [-.46, -.5, -.48, -.36, -.16], right = [.42, .4, .46, .54, .34], top = 1.56, edge = (u, s) => lerp(run(left, u), run(right, u), s), lip = (u, s) => top * u + .05 * Math.sin(s * 3.1) * u;
  const face = (u, s) => [edge(u, s), lip(u, s), .16 - .2 * hump(s, .8) * hump(u * .86 + .1, .6)], rough = noise(3, .7), back = (u, s) => [edge(u, s) - .07 * hump(s) * (1 - s), lip(u, s), .16 - .5 * Math.sqrt(hump(s, .9) * hump(u * .5 + .46, .5)) * (1 + rough(s, u) * .16)]; let P;
  kit.on({tone: .92}, () => { P = skin(kit, face, 12, 12); }); kit.on({tone: .5}, () => { const B = skin(kit, back, 12, 14); for (const v of [.2, .45, .7]) kit.line(column(B, v).slice(1), .4); });
  kit.line([...column(P, 0), ...ring(P, 1).slice(1), ...column(P, 1).reverse().slice(1)], 1); for (const [u, s] of [[.2, .84], [.3, .9], [.5, .86]]) kit.line(range(9, (_, t) => V.add(on(P, u + Math.cos(t * TAU) * .03, s + Math.sin(t * TAU) * .05), [0, 0, .004])), .6);
  kit.on({kind: 'lit'}, () => { for (const [u, s, w, long] of [[.5, .2, .1, .4], [.42, .38, .045, .42], [.62, .62, .07, .26]]) { const strip = range(6, (_, t) => [0, 1].map((k) => V.add(on(P, u + t * long, s + t * long * .7 + k * w), [0, 0, .005]))); for (let i = 0; i < 5; i++) kit.quad(strip[i][0], strip[i][1], strip[i + 1][1], strip[i + 1][0], [0, 0, 1]); } });
  at(kit, [-.26, 0, .38], () => { for (const [n, r, h, lean, seed] of [[4, .05, .86, .1, 1], [6, .1, .66, .42, 4], [6, .13, .4, .8, 8]]) around(kit, n, r, (i, k) => leaf(kit, way([[0, 0, 0], [0, h * .5, .04], [0, h * (.84 + k * .2), 0]], 6), [.14, .2, .14, 0], {cup: .5, vein: .5}), {seed, loose: .4, lean}); }, {kind: 'warm'});
}

// ---- Concha: shells with something growing out ----------------------------------------------------------------------------
// A ball in folds, half in the ground, wires standing out of it with loops round them.
function aureolas(kit) {
  kit.on({m: M.chain(M.move(.16, .49, 0), M.rz(1.05), M.rx(.25)), tone: .62}, () => { skin(kit, (u, v) => { const b = u * Math.PI, a = v * TAU, r = .5 * (1 - .17 * (1 - Math.abs(Math.sin(a * 3.5 + b * .7))) ** 2.2); return [Math.sin(b) * Math.sin(a) * r, Math.cos(b) * r * 1.08, Math.sin(b) * Math.cos(a) * r]; }, 14, 42, {round: true}); for (let k = 0; k < 7; k++) kit.line(range(13, (_, t) => { const b = .25 + t * 2.6, a = (k * Math.PI - b * .7) / 3.5, r = .5 * .845; return [Math.sin(b) * Math.sin(a) * r, Math.cos(b) * r * 1.08, Math.sin(b) * Math.cos(a) * r]; }), .95); });
  const wires = (foot, head, loops, r, n) => { for (let i = 0; i < n; i++) { const a = i / n * TAU, off = [Math.sin(a) * r * .32, 0, Math.cos(a) * r * .32]; wire(kit, way([V.add(foot, V.mul(off, .4)), V.add(V.mix(foot, head, .55), off), V.add(head, off)], 8), .022, .95); } for (const [t, k] of loops) { const c = V.mix(foot, head, t); stalk(kit, range(17, (_, q) => [c[0] + Math.sin(q * TAU) * r * k, c[1] + Math.sin(q * TAU * 3) * .02, c[2] + Math.cos(q * TAU) * r * k]), .012, {sides: 4, ink: .9, lines: 1}); } };
  kit.on({tone: .9}, () => { wires([-.2, .62, .05], [-.46, 1.64, .02], [[.52, 1], [.66, 1.05], [.8, .8], [1, 1.25]], .16, 3); wires([.08, .9, .05], [.1, 1.42, .04], [[.6, .9], [.82, 1], [1, 1.2]], .12, 3); wires([.44, .78, .1], [.56, 1.12, .12], [[.7, 1], [1, 1.1]], .08, 2); });
  at(kit, [-.42, .14, .3], () => ball(kit, [0, 0, 0], [.17, .15, .15], {sides: 10, ribs: 5, rib: .8}), {tone: .55});
}
// A netted bulb drawn out into a stem hung with dished discs.
function biconcavis(kit) {
  kit.on({tone: .6}, () => { const P = turned(kit, [[.18, 0], [.35, .12], [.35, .32], [.2, .56], [.08, .76], [.045, .9]], {rows: 12, sides: 24}); for (let k = 0; k < 16; k++) kit.line(P.map((row) => on([row, row], 0, k / 16)), .6); for (let j = 1; j < 9; j++) kit.line(P[j], .5); stalk(kit, way([[0, .84, 0], [.03, 1.2, 0], [0, 1.6, .01]], 8), [.052, .034, .016], {sides: 6}); });
  for (let i = 0; i < 15; i++) { const t = (i + .4) / 15, y = .84 + t * .76, a = i * 2.39996 + .5, long = lerp(.26, .1, t) * (.85 + hash(i, 3) * .3), out = [Math.sin(a) * .96, .2 + hash(i, 5) * .3, Math.cos(a) * .96], foot = [Math.sin(a) * .03, y, Math.cos(a) * .03], tip = V.add(foot, V.mul(out, long)); stalk(kit, [foot, tip], .012, {sides: 4, ink: .7, lines: 1}); stand(kit, tip, V.add(out, [(hash(i, 7) - .5), hash(i, 8) * .6, .5]), () => turned(kit, [[0, .014], [.045, .01], [.068, .028], [.076, 0], [.068, -.028], [.045, -.01], [0, -.014]], {rows: 8, sides: 14, rings: [[.25, .7]]}), {kind: 'warm'}); }
}
// A pitted ball split down its front, a plume of pale flames out of the top.
function labiata(kit) {
  const c = [0, .5, 0], R = .52, dir = (b, a) => [Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)];
  kit.on({tone: .74}, () => ball(kit, c, R, {sides: 24, rows: 14}));
  for (let i = 0; i < 84; i++) { const y = 1 - (i + .5) / 84 * 1.86, b = Math.acos(y), a = i * 2.39996, d = dir(b, a); if (Math.abs(Math.atan2(d[0], d[2])) < .3 && d[2] > 0 || y > .9) continue; const r = .03 + hash(i, 2) * .024; stand(kit, V.add(c, V.mul(d, R * 1.004)), d, () => { const edge = range(8, (k) => [Math.sin(k / 8 * TAU) * r, .004, Math.cos(k / 8 * TAU) * r]); kit.on({tone: .12}, () => edge.forEach((p, k) => kit.triangle([0, .003, 0], p, edge[(k + 1) % 8], [0, 1, 0]))); kit.line(edge, .7, true); }); }
  kit.on({kind: 'warm'}, () => { for (const s of [1, -1]) stalk(kit, range(13, (_, t) => V.add(c, V.mul(dir(.1 + t * 1.7, s * lerp(.3, .035, t ** .6)), R * 1.0))), [.06, .05, .04, .012], {sides: 7, ribs: 1, rib: .5}); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; stalk(kit, range(7, (_, t) => [Math.sin(a + t * 1.4) * lerp(.1, .15, t), .94 + t * .3, Math.cos(a + t * 1.4) * lerp(.1, .15, t)]), [.05, .045, .03], {sides: 6, ink: .6}); } });
  kit.on({kind: 'lit'}, () => { for (const [n, r, h, lean, seed] of [[8, .13, .4, .2, 2], [5, .05, .5, .06, 6]]) at(kit, [0, 1.17, 0], () => around(kit, n, r, (i, k) => leaf(kit, way([[0, 0, 0], [0, h * .4, .05], [0, h * (.8 + k * .24), -.02]], 6), [.08, .13, .08, 0], {cup: .4, vein: .8}), {seed, loose: .4, lean})); });
}
// A pod like a split bean on a small foot, a burst of spikes over it with a light on every tip.
function renibus(kit) {
  const spot = (t, v) => { const a = v * TAU, q = Math.abs(Math.sin(a)) ** 1.3, k = run([.26, .3, .72, .98, 1, .72, .34, 0], t), r = (.36 + .34 * q) * k; return [Math.sin(a) * r * 1.02, run([0, .1, .18, .32, .42, .47, .46, .4], t) + q * run([0, 0, .02, .1, .17, .2, .12, 0], t), Math.cos(a) * r]; };
  kit.on({tone: .62}, () => { const P = skin(kit, spot, 21, 40, {round: true}); kit.line(P[12], 1); kit.line(column(P, 0).slice(5), .9); kit.line(column(P, .5).slice(5), .9); for (const v of [.15, .25, .35, .65, .75, .85]) kit.line(column(P, v).slice(5, 13), .3); });
  stalk(kit, way([[0, .38, 0], [.02, .72, 0], [0, 1.02, 0]], 6), [.12, .08, .13], {sides: 9, ink: .5}); const c = [0, 1.12, 0]; kit.on({tone: .8}, () => ball(kit, c, .15, {sides: 10, rows: 6}));
  for (let i = 0; i < 34; i++) { const y = 1 - (i + .5) / 34 * 1.46, q = Math.sqrt(1 - y * y), a = i * 2.39996, d = [Math.sin(a) * q, y, Math.cos(a) * q], tip = V.add(c, V.mul(d, .42 + hash(i, 3) * .1)); stalk(kit, [V.add(c, V.mul(d, .1)), tip], [.04, .016], {sides: 5, ink: .8, lines: 1}); kit.on({kind: 'lit'}, () => ball(kit, tip, .03, {sides: 6, rows: 4, ink: .9})); }
}

// ---- Electricae: lit from inside ------------------------------------------------------------------------------------------
// A trunk in a net of light.
const netted = (kit, path, r, {sides = 12, across = 6, ink = .9} = {}) => { const P = stalk(kit, path, r, {sides, ink: 0}), n = P.length - 1; for (const turn of [1, -1]) for (let k = 0; k < across; k++) kit.line(range(n * 2 + 1, (_, t) => { const v = ((k / across + turn * t * n / across / 2.6) % 1 + 1) % 1; return on(P, t, v); }).filter((p, i, all) => !i || Math.hypot(...V.sub(p, all[i - 1])) < .4), ink); return P; };
// A whisk: arms bowing out of the trunk and meeting at the top, bright bristles down both sides of each.
function pluma(kit) {
  kit.on({tone: .42}, () => mound(kit, .46, .17, {seed: 2, rough: .09})); netted(kit, way([[0, 0, 0], [0, .4, 0], [0, .78, 0]], 8), [.25, .19, .2]);
  const bow = [[0, .7, .1], [0, .92, .3], [0, 1.24, .37], [0, 1.5, .25], [0, 1.62, .04]]; around(kit, 7, 0, () => { const p = way(bow, 12); stalk(kit, p, [.08, .064, .056, .046, .03], {sides: 7, flat: .6, ink: .7, lines: 2}); kit.on({kind: 'lit'}, () => { for (let i = 0; i < 12; i++) for (const s of [1, -1]) { const c = run(bow, .1 + i / 12 * .86), out = V.norm([0, c[1] - 1.14, c[2]]); kit.triangle(V.add(c, [s * .03, .014, 0]), V.add(c, [s * .03, -.014, 0]), V.add(c, [s * .1, out[1] * .05, out[2] * .07]), [0, 0, 1]); kit.line([V.add(c, [s * .03, 0, 0]), V.add(c, [s * .11, out[1] * .055, out[2] * .08])], 1); } }); }, {loose: 0, tone: .66});
}
// Whorls of long glowing blades round a netted trunk: level below, reaching up above.
function radialem(kit) {
  kit.on({tone: .42}, () => { mound(kit, .42, .17, {seed: 4, rough: .12}); at(kit, [.3, 0, .2], () => mound(kit, .2, .12, {seed: 9, rough: .1, cracks: 1})); }); netted(kit, way([[0, 0, 0], [.02, .36, 0], [-.01, .72, 0], [0, 1.0, 0]], 11), [.2, .16, .13, .09]);
  const blade = (long, bend) => { const p = way([[0, 0, .06], [0, long * .34, .1 + bend * .3], [0, long * .7, .06 + bend * .7], [0, long, bend]], 10), P = leaf(kit, p, [.05, .15, .19, .16, .02], {cup: .35, ink: 1, vein: 0}); kit.on({kind: 'lit'}, () => stalk(kit, p.slice(0, 9).map((q) => V.add(q, [0, .006, 0])), [.022, .014, .006], {sides: 4, ink: 0})); for (let i = 1; i < 9; i++) for (const v of [0, 1]) { const q = P[i][v ? 4 : 0]; kit.line([q, V.add(q, [(v ? 1 : -1) * .05, .03, 0])], .6); } };
  for (const [y, n, long, lean, seed, turn] of [[.4, 4, .86, 1.42, 2, .2], [.72, 3, .84, 1.1, 5, .9], [.94, 3, .9, .52, 8, .1]]) at(kit, [0, y, 0], () => around(kit, n, .06, (i, k) => blade(long * (.84 + k * .2), .05), {seed, loose: .4, lean, turn}), {kind: 'visor', tone: .95});
}

// ---- Fonticulua -----------------------------------------------------------------------------------------------------------
// Shallow trumpets at every height on a leaning, banded trunk.
function campestris(kit) {
  const trumpet = (r, {long = 1.35, seed = 1} = {}) => { const P = skin(kit, (u, v) => { const a = v * TAU, q = run([.09, .13, .36, .74, 1], u) * r * (1 + (long - 1) * ease(.1, 1, u) * Math.cos(a)) * (1 + .05 * u * Math.sin(a * 5 + seed)); return [Math.sin(a) * q * .86, run([0, .3, .5, .58, .6], u) * r + u * u * r * (.1 * Math.sin(a * 2 + seed) + .06 * Math.sin(a * 3 + seed * 2)), Math.cos(a) * q]; }, 9, 30, {round: true}); kit.line(ring(P, 1), 1); for (let k = 0; k < 15; k++) kit.line(column(P, k / 15).slice(2), .3); };
  const trunk = way([[-.34, 0, 0], [-.31, .13, 0], [-.04, .42, .02], [.06, .82, 0], [-.04, 1.14, 0]], 14), limb = (path, r) => stalk(kit, way(path, 6), r, {sides: 8});
  kit.on({tone: .62}, () => { const P = stalk(kit, trunk, [.25, .17, .105, .088, .08], {sides: 12, ink: .4, floor: true}); for (let i = 1; i < 16; i++) { const t = i / 17; trace(kit, P, (q) => t + .05 * Math.sin(q * TAU + i), (q) => .1 + q * (.35 + hash(i, 2) * .45) + hash(i, 3) * .3, .85, 9); } limb([[.02, .5, .02], [.22, .58, .06], [.36, .74, .08]], [.06, .045, .05]); limb([[.04, .66, 0], [-.18, .74, .08], [-.36, .92, .1]], [.06, .045, .045]); limb([[.05, .78, 0], [.1, .86, -.16], [.12, .98, -.32]], [.05, .04, .04]); });
  for (const [p, r, turn, lean, long, seed] of [[[-.04, 1.1, 0], .52, 1.9, .2, 1.25, 1], [[.36, .7, .08], .4, 1.5, .34, 1.4, 4], [[-.37, .88, .1], .36, -1.3, .22, 1.3, 7], [[.12, .95, -.32], .32, 2.9, .3, 1.3, 9]]) at(kit, p, () => trumpet(r, {long, seed}), {turn, lean, tone: .8});
}
// Thick fingers, studded all over, out of one cracked mound.
function digitos(kit) {
  kit.on({tone: .42}, () => mound(kit, .5, .2, {seed: 3, rough: .09, cracks: 7}));
  for (const [far, high, r, a, seed] of [[.1, 1.5, .145, .6, 1], [.5, 1.1, .125, 1.5, 3], [.52, .96, .12, -1.2, 5], [.46, 1.2, .125, 3.3, 8], [.62, .64, .105, .2, 11]]) {
    const path = way([[0, .06, .05], [0, high * .36, far * .62], [0, high * .7, far * .94], [0, high, far]], 8); kit.on({m: M.ry(a), tone: .62}, () => { finger(kit, path, [r * 1.05, r, r * .92], {sides: 10, ink: .7}); kit.on({tone: .88}, () => { for (let i = 0; i < 26; i++) { const t = .1 + (i + .5) / 26 * .86, b = i * 2.39996 + seed, c = run(path, t), d = [Math.sin(b), .5, Math.cos(b)]; stalk(kit, [V.add(c, V.mul([d[0], 0, d[2]], r * .86)), V.add(c, V.mul(d, r * 1.34))], [.028, .013], {sides: 4, ink: .8, lines: 1}); } }); });
  }
}
// A warty forked trunk hung with knobs, spikes standing out of its top.
function fluctus(kit) {
  const wart = noise(5, .5), limbs = [[[[.06, 0, 0], [.0, .3, 0], [.04, .66, 0], [.14, 1.0, .02], [.2, 1.24, .03]], [.27, .18, .2, .165, .14], 16], [[[.02, .6, 0], [-.12, .84, .02], [-.2, 1.14, .02]], [.14, .135, .115], 10], [[[0, .2, 0], [-.16, .36, .04], [-.27, .56, .06]], [.1, .085, .075], 4]]; let n = 0;
  for (const [path, r, knobs] of limbs) { kit.on({tone: .5}, () => finger(kit, way(path, 12), r, {sides: 12, wave: (a, t) => 1 + .1 * wart(a * .6, t * 4), ink: .7, floor: true})); kit.on({tone: .96}, () => { for (let i = 0; i < knobs; i++) { const t = .06 + .9 * (i + hash(n, 2)) / knobs, a = i * 2.2 + n * .7, c = run(path, t), w = run(r, t), d = [Math.sin(a), .1, Math.cos(a)], s = .04 + hash(n++, 4) * .046; ball(kit, V.add(c, V.mul(d, w + s * .35)), [s, s * .9, s], {sides: 8, rows: 5, ink: .85}); } }); }
  for (const [p, n2, h, seed] of [[[.2, 1.2, .03], 17, .5, 2], [[-.2, 1.1, .02], 14, .4, 6]]) at(kit, p, () => around(kit, n2, .06, (i, k) => leaf(kit, way([[0, 0, 0], [0, h * .5, .02], [0, h * (.6 + k * .5), .07]], 4), [.045, .035, 0], {cols: 2, vein: 0, ink: .8}), {seed, loose: .9, lean: .26}), {tone: .96});
}
// Flame petals shut over a short bandaged trunk, tendrils hanging from the join.
function lapida(kit) {
  const trunk = way([[.1, 0, 0], [.04, .22, 0], [0, .44, 0], [0, .66, 0]], 9); kit.on({tone: .48}, () => { const P = stalk(kit, trunk, [.19, .13, .125, .2], {sides: 14, ink: 0, floor: true, wave: (a, t) => 1 + .07 * Math.sin(t * 40 + a * 2)}); for (let i = 0; i < 9; i++) trace(kit, P, (t) => held(.04 + i * .1 + .06 * Math.sin(t * TAU + i)), (t) => t, .7, 15); });
  for (const [a, size, high, seed] of [[.2, 1, 1, 1], [1.8, .9, .8, 4], [3.3, 1, .94, 6], [4.9, .94, .72, 9]]) kit.on({m: M.ry(a), tone: .8}, () => { const P = skin(kit, (u, v) => { const s = v * 2 - 1, b = s * run([.8, 2.0, 1.95, 1.2, .5, .02], u) / 2 + .7 * u * u * u, r = (run([.16, .36, .4, .32, .26, .46], u) - .05 * s * s) * size; return [Math.sin(b) * r, .6 + run([0, .14, .42, .68, .9, 1.0], u) * high, Math.cos(b) * r]; }, 12, 6); kit.line([...column(P, 0), ...column(P, 1).reverse()], .95); kit.line(column(P, .5), .45); for (const v of [.2, .8]) kit.line(column(P, v).slice(1, 9), .25); });
  kit.on({tone: .6}, () => around(kit, 11, .18, (i, k) => stalk(kit, way([[0, .63, 0], [0, .72 - k * .1, .16], [Math.sin(i) * .05, .62 + k * .2, .3 + k * .1], [Math.sin(i) * .1, .66 + k * .3, .4 + k * .12]], 8), [.02, .012, .006], {sides: 4, ink: .8, lines: 1}), {seed: 5, loose: .5}));
}
// A ball of ruffles round bare panels, a frilled rose on its crown.
function segmentatus(kit) {
  const R = .62, put = (b, a, r) => [Math.sin(b) * Math.sin(a) * r * 1.12, .6 + Math.cos(b) * r, Math.sin(b) * Math.cos(a) * r * 1.12];
  kit.on({tone: .4}, () => skin(kit, (u, v) => { const p = put(u * 2.6, v * TAU, R); return [p[0], Math.max(0, p[1]), p[2]]; }, 12, 28, {round: true}));
  const frill = (track, n, seed, out, flare) => { const P = skin(kit, (u, v) => { const [b, a, db, da] = track(u), w = v * (Math.sin(u * n * TAU + seed) * .07 + flare * v), p = put(b + db * w, a + da * w / Math.max(.4, Math.sin(b)), R + v * out * (.88 + .12 * Math.sin(u * n * 2.3 * TAU))); return [p[0], Math.max(.01, p[1]), p[2]]; }, Math.round(n * 7), 2); kit.line(column(P, 1), 1); };
  kit.on({tone: .9}, () => {
    for (const [b, k, n, seed, flare] of [[.82, 4, 9, 1, -.06], [1.34, 6, 13, 3, 0], [1.84, 5, 13, 6, .05], [2.3, 4, 9, 8, .06]]) frill((u) => [b + .07 * Math.sin(u * TAU * k + seed), u * TAU, 1, 0], n, seed, .2, flare);
    for (const [from, to, n, off] of [[.84, 1.34, 6, .1], [1.34, 1.84, 8, .45], [1.84, 2.3, 7, .2]]) for (let i = 0; i < n; i++) frill((u) => [lerp(from, to, u), (i + off + .16 * Math.sin(u * 3 + i)) / n * TAU, 0, 1], 1.1, i, .19, .02);
    at(kit, [0, 1.14, 0], () => { for (const [n, r, h, lean, seed] of [[8, .1, .34, 1.05, 2], [6, .04, .36, .5, 5], [3, .01, .34, .15, 8]]) around(kit, n, r, (i) => { const P = skin(kit, (u, v) => { const s = v * 2 - 1, w = run([.06, .16, .19], u); return [s * w, h * u, .05 * u * u + u * .06 * Math.sin(s * 5 + i)]; }, 4, 8); kit.line([...column(P, 0), ...ring(P, 1).slice(1), ...column(P, 1).reverse().slice(1)], .95); }, {seed, loose: .3, lean}); });
  });
}
// Flat stones piled on a mound, and above them a stalk of round paddles, some with a hole through.
function upupam(kit) {
  kit.on({tone: .42}, () => mound(kit, .6, .15, {seed: 6, rough: .05, cracks: 5}));
  for (const [y, r, h, tone] of [[.22, .4, .09, .9], [.33, .2, .05, .46], [.4, .26, .04, .6], [.47, .18, .035, .46], [.53, .22, .035, .62], [.59, .15, .03, .46], [.64, .16, .028, .62]]) kit.on({tone}, () => ball(kit, [(hash(y, 2) - .5) * .05, y, 0], [r, h, r * .94], {sides: 20, rows: 6, ink: .85}));
  kit.on({tone: .55}, () => stalk(kit, way([[0, .62, 0], [.02, 1.0, 0], [0, 1.36, 0]], 7), [.075, .05, .028], {sides: 8}));
  const paddle = (w, hole) => { const P = skin(kit, (u, v) => { const a = v * TAU, q = lerp(hole ? .34 : .02, 1, u), off = hole ? .12 * (1 - u) : 0; return [Math.sin(a) * w * .86 * q, .05 * w * Math.cos(a * 2 + w * 30) * u * u + .16 * w * u * u, w * 1.14 + (Math.cos(a) * q + off) * w]; }, 3, 22, {round: true}); kit.line(ring(P, 1), 1); if (hole) kit.line(ring(P, 0), .95); for (let k = 0; k < 11; k++) kit.line(column(P, k / 11).slice(1), .3); };
  for (const [y, a, w, lean, roll, hole] of [[.78, 1.5, .25, -.1, .25, 0], [.84, 4.6, .27, -.14, -.3, 1], [.94, 3.0, .24, -.2, .3, 0], [1.0, .1, .25, -.3, .2, 1], [1.08, 1.75, .29, -.42, .4, 1], [1.14, 4.8, .29, -.46, -.45, 1], [1.26, 3.4, .23, -.6, .2, 0], [1.3, 1.2, .25, -.8, .5, 1], [1.32, 5.1, .21, -.95, -.5, 0], [1.33, 2.5, .16, -1.2, 0, 0]]) kit.on({m: M.chain(M.move(.01, y, 0), M.ry(a), M.rx(lean), M.rz(roll)), tone: .84}, () => paddle(w, hole));
  for (const [x, z, s] of [[.76, .2, 1], [-.7, .34, .8]]) at(kit, [x, 0, z], () => { for (const [y, r, h, tone] of [[.05, .12, .05, .5], [.12, .085, .03, .86], [.17, .095, .025, .6], [.22, .06, .025, .86]]) kit.on({tone}, () => ball(kit, [0, y, 0], [r, h, r], {sides: 12, rows: 5, ink: .7})); }, {size: s});
}

// ---- Fungoida -------------------------------------------------------------------------------------------------------------
// A small stem hung with round webbed balls.
function bullarum(kit) {
  const plant = (high, balls, r, thick) => {
    kit.on({tone: .46}, () => { const P = stalk(kit, way([[0, 0, 0], [.01, high * .16, 0], [0, high * .5, 0], [.02, high * .94, 0]], 10), [thick * 2, thick, thick * .8, thick * .3], {sides: 10, ink: .5}); for (let i = 0; i < 6; i++) trace(kit, P, (t) => .06 + i * .07 + .05 * t, (t) => hash(i, 5) + t * .3 - .1, .5, 5); });
    for (let i = 0; i < balls; i++) { const t = (i + .5) / balls, a = i * 2.39996 + .6, s = r * (.82 + hash(i, 4) * .36) * (1 - t * .16), far = i === balls - 1 ? .01 : s * lerp(1.5, .95, t), y = high * lerp(balls > 4 ? .46 : .74, 1, t), c = [Math.sin(a) * far, y, Math.cos(a) * far]; kit.on({tone: .5}, () => stalk(kit, [[0, y - s * .9, 0], V.mix([0, y - s * .5, 0], c, .7)], .016, {sides: 4, ink: 0})); kit.on({tone: .9}, () => { ball(kit, c, s, {sides: 12, rows: 8}); for (let k = 0; k < 4; k++) kit.line(range(12, (_, q) => { const b = .3 + q * 2.5, w = k / 4 * TAU + Math.sin(q * 9 + k + i) * .4; return V.add(c, V.mul([Math.sin(b) * Math.sin(w), Math.cos(b), Math.sin(b) * Math.cos(w)], s * 1.01)); }), .75); kit.line(range(14, (_, q) => { const w = q * TAU, b = 1.5 + Math.sin(w * 4 + i) * .22; return V.add(c, V.mul([Math.sin(b) * Math.sin(w), Math.cos(b), Math.sin(b) * Math.cos(w)], s * 1.01)); }), .7, true); }); }
  };
  at(kit, [.12, 0, 0], () => plant(1.46, 13, .165, .085)); at(kit, [-.66, 0, .22], () => plant(.46, 4, .13, .06));
}
// A barky stump with a crown of soft fingers.
function gelata(kit) {
  const rough = noise(4, .8); kit.on({tone: .42}, () => { const P = turned(kit, [[.36, 0], [.3, .18], [.31, .46], [.38, .72], [.4, .8], [.3, .78]], {rows: 12, sides: 26, wave: (a, t) => 1 + .06 * rough(Math.sin(a) * 1.5, Math.cos(a) * 1.5 + t * 2), rings: [[.8, .7]]}); for (let k = 0; k < 17; k++) trace(kit, P, (t) => hash(k, 2) * .5 + t * .3, (t) => ((k / 17 + .012 * Math.sin(t * 9 + k)) % 1 + 1) % 1, .6, 6); for (let k = 0; k < 9; k++) trace(kit, P, .08 + k * .08, (t) => hash(k, 6) * .7 + t * .28, .4, 6); });
  for (const [n, r, high, far, seed] of [[9, .3, .6, .3, 2], [8, .2, .78, .16, 5], [4, .07, .8, .06, 9]]) at(kit, [0, .7, 0], () => around(kit, n, r, (i, k) => finger(kit, way([[0, 0, 0], [0, high * .3, far * .9], [(hash(i, seed) - .5) * .3, high * .62, far * (.9 + hash(i, seed + 2) * .6)], [(hash(i, seed + 4) - .5) * .42, high * (.62 + k * .46), far * (.3 + hash(i, seed + 3) * 1.3)]], 9), [.06, .054, .05, .046], {sides: 7, ink: .6}), {seed, loose: .4}), {tone: .84});
  kit.on({tone: .66}, () => around(kit, 5, .46, (i, k) => finger(kit, way([[0, 0, 0], [0, .1 + k * .06, .06], [0, .18 + k * .1, .02]], 5), .034, {sides: 6, ink: .6}), {seed: 12, loose: .7}));
}
// A hedge of knuckled reeds, red pinheads on thin stalks among them.
function setisis(kit) {
  for (let i = 0; i < 46; i++) { const q = Math.sqrt((i + .5) / 46), a = i * 2.39996, x = Math.sin(a) * q * .88, z = Math.cos(a) * q * .34, h = (1.02 - .2 * q) * (.82 + hash(i, 3) * .36), w = .036 + hash(i, 4) * .014, lean = x * .08 + (hash(i, 5) - .5) * .1; kit.on({tone: .58 + hash(i, 6) * .22}, () => stalk(kit, way([[x, 0, z], [x + lean * .3, h * .55, z], [x + lean, h, z * 1.06]], 8), (t) => w * (1 - .16 * (Math.round(t * 8) % 2)) * (t > .85 ? lerp(1, .1, (t - .85) / .15) : 1), {sides: 6, ink: .55, ribs: 2, rib: .5})); }
  for (let i = 0; i < 15; i++) { const x = (i / 14 - .5) * 1.7 + (hash(i, 8) - .5) * .1, z = .36 * Math.sqrt(1 - Math.min(.98, (x / .92) ** 2)) * (hash(i, 9) > .35 ? 1 : -.6), h = .42 + hash(i, 10) * .95, tip = [x + (hash(i, 11) - .5) * .14, h, z + .03]; kit.on({kind: 'warm'}, () => { stalk(kit, way([[x, 0, z], [x + .02, h * .6, z + .05], tip], 6), .009, {sides: 4, ink: .6, lines: 1}); ball(kit, tip, .03 + hash(i, 12) * .022, {sides: 8, rows: 5}); }); }
}
// Towers of close-packed columns climbing to a stepped point.
function stabitis(kit) {
  const tower = (high, r, lean, seed) => { for (const [n, q, top, drop] of [[1, 0, 1, 0], [6, 1.75, .985, .04], [12, 3.3, .95, .12], [15, 4.2, .82, .72]]) for (let i = 0; i < n; i++) { const a = (i + seed * .3) / n * TAU, x = Math.sin(a) * q * r, z = Math.cos(a) * q * r, h = high * (top - hash(i, seed + q) * drop), k = (y) => 1 - .22 * ease(.1, 1, y / high); const path = [0, .3, .62, .94, 1].map((t) => [x * k(h * t) + lean * (h * t) ** 2, h * t, z * k(h * t)]); kit.on({tone: .6 + hash(i, seed + 5) * .24}, () => stalk(kit, path, [r, r * .98, r * .95, r * .84, r * .3], {sides: 7, ink: .75, lines: 2})); if (n > 6) for (const t of [.36, .7]) if (hash(i, t * 30 + seed) > .3) kit.line(range(5, (_, s) => { const b = a + (s - .5) * 2, c = run(path, t + hash(i, 8) * .16); return [c[0] + Math.sin(b) * r * 1.02, c[1], c[2] + Math.cos(b) * r * 1.02]; }), .75); } };
  at(kit, [-.16, 0, 0], () => tower(1.64, .046, .04, 1)); at(kit, [.46, 0, -.2], () => tower(1.05, .037, .05, 4));
  for (let i = 0; i < 13; i++) { const a = i * 2.1, q = .48 + hash(i, 3) * .32, x = Math.sin(a) * q + .1, z = Math.cos(a) * q * .8 + .06, h = .08 + hash(i, 4) * .24; kit.on({tone: .7}, () => finger(kit, [[x, 0, z], [x, h * .5, z], [x + .01, h, z]], .024, {sides: 6, ink: .7, lines: 1})); }
}

// ---- Frutexa: shrubs ------------------------------------------------------------------------------------------------------
// A dense bush of upright needled fronds.
function acus(kit) {
  for (const [n, high, far, seed] of [[6, 1.52, .16, 2], [9, 1.24, .4, 5], [11, .86, .6, 9]]) around(kit, n, .04, (i, k) => sprig(kit, way([[0, 0, 0], [0, high * .36, far * .5], [(hash(i, seed) - .5) * .1, high * .7, far * .84], [(hash(i, seed) - .5) * .2, high * (.84 + k * .22), far]], 8), 30, .17, {wide: .03, rise: .9, taper: .45, seed: i, ink: .6}), {seed, loose: .6, tone: .56 + seed * .03});
}
// Leafy fronds round a thick stalk with a pitted, knobbly head.
function collum(kit) {
  for (const [n, high, far, seed] of [[8, .74, .36, 2], [9, .5, .62, 6]]) around(kit, n, .05, (i, k) => sprig(kit, way([[0, 0, 0], [0, high * .5, far * .42], [0, high * (.9 + k * .2), far]], 7), 22, .19, {wide: .055, rise: 1.1, taper: .5, seed: i, full: true, ink: .7}), {seed, loose: .4, tone: .6 + seed * .02});
  for (const [x, z, high, r] of [[.04, 0, 1.24, .17], [-.2, .14, .84, .12]]) { kit.on({tone: .7}, () => { const p = way([[x * .3, 0, z * .3], [x, high * .5, z], [x, high * .86, z]], 8); stalk(kit, p, [r * .5, r * .46, r * .5], {sides: 9, ribs: 1, rib: .5}); }); kit.on({kind: 'warm'}, () => { ball(kit, [x, high, z], [r * .86, r * 1.15, r * .86], {sides: 10, rows: 7}); for (let i = 0; i < 30; i++) { const y = 1 - (i + .5) / 30 * 1.86, q = Math.sqrt(1 - y * y), a = i * 2.39996; ball(kit, [x + Math.sin(a) * q * r * .84, high + y * r * 1.12, z + Math.cos(a) * q * r * .84], r * .27, {sides: 6, rows: 4}); } }); }
}
// Flat fronds forked like antlers.
function fera(kit) {
  for (const [n, high, far, seed] of [[5, 1.3, .2, 2], [8, 1.05, .56, 5], [9, .62, .84, 9]]) around(kit, n, .05, (i, k) => {
    const path = [[0, 0, 0], [0, high * .4, far * .4], [(hash(i, seed) - .5) * .14, high * .74, far * .74], [(hash(i, seed) - .5) * .24, high * (.88 + k * .2), far]]; leaf(kit, way(path, 8), [.03, .05, .06, .055, .05, .012], {cols: 2, cup: .15, vein: 0, ink: .85});
    for (let j = 0; j < 7; j++) { const t = .3 + j * .095, c = run(path, t), s = j % 2 ? 1 : -1, long = .26 * (1.15 - t * .5), fwd = V.norm(V.sub(run(path, t + .05), c)), tip = V.add(c, V.add(V.mul(fwd, long * .72), [s * long * .62, 0, 0])); leaf(kit, way([c, V.add(V.mix(c, tip, .5), [s * .035, 0, 0]), tip], 4), [.02, .052, .056, .026], {cols: 2, cup: .1, vein: 0, ink: .8}); }
  }, {seed, loose: .5, tone: .6 + seed * .025});
}
// Paddle leaves fanned up into a cone, a few thin stalks over them with little propellers on.
function flabellum(kit) {
  for (const [n, long, lean, seed] of [[7, 1.12, .1, 1], [11, .98, .36, 4], [13, .84, .66, 7], [13, .68, 1.0, 11]]) around(kit, n, .05, (i, k) => { const h = long * (.8 + k * .26); leaf(kit, way([[0, 0, 0], [0, h * .5, 0], [0, h, h * .1]], 8), [.02, .035, .07, .13, .14, .06], {cup: .3, cols: 2, vein: .3, ink: .85}); }, {seed, loose: .7, lean, tone: .6 + seed * .016});
  for (const [x, z, h] of [[.3, .1, 1.5], [.5, -.06, 1.3], [.12, -.2, 1.62], [-.22, .16, 1.42]]) { wire(kit, way([[0, .2, 0], [x * .5, h * .66, z * .5], [x, h, z]], 7), .014); at(kit, [x, h, z], () => around(kit, 5, .01, () => leaf(kit, [[0, 0, 0], [0, .03, .06], [0, -.01, .12]], [.02, .055, .01], {cols: 2, vein: 0, ink: .9}), {seed: 3, loose: .1}), {tone: .9, lean: .2}); }
}
// A low forked bough, combs of upright blades standing along it.
function flammasis(kit) {
  const limbs = [[[[0, 0, 0], [-.1, .22, .04], [-.34, .34, .06], [-.66, .42, .02], [-.9, .62, -.04]], [.036, .03, .02, .012], 18, .54], [[[0, 0, 0], [.08, .2, 0], [.26, .4, -.02], [.6, .42, .06], [.94, .36, .1]], [.04, .032, .022, .012], 19, .58], [[[.16, .3, -.01], [.22, .5, -.1], [.4, .7, -.2], [.66, .84, -.26]], [.026, .02, .012], 13, .58], [[[-.16, .27, .04], [-.24, .4, .18], [-.4, .5, .34]], [.02, .016, .01], 8, .44]];
  for (const [path, r, n, high] of limbs) { kit.on({tone: .42}, () => stalk(kit, way(path, 11), r, {sides: 7, ink: .6})); kit.on({tone: .8}, () => { for (let i = 0; i < n; i++) { const t = .26 + .74 * (i + .3) / n, c = run(path, t), h = high * (.4 + .6 * hump(.16 + t * .72)) * (.84 + hash(i, high * 9) * .3), b = run(path, Math.min(1, t + .03)), side = V.norm([b[0] - c[0], 0, b[2] - c[2]]); leaf(kit, way([V.sub(c, [0, .01, 0]), V.add(c, [0, h * .5, 0]), V.add(c, [(hash(i, 5) - .5) * .03, h, 0])], 5), [.026, .042, .036, 0], {cols: 2, cup: .4, vein: 0, side, ink: .85}); } }); }
}
// Wiry stems strung with coin leaves.
function metallicum(kit) {
  for (const [n, high, far, seed] of [[6, 1.42, .2, 2], [8, 1.16, .5, 5], [7, .74, .74, 9]]) around(kit, n, .05, (i, k) => {
    const path = [[0, 0, 0], [0, high * .4, far * .5], [(hash(i, seed) - .5) * .12, high * (.84 + k * .24), far]]; wire(kit, way(path, 7), [.022, .01], .9);
    for (let j = 0; j < 13; j++) { const t = .2 + j * .066, a = j * 2.6 + i, c = V.add(run(path, t), [Math.cos(a) * .045, 0, Math.sin(a) * .045]), r = .05 * (1.1 - t * .36); stand(kit, c, [Math.cos(a) * .9, .5 + hash(j, i) * .6, Math.sin(a) * .9], () => { const edge = range(7, (q) => [Math.sin(q / 7 * TAU) * r, 0, Math.cos(q / 7 * TAU) * r * 1.2]); for (let q = 1; q < 6; q++) kit.triangle(edge[0], edge[q], edge[q + 1], [0, 1, 0]); kit.line(edge, .8, true); }); }
  }, {seed, loose: .6, tone: .6 + seed * .03});
}
// Willowy stems in narrow leaves, pale flowers at the top of a few.
function sponsae(kit) {
  for (const [n, high, far, seed] of [[4, 1.34, .16, 2], [6, 1.16, .46, 5], [5, .78, .7, 9]]) around(kit, n, .04, (i, k) => {
    const h = high * (.88 + k * .2), path = way([[0, 0, 0], [0, h * .42, far * .5], [(hash(i, seed) - .5) * .12, h, far]], 8); sprig(kit, path, 17, .27, {wide: .055, rise: 1.7, taper: .3, seed: i, full: true, from: .2, ink: .75});
    if (seed < 9 && i % 2 === 0) at(kit, path[7], () => { for (const [m, lean, r] of [[8, 1.1, .12], [6, .5, .11]]) around(kit, m, .01, () => leaf(kit, [[0, 0, 0], [0, r * .6, 0], [0, r, 0]], [.03, .05, .02], {cols: 2, vein: 0, ink: .4}), {lean, seed: m, loose: .2}); }, {kind: 'lit'});
  }, {seed, loose: .5, tone: .62 + seed * .02});
}

// ---- Fumerola: what clings to a vent --------------------------------------------------------------------------------------
// The vent itself, layer on layer of rock, steam off the top; and something set down on its side, its feet in the rock.
function vent(kit, high = 1.22, seed = 3) {
  const craggy = noise(seed, 1.2, 6), P = skin(kit, (u, v) => { const a = v * TAU, layer = u * 11 + craggy(Math.sin(a) * 1.6, Math.cos(a) * 1.6) * .7, r = run([.52, .5, .43, .37, .31, .25, .19], u) * (1 + .13 * craggy(Math.sin(a) + u * 2, Math.cos(a) - u) + .085 * (1 - Math.abs((layer % 1 + 1) % 1 * 2 - 1))); return [Math.sin(a) * r + .07 * u, high * u, Math.cos(a) * r]; }, 32, 22, {round: true});
  kit.line(ring(P, 1), .9); for (let i = 1; i < 11; i++) { const v0 = hash(i, seed), long = .35 + hash(i, seed + 1) * .5; trace(kit, P, (t) => i / 11 + .02 * Math.sin(t * 8 + i), (t) => ((v0 + t * long) % 1 + 1) % 1, .58, 14); }
  return P;
}
const steam = (kit, high = 1.22, plumes = 4) => { for (let i = 0; i < plumes; i++) { const a = i / plumes * TAU; for (const [from, to, ink] of [[0, .5, .7], [.5, .8, .42], [.8, 1, .2]]) kit.line(range(8, (_, q) => { const t = lerp(from, to, q); return [.07 + Math.sin(a) * (.05 + t * .07) + Math.sin(t * 8 + i * 1.7) * .035, high + .01 + t * .42, Math.cos(a) * (.05 + t * .07) + Math.cos(t * 7 + i) * .03]; }), ink); } };
const cling = (kit, P, spots, build) => spots.forEach(([u, v, size = 1], i) => { const p = on(P, u, v), a = Math.atan2(p[0] - .07 * u, p[2]); at(kit, [p[0] - Math.sin(a) * .02, p[1], p[2] - Math.cos(a) * .02], () => build(i), {turn: a, size}); });
// Striped shells curled like ears.
function aquatis(kit) {
  kit.on({tone: .42}, () => { const P = vent(kit, 1.16, 3); kit.on({tone: .98}, () => cling(kit, P, [[.28, .05, 1], [.6, .16, .9], [.34, .22, .82], [.42, .82, 1], [.74, .93, .8], [.2, .9, .86], [.5, .5, 1]], (i) => { for (const [s, off, turn] of [[1, 0, .5], [.72, .13, -.7]]) kit.on({m: M.chain(M.move(off, -off * .4, .05), M.ry(turn), M.size(s))}, () => stalk(kit, range(17, (_, t) => { const b = t * 8.2 + i, r = .02 + .085 * t; return [Math.sin(b) * r, Math.cos(b) * r, .02 + .06 * t]; }), (t) => .012 + .052 * t, {sides: 7, ribs: 1, rib: .95, ink: 0, flat: 1.5})); })); });
  steam(kit, 1.16);
}
// Stout tubes, each with a pale flared crown.
function carbosis(kit) {
  kit.on({tone: .42}, () => { const P = vent(kit, 1.26, 7); cling(kit, P, [[.3, .98, 1.1], [.52, .17, 1.2], [.36, .2, 1], [.72, .86, 1.1], [.44, .78, .9], [.6, .55, 1]], (i) => { const h = .24 + hash(i, 3) * .08, p = way([[0, 0, 0], [0, h * .3, .07], [0, h, .08]], 7); kit.on({tone: .95}, () => stalk(kit, p, [.034, .04, .05], {sides: 9, ribs: 2, rib: .7, ink: .6})); at(kit, p[6], () => around(kit, 8, .038, () => leaf(kit, [[0, -.01, 0], [0, .05, .016], [0, .085, .055]], [.032, .04, .01], {cols: 2, vein: 0, ink: .4}), {loose: .1}), {kind: 'lit'}); }); });
  steam(kit, 1.26);
}
// Tall lumpy clubs standing against the rock.
function extremus(kit) {
  kit.on({tone: .42}, () => { const P = vent(kit, 1.2, 11); kit.on({tone: .92}, () => cling(kit, P, [[.02, .14, 1.2], [.06, .95, 1.05], [.3, .2, 1], [.34, .03, 1.1], [.52, .86, 1], [.5, .13, .9], [.78, .18, .95], [.72, .95, .8], [.24, .8, 1], [.4, .5, 1]], (i) => { const h = .3 + hash(i, 2) * .1, p = way([[0, 0, 0], [0, h * .25, .06], [0, h * .6, .075], [0, h, .05]], 9), P2 = stalk(kit, p, (t) => .02 + .04 * hump(.12 + t * .74, .8) * (1 + .22 * Math.sin(t * 17 + i)), {sides: 8, flat: .62, ink: .7}); for (const v of [.25, .75]) kit.line(column(P2, v).slice(1), .95); })); });
  steam(kit, 1.2);
}
// Dark clubs on short stems, spotted with lights.
function nitris(kit) {
  kit.on({tone: .46}, () => { const P = vent(kit, 1.22, 5); cling(kit, P, [[.05, .16, 1.3], [.3, .99, 1.2], [.3, .86, 1.15], [.55, .13, 1.1], [.5, .95, 1], [.76, .06, 1.05], [.16, .03, .9], [.62, .78, 1], [.4, .52, 1.1]], (i) => { const h = .25 + hash(i, 2) * .06; kit.on({tone: .9}, () => stalk(kit, way([[0, 0, 0], [0, h * .2, .07], [0, h * .45, .08]], 5), [.022, .026], {sides: 6, ink: .6})); const c = [0, h * .86, .08], s = [.06, .13, .06]; kit.on({tone: .16}, () => ball(kit, c, s, {sides: 10, rows: 7, ribs: 2, rib: .6})); kit.on({kind: 'lit'}, () => { for (let j = 0; j < 22; j++) { const y = 1 - (j + .5) / 22 * 1.9, q = Math.sqrt(1 - y * y), a = j * 2.39996; ball(kit, [c[0] + Math.sin(a) * q * s[0], c[1] + y * s[1], c[2] + Math.cos(a) * q * s[2]], .0115, {sides: 4, rows: 3}); } }); }); });
  steam(kit, 1.22);
}

// ---- Osseus: bone that grew -----------------------------------------------------------------------------------------------
// Saucers stacked on saucers, smaller as they climb, leaning off into a horn.
function cornibus(kit) {
  const spine = [[0, 0, 0], [-.06, .4, 0], [-.02, .8, 0], [.12, 1.14, 0], [.34, 1.5, 0]];
  kit.on({tone: .5}, () => stalk(kit, [[0, .04, 0], [0, .1, 0], ...way(spine, 9).slice(1)], [.36, .24, .14, .1, .1], {sides: 10, ink: 0}));
  for (const [y, r, h, lean, seed, tone] of [[.02, .64, .07, .01, 1, .58], [.06, .56, .06, -.03, 2, .5], [.11, .62, .08, .04, 3, .64], [.18, .52, .06, -.02, 4, .52], [.23, .56, .13, .05, 5, .7], [.44, .52, .2, .07, 6, .8], [.7, .28, .09, -.04, 7, .56], [.79, .36, .13, .12, 8, .78], [.96, .24, .08, .02, 9, .56], [1.04, .29, .12, .2, 10, .78], [1.2, .19, .08, .16, 11, .58]]) { const c = run(spine, y / 1.5); kit.on({m: M.chain(M.move(c[0], y + (y < .2 ? .075 * (1 - y / .2) : 0), c[2]), M.rz(-lean)), tone}, () => saucer(kit, r, h, {seed, foot: .36, ruffle: .06})); }
  kit.on({m: M.chain(M.move(.2, 1.26, 0), M.rz(-.42)), tone: .84}, () => { const P = skin(kit, (u, v) => { const a = v * TAU, r = run([.07, .1, .17, .22], u) * (1 + .12 * Math.cos(a * 5) * u); return [Math.sin(a) * r * 1.2 + u * u * .06, u * .36 + .07 * u * Math.sin(a), Math.cos(a) * r * .8]; }, 8, 24, {round: true}); kit.line(ring(P, 1), 1); for (let k = 0; k < 12; k++) kit.line(column(P, k / 12), .4); });
}
// A slab standing on edge like a cut trunk: rings on its face, a row of holes round its rim.
function discus(kit) {
  const n = noise(4, 1.6, 5), edge = (a) => .97 + .016 * n(Math.cos(a) * 1.5, Math.sin(a) * 1.5) + .022 * Math.sin(a * 5 + 1), full = (v) => Math.sign(v) * Math.abs(v) ** .8, put = (a, q, z) => [full(Math.cos(a)) * .98 * q * edge(a), full(Math.sin(a)) * 1.42 * q * edge(a), z];
  const side = [[.02, .1], [.4, .105], [.74, .1], [.8, .1], [.84, .135], [.94, .12], [1, 0], [.94, -.12], [.84, -.135], [.8, -.1], [.74, -.1], [.4, -.105], [.02, -.1]];
  kit.on({tone: .74}, () => { const P = skin(kit, (u, v) => { const [q, z] = side[Math.round(u * 12)]; return put(v * Math.PI, q, z); }, 12, 40); kit.line(ring(P, .5), 1); for (const u of [4 / 12, 8 / 12]) kit.line(ring(P, u), .8); kit.line([...column(P, 0)], .7); kit.line([...column(P, 1)], .7); });
  for (const s of [1, -1]) {
    for (let i = 0; i < 27; i++) { const a = (i + .5) / 27 * Math.PI, p = put(a, .905 + (hash(i, 3) - .5) * .03, s * .133); hole(kit, p, [0, 0, s], .022 + hash(i, 1) * .014, .04 + hash(i, 2) * .02, {turn: -Math.PI / 2 - a * (s > 0 ? -1 : 1) + (s > 0 ? Math.PI : 0), sides: 7, ink: .75}); }
    for (let j = 1; j < 9; j++) kit.line(range(41, (_, t) => { const a = t * Math.PI, q = j * .092 + .018 * Math.sin(a * (5 + j) + j * 1.7) + .012 * Math.sin(a * 13 + j); return put(a, Math.min(.78, q), s * .109); }), j % 2 ? .6 : .4);
    for (let k = 1; k < 22; k++) kit.line(range(5, (_, t) => { const a = k / 22 * Math.PI + (t - .5) * .12, q = .36 + t * .42; return put(a, q, s * .109); }), .26);
  }
}
// A ribbed trunk with a broken crown of great pointed lobes, thin shelves round its neck.
function fractus(kit) {
  const flutes = (a) => 1 + .05 * Math.cos(a * 17), tips = [[.2, .84, 1], [1.45, 1.0, 1.12], [2.5, .8, .84], [3.3, .72, 1.0], [4.35, .94, .92], [5.35, .86, 1.14]];
  const lobe = (a) => { let best = 0, high = 1; for (const [c, r, h] of tips) { const d = Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))), k = r * Math.max(0, 1 - (d / .72) ** 1.6); if (k > best) { best = k; high = h; } } return [.42 + .58 * best, high]; };
  kit.on({tone: .6}, () => turned(kit, [[.36, 0], [.28, .16], [.25, .36], [.3, .56]], {rows: 8, sides: 34, wave: flutes, ribs: 17, rib: .4}));
  kit.on({tone: .82}, () => { const P = skin(kit, (u, v) => { const a = v * TAU, [r, h] = lobe(a), q = lerp(.27, lerp(.5, r, u), ease(0, 1, u) * .4 + u * .6) * (1 + .03 * Math.cos(a * 17) * u); return [Math.sin(a) * q, .48 + (.26 * u + .78 * u ** 1.7 * (r - .3)) * h * 1.12 + .05 * u, Math.cos(a) * q]; }, 12, 72, {round: true}); kit.line(ring(P, 1), 1); for (let k = 0; k < 36; k++) kit.line(column(P, k / 36).slice(1), k % 2 ? .24 : .4); });
  for (const [y, r, lean, seed] of [[.3, .46, .07, 2], [.38, .62, -.05, 5], [.46, .56, .08, 8], [.54, .6, -.02, 11]]) kit.on({m: M.chain(M.move((hash(seed) - .5) * .14, y, (hash(seed, 1) - .5) * .14), M.rz(lean)), tone: .54}, () => saucer(kit, r, .045, {seed, foot: .4, ruffle: .12, gills: 0}));
}
// A pitted trunk leaning under a broad flat scalloped cap, more shelves at its neck and foot.
function pellebantus(kit) {
  const spine = [[-.3, 0, 0], [-.29, .14, 0], [-.2, .5, 0], [-.02, .92, 0], [.1, 1.2, 0]]; kit.on({tone: .62}, () => { const P = stalk(kit, way(spine, 12), [.25, .19, .16, .14, .17], {sides: 14, ink: .3}); for (let i = 0; i < 46; i++) { const u = .06 + (i + .5) / 46 * .84, v = (i * .618) % 1, p = on(P, u, v), c = run(spine, u); hole(kit, V.add(p, V.mul(V.norm(V.sub(p, c)), .003)), V.sub(p, c), .018, .03, {sides: 6, ink: .5, tone: .2}); } });
  const cap = (r, high, seed, more, sides = 36) => { const P = skin(kit, (u, v) => { const a = v * TAU, [q, y] = run([[.16, 0], [.42, .34], [.94, .72], [1, .86], [.97, 1], [.6, .84], [0, .62]], u), w = 1 + (.06 * Math.cos(a * 11 + seed) + .07 * Math.sin(a * 2 + seed) + .04 * Math.sin(a * 5 + seed)) * q; return [Math.sin(a) * q * r * w, high * (y + .22 * q * Math.sin(a * 3 + seed)), Math.cos(a) * q * r * w]; }, 12, sides, {round: true}); kit.line(ring(P, .5), 1); kit.line(ring(P, 8 / 12), .6); for (let k = 0; k < more; k++) kit.line(column(P, k / more).slice(1, 7), .35); };
  at(kit, [.14, 1.14, 0], () => cap(.82, .3, 1, 33, 66), {tone: .84}); for (const [x, y, z, r, h, seed, tone] of [[.1, 1.02, .04, .5, .07, 4, .6], [.0, .93, -.02, .36, .06, 7, .7], [-.46, .32, .06, .36, .07, 3, .72], [-.42, .44, .02, .4, .08, 9, .84]]) at(kit, [x, y, z], () => cap(r, h, seed, 0), {tone});
}
// A round fan, more hole than bone, held up on one thick stalk.
function pumice(kit) {
  const R = .66, c = [0, 1.0], put = (x, y, off = 0) => [x, c[1] + y, -.06 + .16 * (x * x + y * y) + off], rings = [[.13, 5], [.25, 9], [.37, 14], [.48, 19]], spots = [[0, 0], ...rings.flatMap(([r, n], j) => range(n, (i) => { const a = (i + j * .5 + (hash(i, j) - .5) * .3) / n * TAU; return [Math.sin(a) * r, Math.cos(a) * r]; }))], bound = range(24, (i) => [Math.sin(i / 24 * TAU) * .6, Math.cos(i / 24 * TAU) * .6]);
  kit.on({tone: .84}, () => {
    cells([...spots, ...bound], .3).slice(0, spots.length).forEach((edge, i) => { if (edge.length < 3) return; const m = [edge.reduce((a, p) => a + p[0], 0) / edge.length, edge.reduce((a, p) => a + p[1], 0) / edge.length], gap = i ? .74 : 0, soft = edge.flatMap((p, k) => { const q = edge[(k + 1) % edge.length]; return [[lerp(p[0], q[0], .3), lerp(p[1], q[1], .3)], [lerp(p[0], q[0], .7), lerp(p[1], q[1], .7)]]; }), inner = soft.map((p) => [lerp(m[0], p[0], gap), lerp(m[1], p[1], gap)]), outer = edge.flatMap((p, k) => { const q = edge[(k + 1) % edge.length]; return [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]]; }); const N = outer.length; for (let k = 0; k < N; k++) { const j = (k + 1) % N; kit.quad(put(...outer[k]), put(...outer[j]), put(...inner[k]), put(...inner[(k + N - 1) % N]), [0, 0, 1]); } if (i) kit.line(inner.map((p) => put(...p, .003)), .8, true); });
    const P = skin(kit, (u, v) => { const a = v * TAU, r = lerp(.5, R, u) * (1 + .025 * Math.cos(a * 34) * u); return put(Math.sin(a) * r, Math.cos(a) * r, .035 * Math.sin(a * 17) * u); }, 3, 68, {round: true}); kit.line(ring(P, 1), 1); for (let k = 0; k < 34; k++) kit.line(column(P, k / 34), .5);
  });
  kit.on({tone: .7}, () => stalk(kit, way([[0, 0, .06], [0, .1, .06], [0, .6, .06], [0, .98, .0]], 10), [.13, .085, .075, .07], {sides: 12, ink: .7}));
}
// A fluted trunk opening into ruffled fans like scallop shells, one behind another.
function spiralis(kit) {
  const flutes = (a) => 1 + .06 * Math.cos(a * 14); kit.on({tone: .7}, () => turned(kit, [[.33, 0], [.25, .12], [.21, .32], [.25, .5]], {rows: 8, sides: 42, wave: flutes, ribs: 14, rib: .5}));
  for (const [face, spread, far, high, up, seed, tone] of [[2.95, 3.5, .9, 1.06, .72, 1, .7], [.2, 4.1, .96, .68, .95, 4, .9], [-1.9, 2.2, .86, .84, .85, 7, .6]]) kit.on({tone}, () => {
    const P = skin(kit, (u, v) => { const s = v * 2 - 1, a = face + s * spread / 2, k = Math.cos(s * 1.4) ** .72, rim = 1 + (.04 * Math.sin(v * 52 + seed) + .03 * Math.sin(v * 21 + seed * 2)) * u ** 2, r = lerp(.17, far * (.5 + .5 * k) * rim, u ** up), y = .4 + high * (.3 + .7 * k) * rim * u ** (1.5 - up * .55) + .02 * u * Math.sin(v * 33 + seed); return [Math.sin(a) * r, y, Math.cos(a) * r]; }, 10, 40);
    kit.line([...column(P, 0), ...ring(P, 1).slice(1), ...column(P, 1).reverse().slice(1)], 1); for (let k = 1; k < 20; k++) kit.line(column(P, k / 20).slice(1), k % 2 ? .24 : .45); for (const u of [.5, .8]) kit.line(ring(P, u), .22);
  });
}

// ---- Recepta: something kept in a cage ------------------------------------------------------------------------------------
// A round pod in a thick rough frame, balls hung behind its windows, standing on roots.
function conditivus(kit) {
  const c = [0, .97, 0], R = .64, dir = (b, a) => [Math.sin(b) * Math.sin(a), Math.sin(b) * Math.cos(a) * 1.04, Math.cos(b)], put = (b, a, r = R) => V.add(c, V.mul(dir(b, a), r)), rough = noise(3, .4, 5), bar = (path, r, seed) => stalk(kit, path, (t) => r * (1 + .2 * rough(t * 4 + seed, seed * 3)), {sides: 8, ink: .65, lines: 3});
  const front = (a) => .86 + .1 * Math.sin(a * 2 + .6) + .05 * Math.sin(a * 3), back = (a) => 2.2 + .1 * Math.sin(a * 2 + 2); kit.on({tone: .24}, () => skin(kit, (u, v) => put(lerp(back(v * TAU), Math.PI, u), v * TAU, R * .92), 5, 22, {round: true}));
  kit.on({tone: .52}, () => { bar(range(33, (_, t) => put(front(t * TAU), t * TAU)), .078, 1); bar(range(29, (_, t) => put(back(t * TAU), t * TAU)), .07, 2); for (const a of [.5, 1.9, 3.2, 4.6]) bar(range(8, (_, t) => { const b = a + .3 * Math.sin(t * 3); return put(lerp(front(b), back(b), t), b); }), .07, a * 5); for (const a of [.9, 2.9]) bar(range(13, (_, t) => put(lerp(2.2, 4.0, t), a)), .05, a); });
  kit.on({kind: 'warm'}, () => { stalk(kit, range(33, (_, t) => put(front(t * TAU) + .02, t * TAU, R * .88)), .03, {sides: 5, ink: 0}); for (const a of [.5, 1.9, 3.2, 4.6]) stalk(kit, range(7, (_, t) => { const b = a + .3 * Math.sin(t * 3); return put(lerp(front(b), back(b), t), b, R * .89); }), .03, {sides: 5, ink: 0}); });
  kit.on({tone: .95}, () => { ball(kit, V.add(c, [-.07, -.08, .02]), .33, {sides: 18, rows: 12}); ball(kit, V.add(c, [.26, .28, .16]), .12, {sides: 12, rows: 8}); ball(kit, V.add(c, [.28, -.22, .24]), .085, {sides: 10, rows: 6}); for (const [a, p] of [[5.4, [-.24, .1, .12]], [2, [.2, -.18, .12]], [.5, [.26, .28, .16]], [4.2, [-.22, -.22, .06]]]) stalk(kit, [put(front(a) + .05, a, R * .9), V.add(c, p)], [.03, .018], {sides: 5}); });
  kit.on({kind: 'warm'}, () => { for (const [a, far, w] of [[.7, .44, .085], [2.6, .4, .07], [4.3, .42, .08]]) stalk(kit, way([[Math.sin(a) * .16, .34, Math.cos(a) * .16], [Math.sin(a) * far * .7, .25, Math.cos(a) * far * .7], [Math.sin(a) * far, .08, Math.cos(a) * far], [Math.sin(a) * far * 1.02, 0, Math.cos(a) * far * 1.02]], 9), [w * .8, w * .75, w * .85, w * 1.6], {sides: 8, ink: .7}); });
}
// A pod all triangles: a thick frame with a dark pane in each.
function deltahedronix(kit) {
  const loop = (n, r, y, off, seed) => range(n, (i) => { const a = (i + off) / n * TAU; return [Math.sin(a) * r * (1 + (hash(i, seed) - .5) * .1), y + (hash(i, seed + 1) - .5) * .08, Math.cos(a) * r * (1 + (hash(i, seed) - .5) * .1)]; }), top = [.04, 1.34, 0], A = loop(5, .7, 1.02, 0, 2), B = loop(5, .78, .5, .5, 5), C = loop(5, .54, .1, .5, 8), faces = [], bars = [];
  for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; faces.push([top, A[i], A[j]], [A[i], B[i], A[j]], [A[j], B[i], B[j]], [B[i], C[i], B[j]], [B[j], C[i], C[j]]); bars.push([top, A[i]], [A[i], A[j]], [A[i], B[i]], [B[i], A[j]], [B[i], B[j]], [C[i], C[j]], [B[i], C[i]]); }
  const mid = [0, .7, 0]; kit.on({tone: .3}, () => { for (const f of faces) { const p = f.map((q) => V.mix(mid, q, .93)), n = V.cross(V.sub(p[1], p[0]), V.sub(p[2], p[0])); kit.triangle(...p, V.dot(n, V.sub(p[0], mid)) < 0 ? V.mul(n, -1) : n); } });
  kit.on({tone: .86}, () => { for (const [a, b] of bars) stalk(kit, [a, V.mix(a, b, .25), V.mix(a, b, .75), b], [.125, .088, .088, .125], {sides: 6, ink: .8}); for (const p of [top, ...A, ...B]) ball(kit, p, .122, {sides: 9, rows: 6}); }); kit.on({kind: 'warm'}, () => { for (const f of faces) { const m = V.mul(V.add(V.add(f[0], f[1]), f[2]), 1 / 3), p = f.map((q) => V.mix(mid, V.mix(m, q, .34), .945)), n = V.sub(m, mid); if (m[1] > .5) kit.triangle(...p, n); } }); kit.on({tone: .7}, () => stalk(kit, [V.sub(top, [0, .06, 0]), V.add(top, [0, .1, 0]), V.add(top, [.01, .24, 0])], [.14, .1, .085], {sides: 8, ink: .7, ribs: 1}));
}
// An egg woven of bands, paler toward its foot, something white kept in it.
function umbrux(kit) {
  const c = [0, .82, 0], egg = (d) => { const n = V.norm(d); return [c[0] + n[0] * .58 * (1 - .12 * n[1]), c[1] + n[1] * .82, c[2] + n[2] * .58 * (1 - .12 * n[1])]; };
  const band = (tip, turn, wide, {r = 1, wave = .1, off = 0, lines = 0} = {}) => { const axis = [Math.sin(tip) * Math.sin(turn), Math.cos(tip), Math.sin(tip) * Math.cos(turn)], x = V.norm(V.cross(Math.abs(axis[1]) > .99 ? [1, 0, 0] : [0, 1, 0], axis)), y = V.cross(axis, x), P = skin(kit, (u, v) => { const a = u * TAU, high = off + (v - .5) * wide + wave * Math.sin(a * 2 + turn * 3), p = egg(V.add(V.add(V.mul(x, Math.cos(a)), V.mul(y, Math.sin(a))), V.mul(axis, high))); return V.add(c, V.mul(V.sub(p, c), r)); }, 34, 2); kit.line(column(P, 0), .95); kit.line(column(P, 1), .95); if (lines) kit.line(column(P, .5), .4); };
  kit.on({tone: .84}, () => { band(.42, .3, .26, {r: 1.02, wave: .12, off: .06, lines: 1}); band(.5, 2.5, .22, {wave: .14, off: .3}); band(.62, 4.4, .24, {r: 1.01, wave: .1, off: -.06, lines: 1}); for (const [tip, turn, off] of [[1.25, .4, 0], [1.3, 1.5, .1], [1.2, 2.6, -.08]]) band(tip, turn, .13, {r: .985, wave: .07, off}); });
  kit.on({kind: 'lit'}, () => { for (const [tip, turn, wide, off] of [[.16, 1, .17, -.62], [.2, 3.4, .15, -1.05], [.12, 5, .13, -1.7]]) band(tip, turn, wide, {r: 1.0, wave: .07, off}); for (const a of [.5, 2.6, 4.7]) ball(kit, V.add(c, [Math.sin(a) * .13, .02, Math.cos(a) * .13]), [.15, .44, .15], {sides: 9, rows: 8}); });
  kit.on({tone: .1}, () => ball(kit, c, [.15, .46, .15], {sides: 8, rows: 7}));
}

// ---- Stratum: mats and mounds ---------------------------------------------------------------------------------------------
const domed = (d, wide) => Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, d / wide)) ** 2));
// A low patch split into plates, pale seams between them.
function tectonicas(kit) {
  const edge = (a) => .8 + .13 * Math.sin(a * 3 + .6) + .08 * Math.sin(a * 5 + 2) + .06 * Math.cos(a * 2 + .4), inside = (x, z) => edge(Math.atan2(x, z)) - Math.hypot(x, z), roll = noise(2, .9), high = (d, x, z) => .27 * domed(d, .7) * (1 + .14 * roll(x, z)) + .02, tall = (x, z) => { const d = inside(x, z); return d > 0 ? high(d, x, z) : 0; };
  kit.on({kind: 'lit'}, () => land(kit, inside, high, {wide: 1.04, step: .07, ink: 1})); const spots = darts(() => .185, (x, z) => inside(x, z) > .04, {seed: 3, tries: 5000});
  cells([...spots, ...mirrored(spots, inside, .2)], .42).slice(0, spots.length).forEach((shape, i) => kit.on({tone: .44 + hash(i, 4) * .46}, () => cobble(kit, fitted(shape, spots[i], inside, .004), .035, tall, {gap: .1, flat: .72, ink: .8})));
}
// Long lobed mats, ridged all over like blown sand.
function paleas(kit) {
  const body = [[-.46, .0, .5, .22, .25], [.4, -.04, .56, .2, .23], [-.02, .02, .4, .22, .27], [-.36, .2, .3, .16, .2], [.3, .27, .26, .15, .2], [.42, -.26, .26, .12, .17]], at = (x, z, [cx, cz, rx, rz]) => Math.hypot((x - cx) / rx, (z - cz) / rz), inside = (x, z) => joined(body.map((b) => (1 - at(x, z, b)) * b[3]), .06), tops = (x, z) => joined(body.map((b) => b[4] * Math.sqrt(Math.max(0, 1 - Math.min(1, at(x, z, b)) ** 2.4))), .06), wander = noise(5, .42), high = (d, x, z) => Math.max(.012, tops(x, z)), tall = (x, z) => { const d = inside(x, z); return d > 0 ? high(d, x, z) : 0; };
  kit.on({tone: .6}, () => land(kit, inside, high, {wide: 1.0, deep: .5, step: .036})); etched(kit, (x, z) => Math.sin((z + .12 * x + .018 * wander(x, z) + .011 * Math.sin(x * 15 + z * 5)) * TAU / .13), [-.25, .25], tall, {wide: 1.0, deep: .5, step: .026, keep: (x, z) => inside(x, z) > .006, ink: .9});
}
// Domes in the middle of a great web of a skirt, drawn out to points.
function araneamus(kit) {
  const spoke = (a) => Math.abs(Math.cos(a * 3 + .3)), arm = (a) => .56 + .42 * spoke(a) ** 2.6 * (1 + .1 * Math.sin(a * 2 + 1)), inside = (x, z) => arm(Math.atan2(x, z)) - Math.hypot(x, z), domes = [[0, .02, .27, .38], [-.27, .13, .2, .25], [.25, .15, .2, .24], [.12, -.24, .2, .27], [-.18, -.2, .17, .23]], rough = noise(8, .2), tops = (x, z) => joined(domes.map(([cx, cz, r, h]) => { const q = Math.hypot(x - cx, z - cz) / r; return q < 1 ? h * (.42 + .58 * Math.sqrt(1 - q * q)) : h * .42 * Math.exp(-(q - 1) * 1.5); }), .04);
  const high = (d, x, z) => { const a = Math.atan2(x, z), q = Math.hypot(x, z); return (tops(x, z) + .11 * spoke(a) ** 5 * ease(.25, .5, q) * (1.1 - q * .8)) * Math.min(1, .2 + d * 6) * (1 + .06 * rough(x, z)); }, tall = (x, z) => { const d = inside(x, z); return d > 0 ? high(d, x, z) : 0; }, lie = (q, a) => { const x = Math.sin(a) * q, z = Math.cos(a) * q; return [x, tall(x, z) + .006, z]; };
  kit.on({tone: .62}, () => land(kit, inside, high, {wide: 1.04, step: .05})); for (const [cx, cz, r, h] of domes) kit.on({tone: .84}, () => ball(kit, [cx, h * .6, cz], [r * .86, h * .56, r * .86], {sides: 16, rows: 8, ink: 0})); for (let k = 0; k < 6; k++) { const a = (k * Math.PI - .3) / 3; kit.line(range(12, (_, t) => lie(lerp(.3, arm(a) * .97, t), a)), .95); kit.line(range(8, (_, t) => lie(lerp(.36, arm(a + Math.PI / 6) * .95, t), a + Math.PI / 6)), .4); for (const t of [.28, .46, .64, .82]) kit.line(range(13, (_, s) => { const b = ((k + s) * Math.PI - .3) / 3; return lie(.3 + (arm(b) - .3) * t, b); }), .5); }
}
// A fat slug of a thing, twisted like rope.
function limaxus(kit) {
  const spine = [[-.86, 0, .5], [-.72, 0, .1], [-.34, 0, -.2], [.1, 0, -.28], [.52, 0, -.4], [.88, 0, -.16]], turns = 3.6, slant = .85, R = (t) => .235 * Math.sqrt(Math.max(0, 1 - Math.abs(t * 2 - 1) ** 3.4)) * (1 - .14 * t), twist = (u, v) => { const f = u * turns + (v > .5 ? v - 1 : v) * slant; return 1 - .34 * Math.exp(-(((f - Math.round(f)) * 6.5) ** 2)); };
  const spot = (u, v, more = 0) => { const a = v * TAU, c = run(spine, u), t = V.norm(V.sub(run(spine, Math.min(1, u + .02)), run(spine, Math.max(0, u - .02)))), r = R(u) * twist(u, v) + more, s = Math.sin(a) * r * 1.1; return [c[0] + t[2] * s, Math.max(0, R(u) * .62 + Math.cos(a) * r), c[2] - t[0] * s]; };
  kit.on({tone: .78}, () => skin(kit, (u, v) => spot(u, v), 70, 20, {round: true})); for (let k = 0; k < 5; k++) kit.line(range(21, (_, t) => [(k - (t - .5) * .7 * slant) / turns, (t - .5) * .7]).filter(([u]) => u > .03 && u < .97).map(([u, v]) => spot(u, (v + 1) % 1, .004)), 1);
  for (const v of [-.31, .31]) kit.line(range(46, (_, t) => spot(t, (v + 1) % 1, .004)), .9); for (const v of [-.19, -.07, .06, .18]) for (let i = 0; i < 8; i++) kit.line(range(6, (_, t) => { const w = v + .03 * Math.sin(i * 3 + t * 5); return spot((i + .22 + t * .6) / 8, (w + 1) % 1, .004); }), .45);
}
// Plump pods lying about, some joined at a corner, slits along their backs.
function cucumisis(kit) {
  const pods = [[[-.74, .5], [-.26, .64], .15, .26], [[-.76, .42], [-.84, 0], .13, .22], [[.12, .32], [.36, .78], .145, .25], [[.1, .26], [-.1, .06], .11, .17], [[-.52, -.34], [0, -.5], .155, .27], [[.14, -.54], [.56, -.62], .12, .21], [[.5, .04], [.88, -.12], .135, .23], [[-.3, .22], [-.36, .25], .07, .1], [[.56, .46], [.64, .42], .07, .1], [[.28, -.22], [.36, -.2], .065, .09], [[-.9, -.32], [-.84, -.38], .07, .1]];
  const at = (x, z, [a, b, r]) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = held(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) / (r * (.74 + .28 * hump(t, .7))); }, inside = (x, z) => joined(pods.map((p) => (1 - at(x, z, p)) * p[2]), .045), high = (d, x, z) => Math.max(.012, joined(pods.map((p) => p[3] * Math.sqrt(Math.max(0, 1 - Math.min(1, at(x, z, p)) ** 2))), .03)), tall = (x, z) => { const d = inside(x, z); return d > 0 ? high(d, x, z) : 0; };
  kit.on({tone: .82}, () => land(kit, inside, high, {wide: 1.02, deep: .96, step: .036}));
  pods.forEach(([a, b, r], i) => { const dx = b[0] - a[0], dz = b[1] - a[1], long = Math.hypot(dx, dz); if (long < .2) return; for (let j = 0; j < 9; j++) { const t = (Math.floor(j / 3) + .5 + (j % 3) * .24) / 3.5, s = (j % 3 - 1) * .5 * r + (hash(i, j) - .5) * .04, x = lerp(a[0], b[0], t) + dz / long * s, z = lerp(a[1], b[1], t) - dx / long * s, e = .012, up = [tall(x - e, z) - tall(x + e, z), 2 * e, tall(x, z - e) - tall(x, z + e)]; hole(kit, [x, tall(x, z) + .004, z], up, .011, .04 + hash(j, i) * .022, {along: [dx, 0, dz], sides: 8, ink: .85, tone: .16}); } });
}
// Great domes run together, cobbled here and bare there.
function excutitus(kit) {
  const domes = [[-.48, .36, .43, .4], [.45, .41, .44, .37], [0, .02, .5, .47], [-.54, -.26, .36, .35], [.1, -.5, .38, .37], [.6, -.2, .33, .34], [-.2, -.6, .27, .28]], inside = (x, z) => joined(domes.map(([cx, cz, r]) => disc(x, z, cx, cz, r)), .06), tops = (x, z) => joined(domes.map(([cx, cz, r, h]) => h * domed(Math.max(0, disc(x, z, cx, cz, r)), r)), .07), high = (d, x, z) => Math.max(.02, tops(x, z)), tall = (x, z) => { const d = inside(x, z); return d > 0 ? high(d, x, z) : 0; }, where = noise(7, .85);
  kit.on({tone: .62}, () => land(kit, inside, high, {wide: 1.02, step: .062})); etched(kit, where, [-.1], tall, {wide: 1.02, step: .05, keep: (x, z) => inside(x, z) > .01, ink: .95});
  scatter(.078, (x, z) => inside(x, z) > .04 && where(x, z) > .0, {seed: 4, loose: .6, reach: 1.02}).forEach(([x, z], i) => { const e = .01, up = [tall(x - e, z) - tall(x + e, z), 2 * e, tall(x, z - e) - tall(x, z + e)], r = .026 + hash(i, 5) * .018; stand(kit, [x, tall(x, z), z], up, () => { const ringed = range(7, (k) => [Math.sin(k / 7 * TAU) * r, .002, Math.cos(k / 7 * TAU) * r]); ringed.forEach((p, k) => { const q = ringed[(k + 1) % 7]; kit.triangle(p, q, [0, r * .46, 0], [p[0], r * .8, p[2]], [q[0], r * .8, q[2]], [0, 1, 0]); }); kit.line(ringed, .42, true); }, {tone: .94}); });
}
// Domes in terraces, ring over ring, joined by low saddles.
function laminamus(kit) {
  const domes = [[-.52, .22, .42, .3, 1], [-.02, -.42, .4, .31, 4], [.6, -.3, .37, .26, 7], [.42, .42, .48, .34, 10]], inside = (x, z) => joined([...domes.map(([cx, cz, r]) => disc(x, z, cx, cz, r * .98)), disc(x, z, .02, .06, .3), disc(x, z, -.06, .56, .13)], .12), high = (d) => .075 * (1 - Math.exp(-d * 12)) + .004;
  kit.on({tone: .6}, () => land(kit, inside, high, {wide: 1.0, deep: .95, step: .06}));
  for (const [cx, cz, r, h, seed] of domes) at(kit, [cx, 0, cz], () => { const steps = 5, n = noise(seed, 1.4, 4), shape = [[1, 0], ...range(steps, (j) => { const a = 1 - j / steps, y = (j + 1) / steps; return [[a * .985, y - .035 - .1 / steps], [a * .93, y - .01], [a - .125, y + .015]]; }).flat(), [.09, 1.03], [.085, 1.12], [0, 1.16]].map(([a, b]) => [a * r, b * h]), P = skin(kit, (u, v) => { const a = v * TAU, i = Math.round(u * (shape.length - 1)), w = 1 + .05 * n(Math.sin(a) + i * .05, Math.cos(a)); return [Math.sin(a) * shape[i][0] * w, shape[i][1], Math.cos(a) * shape[i][0] * w]; }, shape.length - 1, 30, {round: true}); for (let j = 0; j < steps; j++) { kit.line(P[1 + j * 3 + 1], .9); kit.line(P[1 + j * 3 + 2], .35); } kit.line(P[shape.length - 2], .8); }, {tone: .8});
  at(kit, [-.06, 0, .56], () => turned(kit, [[.13, .02], [.12, .07], [.08, .1], [.07, .13], [0, .15]], {rows: 8, sides: 14, rings: [[.25, .8], [.6, .7]]}), {tone: .8});
}
// Smooth rings run together, a hole sunk in each.
function frigus(kit) {
  const loops = [[.26, -.06, .38, .28, .3], [-.52, .2, .24, .165, .2]], part = (x, z) => loops.map(([cx, cz, r, w]) => w - Math.abs(Math.hypot(x - cx, (z - cz) * 1.06) - r * (1 + .07 * Math.sin(Math.atan2(x - cx, z - cz) * 2 + 1)))), inside = (x, z) => joined(part(x, z), .09), high = (d, x, z) => Math.max(.015, joined(part(x, z).map((q, i) => loops[i][4] * domed(Math.max(0, q), loops[i][3])), .05)), tall = (x, z) => { const d = inside(x, z); return d > 0 ? high(d, x, z) : 0; }, wrinkle = noise(6, .34);
  kit.on({tone: .8}, () => land(kit, inside, high, {wide: 1, deep: .8, step: .042})); etched(kit, (x, z) => inside(x, z) + .012 * wrinkle(x, z), [.035, .075, .115, .155, .195, .235], tall, {wide: 1, deep: .8, step: .04, keep: (x, z) => inside(x, z) > .015, ink: .55});
}

// ---- Tubus: pipes ---------------------------------------------------------------------------------------------------------
// A stand of bamboo, cut off at every height, small purple blades at some of the joints.
function cavas(kit) {
  for (const [x, z, h, r, lx, lz] of [[-.06, .02, 1.66, .062, .05, 0], [-.24, .1, 1.5, .058, .04, .02], [.14, -.04, 1.42, .056, .06, -.02], [-.36, -.06, .98, .05, -.02, 0], [.3, .08, 1.12, .052, .03, .02], [.04, .2, .86, .05, 0, .03], [-.14, -.22, 1.24, .052, 0, -.03], [.42, -.1, .62, .046, .03, 0], [.2, .26, .5, .046, .02, .02], [-.46, .16, .44, .046, -.03, .02], [-.02, .36, .3, .046, 0, .03]]) {
    const path = [[x, 0, z], [x + lx * h, h, z + lz * h]], n = Math.max(1, Math.round(h / .27)); kit.on({tone: .58 + hash(h * 9) * .2}, () => pipe(kit, path, [r * 1.12, r * .72], n, {narrow: .1, grain: 2}));
    kit.on({kind: 'warm'}, () => { for (let i = 1; i < n; i++) if (hash(i, h * 7) > .42) { const c = V.mix(...path, i / n), a = hash(i, h * 5) * TAU; at(kit, c, () => around(kit, 3, .04, (j) => leaf(kit, [[0, 0, 0], [0, .06, .03], [0, .13 + j * .02, .045]], [.022, .03, 0], {cols: 2, vein: 0, ink: .5}), {loose: .4, seed: i, turn: -.6}), {turn: a}); } });
  }
}
// Thin jointed columns a little out of true, a star of long leaves on top of each.
function compagibus(kit) {
  for (const [x, z, h, r, crown, s] of [[.1, 0, 1.52, .062, 1, 1], [-.28, .12, 1.12, .054, .86, 4], [.4, -.14, .82, .046, .7, 7], [-.06, .3, .56, .048, 0, 9], [-.5, -.1, .4, .046, 0, 12], [.3, .26, .2, .046, 0, 14]]) {
    const path = range(6, (_, t) => [x + Math.sin(t * 7 + s) * .022 + t * .02 * (s % 3), h * t, z + Math.cos(t * 6 + s) * .018]), P = pipe(kit, path, [r * 1.15, r * .9, r * .86], Math.max(1, Math.round(h / .3)), {open: !crown, bump: .2, lines: 1}); for (let k = 0; k < 6; k++) for (let i = 0; i < Math.round(h / .075); i++) { const t = (i + .3) / Math.round(h / .075), v = (k + (i % 2) * .5) / 6; kit.line([on(P, t, v), on(P, t + .36 / Math.round(h / .075), v)], .6); }
    if (crown) at(kit, path[5], () => { for (const [n, far, up, drop, seed] of [[7, .36, .12, .16, 2], [5, .2, .16, .04, 5]]) around(kit, n, .01, (i, k) => leaf(kit, arch(far * crown * (.85 + k * .3), up * crown, drop * crown, 6, .6), [.03, .075, .085, .06, 0], {cols: 2, cup: .3, vein: .5}), {seed, loose: .3}); }, {tone: .6});
  }
}
// Straight stems banded close, pale frills at each joint, a tuft of short leaves on the top.
function conifer(kit) {
  for (const [x, z, h, r] of [[-.12, .02, 1.5, .062], [.16, -.08, 1.26, .057], [-.4, -.02, 1.02, .053], [.42, .06, 1.18, .055], [.04, .28, .8, .052], [-.2, -.32, 1.14, .052], [.28, .34, .52, .048], [-.36, .3, .46, .048]]) {
    const n = Math.max(1, Math.round(h / .3)), path = way([[x, 0, z], [x * 1.1, h, z * 1.1]], n * 4 + 1); kit.on({tone: .56}, () => stalk(kit, path, [r, r * .84], {sides: 9, ink: .7}).forEach((ringed, i) => { if (i) kit.line(ringed, .5); }));
    kit.on({kind: 'lit'}, () => { for (let i = 1; i < n; i++) at(kit, path[i * 4], () => { const P = turned(kit, [[r * .9, .035], [r * 1.5, .012], [r * 1.36, -.05]], {rows: 2, sides: 12, wave: (a) => 1 + .1 * Math.cos(a * 6)}); kit.line(ring(P, 1), .6); }); });
    at(kit, path[path.length - 1], () => { for (const [m, far, up, drop, seed] of [[9, .16, .05, .1, 2], [6, .12, .1, .03, 5]]) around(kit, m, .012, () => leaf(kit, arch(far, up, drop, 4, .6), [.03, .06, .05, .008], {cols: 2, cup: .4, vein: 0, ink: .85}), {seed, loose: .2}); }, {tone: .74});
  }
}
// Columns of stacked drums, a pale cuff on each, leaves and berries round the upper ones.
function rosarium(kit) {
  for (const [x, z, h, r, s] of [[.02, 0, 1.6, .135, 1], [-.34, .12, .94, .115, 2], [.36, .14, .78, .125, 3], [-.1, .42, .34, .12, 4], [.5, -.26, .24, .12, 5], [-.5, -.22, .46, .1, 6]]) {
    const n = Math.max(1, Math.round(h / .2)); let y = 0;
    for (let i = 0; i < n; i++) { const t = i / Math.max(6, n), w = r * (1 - t * .42), tall = h / n * (1.16 - .32 * (i / Math.max(1, n - 1))) ; at(kit, [x, y, z], () => { kit.on({tone: .56}, () => turned(kit, [[w * .9, 0], [w * 1.06, tall * .4], [w * 1.0, tall * .72], [w * .9, tall * .98]], {rows: 5, sides: 14, ribs: 7, rib: .5})); kit.on({kind: 'lit'}, () => { const P = turned(kit, [[w * 1.04, tall * .66], [w * 1.05, tall * .84], [w * .86, tall * 1.0]], {rows: 2, sides: 14, wave: (a) => 1 + .03 * Math.cos(a * 7)}); kit.line(ring(P, 0).map((p, k) => [p[0] * 1.01, p[1] - (k % 2) * tall * .07, p[2] * 1.01]), .9); }); if (i === n - 1) hole(kit, [0, tall * 1.0, 0], [0, 1, 0], w * .72, w * .72, {sides: 10, ink: .9}); if (i >= 3) { kit.on({tone: .8}, () => around(kit, 6, w * .96, () => leaf(kit, [[0, tall * .62, 0], [0, tall * .7, .05], [0, tall * .58, .085]], [.03, .04, 0], {cols: 2, vein: 0, ink: .7}), {seed: i, loose: .3})); kit.on({kind: 'warm'}, () => around(kit, 5, w * 1.06, () => ball(kit, [0, tall * .42, 0], .022, {sides: 6, rows: 4}), {seed: i + 9, loose: .3})); } }); y += tall; }
  }
}
// A candelabra: one tall stem, others curving up round it, ending in buds, cut ends and flames.
function sororibus(kit) {
  const tip = (p, up, kind, r) => stand(kit, p, up, () => { if (kind === 1) turned(kit, [[r * .9, -.01], [r * 1.35, .05], [r * .9, .12], [0, .2]], {rows: 6, sides: 9, ribs: 3, rib: .6}); if (kind === 2) { kit.on({kind: 'warm'}, () => { for (const [n, lean, h] of [[7, .5, .16], [5, .16, .2]]) around(kit, n, .012, () => leaf(kit, [[0, 0, 0], [0, h * .5, .012], [0, h, 0]], [.02, .034, 0], {cols: 2, vein: 0, ink: .5}), {lean, seed: n}); }); around(kit, 6, r * .8, () => leaf(kit, [[0, 0, 0], [0, .012, .06], [0, -.07, .1]], [.03, .045, 0], {cols: 2, vein: 0, ink: .8}), {seed: 4}); } });
  kit.on({tone: .66}, () => {
    const trunk = [[0, 0, 0], [.01, .7, 0], [.03, 1.42, 0]]; pipe(kit, trunk, [.085, .07, .062], 5, {open: false}); tip([.03, 1.41, 0], [0, 1, 0], 2, .07);
    for (const [a, far, high, r, kind, joints] of [[1.5, .62, 1.02, .062, 1, 4], [-1.5, .56, 1.08, .064, 0, 4], [.7, .42, .74, .052, 2, 3], [2.4, .46, .86, .052, 2, 3], [-.6, .44, .66, .05, 1, 3], [-2.3, .5, .78, .05, 2, 3], [.1, .3, .46, .052, 0, 2], [3.2, .36, .56, .05, 1, 2], [1.1, .24, .34, .05, 0, 2]]) { const s = [Math.sin(a), 0, Math.cos(a)], put = (q, y) => [s[0] * q, y, s[2] * q], path = [put(.04, 0), put(far * .5, high * .2), put(far * .88, high * .58), put(far, high)]; pipe(kit, path, [r * .8, r, r * .9], joints, {open: kind === 0, lines: 1}); tip(put(far, high), V.sub(path[3], path[2]), kind, r * .9); }
  });
}

// ---- Bacterium: films on the rock, told apart by their patterns -----------------------------------------------------------
const ragged = (seed, r, {n = 5, by = .1, fine = .03} = {}) => { const w = noise(seed, 1.5, 5), f = noise(seed + 3, .3, 5); return (x, z) => { const d = Math.hypot(x, z) || 1e-6, a = Math.atan2(x, z); return r * (1 + by * Math.sin(a * n + seed) + by * .9 * w(x / d, z / d) + fine * f(x / d, z / d)) - d; }; };
const within = (inside, off = .02) => ({keep: (x, z) => inside(x, z) > off});
// Lines like a map's contours, nested and pinched.
function acies(kit) {
  const inside = ragged(4, .86, {n: 4, by: .07, fine: .05}), tall = film(kit, inside, {tone: .26}), a = noise(2, .8), b = noise(7, .62), c = noise(11, .62), f = (x, z) => a(x + .17 * b(x, z), z * 1.1 + .17 * c(x, z)); etched(kit, f, range(10, (i) => -1.53 + i * .34), tall, {...within(inside), wide: 1.02, step: .037, ink: .85});
}
// A maze, close in the middle and wide at the scalloped rim.
function alcyoneum(kit) {
  const inside = ragged(9, .86, {n: 5, by: .08, fine: .05}), tall = film(kit, inside, {tone: .3, high: .04}), path = labyrinth(5, .135, {reach: 1.25}), f = (x, z) => { const k = 1.26 - .42 * Math.hypot(x, z); return path(x * k, z * k); };
  kit.on({tone: .84}, () => land(kit, (x, z) => Math.min(inside(x, z) - .03, (f(x, z) + .12) * .06), (d, x, z) => tall(x, z) + Math.min(.026, d * 1.1), {wide: .98, step: .032, ink: .62}));
}
// Roses of ruffled rings wound in on themselves, three great ones and small ones crowded round.
function aurasus(kit) {
  const roses = [[-.4, .38, .46, 5, 1], [.34, -.34, .5, 5, 2], [-.44, -.46, .37, 4, 3], [.54, .34, .26, 3, 4], [.12, .28, .16, 2, 5], [.28, .62, .18, 2, 6], [.0, .72, .15, 2, 7], [.76, .04, .13, 2, 8], [.74, .56, .13, 2, 9], [-.06, -.76, .15, 2, 10], [-.02, .02, .13, 2, 11], [-.84, -.04, .12, 2, 12], [.72, -.62, .13, 2, 13]], inside = (x, z) => joined(roses.map(([cx, cz, r]) => disc(x, z, cx, cz, r)), .05); film(kit, inside, {tone: .26, high: .03, step: .065});
  for (const [cx, cz, r, n, s] of roses) {
    const w = noise(s, 1.1, 5), steps = n * (r > .3 ? 26 : r > .2 ? 20 : 15), P = skin(kit, (u, v) => { const a = u * n * TAU + s, q = (1 - u) ** .9, wob = 1 + (.11 * w(Math.sin(a) * 1.3 + u * n * .5, Math.cos(a) * 1.3) + .035 * Math.sin(a * 7 + s)) * Math.min(1, q * 2), k = r * .97 * q * wob * (1 - v * .16 / n) + .01, y = .028 + .075 * (1 - q) * Math.sqrt(r) + v * .085 * Math.sqrt(r) * (1 + .3 * Math.sin(a * 5 + s)); return [cx + Math.sin(a) * k, y, cz + Math.cos(a) * k]; }, steps, 1); kit.line(column(P, 1), .95); kit.line(column(P, 0), .35);
  }
}
// Cracked ground: big cells at the edge, two islands of fine ones in the middle.
function bullaris(kit) {
  const inside = ragged(5, .85, {n: 7, by: .06, fine: .07}), islands = (x, z) => Math.max(disc(x, z, -.34, .16, .25), disc(x, z, .22, -.1, .33)), tall = film(kit, inside, {tone: .2, high: .05, ink: 0}), spots = darts((x, z) => islands(x, z) > 0 ? .074 : lerp(.165, .108, ease(.04, .4, -islands(x, z))), (x, z) => inside(x, z) > .03, {seed: 4, tries: 6500});
  cells([...spots, ...mirrored(spots, inside, .16)], .3).slice(0, spots.length).forEach((shape, i) => { const fine = islands(...spots[i]) > 0, edge = fitted(shape, spots[i], inside, -.02); if (fine) { const c = spots[i], p = edge.map(([x, z]) => { const a = lerp(c[0], x, .84), b = lerp(c[1], z, .84); return [a, tall(a, b) + .02, b]; }); kit.on({tone: .95}, () => { for (let k = 1; k < p.length - 1; k++) kit.triangle(p[0], p[k], p[k + 1], [0, 1, 0]); }); kit.line(p, .5, true); } else kit.on({tone: .56 + hash(i, 3) * .18}, () => cobble(kit, edge, .03, tall, {gap: .15, ink: .75, flat: .7})); });
}
// Oval pads spread like a fan, lit spots all over each.
function cerbrus(kit) {
  const spots = [...range(5, (i) => { const a = (i + .2) / 5 * TAU; return [Math.sin(a) * .24, Math.cos(a) * .24]; }), ...range(13, (i) => { const a = (i + hash(i, 2) * .3) / 13 * TAU, q = .66 + (i % 2) * .05; return [Math.sin(a) * q, Math.cos(a) * q]; })], rim = range(13, (i) => { const a = (i + hash(i, 2) * .3) / 13 * TAU, q = 1.2 + hash(i, 7) * .12; return [Math.sin(a) * q, Math.cos(a) * q]; }), wob = noise(3, .3);
  const pads = cells([...spots, ...rim], .8).slice(0, spots.length).map((edge, i) => { const [cx, cz] = spots[i]; return edge.flatMap((p, k) => { const q = edge[(k + 1) % edge.length]; return [.12, .37, .63, .88].map((t) => { const x = lerp(p[0], q[0], t), z = lerp(p[1], q[1], t), m = .93 + .07 * wob(x, z); return [lerp(cx, x, m), lerp(cz, z, m)]; }); }); }), flat = () => 0;
  pads.forEach((edge) => kit.on({tone: .44}, () => cobble(kit, edge, .06, flat, {gap: .1, flat: .86, ink: .95})));
  const on = (x, z) => pads.some((edge, i) => { const [cx, cz] = spots[i], shrunk = edge.map((p) => [lerp(cx, p[0], .74), lerp(cz, p[1], .74)]); let hit = false; for (let k = 0, j = shrunk.length - 1; k < shrunk.length; j = k++) { const [a, b] = [shrunk[k], shrunk[j]]; if (a[1] > z !== b[1] > z && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit; } return hit; });
  kit.on({kind: 'lit'}, () => darts((x, z) => .062 + .075 * hash(Math.round(x * 17), Math.round(z * 17)) ** 1.6, on, {seed: 6, tries: 3200}).forEach(([x, z, d], i) => { const r = d * .36, far = Math.hypot(x, z) || 1, u = [x / far, z / far], p = range(7, (k) => { const a = k / 7 * TAU, s = Math.sin(a) * r, t = Math.cos(a) * r * (1.15 + hash(i, 2) * .5); return [x + u[0] * t - u[1] * s, .061, z + u[1] * t + u[0] * s]; }); for (let k = 1; k < 6; k++) kit.triangle(p[0], p[k], p[k + 1], [0, 1, 0]); kit.line(p, .85, true); }));
}
// A pale stain with a ragged hem, black with specks in the middle.
function informem(kit) {
  const inside = ragged(7, .88, {n: 9, by: .035, fine: .07}), tall = film(kit, inside, {tone: .8, high: .06}), blot = noise(4, .26), core = (x, z) => .6 + .1 * blot(x * .6, z * .6) - Math.hypot(x, z); etched(kit, inside, [.07], tall, {wide: 1.02, step: .06, ink: .35});
  kit.on({tone: .04}, () => scatter(.06, (x, z) => core(x, z) > 0 && blot(x, z) > -.35 - core(x, z) * .8, {seed: 8, loose: .8, reach: .8}).forEach(([x, z], i) => { const r = .022 + hash(i, 2) * .02, turn = hash(i, 4) * TAU, p = range(5, (k) => { const a = k / 5 * TAU + turn, q = r * (.6 + hash(i, k + 5) * .9), X = x + Math.sin(a) * q, Z = z + Math.cos(a) * q; return [X, tall(X, Z) + .006, Z]; }); for (let k = 1; k < 4; k++) kit.triangle(p[0], p[k], p[k + 1], [0, 1, 0]); if (i % 4 === 0) kit.line(p, .5, true); }));
}
// A round disc, veins running from its eye to a banded rim.
function nebulus(kit) {
  const P = turned(kit, [[.97, 0], [.97, .06], [.9, .075], [.86, .045], [.6, .07], [.3, .095], [.13, .11], [.07, .05], [0, .04]], {rows: 16, sides: 46, wave: (a) => 1 + .012 * Math.cos(a * 17) + .02 * Math.sin(a * 2 + 1), rings: [[2 / 16, 1], [6 / 16, .8], [12 / 16, .9]]}); kit.line(ring(P, 0), 1); kit.on({tone: .1}, () => hole(kit, [0, .075, 0], [0, 1, 0], .085, .085, {sides: 14, ink: .9}));
  for (let k = 0; k < 30; k++) { const v = (k + (hash(k, 1) - .5) * .5) / 30, bow = (t) => .008 * Math.sin(t * 7 + k * 2) * t, put = (t, more = 0) => on(P, .74 - t * .35, ((v + bow(t) + more) % 1 + 1) % 1), line = (from, more, ink) => kit.line(range(8, (_, q) => { const t = lerp(from, 1, q); return put(t, more * (t - from)); }), ink); line(0, 0, .85); const from = .3 + hash(k, 2) * .4; line(from, .022, .6); line(from + .1, -.022, .6); }
}
// Veins spreading from one root like a river's, running together and apart again: heavy where the most of them meet.
function omentum(kit) {
  const root = [-.98, .38], axis = -.33, put = ([u, w]) => { const a = axis + w * 1.05, s = u * 2.15; return [root[0] + Math.cos(a) * s, root[1] + Math.sin(a) * s]; }, delta = (u, w) => Math.min(u - .13, .89 - .55 * w * w - u, .1 + .35 * ease(.06, .42, u) + .02 * Math.sin(u * 17 + w * 5) - Math.abs(w)), spots = darts((u) => lerp(.075, .056, ease(.2, .6, u)), (u, w) => delta(u, w) > -.02, {seed: 8, tries: 9000}), lines = borders(cells(spots, .2)).filter(([p, q]) => delta((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) > .014), points = [], name = (p) => { const k = points.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < .006); return k < 0 ? points.push(p) - 1 : k; }, ways = lines.map(([p, q]) => [name(p), name(q)]), at = points.map(put), long = ([a, c]) => Math.hypot(at[a][0] - at[c][0], at[a][1] - at[c][1]);
  const start = at.reduce((best, p, i) => Math.hypot(p[0] - root[0], p[1] - root[1]) < Math.hypot(at[best][0] - root[0], at[best][1] - root[1]) ? i : best, 0), far = points.map(() => 99), up = points.map(() => -1), left = new Set(points.keys()); far[start] = 0;
  while (left.size) { let next = -1; for (const i of left) if (next < 0 || far[i] < far[next]) next = i; left.delete(next); for (const way of ways) { const to = way[0] === next ? way[1] : way[1] === next ? way[0] : -1, d = to < 0 ? 0 : long(way) ** 1.4; if (to >= 0 && far[next] + d < far[to]) { far[to] = far[next] + d; up[to] = next; } } }
  const load = points.map(() => 1), met = points.map(() => 0); [...points.keys()].sort((a, c) => far[c] - far[a]).forEach((i) => { if (up[i] >= 0) load[up[i]] += load[i]; }); for (const [a, c] of ways) { met[a]++; met[c]++; }
  const bend = noise(9, .3), wide = (n) => Math.min(.11, .007 + .0062 * n ** .58), draw = (p, q, w, v, ink) => vein(kit, [p, [(p[0] + q[0]) / 2 + .014 * bend(p[0], q[1]), (p[1] + q[1]) / 2 + .014 * bend(q[0], p[1])], q], [w, (w + v) / 2, v], {ink, high: .4});
  kit.on({tone: .84}, () => {
    for (const [a, c] of ways) { const child = up[c] === a ? c : up[a] === c ? a : -1; if (child < 0) draw(at[a], at[c], .009, .009, .6); else draw(at[up[child]], at[child], wide(load[child]) * 1.05, wide(load[child]), load[child] > 5 ? .95 : .72); }
    at.forEach((p, i) => { if (met[i] !== 1 || i === start) return; const l = Math.hypot(p[0] - root[0], p[1] - root[1]), d = [(p[0] - root[0]) / l, (p[1] - root[1]) / l], t = hash(i, 3) - .5; kit.line([0, .04, .07 + hash(i, 2) * .05].map((q) => [p[0] + (d[0] - d[1] * t) * q, .008, p[1] + (d[1] + d[0] * t) * q]), .6); });
    const s = at[start], w = wide(load[start]); vein(kit, [root, [(root[0] * .6 + s[0] * .4), (root[1] * .6 + s[1] * .4) - .006], s], [.03, w * .9, w], {ink: .95, high: .4}); for (const [x, z] of [[-.94, .24], [-.86, .4]]) vein(kit, [[x, z], [(x + s[0]) / 2, (z + s[1]) / 2 + .012], s], [.006, .02, .034], {ink: .7, high: .4});
  });
}
// Strands combed round like a fingerprint, its tail frayed.
function scopulum(kit) {
  const n = noise(5, .7), edge = (x, z) => { const a = Math.atan2(x, z); return .82 + .07 * Math.sin(a * 2 + .4) + .12 * Math.exp(-((Math.atan2(Math.sin(a), Math.cos(a)) / .3) ** 2)) + .035 * Math.sin(a * 13) * ease(-.2, .8, z); }, inside = (x, z) => edge(x, z) - Math.hypot(x, z), tall = film(kit, inside, {tone: .4, high: .06}), f = (x, z) => { const X = x + .06 * n(x, z) + .05, Z = z + .05 * n(z, x) + .1; return Z < 0 ? Math.hypot(X * (1 - .12 * Z), Z * .92) : Math.hypot(X, Z * .1); };
  etched(kit, f, range(15, (i) => .04 + i * .062), tall, {...within(inside, .03), wide: 1.02, step: .036, ink: .85});
  for (let i = 0; i < 22; i++) { const a = (i / 21 - .5) * 2.3, r = edge(Math.sin(a), Math.cos(a)), long = (.05 + hash(i, 3) * .11) * Math.cos(a * .6), lean = (hash(i, 4) - .5) * .3; kit.line([r - .03, r + long * .5, r + long].map((q, k) => [Math.sin(a + lean * k * .06) * q, .014 - k * .003, Math.cos(a + lean * k * .06) * q]), .75); }
}
// A furred web, its edge all loose threads.
function tela(kit) {
  const inside = ragged(13, .74, {n: 6, by: .12, fine: .1}), tall = film(kit, inside, {tone: .24, high: .06, ink: 0}), spots = darts(() => .088, (x, z) => inside(x, z) > 0, {seed: 7, tries: 5200}), out = mirrored(spots, inside, .1), shapes = cells([...spots, ...out], .24).slice(0, spots.length), wob = noise(5, .12);
  for (const [p, q] of borders(shapes)) { const m = [(p[0] + q[0]) / 2 + .02 * wob(p[0], p[1]), (p[1] + q[1]) / 2 + .02 * wob(q[1], q[0])]; kit.line([p, m, q].map(([x, z]) => [x, tall(x, z) + .008, z]), .6 + hash(Math.round(p[0] * 99), Math.round(q[1] * 99)) * .35); }
  for (let i = 0; i < 74; i++) { const a = i / 74 * TAU, d = [Math.sin(a), Math.cos(a)]; let r = .5; while (inside(d[0] * r, d[1] * r) > 0) r += .01; const long = .05 + hash(i, 3) * .13, b = a + (hash(i, 4) - .5) * .9, p = [d[0] * (r - .03), d[1] * (r - .03)], q = [p[0] + Math.sin(b) * long * .6, p[1] + Math.cos(b) * long * .6]; for (const s of [.4, -.4]) kit.line([p, q, [q[0] + Math.sin(b + s) * long * .5, q[1] + Math.cos(b + s) * long * .5]].map(([x, z]) => [x, .012, z]), .6); }
}
// A long net of cracks, heavy down the middle and thin at the ends.
function verrata(kit) {
  const turn = .62, c = Math.cos(turn), s = Math.sin(turn), into = ([x, z]) => [x * c + z * s, -x * s + z * c], spots = scatter(.2, (x, z) => Math.abs(x) < .78 && Math.abs(z) < .86, {seed: 6, loose: .75, reach: 1.1}), shapes = cells(spots, .6);
  kit.on({tone: .82}, () => { for (const [p, q] of borders(shapes)) { const P = [p[0] * 1.2, p[1] * .56], Q = [q[0] * 1.2, q[1] * .56], far = Math.max(Math.hypot(P[0] / .95, P[1] / .5), Math.hypot(Q[0] / .95, Q[1] / .5)); if (far > 1.12) continue; const w = lerp(.06, .012, ease(.15, .95, far)) * (.6 + hash(Math.round(p[0] * 50), Math.round(q[1] * 50)) * .8), bow = (hash(Math.round(q[0] * 70), 3) - .5) * .05, m = [(P[0] + Q[0]) / 2 + (Q[1] - P[1]) * bow, (P[1] + Q[1]) / 2 - (Q[0] - P[0]) * bow]; vein(kit, [P, m, Q].map(into), [w, w * .7, w], {ink: lerp(.95, .6, far), high: .5}); if (far > .86) { const [e, g] = Math.hypot(...P) > Math.hypot(...Q) ? [P, Q] : [Q, P], d = [e[0] - g[0], e[1] - g[1]]; kit.line([into(e), into([e[0] + d[0] * .5 + (hash(p[0] * 9) - .5) * .06, e[1] + d[1] * .5])].map(([x, z]) => [x, .008, z]), .5); } } });
}
// Close-packed pebbles, small at the head and big at the tail.
function vesicula(kit) {
  const inside = (x, z) => joined([disc(x, z, .28, -.34, .52), disc(x, z, -.34, -.3, .46), disc(x, z, -.02, .02, .46), disc(x, z, -.14, .56, .36)], .12), tall = film(kit, inside, {tone: .2, high: .05}), spots = darts((x, z) => lerp(.085, .18, ease(-.5, .8, z)), (x, z) => inside(x, z) > .025, {seed: 9, tries: 7000}), out = mirrored(spots, inside, .16);
  cells([...spots, ...out], .4).slice(0, spots.length).forEach((edge, i) => kit.on({tone: .6 + hash(i, 2) * .26}, () => cobble(kit, fitted(edge, spots[i], inside, -.01), .05, tall, {gap: .14, ink: .6, flat: .6})));
}
// Marbled whorls, a lobe for each.
function volu(kit) {
  const lobes = [[-.46, -.42, .36], [.4, -.52, .32], [.1, .0, .44], [-.5, .26, .36], [.5, .34, .34], [.02, .6, .28]], inside = (x, z) => joined(lobes.map(([cx, cz, r]) => disc(x, z, cx, cz, r)), .12), tall = film(kit, inside, {tone: .3, high: .06}), a = noise(3, .55), b = noise(8, .24);
  etched(kit, (x, z) => inside(x, z) + .1 * a(x, z) + .03 * b(x, z), range(16, (i) => -.1 + i * .039), tall, {...within(inside, .015), wide: 1.02, step: .037, ink: .82});
}

// ---- Tussock: grasses, told apart by how they stand and what they carry ---------------------------------------------------
// Broad straps, arching out of one foot.
function albata(kit) { grass(kit, 24, {high: [1.6, .98], lean: [.04, .72], bend: [.1, .95], wide: [.035, .085, .09, .06, 0], rows: 9, seed: 3, vein: .4, cup: .5, tone: .76, r: .06, uneven: .18}); }
// A shaggy heap of hair, tier on tier, a spotted cone on its head.
function capillum(kit) {
  const heap = [[.6, 0], [.57, .18], [.46, .42], [.29, .7], [.1, .88]], P = []; kit.on({tone: .4}, () => P.push(...turned(kit, heap, {rows: 8, sides: 18})));
  for (let i = 0; i < 330; i++) { const q = Math.sqrt((i + .5) / 330), u = 1 - q, a = i * 2.39996, foot = on(P, u * .94 + .04, (a / TAU) % 1), out = [Math.sin(a), Math.cos(a)], long = .17 + hash(i, 2) * .15, s = (hash(i, 3) - .5) * .3; kit.line(range(4, (_, t) => { const far = long * (t * (1.35 - .45 * q) - .25 * t * t), drop = long * (1.25 * t * t - .22 * Math.sin(t * Math.PI)); return [foot[0] + (out[0] + out[1] * s * t) * far, Math.max(.01, foot[1] - drop), foot[2] + (out[1] - out[0] * s * t) * far]; }), .55 + hash(i, 5) * .4); }
  for (const [n, r, y, far, drop, seed] of [[13, .07, .92, .27, .25, 1], [17, .2, .8, .26, .3, 4], [21, .33, .64, .26, .32, 7], [25, .44, .44, .26, .34, 10], [29, .52, .24, .29, .24, 13]]) around(kit, n, r, (i, k) => leaf(kit, way([[0, y - .04, -.06], [0, y + .015, .05], [(hash(i, seed) - .5) * .07, y - drop * .4, far * .66], [(hash(i, seed) - .5) * .16, Math.max(.012, y - drop * (.94 + k * .3)), far * (.84 + k * .24)]], 5), [.03, .055, .034, 0], {cols: 2, vein: 0, ink: .75}), {seed, loose: .9, tone: .56 + (seed % 5) * .09});
  kit.on({tone: .7}, () => turned(kit, [[.085, .84], [.115, 1.04], [.1, 1.3], [.045, 1.5], [0, 1.56]], {rows: 10, sides: 14, ribs: 7, rib: .5})); kit.on({kind: 'warm'}, () => { for (let i = 0; i < 34; i++) { const t = (i + .5) / 34, a = i * 2.39996, r = run([.105, .115, .105, .055], t); ball(kit, [Math.sin(a) * r, .98 + t * .54, Math.cos(a) * r], .022, {sides: 5, rows: 3}); } });
}
// Fat jointed stems, a long thin ribbon curling off the end of each.
function caputus(kit) {
  for (let i = 0; i < 13; i++) {
    const q = Math.sqrt((i + .6) / 13), a = i * 2.39996 + .4, h = lerp(.84, .3, q) * (.8 + hash(i, 2) * .42), far = .12 + q * .48, n = 5 + Math.round(h * 5), foot = .03 + .17 * q, path = way([[0, 0, foot], [0, h * .5, foot + far * .42], [0, h, foot + far * .72]], n * 2 + 1); kit.on({m: M.ry(a), tone: .56 + hash(i, 4) * .16}, () => {
      const P = stalk(kit, path, (t) => lerp(.078, .048, t) * (Math.round(t * n * 2) % 2 ? 1.18 : .78), {sides: 8, ink: 0, floor: true}); P.forEach((ringed, k) => { if (k % 2 === 0 && k) kit.line(ringed, .7); });
      const long = .6 + hash(i, 5) * .36, e = path[path.length - 1], s = (hash(i, 6) - .5) * .4; leaf(kit, range(9, (_, t) => [s * t * t, e[1] + long * Math.sin(t * 2.5) * .62, e[2] + long * (1 - Math.cos(t * 2.3)) * .4 * (1 - q * .42)]), [.045, .05, .04, .028, .004], {cols: 2, vein: 0, ink: .95});
    });
  }
  for (const [x, z, h] of [[.05, .02, 1.56], [-.1, .1, 1.24]]) { kit.on({tone: .6}, () => stalk(kit, way([[0, .1, 0], [x * .6, h * .5, z], [x, h - .2, z]], 6), .02, {sides: 5, ink: .7})); kit.on({kind: 'warm'}, () => { ball(kit, [x, h - .1, z], [.065, .13, .065], {sides: 9, rows: 7}); berry(kit, [x, h - .16, z], .075, {n: 9, bead: .28, sides: 5}); berry(kit, [x, h - .05, z], .07, {n: 9, bead: .28, sides: 5}); }); }
}
// A sheaf of reeds, striped below and strung with beads above.
function catena(kit) {
  for (let i = 0; i < 22; i++) {
    const q = Math.sqrt((i + .5) / 22), a = i * 2.39996, h = lerp(1.66, 1.1, q) * (.84 + hash(i, 2) * .2), lean = lerp(.02, .3, q), foot = [Math.sin(a) * .15 * q, 0, Math.cos(a) * .15 * q], top = [foot[0] + Math.sin(a) * Math.sin(lean) * h, h * Math.cos(lean), foot[2] + Math.cos(a) * Math.sin(lean) * h], path = [foot, V.add(V.mix(foot, top, .5), [Math.sin(a) * -.02, 0, Math.cos(a) * -.02]), top];
    kit.on({tone: .6 + hash(i, 3) * .16}, () => { const P = leaf(kit, way(path, 13).slice(0, 8), [.04, .05, .046, .034], {cols: 2, cup: .6, vein: 0, ink: .8}); for (let k = 1; k < 7; k++) kit.line([P[k][0], P[k][2]], .75); wire(kit, way(path, 13).slice(6), .012, .75); });
    for (let j = 0; j < 8; j++) { const t = .52 + j * .058, c = run(path, t), b = a + (j % 2 ? 1.2 : -1.2) + hash(i, j), d = [Math.cos(b) * .5, .9, Math.sin(b) * .5], tip = V.add(c, V.mul(d, .072 * (1.1 - (t - .5)))), w = [Math.sin(b) * .02, 0, -Math.cos(b) * .02], m = V.mix(c, tip, .5); kit.on({tone: .95}, () => { kit.triangle(c, V.add(m, w), tip, [Math.cos(b), .3, Math.sin(b)]); kit.triangle(c, tip, V.sub(m, w), [Math.cos(b), .3, Math.sin(b)]); }); kit.line([c, V.add(m, w), tip, V.sub(m, w)], .8, true); }
  }
}
// A few straight blades, stiff as knives.
function cultro(kit) { grass(kit, 19, {high: [1.64, 1.08], lean: [.02, .24], bend: [.01, .07], wide: [.045, .075, .07, .045, 0], rows: 6, r: .15, seed: 5, uneven: .1, sway: .05, vein: .4, cup: .6, tone: .74}); }
// Thick dark blades in a fountain, blue brushes standing over them.
function divisa(kit) {
  grass(kit, 52, {high: [1.12, .9], lean: [.06, .9], bend: [.1, .85], wide: [.045, .075, .06, 0], rows: 6, r: .09, seed: 7, tone: .5, cup: .6, shade: .24, ink: .8});
  for (const [a, far, h] of [[.4, .12, 1.64], [1.9, .24, 1.5], [3.1, .2, 1.4], [4.3, .3, 1.54], [5.4, .16, 1.34]]) { const path = [[Math.sin(a) * .03, 0, Math.cos(a) * .03], [Math.sin(a) * far * .5, h * .55, Math.cos(a) * far * .5], [Math.sin(a) * far, h - .34, Math.cos(a) * far], [Math.sin(a) * far * 1.1, h, Math.cos(a) * far * 1.1]]; wire(kit, way(path, 9), .018, .9); kit.on({kind: 'warm'}, () => { for (let j = 0; j < 40; j++) { const t = j / 40, c = run(path, .7 + t * .3), b = j * 2.39996, r = .095 * (1 - t * .76); kit.triangle(V.add(c, [Math.sin(b) * .006, -.012, Math.cos(b) * .006]), V.add(c, [Math.sin(b + .5) * r, .012, Math.cos(b + .5) * r]), V.add(c, [Math.sin(b - .5) * r, .03, Math.cos(b - .5) * r]), [Math.sin(b), .4, Math.cos(b)]); kit.line([c, V.add(c, [Math.sin(b) * r * 1.1, .022, Math.cos(b) * r * 1.1])], .7); } }); }
}
// Broad leaves licking up like flames, pointed buds swaying over them on thin stalks.
function ignis(kit) {
  for (let i = 0; i < 40; i++) { const q = Math.sqrt((i + .5) / 40), a = i * 2.39996, h = lerp(1.16, .62, q) * (.82 + hash(i, 2) * .34), lean = lerp(.04, .62, q), s = (hash(i, 3) - .5) * .22; at(kit, [Math.sin(a) * .1 * q, 0, Math.cos(a) * .1 * q], () => leaf(kit, way([[0, 0, 0], [s * .5, h * .32, h * Math.sin(lean) * .55], [-s * .3, h * .7, h * Math.sin(lean) * .72], [s, h, h * Math.sin(lean) * 1.12]], 8), [.06, .12, .105, .06, 0], {cols: 2, cup: .45, vein: .3, ink: .85}), {turn: a, tone: .62 + hash(i, 4) * .22}); }
  for (const [x, z, h, s] of [[-.1, .05, 1.64, 1], [.02, -.04, 1.5, 2], [.16, .06, 1.34, 3], [-.2, -.08, 1.28, 4], [.1, -.14, 1.18, 5]]) { const p = way([[0, .1, 0], [x * .2, h * .5, z * .3], [x * .8 + Math.sin(s * 3) * .03, h * .84, z], [x, h - .1, z]], 9); wire(kit, p, .02, .9); kit.on({tone: .92}, () => stand(kit, V.sub(p[8], [0, .03, 0]), V.sub(p[8], p[7]), () => turned(kit, [[.008, 0], [.04, .05], [.03, .11], [.008, .17], [0, .19]], {rows: 7, sides: 8, ribs: 4, rib: .7}))); }
}
// A small tuft with bulrush heads high over it.
function pennata(kit) {
  grass(kit, 52, {high: [.92, .62], lean: [.05, .95], bend: [.15, .9], wide: [.035, .05, .035, 0], rows: 5, r: .12, seed: 4, tone: .72}); for (const [x, z, h] of [[-.12, .02, 1.64], [.06, -.06, 1.42], [.16, .06, 1.24]]) { const p = [[x * .2, 0, z], [x * .6, h * .5, z], [x, h - .26, z]]; wire(kit, way(p, 7), .022, .9); kit.on({kind: 'warm'}, () => finger(kit, way([[x, h - .28, z], [x * 1.05, h - .14, z], [x * 1.1, h, z]], 5), [.03, .044, .036], {sides: 8, ink: .7, ribs: 1, rib: .4})); }
}
// Broad upright straps and, over them, one stalk with a crown of claws.
function pennatis(kit) {
  grass(kit, 21, {high: [1.34, .68], lean: [.04, .4], bend: [.05, .3], wide: [.055, .11, .14, .12, .02], rows: 7, r: .13, seed: 8, uneven: .22, cup: .4, vein: .55, tone: .66, shade: .26}); grass(kit, 16, {high: [.42, .34], lean: [.2, .9], wide: [.03, .05, .03, 0], rows: 4, r: .2, seed: 3, tone: .6});
  const p = way([[0, 0, 0], [.04, .7, .02], [.02, 1.36, 0]], 8); kit.on({tone: .6}, () => stalk(kit, p, [.034, .026], {sides: 6, ink: .6})); at(kit, p[7], () => { around(kit, 8, .02, () => leaf(kit, way([[0, 0, 0], [0, .07, .11], [0, .2, .17], [0, .27, .12]], 6), [.03, .05, .04, 0], {cols: 2, cup: .4, vein: 0, ink: .8}), {loose: .15}); ball(kit, [0, .03, 0], [.05, .045, .05], {sides: 8, rows: 5}); for (let i = 0; i < 5; i++) kit.line([[0, .04, 0], [Math.sin(i * 1.3) * .05, .2, Math.cos(i * 1.3) * .05]], .9); }, {kind: 'warm'});
}
// Dark straps in a fan, and through them stems strung with little flowers.
function propagito(kit) {
  grass(kit, 34, {high: [.92, .82], lean: [.08, 1.0], bend: [.1, .8], wide: [.04, .085, .075, 0], rows: 6, r: .07, seed: 6, tone: .54, cup: .5, ink: .8});
  for (let i = 0; i < 21; i++) { const q = Math.sqrt((i + .5) / 21), a = i * 2.39996 + 1, h = lerp(1.6, 1.1, q) * (.88 + hash(i, 2) * .2), lean = lerp(.05, .98, q), tip = [Math.sin(a) * Math.sin(lean) * h * .84, Math.cos(lean) * h, Math.cos(a) * Math.sin(lean) * h * .84], path = [[0, 0, 0], V.add(V.mul(tip, .5), [0, .06, 0]), tip]; wire(kit, way(path, 6), .014, .7); kit.on({kind: 'warm'}, () => { for (let j = 0; j < 12; j++) { const c = run(path, .5 + j * .045), b = j * 2.4 + i, r = .068 - j * .002, d = [Math.cos(b) * r, .03, Math.sin(b) * r], w = [Math.sin(b) * .03, .006, -Math.cos(b) * .03], l = V.add(V.add(c, V.mul(d, .7)), w), e = V.add(c, V.mul(d, 1.2)), m = V.sub(V.add(c, V.mul(d, .7)), w); kit.triangle(c, l, e, [0, 1, 0]); kit.triangle(c, e, m, [0, 1, 0]); kit.line([l, e, m], .5); } }); }
}
// Saw-toothed stems in a ragged fan, beads hung in their teeth, a few broad leaves at the foot.
function serrati(kit) {
  grass(kit, 22, {high: [.72, .6], lean: [.15, 1.0], bend: [.1, .6], wide: [.05, .085, .06, 0], rows: 5, r: .07, seed: 9, tone: .6, cup: .5});
  for (let i = 0; i < 17; i++) { const q = Math.sqrt((i + .4) / 17), a = i * 2.39996 + .5, h = lerp(1.66, .92, q) * (.86 + hash(i, 2) * .2), lean = lerp(.03, .72, q), path = [[0, 0, 0], [0, h * .52, h * Math.sin(lean) * .4], [(hash(i, 4) - .5) * .12, h * Math.cos(lean * .7), h * Math.sin(lean)]]; kit.on({m: M.ry(a), tone: .78}, () => { leaf(kit, way(path, 7), [.03, .038, .026, 0], {cols: 2, vein: 0, ink: .8}); for (let j = 0; j < 13; j++) { const t = .26 + j * .055, c = run(path, t), f = V.norm(V.sub(run(path, t + .04), c)), s = j % 2 ? 1 : -1, w = .06 * (1.15 - t * .6), e = V.add(c, V.add([s * w, 0, 0], V.mul(f, .05))), l = V.add(c, V.mul(f, -.03)), u = V.add(c, V.mul(f, .03)); kit.triangle(l, u, e, [0, 0, 1]); kit.line([l, e, u], .8); if (j % 3 === 1 && i % 2 === 0) kit.on({kind: 'warm'}, () => ball(kit, e, .017, {sides: 5, rows: 3})); } }); }
}
// A close round cushion of fine blades, one stalk out of it hung with pale fans.
function stigmasis(kit) {
  for (let i = 0; i < 150; i++) { const y = 1 - (i + .5) / 150 * .98, q = Math.sqrt(1 - y * y), a = i * 2.39996, r = .9 + (hash(i, 2) - .5) * .16, d = [Math.sin(a) * q, y * .92, Math.cos(a) * q], s = (hash(i, 3) - .5) * .12; leaf(kit, [[d[0] * .1, 0, d[2] * .1], [d[0] * r * .55, d[1] * r * .62 + .05, d[2] * r * .55], [d[0] * r + s, Math.max(.01, d[1] * r - .02), d[2] * r - s]], [.034, .03, 0], {cols: 2, cup: .4, ink: 0, vein: .8, side: [Math.cos(a), 0, -Math.sin(a)]}); }
  const p = way([[0, .5, 0], [.03, 1.1, 0], [0, 1.6, .02]], 8); wire(kit, p, .024, .95); kit.on({kind: 'lit'}, () => { for (let i = 0; i < 17; i++) { const t = .46 + i * .033, c = run(p, t), a = i * 2.39996, far = .17 - .1 * (t - .4), out = [Math.sin(a) * far, .04, Math.cos(a) * far], e = V.add(c, out), d = V.norm(out), x = [d[2], 0, -d[0]], fan = range(6, (_, s) => { const b = (s - .5) * 1.9; return V.add(e, V.add(V.mul(d, Math.cos(b) * .085), V.add(V.mul(x, Math.sin(b) * .085), [0, .045 + .03 * Math.cos(b), 0]))); }); kit.line([c, e], .9); for (let k = 0; k < 5; k++) kit.triangle(e, fan[k], fan[k + 1], [0, 1, 0]); kit.line([e, ...fan], .9, true); } });
}
// A fountain of fine blades, ears of wheat standing out of it.
function triticum(kit) {
  grass(kit, 78, {high: [1.12, .98], lean: [.05, .98], bend: [.1, .7], wide: [.022, .034, .024, 0], rows: 6, r: .09, seed: 5, tone: .72, ink: .62, uneven: .2});
  for (const [x, z, h] of [[-.06, .02, 1.66], [.2, -.04, 1.46]]) { const path = [[0, 0, 0], [x * .5, h * .5, z], [x, h - .38, z], [x * 1.08, h, z]]; wire(kit, way(path, 9), .022, .9); kit.on({kind: 'warm'}, () => { for (let j = 0; j < 12; j++) { const t = j / 12, c = run(path, .74 + t * .25), s = j % 2 ? 1 : -1; for (const b of [0, 1.57]) { const d = [Math.cos(b) * s, 0, Math.sin(b) * s]; ball(kit, V.add(c, V.add(V.mul(d, .033 * (1 - t * .5)), [0, .012, 0])), [.024 * (1 - t * .4), .042 * (1 - t * .3), .024 * (1 - t * .4)], {sides: 6, rows: 4}); kit.line([V.add(c, V.mul(d, .04)), V.add(c, V.add(V.mul(d, .075), [0, .07, 0]))], .7); } } }); }
}
// A tall tight sheaf of fine blades, barely opening at the top.
function ventusa(kit) { grass(kit, 96, {high: [1.5, 1.2], lean: [.01, .24], bend: [.02, .24], wide: [.028, .034, .022, 0], rows: 6, r: .17, seed: 11, tone: .7, uneven: .12, sway: .1, ink: .62}); }
// Leafy stems close together, pale curls round their feet, a cone nodding on a thin stalk above.
function virgam(kit) {
  for (let i = 0; i < 15; i++) { const q = Math.sqrt((i + .4) / 15), a = i * 2.39996, h = lerp(1.3, .86, q) * (.86 + hash(i, 2) * .24), far = .08 + q * .4; kit.on({m: M.ry(a), tone: .58 + hash(i, 3) * .18}, () => sprig(kit, way([[0, 0, .1 * q], [0, h * .5, far * .6], [(hash(i, 4) - .5) * .14, h, far]], 7), 19, .34, {wide: .03, rise: 2.2, taper: .2, from: .16, seed: i, full: true, ink: .6})); }
  kit.on({kind: 'lit'}, () => { for (let i = 0; i < 44; i++) { const a = i * 2.39996, r = .08 + .22 * Math.sqrt(i / 44), y = .02 + hash(i, 2) * .24, s = .07 + hash(i, 3) * .06; kit.line(range(7, (_, t) => [Math.sin(a) * (r + t * s) + Math.cos(a) * s * .5 * Math.sin(t * 4), y + s * .9 * Math.sin(t * 3), Math.cos(a) * (r + t * s) - Math.sin(a) * s * .5 * Math.sin(t * 4)]), .95); } });
  for (const [x, z, h] of [[.02, .04, 1.68], [.2, -.06, 1.46]]) { wire(kit, way([[0, .1, 0], [x * .5, h * .6, z], [x, h - .2, z]], 7), .016, .9); at(kit, [x, h - .22, z], () => turned(kit, [[.01, 0], [.05, .05], [.052, .13], [.03, .2], [0, .23]], {rows: 8, sides: 10, ribs: 5, rib: .6, rings: [[.25, .5], [.625, .5]]}), {kind: 'warm'}); }
}

// ---- Found where there's no air -------------------------------------------------------------------------------------------
// A twisted tree, a folded brain on the end of every branch.
function brain(kit) {
  const lobe = (c, r, seed) => kit.on({tone: .88}, () => { const n = maze(seed, 1.05, 11), spot = (u, v) => { const b = u * Math.PI, a = v * TAU, d = [Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)], f = n(d[0] * 1.5 + d[1] * .7, d[2] * 1.5 - d[1] * .7); return V.add(c, V.mul(d, r * (1 + .09 * Math.sign(f) * Math.min(1, Math.abs(f) * 2.4)))); }; skin(kit, spot, 11, 16, {round: true}); for (let k = 0; k < 6; k++) kit.line(range(14, (_, t) => V.add(c, V.mul(V.sub(spot(.16 + .68 * t, k / 6 + .09 * Math.sin(t * 15 + k * 2 + seed) + .05 * Math.sin(t * 7 + k)), c), 1.015))), .72); });
  const limb = (path, r, size, seed) => { kit.on({tone: .5}, () => stalk(kit, way(path, 9), r, {sides: 8, ink: .5, ribs: 2, rib: .22})); lobe(path[path.length - 1], size, seed); };
  kit.on({tone: .48}, () => { for (const s of [0, 1]) stalk(kit, range(13, (_, t) => { const a = t * 4.2 + s * Math.PI; return [Math.sin(a) * .05 * (1 + t * .3) + .03 * t, t * .64, Math.cos(a) * .05 * (1 + t * .3)]; }), [.12, .07, .066, .062], {sides: 9, ink: .7, floor: true}); });
  [[[[.03, .5, 0], [.12, .8, .02], [.06, 1.1, 0], [.14, 1.42, .02]], [.07, .05, .035], .2], [[[.05, .52, 0], [.3, .72, .06], [.4, .96, .08], [.5, 1.2, .08]], [.06, .045, .035], .205], [[[0, .5, 0], [-.24, .7, .06], [-.32, .94, .04], [-.28, 1.22, .02]], [.06, .045, .03], .13], [[[-.02, .46, .02], [-.34, .6, -.04], [-.56, .78, -.06], [-.6, 1.02, -.04]], [.05, .04, .03], .12], [[[.04, .52, -.03], [.12, .78, -.24], [.16, 1, -.34], [.06, 1.24, -.38]], [.055, .04, .03], .14], [[[.03, .5, .04], [0, .7, .26], [-.06, .9, .34], [-.04, 1.06, .36]], [.05, .035, .028], .13], [[[.36, .86, .07], [.5, .88, 0], [.64, .92, -.06], [.7, 1, -.08]], [.035, .028, .022], .1], [[[-.3, .86, .05], [-.42, 1, .12], [-.44, 1.16, .16], [-.46, 1.28, .16]], [.032, .026, .02], .09], [[[.1, 1.02, .01], [.22, 1.14, .08], [.3, 1.3, .12], [.34, 1.42, .12]], [.032, .026, .02], .1], [[[-.02, .4, .05], [-.12, .44, .16], [-.16, .52, .2], [-.18, .6, .22]], [.035, .028, .02], .075], [[[.06, .34, .02], [.16, .4, .1], [.22, .46, .12], [.24, .54, .12]], [.03, .024, .018], .065], [[[.44, 1, .08], [.4, 1.12, .18], [.36, 1.2, .26], [.34, 1.28, .28]], [.03, .022, .018], .075]].forEach(([path, r, size], i) => limb(path, r, size, i + 1));
}
// A ribbed, banded bell with a flame on top. `lights`: rows of glowing spots between the ribs.
function anemone(kit, lights = false) {
  const shape = lights ? [[.72, 0], [.7, .12], [.62, .42], [.5, .76], [.36, 1.06], [.2, 1.24], [.04, 1.3]] : [[.7, 0], [.8, .16], [.82, .44], [.72, .78], [.5, 1.06], [.24, 1.22], [.04, 1.27]], n = lights ? 13 : 12, swell = (a) => .975 + (lights ? .075 : .11) * Math.max(0, Math.cos(a * n)) ** 2.2;
  kit.on({tone: lights ? .46 : .7}, () => { const P = turned(kit, shape, {rows: 16, sides: n * 4, wave: swell}); for (let k = 0; k < n; k++) { kit.line(P.map((row) => row[k * 4]), .95); if (!lights) for (const s of [1, 3]) kit.line(P.map((row) => row[k * 4 + s]), .4); } if (!lights) for (let i = 1; i < 15; i++) for (let k = 0; k < n; k++) kit.line([1, 2, 3].map((s) => P[i][k * 4 + s]), .55); });
  if (lights) {
    for (let k = 0; k < n; k++) for (const row of [0, 1]) for (let i = 0; i < 9; i++) { const t = .07 + (i + row * .5) / 9 * .84, a = (k + .34 + row * .32) / n * TAU, [r, y] = run(shape, t), [r2, y2] = run(shape, t + .02), up = V.norm([Math.sin(a) * (y2 - y), r - r2, Math.cos(a) * (y2 - y)]), w = .034 * (1 - t * .55) * (.6 + hash(k * 9 + i, row + 2) * .8); stand(kit, [Math.sin(a) * r * .985, y, Math.cos(a) * r * .985], up, () => { const p = range(7, (q) => [Math.sin(q / 7 * TAU) * w, .008, Math.cos(q / 7 * TAU) * w * 1.15]); kit.on({kind: row ? 'lit' : 'warm'}, () => { for (let q = 1; q < 6; q++) kit.triangle(p[0], p[q], p[q + 1], [0, 1, 0]); }); kit.line(p, .7, true); }); }
    kit.on({tone: .74}, () => { for (let k = 0; k < n; k++) for (let i = 0; i < 12; i++) { const t = (i + .5) / 12.4, a = k / n * TAU, [r, y] = run(shape, t); ball(kit, [Math.sin(a) * r * 1.05, y, Math.cos(a) * r * 1.05], [.03 * (1.1 - t * .6), .036, .03 * (1.1 - t * .6)], {sides: 5, rows: 3}); } });
  }
  at(kit, [0, lights ? 1.27 : 1.24, 0], () => { for (const [m, lean, h] of [[6, .34, .28], [4, .08, .36]]) around(kit, m, .035, (i, k) => leaf(kit, way([[0, -.02, 0], [0, h * .45, .03], [0, h * (.84 + k * .3), -.01]], 5), [.05, .06, .035, 0], {cols: 2, cup: .4, vein: 0, ink: .7}), {lean, seed: m, loose: .3}); }, {kind: 'warm'});
}
const glowing = (kit) => anemone(kit, true);
// A fluted cone of bark, its top broken off, its foot in rubble.
function bark(kit) {
  const w = noise(4, 1.1, 5), shape = [[.6, 0], [.48, .12], [.4, .4], [.31, .86], [.22, 1.28], [.16, 1.56]], broken = (u, a) => 1 - .09 * ease(.66, 1, u) * (1 + Math.sin(a + .6)), drift = (u, a) => 1.9 * w(u * 1.3, Math.sin(a) * .8) + u * 2.2, put = (u, a, more = 0) => { const [r, y] = run(shape, u), f = 1 + .15 * Math.cos(a * 15 + drift(u, a)) * (1 - u * .1) + .05 * w(Math.sin(a), Math.cos(a) + u) + more; return [Math.sin(a) * r * f + .05 * u, y * broken(u, a), Math.cos(a) * r * f]; };
  kit.on({tone: .68}, () => { const P = skin(kit, (u, v) => put(u, v * TAU), 16, 75, {round: true}); kit.line(ring(P, 1), .95); }); for (let k = 0; k < 15; k++) kit.line(range(22, (_, u) => { let a = k / 15 * TAU; for (let i = 0; i < 4; i++) a = (k * TAU - drift(u, a)) / 15; return put(u, a, .012); }), .78);
  kit.on({tone: .3}, () => skin(kit, (u, v) => { const a = v * TAU, r = .155 * (1 - u); return [Math.sin(a) * r + .05, 1.56 * broken(1, a) - .12 * Math.sqrt(u), Math.cos(a) * r]; }, 3, 16, {round: true})); kit.on({tone: .44}, () => { for (let i = 0; i < 17; i++) { const a = i / 17 * TAU + hash(i, 2) * .3, r = .58 + hash(i, 3) * .18, s = .06 + hash(i, 4) * .07; at(kit, [Math.sin(a) * r, s * .5, Math.cos(a) * r], () => lump(kit, s, {seed: i, rows: 5, sides: 7, squash: .6, ink: 0})); } });
}
// Corrugated tubes crowding up from one foot, their lips flared, a flame in one.
function tubers(kit) {
  for (let [a, far, h, r, s, lit] of [[.2, .1, 1.6, .088, 1, 0], [2.1, .34, 1.22, .08, 2, 0], [4.2, .3, 1.28, .084, 3, 1], [1.2, .2, .78, .074, 4, 0], [3.2, .22, .66, .07, 5, 0], [5.2, .2, .86, .072, 6, 0], [.8, .42, .46, .06, 7, 0], [2.7, .44, .38, .06, 8, 0], [3.8, .44, .5, .062, 9, 0], [5.8, .4, .36, .056, 10, 0], [1.7, .5, .24, .05, 11, 0]]) {
    r *= .84; const n = Math.max(4, Math.round(h * 13)), d = [Math.sin(a), Math.cos(a)], path = range(n * 2 + 1, (_, t) => [d[0] * (.08 + far * t ** 1.3) + Math.sin(t * 6 * h + s) * .035 * h, h * t, d[1] * (.08 + far * t ** 1.3) + Math.cos(t * 5 * h + s * 2) * .035 * h]), P = stalk(kit, path, (t) => r * (1.12 - .24 * t) * (Math.round(t * n * 2) % 2 ? 1.12 : .92) * (t > .93 ? 1.28 : 1), {sides: 10, ink: 0, floor: true});
    P.forEach((ringed, i) => { if (i % 2) kit.line(ringed, .62); }); kit.line(P[P.length - 1], 1); const e = path[path.length - 1], up = V.sub(e, path[path.length - 3]); hole(kit, V.add(e, V.mul(V.norm(up), .004)), up, r * .9, r * .9, {sides: 10, ink: .8});
    if (lit) stand(kit, e, up, () => { for (const [m, lean, l] of [[7, .34, .26], [4, .06, .32]]) around(kit, m, .03, (i, k) => leaf(kit, way([[0, -.03, 0], [0, l * .5, .02], [0, l * (.8 + k * .3), 0]], 5), [.034, .046, .03, 0], {cols: 2, vein: 0, ink: .6}), {lean, seed: m}); }, {kind: 'warm'});
  }
}
// One tall needle of crystal, smaller ones stood against it.
function shards(kit) {
  const needle = (x, z, h, r, turn, lx = 0, lz = 0) => { const n = 5, low = range(n, (k) => { const a = k / n * TAU + turn, q = r * (.82 + hash(k, turn * 9) * .4); return [x + Math.sin(a) * q, 0, z + Math.cos(a) * q]; }), tip = [x + lx, h, z + lz], mid = low.map((p) => { const k = .52 + hash(p[0] * 50, 3) * .1; return [lerp(p[0], tip[0], k * .8), h * k, lerp(p[2], tip[2], k * .8)]; }); for (let k = 0; k < n; k++) { const l = (k + 1) % n, out = [(low[k][0] + low[l][0]) / 2 - x, 0, (low[k][2] + low[l][2]) / 2 - z]; kit.quad(low[k], low[l], mid[l], mid[k], out); kit.triangle(mid[k], mid[l], tip, out); kit.line([low[k], mid[k], tip], .95); kit.line([mid[k], mid[l]], .4); } };
  kit.on({kind: 'visor', tone: .85}, () => { needle(0, 0, 1.68, .115, .3, .02, 0); needle(-.15, .05, .74, .07, 1.2, -.02, .01); needle(.13, .1, .42, .055, 2.2, .03, .02); needle(.1, -.12, .56, .06, .8, .03, -.03); needle(-.1, -.12, .3, .05, 2.8, -.04, -.03); needle(.2, -.02, .24, .04, 1.6, .05, 0); needle(-.22, 0, .28, .04, .5, -.05, 0); }); kit.on({tone: .4}, () => mound(kit, .34, .06, {seed: 5, rough: .2, cracks: 4}));
}
// A fat-bellied jar, veins crawling up it, two smaller necks growing out of its side.
function amphora(kit) {
  const creep = (P, n, seed) => { for (let k = 0; k < n; k++) { const v0 = hash(k, seed), u0 = hash(k, seed + 1) * .3; trace(kit, P, (t) => u0 + t * (.35 + hash(k, seed + 2) * .3), (t) => ((v0 + .07 * Math.sin(t * 7 + k) + t * (hash(k, seed + 3) - .5) * .3) % 1 + 1) % 1, .75, 12); } };
  kit.on({m: M.chain(M.move(.2, 0, 0), M.rz(-.05)), tone: .68}, () => { creep(turned(kit, [[.34, .01], [.5, .16], [.53, .46], [.42, .84], [.25, 1.12], [.2, 1.34], [.205, 1.48], [.235, 1.55]], {rows: 16, sides: 26, rings: [[1, 1], [.3, .5], [.75, .55]], wave: (a, t) => 1 + .04 * Math.sin(a * 2 + t * 3), ribs: 2, rib: .62}), 11, 3); }); hole(kit, [.275, 1.545, 0], [.05, 1, 0], .2, .2, {sides: 16, ink: .9});
  kit.on({tone: .74}, () => {
    at(kit, [-.42, 0, .08], () => creep(turned(kit, [[.2, 0], [.27, .14], [.26, .32], [.16, .5]], {rows: 8, sides: 18}), 5, 9));
    const cup = stalk(kit, way([[-.44, .36, .08], [-.56, .62, .1], [-.6, .84, .1], [-.61, .98, .1]], 10), [.16, .115, .115, .17, .19], {sides: 14, ink: 0}); kit.line(cup[9], 1); creep(cup, 4, 14); hole(kit, [-.61, .985, .1], [0, 1, 0], .165, .165, {sides: 14, ink: .9});
    const neck = finger(kit, way([[-.34, .34, .06], [-.28, .7, .04], [-.3, 1.04, .03], [-.31, 1.34, .03]], 12), [.17, .11, .1, .15], {sides: 14, ink: 0}); creep(neck, 5, 20); for (const i of [9, 10]) kit.line(neck[i], .45);
  });
}
// A tree twisted like rope, stood up on stilts of root, with a great flat thorny hat and ribbed pods in cups along the top of it.
function radicoida(kit) {
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + (hash(i, 2) - .5) * .4, far = .36 + hash(i, 3) * .2, top = .34 + hash(i, 4) * .12; kit.on({m: M.ry(a), tone: .5 + hash(i, 8) * .18}, () => { const path = [[0, top - .02, .02], [0, top + .05, far * .4], [(hash(i, 5) - .5) * .08, top * .72, far * .82], [(hash(i, 5) - .5) * .12, 0, far]]; stalk(kit, way(path, 9), [.06, .045, .036, .032], {sides: 7, ink: .7, floor: true}); if (i % 3 !== 2) { const s = hash(i, 6) > .5 ? 1 : -1, c = run(path, .36); stalk(kit, way([c, V.add(c, [s * .1, -.02, .06]), [c[0] + s * .17, 0, c[2] + .07]], 6), [.032, .028, .024], {sides: 6, ink: .6, floor: true}); } }); }
  const trunk = way([[0, .37, 0], [-.05, .5, .02], [.09, .74, 0], [-.05, 1.0, .02], [0, 1.22, 0]], 26), twist = (a, t) => 1 + .17 * Math.cos(a * 4 + t * 30); kit.on({tone: .66}, () => { const P = stalk(kit, trunk, [.12, .075, .064, .056, .07], {sides: 20, wave: twist, ink: 0}); for (let k = 0; k < 4; k++) kit.line(range(60, (_, t) => { const v = ((k * TAU - t * 30) / 4 / TAU % 1 + 1) % 1; return on(P, t, v); }).filter((p, i, all) => !i || Math.hypot(...V.sub(p, all[i - 1])) < .12), .85); });
  const n = noise(7, .9, 5), rag = (a) => 1 + .09 * n(Math.sin(a) * 1.4, Math.cos(a) * 1.4) + .035 * Math.cos(a * 21), hat = [[.05, 1.17], [.12, 1.24], [.3, 1.31], [.52, 1.35], [.64, 1.385], [.62, 1.4], [.4, 1.385], [.2, 1.38], [0, 1.38]], P = []; kit.on({tone: .72}, () => P.push(...skin(kit, (u, v) => { const a = v * TAU, i = Math.round(u * 8), [r, y] = hat[i], q = r * (i > 1 ? rag(a) : 1); return [Math.sin(a) * q, y + (i > 2 && i < 6 ? .02 * Math.sin(a * 3 + 1) : 0), Math.cos(a) * q]; }, 8, 42, {round: true})));
  kit.line(ring(P, .5), 1); for (let k = 0; k < 21; k++) kit.line(column(P, k / 21).slice(0, 5), k % 3 ? .42 : .72); for (const [r, s] of [[.5, 1], [.37, 3], [.24, 6], [.12, 8]]) for (const from of [0, .5]) kit.line(range(13, (_, t) => { const a = (from + t * .44) * TAU + s, q = r * (1 + .09 * Math.sin(a * 5 + s)); return [Math.sin(a) * q, 1.395, Math.cos(a) * q]; }), .6);
  kit.on({tone: .84}, () => { for (let i = 0; i < 19; i++) { const a = (i + hash(i, 3) * .5) / 19 * TAU, r = .61 * rag(a), long = .07 + hash(i, 4) * .1; at(kit, [Math.sin(a) * r, 1.375, Math.cos(a) * r], () => stalk(kit, way([[0, 0, -.03], [0, .012, long * .5], [0, long * .75, long]], 5), [.024, .018, .003], {sides: 5, ink: .75, lines: 2}), {turn: a}); } });
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .5, r = .34 + (i % 2) * .08, full = i % 3 !== 1; at(kit, [Math.sin(a) * r, 1.385, Math.cos(a) * r], () => { kit.on({tone: .6}, () => { const C = skin(kit, (u, v) => { const b = v * TAU, q = run([.044, .036, .05, .056], u); return [Math.sin(b) * q, u * .105 + (u > .9 ? .024 * Math.cos(b * 6) : 0), Math.cos(b) * q]; }, 5, 24, {round: true}); kit.line(ring(C, 1), .95); for (let k = 0; k < 6; k++) kit.line(column(C, k / 6), .6); }); if (full) kit.on({kind: 'warm'}, () => turned(kit, [[.034, .06], [.056, .13], [.048, .2], [0, .25]], {rows: 6, sides: 24, wave: lobed(8, .2), ribs: 8, rib: .6})); }, {size: 1.12}); }
}
// A tent of finned plates over broken, glowing ground, claws round it. `spikes`: the field of them round a great one.
const claw = (kit, x, z, h, turn, bent, r) => at(kit, [x, 0, z], () => stalk(kit, way([[0, 0, 0], [0, h * .5, bent * .2], [0, h, bent]], 7), [r, r * .86, r * .5, .004], {sides: 5, ink: .8, ribs: 2, rib: .5}), {turn, tone: .42});
function barnacle(kit, spikes = 0) {
  const size = spikes ? .5 : 1, n = 8, edge = (a) => (spikes ? .4 : .86) * (1 + .12 * Math.sin(a * 3 + 1) + .08 * Math.sin(a * 5)), inside = (x, z) => edge(Math.atan2(x, z)) - Math.hypot(x, z), tall = (x, z) => inside(x, z) > 0 ? .04 + .06 * size * ease(0, .3, inside(x, z)) : 0, spots = darts(() => spikes ? .12 : .17, (x, z) => inside(x, z) > .05, {seed: 3, tries: 2200});
  kit.on({kind: 'lit'}, () => land(kit, inside, (d, x, z) => tall(x, z), {wide: spikes ? .6 : 1.02, step: .08, ink: .8})); cells([...spots, ...mirrored(spots, inside, .16)], .36).slice(0, spots.length).forEach((shape, i) => kit.on({tone: .5 + hash(i, 2) * .3}, () => cobble(kit, fitted(shape, spots[i], inside, 0), .035, tall, {gap: .17, ink: .6})));
  at(kit, [0, .03, 0], () => { const fold = (a) => Math.abs(Math.cos(a * n / 2)), P = skin(kit, (u, v) => { const a = v * TAU, f = fold(a), r = run([.72, .62, .49, .34, .19, .06], u) * (1 - .46 * (1 - f) ** .8 * (1 - u * .55)); return [Math.sin(a) * r, run([.02, .32, .64, .93, 1.14, 1.24], u) + (1 - f) * (.2 * (1 - u) ** 5 - .05 * hump(u)), Math.cos(a) * r]; }, 15, n * 8, {round: true}); for (let k = 0; k < n; k++) { kit.line(P.map((row) => row[k * 8]), .95); kit.line(P.map((row) => row[k * 8 + 4]), .4); } kit.line(P[0], 1); for (let j = 1; j < 14; j++) kit.line(P[j], j % 2 ? .62 : .4); }, {size, tone: .62});
  at(kit, [0, 1.12 * size, 0], () => turned(kit, [[.17, 0], [.11, .1], [0, .18]], {rows: 5, sides: 16, ribs: 8, rib: .7}), {size, kind: 'lit'});
  if (!spikes) for (const [a, r, s] of [[.9, .86, 1], [2.4, .88, 1.15], [3.6, .84, .8], [4.7, .9, 1.1], [5.8, .86, .9]]) for (let k = 0; k < 4; k++) { const b = k / 4 * TAU; claw(kit, Math.sin(a) * r + Math.sin(b) * .055, Math.cos(a) * r + Math.cos(b) * .055, (.26 + hash(k, a * 9) * .1) * s, b, -.05, .04); }
  for (let i = 0; i < spikes; i++) { const a = i * 2.39996, r = .5 + .46 * Math.sqrt(i / spikes), h = (.2 + hash(i, 2) * .46) * (1.15 - r * .4); claw(kit, Math.sin(a) * r, Math.cos(a) * r, h, a + (hash(i, 4) - .5) * 1.6, (hash(i, 5) - .2) * .3 * h, .03 + h * .05); }
}
const greater = (kit) => barnacle(kit, 46);

// ---- By name --------------------------------------------------------------------------------------------------------------
const plain = (kit) => anemone(kit), common = (kit) => barnacle(kit);
// Each kind's model, how tall and how wide the real thing is in metres (by eye, beside the person in its picture), how many
// metres one of the model's units is, and a 1 if it lies flat. The first of a family is its most typical.
const KINDS = {
  'aleoida arcus': [arcus, 1.7, 1.2, 1], 'aleoida coronamus': [coronamus, 1.6, 1.6, .98], 'aleoida gravis': [gravis, .99, 3.5, 1.8, 1], 'aleoida laminiae': [laminiae, 1.1, 2, .97], 'aleoida spica': [spica, 4, 1.7, 2.4],
  'bacterium cerbrus': [cerbrus, .1, 10, 5.2, 1], 'bacterium acies': [acies, .1, 10, 5.9, 1], 'bacterium alcyoneum': [alcyoneum, .1, 8, 4.3, 1], 'bacterium aurasus': [aurasus, .1, 16, 8.6, 1], 'bacterium bullaris': [bullaris, .1, 14, 7.4, 1], 'bacterium informem': [informem, .1, 8, 4.2, 1], 'bacterium nebulus': [nebulus, .1, 8, 4, 1], 'bacterium omentum': [omentum, .1, 12, 6.5, 1], 'bacterium scopulum': [scopulum, .1, 8, 4.3, 1], 'bacterium tela': [tela, .1, 8, 4.7, 1], 'bacterium verrata': [verrata, .1, 10, 5.9, 1], 'bacterium vesicula': [vesicula, .1, 8, 4.5, 1], 'bacterium volu': [volu, .1, 10, 5.8, 1],
  'cactoida cortexum': [cortexum, 2, 1.5, 1.3], 'cactoida lapis': [lapis, 1.2, 1.7, .94], 'cactoida peperatis': [peperatis, 3, 3, 1.9], 'cactoida pullulanta': [pullulanta, 6, 3.3, 3.6], 'cactoida vermis': [vermis, 4.5, 2.8, 2.7],
  'clypeus lacrimam': [lacrimam, 1.8, 1.1, 1.1], 'clypeus margaritus': [margaritus, 1.2, 1.4, .89], 'clypeus speculumi': [speculumi, 2, 1.5, 1.2],
  'concha labiata': [labiata, 1.3, .83, .78], 'concha aureolas': [aureolas, 2, 1.6, 1.2], 'concha biconcavis': [biconcavis, 3, 1.3, 1.8], 'concha renibus': [renibus, 1.5, 1.3, .92],
  'electricae pluma': [pluma, 12, 7.3, 7.3], 'electricae radialem': [radialem, 8, 8.3, 4.7],
  'fonticulua campestris': [campestris, 3, 3.6, 2], 'fonticulua digitos': [digitos, 1.4, 1.2, .9], 'fonticulua fluctus': [fluctus, 3, 1.5, 1.8], 'fonticulua lapida': [lapida, 3, 2.5, 1.9], 'fonticulua segmentatus': [segmentatus, 1.6, 1.9, 1.1], 'fonticulua upupam': [upupam, 4.5, 4.4, 2.6],
  'frutexa acus': [acus, 1.5, 1.3, .92], 'frutexa collum': [collum, 1.2, 1.2, .82], 'frutexa fera': [fera, 1.4, 1.9, 1], 'frutexa flabellum': [flabellum, 1.6, 1.2, .96], 'frutexa flammasis': [flammasis, 1.5, 2.2, 1.2], 'frutexa metallicum': [metallicum, 1, 1, .66], 'frutexa sponsae': [sponsae, 1.2, 1.3, .78],
  'fumerola carbosis': [carbosis, 3.3, 3.1, 2.5], 'fumerola aquatis': [aquatis, 2.5, 2.8, 2.2], 'fumerola extremus': [extremus, 4.5, 4.3, 3.5], 'fumerola nitris': [nitris, 3.8, 3.4, 2.8],
  'fungoida setisis': [setisis, 2.4, 3.4, 1.9], 'fungoida bullarum': [bullarum, 1.3, 1.1, .83], 'fungoida gelata': [gelata, 1.9, 1.8, 1.3], 'fungoida stabitis': [stabitis, 6, 5.1, 3.7],
  'osseus fractus': [fractus, 3.8, 4.8, 2.5], 'osseus cornibus': [cornibus, 3.2, 2.8, 2], 'osseus discus': [discus, 3.5, 4.7, 2.5], 'osseus pellebantus': [pellebantus, 4.5, 5.5, 3], 'osseus pumice': [pumice, 2, 1.6, 1.2], 'osseus spiralis': [spiralis, 2.4, 3, 1.6],
  'recepta umbrux': [umbrux, 1, .73, .62], 'recepta conditivus': [conditivus, 2, 1.6, 1.3], 'recepta deltahedronix': [deltahedronix, 1, 1.1, .63],
  'stratum tectonicas': [tectonicas, 1.1, 6, 3.2, 1], 'stratum araneamus': [araneamus, 2, 9, 4.5, 1], 'stratum cucumisis': [cucumisis, 1.2, 8, 4.1, 1], 'stratum excutitus': [excutitus, 2.1, 8, 4.3, 1], 'stratum frigus': [frigus, .5, 3, 1.7, 1], 'stratum laminamus': [laminamus, 1, 5, 2.6, 1], 'stratum limaxus': [limaxus, 1, 5.5, 2.9, 1], 'stratum paleas': [paleas, .91, 6.5, 3.4, 1],
  'tubus cavas': [cavas, 8, 5, 4.8], 'tubus compagibus': [compagibus, 5.3, 4.1, 3.2], 'tubus conifer': [conifer, 5, 3.9, 3.1], 'tubus rosarium': [rosarium, 5, 3.8, 3.1], 'tubus sororibus': [sororibus, 5, 4.1, 3.1],
  'tussock ventusa': [ventusa, 1.4, 1.1, .89], 'tussock albata': [albata, 1.2, 1.5, .77], 'tussock capillum': [capillum, 1.2, 1.5, .77], 'tussock caputus': [caputus, 1.1, 1.2, .69], 'tussock catena': [catena, 1.6, .94, 1], 'tussock cultro': [cultro, 1.1, .57, .72], 'tussock divisa': [divisa, 1.2, 1.4, .72], 'tussock ignis': [ignis, 1.9, 1.2, 1.1], 'tussock pennata': [pennata, .8, .79, .49], 'tussock pennatis': [pennatis, 1, .63, .61], 'tussock propagito': [propagito, 1, 1.2, .62], 'tussock serrati': [serrati, 1.2, .99, .76], 'tussock stigmasis': [stigmasis, 1.4, 1.5, .81], 'tussock triticum': [triticum, 1.3, 1.6, .77], 'tussock virgam': [virgam, 1.6, 1.1, .95],
  'brain tree': [brain, 9, 8.4, 5.5], 'anemone': [plain, 4.5, 4.9, 2.7], 'bioluminescent anemone': [glowing, 4.5, 4.2, 2.7], 'bark mounds': [bark, 5, 5.1, 3.2], 'sinuous tubers': [tubers, 5, 3.5, 3.1], 'crystalline shards': [shards, 8.6, 4, 5.1], 'amphora plant': [amphora, 2.7, 2.7, 1.7], 'radicoida unica': [radicoida, 24, 22, 14], 'thargoid barnacle': [common, 5, 7.2, 3.8], 'large thargoid barnacle': [greater, 10, 30, 15],
};
// Their colours are in life-colours.js.
export {COLOURS, colourOf} from './life-colours.js';

// Which of them a name means ("Stratum Tectonicas - Lime", "Roseum Brain Tree", "Bark Mounds"): the species if it's one of
// these, the family's most typical when that's all there is, or '' when it's something else.
const OLDER = [['bioluminescent anemone', /biolum\w* anemone|anemone .*biolum/], ['anemone', /\banemone/], ['brain tree', /\bbrain tree/], ['bark mounds', /\bbark mound/], ['sinuous tubers', /\btubers?\b/], ['crystalline shards', /\bcrystalline shard/], ['amphora plant', /\bamphora/], ['radicoida unica', /\bradicoida/], ['', /mega barnacle|barnacle matrix|barnacle barb/], ['large thargoid barnacle', /\blarge thargoid barnacle/], ['thargoid barnacle', /\bbarnacles?\b/]], FAMILIES = [...new Set(Object.keys(KINDS).slice(0, 90).map((key) => key.split(' ')[0]))];
export const kindOf = (name) => { const text = String(name || '').toLowerCase().split(' - ')[0].replace(/[^a-z]+/g, ' '), older = OLDER.find(([, like]) => like.test(text)); if (older) return older[0]; const words = text.split(' '), at = words.findIndex((word) => FAMILIES.some((f) => word.startsWith(f))); if (at < 0) return ''; const family = FAMILIES.find((f) => words[at].startsWith(f)), key = `${family} ${words[at + 1]}`; return KINDS[key] ? key : Object.keys(KINDS).find((k) => k.startsWith(`${family} `)); };
// Every model by its kind, and by its family for the most typical of it.
export const LIFE = Object.fromEntries([...Object.entries(KINDS).map(([key, [build]]) => [key, build]), ...FAMILIES.map((f) => [f, KINDS[kindOf(f)][0]])]);
// What a scene asks for: the model, how tall and wide the real thing is in metres, how many metres one of the model's units
// is (scale it by `size` to stand it beside someone), and whether it's `flat`, best looked down on. Null when it's none of these.
export const lifeOf = (name) => { const key = kindOf(name); if (!key) return null; const [build, tall, wide, size, flat] = KINDS[key]; return {key: `life ${key}`, build, tall, wide, size, flat: Boolean(flat)}; };
