// The Navigation HUD's words (6.0.1). The deck sends the facts of the moment you're in (dashboard_hud_moments_mixin.py);
// here each becomes one model for the page to draw: a number, the line that says what to do, two rows, what's in the foot
// and what the hologram shows. The clocks (the jump, the cooldown, rigs filling, the carrier) are counted here, from times
// the deck sends. What to do is words.js, the same as Pocket Deck says it. A reading Elite hasn't given is left out.
import * as W from '../assets/holo/words.js';
import {alsoOf, foot, lifeList, lifeSaid, survey, worldLife} from './survey-says.js';
import {OWN, OWN_WAITS} from './own-says.js';
import {lookOf} from '../assets/holo/world-looks.js';
import {airWords, clock, credits, esc, jumpReading, known, metres, num, plural, scoopWords, sentence, soon, starName, three, turnTo, turnWords, warmth} from '../assets/holo/words.js';

const b = (value) => `<b>${esc(value)}</b>`, dot = ' <b>·</b> ', clamp = (v, a = 0, z = 1) => Math.max(a, Math.min(z, v));
const pad = (n) => String(n).padStart(2, '0'), nth = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;
const share = (v) => known(v) ? clamp(Number(v), 0, 100) : null, cr = (value) => `${credits(value)} cr`;
const low = (text) => { const s = String(text || ''); return s ? s[0].toLowerCase() + s.slice(1) : s; };
const joined = (...parts) => parts.filter(Boolean).join(', ');

// ---- What the HUD is doing, in words ------------------------------------------------------------------------------
const STATE = {
  FLIGHT: 'Normal space', MULTICREW: 'Multicrew', EXPLORATION: 'Exploring', 'FLIGHT ASSIST OFF': 'Flight assist off', 'SILENT RUNNING': 'Silent running', SUPERCRUISE: 'Supercruise',
  TAXI: 'In a taxi', 'SC ASSIST': 'Supercruise assist', 'SCO OVERCHARGE': 'Overcharge', 'FSD CHARGE': 'Charging', 'HYPER CHARGE': 'Charging', 'FSD COOLDOWN': 'Drive cooling', HYPERSPACE: 'Witch space',
  JUMPING: 'Jumping', ARRIVAL: 'Arrived', 'INTERDICTION EVADED': 'Got away', 'LOCAL ARRIVAL': 'Dropped out', MAP: 'Galaxy map', 'GALAXY MAP': 'Galaxy map', 'SYSTEM MAP': 'System map', 'POWER MAP': 'Powerplay map',
  ORRERY: 'Orrery', CODEX: 'Codex', FSS: 'Full spectrum scan', DSS: 'Surface scan', PHENOMENA: 'Notable phenomena', 'TARGET LOCK': 'Target locked', 'SYSTEM TARGET': 'System targeted', 'BODY TARGET': 'Body targeted',
  'SIGNAL TARGET': 'Signal targeted', 'ORBITAL APPROACH': 'Orbital cruise', 'ORBITAL DEPARTURE': 'Leaving orbit', 'SURFACE APPROACH': 'Coming down', 'SURFACE DEPARTURE': 'Climbing', 'SURFACE HOLD': 'Holding height',
  GLIDE: 'Glide', LANDED: 'Landed', 'SURFACE STATION': 'Surface port', SETTLEMENT: 'Settlement', ONFOOT: 'On foot', 'CARRIER DECK': 'Carrier deck', FIGHTER: 'Fighter', 'STATION VICINITY': 'Near a station',
  'CARRIER VICINITY': 'Near a carrier', STATION: 'At a station', 'DOCK REQUEST': 'Asked to dock', 'DOCK CLEARED': 'Cleared to dock', 'DOCK DENIED': 'Docking refused', 'DOCK CANCELLED': 'Docking cancelled',
  'DOCK TIMEOUT': 'Docking timed out', 'DOCK ASSIST': 'Docking computer', DOCKED: 'Docked', SERVICES: 'Station services', 'AFMU REPAIR': 'Repairing', 'CARRIER PREPARING': 'Carrier jump', 'CARRIER LOCKDOWN': 'Lockdown',
  'CARRIER TRANSIT': 'Carrier jumping', 'CARRIER ARRIVAL': 'Carrier arrived', 'MULTICREW LINK': 'Joined a crew', 'CREW RETURN': 'Left the crew', 'ASTEROID FIELD': 'Asteroids', 'MASS LOCK': 'Mass locked',
  'SIGNAL LOCK': 'Signal locked', 'SIGNAL DROP': 'Dropped on a signal', UNIDENTIFIED: 'Unidentified', 'CAPITAL SHIP': 'Capital ship', INTERDICTION: 'Interdicted', INTERDICTED: 'Pulled out', COMBAT: 'In a fight',
  'HEAVY COMBAT': 'In a fight', 'SRV THREAT': 'Under threat', 'HEAT CRITICAL': 'Overheating', 'JET CONE DAMAGE': 'In the jet cone', 'SYSTEM REBOOT': 'Rebooting', 'SUIT OXYGEN LOW': 'Oxygen low', 'SUIT HEALTH LOW': 'Health low',
  'EXTREME HEAT': 'Very hot', 'EXTREME COLD': 'Very cold', 'SUIT HEAT': 'Hot', 'SUIT COLD': 'Cold', SRV: 'SRV', 'TARGET CLEARED': 'Target cleared',
};
const PLACE = {concourse: 'Concourse', hangar: 'Hangar', carrier: 'Carrier deck'}, PANELS = new Set(['LEFT PANEL', 'RIGHT PANEL', 'ROLE PANEL', 'COMMS']);
const craftName = (name) => ({SRV: 'SRV', 'CREW SHIP': "crew's ship", MOTHERSHIP: 'ship'}[name] || ({SCARAB: 1, SCORPION: 1, RHINO: 1, NOMAD: 1}[name] ? sentence(name.toLowerCase()) : name.toLowerCase()));
export function stateWords(label, dynamics = {}, otherwise = '') {
  const text = String(label || 'FLIGHT').toUpperCase(); let m;
  if (PANELS.has(text)) return otherwise || 'Supercruise';
  if (text === 'ONFOOT') return PLACE[dynamics.foot_place] || STATE.ONFOOT;
  if (STATE[text]) return STATE[text];
  if ((m = /^PAD (\d+)/.exec(text))) return 'Cleared to dock';
  if (text.startsWith('DSS ')) return STATE.DSS;
  if (text.startsWith('FSD INJECTION')) return 'Boost ready';
  if ((m = /^SIGNAL THREAT (\d+)/.exec(text))) return `Signal, threat ${m[1]}`;
  if ((m = /^BOARDING (.+)/.exec(text))) return `Boarding the ${craftName(m[1])}`;
  if ((m = /^(.+) (DEPLOY|RECOVERY|CONTROL|DEPART)$/.exec(text))) return {DEPLOY: `${sentence(craftName(m[1]))} going out`, RECOVERY: `${sentence(craftName(m[1]))} coming in`, CONTROL: `In the ${craftName(m[1])}`, DEPART: `Out of the ${craftName(m[1])}`}[m[2]];
  return sentence(text.toLowerCase());
}

// ---- What every moment shares ---------------------------------------------------------------------------------------
// `c`: the snapshot (data), its moment (m), state (s), switches (d), your ship (ship) and the time (now, in ms).
// `up`: the overlays beside the HUD now, by their ids. What they have isn't the HUD's to say again.
export function contextOf(data, now) {
  const m = data.moment || {}, s = data.state || {}, up = new Set(Array.isArray(m.beside) ? m.beside : []);
  return {data, m, s, up, d: s.dynamics || {}, ship: m.ship || {}, f: up.size ? without(m.facts || {}, up) : m.facts || {}, about: m.about || {}, now, label: String(s.label || 'FLIGHT').toUpperCase(),
    system: own(m.about?.system) || own(data.system?.name), star: String(data.system?.star_class || '')};
}
function without(facts, up) {
  const f = {...facts}, less = (key, ...gone) => { if (f[key]) { f[key] = {...f[key]}; for (const name of gone) f[key][name] = null; } };
  if (up.has('cargo')) f.holds = [];
  if (up.has('contact-scope')) f.signals = null;
  if (up.has('planet-materials')) f.ground = {};
  // Which way to your waypoint is the window's; that you're going there isn't.
  if (up.has('ground-target')) for (const key of ['world', 'foot', 'rhino']) { const name = f[key]?.target?.label; less(key, 'target'); if (name) f[key].bound = name; }
  return f;
}
const own = (name) => known(name) && name !== '---' ? String(name) : '';
// The system, under a body's name that doesn't have it already.
const inSystem = (c, name) => String(name || '').toLowerCase().startsWith(c.system.toLowerCase()) ? '' : c.system;
const coolOf = (c) => c.ship.cooling || c.label === 'FSD COOLDOWN' ? {left: W.coolLeft(c.s.cooldown_clock, c.now)} : null;
const mothership = (c) => ['ship', 'taxi', undefined].includes(c.ship.craft);

// What takes turns under the system's name.
function about(c, ...first) {
  const a = c.about, out = first.filter(Boolean);
  if (a.region) out.push(a.crossed ? {text: `Now in ${a.region}`, tone: 'go'} : a.region);
  if (!a.standing?.faction) /* nobody to stand anywhere with */; else if (a.standing.level === 'hostile') out.push({text: `Hostile with ${a.standing.faction}`, tone: 'bad'}); else if (a.standing.level && a.standing.level !== 'neutral') out.push(`${sentence(a.standing.level)} with ${a.standing.faction}`);
  if (a.from && a.from.ly > 0) out.push(`${num(a.from.ly)} ly from ${a.from.place}`);
  if (a.arrived) out.push(`Here for ${clock(c.now / 1000 - a.arrived)}`);
  if (a.found_by) out.push(`First found by Cmdr ${a.found_by}`);
  if (c.ship.name) out.push(c.ship.name);
  return out;
}
const tone = (percent, warm = 40, bad = 15) => !known(percent) ? '' : percent > warm ? 'green' : percent > bad ? 'yellow' : 'red';
function fuel(c) {
  const s = c.ship; if (!known(s.fuel) || s.craft === 'taxi') return null;
  const v = s.tank ? s.fuel / s.tank * 100 : null, jumps = s.jumps_left;
  return {name: 'Fuel', v, fill: s.low_fuel ? 'red' : tone(v), words: known(jumps) && mothership(c) ? `about ${plural(Math.floor(jumps), 'jump')}` : s.craft === 'nomad' && known(v) ? `${num(v)}%` : `${num(s.fuel, 1)} t`};
}
const hull = (c) => known(c.ship.hull) && c.ship.craft !== 'taxi' ? {name: 'Hull', words: `${num(c.ship.hull)}%`, tone: c.ship.hull < 40 ? 'bad' : c.ship.hull < 70 ? 'warm' : ''} : null;
const seen = (c) => { const n = c.f.seen; return c.up.has('survey') ? hull(c) : !n ? null : n.total ? {name: 'Here', words: `${num(Math.min(n.scanned, n.total))} of ${num(n.total)} scanned`} : n.scanned ? {name: 'Here', words: `${num(n.scanned)} scanned`} : null; };
// Only what's on: the worst first, so what doesn't fit is the least.
export function switches(c, leave = []) {
  const {d, ship: s} = c, lit = s.lit || {}, out = [], flying = mothership(c) && d.in_main_ship, put = (id, words, how, on) => { if (on && !leave.includes(id)) out.push([words, how]); };
  if (c.m.key === 'rhino' || ['srv', 'nomad'].includes(s.craft)) { put('handbrake', 'Handbrake', 'warm', lit.handbrake); put('turret', 'Turret', '', lit.turret); put('assist', 'Drive assist', '', lit.drive_assist); }
  if (flying) {
    put('shields', 'No shields', 'bad', d.shields_known && !d.shields_up && !c.docked); put('heat', 'Overheating', 'bad', d.overheating); put('fuel', 'Fuel low', 'bad', d.low_fuel);
    put('locked', 'Mass locked', 'warm', s.locked && !c.docked); put('hardpoints', 'Hardpoints', 'warm', d.hardpoints_deployed); put('silent', 'Silent running', 'warm', d.silent_running);
    put('fa', 'Flight assist off', 'warm', d.flight_assist_off && !c.docked); put('scooping', 'Scooping', 'go', d.fuel_scooping); put('gear', 'Gear down', 'go', d.landing_gear && !c.docked); put('scoop', 'Scoop open', 'go', d.cargo_scoop);
    if (d.neutron_boost) put('boost', known(d.neutron_boost_value) && d.neutron_boost_value > 0 ? `Boost ×${num(d.neutron_boost_value, d.neutron_boost_value % 1 ? 1 : 0)}` : 'Boost', 'go', true);
    if (d.fsd_injection) put('injection', d.fsd_injection_percent > 0 ? `Boost +${num(d.fsd_injection_percent)}%` : 'Boost', 'go', true);
    put('analysis', 'Analysis mode', '', d.analysis_mode && c.m.key === 'survey'); put('sca', 'Supercruise assist', '', d.supercruise_assist && c.label !== 'SC ASSIST');
  }
  put('night', 'Night vision', '', d.night_vision);
  return out;
}
// What a Tall HUD lists besides the moment's own: what's in each hold, and the signals heard here.
const holds = (c) => (c.f.holds || []).map(({title, rows}) => ({title, rows: rows.map((x) => ({name: x.name, words: `${num(x.t)} t`, note: x.stolen ? 'Stolen' : x.mission ? 'For a mission' : '', tone: x.stolen ? 'bad' : ''}))}));
const heard = (c, title) => {
  const s = c.f.signals, rows = (s?.rows || []).map((x) => ({name: x.name, words: x.threat ? `Threat ${num(x.threat)}` : x.count > 1 ? `×${num(x.count)}` : '', note: x.until ? `${clock(Math.max(0, x.until - c.now / 1000))} left` : x.kind && !x.name.toLowerCase().includes(x.kind.toLowerCase()) ? x.kind : x.faction || '', tone: x.threat >= 3 ? 'bad' : x.threat ? 'warm' : ''}));
  if (s?.carriers) rows.push({name: 'Fleet carriers', words: num(s.carriers)}); if (s?.unresolved) rows.push({name: 'Not resolved yet', words: num(s.unresolved)});
  return rows.length ? {title, more: s.more, rows} : null;
};
// Where your planet waypoint is, as a row.
const towards = (t) => ({name: `To ${t.label}`, words: metres(t.distance_m).join(' '), note: t.eta_s ? `about ${soon(t.eta_s)}` : known(t.turn) ? turnWords(t.turn) : known(t.bearing) ? `Bearing ${three(t.bearing)}` : '', tone: 'go'});
const pips = (c, words = '') => c.ship.pips ? ['pips', {halves: c.ship.pips, words}] : null;
const mine = (c) => ['two', [known(c.ship.hull) ? {name: c.ship.craft === 'fighter' ? 'Ship’s hull' : 'Your hull', v: share(c.ship.hull), fill: tone(c.ship.hull, 70, 40), words: `${num(c.ship.hull)}%`} : null,
  known(c.ship.shields) ? {name: c.ship.craft === 'fighter' ? 'Your shields' : 'Shields', v: c.ship.shields ? 100 : 0, fill: 'accent', words: c.ship.shields ? 'Up' : 'Down'} : null].filter(Boolean)];
