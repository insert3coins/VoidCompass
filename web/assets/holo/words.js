// What the readings say, in words (6.0.1): the numbers, the sums that move with the clock and the one line that says what
// to do. Pocket Deck's screens and the Navigation HUD both use it, so they always say the same. Nothing here touches the
// page, and a reading Elite hasn't given is left out, never guessed.

export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const known = (value) => value !== null && value !== undefined && value !== "" && !Number.isNaN(value);
// Never "-0": what rounds to nothing is nothing.
export const num = (value, digits = 0) => known(value) ? Number(value).toLocaleString("en-GB", {maximumFractionDigits: digits, minimumFractionDigits: digits}).replace(/^-(?=[0.,]+$)/, "") : "—";
export const credits = (value) => { const n = Number(value) || 0; return n >= 1e9 ? `${num(n / 1e9, 1)}B` : n >= 1e6 ? `${num(n / 1e6, 1)}M` : num(n); };
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${Number(n) === 1 ? one : many}`;
export const minus = (text) => String(text).replace("-", "−");
export const sentence = (text) => { const s = String(text || "").trim(); return s ? s[0].toUpperCase() + s.slice(1) : s; };
// "High security"; and "Anarchy", Elite's word for a system with none.
export const secured = (word) => { const said = sentence(String(word || "").replace(/ security$/i, "").toLowerCase()); return /^(anarchy)?$/i.test(said) ? said : `${said} security`; };

// ---- Sums: points are [metres east, metres north] ------------------------------------------------------------------
export const away = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const bearing = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360;
export const three = (deg) => `${String(Math.round(deg) % 360).padStart(3, "0")}°`;
export const metres = (m) => m < 1000 ? [num(m), "m"] : [num(m / 1000, m < 100000 ? 2 : 0), "km"];
export const turnTo = (heading, to) => ((to - heading + 540) % 360) - 180;
export const turnWords = (turn) => Math.abs(turn) < 12 ? "Straight ahead" : Math.abs(turn) > 150 ? "Behind you" : `Turn ${turn > 0 ? "right" : "left"} ${Math.round(Math.abs(turn))}°`;
export const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s)) % 60).padStart(2, "0")}`;
// The way to a place: how far, which way to turn, its bearing. Null until both are known.
export function way(from, heading, to) {
  if (!from || !to) return null;
  const [m, u] = metres(away(from, to)), at = bearing(from, to), turn = turnTo(heading ?? 0, at);
  return {m, u, at, turn, words: known(heading) ? turnWords(turn) : `Bearing ${three(at)}`};
}
// The shortest walk that leaves every sample's ring: tried in each direction.
export function wayOut(you, samples, need) {
  if (samples.every((one) => away(one.at, you) >= need)) return null;
  let best = null;
  for (let deg = 0; deg < 360; deg += 1) {
    const dir = [Math.sin(deg * Math.PI / 180), Math.cos(deg * Math.PI / 180)]; let far = 0;
    for (const one of samples) { const dx = you[0] - one.at[0], dy = you[1] - one.at[1], along = dx * dir[0] + dy * dir[1], root = along * along - (dx * dx + dy * dy - need * need); if (root > 0) far = Math.max(far, -along + Math.sqrt(root)); }
    if (!best || far < best.m) best = {m: far, deg, at: [you[0] + dir[0] * far, you[1] + dir[1] * far]};
  }
  return best;
}

// ---- Stars and worlds -------------------------------------------------------------------------------------------------
// Elite's stars, by the first letter of their class; what an unknown one gets is a plain grey.
export const STAR = {O: "#9db4ff", B: "#aabfff", A: "#cad7ff", F: "#fff3cf", G: "#ffe9a0", K: "#ffc57d", M: "#ff9350", L: "#d4553a", T: "#b8475a", Y: "#8f4a6a",
  N: "#a9dcff", D: "#e6efff", H: "#6a5a8c", W: "#8ad1ff", C: "#ff7a5c", S: "#ff8d5c", "": "#8fa3b8"};
