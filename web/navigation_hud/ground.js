// The ground round you in the Rhino, as a hologram (6.0.1): the Rhino Map overlay's and the deck's Rhino page's. st.data is the
// app's own map model as ground-words.js sorts it, plus `view` (tilted or above), `across` (the picture's width in pixels), `half`
// (metres from its middle to its side), `look` (its middle, where that isn't you) and `calm` (nothing glides).
import {THREE, Ships, Suits, M, STAGES, clamp, lerp, smooth, TAU} from './scene-three.js';
import {VIEW, RATIO} from './kit-three.js';
import {LOOKS, lookOf} from '../assets/holo/world-looks.js';
import {oreTint} from '../assets/holo/ground-words.js';

export const SIDE = 5;                  // scene units from the middle of the picture to its side: `half` metres
const RIGS = 6, RIG = .60, CAR = 1.02, CRUMBS = 10, NONE = [], UP = new THREE.Vector3(0, 1, 0);
// Looked down on from a little behind, so there's more of what's ahead; or from straight above.
export const shotOf = (view) => view === 'above' ? {at: [0, 0, 0], from: [0, 1, .0006], width: SIDE * 2, height: 2, fov: 26} : {at: [0, 0, -.5], from: [0, .75, .66], width: SIDE * 2 * .94, height: 2, fov: 30};

// ---- The ground ------------------------------------------------------------------------------------------------------------
// One flat sheet: the app is never told how high the land is, so it doesn't pretend to know. Everything on it is in metres, and
// stays with the world as you drive: the stone and its grid, where the survey has been, where another rig can't go, the way to
// what's next.
const GROUND_VS = 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const GROUND_FS = `
precision highp float;
varying vec2 vAt;
uniform float uOpacity, uClock, uTurn, uUnit, uBit, uStep, uRing, uSpacing, uZone, uLit, uHas, uEdge, uWay, uStop, uTight;
uniform int uSix;
uniform vec2 uMe, uMid, uSurvey, uTo, uSize;
uniform vec3 uTint, uStone, uPale, uBad, uInk, uDeep;
uniform vec3 uRigs[${RIGS}];
uniform sampler2D uCover;
float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
float bowl(vec2 p) {
  vec2 i = floor(p), f = fract(p); float h = 0.;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
    vec2 o = vec2(float(x), float(y)), c = i + o; if (hash(c + 3.7) < .62) continue;
    vec2 at = o + .2 + .6 * vec2(hash(c + 11.), hash(c + 23.)) - f; float r = .16 + .3 * hash(c + 41.), d = length(at) / r;
    h += d < 1. ? -.34 * (1. - d * d) * r * 2. : .16 * r * 2. * exp(-(d - 1.) * 5.);
  }
  return h;
}
float land(vec2 p) { float a = noise(p), b = noise(p * 2.17 + 7.), c = noise(p * 4.9 + 19.), d = noise(p * 11.3 + 31.); return a * .42 + (1. - abs(b * 2. - 1.)) * .20 + c * .16 + d * .10 + bowl(p * .9) * .9; }
float line(float v, float w) { float d = abs(fract(v - .5) - .5) / max(fwidth(v), 1e-6); return 1. - smoothstep(w - .5, w + .5, d); }
float ring(float d, float r, float w) { return 1. - smoothstep(w - .5, w + .5, abs(d - r) / max(fwidth(d), 1e-6)); }
void main() {
  float c = cos(uTurn), s = sin(uTurn); vec2 r = vAt * uUnit, en = vec2(r.x * c - r.y * s, -r.x * s - r.y * c), w = uMid + en, own = en - uMe; float far = length(own);
  // The stone looks the same however far in you are: two sizes of it, one fading into the next.
  float zoom = log2(uBit / 6.), whole = floor(zoom), part = zoom - whole, k = exp2(whole) * 14.; vec2 e = vec2(.07 * k, 0.);
  // The land here and a step either way, in both sizes. Gone round as many times as it's told: written out, or with the number where
  // Windows can see it, its compiler takes half a second over this.
  vec3 fine = vec3(0.), broad = vec3(0.);
  for (int i = 0; i < uSix; i++) { int n = i % 3; vec2 q = w + (n == 1 ? e.xy : n == 2 ? e.yx : vec2(0.)); float one = land(q / (i < 3 ? k : k * 2.)); vec3 at = vec3(n == 0, n == 1, n == 2) * one; if (i < 3) fine += at; else broad += at; }
  vec3 high = mix(fine, broad, part); float h = high.x, hx = high.y, hy = high.z;
  float light = clamp(.5 + (h - hx) * 3.6 + (hy - h) * 2.8, 0., 1.), alpha = .94;
  vec3 col = uDeep * .9 + mix(uStone, uTint, .55) * (.020 + .150 * light * light + .020 * h);
  // The grid, and how far from you.
  col += uTint * (max(line(w.x / uStep, .5), line(w.y / uStep, .5)) * .050 + max(line(w.x / (uStep * 5.), .7), line(w.y / (uStep * 5.), .7)) * .055);
  float rings = 0.; for (int i = 1; i < 5; i++) rings = max(rings, ring(far, uRing * float(i), .55)); col += uTint * rings * .26;
  // The survey: ground it has been over is lit, the rest inside its edge is hatched.
  if (uLit > 0.) {
    float from = length(w - uSurvey), in_ = 1. - smoothstep(uEdge - fwidth(from), uEdge + fwidth(from), from), over = uHas > 0. ? texture2D(uCover, (w - uSurvey) / (2. * uEdge) + .5).r : 0.;
    float seen = smoothstep(.35, .65, over), lip = uHas > 0. ? 1. - smoothstep(.6, 1.8, abs(over - .5) / max(fwidth(over), 1e-5)) : 0., hatch = smoothstep(.62, .72, abs(fract((gl_FragCoord.x + gl_FragCoord.y) / (9. * uTight)) - .5) * 2.);
    col += uTint * in_ * seen * .17 * uLit; col = mix(col, uDeep, in_ * (1. - seen) * .38); col += uTint * in_ * (1. - seen) * hatch * .16; col += uTint * in_ * lip * .35;
    col += uPale * ring(from, uEdge, 1.1) * step(.38, fract(atan(w.y - uSurvey.y, w.x - uSurvey.x) * uEdge / (uBit * .42))) * .85;
  }
  // Where another rig can't go: one shape round them all, not a ring each.
  if (uSpacing > 0. && uZone > .002) {
    float near = 1e9; for (int i = 0; i < ${RIGS}; i++) if (uRigs[i].z > 0.) near = min(near, length(en - uRigs[i].xy));
    float in_ = 1. - smoothstep(uSpacing - fwidth(near), uSpacing + fwidth(near), near), hatch = smoothstep(.55, .8, abs(fract((gl_FragCoord.x - gl_FragCoord.y) / (7. * uTight)) - .5) * 2.);
    col = mix(col, uBad, in_ * (.08 + .13 * hatch) * uZone); col += uBad * ring(near, uSpacing, 1.1) * .9 * uZone;
  }
  // The way to what's next, arrows running along it.
  if (uWay > 0.) {
    float L = length(uTo); vec2 dir = uTo / max(L, 1e-3); float along = dot(own, dir), off = abs(own.x * dir.y - own.y * dir.x), wide = off / max(fwidth(off), 1e-6);
    float gate = smoothstep(uBit * .66, uBit * .86, along) * (1. - smoothstep(L - uStop - uBit * .1, L - uStop, along)), arrow = fract((along + off * 1.1) / (uBit * .62) - uClock * .9), shape = smoothstep(0., .12, arrow) * (1. - smoothstep(.34, .46, arrow));
    float strip = 1. - smoothstep(4.2 * uTight, 5.4 * uTight, wide), core = 1. - smoothstep(.4 * uTight, 1.5 * uTight, wide);
    col = mix(col, uDeep, gate * strip * .45); col = mix(col, uInk, gate * max(strip * shape * .95, core * .55)); alpha = max(alpha, gate * strip);
  }
  // Lit in the middle, and darker towards the frame.
  vec2 v = (gl_FragCoord.xy / uSize - vec2(.5, .46)) * vec2(1., uSize.y / uSize.x); col *= 1.12 - .62 * smoothstep(.16, .74, length(v)); col += uTint * .035 * exp(-dot(v, v) * 14.);
  gl_FragColor = vec4(col, alpha * uOpacity);
  #include <colorspace_fragment>
}`;

