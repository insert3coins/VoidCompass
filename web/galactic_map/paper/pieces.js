// The Paper style's pieces: what stands on the chart. Stars on paper stalks, nebulae as nested cloud cards, the Bubble
// as a dome of slices, Sagittarius A* as a stepped relief of die-cut rings, Colonia's drums, flags on the far rim, and
// your ship on a stand: its portrait cut from card, or a paper dart. Each takes the harness (H) and places itself, or
// returns an outline and a print.
import * as THREE from '../vendor/three.module.min.js';
import * as P2 from './papercraft/paperkit-2d.js';
import { makeCard, imageCard, prismFold, extrudedLayerStack, paperMaterial } from './papercraft/paperkit-3d.js';

const D = P2.draw2, shade = P2.shade, mix = P2.mix, DEG = Math.PI / 180;

/** How a piece stands for a camera that always looks up the page (from +z), wherever it has moved to: a card faces it
 *  +-14 deg, a slotted cross turns ~24 deg off it so both planes read. (The harness's own turn aims every piece at the
 *  first view, which turns the far side of the galaxy edge-on by the time you get there.) */
const turns = P2.rng(11);
export function facing(cross = null) {
  if (!cross) return (turns() - 0.5) * 2 * 14 * DEG;
  return (turns() < 0.5 ? -1 : 1) * (24 + (turns() - 0.5) * 16) * DEG;
}

/** The chart's own colours: a navy page printed in cream and gold ink, stars in their classes' colours. */
export const PALETTE = {
  page: '#283253', pageDeep: '#1f2744', ink: '#241d36', cream: '#efe2c3', gold: '#e3b955', ember: '#d9743f',
  rose: '#c98a9c', teal: '#5aa1a0', violet: '#8c7cc0', ice: '#a6c4d4', rust: '#b9573f', stalk: '#4a4f74',
};

export const STARS = {
  O: { base: '#9fbbe6', core: '#eef3fb', accents: ['#efe2c3', '#e3b955'] },
  B: { base: '#b4c9ec', core: '#f3f1ea', accents: ['#efe2c3', '#d9743f'] },
  A: { base: '#e4e1d8', core: '#fbf5e6', accents: ['#8ea6d6', '#e3b955'] },
  F: { base: '#efdcaa', core: '#fbf1d6', accents: ['#c45f48', '#7d8bc8'] },
  G: { base: '#e8bb50', core: '#fbe9b2', accents: ['#b4523e', '#f2e4c4'] },
  K: { base: '#df8a4a', core: '#f8d596', accents: ['#f2e4c4', '#76488a'] },
  M: { base: '#c65f4a', core: '#efb187', accents: ['#f2e4c4', '#e3b955'] },
  dwarf: { base: '#d3deeb', core: '#fbf9f2', accents: ['#9bb3de', '#efe2c3'] },
  neutron: { base: '#8db6de', core: '#f4f9fd', accents: ['#e3c45e', '#efe2c3'] },
  brown: { base: '#9a5c4a', core: '#d69870', accents: ['#efe2c3', '#5d4a7a'] },
  young: { base: '#e6a35a', core: '#fbe2b0', accents: ['#5aa1a0', '#efe2c3'] },
  carbon: { base: '#b44a3e', core: '#e89a72', accents: ['#efe2c3', '#5aa1a0'] },
  'wolf-rayet': { base: '#86b0e8', core: '#f1f6fd', accents: ['#e3b955', '#c98a9c'] },
};
export const starColours = (kind) => STARS[kind] || STARS.F;

// -- outline helpers ----------------------------------------------------------------------------------------------------
function starPoints(n, R, inner, cx, cy) {
  const pts = [];
  for (let i = 0; i < n * 2; i += 1) {
    const a = Math.PI / 2 + (Math.PI * i) / n, r = i % 2 ? R * inner : R;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}
function rounded(pts, rounds = 2) {
  let out = pts;
  for (let k = 0; k < rounds; k += 1) {
    const next = [];
    for (let i = 0; i < out.length; i += 1) {
      const a = out[i], b = out[(i + 1) % out.length];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out = next;
  }
  return out;
}
const circle = (cx, cy, r, n = 40) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r]);
const fillPts = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
/** A small rounded four-point sparkle (tips never thinner than a hair of the piece). */
function sparkle(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (Math.PI * i) / 4, k = i % 2 ? 0.34 : 1;
    (i ? g.lineTo : g.moveTo).call(g, x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
  }
  g.closePath();
  g.fill();
}

/** Words printed on a card (the print space is y-up: the text is turned the right way up here). */
export function printWords(P, text, x, y, size, { font = 'Georgia, "Times New Roman", serif', weight = '600', colour = PALETTE.ink, align = 'center', spacing = 0.12, alpha = 0.86 } = {}) {
  P.draw((g) => {
    g.translate(x, y);
    g.scale(P.px, -P.px);
    g.globalAlpha = alpha;
    g.fillStyle = colour;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.font = `${weight} ${size / P.px}px ${font}`;
    if ('letterSpacing' in g) g.letterSpacing = `${(spacing * size) / P.px}px`;
    g.fillText(text, 0, 0);
  });
}

