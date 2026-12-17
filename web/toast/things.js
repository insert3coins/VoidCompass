// The holograms on the notifications' cards (5.9.2): the thing itself, by itself. What it's of comes from toast_subjects.py (`form`,
// and whatever that form needs); the models are the Navigation HUD's. Worlds, stars and plants have their own colours, the rest the
// card's. An achievement's stands in a medal.
import {STAGES, THREE, M, MiningModels, ThreeSurface, hero, clamp, fract, smooth, ends, hash, TAU} from '../navigation_hud/scene-three.js';
import {BuiltModels as B} from '../assets/holo/built-models.js';
import {Suits} from '../assets/holo/suits.js';
import * as Ships from '../assets/holo/ships.js';
import {placed} from '../assets/holo/worlds.js';
import {lookOf} from '../assets/holo/world-looks.js';
import {drawnAs, starFamily, starTint} from '../assets/holo/words.js';
import {cornersOf} from '../navigation_hud/kit-three.js';
import {sun} from '../navigation_hud/suns.js';
import {PLACES, fitted, floor, marker} from '../navigation_hud/moments.js';
import {grown} from '../navigation_hud/survey-scenes.js';

// Its frame: four and a half across, whatever it is; a medal's has room for the ring.
const FRAME = {at: [0, 0, 0], from: [.08, .24, 1], width: 4.6, height: 3.5, fov: 24}, MEDAL = {...FRAME, from: [.05, .14, 1], width: 4.62, height: 4.62}, GROUND = -1.15;
const spring = (t) => t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const around = (s, n, tint, {R = 1.7, size = .17, turn = .35, up = 0} = {}) => { const all = Array.from({length: n}, () => s.glow([0, 0, 0], size, tint, .95)); s.animations.push((st) => all.forEach((one, i) => { const a = i * TAU / n + st.clock * turn; one.position.set(Math.cos(a) * R, up + Math.sin(a) * R * .34, Math.sin(a) * R * .9); })); return all; };