// The survey's coverage, unpacked from its bits: row 0 is its south edge.
function coverTexture(survey) {
  const n = Number(survey.grid) || 48, bits = String(survey.covered || ''), data = new Uint8Array(n * n);
  for (let i = 0; i < bits.length; i++) { const nibble = parseInt(bits[i], 16); if (nibble) for (let b = 0; b < 4; b++) if (nibble & 1 << b && i * 4 + b < n * n) data[i * 4 + b] = 255; }
  const map = new THREE.DataTexture(data, n, n, THREE.RedFormat); map.minFilter = map.magFilter = THREE.LinearFilter; map.unpackAlignment = 1; map.needsUpdate = true; return map;
}

// ---- Lines on the ground -----------------------------------------------------------------------------------------------------
// `worn` for your tracks: faint, and laid over themselves, so the more you've driven a way the clearer it is.
const TRACK_VS = `
attribute vec3 a; attribute vec3 b; attribute vec3 mark; uniform vec2 view; uniform float wide; varying float vInk, vOff;
void main() { mat4 k = projectionMatrix * viewMatrix * modelMatrix; vec4 A = k * vec4(a, 1.), B = k * vec4(b, 1.), c = mix(A, B, mark.x); vec2 d = (B.xy / B.w - A.xy / A.w) * view; d = length(d) > 0. ? normalize(d) : vec2(1., 0.);
  c.xy += vec2(-d.y, d.x) * mark.y * wide / view * c.w; vInk = mark.z; vOff = mark.y; gl_Position = c; }`;