// A line of words.js, for here: its small print only where there's no note.
const call = (said, more = {}) => ({icon: said.icon, mood: said.mood, words: said.words, note: said.note || said.small, ...more});

// ---- Flying ------------------------------------------------------------------------------------------------------------
const starWords = (star) => { const name = starName(star); return /hole|dwarf/.test(name) ? name : `${name} star`; };
const what = (stop) => stop.boost ? 'Neutron star, it’ll boost you' : stop.star ? `${starWords(stop.star)}, ${stop.scoop ? 'you can scoop' : 'nothing to scoop'}` : stop.stop ? 'One of your own stops' : scoopWords(stop);
const light = (ly) => num(ly, ly < 1000 ? 1 : 0);
// What to say of the tank, along the whole route.
function tankNote(way, next) {
  const t = way.tank; if (!t) return scoopWords(next);
  if (t.reach >= way.count) return known(t.fuel_left) ? 'The tank gets you all the way' : scoopWords(next);
  if (!t.sure) return scoopWords(next);
  return t.scoop_by === 1 ? 'Scoop at the next star' : t.scoop_by ? `Scoop by the ${nth(t.scoop_by)} jump` : 'No star to scoop before it runs out';
}
const wayRows = (way, skip = 1) => way.stops.filter((x) => x.n >= skip).slice(0, 8).map((x) => ({star: x.star, stop: x.stop, name: x.name, words: x.jumps > 1 ? `${num(x.jumps)} jumps` : known(x.ly) ? `${num(x.ly, 1)} ly` : '', note: x.stop && !x.star ? '' : x.boost ? 'Boost' : x.scoop ? 'Scoop' : x.scoop === false ? 'No scoop' : '', tone: x.boost || x.scoop ? 'go' : ''}));
const routeOf = (way) => ({stops: way.stops, at: 0, tank_jumps: way.tank?.sure && way.tank.reach === 0 ? 0 : null});
const copied = (c) => c.f.copied ? 'It’s on your clipboard' : 'Plot it in the galaxy map';

function cruise(c) {
  // In a taxi the route you plotted isn't where you're going.
  const way = c.f.way; if (!way || c.ship.craft === 'taxi') return quiet(c);
  const next = way.stops[1], yours = way.kind !== 'game', cool = coolOf(c), far = known(next.ly) && next.jumps <= 1;
  let said;
  if (c.label === 'INTERDICTION EVADED') said = {icon: 'yes', mood: 'go', words: 'You got away', note: `Next: ${next.name}`};
  else if (yours && !cool && !c.ship.locked) said = {icon: 'turn', mood: 'plain', words: 'Plot the way there', note: copied(c)};
  else { const line = W.routeSays(routeOf(way), c.ship, cool); said = call(line, line.mood === 'go' ? {note: tankNote(way, next), mood: way.tank?.sure && way.tank.reach < way.count && !way.tank.scoop_by ? 'act' : 'go'} : {}); }
  return {key: 'cruise', tone: 'hud', state: stateWords(c.label, c.d), where: c.system, star: c.star, about: about(c, starLine(c)),
    label: `${yours ? 'Next stop' : 'Next'}: ${next.name}`, figure: far ? light(next.ly) : num(next.jumps), unit: far ? 'ly' : next.jumps > 1 ? 'jumps' : '', sub: what(next),
    facts: [[`${b(num(yours && way.jumps === way.count ? way.count : way.jumps))} ${yours && way.jumps === way.count ? (way.count === 1 ? 'stop' : 'stops') : way.jumps === 1 ? 'jump' : 'jumps'} left`], known(way.ly) && way.count > 1 ? [`${b(num(way.ly))} ly`] : null],
    call: said, strips: [['line', way]], foot: [fuel(c), seen(c)], chips: switches(c, said.words === 'Mass locked' ? ['locked'] : []), list: {title: `On the way to ${way.final}`, rows: wayRows(way)}, also: [heard(c, 'Signals here')], scene: {target: next.star}};
}
// "K star" for a letter, else the name it has ("White dwarf (DA)").
const starOf = (s) => { const label = String(s?.label || s?.class || '').replace(/\b(?:Star|Hole|Dwarf|Giant|Supergiant|Planet|Remnant|Nebula)\b/g, (x) => x.toLowerCase()); return label && label.length < 4 ? `${label} star` : label; };
const starLine = (c) => { const s = c.f.here?.star; return s?.class ? `${starOf(s)}, ${s.scoopable ? 'you can scoop' : 'no scooping here'}` : ''; };

// Nowhere plotted: where you are instead.
function quiet(c) {
  const f = c.f, h = f.here || {}, n = f.seen || {}, left = n.total ? Math.max(0, n.total - n.scanned) : null, cool = coolOf(c), lived = known(h.population) ? h.population > 0 : Boolean(h.faction);
  const evaded = c.label === 'INTERDICTION EVADED', taxi = c.ship.craft === 'taxi', to = f.ride?.to || f.destination, drop = f.ride?.ship === 'vulture';
  // Beside the Survey overlay, which has the count and the worlds: what's in the tank, and where you're heading.
  const s = c.ship, tank = c.up.has('survey') && !taxi && known(s.fuel) && s.tank ? Math.min(100, s.fuel / s.tank * 100) : null, heading = to && W.bodyName({designation: to.startsWith(`${c.system} `) ? to.slice(c.system.length + 1) : to});
  const said = evaded ? {icon: 'yes', mood: 'go', words: 'You got away', note: ''} : taxi ? {icon: 'wait', mood: 'plain', words: 'Someone else is flying', note: drop ? 'Frontline’s dropship' : 'Apex Interstellar'} : call(W.spaceSays(c.ship, cool));
  return {key: 'cruise', tone: 'hud', state: stateWords(c.label, c.d), where: c.system, star: c.star, about: about(c),
    ...(taxi ? {label: to ? 'Taking you to' : 'You’re in a', figure: to || (drop ? 'Dropship' : 'Taxi'), big: 'words', sub: ''} : known(tank) ? {label: 'In the tank', figure: num(tank), unit: '%', sub: known(s.jumps_left) ? `About ${plural(Math.floor(s.jumps_left), 'jump')}` : `${num(s.fuel, 1)} of ${num(s.tank)} t`} : {label: 'Scanned here', figure: num(n.scanned || 0), unit: n.total ? `of ${num(n.total)}` : '', sub: left ? `${num(left)} to find` : n.total ? 'That’s all of them' : 'Honk to count them'}), facts: taxi || known(tank) ? [] : [f.worth ? [`${b(num(f.worth))} worth mapping`, 'warm'] : null, f.life ? [`${b(num(f.life))} with life`, 'go'] : null],
    call: said, strips: [known(tank) ? ['words', {name: 'Here', words: h.star ? starLine(c) : 'Not known yet'}] : ['system', {...(f.row || {worlds: [], left: 0}), star: h.star?.class || c.star, words: n.total ? `${num(Math.min(n.scanned, n.total))} of ${num(n.total)}` : n.scanned ? `${num(n.scanned)} scanned` : 'Nothing scanned yet'}],
      lived ? ['words', {name: 'Run by', words: joined2([h.faction, h.security ? h.security.toLowerCase() : ''])}] : known(tank) ? ['words', {name: 'Heading for', words: heading ? b(sentence(heading)) : 'Nowhere yet'}] : ['words', {name: 'Here', words: h.star ? starLine(c) : h.population === 0 ? 'Nobody lives here' : 'Not known yet'}]],
    foot: taxi ? [c.about.region ? {name: 'Region', words: c.about.region} : null] : [known(tank) ? null : fuel(c), hull(c)], chips: switches(c, said.words === 'Mass locked' ? ['locked'] : []), list: {title: 'This system', rows: hereRows(h)}, also: [heard(c, 'Signals here')], scene: {alone: true, ride: f.ride?.ship || ''}};
}
const joined2 = (parts) => parts.filter(Boolean).map((x, i) => i ? esc(x) : b(x)).join(dot);
// EDSM's count of the ships through a system ahead: today, this week, ever. The one you're in has its own line, under its name.
export const ships = (t) => t ? {name: 'Ships today / week / ever', words: `${num(t.day)} / ${num(t.week)} / ${num(t.total)}`} : null;
const hereRows = (h) => [['Population', known(h.population) ? h.population ? credits(h.population) : 'Nobody' : ''], ['Economy', h.economy === 'None' ? '' : h.economy], ['Government', h.government === 'None' ? '' : h.government], ['Security', String(h.security || '').replace(/ security$/i, '')], ['Allegiance', h.allegiance], ['Star', starOf(h.star)]].filter(([, v]) => known(v) && v).map(([name, words]) => ({name, words}));

// A route you've just plotted, or asked to see.
function route(c) {
  const way = c.f.way; if (!way) return quiet(c);
  const next = way.stops[1], yours = way.kind !== 'game', t = way.tank, there = t && t.reach >= way.count;
  const said = yours ? {icon: 'turn', mood: 'plain', words: `First: ${next.name}`, note: known(next.ly) ? `${num(next.ly, 1)} ly` : ''}
    : !t ? {icon: 'yes', mood: 'go', words: 'Ready to fly', note: joined(next.name, known(next.ly) ? `${num(next.ly, 1)} ly` : '')}
      : there ? {icon: 'yes', mood: 'go', words: 'The tank gets you there', note: known(t.fuel_left) ? `With about ${num(t.fuel_left, 1)} t left` : ''}
        : !t.sure ? {icon: 'yes', mood: 'go', words: 'Ready to fly', note: `${next.name}${known(next.ly) ? `, ${num(next.ly, 1)} ly` : ''}`}
          : t.scoop_by ? {icon: 'wait', mood: 'act', words: t.scoop_by === 1 ? 'Scoop at the first' : `Scoop by the ${nth(t.scoop_by)}`, note: `The tank’s good for ${plural(t.reach, 'jump')}`}
            : {icon: 'no', mood: 'stop', words: 'You’d run dry', note: `No star to scoop in the first ${t.reach + 1}`};
  return {key: 'route', tone: 'hud', state: PANELS.has(c.label) || !/MAP/.test(c.label) ? 'Route plotted' : stateWords(c.label, c.d), where: way.final, star: way.stops.at(-1).star, about: [way.kind === 'stops' ? 'Your own stops' : way.neutron ? 'Neutron route' : way.kind === 'plot' ? 'A route you plotted here' : 'Plotted in the galaxy map'],
    label: yours && way.jumps === way.count ? 'Stops' : 'Jumps', figure: num(way.jumps), sub: known(way.ly) ? `${num(way.ly)} ly` : '', facts: way.scoops && !yours ? [[`${b(num(way.scoops))} you can scoop at`]] : [],
    call: said, strips: [['line', way]], foot: [fuel(c), way.done ? {name: 'Done', words: `${num(way.done)} so far`} : null], chips: switches(c), list: {title: 'The first few', rows: wayRows(way)},
    scene: {form: `${way.final}|${way.count}|${way.stops[0].name}`, way}};
}

// ---- Elite's maps ------------------------------------------------------------------------------------------------------------
// The galaxy map: the galaxy with you on it, this session's jumps and the way you've plotted. With a route, what route() says of
// it; with nothing plotted, how far out you are.
const SAG_A = [25.2, -20.9, 25900];
function galaxy(c) {
  const way = c.ship.craft === 'taxi' ? null : c.f.way, a = c.about, at = Array.isArray(a.at) && a.at.length === 3 ? a.at : null, stops = (way?.stops || []).filter((x) => x.at);
  const kind = (x) => x.boost ? 'neutron' : x.scoop ? 'scoop' : /^D/.test(x.star || '') ? 'dwarf' : '';
  // A plotted route is framed by itself, however short: it's what you're looking at.
  const scene = {stage: 'trek', form: 'galaxy', whole: !way, frame: 'route', least: 120, here: at, trail: c.f.trail || [], stops: [], route: stops.length > 1 ? {points: stops.map((x) => [x.at[0], x.at[2]]), stars: stops.map(kind)} : null};
  if (way) return {...route(c), key: 'galaxy', state: stateWords(c.label, c.d), scene};
  const core = at ? Math.hypot(at[0] - SAG_A[0], at[1] - SAG_A[1], at[2] - SAG_A[2]) : null, jumps = c.f.session_jumps, from = a.from?.ly > 0 ? a.from : null;
  return {key: 'galaxy', tone: 'hud', state: stateWords(c.label, c.d), where: c.system, star: c.star, about: about({...c, about: {...a, from: null}}),
    ...(from ? {label: `From ${from.place}`, figure: num(from.ly), unit: 'ly', sub: ''} : {label: 'You’re in', figure: a.region || 'Not known yet', big: 'words', sub: ''}), facts: [],
    call: {icon: 'turn', mood: 'plain', words: 'Nothing plotted', note: 'Pick a star and plot a route'},
    strips: [['words', {name: 'To Sagittarius A*', words: known(core) ? `${b(num(core))} ly` : 'Not known yet'}], known(jumps) ? ['words', {name: 'This session', words: jumps ? `${b(num(jumps))} ${jumps === 1 ? 'jump' : 'jumps'}` : 'No jumps yet'}] : null],
    foot: [fuel(c), hull(c)], chips: switches(c), list: {title: 'This system', rows: hereRows(c.f.here || {})}, also: [heard(c, 'Signals here')], scene};
}
// The system map and the orrery: the system from above, every world where it lies, and the one you've targeted there, as the
// survey has them. Beside the Survey overlay, which says all that, the system with your tank and where you're heading in it.
function system(c) {
  const state = stateWords(c.label, c.d);
  if (!c.up.has('survey')) return {...survey(c), key: 'system', state};
  const aim = known(c.f.target) ? c.f.target : c.f.next, row = {...(c.f.row || {left: 0}), worlds: (c.f.row?.worlds || []).map((w) => ({...w, on: known(aim) && w.id === aim}))};
  return {...quiet(c), key: 'system', tone: 'accent', state, scene: {stage: 'orbits', target: c.star, row, form: JSON.stringify(row.worlds)}};
}

