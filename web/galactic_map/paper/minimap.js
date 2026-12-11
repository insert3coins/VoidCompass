// The Galaxy Minimap in the Galactic Atlas's Paper style: the Atlas's paper chart (world.js), small and square over the
// game, with the minimap's strip under it on a slip of paper. Its model is the minimap's own (this session's trail,
// where you are, the route and the trip ahead, home, the ship you fly, the view); web/galaxy_minimap/app.js hands it
// each one. It draws only while something moves (a jump, a route, a new view, your ship) and rests the rest of the
// time, so it costs the game nothing while you fly.
import { polarCameraPos } from './papercraft/paper-motion.js';
import { createWorld, webglWorks, DETAIL, clamp, smoother } from './world.js';

const C = self.StarChart;
const NEAR = 30, FAR = 212;             // how far the camera stands: close round you, and back for the whole chart
const VIEWS = { route: 'Your route', local: 'Around you', galaxy: 'Whole galaxy' };

const at = (xz) => (Array.isArray(xz) && xz.length >= 2 ? [Number(xz[0]), 0, Number(xz[1])] : null);
const rows = (points) => (points || []).map((xz) => ({ pos: at(xz) })).filter((row) => C.validPos(row.pos));
const hereOf = (model) => (model.here ? { system: String(model.here.system || ''), pos: [Number(model.here.x), 0, Number(model.here.z)] } : null);
const homeOf = (model) => (model.home?.custom ? { system: String(model.home.name || 'Home'), pos: [Number(model.home.x), 0, Number(model.home.z)] } : null);
const keyOf = (value) => JSON.stringify(value ?? null);
// a moment for the page's other work (its overlay host hears from it) between the seconds of building
const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Every shader the first frame needs, compiled by the GPU's process while the page goes on: the chart's, for the
 *  lens's scene target (a shader is made for the target it draws to), then the lens's own passes. */
async function compileAway(renderer, H, post) {
  const jobs = [];
  const compile = (scene, camera, target) => {
    renderer.setRenderTarget(target);
    try { jobs.push(renderer.compileAsync(scene, camera)); } finally { renderer.setRenderTarget(null); }
  };
  try {
    compile(H.scene, H.camera, post?.rtScene ?? null);
    if (post?.quad) {
      const was = post.quad.material;
      for (const [material, target] of [[post.dof, post.rtDof], [post.grade, null]]) {
        if (!material) continue;
        post.quad.material = material;
        compile(post.quad, post.quadCam, target ?? null);
      }
      post.quad.material = was;
    }
  } catch (_error) { /* the first frame compiles whatever is left, as before */ }
  await Promise.allSettled(jobs);
}

/** The paper minimap, built over the page (null when this PC offers no WebGL 2): update(model) with each model,
 *  strip(model, elements) for the strip's words, sleep() and wake() as the style changes. Building it is a few
 *  seconds' work, done in steps: printing the chart, then its shaders compiled away from the page, then its first frame. */
