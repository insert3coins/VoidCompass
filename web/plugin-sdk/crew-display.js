/* A crewmate's own display in a plugin's page (5.8.7): the Watcher's eye, Aster, Axiom, Meridian, Lyra or Nova, drawn
 * by the same renderers as their overlay (served at /__void/crew/), filling the element you give it. A plugin's own
 * crewmate shows its name in a ring instead (its face belongs to its own plugin).
 *
 *   import {createCrewDisplay} from "/__void/crew-display.js";
 *   const display = await createCrewDisplay(document.getElementById("officer"));
 *   display.show("aster");                  // whose display ("" for none)
 *   display.state("speaking", 0.6);         // "idle", "speaking", "listening", "working" or "alert", and how loud (0..1)
 *   display.canvas;                         // what's showing, to draw into a picture or a recording at any time
 *   display.destroy();
 *
 * Each crewmate's display is made the first time they're shown and kept (hidden) for the next. */
const OFFICERS = ["aster", "axiom", "meridian", "lyra", "nova"];
const NAMES = {watcher: "The Watcher", aster: "Aster", axiom: "Axiom", meridian: "Meridian", lyra: "Lyra", nova: "Nova"};

let kit = null;

function script(src) {
  return new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = src;
    tag.onload = resolve;
    tag.onerror = () => reject(new Error(`${src} didn't load`));
    document.head.append(tag);
  });
}

/** The renderers, loaded once a page. */
function load() {
  kit ||= (async () => {
    if (!window.HeartbeatLife) await script("/__void/crew/heartbeat-life.js");
    if (!window.HeartbeatOrb) await script("/__void/crew/heartbeat-orb.js");
    const [, aster, crew, colours] = await Promise.all([import("/__void/crew/heartbeat-3d.js"), import("/__void/crew/aster-3d.js"),
      import("/__void/crew/crew-3d.js"), import("/__void/crew/companion-colours.js")]);
    return {aster: aster.createAsterDisplay, crew: crew.createCrewDisplay, colours: colours.companionColours};
  })();
  return kit;
}

export async function createCrewDisplay(host, options = {}) {
  const renderers = await load();
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const views = new Map();
  let shown = "", state = "idle", level = 0;
  const reduced = () => Boolean(options.reducedMotion ?? window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const theme = () => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#00d1ff";

  function canvas() {
    const element = document.createElement("canvas");
    element.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none";
    element.setAttribute("aria-hidden", "true");
    host.append(element);
    return element;
  }

  function watcher() {
    const element = canvas();
    const orb = new window.HeartbeatOrb(element);
    orb.update({eye: "theme", idle: true, reducedMotion: reduced(), liveliness: "standard"});
    return {canvas: element, set: (value, loud) => orb.voice(value === "speaking" ? loud : null), visible: (on) => orb.setSuspended?.(!on),
      destroy: () => { orb.dispose?.(); element.remove(); }};
  }

  function officer(identity) {
    const element = canvas();
    // Kept readable between frames, so a recording (or a picture) can take it whenever it draws.
    element.getContext("webgl2", {alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true});
    const display = identity === "aster" ? renderers.aster(element) : renderers.crew(element, identity);
    const colours = renderers.colours(identity, "", theme());
    display.setColour(colours.primary, colours.secondary);
    display.setReducedMotion(reduced());
    display.setMotion(true);
    display.setFrameRate(30);
    display.setActivity("standard");
    display.setFocus("tracking");
    display.setContext({});
    return {canvas: element, set: (value, loud) => display.setState(value, loud, value === "speaking" ? loud : null),
      visible: (on) => display.setVisible(on), destroy: () => { display.destroy(); element.remove(); }};
  }

  /** A plugin's crewmate (or anyone else): their name in a ring, in the theme's colour. */
  function plate(identity) {
    const element = canvas();
    const name = NAMES[identity] || String(identity).replace(/^plugin-/, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const paint = () => {
      const size = Math.max(64, Math.round(Math.min(host.clientWidth, host.clientHeight) * (window.devicePixelRatio || 1)));
      element.width = element.height = size;
      const c = element.getContext("2d");
      const colour = theme();
      c.clearRect(0, 0, size, size);
      c.lineWidth = size * 0.02;
      c.strokeStyle = colour;
      c.globalAlpha = 0.85;
      c.beginPath();
      c.arc(size / 2, size / 2, size * 0.44, 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = 1;
      c.fillStyle = colour;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = `700 ${Math.round(size * 0.34)}px "Bahnschrift SemiBold", "Segoe UI", sans-serif`;
      c.fillText(name.slice(0, 1).toUpperCase(), size / 2, size / 2);
    };
    paint();
    return {canvas: element, set: () => {}, visible: () => {}, destroy: () => element.remove(), paint};
  }

  function view(identity) {
    if (!views.has(identity)) {
      let made;
      try {
        made = identity === "watcher" ? watcher() : OFFICERS.includes(identity) ? officer(identity) : plate(identity);
      } catch (error) {
        console.warn(`${identity}'s display couldn't start (WebGL?):`, error);
        made = plate(identity);
      }
      views.set(identity, made);
    }
    return views.get(identity);
  }

  return {
    get shown() { return shown; },
    /** The display showing now, or null. */
    get canvas() { return shown ? views.get(shown)?.canvas || null : null; },
    show(identity) {
      const next = String(identity || "");
      if (next === shown) return;
      for (const [who, other] of views) {
        if (who === next) continue;
        other.visible(false);
        other.canvas.style.display = "none";
      }
      shown = next;
      if (!next) return;
      const current = view(next);
      current.canvas.style.display = "block";
      current.visible(true);
      current.paint?.();
      current.set(state, level);
    },
    state(value = "idle", loud = 0) {
      state = value;
      level = Math.max(0, Math.min(1, Number(loud) || 0));
      if (shown) views.get(shown)?.set(state, level);
    },
    destroy() {
      for (const other of views.values()) other.destroy();
      views.clear();
      shown = "";
    },
  };
}
