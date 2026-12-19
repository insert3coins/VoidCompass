// Runs the Navigation HUD's hologram (redrawn 6.0.1): which scene is on, the change from one to the next, and when to draw.
// app.js says which scene (moments.js has them) and gives its readings; nothing is worked out here.
//
// One 30 fps clock draws it. It stops while the overlay is hidden or the page is in the background, and with reduced motion
// each change paints a single still frame instead. A change of scene folds the hologram to a bright line and opens the next
// from it; the same scene with something different in it cross-fades.
import {ThreeSurface} from './scene-three.js';

const FRAME_MS = 1000 / 30, REPROJECT_MS = 540, CROSSFADE_MS = 380, FOLD = .035;
// Overlay Studio's hologram: Full draws every frame. Still, for low-end PCs, moves only while the scene is changing and then
// holds that scene's settled pose. Off draws none at all.
const MODES = new Set(['full', 'still', 'off']);
// A still has no next frame to restore it if WebView2 wipes the canvas (a graphics reset, memory reclaimed while hidden), so
// Still and reduced motion repaint their one frame this often as a backstop.
const STILL_REFRESH_MS = 5000, STILL_CLOCK = 6.2;   // seconds in, with everything spread out rather than bunched at the start
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value)), lerp = (a, b, t) => a + (b - a) * t, smooth = (value) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const KINDS = new Set(['rock', 'ice', 'metal', 'gas', 'water', 'earth', 'ammonia']);

// What the scenes read of the ship's own switches: how your engines burn, how a sealed ship dims, and the world you're at.
function readingsOf(raw) {
  const d = raw && typeof raw === 'object' ? raw : {}, body = d.body && typeof d.body === 'object' ? d.body : null;
  return {inMainShip: Boolean(d.in_main_ship), silentRunning: Boolean(d.silent_running), pips: Array.isArray(d.pips) && d.pips.length === 3 ? d.pips.map((value) => clamp(Number(value) || 0, 0, 8)) : null,
    body: body && {kind: KINDS.has(body.kind) ? body.kind : 'rock', rings: clamp(Number(body.rings) || 0, 0, 6), atmosphere: Boolean(body.atmosphere), radius: Number(body.radius_km) || 0}};
}
const bodyKey = (body) => body ? `${body.kind}${body.rings}${body.atmosphere ? 'a' : ''}` : '';

export class NavigationScene {
  // `alone`: nothing's beside the hologram, so it has the middle of the view (Pocket Deck's).
  constructor({deck = null, alone = false} = {}) {
    this.surface = deck?.getContext ? new ThreeSurface(deck, alone) : null; this.state = this.previous = this.transition = this.event = null; this.palette = {};
    Object.assign(this, {energy: 1, reduced: false, mode: 'full', visible: true, textScale: 0, clock: performance.now(), lastFrame: 0, eventSequence: null, frameId: 0, frames: 0, stillTimer: 0, drawn: null});
    this.onFrame = (now) => this.frame(now);
    this.onVisible = () => { this.clock = performance.now(); this.schedule(); if (!document.hidden) this.repaint(true); };
    // A reset graphics context comes back blank: draw it again.
    this.surface?.canvas.addEventListener('contextrestored', () => { this.clock = performance.now(); this.repaint(true); this.schedule(); });
    document.addEventListener('visibilitychange', this.onVisible);
    // Resizing clears a canvas. Observers run before the browser paints, so drawing here means a resize never shows it empty.
    if (this.surface && typeof ResizeObserver === 'function') { this.observer = new ResizeObserver(() => { this.surface.resize(); this.repaint(true); }); this.observer.observe(this.surface.canvas); }
  }
  get key() { return this.state?.key || ''; }
  get running() { return Boolean(this.frameId); }
  get renderer() { return this.surface && !this.surface.failed ? 'three' : 'unavailable'; }

