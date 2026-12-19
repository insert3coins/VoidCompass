// The Rhino Map overlay's page (redrawn 6.0.1). The app sends its map of the ground round you (overlays/surface_map.py) with the
// HUD's theme, type and hologram settings; /assets/rhino-map.js draws it and says the line. This joins them.
const params = new URLSearchParams(location.search), token = params.get("token") || "", overlay = params.get("overlay") || "rhino-map";
const root = document.getElementById("rhinomap"), still = matchMedia("(prefers-reduced-motion: reduce)");
const WIDE = {small: 264, standard: 360, large: 500}, SMALL = {standard: 1, large: 1.08, larger: 1.16}, FACES = ["cockpit", "clear", "terminal"], QUIET_MS = 15000, AGAIN_MS = 60000;
const THEME = {accent: "#00d1ff", orange: "#ff7a18", green: "#4ee59b", yellow: "#ffd166", red: "#ff6075", text: "#dce8ef", muted: "#85939d", dim: "#52616c", bg: "#070b10"};

let data = null, map = null, coming = null, missed = -Infinity, contact = Date.now(), lost = false, worn = "", zoom = 1;

// Laid out at its size's width and zoomed to the window it was really given, so it always shows whole.
function fit() { zoom = Math.max(.4, Math.min(3, innerWidth / (WIDE[root.dataset.size] || WIDE.standard))) || 1; root.style.zoom = zoom.toFixed(4); }

function draw() {
  if (!map || !data) return;
  const {theme = {}, effects = {}, window: box = {}, rhino = {}} = data, type = theme.type || {}, face = FACES.includes(type.face) ? type.face : "cockpit";
  const palette = Object.fromEntries(Object.entries(THEME).map(([name, plain]) => [name, /^#[0-9a-f]{6}$/i.test(String(theme[name] || "")) ? theme[name] : plain]));
  const key = JSON.stringify([palette, face, type.labels, type.bright, root.dataset.size, document.documentElement.dataset.skin]);
  if (key !== worn) {
    worn = key; root.style.setProperty("--small", String(SMALL[type.labels] || 1)); root.style.setProperty("--still", type.bright ? "var(--text)" : "");
    map.wear(palette, face);
  }
  root.style.setProperty("--glass", String(Math.max(.25, Math.min(1, Number(data.glass) || .8))));
  const on = box.visible !== false, {soon} = data; if (!on) map.see(false, Boolean(soon));
  map.set({view: ((on ? null : soon) || rhino).view === "above" ? "above" : "tilted", mode: ["still", "off"].includes(effects.scene) ? effects.scene : "full", calm: Boolean(effects.reduced_motion || still.matches), energy: effects.energy, scale: zoom});
  map.show(rhino, {lost}); if (on) map.see(true); else if (soon) map.prepare(soon);
}

// Nothing's loaded until there's a map to show, or there'll be one before long (`soon`: you've landed with the Rhino aboard). Most
// flights never land.
function load() {
  if (map || coming || performance.now() - missed < AGAIN_MS) return;
  coming = import("/assets/rhino-map.js").then(({RhinoMap}) => { map = new RhinoMap(root); window.rhinoMap = map; draw(); }, (error) => {
    missed = performance.now(); console.warn("Rhino Map: its hologram could not load:", error);
  }).finally(() => { coming = null; });
}

function render(snapshot) {
  if (!snapshot || snapshot.schema !== 1) return;
  data = snapshot; root.dataset.size = WIDE[snapshot.size] ? snapshot.size : "standard"; fit();
  if (snapshot.window?.visible !== false || snapshot.soon) load();
  draw();
}

if (token) window.VoidCompassOverlay.startPolling({token, overlay, render, interval: 250, contentHeight: () => Math.ceil(root.offsetHeight || 0), onContact() { contact = Date.now(); }});
setInterval(() => { const quiet = Boolean(token) && Date.now() - contact > QUIET_MS; if (quiet !== lost) { lost = quiet; draw(); } }, 1000);
addEventListener("resize", () => { fit(); draw(); });
still.addEventListener("change", draw);
const faced = () => { map?.measure(); draw(); }; document.fonts?.addEventListener?.("loadingdone", faced);
// For the tests and the live debugger.
window.rhinoMapPage = {render, get data() { return data; }, get map() { return map; }, get zoom() { return zoom; }};