// Worlds, by kind (hud_moments.body_kind).
export const WORLD = {gas: "#d9b48a", ice: "#bfe3ee", rock: "#a68b76", metal: "#8f8f95", water: "#5aa7d8", earth: "#69c07a", ammonia: "#c8a24e"};
// Each officer's own colour: where their orders point on the map, and their name in your stream's chat.
export const OFFICER = {watcher: "#e0574f", aster: "#d9a441", axiom: "#8f9bff", meridian: "#3fbf8f", lyra: "#74ddff", nova: "#e3b0ff", parallax: "#6fe8df", rivet: "#e0915a"};
export const starTint = (star) => star === "TTS" ? "#ffb066" : STAR[String(star || "")[0]] || STAR[""];   // a T Tauri is a young sun, not a T dwarf
// What kind of star a class is, for drawing it: its spectral letter, or one of the odd ones.
export function starFamily(star) {
  const s = String(star || "").toUpperCase();
  if (!s) return "unknown";
  if (["H", "BH", "SUPERMASSIVEBLACKHOLE"].includes(s)) return "blackhole";
  if (["N", "NS"].includes(s)) return "neutron";
  if (s[0] === "D") return "dwarf";
  if (s === "TTS") return "tauri";
  if (s === "AEBE") return "a";
  if (s === "X") return "exotic";
  return {W: "wolf", C: "carbon", S: "m"}[s[0]] || ("OBAFGKMLTY".includes(s[0]) ? s[0].toLowerCase() : "unknown");
}
export const starName = (star) => ({N: "Neutron", H: "Black hole", TTS: "T Tauri", AEBE: "Herbig"}[star] || (String(star)[0] === "D" ? "White dwarf" : star || "?"));
export const starChip = (star) => star === "N" || star === "H" ? star : String(star || "·").slice(0, star?.startsWith?.("D") ? 2 : 1) || "·";
export const scoopWords = (stop) => !stop ? "" : stop.scoop ? "You can scoop there" : stop.scoop === false ? "No fuel there" : "Its star isn't known";
export const warmth = (k) => known(k) ? minus(num(k - 273.15)) : null;
export function airWords(d) {
  const body = d.body || {}, thick = known(body.pressure_atm) ? `${num(body.pressure_atm, body.pressure_atm < .1 ? 3 : 2)} atm` : "";
  return [sentence(body.atmosphere) || (body.class ? "No atmosphere" : ""), body.atmosphere ? thick : ""].filter(Boolean).join(", ");
}

// ---- The jump, as the game counts it ---------------------------------------------------------------------------------
// The PC's jump clock, on the PC's time: the charge, four numbers from StartJump, the drive engaging, then witch space
// until your own jumps say you arrive. Never timed here.
export function jumpReading(c, now) {
  if (!c) return null;
  const hyper = c.kind !== "supercruise", word = hyper ? "Jump" : "Supercruise";
  if (!c.exact || !known(c.jump)) return {phase: "charge", kind: c.kind, words: "FSD charging", drive: "Charging", fill: null, left: null};
  const from = c.press ?? c.count ?? c.start, count = c.count ?? c.engage - 4000;
  if (now < count) return {phase: "charge", kind: c.kind, words: "FSD charging", drive: "Charging", fill: from < count ? (now - from) / (count - from) * 100 : 0, left: Math.ceil((count - now) / 1000)};
  if (now < c.engage && !c.jumped) { const n = Math.max(1, Math.ceil((c.engage - now) / 1000)); return {phase: "count", kind: c.kind, count: n, beat: 1 - ((c.engage - now) / 1000 % 1 || 1), words: `${word} in ${n}`, drive: `In ${n}`, fill: (now - count) / (c.jump - count) * 100}; }
  if (now < c.jump && !c.jumped) return {phase: "engage", kind: c.kind, words: "Engage", drive: "Engage", fill: (now - count) / (c.jump - count) * 100};
  const left = known(c.arrive) ? Math.max(1, Math.ceil((c.arrive - now) / 1000)) : null;
  return {phase: "witch", kind: c.kind, words: hyper ? "Witch space" : "Supercruise", drive: hyper ? "Witch space" : "Engaged", age: (now - c.jump) / 1000, left, fill: known(c.arrive) && c.arrive > c.jump ? Math.min(100, (now - c.jump) / (c.arrive - c.jump) * 100) : null};
}
// Seconds until the drive has cooled, from the jump clock's cooldown: null when your own jumps haven't said yet.
export const coolLeft = (cool, now) => cool?.ready ? Math.max(0, Math.ceil((cool.ready - now) / 1000)) : null;

