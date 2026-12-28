// The holograms of the overlays with a window of their own (6.0.1): the station you're at, the star ahead, a world and what's in its
// ground, the way to your waypoint, the signals heard here, a world that pulls hard, your hold, GalNet's relay, your stream's chat and your postcards. `st.data` is from own-says.js.
// Only what's known is drawn: a signal has a place on its dial, not a made-up one in space.
import {THREE, M, SHOT, hero, clamp, lerp, fract, smooth, ends, hash, TAU} from './scene-three.js';
import {BuiltModels as B} from '../assets/holo/built-models.js';
import {placed} from '../assets/holo/worlds.js';
import {cornersOf} from './kit-three.js';
import {sun} from './suns.js';
import {PLACES, fitted, floor, marker, over, pacer, settling, turning, walker} from './moments.js';

const spring = (t) => t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

// ---- The station, as itself ---------------------------------------------------------------------------------------------------
const measured = new Map();
function across(name, build) { if (!measured.has(name)) { const at = cornersOf(name, build), box = [0, 1, 2].map((i) => [Math.min(...at.map((p) => p[i])), Math.max(...at.map((p) => p[i]))]); measured.set(name, {box, r: Math.max(...at.map((p) => Math.hypot(p[0] - (box[0][0] + box[0][1]) / 2, p[1] - (box[1][0] + box[1][1]) / 2, p[2] - (box[2][0] + box[2][1]) / 2)))}); } return measured.get(name); }
function place(s) {
  const key = s.state.data.model in PLACES ? s.state.data.model : 'coriolis', p = PLACES[key], build = key === 'carrier' ? B.carrier : p.build, name = key === 'carrier' ? 'carrier' : build.name, {box, r} = across(name, build), low = ['port', 'settlement', 'site'].includes(key), K = (low ? 2.75 : key === 'carrier' ? 3.4 : 2.5) / r, round = Boolean(p.roll);
  s.shot = {...SHOT, from: [.03, low ? .36 : .18, 1]}; s.stars({count: 60}); const at = [-3.05, low ? -.75 : -.28, 0], g = new THREE.Group(); g.position.set(...at); g.scale.setScalar(K); g.rotation.set(low ? 0 : .14, round ? .62 : .7, 0); s.root.add(g);
  const body = s.kit(name, build, {parent: g, outline: .02, wide: .8, least: r > 4 ? .35 : 0}); body.position.set(...box.map(([a, z]) => -(a + z) / 2));
  if (s.state.data.ground) { const disc = new THREE.Group(); disc.position.set(at[0], at[1] + (box[1][0] - (box[1][0] + box[1][1]) / 2) * K, 0); s.root.add(disc); for (const [k, ink] of [[1, .8], [.7, .25], [1.12, .3]]) s.circle(2.75 * k, [0, 0, 0], 'state', ink, {parent: disc, segments: 72}); s.mesh(new THREE.CircleGeometry(2.75, 64), 'ground', [0, -.02, 0], [1, 1, 1], 1.6, disc, {side: THREE.DoubleSide}).rotation.x = -Math.PI / 2; }
  // Ships coming and going, and the beacons on her.
  const boats = Array.from({length: 6}, (_, i) => s.glow([0, 0, 0], .2, i % 3 ? 'white' : 'orange', .9)), wake_ = boats.map((_, i) => s.line([[0, 0, 0], [0, 0, 0]], i % 3 ? 'white' : 'orange', .5, s.root, true));
  s.animations.push((st) => {
    if (round) body.rotation.z = st.clock * .08; else g.rotation.y = .7 + st.clock * .06;
    boats.forEach((boat, i) => { const t = fract(st.clock * (.05 + hash(i) * .03) + hash(i + 4)), a = hash(i + 7) * TAU, way = (k) => { const far = 2.6 + (1 - k) * 4.5; return [at[0] + Math.cos(a) * far * .9, at[1] + Math.sin(a * 2.3) * .9 * (1.2 - k) + (low ? .8 * (1 - k) + .5 : 0), Math.sin(a) * far * .5 + .6]; }, k = i % 2 ? t : 1 - t, [x, y, z] = way(k), q = way(clamp(k - (i % 2 ? .035 : -.035), 0, 1)), v = wake_[i].geometry.attributes.position; boat.position.set(x, y, z); boat.material.opacity = ends(t) * .9 * s.opacity; v.setXYZ(0, x, y, z); v.setXYZ(1, ...q); v.needsUpdate = true; wake_[i].material.opacity = ends(t) * .5 * s.opacity; });
  });
}

