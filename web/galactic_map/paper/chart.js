/* The Galactic Atlas's Paper style: the chart's arithmetic, shared by the Atlas page, the Galaxy Minimap and Node. The
 * galaxy laid on a page, the places marked on it, your travels made light enough to draw, and the Codex's region map
 * turned into shapes to print. Loaded as a module (it sets self.StarChart) or with require().
 *
 * Page units are the card's: x across (galactic east to the right), z down the page toward you, so galactic north,
 * toward the core and on to Beagle Point, is up the page. One unit is about a centimetre of card. */
(function (root) {
  "use strict";

  const SAG_A = [25.21875, -20.90625, 25899.96875];
  const SOL = [0, 0, 0];
  /** The galaxy page: light years in one unit of card. */
  const GALAXY_SCALE = 900;

  /** The places the galaxy page marks, each with the paper piece that stands there (`kind`), the system to plot
   *  (`system`, when it isn't the name) and a line about it. Positions are the systems' own, from the journal. */
  const LANDMARKS = [
    {id: "sol", name: "Sol", kind: "bubble", coords: [0, 0, 0],
      line: "Humanity's home star. The Bubble of settled space, a few hundred light years across, gathers round it."},
    {id: "sag-a", name: "Sagittarius A*", kind: "black-hole", coords: SAG_A,
      line: "The supermassive black hole at the heart of the galaxy, wrapped in the crowded stars of the core."},
    {id: "colonia", name: "Colonia", kind: "colony", coords: [-9530.5, -910.28125, 19808.125],
      line: "The frontier colony, some 22,000 light years from Sol: humanity's second home in the black."},
    {id: "beagle-point", name: "Beagle Point", kind: "rim-flag", coords: [-1111.5625, -134.21875, 65269.75],
      line: "Out on the far rim, 65,000 light years from Sol: the end of the road for most explorers."},
    {id: "lagoon", name: "Lagoon Nebula", system: "NGC 6530 WFI 16706", kind: "nebula", tint: "rose",
      coords: [-470.71875, -102.28125, 4465.0625], line: "A great glowing nursery of young stars on the way to the core."},
    {id: "eagle", name: "Eagle Nebula", system: "Eagle Sector EL-Y d203", kind: "nebula", tint: "violet",
      coords: [-2036.8125, 99.65625, 6687.0625], line: "Home of the Pillars of Creation, columns of gas where stars are born."},
    {id: "rendezvous", name: "Rendezvous Point", kind: "beacon", tint: "teal",
      coords: [6026.09375, -5.0625, 42547.59375], line: "Where the great expeditions gather beyond the core, on the far side of the galaxy."},
    {id: "hades-edge", name: "Hades Edge", system: "Swoals IL-Y e0", kind: "beacon", tint: "rust",
      coords: [2302.84375, 2852.1875, 32393.5625], line: "High above the galactic plane: reachable only with neutron boosts or synthesised injections."},
    {id: "magnificent", name: "Magnificent Desolation", system: "Smootoae QY-S d3-202", kind: "beacon", tint: "cream",
      coords: [-0.53125, 1.75, 51798.25], line: "A lonely world far beyond the core, on the long road to the rim."},
    {id: "seldowitch", name: "Seldowitch Nebula", system: "Thuecheae WR-H d11-54", kind: "nebula", tint: "violet",
      coords: [-2269.5625, -65.15625, 53715.1875], line: "A nebula in the far reaches, on the way out to Beagle Point."},
    {id: "glaciem", name: "Glaciem Nebula", system: "Blo Chroa XO-I d9-36", kind: "nebula", tint: "ice",
      coords: [5964.4375, 73.53125, 53514.1875], line: "A cold, pale cloud out past the core, deep in the far side."},
    {id: "khazad-dum", name: "Khazad-dûm", system: "Roefoo ZE-H d10-0", kind: "beacon", tint: "gold",
      coords: [21481.40625, -1004.5625, 43369.4375], line: "A waypoint deep in the far galaxy, named by the explorers who found it."},
  ];

  const finite = (value) => typeof value === "number" && Number.isFinite(value);
  const validPos = (pos) => Array.isArray(pos) && pos.length >= 3 && finite(pos[0]) && finite(pos[1]) && finite(pos[2]);

  /** Where a galactic position lies on a page of `scale` light years a unit, centred on `origin`. */
  function toPage(pos, scale = GALAXY_SCALE, origin = SAG_A) {
    return [(Number(pos[0]) - origin[0]) / scale, -(Number(pos[2]) - origin[2]) / scale];
  }

  /** The galactic position under a page point, at the origin's height. */
  function fromPage(x, z, scale = GALAXY_SCALE, origin = SAG_A) {
    return [origin[0] + x * scale, origin[1], origin[2] - z * scale];
  }

  function distance(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }

  const thousands = (value) => String(Math.round(Math.abs(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  /** A distance as the chart writes it: "4.38 ly", "41.3 ly", "21,953 ly". */
  function lyText(ly) {
    if (!finite(ly)) return "";
    if (ly < 10) return `${ly.toFixed(2)} ly`;
    if (ly < 1000) return `${ly.toFixed(1)} ly`;
    return `${thousands(ly)} ly`;
  }

  /** About how many jumps a distance takes at a jump range: "about 412 jumps", or "" when the range isn't known. */
  function jumpsText(ly, range) {
    if (!finite(ly) || !finite(range) || range <= 0) return "";
    const jumps = Math.max(1, Math.ceil(ly / range));
    return jumps === 1 ? "one jump" : `about ${thousands(jumps)} jumps`;
  }

  /** Where you've been, oldest first, as a trail: one point for each arrival that moved you. Rows are the Atlas's
   *  journey rows ({system, pos, timestamp, jump_dist, star_class}, and a kind when it isn't a jump); a row with no
   *  position is no point. */
  function trail(rows) {
    const out = [];
    for (const row of rows || []) {
      if (!row || !validPos(row.pos)) continue;
      const pos = [row.pos[0], row.pos[1], row.pos[2]];
      const last = out[out.length - 1];
      if (last && last.pos[0] === pos[0] && last.pos[1] === pos[1] && last.pos[2] === pos[2]) continue;
      const ly = Number(row.jump_dist);
      out.push({system: String(row.system || ""), pos, at: String(row.timestamp || ""), star: String(row.star_class || ""),
        kind: String(row.kind || "jump"), ly: finite(ly) && ly > 0 ? ly : null});
    }
    return out;
  }

  /** What a trail adds up to: light years jumped, systems, the farthest from Sol, the first arrival. */
  function travels(points) {
    let jumped = 0, jumps = 0, farthest = null, far = -1;
    const systems = new Set();
    points.forEach((point, index) => {
      systems.add(point.system.toLowerCase());
      if (point.kind === "jump" && index > 0) {
        jumps += 1;
        jumped += finite(point.ly) ? point.ly : distance(points[index - 1].pos, point.pos);
      }
      const fromSol = distance(SOL, point.pos);
      if (fromSol > far) {
        far = fromSol;
        farthest = {system: point.system, pos: point.pos, ly: fromSol, at: point.at};
      }
    });
    return {jumped, jumps, systems: systems.size, arrivals: points.length, farthest, first: points[0] || null};
  }

  /** The fewest points that keep a line's shape within `tolerance` (Douglas-Peucker, without recursion, so a long
   *  history never runs out of stack). `get` gives each item's [x, z]. The first and last are always kept. */
  function simplify(items, tolerance, get = (item) => item) {
    const n = items.length;
    if (n < 3) return items.slice();
    const pts = items.map(get), keep = new Uint8Array(n), limit = tolerance * tolerance, stack = [[0, n - 1]];
    keep[0] = 1;
    keep[n - 1] = 1;
    while (stack.length) {
      const [a, b] = stack.pop();
      const [ax, az] = pts[a], dx = pts[b][0] - ax, dz = pts[b][1] - az, length2 = dx * dx + dz * dz;
      let best = -1, bestD = limit;
      for (let i = a + 1; i < b; i += 1) {
        const px = pts[i][0] - ax, pz = pts[i][1] - az;
        const t = length2 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / length2)) : 0;
        const ex = px - t * dx, ez = pz - t * dz, d = ex * ex + ez * ez;
        if (d > bestD) { bestD = d; best = i; }
      }
      if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
    }
    return items.filter((_, index) => keep[index]);
  }

  /** Corner-cutting smoothing (Chaikin): a staircase or a polygon's corners rounded off, `rounds` times. */
  function smooth(pts, rounds = 1, closed = true) {
    let out = pts;
    for (let round = 0; round < rounds && out.length > 2; round += 1) {
      const next = [], n = out.length, m = closed ? n : n - 1;
      if (!closed) next.push(out[0]);
      for (let i = 0; i < m; i += 1) {
        const a = out[i], b = out[(i + 1) % n];
        next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      if (!closed) next.push(out[n - 1]);
      out = next;
    }
    return out;
  }

  function area(loop) {
    let sum = 0;
    for (let i = 0; i < loop.length; i += 1) {
      const a = loop[i], b = loop[(i + 1) % loop.length];
      sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum / 2;
  }

  /** Closed outlines of where a field (size x size samples, row by row) reaches `level`: marching squares, each saddle
   *  split by its cell's middle, every loop closed (the field counts as 0 beyond its edge). Loops are in sample units
   *  (a sample at its index), largest first; ones smaller than `minArea` square samples are left out. */
  function contours(field, size, level, {minArea = 2} = {}) {
    const W = size + 2;
    const at = (i, j) => (i < 1 || j < 1 || i > size || j > size ? 0 : field[(j - 1) * size + (i - 1)]);
    const H = (i, j) => 2 * (j * W + i);
    const V = (i, j) => 2 * (j * W + i) + 1;
    const point = new Map(), segs = [];
    const cross = (id, i0, j0, i1, j1) => {
      if (!point.has(id)) {
        const v0 = at(i0, j0), v1 = at(i1, j1), t = v1 === v0 ? 0.5 : (level - v0) / (v1 - v0);
        point.set(id, [i0 - 1 + (i1 - i0) * t, j0 - 1 + (j1 - j0) * t]);
      }
      return id;
    };
    for (let j = 0; j < W - 1; j += 1) {
      for (let i = 0; i < W - 1; i += 1) {
        const v0 = at(i, j), v1 = at(i + 1, j), v2 = at(i + 1, j + 1), v3 = at(i, j + 1);
        const c = (v0 >= level ? 1 : 0) | (v1 >= level ? 2 : 0) | (v2 >= level ? 4 : 0) | (v3 >= level ? 8 : 0);
        if (c === 0 || c === 15) continue;
        const e0 = () => cross(H(i, j), i, j, i + 1, j);
        const e1 = () => cross(V(i + 1, j), i + 1, j, i + 1, j + 1);
        const e2 = () => cross(H(i, j + 1), i, j + 1, i + 1, j + 1);
        const e3 = () => cross(V(i, j), i, j, i, j + 1);
        const middle = (v0 + v1 + v2 + v3) / 4 >= level;
        if (c === 1 || c === 14) segs.push([e3(), e0()]);
        else if (c === 2 || c === 13) segs.push([e0(), e1()]);
        else if (c === 3 || c === 12) segs.push([e3(), e1()]);
        else if (c === 4 || c === 11) segs.push([e1(), e2()]);
        else if (c === 6 || c === 9) segs.push([e0(), e2()]);
        else if (c === 7 || c === 8) segs.push([e3(), e2()]);
        else if (c === 5) segs.push(...(middle ? [[e0(), e1()], [e2(), e3()]] : [[e3(), e0()], [e1(), e2()]]));
        else if (c === 10) segs.push(...(middle ? [[e3(), e0()], [e1(), e2()]] : [[e0(), e1()], [e2(), e3()]]));
      }
    }
    const ends = new Map();
    segs.forEach(([a, b], k) => {
      for (const edge of [a, b]) {
        const list = ends.get(edge);
        if (list) list.push(k); else ends.set(edge, [k]);
      }
    });
    const used = new Uint8Array(segs.length), loops = [];
    for (let k = 0; k < segs.length; k += 1) {
      if (used[k]) continue;
      used[k] = 1;
      const start = segs[k][0];
      let edge = segs[k][1];
      const loop = [point.get(start)];
      for (let guard = 0; edge !== start && guard <= segs.length; guard += 1) {
        loop.push(point.get(edge));
        const next = (ends.get(edge) || []).find((s) => !used[s]);
        if (next === undefined) break;
        used[next] = 1;
        edge = segs[next][0] === edge ? segs[next][1] : segs[next][0];
      }
      if (loop.length >= 3 && Math.abs(area(loop)) >= minArea) loops.push(loop);
    }
    return loops.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  }

  /** The borders between regions on a region raster (`ids`, size x size, 0 outside the galaxy), sampled every `step`
   *  cells: polylines along the sampled grid's cell edges, in sampled-cell units (corners at whole numbers). A border
   *  that closes on itself comes back with its first point repeated at the end. */
  function regionBorders(ids, size, step = 4) {
    const n = Math.floor(size / step), half = step >> 1;
    const id = (i, j) => ids[Math.min(size - 1, j * step + half) * size + Math.min(size - 1, i * step + half)];
    const key = (x, y) => y * (n + 1) + x;
    const adj = new Map();
    const link = (a, b) => {
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push(b);
      adj.get(b).push(a);
    };
    for (let j = 0; j < n; j += 1) {
      for (let i = 0; i < n; i += 1) {
        const here = id(i, j);
        if (!here) continue;
        if (i + 1 < n) { const right = id(i + 1, j); if (right && right !== here) link(key(i + 1, j), key(i + 1, j + 1)); }
        if (j + 1 < n) { const up = id(i, j + 1); if (up && up !== here) link(key(i, j + 1), key(i + 1, j + 1)); }
      }
    }
    const done = new Set(), lines = [];
    const edgeKey = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
    const walk = (a, b) => {
      const line = [a, b];
      done.add(edgeKey(a, b));
      let previous = a, current = b;
      while ((adj.get(current) || []).length === 2) {
        const next = adj.get(current).find((v) => v !== previous && !done.has(edgeKey(current, v)))
          ?? adj.get(current).find((v) => !done.has(edgeKey(current, v)));
        if (next === undefined) break;
        done.add(edgeKey(current, next));
        line.push(next);
        previous = current;
        current = next;
      }
      return line;
    };
    for (const [v, list] of adj) if (list.length !== 2) for (const w of list) if (!done.has(edgeKey(v, w))) lines.push(walk(v, w));
    for (const [v, list] of adj) for (const w of list) if (!done.has(edgeKey(v, w))) lines.push(walk(v, w));
    return lines.map((line) => line.map((v) => [v % (n + 1), Math.floor(v / (n + 1))]));
  }

  /** A seeded random stream (mulberry32): the same seed always scatters the same sky. */
  function rng(seed = 1) {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Points scattered over a box, each kept with the chance `chance(x, z)` gives it (0..1) and never nearer than
   *  `gap` to another: up to `count` of them, the same for the same seed. */
  function scatter({seed = 1, count = 100, box, chance = () => 1, gap = 1, tries = 30}) {
    const random = rng(seed), cell = gap / Math.SQRT2, grid = new Map(), out = [];
    const slot = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    const free = (x, z) => {
      const ci = Math.floor(x / cell), cj = Math.floor(z / cell);
      for (let dj = -2; dj <= 2; dj += 1) for (let di = -2; di <= 2; di += 1) {
        const other = grid.get(`${ci + di},${cj + dj}`);
        if (other && Math.hypot(other[0] - x, other[1] - z) < gap) return false;
      }
      return true;
    };
    for (let attempt = 0; attempt < count * tries && out.length < count; attempt += 1) {
      const x = box.x0 + random() * (box.x1 - box.x0), z = box.z0 + random() * (box.z1 - box.z0);
      if (random() > chance(x, z) || !free(x, z)) continue;
      const point = [x, z, random()];
      grid.set(slot(x, z), point);
      out.push(point);
    }
    return out;
  }

  /** The landmarks nearest a position, nearest first, each with its distance. */
  function nearest(pos, landmarks = LANDMARKS) {
    if (!validPos(pos)) return [];
    return landmarks.map((mark) => ({...mark, ly: distance(pos, mark.coords)})).sort((a, b) => a.ly - b.ly);
  }

  root.StarChart = {SAG_A, SOL, GALAXY_SCALE, LANDMARKS, validPos, toPage, fromPage, distance, thousands, lyText, jumpsText,
    trail, travels, simplify, smooth, area, contours, regionBorders, rng, scatter, nearest};
  if (typeof module !== "undefined" && module.exports) module.exports = root.StarChart;
})(typeof self !== "undefined" ? self : globalThis);
