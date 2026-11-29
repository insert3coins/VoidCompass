// The planetarium: you stand at Sol under the whole sky, and each of your constellations hangs in the direction its
// stars really lie (nudged apart where they'd overlap). The Milky Way runs round the middle, brightest toward the core;
// the guides mark galactic latitude and longitude and a few landmarks. Drag to look around, scroll to zoom, click a
// constellation to fly to it, and a star in it to open its night. Three.js, as Void Compass serves it to plugins.
import * as THREE from "/__void/three/three.module.min.js";

const D = self.SkyDraw;
const R = 100;            // the constellations' sphere
const SKY = 900;          // the Milky Way's
const MARKERS = 700;      // the landmarks'
const FOCUSED = 1024;     // the constellation you've flown to, sharp; the rest smaller the more there are
const textureSize = (count) => (count <= 40 ? 512 : count <= 120 ? 384 : 256);
// Where each lies from Sol, and how far (degrees) its label sits above or below it: from Sol, Sagittarius A* and Beagle
// Point are within a degree of each other.
const LANDMARKS = [
  ["SAGITTARIUS A*", [25.2, -20.9, 25900.0], 2.2],
  ["BEAGLE POINT", [-1111.6, -134.2, 65269.8], -2.4],
  ["COLONIA", [-9530.5, -910.3, 19808.1], 2.2],
  ["THE RIM", [0, 0, -1], 2.2],
  ["GALACTIC NORTH", [0, 1, 0], -2.2],
  ["GALACTIC SOUTH", [0, -1, 0], 2.2],
];

export function webgl() {
  try {
    const probe = document.createElement("canvas");
    return Boolean(probe.getContext("webgl2") || probe.getContext("webgl"));
  } catch (_error) {
    return false;
  }
}

/** Game coordinates to the scene's: x mirrored, so the sky reads as it would from Sol (longitude rising to the left). */
const toScene = ([x, y, z]) => new THREE.Vector3(-x, y, z);
const reducedMotion = () => matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// -- the Milky Way, painted once: a band brightest toward the core, its dust lane, a few clouds of colour ------------
function noise3(seed) {
  const rng = D.random(seed);
  const perm = new Uint8Array(512);
  const order = [...Array(256).keys()];
  for (let index = 255; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  for (let index = 0; index < 512; index += 1) perm[index] = order[index & 255];
  const values = Float32Array.from({length: 256}, () => rng());
  const at = (x, y, z) => values[perm[(perm[(perm[x & 255] + y) & 511] + z) & 511]];
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
    const lerp = (a, b, t) => a + (b - a) * t;
    return lerp(
      lerp(lerp(at(xi, yi, zi), at(xi + 1, yi, zi), xf), lerp(at(xi, yi + 1, zi), at(xi + 1, yi + 1, zi), xf), yf),
      lerp(lerp(at(xi, yi, zi + 1), at(xi + 1, yi, zi + 1), xf), lerp(at(xi, yi + 1, zi + 1), at(xi + 1, yi + 1, zi + 1), xf), yf), zf);
  };
}

