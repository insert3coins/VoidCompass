// The Navigation HUD's page (redrawn 6.0.1), and every overlay's that's drawn the same way in a window of its own: the Survey,
// Station Information, Cargo and the rest (the overlay's id says which). The deck sends what's happening (overlays/hud.py) with the
// facts of the moment you're in (dashboard_hud_moments_mixin.py, dashboard_overlay_moments_mixin.py); says.js and own-says.js put
// them into words, hud.js draws them, scene.js plays the hologram. This joins them: the clock they count by, what cuts in, the
// theme and the size.
import {Hud, TALLEST} from './hud.js';
import {Tape} from './ticker.js';
import {dangers, news, say} from './says.js';
import {jumpReading, starFamily, starTint} from '../assets/holo/words.js';
import * as Ships from '../assets/holo/ships.js';

const params = new URLSearchParams(location.search), token = params.get('token') || '', overlay = params.get('overlay') || 'navigation';
const NAMES = {survey: 'Survey', expedition: 'Expedition', 'trade-route': 'Trade Route', 'colony-needs': 'Construction Needs', carrier: 'Carrier', powerplay: 'Powerplay', prospector: 'Prospector', station: 'Station Information', 'jump-info': 'Jump Info', 'planet-materials': 'Planet Materials', 'ground-target': 'Planet Waypoint', 'rig-tracker': 'Rig Tracker', 'contact-scope': 'Deep Space Contacts', gravity: 'Gravity Warning', cargo: 'Cargo', 'crew-orders': 'Crew Orders', 'galnet-ticker': 'GalNet', 'galaxy-minimap': 'Galaxy Minimap', 'stream-chat': 'Stream Chat', postcards: 'Postcards'};
const SURVEY = overlay === 'survey', OWN = overlay !== 'navigation', root = document.getElementById('hud'), hud = new Hud(root), still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (value, low, high, otherwise) => { const n = Number(value); return Number.isFinite(n) ? Math.max(low, Math.min(high, n)) : otherwise; };

if (NAMES[overlay]) { document.title = `Void Compass ${NAMES[overlay]}`; root.setAttribute('aria-label', NAMES[overlay]); }

