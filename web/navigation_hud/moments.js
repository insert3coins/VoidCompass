// The Navigation HUD's holograms (6.0.1): your own ship, suit or Rhino large on the left of the stage, with what's happening
// round it, and the right kept quiet for the number that matters. What each shows is `st.data`, from says.js and app.js:
// readings, and a clock to count by. Everything else (stars, dust, a world's surface) is only there to look at.
import {THREE, Ships, MiningModels, CraftModels as C, M, SHOT, STAGES, hero, hullOf, shapeOf, wake, brackets, world, clamp, lerp, fract, smooth, ends, hash, TAU} from './scene-three.js';
import {OFFICER, WORLD, jumpReading, num, starTint} from '../assets/holo/words.js';
import {FlightModels as F} from '../assets/holo/flight-models.js';
import {BuiltModels as B} from '../assets/holo/built-models.js';
import {StationModels as D} from '../assets/holo/station-models.js';
import {Suits} from '../assets/holo/suits.js';
import {lifeOf} from '../assets/holo/life-models.js';
import {warm, cornersOf, forgetBuilt} from './kit-three.js';
import {sun} from './suns.js';
import {SURVEY} from './survey-scenes.js';
import {OWNED} from './own-scenes.js';
import {placed, worldsAhead} from '../assets/holo/worlds.js';
import * as Flat from '../galactic_map/flat-map.js';
import {paintGalaxy} from '../galactic_map/galaxy-paint.js';
import {chart} from './chart.js';
const ease = (from, to, dt, t) => from + (to - from) * (1 - Math.exp(-dt / t));
// Positions come a few times a second, so what's drawn glides from one to the next (and jumps when you've gone far).
const gliding = (t = .35) => { let at = null; return (want, dt) => { if (!want) return at; at = !at || Math.hypot(want[0] - at[0], want[1] - at[1]) > 600 ? [...want] : at.map((v, i) => ease(v, want[i], dt, t)); return at; }; };
const turning = (t = .22) => { let at = null; return (want, dt) => { if (want === null || want === undefined) return at ?? 0; if (at === null) at = want; at += (((want - at + 540) % 360) - 180) * (1 - Math.exp(-dt / t)); return at; }; };
const settling = (t = .5) => { let at = null; return (want, dt) => { at = at === null ? want : ease(at, want, dt, t); return at; }; };
// Seconds since the last frame, whatever the scene's own pace.
const pacer = () => { let last = null; return (st) => { const dt = last === null ? 0 : clamp(st.clock - last, 0, .1); last = st.clock; return dt; }; };
// Strokes past the hull, nose to tail.
function wind(s, at, {count = 26, speed = 1, span = 15, tall = 5, tint = 'accent'} = {}) {
  const line = s.line(Array.from({length: count * 2}, () => [0, 0, 0]), tint, .55, s.root, true), v = line.geometry.attributes.position, dt = pacer(); line.frustumCulled = false; let run = 0;
  s.animations.push((st) => { run += dt(st) * .42 * speed; for (let i = 0; i < count; i++) { const t = fract(hash(i) + run * (.7 + .6 * hash(i + 9))), x = at[0] + span / 2 - t * span, y = at[1] + (hash(i + 3) - .5) * tall, z = at[2] - 1.5 - hash(i + 5) * 6, long = (.3 + hash(i + 7) * .9) * speed * ends(t); v.setXYZ(i * 2, x, y, z); v.setXYZ(i * 2 + 1, x + long, y, z); } v.needsUpdate = true; });
}
// The size and place that fit a ship (or a fighter, or the Nomad) in a frame `wide` by `tall` round `at`, turned as it will
// be: every hull fills it alike.
function fitted(s, type, at, [wide, tall], {yaw = -.5, bank = 0, pitch = 0, roll = 0} = {}) {
  const {points, per} = shapeOf(type), turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(bank, Math.PI / 2, 0))), back = new THREE.Vector3(...s.shot.from).normalize(), right = new THREE.Vector3(0, 1, 0).cross(back).normalize(), up = back.clone().cross(right), p = new THREE.Vector3(); let a = 9e9, b = -9e9, c = 9e9, d = -9e9;
  for (const [x, y, z] of points) for (const side of [1, -1]) { p.set(x * side, y, z).applyMatrix4(turn); const u = p.dot(right), v = p.dot(up); a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); d = Math.max(d, v); }
  const unit = Math.min(wide / (b - a), tall / (d - c)), off = right.multiplyScalar(-(a + b) / 2 * unit).add(up.multiplyScalar(-(c + d) / 2 * unit)); return {size: unit * per, at: [at[0] + off.x, at[1] + off.y, at[2] + off.z]};
}
// Yours, unless the moment says you're in something else.
const flown = (s) => s.state.data.craft || s.state.shipKey;
function flying(s, at, frame, {yaw = -.5, bank = .5, pitch = 0, roll = 0, burn = .9, sway = 1, type = flown(s), ...options} = {}) {
  const fit = fitted(s, type, at, frame, {yaw, bank, pitch, roll}), ship = hero(s, fit.at, fit.size, {yaw, bank, pitch, roll, type, guns: type === s.state.shipKey ? s.state.data.guns : null, ...options}), u = ship.userData; u.place = fit.at; if (u.burn) u.burn.value = burn;
  s.animations.push((st) => { ship.position.y = u.place[1] + Math.sin(st.clock * .8) * .06 * sway; ship.rotation.y = yaw + Math.sin(st.clock * .33) * .08 * sway; ship.rotation.x = pitch + Math.sin(st.clock * .47) * .05 * sway; if (u.guns) u.guns.visible = Boolean(st.data.armed); if (u.gear) u.gear.visible = Boolean(st.data.gear); });
  return ship;
}
// A model drawn on the ground it stands on: her feet at `y`, a soft dark patch beneath.
function standing(s, [x, y, z], frame, {yaw = -.62, pitch = 0} = {}) {
  const type = flown(s), m = hullOf(type), fit = fitted(s, type, [x, 0, z], frame, {yaw}), ship = hero(s, [fit.at[0], 0, fit.at[2]], fit.size, {yaw, bank: 0, pitch, type}), u = ship.userData, feet = m ? Ships.floor(m) * fit.size / 2 : -u.height / 2; ship.position.y = y - feet; if (u.gear) u.gear.visible = true; if (u.burn) u.burn.value = .05;
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), s.track(new THREE.MeshBasicMaterial({map: s.texture, color: 0x000000, transparent: true, opacity: .8, depthWrite: false, fog: false}), .8)); s.geometries.push(shade.geometry); shade.rotation.x = -Math.PI / 2; shade.position.set(fit.at[0], y + .03, fit.at[2]); shade.scale.setScalar(fit.size * 1.3); s.root.add(shade); return ship;
}
// ---- Flying --------------------------------------------------------------------------------------------------------------
// One scene for all of it, since it's always your ship. st.data: pace (how fast it looks; "still" when she's parked), alone (no star ahead), craft, and
// what's different about now: drift (flight assist off), locked, gauge (a ring that fills: the drive cooling, or charging),
// hurt, aim (a target ahead), threat, cloud. Each of those is in `form`, so the scene is built again as one comes or goes.
const PACE = {still: {burn: .05}, space: {speed: .2, count: 12, burn: .8, tint: 'white'}, cruise: {speed: 1.5, count: 30, burn: 1.05, tint: 'accent'}, over: {speed: 3.4, count: 46, burn: 1.7, tint: 'gold'}}, HERE = [-2.95, -.28, 0];
function cruise(s) {
  const d = s.state.data, pace = PACE[d.pace] || PACE.cruise, still = d.pace === 'still'; s.shot = {...SHOT}; s.stars({count: 60, speed: still ? 0 : d.pace === 'space' ? .6 : 1});
  const ship = flying(s, HERE, d.locked || d.gauge ? [5.4, 3] : [7.2, 3.9], {burn: still ? pace.burn : d.gauge?.cooling ? .25 : pace.burn, sway: still ? 0 : d.drift ? 2.6 : 1}); if (!still) { wake(s, ship, d.gauge?.cooling ? .4 : d.pace === 'over' ? 1.9 : 1.2); wind(s, [-1, -.2, 0], {...pace, tall: 4.6}); }
  if (!d.alone && !d.aim) sun(s, [1.9, -.5, -13], .66); HURT[d.hurt]?.(s, ship); if (d.gauge) gauge(s, HERE, 2.2, d.gauge.cooling ? 'accent' : 'gold'); if (d.locked) held(s); if (d.aim) aimed(s, d.aim); if (d.cloud) cloud(s);
}
// A ring round her that fills as the drive cools or charges; with no measure of it, a broken one that turns.
function gauge(s, at, r, tint) {
  const track = s.circle(r, at, tint, .28, {tilt: 0, segments: 96}), fills = [0, .02, .04, .06].map((k) => arc(s, at, r + k, tint, .85)), turning_ = s.circle(r + .03, at, tint, .9, {tilt: 0, segments: 48, dashed: true}), dt = pacer(), glide = settling(.35);
  s.animations.push((st) => { const share = st.data.gauge?.share, known = share !== null && share !== undefined, step = dt(st); turning_.visible = !known; turning_.rotation.z = -st.clock * .5; track.visible = known; const k = glide(known ? share : 0, step); fills.forEach((f) => f(known ? k : -1)); });
}
// Something's mass is holding the drive: clamps that bite.
function held(s) {
  const rings = [2.36, 2.52].map((r, i) => s.circle(r, HERE, 'red', i ? .4 : .75, {tilt: 0, segments: 72, dashed: true})), jaws = [0, 1, 2, 3].map((i) => { const g = new THREE.Group(); g.position.set(...HERE); g.rotation.z = (i + .5) * Math.PI / 2; s.root.add(g); for (const k of [0, .05]) s.line([[2.06 + k, -.36, 0], [2.4 + k, -.42, 0], [2.4 + k, .42, 0], [2.06 + k, .36, 0]], 'red', .95, g); return g; });
  s.animations.push((st) => { rings.forEach((r, i) => { r.rotation.z = st.clock * (i ? -.16 : .22); }); const bite = -.16 * Math.abs(Math.sin(st.clock * 1.7)) ** 3; for (const g of jaws) for (const line of g.children) line.position.x = bite; });
}
// What you've targeted, ahead and off to one side: a star, a signal (with its threat, when Elite says), or a ship.
function aimed(s, kind) {
  const at = [.5, 1.02, -2], lock = brackets(s, at, 1.15, 1.15, 'white', .9), core = kind === 'star' ? sun(s, at, .3) : s.mesh(new THREE.OctahedronGeometry(.2, 0), 'lamp', at, [1, 1.3, 1], 1, s.root, {tint: kind === 'ship' ? 'red' : 'accent'}), pulse = [0, 1].map(() => s.circle(1, at, kind === 'ship' ? 'red' : 'accent', .9, {tilt: 0, segments: 40})), n = 9, dash = s.line(Array.from({length: n * 2}, () => [0, 0, 0]), 'white', .5, s.root, true), v = dash.geometry.attributes.position, from = [-.9, .2, 0], on = (t) => from.map((x, i) => lerp(x, at[i], t)); dash.frustumCulled = false;
  const marks = Array.from({length: 8}, (_, i) => s.line([[0, .13, 0], [.12, -.08, 0], [-.12, -.08, 0], [0, .13, 0]], 'red', .95)); marks.forEach((mark, i) => mark.position.set(at[0] - .52 + i * .3, at[1] - .86, at[2]));
  s.animations.push((st) => { if (kind !== 'star') core.rotation.y = st.clock; lock.rotation.z = 0; const k = 1 + Math.sin(st.clock * 2.2) * .04; lock.position.set(at[0] * (1 - k), at[1] * (1 - k), 0); lock.scale.setScalar(k); pulse.forEach((r, i) => { const q = fract(st.clock * .45 + i * .5); r.visible = kind !== 'star'; r.scale.setScalar(.22 + q * .5); r.material.opacity = (1 - q) * .8 * s.opacity; }); marks.forEach((mark, i) => { mark.visible = i < (st.data.threat || 0); });
    for (let i = 0; i < n; i++) { const t = fract(i / n + st.clock * .18) * .78; v.setXYZ(i * 2, ...on(t)); v.setXYZ(i * 2 + 1, ...on(t + .03)); } v.needsUpdate = true; });
}
// A cloud at a Lagrange point: soft, and lit from inside.
function cloud(s) { const puffs = Array.from({length: 14}, (_, i) => s.glow([(hash(i) - .62) * 11, (hash(i + 7) - .5) * 4, -2 - hash(i + 3) * 8], 3 + hash(i + 5) * 4.5, i % 3 ? 'accent' : 'gold', .12)); s.animations.push((st) => puffs.forEach((p, i) => { p.material.opacity = (.07 + .07 * (Math.sin(st.clock * .4 + i * 1.7) * .5 + .5) + (hash(Math.floor(st.clock * 3) + i * 9) > .985 ? .3 : 0)) * s.opacity; })); }
// When something's wrong with her.
const HURT = {
  // Heat, coming off her in waves.
  heat(s) { const glow = s.glow(HERE, 7, 'red', .5), n = 14, waves = Array.from({length: 8}, (_, i) => s.line(Array.from({length: n}, () => [0, 0, 0]), i % 2 ? 'orange' : 'red', .8)); waves.forEach((w) => { w.frustumCulled = false; }); s.animations.push((st) => { glow.material.opacity = (.34 + .2 * Math.sin(st.clock * 6)) * s.opacity; waves.forEach((w, i) => { const v = w.geometry.attributes.position, q = fract(st.clock * .5 + i * .37), x = HERE[0] - 2.4 + i * .68; for (let k = 0; k < n; k++) { const t = k / (n - 1); v.setXYZ(k, x + Math.sin(t * 9 + st.clock * 5 + i) * .12, HERE[1] - .2 + q * 1.4 + t * 1.1, .8); } v.needsUpdate = true; w.material.opacity = ends(q) * .8 * s.opacity; }); }); },
  // The jet of a neutron star or a white dwarf, blowing straight through.
  cone(s, ship) { const n = 46, jet = s.line(Array.from({length: n * 2}, () => [0, 0, 0]), 'white', .85, s.root, true), v = jet.geometry.attributes.position; jet.frustumCulled = false; s.glow([-2.4, -.3, -2], 8, 'accent', .4); s.animations.push((st) => { for (let i = 0; i < n; i++) { const t = fract(hash(i) + st.clock * (1.1 + hash(i + 4))), off = (hash(i + 9) - .5) * 3.4, long = .5 + hash(i + 2) * 1.2, x = 3.4 - t * 12.5, y = -1.9 + t * 3.4 + off; v.setXYZ(i * 2, x, y, -1 + hash(i + 6) * 2.4); v.setXYZ(i * 2 + 1, x + long, y - long * .27, -1 + hash(i + 6) * 2.4); } v.needsUpdate = true; ship.rotation.z = Math.sin(st.clock * 7) * .06; ship.position.x = ship.userData.place[0] + Math.sin(st.clock * 13) * .05; }); },
  // Everything off and coming back: she flickers, and a ring runs along her.
  reboot(s, ship) { const ring = s.circle(1, HERE, 'white', .9, {tilt: 0, segments: 48}); ring.rotation.y = Math.PI / 2 - .5; s.animations.push((st) => { const q = fract(st.clock * .35), on = q > .55 ? 1 : hash(Math.floor(st.clock * 11)) > .55 ? .5 : .16; for (const k of s.kits) k.dim.value = on; ring.position.x = HERE[0] - 2.6 + q * 5.2; ring.position.z = 1.3 - q * 2.6; ring.scale.setScalar(.4 + .9 * Math.sin(q * Math.PI)); ring.material.opacity = ends(q) * s.opacity; void ship; }); },
  // Limpets at work on her.
  repair(s) { const crew = [0, 1, 2].map((i) => s.mesh(new THREE.OctahedronGeometry(.1, 0), 'lamp', [0, 0, 0], [1, 1, 1], 1, s.root, {tint: i ? 'green' : 'white'})), torch = crew.map(() => s.glow([0, 0, 0], .6, 'white', .9)); s.animations.push((st) => crew.forEach((c, i) => { const a = st.clock * .6 + i * 2.1, p = [HERE[0] + Math.cos(a) * 2.5, HERE[1] + .3 + Math.sin(a * 1.3) * .9, 1 + Math.sin(a) * 1.4]; c.position.set(...p); torch[i].position.set(p[0] - Math.cos(a) * .3, p[1] - .2, p[2]); torch[i].visible = fract(st.clock * 2.7 + i * .4) < .6; torch[i].scale.setScalar(.3 + hash(Math.floor(st.clock * 13) + i) * .5); })); },
};
// The jump, from behind you: the way opens round the star ahead as the drive charges, each second of the count lands as
// a beat, and then the tunnel. Read from the jump clock each frame, so it's in step with the game and the number.
function jumpState(st) {
  const j = jumpReading(st.data.jump, Date.now()), known = j && j.kind !== 'supercruise', phase = known ? j.phase : st.data.charging ? 'charge' : 'witch';
  if (phase === 'witch') return {phase, charge: 1, beat: 0, age: known && j.age !== undefined ? Math.max(0, j.age) : st.clock, far: known && j.fill !== null ? j.fill / 100 : .55 * (1 - Math.exp(-st.clock / 9))};
  return {phase, charge: phase === 'charge' ? known && j.fill !== null ? j.fill / 100 : .85 * (1 - Math.exp(-st.clock / 5)) : 1, beat: phase === 'count' ? Math.max(0, 1 - j.beat * 2.6) : 0, engage: phase === 'engage', age: 0, far: 0};
}
function jump(s) {
  s.shot = {at: [0, 0, -6], from: [0, 0, 1], width: 11.6, height: 4.9, fov: 54};
  const X = -.25, Y = .05, line = (name, build, wide) => s.kit(name, build, {only: 'lines', outline: 0, wide, order: .5}), rings = line('jump rings', F.rings, 1.5), tunnel = line('jump tunnel', F.rings, 1.4), sparks = Array.from({length: 5}, (_, i) => line('jump sparks', F.sparks, 1.6)), streaks = Array.from({length: 4}, () => line('jump streaks', F.streaks, 1.5));
  const star = sun(s, [X * 12, Y * 12, -12], .42), halo = s.glow([X * 12, Y * 12, -12.2], 2.4, 'white', .5);
  const LOW = -.5, ship = hero(s, [X * 3.4, LOW, -3.4], shipSize(s, 1.75, 1.42, 1.5), {yaw: Math.PI / 2, bank: 0}); if (ship.userData.burn) ship.userData.burn.value = .9; ship.rotation.order = 'YXZ';
  const dt = pacer(); let spun = 0, run = 0, push = 0;
  s.animations.push((st) => {
    const d = jumpState(st), inside = d.phase === 'witch', step = dt(st), {charge, beat, age} = d, warp = inside ? 1 + 5 * Math.exp(-age / 1.4) : 0;
    spun += step * (.5 + 1.6 * charge + (d.engage ? 4 : 0)); run += step * (inside ? .15 * warp : 0); push = ease(push, d.engage ? 1 : inside ? Math.exp(-age * 1.5) : 0, step, .25);
    const open = 1 + 1.35 * charge + beat * .16; rings.visible = !inside; tunnel.visible = inside; sparks.forEach((k) => { k.visible = !inside; }); streaks.forEach((k) => { k.visible = inside; });
    if (!inside) {
      rings.pose(Array.from({length: 18}, (_, i) => i < 4 ? M.chain(M.move(X * 12, Y * 12, -12), M.rz(spun * (i % 2 ? -.5 : .4) + i), M.size(open * (1.15 + i * .14) * (1 + beat * .07 * i))) : M.size(0)));
      sparks.forEach((k, set) => k.pose(Array.from({length: 18}, (_, i) => { const n = set * 18 + i, u = (F.hash(n, 5) + spun * .12) % 1, a = (n % 3) * 2.094 + u * 6.5 - spun * .9, r = (.2 + u * 1.2) * open; return M.chain(M.move(X * 12 + Math.cos(a) * r, Y * 12 + Math.sin(a) * r, -12), M.rz(a + 1.75), M.size(.5 + u * .8)); })));
    } else {
      tunnel.pose(Array.from({length: 18}, (_, i) => { const z = -17 + fract(i / 18 + run) * 16.4; return M.chain(M.move(X * -z, Y * -z, z), M.rz(st.clock * .25 + i * .8), M.size(1.65 + (i % 3) * .2)); }));
      streaks.forEach((k, set) => k.pose(Array.from({length: 18}, (_, i) => { const n = set * 18 + i, z = -17 + fract(F.hash(n, 1) + run * 1.7) * 16.4, a = F.hash(n, 2) * TAU + st.clock * .06, r = .4 + F.hash(n, 3) * 1.2; return M.chain(M.move(X * -z + Math.cos(a) * r, Y * -z + Math.sin(a) * r, z), M.size(1, 1, (.2 + F.hash(n, 4) * .45) * (1 + warp * .7))); })));
    }
    const grow = inside ? .7 + 3 * d.far ** 3 : .6 + .9 * charge + beat * .12; star.scale.setScalar(grow); halo.scale.setScalar((2 + grow * 1.4) * (1 + beat * .2)); halo.material.opacity = (.3 + .4 * charge + .3 * beat) * s.opacity;
    const shake = inside ? .006 * warp : .002 * charge, z = -3.4 - push * 5; ship.position.set(X * -z + Math.sin(st.clock * 17) * shake, LOW + .3 * push + Math.sin(st.clock * .7) * .015 + Math.sin(st.clock * 23) * shake, z); ship.rotation.set(Math.sin(st.clock * .6) * .06, Math.PI / 2, -.16, 'YXZ'); if (ship.userData.burn) ship.userData.burn.value = .6 + charge * .6 + push;
  });
}
// Someone's pulling you out: the tunnel bends, the way out wanders, and you're thrown about in it.
function pulled(s) {
  s.shot = {at: [0, 0, -6], from: [0, 0, 1], width: 11.6, height: 4.9, fov: 54}; const line = (name, build, wide, tint = 'state') => s.kit(name, build, {only: 'lines', outline: 0, wide, order: .5, tint}), tunnel = line('jump tunnel', F.rings, 1.5), streaks = Array.from({length: 3}, () => line('jump streaks', F.streaks, 1.5)), out = line('jump rings', F.rings, 1.7, 'accent'), ship = hero(s, [-.85, -.4, -3.4], shipSize(s, 1.75, 1.42, 1.5), {yaw: Math.PI / 2, bank: 0}), u = ship.userData; if (u.burn) u.burn.value = 1.2;
  const bend = (t, z) => [-.25 * -z + Math.sin(t * 1.3 + z * .34) * .05 * -z, .05 * -z + Math.cos(t * 1.7 + z * .3) * .035 * -z];
  s.animations.push((st) => { const t = st.clock, run = t * .5; tunnel.pose(Array.from({length: 18}, (_, i) => { const z = -17 + fract(i / 18 + run) * 16.4, [x, y] = bend(t, z); return M.chain(M.move(x, y, z), M.rz(t * .9 + i * .8), M.size(1.7 + (i % 3) * .25, 1.45 + (i % 4) * .2, 1)); })); streaks.forEach((k, set) => k.pose(Array.from({length: 18}, (_, i) => { const n = set * 18 + i, z = -17 + fract(F.hash(n, 1) + run * 2.2) * 16.4, a = F.hash(n, 2) * TAU + t * .3, r = .5 + F.hash(n, 3) * 1.4, [x, y] = bend(t, z); return M.chain(M.move(x + Math.cos(a) * r, y + Math.sin(a) * r, z), M.size(1, 1, .5 + F.hash(n, 4) * 1.1)); })));
    const ex = -3 + Math.sin(t * .9) * 1.5, ey = .5 + Math.sin(t * 1.37) * .62; out.pose(Array.from({length: 18}, (_, i) => i < 3 ? M.chain(M.move(ex, ey, -12), M.rz(t * (i % 2 ? -2 : 1.6) + i), M.size(.42 + i * .16 + Math.sin(t * 6) * .03)) : M.size(0)));
    ship.position.set(-.85 + Math.sin(t * 2.3) * .08 + Math.sin(t * 19) * .012, -.4 + Math.sin(t * 3.1) * .06 + Math.sin(t * 23) * .012, -3.4); ship.rotation.set(Math.sin(t * 2.3) * .42, Math.PI / 2 - Math.sin(t * .9) * .14, -.16 + Math.sin(t * 3.1) * .07, 'YXZ'); });
}
function arrival(s) {
  s.shot = {...SHOT, from: [.02, .1, 1]}; s.stars({count: 70}); const AT = [-4.1, -.5, -4], R = 2.55; sun(s, AT, R); const ship = flying(s, [-1.35, -1.1, 1.2], [3.1, 1.5], {yaw: Math.PI - .5, bank: -.35, burn: .9}); wake(s, ship, .6);
  // Hydrogen drawn off it and in under your nose, while you're scooping.
  const n = 34, stream = s.line(Array.from({length: n * 2}, () => [0, 0, 0]), 'gold', .9, s.root, true), v = stream.geometry.attributes.position, burst = s.glow([-1.35, -1, 1.4], 3, 'white', .8); stream.frustumCulled = false; let shown = 0, last = null;
  const path = (t, i) => { const a = (hash(i) - .5) * 1.1 - .2, from = [AT[0] + Math.cos(a) * R, AT[1] + Math.sin(a) * R, AT[2] + .4], mid = [from[0] + 1.5, from[1] + .5 * Math.sin(a), -1.4], to = [ship.position.x - .6, ship.position.y, ship.position.z], k = 1 - t; return [0, 1, 2].map((j) => from[j] * k * k + mid[j] * 2 * k * t + to[j] * t * t); };
  s.animations.push((st) => { const dt = last === null ? 0 : st.clock - last; last = st.clock; shown = ease(shown, st.data.scoop ? 1 : 0, dt, .5); stream.material.opacity = .9 * shown * s.opacity; stream.visible = shown > .02; if (stream.visible) { for (let i = 0; i < n; i++) { const t = fract(hash(i + 5) + st.clock * (.35 + .3 * hash(i + 8))); v.setXYZ(i * 2, ...path(t, i)); v.setXYZ(i * 2 + 1, ...path(Math.min(1, t + .05), i)); } v.needsUpdate = true; } const flash = Math.exp(-st.clock * 1.6); burst.scale.setScalar(1 + flash * 8); burst.material.opacity = flash * .9 * s.opacity; });
}