function world(s) {
  const d = s.state.data, what = {look: lookOf(d.class), name: d.name || 'card', air: d.air, lava: d.lava, rings: d.rings, known: d.known !== false}, R = d.rings?.length ? .95 : 1.25; placed(s, what, [0, 0, 0], R, {spin: .12, lean: .22});
  // What's been found on it: one for each, going round it.
  (d.marks || []).forEach(([tint, n], i) => around(s, n, tint, {R: R * 1.3 + i * .22, turn: .4 - i * .1, up: .12 * i, size: .2}));
}
function star(s) { sun(s, [0, 0, 0], ['neutron', 'dwarf'].includes(s.state.targetFamily) ? 1.15 : s.state.targetFamily === 'blackhole' ? 1.5 : 1.05); }
function life(s) {
  const [name, colour] = String(s.state.data.name || '').split(' - '), seat = new THREE.Group(); seat.position.set(0, GROUND - .05, 0); s.root.add(seat);
  for (const [r, ink] of [[1.25, .8], [1.42, .3]]) s.circle(r, [0, 0, 0], 'state', ink, {parent: seat, segments: 64}); const plant = grown(s, {name, colour: colour || '', sure: true}, seat, 2.3, {room: 2.7}), size = plant.scale.x;
  s.animations.push((st) => { plant.rotation.y = .6 + st.clock * .3; plant.scale.setScalar(Math.max(.001, size * spring(st.clock / .7))); });
}
function ship(s) {
  const d = s.state.data, fit = fitted(s, d.ship, [0, d.fx === 'heat' ? .1 : 0, 0], [3.9, 2], {yaw: -.62, bank: .3}), craft = hero(s, fit.at, fit.size, {yaw: -.62, bank: .3, type: d.ship}), hull = craft.userData; if (hull.burn) hull.burn.value = d.fx === 'dark' ? 0 : .7;
  s.animations.push((st) => { craft.position.y = fit.at[1] + Math.sin(st.clock * 1.1) * .05; craft.rotation.z = Math.sin(st.clock * .7) * .03; });
  struck(s, craft, d.fx);
}
// What's happening to it.
function struck(s, craft, fx) {
  if (fx === 'shield' || fx === 'bare') { const shell = s.mesh(new THREE.SphereGeometry(1, 36, 22), 'shell', [0, 0, 0], [2.05, 1.12, 1.3], 2.2, s.root), wire = [0, .7, -.7].map((y) => s.circle(Math.sqrt(1 - y * y), [0, y * 1.12, 0], 'state', .5, {segments: 60})); wire.forEach((c) => c.scale.set(2.05, 1.3, 1));
    s.animations.push((st) => { const on = fx === 'shield' ? smooth(0, .8, st.clock) * (.8 + .2 * Math.sin(st.clock * 3)) : clamp(1 - st.clock / 1.6) * (fract(st.clock * 7) < .55 ? 1 : .2); shell.material.uniforms.uOpacity.value = 2.2 * on * s.opacity; wire.forEach((c) => { c.material.opacity = .5 * on * s.opacity; }); }); }
  if (fx === 'heat') { const embers = Array.from({length: 14}, (_, i) => s.glow([0, 0, 0], .16 + hash(i) * .14, i % 3 ? 'orange' : 'gold', .9)), glow = s.glow([0, 0, -.4], 3.6, 'orange', .4); s.animations.push((st) => { glow.material.opacity = (.3 + .12 * Math.sin(st.clock * 4)) * s.opacity; embers.forEach((one, i) => { const t = fract(st.clock * (.35 + hash(i + 2) * .3) + hash(i + 5)); one.position.set((hash(i + 9) - .5) * 3, -.5 + t * 2, .5 + (hash(i + 13) - .5)); one.material.opacity = ends(t) * .9 * s.opacity; }); }); }
  if (fx === 'hit') { const flash = [0, 1, 2].map(() => s.glow([0, 0, .8], 1, 'white', .9)), bits = s.line(Array.from({length: 24}, () => [0, 0, 0]), 'orange', .95, s.root, true), v = bits.geometry.attributes.position; bits.frustumCulled = false; s.animations.push((st) => { flash.forEach((one, i) => { const beat = st.clock * .9 + i / 3, n = Math.floor(beat) * 3 + i, t = fract(beat); one.position.set((hash(n) - .5) * 2.4, (hash(n + 7) - .5) * .9, .9); one.scale.setScalar(.25 + t * .9); one.material.opacity = (1 - t) ** 3 * s.opacity; for (let k = 0; k < 4; k++) { const j = i * 4 + k, a = hash(n * 5 + k) * TAU, far = .15 + t * 1.1, [x, y] = [one.position.x + Math.cos(a) * far, one.position.y + Math.sin(a) * far], long = t < .7 ? .16 : 0; v.setXYZ(j * 2, x, y, .9); v.setXYZ(j * 2 + 1, x + Math.cos(a) * long, y + Math.sin(a) * long, .9); } }); v.needsUpdate = true; }); }
  if (fx === 'dark') s.animations.push((st) => { const on = st.clock < 1 ? fract(st.clock * 9) < .5 ? 1 : .3 : .42 + .05 * Math.sin(st.clock * 2); for (const k of s.kits) k.dim.value = on; });
  if (fx === 'pull') { const rings = Array.from({length: 5}, () => s.circle(1, [0, 0, 0], 'state', .8, {tilt: 0, segments: 48})); s.animations.push((st) => rings.forEach((c, i) => { const t = fract(st.clock * .5 + i / 5); c.scale.setScalar(.35 + t * 2.1); c.position.z = -2 + t * 3; c.rotation.z = st.clock * .6; c.material.opacity = ends(t) * .7 * s.opacity; })); }
  if (fx === 'wanted') { const frame = new THREE.Group(); s.root.add(frame); for (const x of [-1, 1]) for (const y of [-1, 1]) s.line([[x * 1.9, y * .7, 1], [x * 1.9, y * 1.15, 1], [x * 1.45, y * 1.15, 1]], 'state', .95, frame); s.animations.push((st) => { frame.scale.setScalar(1 + .4 * (1 - smooth(0, .5, st.clock)) + .02 * Math.sin(st.clock * 3)); }); }
}
function craft(s) { const d = s.state.data, one = s.craft(d.craft || 'scarab', [0, -.15, 0], 2.9, {yaw: -.66}); s.animations.push((st) => { one.userData.drive?.(st.clock * 1.4); one.rotation.y = -.66 + Math.sin(st.clock * .5) * .16; }); struck(s, one, d.fx); }

