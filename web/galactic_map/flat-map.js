// The galaxy drawn flat, as the Galaxy Minimap has it (a module of its own since 5.9.2): the Codex region map with its arms, stars
// and borders, and what lies on it. The minimap draws itself with this, and so does the small one on Expedition (the Navigation
// HUD's page and the overlay): one map, whatever size it's shown at. North is up; everything's in light years, x and z.
export const CORE = {x: 25.2, z: 25900};
export const GALAXY_HALF = 46000;

export const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
export function rgb(hex, fallback = [0, 209, 255]) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!match) return fallback;
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
export const css = (colour, alpha) => `rgba(${colour[0]}, ${colour[1]}, ${colour[2]}, ${alpha})`;
export const inks = (palette = {}) => ({
  accent: rgb(palette.accent), hud: rgb(palette.orange, [255, 122, 24]), green: rgb(palette.green, [78, 229, 155]),
  yellow: rgb(palette.yellow, [255, 209, 102]), text: rgb(palette.text, [220, 232, 239]),
});

// A view: where its edges are, and how many light years a pixel of the page covers (the same both ways). `half` is from the
// middle to the nearer edges.
export function viewOf(centre, half, width, height) {
  const step = half * 2 / Math.min(width, height), across = width * step, down = height * step;
  return {left: centre.x - across / 2, right: centre.x + across / 2, top: centre.z + down / 2, bottom: centre.z - down / 2, span: across, step};
}
export const place = (view, x, z) => [(x - view.left) / view.step, (view.top - z) / view.step];
// The middle of some points and how far they reach from it, or null.
export function around(points) {
  if (!points.length) return null;
  const xs = points.map((point) => number(point[0])), zs = points.map((point) => number(point[1]));
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  return {centre: {x: (minX + maxX) / 2, z: (minZ + maxZ) / 2}, across: maxX - minX, down: maxZ - minZ};
}

// A star's worth of sparkle per world cell, the same every redraw.
function hash(x, z) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// The galaxy: each region's glow (bright arms, dark gaps), a sparkle of stars where it is bright, the borders between regions,
// and the region you're in picked out. `size` is the canvas in its own pixels with its ratio to the page's. What comes back is
// where to name each region: its share of the map and the middle of what's in view.
export function paintGalaxy(canvas, size, view, {regions, palette, hereId = 0, stars = 1}) {
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, size.width, size.height);
  if (!regions) return [];
  const {text: light, accent, hud, yellow: warm} = inks(palette);
  const image = context.createImageData(size.width, size.height);
  const pixels = image.data;
  const step = view.span / size.width;
  const glow = regions.glow;
  const glowScale = glow.size / regions.extent;
  const ids = new Uint8Array((size.width + 1) * (size.height + 1));
  for (let py = 0; py <= size.height; py += 1) {
    const z = view.top - (py + .5) * step;
    for (let px = 0; px <= size.width; px += 1) ids[py * (size.width + 1) + px] = regions.idAt(view.left + (px + .5) * step, z);
  }
  for (let py = 0; py < size.height; py += 1) {
    const z = view.top - (py + .5) * step;
    const gz = Math.floor((z - regions.z0) * glowScale);
    for (let px = 0; px < size.width; px += 1) {
      const id = ids[py * (size.width + 1) + px];
      if (!id) continue;
      const x = view.left + (px + .5) * step;
      const gx = Math.floor((x - regions.x0) * glowScale);
      const g = gz >= 0 && gz < glow.size && gx >= 0 && gx < glow.size ? glow.data[gz * glow.size + gx] / 255 : 0;
      // Dark between the arms; the light gathers along them, fading out
      // from the core, with a warm bulge at the centre.
      const fromCore = Math.hypot(x - CORE.x, z - CORE.z);
      const disc = Math.exp(-Math.pow(fromCore / 26000, 1.7));
      const bulge = Math.exp(-Math.pow(fromCore / 5200, 2));
      const level = Math.min(1, Math.pow(g, 1.6) * (.3 + .7 * disc) + .5 * bulge);
      const mix = .15 + .7 * level;
      let r = light[0] * mix + accent[0] * (1 - mix);
      let gg = light[1] * mix + accent[1] * (1 - mix);
      let b = light[2] * mix + accent[2] * (1 - mix);
      if (bulge > .02) { r = r + (warm[0] - r) * bulge * .6; gg = gg + (warm[1] - gg) * bulge * .6; b = b + (warm[2] - b) * bulge * .6; }
      let a = .02 + .36 * level;
      // Stars, one pixel each, anchored to the galaxy (not the window), so
      // they hold still as you move; more of them in the bright arms.
      const cell = hash(Math.floor(x / step), Math.floor(z / step));
      if (cell < (.006 + .055 * level) * stars) {
        const shine = .35 + .6 * hash(Math.floor(z / step), Math.floor(x / step));
        r = r + (255 - r) * shine; gg = gg + (255 - gg) * shine; b = b + (255 - b) * shine;
        a = Math.min(1, a + .5 * shine);
      }
      if (id === hereId) { r = r * .88 + hud[0] * .12; gg = gg * .88 + hud[1] * .12; b = b * .88 + hud[2] * .12; a += .05; }
      const right = ids[py * (size.width + 1) + px + 1], below = ids[(py + 1) * (size.width + 1) + px];
      if (right !== id || below !== id) {
        const mine = id === hereId || right === hereId || below === hereId;
        const border = mine ? hud : accent;
        r = border[0]; gg = border[1]; b = border[2]; a = Math.max(a, mine ? .6 : .22);
      }
      const at = (py * size.width + px) * 4;
      pixels[at] = r; pixels[at + 1] = gg; pixels[at + 2] = b; pixels[at + 3] = Math.round(Math.min(1, a) * 255);
    }
  }
  context.putImageData(image, 0, 0);
  const sums = new Map();
  const stride = Math.max(1, Math.round(size.ratio * 2));
  for (let py = 0; py < size.height; py += stride) {
    for (let px = 0; px < size.width; px += stride) {
      const id = ids[py * (size.width + 1) + px];
      if (!id) continue;
      const sum = sums.get(id) || [0, 0, 0];
      sum[0] += px; sum[1] += py; sum[2] += 1;
      sums.set(id, sum);
    }
  }
  const cells = (size.width / stride) * (size.height / stride);
  return [...sums.entries()]
    .map(([id, sum]) => ({id, name: regions.names[id] || "", share: sum[2] / cells, x: sum[0] / sum[2] / size.ratio, y: sum[1] / sum[2] / size.ratio}))
    .sort((a, b) => b.share - a.share);
}