// ---- The ground under you, running past ------------------------------------------------------------------------------------
// Coming down to a world, over it, or climbing away. st.data: high (still in orbit), altitude, down (metres a second), hold, gear.
function descent(s) {
  const d = s.state.data, dt = pacer(), lean = settling(.6), rise = settling(.5);
  if (d.high) {
    const R = 11; s.shot = {...SHOT, at: [0, -.1, 0], from: [.05, .14, 1]}; s.stars({count: 70}); const ball = new THREE.Group(), turn = new THREE.Group(); ball.position.set(-2.4, -R - .95, -4); ball.scale.setScalar(R); ball.add(turn); s.root.add(ball); if (d.world) placed(s, d.world, [0, 0, 0], 1, {parent: turn, spin: 0, lean: 0}); else s.kit('world 3', (kit) => F.globe(kit, {seed: 3}), {parent: turn, outline: .05, wide: .8}); for (const [k, ink] of d.world ? [] : [[1.012, .7], [1.03, .3], [1.055, .12]]) s.circle(R * k, [-2.4, -R - .95, -4], 'state', ink, {tilt: 0, segments: 180}); turn.rotation.x = .5; s.animations.push((st) => { turn.rotation.z = -st.clock * .012; });
  } else land(s, {y: -2.6, speed: d.hold ? .4 : 3, relief: .9});
  const ship = flying(s, [-2.95, .12, .6], [5.8, 2.8], {yaw: -.44, bank: .4, burn: d.hold ? .4 : .8}), u = ship.userData, base = u.place[1]; wake(s, ship, d.hold ? .4 : .8); if (!d.high && !d.hold) wind(s, [-1, .4, 0], {speed: .9, count: 12, tint: 'white', tall: 2.6});
  // Her lamp on the ground, once she's low.
  const beam = d.high ? null : s.mesh(new THREE.ConeGeometry(1.1, 2.6, 32, 1, true), 'shell', [-2.75, -1.5, .6], [1, 1, 1], .6, s.root, {tint: 'white', side: THREE.DoubleSide});
  s.animations.push((st) => { const step = dt(st), height = st.data.altitude; u.place[1] = base + rise(d.high || height === null || height === undefined ? 0 : clamp(Math.log10(Math.max(20, height)) / 2 - 1.35, -.7, .55), step); ship.rotation.z = lean(clamp(-(st.data.down || 0) / 160, -.2, .22), step); if (beam) { beam.visible = height < 600; beam.material.uniforms.uOpacity.value = .5 * clamp(1 - height / 600) * s.opacity; } });
}
function land(s, {y = -2.3, speed = 0, relief = 1, clear = 2.4} = {}) {
  const cols = 64, rows = 20, wide = 34, deep = 24, geometry = new THREE.PlaneGeometry(wide, deep, cols, rows); geometry.rotateX(-Math.PI / 2); const p = geometry.attributes.position, base = Float32Array.from(p.array), ground = s.mesh(geometry, 'ground', [0, y, -7], [1, 1, 1], 1, s.root, {side: THREE.DoubleSide}); ground.frustumCulled = false;
  const at = (x, z) => { const back = clamp((-z - 2) / 11), n = Math.sin(x * .42 + z * .2) * Math.cos(z * .55 + x * .1) * .5 + Math.sin(x * 1.05 - z * .8) * .28 + Math.sin(x * 2.3 + z * 1.7) * .1 + .42; return n * (.1 + .25 * smooth(clear, clear + 4, Math.abs(z)) + back * 2.5) * relief; };
  const index = [], id = (r, c) => r * (cols + 1) + c; for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) index.push(id(r, c), id(r, c + 1)); for (let c = 0; c <= cols; c += 2) for (let r = 0; r < rows; r++) index.push(id(r, c), id(r + 1, c));
  const net = new THREE.BufferGeometry(); net.setAttribute('position', p); net.setIndex(index); s.geometries.push(net); const lines = new THREE.LineSegments(net, s.ink('state', .34)); lines.position.y = .012; lines.frustumCulled = false; ground.add(lines);
  const dt = pacer(), cell = wide / cols; let run = 0, first = true; s.animations.push((st) => { const v = typeof speed === 'function' ? speed(st) : speed; run += dt(st) * v; if (!v && !first) return; first = false; const slide = run % (cell * 2); for (let i = 0; i < p.count; i++) { const x = base[i * 3] - slide; p.setX(i, x); p.setY(i, at(x + run, base[i * 3 + 2] - 7)); } p.needsUpdate = true; geometry.computeVertexNormals(); });
  return {at: (x, z) => y + at(x + run, z), mesh: ground};
}
function glide(s) {
  s.shot = {...SHOT, at: [0, -.2, 0], from: [.05, .3, 1]}; land(s, {y: -2.75, speed: 5.5}); const ship = flying(s, [-3, -.1, .6], [6, 3.1], {yaw: -.42, bank: .42, roll: -.16, burn: .7}); wake(s, ship, .9); wind(s, [-1, .1, 0], {speed: 1.2, count: 18, tint: 'white', tall: 3.4}); world(s, [4.6, 1.3, -16], 1.5, 'rock', {latitudes: false});
  // The air lighting up ahead of her.
  const u = ship.userData, nose = (u.nose ?? 1) * 1.04, bow = [0, 1, 2].map((i) => { const a = s.line(Array.from({length: 21}, (_, k) => { const t = (k / 20 - .5) * 1.9, r = .3 + i * .16; return [nose + .12 + i * .05 - (1 - Math.cos(t)) * r * 1.6, Math.sin(t) * r * .5, Math.sin(t) * r]; }), i ? 'state' : 'white', .7, ship); return a; });
  s.animations.push((st) => bow.forEach((l, i) => { l.material.opacity = (.35 + .4 * Math.abs(Math.sin(st.clock * 9 + i * 2))) * (1 - i * .25) * s.opacity; }));
}
function landed(s) {
  s.shot = {...SHOT, at: [0, -.35, 0], from: [.05, .26, 1]}; land(s, {y: -2.28, relief: .9, clear: 3.4}); const ship = standing(s, [-3.15, -2.08, .5], [5.2, 2.9]); for (const [r, ink] of [[2.7, .7], [2.95, .3]]) s.circle(r, [-3.15, -2.06, .5], 'state', ink, {segments: 72});
  s.animations.push((st) => { ship.rotation.y = -.62 + Math.sin(st.clock * .2) * .08; });
}