// ---- The star ahead --------------------------------------------------------------------------------------------------------------
// As its kind is, filling its side of the stage; only an outline while nobody's said what it is.
function star(s) {
  s.shot = {...SHOT, from: [.02, .1, 1]}; s.stars({count: 70, speed: .5}); const at = [-3.1, -.3, 0], d = s.state.data;
  if (d.target) { const small = ['neutron', 'dwarf'].includes(s.state.targetFamily), hole = s.state.targetFamily === 'blackhole'; sun(s, at, small ? 1.5 : hole ? 1.7 : 1.42); }
  else { for (const [r, tilt] of [[1.5, 0], [1.5, -Math.PI / 2 + .3]]) s.circle(r, at, 'state', .7, {tilt, dashed: true, segments: 60}); s.glow(at, 3.4, 'state', .25); }
  for (const [r, ink] of [[2.16, .3], [2.2, .16]]) s.circle(r, at, 'state', ink, {tilt: 0, segments: 120, dashed: r > 2.18});
  // Nobody's logged it: your own mark, waiting to be put there.
  if (d.fresh) { const flag = [0, 1, 2].map((i) => s.circle(1, at, 'green', .9, {tilt: 0, segments: 72})); s.animations.push((st) => flag.forEach((c, i) => { const q = fract(st.clock * .22 + i / 3); c.scale.setScalar(1.55 + q * .75); c.material.opacity = (1 - q) ** 1.4 * .85 * s.opacity; })); }
  else { const sweep = [2.14, 2.18, 2.22].map((r) => s.circle(r, at, 'state', .9, {tilt: 0, arc: TAU * .16, segments: 24})); s.animations.push((st) => sweep.forEach((c) => { c.rotation.z = st.clock * .25; })); }
}

// ---- A world, for what's in it -----------------------------------------------------------------------------------------------------
// How many sites the probes found is known, where they are isn't till you're there: the world calls, from all of it.
function globe(s) {
  const d = s.state.data, at = [-3.05, -.3, 0], R = 1.78; s.shot = {...SHOT, from: [.03, .1, 1]}; s.stars({count: 60}); sun(s, [1.6, .88, -15], .7); placed(s, d.world, at, R, {spin: .06, lean: .2});
  if (d.sites) { const waves = Array.from({length: 3}, () => s.circle(1, [at[0], at[1], -.4], 'orange', .9, {tilt: 0, segments: 72})); s.animations.push((st) => waves.forEach((c, i) => { const q = fract(st.clock * .2 + i / 3); c.scale.setScalar(R * (1.02 + q * .42)); c.material.opacity = (1 - q) ** 1.5 * .8 * s.opacity; })); }
  // Its layers, read by the scan passing down through them.
  const scan = s.circle(1, at, 'white', .5, {segments: 72, tilt: -Math.PI / 2 + .1}), under = [.72, .44].map((k) => s.circle(R * k, at, 'orange', .28, {tilt: 0, segments: 72, dashed: true})); s.animations.push((st) => { const y = Math.sin(st.clock * .5); scan.position.y = at[1] + y * R; scan.scale.setScalar(Math.sqrt(Math.max(.02, 1 - y * y)) * R * 1.03); scan.material.opacity = .5 * s.opacity; under.forEach((c, i) => { c.rotation.z = st.clock * (i ? -.12 : .08); }); });
}

// ---- The way to your waypoint ----------------------------------------------------------------------------------------------------------
// You in the middle of a disc of ground, facing away from us, and the beacon where it lies: nearer in as you close on it.
function way(s) {
  s.shot = {at: [0, .3, 0], from: [.02, .58, 1], width: 13.2, height: 5.3, fov: 24}; const R = 2.85, d0 = s.state.data, at = [-3, -.7, 0], disc = floor(s, at, R), goal = marker(s, disc, 'green', {tall: 1.15, size: .13}), dt = pacer(), facing = turning(), bearing = turning(), near = settling(.5), air = d0.mode === 'ship' || d0.mode === 'fighter' || d0.mode === 'passenger';
  let pose = null;
  if (d0.mode === 'foot') pose = walker(s, d0.suit || 'artemis', at, 1.36, Math.PI);
  else if (air) { const type = d0.mode === 'fighter' ? 'fighter' : s.state.shipKey, fit = fitted(s, type, [at[0], at[1] + 1.15, 0], [2.1, 1.1], {yaw: Math.PI / 2 - .25, bank: 0}), ship = hero(s, fit.at, fit.size, {yaw: Math.PI / 2 - .25, bank: 0, type}); s.line([[at[0], at[1], 0], [at[0], at[1] + .8, 0]], 'state', .5); s.circle(.34, at, 'state', .7, {segments: 32}); s.animations.push((st) => { ship.position.y = fit.at[1] + Math.sin(st.clock * .8) * .05; ship.rotation.z = Math.sin(st.clock * .6) * .04; }); }
  else { const kind = d0.vehicle === 'srv' || !d0.vehicle ? 'scarab' : d0.vehicle, car = s.craft(kind, [at[0], at[1] + .42, 0], 1.7, {yaw: Math.PI / 2 - .3}); s.animations.push((st) => { car.rotation.y = Math.PI / 2 - .3 + Math.sin(st.clock * .3) * .05; }); }
  const n = 14, path = s.line(Array.from({length: n * 2}, () => [0, 0, 0]), 'green', .95, disc, true), v = path.geometry.attributes.position, ring = [0, 1].map(() => s.circle(1, [0, .02, 0], 'green', .9, {parent: goal, segments: 40})); path.frustumCulled = false;
  s.animations.push((st) => {
    const d = st.data, step = dt(st), h = facing(d.heading ?? 0, step), b = bearing(d.bearing ?? 0, step), far = d.distance ?? 1000, k = near(clamp(Math.log10(Math.max(10, far)) / 4.2, .2, .93), step) * (d.there ? .35 : 1), a = (b - h) * Math.PI / 180, x = Math.sin(a) * R * k, z = -Math.cos(a) * R * k; pose?.(st.clock, false, step); st.heading = h; goal.position.set(x, 0, z);
    for (let i = 0; i < n; i++) { const t = fract(i / n + st.clock * .12), e = Math.min(1, t + .035), from = .16; v.setXYZ(i * 2, lerp(x * from, x, t), .03, lerp(z * from, z, t)); v.setXYZ(i * 2 + 1, lerp(x * from, x, e), .03, lerp(z * from, z, e)); } v.needsUpdate = true; path.visible = !d.there; ring.forEach((c, i) => { const q = fract(st.clock * .5 + i * .5); c.scale.setScalar(.2 + q * .5); c.material.opacity = (1 - q) * .9 * s.opacity; });
  });
  s.labels = (st) => [{at: over(goal, 1.45), text: st.data.goal || '', tone: 'green'}];
}