// The jump: your own charge time once the jump clock has learnt it, Elite's five second count, then witch space.
export const jumpNow = (c) => { const j = jumpReading(c.s.jump_clock, c.now); return j && j.kind !== 'supercruise' ? j : j ? null : c.label === 'HYPERSPACE' || c.label === 'JUMPING' ? {phase: 'witch', age: null, left: null, fill: null} : {phase: 'charge', left: null, fill: null}; };
function jump(c) {
  const f = c.f, to = f.to || {}, way = f.way, k = f.known, j = jumpNow(c) || {phase: 'charge', left: null, fill: null}, name = to.name || 'the next star', on = way && way.stops[1]?.name === to.name, left = way ? Math.max(0, way.jumps - (on ? way.stops[1].jumps : 0)) : null;
  const theirs_ = c.up.has('jump-info'), tank = way?.tank, dry = on && tank?.sure && tank.reach <= 1 && way.count > 1 && to.scoop === false;
  const m = {key: 'jump', tone: 'hud', state: {charge: 'Charging', count: 'Jumping', engage: 'Jumping', witch: 'Witch space'}[j.phase], where: name, star: to.star || '', about: theirs_ ? [to.star ? starWords(to.star) : ''].filter(Boolean) : [to.star ? starWords(to.star) : '',
    k && !k.logged ? 'Nobody’s logged this one' : k?.found_by ? `First found by Cmdr ${k.found_by}` : '', k?.traffic?.week ? `${plural(k.traffic.week, 'ship')} through this week` : '', k?.criminal ? 'Criminal system' : k?.security ? sentence(k.security.toLowerCase()) : '', f.region ? `In ${f.region}` : '', ...(f.notes || []).map((x) => x.text)].filter(Boolean),
    call: to.star ? {icon: to.scoop ? 'yes' : dry ? 'no' : 'wait', mood: to.scoop ? 'go' : dry ? 'stop' : 'plain', words: to.star === 'N' ? 'It’ll boost you' : scoopWords({scoop: to.scoop ?? null}), note: dry ? 'And the tank won’t reach the one after' : joined(name, known(to.ly) ? `${num(to.ly, 1)} ly` : '')} : {icon: 'wait', mood: 'plain', words: 'On your way', note: name},
    facts: [], foot: [fuel(c), known(to.uses) && j.phase !== 'witch' ? {name: 'This one takes', words: `about ${num(to.uses, 1)} t`} : known(left) ? {name: 'After this', words: left ? plural(left, 'jump') : 'you’re there'} : null], chips: switches(c, ['shields', 'hardpoints', 'gear']),
    strips: way ? [['line', {...way, go: j.phase === 'witch' && on ? (known(j.fill) ? j.fill / 100 : .5) : null}]] : [['words', {name: 'Star', words: to.star ? b(starWords(to.star)) : 'Not known'}], theirs_ ? ['words', {name: 'From', words: b(c.system || 'Not known')}] : ['words', {name: 'Found by', words: k?.found_by ? b(`Cmdr ${k.found_by}`) : k && !k.logged ? 'Nobody yet' : 'Not known'}]],
    list: theirs_ ? way ? {title: `On the way to ${way.final}`, rows: wayRows(way)} : null : {title: `At ${name}`, rows: [to.star ? {name: 'Star', words: starWords(to.star), note: to.scoop ? 'Scoop' : to.scoop === false ? 'No scoop' : '', tone: to.scoop ? 'go' : ''} : null, k && !k.logged ? {name: 'EDSM', words: 'Nobody’s logged it', tone: 'go'} : k?.found_by ? {name: 'First found by', words: `Cmdr ${k.found_by}`, note: k.found_at ? titled(k.found_at) : ''} : null, k?.updated ? {name: 'Last heard of', words: titled(k.updated)} : null,
      k?.logged ? ships(k.traffic) : null,
      k?.criminal ? {name: 'Criminal system', words: k.faction || '', tone: 'warm'} : k?.security ? {name: 'Security', words: sentence(k.security.toLowerCase()), note: k.government} : k?.government ? {name: 'Government', words: k.government} : null, !k?.criminal && k?.faction ? {name: 'Run by', words: k.faction, note: k.allegiance} : k?.allegiance ? {name: 'Allegiance', words: k.allegiance} : null,
      ...[['Starports', 'starports'], ['Outposts', 'outposts'], ['Settlements', 'settlements'], ['Fleet carriers', 'carriers']].map(([words, key]) => k?.ports?.[key] ? {name: words, words: num(k.ports[key])} : null),
      f.region ? {name: 'You’ll be in', words: f.region, tone: 'go'} : null, ...(f.notes || []).map((x) => ({name: x.by ? `${x.text} (${x.by})` : x.text, words: ''}))].filter(Boolean)},
    scene: {target: to.star, jump: c.s.jump_clock, charging: j.phase === 'charge'}};
  if (j.phase === 'charge') return known(j.left) ? {...m, label: 'Ready in about', figure: num(Math.max(1, j.left)), unit: 's', sub: 'The drive’s charging', figureMood: 'act'} : {...m, label: 'The drive’s', figure: 'Charging', big: 'words', figureMood: 'act', sub: known(to.ly) ? `${num(to.ly, 1)} ly to go` : ''};
  if (j.phase === 'count') return {...m, label: 'Jump in', figure: String(j.count), sub: '', big: 'huge', figureMood: 'act'};
  if (j.phase === 'engage') return {...m, label: '', figure: 'Engage', sub: name, big: 'words', figureMood: 'go'};
  return known(j.left) && j.left > 1 ? {...m, label: 'Out in about', figure: num(j.left), unit: 's', sub: `At ${name}`} : known(j.left) ? {...m, label: 'Out', figure: 'Any moment', big: 'words', sub: `At ${name}`} : {...m, label: 'In witch space', figure: known(j.age) ? clock(j.age) : 'Jumping', big: known(j.age) ? '' : 'words', sub: `To ${name}`};
}
const titled = (date) => String(date || '').toLowerCase().replace(/\b[a-z]/g, (x) => x.toUpperCase());

// Where you've come out, and the star to scoop at.
function arrival(c) {
  const f = c.f, way = f.way, star = f.here?.star, s = c.ship, tank = known(s.fuel) && s.tank ? Math.min(100, s.fuel / s.tank * 100) : null, scooping = Boolean(c.d.fuel_scooping), full = known(tank) && tank >= 99.5, next = way?.stops[1], cool = coolOf(c);
  const short = way?.tank?.sure && way.tank.reach < way.count, wants = star?.scoopable && known(tank) && tank < 95 && (short || tank < 60);
  const said = scooping && !full ? {icon: 'wait', mood: 'act', words: 'Scooping', note: known(f.full_s) ? `Full in about ${soon(f.full_s)}` : `${num(Math.max(0, s.tank - s.fuel), 1)} t to go`}
    : wants ? {icon: 'yes', mood: 'go', words: 'Scoop here', note: next ? next.scoop ? 'The next one’s good too' : next.scoop === false ? 'Nothing to scoop at the next one' : '' : `Room for ${num(s.tank - s.fuel, 1)} t`}
      : way && way.kind === 'game' ? call(W.routeSays(routeOf(way), s, cool)) : way ? {icon: 'turn', mood: 'plain', words: 'Plot the way there', note: copied(c)} : call(W.spaceSays(s, cool));
  return {key: 'arrival', tone: 'hud', state: scooping && !full ? 'Scooping' : c.label === 'ARRIVAL' ? 'Arrived' : stateWords(c.label, c.d), where: c.system, star: c.star, about: about(c, starLine(c)),
    ...(known(tank) ? {label: 'In the tank', figure: num(tank), unit: '%', sub: full ? 'Full' : scooping ? `${num(s.fuel, 1)} of ${num(s.tank)} t` : `Room for ${num(s.tank - s.fuel, 1)} t`, figureMood: full ? 'go' : ''} : {label: 'You’re at', figure: star ? starWords(star.class) : 'A new star', big: 'words', sub: ''}),
    facts: way ? [[`${b(num(way.jumps))} ${way.jumps === 1 ? 'jump' : 'jumps'} left`], known(way.ly) ? [`${b(num(way.ly))} ly`] : null] : [],
    call: said, strips: way ? [['line', way]] : quiet({...c, f: {...f, row: null}}).strips, foot: [fuel(c), seen(c)], chips: switches(c, ['scooping']), list: way ? {title: `On the way to ${way.final}`, rows: wayRows(way)} : {title: 'This system', rows: hereRows(f.here || {})},
    scene: {target: star?.class || c.star, scoop: scooping && !full}};
}

// ---- A world ----------------------------------------------------------------------------------------------------------
const speed = (v) => known(v) && Math.abs(v) > 1 ? `${v > 0 ? 'Down' : 'Up'} ${num(Math.abs(v))} m/s` : '';
const steep = (down) => known(down) ? `${num(down)}° down` : '';
function worldLists(c, w, said = false) {
  const x = w.facts || {}, g = c.f.ground || {}, best = g.best || [], rows = [g.volcanism && !said ? {name: 'Volcanism', words: sentence(low(g.volcanism).replace(/ volcanism$/i, ''))} : null, g.sites && !best.length ? {name: 'Mining sites', words: num(g.sites)} : null];
  const life = c.m.apart ? null : w.survey;     // its own window has it
  return {whole: true, list: {title: 'On this world', side: life?.signals ? `${num(life.logged)} of ${num(life.signals)} logged` : '', kinds: lifeList(life), said: lifeSaid(life), also: alsoOf(life), rows: rows.filter(Boolean)}, also: [best.length ? {title: g.sites ? `For the Rhino, ${plural(g.sites, 'mining site')} here` : 'For the Rhino', rows: best.map((y) => ({name: y.name, words: y.value ? `${credits(y.value)} a t` : '', note: known(y.share) ? `${num(y.share)}% of sites` : ''}))} : null,
    g.saved?.length ? {title: 'Your sites here', rows: g.saved.map((y) => ({name: y.name, words: known(y.distance_m) ? metres(y.distance_m).join(' ') : ''}))} : null, g.materials?.length ? {title: 'Materials', cols: 2, rows: g.materials.map((y) => ({name: y.name, words: `${num(y.percent, 1)}%`, tone: y.rare ? 'warm' : ''}))} : null]};
}
// The row for the life there. The Survey overlay has it when it's up, so it's something else of the world's then.
const theirs = (c, w) => Boolean(c.up.has('survey') && w.survey?.signals), alive = (c, w, instead) => theirs(c, w) ? instead : worldLife(c, w);
const position = (p) => known(p?.lat) ? `${b(`${num(p.lat, 2)}°`)} ${b(`${num(p.lon, 2)}°`)}${known(p.heading) ? ` &nbsp;heading ${b(three(p.heading))}` : ''}` : '';
const volcanic = (x) => ['words', {name: 'Volcanism', words: x.volcanism ? b(sentence(low(x.volcanism).replace(/ volcanism$/i, ''))) : x.volcanism === '' ? 'None' : x.class ? 'Not known' : 'Not scanned yet'}];
const worldAbout = (c, w) => about(c, [w.facts?.class, low(airWords({body: w.facts || {}}))].filter(Boolean).join(', '), inSystem(c, w.body));
function world(c) {
  const w = c.f.world || {}, x = w.facts || {}, t = w.target, down = W.steepness(w), fast = speed(c.d.vertical_mps), [high, unit] = known(w.altitude_m) ? known(w.altitude_m) && w.altitude_m >= 10000 && w.altitude_m < 100000 ? [num(w.altitude_m / 1000, 1), 'km'] : metres(w.altitude_m) : [null, ''];
  // The Gravity Warning beside it has that.
  const told = c.up.has('gravity'), pulls = told ? null : x.gravity_g, ahead = t && known(t.turn) && Math.abs(t.turn) < 12, [far, farUnit] = t ? metres(t.distance_m) : [];
  const said = t ? {icon: ahead ? 'yes' : 'turn', mood: ahead ? 'go' : 'act', words: known(t.turn) ? turnWords(t.turn) : `Bearing ${three(t.bearing)}`, note: `${t.label}, ${far} ${farUnit}`} : w.bound && !w.glide && !(pulls >= 2) ? {icon: 'turn', mood: 'plain', words: `On to ${w.bound}`, note: ''} : call(W.worldSays(told ? {...w, facts: {...x, gravity_g: null}} : w, down), w.glide || pulls >= 2 ? {} : {brief: 'Set one on Planetary'});
  return {key: 'world', tone: 'yellow', state: stateWords(c.label, c.d, 'Over a world'), where: w.body || c.system, about: worldAbout(c, w),
    ...(high !== null ? {label: 'Height', figure: high, unit, sub: fast || (known(c.d.vertical_mps) && c.label === 'SURFACE HOLD' ? 'Holding' : '')} : known(x.gravity_g) ? {label: 'Gravity', figure: num(x.gravity_g, 2), unit: 'g', sub: x.class || ''} : {label: 'You’re over', figure: x.class || 'A world', big: 'words', sub: x.class ? '' : 'Not scanned yet'}),
    figureMood: x.gravity_g >= 3 && c.d.vertical_mps > 1 ? 'stop' : '', facts: [high !== null && known(pulls) ? [`${b(num(pulls, 2))} g`, pulls >= 2 ? 'warm' : ''] : null, t && known(x.temperature_k) ? [`${b(`${warmth(x.temperature_k)}°C`)} down there`] : null],
    call: said, strips: [t ? ['words', {name: `To ${t.label}`, words: [b(`${far} ${farUnit}`), steep(down), t.eta_s ? `about ${soon(t.eta_s)}` : ''].filter(Boolean).join(dot)}] : ['words', {name: 'Down there', words: x.class ? [b(`${known(x.temperature_k) ? `${warmth(x.temperature_k)}°C` : sentence(x.class)}`), airWords({body: x})].filter(Boolean).join(dot) : 'Not scanned yet'}], alive(c, w, position(c.f.place) ? ['words', {name: 'You’re over', words: position(c.f.place)}] : volcanic(x))],
    foot: craftFoot(c, c.f.craft, x), chips: switches(c), ...worldLists(c, w), scene: {gear: c.d.landing_gear, altitude: w.altitude_m, down: c.d.vertical_mps, world: x.class ? {look: lookOf(x.class), name: w.body, air: x.atmosphere, lava: /magma/i.test(x.volcanism || '') ? 1 : 0} : null, form: w.body}};
}
function landed(c) {
  const w = c.f.world || {}, x = w.facts || {}, t = w.target, p = c.f.place || {}, [far, unit] = t ? metres(t.distance_m) : [];
  return {key: 'landed', tone: 'yellow', state: stateWords(c.label, c.d, 'Landed'), where: w.body || c.system, about: worldAbout(c, w),
    ...(t ? {label: t.label, figure: far, unit, sub: known(t.turn) ? turnWords(t.turn) : `Bearing ${three(t.bearing)}`} : known(x.gravity_g) ? {label: 'Gravity', figure: num(x.gravity_g, 2), unit: 'g', sub: x.class || ''} : {label: 'You’re on', figure: x.class || 'A world', big: 'words', sub: x.class ? '' : 'Not scanned yet'}),
    facts: [t && known(x.gravity_g) ? [`${b(num(x.gravity_g, 2))} g`, x.gravity_g >= 2 ? 'warm' : ''] : null, known(x.temperature_k) ? [`${b(`${warmth(x.temperature_k)}°C`)} outside`] : null],
    call: {icon: 'yes', mood: 'go', words: 'Down safely', note: airWords({body: x}) || ''}, strips: [['words', {name: 'You’re at', words: position(p) || b(w.body || 'the surface')}], alive(c, w, volcanic(x))],
    foot: craftFoot(c, c.f.craft, x), chips: switches(c), ...worldLists(c, w, theirs(c, w)), scene: {gear: true}};
}

