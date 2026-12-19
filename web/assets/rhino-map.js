// The Rhino Map (6.0.1): the ground round you as a hologram (navigation_hud/ground.js, drawn by the HUD's own engine), the names
// on it, how much of it shows, and the line under it. The overlay is the whole of it; the deck's Rhino page has the ground and its
// names only (`free`), holding still on your rigs or the whole site, to drag, zoom and pick from. `corner`: how much of the top
// right is the page's own buttons, where no name goes. `onDraw`: called as it counts, for a page to count with it.
import {NavigationScene} from '../navigation_hud/scene.js';
import {THREE, Ships, Stage, STAGES} from '../navigation_hud/scene-three.js';
import {SIDE, shotOf} from '../navigation_hud/ground.js';
import {esc, num, known, clock, metres, credits} from './holo/words.js';
import {groundOf, oreTint} from './holo/ground-words.js';

const FREE = {x: 50, t: 76, b: 34}, TICK_MS = 500, REST_MS = 240000, LATE_MS = 1500, SOON_MS = 50, NEAR_M = 320, SITE_M = 8000, CIRCLE = Array.from({length: 16}, (_, i) => [Math.sin(i / 8 * Math.PI), Math.cos(i / 8 * Math.PI)]);
const svg = (inside) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8">${inside}</svg>`;
const ICONS = {yes: svg('<circle cx="10" cy="10" r="8"/><path d="M6.4 10.4l2.5 2.5 4.8-5.2"/>'), wait: svg('<circle cx="10" cy="10" r="8"/><path d="M10 5.6V10l3 2"/>'), no: svg('<path d="M10 2.6l8 14.2H2z"/><path d="M10 8v4.4M10 14.4v.4"/>')};
const arrow = (turn) => `<svg viewBox="0 0 20 20" fill="currentColor"><path transform="rotate(${Math.round(turn)} 10 10)" d="M10 1.5l6.6 16L10 13.8 3.4 17.5z"/></svg>`;
const far = (m) => metres(m).join(' '), round = (m) => m < 1000 ? `${m} m` : `${Number((m / 1000).toFixed(2))} km`, apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// An overlay's window takes no styles from a page's markup: they're written as data-css, and put on here.
const dress = (host, html) => { host.innerHTML = html; for (const e of host.querySelectorAll('[data-css]')) e.style.cssText = e.dataset.css; };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), meet = (a, b) => b[0] < a[0] + a[2] && a[0] < b[0] + b[2] && b[1] < a[1] + a[3] && a[1] < b[1] + b[3];