const TRACK_FS = 'varying float vInk, vOff; uniform vec3 uTint; uniform float uOpacity; void main() { gl_FragColor = vec4(uTint, vInk * uOpacity * (1. - smoothstep(.45, 1., abs(vOff)))); }';
const CORNERS = [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]];
// Fixes are 30 m or so apart: a smooth way through them.
function eased(way) {
  if (way.length < 3) return way; const out = [way[0]];
  for (let i = 0; i < way.length - 1; i++) {
    const a = way[Math.max(0, i - 1)], b = way[i], c = way[i + 1], e = way[Math.min(way.length - 1, i + 2)], many = Math.hypot(c[0] - b[0], c[1] - b[1]) > 400 ? 1 : 6;
    for (let k = 1; k <= many; k++) { const t = k / many, f = (q) => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - e[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + e[q]) * t * t * t); out.push(many === 1 ? c : [f(0), f(1)]); }
  }
  return out;
}
function track(s, parent, {tint = 'white', alpha = .34, wide = 3.4, worn = false} = {}) {
  const material = s.track(new THREE.ShaderMaterial({vertexShader: TRACK_VS, fragmentShader: TRACK_FS, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: {uTint: {value: s.tone(tint)}, uOpacity: {value: 1}, view: VIEW, wide: {get value() { return wide * RATIO.value; }}}}), alpha); material.userData.holo = true;
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material); mesh.frustumCulled = false; mesh.renderOrder = 1; parent.add(mesh); s.geometries.push({dispose: () => mesh.geometry.dispose()}); let drawn = '', room = 0;
  return (way) => {
    const key = way.length > 1 ? `${way.length}|${way[0]}|${way.at(-1)}` : ''; mesh.visible = Boolean(key); if (key === drawn) return; drawn = key; if (!key) return;
    const points = worn ? eased(way) : way, n = points.length - 1;
    if (n > room) { room = Math.max(64, n * 2); mesh.geometry.dispose(); const g = mesh.geometry = new THREE.BufferGeometry(); for (const name of ['a', 'b', 'mark']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(room * 18), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('position', g.attributes.a); }
    const {a, b, mark} = mesh.geometry.attributes;
    for (let i = 0; i < n; i++) { const p = points[i], q = points[i + 1], ink = worn ? .35 + .65 * (i + 1) / n : 1; CORNERS.forEach(([end, side], k) => { const at = (i * 6 + k) * 3; a.array.set([p[0], 0, -p[1]], at); b.array.set([q[0], 0, -q[1]], at); mark.array.set([end, side, ink], at); }); }
    for (const one of [a, b, mark]) one.needsUpdate = true; mesh.geometry.setDrawRange(0, n * 6);
  };
}

// ---- What stands on it -----------------------------------------------------------------------------------------------------
// A rig: a glass drum on four legs with a mast through it. What's in the drum is how full it is.
function rigKit(kit) {
  const hoop = (r, y) => Array.from({length: 8}, (_, i) => { const a = (i + .5) / 8 * TAU; return [Math.cos(a) * r, y, Math.sin(a) * r]; }), up = M.rx(-Math.PI / 2);
  for (let i = 0; i < 4; i++) kit.on({m: M.ry(i * TAU / 4 + TAU / 8)}, () => { kit.on({tone: .62}, () => kit.tube([[.24, .5, 0], [.46, .3, 0], [.52, .05, 0]], .035, {sides: 6})); kit.on({m: M.move(.53, .03, 0), tone: .8}, () => kit.box(.2, .06, .2, {bevel: .012})); });
  kit.on({m: M.chain(M.move(0, .34, 0), up), tone: .7}, () => kit.round(.36, .1, {sides: 8, bevel: .03})); kit.on({m: M.chain(M.move(0, 1.2, 0), up), tone: .8}, () => kit.round(.23, .07, {sides: 8, bevel: .02}));
  for (const [r, y] of [[.35, .4], [.35, 1.06], [.23, 1.2]]) kit.line(hoop(r, y), .95, true); hoop(.35, .4).forEach((p, i) => kit.line([p, hoop(.35, 1.06)[i], hoop(.23, 1.2)[i]], .75));
  kit.on({m: M.chain(M.move(0, 1.38, 0), up), tone: .62}, () => kit.round(.08, .34, {sides: 10, r2: .05, bevel: .015})); kit.on({m: M.move(0, 1.42, 0), tone: .9}, () => kit.box(.26, .045, .06, {bevel: .01}));
}
// Crystals, each [x, z, height, radius, lean, turn]: a deposit's, pushed up through the ground, and the few round a rig's feet.
const crystals = (list, sides, low, shoulder, tones) => (kit) => {
  for (const [x, z, h, r, lean, turn] of list) kit.on({m: M.chain(M.move(x, 0, z), M.ry(turn), M.rz(lean))}, () => {
    const hoop = (y) => Array.from({length: sides}, (_, i) => { const a = i / sides * TAU; return [Math.cos(a) * r, y, Math.sin(a) * r]; }), foot = hoop(low), top = hoop(h * shoulder), tip = [r * .2, h, 0], out = (p, q, y) => [(p[0] + q[0]) / 2, y, (p[2] + q[2]) / 2];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides; kit.on({tone: tones[i % 2]}, () => { const n = out(foot[i], foot[j], 0); kit.triangle(foot[i], foot[j], top[j], n); kit.triangle(foot[i], top[j], top[i], n); kit.triangle(top[i], top[j], tip, out(top[i], top[j], r * .7)); });
      kit.line([foot[i], top[i], tip], .85); if (sides > 5) kit.line([top[i], top[j]], .6);
    }
  });
};
const crystalKit = crystals([[0, 0, 1, .19, .08, .3], [.28, .1, .66, .14, -.36, .2], [-.24, .14, .56, .13, .42, .9], [.05, -.27, .5, .12, -.2, 1.6], [-.16, -.2, .34, .1, .3, 2.2]], 6, -.06, .74, [.95, .72]);
const bedKit = crystals([[.80, .30, .34, .10, .5], [.62, -.62, .25, .085, -.4], [-.12, .92, .30, .095, .3], [-.86, .22, .37, .105, -.5], [-.60, -.64, .27, .085, .45], [.14, -.92, .21, .075, .2], [.98, -.14, .18, .07, -.3], [-.46, .78, .18, .07, .5]].map((one, i) => [...one, i * 1.3]), 5, -.04, .7, [1, .75]);
// Your ship at the size of a fingernail: the same hull, its plates all one shade, and only the lines that make its shape.
const token = (ship) => (kit) => { Ships.hull(kit, ship); const t = kit.tri, l = kit.seg, kept = []; for (let i = 6; i < t.length; i += 9) if (t[i + 2] < .5) t[i] = .74 + t[i] * .22; for (let i = 0; i < l.length; i += 10) if (l[i + 8] > .9) for (let k = 0; k < 10; k++) kept.push(l[i + k]); kit.seg = kept; };
// A ship there's no drawing of yet.
const arrowKit = (kit) => kit.on({m: M.move(0, .3, 0)}, () => kit.on({m: M.rx(Math.PI / 2), tone: .8}, () => kit.cut([[0, 1], [.62, -.8], [0, -.46], [-.62, -.8]], .22, {bevel: .06, ink: 1})));