// ---- What to do now -----------------------------------------------------------------------------------------------------
// Each answer: {icon, mood, words, note, small}. Icons: yes, no, wait, turn, aim. Moods: go, stop, act (do this now) and
// plain (it's only telling you).
const say = (icon, mood, words, note = "", small = "") => ({icon, mood, words, note, small});

// Where you stand with the samples you've taken: how far the nearest is, and the shortest way clear of them all.
export function sampling(d) {
  const s = d.sample || {}, need = s.colony_m, taken = s.taken || [], you = d.you?.at;
  const reach = you ? taken.map((one) => ({n: one.n, m: away(one.at, you)})).sort((a, b) => a.m - b.m) : [], near = reach[0]?.m;
  return {need, taken, you, reach, near, out: you && need ? wayOut(you, taken, need) : null, clear: Boolean(known(near) && need && near >= need)};
}
export function sampleSays(d, at = sampling(d)) {
  const s = d.sample, next = `Sample ${s.progress + 1} of 3 next`;
  if (!known(at.near)) return say("wait", "plain", "Sampling", next, at.you ? "Where you took the last one isn't known" : "Your position isn't known yet");
  if (!at.need) return say("wait", "plain", "Keep your distance", next, "How far this one needs isn't known");
  if (at.clear) return say("yes", "go", "Good to sample", `Sample ${s.progress + 1} of 3`, s.progress === 2 ? "The last one this species needs" : "One more after this");
  return say("no", "stop", "Too close", `${num(at.out?.m)} m to go`, `Shortest way clear: ${three(at.out?.deg || 0)}`);
}
// Nothing being sampled: what's still here to find.
export function searchSays(d) {
  const left = d.left || [];
  if (d.signals && d.logged >= d.signals) return say("yes", "go", "All logged", plural(d.signals, "species", "species"), "Nothing left to sample here");
  if (!d.out) return say("wait", "plain", "Not on foot", "", "This fills in when you step out");
  return say("wait", "plain", "Nothing sampled yet", left.length ? "Scan one to begin" : "", left.length ? "Three samples of each, spread out" : "");
}

