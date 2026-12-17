// The smaller craft and ports (5.9.2), in the same hologram as the Rhino, shaped by eye after the game's own screenshots:
// the Scarab, the Scorpion, the Nomad, the Condor fighter, an outpost and a planet's port. Metres near enough for the
// craft; z is forward, y up, and what drives stands on y = 0.
import {M, V, TAU} from './holo.js';

const ALONG = M.ry(-Math.PI / 2), ACROSS = M.ry(Math.PI / 2), FLAT = M.rx(Math.PI / 2), BACK = M.ry(Math.PI);
// A shape drawn as (forward, up) and set on its side, or drawn from above as (across, forward).
const side = (kit, shape, wide, {at = 0, tone = .7, ...options} = {}) => kit.on({m: M.chain(M.move(at, 0, 0), ALONG), tone}, () => kit.cut(shape, wide, {bevel: .03, ...options}));
const plan = (kit, shape, y, thick, {tone = .7, ...options} = {}) => kit.on({m: M.chain(M.move(0, y, 0), FLAT), tone}, () => kit.cut(shape, thick, {bevel: .03, ...options}));
const put = (kit, at, build, more = {}) => kit.on({m: M.move(...at), ...more}, build), turned = (kit, at, turn, build, more = {}) => kit.on({m: M.chain(M.move(...at), turn), ...more}, build);
const slab = (kit, w, h, d, at, {tone = .7, kind = 'solid', ...options} = {}) => kit.on({m: M.move(...at), tone, kind}, () => kit.box(w, h, d, {bevel: .015, ...options}));
const lit = (kit, w, h, d, at) => slab(kit, w, h, d, at, {kind: 'lit', ink: 0, corner: .01, bevel: .004});
const lamp = (kit, w, h, depth = .08) => { kit.on({tone: .45}, () => kit.box(w + .07, h + .06, depth, {bevel: .015})); lit(kit, w, h, .02, [0, 0, depth / 2 + .005]); };
const strut = (kit, a, b, r, tone = .9, ink = 0) => kit.on({tone}, () => kit.tube([a, b], r, {ink}));
// A flat panel through these points with its edge drawn, turned to face away from `from`.
function panel(kit, points, from, ink = .9) {
  let n = [0, 0, 0]; points.forEach((a, i) => { n = V.add(n, V.cross(a, points[(i + 1) % points.length])); }); n = V.norm(n);
  const c = V.mul(points.reduce(V.add, [0, 0, 0]), 1 / points.length); if (V.dot(n, V.sub(c, from)) < 0) n = V.mul(n, -1);
  // Glass takes the light as though it were bowed a little, or a flat pane would pass for plating.
  const lean = points.map((p) => kit.kind === 'visor' ? V.norm(V.add(n, V.mul(V.norm(V.sub(p, c)), .55))) : n);
  for (let i = 1; i < points.length - 1; i++) kit.triangle(points[0], points[i], points[i + 1], lean[0], lean[i], lean[i + 1]); if (ink) kit.line(points, ink, true);
}
// A hull of such panels from its right-hand corners: "-name" is that corner on the left. A panel named on one side only is
// built on both.
function hull(kit, corners, faces, middle) {
  const at = (name) => { const [x, y, z] = corners[name.replace('-', '')]; return [name[0] === '-' ? -x : x, y, z]; }, flip = (name) => name[0] === '-' ? name.slice(1) : `-${name}`;
  for (const [names, more = {}] of faces) { const list = names.split(' '); kit.on(more, () => { panel(kit, list.map(at), middle, more.ink); if (list.some((n) => !list.includes(flip(n)))) panel(kit, list.map((n) => at(flip(n))), middle, more.ink); }); }
}

// ---- Wheels ------------------------------------------------------------------------------------------------------------
// A tyre with ribs round it (or lugs across it), a lit rim and a hub on both faces. Built round its middle, rolling about x.
function wheel(kit, r, wide, {ribs = 4, lugs = 0} = {}) {
  kit.on({m: ACROSS, tone: .34}, () => kit.round(r, wide, {sides: 36, bevel: .16, ink: .5}));
  for (let i = 0; i < ribs; i++) { const x = (i / (ribs - 1 || 1) - .5) * wide * .62; kit.line(Array.from({length: 33}, (_, k) => [x, Math.cos(k / 32 * TAU) * r * 1.006, Math.sin(k / 32 * TAU) * r * 1.006]), .34); }
  for (let k = 0; k < (lugs || 14); k++) {
    const a = k / (lugs || 14) * TAU, b = a + .16, p = (angle, x, d) => [x, Math.cos(angle) * d, Math.sin(angle) * d];
    kit.line(lugs ? [p(b, -wide / 2, r * .9), p(b, -wide * .34, r * 1.012), p(a, 0, r * 1.012), p(b, wide * .34, r * 1.012), p(b, wide / 2, r * .9)] : [p(a, -wide / 2, r * .84), p(a, -wide * .36, r)], lugs ? .62 : .4);
  }
  for (const face of [1, -1]) kit.on({m: M.chain(M.move(face * (wide / 2 - .006), 0, 0), face > 0 ? ACROSS : M.ry(-Math.PI / 2))}, () => {
    kit.on({kind: 'lit'}, () => kit.round(r * .7, .03, {sides: 30})); put(kit, [0, 0, .012], () => kit.round(r * .64, .034, {sides: 30}), {tone: .62}); put(kit, [0, 0, .026], () => kit.round(r * .46, .03, {sides: 24}), {tone: .28});
    for (let k = 0; k < 5; k++) kit.on({m: M.chain(M.rz(k * TAU / 5 + .3), M.move(0, r * .3, .05)), tone: .85}, () => kit.box(r * .15, r * .3, .04, {bevel: .01})); put(kit, [0, 0, .06], () => kit.round(r * .17, .07, {sides: 8}), {tone: 1});
  });
}
const rolling = (list, r) => (time, still) => { const bones = [M.id()]; list.forEach(([, z], i) => { bones[1 + i] = M.chain(M.move(0, r, z), M.rx(still ? 0 : time * .92 / r), M.move(0, -r, -z)); }); return bones; };
const wheels = (kit, list, r, wide, options) => list.forEach(([across, z], i) => { for (const x of across) for (const sign of [1, -1]) kit.on({bone: 1 + i, m: M.move(sign * x, r, z)}, () => wheel(kit, r, wide, options)); });