// -- stars ------------------------------------------------------------------------------------------------------------------
/** A star cut from card on a paper stalk: `points` rounded rays (5-8), radius R, the stalk `stalk` tall. */
export function starPiece(seed, { R = 0.8, points = 6, stalk = 1.4, kind = 'G' } = {}) {
  const r = P2.rng(seed);
  const inner = 0.56 + r() * 0.1, cy = stalk + R * 0.9, ray = rounded(starPoints(points, R, inner, 0, cy), 2);
  const pts = P2.fromDrawing((g) => {
    fillPts(g, ray);
    D.rect(g, -0.13, 0, 0.26, cy - R * 0.3, 0.06);
    D.rect(g, -0.3, 0, 0.6, 0.14, 0.06);
  }, { w: R * 2.5, h: cy + R * 1.1, res: 64, name: 'star' });
  const C = starColours(kind), innerRay = rounded(starPoints(points, R * 0.7, inner * 0.98, 0, cy), 2);
  const paint = (P) => {
    P.gradient(shade(C.base, 0.14), shade(C.base, -0.16), 0.6);
    P.felt(0.45);
    P.layer([[-0.13, -0.1], [0.13, -0.1], [0.13, cy - R * 0.55], [-0.13, cy - R * 0.55]], PALETTE.stalk, { lip: 0.6, shadow: 0.7 });
    P.layer(innerRay, mix(C.base, C.core, 0.45), { shadow: 0.9 });
    P.layer((g) => { g.fillStyle = C.accents[0]; for (let i = 0; i < points; i += 1) { const a = Math.PI / 2 + (Math.PI * 2 * i) / points; disc(g, Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.52, R * 0.075); } }, C.accents[0], { shadow: 0.6, lip: 0.6 });
    P.layer(circle(0, cy, R * 0.3), C.core, { shadow: 1, lip: 1 });
    P.glow((g) => disc(g, 0, cy, R * 0.26));
    P.draw((g) => { g.fillStyle = P2.rgba(C.accents[1], 0.8); sparkle(g, R * 0.42, cy + R * 0.46, R * 0.13); sparkle(g, -R * 0.5, cy - R * 0.3, R * 0.09); });
    P.innerShade(shade(C.base, -0.55), { alpha: 0.32, blurPx: 9 });
  };
  return [pts, paint];
}

/** A star's print, made once to stand on many cards, lit in its class's own light: the hot blue-white stars bright,
 *  the cool red dwarfs dim (the kit's own print lights every pane one lamp-amber). */
const STAR_LIGHT = { O: ['#cfe0ff', 1.6], B: ['#d7e4ff', 1.5], A: ['#f1f1ff', 1.35], F: ['#fff0cc', 1.15], G: ['#ffd889', 1.0],
  K: ['#ffb26c', 0.75], M: ['#ff8c63', 0.55], dwarf: ['#eef4ff', 1.5] };
export function printStar(H, pts, paint, kind, seed = 1) {
  const [glowColor, glow] = STAR_LIGHT[kind] || STAR_LIGHT.G;
  return makeCard(pts, { paint, paper: H.paper, seed, thickness: 0.08, edgeWidth: 0.08, pxPerUnit: 40, effects: 1, back: 'mirror', glowColor, glow }).material;
}

// -- nebulae ----------------------------------------------------------------------------------------------------------------
const NEBULA = { rose: PALETTE.rose, teal: PALETTE.teal, violet: PALETTE.violet, gold: '#d4ae66', ice: PALETTE.ice };
export const nebulaTint = (tint) => NEBULA[tint] || PALETTE.violet;

function paintCloud(colour, seed) {
  return (P) => {
    const { box } = P, r = P2.rng(seed);
    P.gradient(shade(colour, 0.18), shade(colour, -0.14), 0.5);
    P.felt(0.5);
    const crest = P2.shape.cloud(P2.rng(seed + 1), { w: box.w * 0.78, h: box.h * 0.7, puffs: 4 }).map(([x, y]) => [x + (r() - 0.5) * box.w * 0.08, y + box.h * 0.22]);
    P.layer(crest, shade(colour, 0.2), { lip: 1, shadow: 0.8 });
    P.layer((g) => { for (let i = 0; i < 3; i += 1) disc(g, box.x0 + box.w * (0.25 + 0.25 * i + (r() - 0.5) * 0.1), box.h * (0.25 + r() * 0.35), box.h * 0.06); }, mix(colour, PALETTE.cream, 0.6), { shadow: 0.6 });
    P.marks('dot', { color: PALETTE.cream, alpha: 0.65, size: 0.06, density: 0.18 });
    P.draw((g) => { g.fillStyle = P2.rgba(PALETTE.cream, 0.85); for (let i = 0; i < 2; i += 1) sparkle(g, box.x0 + box.w * (0.3 + 0.4 * r()), box.h * (0.35 + 0.4 * r()), box.h * 0.07); });
    P.innerShade(shade(colour, -0.55), { alpha: 0.3, blurPx: 10 });
  };
}

function nebulaLayers(tint, size, seed) {
  const colour = nebulaTint(tint), r = P2.rng(seed), layers = [];
  for (let i = 0; i < 3; i += 1) {
    const w = (6.2 - i * 1.2) * size, h = (3.6 - i * 0.75) * size;
    layers.push({ pts: P2.shape.cloud(P2.rng(seed * 7 + i), { w, h, puffs: 5 - i }), paint: paintCloud(shade(colour, -0.14 + i * 0.12), seed * 13 + i), d: (i - 1) * 0.9 * size, dx: (r() - 0.5) * 0.6 * size });
  }
  return layers;
}

/** A nebula as three nested cloud cards, the back one tallest and darkest; `size` 1 is a landmark's. */
export function nebula(H, x, z, { tint = 'violet', size = 1, seed = 1, yaw = null } = {}) {
  return H.stack(x, z, nebulaLayers(tint, size, seed), { yaw: yaw ?? facing(), sway: 0.15 });
}