// ---- A map you stand on: you in the middle, the way you face away from us ----------------------------------------------------
// st.data.you (m east, north), heading, reach (metres to the rim) and what's round you.
const turned = (dx, dy, heading) => { const a = heading * Math.PI / 180; return [dx * Math.cos(a) - dy * Math.sin(a), -(dx * Math.sin(a) + dy * Math.cos(a))]; };
function floor(s, at, R) {
  const disc = new THREE.Group(); disc.position.set(...at); s.root.add(disc); for (const [k, ink] of [[1, .8], [.66, .3], [.33, .3]]) s.circle(R * k, [0, 0, 0], 'state', ink, {parent: disc, segments: 72});
  s.mesh(new THREE.CircleGeometry(R, 64), 'ground', [0, -.02, 0], [1, 1, 1], 1.4, disc, {side: THREE.DoubleSide}).rotation.x = -Math.PI / 2; const spokes = []; for (let i = 0; i < 36; i++) { const a = i * TAU / 36, k = i % 9 ? .965 : .9; spokes.push([Math.cos(a) * R * k, 0, Math.sin(a) * R * k], [Math.cos(a) * R, 0, Math.sin(a) * R]); } const compass = s.line(spokes, 'state', .7, disc, true);
  const north = s.mesh(new THREE.ConeGeometry(.12, .34, 3), 'lamp', [0, .02, 0], [1, 1, .4], 1, disc); north.rotation.order = 'YXZ'; s.animations.push((st) => { const a = (st.heading ?? st.data.heading ?? 0) * Math.PI / 180; compass.rotation.y = a; north.position.set(-Math.sin(a) * R * 1.05, .02, -Math.cos(a) * R * 1.05); north.rotation.set(-Math.PI / 2, a, 0); });
  return disc;
}
function marker(s, disc, tint, {tall = .9, size = .1} = {}) { const g = new THREE.Group(); disc.add(g); s.line([[0, 0, 0], [0, tall, 0]], tint, .9, g); s.mesh(new THREE.OctahedronGeometry(size, 0), 'lamp', [0, tall, 0], [1, 1.3, 1], 1, g, {tint}); s.circle(.2, [0, .01, 0], tint, .9, {parent: g, segments: 24}); return g; }
// A suit you see from behind, walking while you are: from standing to walking and back over a third of a second.
function walker(s, kind, at, scale, yaw) {
  const group = new THREE.Group(), tool = kind !== 'dominator'; group.position.set(...at); group.scale.setScalar(scale); group.rotation.y = yaw; s.root.add(group);
  const body = s.kit(`suit ${kind}`, Suits.build[kind], {parent: group, outline: .0055}), pace = settling(.3); body.renderOrder = 3;
  return (t, moving, dt) => { const k = pace(moving ? 1 : 0, dt), stand = k < .98 ? Suits.pose(t, {walking: false, tool}) : null, walk = k > .02 ? Suits.pose(t, {walking: true, tool}) : null; body.pose(!walk ? stand : !stand ? walk : walk.map((m, i) => m.map((v, j) => lerp(stand[i][j], v, k)))); };
}
// What you're in, in the middle of a map: on its wheels or its gear, or over the ground, by more the higher you are, with a line
// down to where that is. Its wheels turn as fast as you're going.
function ridden(s, type, [x, y, z], frame, yaw) {
  const m = hullOf(type), fit = fitted(s, type, [x, 0, z], frame, {yaw}), craft = hero(s, [fit.at[0], y, fit.at[2]], fit.size, {yaw, bank: 0, type}), u = craft.userData, feet = m ? Ships.floor(m) * fit.size / 2 : -u.height / 2, over_ = settling(.6);
  const drop = s.line([[0, 0, 0], [0, 1, 0]], 'white', .7), mark = s.circle(.2, [x, y + .02, z], 'white', .9, {segments: 32}); drop.position.set(x, y, z); let roll = 0;
  return (st, {up, height} = {}, pace = 0, step = 0) => {
    const high = over_(up ? .35 + .5 * clamp(Math.log10(Math.max(10, height ?? 100)) / 3.5) : 0, step); craft.position.y = y - feet + high + (up ? Math.sin(st.clock * .9) * .03 : 0); craft.rotation.y = yaw + Math.sin(st.clock * .3) * .06;
    drop.visible = mark.visible = high > .12; drop.scale.y = Math.max(.01, high - .06); if (u.gear) u.gear.visible = !up; if (u.burn) u.burn.value = up ? .6 : .05; roll += step * Math.min(3.2, pace * .28); u.drive?.(roll);
  };
}
// Where you left your ship, or the craft called `left`, on a map round you.
function home(s, disc, scale, lift, left = '') {
  const g = new THREE.Group(), m = left ? null : Ships.ship(s.state.shipKey), type = left === 'SRV' ? 'scarab' : left.toLowerCase(); disc.add(g); if (type) { const it = s.craft(type, [0, lift, 0], scale * 2, {tint: 'white', yaw: 0}); g.add(it); } else if (m) { const k = s.kit(`hull ${m.symbol}`, (kit) => Ships.hull(kit, m), {tint: 'white', parent: g, outline: .01, wide: .6, least: .8}); k.scale.setScalar(scale); k.position.y = lift; } else s.mesh(new THREE.OctahedronGeometry(.12, 0), 'lamp', [0, lift, 0], [1, .7, 1.6], 1, g, {tint: 'white'});
  return g;
}
// Your ship in the middle of the disc, once you're back in her (the Rig Tracker's).
function down(s, at, yaw) { const fit = fitted(s, s.state.shipKey, at, [2, 1], {yaw, bank: 0}); return hero(s, fit.at, fit.size, {yaw, bank: 0}); }
const over = (g, y) => g.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, y, 0));
// Your suit where there's no ground to map: a port, a concourse, a settlement.
function concourse(s) {
  s.shot = {at: [0, .12, 0], from: [.02, .26, 1], width: 12, height: 4.9, fov: 24}; const at = [-2.75, -1.86, 0], R = 1.85; for (const [k, ink] of [[1, .95], [.86, .3], [1.18, .35]]) s.circle(R * k, at, 'state', ink, {segments: 72, dashed: k > 1}); s.mesh(new THREE.CircleGeometry(R, 64), 'ground', [at[0], at[1] - .01, 0], [1, 1, 1], 1.8, s.root, {side: THREE.DoubleSide}).rotation.x = -Math.PI / 2;
  const floor = []; for (let i = -8; i <= 8; i++) { floor.push([i * 1.2 - 2, at[1] - .03, -7], [i * 1.2 - 2, at[1] - .03, 3]); if (i > -6 && i < 4) floor.push([-12, at[1] - .03, i * 1.2], [8, at[1] - .03, i * 1.2]); } s.line(floor, 'state', .16, s.root, true); for (const [x, z, h] of [[-7.4, -5, 5.4], [-5.2, -6.4, 4.4], [-.4, -6.2, 5], [1.8, -5.4, 4.2]]) { const post = s.mesh(new THREE.BoxGeometry(.7, h, .7), 'hull', [x, at[1] + h / 2, z], [1, 1, 1], .4, s.root, {dim: .5}); s.outline(post, 'state', .35); s.line([[x - .2, at[1] + .4, z + .36], [x - .2, at[1] + h - .3, z + .36]], 'white', .5); }
  const kind = s.state.data.suit || 'artemis', suit = new THREE.Group(), body = s.kit(`suit ${kind}`, Suits.build[kind], {parent: suit, outline: .0055}); suit.position.set(...at); suit.scale.setScalar(1.8); s.root.add(suit); s.animations.push((st) => body.pose(Suits.pose(st.clock, {walking: false, tool: kind !== 'dominator'}))); const sweep = s.circle(R * .62, at, 'white', .5, {segments: 48}); s.animations.push((st) => { suit.rotation.y = .35 + Math.sin(st.clock * .3) * .55; const q = fract(st.clock * .2); sweep.position.y = at[1] + q * 3.9; sweep.material.opacity = ends(q) * .45 * s.opacity; });
}
function rhino(s) {
  s.shot = {at: [0, .3, 0], from: [.02, .6, 1], width: 13.2, height: 5.3, fov: 24}; const R = 2.85, disc = floor(s, [-3, -.7, 0], R), kind = s.state.data.vehicle || 'rhino', car = kind === 'ship' ? down(s, [-3, -.3, 0], Math.PI / 2 - .35) : s.craft(kind === 'srv' ? 'scarab' : kind, [-3, -.22, 0], 1.9, {yaw: Math.PI / 2 - .35});
  const rigs = Array.from({length: 6}, () => { const g = new THREE.Group(); disc.add(g); const cage = s.mesh(new THREE.CylinderGeometry(.17, .22, .62, 8, 1, true), 'shell', [0, .31, 0], [1, 1, 1], 1.6, g, {side: THREE.DoubleSide}), load = s.mesh(new THREE.CylinderGeometry(.15, .19, .6, 8), 'lamp', [0, .3, 0], [1, 1, 1], .9, g, {tint: 'orange'}), full = s.mesh(new THREE.CylinderGeometry(.15, .19, .6, 8), 'lamp', [0, .3, 0], [1, 1, 1], 1, g, {tint: 'green'}); s.outline(cage, 'state', .9, 20); const ring = s.circle(.4, [0, .01, 0], 'state', .8, {parent: g, segments: 32}); return {g, load, full, ring}; });
  const ship = home(s, disc, .5, .3), goal = marker(s, disc, 'green'), dt = pacer(), at = gliding(), facing = turning(), reach = settling(.6); let before = null, roll = 0, pace = 0;
  const put = (g, p, you, h, k, rim) => { const [x, z] = turned(p[0] - you[0], p[1] - you[1], h), off = Math.hypot(x, z), kk = off * k > R * rim ? R * rim / off : k; g.position.set(x * kk, 0, z * kk); return kk < k; };
  s.animations.push((st) => {
    const d = st.data, step = dt(st), you = at(d.you, step) || [0, 0], h = facing(d.heading, step), far = (p) => p ? Math.hypot(p[0] - you[0], p[1] - you[1]) : 0, next = d.rigs?.find((r) => r.next), k = R / reach(clamp(Math.max(64, far(next?.at) * 1.5, next ? 0 : far(d.target || d.home) * 1.15), 64, 2500), step);
    // Its wheels turn as fast as you're going.
    if (before && step) pace = ease(pace, Math.hypot(you[0] - before[0], you[1] - before[1]) / step, step, .3); before = [...you]; st.heading = h; roll += step * Math.min(3.2, pace * .28); car.userData.drive?.(roll); car.rotation.y = Math.PI / 2 - .35 + Math.sin(st.clock * .3) * .06;
    rigs.forEach(({g, load, full, ring}, i) => { const r = d.rigs?.[i]; g.visible = Boolean(r); if (!r) return; g.scale.setScalar(put(g, r.at, you, h, k, .97) ? .72 : 1); const f = clamp(r.fill); load.visible = f < 1; full.visible = f >= 1; load.scale.set(1, Math.max(.02, f), 1); load.position.y = .3 * Math.max(.02, f); ring.scale.setScalar(r.next ? 1.15 + Math.sin(st.clock * 4) * .12 : 1); });
    ship.visible = Boolean(d.home); if (d.home) { put(ship, d.home, you, h, k, .94); ship.rotation.y = .6 + h * Math.PI / 180; } goal.visible = Boolean(d.target); if (d.target) put(goal, d.target, you, h, k, .97);
  });
  s.labels = (st) => { const d = st.data; return [...rigs.map(({g}, i) => d.rigs?.[i] && {at: over(g, .86), text: `${d.rigs[i].n}`, tone: d.rigs[i].fill >= 1 ? 'green' : d.rigs[i].next ? 'text' : 'state', rank: d.rigs[i].next ? 0 : d.rigs[i].fill >= 1 ? 1 : 3}), d.target && {at: over(goal, 1.2), text: d.goal || '', tone: 'green', rank: 2}, d.home && {at: over(ship, .8), text: 'Ship', tone: 'text', rank: 2}].filter(Boolean); };
}