export async function createPaperMinimap({ regions, model, still = false }) {
  if (!webglWorks()) return null;
  // small and still: fewer stars, prints as fine as its size needs (the kit's are made for a frame 1080 pixels high),
  // a coarser chart, no drifting dust (it would keep it drawing every frame), and never a sound over the game
  const print = clamp((Math.min(innerWidth, innerHeight) * devicePixelRatio) / 560, 0.5, 1);
  const world = createWorld({ regions, trail: rows(model.trail), here: hereOf(model), home: homeOf(model), commander: '',
    route: rows(model.route?.points), trip: rows(model.trip?.points), ship: model.ship || null },
  { detail: DETAIL.Light, view: { dist: NEAR, pitch: 54 }, aspect: 1, life: false, ground: 13, print, printed: false, sounds: false, still });
  await breathe();
  const { H } = world;
  const canvas = H.renderer.domElement;
  canvas.classList.add('paper-minimap');
  let clock = 0, lastFit = null, resting = false, restAt = 0, view = model.options?.view || 'route', asleep = false;
  const cam = { x: world.here.at[0], z: world.here.at[1], dist: NEAR, glide: null };

  // where each view looks: the whole chart; round you; you, this session's trail and where your route or trip ends
  function frameFor(name) {
    const here = world.here;
    if (name === 'galaxy' || !here.pos) return { x: 0, z: 1, dist: FAR };
    if (name === 'local') return { x: here.at[0], z: here.at[1], dist: NEAR };
    const points = [here.at, ...world.trail.map((point) => C.toPage(point.pos))];
    if (world.plotted) points.push([world.destination.piece.x, world.destination.piece.z]);
    if (world.trip) points.push(C.toPage(world.trip.end.pos));
    const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    return { x: (x0 + x1) / 2, z: (z0 + z1) / 2 + 1, dist: clamp(Math.max(x1 - x0, z1 - z0) * 2.2 + 30, 40, FAR) };
  }
  const pitchFor = (dist) => 54 + 14 * clamp((dist - NEAR) / (FAR - NEAR), 0, 1);
  const reach = (dist) => dist * 0.8;

  // drawing only while something moves: woken by a change, it rests again a few seconds after the last
  function wake(seconds = 3.5) {
    restAt = Math.max(restAt, performance.now() + seconds * 1000);
    if (resting && !asleep) { resting = false; window.__papercraft?.resume(); }
  }
  function look(name) {
    const to = frameFor(name);
    if (still) { Object.assign(cam, to, { glide: null }); wake(); return; }
    const from = { x: cam.x, z: cam.z, dist: cam.dist }, span = Math.hypot(to.x - from.x, to.z - from.z);
    cam.glide = { from, to, t0: clock, dur: 1.1 + Math.min(1.4, span / 40 + Math.abs(to.dist - from.dist) / 160) };
    wake(cam.glide.dur + 3);
  }

  H.setCameraController((t, dt, ctx) => {
    clock = t;
    if (cam.glide) {
      const g = cam.glide, u = clamp((t - g.t0) / g.dur, 0, 1), e = smoother(u);
      cam.x = g.from.x + (g.to.x - g.from.x) * e;
      cam.z = g.from.z + (g.to.z - g.from.z) * e;
      cam.dist = g.from.dist + (g.to.dist - g.from.dist) * e;
      if (u >= 1) cam.glide = null;
    }
    const pos = polarCameraPos({ target: [cam.x, 1.2, cam.z], azim: 0, pitchDeg: pitchFor(cam.dist), dist: cam.dist, time: t, drift: 0 });
    ctx.target.set(cam.x, 1.2, cam.z);
    ctx.camera.position.set(pos[0], pos[1], pos[2]);
    ctx.camera.lookAt(ctx.target);
    if (!lastFit || Math.hypot(cam.x - lastFit[0], cam.z - lastFit[1]) > 2 || Math.abs(cam.dist - lastFit[2]) > 6) {
      lastFit = [cam.x, cam.z, cam.dist];
      ctx.fitShadow(ctx.lights, ctx.target);
    }
    ctx.setFocus(cam.x, 1.4, cam.z);
  });

  let checkT = 0;
  H.onStep((t, dt) => {
    checkT -= dt;
    if (checkT > 0) return;
    checkT = 0.25;
    world.reveal(cam.x, cam.z, reach(cam.dist));
    if (!resting && !cam.glide && !world.busy() && performance.now() > restAt) {
      resting = true;
      window.__papercraft?.step(0);
    }
  });

  // with your route and trip (the route view frames them); its first frame waits for its shaders, compiled away from the
  // page (on its own, that frame held the page for seconds: long enough, beside the game, for the overlay host to reload it)
  const { renderer } = H, setLoop = renderer.setAnimationLoop.bind(renderer);
  let loop = null;
  renderer.setAnimationLoop = (fn) => { loop = fn; };
  try { world.start(); } finally { renderer.setAnimationLoop = setLoop; }
  Object.assign(cam, frameFor(view));
  H.cue(0.05, () => world.reveal(cam.x, cam.z, reach(cam.dist)));
  wake(4);
  world.on('arrive', () => look(view));
  world.on('route', () => (view === 'route' ? look(view) : wake()));
  world.on('trip', () => (view === 'route' ? look(view) : wake()));
  world.on('home', () => wake());
  world.on('reveal', () => { world.reveal(cam.x, cam.z, reach(cam.dist)); wake(); });
  world.on('ship', () => wake(1.5));
  addEventListener('resize', () => wake(1.5));
  await compileAway(renderer, H, window.__papercraft?.post);
  setLoop(loop);

  let shown = model;
  return {
    world, cam,
    /** A new model: what changed in it moves the chart. */
    update(next) {
      const before = shown;
      shown = next;
      const here = hereOf(next);
      if (here) world.arrive({ system: here.system, pos: here.pos });
      const newTrail = keyOf(next.trail) !== keyOf(before.trail);
      if (newTrail) world.setTrail(rows(next.trail));
      if (keyOf(next.route?.points) !== keyOf(before.route?.points)) world.setRoute(rows(next.route?.points));
      if (keyOf(next.trip?.points) !== keyOf(before.trip?.points)) world.setTrip(rows(next.trip?.points));
      if (keyOf(homeOf(next)) !== keyOf(homeOf(before))) world.setHome(homeOf(next));
      if (keyOf(next.ship) !== keyOf(before.ship)) world.setShip(next.ship);
      const wanted = next.options?.view || 'route';
      if (wanted !== view || (newTrail && view === 'route')) { view = wanted; look(view); }
    },
    /** The strip under the chart, on paper: the region, the view, how far from home (or Sol), and the trip, the route,
     *  this session's jumps or the regions you've seen. No system names but home's (the Nav HUD has them). */
    strip(next, { region, mode, facts, root }) {
      const here = next.here;
      region.textContent = here?.region || (here ? 'Deep space' : 'Awaiting your position');
      mode.textContent = VIEWS[here ? next.options?.view : 'galaxy'] || VIEWS.route;   // until it knows where you are, the whole galaxy
      const bold = (text) => { const b = document.createElement('b'); b.textContent = text; return b; };
      const words = (text) => document.createTextNode(text);
      const parts = [];
      if (here) {
        const home = next.home?.custom ? String(next.home.name || 'home') : 'Sol';
        parts.push([bold(C.lyText(Number(here.from_home ?? here.from_sol) || 0) || '0 ly'), words(` from ${home}`)]);
      }
      const ahead = next.trip?.distance != null ? ['mm-trip', next.trip] : next.route?.distance != null ? ['mm-route', next.route] : null;
      if (ahead) {
        const span = document.createElement('span'), jumps = Number(ahead[1].jumps) || 0;
        span.className = ahead[0];
        span.textContent = `▸ ${C.lyText(Number(ahead[1].distance))}${jumps ? ` · ${C.thousands(jumps)} jump${jumps === 1 ? '' : 's'}` : ''}`;
        parts.push([span]);
      } else if (Number(next.session_jumps) > 0) {
        parts.push([bold(C.thousands(next.session_jumps)), words(` jump${Number(next.session_jumps) === 1 ? '' : 's'} this session`)]);
      } else if (Number(next.regions_visited) > 0) {
        parts.push([bold(C.thousands(next.regions_visited)), words(` of ${C.thousands(next.regions_total || 42)} regions`)]);
      }
      const nodes = [];
      parts.forEach((part, i) => { if (i) nodes.push(words(' · ')); nodes.push(...part); });
      facts.replaceChildren(...nodes);
      root.setAttribute('aria-label', here ? `Galaxy minimap: ${here.system || ''}, ${here.region || 'deep space'}` : 'Galaxy minimap');
    },
    /** The Standard style again: hidden, and not drawing. */
    sleep() {
      if (asleep) return;
      asleep = true;
      canvas.style.display = 'none';
      resting = true;
      window.__papercraft?.step(0);
    },
    /** Paper again: shown, and drawn as it is now. */
    wake() {
      if (!asleep) return;
      asleep = false;
      canvas.style.display = '';
      Object.assign(cam, frameFor(view), { glide: null });
      wake(2);
    },
  };
}
