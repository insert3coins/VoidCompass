// REAL PLANETS: every planet NASA has confirmed within 1,000 parsecs, by the star it orbits, from where you are. Open one
// for its planets; FIND IN THE GAME asks the galaxy (Spansh, as Void Compass looks it up) for each name the game might use.
const S = Sky;
const R = RealSky;
const {$, esc, plural, fixed, dist, copyButton} = UI;
const SHOWN = 150;
let hosts = [];
let here = null;
let open = new Set();
let found = new Map();   // host name -> {state, text, name}

async function load() {
  await UI.loadSettings();
  const worlds = await R.exoplanets();
  here = await UI.here();
  hosts = worlds.hosts.map((host) => ({...host, tags: new Set(host.planets.flatMap((row) => R.planetTags(Object.fromEntries(worlds.columns.map((key, i) => [key, row[i]]))))),
    rows: host.planets.map((row) => Object.fromEntries(worlds.columns.map((key, i) => [key, row[i]])))}));
  $("source").textContent = `NASA Exoplanet Archive, as of ${worlds.updated}.`;
  draw();
}

const fromYou = (host) => (here?.coords ? S.distance(here.coords, host.game) : host.ly);

function filtered() {
  const text = $("search").value.trim().toLowerCase();
  const within = Number($("within").value);
  return hosts.filter((host) => {
    if (text && !`${host.name} ${host.hd || ""} ${host.hip || ""}`.toLowerCase().includes(text)) return false;
    if (within && fromYou(host) > within) return false;
    if ($("temperate").checked && !host.tags.has("temperate")) return false;
    if ($("earthlike").checked && !host.tags.has("Earth-sized")) return false;
    if ($("catalogued").checked && !host.hip && !host.hd) return false;
    return true;
  }).sort({
    you: (a, b) => fromYou(a) - fromYou(b),
    sol: (a, b) => a.ly - b.ly,
    count: (a, b) => b.planets.length - a.planets.length || a.ly - b.ly,
    new: (a, b) => Math.max(...b.rows.map((row) => row.year || 0)) - Math.max(...a.rows.map((row) => row.year || 0)) || a.ly - b.ly,
  }[$("sort").value]);
}

function draw() {
  const rows = filtered();
  const planets = hosts.reduce((sum, host) => sum + host.planets.length, 0);
  $("hosts").textContent = hosts.length.toLocaleString("en-GB");
  $("planets").textContent = planets.toLocaleString("en-GB");
  $("near").textContent = here?.coords ? hosts.filter((host) => fromYou(host) <= 100).length.toLocaleString("en-GB") : "—";
  const nearest = here?.coords ? [...hosts].sort((a, b) => fromYou(a) - fromYou(b))[0] : null;
  $("nearest").textContent = nearest ? `${nearest.name}, ${dist(fromYou(nearest))}` : "—";
  $("rows").innerHTML = rows.slice(0, SHOWN).map(row).join("") || `<tr><td colspan="7" class="vc-dim">No real planet system matches.</td></tr>`;
  $("more").textContent = rows.length > SHOWN ? `The first ${SHOWN} of ${rows.length.toLocaleString("en-GB")}: narrow it down to see the rest.` : `${plural(rows.length, "system")}.`;
}