// On foot, going to the waypoint you've set.
export function footGoing(t) {
  if (t.distance_m < 15) return say("yes", "go", "You're there", t.label);
  const [m, u] = metres(t.distance_m), words = known(t.turn) ? turnWords(t.turn) : `Bearing ${three(t.bearing)}`;
  return say("turn", known(t.turn) && Math.abs(t.turn) < 12 ? "go" : "act", words, `To ${t.label}`, `${m} ${u}${t.eta_s ? `, about ${soon(t.eta_s)}` : ""}`);
}
// "to Night Heron", or "to your ship" while her name isn't known.
export const toShip = (name) => `to ${name === "Your ship" ? "your ship" : name}`;
// "rig 2", "rigs 2 and 4", by their numbers.
export const rigNames = (n) => n.length > 1 ? `rigs ${n.slice(0, -1).join(", ")} and ${n.at(-1)}` : `rig ${n[0]}`;
// The rigs in the order to collect them, and the sums the answer below and both screens need. `d.ship`: whether your ship's
// down near you, and when it came if it was just now. Going aboard or logging out loses the rigs still out.
export function rigRound(d, now = Date.now()) {
  const holds = d.holds || {}, own = holds.RHINO || {}, mother = holds.SHIP || {}, rigs = d.rigs || [], you = d.you?.at, heading = d.you?.heading;
  const order = (d.order || []).map((n) => rigs.find((rig) => rig.n === n)).filter(Boolean), ready = order.filter((rig) => rig.ready), next = ready[0] || order[0];
  return {own, rigs, you, heading, order, ready, next, full: Boolean(own.capacity && own.used >= own.capacity), home: d.home && you ? way(you, heading, d.home.at) : null,
    to: next && you ? way(you, heading, next.at) : null, spot: d.spot, spotWay: d.spot && you && !d.spot.here ? way(you, heading, d.spot.at) : null, free: own.capacity ? own.capacity - own.used : null,
    left: next?.ready_s && !next.collecting ? next.ready_s - next.fill_s : null, busy: rigs.find((rig) => rig.collecting),
    there: Boolean(d.ship?.there), came: known(d.ship?.came) && now / 1000 - d.ship.came < 180, loses: rigs.length ? `Going aboard or logging out loses ${rigNames(rigs.map((rig) => rig.n))}` : "",
    // The same, short enough for a row that has other things in it.
    stay: rigs.length ? "Rigs out: don't go aboard or log out" : "",
    // The room left in the ship; null when Elite has only told us what went in on this trip.
    room: mother.capacity && known(mother.used) && !mother.partial ? Math.max(0, mother.capacity - mother.used) : null};
}
// `press`: how a rig gets marked from where you're reading this.
export function rhinoSays(d, r = rigRound(d), press = "With your rig key") {
  const rhino = d.vehicle === "rhino", {home, next, to, spot, spotWay, rigs, you, busy} = r;
  if (!d.on_surface) return say("wait", "plain", "Not on a surface", "", "This fills in when you drive out");
  if (r.full && r.room === 0) return say("no", "stop", "Both holds full", "", "No room in the ship either");
  // A full hold goes over to the ship from beside it, never by going aboard with rigs out.
  if (r.full) return r.there ? say("turn", "act", "Transfer to your ship", "Request to board first", "Then transfer it from the boarding spot") : say("no", "stop", "Call your ship", "Then transfer the cargo", "Request to board once it's down, and transfer it from there");
  if (r.came && rigs.length) return say("no", "act", "Your ship's here", "Don't go aboard yet", r.loses);
  if (busy) return say("wait", "act", `Collecting rig ${busy.n}`, known(r.free) ? `Room for ${num(r.free)} t` : "", busy.haul ? `${num(busy.haul)} t so far` : "");
  if (next?.ready) return say("yes", "go", `Collect rig ${next.n}`, to ? `${to.m} ${to.u}, ${to.words.toLowerCase()}` : "", [known(d.per_visit) ? `About ${num(d.per_visit)} t` : "", known(r.free) ? `room for ${num(r.free)} t` : ""].filter(Boolean).join(", "));
  if (d.target && !rigs.length && you) { const go = way(you, r.heading, d.target.at); return say("turn", "act", go.words, `To ${d.target.label}`, `${go.m} ${go.u}`); }
  if (!rhino) return say(home ? "turn" : "wait", "plain", home ? home.words : "Driving", home ? "To your ship" : "", home ? `${home.m} ${home.u}` : "");
  if (spot?.here) return say("yes", "go", "Rig OK here", rigs.length ? `Rig ${rigs.length + 1} of 6` : "", next ? `Rig ${next.n} next, ${next.ready_s ? clock(r.left) : "filling"}` : "");
  if (!rigs.length) return say("wait", "plain", "No rigs down", d.inside ? "Mark one as you deploy it" : "The Rhino's aboard", d.inside ? press : "Take it out for the next deposit");
  return say("wait", "plain", d.full ? "All rigs down" : "Rigs filling", next?.ready_s ? `Rig ${next.n} next, ${clock(r.left)}` : "", spotWay ? `Room for another: ${spotWay.m} ${spotWay.u}, ${spotWay.words.toLowerCase()}` : "");
}

// A rock against what you're after in this ring. `lead`, `leadShare`: what its figure shows (6.0.2), which is the best seller
// in it when what you're after isn't in it (`missing`). None of it in the rock is never good, and never the run's best.
export function rockShare(d) {
  const part = (name) => d.rock ? Number((d.rock.ores || []).find(([ore]) => ore === name)?.[1] || 0) : null;
  const share = part(d.wanted || ""), least = d.least, rocks = d.rocks || [], lead = d.lead ?? d.wanted ?? "";
  return {share, least, good: known(least) ? share > 0 && share >= least : null, best: rocks.length > 1 && share > 0 && share >= Math.max(...rocks),
    lead, leadShare: part(lead), missing: Boolean(d.rock) && lead !== (d.wanted || "")};
}
export function rockSays(d, r = rockShare(d)) {
  const want = d.wanted || "", rock = d.rock;
  if (!rock) return say("wait", "plain", "No rock yet", "", "Prospect one to begin");
  if (rock.core) return say("yes", "go", "Crack it", `${rock.core} core`, "Seismic charges in the fissures");
  if (known(rock.remaining) && rock.remaining < 1) return say("no", "stop", "Mined out", "", "Prospect the next one");
  if (r.good) return say("yes", "go", "Mine it", `${num(r.share, 1)}% ${want}`, r.best ? "The best rock of this run" : `Over your ${num(r.least)}%`);
  if (r.good === false) return say("no", "stop", "Leave it", r.share ? `Only ${num(r.share, 1)}% ${want}` : `No ${want}`, "Prospect the next one");
  return say("aim", "plain", "Your call", want ? `${num(r.share, 1)}% ${want}` : "", "Set what you're after on the Mining page and this says");
}
// The rock it's drawn as: one of a few shapes, with more ore showing in a richer one. `form` says when it's another rock.
export function rockForm(seed, share) {
  const shape = (seed || 1) % 6 + 3, rich = (Math.round(Math.min(.4, Math.max(0, (share || 0) / 190)) / .04) * .04).toFixed(2);
  return {form: `${shape} ${rich}`, seed: shape, rich: Number(rich)};
}

