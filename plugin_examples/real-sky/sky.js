// SKY: Earth's night sky, the real one: 9,000 stars in their own colours, the 88 constellations, the Milky Way, and on
// it where you've been (each system you've visited, in the direction Earth sees it), the stars with real planets,
// the galaxy's landmarks and where you are now. Drag to move, the wheel to zoom, hover for names.
const S = Sky;
const R = RealSky;
const {$, esc, plural, dist} = UI;

const layers = {journey: true, worlds: true, landmarks: true, stars: true, borders: true, names: true, milkyway: true, grid: false, limit: 5.5};
let data = null;           // {constellations, stars}
let named = null;          // proper names by HD
let journey = [];          // [{system, ra, dec, ly}]
let worlds = [];           // [{name, ra, dec, ly, planets}]
let landmarks = [];
let here = null;
let centre = 0;
let zoom = 1;
let pan = [0, 0];
let frameNow = null;
let points = [];           // what's on the chart, for hovering: {x, y, title, text}
let pending = 0;

async function load() {
  await UI.loadSettings();
  const [constellations, bright, names, worldData] = await Promise.all([R.constellations(), R.bright(), R.names(), R.exoplanets()]);
  data = {constellations, stars: bright.stars};
  named = names.byHd;
  worlds = worldData.hosts.map((host) => ({name: host.name, ra: host.ra, dec: host.dec, ly: host.ly, planets: host.planets.length}));
  landmarks = S.LANDMARKS.map((mark) => {
    const where = mark.name === "Sagittarius A*" ? {ra: 266.41683, dec: -29.00782} : S.sky(mark.coords);
    return {...mark, ra: where.ra, dec: where.dec};
  });
  here = await UI.here();
  if (here?.where) centre = Math.round(here.where.ra);
  draw();
  readJourney();
}

// Every system you've been to: a page of 1,000 at a time (the Local API's /exploration/systems).
async function readJourney() {
  let offset = 0;
  let total = Infinity;
  journey = [];
  while (offset < total) {
    const page = await vc.api.get("/exploration/systems", {limit: 1000, offset}).catch(() => null);
    if (!page?.systems?.length) break;
    total = Number(page.total) || 0;
    for (const row of page.systems) {
      const where = S.sky(row.position);
      if (where) journey.push({system: row.system, ra: where.ra, dec: where.dec, ly: where.ly});
    }
    offset += page.systems.length;
    schedule();
  }
  $("summary").textContent = `${plural(journey.length, "system")} you've visited · ${plural(worlds.length, "real planet system")}`;
}

function schedule() {
  if (!pending) pending = requestAnimationFrame(() => { pending = 0; draw(); });
}

function view() {
  return Chart.whole(centre);
}

function draw() {
  if (!data) return;
  const canvas = $("chart");
  const v = view();
  const marks = [];
  points = [];
  const f = Chart.frame(canvas, v, zoom, pan);
  const add = (mark, title, text) => {
    marks.push(mark);
    const at = v.project(mark.ra, mark.dec);
    if (at) {
      const [x, y] = f.toPixel(at);
      points.push({x, y, title, text});
    }
  };
  if (layers.journey) {
    for (const stop of journey) {
      const near = Math.max(0.25, 1 - Math.log10(Math.max(10, stop.ly)) / 5);
      add({ra: stop.ra, dec: stop.dec, size: 1.4, alpha: near}, stop.system, `${dist(stop.ly)} from Sol`);
    }
  }
  if (layers.worlds) {
    const yellow = getComputedStyle(document.documentElement).getPropertyValue("--yellow").trim() || "#f5c76d";
    for (const world of worlds) {
      add({ra: world.ra, dec: world.dec, kind: "ring", size: world.ly < 100 ? 2.6 : 1.8, width: 1, alpha: world.ly < 100 ? 0.9 : 0.4,
        colour: yellow}, world.name,
        `${plural(world.planets, "planet")} confirmed by NASA · ${dist(world.ly)} from Sol`);
    }
  }
  if (layers.landmarks) {
    const orange = getComputedStyle(document.documentElement).getPropertyValue("--orange").trim() || "#ff8a3d";
    for (const mark of landmarks) {
      add({ra: mark.ra, dec: mark.dec, kind: "diamond", size: 5, colour: orange, label: mark.name.toUpperCase()}, mark.name, mark.text);
    }
  }
  if (here?.where) {
    add({ra: here.where.ra, dec: here.where.dec, kind: "here", size: 5, label: "YOU"}, here.system,
      `${here.constellation ? `In ${here.constellation.name}` : ""}${here.bright ? ` · magnitude ${S.magText(here.bright.mag)}` : ""}`);
  }
  if (layers.stars) {
    for (const star of data.stars) {
      if (star[4] === null || star[4] > Math.min(layers.limit, 4.5)) continue;
      const at = v.project(star[2], star[3]);
      if (!at) continue;
      const [x, y] = f.toPixel(at);
      const proper = star[1] ? named.get(star[1])?.name : "";
      const long = R.longName(star[7], data.constellations);
      points.push({x, y, title: proper || long || `HR ${star[0]}`, text: `${proper && long ? `${long} · ` : ""}magnitude ${S.magText(star[4])}${star[6] ? ` · ${star[6]}` : ""}`});
    }
  }
  frameNow = Chart.draw(canvas, v, data, layers, marks, zoom, pan);
}

