// The ships, our own models (6.0.1): every hull you can fly, shaped from its plans and drawings, light enough for a phone.
// A file holds half a hull (the other half is its mirror image) in whole numbers, with the lines it's drawn with, its
// engines' mouths and where its weapons sit. One is fetched the first time it's wanted, and only that one.
import {M, V} from "./holo.js";

const NAME = /^[a-z0-9_]{1,40}$/;
// What each triangle is part of, and how strongly it's lit: hull, glass, heat vent, gun cover, drive, belly and tail.
const PART = [{tone: .62, vary: .12}, {tone: .95, kind: 1}, {tone: .28}, {tone: .7}, {tone: .36}, {tone: .4, vary: .05}];
const SMOOTH = Math.cos(32 * Math.PI / 180), BEND = Math.cos(22 * Math.PI / 180);
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

const fleet = new Map(), KEPT = 6;
// The ship, once it's here. Nothing for one there's no model of: whoever asks draws its picture instead. The last few
// asked for are kept (a fight can go through every kind there is).
export function ship(symbol) {
  const name = NAME.test(symbol || "") ? symbol : ""; if (!name) return null;
  const kept = fleet.get(name); if (kept) { fleet.delete(name); fleet.set(name, kept); }
  else {
    const entry = {model: null, gone: false}; fleet.set(name, entry);
    const here = [...fleet].filter(([, one]) => one.model); for (const [old] of here.slice(0, Math.max(0, here.length - KEPT + 1))) fleet.delete(old);
    fetch(new URL(`./ships/${name}.bin`, import.meta.url)).then((reply) => reply.ok ? reply.arrayBuffer() : Promise.reject(reply.status)).then((data) => { entry.model = read(data); })
      // Not there is for good; a lost connection is tried again.
      .catch((why) => { entry.gone = true; if (why !== 404) { console.warn("A ship's model didn't load", name, why); setTimeout(() => fleet.delete(name), 8000); } });
  }
  return fleet.get(name).model;
}
export const coming = (symbol) => NAME.test(symbol || "") && !fleet.get(symbol)?.gone;

// Corners in the ship's own measure: x out from the middle line, y up, z to the nose, its middle at nought and its
// longest way across the plan two wide.
function read(data) {
  const view = new DataView(data); if (view.getUint32(0, false) !== 0x56435348) throw new Error("not a ship");
  const long = view.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 8, long))); let at = 8 + long;
  const take = (Type, count) => { const size = count * Type.BYTES_PER_ELEMENT, part = new Type(data.slice(at, at + size)); at += size; return part; };
  const corners = take(Uint16Array, head.corners * 3), faces = take(Uint16Array, head.faces * 3), points = take(Uint16Array, head.points * 3), counts = take(Uint16Array, head.lines), kinds = take(Uint8Array, head.faces), inks = take(Uint8Array, head.lines), open = take(Uint8Array, head.faces * 3);
  const {lo, hi} = head, middle = [0, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], half = [hi[0], (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2], scale = 1 / Math.max(half[0], half[2]);
  const place = (list, i) => [0, 1, 2].map((k) => (lo[k] + (hi[k] - lo[k]) * list[i * 3 + k] / 65535 - middle[k]) * scale), set = (p) => p.map((x, k) => (x - middle[k]) * scale);
  const v = Array.from({length: head.corners}, (_, i) => place(corners, i)), f = Array.from({length: head.faces}, (_, i) => [faces[i * 3], faces[i * 3 + 1], faces[i * 3 + 2]]), lines = []; let from = 0;
  counts.forEach((count, i) => { lines.push({p: Array.from({length: count}, (_, k) => place(points, from + k)), ink: inks[i] / 255}); from += count; });
  const mounts = {}; for (const [slot, [x, y, z, up]] of Object.entries(head.mounts)) { const [a, b, c] = set([Math.abs(x), y, z]); mounts[slot] = {at: [x < 0 ? a : -a, b, c], up}; }
  const legs = (head.legs || []).map(([x, y, z, wide, deep]) => ({at: set([x, y, z]), wide: wide * scale, deep: deep * scale}));
  return {
    symbol: head.ship, legs, v, f, kinds, open, lines, mounts, glow: head.glow.map(([z, p]) => p.map(([x, y]) => set([x, y, z]))), half: half.map((x) => x * scale),
    // how far it reaches from its middle across the plan: the box round it, and the ship itself
    reach: Math.hypot(half[0], half[2]) * scale, round: Math.max(...v.map((p) => Math.hypot(p[0], p[2]))), metres: head.metre ? [half[0] * 2, hi[1] - lo[1], hi[2] - lo[2]].map((x) => x / head.metre) : null, unit: head.metre ? head.metre * scale : null,
  };
}