const sizes = new Map(), boxOf = (name, build) => { if (!sizes.has(name)) { const at = cornersOf(name, build), box = [0, 1, 2].map((i) => [Math.min(...at.map((p) => p[i])), Math.max(...at.map((p) => p[i]))]), mid = box.map(([a, b]) => (a + b) / 2); sizes.set(name, {mid, r: Math.max(...at.map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2])))}); } return sizes.get(name); };
function place(s, key = drawnAs(s.state.data.type || ''), k = 1.62) {
  const p = PLACES[key] || PLACES.coriolis, build = key === 'carrier' ? B.carrier : p.build, name = key === 'carrier' ? 'carrier' : build.name, {mid, r} = boxOf(name, build), g = new THREE.Group(), round = Boolean(p.roll), low = ['port', 'settlement', 'site'].includes(key); g.scale.setScalar(k / r); g.rotation.set(low ? .16 : .14, .68, 0); s.root.add(g);
  const body = s.kit(name, build, {parent: g, outline: .02, wide: .8, least: r > 4 ? .35 : 0}); body.position.set(...mid.map((v) => -v)); s.animations.push((st) => { if (round) body.rotation.z = st.clock * .14; else g.rotation.y = .68 + Math.sin(st.clock * .4) * .3; });
  // Still going up: only as much of it as there is.
  const built = s.state.data.built ?? 1; if (built < 1) { s.kit(name, build, {parent: g, outline: 0, wide: .7, only: 'lines', alpha: .4}).position.copy(body.position); body.cut.value = (built * 2 - 1) * k * .8; s.circle(1.35, [0, body.cut.value, 0], 'white', .8, {segments: 60}); }
}
const carrier = (s) => place(s, 'carrier', 2.2);
function suit(s) {
  const kind = /maverick/i.test(s.state.data.suit || '') ? 'maverick' : /dominator/i.test(s.state.data.suit || '') ? 'dominator' : 'artemis', g = new THREE.Group(), body = s.kit(`suit ${kind}`, Suits.build[kind], {parent: g, outline: .0055}); g.position.set(0, GROUND - .1, 0); g.scale.setScalar(1.5); s.root.add(g); for (const [r, ink] of [[1.1, .8], [1.28, .3]]) s.circle(r, [0, GROUND - .1, 0], 'state', ink, {segments: 60});
  s.animations.push((st) => { body.pose(Suits.pose(st.clock, {walking: false, tool: kind !== 'dominator'})); g.rotation.y = -.5 + Math.sin(st.clock * .4) * .35; });
}

