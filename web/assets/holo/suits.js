// The suits, our own models. Shapes follow the game's as seen in the developer's screenshots (Artemis: front, side,
// back; the rifle and the pistol). Maverick and Dominator share the body and have their own helmet, armour, pack and
// kit. Built standing at rest, in metres; pose() walks them, stands them or has them sample.
import {M, V, TAU} from "./holo.js";

const BONE = {base: 0, body: 1, head: 2, thigh: [3, 6], shin: [4, 7], foot: [5, 8], upper: [9, 12], fore: [10, 13], hand: [11, 14]};
const of = (pair, side) => pair[side > 0 ? 0 : 1];
const JOINT = {hip: [.094, .94, 0], knee: [.097, .505, .004], ankle: [.097, .1, -.008], shoulder: [.215, 1.452, -.008], elbow: [.226, 1.185, -.01], wrist: [.23, .948, 0], neck: [0, 1.56, 0]};

const ring = (y, x, f, b = f, n = 2.3, at = [0, 0]) => ({at: [at[0], y, at[1]], x, f, b, n});
const rings = (list, {x = 0, wide = 1} = {}) => list.map(([y, w, f, b = f, n, dx = 0, dz = 0]) => ring(y, w * wide, f * wide, b * wide, n, [x + dx, dz]));
// The u of a height on a surface whose rings run up or down.
const heightOf = (surface) => { const down = surface.middle(0)[1] > surface.middle(1)[1]; return (y) => { let a = 0, b = 1; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if ((surface.middle(m)[1] > y) === down) a = m; else b = m; } return (a + b) / 2; }; };
const armour = (kit, surface, rows, options) => { const u = heightOf(surface); kit.plate(surface, rows.map(([y, l, r]) => ({u: u(y), l, r})), options); };
const stitch = (kit, surface, points, ink) => { const u = heightOf(surface); kit.seam(surface, points.map(([y, v]) => [u(y), v]), ink); };
const hoop = (kit, surface, y, ink) => stitch(kit, surface, [[y, 0], [y, .5], [y, 1]], ink);
// A band round a limb or the waist: the surface between two heights, swollen.
const band = (kit, surface, top, bottom, swell, tone) => {
  const u = heightOf(surface), a = u(top), b = u(bottom), mid = (a + b) / 2;
  const at = (k, v) => { const w = a + (b - a) * k, edge = 1 - Math.abs(k * 2 - 1) ** 6; return V.add(surface.at(w, v), V.mul(surface.normal(mid, v), swell * (.45 + .55 * edge))); };
  const sleeve = {at, middle: (k) => surface.middle(a + (b - a) * k), normal: (k, v) => surface.normal(mid, v)};
  kit.on({tone}, () => kit.skin(sleeve, {rows: 4, cols: 32})); kit.seam(sleeve, [[.02, 0], [.02, .5], [.02, 1]], .8, .002); kit.seam(sleeve, [[.98, 0], [.98, .5], [.98, 1]], .8, .002);
  return sleeve;
};

