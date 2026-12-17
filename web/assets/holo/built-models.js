// Things that get built: a fleet carrier, its lines our own, and a cargo canister. z to the bow, y up, in the same
// hologram as the ships (holo.js).
import {M, V} from './holo.js';
const TAU = Math.PI * 2, hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
// A shape seen from above and cut to a thickness, or seen from the side.
const shapes = (kit) => ({plan: (shape, y, thick, o = {}, m = M.id()) => kit.on({m: M.chain(m, M.move(0, y, 0), M.rx(Math.PI / 2)), tone: o.tone ?? .62}, () => kit.cut(shape, thick, {bevel: .05, ink: .95, ...o})), side: (shape, x, thick, o = {}) => kit.on({m: M.chain(M.move(x, 0, 0), M.ry(-Math.PI / 2)), tone: o.tone ?? .62}, () => kit.cut(shape, thick, {bevel: .05, ink: .95, ...o}))});
// A carrier without her tower, which stands at the bow, past the last pads. Docking draws the two apart.
function deck(kit) {
  const {plan, side} = shapes(kit);
  const slab = (w, h, d, at, o = {}) => kit.on({m: M.move(...at), tone: o.tone ?? .62, kind: o.kind || 'solid'}, () => kit.box(w, h, d, {corner: .08, bevel: .03, ink: .8, ...o})), lit = (w, h, d, at) => slab(w, h, d, at, {kind: 'lit', ink: 0, corner: .01, bevel: .004});
  // The hull: a long armoured body under a wide flight deck whose bow splits in two.
  kit.on({m: M.move(0, 0, -1), tone: .5}, () => kit.cut([[-1.9, -.5], [-1.25, -1.05], [1.25, -1.05], [1.9, -.5], [1.9, .4], [1.5, .62], [-1.5, .62], [-1.9, .4]], 11.4, {bevel: .08, ink: .8}));
  plan([[-2.3, -5.7], [2.3, -5.7], [2.55, 1.6], [2, 6.4], [1.05, 8], [.62, 7.2], [.55, 4.7], [-.55, 4.7], [-.62, 7.2], [-1.05, 8], [-2, 6.4], [-2.55, 1.6]], .78, .3, {tone: .7});
  kit.both(() => { side([[2.6, -.95], [6.4, -.2], [7.7, .4], [7.7, .62], [2.6, .62]], 1.28, 1, {tone: .52}); slab(.5, .5, 4.6, [2.05, .2, 2.6], {tone: .44}); plan([[2.35, -4.6], [3.75, -3.7], [3.75, -.9], [2.35, .1]], .42, .34, {tone: .66}); side([[-3.6, -1.3], [-1.2, -1.3], [-1.6, .3], [-3.2, .3]], 3.05, .34, {tone: .46}); });
  side([[-6, -1.05], [3.4, -1.05], [1.8, -1.95], [-4.9, -1.95]], 0, 1.5, {tone: .42}); for (let i = 0; i < 6; i++) slab(1.9, .12, .2, [0, -1.6, -4.4 + i * 1.15], {tone: .8});
  // Landing pads: their edges lit, a cross-line through each. Pads 1 and 2 are nearest her engines, 7 and 8 her bow.
  const pad = (x, z, w, d, y = .96) => { slab(w, .06, d, [x, y, z], {tone: .4, ink: 1, corner: .05}); kit.line([[x - w * .3, y + .04, z - d * .34], [x + w * .3, y + .04, z - d * .34], [x + w * .3, y + .04, z + d * .34], [x - w * .3, y + .04, z + d * .34]], .9, true); lit(w * .34, .02, .07, [x, y + .045, z]); };
  for (const x of [-1.16, 1.16]) for (const z of [2.9, .7, -1.5, -3.7]) pad(x, z, 1.75, 1.75); for (const x of [-3.05, 3.05]) for (const z of [-1.7, -3.1]) pad(x, z, 1, 1.05, .62); for (let i = 0; i < 9; i++) lit(.1, .02, .34, [0, .95, 3.2 - i]);
  // Her drives.
  slab(4.5, 2, 1.7, [0, -.25, -7.2], {tone: .48, corner: .4}); for (const [x, y] of [[-1.35, -.25], [1.35, -.25], [0, -.75], [0, .35]]) { const r = x ? .72 : .42; kit.on({m: M.move(x, y, -8.25), tone: .4}, () => kit.round(r, .55, {sides: 22, r2: r * .84})); kit.on({m: M.chain(M.move(x, y, -8.54), M.ry(Math.PI)), kind: 'lit'}, () => kit.round(r * .72, .02, {sides: 20, ink: 1})); }
  // Plating down her sides, and the lights of everyone aboard.
  kit.both(() => { for (let i = 0; i < 9; i++) kit.line([[1.91, -.46, -6.2 + i * 1.15], [1.91, .38, -6.2 + i * 1.15]], .5); kit.line([[1.91, -.06, -6.6], [1.91, -.06, 4.6]], .55); kit.on({kind: 'lit'}, () => { for (let i = 0; i < 46; i++) { const z = -6.3 + hash(i) * 10.6, y = [-.3, .12, .28][i % 3] + (hash(i + 90) - .5) * .06, w = .04 + hash(i + 50) * .12; kit.quad([1.915, y, z], [1.915, y, z + w], [1.915, y + .045, z + w], [1.915, y + .045, z], [1, 0, 0]); } }); });
}
// A low wedge with the bridge on it, its windows looking back down the deck at whoever's landing.
function tower(kit) {
  const {plan, side} = shapes(kit);
  side([[4.05, .5], [4.05, 1.02], [5.7, 1.86], [7.2, 1.86], [7.95, 1.1], [7.95, .5]], 0, 2.5, {tone: .64}); kit.both(() => side([[4.3, .5], [4.3, .95], [5.9, 1.42], [6.9, 1.42], [7.4, .8], [7.4, .5]], 1.6, .68, {tone: .54}));
  side([[5.55, 1.8], [5.8, 3.15], [6.95, 3.15], [7.1, 1.8]], 0, 1.3, {tone: .7}); plan([[-2.2, 5.75], [2.2, 5.75], [2.45, 6.35], [1.5, 7.1], [-1.5, 7.1], [-2.45, 6.35]], 3.4, .42, {tone: .76});
  kit.on({kind: 'lit'}, () => { kit.both(() => kit.quad([.12, 2.3, 5.63], [.5, 2.3, 5.63], [.5, 2.78, 5.71], [.12, 2.78, 5.71], [0, .2, -1])); kit.quad([-1.9, 3.14, 5.73], [1.9, 3.14, 5.73], [1.9, 3.3, 5.73], [-1.9, 3.3, 5.73], [0, 0, -1]); });
  for (const [x, z, high, r] of [[0, 6.5, 4.7, .05], [.6, 6.75, 4.25, .035], [-.6, 6.75, 4.4, .035]]) kit.on({tone: .8}, () => kit.tube([[x, 3.4, z], [x, high, z]], r, {ink: .7}));
}
function carrier(kit) { deck(kit); tower(kit); }
// A canister, its lid lit.
const canister = (kit) => { kit.on({tone: .7}, () => kit.round(.5, 1.25, {sides: 8, ink: .9})); for (const z of [-.36, .36]) kit.on({m: M.move(0, 0, z), tone: .95}, () => kit.round(.56, .14, {sides: 8, ink: .8})); kit.on({m: M.move(0, 0, .64), kind: 'warm'}, () => kit.round(.3, .03, {sides: 8, ink: .6})); };
// A run of them, each on a bone of its own.
const canisters = (kit) => { for (let i = 0; i < 18; i++) kit.on({bone: i}, () => canister(kit)); };
export const BuiltModels = {carrier, deck, tower, canister, canisters, V, TAU};