// ---- On foot ------------------------------------------------------------------------------------------------------------------
const suitKind = (suit) => /dominator/i.test(suit?.name) ? 'dominator' : /maverick/i.test(suit?.name) ? 'maverick' : 'artemis';
function body(d) {
  const row = [known(d.health) ? {name: 'Health', v: share(d.health), fill: d.low_health ? 'red' : tone(d.health, 60, 30), words: num(d.health)} : null, known(d.oxygen) ? {name: 'Oxygen', v: share(d.oxygen), fill: d.low_oxygen ? 'red' : 'accent', words: num(d.oxygen)} : null].filter(Boolean);
  return row.length ? ['two', row] : d.carrying?.samples ? ['words', {name: 'Carrying', words: `${b(cr(d.carrying.total))}${dot}${esc(plural(d.carrying.samples, 'sample'))}`}] : ['words', {name: 'In your hand', words: d.hand ? b(d.hand) : 'Not read yet'}];
}
const suitFoot = (d) => [d.suit ? {name: d.suit.name || 'Your suit', words: known(d.shield) ? d.shield ? 'shield up' : 'shield down' : known(d.suit.grade) ? `grade ${d.suit.grade}` : '', tone: d.shield === false ? 'bad' : ''} : null,
  known(d.temperature_k) || known(d.gravity_g) ? {name: 'Outside', words: joined(known(d.temperature_k) ? `${warmth(d.temperature_k)}°C` : '', known(d.gravity_g) ? `${num(d.gravity_g, 2)} g` : ''), tone: /^Very/.test(d.warning || '') ? 'bad' : d.warning ? 'warm' : ''} : null];
// ---- Stations ---------------------------------------------------------------------------------------------------------------------
const THERE = {Repair: 'Repair', Refuel: 'Refuel', Rearm: 'Rearm', Outfitting: 'Outfitting', Shipyard: 'Shipyard', 'Commodity Market': 'Market', 'Commodities Market': 'Market', Market: 'Market', 'Universal Cartographics': 'Cartographics', 'Vista Genomics': 'Vista Genomics', 'Material Trader': 'Material trader', 'Technology Broker': 'Tech broker', 'Interstellar Factors': 'Factors'};
const services = (p, has = true) => { const on = Object.entries(p.services || {}).filter(([, here]) => Boolean(here) === has).map(([name]) => THERE[name] || sentence(name.toLowerCase())); return on; };
const listed = (names, most = 46) => { const out = []; let long = 0; for (const name of names) { if ((long += name.length + 3) > most) break; out.push(esc(name)); } return out.map((x) => `<b>${x}</b>`).join(dot) + (out.length < names.length ? ` +${names.length - out.length}` : ''); };
const sale = (row) => ({name: row.label === 'Organic data' ? 'Biology' : 'Maps', words: known(row.cr) ? cr(row.cr) : row.value, note: row.here ? row.label === 'Organic data' ? 'Vista Genomics' : 'Cartographics' : 'Not here', tone: row.here ? 'go' : ''});
const portRows = (p) => [p.faction ? {name: 'Run by', words: p.faction, note: p.government} : null, p.allegiance ? {name: 'Allegiance', words: p.allegiance} : null, p.economy ? {name: 'Economy', words: p.economy, note: p.distance ? `${p.distance} out` : ''} : null, p.pads ? {name: 'Pads', words: p.pads} : null];
// The same for what you're in, on a page that's about the world you're at.
export const CRAFT = {nomad: 'Nomad', srv: 'SRV', scarab: 'Scarab', scorpion: 'Scorpion', rhino: 'Rhino'};
function craftFoot(c, craft, x = {}) {
  const pull = known(x.gravity_g) ? {name: 'Gravity', words: `${num(x.gravity_g, 2)} g`, tone: x.gravity_g >= 2 ? 'warm' : ''} : null, kind = craft?.kind;
  const own = kind === 'nomad' ? [fuel(c), known(c.ship.shields) ? {name: 'Shields', words: c.ship.shields ? 'up' : 'down', tone: c.ship.shields ? '' : 'bad'} : null, pull]
    : kind === 'srv' ? [known(craft.fuel_percent) ? {name: 'Fuel', v: craft.fuel_percent, fill: tone(craft.fuel_percent), words: `${num(craft.fuel_percent)}%`} : null, known(craft.hull) ? {name: 'Hull', words: `${num(craft.hull)}%`, tone: craft.hull < 40 ? 'bad' : ''} : null, pull] : [fuel(c), hull(c)];
  return own.filter(Boolean).slice(0, 2);
}
function berthed(c) {
  const s = c.ship, way = c.f.way, next = way?.stops[1], said = W.portSays({services: c.f.port?.services}, s), idle = said.words === 'All set', tank = known(s.fuel) && s.tank ? Math.min(100, s.fuel / s.tank * 100) : null, worn = known(s.hull) && s.hull < 80;
  return {key: 'hangar', tone: 'accent', state: stateWords(c.label, c.d, 'Docked'), where: s.name || s.type || 'Your ship', about: [s.name ? s.type : '', known(c.f.pad) ? `On pad ${pad(c.f.pad)}` : '', c.system].filter(Boolean),
    ...(worn ? {label: 'Her hull', figure: num(s.hull), unit: '%', sub: '', figureMood: 'stop'} : next && known(next.ly) && next.jumps <= 1 ? {label: `First stop: ${next.name}`, figure: num(next.ly, 1), unit: 'ly', sub: what(next)} : known(tank) ? {label: 'In the tank', figure: num(tank), unit: '%', sub: known(s.jumps_left) ? `About ${plural(Math.floor(s.jumps_left), 'jump')}` : `${num(s.fuel, 1)} of ${num(s.tank)} t`} : {label: 'On pad', figure: known(c.f.pad) ? pad(c.f.pad) : '—', sub: ''}), facts: [],
    call: idle ? {icon: 'yes', mood: 'go', words: 'Ready to go', note: joined(known(s.hull) ? `Hull ${num(s.hull)}%` : '', known(s.fuel) && s.tank ? s.fuel >= s.tank - .5 ? 'full tank' : `${num(s.fuel, 1)} t of fuel` : '')} : call(said),
    strips: way ? [['line', way]] : [known(s.hold) && s.hold_size && !c.up.has('cargo') ? ['bar', {name: 'Hold', v: s.hold / s.hold_size * 100, fill: s.hold >= s.hold_size ? 'red' : 'orange', words: `${num(s.hold)} of ${num(s.hold_size)} t`}] : ['words', {name: 'Next', words: 'Nowhere plotted'}], mine(c)], foot: [fuel(c), hull(c)], chips: switches(c), list: way ? {title: `On the way to ${way.final}`, rows: wayRows(way)} : null, also: holds(c), scene: {form: c.f.pad ?? '', pad: c.f.pad, gear: true}};
}
function docked(c) {
  if (c.up.has('station')) return berthed(c);
  const p = c.f.port || {}, sell = (p.to_sell || []).filter((x) => x.here), total = sell.reduce((sum, x) => sum + (x.cr || 0), 0), way = c.f.way, next = way?.stops[1], said = W.portSays(p, c.ship), names = services(p), idle = said.words === 'All set';
  return {key: 'hangar', tone: 'accent', state: stateWords(c.label, c.d, 'Docked'), where: p.name || 'Docked', about: about(c, joined(p.type, p.state, p.faction), p.system || c.system),
    ...(total ? {label: 'Data to sell, cr', figure: credits(total), sub: sell.length > 1 ? sell.map((x) => `${sale(x).name.toLowerCase()} ${credits(x.cr)}`).join(', ').replace(/^./, (x) => x.toUpperCase()) : sale(sell[0]).name} : next && known(next.ly) && next.jumps <= 1 ? {label: `First stop: ${next.name}`, figure: num(next.ly, 1), unit: 'ly', sub: what(next)}
      : known(c.f.pad) ? {label: 'Pad', figure: pad(c.f.pad), sub: p.distance ? `${sentence(p.distance.toLowerCase())} out`.replace(/ ls/i, ' Ls') : ''} : {label: 'Docked at', figure: p.name || 'A station', big: 'words', sub: p.type || ''}),
    facts: [], call: idle ? {icon: 'yes', mood: 'go', words: 'All set', note: joined(known(c.ship.hull) ? `Hull ${num(c.ship.hull)}%` : '', known(c.ship.fuel) && c.ship.tank ? c.ship.fuel >= c.ship.tank - .5 ? 'full tank' : `${num(c.ship.fuel, 1)} t of fuel` : '')} : call(said),
    strips: idle && way ? [['line', way]] : [['words', {name: 'Missions', words: p.missions ? `${b(num(p.missions))} to hand in here` : 'None end here'}], ['words', {name: 'They have', words: names.length ? listed(names) : 'Nothing listed'}]],
    foot: [fuel(c), hull(c)], chips: [known(c.f.pad) && total ? [`Pad ${pad(c.f.pad)}`, ''] : null, ...switches(c)].filter(Boolean), also: [names.length ? {title: 'They have', text: names.join(' · ')} : null, ...holds(c)],
    list: {title: 'Here', rows: [...(p.to_sell || []).map(sale), ...portRows(p)].filter(Boolean)}, scene: {form: c.f.pad ?? '', pad: c.f.pad, gear: true}};
}
// What you're docking at, for the hologram: in through a slot, or down on a pad.
const placeOf = (c, type) => c.label.startsWith('CARRIER') ? 'carrier' : c.label === 'SURFACE STATION' ? 'surface' : W.dockKind(type) || {outpost: 'outpost', carrier: 'carrier', surface: 'surface'}[c.d.dock_place] || 'slot';
function docking(c) {
  const f = c.f, g = f.guide, refused = /DOCK (DENIED|CANCELLED|TIMEOUT)/.exec(c.label)?.[1], cleared = known(f.pad) && /^PAD |DOCK CLEARED|DOCK ASSIST/.test(c.label) || Boolean(g), asked = f.asked === 'requested' && !cleared, near = !cleared && !refused && !asked;
  const type = `${g?.kind || ''} ${f.type || ''}`, place = placeOf(c, type), slot = place === 'slot', kind = sentence(String(f.type || '').toLowerCase()), where = String(g?.words || '').replace(/\s*\(.*\)\s*$/, ''), [deep, side] = where.includes(' · ') ? where.split(' · ') : ['', where], [, many, each] = /^(\d+ pads?): (.+)$/.exec(side) || [];
  const money = (f.carrying?.charts || 0) + (f.carrying?.bio || 0), buys = !f.services?.length || f.services.some((x) => /cartograph|genomics/i.test(x)), sells = near && money > 0 && buys;
  // Before you've asked: what there is for you here.
  const big = cleared && known(f.pad) ? {label: 'Pad', aside: side, figure: pad(f.pad), sub: many ? `One of ${many}` : sentence(side) || '', facts: [each ? [esc(sentence(each))] : deep ? [esc(sentence(deep))] : null, known(g?.distance_m) && !/^[\d.,]+ k?m /.test(side) ? [`${b(metres(g.distance_m).join(' '))} away`] : null, place === 'carrier' && !c.d.landing_gear ? ['Gear’s up'] : null]}
    : refused ? {label: 'They said', figure: {DENIED: 'No', CANCELLED: 'Cancelled', TIMEOUT: 'Too slow'}[refused], big: 'words', figureMood: 'stop', sub: 'Ask again'} : asked || cleared ? {label: asked ? 'Asked to dock' : 'You’re', figure: asked ? 'Waiting' : 'Cleared', big: 'words', sub: asked ? 'For your pad' : ''}
      : sells ? {label: 'You’re carrying, cr', figure: credits(money), sub: 'Of data to sell'} : f.missions ? {label: 'To hand in here', figure: num(f.missions), unit: f.missions === 1 ? 'mission' : 'missions', sub: ''} : {label: 'You’re near', figure: kind || f.station || 'A station', big: 'words', sub: known(f.distance_ls) ? `${num(f.distance_ls)} Ls from the star` : ''};
  return {key: 'docking', tone: refused ? 'red' : 'accent', state: stateWords(c.label, c.d, 'Near a station'), where: big.figure === f.station ? c.system : f.station || 'A station', about: about(c, joined(kind.replace(/ starport$/, ''), f.faction), f.system), facts: [], ...big,
    call: cleared ? {icon: 'yes', mood: 'go', words: sentence(g?.way) || (slot ? 'In through the slot' : 'Cleared to land'), note: g?.note ? sentence(g.note) : c.d.landing_gear ? 'Gear’s down' : 'Gear down before the pad', less: g?.less?.map(sentence)} : refused ? {icon: 'no', mood: 'stop', words: 'No pad for you', note: {DENIED: 'They may be full, or you’re too far out', CANCELLED: 'You called it off', TIMEOUT: 'The clearance ran out'}[refused], less: refused === 'DENIED' ? ['No pad for you', 'Full, or you’re too far out'] : null}
      : asked ? {icon: 'wait', mood: 'plain', words: 'Asking for a pad', note: ''} : {icon: 'turn', mood: 'act', words: 'Ask to dock', note: 'From 7.5 km'},
    strips: [f.services?.length ? ['words', {name: 'They have', words: listed(f.services.map((x) => sentence(x)))}] : f.faction ? ['words', {name: 'Run by', words: b(f.faction)}] : null, money && !sells ? ['words', {name: 'You’re carrying', words: `${b(cr(money))} of data`}] : null,
      ['words', {name: 'Missions', words: f.missions ? `${b(num(f.missions))} to hand in here` : 'None end here'}], known(f.distance_ls) ? ['words', {name: 'From the star', words: `${b(num(f.distance_ls))} Ls`}] : null, ['words', {name: 'You’re in', words: b(f.system || c.system || 'A system not known yet')}]].filter(Boolean).slice(0, 2),
    foot: [fuel(c), hull(c)], chips: switches(c), pads: cleared ? g?.map : null, list: {title: f.station || 'The station', rows: [g?.other && cleared ? {name: sentence(g.other[0]), words: sentence(g.other[1])} : null, kind ? {name: 'What it is', words: kind} : null, f.faction ? {name: 'Run by', words: f.faction} : null, known(f.distance_ls) ? {name: 'From the star', words: `${num(f.distance_ls)} Ls`} : null, f.missions ? {name: 'Missions', words: `${num(f.missions)} to hand in`, tone: 'go'} : null].filter(Boolean)},
    scene: {gear: c.d.landing_gear, place, model: W.drawnAs(type, place), cleared, ...(place === 'carrier' ? deckSpot(cleared ? g?.map : null, f.carrier_end) : {})}};
}
// Which end of a carrier is nearest you, and where your pad is on its plan from the middle of its deck, with its size:
// [right, down, wide, long]. The hologram has that end nearest too, and flies you there.
function deckSpot(map, end) {
  const box = map?.decks && map.pads?.[map.pad - 1]; end = map?.end || end || 'tower'; if (!box) return {end, form: end};
  const [x, y, wide, long] = box, spot = [x + wide / 2 - map.decks[Math.floor((map.pad - 1) / 16)], y + long / 2, wide, long];
  return {end, spot, form: [end, ...spot].join()};
}
function port(c) {
  const d = c.f.foot || {}, p = d.port || {}, carrying = d.carrying || {}, sell = (p.to_sell || []).filter((x) => x.here), bio = sell.find((x) => x.label === 'Organic data'), said = W.portSays(p, {}), arms = (d.suit?.weapons || []).map((x) => x.name).filter(Boolean), best = [...(carrying.here || [])].sort((x, y) => y.value - x.value)[0];
  const m = {key: 'port', tone: 'accent', state: stateWords(c.label, c.d, 'On foot'), where: p.name || c.f.place?.station || c.system, about: about(c, joined(p.type, p.faction), p.system || c.system), facts: [], foot: suitFoot({...d, temperature_k: null, gravity_g: null}), chips: switches(c)};
  if (c.up.has('station')) return {...m, where: d.suit?.name || 'Your suit', about: [c.system], ...(d.hand ? {label: 'In your hand', figure: d.hand, big: 'words', sub: ''} : {label: 'You’re in the', figure: PLACE[c.d.foot_place] || 'Station', big: 'words', sub: ''}), call: known(d.shield) ? {icon: d.shield ? 'yes' : 'no', mood: d.shield ? 'plain' : 'act', words: `Your shield’s ${d.shield ? 'up' : 'down'}`, note: ''} : {icon: 'yes', mood: 'plain', words: 'Looking round', note: ''},
    strips: [['words', {name: 'You’re carrying', words: arms.length ? listed(arms, 40) : d.suit ? 'No weapons' : 'Not read yet'}], body(d)], list: null, scene: {suit: suitKind(d.suit)}};
  return {...m, ...(bio ? {label: 'Samples to sell, cr', figure: credits(bio.cr || carrying.total), sub: plural(carrying.samples, 'sample'), facts: best ? [[`${b(credits(best.value))} is ${esc(best.name)}`]] : []} : sell.length ? {label: 'Data to sell, cr', figure: credits(sell[0].cr), sub: 'Maps'} : d.hand ? {label: 'In your hand', figure: d.hand, big: 'words', sub: ''} : {label: 'You’re at', figure: p.type || 'A station', big: 'words', sub: ''}),
    call: bio ? {icon: 'yes', mood: 'go', words: 'Sell them here', note: 'Vista Genomics is here'} : sell.length ? call(said) : p.missions ? call(said) : {icon: 'yes', mood: 'plain', words: 'Nothing to hand in', note: p.name || ''},
    strips: [['words', {name: 'You’re carrying', words: arms.length ? listed(arms, 40) : d.hand ? b(d.hand) : d.suit ? 'No weapons' : 'Not read yet'}], (known(d.health) || known(d.shield)) ? ['two', [known(d.health) ? {name: 'Health', v: share(d.health), fill: tone(d.health, 60, 30), words: num(d.health)} : null, known(d.shield) ? {name: 'Shield', v: d.shield ? 100 : 0, fill: 'accent', words: d.shield ? 'Up' : 'Down'} : null].filter(Boolean)] : ['words', {name: 'Missions', words: p.missions ? `${b(num(p.missions))} to hand in here` : 'None end here'}]],
    list: {title: 'Here', rows: [...(p.to_sell || []).map(sale), p.missions ? {name: 'Missions', words: `${num(p.missions)} to hand in`, note: 'Mission board', tone: 'go'} : null, ...portRows(p)].filter(Boolean)}, scene: {suit: suitKind(d.suit)}};
}