// ---- What lies on it, each a piece of its own. `map` is {context, view, width, height, inks}, in the page's pixels. ----------------
export const inside = (map, [x, y]) => x >= -4 && y >= -4 && x <= map.width + 4 && y <= map.height + 4;
const DARK = "rgba(0, 0, 0, .8)";
function along(context, points) {
  context.beginPath();
  context.moveTo(...points[0]);
  for (const point of points.slice(1)) context.lineTo(...point);
}
const diamond = (context, [x, y], r) => { context.beginPath(); context.moveTo(x, y - r); context.lineTo(x + r, y); context.lineTo(x, y + r); context.lineTo(x - r, y); context.closePath(); };
// Off the map: on its edge, in its direction from you.
function edged(map, end, here) {
  if (inside(map, end) || !here) return end;
  const dx = end[0] - here[0], dy = end[1] - here[1];
  const scale = Math.min(Math.abs((dx > 0 ? map.width - 6 - here[0] : here[0] - 6) / (dx || 1e-6)),
    Math.abs((dy > 0 ? map.height - 6 - here[1] : here[1] - 6) / (dy || 1e-6)));
  return [here[0] + dx * scale, here[1] + dy * scale];
}

// Where you've flown, fading back to where it began. A dark casing under the line, so it reads over the bright arms.
export function paintTrail(map, points) {
  const {context, inks: {hud}} = map, trail = points.map((point) => place(map.view, number(point[0]), number(point[1])));
  if (trail.length < 2) return;
  context.lineCap = "round"; context.lineJoin = "round";
  context.strokeStyle = "rgba(0, 0, 0, .65)"; context.lineWidth = 4.2;
  along(context, trail); context.stroke();
  for (let index = 1; index < trail.length; index += 1) {
    const age = index / Math.max(1, trail.length - 1);
    context.strokeStyle = css(hud, .45 + .55 * age);
    context.lineWidth = 2.2;
    context.beginPath(); context.moveTo(...trail[index - 1]); context.lineTo(...trail[index]); context.stroke();
  }
  context.fillStyle = "rgba(0, 0, 0, .7)";
  context.beginPath(); context.arc(trail[0][0], trail[0][1], 3.6, 0, Math.PI * 2); context.fill();
  context.strokeStyle = css(hud, .9); context.lineWidth = 1.4;
  context.beginPath(); context.arc(trail[0][0], trail[0][1], 2.6, 0, Math.PI * 2); context.stroke();
}

