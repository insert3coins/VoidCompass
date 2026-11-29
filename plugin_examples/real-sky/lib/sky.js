/* Real Sky's astronomy: where a place in the game sits in Earth's sky, and how it would look from there.
 *
 * The game's coordinates are light years from Sol, lined up with the galaxy: z points at Sagittarius A* (the galactic
 * centre), y to galactic north, and x the other way from the galaxy's spin. Turned into galactic coordinates, then
 * into Earth's equatorial ones (J2000: right ascension and declination), a place gets a spot in Earth's sky, a
 * constellation (the IAU's 1930 boundaries, as Roman 1987 lays them out) and, with its star's brightness, a magnitude.
 *
 * One thing found on the way: the game placed its real stars by putting their J2000 positions through the older
 * B1950 galactic matrix. Undone with that same matrix, real stars land within the game's own rounding of where the
 * catalogues put them (Polaris 0.003°, Betelgeuse 0.002°); with today's matrix they'd be up to a degree off.
 *
 * No browser needed: main.js (a Worker), the pages and Node all load it. Everything is on self.Sky. */
(function (root) {
  "use strict";
  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;
  const LY_PER_PC = 3.261563777;

  // ICRS (J2000) -> galactic, as the Hipparcos catalogue defines it: for the real Milky Way on a chart.
  const G = [[-0.0548755604162154, -0.8734370902348850, -0.4838350155487132],
             [+0.4941094278755837, -0.4448296299600112, +0.7469822444972189],
             [-0.8676661490190047, -0.1980763734312015, +0.4559837761750669]];
  // B1950 (FK4) -> galactic: what the game used, so what turns its coordinates back into Earth's sky.
  const GAME = [[-0.066988739415, -0.872755765852, -0.483538914632],
                [+0.492728466075, -0.450346958020, +0.744584633283],
                [-0.867600811151, -0.188374601723, +0.460199784784]];

  const finite = (value) => typeof value === "number" && Number.isFinite(value);
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  /** Where game coordinates [x, y, z] (ly from Sol) are in Earth's sky: ra and dec (degrees, J2000), galactic l and b,
   *  and ly from Sol. Null at Sol itself. */
  function sky(coords) {
    if (!Array.isArray(coords) || coords.length !== 3 || !coords.every(finite)) return null;
    const [x, y, z] = coords;
    const g = [z, -x, y];
    const ly = Math.hypot(g[0], g[1], g[2]);
    if (!(ly > 1e-6)) return null;
    const e = [0, 1, 2].map((col) => GAME[0][col] * g[0] + GAME[1][col] * g[1] + GAME[2][col] * g[2]);
    return {
      ra: (Math.atan2(e[1], e[0]) * DEG + 360) % 360,
      dec: Math.asin(clamp(e[2] / ly, -1, 1)) * DEG,
      l: (Math.atan2(g[1], g[0]) * DEG + 360) % 360,
      b: Math.asin(clamp(g[2] / ly, -1, 1)) * DEG,
      ly,
    };
  }

  /** The game's coordinates of a star at ra, dec (degrees, J2000), ly from Sol. */
  function toGame(ra, dec, ly) {
    const a = ra * RAD;
    const d = dec * RAD;
    const e = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
    const g = GAME.map((row) => (row[0] * e[0] + row[1] * e[1] + row[2] * e[2]) * ly);
    return [-g[1], g[2], g[0]];
  }

  const distance = (a, b) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : null);

  /** Degrees between two points of the sky. */
  function separation(ra1, dec1, ra2, dec2) {
    const a = Math.sin(((dec2 - dec1) * RAD) / 2) ** 2
      + Math.cos(dec1 * RAD) * Math.cos(dec2 * RAD) * Math.sin(((ra2 - ra1) * RAD) / 2) ** 2;
    return 2 * Math.asin(Math.min(1, Math.sqrt(a))) * DEG;
  }

  // -- constellations: the boundaries were drawn in 1875's coordinates, so a position goes back there first ----------
  const T_1875 = (2405889.258550475 - 2451545.0) / 36525;

  /** J2000 ra, dec (degrees) precessed to the equinox of B1875 (IAU 1976). */
  function precessTo1875(ra, dec) {
    const t = T_1875;
    const arc = RAD / 3600;
    const zeta = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3) * arc;
    const z = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3) * arc;
    const theta = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3) * arc;
    const a = ra * RAD;
    const d = dec * RAD;
    const A = Math.cos(d) * Math.sin(a + zeta);
    const B = Math.cos(theta) * Math.cos(d) * Math.cos(a + zeta) - Math.sin(theta) * Math.sin(d);
    const C = Math.sin(theta) * Math.cos(d) * Math.cos(a + zeta) + Math.cos(theta) * Math.sin(d);
    return [((Math.atan2(A, B) + z) * DEG + 360) % 360, Math.asin(clamp(C, -1, 1)) * DEG];
  }

  /** The constellation's abbreviation ("Lyr") at ra, dec (J2000 degrees), from data/constellations.json. */
  function constellation(ra, dec, table) {
    const [ra75, dec75] = precessTo1875(ra, dec);
    const hours = ra75 / 15;
    for (const [low, high, south, abbr] of table.roman) {
      if (dec75 >= south && hours >= low && hours < high) return abbr;
    }
    return null;
  }

  // -- brightness ------------------------------------------------------------------------------------------------
  /** Apparent magnitude of a star of absolute magnitude M, ly away. */
  const apparent = (absolute, ly) => absolute + 5 * Math.log10(ly / LY_PER_PC) - 5;
  const absoluteOf = (magnitude, ly) => magnitude - 5 * Math.log10(ly / LY_PER_PC) + 5;

  /** Roughly how much interstellar dust dims a star in visible light: 1.8 magnitudes a kiloparsec through a layer of
   *  dust about 110 parsecs thick, with Sol in it. An estimate: real dust is patchy. */
  function dust(ly, b) {
    const kpc = ly / LY_PER_PC / 1000;
    const per = 1.8;
    const thick = 0.11;
    const s = Math.abs(Math.sin(b * RAD));
    if (s < 1e-6) return per * kpc;
    return (per * thick / s) * (1 - Math.exp(-kpc * s / thick));
  }

  const APERTURES_CM = [4, 5, 6, 8, 10, 13, 15, 20, 25, 30, 35, 40];

  /** What it takes to see a star of this magnitude from Earth. */
  function verdict(magnitude) {
    if (!finite(magnitude)) return null;
    if (magnitude < 1.5) return {kind: "eye", short: "naked eye", text: "one of the brightest stars in Earth's night sky"};
    if (magnitude <= 3.5) return {kind: "eye", short: "naked eye", text: "easy to see with the naked eye, even from a town"};
    if (magnitude <= 6) return {kind: "eye", short: "naked eye", text: "visible to the naked eye from a dark site"};
    if (magnitude <= 9.5) return {kind: "binoculars", short: "binoculars", text: "too faint for the naked eye: binoculars show it"};
    if (magnitude <= 15.5) {
      // A telescope of aperture D millimetres shows stars to about magnitude 2.7 + 5 log10(D), by eye.
      const cm = Math.pow(10, (magnitude - 2.7) / 5) / 10;
      const size = APERTURES_CM.find((item) => item >= cm) || 40;
      return {kind: "telescope", short: `${size} cm telescope`, cm: size, text: `a ${size} cm backyard telescope shows it`};
    }
    if (magnitude <= 24) return {kind: "observatory", short: "observatory", text: "only a big observatory's camera could catch it"};
    if (magnitude <= 30) return {kind: "hubble", short: "Hubble", text: "only the Hubble Space Telescope could catch it"};
    if (magnitude <= 34) return {kind: "jwst", short: "JWST", text: "at the very edge of what JWST can see"};
    return {kind: "none", short: "invisible", text: "no telescope yet built could see it"};
  }

  // Typical absolute magnitudes by the game's star class, for a star nobody has scanned yet.
  const CLASS_ABSOLUTE = {O: -5, B: -1.5, A: 1.5, F: 3.2, G: 4.8, K: 6.5, M: 11, L: 15, T: 18, Y: 22, TTS: 4, AeBe: 0,
    W: -5, C: -2, S: -1.5, MS: -1.5, D: 12, N: 30};

  /** The game's star type ("K", "M_RedGiant", "DA", "A_BlueWhiteSuperGiant", "TTS") as a broad class. */
  function gameClass(type) {
    const text = String(type || "");
    if (!text) return "";
    if (/SuperGiant$/i.test(text)) return "supergiant:" + text[0];
    if (/Giant$/i.test(text)) return "giant:" + text[0];
    if (text === "TTS" || text === "AeBe" || text === "MS") return text;
    if (/^W/.test(text)) return "W";
    if (/^C/.test(text) && text !== "C") return "C";
    if (/^D/.test(text)) return "D";
    if (text === "H" || /BlackHole/i.test(text)) return "H";
    return text[0];
  }

  function classAbsolute(type) {
    const kind = gameClass(type);
    if (kind.startsWith("supergiant:")) return -7;
    if (kind.startsWith("giant:")) return kind.endsWith("M") ? -0.5 : 0.5;
    return CLASS_ABSOLUTE[kind] ?? null;
  }

  const CLASS_WORDS = {O: "a blue", B: "a blue-white", A: "a white", F: "a yellow-white", G: "a yellow", K: "an orange",
    M: "a red", L: "a brown dwarf", T: "a brown dwarf", Y: "a brown dwarf", D: "a white dwarf", N: "a neutron star", H: "a black hole",
    W: "a Wolf-Rayet star", C: "a carbon star", S: "an S-type star", MS: "an MS-type star", TTS: "a young T Tauri star",
    AeBe: "a young Herbig Ae/Be star"};
  // A type's luminosity class, the Roman numeral after its letter and number: "K2III" -> III.
  const LUMINOSITY_CLASS = /^[OBAFGKM][0-9.:+/-]*\s*(0|Ia\+?|Iab|Ib|III|II|IV|VI|V|I)?/;
  const LUMINOSITY = {"0": "supergiant", "Ia+": "supergiant", Ia: "supergiant", Iab: "supergiant", Ib: "supergiant", I: "supergiant",
    II: "bright giant", III: "giant", IV: "subgiant", V: "main-sequence star", VI: "subdwarf"};

  /** A spectral type ("A1V", "K2III", "DA2", "M4.5Ve") in words: "a white main-sequence star". */
  function spectralWords(sp) {
    const raw = String(sp || "").trim();
    const text = raw.replace(/^(sd|d|g|k|esd)(?=[OBAFGKM])/, "");
    if (!text) return "";
    if (/^D[ABOQZCX]?/.test(text)) return "a white dwarf";
    if (/^(WN|WC|WO|W)/.test(text)) return "a Wolf-Rayet star";
    if (/^(C|R|N)\d/.test(text) || /^C-/.test(text)) return "a carbon star";
    const letter = text[0];
    const colour = CLASS_WORDS[letter];
    if (!colour || !"OBAFGKM".includes(letter)) return "";
    const kind = /^(sd|esd)/.test(raw) ? "subdwarf" : LUMINOSITY[(text.match(LUMINOSITY_CLASS) || [])[1]] || "star";
    if (kind === "main-sequence star" && "KM".includes(letter)) return `${colour} dwarf`;
    return `${colour} ${kind}`;
  }

  /** The main letter of a real spectral type, to set beside the game's. */
  function spectralLetter(sp) {
    const text = String(sp || "").trim().replace(/^(sd|d|g|k|esd)(?=[OBAFGKM])/, "");
    if (/^D/.test(text)) return "D";
    if (/^W/.test(text)) return "W";
    return /^[OBAFGKMLTY]/.test(text) ? text[0] : "";
  }

  /** B-V colour index -> surface temperature, kelvin (Ballesteros 2012). */
  const temperature = (bv) => (finite(bv) ? 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)) : null);

  const COLOURS = [[-0.4, [155, 176, 255]], [0, [202, 215, 255]], [0.3, [248, 247, 255]], [0.6, [255, 244, 234]],
    [0.85, [255, 226, 196]], [1.2, [255, 204, 154]], [1.6, [255, 178, 118]], [2.0, [255, 155, 96]]];

  /** A star's colour as Earth sees it, from B-V: "rgb(r, g, b)". */
  function colour(bv) {
    if (!finite(bv)) return "rgb(230, 235, 245)";
    const value = clamp(bv, -0.4, 2.0);
    let index = COLOURS.findIndex(([at]) => at >= value);
    if (index <= 0) index = 1;
    const [a, ca] = COLOURS[index - 1];
    const [b, cb] = COLOURS[index];
    const f = (value - a) / (b - a || 1);
    return `rgb(${ca.map((channel, i) => Math.round(channel + (cb[i] - channel) * f)).join(", ")})`;
  }

  // -- when and where on Earth -------------------------------------------------------------------------------------
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
    "November", "December"];

  /** The month a star is highest at midnight: when the Sun is on the far side of the sky (0 = January). */
  function bestMonth(ra) {
    const sun = ((ra + 180) % 360) * RAD;
    const epsilon = 23.4393 * RAD;
    const longitude = (Math.atan2(Math.sin(sun), Math.cos(epsilon) * Math.cos(sun)) * DEG + 360) % 360;
    const day = Date.UTC(2001, 2, 20) + (longitude / 360) * 365.2422 * 86400000;
    return new Date(day).getUTCMonth();
  }

  /** Where on Earth it can be seen: it rises somewhere north of `rises_north_of` (a negative latitude is south), or south
   *  of `rises_south_of`; and it never sets beyond `never_sets_beyond` on its own side. */
  function earthView(dec) {
    const limit = 90 - Math.abs(dec);
    const north = dec >= 0;
    const fmt = (latitude) => `${Math.abs(latitude).toFixed(0)}°${latitude >= 0 ? "N" : "S"}`;
    return {
      everywhere: limit >= 89.5,
      rises: north ? `from everywhere north of ${fmt(-limit)}` : `from everywhere south of ${fmt(limit)}`,
      never_sets: limit < 89.5 ? (north ? `it never sets north of ${fmt(limit)}` : `it never sets south of ${fmt(-limit)}`) : "",
      hemisphere: Math.abs(dec) < 5 ? "both" : north ? "north" : "south",
    };
  }

  // -- writing it down ---------------------------------------------------------------------------------------------
  const pad = (value, size = 2) => String(value).padStart(size, "0");

  function raText(ra) {
    const seconds = Math.round((((ra % 360) + 360) % 360) / 15 * 3600);
    return `${Math.floor(seconds / 3600) % 24}h ${pad(Math.floor(seconds / 60) % 60)}m ${pad(seconds % 60)}s`;
  }

  function decText(dec) {
    const seconds = Math.round(Math.abs(dec) * 3600);
    return `${dec < 0 ? "−" : "+"}${Math.floor(seconds / 3600)}° ${pad(Math.floor(seconds / 60) % 60)}′ ${pad(seconds % 60)}″`;
  }

  const magText = (magnitude) => (finite(magnitude) ? (magnitude < 0 ? "−" : "") + Math.abs(magnitude).toFixed(magnitude < 10 && magnitude > -10 ? 2 : 1) : "?");

  /** A distance, in light years or parsecs. */
  function distanceText(ly, units = "Light years") {
    if (!finite(ly)) return "?";
    const parsecs = units === "Parsecs";
    const value = parsecs ? ly / LY_PER_PC : ly;
    const digits = value < 10 ? 2 : value < 1000 ? 1 : 0;
    return `${value.toLocaleString("en-GB", {minimumFractionDigits: digits, maximumFractionDigits: digits})} ${parsecs ? "pc" : "ly"}`;
  }

  // -- drawing the sky: Hammer-Aitoff, east to the left as a sky chart shows it -------------------------------------
  /** [x, y] in -2.83..2.83 and -1.41..1.41 for ra, dec (degrees) with ra `centre` in the middle. */
  function hammer(ra, dec, centre = 0) {
    let lambda = -(((ra - centre + 540) % 360) - 180) * RAD;
    const phi = dec * RAD;
    const k = Math.sqrt(1 + Math.cos(phi) * Math.cos(lambda / 2));
    return [(2 * Math.SQRT2 * Math.cos(phi) * Math.sin(lambda / 2)) / k, (Math.SQRT2 * Math.sin(phi)) / k];
  }

  /** The way back from a point of the chart to ra, dec; null off the chart's edge. */
  function unhammer(x, y, centre = 0) {
    if (x * x / 8 + y * y / 2 > 1) return null;
    const z = Math.sqrt(1 - (x / 4) ** 2 - (y / 2) ** 2);
    const lambda = 2 * Math.atan2(z * x, 2 * (2 * z * z - 1));
    const dec = Math.asin(clamp(z * y, -1, 1)) * DEG;
    return [((centre - lambda * DEG) % 360 + 360) % 360, dec];
  }

  /** Equatorial (ra, dec) of a galactic l, b: for drawing the Milky Way's plane. */
  function fromGalacticAngles(l, b) {
    const g = [Math.cos(b * RAD) * Math.cos(l * RAD), Math.cos(b * RAD) * Math.sin(l * RAD), Math.sin(b * RAD)];
    const e = [0, 1, 2].map((col) => G[0][col] * g[0] + G[1][col] * g[1] + G[2][col] * g[2]);
    return [(Math.atan2(e[1], e[0]) * DEG + 360) % 360, Math.asin(clamp(e[2], -1, 1)) * DEG];
  }

  const PROCEDURAL = /^[A-Za-z' ]+ [A-Z]{2}-[A-Z] [a-h](\d+-)?\d+$/;

  /** A name the game's Stellar Forge made ("Eol Prou RS-T d3-94"), as opposed to a catalogue's or a person's. */
  const procedural = (name) => PROCEDURAL.test(String(name || "").trim());

  const LANDMARKS = [
    {name: "Sagittarius A*", coords: [25.21875, -20.90625, 25899.96875], text: "The black hole at the heart of the galaxy"},
    {name: "Colonia", coords: [-9530.5, -910.28125, 19808.125], text: "The colony 22,000 ly from Sol"},
    {name: "Beagle Point", coords: [-1111.5625, -134.21875, 65269.75], text: "The far side of the galaxy"},
  ];

  root.Sky = {LY_PER_PC, MONTHS, LANDMARKS, sky, toGame, distance, separation, precessTo1875, constellation, apparent,
    absoluteOf, dust, verdict, gameClass, classAbsolute, spectralWords, spectralLetter, temperature, colour, bestMonth,
    earthView, raText, decText, magText, distanceText, hammer, unhammer, fromGalacticAngles, procedural, finite};
})(typeof self !== "undefined" ? self : globalThis);