// ---- Kit worn or carried --------------------------------------------------------------------------------------
const px = (points, cx, cy, size) => points.map(([x, y]) => [(x - cx) / size, (cy - y) / size]);
const SHAPES = {
  // The laser rifle (TK Aphelion), traced from how it hangs in your Merope screenshot.
  aphelion: {long: .98, parts: [px([[290, 108], [360, 102], [363, 215], [352, 232], [358, 285], [345, 300], [330, 345], [322, 405], [300, 480], [288, 560], [276, 612], [256, 612], [258, 520], [249, 484], [238, 520], [224, 612], [207, 612], [216, 520], [236, 430], [230, 385], [222, 330], [250, 300], [300, 262], [306, 205], [283, 190]], 285, 360, 510),
    px([[283, 168], [283, 192], [234, 250], [228, 276], [238, 312], [222, 335], [205, 272], [212, 246], [262, 205]], 285, 360, 510)]},
  // The laser pistol (TK Zenith), as it sits on your hip at LTT 5212.
  zenith: {long: .27, parts: [px([[10, 0], [52, 2], [70, 18], [74, 60], [62, 78], [66, 110], [56, 190], [40, 214], [22, 216], [8, 196], [14, 130], [2, 92], [0, 40]], 37, 108, 216)]},
};
function rifle(kit, place) {
  kit.on({m: place, tone: .95}, () => {
    const s = SHAPES.aphelion, scale = M.size(s.long);
    kit.on({m: scale}, () => {
      kit.cut(s.parts[0], .06, {bevel: .01}); kit.on({tone: .75}, () => kit.cut(s.parts[1], .05, {bevel: .01}));
      for (const z of [1, -1]) kit.on({m: M.move(-.032, .108, z * .032)}, () => { kit.on({tone: .35}, () => kit.round(.045, .02)); kit.on({kind: 'lit'}, () => kit.round(.018, .032, {sides: 12})); });
      for (const z of [.031, -.031]) for (let i = 0; i < 5; i++) kit.line([[-.005 - i * .006, -.1 - i * .03, z], [.045 - i * .008, -.094 - i * .03, z]], .6);
      kit.on({m: M.move(.11, .16, 0), tone: .4}, () => kit.box(.05, .2, .045));
    });
  });
}
function pistol(kit, place) {
  kit.on({m: M.mul(place, M.size(SHAPES.zenith.long)), tone: .95}, () => {
    kit.cut(SHAPES.zenith.parts[0], .16, {bevel: .03});
    for (const z of [.082, -.082]) { for (let i = 0; i < 5; i++) kit.line([[-.06, .12 - i * .06, z], [.05, .14 - i * .06, z]], .8); kit.line([[-.1, .34, z], [.1, .38, z], [.12, .24, z], [-.1, .2, z]], .6, true); }
  });
}
// The genetic sampler: a white body with a flower of clamps round a lit core.
function sampler(kit) {
  kit.on({tone: 1}, () => {
    kit.on({m: M.move(0, 0, -.02)}, () => kit.box(.062, .1, .13, {bevel: .012}));
    kit.on({m: M.move(0, .058, .01), tone: .5}, () => kit.box(.036, .03, .12));
    kit.on({m: M.move(0, 0, .065), tone: .4}, () => kit.round(.036, .05));
    kit.on({m: M.move(0, 0, .1), kind: 'warm'}, () => kit.round(.015, .03, {sides: 14}));
    for (let i = 0; i < 7; i++) kit.on({m: M.chain(M.rz(i / 7 * TAU), M.move(0, .04, .1), M.rx(.42))}, () => kit.cut([[-.013, -.022], [.013, -.022], [.018, .012], [0, .03], [-.018, .012]], .011, {bevel: .003}));
    kit.on({m: M.move(0, -.04, -.07), tone: .45}, () => kit.round(.026, .05));
  });
}
// The Maverick's arc cutter: a heavier tool with a side tank and a forked tip.
function cutter(kit) {
  kit.on({tone: .85}, () => {
    kit.box(.07, .1, .17, {bevel: .012}); kit.on({m: M.move(.052, .01, -.01), tone: .45}, () => kit.round(.026, .15));
    for (const x of [-.02, .02]) kit.on({m: M.move(x, 0, .13)}, () => kit.box(.014, .034, .12));
    kit.on({m: M.move(0, 0, .19), kind: 'warm'}, () => kit.round(.013, .03, {sides: 12}));
  });
}
const pouch = (kit, w, h, d, tone = .45) => kit.on({tone}, () => { kit.box(w, h, d, {bevel: .009}); kit.line([[-w * .46, h * .16, d / 2 + .001], [w * .46, h * .16, d / 2 + .001]], .8); kit.on({m: M.move(0, h * .12, d / 2 + .004), tone: .9}, () => kit.box(w * .22, h * .16, .008, {bevel: .002})); });

// ---- The body each suit starts from ---------------------------------------------------------------------------
function body(kit, {torso: wide = 1, limb = 1, glove = 1, boot = 1, cloth = .46} = {}) {
  const s = {};
  s.torso = kit.surface(rings([[.885, .1, .085, .1], [.93, .158, .108, .128], [.985, .168, .112, .13], [1.06, .15, .106, .11], [1.14, .148, .112, .106], [1.24, .172, .126, .116], [1.35, .197, .141, .126, 2.5], [1.44, .198, .13, .12, 2.6], [1.505, .15, .1, .098], [1.55, .092, .084, .088]], {wide}));
  s.thigh = kit.surface(rings([[.985, .07, .085, .095], [.93, .096, .104, .118], [.83, .096, .104, .11], [.71, .086, .094, .094], [.59, .073, .082, .076], [.49, .064, .07, .066]], {x: JOINT.hip[0], wide: limb}));
  s.shin = kit.surface(rings([[.53, .06, .066, .06], [.46, .062, .064, .07], [.36, .063, .058, .082], [.24, .053, .052, .066], [.15, .049, .053, .056], [.085, .05, .056, .056]], {x: JOINT.knee[0], wide: limb}));
  s.upper = kit.surface(rings([[1.515, .03, .035], [1.49, .062, .064], [1.43, .073, .076], [1.33, .064, .068], [1.23, .053, .057], [1.165, .048, .052]], {x: .222, wide: limb}));
  s.fore = kit.surface(rings([[1.21, .046, .05], [1.14, .054, .058], [1.05, .048, .052], [.985, .04, .044], [.94, .035, .04]], {x: .228, wide: limb}));
  s.foot = kit.surface([[-.092, .03, .02, .045], [-.07, .043, .05, .052], [-.02, .048, .062, .05], [.05, .052, .042, .042], [.12, .055, .03, .034], [.168, .048, .022, .026], [.192, .026, .012, .016]].map(([z, x, f, b]) => ({at: [JOINT.ankle[0] + .004, .056, z], x: x * boot, f: f * boot, b, n: 2.8})), 'z');
  kit.on({bone: BONE.body, tone: cloth}, () => kit.skin(s.torso, {rows: 34, cols: 44}));
  kit.on({bone: BONE.body, tone: .3}, () => kit.skin(kit.surface(rings([[1.5, .085, .08], [1.6, .075, .075]])), {rows: 4}));
  kit.both((side) => {
    kit.on({bone: of(BONE.thigh, side), keep: true, tone: cloth}, () => kit.skin(s.thigh, {rows: 24, cols: 28}));
    kit.on({bone: of(BONE.shin, side), keep: true, tone: cloth}, () => kit.skin(s.shin, {rows: 22, cols: 28}));
    kit.on({bone: of(BONE.upper, side), keep: true, tone: cloth}, () => kit.skin(s.upper, {rows: 20, cols: 24}));
    kit.on({bone: of(BONE.fore, side), keep: true, tone: cloth}, () => kit.skin(s.fore, {rows: 16, cols: 24}));
    kit.on({bone: of(BONE.foot, side), keep: true, tone: cloth + .16}, () => {
      kit.skin(s.foot, {rows: 22, cols: 24}); kit.seam(s.foot, [[.64, -.28], [.64, 0], [.64, .28]], .7); kit.seam(s.foot, [[.3, -.24], [.36, 0], [.3, .24]], .7);
      kit.on({m: M.chain(M.move(JOINT.ankle[0] + .004, .014, .05), M.rx(-Math.PI / 2)), tone: .28}, () => kit.cut([[-.034, -.14], [.034, -.14], [.05, -.1], [.05, .02], [.06, .08], [.05, .13], [.02, .148], [-.02, .148], [-.05, .13], [-.06, .08], [-.05, .02], [-.05, -.1]].map(([x, y]) => [x * boot, y * boot]).map(([x, y]) => [x, -y]), .028, {bevel: .006}));
    });
    // Hands: a palm, four curled fingers and a thumb.
    kit.on({bone: of(BONE.hand, side), keep: true, tone: .34}, () => {
      const g = glove; kit.skin(kit.surface([[.962, .03, .036], [.93, .026 * g, .041 * g], [.89, .027 * g, .046 * g], [.858, .02 * g, .042 * g]].map(([y, x, f]) => ring(y, x, f, f, 2.8, [.232, .002]))), {rows: 10, cols: 18});
      [-.033, -.011, .011, .032].forEach((z, i) => { const long = [.062, .072, .076, .068][i]; kit.skin(kit.surface([[0, .0115], [.4, .0118], [.75, .0105], [1, .006]].map(([k, r]) => ring(.868 - long * k * .92, r * g, r * g, r * g, 2, [.232 - k * k * .03, z * g + .003]))), {rows: 8, cols: 10}); });
      kit.skin(kit.surface([[0, .014], [.5, .0135], [1, .007]].map(([k, r]) => ring(.915 - .062 * k, r * g, r * g, r * g, 2, [.222 - k * .018, .044 * g + k * .018]))), {rows: 7, cols: 10});
      hoop(kit, s.fore, .955, .7);
    });
  });
  return s;
}

