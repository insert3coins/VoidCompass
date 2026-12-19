// The Navigation HUD's stage (redrawn 6.0.1): Three.js, our own hologram models (web/assets/holo) and the pieces a scene is
// put together from. moments.js has the scenes. Everything's in the colour of the moment, drawn the way the cockpit draws
// its own holograms: shaded solids, bright edges and a scan band passing through them.
import * as THREE from '../galactic_map/vendor/three.module.min.js';
import * as Ships from '../assets/holo/ships.js';
import {Suits} from '../assets/holo/suits.js';
import {MiningModels} from '../assets/holo/mining-models.js';
import {CraftModels} from '../assets/holo/craft-models.js';
import {KitMesh, VIEW, RATIO, cornersOf, paintOf, M} from './kit-three.js';
export {THREE, Ships, Suits, MiningModels, CraftModels, M};

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// Fades in and out across one pass of 0..1.
const ends = (t) => Math.sin(Math.PI * clamp(t)) ** 2;
const hash = n => { const x = Math.sin(n * 91.731 + 17.17) * 43758.5453; return x - Math.floor(x); };
const color = (value, fallback = '#ff8a32') => new THREE.Color(/^#[\da-f]{6}$/i.test(value || '') ? value : fallback);
const WHITE = new THREE.Color(1, 1, 1);

// The frame a scene composes for, about 14 units across at its focus: what matters on the left, the right kept quiet for
// the number. The camera backs off until it fits.
const SHOT = {at: [0, 0, 0], from: [.06, .2, 1], width: 14, height: 5.6, fov: 24}, MIDDLE = -3.05;   // where that is, across

const HOLO_VERTEX = `
varying vec3 vNormal;
varying vec3 vView;
varying float vHeight;
#ifdef USE_COLOR
varying vec3 vTint;
#endif
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec4 view = viewMatrix * world;
  vNormal = normalize(normalMatrix * normal);
  vView = -view.xyz;
  vHeight = world.y;
  #ifdef USE_COLOR
  vTint = color;
  #endif
  gl_Position = projectionMatrix * view;
}`;

const HOLO_FRAGMENT = `
uniform vec3 uColor;
uniform vec3 uHot;
uniform float uOpacity;
uniform float uFill;
uniform float uRim;
uniform float uLamp;
uniform float uPower;
uniform float uShade;
uniform float uSweep;
varying vec3 vNormal;
varying vec3 vView;
varying float vHeight;
#ifdef USE_COLOR
varying vec3 vTint;
#endif
void main() {
  vec3 normal = normalize(vNormal);
  float facing = abs(dot(normal, normalize(vView)));
  float rim = pow(1.0 - facing, uPower);
  float light = mix(1.0, 0.38 + 0.62 * max(dot(normal, vec3(-0.42, 0.72, 0.55)), 0.0), uShade);
  float fill = uFill * light;
  #ifdef USE_COLOR
  fill *= vTint.r;
  #endif
  float band = exp(-pow((vHeight - uSweep) * 2.6, 2.0)) * 0.42;
  vec3 tone = uColor * (fill + rim * uRim + band * (0.35 + uFill)) + uHot * uLamp;
  float alpha = uOpacity * clamp(0.16 + fill * 0.95 + rim * uRim + band * 0.4 + uLamp, 0.0, 1.0);
  gl_FragColor = vec4(tone, alpha);
  #include <colorspace_fragment>
}`;

// How each kind of surface takes the projection: fill is the shaded body,
// rim the glow along its silhouette, lamp a hot emitter.
// A flat picture over the whole stage, pixel for pixel: the right of it kept quiet for the number, the scan band passing down it,
// and a ring that breathes out from where you are.
const SHEET_VERTEX = `
uniform float uFold;
varying vec2 vAt;
void main() { vAt = uv; gl_Position = vec4(position.x * 2.0, position.y * 2.0 * uFold, 0.0, 1.0); }`;
const SHEET_FRAGMENT = `
uniform sampler2D uMap;
uniform float uOpacity;
uniform float uClock;
uniform vec2 uSize;
uniform vec2 uHere;
uniform vec2 uQuiet;
uniform float uReach;
uniform vec3 uInk;
varying vec2 vAt;
void main() {
  vec4 map = texture2D(uMap, vAt);
  float quiet = mix(1.0, 0.16, smoothstep(uQuiet.x, uQuiet.y, vAt.x)), edge = smoothstep(0.0, 0.05, vAt.x) * smoothstep(0.0, 0.08, vAt.y) * smoothstep(1.0, 0.9, vAt.y);
  float band = exp(-pow((vAt.y - 1.25 + fract(uClock * 0.07) * 1.5) * 9.0, 2.0));
  float pulse = fract(uClock * 0.42), far = distance(vec2(vAt.x, 1.0 - vAt.y) * uSize, uHere), ring = smoothstep(1.5, 0.3, abs(far - mix(5.0, uReach, 1.0 - pow(1.0 - pulse, 3.0)))) * (1.0 - pulse) * 0.9;
  float under = min(1.0, map.a * quiet * edge * (1.0 + band * 0.5)) * (1.0 - ring), all = under + ring;
  gl_FragColor = vec4((map.rgb * (1.0 + band * 0.45) * under + uInk * ring) / max(all, 0.001), all * uOpacity);
  #include <colorspace_fragment>
}`;
const ROLES = {
  hull: {fill: .3, rim: .85},
  lamp: {fill: .25, rim: .4, lamp: .95},
  band: {fill: .65, rim: .6, lamp: .3},
  planet: {fill: .26, rim: 1.4, power: 3.6},
  shell: {fill: .012, rim: .95, power: 2.6},
  ground: {fill: .06, rim: .2},
  panel: {fill: .05, rim: .25},
  star: {fill: .6, rim: .35, lamp: .62, power: 1.6, shade: 0},
};
// What drives or flies besides your ship: its model, how it moves, its length and how far up its middle is.
const CRAFT = {rhino: {build: MiningModels.rhino, pose: MiningModels.rhinoPose, long: 7.6, mid: 1.7}, scarab: {build: CraftModels.scarab, pose: CraftModels.scarabPose, long: 5.6, mid: 1.4}, scorpion: {build: CraftModels.scorpion, pose: CraftModels.scorpionPose, long: 5.6, mid: 1.35},
  nomad: {build: CraftModels.nomad, long: 5.6, mid: 1.35}, fighter: {build: CraftModels.fighter, long: 4, mid: .05}};
// The drawing of a ship, or null for one of those (and for a ship we've none of).
export const hullOf = (type) => CRAFT[type] ? null : Ships.ship(type);
// A ship we've no drawing of yet: a plain arrowhead, not some other ship.
const arrowhead = (kit) => kit.on({m: M.rx(Math.PI / 2), tone: .7}, () => kit.cut([[0, 1], [.62, -.8], [0, -.46], [-.62, -.8]], .22, {bevel: .06, ink: 1}));

// Its corners, and how many of its own units make a `size` (craft below): what fits it to a frame, whatever it is.
export function shapeOf(type) { const one = CRAFT[type], ship = one ? null : Ships.ship(type); return ship ? {points: ship.v, per: 2} : one ? {points: cornersOf(type, one.build).map(([x, y, z]) => [x, y - one.mid, z]), per: one.long} : {points: [[0, 0, 1], [.62, 0, -.8]], per: 2}; }

function glowTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d'), light = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  light.addColorStop(0, '#fff'); light.addColorStop(.12, '#fff'); light.addColorStop(.35, '#ffffff80'); light.addColorStop(1, '#ffffff00');
  ctx.fillStyle = light; ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

export class Stage {
  constructor(state, palette, texture) {
    this.root = new THREE.Group(); this.state = state; this.palette = palette; this.texture = texture;
    this.animations = []; this.materials = []; this.geometries = []; this.textures = []; this.holos = new Map(); this.kits = [];
    this.sweep = {value: 0}; this.px = RATIO; this.opacity = 1; this.hero = null; this.shot = {...SHOT};
  }
  // A flat picture over the whole stage, drawn at its own pixels: `paint(canvas, size, state)` draws it again whenever `key(state)`
  // or the stage's size is another, and answers where the ring goes (on the page, or null). `quiet`: where its right fades, as shares.
  sheet(key, paint, {quiet = [.5, .76], ink = 'orange'} = {}) {
    const canvas = document.createElement('canvas'), texture = new THREE.CanvasTexture(canvas), geometry = new THREE.PlaneGeometry(1, 1);
    texture.colorSpace = THREE.SRGBColorSpace; texture.generateMipmaps = false; texture.minFilter = texture.magFilter = THREE.LinearFilter;
    const uniforms = {uMap: {value: texture}, uOpacity: {value: 1}, uFold: {value: 1}, uClock: {value: 0}, uSize: {value: new THREE.Vector2(1, 1)}, uHere: {value: new THREE.Vector2(-999, -999)}, uQuiet: {value: new THREE.Vector2(...quiet)}, uReach: {value: 24}, uInk: {value: this.tone(ink)}};
    const material = this.track(new THREE.ShaderMaterial({uniforms, vertexShader: SHEET_VERTEX, fragmentShader: SHEET_FRAGMENT, transparent: true, depthTest: false, depthWrite: false}), 1); material.userData.holo = true;
    const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; mesh.renderOrder = -1; this.root.add(mesh); this.geometries.push(geometry); this.textures.push(texture);
    let drawn = '', seen = null, size = '';
    this.animations.push((state) => {
      const ratio = RATIO.value, width = Math.round(VIEW.value.x), height = Math.round(VIEW.value.y), now = `${width} ${height}`; uniforms.uFold.value = this.root.scale.y; uniforms.uClock.value = state.clock;
      const fresh = key(state, seen); if (width < 2 || (now === size && fresh === drawn)) return;
      if (now !== size) { canvas.width = width; canvas.height = height; texture.dispose(); } size = now; drawn = fresh; seen = state.data;
      const here = paint(canvas, {width, height, ratio, across: width / ratio, down: height / ratio}, state); uniforms.uSize.value.set(width / ratio, height / ratio); uniforms.uReach.value = Math.min(24, height / ratio * .19); uniforms.uHere.value.set(...(here || [-999, -999])); texture.needsUpdate = true;
    });
    return mesh;
  }
  // Our own models in this scene's colour.
  paint(tint = 'state') {
    const rgb = (c) => [c.r, c.g, c.b].map((v) => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055), p = this.palette;
    return paintOf(rgb(this.tone(tint)), rgb(color(p.bg, '#05080c')), rgb(color(p.text, '#dce8ef')), rgb(color(p.orange)));
  }
  kit(name, build, {tint = 'state', parent = this.root, outline = .012, wide = 1.1, alpha = 1, dim = 1, only = '', order = 2, paint = null, least = 0} = {}) {
    const k = new KitMesh(name, build, paint || this.paint(tint), {outline, wide, only, order, least}); k.userData.alpha = alpha; k.dim.value = dim; parent.add(k); this.kits.push(k); return k;
  }
  // A ship (by Elite's name for it), an SRV, the Nomad or a fighter, nose to the right, its middle at `position`.
  craft(type, position, size, options = {}) {
    const one = CRAFT[type], ship = one ? null : Ships.ship(type); if (ship) return this.hull(ship, position, size, {...options, type});
    const unit = size / (one?.long || 2), group = new THREE.Group(), lean = new THREE.Group(); group.scale.setScalar(unit); lean.rotation.set(options.bank || 0, Math.PI / 2, 0); lean.position.y = -(one?.mid || 0); group.add(lean);
    const body = this.kit(one ? type : 'arrowhead', one?.build || arrowhead, {tint: options.tint || 'state', parent: lean, outline: one ? .022 : .012, wide: .7, least: one ? .5 : 0}); if (one?.pose) body.pose(one.pose(0, true));
    group.position.set(...position); group.rotation.set(options.pitch || 0, options.yaw ?? -.3, options.roll || 0); Object.assign(group.userData, {unit, size, type, height: size * .5, tail: one ? -one.long / 2 : -.6, nose: one ? one.long / 2 : 1, hull: body, lean, drive: one?.pose && ((time) => body.pose(one.pose(time, false)))});
    this.root.add(group); return group;
  }
  hull(m, position, size, options = {}) {
    const unit = size / 2, group = new THREE.Group(), lean = new THREE.Group(), o = {tint: options.tint || 'state', parent: lean, dim: options.dim ?? 1, outline: .022, wide: .8, least: options.least ?? .5};
    group.scale.setScalar(unit); lean.rotation.set(options.bank || 0, Math.PI / 2, 0); group.add(lean);
    const hull = this.kit(`hull ${m.symbol}`, (kit) => Ships.hull(kit, m), o), paint = this.paint(o.tint), hot = {...paint, tint: {value: paint.tint.value.clone()}, pale: {value: paint.pale.value.clone()}};
    const glow = m.glow.length ? this.kit(`glow ${m.symbol}`, (kit) => Ships.glow(kit, m), {...o, paint: hot, outline: 0}) : null, gear = this.kit(`gear ${m.symbol}`, (kit) => Ships.gear(kit, m), o);
    const guns = options.guns?.length ? this.kit(`guns ${m.symbol} ${options.guns.map((g) => g.slot + g.kind)}`, (kit) => Ships.guns(kit, m, options.guns), o) : null; gear.visible = false; if (guns) guns.visible = false;
    const burn = {value: options.burn ?? .6}, tint = paint.tint.value.clone();
    this.animations.push((st) => { if (glow) { const b = burn.value + Math.sin(st.clock * 7.6) * .04; hot.tint.value.copy(tint).multiplyScalar(.25 + b); hot.pale.value.copy(tint).lerp(new THREE.Vector3(1, 1, 1), .4 + .4 * Math.min(1, b)).multiplyScalar(.3 + .8 * b); } });
    group.position.set(...position); group.rotation.set(options.pitch || 0, options.yaw ?? -.3, options.roll || 0);
    Object.assign(group.userData, {unit, size, type: options.type, height: m.half[1] * 2 * unit, tail: -m.half[2], nose: m.half[2], hull, glow, gear, guns, burn, ship: m, lean});
    this.root.add(group); return group;
  }
  tone(tint = 'state') {
    const p = this.palette;
    if (tint === 'state') return color(this.state.c, p.hud || p.orange);
    if (String(tint).startsWith('#')) return color(tint);
    return color({accent: p.accent, red: p.red, green: p.green, gold: p.yellow, white: p.text, orange: p.orange,
      hud: p.hud || p.orange}[tint], p.hud || p.orange);
  }
  track(material, alpha) {
    material.userData.alpha = alpha; this.materials.push(material); return material;
  }
  holo(role = 'hull', tint = 'state', alpha = 1, {dim = 1, side = THREE.FrontSide, vertexColors = false} = {}) {
    const key = `${role}|${tint}|${alpha}|${dim}|${side}|${vertexColors}`;
    if (this.holos.has(key)) return this.holos.get(key);
    const preset = ROLES[role] || (role.startsWith('pad') ? ROLES.lamp : ROLES.hull);
    const base = this.tone(tint), ghost = role === 'shell';
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: {value: base}, uHot: {value: base.clone().lerp(WHITE, .55)}, uOpacity: {value: alpha},
        uFill: {value: preset.fill * dim}, uRim: {value: preset.rim}, uLamp: {value: preset.lamp || 0}, uPower: {value: preset.power || 2}, uShade: {value: preset.shade ?? 1},
        uSweep: this.sweep,
      },
      vertexShader: HOLO_VERTEX, fragmentShader: HOLO_FRAGMENT, transparent: true, side, vertexColors,
      depthWrite: !ghost, blending: ghost ? THREE.AdditiveBlending : THREE.NormalBlending,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
    });
    material.userData.holo = true;
    this.holos.set(key, this.track(material, alpha)); return material;
  }
  ink(tint = 'state', opacity = .5, fog = true) {
    return this.track(new THREE.LineBasicMaterial({color: this.tone(tint), transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, fog}), opacity);
  }
  mesh(geometry, role = 'hull', position = [0, 0, 0], scale = [1, 1, 1], opacity = 1, parent = this.root, options = {}) {
    this.geometries.push(geometry); const mesh = new THREE.Mesh(geometry, this.holo(role, options.tint || 'state', opacity, options));
    mesh.position.set(...position); mesh.scale.set(...scale); parent.add(mesh); return mesh;
  }
  outline(mesh, tint = 'state', opacity = .5, threshold = 30) {
    const edges = new THREE.EdgesGeometry(mesh.geometry, threshold); this.geometries.push(edges);
    const lines = new THREE.LineSegments(edges, this.ink(tint, opacity)); mesh.add(lines); return lines;
  }
  line(points, tint = 'state', opacity = .5, parent = this.root, segments = false) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(...p)));
    this.geometries.push(geometry);
    const material = this.ink(tint, opacity);
    const line = segments ? new THREE.LineSegments(geometry, material) : new THREE.Line(geometry, material);
    parent.add(line); return line;
  }
  circle(radius, position = [0, 0, 0], tint = 'state', opacity = .5, {tilt = -Math.PI / 2, arc = TAU, segments = 96,
    dashed = false, parent = this.root} = {}) {
    const points = [];
    for (let i = 0; i <= segments; i++) { const a = i * arc / segments; points.push([Math.cos(a) * radius, Math.sin(a) * radius, 0]); }
    const line = this.line(points, tint, opacity, parent, dashed);
    line.position.set(...position); line.rotation.x = tilt; return line;
  }
  glow(position, size, tint = 'accent', opacity = .55, parent = this.root) {
    const material = this.track(new THREE.SpriteMaterial({map: this.texture, color: this.tone(tint), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false}), opacity);
    const sprite = new THREE.Sprite(material); sprite.position.set(...position); sprite.scale.setScalar(size); parent.add(sprite); return sprite;
  }
  points(positions, {tint = 'state', size = .08, opacity = .7, colors = null, parent = this.root, fog = true} = {}) {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(positions instanceof Float32Array ? positions : new Float32Array(positions), 3);
    position.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute('position', position);
    if (colors) geometry.setAttribute('color', new THREE.BufferAttribute(colors, colors.length / position.count));
    this.geometries.push(geometry);
    const material = this.track(new THREE.PointsMaterial({color: colors ? WHITE : this.tone(tint), vertexColors: Boolean(colors),
      size, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog}), opacity);
    const cloud = new THREE.Points(geometry, material); cloud.frustumCulled = false; parent.add(cloud); return cloud;
  }
  // Stars far behind, drifting by.
  stars({count = 60, speed = 1} = {}) {
    const positions = new Float32Array(count * 3), colors = new Float32Array(count * 4), cloud = this.points(positions, {colors, size: .06, opacity: .75, fog: false}), tone = this.tone('white'), position = cloud.geometry.attributes.position, tint = cloud.geometry.attributes.color;
    this.animations.push((st) => { for (let i = 0; i < count; i++) { const travel = fract(hash(i + 17) + st.clock * .0085 * speed * (.7 + hash(i + 55) * .6)); position.setXYZ(i, 18 - travel * 36, (hash(i + 32) - .5) * 12, -6 - hash(i + 23) * 22); tint.setXYZW(i, tone.r, tone.g, tone.b, ends(travel) * (.35 + hash(i + 3) * .65)); } position.needsUpdate = tint.needsUpdate = true; });
    return cloud;
  }
  planet(position = [0, 0, 0], radius = 2.1, kind = 'rock', {atmosphere = true, spin = .05, latitudes = true} = {}) {
    const globe = new THREE.Group(); globe.position.set(...position); this.root.add(globe);
    const geometry = new THREE.IcosahedronGeometry(radius, 4), vertices = geometry.attributes.position, shades = [];
    const seed = hash(radius * 7 + position[0]) * 10, gas = kind === 'gas';
    const roughness = {ice: .5, gas: 0, metal: 1.4, water: .3, earth: .55, ammonia: .3}[kind] ?? 1;
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i) / radius, y = vertices.getY(i) / radius, z = vertices.getZ(i) / radius;
      const relief = Math.sin(x * 7 + Math.sin(z * 5 + seed)) * Math.cos(y * 6 + seed) * .5 + Math.sin(x * 15 - y * 11 + z * 9) * .22;
      const n = 1 + relief * .018 * roughness;
      vertices.setXYZ(i, x * radius * n, y * radius * n, z * radius * n);
      // A giant is banded rather than cratered.
      const shade = gas ? .5 + .35 * Math.sin(y * 11 + Math.sin(x * 2.3 + seed) * .9) : .45 + .45 * (relief * roughness + .5);
      shades.push(shade, shade, shade);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3)); geometry.computeVertexNormals();
    const sphere = this.mesh(geometry, 'planet', [0, 0, 0], [1, 1, 1], 1, globe, {vertexColors: true});
    if (latitudes) {
      for (const latitude of [-.55, 0, .55]) {
        const r = Math.sqrt(1 - latitude * latitude) * radius * 1.01;
        this.circle(r, [0, latitude * radius * 1.01, 0], 'state', .3, {parent: sphere, segments: 64});
      }
      const meridian = this.circle(radius * 1.01, [0, 0, 0], 'state', .22, {parent: sphere, tilt: 0, segments: 64});
      meridian.rotation.y = .6;
    }
    if (atmosphere) this.mesh(new THREE.SphereGeometry(radius * 1.06, 40, 24), 'shell', [0, 0, 0], [1, 1, 1], .7, globe,
      {tint: ['ice', 'water', 'ammonia'].includes(kind) ? 'accent' : 'state'});
    globe.userData.sphere = sphere;
    this.animations.push(st => { sphere.rotation.y = st.clock * .7 * spin; });
    return globe;
  }
  update(state, alpha = 1, fold = 1) {
    this.state = state; this.opacity = alpha * (state.halo ?? 1); this.root.scale.y = Math.max(.015, fold); this.sweep.value = -3.4 + fract(state.clock * .09) * 7.4;
    for (const material of this.materials) { const value = material.userData.alpha * this.opacity; if (material.userData.holo) material.uniforms.uOpacity.value = value; else material.opacity = value; }
    for (const k of this.kits) { k.alpha.value = k.userData.alpha * this.opacity; k.sweep.value = this.sweep.value; }
    for (const animate of this.animations) animate(state);
  }
  dispose() { this.geometries.forEach(g => g.dispose()); this.materials.forEach(m => m.dispose()); this.textures.forEach(t => t.dispose()); this.kits.forEach(k => k.dispose()); }
}

