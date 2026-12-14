const params = new URLSearchParams(location.search);
const token = params.get('token') || '';
const overlay = params.get('overlay') || 'navigation';
const api = (path) => `${path}?token=${encodeURIComponent(token)}&overlay=${encodeURIComponent(overlay)}`;
const $ = (id) => document.getElementById(id);

const dom = Object.fromEntries([
  'hud', 'notice', 'state-tag', 'state-label', 'event-notice',
  'instrument', 'instrument-fill', 'instrument-marker', 'instrument-readout', 'pad-finder',
  'lamps', 'fuel-gauge', 'fuel-cells', 'metric-fuel',
  'vehicle-display', 'vehicle-image', 'vehicle-type', 'vehicle-name', 'vehicle-pips',
  'region-label', 'system-clock', 'current-system', 'current-star-orb', 'current-star-label',
  'route-block', 'route-title', 'route-target', 'route-target-label', 'route-star-orb', 'route-next', 'route-distance', 'route-progress',
  'route-pips', 'route-origin', 'route-destination', 'survey-block', 'survey-title',
  'route-star', 'route-feedback', 'route-fuel',
  'survey-title-text', 'survey-state', 'survey-mode', 'survey-remaining',
  'survey-count', 'survey-percent', 'survey-progress-marker',
  'survey-rail', 'survey-progress-fill', 'survey-acquisition', 'survey-signals',
  'survey-signal-bio', 'survey-signal-geo', 'survey-signal-mining', 'survey-signal-valuable', 'survey-signal-sites',
  'context-label', 'secondary-label', 'traffic-label', 'link-state',
  'page-panel', 'page-title', 'page-mode', 'page-tabs', 'page-body', 'page-alert',
].map((id) => [id, $(id)]));

let snapshot = null;
let arrivalTimer = null;
let lastStateSignature = '';
let stateChangeTimer = null;
let vehicleImageTransition = null;
let lastServerContact = Date.now();
let lastRevision = -1;
let pageReady = false;
let healthPollActive = false;
let lastRouteSignature = '';
let routeMemory = null;
let routeFeedbackTimer = null;
let routeNoticeTimer = null;
let lastLampSignature = '';
let lastNoticeSequence = null;
let eventNoticeTimer = null;
let eventPlacementSignature = '';
const osMotionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
// Each state's hologram: the deck scene and the ship's aura (scene.js).
let scene = null;
// Keep the journal plate live while its WebGL module loads. There is one
// scene renderer; a failure is shown explicitly rather than drawing 2D art.
import('./scene.js').then(() => {
  scene = new window.NavigationScene({deck: $('deck-canvas'), bay: $('bay-canvas')});
  window.navigationScene = scene;
  if (snapshot) render(snapshot);
}).catch((error) => {
  const notice = document.createElement('span');
  notice.className = 'scene-render-error'; notice.setAttribute('role', 'status');
  notice.textContent = '3D SCENE UNAVAILABLE';
  $('deck-canvas').parentElement.append(notice);
  console.warn('Navigation HUD scene module could not load:', error);
});

function routeFeedback(message) {
  clearTimeout(routeFeedbackTimer);
  clearTimeout(routeNoticeTimer);
  dom['route-feedback'].textContent = message;
  briefHighlight(dom['route-feedback'], 'system-arrival');
  const routeBlock = dom['route-block'];
  routeBlock.classList.remove('route-notice');
  routeBlock.dataset.notice = message.startsWith('ARRIVED') ? 'arrived'
    : message === 'ROUTE CLEARED' ? 'cleared' : 'updated';
  if (!dom.hud.classList.contains('reduced-motion')) {
    void routeBlock.offsetWidth;
    routeBlock.classList.add('route-notice');
    routeNoticeTimer = setTimeout(() => routeBlock.classList.remove('route-notice'), 900);
  }
  routeFeedbackTimer = setTimeout(() => {
    dom['route-feedback'].textContent = '';
    routeFeedbackTimer = null;
  }, 4500);
}
let lastSurveyProgress = null;
let lastSurveySignature = '';
// The line under the system name takes turns: the region, then who
// discovered the system and when, then when EDSM last updated it.
const LOCATION_LINE_MS = 6000;
let locationLines = [];
let locationLineIndex = 0;
let locationLineKey = '';
let locationLineTimer = 0;

function colour(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback;
}

function setTheme(theme = {}) {
  const root = document.documentElement.style;
  const values = {
    accent: colour(theme.accent, '#00d1ff'), orange: colour(theme.orange, '#ff7a18'),
    green: colour(theme.green, '#4ee59b'), yellow: colour(theme.yellow, '#ffd166'),
    red: colour(theme.red, '#ff6075'), text: colour(theme.text, '#dce8ef'),
    muted: colour(theme.muted, '#85939d'), dim: colour(theme.dim, '#52616c'),
    bg: colour(theme.bg, '#070b10'), panel: colour(theme.panel, '#0d141c'),
    border: colour(theme.border, '#243746'), inset: colour(theme.inset, '#0a1118'),
  };
  for (const [key, value] of Object.entries(values)) root.setProperty(`--${key}`, value);
  requestedScale = Math.max(.75, Math.min(2, Number(theme.text_scale || 1)));
  fitToWindow();
  return values;
}

// The instrument is drawn at a fixed design size and zoomed to fill its
// window. Python sizes the window as design x text size, so normally the zoom
// IS the text size; but some PCs draw pages larger than the window was sized
// for (Windows' text-size setting, mixed monitor scaling), which clipped the
// HUD's lower and right parts. Fitting to the window actually given means the
// whole instrument always shows, at whatever size the window really is.
const DESIGN_SIZE = {standard: [500, 350], expanded: [620, 366]};
// Larger small text widens the plate (Python sizes the window to match).
const LABEL_WIDTH = {standard: 500, large: 540, larger: 580};
let requestedScale = 1;
let fittedScale = 1;

// Since 5.5.17 the HUD sizes itself: it fits the window's width, and tells
// the app how tall it is (a page, larger small text), so the window follows
// (overlayfix.md). The design height is only its least.
function fitToWindow() {
  const layout = dom.hud?.classList.contains('expanded') ? 'expanded' : 'standard';
  const labelWidth = LABEL_WIDTH[dom.hud?.dataset.labels] || LABEL_WIDTH.standard;
  const width = DESIGN_SIZE[layout][0] * labelWidth / LABEL_WIDTH.standard;
  const fit = innerWidth > 0 ? innerWidth / width : requestedScale;
  fittedScale = Math.max(.4, Math.min(3, Number.isFinite(fit) ? fit : requestedScale));
  document.documentElement.style.setProperty('--text-scale', fittedScale.toFixed(4));
  return fittedScale;
}

// Frontier supplies a class for the arrival star, not an image or a complete
// inventory of every star in the system. Keep unknown classes visually neutral.
function starFamily(value) {
  const code = String(value || '').trim().toUpperCase();
  if (!code) return 'unknown';
  if (['H', 'BH', 'SUPERMASSIVEBLACKHOLE'].includes(code)) return 'blackhole';
  if (['N', 'NS'].includes(code)) return 'neutron';
  if (code.startsWith('D')) return 'dwarf';
  if (code === 'TTS') return 'tauri';
  if (code === 'AEBE') return 'a';
  if (code.startsWith('W')) return 'wolf';
  if (code.startsWith('C')) return 'carbon';
  if (code.startsWith('S')) return 'm';
  if (code === 'X') return 'exotic';
  const primary = code[0].toLowerCase();
  return 'obafgkmlty'.includes(primary) ? primary : 'unknown';
}

function renderStarOrb(element, starClass) {
  const family = starFamily(starClass);
  const className = `star-orb star-${family}`;
  const title = starClass ? `Arrival star class ${starClass}` : 'Arrival star class unknown';
  if (element.className !== className) element.className = className;
  if (element.title !== title) element.title = title;
}

// ---------------------------------------------------------------------------
// Status plate. Elite's cockpit reports state with a few notice styles and the
// ship's own indicator lamps. Each state also projects its own scene into the
// deck (scene.js); the measured instrument along the deck's foot and its
// readout draw only journal-backed values.
// ---------------------------------------------------------------------------

const DISPLAY_LABELS = {
  FLIGHT: 'NORMAL SPACE',
  ONFOOT: 'ON FOOT',
  'MASS LOCK': 'MASS LOCKED',
  'FSD CHARGE': 'FSD CHARGING',
  'HYPER CHARGE': 'JUMP CHARGING',
  'SC ASSIST': 'SUPERCRUISE ASSIST',
  'ORBITAL APPROACH': 'ORBITAL CRUISE',
  'DOCK REQUEST': 'DOCKING REQUESTED',
  'DOCK CLEARED': 'DOCKING GRANTED',
  'DOCK DENIED': 'DOCKING DENIED',
  'DOCK CANCELLED': 'DOCKING CANCELLED',
  'DOCK TIMEOUT': 'DOCKING TIMED OUT',
  'DOCK ASSIST': 'DOCKING COMPUTER',
  HANDBRAKE: 'HANDBRAKE ON',
};

// On foot, the label says where (5.5.17).
const FOOT_LABELS = {concourse: 'CONCOURSE', hangar: 'HANGAR', carrier: 'CARRIER DECK'};

function displayLabel(label, dynamics = {}) {
  const text = String(label || 'FLIGHT').toUpperCase();
  const pad = /^PAD (\d+) CLEARED$/.exec(text);
  if (pad) return `DOCKING GRANTED · PAD ${pad[1]}`;
  if (text === 'ONFOOT' && FOOT_LABELS[dynamics.foot_place]) return FOOT_LABELS[dynamics.foot_place];
  return DISPLAY_LABELS[text] || text;
}

const SURFACE_MOTIONS = new Set(['surface_vehicle', 'srv_handbrake', 'srv_turret', 'srv_drive_assist']);

