// Our hologram models (web/assets/holo: ships, suits, the Rhino, rocks) as Three.js objects, drawn as Pocket Deck draws them:
// a bright outline, a solid lit in one colour, and panel lines a set width on the screen. A model's parts hang on bones.
import * as THREE from '../galactic_map/vendor/three.module.min.js';
import {Kit, M} from '../assets/holo/holo.js';
const BONES = 20;
const SOLID_VS = `
attribute vec3 part; uniform mat4 bones[${BONES}]; uniform float swell; varying vec3 vN, vW; varying float vTone, vKind;
void main() { mat4 b = modelMatrix * bones[int(part.y + .5)]; vec4 w = b * vec4(position, 1.); vN = mat3(b) * normal; w.xyz += normalize(vN) * swell; vW = w.xyz; vTone = part.x; vKind = part.z; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SOLID_FS = `
varying vec3 vN, vW; varying float vTone, vKind; uniform vec3 tint, deep, pale, warm, along; uniform float px, flatly, sweep, alpha, dim, cut;
void main() {
  if (vW.y > cut) discard;
  if (flatly > 0.) { gl_FragColor = vec4(tint * flatly, 1.) * .9 * alpha * dim; return; }
  int kind = int(vKind + .5); float tone = vTone; vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.) n = -n;
  float key = max(dot(n, normalize(vec3(-.55, .75, .7))), 0.), fill = max(dot(n, normalize(vec3(.9, .1, .25))), 0.), rim = pow(1. - max(dot(n, v), 0.), 2.6);
  float gloss = pow(max(dot(reflect(-v, n), normalize(vec3(-.5, .8, .6))), 0.), 22.);
  vec3 c = mix(deep, tint, (.08 + .74 * key + .16 * fill + .1 * n.y) * tone * tone * 1.15 + .05);
  c += tint * rim * (.28 + .3 * tone) + pale * gloss * .34 * tone;
  if (kind == 1) { vec3 r = reflect(-v, n); float sky = smoothstep(-.15, .9, r.y), band = smoothstep(.02, .06, r.y) * (1. - smoothstep(.16, .42, r.y)); c = mix(deep * .7, tint, .16 + .5 * sky) + pale * (band * .5 + gloss * .7) + tint * rim * .9; }
  if (kind == 2) c = mix(tint, pale, .55);
  if (kind == 3) c = mix(deep, warm, .35 + .7 * key) + warm * rim * .5;
  if (kind == 4) { vec3 stone = mix(deep, tint, (.06 + .66 * key + .14 * fill) * .62 + .04) + tint * rim * .34 + pale * gloss * .1; float w = fwidth(tone) + .004, ore = 1. - smoothstep(-w, w, tone), lip = 1. - smoothstep(w, w * 3. + .02, abs(tone)); c = mix(stone, mix(deep, warm, .3 + .8 * key) + pale * gloss * .5 + warm * rim * .6, ore) + warm * lip * .35; }
  float line = .91 + .09 * step(.5, fract(gl_FragCoord.y / px / 3.5)), lift = sweep > -90. ? exp(-pow((dot(vW, along) - sweep) * 1.6, 2.)) : 0.;
  c = c * line + tint * lift * .5; gl_FragColor = vec4(c * dim, 1.) * .97 * alpha; }`;
const LINE_VS = `
attribute vec3 a; attribute vec3 b; attribute vec4 mark; uniform float least, cut; uniform mat4 bones[${BONES}]; uniform vec2 view; uniform float wide; varying float ink;
void main() { mat4 k = projectionMatrix * viewMatrix * modelMatrix * bones[int(mark.w + .5)]; vec4 A = k * vec4(a, 1.), B = k * vec4(b, 1.), c = mix(A, B, mark.x);
  if ((modelMatrix * bones[int(mark.w + .5)] * vec4(mix(a, b, mark.x), 1.)).y > cut + .02) { gl_Position = vec4(2., 2., 2., 1.); ink = 0.; return; }
  vec2 d = (B.xy / B.w - A.xy / A.w) * view; d = length(d) > 0. ? normalize(d) : vec2(1., 0.); c.xy += vec2(-d.y, d.x) * mark.y * wide / view * c.w; c.z -= .0009 * c.w; ink = mark.z * smoothstep(least, least + .3, mark.z); gl_Position = ink < .02 ? vec4(2., 2., 2., 1.) : c; }`;
const LINE_FS = `varying float ink; uniform vec3 tint, pale; uniform float alpha, dim; void main() { gl_FragColor = vec4(mix(tint, pale, max(0., ink - .6) * .9) * dim, 1.) * min(1., ink) * alpha; }`;
const built = new Map();
function geometry(name, build) {
  if (built.has(name)) { const kept = built.get(name); built.delete(name); built.set(name, kept); return kept; }
  const kit = new Kit(); build(kit); const tri = new Float32Array(kit.tri), seg = new Float32Array(kit.seg), solid = new THREE.BufferGeometry(), lines = new THREE.BufferGeometry();
  const t = new THREE.InterleavedBuffer(tri, 9), l = new THREE.InterleavedBuffer(seg, 10);
  solid.setAttribute('position', new THREE.InterleavedBufferAttribute(t, 3, 0)); solid.setAttribute('normal', new THREE.InterleavedBufferAttribute(t, 3, 3)); solid.setAttribute('part', new THREE.InterleavedBufferAttribute(t, 3, 6));
  lines.setAttribute('position', new THREE.InterleavedBufferAttribute(l, 3, 0)); lines.setAttribute('a', new THREE.InterleavedBufferAttribute(l, 3, 0)); lines.setAttribute('b', new THREE.InterleavedBufferAttribute(l, 3, 3)); lines.setAttribute('mark', new THREE.InterleavedBufferAttribute(l, 4, 6));
  const made = {solid: tri.length ? solid : null, lines: seg.length ? lines : null}; built.set(name, made); while (built.size > 60) { const [old, g] = built.entries().next().value; g.solid?.dispose(); g.lines?.dispose(); built.delete(old); } return made;
}
// A model's corners, or an even share of them: what it's fitted to a frame by.
export function cornersOf(name, build, most = 4000) { const {position} = geometry(name, build).solid.attributes, step = Math.max(1, Math.floor(position.count / most)), out = []; for (let i = 0; i < position.count; i += step) out.push([position.getX(i), position.getY(i), position.getZ(i)]); return out; }
// Built ahead of time, so nothing waits for it when it's wanted.
export const warm = (name, build) => { geometry(name, build); };
export function forgetBuilt() { for (const g of built.values()) { g.solid?.dispose(); g.lines?.dispose(); } built.clear(); }
// One set of colours, shared by a hologram's pieces.
export const paintOf = (tint, bg, text, warm) => { const t = new THREE.Vector3(...tint), b = new THREE.Vector3(...bg); return {tint: {value: t}, deep: {value: b.clone().lerp(t, .1)}, pale: {value: new THREE.Vector3(...text).lerp(new THREE.Vector3(1, 1, 1), .5)}, warm: {value: new THREE.Vector3(...warm)}}; };
export const VIEW = {value: new THREE.Vector2(1, 1)}, RATIO = {value: 1};
export class KitMesh extends THREE.Group {
  constructor(name, build, paint, {outline = .012, wide = 1, order = 2, only = '', least = 0} = {}) {
    super(); const g = geometry(name, build), bones = {value: Array.from({length: BONES}, () => new THREE.Matrix4())};
    this.bones = bones; this.alpha = {value: 1}; this.dim = {value: 1}; this.sweep = {value: -99}; this.along = {value: new THREE.Vector3(0, 1, 0)}; this.wide = {value: wide}; this.cut = {value: 99}; this.materials = [];
    const shared = {...paint, bones, alpha: this.alpha, dim: this.dim, cut: this.cut}, base = {transparent: true, premultipliedAlpha: true, fog: false};
    const add = (geo, material, rank) => { const mesh = new THREE.Mesh(geo, material); mesh.frustumCulled = false; mesh.renderOrder = order + rank; this.add(mesh); this.materials.push(material); return mesh; };
    if (g.solid && only !== 'lines') {
      const fill = {...shared, px: RATIO, sweep: this.sweep, along: this.along};
      if (outline) add(g.solid, new THREE.ShaderMaterial({...base, vertexShader: SOLID_VS, fragmentShader: SOLID_FS, side: THREE.BackSide, uniforms: {...fill, swell: {value: outline}, flatly: {value: .95}}}), 0);
      add(g.solid, new THREE.ShaderMaterial({...base, vertexShader: SOLID_VS, fragmentShader: SOLID_FS, side: THREE.DoubleSide, uniforms: {...fill, swell: {value: 0}, flatly: {value: 0}}}), .1);
    }
    if (g.lines && only !== 'solid') add(g.lines, new THREE.ShaderMaterial({...base, vertexShader: LINE_VS, fragmentShader: LINE_FS, depthWrite: false, side: THREE.DoubleSide, uniforms: {...shared, least: {value: least}, view: VIEW, wide: {get value() { return wide * RATIO.value; }}}}), .2);
  }
  pose(list) { list.forEach((m, i) => i < BONES && this.bones.value[i].fromArray(m)); for (let i = list.length; i < BONES; i++) this.bones.value[i].fromArray(list[0]); }
  dispose() { this.materials.forEach((m) => m.dispose()); }
}
export {M};