// ---- Mining ------------------------------------------------------------------------------------------------------------------------
// How far off something is and which way, in few enough letters to go under the number.
// Beside the Rig Tracker: the drive, and the way back.
function driving(c) {
  const d = c.f.rhino || {}, r = W.rigRound(d, c.now), {home, full, you} = r, name = CRAFT[d.vehicle] || 'SRV', t = d.target && you ? W.way(you, d.you?.heading ?? null, d.target.at) : null, x = d.body || {}, p = c.f.place || {}, heading = d.you?.heading;
  return {key: 'rhino', tone: 'accent', state: d.inside ? name : 'Out here', where: p.body || c.system, about: about(c, x.class, inSystem(c, p.body)), ...(t ? {label: d.target.label, figure: t.m, unit: t.u, sub: t.words} : home ? {label: `To the ${d.home_name}`, figure: home.m, unit: home.u, sub: home.words, figureMood: full ? 'stop' : ''} : {label: 'You’re in the', figure: name, big: 'words', sub: x.class || ''}), facts: [],
    call: full || r.came && r.loses ? call(W.rhinoSays(d, r)) : known(heading) ? {icon: 'aim', mood: 'plain', words: `Heading ${three(heading)}`, note: d.target && t ? `To ${d.target.label}` : ''} : {icon: 'yes', mood: 'plain', words: 'Out and about', note: ''},
    strips: [['words', {name: 'You’re at', words: position({...p, heading: null}) || b(p.body || 'the surface')}], ['words', {name: 'Outside', words: [known(x.temperature_k) ? b(`${warmth(x.temperature_k)}°C`) : '', known(x.gravity_g) ? b(`${num(x.gravity_g, 2)} g`) : ''].filter(Boolean).join(dot) || 'Not scanned yet'}]],
    foot: [d.inside ? known(d.fuel_percent) ? {name: 'Fuel', v: d.fuel_percent, fill: tone(d.fuel_percent), words: `${num(d.fuel_percent)}%`} : known(d.fuel_t) ? {name: 'Fuel', words: `${num(d.fuel_t, 2)} t`} : null : null, known(d.hull) ? {name: 'Hull', words: `${num(d.hull)}%`, tone: d.hull < 40 ? 'bad' : ''} : null], chips: [...dontBoard(r), ...switches(c)], list: null, also: holds(c),
    scene: {you, heading, home: d.home?.at, rigs: [], target: d.target?.at, goal: d.target?.label, vehicle: d.inside ? d.vehicle : 'rhino', inside: d.inside}};
}
// With cargo to move over, or the ship just down beside you: what going aboard would cost.
const dontBoard = (r) => (r.full || r.came) && r.stay ? [[r.stay, 'warm']] : [];
const off = (way) => way ? `${way.m} ${way.u}, ${low(way.words).replace('turn ', '').replace('straight ahead', 'ahead')}` : '';
function rhino(c) {
  if (c.up.has('rig-tracker')) return driving(c);
  const d = c.f.rhino || {}, yours = d.vehicle === 'rhino'; for (const rig of d.rigs || []) { rig.fill_s = known(rig.fill_from) ? Math.max(0, c.now / 1000 - rig.fill_from) : 0; rig.ready = Boolean(rig.ready_s) && !rig.collecting && rig.fill_s >= rig.ready_s; }
  const r = W.rigRound(d, c.now), {rigs, next, to, home, own: hold, full} = r, said = W.rhinoSays(d, r), name = CRAFT[d.vehicle] || 'SRV', t = d.target && r.you ? W.way(r.you, r.heading, d.target.at) : null, run = d.run, ship = d.holds?.SHIP || {}, down = rigs.length, tight = known(r.room) && r.room < (hold.used || 0);
  const time = (rig) => rig.ready ? 'Ready' : rig.collecting ? `${num(rig.haul || 0)} t` : clock(rig.ready_s ? rig.ready_s - rig.fill_s : rig.fill_s);
  const figure = full && home ? {label: `To the ${d.home_name}`, figure: home.m, unit: home.u, sub: home.words, figureMood: 'stop'} : full ? {label: 'Rhino hold', figure: num(hold.used), unit: 't', sub: 'No room left', figureMood: 'stop'} : next?.ready && to ? {label: `Rig ${next.n}, ready`, figure: to.m, unit: to.u, sub: to.words, figureMood: 'go'} : next?.collecting ? {label: `From rig ${next.n}`, figure: num(next.haul || 0), unit: 't', sub: 'So far this time'} : next && known(r.left) ? {label: `Rig ${next.n} ready in`, figure: clock(r.left), sub: off(to)}
    : next ? {label: `Rig ${next.n}, filling`, figure: clock(next.fill_s), sub: off(to)} : t ? {label: d.target.label, figure: t.m, unit: t.u, sub: t.words} : home ? {label: `To the ${d.home_name}`, figure: home.m, unit: home.u, sub: home.words} : {label: 'You’re in the', figure: name, big: 'words', sub: d.body?.class || ''};
  const x = d.extra || {}, patch = x.patch, now_ = x.tracing ? {icon: 'turn', mood: 'act', words: 'Tracing the deposit', note: 'Drive back to the start'} : null;
  const hulls = known(d.hull) ? {name: 'Hull', words: `${num(d.hull)}%`, tone: d.hull < 40 ? 'bad' : ''} : null, tankful = d.inside ? known(d.fuel_percent) ? {name: 'Fuel', v: d.fuel_percent, fill: tone(d.fuel_percent), words: `${num(d.fuel_percent)}%`} : known(d.fuel_t) ? {name: 'Fuel', words: `${num(d.fuel_t, 2)} t`} : null : null;
  return {key: 'rhino', tone: 'accent', state: d.inside ? c.s.vehicle?.surface && /HANDBRAKE|TURRET|DRIVE ASSIST|^SRV$/.test(c.label) ? name : stateWords(c.label, c.d, name) : 'Your rigs', where: c.f.place?.body || c.system, about: about(c, joined(d.body?.class, known(d.body?.gravity_g) ? `${num(d.body.gravity_g, 2)} g` : ''), inSystem(c, c.f.place?.body)), ...figure,
    facts: [known(d.per_rig) && next && yours ? [`About ${b(num(d.per_rig))} t`] : null], call: now_ || call(said, said.icon === 'yes' && said.small ? {note: said.small} : /^Room for another/.test(said.small) ? {brief: said.small.replace('Room for another', 'Another')} : {}),
    strips: [yours || down ? ['rigs', {items: [1, 2, 3, 4, 5, 6].map((n) => { const rig = rigs.find((x) => x.n === n); return rig ? {fill: rig.ready ? 1 : rig.ready_s ? clamp(rig.fill_s / rig.ready_s, .02, .99) : .12, next: rig === next, time: time(rig), tone: rig.collecting ? 'busy' : rig.ready_s ? '' : 'since'} : null; }), words: down < 6 ? `<span>${b(num(6 - down))} to place</span>` : ''}] : ['words', {name: 'Outside', words: known(d.body?.temperature_k) ? b(`${warmth(d.body.temperature_k)}°C`) : 'Not scanned yet'}],
      hold.capacity && known(hold.used) ? ['bar', {name: 'Hold', v: hold.used / hold.capacity * 100, fill: full ? 'red' : 'orange', words: `${num(hold.used)} of ${num(hold.capacity)} t`, note: known(r.room) ? r.room ? `${tight ? 'Only ' : ''}${num(r.room)} t free in the ship` : 'No room in the ship' : known(ship.used) ? `${num(ship.used)} t moved to the ship` : '', noteTone: tight || r.room === 0 ? 'bad' : ''}] : ['words', {name: 'Cargo', words: known(hold.used) ? b(`${num(hold.used)} t`) : 'Not read yet'}]],
    foot: [tankful, run ? {name: 'This run', words: `${num(run.tonnes)} t${known(run.rate) ? `, ${num(run.rate)} an hour` : ''}`} : hulls], chips: [...dontBoard(r), known(x.outside_m) ? ['Outside your circle', 'warm'] : null, ...switches(c)].filter(Boolean),
    also: [{title: 'The ground here', rows: [t ? {name: `To ${d.target.label}`, words: `${t.m} ${t.u}`, note: t.words} : null, patch ? {name: 'Best patch near you', words: metres(patch.distance_m).join(' '), note: joined(plural(patch.rigs, 'rig'), patch.cr_per_h ? `${credits(patch.cr_per_h)}/h` : ''), tone: 'go'} : null, known(x.outside_m) ? {name: 'Outside your planning circle', words: metres(x.outside_m).join(' '), tone: 'warm'} : null].filter(Boolean)}, ...holds(c)], list: {title: 'Your rigs', rows: rigs.map((rig) => ({name: `Rig ${rig.n}${rig.commodity ? `, ${rig.commodity}` : ''}`, words: r.you ? metres(W.away(r.you, rig.at)).join(' ') : '', note: joined(rig.collecting ? `Collecting, ${time(rig)}` : rig.ready || rig.ready_s ? time(rig) : `${time(rig)} so far`, rig.tonnes && !rig.collecting ? `gave ${num(rig.tonnes)} t` : ''), tone: rig.ready ? 'go' : ''}))},
    scene: {you: r.you, heading: r.heading, home: d.home?.at, rigs: rigs.map((rig) => ({at: rig.at, n: rig.n, fill: rig.ready ? 1 : rig.ready_s ? clamp(rig.fill_s / rig.ready_s, 0, .99) : .12, next: rig === next})), target: d.target?.at, goal: d.target?.label, vehicle: d.inside ? d.vehicle : 'rhino', inside: d.inside}};
}
// A few shapes of rock, with more ore showing in a richer one.
const rockForm = (seed, share) => { const shape = (seed || 1) % 6 + 3, rich = Math.round(clamp((share || 0) / 190, 0, .4) / .04) * .04; return {form: `${shape} ${rich.toFixed(2)}`, seed: shape, rich: Number(rich.toFixed(2))}; };
function ringside(c) {
  const d = c.f.rock || {}, s = c.ship, room = known(s.hold) && s.hold_size ? Math.max(0, s.hold_size - s.hold) : null, hot = d.hotspots || [], none = d.limpets === 0;
  return {key: 'rock', tone: 'accent', state: stateWords(c.label, c.d, 'Asteroids'), where: c.f.place?.ring || c.system, about: about(c, hot.length ? hot.map((x) => plural(x.count, `${x.name.toLowerCase()} hotspot`)).slice(0, 2).join(', ') : '', c.system), ...(d.active ? {label: 'Refined this run', figure: num(d.refined), unit: 't', sub: d.minutes >= 1 ? `In ${num(d.minutes)} min` : 'So far'} : {label: 'This run', figure: 'Not begun', big: 'words', sub: ''}), facts: known(d.rate) ? [[`${b(num(d.rate))} t an hour`]] : [],
    call: room === 0 ? {icon: 'no', mood: 'stop', words: 'The hold’s full', note: ''} : none ? {icon: 'no', mood: 'act', words: 'No limpets left', note: ''} : known(room) ? {icon: 'yes', mood: 'plain', words: `Room for ${num(room)} t`, note: d.target ? `After ${low(d.target)}` : ''} : {icon: 'yes', mood: 'plain', words: 'Among the rocks', note: ''},
    strips: [known(s.hold) && s.hold_size ? ['bar', {name: 'Hold', v: s.hold / s.hold_size * 100, fill: room ? 'orange' : 'red', words: `${num(s.hold)} of ${num(s.hold_size)} t`}] : ['words', {name: 'Hold', words: 'Not read yet'}], ['words', {name: 'Worth about', words: d.worth ? b(cr(d.worth)) : 'Nothing yet'}]], foot: [fuel(c), known(d.limpets) ? {name: 'Limpets', words: num(d.limpets), tone: d.limpets <= 5 ? 'bad' : ''} : null], chips: switches(c), list: null, also: holds(c), scene: {none: true}};
}
function rock(c) {
  if (c.up.has('prospector')) return ringside(c);
  const d = c.f.rock || {}, r = W.rockShare(d), said = W.rockSays(d, r), k = d.rock, want = d.wanted, s = c.ship, others = (k?.ores || []).filter(([name]) => name !== want).slice(0, 2), hot = d.hotspots || [];
  return {key: 'rock', tone: 'accent', state: k ? 'Prospecting' : stateWords(c.label, c.d, 'Asteroids'), where: c.f.place?.ring || c.system, about: about(c, hot.length ? hot.map((x) => `${plural(x.count, `${x.name.toLowerCase()} hotspot`)}`).slice(0, 2).join(', ') : '', c.system),
    ...(k && k.core ? {label: 'A core of', figure: k.core, big: 'words', sub: 'Crack it open', figureMood: 'go'} : k && known(r.share) ? {label: want || 'Best in it', figure: num(r.share, 1), unit: '%', sub: r.best ? 'The best rock of this run' : known(k.remaining) && k.remaining < 99.5 ? `${num(k.remaining)}% left in it` : `${sentence(String(k.content || '').toLowerCase().replace('med', 'medium'))} content`, figureMood: r.good ? 'go' : r.good === false ? 'stop' : ''} : {label: 'This rock', figure: 'Not prospected', big: 'words', sub: d.target ? `After ${low(d.target)}` : ''}),
    facts: others.map(([name, part]) => [`${esc(name)} ${b(num(part, 1))}`]), call: {...call(said), ...(r.good === true && k && !k.core ? {note: `Over your ${num(r.least)}%`} : r.good === false && k && !k.core ? {note: `Under your ${num(r.least)}%`} : {})},
    strips: [known(s.hold) && s.hold_size ? ['bar', {name: 'Hold', v: s.hold / s.hold_size * 100, fill: s.hold >= s.hold_size ? 'red' : 'orange', words: `${num(s.hold)} of ${num(s.hold_size)} t`}] : ['words', {name: 'Hold', words: 'Not read yet'}], ['words', {name: 'This run', words: d.active ? `${b(`${num(d.refined)} t`)} ${d.minutes >= 1 ? `in ${num(d.minutes)} min` : 'so far'}${known(d.rate) ? `${dot}${b(`${num(d.rate)} t`)} an hour` : ''}` : 'From your first rock'}]],
    foot: [fuel(c), known(d.limpets) ? {name: 'Limpets', words: num(d.limpets), tone: d.limpets <= 5 ? 'bad' : ''} : null], chips: switches(c), list: k ? {title: 'In this rock', rows: [...(k.ores || []).map(([name, part]) => ({name, words: `${num(part, 1)}%`, note: name === want ? 'What you’re after' : '', tone: name === want ? 'go' : ''})), k.content ? {name: 'Content', words: sentence(String(k.content).toLowerCase().replace('med', 'medium')), note: known(k.remaining) ? `${num(k.remaining)}% left` : ''} : null, k.refined ? {name: 'Refined from it', words: `${num(k.refined)} t`} : null].filter(Boolean)} : null,
    also: holds(c).map((hold) => ({...hold, rows: hold.rows.map((x) => { const mined = (d.haul || []).find((y) => y.name === x.name); return mined?.value ? {...x, note: cr(mined.value), tone: x.name === want ? 'go' : ''} : x; })})),
    scene: k ? rockForm(d.seed, r.share) : {none: true}};
}

