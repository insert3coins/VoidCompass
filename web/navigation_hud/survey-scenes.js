// The survey's holograms (the Survey overlay's, or the Navigation HUD's without that): the world you're asked about as itself, with the life on it standing up in its
// own colours. What's only likely is drawn in lines; what the probes or your sampler have named is solid. `st.data` is from
// survey-says.js: world {look, name, rings, air, lava, known} and life [{name, colour, sure, done}], the best first.
import {THREE, SHOT, brackets, clamp, fract, smooth, ends, hash, TAU} from './scene-three.js';
import {LOOKS} from '../assets/holo/world-looks.js';
import {colourOf} from '../assets/holo/life-colours.js';
import {lifeOf} from '../assets/holo/life-models.js';
import {cornersOf} from './kit-three.js';
import {placed} from '../assets/holo/worlds.js';
import {sun} from './suns.js';
import {floor, gliding, home, marker, over, pacer, ridden, settling, turned, turning, walker} from './moments.js';

// One whose colour isn't known is pale, like a world you haven't scanned: it never looks a colour it might not be.
const named = (one) => one.colour ? `${one.name} - ${one.colour}` : one.name, tintOf = (one) => colourOf(named(one)) || 'white';
// Seconds since this was first drawn: one scene follows another of its kind without the clock starting again.
const since = () => { let from = null; return (st) => { if (from === null || st.clock < from) from = st.clock; return st.clock - from; }; };
// A pop that goes a little too far and comes back.
const spring = (t) => t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
// How tall a model really is, and how wide: some kinds stand up and some lie flat.
const measured = new Map();
function sizeOf(life) { if (!measured.has(life.key)) { const at = cornersOf(life.key, life.build); measured.set(life.key, {high: Math.max(...at.map((p) => p[1])), wide: 2 * Math.max(...at.map((p) => Math.hypot(p[0], p[2])))}); } return measured.get(life.key); }
// One kind of life, about `size` tall, or `size` wide when it lies flat.
export function grown(s, one, parent, size, {sure = one.sure || one.done, alpha = 1, room = 99} = {}) {
  const life = lifeOf(named(one)), g = new THREE.Group(); parent.add(g); if (!life) { s.mesh(new THREE.OctahedronGeometry(size * .16, 0), 'lamp', [0, size * .3, 0], [1, 1.4, 1], 1, g, {tint: tintOf(one)}); return g; }
  const shape = {tint: tintOf(one), parent: g, least: .2}; if (sure) s.kit(life.key, life.build, {...shape, outline: .02, wide: .75, alpha}); else { s.kit(life.key, life.build, {...shape, only: 'solid', outline: 0, alpha: alpha * .24}); s.kit(life.key, life.build, {...shape, only: 'lines', wide: .85, alpha: Math.min(1, alpha * .95)}); }
  const {high, wide} = sizeOf(life), k = Math.min(size / Math.max(high, wide * .78), room / wide); g.scale.setScalar(k); g.userData.high = high * k; g.userData.wide = wide * k; return g;
}
// Where each stands: the best at the top, the rest leaning out either side of it.
const SPOTS = {1: [0], 2: [-15, 30], 3: [0, -40, 41], 4: [-17, 20, -55, 57], 5: [0, -33, 34, -66, 67]}, SIZES = [1, .78, .7, .62, .56];