/** A small nebula's three cards printed once, to stand many times (the chart's filler): [{ pts, materials, d, dx }]. */
export function nebulaPrints(H, { tint = 'violet', size = 0.45, seed = 1 } = {}) {
  return nebulaLayers(tint, size, seed).map((layer) => ({ ...layer, materials: H.printed(layer.pts, layer.paint) }));
}
/** Stands a printed nebula (nebulaPrints) at x, z: a stack of cards each on its own hinge, as H.stack lays them. */
export function standNebula(H, x, z, layers, { yaw = facing(), scale = 1 } = {}) {
  const nx = Math.sin(yaw), nz = Math.cos(yaw);
  return layers.map((layer) => H.popup(layer.pts, null, { materials: layer.materials, yaw, scale, sway: 0.15,
    x: x + (nx * layer.d + nz * layer.dx) * scale, z: z + (nz * layer.d - nx * layer.dx) * scale }));
}

// -- small things of the sky: ringed planets, comets, rocks, dust ridges ------------------------------------------------------
export function planetPiece(seed, { R = 0.62, stalk = 1.1, base = '#c9a46c', ring = '#efe2c3', band = '#9c6a4e' } = {}) {
  const r = P2.rng(seed), cy = stalk + R, tilt = -0.25 + (r() - 0.5) * 0.2;
  const pts = P2.fromDrawing((g) => {
    D.ell(g, 0, cy, R, R);
    D.ell(g, 0, cy, R * 1.9, R * 0.42, tilt);
    D.rect(g, -0.12, 0, 0.24, cy - R * 0.5, 0.05);
    D.rect(g, -0.28, 0, 0.56, 0.13, 0.05);
  }, { w: R * 4.2, h: cy + R * 1.2, res: 64, name: 'planet' });
  const paint = (P) => {
    P.fill(shade(ring, -0.1));
    P.felt(0.4);
    P.layer([[-0.12, -0.1], [0.12, -0.1], [0.12, cy - R * 0.6], [-0.12, cy - R * 0.6]], PALETTE.stalk, { lip: 0.6 });
    // the ring's far half (above the planet's middle) goes behind the planet, its near half in front
    P.layer((g) => { g.beginPath(); g.ellipse(0, cy, R * 1.9, R * 0.42, tilt, 0, Math.PI); g.ellipse(0, cy, R * 1.25, R * 0.22, tilt, Math.PI, 0, true); g.fill(); }, shade(ring, -0.08), { shadow: 0.8 });
    P.layer(circle(0, cy, R), base, { shadow: 1, lip: 1 });
    P.layer((g) => { g.save(); g.beginPath(); g.arc(0, cy, R, 0, Math.PI * 2); g.clip(); for (const k of [-0.45, 0.05, 0.5]) { g.save(); g.translate(0, cy + k * R); g.rotate(tilt); g.fillRect(-R * 1.2, -R * 0.1, R * 2.4, R * 0.2); g.restore(); } g.restore(); }, band, { shadow: 0.5, lip: 0.5 });
    P.layer((g) => { g.beginPath(); g.ellipse(0, cy, R * 1.9, R * 0.42, tilt, Math.PI, Math.PI * 2); g.ellipse(0, cy, R * 1.25, R * 0.22, tilt, Math.PI * 2, Math.PI, true); g.fill(); }, ring, { shadow: 1, lip: 1 });
    P.innerShade(shade(base, -0.6), { alpha: 0.3, blurPx: 8 });
  };
  return [pts, paint];
}

export function cometPiece(seed, { L = 2.2, stalk = 1.2, head = '#e9f0f4', tail = '#7fb8bf' } = {}) {
  const r = P2.rng(seed), hx = L * 0.32, hy = stalk + 0.45, a = 2.55 + (r() - 0.5) * 0.25;
  const tip = [hx + Math.cos(a) * L, hy + Math.sin(a) * L * 0.55];
  const tailPts = [[hx + 0.05, hy + 0.36], [tip[0], tip[1] + 0.12], [tip[0] - 0.05, tip[1] - 0.08], [hx + 0.05, hy - 0.34]];
  const pts = P2.fromDrawing((g) => {
    fillPts(g, tailPts);
    D.ell(g, hx, hy, 0.4, 0.4);
    D.rect(g, hx - 0.11, 0, 0.22, hy - 0.2, 0.05);
    D.rect(g, hx - 0.26, 0, 0.52, 0.12, 0.05);
  }, { w: L * 2.4, h: hy + L * 0.9, res: 64, name: 'comet' });
  const paint = (P) => {
    P.gradient(shade(tail, 0.12), shade(tail, -0.12), 0.9);
    P.felt(0.4);
    P.layer([[hx - 0.11, -0.1], [hx + 0.11, -0.1], [hx + 0.11, hy - 0.3], [hx - 0.11, hy - 0.3]], PALETTE.stalk, { lip: 0.6 });
    P.layer([[hx, hy + 0.22], [tip[0] * 0.75 + hx * 0.25, tip[1] * 0.75 + hy * 0.25 + 0.04], [hx, hy - 0.18]], shade(tail, 0.28), { shadow: 0.8 });
    P.layer(circle(hx, hy, 0.4), head, { shadow: 1, lip: 1 });
    P.glow((g) => disc(g, hx, hy, 0.24));
    P.marks('dot', { color: PALETTE.cream, alpha: 0.6, size: 0.08, density: 0.25 });
    P.innerShade(shade(tail, -0.6), { alpha: 0.25, blurPx: 8 });
  };
  return [pts, paint];
}