// A ring on the ground round something: how far along it is, or where it is.
const DIAL_FS = `
varying vec2 vAt; uniform float uOpacity, uFill, uFaint, uDash, uClock, uIn; uniform vec3 uTint, uRest;
void main() { float r = length(vAt), a = fract(atan(vAt.x, -vAt.y) / 6.2831853 + 1.), w = fwidth(r); float band = smoothstep(uIn - w, uIn, r) * (1. - smoothstep(1. - w, 1., r)), on = uFill >= 1. ? 1. : 1. - smoothstep(uFill - .002, uFill + .002, a);
  if (uDash > 0.) band *= step(.5, fract(a * uDash - uClock * .2)); float disc = (1. - smoothstep(uIn - .02 - w, uIn, r)) * uFaint; gl_FragColor = vec4(mix(uRest, uTint, max(on, step(r, uIn))), (band * mix(.22, 1., on) + disc) * uOpacity);
  #include <colorspace_fragment>
}`;
function dial(s, parent, radius, {tint = 'state', faint = .1, dash = 0, inner = .86, alpha = 1} = {}) {
  const uniforms = {uIn: {value: inner}, uOpacity: {value: 1}, uFill: {value: 1}, uFaint: {value: faint}, uDash: {value: dash}, uClock: {value: 0}, uTint: {value: s.tone(tint)}, uRest: {value: s.tone('white')}};
  const material = s.track(new THREE.ShaderMaterial({uniforms, vertexShader: GROUND_VS, fragmentShader: DIAL_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide}), alpha); material.userData.holo = true;
  const geometry = new THREE.PlaneGeometry(2, 2); geometry.rotateX(-Math.PI / 2); s.geometries.push(geometry); const mesh = new THREE.Mesh(geometry, material); mesh.scale.setScalar(radius); mesh.position.y = .012; mesh.renderOrder = 1; parent.add(mesh); mesh.uniforms = uniforms; return mesh;
}
// A column of light over a place you're asked to go to.
function beam(s, parent, tint, tall = 2.6, wide = .34) {
  const geometry = new THREE.CylinderGeometry(wide, wide, tall, 20, 1, true), p = geometry.attributes.position, shade = new Float32Array(p.count * 4), tone = s.tone(tint);
  for (let i = 0; i < p.count; i++) shade.set([tone.r, tone.g, tone.b, p.getY(i) > 0 ? 0 : .55], i * 4); geometry.setAttribute('color', new THREE.BufferAttribute(shade, 4)); s.geometries.push(geometry);
  const mesh = new THREE.Mesh(geometry, s.track(new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false}), 1)); mesh.position.y = tall / 2; mesh.renderOrder = 4; parent.add(mesh);
}

const ease = (from, to, dt, t) => from + (to - from) * (1 - Math.exp(-dt / t)), swing = (from, to) => ((to - from + 540) % 360) - 180;
const closed = (way) => [...way, way[0]], hoop = (at, radius) => Array.from({length: 145}, (_, i) => { const a = i / 144 * TAU; return [at[0] + Math.sin(a) * radius, at[1] + Math.cos(a) * radius]; });
const waiting = (d) => (d.plan || NONE).filter((pin) => pin.n && !pin.filled);