// ---- A small world with its life standing on it ----------------------------------------------------------------------------
function little(s, {at = [-3.05, -1.95, 0], R = 2.1, tall = 1.75, pop = false} = {}) {
  const d = s.state.data, rock = new THREE.Group(); rock.position.set(...at); s.root.add(rock); const w = placed(s, d.world, [0, 0, 0], R, {parent: rock, spin: 0, lean: 0}), life = (d.life || []).slice(0, 5), spots = SPOTS[life.length] || [];
  const plants = life.map((one, i) => {
    const a = spots[i] * Math.PI / 180, tip = .4, up = new THREE.Vector3(Math.sin(a) * Math.cos(tip), Math.cos(a) * Math.cos(tip), Math.sin(tip)), seat = new THREE.Group(); seat.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up); rock.add(seat);
    const sure = one.sure || one.done, size = tall * SIZES[i], plant = grown(s, one, seat, size), across = plant.userData.wide || size; seat.position.copy(up).multiplyScalar(R * .995 - across ** 2 / R * .055); const foot = Math.max(.42 * size, (plant.userData.wide || size) * .5); for (const [k, ink] of [[1, .9], [1.14, .35]]) s.circle(foot * k, [0, .015, 0], tintOf(one), sure ? ink : ink * .55, {parent: seat, segments: 40, dashed: !sure}); plant.rotation.y = hash(i + 3) * 6; return {one, plant, seat, size, scale: plant.scale.x};
  });
  const t = since(); s.animations.push((st) => { const on = t(st); rock.rotation.z = Math.sin(st.clock * .31) * .03; rock.rotation.y = Math.sin(st.clock * .23) * .12; plants.forEach(({plant, scale, seat}, i) => { plant.rotation.y = hash(i + 3) * 6 + Math.sin(st.clock * .27 + i) * .25; if (pop) { const k = spring((on - .25 - i * .3) / .7); seat.visible = k > .01; plant.scale.setScalar(Math.max(.001, scale * k)); } }); });
  return {rock, w, plants, R, at};
}
// A world by itself, turning: whole, with its rings.
function whole(s, {at = [-3.05, -.3, 0], R = null, spin = .06} = {}) {
  const d = s.state.data, ringed = d.world.rings?.length, giant = LOOKS[d.world.look]?.bands, r = R ?? (ringed ? giant ? 1.45 : 1.3 : giant ? 2.05 : 1.85); return {...placed(s, d.world, at, r, {spin, lean: ringed ? .16 : .22}), at, R: r};
}
const far = (s) => { s.stars({count: 60}); sun(s, [1.6, .88, -15], .7); };
// The name over the one that pays best, once there's a best one.
const nameOver = (s, plants, words) => { s.labels = () => plants.length && words ? [{at: plants[0].seat.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, Math.max((plants[0].plant.userData.high || 1) * .92, (plants[0].plant.userData.wide || 1) * .2 + (plants[0].plant.userData.high || 0) * .5) + .3, 0)), text: words, tone: 'text'}] : []; };

// Where next: the world to go to, and what's there.
function next(s) {
  s.shot = {...SHOT, from: [.03, .1, 1]}; far(s); const d = s.state.data;
  if (!d.life?.length) { const w = whole(s, d.aimed && !d.world.rings?.length ? {R: 1.72} : {}); if (d.aimed) aimed(s, w.at, w.R, d.world.rings?.length ? 1.72 : 1); if (d.sites) sites(s, w); return; }
  const {plants, at, R} = little(s); if (d.aimed) aimed(s, [at[0], -.48, 0], 1.9); nameOver(s, plants, d.naming);
}
// The brackets the game puts round what you've targeted.
function aimed(s, at, R, wide = 1) { const lock = brackets(s, at, R * 2.55 * wide, R * 2.45, 'white', .9), t = since(); s.animations.push((st) => { const k = 1 + .5 * Math.exp(-t(st) * 5); lock.scale.setScalar(k); lock.position.set(at[0] * (1 - k), at[1] * (1 - k), 0); }); }
// Something somebody built, or left, down there: it's calling, and from where isn't known until you're closer.
function sites(s, w) { const waves = Array.from({length: 4}, () => s.circle(1, [w.at[0], w.at[1], -.4], 'accent', .9, {tilt: 0, segments: 72})); s.animations.push((st) => waves.forEach((c, i) => { const q = fract(st.clock * .22 + i / 4); c.scale.setScalar(w.R * (1.02 + q * .62)); c.material.opacity = (1 - q) ** 1.5 * .85 * s.opacity; })); }

