// HERE: where you are (or any system or star you look up), as Earth sees it: its constellation, how bright it would be
// and what it takes to see it, the real star it is, NASA's planets around it beside the game's, and a chart of its patch
// of Earth's sky.
const S = Sky;
const R = RealSky;
const {$, esc, plural, fixed, dist, copyButton} = UI;
let here = null;        // where you are (main.js keeps it)
let looked = null;      // a system you looked up
let chartData = null;
let updated = "";

const view = () => looked || here;

const OBJECT_TYPES = {"*": "a star", "**": "a double star", "SB*": "a spectroscopic binary", "EB*": "an eclipsing binary",
  "V*": "a variable star", "PM*": "a high proper-motion star", "WD*": "a white dwarf", "RG*": "a red giant",
  "LP*": "a long-period variable", "Ce*": "a Cepheid variable", "BY*": "a BY Draconis variable", "Er*": "an eruptive variable",
  "Fl*": "a flare star", "Ro*": "a rotating variable", "s*r": "a red supergiant", "s*b": "a blue supergiant", "HB*": "a horizontal-branch star",
  "Pl*": "a pulsating variable", "a2*": "an Alpha2 Canum Venaticorum variable", "dS*": "a Delta Scuti variable", "C*": "a carbon star",
  "BD*": "a brown dwarf", "Be*": "a Be star", "OH*": "an OH/IR star", "Em*": "an emission-line star", "TT*": "a T Tauri star"};

async function load() {
  await UI.loadSettings();
  [here, chartData, updated] = await Promise.all([
    UI.here(),
    Promise.all([R.constellations(), R.bright()]).then(([constellations, bright]) => ({constellations, stars: bright.stars})),
    R.exoplanets().then((worlds) => worlds.updated),
  ]);
  draw();
}

// -- the page ----------------------------------------------------------------------------------------------------------
function draw() {
  const v = view();
  $("back").hidden = !looked;
  $("kicker").textContent = looked ? "LOOKED UP" : "WHERE YOU ARE";
  if (!v) {
    $("name").textContent = "Somewhere unknown";
    $("subtitle").textContent = "Fly somewhere (or look a system up), and its place in Earth's sky shows here.";
    return;
  }
  $("name").textContent = v.system;
  $("subtitle").textContent = subtitle(v);
  $("chips").innerHTML = chips(v);
  drawEarth(v);
  drawStar(v);
  drawPlanets(v);
  drawGame(v);
  drawChart(v);
}

function subtitle(v) {
  if (v.sol) return "Home. Every star in Earth's sky is around you.";
  if (v.star) return v.title !== v.system ? v.title : `${v.star.words ? `${v.star.words[0].toUpperCase()}${v.star.words.slice(1)}` : "A real star"}`;
  if (v.host) return `NASA knows it as ${v.host.name}`;
  if (v.procedural) return "Made by the game's Stellar Forge";
  return "Not in Hipparcos: a real star too faint for it, perhaps, or one the game invented";
}

function chips(v) {
  const out = [];
  if (v.sol) out.push(`<span class="rs-chip real">SOL</span>`);
  if (v.star) out.push(`<span class="rs-chip real">REAL STAR</span>`);
  if (v.host) out.push(`<span class="rs-chip planets">${plural(v.host.planets.length, "NASA planet")}</span>`);
  if (v.procedural) out.push(`<span class="rs-chip forge">STELLAR FORGE</span>`);
  if (v.verdict) out.push(`<span class="rs-chip">${esc(v.verdict.short)}</span>`);
  if (v.constellation) out.push(`<span class="rs-chip">${esc(v.constellation.name)}</span>`);
  return out.join("");
}

function fact(label, value, small = "") {
  return `<dt>${esc(label)}</dt><dd>${value}${small ? `<small>${small}</small>` : ""}</dd>`;
}