// On a route: whether you can jump. `cool`: {left} while the drive's cooling.
export function routeSays(r, s, cool) {
  const next = r.stops[r.at + 1], ly = known(next.ly) ? `, ${num(next.ly, 1)} ly` : "";
  if (cool) return say("wait", "plain", "Drive cooling", known(cool.left) && cool.left ? `Ready in ${cool.left}` : "", `Next: ${next.name}${ly}`);
  if (s.locked) return say("no", "stop", "Mass locked", "Get clear first", `Next: ${next.name}`);
  if (known(r.tank_jumps) && r.tank_jumps < 1) return say("no", "stop", "Not enough fuel", `${num(s.fuel, 1)} t left`, "Scoop before you jump");
  return say("yes", "go", "Clear to jump", `${next.name}${ly}`, scoopWords(next));
}
export function spaceSays(s, cool) {
  if (cool) return say("wait", "plain", "Drive cooling", known(cool.left) && cool.left ? `Ready in ${cool.left}` : "");
  if (s.locked) return say("no", "stop", "Mass locked", "Get clear to jump");
  return say("wait", "plain", "No route plotted", "Plot one in the galaxy map", "And it shows here");
}
export function jumpSays(j, to) {
  const far = known(to.ly) ? `${num(to.ly, 1)} ly` : "";
  if (j.phase === "charge") return say("wait", "act", "Drive charging", to.name, [far, scoopWords(to.star ? to : null).toLowerCase()].filter(Boolean).join(", "));
  if (j.phase === "witch") return say("wait", "plain", "Witch space", j.left ? `Out in about ${j.left} s` : "", `At ${to.name}`);
  return say("yes", "go", j.count ? `Jump in ${j.count}` : "Engage", to.name, far);
}

// Coming down to a world, over it, or landed on it. How steep the way down to your target is, when there's one.
export const steepness = (d) => d.target && known(d.altitude_m) && d.target.distance_m > 0 ? Math.round(Math.atan2(d.altitude_m, d.target.distance_m) * 180 / Math.PI) : null;
export function worldSays(d, down = steepness(d)) {
  const t = d.target, body = d.facts || {}, [high, unit] = known(d.altitude_m) ? metres(d.altitude_m) : ["—", ""];
  if (d.landed) return say("yes", "go", "Landed", t ? `${t.label}: ${metres(t.distance_m).join(" ")}` : "", t && known(t.turn) ? turnWords(t.turn) : "");
  if (d.glide) return say("wait", "plain", "Glide", `${high} ${unit} up`, known(down) ? `${down}° down to ${t.label}` : "");
  if (t) return say("turn", "act", known(t.turn) ? turnWords(t.turn) : `Bearing ${three(t.bearing)}`, `To ${t.label}`, known(down) ? `Then ${down}° down` : "");
  if (known(body.gravity_g) && body.gravity_g >= 2) return say("aim", "stop", "Mind the gravity", `${num(body.gravity_g, 1)} g`, "Come down slowly");
  return say("wait", "plain", "No landing spot set", "Set one on Planetary Operations", "And this points you to it");
}

export function fightSays(d, s) {
  const t = d.target;
  if (!t && s.danger === false) return say("yes", "go", "All clear", "Nobody in your sights");
  if (!t) return say("no", "stop", s.interdicted ? "Interdiction" : "In danger", s.locked ? "You're mass locked" : "Supercruise gets you out", "Target someone and they show here");
  if (t.wanted) return say("aim", "act", "They're wanted", t.bounty ? `${num(t.bounty)} cr bounty` : sentence(t.legal), "You may fire on them");
  if (t.stage < 3) return say("wait", "plain", "Scanning them", `${num(t.stage)} of 3`, "Wait for it before you fire");
  return say("no", "stop", "Not wanted", sentence(t.legal) || "Clean", "Firing on them is a crime");
}

