// The Galactic Atlas's Paper style: the chart itself, the same for the Atlas page (atlas.js) and the Galaxy Minimap
// (minimap.js). It prints the chart (ground.js), stands the galaxy's landmarks and its stars on it (pieces.js), puts
// your ship on your system, and follows your jumps, your plotted route and the ship you fly as the page tells it of
// them. The harness (papercraft) does the paper: cards on hinges, light, shadows and the tilt-shift lens. Each page
// brings its own camera and its own data, and hears what changed through world.on().
import './chart.js';
import { createHarness } from './papercraft/harness.js';
import * as P2 from './papercraft/paperkit-2d.js';
import { createLife } from './papercraft/paper-life.js';
import { setPrintScale } from './papercraft/paperkit-3d.js';
import * as Pieces from './pieces.js';
import { printChart, printedNames, glowSampler } from './ground.js';

const C = self.StarChart;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const DETAIL = { Fine: { shadows: 4096, filler: 460, motes: 90 }, Balanced: { shadows: 2048, filler: 340, motes: 60 }, Light: { shadows: 1024, filler: 200, motes: 30 } };

// The chart is drawn in WebGL 2 (the Atlas's Three.js needs it): without it, say so rather than fail in the build.
export function webglWorks() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(gl);
  } catch { return false; }
}