// ---- On the ground, and among the rocks ------------------------------------------------------------------------------------------
function rig(s) {
  const how = s.state.data.state, tint = how === 'full' ? 'green' : 'orange', g = new THREE.Group(); g.position.set(0, GROUND, 0); g.scale.setScalar(2.9); s.root.add(g); const cage = s.mesh(new THREE.CylinderGeometry(.17, .22, .62, 8, 1, true), 'shell', [0, .37, 0], [1, 1, 1], 1.8, g, {side: THREE.DoubleSide}); s.outline(cage, 'state', .95, 20);
  for (let i = 0; i < 4; i++) { const a = (i + .5) * TAU / 4; s.line([[Math.cos(a) * .2, .1, Math.sin(a) * .2], [Math.cos(a) * .34, 0, Math.sin(a) * .34]], 'state', .95, g); s.line([[Math.cos(a) * .17, .66, Math.sin(a) * .17], [0, .8, 0]], 'state', .7, g); }
  const load = s.mesh(new THREE.CylinderGeometry(.14, .18, .58, 8), 'lamp', [0, .36, 0], [1, 1, 1], .95, g, {tint}), ring = [.44, .52].map((r, i) => s.circle(r, [0, .01, 0], 'state', i ? .3 : .8, {parent: g, segments: 48})); cage.renderOrder = 3;
  s.animations.push((st) => { g.rotation.y = st.clock * .3; const fill = how === 'full' ? smooth(0, 1.2, st.clock) : how === 'new' ? .08 + .06 * Math.sin(st.clock * 2) : 0; load.visible = fill > .02; load.scale.y = Math.max(.02, fill); load.position.y = .07 + .29 * fill; const lost = how === 'gone' || how === 'far' ? .55 + .45 * Math.sin(st.clock * (how === 'far' ? 5 : 1.5)) : 1; for (const c of ring) c.material.opacity = .7 * lost * s.opacity; cage.material.uniforms.uOpacity.value = 1.8 * (how === 'gone' ? .45 : 1) * s.opacity; });
}
function ore(s) {
  const out = s.state.data.state === 'out', disc = new THREE.Group(); disc.position.set(0, GROUND, 0); s.root.add(disc); for (const [r, ink] of [[1.5, .8], [1.1, .25]]) s.circle(r, [0, 0, 0], 'state', ink, {parent: disc, segments: 60, dashed: out});
  const lumps = Array.from({length: 5}, (_, i) => { const a = i * 1.35, r = i ? .78 : 0, size = (i ? .3 : .52) * (1 + hash(i) * .3), one = s.mesh(new THREE.DodecahedronGeometry(size, 0), out ? 'hull' : 'lamp', [Math.cos(a) * r, size * .62, Math.sin(a) * r], [1, .85, 1], out ? .45 : .95, disc, {tint: out ? 'state' : 'orange'}); one.rotation.set(hash(i + 3) * 3, hash(i + 4) * 3, 0); s.outline(one, out ? 'state' : 'gold', out ? .4 : .8, 10); return one; });
  s.animations.push((st) => { disc.rotation.y = st.clock * .25; lumps.forEach((one, i) => one.scale.setScalar(Math.max(.001, spring((st.clock - i * .08) / .5)))); });
}
// A stretch of ground marked out: a survey, a plan for the rigs, the circle to keep inside.
function area(s) {
  const disc = floor(s, [0, GROUND + .25, 0], 1.7), pins = Array.from({length: 5}, (_, i) => { const a = i * TAU / 5 + .4, g = marker(s, disc, 'orange', {tall: .5, size: .07}); g.position.set(Math.cos(a) * 1.02, 0, Math.sin(a) * 1.02); return g; }), sweep = s.line([[0, .02, 0], [1.7, .02, 0]], 'green', .9, disc); s.animations.push((st) => { sweep.rotation.y = -st.clock * .9; disc.rotation.y = .3 + st.clock * .12; pins.forEach((g, i) => g.scale.setScalar(Math.max(.001, spring((st.clock - .2 - i * .12) / .5)))); });
}
function mark(s) {
  const disc = floor(s, [0, GROUND, 0], 1.5), pin = marker(s, disc, 'state', {tall: 1.75, size: .24}), rings = [0, 1].map(() => s.circle(1, [0, .03, 0], 'state', .9, {parent: disc, segments: 48})); s.animations.push((st) => { disc.rotation.y = st.clock * .2; pin.scale.y = Math.max(.001, spring(st.clock / .6)); rings.forEach((c, i) => { const q = fract(st.clock * .5 + i * .5); c.scale.setScalar(.2 + q * 1.3); c.material.opacity = (1 - q) * .9 * s.opacity; }); });
}
function rock(s) { const k = s.kit('rock 6 0.24', (kit) => MiningModels.rock(kit, 6, .24), {outline: .02}), g = new THREE.Group(); g.add(k); g.scale.setScalar(1.15); s.root.add(g); s.animations.push((st) => { k.pose(MiningModels.rockPose(st.clock, false)); g.rotation.y = st.clock * .16; }); }
function cans(s) { const g = new THREE.Group(), k = s.kit('canisters', B.canisters, {parent: g, outline: .05, wide: .7}), spots = [[-.95, 0], [0, 0], [.95, 0], [-.48, .86], [.48, .86]]; g.position.set(0, -.55, 0); g.rotation.set(0, -.5, 0); s.root.add(g); s.animations.push((st) => { g.rotation.y = -.5 + Math.sin(st.clock * .4) * .25; k.pose(Array.from({length: 18}, (_, i) => spots[i] ? M.chain(M.move(spots[i][0], spots[i][1] + (1 - smooth(0, 1, (st.clock - i * .1) / .4)) * 1.4, 0), M.rz(i), M.size(.78 * Math.max(.02, spring((st.clock - i * .1) / .45)))) : M.size(0))); }); }

