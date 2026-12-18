// The starports and the other places to dock (6.0.1), in the same hologram as the ships, shaped by eye and drawn as our own:
// an Orbis, an Ocellus, a Dodec, an asteroid base, a megaship, a construction site and a settlement. (The Coriolis is in
// flight-models.js, the outpost and a planet's port in craft-models.js, a carrier in built-models.js.) What has a slot has
// it facing +z; y is up, and a settlement stands on y = 0.
import {M, V, TAU} from './holo.js';

const FLAT = M.rx(Math.PI / 2), hash = (...n) => { let h = 0; for (const x of n) h = Math.sin(h * 91.7 + x * 127.1 + 311.7) * 43758.5453 % 1; return Math.abs(h); };
const put = (kit, at, build, more = {}) => kit.on({m: M.move(...at), ...more}, build), turned = (kit, at, turn, build, more = {}) => kit.on({m: M.chain(M.move(...at), turn), ...more}, build), round = (kit, n, build) => { for (let i = 0; i < n; i++) kit.on({m: M.rz(i / n * TAU)}, () => build(i)); };
const slab = (kit, w, h, d, at, {tone = .7, kind = 'solid', ...options} = {}) => kit.on({m: M.move(...at), tone, kind}, () => kit.box(w, h, d, {bevel: .012, ...options})), lit = (kit, w, h, d, at) => slab(kit, w, h, d, at, {kind: 'lit', ink: 0, corner: .004, bevel: .002});
// A window or a lamp: one lit pane, facing +z where it's put.
const pane = (kit, w, h) => kit.on({kind: 'lit'}, () => kit.quad([-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0], [0, 0, 1]));
const strut = (kit, a, b, r, tone = .85, ink = 0) => kit.on({tone}, () => kit.tube([a, b], r, {sides: 6, ink})), plan = (kit, shape, y, thick, {tone = .7, ...options} = {}) => kit.on({m: M.chain(M.move(0, y, 0), FLAT), tone}, () => kit.cut(shape, thick, {bevel: .02, ...options}));
// A shape turned about z from [radius, z] points: closed on itself, or open with the axis inside it. `ink`: how bright the
// line round each point is, one for all or one each. `ribs`: lines along it, that many round.
function turn(kit, profile, {sides = 48, closed = false, ink = .6, ribs = 0, rib = .35, from = 0, to = 1} = {}) {
  const n = profile.length, mid = profile.reduce(([a, b], [r, z]) => [a + r / n, b + z / n], [0, 0]), at = (p, k) => { const a = (from + (to - from) * k / sides) * TAU; return [Math.cos(a) * p[0], Math.sin(a) * p[0], p[1]]; };
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = profile[i], b = profile[(i + 1) % n]; let r = b[1] - a[1], z = a[0] - b[0]; const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (r * (c[0] - (closed ? mid[0] : 0)) + z * (c[1] - mid[1]) < 0) { r = -r; z = -z; }
    const out = (k) => { const t = (from + (to - from) * k / sides) * TAU; return [Math.cos(t) * r, Math.sin(t) * r, z]; };
    for (let k = 0; k < sides; k++) { const [p, q, s, t] = [at(a, k), at(a, k + 1), at(b, k + 1), at(b, k)]; kit.triangle(p, q, s, out(k), out(k + 1), out(k + 1)); kit.triangle(p, s, t, out(k), out(k + 1), out(k)); }
  }
  profile.forEach((p, i) => { const k = Array.isArray(ink) ? ink[i] : ink; if (k && p[0] > .01) kit.line(Array.from({length: sides + 1}, (_, j) => at(p, j)), k); });
  if (ribs) for (let k = 0; k < ribs; k++) kit.line([...profile, ...(closed ? [profile[0]] : [])].map((p) => at(p, k / ribs * sides)), rib);
}
// The way in: a raised collar with the slot across it, its lips lit, and the toast rack beyond.
function slot(kit, z, size = 1) {
  put(kit, [0, 0, z], () => { kit.on({tone: .95}, () => kit.box(.6 * size, .22 * size, .04, {bevel: .01, corner: .04})); put(kit, [0, 0, .021], () => kit.box(.48 * size, .1 * size, .012, {bevel: .003, corner: .015}), {tone: .06}); for (const y of [-.074, .074]) lit(kit, .46 * size, .014, .012, [0, y * size, .024]); for (const x of [-.16, 0, .16]) kit.line([[(x - .014) * size, -.03 * size, .03], [(x + .014) * size, 0, .03], [(x - .014) * size, .03 * size, .03]], .6); });
}
// Windows scattered over a ring's face, `r` out from the axis.
const windows = (kit, count, r, z, facing, seed = 1, spread = .05) => { for (let i = 0; i < count; i++) { const a = (i + hash(i, seed) * .7) / count * TAU, w = .012 + hash(i, seed + 1) * .03; kit.on({m: M.chain(M.rz(a), M.move(r + (facing === 'z' ? (hash(i, seed + 2) - .5) * spread * 2 : 0), 0, z + (facing === 'z' ? 0 : (hash(i, seed + 2) - .5) * spread * 2)), facing === 'z' ? M.id() : M.ry(Math.PI / 2))}, () => pane(kit, .012, w)); } };
// A panel to the sun on its boom, outward along x.
function panel(kit, x, w, h, cells = 5) { strut(kit, [0, 0, 0], [x + w, 0, 0], .018, .8); slab(kit, w, h, .02, [x + w / 2, 0, 0], {tone: .4, corner: .01, bevel: .004, ink: .9}); for (let i = 1; i < cells; i++) kit.line([[x + w * i / cells, -h / 2, .012], [x + w * i / cells, h / 2, .012]], .35); for (const y of [-.25, 0, .25]) kit.line([[x, y * h, .012], [x + w, y * h, .012]], .25); }