STAGES.ground = function ground(s) {
  const first = s.state.data, above = first.view === 'above', size = above ? .92 : 1; s.shot = shotOf(first.view);
  const unit = {value: 30}, shrink = {value: 1}, me = [0, 0], mid = [0, 0], two = () => ({value: new THREE.Vector2()}), one = (value) => ({value}), cover = {key: '', map: null};
  const uniforms = {uSix: one(6), uOpacity: one(1), uClock: one(0), uTurn: one(0), uUnit: one(30), uBit: one(30), uStep: one(50), uRing: one(100), uSpacing: one(0), uZone: one(0), uLit: one(0), uHas: one(0), uEdge: one(1), uWay: one(0), uStop: one(0), uTight: RATIO, uMe: two(), uMid: two(), uSurvey: two(), uTo: two(), uSize: VIEW,
    uTint: one(s.tone('state')), uStone: one(new THREE.Color(LOOKS[lookOf(first.ground)]?.tint || LOOKS.rock.tint)), uPale: one(s.tone('white')), uBad: one(s.tone('gold')), uInk: one(s.tone('state')), uDeep: one(new THREE.Color(s.palette.bg || '#05080c')), uRigs: one(Array.from({length: RIGS}, () => new THREE.Vector3())), uCover: one(null)};
  // A pale theme lights the ground you've swept less, or the names on it would be lost.
  const pale = ((c) => .2126 * c.r + .7152 * c.g + .0722 * c.b)(uniforms.uTint.value), glow = clamp(1.75 - 1.5 * pale, .5, 1);
  const sheet = new THREE.PlaneGeometry(90, 90); sheet.rotateX(-Math.PI / 2); s.geometries.push(sheet, {dispose: () => cover.map?.dispose()});
  const stone = s.track(new THREE.ShaderMaterial({uniforms, vertexShader: GROUND_VS, fragmentShader: GROUND_FS, transparent: true, depthWrite: false}), 1); stone.userData.holo = true; const floor = new THREE.Mesh(sheet, stone); floor.frustumCulled = false; floor.renderOrder = -2; s.root.add(floor);
  // Everything with a place of its own hangs on `world`, in metres east (x) and south (z) of where the map's counted from.
  const world = new THREE.Group(); s.root.add(world); const stand = () => { const g = new THREE.Group(); world.add(g); return g; }, put = (g, at, scale = 1) => { g.position.set(at[0], 0, -at[1]); g.scale.setScalar(unit.value * shrink.value * scale); };

  // You, in whatever you're in.
  const you = new THREE.Group(), kind = {RHINO: 'rhino', SRV: 'scarab', 'ON FOOT': 'foot'}[first.vehicle] || 'ship', walker = kind === 'foot' ? s.kit('suit artemis', Suits.build.artemis, {parent: you, outline: .006, wide: .7}) : null; s.root.add(you); if (walker) { walker.scale.setScalar(.86); walker.rotation.y = Math.PI; }
  const car = walker ? null : s.craft(kind === 'ship' ? s.state.shipKey : kind, [0, kind === 'ship' ? .3 : .235 * CAR, 0], kind === 'ship' ? 1.9 : CAR, {yaw: Math.PI / 2}); if (car) you.add(car);
  const halo = dial(s, you, .74, {faint: .22, alpha: .32});
  // Rigs: the drum fills and the ring goes round as they do; the crystals at their feet are what they're working.
  const rigs = Array.from({length: RIGS}, () => {
    const g = stand(), bed = stand(), beds = new Map(), drum = (role, tint) => { const mesh = s.mesh(new THREE.CylinderGeometry(.31, .31, .66, 16), role, [0, .73, 0], [1, 1, 1], 1, g, {tint}); mesh.renderOrder = 1.9; return mesh; };
    const among = (name) => { if (name && !beds.has(name)) beds.set(name, s.kit('map bed', bedKit, {parent: bed, tint: oreTint(name), outline: .008, wide: .6})); for (const [key, k] of beds) k.visible = key === name; };
    return {g, bed, among, body: s.kit('map rig', rigKit, {parent: g, outline: .011, wide: .8}), load: drum('band', 'orange'), full: drum('lamp', 'green'), round: dial(s, g, .84, {tint: 'orange', faint: .05}), glow: s.glow([0, 1.6, 0], .8, 'green', .9, g)};
  });
  // Where the next one fits, and the rest of a traced plan.
  const outline = (alpha, radius, options) => { const g = stand(); return {g, body: s.kit('map rig', rigKit, {parent: g, outline: 0, only: 'lines', wide: .8, tint: 'green', alpha}), round: dial(s, g, radius, {tint: 'green', ...options})}; };
  const ghost = outline(.8, .86, {faint: .16, dash: 14}), pins = Array.from({length: RIGS}, () => outline(.55, .62, {faint: .12}));
  // Deposits, each made the first time it's seen; and where your drills refined something you haven't marked.
  const deposits = new Map(), deposit = (d) => {
    const key = `${d.id}|${d.commodity}|${d.depleted}|${d.due}`; if (!deposits.has(key)) { const g = stand(), tint = d.depleted ? s.palette.muted || '#85939d' : oreTint(d.commodity); deposits.set(key, {g, body: s.kit('map crystals', crystalKit, {parent: g, tint, outline: .011, wide: .8, dim: d.depleted ? .5 : 1}), round: dial(s, g, .72, {tint, faint: d.depleted ? .06 : .2}), due: d.due ? dial(s, g, 1, {tint: 'gold', faint: 0, dash: 10}) : null}); }
    return deposits.get(key);
  };
  const crumbs = Array.from({length: CRUMBS}, () => { const g = stand(), kinds = new Map(); return {g, of: (name) => { if (!kinds.has(name)) kinds.set(name, s.kit('map crystals', crystalKit, {parent: g, tint: oreTint(name), outline: .011, wide: .7, dim: .8})); for (const [key, k] of kinds) k.visible = key === name; }}; });
  // Your ship; and the survey's next stop, its middle, the compass target and the best patches.
  const hull = kind === 'ship' ? null : Ships.ship(s.state.shipKey), ship = stand(), craft = hull ? s.kit(`token ${hull.symbol}`, token(hull), {parent: ship, outline: .03, wide: .6}) : s.kit('map arrow', arrowKit, {tint: 'white', parent: ship, outline: .02, wide: .8}); if (hull) { const long = Math.max(...hull.half); craft.scale.setScalar(1 / long); craft.position.y = -Ships.floor(hull) / long + .05; }
  const berth = dial(s, ship, 1.16, {tint: 'white', faint: .07, inner: .955}), stop = stand(), stopRound = dial(s, stop, .62, {faint: .2, dash: 8}), middle = stand(), goal = stand(); beam(s, stop, 'state'); beam(s, goal, 'green'); dial(s, middle, .34, {faint: .5, inner: .7}); dial(s, goal, .62, {tint: 'green', faint: .2, dash: 8});
  const picked = stand(); dial(s, picked, 1.02, {tint: 'white', faint: 0, inner: .93}); const patches = Array.from({length: 3}, () => { const g = stand(); return {g, round: dial(s, g, 1, {tint: 'gold', faint: .05, dash: 40, inner: .986}), reach: 1}; });
  // Your tracks; an edge you've traced and what's inside it, one you're tracing and the way back to where it began; your circle.
  const tracks = track(s, world, {worn: true}), edge = track(s, world, {tint: 'green', alpha: .85, wide: 3.2}), tracing = track(s, world, {tint: 'gold', alpha: .95, wide: 4.4}), closing = track(s, world, {tint: 'gold', alpha: .4, wide: 2.4}), circle = track(s, world, {tint: 'accent', alpha: .6, wide: 2.8});
  const field = new THREE.Mesh(new THREE.BufferGeometry(), s.track(new THREE.MeshBasicMaterial({color: s.tone('green'), transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false}), .11)); field.frustumCulled = false; field.renderOrder = -1; world.add(field); s.geometries.push({dispose: () => field.geometry.dispose()});
  let inside = ''; const fill = (way) => { const key = way.length > 2 ? `${way.length}|${way[0]}|${way[way.length >> 1]}` : ''; field.visible = Boolean(key); if (key === inside || !key) return; inside = key; field.geometry.dispose(); field.geometry = new THREE.ShapeGeometry(new THREE.Shape(way.map(([x, y]) => new THREE.Vector2(x, y)))); field.geometry.rotateX(-Math.PI / 2); };

  let at = null, before = null, look = null, heading = 0, nose = 0, half = 150, pace = 0, roll = 0, stride = 0, zone = 0, last = null;
  const off = (p) => [p[0] - mid[0], p[1] - mid[1]], here = (p) => Math.hypot(p[0] - me[0], p[1] - me[1]);
  s.animations.push((st) => {
    // The HUD's scan band would catch everything on a flat map at once.
    s.sweep.value = -99; for (const k of s.kits) k.sweep.value = -99;
    const d = st.data, real = last === null ? 0 : clamp(st.clock - last, 0, .12), dt = d.calm ? Infinity : real, spot = d.you?.at || [0, 0], want = Number(d.half) || 150, course = Number(d.you?.heading) || 0, face = d.up === 'north' ? 0 : course; last = st.clock;
    // It glides between readings, which come two to four times a second; `fresh`, it has been out of sight, and is there at once.
    if (!at || d.fresh || Math.hypot(spot[0] - at[0], spot[1] - at[1]) > want * 1.5) { at = [...spot]; before = [...spot]; half = want; heading = face; nose = course - face; }
    at = at.map((v, i) => ease(v, spot[i], dt, .42)); half = Math.exp(ease(Math.log(half), Math.log(want), dt, .55)); heading += swing(heading, face) * (1 - Math.exp(-dt / .3)); nose += swing(nose, course - face) * (1 - Math.exp(-dt / .3));
    if (real) { pace = ease(pace, Math.hypot(at[0] - before[0], at[1] - before[1]) / real, real, .3); before = [...at]; } me[0] = at[0]; me[1] = at[1];
    const aim = d.look || at; look = !look || !d.look || d.fresh || Math.hypot(aim[0] - look[0], aim[1] - look[1]) > want * 3 ? [...aim] : look.map((v, i) => ease(v, aim[i], dt, .12)); mid[0] = look[0]; mid[1] = look[1];
    // Things keep one size on the screen whatever the width of the picture, and get a little smaller as you see more ground.
    const across = Number(d.across) || 360, grow = Math.min(1, 460 / across), up = (across < 300 ? 1.3 : 1) * size * grow, k = clamp((320 / half) ** .36, .5, 1), u = half / SIDE, turn = heading * Math.PI / 180, set = (name, p) => uniforms[name].value.set(p[0], p[1]);
    unit.value = u; shrink.value = k * up; you.scale.setScalar(lerp(1, k, .55) * up); you.rotation.y = -nose * Math.PI / 180; you.position.set((me[0] - mid[0]) / u, 0, -(me[1] - mid[1]) / u).applyAxisAngle(UP, turn); world.scale.setScalar(1 / u); world.rotation.y = turn; world.position.set(-mid[0] / u, 0, mid[1] / u).applyAxisAngle(UP, turn);
    const wide = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000].find((m) => m / u >= 1.35 * grow) || 10000; st.ringStep = wide; uniforms.uClock.value = st.clock; uniforms.uTurn.value = turn; uniforms.uUnit.value = u; uniforms.uBit.value = u * grow; uniforms.uRing.value = wide; uniforms.uStep.value = wide / 5; set('uMid', mid); set('uMe', off(me));
    roll += real * Math.min(3.2, pace * .3); car?.userData.drive?.(roll); if (walker) { stride = ease(stride, pace > .4 ? 1 : 0, real, .2); walker.pose(Suits.pose(st.clock, {walking: stride > .5})); }

    const v = d.survey, lit = Boolean(v?.at && v.edge), begun = Boolean(v?.at && !v.edge), clear = (p, from, to) => smooth(from, to, here(p) / u / grow); uniforms.uLit.value = lit ? glow : 0;
    if (lit) { set('uSurvey', v.at); uniforms.uEdge.value = v.radius_m; const key = `${v.at}|${v.grid}|${String(v.covered || '').length}|${v.percent}|${v.swept}`; if (key !== cover.key) { cover.map?.dispose(); cover.map = v.covered ? coverTexture(v) : null; cover.key = key; } uniforms.uCover.value = cover.map; uniforms.uHas.value = Number(Boolean(cover.map)); }
    // The way goes to whatever the line says.
    const go = d.says?.go; uniforms.uWay.value = Number(Boolean(go && here(go.at) > u * 1.2 * grow)); if (go) { set('uTo', [go.at[0] - me[0], go.at[1] - me[1]]); uniforms.uStop.value = u * (go.kind === 'ship' ? .9 : .58) * shrink.value; uniforms.uInk.value = s.tone(go.tone || 'state'); }
    const mine = d.traced?.outline?.length > 2 ? d.traced.outline : NONE, round = d.circle ? hoop(d.circle.at, d.circle.radius_m) : begun && v.edge_ok ? hoop(v.at, Math.round(Math.hypot(me[0] - v.at[0], me[1] - v.at[1]) / u * 40) / 40 * u) : NONE;
    tracks(d.trail || NONE); edge(mine.length ? closed(mine) : NONE); fill(mine); tracing(d.tracing || NONE); closing(d.tracing?.length > 2 && d.you?.at ? [d.you.at, d.tracing[0]] : NONE); circle(round);

    // The spacing only while you're putting rigs down, and not where a plan says where they go.
    const placing = Boolean(d.placing && !d.traced), tight = placing && d.radar?.state === 'close'; zone = ease(zone, placing ? 1 : 0, dt, .3); uniforms.uZone.value = zone; uniforms.uSpacing.value = d.rigs?.length && d.rigs.length < RIGS ? Number(d.spacing_m) || 78 : 0; uniforms.uBad.value = s.tone(tight ? 'red' : 'gold'); halo.uniforms.uTint.value = s.tone(tight ? 'red' : d.placing && d.next_spot?.here ? 'green' : 'state');
    rigs.forEach((r, i) => {
      const rig = d.rigs?.[i], place = uniforms.uRigs.value[i]; r.g.visible = r.bed.visible = Boolean(rig); if (!rig) { place.z = 0; return; } place.set(...off(rig.at), 1);
      const f = clamp(rig.fill ?? 0), {ready} = rig, next = rig.slot === d.next_rig, seen = clear(rig.at, .25, .95), load = Math.max(.02, f); put(r.g, rig.at, RIG * (next ? 1.12 : 1)); r.g.rotation.y = -turn; put(r.bed, rig.at, RIG); r.among(rig.commodity || '');
      // On top of it, you're what's seen: it's only a shape under you.
      r.body.alpha.value *= lerp(.2, 1, seen); r.load.visible = !ready && f > .01 && seen > .6; r.full.visible = ready && seen > .6; r.load.scale.y = load; r.load.position.y = .4 + .33 * load; r.glow.visible = ready; r.glow.material.userData.alpha = .55 + .35 * Math.sin(st.clock * 4);
      r.round.uniforms.uFill.value = ready ? 1 : f; r.round.uniforms.uOpacity.value *= lerp(.75, 1, seen); r.round.uniforms.uTint.value = s.tone(ready ? 'green' : 'orange'); r.round.uniforms.uFaint.value = next ? .16 : .05; r.round.scale.setScalar(.84 * (1 + (next ? Math.sin(st.clock * 4) * .05 : 0)));
    });
    ghost.g.visible = Boolean(d.shows_spot && !d.next_spot.here); if (ghost.g.visible) { put(ghost.g, d.next_spot.at, RIG); ghost.round.uniforms.uClock.value = st.clock; ghost.body.alpha.value *= .6 + .4 * Math.sin(st.clock * 3); }
    const left = waiting(d); pins.forEach((p, i) => { const pin = left[i]; p.g.visible = Boolean(pin); if (pin) { put(p.g, pin.at, RIG * .8); p.round.uniforms.uTint.value = s.tone(pin.next ? 'state' : 'green'); } });
    const shown = new Set(); for (const ore of d.deposits || NONE) { const it = deposit(ore), worked = (d.rigs || NONE).some((rig) => Math.hypot(rig.at[0] - ore.at[0], rig.at[1] - ore.at[1]) <= 60); shown.add(it); it.worked = worked; it.g.visible = true; it.body.visible = !worked; if (worked) it.round.uniforms.uOpacity.value *= .45; put(it.g, ore.at, .62 + .03 * Math.min(6, ore.rigs || 0)); if (it.due) it.due.uniforms.uClock.value = st.clock; }
    for (const it of deposits.values()) if (!shown.has(it)) it.g.visible = false;
    crumbs.forEach((c, i) => { const found = d.refined?.[i]; c.g.visible = Boolean(found); if (found) { c.of(found.materials?.[0] || ''); put(c.g, found.at, .42); } });
    ship.visible = Boolean(d.ship?.at); if (ship.visible) { put(ship, d.ship.at, .74); ship.rotation.y = .6; const seen = clear(d.ship.at, .4, 1.5); craft.alpha.value *= lerp(.14, 1, seen); berth.uniforms.uOpacity.value *= lerp(.5, 1, seen); berth.uniforms.uTint.value = s.tone(go?.kind === 'ship' ? go.tone : 'white'); }
    middle.visible = begun; if (begun) put(middle, v.at); stop.visible = Boolean(v?.next?.at && go?.kind === 'sweep'); if (stop.visible) { put(stop, v.next.at); stopRound.uniforms.uClock.value = st.clock; } goal.visible = Boolean(d.target?.at); if (goal.visible) put(goal, d.target.at);
    picked.visible = Boolean(d.picked); if (d.picked) put(picked, d.picked.at, d.picked.kind === 'rig' ? RIG : .8);
    // With rigs down the work's where they are; the overlay shows the best patch only, the deck's page all of them.
    patches.forEach((p, i) => { const group = d.rigs?.length || i && !d.wide ? null : d.groups?.[i]; p.g.visible = Boolean(group); if (group) { p.reach = Math.max(1.2 * u, group.reach_m + 40); p.g.position.set(group.at[0], 0, -group.at[1]); p.g.scale.setScalar(p.reach); p.round.uniforms.uClock.value = st.clock * .2; } });
  });

  // Where the names go: each says where it stands, how far it reaches (in scene units: up, and round), and how much it matters.
  s.marks = (st) => {
    const d = st.data, list = [], tall = (h) => above ? 0 : h, add = (kind, thing, g, high, reach, rank) => list.push({kind, one: thing, foot: g.getWorldPosition(new THREE.Vector3()), high: tall(high) * shrink.value, reach: reach * shrink.value, rank}), go = d.says?.go?.kind;
    (d.rigs || NONE).forEach((rig, i) => rigs[i] && add('rig', rig, rigs[i].g, 1.6 * RIG, .84 * RIG, rig.slot === d.next_rig ? 0 : rig.ready ? 1 : 3));
    for (const ore of d.deposits || NONE) { const it = deposit(ore); add('deposit', ore, it.g, .72, it.due ? .68 : .5, it.worked ? 7 : ore.n === 1 ? 2 : 4 + (ore.n || 9) / 10); }
    (d.refined || NONE).slice(0, CRUMBS).forEach((found, i) => add('crumb', found, crumbs[i].g, .5, .34, 8 + i / 100)); waiting(d).forEach((pin, i) => pins[i] && add('pin', pin, pins[i].g, 1.3 * RIG, .5 * RIG, pin.next ? 1 : 6));
    if (ship.visible) add('ship', d.ship, ship, .4, .86, go === 'ship' ? 0 : 2); if (ghost.g.visible) add('spot', d.next_spot, ghost.g, 1.6 * RIG, .8 * RIG, go === 'spot' ? 0 : 5); if (stop.visible) add('sweep', d.survey.next, stop, 0, .62, 0); if (goal.visible) add('target', d.target, goal, 0, .62, 1);
    // (The middle of a survey goes unnamed with your ship standing on it.)
    if (middle.visible && !(d.ship?.at && Math.hypot(d.ship.at[0] - d.survey.at[0], d.ship.at[1] - d.survey.at[1]) < unit.value)) add('middle', d.survey, middle, 0, .34, 2);
    patches.forEach((p, i) => { if (!p.g.visible) return; add('patch', d.groups[i], p.g, 0, 0, 2.5 + i); const mark = list.at(-1); mark.foot.z += p.reach / unit.value; mark.reach = .1; });
    return list;
  };
  // For what's put round you: you, so far ahead of you, so far towards a place; and the place under a spot on the sheet.
  s.you = you; s.ahead = (m) => you.position.clone().add(new THREE.Vector3(0, 0, -m / unit.value));
  s.toward = (p, m) => { const x = p[0] - me[0], y = p[1] - me[1], n = Math.hypot(x, y) || 1; return new THREE.Vector3(x / n * m / unit.value, 0, -y / n * m / unit.value).applyAxisAngle(UP, world.rotation.y).add(you.position); };
  s.place = (v) => { const p = v.clone().applyAxisAngle(UP, -world.rotation.y).multiplyScalar(unit.value); return [mid[0] + p.x, mid[1] - p.z]; };
};