function drawEarth(v) {
  if (v.sol) {
    $("earth").innerHTML = fact("Where", `<span class="rs-big">All around</span>`,
      "From Sol, Earth's sky is the sky. The Sky tab draws all of it, with where you've been.");
    return;
  }
  const w = v.where;
  const rows = [];
  if (v.constellation) {
    rows.push(fact("Constellation", `<span class="rs-big">${esc(v.constellation.name)}</span>`,
      `${esc(v.constellation.abbr)} · its stars are “${esc(v.constellation.genitive)}”`));
  }
  rows.push(fact("In the sky", `${esc(S.raText(w.ra))} · ${esc(S.decText(w.dec))}`,
    `right ascension and declination (J2000) · galactic ${fixed(w.l, 2)}°, ${fixed(w.b, 2)}°`));
  rows.push(fact("From Sol", esc(dist(w.ly))));
  if (v.bright) {
    const source = v.bright.source === "catalogue" ? "as Hipparcos measured it" : v.bright.source === "nasa" ? "as NASA's archive gives it"
      : v.bright.source === "scan" ? `from your scan of the star (absolute magnitude ${S.magText(v.bright.absolute)})`
        : "estimated from its star's class";
    const dust = v.bright.dust >= 0.3 ? `; dust on the way dims it by about ${fixed(v.bright.dust, 1)} magnitudes` : "";
    rows.push(fact("Its brightness", `<span class="rs-big">${esc(S.magText(v.bright.mag))}</span>`, `magnitude, ${esc(source)}${esc(dust)}`));
    rows.push(fact("To see it", `<span class="rs-verdict">${esc(v.verdict.text[0].toUpperCase() + v.verdict.text.slice(1))}</span>`));
  } else if (S.gameClass(v.game?.type) === "H") {
    rows.push(fact("To see it", `<span class="rs-verdict">A black hole: nothing to see, only what it does to the light around it</span>`));
  } else {
    rows.push(fact("Its brightness", "Not known yet", "Arrive and its star's scan says how bright it is."));
  }
  rows.push(fact("Best seen", `Around ${esc(v.best_month)}`, "when it's highest at midnight"));
  if (v.earth) rows.push(fact("From where", esc(v.earth.everywhere ? "Everywhere on Earth" : `It rises ${v.earth.rises}`), esc(v.earth.never_sets)));
  $("earth").innerHTML = rows.join("");
}

function drawStar(v) {
  const star = v.star;
  $("star-card").hidden = !star;
  if (!star) return;
  const ids = [`HIP ${star.hip}`, star.hd ? `HD ${star.hd}` : "", star.hr ? `HR ${star.hr}` : ""].filter(Boolean);
  const range = star.ly_low && star.ly_high ? ` (between ${dist(star.ly_low)} and ${dist(star.ly_high)})` : "";
  const gameLy = v.where ? dist(v.where.ly) : "";
  const differs = star.ly && v.where && Math.abs(v.where.ly / star.ly - 1) > 0.03;
  const temp = star.temperature ? ` · about ${star.temperature.toLocaleString("en-GB")} K at its surface` : "";
  const varies = star.variable === "large" ? "Its brightness swings by more than 0.6 magnitudes" : star.variable === "small" ? "Hipparcos saw it vary a little" : "";
  const period = star.period ? `${varies ? "," : "It varies"} every ${fixed(star.period, star.period < 10 ? 2 : 1)} days` : "";
  const gameLetter = S.gameClass(v.game?.type);
  const agree = gameLetter && star.letter
    ? (gameLetter.replace(/^(super)?giant:/, "") === star.letter ? `The game agrees: class ${esc(v.game.type)}.` : `The game made it class ${esc(v.game.type)}.`) : "";
  $("star").innerHTML = `
    <dl class="rs-facts">
      ${fact("Known as", esc([star.name, star.long].filter(Boolean).join(" · ") || v.system), `<span class="rs-ids">${ids.map((id) => `<span>${esc(id)} ${copyButton(id)}</span>`).join("")}</span>`)}
      ${star.sp ? fact("Its type", `<span class="rs-swatch" style="color:${S.colour(star.bv)};background:${S.colour(star.bv)}"></span>${esc(star.sp)}`, esc(`${star.words || ""}${temp}`) + (agree ? ` · ${agree}` : "")) : ""}
      ${star.v !== null ? fact("From Earth", `magnitude ${esc(S.magText(star.v))}`, star.bv !== null ? `colour index B−V ${fixed(star.bv, 2)}` : "") : ""}
      ${star.ly ? fact("Its distance", esc(`${dist(star.ly)} by Hipparcos${range}`), esc(`The game puts it ${gameLy} from Sol${differs ? ": a newer measure, or an older one" : ""}.`)) : ""}
      ${varies || period ? fact("It varies", esc(`${varies}${period}.`)) : ""}
      ${star.multiple ? fact("It's double", "Hipparcos found more than one star here") : ""}
      ${v.check?.by === "position" ? fact("Matched", esc(`by where it is: ${fixed(v.check.sep * 60, 1)}′ from where Hipparcos puts it`)) : ""}
    </dl>
    ${star.note ? `<p class="rs-note">${esc(star.note)}</p>` : ""}
    <div class="rs-row"><small class="vc-dim">From the Hipparcos and Yale Bright Star catalogues.</small>
      <button type="button" id="simbad" class="ghost">MORE FROM SIMBAD</button></div>
    <div id="simbad-out" class="rs-simbad"></div>`;
}