// ---- The Scarab: a round glass cab on a twin-wheeled front, its works in a hump behind, the last wheels out on long legs ------------
const SCARAB = {r: .52, wide: .42, at: [[[.94, 1.7], 1.75], [[1.5], -.72], [[1.62], -2.5]]};
function scarab(kit) {
  // The cab: a drum of glass between two hoops, squared off in front.
  const C = [0, 1.66, 1.08], R = .74, from = -.72, to = 2.5, squared = (a) => 1 + .1 * Math.max(0, Math.cos(a)) ** 2 * (1 + Math.cos(4 * a)) / 2;
  const round = (x, r, a) => [x, C[1] + Math.sin(a) * r, C[2] + Math.cos(a) * r];
  kit.on({kind: 'visor'}, () => {
    const n = 30, p = (i, x) => { const a = from + (to - from) * i / n; return round(x, (R - .03) * squared(a) + (Math.abs(x) > .5 ? -.05 : 0), a); };
    for (let i = 0; i < n; i++) { const a = from + (to - from) * (i + .5) / n; for (const [l, r] of [[-.64, -.5], [-.5, .5], [.5, .64]]) kit.quad(p(i, l), p(i, r), p(i + 1, r), p(i + 1, l), [0, Math.sin(a), Math.cos(a)]); }
  });
  kit.both(() => {
    turned(kit, [.63, C[1], C[2]], ACROSS, () => kit.round(R - .05, .03, {sides: 40, ink: .4}), {kind: 'visor'});
    kit.on({tone: 1}, () => { kit.tube(Array.from({length: 40}, (_, i) => round(.68, R, i / 40 * TAU)), .062, {closed: true, ink: .5}); kit.tube(Array.from({length: 27}, (_, i) => { const a = from + (to - from) * i / 26; return round(.52, R * squared(a), a); }), .04); });
  });
  for (const [a, r] of [[.02, .045], [1.12, .05], [2.0, .045]]) { const k = R * squared(a) * 1.005; strut(kit, round(-.6, k, a), round(.6, k, a), r, 1); }
  put(kit, [0, 1.3, .98], () => kit.box(.5, .62, .5, {bevel: .04}), {tone: .3}); slab(kit, .9, .1, .62, [0, 2.4, .86], {tone: .85});
  // Its chin: a slatted bumper, with the lamps at its corners.
  for (let i = 0; i < 5; i++) { const y = .98 - i * .075, w = .66 - i * .03, z = 1.78 - i * .05; kit.on({tone: .9}, () => kit.tube([[-w, y + .02, z - .24], [-w * .8, y, z], [w * .8, y, z], [w, y + .02, z - .24]], .03)); }
  slab(kit, 1.2, .34, .5, [0, .84, 1.42], {tone: .42});
  kit.both(() => {
    turned(kit, [.52, 1.08, 1.8], M.ry(.18), () => lamp(kit, .26, .1));
    turned(kit, [.78, 1.82, 1.5], M.ry(.2), () => { kit.on({tone: .6}, () => kit.round(.1, .14, {sides: 14})); put(kit, [0, 0, .075], () => kit.round(.075, .02, {sides: 14}), {kind: 'lit'}); });
    turned(kit, [.8, 1.46, 1.36], FLAT, () => { kit.on({tone: .9}, () => kit.round(.13, .6, {sides: 16})); for (const z of [-.2, 0, .2]) put(kit, [0, 0, z], () => kit.round(.145, .06, {sides: 16}), {tone: .6}); });
  });
  // The hump behind: its back falls away to the tail, with a mast in front of it and louvres down its sides.
  side(kit, [[.5, 1.14], [.5, 2.3], [.16, 2.5], [-.7, 2.42], [-1.5, 2.12], [-1.86, 1.82], [-1.78, 1.5], [-.9, 1.18]], 1.02, {bevel: .1, tone: .66}); side(kit, [[.9, .86], [.8, 1.18], [-1.0, 1.24], [-1.2, 1.02], [-.5, .84]], .72, {tone: .36});
  kit.both(() => {
    side(kit, [[.3, 1.4], [.3, 2.16], [-.5, 2.2], [-1.2, 1.98], [-1.3, 1.62], [-.8, 1.4]], .16, {at: .56, bevel: .05, tone: .86});
    for (let i = 0; i < 4; i++) turned(kit, [.66, 1.8 - i * .012, -.3 - i * .18], ACROSS, () => kit.box(.1, .34, .05, {bevel: .01}), {tone: .42});
    side(kit, [[.14, 1.56], [.14, 2.06], [-.14, 2.06], [-.14, 1.56]], .1, {at: .64, bevel: .02, tone: .5});
  });
  turned(kit, [0, 1.84, -1.82], M.chain(M.rx(.5), BACK), () => { kit.on({tone: .5}, () => kit.box(.78, .34, .07, {bevel: .02})); lit(kit, .5, .07, .02, [0, .06, .045]); for (const y of [-.03, -.1]) slab(kit, .62, .035, .04, [0, y, .045], {tone: .95}); });
  put(kit, [-.3, 2.62, .34], () => { kit.on({m: FLAT, tone: .85}, () => kit.round(.13, .5, {sides: 14})); put(kit, [0, .28, 0], () => kit.on({m: FLAT}, () => kit.round(.17, .12, {sides: 14})), {tone: .55}); lit(kit, .1, .04, .1, [0, .36, 0]); });
  // The guns on the roof: two short barrels on a crossbar.
  put(kit, [.1, 2.52, -.28], () => {
    kit.on({m: FLAT, tone: .5}, () => kit.round(.24, .1, {sides: 22})); slab(kit, .3, .22, .4, [0, .15, 0], {tone: .85}); strut(kit, [-.42, .2, .04], [.42, .2, .04], .055, .8);
    for (const x of [-.42, .42]) { slab(kit, .17, .17, .42, [x, .2, .06], {tone: .62}); strut(kit, [x, .2, .2], [x, .2, .66], .045, .95); put(kit, [x, .2, .6], () => kit.round(.075, .16, {sides: 12}), {tone: 1}); }
  });
  // Thrusters: a drum each side, held out on an arm.
  kit.both(() => {
    kit.on({tone: .6}, () => kit.tube([[.6, 2.02, .12], [.98, 2.16, .16], [1.22, 2.02, .22]], .085, {ink: .5}));
    put(kit, [1.4, 2.0, .24], () => kit.on({m: M.chain(M.rz(.14), FLAT)}, () => {
      kit.on({tone: .88}, () => kit.round(.2, .52, {sides: 20, ink: .9})); for (const z of [-.34, .34]) put(kit, [0, 0, z], () => kit.round(.175, .2, {sides: 20}), {tone: .3});
      for (const z of [-.2, .2]) put(kit, [0, 0, z], () => kit.round(.215, .05, {sides: 20}), {tone: 1}); put(kit, [0, 0, .445], () => kit.round(.11, .02, {sides: 16}), {kind: 'lit'});
    }));
  });
  // Legs. In front a knuckle hangs between each pair of wheels; the two behind trail on jointed ones.
  kit.both(() => {
    kit.on({tone: .85}, () => kit.tube([[.5, 1.14, .96], [.92, 1.24, 1.3], [1.3, 1.1, 1.62]], .11, {ink: .6})); put(kit, [1.31, 1.06, 1.66], () => kit.on({m: FLAT}, () => kit.round(.16, .24, {sides: 16})), {tone: 1});
    slab(kit, .22, .56, .24, [1.32, .74, 1.74], {tone: .62}); strut(kit, [1.0, .52, 1.75], [1.64, .52, 1.75], .085, .5); for (const y of [.36, .7]) strut(kit, [1.14, y, 1.75], [1.5, y, 1.75], .04, .95);
    for (const [hip, knee, x, z] of [[[.46, 1.16, .02], [1.02, 1.12, -.34], 1.2, -.72], [[.46, 1.2, -.78], [1.06, 1.16, -1.72], 1.32, -2.5]]) {
      kit.on({tone: .8}, () => kit.tube([hip, knee], .095, {ink: .6})); put(kit, knee, () => kit.on({m: ACROSS}, () => kit.round(.145, .2, {sides: 16})), {tone: 1});
      kit.on({tone: .62}, () => kit.tube([knee, [x, .74, z + .1], [x, .52, z]], .08, {ink: .5})); strut(kit, [x, .52, z], [x + .2, .52, z], .1, .5); strut(kit, V.add(hip, [0, .22, -.04]), V.add(V.mix(hip, knee, .8), [0, .12, 0]), .035, 1);
    }
  });
  wheels(kit, SCARAB.at, SCARAB.r, SCARAB.wide);
}

