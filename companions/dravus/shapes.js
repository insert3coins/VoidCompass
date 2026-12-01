// Magos Dravus Haeloch, sculpted (see sculpt.js): his hood, robes, sleeves, chest plate, mask and skulls as signed
// distances, and where the prints fall on his cloth. The head's shapes are in the head's frame (the middle of his head
// at the origin, +z toward you); the robes and plate are in the body's frame, where the head sits at HEAD.
import {box, capsule, ellipsoid, roundCone, smax, smin, smoothstep, sphere} from "./sculpt.js";

export const HEAD = {x: 0, y: 0.28, z: 0.05, size: 1.15};
const CLOTH = 0.045; // half the hood's thickness
const CAPE = 0.035; // half the capelet's
const FACE = 0.08; // how far forward of the head's middle his mask sits
const TAU = Math.PI * 2;

// The last answer, kept: the prints ask the same thing of a point more than once.
function kept(fn) {
  let lx = NaN, ly = NaN, lz = NaN, last;
  return (x, y, z) => {
    if (x !== lx || y !== ly || z !== lz) {
      lx = x;
      ly = y;
      lz = z;
      last = fn(x, y, z);
    }
    return last;
  };
}

// -- the hood: a tall pointed cowl, flaring to his shoulders, folded, open at the front in a pointed arch ---------------
export const hoodOutside = kept((x, y, z) => {
  let d = ellipsoid(x, y - 0.08, z + 0.06, 0.62, 0.74, 0.7);
  d = smin(d, roundCone(x, y, z, 0, 0.35, -0.12, 0, 1.0, 0.08, 0.42, 0.03), 0.24);
  d = smin(d, roundCone(x, y, z, 0, -0.25, -0.12, 0, -0.9, -0.18, 0.6, 0.74), 0.25);
  const around = Math.atan2(x, z + 0.1);
  const fall = smoothstep(0.35, -0.85, y);
  const folds = Math.sin(around * 9 + y * 1.6) * (0.45 + 0.55 * Math.abs(Math.sin(around * 2.5 + 0.7))) + 0.35 * Math.sin(around * 17 - y * 3.1);
  return d + (0.012 + 0.042 * fall) * folds;
});

export const hoodOpening = kept((x, y, z) => {
  const arch = Math.max(ellipsoid(x + 0.2, y + 0.05, z - 0.6, 0.58, 0.57, 0.62), ellipsoid(x - 0.2, y + 0.05, z - 0.6, 0.58, 0.57, 0.62));
  const fall = Math.max(Math.abs(x) - (0.2 + 0.3 * smoothstep(-0.3, -0.95, y)), y + 0.3, -z);
  return smin(arch, fall, 0.12);
});

export function hood(x, y, z) {
  const middle = hoodOutside(x, y, z) + CLOTH;
  const opening = hoodOpening(x, y, z);
  let d = smin(Math.abs(middle) - CLOTH, ellipsoid(x, y - 0.44, z - 0.4, 0.4, 0.13, 0.22), 0.06);
  d = smax(d, -opening, 0.03);
  d = smin(d, Math.sqrt(opening * opening + middle * middle) - 0.05, 0.03);
  return smax(d, -(y + 0.84 + 0.035 * Math.sin(Math.atan2(x, z + 0.1) * 7)), 0.02);
}

// Where the print along the hood's edge falls: how far round the opening (in teeth), how far in from the edge (0..1
// across the band), and whether this is the outside of the hood (the lining isn't printed).
export function hoodBand(x, y, z, out) {
  out[0] = (Math.atan2(x, y + 0.05) / TAU) * 44;
  out[1] = hoodOpening(x, y, z) / 0.13;
  out[2] = hoodOutside(x, y, z) > -CLOTH ? 1 : 0;
}

// The cog-and-skull, printed high on the hood's front.
export function hoodEmblem(x, y, z, out) {
  out[0] = (x + 0.16) / 0.32;
  out[1] = (y - 0.6) / 0.32;
  out[2] = z > 0 && hoodOutside(x, y, z) > -CLOTH ? 1 : 0;
}