export class RhinoMap {
  constructor(host, {view = 'tilted', free = false, onPick = null} = {}) {
    Object.assign(this, {host, view, free, onPick, mode: 'full', calm: false, energy: 1, scale: 1, seen: true, kept: true, palette: {}, told: null, data: null, scene: null, warm: false, fresh: null, chosen: null, zoom: 1, pan: null, site: null, held: null, range: null, drawn: '', widths: new Map(), spots: []});
    host.classList.add('rm'); if (free) host.dataset.free = 'true';
    host.innerHTML = free ? '<section class="rm-map"><canvas></canvas><div class="rm-names"></div></section>' : `<section class="rm-map" data-window-shape><canvas></canvas><svg class="rm-cut" viewBox="0 0 22 22"><path d="M1 21V15L15 1H21"/></svg><i class="rm-tick"></i><div class="rm-names"></div><div class="rm-reach"></div>
      <div class="rm-top"><div class="rm-state"><i></i><b>Rhino map</b></div><div class="rm-where"><b></b><span></span></div></div></section><section class="rm-call" data-window-shape><i></i><strong></strong><span></span></section><section class="rm-foot" data-window-shape></section>`;
    host.querySelector('canvas').setAttribute('aria-hidden', 'true'); this.sheet = host.querySelector('.rm-map'); this.names = host.querySelector('.rm-names'); this.lens = new THREE.PerspectiveCamera(); if (free) this.hands();
    this.room = new ResizeObserver(() => this.draw()); this.room.observe(this.sheet);
  }
  get canvas() { return this.host.querySelector('canvas'); }
  // `face` is the overlay's typeface; on the deck the page's own stays.
  wear(palette, face = null) { this.palette = {...palette}; for (const [name, value] of Object.entries(palette)) if (value) this.host.style.setProperty(`--${name}`, value); if (face) this.host.dataset.face = face; this.measure(); this.draw(); }
  measure() { this.widths.clear(); this.drawn = ''; }
  set(options = {}) { if (options.view && options.view !== this.view) this.site = this.held = null; for (const key of ['view', 'mode', 'calm', 'energy', 'scale']) if (options[key] !== undefined) this[key] = options[key]; this.draw(); }
  // The app's own model; which way is up when it isn't the model's to say. `lost`: the app's gone quiet.
  show(model, {ship = '', up = '', lost = false} = {}) { this.told = {model: model || {}, ship: String(ship || model?.ship_symbol || '').toLowerCase(), up, lost}; this.draw(); }
  // `soon`: out of sight, but wanted before long.
  see(on, soon = false) {
    const kept = on || soon; if (kept !== this.kept) { this.kept = kept; clearTimeout(this.resting); if (!kept) this.resting = setTimeout(() => this.rest(), REST_MS); }
    if (on === this.seen) return; this.seen = on; if (on) { this.fresh = this.scene?.frames ?? 0; this.draw(); return; } clearTimeout(this.beat); if (this.last) this.scene?.update({...this.last, visible: false});
  }
  // Out of sight a while: its graphics go, and come back with it.
  rest() { if (this.kept || !this.scene) return; this.scene.dispose(); this.scene = null; this.warm = false; this.sheet.classList.remove('rm-in'); const old = this.canvas; old.replaceWith(old.cloneNode()); }
  dispose() { this.gone = true; for (const one of [this.beat, this.early, this.wait, this.resting]) clearTimeout(one); this.room.disconnect(); this.scene?.dispose(); this.scene = null; this.host.replaceChildren(); }

  draw() {
    // (Off the page for a moment it has no size: fitted to that, it would come back at another zoom.)
    clearTimeout(this.beat); if (!this.told || !this.seen || this.gone || !this.sheet.clientWidth) return; const {model, ship, up, lost} = this.told;
    const d = this.data = groundOf(model, {up}); if (lost) d.says = {icon: 'no', mood: 'stop', words: 'No word from the app', note: 'These readings are old', go: null};
    if (this.fresh !== null && this.scene?.frames > this.fresh) this.fresh = null;
    Object.assign(d, {view: this.view, wide: this.free, across: this.sheet.clientWidth || 360, calm: this.calm || this.mode !== 'full', fresh: this.fresh !== null, picked: this.picked()}); this.free ? this.hold(d) : this.reach(d);
    // What it says doesn't wait for the picture.
    if (!this.free) this.words(d); const late = this.late(ship), last = this.input(d, ship);
    if (late && performance.now() - this.since < LATE_MS) this.beat = setTimeout(() => this.draw(), 90);
    else if (this.warm) { this.last = last; this.scene.update(last); if (this.scene.renderer === 'unavailable') this.plain(); if (d.rigs.length || late) this.beat = setTimeout(() => this.draw(), TICK_MS); }
    else { this.start(last); if (d.rigs.length) this.beat = setTimeout(() => this.draw(), TICK_MS); }
    this.onDraw?.();
  }
  // Your ship's drawing may still be on its way: it's waited for a moment, so a stand-in doesn't flash up first.
  late(ship) { const late = Boolean(ship) && !Ships.ship(ship) && Ships.coming(ship); this.since = late ? this.since || performance.now() : 0; return late; }
  // With the HUD's hologram off, or with Still, the map's drawn as each reading comes and stands still between them.
  input(d, ship) { return {stage: 'ground', shipKey: ship, data: d, form: [this.view, d.vehicle, d.ground, Boolean(Ships.ship(ship))].join('|'), palette: {...this.palette, hud: this.palette.accent, state: this.palette.accent}, mode: this.mode === 'full' ? 'full' : 'still', reduced: this.calm, energy: this.energy, textScale: this.scale, visible: true}; }
  // Starts its 3D: a second's work, and more with the game running. The words are given a moment to get onto the screen, the ground is
  // built and its programs compiled in the background, and it's drawn when they're done.
  start(last) {
    if (this.scene || this.early) return;
    this.early = setTimeout(() => {
      this.early = 0; if (this.gone || this.scene) return; const scene = this.scene = new NavigationScene({deck: this.canvas}); scene.drawn = () => this.name();
      scene.prepare(last).then(() => { if (scene !== this.scene) return; this.warm = true; if (!this.seen) { scene.update({...last, visible: false}); return; } this.sheet.classList.toggle('rm-in', !this.calm); this.draw(); });
    }, SOON_MS);
  }
  // Ahead of time, while it's out of sight: `model` is as much of the app's as says what'll be on it.
  prepare(model) {
    clearTimeout(this.wait); if (this.scene || this.early || this.seen || this.gone || !this.sheet.clientWidth) return; const ship = String(model?.ship_symbol || '').toLowerCase();
    if (this.late(ship) && performance.now() - this.since < LATE_MS) { this.wait = setTimeout(() => this.prepare(model), 90); return; }
    this.start(this.input(Object.assign(groundOf(model), {view: this.view, wide: this.free, across: this.sheet.clientWidth, calm: true, half: 150}), ship));
  }
  // No 3D on this PC: what's where is still worked out, so its names, numbers and distances stand on a bare map.
  plain() { const {form, palette, data} = this.last; if (this.bare?.form !== form) { const state = {key: 'ground', shipKey: this.last.shipKey, data: {...data, calm: true}, c: palette.state, d: {}, clock: 0}, stage = new Stage(state, palette, null); STAGES.ground(stage); this.bare = {form, stage, state}; } Object.assign(this.bare.state, {data: {...data, calm: true}}); this.bare.stage.update(this.bare.state); this.bare.stage.root.updateMatrixWorld(true); this.name(); }