function stateTag(state = {}) {
  const category = String(state.category || 'flight');
  const motion = String(state.motion || 'flight');
  const label = String(state.label || '').toUpperCase();
  if (category === 'drive') return motion.startsWith('carrier_') ? 'CARRIER' : 'FSD';
  if (category === 'vehicle') {
    if (SURFACE_MOTIONS.has(motion)) return 'SRV';
    if (motion === 'fighter') return 'FIGHTER';
    if (motion === 'on_foot' || motion === 'carrier_deck') return 'SUIT';
    if (label === 'TAXI') return 'PASSENGER';
    if (label === 'MULTICREW') return 'CREW';
    return 'VEHICLE';
  }
  if (category === 'scan') return motion === 'map' ? 'MAP' : motion === 'target_lock' ? 'TARGET' : 'SENSORS';
  return ({
    restrict: 'CAUTION', alert: 'WARNING', planet: 'PLANETARY',
    dock: 'DOCKING', panel: 'COCKPIT',
  })[category] || 'SHIP';
}

function finite(value) {
  return value != null && value !== '' && Number.isFinite(Number(value));
}

// Timed rails (5.6.9): the jump, measured from the commander's own jumps (from
// the charge to the arrival); the FSD cooldown, learned the same way; and a
// carrier's departure, from the journal. Times are epoch ms.
// 5.9.1: the count is the game's own: StartJump begins it, the numbers run to
// the clock's engage, and the ship leaves at its jump a second later.
const JUMP_MOTIONS = new Set(['fsd_charge', 'jump', 'supercruise']);
const COOLDOWN_MOTIONS = new Set(['fsd_cooldown']);
const CARRIER_MOTIONS = new Set(['carrier_preparing', 'carrier_lockdown', 'carrier_transit']);
const COUNT_FROM = 4;
const CARRIER_LOCKDOWN_S = 200;

function clockOf(state, field, motions) {
  const clock = state[field];
  return clock && typeof clock === 'object' && motions.has(String(state.motion || '')) ? clock : null;
}
const jumpClockOf = (state = {}) => clockOf(state, 'jump_clock', JUMP_MOTIONS);
const cooldownClockOf = (state = {}) => clockOf(state, 'cooldown_clock', COOLDOWN_MOTIONS);
const carrierClockOf = (state = {}) => clockOf(state, 'carrier_clock', CARRIER_MOTIONS);

// The pad you were cleared to, in the hangar and walking that station.
function landingPadOf(state = {}) {
  const dynamics = state.dynamics || {}, pad = Number(dynamics.landing_pad) || 0;
  const motion = String(state.motion || '');
  const aboard = motion === 'docked' || (motion === 'on_foot' && ['hangar', 'concourse', 'carrier'].includes(dynamics.foot_place));
  return pad > 0 && aboard ? pad : 0;
}

// 5.8.6: the pad you've been cleared to, from clearance until you're down,
// in the ship portrait's place: the station's plan with it lit, or at a surface
// station a live plot of the pads known there around you (the planet compass
// is left to your own targets).
function padGuideOf(state = {}) {
  const guide = (state.dynamics || {}).pad_guide;
  return guide && Number(guide.pad) > 0 && !['docked', 'on_foot', 'srv'].includes(String(state.motion || '')) ? guide : null;
}

function instrumentFor(state = {}) {
  const category = String(state.category || 'flight');
  const motion = String(state.motion || 'flight');
  const dynamics = state.dynamics || {};
  if (jumpClockOf(state)) return {kind: 'jump'};
  if (cooldownClockOf(state)) return {kind: 'cooldown'};
  if (carrierClockOf(state)) return {kind: 'carrier'};
  if (landingPadOf(state)) return {kind: 'pad'};
  if (category === 'drive') return {kind: 'flow'};
  if (category === 'alert') return {kind: 'alert'};
  if (category === 'restrict') return {kind: 'lock'};
  if (category === 'planet' && finite(dynamics.altitude_m) && Number(dynamics.altitude_m) >= 0) {
    return {kind: 'altimeter'};
  }
  if (motion === 'scanner' && String(state.label || '').toUpperCase() === 'FSS') return {kind: 'scan'};
  return {kind: 'idle'};
}

// 10 m to 200 km on a log scale: the whole descent from orbital cruise to the
// pad reads on one bar, and the last few hundred metres still move visibly.
function altimeterPosition(altitude) {
  const metres = Math.max(10, Number(altitude) || 0);
  return Math.max(0, Math.min(1, Math.log10(metres / 10) / Math.log10(20000)));
}

function formatAltitude(altitude) {
  const metres = Math.max(0, Number(altitude) || 0);
  if (metres >= 100000) return `${Math.round(metres / 1000)} KM`;
  if (metres >= 1000) return `${(metres / 1000).toFixed(1)} KM`;
  return `${Math.round(metres)} M`;
}

function instrumentReadout(state, instrument) {
  const dynamics = state.dynamics || {};
  if (instrument.kind === 'pad') return `PAD ${String(landingPadOf(state)).padStart(2, '0')}`;
  if (instrument.kind === 'flow') {
    if (dynamics.neutron_boost) {
      const boost = Number(dynamics.neutron_boost_value) || 0;
      return boost > 0 ? `SUPERCHARGED ×${boost.toFixed(1)}` : 'FSD SUPERCHARGED';
    }
    if (dynamics.fsd_injection) {
      const amount = Math.round(Number(dynamics.fsd_injection_percent) || 0);
      return amount > 0 ? `INJECTION +${amount}%` : 'FSD INJECTION';
    }
    return '';
  }
  if (instrument.kind === 'altimeter') {
    const parts = [`ALT ${formatAltitude(dynamics.altitude_m)}`];
    const vertical = Number(dynamics.vertical_mps) || 0;
    if (vertical > 1) parts.push(`▼ ${Math.round(vertical)} M/S`);
    else if (vertical < -1) parts.push(`▲ ${Math.round(-vertical)} M/S`);
    const gravity = Number(dynamics.gravity_g) || 0;
    if (gravity > 0) parts.push(`${gravity.toFixed(2)} G`);
    return parts.join('  ');
  }
  if (instrument.kind === 'scan') return `${Math.round(Math.max(0, Math.min(1, Number(dynamics.scan_percent) || 0)) * 100)}%`;
  if (state.category === 'planet') {
    const gravity = Number(dynamics.gravity_g) || 0;
    return gravity > 0 ? `${gravity.toFixed(2)} G` : '';
  }
  return '';
}

// A timed rail fills across its span on one CSS transition, and its readout
// is re-read on a timer, each counted number popping in as GRAVITAS's
// countdown does. Unmeasured, nothing is counted and the rail only breathes.
const timedRail = {key: '', timer: 0, span: null, read: null};

function jumpSpan(clock) {
  if (clock.jumped) return clock.jump != null && clock.arrive > clock.jump ? [clock.jump, clock.arrive] : null;
  const from = clock.press ?? clock.start ?? clock.count;
  return from != null && clock.exact && clock.jump > from ? [from, clock.jump] : null;
}

function jumpReading(clock, now) {
  const leaving = clock.kind === 'supercruise' ? 'SUPERCRUISE' : 'WITCH SPACE';
  if (clock.jumped) return {text: leaving};
  if (!clock.exact || clock.jump == null) return {text: 'FSD CHARGING'};
  if (now >= clock.jump) return {text: leaving};
  const left = ((clock.engage ?? clock.jump) - now) / 1000;
  if (left > COUNT_FROM) return {text: 'FSD CHARGING', wait: (left - COUNT_FROM) * 1000};
  if (left <= 0) return {text: 'ENGAGE', wait: clock.jump - now};
  const count = Math.ceil(left);
  return {text: `${clock.kind === 'supercruise' ? 'SUPERCRUISE' : 'JUMP'} IN ${count}`, count, wait: (left - (count - 1)) * 1000};
}

function cooldownReading(clock, now) {
  if (!clock.exact || clock.ready == null) return {text: 'FSD COOLDOWN'};
  const left = (clock.ready - now) / 1000;
  if (left <= 0) return {text: 'FSD READY'};
  const seconds = Math.ceil(left);
  return {text: `FSD READY IN ${seconds}`, wait: (left - (seconds - 1)) * 1000};
}