// -- the capelet over his shoulders, the robe below it, his sleeves, and the plate on his chest ------------------------
export function chest(x, y, z) {
  const zz = z * 1.2;
  return smin(roundCone(x, y, zz, 0, -0.3, -0.1, 0, -1.25, -0.1, 0.6, 1.15),
    capsule(x, y, zz, -0.78, -0.78, -0.12, 0.78, -0.78, -0.12, 0.42), 0.35);
}

const capeletOutside = kept((x, y, z) => {
  const around = Math.atan2(x, z * 1.2 + 0.2);
  const folds = Math.sin(around * 8 + 0.4) + 0.4 * Math.sin(around * 15 + y * 2.0);
  return chest(x, y, z) + (0.008 + 0.04 * smoothstep(-0.6, -1.2, y)) * folds * smoothstep(0.12, 0.45, Math.abs(x));
});

const hemline = (x, z) => -1.22 + 0.045 * Math.sin(Math.atan2(x, z * 1.2 + 0.2) * 6);

export function capelet(x, y, z) {
  let d = Math.abs(capeletOutside(x, y, z) + CAPE) - CAPE;
  d = smax(d, hemline(x, z) - y, 0.02);
  return smax(d, y + 0.36, 0.04);
}

export function robe(x, y, z) {
  const zz = z * 1.3;
  let d = roundCone(x, y, zz, 0, -0.5, -0.12, 0, -2.3, -0.1, 0.62, 1.3);
  d = smin(d, capsule(x, y, zz, -0.8, -0.86, -0.12, 0.8, -0.86, -0.12, 0.38), 0.4);
  d += 0.03 * smoothstep(-1.15, -1.9, y) * Math.sin(Math.atan2(x, zz + 0.3) * 11 + y * 0.8);
  return smax(d, y + 0.42, 0.04);
}

// His sleeves: the right one (your left) up to the hand holding the hologram, the left one (your right) up to the staff.
export const SLEEVES = [
  {from: [-1.2, -2.1, 0.02], to: [-0.72, -1.3, 0.52], r1: 0.25, r2: 0.15},
  {from: [1.22, -2.1, 0.02], to: [0.9, -0.84, 0.42], r1: 0.25, r2: 0.15},
].map((sleeve) => {
  const [ax, ay, az] = sleeve.from, [bx, by, bz] = sleeve.to;
  const length = Math.hypot(bx - ax, by - ay, bz - az);
  const axis = [(bx - ax) / length, (by - ay) / length, (bz - az) / length];
  // two directions across the sleeve, to say how far round it a point is
  let side = [-axis[2], 0, axis[0]];
  const s = Math.hypot(...side) || 1;
  side = side.map((v) => v / s);
  const up = [axis[1] * side[2] - axis[2] * side[1], axis[2] * side[0] - axis[0] * side[2], axis[0] * side[1] - axis[1] * side[0]];
  return {...sleeve, length, axis, side, up};
});

function along(x, y, z, sleeve) {
  const [ax, ay, az] = sleeve.from;
  return (x - ax) * sleeve.axis[0] + (y - ay) * sleeve.axis[1] + (z - az) * sleeve.axis[2];
}

function sleeveAt(x, y, z, sleeve) {
  const [ax, ay, az] = sleeve.from, [bx, by, bz] = sleeve.to;
  const d = roundCone(x, y, z, ax, ay, az, bx, by, bz, sleeve.r1, sleeve.r2);
  return d + 0.014 * Math.sin(along(x, y, z, sleeve) * 26) * smoothstep(sleeve.length, sleeve.length - 0.3, along(x, y, z, sleeve));
}

export function mantle(x, y, z) {
  let d = Math.min(capelet(x, y, z), robe(x, y, z));
  for (const sleeve of SLEEVES) d = smin(d, sleeveAt(x, y, z, sleeve), 0.06);
  d = smax(d, -0.6 - z, 0.02);
  return smax(d, -(y + 2.1 - 0.15 * x * x), 0.05);
}

const onSleeve = kept((x, y, z) => SLEEVES.find((sleeve) => Math.abs(sleeveAt(x, y, z, sleeve)) < 0.03));

