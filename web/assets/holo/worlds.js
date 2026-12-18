// A world in a hologram, as its kind is (6.0.1; suns.js in navigation_hud does the same for the stars): craters on rock,
// cracks in ice, seas under cloud, a giant's bands, and rings where it has them. The kind, the rings, the air and the lava
// are what your scan found; the pattern on it is only there to look at. One you haven't scanned is an outline of its kind.
// `s` is the stage it goes on (navigation_hud/scene-three.js).
import * as THREE from '../../galactic_map/vendor/three.module.min.js';
import {LOOKS, airOf, ringOf, seedOf} from './world-looks.js';

// The noise and the craters come out of two small blocks of numbers made once, so the shaders stay short: written out in full
// they took Windows five seconds to compile.
const SIDE = 32, PITS = 64, CELLS = 4, dice = (n) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const block = (side, format, data) => { const t = new THREE.Data3DTexture(data, side, side, side); Object.assign(t, {format, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, unpackAlignment: 2, needsUpdate: true}); return t; };
let blocks = null;
function made() {
  if (blocks) return blocks; const half = THREE.DataUtils.toHalfFloat, grain = new Uint16Array(SIDE ** 3).map((_, i) => half(dice(i)));
  // Round bowls with a raised lip, one to a cell, some left out: how deep, and how high the lip.
  const spot = Array.from({length: CELLS ** 3}, (_, i) => ({at: [1, 2, 3].map((k) => (dice(i * 7 + k) - .5) * .5), r: .15 + .28 * dice(i * 7 + 4), there: dice(i * 7 + 5) < .62})), pits = new Uint16Array(PITS ** 3 * 2), k = CELLS / PITS; let o = 0;
  for (let z = 0; z < PITS; z++) for (let y = 0; y < PITS; y++) for (let x = 0; x < PITS; x++) {
    const p = [x * k, y * k, z * k], i = p.map(Math.floor); let bowl = 0, lip = 0;
    for (let c = 0; c < 8; c++) { const q = [i[0] + (c & 1), i[1] + (c >> 1 & 1), i[2] + (c >> 2 & 1)], one = spot[(q[0] % CELLS) + CELLS * ((q[1] % CELLS) + CELLS * (q[2] % CELLS))]; if (!one.there) continue; const dx = p[0] - q[0] - one.at[0], dy = p[1] - q[1] - one.at[1], dz = p[2] - q[2] - one.at[2], far = dx * dx + dy * dy + dz * dz; if (far > 3.6 * one.r * one.r) continue; const d = Math.sqrt(far) / one.r; if (d < 1) bowl -= (1 - d * d) * (one.r + .35); lip += Math.exp(-(((d - 1.06) * 5) ** 2)) * (one.r + .35); }
    pits[o++] = half(bowl); pits[o++] = half(lip);
  }
  blocks = {grain: {value: block(SIDE, THREE.RedFormat, grain)}, pits: {value: block(PITS, THREE.RGFormat, pits)}}; return blocks;
}
const NOISE = `uniform highp sampler3D grain, pits; float n(vec3 x) { vec3 i = floor(x), f = fract(x); return texture(grain, (i + f * f * (3. - 2. * f) + .5) / 32.).r; }
const mat3 TURN = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6); float fbm(vec3 p) { float s = n(p) * .533; p = TURN * p * 2.03 + 17.1; s += n(p) * .267; p = TURN * p * 2.03 + 17.1; s += n(p) * .133; p = TURN * p * 2.03 + 17.1; return s + n(p) * .067; }`;
// A renderer with a logarithmic depth buffer (the System Map's) needs depth written its way; anywhere else these are empty.
const DEPTH = '\n#include <common>\n#include <logdepthbuf_pars_vertex>\n', DEPTHED = '\n#include <logdepthbuf_vertex>\n';
const DEPTH_FRAG = '\n#include <logdepthbuf_pars_fragment>\n', DEPTHED_FRAG = '\n#include <logdepthbuf_fragment>\n';
// A scene that encodes its own output (the System Map's) is given linear colours; the HUD writes them as they're picked.
// (Its faintness too: blended in linear light, then brightened for the screen, a faint outline would glare.)
const OUT = '\n#ifdef HOLO_LINEAR\n gl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.), vec3(2.2)); gl_FragColor.a = pow(clamp(gl_FragColor.a, 0., 1.), 2.2);\n#endif\n';
const ROUND = `${DEPTH} varying vec3 vP, vN, vV, vW; varying mat3 vM; void main() { vP = normalize(position); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vM = mat3(modelMatrix); vN = normalize(vM * normal); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; ${DEPTHED} }`;
const LIGHT = 'uniform vec3 SUN; uniform float LIT;';
const SUN = [-.4725, .6443, .6014];
// One of these is what a world's made of: a giant, a wet one, or bare ground.
const GIANT = `void made(vec3 p, vec3 up, out vec3 col, out vec3 nb, out float gloss, out float glow) {   // bands that wander, finer ones in them, and a storm
  float stir = n(vec3(p.x * 2.1 + time * .012, p.y * 5.5, p.z * 2.1) + seed) - .5, curl = fbm(vec3(p.x * 5. - time * .02, p.y * 13., p.z * 5.) + seed) - .5, lat = p.y + stir * .05 + curl * .035;
  float wide = n(vec3(lat * 7.5, seed, 2.)) * .62 + n(vec3(lat * 17., seed + 4., 7.)) * .38, fine = n(vec3(p.x * 3. + time * .03, lat * 52., p.z * 3.)), b = clamp(.5 + (wide - .5) * 2.3 * bands + (fine - .5) * .34 * bands + curl * .35, 0., 1.);
  col = mix(mix(c0, c1, smoothstep(.12, .46, b)), c2, smoothstep(.5, .86, b)); col = mix(col, c1 * .8, smoothstep(.72, .98, abs(p.y)) * .7);
  float a = atan(p.x, p.z), far = abs(a - .35 + sin(time * .02) * .1); vec2 off = vec2(far * cos(p.y) / .34, (p.y + .34) / .125); float eye = length(off); col = mix(col, mix(c3, c2, smoothstep(.2, .75, eye) * .5), storm * smoothstep(1., .72, eye) * .85); col = mix(col, c2, storm * exp(-pow((eye - 1.04) * 7., 2.)) * .5); nb = up; gloss = 0.; glow = 0.; }`;