function minutes(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function carrierReading(clock, now) {
  const left = (clock.departure - now) / 1000;
  if (left <= 0) return {text: 'CARRIER TRANSIT'};
  const seconds = Math.ceil(left), wait = (left - (seconds - 1)) * 1000;
  return {text: `${left > CARRIER_LOCKDOWN_S ? 'JUMP IN' : 'LOCKDOWN'} ${minutes(seconds)}`, wait, count: seconds <= 10 ? seconds : 0};
}

function timedRailFor(state, kind) {
  if (kind === 'jump') {
    const clock = jumpClockOf(state);
    return {key: ['jump', clock.kind, clock.press, clock.start, clock.count, clock.engage, clock.jump, clock.jumped, clock.arrive, clock.exact].join('|'),
      span: jumpSpan(clock), read: (now) => jumpReading(clock, now)};
  }
  if (kind === 'cooldown') {
    const clock = cooldownClockOf(state);
    return {key: ['cooldown', clock.start, clock.ready, clock.exact].join('|'),
      span: clock.exact && clock.ready > clock.start ? [clock.start, clock.ready] : null, read: (now) => cooldownReading(clock, now)};
  }
  const clock = carrierClockOf(state);
  const span = clock.requested != null && clock.departure > Date.now() ? [clock.requested, clock.departure] : null;
  return {key: ['carrier', clock.requested, clock.departure].join('|'), span, read: (now) => carrierReading(clock, now)};
}

function stopTimedRail() {
  clearTimeout(timedRail.timer);
  timedRail.timer = 0;
  if (!timedRail.key) return;
  Object.assign(timedRail, {key: '', span: null, read: null});
  dom['instrument-fill'].style.transition = '';
  dom.instrument.classList.remove('unmeasured', 'counting');
  dom['instrument-readout'].classList.remove('count-pop');
}

// Reduced motion stops transitions, so the fill steps once a second instead.
function steadyRail() {
  return dom.hud.classList.contains('reduced-motion') || osMotionPreference.matches;
}

function railFill(span, now) {
  const [from, to] = span;
  return `scaleX(${Math.max(0, Math.min(1, (now - from) / (to - from))).toFixed(4)})`;
}

function renderTimedRail({key, span, read}) {
  const fill = dom['instrument-fill'];
  dom['instrument-marker'].hidden = true;
  dom.instrument.classList.toggle('unmeasured', !span);
  Object.assign(timedRail, {span, read});
  if (key !== timedRail.key) {
    timedRail.key = key;
    const now = Date.now();
    fill.style.transition = 'none';
    fill.style.transform = span ? railFill(span, now) : 'scaleX(1)';
    if (span && !steadyRail()) {
      void fill.offsetWidth;
      fill.style.transition = `transform ${Math.max(0, span[1] - now)}ms linear`;
      fill.style.transform = 'scaleX(1)';
    }
  }
  tickTimedRail();
}

function tickTimedRail() {
  clearTimeout(timedRail.timer);
  timedRail.timer = 0;
  const {span, read} = timedRail;
  if (!read) return;
  const now = Date.now(), readout = dom['instrument-readout'], steady = span && steadyRail();
  if (steady) dom['instrument-fill'].style.transform = railFill(span, now);
  let {text, wait = 0, count = 0} = read(now);
  dom.instrument.classList.toggle('counting', count > 0);
  if (readout.textContent !== text) {
    readout.textContent = text;
    readout.classList.remove('count-pop');
    if (count) {
      void readout.offsetWidth;
      readout.classList.add('count-pop');
    }
  }
  if (steady && now < span[1]) wait = wait > 0 ? Math.min(wait, 1000) : 1000;
  if (wait > 0) timedRail.timer = setTimeout(tickTimedRail, wait + 5);
}

function renderInstrument(state) {
  const instrument = instrumentFor(state);
  const host = dom.instrument;
  const dynamics = state.dynamics || {};
  host.dataset.instrument = instrument.kind;
  if (['jump', 'cooldown', 'carrier'].includes(instrument.kind)) {
    delete host.dataset.vertical;
    host.classList.remove('supercharged');
    renderTimedRail(timedRailFor(state, instrument.kind));
    host.classList.add('live');
    return instrument;
  }
  stopTimedRail();
  host.classList.toggle('supercharged', instrument.kind === 'flow'
    && Boolean(dynamics.neutron_boost || dynamics.fsd_injection));
  let fill = 0;
  let marker = null;
  if (instrument.kind === 'altimeter') {
    marker = altimeterPosition(dynamics.altitude_m);
    fill = marker;
    const vertical = Number(dynamics.vertical_mps) || 0;
    host.dataset.vertical = vertical > 1 ? 'down' : vertical < -1 ? 'up' : 'hold';
  } else {
    delete host.dataset.vertical;
  }
  if (instrument.kind === 'scan') {
    fill = Math.max(0, Math.min(1, Number(dynamics.scan_percent) || 0));
    marker = fill;
  }
  dom['instrument-fill'].style.transform = `scaleX(${fill})`;
  dom['instrument-marker'].hidden = marker == null;
  if (marker != null) dom['instrument-marker'].style.left = `${(marker * 100).toFixed(2)}%`;
  const readout = instrumentReadout(state, instrument);
  dom['instrument-readout'].textContent = readout;
  // Something measured to show (Hologram Off folds the viewport otherwise).
  host.classList.toggle('live', Boolean(readout) || ['altimeter', 'scan'].includes(instrument.kind));
  return instrument;
}

let padFinderMarkup = '';
function renderPadFinder(guide) {
  const markup = guide ? (window.VoidPadMap?.svg(guide.map, 'pad-finder-map') || '') : '';
  const slot = dom['pad-finder'];
  slot.hidden = !markup;
  if (markup !== padFinderMarkup) {
    padFinderMarkup = markup;
    slot.innerHTML = markup;
  }
  return Boolean(markup);
}

// "PAD 04" over where it is ("320 M AHEAD-LEFT"); a station's place splits at
// its first break: "PAD 23 · AT THE BACK" over "UP ON YOUR LEFT".
function padCaption(guide) {
  const words = String(guide.words || '').replace(/\s*\(.*\)\s*$/, '').toUpperCase();
  const pad = `PAD ${String(guide.pad).padStart(2, '0')}`;
  const split = words.match(/^(.+?)(?: · |, )(.+)$/);
  return split ? {type: `${pad} · ${split[1]}`, name: split[2]} : {type: pad, name: words};
}

// The ship's systems as an annunciator strip: one icon per system, always in
// the same place, lit only while engaged. Warnings lead the row as words,
// unless the state notice already says it (HEAT CRITICAL shown as HEAT).
const LAMP_ICONS = {
  analysis: 'M2.5 7a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M10.3 10.3L14 14',
  combat: 'M8 1v4M8 11v4M1 8h4M11 8h4M5 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  hardpoints: 'M2.5 13h11M4.5 13V9h7v4M6.5 9V2.5M9.5 9V2.5',
  gear: 'M8 2v6M4 8h8M5 8v3M11 8v3M3.4 12.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0M9.4 12.5a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0',
  cargo_scoop: 'M2.5 8h11v6h-11zM8 1.5V6M5.5 4L8 6.5L10.5 4',
  fuel_scooping: 'M8 2C6 5 3.5 7.6 3.5 10.2a4.5 4.5 0 0 0 9 0C12.5 7.6 10 5 8 2z',
  silent_running: 'M2.5 5q2.75-2 5.5 0t5.5 0M2.5 9q2.75-2 5.5 0t5.5 0M2.5 13q2.75-2 5.5 0t5.5 0M2 14.5L14 1.5',
  flight_assist_off: 'M2 13V3h4.5M2 8h3.5M8.5 13l3-10 3 10M9.6 9.5h3.8',
  supercruise_assist: 'M6.6 4.4C6.2 3.4 5.4 3 4.5 3 3.4 3 2.4 3.7 2.4 4.8c0 2.6 4.6 1.8 4.6 4.8 0 1.4-1.1 2.4-2.6 2.4-1 0-1.9-.5-2.3-1.4M14 4.3A3.6 3.6 0 0 0 11.8 3.2C9.9 3.2 8.6 5 8.6 7.6S9.9 12 11.8 12c.9 0 1.7-.4 2.2-1.1',
  night_vision: 'M1.5 8C3.5 4.8 5.6 3.5 8 3.5s4.5 1.3 6.5 4.5c-2 3.2-4.1 4.5-6.5 4.5S3.5 11.2 1.5 8zM6 8a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  srv_handbrake: 'M4 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0M2 4.5a6.5 6.5 0 0 0 0 7M14 4.5a6.5 6.5 0 0 1 0 7M7 10.5V5.5h1.6a1.4 1.4 0 0 1 0 2.8H7',
  srv_turret: 'M2.5 13.5h7v-3a3.5 3.5 0 0 0-7 0zM7.5 8.5L14 4',
  srv_drive_assist: 'M2.5 8a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0M2.6 7h10.8M8 9.5v4',
  shields_down: 'M8 1.5l5.5 2v4c0 3.5-2.5 6-5.5 7c-3-1-5.5-3.5-5.5-7v-4zM2.5 13.5L13.5 2.5',
  heat: 'M7 2.8a1 1 0 0 1 2 0v6.6a2.6 2.6 0 1 1-2 0zM8 6v5.5',
  low_fuel: 'M2.5 11.5a5.5 5.5 0 0 1 11 0M8 11.5L4.6 8M2.5 14h11',
};

function lampsFor(state = {}) {
  const dynamics = state.dynamics || {};
  const label = String(state.label || '').toUpperCase();
  const motion = String(state.motion || '');
  const slot = (key, text, tone, on, mode = false) => ({key, text, tone, on: Boolean(on), mode});
  if (SURFACE_MOTIONS.has(motion)) {
    return {warnings: [], strip: [
      slot('srv_handbrake', 'HANDBRAKE', 'caution', dynamics.srv_handbrake),
      slot('srv_turret', 'TURRET', 'info', dynamics.srv_turret),
      slot('srv_drive_assist', 'DRIVE ASSIST', 'info', dynamics.srv_drive_assist),
      slot('night_vision', 'NIGHT VISION', 'info', dynamics.night_vision),
    ]};
  }
  if (state.category === 'vehicle' || !dynamics.in_main_ship) return {warnings: [], strip: []};
  const warnings = [
    ['shields_down', 'NO SHIELDS', dynamics.shields_known && !dynamics.shields_up, ''],
    ['heat', 'HEAT', dynamics.overheating, 'HEAT CRITICAL'],
    ['low_fuel', 'LOW FUEL', dynamics.low_fuel, ''],
  ].filter(([, , on, owner]) => on && owner !== label)
    .map(([key, text]) => slot(key, text, 'danger', true));
  const analysis = Boolean(dynamics.analysis_mode);
  return {warnings, strip: [
    slot(analysis ? 'analysis' : 'combat', analysis ? 'ANALYSIS' : 'COMBAT', analysis ? 'info' : 'hud', true, true),
    slot('hardpoints', 'HARDPOINTS', 'hud', dynamics.hardpoints_deployed),
    slot('gear', 'LANDING GEAR', 'hud', dynamics.landing_gear),
    slot('cargo_scoop', 'CARGO SCOOP', 'hud', dynamics.cargo_scoop),
    slot('fuel_scooping', 'FUEL SCOOPING', 'good', dynamics.fuel_scooping),
    slot('silent_running', 'SILENT RUNNING', 'caution', dynamics.silent_running),
    slot('flight_assist_off', 'FLIGHT ASSIST OFF', 'caution', dynamics.flight_assist_off),
    slot('supercruise_assist', 'SC ASSIST', 'info', dynamics.supercruise_assist),
    slot('night_vision', 'NIGHT VISION', 'info', dynamics.night_vision),
  ]};
}

function lampIcon(key) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', LAMP_ICONS[key] || '');
  svg.append(path);
  return svg;
}