// ---- Trouble ---------------------------------------------------------------------------------------------------------------------------
function fight(c) {
  const d = c.f.fight || {}, t = d.target, s = c.ship, won = d.session, up = t && known(t.shields), bare = up && t.shields <= 0, fighter = s.craft === 'fighter', threat = Number(/^SIGNAL THREAT (\d+)/.exec(c.label)?.[1]) || 0;
  // In danger by the game's own word for it, or its music; anything else that brought you here says what it is.
  const trouble = Boolean(s.danger || ['COMBAT', 'HEAVY COMBAT', 'INTERDICTED'].includes(c.label)), told = t || trouble ? null : threat ? ['aim', 'act', `Threat ${num(threat)}`, threat > 4 ? 'Expect a hard fight' : 'Expect company'] : {UNIDENTIFIED: ['aim', 'act', 'Unknown contact', 'Keep your distance'], 'CAPITAL SHIP': ['aim', 'act', 'Capital ship', 'Keep clear of its guns']}[c.label]
    || (fighter ? ['aim', 'plain', 'In the fighter', ''] : c.label.startsWith('FIGHTER') ? ['aim', 'plain', 'Fighter’s out', ''] : null), said = told ? {icon: told[0], mood: told[1], words: told[2], note: told[3]} : W.fightSays(d, {...s, danger: trouble});
  const score = won && (won.kills || won.bounty_cr || won.bond_cr) ? `${b(num(won.kills))} down${won.bounty_cr + won.bond_cr ? `, ${b(credits(won.bounty_cr + won.bond_cr))} cr` : ''}` : '';
  return {key: 'fight', tone: 'red', state: /THREAT|CAPITAL|UNIDENT|FIGHTER|INTERDICTED/.test(c.label) ? stateWords(c.label, c.d) : trouble ? 'In danger' : t ? 'Target locked' : stateWords(c.label, c.d), where: t ? t.pilot || 'Pilot not known yet' : c.system, star: t ? '' : c.star, about: t ? [joined(up ? t.ship : '', t.rank), t.faction].filter(Boolean) : about(c),
    ...(up ? {label: bare ? 'Their hull' : 'Their shields', figure: num(bare ? t.hull : t.shields), unit: '%', sub: bare ? 'Shields down' : known(t.hull) ? `Hull ${num(t.hull)}%` : '', figureMood: bare ? 'go' : ''} : t ? {label: 'You’ve targeted', figure: t.ship || 'A ship', big: 'words', sub: ''} : known(s.hull) ? {label: fighter ? 'Ship’s hull' : 'Your hull', figure: num(s.hull), unit: '%', sub: s.shields ? 'Shields up' : s.shields === false ? 'Shields down' : '', figureMood: s.hull < 40 ? 'stop' : ''} : {label: trouble ? 'You’re' : 'Nobody’s', figure: trouble ? 'In danger' : 'Targeted', big: 'words', sub: ''}),
    facts: t ? [t.subsystem ? [`${esc(t.subsystem)} ${b(`${num(t.subsystem_health)}%`)}`] : null] : [], call: call(said), strips: [mine(c), pips(c, score) || ['words', {name: 'This fight', words: score || 'Nobody down yet'}]],
    foot: [fuel(c)], chips: switches(c), list: {title: t ? 'Who they are' : 'Your session', rows: [t?.pilot ? {name: t.pilot, words: t.rank} : null, t ? {name: 'Bounty', words: t.bounty ? cr(t.bounty) : t.unconfirmed ? cr(t.unconfirmed) : t.stage >= 3 ? 'None' : 'Not scanned', note: t.unconfirmed && !t.bounty ? 'Unconfirmed' : ''} : null, t?.faction ? {name: 'Faction', words: t.faction} : null, ...(t?.law || []).filter((x) => t.bounty || x.name !== 'Unconfirmed bounty').map((x) => ({name: x.name, words: cr(x.cr), tone: x.bounty ? 'warm' : ''})), won ? {name: 'Your session', words: plural(won.kills, 'kill'), note: won.bounty_cr + won.bond_cr ? cr(won.bounty_cr + won.bond_cr) : '', tone: 'go'} : null].filter(Boolean)}, also: [heard(c, 'Threats here')],
    scene: {target: t?.symbol || '', shields: t?.shields, hull: t?.hull, mine: {shields: s.shields ? 100 : 0, hull: s.hull}, firing: Boolean(t && c.d.hardpoints_deployed && s.danger)}};
}
function pulled(c) {
  const lose = c.f.lose || {}, s = c.ship;
  return {key: 'pulled', tone: 'red', state: 'Interdicted', where: c.system, star: c.star, about: ['You’ll see who once you’re out'], label: 'You’re being', figure: 'Pulled out', big: 'words', figureMood: 'stop', sub: 'Follow the blue to get away', facts: [], call: {icon: 'alarm', mood: 'stop', words: 'Fight it or stop', note: 'Throttle to zero to submit', loud: true},
    strips: [mine(c), pips(c) || ['words', {name: 'Cargo', words: known(s.hold) ? b(`${num(s.hold)} t`) : 'Not read yet'}]], foot: [fuel(c)], chips: switches(c), list: {title: 'What you stand to lose', rows: [lose.data ? {name: 'Data', words: cr(lose.data), note: 'Not sold yet', tone: 'warm'} : null, known(s.hold) ? {name: 'Cargo', words: `${num(s.hold)} t`} : null, lose.rebuy ? {name: 'Rebuy', words: cr(lose.rebuy)} : null].filter(Boolean)}, scene: {}};
}