const CLOUDS = `if (cloud > 0.) { vec3 at = TURN * p, w = TURN * (p * vec3(1., 1.8, 1.)) + (vec3(n(at * 2.2 + time * .01), n(at * 2.2 + 11.), n(at * 2.2 + 31. - time * .01)) - .5) * .85; float sky = fbm(w * 2.4 + seed + vec3(time * .012, 0., 0.)), cover = smoothstep(1. - cloud * .78, 1.12 - cloud * .62, sky + .12); col = mix(col, c3, cover * .92); nb = normalize(mix(nb, up, cover * .8)); gloss *= 1. - cover; }`;
// How the ground leans, from how high it stands here and a step either way.
const STEP = `vec3 push = (vec3(n(p * 2.6 + seed), n(p * 2.6 + seed + 9.), n(p * 2.6 + seed + 23.)) - .5) * .34, q = p + push, tx = normalize(cross(p, vec3(.02, 1., .01))), ty = cross(p, tx); float e = clamp(length(fwidth(p)) * .55, .005, .03);`;
const WET = `float shores(vec3 p, vec3 push, out float rough) { rough = fbm(p * 8.5 + seed * 1.7); return fbm((p + push) * 2.1 + seed) + (rough - .5) * .16 - sea; }
float dryly(vec3 p, vec3 push) { float rough, shore = shores(p, push, rough); return smoothstep(-.012, .012, shore) * (max(shore, 0.) * 1.4 + rough * .12); }
void made(vec3 p, vec3 up, out vec3 col, out vec3 nb, out float gloss, out float glow) { ${STEP} float rough, shore = shores(p, push, rough), dry = smoothstep(-.012, .012, shore), hill = smoothstep(.0, .2, shore), belt = 1. - smoothstep(.1, .55, abs(abs(p.y) - .22) * 2.);
  vec3 water = mix(c0, mix(c0, c1, .35) * 1.35, smoothstep(-.16, 0., shore)), earthy = mix(c1, c2, clamp(hill * .9 + belt * .55 - .15, 0., 1.)); if (caps > 0. && sea > .7) earthy = mix(c2, vec3(.86, .82, .68), hill);
  col = mix(water, earthy * (.8 + rough * .4), dry); gloss = shine * (1. - dry); glow = 0.; float here = dryly(p, push), dx = dryly(normalize(p + tx * e), push) - here, dy = dryly(normalize(p + ty * e), push) - here; nb = normalize(vM * (p - relief * .35 / e * (tx * dx + ty * dy)));
  if (caps > 0.) { float ice = smoothstep(caps - .04, caps + .03, abs(p.y) + (rough - .5) * .2); col = mix(col, vec3(.95, .98, 1.), ice); gloss *= 1. - ice; } ${CLOUDS} }`;