// An egg for helmets: u runs from the crown down, v round it from the front.
const egg = (cx, cy, cz, x, up, down, front, back, square = 2.15) => {
  const at = (u, v) => { const a = u * Math.PI, w = Math.sin(a), y = Math.cos(a), t = v * TAU, s = Math.sin(t), c = Math.cos(t), e = 2 / square; return [cx + Math.sign(s) * Math.abs(s) ** e * w * x, cy + y * (y > 0 ? up : down), cz + Math.sign(c) * Math.abs(c) ** e * w * (c > 0 ? front : back)]; };
  const middle = (u) => [cx, cy + Math.cos(u * Math.PI) * (u < .5 ? up : down) * .6, cz];
  return {at, middle, normal: (u, v) => { const p = at(u, v); return V.norm([(p[0] - cx) / x ** 2, (p[1] - cy) / (p[1] > cy ? up : down) ** 2, (p[2] - cz) / (p[2] > cz ? front : back) ** 2]); }};
};
const lampPair = (kit, x, y, z, r = .014) => kit.both(() => kit.on({m: M.move(x, y, z)}, () => { kit.on({tone: .4}, () => kit.round(r * 1.5, .02, {sides: 16})); kit.on({m: M.move(0, 0, .008), kind: 'lit'}, () => kit.round(r, .012, {sides: 14})); }));

