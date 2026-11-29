// Sable's 3D face, in Three.js. Void Compass ships Three.js and offers it to plugins at /__void/three/:
// import it from there (a plugin can only load scripts from its own address).
import * as THREE from "/__void/three/three.module.min.js";

export function start(host, onState, talkTime) {
  const renderer = new THREE.WebGLRenderer({alpha: true, antialias: true});
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.z = 7;
  const accent = new THREE.Color("#c9a0ff");

  const face = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1),
    new THREE.MeshBasicMaterial({color: accent, wireframe: true, transparent: true, opacity: 0.5}));
  const core = new THREE.Mesh(new THREE.SphereGeometry(1.45, 40, 20),
    new THREE.MeshBasicMaterial({color: 0x10081e, transparent: true, opacity: 0.88}));
  const glow = new THREE.MeshBasicMaterial({color: accent});
  const left = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 10), glow);
  const right = left.clone();
  left.position.set(-0.48, 0.28, 1.36);
  right.position.set(0.48, 0.28, 1.36);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.09, 0.06), glow);
  mouth.position.set(0, -0.48, 1.38);
  face.add(core, shell, left, right, mouth);
  scene.add(face);

  function resize() {
    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  let talkingUntil = 0;
  let blinkAt = performance.now() + 3000;
  onState((state) => {
    if (state.accent) accent.set(state.accent);
    shell.material.color.copy(accent);
    glow.color.copy(accent);
    if (state.text) talkingUntil = performance.now() + talkTime(state.text);
  });

  renderer.setAnimationLoop((time) => {
    face.rotation.y = Math.sin(time / 1700) * 0.32;
    face.rotation.x = Math.sin(time / 2300) * 0.08;
    shell.rotation.z = time / 9000;
    const talking = time < talkingUntil;
    mouth.scale.y = talking ? 1 + 3.2 * Math.abs(Math.sin(time / 85)) : 1;
    if (time > blinkAt + 140) blinkAt = time + 2500 + Math.random() * 3000;
    const blink = time > blinkAt && time < blinkAt + 140;
    left.scale.y = right.scale.y = blink ? 0.12 : 1;
    renderer.render(scene, camera);
  });
}