function milkyWay(width = 1024, height = 512) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  const image = context.createImageData(width, height);
  const data = image.data;
  const clouds = noise3(7);
  const dust = noise3(11);
  const tint = noise3(23);
  const fbm = (noise, x, y, z, octaves) => {
    let sum = 0, weight = 1, total = 0;
    for (let octave = 0; octave < octaves; octave += 1) {
      sum += noise(x, y, z) * weight;
      total += weight;
      x *= 2.03; y *= 2.03; z *= 2.03;
      weight *= 0.5;
    }
    return sum / total;
  };
  for (let row = 0; row < height; row += 1) {
    const lat = (0.5 - (row + 0.5) / height) * Math.PI;
    const cl = Math.cos(lat), sl = Math.sin(lat);
    for (let column = 0; column < width; column += 1) {
      const lon = ((column + 0.5) / width - 0.5) * Math.PI * 2;
      const gx = Math.sin(lon) * cl, gy = sl, gz = Math.cos(lon) * cl;
      const core = Math.exp(-(lon * lon) / 0.55);
      const sigma = 0.085 + 0.12 * core;
      const band = Math.exp(-(lat * lat) / (sigma * sigma));
      const n = fbm(clouds, gx * 3 + 11, gy * 3, gz * 3, 4);
      const lane = Math.exp(-((lat + 0.012 * Math.sin(lon * 4)) ** 2) / (0.016 + 0.02 * core) ** 2)
        * (0.35 + 0.65 * core) * (0.45 + 0.8 * fbm(dust, gx * 9, gy * 9 + 5, gz * 9, 3));
      let glow = band * (0.22 + 0.78 * (0.5 + 0.5 * Math.cos(lon))) * (0.4 + 0.95 * n) * (1 - Math.min(0.85, lane * 0.9)) * 0.55;
      const bulge = Math.exp(-(lon * lon) / 0.09 - (lat * lat) / 0.022) * 0.75 * (0.7 + 0.5 * n) * (1 - Math.min(0.7, lane * 0.7));
      glow += bulge;
      const warm = Math.min(1, core * 0.7 + bulge * 1.4);
      const nebula = Math.max(0, fbm(tint, gx * 5 + 3, gy * 5, gz * 5 + 7, 3) - 0.6) * Math.exp(-(lat * lat) / 0.09);
      const index = (row * width + column) * 4;
      data[index] = Math.min(255, 5 + 255 * glow * (0.62 + 0.38 * warm) + nebula * 260);
      data[index + 1] = Math.min(255, 7 + 255 * glow * (0.66 + 0.2 * warm) + nebula * 60);
      data[index + 2] = Math.min(255, 16 + 255 * glow * (0.86 - 0.22 * warm) + nebula * 150);
      data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

function backdrop() {
  const texture = new THREE.CanvasTexture(milkyWay());
  texture.wrapS = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  const material = new THREE.ShaderMaterial({
    uniforms: {map: {value: texture}},
    vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform sampler2D map; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float lon = atan(-d.x, d.z);
        float lat = asin(clamp(d.y, -1.0, 1.0));
        gl_FragColor = vec4(texture2D(map, vec2(lon / 6.2831853 + 0.5, lat / 3.1415927 + 0.5)).rgb, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY, 64, 32), material);
  mesh.renderOrder = 0;
  return mesh;
}

/** Brighter stars as points that twinkle. */
function starfield() {
  const rng = D.random(97);
  const count = 5200;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const tints = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const palette = ["#9bb0ff", "#cad7ff", "#f8f7ff", "#fff1dc", "#ffd2a1", "#ff9f73"].map((hex) => new THREE.Color(hex));
  for (let index = 0; index < count; index += 1) {
    const near = rng() < 0.55;
    const lat = near ? (rng() + rng() + rng() - 1.5) * 0.3 : Math.asin(rng() * 2 - 1);
    const lon = rng() * Math.PI * 2;
    const point = toScene([Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)]).multiplyScalar(SKY * 0.95);
    positions.set([point.x, point.y, point.z], index * 3);
    const bright = rng() < 0.025;
    sizes[index] = bright ? 2.4 + rng() * 1.4 : 1 + rng() * 0.9;
    const colour = palette[Math.floor(rng() * palette.length)];
    const light = bright ? 0.8 + rng() * 0.2 : 0.25 + rng() * 0.45;
    tints.set([colour.r * light, colour.g * light, colour.b * light], index * 3);
    phases[index] = rng();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("tint", new THREE.BufferAttribute(tints, 3));
  geometry.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: {time: {value: 0}, ratio: {value: 1}},
    vertexShader: `attribute float size; attribute vec3 tint; attribute float phase; uniform float time; uniform float ratio;
      varying vec3 vTint; varying float vGlow;
      void main() {
        vTint = tint;
        vGlow = 0.8 + 0.2 * sin(time * (1.1 + phase * 0.9) + phase * 6.2831853);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * ratio * (0.92 + 0.1 * vGlow) * 2.0;
      }`,
    fragmentShader: `varying vec3 vTint; varying float vGlow;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float core = 1.0 - smoothstep(0.0, 0.35, d);
        float halo = 1.0 - smoothstep(0.0, 1.0, d);
        gl_FragColor = vec4(vTint * vGlow, min(1.0, core + halo * halo * 0.35));
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = 1;
  return points;
}

/** A label that stays the same size on screen however far you zoom (Dome keeps its scale to the field of view). */
function label(text, colour, height = 12) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const px = height * 4;
  const font = `700 ${px}px Consolas, monospace`;
  context.font = font;
  if ("letterSpacing" in context) context.letterSpacing = `${px * 0.2}px`;
  canvas.width = Math.ceil(context.measureText(text).width + px * 2);
  canvas.height = Math.ceil(px * 1.8);
  context.font = font;
  if ("letterSpacing" in context) context.letterSpacing = `${px * 0.2}px`;
  context.shadowColor = "rgba(0, 0, 0, .9)";
  context.shadowBlur = px * 0.25;
  context.fillStyle = colour;
  context.textBaseline = "middle";
  context.fillText(text, px, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: texture, transparent: true, depthWrite: false, depthTest: false, opacity: 0.8}));
  sprite.userData.label = {aspect: canvas.width / canvas.height, height};
  return sprite;
}

/** Galactic latitude and longitude, faint, and the landmarks. */
function guides(colour) {
  const group = new THREE.Group();
  const points = [];
  const equator = [];
  const at = (lon, lat, radius) => toScene([Math.sin(lon) * Math.cos(lat) * radius, Math.sin(lat) * radius, Math.cos(lon) * Math.cos(lat) * radius]);
  const step = Math.PI / 90;
  for (const latDeg of [-60, -30, 30, 60]) {
    const lat = latDeg * Math.PI / 180;
    for (let lon = 0; lon < Math.PI * 2; lon += step) points.push(at(lon, lat, MARKERS), at(lon + step, lat, MARKERS));
  }
  for (let lon = 0; lon < Math.PI * 2; lon += step) equator.push(at(lon, 0, MARKERS), at(lon + step, 0, MARKERS));
  for (let lonDeg = 0; lonDeg < 360; lonDeg += 30) {
    const lon = lonDeg * Math.PI / 180;
    for (let lat = -Math.PI * 0.45; lat < Math.PI * 0.45; lat += step) points.push(at(lon, lat, MARKERS), at(lon, lat + step, MARKERS));
  }
  const material = (opacity) => new THREE.LineBasicMaterial({color: colour, transparent: true, opacity, depthWrite: false});
  const grid = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), material(0.08));
  const middle = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(equator), material(0.2));
  group.add(grid, middle);
  for (let lonDeg = 0; lonDeg < 360; lonDeg += 30) {
    // Galactic longitude rises the other way from the game's x: l = atan2(-x, z).
    const sprite = label(`${lonDeg}°`, "#9fb3c8", 10);
    sprite.position.copy(at(-lonDeg * Math.PI / 180, -0.035, MARKERS));
    group.add(sprite);
  }
  const spots = [];
  for (const [name, position, lift] of LANDMARKS) {
    const at = toScene(position).normalize();
    spots.push(at.clone().multiplyScalar(MARKERS));
    const sprite = label(name, "#ffd27a", 11);
    const up = new THREE.Vector3(0, 1, 0).sub(at.clone().multiplyScalar(at.y));
    if (up.lengthSq() < 1e-6) up.set(0, 0, 1);
    sprite.position.copy(at.clone().add(up.normalize().multiplyScalar(Math.tan(lift * Math.PI / 180))).normalize().multiplyScalar(MARKERS));
    group.add(sprite);
  }
  const marks = new THREE.Points(new THREE.BufferGeometry().setFromPoints(spots),
    new THREE.PointsMaterial({color: "#ffd27a", size: 5, sizeAttenuation: false, transparent: true, opacity: 0.85, depthWrite: false}));
  group.add(marks);
  group.renderOrder = 2;
  return group;
}

/** Each constellation's direction from Sol, nudged apart until none overlaps another. */
function directions(sky, separation) {
  const dirs = sky.map((item) => {
    const centre = item.centre || [0, 0, 0];
    if (Math.hypot(...centre) > 1) return toScene(centre).normalize();
    const rng = D.random(D.seedOf(item.name));
    const lon = rng() * Math.PI * 2;
    const lat = (rng() - 0.5) * 0.8;
    return toScene([Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)]);
  });
  const axis = new THREE.Vector3();
  for (let round = 0; round < 160; round += 1) {
    let moved = false;
    for (let a = 0; a < dirs.length; a += 1) {
      for (let b = a + 1; b < dirs.length; b += 1) {
        const angle = dirs[a].angleTo(dirs[b]);
        if (angle >= separation) continue;
        axis.crossVectors(dirs[a], dirs[b]);
        if (axis.lengthSq() < 1e-10) axis.set(Math.cos(b), Math.sin(b), 0.3).cross(dirs[a]);
        axis.normalize();
        const push = (separation - angle) / 2 + 1e-4;
        dirs[a].applyAxisAngle(axis, -push).normalize();
        dirs[b].applyAxisAngle(axis, push).normalize();
        moved = true;
      }
    }
    // Away from the poles, where "up" turns over.
    for (const dir of dirs) {
      if (Math.abs(dir.y) > 0.92) {
        dir.y = Math.sign(dir.y) * 0.92;
        dir.normalize();
      }
    }
    if (!moved) break;
  }
  return dirs;
}

export class Dome {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: "low-power"});
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.1, 3000);
    this.view = {yaw: 0, pitch: 0.12, fov: 62};
    this.goal = null;
    this.items = [];
    this.focused = -1;
    this.picked = "";
    this.options = {};
    this.guides = null;
    this.angle = 0.25;
    this.idleSince = performance.now();
    this.raycaster = new THREE.Raycaster();
    this.scene.add(backdrop());
    this.stars = starfield();
    this.scene.add(this.stars);
    this.listen();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement || canvas);
    document.addEventListener("visibilitychange", () => this.start());
    this.start();
  }

  setGuides(on, colour = "#9fb3c8") {
    if (this.guides) {
      this.scene.remove(this.guides);
      this.guides = null;
    }
    if (on) {
      this.guides = guides(colour);
      this.scene.add(this.guides);
    }
  }

  /** The constellations, and how they're drawn: {names, designations, accent, text, drift}. */
  setSky(sky, options = {}) {
    const same = this.items.length === sky.length && this.items.every((entry, index) => entry.item.name === sky[index].name
      && entry.item.stars.length === sky[index].stars.length);
    this.options = options;
    if (same) {
      this.items.forEach((entry, index) => { entry.item = sky[index]; });
      this.redraw();
      return;
    }
    for (const entry of this.items) {
      this.scene.remove(entry.mesh);
      entry.texture.dispose();
      entry.mesh.geometry.dispose();
      entry.mesh.material.dispose();
    }
    const count = sky.length;
    this.angle = (count <= 12 ? 20 : count <= 40 ? 15 : count <= 100 ? 11 : Math.max(6, 1100 / count)) * Math.PI / 180;
    const dirs = directions(sky, this.angle * 0.78);
    const size = 2 * R * Math.tan(this.angle / 2);
    this.small = textureSize(count);
    this.items = sky.map((item, index) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = this.small;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
        map: texture, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending}));
      mesh.position.copy(dirs[index]).multiplyScalar(R);
      mesh.lookAt(0, 0, 0);
      mesh.renderOrder = 3;
      mesh.userData.index = index;
      this.scene.add(mesh);
      return {item, canvas, context: canvas.getContext("2d"), texture, mesh, dir: dirs[index], hits: []};
    });
    if (this.focused >= count) this.focused = -1;
    this.redraw();
  }

  draw(index, progress = 1) {
    const entry = this.items[index];
    if (!entry) return;
    const focused = index === this.focused;
    const wanted = focused ? FOCUSED : this.small;
    if (entry.canvas.width !== wanted) {
      // A texture of a new size is a new texture.
      entry.canvas.width = entry.canvas.height = wanted;
      entry.texture.dispose();
      entry.texture = new THREE.CanvasTexture(entry.canvas);
      entry.texture.colorSpace = THREE.SRGBColorSpace;
      entry.texture.anisotropy = 4;
      entry.mesh.material.map = entry.texture;
      entry.mesh.material.needsUpdate = true;
    }
    entry.hits = D.drawDome(entry.context, entry.item, wanted, {...this.options, focused, progress,
      labels: focused, textScale: 1.7, focus: focused ? this.picked : ""});
    entry.mesh.material.opacity = this.focused < 0 || focused ? 1 : 0.55;
    entry.texture.needsUpdate = true;
  }

  redraw() {
    this.items.forEach((_entry, index) => this.draw(index));
  }

  /** Fly to a constellation (or, with -1, back to the whole sky). */
  focus(index, fly = true) {
    const before = this.focused;
    this.focused = index >= 0 && index < this.items.length ? index : -1;
    if (before !== this.focused) this.picked = "";
    this.redraw();
    if (!fly) return;
    if (this.focused < 0) {
      this.flyTo(this.view.yaw, 0.12, 62);
      return;
    }
    const dir = this.items[this.focused].dir;
    this.flyTo(Math.atan2(dir.x, dir.z), Math.asin(Math.max(-1, Math.min(1, dir.y))), Math.max(14, Math.min(60, this.angle * 180 / Math.PI * 1.45)));
  }

  pick(key) {
    this.picked = key || "";
    if (this.focused >= 0) this.draw(this.focused);
  }

  flyTo(yaw, pitch, fov, ms = 1300) {
    let turn = yaw - this.view.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const quick = reducedMotion();
    this.goal = {from: {...this.view}, to: {yaw: this.view.yaw + turn, pitch, fov}, start: performance.now(), ms: quick ? 1 : ms};
  }

  zoom(factor) {
    this.goal = null;
    this.view.fov = Math.max(12, Math.min(85, this.view.fov * factor));
  }

  /** The lines drawn again, in the order you flew them. */
  trace() {
    const index = this.focused;
    const entry = this.items[index];
    if (!entry || reducedMotion()) return;
    const length = Math.max(2400, (entry.item.lines || []).length * 650);
    const start = performance.now();
    cancelAnimationFrame(this.tracing || 0);
    const step = (now) => {
      const progress = Math.min(1, (now - start) / length);
      this.draw(index, progress);
      if (progress < 1 && this.focused === index) this.tracing = requestAnimationFrame(step);
    };
    this.tracing = requestAnimationFrame(step);
  }

  resize() {
    const box = this.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(box.width));
    const height = Math.max(1, Math.round(box.height));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.stars.material.uniforms.ratio.value = this.renderer.getPixelRatio();
  }

  // -- looking around ----------------------------------------------------------------------------------------------
  hit(event) {
    const box = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2((event.clientX - box.left) / box.width * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const found = this.raycaster.intersectObjects(this.items.map((entry) => entry.mesh), false);
    for (const hit of found) {
      const index = hit.object.userData.index;
      const entry = this.items[index];
      const size = entry.canvas.width;
      const x = hit.uv.x * size;
      const y = (1 - hit.uv.y) * size;
      const star = entry.hits.find((spot) => Math.hypot(spot.x - x, spot.y - y) <= Math.max(size * 0.018, spot.r * 3));
      // The square around a constellation is mostly empty: only its stars, lines and name count as it.
      if (star || (x > size * 0.12 && x < size * 0.88 && y > size * 0.08 && y < size * 0.98)) {
        return {index, star: star || null, x: event.clientX - box.left, y: event.clientY - box.top};
      }
    }
    return {index: -1, star: null, x: event.clientX - box.left, y: event.clientY - box.top};
  }

  listen() {
    const canvas = this.canvas;
    let drag = null;
    canvas.addEventListener("pointerdown", (event) => {
      drag = {x: event.clientX, y: event.clientY, yaw: this.view.yaw, pitch: this.view.pitch, moved: false};
      canvas.setPointerCapture(event.pointerId);
      this.idleSince = performance.now();
    });
    canvas.addEventListener("pointermove", (event) => {
      if (drag) {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (Math.hypot(dx, dy) > 4) drag.moved = true;
        if (drag.moved) {
          const perPixel = this.view.fov * Math.PI / 180 / Math.max(1, canvas.clientHeight);
          this.goal = null;
          this.view.yaw = drag.yaw + dx * perPixel;
          this.view.pitch = Math.max(-1.45, Math.min(1.45, drag.pitch + dy * perPixel));
          this.idleSince = performance.now();
          this.handlers.onHover?.(null);
          canvas.style.cursor = "grabbing";
        }
        return;
      }
      const found = this.hit(event);
      canvas.style.cursor = found.index >= 0 ? "pointer" : "grab";
      this.handlers.onHover?.(found.index >= 0 ? found : null);
    });
    canvas.addEventListener("pointerup", (event) => {
      const was = drag;
      drag = null;
      canvas.style.cursor = "grab";
      if (!was || was.moved) return;
      const found = this.hit(event);
      if (found.index < 0) return;
      if (found.index === this.focused && found.star) this.handlers.onStar?.(found.star.key);
      else this.handlers.onFocus?.(found.index);
    });
    canvas.addEventListener("pointerleave", () => this.handlers.onHover?.(null));
    canvas.addEventListener("dblclick", (event) => {
      if (this.hit(event).index < 0) this.handlers.onFocus?.(-1);
    });
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      this.zoom(1.12 ** (event.deltaY / 100));
      this.idleSince = performance.now();
    }, {passive: false});
  }

  start() {
    if (this.running || document.hidden) return;
    this.running = true;
    let last = performance.now();
    const frame = (now) => {
      if (document.hidden) {
        this.running = false;
        return;
      }
      const seconds = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (this.goal) {
        const t = Math.min(1, (now - this.goal.start) / this.goal.ms);
        const k = ease(t);
        for (const key of ["yaw", "pitch", "fov"]) this.view[key] = this.goal.from[key] + (this.goal.to[key] - this.goal.from[key]) * k;
        if (t >= 1) this.goal = null;
      } else if (this.options.drift !== false && this.focused < 0 && !reducedMotion() && now - this.idleSince > 6000) {
        this.view.yaw += seconds * 0.012;
      }
      const {yaw, pitch, fov} = this.view;
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      this.stars.material.uniforms.time.value = now / 1000;
      if (this.guides) {
        // Labels the same size on screen at any zoom: so many pixels tall, whatever the field of view.
        const perPixel = 2 * Math.tan(fov * Math.PI / 360) * MARKERS / Math.max(1, this.canvas.clientHeight);
        for (const sprite of this.guides.children) {
          const sized = sprite.userData.label;
          if (sized) sprite.scale.set(sized.height * 1.8 * perPixel * sized.aspect, sized.height * 1.8 * perPixel, 1);
        }
      }
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}
