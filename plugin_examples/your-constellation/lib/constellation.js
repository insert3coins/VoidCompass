// Your constellation: your journey drawn as constellations. Each play session gives one star: the system you lingered
// in longest (ten minutes at least; a session that never stopped gives none). Nine stars make a constellation, joined in
// the order you flew; then a new one begins, so your sky fills over the years. Each is named, with a short legend.
//
// The shape is your own: each line leaves its star on your real bearing, turned by the star's name, and grows with how
// far you went (softened, so one long haul doesn't flatten the rest). Now and then, as the star's name decides, a line
// branches from an earlier star instead, the way real constellations hang off one another. The same history always
// draws the same sky: this is the sky Void Compass drew on its own Constellation page, worked out the same way.
//
// Plain JavaScript with no Void Compass in it, so main.js (a Worker), the page and Node (the tests) all load it.
(function (root) {
  "use strict";

  const STARS_PER_CONSTELLATION = 9;
  const SESSION_GAP_S = 3 * 3600;   // a longer gap between arrivals: a new session
  const DWELL_CAP_S = 3 * 3600;     // a stay counted at most this long
  const LINGER_S = 10 * 60;         // shorter than this isn't lingering
  const ELITE_YEARS = 1286;         // the game's calendar runs this far ahead
  const DEG = Math.PI / 180;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const ADJECTIVES = ["Patient", "Wandering", "Quiet", "Long", "Faithful", "Distant", "Restless", "Silver", "Ember", "Hollow",
    "Second", "Drifting", "Lonely", "Slow", "Bright", "Sleeping", "Unfinished", "Weathered", "Gentle", "Stubborn"];
  const NOUNS = ["Kite", "Ladder", "Lantern", "Compass", "Heron", "Anchor", "Crown", "Thread", "Harp", "Wake",
    "Spindle", "Bridge", "Key", "Sail", "Bell", "Gate", "Moth", "Oar", "Feather", "Hound"];
  const LEGENDS = {
    normal: [
      "{count} stars, each a place you stayed longer than you had to. {brightest} held you longest.",
      "Drawn between {first} and {last}. Look for it whenever you've stopped to rest.",
      "It began at {first}. Sailors would have steered by {brightest}.",
      "{count} nights, {count} harbours. The brightest is {brightest}.",
      "A shape you made without meaning to, from {first} to {last}.",
      "Every star here is somewhere you chose to stay. {brightest} most of all.",
      "Some say it points the way home. It points to {last}.",
      "Traced over {span}. The old pilots would have named it after you.",
    ],
    weary: [
      "{count} places you stopped running. {brightest} kept you longest. I noticed.",
      "From {first} to {last}. It took {span}. It felt longer.",
      "{brightest} is the bright one. You stayed there. I waited there.",
      "{count} stars. Nobody else will ever see this shape. That seems right.",
      "It starts at {first}. Where it ends, we were both tired.",
      "Drawn over {span}, one rest at a time. The sky doesn't care. I do, a little.",
      "Look at it. {count} times you stopped. {count} times you went on anyway.",
      "If you squint it looks like something. Most things do, out here.",
    ],
  };
  const GREEK = ["α", "β", "γ", "δ", "ε", "ζ", "η", "θ", "ι", "κ", "λ", "μ"];
  // What a constellation's nights were mostly spent on, from the Captain's Log.
  const CHARACTERS = {
    pathfinder: "A pathfinder's constellation",
    gardener: "A gardener's constellation",
    scholar: "A scholar's constellation",
    survivor: "A survivor's constellation",
    wanderer: "A wanderer's constellation",
  };
  const LORE = {
    normal: {
      pathfinder: "{firsts} first discoveries are written into it: places nobody had named before you.",
      gardener: "{bio} living things were catalogued under it. It's a greener sky than most.",
      scholar: "{codex} new entries in your codex came from its nights.",
      survivor: "The ship was lost {deaths} times while it was drawn. Every star is somewhere you came back from.",
      wanderer: "{distance} light years of flying hold it together.",
    },
    weary: {
      pathfinder: "{firsts} first discoveries live in it. Nobody else will ever know what they looked like first.",
      gardener: "{bio} living things, catalogued. They didn't ask to be. Neither did I.",
      scholar: "{codex} codex entries. You learned things. I remembered them for you.",
      survivor: "We died {deaths} times making it. I'd rather the next one cost less.",
      wanderer: "{distance} light years. My circuits remember every one of them.",
    },
  };
  const SOURCES = ["session", "every"];
  const SHAPES = ["branching", "map"];

  // -- small things, as Python does them (the sky must come out as it always has) ------------------------------------
  const CRC = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();
  const encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

  /** A name folded for comparing, as Python's casefold() folds system names. */
  const fold = (text) => String(text ?? "").toLowerCase().replace(/ß/g, "ss");

  /** zlib's CRC-32 of the folded text: the seed for a star's turns and a constellation's name. */
  function seed(text) {
    const bytes = encoder ? encoder.encode(fold(text)) : Uint8Array.from(unescape(encodeURIComponent(fold(text))), (ch) => ch.charCodeAt(0));
    let crc = 0xFFFFFFFF;
    for (const byte of bytes) crc = CRC[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  /** Python's round(value, digits): an exact half goes to the even digit (game coordinates are 32nds of a light year,
   *  so exact halves are common). toFixed reads a number's exact decimal value, which finds them. */
  function pyRound(value, digits = 0) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    const exact = Math.abs(number).toFixed(Math.min(100, digits + 70)).replace(/\.?0+$/, "");
    const [whole, fraction = ""] = exact.split(".");
    if (fraction.length === digits + 1 && fraction.endsWith("5")) {
      const kept = digits ? `${whole}.${fraction.slice(0, digits)}` : whole;
      const magnitude = Number(kept.slice(-1)) % 2 === 0 ? Number(kept) : Number(kept) + 10 ** -digits;
      return (Math.sign(number) * Number(magnitude.toFixed(digits))) || 0;
    }
    return Number(number.toFixed(digits)) || 0;
  }

  /** Python's "{:.Nf}". */
  const pyFixed = (value, digits) => pyRound(value, digits).toFixed(digits);

  /** Python's sum() of floats, which compensates for rounding as it goes (Neumaier's way). */
  function pySum(values) {
    let sum = 0;
    let carry = 0;
    for (const value of values) {
      const next = sum + value;
      carry += Math.abs(sum) >= Math.abs(value) ? (sum - next) + value : (value - next) + sum;
      sum = next;
    }
    return carry && Number.isFinite(carry) ? sum + carry : sum;
  }

  const thousands = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const format = (template, fields) => template.replace(/\{(\w+)\}/g, (all, key) => (key in fields ? String(fields[key]) : all));
  const firstMax = (items, key) => items.reduce((best, item) => (key(item) > key(best) ? item : best));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const hasLine = (lines, a, b) => lines.some(([p, q]) => (p === a && q === b) || (p === b && q === a));

  /** Seconds since 1970 from a journal time ("2026-03-01T19:00:00Z"); null when it isn't one. */
  function epoch(stamp) {
    const value = Date.parse(String(stamp ?? ""));
    return Number.isFinite(value) ? value / 1000 : null;
  }

  function eliteDate(seconds) {
    const moment = new Date(seconds * 1000);
    return `${MONTHS[moment.getMonth()]} ${moment.getFullYear() + ELITE_YEARS}`;
  }

  function spanWords(seconds) {
    const days = Math.max(0, seconds) / 86400;
    if (days < 2) return "a day";
    if (days < 60) return `${pyRound(days)} days`;
    if (days < 730) return `${pyRound(days / 30.44)} months`;
    return `${pyRound(days / 365.25)} years`;
  }

  function flownText(seconds) {
    let minutes = pyRound(Math.max(0, seconds) / 60);
    if (minutes < 60) return minutes !== 1 ? `${minutes} minutes` : "A minute";
    const hours = Math.floor(minutes / 60);
    minutes %= 60;
    const head = hours === 1 ? "An hour" : `${hours} hours`;
    return minutes ? `${head} and ${minutes} minutes` : head;
  }

  function creditsText(value) {
    const number = Number(value || 0);
    if (number >= 1e9) return `${pyFixed(number / 1e9, 1)}B`;
    if (number >= 1e6) return `${pyFixed(number / 1e6, 1)}M`;
    if (number >= 1e3) return `${pyFixed(number / 1e3, 0)}K`;
    return thousands(pyFixed(number, 0));
  }

  /** The page's choices, from the plugin's settings: stars per constellation, how long a stay is, one star a session
   *  or every stay, and the shape. */
  function options(settings = {}) {
    const whole = (value, fallback, low, high) => {
      const number = Math.trunc(Number(value));
      return Math.max(low, Math.min(high, Number.isFinite(number) ? number : fallback));
    };
    const source = String(settings.source || "session").toLowerCase();
    const shape = String(settings.shape || "branching").toLowerCase();
    return {
      per: whole(settings.stars ?? STARS_PER_CONSTELLATION, STARS_PER_CONSTELLATION, 5, 12),
      linger_min: whole(settings.linger_min ?? LINGER_S / 60, LINGER_S / 60, 5, 60),
      source: SOURCES.includes(source) ? source : "session",
      shape: SHAPES.includes(shape) ? shape : "branching",
    };
  }

  // -- the stars -------------------------------------------------------------------------------------------------------
  /** One star per play session: the system lingered in longest (or, with `every`, each stay of `lingerS` or more).
   *  `rows` are arrivals, oldest first: [time, system, x, y, z, star class]. */
  function sessionStars(rows, lingerS = LINGER_S, every = false) {
    const stars = [];
    const session = [];
    const close = () => {
      if (!session.length) return;
      const stays = session.map(([when, row], index) => [
        index + 1 < session.length ? Math.min(DWELL_CAP_S, session[index + 1][0] - when) : 0, when, row]);
      let chosen = stays.filter((stay) => stay[0] >= lingerS);
      if (!every && chosen.length) chosen = [firstMax(chosen, (stay) => stay[0])];
      for (const [dwell, when, row] of chosen) {
        stars.push({system: String(row[1]), x: Number(row[2]), y: Number(row[3]), z: Number(row[4]), star: String(row[5] || ""),
          dwell: pyRound(dwell), at: when, session_start: session[0][0], jumps: session.length - 1});
      }
      session.length = 0;
    };
    let last = null;
    for (const row of rows || []) {
      const when = row ? epoch(row[0]) : null;
      if (when === null) continue;
      if (last !== null && when - last > SESSION_GAP_S) close();
      session.push([when, row]);
      last = when;
    }
    close();
    return stars;
  }

  /** Into [-0.9, 0.9] each way, the shape kept whole. */
  function fit(points) {
    const values = [...points.values()];
    const xs = values.length ? values.map((point) => point[0]) : [0];
    const ys = values.length ? values.map((point) => point[1]) : [0];
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const span = Math.max(maxX - minX, maxY - minY, 1e-6);
    const middle = [(maxX + minX) / 2, (maxY + minY) / 2];
    const out = new Map();
    for (const [key, [x, y]] of points) out.set(key, [pyRound((x - middle[0]) / span * 1.8, 4), pyRound((y - middle[1]) / span * 1.8, 4)]);
    return out;
  }

  /** True to the map: each star where it really is, seen from above the galaxy, its distance from the middle softened
   *  (so a long voyage and a cluster of nearby stops both read), joined in the order you flew. */
  function mapLayout(stars) {
    const points = new Map();
    const lines = [];
    const distinct = new Map();
    for (const star of stars) if (!distinct.has(fold(star.system))) distinct.set(fold(star.system), star);
    const cx = pySum([...distinct.values()].map((star) => star.x)) / Math.max(1, distinct.size);
    const cz = pySum([...distinct.values()].map((star) => star.z)) / Math.max(1, distinct.size);
    for (const [key, star] of distinct) {
      const dx = star.x - cx;
      const dz = star.z - cz;
      const r = Math.hypot(dx, dz);
      const soft = Math.log1p(r / 25.0);
      points.set(key, r > 1e-6 ? [dx / r * soft, dz / r * soft] : [0, 0]);
    }
    let previousKey = null;
    for (const star of stars) {
      const key = fold(star.system);
      if (previousKey && previousKey !== key && !hasLine(lines, previousKey, key)) lines.push([previousKey, key]);
      previousKey = key;
    }
    return [fit(points), lines];
  }

  /** Where each distinct star sits, in [-1, 1] each way, and the lines between them: the walk in the notes above. */
  function layout(stars) {
    const points = new Map();
    const lines = [];
    let heading = stars.length ? (seed(stars[0].system) % 360) * DEG : 0;
    let position = [0, 0];
    let previous = null;
    let previousKey = null;
    let longest = 1.0;
    for (let index = 1; index < stars.length; index += 1) {
      longest = Math.max(longest, dist([stars[index - 1].x, stars[index - 1].z], [stars[index].x, stars[index].z]));
    }
    for (const star of stars) {
      const key = fold(star.system);
      if (points.has(key)) {
        // Back to a star already drawn: a line home, and on from there.
        if (previousKey && previousKey !== key && !hasLine(lines, previousKey, key)) lines.push([previousKey, key]);
        position = points.get(key);
        previous = star;
        previousKey = key;
        continue;
      }
      let parent = previousKey;
      if (previous !== null) {
        const turnSeed = seed(star.system);
        if (points.size >= 3 && turnSeed % 4 === 0) {
          // A branch: from an earlier star, not the last one.
          parent = [...points.keys()][Math.floor(turnSeed / 4) % (points.size - 1)];
          position = points.get(parent);
          heading += (90 + Math.floor(turnSeed / 16) % 140) * DEG;
        }
        const dx = star.x - previous.x;
        const dz = star.z - previous.z;
        const distance = Math.hypot(dx, dz);
        const bearing = distance > 1 ? Math.atan2(dz, dx) : heading;
        const turn = Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading));
        const jitter = ((turnSeed % 1600) / 10.0 - 80.0) * DEG;
        heading += Math.max(-1.75, Math.min(1.75, turn)) * 0.5 + jitter;
        const length = 0.55 + 0.45 * Math.log1p(distance / 100.0) / Math.log1p(longest / 100.0);
        // Never onto (or beside) a star already drawn: turn, then reach further, until there's room.
        let candidate = position;
        for (let attempt = 0; attempt < 16; attempt += 1) {
          const reach = length * (1 + 0.25 * Math.floor(attempt / 8));
          candidate = [position[0] + Math.cos(heading) * reach, position[1] + Math.sin(heading) * reach];
          let room = true;
          for (const other of points.values()) {
            if (!(dist(candidate, other) > 0.5)) {
              room = false;
              break;
            }
          }
          if (room) break;
          heading += 43 * DEG;
        }
        position = candidate;
      }
      points.set(key, position);
      if (parent) lines.push([parent, key]);
      previous = star;
      previousKey = key;
    }
    return [fit(points), lines];
  }

  // -- the sky ---------------------------------------------------------------------------------------------------------
  /** The sky: constellations oldest first, the last one still growing. `sessions` (the Captain's Log's, newest first,
   *  as /log gives them), `postcards` ({id, title, at}) and `capsules` ({system}) give each star the nights behind it;
   *  `regionOf(centre)` names the galaxy's region a constellation lies over. */
  function constellations(rows, nature = "weary", choices = null, sessions = [], postcards = [], capsules = [], regionOf = null) {
    const chosen = choices || options({});
    const per = chosen.per;
    const stars = sessionStars(rows, chosen.linger_min * 60, chosen.source === "every");
    const groups = [];
    let current = [];
    let seen = new Set();
    for (const star of stars) {
      const key = fold(star.system);
      if (!seen.has(key) && seen.size >= per) {
        groups.push(current);
        current = [];
        seen = new Set();
      }
      current.push(star);
      seen.add(key);
    }
    if (current.length) groups.push(current);
    const legends = LEGENDS[nature === "weary" ? "weary" : "normal"];
    const taken = new Set();
    const sky = groups.map((group, index) => {
      const [points, lines] = chosen.shape === "map" ? mapLayout(group) : layout(group);
      const distinct = new Map();
      for (const star of group) {
        const key = fold(star.system);
        if (!distinct.has(key)) distinct.set(key, {...star, dwell: 0, visits: 0});
        const entry = distinct.get(key);
        entry.dwell += star.dwell;
        entry.visits += 1;
      }
      const brightest = firstMax([...distinct.values()], (star) => star.dwell);
      const nameSeed = seed(`${group[0].system}#${index}`);
      // No two constellations in one sky share a name.
      let name = "";
      for (let step = 0; step < ADJECTIVES.length * NOUNS.length; step += 1) {
        const turn = nameSeed + step * 7919;
        name = `The ${ADJECTIVES[turn % ADJECTIVES.length]} ${NOUNS[Math.floor(turn / ADJECTIVES.length) % NOUNS.length]}`;
        if (!taken.has(name)) break;
      }
      taken.add(name);
      const legend = format(legends[Math.floor(nameSeed / 7) % legends.length], {
        count: distinct.size, first: group[0].system, last: group[group.length - 1].system, brightest: brightest.system,
        span: spanWords(group[group.length - 1].at - group[0].session_start)});
      return {
        index: index + 1,
        name,
        legend,
        complete: distinct.size >= per || index < groups.length - 1,
        stars: [...distinct].map(([key, star]) => ({system: star.system, x: points.get(key)[0], y: points.get(key)[1], star: star.star,
          dwell: star.dwell, visits: star.visits})),
        lines,
        keys: [...distinct.keys()],
        from: eliteDate(group[0].session_start),
        to: eliteDate(group[group.length - 1].at),
        sessions: group.length,
      };
    });
    return deepen(sky, groups, nature, sessions, postcards, capsules, regionOf);
  }

  // -- the nights behind the stars, and the whole sky ------------------------------------------------------------------
  function sessionSpans(sessions) {
    const spans = [];
    for (const session of sessions || []) {
      if (!session || typeof session !== "object") continue;
      const start = epoch(session.started);
      if (start === null) continue;
      const end = epoch(session.ended) || start + 12 * 3600;
      spans.push([start, end, session]);
    }
    return spans.sort((a, b) => a[0] - b[0]);
  }

  function sessionFor(spans, moment) {
    return spans.find(([start, end]) => start - 60 <= moment && moment <= end + 60) || null;
  }

  const whole = (value) => Math.trunc(Number(value) || 0);

  /** The session a star was made in: when, how long, what happened. */
  function night(span, star, postcards) {
    const [start, end, session] = span || [star.session_start, star.at + star.dwell, {}];
    const figures = {
      jumps: whole(session.jumps || star.jumps || 0),
      distance: pyRound(Number(session.distance_ly || 0)),
      firsts: whole(session.first_discoveries),
      mapped: whole(session.dss_maps),
      bio: whole(session.bio_analyses),
      codex: whole(session.codex),
      rare: whole(session.rare_worlds),
      credits: whole(session.exploration_sales) + whole(session.biology_sales) + whole(session.trade_profit),
      deaths: whole(session.deaths),
    };
    const highlights = (session.highlights || [])
      .filter((item) => item && typeof item === "object" && ["RARE", "CODEX", "BIO"].includes(item.kind) && item.title)
      .map((item) => String(item.title));
    const cards = (postcards || [])
      .filter((card) => card && typeof card === "object" && start - 60 <= Number(card.at || 0) && Number(card.at || 0) <= end + 180)
      .slice(0, 4).map((card) => ({id: String(card.id), title: String(card.title || "")}));
    const moment = new Date(start * 1000);
    return {
      id: String(session.started || ""),
      date: `${moment.getDate()} ${MONTHS[moment.getMonth()].toUpperCase()} ${moment.getFullYear() + ELITE_YEARS}`,
      flown: flownText(end - start),
      ship: String(session.ship || ""),
      figures,
      highlights: highlights.slice(0, 3),
      postcards: cards,
    };
  }

  function character(totals) {
    const scores = {
      pathfinder: totals.firsts + totals.mapped * 2,
      gardener: totals.bio * 3,
      scholar: totals.codex * 3,
      survivor: totals.deaths >= 2 ? totals.deaths * 12 : 0,
      wanderer: totals.distance / 400.0,
    };
    const kind = firstMax(Object.keys(scores), (key) => scores[key]);
    return scores[kind] > 0 ? kind : "wanderer";
  }

  /** Each star's nights, designation and marks; each constellation's character, lore and region. */
  function deepen(sky, groups, nature, sessions, postcards, capsules, regionOf) {
    const spans = sessionSpans(sessions);
    const sealed = new Map();
    for (const capsule of capsules || []) {
      if (capsule && typeof capsule === "object" && capsule.system) sealed.set(fold(capsule.system), (sealed.get(fold(capsule.system)) || 0) + 1);
    }
    const lore = LORE[nature === "weary" ? "weary" : "normal"];
    sky.forEach((item, index) => {
      const group = groups[index];
      const nightsByKey = new Map();
      const seenSessions = new Set();
      const totals = {jumps: 0, distance: 0, firsts: 0, mapped: 0, bio: 0, codex: 0, rare: 0, credits: 0, deaths: 0};
      for (const star of group) {
        const evening = night(sessionFor(spans, star.at), star, postcards);
        const key = fold(star.system);
        if (!nightsByKey.has(key)) nightsByKey.set(key, []);
        nightsByKey.get(key).push(evening);
        const marker = evening.id || `${star.session_start}`;
        if (!seenSessions.has(marker)) {
          seenSessions.add(marker);
          for (const name of Object.keys(totals)) totals[name] += evening.figures[name];
        }
      }
      const ranked = [...item.stars].sort((a, b) => b.dwell - a.dwell);
      ranked.forEach((star, rank) => {
        const key = fold(star.system);
        const nights = [...(nightsByKey.get(key) || [])].reverse();
        star.designation = rank < GREEK.length ? GREEK[rank] : String(rank + 1);
        star.nights = nights.slice(0, 5);
        star.capsules = sealed.get(key) || 0;
        const marks = [];
        if (nights.some((evening) => evening.figures.firsts)) marks.push("first");
        if (nights.some((evening) => evening.figures.rare)) marks.push("rare");
        if (nights.some((evening) => evening.postcards.length)) marks.push("photo");
        if (star.capsules) marks.push("capsule");
        star.marks = marks;
      });
      const centre = [0, 0, 0];
      if (group.length) {
        for (const [axis, name] of ["x", "y", "z"].entries()) centre[axis] = pySum(group.map((star) => star[name])) / group.length;
      }
      const region = group.length && typeof regionOf === "function" ? regionOf(centre, index) : "";
      const kind = character(totals);
      let hours = 0;
      for (const star of item.stars) hours += star.dwell;
      Object.assign(item, {
        centre: centre.map((value) => pyRound(value, 1)),
        from_sol: pyRound(Math.hypot(...centre)),
        region: region || "",
        character: kind,
        epithet: CHARACTERS[kind],
        lore: format(lore[kind], {firsts: thousands(totals.firsts), bio: thousands(totals.bio), codex: thousands(totals.codex),
          deaths: totals.deaths, distance: thousands(totals.distance)}),
        totals: {...totals, credits_text: creditsText(totals.credits), hours: pyRound(hours / 3600, 1)},
      });
    });
    return sky;
  }

  /** The sky's own figures, for the top of the page. */
  function almanac(sky) {
    const stars = [];
    for (const item of sky) for (const star of item.stars) stars.push([item, star]);
    if (!stars.length) return {};
    const visits = new Map();
    for (const [, star] of stars) {
      const key = fold(star.system);
      if (!visits.has(key)) visits.set(key, {system: star.system, visits: 0, constellations: 0});
      visits.get(key).visits += star.visits;
      visits.get(key).constellations += 1;
    }
    const pole = [...visits.values()].reduce((best, entry) => (entry.visits > best.visits
      || (entry.visits === best.visits && entry.constellations > best.constellations) ? entry : best));
    const [brightestItem, brightest] = firstMax(stars, (pair) => pair[1].dwell);
    const farthest = firstMax(sky, (item) => item.from_sol || 0);
    let dwell = 0;
    for (const [, star] of stars) dwell += star.dwell;
    return {
      constellations: sky.length,
      complete: sky.filter((item) => item.complete).length,
      stars: stars.length,
      hours: pyRound(dwell / 3600, 1),
      pole_star: pole.visits > 1 ? pole : null,
      brightest: {system: brightest.system, hours: pyRound(brightest.dwell / 3600, 1), in: brightestItem.name},
      farthest: {name: farthest.name, ly: farthest.from_sol || 0, region: farthest.region || ""},
    };
  }

  /** The part of the day a session began in, for "tonight's star" and the like: not every flight is at night. */
  function partOfDay(moment) {
    const hour = moment.getHours();
    const part = hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "afternoon" : hour >= 17 && hour < 21 ? "evening" : "night";
    const when = part === "night" ? "tonight" : `this ${part}`;
    return {part, when, When: when[0].toUpperCase() + when.slice(1)};
  }

  /** This session's star so far: where you've stayed longest. `rows` oldest first; null when you aren't flying (no
   *  arrival in the last three hours). */
  function tonight(rows, lingerS = LINGER_S, now = Date.now() / 1000) {
    const session = [];
    let last = null;
    for (const row of rows || []) {
      const when = epoch(row?.[0]);
      if (when === null) continue;
      if (last !== null && when - last > SESSION_GAP_S) session.length = 0;
      session.push([when, row]);
      last = when;
    }
    if (!session.length || now - last > SESSION_GAP_S) return null;
    let best = null;
    session.forEach(([arrived, row], index) => {
      const left = index + 1 < session.length ? session[index + 1][0] : now;
      const stay = Math.max(0, Math.min(DWELL_CAP_S, left - arrived));
      if (best === null || stay > best[0]) best = [stay, String(row[1]), index + 1 === session.length];
    });
    return {system: best[1], minutes: pyRound(best[0] / 60), here: best[2], lingering: best[0] >= lingerS,
      when: partOfDay(new Date(session[0][0] * 1000)).When};
  }

  root.Constellation = {
    STARS_PER_CONSTELLATION, LINGER_S, ELITE_YEARS, GREEK, CHARACTERS, LEGENDS, LORE, ADJECTIVES, NOUNS,
    fold, seed, pyRound, epoch, eliteDate, flownText, creditsText, options, sessionStars, layout, mapLayout,
    constellations, almanac, tonight, partOfDay,
  };
})(typeof self !== "undefined" ? self : globalThis);