// ---- The theme and the size -----------------------------------------------------------------------------------------
const THEME = {accent: '#00d1ff', orange: '#ff7a18', green: '#4ee59b', yellow: '#ffd166', red: '#ff6075', text: '#dce8ef', muted: '#85939d', dim: '#52616c', bg: '#070b10', panel: '#0d141c', border: '#243746', inset: '#0a1118'};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function themed(given = {}, moment = {}) {
  const style = document.documentElement.style, theme = {};
  for (const [name, plain] of Object.entries(THEME)) { theme[name] = /^#[0-9a-f]{6}$/i.test(String(given[name] || '')) ? given[name] : plain; style.setProperty(`--${name}`, theme[name]); }
  style.setProperty('--bg-rgb', rgb(theme.bg).join(' ')); style.setProperty('--glass', String(clamp(moment.glass, 0, 1, .7))); root.style.setProperty('--list', String(clamp(moment.list_scale, .7, 2, 1)));
  return theme;
}
// Laid out at a set width and zoomed to the window it was really given, so it always shows whole (hud_moments.SIZE_BOX and
// hud.HUD_LABEL_WIDTHS have the same widths). How tall that comes to goes back to the app, and the window follows.
// GalNet's Ticker is the other way round: as long as you've made it, and larger text only makes it taller.
const WIDE = {slim: 440, standard: 500, tall: 500, ticker: 860}, WIDER = {standard: 1, large: 540 / 500, larger: 580 / 500}, tape = overlay === 'galnet-ticker' ? new Tape(root.querySelector('.tape')) : null;
let zoom = 1;
const across = () => root.dataset.size === 'ticker' ? (Number(data?.window?.width) || WIDE.ticker) / clamp(data?.theme?.text_scale, .75, 2, 1) : WIDE[root.dataset.size] * (WIDER[root.dataset.labels] || 1);
function fit() { zoom = clamp(innerWidth / across(), .4, 3, 1) || 1; document.documentElement.style.setProperty('--text-scale', zoom.toFixed(4)); }
const designHeight = () => Math.ceil(hud.height - .01);

// ---- What's on the line ------------------------------------------------------------------------------------------------
// A danger holds it until it's over, a warning takes turns with what it says (its own first), and anything else has it for five seconds.
// News that's waited too long isn't news, the same kind waits its while to be told again, and the same thing isn't told twice
// in a system (a body is scanned again as it's mapped).
const TURN_MS = 5000, STALE_MS = 9000, line = {queue: [], had: new Set(), seq: undefined, told: new Map(), said: new Set(), system: ''};
function fresh(told, now) {
  const system = data.moment?.about?.system || '', sale = told.kind === 'data_sale', warning = told.mood === 'stop', text = `${told.words} ${told.note}`; if (line.system !== system) Object.assign(line, {system, said: new Set()});
  if (!sale && (now - (line.told.get(told.kind) ?? -Infinity) < (warning ? 10000 : 30000) || !warning && line.said.has(text))) return false;
  line.told.set(told.kind, now); line.said.add(text); return true;
}
function callNow(m, now) {
  const found = dangers(data), stays = found.find((one) => one.how === 'stays'), turns = found.filter((one) => one.how === 'turns'), once = found.filter((one) => one.how === 'once');
  // One that's over before its turn (repaired, refuelled) is dropped.
  line.queue = line.queue.filter((one) => !one.id || once.some((now_) => now_.id === one.id));
  for (const one of once) if (!line.had.has(one.id)) line.queue.push(one);
  line.had = new Set(once.map((one) => one.id));
  // The first snapshot's news has been and gone.
  const notice = data.state?.notice, seq = notice?.seq ?? null; if (line.seq === undefined) line.seq = seq; else if (seq !== null && seq !== line.seq) { line.seq = seq; const told = news(notice, data); if (told && fresh(told, now)) line.queue.push({...told, since: now}); }
  while (line.queue.length && (line.queue[0].until ? line.queue[0].until <= now : now - (line.queue[0].since ?? now) > STALE_MS)) line.queue.shift();
  if (line.queue.length > 4) line.queue.splice(1, line.queue.length - 4);
  const alarm = (one) => ({call: {...one, loud: one.mood === 'stop'}, alarm: one.mood === 'stop'});
  if (stays) return alarm(stays);
  if (line.queue.length) { line.queue[0].until ??= now + TURN_MS; return alarm(line.queue[0]); }
  const key = turns.map((one) => one.id).join(); if (key !== line.turns) Object.assign(line, {turns: key, since: now});
  const turn = turns[Math.floor((now - line.since) / TURN_MS) % (turns.length + 1)];
  return turn ? alarm(turn) : {call: m.call, alarm: false};
}
// What takes turns under the system's name, from the first whenever you're somewhere new.
const under = {key: '', since: 0};
function aboutNow(m, now) { const key = `${m.key}|${m.where}`; if (key !== under.key) Object.assign(under, {key, since: now}); return m.about[Math.floor((now - under.since) / TURN_MS) % (m.about.length || 1)] || null; }
// The power distributor, for a few seconds after you've changed it.
const PIPS_MS = 6000, pips = {was: undefined, until: 0};
function pipsNow(m, now) { const set = data.moment?.ship?.pips, key = set ? String(set) : null; if (pips.was !== undefined && pips.was !== null && key && key !== pips.was) pips.until = now + PIPS_MS; pips.was = key; return set && now < pips.until && !m.strips.some(([kind]) => kind === 'pips') ? {...m, foot: [{halves: set}]} : m; }

// ---- The hologram ----------------------------------------------------------------------------------------------------------
// Which scene a moment has (moments.js), what it adds to the moment's own readings, and `form`: what it's built again for.
const HURT = {'HEAT CRITICAL': 'heat', 'JET CONE DAMAGE': 'cone', 'SYSTEM REBOOT': 'reboot', 'AFMU REPAIR': 'repair'}, AIM = {'TARGET LOCK': 'ship', 'SYSTEM TARGET': 'star', 'SIGNAL TARGET': 'signal', 'SIGNAL LOCK': 'signal', 'SIGNAL DROP': 'signal'};
const PANEL = /PANEL$|^COMMS$/, share = (clock, now, from, to) => clock?.exact && clock[to] > clock[from] ? clamp((now - clock[from]) / (clock[to] - clock[from]), 0, 1, null) : null;
// Your ship as she is now: how fast, and whatever's different about it.
function flight(m, state, ship, now) {
  const label = String(state.label || ''), d = state.dynamics || {}, j = jumpReading(state.jump_clock, now), charging = /CHARGE/.test(label) && j?.kind === 'supercruise', threat = Number(/^SIGNAL THREAT (\d+)/.exec(label)?.[1]) || 0, pace = d.parked || ['foot', 'srv'].includes(ship.craft) ? 'still' : label === 'SCO OVERCHARGE' ? 'over' : ship.lit?.supercruise || /SUPERCRUISE|SC ASSIST|EVADED/.test(label) ? 'cruise' : 'space';
  const cooling = label === 'FSD COOLDOWN' || ship.cooling, data = {pace, alone: m.scene.alone || ['space', 'still'].includes(pace), craft: ship.craft === 'taxi' || label === 'TAXI' ? m.scene.ride || 'adder' : '', drift: Boolean(d.flight_assist_off), locked: label === 'MASS LOCK', hurt: HURT[label] || '', aim: AIM[label] || (threat ? 'signal' : ''), threat, cloud: label === 'PHENOMENA',
    gauge: cooling ? {cooling: true, share: share(state.cooldown_clock, now, 'start', 'ready')} : charging ? {share: j.fill === null ? null : j.fill / 100} : null};
  return {stage: 'cruise', data, form: [pace, data.alone, data.craft, data.drift, data.locked, data.hurt, data.aim, data.cloud, data.gauge ? cooling : ''].join()};
}
let staged = {stage: 'cruise', data: {pace: 'cruise', alone: true}, form: ''};
export function stageOf(m, state = {}, moment = {}, now = Date.now()) {
  // A panel over the view changes nothing: where you are says what's on.
  const said = String(state.label || 'FLIGHT').toUpperCase(), label = PANEL.test(said) ? '' : said, d = state.dynamics || {}, ship = moment.ship || {}, held = moment.mode === 'manual', place = d.dock_place || 'orbital', as = (stage, data = {}) => ({stage, data, form: JSON.stringify(data)}), craft = ['nomad', 'fighter'].includes(ship.craft) ? ship.craft : '';
  if (HURT[label] && !held && ['cruise', 'waiting', 'world', 'fight', 'arrival', 'docking', 'hangar', 'landed', 'survey', 'rock'].includes(m.key)) return flight(m, {...state, label}, ship, now);
  if (m.scene.stage && label !== 'PHENOMENA') return {stage: m.scene.stage, data: {}, form: ''};
  const fly = () => flight(m, {...state, label}, ship, now), flying = () => /MULTICREW|CREW RETURN/.test(label) ? as('port') : /^(GALAXY )?MAP$/.test(label) ? {stage: 'trek', data: {whole: true, here: moment.about?.at}, form: ''} : fly();
  const high = /ORBITAL/.test(label) || !/SURFACE|NOMAD/.test(label) && !(m.scene.altitude < 30000);
  return ({
    cruise: flying, waiting: flying,
    survey: fly,
    world: () => label === 'GLIDE' ? as('glide') : as('descent', {high, hold: label === 'SURFACE HOLD', craft}), landed: () => as('landed', {craft}),
    foot: () => !m.scene.riding ? as('port', {suit: m.scene.suit}) : ship.craft === 'srv' ? as('rhino', {vehicle: m.scene.riding.type}) : as('landed', {craft}), port: () => as('port', {suit: m.scene.suit}), docking: () => as('docking', {place: m.scene.place, model: m.scene.model}), hangar: () => as('hangar', {inside: place === 'orbital', ground: place === 'surface'}),
    rhino: () => as('rhino', {vehicle: m.scene.vehicle}), rock: () => as(m.scene.none ? 'field' : 'rock'), fight: () => label.startsWith('SIGNAL THREAT') && !m.scene.target ? fly() : as('fight', {craft}), carrier: () => as('carrier', {inside: m.scene.inside, arrived: m.scene.arrived}),
  }[m.key] || (() => as(m.key)))();
}
let scene = null, models = null, waited = {name: '', since: 0}, again = 0;
// A hull that's still on its way is waited for a moment, so a stand-in never flashes up first.
function hullsIn(names, now) {
  const late = names.filter((name) => name && !Ships.ship(name) && Ships.coming(name)).join();
  if (late !== waited.name) waited = {name: late, since: now};
  return !late || now - waited.since > 1500;
}
const OURS = new Set(['nomad', 'fighter', 'rhino', 'scarab', 'scorpion']);   // drawn by craft-models.js, not from a ship's file
const modeOf = () => ['still', 'off'].includes(data?.effects?.scene) ? data.effects.scene : 'full';
function play(m, theme, now) {
  if (!scene) return;
  const state = data.state || {}, d = state.dynamics || {}, ship = data.moment?.ship || {}, yours = String(ship.symbol || state.vehicle?.ship_symbol || '').toLowerCase(), target = m.key === 'fight' ? String(m.scene.target || '').toLowerCase() : '', visible = data.window?.visible !== false;
  const {stage, data: more, form} = staged = stageOf(m, state, data.moment, now), ride = more.craft && !OURS.has(more.craft) ? more.craft : '';
  if (visible && modeOf() !== 'off') { models?.shipAhead(yours); models?.lifeAhead(m.soon || []); if (!hullsIn([yours, target, ride], now)) { clearTimeout(again); again = setTimeout(draw, 90); return; } }
  const tone = {hud: theme.orange, accent: theme.accent, yellow: theme.yellow, red: theme.red, green: theme.green}[m.tone] || theme.orange, next = data.next_star?.star_class || '', sun = m.scene.target && m.key !== 'fight' ? m.scene.target : next;
  scene.update({
    stage, shipKey: yours, targetShipKey: target, dynamics: d, energy: data.effects?.energy, reduced: hud.calm, mode: modeOf(), visible, eventSequence: state.event_sequence, eventKind: state.event_kind, palette: {...theme, hud: theme.orange, state: tone}, textScale: zoom,
    targetTone: sun ? starTint(sun) : '', targetFamily: starFamily(sun),
    // What the scene shows; it's built again when the ship, her guns or whatever `form` stands for is another.
    data: {guns: ship.weapons, gear: d.landing_gear, armed: d.hardpoints_deployed, ...m.scene, ...more}, form: [form, m.scene.form ?? '', (ship.weapons || []).map((gun) => gun.slot + gun.kind).join(), Boolean(Ships.ship(yours)), target && Boolean(Ships.ship(target)), ride && Boolean(Ships.ship(ride))].join('|'),
  });
}
const named = (drawn) => hud.labels(['slim', 'ticker'].includes(root.dataset.size) ? [] : drawn.labels(), across());

// ---- One moment, drawn -----------------------------------------------------------------------------------------------------------
// As each snapshot comes, and by itself in between: ten times a second while something's counting down, else once.
let data = null, theme = THEME, shown = null, ticking = 0, rail = null, worn = '', contact = Date.now();
const counting = () => { const s = data.state || {}, clocks = ['jump_clock', 'cooldown_clock', 'carrier_clock']; return jumpReading(s.jump_clock, Date.now()) ? 100 : clocks.some((name) => s[name]) || data.moment?.facts?.rhino?.rigs?.length ? 250 : 1000; };
// Whatever a reading turns out to be, the HUD still says where you are.
let fault = '';
function said(now) {
  try { return say(data, now); } catch (error) {
    if (fault !== String(error)) { fault = String(error); console.warn('Navigation HUD: this moment couldn’t be put into words:', data.moment?.key, error); }
    return say({...data, moment: {...data.moment, key: 'waiting', facts: {}, about: {}, ship: {}}}, now);
  }
}
// On the Ticker the relay goes by the story you're reading as it passes, not the one the deck would have up.
function passing(m) {
  if (!tape || root.dataset.size !== 'ticker') return m;
  tape.show(m.tape, {calm: hud.calm, zoom, visible: data.window?.visible !== false, words: m.tape ? '' : m.call.words});
  const at = tape.reading(), story = at && m.tape?.stories[at.index]; return story ? {...m, tone: story.fresh ? 'warm' : 'accent', scene: {...m.scene, on: at.index, fresh: story.fresh}} : m;
}
function draw() {
  clearTimeout(ticking); if (!data) return;
  const now = Date.now(), m = passing(pipsNow(said(now), now));
  // At Slim the line has to say how far as well: there's nowhere else for it.
  const {call: said_, alarm} = callNow(m, now), call = said_.brief && root.dataset.size === 'slim' ? {...said_, note: said_.brief} : said_, lost = now - contact > 15000;
  hud.show(m, {call: lost ? {icon: 'no', mood: 'stop', words: 'No word from the app', note: 'These readings are old'} : call, alarm, about: aboutNow(m, now)}); shown = m;
  play(m, theme, now);
  if (data.window?.visible !== false) ticking = setTimeout(draw, counting());
}
function render(snapshot) {
  if (!snapshot || snapshot.schema !== 1) return;
  data = snapshot; const moment = data.moment || {}, type = data.theme?.type || {}, mark = (name, value) => { if (root.dataset[name] !== value) root.dataset[name] = value; };
  // The window's own opacity is the app's to set (Windows fades it whole).
  document.body.style.removeProperty('opacity'); theme = themed(data.theme, moment); hud.calm = Boolean(data.effects?.reduced_motion || still.matches);
  // Compact is Slim's one row, with its list under it.
  const compact = data.size === 'compact'; mark('size', compact ? 'slim' : WIDE[data.size] ? data.size : 'standard'); mark('compact', String(compact)); mark('face', ['clear', 'terminal'].includes(type.face) ? type.face : 'cockpit'); mark('labels', ['large', 'larger'].includes(type.labels) ? type.labels : 'standard'); mark('holo', modeOf()); mark('held', String(moment.mode === 'manual'));
  for (const [name, on] of [['bright-labels', type.bright], ['reduced-motion', hud.calm], ['dormant', data.window?.visible === false]]) root.classList.toggle(name, Boolean(on));
  Object.assign(hud, {tall: compact || root.dataset.size === 'tall', listScale: clamp(moment.list_scale, .7, 2, 1), rowsGrow: {large: 4, larger: 8}[root.dataset.labels] || 0, most: Math.max(344, Number(snapshot.window?.most) || TALLEST)});
  fit(); hud.zoom = zoom; wear();
  const turned = data.rail ?? 0; if (rail !== null && turned !== rail && moment.pages) hud.rail({on: moment.page, auto: moment.auto, pages: moment.pages, held: moment.mode === 'manual'}); rail = turned;
  draw(); if (data.window?.visible !== false) wake(); else sleep();
}
// Words are measured in the letters they're drawn in, and those change with a skin, a typeface or a font arriving.
function wear(force = false) { const style = getComputedStyle(root), faces = `${style.getPropertyValue('--face')}|${style.getPropertyValue('--display')}|${root.dataset.size}|${root.dataset.labels}|${root.dataset.holo}`; if (!force && faces === worn) return false; worn = faces; hud.measure(); tape?.forget(); return true; }

// The words come up at once; the hologram follows as soon as Three.js has loaded. The HUD's is loaded from the start. Every other
// overlay's waits till there's something to show in it, and is let go again once it's been away a while: most never come up in a
// flight, and between them they'd weigh more than everything else.
const REST_MS = Number(window.__restMs) || 240000, AGAIN_MS = 60000; let loading = false, resting = 0, missed = -Infinity;
function wake() {
  clearTimeout(resting); resting = 0; if (scene || loading || modeOf() === 'off' || performance.now() - missed < AGAIN_MS) return; loading = true;
  Promise.all([import('./scene.js'), import('./moments.js')]).then(([{NavigationScene}, made]) => {
    models = made; scene = new NavigationScene({deck: document.getElementById('deck-canvas')}); window.navigationScene = scene; scene.drawn = named; if (missed > 0) document.querySelector('.no-scene')?.remove(); draw();
    // What the trip needs next, built while nothing's happening; nothing with the hologram switched off.
    if (!OWN || SURVEY) setTimeout(() => { if (scene && data && modeOf() !== 'off') made.tripAhead(scene.surface, {...theme, hud: theme.orange, state: theme.accent}, SURVEY); }, 4000);
  }).catch((error) => {
    missed = performance.now(); console.warn('Navigation HUD scene module could not load:', error); if (document.querySelector('.no-scene')) return;
    const notice = document.createElement('span'); notice.className = 'no-scene'; notice.setAttribute('role', 'status'); notice.textContent = 'The hologram couldn’t load'; document.querySelector('.stage').append(notice);
  }).finally(() => { loading = false; });
}
function sleep() {
  if (!OWN || resting || !scene) return;
  resting = setTimeout(() => { resting = 0; if (!scene || data?.window?.visible !== false) return; scene.dispose(); scene = window.navigationScene = null; models.forget(); const canvas = document.getElementById('deck-canvas'); canvas.replaceWith(canvas.cloneNode()); }, REST_MS);
}
if (!OWN) wake();

let delivery = null;
if (token) delivery = window.VoidCompassOverlay.startPolling({token, overlay, contentHeight: designHeight, interval: 250, render, onContact() { contact = Date.now(); }});
addEventListener('resize', () => { fit(); hud.zoom = zoom; hud.grow(); if (tape) draw(); });
addEventListener('beforeunload', () => { delivery?.stop(); clearTimeout(ticking); clearTimeout(again); scene?.dispose(); });
still.addEventListener('change', () => data && render(data));
const faced = () => { if (data) { wear(true); draw(); } }; document.fonts?.addEventListener?.('loadingdone', faced); document.fonts?.ready.then(faced);
// For the tests and the live debugger: what's on it now.
window.navigationHud = {render, draw, stageOf, get height() { return designHeight(); }, get data() { return data; }, get moment() { return shown; }, get stage() { return staged; }, get zoom() { return zoom; }, tape};
