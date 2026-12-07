// Discovery Cards (5.8.8): every card's picture, painted on a canvas. The bodies keep their own colours (a
// red dwarf is red in every theme); the frame, the rarity and the lettering take the theme's. Each card's
// picture is seeded by its id, so a card always looks the same (life takes the colour you found it in).
// paintCard draws the whole card's face, 750 x 1050, and paintBack its back (the codex entry, its facts, your
// record), for the card view and for SAVE AS PICTURE and COPY. The rarer the card, the finer its frame.

export const CARD_W = 750;
export const CARD_H = 1050;
export const TIER_VARS = {common: "--muted", uncommon: "--green", rare: "--accent", epic: "--orange", legendary: "--yellow"};
const TIERS = ["common", "uncommon", "rare", "epic", "legendary"];
const TAU = Math.PI * 2;

// -- small helpers --------------------------------------------------------------------------------------------
function seeded(text) {
  let h = 2166136261;
  for (const ch of String(text || "")) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), h | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hex = (colour) => {
  const text = String(colour).replace("#", "");
  return [0, 2, 4].map((at) => parseInt(text.slice(at, at + 2), 16));
};
const rgba = (colour, alpha = 1) => { const [r, g, b] = hex(colour); return `rgba(${r},${g},${b},${alpha})`; };
// Towards white (amount > 0) or black (amount < 0).
function shade(colour, amount) {
  const [r, g, b] = hex(colour);
  const to = amount > 0 ? 255 : 0, k = Math.abs(amount);
  const part = (value) => Math.round(value + (to - value) * k).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}
function hueShift(colour, degrees) {
  let [r, g, b] = hex(colour).map((value) => value / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > .5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  h = (h + degrees / 360 + 1) % 1;
  const f = (n) => {
    const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function glow(ctx, x, y, r, colour, alpha = 1) {
  if (r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(colour, alpha));
  g.addColorStop(.35, rgba(colour, alpha * .35));
  g.addColorStop(1, rgba(colour, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function space(ctx, w, h, rnd, tint = "#1a2a4a") {
  const g = ctx.createLinearGradient(0, 0, w * .3, h);
  g.addColorStop(0, shade(tint, -.55));
  g.addColorStop(1, "#020306");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  glow(ctx, w * rnd(), h * rnd(), Math.max(w, h) * .7, hueShift(tint, rnd() * 80 - 40), .16);
  const count = Math.round(w * h / 700);
  for (let i = 0; i < count; i += 1) {
    const size = rnd() < .94 ? .5 + rnd() * .8 : 1.2 + rnd() * 1.2;
    ctx.fillStyle = `rgba(255,255,255,${(.25 + rnd() * .75).toFixed(2)})`;
    ctx.fillRect(w * rnd(), h * rnd(), size, size);
  }
}

// A sky and a stretch of ground, for what's found on a surface.
function ground(ctx, w, h, rnd, sky = "#24314a", soil = "#5a4a3c") {
  space(ctx, w, h, rnd, sky);
  const horizon = h * (.56 + rnd() * .06);
  const haze = ctx.createLinearGradient(0, horizon - h * .25, 0, horizon);
  haze.addColorStop(0, rgba(sky, 0));
  haze.addColorStop(1, rgba(shade(sky, .25), .55));
  ctx.fillStyle = haze;
  ctx.fillRect(0, horizon - h * .25, w, h * .25);
  if (rnd() < .7) {               // a moon or a parent in the sky
    const r = h * (.05 + rnd() * .09), x = w * (.15 + rnd() * .7), y = horizon * (.25 + rnd() * .4);
    const body = ctx.createRadialGradient(x - r * .4, y - r * .4, r * .1, x, y, r);
    body.addColorStop(0, shade(sky, .55));
    body.addColorStop(1, shade(sky, -.2));
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  for (let x = 0; x <= w; x += w / 24) ctx.lineTo(x, horizon - rnd() * h * .03);
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
  const land = ctx.createLinearGradient(0, horizon, 0, h);
  land.addColorStop(0, shade(soil, -.25));
  land.addColorStop(1, shade(soil, -.7));
  ctx.fillStyle = land;
  ctx.fill();
  for (let i = 0; i < 26; i += 1) {   // stones
    const y = horizon + (h - horizon) * Math.pow(rnd(), .7), s = (y - horizon) / (h - horizon);
    ctx.fillStyle = rgba(shade(soil, rnd() * .3 - .45), .8);
    ctx.beginPath(); ctx.ellipse(w * rnd(), y, 2 + s * 9 * rnd(), 1 + s * 4 * rnd(), 0, 0, TAU); ctx.fill();
  }
  return horizon;
}

// Where things stand on the ground: back to front, smaller and dimmer further off.
function spots(rnd, w, h, horizon, count) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const depth = i === count - 1 ? 1 : .25 + rnd() * .6;
    out.push({x: w * (.12 + rnd() * .76), y: horizon + (h - horizon) * (.15 + depth * .7), s: h * (.1 + depth * .2), depth});
  }
  if (count > 1) out[count - 1].x = w * (.38 + rnd() * .24);
  return out.sort((a, b) => a.y - b.y);
}

// -- stars ----------------------------------------------------------------------------------------------------
// look: [colour, size (of the shorter side), what else is drawn]
const STARS = {
  o: ["#9db4ff", .2], b: ["#aabfff", .2], a: ["#d7e2ff", .19], f: ["#f6f4ff", .18], g: ["#ffe9b8", .18],
  k: ["#ffc98a", .17], m: ["#ff8c5a", .15], l: ["#d4513a", .13], t: ["#a8456a", .12], y: ["#713a5c", .11],
  tts: ["#ffcf8a", .13, "dust"], aebe: ["#e6ecff", .16, "veil"],
  bsg: ["#a8bcff", .36, "giant"], asg: ["#dfe7ff", .36, "giant"], fsg: ["#fbf8ff", .36, "giant"], gsg: ["#ffe2a0", .36, "giant"],
  kg: ["#ffb874", .32, "giant"], mg: ["#ff7b4d", .34, "giant"], msg: ["#ff5a3a", .42, "giant"],
  c: ["#c4392a", .3, "soot"], s: ["#e2683e", .3, "giant"], w: ["#c4d4ff", .1, "shell"],
  d: ["#eef3ff", .045, "spikes"], n: ["#d4e4ff", .022, "jets"], h: ["#ff9a4a", .085, "hole"], smbh: ["#ffb060", .15, "hole"],
};

function blackHole(ctx, x, y, r, colour, rnd, big) {
  glow(ctx, x, y, r * (big ? 6 : 4.5), colour, big ? .4 : .22);
  const tilt = -.18 + rnd() * .1;
  const disc = (front) => {
    for (let i = 0; i < 22; i += 1) {
      const k = i / 21;
      ctx.strokeStyle = rgba(k < .3 ? "#fff4e0" : colour, (big ? .5 : .32) * (1 - k * .8));
      ctx.lineWidth = r * .09;
      ctx.beginPath();
      ctx.ellipse(x, y, r * (1.6 + k * 2.2), r * (.32 + k * .42), tilt, front ? 0 : Math.PI, front ? Math.PI : TAU);
      ctx.stroke();
    }
  };
  disc(false);
  ctx.strokeStyle = rgba("#fff1d6", big ? .9 : .65);   // the photon ring
  ctx.lineWidth = r * .1;
  ctx.beginPath(); ctx.arc(x, y, r * 1.12, 0, TAU); ctx.stroke();
  const lens = ctx.createRadialGradient(x, y, r * .9, x, y, r * 1.9);
  lens.addColorStop(0, rgba(colour, .7));
  lens.addColorStop(1, rgba(colour, 0));
  ctx.fillStyle = lens;
  ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, TAU); ctx.fill();
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  disc(true);
}

function starDisc(ctx, x, y, r, colour, rnd, spots = 0) {
  glow(ctx, x, y, r * 4, colour, .4);
  glow(ctx, x, y, r * 1.9, colour, .7);
  const g = ctx.createRadialGradient(x - r * .2, y - r * .2, 0, x, y, r);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(.45, shade(colour, .45));
  g.addColorStop(.85, colour);
  g.addColorStop(1, shade(colour, -.3));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  if (spots) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
    for (let i = 0; i < spots; i += 1) {
      const a = rnd() * TAU, d = rnd() * r * .8, s = r * (.02 + rnd() * .05);
      ctx.fillStyle = rgba(shade(colour, -.3), .14 + rnd() * .16);
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, s * 1.4, s, a, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
}

function spikes(ctx, x, y, length, colour) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const angle of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
    const long = angle % (Math.PI / 2) === 0 ? length : length * .45;
    const g = ctx.createLinearGradient(x - Math.cos(angle) * long, y - Math.sin(angle) * long, x + Math.cos(angle) * long, y + Math.sin(angle) * long);
    g.addColorStop(0, rgba(colour, 0)); g.addColorStop(.5, rgba(colour, .85)); g.addColorStop(1, rgba(colour, 0));
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(angle) * long, y - Math.sin(angle) * long);
    ctx.lineTo(x + Math.cos(angle) * long, y + Math.sin(angle) * long);
    ctx.stroke();
  }
  ctx.restore();
}

// Fine streamers of the star's own light round its disc.
function corona(ctx, x, y, r, colour, rnd, reach = 1) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 90; i += 1) {
    const a = rnd() * TAU, inner = r * .96, outer = r * (1.25 + Math.pow(rnd(), 2) * 1.3 * reach), bend = (rnd() - .5) * .25;
    const g = ctx.createLinearGradient(x + Math.cos(a) * inner, y + Math.sin(a) * inner, x + Math.cos(a) * outer, y + Math.sin(a) * outer);
    g.addColorStop(0, rgba(shade(colour, .3), .16 + rnd() * .14));
    g.addColorStop(1, rgba(colour, 0));
    ctx.strokeStyle = g;
    ctx.lineWidth = r * (.015 + rnd() * .035);
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    ctx.quadraticCurveTo(x + Math.cos(a + bend) * (inner + outer) / 2, y + Math.sin(a + bend) * (inner + outer) / 2,
      x + Math.cos(a + bend * 1.6) * outer, y + Math.sin(a + bend * 1.6) * outer);
    ctx.stroke();
  }
  ctx.restore();
}