// Your carrier: what she's at, as the one figure and the line that says what to do. `k` is the deck's facts of her, `stops` what's
// left of her route, `now` in ms. `departs` (ms) is the HUD's own clock for it; `aboard` is that you're on her, `transit` that
// she's jumping with you on board, `soon` that Elite says she's about to. Her pads lock 3 min 20 s before she goes.
const LOCKDOWN_S = 200;
export const long = (s) => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : clock(s);
const WAY_IN_S = 1.25, OUT_S = 12;       // how long she takes to go into witch space (moments.js), and is news for once she's out
export function carrierSays(k, stops, now, {departs = null, aboard = false, transit = false, soon = false} = {}) {
  // Elite has her at the next system a second after she goes, and forgets where she was bound: it's still where she's going.
  const to = k.to || (transit && k.status !== "jumping" ? k.at : "");
  const at = departs ?? ((k.status === "jumping" || transit) && k.departs ? Date.parse(k.departs) : null), left = known(at) ? (at - now) / 1000 : null, going = known(left) && left > 0, locked = going && left <= LOCKDOWN_S, next = stops[0];
  const away = transit || k.status === "jumping" && known(left) && left <= 0, jumping = k.status === "jumping" || going || transit || soon, rest = k.status === "cooldown" && k.departs ? Date.parse(k.departs) / 1000 + k.cool_s - now / 1000 : null;
  const call = away ? {icon: "wait", mood: "plain", words: "She’s jumping", note: to} : locked ? {icon: "no", mood: aboard ? "plain" : "stop", words: "Pads are locked", note: aboard ? "You’re aboard, so you’re going too" : "You can’t land till she’s there", brief: aboard ? "You’re aboard" : ""}
    : going ? {icon: "wait", mood: "act", words: `Pads lock in ${clock(left - LOCKDOWN_S)}`, note: "Be aboard by then"} : jumping ? {icon: "wait", mood: "act", words: "She’s getting ready", note: "Elite hasn’t said when"}
      : k.cancelled ? {icon: "wait", mood: "plain", words: "Jump cancelled", note: "Her drive needs a moment"} : k.status === "cooldown" ? {icon: "wait", mood: "plain", words: "Her drive’s cooling", note: known(rest) && rest > 0 ? `Ready in ${clock(rest)}` : next ? `Then ${next.system}` : ""}
        : next && known(next.fuel) && known(k.fuel) && k.fuel < next.fuel ? {icon: "no", mood: "stop", words: "Not enough tritium", note: `${next.system} takes ${num(next.fuel)} t, and she has ${num(k.fuel)} in her tank`}
        : next ? {icon: "turn", mood: "plain", words: "Set her next jump", note: [next.system, known(next.ly) ? `${num(next.ly)} ly` : ""].filter(Boolean).join(", ")} : {icon: "yes", mood: "go", words: "Ready to jump", note: "Nothing set"};
  const figure = going ? {label: "She jumps in", figure: long(left), sub: to ? `To ${to}` : "", figureMood: locked ? "act" : ""} : jumping ? {label: "She’s going to", figure: to || "Somewhere new", big: "words", sub: ""}
    : known(k.fuel) ? {label: k.estimated ? "Tritium, about" : "Tritium aboard", figure: num(k.fuel), unit: "t", sub: k.at ? `At ${k.at}` : ""} : {label: "She’s at", figure: k.at || "Not known", big: "words", sub: ""};
  // What her hologram goes by: the second she's off at, when she's in witch space, and when she's just out of it. With you aboard
  // that's when Elite says you're there. Without you it has her there as soon as she's gone in.
  const off = known(left) ? -left : k.status === "cooldown" && k.departs ? (now - Date.parse(k.departs)) / 1000 : null, in_ = known(off) && off < WAY_IN_S;
  const scene = {at: going || away ? at : in_ ? Date.parse(k.departs) : null, left: going ? left : away ? 0 : null, locked: locked || away, inside: away && !in_, arrived: !away && !going && !in_ && known(off) && off < OUT_S};
  return {to, left, going, locked, jumping, call, figure, scene};
}