function loadPicture(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** A ship's portrait, the one the deck shows (its file, as the app names it: "Krait Mk II.png"), or null. */
export function shipPicture(file) {
  return file ? loadPicture(`/ship-art/${encodeURIComponent(file)}`) : Promise.resolve(null);
}

// -- the world ----------------------------------------------------------------------------------------------------------
/** The chart, built. data: { regions (decoded), trail (your journey, oldest first: {system, pos, timestamp, jump_dist,
 *  star_class}), here ({system, pos} or null), home ({system, pos} or null), commander, route and trip (rows of {system,
 *  pos}, or null), ship ({symbol, type, name, id, range, picture}), visited (region ids, when the page counted them over
 *  more than the trail it draws) }.
 *  view: the harness's first view; aspect: 1 for a square frame (the minimap); life: stardust and sparks (they keep it
 *  drawing every frame); ground: the chart's print, in pixels per unit; print: the pieces' print resolution (the
 *  harness's own suits a frame about 1080 pixels high); thread: your travels stitched on it; printed: the trail printed
 *  into the chart (the Atlas: the whole journey), or false to lay it in loose stitches the page can change (the
 *  minimap: this session's, setTrail); sounds: paper sounds; still: no hops or glides (reduced motion). */
export function createWorld(data, { detail = DETAIL.Balanced, view = {}, aspect = null, life = true, ground = 26, print = null,
  thread = true, printed: printTrail = true, sounds = true, still = false } = {}) {
  const trail = C.trail(data.trail);
  const herePos = C.validPos(data.here?.pos) ? data.here.pos.slice(0, 3) : trail[trail.length - 1]?.pos || null;
  const hereSystem = data.here?.system || trail[trail.length - 1]?.system || '';
  const marks = C.LANDMARKS.map((mark) => { const [x, z] = C.toPage(mark.coords); return { ...mark, x, z }; });
  // A piece of yours that would stand inside a landmark (most commanders are in the Bubble: a few hundred light years
  // is a hair at this scale) stands beside it instead, never through it: your ship to its right, home to its left.
  // A flag's cloth flies to the right of its pole: your ship (a portrait as wide as a flag) stands clear of it.
  const FOOT = { bubble: 3.8, 'black-hole': 4.5, colony: 3.6, 'rim-flag': 3.6, nebula: 3.5, beacon: 2.8 };
  const standClear = ([x, z], side = 1) => {
    for (const mark of marks) {
      const r = FOOT[mark.kind] || 2;
      if (Math.hypot(x - mark.x, z - mark.z) >= r) continue;
      const a = side > 0 ? 0.3 : Math.PI - 0.3;
      return [mark.x + Math.cos(a) * r, mark.z + Math.sin(a) * r];
    }
    return [x, z];
  };
  const ship = standClear(herePos ? C.toPage(herePos) : C.toPage(C.SOL));
  const visited = new Set(data.visited?.length ? data.visited
    : trail.map((point) => data.regions.idAt(point.pos[0], point.pos[2])).filter(Boolean));
  const home = data.home && C.validPos(data.home.pos) ? { system: String(data.home.system || 'Home'), pos: data.home.pos.slice(0, 3) } : null;
  const homeTrue = home ? C.toPage(home.pos) : null, homeSpot = homeTrue && standClear(homeTrue, -1);

  const H = createHarness({
    bounds: { x0: -60, x1: 60, z0: -60, z1: 60 },
    ground: Pieces.PALETTE.page,
    stock: '#f1efe9',
    view: { pitch: 47, dist: 56, fov: 26, target: [ship[0], 1.2, ship[1]], ...view },
    focus: [ship[0], 1.5, ship[1]],
    light: { key: '#ffe2bd', keyIntensity: 2.7, keyDir: [-0.8, 0.95, 0.55], fill: '#8494d0', fillIntensity: 0.8, fillDir: [0.45, 0.5, 1.0],
      sky: '#5a68a6', ground: '#1c2140', skyIntensity: 0.65, leak: '#2a3478', shadowExtent: 62, distance: 110, mapSize: detail.shadows },
    lens: { haze: '#151c40', hazeStart: 34, hazeEnd: 100, hazeAmount: 0.55, focusBand: 0.32, ramp: 0.32, maxBlur: 15, exposure: 0.98, contrast: 1.1,
      saturation: 1.04, tint: [1.0, 0.99, 1.02], greenDesat: 0.08, vignette: 0.1, vignetteColor: '#0b0d24', shadowTint: '#151a40', shadowLift: 0.05,
      aoTint: '#1b1f4a', edgeLineColor: '#8a90b8' },
    autoOpen: false, roam: true, play: false, aspect,
  });
  if (print) setPrintScale(print);

  // the places, and where their names are printed (home's only when it stands out on its own)
  const below = { bubble: 4.6, 'black-hole': 4.4, colony: 3.6, 'rim-flag': 2.6, nebula: 2.7, beacon: 2.4 };
  const beside = { lagoon: [5.4, 0.3], eagle: [-6.3, 0.6], 'hades-edge': [4.2, -0.3] };   // named at their sides, clear of their neighbours
  const route = thread === false || printTrail === false ? [] : C.simplify(trail.map((point) => C.toPage(point.pos)), 0.05);
  const homeLabel = homeSpot && homeSpot[0] === homeTrue[0] && homeSpot[1] === homeTrue[1];
  const names = [...marks.map((mark) => ({ name: mark.name, x: mark.x + (beside[mark.id]?.[0] || 0), z: mark.z + (beside[mark.id]?.[1] || 0),
    kind: mark.kind, below: beside[mark.id] ? 0 : below[mark.kind] })),
    ...(homeLabel ? [{ name: `Home: ${home.system}`, x: homeSpot[0], z: homeSpot[1], kind: 'home', below: 1.9 }] : [])];
  printChart(H, { regions: data.regions, visited, trail: route, commander: data.commander || '', ppu: ground, landmarks: names, seed: 20 });
  const printed = printedNames(names);   // where those names lie on the page: the YOU ARE HERE words keep off them

  // -- the pieces, each remembered with where it stands, so the chart can rise around wherever you look
  const pieces = [], pickables = [];
  const place = (x, z, handles, pick = null) => {
    const list = (Array.isArray(handles) ? handles : [handles]).filter(Boolean);
    const piece = { x, z, handles: list, risen: false, pick };
    if (pick) for (const h of list) { h.group.userData.pick = pick; pickables.push(h.group); }
    pieces.push(piece);
    return piece;
  };
  const clear = [];   // the clearings the filler keeps out of: [x, z, radius]
  for (const mark of marks) {
    const pick = { kind: 'landmark', id: mark.id };
    if (mark.kind === 'bubble') { place(mark.x, mark.z, Pieces.bubble(H, mark.x, mark.z), pick); clear.push([mark.x, mark.z, 5.5]); }
    else if (mark.kind === 'black-hole') { place(mark.x, mark.z, Pieces.blackHole(H, mark.x, mark.z), pick); clear.push([mark.x, mark.z, 6.5]); }
    else if (mark.kind === 'colony') { place(mark.x, mark.z, Pieces.colony(H, mark.x, mark.z), pick); clear.push([mark.x, mark.z, 4.6]); }
    else if (mark.kind === 'rim-flag') { place(mark.x, mark.z, Pieces.flag(H, mark.x, mark.z, { tint: 'ember', height: 5.2, seed: 41 }), pick); clear.push([mark.x, mark.z, 3.4]); }
    else if (mark.kind === 'nebula') { place(mark.x, mark.z, Pieces.nebula(H, mark.x, mark.z, { tint: mark.tint, size: 0.8, seed: mark.id.length * 7 + 3 }), pick); clear.push([mark.x, mark.z, 3.6]); }
    else { place(mark.x, mark.z, Pieces.flag(H, mark.x, mark.z, { tint: mark.tint, height: 3.3, seed: mark.id.length * 11, emblem: 'disc', swallow: mark.id.length % 2 === 0 }), pick); clear.push([mark.x, mark.z, 2.8]); }
  }

  // your ship, on its stand, with the inked ring under it (kept in the box until the chart knows where you are)
  const shipNode = Pieces.paperShip(H);
  const shipHinge = H.popup(null, null, { node: shipNode, x: ship[0], z: ship[1], height: 4.4, scale: 1.3, level: true });
  const shipPiece = place(ship[0], ship[1], shipHinge, { kind: 'you' });
  const ring = Pieces.hereMark(H, { radius: 1.9 });
  ring.position.set(ship[0], 0.03, ship[1]);
  H.scene.add(ring);
  // the ring's words go where they're clear of the printed names: below it, else to its right, else its left, else none
  const clearOfNames = (box) => !printed.some((name) => box.x0 < name.x1 && box.x1 > name.x0 && box.z0 < name.z1 && box.z1 > name.z0);
  const placeWords = () => {
    const where = ['below', 'right', 'left'].find((side) => clearOfNames(ring.userData.wordsBox(side, ring.position.x, ring.position.z, 0.25)));
    ring.userData.placeWords(where || null);
  };
  placeWords();
  if (!herePos) { shipPiece.risen = true; shipHinge.group.visible = false; ring.visible = false; }
  if (trail.length > 1) {
    const a = C.toPage(trail[trail.length - 2].pos), b = C.toPage(trail[trail.length - 1].pos);
    shipNode.userData.point(b[0] - a[0], b[1] - a[1]);
  }
  clear.push([ship[0], ship[1], 3.2]);

  // -- flags kept folded in the box until they have somewhere to stand: where your route ends, where a trip ends, home
  const listeners = new Map();
  const tell = (kind, detail) => { for (const fn of listeners.get(kind) || []) { try { fn(detail); } catch (error) { console.error(error); } } };
  function boxedFlag(options, pick) {
    const handle = Pieces.flag(H, ship[0], ship[1], options);
    handle.group.visible = false;
    handle.group.userData.pick = pick;
    pickables.push(handle.group);
    const piece = { x: 0, z: 0, handles: [handle], risen: false, waiting: true };
    pieces.push(piece);
    let spot = null;
    return {
      handle, piece,
      get at() { return spot; },
      /** Stands it at a page point [x, z], or puts it back in the box (null). */
      set(next) {
        const was = spot;
        if (!next) {
          spot = null;
          piece.waiting = true;
          if (piece.risen) {
            piece.risen = false;
            H.fold(handle, false);
            setTimeout(() => { if (!spot) handle.group.visible = false; }, still ? 0 : 1200);
          } else handle.group.visible = false;
          return;
        }
        if (was && Math.hypot(was[0] - next[0], was[1] - next[1]) <= 0.01) return;
        spot = next.slice();
        piece.x = spot[0]; piece.z = spot[1]; piece.waiting = false;
        if (piece.risen) { H.fold(handle, false); piece.risen = false; }
        setTimeout(() => {
          if (!spot) return;
          handle.group.position.set(spot[0], handle.group.position.y, spot[1]);
          handle.group.visible = true;
          tell('reveal');
        }, was && !still ? 900 : 0);
      },
    };
  }
  const destination = boxedFlag({ tint: 'gold', height: 3, seed: 71, swallow: true }, { kind: 'destination' });
  const tripEnd = boxedFlag({ tint: 'teal', height: 2.4, seed: 83, swallow: true, emblem: 'disc' }, { kind: 'trip' });
  const homeFlag = boxedFlag({ tint: 'teal', height: 2.6, seed: 61, emblem: 'disc' }, { kind: 'home' });
  if (homeSpot) { homeFlag.set(homeSpot); clear.push([homeSpot[0], homeSpot[1], 2.2]); }
  // the thread ahead: your plotted route in pencil stitches; a longer trip beyond it in a fainter dotted thread
  const beyond = Pieces.stitches({ colour: '#9fc4c2', width: 0.07, stitch: 0.12, gap: 0.2, y: 0.027, opacity: 0.8 });
  H.scene.add(beyond);
  const ahead = Pieces.stitches({ colour: '#e6e0f4', width: 0.085, stitch: 0.24, gap: 0.15, y: 0.028, opacity: 0.92 });
  H.scene.add(ahead);
  const flown = Pieces.stitches({ colour: Pieces.PALETTE.ember, width: 0.085, stitch: 0.34, gap: 0.2, y: 0.026 });
  H.scene.add(flown);

  // -- the stars, planets, comets and clouds between the landmarks: thickest along the arms, and round you
  const glowOf = glowSampler(data.regions), glowAt = (x, z) => glowOf(x, z) / 255;
  const near = (x, z) => Math.exp(-Math.hypot(x - ship[0], z - ship[1]) / 12);
  const sol = C.toPage(C.SOL), onSlip = (x, z) => Math.abs(x - sol[0]) < 8.8 && z > sol[1] + 5 && z < sol[1] + 14;   // the printed label below Sol
  const spots = C.scatter({ seed: 9, count: detail.filler, box: { x0: -56, x1: 56, z0: -56, z1: 56 }, gap: 1.75,
    chance: (x, z) => {
      if (onSlip(x, z) || clear.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r)) return 0;
      const glow = glowAt(x, z);
      if (glow <= 0.02 && near(x, z) < 0.2) return 0;
      return clamp(0.03 + 0.5 * glow ** 1.6 + 0.85 * near(x, z) + 0.3 * Math.exp(-(x * x + z * z) / 40), 0, 1);
    } });
  // each kind is printed a few times and stamped on many cards (a forest of stars from a handful of prints)
  const kinds = ['M', 'M', 'M', 'K', 'K', 'K', 'G', 'G', 'F', 'F', 'A', 'B', 'O', 'dwarf'];
  const stamps = {};
  const stamp = (key, make, cross, star = null) => {
    if (!stamps[key]) {
      const [pts, paint] = make(), seed = Object.keys(stamps).length * 31 + 7;
      stamps[key] = { pts, materials: star ? Pieces.printStar(H, pts, paint, star, seed) : H.printed(pts, paint, { cross }) };
    }
    return stamps[key];
  };
  const clouds = ['rose', 'teal', 'violet', 'gold'].map((tint, i) => Pieces.nebulaPrints(H, { tint, size: 0.46, seed: 800 + i }));
  spots.forEach(([x, z, roll], index) => {
    const r = P2.rng(index * 131 + 7), variant = index % 3;
    let piece;
    if (roll < 0.64) {
      const kind = kinds[Math.floor(r() * kinds.length)];
      const s = stamp(`star-${kind}-${variant}`, () => Pieces.starPiece(300 + variant * 17 + kind.length, { R: 0.62 + 0.12 * variant, points: 5 + ((index >> 1) % 4), stalk: 0.9 + 0.55 * variant, kind }), true, kind);
      piece = H.popup(s.pts, null, { materials: s.materials, x, z, cross: true, yaw: Pieces.facing('full'), scale: 0.8 + r() * 0.45, sway: 0.15 });
    } else if (roll < 0.75) {
      const tint = [['#c9a46c', '#efe2c3', '#9c6a4e'], ['#8aa6c8', '#e7d9b8', '#5a6f9a'], ['#c98a9c', '#efe2c3', '#8a5a7a']][variant];
      const s = stamp(`planet-${variant}`, () => Pieces.planetPiece(500 + variant, { base: tint[0], ring: tint[1], band: tint[2], stalk: 0.9 + 0.3 * variant }), false);
      piece = H.popup(s.pts, null, { materials: s.materials, x, z, yaw: Pieces.facing(), scale: 0.85 + r() * 0.3 });
    } else if (roll < 0.83) {
      const s = stamp(`comet-${variant % 2}`, () => Pieces.cometPiece(600 + variant, { tail: variant % 2 ? '#7fb8bf' : '#c98a9c' }), false);
      piece = H.popup(s.pts, null, { materials: s.materials, x, z, yaw: Pieces.facing(), scale: 0.8 + r() * 0.3 });
    } else if (roll < 0.92) {
      const s = stamp(`rock-${variant}`, () => Pieces.rockPiece(700 + variant, { base: ['#5d5878', '#6a5a6e', '#55607e'][variant] }), true);
      piece = H.popup(s.pts, null, { materials: s.materials, x, z, cross: 'half', yaw: Pieces.facing('half'), scale: 0.85 + r() * 0.4 });
    } else {
      piece = Pieces.standNebula(H, x, z, clouds[index % clouds.length], { scale: 0.9 + r() * 0.25 });
    }
    place(x, z, piece);
  });

  // -- life: stardust hanging in the air, and sparks wandering round you and the landmarks
  if (life) {
    const dust = createLife({ scene: H.scene, camera: H.camera, heroHeight: 3.6, seed: 11, wind: [0.7, -0.7], box: { w: 30, d: 26, h: 2 } });
    dust.motes({ count: detail.motes, colors: ['#f3e6c6', '#e6c46a', '#bcd0f0'], cut: 'disc', size: [0.03, 0.055], speed: [0.03, 0.09], height: [0.12, 1.1], glow: 0.9 });
    dust.flyers({ count: 14, colors: ['#ffe2a8', '#cfe6f6'], size: 0.05, roam: 1.2, height: [0.35, 0.9], glow: 1.1,
      anchors: [ship, ...marks.map((mark) => [mark.x, mark.z])] });
    H.onStep((t, dt) => dust.update(dt, H.target));
    H.onRestart(() => dust.reset(H.target));
  }

  // -- what it knows, and what changes it ------------------------------------------------------------------------------
  const world = {
    H, data, marks, pieces, pickables, visited, standClear, trail, travels: C.travels(trail),
    range: Number(data.ship?.range) || null,
    // here: where you are (page: the true point on the chart; at: where your ship stands, beside a landmark if it's in one)
    here: { system: hereSystem, pos: herePos, page: herePos ? C.toPage(herePos) : ship.slice(), at: ship.slice() },
    home: home ? { ...home, at: homeSpot } : null,
    plotted: null,                  // { rows, end: {system, pos}, ahead }
    trip: null,                     // { rows, end: {system, pos} }
    flying: {},                     // the ship you fly: { symbol, type, name, id }
    printedNames: printed,          // where the chart printed the places' names (page boxes)
    standing: '',                   // the portrait standing on the stand ('' for the paper dart)
    sounds: sounds !== false,
    folded: false,
    ship: { node: shipNode, hinge: shipHinge, piece: shipPiece, ring },
    destination: { handle: destination.handle, piece: destination.piece },
    tripEnd: { handle: tripEnd.handle, piece: tripEnd.piece },
    on(kind, fn) { if (!listeners.has(kind)) listeners.set(kind, new Set()); listeners.get(kind).add(fn); return () => listeners.get(kind).delete(fn); },
  };
  const live = [world.here.page.slice()];   // the route flown since the chart opened
  let clock = 0, hop = null;
  H.onStep((t) => { clock = t; });

  /** The reveal: what lies within `radius` of (x, z) rises, nearest first; the rest waits flat until you come near. */
  world.reveal = (x, z, radius, ripple = 0.016) => {
    if (world.folded) return;
    for (const piece of pieces) {
      if (piece.risen || piece.waiting) continue;
      const d = Math.hypot(piece.x - x, piece.z - z);
      if (d > radius) continue;
      piece.risen = true;
      const extra = piece === shipPiece ? 0.9 : 0;
      piece.handles.forEach((h, i) => H.fold(h, true, 0.1 + extra + d * ripple + i * 0.07 + (h.jit || 0)));
    }
  };
  world.fold = (folded) => {
    world.folded = folded;
    if (folded) { H.setOpen(false); for (const piece of pieces) piece.risen = false; }
  };
  /** Moving: is the ship mid-hop? */
  world.busy = () => Boolean(hop);

  world.regionName = (pos) => { const id = pos ? data.regions.idAt(pos[0], pos[2]) : 0; return id ? data.regions.names[id] : ''; };
  world.fromYou = (pos) => {
    if (!world.here.pos || !pos) return '';
    const ly = C.distance(world.here.pos, pos);
    if (ly < 0.5) return 'You are here';
    const jumps = C.jumpsText(ly, world.range);
    return `${C.lyText(ly)}${jumps ? `, ${jumps}` : ''}`;
  };

  // the jump's hop, the thread and the inked ring following the ship
  const stand = (x, z, y = shipHinge.group.position.y) => { shipHinge.group.position.set(x, y, z); ring.position.set(x, 0.03, z); };
  H.onStep((t) => {
    if (!hop) return;
    const u = clamp((t - hop.t0) / hop.dur, 0, 1), e = smoother(u);
    stand(hop.from[0] + (hop.to[0] - hop.from[0]) * e, hop.from[1] + (hop.to[1] - hop.from[1]) * e, hop.y + hop.arc * Math.sin(Math.PI * u));
    if (u >= 1) {
      hop = null;
      placeWords();
      H.recordFlap({ size: 0.3, up: false, key: 'ship-landing' });
    }
  });

  /** An arrival ({system, pos, kind ('jump', 'carrier' or 'location'), ly, at}): the ship hops there and the thread
   *  follows it. The same place again is nothing. */
  world.arrive = ({ system = '', pos, kind = 'jump', ly = null, at = '' } = {}) => {
    if (!C.validPos(pos)) return;
    pos = pos.slice(0, 3);
    const page = C.toPage(pos), spot = standClear(page), first = !world.here.pos;
    if (!first && C.distance(world.here.pos, pos) <= 0.01) return;
    world.here = { system: String(system || world.here.system), pos, page, at: spot };
    world.trail.push({ system: world.here.system, pos, at: String(at || ''), star: '', kind, ly: Number(ly) > 0 ? Number(ly) : null });
    world.travels = C.travels(world.trail);
    const region = data.regions.idAt(pos[0], pos[2]);
    if (region) visited.add(region);
    if (first) {
      // the first the chart hears of you: your ship comes out of the box and stands where you are
      live.splice(0, live.length, page);
      stand(spot[0], spot[1]);
      placeWords();
      shipHinge.group.visible = true; ring.visible = true;
      shipPiece.x = spot[0]; shipPiece.z = spot[1]; shipPiece.risen = false;
      tell('arrive', { first: true, from: spot, to: spot });
      return;
    }
    const from = [shipHinge.group.position.x, shipHinge.group.position.z], last = live[live.length - 1];
    // the ship turns the way the jump went (on the chart, not the hop beside a landmark)
    if (Math.hypot(page[0] - last[0], page[1] - last[1]) > 1e-6) shipNode.userData.point(page[0] - last[0], page[1] - last[1]);
    live.push(page);
    if (thread !== false) flown.userData.update(live);
    shipPiece.x = spot[0]; shipPiece.z = spot[1];
    if (still) { stand(spot[0], spot[1]); placeWords(); }
    else {
      const span = Math.hypot(spot[0] - from[0], spot[1] - from[1]);
      hop = { from, to: spot, t0: clock, dur: clamp(0.7 + span * 0.04, 0.7, 1.8), arc: clamp(0.5 + span * 0.1, 0.5, 4), y: shipHinge.group.position.y };
      H.recordFlap({ size: 0.35, up: true, key: 'ship-hop' });
    }
    if (world.plotted) world.setRoute(world.plotted.rows);
    if (world.trip) world.setTrip(world.trip.rows);
    tell('arrive', { first: false, from, to: spot });
  };

  const validRows = (rows) => (rows || []).filter((row) => C.validPos(row?.pos)).map((row) => ({ system: String(row.system || ''), pos: row.pos.slice(0, 3) }));
  // the stops still ahead of you: after the system you're in, or after the first (where the route was plotted from)
  const stillAhead = (rows) => {
    const at = rows.findIndex((row) => row.system && row.system.toLowerCase() === String(world.here.system || '').toLowerCase());
    return rows.slice(at >= 0 ? at + 1 : 1);
  };

  /** Your plotted route (rows of {system, pos}, from where it was plotted): pencil stitches from your ship to a gold flag
   *  where it ends. Fewer than two rows, or none left ahead: no route. */
  world.setRoute = (route) => {
    const rows = validRows(route), was = world.plotted;
    const left = rows.length > 1 ? stillAhead(rows) : [];
    if (!left.length) {
      world.plotted = null;
      ahead.userData.update([]);
      destination.set(null);
      if (was) tell('route', null);
      return;
    }
    const end = rows[rows.length - 1];
    const plotted = world.plotted = { rows, end, ahead: left };
    ahead.userData.update(C.simplify([world.here.page, ...left.map((row) => C.toPage(row.pos))], 0.03));
    destination.set(standClear(C.toPage(end.pos), -1));
    tell('route', plotted);
  };

  /** A longer trip (a Spansh route followed as waypoints: rows of {system, pos}, the stops still ahead): a fainter dotted
   *  thread from your ship through its stops to a teal pennant where it ends. None, or empty: no trip. */
  world.setTrip = (stops) => {
    const rows = validRows(stops), was = world.trip;
    if (!rows.length) {
      world.trip = null;
      beyond.userData.update([]);
      tripEnd.set(null);
      if (was) tell('trip', null);
      return;
    }
    const trip = world.trip = { rows, end: rows[rows.length - 1] };
    beyond.userData.update(C.simplify([world.here.page, ...rows.map((row) => C.toPage(row.pos))], 0.03));
    // where the trip and the route end together, the gold flag says so on its own
    const end = standClear(C.toPage(trip.end.pos), -1), shared = destination.at && Math.hypot(destination.at[0] - end[0], destination.at[1] - end[1]) < 0.5;
    tripEnd.set(shared ? null : end);
    tell('trip', trip);
  };

  /** Your trail in loose stitches (rows as data.trail), in place of the ones laid so far: the minimap's session. */
  world.setTrail = (rows) => {
    const points = C.trail(rows), pages = points.map((point) => C.toPage(point.pos));
    trail.splice(0, trail.length, ...points);
    world.travels = C.travels(trail);
    live.splice(0, live.length, ...(pages.length ? pages : [world.here.page.slice()]));
    if (thread !== false) flown.userData.update(C.simplify(live, 0.03));
  };

  /** Home moved ({system, pos}, or null): its teal flag stands there. */
  world.setHome = (next) => {
    if (!next || !C.validPos(next.pos)) { world.home = null; homeFlag.set(null); tell('home', null); return; }
    const spot = standClear(C.toPage(next.pos), -1);
    world.home = { system: String(next.system || 'Home'), pos: next.pos.slice(0, 3), at: spot };
    homeFlag.set(spot);
    tell('home', world.home);
  };

  /** The ship you fly ({symbol, type, name, id, range, picture}: its journal symbol, its type's name, the name you gave
   *  it, the game's id for it, its jump range, and its portrait's file): the portrait cut out and stood on the stand, or
   *  the paper dart when there's no picture of it. */
  let wearing = 0;
  world.setShip = async (next) => {
    world.flying = { symbol: String(next?.symbol || ''), type: String(next?.type || ''), name: String(next?.name || ''), id: next?.id ?? null };
    if (Number(next?.range) > 0) world.range = Number(next.range);
    const wanted = String(next?.picture || '');
    if (wanted === world.standing) { tell('ship', world.flying); return; }
    const ask = ++wearing, img = await shipPicture(wanted);
    if (ask !== wearing) return;            // another ship asked for since
    world.standing = img ? wanted : '';
    shipNode.userData.wear(img);
    tell('ship', world.flying);
  };

  /** Starts it: the paper rises, with the route, the trip and the ship the page gave it. Bring your camera
   *  (H.setCameraController) first. */
  world.start = () => {
    H.start();
    // paper sounds, unless you'd rather not (start() makes the real recordFlap, so it's wrapped after it)
    const recordFlap = H.recordFlap;
    H.recordFlap = (event) => { if (world.sounds) recordFlap(event); };
    H.onRestart(() => { for (const piece of pieces) piece.risen = false; });   // a replay (the capture hook) rises again
    if (printTrail === false) world.setTrail(data.trail);
    world.setRoute(data.route);
    world.setTrip(data.trip);
    world.setShip(data.ship);
  };
  window.starMap = world;
  return world;
}