// Scanning: the world you've just found, filling in as the scan passes over it, inside a dial of every one there is to find.
function found(s) {
  s.shot = {...SHOT, from: [.03, .1, 1]}; far(s); const d = s.state.data, at = [-3.05, -.22, 0], total = clamp(d.total || 0, 0, 60), ringed = d.world?.rings?.length, w = d.world ? whole(s, {at, R: ringed ? 1.12 : 1.5, spin: .1}) : null, dial = new THREE.Group(); dial.position.set(...at); s.root.add(dial);
  const t = since(), past = (st) => clamp((t(st) - .15) / 1.1, 0, 1), real = w?.solid.value; s.animations.push((st) => { const k = past(st); if (real) w.solid.value = k; });
  const step = TAU / Math.max(1, total), wide = Math.min(.16, step * .62); for (let i = 0; i < total; i++) { const a = Math.PI / 2 - (i + .5) * step, on = i < (d.scanned || 0), last = i === d.scanned - 1, points = (r) => [0, .5, 1].map((k) => { const b = a - wide / 2 + wide * k; return [Math.cos(b) * r, Math.sin(b) * r, 0]; }); for (const r of on ? [2.16, 2.2, 2.24] : [2.2]) s.line(points(r), last ? 'white' : 'state', on ? .95 : .3, dial); }
  if (!total) s.circle(2.2, [0, 0, 0], 'state', .5, {tilt: 0, dashed: true, parent: dial, segments: 72}); const sweep = s.circle(1, [0, 0, 0], 'white', .5, {segments: 72, parent: dial, tilt: -Math.PI / 2 + .1}), R = w?.R || 1.5;
  s.animations.push((st) => { const k = past(st), y = k < 1 ? -1 + 2 * k : Math.sin((fract(st.clock * .2) - .5) * Math.PI); sweep.position.y = y * R; sweep.scale.setScalar(Math.sqrt(Math.max(.02, 1 - y * y)) * R * 1.03); sweep.material.opacity = (k < 1 ? .9 : .4 * ends(fract(st.clock * .2))) * s.opacity; });
}