export function rockPiece(seed, { w = 1.6, h = 0.95, base = '#5d5878' } = {}) {
  const pts = P2.shape.mound(P2.rng(seed), { w, h, lobes: 4, depth: 0.22 });
  const paint = (P) => {
    const { box } = P;
    P.gradient(shade(base, 0.18), shade(base, -0.16), 0.7);
    P.felt(0.5);
    P.layer([[box.x0 + box.w * 0.52, 0], [box.x1, 0], [box.x1, box.h * 0.5], [box.x0 + box.w * 0.62, box.h]], shade(base, -0.16), { shadow: 0.7 });
    P.layer([[box.x0 + box.w * 0.12, box.h * 0.45], [box.x0 + box.w * 0.42, box.h * 0.92], [box.x0 + box.w * 0.5, box.h * 0.5]], shade(base, 0.22), { lip: 0.8 });
    P.marks('dot', { color: PALETTE.cream, alpha: 0.35, size: 0.05, density: 0.4 });
    P.innerShade(shade(base, -0.6), { alpha: 0.3, blurPx: 8 });
  };
  return [pts, paint];
}

// -- landmarks ------------------------------------------------------------------------------------------------------------------
/** A wall or lid print for drums and plinths: two tones, panel grooves, a band, and (walls) a row of lit windows. */
function paintPanels(colour, { windows = true, band = PALETTE.gold, seed = 1 } = {}) {
  return (P) => {
    const { box } = P, r = P2.rng(seed);
    P.gradient(shade(colour, 0.14), shade(colour, -0.14), 0.6);
    P.felt(0.45);
    P.marks('panel', { color: shade(colour, -0.5), alpha: 0.35, size: Math.min(0.35, 0.9 / Math.max(0.5, P.U)), width: 1.4 });
    if (windows) {
      const y = box.y0 + box.h * 0.58, w = box.w;
      P.layer([[box.x0, y - box.h * 0.11], [box.x1, y - box.h * 0.11], [box.x1, y + box.h * 0.11], [box.x0, y + box.h * 0.11]], band, { shadow: 0.8, lip: 0.8 });
      const n = Math.max(2, Math.round(w / 0.42));
      P.layer((g) => { for (let i = 0; i < n; i += 1) { if (r() < 0.25) continue; const x = box.x0 + (i + 0.5) * (w / n); g.fillRect(x - 0.09, y - box.h * 0.06, 0.18, box.h * 0.12); } }, '#ffd88a', { shadow: 0.4, lip: 0 });
      P.glow((g) => { for (let i = 0; i < n; i += 1) { const x = box.x0 + (i + 0.5) * (w / n); g.fillRect(x - 0.08, y - box.h * 0.05, 0.16, box.h * 0.1); } });
    }
    P.innerShade(shade(colour, -0.6), { alpha: 0.28, blurPx: 8 });
  };
}

/** A station drum: an eight-sided prism with lit windows and a crossed mast on its lid. */
export function stationDrum(H, x, z, { r = 1.1, h = 1.5, colour = '#cfc2a2', band = PALETTE.teal, seed = 5, mast = true } = {}) {
  const drum = prismFold(P2.shape.ngon(8, r), { h, roof: 'flat', center: true, paper: H.paper, seed,
    paints: { wall: [paintPanels(colour, { band, seed }), paintPanels(shade(colour, -0.06), { band, seed: seed + 1 })], roof: paintPanels(shade(colour, 0.08), { windows: false, seed: seed + 2 }) },
    print: H.cardOpts(x, z) });
  const handle = H.popup(null, null, { node: drum, x, z, height: h, solid: r });
  H.glowing(drum);
  if (mast) {
    const pts = P2.fromDrawing((g) => { D.rect(g, -0.1, 0, 0.2, 1.3, 0.05); D.ell(g, 0, 1.45, 0.26, 0.26); D.rect(g, -0.42, 0.75, 0.84, 0.16, 0.05); }, { w: 1.1, h: 1.8, res: 64, name: 'mast' });
    const paint = (P) => { P.gradient(shade(PALETTE.cream, 0.06), shade(PALETTE.cream, -0.14), 0.6); P.felt(0.4); P.layer(circle(0, 1.45, 0.16), PALETTE.ember, { shadow: 1 }); P.glow((g) => disc(g, 0, 1.45, 0.12)); };
    const m = H.popup(pts, paint, { parent: drum.userData.top, x: 0, z: 0, cross: true, yaw: 0.4, order: handle.order + 0.6 });
    H.glowing(m.group);
  }
  return handle;
}