// The whole trip to come, beyond the leg plotted in game: fainter, in the theme's accent; its neutron stars spiked, its end a
// hollow diamond. `trip` is {points, neutron: [index, ...]}, `here` where you are on the page.
export function paintTrip(map, trip, here) {
  if (!Array.isArray(trip?.points) || !trip.points.length) return;
  const {context, inks: {accent}} = map;
  const stops = trip.points.map((point) => place(map.view, number(point[0]), number(point[1])));
  if (here) stops.unshift(here);
  if (stops.length > 1) {
    context.strokeStyle = "rgba(0, 0, 0, .55)"; context.lineWidth = 3.4;
    along(context, stops); context.stroke();
    context.strokeStyle = css(accent, .8); context.lineWidth = 1.5; context.setLineDash([2, 3]);
    along(context, stops); context.stroke();
    context.setLineDash([]);
  }
  const offset = here ? 1 : 0;
  // Only where they're far enough apart to tell.
  let last = null;
  for (const index of Array.isArray(trip.neutron) ? trip.neutron : []) {
    const stop = stops[index + offset];
    if (!stop || !inside(map, stop) || (last && Math.hypot(stop[0] - last[0], stop[1] - last[1]) < 7)) continue;
    last = stop;
    context.strokeStyle = "rgba(0, 0, 0, .7)"; context.lineWidth = 2.6;
    context.beginPath();
    context.moveTo(stop[0] - 3.5, stop[1]); context.lineTo(stop[0] + 3.5, stop[1]);
    context.moveTo(stop[0], stop[1] - 3.5); context.lineTo(stop[0], stop[1] + 3.5);
    context.stroke();
    context.strokeStyle = css(accent, 1); context.lineWidth = 1;
    context.stroke();
  }
  const end = edged(map, stops[stops.length - 1], here);
  context.fillStyle = "rgba(0, 0, 0, .75)"; diamond(context, end, 6.5); context.fill();
  context.strokeStyle = css(accent, 1); context.lineWidth = 1.6; diamond(context, end, 4.2); context.stroke();
}

// The route plotted in game, waypoint by waypoint, to where it ends. `route` is {points, stars: [kind, ...]}.
export function paintRoute(map, route, here) {
  if (!Array.isArray(route?.points) || route.points.length < 2) return;
  const {context, inks: {green, yellow}} = map;
  const stops = route.points.map((point) => place(map.view, number(point[0]), number(point[1])));
  if (here) stops[0] = here;
  context.strokeStyle = "rgba(0, 0, 0, .65)"; context.lineWidth = 4.2;
  along(context, stops); context.stroke();
  context.strokeStyle = css(green, .95); context.lineWidth = 2; context.setLineDash([5, 3]);
  along(context, stops); context.stroke();
  context.setLineDash([]);
  // Each waypoint's star, where they're far enough apart to tell:
  // scoopable stars warm, neutron stars bright with spikes, white dwarfs
  // as rings, the rest small. Dense routes show only the special ones.
  const kinds = Array.isArray(route.stars) ? route.stars : [];
  const spread = Math.hypot(stops[stops.length - 1][0] - stops[0][0], stops[stops.length - 1][1] - stops[0][1]);
  const roomy = stops.length <= 120 && spread / stops.length > 3.5;
  const neutron = [190, 236, 255];
  stops.forEach((stop, index) => {
    if (index === 0 || index === stops.length - 1) return;
    const kind = kinds[index] || "";
    if (!roomy && !kind) return;
    context.fillStyle = "rgba(0, 0, 0, .75)";
    context.beginPath(); context.arc(stop[0], stop[1], kind ? 3.6 : 2.4, 0, Math.PI * 2); context.fill();
    if (kind === "scoop") {
      context.fillStyle = css(yellow, 1);
      context.beginPath(); context.arc(stop[0], stop[1], 2.4, 0, Math.PI * 2); context.fill();
    } else if (kind === "neutron") {
      context.strokeStyle = css(neutron, 1); context.lineWidth = 1.2;
      context.beginPath();
      context.moveTo(stop[0] - 4.5, stop[1]); context.lineTo(stop[0] + 4.5, stop[1]);
      context.moveTo(stop[0], stop[1] - 4.5); context.lineTo(stop[0], stop[1] + 4.5);
      context.stroke();
      context.fillStyle = "#ffffff";
      context.beginPath(); context.arc(stop[0], stop[1], 1.8, 0, Math.PI * 2); context.fill();
    } else if (kind === "dwarf") {
      context.strokeStyle = "#ffffff"; context.lineWidth = 1.3;
      context.beginPath(); context.arc(stop[0], stop[1], 2.3, 0, Math.PI * 2); context.stroke();
    } else {
      context.fillStyle = css(green, .9);
      context.beginPath(); context.arc(stop[0], stop[1], 1.3, 0, Math.PI * 2); context.fill();
    }
  });
  const end = edged(map, stops[stops.length - 1], here);
  context.fillStyle = "rgba(0, 0, 0, .75)"; diamond(context, end, 6.5); context.fill();
  context.fillStyle = css(green, 1); diamond(context, end, 4.8); context.fill();
}

