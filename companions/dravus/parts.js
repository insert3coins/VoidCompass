// His hardware, in plain Three.js shapes: the staff, his hands, the hologram he holds, ribbed hoses, purity seals.
import * as THREE from "/__void/three/three.module.min.js";
import {clamp} from "./sculpt.js";

const TAU = Math.PI * 2;
const Z = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);

// A box with rounded edges, most of its segments given to the edges so they catch the light smoothly.
export function roundedBox(width, height, depth, radius, k = 3) {
  const n = 2 * k + 1;
  const geometry = new THREE.BoxGeometry(2, 2, 2, n, n, n);
  const half = [width / 2, height / 2, depth / 2];
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const p = [0, 0, 0];
  const inner = [0, 0, 0];
  for (let index = 0; index < position.count; index++) {
    for (let axis = 0; axis < 3; axis++) {
      const step = Math.round(((position.getComponent(index, axis) + 1) / 2) * n);
      const flat = half[axis] - radius;
      p[axis] = step <= k ? -half[axis] + radius * (step / k) : flat + radius * ((step - (n - k)) / k);
      inner[axis] = clamp(p[axis], -flat, flat);
    }
    const ox = p[0] - inner[0], oy = p[1] - inner[1], oz = p[2] - inner[2];
    const length = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
    position.setXYZ(index, inner[0] + (ox / length) * radius, inner[1] + (oy / length) * radius, inner[2] + (oz / length) * radius);
    normal.setXYZ(index, ox / length, oy / length, oz / length);
  }
  geometry.computeBoundingSphere();
  return geometry;
}

export function shaded(geometry, material, casts = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = casts;
  mesh.receiveShadow = true;
  return mesh;
}

// A toothed ring.
export function cogShape(outer, inner, teeth, depth) {
  const shape = new THREE.Shape();
  const span = TAU / teeth;
  for (let tooth = 0; tooth < teeth; tooth++) {
    const at = tooth * span;
    [[outer, at], [outer + depth, at + span * 0.14], [outer + depth, at + span * 0.46], [outer, at + span * 0.6]].forEach(([r, angle], index) => {
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      if (tooth === 0 && index === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, inner, 0, TAU, true);
  shape.holes.push(hole);
  return shape;
}

export function cog(outer, inner, teeth, depth, thickness, material) {
  const geometry = new THREE.ExtrudeGeometry(cogShape(outer, inner, teeth, depth), {depth: thickness, bevelEnabled: true,
    bevelThickness: thickness * 0.25, bevelSize: thickness * 0.25, bevelSegments: 2, curveSegments: 10});
  geometry.translate(0, 0, -thickness / 2);
  return shaded(geometry, material);
}

// A straight piece from a to b: a rounded box of the given width along it.
export function link(from, to, width, material) {
  const length = from.distanceTo(to);
  const piece = shaded(roundedBox(width, length, width * 0.9, width * 0.25), material);
  piece.position.copy(from).add(to).multiplyScalar(0.5);
  piece.quaternion.setFromUnitVectors(Y, to.clone().sub(from).normalize());
  return piece;
}

// A ribbed hose: rings, one instanced mesh, a band of brass every few. lay() runs it along a curve.
export function hose(count, radius, tube, material, every = 5) {
  const mesh = new THREE.InstancedMesh(new THREE.TorusGeometry(radius, tube, 6, 14), material, count);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  for (let i = 0; i < count; i++) mesh.setColorAt(i, new THREE.Color(i % every === 2 ? 0xa8834a : 0x24252a));
  return mesh;
}

const at = new THREE.Vector3();
const toward = new THREE.Vector3();
const turn = new THREE.Quaternion();
const place = new THREE.Matrix4();
const one = new THREE.Vector3(1, 1, 1);

export function lay(mesh, curve) {
  for (let i = 0; i < mesh.count; i++) {
    const t = i / (mesh.count - 1);
    curve.getPointAt(t, at);
    curve.getTangentAt(t, toward);
    turn.setFromUnitVectors(Z, toward);
    mesh.setMatrixAt(i, place.compose(at, turn, one));
  }
  mesh.instanceMatrix.needsUpdate = true;
}

// The same, along a bend from a to b pulled toward c (cheap enough to redo every frame).
export function layBend(mesh, a, c, b) {
  for (let i = 0; i < mesh.count; i++) {
    const t = i / (mesh.count - 1);
    const s = 1 - t;
    at.set(0, 0, 0).addScaledVector(a, s * s).addScaledVector(c, 2 * s * t).addScaledVector(b, t * t);
    toward.set(0, 0, 0).addScaledVector(c, 2 * s).addScaledVector(a, -2 * s).addScaledVector(b, 2 * t).addScaledVector(c, -2 * t).normalize();
    turn.setFromUnitVectors(Z, toward);
    mesh.setMatrixAt(i, place.compose(at, turn, one));
  }
  mesh.instanceMatrix.needsUpdate = true;
}

// His staff: an iron shaft banded in brass; a power cell glowing in a brass cage; a housing; the cog-and-skull on top.
export function staff(m, skull) {
  const group = new THREE.Group();
  const shaft = shaded(new THREE.CylinderGeometry(0.03, 0.036, 2.4, 14), m.iron);
  shaft.position.y = -0.62;
  group.add(shaft);
  for (const y of [-1.4, -1.0, -0.28, 0.06, 0.3]) {
    const band = shaded(new THREE.TorusGeometry(0.038, 0.012, 8, 20), m.brass);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    group.add(band);
  }
  for (const y of [0.36, 0.6]) {
    const capPiece = shaded(new THREE.CylinderGeometry(0.064, 0.058, 0.045, 20), m.brass);
    capPiece.position.y = y;
    group.add(capPiece);
  }
  for (let i = 0; i < 4; i++) {
    const bar = shaded(new THREE.CylinderGeometry(0.009, 0.009, 0.22, 6), m.brass);
    bar.position.set(Math.cos((i * TAU) / 4 + 0.6) * 0.056, 0.48, Math.sin((i * TAU) / 4 + 0.6) * 0.056);
    group.add(bar);
  }
  const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 18), m.cell);
  cell.position.y = 0.48;
  const cellGlow = new THREE.Sprite(m.cellGlow);
  cellGlow.scale.set(0.34, 0.46, 1);
  cellGlow.position.y = 0.48;
  group.add(cell, cellGlow);
  const housing = shaded(roundedBox(0.13, 0.12, 0.1, 0.022), m.brass);
  housing.position.y = 0.69;
  const neck = shaded(new THREE.CylinderGeometry(0.026, 0.03, 0.08, 10), m.iron);
  neck.position.y = 0.78;
  group.add(housing, neck);
  for (const side of [-1, 1]) {
    const bolt = shaded(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 10), m.gold);
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(side * 0.035, 0.69, 0.055);
    group.add(bolt);
  }
  const head = new THREE.Group();
  head.position.y = 0.98;
  head.add(cog(0.17, 0.13, 12, 0.042, 0.05, m.cog));
  const face = shaded(skull, m.bone);
  face.scale.setScalar(0.72);
  face.position.z = 0.01;
  head.add(face);
  group.add(head);
  return {group, cell, cellGlow, head};
}