// ---- An Orbis: a great ring on two broad spokes, the docks at the hub and a long shaft behind ---------------------------------------
function orbis(kit) {
  // The ring: a deep V in section, its city on the inner slopes.
  kit.on({tone: .66}, () => turn(kit, [[1.46, .16], [1.64, .2], [1.74, .1], [1.74, -.1], [1.64, -.2], [1.46, -.16], [1.4, 0]], {sides: 72, closed: true, ink: [.9, .6, 1, 1, .6, .7, .9], ribs: 36, rib: .28}));
  kit.on({tone: .9}, () => turn(kit, [[1.5, .205], [1.58, .222], [1.58, .2], [1.5, .18]], {sides: 72, closed: true, ink: .5})); windows(kit, 120, 1.425, .075, 'r', 3, .06); windows(kit, 120, 1.425, -.075, 'r', 4, .06); windows(kit, 90, 1.545, .226, 'z', 5, .03);
  for (let i = 0; i < 12; i++) kit.on({m: M.rz((i + .5) / 12 * TAU)}, () => slab(kit, .12, .2, .3, [1.69, 0, 0], {tone: .84, corner: .02}));
  // Two spokes, each a pair of beams with lifts between.
  for (const a of [0, Math.PI]) kit.on({m: M.rz(a + .6)}, () => { for (const y of [-.09, .09]) put(kit, [.92, y, 0], () => kit.box(1.06, .06, .16, {bevel: .012, corner: .01}), {tone: .78}); for (let i = 0; i < 6; i++) { slab(kit, .035, .16, .1, [.5 + i * .17, 0, 0], {tone: .6}); lit(kit, .05, .012, .006, [.58 + i * .17, .09, .084]); } slab(kit, .2, .34, .26, [1.36, 0, 0], {tone: .9, corner: .03}); });
  // The hub and its docks, a smaller ring of farms behind.
  kit.on({tone: .74}, () => turn(kit, [[.3, .92], [.43, .84], [.47, .62], [.47, .1], [.4, -.02], [.4, -.34], [.26, -.5], [.1, -.56]], {sides: 40, ink: [1, .9, .5, .7, .5, .7, .6, .4], ribs: 10, rib: .4})); put(kit, [0, 0, .915], () => kit.round(.3, .03, {sides: 40, ink: 1}), {tone: .58}); slot(kit, .94); for (const z of [.5, .3, .12]) windows(kit, 34, .474, z, 'r', z * 10, .02);
  kit.on({tone: .6}, () => turn(kit, [[.72, .02], [.84, .06], [.88, -.02], [.84, -.1], [.72, -.06]], {sides: 56, closed: true, ink: [.6, .9, .9, .6, .4], ribs: 28, rib: .3})); windows(kit, 60, .78, .045, 'z', 8, .03); round(kit, 4, () => strut(kit, [.4, 0, -.14], [.74, 0, -.02], .022));
  // The shaft, its tanks, and the panels at the far end.
  strut(kit, [0, 0, -.5], [0, 0, -2.1], .07, .6, .6); for (const [z, r, d] of [[-.78, .2, .2], [-1.08, .26, .16], [-1.34, .18, .18], [-2.04, .16, .12]]) put(kit, [0, 0, z], () => kit.round(r, d, {sides: 20, ink: .8}), {tone: .74}); round(kit, 5, () => put(kit, [.2, 0, -1.08], () => kit.round(.075, .3, {sides: 12, ink: .6}), {tone: .86}));
  for (const z of [-1.62, -1.86]) for (const a of [0, Math.PI]) kit.on({m: M.chain(M.move(0, 0, z), M.rz(a + (z < -1.7 ? Math.PI / 2 : 0)))}, () => panel(kit, .2, .82, .2));
}

