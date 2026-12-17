// Where your landing pad is (5.8.6), drawn the same on the Bridge's pad card and
// the Nav HUD: a starport's ring of pads, a carrier's deck, an outpost's pads
// by size, or at a surface station the pads known there around you, ahead up,
// with yours lit.
// window.VoidPadMap.svg(map, className) gives the SVG markup ("" with no map).
(function () {
  const fixed = (value) => Number(value).toFixed(1);

  // A starport as you see it coming in through the slot, as the words say it:
  // down the bay as a tunnel, the pads near the slot on the outer ring and
  // those at the back on the inner one, a faint ring for each depth (yours
  // lit) and a hand from the middle out to your pad's side. The slot's lights
  // are the two bands on the rim, green on the side Settings has them
  // (map.lights). With them on your right pad 1 is straight below you and the
  // numbers go round to your left, over the top and down your right; on your
  // left it's all half a turn round, and the pads come that way already.
  const DEPTH_RADIUS = [38, 26.5, 16];
  const BAND = {right: "M95.1 33.6 A48 48 0 0 1 95.1 66.4", left: "M4.9 66.4 A48 48 0 0 1 4.9 33.6"};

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
    const [green, red] = map.lights === "left" ? [BAND.left, BAND.right] : [BAND.right, BAND.left];
    const lights = `<path d="${green}" class="pm-slot pm-slot-green"/><path d="${red}" class="pm-slot pm-slot-red"/>`;
    return `<svg class="${css}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" class="pm-ring"/>`
      + `${rings}${hand}${dots}${lights}${mine ? `<circle ${mine.at} r="4" class="pm-pad-on"/>` : ""}</svg>`;
  }

  // A carrier as you come in, the end nearest you (map.end) at the bottom: the
  // pads come that way round already. Its tower is a pale block and its
  // engines an orange one with their nozzles, each with its name on. You're
  // the arrow, and the way in goes up the middle of your deck (a squadron
  // carrier has two) to your pad's row. A colonisation ship's ends have the
  // pads at them instead: nobody has said what else is there.
  const BLOCK = 13;

  function carrier(map, css) {
    const boxes = map.pads || [], decks = map.decks || [0], mine = boxes[map.pad - 1], outline = map.outline || [];
    const ys = outline.map(([, y]) => y), top = Math.min(...ys), bottom = Math.max(...ys), half = Math.max(...decks.map(Math.abs)) + 24;
    // Each is drawn from the deck's edge outward: down the page at the near end, up it at the far one.
    const named = (edge, down, words, kind) => `<text x="0" y="${fixed(edge + down * (2 + BLOCK / 2) + 3.8)}" class="pm-end${kind}">${words}</text>`;
    const ends = {
      tower: (edge, down) => `<polygon points="-24,${edge + down * 2} 24,${edge + down * 2} 18,${edge + down * (2 + BLOCK)} -18,${edge + down * (2 + BLOCK)}" class="pm-tower"/>` + named(edge, down, "TOWER", ""),
      engines: (edge, down) => decks.flatMap((at) => [-18, -6, 6, 18].map((x) => `<circle cx="${x + at}" cy="${edge + down * (2 + BLOCK)}" r="4" class="pm-engine"/>`)).join("")
        + `<rect x="${-half}" y="${down > 0 ? edge + 2 : edge - 2 - BLOCK}" width="${half * 2}" height="${BLOCK}" class="pm-engine"/>` + named(edge, down, "ENGINES", ""),
    };
    if (map.kind === "colonisation") { ends.tower = (edge, down) => named(edge, down, "PADS 7, 8", " pm-end-plain"); ends.engines = (edge, down) => named(edge, down, "PADS 1, 2", " pm-end-plain"); }
    const near = map.end === "engines" ? "engines" : "tower", foot = bottom + BLOCK + (near === "engines" ? 8 : 4);
    const hull = decks.map((at) => `<polygon points="${outline.map(([x, y]) => `${x + at},${y}`).join(" ")}" class="pm-ring"/>`).join("");
    const rects = boxes.map(([x, y, w, h], index) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="${index + 1 === map.pad ? "pm-pad-on" : "pm-pad"}"/>`).join("");
    const deck = decks[Math.floor((map.pad - 1) / 16)] || 0;
    const way = mine ? `<path d="M${deck} ${map.kind === "colonisation" ? bottom : foot} V${mine[1] + mine[3] / 2} H${mine[0] + (mine[0] < deck ? mine[2] : 0)}" class="pm-line"/>` : "";
    const you = mine ? `<path d="M${deck} ${foot} l4.5 10 l-4.5 -2.6 l-4.5 2.6 Z" class="pm-ship"/>` : "";
    const high = top - BLOCK - 7;
    return `<svg class="${css} pm-carrier" viewBox="${-half - 4} ${high} ${half * 2 + 8} ${foot + 11 - high}" aria-hidden="true">${hull}${rects}${way}${ends[near](bottom, 1)}${ends[near === "tower" ? "engines" : "tower"](top, -1)}${you}</svg>`;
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