function row(host) {
  const tags = [...host.tags].map((tag) => `<span class="rs-tag ${esc(tag)}">${esc(tag)}</span>`).join("");
  const first = Math.min(...host.rows.map((item) => item.year || 9999));
  const finding = found.get(host.name);
  const ids = [host.hip, host.hd].filter(Boolean).join(" · ");
  const head = `<tr class="${open.has(host.name) ? "open" : ""}">
    <td><b>${esc(host.name)}</b>${ids ? `<br><small>${esc(ids)}</small>` : ""}</td>
    <td class="num">${esc(dist(fromYou(host)))}</td>
    <td class="num">${esc(dist(host.ly))}</td>
    <td>${host.planets.length} ${tags}</td>
    <td>${esc(host.sp || "")}${host.v ? `<br><small>magnitude ${esc(S.magText(host.v))}</small>` : ""}</td>
    <td>${first < 9999 ? first : ""}</td>
    <td class="num"><button type="button" class="ghost" data-open="${esc(host.name)}">${open.has(host.name) ? "CLOSE" : "PLANETS"}</button>
      <button type="button" data-find="${esc(host.name)}"${finding?.state === "busy" ? " disabled" : ""}>FIND IN THE GAME</button>
      ${finding ? `<br><small class="${finding.state === "found" ? "vc-ok" : "vc-dim"}">${esc(finding.text)}</small>${finding.name ? ` ${copyButton(finding.name)}` : ""}` : ""}</td></tr>`;
  if (!open.has(host.name)) return head;
  return `${head}<tr class="planets"><td colspan="7"><table>
    <thead><tr><th>Planet</th><th>Found</th><th class="num">Its year (days)</th><th class="num">From its star (AU)</th><th class="num">Size (Earth 1)</th><th class="num">Mass (Earth 1)</th><th class="num">Temperature</th></tr></thead>
    <tbody>${host.rows.map((p) => `<tr><td><b>${esc(host.name)} ${esc(p.letter)}</b> ${R.planetTags(p).map((tag) => `<span class="rs-tag ${esc(tag)}">${esc(tag)}</span>`).join("")}</td>
      <td>${esc(p.year || "")} <small>${esc(p.method || "")}</small></td>
      <td class="num">${S.finite(p.period_d) ? fixed(p.period_d, p.period_d < 10 ? 2 : 1) : "—"}</td>
      <td class="num">${S.finite(p.a_au) ? fixed(p.a_au, 3) : "—"}</td>
      <td class="num">${S.finite(p.radius_earth) ? fixed(p.radius_earth, 2) : "—"}</td>
      <td class="num">${S.finite(p.mass_earth) ? fixed(p.mass_earth, p.mass_earth < 10 ? 2 : 0) : "—"}</td>
      <td class="num">${S.finite(p.eq_temp_k) ? `${Math.round(p.eq_temp_k)} K` : "—"}</td></tr>`).join("")}</tbody></table></td></tr>`;
}

// The game knows a real star by one of its names: each is asked for in turn, and the answer must be where the star is.
async function findInGame(host) {
  found.set(host.name, {state: "busy", text: "Asking the galaxy…"});
  draw();
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  for (const name of R.gameNames(null, host)) {
    const answer = await UI.locate(name).catch(() => null);
    await wait(300);
    if (!answer) continue;
    const off = S.distance(answer.coords, host.game);
    if (off <= Math.max(3, host.ly * 0.08)) {
      found.set(host.name, {state: "found", text: `In the game: ${answer.system}`, name: answer.system});
      draw();
      return;
    }
  }
  found.set(host.name, {state: "missing", text: "Not found by its catalogue names: it may be too faint to be in the game."});
  draw();
}

document.addEventListener("click", (event) => {
  const opener = event.target.closest("[data-open]");
  if (opener) {
    const name = opener.dataset.open;
    if (open.has(name)) open.delete(name); else open.add(name);
    draw();
    return;
  }
  const finder = event.target.closest("[data-find]");
  if (finder) {
    const host = hosts.find((item) => item.name === finder.dataset.find);
    if (host) findInGame(host);
  }
});
for (const id of ["search", "within", "sort", "temperate", "earthlike", "catalogued"]) $(id).addEventListener("input", draw);
vc.on("message", async (message) => {
  if (!message?.here) return;
  here = await vc.storage.get("here");
  draw();
});

load().catch((error) => { $("rows").innerHTML = `<tr><td colspan="7">Couldn't read NASA's list: ${esc(error.message || error)}</td></tr>`; });