/** The Bubble: a dome of five slices printed with the lights of settled worlds, Sol's star before it, drums at its foot. */
export function bubble(H, x, z, { seed = 3 } = {}) {
  const slices = [0, 1, 2, 3, 4].map((i) => (P) => {
    const { box } = P, r = P2.rng(seed * 5 + i), c = shade('#6f97a8', -0.1 + i * 0.06);
    P.gradient(shade(c, 0.16), shade(c, -0.14), 0.4);
    P.felt(0.45);
    P.layer((g) => { for (let k = 0; k < 3; k += 1) { const y = box.h * (0.25 + k * 0.22); g.fillRect(box.x0, y, box.w, box.h * 0.035); } }, shade(c, 0.24), { shadow: 0.5, lip: 0.7 });
    const lights = [];
    for (let k = 0; k < 16; k += 1) lights.push([box.x0 + box.w * (0.08 + 0.84 * r()), box.h * (0.08 + 0.7 * r()), box.h * (0.025 + 0.02 * r())]);
    P.layer((g) => { for (const [lx, ly, lr] of lights) disc(g, lx, ly, lr); }, '#ffd88a', { shadow: 0.5, lip: 0 });
    P.glow((g) => { for (const [lx, ly, lr] of lights) disc(g, lx, ly, lr * 0.9); });
    P.innerShade(shade(c, -0.6), { alpha: 0.3, blurPx: 10 });
  });
  const handles = H.dome(x, z - 0.6, { r: 2.5, h: 2.1, n: 5, paint: slices, yaw: facing() * 0.5 });
  for (const h of handles) H.glowing(h.group);
  const [spts, spaint] = starPiece(seed * 31 + 1, { R: 0.95, points: 8, stalk: 1.9, kind: 'G' });
  handles.push(H.popup(spts, spaint, { x: x + 1.9, z: z + 1.9, cross: true, yaw: facing('full'), sway: 0.2 }));
  handles.push(stationDrum(H, x - 2.6, z + 1.4, { r: 0.6, h: 0.9, seed: seed + 11, mast: false }));
  handles.push(stationDrum(H, x + 3.1, z - 0.4, { r: 0.5, h: 1.2, colour: '#d8c8a8', band: PALETTE.ember, seed: seed + 17 }));
  return handles;
}

/** Sagittarius A*: a stepped relief of die-cut rings (the accretion disc, its fire, the dark heart), standing on the page
 *  over the core's gold on its own fold, so it folds flat like any card. */
export function blackHole(H, x, z, { R = 2.4, seed = 9 } = {}) {
  const shape = circle(0, R, R, 72);
  const swirl = (colour, seedOff) => P2.printCard(shape, { pxPerUnit: 48, sheet: null, seed: seed + seedOff, paint: (P) => {
    P.gradient(shade(colour, 0.14), shade(colour, -0.14), 0.6);
    P.felt(0.4);
    P.draw((g) => { g.strokeStyle = P2.rgba(shade(colour, -0.35), 0.55); g.lineCap = 'round'; g.lineWidth = 0.09;
      for (let k = 0; k < 7; k += 1) { const rr = R * (0.55 + 0.06 * k), a0 = k * 0.9; g.beginPath(); g.arc(0, R, rr, a0, a0 + 1.4); g.stroke(); } });
    P.draw((g) => { g.fillStyle = P2.rgba(PALETTE.cream, 0.8); for (let k = 0; k < 5; k += 1) sparkle(g, Math.cos(k * 1.3) * R * 0.85, R + Math.sin(k * 1.3) * R * 0.85, R * 0.05); });
  } }).canvas;
  const layers = [
    { depth: 0.1, color: '#e0a04c', scale: 1, faceCanvas: swirl('#e0a04c', 1) },
    { depth: 0.1, color: '#f0c866', scale: 0.8, faceCanvas: swirl('#f0c866', 2) },
    { depth: 0.1, color: '#a8649a', scale: 0.6 },
    { depth: 0.1, color: '#4a3c7c', scale: 0.44 },
    { depth: 0.1, color: '#231c38', scale: 0.3 },
  ];
  const relief = extrudedLayerStack(shape, { layers, paper: H.paper, seed });
  relief.children.forEach((mesh, i) => { mesh.position.y = R * (1 - (layers[i].scale ?? 1)); });
  // its layers telescope as it rises, but folded each still lies on the one below (all in one plane, they flicker)
  const telescope = relief.userData.follow;
  relief.userData.follow = (p) => {
    telescope(p);
    relief.children.forEach((mesh, i) => { mesh.position.z = Math.max(mesh.position.z, i * layers[i].depth); });
  };
  const disc = H.popup(null, null, { node: relief, x, z, height: 2 * R, solid: 1.6 });
  const ring = [];
  for (let k = 0; k < 5; k += 1) {
    const a = 0.6 + k * 1.25, kind = ['K', 'B', 'G', 'M', 'A'][k];
    const [pts, paint] = starPiece(seed * 17 + k, { R: 0.55 + 0.1 * (k % 2), points: 5 + (k % 3), stalk: 0.9 + 0.5 * (k % 2), kind });
    ring.push(H.popup(pts, paint, { x: x + Math.cos(a) * 3.6, z: z + Math.sin(a) * 2.4 + 0.6, cross: true, yaw: facing('full'), sway: 0.2 }));
  }
  return [disc, ...ring];
}

/** Colonia: three drums of different heights round a taller hub, lit at every window. */
export function colony(H, x, z, { seed = 21 } = {}) {
  return [
    stationDrum(H, x, z - 0.4, { r: 1.05, h: 2.3, colour: '#d8cba8', band: PALETTE.teal, seed }),
    stationDrum(H, x - 2.3, z + 0.9, { r: 0.75, h: 1.3, colour: '#cbbd9c', band: PALETTE.ember, seed: seed + 5, mast: false }),
    stationDrum(H, x + 2.2, z + 1.1, { r: 0.7, h: 1.0, colour: '#d2c4a4', band: PALETTE.gold, seed: seed + 9 }),
  ];
}