// ---- Shared pieces ------------------------------------------------------------------------------------------------------
// Yours: the ship you fly, unless the scene names another craft.
function hero(s, position, size, options = {}) { const ship = s.craft(options.type || s.state.shipKey, position, size, {yaw: -.24, bank: .42, ...options}); s.hero = ship; return ship; }
// The drive plume behind a ship, sized in world units whatever the model's scale.
function wake(s, ship, strength = 1, tint = 'state') {
  const unit = ship.userData.unit, tail = [ship.userData.tail * 1.02, 0, 0], own = ship === s.hero;
  const plume = s.glow(tail, 1, tint, .55, ship), core = s.glow(tail, 1, 'white', .45, ship);
  s.animations.push(st => {
    // Your own engines burn with the pips you give them (5.6.9).
    const engines = own && st.d.inMainShip && st.d.pips ? .55 + .9 * st.d.pips[1] / 8 : 1;
    const flicker = 1 + Math.sin(st.clock * .7 * 11.3) * .07 + Math.sin(st.clock * .7 * 7.1) * .05;
    plume.scale.set(2.8 * strength * engines * flicker / unit, .9 * strength * Math.sqrt(engines) / unit, 1);
    core.scale.set(1 * strength * engines * flicker / unit, .3 * strength * Math.sqrt(engines) / unit, 1);
  });
  return plume;
}

