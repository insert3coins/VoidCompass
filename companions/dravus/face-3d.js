// Magos Dravus Haeloch, as a bust (Three.js; Void Compass serves its own copy to plugins at /__void/three/).
// A tall Mars-red hood printed with a toothed band and the cog-and-skull; in its shadow, a mask: a great red optic with a
// cross-hair whose iris breathes and snaps shut, three cyan optics, a grille that glows as he speaks (binaric cant
// drifting from it), ribbed hoses looping from it and down to the bronze plate on his chest; purity seals; a servo-skull
// on an arm over his right shoulder; his staff, the cog-and-skull on its head and a power cell glowing in it; a world in
// light over his other hand. The cloth, mask, plate and skulls are sculpted in numbers (shapes.js, sculpt.js, bust.js)
// by a worker the first time, then kept in his cache (vc.cache) from one run to the next; the prints are drawn here
// too (prints.js). No model files, and none of it is anyone else's sculpt or art.
// Tertius, his servo-skull, is his familiar: when it's Tertius's turn to speak, the skull chatters and its optics
// flare, and the cant drifts from it instead of from the grille.
// He's framed as the crew are (Void Compass's own companion-frame.js, served to plugins at /__void/crew/): dark glass
// behind him and the steel bezel round him, its light in his optic's colour, brighter as he speaks.
// His mood colours the great optic: red when calm, gold when pleased (the staff's cog glows), cyan when curious (the
// servo-skull leans in, the world turns faster), amber when uneasy, a hard pulsing red when alarmed, dim when sombre.
import * as THREE from "/__void/three/three.module.min.js";
import {RED, SOURCES, sculptAll} from "./bust.js";
import {clamp, front, slope, smoothstep} from "./sculpt.js";
import * as shape from "./shapes.js";
import {emblem, parchment, printedCloth, reticle, world} from "./prints.js";
import {cog, gripHand, hologram, hose, lay, layBend, link, palmHand, seal, shaded, staff} from "./parts.js";

const TAU = Math.PI * 2;
const MOODS = [
  {words: /alarm|alert|danger|angry|urgent|warn|fear/, optic: 0xff2414, cog: 0.15, iris: 0.55, spin: 2.4, pulse: 1, lean: 0},
  {words: /concern|worr|uneasy|low|tense|nervous|unsure/, optic: 0xffa424, cog: 0.1, iris: 0.8, spin: 0.8, pulse: 0, lean: 0},
  {words: /curious|interest|wonder|intrigu|puzzl/, optic: 0x5ff6ff, cog: 0.3, iris: 1.18, spin: 1.9, pulse: 0, lean: 1},
  {words: /sad|somb|tired|grief|weary|lonely/, optic: 0x8a1c10, cog: 0.04, iris: 0.8, spin: 0.4, pulse: 0, lean: 0},
  {words: /pleased|happy|proud|warm|delight|devout|glad|excited|joy/, optic: 0xffc24a, cog: 0.8, iris: 1.06, spin: 1.3, pulse: 0, lean: 0},
];
const CALM = {optic: 0xff3a24, cog: 0.2, iris: 1, spin: 1, pulse: 0, lean: 0};
const CYAN = 0x45e8ff;
const GLYPHS = ["0", "1", "01", "10", "011", "110", "1001", "0110"];

function moodOf(name) {
  const words = String(name || "").toLowerCase();
  return MOODS.find((mood) => mood.words.test(words)) || CALM;
}

// A soft round spot: the glows and the haze.
function spot(size = 64) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const fill = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fill.addColorStop(0, "rgba(255,255,255,1)");
  fill.addColorStop(0.35, "rgba(255,255,255,0.5)");
  fill.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fill;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// A word of binaric cant, as a texture (white: the sprite's colour tints it).
