// The Galactic Atlas in its Paper style: the whole galaxy as a pop-up paper chart, opened where you are. The chart
// itself is world.js (the Galaxy Minimap stands the same one); this page brings the camera you drive, the index tabs
// down the chart's edge, the sheet that tells you about what you clicked, folding it all flat again, its options and
// the Style list. Python sends it the same snapshots as the Standard style; what changed in each moves the chart.
import { polarCameraPos } from './papercraft/paper-motion.js';
import { createWorld, webglWorks, DETAIL, clamp, smoother } from './world.js';
import { decodeRegions } from '../regions.js';
import { api, command, styleOptions, switchStyle } from '../map-styles.js';

const C = self.StarChart;
const $ = (id) => document.getElementById(id);
const DIST = { start: 56, min: 30, max: 150 };
const PAGE = 60;                         // the paper runs -60..60 both ways
const PREFS = { detail: 'Balanced', thread: true, sounds: true, rest: true };

const say = (line) => { const el = $('fs-loading-line'); if (el) el.textContent = line; };
const keyOf = (value) => JSON.stringify(value ?? null);
// The Flight Recorder plays in the Standard style: a request this fresh (WATCH AGAIN) takes the Atlas there.
const fresh = (request) => Boolean(request?.seq) && Date.now() / 1000 - Number(request.at || 0) <= 60;
const prefsOf = (snapshot) => ({ ...PREFS, ...(snapshot.view_state?.paper || {}) });
const plannedRows = (snapshot) => (snapshot.planned || []).filter((row) => C.validPos(row?.pos) && !row.visited)
  .map((row) => ({ system: row.system, pos: row.pos }));
const homeOf = (snapshot) => (snapshot.home?.custom && C.validPos(snapshot.home.pos) ? { system: snapshot.home.name, pos: snapshot.home.pos } : null);

async function fetchSnapshot() {
  const reply = await fetch(api('/api/snapshot'), { cache: 'no-store' });
  if (!reply.ok) {
    await reply.arrayBuffer().catch(() => null);
    throw new Error(`snapshot ${reply.status}`);
  }
  return reply.json();
}

function dataFrom(snapshot, regions) {
  const current = snapshot.current || {};
  return {
    regions,
    trail: snapshot.route || [],
    here: C.validPos(current.position) ? { system: current.system || '', pos: current.position } : null,
    home: homeOf(snapshot),
    commander: snapshot.profile?.commander || '',
    route: plannedRows(snapshot),
    ship: snapshot.ship || null,
    // the whole journey's regions, counted by Python over every jump (the route it sends may be thinned)
    visited: Object.keys(snapshot.summary?.journey?.regions || {}).map(Number).filter(Boolean),
  };
}

// -- the page: the Standard style's markup out, the paper's in --------------------------------------------------------
let snapshot = null;
let onMessage = () => {};
function mount() {
  document.documentElement.classList.add('paper-style');
  $('atlas')?.remove();
  document.body.append($('paper-ui').content.cloneNode(true));
  styleOptions($('fs-style'), 'paper');
  $('fs-style').addEventListener('change', (event) => switchStyle(event.target.value));
  $('fs-standard').addEventListener('click', () => switchStyle('standard'));
  window.addEventListener('message', (event) => {
    if (window.parent === window || event.source !== window.parent) return;
    // a layer only the Standard style draws (OPEN CODEX ATLAS): it opens there, showing it
    if (event.data?.type === 'voidcompass-atlas-focus-layer' && event.data.layer) switchStyle('standard', { layer: event.data.layer });
    else onMessage(event.data);
  });
  // the deck shows the frame now: the loading slip is the paper's own
  if (window.parent !== window) window.parent.postMessage({ type: 'voidcompass-atlas-ready' }, '*');
  command({ action: 'ready' });
  window.setInterval(() => command({ action: 'heartbeat' }), 5000);
}

function cannot(line) {
  say(line);
  $('fs-standard').hidden = false;
}