// ---- What's been heard -------------------------------------------------------------------------------------------------------------------
// One place on the dial for each signal, in the order of the list: the taller the more it matters, red for a threat, dim for one
// that's only been counted.
const LOUD = {uss: .95, combat: 1, distress: .95, phenomena: .85, codex: .85, megaship: .8, installation: .62, station: .62, outpost: .56, beacon: .5};
function scope(s) {
  s.shot = {at: [0, .12, 0], from: [.02, .52, 1], width: 13.2, height: 5.3, fov: 24}; const d = s.state.data, at = [-3, -.72, 0], R = 2.7, g = new THREE.Group(); g.position.set(...at); s.root.add(g); for (const [k, ink] of [[1, .8], [.84, .3], [.4, .35]]) s.circle(R * k, [0, 0, 0], 'state', ink, {parent: g, segments: 96}); s.mesh(new THREE.CircleGeometry(R, 64), 'ground', [0, -.02, 0], [1, 1, 1], 1.5, g, {side: THREE.DoubleSide}).rotation.x = -Math.PI / 2;
  const pins = [...(d.blips || []).map((x) => ({tint: x.threat >= 3 ? 'red' : x.threat || ['uss', 'combat', 'phenomena', 'codex'].includes(x.kind) ? 'orange' : 'accent', tall: x.threat >= 3 ? 1.25 : LOUD[x.kind] || .6, ink: 1})), ...Array.from({length: d.carriers || 0}, () => ({tint: 'white', tall: .3, ink: .8})), ...Array.from({length: d.unresolved || 0}, () => ({tint: 'state', tall: .14, ink: .45}))].slice(0, 60), step = TAU / Math.max(1, pins.length);
  const made = pins.map((one, i) => { const a = Math.PI / 2 + i * step, x = Math.cos(a) * R * .92, z = -Math.sin(a) * R * .92, base = s.line([[x, 0, z], [x, one.tall, z]], one.tint, one.ink * .9, g), head = one.tall > .2 ? s.mesh(new THREE.OctahedronGeometry(.075 + one.tall * .03, 0), 'lamp', [x, one.tall, z], [1, 1.3, 1], 1, g, {tint: one.tint}) : null; return {...one, a, base, head}; });
  // The dish in the middle, listening: it turns, and each is brighter as it goes by.
  const dish = new THREE.Group(), bowl = s.mesh(new THREE.SphereGeometry(.62, 28, 12, 0, TAU, 0, .95), 'hull', [0, 0, 0], [1, .8, 1], 1.4, dish, {side: THREE.DoubleSide}); bowl.rotation.x = Math.PI * .62; bowl.position.set(0, 1, .42); s.outline(bowl, 'state', .5, 12); s.line([[0, 1, .4], [0, 1.02, -.42]], 'white', .8, dish); s.mesh(new THREE.CylinderGeometry(.1, .3, .92, 8), 'hull', [0, .46, 0], [1, 1, 1], 1, dish); g.add(dish);
  const beam = s.mesh(new THREE.CircleGeometry(R * .92, 24, 0, .5), 'shell', [0, .02, 0], [1, 1, 1], 2.4, g, {side: THREE.DoubleSide}); beam.rotation.order = 'YXZ';
  s.animations.push((st) => { const turn = fract(st.clock * .075) * TAU; dish.rotation.y = turn - Math.PI / 2; beam.rotation.set(-Math.PI / 2, turn - .25, 0); made.forEach(({a, base, head, ink}, i) => { const off = Math.abs(((turn - a + Math.PI * 3) % TAU) - Math.PI), lit = Math.exp(-off * 2.2); base.material.opacity = ink * (.35 + .65 * lit) * s.opacity; if (head) { head.rotation.y = st.clock + i; head.scale.setScalar(1 + lit * .45); } }); });
}