function renderLamps(state) {
  const lamps = lampsFor(state);
  const signature = JSON.stringify(lamps);
  if (signature === lastLampSignature) return lamps;
  lastLampSignature = signature;
  const nodes = lamps.warnings.map((lamp) => {
    const node = document.createElement('span');
    node.className = 'lamp warn tone-danger';
    node.dataset.lamp = lamp.text;
    const word = document.createElement('b');
    word.textContent = lamp.text;
    node.append(lampIcon(lamp.key), word);
    return node;
  });
  if (lamps.strip.length) {
    const strip = document.createElement('span');
    strip.className = 'lamp-strip';
    strip.append(...lamps.strip.map((lamp) => {
      const node = document.createElement('i');
      node.className = `lamp-icon tone-${lamp.tone}${lamp.on ? ' on' : ''}${lamp.mode ? ' mode' : ''}`;
      node.dataset.lamp = lamp.text;
      node.setAttribute('role', 'img');
      node.setAttribute('aria-label', `${lamp.text}${lamp.mode ? '' : lamp.on ? ' on' : ' off'}`);
      node.append(lampIcon(lamp.key));
      return node;
    }));
    nodes.push(strip);
  }
  dom.lamps.replaceChildren(...nodes);
  fitLamps();
  return lamps;
}

// Short of room, warnings drop their words from the last one back and keep
// their icons, so the most urgent keeps its word longest. Nothing is hidden.
function fitLamps() {
  const host = dom.lamps;
  const warnings = [...host.querySelectorAll('.lamp.warn')];
  warnings.forEach((node) => node.classList.remove('compact'));
  for (const node of warnings.reverse()) {
    if (host.scrollWidth <= host.clientWidth + 1) return;
    node.classList.add('compact');
  }
}

const FUEL_CELLS = 10;

function renderFuel(fuel = {}, dynamics = {}, theme = {}) {
  const gauge = dom['fuel-gauge'];
  const cells = dom['fuel-cells'];
  if (cells.children.length !== FUEL_CELLS) {
    cells.replaceChildren(...Array.from({length: FUEL_CELLS}, () => document.createElement('i')));
  }
  const percent = finite(fuel?.percent) ? Math.max(0, Math.min(100, Number(fuel.percent))) : null;
  const reservoirValue = String(fuel?.value ?? '').trim();
  const surfaceReservoir = percent == null && fuel?.source === 'surface_reservoir'
    && reservoirValue !== '' && reservoirValue !== '--';
  const lit = percent == null ? 0 : Math.ceil(percent / (100 / FUEL_CELLS));
  [...cells.children].forEach((cell, index) => cell.classList.toggle('lit', index < lit));
  dom['metric-fuel'].textContent = surfaceReservoir
    ? reservoirValue : percent == null ? '--' : `${Math.round(percent)}%`;
  gauge.style.setProperty('--fuel-tone', percent == null && !surfaceReservoir
    ? 'var(--dim)' : colour(fuel?.color, theme.dim));
  gauge.classList.toggle('unknown', percent == null && !surfaceReservoir);
  gauge.classList.toggle('quantity', surfaceReservoir);
  gauge.classList.toggle('scooping', percent != null && Boolean(dynamics.fuel_scooping));
  gauge.title = surfaceReservoir ? 'Live surface vehicle fuel; capacity unavailable' : '';
}

function eventPlacementKey(node) {
  const hud = dom.hud;
  return [
    node.textContent, dom['state-tag'].textContent, dom['state-label'].textContent,
    hud.dataset.face, hud.dataset.labels,
    hud.classList.contains('expanded'), hud.clientWidth,
  ].join('|');
}

function placeEventNotice(node) {
  const hud = dom.hud;
  node.style.fontSize = '';
  dom.notice.appendChild(node);
  hud.classList.remove('event-footer');
  hud.classList.add('event-inline');
  const noticeRight = dom.notice.getBoundingClientRect().right;
  const clipped = node.scrollWidth > node.clientWidth + 1
    || node.scrollHeight > node.clientHeight + 1
    || node.getBoundingClientRect().right > noticeRight - 8
    || dom['state-label'].getBoundingClientRect().right > noticeRight - 8;
  if (clipped) {
    document.querySelector('.context-rail').appendChild(node);
    hud.classList.remove('event-inline');
    hud.classList.add('event-footer');
    let size = parseFloat(getComputedStyle(node).fontSize);
    for (let attempt = 0; attempt < 3 && node.scrollWidth > node.clientWidth + 1; attempt += 1) {
      size *= (node.clientWidth - 2) / node.scrollWidth;
      node.style.fontSize = `${size}px`;
    }
  }
  eventPlacementSignature = eventPlacementKey(node);
}

function renderEventNotice(notice, theme, reducedMotion) {
  const node = dom['event-notice'];
  if (!notice || notice.seq == null) return;
  if (lastNoticeSequence === null) {
    // A notice already live when the page loaded is still worth showing, but
    // only once: later snapshots repeat the same sequence until it expires.
    lastNoticeSequence = notice.seq;
  } else if (notice.seq === lastNoticeSequence) {
    if (node.classList.contains('showing')) {
      if (eventPlacementKey(node) !== eventPlacementSignature) placeEventNotice(node);
    }
    return;
  }
  lastNoticeSequence = notice.seq;
  showNotice(notice, reducedMotion);
}

// A page hotkey's notice (5.5.17): its own numbering, so it never makes a
// journal notice show twice. Only a fresh one shows on a page reload.
let lastFlashSequence = null;
function renderFlash(flash, reducedMotion) {
  if (!flash || flash.seq == null || flash.seq === lastFlashSequence) return;
  const fresh = Date.now() / 1000 - Number(flash.at || 0) < 4;
  lastFlashSequence = flash.seq;
  if (fresh) showNotice(flash, reducedMotion);
}

function showNotice(notice, reducedMotion) {
  const node = dom['event-notice'];
  const tone = ['accent', 'green', 'yellow', 'orange', 'red'].includes(notice.tone) ? notice.tone : 'accent';
  node.textContent = notice.detail ? `${notice.text} · ${notice.detail}` : notice.text;
  node.style.setProperty('--event-tone', `var(--${tone})`);
  node.classList.remove('showing');
  if (!reducedMotion) void node.offsetWidth;
  node.classList.add('showing');
  placeEventNotice(node);
  clearTimeout(eventNoticeTimer);
  eventNoticeTimer = setTimeout(() => {
    node.classList.remove('showing');
    dom.hud.classList.remove('event-inline', 'event-footer');
    node.textContent = '';
    dom.notice.appendChild(node);
    eventPlacementSignature = '';
    eventNoticeTimer = null;
  }, Math.max(1000, Number(notice.duration || 2.4) * 1000));
}

function renderStatus(data, theme, reducedMotion) {
  const state = data.state || {};
  const hud = dom.hud;
  const category = String(state.category || 'flight');
  const label = String(state.label || 'FLIGHT').toUpperCase();
  hud.dataset.motion = state.motion || 'flight';
  hud.dataset.state = label;
  hud.dataset.category = category;
  // Custom palettes may reuse any hex value, so keep the model's exact color.
  const tone = category === 'alert' ? theme.red : colour(state.color, theme.dim);
  hud.style.setProperty('--state', tone);
  dom['state-tag'].textContent = stateTag(state);
  dom['state-label'].textContent = displayLabel(label, state.dynamics || {});
  const signature = `${category}|${label}`;
  if (lastStateSignature && signature !== lastStateSignature && !reducedMotion) {
    hud.classList.remove('state-changing');
    void dom.notice.offsetWidth;
    hud.classList.add('state-changing');
    clearTimeout(stateChangeTimer);
    stateChangeTimer = setTimeout(() => {
      hud.classList.remove('state-changing');
      stateChangeTimer = null;
    }, 420);
  }
  lastStateSignature = signature;
  renderInstrument(state);
  renderLamps(state);
  renderFuel(data.metrics?.fuel, state.dynamics || {}, theme);
  renderEventNotice(state.notice, theme, reducedMotion);
  renderFlash(data.flash, reducedMotion);
  return tone;
}

// A star's own colour, when the journal has named its class: the tone the
// stylesheet gives its family, read once per family from a hidden probe.
const stellarTones = new Map();
function stellarTone(starClass) {
  const family = starFamily(starClass);
  if (family === 'unknown') return '';
  if (!stellarTones.has(family)) {
    const probe = document.createElement('span');
    probe.className = `star-orb star-${family}`;
    probe.hidden = true;
    document.body.append(probe);
    stellarTones.set(family, getComputedStyle(probe).getPropertyValue('--stellar-tone').trim());
    probe.remove();
  }
  return stellarTones.get(family);
}

// The star the route points at: the next jump's, or the destination's once
// the route is complete. Empty when there is no route or no known class.
function routeStarClass(route = {}) {
  const hops = Array.isArray(route.hops) ? route.hops : [];
  const nextHop = hops.find(hop => hop.next);
  return route.complete ? (hops.at(-1)?.star_class || '')
    : route.active ? (route.next_star?.star_class || nextHop?.star_class || '') : '';
}

function sceneMode(data) {
  const mode = String(data.effects?.scene || 'full');
  return ['full', 'still', 'off'].includes(mode) ? mode : 'full';
}