// ---- The Scorpion: a faceted cab on a shield of armour, four big guarded wheels, the back pair on long trailing arms -------------------
const SCORPION = {r: .62, wide: .56, at: [[[1.62], 1.2], [[1.95], -2.35]]};
function scorpion(kit) {
  const c = {chin: [.4, .78, 2.02], nose: [.5, 1.2, 2.26], brow: [.4, 2.02, 1.34], sill: [1.02, 1.36, 1.16], pillar: [.74, 2.08, .5], wing: [1.3, 1.46, .6], flank: [1.22, 1.5, -.42], low: [1.08, .92, .76], low2: [1.0, .92, -.46], deck: [.52, 2.1, -.3],
    spine: [.36, 1.86, -1.3], tail: [.46, 1.6, -1.86], stern: [.5, 1.2, -1.98], under: [.38, .88, -1.72]};
  hull(kit, c, [
    ['nose brow -brow -nose', {kind: 'visor'}], ['nose sill pillar brow', {kind: 'visor'}], ['brow pillar -pillar -brow', {tone: .84}], ['chin nose -nose -chin', {tone: .72}], ['nose chin low sill', {tone: .6}], ['sill low wing', {tone: .5}], ['sill wing pillar', {tone: .78}],
    ['pillar wing flank deck', {tone: .7}], ['deck flank tail spine', {tone: .6}], ['pillar deck -deck -pillar', {tone: .86}], ['deck spine -spine -deck', {tone: .8}], ['spine tail -tail -spine', {tone: .72}], ['wing low low2 flank', {tone: .46}],
    ['flank low2 under stern', {tone: .42}], ['flank stern tail', {tone: .56}], ['tail stern -stern -tail', {tone: .6}], ['stern under -under -stern', {tone: .4}], ['chin low low2 under -under -low2 -low -chin', {tone: .28}],
  ], [0, 1.35, 0]);
  // Window bars, and what's in front: a padded nose, a bumper, a lamp in each cheek.
  kit.both(() => { for (const [a, b, r] of [['nose', 'brow', .045], ['nose', 'sill', .04], ['sill', 'pillar', .05], ['brow', 'pillar', .045]]) strut(kit, c[a], c[b], r, 1); strut(kit, V.mix(c.nose, c.sill, .5), V.mix(c.brow, c.pillar, .42), .03, 1); strut(kit, [.14, 1.21, 2.28], [.1, 2.03, 1.36], .028, 1); });
  for (const name of ['nose', 'brow', 'pillar']) strut(kit, c[name], [-c[name][0], c[name][1], c[name][2]], .045, 1);
  turned(kit, [0, .98, 2.2], M.rx(.5), () => { kit.on({tone: .92}, () => kit.box(.62, .34, .2, {bevel: .05, corner: .08})); for (const x of [-.15, 0, .15]) slab(kit, .05, .2, .04, [x, 0, .11], {tone: .4}); });
  kit.on({tone: 1}, () => { kit.tube([[-.66, .78, 1.9], [-.44, .7, 2.26], [.44, .7, 2.26], [.66, .78, 1.9]], .05); for (const x of [-.44, .44]) kit.tube([[x, .7, 2.26], [x * 1.04, 1.16, 2.36]], .032); });
  const arc = (r, a, b) => Array.from({length: 7}, (_, i) => { const t = a + (b - a) * i / 6; return [Math.cos(t) * r, Math.sin(t) * r]; });
  kit.both(() => {
    turned(kit, [.78, 1.1, 1.82], M.chain(M.ry(.66), M.rx(-.08)), () => { kit.on({tone: .8}, () => kit.cut([[-.34, -.16], [.3, -.2], [.36, .04], [.2, .18], [-.34, .12]], .12, {bevel: .03})); lit(kit, .34, .13, .02, [-.02, -.02, .07]); lit(kit, .46, .03, .03, [0, .13, .07]); });
    // The shield's raised triangle, and the vents along its edge.
    const n = V.norm(V.cross(V.sub(c.wing, c.pillar), V.sub(c.deck, c.pillar))), up = n[1] < 0 ? V.mul(n, -1) : n, on = (u, v) => V.add(V.mix(V.mix(c.pillar, c.deck, u), V.mix(c.wing, c.flank, u), v), V.mul(up, .012));
    kit.line([on(.2, .34), on(.84, .5), on(.4, .86)], .9, true); kit.line([on(.3, .45), on(.68, .53), on(.43, .75)], .55, true); for (let i = 0; i < 5; i++) kit.line([[1.16 - i * .006, 1.32, .5 - i * .13], [1.06 - i * .004, 1.02, .5 - i * .13]], .6);
    side(kit, [[.62, 1.06], [.56, 1.34], [-.2, 1.36], [-.26, 1.06]], .1, {at: 1.14, tone: .6});
    // A guard before and behind each wheel, bent to its tyre.
    for (const [x, z, lean] of [[1.62, 1.2, 0], [1.95, -2.35, .12]]) for (const [a, b] of [[.2, 1.12], [1.42, 2.34]]) kit.on({m: M.chain(M.move(x, .62, z), M.rx(-lean))}, () => { side(kit, [...arc(.67, a, b), ...arc(.78, b - .06, a + .06)], .66, {bevel: .035, tone: .78}); side(kit, [...arc(.79, a + .22, b - .22), ...arc(.84, b - .3, a + .3)], .34, {bevel: .015, tone: 1}); });
    // Arms: short and thick in front, long and jointed behind.
    kit.on({tone: .62}, () => kit.tube([[1.0, 1.16, .74], [1.22, .98, 1.02], [1.36, .62, 1.2]], .14, {ink: .6})); put(kit, [1.14, 1.06, .9], () => kit.on({m: ACROSS}, () => kit.round(.19, .24, {sides: 18})), {tone: 1}); strut(kit, [.96, 1.4, .72], [1.34, .94, 1.14], .05, 1);
    const hip = [1.02, 1.12, -.26], knee = [1.6, 1.0, -1.42];
    for (const [a, b, w] of [[hip, knee, .3], [knee, [1.68, .74, -2.2], .26]]) {
      const d = V.sub(b, a), long = Math.hypot(...d); turned(kit, V.mix(a, b, .5), M.chain(M.ry(Math.atan2(d[0], d[2])), M.rx(-Math.asin(d[1] / long))), () => { kit.on({tone: .68}, () => kit.box(w * .74, w, long * .92, {bevel: .04, corner: .07})); for (const t of [-.3, 0, .3]) slab(kit, w * .8, w * .8, .05, [0, 0, long * t], {tone: .4}); slab(kit, w * .3, w * 1.1, long * .6, [0, .01, 0], {tone: .95}); });
    }
    for (const [at, r] of [[hip, .22], [knee, .19]]) put(kit, at, () => kit.on({m: ACROSS}, () => kit.round(r, .34, {sides: 18})), {tone: 1}); strut(kit, [1.7, .62, -2.35], [1.9, .62, -2.35], .13, .5);
    turned(kit, [.24, 1.38, -2.0], BACK, () => lamp(kit, .3, .07, .06));
  });
  // The turret, on a stalk: the repeater one side, the launcher the other.
  put(kit, [0, 2.12, -.42], () => {
    kit.on({m: FLAT, tone: .5}, () => kit.round(.36, .16, {sides: 24})); put(kit, [0, .16, 0], () => kit.on({m: FLAT}, () => kit.round(.25, .24, {sides: 18})), {tone: .85}); side(kit, [[.16, .22], [.1, .62], [-.16, .66], [-.24, .24]], .26, {tone: .66}); strut(kit, [-.44, .56, 0], [.44, .56, 0], .075, .95);
    put(kit, [-.42, .58, .14], () => { kit.on({tone: .78}, () => kit.box(.24, .28, .62, {bevel: .04})); for (let i = 0; i < 4; i++) slab(kit, .26, .04, .06, [0, .07 - i * .05, .12], {tone: .35}); slab(kit, .12, .12, .34, [0, 0, .44], {tone: .5}); strut(kit, [0, 0, .5], [0, 0, .98], .042, 1, .6); put(kit, [0, 0, .92], () => kit.round(.065, .16, {sides: 12}), {tone: .9}); });
    put(kit, [.42, .6, .02], () => { kit.on({tone: .86}, () => kit.box(.32, .34, .56, {bevel: .045, corner: .07})); for (const x of [-.07, .07]) for (const y of [-.07, .07]) put(kit, [x, y, .285], () => kit.round(.052, .02, {sides: 12}), {kind: 'lit'}); slab(kit, .22, .06, .4, [0, .19, -.02], {tone: .5}); });
  });
  put(kit, [0, 2.1, .1], () => kit.on({m: FLAT}, () => kit.round(.3, .06, {sides: 20})), {tone: .95}); for (let i = 0; i < 4; i++) slab(kit, .46, .03, .07, [0, 1.95 - i * .062, -1.0 - i * .16], {tone: .4});
  wheels(kit, SCORPION.at, SCORPION.r, SCORPION.wide, {ribs: 0, lugs: 12});
}