// ---- Out among the rocks, and in a fight ------------------------------------------------------------------------------------
function rock(s) {
  s.shot = {...SHOT, from: [.02, .12, 1]}; s.stars({count: 60}); const d = s.state.data, k = s.kit(`rock ${d.seed} ${d.rich}`, (kit) => MiningModels.rock(kit, d.seed || 8, d.rich ?? .24), {outline: .02}), g = new THREE.Group(); g.add(k); s.root.add(g); g.position.set(-3.1, -.3, 0); g.scale.setScalar(1.74);
  s.animations.push((st) => { k.pose(MiningModels.rockPose(st.clock, false)); g.rotation.y = st.clock * .05; });
}
// Among them, with nothing prospected yet.
function field(s) {
  s.shot = {...SHOT, from: [.04, .16, 1]}; s.stars({count: 50}); const ship = flying(s, [-3.1, -.3, .4], [4.6, 2.4], {burn: .6}); wake(s, ship, .5);
  const rocks = Array.from({length: 11}, (_, i) => { const g = new THREE.Group(), k = .14 + hash(i + 3) ** 2 * .5; g.scale.setScalar(k); g.rotation.set(hash(i) * 6, hash(i + 1) * 6, 0); s.root.add(g); s.kit(`rock ${3 + i % 3} 0.00`, (kit) => MiningModels.rock(kit, 3 + i % 3, 0), {parent: g, outline: .012, dim: .8}); return {g, k, y: (hash(i + 8) - .5) * 4.6, z: -1.5 - hash(i + 12) * 7}; });
  s.animations.push((st) => rocks.forEach(({g, y, z}, i) => { const t = fract(hash(i + 20) + st.clock * .012 * (1 + hash(i))); g.position.set(8 - t * 18, y, z); g.rotation.y = st.clock * (.08 + hash(i) * .1); g.visible = !(Math.abs(g.position.x + 3) < 2.6 && Math.abs(y + .3) < 1.1 && z > -3); }));
}
// `share` of the way round from the top; nothing at all below nought.
function arc(s, at, r, tint, opacity) { const n = 120, line = s.line(Array.from({length: n + 1}, (_, i) => [at[0] + Math.sin(i / n * TAU) * r, at[1] + Math.cos(i / n * TAU) * r, at[2]]), tint, opacity); return (share) => line.geometry.setDrawRange(0, share < 0 ? 0 : Math.round(clamp(share) * n) + 1); }
// st.data: shields and hull, theirs once the scan has got that far; with nobody in your sights, `mine` has yours.
function fight(s) {
  s.shot = {...SHOT, from: [0, .1, 1]}; s.stars({count: 50}); const at = [-3.1, -.36, 0], them = s.state.targetKey, fit = them ? fitted(s, them, at, [3.7, 2.6], {yaw: -.5, bank: .45}) : null, foe = them ? s.craft(them, fit.at, fit.size, {bank: .45, yaw: -.5}) : flying(s, at, [3.8, 2.6], {burn: 1.1}), u = foe.userData; if (them && u.burn) u.burn.value = .9; if (!them) wake(s, foe, .9);
  for (const r of [2.34, 2.2]) s.circle(r, at, 'accent', .16, {tilt: 0, segments: 96}); const shields = [2.31, 2.33, 2.35, 2.37].map((r) => arc(s, at, r, 'accent', .8)), hulls = [2.18, 2.2, 2.22].map((r) => arc(s, at, r, 'red', .8)), hit = s.glow([-2.6, .2, 1.4], 1, 'white', 0), beam = s.line([[0, 0, 0], [0, 0, 0]], 'orange', .9, s.root, true), v = beam.geometry.attributes.position; beam.frustumCulled = false;
  s.animations.push((st) => {
    const d = them ? st.data : st.data.mine || {}; if (them) { foe.rotation.y = -.5 + st.clock * .35; foe.rotation.x = Math.sin(st.clock * .9) * .16; } shields.forEach((f) => f((Number(d.shields) || 0) / 100)); hulls.forEach((f) => f((Number(d.hull) || 0) / 100));
    const on = them && st.data.firing && fract(st.clock * 1.9) < .55, j = Math.floor(st.clock * 1.9); beam.visible = hit.visible = Boolean(on); if (on) { const x = at[0] + (hash(j) - .5) * 1.5, y = at[1] + (hash(j + 3) - .5) * .7; v.setXYZ(0, 2.6, -3.1, 3); v.setXYZ(1, x, y, .8); v.needsUpdate = true; hit.position.set(x, y, 1.2); hit.scale.setScalar(.7 + hash(j + 5) * .9); hit.material.opacity = .9 * s.opacity; }
  });
}

