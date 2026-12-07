// The Paper style's printed chart, the ground every piece stands on. A navy sheet with the galaxy laid on it in torn
// paper (the arms lighter, the core a gold glow), the 42 Codex regions' borders and names, stardust, the folds of a
// map that has been opened many times, the route you've flown stitched in thread, and a label naming whose chart it is.
import './chart.js';
import { PALETTE } from './pieces.js';

const C = self.StarChart;
const LIGHT = [0.12, -0.12];   // a printed layer's shadow falls away from the key: right, and up the page

/** Glow (0..255) at a page point, from the regions' softened tone map. */
export function glowSampler(regions) {
  const size = regions.glow.size, cell = regions.extent / size, data = regions.glow.data;
  return (px, pz) => {
    const [x, , z] = C.fromPage(px, pz);
    const i = Math.floor((x - regions.x0) / cell), j = Math.floor((z - regions.z0) / cell);
    return i < 0 || j < 0 || i >= size || j >= size ? 0 : data[j * size + i];
  };
}

/** Loops of the glow map at `level`, as page outlines, simplified and softened. */
function glowLoops(regions, level, minArea) {
  const size = regions.glow.size, cell = regions.extent / size;
  return C.contours(regions.glow.data, size, level, { minArea }).map((loop) => C.smooth(C.simplify(loop, 0.55), 1)
    .map(([gx, gz]) => C.toPage([regions.x0 + (gx + 0.5) * cell, 0, regions.z0 + (gz + 0.5) * cell])));
}

/** How a place's name is printed: its words, where (below it, or beside it), and its type. */
function nameOf(mark) {
  const italic = mark.kind === 'nebula';
  return { words: italic ? mark.name : mark.name.toUpperCase(), x: mark.x, z: mark.z + (mark.below ?? 3), size: italic ? 0.66 : 0.58,
    italic, spacing: italic ? 0.04 : 0.22 };
}
/** The label glued on below Sol: its middle and size. */
const slipOf = (sol) => ({ x: sol[0], z: sol[1] + 8.6, w: 16, h: 5.6 });
/** Region names printed off their usual spot (page units): one the label would cover, moved up beside Sol's name,
 *  still in its own region. */
const NUDGE = { 'Sanguineous Rim': [6.3, -2.2] };

/** Where the chart prints the places' names, and its label, as page boxes {x0, x1, z0, z1}, measured in the type
 *  they're printed in: anything else laid flat on the page (the YOU ARE HERE words) can keep clear of them. */
export function printedNames(landmarks) {
  const measure = document.createElement('canvas').getContext('2d');
  const boxes = landmarks.map((mark) => {
    const name = nameOf(mark);
    measure.font = `${name.italic ? 'italic ' : ''}600 100px Georgia, "Times New Roman", serif`;
    if ('letterSpacing' in measure) measure.letterSpacing = `${name.spacing * 100}px`;
    const half = (measure.measureText(name.words).width / 100) * name.size / 2, high = name.size * 0.5;
    return { x0: name.x - half, x1: name.x + half, z0: name.z - high, z1: name.z + high };
  });
  const slip = slipOf(C.toPage(C.SOL));
  boxes.push({ x0: slip.x - slip.w / 2, x1: slip.x + slip.w / 2, z0: slip.z - slip.h / 2, z1: slip.z + slip.h / 2 });
  return boxes;
}

/** The borders between regions, as page polylines. */
function borderLines(regions, step = 4) {
  const cell = regions.scale * step;
  return C.regionBorders(regions.ids, regions.size, step).map((line) => {
    const closed = line.length > 3 && line[0][0] === line[line.length - 1][0] && line[0][1] === line[line.length - 1][1];
    return C.simplify(C.smooth(line, 2, closed), 0.3).map(([gx, gz]) => C.toPage([regions.x0 + gx * cell, 0, regions.z0 + gz * cell]));
  });
}

/**
 * Print the chart onto H's ground. data: { regions (decoded), visited (Set of region ids), trail (page points of your
 * route, simplified), commander, landmarks: [{ name, x, z, kind, below }], seed, ppu (its pixels per unit: the
 * minimap's small frame prints coarser) }.
 */
