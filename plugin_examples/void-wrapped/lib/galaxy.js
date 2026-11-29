// The galaxy the film flies through and the atlas explores, in one of two looks. "atlas": Void Compass's own Galactic
// Atlas (its galaxy, the 42 regions' borders, the grid, in your theme's colours), drawn by the Atlas's own scene.js
// (/__void/atlas/), with the year's regions lit. "stars": the glow of the 42 regions (data/galaxy.png, arms bright and
// voids dark), stars scattered where the arms are, and the core's light. Over either, your route as a ribbon of light
// that draws itself in time, coloured by the month you flew it. Everything is in Elite's light years; this scene works
// in thousands of them (galactic x, y, z go to scene x, y, -z, so the core is "north"); the Atlas's, in light years.
import * as THREE from "/__void/three/three.module.min.js";

export const KLY = 1000;
export const toScene = (pos) => new THREE.Vector3(pos[0] / KLY, pos[1] / KLY, -pos[2] / KLY);
const SGR_A = [25.21875, -20.90625, 25899.96875];

/** The month's colour: cyan in January, through violet and pink, to gold in December. */
export function monthColour(month) {
  return new THREE.Color().setHSL(((195 + 205 * (month / 11)) % 360) / 360, .85, .62);
}
export const monthCss = (month) => `#${monthColour(month).getHexString()}`;