// ---- A world that pulls hard ----------------------------------------------------------------------------------------------------------------
// Coming down to it, and what it does to you: the heavier it is, the faster the lines fall.
function heavy(s) {
  const d = s.state.data, R = 11, pull = clamp((d.g || 2) / 6, .25, 1.6); s.shot = {...SHOT, at: [0, -.1, 0], from: [.05, .14, 1]}; s.stars({count: 60}); const ball = new THREE.Group(); ball.position.set(-2.4, -R - 1.05, -4); ball.scale.setScalar(R); s.root.add(ball); ball.rotation.x = .5; placed(s, d.world, [0, 0, 0], 1, {parent: ball, spin: 0, lean: 0}); for (const [k, ink] of [[1.02, .5], [1.05, .25]]) s.circle(R * k, [-2.4, -R - 1.05, -4], 'state', ink, {tilt: 0, segments: 180});
  const fit = fitted(s, s.state.shipKey, [-2.95, .5, .6], [4.8, 2.2], {yaw: -.44, bank: .4}), ship = hero(s, fit.at, fit.size, {yaw: -.44, bank: .4}); if (ship.userData.burn) ship.userData.burn.value = .9;
  const n = 34, falls = s.line(Array.from({length: n * 2}, () => [0, 0, 0]), 'state', .85, s.root, true), v = falls.geometry.attributes.position; falls.frustumCulled = false; const marks = Array.from({length: 3}, () => s.line([[-.62, .3, 0], [0, 0, 0], [.62, .3, 0]], 'state', .95));
  s.animations.push((st) => { for (let i = 0; i < n; i++) { const t = fract(hash(i) + st.clock * (.22 + hash(i + 3) * .2) * (.6 + pull)), x = -2.95 + (hash(i + 9) - .5) * 5.6, y = 1.5 - hash(i + 20) * 1.1 - t * t * 2.2, long = .12 + t * .55 * pull; v.setXYZ(i * 2, x, y, -.6 + hash(i + 5) * 1.6); v.setXYZ(i * 2 + 1, x, y + long, -.6 + hash(i + 5) * 1.6); } v.needsUpdate = true; marks.forEach((m, i) => { const q = fract(st.clock * (.35 + .3 * pull) + i / 3); m.position.set(-2.95, -.55 - q * 1.25, 1); m.scale.setScalar(1 - q * .35); m.material.opacity = ends(q) * .95 * s.opacity; }); ship.position.y = fit.at[1] + Math.sin(st.clock * 1.1) * .04 - (st.data.close ? .12 : 0); ship.rotation.z = Math.sin(st.clock * .7) * .03; });
}