const PENNANTS = { teal: PALETTE.teal, rust: PALETTE.rust, cream: '#e7d9b8', gold: PALETTE.gold, ember: PALETTE.ember };
/** A flag on a tall pole with a buttress foot: Beagle Point's (tall, `rim`), or an expedition beacon's. */
export function flag(H, x, z, { tint = 'ember', height = 4.6, seed = 31, emblem = 'star', swallow = false } = {}) {
  const colour = PENNANTS[tint] || PALETTE.ember, top = height, fw = height * 0.42, fh = height * 0.26;
  const cloth = swallow
    ? [[0.08, top - 0.15], [fw, top - 0.05], [fw * 0.78, top - fh * 0.5], [fw, top - fh + 0.05], [0.08, top - fh]]
    : [[0.08, top - 0.12], [fw, top - fh * 0.45], [0.08, top - fh]];
  const pts = P2.fromDrawing((g) => {
    D.rect(g, -0.14, 0, 0.28, top + 0.1, 0.06);
    D.ell(g, 0, top + 0.22, 0.22, 0.22);
    fillPts(g, cloth);
    D.rect(g, -0.42, 0, 0.84, 0.16, 0.06);
  }, { w: fw * 2 + 0.6, h: top + 0.6, res: 56, name: 'flag' });
  const ex = fw * (swallow ? 0.4 : 0.36), ey = top - fh * 0.48;
  const paint = (P) => {
    P.gradient(shade('#d9c8a4', 0.08), shade('#b9a684', -0.1), 0.6);
    P.felt(0.4);
    P.layer(cloth, colour, { shadow: 1, lip: 1 });
    P.layer(cloth.map(([px, py]) => [px, py]).slice(0, 2).concat([[fw * 0.5, top - fh * 0.32], [0.08, top - fh * 0.42]]), shade(colour, 0.18), { shadow: 0.6, lip: 0.8 });
    if (emblem === 'star') P.layer((g) => fillPts(g, rounded(starPoints(5, fh * 0.2, 0.5, ex, ey), 1)), PALETTE.cream, { shadow: 1 });
    else P.layer(circle(ex, ey, fh * 0.15), PALETTE.cream, { shadow: 1 });
    P.layer(circle(0, top + 0.22, 0.15), PALETTE.gold, { shadow: 1, lip: 1 });
    P.innerShade('#3a2a1a', { alpha: 0.25, blurPx: 8 });
  };
  const second = { pts: [[-0.9, 0], [0.9, 0], [0.18, 1.4], [-0.18, 1.4]], ymax: 1.4 };
  return H.popup(pts, paint, { x, z, cross: 'half-front', second, yaw: facing('half'), sway: 0.25 });
}

// -- your ship ------------------------------------------------------------------------------------------------------------------
/** Which way the dart points for a jump of (dx, dz) on the page: the way you went, but always into the page (never
 *  more than 60 deg off straight up it), so the camera, which looks up the page, sees its wings and lit engines. */
export function shipYaw(dx, dz) {
  const a = Math.atan2(dx, -Math.abs(dz)), limit = Math.PI - 1.05;
  return Math.abs(a) < limit ? (a < 0 ? -limit : limit) : a;
}

/** A ship's portrait with the border a cutter leaves round a die-cut figure: the silhouette spread a little all round
 *  in cream card (rounded at its corners), the picture printed on it. `border` is a share of the picture's longer side. */
function bordered(img, border = 0.035, card = '#f1e7cf') {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, pad = Math.max(2, Math.round(Math.max(w, h) * border));
  const canvas = (cw, ch) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
  const out = canvas(w + pad * 2, h + pad * 2), spread = canvas(out.width, out.height), s = spread.getContext('2d');
  for (const [k, n] of [[1, 28], [0.66, 20], [0.33, 12]]) {
    for (let i = 0; i < n; i += 1) { const a = (i / n) * Math.PI * 2; s.drawImage(img, pad + Math.cos(a) * pad * k, pad + Math.sin(a) * pad * k, w, h); }
  }
  s.drawImage(img, pad, pad, w, h);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = card;
  s.fillRect(0, 0, out.width, out.height);
  const g = out.getContext('2d');
  g.drawImage(spread, 0, 0);
  g.drawImage(img, pad, pad, w, h);
  return out;
}

/** The ship you fly as a stand-up figure, the way a boxed game's miniatures were card: its portrait (the deck's own,
 *  every one drawn nose to the right) cut out with a cream border, on card with a kraft back, leaning back on the
 *  stand so a camera looking down the page sees it whole. Its scale.x of -1 turns it to fly left; userData.roll turns
 *  it in its own plane, on the stand's joint (nose up to climb away up the page, down to come down it). */
export function shipStandee(H, img, { height = 2.3, lean = 0.36 } = {}) {
  const card = imageCard(bordered(img), { height, paper: H.paper, thickness: 0.06, back: 'kraft', contact: 0, rim: 0.05, alphaTest: 0.5 });
  const { width } = card.userData.card;
  card.position.set(0, -height * 0.3, 0.14);   // the stand holds it a third of the way up, from behind
  const roll = new THREE.Group();
  roll.add(card);
  const tilt = new THREE.Group();
  tilt.rotation.x = -lean;
  tilt.add(roll);
  const figure = new THREE.Group();
  figure.add(tilt);
  figure.userData.size = { width, height };
  figure.userData.roll = roll;
  figure.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return figure;
}

/** Lets a figure go (its own prints and geometry), keeping the paper every card shares. */
function dispose(node, paper) {
  const shared = new Set(Object.values(paper || {}).filter((value) => value?.isTexture));
  node.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry?.dispose();
    for (const m of [].concat(o.material || [], o.customDepthMaterial || [])) {
      for (const key of ['map', 'normalMap', 'emissiveMap', 'alphaMap']) if (m[key] && !shared.has(m[key])) m[key].dispose();
      m.dispose();
    }
  });
}

/** Your ship on a slotted stand, built as one node that rises on its own hinge: a paper dart (wings over a keel, a tail
 *  fin, a lit canopy, twin engines), or, once node.userData.wear(picture) has a portrait, the ship you fly cut from
 *  card (shipStandee). node.userData.point(dx, dz) turns it the way a jump went: the dart turns (shipYaw); the
 *  portrait faces you, flies left or right, and tips its nose up for a jump up the page or down for one down it. */