const BARE = `float veins(vec3 q, float wide) { return 1. - smoothstep(0., wide, abs(n(q) - .5)); }
vec2 bowls(vec3 p) { return (texture(pits, (p * 2.1 + seed) / 4.).rg + texture(pits, (p * 4.4 + seed + 7.3) / 4.).rg * .62 + texture(pits, (p * 9.2 + seed + 14.6) / 4.).rg * .4) * craters; }
float ground(vec3 p, vec3 push, out vec3 marks, out float rough) { vec3 q = p + push; rough = fbm(p * 8.5 + seed * 1.7); marks = vec3(bowls(q * 1.05), veins(q * 3.4 + rough * 1.1 + seed, .03 + .03 * rough)); return fbm(q * 2.1 + seed) * .75 + rough * .3; }
float stands(vec3 p, vec3 push) { vec3 marks; float rough, high = ground(p, push, marks, rough); return high * .5 + marks.x * .16 + marks.y * .1 - marks.z * cracks * .06; }
void made(vec3 p, vec3 up, out vec3 col, out vec3 nb, out float gloss, out float glow) { ${STEP} vec3 marks; float rough, high = ground(p, push, marks, rough), small = veins(q * 8.5 + seed + rough, .05); gloss = shine; glow = 0.;
  col = mix(mix(c0, c1, smoothstep(.26, .52, high)), c2, smoothstep(.5, .78, high)); col *= 1. + marks.x * .42 + marks.y * .34; col = mix(col, c3, clamp(marks.z * cracks * .75 + small * cracks * .3, 0., 1.));
  if (frost > 0.) col = mix(col, c3, smoothstep(.5 - frost * .12, .62, fbm(q * 3.1 + seed + 31.)) * .85);
  if (lava > 0.) { float hot = veins(q * 2.9 + seed + 51. + rough * .8, .05 + .05 * rough) * smoothstep(.62, .4, high); glow = hot * lava * (.75 + .25 * sin(time * 1.3 + high * 20.)); col = mix(col, vec3(.1, .05, .04), hot * lava * .7); }
  float here = stands(p, push), dx = stands(normalize(p + tx * e), push) - here, dy = stands(normalize(p + ty * e), push) - here; nb = normalize(vM * (p - relief * .62 / e * (tx * dx + ty * dy))); }`;