// ---- An Ocellus: a sphere you live inside, banded with glass, the docks in front ---------------------------------------------------------
function ocellus(kit) {
  // Pole to pole along z, in bands: plating, then a band of glass at each shoulder, its frames standing proud.
  const R = 1.16, at = (deg, k = 1) => [Math.sin(deg * Math.PI / 180) * R * k, Math.cos(deg * Math.PI / 180) * R * k], run = (a, b, steps = 5, k = 1) => Array.from({length: steps + 1}, (_, i) => at(a + (b - a) * i / steps, k));
  for (const [a, b, kind, tone] of [[22, 40, 'solid', .74], [40, 62, 'visor', .7], [62, 74, 'solid', .84], [74, 106, 'visor', .7], [106, 118, 'solid', .84], [118, 140, 'visor', .7], [140, 166, 'solid', .6]]) { kit.on({tone, kind}, () => turn(kit, run(a, b), {sides: 60, ink: run(a, b).map((_, i, all) => i && i < all.length - 1 ? 0 : 1), ribs: kind === 'visor' ? 20 : 10, rib: kind === 'visor' ? .75 : .3})); if (kind === 'visor') for (const deg of [a, b]) kit.on({tone: .95}, () => turn(kit, [...run(deg - 1.3, deg + 1.3, 1, 1.018), ...run(deg + 1.3, deg - 1.3, 1, .99)], {sides: 60, closed: true, ink: .35})); }
  // The city, seen through the glass.
  for (let i = 0; i < 150; i++) { const deg = [44, 78, 122][i % 3] + hash(i, 1) * [15, 25, 15][i % 3], [r, z] = at(deg, 1.004), a = hash(i, 2) * TAU; kit.on({m: M.chain(M.rz(a), M.move(r, 0, z), M.ry(deg * Math.PI / 180))}, () => pane(kit, .018 + hash(i, 3) * .03, .012)); }
  // The docks: a drum out of the front.
  kit.on({tone: .76}, () => turn(kit, [[.28, 1.6], [.42, 1.53], [.46, 1.38], [.46, 1.08], [.56, .98]], {sides: 40, ink: [1, .9, .6, .8, .6], ribs: 10, rib: .4})); put(kit, [0, 0, 1.6], () => kit.round(.28, .03, {sides: 40, ink: 1}), {tone: .58}); slot(kit, 1.625, .92); windows(kit, 34, .464, 1.3, 'r', 2, .04); windows(kit, 34, .464, 1.16, 'r', 3, .03);
  // Farms in rings behind, round the shaft.
  strut(kit, [0, 0, -1.05], [0, 0, -2.2], .07, .6, .6); for (const [z, r] of [[-1.34, .8], [-1.62, .66], [-1.9, .52]]) { kit.on({tone: .68}, () => turn(kit, [[r - .1, z + .05], [r, z + .075], [r + .05, z], [r, z - .075], [r - .1, z - .05]], {sides: 56, closed: true, ink: [.5, .9, .9, .5, .4], ribs: 24, rib: .3})); windows(kit, 44, r - .05, z + .066, 'z', r * 9, .02); round(kit, 4, () => strut(kit, [.06, 0, z], [r - .08, 0, z], .018)); }
  put(kit, [0, 0, -2.14], () => kit.round(.17, .16, {sides: 20, ink: .8}), {tone: .78}); for (const a of [.5, .5 + Math.PI]) kit.on({m: M.chain(M.move(0, 0, -2.14), M.rz(a))}, () => panel(kit, .18, .7, .22));
}