// The hull for the renderer: both halves, smooth across gentle bends, each plate a shade of its own.
export function hull(kit, s) {
  const {v, f, kinds, open} = s, count = f.length, flat = f.map(([a, b, c]) => V.cross(V.sub(v[b], v[a]), V.sub(v[c], v[a]))), unit = flat.map(V.norm), round = v.map(() => []), edges = new Map();
  f.forEach((t, i) => t.forEach((c, k) => { round[c].push(i); const d = t[(k + 1) % 3], e = c < d ? c * 65536 + d : d * 65536 + c; if (edges.has(e)) edges.get(e).push(i); else edges.set(e, [i]); }));
  // Plates: triangles joined over edges that hardly bend.
  const plate = new Int32Array(count).fill(-1), next = f.map(() => []); for (const pair of edges.values()) if (pair.length === 2 && kinds[pair[0]] === kinds[pair[1]] && V.dot(unit[pair[0]], unit[pair[1]]) > BEND) { next[pair[0]].push(pair[1]); next[pair[1]].push(pair[0]); }
  let plates = 0; for (let i = 0; i < count; i++) { if (plate[i] >= 0) continue; const todo = [i]; plate[i] = plates; while (todo.length) for (const n of next[todo.pop()]) if (plate[n] < 0) { plate[n] = plates; todo.push(n); } plates++; }
  const out = new Array(count * 2 * 27); let at = 0;
  f.forEach((t, i) => {
    const part = PART[kinds[i]] || PART[0], tone = part.tone + (hash(plate[i]) - .5) * (part.vary || 0) * 2, n = t.map((c) => { let sum = [0, 0, 0]; for (const k of round[c]) if (kinds[k] === kinds[i] && V.dot(unit[k], unit[i]) > SMOOTH) sum = V.add(sum, flat[k]); return V.norm(sum); });
    // Half out to starboard (the viewer's left as the ship faces us), half to port.
    for (const [side, order] of [[-1, [2, 1, 0]], [1, [0, 1, 2]]]) for (const k of order) { const p = v[t[k]], m = n[k]; out[at++] = p[0] * side; out[at++] = p[1]; out[at++] = p[2]; out[at++] = m[0] * side; out[at++] = m[1]; out[at++] = m[2]; out[at++] = tone * (.5 + .5 * open[i * 3 + k] / 255); out[at++] = 0; out[at++] = part.kind || 0; }
  });
  kit.tri = out;
  for (const line of s.lines) for (const side of line.p.every((p) => p[0] < 1e-4) ? [1] : [1, -1]) kit.line(line.p.map(([x, y, z]) => [x * side, y, z]), line.ink);
}

// The engines' mouths, lit; how brightly is the colours' business, so they can breathe without being built again.
export function glow(kit, s) {
  kit.on({kind: "lit", tone: 1}, () => {
    for (const p of s.glow) for (const side of [1, -1]) {
      const ring = p.map(([x, y, z]) => [x * side, y, z]), middle = V.mul(ring.reduce(V.add), 1 / ring.length);
      for (let i = 0; i < ring.length; i++) kit.triangle(middle, ring[i], ring[(i + 1) % ring.length], [0, 0, -1]);
      // (not down the middle line, where the two halves of one mouth meet)
      ring.forEach((q, i) => { const r = ring[(i + 1) % ring.length]; if (Math.abs(q[0]) > 1e-4 || Math.abs(r[0]) > 1e-4) kit.line([q, r], 1); });
    }
  });
}
// Her landing gear, out: a leg under each of the bays the plans show, all down to one floor.
export const floor = (s) => -s.half[1] - (s.unit ? (1.1 + (s.metres?.[2] || 40) * .022) * s.unit : .07);
export function gear(kit, s) {
  const ground = floor(s), size = Math.abs(ground + s.half[1]);
  for (const {at: [x, y, z], wide, deep} of s.legs) for (const side of x < 1e-3 ? [1] : [1, -1]) {
    const foot = Math.min(wide * .42, size * 1.1), long = Math.min(deep * .34, size * 1.7), r = Math.max(.006, size * .13), top = [x * side, y + .02, z], knee = [x * side, ground + size * .5, z - size * .1], low = [x * side, ground + r, z + size * .06];
    kit.on({tone: .6}, () => { kit.tube([top, knee], r * 1.25, {ink: .5}); kit.tube([knee, low], r, {ink: .5}); });
    kit.on({tone: .85, m: M.chain(M.move(x * side, ground + r * .5, z + size * .06), M.rx(Math.PI / 2))}, () => kit.box(foot, long, r, {ink: .95}));
  }
}