// ---- Your work ---------------------------------------------------------------------------------------------------------------------------
const LOCKDOWN_S = 200, long = (s) => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : clock(s), span = (s) => s >= 172800 ? `${Math.floor(s / 86400)} d ${Math.floor(s % 86400 / 3600)} h` : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : `${Math.max(1, Math.floor(s / 60))} min`;
function carrier(c) {
  const k = c.f.carrier; if (!k) return waiting(c, 'Your carrier', 'Shows once your carrier’s been read');
  const at = c.s.carrier_clock?.departure ?? (k.status === 'jumping' && k.departs ? Date.parse(k.departs) : null), left = known(at) ? (at - c.now) / 1000 : null, going = known(left) && left > 0, locked = going && left <= LOCKDOWN_S, transit = c.label === 'CARRIER TRANSIT', stops = c.f.route || [], next = stops[0], aboard = c.docked || /^CARRIER/.test(c.label);
  const left_ = k.status === 'cooldown' && k.departs ? Date.parse(k.departs) : null, rest = known(left_) ? left_ / 1000 + k.cool_s - c.now / 1000 : null, short = k.route_fuel && known(k.fuel) ? k.route_fuel - k.fuel : null;
  const jumping = k.status === 'jumping' || going || transit || /^CARRIER (PREPARING|LOCKDOWN)$/.test(c.label);
  const said = transit ? {icon: 'wait', mood: 'plain', words: 'She’s jumping', note: k.to} : locked ? {icon: 'no', mood: aboard ? 'plain' : 'stop', words: 'Pads are locked', note: aboard ? 'You’re aboard, so you’re going too' : 'You can’t land till she’s there', brief: aboard ? 'You’re aboard' : ''} : going ? {icon: 'wait', mood: 'act', words: `Pads lock in ${clock(left - LOCKDOWN_S)}`, note: 'Be aboard by then'}
    : k.cancelled ? {icon: 'wait', mood: 'plain', words: 'Jump cancelled', note: 'Her drive needs a moment'} : k.status === 'cooldown' ? {icon: 'wait', mood: 'plain', words: 'Her drive’s cooling', note: known(rest) && rest > 0 ? `Ready in ${clock(rest)}` : next ? `Then ${next.system}` : ''} : next ? {icon: 'turn', mood: 'plain', words: 'Set her next jump', note: joined(next.system, known(next.ly) ? `${num(next.ly)} ly` : '')} : {icon: 'yes', mood: 'go', words: 'Ready to jump', note: 'Nothing set'};
  if (jumping && !going && !transit) Object.assign(said, {icon: 'wait', mood: 'act', words: 'She’s getting ready', note: 'Elite hasn’t said when'});
  return {key: 'carrier', tone: 'accent', state: transit || jumping ? stateWords(/^CARRIER/.test(c.label) ? c.label : locked ? 'CARRIER LOCKDOWN' : 'CARRIER PREPARING') : c.label === 'CARRIER ARRIVAL' ? 'Carrier arrived' : k.squadron ? 'Squadron carrier' : 'Your carrier', where: k.name, about: [joined(k.callsign, k.at ? `at ${k.at}` : '')].filter(Boolean),
    ...(going ? {label: 'She jumps in', figure: long(left), sub: k.to ? `To ${k.to}` : '', figureMood: locked ? 'act' : ''} : jumping ? {label: 'She’s going to', figure: k.to || 'Somewhere new', big: 'words', sub: ''} : known(k.fuel) ? {label: k.estimated ? 'Tritium, about' : 'Tritium aboard', figure: num(k.fuel), unit: 't', sub: k.at ? `At ${k.at}` : ''} : {label: 'She’s at', figure: k.at || 'Not known', big: 'words', sub: ''}),
    facts: going && next && known(next.ly) && next.system === k.to ? [[`${b(num(next.ly))} ly`]] : [], call: said,
    strips: [known(k.fuel) && k.tank ? ['bar', {name: 'Tritium', v: k.fuel / k.tank * 100, fill: tone(k.fuel / k.tank * 100), words: `${k.estimated ? 'About ' : ''}${num(k.fuel)} of ${num(k.tank)} t`, note: next && known(next.fuel) ? `the next takes ${num(next.fuel)}` : ''}] : ['words', {name: 'Tritium', words: 'Not read yet'}], ['words', {name: 'Her route', words: c.f.stops ? `${b(plural(c.f.stops, 'jump'))} left${c.f.ly ? `${dot}${b(num(c.f.ly))} ly to go` : ''}` : jumping && k.to ? `To ${b(k.to)}` : k.jumps ? 'Every jump done' : 'Nothing planned'}]],
    foot: [known(k.cargo) ? {name: 'Cargo', words: `${num(k.cargo)} t`} : null, known(k.free) ? {name: 'Room for', words: `${num(k.free)} t`} : null], chips: locked ? [['Locked down', 'bad']] : [], list: {title: k.route_name || 'Her route', side: k.jumps ? `${num(k.jumps - stops.length)} of ${num(k.jumps)} done` : '', rows: stops.map((x, i) => ({name: x.system, words: known(x.ly) ? `${num(x.ly)} ly` : '', note: known(x.fuel) ? `${num(x.fuel)} t` : '', tone: i ? '' : 'go'}))}, also: [{title: 'About her', rows: [known(k.range) ? {name: k.at_most ? 'Range, at most' : 'Range', words: `${num(k.range)} ly`} : null, k.route_fuel ? {name: 'Tritium for her route', words: `${num(k.route_fuel)} t`, note: short > 0 ? `${k.estimated ? 'about ' : ''}${num(short)} t short` : 'She has it', tone: short > 0 ? 'bad' : 'go'} : null, k.orders ? {name: 'Trade orders', words: num(k.orders)} : null].filter(Boolean)}], scene: {left: going ? left : transit ? 0 : null, locked: locked || transit, transit, arrived: c.label === 'CARRIER ARRIVAL'}};
}
function build(c) {
  const d = c.f.build; if (!d) return waiting(c, 'Building', 'Shows at a construction site');
  const wanted = Number(d.wanted) || 0;
  const known_ = known(d.progress), most = (d.needs || []).filter((x) => x.need > 0), first = most.find((x) => !x.ship && x.carrier < x.need) || most.find((x) => x.ship < x.need) || most[0], here = most.filter((x) => x.ship > 0), spare = known(d.hold) && d.hold_size ? d.hold_size - d.hold : null;
  const said = d.complete ? {icon: 'yes', mood: 'go', words: 'It’s finished', note: ''} : d.at_site && here.length ? {icon: 'yes', mood: 'go', words: 'Hand it over', note: `${num(wanted)} t of it’s wanted here`} : first ? {icon: 'turn', mood: 'act', words: `Bring ${low(first.name)}`, note: `${num(first.need)} t, ${first.ship ? `${num(first.ship)} aboard` : first.carrier >= first.need ? 'on your carrier' : 'and none aboard'}`} : {icon: 'yes', mood: 'go', words: 'Nothing more to bring', note: ''};
  return {key: 'build', tone: 'hud', state: 'Construction', where: d.name || 'Your project', about: [...(d.warnings || []).map((text) => ({text, tone: 'warm'})), d.type, d.where].filter(Boolean), ...(d.complete ? {label: 'Built', figure: '100', unit: '%', sub: 'Finished', figureMood: 'go'} : known_ ? {label: 'Built', figure: num(d.progress * 100), unit: '%', sub: `${num(d.remaining)} t to go`} : {label: 'Still to bring', figure: num(d.remaining), unit: 't', sub: ''}),
    facts: known(d.trips) && d.trips ? [[`${b(num(d.trips))} ${d.trips === 1 ? 'trip' : 'trips'} in this ship`]] : [], call: said,
    strips: [known(d.hold) && d.hold_size ? ['bar', {name: 'This load', v: wanted / d.hold_size * 100, fill: 'green', words: `${num(wanted)} of ${num(d.hold_size)} t`, note: d.hold > wanted ? `${num(d.hold - wanted)} not wanted` : wanted ? 'all wanted' : ''}] : ['words', {name: 'This load', words: 'Not read yet'}], ['words', {name: 'Most needed', parts: most.length ? most.slice(0, 3).map((x) => `${esc(x.name)} ${b(num(x.need))}`) : ['Nothing']}]],
    foot: [known(spare) ? {name: 'Room left', words: `${num(spare)} t`} : null, fuel(c)], chips: switches(c), list: {title: 'Still needed', cols: most.length > 10 && !c.m.own ? 2 : 0, rows: most.map((x) => ({name: x.name, words: `${num(x.need)} t`, note: x.almost ? 'One trip finishes it' : x.ship || x.carrier ? joined(x.ship ? `${num(x.ship)} aboard` : '', x.carrier && !(x.ship && d.ship_first) ? d.lacks ? x.carrier >= x.need ? 'carrier has it' : `carrier ${num(x.need - x.carrier)} short` : x.ship ? `carrier ${num(x.carrier)}` : `${num(x.carrier)} on a carrier` : '').replace(/^c/, 'C') : x.sold ? 'Sold here' : x.assigned === 'me' ? 'Yours to bring' : x.assigned ? 'Someone else’s' : '', tone: x.ship || x.sold || x.almost ? 'go' : x.carrier >= x.need ? 'warm' : ''}))},
    also: [d.carriers ? {title: d.carriers.count > 1 ? 'On your carriers' : 'On your carrier', rows: [{name: (d.carriers.names || []).join(', ') || 'Carriers', words: d.carriers.deficit ? `${num(d.carriers.deficit)} t short` : 'All of it', note: d.carriers.deficit && d.carriers.trips ? plural(d.carriers.trips, 'trip') : '', tone: d.carriers.deficit ? '' : 'go'}]} : null, d.covered?.length ? {title: 'Your carrier has all of', text: d.covered.join(' · ')} : null, d.projects?.length > 1 ? {title: 'Your projects', rows: d.projects.map((name) => ({name, words: ''}))} : null], scene: {form: W.dockModel(d.type), model: W.dockModel(d.type), built: d.complete ? 1 : d.progress ?? .5}};
}
function trade(c) {
  const d = c.f.trade; if (!d) return waiting(c, 'Trade', 'Plan a trade route and it’s here');
  if (d.done) return {key: 'trade', tone: 'hud', state: 'Trade run', where: 'All done', about: [], label: 'You made', figure: credits(d.profit), unit: 'cr', sub: plural(d.hops, 'leg'), figureMood: 'go', facts: [], call: {icon: 'yes', mood: 'go', words: 'That’s the run', note: 'Plan another on the Trading page'}, strips: [['words', {name: 'Made', words: b(cr(d.profit))}], ['words', {name: 'Legs', words: b(num(d.hops))}]], foot: [fuel(c)], chips: switches(c), list: null, scene: {from: '', to: ''}};
  const goods = d.goods || [], first = goods[0], buying = d.phase === 'buy', words = first ? `${buying ? 'Buy' : 'Sell'} ${goods.length > 1 ? `${plural(goods.length, 'good')}` : low(first.name)}` : buying ? 'Buy here' : 'Sell here', changed = d.changes || [], gone = changed.find((x) => x.gone), price = changed.find((x) => x.name === first?.name && !x.gone)?.now ?? (first && (buying ? first.buy : first.sell)), s = c.ship, no = buying ? 'Not sold here now' : 'Not wanted here now';
  // From where you are: the port you're going to next, then the rest of the run.
  const coming = (d.ports || []).slice(buying ? 0 : 1), ports = (d.here ? coming : [{name: 'Here', ly: null}, ...coming.map((x, i) => i ? x : {...x, ly: d.distance || null})]).map((x, i) => ({name: x.name, star: '', scoop: null, boost: false, stop: true, ly: x.ly, jumps: 1, n: i}));
  return {key: 'trade', tone: 'hud', state: 'Trade run', where: d.station, about: [d.distance === 0 && !d.here ? 'In this system' : joined(d.system, d.here || !known(d.distance) ? '' : `${num(d.distance, 1)} ly`), d.here ? 'You’re here' : ''].filter(Boolean), label: 'This leg should make', figure: credits(d.expected), unit: 'cr', sub: `Leg ${num(d.hop)} of ${num(d.hops)}`, facts: d.profit ? [[`${b(credits(d.profit))} so far`, 'go']] : [],
    call: d.here && gone ? {icon: 'no', mood: 'stop', words: no, note: gone.name} : {icon: d.here ? 'yes' : 'turn', mood: d.here ? 'go' : 'act', words: d.here ? words : `Go to ${d.station}`, note: d.here ? joined(first?.amount && goods.length === 1 ? `${num(first.amount)} t` : '', price ? `${num(price)} cr each` : '') : `To ${low(words)}`}, strips: ports.length > 1 ? [['line', {stops: ports, count: ports.length - 1, done: d.hop - 1, tank: null}]] : [['words', {name: 'Next', words: b(d.station)}], ['words', {name: 'Then', words: 'That’s the last'}]],
    foot: [known(s.hold) && s.hold_size ? {name: 'Hold', v: s.hold / s.hold_size * 100, fill: 'green', words: `${num(s.hold)} of ${num(s.hold_size)} t`} : null, fuel(c)], chips: [...(changed.some((x) => !x.gone) ? [['Prices moved', 'warm']] : []), ...switches(c)], also: [goods.length ? {title: buying ? 'To buy' : 'To sell', rows: goods.map((x) => ({name: x.name, words: known(x.amount) ? `${num(x.amount)} t` : '', note: (buying ? x.buy : x.sell) ? `${num(buying ? x.buy : x.sell)} cr each` : ''}))} : null, changed.length ? {title: 'Their prices now', rows: changed.map((x) => ({name: x.name, words: x.gone ? no : `${num(x.now)} cr`, note: x.gone ? '' : `${num(x.planned)} planned`, tone: x.gone ? 'bad' : 'warm'}))} : null, ...holds(c)], list: {title: 'The run', rows: (d.legs || []).map((x, i) => ({name: x.to, words: x.goods, note: x.profit ? cr(x.profit) : '', tone: i ? '' : 'go'}))}, scene: {from: d.ports?.[0]?.name || '', to: d.ports?.[1]?.name || d.station}};
}
// The way you've flown since it began, or, when the journals don't say, from where it began through the stops you've reached.
function way(d) { const said = (d.trail || []).length > 1, stops = [d.start, ...(d.legs || []).filter((x) => x.reached)].filter((x) => x?.at).map((x) => [x.at[0], x.at[2]]); return {trail: said ? d.trail : d.here ? [...stops, [d.here[0], d.here[2]]] : stops}; }
function trek(c) {
  const d = c.f.trek; if (!d) return waiting(c, 'Expedition', 'Start an expedition and it’s here');
  const n = d.next, legs = d.legs || [], first = legs.find((x) => !x.reached), go = d.to_go_ly, t = d.surface?.target, share = known(d.share) ? clamp(d.share) * 100 : null, g = d.guide || {}, there = g.info, named_ = /^[A-Z\d ]{1,8}$/i.test(g.short || '') ? `Body ${g.short}` : g.short;
  const said = g.stage === 'fly' && g.short ? {icon: 'turn', mood: 'act', words: `Fly to ${/^[A-Z\d ]{1,8}$/i.test(g.short) ? `body ${g.short}` : g.short}`, note: known(g.ls) ? `${num(g.ls)} Ls out` : g.info ? n?.name || '' : 'Scan the system to find it'} : g.stage === 'arrived' && !t?.arrived ? {icon: 'yes', mood: 'go', words: 'You’re there', note: n?.name || ''} : t && known(t.turn) ? {icon: t.arrived ? 'yes' : 'turn', mood: t.arrived ? 'go' : 'act', words: t.arrived ? 'You’re there' : turnWords(t.turn), note: [known(t.distance_m) ? metres(t.distance_m).join(' ') : '', d.surface.title].filter(Boolean).join(' to '), less: [t.arrived ? 'You’re there' : turnWords(t.turn), known(t.distance_m) ? metres(t.distance_m).join(' ') : '']} : n ? {icon: 'turn', mood: 'plain', words: `Next: ${n.name}`, note: joined(known(first?.ly) ? `${num(first.ly)} ly` : '', g.jumps ? plural(g.jumps, 'jump') : '', n.where && n.where !== n.name ? n.where : '')} : {icon: 'yes', mood: 'go', words: 'Every stop reached', note: ''};
  const stops_ = {title: 'Stops', rows: legs.filter((x) => !x.reached).map((x, i) => ({name: x.name, words: known(x.ly) ? `${num(x.ly)} ly` : '', note: i ? '' : g.kind === 'carrier' ? 'Next, by carrier' : 'Next', tone: i ? '' : 'go'}))};
  // The world you're going to land on: from your scans, or EDSM's before there are any.
  const world = there && {title: named_, side: there.source === 'EDSM' ? 'From EDSM' : 'From your scan', rows: [there.class ? {name: sentence(low(there.class).replace(/ body$/i, '')), words: ''} : null, known(there.gravity) ? {name: 'Gravity', words: `${num(there.gravity, 2)} g`, tone: there.gravity >= 2 ? 'bad' : there.gravity > 1.2 ? 'warm' : ''} : null, known(there.temp) ? {name: 'Outside', words: `${warmth(there.temp)}°C`, tone: there.temp > 800 ? 'bad' : there.temp < 100 ? 'warm' : ''} : null,
        {name: 'Air', words: there.atmosphere ? sentence(String(there.atmosphere).replace(/(?<=[a-z])(?=[A-Z])/g, ' ').toLowerCase()) : 'None'}, there.landable ? null : {name: 'You can’t land there', words: '', tone: 'bad'}, {'LIKELY OPEN': {name: 'Nobody’s walked there', words: 'Could be yours', tone: 'go'}, RECORDED: {name: 'Somebody’s walked there', words: ''}}[there.footfall]].filter(Boolean)}, near = g.stage !== 'jump';
  return {key: 'trek', tone: 'accent', state: 'Expedition', where: d.name, about: [known(d.day) ? `Day ${num(d.day)}` : '', c.system, d.streak ? `${plural(d.streak, 'jump')} without losing a ship` : '', d.ironman ? 'One life' : ''].filter(Boolean), ...(known(go) && go > 0 ? {label: 'To go', figure: num(go), unit: 'ly', sub: known(share) ? `${num(share)}% of the way` : ''} : known(share) ? {label: 'Along the way', figure: num(share), unit: '%', sub: ''} : {label: 'Next', figure: n?.name || 'Home', big: 'words', sub: ''}),
    facts: known(d.eta_hours) && d.eta_hours ? [[`About ${b(`${num(d.eta_hours)} h`)} of flying`]] : [], call: said, strips: [known(share) ? ['bar', {name: 'The trip', v: share, fill: 'green', words: known(d.done_ly) ? `${num(Math.max(0, d.done_ly))} ly` : `${num(share)}%`, note: 'done'}] : ['words', {name: 'Stops', words: `${b(num(legs.filter((x) => x.reached).length))} of ${b(num(legs.length))}`}], ['words', {name: 'You’re carrying', words: d.risk ? `${b(cr(d.risk))} of data, not sold` : 'No data to lose'}]],
    foot: [fuel(c), hull(c)], chips: [...(d.risk_over ? [['Time to sell', 'bad']] : []), ...(d.low?.length ? [[`${d.low[0]} low`, 'warm']] : []), ...switches(c)],
    also: [world && (near ? stops_ : world),
      {title: 'On the way', rows: [t ? {name: `To ${d.surface.title || 'the spot'}`, words: known(t.distance_m) ? metres(t.distance_m).join(' ') : '', note: known(t.bearing) ? `Bearing ${three(t.bearing)}` : '', tone: 'go'} : known(g.lat) && known(g.lon) ? {name: 'Land at', words: `${num(g.lat, 4)}°, ${num(g.lon, 4)}°`} : null, d.surface && known(d.surface.altitude_m) ? {name: 'Height', words: metres(d.surface.altitude_m).join(' ')} : null, ...(d.fuel_runs || []).map((x) => ({name: `No star to scoop from ${x.from}`, words: plural(x.jumps, 'jump'), note: 'Neutron stars only', tone: 'warm'})),
      ...(d.low || []).map((x) => ({name: x, words: 'Running low', tone: 'warm'})), d.risk ? {name: 'Data aboard', words: cr(d.risk), note: d.risk_over ? 'Over your limit' : '', tone: d.risk_over ? 'bad' : ''} : null, d.detour ? {name: `Worth a detour: ${d.detour.body || d.detour.system}`, words: known(d.detour.distance_ly) ? `${num(d.detour.distance_ly)} ly` : '', note: d.detour.reason} : null, d.ironman ? {name: 'Ironman', words: 'One life', tone: 'warm'} : null].filter(Boolean)}],
    list: world && near ? world : stops_,
    scene: {...way(d), stops: legs.filter((x) => x.at).map((x) => ({at: x.at, name: x.name, done: x.reached})), route: d.route, here: d.here}};
}
function power(c) {
  const d = c.f.power; if (!d || !d.active) return waiting(c, 'Powerplay', 'Pledge to a power and it’s here');
  const o = d.objective || {}, job = Boolean(o.title), left = job ? Math.max(0, o.target - o.current) : 0, ends = d.cycle_ends ? (Date.parse(d.cycle_ends) - c.now) / 1000 : null, side = {ours: 'It’s yours', hostile: 'It’s theirs'}[d.relation] || '';
  return {key: 'power', tone: 'hud', state: stateWords(c.label === 'POWER MAP' ? c.label : 'POWERPLAY'), where: d.pledged ? d.power : d.system || c.system, about: [d.system && d.controlling_power ? `${d.controlling_power} holds ${d.system}` : '', d.system_state ? sentence(d.system_state.toLowerCase()) : '', side].filter(Boolean), label: 'Merits this week', figure: num(d.cycle_merits), sub: known(d.rank) ? `Rank ${num(d.rank)}` : '', facts: known(d.merits) && d.merits ? [[`${b(num(d.merits))} in all`]] : [],
    call: job ? left ? {icon: 'turn', mood: 'act', words: o.commodity ? `${num(left)} t still to go` : `${num(left)} still to go`, note: o.title} : {icon: 'yes', mood: 'go', words: 'Job done', note: o.title} : {icon: 'wait', mood: 'plain', words: 'No job set', note: 'Set one on the Powerplay page'}, strips: [job ? ['bar', {name: 'The job', v: o.current / o.target * 100, fill: 'green', words: `${num(o.current)} of ${num(o.target)}${o.commodity ? ' t' : ''}`}] : ['words', {name: 'This system', words: d.controlling_power ? b(d.controlling_power) : 'Nobody’s'}], ['words', {name: 'This week', words: `${b(num(d.cargo_collected))} t collected${dot}${b(num(d.cargo_delivered))} t delivered`}]],
    foot: [fuel(c), known(ends) && ends > 0 ? {name: 'The week ends in', words: span(ends)} : null], chips: switches(c), list: {title: 'Where this week’s merits came from', rows: (d.earned || []).map(([name, merits]) => ({name, words: num(merits)}))}, also: [job ? {title: 'The job', rows: [{name: o.title, words: ''}, o.commodity ? {name: {collect: 'Collect', deliver: 'Deliver'}[o.kind] || 'Carry', words: o.commodity} : null, o.system ? {name: 'Where', words: o.system} : null].filter(Boolean)} : null], scene: {form: (d.systems || []).slice(0, 3).map((x) => `${x.name}${x.at}`).join('|'), systems: d.systems || [], share: job ? o.current / o.target : 0}};
}
const WAITS = {jump: ['The next jump', 'Shows while the drive charges'], planet: ['A world', 'Shows near a planet'], rhino: ['Your rigs', 'Shows in an SRV, or with rigs out'], mining: ['Asteroids', 'Prospect a rock and it’s here'], combat: ['A fight', 'Target a ship and it’s here'], station: ['A station', 'Shows near one, and while you’re docked'], colony: ['Building', 'Shows at a construction site'], carrier: ['Your carrier', 'Shows once your carrier’s been read'], trade: ['Trade', 'Plan a trade route and it’s here'], expedition: ['Expedition', 'Start an expedition and it’s here'], powerplay: ['Powerplay', 'Pledge to a power and it’s here'], survey: ['The system', 'Scan something and it’s here']};
function waiting(c, title = '', hint = '') {
  const [name, words] = title ? [title, hint] : WAITS[c.m.page] || ['This page', 'Nothing to show yet'];
  // An overlay's only like this in Layout mode.
  if (c.m.own) return {key: 'waiting', tone: 'hud', state: name, where: '', about: [], label: '', figure: 'Nothing yet', big: 'words', sub: '', facts: [], call: {icon: 'wait', mood: 'plain', words, note: ''}, strips: [['words', {name: 'Layout mode', words: 'Drag it where you want it'}], ['words', {name: 'Its size', words: b(sentence(c.m.size))}]], foot: [{name: 'Set in', words: 'Overlay Studio'}], chips: [], list: null, scene: {alone: true}};
  return {key: 'waiting', tone: 'hud', state: name, where: c.system, star: c.star, about: about(c), label: name, figure: 'Nothing yet', big: 'words', sub: '', facts: [], call: {icon: 'wait', mood: 'plain', words, note: ''}, strips: [['words', {name: 'You’re at', words: b(c.system || 'Not known yet')}], ['words', {name: 'Now', words: b(stateWords(c.label, c.d))}]], foot: [fuel(c), hull(c)], chips: switches(c), list: null, scene: {alone: true}};
}