// ---- The station -----------------------------------------------------------------------------------------------------------
// Everywhere you can dock, as itself (words.drawnAs says which): its size and place on the stage, how it's turned, and where
// on it you go: its slot, or a pad. A starport rolls about its slot.
export const PLACES = {
  coriolis: {build: F.coriolis, size: 1.56, at: [-4.9, .42, -9.4], turn: [.1, .62, 0], door: [0, 0, 1.2], roll: .1}, orbis: {build: D.orbis, size: 1.3, at: [-4.8, .34, -9.4], turn: [.12, .66, 0], door: [0, 0, 1.06], roll: .1},
  ocellus: {build: D.ocellus, size: 1.56, at: [-5.1, .36, -9.8], turn: [.1, .8, 0], door: [0, 0, 1.75], roll: .1}, dodec: {build: D.dodec, size: 1.72, at: [-4.8, .3, -9.4], turn: [.1, .6, 0], door: [0, 0, 1.36], roll: .1},
  asteroid: {build: D.asteroid, size: 1.5, at: [-4.9, .3, -9.5], turn: [.1, .62, 0], door: [0, 0, 1.44], roll: .06}, carrier: {build: B.deck, size: .34, at: [-4.7, -.2, -9.4], turn: [.68, 1.1, 0], door: [0, 1.5, -.4], ends: {tower: [0, 4, 9], engines: [0, 2.6, -9]}},
  megaship: {build: D.megaship, size: 1.36, at: [-4.5, .5, -9.6], turn: [.3, -.62, 0], door: [1.1, .4, .34]}, site: {build: D.site, size: 1.22, at: [-4.8, .16, -9], turn: [.2, -.5, 0], door: [1.58, .1, 0]},
  outpost: {build: C.outpost, size: .98, at: [-4.7, -.12, -8.8], turn: [.22, .5, 0], door: [0, .12, 1.66]}, port: {build: C.port, size: .94, at: [-4.8, -1.75, -9], turn: [.36, .5, 0], door: [0, .5, 1.94]},
  settlement: {build: D.settlement, size: 1.3, at: [-4.8, -.95, -9.2], turn: [.4, .4, 0], door: [.54, .4, .55]},
};
// A pad on a carrier's model, from its place on the plan (its middle, from the deck's, as you come in). The model's tower is
// at +z, so with the engines nearest your left is +x, and with the tower nearest it's all half a turn round.
const onDeck = ([right, down], end) => { const [x, z] = end === 'engines' ? [-right, -down] : [right, down]; return Math.abs(x) > 13 ? [x * .165, 1.1, -.26 + z * .093] : [x * .165, 1.5, -.4 + z * .11]; };
function docking(s) {
  const p = PLACES[s.state.data.model] || PLACES.coriolis, end = p.ends ? s.state.data.end === 'engines' ? 'engines' : 'tower' : '', name = p.build.name, round = Boolean(p.roll); s.shot = {at: [0, 0, -6], from: [0, 0, 1], width: 11.6, height: 4.9, fov: 54}; s.stars({count: 50});
  const place = s.kit(name, p.build, {outline: p.size < .5 ? .05 : .02, wide: round ? 1 : .8, least: round ? 0 : .35}), g = new THREE.Group(); g.add(place); s.root.add(g); g.position.set(...p.at); g.scale.setScalar(p.size); g.rotation.set(p.turn[0], p.turn[1] + (end === 'engines' ? Math.PI : 0), p.turn[2]);
  // A site on a planet has ground under it.
  if (s.state.data.place === 'surface' && p === PLACES.site) { g.position.y -= .5; s.outline(s.mesh(new THREE.CylinderGeometry(2.15, 2.25, .1, 10), 'panel', [0, -1.05, 0], [1, 1, 1], 1.6, g), 'state', .9, 20); } g.updateMatrixWorld();
  const ship = hero(s, [-.58, -.66, -3.4], shipSize(s, 1.3, 1.02, 1.15), {yaw: Math.PI / 2, bank: 0}); wake(s, ship, .25);
  // Gates from you to the way in, once you've been cleared: onto a carrier that's over whichever end of her is nearest you.
  const pad = end && s.state.data.spot ? onDeck(s.state.data.spot, end) : p.door, door = g.localToWorld(new THREE.Vector3(...pad)), facing = end ? p.turn[1] : .72;
  const lit = end && s.state.data.spot ? s.mesh(new THREE.BoxGeometry(1, .06, 1), 'band', [pad[0], pad[1] - .34, pad[2]], [s.state.data.spot[2] * .165, 1, s.state.data.spot[3] * .105], 1, g, {tint: 'green'}) : null;
  if (end) {
    // Which end is which, so nobody takes one for the other: her tower pale, her drives burning, and a name on each.
    s.kit('tower', B.tower, {outline: .05, wide: .8, least: .35, parent: place, tint: 'white'});
    for (const x of [-1.35, 1.35]) s.glow([x, -.25, -8.9], 3.4, 'orange', .8, g);
    const over = (y, z) => g.localToWorld(new THREE.Vector3(0, y, z)); s.labels = () => [{at: over(5.6, 6.5), text: 'Tower', tone: 'text'}, {at: over(1.9, -8.2), text: 'Engines', tone: 'orange'}];
  }
  const out = end ? g.localToWorld(new THREE.Vector3(...pad.map((v, i) => v + p.ends[end][i]))) : door.clone().add(new THREE.Vector3(1.5, .1, 2.2)), you = new THREE.Vector3(-.52, -.5, -4.2), gates = Array.from({length: 6}, (_, i) => { const t = (i + .4) / 6, k = 1 - t, at = you.clone().multiplyScalar(k * k).addScaledVector(out, 2 * k * t).addScaledVector(door, t * t), gate = new THREE.Group(), w = lerp(.34, round ? .62 : .5, t), h = w * .36; gate.position.copy(at); gate.rotation.y = lerp(.1, facing, t); s.root.add(gate); const line = s.line([[-w, -h, 0], [w, -h, 0], [w, h, 0], [-w, h, 0], [-w, -h, 0]], 'green', .95, gate); line.renderOrder = 3; return line; });
  s.animations.push((st) => { if (round) place.rotation.z = st.clock * p.roll; else if (s.state.data.place !== 'surface') place.rotation.y = Math.sin(st.clock * .2) * .05; if (ship.userData.gear) ship.userData.gear.visible = Boolean(st.data.gear); if (lit) lit.visible = Boolean(st.data.cleared); gates.forEach((l, i) => { l.visible = Boolean(st.data.cleared); l.material.opacity = (.4 + .6 * Math.max(0, Math.sin(st.clock * 3 - i * .9)) ** 3) * s.opacity; }); ship.position.y = -.66 + Math.sin(st.clock * .9) * .012; ship.rotation.set(Math.sin(st.clock * .6) * .04, Math.PI / 2 + .1, -.1, 'YXZ'); });
}
// From behind, close to the camera: no wider than `wide` nor longer than `long`, whatever she is.
const shipSize = (s, most, wide, long) => { const m = Ships.ship(s.state.shipKey); return m ? Math.min(most, wide / m.half[0], long / Math.max(.4, m.half[2])) : most * .75; };
// Digits as they're painted on a pad, in strokes.
const DIGIT = {a: [[0, 2], [1, 2]], b: [[1, 2], [1, 1]], c: [[1, 1], [1, 0]], d: [[0, 0], [1, 0]], e: [[0, 1], [0, 0]], f: [[0, 2], [0, 1]], g: [[0, 1], [1, 1]]}, SEGMENTS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
function hangar(s) {
  s.shot = {...SHOT, at: [0, -.15, 0], from: [.1, .24, 1]}; const F0 = -2.1, at = [-3.1, F0, .3], ship = standing(s, [at[0], F0 + .14, at[2]], [5.5, 2.7], {yaw: -.62}), grid = []; for (let x = -12; x <= 12; x += 1.5) grid.push([x, F0, -9], [x, F0, 5]); for (let z = -9; z <= 5; z += 1.5) grid.push([-12, F0, z], [12, F0, z]); if (s.state.data.inside !== false) { s.line(grid, 'state', .16, s.root, true); s.mesh(new THREE.PlaneGeometry(26, 15), 'ground', [0, F0 - .02, -2], [1, 1, 1], 1.3, s.root, {side: THREE.DoubleSide}).rotation.x = -Math.PI / 2; }
  // The pad she's on: a plate with its edge lit, lamps round it, and its number.
  const plate = s.mesh(new THREE.CylinderGeometry(3.5, 3.62, .14, 8), 'panel', [at[0], F0 + .06, at[2]], [1, 1, .82], 2.2); plate.rotation.y = Math.PI / 8; s.outline(plate, 'state', .95, 20); const inner = s.circle(2.75, [at[0], F0 + .15, at[2]], 'state', .5, {segments: 8}); inner.rotation.z = Math.PI / 8; inner.scale.y = .82;
  const lamps = Array.from({length: 8}, (_, i) => { const a = i * TAU / 8 + TAU / 16; return s.glow([at[0] + Math.cos(a) * 3.5, F0 + .2, at[2] + Math.sin(a) * 2.87], .42, 'state', .8); });
  const number = []; (s.state.data.pad ? String(s.state.data.pad).padStart(2, '0') : '').split('').forEach((c, i) => { for (const k of SEGMENTS[Number(c)] || '') number.push(...DIGIT[k].map(([x, y]) => [at[0] + 2.35 + i * .36 + x * .24, F0 + .16, at[2] + 1.55 - y * .3])); }); if (number.length) for (const d of [0, .025]) s.line(number.map(([x, y, z]) => [x + d, y, z]), 'white', .95, s.root, true);
  if (s.state.data.inside === false) { if (s.state.data.ground) land(s, {y: F0 - .06, relief: .8, clear: 4}); else s.stars({count: 70}); s.animations.push((st) => { ship.rotation.y = -.62 + Math.sin(st.clock * .16) * .1; lamps.forEach((l, i) => { l.material.opacity = (.3 + .6 * Math.max(0, Math.sin(st.clock * 1.8 - i * .785))) * s.opacity; }); }); return; }
  // The walls, with strips of light running back to the doors.
  for (const x of [-9.5, 9.5]) for (let z = -8; z <= 2; z += 2.5) { const post = s.mesh(new THREE.BoxGeometry(.5, 8, .6), 'hull', [x, 1.6, z], [1, 1, 1], .55, s.root, {dim: .5}); s.outline(post, 'state', .4); s.line([[x - Math.sign(x) * .27, -1.6, z], [x - Math.sign(x) * .27, 4.6, z]], 'white', .55); }
  const doors = []; for (let y = -2.1; y <= 4.2; y += .62) doors.push([-8.5, y, -8.6], [8.5, y, -8.6]); for (const x of [-8.5, -4.2, 0, 4.2, 8.5]) doors.push([x, -2.1, -8.6], [x, 4.4, -8.6]); s.line(doors, 'state', .3, s.root, true);
  for (const [x, z, lean] of [[-5.2, -1.2, .16], [-1.9, -1.8, -.1]]) s.mesh(new THREE.ConeGeometry(1.5, 6.4, 32, 1, true), 'shell', [x, 1.15, z], [1, 1, 1], .34, s.root, {tint: 'white', side: THREE.DoubleSide}).rotation.z = lean;
  s.animations.push((st) => { ship.rotation.y = -.62 + Math.sin(st.clock * .16) * .1; lamps.forEach((l, i) => { l.material.opacity = (.3 + .6 * Math.max(0, Math.sin(st.clock * 1.8 - i * .785))) * s.opacity; }); });
}