function renderScene(data, theme, tone, vehicle, reducedMotion, energy) {
  if (!scene) return;
  const state = data.state || {};
  // A quiet state keeps its grey notice, but its hologram projects in the
  // HUD's own orange, a little softer, rather than in grey.
  const quiet = String(tone).toLowerCase() === String(theme.dim).toLowerCase();
  scene.update({
    quiet,
    motion: state.motion,
    label: state.label,
    vehicleKey: vehicle?.key || '',
    // The commander's own ship, whatever the portrait shows right now, so
    // the hologram flies the ship they are actually in.
    shipKey: window.VoidCompassShipCatalog?.resolveShip(state.vehicle || {})?.key || '',
    dynamics: state.dynamics || {},
    jumpClock: jumpClockOf(state),
    cooldownClock: cooldownClockOf(state),
    carrierClock: carrierClockOf(state),
    // Your locked target's own hull, once the scanner has named it (5.6.9).
    targetShipKey: state.dynamics?.target?.symbol
      ? window.VoidCompassShipCatalog?.resolveShip({ship_symbol: state.dynamics.target.symbol, ship_type: state.dynamics.target.symbol})?.key || ''
      : '',
    energy,
    reduced: reducedMotion,
    // Hologram (Overlay Studio): full, still or off.
    mode: sceneMode(data),
    // A hidden overlay keeps its state but spends no frames on it.
    visible: data.window?.visible !== false,
    eventSequence: state.event_sequence,
    eventKind: state.event_kind,
    eventTone: state.event_tone,
    palette: {...theme, hud: theme.orange, state: quiet ? theme.orange : tone},
    textScale: fittedScale,
    // The local star's class and colour, so each scene draws the right
    // kind of star (a neutron star's jets, a black hole's disc); and the
    // route's next star, for a targeted system.
    starTone: stellarTone(data.system?.star_class),
    starFamily: starFamily(data.system?.star_class),
    targetTone: stellarTone(routeStarClass(data.route || {})),
    targetFamily: starFamily(routeStarClass(data.route || {})),
  });
}

// ---------------------------------------------------------------------------
// Ship hologram. The catalogue portraits are kept; only their framing changed.
// ---------------------------------------------------------------------------

function vehiclePresentation(state = {}) {
  const motion = String(state.motion || 'flight');
  const label = String(state.label || 'FLIGHT').toUpperCase();
  const vehicle = state.vehicle || {};
  const catalog = window.VoidCompassShipCatalog;
  const surfaceControl = [
    'srv_handbrake', 'srv_turret', 'srv_drive_assist',
  ].includes(motion);
  // A carrier jump belongs to the carrier, whoever is aboard and wherever.
  if (motion.startsWith('carrier_') && motion !== 'carrier_deck') {
    return catalog.carrier();
  }
  // Otherwise where the commander actually is wins over the state label,
  // which other states can take (SETTLEMENT, SUIT COLD, SRV THREAT...). A
  // deploy or board transition still shows the craft changing hands.
  const mode = String(vehicle.mode || '');
  if (!motion.startsWith('vehicle_')) {
    if (mode === 'on_foot') return catalog.onFoot();
    if (mode === 'srv') return catalog.resolveSurface(vehicle.surface || 'SRV');
    if (mode === 'fighter') return catalog.fighter();
  }
  if (motion === 'on_foot' || motion === 'carrier_deck'
      || label === 'ONFOOT' || label === 'ON FOOT') {
    return catalog.onFoot();
  }
  if (motion === 'surface_vehicle' || motion.startsWith('vehicle_') || surfaceControl) {
    if (label.includes('NOMAD') || String(vehicle.surface || '').toUpperCase() === 'NOMAD') {
      return catalog.resolveSurface('NOMAD');
    }
    if (!surfaceControl && label.includes('FIGHTER')) {
      return catalog.fighter();
    }
    if (label.includes('SRV') || label.includes('SCARAB') || label.includes('SCORPION')
        || label.includes('RHINO') || vehicle.surface || surfaceControl) {
      const surface = label.includes('SCORPION') ? 'SCORPION'
        : label.includes('RHINO') ? 'RHINO'
          : label.includes('SCARAB') ? 'SCARAB' : (vehicle.surface || 'SRV');
      return catalog.resolveSurface(surface);
    }
  }
  if (motion === 'fighter' || label === 'FIGHTER') {
    return catalog.fighter();
  }
  return catalog.resolveShip(vehicle);
}

function clearVehicleTransition(host, image) {
  if (vehicleImageTransition) {
    vehicleImageTransition.cancel();
    vehicleImageTransition = null;
  }
  host.classList.remove('vehicle-swapping');
  host.querySelectorAll('.vehicle-outgoing').forEach((ghost) => ghost.remove());
  image.style.removeProperty('opacity');
  image.style.removeProperty('transform');
  image.style.removeProperty('filter');
}

function animateVehicleSwap(host, image, presentation) {
  const bay = image.parentElement;
  const bayRect = bay.getBoundingClientRect();
  const imageRect = image.getBoundingClientRect();
  const computed = getComputedStyle(image);
  const ghost = image.cloneNode(false);
  ghost.removeAttribute('id');
  ghost.className = 'vehicle-outgoing';
  ghost.alt = '';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.left = `${imageRect.left - bayRect.left}px`;
  ghost.style.top = `${imageRect.top - bayRect.top}px`;
  ghost.style.width = `${imageRect.width}px`;
  ghost.style.height = `${imageRect.height}px`;
  ghost.style.opacity = computed.opacity;
  ghost.style.filter = computed.filter;
  bay.appendChild(ghost);

  host.classList.add('vehicle-swapping');
  host.dataset.vehicle = presentation.key;
  image.alt = presentation.alt;
  image.src = presentation.src;

  const outgoing = ghost.animate([
    {opacity: Number(computed.opacity) || 1, transform: 'translateX(0) scale(1)'},
    {opacity: .42, transform: 'translateX(-3px) scale(.985)', offset: .45},
    {opacity: 0, transform: 'translateX(-9px) scale(.95)'},
  ], {duration: 430, easing: 'cubic-bezier(.3,.05,.35,1)', fill: 'forwards'});
  vehicleImageTransition = image.animate([
    {opacity: 0, transform: 'translateX(9px) scale(.95)', filter: 'brightness(1.7) blur(.8px)'},
    {opacity: .55, transform: 'translateX(3px) scale(.985)', filter: 'brightness(1.5) blur(0)', offset: .48},
    {opacity: 1, transform: 'translateX(0) scale(1)', filter: computed.filter},
  ], {duration: 520, easing: 'cubic-bezier(.2,.75,.2,1)'});
  outgoing.onfinish = () => ghost.remove();
  vehicleImageTransition.onfinish = () => {
    vehicleImageTransition = null;
    host.classList.remove('vehicle-swapping');
  };
}

function vehicleCaption(state = {}, presentation = null) {
  const vehicle = state.vehicle || {};
  const type = String(presentation?.name || vehicle.ship_type || '').toUpperCase();
  const name = String(vehicle.ship_name || '').trim().toUpperCase();
  const ownShip = presentation && !['fighter', 'onfoot', 'carrier', 'nomad', 'scarab', 'scorpion', 'rhino']
    .includes(presentation.key);
  return {type: type || (ownShip ? 'SHIP' : ''), name: ownShip && name !== type ? name : ''};
}

// The power distributor (5.6.9), from Status.json's half pips (SYS, ENG,
// WEP), on the portrait. 5.7.5: the game reports it in every SRV and fighter
// too; not on foot, and not as a passenger or crew (that's someone else's).
const PIP_MODES = new Set(['ship', 'srv', 'fighter']);
function renderPips(state = {}) {
  const dynamics = state.dynamics || {}, pips = dynamics.pips;
  const mode = state.vehicle?.mode;
  const aboard = mode ? PIP_MODES.has(mode) : dynamics.in_main_ship !== false;
  const shown = Array.isArray(pips) && pips.length === 3 && aboard;
  dom['vehicle-pips'].hidden = !shown;
  if (!shown) return;
  [...dom['vehicle-pips'].children].forEach((column, c) => [...column.children].forEach((pip, i) => {
    const left = (Number(pips[c]) || 0) - i * 2;
    pip.className = left >= 2 ? 'full' : left === 1 ? 'half' : '';
  }));
}

function renderVehicle(state = {}, reducedMotion = false) {
  renderPips(state);
  const presentation = vehiclePresentation(state);
  const host = dom['vehicle-display'];
  const image = dom['vehicle-image'];
  const guide = padGuideOf(state);
  const caption = guide ? padCaption(guide) : vehicleCaption(state, presentation);
  dom['vehicle-type'].textContent = caption.type;
  dom['vehicle-name'].textContent = caption.name;
  // While docking, the pad finder stands in the ship's place (the ship keeps rendering underneath).
  host.classList.toggle('pad-mode', renderPadFinder(guide));
  if (reducedMotion) clearVehicleTransition(host, image);
  if (!presentation) {
    clearVehicleTransition(host, image);
    host.classList.add('empty');
    image.removeAttribute('src');
    image.alt = '';
    return null;
  }
  host.classList.remove('empty');
  const previousSrc = image.getAttribute('src') || '';
  if (previousSrc && previousSrc !== presentation.src && !reducedMotion
      && typeof image.animate === 'function') {
    clearVehicleTransition(host, image);
    animateVehicleSwap(host, image, presentation);
  } else {
    host.dataset.vehicle = presentation.key;
    image.alt = presentation.alt;
    if (previousSrc !== presentation.src) image.src = presentation.src;
  }
  return presentation;
}

// ---------------------------------------------------------------------------
// Route and survey
// ---------------------------------------------------------------------------