// How long something will take, about: "40 s", "3 min", "1.5 h".
export const soon = (s) => s >= 5400 ? `${num(s / 3600, 1)} h` : s >= 90 ? `${num(s / 60)} min` : `${num(Math.max(1, s))} s`;
// What kind of place it is to dock at, by its type in anyone's words: in through a "slot", on an "outpost"'s pads, a
// "carrier"'s deck or a pad on the "surface". "" when the type doesn't say.
export const dockKind = (type) => /carrier/i.test(type) ? "carrier" : /crater|surface|planet|settlement/i.test(type) ? "surface" : /outpost|construction|depot|mega ?ship|colonisation|installation/i.test(type) ? "outpost" : /coriolis|orbis|ocellus|dodec|asteroid|starport|bernal/i.test(type) ? "slot" : "";
// The model it's drawn as (station-models.js and the rest), by the same words: each kind has its own. "" when they don't say.
const DOCKS = [["carrier", /carrier/i], ["site", /construction|depot/i], ["megaship", /mega ?ship|colonisation/i], ["settlement", /settlement|\bhub\b/i], ["port", /crater|surface|planet/i], ["outpost", /outpost|installation|space bar/i],
  ["orbis", /orbis/i], ["ocellus", /ocellus|bernal/i], ["dodec", /dodec/i], ["asteroid", /asteroid/i], ["coriolis", /coriolis/i]];
export const dockModel = (type) => DOCKS.find(([, words]) => words.test(type))?.[0] || "";
// And the plainest of its kind when they don't.
export const drawnAs = (type, kind = dockKind(type)) => dockModel(type) || {slot: "coriolis", surface: "port"}[kind] || kind || "coriolis";
// At a station: the first thing worth doing there.
export function portSays(p, s) {
  const wear = known(s.hull) && s.hull < 100, sell = (p.to_sell || []).filter((row) => row.here), room = known(s.fuel) && s.tank ? s.tank - s.fuel : null;
  if (wear && s.hull < 80 && p.services?.Repair) return say("no", "stop", "Repair first", `Hull at ${num(s.hull)}%`, sell.length ? `Then ${sell[0].label.toLowerCase()} to sell` : "");
  if (sell.length) return say("yes", "go", "Data to sell here", sell.map((row) => known(row.cr) ? `${credits(row.cr)} cr` : row.value).join(" and "), sell.map((row) => row.label).join(" and "));
  if (p.missions) return say("yes", "go", `${plural(p.missions, "mission")} to hand in`, "", "On the mission board");
  if (known(room) && room > .5 && p.services?.Refuel) return say("wait", "act", "Refuel", `${num(room, 1)} t to take on`);
  return say("yes", "go", "All set", "Nothing needs doing here");
}

// The system you're in: the next body worth the trip. Its biology counts until it's logged, mapping it until it's mapped,
// and that only where it pays (hud_pages.worth_mapping).
const living = (b) => Boolean(b.bio_signals && !b.bio_done);
export const worthwhile = (bodies) => (bodies || []).filter((b) => b.worth_mapping || living(b));
export const bodyWorth = (b) => (living(b) ? b.value_cr || 0 : 0) + (b.worth_mapping ? b.map_value_cr || 0 : 0);
// What else a scan finds on a world, by name: [["Guardian", 1], ["Human", 3]].
export const siteList = (sites) => [["guardian", "Guardian"], ["thargoid", "Thargoid"], ["human", "Human"], ["other", "Other"]].filter(([key]) => sites?.[key] > 0).map(([key, name]) => [name, Number(sites[key])]);
// "body A 3" for one that only has a number, else the name it goes by.
export const bodyName = (b) => { const name = b.designation || String(b.body || "").split(" · ")[0]; return /^([A-Z]{1,4} )?\d+( [a-z])*$/.test(name) ? `body ${name}` : name; };
export function surveySays(survey) {
  const next = worthwhile(survey.bodies)[0], worth = next && bodyWorth(next);
  if (next) return say("turn", "plain", `Next: ${bodyName(next)}`, next.worth_mapping && living(next) ? "Map it, then sample it" : next.worth_mapping ? "Worth mapping" : "Biology to sample", worth ? `Up to ${credits(worth)} cr` : "");
  if (survey.total && survey.scanned >= survey.total) return say("yes", "go", "All done here", plural(survey.scanned, "body", "bodies"));
  return say("wait", "plain", survey.scanned ? "Keep scanning" : "Nothing scanned yet", survey.total ? `${num(survey.total - survey.scanned)} to find` : "");
}