function brackets(s, centre, w, h, tint = 'state', opacity = .8, parent = s.root) {
  const [x, y, z] = centre, a = Math.min(w, h) * .28, group = new THREE.Group(); parent.add(group);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    s.line([[x + sx * w / 2, y + sy * (h / 2 - a), z], [x + sx * w / 2, y + sy * h / 2, z], [x + sx * (w / 2 - a), y + sy * h / 2, z]], tint, opacity, group);
  }
  return group;
}
// The body you're at as your scan has it (5.6.9): what kind of world, and
// rings or an atmosphere only if it really has them. Unscanned, the scene's own.
function world(s, position, radius, fallback, options = {}) {
  const body = s.state.d.body;
  const globe = s.planet(position, radius, body ? body.kind : fallback, body ? {...options, atmosphere: body.atmosphere} : options);
  if (body?.rings) {
    const plane = new THREE.Group(); plane.rotation.set(-Math.PI / 2 + .32, 0, .18); globe.add(plane);
    for (let i = 0; i < Math.min(3, body.rings); i++) {
      const inner = radius * (1.45 + i * .32);
      s.mesh(new THREE.RingGeometry(inner, inner + radius * .24, 96, 1), 'band', [0, 0, 0], [1, 1, 1], .45 - i * .08, plane,
        {tint: 'state', side: THREE.DoubleSide});
    }
  }
  return globe;
}