// ---- The way ahead, through the stars as they really lie ------------------------------------------------------------------------
// st.data.way: hud_moments.way_ahead's, from the star you're at to the last. A stop whose place isn't known is left out.
function route(s) {
  const way = s.state.data.way || {}, stops = (way.stops || []).filter((x) => x.at); if (stops.length < 2) { cruise(s); return; }
  s.shot = {...SHOT, from: [.06, .22, 1]}; s.stars({count: 70}); const many = stops.length > 14, laid = F.layRoute(stops), span = [0, 1].map((k) => [Math.min(...laid.map((p) => p[k])), Math.max(...laid.map((p) => p[k]))]), fit = Math.min(1, 2.3 / (span[0][1] - span[0][0] || 1), 1.42 / (span[1][1] - span[1][0] || 1)), at = laid.map((p) => [(p[0] - (span[0][0] + span[0][1]) / 2) * fit, (p[1] - (span[1][0] + span[1][1]) / 2) * fit - .06, p[2] * fit]), g = new THREE.Group(); g.position.set(-2.85, -.3, 0); g.scale.setScalar(2.55); s.root.add(g); const p = (i) => at[i], gap = (i) => [new THREE.Vector3(...p(i)), new THREE.Vector3(...p(i + 1))];
  const solid = [], dotted = [], reach = way.tank?.reach ?? 0; for (let i = 0; i + 1 < stops.length; i++) { const [a, b] = gap(i); if (stops[i + 1].n <= reach) solid.push(a.toArray(), b.toArray()); else for (let k = 0; k < 5; k++) dotted.push(a.clone().lerp(b, k / 5).toArray(), a.clone().lerp(b, k / 5 + .1).toArray()); } if (solid.length) s.line(solid, 'green', .9, g, true); if (dotted.length) s.line(dotted, 'state', .6, g, true);
  const end = stops.length - 1; stops.forEach((stop, i) => { const here = i === 0, next = i === 1, last = i === end, r = here || last ? .06 : next ? .085 : stops.length > 50 ? .013 : many ? .024 : .045, tint = starTint(stop.star); s.mesh(new THREE.SphereGeometry(r, 20, 14), 'star', p(i), [1, 1, 1], 1, g, {tint}); if (next || here || last || !many) s.glow(p(i), r * 7, tint, .5, g); if (stop.boost && !many) s.line([[p(i)[0], p(i)[1] - .12, p(i)[2]], [p(i)[0], p(i)[1] + .12, p(i)[2]]], starTint('N'), .9, g); });
  const pin = s.line([[0, .11, 0], [.11, 0, 0], [0, -.11, 0], [-.11, 0, 0], [0, .11, 0]], 'white', .95, g); pin.position.set(...p(end)); s.animations.push((st) => { pin.rotation.y = st.clock * .7; });
  // You, setting off along it over and over.
  const dart = s.mesh(new THREE.ConeGeometry(.035, .12, 4), 'lamp', p(0), [1, 1, 1], 1, g, {tint: 'white'}), up = new THREE.Vector3(0, 1, 0), [from, to] = gap(0); dart.quaternion.setFromUnitVectors(up, to.clone().sub(from).normalize()); s.animations.push((st) => { const t = fract(st.clock * .22); dart.position.copy(from).lerp(to, .1 + .8 * t); dart.scale.setScalar(ends(t)); });
  s.animations.push((st) => { g.rotation.y = Math.sin(st.clock * .22) * .34; });
  s.labels = () => { const spot = (i, y) => g.localToWorld(new THREE.Vector3(...p(i)).add(new THREE.Vector3(0, y, 0))); return [{at: spot(1, .17), text: stops[1].name, tone: 'text'}, end > 1 && {at: spot(end, .2), text: stops[end].name, tone: 'state'}].filter(Boolean); };
}

// ---- Your carrier ------------------------------------------------------------------------------------------------------------
// Her own jump, in step with the journal: she's off on the second she was set for, and out again when it says she's there.
// Over the last of the count you come round behind her, the way opens ahead and she goes in (moments later `inside`, below).
const AWAY_YAW = Math.PI - .1, SIDE_YAW = Math.PI / 2 - .5, TUNNEL_S = 60;       // nearly every carrier is a minute in there
const untilShe = (d) => d.at ? (d.at - Date.now()) / 1000 : d.left ?? null;
// Her, your ship on her deck, the rings that spin up at her drives and her lockdown lights: the group, and a call for each frame.
function hers(s, scale) {
  const g = new THREE.Group(), dt = pacer(); g.scale.setScalar(scale); s.root.add(g); s.kit('carrier', B.carrier, {parent: g, outline: .03, wide: .75, least: .4}); let turn = 0;
  const stern = new THREE.Group(); stern.position.set(0, -.25, -9.2); g.add(stern); const spool = [0, 1, 2].map((i) => s.circle(2.3 + i * .75, [0, 0, -i * .5], 'accent', .7, {tilt: 0, arc: TAU * .72, parent: stern})), flare = s.glow([0, 0, 0], 8, 'accent', .5, stern), beacons = [[-2.35, 3.45, 6.35], [2.35, 3.45, 6.35], [-2, 1.1, -5.5], [2, 1.1, -5.5], [3.7, .8, -3.6], [-3.7, .8, -3.6]].map((at) => s.glow(at, 1.5, 'red', .9, g));
  const m = Ships.ship(s.state.shipKey); if (m) { const k = s.kit(`hull ${m.symbol}`, (kit) => Ships.hull(kit, m), {parent: g, tint: 'white', outline: .02, wide: .6, least: .8}); k.scale.setScalar(.78); k.position.set(1.16, 1.28, .7); }
  return [g, (st, near, {behind = 0, lit = Boolean(st.data.locked), rings = 1} = {}) => {
    turn += dt(st) * (.4 + 4 * near ** 3 + 5 * behind); spool.forEach((r, i) => { r.rotation.z = turn * (i % 2 ? -1 : 1) * (1 + i * .3); r.material.opacity = (.15 + .75 * near) * rings * s.opacity; });
    flare.material.opacity = (.15 + .6 * near) * (.85 + .15 * Math.sin(st.clock * 9)) * lerp(1, .55, behind) * s.opacity; flare.scale.setScalar(lerp(5 + 7 * near, 5.5, behind)); beacons.forEach((b, i) => { b.visible = lit; b.material.opacity = (Math.sin(st.clock * 4 + i * 1.3) > .2 ? .95 : .12) * s.opacity; });
  }];
}
function carrier(s) {
  if (s.state.data.inside) { tunnelled(s); return; }
  s.shot = {...SHOT, from: [.04, .24, 1]}; s.stars({count: 70}); const [g, play] = hers(s, .425), HOME = [-2.95, -.72, 0], there = [HOME[0] + Math.sin(AWAY_YAW) * 10.5, -.75, Math.cos(AWAY_YAW) * 10.5];
  // The way in: broken rings and sparks round a light, shut until the last of the count.
  const line = (name, build, wide) => s.kit(name, build, {only: 'lines', outline: 0, wide, order: .5}), rings = line('jump rings', F.rings, 1.5), sparks = Array.from({length: 3}, () => line('jump sparks', F.sparks, 1.6)), heart = s.glow(there, 3, 'accent', .9), core = s.glow(there, 1, 'white', .9), flash = s.glow(HOME, 10, 'accent', 0);
  const arrived = Boolean(s.state.data.arrived), slip = arrived ? s.line(Array.from({length: 48}, () => [0, 0, 0]), 'accent', .7, s.root, true) : null, dt = pacer(); if (slip) slip.frustumCulled = false; let born = null, spun = 0;
  s.animations.push((st) => {
    const age = st.clock - (born ??= st.clock), left = untilShe(st.data), soon_ = left === null || arrived ? 99 : left, behind = smooth(13, 5, soon_), open = smooth(9, .6, soon_), beat = soon_ > 0 && soon_ < 10 ? Math.max(0, 1 - (Math.ceil(soon_) - soon_) * 2.6) : 0, gone = soon_ < 0 ? clamp(-soon_ / 1.2) ** 2.4 : 0, near = clamp(1 - (left ?? 900) / 900);
    // Out again: she comes up from a long way back, and stops.
    const back = arrived ? 9 * Math.exp(-age * 1.9) : 0, yaw = lerp(SIDE_YAW + Math.sin(st.clock * .18) * .12 * (1 - behind), AWAY_YAW, behind), shake = (.012 * behind * (1 - gone) + .02 * beat) * Math.sin(st.clock * 41);
    g.rotation.y = yaw; g.position.set(lerp(HOME[0], there[0], gone) - Math.sin(yaw) * back + shake, lerp(HOME[1] + Math.sin(st.clock * .5) * .03, there[1], gone), lerp(0, there[2], gone) - Math.cos(yaw) * back); g.scale.set(.425 * (1 - .5 * gone), .425 * (1 - .5 * gone), .425 * (1 + 1.2 * gone) * (1 - .4 * gone)); play(st, near, {behind});
    spun += dt(st) * (.5 + 2.2 * open); const wide = open * (2.7 + .3 * beat); rings.visible = heart.visible = core.visible = open > 0; sparks.forEach((k) => { k.visible = open > 0; }); if (open > 0) {
      rings.pose(Array.from({length: 18}, (_, i) => i < 5 ? M.chain(M.move(...there), M.rz(spun * (i % 2 ? -.5 : .4) + i), M.size(wide * (.62 + i * .16) * (1 + beat * .05 * i))) : M.size(0)));
      sparks.forEach((k, set) => k.pose(Array.from({length: 18}, (_, i) => { const n = set * 18 + i, u = (F.hash(n, 5) + spun * .12) % 1, a = (n % 3) * 2.094 + u * 6.5 - spun * .9, r = (.2 + u * 1.2) * wide; return M.chain(M.move(there[0] + Math.cos(a) * r, there[1] + Math.sin(a) * r, there[2]), M.rz(a + 1.75), M.size(.6 + u)); })));
      heart.scale.setScalar(wide * (1.1 + .5 * beat) + gone * 16); heart.material.opacity = (.3 + .4 * open + .3 * beat) * s.opacity; core.scale.setScalar(wide * .5 * (1 + .3 * beat) + gone * 5); core.material.opacity = (.5 + .5 * Math.max(beat, gone)) * s.opacity;
    }
    flash.material.opacity = (arrived ? Math.exp(-age * 2.2) : 0) * s.opacity; flash.scale.setScalar(6 + age * 14); if (slip) { const v = slip.geometry.attributes.position, pull = Math.exp(-age * 1.1), x = Math.sin(SIDE_YAW), z = Math.cos(SIDE_YAW); for (let i = 0; i < 24; i++) { const t = fract(hash(i) + age * .9 * pull), far = -11 + t * 14, up = (hash(i + 3) - .5) * 4.6, off = (hash(i + 5) - .5) * 4, long = (.4 + hash(i + 7) * 2.4) * pull, px = HOME[0] + x * far + z * off, pz = z * far - x * off; v.setXYZ(i * 2, px, up, pz); v.setXYZ(i * 2 + 1, px - x * long, up, pz - z * long); } v.needsUpdate = true; slip.material.opacity = .8 * pull * s.opacity; slip.visible = pull > .03; }
  });
}
// Witch space, with her: the tunnel going by, and where she's bound coming up at the end of it.
function tunnelled(s) {
  s.shot = {at: [0, 0, -6], from: [0, 0, 1], width: 11.6, height: 4.9, fov: 54, middle: -1.6}; const X = -.25, Y = .05, line = (name, build, wide) => s.kit(name, build, {only: 'lines', outline: 0, wide, order: .5}), tunnel = line('jump tunnel', F.rings, 1.4), streaks = Array.from({length: 4}, () => line('jump streaks', F.streaks, 1.5));
  const star = s.glow([X * 12, Y * 12, -12], 1, 'white', .9), halo = s.glow([X * 12, Y * 12, -12.2], 3, 'accent', .5), [g, play] = hers(s, .235), dt = pacer(); let born = null, run = 0;
  s.animations.push((st) => {
    const left = untilShe(st.data), age = left !== null && left <= 0 ? -left : st.clock - (born ??= st.clock), far = clamp(age / TUNNEL_S, 0, 1), warp = 1 + 5 * Math.exp(-Math.max(0, age - 1.2) / 1.6); run += dt(st) * .13 * warp;
    tunnel.pose(Array.from({length: 18}, (_, i) => { const z = -17 + fract(i / 18 + run) * 16.4; return M.chain(M.move(X * -z, Y * -z, z), M.rz(st.clock * .2 + i * .8), M.size(2.1 + (i % 3) * .24)); }));
    streaks.forEach((k, set) => k.pose(Array.from({length: 18}, (_, i) => { const n = set * 18 + i, z = -17 + fract(F.hash(n, 1) + run * 1.7) * 16.4, a = F.hash(n, 2) * TAU + st.clock * .05, r = .7 + F.hash(n, 3) * 1.4; return M.chain(M.move(X * -z + Math.cos(a) * r, Y * -z + Math.sin(a) * r, z), M.size(1, 1, (.2 + F.hash(n, 4) * .45) * (1 + warp * .7))); })));
    const grow = .5 + 3.4 * far ** 3; star.scale.setScalar(grow); halo.scale.setScalar(2 + grow * 2 + 9 * Math.exp(-Math.max(0, age - 1.2) * 1.6)); halo.material.opacity = (.35 + .3 * far + .6 * Math.exp(-Math.max(0, age - 1.2) * 1.6)) * s.opacity;
    const push = Math.exp(-Math.max(0, age - 1.2) * 1.1), shake = .006 * warp, z = -5.3 - push * 5; g.position.set(X * -z + Math.sin(st.clock * 17) * shake, -.62 + push * .5 + Math.sin(st.clock * .5) * .03 + Math.sin(st.clock * 23) * shake, z); g.rotation.set(Math.sin(st.clock * .37) * .03, Math.PI + .08 + Math.sin(st.clock * .29) * .05, Math.sin(st.clock * .43) * .04); play(st, 1, {behind: 1, lit: true, rings: push});
  });
}