// ---- The Nomad: a broad body with a glass prow, and an engine on a jointed arm at each corner -------------------------------------------------
function nomad(kit) {
  const c = {prow: [.66, 1.36, 2.72], brow: [.74, 2.02, 1.56], roof: [.92, 2.12, .86], cheek: [1.3, 1.4, 1.12], chin: [.56, .78, 1.98], jaw: [.98, .72, 1.1], top2: [.94, 2.14, -1.56], side1: [1.36, 1.62, .72], side2: [1.36, 1.66, -1.4], low1: [1.28, 1.02, .72], low2: [1.26, 1.06, -1.4],
    keel1: [.86, .68, .74], keel2: [.8, .74, -1.5], tailTop: [.74, 1.96, -2.34], tailMid: [1.04, 1.5, -2.42], tailLow: [.62, .94, -2.2]};
  hull(kit, c, [
    ['prow brow -brow -prow', {kind: 'visor'}], ['prow chin -chin -prow', {kind: 'visor'}], ['prow cheek roof brow', {kind: 'visor'}], ['prow chin jaw cheek', {kind: 'visor'}], ['brow roof -roof -brow', {tone: .9}], ['roof top2 -top2 -roof', {tone: .86}], ['roof side1 side2 top2', {tone: .74}], ['roof cheek side1', {tone: .8}],
    ['cheek jaw low1 side1', {tone: .6}], ['side1 low1 low2 side2', {tone: .54}], ['low1 jaw keel1', {tone: .5}], ['low1 keel1 keel2 low2', {tone: .42}], ['chin jaw keel1 keel2 tailLow -tailLow -keel2 -keel1 -jaw -chin', {tone: .34}], ['top2 tailTop -tailTop -top2', {tone: .7}], ['top2 side2 tailMid tailTop', {tone: .62}],
    ['side2 low2 tailLow tailMid', {tone: .46}], ['low2 keel2 tailLow', {tone: .4}], ['tailTop tailMid tailLow -tailLow -tailMid -tailTop', {tone: .36}],
  ], [0, 1.4, 0]);
  // Frames round the glass, the bar of light under it, the lamps beneath the prow.
  kit.both(() => {
    for (const [a, b] of [['prow', 'brow'], ['prow', 'cheek'], ['prow', 'chin'], ['brow', 'roof'], ['cheek', 'roof'], ['chin', 'jaw'], ['cheek', 'jaw']]) strut(kit, c[a], c[b], .05, 1);
    strut(kit, V.mix(c.prow, c.cheek, .46), V.mix(c.brow, c.roof, .3), .034, 1); strut(kit, V.mix(c.prow, c.cheek, .5), V.mix(c.chin, c.jaw, .4), .034, 1); slab(kit, .07, .12, .5, [1.2, 1.04, 1.1], {tone: .9});
    turned(kit, [1.245, 1.04, 1.1], ACROSS, () => { for (let i = 0; i < 5; i++) lit(kit, .04, .08, .012, [-.18 + i * .09, 0, 0]); }); turned(kit, [.3, .74, 2.02], M.rx(.12), () => lamp(kit, .2, .09, .07));
  });
  for (const name of ['prow', 'brow', 'chin']) strut(kit, c[name], [-c[name][0], c[name][1], c[name][2]], .05, 1);
  // Bands over the body behind the cab, then the hatch and the panel in front of it.
  for (const z of [.56, .26, -.04]) kit.on({tone: .96}, () => {
    const ring = [[.95, 2.17], [1.42, 1.64], [1.34, 1.0], [.9, .64]]; put(kit, [0, 2.17, z], () => kit.box(1.9, .07, .13, {bevel: .02, corner: .01}));
    for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const [a, b] = [ring[i], ring[i + 1]].map(([x, y]) => [x * s, y, z]), d = V.sub(b, a); turned(kit, V.mix(a, b, .5), M.rz(Math.atan2(d[1], d[0])), () => kit.box(Math.hypot(...d) * 1.045, .07, .13, {bevel: .02, corner: .01})); }
  });
  put(kit, [0, 2.17, -.86], () => { kit.on({m: FLAT, tone: .6}, () => kit.round(.62, .1, {sides: 34, ink: .9})); put(kit, [0, .05, 0], () => kit.on({m: FLAT}, () => kit.round(.5, .06, {sides: 34})), {tone: .95}); for (let i = 0; i < 6; i++) kit.line([[0, .086, 0], [Math.cos(i * TAU / 6) * .46, .086, Math.sin(i * TAU / 6) * .46]], .25); });
  plan(kit, [[-.6, .76], [.6, .76], [.6, 1.42], [-.6, 1.42]], 2.14, .07, {tone: .8, bevel: .02});
  kit.both(() => {
    for (let i = 0; i < 4; i++) slab(kit, .26, .03, .05, [.3, 2.18, .94 + i * .09], {tone: .3}); for (let i = 0; i < 5; i++) kit.line([[1.37, 1.5, -.3 - i * .13], [1.33, 1.16, -.38 - i * .13]], .7); slab(kit, .06, .3, .4, [1.36, 1.36, -1.08], {tone: .8});
    turned(kit, [.6, 1.5, -2.45], BACK, () => lamp(kit, .36, .06, .05)); plan(kit, [[.5, -1.5], [.9, -1.5], [.74, -2.2], [.5, -2.2]], 2.12, .08, {tone: .9, bevel: .02});
  });
  // The arms and their engines, lying back for flight.
  const engine = () => {
    for (const x of [-.17, .17]) put(kit, [x, 0, -.3], () => { kit.on({tone: .85}, () => kit.round(.17, .92, {sides: 22, ink: .6})); for (const z of [-.3, -.14, .02, .18]) put(kit, [0, 0, z], () => kit.round(.182, .06, {sides: 22}), {tone: .3}); put(kit, [0, 0, -.5], () => kit.round(.15, .16, {sides: 22}), {tone: .45}); turned(kit, [0, 0, -.6], BACK, () => kit.round(.11, .03, {sides: 18}), {kind: 'lit'}); });
    side(kit, [[.02, -.24], [.1, .2], [.36, .26], [.58, .1], [.58, -.2], [.4, -.32]], .62, {bevel: .06, tone: .72}); put(kit, [0, -.04, .58], () => { kit.on({tone: .4}, () => kit.box(.44, .26, .06, {bevel: .02})); for (let i = 0; i < 4; i++) slab(kit, .38, .03, .05, [0, .08 - i * .055, .03], {tone: .95}); });
    for (const x of [-.33, .33]) turned(kit, [x, 0, .28], ACROSS, () => kit.round(.17, .06, {sides: 18}), {tone: 1});
  };
  kit.both(() => {
    for (const [root, elbow, at] of [[[1.3, 1.42, .5], [1.76, 1.6, .42], [2.28, 1.5, .34]], [[1.12, 1.6, -1.9], [1.62, 1.86, -2.06], [2.14, 1.86, -2.2]]]) {
      turned(kit, root, ACROSS, () => kit.round(.3, .16, {sides: 22}), {tone: .45}); kit.on({tone: .55}, () => kit.tube([root, elbow], .12, {ink: .6})); put(kit, elbow, () => { kit.round(.19, .22, {sides: 18}); kit.on({m: FLAT}, () => kit.round(.13, .3, {sides: 14})); }, {tone: 1});
      kit.on({tone: .62}, () => kit.tube([elbow, [at[0] - .3, at[1], at[2] + .24]], .1, {ink: .6})); put(kit, at, engine);
    }
    // Skids.
    kit.on({tone: .9}, () => kit.tube([[.62, .22, 1.62], [.62, .07, 1.4], [.62, .05, -1.5], [.62, .12, -1.76]], .07, {ink: .7})); for (const z of [.9, -.1, -1.1]) { strut(kit, [.5, .72, z], [.62, .1, z + .12], .05, .7); strut(kit, [.5, .72, z - .3], [.62, .1, z + .12], .03, .95); }
  });
}