// ---- Signals, the way you've come, and what you keep ---------------------------------------------------------------------------------
function signal(s) {
  const disc = floor(s, [0, GROUND + .1, 0], 1.6), pin = marker(s, disc, 'state', {tall: 1.35, size: .2}), waves = [0, 1, 2].map(() => s.circle(1, [0, GROUND + 1.45, 0], 'state', .9, {tilt: 0, segments: 48})); pin.position.set(0, 0, 0); s.animations.push((st) => { disc.rotation.y = st.clock * .3; waves.forEach((c, i) => { const q = fract(st.clock * .55 + i / 3); c.scale.setScalar(.2 + q * 1.2); c.material.opacity = (1 - q) ** 1.3 * .9 * s.opacity; }); });
}
function galaxy(s) {
  const n = 1500, at = new Float32Array(n * 3), ink = new Float32Array(n * 3), tone = s.tone('state'), warm = s.tone('gold'); for (let i = 0; i < n; i++) { const r = hash(i) ** .7 * 1.95, a = (i % 2) * Math.PI + r * 2.3 + (hash(i + 5) - .5) * (.9 - r * .25), k = clamp(1 - r / .7), near = .45 + hash(i + 8) * .55; at.set([Math.cos(a) * r, (hash(i + 3) - .5) * .28 * (1 + k * 2), Math.sin(a) * r], i * 3); ink.set([0, 1, 2].map((j) => (tone.toArray()[j] * (1 - k) + warm.toArray()[j] * k) * near), i * 3); }
  const g = new THREE.Group(); g.rotation.x = .62; s.root.add(g); const cloud = s.points(at, {colors: ink, size: .055, opacity: .95, parent: g, fog: false}); s.glow([0, 0, 0], 1.5, 'gold', .5, g); const path = s.line([[1.25, .06, .75], [.7, .3, .5], [-.1, .36, -.35], [-1.1, .06, -.75]], 'white', .95, g); s.animations.push((st) => { cloud.rotation.y = path.rotation.y = -st.clock * .07; });
}
// A discovery card, turning to show both its sides.
function card(s) {
  const g = new THREE.Group(); s.root.add(g); const [w, h] = [.95, 1.35], frame = (k) => [[-w * k, -h * k, 0], [w * k, -h * k, 0], [w * k, h * k, 0], [-w * k, h * k, 0], [-w * k, -h * k, 0]]; s.mesh(new THREE.BoxGeometry(w * 2, h * 2, .05), 'band', [0, 0, 0], [1, 1, 1], .6, g); for (const z of [.04, -.04]) { s.line(frame(1), 'state', 1, g).position.z = z; s.line(frame(.88), 'white', .6, g).position.z = z; const gem = s.mesh(new THREE.OctahedronGeometry(.42, 0), 'lamp', [0, .12, z * 3], [1, 1.25, .25], 1, g, {tint: 'gold'}); s.outline(gem, 'white', .8, 10); s.line([[-.5, -.85, z], [.5, -.85, z]], 'state', .9, g); }
  s.animations.push((st) => { g.rotation.y = st.clock < 1 ? -Math.PI * 2 * (1 - smooth(0, 1, st.clock)) + .35 : .35 + Math.sin((st.clock - 1) * .9) * .5; g.position.y = Math.sin(st.clock * 1.3) * .05; });
}
function glass(s) {
  const g = new THREE.Group(); s.root.add(g); const half = (up) => { const m = s.mesh(new THREE.CylinderGeometry(up ? .72 : .06, up ? .06 : .72, 1.05, 24, 1, true), 'shell', [0, up ? .55 : -.55, 0], [1, 1, 1], 2, g, {side: THREE.DoubleSide}); m.renderOrder = 4; }; half(true); half(false); for (const y of [-1.1, 1.1]) { const lid = s.mesh(new THREE.CylinderGeometry(.82, .82, .1, 24), 'hull', [0, y, 0], [1, 1, 1], 1, g); s.outline(lid, 'state', .9, 30); } for (let i = 0; i < 3; i++) { const a = i * TAU / 3; s.line([[Math.cos(a) * .76, -1.05, Math.sin(a) * .76], [Math.cos(a) * .76, 1.05, Math.sin(a) * .76]], 'state', .9, g); }
  const top = s.mesh(new THREE.CylinderGeometry(.5, .04, .7, 20), 'lamp', [0, .4, 0], [1, 1, 1], .9, g, {tint: 'gold'}), heap = s.mesh(new THREE.ConeGeometry(.6, .6, 20), 'lamp', [0, -.75, 0], [1, 1, 1], .9, g, {tint: 'gold'}), thread = s.line([[0, 0, 0], [0, -.9, 0]], 'gold', .9, g); s.animations.push((st) => { const run = .35 + .3 * Math.sin(st.clock * .35); top.scale.setScalar(1 - run * .6); top.position.y = .04 + .35 * (1 - run * .6); heap.scale.setScalar(.5 + run * .7); heap.position.y = -1.04 + .3 * (.5 + run * .7); thread.material.opacity = (.6 + .4 * Math.sin(st.clock * 20)) * s.opacity; g.rotation.y = st.clock * .4; });
}
function gem(s) { const g = new THREE.Group(); s.root.add(g); for (const [x, y, z, k, tint] of [[0, 0, 0, 1.05, 'state'], [-1.05, -.45, .3, .5, 'gold'], [1.02, -.5, .2, .58, 'accent']]) { const one = s.mesh(new THREE.OctahedronGeometry(k, 0), 'band', [x, y, z], [.72, 1.2, .72], .85, g, {tint}); s.outline(one, 'white', .75, 10); } s.animations.push((st) => { g.rotation.y = st.clock * .5; g.position.y = Math.sin(st.clock * 1.2) * .05; }); }