// ---- Mapping it ------------------------------------------------------------------------------------------------------------
// The net your probes leave: each lights what it can reach round where it came down.
const NET_VS = 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const NET_FS = `varying vec3 vP; uniform vec4 hits[8]; uniform vec3 tone, pale; uniform float uOpacity, whole; void main() { float on = whole, edge = 0.; vec3 p = normalize(vP); for (int i = 0; i < 8; i++) { if (hits[i].w <= 0.) continue; float d = acos(clamp(dot(p, hits[i].xyz), -1., 1.)); on = max(on, smoothstep(hits[i].w, hits[i].w - .05, d)); edge = max(edge, exp(-pow((d - hits[i].w) * 16., 2.)) * step(hits[i].w, 1.02)); } gl_FragColor = vec4(mix(tone, pale, edge), (on * .5 + edge * .8) * uOpacity); }`;
const LANDS = [[-.35, .55, .76], [.55, .3, .78], [-.6, -.25, .76], [.25, -.5, .83], [.1, .95, .3], [-.95, .2, .24]];
function net(s, parent, alpha = 1) {
  const wire = new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1.012, 6)), hits = {value: Array.from({length: 8}, () => new THREE.Vector4())}, whole_ = {value: 0}, v = (c) => new THREE.Vector3(c.r, c.g, c.b).addScalar(0), tone = s.tone('state'), m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: {hits, whole: whole_, uOpacity: {value: 1}, tone: {value: v(tone)}, pale: {value: new THREE.Vector3(1, 1, 1)}}, vertexShader: NET_VS, fragmentShader: NET_FS});
  m.userData.holo = true; s.geometries.push(wire); const lines = new THREE.LineSegments(wire, s.track(m, alpha)); lines.renderOrder = 1; parent.add(lines); return {hits: hits.value, whole: whole_, lines};
}
function mapping(s) {
  s.shot = {...SHOT, from: [.03, .12, 1]}; far(s); const w = whole(s, {spin: 0}), {at, R} = w, cover = net(s, w.root), EACH = .85, FLY = 1.15, ROUND = LANDS.length * EACH + 4;
  const probes = LANDS.map((n, i) => { const to = new THREE.Vector3(...n).normalize(), end = to.clone().multiplyScalar(R).add(new THREE.Vector3(...at)), from = new THREE.Vector3(1.6, -2.4, 4), mid = from.clone().lerp(end, .5).add(new THREE.Vector3(to.x * 1.3 + .5, 1.2 + to.y * .8, 1)), on = (t) => from.clone().multiplyScalar((1 - t) ** 2).addScaledVector(mid, 2 * t * (1 - t)).addScaledVector(end, t * t); const trail = s.line(Array.from({length: 22}, () => [0, 0, 0]), 'white', .7); trail.frustumCulled = false; return {to, on, trail, flash: s.glow(end.toArray(), .7, 'white', 0), i}; });
  s.animations.push((st) => { const t = st.clock % ROUND, inverse = w.root.quaternion.clone().invert(); probes.forEach(({to, on, trail, flash, i}) => { const go = (t - i * EACH) / FLY, since = t - i * EACH - FLY, v = trail.geometry.attributes.position, n = to.clone().applyQuaternion(inverse); trail.visible = go > 0 && go < 1.2; if (trail.visible) { for (let k = 0; k < 22; k++) v.setXYZ(k, ...on(clamp(go - (21 - k) * .012, 0, 1)).toArray()); v.needsUpdate = true; } flash.material.opacity = since > 0 && since < .6 ? (1 - since / .6) * .95 * s.opacity : 0; flash.scale.setScalar(.35 + Math.max(0, since) * 1.5); cover.hits[i].set(n.x, n.y, n.z, since > 0 ? .95 * smooth(0, 1.1, since) : 0); }); });
}
// Mapped: what was likely is certain, so it stands up solid.
function mapped(s) {
  s.shot = {...SHOT, from: [.03, .1, 1]}; far(s); const d = s.state.data;
  if (!d.life?.length) { const w = whole(s), cover = net(s, w.root, .8), t = since(); s.animations.push((st) => { cover.whole.value = 1 - .62 * smooth(.6, 2.2, t(st)); }); return; }
  const {rock, plants, R} = little(s, {pop: true}), hold = new THREE.Group(); hold.scale.setScalar(R); rock.add(hold); const cover = net(s, hold, .8), t = since(); s.animations.push((st) => { cover.whole.value = 1 - .7 * smooth(.6, 2.4, t(st)); }); nameOver(s, plants, d.naming);
}