// ---- Artemis: the explorer ------------------------------------------------------------------------------------
function artemis(kit) {
  const s = body(kit);
  kit.on({bone: BONE.body, tone: .8}, () => {
    armour(kit, s.torso, [[1.515, -.1, .1], [1.475, -.19, .19], [1.4, -.215, .215], [1.335, -.19, .19], [1.285, -.1, .1]], {lift: .02});
    kit.on({tone: 1}, () => armour(kit, s.torso, [[1.465, -.045, .045], [1.435, -.075, .075], [1.365, -.06, .06], [1.325, -.028, .028]], {lift: .031}));
    kit.both(() => armour(kit, s.torso, [[1.385, .1, .16], [1.335, .085, .165]], {lift: .027, ink: .7}));
    kit.on({tone: .62}, () => { armour(kit, s.torso, [[1.262, -.135, .135], [1.2, -.12, .12]], {lift: .015}); armour(kit, s.torso, [[1.188, -.118, .118], [1.13, -.1, .1]], {lift: .015}); armour(kit, s.torso, [[1.02, -.075, .075], [.95, -.045, .045], [.905, -.02, .02]], {lift: .014}); });
    kit.both(() => { for (const v of [.165, .2, .235]) stitch(kit, s.torso, [[1.27, v], [1.17, v - .012], [1.06, v + .008]], .5); stitch(kit, s.torso, [[.99, .09], [.94, .12], [.9, .1]], .6); });
    // The ribbed back, under the pack.
    kit.on({tone: .6}, () => { for (let i = 0; i < 6; i++) armour(kit, s.torso, [[1.31 - i * .042, .5 - .16 + i * .012, .5 + .16 - i * .012], [1.276 - i * .042, .5 - .154 + i * .012, .5 + .154 - i * .012]], {lift: .016, ink: .75}); });
    band(kit, s.torso, 1.085, 1.035, .016, .34);
    kit.on({m: M.move(0, 1.06, .128), tone: 1}, () => kit.box(.062, .044, .02));
    kit.both(() => { kit.on({m: M.chain(M.move(.128, 1.045, .075), M.ry(.95))}, () => pouch(kit, .06, .075, .036)); kit.on({m: M.chain(M.move(.1, 1.045, -.105), M.ry(2.5))}, () => pouch(kit, .07, .07, .04)); });
    // The collar the helmet seats in.
    const collar = kit.surface(rings([[1.478, .175, .124, .118, 2.6], [1.515, .16, .13, .128], [1.55, .13, .126, .128], [1.582, .118, .12, .124]])); kit.on({tone: .95}, () => { kit.skin(collar, {rows: 10, cols: 40}); kit.seam(collar, [[.98, 0], [.98, .5], [.98, 1]], .95); stitch(kit, collar, [[1.53, -.16], [1.5, 0], [1.53, .16]], .8); });
    // The pack: a wedge with two thrusters, a disc either side, and a sample tube for each side.
    kit.on({m: M.ry(Math.PI / 2), tone: .95}, () => kit.cut([[.11, 1.5], [.2, 1.55], [.33, 1.535], [.35, 1.45], [.285, 1.24], [.24, 1.15], [.12, 1.14]], .25, {bevel: .018}));
    kit.on({m: M.move(0, 1.485, -.315), tone: 1}, () => kit.box(.31, .1, .075, {bevel: .016}));
    kit.both(() => {
      kit.on({m: M.chain(M.move(.075, 1.485, -.355), M.ry(Math.PI))}, () => { kit.on({tone: .35}, () => kit.round(.042, .03)); kit.on({m: M.move(0, 0, .012), kind: 'lit'}, () => kit.round(.026, .014)); });
      kit.on({m: M.chain(M.move(.135, 1.42, -.205), M.ry(Math.PI / 2)), tone: .8}, () => { kit.round(.052, .028); kit.on({m: M.move(0, 0, .016), tone: .35}, () => kit.round(.03, .012)); });
      kit.on({m: M.chain(M.move(.152, 1.27, -.165), M.rx(Math.PI / 2))}, () => { kit.on({tone: .85}, () => kit.round(.03, .17)); for (const z of [-.05, .05]) kit.on({m: M.move(0, 0, z), tone: .3}, () => kit.round(.0335, .02)); kit.on({m: M.move(0, 0, 0), kind: 'lit'}, () => kit.round(.0312, .04)); });
    });
    kit.on({tone: .4}, () => kit.tube([[-.1, 1.5, -.2], [-.105, 1.7, -.215], [-.11, 1.9, -.228]], .004)); kit.on({m: M.move(-.11, 1.9, -.228), kind: 'lit'}, () => kit.round(.008, .018, {sides: 10}));
  });
  // The helmet: a smooth shell, a wide visor and a pod at each ear.
  kit.on({bone: BONE.head, tone: 1}, () => {
    const shell = egg(0, 1.7, -.006, .138, .156, .146, .143, .158);
    kit.skin(shell, {u0: .001, u1: .93, rows: 30, cols: 44, caps: false});
    const frame = [[.255, -.09, .09], [.285, -.165, .165], [.42, -.212, .212], [.585, -.205, .205], [.7, -.135, .135], [.735, -.07, .07]].map(([u, l, r]) => ({u, l, r}));
    kit.on({tone: .42}, () => kit.plate(shell, frame, {lift: .009, bevel: .006, cols: 20}));
    kit.on({kind: 'visor'}, () => kit.plate(shell, [[.283, -.072, .072], [.315, -.145, .145], [.43, -.19, .19], [.575, -.184, .184], [.678, -.115, .115], [.705, -.058, .058]].map(([u, l, r]) => ({u, l, r})), {lift: .0135, bevel: .008, cols: 20, ink: 1}));
    kit.seam(shell, [[.03, 0], [.2, 0]], .6); kit.seam(shell, [[.1, .5], [.42, .5], [.8, .5]], .5); kit.seam(shell, [[.24, .12], [.24, .5], [.24, .88]], .6); kit.seam(shell, [[.66, .24], [.62, .5], [.66, .76]], .7);
    kit.both(() => kit.on({m: M.chain(M.move(.136, 1.685, -.03), M.ry(Math.PI / 2))}, () => { kit.on({tone: .6}, () => kit.round(.043, .03)); kit.on({m: M.move(0, 0, .016), kind: 'lit'}, () => kit.round(.03, .008)); kit.on({m: M.move(0, 0, .021), tone: .3}, () => kit.round(.022, .008)); }));
    kit.on({tone: .6}, () => kit.plate(shell, [[.76, -.1, .1], [.86, -.14, .14]].map(([u, l, r]) => ({u, l, r})), {lift: .016, cols: 12}));
    lampPair(kit, .104, 1.79, .066, .01);
  });
  kit.both((side) => limbs(kit, s, side, {shoulder: .016, plates: .8, knee: .026, cuff: .014, shin: .012}));
  extras(kit, s, {computer: true, holster: true});
  kit.on({bone: BONE.body}, () => rifle(kit, M.chain(M.move(.235, 1.43, -.25), M.rz(.1), M.ry(-.5))));
  kit.on({bone: BONE.hand[1]}, () => kit.on({m: M.chain(M.move(-.232, .84, .02), M.rx(Math.PI / 2))}, () => sampler(kit)));
}