// Moments whose corner names somewhere that may not be the system you're in.
const ELSEWHERE = new Set(['route', 'jump', 'trek', 'power', 'build', 'trade']);
const SAY = {cruise, quiet, route, jump, arrival, survey, world, landed, foot, port, docking, docked, rhino, rock, fight, pulled, carrier, build, trade, trek, power, galaxy, system, waiting};
// The moment, ready to draw.
export function say(data, now) {
  const c = contextOf(data, now); c.docked = ['docked', 'port'].includes(c.m.key) || c.label === 'DOCKED';
  // An overlay with nothing to show isn't on the screen, but in Layout mode it is.
  const bare = c.m.own && !Object.keys(c.m.facts || {}).length, m = bare ? waiting(c, ...(OWN_WAITS[c.m.key] || ['This overlay', 'Nothing to show yet'])) : (c.m.own && OWN[c.m.key] || SAY[c.m.key] || quiet)(c), tidy = (list) => (list || []).filter(Boolean);
  // A held page still says when you're about to jump, and that you're being pulled out.
  if (!c.m.own && !['jump', 'pulled'].includes(c.m.key)) {
    const j = jumpReading(c.s.jump_clock, now), leaving = /FSD CHARGE|HYPER CHARGE|HYPERSPACE|JUMPING/.test(c.label);
    if (j && leaving && j.kind === 'supercruise') m.call = j.phase === 'charge' ? {icon: 'wait', mood: 'act', words: 'Charging', note: 'For supercruise'} : {icon: 'yes', mood: 'go', words: j.words, note: ''};
    else if (j && leaving) m.call = call(W.jumpSays(j, c.f.way?.stops?.[1] || {name: c.data.next_star?.name || ''}));
    if (c.label === 'INTERDICTION') m.call = {icon: 'alarm', mood: 'stop', words: 'Interdiction', note: 'Throttle to zero to submit', loud: true};
  }
  // EDSM's ships through the system you're in, under the name of anywhere in it; not under the end of a route or the star ahead.
  const away = ELSEWHERE.has(m.key) || (m.where !== c.system && m.where === c.f.way?.final), ships = c.m.own || away ? null : c.about.traffic || null;
  return {...m, ships, whole: m.whole || Boolean(c.m.own), lists: tidy([m.list, ...(m.also || [])]), facts: tidy(m.facts), strips: tidy(m.strips), foot: tidy(m.foot), about: tidy(m.about).map((x) => typeof x === 'string' ? {text: x} : x).filter((x) => x.text !== m.where)};
}

// ---- What cuts in --------------------------------------------------------------------------------------------------------------------------
// A danger stays on the line until it's over; a warning takes turns with what the line says; anything else has five seconds.
export function dangers(data) {
  const c = contextOf(data, 0), {d, ship: s} = c, f = c.f.foot || {}, out = [], flying = d.in_main_ship && !['docked', 'port'].includes(c.m.key) && c.label !== 'DOCKED';
  const is = (...labels) => labels.includes(c.label), add = (id, words, note = '', how = 'stays') => out.push({id, how, icon: 'alarm', mood: 'stop', words, note});
  if (is('HEAT CRITICAL') || d.overheating && mothership(c)) add('heat', 'Overheating', 'Cut the heat');
  if (is('SRV THREAT')) add('fire', 'Under fire', 'Keep moving', 'turns');
  if (is('JET CONE DAMAGE')) add('cone', 'In the jet cone', 'Get clear of it');
  if (is('SYSTEM REBOOT')) out.push({id: 'reboot', how: 'stays', icon: 'wait', mood: 'act', words: 'Rebooting', note: 'Back in a moment'});
  if (is('SUIT OXYGEN LOW') || f.low_oxygen) add('oxygen', 'Oxygen low', known(f.oxygen) ? `${num(f.oxygen)}% left` : '');
  if (is('SUIT HEALTH LOW') || f.low_health) add('health', 'Health low', known(f.health) ? `${num(f.health)}% left` : '');
  if (is('EXTREME HEAT') || f.warning === 'Very hot') add('hot', 'Very hot', 'Get back inside', 'turns');
  if (is('EXTREME COLD') || f.warning === 'Very cold') add('cold', 'Very cold', 'Get back inside', 'turns');
  if (flying && d.shields_known && !d.shields_up && s.danger) add('shields', 'Shields down', known(s.hull) ? `Hull ${num(s.hull)}%` : '', 'once');
  if (d.in_main_ship && d.low_fuel) add('fuel', 'Fuel low', known(s.fuel) ? `${num(s.fuel, 1)} t left` : '', 'once');
  if (known(s.hull) && s.hull < 40 && mothership(c) && flying) add('hull', `Hull ${num(s.hull)}%`, 'Repair, or keep clear of trouble', 'once');
  for (const a of data.moment?.alerts || []) {
    if (a.kind === 'gravity' && c.up.has('gravity') || a.kind.startsWith('rig_') && c.up.has('rig-tracker')) continue;   // it says so itself
    if (a.kind === 'gravity') add('gravity', 'Heavy gravity', `${num(a.g, 1)} g, come down slowly`, 'turns');
    if (a.kind === 'rig_far') add(`far${a.rig}`, `Rig ${a.rig} too far`, `${num(a.m / 1000, 1)} km, it’s lost at 5`, 'turns');
    if (a.kind === 'rig_ready') out.push({id: `ready${a.rigs.join()}`, how: 'once', icon: 'yes', mood: 'go', words: `Collect rig ${a.rigs[0]}`, note: a.rigs.length > 1 ? `And ${num(a.rigs.length - 1)} more` : ''});
    if (a.kind === 'order') out.push({id: `order${a.officer}${a.title}`, how: 'once', icon: 'aim', mood: 'plain', words: `${a.officer || 'The crew'}’s order`, note: joined(a.title, a.next, a.distance)});
  }
  return out;
}
const NEWS = {honk: 'Nav beacon scanned', codex: 'New in the Codex', data_sale: 'Data sold', arrival_valuable: 'Worth a survey', valuable_discovery: 'Worth mapping', first_discovery: 'First discovery', footfall_candidate: 'Nobody’s walked here', prospector_rich: 'A rich rock', prospector_core: 'A core',
  HeatWarning: 'Getting hot', HeatDamage: 'Heat damage', HullDamage: 'Hull hit', CockpitBreached: 'Canopy’s gone', UnderAttack: 'Under attack', SystemsShutdown: 'Systems down', SelfDestruct: 'Self destruct', Died: 'Ship lost', FighterDestroyed: 'Fighter lost', SRVDestroyed: 'SRV lost'};
// What a moment shows by itself, so it isn't told there as well.
const SHOWN = {rock: ['prospector_rich', 'prospector_core'], survey: ['valuable_discovery'], fight: ['HullDamage', 'UnderAttack']};
const about_ = {honk: (n) => known(n.value) ? plural(n.value, 'body', 'bodies') : '', data_sale: (n) => n.value ? cr(n.value) : '', HullDamage: (n, hull) => known(hull) ? `Hull ${num(hull)}%` : '', first_discovery: (n) => n.detail ? place(n.detail) : 'Its star'};
// "A 3" is a body and "B" a star; anything with a name of its own goes by it.
const place = (name) => /^[A-Z]{1,3}$/.test(name) ? `Star ${name}` : /^([A-Z]{1,4} )?\d/.test(name) ? `Body ${name}` : name;
// The journal's news, for the line. `kind` is what it's counted by: the same kind has to wait before it's told again.
export function news(notice, data) {
  const kind = notice?.kind === 'warning' ? notice.event : notice?.kind, words = NEWS[kind]; if (!words || SHOWN[data.moment?.key]?.includes(kind)) return null;
  const mood = {red: 'stop', orange: 'stop', green: 'go', yellow: 'act'}[notice.tone] || 'plain';
  return {kind, icon: mood === 'stop' ? 'alarm' : 'yes', mood, words, note: about_[kind] ? about_[kind](notice, data.moment?.ship?.hull) : place(String(notice.detail || ''))};
}
export {about, b, body, build, call, carrier, cr, craftFoot, dontBoard, dot, fuel, heard, inSystem, joined, listed, low, position, power, rhino, rock, rockForm, sale, services, speed, starWords, suitFoot, suitKind, titled, towards, trade, trek};