// ---- The Condor: a cockpit pod between two broad wings, each split across and drooping -------------------------------------------------------------
function fighter(kit) {
  const c = {nose: [.16, -.1, 2.05], lip: [.24, .12, 1.92], brow: [.2, .5, 1.12], back: [.26, .56, .26], rail: [.46, .16, 1.2], rail2: [.54, .2, .1], keel: [.26, -.3, 1.4], keel2: [.4, -.34, -.2], rear: [.46, .42, -1.2], rear2: [.52, .02, -1.5], rear3: [.36, -.3, -1.3]};
  hull(kit, c, [
    ['lip brow -brow -lip', {kind: 'visor'}], ['lip rail brow', {kind: 'visor'}], ['brow rail rail2 back', {kind: 'visor'}], ['brow back -back -brow', {kind: 'visor'}], ['nose lip -lip -nose', {tone: .8}], ['nose lip rail keel', {tone: .64}], ['nose keel -keel -nose', {tone: .4}], ['rail keel keel2 rail2', {tone: .5}],
    ['keel keel2 -keel2 -keel', {tone: .34}], ['back rail2 rear2 rear', {tone: .7}], ['back rear -rear -back', {tone: .84}], ['rail2 keel2 rear3 rear2', {tone: .46}], ['keel2 rear3 -rear3 -keel2', {tone: .34}], ['rear rear2 rear3 -rear3 -rear2 -rear', {tone: .4}],
  ], [0, .05, .1]);
  kit.both(() => { for (const [a, b] of [['lip', 'brow'], ['brow', 'back'], ['lip', 'rail'], ['rail', 'brow'], ['back', 'rail2']]) strut(kit, c[a], c[b], .026, 1); strut(kit, [.36, .18, .62], [.24, .54, .7], .024, 1); }); for (const name of ['lip', 'brow', 'back']) strut(kit, c[name], [-c[name][0], c[name][1], c[name][2]], .026, 1);
  put(kit, [0, .58, -.5], () => { side(kit, [[.7, -.1], [.5, .1], [-.5, .08], [-.74, -.1]], .34, {tone: .95}); for (let i = 0; i < 4; i++) slab(kit, .22, .03, .08, [0, .1, .2 - i * .15], {tone: .35}); });
  kit.both(() => {
    // A wing: a leading and a trailing plate with a gap between, panelled on top, its tip squared off.
    kit.on({m: M.chain(M.move(.44, .16, 0), M.rz(-.3))}, () => {
      plan(kit, [[0, 1.02], [.5, 1.2], [2.02, .5], [2.14, -.18], [.08, -.22]], 0, .13, {bevel: .04, tone: .78}); plan(kit, [[.1, -.32], [2.16, -.28], [2.26, -1.3], [1.5, -1.62], [.16, -1.4]], -.01, .12, {bevel: .04, tone: .7});
      plan(kit, [[.46, .84], [1.5, .38], [1.6, -.02], [.46, -.06]], .075, .03, {bevel: .01, tone: .5}); plan(kit, [[.5, -.46], [1.66, -.46], [1.72, -1.1], [.5, -1.18]], .062, .03, {bevel: .01, tone: .5});
      for (let i = 0; i < 3; i++) kit.line([[.7 + i * .34, .085, -.56], [.82 + i * .34, .085, -.78], [.7 + i * .34, .085, -.78]], .75, true); kit.line([[.2, .07, .7], [1.86, .07, .34]], .5); slab(kit, .5, .05, .06, [1.86, .07, .06], {tone: .95}); lit(kit, .05, .05, .16, [2.16, .02, .12]); lit(kit, .05, .05, .16, [2.24, .02, -.8]);
      put(kit, [.5, -.1, 0], () => { slab(kit, .22, .2, .9, [0, -.04, .5], {tone: .55}); strut(kit, [0, -.05, .9], [0, -.05, 1.62], .038, 1, .6); put(kit, [0, -.05, 1.56], () => kit.round(.06, .14, {sides: 10}), {tone: .9}); });
    });
    // An engine at its root, behind.
    put(kit, [.5, .12, -1.32], () => { slab(kit, .5, .36, .5, [0, 0, .1], {tone: .6, corner: .1}); turned(kit, [0, 0, -.17], BACK, () => { kit.on({tone: .3}, () => kit.box(.42, .28, .05, {bevel: .02})); for (let i = 0; i < 3; i++) lit(kit, .34, .05, .02, [0, .08 - i * .08, .035]); }); });
  });
}