export const THINGS = {world, star, life, ship, craft, station: (s) => place(s), carrier, suit, rig, ore, area, mark, rock, cans, signal, galaxy, card, glass, gem};
// An achievement's medal: a ring round it, notched, with a light for each of its tiers going round.
function medal(s) {
  const g = new THREE.Group(); g.position.z = -1.2; s.root.add(g); for (const [r, ink] of [[2.02, 1], [1.9, .4]]) s.circle(r, [0, 0, 0], 'gold', ink, {tilt: 0, parent: g, segments: 120}); const notches = []; for (let i = 0; i < 48; i++) { const a = i * TAU / 48, k = i % 4 ? 2.1 : 2.17; notches.push([Math.cos(a) * 2.05, Math.sin(a) * 2.05, 0], [Math.cos(a) * k, Math.sin(a) * k, 0]); } s.line(notches, 'gold', .85, g, true); const lights = Array.from({length: 3}, () => s.glow([0, 0, .1], .38, 'gold', .95, g)), glow = s.glow([0, 0, -.3], 5.2, 'gold', .2, g);
  s.animations.push((st) => { const on = spring(st.clock / .8); g.scale.setScalar(Math.max(.001, on)); g.rotation.z = -st.clock * .05; glow.material.opacity = (.16 + .5 * clamp(1 - st.clock / 1.4)) * s.opacity; lights.forEach((one, i) => { const a = i * TAU / 3 - st.clock * .5; one.position.set(Math.cos(a) * 2.02, Math.sin(a) * 2.02, .1); }); });
}
STAGES.thing = (s) => {
  const d = s.state.data, draw = THINGS[d.form]; s.shot = {...(d.medal ? MEDAL : FRAME)}; if (!d.medal) { draw?.(s); return; }
  medal(s); const root = s.root, inner = new THREE.Group(); inner.scale.setScalar(.84); root.add(inner); s.root = inner; try { draw?.(s); } finally { s.root = root; }
};