const surface = (what, soft) => `${LIGHT} ${DEPTH_FRAG} varying vec3 vP, vN, vV, vW; varying mat3 vM; uniform vec3 c0, c1, c2, c3, air, tint, centre, ringUp; uniform vec2 ringAt; uniform float uOpacity, time, seed, size, relief, craters, cracks, frost, sea, cloud, caps, bands, storm, shine, lava, airy, solid, px; ${NOISE}
${what}
void main() { ${DEPTHED_FRAG}
  vec3 p = normalize(vP), up = normalize(vN), v = normalize(vV), nb = up, col = tint; float gloss = 0., glow = 0.; made(p, up, col, nb, gloss, glow);
  float key = dot(nb, SUN), lit = smoothstep(${soft}, 1., key) * LIT, face = max(dot(up, v), 0.), rim = pow(1. - face, 3.2), shade = 1.;
  if (ringAt.y > 0.) { vec3 d = (vW - centre) / size; float lean = dot(SUN, ringUp), t = -dot(d, ringUp) / lean; if (t > 0.) { float r = length(d + SUN * t), x = (r - ringAt.x) / (ringAt.y - ringAt.x); shade = 1. - .62 * smoothstep(0., .06, x) * smoothstep(1., .94, x) * (.55 + .45 * n(vec3(x * 22., seed, 1.))); } }
  col *= (.12 + 1.02 * lit * shade); col += vec3(1., .97, .9) * (pow(max(dot(reflect(-v, up), SUN), 0.), 26.) * gloss * .55 + pow(max(dot(reflect(-v, nb), SUN), 0.), 12.) * gloss * .22) * shade; col += mix(tint, air, airy) * rim * (.28 + .62 * smoothstep(-.5, .7, dot(up, SUN))) * mix(.75, 1.25, airy); col += vec3(1., .42, .12) * glow * 1.6;
  float line = .9 + .1 * step(.5, fract(gl_FragCoord.y / px / 3.5)); col *= line;
  // Not scanned yet: the edge of it and its lines of latitude, until the scan has passed.
  vec2 g = vec2(asin(clamp(p.y, -1., 1.)), atan(p.x, p.z)) / .5235988, w = fwidth(g); w.y = min(w.y, .3); vec2 near = abs(fract(g - .5) - .5) / max(w, .0001); float net = (1. - min(min(near.x, near.y + smoothstep(.93, 1., abs(p.y)) * 9.), 1.)), edge = pow(1. - face, 2.2), past = mix(-1.14, 1.14, solid), on = 1. - smoothstep(past - .02, past + .02, p.y), pass = solid > .002 && solid < .998 ? exp(-pow((p.y - past) * 24., 2.)) : 0.;
  vec3 ghost = mix(tint, vec3(1.), .25); float faint = clamp(edge * 1.1 + net * .42 + .05, 0., 1.) * line; gl_FragColor = mix(vec4(ghost, faint), vec4(col, 1.), on) + vec4(1., 1., 1., 1.) * pass * .7; gl_FragColor.a = min(1., gl_FragColor.a) * uOpacity; ${OUT} }`;
const SURFACES = {giant: surface(GIANT, '-.7'), wet: surface(WET, '-.35'), bare: surface(BARE, '-.35')};
const FACING = `${DEPTH} varying vec2 at; void main() { at = position.xy; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * c; ${DEPTHED} }`;
const HALO = `${DEPTH_FRAG} varying vec2 at; uniform vec3 air; uniform vec2 toward; uniform float uOpacity, thick; void main() { ${DEPTHED_FRAG} float r = length(at); if (r < .985) discard; float lit = .45 + .55 * dot(at / r, toward); gl_FragColor = vec4(air, exp(-(r - 1.) * 15. / thick) * .62 * max(.12, lit) * uOpacity); ${OUT} }`;
const RING = `${LIGHT} ${DEPTH_FRAG} varying vec3 vP, vN, vV, vW; uniform vec3 c0, c1, centre; uniform vec2 ringAt; uniform float uOpacity, seed, size, solid, px; ${NOISE}
void main() { ${DEPTHED_FRAG} vec3 d = (vW - centre) / size; float r = length(d), x = (r - ringAt.x) / (ringAt.y - ringAt.x), wide = n(vec3(x * 9., seed, 2.)), fine = n(vec3(x * 46., seed, 5.)), dust = wide * .6 + fine * .4, gap = smoothstep(.0, .022, abs(x - .66) - .012) * smoothstep(.0, .012, abs(x - .9) - .006), a = smoothstep(0., .03, x) * smoothstep(1., .97, x) * gap * (.3 + .75 * smoothstep(.22, .7, dust));
  float along = dot(d, SUN), off = length(d - SUN * along), dark = along < 0. ? smoothstep(.96, 1.04, off) : 1.; vec3 col = mix(c1, c0, smoothstep(.25, .75, dust)) * (.22 + .78 * dark) * (.9 + .1 * step(.5, fract(gl_FragCoord.y / px / 3.5)));
  float rims = max(1. - smoothstep(0., .03, x), smoothstep(.97, 1., x)); gl_FragColor = mix(vec4(c0, rims * .8 + .05), vec4(col, a * .9), solid); gl_FragColor.a *= uOpacity; ${OUT} }`;