export function paperShip(H, { colour = PALETTE.ember, trim = PALETTE.teal, seed = 77 } = {}) {
  const group = new THREE.Group(), ship = new THREE.Group(), body = new THREE.Group();
  const card = (pts, paint, opts = {}) => makeCard(pts, { paint, paper: H.paper, seed: seed + group.children.length * 7 + body.children.length, thickness: 0.06, edgeWidth: 0.05, pxPerUnit: 56, folds: [], back: 'mirror', contact: { amount: 0, height: 0.4 }, ...opts });
  const stand = 2.3;
  // the stand: two strips slotted at right angles, flared at the foot
  const post = [[-0.42, 0], [0.42, 0], [0.16, 0.45], [0.12, stand], [-0.12, stand], [-0.16, 0.45]];
  const postPaint = (P) => { P.gradient(shade(PALETTE.cream, 0.04), shade('#b9a684', -0.06), 0.4); P.felt(0.4); P.layer([[-0.42, 0], [0.42, 0], [0.2, 0.3], [-0.2, 0.3]], trim, { shadow: 0.8, lip: 0.8 }); };
  for (const yaw of [0, Math.PI / 2]) { const m = card(post, postPaint, { folds: ['bottom'] }); m.rotation.y = yaw; group.add(m); }
  // the wings: one planform lying flat, the nose forward (+z), cut from cream card with a coloured leading edge
  const wing = [[0, -1.7], [1.35, 0.95], [0.42, 0.72], [0, 0.98], [-0.42, 0.72], [-1.35, 0.95]];
  const wingPaint = (P) => {
    P.gradient(shade(PALETTE.cream, 0.08), shade(PALETTE.cream, -0.12), 0.3);
    P.felt(0.4);
    P.layer([[0, -1.7], [1.35, 0.95], [1.12, 0.92], [0, -1.25], [-1.12, 0.92], [-1.35, 0.95]], colour, { shadow: 1, lip: 1 });
    P.layer([[0.5, 0.2], [0.95, 0.8], [0.75, 0.78], [0.38, 0.25]], trim, { shadow: 0.8 });
    P.layer([[-0.5, 0.2], [-0.95, 0.8], [-0.75, 0.78], [-0.38, 0.25]], trim, { shadow: 0.8 });
    P.layer(circle(0, -0.55, 0.2, 24), '#cfe9ef', { shadow: 1, lip: 1 });
    P.glow((g) => disc(g, 0, -0.55, 0.14));
    P.innerShade('#4a3018', { alpha: 0.22, blurPx: 8 });
  };
  const wings = card(wing, wingPaint, { glowColor: '#bfeeff', glow: 1.1 });
  wings.rotation.x = -Math.PI / 2;
  wings.position.y = 0.42;
  // the keel: the fold under the wings, seen from the side, and a tail fin above them
  const keel = [[-1.6, 0], [1.0, 0], [1.7, 0.2], [1.6, 0.42], [-1.0, 0.42], [-1.6, 0.3]];
  const keelPaint = (P) => { P.gradient(shade(colour, 0.12), shade(colour, -0.14), 0.4); P.felt(0.4); P.layer([[-1.4, 0.12], [1.3, 0.12], [1.25, 0.22], [-1.3, 0.22]], PALETTE.cream, { shadow: 0.8, lip: 0.8 }); };
  const keelCard = card(keel, keelPaint);
  keelCard.rotation.y = -Math.PI / 2;
  const fin = [[-0.75, 0], [0.15, 0], [-0.45, 0.75], [-0.78, 0.75]];
  const finCard = card(fin, (P) => { P.gradient(shade(trim, 0.12), shade(trim, -0.12), 0.4); P.felt(0.4); P.layer([[-0.7, 0.45], [-0.3, 0.45], [-0.38, 0.6], [-0.72, 0.6]], PALETTE.cream, { shadow: 0.8 }); });
  finCard.rotation.y = -Math.PI / 2;
  finCard.position.set(0, 0.44, -0.2);
  // twin engines glued to the wings' trailing edge, either side of the fin, their nozzles lit
  const nozzle = rounded([[-0.24, 0], [0.24, 0], [0.24, 0.32], [-0.24, 0.32]], 2);
  const nozzlePaint = (P) => { P.gradient(shade(PALETTE.ink, 0.25), PALETTE.ink, 0.3); P.felt(0.4); P.layer(circle(0, 0.16, 0.12, 20), '#9fe6f2', { shadow: 1, lip: 1 }); P.glow((g) => disc(g, 0, 0.16, 0.1)); };
  const engines = [-0.36, 0.36].map((x) => { const m = card(nozzle, nozzlePaint, { glowColor: '#8fe6ff', glow: 2 }); m.position.set(x, 0.42, -0.97); return m; });
  body.add(wings, keelCard, finCard, ...engines);
  body.rotation.x = -0.24;           // the nose a little raised, as if climbing away up the page
  ship.add(body);
  ship.position.y = stand + 0.04;
  ship.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  group.add(ship);
  group.userData.ship = ship;
  let figure = null, heading = [0, -1];
  const aim = () => {
    const [dx, dz] = heading, length = Math.hypot(dx, dz) || 1;
    if (figure) {
      ship.rotation.y = 0;
      figure.scale.x = dx < -1e-6 ? -1 : 1;                       // (the mirror carries the tip round with it)
      figure.userData.roll.rotation.z = 0.3 * Math.max(-1, Math.min(1, -dz / length));
    } else ship.rotation.y = shipYaw(dx, dz);
  };
  group.userData.point = (dx, dz) => { heading = [dx, dz]; aim(); };
  group.userData.wear = (img) => {
    if (figure) { ship.remove(figure); dispose(figure, H.paper); figure = null; }
    if (img) { figure = shipStandee(H, img); ship.add(figure); }
    body.visible = !figure;
    aim();
  };
  aim();
  return group;
}