// ---- Your hold --------------------------------------------------------------------------------------------------------------------------------
// A rack with room for all she carries, the canisters in it what's aboard: each stands for so many tonnes, and says how many.
const EACH = [1, 2, 4, 5, 8, 10, 16, 20, 25, 40, 50, 100, 200], CELLS = 48;
export const perCan = (tonnes) => EACH.find((n) => Math.ceil(tonnes / n) <= CELLS) || EACH.at(-1);
// Who gets which canister: at least one each while there's room, the rest by weight.
export function canned(rows, per, most = CELLS) {
  const total = rows.reduce((sum, x) => sum + x.t, 0), all = Math.min(most, Math.ceil(total / per)), out = rows.map((x) => Math.max(x.t > 0 ? 1 : 0, Math.floor(x.t / per))); let left = all - out.reduce((a, b) => a + b, 0);
  for (const i of rows.map((x, i) => [x.t / per - Math.floor(x.t / per), i]).sort((a, b) => b[0] - a[0]).map(([, i]) => i)) if (left > 0 && rows[i].t >= per) { out[i] += 1; left -= 1; } while (left < 0) { const big = out.indexOf(Math.max(...out)); if (out[big] <= 1) break; out[big] -= 1; left += 1; }
  return rows.flatMap((x, i) => Array.from({length: out[i]}, () => x.how)).slice(0, most);
}
function hold(s) {
  const d = s.state.data;
  // With no racks there's only the ship.
  if (d.none) { s.shot = {...SHOT, from: [.05, .22, 1]}; s.stars({count: 50, speed: .3}); const fit = fitted(s, s.state.shipKey, [-3.05, -.2, 0], [5, 2.8], {yaw: -.5, bank: .25}), ship = hero(s, fit.at, fit.size, {yaw: -.5, bank: .25}); if (ship.userData.burn) ship.userData.burn.value = .05; s.animations.push((st) => { ship.position.y = fit.at[1] + Math.sin(st.clock * .8) * .05; ship.rotation.y = -.5 + Math.sin(st.clock * .24) * .07; }); return; }
  const whole = Math.max(d.size || 0, d.used || 0), per = perCan(whole || 1), cells = Math.min(CELLS, Math.max(1, Math.ceil(whole / per))), wide = Math.min(8, Math.max(2, Math.ceil(Math.sqrt(cells * 1.7)))), deep = Math.max(1, Math.min(3, Math.ceil(cells / wide / (cells > 24 ? 2 : 1)))), high = Math.ceil(cells / (wide * deep)), gap = Math.min(.58, 4.4 / wide, 1.5 / high), size = gap * .74;
  s.shot = {...SHOT, at: [0, -.1, 0], from: [.05, .3, 1]}; s.stars({count: 30, speed: .3}); const at = [-3.05, -1.72, .5], floor_ = new THREE.Group(); floor_.position.set(...at); floor_.rotation.y = -.34; s.root.add(floor_);
  const spot = (i) => [(i % wide - (wide - 1) / 2) * gap, (Math.floor(i / (wide * deep)) + .5) * gap, ((Math.floor(i / wide) % deep) - (deep - 1) / 2) * -gap * 1.5], half = [wide * gap / 2 + .1, deep * gap * .75 + .1], tall = high * gap;
  // The rack: its floor, its posts, and a faint place for each canister there's room for.
  const frame = []; for (const x of [-1, 1]) for (const z of [-1, 1]) frame.push([x * half[0], 0, z * half[1]], [x * half[0], tall + .08, z * half[1]]); for (const y of [0, tall + .08]) for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) frame.push([a[0] * half[0], y, a[1] * half[1]], [b[0] * half[0], y, b[1] * half[1]]); s.line(frame, 'state', .75, floor_, true);
  const plate = s.mesh(new THREE.PlaneGeometry(half[0] * 2, half[1] * 2), 'ground', [0, -.01, 0], [1, 1, 1], 1.8, floor_, {side: THREE.DoubleSide}); plate.rotation.x = -Math.PI / 2; const ghosts = []; for (let i = 0; i < cells; i++) { const [x, y, z] = spot(i), r = size * .42; for (let k = 0; k < 8; k++) { const a = k * TAU / 8, b = (k + 1) * TAU / 8; ghosts.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z + size * .62], [x + Math.cos(b) * r, y + Math.sin(b) * r, z + size * .62]); } } s.line(ghosts, 'state', .28, floor_, true);
  // Canisters, eighteen to a model, a set for each colour.
  const sets = new Map(), cans = (tint, n) => { const list = sets.get(tint) || []; while (list.length * 18 < n) list.push(s.kit('canisters', B.canisters, {parent: floor_, tint, outline: .05, wide: .6})); sets.set(tint, list); return list; }, born = new Array(CELLS).fill(null); let shown = '', fills = [];
  s.animations.push((st) => {
    const rows = st.data.rows || [], key = JSON.stringify(rows.map((x) => [x.t, x.how])); if (key !== shown) { shown = key; fills = canned(rows, per); } const by = {};
    for (let i = 0; i < CELLS; i++) { if (fills[i] && born[i] === null) born[i] = st.clock + (st.clock < .2 ? i * .025 : 0); if (!fills[i]) born[i] = null; if (fills[i]) (by[fills[i]] ||= []).push(i); }
    for (const tint of new Set([...Object.keys(by), ...sets.keys()])) { const mine = by[tint] || [], list = cans(tint, Math.max(1, mine.length)); list.forEach((kit, set) => kit.pose(Array.from({length: 18}, (_, k) => { const i = mine[set * 18 + k]; if (i === undefined) return M.size(0); const [x, y, z] = spot(i), on = clamp((st.clock - born[i]) / .45), drop = (1 - smooth(0, 1, on)) * 1.5; return M.chain(M.move(x, y + drop, z), M.rz(i * .7), M.size(size * .8 * Math.max(.02, spring(on)))); }))); }
  });
  // Yours over it, with her hatch open.
  const car = d.craft !== 'ship', type = car ? d.craft || 'rhino' : s.state.shipKey, top = at[1] + tall + .15, room = Math.max(1, 2.15 - top), box = car ? [3, Math.min(1.7, room)] : [4.6, Math.min(2, room)], y = top + room / 2 + .05, fit = fitted(s, type, [-3.05, y, -.6], box, {yaw: -.5, bank: car ? 0 : .25}), ship = hero(s, fit.at, fit.size, {yaw: -.5, bank: car ? 0 : .25, type}); if (ship.userData.burn) ship.userData.burn.value = .05;
  const light = s.mesh(new THREE.ConeGeometry(half[0] * .95, y - at[1], 28, 1, true), 'shell', [-3.05, (y + at[1]) / 2, .1], [1, 1, .6], .7, s.root, {tint: 'white', side: THREE.DoubleSide}); s.animations.push((st) => { ship.position.y = fit.at[1] + Math.sin(st.clock * .8) * .04; ship.rotation.y = -.5 + Math.sin(st.clock * .24) * .07; light.material.uniforms.uOpacity.value = (.5 + .14 * Math.sin(st.clock * 1.4)) * s.opacity; });
  s.labels = () => per > 1 && whole ? [{at: floor_.localToWorld(new THREE.Vector3(half[0] * .1, -.2, half[1] + .12)), text: `Each is ${per} t`, tone: 'state'}] : [];
}

