// Galaxy Minimap (5.5.3.7): the Milky Way from the Codex region map, the
// same raster (and the same regions.js) as the Galactic Atlas, with you on
// it: the here and now. The trail of this session's jumps, the route you've
// plotted (waypoint by waypoint, to its end), Sol and the galactic core.
//
// Two canvases: the galaxy, drawn again only when the view, size or theme
// changes, and the marks over it, drawn when the model changes. The ring
// round you is CSS, so nothing redraws every frame.
import {decodeRegions} from "/galactic_map/regions.js";
// The drawing itself, which Expedition's small map shares.
import {CORE, GALAXY_HALF, around, css, inks, inside, number, paintCore, paintGalaxy, paintRoute, paintScale, paintSol, paintTrail, paintTrip, paintYou, place, viewOf} from "/galactic_map/flat-map.js";

const params = new URLSearchParams(location.search);
const token = params.get("token") || "";
const overlay = params.get("overlay") || "galaxy-minimap";
const root = document.getElementById("minimap");
const map = document.getElementById("map");
const galaxy = document.getElementById("galaxy");
const marks = document.getElementById("marks");
const ring = document.getElementById("here-ring");
const charting = document.getElementById("charting");
const regionLabel = document.getElementById("region");
const viewMode = document.getElementById("view-mode");
// The view it's on, short, in the strip (Studio: Your route, Around you,
// Whole galaxy).
const VIEW_NAMES = {route: "ROUTE", local: "LOCAL", galaxy: "GALAXY"};
const facts = document.getElementById("facts");

// The close-up around you, against the whole galaxy round its core.
const LOCAL_HALF = 8000;

let regions = null;
let model = {};
let palette = {};
let backdropKey = "";
// Where to name the regions on show: the middle of each one's visible part
// (5.5.3.7), worked out with the galaxy and drawn under the marks.
let regionSpots = [];
// Smooth moves (5.5.3.7): the view and where you are as last shown, the view
// the galaxy layer was drawn for, and the glide under way.
let shownView = null;
let shownHere = null;
let galaxyView = null;
let gliding = 0;
const GLIDE_MS = 750;

const ly = (value) => Math.round(number(value)).toLocaleString("en-GB");

// Each officer's identity hue, for the crew's order flags (5.7.7).
const ORDER_COLOURS = {watcher: [224, 87, 79], aster: [217, 164, 65], axiom: [143, 155, 255], meridian: [63, 191, 143], lyra: [116, 221, 255], nova: [227, 176, 255],
                       parallax: [111, 232, 223], rivet: [224, 145, 90]};

// The view: which square of the galactic plane the map shows.
// "Your route" (5.5.3.7, the default): framed on you, this session's trail
// and the route ahead, so they fill the map instead of a few pixels of it.
const ROUTE_MIN_HALF = 1000;

function routeFrame() {
  const points = [...(model.trail || []), ...((model.route && model.route.points) || []), ...((model.trip && model.trip.points) || [])];
  if (model.here) points.push([number(model.here.x), number(model.here.z)]);
  if (!points.length) return null;
  const {centre, across, down} = around(points);
  return {centre, half: Math.max(ROUTE_MIN_HALF, Math.max(across, down) / 2 * 1.25)};
}

function bounds() {
  const here = model.here;
  const view = model.options?.view;
  let centre = CORE, half = GALAXY_HALF, local = false;
  if (view === "local" && here) {
    centre = {x: number(here.x), z: number(here.z)};
    half = LOCAL_HALF;
    local = true;
  } else if (view === "route") {
    const frame = routeFrame();
    if (frame) ({centre, half} = frame);
    local = Boolean(frame);
  }
  const box = map.getBoundingClientRect();
  return {...viewOf(centre, half, Math.max(1, box.width), Math.max(1, box.height)), local};
}

function project(view, width, _height, x, z) {
  return place({...view, step: view.span / width}, x, z);
}