function renderRoute(route = {}, systemName = '') {
  const hops = Array.isArray(route.hops) ? route.hops : [];
  const names = JSON.stringify(hops.map(hop => hop.name));
  const present = Boolean(route.active || route.complete || hops.length);
  dom['route-block'].dataset.routeState = route.complete ? 'complete' : present ? 'active' : 'empty';
  const arrived = Boolean(routeMemory && systemName && routeMemory.systemName
    && systemName !== routeMemory.systemName);
  if (routeMemory) {
    if (arrived) routeFeedback(`ARRIVED · ${systemName}`);
    else if (routeMemory.present && !present) routeFeedback('ROUTE CLEARED');
    else if (present && (!routeMemory.present || names !== routeMemory.names || route.source !== routeMemory.source)) routeFeedback('ROUTE UPDATED');
  }
  routeMemory = {names, present, source: route.source, systemName};
  const star = route.next_star || {};
  const nextHop = hops.find(hop => hop.next);
  const starClass = routeStarClass(route);
  const scoopable = star.star_class ? star.scoopable : nextHop?.scoopable;
  renderStarOrb(dom['route-star-orb'], starClass);
  const classKnown = Boolean(starClass && route.active && !route.complete);
  dom['route-star'].textContent = classKnown
    ? `${starClass} · ${scoopable === true ? 'SCOOPABLE' : scoopable === false ? 'NON-SCOOP' : 'SCOOP UNKNOWN'}`
    : route.active && !route.complete ? 'STAR UNKNOWN' : '';
  dom['route-star'].classList.toggle('unscoopable', scoopable === false && classKnown);
  const endurance = route.fuel_endurance_jumps;
  const estimated = typeof endurance === 'number' && Number.isFinite(endurance) && endurance >= 0;
  dom['route-fuel'].textContent = route.active && !route.complete
    ? estimated ? `EST. FUEL ${endurance} JUMPS${endurance <= 1 ? ' · REFUEL' : ''}` : 'FUEL RANGE UNKNOWN' : '';
  dom['route-fuel'].classList.toggle('fuel-caution', estimated && endurance <= 2);
  dom['route-fuel'].title = 'Estimate based on recent fuel use, not a verified range or next-jump fuel calculation.';
  const previousSignature = lastRouteSignature;
  const previousProgress = Number(dom['route-progress'].dataset.progress || 0);
  const signature = JSON.stringify([
    route.target, route.source, route.progress_text, route.leg_distance, route.remaining_distance, route.complete,
    route.header || '', route.next_distance || '', route.distance || '',
    Boolean(route.active), route.origin_current === false ? 'start' : 'current',
    Number(route.progress_percent || 0),
    hops.map((hop) => [hop.position, hop.completed, hop.current, hop.next, hop.scoopable, hop.star_class, hop.name]),
  ]);
  if (signature === lastRouteSignature) return;
  lastRouteSignature = signature;
  const target = route.target || hops.find(hop => hop.next)?.name || '';
  dom['route-target-label'].textContent = route.complete ? 'ARRIVED' : route.source === 'waypoints' ? 'NEXT STOP' : 'NEXT JUMP';
  dom['route-target'].textContent = target || (route.active ? 'DESTINATION PENDING' : 'NO DESTINATION PLOTTED');
  const done = hops.filter(hop => hop.completed || hop.current).length;
  if (previousSignature && arrived) briefHighlight(dom['route-target'], 'target-promoted');
  const nextIndex = hops.findIndex(hop => hop.next);
  const progressLabel = hops.length ? `${route.source === 'waypoints' ? 'STOP' : 'JUMP'} ${route.complete ? hops.length : nextIndex >= 0 ? nextIndex + 1 : Math.min(done + 1, hops.length)} / ${hops.length}` : '';
  // With nothing plotted the target line already says so; a stale count
  // from an earlier route must not linger beside it.
  dom['route-title'].textContent = route.complete ? 'ROUTE COMPLETE'
    : present ? progressLabel || route.progress_text || route.header || '' : '';
  const distance = value => value && !['--', 'None'].includes(String(value)) ? String(value) : '—';
  dom['route-next'].textContent = route.active && !route.complete ? distance(route.leg_distance ?? route.next_distance) : '';
  dom['route-distance'].textContent = route.active && !route.complete ? `${distance(route.remaining_distance ?? route.distance)} LEFT` : '';
  dom['route-origin'].textContent = route.origin_current === false ? 'START' : 'HERE';
  dom['route-destination'].textContent = route.active || route.hops?.length ? 'DEST' : 'NEXT';
  dom['route-progress'].style.width = `${hops.length ? done / hops.length * 100 : 0}%`;
  dom['route-progress'].dataset.progress = String(route.progress_percent || 0);
  if (previousSignature && Number(route.progress_percent || 0) > previousProgress) {
    briefHighlight(dom['route-progress'], 'route-arrival');
  }
  const host = dom['route-pips'];
  host.className = `route-pips unified${hops.length > 48 ? ' ultra-dense' : hops.length > 18 ? ' dense' : ''}`;
  host.setAttribute('aria-label', `${hops.length} waypoints; ${hops.filter(hop => hop.completed).length} completed`);
  // Equal slots preserve every stop, including coincident/distant route positions.
  // Reuse nodes so distance updates do not restart the next-leg animation.
  while (host.children.length > hops.length) host.lastElementChild.remove();
  for (const [index, hop] of hops.entries()) {
    const segment = host.children[index] || document.createElement('i');
    const family = starFamily(hop.star_class);
    segment.className = [
      'route-segment', `star-${family}`, family !== 'unknown' && 'known-star',
      hop.completed && 'completed', hop.current && 'current',
      hop.next && 'next', hop.scoopable === false && 'unscoopable',
    ].filter(Boolean).join(' ');
    segment.style.left = `${index / hops.length * 100}%`;
    segment.style.width = `${100 / hops.length}%`;
    segment.title = `${index + 1}. ${hop.name || 'Unknown'}${hop.current ? ' · current' : hop.next ? ' · next' : hop.completed ? ' · completed' : ''} · ${hop.star_class ? `star class ${hop.star_class}` : 'star class unknown'}${hop.scoopable === false ? ' · unscoopable' : ''}`;
    if (!segment.firstElementChild) {
      const waypoint = document.createElement('b');
      waypoint.setAttribute('aria-hidden', 'true');
      segment.appendChild(waypoint);
      host.appendChild(segment);
    }
  }
}

function renderSurvey(survey = {}, theme = {}, systemName = '', reducedMotion = false, bioProgress = '') {
  const state = ['unknown', 'live', 'retained', 'complete'].includes(String(survey.state))
    ? String(survey.state) : (survey.complete ? 'complete' : survey.live ? 'live' : 'unknown');
  const scanned = Math.max(0, Number.parseInt(survey.scanned, 10) || 0);
  const total = Math.max(0, Number.parseInt(survey.total, 10) || 0);
  const totalKnown = survey.total_known !== false && state !== 'unknown';
  const percent = Math.max(0, Math.min(100, Number(survey.percent || 0)));
  const rawSignals = survey.signals || {};
  const signalCounts = Object.fromEntries(['bio', 'geo', 'mining', 'valuable', 'sites'].map((kind) => [
    kind, Math.max(0, Number.parseInt(rawSignals[kind], 10) || 0),
  ]));
  const tone = survey.tone
    ? colour(survey.tone, theme.dim)
    : (state === 'unknown' ? (theme.dim || 'var(--dim)') : (theme.accent || 'var(--accent)'));
  // Show organic progress (logged/found) once any biology is known.
  const bioText = signalCounts.bio > 0 && /^\d+\/\d+$/.test(String(bioProgress)) ? String(bioProgress) : String(signalCounts.bio);
  const signature = JSON.stringify([
    systemName, state, scanned, total, totalKnown, Math.round(percent * 100) / 100,
    signalCounts.bio, signalCounts.geo, signalCounts.mining, signalCounts.valuable, signalCounts.sites,
    JSON.stringify(rawSignals.sites_detail || {}), tone, reducedMotion, bioText,
  ]);
  if (signature === lastSurveySignature) return;

  const block = dom['survey-block'];
  const previous = lastSurveyProgress;
  const sameSystem = Boolean(previous && previous.systemName === systemName);
  const progressed = Boolean(sameSystem && totalKnown && (
    scanned > previous.scanned || percent > previous.percent
  ));
  block.dataset.surveyState = state;
  block.style.setProperty('--survey-tone', tone);
  dom['survey-title-text'].textContent = state === 'complete'
    ? 'SURVEY COMPLETE' : 'SYSTEM SURVEY';
  const remaining = totalKnown ? Math.max(0, total - scanned) : null;
  const modeLabels = {
    unknown: 'COUNT UNKNOWN', live: 'LIVE FSS', retained: 'RECORDED', complete: '',
  };
  dom['survey-mode'].textContent = modeLabels[state];
  dom['survey-remaining'].textContent = state !== 'complete' && remaining > 0
    ? `${remaining} REMAIN` : '';
  dom['survey-count'].textContent = `${scanned} / ${totalKnown ? total : '?'} BODIES`;
  dom['survey-percent'].textContent = totalKnown ? `${Math.round(percent)}%` : '--%';

  const host = dom['survey-rail'];
  const segmentCount = totalKnown && total > 0 && total <= 24 ? total : (total > 24 ? 24 : 12);
  const progressRatio = totalKnown ? percent / 100 : 0;
  const markerPosition = Math.max(1, Math.min(99, percent));
  host.style.setProperty('--survey-tick', `${100 / Math.max(1, segmentCount)}%`);
  host.style.setProperty('--survey-progress', String(progressRatio));
  host.style.setProperty('--survey-head', `${markerPosition}%`);
  host.classList.toggle('resetting', !sameSystem);
  dom['survey-progress-fill'].style.transform = `scaleX(${progressRatio})`;
  const marker = dom['survey-progress-marker'];
  marker.style.left = `${markerPosition}%`;
  marker.classList.toggle('unavailable', !totalKnown);
  marker.classList.toggle('complete', state === 'complete');
  dom['survey-acquisition'].style.left = `${markerPosition}%`;
  if (!sameSystem) requestAnimationFrame(() => host.classList.remove('resetting'));

  const animatedNodes = [dom['survey-acquisition'], marker, dom['survey-count']];
  if (reducedMotion) {
    for (const node of animatedNodes) node.getAnimations?.().forEach((animation) => animation.cancel());
  } else if (progressed && typeof dom['survey-acquisition'].animate === 'function') {
    dom['survey-acquisition'].getAnimations().forEach((animation) => animation.cancel());
    marker.getAnimations().forEach((animation) => animation.cancel());
    dom['survey-count'].getAnimations().forEach((animation) => animation.cancel());
    dom['survey-acquisition'].animate([
      {opacity: 0, transform: 'translate(-50%,-50%) scaleX(.25)'},
      {opacity: .95, transform: 'translate(-50%,-50%) scaleX(1.5)', offset: .34},
      {opacity: .42, transform: 'translate(-50%,-50%) scaleX(.72)', offset: .64},
      {opacity: 0, transform: 'translate(-50%,-50%) scaleX(1.08)'},
    ], {duration: 620, easing: 'cubic-bezier(.16,.78,.2,1)'});
    marker.animate([
      {filter: 'brightness(1)', transform: 'translateX(-50%) scaleY(.45)'},
      {filter: 'brightness(2.25)', transform: 'translateX(-50%) scaleY(1.35)', offset: .38},
      {filter: 'brightness(1)', transform: 'translateX(-50%) scaleY(1)'},
    ], {duration: 540, easing: 'cubic-bezier(.16,.78,.2,1)'});
    dom['survey-count'].animate([
      {color: tone, textShadow: 'none'},
      {color: theme.text || '#dce8ef', textShadow: `0 0 7px ${tone}`, offset: .38},
      {color: tone, textShadow: 'none'},
    ], {duration: 520, easing: 'ease-out'});
  }

  const signalHost = dom['survey-signals'];
  let visibleSignals = 0;
  for (const [kind, title] of [
    ['bio', 'Biological signals'],
    ['geo', 'Geological signals'],
    ['mining', 'Planetary mining locations'],
    ['valuable', 'High-value bodies'],
    ['sites', 'Settlements and sites'],
  ]) {
    const count = signalCounts[kind];
    const alert = dom[`survey-signal-${kind}`];
    alert.querySelector('em').textContent = kind === 'bio' ? bioText : String(count);
    alert.title = `${title}: ${count}`;
    if (kind === 'sites') {
      // Which kinds: "Human 3 · Guardian 1".
      const detail = Object.entries(rawSignals.sites_detail || {})
        .map(([name, value]) => `${name.charAt(0).toUpperCase()}${name.slice(1)} ${value}`).join(' · ');
      if (detail) alert.title = `${title}: ${detail}`;
    }
    alert.setAttribute('aria-label', `${title}: ${count}`);
    alert.classList.toggle('present', count > 0);
    if (count > 0) visibleSignals += 1;
    const signalFound = Boolean(sameSystem
      && count > Number(previous?.signals?.[kind] || 0));
    if (signalFound && !reducedMotion && typeof alert.animate === 'function') {
      alert.getAnimations().forEach((animation) => animation.cancel());
      alert.animate([
        {opacity: .18, transform: 'scale(.72)', filter: 'brightness(1)'},
        {opacity: 1, transform: 'scale(1.12)', filter: 'brightness(2.25)', offset: .34},
        {opacity: 1, transform: 'scale(1)', filter: 'brightness(1)'},
      ], {duration: 680, easing: 'cubic-bezier(.16,.78,.2,1)'});
    }
  }
  signalHost.classList.toggle('has-signals', visibleSignals > 0);
  lastSurveyProgress = {systemName, scanned, total, percent, state, signals: signalCounts};
  lastSurveySignature = signature;
}