  // `stage` is the scene; `form` is whatever in `data` it has to be built again for.
  update(input = {}) {
    const now = performance.now(); this.advance(now);
    this.palette = {...this.palette, ...(input.palette || {})}; this.energy = clamp(Number(input.energy) || 1, .55, 1.6); this.reduced = Boolean(input.reduced); this.visible = input.visible !== false;
    const mode = MODES.has(input.mode) ? input.mode : 'full', changed = mode !== this.mode; this.mode = mode;
    // The text size zooms the page without resizing the canvas's own box, so ResizeObserver never hears of it.
    const textScale = Number(input.textScale) || 1, rescaled = textScale !== this.textScale; if (rescaled) { this.textScale = textScale; this.surface?.resize(); }
    const next = this.read(input);
    if (!this.state) this.state = next; else if (next.identity !== this.state.identity) this.changeTo(next, now); else this.refresh(next);
    if (input.eventSequence != null && input.eventSequence !== this.eventSequence) { this.eventSequence = input.eventSequence; if (input.eventKind) this.event = {kind: String(input.eventKind), start: now}; }
    if (this.reduced || this.mode === 'off') this.previous = this.transition = null;
    if (this.reduced || this.mode !== 'full') this.event = null;
    if (this.mode === 'still' && !this.transition) this.state.clock = STILL_CLOCK;
    this.schedule(); this.repaint(rescaled || changed);
  }
  // Gets what `update` will draw ready, without drawing it or holding up the page.
  prepare(input = {}) { this.palette = {...this.palette, ...(input.palette || {})}; return this.surface ? this.surface.prepare(this.read(input), this.palette) : Promise.resolve(); }
  read(input) {
    const d = readingsOf(input.dynamics), key = String(input.stage || 'cruise'), text = (value) => String(value || ''), shipKey = text(input.shipKey).toLowerCase(), targetKey = text(input.targetShipKey).toLowerCase();
    return {key, shipKey, targetKey, d, data: input.data || {}, c: this.palette.state || this.palette.hud, identity: [key, shipKey, targetKey, ['world', 'glide'].includes(key) ? bodyKey(d.body) : '', input.form ?? ''].join('|'),
      targetTone: text(input.targetTone), targetFamily: text(input.targetFamily),
      halo: d.silentRunning ? .45 : 1, clock: 0};   // silent running seals the ship's emissions; its hologram dims too
  }
  changeTo(next, now) {
    const current = this.state; if (next.key === current.key) next.clock = current.clock;
    if (this.reduced || !this.visible || this.mode === 'off') { this.state = next; this.previous = this.transition = null; return; }
    if (this.mode === 'still') current.clock = next.clock = STILL_CLOCK;
    // An interrupted change goes on from exactly what's on the screen.
    let from = current, fromScale = 1;
    if (this.transition && this.previous) { const k = this.progress(now); if (k < .5) { from = this.previous; if (!this.transition.crossfade) fromScale = this.folding(k); } else if (!this.transition.crossfade) fromScale = this.opening(k); }
    const crossfade = from.key === next.key; this.previous = from; this.state = next; this.transition = {start: now, duration: crossfade ? CROSSFADE_MS : REPROJECT_MS, crossfade, fromScale};
  }
  refresh(next) { const {clock} = this.state; Object.assign(this.state, next, {clock}); }
  // Still and reduced motion show each scene as it settles.
  settled() { return this.reduced || this.mode === 'still'; }
  progress(now) { return this.transition ? clamp((now - this.transition.start) / this.transition.duration) : 1; }
  folding(k) { return lerp(this.transition.fromScale, FOLD, smooth(k * 2)); }
  opening(k) { return lerp(FOLD, 1, smooth((k - .5) * 2)); }
  advance(now) {
    const dt = clamp((now - this.clock) / 1000, 0, .1); this.clock = now; if (!dt || this.settled() || !this.visible || document.hidden) return;
    for (const state of [this.state, this.previous]) if (state) state.clock += dt * this.energy;
  }
  active() { return Boolean(this.state && this.surface && !this.surface.failed && this.visible && !this.reduced && !document.hidden && this.mode !== 'off' && (this.mode === 'full' || this.transition)); }
  schedule() {
    if (this.active()) { if (!this.frameId) this.frameId = requestAnimationFrame(this.onFrame); } else if (this.frameId) { cancelAnimationFrame(this.frameId); this.frameId = 0; }
    clearTimeout(this.stillTimer); this.stillTimer = 0;
    if (this.settled() && this.mode !== 'off' && this.state && this.visible && !document.hidden && !this.frameId) this.stillTimer = setTimeout(() => { this.stillTimer = 0; this.repaint(true); this.schedule(); }, STILL_REFRESH_MS);
  }
  frame(now) {
    this.frameId = 0; if (!this.active()) return;
    // Moving to a monitor with another scale factor changes no CSS size.
    const rescaled = this.surface.dpr !== (window.devicePixelRatio || 1); if (rescaled) this.surface.resize();
    this.advance(now); const elapsed = now - this.lastFrame;
    // The remainder is kept, so 60 Hz displays get an even 30 fps.
    if (elapsed >= FRAME_MS - .1 || rescaled) { this.lastFrame += Math.floor((elapsed + .1) / FRAME_MS) * FRAME_MS; this.draw(now); }
    if (this.active()) { this.frameId = requestAnimationFrame(this.onFrame); return; }
    this.repaint(true); this.schedule();   // Still: the change has landed, so hold it
  }
  // Keeps the canvas true whenever the loop isn't running: reduced motion gets its settled still, a hidden overlay is right
  // the moment it shows, and `force` covers a canvas the browser has just cleared.
  repaint(force = false) {
    if (!this.state || !this.surface || (this.running && !force)) return; if (this.mode === 'off') { this.surface.begin(); return; }
    if (!this.settled()) { this.draw(performance.now()); return; }
    const {clock} = this.state; this.state.clock = STILL_CLOCK; this.draw(performance.now()); this.state.clock = clock;
  }
  draw(now) {
    if (!this.state || !this.surface) return; const k = this.progress(now); if (this.transition && k >= 1) this.transition = this.previous = null;
    let layers = [{state: this.state, alpha: 1, fold: 1}];
    if (this.transition && this.previous) layers = this.transition.crossfade ? [{state: this.previous, alpha: 1 - smooth(k), fold: 1}, {state: this.state, alpha: smooth(k), fold: 1}] : k < .5 ? [{state: this.previous, alpha: 1, fold: this.folding(k)}] : [{state: this.state, alpha: 1, fold: this.opening(k)}];
    if (this.event && now - this.event.start > 2200) this.event = null;
    this.surface.render(layers, this.palette, {event: this.event, now, settled: this.settled()}); this.frames += 1; this.drawn?.(this);
  }
  // The names over what's in the hologram, once it has opened: [{x, y, text, tone}] in the stage's own pixels.
  labels() { return this.state && !this.transition && this.mode !== 'off' ? this.surface?.labels(this.state) || [] : []; }
  pixels() { return this.surface?.pixels() || new Uint8Array(); }
  dispose() { if (this.frameId) cancelAnimationFrame(this.frameId); this.frameId = 0; this.observer?.disconnect(); this.surface?.dispose(); document.removeEventListener('visibilitychange', this.onVisible); clearTimeout(this.stillTimer); }
}