function drawPlanets(v) {
  const host = v.host;
  $("planets-card").hidden = !host;
  if (!host) return;
  const matched = new Map((v.matches || []).map((row) => [row.letter, row]));
  $("planets-title").textContent = `NASA has confirmed ${plural(host.planets.length, "planet")} here`;
  const rows = host.planets.map((p) => {
    const match = matched.get(p.letter);
    const tags = R.planetTags(p).map((tag) => `<span class="rs-tag ${esc(tag)}">${esc(tag)}</span>`).join("");
    return `<tr class="${match ? "match" : ""}"><td><b>${esc(host.name)} ${esc(p.letter)}</b>${match ? `<small class="vc-ok"> · in the game: ${esc(match.body)}</small>` : ""}<br>${tags}</td>
      <td>${esc(p.year || "")}<br><small>${esc(p.method || "")}</small></td>
      <td class="num">${S.finite(p.period_d) ? fixed(p.period_d, p.period_d < 10 ? 2 : 1) : "—"}</td>
      <td class="num">${S.finite(p.a_au) ? fixed(p.a_au, 3) : "—"}</td>
      <td class="num">${S.finite(p.radius_earth) ? fixed(p.radius_earth, 2) : "—"}</td>
      <td class="num">${S.finite(p.mass_earth) ? fixed(p.mass_earth, p.mass_earth < 10 ? 2 : 0) : "—"}</td>
      <td class="num">${S.finite(p.eq_temp_k) ? `${Math.round(p.eq_temp_k)} K` : "—"}</td></tr>`;
  }).join("");
  $("planets").innerHTML = `
    <p class="rs-small vc-dim">Around ${esc(host.name)}${host.sp ? ` (${esc(host.sp)})` : ""}, ${esc(dist(host.ly))} from Sol. From NASA's Exoplanet Archive, as of ${esc(updated)}.</p>
    <table>
      <thead><tr><th>Planet</th><th>Found</th><th class="num">Its year (days)</th><th class="num">From its star (AU)</th>
        <th class="num">Size (Earth 1)</th><th class="num">Mass (Earth 1)</th><th class="num">Temperature</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="rs-row"><small class="vc-dim">${v.matches?.length ? `${plural(v.matches.length, "of them")} found in the game: its year within 5% of the real one.`
      : "Scan the system and Real Sky looks for them among the game's planets: a year within 5% of the real one."}</small>
      <button type="button" id="compare" class="ghost">THE GAME'S PLANETS (EDSM)</button></div>
    <div id="compare-out"></div>`;
}