// Arm and leg armour, by how heavy the suit is.
function limbs(kit, s, side, {shoulder, plates, knee, cuff, shin}) {
  const bone = (pair) => ({bone: of(pair, side), keep: true, tone: plates});
  kit.on(bone(BONE.upper), () => {
    armour(kit, s.upper, [[1.503, .07, .43], [1.46, -.01, .51], [1.39, .05, .45], [1.36, .14, .36]], {lift: shoulder, cols: 12});
    armour(kit, s.upper, [[1.335, .13, .4], [1.25, .16, .36]], {lift: .009, ink: .65}); hoop(kit, s.upper, 1.225, .55); hoop(kit, s.upper, 1.205, .4);
  });
  kit.on(bone(BONE.fore), () => {
    kit.on({tone: plates * .8}, () => armour(kit, s.fore, [[1.215, .4, .62], [1.165, .36, .66], [1.14, .44, .58]], {lift: .014}));
    armour(kit, s.fore, [[1.13, .04, .46], [1.06, .07, .43], [1.005, .12, .38]], {lift: .013}); band(kit, s.fore, 1.0, .955, .011, .3);
  });
  kit.on(bone(BONE.thigh), () => {
    armour(kit, s.thigh, [[.85, -.07, .13], [.8, -.11, .16], [.7, -.1, .13], [.64, -.06, .07]], {lift: .012});
    kit.on({tone: plates * .6}, () => armour(kit, s.thigh, [[.82, .42, .6], [.7, .4, .6], [.62, .45, .56]], {lift: .009, ink: .6}));
    stitch(kit, s.thigh, [[.93, .25], [.8, .27], [.62, .25]], .55); stitch(kit, s.thigh, [[.92, .33], [.8, .34], [.62, .31]], .45); stitch(kit, s.thigh, [[.86, .62], [.7, .6], [.6, .55]], .4);
  });
  kit.on(bone(BONE.shin), () => {
    armour(kit, s.shin, [[.575, -.06, .06], [.54, -.14, .14], [.475, -.16, .16], [.425, -.08, .08]], {lift: knee, bevel: .012}); kit.on({tone: plates * .6}, () => armour(kit, s.shin, [[.53, -.06, .06], [.47, -.07, .07]], {lift: knee + .012}));
    band(kit, s.shin, .43, .385, cuff, plates * .55);
    armour(kit, s.shin, [[.365, -.09, .09], [.3, -.13, .13], [.19, -.1, .1]], {lift: shin});
    kit.on({tone: plates * .7}, () => armour(kit, s.shin, [[.4, .42, .58], [.33, .38, .62], [.24, .42, .58]], {lift: .01, ink: .7})); band(kit, s.shin, .165, .125, .012, .34);
    kit.on({m: M.move(JOINT.knee[0] + .052, .146, .03), tone: 1}, () => kit.box(.012, .026, .03, {bevel: .003}));
  });
}
function extras(kit, s, {computer, holster}) {
  if (computer) kit.on({bone: BONE.fore[0]}, () => kit.on({m: M.chain(M.move(.292, 1.085, .012), M.ry(Math.PI / 2))}, () => { kit.on({tone: .8}, () => kit.box(.082, .115, .03, {bevel: .009})); kit.on({m: M.move(0, .012, .017), kind: 'lit'}, () => kit.box(.05, .052, .006, {bevel: .002})); }));
  if (holster) kit.on({bone: BONE.thigh[1]}, () => { kit.on({m: M.chain(M.move(-.205, .83, .0), M.ry(-Math.PI / 2)), tone: .4}, () => kit.box(.1, .17, .022, {bevel: .006})); pistol(kit, M.chain(M.move(-.232, .815, .008), M.ry(Math.PI / 2), M.rz(-.1))); });
}