/** A ring of inked dashes and a cross, printed flat on the page where you are (a paper mark, never a glow), with its
 *  words beside it. The words are a print of their own so they can go wherever they're clear of the chart's printed
 *  names: mark.userData.placeWords('below' | 'right' | 'left' | null), and mark.userData.wordsBox(where, x, z, pad)
 *  says where on the page they'd lie ({x0, x1, z0, z1}) with the mark at (x, z). */
export function hereMark(H, { radius = 1.6, colour = PALETTE.cream, words = 'YOU ARE HERE' } = {}) {
  const mark = (canvas, w, h) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = H.renderer.capabilities.getMaxAnisotropy();
    const mat = paperMaterial({ map: tex });
    Object.assign(mat, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, opacity: 0.82 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    mesh.renderOrder = 2;
    return mesh;
  };
  const size = 512, c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), r = P2.rng(5), R = size * 0.36;
  g.translate(size / 2, size / 2);
  g.strokeStyle = colour; g.lineCap = 'round';
  for (let i = 0; i < 11; i += 1) {
    const a0 = (i / 11) * Math.PI * 2 + (r() - 0.5) * 0.08, a1 = a0 + (Math.PI * 2 / 11) * (0.55 + r() * 0.1);
    g.lineWidth = size * (0.016 + r() * 0.008);
    g.beginPath(); g.arc(0, 0, R * (0.97 + r() * 0.06), a0, a1); g.stroke();
  }
  g.lineWidth = size * 0.02;
  g.beginPath(); g.moveTo(-R * 0.2, 0); g.lineTo(R * 0.2, 0); g.moveTo(0, -R * 0.2); g.lineTo(0, R * 0.2); g.stroke();
  const ring = mark(c, radius * 2 / 0.72, radius * 2 / 0.72);

  // the words: inked in capitals, about a fifth of the ring's radius tall
  const px = 64, unit = (radius * 0.21) / px, font = `600 ${px}px Georgia, "Times New Roman", serif`, spacing = px * 0.24;
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = font;
  if ('letterSpacing' in measure) measure.letterSpacing = `${spacing}px`;
  const textWidth = Math.ceil(measure.measureText(words).width);
  const wc = document.createElement('canvas');
  wc.width = textWidth + px; wc.height = Math.round(px * 1.5);
  const w = wc.getContext('2d');
  w.fillStyle = colour; w.textAlign = 'center'; w.textBaseline = 'middle'; w.font = font;
  if ('letterSpacing' in w) w.letterSpacing = `${spacing}px`;
  w.fillText(words, wc.width / 2 + spacing / 2, wc.height / 2);   // (the spacing trails the last letter)
  const label = mark(wc, wc.width * unit, wc.height * unit);

  const group = new THREE.Group();
  group.add(ring, label);
  const half = (textWidth * unit) / 2;
  const at = { below: [0, radius * 1.22], right: [radius * 1.1 + half, 0], left: [-(radius * 1.1 + half), 0] };
  group.userData.wordsBox = (where, x, z, pad = 0) => {
    const [dx, dz] = at[where], hh = px * unit * 0.42;
    return { x0: x + dx - half - pad, x1: x + dx + half + pad, z0: z + dz - hh - pad, z1: z + dz + hh + pad };
  };
  group.userData.placeWords = (where) => {
    label.visible = Boolean(at[where]);
    if (at[where]) label.position.set(at[where][0], 0, at[where][1]);
    group.userData.wordsAt = at[where] ? where : null;
  };
  group.userData.placeWords('below');
  return group;
}

/** Stitches of thread lying on the page along a polyline of page points: [[x, z], ...]. One mesh; `update` redraws it. */
export function stitches({ colour = PALETTE.ember, width = 0.09, stitch = 0.34, gap = 0.2, y = 0.025, opacity = 0.95 } = {}) {
  const geometry = new THREE.BufferGeometry();
  const material = paperMaterial({ color: colour });
  Object.assign(material, { transparent: opacity < 1, opacity, polygonOffset: true, polygonOffsetFactor: -1 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  mesh.userData.update = (points) => {
    const pos = [], index = [];
    let carry = 0;
    for (let i = 1; i < points.length; i += 1) {
      const [ax, az] = points[i - 1], [bx, bz] = points[i], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      if (L < 1e-6) continue;
      const ux = dx / L, uz = dz / L, nx = -uz * width / 2, nz = ux * width / 2;
      for (let s = carry; s < L; s += stitch + gap) {
        const e = Math.min(L, s + stitch), x0 = ax + ux * s, z0 = az + uz * s, x1 = ax + ux * e, z1 = az + uz * e, k = pos.length / 3;
        pos.push(x0 + nx, y, z0 + nz, x0 - nx, y, z0 - nz, x1 - nx, y, z1 - nz, x1 + nx, y, z1 + nz);
        index.push(k, k + 2, k + 1, k, k + 3, k + 2);   // wound to face up, toward the camera
      }
      carry = Math.max(0, ((carry - L) % (stitch + gap) + (stitch + gap)) % (stitch + gap));
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  };
  return mesh;
}