// ---- A station going up: solid as far as it's built, drawn in lines where it isn't yet -----------------------------------------------
// A model's outline, for the work on it: how low and high it goes, and how far it reaches out at any height between.
const outlines = new Map();
function outlineOf(name, build) {
  if (outlines.has(name)) return outlines.get(name);
  const N = 24, points = cornersOf(name, build), ys = points.map((p) => p[1]), low = Math.min(...ys), high = Math.max(...ys), out = Array(N).fill(0); for (const [x, y, z] of points) { const i = Math.min(N - 1, Math.floor((y - low) / (high - low) * N)); out[i] = Math.max(out[i], Math.hypot(x, z)); }
  const full = out.map((r, i) => i).filter((i) => out[i]), reach = (t) => { const at = clamp(t) * (N - 1), a = full.findLast((i) => i <= at) ?? full[0], b = full.find((i) => i >= at) ?? full.at(-1); return a === b ? out[a] : lerp(out[a], out[b], (at - a) / (b - a)); }; outlines.set(name, {low, high, most: Math.max(...out), reach}); return outlines.get(name);
}
function build(s) {
  const {build: model} = PLACES[s.state.data.model] || PLACES.coriolis, name = model.name, {low, high, most, reach} = outlineOf(name, model), K = Math.min(4.5 / (high - low), 2.8 / most), tall = (high - low) * K;
  s.shot = {...SHOT, from: [.04, .2, 1]}; s.stars({count: 60}); const at = [-3, -.34, 0], g = new THREE.Group(); g.position.set(...at); g.scale.setScalar(K); s.root.add(g); const tilt = new THREE.Group(); tilt.rotation.set(.12, 0, 0); g.add(tilt);
  const plan = s.kit(name, model, {parent: tilt, only: 'lines', outline: 0, wide: .55, dim: .42, order: 1}), made = s.kit(name, model, {parent: tilt, outline: .02}); for (const k of [plan, made]) { k.rotation.y = .5; k.position.y = -(low + high) / 2; }
  const edge = s.circle(1, at, 'white', .8, {segments: 72}), hoop = s.circle(1, at, 'state', .35, {segments: 72, dashed: true});
  // Haulers coming and going, and the torches along the edge of the work.
  const boats = Array.from({length: 5}, (_, i) => s.glow([0, 0, 0], .22, i % 2 ? 'white' : 'orange', .9)), torches = Array.from({length: 4}, () => s.glow([0, 0, 0], .4, 'white', .9));
  s.animations.push((st) => { const done = clamp(st.data.built ?? .5), top = at[1] + (done - .5) * tall, r = Math.max(.5, reach(done) * K); made.cut.value = top; edge.visible = hoop.visible = done < 1; edge.position.y = hoop.position.y = top; edge.scale.setScalar(r * 1.06); hoop.scale.setScalar(r * 1.15); g.rotation.y = st.clock * .1;
    boats.forEach((b, i) => { const a = st.clock * (.3 + i * .05) + i * 1.3, far = 2.5 + Math.sin(i * 2.1) * .4; b.position.set(at[0] + Math.cos(a) * far, at[1] + Math.sin(i * 1.7) * 1.1 + Math.sin(a * 1.3) * .3, Math.sin(a) * far); }); torches.forEach((t, i) => { const a = st.clock * .5 + i * 1.571, on = done < 1 && fract(st.clock * 3.1 + i * .37) < .6; t.visible = on; t.position.set(at[0] + Math.cos(a) * r * .8, top, Math.sin(a) * r * .8); t.scale.setScalar(.25 + hash(Math.floor(st.clock * 12) + i) * .45); }); });
}

// ---- A run between two ports, the cargo on its way --------------------------------------------------------------------------------------
function trade(s) {
  s.shot = {...SHOT, from: [.02, .2, 1]}; s.stars({count: 60}); const A = [-5.9, -.75, -1.5], Z = [-.5, .35, -2.4], port = (at, k, yaw) => { const g = new THREE.Group(); g.position.set(...at); g.scale.setScalar(k); g.rotation.set(.12, yaw, 0); s.root.add(g); const p = s.kit('coriolis', F.coriolis, {parent: g, outline: .02, wide: .7, least: .4}); s.animations.push((st) => { p.rotation.z = st.clock * .12; }); return g; }; port(A, .62, .5); port(Z, .72, -.6);
  const arc = (t) => { const k = 1 - t, mid = [-3.2, 1.9, -.8]; return [0, 1, 2].map((i) => A[i] * k * k + mid[i] * 2 * k * t + Z[i] * t * t); }, path = s.line(Array.from({length: 41}, (_, i) => arc(.1 + .8 * i / 40)), 'green', .55); void path;
  const cans = s.kit('canisters', B.canisters, {tint: 'orange', outline: .05, wide: .6}); cans.rotation.set(0, 0, 0); s.animations.push((st) => cans.pose(Array.from({length: 18}, (_, i) => { if (i >= 9) return M.size(0); const t = .12 + .76 * fract(i / 9 + st.clock * .05), p = arc(t), k = .15 * Math.min(1, ends((t - .12) / .76) * 2.2); return M.chain(M.move(...p), M.ry(st.clock * .8 + i), M.rx(st.clock * .6 + i * 2), M.size(k)); })));
  const ship = flying(s, [-2.35, -1.12, 1.6], [3.5, 1.75], {yaw: -.5, bank: .42, burn: .8, sway: .6}); wake(s, ship, .5);
  s.labels = () => [{at: new THREE.Vector3(A[0], A[1] + 1.25, A[2]), text: s.state.data.from || '', tone: 'state'}, {at: new THREE.Vector3(Z[0], Z[1] + 1.4, Z[2]), text: s.state.data.to || '', tone: 'green'}];
}