async function build() {
  mount();
  if (!webglWorks()) return cannot('The paper chart is drawn in WebGL 2, which this PC isn’t offering just now.');
  say('Reading where you’ve been…');
  const [regionPayload, first] = await Promise.all([
    fetch(api('/api/regions'), { cache: 'force-cache' }).then((reply) => reply.json()),
    fetchSnapshot(),
  ]);
  snapshot = first;
  if (fresh(first.recorder_request)) return switchStyle('standard');
  const regions = decodeRegions(regionPayload);
  const prefs = prefsOf(first);
  const still = Boolean(first.reduced_motion) || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.classList.toggle('reduced-motion', still);
  say('Printing the chart…');
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  const world = createWorld(dataFrom(first, regions), {
    detail: DETAIL[prefs.detail] || DETAIL.Balanced, view: { dist: DIST.start }, thread: prefs.thread !== false, sounds: prefs.sounds !== false, still,
  });
  wire(world, prefs, still);
}

// -- the camera, the reveal, what you click, and what changes ---------------------------------------------------------------
function wire(world, prefs, still) {
  const { H, marks, pickables } = world;
  const THREE = H.THREE;
  const cam = { x: world.here.at[0], z: world.here.at[1], dist: DIST.start, tx: world.here.at[0], tz: world.here.at[1], tdist: DIST.start, glide: null };
  let clock = 0, lastFit = null, lastInput = performance.now(), resting = false;

  // leaning back, the camera looks more nearly down: the whole chart can be read at once
  const far = (dist) => clamp((dist - DIST.start) / (DIST.max - DIST.start), 0, 1);
  const pitchFor = (dist) => 44 + 4 * clamp((dist - DIST.min) / (DIST.start - DIST.min), 0, 1) + 12 * far(dist);
  const reach = (dist) => dist * 0.78;
  // how far where you look may go: leaning far back it's drawn in toward the galaxy's middle (the whole chart fills the
  // frame), yet you can always drag until the frame's edge meets the page's. One rule for the camera, a drag and the keys.
  const frameCam = H.camera.clone(), frameRay = new THREE.Raycaster(), pagePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let frameKey = '', frame = null;
  function frameAt(dist) {
    const key = `${dist.toFixed(1)}:${H.camera.aspect.toFixed(3)}`;
    if (key === frameKey) return frame;
    frameCam.copy(H.camera);
    frameCam.position.set(...polarCameraPos({ target: [0, 1.2, 0], azim: 0, pitchDeg: pitchFor(dist), dist, time: 0, drift: 0 }));
    frameCam.lookAt(0, 1.2, 0); frameCam.updateMatrixWorld();
    const on = (sx, sy) => { frameRay.setFromCamera({ x: sx, y: sy }, frameCam); return frameRay.ray.intersectPlane(pagePlane, new THREE.Vector3()); };
    const top = on(0, 1), bottom = on(1, -1);
    frame = { top: top ? top.z : -PAGE, bottom: bottom.z, half: bottom.x };
    frameKey = key;
    return frame;
  }
  function holdIn(dist) {
    const k = smoother(clamp((far(dist) - 0.25) / 0.75, 0, 1)), room = 58 * (1 - k), f = frameAt(dist);
    const side = Math.max(room, PAGE - f.half);
    cam.tx = clamp(cam.tx, -side, side);
    cam.tz = clamp(cam.tz, Math.min(2 - room, -PAGE - f.top), Math.max(2 + room, PAGE - f.bottom));
  }
  const reveal = () => world.reveal(cam.x, cam.z, reach(cam.dist));

  function wake() {
    lastInput = performance.now();
    if (resting) { resting = false; window.__papercraft?.resume(); }
  }

  // gliding to a place: a smooth move that rises a little on a long trip and comes down where it's going
  function glideTo(x, z, dist = Math.min(cam.tdist, DIST.start)) {
    cam.tx = x; cam.tz = z; cam.tdist = dist;
    if (still) { Object.assign(cam, { x, z, dist, glide: null }); wake(); return; }
    const from = { x: cam.x, z: cam.z, dist: cam.dist }, span = Math.hypot(x - from.x, z - from.z);
    cam.glide = { from, to: { x, z, dist }, t0: clock, dur: 0.9 + Math.min(1.7, span / 30), lift: Math.min(34, span * 0.45) };
    wake();
  }

  H.setCameraController((t, dt, ctx) => {
    clock = t;
    holdIn(cam.glide ? cam.glide.to.dist : cam.tdist);
    if (cam.glide) {
      const g = cam.glide, u = clamp((t - g.t0) / g.dur, 0, 1), e = smoother(u);
      cam.x = g.from.x + (g.to.x - g.from.x) * e;
      cam.z = g.from.z + (g.to.z - g.from.z) * e;
      cam.dist = clamp(g.from.dist + (g.to.dist - g.from.dist) * e + g.lift * Math.sin(Math.PI * u), DIST.min, DIST.max + 30);
      if (u >= 1) cam.glide = null;
    } else {
      const k = still ? 1 : 1 - Math.exp(-dt * 9);
      cam.x += (cam.tx - cam.x) * k; cam.z += (cam.tz - cam.z) * k; cam.dist += (cam.tdist - cam.dist) * k;
    }
    const pos = polarCameraPos({ target: [cam.x, 1.2, cam.z], azim: 0, pitchDeg: pitchFor(cam.dist), dist: cam.dist, time: t, drift: still ? 0 : 0.08 });
    ctx.target.set(cam.x, 1.2, cam.z);
    ctx.camera.position.set(pos[0], pos[1], pos[2]);
    ctx.camera.lookAt(ctx.target);
    if (!lastFit || Math.hypot(cam.x - lastFit[0], cam.z - lastFit[1]) > 2 || Math.abs(cam.dist - lastFit[2]) > 6) {
      lastFit = [cam.x, cam.z, cam.dist];
      ctx.fitShadow(ctx.lights, ctx.target);
    }
    ctx.setFocus(cam.x, 1.4, cam.z);
  });

  // what's near where you look rises as you come to it; left alone a minute, it rests (no drawing, no fan)
  let checkT = 0;
  H.onStep((t, dt) => {
    checkT -= dt;
    if (checkT > 0) return;
    checkT = 0.25;
    reveal();
    if (prefs.rest !== false && !resting && !world.busy() && !cam.glide && performance.now() - lastInput > 60000) {
      resting = true;
      window.__papercraft?.step(0);
    }
  });

  world.start();
  H.cue(0.05, reveal);
  addEventListener('resize', wake);
  onMessage = (message) => { if (message?.type === 'voidcompass-atlas-viewport') wake(); };

  // -- the sheet: what you clicked, read like the margin of a printed map --------------------------------------------
  const sheet = $('fs-sheet');
  function fact(label, value) {
    if (!value) return '';
    const row = document.createElement('div');
    row.className = 'fs-fact';
    const dt = document.createElement('dt'); dt.textContent = label;
    const dd = document.createElement('dd'); dd.textContent = value;
    row.append(dt, dd);
    return row;
  }
  function show(pick) {
    const facts = [], here = world.here, journey = snapshot.summary?.journey || {}, travels = world.travels;
    let kind = '', name = '', line = '';
    if (pick.kind === 'landmark') {
      const mark = marks.find((m) => m.id === pick.id);
      kind = mark.kind === 'nebula' ? 'Nebula' : mark.kind === 'black-hole' ? 'The heart of the galaxy' : 'Landmark';
      name = mark.name; line = mark.line;
      facts.push(fact('From you', world.fromYou(mark.coords)), fact('From Sol', mark.id === 'sol' ? '' : C.lyText(C.distance(C.SOL, mark.coords))),
        fact('System', mark.system || ''), fact('Region', world.regionName(mark.coords)));
      glideTo(mark.x, mark.z);
    } else if (pick.kind === 'you') {
      const nearest = here.pos ? C.nearest(here.pos)[0] : null;
      const jumps = Number(journey.jumps) || travels.jumps, jumped = Number(journey.distance_ly) || travels.jumped;
      const systems = Number(journey.systems) || travels.systems;
      kind = 'You are here'; name = here.system || 'Your ship';
      line = world.trail.length > 1 ? 'The thread behind your ship is every jump the journal remembers.' : 'Your journals hold no jumps yet: the thread starts with your first.';
      facts.push(fact('Region', world.regionName(here.pos)), fact('From Sol', here.pos ? C.lyText(C.distance(C.SOL, here.pos)) : ''),
        fact('Ship', [world.flying.name, world.flying.type].filter(Boolean).join(', ')),
        fact('Nearest landmark', nearest ? (nearest.ly < 1 ? `${nearest.name} (you're there)` : `${nearest.name}, ${C.lyText(nearest.ly)}`) : ''),
        fact('Jumped', jumps ? `${C.lyText(jumped)} in ${C.thousands(jumps)} jumps` : ''),
        fact('Systems visited', systems ? C.thousands(systems) : ''),
        fact('Regions visited', world.visited.size ? `${world.visited.size} of ${world.data.regions.names.length - 1}` : ''),
        fact('Farthest from Sol', travels.farthest ? `${travels.farthest.system}, ${C.lyText(travels.farthest.ly)}` : ''));
      glideTo(here.at[0], here.at[1]);
    } else if (pick.kind === 'home') {
      const home = world.home;
      kind = 'Home'; name = home?.system || 'Home'; line = 'The home system you set in Void Compass.';
      facts.push(fact('From you', world.fromYou(home?.pos)), fact('Region', world.regionName(home?.pos)));
      if (home?.at) glideTo(home.at[0], home.at[1]);
    } else if (pick.kind === 'destination' && world.plotted) {
      const plotted = world.plotted, piece = world.destination.piece;
      kind = 'Your plotted route'; name = plotted.end.system;
      line = `Pencilled from your ship: ${C.thousands(plotted.ahead.length)} stop${plotted.ahead.length === 1 ? '' : 's'} still ahead.`;
      facts.push(fact('From you', world.fromYou(plotted.end.pos)), fact('Region', world.regionName(plotted.end.pos)));
      glideTo(piece.x, piece.z);
    } else if (pick.kind === 'place' && C.validPos(pick.pos)) {
      // a system another page asked the Atlas to show
      const [x, z] = world.standClear(C.toPage(pick.pos));
      kind = 'Star system'; name = pick.name || 'A point in space';
      facts.push(fact('From you', world.fromYou(pick.pos)), fact('From Sol', C.lyText(C.distance(C.SOL, pick.pos))), fact('Region', world.regionName(pick.pos)));
      glideTo(x, z);
    } else return;
    $('fs-sheet-kind').textContent = kind;
    $('fs-sheet-name').textContent = name;
    $('fs-sheet-line').textContent = line;
    $('fs-sheet-facts').replaceChildren(...facts.filter(Boolean));
    sheet.hidden = false;
    requestAnimationFrame(() => sheet.classList.add('open'));
  }
  function hideSheet() { sheet.classList.remove('open'); setTimeout(() => { if (!sheet.classList.contains('open')) sheet.hidden = true; }, still ? 0 : 380); }
  $('fs-sheet-close').addEventListener('click', hideSheet);

  // -- the places you can go straight to: index tabs down the chart's left edge -----------------------------------------
  const nav = $('fs-places');
  function tags() {
    const list = world.here.pos ? [{ label: 'Your ship', pick: { kind: 'you' } }] : [];
    for (const id of ['sol', 'colonia', 'sag-a', 'beagle-point']) list.push({ label: marks.find((m) => m.id === id).name, pick: { kind: 'landmark', id } });
    if (world.home?.pos) list.push({ label: 'Home', pick: { kind: 'home' } });
    if (world.plotted) list.push({ label: 'Destination', pick: { kind: 'destination' } });
    nav.replaceChildren(...list.map(({ label, pick }) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'fs-tag'; button.textContent = label; button.dataset.kind = pick.kind;
      button.addEventListener('click', () => { wake(); show(pick); });
      return button;
    }));
    nav.hidden = false;
  }
  tags();

  // -- what changes it: your jumps, your route, your ship ------------------------------------------------------------------
  world.on('arrive', ({ first, from, to }) => {
    wake();
    if (first) { tags(); glideTo(to[0], to[1]); return; }
    // follow it only if you were looking at it
    if (Math.hypot(cam.tx - from[0], cam.tz - from[1]) < reach(cam.tdist) * 0.45) glideTo(to[0], to[1]);
  });
  let lastEnd = world.plotted?.end.system ?? null;
  world.on('route', (plotted) => {
    wake();
    const end = plotted?.end.system ?? null;
    if (end !== lastEnd) { lastEnd = end; tags(); }
  });
  world.on('reveal', () => { wake(); reveal(); });
  world.on('ship', wake);

  let lastFocus = snapshot.focus_request?.id ?? null, seenRecorder = snapshot.recorder_request?.seq ?? null;
  function apply(next) {
    const before = snapshot;
    snapshot = next;
    // another commander, or home moved: the chart is printed again
    if ((next.profile?.id || '') !== (before.profile?.id || '') || keyOf(homeOf(next)) !== keyOf(homeOf(before))) {
      window.location.reload();
      return;
    }
    const request = next.recorder_request;
    if (fresh(request) && request.seq !== seenRecorder) {
      seenRecorder = request.seq;
      switchStyle('standard');
      return;
    }
    const current = next.current || {};
    if (C.validPos(current.position)) {
      const route = next.route || [], last = route[route.length - 1];
      const same = last && String(last.system || '') === String(current.system || '');
      world.arrive({ system: current.system, pos: current.position, ly: same ? last.jump_dist : null, at: same ? last.timestamp : '' });
    }
    if (keyOf(plannedRows(next)) !== keyOf(plannedRows(before))) world.setRoute(plannedRows(next));
    if (keyOf(next.ship) !== keyOf(before.ship)) world.setShip(next.ship);
    const focus = next.focus_request;
    if (focus && focus.id !== lastFocus) {
      lastFocus = focus.id;
      if (C.validPos(focus.position)) { wake(); show({ kind: 'place', name: focus.system, pos: focus.position }); }
    }
  }
  // each change Python publishes, one at a time (a burst of them comes down to the latest)
  let reading = false, again = false;
  async function refresh() {
    if (reading) { again = true; return; }
    reading = true;
    try {
      do {
        again = false;
        apply(await fetchSnapshot());
      } while (again);
    } catch (error) {
      console.warn('The chart missed a change:', error);
    } finally {
      reading = false;
    }
  }
  new EventSource(api('/api/events')).addEventListener('revision', refresh);

  // -- your hands on the chart: drag it, lean in, click what's on it ------------------------------------------------------
  const canvas = H.renderer.domElement;
  const ndc = (event) => { const r = canvas.getBoundingClientRect(); return [((event.clientX - r.left) / r.width) * 2 - 1, -(((event.clientY - r.top) / r.height) * 2 - 1)]; };
  const ray = new THREE.Raycaster();
  function pickAt(event) {
    const [sx, sy] = ndc(event);
    ray.setFromCamera({ x: sx, y: sy }, H.camera);
    for (const hit of ray.intersectObjects(pickables.filter((g) => g.visible), true)) {
      for (let o = hit.object; o; o = o.parent) if (o.userData?.pick) return o.userData.pick;
    }
    return null;
  }
  let drag = null;
  canvas.addEventListener('pointerdown', (event) => {
    wake(); hint();
    const [sx, sy] = ndc(event);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, ground: H.groundAt(sx, sy) };
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) {
      canvas.style.cursor = pickAt(event) ? 'pointer' : 'grab';
      return;
    }
    drag.moved += Math.abs(event.movementX) + Math.abs(event.movementY);
    if (drag.moved < 4 || !drag.ground) return;
    wake();
    const [sx, sy] = ndc(event), now = H.groundAt(sx, sy);
    if (!now) return;
    cam.glide = null;
    cam.tx += drag.ground.x - now.x; cam.tz += drag.ground.z - now.z;
    holdIn(cam.tdist);
    cam.x = cam.tx; cam.z = cam.tz;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!drag) return;
    const click = drag.moved < 4;
    drag = null;
    canvas.style.cursor = 'grab';
    if (click) { const pick = pickAt(event); if (pick) show(pick); }
  });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault(); wake(); hint();
    cam.glide = null;
    cam.tdist = clamp(cam.tdist * Math.exp(event.deltaY * 0.0011), DIST.min, DIST.max);
  }, { passive: false });
  addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.metaKey || event.ctrlKey || event.altKey) return;
    const step = cam.tdist * 0.08, moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) { cam.glide = null; cam.tx += moves[event.key][0]; cam.tz += moves[event.key][1]; holdIn(cam.tdist); }
    else if (event.key === '+' || event.key === '=') cam.tdist = clamp(cam.tdist * 0.85, DIST.min, DIST.max);
    else if (event.key === '-') cam.tdist = clamp(cam.tdist / 0.85, DIST.min, DIST.max);
    else if (event.key === 'Escape') { hideSheet(); $('fs-options').hidden = true; $('fs-options-toggle').setAttribute('aria-expanded', 'false'); }
    else return;
    wake(); hint();
  });
  $('fs-zoom-in').addEventListener('click', () => { wake(); cam.glide = null; cam.tdist = clamp(cam.tdist * 0.82, DIST.min, DIST.max); });
  $('fs-zoom-out').addEventListener('click', () => { wake(); cam.glide = null; cam.tdist = clamp(cam.tdist / 0.82, DIST.min, DIST.max); });
  const foldButton = $('fs-fold');
  foldButton.addEventListener('click', () => {
    wake();
    world.fold(!world.folded);
    foldButton.textContent = world.folded ? 'Unfold' : 'Fold';
    foldButton.setAttribute('aria-pressed', String(world.folded));
    if (!world.folded) reveal();
  });

  // -- its options, kept with the Atlas's view (detail and the thread print the chart again) ------------------------------
  const options = $('fs-options'), toggle = $('fs-options-toggle');
  $('fs-detail').value = DETAIL[prefs.detail] ? prefs.detail : 'Balanced';
  $('fs-thread').checked = prefs.thread !== false;
  $('fs-sounds').checked = prefs.sounds !== false;
  $('fs-rest').checked = prefs.rest !== false;
  toggle.addEventListener('click', () => {
    options.hidden = !options.hidden;
    toggle.setAttribute('aria-expanded', String(!options.hidden));
  });
  options.addEventListener('change', async () => {
    const next = { detail: $('fs-detail').value, thread: $('fs-thread').checked, sounds: $('fs-sounds').checked, rest: $('fs-rest').checked };
    const reprint = next.detail !== prefs.detail || next.thread !== (prefs.thread !== false);
    Object.assign(prefs, next);
    world.sounds = next.sounds;
    wake();
    await command({ action: 'set_paper', paper: next });
    if (reprint) window.location.reload();
  });
  $('fs-tools').hidden = false;
  let hinted = false;
  function hint() { if (hinted) return; hinted = true; $('fs-hint').classList.add('gone'); }

  $('fs-loading').classList.add('done');
  setTimeout(() => $('fs-loading')?.remove(), still ? 0 : 700);
  window.paperAtlas = { world, cam, show, prefs, snapshot: () => snapshot };
}

build().catch((error) => {
  console.error('The chart could not be unfolded:', error);
  cannot(`The chart couldn’t be unfolded: ${error?.message || error}`);
});