  // ---- How much of it shows ------------------------------------------------------------------------------------------------------
  aim() { const W = this.sheet.clientWidth || 360, H = this.sheet.clientHeight || 336, key = `${W}|${H}|${this.view}`; if (key === this.aimed) return [W, H]; this.aimed = key; this.held = null; const shot = shotOf(this.view), half = THREE.MathUtils.degToRad(shot.fov / 2), at = V3(...shot.at), cam = this.lens; Object.assign(cam, {fov: shot.fov, aspect: W / H, near: .1, far: 200}); cam.updateProjectionMatrix(); cam.position.copy(at).addScaledVector(V3(...shot.from).normalize(), Math.max(shot.height / 2 / Math.tan(half), shot.width / 2 / (Math.tan(half) * W / H))); cam.lookAt(at); cam.updateMatrixWorld(); return [W, H]; }
  // The closest zoom with these places in the picture, `middle` in the middle of it. It holds still until it has to change.
  fit(places, middle, d, {most = 9000, fresh = false} = {}) {
    const [W, H] = this.aim(), a = d.up === 'north' ? 0 : (d.you?.heading || 0) * Math.PI / 180, c = Math.cos(a), n = Math.sin(a), v = V3(), room = this.free ? FREE : W < 300 ? {x: 30, t: 52, b: 22} : {x: 34, t: this.view === 'above' ? 78 : 84, b: 26};
    const spots = places.map((p) => { const x = p[0] - middle[0], y = p[1] - middle[1]; return [x * c - y * n, x * n + y * c]; });
    const holds = (half) => spots.every(([x, y]) => { v.set(x / half * SIDE, 0, -y / half * SIDE).project(this.lens); const px = (v.x + 1) / 2 * W, py = (1 - v.y) / 2 * H; return v.z < 1 && px > room.x && px < W - room.x && py > room.t && py < H - room.b; });
    let lo = Math.log(110), hi = Math.log(Math.max(120, most)); if (holds(110)) hi = lo; else for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (holds(Math.exp(mid))) hi = mid; else lo = mid; }
    const need = Math.exp(hi); if (fresh || !this.held || need > this.held || need < this.held * .68) this.held = Math.min(most, need > 111 ? need * 1.07 : need); return this.held;
  }
  // The overlay follows you, and shows what you're doing: your rigs, where you're going, a deposit's edge, your ship when she's near.
  // Surveying, the survey has the middle of the map and you move about in it. Or it's the range you've picked.
  reach(d) {
    const you = d.you?.at || [0, 0], {survey: v, says: {go}, rigs} = d; if (d.range_m) { this.held = null; d.half = d.range_m; return; }
    const out = v?.at ? apart(v.at, you) : 0, wide = !v?.at || rigs.length || d.tracing ? 0 : !v.edge ? Math.max(60, out) : go?.kind === 'sweep' && out < v.radius_m * 1.35 ? v.radius_m : 0, fresh = Boolean(wide) !== this.wide; this.wide = Boolean(wide);
    if (wide) { d.look = v.at; d.half = this.fit([you, ...CIRCLE.map(([x, y]) => [v.at[0] + x * wide, v.at[1] + y * wide])], v.at, d, {most: 20000, fresh}); return; }
    const places = [...rigs.map((rig) => rig.at), ...(d.plan || []).filter((pin) => pin.n).map((pin) => pin.at), ...(d.tracing || [])]; if (go) places.push(go.at); if (d.shows_spot) places.push(d.next_spot.at); if (d.ship?.at && apart(d.ship.at, you) < NEAR_M) places.push(d.ship.at);
    if (!rigs.length) for (const ore of (d.deposits || []).filter((x) => !x.depleted).slice(0, 8)) if (ore.distance < 3000) places.push(ore.at); d.half = this.fit(places, you, d, {fresh});
  }
  // The deck's page holds still while you move about in it, until something's added or you drive off it. With rigs out it's on
  // them and where the line sends you (a location's kilometres across, and they'd be one blob on it), else on the whole site;
  // `whole` is for the whole of it with rigs out too.
  hold(d) {
    const you = d.you?.at || [0, 0], v = d.survey, go = d.says?.go, close = this.close = Boolean(d.rigs.length && !this.whole), ring = (at, r) => CIRCLE.map(([x, y]) => [at[0] + x * r, at[1] + y * r]), within = (at, m, of) => of.some((one) => apart(one, at) < m);
    const things = [...(close ? [] : d.deposits || []), ...d.rigs, ...(d.plan || []).filter((pin) => pin.n)].map((one) => one.at).concat(close ? [] : d.traced?.outline || []).filter((at) => apart(at, you) < SITE_M), to = close && go && apart(go.at, you) < SITE_M ? go.at : null;
    if (to) things.push(to); if (d.ship?.at && within(d.ship.at, close ? NEAR_M : 800, close ? [...things, you] : [you])) things.push(d.ship.at);
    // With only its middle marked it's a location's worth of ground: driving out to its edge doesn't move the map.
    if (!close && v?.at) things.push(...ring(v.at, v.edge ? v.radius_m : 2000));
    const key = [close, (d.deposits || []).length, d.rigs.length, (d.plan || []).length, v ? Boolean(v.edge) : '', this.sheet.clientWidth, this.sheet.clientHeight, this.view, d.up, d.body].join('|'), a = d.up === 'north' ? 0 : (d.you?.heading || 0) * Math.PI / 180, s = Math.sin(a), c = Math.cos(a), [W, H] = this.aim(), p = V3();
    const look = ({at, low}) => [at[0] - s * low, at[1] - c * low], flat = (one, from, half) => { const x = one[0] - from[0], y = one[1] - from[1]; p.set((x * c - y * s) / half * SIDE, 0, -(x * s + y * c) / half * SIDE).project(this.lens); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; }, gone = (at) => { const [x, y] = flat(at, look(this.site), this.site.half); return x < 12 || x > W - 12 || y < 16 || y > H - 12; };
    const same = this.site?.key === key, off = same && gone(you);
    if (!same || off || to && gone(to)) {
      // All of it, whichever way you turn, with as much room over it as under: tilted, what's near takes up more. Driving off it
      // leaves you room ahead, so it isn't done again a few metres on.
      const all = [...things, you, ...(off ? [you.map((one, i) => one + (one - this.site.at[i]) * .6)] : [])], xs = all.map((one) => one[0]), ys = all.map((one) => one[1]), at = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], places = d.up === 'north' ? all : ring(at, Math.max(...all.map((one) => apart(one, at)))), site = this.site = {key, at, half: 1200, low: 0};
      for (let i = 0; things.length && i < 6; i++) { site.half = this.fit(places, look(site), d, {most: 50000, fresh: true}); const tops = places.map((one) => flat(one, look(site), site.half)[1]), from = flat([0, 0], [0, 0], 1)[1], step = flat([-s, -c], [0, 0], 20)[1] - from; site.low += ((Math.min(...tops) - FREE.t) - (H - FREE.b - Math.max(...tops))) / 2 / step * site.half / 20; }
    }
    d.look = this.pan || look(this.site); d.half = clamp(this.site.half * this.zoom, 60, 50000);
  }
  get state() { return {half: this.data?.half, centre: this.data?.look || this.data?.you?.at, zoomed: this.zoom !== 1, panned: Boolean(this.pan), whole: !this.close}; }
  closer(factor) { this.zoom = clamp(this.zoom * factor, .05, 20); this.draw(); }
  // Back to all of it: the whole site, your rigs, or whichever it was on.
  recentre(whole = this.whole) { this.whole = Boolean(whole); this.pan = this.site = null; this.zoom = 1; this.draw(); }
  pick(kind, id) { this.chosen = kind ? `${kind} ${id}` : null; this.draw(); }
  picked() { const [kind, id] = (this.chosen || '').split(' '), one = kind === 'rig' ? this.data?.rigs.find((x) => String(x.slot) === id) : (this.data?.deposits || []).find((x) => String(x.id) === id); return kind && one ? {kind, at: one.at} : null; }
  // Drag to move it, the wheel for closer and further, a click picks a rig or a deposit, two go back to all of it.
  hands() {
    const s = this.sheet, spot = (e) => { const box = s.getBoundingClientRect(), k = s.clientWidth / box.width || 1; return [(e.clientX - box.left) * k, (e.clientY - box.top) * k]; }; let from = null, moved = false;
    const under = ([x, y]) => { const stage = this.stage(), v = V3(x / s.clientWidth * 2 - 1, 1 - y / s.clientHeight * 2, .5).unproject(this.lens).sub(this.lens.position); return stage?.place && v.y < -1e-4 ? stage.place(this.lens.position.clone().addScaledVector(v, -this.lens.position.y / v.y)) : null; };
    s.addEventListener('wheel', (e) => { e.preventDefault(); this.closer(e.deltaY > 0 ? 1.18 : 1 / 1.18); }, {passive: false});
    s.addEventListener('pointerdown', (e) => { if (e.button) return; from = {at: spot(e), place: under(spot(e))}; moved = false; s.setPointerCapture(e.pointerId); });
    s.addEventListener('pointermove', (e) => { if (!from?.place || !this.data) return; const now = spot(e); if (!moved && apart(now, from.at) < 4) return; moved = true; const place = under(now), look = this.data.look; if (place) { this.pan = this.data.look = [look[0] + from.place[0] - place[0], look[1] + from.place[1] - place[1]]; } });
    s.addEventListener('pointerup', (e) => { if (!from) return; from = null; if (moved) return; const at = spot(e), [near] = this.spots.filter((m) => m.kind === 'deposit' || m.kind === 'rig').map((m) => ({m, gap: apart([m.q[0], (m.q[1] + m.top) / 2], at) - Math.max(m.r, (m.q[1] - m.top) / 2)})).sort((a, b) => a.gap - b.gap), hit = near?.gap < 6 ? near.m : null; this.chosen = hit ? `${hit.kind} ${hit.one.id ?? hit.one.slot}` : null; this.draw(); this.onPick?.(hit && {kind: hit.kind, one: hit.one}); });
    s.addEventListener('pointercancel', () => { from = null; }); s.addEventListener('dblclick', () => this.recentre());
  }
  stage() { return this.scene?.renderer === 'unavailable' ? this.bare?.stage : this.scene?.surface?.shown; }

  // ---- The words round it --------------------------------------------------------------------------------------------------------
  words(d) {
    const q = (s) => this.host.querySelector(s), set = (s, html) => { const e = q(s); if (e.told !== html) { e.told = html; dress(e, html); } }, {says} = d, you = d.you?.at; this.host.dataset.mood = says.mood;
    set('.rm-call > i', says.go && you ? arrow(Math.atan2(says.go.at[0] - you[0], says.go.at[1] - you[1]) * 180 / Math.PI - (d.you.heading || 0)) : says.icon === 'turn' ? arrow(0) : ICONS[says.icon]); set('.rm-call > strong', esc(says.words)); set('.rm-where b', esc(d.body || '')); set('.rm-where span', known(d.signal) ? `Mining location ${esc(d.signal)}` : '');
    // A note that won't fit is said in fewer letters, or not at all: never cut off.
    const note = q('.rm-call > span'), key = `${says.words}|${says.note}|${this.host.clientWidth}|${this.host.dataset.face}`; if (key !== this.noted) { this.noted = key; for (const text of [says.note, says.brief, '']) if (text !== undefined) { note.textContent = text; if (note.scrollWidth <= note.clientWidth + 1) break; } }
    // What you've had out of this ground, and the hold.
    const kinds = [...new Set(d.rigs.map((rig) => rig.commodity).filter(Boolean))], gave = (k) => d.rigs.filter((rig) => !k || rig.commodity === k).reduce((n, rig) => n + (rig.tonnes || 0), 0), live = (d.deposits || []).filter((ore) => !ore.depleted).length, bits = [], h = d.hold, v = d.survey;
    if (kinds.length === 1) bits.push(`<b data-css="color:${oreTint(kinds[0])}">${esc(kinds[0])}</b>${gave() ? ` <em>${num(gave())} t</em>` : ''}`); else if (kinds.length) bits.push(`${kinds.map((k) => `<b class="dot" data-css="background:${oreTint(k)}"></b> <em>${num(gave(k))}</em>`).join(' ')} <em>t</em>`);
    if (d.circle && d.circle.room < 1000) bits.splice(0, bits.length, d.circle.room >= 0 ? `Circle <em>${far(d.circle.room)}</em> left` : `<em class="bad">${far(-d.circle.room)} outside your circle</em>`); else if (v?.edge) bits.push(`Swept <em>${Math.floor(v.percent)}%</em>`);
    if (!bits.length && live) bits.push(`<em>${live}</em> ${live === 1 ? 'deposit' : 'deposits'}`); if (!bits.length && d.signals && !known(d.signal)) bits.push(`<em>${d.signals}</em> mining ${d.signals === 1 ? 'site' : 'sites'} here`);
    set('.rm-foot', `<span>${bits.join('</span><span>')}</span>${h?.capacity && known(h.used) ? `<u>Hold <s><i data-css="width:${Math.min(100, h.used / h.capacity * 100)}%"${h.used >= h.capacity ? ' class="full"' : ''}></i></s><em>${num(h.used)} of ${num(h.capacity)} t</em></u>` : ''}`);
    // Asked for another range: how much ground that is, for a moment.
    if (this.range !== null && this.range !== d.range) { const say = q('.rm-reach'); say.textContent = d.range_m ? `${round(d.range_m)} round you` : 'What you’re doing'; say.classList.remove('on'); void say.offsetWidth; say.classList.add('on'); } this.range = d.range;
  }
  body(big, small) { return `<p>${big}</p>${small ? `<small>${small}</small>` : ''}`; }
  size(cls, big, small) {
    const key = `${cls}|${big}|${small}`; if (!this.widths.has(key)) { const e = document.createElement('div'); e.className = `rm-name ${cls}`; e.style.visibility = 'hidden'; e.innerHTML = this.body(big, small); this.names.append(e); this.widths.set(key, [e.offsetWidth, e.offsetHeight]); e.remove(); if (this.widths.size > 600) this.widths.clear(); }
    return this.widths.get(key) || [60, 16];
  }
  // The ones that matter first, each beside what it names, and none over another, a rig or you.
  name() {
    const stage = this.stage(), d = this.data; if (!stage?.marks || !d) return; const [W, H] = this.aim(), state = stage.state, flat = (v) => { const p = v.clone().project(this.lens); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; };
    const tight = W < 300, pad = this.free ? {l: 8, r: 8, t: 10, b: 10} : {l: 8, r: 8, t: tight ? 26 : known(d.signal) ? 62 : 46, b: 8}, unit = W / 10, above = this.view === 'above', squash = above ? 1 : .75, html = [], you = flat(stage.you.position), body = .55 * unit * stage.you.scale.x, taken = [[you[0] - body, you[1] - body, body * 2, body * 2]]; if (this.corner) taken.push([W - this.corner[0], 0, ...this.corner]);
    const inside = ([x, y]) => x > pad.l + 6 && x < W - pad.r - 6 && y > pad.t && y < H - pad.b, marks = this.spots = stage.marks(state).map((m) => { const q = flat(m.foot), top = flat(m.foot.clone().add(V3(0, m.high, 0)))[1], r = m.reach * unit, low = r * squash, over = Math.min(top, q[1] - (m.kind === 'ship' && !above ? low : 0)); return {...m, q, r, low, top: over, box: [q[0] - r, over, r * 2, q[1] + low - over]}; });
    const fits = (box) => box[0] >= pad.l && box[0] + box[2] <= W - pad.r && box[1] >= pad.t && box[1] + box[3] <= H - pad.b && !taken.some((t) => meet(t, box)), free = (box, own) => fits(box) && !marks.some((m) => m !== own && inside(m.q) && meet(m.box, box));
    const put = (cls, tint, big, small, [x, y, w, h]) => { taken.push([x, y, w, h]); html.push(`<div class="rm-name ${cls}" data-css="left:${Math.round(x)}px;top:${Math.round(y)}px${tint ? `;--ink:${tint}` : ''}">${this.body(big, small)}</div>`); }, edge = [];
    for (const m of marks.sort((a, b) => a.rank - b.rank)) {
      const said = this.said(m, d); if (!said.big) continue; const {tint, big, small} = said, cls = this.chosen === `${m.kind} ${m.one.id ?? m.one.slot}` ? `${said.cls} on` : said.cls;
      if (!inside(m.q)) { if (!this.free && (m.rank <= 2.2 || m.kind === 'ship')) edge.push({m, cls, tint, big}); continue; }
      let done = false; for (const text of small ? [small, ''] : ['']) {
        const [w, h] = this.size(cls, big, text), [x, y] = m.q, {r} = m, over = m.top - (above ? r : 0) - h - 1, mid = (m.top + y) / 2 - h / 2, under = y + m.low + 1, tries = [[x - w / 2, over], [x + r + 3, mid], [x - r - w - 3, mid], [x - w / 2, under], [x + r * .6, over + 5], [x - r * .6 - w, over + 5], [x + r * .6, under - 5], [x - r * .6 - w, under - 5]].map(([a, b]) => [a, b, w, h]);
        // What the line's about is always named, over something else if it must be.
        const box = tries.find((one) => free(one, m)) || (m.rank === 0 && !text ? tries.find(fits) : null); if (box) { put(cls, tint, big, text, box); done = true; break; }
      }
      // A rig always has its number, whatever's in the way.
      if (!done && m.kind === 'rig') { const b = `<i>${m.one.slot}</i>`, [w, h] = this.size(cls, b, ''); put(cls, tint, b, '', [clamp(m.q[0] - w / 2, pad.l, W - pad.r - w), clamp(m.top - h, pad.t, H - pad.b - h), w, h]); }
    }
    // What's off the map: an arrow at its side, and how far.
    const from = (v) => { const dx = v[0] - you[0], dy = v[1] - you[1]; return (l, r, t, b) => { const k = Math.min(dx > 0 ? (r - you[0]) / dx : dx < 0 ? (l - you[0]) / dx : 1e9, dy > 0 ? (b - you[1]) / dy : dy < 0 ? (t - you[1]) / dy : 1e9); return [you[0] + dx * k, you[1] + dy * k, Math.atan2(dy, dx)]; }; };
    for (const {m, cls, tint, big} of edge.slice(0, 5)) {
      const [x, y, turn] = from(flat(stage.toward(m.one.at, d.half * .5)))(pad.l + 9, W - pad.r - 9, pad.t + 6, H - pad.b - 9), name = m.kind === 'rig' ? `<i>${m.one.slot}</i> ${d.you?.at ? far(apart(m.one.at, d.you.at)) : ''}` : `${big.replace(/<\/?b>/g, '')} <b>${d.you?.at ? far(apart(m.one.at, d.you.at)) : ''}</b>`, [w, h] = this.size(`${cls} off`, name, ''), ax = Math.cos(turn), ay = Math.sin(turn);
      html.push(`<svg class="rm-off" viewBox="-8 -8 16 16" data-css="left:${Math.round(x - 8)}px;top:${Math.round(y - 8)}px;--ink:${tint || 'var(--text)'}"><path transform="rotate(${(turn * 180 / Math.PI).toFixed(0)})" d="M7 0L-4-5.4-1.4 0-4 5.4z"/></svg>`); taken.push([x - 8, y - 8, 16, 16]);
      const box = [[x - ax * 12 - (ax > .3 ? w : ax < -.3 ? 0 : w / 2), y - ay * 14 - h / 2], [x - w / 2, y + 10], [x - w / 2, y - h - 10], [x - w - 11, y - h / 2], [x + 11, y - h / 2]].map(([a, b]) => [a, b, w, h]).find((one) => free(one)); if (box) put(`${cls} off`, tint, name, '', box);
    }
    if (this.scene?.renderer === 'unavailable') html.push(`<svg class="rm-off" viewBox="-8 -8 16 16" data-css="left:${Math.round(you[0] - 8)}px;top:${Math.round(you[1] - 8)}px;--ink:var(--accent)"><path transform="rotate(${Math.round(-90 - stage.you.rotation.y * 180 / Math.PI)})" d="M7 0L-4-5.4-1.4 0-4 5.4z"/></svg>`);
    // How far the rings are, straight ahead, when nothing needs the room; and north.
    const step = state.ringStep || 100; for (const n of [1, 2, 3]) { const [x, y] = flat(stage.ahead(step * n)), [w, h] = this.size('ring', round(step * n), ''), box = [x - w / 2, y - h / 2, w, h]; if (y > pad.t + 4 && free(box)) put('ring', '', round(step * n), '', box); }
    if (d.up !== 'north' && d.you?.at) { const [x, y] = from(flat(stage.toward([d.you.at[0], d.you.at[1] + 1e6], d.half * .5)))(15, W - 15, pad.t + (tight ? 8 : -4), H - 15), [w, h] = this.size('north', 'N', ''), box = [x - w / 2, y - h / 2, w, h]; if (!taken.some((t) => meet(t, box))) put('north', '', 'N', '', box); }
    const now = html.join(''); if (now !== this.drawn) { dress(this.names, now); this.drawn = now; }
  }
  // What a thing's called: {cls, tint, big, small}.
  said({kind, one}, d) {
    const name = (cls, tint, big, small = '') => ({cls, tint, big, small}), b = (text) => `<b>${text}</b>`;
    if (kind === 'rig') { const mixed = new Set(d.rigs.map((rig) => rig.commodity)).size > 1 && (this.free || this.host.dataset.size !== 'small'); return name(`rig${one.slot === d.next_rig ? ' next' : ''}${one.ready ? ' ready' : ''}`, '', `<i>${one.slot}</i> ${b(one.busy ? 'Collecting' : one.ready ? 'Ready' : known(one.left) ? clock(one.left) : `${clock(one.gone)} so far`)}`, mixed && one.commodity ? `<em data-css="color:${oreTint(one.commodity)}">${esc(one.commodity)}</em>` : ''); }
    if (kind === 'deposit') return one.depleted ? name('ore done', '', b(esc(one.commodity)), one.due ? 'Worth a look' : 'Mined out') : name('ore', oreTint(one.commodity), b(esc(one.commodity)), [known(one.distance) ? far(one.distance) : '', one.rigs ? `${one.rigs} ${one.rigs === 1 ? 'rig' : 'rigs'}` : ''].filter(Boolean).join(', '));
    if (kind === 'patch') return name('patch', 'var(--yellow)', b(one.n > 1 ? `Patch ${one.n}` : 'Best patch'), `${num(one.rigs)} rigs${one.cr_per_h ? `, about ${credits(one.cr_per_h)} cr an hour` : ''}`);
    return {ship: () => name('ship', '', b('Your ship')), spot: () => name('go', 'var(--green)', b(one.pin ? `Rig ${one.pin}` : 'Fits here')), pin: () => name(`pin${one.next ? ' next' : ''}`, '', `<i>${one.n}</i>`), crumb: () => name('crumb', oreTint(one.materials?.[0]), b(esc(one.materials?.[0] || ''))),
      middle: () => name('', '', b('Its middle')), sweep: () => name('go', 'var(--accent)', b('Sweep here')), target: () => name('go', 'var(--green)', b(esc(one.label || 'Target')))}[kind]?.() || name('', '', '');
  }
}