// A hand of iron round the staff: four fingers curled about it, the back of the hand to the right, a thumb.
export function gripHand(m) {
  const hand = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const finger = shaded(new THREE.TorusGeometry(0.052, 0.018, 8, 16, TAU * 0.74), m.iron);
    finger.rotation.set(Math.PI / 2, 0, 0.82);
    finger.position.y = 0.06 - i * 0.04;
    hand.add(finger);
    const knuckle = shaded(new THREE.SphereGeometry(0.017, 8, 6), m.brass);
    knuckle.position.set(-0.012, 0.06 - i * 0.04, 0.066);
    hand.add(knuckle);
  }
  const back = shaded(roundedBox(0.06, 0.18, 0.1, 0.022), m.iron);
  back.position.set(0.07, 0.0, 0.0);
  back.rotation.z = -0.12;
  const thumb = shaded(new THREE.CapsuleGeometry(0.016, 0.07, 4, 8), m.iron);
  thumb.position.set(0.02, 0.1, 0.05);
  thumb.rotation.set(0.2, 0, 1.2);
  const wrist = shaded(new THREE.CylinderGeometry(0.04, 0.045, 0.16, 12), m.dark);
  wrist.position.set(0.1, -0.14, 0.0);
  wrist.rotation.z = 0.3;
  hand.add(back, thumb, wrist);
  return hand;
}

