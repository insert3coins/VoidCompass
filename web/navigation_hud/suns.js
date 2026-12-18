// The stars in the Navigation HUD's hologram (6.0.1), each as its kind is: a burning surface with its corona; a neutron star
// or a white dwarf, small and fierce between its jets; a brown dwarf, banded and dim; a Wolf-Rayet throwing off shells; and
// a black hole, which is only the light of what's behind it, bent round the edge.
import {THREE, TAU, fract, ends} from './scene-three.js';

const NOISE = `float h(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;
const ROUND = `varying vec3 vP, vN, vV; varying vec2 vUv; void main() { vP = position; vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vN = mat3(modelMatrix) * normal; vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
// Always square on to you, whatever it's fixed to.
const FACING = `varying vec2 at; void main() { at = position.xy; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * c; }`;
const SURFACE = `varying vec3 vP, vN, vV; uniform vec3 tone; uniform float uOpacity, time, cool, hot; ${NOISE}
void main() { vec3 p = normalize(vP); float a = n(p * 5. + time * .06), b = n(p * 13. - time * .1 + a * 2.), c = n(p * 31. + time * .16), grain = a * .4 + b * .36 + c * .24, face = max(dot(normalize(vN), normalize(vV)), 0.), spot = smoothstep(.7, .8, n(p * 3.1 + 7.));
  vec3 low = tone * vec3(.95, .52, .24), high = mix(tone, vec3(1.), .75), col = mix(low, tone, smoothstep(.2, .52, grain)); col = mix(col, high, smoothstep(.44, .74, grain) * (.4 + .6 * face)); col = mix(col, low * .5, spot * .55); col *= .7 + .42 * pow(face, .6); col += mix(tone, low, .5) * pow(1. - face, 2.6) * 1.1;
  float bands = n(vec3(p.y * 8. + a * 1.5, p.x * 1.3 + time * .05, p.z * 1.3)), storm = n(p * 9. - time * .05); col = mix(col, mix(tone * .16, tone, smoothstep(.22, .78, bands * .75 + storm * .25)) * (.3 + .8 * pow(face, .7)), cool); gl_FragColor = vec4(mix(col, vec3(1.), hot * (.4 + .6 * face)), uOpacity); }`;
const CORONA = `varying vec2 at; uniform vec3 tone; uniform float uOpacity, time, glow; ${NOISE}
void main() { float r = length(at), a = atan(at.y, at.x); if (r < .97 || r > 2.2) discard; float t = (r - 1.) / 1.2, rays = n(vec3(cos(a) * 3.2, sin(a) * 3.2, time * .12)) * .6 + n(vec3(cos(a) * 11., sin(a) * 11., time * .2 + t)) * .4, light = pow(max(0., 1. - t), 3.4) * (.45 + .8 * rays) + pow(max(0., 1. - t * 5.), 2.) * .5; gl_FragColor = vec4(mix(tone * vec3(1., .62, .34), tone, .45), min(1., light * glow) * uOpacity); }`;
// Along a jet, out from the star: brightest down its middle, streaming, and gone by the end.
const JET = `varying vec3 vN, vV; varying vec2 vUv; uniform vec3 tone; uniform float uOpacity, time, pace; ${NOISE}
void main() { float face = abs(dot(normalize(vN), normalize(vV))), t = clamp(vUv.y, 0., 1.), round = vUv.x * 6.2832, flow = n(vec3(cos(round) * 1.7, sin(round) * 1.7, t * 8. - time * pace)), light = pow(face, 1.5) * pow(1. - t, 1.5) * (.3 + .95 * flow) + pow(max(0., 1. - t * 7.), 2.) * .55; gl_FragColor = vec4(mix(tone, vec3(1.), .25 + .6 * (1. - t)), min(1., light) * uOpacity); }`;
// The sky behind a black hole (the galaxy's band, and stars), each point of it seen where its light ends up: twice, once
// outside the ring and once inside it.
const BENT = `varying vec2 at; uniform vec3 tone; uniform float uOpacity, time; ${NOISE}
vec3 sky(vec2 p) { vec2 q = p + vec2(time * .045, time * .012), cell = floor(q * 4.5), f = fract(q * 4.5) - .5; float across = p.y * .95 - p.x * .3 + .22, band = exp(-across * across * 5.) * (.25 + .95 * n(vec3(q * 2.1, 1.))) * (.55 + .7 * n(vec3(q * 6.5, 4.)));
  float one = step(.8, h(vec3(cell, 3.))) * smoothstep(.17, 0., length(f - (vec2(h(vec3(cell, 5.)), h(vec3(cell, 9.))) - .5) * .5)); return mix(tone, vec3(1., .86, .66), .6) * band * .85 + vec3(.9, .95, 1.) * one; }
void main() { float rr = dot(at, at), r = sqrt(rr); if (r < .98 || r > 3.) discard; float lens = 1.85 / rr; vec3 c = sky(at * (1. - lens)) * clamp(1. / abs(1. - lens * lens), .6, 3.6) + mix(tone, vec3(1.), .75) * (exp(-pow((r - 1.02) * 30., 2.)) * .9 + exp(-pow((r - 1.36) * 9., 2.)) * .22);
  c *= smoothstep(3., 1.6, r); float light = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c / max(light, .001), min(1., light) * uOpacity); }`;

// What's different about each kind: how big beside an ordinary star, how white-hot, how banded (cool), its glow and loops.
const KIND = {
  neutron: {size: .2, hot: .9, glow: 1.6, loops: 0, jet: {long: 2.7, wide: .4, pace: 5, turn: .6, lean: .6}}, dwarf: {size: .36, hot: .7, glow: 1.3, loops: 0, jet: {long: 1.8, wide: .55, pace: 2.6, turn: .24, lean: .44}},
  l: {cool: .72, glow: .55, loops: 1}, t: {cool: .95, glow: .4, loops: 0}, y: {cool: 1, glow: .24, loops: 0}, carbon: {cool: .3, glow: .85, loops: 3}, wolf: {size: .78, hot: .45, glow: 2, shells: 4}, tauri: {glow: 1.35, loops: 9, high: 2.2},
};
// `at` in the scene, `r` as big as an ordinary star would be. Its tone and family are the star you're at or going to.
export function sun(s, at, r, {tone = s.state.targetTone, family = s.state.targetFamily} = {}) {
  const k = KIND[family] || {}, root = new THREE.Group(), time = {value: 0}, colour = new THREE.Vector3(...[1, 3, 5].map((i) => parseInt(String(tone || '#ffe9a0').slice(i, i + 2), 16) / 255)), size = r * (k.size || 1); root.position.set(...at); s.root.add(root);
  const lit = (geometry, vertexShader, fragmentShader, uniforms = {}, parent = root, more = {blending: THREE.AdditiveBlending}) => { const m = new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {tone: {value: colour}, uOpacity: {value: 1}, time, ...uniforms}, vertexShader, fragmentShader, ...more}), mesh = new THREE.Mesh(geometry, s.track(m, 1)); m.userData.holo = true; s.geometries.push(geometry); parent.add(mesh); return mesh; };
  s.animations.push((st) => { time.value = st.clock; });
  if (family === 'blackhole') {
    const R = r * .62, dark = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), s.track(new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, fog: false}), 1)), light = lit(new THREE.PlaneGeometry(6, 6), FACING, BENT); s.geometries.push(dark.geometry); dark.renderOrder = -2; light.renderOrder = -1; light.scale.setScalar(R); root.add(dark); return root;
  }
  const body = lit(new THREE.SphereGeometry(size, 72, 48), ROUND, SURFACE, {cool: {value: k.cool || 0}, hot: {value: k.hot || 0}}, root, {}), corona = lit(new THREE.PlaneGeometry(4.4, 4.4), FACING, CORONA, {glow: {value: k.glow || 1}}); corona.scale.setScalar(size); corona.renderOrder = -2; body.renderOrder = -1; s.animations.push((st) => { body.rotation.y = st.clock * (k.jet ? .4 : .03); });
  if (k.jet) {
    // Leaning, and swung round like a lighthouse's beam.
    const swing = new THREE.Group(), axis = new THREE.Group(), {long, wide, pace, turn, lean} = k.jet; axis.rotation.z = lean; swing.add(axis); root.add(swing);
    for (const side of [0, Math.PI]) { const jet = lit(new THREE.CylinderGeometry(r * wide, size * .3, r * long, 28, 6, true).translate(0, r * long / 2, 0), ROUND, JET, {pace: {value: pace}}, axis, {blending: THREE.AdditiveBlending, side: THREE.DoubleSide}); jet.rotation.z = side; s.line([[0, 0, 0], [0, (side ? -1 : 1) * r * long * .82, 0]], 'white', .42, axis); }
    s.animations.push((st) => { swing.rotation.y = .5 + st.clock * turn; });
  }
  // Loops of fire off the edge of one near enough to see them.
  const plate = new THREE.Group(); root.add(plate); plate.lookAt(new THREE.Vector3(...s.shot.from).normalize().multiplyScalar(14).add(new THREE.Vector3(...s.shot.at)));
  const count = r > 1.5 ? k.loops ?? 4 : 0, loops = Array.from({length: count}, (_, i) => { const a = .5 + i * (count > 4 ? TAU / count : 1.6), across = .09 + i % 2 * .05, tall = (.13 + (i * 7 % 3) * .05) * (k.high || 1); return s.line(Array.from({length: 25}, (_, j) => { const t = j / 24, b = a + (t - .5) * across * 3, rr = size * (1 + Math.sin(t * Math.PI) * tall); return [Math.cos(b) * rr, Math.sin(b) * rr, 0]; }), tone || 'gold', .8, plate); });
  const shells = Array.from({length: k.shells || 0}, () => s.circle(1, [0, 0, 0], tone || 'accent', .5, {tilt: 0, parent: plate, segments: 80}));
  s.animations.push((st) => { loops.forEach((l, i) => { l.material.opacity = (.25 + .55 * (Math.sin(st.clock * .5 + i * 1.9) * .5 + .5)) * s.opacity; }); shells.forEach((c, i) => { const q = fract(st.clock * .16 + i / shells.length); c.scale.setScalar(size * (1.05 + q * 1.25)); c.material.opacity = ends(q) * .5 * s.opacity; }); });
  return root;
}