// The scenes, by name: moments.js fills this in (it draws with what's exported here, so it can't be imported here as well).
export const STAGES = {};
function buildStage(state, palette, texture) { const s = new Stage(state, palette, texture); if (!STAGES[state.key]) throw new Error(`No Navigation HUD scene called ${state.key}`); STAGES[state.key](s); return s; }
export {SHOT, hero, wake, brackets, world, clamp, lerp, fract, smooth, ends, hash, TAU};

export class ThreeSurface {
  constructor(canvas, alone = false) {
    this.canvas = canvas; this.alone = alone; this.W = 0; this.H = 0; this.ratio = 1; this.dpr = 1;
    this.cache = new Map(); this.kept = []; this.broken = new Set(); this.failed = false; this.error = '';
    try {
      this.renderer = new THREE.WebGLRenderer({canvas, alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power'});
      this.renderer.setPixelRatio(1); this.renderer.setClearColor(0, 0); this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0x000000, 12, 32);
      this.camera = new THREE.PerspectiveCamera(24, 1, .1, 200);
      this.texture = glowTexture(); this.canvas.dataset.renderer = 'three';
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); if (this.gone) return; this.failed = true; this.canvas.dataset.renderer = 'lost'; this.error = 'WebGL context lost'; this.showError(); });
      canvas.addEventListener('webglcontextrestored', () => { this.failed = false; this.error = ''; this.canvas.dataset.renderer = 'three'; this.showError(); canvas.dispatchEvent(new Event('contextrestored')); });
    } catch (error) { this.failed = true; this.error = String(error.message || error); this.canvas.dataset.renderer = 'failed'; this.showError(); }
    this.resize();
  }
  showError() {
    let notice = this.canvas.parentElement.querySelector('.no-scene');
    if (!notice) { notice = document.createElement('span'); notice.className = 'no-scene'; notice.setAttribute('role', 'status'); this.canvas.parentElement.append(notice); }
    notice.textContent = this.failed ? 'No 3D on this PC' : ''; notice.hidden = !this.failed;
    if (this.failed) console.warn('Navigation HUD Three.js scene unavailable:', this.error);
  }
  resize() {
    this.W = this.canvas.clientWidth; this.H = this.canvas.clientHeight; this.dpr = window.devicePixelRatio || 1;
    const shown = this.canvas.getBoundingClientRect().width, zoom = this.W > 0 && shown > 0 ? shown / this.W : 1; this.ratio = clamp(this.dpr * zoom, 1, 3);
    if (this.renderer) {
      this.renderer.setSize(Math.max(1, Math.round(this.W * this.ratio)), Math.max(1, Math.round(this.H * this.ratio)), false);
      this.camera.aspect = this.W / Math.max(1, this.H); this.camera.updateProjectionMatrix();
    }
  }
  begin() { if (this.renderer && !this.failed) this.renderer.clear(); return this.W > 1 && this.H > 1 && !this.failed; }
  get(state, palette) {
    const key = state.identity + '|' + state.targetTone + state.targetFamily + '|' + JSON.stringify(palette);
    if (this.cache.has(key)) { const stage = this.cache.get(key); this.cache.delete(key); this.cache.set(key, stage); return stage; }
    const stage = buildStage(state, palette, this.texture); this.scene.add(stage.root); this.cache.set(key, stage);
    while (this.cache.size > 4) { const [old, entry] = this.cache.entries().next().value; this.scene.remove(entry.root); entry.dispose(); this.cache.delete(old); }
    return stage;
  }
  // What a scene is drawn with, compiled in the background before it's wanted: Windows can take half a second over a new kind of
  // world. The stage is never shown, and it's kept, since three.js drops a program nobody has any more.
  ready(state, palette) { if (!this.renderer || this.failed) return; const stage = buildStage({clock: 0, data: {}, ...state}, palette, this.texture); this.kept.push(stage); this.compiled(stage); }
  // A scene built before its first picture: drawn straight off, the page stands still for as long as Windows takes over its
  // programs. Done once it can be drawn without that.
  prepare(state, palette) { const stage = this.renderer && !this.failed && this.safely(state, () => this.get(state, palette)); return stage ? this.compiled(stage) : Promise.resolve(); }
  // Its programs, compiled side by side in the background (a material seen from both sides has two).
  compiled(stage) {
    let left; try { left = this.renderer.compile(stage.root, this.camera, this.scene); } catch { return Promise.resolve(); }
    return new Promise((done) => { const look = () => { if (this.gone || this.failed) { done(); return; } for (const material of left) if ([...(this.renderer.properties.get(material).programs?.values() || [])].every((program) => program.isReady())) left.delete(material); if (left.size) setTimeout(look, 10); else done(); }; look(); });
  }
  // Back the camera off along the shot's direction until its frame fits the deck.
  frame(shot) {
    if (this.alone) shot = {...shot, at: [shot.at[0] + (shot.middle ?? MIDDLE), shot.at[1], shot.at[2]], width: 7.4};      // `middle`: a scene that has it somewhere else
    const half = THREE.MathUtils.degToRad(shot.fov / 2), aspect = this.W / Math.max(1, this.H);
    const distance = Math.max(shot.height / 2 / Math.tan(half), shot.width / 2 / (Math.tan(half) * aspect));
    const at = new THREE.Vector3(...shot.at), from = new THREE.Vector3(...shot.from).normalize();
    this.camera.fov = shot.fov; this.camera.aspect = aspect; this.camera.updateProjectionMatrix();
    this.camera.position.copy(at).addScaledVector(from, distance); this.camera.lookAt(at);
    this.scene.fog.near = distance * 1.05; this.scene.fog.far = distance * 2.7;
  }
  render(layers, palette, overlays = {}) {
    if (!this.begin()) return;
    try {
      for (const stage of this.cache.values()) stage.root.visible = false;
      VIEW.value.set(this.W * this.ratio, this.H * this.ratio); RATIO.value = this.ratio;
      let staged = layers.map((layer) => ({...layer, stage: this.safely(layer.state, () => this.get(layer.state, palette))})).filter(({stage}) => stage);
      // Two views through different lenses (out in space, and in the tunnel) can't share a picture: the new one has it to itself.
      const lens = staged.at(-1)?.stage.shot.fov; if (staged.some(({stage}) => stage.shot.fov !== lens)) staged = [{...staged.at(-1), alpha: 1}];
      this.frame(staged.at(-1)?.stage.shot || SHOT);
      for (const {state, alpha, fold, stage} of staged) this.safely(state, () => { stage.root.visible = true; if (overlays.settled) this.settle(stage, state); stage.update(state, alpha, fold); return true; }) || (stage.root.visible = false);
      this.shown = staged.at(-1)?.stage;
      this.renderEvent(layers.at(-1)?.state, palette, overlays);
      this.renderer.render(this.scene, this.camera);
    } catch (error) { this.failed = true; this.error = String(error.message || error); this.canvas.dataset.renderer = 'failed'; this.showError(); }
  }
  // A scene that can't be drawn leaves the stage empty and the HUD's words as they are; every other one still plays.
  safely(state, job) {
    if (this.broken.has(state.identity)) return null;
    try { return job(); } catch (error) { this.broken.add(state.identity); console.warn('Navigation HUD: this scene couldn’t be drawn:', state.key, error); return null; }
  }
  // What eases into place over a second or two (the suit's stride, a map's reach) gets there before a still is drawn.
  settle(stage, state) { const from = stage.settled ? state.clock - .5 : state.clock - 4, to = state.clock; for (state.clock = from; state.clock < to; state.clock += .1) stage.update(state); state.clock = to; stage.settled = true; }
  // Names that stand over things in the stage that's showing, in the canvas's own pixels.
  labels(state) {
    const stage = this.shown; if (!stage?.labels || stage.state !== state || this.failed) return [];
    return stage.labels(state).filter(({text}) => text).map(({at, text, tone, rank = 0}) => { const p = at.project(this.camera); return {x: (p.x + 1) / 2 * this.W, y: (1 - p.y) / 2 * this.H, text, tone, rank}; });
  }
  // A journal event goes off as a ring round what's shown.
  renderEvent(state, palette, {event, now} = {}) {
    if (!state) return; if (!event) { if (this.eventStage) this.eventStage.root.visible = false; return; }
    const id = `${event.kind}:${event.start}`; if (this.eventId !== id) {
      if (this.eventStage) { this.scene.remove(this.eventStage.root); this.eventStage.dispose(); } const s = this.eventStage = new Stage(state, palette, this.texture), bad = /warning|interdict|damage|denied/.test(event.kind); this.eventId = id; this.scene.add(s.root);
      s.root.position.set(-3, -.3, 0); s.circle(.8, [0, 0, 2], bad ? 'red' : 'accent', .7, {tilt: 0, arc: TAU * (bad ? .72 : .94)}); for (let i = 0; i < 8; i++) s.glow([0, 0, 0], .24, bad ? 'red' : 'white', .7);
    }
    const stage = this.eventStage, t = clamp((now - event.start) / 2200), [ring, ...sparks] = stage.root.children; ring.scale.setScalar(1 + t * 2); ring.rotation.z = t * 1.6; sparks.forEach((spark, i) => { const a = i * TAU / 8 + t * .5, r = .5 + t * 2.5; spark.position.set(Math.cos(a) * r, Math.sin(a) * r, 2); });
    stage.root.visible = true; stage.update(state, Math.sin(t * Math.PI));
  }
  pixels() {
    const gl = this.renderer?.getContext(); if (!gl || this.failed) return new Uint8Array(this.canvas.width * this.canvas.height * 4);
    const pixels = new Uint8Array(this.canvas.width * this.canvas.height * 4); gl.readPixels(0, 0, this.canvas.width, this.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels); return pixels;
  }
  // Let go on purpose: its canvas is told that it's lost a moment later, and there's nothing wrong.
  dispose() { this.gone = true; for (const stage of [...this.cache.values(), ...this.kept]) stage.dispose(); this.eventStage?.dispose(); this.texture?.dispose(); this.renderer?.dispose(); this.renderer?.forceContextLoss(); }
}