function paintStar(ctx, w, h, look, rnd) {
  const [colour, size, extra] = STARS[look] || STARS.g;
  space(ctx, w, h, rnd, extra === "veil" ? "#3a2a5a" : "#14203a");
  const m = Math.min(w, h), x = w * (.5 + (rnd() - .5) * .12), y = h * (.5 + (rnd() - .5) * .1), r = m * size;
  if (extra === "hole") { blackHole(ctx, x, y, r, colour, rnd, look === "smbh"); return; }
  if (extra === "veil") {
    for (let i = 0; i < 14; i += 1) glow(ctx, x + (rnd() - .5) * w * .8, y + (rnd() - .5) * h * .7, m * (.15 + rnd() * .3), rnd() < .5 ? "#7a5ad0" : "#d06a9a", .22);
  }
  if (extra === "shell") {
    for (let i = 0; i < 40; i += 1) {
      const a = rnd() * TAU, d = m * (.3 + rnd() * .08);
      glow(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * .92, m * (.05 + rnd() * .08), rnd() < .5 ? "#5a8aff" : "#d05a8a", .3);
    }
  }
  if (extra === "dust") {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-.25);
    for (let i = 0; i < 260; i += 1) {
      const a = rnd() * TAU, d = r * (1.8 + rnd() * 2.4);
      if (Math.sin(a) < 0 && Math.abs(Math.cos(a)) < .5) continue;      // behind the star
      ctx.fillStyle = rgba(rnd() < .5 ? "#c98a5a" : "#8a6a4a", .25 + rnd() * .5);
      ctx.fillRect(Math.cos(a) * d, Math.sin(a) * d * .28, 1.6, 1.6);
    }
    ctx.restore();
  }
  if (extra === "soot") for (let i = 0; i < 18; i += 1) glow(ctx, x + (rnd() - .5) * r * 3, y + (rnd() - .5) * r * 3, r * (.4 + rnd() * .6), "#3a1410", .5);
  if (extra === "jets") {
    const angle = -1.1 + rnd() * .5;
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (const side of [1, -1]) {
      const ex = x + Math.cos(angle) * m * .62 * side, ey = y + Math.sin(angle) * m * .62 * side;
      const g = ctx.createLinearGradient(x, y, ex, ey);
      g.addColorStop(0, "rgba(200,225,255,.95)"); g.addColorStop(1, "rgba(120,160,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex + Math.cos(angle + Math.PI / 2) * m * .07, ey + Math.sin(angle + Math.PI / 2) * m * .07);
      ctx.lineTo(ex - Math.cos(angle + Math.PI / 2) * m * .07, ey - Math.sin(angle + Math.PI / 2) * m * .07);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    glow(ctx, x, y, m * .25, "#9ab8ff", .55);
  }
  const tone = look === "d" ? hueShift("#dfe9ff", rnd() * 60 - 30) : colour;     // white dwarfs differ a little
  if (look === "d") glow(ctx, x, y, m * .22, tone, .35);
  if (look !== "d" && look !== "n") corona(ctx, x, y, r, tone, rnd, extra === "giant" || extra === "soot" ? .55 : 1);
  starDisc(ctx, x, y, r, tone, rnd, extra === "giant" || extra === "soot" ? 6 : look === "g" || look === "k" ? 3 : 0);
  if (extra === "spikes" || extra === "jets" || extra === "shell") spikes(ctx, x, y, m * .38, tone);
}

// -- worlds ---------------------------------------------------------------------------------------------------
const WORLDS = {
  elw: {base: ["#3f86e0", "#0c2a66"], land: ["#4a8f4e", "#8f7f50", "#6a9a5a"], cloud: .75, air: "#8fd0ff"},
  ww: {base: ["#3a88e4", "#0a2d70"], cloud: .65, air: "#9ad6ff"},
  aw: {base: ["#c4a866", "#4d3f23"], land: ["#8a9a50", "#a08a50"], cloud: .45, air: "#e0c780"},
  hmc: {base: ["#a8876a", "#3b2c22"], craters: 22},
  rocky: {base: ["#97907f", "#2f2a25"], craters: 28},
  mr: {base: ["#77675e", "#1f1a18"], craters: 18, glint: "#e0a070"},
  icy: {base: ["#eef7fd", "#7b97ad"], craters: 10, cracks: "#7fb8e0"},
  rockyice: {base: ["#c3ccd2", "#4b555c"], craters: 16, cracks: "#9ab0c0"},
  gg1: {bands: ["#dcc69c", "#b8955f", "#efe2c0", "#a37b4b"]},
  gg2: {bands: ["#f3efe2", "#d6ceb5", "#fffaf0", "#c7bda2"]},
  gg3: {bands: ["#7ea6cb", "#5b84ae", "#a9c6e0", "#47698f"]},
  gg4: {bands: ["#6f665d", "#4a433d", "#887d71", "#3a342f"]},
  gg5: {bands: ["#8e4c3b", "#5e2e24", "#ab6851", "#4a221a"]},
  ggw: {bands: ["#72b6cc", "#3f8aa6", "#a2d6e0", "#2f6f86"]},
  gga: {bands: ["#dca660", "#b07a3a", "#f0c68c", "#8f5d2a"]},
  wg: {bands: ["#3e72c6", "#24509a", "#5d92de", "#18407a"], soft: true},
  wgl: {bands: ["#3ea2b6", "#24788a", "#70c4ca", "#1a5c6a"], soft: true},
  hrgg: {bands: ["#d9dfe5", "#b9c2cb", "#f0f2f5", "#a6afb8"]},
  hgg: {bands: ["#e6decd", "#c8bfac", "#f4eee1", "#b3a994"]},
  green: {bands: ["#7fd08a", "#4fa860", "#a6e8a8", "#3a8a4a"], soft: true},
};

function planet(ctx, x, y, r, look, rnd, tf = false) {
  const kind = WORLDS[look] || WORLDS.rocky;
  if (kind.air || tf) glow(ctx, x, y, r * 1.22, tf && !kind.air ? "#9fe8b8" : kind.air, .45);
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
  if (kind.bands) {
    ctx.fillStyle = kind.bands[0];
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    const tilt = (rnd() - .5) * .35;
    ctx.translate(x, y); ctx.rotate(tilt); ctx.translate(-x, -y);
    let top = y - r * 1.1;
    let index = 0;
    while (top < y + r * 1.1) {
      const height = r * (.05 + rnd() * .14), phase = rnd() * TAU, wave = r * (.01 + rnd() * .03);
      ctx.fillStyle = rgba(kind.bands[index % kind.bands.length], kind.soft ? .55 : .85);
      ctx.beginPath();
      for (let px = x - r * 1.2; px <= x + r * 1.2; px += r / 12) ctx.lineTo(px, top + Math.sin(px / r * 5 + phase) * wave);
      for (let px = x + r * 1.2; px >= x - r * 1.2; px -= r / 12) ctx.lineTo(px, top + height + Math.sin(px / r * 4 + phase) * wave);
      ctx.closePath(); ctx.fill();
      top += height; index += 1 + Math.floor(rnd() * 2);
    }
    if (rnd() < .55) {           // a storm
      const sx = x + (rnd() - .5) * r, sy = y + (rnd() - .2) * r * .6, sr = r * (.08 + rnd() * .08);
      ctx.fillStyle = rgba(shade(kind.bands[1], -.15), .9);
      ctx.beginPath(); ctx.ellipse(sx, sy, sr * 1.8, sr, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(shade(kind.bands[2], .2), .7); ctx.lineWidth = sr * .3; ctx.stroke();
    }
  } else {
    const base = ctx.createRadialGradient(x - r * .3, y - r * .3, r * .1, x, y, r);
    base.addColorStop(0, shade(kind.base[0], .15));
    base.addColorStop(1, kind.base[1]);
    ctx.fillStyle = base;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    for (let i = 0; i < (kind.land ? 9 : 0); i += 1) {
      const lx = x + (rnd() - .5) * r * 1.8, ly = y + (rnd() - .5) * r * 1.6, colour = kind.land[i % kind.land.length];
      for (let j = 0; j < 7; j += 1) {
        ctx.fillStyle = rgba(colour, .85);
        ctx.beginPath(); ctx.ellipse(lx + (rnd() - .5) * r * .4, ly + (rnd() - .5) * r * .3, r * (.06 + rnd() * .14), r * (.04 + rnd() * .1), rnd() * TAU, 0, TAU); ctx.fill();
      }
    }
    for (let i = 0; i < (kind.craters || 0); i += 1) {
      const cx = x + (rnd() - .5) * r * 2, cy = y + (rnd() - .5) * r * 2, cr = r * (.02 + Math.pow(rnd(), 3) * .16);
      ctx.fillStyle = rgba(shade(kind.base[0], -.35), .55);
      ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(shade(kind.base[0], .3), .45); ctx.lineWidth = Math.max(.8, cr * .18);
      ctx.beginPath(); ctx.arc(cx, cy, cr, Math.PI * .9, Math.PI * 1.9); ctx.stroke();
    }
    if (kind.cracks) {
      ctx.strokeStyle = rgba(kind.cracks, .6); ctx.lineWidth = Math.max(.8, r * .012);
      for (let i = 0; i < 12; i += 1) {
        let cx = x + (rnd() - .5) * r * 2, cy = y + (rnd() - .5) * r * 2;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        for (let j = 0; j < 6; j += 1) { cx += (rnd() - .5) * r * .35; cy += (rnd() - .5) * r * .35; ctx.lineTo(cx, cy); }
        ctx.stroke();
      }
    }
    if (kind.glint) for (let i = 0; i < 30; i += 1) {
      ctx.fillStyle = rgba(kind.glint, .5 * rnd());
      ctx.fillRect(x + (rnd() - .5) * r * 2, y + (rnd() - .5) * r * 2, 2, 2);
    }
    if (kind.cloud) {               // soft streaks of cloud
      for (let i = 0; i < 26; i += 1) {
        ctx.save();
        ctx.translate(x + (rnd() - .5) * r * 1.8, y + (rnd() - .5) * r * 1.9);
        ctx.rotate((rnd() - .5) * .5);
        ctx.scale(2.6 + rnd() * 2, 1);
        glow(ctx, 0, 0, r * (.05 + rnd() * .09), "#ffffff", kind.cloud * (.35 + rnd() * .45));
        ctx.restore();
      }
    }
  }
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
  const night = ctx.createLinearGradient(x - r * .7, y - r * .7, x + r * .9, y + r * .9);
  night.addColorStop(0, "rgba(0,0,0,0)"); night.addColorStop(.55, "rgba(0,0,0,.15)"); night.addColorStop(1, "rgba(0,0,0,.88)");
  ctx.fillStyle = night;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  const limb = ctx.createRadialGradient(x, y, r * .6, x, y, r);
  limb.addColorStop(0, "rgba(0,0,0,0)"); limb.addColorStop(1, "rgba(0,0,0,.45)");
  ctx.fillStyle = limb;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
  if (kind.air || tf) {
    ctx.strokeStyle = rgba(tf && !kind.air ? "#9fe8b8" : kind.air, .55);
    ctx.lineWidth = Math.max(1, r * .03);
    ctx.beginPath(); ctx.arc(x, y, r * 1.01, Math.PI * .85, Math.PI * 1.75); ctx.stroke();
  }
}

function paintWorld(ctx, w, h, art, rnd) {
  space(ctx, w, h, rnd);
  const m = Math.min(w, h);
  planet(ctx, w * .5, h * .53, m * (WORLDS[art.look]?.bands ? .4 : .36), art.look, rnd, art.tf);
  if (art.tf) {                     // terraformable: a thin terraforming ring of light
    ctx.strokeStyle = "rgba(159,232,184,.45)";
    ctx.setLineDash([m * .02, m * .015]);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(w * .5, h * .53, m * .47, m * .12, -.2, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
  }
}

// -- rings and belts ------------------------------------------------------------------------------------------
const RINGS = {icy: ["#e3f0fa", "#9fb9cc"], rocky: ["#b8956d", "#6d5440"], metalrich: ["#98887a", "#4f4640"], metalic: ["#cfd2d8", "#7c8088"]};

function paintRing(ctx, w, h, art, rnd) {
  const [light, dark] = RINGS[art.look] || RINGS.rocky;
  space(ctx, w, h, rnd);
  const m = Math.min(w, h);
  if (art.belt) {
    glow(ctx, w * .5, h * .38, m * .5, "#ffe8c0", .5);
    starDisc(ctx, w * .5, h * .38, m * .05, "#ffe8c0", rnd);
    const rocks = [];
    for (let i = 0; i < 170; i += 1) {
      const a = rnd() * TAU, d = .7 + rnd() * .6;
      const x = w * .5 + Math.cos(a) * w * .55 * d, y = h * .42 + Math.sin(a) * h * .22 * d;
      rocks.push({x, y, s: m * (.006 + Math.pow(rnd(), 3) * .05) * (.6 + (y / h)), turn: rnd() * TAU, tone: rnd()});
    }
    rocks.sort((a, b) => a.y - b.y);
    for (const rock of rocks) {
      ctx.save(); ctx.translate(rock.x, rock.y); ctx.rotate(rock.turn);
      ctx.beginPath();
      for (let k = 0; k < 7; k += 1) {
        const a = k / 7 * TAU, d = rock.s * (.7 + ((k * 37 + Math.round(rock.tone * 100)) % 10) / 22);
        ctx.lineTo(Math.cos(a) * d * 1.3, Math.sin(a) * d);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(-rock.s, -rock.s, rock.s, rock.s);
      g.addColorStop(0, shade(light, rock.tone * .2)); g.addColorStop(1, shade(dark, -.5));
      ctx.fillStyle = g; ctx.fill();
      ctx.restore();
    }
    return;
  }
  const x = w * .58, y = h * .5, r = m * .3, tilt = -.32;
  const band = (front) => {
    for (let i = 0; i < 70; i += 1) {
      const k = i / 69, gap = Math.abs(k - .62) < .03 || Math.abs(k - .3) < .015;
      if (gap) continue;
      ctx.strokeStyle = rgba(rnd() < .5 ? light : dark, .1 + rnd() * .3);
      ctx.lineWidth = m * .006;
      ctx.beginPath();
      ctx.ellipse(x, y, r * (1.35 + k * 1.15), r * (1.35 + k * 1.15) * .26, tilt, front ? 0 : Math.PI, front ? Math.PI : TAU);
      ctx.stroke();
    }
  };
  band(false);
  planet(ctx, x, y, r, ["gg1", "gg2", "gg3", "hgg", "gga", "rocky"][Math.floor(rnd() * 6)], rnd);
  band(true);
  if (art.look === "metalic" || art.look === "metalrich") for (let i = 0; i < 40; i += 1) {
    const a = rnd() * Math.PI, d = r * (1.4 + rnd() * 1.1), ex = Math.cos(a) * d, ey = Math.sin(a) * d * .26;
    ctx.fillStyle = `rgba(255,255,255,${(.4 + rnd() * .6).toFixed(2)})`;
    ctx.fillRect(x + ex * Math.cos(tilt) - ey * Math.sin(tilt), y + ex * Math.sin(tilt) + ey * Math.cos(tilt), 1.6, 1.6);
  }
}

// -- life -----------------------------------------------------------------------------------------------------
const LIFE = {
  Aleoida: ["rosette", "#7fbf6a"], "Amphora Plant": ["amphora", "#6ad0c4"], Anemone: ["anemone", "#e07ab8"],
  Bacterium: ["mat", "#9fd36a"], "Bark Mounds": ["mound", "#8f6e4c"], "Brain Tree": ["brain", "#d46a7a"],
  Cactoida: ["cactus", "#6aaa6a"], Clypeus: ["shield", "#c9b26a"], Concha: ["shell", "#e0a07a"],
  "Crystalline Shards": ["shards", "#9fe0ff"], Electricae: ["spark", "#8fb4ff"], Fonticulua: ["fronds", "#a0e0d0"],
  Frutexa: ["shrub", "#8fc46a"], Fumerola: ["chimney", "#d4b482"], Fungoida: ["caps", "#c88ad0"],
  Osseus: ["discs", "#e8dcc0"], Radicoida: ["roots", "#b47c5c"], Recepta: ["cups", "#d2c262"],
  "Sinuous Tubers": ["tubers", "#c86a9a"], Stratum: ["plates", "#a2c272"], Tubus: ["tubes", "#7ab2d2"],
  Tussock: ["tufts", "#bad272"],
};

function leaf(ctx, x, y, length, width, angle, colour) {
  const tx = x + Math.cos(angle) * length, ty = y + Math.sin(angle) * length;
  const nx = Math.cos(angle + Math.PI / 2) * width, ny = Math.sin(angle + Math.PI / 2) * width;
  const g = ctx.createLinearGradient(x, y, tx, ty);
  g.addColorStop(0, shade(colour, -.45)); g.addColorStop(1, shade(colour, .2));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo((x + tx) / 2 + nx, (y + ty) / 2 + ny, tx, ty);
  ctx.quadraticCurveTo((x + tx) / 2 - nx, (y + ty) / 2 - ny, x, y);
  ctx.fill();
}

function blob(ctx, x, y, rx, ry, colour, light = .3) {
  const g = ctx.createRadialGradient(x - rx * .35, y - ry * .4, Math.min(rx, ry) * .1, x, y, Math.max(rx, ry));
  g.addColorStop(0, shade(colour, light)); g.addColorStop(1, shade(colour, -.5));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
}

function stem(ctx, x, y, tx, ty, width, colour, bend = 0) {
  ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo((x + tx) / 2 + bend, (y + ty) / 2, tx, ty); ctx.stroke();
}

const GROWTH = {
  rosette(ctx, x, y, s, c, rnd) { for (let i = 0; i < 9; i += 1) leaf(ctx, x, y, s * (.6 + rnd() * .5), s * .12, -Math.PI * (.12 + i / 8 * .76), c); },
  amphora(ctx, x, y, s, c) {
    ctx.fillStyle = shade(c, -.3);
    ctx.beginPath(); ctx.moveTo(x - s * .12, y);
    ctx.bezierCurveTo(x - s * .45, y - s * .3, x - s * .3, y - s * .7, x - s * .1, y - s * .8);
    ctx.lineTo(x + s * .1, y - s * .8);
    ctx.bezierCurveTo(x + s * .3, y - s * .7, x + s * .45, y - s * .3, x + s * .12, y); ctx.fill();
    glow(ctx, x, y - s * .82, s * .35, c, .8);
  },
  anemone(ctx, x, y, s, c, rnd) {
    blob(ctx, x, y - s * .25, s * .3, s * .25, c);
    for (let i = 0; i < 14; i += 1) stem(ctx, x + (rnd() - .5) * s * .3, y - s * .4, x + (rnd() - .5) * s * .9, y - s * (.6 + rnd() * .3), s * .04, shade(c, .2), (rnd() - .5) * s * .3);
  },
  mat(ctx, x, y, s, c, rnd) {
    for (let i = 0; i < 70; i += 1) {
      const a = rnd() * TAU, d = Math.sqrt(rnd());
      ctx.fillStyle = rgba(shade(c, rnd() * .4 - .2), .7);
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * d * s * 1.1, y + Math.sin(a) * d * s * .16, s * .05, s * .025, 0, 0, TAU); ctx.fill();
    }
  },
  mound(ctx, x, y, s, c, rnd) { for (let i = 0; i < 5; i += 1) blob(ctx, x + (rnd() - .5) * s * .6, y - s * (.15 + rnd() * .25), s * (.18 + rnd() * .15), s * (.14 + rnd() * .12), c, .15); },
  brain(ctx, x, y, s, c, rnd) {
    stem(ctx, x, y, x, y - s * .45, s * .1, shade(c, -.45));
    blob(ctx, x, y - s * .65, s * .3, s * .24, c);
    ctx.strokeStyle = rgba(shade(c, -.4), .7); ctx.lineWidth = s * .02;
    for (let i = 0; i < 6; i += 1) { ctx.beginPath(); ctx.arc(x + (rnd() - .5) * s * .3, y - s * (.55 + rnd() * .2), s * (.05 + rnd() * .08), rnd() * 3, rnd() * 3 + 3); ctx.stroke(); }
  },
  cactus(ctx, x, y, s, c, rnd) {
    for (let i = 0; i < 3; i += 1) {
      const cx = x + (i - 1) * s * .22, top = y - s * (.5 + rnd() * .5), half = s * .08;
      const g = ctx.createLinearGradient(cx - half, 0, cx + half, 0);
      g.addColorStop(0, shade(c, .2)); g.addColorStop(1, shade(c, -.5));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(cx - half, y); ctx.lineTo(cx - half, top); ctx.arc(cx, top, half, Math.PI, 0); ctx.lineTo(cx + half, y); ctx.fill();
    }
  },
  shield(ctx, x, y, s, c, rnd) { for (let i = 0; i < 4; i += 1) { const cx = x + (rnd() - .5) * s * .9; blob(ctx, cx, y - s * .08, s * (.16 + rnd() * .1), s * .1, c, .4); } },
  shell(ctx, x, y, s, c) {
    ctx.save(); ctx.translate(x, y - s * .25);
    for (let k = 14; k > 0; k -= 1) {
      const a = k * .55, d = s * .025 * k;
      blob(ctx, Math.cos(a) * d * .6, Math.sin(a) * d * .5, s * .028 * k * .7, s * .022 * k * .7, k % 2 ? c : shade(c, -.15), .25);
    }
    ctx.restore();
  },
  shards(ctx, x, y, s, c, rnd) {
    for (let i = 0; i < 6; i += 1) {
      const a = -Math.PI / 2 + (rnd() - .5) * 1.2, len = s * (.4 + rnd() * .6), wid = s * .07;
      const tx = x + Math.cos(a) * len, ty = y + Math.sin(a) * len, nx = Math.cos(a + Math.PI / 2) * wid, ny = Math.sin(a + Math.PI / 2) * wid;
      ctx.fillStyle = rgba(shade(c, -.2), .85);
      ctx.beginPath(); ctx.moveTo(x + nx, y + ny); ctx.lineTo(tx, ty); ctx.lineTo(x - nx, y - ny); ctx.fill();
      ctx.fillStyle = rgba(shade(c, .5), .6);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.lineTo(x - nx, y - ny); ctx.fill();
    }
    glow(ctx, x, y - s * .3, s * .6, c, .35);
  },
  spark(ctx, x, y, s, c, rnd) {
    stem(ctx, x, y, x, y - s * .55, s * .03, shade(c, -.3));
    glow(ctx, x, y - s * .7, s * .5, c, .7);
    ctx.strokeStyle = rgba(shade(c, .5), .8); ctx.lineWidth = 1;
    for (let i = 0; i < 26; i += 1) {
      const a = rnd() * TAU, d = s * (.12 + rnd() * .18);
      ctx.beginPath(); ctx.moveTo(x, y - s * .7); ctx.lineTo(x + Math.cos(a) * d, y - s * .7 + Math.sin(a) * d); ctx.stroke();
    }
  },
  fronds(ctx, x, y, s, c, rnd) {
    for (let i = 0; i < 4; i += 1) {
      const a = -Math.PI / 2 + (i - 1.5) * .35, len = s * (.6 + rnd() * .3);
      for (let k = 0; k < 12; k += 1) {
        const px = x + Math.cos(a) * len * k / 12, py = y + Math.sin(a) * len * k / 12, side = s * .14 * (1 - k / 12);
        stem(ctx, px, py, px + side, py - side * .5, 1.4, shade(c, .1));
        stem(ctx, px, py, px - side, py - side * .5, 1.4, shade(c, .1));
      }
      stem(ctx, x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, s * .025, shade(c, -.2));
    }
  },
  shrub(ctx, x, y, s, c, rnd) {
    const grow = (px, py, a, len, depth) => {
      const tx = px + Math.cos(a) * len, ty = py + Math.sin(a) * len;
      stem(ctx, px, py, tx, ty, Math.max(1, depth * 1.4), shade(c, -.35));
      if (depth <= 1) { blob(ctx, tx, ty, s * .04, s * .03, c, .4); return; }
      for (let k = 0; k < 2 + (rnd() < .4 ? 1 : 0); k += 1) grow(tx, ty, a + (rnd() - .5) * 1.1, len * .7, depth - 1);
    };
    grow(x, y, -Math.PI / 2, s * .3, 5);
  },
  chimney(ctx, x, y, s, c, rnd) {
    const g = ctx.createLinearGradient(x - s * .1, 0, x + s * .1, 0);
    g.addColorStop(0, shade(c, .1)); g.addColorStop(1, shade(c, -.55));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x - s * .16, y); ctx.lineTo(x - s * .08, y - s * .7); ctx.lineTo(x + s * .08, y - s * .7); ctx.lineTo(x + s * .16, y); ctx.fill();
    for (let i = 0; i < 6; i += 1) blob(ctx, x + (rnd() - .5) * s * .2, y - s * (.7 + rnd() * .1), s * .06, s * .05, shade(c, .2));
    for (let i = 0; i < 6; i += 1) glow(ctx, x + (rnd() - .5) * s * .2, y - s * (.85 + i * .12), s * .14, "#ffffff", .12);
  },
  caps(ctx, x, y, s, c, rnd) {
    for (let i = 0; i < 3; i += 1) {
      const cx = x + (i - 1) * s * .25, top = y - s * (.3 + rnd() * .35), cap = s * (.13 + rnd() * .08);
      stem(ctx, cx, y, cx, top, s * .05, shade(c, .4));
      ctx.fillStyle = shade(c, -.1);
      ctx.beginPath(); ctx.ellipse(cx, top, cap, cap * .7, 0, Math.PI, TAU); ctx.fill();
      glow(ctx, cx, top - cap * .2, cap * 1.2, c, .3);
    }
  },
  discs(ctx, x, y, s, c, rnd) {
    for (let i = 0; i < 7; i += 1) {
      const dx = x + (rnd() - .5) * s * .5, dy = y - s * (.1 + i * .1);
      ctx.fillStyle = shade(c, -.1 - (i % 2) * .15);
      ctx.beginPath(); ctx.ellipse(dx, dy, s * (.18 - i * .012), s * .05, (rnd() - .5) * .5, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(shade(c, .4), .6); ctx.lineWidth = 1; ctx.stroke();
    }
  },
  roots(ctx, x, y, s, c, rnd) { for (let i = 0; i < 7; i += 1) stem(ctx, x + (rnd() - .5) * s * .2, y, x + (rnd() - .5) * s, y - s * (.15 + rnd() * .4), s * (.04 + rnd() * .04), shade(c, rnd() * .3 - .3), (rnd() - .5) * s * .5); },
  cups(ctx, x, y, s, c) {
    ctx.fillStyle = shade(c, -.35);
    ctx.beginPath(); ctx.moveTo(x - s * .3, y - s * .5); ctx.quadraticCurveTo(x, y + s * .1, x + s * .3, y - s * .5); ctx.fill();
    ctx.fillStyle = shade(c, .25);
    ctx.beginPath(); ctx.ellipse(x, y - s * .5, s * .3, s * .07, 0, 0, TAU); ctx.fill();
    glow(ctx, x, y - s * .52, s * .3, c, .5);
  },
  tubers(ctx, x, y, s, c, rnd) {
    for (let i = 0; i < 4; i += 1) {
      const sx = x + (i - 1.5) * s * .16, top = y - s * (.45 + rnd() * .35), sway = s * (.12 + rnd() * .12) * (i % 2 ? 1 : -1);
      ctx.strokeStyle = shade(c, -.15 - i * .06); ctx.lineWidth = s * .09; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(sx, y);
      ctx.bezierCurveTo(sx - sway, y - (y - top) * .35, sx + sway, y - (y - top) * .7, sx + sway * .3, top); ctx.stroke();
      blob(ctx, sx + sway * .3, top, s * .055, s * .055, shade(c, .15), .4);
    }
  },
  plates(ctx, x, y, s, c, rnd) {
    for (let i = 0; i < 12; i += 1) {
      const px = x + (rnd() - .5) * s * 1.4, py = y + (rnd() - .5) * s * .16;
      ctx.fillStyle = rgba(shade(c, rnd() * .3 - .25), .85);
      ctx.strokeStyle = rgba(shade(c, -.55), .9); ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 0; k < 6; k += 1) ctx.lineTo(px + Math.cos(k / 6 * TAU) * s * (.14 + rnd() * .1), py + Math.sin(k / 6 * TAU) * s * .06);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  },
  tubes(ctx, x, y, s, c, rnd) {
    for (let i = 0; i < 6; i += 1) {
      const tx = x + (rnd() - .5) * s * .5, top = y - s * (.4 + rnd() * .6);
      stem(ctx, tx, y, tx + (rnd() - .5) * s * .1, top, s * .05, shade(c, -.15));
      blob(ctx, tx, top, s * .045, s * .06, shade(c, .2), .5);
    }
  },
  tufts(ctx, x, y, s, c, rnd) { for (let i = 0; i < 26; i += 1) stem(ctx, x + (rnd() - .5) * s * .2, y, x + (rnd() - .5) * s * .8, y - s * (.3 + rnd() * .5), 1.6, shade(c, rnd() * .4 - .25), (rnd() - .5) * s * .3); },
};

// The colours the Codex names a variant by (and the older Latin ones), so life is drawn as you found it.
const VARIANT_COLOURS = {
  lime: "#a6e04a", green: "#5cc25a", red: "#d9483b", teal: "#2fa39a", yellow: "#e8d24a", emerald: "#2fbf73",
  mauve: "#c08ad0", turquoise: "#3fd0c8", grey: "#9aa3a8", orange: "#f08a3a", indigo: "#5a5ad8", amethyst: "#9a5ad0",
  sage: "#9ab88a", maroon: "#8a2a3a", ocher: "#c8963a", white: "#eef2f0", gold: "#e8b83a", aquamarine: "#6ae0c8",
  peach: "#f0b08a", cyan: "#4ad8f0", cobalt: "#3a5ae0", mulberry: "#a03a7a", magenta: "#e04ab0", blue: "#4a7ae0",
  albidum: "#eef0ea", blatteum: "#8a3a8a", caeruleum: "#4a8ae0", lindigoticum: "#4a4ab8", prasinum: "#6ab04a",
  roseum: "#e88aaa", violaceum: "#8a4ad0", viride: "#4ac06a", aureum: "#e8c04a", gypseeum: "#e8e0d0",
  lividum: "#7a8aa8", ostrinum: "#a03a8a", puniceum: "#d03a4a", rubeum: "#c8302a", croceum: "#f0a030", luteolum: "#e8d84a",
};
// The sky a species grows under, by the air it needs (journal names).
const AIR_SKY = {
  CarbonDioxide: "#5a4632", CarbonDioxideRich: "#64482e", SulphurDioxide: "#5e5a26", Ammonia: "#5a4a28", Water: "#2a4a6e",
  WaterRich: "#2a527a", Argon: "#3a3a6e", ArgonRich: "#44407a", Neon: "#6a2e52", NeonRich: "#74305a", Nitrogen: "#2c3c70",
  Oxygen: "#2a5a80", Methane: "#2a5a5a", MethaneRich: "#2e6460", Helium: "#4a4a5e", None: "#0a0d16",
};

function variantColour(name) {
  for (const word of String(name || "").toLowerCase().split(/[^a-z]+/)) if (VARIANT_COLOURS[word]) return VARIANT_COLOURS[word];
  return "";
}

function paintLife(ctx, w, h, art, rnd, id, variant = "") {
  const [growth, base] = LIFE[art.genus] || ["tufts", "#9fd36a"];
  const colour = variantColour(variant) || hueShift(base, (seeded(id)() - .5) * 70);
  const sky = AIR_SKY[(art.air || [])[0]] || hueShift("#2a3a5a", rnd() * 120 - 60);
  const horizon = ground(ctx, w, h, rnd, sky, hueShift("#5a4a3c", rnd() * 50 - 25));
  const lit = /bioluminescent/i.test(variant);
  for (const spot of spots(rnd, w, h, horizon, growth === "mat" || growth === "plates" ? 3 : 4)) {
    ctx.save();
    ctx.globalAlpha = .55 + spot.depth * .45;
    if (lit) glow(ctx, spot.x, spot.y - spot.s * .4, spot.s * 1.1, colour, .35);
    GROWTH[growth](ctx, spot.x, spot.y, spot.s * 1.4, colour, rnd);
    ctx.restore();
  }
}

// -- phenomena and landmarks ----------------------------------------------------------------------------------
function cloud(ctx, w, h, rnd, colours, count = 60) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < count; i += 1) {
    const a = rnd() * TAU, d = Math.pow(rnd(), .7) * Math.min(w, h) * .45;
    glow(ctx, w / 2 + Math.cos(a) * d * 1.3, h / 2 + Math.sin(a) * d, Math.min(w, h) * (.08 + rnd() * .22), colours[i % colours.length], .16);
  }
  ctx.restore();
}

function lightning(ctx, x, y, length, rnd) {
  ctx.save();
  ctx.strokeStyle = "rgba(220,235,255,.9)"; ctx.lineWidth = 1.6;
  ctx.shadowColor = "#9fc4ff"; ctx.shadowBlur = 10;
  ctx.beginPath(); ctx.moveTo(x, y);
  let px = x, py = y;
  for (let i = 0; i < 9; i += 1) { px += (rnd() - .5) * length * .35; py += length / 9; ctx.lineTo(px, py); }
  ctx.stroke();
  ctx.restore();
}

function monolith(ctx, x, y, s, rnd) {
  ctx.fillStyle = "#1d2228";
  ctx.beginPath(); ctx.moveTo(x - s * .14, y); ctx.lineTo(x - s * .09, y - s); ctx.lineTo(x + s * .02, y - s * 1.08); ctx.lineTo(x + s * .14, y); ctx.fill();
  ctx.strokeStyle = "rgba(90,200,255,.85)"; ctx.lineWidth = 1.5; ctx.shadowColor = "#5ac8ff"; ctx.shadowBlur = 8;
  for (let i = 0; i < 6; i += 1) {
    const gy = y - s * (.2 + i * .13), gx = x - s * .05 + (rnd() - .5) * s * .05;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + s * .06, gy - s * .03); ctx.lineTo(gx + s * .04, gy - s * .07); ctx.stroke();
  }
  ctx.shadowBlur = 0;
}

