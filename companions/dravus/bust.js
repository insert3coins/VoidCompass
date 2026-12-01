// Magos Dravus Haeloch's sculpted parts: what each one is, where it's meshed and how finely, and how it's painted.
// Only numbers here (no Three.js), so a worker can sculpt them while his face starts (sculptor.js), and what it makes
// can be kept for next time: SOURCES are the files whose words decide what comes out.
import {clamp, sculpt, smoothstep} from "./sculpt.js";
import * as shape from "./shapes.js";

export const SOURCES = ["sculpt.js", "shapes.js", "bust.js"];
export const RED = 0x7c1411; // his robes' red (the cloth material's colour)
const LINING = 0x1c0707; // inside his hood

// An sRGB colour as linear light, [r, g, b].
function linear(hex) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
}

// Paint: darker deep in the creases (a wash), brighter on the crests (a highlight), as a miniature's painter would.
const lit = (ao, crest, depth) =>
  Math.pow(clamp(ao, 0, 1), depth) * (1 + 0.4 * clamp(crest * 0.02, 0, 1)) * (1 - 0.3 * clamp(-crest * 0.02, 0, 1));

function paint(hex, depth) {
  const colour = linear(hex);
  return (x, y, z, nx, ny, nz, ao, crest, rgb) => {
    const light = lit(ao, crest, depth);
    for (let i = 0; i < 3; i++) rgb[i] = colour[i] * light;
  };
}

// The cloth's colour is its material's; its vertices carry the light and, inside the hood, the lining's dark.
const red = linear(RED), lining = linear(LINING).map((c, i) => c / red[i]);
const cloth = (inside) => (x, y, z, nx, ny, nz, ao, crest, rgb) => {
  const light = lit(ao, crest, 2.2);
  const k = inside(x, y, z);
  for (let i = 0; i < 3; i++) rgb[i] = light * (1 + (lining[i] - 1) * k);
};

const {HEAD} = shape;
const hoodInBody = (x, y, z) => shape.hood((x - HEAD.x) / HEAD.size, (y - HEAD.y) / HEAD.size, (z - HEAD.z) / HEAD.size) * HEAD.size;

export const PARTS = {
  hood: () => sculpt(shape.hood, {label: "hood", min: [-0.95, -0.93, -1.06], max: [0.95, 1.1, 0.86], step: 0.024, reach: 0.24,
    occluder: (x, y, z) => Math.min(shape.hood(x, y, z), shape.mask(x, y, z)),
    extras: {band: [3, shape.hoodBand], emblem: [3, shape.hoodEmblem]},
    shade: cloth((x, y, z) => smoothstep(-0.035, -0.08, shape.hoodOutside(x, y, z)))}),
  mask: () => sculpt(shape.mask, {label: "mask", min: [-0.44, -0.52, -0.07], max: [0.44, 0.5, 0.58], step: 0.012, reach: 0.12,
    occluder: (x, y, z) => Math.min(shape.mask(x, y, z), shape.hood(x, y, z)), shade: paint(0x6a6c74, 2)}),
  robes: () => sculpt(shape.mantle, {label: "robes", min: [-1.62, -2.26, -0.64], max: [1.62, -0.3, 1.04], step: 0.03, reach: 0.3,
    occluder: (x, y, z) => Math.min(shape.mantle(x, y, z), hoodInBody(x, y, z), shape.gorget(x, y, z)),
    extras: {band: [3, shape.mantleBand], emblem: [3, shape.mantleEmblem]},
    shade: cloth(() => 0)}),
  plate: () => sculpt(shape.gorget, {label: "plate", min: [-0.38, -1.2, 0.2], max: [0.38, -0.46, 0.98], step: 0.012, reach: 0.1,
    occluder: (x, y, z) => Math.min(shape.gorget(x, y, z), shape.mantle(x, y, z)), shade: paint(0xa88250, 1.4)}),
  skull: () => sculpt(shape.skull, {label: "skull", min: [-0.16, -0.17, -0.2], max: [0.16, 0.18, 0.19], step: 0.0065, reach: 0.06,
    shade: paint(0xe0d2b4, 2.2)}),
};

// Every part, sculpted here and now.
export function sculptAll() {
  return Object.fromEntries(Object.entries(PARTS).map(([name, make]) => [name, make()]));
}

// The arrays in a sculpted part, to hand from a worker without copying.
export function buffersOf(meshes) {
  const buffers = [];
  for (const mesh of Object.values(meshes)) {
    for (const array of [mesh.position, mesh.normal, mesh.color, mesh.index]) if (array) buffers.push(array.buffer);
    for (const extra of Object.values(mesh.extras)) buffers.push(extra.values.buffer);
  }
  return buffers;
}