// ---- An outpost: cargo frames and tanks up a long spine, pads out on a ring, a wheel below -----------------------------------------------------
function outpost(kit) {
  const ring = (r, y, thick, tone, ink = .8) => kit.on({tone}, () => kit.tube(Array.from({length: 48}, (_, i) => [Math.cos(i / 48 * TAU) * r, y, Math.sin(i / 48 * TAU) * r]), thick, {closed: true, ink})), upright = (x, z, from, to, r, options = {}, tone = .74) => turned(kit, [x, (from + to) / 2, z], FLAT, () => kit.round(r, to - from, options), {tone});
  strut(kit, [0, -1.7, 0], [0, 2.5, 0], .05, .8, .6); for (const y of [2.2, 1.28, .18, -.56]) upright(0, 0, y - .05, y + .05, .13, {sides: 12}, 1); upright(0, 0, 2.28, 2.5, .09, {sides: 10}, .9); lit(kit, .07, .07, .07, [0, 2.56, 0]);
  // Cargo in its frames.
  for (let k = 0; k < 3; k++) for (const x of [-.12, .12]) for (const z of [-.12, .12]) { const y = 1.46 + k * .26; slab(kit, .21, .22, .21, [x, y, z], {tone: [.8, .5, .64][(k + (x > 0) + (z > 0)) % 3], bevel: .01}); kit.line([[x * 2, y - .1, z - .1 * Math.sign(z)], [x * 2, y + .1, z + .1 * Math.sign(z)]], .5); }
  // Four stacks of tanks, banded and lit.
  for (const x of [-.2, .2]) for (const z of [-.2, .2]) { upright(x, z, .28, .56, .16, {sides: 18, bevel: .3}, .8); upright(x, z, .9, 1.2, .16, {sides: 18, bevel: .3}, .8); upright(x, z, .54, .92, .115, {sides: 16}, .5); for (const y of [.36, .5, .66, .8, .98, 1.1]) upright(x, z, y - .015, y + .015, .165, {sides: 18}, 1); for (const y of [.43, .73, 1.04]) lit(kit, .05, .07, .05, [x * 1.6, y, z * 1.6]); }
  // The ring and its pads: long ones on four sides, small ones between.
  ring(.94, -.1, .035, .9); ring(.78, -.1, .02, .7, .5); for (let i = 0; i < 24; i++) { const at = (a, r) => [Math.cos(a) * r, -.1, Math.sin(a) * r], a = i / 24 * TAU; kit.line([at(a, .94), at(a + TAU / 48, .78), at(a + TAU / 24, .94)], .4); } for (let i = 0; i < 4; i++) { const a = i * TAU / 4; strut(kit, [0, .1, 0], [Math.cos(a) * .9, -.08, Math.sin(a) * .9], .028, .9); }
  const pad = (a, r, w, d) => kit.on({m: M.chain(M.ry(a), M.move(0, -.1, r))}, () => {
    strut(kit, [0, 0, -r + .94], [0, 0, 0], .04, .85); plan(kit, [[-w + .1, -d], [w - .1, -d], [w, -d + .1], [w, d - .1], [w - .1, d], [-w + .1, d], [-w, d - .1], [-w, -d + .1]], .05, .06, {tone: .42, bevel: .015, ink: 1});
    kit.line([[-w * .7, .084, -d * .74], [w * .7, .084, -d * .74], [w * .7, .084, d * .74], [-w * .7, .084, d * .74]], .7, true); for (const x of [-w, w]) for (const z of [-d * .8, 0, d * .8]) lit(kit, .03, .03, .05, [x * .93, .09, z]);
  });
  pad(0, 1.66, .26, .44); pad(Math.PI, 1.66, .26, .44); pad(Math.PI / 2, 1.6, .3, .36); pad(-Math.PI / 2, 1.6, .3, .36); for (const a of [.56, -.56, 2.58, -2.58]) pad(a, 1.42, .16, .2);
  // The wheel: a broad rim on spokes, its windows lit.
  ring(.92, -.86, .075, .74, .9); ring(1.0, -.82, .02, 1); ring(1.0, -.9, .02, 1); for (let i = 0; i < 36; i++) { const a = i / 36 * TAU; turned(kit, [Math.sin(a) * .998, -.86, Math.cos(a) * .998], M.ry(a), () => kit.box(.06, .035, .01, {ink: 0, corner: .005, bevel: .002}), {kind: 'lit'}); }
  for (let i = 0; i < 6; i++) { const a = i * TAU / 6; strut(kit, [0, -.8, 0], [Math.sin(a) * .88, -.86, Math.cos(a) * .88], .035, .9, .5); slab(kit, .2, .13, .24, [Math.sin(a + .5) * .55, -.82, Math.cos(a + .5) * .55], {tone: .62}); } upright(0, 0, -.98, -.66, .17, {sides: 16}, .85);
  upright(0, 0, -1.56, -1.3, .12, {sides: 14, bevel: .3}, .8); lit(kit, .05, .05, .05, [0, -1.72, 0]);
  // Panels to the sun, on booms.
  kit.both(() => { strut(kit, [.1, 1.9, 0], [1.96, 1.2, 0], .022, .9, .5); for (let i = 0; i < 4; i++) { const x = 1.14 + i * .26; slab(kit, .13, 1.5, .02, [x, 1.22, 0], {tone: .42, corner: .01, bevel: .005, ink: .9}); for (let k = -5; k <= 5; k++) kit.line([[x - .065, 1.22 + k * .13, .012], [x + .065, 1.22 + k * .13, .012]], .35); } slab(kit, .16, .16, .2, [1.02, 1.5, 0], {tone: .8}); });
}

