// COLLECTION: the 88 constellations, each yours once you've been to a system in its part of Earth's sky, and the real
// stars you've visited. For one you haven't, FIND ONE finds the nearest place in its direction and asks EDSM for a system there.
const S = Sky;
const R = RealSky;
const {$, esc, plural, dist, copyButton} = UI;
let table = null;
let collected = {};
let visited = {};
let here = null;
let found = new Map();     // constellation -> {state, text, name}
let directions = null;     // constellation -> [[ra, dec], ...] (its bright stars and its middle)

async function load() {
  await UI.loadSettings();
  [table, collected, visited, here] = await Promise.all([R.constellations(), vc.storage.get("collected"), vc.storage.get("visited"), UI.here()]);
  collected = collected || {};
  visited = visited || {};
  drawConstellations();
  drawVisited();
}

function drawConstellations() {
  const count = Object.keys(collected).length;
  $("count").textContent = `${count} of 88`;
  $("meter").style.width = `${(count / 88) * 100}%`;
  const rows = Object.entries(table.names).sort((a, b) => a[1][0].localeCompare(b[1][0]));
  $("cons").innerHTML = rows.map(([abbr, [name]]) => {
    const got = collected[abbr];
    const finding = found.get(abbr);
    return `<div class="rs-con ${got ? "got" : ""}"><b>${esc(name)}</b>
      <small>${got ? esc(`${got.system} · ${new Date(got.at).toLocaleDateString("en-GB")}`) : finding ? esc(finding.text) : "Not yet"}</small>
      ${got ? "" : finding?.name ? copyButton(finding.name) : `<button type="button" class="ghost" data-find="${esc(abbr)}"${finding?.state === "busy" ? " disabled" : ""}>FIND ONE</button>`}</div>`;
  }).join("");
}

async function drawVisited() {
  const rows = [];
  for (const [hip, seen] of Object.entries(visited)) {
    const star = await R.byHip(hip);
    if (star) rows.push({star, seen});
  }
  rows.sort((a, b) => (a.star.v ?? 99) - (b.star.v ?? 99));
  $("stars").textContent = rows.length.toLocaleString("en-GB");
  $("naked").textContent = rows.filter((row) => row.star.v !== null && row.star.v <= 6).length.toLocaleString("en-GB");
  $("brightest").textContent = rows[0] ? `${rows[0].star.name || rows[0].star.long || rows[0].seen.s} (${S.magText(rows[0].star.v)})` : "—";
  const shown = rows.slice(0, 300);
  $("visited").innerHTML = shown.map(({star, seen}) => {
    const con = S.constellation(star.ra, star.dec, table);
    return `<tr><td><b>${esc(star.name || star.long || `HIP ${star.hip}`)}</b><br><small>${esc(star.sp)}${star.words ? ` · ${esc(star.words)}` : ""}</small></td>
      <td>${esc(seen.s)}</td><td>${con ? esc(table.names[con][0]) : ""}</td><td class="num">${esc(S.magText(star.v))}</td>
      <td>${esc(new Date(seen.t).toLocaleDateString("en-GB"))}</td></tr>`;
  }).join("") || `<tr><td colspan="5" class="vc-dim">No real stars yet. Sol's neighbours are real: try Alpha Centauri, Sirius or Barnard's Star.</td></tr>`;
}

// Each constellation's directions: its bright stars and its middle, so FIND ONE can head for the nearest of them.
async function directionsOf(abbr) {
  if (!directions) {
    directions = new Map();
    const bright = await R.bright();
    for (const star of bright.stars) {
      const con = S.constellation(star[2], star[3], table);
      if (!con) continue;
      if (!directions.has(con)) directions.set(con, []);
      directions.get(con).push([star[2], star[3]]);
    }
    for (const [con, at] of Object.entries(table.labels)) {
      if (S.constellation(at[0], at[1], table) === con) (directions.get(con) || directions.set(con, []).get(con)).push(at);
    }
  }
  return directions.get(abbr) || [];
}

/** The nearest place to you that Earth sees in this constellation: along one of its directions, as close to you as it gets. */
async function nearestPlace(abbr, from) {
  let best = null;
  for (const [ra, dec] of await directionsOf(abbr)) {
    const unit = S.toGame(ra, dec, 1);
    const along = Math.max(25, unit[0] * from[0] + unit[1] * from[1] + unit[2] * from[2]);
    const point = unit.map((value) => value * along);
    const off = S.distance(from, point);
    if (!best || off < best.off) best = {point, off};
  }
  return best;
}

async function findOne(abbr) {
  const from = here?.coords || [0, 0, 0];
  found.set(abbr, {state: "busy", text: "Looking…"});
  drawConstellations();
  const place = await nearestPlace(abbr, from);
  if (!place) {
    found.set(abbr, {state: "missing", text: "No direction to look in."});
    drawConstellations();
    return;
  }
  for (const radius of [25, 60, 100]) {
    const [x, y, z] = place.point.map((value) => value.toFixed(2));
    let systems = [];
    try {
      const response = await fetch(`https://www.edsm.net/api-v1/sphere-systems?x=${x}&y=${y}&z=${z}&radius=${radius}&showCoordinates=1`);
      systems = response.ok ? await response.json() : [];
    } catch { systems = []; }
    const inside = (Array.isArray(systems) ? systems : []).map((row) => ({name: row.name, coords: row.coords ? [row.coords.x, row.coords.y, row.coords.z] : null}))
      .filter((row) => row.coords && S.sky(row.coords) && (() => { const w = S.sky(row.coords); return S.constellation(w.ra, w.dec, table) === abbr; })())
      .map((row) => ({...row, away: S.distance(from, row.coords)})).sort((a, b) => a.away - b.away);
    if (inside.length) {
      found.set(abbr, {state: "found", text: `${inside[0].name} · ${dist(inside[0].away)} from you`, name: inside[0].name});
      drawConstellations();
      return;
    }
  }
  found.set(abbr, {state: "missing", text: `Head ${dist(place.off)} towards it: EDSM knows no system there yet.`});
  drawConstellations();
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-find]");
  if (button) findOne(button.dataset.find);
});
vc.on("message", async (message) => {
  if (message?.collection || message?.here) {
    [collected, visited, here] = await Promise.all([vc.storage.get("collected"), vc.storage.get("visited"), vc.storage.get("here")]);
    collected = collected || {};
    visited = visited || {};
    drawConstellations();
    drawVisited();
  }
});
vc.on("commander", () => load());

load().catch((error) => { $("cons").textContent = `Couldn't read your collection: ${error.message || error}`; });