// ---- A Dodec: twelve five-sided faces, each a deck within a frame, one of them the way in ---------------------------------------------------
function dodec(kit) {
  const g = (1 + Math.sqrt(5)) / 2, corners = []; for (const a of [1, -1]) for (const b of [1, -1]) { for (const c of [1, -1]) corners.push([a, b, c]); corners.push([0, a / g, b * g], [a / g, b * g, 0], [a * g, 0, b / g]); }
  // Turned so that one face looks at you, a corner of it up.
  const face = V.norm([0, g, 1]), x = [1, 0, 0], y = V.cross(face, x), k = 1.22 / Math.sqrt(3), spin = ([a, b, c]) => { const p = [a, b, c]; return [V.dot(p, x) * k, V.dot(p, y) * k, V.dot(p, face) * k]; }, v = corners.map(spin), normals = []; for (const [a, b] of [[1, g], [1, -g], [-1, g], [-1, -g]]) normals.push([a, 0, b], [0, b, a], [b, a, 0]);
  normals.map((n) => V.norm(spin(n))).forEach((n, index) => {
    const reach = Math.max(...v.map((p) => V.dot(p, n))), on = v.filter((p) => V.dot(p, n) > reach - .01), c = V.mul(on.reduce(V.add, [0, 0, 0]), .2), u = V.norm(V.sub(on[0], c)), w = V.cross(n, u), loop = on.sort((a, b) => Math.atan2(V.dot(V.sub(a, c), w), V.dot(V.sub(a, c), u)) - Math.atan2(V.dot(V.sub(b, c), w), V.dot(V.sub(b, c), u))), front = n[2] > .99;
    const grow = (s, lift) => loop.map((p) => V.add(V.add(c, V.mul(V.sub(p, c), s)), V.mul(n, lift))), fan = (q) => { for (let i = 1; i < q.length - 1; i++) kit.triangle(q[0], q[i], q[i + 1], n); }, wall = (low, high) => low.forEach((a, i) => { const b = low[(i + 1) % 5], d = high[i], e = high[(i + 1) % 5]; let m = V.cross(V.sub(b, a), V.sub(d, a)); if (V.dot(m, V.sub(a, c)) < 0) m = V.mul(m, -1); kit.quad(a, b, e, d, m); });
    // The frame, the deck let into it, and what stands on the deck.
    const a = grow(1, 0), b = grow(.86, .03), d = grow(.8, -.03); kit.on({tone: .9}, () => wall(a, b)); kit.line(a, 1, true); kit.line(b, .9, true); kit.on({tone: .4}, () => { wall(b, d); fan(d); }); kit.line(d, .5, true);
    const A = V.norm(V.sub(loop[0], c)), B = V.cross(n, A), spot = (s, t, h) => V.add(V.add(c, V.add(V.mul(A, s), V.mul(B, t))), V.mul(n, h)), place = (s, t, h) => [...A, 0, ...B, 0, ...n, 0, ...spot(s, t, h), 1];
    if (front) { kit.on({m: place(0, 0, 0), tone: .7}, () => turn(kit, [[.3, .13], [.38, .1], [.42, .02], [.44, -.04]], {sides: 40, ink: [1, .8, .6, .4], ribs: 10})); put(kit, [0, 0, V.dot(c, n) + .13], () => kit.round(.3, .03, {sides: 40, ink: 1}), {tone: .58}); slot(kit, V.dot(c, n) + .155, .94); return; }
    for (let i = 0; i < 5; i++) { const p = V.mix(d[i], d[(i + 1) % 5], .5); kit.line([V.add(d[i], V.mul(n, .002)), spot(0, 0, -.028)], .45); strut(kit, p, spot(0, 0, .02), .016, .85); }
    kit.on({m: place(0, 0, -.03), tone: .78}, () => { turn(kit, [[.1, .1], [.2, .08], [.24, 0]], {sides: 5, ink: .9}); kit.on({tone: .6}, () => turn(kit, [[.02, .12], [.1, .1]], {sides: 5, ink: .5})); });
    for (let i = 0; i < 26; i++) { const t = hash(index, i, 1) * TAU, r = .28 + hash(index, i, 2) * .24, s = .012 + hash(index, i, 3) * .03; kit.on({m: M.mul(place(Math.cos(t) * r, Math.sin(t) * r, -.024), M.rz(Math.round(hash(index, i, 4) * 5) * .628))}, () => pane(kit, s, .012)); }
  });
}