function drawGame(v) {
  const type = v.game?.type;
  const lines = [];
  if (type) {
    const words = S.spectralWords(type) || ({D: "a white dwarf", N: "a neutron star", H: "a black hole", W: "a Wolf-Rayet star",
      TTS: "a young T Tauri star", AeBe: "a young Herbig Ae/Be star"}[S.gameClass(type)] || "");
    lines.push(`Its main star is class <b>${esc(type)}</b>${words ? `, ${esc(words)}` : ""}${S.finite(v.game.absolute) ? `, absolute magnitude ${esc(S.magText(v.game.absolute))}` : ""}.`);
  }
  if (v.procedural) {
    lines.push("Its name says the game made it: the Stellar Forge filled the galaxy's 400 billion systems from a model of how stars "
      + "are born and live. No telescope has seen this star, but this is where Earth's sky would put it.");
  } else if (!v.star && v.host) {
    lines.push(`Too faint for Hipparcos${v.bright ? ` (magnitude ${esc(S.magText(v.bright.mag))} from Earth)` : ""}, but real: NASA knows it as `
      + `${esc(v.host.name)}${v.host.sp ? `, ${esc(v.host.sp)}` : ""}. The game has stars from catalogues deeper than Hipparcos.`);
  } else if (!v.star && !v.sol) {
    lines.push("Hipparcos measured 118,000 of the brightest and nearest stars. This one isn't among them: it may be real but too faint "
      + "(the game has stars from deeper catalogues), or one the game's writers invented.");
  }
  $("game-card").hidden = !lines.length;
  $("game").innerHTML = lines.map((line) => `<p class="rs-compare">${line}</p>`).join("");
}

function drawChart(v) {
  const canvas = $("chart");
  if (!chartData || !canvas.clientWidth) return;
  const centre = v.where || {ra: 266.4, dec: -29};
  const marks = v.where ? [{ra: v.where.ra, dec: v.where.dec, kind: "here", size: 4, label: v.star?.name || ""}] : [];
  Chart.draw(canvas, Chart.close(centre.ra, centre.dec, 48), chartData, {limit: 6.5}, marks);
  $("chart-caption").textContent = v.where ? `EARTH'S SKY ROUND IT · 48° ACROSS · STARS TO MAGNITUDE 6.5` : "THE GALACTIC CENTRE, FROM EARTH";
}

// -- looking things up -----------------------------------------------------------------------------------------------------
async function lookUp(name) {
  $("state").hidden = false;
  $("state").textContent = `Looking for ${name}…`;
  try {
    let found = await UI.locate(name).catch(() => null);
    let note = "";
    if (!found) {
      found = await R.findStar(name);
      note = found ? "The game's galaxy map doesn't know it by that name: this is where the game should have it." : "";
    }
    if (!found) {
      $("state").textContent = `Neither the galaxy nor the catalogues know ${name}. Try its catalogue number (HIP 91262, HD 172167).`;
      return;
    }
    looked = R.describe(await R.identify(found.system || found.name, found.coords), {}, UI.options());
    $("state").textContent = note;
    $("state").hidden = !note;
    draw();
  } catch (error) {
    $("state").textContent = `Couldn't look it up: ${error.message || error}`;
  }
}

$("look").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("look-name").value.trim();
  if (name) lookUp(name);
});
$("back").addEventListener("click", () => { looked = null; $("state").hidden = true; draw(); });