// ---- On foot ------------------------------------------------------------------------------------------------------------------
// The plinth a specimen stands on: where you'd keep your distance to is the outer ring.
function plinth(s, at, R, tint) {
  const g = new THREE.Group(); g.position.set(...at); s.root.add(g); for (const [k, ink] of [[1, .95], [.94, .35], [.62, .3]]) s.circle(R * k, [0, 0, 0], tint, ink, {parent: g, segments: 72}); s.mesh(new THREE.CircleGeometry(R, 64), 'ground', [0, -.02, 0], [1, 1, 1], 2, g, {tint, side: THREE.DoubleSide}).rotation.x = -Math.PI / 2;
  const ticks = []; for (let i = 0; i < 48; i++) { const a = i * TAU / 48, k = i % 4 ? 1.04 : 1.08; ticks.push([Math.cos(a) * R * 1.015, 0, Math.sin(a) * R * 1.015], [Math.cos(a) * R * k, 0, Math.sin(a) * R * k]); } const dial = s.line(ticks, tint, .7, g, true); s.animations.push((st) => { dial.rotation.y = st.clock * .08; }); return g;
}
// From a craft, it's shown in that one's lamp instead.
const standing = (s, suit, at, scale, yaw) => { const pose = walker(s, suit, at, scale, yaw), dt = pacer(); s.animations.push((st) => pose(st.clock, false, dt(st))); };
// What to look for, as your suit would show it to you. Which species it is isn't certain until you've scanned one, so it's in
// lines, and the others it could be stand behind.
function search(s) {
  s.shot = {at: [0, .12, 0], from: [.02, .3, 1], width: 13.4, height: 5.4, fov: 24}; s.stars({count: 40, speed: .3}); const d = s.state.data, [best, ...others] = d.look || [], tint = tintOf(best || {}), ride = d.riding, at = [others.length ? ride ? -2.6 : -2.75 : ride ? -2.2 : -2.45, -1.95, 0], base = plinth(s, at, 1.75, tint); if (ride) { const pose = ridden(s, ride.type, [-5, -2.02, .9], [2.1, 1.3], -.45), dt = pacer(); s.animations.push((st) => pose(st, st.data.riding || ride, 0, dt(st))); } else standing(s, d.suit || 'artemis', [-5.35, -2.02, 1.1], 1.5, Math.PI - .75);
  const turn = new THREE.Group(); base.add(turn); if (best) grown(s, best, turn, others.length ? 2.8 : 3.05, {sure: best.sure, alpha: best.sure ? 1 : 1.5, room: 3.3}); others.slice(0, 2).forEach((one, i) => { const g = new THREE.Group(); g.position.set(2.4 + i * 1.05, .1 + i * .1, -1.1 - i * 2); base.add(g); const it = grown(s, one, g, 1.65 - i * .05, {sure: false, room: 1.6}); s.circle(Math.max(.55, (it.userData.wide || 1) * .5), [0, 0, 0], tintOf(one), .6, {parent: g, segments: 40, dashed: true}); s.animations.push((st) => { it.rotation.y = st.clock * .35 + i; }); });
  // The light it's shown in, from your wrist.
  const wrist = ride ? [-4.25, ride.up ? -.85 : -1.55, .9] : [-4.74, -.66, 1.1], beam = s.line(Array.from({length: 9}, (_, i) => { const a = Math.PI * (.62 + i * .095); return [wrist, [at[0] + Math.cos(a) * 1.75, at[1] + .02, Math.sin(a) * 1.75]]; }).flat(), tint, .4, s.root, true), lamp = s.glow(wrist, .5, tint, .9), sweep = s.circle(1.55, [0, 0, 0], 'white', .5, {parent: base, segments: 64}); s.animations.push((st) => { turn.rotation.y = .5 + st.clock * .35; beam.material.opacity = (.2 + .09 * Math.sin(st.clock * 5.2)) * s.opacity; lamp.scale.setScalar(.42 + .08 * Math.sin(st.clock * 7)); const q = fract(st.clock * .28); sweep.position.y = q * 3; sweep.material.opacity = ends(q) * .5 * s.opacity; });
}
// Logged: it stands complete, with its three samples round it.
function logged(s) {
  s.shot = {at: [0, .12, 0], from: [.02, .3, 1], width: 13.4, height: 5.4, fov: 24}; s.stars({count: 40, speed: .3}); const d = s.state.data, one = d.one || {}, tint = tintOf(one), at = [-2.95, -1.72, 0], base = plinth(s, at, 1.7, tint), turn = new THREE.Group(); base.add(turn); const it = grown(s, {...one, sure: true}, turn, 2.95, {room: 3.2}), big = it.scale.x;
  const taken = [0, 1, 2].map((i) => { const g = new THREE.Group(); base.add(g); for (const r of [2.2, 2.24, 2.28]) s.circle(r, [0, 0, 0], 'green', .95, {parent: g, segments: 40, arc: TAU / 3 - .16}); g.children.forEach((one) => { one.rotation.z = Math.PI / 2 + i * TAU / 3 + .08; }); const a = -Math.PI / 2 - (i + .5) * TAU / 3, gem = s.mesh(new THREE.OctahedronGeometry(.09, 0), 'lamp', [Math.cos(a) * 2.24, .16, Math.sin(a) * 2.24], [1, 1.3, 1], 1, g, {tint: 'green'}); void gem; return g; });
  const waves = [0, 1, 2].map(() => s.circle(1, [0, .02, 0], tint, .9, {parent: base, segments: 72})), motes = Array.from({length: 26}, (_, i) => ({a: hash(i) * TAU, r: .5 + hash(i + 9) * 1.3, v: .35 + hash(i + 4) * .5, o: hash(i + 2)})), dust = s.points(new Float32Array(motes.length * 3), {tint, size: .07, opacity: .95, parent: base}), p = dust.geometry.attributes.position;
  const t = since(); s.animations.push((st) => { const on = t(st); turn.rotation.y = .5 + st.clock * .4; it.scale.setScalar(Math.max(.001, big * spring(on / .8))); taken.forEach((g, i) => { const k = spring((on - .2 - i * .28) / .4); g.visible = k > .01; g.scale.setScalar(Math.max(.001, .82 + .18 * k)); }); waves.forEach((c, i) => { const q = fract(st.clock * .3 + i / 3); c.scale.setScalar(2.3 + q * 1.1); c.material.opacity = (1 - q) * (.25 + .7 * Math.exp(-on * .5)) * s.opacity; }); motes.forEach(({a, r, v, o}, i) => { const q = fract(o + st.clock * v * .4); p.setXYZ(i, Math.cos(a + q) * r, q * 3.1, Math.sin(a + q) * r); }); p.needsUpdate = true; });
}
// Sampling: a map you stand on, with each sample on it the plant you took it from, and the room it needs round it.
function foot(s) {
  s.shot = {at: [0, .35, 0], from: [.02, .62, 1], width: 13.2, height: 5.3, fov: 24}; const R = 2.85, d0 = s.state.data, plant = d0.plant, tint = plant ? tintOf(plant) : 'orange', disc = floor(s, [-3, -.7, 0], R), ride = d0.riding ? ridden(s, d0.riding.type, [-3, -.7, 0], [1.6, 1], Math.PI / 2 - .35) : null, walk = ride ? null : walker(s, d0.suit || 'artemis', [-3, -.7, 0], 1.36, Math.PI);
  const places = [0, 1].map((i) => { const g = new THREE.Group(); disc.add(g); const it = plant ? grown(s, {...plant, sure: true}, g, 1.15, {room: 1.35}) : marker(s, g, 'orange'), ring = s.circle(1, [0, .015, 0], tint, .85, {parent: g, segments: 72}), fill = s.mesh(new THREE.CircleGeometry(1, 48), 'ground', [0, .005, 0], [1, 1, 1], 2.2, g, {tint, side: THREE.DoubleSide}); fill.rotation.x = -Math.PI / 2; it.rotation.y = i * 2 + .6; return {g, ring, fill, top: (it.userData.high || 1.15) + .19}; });
  const ship = home(s, disc, .42, .26, d0.left), goal = marker(s, disc, 'green'), way = s.line(Array.from({length: 24}, () => [0, 0, 0]), 'green', .95, disc, true), w = way.geometry.attributes.position, tip = s.mesh(new THREE.ConeGeometry(.15, .42, 3), 'lamp', [0, .05, 0], [1, 1, .4], 1, disc, {tint: 'green'}); tip.rotation.order = 'YXZ';
  const dt = pacer(), at = gliding(), facing = turning(), reach = settling(.6); let before = null, going = 0, pace = 0; const ease = (from, to, step, t) => from + (to - from) * (1 - Math.exp(-step / t));
  s.animations.push((st) => {
    const d = st.data, step = dt(st), you = at(d.you, step) || [0, 0], h = facing(d.heading, step), off_ = (p) => p ? Math.hypot(p[0] - you[0], p[1] - you[1]) : 0, R_ = reach(clamp(d.samples?.length ? Math.max(d.colony * 1.25, off_(d.out) * 1.15, 150) : Math.max(120, Math.min(3000, off_(d.target || d.home) * 1.15) || 500), 100, 6000), step), k = R / R_;
    if (before && step) { const fast = Math.hypot(you[0] - before[0], you[1] - before[1]) / step; going = ease(going, fast > .35 ? 1 : 0, step, .25); pace = ease(pace, fast, step, .3); } before = [...you]; if (ride) ride(st, d.riding || d0.riding, pace, step); else walk(st.clock, going > .4, step); st.heading = h;
    places.forEach(({g, ring, fill}, i) => { const p = d.samples?.[i]; g.visible = Boolean(p); if (!p) return; const [x, z] = turned(p[0] - you[0], p[1] - you[1], h), off = Math.hypot(x, z) * k; g.position.set(x * k * Math.min(1, R * .98 / (off || 1)), 0, z * k * Math.min(1, R * .98 / (off || 1))); const r = Math.max(.01, (d.colony || 0) * k); ring.visible = fill.visible = r > .02 && off < R + r; ring.scale.setScalar(r); fill.scale.setScalar(r); });
    ship.visible = Boolean(d.home); if (d.home) { const [x, z] = turned(d.home[0] - you[0], d.home[1] - you[1], h), off = Math.hypot(x, z), kk = off * k > R * .96 ? R * .96 / off : k; ship.position.set(x * kk, 0, z * kk); ship.rotation.y = .6 + h * Math.PI / 180; }
    goal.visible = Boolean(d.target); if (d.target) { const [x, z] = turned(d.target[0] - you[0], d.target[1] - you[1], h), kk = Math.min(k, R * .97 / (Math.hypot(x, z) || 1)); goal.position.set(x * kk, 0, z * kk); }
    const out = d.out || d.target; way.visible = tip.visible = Boolean(out); if (out) { const [x, z] = turned(out[0] - you[0], out[1] - you[1], h), long = Math.max(.6, Math.min(R, Math.hypot(x, z) * k)), a0 = Math.atan2(z, x), ux = Math.cos(a0), uz = Math.sin(a0), from = .5; for (let i = 0; i < 12; i++) { const a = from + Math.max(0, long - from - .35) * fract(i / 12 + st.clock * .35), b = Math.max(a, Math.min(long - .3, a + (long - from) / 30)); w.setXYZ(i * 2, ux * a, .03, uz * a); w.setXYZ(i * 2 + 1, ux * b, .03, uz * b); } w.needsUpdate = true; tip.position.set(ux * (long - .12), .04, uz * (long - .12)); tip.rotation.set(-Math.PI / 2, Math.atan2(-ux, -uz), 0); }
  });
  s.labels = (st) => { const d = st.data; return [...places.map(({g, top}, i) => d.samples?.[i] && {at: over(g, top), text: `${i + 1}`, tone: 'text'}), d.target && {at: over(goal, 1.2), text: d.goal || '', tone: 'green', rank: 1}, d.home && {at: over(ship, .72), text: d.left || 'Ship', tone: 'text'}].filter(Boolean); };
}