// ---- An asteroid base: the docks let into the rock, with what's been built on it ------------------------------------------------------------
const smooth = (p) => { const i = p.map(Math.floor), f = p.map((x, k) => { const t = x - i[k]; return t * t * (3 - 2 * t); }), at = (x, y, z) => hash(i[0] + x, i[1] + y, i[2] + z), mix = (a, b, t) => a + (b - a) * t; return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), f[0]), mix(at(0, 1, 0), at(1, 1, 0), f[0]), f[1]), mix(mix(at(0, 0, 1), at(1, 0, 1), f[0]), mix(at(0, 1, 1), at(1, 1, 1), f[0]), f[1]), f[2]); };
function asteroid(kit) {
  // The rock, its front ground flat for the docks.
  const N = 64, H = 40, shape = (lat, lon) => { const a = lat / H * Math.PI, b = lon / N * TAU, n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]; let r = 1.12 + (smooth(n.map((x) => x * 1.7 + 4)) - .5) * .62 + (smooth(n.map((x) => x * 4.1 + 9)) - .5) * .26 + (smooth(n.map((x) => x * 9 + 2)) - .5) * .09; const p = [n[0] * r * 1.28, n[1] * r * .98, n[2] * r * 1.1], flat = Math.max(0, 1 - Math.hypot(p[0], p[1]) / .62); if (n[2] > 0) p[2] = p[2] + (.98 - p[2]) * Math.min(1, flat * 3); return p; }, grid = Array.from({length: H + 1}, (_, i) => Array.from({length: N}, (_, j) => shape(i, j)));
  for (let i = 0; i < H; i++) for (let j = 0; j < N; j++) { const [a, b, c, d] = [grid[i][j], grid[i][(j + 1) % N], grid[i + 1][(j + 1) % N], grid[i + 1][j]]; for (const t of [[a, b, c], [a, c, d]]) { let n = V.cross(V.sub(t[1], t[0]), V.sub(t[2], t[0])); if (V.dot(n, t[0]) < 0) n = V.mul(n, -1); kit.on({tone: .42 + smooth(t[0].map((x) => x * 3 + 7)) * .22}, () => kit.triangle(...t, n)); } }
  // Cracks and ledges, so it reads as stone.
  for (let k = 0; k < 46; k++) { let i = 3 + Math.floor(hash(k, 1) * (H - 6)), j = Math.floor(hash(k, 2) * N); const walk = [grid[i][j]]; for (let s = 0; s < 4 + hash(k, 3) * 5; s++) { i = Math.max(1, Math.min(H - 1, i + Math.round(hash(k, s, 4) * 2 - 1))); j = (j + (hash(k, 5) > .5 ? 1 : N - 1)) % N; walk.push(grid[i][j]); } kit.line(walk.map((p) => V.mul(p, 1.004)), .3 + hash(k, 6) * .35); }
  // The docks.
  kit.on({tone: .78}, () => turn(kit, [[.34, 1.3], [.47, 1.24], [.52, 1.1], [.52, .8], [.66, .72]], {sides: 40, ink: [1, .9, .6, .9, .6], ribs: 10, rib: .45})); put(kit, [0, 0, 1.3], () => kit.round(.34, .03, {sides: 40, ink: 1}), {tone: .56}); slot(kit, 1.325, 1.06); windows(kit, 36, .524, 1.0, 'r', 1, .07); round(kit, 5, () => slab(kit, .16, .13, .34, [.6, 0, .92], {tone: .62, corner: .02}));
  // Towers, tanks and dishes standing on the rock, and lights in its side.
  const stand = (lat, lon, build) => { const p = shape(lat, lon), up = V.norm(p), side = V.norm(V.cross([0, 1, 0], up)), over = V.cross(up, side); kit.on({m: [...side, 0, ...over, 0, ...up, 0, ...V.mul(p, .985), 1]}, build); };
  stand(8, 12, () => { slab(kit, .34, .26, .16, [0, 0, .06], {tone: .7, corner: .03}); slab(kit, .12, .12, .3, [.06, .02, .26], {tone: .86}); lit(kit, .08, .012, .012, [.06, -.044, .32]); strut(kit, [-.08, 0, .1], [-.08, 0, .52], .012); lit(kit, .03, .03, .03, [-.08, 0, .53]); }); stand(13, 5, () => { slab(kit, .22, .3, .12, [0, 0, .04], {tone: .66}); for (const y of [-.08, .08]) put(kit, [0, y, .16], () => kit.round(.06, .16, {sides: 14, ink: .7}), {tone: .88}); });
  stand(11, 24, () => { slab(kit, .26, .2, .12, [0, 0, .04], {tone: .68}); turned(kit, [0, 0, .22], M.rx(-.5), () => kit.round(.15, .04, {sides: 22, ink: .9}), {tone: .86}); strut(kit, [0, 0, .08], [0, 0, .22], .02); }); stand(30, 9, () => { slab(kit, .3, .18, .14, [0, 0, .05], {tone: .7}); lit(kit, .2, .012, .012, [0, -.093, .08]); }); stand(28, 25, () => slab(kit, .24, .24, .16, [0, 0, .06], {tone: .74}));
  for (let i = 0; i < 60; i++) stand(9 + hash(i, 7) * 22, hash(i, 8) * 32, () => put(kit, [0, 0, .03], () => pane(kit, .014 + hash(i, 9) * .03, .014)));
}