const rgb = (hex) => new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) / 255));
// `what`: {look, name, rings: [kind...], air: "thin carbon dioxide", lava, known}. `r` is as big as it's drawn. Put what
// turns with it in `ground`, and set `solid.value` (0 an outline, 1 the world itself) to have the scan pass over it.
// 6.0.1, for the System Map: `sun.value` is the way to the star (the HUD's fixed one unless set), `lit.value` how much of it
// gets through, `toward.value` where on the screen the air's glow is brightest; `rings: [inner, outer]` in the world's own
// radii, `ringTilt` the ring plane's own lean, `linear` for a scene that encodes its own output.
export const worldsAhead = () => { made(); };
export function placed(s, what, at, r, {parent = s.root, lean = .2, spin = .05, ring = 1, rings = null, ringTilt = .3, linear = false} = {}) {
  const look = LOOKS[what.look] || LOOKS.rock, air = look.air || airOf(what.air), root = new THREE.Group(), ground = new THREE.Group(), seed = seedOf(what.name), solid = {value: what.known === false ? 0 : 1}; root.position.set(...at); root.scale.setScalar(r); root.rotation.z = lean; parent.add(root); root.add(ground);
  const centre = {value: new THREE.Vector3()}, size = {value: r}, ringUp = {value: new THREE.Vector3(0, 1, 0)}, ringAt = {value: new THREE.Vector2(0, 0)}, time = {value: 0}, px = s.px || {value: 1}, number = (v) => ({value: Number(v) || 0});
  const sun = {value: new THREE.Vector3(...SUN)}, lit = {value: 1}, toward = {value: new THREE.Vector2(-.55, .83)}, as = (more = {}) => linear ? {...more, defines: {HOLO_LINEAR: ''}} : more;
  const put = (geometry, vertexShader, fragmentShader, uniforms, host, order, more = {}) => { const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {uOpacity: {value: 1}, ...uniforms}, vertexShader, fragmentShader, ...more}), mesh = new THREE.Mesh(geometry, s.track(m, what.dim ?? 1)); m.userData.holo = true; s.geometries.push(geometry); mesh.renderOrder = order; host.add(mesh); return mesh; };
  let halo = null, band = null;
  if (air) { halo = put(new THREE.PlaneGeometry(3, 3), FACING, HALO, {air: {value: rgb(air)}, toward, thick: {value: look.air ? 1 : .45}}, root, -2, as({blending: THREE.AdditiveBlending})); s.animations.push(() => { halo.visible = solid.value > .5; }); }
  const surface = put(r > .8 ? new THREE.SphereGeometry(1, 72, 48) : new THREE.SphereGeometry(1, 40, 24), ROUND, SURFACES[look.bands ? 'giant' : look.sea ? 'wet' : 'bare'], {...made(), SUN: sun, LIT: lit, c0: {value: rgb(look.paint[0])}, c1: {value: rgb(look.paint[1])}, c2: {value: rgb(look.paint[2])}, c3: {value: rgb(look.paint[3])}, tint: {value: rgb(look.tint)}, air: {value: rgb(air || look.tint)}, airy: number(air ? look.air ? 1 : .6 : 0), centre, size, ringUp, ringAt, time, px, solid, seed: {value: seed}, lava: number(what.lava),
    relief: number(look.relief), craters: number(look.craters), cracks: number(look.cracks), frost: number(look.frost), sea: number(look.sea), cloud: number(look.cloud), caps: number(look.caps), bands: number(look.bands), storm: number(look.storm), shine: number(look.shine)}, ground, 0, as({depthWrite: true}));
  if (what.rings?.length) {
    const plane = new THREE.Group(), inner = rings ? rings[0] : 1.42, outer = rings ? rings[1] : 1.42 + .62 * ring, [pale, dark] = ringOf(what.rings[0]); ringAt.value.set(inner, outer); plane.rotation.set(-Math.PI / 2 + ringTilt, 0, 0); root.add(plane);
    band = put(new THREE.RingGeometry(inner, outer, 128, 1), ROUND, RING, {...made(), SUN: sun, LIT: lit, c0: {value: rgb(pale)}, c1: {value: rgb(dark)}, centre, size, ringAt, solid, px, seed: {value: seed}}, plane, 1, as({side: THREE.DoubleSide})); s.animations.push(() => { ringUp.value.set(0, 0, 1).transformDirection(plane.matrixWorld); });
  }
  s.animations.push((st) => { time.value = st.clock; ground.rotation.y = seed + st.clock * spin; root.updateWorldMatrix(true, false); centre.value.setFromMatrixPosition(root.matrixWorld); size.value = r * (parent === s.root ? 1 : root.matrixWorld.getMaxScaleOnAxis() / r); });
  return {root, ground, solid, look, surface, halo, band, sun, lit, toward};
}