function glyph(text) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  g.font = "bold 42px Consolas, monospace";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#ffffff";
  g.fillText(text, 64, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// -- his sculpted parts: kept from last time if nothing they're made from has changed; otherwise sculpted by a worker
//    (or here, if a worker can't start), then kept: one block of bytes in his cache (vc.cache), a little JSON saying
//    which source it was made from and where each array is, then the arrays -----------------------------------------
const KEPT = "bust";
const KINDS = {Float32Array, Uint16Array, Uint32Array};
async function fingerprint() {
  try {
    const texts = await Promise.all(SOURCES.map((name) =>
      fetch(new URL(`./${name}`, import.meta.url)).then((reply) => (reply.ok ? reply.text() : Promise.reject(new Error(name))))));
    let hash = 0x811c9dc5;
    for (const text of texts) {
      for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    }
    return `bust-${hash.toString(16)}`;
  } catch {
    return null;
  }
}

function pack(key, meshes) {
  const chunks = [];
  let size = 0;
  const place = (array) => {
    chunks.push([size, array]);
    const at = size;
    size += Math.ceil(array.byteLength / 4) * 4;
    return [at, array.length, array.constructor.name];
  };
  const parts = {};
  for (const [name, mesh] of Object.entries(meshes)) {
    parts[name] = {count: mesh.count, position: place(mesh.position), normal: place(mesh.normal), color: mesh.color ? place(mesh.color) : null,
      index: place(mesh.index),
      extras: Object.fromEntries(Object.entries(mesh.extras || {}).map(([extra, row]) => [extra, {size: row.size, values: place(row.values)}]))};
  }
  const head = new TextEncoder().encode(JSON.stringify({key, parts}));
  const start = Math.ceil((4 + head.length) / 4) * 4;
  const bytes = new Uint8Array(start + size);
  new DataView(bytes.buffer).setUint32(0, head.length, true);
  bytes.set(head, 4);
  for (const [at, array] of chunks) bytes.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), start + at);
  return bytes;
}

function unpack(buffer, key) {
  const length = new DataView(buffer).getUint32(0, true);
  const {key: madeFrom, parts} = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)));
  if (madeFrom !== key) return null;           // made from other words: sculpted again
  const start = Math.ceil((4 + length) / 4) * 4;
  const view = (row) => (row ? new KINDS[row[2]](buffer, start + row[0], row[1]) : null);
  return Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, {count: part.count, position: view(part.position),
    normal: view(part.normal), color: view(part.color), index: view(part.index),
    extras: Object.fromEntries(Object.entries(part.extras).map(([extra, row]) => [extra, {size: row.size, values: view(row.values)}]))}]));
}

async function recall(key) {
  try {
    const kept = await globalThis.vc?.cache?.get(KEPT);
    return kept ? unpack(kept, key) : null;
  } catch {
    return null;
  }
}

function keep(key, meshes) {
  try {
    const cache = globalThis.vc?.cache;
    if (cache) cache.set(KEPT, pack(key, meshes)).catch(() => {});
  } catch {
    // Not kept: he's sculpted again next time.
  }
}

function inWorker() {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./sculptor.js", import.meta.url), {type: "module"});
    const done = (settle, value) => {
      clearTimeout(timer);
      worker.terminate();
      settle(value);
    };
    const timer = setTimeout(() => done(reject, new Error("the sculptor took too long")), 60000);
    worker.onmessage = ({data}) => done(resolve, data);
    worker.onerror = (event) => {
      event.preventDefault();
      done(reject, new Error(event.message || "the sculptor didn't start"));
    };
    worker.postMessage("sculpt");
  });
}

async function sculpted() {
  const key = await fingerprint();
  const kept = key ? await recall(key) : null;
  if (kept) return kept;
  let meshes;
  try {
    meshes = await inWorker();
  } catch {
    meshes = sculptAll();
  }
  if (key) keep(key, meshes);
  return meshes;
}

function fill(geometry, mesh) {
  geometry.setAttribute("position", new THREE.BufferAttribute(mesh.position, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(mesh.normal, 3));
  if (mesh.color) geometry.setAttribute("color", new THREE.BufferAttribute(mesh.color, 3));
  for (const [name, extra] of Object.entries(mesh.extras || {})) geometry.setAttribute(name, new THREE.BufferAttribute(extra.values, extra.size));
  geometry.setIndex(new THREE.BufferAttribute(mesh.index, 1));
  geometry.computeBoundingSphere();
}

// Something for polished metal to reflect: a dark room, a warm light high on the left, a cold strip behind on the
// right, red light rising from below.
function studio(renderer) {
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 12), new THREE.MeshBasicMaterial({color: 0x0b0909, side: THREE.BackSide})));
  const panel = (hex, power, width, height, x, y, z) => {
    const light = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({color: new THREE.Color(hex).multiplyScalar(power), side: THREE.DoubleSide}));
    light.position.set(x, y, z);
    light.lookAt(0, 0, 0);
    room.add(light);
  };
  panel(0xffe0c4, 9, 6, 4, -6, 8, 7);
  panel(0xa8c8ff, 4, 2.5, 9, 8, 3, -6);
  panel(0xff4a2a, 1.3, 12, 3, 0, -8, 3);
  panel(0xffffff, 1.4, 4, 1.5, 3, 6, 8);
  const generator = new THREE.PMREMGenerator(renderer);
  const map = generator.fromScene(room, 0.035).texture;
  generator.dispose();
  return map;
}