// ---- A megaship: the bridge at the bow, holds along a spine, and her drives ------------------------------------------------------------------
function megaship(kit) {
  // Seen from above and below she's narrow; everything hangs off the spine.
  for (const [x, y] of [[-.1, -.1], [.1, -.1], [-.1, .1], [.1, .1]]) strut(kit, [x, y, -1.9], [x, y, 1.7], .026, .8, .6); for (let i = 0; i < 18; i++) { const z = -1.85 + i * .2; for (const [a, b] of [[[-.1, -.1], [.1, .1]], [[.1, -.1], [-.1, .1]]]) kit.line([[...a, z], [...b, z + .2]], .4); }
  // The bow: a blunt prow under a stepped bridge.
  kit.on({m: M.chain(M.move(0, 0, 0), M.ry(-Math.PI / 2)), tone: .7}, () => kit.cut([[1.5, -.26], [2.2, -.2], [2.46, -.02], [2.34, .14], [1.5, .2]], .52, {bevel: .04, ink: 1})); kit.on({m: M.ry(-Math.PI / 2), tone: .84}, () => kit.cut([[1.54, .2], [2.02, .2], [1.94, .4], [1.6, .44]], .4, {bevel: .03, ink: .9})); slab(kit, .3, .05, .02, [0, .33, 1.99], {kind: 'visor'}); lit(kit, .26, .02, .012, [0, .27, 2.015]); strut(kit, [.1, .42, 1.66], [.1, .74, 1.62], .014); strut(kit, [-.08, .42, 1.7], [-.08, .6, 1.7], .012); lit(kit, .03, .03, .03, [.1, .75, 1.62]);
  // Holds, in racks of four round the spine.
  for (let i = 0; i < 5; i++) { const z = 1.14 - i * .46; for (const [x, y] of [[.3, .2], [-.3, .2], [.3, -.2], [-.3, -.2]]) { slab(kit, .34, .32, .4, [x, y, z], {tone: [.74, .52, .62][(i + (x > 0) + (y > 0)) % 3], corner: .04}); for (const k of [-.1, 0, .1]) kit.line([[x + Math.sign(x) * .172, y - .12, z + k], [x + Math.sign(x) * .172, y + .12, z + k]], .45); } slab(kit, .74, .06, .05, [0, 0, z + .23], {tone: .9}); slab(kit, .06, .74, .05, [0, 0, z + .23], {tone: .9}); lit(kit, .03, .03, .03, [.36, 0, z + .23]); lit(kit, .03, .03, .03, [-.36, 0, z + .23]); }
  // Pads out on arms amidships.
  kit.both(() => { slab(kit, .5, .07, .14, [.66, .02, .34], {tone: .7}); plan(kit, [[.84, .02], [1.36, .02], [1.36, .72], [.84, .72]], .06, .05, {tone: .42, ink: 1}); kit.line([[.92, .09, .12], [1.28, .09, .12], [1.28, .09, .62], [.92, .09, .62]], .85, true); for (const x of [.86, 1.34]) for (const z of [.06, .37, .68]) lit(kit, .025, .02, .04, [x, .092, z]); });
  // Her drives, in a block of six.
  slab(kit, .86, .7, .5, [0, 0, -1.72], {tone: .58, corner: .1, bevel: .03, ink: 1}); slab(kit, .5, .86, .34, [0, 0, -1.66], {tone: .72, corner: .06, bevel: .02}); kit.both(() => { slab(kit, .14, .5, .6, [.52, 0, -1.6], {tone: .8, corner: .04}); for (let i = 0; i < 4; i++) kit.line([[.592, -.18, -1.4 - i * .1], [.592, .18, -1.4 - i * .1]], .55); });
  for (const x of [-.27, 0, .27]) for (const y of [-.19, .19]) { put(kit, [x, y, -2.06], () => kit.round(.1, .24, {sides: 20, r2: .125, ink: .9}), {tone: .42}); turned(kit, [x, y, -2.19], M.ry(Math.PI), () => kit.round(.085, .012, {sides: 18, ink: 1}), {kind: 'lit'}); }
}