// The toothed band: round each sleeve's cuff, otherwise along the capelet's hem.
export function mantleBand(x, y, z, out) {
  const sleeve = onSleeve(x, y, z);
  if (sleeve) {
    const t = along(x, y, z, sleeve);
    const [ax, ay, az] = sleeve.from;
    const px = x - ax, py = y - ay, pz = z - az;
    const angle = Math.atan2(px * sleeve.up[0] + py * sleeve.up[1] + pz * sleeve.up[2], px * sleeve.side[0] + py * sleeve.side[1] + pz * sleeve.side[2]);
    out[0] = (angle / TAU) * 16;
    out[1] = (sleeve.length + sleeve.r2 * 0.6 - t) / 0.16;
    out[2] = 1;
    return;
  }
  out[0] = (Math.atan2(x, z * 1.2 + 0.2) / TAU) * 64;
  out[1] = (y - hemline(x, z)) / 0.13;
  out[2] = capeletOutside(x, y, z) > -CAPE ? 1 : 0;
}

// The cog-and-skull, printed large on each shoulder.
export function mantleEmblem(x, y, z, out) {
  const side = x < 0 ? -1 : 1;
  out[0] = (x - side * 0.92) / 0.5 + 0.5;
  out[1] = (y + 0.74) / 0.5 + 0.5;
  out[2] = onSleeve(x, y, z) || z < -0.15 || capeletOutside(x, y, z) < -CAPE ? 0 : smoothstep(0.5, 0.62, Math.abs(x));
}

// A shield of bronze on his chest, below the hood's point, with a raised rim.
export function gorget(x, y, z) {
  if (z < 0.15) return 0.2 - z;
  const outline = Math.max(Math.abs(x) - (0.3 - 0.2 * smoothstep(-0.72, -1.12, y)), Math.abs(y + 0.84) - 0.3);
  const surface = chest(x, y, z);
  const plate = Math.max(Math.abs(surface - 0.03) - 0.024, outline);
  const rim = Math.max(Math.abs(surface - 0.056) - 0.014, Math.abs(outline + 0.026) - 0.02);
  return Math.min(plate, rim);
}

// -- his mask: dark iron under the hood, a heavy brow, a muzzle for the grille, sockets for his optics ----------------
export function mask(x, y, z) {
  z -= FACE;
  let d = ellipsoid(x, y, z + 0.02, 0.37, 0.44, 0.4);
  d = smax(d, z - 0.37, 0.1);
  d = smin(d, capsule(x, y, z, -0.23, 0.22, 0.27, 0.23, 0.22, 0.27, 0.065), 0.08);
  d = smin(d, roundCone(x, y, z, 0, -0.06, 0.12, 0, -0.3, 0.17, 0.25, 0.17), 0.08);
  d = smax(d, -sphere(x + 0.15, y - 0.07, z - 0.43, 0.15), 0.03);
  d = smax(d, -sphere(x - 0.16, y - 0.08, z - 0.41, 0.13), 0.03);
  return smax(d, -0.12 - z, 0.02);
}

export const FACE_FORWARD = FACE;

// -- a skull: the servo-skull's, the staff's and the one on his chest -------------------------------------------------
export function skull(x, y, z) {
  let d = ellipsoid(x, y - 0.03, z + 0.02, 0.13, 0.12, 0.15);
  d = smin(d, ellipsoid(x, y + 0.05, z - 0.05, 0.095, 0.085, 0.1), 0.05);
  d = smin(d, ellipsoid(x - 0.072, y + 0.045, z - 0.075, 0.04, 0.03, 0.045), 0.03);
  d = smin(d, ellipsoid(x + 0.072, y + 0.045, z - 0.075, 0.04, 0.03, 0.045), 0.03);
  d = smin(d, box(x, y + 0.115, z - 0.07, 0.055, 0.03, 0.045, 0.015), 0.03);
  d = smax(d, -sphere(x - 0.046, y + 0.005, z - 0.13, 0.036), 0.012);
  d = smax(d, -sphere(x + 0.046, y + 0.005, z - 0.13, 0.036), 0.012);
  d = smax(d, -ellipsoid(x, y + 0.06, z - 0.14, 0.014, 0.026, 0.03), 0.008);
  d = smax(d, -box(x, y + 0.098, z - 0.115, 0.05, 0.004, 0.03), 0.004);
  const groove = Math.abs((((x + 0.055) % 0.022) + 0.022) % 0.022 - 0.011) - 0.0035;
  return smax(d, -Math.max(groove, box(x, y + 0.118, z - 0.11, 0.048, 0.022, 0.03)), 0.003);
}