// ---- GalNet: the relay it comes in by (6.0.3) ------------------------------------------------------------------------------------
// A relay on its orbit, its dish turned out to you, filling its side of the stage as a station does. Each story comes in as a wave down
// the beam, warm while one's just in, with a flash as the next comes up; round its middle a light for each story, the one up now lit.
const RELAY = 1.45;
function news(s) {
  // On the Ticker (6.0.4) it has the end of the bar to itself: all of it, close to, and no stars.
  const d = s.state.data, n = Math.max(1, Math.min(16, Number(d.of) || 1)), at = d.bar ? [-.05, -.5, 0] : [-3.1, -1.2, 0], relay = new THREE.Group(); relay.position.set(...at); relay.rotation.set(.12, .45, .04); relay.scale.setScalar(d.bar ? 1 : RELAY); s.root.add(relay);
  if (d.bar) s.shot = {at: [.1, 0, 0], from: [.04, .16, 1], width: 3.9, height: 2.85, fov: 24}; else { s.shot = {...SHOT, from: [.04, .16, 1]}; s.stars({count: 70, speed: .35}); }
  const drum = s.mesh(new THREE.CylinderGeometry(.3, .3, .56, 20, 1), 'hull', [0, 0, 0], [1, 1, 1], .9, relay); s.outline(drum, 'state', .5); s.line([[0, .28, 0], [0, .98, 0]], 'state', .75, relay);
  // Its panels: a frame each, with its cells.
  for (const side of [-1, 1]) {
    const x0 = side * .4, x1 = side * 1.45, h = .32, frame = [[x0, -h, 0], [x1, -h, 0], [x1, -h, 0], [x1, h, 0], [x1, h, 0], [x0, h, 0], [x0, h, 0], [x0, -h, 0], [x0, 0, 0], [x1, 0, 0], [side * .3, 0, 0], [x0, 0, 0]];
    for (let k = 1; k < 4; k++) { const x = x0 + (x1 - x0) * k / 4; frame.push([x, -h, 0], [x, h, 0]); }
    s.line(frame, 'state', .55, relay, true); s.mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0), h * 2), 'shell', [(x0 + x1) / 2, 0, 0], [1, 1, 1], .3, relay, {side: THREE.DoubleSide});
  }
  // The dish on its mast, and what it sends.
  const dish = new THREE.Group(), out = (c) => { c.rotation.set(0, Math.PI / 2, 0); return c; }; dish.position.set(0, 1.18, 0); dish.rotation.y = -.5; relay.add(dish);
  for (const [r, x, ink] of [[.6, .2, .8], [.42, .1, .5], [.22, .025, .4]]) out(s.circle(r, [x, 0, 0], 'state', ink, {tilt: 0, parent: dish, segments: 48}));
  const ribs = []; for (let k = 0; k < 8; k++) { const a = k * TAU / 8; for (let j = 0; j < 6; j++) { const r0 = j * .1, r1 = r0 + .1; ribs.push([r0 * r0 * .55, Math.cos(a) * r0, Math.sin(a) * r0], [r1 * r1 * .55, Math.cos(a) * r1, Math.sin(a) * r1]); } }
  s.line(ribs, 'state', .45, dish, true); s.line([[0, 0, 0], [.55, 0, 0]], 'state', .6, dish); const feed = s.glow([.55, 0, 0], .35, 'state', .8, dish);
  const waves = (tint) => Array.from({length: 4}, () => out(s.circle(1, [0, 0, 0], tint, .8, {tilt: 0, parent: dish, segments: 64}))), calm = waves('state'), warm = waves('orange'), burst = out(s.circle(1, [0, 0, 0], 'white', 1, {tilt: 0, parent: dish, segments: 64}));
  s.circle(.44, [0, 0, 0], 'state', .35, {parent: relay, segments: 48}); const pips = Array.from({length: n}, (_, i) => { const a = i * TAU / n + .4; return s.glow([Math.cos(a) * .44, 0, Math.sin(a) * .44], .16, 'state', .5, relay); });
  let shown = d.on, since = -9;
  s.animations.push((st) => {
    const now = st.data || {}, fresh = Boolean(now.fresh), up = now.on ?? 0; if (up !== shown) { shown = up; since = st.clock; }
    relay.rotation.y = .45 + Math.sin(st.clock * .1) * .18; relay.position.y = at[1] + Math.sin(st.clock * .6) * .04;
    for (const [set, on] of [[calm, !fresh], [warm, fresh]]) set.forEach((c, i) => { const q = fract(st.clock * (fresh ? .42 : .2) + i / set.length); c.position.x = .5 + q * 1.8; c.scale.setScalar(.35 + q * .9); c.material.opacity = on ? (1 - q) ** 1.4 * (fresh ? .95 : .55) * s.opacity : 0; });
    const b = (st.clock - since) / 1.4, flashing = b >= 0 && b < 1; burst.material.opacity = flashing ? (1 - b) ** 2 * .9 * s.opacity : 0; if (flashing) { burst.position.x = .5 + b * 2.1; burst.scale.setScalar(.4 + b * 1.25); }
    feed.material.opacity = (.6 + .3 * Math.sin(st.clock * (fresh ? 6 : 2.2))) * s.opacity;
    pips.forEach((p, i) => { p.material.opacity = (i === up ? .95 : .28) * s.opacity; p.scale.setScalar(i === up ? .26 : .14); });
  });
}