// ---- A construction site: frames going up round the core, cranes over them, and pads for the haulers ------------------------------------------
function site(kit) {
  const beam = (a, b, r = .022, tone = .8) => strut(kit, a, b, r, tone, .55), R = .98;
  kit.on({tone: .7}, () => turn(kit, [[.08, 1.2], [.26, 1.14], [.3, .9], [.3, -.9], [.26, -1.14], [.08, -1.2]], {sides: 24, ink: [.6, .9, .7, .7, .9, .6], ribs: 8, rib: .45})); for (const z of [.6, .2, -.2, -.6]) windows(kit, 20, .304, z, 'r', z + 3, .05);
  // Four square frames, tied together, the last of them not finished.
  const frames = [-1.02, -.34, .34, 1.02], ring = [[R, R], [-R, R], [-R, -R], [R, -R]]; frames.forEach((z, i) => ring.forEach(([x, y], k) => { const [p, q] = ring[(k + 1) % 4]; if (i === 3 && k === 0) { beam([x, y, z], [x + (p - x) * .34, y + (q - y) * .34, z]); return; } beam([x, y, z], [p, q, z]); beam([x * .24, y * .24, z], [x, y, z], .016, .7); if (i < 3 && !(i === 2 && k === 0)) { beam([x, y, z], [x, y, frames[i + 1]]); kit.line([[x, y, z], [p, q, frames[i + 1]]], .4); } }));
  // Plating where it's done.
  for (const [x, y, z, across] of [[.5, -R, -.68, 1], [-.5, -R, -.68, 1], [-.5, -R, 0, 1], [R, -.5, -.68, 0], [R, .5, -.68, 0], [-R, -.5, -.68, 0], [-R, .5, -.68, 0], [-R, -.5, 0, 0], [.5, R, -.68, 1]]) slab(kit, across ? .9 : .05, across ? .05 : .9, .6, [x, y, z], {tone: .6, corner: .02, ink: .9});
  // Cargo waiting, and the pads it comes in by.
  for (let i = 0; i < 9; i++) slab(kit, .2, .18, .26, [.46 * (i % 3 - 1), -.62 + Math.floor(i / 3) * .0 + (i % 2) * .19, -.2 + Math.floor(i / 3) * .42], {tone: [.5, .8, .64][i % 3]}); kit.both(() => { beam([.98, -.2, 0], [1.34, -.2, 0], .03); plan(kit, [[1.3, -.4], [1.86, -.4], [1.86, .4], [1.3, .4]], -.2, .05, {tone: .42, ink: 1}); kit.line([[1.38, -.17, -.3], [1.78, -.17, -.3], [1.78, -.17, .3], [1.38, -.17, .3]], .85, true); for (const x of [1.32, 1.84]) for (const z of [-.36, 0, .36]) lit(kit, .025, .02, .04, [x, -.165, z]); });
  // Two cranes along the top, with their loads.
  for (const [x, z, reach] of [[-.5, -.1, .62], [.42, .62, -.5]]) { beam([x, R, z], [x, R + .46, z], .028, .95); beam([x - reach * .35, R + .4, z], [x + reach, R + .4, z], .022, .95); kit.line([[x, R + .46, z], [x + reach, R + .4, z]], .7); kit.line([[x + reach * .8, R + .4, z], [x + reach * .8, R + .1, z]], .8); slab(kit, .16, .1, .16, [x + reach * .8, R + .06, z], {tone: .9}); lit(kit, .035, .035, .035, [x, R + .48, z]); }
}