// ---- Maverick: the scavenger ----------------------------------------------------------------------------------
function maverick(kit) {
  const s = body(kit, {torso: 1.05, limb: 1.06, glove: 1.16, boot: 1.1, cloth: .4});
  kit.on({bone: BONE.body, tone: .72}, () => {
    // A work harness over a short chest plate: two straps, a cross strap, a ring.
    armour(kit, s.torso, [[1.5, -.15, .15], [1.45, -.2, .2], [1.34, -.19, .19], [1.3, -.15, .15]], {lift: .022});
    kit.both(() => { kit.on({tone: .34}, () => armour(kit, s.torso, [[1.54, .07, .15], [1.43, .075, .125], [1.28, .06, .105], [1.08, .07, .115]], {lift: .036, ink: .8})); kit.on({m: M.move(.072, 1.395, .188), tone: 1}, () => kit.box(.034, .05, .014)); });
    kit.on({tone: .34}, () => armour(kit, s.torso, [[1.325, -.12, .12], [1.285, -.12, .12]], {lift: .034})); kit.on({m: M.move(0, 1.305, .178), tone: 1}, () => { kit.round(.026, .016); kit.on({m: M.move(0, 0, .008), tone: .3}, () => kit.round(.015, .006)); });
    for (let i = 0; i < 4; i++) kit.on({tone: .5}, () => armour(kit, s.torso, [[1.245 - i * .046, -.15 + i * .008, .15 - i * .008], [1.212 - i * .046, -.146 + i * .008, .146 - i * .008]], {lift: .012, ink: .6}));
    band(kit, s.torso, 1.09, 1.025, .022, .32); kit.on({m: M.move(0, 1.057, .142), tone: 1}, () => kit.box(.08, .055, .024));
    kit.both(() => { [[.095, .118, .5], [.152, .062, 1.1], [.172, -.02, 1.7], [.14, -.095, 2.2]].forEach(([x, z, a], i) => kit.on({m: M.chain(M.move(x * 1.04, 1.025, z * 1.04), M.ry(a))}, () => pouch(kit, .066, i % 2 ? .1 : .084, .05))); });
    const collar = kit.surface(rings([[1.47, .188, .135, .13, 2.8], [1.52, .176, .146, .146, 2.6], [1.585, .158, .146, .15]])); kit.on({tone: .6}, () => { kit.skin(collar, {rows: 10, cols: 40}); kit.seam(collar, [[.98, 0], [.98, .5], [.98, 1]], .95); kit.seam(collar, [[.5, 0], [.5, .5], [.5, 1]], .6); });
    // The big pack: a square hold, a roll on top, a tank down each side.
    kit.on({m: M.move(0, 1.31, -.25), tone: .75}, () => { kit.box(.36, .42, .2, {bevel: .022, corner: .05}); for (const y of [-.08, .07]) kit.on({m: M.move(0, y, -.105), tone: .5}, () => kit.box(.28, .11, .02)); });
    kit.on({m: M.chain(M.move(0, 1.565, -.245), M.ry(Math.PI / 2)), tone: .45}, () => { kit.round(.058, .4); for (const z of [-.11, .11]) kit.on({m: M.move(0, 0, z), tone: .85}, () => kit.round(.063, .03)); });
    kit.both(() => kit.on({m: M.chain(M.move(.218, 1.3, -.235), M.rx(Math.PI / 2))}, () => { kit.on({tone: .95}, () => kit.round(.046, .32)); for (const z of [-.09, .09]) kit.on({m: M.move(0, 0, z), tone: .32}, () => kit.round(.05, .026)); }));
    kit.both(() => kit.on({tone: .3}, () => kit.tube([[.2, 1.46, -.21], [.2, 1.53, -.12], [.165, 1.55, .02], [.11, 1.545, .12]], .012)));
  });
  // The helmet: a squarer shell, a deep band of visor, a breather and two work lamps.
  kit.on({bone: BONE.head, tone: .9}, () => {
    const shell = egg(0, 1.705, -.008, .155, .165, .15, .152, .16, 2.7);
    kit.skin(shell, {u0: .001, u1: .93, rows: 30, cols: 44, caps: false});
    kit.on({tone: .35}, () => kit.plate(shell, [[.31, -.17, .17], [.37, -.215, .215], [.52, -.215, .215], [.57, -.18, .18]].map(([u, l, r]) => ({u, l, r})), {lift: .014, cols: 20}));
    kit.on({kind: 'visor'}, () => kit.plate(shell, [[.335, -.155, .155], [.385, -.198, .198], [.505, -.198, .198], [.547, -.165, .165]].map(([u, l, r]) => ({u, l, r})), {lift: .019, cols: 20, ink: 1}));
    kit.on({m: M.move(0, 1.615, .135), tone: .6}, () => { kit.box(.12, .075, .06, {bevel: .014}); for (const x of [-.026, 0, .026]) kit.line([[x, -.022, .0315], [x, .022, .0315]], .9); });
    kit.both(() => { kit.on({m: M.chain(M.move(.075, 1.625, .15), M.ry(.5)), tone: .35}, () => kit.round(.027, .05)); kit.on({m: M.move(.135, 1.79, .045)}, () => { kit.on({tone: .5}, () => kit.box(.056, .05, .09, {bevel: .01})); kit.on({m: M.move(0, 0, .046), kind: 'lit'}, () => kit.round(.019, .012)); }); });
    kit.on({tone: .6}, () => kit.plate(shell, [[.05, -.5, .5], [.1, -.5, .5]].map(([u]) => ({u, l: -.06, r: .06})), {lift: .012})); kit.seam(shell, [[.28, .2], [.24, .5], [.28, .8]], .7); kit.seam(shell, [[.1, .5], [.8, .5]], .5);
  });
  kit.both((side) => {
    limbs(kit, s, side, {shoulder: .024, plates: .72, knee: .036, cuff: .02, shin: .018});
    kit.on({bone: of(BONE.thigh, side), keep: true}, () => { band(kit, s.thigh, .735, .7, .022, .32); if (side > 0) kit.on({m: M.chain(M.move(.21, .755, .01), M.ry(Math.PI / 2))}, () => pouch(kit, .11, .15, .05)); });
  });
  extras(kit, s, {computer: true, holster: false});
  kit.on({bone: BONE.hand[1]}, () => kit.on({m: M.chain(M.move(-.236, .835, .02), M.rx(Math.PI / 2))}, () => cutter(kit)));
}