// ---- The system ----------------------------------------------------------------------------------------------------------------
// Laid out from above: its star, and every world where it lies in order, as it is. One others have told of is an outline.
function orbits(s) {
  const worlds = (s.state.data.row?.worlds || []).filter((w) => w.k !== 'star').slice(0, 16), g = new THREE.Group(), SIZE = [0, .13, .17, .22, .33], k = worlds.length > 12 ? .72 : worlds.length > 9 ? .86 : 1; s.shot = {...SHOT, from: [.03, .44, 1]}; s.stars({count: 60}); g.position.set(-3.05, -.2, 0); s.root.add(g); sun(s, [-3.05, -.2, 0], .36);
  const spin = worlds.map((w, i) => {
    const r = .85 + (i + .6) * 2.8 / Math.max(3, worlds.length), size = (SIZE[w.s] || .1) * k, one = new THREE.Group(); s.circle(r, [0, 0, 0], 'state', w.seen === false ? .2 : .34, {parent: g, segments: 96, dashed: w.seen === false}); g.add(one); placed(s, {look: w.look, name: w.name, rings: w.rings, known: w.seen !== false}, [0, 0, 0], size, {parent: one, ring: .8});
    if (w.life) for (const x of [1.7, 1.9]) s.circle(size * x, [0, 0, 0], 'green', .95, {parent: one, segments: 32, tilt: -.5}); if (w.worth && !w.life) s.mesh(new THREE.OctahedronGeometry(.05, 0), 'lamp', [0, size + .14, 0], [1, 1.3, 1], 1, one, {tint: 'gold'}); if (w.on) brackets(s, [0, 0, 0], size * 2 + .3, size * 2 + .3, 'white', .95, one); return {one, r, a: hash(i + 4) * TAU, v: .2 / r ** 1.4, w, size};
  });
  if (!worlds.length) for (const r of [1.1, 1.9, 2.7]) s.circle(r, [-3.05, -.2, 0], 'state', .34, {dashed: true, segments: 72});
  s.animations.push((st) => spin.forEach(({one, r, a, v}) => { const t = a + st.clock * v; one.position.set(Math.cos(t) * r, 0, Math.sin(t) * r); }));
  s.labels = () => spin.filter(({w}) => w.name && (w.life || w.worth || w.on)).map(({one, w, size}) => ({at: one.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -size - .2, 0)), text: w.name, tone: w.on ? 'text' : w.life ? 'green' : 'text', rank: w.on ? 0 : w.life ? 1 : 2}));
}
// All done: everything the system gave you, together.
function done(s) {
  s.shot = {at: [0, .05, 0], from: [.02, .2, 1], width: 13.6, height: 5.5, fov: 24}; s.stars({count: 60}); const d = s.state.data, worlds = (d.worlds || []).slice(0, 7), life = (d.life || []).filter((one, i, all) => all.findIndex((two) => two.name === one.name) === i).slice(0, 5), mid = -3.05; sun(s, [mid, 1.35, -9], 1);
  const across = (n, i, wide) => n > 1 ? (i / (n - 1) - .5) * wide : 0, apart = Math.min(1.5, 6.4 / Math.max(1, worlds.length - 1)); worlds.forEach((w, i) => { const x = across(worlds.length, i, apart * (worlds.length - 1)), at = [mid + x, (life.length ? .72 : -.2) - (x / 3) ** 2 * .46, -1.6 - Math.abs(x) * .1], it = placed(s, w, at, apart * (w.rings?.length ? .27 : LOOKS[w.look]?.bands ? .46 : .41) * (life.length ? 1 : 1.2), {spin: .12, ring: .8}); s.animations.push((st) => { it.root.position.y = at[1] + Math.sin(st.clock * .7 + i) * .035; }); });
  const t = since(); if (!life.length) return; const arc = new THREE.Group(); arc.position.set(mid, -2.05, 0); s.root.add(arc); for (const [r, ink] of [[3.1, .9], [3.22, .3], [2.2, .25]]) s.circle(r, [0, 0, -1], 'state', ink, {parent: arc, segments: 96}); s.mesh(new THREE.CircleGeometry(3.1, 72), 'ground', [0, -.02, -1], [1, 1, 1], 1.8, arc, {side: THREE.DoubleSide}).rotation.x = -Math.PI / 2;
  const tall = life.length > 3 ? 1.5 : 1.85, order = life.length > 2 ? [2, 1, 3, 0, 4].filter((i) => i < life.length) : life.map((_, i) => i), seat = new Map(order.map((place, rank) => [rank, place])); life.forEach((one, i) => { const place = [...seat.values()].sort((a, b) => a - b).indexOf(seat.get(i)), x = across(life.length, place, Math.min(5.5, 1.9 * (life.length - 1))), g = new THREE.Group(); g.position.set(x, 0, .9 - (x / 3) ** 2 * 1.1); arc.add(g); const it = grown(s, {...one, sure: true}, g, tall * (i ? .88 : 1.08)), room = Math.min(1, 1.5 / (it.userData.wide || 1)), big = it.scale.x * room; s.circle(tall * .5, [0, .01, 0], tintOf(one), .8, {parent: g, segments: 40}); s.animations.push((st) => { it.rotation.y = i + st.clock * .25; it.scale.setScalar(Math.max(.001, big * spring((t(st) - .15 - i * .16) / .6))); }); });
}
export const SURVEY = {next, found, mapping, mapped, search, logged, foot, orbits, done};