// ---- Stream chat: what's said, going up (6.0.3) -----------------------------------------------------------------------------------
// Speech bubbles rising up the stage off a pad, a new one in at the bottom as each line comes in, its words drawn as lines of light: the
// viewers' in the moment's colour, your companion's in green. The pad's warm while a raid's banner is up or a game is on.
function chat(s) {
  s.shot = {...SHOT, from: [.03, .12, 1]}; s.stars({count: 50, speed: .25});
  const at = [-3.2, -1.55, 0], g = new THREE.Group(); g.position.set(...at); g.rotation.y = .3; s.root.add(g);
  // Each its own fill (the stage keeps one material for each look, and these fade one by one).
  const bubble = (w, h, tint, crew, n) => {
    const r = .13, edge = [], corner = (cx, cy, from) => { for (let k = 0; k <= 4; k++) { const a = from + k * Math.PI / 8; edge.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0]); } };
    corner(w / 2 - r, h / 2 - r, 0); corner(-w / 2 + r, h / 2 - r, Math.PI / 2); corner(-w / 2 + r, -h / 2 + r, Math.PI); corner(w / 2 - r, -h / 2 + r, Math.PI * 1.5); edge.push(edge[0]);
    const one = new THREE.Group(), side = crew ? 1 : -1; s.line(edge, tint, .85, one); s.line([[side * (w / 2 - .32), -h / 2, 0], [side * (w / 2 - .14), -h / 2 - .2, 0], [side * (w / 2 - .52), -h / 2, 0]], tint, .85, one);
    s.mesh(new THREE.PlaneGeometry(w - .12, h - .12), 'shell', [0, 0, -.01], [1, 1, 1], .3 + n * 1e-4, one, {tint, side: THREE.DoubleSide});
    const rows = Math.max(1, Math.round(h / .2) - 1); for (let k = 0; k < rows; k++) { const y = h / 2 - .19 - k * .18, long = (w - .36) * (k === rows - 1 ? .45 + hash(w * 7 + k) * .3 : .8 + hash(w * 3 + k) * .2); s.line([[-w / 2 + .18, y, 0], [-w / 2 + .18 + long, y, 0]], tint, .55, one); }
    g.add(one); return one;
  };
  // Six, round and round: each takes its turn coming in at the bottom.
  const SLOTS = 6, GAP = .62, kinds = Array.from({length: SLOTS}, (_, i) => i % 3 === 1), bubbles = kinds.map((crew, i) => ({one: bubble(1.5 + hash(i) * .8, .46 + (i % 2) * .2, crew ? 'green' : 'state', crew, i), crew, x: crew ? .42 : -.42}));
  const pad = (tint) => [1.05, .68].map((r) => s.circle(r, [0, -.2, 0], tint, .5, {parent: g, segments: 72})), warm = pad('orange'), calm = pad('state');
  let seen = s.state.data.said ?? 0, base = 0, popped = -9;
  s.animations.push((st) => {
    const now = st.data || {}, said = now.said ?? 0;
    if (said !== seen) { base += said > seen ? Math.min(SLOTS, said - seen) : 0; seen = said; popped = st.clock; }
    const drift = st.clock * .05;
    bubbles.forEach((b, i) => {
      const step = (((i - base) % SLOTS) + SLOTS) % SLOTS, y = (step + fract(drift)) * GAP, fade = clamp(1 - Math.max(0, y - (SLOTS - 1.6) * GAP) / (GAP * 1.2)) * clamp(y / (GAP * .5));
      const fresh = step === 0 ? clamp((st.clock - popped) / .45) : 1;
      b.one.position.set(b.x + Math.sin(st.clock * .4 + i) * .04, y, 0); b.one.scale.setScalar(step === 0 ? .6 + .4 * fresh : 1);
      b.one.traverse((part) => { if (part.material?.uniforms?.uOpacity) part.material.uniforms.uOpacity.value = .3 * fade * s.opacity; else if (part.material) part.material.opacity = (part.isLine ? .8 : .5) * fade * s.opacity; });
    });
    warm.forEach((c, k) => { c.material.opacity = now.warm ? (.45 + .25 * Math.sin(st.clock * 3 - k)) * s.opacity : 0; }); calm.forEach((c, k) => { c.material.opacity = now.warm ? 0 : (k ? .28 : .5) * s.opacity; });
    g.rotation.y = .3 + Math.sin(st.clock * .15) * .06;
  });
}

