// Your carrier's posts to Discord, drawn (6.0.1): the Navigation HUD's own hologram and its way of putting things, in the theme
// you're using. The app asks the deck for one when there's something to post (answer, below), and posts in text if it doesn't
// come; Carrier Command's DISCORD tab shows the one POST IT NOW would send. The facts are services/carrier_posts.py's.
//
// Measured in the HUD's pixels, 600 across, and drawn larger. Discord shows a picture 550 by 350 at the most, so one this wide
// and under 380 high is as big as it can be there.
import {NavigationScene} from "/navigation_hud/scene.js";
import "/navigation_hud/moments.js";
import * as Ships from "/assets/holo/ships.js";
import {known, num, plural} from "/assets/holo/words.js";
import {ACCESS, SERVICE} from "./carrier.js";

export const WIDE = 600, SCALE = 2.2;
const CALL = 42, ROW = 34, LEFT = 18, RIGHT = 17, LOCKDOWN_S = 200, ELITE_YEARS = 1286;

// ---- What's on it -----------------------------------------------------------------------------------------------------------------
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], two = (n) => String(n).padStart(2, "0");
// Elite's clock and calendar, the same for everyone: UTC, and its own year.
const hour = (ms) => { const d = new Date(ms); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; };
const day = (ms) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear() + ELITE_YEARS}`; };
const place = (system, body) => body && body.toLowerCase().startsWith(String(system).toLowerCase()) ? body : system;
const apart = (ly) => known(ly) ? `${num(ly)} ly` : "";

export function layout(post) {
  const k = post.carrier, {event, route, departs, planned} = post, now = post.now ?? Date.now(), next = route?.next, here = place(k.at, k.body), there = place(k.to, k.to_body);
  const kind = k.squadron ? "Squadron carrier" : "Fleet carrier", share = k.fuel / k.tank * 100;
  const at = (label, system, sub = "") => ({label, name: system || "Not known", sub}), tritium = known(k.fuel) ? `${k.estimated ? "About " : ""}${num(k.fuel)} of ${num(k.tank)} t` : "";
  const bar = tritium && {bar: share / 100, tone: share <= 15 ? "red" : share <= 40 ? "yellow" : "green", name: "Tritium", words: tritium};
  const trip = route && {trip: route.all ? route.done / route.all : 0, name: route.name || "Her route", words: `${num(route.done)} of ${plural(route.all, "jump")}${route.done < route.all ? `, to ${route.last}` : ""}`};
  const docking = {name: "Who can dock", words: `${ACCESS[k.access] || "Everyone"}${k.access === "none" || k.notorious ? "" : ", no notorious pilots"}`}, scrapped = k.scrapped && {name: "Decommissioning", words: "She’s due to be scrapped", tone: "red"};
  const base = {state: kind, where: k.name, about: [k.callsign], stamp: `Void Compass, ${day(now)}`, high: 206, scene: {left: null}, rows: [bar, trip, docking, scrapped]}, at_ = k.at ? `at ${here}` : "";
  const onward = next ? {icon: "turn", mood: "act", words: `Next: ${next.system}`, note: apart(next.ly)} : null;
  // Off soon: when, where to, and when her pads shut.
  const leaving = departs && there && {figure: {label: "She jumps at", words: hour(departs), unit: "UTC", sub: day(departs)}, call: {icon: "turn", mood: "act", words: `To ${there}`, note: apart(post.ly)}, stamp: "Void Compass", scene: {left: 45}, about: [k.callsign, at_]};
  const pads = departs && {name: "Pads lock", words: departs - now > LOCKDOWN_S * 1000 ? `${hour(departs - LOCKDOWN_S * 1000)} UTC, be aboard by then` : "Locked now"};
  if (event === "jump_plotted") return {...base, about: [k.callsign, at_], figure: at("She’s at", here), call: {icon: "turn", mood: "act", words: there ? `To ${there}` : "Getting ready to jump", note: apart(post.ly)}, ...leaving, state: k.squadron ? "Squadron carrier jump" : "Carrier jump", rows: [pads, bar, trip, docking, scrapped]};
  if (event === "jump_completed") return {...base, figure: known(post.ly) ? {label: "She jumped", words: num(post.ly), unit: "ly", sub: k.from ? `from ${k.from}` : ""} : k.from ? at("She came from", k.from) : at("She’s at", here), call: {icon: "yes", mood: "go", words: here ? `Arrived at ${here}` : "She’s arrived", note: ""}, scene: {arrived: true, age: .95}};
  if (event === "jump_cancelled") return {...base, figure: at("She’s staying at", here), call: {icon: "no", mood: "stop", words: "Jump cancelled", note: there ? `not going to ${there}` : ""}};
  if (event === "cooldown_finished") return {...base, about: next ? [k.callsign, at_] : [k.callsign], figure: next ? at("Next on her route", next.system, [apart(next.ly), known(next.fuel) ? `takes ${num(next.fuel)} t` : ""].filter(Boolean).join(", ")) : at("She’s at", here), call: {icon: "yes", mood: "go", words: "Ready to jump", note: next ? "" : "nothing set"}};
  if (event === "test") return {...base, state: "Webhook test", figure: at("She’s at", here), call: {icon: "yes", mood: "go", words: "Your webhook works", note: "this is how she’ll look"}};
  // POST IT NOW: where she's off to and when, as you've put it or as she's set, and everything anyone coming aboard would ask.
  const bound = post.headed && post.headed.toLowerCase() !== k.at.toLowerCase() ? post.headed : "", said = k.status === "jumping" && leaving ? leaving : {
    about: planned ? [k.callsign, at_] : [k.callsign], figure: planned ? {label: "She leaves at", words: hour(planned), unit: "UTC", sub: day(planned)} : at("She’s at", here),
    call: bound ? {icon: "turn", mood: "act", words: `Bound for ${bound}`, note: ""} : onward || {icon: "yes", mood: "go", words: k.access === "none" ? "Closed to visitors" : "Open to visitors", note: ""}};
  const cells = [tritium && ["Tritium", tritium], known(k.free) && ["Room aboard", `${num(k.free)} t`]].filter(Boolean);
  return {...base, high: 188, ...said, rows: [trip, cells.length && {cells}, docking, k.squadron && k.squadron_name && {name: "Squadron", words: k.squadron_name}, post.services?.length && {name: "Open aboard", items: post.services.map((role) => SERVICE[role] || role)}, scrapped, post.note && {note: post.note}]};
}

// ---- The hologram -----------------------------------------------------------------------------------------------------------------
// One frame of the HUD's scene, `age` seconds into it. It needs a place on the page to have a size, so it's drawn out of sight.
// The last few are kept, for what you type beside it.
const stills = new Map();
async function hologram({age = 6.2, ...data}, palette, ship, high) {
  const key = JSON.stringify([age, data, palette, ship, high]); if (stills.has(key)) return stills.get(key);
  for (let wait = 0; ship && !Ships.ship(ship) && Ships.coming(ship) && wait < 60; wait += 1) await new Promise((done) => setTimeout(done, 50));
  const box = document.createElement("div"), canvas = document.createElement("canvas"), kept = document.createElement("canvas");
  box.style.cssText = `position:fixed;left:-9999px;top:0;width:${WIDE}px;height:${high}px;zoom:${SCALE}`; canvas.style.cssText = "display:block;width:100%;height:100%"; box.append(canvas); document.body.append(box);
  const player = new NavigationScene({deck: canvas});
  try {
    player.update({stage: "carrier", form: "post", shipKey: ship || "", data, palette: {...palette, hud: palette.accent, state: palette.accent}, mode: "still", visible: true, textScale: 1});
    if (player.renderer !== "three") return null;                    // no 3D on this PC: the words are enough
    const state = {...player.state, identity: `${player.state.identity}|frame`, clock: 0}, scene = player.surface.get(state, player.palette);
    for (; state.clock < age; state.clock += .05) scene.update(state);
    player.surface.render([{state, alpha: 1, fold: 1}], player.palette, {});
    kept.width = canvas.width; kept.height = canvas.height; kept.getContext("2d").drawImage(canvas, 0, 0);
  } finally { player.dispose(); box.remove(); }
  stills.set(key, kept); while (stills.size > 3) stills.delete(stills.keys().next().value);
  return kept;
}

// ---- Drawing it ---------------------------------------------------------------------------------------------------------------------
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), clear = (hex, alpha) => `rgba(${rgb(hex).join(",")},${alpha})`;
const mix = (a, b, share) => { const to = rgb(b); return `#${rgb(a).map((v, i) => Math.round(v + (to[i] - v) * share).toString(16).padStart(2, "0")).join("")}`; };
const ICONS = {yes: ["M7.4 12.4l3.2 3.2 6-7", 2.6], no: ["M5.4 18.6L18.6 5.4", 2.4], turn: ["M8.6 17v-4.2q0-2.6 2.6-2.6h4M13 6.8l3.4 3.4-3.4 3.4", 2.3]};
const COLOURS = {bg: "#070b10", panel: "#0d141c", text: "#dcebf3", muted: "#91a8b7", dim: "#607584", accent: "#00d1ff", orange: "#ff8a3d", green: "#54e39a", yellow: "#f5c76d", red: "#ff6b70"};