// ---- Dominator: the soldier -----------------------------------------------------------------------------------
function dominator(kit) {
  const s = body(kit, {torso: 1.1, limb: 1.12, glove: 1.14, boot: 1.14, cloth: .34});
  kit.on({bone: BONE.body, tone: .95}, () => {
    // Two breastplates either side of a keel, then segmented belly armour.
    kit.both(() => { armour(kit, s.torso, [[1.515, .03, .15], [1.47, .022, .205], [1.39, .022, .225], [1.325, .03, .18], [1.295, .035, .1]], {lift: .036, bevel: .014}); kit.on({tone: .6}, () => armour(kit, s.torso, [[1.45, .06, .15], [1.4, .055, .165], [1.375, .07, .14]], {lift: .046})); });
    kit.on({tone: .5}, () => armour(kit, s.torso, [[1.5, -.02, .02], [1.3, -.022, .022], [1.27, -.012, .012]], {lift: .03})); kit.on({m: M.move(0, 1.43, .197), kind: 'lit'}, () => kit.cut([[0, -.026], [.013, 0], [0, .026], [-.013, 0]], .01, {bevel: .002}));
    [[1.275, .155], [1.222, .14], [1.169, .125]].forEach(([y, v]) => kit.on({tone: .75}, () => { kit.both(() => armour(kit, s.torso, [[y, .008, v], [y - .045, .008, v - .012]], {lift: .024, bevel: .01})); }));
    kit.both(() => armour(kit, s.torso, [[1.29, .19, .31], [1.2, .18, .3], [1.12, .17, .28]], {lift: .02, ink: .75}));
    for (let i = 0; i < 4; i++) kit.on({tone: .7}, () => armour(kit, s.torso, [[1.33 - i * .062, .37, .63], [1.28 - i * .062, .38, .62]], {lift: .024}));
    band(kit, s.torso, 1.095, 1.03, .026, .36); kit.on({m: M.move(0, 1.062, .155), tone: 1}, () => kit.cut([[-.05, .028], [.05, .028], [.038, -.02], [0, -.04], [-.038, -.02]], .028, {bevel: .006}));
    kit.on({tone: .8}, () => armour(kit, s.torso, [[1.01, -.1, .1], [.95, -.07, .07], [.89, -.025, .025]], {lift: .026}));
    kit.both(() => { kit.on({m: M.chain(M.move(.145, 1.045, .1), M.ry(.95))}, () => pouch(kit, .07, .08, .044, .55)); kit.on({m: M.chain(M.move(.19, 1.0, .0), M.ry(Math.PI / 2), M.rx(-.16)), tone: .85}, () => kit.cut([[-.08, .075], [.08, .075], [.092, -.03], [.05, -.1], [-.05, -.1], [-.092, -.03]], .026, {bevel: .008})); });
    // A gorget that stands up round the jaw.
    const gorget = kit.surface(rings([[1.47, .205, .15, .14, 2.8], [1.53, .2, .168, .158, 2.6], [1.6, .178, .172, .165], [1.625, .17, .165, .16]])); kit.on({tone: .9}, () => { kit.skin(gorget, {rows: 12, cols: 44}); kit.seam(gorget, [[.97, 0], [.97, .5], [.97, 1]], 1); kit.both(() => kit.seam(gorget, [[.1, .06], [.95, .1]], .8)); });
    kit.on({m: M.move(0, 1.35, -.225), tone: .8}, () => { kit.box(.3, .34, .13, {bevel: .022, corner: .06}); kit.both(() => { kit.on({m: M.chain(M.move(.085, .09, -.068))}, () => { kit.on({tone: .35}, () => kit.box(.1, .075, .02)); kit.on({m: M.move(0, 0, -.012), kind: 'lit'}, () => kit.box(.07, .02, .006, {bevel: .002})); }); kit.on({m: M.move(.085, -.06, -.068), tone: .5}, () => kit.box(.1, .13, .02)); }); });
  });
  // The helmet: planes rather than a curve, a narrow angled visor, cheek guards and a crest.
  kit.on({bone: BONE.head, tone: .95}, () => {
    const shell = egg(0, 1.715, -.01, .146, .158, .155, .158, .168, 2.5), p = (rows) => rows.map(([u, l, r]) => ({u, l, r}));
    kit.skin(shell, {u0: .001, u1: .92, rows: 30, cols: 44, caps: false});
    kit.plate(shell, p([[.06, -.05, .05], [.2, -.07, .07], [.335, -.1, .1], [.4, -.05, .05]]), {lift: .024, bevel: .012}); kit.plate(shell, p([[.08, .42, .58], [.45, .4, .6]]), {lift: .02});
    kit.both(() => { kit.plate(shell, p([[.14, .09, .4], [.3, .13, .4], [.375, .19, .38]]), {lift: .015}); kit.plate(shell, p([[.535, .05, .24], [.63, .055, .25], [.76, .05, .17]]), {lift: .026, bevel: .012}); kit.on({tone: .5}, () => kit.plate(shell, p([[.42, .25, .38], [.6, .26, .37]]), {lift: .022})); });
    kit.on({kind: 'visor'}, () => kit.both(() => kit.plate(shell, p([[.415, .002, .2], [.47, .002, .222], [.52, .002, .19]]), {lift: .012, ink: 1})));
    kit.on({m: M.move(0, 1.62, .148), tone: .45}, () => { kit.cut([[-.034, .034], [.034, .034], [.045, -.01], [.02, -.04], [-.02, -.04], [-.045, -.01]], .05, {bevel: .008}); for (const y of [-.014, 0, .014]) kit.line([[-.022, y, .0262], [.022, y, .0262]], .9); });
  });
  kit.both((side) => {
    limbs(kit, s, side, {shoulder: .018, plates: .88, knee: .042, cuff: .024, shin: .026});
    // Layered pauldrons, then heavier thigh plates.
    kit.on({bone: of(BONE.upper, side), keep: true, tone: 1}, () => { const cap = egg(.232, 1.465, -.006, .108, .085, .12, .118, .118, 2.4), p = (rows) => rows.map(([u, l, r]) => ({u, l, r})); kit.plate(cap, p([[.1, .0, .5], [.3, -.06, .56], [.5, -.04, .54], [.56, .04, .46]]), {lift: .012, bevel: .014, cols: 16}); kit.on({tone: .75}, () => kit.plate(cap, p([[.58, .0, .5], [.72, .05, .45]]), {lift: .0, cols: 14})); });
    kit.on({bone: of(BONE.thigh, side), keep: true, tone: .85}, () => { armour(kit, s.thigh, [[.9, .0, .2], [.84, -.06, .3], [.7, -.05, .3], [.63, .02, .2]], {lift: .026, bevel: .013, cols: 12}); });
  });
  extras(kit, s, {computer: false, holster: true});
  kit.on({bone: BONE.body}, () => { rifle(kit, M.chain(M.move(.25, 1.45, -.26), M.rz(.1), M.ry(-.5))); kit.on({m: M.size(-1, 1, 1)}, () => rifle(kit, M.chain(M.move(.25, 1.45, -.26), M.rz(.1), M.ry(-.5)))); });
}