// ---- A planet's port: pads and hangars in a ring round its tower, on its own ground --------------------------------------------------------------------
function port(kit) {
  const eight = (r, turn = .5) => Array.from({length: 8}, (_, i) => { const a = (i + turn) / 8 * TAU; return [Math.cos(a) * r, Math.sin(a) * r]; });
  plan(kit, eight(2.5), .06, .14, {bevel: .05, ink: 1, tone: .42}); plan(kit, eight(1.5), .17, .1, {ink: .8, tone: .55});
  for (let i = 0; i < 8; i++) kit.on({m: M.ry(i / 8 * TAU)}, () => {
    if (i % 2) { plan(kit, [[-.46, 1.5], [.46, 1.5], [.56, 2.36], [-.56, 2.36]], .28, .34, {bevel: .04, tone: .66}); put(kit, [0, .42, 1.92], () => side(kit, [[-.38, 0], [-.3, .22], [.16, .3], [.38, .1], [.38, 0]], .7, {tone: .8})); for (const x of [-.22, 0, .22]) lit(kit, .1, .06, .01, [x, .3, 2.37]); }
    else { plan(kit, eight(.5).map(([x, z]) => [x, z + 1.94]), .17, .09, {bevel: .02, ink: 1, tone: .4}); kit.line(eight(.36).map(([x, z]) => [x, .222, z + 1.94]), .85, true); for (let k = 0; k < 8; k += 2) { const a = k / 8 * TAU; lit(kit, .05, .03, .05, [Math.cos(a) * .44, .23, 1.94 + Math.sin(a) * .44]); } }
    kit.line([[0, .232, .8], [0, .232, 1.4]], .5);
  });
  turned(kit, [0, .95, 0], FLAT, () => kit.round(.62, 1.5, {sides: 8, ink: .9}), {tone: .6}); for (const [y, r] of [[.52, .72], [1.0, .68]]) turned(kit, [0, y, 0], FLAT, () => kit.round(r, .12, {sides: 8}), {tone: .9});
  plan(kit, eight(.98), 1.86, .34, {bevel: .08, ink: 1, tone: .78}); plan(kit, eight(.66), 2.14, .24, {bevel: .05, tone: .6}); for (let i = 0; i < 8; i++) kit.on({m: M.ry(i / 8 * TAU)}, () => { lit(kit, .5, .1, .01, [0, 1.87, .908]); lit(kit, .07, .5, .01, [.12, .98, .576]); });
  strut(kit, [.2, 2.2, 0], [.2, 3.1, 0], .035); strut(kit, [-.24, 2.2, .1], [-.24, 2.74, .1], .025); lit(kit, .07, .07, .07, [.2, 3.13, 0]); turned(kit, [-.1, 2.42, -.24], M.rx(-.8), () => kit.round(.24, .05, {sides: 18}), {tone: .85});
}

export const CraftModels = {scarab, scorpion, nomad, fighter, outpost, port, scarabPose: rolling(SCARAB.at, SCARAB.r), scorpionPose: rolling(SCORPION.at, SCORPION.r)};
