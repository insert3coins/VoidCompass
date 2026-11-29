/* Real Sky's catalogues: which real star a system is (Hipparcos, the Bright Star Catalogue), what it's called, the
 * planets NASA has confirmed around it, and the sentences everything else says about it.
 *
 * The data files are in data/ (README.md says where each comes from). Loaded once, on first use. Needs lib/sky.js. */
(function (root) {
  "use strict";
  const S = root.Sky;
  const DEG = 180 / Math.PI;
  const cache = {};
  let fetcher = (path) => fetch(path).then((response) => {
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response;
  });

  /** For tests outside the app: how to read a data file ({json(), text()} for a path like "/data/names.json"). */
  const setFetch = (fn) => { fetcher = fn; };
  const once = (key, make) => cache[key] || (cache[key] = make().catch((error) => { delete cache[key]; throw error; }));
  const json = (path) => fetcher(path).then((response) => response.json());
  const text = (path) => fetcher(path).then((response) => response.text());
  const fold = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");

  // Objects the game placed by their real position (not through its B1950 matrix): where they are in Earth's sky.
  const SPECIAL = {"sagittarius a*": {ra: 266.41683, dec: -29.00782}};

  const GREEK = {alpha: "alf", beta: "bet", gamma: "gam", delta: "del", epsilon: "eps", zeta: "zet", eta: "eta",
    theta: "tet", iota: "iot", kappa: "kap", lambda: "lam", mu: "mu.", nu: "nu.", xi: "ksi", omicron: "omi", pi: "pi.",
    rho: "rho", sigma: "sig", tau: "tau", upsilon: "ups", phi: "phi", chi: "chi", psi: "psi", omega: "ome"};
  const SHORT_GREEK = {Alp: "Alpha", Bet: "Beta", Gam: "Gamma", Del: "Delta", Eps: "Epsilon", Zet: "Zeta", Eta: "Eta",
    The: "Theta", Iot: "Iota", Kap: "Kappa", Lam: "Lambda", Mu: "Mu", Nu: "Nu", Xi: "Xi", Omi: "Omicron", Pi: "Pi",
    Rho: "Rho", Sig: "Sigma", Tau: "Tau", Ups: "Upsilon", Phi: "Phi", Chi: "Chi", Psi: "Psi", Ome: "Omega"};

  // -- the files -----------------------------------------------------------------------------------------------------
  const constellations = () => once("constellations", () => json("/data/constellations.json").then((data) => {
    data.genitives = new Map(Object.entries(data.names).map(([abbr, [, genitive]]) => [genitive.toLowerCase(), abbr]));
    return data;
  }));

  const names = () => once("names", () => json("/data/names.json").then((data) => {
    const byHip = new Map(Object.entries(data).map(([hip, row]) => [Number(hip), row]));
    const byName = new Map([...byHip].map(([hip, row]) => [fold(row.name), hip]));
    byName.set("achenar", byName.get("achernar"));   // the game's spelling
    const byHd = new Map([...byHip.values()].filter((row) => row.hd).map((row) => [row.hd, row]));
    return {byHip, byName, byHd};
  }));

  /** The Bright Star Catalogue: [hr, hd, ra, dec, v, bv, sp, designation] rows, by HR and HD, and by long name. */
  const bright = () => once("bright", async () => {
    const [data, table] = await Promise.all([json("/data/bright-stars.json"), constellations()]);
    const byHr = new Map();
    const byHd = new Map();
    const byLong = new Map();
    for (const row of data.stars) {
      byHr.set(row[0], row);
      if (row[1]) byHd.set(row[1], row);
      const long = longName(row[7], table);
      const key = fold(long);
      if (long && (!byLong.has(key) || (row[4] ?? 99) < (byLong.get(key)[4] ?? 99))) byLong.set(key, row);
    }
    return {stars: data.stars, byHr, byHd, byLong};
  });

  /** "Alp1 Cen" -> "Alpha Centauri", "61 Cyg" -> "61 Cygni": as the game names Bayer and Flamsteed stars. */
  function longName(designation, table) {
    if (!designation) return "";
    const [head, abbr] = designation.split(" ");
    const genitive = table.names[abbr]?.[1];
    if (!genitive) return "";
    if (/^\d+$/.test(head)) return `${head} ${genitive}`;
    const greek = SHORT_GREEK[head.replace(/\d+$/, "")];
    return greek ? `${greek} ${genitive}` : "";
  }

  const cell = (ra, dec) => `${Math.floor(dec + 90)}:${((Math.floor(ra) % 360) + 360) % 360}`;

  /** Hipparcos: 118,000 stars in typed columns, by HIP and HD number, and in 1° cells of the sky. */
  const hipparcos = () => once("hipparcos", async () => {
    const lines = (await text("/data/hipparcos.csv")).split("\n");
    const size = lines.length;
    const t = {count: 0, hip: new Int32Array(size), ra: new Float64Array(size), dec: new Float64Array(size),
      v: new Float32Array(size), plx: new Float32Array(size), eplx: new Float32Array(size), bv: new Float32Array(size),
      hd: new Int32Array(size), sp: new Array(size), extra: new Array(size), byHip: new Map(), byHd: new Map(), grid: new Map()};
    const value = (cellText) => (cellText === "" || cellText === undefined ? NaN : Number(cellText));
    for (let line = 1; line < lines.length; line += 1) {
      if (!lines[line]) continue;
      const c = lines[line].split(",");
      const k = t.count++;
      t.hip[k] = Number(c[0]);
      t.ra[k] = Number(c[1]);
      t.dec[k] = Number(c[2]);
      t.v[k] = value(c[3]);
      t.plx[k] = value(c[4]);
      t.eplx[k] = value(c[5]);
      t.bv[k] = value(c[6]);
      t.sp[k] = c[7] || "";
      t.hd[k] = c[8] ? Number(c[8]) : 0;
      if (c[9] || c[10] || c[11]) t.extra[k] = [c[9] || "", value(c[10]), c[11] || ""];
      t.byHip.set(t.hip[k], k);
      if (t.hd[k] && !t.byHd.has(t.hd[k])) t.byHd.set(t.hd[k], k);
      const key = cell(t.ra[k], t.dec[k]);
      let list = t.grid.get(key);
      if (!list) t.grid.set(key, list = []);
      list.push(k);
    }
    return t;
  });

  /** Hipparcos stars within `radius` degrees of ra, dec: [[index, separation], ...]. */
  function near(t, ra, dec, radius) {
    const out = [];
    const cos = Math.cos(Math.min(89.9, Math.abs(dec) + radius) / DEG);
    const span = radius / Math.max(0.001, cos);
    const columns = span >= 180 ? [...Array(360).keys()] : [];
    if (!columns.length) for (let r = Math.floor(ra - span); r <= Math.floor(ra + span); r += 1) columns.push(((r % 360) + 360) % 360);
    for (let d = Math.floor(dec - radius + 90); d <= Math.floor(dec + radius + 90); d += 1) {
      for (const r of new Set(columns)) {
        for (const k of t.grid.get(`${d}:${r}`) || []) {
          const sep = S.separation(ra, dec, t.ra[k], t.dec[k]);
          if (sep <= radius) out.push([k, sep]);
        }
      }
    }
    return out;
  }

  const lightYears = (plx) => (plx > 0 ? (1000 / plx) * S.LY_PER_PC : NaN);
  const round = (value, digits) => (Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null);

  /** The Hipparcos star the game put at this spot: within its rounding (1/32 ly, and a little), at a distance its
   *  parallax allows. {k, sep, ratio} or null. */
  function matchPosition(t, where) {
    const radius = Math.max(0.02, Math.atan(0.06 / where.ly) * DEG);
    let best = null;
    for (const [k, sep] of near(t, where.ra, where.dec, radius)) {
      const plx = t.plx[k];
      const eplx = Number.isFinite(t.eplx[k]) ? t.eplx[k] : 0;
      let score = sep / radius;
      if (plx > 0) {
        const ly = lightYears(plx);
        const low = Math.min(lightYears(plx + 3 * eplx), ly * 0.85);
        const high = plx - 3 * eplx > 0 ? Math.max(lightYears(plx - 3 * eplx), ly * 1.18) : Infinity;
        if (where.ly < low || where.ly > high) continue;
        score += Math.abs(Math.log(where.ly / ly));
      } else {
        score += 0.5;
      }
      score += (Number.isFinite(t.v[k]) ? t.v[k] : 15) / 1000;   // two stars in one spot: the brighter
      if (!best || score < best.score) best = {k, sep, score, ratio: plx > 0 ? where.ly / lightYears(plx) : null};
    }
    return best;
  }

  /** NASA's confirmed planets, by host: each host with its game coordinates. */
  const exoplanets = () => once("exoplanets", async () => {
    const data = await json("/data/exoplanets.json");
    const byName = new Map();
    const byHip = new Map();
    const byHd = new Map();
    for (const host of data.hosts) {
      host.ly = host.pc * S.LY_PER_PC;
      host.game = S.toGame(host.ra, host.dec, host.ly);
      byName.set(fold(host.name), host);
      if (host.hip) byHip.set(Number(String(host.hip).replace(/\D/g, "")), host);
      if (host.hd) byHd.set(Number(String(host.hd).replace(/\D/g, "")), host);
    }
    return {updated: data.updated, columns: data.columns, hosts: data.hosts, byName, byHip, byHd};
  });

  /** A planet row as an object: {letter, method, year, period_d, a_au, radius_earth, mass_earth, ...}. */
  const planet = (worlds, row) => Object.fromEntries(worlds.columns.map((key, index) => [key, row[index]]));

  /** NASA's short form of a game name: "Epsilon Eridani" -> "eps Eri", "51 Pegasi" -> "51 Peg". */
  function nasaNames(name, table) {
    const words = fold(name).split(" ");
    const out = new Set([fold(name)]);
    if (words.length >= 2) {
      const abbr = table.genitives.get(words.slice(1).join(" "));
      if (abbr) {
        const head = GREEK[words[0]] || (/^\d+$/.test(words[0]) ? words[0] : "");
        if (head) {
          out.add(fold(`${head} ${abbr}`));
          out.add(fold(`${head.replace(/\.$/, "")} ${abbr}`));
        }
      }
    }
    const gliese = name.match(/^(?:Gliese|GJ|Gl)\s*(\d+(?:\.\d+)?\s*[A-Z]?)$/i);
    if (gliese) out.add(fold(`GJ ${gliese[1]}`));
    return out;
  }

  /** The host whose planets these are, for a system: by its catalogue numbers, its name, or its place. */
  function matchWorld(worlds, table, system, where, star) {
    if (star?.hip && worlds.byHip.has(star.hip)) return worlds.byHip.get(star.hip);
    if (star?.hd && worlds.byHd.has(star.hd)) return worlds.byHd.get(star.hd);
    for (const name of nasaNames(system, table)) if (worlds.byName.has(name)) return worlds.byName.get(name);
    if (!where) return null;
    const radius = Math.max(0.05, Math.atan(0.3 / where.ly) * DEG);
    let best = null;
    for (const host of worlds.hosts) {
      if (Math.abs(host.dec - where.dec) > radius) continue;
      const sep = S.separation(where.ra, where.dec, host.ra, host.dec);
      const ratio = where.ly / host.ly;
      if (sep <= radius && ratio > 0.6 && ratio < 1.6 && (!best || sep < best.sep)) best = {host, sep};
    }
    return best?.host || null;
  }

  function starRow(t, k, named, bsc, table) {
    const hip = t.hip[k];
    const bright = t.hd[k] ? bsc.byHd.get(t.hd[k]) : null;
    const [varFlag, period, mult] = t.extra[k] || ["", NaN, ""];
    const plx = t.plx[k];
    const eplx = t.eplx[k];
    const name = named.byHip.get(hip) || {};
    const long = bright ? longName(bright[7], table) : "";
    return {
      hip, hd: t.hd[k] || null, hr: bright ? bright[0] : null, designation: bright ? bright[7] : "",
      long, name: name.name || "", note: name.note || "",
      ra: t.ra[k], dec: t.dec[k], v: round(t.v[k], 2), bv: round(t.bv[k], 3),
      sp: bright?.[6] || t.sp[k], words: S.spectralWords(bright?.[6] || t.sp[k]), letter: S.spectralLetter(bright?.[6] || t.sp[k]),
      plx: plx > 0 ? round(plx, 2) : null, eplx: round(eplx, 2), ly: plx > 0 ? lightYears(plx) : null,
      ly_low: plx > 0 && eplx > 0 ? lightYears(plx + eplx) : null, ly_high: plx - eplx > 0 ? lightYears(plx - eplx) : null,
      temperature: Number.isFinite(t.bv[k]) ? Math.round(S.temperature(t.bv[k]) / 10) * 10 : null,
      variable: varFlag === "3" ? "large" : varFlag === "2" ? "small" : "", period: Number.isFinite(period) ? period : null,
      multiple: Boolean(mult),
    };
  }

  /** The star at a Hipparcos number, as starRow describes it. */
  async function byHip(hip) {
    const [t, named, bsc, table] = await Promise.all([hipparcos(), names(), bright(), constellations()]);
    const k = t.byHip.get(Number(hip));
    return k === undefined ? null : starRow(t, k, named, bsc, table);
  }

  function byName(system, t, named, bsc) {
    const match = system.match(/^(HIP|HD|HR)\s*(\d+)\s*$/i);
    if (match) {
      const id = Number(match[2]);
      if (match[1].toUpperCase() === "HIP") return t.byHip.get(id);
      if (match[1].toUpperCase() === "HD") return t.byHd.get(id);
      const row = bsc.byHr.get(id);
      return row?.[1] ? t.byHd.get(row[1]) : undefined;
    }
    const proper = named.byName.get(fold(system));
    if (proper !== undefined) return t.byHip.get(proper);
    const row = bsc.byLong.get(fold(system));
    return row?.[1] ? t.byHd.get(row[1]) : undefined;
  }

  /** What the catalogues know about a system: {system, coords, sol, where, constellation, star, check, host,
   *  procedural}. `where` is its place in Earth's sky (ra, dec, l, b, ly from Sol). */
  async function identify(system, coords) {
    const [t, table, named, bsc, worlds] = await Promise.all([hipparcos(), constellations(), names(), bright(), exoplanets()]);
    const name = String(system || "").trim();
    let where = S.sky(coords);
    const special = SPECIAL[fold(name)];
    if (where && special) where = {...where, ...special};
    const result = {system: name, coords: coords || null, sol: false, where, constellation: null, star: null, check: null,
      host: null, procedural: S.procedural(name)};
    if (!where) {
      result.sol = fold(name) === "sol" || (Array.isArray(coords) && Math.hypot(...coords) < 1e-6);
      return result;
    }
    const abbr = S.constellation(where.ra, where.dec, table);
    result.constellation = abbr ? {abbr, name: table.names[abbr][0], genitive: table.names[abbr][1]} : null;
    let k = result.procedural ? undefined : byName(name, t, named, bsc);
    if (k !== undefined) {
      const ly = lightYears(t.plx[k]);
      result.check = {sep: S.separation(where.ra, where.dec, t.ra[k], t.dec[k]), ratio: ly ? where.ly / ly : null, by: "name"};
    } else if (!result.procedural) {
      const found = matchPosition(t, where);
      if (found) {
        k = found.k;
        result.check = {sep: found.sep, ratio: found.ratio, by: "position"};
      }
    }
    if (k !== undefined) {
      result.star = starRow(t, k, named, bsc, table);
      result.where = {...where, ra: result.star.ra, dec: result.star.dec};
      const real = S.constellation(result.star.ra, result.star.dec, table);
      if (real) result.constellation = {abbr: real, name: table.names[real][0], genitive: table.names[real][1]};
    }
    const host = result.procedural ? null : matchWorld(worlds, table, name, where, result.star);
    if (host) result.host = {...host, planets: host.planets.map((row) => planet(worlds, row))};
    return result;
  }

  /** The confirmed planet systems nearest a place: [{host, ly}] (`count` of them). */
  async function nearestWorlds(coords, count = 10) {
    const worlds = await exoplanets();
    return worlds.hosts.map((host) => ({host, ly: S.distance(coords, host.game)}))
      .sort((a, b) => a.ly - b.ly).slice(0, count);
  }

  /** Names the game might know a real star by, best first (for looking it up, or the galaxy map's search). */
  function gameNames(star, host) {
    const out = [];
    const add = (value) => { if (value && !out.includes(value)) out.push(value); };
    if (star) {
      add(star.name);
      add(star.long);
      add(`HIP ${star.hip}`);
      if (star.hd) add(`HD ${star.hd}`);
      if (star.hr) add(`HR ${star.hr}`);
    }
    if (host) {
      add(host.hip);
      add(host.hd);
      add(host.name.replace(/^GJ /, "Gliese "));
      add(host.name);
    }
    return out;
  }

  // -- what to say about it ------------------------------------------------------------------------------------------
  /** How bright it is from Earth: the catalogue's measured magnitude, or the game's star (its scan's absolute
   *  magnitude, else its class) at this distance, dimmed by dust. {mag, source, dust, absolute} or null. */
  function brightness(info, game = {}, options = {}) {
    if (info.star && S.finite(info.star.v)) return {mag: info.star.v, source: "catalogue", dust: 0, absolute: null};
    if (!info.star && info.host && S.finite(info.host.v)) return {mag: info.host.v, source: "nasa", dust: 0, absolute: null};
    if (!info.where || S.gameClass(game.type) === "H") return null;
    const absolute = S.finite(game.absolute) ? game.absolute : S.classAbsolute(game.type);
    if (!S.finite(absolute)) return null;
    const dust = options.dust === false ? 0 : S.dust(info.where.ly, info.where.b);
    return {mag: S.apparent(absolute, info.where.ly) + dust, source: S.finite(game.absolute) ? "scan" : "class", dust, absolute};
  }

  /** Its name as a line: "Sirius (Alpha Canis Majoris)", "Tau Ceti", "HIP 12345". */
  function title(info) {
    const star = info.star;
    if (!star) return info.system;
    const parts = [star.name, star.long].filter(Boolean);
    const main = parts[0] || info.system;
    const other = parts.slice(1).concat(main !== info.system && !parts.includes(info.system) ? [] : []).filter((item) => item !== main);
    return other.length ? `${main} (${other.join(", ")})` : main;
  }

  /** One sentence for where it is in Earth's sky and how it would look: for TALK, notifications and chat. */
  function sentence(info, game = {}, options = {}) {
    if (info.sol) return "We're at Sol: Earth's whole sky is around us.";
    if (!info.where) return "I don't know where we are yet.";
    const con = info.constellation ? info.constellation.name : "an unknown part of the sky";
    if (S.gameClass(game.type) === "H" && !info.star) {
      return `From Earth, ${info.system} lies in ${con}: a black hole, so there'd be nothing to see but what it does to the light around it.`;
    }
    const bright = brightness(info, game, options);
    if (!bright) return `From Earth, ${info.system} lies in ${con}, ${S.distanceText(info.where.ly, options.units)} away.`;
    const seen = S.verdict(bright.mag);
    return `From Earth, ${info.star ? title(info) : info.system} lies in ${con}, at magnitude ${S.magText(bright.mag)}: ${seen.text}.`;
  }

  /** What makes a host's planets worth a word: temperate, Earth-sized, giants. */
  function planetTags(row) {
    const tags = [];
    if (S.finite(row.eq_temp_k) && row.eq_temp_k >= 175 && row.eq_temp_k <= 320) tags.push("temperate");
    else if (S.finite(row.insolation) && row.insolation >= 0.25 && row.insolation <= 1.7) tags.push("temperate");
    if (S.finite(row.radius_earth) && row.radius_earth <= 1.6) tags.push("Earth-sized");
    else if (S.finite(row.radius_earth) && row.radius_earth <= 4) tags.push("super-Earth");
    else if (S.finite(row.radius_earth) && row.radius_earth >= 8) tags.push("giant");
    return tags;
  }

  /** A real star or planet host by name ("Vega", "HIP 91262", "Alpha Lyrae", "51 Peg", "TRAPPIST-1"), and where the
   *  game should have it: {name, coords} or null. */
  async function findStar(name) {
    const [t, named, bsc, worlds] = await Promise.all([hipparcos(), names(), bright(), exoplanets()]);
    const text = String(name || "").trim();
    const k = byName(text, t, named, bsc);
    if (k !== undefined && t.plx[k] > 0) return {name: text, coords: S.toGame(t.ra[k], t.dec[k], lightYears(t.plx[k]))};
    const host = worlds.byName.get(fold(text));
    return host ? {name: host.name, coords: host.game} : null;
  }

  /** Everything about a place, as plain data (what main.js keeps as "here", and the pages draw). */
  function describe(info, game = {}, options = {}) {
    const bright = brightness(info, game, options);
    return {
      system: info.system, coords: info.coords, sol: info.sol, procedural: info.procedural, where: info.where,
      constellation: info.constellation, star: info.star, check: info.check, host: info.host,
      game: {type: game.type || "", absolute: S.finite(game.absolute) ? game.absolute : null},
      bright, verdict: bright ? S.verdict(bright.mag) : null, title: title(info), sentence: sentence(info, game, options),
      best_month: info.where ? S.MONTHS[S.bestMonth(info.where.ra)] : "", earth: info.where ? S.earthView(info.where.dec) : null,
      matches: [], at: Date.now(),
    };
  }

  /** NASA's planets beside the game's: a game body whose orbit takes within 5% as long as a real planet's. */
  function matchPlanets(host, bodies) {
    const out = [];
    for (const real of host?.planets || []) {
      if (!S.finite(real.period_d)) continue;
      let best = null;
      for (const body of bodies) {
        if (!S.finite(body.period_d)) continue;
        const off = Math.abs(body.period_d / real.period_d - 1);
        if (off < 0.05 && (!best || off < best.off)) best = {body, off};
      }
      if (best) out.push({planet: `${host.name} ${real.letter}`, letter: real.letter, body: best.body.name,
        period_d: real.period_d, game_period_d: best.body.period_d});
    }
    return out;
  }

  root.RealSky = {setFetch, constellations, names, bright, hipparcos, exoplanets, identify, byHip, nearestWorlds, gameNames,
    brightness, title, sentence, planetTags, longName, nasaNames, near, lightYears, describe, matchPlanets, findStar};
})(typeof self !== "undefined" ? self : globalThis);