// ---- A settlement: domes and sheds round a pad, its mast and its tanks, on open ground -------------------------------------------------------
function settlement(kit) {
  const building = (x, z, w, d, h, angle = 0, tone = .7) => turned(kit, [x, 0, z], M.ry(angle), () => { slab(kit, w, h, d, [0, h / 2, 0], {tone, corner: Math.min(.08, h * .3), bevel: .02, ink: .9}); slab(kit, w * .6, .06, d * .6, [0, h + .02, 0], {tone: .86}); for (let i = 0; i < 3; i++) lit(kit, w * .16, .03, .008, [w * (i - 1) * .28, h * .56, d / 2 + .002]); lit(kit, .05, .1, .008, [0, .06, d / 2 + .004]); });
  // The pad, its markings, and the road from it.
  plan(kit, [[-.5, -.2], [-.2, -.5], [.6, -.5], [.9, -.2], [.9, .7], [.6, 1], [-.2, 1], [-.5, .7]].map(([x, z]) => [x + .34, z + .3]), .05, .1, {tone: .44, ink: 1, bevel: .03}); kit.line([[.04, .104, .0], [1.04, .104, .0], [1.04, .104, 1.1], [.04, .104, 1.1]], .85, true); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, b = (i + .55) / 24 * TAU; kit.line([[.54 + Math.cos(a) * .34, .104, .55 + Math.sin(a) * .34], [.54 + Math.cos(b) * .34, .104, .55 + Math.sin(b) * .34]], .7); } for (const [x, z] of [[-.1, .1], [-.1, 1], [1.18, .1], [1.18, 1], [.54, -.16], [.54, 1.26]]) lit(kit, .04, .04, .04, [x, .12, z]);
  // Where they live: two domes joined by a passage.
  for (const [x, z, r] of [[-.95, .2, .44], [-.72, -.72, .34]]) kit.on({m: M.chain(M.move(x, 0, z), M.rx(-Math.PI / 2)), tone: .68}, () => { const arch = Array.from({length: 7}, (_, i) => { const a = i / 6 * Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r * .72]; }); turn(kit, arch, {sides: 24, ink: [1, 0, 0, .6, 0, 0, 0], ribs: 8, rib: .55}); kit.on({kind: 'visor'}, () => turn(kit, [[r * .5, r * .645], [r * .3, r * .7], [.01, r * .735]], {sides: 24, ink: [1, 0, 0]})); windows(kit, 12, r * .985, r * .16, 'r', r * 7, .01); });
  strut(kit, [-.86, .12, -.18], [-.78, .12, -.42], .09, .6, .6);
  building(.34, -.86, .7, .42, .34, .08); building(1.1, -.74, .42, .5, .5, -.3, .62); building(-.2, -1.3, .5, .3, .24, .2, .74);
  // Tanks, the power tower, and the mast with its dish.
  for (let i = 0; i < 3; i++) { turned(kit, [1.5, .22, -.06 + i * .28], M.ry(Math.PI / 2), () => kit.round(.12, .42, {sides: 18, ink: .8, bevel: .25}), {tone: .84}); slab(kit, .3, .1, .05, [1.5, .05, -.06 + i * .28], {tone: .5}); }
  turned(kit, [-1.3, .42, -.5], FLAT, () => kit.round(.1, .84, {sides: 8, ink: .9, r2: .06}), {tone: .7}); for (const y of [.5, .64, .78]) turned(kit, [-1.3, y, -.5], FLAT, () => kit.round(.15, .03, {sides: 8, ink: .9}), {tone: .95}); lit(kit, .05, .05, .05, [-1.3, .88, -.5]);
  strut(kit, [.78, 0, -1.2], [.78, 1.16, -1.2], .022, .9); for (const a of [.3, 2.4, 4.5]) kit.line([[.78, .9, -1.2], [.78 + Math.cos(a) * .3, 0, -1.2 + Math.sin(a) * .3]], .55); turned(kit, [.78, .94, -1.14], M.rx(-.35), () => kit.round(.15, .035, {sides: 20, ink: .9}), {tone: .86}); lit(kit, .04, .04, .04, [.78, 1.18, -1.2]);
  // The ground it stands on, in one broad plate, with the perimeter's lamps.
  const edge = Array.from({length: 10}, (_, i) => { const a = (i + .5) / 10 * TAU; return [.1 + Math.cos(a) * (1.86 + (i % 3) * .08), -.04 + Math.sin(a) * (1.7 + (i % 2) * .1)]; }); plan(kit, edge, -.03, .06, {tone: .3, ink: .8}); for (const [x, z] of edge) { strut(kit, [x * .95, 0, z * .95], [x * .95, .16, z * .95], .012, .8); lit(kit, .03, .03, .03, [x * .95, .17, z * .95]); }
}

export const StationModels = {orbis, ocellus, dodec, asteroid, megaship, site, settlement};