// Sol, and the core in the whole galaxy.
export function paintSol(map) {
  const sol = place(map.view, 0, 0);
  if (!inside(map, sol)) return null;
  map.context.fillStyle = css(map.inks.yellow, .9);
  map.context.beginPath(); map.context.arc(sol[0], sol[1], 1.8, 0, Math.PI * 2); map.context.fill();
  return sol;
}
export function paintCore(map) {
  const {context} = map, core = place(map.view, CORE.x, CORE.z);
  context.strokeStyle = css(map.inks.text, .45); context.lineWidth = 1;
  context.beginPath();
  context.moveTo(core[0] - 3, core[1]); context.lineTo(core[0] + 3, core[1]);
  context.moveTo(core[0], core[1] - 3); context.lineTo(core[0], core[1] + 3);
  context.stroke();
}

// A scale bar in the corner: a round number of light years, about a fifth of the map wide.
export function paintScale(map, {font, share = .18, x = 7, up = 8, words = (length) => `${length.toLocaleString("en-GB")} LY`}) {
  const {context, inks: {text}} = map, perPixel = map.view.step, y = map.height - up;
  const lengths = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  const length = lengths.find((value) => value / perPixel >= map.width * share) || lengths[lengths.length - 1];
  const bar = length / perPixel;
  const path = () => {
    context.beginPath();
    context.moveTo(x, y - 3); context.lineTo(x, y); context.lineTo(x + bar, y); context.lineTo(x + bar, y - 3);
  };
  context.strokeStyle = "rgba(0, 0, 0, .7)"; context.lineWidth = 3.4;
  path(); context.stroke();
  context.strokeStyle = css(text, .85); context.lineWidth = 1.2;
  path(); context.stroke();
  context.font = font;
  context.lineWidth = 2.4; context.strokeStyle = "rgba(0, 0, 0, .75)";
  context.strokeText(words(length), x + 1, y - 5);
  context.fillStyle = css(text, .85);
  context.fillText(words(length), x + 1, y - 5);
}

// You: a reticle of four ticks, then the dot with a white rim. False when you're off the map.
export function paintYou(map, here) {
  if (!here || !inside(map, here)) return false;
  const {context, inks: {hud}} = map;
  const ticks = () => {
    context.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      context.moveTo(here[0] + dx * 7, here[1] + dy * 7); context.lineTo(here[0] + dx * 12, here[1] + dy * 12);
    }
  };
  context.strokeStyle = "rgba(0, 0, 0, .7)"; context.lineWidth = 3.4;
  ticks(); context.stroke();
  context.strokeStyle = css(hud, 1); context.lineWidth = 1.6;
  ticks(); context.stroke();
  context.fillStyle = DARK;
  context.beginPath(); context.arc(here[0], here[1], 5.6, 0, Math.PI * 2); context.fill();
  context.fillStyle = "#ffffff";
  context.beginPath(); context.arc(here[0], here[1], 4.4, 0, Math.PI * 2); context.fill();
  context.fillStyle = css(hud, 1);
  context.beginPath(); context.arc(here[0], here[1], 3.1, 0, Math.PI * 2); context.fill();
  return true;
}