// A hand of iron held palm up, its fingers half curled.
export function palmHand(m) {
  const hand = new THREE.Group();
  hand.add(shaded(roundedBox(0.16, 0.045, 0.14, 0.018), m.iron));
  const fingers = [];
  for (let i = 0; i < 4; i++) {
    const finger = new THREE.Group();
    finger.position.set(-0.057 + i * 0.038, 0.0, 0.07);
    const near = shaded(roundedBox(0.03, 0.028, 0.07, 0.01), m.iron);
    near.position.z = 0.035;
    const joint = new THREE.Group();
    joint.position.z = 0.07;
    const far = shaded(roundedBox(0.026, 0.024, 0.055, 0.009), m.iron);
    far.position.z = 0.027;
    const knuckle = shaded(new THREE.SphereGeometry(0.016, 8, 6), m.brass);
    joint.add(far, knuckle);
    finger.add(near, joint);
    finger.rotation.x = -0.3;
    joint.rotation.x = -0.55;
    hand.add(finger);
    fingers.push({finger, joint});
  }
  const thumb = new THREE.Group();
  thumb.position.set(-0.08, 0.005, 0.0);
  const thumbPiece = shaded(roundedBox(0.03, 0.028, 0.08, 0.01), m.iron);
  thumbPiece.position.z = 0.04;
  thumb.add(thumbPiece);
  thumb.rotation.set(-0.3, -0.7, 0);
  const wrist = shaded(new THREE.CylinderGeometry(0.042, 0.048, 0.14, 12), m.dark);
  wrist.rotation.x = Math.PI / 2;
  wrist.position.z = -0.12;
  hand.add(thumb, wrist);
  return {hand, fingers};
}

// A world in light over his palm: the world itself, a grid of latitudes and meridians, two rings, a moon, the beam
// that throws it.
export function hologram(colour, worldMap, glowMap) {
  const group = new THREE.Group();
  const light = (opacity) => new THREE.MeshBasicMaterial({color: colour, transparent: true, opacity, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, side: THREE.DoubleSide});
  const surface = light(0.6);
  surface.map = worldMap;
  const planet = new THREE.Mesh(new THREE.SphereGeometry(0.12, 32, 16), surface);
  const points = [];
  const R = 0.155;
  for (const lat of [-60, -30, 0, 30, 60]) {
    const y = Math.sin((lat * Math.PI) / 180) * R, r = Math.cos((lat * Math.PI) / 180) * R;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU, b = ((i + 1) / 48) * TAU;
      points.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(b) * r, y, Math.sin(b) * r);
    }
  }
  for (let m = 0; m < 6; m++) {
    const lon = (m / 6) * Math.PI;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU, b = ((i + 1) / 48) * TAU;
      points.push(Math.cos(lon) * Math.cos(a) * R, Math.sin(a) * R, Math.sin(lon) * Math.cos(a) * R,
        Math.cos(lon) * Math.cos(b) * R, Math.sin(b) * R, Math.sin(lon) * Math.cos(b) * R);
    }
  }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  const grid = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({color: colour, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false}));
  const ringA = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.206, 72), light(0.5));
  ringA.rotation.set(Math.PI / 2 - 0.4, 0.2, 0);
  const ringB = new THREE.Mesh(new THREE.RingGeometry(0.245, 0.249, 72), light(0.32));
  ringB.rotation.set(Math.PI / 2 + 0.3, -0.3, 0);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), light(0.95));
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.24, 28, 1, true), light(0.04));
  beam.rotation.x = Math.PI;
  beam.position.y = -0.17;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({map: glowMap, color: colour, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false}));
  halo.scale.set(0.75, 0.75, 1);
  group.add(planet, grid, ringA, ringB, moon, beam, halo);
  return {group, planet, grid, ringA, ringB, moon, beam, halo, surface};
}

// A purity seal: a blob of red wax pressed with a ring, and a strip of parchment hanging from it.
export function seal(m, map, length = 0.4, width = 0.068) {
  const group = new THREE.Group();
  const blob = new THREE.CylinderGeometry(0.046, 0.05, 0.022, 24, 1);
  const blobAt = blob.attributes.position;
  const wobble = Math.random() * TAU;
  for (let i = 0; i < blobAt.count; i++) {
    const x = blobAt.getX(i), z = blobAt.getZ(i);
    const angle = Math.atan2(z, x);
    const k = 1 + 0.08 * Math.sin(angle * 5 + wobble) + 0.04 * Math.sin(angle * 11 + wobble * 2);
    blobAt.setX(i, x * k);
    blobAt.setZ(i, z * k);
  }
  blob.computeVertexNormals();
  const wax = shaded(blob, m.wax);
  wax.rotation.x = Math.PI / 2;
  wax.position.z = 0.012;
  const stamp = shaded(new THREE.TorusGeometry(0.024, 0.006, 6, 20), m.wax);
  stamp.position.z = 0.024;
  const hang = new THREE.Group();
  hang.position.set(0, -0.02, 0.006);
  const strip = new THREE.PlaneGeometry(width, length, 1, 8);
  strip.translate(0, -length / 2, 0);
  const stripAt = strip.attributes.position;
  for (let i = 0; i < stripAt.count; i++) stripAt.setZ(i, 0.05 * Math.pow(-stripAt.getY(i) / length, 2));
  strip.computeVertexNormals();
  hang.add(shaded(strip, m.paper(map)));
  group.add(hang, wax, stamp);
  return {group, hang};
}