// ---- Postcards: the picture you took (6.0.3) ---------------------------------------------------------------------------------------
// Your screenshot floating in a lit frame, scan lines over it, a postmark turning in its corner; a run of them stacked behind. Till the
// picture's in, or with it switched off, the frame waits, a light sweeping it as if it were being developed.
function postcard(s) {
  const d = s.state.data, at = [-2.85, .02, 0], card = new THREE.Group(); card.position.set(...at); card.rotation.set(-.05, .36, .03); s.root.add(card);
  s.shot = {...SHOT, from: [.03, .1, 1]}; s.stars({count: 40, speed: .2});
  const W = 3.4, H = W * 9 / 16, frame = (w, h, z, tint, ink) => s.line([[-w / 2, -h / 2, z], [w / 2, -h / 2, z], [w / 2, h / 2, z], [-w / 2, h / 2, z], [-w / 2, -h / 2, z]], tint, ink, card);
  for (let k = Math.min(3, (d.stack || 1) - 1); k >= 1; k--) frame(W, H, -k * .16, 'state', .3).position.set(k * .13, k * .11, 0);
  frame(W + .12, H + .12, 0, 'state', .9); s.mesh(new THREE.PlaneGeometry(W, H), 'shell', [0, 0, -.01], [1, 1, 1], .35, card, {side: THREE.DoubleSide});
  if (d.photo) {
    // Fitted to the frame, as wide or as tall as the shot is.
    const asked = new URLSearchParams(location.search), url = `/api/file?${new URLSearchParams({token: asked.get('token') || '', overlay: asked.get('overlay') || 'postcards', name: d.photo})}`;
    const geometry = new THREE.PlaneGeometry(W, H), material = s.track(new THREE.MeshBasicMaterial({transparent: true, opacity: .92, depthWrite: false}), .92), picture = new THREE.Mesh(geometry, material);
    const texture = new THREE.TextureLoader().load(url, (t) => { const ratio = t.image.width / Math.max(1, t.image.height); picture.scale.set(Math.min(1, ratio / (W / H)), Math.min(1, (W / H) / ratio), 1); material.needsUpdate = true; window.navigationScene?.repaint?.(true); });   // a still frame wants it at once
    texture.colorSpace = THREE.SRGBColorSpace; material.map = texture; s.textures.push(texture); s.geometries.push(geometry); picture.position.z = .005; card.add(picture);
  }
  const scan = []; for (let k = 1; k < 16; k++) { const y = -H / 2 + k * H / 16; scan.push([-W / 2, y, .01], [W / 2, y, .01]); } s.line(scan, 'state', .12, card, true);
  const sweep = s.line([[-W / 2, 0, .02], [W / 2, 0, .02]], 'white', .7, card), mark = new THREE.Group(); mark.position.set(W / 2 - .28, H / 2 - .26, .03); card.add(mark);
  for (const r of [.28, .2]) s.circle(r, [0, 0, 0], 'state', .75, {parent: mark, tilt: 0, segments: 40, dashed: r > .25});
  s.animations.push((st) => {
    card.position.y = at[1] + Math.sin(st.clock * .7) * .05; card.rotation.y = .36 + Math.sin(st.clock * .2) * .06; mark.rotation.z = st.clock * .3;
    const q = fract(st.clock * (d.photo ? .16 : .45)); sweep.position.y = (q - .5) * H; sweep.material.opacity = (d.photo ? .25 : .7) * ends(q) * s.opacity;
  });
}

export const OWNED = {place, star, globe, way, scope, heavy, hold, news, chat, postcard};