export function printChart(H, data) {
  const { regions, visited = new Set(), trail = [], commander = '', landmarks = [], seed = 20, ppu: resolution = 26 } = data;
  const glowAt = glowSampler(regions);
  const sol = C.toPage(C.SOL);
  const layers = [
    { level: 34, fill: '#2f3962', minArea: 40 },
    { level: 105, fill: '#3a4575', minArea: 12 },
    { level: 175, fill: '#4b578d', minArea: 8 },
    { level: 222, fill: '#6370a6', minArea: 6 },
  ].map((layer) => ({ ...layer, loops: glowLoops(regions, layer.level, layer.minArea) }));
  const borders = borderLines(regions);

  H.printGround(({ g, ppu, X, Z, rnd, washes, torn }) => {
    const path = (pts, close = true) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); if (close) g.closePath(); };
    const text = (words, x, z, size, { colour = PALETTE.cream, alpha = 0.9, italic = false, weight = 600, spacing = 0.16, halo = PALETTE.page, align = 'center' } = {}) => {
      g.save();
      g.font = `${italic ? 'italic ' : ''}${weight} ${size * ppu}px Georgia, "Times New Roman", serif`;
      g.textAlign = align; g.textBaseline = 'middle';
      if ('letterSpacing' in g) g.letterSpacing = `${spacing * size * ppu}px`;
      if (halo) { g.globalAlpha = alpha * 0.55; g.strokeStyle = halo; g.lineWidth = size * ppu * 0.28; g.lineJoin = 'round'; g.strokeText(words, X(x), Z(z)); }
      g.globalAlpha = alpha; g.fillStyle = colour; g.fillText(words, X(x), Z(z));
      g.restore();
    };

    // the sheet: a navy stock with a quiet mottle
    washes([PALETTE.page, PALETTE.pageDeep, '#2c3358']);

    // the galaxy, laid down layer by layer as torn paper, each casting a short soft shadow on the one below
    for (const layer of layers) {
      for (const loop of layer.loops) {
        g.save();
        g.shadowColor = 'rgba(8,10,28,0.55)'; g.shadowBlur = 0.22 * ppu;
        g.shadowOffsetX = LIGHT[0] * ppu; g.shadowOffsetY = LIGHT[1] * ppu;
        g.fillStyle = layer.fill; path(loop); g.fill();
        g.restore();
        torn(loop, layer.fill, 'rgba(226,224,240,0.28)');
      }
    }

    // the core: a gold glow round Sagittarius A*, cut in two torn rings
    for (const [radius, fill, fringe] of [[5.2, '#8d7f6c', 'rgba(250,238,210,0.3)'], [3.2, '#c9b07e', 'rgba(255,246,222,0.45)'], [1.6, '#e8d3a0', 'rgba(255,250,236,0.6)']]) {
      const loop = [];
      for (let i = 0; i < 26; i += 1) { const a = (i / 26) * Math.PI * 2, k = 1 + 0.08 * Math.sin(i * 2.3) + (rnd() - 0.5) * 0.06; loop.push([Math.cos(a) * radius * k, Math.sin(a) * radius * k * 0.92]); }
      g.save(); g.shadowColor = 'rgba(10,8,20,0.5)'; g.shadowBlur = 0.25 * ppu; g.shadowOffsetX = LIGHT[0] * ppu; g.shadowOffsetY = LIGHT[1] * ppu;
      g.fillStyle = fill; path(loop); g.fill(); g.restore();
      torn(loop, fill, fringe);
    }

    // stardust: dots gathered where the galaxy is bright, a few four-point sparkles among them
    const dust = [PALETTE.cream, PALETTE.cream, PALETTE.cream, PALETTE.gold, '#bcd0f0'];
    for (let i = 0; i < 16000; i += 1) {
      const x = -58 + rnd() * 116, z = -58 + rnd() * 116, glow = glowAt(x, z) / 255, core = Math.exp(-(x * x + z * z) / 40);
      if (rnd() > 0.015 + 0.6 * glow ** 1.5 + 0.8 * core) continue;
      g.globalAlpha = 0.35 + rnd() * 0.5;
      g.fillStyle = dust[Math.floor(rnd() * dust.length)];
      if (rnd() < 0.035) {
        const r = (0.12 + rnd() * 0.12) * ppu, cx = X(x), cz = Z(z);
        g.beginPath();
        for (let k = 0; k < 8; k += 1) { const a = (Math.PI * k) / 4, s = k % 2 ? 0.32 : 1; (k ? g.lineTo : g.moveTo).call(g, cx + Math.cos(a) * r * s, cz + Math.sin(a) * r * s); }
        g.closePath(); g.fill();
      } else {
        g.beginPath(); g.arc(X(x), Z(z), (0.025 + rnd() * 0.05) * ppu, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 1;

    // the grid: every 5,000 light years from Sol, dotted
    g.save();
    g.strokeStyle = 'rgba(200,206,236,0.14)'; g.lineWidth = 0.05 * ppu; g.setLineDash([0.08 * ppu, 0.32 * ppu]);
    const step = 5000 / C.GALAXY_SCALE;
    for (let k = -12; k <= 12; k += 1) {
      g.beginPath(); g.moveTo(X(sol[0] + k * step), Z(-60)); g.lineTo(X(sol[0] + k * step), Z(60)); g.stroke();
      g.beginPath(); g.moveTo(X(-60), Z(sol[1] + k * step)); g.lineTo(X(60), Z(sol[1] + k * step)); g.stroke();
    }
    g.restore();

    // the regions: dashed borders and their names (the ones you've been to in gold)
    g.save();
    g.strokeStyle = 'rgba(236,228,206,0.34)'; g.lineWidth = 0.055 * ppu; g.lineCap = 'round'; g.setLineDash([0.34 * ppu, 0.2 * ppu]);
    for (const line of borders) { if (line.length > 1) { path(line, false); g.stroke(); } }
    g.restore();
    for (const label of regions.labels) {
      const [x, z] = C.toPage(label.position), [dx, dz] = NUDGE[label.name] || [0, 0];
      const size = Math.max(0.55, Math.min(1.15, 0.35 + 0.28 * Math.log10(Math.max(10, label.weight))));
      const been = visited.has(label.id);
      text(label.name.toUpperCase(), x + dx, z + dz, size, { colour: been ? PALETTE.gold : '#d9d2c0', alpha: been ? 0.78 : 0.42, spacing: 0.32, weight: 600, halo: null });
    }

    // your route, stitched in thread: a soft shadow under each stitch, then the stitch
    if (trail.length > 1) {
      for (const [colour, dx, dz, width, alpha] of [['#0c0d22', LIGHT[0] * 0.6, LIGHT[1] * 0.6, 0.11, 0.45], [PALETTE.ember, 0, 0, 0.085, 0.95]]) {
        g.save();
        g.globalAlpha = alpha; g.strokeStyle = colour; g.lineWidth = width * ppu; g.lineCap = 'round'; g.lineJoin = 'round';
        g.setLineDash([0.34 * ppu, 0.2 * ppu]);
        g.translate(dx * ppu, dz * ppu);
        path(trail, false); g.stroke();
        g.restore();
      }
    }

    // the places, named in ink below where they stand
    for (const mark of landmarks) {
      const name = nameOf(mark);
      text(name.words, name.x, name.z, name.size, { italic: name.italic, spacing: name.spacing, colour: PALETTE.cream, alpha: 0.92 });
    }

    // the folds of a map opened many times: a soft dark crease and a pale ridge beside it
    for (const [x0, z0, x1, z1] of [...[-43.5, -29, -14.5, 0, 14.5, 29, 43.5].map((x) => [x, -60, x, 60]), ...[-38.7, -19.3, 0, 19.3, 38.7].map((z) => [-60, z, 60, z])]) {
      g.save();
      g.strokeStyle = 'rgba(6,8,22,0.16)'; g.lineWidth = 0.07 * ppu;
      g.beginPath(); g.moveTo(X(x0), Z(z0)); g.lineTo(X(x1), Z(z1)); g.stroke();
      g.strokeStyle = 'rgba(236,232,250,0.06)'; g.lineWidth = 0.05 * ppu;
      g.beginPath(); g.moveTo(X(x0) + 0.07 * ppu, Z(z0) + 0.07 * ppu); g.lineTo(X(x1) + 0.07 * ppu, Z(z1) + 0.07 * ppu); g.stroke();
      g.restore();
    }

    // the label: a cream slip glued on below Sol, saying what this is and whose
    const { x: lx, z: lz, w, h } = slipOf(sol);
    const slip = [[lx - w / 2, lz - h / 2], [lx + w / 2, lz - h / 2], [lx + w / 2, lz + h / 2], [lx - w / 2, lz + h / 2]];
    g.save(); g.shadowColor = 'rgba(6,6,20,0.6)'; g.shadowBlur = 0.3 * ppu; g.shadowOffsetX = LIGHT[0] * ppu * 1.4; g.shadowOffsetY = LIGHT[1] * ppu * 1.4;
    g.fillStyle = '#e6d8b8'; path(slip); g.fill(); g.restore();
    torn(slip, '#e6d8b8', 'rgba(255,250,238,0.8)');
    g.save(); g.strokeStyle = 'rgba(36,29,54,0.75)'; g.lineWidth = 0.06 * ppu; g.strokeRect(X(lx - w / 2 + 0.45), Z(lz - h / 2 + 0.45), (w - 0.9) * ppu, (h - 0.9) * ppu); g.restore();
    // inside the frame (half a unit in from the edge), top to bottom, with room round each line: the title, what it is,
    // whose, and the scale bar with its numbers under it, well clear of the frame's line
    text('THE GALAXY', lx, lz - 1.3, 1.2, { colour: PALETTE.ink, alpha: 0.9, spacing: 0.26, weight: 700, halo: null });
    text('A FOLD-OUT STAR CHART', lx, lz - 0.25, 0.46, { colour: PALETTE.ink, alpha: 0.82, spacing: 0.34, halo: null });
    if (commander) text(`charted for Commander ${commander}`, lx, lz + 0.5, 0.48, { colour: PALETTE.ink, alpha: 0.8, italic: true, spacing: 0.02, weight: 500, halo: null });
    // the scale bar: 10,000 light years in two halves, ticked at each end and in the middle, its numbers under the ticks
    const bar = 10000 / C.GALAXY_SCALE, bx = lx - bar / 2, bz = lz + 1.12;
    g.save();
    g.fillStyle = 'rgba(36,29,54,0.85)'; g.fillRect(X(bx), Z(bz), (bar / 2) * ppu, 0.18 * ppu);
    g.strokeStyle = 'rgba(36,29,54,0.85)'; g.lineWidth = 0.05 * ppu; g.strokeRect(X(bx), Z(bz), bar * ppu, 0.18 * ppu);
    for (const k of [0, 0.5, 1]) { g.beginPath(); g.moveTo(X(bx + bar * k), Z(bz)); g.lineTo(X(bx + bar * k), Z(bz + 0.34)); g.stroke(); }
    g.restore();
    text('0', bx, bz + 0.6, 0.34, { colour: PALETTE.ink, alpha: 0.82, halo: null, spacing: 0 });
    text('5,000', bx + bar / 2, bz + 0.6, 0.34, { colour: PALETTE.ink, alpha: 0.82, halo: null, spacing: 0 });
    text('10,000 LY', bx + bar, bz + 0.6, 0.34, { colour: PALETTE.ink, alpha: 0.82, halo: null, spacing: 0.1 });
    // and the way to the core, up the page
    g.save(); g.fillStyle = 'rgba(36,29,54,0.85)';
    const ax = lx + w / 2 - 1.2, az = lz - 0.9;
    g.beginPath(); g.moveTo(X(ax), Z(az - 1.1)); g.lineTo(X(ax + 0.38), Z(az - 0.2)); g.lineTo(X(ax + 0.1), Z(az - 0.32)); g.lineTo(X(ax + 0.1), Z(az + 0.7));
    g.lineTo(X(ax - 0.1), Z(az + 0.7)); g.lineTo(X(ax - 0.1), Z(az - 0.32)); g.lineTo(X(ax - 0.38), Z(az - 0.2)); g.closePath(); g.fill(); g.restore();
    text('CORE', ax, az + 1.15, 0.3, { colour: PALETTE.ink, alpha: 0.85, halo: null, spacing: 0.2 });
  }, { ppu: resolution, seed });
  return { glowAt };
}
