// What's printed, inked and lit on him: a cog with a skull in it (drawn here, our own), the toothed bands and emblems
// printed on his robes (a shader on the cloth, worn and grainy), the script on his purity seals, the reticle in his
// great optic, and the world in his hologram.
import * as THREE from "/__void/three/three.module.min.js";

const TAU = Math.PI * 2;

function sheet(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext("2d")];
}

function texture(canvas, colour = true) {
  const map = new THREE.CanvasTexture(canvas);
  if (colour) map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// A cog with a skull in it, white on clear.
function cogAndSkull(size, teeth = 10) {
  const [canvas, g] = sheet(size, size);
  const c = size / 2;
  const outer = size * 0.47, root = size * 0.39, hole = size * 0.3;
  g.fillStyle = "#fff";
  g.beginPath();
  for (let i = 0; i < teeth; i++) {
    const at = (i / teeth) * TAU;
    const span = TAU / teeth;
    [[root, at], [outer, at + span * 0.1], [outer, at + span * 0.42], [root, at + span * 0.52]].forEach(([r, angle], k) => {
      const x = c + Math.cos(angle) * r, y = c + Math.sin(angle) * r;
      if (i === 0 && k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
  }
  g.closePath();
  g.fill();
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.arc(c, c, hole, 0, TAU);
  g.fill();
  g.globalCompositeOperation = "source-over";
  const s = size * 0.25;
  g.beginPath();
  g.ellipse(c, c - s * 0.16, s * 0.8, s * 0.74, 0, 0, TAU);
  g.fill();
  g.beginPath();
  g.roundRect(c - s * 0.48, c + s * 0.3, s * 0.96, s * 0.5, s * 0.12);
  g.fill();
  g.globalCompositeOperation = "destination-out";
  for (const side of [-1, 1]) {
    g.beginPath();
    g.ellipse(c + side * s * 0.33, c + s * 0.0, s * 0.23, s * 0.21, side * 0.2, 0, TAU);
    g.fill();
  }
  g.beginPath();
  g.moveTo(c, c + s * 0.2);
  g.lineTo(c - s * 0.1, c + s * 0.4);
  g.lineTo(c + s * 0.1, c + s * 0.4);
  g.closePath();
  g.fill();
  for (let k = -2; k <= 2; k++) g.fillRect(c + k * s * 0.19 - s * 0.03, c + s * 0.55, s * 0.06, s * 0.3);
  g.globalCompositeOperation = "source-over";
  return canvas;
}

// The same drawing in a colour of ink.
function inked(drawing, colour) {
  const [canvas, g] = sheet(drawing.width, drawing.height);
  g.drawImage(drawing, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = colour;
  g.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

// The emblem printed on his robes: worn, flaked here and there.
export function emblem() {
  const canvas = cogAndSkull(256);
  const g = canvas.getContext("2d");
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(0,0,0,${(0.2 + Math.random() * 0.7).toFixed(2)})`;
    g.beginPath();
    g.arc(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 4, 0, TAU);
    g.fill();
  }
  return texture(canvas, false);
}

// A strip of parchment: cream, foxed and scorched at the edges, a cog-and-skull at the top and lines of a script
// nobody can read (it's no language: just the shape of writing).
export function parchment(seed = 0) {
  const [canvas, g] = sheet(64, 256);
  g.fillStyle = "#dccaa2";
  g.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 320; i++) {
    g.fillStyle = `rgba(110,78,38,${(Math.random() * 0.09).toFixed(3)})`;
    g.fillRect(Math.random() * 64, Math.random() * 256, 2 + Math.random() * 7, 2 + Math.random() * 7);
  }
  const icon = inked(cogAndSkull(128, 8), "rgba(52,26,12,0.92)");
  g.drawImage(icon, 12, 10, 40, 40);
  g.strokeStyle = "rgba(50,24,10,0.82)";
  g.lineWidth = 1.5;
  const rows = 22 + (seed % 3) * 2;
  for (let row = 0; row < rows; row++) {
    const y = 60 + row * 8.5;
    if (y > 240 || Math.random() < 0.1) continue;
    if (seed % 2 && row === 11) {
      g.drawImage(icon, 20, y - 6, 24, 24);
      continue;
    }
    g.beginPath();
    let x = 8 + Math.random() * 3;
    g.moveTo(x, y);
    const end = 48 + Math.random() * 9;
    while (x < end) {
      x += 2 + Math.random() * 4;
      g.lineTo(x, y + (Math.random() - 0.5) * 3.4);
    }
    g.stroke();
  }
  const edge = g.createLinearGradient(0, 0, 64, 0);
  edge.addColorStop(0, "rgba(80,45,15,0.5)");
  edge.addColorStop(0.14, "rgba(80,45,15,0)");
  edge.addColorStop(0.86, "rgba(80,45,15,0)");
  edge.addColorStop(1, "rgba(80,45,15,0.5)");
  g.fillStyle = edge;
  g.fillRect(0, 0, 64, 256);
  const foot = g.createLinearGradient(0, 200, 0, 256);
  foot.addColorStop(0, "rgba(70,38,12,0)");
  foot.addColorStop(1, "rgba(70,38,12,0.55)");
  g.fillStyle = foot;
  g.fillRect(0, 200, 64, 56);
  return texture(canvas);
}

// The great optic's lens: bright at the heart, a ring and a cross-hair (white: the material's colour tints it).
export function reticle() {
  const [canvas, g] = sheet(128, 128);
  const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fill.addColorStop(0, "#ffffff");
  fill.addColorStop(0.25, "#e8e8e8");
  fill.addColorStop(0.7, "#8a8a8a");
  fill.addColorStop(1, "#3a3a3a");
  g.fillStyle = fill;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "rgba(20,20,20,0.75)";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(64, 64, 40, 0, TAU);
  g.stroke();
  g.lineWidth = 2;
  for (const [x1, y1, x2, y2] of [[64, 6, 64, 46], [64, 82, 64, 122], [6, 64, 46, 64], [82, 64, 122, 64]]) {
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50);
    g.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56);
    g.stroke();
  }
  return texture(canvas);
}

// A world for the hologram: seas and lands from layered noise, in grey (the hologram's colour tints it).
export function world() {
  const [canvas, g] = sheet(256, 128);
  const image = g.createImageData(256, 128);
  const seeds = Array.from({length: 7}, () => [Math.random() * TAU, Math.random() * TAU, 1 + Math.random() * 3]);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * TAU, v = (y / 128) * Math.PI;
      let h = 0;
      for (const [a, b, k] of seeds) h += Math.sin(u * k + a) * Math.sin(v * (k + 1) + b);
      const land = h > 0.6 ? 1 : 0;
      const shade = land ? 200 + h * 20 : 60 + h * 15;
      const at = (y * 256 + x) * 4;
      image.data[at] = image.data[at + 1] = image.data[at + 2] = Math.max(0, Math.min(255, shade));
      image.data[at + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);
  return texture(canvas);
}

// Red cloth that takes prints: a toothed band (the `band` attribute: along it in teeth, across it 0..1, on or off)
// and an emblem (`emblem`: where in it 0..1 each way, on or off), both worn, over a grain of wear in the weave.
export function printedCloth(emblemMap, options = {}) {
  const material = new THREE.MeshPhysicalMaterial({color: 0xffffff, vertexColors: true, roughness: 0.86, metalness: 0,
    sheen: 0.7, sheenRoughness: 0.55, sheenColor: new THREE.Color(0xff5c48), ...options});
  const ivory = new THREE.Color(0xc9b791);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.emblemMap = {value: emblemMap};
    shader.uniforms.ivory = {value: ivory};
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 band;\nattribute vec3 emblem;\nvarying vec3 vBand;\nvarying vec3 vEmblem;\nvarying vec3 vWeave;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBand = band;\nvEmblem = emblem;\nvWeave = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
uniform sampler2D emblemMap;
uniform vec3 ivory;
varying vec3 vBand;
varying vec3 vEmblem;
varying vec3 vWeave;
float grain(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n = dot(i, vec3(1.0, 57.0, 113.0));
  vec4 h = fract(sin(vec4(n, n + 1.0, n + 57.0, n + 58.0)) * 43758.5453);
  vec4 k = fract(sin(vec4(n + 113.0, n + 114.0, n + 170.0, n + 171.0)) * 43758.5453);
  return mix(mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y), mix(mix(k.x, k.y, f.x), mix(k.z, k.w, f.x), f.y), f.z);
}
float edge(float at, float v) {
  float w = max(fwidth(v), 1e-4);
  return smoothstep(at - w, at + w, v);
}`)
      .replace("#include <map_fragment>", `#include <map_fragment>
float wear = grain(vWeave * 26.0) * 0.6 + grain(vWeave * 77.0) * 0.4;
float k = max(fwidth(vBand.x) * 6.2832, 1e-3);
float tooth = smoothstep(-k, k, sin(vBand.x * 6.2832));
float ink = vBand.z * edge(0.34, vBand.y) * (1.0 - edge(mix(0.66, 0.98, tooth), vBand.y));
ink = max(ink, vBand.z * edge(0.12, vBand.y) * (1.0 - edge(0.2, vBand.y)));
vec2 e = vEmblem.xy;
if (vEmblem.z > 0.5 && e.x > 0.0 && e.x < 1.0 && e.y > 0.0 && e.y < 1.0) ink = max(ink, texture2D(emblemMap, e).a);
ink *= smoothstep(0.2, 0.5, wear);
diffuseColor.rgb = mix(diffuseColor.rgb, ivory, ink * 0.86);
diffuseColor.rgb *= 0.74 + 0.4 * wear;`);
  };
  return material;
}