// ---- The galaxy, and your way across it ------------------------------------------------------------------------------------------------
// The Galaxy Minimap's own map, small (galactic_map/flat-map.js): the way you've flown, the route you've plotted, the stops to come and
// you, framed on the whole trip. `whole`: the galaxy itself, with the galaxy map open and nothing plotted. `frame: 'route'`: framed on the
// route ahead and you, not the way you've come; `frame: 'here'`: on you alone; `least`: the fewest light years it's framed on. The Galaxy
// Minimap's (6.0.3) also has `trip` (Spansh's whole trip, its neutron stars marked), `pins` (time capsules, plugins' marks, where the
// crew's orders point, your home when it isn't Sol, as the old minimap drew them) and `names: false` (no region names).
const STOP_R = 2.6, LEAST_LY = 2000, flat = (at) => [at[0], at[2]];
const OFFICER_INK = Object.fromEntries(Object.entries(OFFICER).map(([who, hex]) => [who, [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))]));
// Each pin's mark, outlined in black so it reads over the galaxy.
function pin(context, inks, {kind, officer, hollow}, [x, y]) {
  const path = {
    capsule: () => { context.moveTo(x - 3.2, y - 4); context.lineTo(x + 3.2, y - 4); context.lineTo(x - 3.2, y + 4); context.lineTo(x + 3.2, y + 4); context.closePath(); },
    mark: () => { context.moveTo(x, y - 4); context.lineTo(x + 4, y); context.lineTo(x, y + 4); context.lineTo(x - 4, y); context.closePath(); },
    home: () => { context.moveTo(x, y - 3.5); context.lineTo(x + 3, y); context.lineTo(x, y + 3.5); context.lineTo(x - 3, y); context.closePath(); },
    order: () => { context.moveTo(x, y + 4); context.lineTo(x, y - 6); context.lineTo(x + 6, y - 3.5); context.lineTo(x, y - 1); },
  }[kind];
  if (!path) return;
  const ink = kind === 'order' ? OFFICER_INK[officer] || inks.yellow : kind === 'mark' ? inks.accent : inks.yellow;
  context.lineJoin = 'round'; context.beginPath(); path(); context.strokeStyle = 'rgba(0, 0, 0, .8)'; context.lineWidth = 3; context.stroke(); context.strokeStyle = Flat.css(ink, 1); context.lineWidth = 1.3; context.stroke();
  if (kind === 'order' && !hollow) { context.beginPath(); context.moveTo(x, y - 6); context.lineTo(x + 6, y - 3.5); context.lineTo(x, y - 1); context.closePath(); context.fillStyle = Flat.css(ink, .85); context.fill(); }
}
function trek(s) {
  let names = [], read = null, said = '';
  const key = ({data}) => { if (data !== read) { read = data; said = JSON.stringify([data.trail, data.route, data.stops, data.here, data.whole, data.frame, data.least, data.trip, data.pins, data.names]); } return `${said}${Boolean(chart())}`; };
  s.sheet(key, (canvas, size, {data: {trail = [], route = null, stops = [], here = null, whole = false, frame = '', least = LEAST_LY, trip = null, pins = [], names: naming = true}}) => {
    const {across: W, down: H, ratio} = size, slim = H < 110, regions = chart(), ahead = stops.filter((one) => !one.done), next = ahead[0], last = ahead.at(-1);
    // Framed clear of the moment's name and the number. The galaxy's whole when there's no trip to frame.
    const box = slim ? {left: W * .34, right: W * .545, top: 13, bottom: H - 12} : {left: 30, right: W * .575, top: 52, bottom: H - 24}, wide = box.right - box.left, tall = box.bottom - box.top;
    const points = whole ? [] : frame === 'here' ? (here ? [flat(here)] : []) : [...(frame === 'route' ? [] : trail), ...(route?.points || []), ...(trip?.points || []), ...stops.map((one) => flat(one.at)), ...(here ? [flat(here)] : [])], found = Flat.around(points) || {centre: Flat.CORE, across: 0, down: 82000};
    const step = Math.max(found.across / wide, Math.max(found.down, least) / tall), left = found.centre.x - (box.left + wide / 2) * step, top = found.centre.z + (box.top + tall / 2) * step, view = {left, top, right: left + W * step, bottom: top - H * step, span: W * step, step};
    const hereId = here && regions ? regions.idAt(here[0], here[2]) : 0, spots = paintGalaxy(canvas, size, view, {regions, palette: s.palette, hereId});
    const context = canvas.getContext('2d'), inks = Flat.inks(s.palette), map = {context, view, width: W, height: H, inks}, at = (p) => Flat.place(view, p[0], p[1]), you = here ? at(flat(here)) : null, face = getComputedStyle(document.getElementById('hud') || document.body).fontFamily;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const sol = Flat.paintSol(map); if (step > 150) Flat.paintCore(map);
    Flat.paintTrail(map, trail); for (const one of pins) { const spot = at(one.at); if (Flat.inside(map, spot)) pin(context, inks, one, spot); }
    if (trip) Flat.paintTrip(map, trip, you); Flat.paintTrip(map, {points: ahead.map((one) => flat(one.at))}, you); Flat.paintRoute(map, route, you);
    // Each stop, small: behind you filled, to come hollow. The last has the trip's own diamond.
    for (const one of stops) if (one !== last) {
      const [x, y] = at(flat(one.at)), dot = (r) => { context.beginPath(); context.arc(x, y, r, 0, TAU); }; context.fillStyle = 'rgba(0, 0, 0, .8)'; dot(STOP_R + 1.6); context.fill(); dot(STOP_R);
      if (one.done) { context.fillStyle = Flat.css(inks.hud, .95); context.fill(); } else { context.strokeStyle = Flat.css(inks.accent, 1); context.lineWidth = 1.4; context.stroke(); }
    }
    if (!slim) Flat.paintScale(map, {font: `600 12px ${face}`, share: .12, x: 16, up: 12, words: (length) => `${num(length)} ly`});
    const on = Flat.paintYou(map, you);
    // Named: the next stop, the last, and Sol. Then the regions, where there's room clear of all that and of the number, yours first.
    names = []; if (!slim) {
      context.font = `600 12.5px ${face}`; const half = (words) => context.measureText(words).width / 2 + 3, taken = [[0, 0, 128, 40], [0, H - 34, 106, H], [W * .56, H * .52, W, H]], clear = (x, y, words) => { const w = half(words), mine = [x - w, y - 8, x + w, y + 8]; return x - w > 10 && x + w < W * .62 && y > 44 && y < H - 14 && !taken.some((one) => mine[0] < one[2] && mine[2] > one[0] && mine[1] < one[3] && mine[3] > one[1]) && (taken.push(mine), true); };
      const put = ([x, y], text, tone) => names.push({at: {project: () => ({x: x / W * 2 - 1, y: 1 - y / H * 2})}, text, tone, rank: names.length}), close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 14, marks = stops.map((one) => at(flat(one.at)));
      // Nothing's written over the way you've flown, the way to come or you.
      const run = (line) => line.forEach((p, i) => { const q = line[i - 1] || p, n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 10) || 1; for (let k = 1; k <= n; k++) { const x = q[0] + (p[0] - q[0]) * k / n, y = q[1] + (p[1] - q[1]) * k / n; taken.push([x - 4, y - 4, x + 4, y + 4]); } });
      run(trail.map(at)); run([...(you ? [you] : []), ...ahead.map((one) => at(flat(one.at)))]); run((route?.points || []).map(at)); if (you) taken.push([you[0] - 13, you[1] - 13, you[0] + 13, you[1] + 13]);
      // Beside its mark: above, below, then to either side.
      const beside = ([x, y], text, tone) => { const w = half(text) + 8; for (const [dx, dy] of [[0, -15], [0, 15], [w, 0], [-w, 0], [w, -10], [-w, -10], [w, 10], [-w, 10], [w + 8, 0], [-w - 8, 0], [0, -26], [0, 26]]) if (clear(x + dx, y + dy, text)) { put([x + dx, y + dy], text, tone); return; } };
      if (next) beside(at(flat(next.at)), next.name, 'state'); if (last && last !== next) beside(at(flat(last.at)), last.name, 'text'); if (sol && !marks.some((one) => close(one, sol))) beside(sol, 'Sol', 'yellow');
      const around = (spot) => { for (const [dx, dy] of [[0, 0], [0, -18], [0, 18], [-30, 0], [30, 0], [-30, -18], [30, -18], [-30, 18], [30, 18], [0, -36], [0, 36]]) { const x = clamp(spot.x, box.left, box.right) + dx, y = clamp(spot.y, box.top, box.bottom) + dy; if (clear(x, y, spot.name)) return [x, y]; } return null; };
      for (const spot of naming ? [...spots.filter((one) => one.id === hereId), ...spots.filter((one) => one.id !== hereId && one.share > .03 && one.x < W * .6).slice(0, 5)] : []) { const spare = spot.name && around(spot); if (spare) put(spare, spot.name, spot.id === hereId ? 'orange' : 'region'); }
    }
    context.setTransform(1, 0, 0, 1, 0, 0); return on ? you : null;
  }, {quiet: [.5, .76]});
  s.labels = () => names;
}

// ---- Your power's space round you --------------------------------------------------------------------------------------------------------
// st.data.systems: the deck's power map, each where it lies from you in light years, yours and everyone else's. You're in the middle.
function power(s) {
  s.shot = {...SHOT, from: [.04, .42, 1]}; const g = new THREE.Group(); g.position.set(-2.95, -.05, 0); g.scale.setScalar(1.12); s.root.add(g); const LOW = -1.05, R = 2.2, held = s.state.data.systems || [], far = [...held.map(({at}) => Math.hypot(at[0], at[2]))].sort((a, b) => a - b), K = R / Math.max(20, far[Math.min(far.length - 1, Math.floor(far.length * .85))] || 20);
  const spots = held.map(({at, side}) => [at[0] * K, clamp(at[1] * K, -.75, 1), -at[2] * K, side === 'ours']).filter(([x, , z]) => Math.hypot(x, z) <= R * 1.02);
  const gems = (mine) => (kit) => spots.forEach(([x, y, z, own]) => { if (own !== mine) return; const q = .055; kit.on({kind: 'lit'}, () => { for (const [e, h] of [[[1, 0], [0, 1]], [[0, 1], [-1, 0]], [[-1, 0], [0, -1]], [[0, -1], [1, 0]]]) for (const up of [1, -1]) kit.triangle([x + e[0] * q, y, z + e[1] * q], [x, y + q * 1.3 * up, z], [x + h[0] * q, y, z + h[1] * q], [e[0] + h[0], up, e[1] + h[1]]); }); kit.line([[x, y, z], [x, LOW, z]], .34); });
  for (const mine of [true, false]) if (spots.some(([, , , own]) => own === mine)) s.kit(`power ${mine ? 'ours' : 'theirs'} ${s.state.data.form}`, gems(mine), {parent: g, outline: 0, wide: .7, tint: mine ? 'state' : 'red'});
  // Space held, as the overlapping rooms round each system.
  for (const [x, y, z, own] of spots.slice(0, 36)) s.mesh(new THREE.SphereGeometry(.4, 24, 16), 'shell', [x, y, z], [1, 1, 1], .5, g, {tint: own ? 'state' : 'red'});
  const you = new THREE.Vector3(0, 0, 0); s.line([[0, LOW, 0], [0, 0, 0]], 'white', .7, g); s.mesh(new THREE.OctahedronGeometry(.085, 0), 'lamp', [0, 0, 0], [1, 1.3, 1], 1, g, {tint: 'white'}); const ping = s.circle(1, [0, LOW, 0], 'white', .9, {parent: g, segments: 40});
  // How far along the job is, round the rim.
  const n = 120, rim = [2.42, 2.45, 2.48].map((r) => s.line(Array.from({length: n + 1}, (_, i) => { const a = Math.PI / 2 - i / n * TAU; return [Math.cos(a) * r, LOW, Math.sin(a) * r]; }), 'green', .95, g)); for (const [r, ink] of [[2.45, .4], [1.6, .2], [.8, .2]]) s.circle(r, [0, LOW, 0], 'state', ink, {parent: g, segments: 90});
  s.animations.push((st) => { const share = clamp(st.data.share ?? 0); for (const r of rim) { r.visible = share > 0; r.geometry.setDrawRange(0, Math.round(n * share) + 1); } const q = fract(st.clock * .6); ping.scale.setScalar(.06 + q * .3); ping.material.opacity = (1 - q) * s.opacity; g.rotation.y = Math.sin(st.clock * .16) * .3; });
  s.labels = () => [{at: g.localToWorld(you.clone().add(new THREE.Vector3(0, .26, 0))), text: 'You', tone: 'text'}];
}

// Built ahead, a piece at a time while nothing else is going on: your ship as soon as it's known, then what a trip needs.
const jobs = [], asked = new Set(); let working = 0;
export function ahead(name, build) { if (asked.has(name)) return; asked.add(name); jobs.push(build); if (working) return; const next = () => { const job = jobs.shift(); if (!job) { working = 0; return; } let said = ''; try { said = job(); } catch (error) { console.warn('Navigation HUD: a model couldn’t be built ahead:', error); } if (said === 'again') jobs.push(job); working = setTimeout(next, 160); }; working = setTimeout(next, 400); }
export function shipAhead(symbol) { if (symbol) ahead(`ship ${symbol}`, () => { const m = Ships.ship(symbol); if (!m) return Ships.coming(symbol) ? 'again' : ''; warm(`hull ${m.symbol}`, (kit) => Ships.hull(kit, m)); warm(`gear ${m.symbol}`, (kit) => Ships.gear(kit, m)); if (m.glow.length) warm(`glow ${m.symbol}`, (kit) => Ships.glow(kit, m)); return ''; }); }
// Bare ground, seas and bands are drawn three ways: one of each, so the first you find is there at once.
const WORLDS = [['mapping', {look: 'rock', name: 'ground', known: true}], ['next', {look: 'water', name: 'seas', known: true}], ['next', {look: 'gas1', name: 'bands', rings: ['icy'], known: true}]];
// The life on the worlds you may be going to next.
export function lifeAhead(names) { for (const name of names) { const life = lifeOf(name); if (life) ahead(life.key, () => { warm(life.key, life.build); return ''; }); } }
export function tripAhead(surface, palette, survey = false) { ahead('worlds', () => { worldsAhead(); return ''; }); for (const [key, world] of WORLDS) ahead(`world ${world.look}`, () => { surface?.ready({key, data: {world}}, palette); return ''; }); if (survey) return; for (const [name, build] of [['jump rings', F.rings], ['jump tunnel', F.rings], ['jump sparks', F.sparks], ['jump streaks', F.streaks], ['world 3', (kit) => F.globe(kit, {seed: 3})], ['suit artemis', Suits.build.artemis], ['coriolis', F.coriolis], ['rhino', MiningModels.rhino], ['rock 3 0.00', (kit) => MiningModels.rock(kit, 3, 0)], ['rock 4 0.00', (kit) => MiningModels.rock(kit, 4, 0)], ['rock 5 0.00', (kit) => MiningModels.rock(kit, 5, 0)]]) ahead(name, () => { warm(name, build); return ''; }); }

// An overlay's hologram, let go while it's away.
export function forget() { clearTimeout(working); working = 0; jobs.length = 0; asked.clear(); outlines.clear(); forgetBuilt(); }

Object.assign(STAGES, {...SURVEY, ...OWNED, cruise, jump, pulled, arrival, descent, glide, landed, port: concourse, rhino, rock, field, fight, docking, hangar, route, carrier, build, trade, trek, power});
export {fitted, floor, gliding, home, marker, over, pacer, ridden, settling, turned, turning, walker};