function thargoid(ctx, x, y, r, rnd, petals = [0, 1, 2, 3, 4, 5, 6, 7]) {
  glow(ctx, x, y, r * 2.2, "#5aff8a", petals.length < 8 ? .08 : .25);
  for (const i of petals) {
    const a = i / 8 * TAU + .2;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = "#151a17"; ctx.strokeStyle = "rgba(110,255,150,.6)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(r * .25, -r * .12); ctx.quadraticCurveTo(r * 1.1, -r * .3, r * 1.05, 0); ctx.quadraticCurveTo(r * 1.1, r * .3, r * .25, r * .12); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  blob(ctx, x, y, r * .3, r * .3, "#2f4a38", .2);
  if (petals.length === 8) glow(ctx, x, y, r * .35, "#7aff9a", .6 + rnd() * .2);
}

// A Coriolis-like station: a cuboctahedron, turned, with its letterbox lit.
const CUBOCTAHEDRON = [[1, 1, 0], [1, -1, 0], [-1, 1, 0], [-1, -1, 0], [1, 0, 1], [1, 0, -1], [-1, 0, 1], [-1, 0, -1],
  [0, 1, 1], [0, 1, -1], [0, -1, 1], [0, -1, -1]];

// A scout: a long dark body, four claws reaching forward, lights along it.
function scout(ctx, x, y, r, light) {
  glow(ctx, x, y, r * 2.4, light, .2);
  ctx.lineCap = "round";
  for (const side of [-1, 1]) for (const k of [.35, .8]) {
    for (const [colour, width] of [[rgba(light, .45), r * .12 + 3], ["#141a16", r * .12]]) {
      ctx.strokeStyle = colour; ctx.lineWidth = width;
      ctx.beginPath(); ctx.moveTo(x - r * .2, y + side * r * .1);
      ctx.quadraticCurveTo(x + r * k, y + side * r * (.9 - k * .4), x + r * (1.1 + k * .2), y + side * r * (.25 + k * .1)); ctx.stroke();
    }
  }
  ctx.fillStyle = "#1a221c";
  ctx.beginPath(); ctx.ellipse(x - r * .2, y, r * .75, r * .26, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = rgba(light, .7); ctx.lineWidth = 1.2; ctx.stroke();
  for (const k of [-.6, -.2, .2]) glow(ctx, x + r * k, y, r * .14, light, .9);
}

// Thargoid growth on the ground: spikes (barnacles), branches (coral) or towers (spires).
function thargoidGround(ctx, x, y, s, rnd, kind) {
  const tall = kind === "spire" ? 2.4 : 1;
  for (let i = 0; i < (kind === "spire" ? 3 : 7); i += 1) {
    const bx = x + (rnd() - .5) * s * (kind === "spire" ? .5 : .8), top = y - s * tall * (.35 + rnd() * .6), half = s * (kind === "spire" ? .1 : .07);
    ctx.fillStyle = "#18201a";
    ctx.beginPath(); ctx.moveTo(bx - half, y); ctx.quadraticCurveTo(bx - half * .3, (y + top) / 2, bx + (rnd() - .5) * s * .15, top);
    ctx.quadraticCurveTo(bx + half * .3, (y + top) / 2, bx + half, y); ctx.fill();
    ctx.strokeStyle = "rgba(110,255,150,.45)"; ctx.lineWidth = 1; ctx.stroke();
    if (kind === "coral") for (let k = 0; k < 3; k += 1) stem(ctx, bx, y - (y - top) * (.3 + k * .2), bx + (rnd() - .5) * s * .4, top + (y - top) * k * .2, 2, "#18201a");
    glow(ctx, bx, top, s * .1, "#7aff9a", .55);
  }
}

function station(ctx, x, y, s, turn) {
  const points = [];
  for (const [a, b, c] of CUBOCTAHEDRON) {
    const x1 = a * Math.cos(turn) - c * Math.sin(turn), z1 = a * Math.sin(turn) + c * Math.cos(turn);
    const y1 = b * Math.cos(.45) - z1 * Math.sin(.45), z2 = b * Math.sin(.45) + z1 * Math.cos(.45);
    points.push([x + x1 * s, y + y1 * s, z2]);
  }
  const hull = points.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of hull) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (const p of hull.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  const outline = lower.slice(0, -1).concat(upper.slice(0, -1));
  const g = ctx.createLinearGradient(x - s, y - s, x + s, y + s);
  g.addColorStop(0, "#9aa6b2"); g.addColorStop(1, "#2a3038");
  ctx.fillStyle = g;
  ctx.beginPath(); outline.forEach(([px, py]) => ctx.lineTo(px, py)); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(220,235,245,.55)"; ctx.lineWidth = 1.2;
  for (let i = 0; i < points.length; i += 1) for (let j = i + 1; j < points.length; j += 1) {
    const gap = CUBOCTAHEDRON[i].reduce((sum, value, k) => sum + (value - CUBOCTAHEDRON[j][k]) ** 2, 0);
    const [a, b] = [points[i], points[j]];
    if (gap === 2 && a[2] + b[2] > -.4) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
  }
  ctx.fillStyle = "rgba(120,220,255,.9)";
  ctx.fillRect(x - s * .18, y - s * .05, s * .36, s * .1);
  glow(ctx, x, y, s * .4, "#7fd8ff", .35);
}

const NEBULA = [["#5a8aff", "#8a6aff", "#3ac8ff"], ["#ff6a4a", "#ffa060", "#d04a8a"], ["#4ad0a0", "#3a8aff", "#a0ffd0"], ["#d05aa0", "#5a6aff", "#ff9ad0"]];

function paintPhenomenon(ctx, w, h, look, rnd, name) {
  const m = Math.min(w, h);
  const hue = rnd() * 360;
  if (look === "cloud" || look === "storm") {
    space(ctx, w, h, rnd, look === "storm" ? "#2a1a3a" : "#1a2a4a");
    cloud(ctx, w, h, rnd, [hueShift("#d05a8a", hue), hueShift("#5a8aff", hue), hueShift("#ffd27a", hue)], look === "storm" ? 80 : 60);
    if (look === "storm") for (let i = 0; i < 3; i += 1) lightning(ctx, w * (.25 + rnd() * .5), h * (.15 + rnd() * .2), h * .5, rnd);
    return;
  }
  if (look === "anomaly") {
    space(ctx, w, h, rnd, "#1a1a3a");
    const colour = hueShift("#7f9fff", hue);
    glow(ctx, w / 2, h / 2, m * .55, colour, .5);
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 7; i += 1) {
      ctx.strokeStyle = rgba(shade(colour, .3), .35); ctx.lineWidth = 1.5 + rnd() * 2;
      ctx.beginPath(); ctx.ellipse(w / 2, h / 2, m * (.18 + rnd() * .2), m * (.05 + rnd() * .12), rnd() * Math.PI, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    glow(ctx, w / 2, h / 2, m * .14, "#ffffff", .9);
    return;
  }
  if (look === "mollusc") {
    space(ctx, w, h, rnd, "#1a2a3a");
    const colour = hueShift("#6ad0ff", hue), x = w / 2, y = h * .42, r = m * .2;
    for (let i = 0; i < 9; i += 1) stem(ctx, x + (i - 4) * r * .18, y + r * .3, x + (i - 4) * r * .3 + (rnd() - .5) * r, y + r * (1.4 + rnd() * .8), 2, rgba(colour, .45), (rnd() - .5) * r);
    glow(ctx, x, y, r * 2, colour, .3);
    ctx.fillStyle = rgba(colour, .45);
    ctx.beginPath(); ctx.ellipse(x, y + r * .3, r, r * 1.05, 0, Math.PI, TAU); ctx.fill();
    glow(ctx, x, y - r * .1, r * .45, "#ffffff", .5);
    return;
  }
  if (look === "crystal" || look === "sphere" || look === "pod") {
    space(ctx, w, h, rnd, "#16243a");
    const text = String(name || "");
    const colour = /ice/i.test(text) ? "#bfe8ff" : /silicate/i.test(text) ? "#e6c47a" : /metallic/i.test(text) ? "#c4a6ea"
      : /calcite/i.test(text) ? "#f2e0d2" : look === "sphere" ? "#a6d6a0" : hueShift("#d07a5a", hue);
    if (look === "crystal") {
      ctx.save(); ctx.translate(w / 2, h / 2);
      for (let i = 0; i < 9; i += 1) {
        ctx.rotate(rnd() * TAU);
        const len = m * (.15 + rnd() * .3), wid = m * (.03 + rnd() * .03);
        ctx.fillStyle = rgba(colour, .55); ctx.strokeStyle = rgba(shade(colour, .5), .8); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, -wid); ctx.lineTo(len, -wid * .6); ctx.lineTo(len + wid, 0); ctx.lineTo(len, wid * .6); ctx.lineTo(0, wid); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
      glow(ctx, w / 2, h / 2, m * .3, colour, .45);
    } else if (look === "sphere") {
      for (let i = 0; i < 6; i += 1) blob(ctx, w * (.2 + rnd() * .6), h * (.25 + rnd() * .5), m * (.05 + rnd() * .1), m * (.05 + rnd() * .1), colour, .5);
    } else {
      glow(ctx, w / 2, h / 2, m * .45, colour, .3);
      blob(ctx, w / 2, h / 2, m * .2, m * .27, colour, .3);
      ctx.strokeStyle = rgba(shade(colour, .5), .6); ctx.lineWidth = 1.5;
      for (let i = -3; i <= 3; i += 1) { ctx.beginPath(); ctx.ellipse(w / 2, h / 2, Math.abs(i) * m * .055 + 1, m * .27, 0, 0, TAU); ctx.stroke(); }
    }
    return;
  }
  if (look === "guardian") {
    const horizon = ground(ctx, w, h, rnd, "#1e2a3e", "#4a4a52");
    for (const spot of spots(rnd, w, h, horizon, 3)) monolith(ctx, spot.x, spot.y, spot.s * 2.2, rnd);
    return;
  }
  if (look === "thargoid") {
    const text = String(name || "").toLowerCase();
    const growth = /barnacle|coral|spire/.exec(text);
    if (growth) {
      const horizon = ground(ctx, w, h, rnd, "#13261a", "#3a3a30");
      for (const spot of spots(rnd, w, h, horizon, growth[0] === "spire" ? 2 : 3)) thargoidGround(ctx, spot.x, spot.y, spot.s * 1.8, rnd, growth[0]);
      return;
    }
    space(ctx, w, h, rnd, "#10261a");
    cloud(ctx, w, h, rnd, ["#2a6a3a", "#3a5a2a"], 20);
    if (/revenant|banshee/.test(text)) scout(ctx, w * .48, h / 2, m * .26, "#ff8a4a");
    else if (/scout|hunter/.test(text)) scout(ctx, w * .48, h / 2, m * (text.includes("hunter") ? .3 : .24), "#7aff9a");
    else if (/device/.test(text)) {
      blob(ctx, w / 2, h / 2, m * .1, m * .2, "#2a3a30", .2);
      ctx.strokeStyle = "rgba(110,255,150,.7)"; ctx.lineWidth = 1.5;
      for (let i = -2; i <= 2; i += 1) { ctx.beginPath(); ctx.ellipse(w / 2, h / 2 + i * m * .07, m * .1 * Math.sqrt(1 - (i / 3) ** 2), m * .02, 0, 0, TAU); ctx.stroke(); }
      glow(ctx, w / 2, h / 2, m * .35, "#7aff9a", .3);
    } else if (/wreck/.test(text)) {
      for (let i = 0; i < 10; i += 1) glow(ctx, w * (.3 + rnd() * .4), h * (.2 + rnd() * .5), m * (.05 + rnd() * .1), "#9a9a90", .18);
      ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(.7); ctx.translate(-w / 2, -h / 2);
      ctx.globalAlpha = .75;
      thargoid(ctx, w / 2, h / 2, m * .28, rnd, [0, 2, 3, 5, 6]);
      ctx.restore();
    } else thargoid(ctx, w / 2, h / 2, m * .3, rnd);
    return;
  }
  if (look === "green") {
    space(ctx, w, h, rnd);
    planet(ctx, w / 2, h * .53, m * .4, "green", rnd);
    return;
  }
  // vents, geysers and lava: something rising off the ground
  const lava = look === "lava";
  const horizon = ground(ctx, w, h, rnd, lava ? "#3a1a14" : "#1e2a40", lava ? "#3a2a24" : "#6a6a74");
  const x = w * (.4 + rnd() * .2), y = horizon + (h - horizon) * .45;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const colour = lava ? "#ff7a2a" : look === "geyser" ? "#cfe8ff" : "#d8d0c0";
  for (let i = 0; i < 26; i += 1) {
    const k = i / 25;
    glow(ctx, x + (rnd() - .5) * m * .1 * (1 + k * 3), y - k * h * .55, m * (.04 + k * .14), colour, (lava ? .45 : .3) * (1 - k * .7));
  }
  ctx.restore();
  if (lava) {
    ctx.strokeStyle = "rgba(255,140,40,.8)"; ctx.lineWidth = 2; ctx.shadowColor = "#ff7a2a"; ctx.shadowBlur = 8;
    for (let i = 0; i < 6; i += 1) {
      ctx.beginPath(); let px = x, py = y; ctx.moveTo(px, py);
      for (let k = 0; k < 5; k += 1) { px += (rnd() - .5) * w * .12; py += (rnd() * .5) * (h - horizon) * .2; ctx.lineTo(px, py); }
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }
}

function paintLandmark(ctx, w, h, look, rnd, name = "") {
  const m = Math.min(w, h);
  if (look === "station") {
    space(ctx, w, h, rnd);
    planet(ctx, w * .82, h * .85, m * .45, ["elw", "rocky", "gg2", "icy", "hmc"][Math.floor(rnd() * 5)], rnd);
    station(ctx, w * .42, h * .44, m * .2, rnd() * TAU);
    return;
  }
  if (look === "nebula") {
    space(ctx, w, h, rnd, "#2a1a4a");
    cloud(ctx, w, h, rnd, NEBULA[Math.floor(rnd() * NEBULA.length)], 70);
    for (let i = 0; i < 6; i += 1) { const x = w * rnd(), y = h * rnd(); glow(ctx, x, y, m * .06, "#cfe0ff", .8); spikes(ctx, x, y, m * .06, "#cfe0ff"); }
    return;
  }
  if (look === "guardian") { paintPhenomenon(ctx, w, h, "guardian", rnd); return; }
  if (look === "sol") {
    space(ctx, w, h, rnd);
    starDisc(ctx, w * .26, h * .42, m * .26, "#ffe2a0", rnd, 6);
    planet(ctx, w * .74, h * .62, m * .1, "elw", rnd);
    return;
  }
  if (look === "core") {
    space(ctx, w, h, rnd, "#2a2410");
    const x = w / 2, y = h / 2;
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 900; i += 1) {
      const a = rnd() * TAU, d = Math.pow(rnd(), 2.2) * m * .8;
      ctx.fillStyle = `rgba(255,${200 + Math.floor(rnd() * 55)},${150 + Math.floor(rnd() * 80)},${(.3 + rnd() * .6).toFixed(2)})`;
      ctx.fillRect(x + Math.cos(a) * d * 1.6, y + Math.sin(a) * d * .7, 1.3, 1.3);
    }
    glow(ctx, x, y, m * .5, "#ffe0a0", .55);
    ctx.restore();
    for (let i = 0; i < 3; i += 1) {
      ctx.strokeStyle = "rgba(20,10,5,.55)"; ctx.lineWidth = m * (.02 + rnd() * .03);
      ctx.beginPath(); ctx.ellipse(x, y + (rnd() - .5) * m * .1, m * (.4 + rnd() * .3), m * .06, -.1, 0, TAU); ctx.stroke();
    }
    if (/sagittarius/i.test(name)) blackHole(ctx, x, y, m * .045, "#ffd27a", rnd, true);
    if (/anchorage/i.test(name)) station(ctx, w * .24, h * .72, m * .14, rnd() * TAU);
    return;
  }
  if (look === "edge") {               // the galaxy seen from its rim: a band of light, and a lone star
    space(ctx, w, h, rnd, "#0c0c14");
    ctx.save();
    ctx.translate(w / 2, h * .62); ctx.rotate(-.28 + rnd() * .12);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 12; i += 1) {
      ctx.save(); ctx.translate((rnd() - .5) * w * 1.2, (rnd() - .5) * h * .04); ctx.scale(4.5, 1);
      glow(ctx, 0, 0, h * .16, "#ffe2b8", .16); ctx.restore();
    }
    for (let i = 0; i < 1500; i += 1) {
      const across = (rnd() + rnd() + rnd() - 1.5) * h * .11;
      ctx.fillStyle = `rgba(255,${215 + Math.floor(rnd() * 40)},${170 + Math.floor(rnd() * 70)},${(.25 + rnd() * .6).toFixed(2)})`;
      ctx.fillRect((rnd() - .5) * w * 1.5, across, 1.2, 1.2);
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = "rgba(12,8,6,.55)"; ctx.lineWidth = h * .018;
    ctx.beginPath(); ctx.moveTo(-w, 0); ctx.bezierCurveTo(-w * .3, h * .02, w * .3, -h * .02, w, h * .01); ctx.stroke();
    ctx.restore();
    const sx = w * (.62 + rnd() * .2), sy = h * (.2 + rnd() * .12);
    starDisc(ctx, sx, sy, m * .03, "#ffd9a0", rnd);
    spikes(ctx, sx, sy, m * .14, "#ffd9a0");
    return;
  }
  if (look === "hole") {
    space(ctx, w, h, rnd);
    blackHole(ctx, w / 2, h / 2, m * .13, "#ffb060", rnd, true);
    return;
  }
  // a famous star, with a flare across it (and, as often as not, a companion or a world in its light)
  space(ctx, w, h, rnd);
  const colour = ["#cfe0ff", "#ffffff", "#ffe9c0", "#a8c0ff", "#fff0d8", "#ffd0a0"][Math.floor(rnd() * 6)];
  const x = w * (.32 + rnd() * .36), y = h * (.36 + rnd() * .22);
  if (rnd() < .5) {
    const cx = x + (rnd() < .5 ? -1 : 1) * w * (.2 + rnd() * .1), cy = y + (rnd() - .5) * h * .4;
    starDisc(ctx, cx, cy, m * .035, ["#ffb27a", "#cfe0ff", "#fff4e0"][Math.floor(rnd() * 3)], rnd);
  }
  starDisc(ctx, x, y, m * .14, colour, rnd);
  spikes(ctx, x, y, m * .5, colour);
  const flare = ctx.createLinearGradient(0, y, w, y);
  flare.addColorStop(0, rgba(colour, 0)); flare.addColorStop(.5, rgba(colour, .5)); flare.addColorStop(1, rgba(colour, 0));
  ctx.fillStyle = flare;
  ctx.fillRect(0, y - 1.5, w, 3);
  if (rnd() < .45) planet(ctx, w * (rnd() < .5 ? .12 : .88), h * (.8 + rnd() * .15), m * (.1 + rnd() * .12), ["rocky", "icy", "gg3", "hmc", "elw"][Math.floor(rnd() * 5)], rnd);
}

// -- ships ----------------------------------------------------------------------------------------------------
let shipIndex = null;
let shipIndexState = "idle";
const shipImages = new Map();
const waiting = new Set();

const plain = (text) => String(text || "").toLowerCase().replace(/[^a-z0-9]/g, "");

function shipFolder(symbols) {
  if (!shipIndex) return "";
  const folders = Object.keys(shipIndex);
  for (const symbol of symbols || []) {
    const found = folders.find((folder) => plain(folder) === plain(symbol));
    if (found) return found;
  }
  return "";
}

function whenShipsReady(apiUrl, again) {
  waiting.add(again);
  if (shipIndexState !== "idle") return;
  shipIndexState = "loading";
  fetch(apiUrl("/ship-art/index.json"), {cache: "no-cache"})
    .then((response) => (response.ok ? response.json() : {}))
    .catch(() => ({}))
    .then((json) => {
      shipIndex = json || {};
      shipIndexState = "ready";
      const calls = [...waiting]; waiting.clear(); calls.forEach((call) => call());
    });
}

function shipImage(apiUrl, folder, again) {
  let entry = shipImages.get(folder);
  if (!entry) {
    const image = new Image();
    entry = {image, ready: false, calls: new Set()};
    shipImages.set(folder, entry);
    image.onload = () => { entry.ready = true; const calls = [...entry.calls]; entry.calls.clear(); calls.forEach((call) => call()); };
    image.onerror = () => { entry.failed = true; entry.calls.clear(); };
    image.src = apiUrl(`/ship-art/${encodeURIComponent(folder)}/illustration.webp`);
  }
  if (!entry.ready && !entry.failed) entry.calls.add(again);
  return entry.ready ? entry.image : null;
}

function paintShip(ctx, w, h, art, rnd, tint, apiUrl, again) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#0b1118"); g.addColorStop(1, "#020406");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = rgba(tint, .18); ctx.lineWidth = 1;        // the pad's floor
  for (let i = -10; i <= 10; i += 1) { ctx.beginPath(); ctx.moveTo(w / 2 + i * w * .02, h * .62); ctx.lineTo(w / 2 + i * w * .14, h); ctx.stroke(); }
  for (let k = 0; k < 6; k += 1) { const y = h * .62 + Math.pow(k / 5, 1.6) * h * .38; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  glow(ctx, w / 2, h * .5, Math.min(w, h) * .6, tint, .22);
  let image = null;
  if (apiUrl) {
    if (!shipIndex) whenShipsReady(apiUrl, again);
    const folder = shipFolder(art.symbols);
    if (folder) image = shipImage(apiUrl, folder, again);
  }
  if (!image) {                    // no picture of this hull (yet): its outline
    ctx.fillStyle = rgba(tint, .35);
    ctx.beginPath(); ctx.moveTo(w * .2, h * .62); ctx.lineTo(w * .5, h * .3); ctx.lineTo(w * .8, h * .62); ctx.lineTo(w * .5, h * .52); ctx.closePath(); ctx.fill();
    return;
  }
  const scale = Math.min(w * .92 / image.width, h * .9 / image.height);
  const iw = image.width * scale, ih = image.height * scale;
  const layer = document.createElement("canvas");
  layer.width = Math.max(1, Math.round(iw)); layer.height = Math.max(1, Math.round(ih));
  const lc = layer.getContext("2d");
  lc.drawImage(image, 0, 0, layer.width, layer.height);
  lc.globalCompositeOperation = "source-atop";
  const paint = lc.createLinearGradient(0, 0, layer.width, layer.height);
  paint.addColorStop(0, rgba(shade(tint, .7), .9)); paint.addColorStop(1, rgba(tint, .75));
  lc.fillStyle = paint;
  lc.fillRect(0, 0, layer.width, layer.height);
  ctx.save();
  ctx.shadowColor = rgba(tint, .6); ctx.shadowBlur = 18;
  ctx.drawImage(layer, (w - iw) / 2, (h - ih) / 2 + h * .02);
  ctx.restore();
}

// -- regions --------------------------------------------------------------------------------------------------
// The galaxy from the Codex region map (/api/data/cards-regions: a square of cells, a character each, rows from
// the south), north up, the card's region lit in its tier's colour; the arms brighter, the gaps and voids darker.
const BRIGHT_REGION = /\b(arm|spur|stream|conflux|straits|centre)\b/i;
const DARK_REGION = /\b(gap|void|abyss|rift|vault|veils|tenebrae|acheron)\b/i;
const regionMemo = new Map();
const regionAt = (map, col, row) => map.cells.charCodeAt(row * map.size + col) - 48;

function regionLayer(map, id, tint) {
  const key = `layer:${map.size}:${id}:${tint}`;
  if (regionMemo.has(key)) return regionMemo.get(key);
  const size = map.size;
  const layer = document.createElement("canvas");
  layer.width = size; layer.height = size;
  const lctx = layer.getContext("2d");
  const image = lctx.createImageData(size, size);
  const [tr, tg, tb] = hex(tint);
  const kinds = (map.names || []).map((name) => (BRIGHT_REGION.test(name) ? [150, 178, 230, 84] : DARK_REGION.test(name) ? [58, 68, 104, 44] : [104, 126, 178, 64]));
  const half = size / 2;
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const value = regionAt(map, col, row);
      if (value <= 0) continue;
      const edge = (col > 0 && regionAt(map, col - 1, row) !== value) || (col < size - 1 && regionAt(map, col + 1, row) !== value)
        || (row > 0 && regionAt(map, col, row - 1) !== value) || (row < size - 1 && regionAt(map, col, row + 1) !== value);
      const at = ((size - 1 - row) * size + col) * 4;
      if (value === id) {
        image.data[at] = tr; image.data[at + 1] = tg; image.data[at + 2] = tb; image.data[at + 3] = edge ? 255 : 165;
        continue;
      }
      const [r, g, b, a] = kinds[value - 1] || [104, 126, 178, 64];
      const d = Math.hypot(col - half, row - half) / half, core = 1 + 1.7 * Math.exp(-d * d * 20);
      image.data[at] = Math.min(255, r * core); image.data[at + 1] = Math.min(255, g * core); image.data[at + 2] = Math.min(255, b * core);
      image.data[at + 3] = Math.min(255, (edge ? a + 46 : a) * core);
    }
  }
  lctx.putImageData(image, 0, 0);
  regionMemo.set(key, layer);
  return layer;
}

// Where a region is on the map (north up): {x0, y0, x1, y1} in cells.
function regionBox(map, id) {
  const key = `box:${map.size}:${id}`;
  if (regionMemo.has(key)) return regionMemo.get(key);
  const size = map.size;
  let x0 = size, y0 = size, x1 = -1, y1 = -1;
  for (let i = 0; i < map.cells.length; i += 1) {
    if (map.cells.charCodeAt(i) - 48 !== id) continue;
    const col = i % size, y = size - 1 - Math.floor(i / size);
    x0 = Math.min(x0, col); x1 = Math.max(x1, col); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const box = x1 < 0 ? null : {x0, y0, x1: x1 + 1, y1: y1 + 1};
  regionMemo.set(key, box);
  return box;
}

// Before the map has come: a galaxy's shape.
function galaxySketch(ctx, w, h, rnd) {
  const cx = w / 2, cy = h / 2, m = Math.min(w, h);
  glow(ctx, cx, cy, m * .55, "#c8b48a", .22);
  for (let arm = 0; arm < 2; arm += 1) {
    for (let i = 0; i < 50; i += 1) {
      const t = i / 50, a = arm * Math.PI + t * Math.PI * 2.2, d = m * (.06 + t * .4);
      glow(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d * .8, m * (.04 + rnd() * .04), "#9ab4ff", .12);
    }
  }
  glow(ctx, cx, cy, m * .12, "#fff0d0", .6);
}

function paintRegion(ctx, w, h, art, rnd, opts) {
  space(ctx, w, h, rnd, "#141c36");
  const map = opts.regions;
  if (!map?.cells || !map.size) { galaxySketch(ctx, w, h, rnd); return; }
  const size = map.size, id = Number(art.region) || 0;
  const box = regionBox(map, id) || {x0: 0, y0: 0, x1: size, y1: size};
  // The view: the region with some of the galaxy round it (at least half the map across), the picture's shape.
  const aspect = w / h;
  const vw = Math.min(size * 1.05, Math.max((box.x1 - box.x0) * 1.7, (box.y1 - box.y0) * 1.7 * aspect, size * .5));
  const vh = vw / aspect;
  const middle = (low, high, span) => (span >= size ? size / 2 : Math.max(span / 2, Math.min(size - span / 2, (low + high) / 2)));
  const cx = middle(box.x0, box.x1, vw), cy = middle(box.y0, box.y1, vh);
  const scale = w / vw;
  ctx.save();
  ctx.translate(w / 2 - cx * scale, h / 2 - cy * scale);
  ctx.scale(scale, scale);
  glow(ctx, size / 2, size / 2, size * .55, "#c8b48a", .2);       // the galaxy's own light
  glow(ctx, size / 2, size / 2, size * .1, "#fff0d0", .5);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(regionLayer(map, id, opts.tint || "#00d1ff"), 0, 0);
  ctx.restore();
  ctx.fillStyle = "rgba(255,255,255,.035)";                         // a chart's scan lines
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  // Sol and the galaxy's heart, when they're on the chart.
  const mark = (x, z, label) => {
    const px = w / 2 + ((x - map.x0) / map.cell - cx) * scale;
    const py = h / 2 + (size - (z - map.z0) / map.cell - cy) * scale;
    if (px < 0 || py < 0 || px > w || py > h) return;
    const r = Math.max(2.5, w * .008);
    ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = Math.max(1, w * .0025);
    ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.stroke();
    if (w >= 300) {
      ctx.font = `700 ${Math.round(w * .022)}px Consolas, monospace`;
      ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.textBaseline = "middle";
      ctx.fillText(label, px + r * 2, py);
    }
  };
  mark(0, 0, "SOL");
  mark(25.2, 25899.97, "SGR A*");
}

// -- the picture, and the card --------------------------------------------------------------------------------
// The theme's colours, as the page has them now (a skin or the theme workshop may have changed them).
export function themeColours() {
  const probe = document.createElement("i");
  probe.style.display = "none";
  document.body.appendChild(probe);
  const read = (name, fallback) => {
    probe.style.color = "";
    probe.style.color = `var(${name}, ${fallback})`;
    return getComputedStyle(probe).color || fallback;
  };
  const out = {
    panel: read("--panel", "#0d141c"), text: read("--text", "#dcebf3"), muted: read("--muted", "#91a8b7"), dim: read("--dim", "#607584"),
    border: read("--border", "#243746"), accent: read("--accent", "#00d1ff"), bg: read("--bg", "#070b10"),
    red: read("--red", "#ff6b70"),
  };
  for (const tier of TIERS) out[tier] = read(TIER_VARS[tier], "#91a8b7");
  probe.remove();
  return out;
}

// An rgb()/rgba() string as #rrggbb (the painters mix colours by hex).
export function asHex(colour) {
  const found = String(colour || "").match(/(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)/);
  if (!found) return /^#[0-9a-f]{6}$/i.test(String(colour)) ? String(colour) : "#91a8b7";
  return `#${found.slice(1, 4).map((value) => Math.round(Number(value)).toString(16).padStart(2, "0")).join("")}`;
}

// Real pictures (a Codex picture, or your screenshot), each loaded once by its address; the newest few hundred kept.
const photos = new Map();
const PHOTOS_KEPT = 300;
function photoImage(url, again) {
  let entry = photos.get(url);
  if (!entry) {
    const image = new Image();
    entry = {image, ready: false, failed: false, calls: new Set()};
    photos.set(url, entry);
    if (photos.size > PHOTOS_KEPT) photos.delete(photos.keys().next().value);
    image.onload = () => { entry.ready = true; const calls = [...entry.calls]; entry.calls.clear(); calls.forEach((call) => call()); };
    image.onerror = () => { entry.failed = true; entry.calls.clear(); };
    image.src = url;
  }
  if (!entry.ready && !entry.failed && again) entry.calls.add(again);
  return entry.ready ? entry.image : null;
}

// A picture filling w x h, cut to fit (as a cover).
function cover(ctx, image, w, h) {
  const scale = Math.max(w / image.width, h / image.height);
  const iw = image.width * scale, ih = image.height * scale;
  ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
}

// Paint a card's picture into a canvas (any size). opts: {id, name, tint (#hex), apiUrl, again, regions (the map),
// variant (the colour a species was found in), photo (a real picture's address: shown once it's loaded, the
// painting till then), scale (the canvas is that many times the size it's painted for)}. True when the real
// picture was drawn.
export function paintArt(canvas, art, opts = {}) {
  const ctx = canvas.getContext("2d");
  const k = Math.max(1, Number(opts.scale) || 1);
  const w = canvas.width / k, h = canvas.height / k;
  const photo = opts.photo ? photoImage(opts.photo, opts.again) : null;
  if (photo) {
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, w, h);
    cover(ctx, photo, w, h);
    ctx.restore();
    return true;
  }
  const rnd = seeded(opts.id || JSON.stringify(art));
  ctx.save();
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const kind = art?.kind;
  if (kind === "star") paintStar(ctx, w, h, art.look, rnd);
  else if (kind === "world") paintWorld(ctx, w, h, art, rnd);
  else if (kind === "ring") paintRing(ctx, w, h, art, rnd);
  else if (kind === "life") paintLife(ctx, w, h, art, rnd, opts.id, opts.variant || "");
  else if (kind === "phenomenon") paintPhenomenon(ctx, w, h, art.look, rnd, opts.name);
  else if (kind === "landmark") paintLandmark(ctx, w, h, art.look, rnd, opts.name);
  else if (kind === "ship") paintShip(ctx, w, h, art, rnd, opts.tint || "#00d1ff", opts.apiUrl, opts.again || (() => {}));
  else if (kind === "region") paintRegion(ctx, w, h, art, rnd, opts);
  else space(ctx, w, h, rnd);
  ctx.restore();
  return false;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, width) {
  const lines = [];
  let line = "";
  for (const word of String(text || "").split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// At most `most` lines; the last one cut with an ellipsis when there's more.
function clamp(ctx, text, width, most) {
  const lines = wrap(ctx, text, width);
  if (lines.length <= most) return lines;
  const kept = lines.slice(0, Math.max(1, most));
  let last = kept[kept.length - 1];
  while (last.includes(" ") && ctx.measureText(`${last}…`).width > width) last = last.replace(/\s*\S+$/, "");
  kept[kept.length - 1] = `${last.replace(/[,;:]$/, "")}…`;
  return kept;
}

function fit(ctx, text, width, size, weight, family, least = 14) {
  let px = size;
  ctx.font = `${weight} ${px}px ${family}`;
  while (ctx.measureText(text).width > width && px > least) { px -= 1; ctx.font = `${weight} ${px}px ${family}`; }
  return px;
}

// The holo foil, in the theme's own colours.
function foil(ctx, x, y, w, h, colours, strength = 1) {
  ctx.save();
  ctx.globalCompositeOperation = "overlay";
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  [...colours, colours[0]].forEach((colour, i, all) => g.addColorStop(i / (all.length - 1), rgba(colour, .38 * strength)));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.globalCompositeOperation = "screen";
  const sheen = ctx.createLinearGradient(x, y + h, x + w, y);
  sheen.addColorStop(.35, "rgba(255,255,255,0)"); sheen.addColorStop(.5, `rgba(255,255,255,${.22 * strength})`); sheen.addColorStop(.65, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// The game's calendar: our year plus 1286.
export function gameDay(at) {
  if (!at) return "";
  const day = new Date(Number(at) * 1000);
  return `${day.getDate()} ${MONTHS[day.getMonth()]} ${day.getFullYear() + 1286}`;
}

const FAMILY = '"Bahnschrift SemiCondensed", "Bahnschrift", "Segoe UI", sans-serif';
const MONO = "Consolas, monospace";
const BODY = '"Segoe UI", sans-serif';
const pad = (value) => String(value || 0).padStart(3, "0");
const whole = (value) => Math.round(Number(value) || 0).toLocaleString("en-GB");
function credits(value) {
  const n = Number(value) || 0;
  if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B CR`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M CR`;
  return `${whole(n)} CR`;
}

function diamond(ctx, x, y, r, colour) {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.lineTo(x + r * .8, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r * .8, y); ctx.closePath();
  ctx.fillStyle = colour; ctx.fill();
}

// The frame: the tier's colour as a metal edge (more polished as the tier climbs), the theme's panel inside.
function frame(ctx, tint, panel, level) {
  roundRect(ctx, 0, 0, CARD_W, CARD_H, 34);
  const edge = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  const stops = level >= 3 ? [[0, .55], [.2, 0], [.38, .42], [.56, -.12], [.76, .3], [1, -.45]]
    : level >= 1 ? [[0, .35], [.45, 0], [.72, .22], [1, -.45]] : [[0, .3], [.5, 0], [1, -.45]];
  stops.forEach(([at, amount]) => edge.addColorStop(at, amount ? shade(tint, amount) : tint));
  ctx.fillStyle = edge; ctx.fill();
  roundRect(ctx, 16, 16, CARD_W - 32, CARD_H - 32, 22);
  const face = ctx.createLinearGradient(0, 0, 0, CARD_H);
  face.addColorStop(0, shade(panel, .06)); face.addColorStop(1, shade(panel, -.35));
  ctx.fillStyle = face; ctx.fill();
  ctx.strokeStyle = rgba(shade(tint, .2), .6); ctx.lineWidth = 2; ctx.stroke();
}

// The tier's ornaments: studs in the corners from uncommon, brackets from rare, a second bracket from epic,
// and for legendary a studded edge and an engraved line.
function ornaments(ctx, level, tint) {
  if (level <= 0) return;
  ctx.save();
  ctx.strokeStyle = tint; ctx.lineCap = "square";
  for (const [x, y, sx, sy] of [[26, 26, 1, 1], [CARD_W - 26, 26, -1, 1], [26, CARD_H - 26, 1, -1], [CARD_W - 26, CARD_H - 26, -1, -1]]) {
    if (level >= 2) {
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x + sx * 44, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * 44); ctx.stroke();
    }
    if (level >= 3) {
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x + sx * 64, y + sy * 7); ctx.lineTo(x + sx * 7, y + sy * 7); ctx.lineTo(x + sx * 7, y + sy * 64); ctx.stroke();
    }
    diamond(ctx, x + sx * (level >= 2 ? 15 : 4), y + sy * (level >= 2 ? 15 : 4), level >= 4 ? 7 : 5, tint);
  }
  if (level >= 4) {
    const stud = shade(tint, .5);
    for (let i = 1; i < 7; i += 1) { diamond(ctx, 8, CARD_H * i / 7, 4, stud); diamond(ctx, CARD_W - 8, CARD_H * i / 7, 4, stud); }
    for (let i = 1; i < 5; i += 1) { diamond(ctx, CARD_W * i / 5, 8, 4, stud); diamond(ctx, CARD_W * i / 5, CARD_H - 8, 4, stud); }
    roundRect(ctx, 21, 21, CARD_W - 42, CARD_H - 42, 18);
    ctx.strokeStyle = rgba(tint, .35); ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.restore();
}

// Draw inside the card's panel only (not over its edge).
function inPanel(ctx, draw) {
  ctx.save();
  roundRect(ctx, 16, 16, CARD_W - 32, CARD_H - 32, 22);
  ctx.clip();
  draw();
  ctx.restore();
}

// Fine engraved rings, like a banknote's, behind the words.
function guilloche(ctx, cx, cy, outer, inner, colour, alpha, loops = 18) {
  ctx.save();
  ctx.strokeStyle = rgba(colour, alpha);
  ctx.lineWidth = 1;
  for (let k = 0; k < loops; k += 1) {
    const phase = k / loops * TAU;
    ctx.beginPath();
    for (let i = 0; i <= 240; i += 1) {
      const t = i / 240 * TAU, r = inner + (outer - inner) * (.5 + .5 * Math.sin(t * 7 + phase));
      ctx.lineTo(cx + Math.cos(t) * r, cy + Math.sin(t) * r * .86);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// Each set's mark, in one colour, s across: a star, a globe, a ringed world, a sprout, a swirl, a beacon, a hull, a hex.
function emblem(ctx, set, x, y, s, colour) {
  const r = s / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = colour; ctx.fillStyle = colour;
  ctx.lineWidth = Math.max(1.5, s * .08); ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath();
  if (set === "stars") {
    for (let i = 0; i < 8; i += 1) { const a = -Math.PI / 2 + i * Math.PI / 4, l = i % 2 ? r * .3 : r; ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l); }
    ctx.closePath(); ctx.fill();
  } else if (set === "worlds") {
    ctx.arc(0, 0, r * .82, 0, TAU);
    ctx.moveTo(r * .34, 0); ctx.ellipse(0, 0, r * .34, r * .82, 0, 0, TAU);
    ctx.moveTo(-r * .82, 0); ctx.lineTo(r * .82, 0);
    ctx.stroke();
  } else if (set === "rings") {
    ctx.arc(0, 0, r * .42, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, r * .98, r * .34, -.35, 0, TAU); ctx.stroke();
  } else if (set === "life") {
    ctx.moveTo(0, r); ctx.lineTo(0, -r * .1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, r * .3); ctx.quadraticCurveTo(-r * .95, r * .2, -r * .85, -r * .62); ctx.quadraticCurveTo(-r * .1, -r * .5, 0, r * .3); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -r * .05); ctx.quadraticCurveTo(r * .9, -r * .1, r * .82, -r * .95); ctx.quadraticCurveTo(r * .05, -r * .85, 0, -r * .05); ctx.fill();
  } else if (set === "phenomena") {
    for (let i = 0; i <= 64; i += 1) { const t = i / 64, a = t * Math.PI * 3.3, l = r * (.08 + .9 * t); ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l); }
    ctx.stroke();
  } else if (set === "landmarks") {
    ctx.moveTo(-r * .38, r); ctx.lineTo(0, -r * .3); ctx.lineTo(r * .38, r); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -r * .3, r * .5, -Math.PI * .82, -Math.PI * .18); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -r * .3, r * .86, -Math.PI * .8, -Math.PI * .2); ctx.stroke();
  } else if (set === "ships") {
    ctx.moveTo(0, -r); ctx.lineTo(r * .85, r * .85); ctx.lineTo(0, r * .4); ctx.lineTo(-r * .85, r * .85); ctx.closePath(); ctx.fill();
  } else if (set === "regions") {
    for (let i = 0; i < 6; i += 1) { const a = -Math.PI / 2 + i * Math.PI / 3; ctx.lineTo(Math.cos(a) * r * .92, Math.sin(a) * r * .92); }
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * .22, 0, TAU); ctx.fill();
  } else {
    ctx.arc(0, 0, r * .7, 0, TAU); ctx.stroke();
  }
  ctx.restore();
}

// The whole card, 750 x 1050: one = /api/data/cards-one, shown = the copy on it ({at, sys, body, h, m, w, x, d, ...}).
// opts: {theme, cmdr, gift (who gave it), apiUrl, again (called when a picture arrives), regions (the map),
// photo (a real picture's address), credit (whose it is, on it), scale (painted that many times larger, for a
// sharper big view)}.
export function paintCard(canvas, one, shown, opts = {}) {
  const scale = Math.min(4, Math.max(1, Number(opts.scale) || 1));
  canvas.width = Math.round(CARD_W * scale); canvas.height = Math.round(CARD_H * scale);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const theme = opts.theme || themeColours();
  const card = one.card || {};
  const tier = TIERS.includes(card.tier) ? card.tier : "common";
  const level = TIERS.indexOf(tier);
  const tint = asHex(theme[tier]);
  const panel = asHex(theme.panel), text = asHex(theme.text), muted = asHex(theme.muted);
  const holo = Boolean(shown?.h);
  const sheen = [theme.red, theme.legendary, theme.uncommon, theme.accent, theme.epic].map(asHex);
  ctx.clearRect(0, 0, CARD_W, CARD_H);
  frame(ctx, tint, panel, level);
  inPanel(ctx, () => guilloche(ctx, CARD_W / 2, 838, 330, 236, tint, .035 + level * .012, 16));
  ornaments(ctx, level, tint);
  // the set's mark, the name, and its number in the set
  emblem(ctx, card.set, 62, 70, 34, tint);
  const number = `#${pad(card.no)}/${pad(card.total)}`;
  ctx.font = `700 22px ${MONO}`;
  const numberWidth = ctx.measureText(number).width;
  ctx.fillStyle = text;
  ctx.textBaseline = "middle";
  fit(ctx, String(card.name || ""), CARD_W - 92 - 60 - numberWidth, 44, 700, FAMILY, 20);
  ctx.fillText(String(card.name || ""), 92, 70);
  ctx.font = `700 22px ${MONO}`;
  ctx.fillStyle = muted;
  ctx.fillText(number, CARD_W - 44 - numberWidth, 72);
  // the picture
  const ax = 40, ay = 112, aw = CARD_W - 80, ah = 440;
  const art = document.createElement("canvas");
  art.width = Math.round(aw * scale); art.height = Math.round(ah * scale);
  const real = paintArt(art, card.art, {id: card.id, name: card.name, tint, apiUrl: opts.apiUrl, again: opts.again, regions: opts.regions,
    variant: shown?.x || "", photo: opts.photo || "", scale});
  ctx.save();
  roundRect(ctx, ax, ay, aw, ah, 10); ctx.clip();
  ctx.drawImage(art, ax, ay, aw, ah);
  const vignette = ctx.createRadialGradient(ax + aw / 2, ay + ah / 2, ah * .42, ax + aw / 2, ay + ah / 2, aw * .64);
  vignette.addColorStop(0, "rgba(0,0,0,0)"); vignette.addColorStop(1, "rgba(0,0,0,.42)");
  ctx.fillStyle = vignette; ctx.fillRect(ax, ay, aw, ah);
  if (holo) foil(ctx, ax, ay, aw, ah, sheen, 1);
  if (real && opts.credit) {         // whose picture it is, in its corner
    ctx.font = `700 14px ${MONO}`;
    ctx.textBaseline = "middle";
    const label = clamp(ctx, String(opts.credit).toUpperCase(), aw - 60, 1)[0] || "";
    const width = ctx.measureText(label).width + 22;
    roundRect(ctx, ax + aw - 14 - width, ay + ah - 44, width, 28, 6);
    ctx.fillStyle = rgba(shade(panel, -.6), .78); ctx.fill();
    ctx.fillStyle = text;
    ctx.fillText(label, ax + aw - 14 - width + 11, ay + ah - 30);
  }
  ctx.restore();
  roundRect(ctx, ax, ay, aw, ah, 10);
  ctx.strokeStyle = rgba(tint, .85); ctx.lineWidth = 3; ctx.stroke();
  roundRect(ctx, ax + 7, ay + 7, aw - 14, ah - 14, 6);
  ctx.strokeStyle = rgba(shade(tint, .4), .2); ctx.lineWidth = 1; ctx.stroke();
  // the type line: set and rarity
  const typeY = ay + ah + 34;
  ctx.font = `700 21px ${MONO}`;
  ctx.fillStyle = tint;
  ctx.fillText(`${String(card.set_title || "").toUpperCase()} · ${tier.toUpperCase()}`, 44, typeY);
  for (let i = 0; i < 5; i += 1) diamond(ctx, CARD_W - 60 - (4 - i) * 26, typeY, 10, i <= level ? tint : rgba(muted, .25));
  ctx.strokeStyle = rgba(tint, .4); ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(44, typeY + 22); ctx.lineTo(CARD_W - 44, typeY + 22); ctx.stroke();
  // the facts strip: its first three facts
  const facts = (card.facts || []).slice(0, 3);
  const stripY = typeY + 36, stripH = 78, gap = 12;
  ctx.textBaseline = "alphabetic";
  if (facts.length) {
    const boxW = (CARD_W - 88 - gap * (facts.length - 1)) / facts.length;
    facts.forEach(([label, value], i) => {
      const bx = 44 + i * (boxW + gap);
      roundRect(ctx, bx, stripY, boxW, stripH, 8);
      ctx.fillStyle = rgba(tint, .08); ctx.fill();
      ctx.strokeStyle = rgba(tint, .35); ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = muted;
      fit(ctx, String(label), boxW - 22, 14, 700, MONO, 10);
      ctx.fillText(String(label), bx + 11, stripY + 25);
      ctx.fillStyle = text;
      fit(ctx, String(value), boxW - 22, 27, 600, FAMILY, 13);
      ctx.fillText(String(value), bx + 11, stripY + 61);
    });
  }
  // its words
  const wordsY = stripY + stripH + 42;
  ctx.font = `italic 400 24px ${BODY}`;
  ctx.fillStyle = text;
  clamp(ctx, card.text || "", CARD_W - 88, 3).forEach((line, i) => ctx.fillText(line, 44, wordsY + i * 31));
  // the stamps on this copy
  let stampX = 44;
  const stampY = CARD_H - 200;
  const stamps = [[shown?.h, "FIRST DISCOVERY"], [shown?.m, "MAPPED"], [shown?.w, "FIRST FOOTFALL"]].filter(([on]) => on);
  ctx.font = `700 17px ${MONO}`;
  for (const [, label] of stamps) {
    const width = ctx.measureText(label).width + 26;
    roundRect(ctx, stampX, stampY - 18, width, 34, 6);
    ctx.fillStyle = rgba(tint, .16); ctx.fill();
    ctx.strokeStyle = tint; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = tint; ctx.textBaseline = "middle";
    ctx.fillText(label, stampX + 13, stampY);
    stampX += width + 12;
  }
  // where and when
  ctx.textBaseline = "alphabetic";
  const lines = [shown ? shown.body || shown.sys || "" : "Not in your binder yet"];
  if (shown?.body && shown?.sys && !String(shown.body).toLowerCase().startsWith(String(shown.sys).toLowerCase())) lines.push(`in ${shown.sys}`);
  const who = opts.gift ? `a gift from CMDR ${opts.gift}` : opts.cmdr && shown ? `CMDR ${opts.cmdr}` : "";
  lines.push([gameDay(shown?.at), who].filter(Boolean).join(" · "));
  if (shown?.x && card.set === "life") lines.push(String(shown.x));
  ctx.fillStyle = shown ? text : muted;
  ctx.font = `600 24px ${BODY}`;
  if (lines[0]) ctx.fillText(lines[0].slice(0, 46), 44, CARD_H - 140);
  ctx.fillStyle = muted;
  ctx.font = `400 21px ${BODY}`;
  lines.slice(1).filter(Boolean).slice(0, 2).forEach((line, i) => ctx.fillText(String(line).slice(0, 56), 44, CARD_H - 108 + i * 29));
  if (one.n > 1 && !opts.gift && shown) {
    ctx.font = `700 26px ${MONO}`;
    const label = `×${whole(one.n)}`;
    ctx.fillStyle = tint;
    ctx.fillText(label, CARD_W - 44 - ctx.measureText(label).width, CARD_H - 140);
  }
  // the foot: the maker's line, and how far from Sol this copy was found
  ctx.font = `700 15px ${MONO}`;
  ctx.fillStyle = rgba(muted, .7);
  ctx.fillText("VOID COMPASS · DISCOVERY CARDS", 44, CARD_H - 44);
  if (shown?.d != null) {
    const far = `${whole(shown.d)} LY FROM SOL`;
    ctx.fillText(far, CARD_W - 44 - ctx.measureText(far).width, CARD_H - 44);
  }
  if (holo) foil(ctx, 16, 16, CARD_W - 32, CARD_H - 32, sheen, .35);
}

// The card's back, 750 x 1050: its codex entry, all its facts, your record of it and where to look.
// opts: {theme, credit (whose the picture on its face is), scale (as paintCard's)}.
export function paintBack(canvas, one, opts = {}) {
  const scale = Math.min(4, Math.max(1, Number(opts.scale) || 1));
  canvas.width = Math.round(CARD_W * scale); canvas.height = Math.round(CARD_H * scale);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const theme = opts.theme || themeColours();
  const card = one.card || {};
  const tier = TIERS.includes(card.tier) ? card.tier : "common";
  const level = TIERS.indexOf(tier);
  const tint = asHex(theme[tier]);
  const panel = asHex(theme.panel), text = asHex(theme.text), muted = asHex(theme.muted);
  ctx.clearRect(0, 0, CARD_W, CARD_H);
  frame(ctx, tint, panel, level);
  inPanel(ctx, () => {
    guilloche(ctx, CARD_W / 2, CARD_H / 2 + 30, 340, 130, tint, .045 + level * .01, 24);
    ctx.globalAlpha = .05;
    emblem(ctx, card.set, CARD_W / 2, CARD_H / 2 + 30, 440, tint);
  });
  ornaments(ctx, level, tint);
  // the head
  emblem(ctx, card.set, 62, 74, 32, tint);
  ctx.textBaseline = "alphabetic";
  ctx.font = `700 17px ${MONO}`;
  ctx.fillStyle = tint;
  ctx.fillText(`CODEX · ${String(card.set_title || "").toUpperCase()} · ${tier.toUpperCase()}`, 92, 60);
  const number = `#${pad(card.no)}/${pad(card.total)}`;
  ctx.font = `700 20px ${MONO}`;
  const numberWidth = ctx.measureText(number).width;
  ctx.fillStyle = muted;
  ctx.fillText(number, CARD_W - 44 - numberWidth, 60);
  ctx.fillStyle = text;
  fit(ctx, String(card.name || ""), CARD_W - 92 - 44, 36, 700, FAMILY, 20);
  ctx.fillText(String(card.name || ""), 92, 100);
  ctx.strokeStyle = rgba(tint, .45); ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(44, 124); ctx.lineTo(CARD_W - 44, 124); ctx.stroke();
  const credit = String(opts.credit || "");
  const left = 48, width = CARD_W - 96, gaps = 22, top = 164, bottom = CARD_H - (credit ? 104 : 78);
  const heading = (label, y) => {
    ctx.font = `700 15px ${MONO}`;
    ctx.fillStyle = tint;
    ctx.fillText(label, left, y);
    const end = left + ctx.measureText(label).width + 12;
    ctx.strokeStyle = rgba(tint, .3); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(end, y - 5); ctx.lineTo(left + width, y - 5); ctx.stroke();
    return y + 30;
  };
  // What each part needs, so the codex gets the rest.
  const facts = (card.facts || []).slice(0, 8);
  const rows = Math.ceil(facts.length / 2);
  const look = String(card.hint || "").split(/(?<=\.)\s+/).filter((part) => part && !/FIND THE NEAREST/.test(part)).join(" ");
  ctx.font = `400 19px ${BODY}`;
  const lookLines = look ? clamp(ctx, look, width, 2) : [];
  const owned = Boolean(one.owned);
  const spans = [facts.length ? 30 + (rows - 1) * 56 + 22 : null, owned ? 30 + 70 : 30, lookLines.length ? 30 + (lookLines.length - 1) * 26 : null]
    .filter((span) => span !== null);
  const room = bottom - top - 30 - spans.reduce((sum, span) => sum + gaps + 30 + span, 0);
  ctx.font = `400 21px ${BODY}`;
  const codex = clamp(ctx, card.lore || card.text || "", width, Math.max(3, Math.min(12, 1 + Math.floor(room / 29))));
  let y = heading("CODEX", top);
  ctx.fillStyle = text;
  ctx.font = `400 21px ${BODY}`;
  codex.forEach((line, i) => ctx.fillText(line, left, y + i * 29));
  y += (codex.length - 1) * 29 + gaps + 30;
  if (facts.length) {
    y = heading("FACTS", y);
    facts.forEach(([label, value], i) => {
      const x = left + (i % 2) * (width / 2 + 8), row = Math.floor(i / 2);
      ctx.font = `700 13px ${MONO}`;
      ctx.fillStyle = muted;
      ctx.fillText(String(label), x, y + row * 56 - 4);
      ctx.fillStyle = text;
      fit(ctx, String(value), width / 2 - 16, 22, 600, FAMILY, 12);
      ctx.fillText(String(value), x, y + row * 56 + 22);
    });
    y += (rows - 1) * 56 + 22 + gaps + 30;
  }
  y = heading("YOUR RECORD", y);
  if (owned) {
    const far = one.far?.d ? `${whole(one.far.d)} ly` : "—";
    const figures = [["COPIES", whole(one.n)], ["HOLO", whole(one.holos || 0)], ["PAID", one.paid ? credits(one.paid) : "—"], ["FARTHEST", far]];
    const boxW = (width - 30) / 4;
    figures.forEach(([label, value], i) => {
      const bx = left + i * (boxW + 10), by = y - 18;
      roundRect(ctx, bx, by, boxW, 62, 7);
      ctx.fillStyle = rgba(tint, .08); ctx.fill();
      ctx.strokeStyle = rgba(tint, .3); ctx.lineWidth = 1.2; ctx.stroke();
      ctx.font = `700 12px ${MONO}`;
      ctx.fillStyle = muted;
      ctx.fillText(label, bx + 10, by + 20);
      ctx.fillStyle = text;
      fit(ctx, value, boxW - 20, 22, 600, FAMILY, 12);
      ctx.fillText(value, bx + 10, by + 48);
    });
    const first = one.first || {};
    ctx.font = `400 18px ${BODY}`;
    ctx.fillStyle = muted;
    const line = `First found: ${first.body || first.sys || "somewhere"}${first.at ? `, ${gameDay(first.at)}` : ""}`;
    ctx.fillText(clamp(ctx, line, width, 1)[0], left, y + 70);
    y += 70 + gaps + 30;
  } else {
    ctx.font = `italic 400 20px ${BODY}`;
    ctx.fillStyle = muted;
    const gift = one.gifts?.[0]?.from;
    ctx.fillText(gift ? `A gift from CMDR ${gift}; not found yourself yet.` : "Not in your binder yet.", left, y);
    y += gaps + 30;
  }
  if (lookLines.length) {
    y = heading("WHERE TO LOOK", y);
    ctx.font = `400 19px ${BODY}`;
    ctx.fillStyle = text;
    lookLines.forEach((line, i) => ctx.fillText(line, left, y + i * 26));
    y += (lookLines.length - 1) * 26 + gaps + 30;
  }
  // With room to spare: the colours (or kinds) found, then your latest copies.
  const variants = one.variants || [];
  if (variants.length && bottom - y > 40) {
    y = heading(card.set === "life" ? "COLOURS" : "KINDS", y);
    ctx.font = `600 16px ${BODY}`;
    let x = left, rowY = y;
    for (const item of variants) {
      const label = item.n ? `${item.name} ×${whole(item.n)}` : String(item.name);
      const chip = Math.min(width, ctx.measureText(label).width + 20);
      if (x > left && x + chip > left + width) { x = left; rowY += 36; }
      if (rowY > bottom) break;
      roundRect(ctx, x, rowY - 20, chip, 29, 6);
      if (item.n) { ctx.fillStyle = rgba(tint, .14); ctx.fill(); }
      ctx.strokeStyle = item.n ? rgba(tint, .7) : rgba(muted, .35); ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = item.n ? text : rgba(muted, .7);
      ctx.fillText(clamp(ctx, label, chip - 20, 1)[0], x + 10, rowY);
      x += chip + 8;
    }
    y = rowY + gaps + 30;
  }
  const latest = one.owned ? (one.recent || []).slice(0, 5) : [];
  if (latest.length && bottom - y > 10) {
    y = heading("LATELY", y);
    ctx.font = `400 18px ${BODY}`;
    for (const copy of latest) {
      if (y > bottom + 6) break;
      const right = [gameDay(copy.at), copy.h ? "HOLO" : "", copy.m ? "MAPPED" : "", copy.w ? "FOOTFALL" : ""].filter(Boolean).join(" · ");
      ctx.fillStyle = muted;
      const rightWidth = ctx.measureText(right).width;
      ctx.fillText(right, left + width - rightWidth, y);
      ctx.fillStyle = text;
      ctx.fillText(clamp(ctx, copy.body || copy.sys || "", width - rightWidth - 16, 1)[0] || "", left, y);
      y += 27;
    }
  }
  // the foot: whose the picture is, the maker's line and the card's serial
  if (credit) {
    ctx.font = `600 16px ${BODY}`;
    ctx.fillStyle = muted;
    ctx.fillText(clamp(ctx, credit, CARD_W - 88, 1)[0] || "", 44, CARD_H - 74);
  }
  ctx.font = `700 14px ${MONO}`;
  ctx.fillStyle = rgba(muted, .7);
  ctx.fillText("VOID COMPASS · DISCOVERY CARDS · CODEX", 44, CARD_H - 44);
  const serial = `${String(card.set || "").toUpperCase()}-${pad(card.no)}`;
  ctx.fillText(serial, CARD_W - 44 - ctx.measureText(serial).width, CARD_H - 44);
}