// -- moving about ------------------------------------------------------------------------------------------------------------
const sky = $("sky");
let drag = null;

sky.addEventListener("pointerdown", (event) => {
  drag = {x: event.clientX, y: event.clientY, pan: [...pan]};
  sky.setPointerCapture(event.pointerId);
  sky.classList.add("dragging");
});
sky.addEventListener("pointermove", (event) => {
  if (drag) {
    pan = [drag.pan[0] + event.clientX - drag.x, drag.pan[1] + event.clientY - drag.y];
    $("tip").hidden = true;
    schedule();
    return;
  }
  hover(event);
});
sky.addEventListener("pointerup", () => { drag = null; sky.classList.remove("dragging"); });
sky.addEventListener("pointerleave", () => { $("tip").hidden = true; });
sky.addEventListener("wheel", (event) => {
  event.preventDefault();
  zoomAt(event.deltaY < 0 ? 1.25 : 0.8, event.offsetX, event.offsetY);
}, {passive: false});

function zoomAt(factor, x, y) {
  const next = Math.min(14, Math.max(1, zoom * factor));
  const rect = sky.getBoundingClientRect();
  const cx = x ?? rect.width / 2;
  const cy = y ?? rect.height / 2;
  const real = next / zoom;
  pan = [cx - rect.width / 2 - (cx - rect.width / 2 - pan[0]) * real, cy - rect.height / 2 - (cy - rect.height / 2 - pan[1]) * real];
  zoom = next;
  if (zoom === 1) pan = [0, 0];
  schedule();
}

function hover(event) {
  const tip = $("tip");
  let best = null;
  for (const point of points) {
    const d = Math.hypot(point.x - event.offsetX, point.y - event.offsetY);
    if (d < 9 && (!best || d < best.d)) best = {...point, d};
  }
  if (!best) {
    tip.hidden = true;
    return;
  }
  tip.innerHTML = `<b>${esc(best.title)}</b>${esc(best.text)}`;
  tip.hidden = false;
  tip.style.left = `${Math.min(event.offsetX + 14, sky.clientWidth - 290)}px`;
  tip.style.top = `${Math.max(4, event.offsetY - 10)}px`;
}

function centreOn(ra, dec) {
  centre = Math.round(ra);
  zoom = Math.max(zoom, 3);
  const f = Chart.frame($("chart"), view(), zoom, [0, 0]);
  const [x, y] = f.toPixel(view().project(ra, dec));
  pan = [f.width / 2 - x, f.height / 2 - y];
  schedule();
}

document.querySelectorAll("[data-layer]").forEach((box) => {
  box.checked = layers[box.dataset.layer];
  box.addEventListener("change", () => { layers[box.dataset.layer] = box.checked; schedule(); });
});
$("limit").addEventListener("input", () => {
  layers.limit = Number($("limit").value);
  $("limit-text").textContent = layers.limit.toFixed(1);
  schedule();
});
$("me").addEventListener("click", () => { if (here?.where) centreOn(here.where.ra, here.where.dec); });
$("zoom-in").addEventListener("click", () => zoomAt(1.5));
$("zoom-out").addEventListener("click", () => zoomAt(1 / 1.5));
$("reset").addEventListener("click", () => { zoom = 1; pan = [0, 0]; centre = here?.where ? Math.round(here.where.ra) : 0; schedule(); });
addEventListener("resize", schedule);

vc.on("message", async (message) => {
  if (message?.here) {
    here = await vc.storage.get("here");
    const where = here?.where;
    if (where && !journey.some((stop) => stop.system === here.system)) journey.push({system: here.system, ra: where.ra, dec: where.dec, ly: where.ly});
    schedule();
  }
});
vc.on("commander", () => load());

load().catch((error) => { $("summary").textContent = `Real Sky couldn't draw the sky: ${error.message || error}`; });
