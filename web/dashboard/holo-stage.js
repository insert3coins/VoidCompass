// A hologram on a page of the deck (6.0.1): one of the Navigation HUD's scenes, drawn by its own engine, which is loaded the
// first time a page shows one. Pages are written afresh whenever their facts change, so a stage keeps its canvas and puts it
// back where the page has left room for it. It's drawn only while it can be seen, and let go once it's been out of sight a while.
const REST_MS = 240000, RETRY_MS = 15000, LATE_MS = 1500;
const COLOURS = ["accent", "orange", "text", "bg", "green", "yellow", "red"], SVG = "http://www.w3.org/2000/svg";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const stages = new Set();
let Scene = null, Ships = null, coming = null;

const playAll = () => { for (const stage of stages) stage.play(); };
function load() {
  coming ||= Promise.all([import("/navigation_hud/scene.js"), import("/assets/holo/ships.js"), import("/navigation_hud/moments.js")]).then(([engine, ships]) => { Scene = engine.NavigationScene; Ships = ships; playAll(); }, (error) => {
    console.warn("Void Compass: the pages' holograms couldn't be loaded", error);
    setTimeout(() => { coming = null; playAll(); }, RETRY_MS);
  });
}

function palette() {
  const style = getComputedStyle(document.documentElement), colours = Object.fromEntries(COLOURS.map((name) => [name, style.getPropertyValue(`--${name}`).trim()]));
  return {...colours, hud: colours.accent, state: colours.accent};
}

// The theme changed while one's up.
new MutationObserver(playAll).observe(document.documentElement, {attributes: true, attributeFilter: ["style", "data-skin"]});
calm.addEventListener("change", playAll);

export class HoloStage {
  constructor() {
    this.canvas = this.names = this.scene = this.wanted = this.last = null; this.seen = false; this.resting = this.waiting = this.since = 0;
    this.watch = new IntersectionObserver((seen) => { this.seen = seen.at(-1).isIntersecting; this.play(); });
    stages.add(this);
  }
  // `host` is its place on the page as it's just been written, or null when there's none. `wanted` is what's in it: the scene's
  // name as `stage`, whatever it has to be built again for as `form`, your ship's symbol as `ship`, and its readings.
  show(host, wanted) {
    this.wanted = host ? wanted : null;
    if (host && !this.canvas) this.fresh();
    if (host && this.canvas.parentElement !== host) { host.prepend(this.canvas, this.names); this.scene?.repaint(true); }
    this.play();
  }
  fresh() {
    this.canvas = document.createElement("canvas"); this.names ||= document.createElementNS(SVG, "svg");
    for (const node of [this.canvas, this.names]) node.setAttribute("aria-hidden", "true");
    this.watch.observe(this.canvas);
  }
  play() {
    clearTimeout(this.waiting);
    if (!this.wanted || !this.seen) { this.rest(); return; }
    clearTimeout(this.resting); this.resting = 0;
    if (!Scene) { load(); return; }
    const {stage, form = "", ship = "", ...data} = this.wanted;
    // Your ship's model may still be on its way: it's waited for a moment, so a stand-in doesn't flash up first.
    const late = Boolean(ship) && !Ships.ship(ship) && Ships.coming(ship);
    this.since = late ? this.since || Date.now() : 0;
    if (late) { const soon = Date.now() - this.since < LATE_MS; this.waiting = setTimeout(() => this.play(), soon ? 90 : 1000); if (soon) return; }
    if (!this.scene) { this.scene = new Scene({deck: this.canvas, alone: true}); this.scene.drawn = () => this.name(); }
    this.last = {stage, form: `${form}|${Boolean(ship && Ships.ship(ship))}`, data, shipKey: ship, palette: palette(), mode: "full", reduced: calm.matches || document.body.classList.contains("reduced-motion"), textScale: 1, dynamics: {}, visible: true};
    this.scene.update(this.last);
    // With no 3D on this PC the page is as it was without one.
    this.canvas.parentElement?.classList.toggle("flat", this.scene.renderer === "unavailable");
  }
  // What's in it, by name, over the hologram.
  name() {
    if (!this.canvas.clientWidth) return;       // its page has just been left
    this.names.setAttribute("viewBox", `0 0 ${this.canvas.clientWidth || 1} ${this.canvas.clientHeight || 1}`);
    this.names.replaceChildren(...this.scene.labels().map(({x, y, text, tone}) => {
      const node = document.createElementNS(SVG, "text"); node.setAttribute("x", x.toFixed(1)); node.setAttribute("y", y.toFixed(1)); node.dataset.tone = tone || "text"; node.textContent = text; return node;
    }));
  }
  rest() {
    if (!this.scene || this.resting) return;
    this.scene.update({...this.last, visible: false});
    this.resting = setTimeout(() => this.drop(), REST_MS);
  }
  drop() {
    this.resting = 0; this.scene.dispose(); this.scene = null;
    const old = this.canvas; this.watch.unobserve(old); this.fresh(); this.names.replaceChildren(); old.replaceWith(this.canvas);
  }
}