// Her guns, up and out at their own mounts. `fitted`: [{slot, kind}], kind by how such a weapon looks.
const CLASS = {small: 2.1, medium: 3, large: 4.3, huge: 6};   // metres, a little over life size so they can be made out
const bore = (s, slot) => (s.unit || .035) * (CLASS[/^(small|medium|large|huge)/i.exec(slot)?.[1].toLowerCase()] || 2.6);
// The middle of one, to point at.
export const gunAt = (s, slot) => { const m = s.mounts[slot], k = m && bore(s, slot); return m && [m.at[0], m.at[1] + k * .5 * m.up, m.at[2] + k * .6]; };
export function guns(kit, s, fitted) {
  for (const {slot, kind} of fitted) {
    const m = s.mounts[slot], k = bore(s, slot); if (!m) continue;
    const barrel = (x, y, r, long, tip = "") => { kit.on({m: M.move(x, y, .35 + long / 2)}, () => kit.round(r, long, {sides: 12, ink: .7})); if (tip) kit.on({kind: tip, m: M.move(x, y, .36 + long)}, () => kit.round(r * .72, .05, {sides: 10, ink: 0})); };
    kit.on({m: M.chain(M.move(m.at[0], m.at[1], m.at[2]), M.size(k, k * m.up, k)), tone: .88}, () => {
      kit.on({m: M.chain(M.move(0, .16, 0), M.rx(Math.PI / 2))}, () => kit.round(.46, .32, {sides: 16, ink: .8}));
      kit.on({m: M.move(0, .5, .05)}, () => kit.box(.62, .46, .95, {corner: .12, bevel: .05, ink: .95}));
      if (kind === "missile") { kit.on({m: M.move(0, .56, .3)}, () => kit.box(.95, .6, 1.1, {corner: .08, bevel: .05, ink: .95})); for (const [x, y] of [[-.24, .42], [.24, .42], [-.24, .7], [.24, .7]]) kit.on({kind: "warm", m: M.move(x, y, .88)}, () => kit.round(.1, .06, {sides: 10, ink: .6})); }
      else if (kind === "multi") for (const a of [0, 2.094, 4.189]) barrel(Math.cos(a) * .13, .5 + Math.sin(a) * .13, .075, 1.35);
      else if (kind === "cannon") barrel(0, .5, .2, 1.15);
      else if (kind === "plasma") barrel(0, .5, .26, 1.2, "lit");
      else if (kind === "rail") for (const x of [-.16, .16]) kit.on({m: M.move(x, .5, 1.1)}, () => kit.box(.12, .3, 1.7, {corner: .03, bevel: .02, ink: .95}));
      else if (kind === "mining") barrel(0, .5, .17, .95, "warm");
      else barrel(0, .5, .12, 1.5, "lit");
    });
  }
}

// The way she's going: strokes that stream past her, nose to tail. One stroke a bone, placed anew each frame.
const STROKES = 20;
export function stroke(kit) { for (let i = 0; i < STROKES; i++) kit.on({bone: i}, () => { for (let k = 0; k < 4; k++) kit.line([[0, 0, -k * .25], [0, 0, -(k + 1) * .25]], .75 - k * .18); }); }
export const wind = (s, place, run, long) => Array.from({length: STROKES}, (_, i) => {
  const side = hash(i * 7 + 1) * 6.283, out = 1.02 + hash(i * 7 + 2) * .5, z = 1.7 - ((hash(i * 7 + 3) + run * (.7 + .6 * hash(i * 7 + 4))) % 1) * 3.6;
  return M.chain(place, M.move(Math.cos(side) * (s.half[0] + .06) * out, Math.sin(side) * Math.max(.26, s.half[1] * 2.2) * out, z), M.size(1, 1, long * (.5 + hash(i * 7 + 5))));
});