function fit(canvas) {
  const box = map.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(box.width * ratio)), height = Math.max(1, Math.round(box.height * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return {width, height, ratio, cssWidth: box.width, cssHeight: box.height};
}

function drawGalaxy(view = bounds()) {
  const size = fit(galaxy);
  galaxy.style.removeProperty("transform");
  galaxyView = view;
  const hereId = model.here && regions ? regions.idAt(number(model.here.x), number(model.here.z)) : 0;
  const key = JSON.stringify([view.left, view.top, view.span, size.width, size.height, palette.accent, palette.text, palette.orange, hereId, Boolean(regions)]);
  if (key === backdropKey) return;
  backdropKey = key;
  // Fewer stars in the close-up, where each pixel covers far less sky. Regions with a sliver on show aren't named.
  regionSpots = paintGalaxy(galaxy, size, view, {regions, palette, hereId, stars: view.local ? .45 : 1}).filter((spot) => spot.share >= .035);
}

// What's on the map: this session's trail, Sol, the core, the route ahead
// and you.
function drawMarks(view = bounds(), hereWorld = null, gliding = false) {
  const size = fit(marks);
  const context = marks.getContext("2d");
  context.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
  context.clearRect(0, 0, size.cssWidth, size.cssHeight);
  const shown = {...view, step: view.span / size.cssWidth};
  const colours = inks(palette), {hud, yellow, text, accent} = colours;
  const sheet = {context, view: shown, width: size.cssWidth, height: size.cssHeight, inks: colours};
  const at = (x, z) => place(shown, x, z);
  const onMap = (spot) => inside(sheet, spot);
  const label = (words, [px, py], colour) => {
    context.font = `700 ${view.local ? 8 : 7.5}px Bahnschrift, "Segoe UI", sans-serif`;
    context.fillStyle = css(colour, .85);
    context.fillText(words, Math.min(size.cssWidth - context.measureText(words).width - 3, px + 5), Math.max(9, py - 4));
  };

  // The regions' names, small and quiet, under everything else; the one
  // you're in, in the HUD's colour. Names that would overlap are left out.
  if (model.options?.labels !== false && regions && !gliding) {
    const scale = Number(getComputedStyle(document.documentElement).getPropertyValue("--scale")) || 1;
    // Their own size from Overlay Studio (5.5.4), or the minimap's text size.
    const own = number(model.options?.region_text);
    const fontSize = 6.6 * (own > 0 ? own / 100 : scale);
    context.font = `700 ${fontSize}px Bahnschrift, "Segoe UI", sans-serif`;
    context.textAlign = "center"; context.textBaseline = "middle";
    const hereId = model.here ? regions.idAt(number(model.here.x), number(model.here.z)) : 0;
    const placed = [];
    for (const spot of regionSpots) {
      const words = spot.name.toUpperCase().split(" ");
      let lines = [words.join(" ")];
      if (context.measureText(lines[0]).width > size.cssWidth * .5 && words.length > 1) {
        // Two lines, split nearest the middle.
        let best = 1, gap = Infinity;
        for (let cut = 1; cut < words.length; cut += 1) {
          const diff = Math.abs(context.measureText(words.slice(0, cut).join(" ")).width - context.measureText(words.slice(cut).join(" ")).width);
          if (diff < gap) { gap = diff; best = cut; }
        }
        lines = [words.slice(0, best).join(" "), words.slice(best).join(" ")];
      }
      const width = Math.max(...lines.map((line) => context.measureText(line).width)) + 4;
      const height = lines.length * fontSize * 1.15 + 2;
      const x = Math.min(size.cssWidth - width / 2 - 2, Math.max(width / 2 + 2, spot.x));
      const y = Math.min(size.cssHeight - height / 2 - 2, Math.max(height / 2 + 2, spot.y));
      const box = [x - width / 2, y - height / 2, x + width / 2, y + height / 2];
      if (placed.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
      placed.push(box);
      const mine = spot.id === hereId;
      lines.forEach((line, index) => {
        const ly = y + (index - (lines.length - 1) / 2) * fontSize * 1.15;
        context.lineWidth = 2.6; context.strokeStyle = "rgba(0, 0, 0, .75)";
        context.strokeText(line, x, ly);
        context.fillStyle = mine ? css(hud, .95) : css(text, .62);
        context.fillText(line, x, ly);
      });
    }
    context.textAlign = "start"; context.textBaseline = "alphabetic";
  }

  // Sol, and in the whole galaxy the core.
  const sol = paintSol(sheet);
  if (sol) label("SOL", sol, yellow);
  // Your home, when it isn't Sol (5.5.4): a small house-shaped diamond.
  const home = model.home;
  if (home && home.custom) {
    const spot = at(number(home.x), number(home.z));
    if (onMap(spot)) {
      context.strokeStyle = css(yellow, .95); context.lineWidth = 1.2;
      context.beginPath();
      context.moveTo(spot[0], spot[1] - 3.5); context.lineTo(spot[0] + 3, spot[1]);
      context.lineTo(spot[0], spot[1] + 3.5); context.lineTo(spot[0] - 3, spot[1]); context.closePath();
      context.stroke();
      label(String(home.name || "HOME").toUpperCase(), spot, yellow);
    }
  }
  if (!view.local) paintCore(sheet);

  // This session's trail.
  paintTrail(sheet, model.trail || []);
  context.lineCap = "round"; context.lineJoin = "round";

  // Your sealed time capsules (5.5.3.7): a small gold hourglass each.
  for (const point of model.capsules || []) {
    const [x, y] = at(number(point[0]), number(point[1]));
    if (!onMap([x, y])) continue;
    const hourglass = () => {
      context.beginPath();
      context.moveTo(x - 3.2, y - 4); context.lineTo(x + 3.2, y - 4); context.lineTo(x - 3.2, y + 4);
      context.lineTo(x + 3.2, y + 4); context.closePath();
    };
    context.strokeStyle = "rgba(0, 0, 0, .8)"; context.lineWidth = 3; context.lineJoin = "round";
    hourglass(); context.stroke();
    context.strokeStyle = css(yellow, 1); context.lineWidth = 1.3;
    hourglass(); context.stroke();
  }

  // What your plugins marked (5.8.7): a small hollow diamond in the accent.
  for (const mark of model.marks || []) {
    const [x, y] = at(number(mark.x), number(mark.z));
    if (!onMap([x, y])) continue;
    const diamond = () => { context.beginPath(); context.moveTo(x, y - 4); context.lineTo(x + 4, y); context.lineTo(x, y + 4); context.lineTo(x - 4, y); context.closePath(); };
    context.strokeStyle = "rgba(0, 0, 0, .8)"; context.lineWidth = 3; diamond(); context.stroke();
    context.strokeStyle = css(accent, 1); context.lineWidth = 1.3; diamond(); context.stroke();
  }

  // Where the crew's orders point (5.7.7): a small flag in the officer's
  // colour; one still waiting for your answer is hollow.
  for (const order of model.orders || []) {
    const [x, y] = at(number(order.x), number(order.z));
    if (!onMap([x, y])) continue;
    const colour = ORDER_COLOURS[order.officer] || yellow;
    const flag = () => {
      context.beginPath();
      context.moveTo(x, y + 4); context.lineTo(x, y - 6); context.lineTo(x + 6, y - 3.5); context.lineTo(x, y - 1);
    };
    context.strokeStyle = "rgba(0, 0, 0, .8)"; context.lineWidth = 3; context.lineJoin = "round";
    flag(); context.stroke();
    context.strokeStyle = css(colour, 1); context.lineWidth = 1.3;
    flag(); context.stroke();
    if (!order.offered) {
      context.fillStyle = css(colour, .85);
      context.beginPath(); context.moveTo(x, y - 6); context.lineTo(x + 6, y - 3.5); context.lineTo(x, y - 1); context.closePath(); context.fill();
    }
  }

  // The route ahead, through its waypoints, to where it ends.
  const hereAt = hereWorld || (model.here ? [number(model.here.x), number(model.here.z)] : null);
  const here = hereAt ? at(hereAt[0], hereAt[1]) : null;

  // The whole trip from Spansh (5.5.3.7): your waypoint route or neutron
  // plot, beyond the leg plotted in game. Then that leg, over it.
  paintTrip(sheet, model.trip, here);
  paintRoute(sheet, model.route, here);
  const fontScale = Number(getComputedStyle(document.documentElement).getPropertyValue("--scale")) || 1;
  paintScale(sheet, {font: `700 ${7 * fontScale}px Bahnschrift, "Segoe UI", sans-serif`});
  // You, and the ring that breathes out from you.
  ring.hidden = !paintYou(sheet, here);
  if (!ring.hidden) {
    ring.style.left = `${here[0]}px`;
    ring.style.top = `${here[1]}px`;
  }
}

function drawStrip() {
  const here = model.here;
  regionLabel.textContent = here?.region || (here ? "Deep space" : "Awaiting position");
  viewMode.textContent = VIEW_NAMES[model.options?.view] || VIEW_NAMES.route;
  const parts = [];
  const homeName = model.home && model.home.custom ? String(model.home.name || "HOME").toUpperCase() : "SOL";
  if (here) parts.push(`<b>${ly(here.from_home ?? here.from_sol)}</b> LY FROM ${escape(homeName)}`);
  if (model.trip && model.trip.distance != null) {
    const jumps = number(model.trip.jumps);
    // No system names in the strip (the Nav HUD has them): the trip's
    // length, in the accent its line is drawn in.
    parts.push(`<span class="trip">▸ ${ly(model.trip.distance)} LY${jumps ? ` · ${ly(jumps)} JUMP${jumps === 1 ? "" : "S"}` : ""}</span>`);
  } else if (model.route && model.route.distance != null) {
    const jumps = number(model.route.jumps);
    parts.push(`<span class="route">▸ ${ly(model.route.distance)} LY${jumps ? ` · ${ly(jumps)} JUMP${jumps === 1 ? "" : "S"}` : ""}</span>`);
  } else if (number(model.session_jumps) > 0) {
    parts.push(`<b>${ly(model.session_jumps)}</b> JUMP${number(model.session_jumps) === 1 ? "" : "S"} THIS SESSION`);
  } else if (number(model.regions_visited) > 0) {
    parts.push(`<b>${ly(model.regions_visited)}</b> OF ${ly(model.regions_total || 42)} REGIONS`);
  }
  facts.innerHTML = parts.join(" · ");
  root.setAttribute("aria-label", here ? `Galaxy minimap: ${here.system || ""}, ${here.region || "deep space"}` : "Galaxy minimap");
}

function escape(text) {
  return String(text ?? "").replace(/[&<>"']/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"}[ch]));
}

const ease = (t) => 1 - Math.pow(1 - t, 3);

// From one view to the next: the galaxy layer is moved and scaled as it
// stands (no redrawing it every frame), the marks are drawn for the view
// between, and you slide from where you were. The galaxy is drawn afresh
// for the new view at the end.
function glide(from, to, fromHere, toHere) {
  cancelAnimationFrame(gliding);
  const started = performance.now();
  const step = (now) => {
    const t = ease(Math.min(1, (now - started) / GLIDE_MS));
    const span = Math.exp(Math.log(from.span) + (Math.log(to.span) - Math.log(from.span)) * t);
    const middle = (one, a, b) => (one[a] + one[b]) / 2;
    const cx = middle(from, "left", "right") + (middle(to, "left", "right") - middle(from, "left", "right")) * t;
    const cz = middle(from, "top", "bottom") + (middle(to, "top", "bottom") - middle(from, "top", "bottom")) * t;
    const box = map.getBoundingClientRect();
    const view = {...viewOf({x: cx, z: cz}, span / 2 * Math.min(box.width, box.height) / box.width, box.width, box.height), local: to.local};
    if (galaxyView) {
      const scale = galaxyView.span / view.span;
      const tx = (galaxyView.left - view.left) / view.step;
      const ty = (view.top - galaxyView.top) / view.step;
      galaxy.style.transformOrigin = "0 0";
      galaxy.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    }
    const hereNow = fromHere && toHere
      ? [fromHere[0] + (toHere[0] - fromHere[0]) * t, fromHere[1] + (toHere[1] - fromHere[1]) * t] : toHere;
    drawMarks(view, hereNow, t < 1);
    if (t < 1) {
      gliding = requestAnimationFrame(step);
    } else {
      gliding = 0;
      backdropKey = "";
      drawGalaxy(to);
      drawMarks(to);
    }
  };
  gliding = requestAnimationFrame(step);
}

function draw() {
  const target = bounds();
  const here = model.here ? [number(model.here.x), number(model.here.z)] : null;
  const moved = shownView && (Math.abs(shownView.left - target.left) > 1 || Math.abs(shownView.top - target.top) > 1
    || Math.abs(shownView.span - target.span) > 1);
  const stepped = shownHere && here && (shownHere[0] !== here[0] || shownHere[1] !== here[1]);
  // Only once you've been shown somewhere: the first view just appears.
  const still = root.classList.contains("reduced-motion") || !regions || !shownHere || !here;
  if (!still && (moved || stepped)) {
    glide(shownView, target, shownHere, here);
  } else if (!gliding) {
    drawGalaxy(target);
    drawMarks(target);
  }
  shownView = target;
  shownHere = here;
  drawStrip();
}

function render(snapshot = {}) {
  const effects = snapshot.effects || {};
  palette = window.VoidCompassOverlay.applyTheme(root, snapshot.theme || {}, effects);
  model = snapshot.minimap || {};
  draw();
}

// The region raster, once: the same one the Galactic Atlas draws from.
async function loadRegions() {
  try {
    const response = await fetch(`/api/file?token=${encodeURIComponent(token)}&overlay=${encodeURIComponent(overlay)}&name=regions`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    regions = decodeRegions(await response.json());
    charting.classList.add("done");
    backdropKey = "";
    draw();
  } catch (_error) {
    charting.textContent = "NO MAP";
  }
}

new ResizeObserver(() => { backdropKey = ""; shownView = null; draw(); }).observe(map);
window.__minimap = {bounds, project, ready: () => Boolean(regions), model: () => model, spots: () => regionSpots};
window.VoidCompassOverlay.startPolling({token, overlay, render, contentHeight: () => document.body.getBoundingClientRect().height, interval: 500});
loadRegions();