function formatClock(epoch) {
  const arrival = Number(epoch || 0);
  if (!Number.isFinite(arrival) || arrival <= 0) return '--:--';
  const elapsed = Math.max(0, Date.now() / 1000 - arrival);
  const hours = Math.floor(elapsed / 3600);
  const minutes = Math.floor(elapsed % 3600 / 60);
  const seconds = Math.floor(elapsed % 60);
  return hours ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function showLocationLine() {
  const label = dom['region-label'];
  const text = locationLines[locationLineIndex % locationLines.length] || '';
  label.textContent = text;
  label.title = text;
  label.classList.toggle('system-history', locationLineIndex % locationLines.length > 0);
  label.classList.toggle('system-hostile', text.startsWith('HOSTILE WITH '));
}

function renderLocationLines(system) {
  const lines = [system.region || 'REGION UNKNOWN', ...(Array.isArray(system.history) ? system.history : [])]
    .map((line) => String(line || '').trim()).filter(Boolean);
  const key = `${system.name || ''}|${lines.join('|')}`;
  if (key === locationLineKey) return;
  // A new system (or new EDSM history) starts again from the region.
  locationLineKey = key;
  locationLines = lines;
  locationLineIndex = 0;
  showLocationLine();
  window.clearInterval(locationLineTimer);
  locationLineTimer = lines.length > 1 ? window.setInterval(() => {
    locationLineIndex = (locationLineIndex + 1) % locationLines.length;
    showLocationLine();
  }, LOCATION_LINE_MS) : 0;
}

function updateClock() {
  dom['system-clock'].textContent = formatClock(snapshot?.system?.arrival_epoch);
}

// Event highlights settle automatically; ordinary telemetry refreshes do not
// restart them. The state's scene is the only sustained animation.
const highlightTimers = new WeakMap();
function briefHighlight(element, className) {
  if (dom.hud.classList.contains('reduced-motion')) return;
  clearTimeout(highlightTimers.get(element));
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
  highlightTimers.set(element, setTimeout(() => element.classList.remove(className), 1600));
}
let lastSystemName = '';
let lastAttentionText = '';

function render(data) {
  if (!data || data.schema !== 1) return;
  snapshot = data;
  // OPACITY fades the whole window in the host (Windows' layered-window
  // alpha), so the page itself stays at full strength.
  document.body.style.removeProperty('opacity');
  const theme = setTheme(data.theme);
  const hud = dom.hud;
  const expanded = data.layout === 'expanded';
  hud.classList.toggle('standard', !expanded);
  hud.classList.toggle('expanded', expanded);
  hud.classList.toggle('no-crt', !data.effects?.crt);
  // Overlay Studio's type choices: typeface, a floor for the small text,
  // and brighter labels. The stylesheet does the rest.
  const type = data.theme?.type || {};
  hud.dataset.face = ['clear', 'terminal'].includes(type.face) ? type.face : 'cockpit';
  hud.dataset.labels = ['large', 'larger'].includes(type.labels) ? type.labels : 'standard';
  fitToWindow();
  hud.classList.toggle('bright-labels', Boolean(type.bright));
  const mode = sceneMode(data);
  hud.classList.toggle('scene-still', mode === 'still');
  hud.classList.toggle('scene-off', mode === 'off');
  // A hidden overlay keeps its state but stops spending frames on it.
  hud.classList.toggle('dormant', data.window?.visible === false);
  const reducedMotion = Boolean(data.effects?.reduced_motion || osMotionPreference.matches);
  const enteringReducedMotion = reducedMotion && !hud.classList.contains('reduced-motion');
  hud.classList.toggle('reduced-motion', reducedMotion);
  if (enteringReducedMotion) {
    for (const className of ['route-arrival', 'system-arrival', 'target-promoted', 'context-attention']) {
      hud.querySelectorAll(`.${className}`).forEach((node) => node.classList.remove(className));
    }
    dom['route-block'].classList.remove('route-notice');
    hud.classList.remove('state-changing');
    clearTimeout(routeNoticeTimer);
  }
  const energy = Math.max(.55, Math.min(1.6, Number(data.effects?.energy || 1)));
  hud.style.setProperty('--motion-scale', String(1 / energy));
  const vehicle = renderVehicle(data.state, reducedMotion);
  const tone = renderStatus(data, theme, reducedMotion);
  const system = data.system || {};
  if (lastSystemName && system.name && lastSystemName !== system.name) briefHighlight(dom['current-system'], 'system-arrival');
  lastSystemName = system.name || '';
  dom['current-system'].textContent = system.name || '---';
  const currentStarClass = String(system.star_class || '').trim();
  renderStarOrb(dom['current-star-orb'], currentStarClass);
  renderScene(data, theme, tone, vehicle, reducedMotion, energy);
  dom['current-star-label'].textContent = currentStarClass ? `STAR ${currentStarClass.toUpperCase()}` : 'STAR ?';
  dom['current-star-label'].title = currentStarClass ? `Known local star class ${currentStarClass}` : 'Local star class unknown';
  renderLocationLines(system);
  hud.classList.toggle('surface-focus', Boolean(data.context?.surface));
  renderRoute(data.route, system.name || '');
  const metrics = data.metrics || {};
  renderSurvey(data.survey, theme, system.name || '', reducedMotion, metrics.bio?.value);
  dom['context-label'].textContent = data.context?.primary || '';
  dom['context-label'].style.color = colour(data.context?.primary_color, theme.dim);
  dom['secondary-label'].textContent = expanded ? (data.context?.secondary || '') : '';
  dom['secondary-label'].style.color = colour(data.context?.secondary_color, theme.dim);
  dom['traffic-label'].textContent = expanded && metrics.traffic?.value
    ? `TRAFFIC ${metrics.traffic.value}` : (data.context?.traffic || '');
  const attentionText = ['alert', 'warn', 'warning'].includes(data.context?.attention)
    ? [data.context?.primary, data.context?.secondary].filter(Boolean).join('|') : '';
  if (attentionText && attentionText !== lastAttentionText) briefHighlight(dom['context-label'], 'context-attention');
  lastAttentionText = attentionText;
  renderPages(data.pages);
  updateClock();
  // A running CSS transition can outlive a just-enabled reduced-motion rule.
  // Stop those in-flight effects as well as preventing new ones.
  if (reducedMotion) hud.getAnimations({subtree: true}).forEach((animation) => animation.cancel());
}

// ---------------------------------------------------------------------------
// Pages (5.5.17): one overlay for everything. Python picks the page and
// builds it from a few blocks; this draws them in the HUD's own type.
// ---------------------------------------------------------------------------

const PAGE_TONES = new Set(['hud', 'accent', 'green', 'yellow', 'red', 'orange', 'text', 'dim', 'muted']);
const pageTone = (value) => (PAGE_TONES.has(value) ? value : 'hud');
const pageText = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
const ARROW_PATH = 'M10 1.5 L15.5 17.5 L10 13.5 L4.5 17.5 Z';
let lastPageMarkup = '';

const PAGE_BLOCKS = {
  hero: (block) => `<div class="pg-hero" data-tone="${pageTone(block.tone)}"><div><b>${pageText(block.title)}</b>${block.sub ? `<small>${pageText(block.sub)}</small>` : ''}</div>${block.value ? `<strong>${pageText(block.value)}</strong>` : ''}</div>`,
  stats: (block) => `<div class="pg-stats" data-count="${block.items.length}">${block.items.map((item) =>
    `<span data-tone="${pageTone(item.tone)}">${item.label ? `<small>${pageText(item.label)}</small>` : ''}<b>${pageText(item.value)}</b></span>`).join('')}</div>`,
  bars: (block) => `<div class="pg-bars" data-columns="${Math.max(1, Math.min(3, Number(block.columns) || 1))}">${block.items.map((item) =>
    `<span class="pg-bar" data-tone="${pageTone(item.tone)}" data-ratio="${Math.max(0, Math.min(1, Number(item.ratio) || 0))}"><small>${pageText(item.label)}</small><b>${pageText(item.value)}</b><i></i></span>`).join('')}</div>`,
  list: (block) => `<div class="pg-list" data-columns="${Number(block.columns) === 2 ? 2 : 1}">${block.title ? `<small class="pg-list-title">${pageText(block.title)}</small>` : ''}<ul>${block.items.map((item) =>
    `<li data-tone="${pageTone(item.tone)}"><b>${pageText(item.name)}</b>${item.detail ? `<small>${pageText(item.detail)}</small>` : '<small></small>'}<em>${pageText(item.value)}</em></li>`).join('')}</ul>${block.more ? `<small class="pg-more">+${Number(block.more)} MORE</small>` : ''}</div>`,
  compass: (block) => `<div class="pg-compass" data-tone="${pageTone(block.tone)}"><span class="pg-arrow"${Number.isFinite(Number(block.relative)) && block.relative !== null ? ` data-turn="${Number(block.relative)}"` : ' data-turn="0" data-unknown'}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${ARROW_PATH}"/></svg></span><div><small>${pageText(block.label)}</small><b>${pageText(block.distance)}</b><em>${pageText(block.detail)}</em></div></div>`,
  dials: (block) => `<div class="pg-dials">${block.items.map((dial) =>
    `<span class="pg-dial ${['here', 'next', 'out', 'empty'].includes(dial.state) ? dial.state : 'out'}"${dial.state !== 'empty' && Number.isFinite(Number(dial.relative)) ? ` data-turn="${Number(dial.relative)}"` : ''}><i><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${ARROW_PATH}"/></svg></i><b>${Number(dial.slot)}</b><small>${pageText(dial.state === 'empty' ? '—' : dial.state === 'here' ? 'HERE' : dial.distance)}</small></span>`).join('')}</div>`,
  note: (block) => `<p class="pg-note${block.wrap ? ' wrap' : ''}" data-tone="${pageTone(block.tone)}">${pageText(block.text)}</p>`,
};

const MODE_ICONS = {
  auto: '<svg viewBox="0 0 16 16" aria-label="Auto: follows what you do"><path d="M13 8a5 5 0 1 1-1.6-3.7"/><path d="M13.2 2.2v2.6h-2.6"/></svg>',
  manual: '<svg viewBox="0 0 16 16" aria-label="Manual: the page you chose"><path d="M5.5 2.5h5l-.7 4 2.2 2.5H4l2.2-2.5z"/><path d="M8 9v4.5"/></svg>',
};

// A warning over whatever page is up, NAV included (5.6.1): a pinned or
// held page can't hide heavy gravity or a rig about to be lost.
function renderAlert(alert) {
  const line = dom['page-alert'];
  if (!line) return;
  const text = String(alert?.text || '');
  dom.hud.classList.toggle('alerting', Boolean(text));
  line.hidden = !text;
  if (line.textContent !== text) line.textContent = text;
  line.dataset.tone = pageTone(alert?.tone || 'red');
}

function renderPages(pages) {
  const hud = dom.hud;
  const panel = dom['page-panel'];
  if (!panel) return;
  // The pages' own text size (5.6.1), on top of the HUD's.
  const scale = Math.max(.7, Math.min(2, Number(pages?.text_scale) || 1));
  for (const node of [panel, dom['page-alert']]) node?.style.setProperty('--page-text', String(scale));
  renderAlert(pages?.alert);
  const page = pages?.page || null;
  // A page takes the route and survey rows; NAV is the HUD as it always was.
  hud.classList.toggle('paged', Boolean(page));
  hud.dataset.page = pages ? String(pages.active || 'nav') : '';
  panel.hidden = !page;
  if (!page) {
    lastPageMarkup = '';
    return;
  }
  panel.dataset.tone = pageTone(page.tone);
  dom['page-title'].textContent = page.title || page.label || '';
  // Icons, not words (5.5.18): a circling arrow while the page follows
  // what you're doing, a pin when you've chosen it.
  const manual = pages.mode === 'manual';
  if (dom['page-mode'].dataset.mode !== (manual ? 'manual' : 'auto')) {
    dom['page-mode'].dataset.mode = manual ? 'manual' : 'auto';
    dom['page-mode'].innerHTML = manual ? MODE_ICONS.manual : MODE_ICONS.auto;
  }
  dom['page-mode'].classList.toggle('pinned', manual);
  const tabs = (pages.tabs || []).map((tab) => {
    const on = tab.id === pages.active;
    const classes = [on ? 'on' : '', tab.id === pages.auto ? 'auto' : '', tab.empty && !on ? 'empty' : ''].filter(Boolean).join(' ');
    return `<i class="${classes}">${tab.empty && !on ? '' : pageText(tab.label)}</i>`;
  }).join('');
  const markup = `${tabs}|${(page.blocks || []).map((block) => (PAGE_BLOCKS[block.type] || (() => ''))(block)).join('')}`;
  if (markup === lastPageMarkup) return;
  lastPageMarkup = markup;
  const [tabMarkup, bodyMarkup] = [markup.slice(0, tabs.length), markup.slice(tabs.length + 1)];
  dom['page-tabs'].innerHTML = tabMarkup;
  dom['page-body'].innerHTML = bodyMarkup;
  // Bars and pointers take their size and turn here: the overlay's CSP keeps
  // inline styles out of the markup.
  dom['page-body'].querySelectorAll('[data-ratio]').forEach((node) => node.style.setProperty('--ratio', node.dataset.ratio));
  dom['page-body'].querySelectorAll('[data-turn]').forEach((node) => node.style.setProperty('--turn', `${Number(node.dataset.turn) || 0}deg`));
  fitPage();
}

// What doesn't fit is left out from the end, where the least important
// sits: list rows and bars first, then whole blocks; never cut in half.
function fitPage() {
  const body = dom['page-body'];
  if (!body || dom['page-panel'].hidden) return;
  body.querySelectorAll('[hidden]').forEach((node) => { node.hidden = false; });
  const over = () => body.scrollHeight > body.clientHeight + 1;
  const blocks = [...body.children];
  for (let index = blocks.length - 1; index > 0 && over(); index -= 1) {
    const rows = [...blocks[index].querySelectorAll('li, .pg-bar')];
    for (let row = rows.length - 1; row > 0 && over(); row -= 1) rows[row].hidden = true;
    if (over()) blocks[index].hidden = true;
  }
}


// How tall the HUD is at its design width, for the app to size the window.
function designHeight() {
  if (!dom.hud) return DESIGN_SIZE.standard[1];
  return Math.max(DESIGN_SIZE.standard[1], Math.ceil(dom.hud.getBoundingClientRect().height / (fittedScale || 1)));
}

let delivery = null;
function start() {
  if (!token) return;
  delivery = window.VoidCompassOverlay.startPolling({
    token, overlay, contentHeight: designHeight, interval: 250,
    render(value) { render(value); dom['link-state'].textContent = 'HTML NAV // LIVE'; },
    onContact() { lastServerContact = Date.now(); },
    onError() {
      if (Date.now() - lastServerContact > 15000) dom['link-state'].textContent = 'HTML NAV // HOST OFFLINE';
    },
  });
  arrivalTimer = setInterval(updateClock, 1000);
  // The shared client exposes __voidcompassPoll for classic host recovery.
}

window.addEventListener('beforeunload', () => {
  delivery?.stop();
  scene?.dispose();
  clearTimeout(routeFeedbackTimer);
  clearTimeout(routeNoticeTimer);
  clearTimeout(eventNoticeTimer);
  if (arrivalTimer) clearInterval(arrivalTimer);
});
osMotionPreference.addEventListener('change', () => {
  if (snapshot) render(snapshot);
});
start();

// The window can change size under the page (text size, layout, monitor):
// fit again, and let the scene re-measure on its next frame.
window.addEventListener('resize', () => {
  if (dom.hud) fitToWindow();
  fitPage();
});
// The lamps' row changes width with the fuel gauge and the window; the
// typeface can also arrive after the first fit.
if (dom.lamps) {
  new ResizeObserver(() => fitLamps()).observe(dom.lamps);
  document.fonts?.ready.then(fitLamps);
}