const DISC_VERTEX = `
varying vec2 vElite;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vElite = vec2(world.x * 1000.0, -world.z * 1000.0);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const DISC_FRAGMENT = `
uniform sampler2D uGlow;
uniform vec2 uOrigin;
uniform float uExtent;
uniform vec2 uCentre;
uniform float uBright;
uniform float uCore;
varying vec2 vElite;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float value = 0.0, amp = 0.5;
  for (int i = 0; i < 5; i++) { value += amp * noise(p); p *= 2.03; amp *= 0.5; }
  return value;
}
void main() {
  vec2 uv = (vElite - uOrigin) / uExtent;
  float glow = texture2D(uGlow, uv).r;
  float r = length(vElite - uCentre) / 45000.0;
  float disc = smoothstep(1.1, 0.3, r);
  float core = (exp(-r * r * 38.0) * 1.4 + exp(-r * r * 420.0) * 2.4) * uCore;
  float dust = fbm(vElite / 1500.0);
  float lanes = smoothstep(0.3, 0.78, fbm(vElite / 5400.0 + 7.0));
  vec3 deep = vec3(0.04, 0.06, 0.14);
  vec3 arm = vec3(0.52, 0.64, 1.0);
  vec3 warm = vec3(1.0, 0.8, 0.55);
  float light = pow(glow, 1.7) * (0.2 + 1.0 * dust * dust) * (0.6 + 0.4 * lanes);
  vec3 colour = deep * disc * 0.45 + mix(arm, warm, clamp(1.0 - r * 1.7, 0.0, 1.0)) * light * disc * 0.62 * uBright + warm * core * 0.3 * uBright;
  gl_FragColor = vec4(colour, 1.0);
}`;
const STAR_VERTEX = `
attribute float size;
attribute vec3 colour;
uniform float uPixel;
varying vec3 vColour;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(size * uPixel * 26.0 / -mv.z, 0.6, 5.0 * uPixel);
  vColour = colour;
  gl_Position = projectionMatrix * mv;
}`;
const STAR_FRAGMENT = `
varying vec3 vColour;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = 1.0 - smoothstep(0.0, 0.5, d);
  gl_FragColor = vec4(vColour * a, a);
}`;
// The route: a ribbon a few pixels wide whatever the distance, drawn up to uReveal (0..1 of the year). Each point's
// edges are mitred between the way in and the way out, so a route that zigzags stays one unbroken ribbon.
const ROUTE_VERTEX = `
attribute vec3 before;
attribute vec3 ahead;
attribute float side;
attribute float prog;
attribute vec3 colour;
uniform vec2 uViewport;
uniform float uWidth;
varying float vSide;
varying float vProg;
varying vec3 vColour;
vec2 screen(vec3 point) {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
  return clip.xy / clip.w * uViewport;
}
void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec2 here = clip.xy / clip.w * uViewport;
  vec2 into = here - screen(before);
  vec2 outof = screen(ahead) - here;
  into = length(into) < 1e-4 ? outof : into;
  outof = length(outof) < 1e-4 ? into : outof;
  vec2 dirIn = length(into) < 1e-4 ? vec2(1.0, 0.0) : normalize(into);
  vec2 dirOut = length(outof) < 1e-4 ? dirIn : normalize(outof);
  vec2 tangent = dirIn + dirOut;
  tangent = length(tangent) < 1e-3 ? dirOut : normalize(tangent);
  vec2 normal = vec2(-tangent.y, tangent.x);
  float miter = 1.0 / max(0.5, dot(normal, vec2(-dirOut.y, dirOut.x)));
  clip.xy += normal * side * miter * uWidth / uViewport * clip.w;
  gl_Position = clip;
  vSide = side;
  vProg = prog;
  vColour = colour;
}`;
const ROUTE_FRAGMENT = `
uniform float uReveal;
uniform float uFrom;
varying float vSide;
varying float vProg;
varying vec3 vColour;
void main() {
  if (vProg > uReveal || vProg < uFrom) discard;
  float edge = 1.0 - abs(vSide);
  float core = smoothstep(0.45, 0.95, edge);
  float halo = edge * edge * 0.45;
  float head = smoothstep(uReveal - 0.006, uReveal, vProg);
  vec3 colour = vColour * (halo + core * 0.9) + vec3(1.0) * core * (0.3 + 0.5 * head);
  gl_FragColor = vec4(colour, clamp(halo + core, 0.0, 1.0));
}`;

function glowSprite(colour = "255,236,210") {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, `rgba(${colour},1)`);
  gradient.addColorStop(0.18, `rgba(${colour},.55)`);
  gradient.addColorStop(0.5, `rgba(${colour},.12)`);
  gradient.addColorStop(1, `rgba(${colour},0)`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export class Galaxy {
  constructor(canvas, {labels = null} = {}) {
    this.canvas = canvas;
    this.labelLayer = labels;
    this.renderer = null;       // made by load(), for the look it's drawn in
    this.atlas = null;          // the Galactic Atlas's scene, in that look
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.005, 2000);
    this.view = {target: new THREE.Vector3(0, 0, -13), distance: 95, pitch: 1.05, yaw: 0};
    this.reveal = 0;
    this.from = 0;
    this.follow = false;
    this.markers = [];
    this.tweens = [];
    this.onPick = null;
    this.onFrame = null;
    this.controls = false;
    this.clock = performance.now();
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas.parentElement || canvas);
    const loop = (now) => { if (this.disposed) return; this.frame(now); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  /** Done with (the page is drawing it in the other look now): its loop, its labels and its WebGL let go. */
  dispose() {
    this.disposed = true;
    this.watcher.disconnect();
    for (const marker of this.markers) marker.label?.remove();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
  }

  /** Draws it in `look`: "atlas" (the Galactic Atlas's own) or "stars"; the starfield if the Atlas can't be had. */
  async load(base = "data", {look = "atlas"} = {}) {
    this.asked = look;
    if (look === "atlas") {
      try {
        await this.loadAtlas();
      } catch (error) {
        vc.warn("The Galactic Atlas couldn't be drawn here, so it's the starfield:", error);
        this.atlas = null;
      }
    }
    if (!this.atlas) await this.loadStars(base);
    this.look = this.atlas ? "atlas" : "stars";
    this.headSprite = new THREE.Sprite(new THREE.SpriteMaterial({map: glowSprite("255,255,255"), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true}));
    this.headSprite.renderOrder = 6;
    this.headSprite.visible = false;
    this.scene.add(this.headSprite);
    this.bindControls();
    this.resize();
    if (this.points) this.setRoute(this.points, ...this.span);
    return this;
  }

  /** The Galactic Atlas's own galaxy (its scene.js, on its own canvas in place of ours), drawn first each frame. */
  async loadAtlas() {
    const [{createScene}, {decodeRegions}, payload] = await Promise.all([
      import("/__void/atlas/scene.js"), import("/__void/atlas/regions.js"),
      fetch("/__void/atlas/regions.json").then((response) => { if (!response.ok) throw new Error(`regions: ${response.status}`); return response.json(); }),
    ]);
    const regions = decodeRegions(payload);
    const atlas = createScene(document.createElement("div"));
    atlas.setRegions(regions);
    const element = atlas.renderer.domElement;
    element.id = this.canvas.id;
    element.setAttribute("aria-label", this.canvas.getAttribute("aria-label") || "");
    this.canvas.replaceWith(element);
    this.canvas = element;
    this.renderer = atlas.renderer;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.atlasRegions = regions;
    atlas.setVisibility({Regions: true});
    atlas.setBackdrop({grid: true, glow: true});
    this.atlasCamera = new THREE.PerspectiveCamera(48, 1, 5, 2e6);
    atlas.useCamera(this.atlasCamera);
    this.atlas = atlas;
    this.scene.background = null;     // the Atlas has drawn the background already
    this.wearTheme();
    // The theme can change while the page is open (Settings, or a skin): the Atlas wears it too.
    new MutationObserver(() => this.wearTheme()).observe(document.documentElement, {attributes: true, attributeFilter: ["style", "data-skin"]});
  }

  /** The Atlas in your theme's colours, as vc.js sets them on the page. */
  wearTheme() {
    if (!this.atlas) return;
    const style = getComputedStyle(document.documentElement);
    const read = (name, fallback) => style.getPropertyValue(`--${name}`).trim() || fallback;
    this.atlas.setTheme({bg: read("bg", "#070b10"), text: read("text", "#dcebf3"), accent: read("accent", "#00d1ff"), orange: read("orange", "#ff8a3d"),
      green: read("green", "#54e39a"), border: read("border", "#243746"), muted: read("muted", "#91a8b7")});
  }

  /** The starfield: the regions' glow, stars where it's bright, and the core. */
  async loadStars(base) {
    this.renderer = new THREE.WebGLRenderer({canvas: this.canvas, antialias: true, preserveDrawingBuffer: false});
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color(0x01030a);
    const [regions, texture] = await Promise.all([
      fetch(`${base}/regions.json`).then((response) => response.json()),
      new THREE.TextureLoader().loadAsync(`${base}/galaxy.png`),
    ]);
    this.regions = regions;
    texture.flipY = false;
    texture.needsUpdate = true;
    texture.minFilter = THREE.LinearFilter;
    const extent = regions.extent;
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(extent / KLY, extent / KLY), new THREE.ShaderMaterial({
      vertexShader: DISC_VERTEX, fragmentShader: DISC_FRAGMENT, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
      uniforms: {uGlow: {value: texture}, uOrigin: {value: new THREE.Vector2(regions.x0, regions.z0)}, uExtent: {value: extent},
        uCentre: {value: new THREE.Vector2(SGR_A[0], SGR_A[2])}, uBright: {value: 1}, uCore: {value: 1}},
    }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.set((regions.x0 + extent / 2) / KLY, -0.05, -(regions.z0 + extent / 2) / KLY);
    disc.renderOrder = 0;
    this.disc = disc;
    this.scene.add(disc);
    this.scene.add(await this.makeStars(texture.image, regions));
    const core = new THREE.Sprite(new THREE.SpriteMaterial({map: glowSprite("255,220,170"), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true}));
    core.position.copy(toScene(SGR_A));
    core.scale.setScalar(16);
    this.core = core;
    this.scene.add(core);
  }

  /** Stars where the galaxy's light is: sampled from the glow, thicker towards the core. */
  async makeStars(image, regions) {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const context = canvas.getContext("2d", {willReadFrequently: true});
    context.drawImage(image, 0, 0, size, size);
    const pixels = context.getImageData(0, 0, size, size).data;
    const count = 70000;
    const positions = new Float32Array(count * 3);
    const colours = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const palette = [[0.75, 0.85, 1], [1, 0.97, 0.9], [1, 0.86, 0.62], [1, 0.62, 0.48], [0.62, 0.75, 1]];
    let made = 0;
    let seed = 7;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(6.2831853 * rand());
    while (made < count) {
      const u = rand(), v = rand();
      const x = regions.x0 + u * regions.extent;
      const z = regions.z0 + v * regions.extent;
      const r = Math.hypot(x - SGR_A[0], z - SGR_A[2]) / 45000;
      const glow = pixels[(Math.floor(v * size) * size + Math.floor(u * size)) * 4] / 255;
      const chance = glow ** 1.6 * Math.max(0, 1 - r) + Math.exp(-r * r * 30) * 0.8;
      if (rand() > chance) continue;
      const thick = 0.12 + 1.4 * Math.exp(-r * r * 16);
      positions.set([x / KLY, gauss() * thick * 0.35, -z / KLY], made * 3);
      const colour = palette[Math.floor(rand() ** 1.6 * palette.length)];
      const bright = 0.35 + rand() * 0.65;
      colours.set(colour.map((value) => value * bright), made * 3);
      sizes[made] = 0.5 + rand() ** 3 * 2.2;
      made += 1;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("colour", new THREE.BufferAttribute(colours, 3));
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    this.starMaterial = new THREE.ShaderMaterial({vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, uniforms: {uPixel: {value: this.renderer.getPixelRatio()}}});
    const stars = new THREE.Points(geometry, this.starMaterial);
    stars.renderOrder = 1;
    return stars;
  }

  /** Your route: [[x, y, z, t]...] across [start, end). */
  setRoute(points, start, end) {
    if (this.route) { this.scene.remove(this.route); this.route.geometry.dispose(); }
    this.points = points;
    this.span = [start, end];
    const n = points.length;
    if (n < 2) { this.route = null; return; }
    const positions = new Float32Array(n * 2 * 3);
    const before = new Float32Array(n * 2 * 3);
    const ahead = new Float32Array(n * 2 * 3);
    const sides = new Float32Array(n * 2);
    const progs = new Float32Array(n * 2);
    const colours = new Float32Array(n * 2 * 3);
    this.progress = new Float32Array(n);
    const length = Math.max(1, end - start);
    for (let index = 0; index < n; index += 1) {
      const point = points[index];
      const here = toScene(point);
      const next = toScene(points[Math.min(n - 1, index + 1)]);
      const prev = toScene(points[Math.max(0, index - 1)]);
      if (index === n - 1) next.copy(here).addScaledVector(here.clone().sub(prev), 1);
      if (index === 0) prev.copy(here).addScaledVector(next.clone().sub(here), -1);
      const prog = Math.min(1, Math.max(0, (point[3] - start) / length));
      this.progress[index] = prog;
      const colour = monthColour(new Date(point[3] * 1000).getMonth());
      for (const [k, side] of [[0, -1], [1, 1]]) {
        const at = index * 2 + k;
        positions.set([here.x, here.y, here.z], at * 3);
        before.set([prev.x, prev.y, prev.z], at * 3);
        ahead.set([next.x, next.y, next.z], at * 3);
        sides[at] = side;
        progs[at] = prog;
        colours.set([colour.r, colour.g, colour.b], at * 3);
      }
    }
    const indices = [];
    for (let index = 0; index < n - 1; index += 1) {
      const a = index * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("before", new THREE.BufferAttribute(before, 3));
    geometry.setAttribute("ahead", new THREE.BufferAttribute(ahead, 3));
    geometry.setAttribute("side", new THREE.BufferAttribute(sides, 1));
    geometry.setAttribute("prog", new THREE.BufferAttribute(progs, 1));
    geometry.setAttribute("colour", new THREE.BufferAttribute(colours, 3));
    geometry.setIndex(indices);
    // Both faces: a ribbon drawn in screen space faces away from the camera wherever the route turns back on itself.
    // Light added to the dark starfield; laid over the Atlas's brighter galaxy, so the months keep their colours.
    this.routeMaterial = new THREE.ShaderMaterial({vertexShader: ROUTE_VERTEX, fragmentShader: ROUTE_FRAGMENT, transparent: true, side: THREE.DoubleSide,
      depthTest: false, depthWrite: false, blending: this.atlas ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: {uViewport: {value: new THREE.Vector2(1, 1)}, uWidth: {value: 7}, uReveal: {value: this.reveal},
        uFrom: {value: this.from}}});
    this.route = new THREE.Mesh(geometry, this.routeMaterial);
    this.route.frustumCulled = false;
    this.route.renderOrder = 5;
    this.scene.add(this.route);
    // In the Atlas, the regions the year went through are lit.
    if (this.atlas) this.atlas.setVisitedRegions(new Set(points.map((point) => this.atlasRegions.idAt(point[0], point[2]))));
    this.resize();
  }

  /** The Galactic Atlas's region at a position (light years), or 0 (in the starfield, always 0). */
  regionAt(pos) {
    return this.atlasRegions && pos ? this.atlasRegions.idAt(pos[0], pos[2]) : 0;
  }

  /** 0..1 of the window at time `t`. */
  progressAt(t) {
    const [start, end] = this.span || [0, 1];
    return Math.min(1, Math.max(0, (t - start) / Math.max(1, end - start)));
  }

  /** Where the route is at `progress` (0..1): the last point at or before it. */
  pointAt(progress) {
    if (!this.points?.length) return null;
    let low = 0, high = this.points.length - 1, found = 0;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (this.progress[middle] <= progress) { found = middle; low = middle + 1; } else high = middle - 1;
    }
    return this.points[found];
  }

  setReveal(progress, from = this.from) {
    this.reveal = progress;
    this.from = from;
    if (this.routeMaterial) { this.routeMaterial.uniforms.uReveal.value = progress; this.routeMaterial.uniforms.uFrom.value = from; }
    const head = this.pointAt(progress);
    if (head && this.headSprite) {
      this.headSprite.position.copy(toScene(head));
      this.headSprite.visible = progress > 0 && progress < 1;
    }
  }

  /** The route drawing itself, to `progress`, over `seconds`. */
  revealTo(progress, seconds = 2) {
    const from = this.reveal;
    return this.animate(seconds, (t) => this.setReveal(from + (progress - from) * t), (t) => t);
  }

  setMarkers(list) {
    for (const marker of this.markers) { this.scene.remove(marker.sprite); marker.label?.remove(); }
    this.markers = (list || []).filter((row) => row.pos).map((row) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: glowSprite(row.colour || "255,240,220"), blending: THREE.AdditiveBlending,
        depthWrite: false, depthTest: false, transparent: true, opacity: 0.9}));
      sprite.position.copy(toScene(row.pos));
      sprite.renderOrder = 7;
      this.scene.add(sprite);
      let label = null;
      if (this.labelLayer && row.label) {
        label = document.createElement("div");
        label.className = `gx-label ${row.kind || ""}`;
        label.textContent = row.label;
        this.labelLayer.append(label);
      }
      return {...row, sprite, label, size: row.size || 0.035};
    });
  }

  focusMarker(id) {
    for (const marker of this.markers) marker.focused = marker.id === id;
    // In the Atlas, the region it's in is picked out too.
    this.atlas?.setRegionState({selected: this.regionAt(this.markers.find((marker) => marker.focused)?.pos)});
  }

  // -- the camera ---------------------------------------------------------------------------------------------------------
  place() {
    const {target, distance, pitch, yaw} = this.view;
    const flat = Math.cos(pitch) * distance;
    this.camera.position.set(target.x + Math.sin(yaw) * flat, target.y + Math.sin(pitch) * distance, target.z + Math.cos(yaw) * flat);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(target);
  }

  /** Fly to a view: {pos (light years) or target (scene), distance (thousands of ly), pitch, yaw} over `seconds`. */
  flyTo(to, seconds = 3) {
    const start = {target: this.view.target.clone(), distance: this.view.distance, pitch: this.view.pitch, yaw: this.view.yaw};
    const target = to.pos ? toScene(to.pos) : to.target ? to.target.clone() : start.target.clone();
    const end = {target, distance: to.distance ?? start.distance, pitch: to.pitch ?? start.pitch, yaw: to.yaw ?? start.yaw};
    let turn = end.yaw - start.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    return this.animate(seconds, (t) => {
      this.view.target.lerpVectors(start.target, end.target, t);
      this.view.distance = Math.exp(Math.log(start.distance) + (Math.log(end.distance) - Math.log(start.distance)) * t);
      this.view.pitch = start.pitch + (end.pitch - start.pitch) * t;
      this.view.yaw = start.yaw + turn * t;
    });
  }

  /** The whole route (or what's drawn of it) in view. */
  fitView({pitch = 1.1, yaw = 0, upTo = 1, margin = 1.35, aspect = this.camera.aspect} = {}) {
    const points = (this.points || []).filter((_, index) => this.progress[index] <= upTo + 1e-9);
    if (!points.length) return {target: new THREE.Vector3(0, 0, -13), distance: 95, pitch: 1.05, yaw};
    const box = new THREE.Box3();
    for (const point of points) box.expandByPoint(toScene(point));
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.z * 1.2, 0.8);
    const fov = (this.camera.fov * Math.PI) / 180;
    const distance = Math.min(140, (span * margin) / (2 * Math.tan(fov / 2)) / Math.max(0.6, Math.min(1.6, aspect)) + 0.4);
    return {target: centre, distance, pitch, yaw};
  }

  /** The whole galaxy, north up: the bubble at the bottom, Beagle Point at the top. */
  galaxyView() {
    return {target: new THREE.Vector3(0, 0, -14), distance: 92, pitch: 1.0, yaw: 0};
  }

  /** North back up (after you've turned the atlas round). */
  north(seconds = 0.9) {
    return this.flyTo({yaw: 0}, seconds);
  }

  animate(seconds, step, curve = ease) {
    return new Promise((resolve) => {
      const tween = {start: performance.now(), seconds: Math.max(0.001, seconds), step, curve, resolve};
      this.tweens.push(tween);
      if (seconds <= 0) { step(1); }
    });
  }

  /** Every tween done now (skipping ahead). */
  settle() {
    for (const tween of this.tweens.splice(0)) { tween.step(1); tween.resolve(); }
  }

  frame(now) {
    if (!this.renderer) return;
    for (const tween of [...this.tweens]) {
      const t = Math.min(1, (now - tween.start) / 1000 / tween.seconds);
      tween.step(tween.curve(t));
      if (t >= 1) { this.tweens.splice(this.tweens.indexOf(tween), 1); tween.resolve(); }
    }
    const dt = Math.min(0.25, Math.max(0, (now - this.clock) / 1000));
    this.clock = now;
    // Riding along with the route as it draws: by time, not by frame, so a slow frame doesn't leave it behind.
    if (this.follow && this.headSprite?.visible) this.view.target.lerp(this.headSprite.position, 1 - Math.exp(-dt * 5));
    this.place();
    // The compass: which way galactic north is (straight up unless you've turned the atlas).
    if (this.compass) this.compass.style.setProperty("--north", `${this.view.yaw}rad`);
    // The core's glow fades as you come close: up near Sagittarius A* it would wash out everything.
    if (this.core) {
      const near = this.camera.position.distanceTo(this.core.position);
      this.core.material.opacity = Math.min(1, Math.max(0.06, (near - 4) / 40));
      this.disc.material.uniforms.uCore.value = Math.min(1, Math.max(0.1, (near - 2) / 30));
    }
    const pulse = 0.75 + 0.25 * Math.sin(now / 420);
    const scale = this.view.distance * 0.045;
    this.headSprite && this.headSprite.scale.setScalar(scale * 0.55 * pulse);
    for (const marker of this.markers) marker.sprite.scale.setScalar(scale * (marker.focused ? 0.9 * pulse : 0.32));
    this.draw(now);
    // Saving the film: the recorder draws this frame (and everything over it) while the picture is still there.
    this.afterRender?.();
    this.placeLabels();
    this.onFrame?.(now);
  }

  /** One frame: in the Atlas look, the Atlas's galaxy first (its camera ours, in light years), then the route over it. */
  draw(now = performance.now()) {
    if (!this.atlas) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const ours = this.camera, theirs = this.atlasCamera;
    ours.updateMatrixWorld();
    theirs.fov = ours.fov;
    theirs.aspect = ours.aspect;
    theirs.near = ours.near * KLY;
    theirs.far = ours.far * KLY;
    theirs.updateProjectionMatrix();
    theirs.position.copy(ours.position).multiplyScalar(KLY);
    theirs.quaternion.copy(ours.quaternion);
    theirs.updateMatrixWorld();
    const height = Math.max(1, this.renderer.domElement.height / this.renderer.getPixelRatio());
    const lyPerPixel = (2 * this.view.distance * KLY * Math.tan((ours.fov * Math.PI) / 360)) / height;
    this.atlas.render(now, {lyPerPixel, replay: 2, motion: true});
    this.renderer.autoClear = false;
    this.renderer.render(this.scene, ours);
    this.renderer.autoClear = true;
  }

  placeLabels() {
    if (!this.labelLayer) return;
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    const point = new THREE.Vector3();
    for (const marker of this.markers) {
      if (!marker.label) continue;
      point.copy(marker.sprite.position).project(this.camera);
      const visible = point.z < 1 && Math.abs(point.x) < 1.1 && Math.abs(point.y) < 1.1 && (marker.focused || this.view.distance < 30 || marker.always);
      marker.label.style.opacity = visible ? "1" : "0";
      marker.label.classList.toggle("focused", Boolean(marker.focused));
      marker.label.style.transform = `translate(${((point.x + 1) / 2) * width}px, ${((1 - point.y) / 2) * height}px)`;
    }
  }

  /** Fits the page, or (while a film is saved) `fixedSize`: [width, height] at one pixel a pixel. */
  resize() {
    if (!this.renderer) return;
    const box = this.canvas.parentElement || this.canvas;
    const [width, height] = this.fixedSize || [Math.max(1, box.clientWidth), Math.max(1, box.clientHeight)];
    const ratio = this.fixedSize ? 1 : Math.min(2, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.routeMaterial) {
      this.routeMaterial.uniforms.uViewport.value.set(width * ratio, height * ratio);
      this.routeMaterial.uniforms.uWidth.value = 7 * ratio;
    }
    if (this.starMaterial) this.starMaterial.uniforms.uPixel.value = ratio;
  }

  // -- the atlas: drag to pan, wheel to zoom, right-drag (or shift) to turn; a click on the route picks its moment --------
  bindControls() {
    let drag = null;
    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    this.canvas.addEventListener("pointerdown", (event) => {
      if (!this.controls) return;
      drag = {x: event.clientX, y: event.clientY, turn: event.button === 2 || event.shiftKey, moved: 0};
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      drag.x = event.clientX; drag.y = event.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      this.settle();
      if (drag.turn) {
        this.view.yaw -= dx * 0.005;
        this.view.pitch = Math.min(1.5, Math.max(0.25, this.view.pitch + dy * 0.004));
      } else {
        const scale = this.view.distance * 0.0016;
        const yaw = this.view.yaw;
        this.view.target.x -= (dx * Math.cos(yaw) + dy * Math.sin(yaw) / Math.max(0.3, Math.sin(this.view.pitch))) * scale;
        this.view.target.z -= (-dx * Math.sin(yaw) + dy * Math.cos(yaw) / Math.max(0.3, Math.sin(this.view.pitch))) * scale;
      }
    });
    this.canvas.addEventListener("pointerup", (event) => {
      if (drag && drag.moved < 4 && this.onPick) this.pick(event);
      drag = null;
    });
    this.canvas.addEventListener("wheel", (event) => {
      if (!this.controls) return;
      event.preventDefault();
      this.settle();
      this.view.distance = Math.min(160, Math.max(0.05, this.view.distance * Math.exp(event.deltaY * 0.0012)));
    }, {passive: false});
  }

  /** The route point nearest a click (within 14 px), as its time. */
  pick(event) {
    if (!this.points?.length) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    const point = new THREE.Vector3();
    let best = null, bestD = 14 * 14;
    for (let index = 0; index < this.points.length; index += 1) {
      if (this.progress[index] > this.reveal + 1e-9) continue;
      point.copy(toScene(this.points[index])).project(this.camera);
      if (point.z > 1) continue;
      const px = ((point.x + 1) / 2) * rect.width, py = ((1 - point.y) / 2) * rect.height;
      const d = (px - x) ** 2 + (py - y) ** 2;
      if (d < bestD) { bestD = d; best = this.points[index]; }
    }
    if (best) this.onPick(best[3], best);
  }

  /** A still of the galaxy at `width` x `height` from `view`, as a canvas (for the poster). */
  still(width, height, view) {
    const saved = {view: {...this.view, target: this.view.target.clone()}};
    this.settle();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.routeMaterial) {
      this.routeMaterial.uniforms.uViewport.value.set(width, height);
      this.routeMaterial.uniforms.uWidth.value = Math.max(7, width / 260);
    }
    if (this.starMaterial) this.starMaterial.uniforms.uPixel.value = Math.max(1, width / 1200);
    Object.assign(this.view, view);
    const head = this.headSprite?.visible;
    if (this.headSprite) this.headSprite.visible = false;
    // The whole route, whatever the atlas was showing.
    const shown = [this.reveal, this.from];
    if (this.routeMaterial) { this.routeMaterial.uniforms.uReveal.value = 1; this.routeMaterial.uniforms.uFrom.value = 0; }
    this.place();
    this.draw();
    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    out.getContext("2d").drawImage(this.renderer.domElement, 0, 0);
    if (this.headSprite) this.headSprite.visible = head;
    if (this.routeMaterial) { this.routeMaterial.uniforms.uReveal.value = shown[0]; this.routeMaterial.uniforms.uFrom.value = shown[1]; }
    Object.assign(this.view, saved.view);
    this.resize();
    return out;
  }
}
