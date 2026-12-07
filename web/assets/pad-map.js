// Where your landing pad is (5.8.6), drawn the same on the Bridge's pad card and
// the Nav HUD: a starport's ring of pads, a carrier's deck, an outpost's pads
// by size, or at a surface station the pads known there around you, ahead up,
// with yours lit.
// window.VoidPadMap.svg(map, className) gives the SVG markup ("" with no map).
(function () {
  const fixed = (value) => Number(value).toFixed(1);

  // A starport as you see it coming in through the slot with the green lights
  // on your right, as the words say it (and bgol's LandingPad draws it): down
  // the bay as a tunnel, the pads near the slot on the outer ring and those at
  // the back on the inner one, a faint ring for each depth (yours lit) and a
  // hand from the middle out to your pad's side. The slot's lights are two
  // marks on the rim, green right and red left. Pad 1 is straight below you,
  // and the numbers go round to your left, over the top and down your right.
  const DEPTH_RADIUS = [38, 26.5, 16];

  function starport(map, css) {
    let mine = null;
    const dots = (map.pads || []).map(([sector, depth, place, count], index) => {
      const r = DEPTH_RADIUS[depth] ?? DEPTH_RADIUS[1];
      const angle = sector * Math.PI / 6 + (place - (count + 1) / 2) * 5.5 / r;   // two side by side: 5.5 apart
      const at = `cx="${fixed(50 - r * Math.sin(angle))}" cy="${fixed(50 + r * Math.cos(angle))}"`;
      if (index + 1 === map.pad) { mine = {depth, side: sector * Math.PI / 6, at}; return ""; }
      return `<circle ${at} r="2.2" class="pm-pad"/>`;
    }).join("");
    const rings = DEPTH_RADIUS.map((r, depth) => `<circle cx="50" cy="50" r="${r}" class="pm-depth${mine?.depth === depth ? " pm-depth-on" : ""}"/>`).join("");
    const hand = mine ? `<line x1="50" y1="50" x2="${fixed(50 - 48 * Math.sin(mine.side))}" y2="${fixed(50 + 48 * Math.cos(mine.side))}" class="pm-hand"/>` : "";
    const lights = `<path d="M97.3 41.7 A48 48 0 0 1 97.3 58.3" class="pm-slot pm-slot-green"/>`
      + `<path d="M2.7 58.3 A48 48 0 0 1 2.7 41.7" class="pm-slot pm-slot-red"/>`;
    return `<svg class="${css}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" class="pm-ring"/>`
      + `${rings}${hand}${dots}${lights}${mine ? `<circle ${mine.at} r="4" class="pm-pad-on"/>` : ""}</svg>`;
  }

  function carrier(map, css) {
    const boxes = map.pads || [];
    const xs = boxes.flatMap(([x, , w]) => [x, x + w]);
    const minX = Math.min(-30, ...xs) - 2, maxX = Math.max(30, ...xs) + 2;
    const outline = (map.outline || []).map(([x, y]) => `${x},${y}`).join(" ");
    const rects = boxes.map(([x, y, w, h], index) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="${index + 1 === map.pad ? "pm-pad-on" : "pm-pad"}"/>`).join("");
    return `<svg class="${css}" viewBox="${minX} -50 ${maxX - minX} 95" aria-hidden="true">${outline ? `<polygon points="${outline}" class="pm-ring"/>` : ""}${rects}</svg>`;
  }

  // Pads as [number, metres right, metres ahead] of you. The view is wide
  // enough for yours and at least 150 m; pads beyond it aren't drawn.
  function surface(map, css) {
    const pads = (map.pads || []).filter((row) => Array.isArray(row) && row.length >= 3);
    const mine = pads.find(([number]) => number === map.pad);
    const reach = Math.max(150, mine ? Math.hypot(mine[1], mine[2]) * 1.15 : 150);
    const scale = 42 / reach;
    const spot = ([, x, y]) => [50 + x * scale, 50 - y * scale];
    const others = pads.filter((row) => row !== mine).map((row) => {
      const [px, py] = spot(row);
      return Math.hypot(px - 50, py - 50) > 46 ? "" : `<circle cx="${fixed(px)}" cy="${fixed(py)}" r="2.2" class="pm-pad"/>`;
    }).join("");
    let target = "";
    if (mine) {
      const [px, py] = spot(mine);
      target = `<line x1="50" y1="50" x2="${fixed(px)}" y2="${fixed(py)}" class="pm-line"/>`
        + `<circle cx="${fixed(px)}" cy="${fixed(py)}" r="4.2" class="pm-pad-on"/>`
        + `<text x="${fixed(px)}" y="${fixed(py - 6.5)}" class="pm-label">${Number(map.pad)}</text>`;
    }
    // Ahead is up when the ship's heading is known; north is, otherwise.
    const north = map.heading_up ? "" : `<text x="50" y="9" class="pm-label pm-north">N</text>`;
    const ship = `<path d="M50 44.5 L54 54 L50 51.5 L46 54 Z" class="pm-ship"/>`;
    return `<svg class="${css}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" class="pm-ring"/><circle cx="50" cy="50" r="24" class="pm-ring pm-ring-inner"/>${north}${others}${target}${ship}</svg>`;
  }

  // An outpost's pads in number order (5.8.8), each as big as its size, small
  // ones first and its medium pad last, with yours lit and each size named
  // under its pads. A list, not a plan: where each one sits isn't known.
  const CHIP = {small: 12, medium: 18, large: 24};
  const CHIP_GAP = 3;

  function outpost(map, css) {
    const sizes = (map.sizes || []).filter((size) => CHIP[size]);
    if (!sizes.length) return "";
    const tall = Math.max(...sizes.map((size) => CHIP[size]));
    const runs = [];
    let x = 0;
    const chips = sizes.map((size, index) => {
      const side = CHIP[size], top = tall - side, on = index + 1 === map.pad;
      const run = runs[runs.length - 1];
      if (run && run.size === size) run.right = x + side;
      else runs.push({size, left: x, right: x + side});
      const chip = `<rect x="${fixed(x)}" y="${fixed(top)}" width="${side}" height="${side}" rx="1.6" class="${on ? "pm-pad-on" : "pm-pad"}"/>`
        + `<text x="${fixed(x + side / 2)}" y="${fixed(top + side / 2 + 2.5)}" class="pm-chip${on ? " pm-chip-on" : ""}">${index + 1}</text>`;
      x += side + CHIP_GAP;
      return chip;
    }).join("");
    const names = runs.map((run) => `<text x="${fixed((run.left + run.right) / 2)}" y="${fixed(tall + 7.5)}" class="pm-size">${run.size.toUpperCase()}</text>`).join("");
    return `<svg class="${css} pm-outpost" viewBox="-2 -2 ${fixed(x - CHIP_GAP + 4)} ${fixed(tall + 12)}" aria-hidden="true">${chips}${names}</svg>`;
  }

  function svg(map, css = "pad-map") {
    if (!map || typeof map !== "object") return "";
    if (map.kind === "starport") return starport(map, css);
    if (map.kind === "outpost") return outpost(map, css);
    if (map.kind === "surface") return surface(map, css);
    if (Array.isArray(map.pads)) return carrier(map, css);
    return "";
  }

  window.VoidPadMap = {svg};
})();