export function start(host, onState, talkTime) {
  performance.mark("dravus:start");
  const renderer = new THREE.WebGLRenderer({alpha: true, antialias: true});
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.environment = studio(renderer);
  scene.environmentIntensity = 0.32;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  camera.position.set(0, 0.05, 7.1);
  camera.lookAt(0, -0.1, 0);

  // -- what he's made of ----------------------------------------------------------------------------------------
  const cloth = printedCloth(emblem(), {color: new THREE.Color(RED), sheen: 0.3, sheenColor: new THREE.Color(0xb83a2a)});
  const cast = (metalness, roughness) => new THREE.MeshStandardMaterial({vertexColors: true, metalness, roughness});
  const ironCast = cast(0.8, 0.42);
  const bronzeCast = cast(1, 0.36);
  const boneCast = cast(0, 0.6);
  const goldBone = cast(1, 0.32);
  const m = {
    iron: new THREE.MeshStandardMaterial({color: 0x4a4d54, metalness: 0.9, roughness: 0.4}),
    dark: new THREE.MeshStandardMaterial({color: 0x16171b, metalness: 0.7, roughness: 0.5}),
    brass: new THREE.MeshStandardMaterial({color: 0xa57d42, metalness: 1, roughness: 0.38}),
    gold: new THREE.MeshStandardMaterial({color: 0xd4a95c, metalness: 1, roughness: 0.28}),
    ribbed: new THREE.MeshStandardMaterial({color: 0xffffff, metalness: 0.85, roughness: 0.42}),
    wax: new THREE.MeshStandardMaterial({color: 0x6c0d0f, metalness: 0, roughness: 0.3}),
    cog: new THREE.MeshStandardMaterial({color: 0x9a7438, metalness: 1, roughness: 0.42, emissive: new THREE.Color(0xffa830), emissiveIntensity: CALM.cog}),
    cell: new THREE.MeshBasicMaterial({color: CYAN, toneMapped: false}),
    bone: boneCast,
    paper: (map) => new THREE.MeshStandardMaterial({map, metalness: 0, roughness: 0.9, side: THREE.DoubleSide}),
  };
  const soft = spot();
  const glow = (colour, opacity) => new THREE.Sprite(new THREE.SpriteMaterial({
    map: soft, color: colour, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity}));
  m.cellGlow = glow(CYAN, 0.7).material;
  const eyeColour = new THREE.Color(CALM.optic);
  const frameColour = {value: new THREE.Color(CALM.optic)};
  const frameEnergy = {value: 0};
  const glassScene = new THREE.Scene();
  const bezelScene = new THREE.Scene();
  let frameCamera = null;
  import("/__void/crew/companion-frame.js").then(({createCompanionFrame, COMPANION_EXTENT}) => {
    const extent = COMPANION_EXTENT;
    frameCamera = new THREE.OrthographicCamera(-extent, extent, extent, -extent, 0.1, 20);
    frameCamera.position.z = 5;
    const [glass, bezel] = createCompanionFrame({colour: frameColour, energy: frameEnergy, opening: 0}).children;
    glassScene.add(glass);
    bezelScene.add(bezel);
    performance.mark("dravus: framed");
  }).catch(() => { /* an older Void Compass: he's unframed */ });
  const goal = new THREE.Color(CALM.optic);
  const lens = new THREE.MeshBasicMaterial({color: eyeColour, map: reticle(), toneMapped: false});
  const cyanLens = new THREE.MeshBasicMaterial({color: CYAN, toneMapped: false});
  const redLens = new THREE.MeshBasicMaterial({color: 0xff3b2f, toneMapped: false});
  const blueLens = new THREE.MeshBasicMaterial({color: 0x66a8ff, toneMapped: false});

  const toward = ([x, y, z]) => new THREE.Vector3(x, y, z);

  // -- light ------------------------------------------------------------------------------------------------------
  scene.add(new THREE.HemisphereLight(0x6a5a5a, 0x120606, 0.12));
  const key = new THREE.DirectionalLight(0xffe0c0, 2.6);
  key.position.set(-2.6, 4.0, 4.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 1, far: 14});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 3;
  const redRim = new THREE.DirectionalLight(0xff3018, 2.2);
  redRim.position.set(-3.5, 1.5, -3);
  const coldRim = new THREE.DirectionalLight(0x8fb8ff, 1.3);
  coldRim.position.set(3.5, 2.5, -3.5);
  scene.add(key, redRim, coldRim);
  // He's shown once his sculpted parts are in.
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  const haze = glow(0x5a0c08, 0.5);
  haze.scale.set(3.6, 3.6, 1);
  haze.position.set(0, 0.3, -1.4);
  root.add(haze);

  // -- the sculpted parts (filled in as they come: see sculpted()) --------------------------------------------------
  const body = new THREE.Group();
  root.add(body);
  const head = new THREE.Group();
  head.position.set(shape.HEAD.x, shape.HEAD.y, shape.HEAD.z);
  head.scale.setScalar(shape.HEAD.size);
  body.add(head);
  const forms = Object.fromEntries(["hood", "mask", "robes", "plate", "skull"].map((name) => [name, new THREE.BufferGeometry()]));
  head.add(shaded(forms.hood, cloth), shaded(forms.mask, ironCast));
  body.add(shaded(forms.robes, cloth), shaded(forms.plate, bronzeCast));
  const skullShape = forms.skull;

  // -- his mask: the great optic (red, a cross-hair), the three cyan optics, the grille, the hoses -------------------
  const onMask = (x, y) => front(shape.mask, x, y, 0.6, -0.1, 0.003) ?? 0.3;
  const eye = new THREE.Group();
  eye.position.set(-0.15, 0.07, onMask(-0.15, 0.07) - 0.02);
  const housing = shaded(new THREE.CylinderGeometry(0.124, 0.138, 0.17, 36), m.brass);
  housing.rotation.x = Math.PI / 2;
  housing.position.z = 0.055;
  const bezel = shaded(new THREE.TorusGeometry(0.12, 0.019, 10, 44), m.gold);
  bezel.position.z = 0.142;
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.108, 44), lens);
  glass.position.z = 0.143;
  const PUPILS = Array.from({length: 26}, (_, i) => new THREE.RingGeometry(0.002 + i * 0.0042, 0.11, 44, 1));
  const iris = new THREE.Mesh(PUPILS[18], m.dark);
  iris.position.z = 0.145;
  const eyeGlow = glow(eyeColour, 0.7);
  eyeGlow.scale.set(0.6, 0.6, 1);
  eyeGlow.position.z = 0.2;
  eye.add(housing, bezel, glass, iris, eyeGlow);
  head.add(eye);
  const eyeLight = new THREE.PointLight(eyeColour, 1.0, 1.5, 2);
  eyeLight.position.set(-0.15, 0.07, 0.86);
  head.add(eyeLight);
  const setPupil = (radius) => { iris.geometry = PUPILS[Math.max(0, Math.min(25, Math.round((radius - 0.002) / 0.0042)))]; };

  const cluster = new THREE.Group();
  cluster.position.set(0.16, 0.08, onMask(0.16, 0.08) - 0.02);
  cluster.rotation.y = 0.18;
  const clusterBody = shaded(new THREE.CylinderGeometry(0.104, 0.116, 0.12, 30), m.brass);
  clusterBody.rotation.x = Math.PI / 2;
  clusterBody.position.z = 0.045;
  const clusterFace = new THREE.Mesh(new THREE.CircleGeometry(0.095, 30), m.dark);
  clusterFace.position.z = 0.106;
  cluster.add(clusterBody, clusterFace);
  const cyanHalos = [[-0.035, 0.03, 0.031], [0.037, 0.025, 0.028], [0.0, -0.037, 0.029]].map(([x, y, r]) => {
    const barrel = shaded(new THREE.CylinderGeometry(r + 0.009, r + 0.011, 0.045, 18), m.iron);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(x, y, 0.118);
    const optic = new THREE.Mesh(new THREE.CircleGeometry(r, 20), cyanLens);
    optic.position.set(x, y, 0.142);
    const halo = glow(CYAN, 0.55);
    halo.scale.set(r * 6, r * 6, 1);
    halo.position.set(x, y, 0.17);
    cluster.add(barrel, optic, halo);
    return halo;
  });
  head.add(cluster);
  const cyanLight = new THREE.PointLight(CYAN, 0.5, 0.8, 2);
  cyanLight.position.set(0.16, 0.08, 0.7);
  head.add(cyanLight);

  // The grille: a bronze frame, upright slats, and a light behind them that rises as he speaks.
  const grille = new THREE.Group();
  grille.position.set(0, -0.15, onMask(0, -0.15) + 0.0);
  grille.add(shaded(new THREE.BoxGeometry(0.22, 0.23, 0.07), m.brass));
  const voxLight = new THREE.MeshBasicMaterial({color: eyeColour, toneMapped: false, transparent: true, opacity: 0.2});
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.18), voxLight);
  plate.position.z = 0.0362;
  grille.add(plate);
  for (let i = 0; i < 6; i++) {
    const slat = shaded(new THREE.BoxGeometry(0.014, 0.18, 0.022), m.iron);
    slat.position.set(-0.07 + i * 0.028, 0, 0.046);
    grille.add(slat);
  }
  const voxGlow = glow(eyeColour, 0);
  voxGlow.scale.set(0.42, 0.42, 1);
  voxGlow.position.z = 0.1;
  grille.add(voxGlow);
  head.add(grille);
  // A ladder of bronze down from the grille, studs along the brow, a collar round the neck.
  for (const side of [-1, 1]) {
    const rail = shaded(new THREE.BoxGeometry(0.014, 0.22, 0.02), m.brass);
    rail.position.set(side * 0.035, -0.36, onMask(0, -0.36) + 0.025);
    head.add(rail);
  }
  for (let i = 0; i < 5; i++) {
    const rung = shaded(new THREE.BoxGeometry(0.07, 0.012, 0.016), m.iron);
    rung.position.set(0, -0.28 - i * 0.04, onMask(0, -0.28 - i * 0.04) + 0.025);
    head.add(rung);
  }
  for (let i = 0; i < 6; i++) {
    const x = -0.2 + i * 0.08;
    const stud = shaded(new THREE.SphereGeometry(0.014, 10, 8), m.gold);
    stud.position.set(x, 0.27, (front(shape.mask, x, 0.27, 0.6, -0.1, 0.003) ?? 0.3) + 0.002);
    head.add(stud);
  }
  const collar = shaded(new THREE.TorusGeometry(0.26, 0.045, 10, 40), m.brass);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, -0.5, 0.02);
  head.add(collar);
  // The hoses: one looping from each side of the grille and back under it.
  for (const side of [-1, 1]) {
    const loop = new THREE.CatmullRomCurve3([[0.11, -0.07, 0.46], [0.24, -0.05, 0.41], [0.34, -0.17, 0.36], [0.33, -0.32, 0.36],
      [0.21, -0.4, 0.42], [0.11, -0.31, 0.48]].map(([x, y, z]) => new THREE.Vector3(side * x, y, z)));
    const rings = hose(34, 0.04, 0.016, m.ribbed);
    lay(rings, loop);
    head.add(rings);
  }

  // -- his throat, iron ringed in brass, and a collar of brass where his capelet closes round it -------------------
  const throat = shaded(new THREE.CylinderGeometry(0.26, 0.34, 0.4, 24), m.dark);
  throat.position.set(0, -0.15, 0.06);
  body.add(throat);
  for (const [y, r] of [[-0.02, 0.275], [-0.13, 0.3], [-0.24, 0.32]]) {
    const ring = shaded(new THREE.TorusGeometry(r, 0.02, 8, 32), m.brass);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, y, 0.06);
    body.add(ring);
  }
  const collarRing = shaded(new THREE.TorusGeometry(0.6, 0.075, 12, 56), new THREE.MeshStandardMaterial({color: 0xb08a4c, metalness: 1, roughness: 0.55}));
  collarRing.rotation.x = Math.PI / 2;
  collarRing.scale.set(1, 0.83, 1);
  collarRing.position.set(0, -0.34, -0.083);
  body.add(collarRing);

  // -- the bronze plate's cog-and-skull, its rivets, hoses down from his mask into it -----------------------------
  const onChest = (x, y) => Math.max(front(shape.chest, x, y, 1.5, 0, 0.004) ?? 0.6, front(shape.gorget, x, y, 1.5, 0.15, 0.004) ?? 0);
  const badge = new THREE.Group();
  badge.position.set(0, -0.84, onChest(0, -0.84) + 0.03);
  badge.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), toward(slope(shape.chest, 0, -0.84, onChest(0, -0.84) - 0.05)));
  badge.add(cog(0.15, 0.11, 10, 0.04, 0.045, m.brass));
  const badgeSkull = shaded(skullShape, goldBone);
  badgeSkull.scale.setScalar(0.62);
  badgeSkull.position.z = 0.02;
  badge.add(badgeSkull);
  body.add(badge);
  const rivets = new THREE.InstancedMesh(new THREE.SphereGeometry(0.013, 8, 6), m.gold, 22);
  let rivet = 0;
  const pin = new THREE.Matrix4();
  for (let i = 0; i < 7; i++) {
    const y = -0.58 - i * 0.085;
    for (const side of [-1, 1]) {
      const x = side * (0.3 - 0.2 * smoothstep(-0.72, -1.12, y) - 0.026);
      rivets.setMatrixAt(rivet++, pin.makeTranslation(x, y, (front(shape.gorget, x, y, 1.5, 0.15, 0.003) ?? 0.7) + 0.004));
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = -0.21 + i * 0.06;
    rivets.setMatrixAt(rivet++, pin.makeTranslation(x, -0.566, (front(shape.gorget, x, -0.566, 1.5, 0.15, 0.003) ?? 0.7) + 0.004));
  }
  rivets.count = rivet;
  body.add(rivets);
  const downHoses = [-1, 1].map((side) => {
    const rings = hose(22, 0.03, 0.013, m.ribbed);
    body.add(rings);
    return {rings, side, from: new THREE.Vector3(), bend: new THREE.Vector3(),
      to: new THREE.Vector3(side * 0.24, -0.58, onChest(side * 0.24, -0.58) + 0.02)};
  });

  // -- purity seals down his chest --------------------------------------------------------------------------------
  const scrolls = [0, 1, 2].map(parchment);
  const seals = [[-0.38, -0.7, 0.44], [-0.13, -1.08, 0.34], [0.13, -1.1, 0.4], [0.38, -0.72, 0.48], [0.56, -0.98, 0.32]].map(([x, y, length], index) => {
    const {group, hang} = seal(m, scrolls[index % scrolls.length], length);
    const z = onChest(x, y);
    group.position.set(x, y, z + 0.004);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), toward(slope(shape.chest, x, y, z - 0.03)));
    body.add(group);
    return hang;
  });

  // -- the staff, in his left hand (your right) ---------------------------------------------------------------------
  const rod = staff(m, skullShape);
  rod.group.position.set(0.88, -0.16, 0.44);
  rod.group.rotation.z = -0.04;
  body.add(rod.group);
  const grip = gripHand(m);
  grip.position.y = -0.56;
  rod.group.add(grip);
  const cellLight = new THREE.PointLight(CYAN, 1.4, 1.6, 2);
  cellLight.position.y = 0.48;
  rod.group.add(cellLight);

  // -- the world in light over his right hand (your left) ------------------------------------------------------------
  const palm = palmHand(m);
  palm.hand.position.set(-0.72, -1.17, 0.58);
  palm.hand.rotation.set(0.1, -0.9, 0.15);
  body.add(palm.hand);
  const holo = hologram(0x46b4ff, world(), soft);
  holo.group.position.set(-0.72, -0.91, 0.62);
  body.add(holo.group);
  const holoLight = new THREE.PointLight(0x3a9cff, 0.5, 1.0, 2);
  holoLight.position.set(-0.72, -0.91, 0.78);
  body.add(holoLight);

  // -- the servo-skull, on an arm over his right shoulder (your left) ----------------------------------------------
  const arm = new THREE.Group();
  arm.position.set(-0.6, -0.42, -0.36);
  body.add(arm);
  const elbowAt = new THREE.Vector3(-0.3, 0.6, 0.12);
  const mountAt = new THREE.Vector3(-0.26, 1.06, 0.36);
  arm.add(shaded(new THREE.SphereGeometry(0.08, 16, 12), m.brass));
  arm.add(link(new THREE.Vector3(0, 0, 0), elbowAt, 0.085, m.iron));
  const elbowJoint = shaded(new THREE.SphereGeometry(0.06, 14, 10), m.brass);
  elbowJoint.position.copy(elbowAt);
  arm.add(elbowJoint, link(elbowAt, mountAt, 0.065, m.iron));
  for (const offset of [-0.05, 0.05]) {
    const cable = new THREE.CatmullRomCurve3([new THREE.Vector3(offset, 0.05, -0.05), elbowAt.clone().add(new THREE.Vector3(offset - 0.06, 0, -0.04)),
      mountAt.clone().add(new THREE.Vector3(offset, -0.08, -0.06))]);
    const rings = hose(30, 0.026, 0.011, m.ribbed, 7);
    lay(rings, cable);
    arm.add(rings);
  }
  const skull = new THREE.Group();
  skull.position.copy(mountAt).add(new THREE.Vector3(0, 0.17, 0));
  skull.scale.setScalar(1.5);
  arm.add(skull);
  skull.add(shaded(skullShape, boneCast));
  const skullOptics = [[0.046, redLens, 0xff3b2f], [-0.046, blueLens, 0x66a8ff]].map(([x, material, colour]) => {
    const optic = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), material);
    optic.position.set(x, -0.005, 0.112);
    const rim = shaded(new THREE.TorusGeometry(0.03, 0.007, 8, 20), m.brass);
    rim.position.set(x, -0.005, 0.126);
    const halo = glow(colour, 0.6);
    halo.scale.set(0.14, 0.14, 1);
    halo.position.set(x, -0.005, 0.16);
    skull.add(optic, rim, halo);
    return halo;
  });
  for (const [x, height] of [[-0.05, 0.17], [0.03, 0.12]]) {
    const aerial = shaded(new THREE.CylinderGeometry(0.004, 0.004, height, 6), m.iron);
    aerial.position.set(x, 0.14 + height / 2, -0.04);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), redLens);
    tip.position.set(x, 0.14 + height, -0.04);
    skull.add(aerial, tip);
  }
  const mount = shaded(new THREE.CylinderGeometry(0.05, 0.06, 0.07, 14), m.brass);
  mount.position.set(0, -0.15, -0.03);
  skull.add(mount);

  // -- binaric cant, drifting from the grille as he speaks ----------------------------------------------------------
  const glyphs = GLYPHS.map(glyph);
  const cant = Array.from({length: 18}, (_, i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: glyphs[i % glyphs.length], color: eyeColour, transparent: true,
      depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending}));
    sprite.visible = false;
    sprite.scale.set(0.2, 0.1, 1);
    scene.add(sprite);
    return {sprite, age: 1, life: 1, velocity: new THREE.Vector3()};
  });

  function resize() {
    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  let mood = CALM;
  let talkingUntil = 0;
  let skullUntil = 0;
  onState((state) => {
    mood = moodOf(state.mood);
    goal.setHex(mood.optic);
    const until = state.text ? performance.now() + talkTime(state.text) : 0;
    // Tertius's turn of a line: the skull speaks, Dravus is quiet.
    if (state.familiar) [skullUntil, talkingUntil] = [until, 0];
    else [talkingUntil, skullUntil] = [until, 0];
  });

  let last = performance.now();
  let open = 1;
  let spin = 1;
  let lean = 0;
  let cogGlow = CALM.cog;
  let blinkAt = last + 2500;
  let nextGlyph = 0;
  const voxAt = new THREE.Vector3();
  const skullRed = new THREE.Color(0xff5a40);

  renderer.setAnimationLoop((time) => {
    const dt = Math.min(0.1, (time - last) / 1000);
    last = time;
    const ease = 1 - Math.exp(-dt * 4);
    const talking = time < talkingUntil;
    const amp = talking ? 0.35 + 0.65 * Math.abs(Math.sin(time / 72) * Math.sin(time / 157 + 0.7)) : 0;
    const chattering = time < skullUntil;
    const chatter = chattering ? 0.35 + 0.65 * Math.abs(Math.sin(time / 47) * Math.sin(time / 113 + 0.4)) : 0;

    // His mood, eased in.
    eyeColour.lerp(goal, ease);
    lens.color.copy(eyeColour);
    eyeGlow.material.color.copy(eyeColour);
    eyeLight.color.copy(eyeColour);
    voxLight.color.copy(eyeColour);
    voxGlow.material.color.copy(eyeColour);
    cogGlow += (mood.cog + (talking ? 0.12 : 0) - cogGlow) * ease;
    m.cog.emissiveIntensity = cogGlow;
    open += (mood.iris - open) * ease;
    spin += (mood.spin - spin) * ease;
    lean += (mood.lean - lean) * ease;
    const pulse = mood.pulse ? 0.55 + 0.45 * Math.abs(Math.sin(time / 160)) : 1;

    // He breathes and turns a little; his head nods as he speaks.
    body.rotation.y = -0.05 + Math.sin(time / 5200) * 0.04;
    body.position.y = Math.sin(time / 1900) * 0.01;
    head.rotation.y = 0.05 + Math.sin(time / 2300) * 0.08;
    head.rotation.x = Math.sin(time / 2900) * 0.035 + amp * 0.03;
    head.rotation.z = Math.sin(time / 3700) * 0.02;

    // The iris breathes, and now and then snaps shut: his blink.
    if (time > blinkAt + 260) blinkAt = time + 3500 + Math.random() * 4000;
    const shut = time > blinkAt ? (time < blinkAt + 90 ? (time - blinkAt) / 90 : 1 - (time - blinkAt - 90) / 170) : 0;
    const pupil = 0.072 * open * (1 + 0.06 * Math.sin(time / 900)) * (1 + amp * 0.1);
    setPupil(pupil * (1 - clamp(shut, 0, 1)));
    eyeGlow.material.opacity = (0.55 + 0.25 * amp + 0.05 * Math.sin(time / 600)) * pulse;
    eyeLight.intensity = (1.0 + 1.2 * amp) * pulse;
    cyanHalos.forEach((halo, index) => {
      halo.material.opacity = (Math.random() < 0.005 ? 0.15 : 0.55) * (0.85 + 0.15 * Math.sin(time / (450 + index * 160)));
    });

    // The grille glows with his words.
    voxLight.opacity = 0.15 + amp * 0.8;
    voxGlow.material.opacity = amp * 0.7;

    // The hoses down from his mask follow his head.
    for (const {rings, side, from, bend, to} of downHoses) {
      from.set(side * 0.28, -0.37, 0.38);
      head.localToWorld(from);
      body.worldToLocal(from);
      bend.set(from.x + side * 0.06, from.y - 0.12, from.z + 0.06);
      layBend(rings, from, bend, to);
    }

    // The staff's cell hums; the world in his hand turns.
    rod.cellGlow.material.opacity = 0.55 + 0.2 * Math.sin(time / 260) + amp * 0.2;
    cellLight.intensity = 1.2 + 0.3 * Math.sin(time / 260);
    holo.planet.rotation.y += dt * 0.45 * spin;
    holo.grid.rotation.y -= dt * 0.15 * spin;
    holo.ringA.rotation.z += dt * 0.3 * spin;
    holo.ringB.rotation.z -= dt * 0.2 * spin;
    const orbit = time / 1400 * spin;
    holo.moon.position.set(Math.cos(orbit) * 0.245, Math.sin(orbit) * 0.245 * Math.sin(0.3), Math.sin(orbit) * 0.245 * Math.cos(0.3));
    const flicker = Math.random() < 0.02 ? 0.55 : 1;
    holo.surface.opacity = 0.5 * flicker;
    holo.grid.material.opacity = 0.55 * flicker;
    holo.halo.material.opacity = 0.16 + 0.04 * Math.sin(time / 500);
    holo.group.position.y = -0.91 + Math.sin(time / 1700) * 0.012;
    palm.fingers.forEach(({joint}, index) => { joint.rotation.x = -0.55 + Math.sin(time / 2100 + index * 0.6) * 0.05; });

    // The servo-skull keeps watch: it looks about, and leans in when he's curious. On its turn to speak (Tertius), it
    // leans in, chatters and its optics flare.
    arm.rotation.z = Math.sin(time / 3100) * 0.03 - lean * 0.08 - chatter * 0.05;
    arm.rotation.x = Math.sin(time / 2600) * 0.02 + lean * 0.12 + (chattering ? 0.08 : 0);
    skull.rotation.y = 0.35 + Math.sin(time / 2900) * 0.3 + lean * 0.2 + (chattering ? 0.15 : 0);
    skull.rotation.x = Math.sin(time / 2300) * 0.08 - lean * 0.2 + chatter * 0.1 * Math.sin(time / 38);
    skullOptics.forEach((halo) => {
      halo.material.opacity = (Math.random() < 0.01 ? 0.2 : 0.6 + 0.4 * chatter) * (0.85 + 0.15 * Math.sin(time / 400));
    });

    // The parchment stirs.
    seals.forEach((hang, index) => { hang.rotation.x = 0.06 + Math.sin(time / 1500 + index * 1.7) * 0.05; });

    // Binaric cant, while he speaks (from his grille) or Tertius does (from the skull, in red).
    if ((talking || chattering) && time > nextGlyph) {
      nextGlyph = time + 90 + Math.random() * 90;
      const word = cant.find((item) => item.age >= item.life);
      if (word) {
        (chattering ? skull : grille).getWorldPosition(voxAt);
        word.age = 0;
        word.life = 1.1 + Math.random() * 0.5;
        word.skull = chattering;
        word.velocity.set((Math.random() - 0.5) * 0.6, 0.18 + Math.random() * 0.3, 0.3);
        word.sprite.position.set(voxAt.x + (Math.random() - 0.5) * 0.2, voxAt.y - 0.02, voxAt.z + 0.2);
        word.sprite.material.map = glyphs[Math.floor(Math.random() * glyphs.length)];
        word.sprite.visible = true;
      }
    }
    for (const word of cant) {
      if (word.age >= word.life) continue;
      word.age += dt;
      const k = word.age / word.life;
      word.sprite.position.addScaledVector(word.velocity, dt);
      word.sprite.material.color.copy(word.skull ? skullRed : eyeColour);
      word.sprite.material.opacity = (1 - k) * 0.85;
      if (word.age >= word.life) word.sprite.visible = false;
    }

    frameColour.value.copy(eyeColour);
    frameEnergy.value = Math.max(amp, chatter);
    if (frameCamera) {
      renderer.autoClear = false;
      renderer.clear();
      renderer.render(glassScene, frameCamera);
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.render(bezelScene, frameCamera);
    } else {
      renderer.autoClear = true;
      renderer.render(scene, camera);
    }
  });

  return sculpted().then((meshes) => {
    for (const [name, mesh] of Object.entries(meshes)) if (forms[name]) fill(forms[name], mesh);
    root.visible = true;
    performance.measure("dravus: ready", "dravus:start");
  });
}