// ---- Standing, walking, sampling ------------------------------------------------------------------------------
const about = (joint, side, turn) => { const p = [joint[0] * side, joint[1], joint[2]]; return M.chain(M.move(...p), turn, M.move(-p[0], -p[1], -p[2])); };
function pose(time, {walking = false, hold = 0, still = false, tool: carries = true} = {}) {
  const t = still ? .8 : time, stride = walking ? Math.sin(t * 3.4) : 0, lift = walking ? Math.cos(t * 3.4) : 0, breath = Math.sin(t * 1.5) * .004, b = [];
  const root = M.move(0, walking ? Math.abs(lift) * .018 - .014 : 0, 0);
  b[0] = M.id(); b[BONE.body] = M.chain(root, about([0, 1, 0], 1, M.mul(M.ry(stride * .05), M.rx(walking ? .035 : 0))), M.move(0, breath, 0));
  b[BONE.head] = M.mul(b[1], about(JOINT.neck, 1, M.mul(M.ry(still ? 0 : Math.sin(t * .6) * .12 - stride * .04), M.rx(hold * .16))));
  for (const side of [1, -1]) {
    const swing = stride * side, bend = Math.max(0, lift * side);
    const thigh = M.chain(root, about(JOINT.hip, side, M.mul(M.rx(walking ? -swing * .44 : side > 0 ? -.05 : .04), M.rz(side * .035))));
    const shin = M.mul(thigh, about(JOINT.knee, side, M.rx(walking ? .12 + bend * .85 : .06))), foot = M.mul(shin, about(JOINT.ankle, side, M.rx(walking ? -.06 + swing * .12 - bend * .2 : -.04)));
    b[of(BONE.thigh, side)] = thigh; b[of(BONE.shin, side)] = shin; b[of(BONE.foot, side)] = foot;
    const tool = side < 0, armed = tool && carries ? .55 + hold * .45 : 0;
    const upper = M.mul(b[1], about(JOINT.shoulder, side, M.mul(M.rx((walking ? swing * .34 * (1 - armed * .7) : 0) - armed * .34), M.rz(side * .13))));
    const fore = M.mul(upper, about(JOINT.elbow, side, M.mul(M.rx(-.24 - (walking ? Math.max(0, -swing) * .3 : 0) - armed * .98), M.rz(-side * .05))));
    b[of(BONE.upper, side)] = upper; b[of(BONE.fore, side)] = fore; b[of(BONE.hand, side)] = M.mul(fore, about(JOINT.wrist, side, M.rx(tool ? -.1 : .08)));
  }
  return b;
}

export const Suits = {build: {artemis, maverick, dominator}, pose, BONE, SHAPES,
  // Where each upgrade sits, for the lines out to its name: a bone and a point on it at rest.
  PARTS: {visor: [BONE.head, [-.1, 1.74, .13]], chest: [BONE.body, [.1, 1.4, .15]], pack: [BONE.body, [.155, 1.3, -.17]], jets: [BONE.body, [.15, 1.5, -.3]], leg: [BONE.thigh[1], [-.13, .74, .08]], shoulder: [BONE.upper[0], [.3, 1.45, 0]], belt: [BONE.body, [.16, 1.05, .06]], boot: [BONE.foot[0], [.12, .07, .14]]}};