// ---- Drawing them -------------------------------------------------------------------------------------------------------------------------
// One renderer for every card: each is drawn in turn and copied onto its own canvas.
const FRAME_MS = 1000 / 30, STILL = 6.2, LATE_MS = 2500;
export class Holograms {
  constructor(deck) { this.surface = new ThreeSurface(deck); this.cards = new Map(); this.frameId = 0; this.last = 0; this.palette = {}; this.mode = 'full'; this.calm = false; this.loop = (now) => this.tick(now); }
  get failed() { return this.surface.failed; }
  // `cards`: [{id, canvas, about, tone, medal}] as they stand now.
  show(cards, {palette, mode = 'full', calm = false}) {
    this.palette = palette; this.mode = mode; this.calm = calm; const seen = new Set();
    for (const {id, canvas, about, tone, medal: worn} of cards) {
      seen.add(id); const d = {...about, medal: worn}, kept = this.cards.get(id), shipKey = String(d.ship || '').toLowerCase(); if (shipKey) Ships.ship(shipKey);
      const identity = JSON.stringify([d, tone]); if (kept?.identity === identity) { kept.canvas = canvas; continue; }
      // The same card with more known of it (its scan has come in) goes on from where it was.
      this.cards.set(id, {id, canvas, since: performance.now(), identity, state: {key: 'thing', identity, shipKey, targetKey: '', d: {}, data: d, c: tone, targetTone: d.star ? starTint(d.star) : '', targetFamily: d.star ? starFamily(d.star) : '', halo: 1, clock: kept?.state.clock || 0}});
    }
    for (const id of [...this.cards.keys()]) if (!seen.has(id)) this.cards.delete(id);
    this.start();
  }
  start() { if (!this.frameId && this.cards.size && !this.failed) this.frameId = requestAnimationFrame(this.loop); }
  stop() { cancelAnimationFrame(this.frameId); this.frameId = 0; }
  tick(now) {
    this.frameId = 0; if (this.failed || !this.cards.size) return; const gone = now - this.last;
    if (gone >= FRAME_MS - .1) { this.last = now; const step = Math.min(.1, gone / 1000), still = this.calm || this.mode === 'still'; for (const one of this.cards.values()) { one.state.clock = still ? STILL : one.state.clock + step; this.draw(one, still); } if (still && [...this.cards.values()].every((one) => one.drawn)) { this.frameId = 0; setTimeout(() => this.start(), 1000); return; } }
    this.frameId = requestAnimationFrame(this.loop);
  }
  draw(one, settled = false) {
    // A hull that's still on its way is waited for, so a stand-in never flashes up first.
    const {shipKey} = one.state; if (shipKey && !Ships.ship(shipKey) && Ships.coming(shipKey) && performance.now() - one.since < LATE_MS) return;
    this.surface.render([{state: one.state, alpha: 1, fold: 1}], this.palette, {settled}); const from = this.surface.canvas, to = one.canvas, ctx = to.getContext('2d'); if (to.width !== from.width || to.height !== from.height) { to.width = from.width; to.height = from.height; }
    ctx.clearRect(0, 0, to.width, to.height); ctx.drawImage(from, 0, 0); one.drawn = true; const box = to.parentElement?.classList, known = one.state.data.form in THINGS; box?.toggle('blank', !known); box?.toggle('drawn', known || Boolean(one.state.data.medal));
  }
  resize() { this.surface.resize(); }
  dispose() { this.stop(); this.surface.dispose(); this.cards.clear(); }
}