// SIMBAD (through CDS's Sesame resolver): its newest measures, and every name it goes by.
async function simbad(v) {
  const out = $("simbad-out");
  out.innerHTML = `<small class="vc-dim">Asking SIMBAD…</small>`;
  const name = `HIP ${v.star.hip}`;
  let xml = "";
  for (const base of ["https://cds.unistra.fr/cgi-bin/nph-sesame/-oxpI/S?", "https://vizier.cfa.harvard.edu/viz-bin/nph-sesame/-oxpI/S?"]) {
    try {
      const response = await fetch(base + encodeURIComponent(name));
      if (response.ok) { xml = await response.text(); if (xml.includes("<Resolver")) break; }
    } catch { /* the other mirror */ }
  }
  const doc = xml ? new DOMParser().parseFromString(xml, "text/xml") : null;
  const resolver = doc?.querySelector("Resolver");
  if (!resolver) {
    out.innerHTML = `<small class="vc-dim">SIMBAD didn't answer for ${esc(name)} just now. Try again later.</small>`;
    return;
  }
  const textOf = (selector) => resolver.querySelector(selector)?.textContent?.trim() || "";
  const otype = textOf("otype");
  const plx = Number(textOf("plx > v"));
  const aliases = [...resolver.querySelectorAll("alias")].map((node) => node.textContent.trim());
  const named = aliases.filter((alias) => alias.startsWith("NAME ")).map((alias) => alias.slice(5));
  const notable = aliases.filter((alias) => /^(\* |V\* |GJ |Gliese |HD |HR |LHS |Ross |Wolf |BD|CD|Wolf )/.test(alias)).slice(0, 10);
  out.innerHTML = `<dl class="rs-facts">
      ${fact("SIMBAD says", esc(OBJECT_TYPES[otype] || otype || "a star"), esc(textOf("oname")))}
      ${textOf("spType") ? fact("Its type", esc(textOf("spType"))) : ""}
      ${S.finite(plx) && plx > 0 ? fact("Newest distance", esc(dist(1000 / plx * S.LY_PER_PC)), esc(`parallax ${fixed(plx, 2)} mas`)) : ""}
      ${named.length ? fact("Its names", esc(named.join(", "))) : ""}
      ${notable.length ? fact("Catalogues", esc(notable.join(" · "))) : ""}
    </dl><small class="vc-dim">This research has made use of the SIMBAD database, operated at CDS, Strasbourg, France.</small>`;
}

// The game's planets (EDSM, as Void Compass looks them up), set beside NASA's.
async function compare(v) {
  const out = $("compare-out");
  out.innerHTML = `<small class="vc-dim">Asking EDSM for the game's planets…</small>`;
  try {
    const answer = await vc.galaxy.bodies(v.system);
    const bodies = (answer?.bodies || []).filter((body) => body.type === "Planet")
      .map((body) => ({name: body.name, period_d: Number(body.orbitalPeriod), type: body.subType || "", a_au: Number(body.semiMajorAxis)}));
    if (!bodies.length) {
      out.innerHTML = `<small class="vc-dim">EDSM knows no planets here yet: nobody has scanned them and sent them in.</small>`;
      return;
    }
    const matches = R.matchPlanets(v.host, bodies);
    const byBody = new Map(matches.map((row) => [row.body, row]));
    out.innerHTML = `<table><thead><tr><th>The game's planet</th><th>Kind</th><th class="num">Its year (days)</th><th class="num">From its star (AU)</th><th>Real?</th></tr></thead>
      <tbody>${bodies.sort((a, b) => (a.period_d || 1e12) - (b.period_d || 1e12)).map((body) => {
        const match = byBody.get(body.name);
        return `<tr class="${match ? "match" : ""}"><td>${esc(body.name)}</td><td>${esc(body.type)}</td>
          <td class="num">${S.finite(body.period_d) ? fixed(body.period_d, 2) : "—"}</td><td class="num">${S.finite(body.a_au) ? fixed(body.a_au, 3) : "—"}</td>
          <td>${match ? `<span class="vc-ok">${esc(match.planet)}</span>` : ""}</td></tr>`;
      }).join("")}</tbody></table>
      <small class="vc-dim">${matches.length ? `${plural(matches.length, "real planet")} the game has, by the length of its year.` : "None of the game's planets here has a real one's year: the game made its own."}</small>`;
  } catch (error) {
    out.innerHTML = `<small class="vc-dim">EDSM didn't answer: ${esc(error.message || error)}</small>`;
  }
}

document.addEventListener("click", (event) => {
  if (event.target.id === "simbad" && view()?.star) simbad(view());
  if (event.target.id === "compare" && view()?.host) compare(view());
});

vc.on("message", async (data) => {
  if (!data?.here) return;
  here = await vc.storage.get("here");
  if (!looked) draw();
});
vc.on("settings", () => { if (here) load(); });
vc.on("commander", () => { looked = null; load(); });
addEventListener("resize", () => { if (view()) drawChart(view()); });

load().catch((error) => { $("subtitle").textContent = `Real Sky couldn't load: ${error.message || error}`; });