// The deck's own colours and type as they are now: a skin's, or the HUD's where the theme has none.
function dressed() {
  const style = getComputedStyle(document.documentElement), read = (name) => style.getPropertyValue(name).trim();
  return {palette: Object.fromEntries(Object.entries(COLOURS).map(([name, usual]) => [name, /^#[0-9a-f]{6}$/i.test(read(`--${name}`)) ? read(`--${name}`) : usual])),
    face: read("--skin-text") || '"Skin Saira", "Segoe UI", sans-serif', display: read("--skin-display") || '"Skin Michroma", "Skin Saira", sans-serif'};
}

// A pen that measures before it writes: one that's too long is set smaller, never cut off.
function pen(c, {palette, face, display}) {
  const font = (size, weight, wide) => { c.font = `${weight} ${size}px ${wide ? display : face}`; };
  const across = (words, {size = 14, weight = 500, wide = false} = {}) => { font(size, weight, wide); return c.measureText(words).width; };
  const write = (words, x, y, {size = 14, weight = 500, wide = false, ink = palette.text, right = false, room = 1e4, halo = 0} = {}) => {
    const long = across(words, {size, weight, wide}); font(long > room ? Math.max(8, size * room / long) : size, weight, wide);
    c.fillStyle = ink; c.textAlign = right ? "right" : "left"; c.textBaseline = "alphabetic";
    if (halo) { c.shadowColor = palette.bg; c.shadowBlur = halo * SCALE; c.fillText(words, x, y); }
    c.fillText(words, x, y); c.shadowBlur = 0; return Math.min(long, room);
  };
  // Words over as many lines as they need; a list breaks between its names, never inside one.
  const wrap = (parts, gap, room, style) => { const out = []; let line = ""; for (const part of parts) { const more = line ? line + gap + part : part; if (line && across(more, style) > room) { out.push(line); line = part; } else line = more; } return line ? [...out, line] : out; };
  return {across, write, wrap};
}

const BIG = {size: 27, weight: 400, wide: true}, NAMES = {size: 14, weight: 600}, NOTE = {size: 14.5, weight: 500};
// A name too long for one line is set on two.
function broken(name, across) {
  const words = String(name).split(" "); if (words.length < 2 || across(name, BIG) <= 270) return [name];
  return words.slice(1).map((_word, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]).reduce((best, two_) => Math.max(...two_.map((x) => across(x, BIG))) < Math.max(...best.map((x) => across(x, BIG))) ? two_ : best);
}

export async function paint(post, look = dressed()) {
  const {palette: p, face, display} = look, first = (list) => list.split(",")[0].trim(), tone = p.accent, quiet = mix(p.muted, p.text, .35), plate = mix(p.bg, p.panel, .35), rule = clear(tone, .2);
  await Promise.all([[500, face], [600, face], [700, face], [400, display]].map(([weight, one]) => document.fonts.load(`${weight} 20px ${first(one)}`).catch(() => {})));
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d"), {across, write, wrap} = pen(c, look), said = layout(post), {high, figure, call} = said, mood = {go: p.green, stop: p.red, act: p.yellow}[call.mood] || tone, edge = WIDE - RIGHT;
  const rows = said.rows.filter(Boolean).map((row) => row.note ? {...row, lines: row.note.split("\n").flatMap((part) => wrap(part.split(/\s+/), " ", edge - LEFT - 14, NOTE)).slice(0, 8)} : row.items ? {...row, lines: wrap(row.items, "  ·  ", edge - LEFT - 112, NAMES).slice(0, 4)} : row);
  for (const row of rows) row.high = row.note ? row.lines.length * 19.5 + 25 : row.items ? Math.max(ROW, row.lines.length * 19 + 15) : known(row.trip) ? 50 : ROW;
  const H = high + CALL + rows.reduce((sum, row) => sum + row.high, 4); canvas.width = Math.round(WIDE * SCALE); canvas.height = Math.round(H * SCALE); c.scale(SCALE, SCALE);
  // The HUD's plate: one corner cut, the hologram in its own light, quieter behind the words.
  c.beginPath(); [[15, 0], [WIDE, 0], [WIDE, H], [0, H], [0, 15]].forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.clip(); c.fillStyle = plate; c.fillRect(0, 0, WIDE, H); c.fillStyle = p.bg; c.fillRect(0, 0, WIDE, high);
  const fade = (x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); stops.forEach(([at, ink]) => g.addColorStop(at, ink)); return g; };
  c.save(); c.beginPath(); c.rect(0, 0, WIDE, high); c.clip(); c.save(); c.translate(WIDE * .3, high * .56); c.scale(1, high * .7 / (WIDE * .58)); const light = c.createRadialGradient(0, 0, 0, 0, 0, WIDE * .58); light.addColorStop(0, clear(tone, .17)); light.addColorStop(.76, clear(tone, 0)); c.fillStyle = light; c.fillRect(-WIDE, -WIDE, WIDE * 3, WIDE * 3); c.restore();
  const shown = await hologram(said.scene, p, post.ship, high).catch((error) => { console.warn("Void Compass: a post went without its hologram", error); return null; }); if (shown) c.drawImage(shown, 0, 0, WIDE, high);
  c.fillStyle = fade(0, 0, 0, high * .26, [[0, clear(p.bg, .75)], [1, clear(p.bg, 0)]]); c.fillRect(0, 0, WIDE, high * .26); c.fillStyle = fade(WIDE * .5, 0, WIDE * .76, 0, [[0, clear(p.bg, 0)], [1, clear(p.bg, .72)]]); c.fillRect(WIDE * .5, 0, WIDE * .5, high); c.restore();
  c.save(); c.shadowColor = clear(tone, .8); c.shadowBlur = 12 * SCALE; c.fillStyle = fade(0, 0, WIDE, 0, [[0, tone], [.46, clear(tone, .55)], [1, clear(tone, .18)]]); c.fillRect(0, high - 2, WIDE, 2); c.restore();
  c.strokeStyle = clear(tone, .85); c.lineWidth = 2; for (const line of [[[1, 22], [1, 15], [15, 1], [22, 1]], [[WIDE - 17, 1], [WIDE - 1, 1], [WIDE - 1, 17]]]) { c.beginPath(); line.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
  const diamond = (x, y, r, ink, shine) => { c.save(); c.translate(x, y); c.rotate(Math.PI / 4); c.shadowColor = tone; c.shadowBlur = shine * SCALE; c.fillStyle = ink; c.fillRect(-r, -r, r * 2, r * 2); c.restore(); };
  // Who she is, and the one thing that matters, large.
  diamond(LEFT + 6, 22, 3.8, tone, 8); const named = write(said.state, LEFT + 19, 27, {size: 14, weight: 400, wide: true, ink: tone, halo: 5}), about = said.about.filter(Boolean).join(", ");
  write(said.where, edge, 28, {size: 19, weight: 700, right: true, halo: 6, room: edge - LEFT - 45 - named}); if (about) write(about, edge, 46, {size: 13.5, ink: quiet, right: true, halo: 6, room: 400}); write(said.stamp, LEFT, high - 12, {size: 11.5, ink: mix(p.dim, p.muted, .5), halo: 5});
  if (figure.sub) write(figure.sub, edge, high - 19, {size: 15.5, weight: 600, right: true, halo: 6, room: 290});
  const label = (y) => write(figure.label, edge, y, {size: 14.5, ink: quiet, right: true, halo: 6});
  if (figure.name) { const lines = broken(figure.name, across), low = high - (figure.sub ? 46 : 24); lines.forEach((line, i) => write(line, edge, low - (lines.length - 1 - i) * 32, {...BIG, right: true, halo: 8, room: 290})); label(low - lines.length * 32 - 2); }
  else { const unit = write(figure.unit, edge, high - 46, {size: 18, ink: quiet, right: true, halo: 6}) + 7; write(figure.words, edge - unit, high - 46, {size: 50, weight: 400, wide: true, right: true, halo: 8, room: 290 - unit}); label(high - 96); }
  // The line that says what's happening.
  let y = high; c.fillStyle = fade(0, 0, WIDE * .72, 0, [[0, clear(mood, .24)], [1, clear(mood, 0)]]); c.fillRect(0, y, WIDE, CALL); c.fillStyle = mood; c.fillRect(0, y, 4, CALL);
  const [path, thick] = ICONS[call.icon]; c.save(); c.translate(LEFT, y + CALL / 2 - 10.5); c.scale(.875, .875); c.strokeStyle = mood; c.lineWidth = 2.4; c.beginPath(); c.arc(12, 12, 9.5, 0, 7); c.stroke(); c.lineWidth = thick; c.stroke(new Path2D(path)); c.restore();
  const noted = call.note ? write(call.note, edge, y + CALL / 2 + 5.2, {size: 15, weight: 600, right: true, room: 250}) + 16 : 0; write(call.words, LEFT + 31, y + CALL / 2 + 6.2, {size: 18, weight: 400, wide: true, ink: mood, room: edge - LEFT - 31 - noted}); y += CALL;
  // The rows under it.
  const pair = (name, words, left, right, at, ink = p.text) => { const long = write(name, left, at, {ink: quiet}); write(words, right, at, {size: 14.5, weight: 600, right: true, ink, room: right - left - long - 14}); return long; };
  for (const row of rows) {
    const at = y + ROW / 2 + 5; c.fillStyle = rule; c.fillRect(0, y, WIDE, 1);
    if (row.cells) row.cells.forEach(([name, words], i) => { const half = WIDE / 2; if (i) { c.fillStyle = rule; c.fillRect(half, y + 8, 1, ROW - 16); } pair(name, words, i ? half + 14 : LEFT, i || row.cells.length < 2 ? edge : half - 14, at); });
    else if (row.note) { c.fillStyle = clear(tone, .07); c.fillRect(0, y + 1, WIDE, row.high - 1); c.fillStyle = tone; c.fillRect(LEFT, y + 12, 2.5, row.high - 23); row.lines.forEach((line, i) => write(line, LEFT + 14, y + 25.5 + i * 19.5, NOTE)); }
    else if (row.items) { write(row.name, LEFT, at, {ink: quiet}); row.lines.forEach((line, i) => write(line, edge, at + i * 19, {...NAMES, right: true})); }
    else if (known(row.trip)) {
      pair(row.name, row.words, LEFT, edge, y + 20); const from = LEFT + 3, to = edge - 4, mid = y + 36, spot = from + (to - from) * Math.min(1, row.trip);
      for (const [end, ink] of [[to, clear(tone, .25)], [spot, tone]]) { c.lineWidth = 2.4; c.strokeStyle = ink; c.beginPath(); c.moveTo(from, mid); c.lineTo(end, mid); c.stroke(); } c.beginPath(); c.arc(to, mid, 4.4, 0, 7); c.fillStyle = mix(p.bg, tone, .45); c.fill(); diamond(spot, mid, 4.6, p.text, 9);
    } else {
      const long = pair(row.name, row.words, LEFT, edge, at, p[row.tone && !known(row.bar) ? row.tone : "text"]);
      if (known(row.bar)) { const x = LEFT + long + 14, wide = edge - across(row.words, {size: 14.5, weight: 600}) - 14 - x; c.fillStyle = clear(p[row.tone], .2); c.fillRect(x, at - 8.5, wide, 8); c.fillStyle = p[row.tone]; c.fillRect(x, at - 8.5, wide * Math.max(0, Math.min(1, row.bar)), 8); }
    }
    y += row.high;
  }
  return canvas;
}

// ---- Handing it over ----------------------------------------------------------------------------------------------------------------
const bytes = (canvas) => Uint8Array.from(atob(canvas.toDataURL("image/png").split(",")[1]), (one) => one.charCodeAt(0));
// The app wants one to post. It's told when it can't be drawn, so the post goes out in text at once.
export async function answer(id, url) {
  const where = url(`/api/picture/${id}`), asked = await fetch(where, {cache: "no-store"}); if (!asked.ok) { await asked.arrayBuffer().catch(() => null); return; }
  let png = new Uint8Array(); try { png = bytes(await paint(await asked.json())); } catch (error) { console.warn("Void Compass: a post for Discord couldn't be drawn", error); }
  await (await fetch(where, {method: "POST", cache: "no-store", headers: {"Content-Type": "image/png"}, body: png})).arrayBuffer().catch(() => null);
}
