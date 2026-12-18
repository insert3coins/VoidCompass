// The boot screen (redrawn 6.0.1). index.html loads this on its own, ahead of the deck's stylesheets and modules, so
// it draws within a moment of the window opening: it asks for the first snapshot itself and shows it on the galaxy, as
// the maps draw it, your companion in the middle with the startup's real progress round it. Once app.js has loaded it hands
// each snapshot here (renderBoot); when Python is done this holds the finished screen a moment, then hands over.
// First-run setup (setup.js) runs from here too, so it works before the rest of the deck has loaded.
import {BOOT_FACTS} from './boot-facts.js';
import {installSetup, renderSetup} from './setup.js';

const query = new URLSearchParams(location.search);
const token = query.get('token') || '';
const SOLO = query.get('solo') === '1';
const $ = (id) => document.getElementById(id);
const boot = $('boot'), loader = $('boot-loader'), body = document.body;
const apiUrl = (path) => `${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
const number = (value) => Number(value) || 0;
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => motion.matches || body.classList.contains('reduced-motion') || document.documentElement.hasAttribute('data-still');
const set = (id, words) => { const node = $(id); if (node && node.textContent !== words) node.textContent = words; };

// Once Python is done: long enough for the deck to draw itself behind this, and for the jump into it.
const HOLD_MS = 2500;
const FACT_MS = 6500;
const LOG_LINES = 6;
// A minimized WebView2 draws no frames, and timers still run: the milestone goes on the timer then.
const PAINT_FALLBACK_MS = 800;
const COMPANIONS = ['aster', 'axiom', 'meridian', 'lyra', 'nova', 'parallax', 'rivet'];

// Python's startup statuses, said plainly. Any other comes through in sentence case.
const SAID = {
  'INITIALISING FLIGHT COMPUTER': 'Waking the flight computer',
  'FIRST COMMISSIONING': 'First-time setup',
  'COMMISSIONING FLIGHT DECK': 'Setting up your deck',
  'PROFILE VAULT COMMISSIONED': 'Your profile is ready',
  'BUILDING DASHBOARD CORE': 'Building the deck',
  'RESTORING JOURNAL HISTORY': 'Reading your journal history',
  'INDEXING PAST JOURNALS': 'Indexing past journals',
  'HISTORICAL INDEX READY': 'Your history is ready',
  'RESTORING RECENT JOURNAL': 'Catching up on your journal',
  'LIVE JOURNAL TAIL REACHED': 'Caught up with your journal',
  'JOURNAL LINK OFFLINE': 'The journal isn’t live',
  'LIVE STATE READY': 'Live state ready',
  'VOID COMPASS LIVE': 'Void Compass is live',
  'FLIGHT DECK READY': 'The deck is ready',
  'FRAME SHIFT ENGAGED': 'Jumping to the deck',
};
const say = (status) => SAID[status] || String(status || '').toLowerCase().replace(/^./, (first) => first.toUpperCase()).replace(/void compass/gi, 'Void Compass');
// How the companion takes each one (any other gets a plain pulse).
const REACTIONS = {
  'INITIALISING FLIGHT COMPUTER': ['accent', 'pulse', .5], 'FIRST COMMISSIONING': ['accent', 'pulse', .5],
  'PROFILE VAULT COMMISSIONED': ['green', 'clear', .7], 'BUILDING DASHBOARD CORE': ['accent', 'charge', .7],
  'RESTORING JOURNAL HISTORY': ['orange', 'gather', .7], 'INDEXING PAST JOURNALS': ['yellow', 'sweep', .6],
  'HISTORICAL INDEX READY': ['green', 'complete', .75], 'RESTORING RECENT JOURNAL': ['orange', 'gather', .55],
  'LIVE JOURNAL TAIL REACHED': ['accent', 'glint', .7], 'JOURNAL LINK OFFLINE': ['muted', 'deny', .6],
  'LIVE STATE READY': ['green', 'clear', .7], 'VOID COMPASS LIVE': ['green', 'glint', .9], 'FLIGHT DECK READY': ['green', 'complete', .8],
};

// ---- Talking to Python --------------------------------------------------------------------------------------------
async function getJson(path, signal) {
  const answer = await fetch(apiUrl(path), {cache: 'no-store', signal});
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  return answer.json();
}
async function post(action, payload = {}) {
  const answer = await fetch(apiUrl('/api/command'), {method: 'POST', cache: 'no-store', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({action, ...payload})});
  // Read to the end: an unread reply holds native buffers until it's collected.
  await answer.arrayBuffer().catch(() => null);
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  return true;
}
const milestone = (action) => post(action).catch(() => setTimeout(() => milestone(action), 1000));
let toastTimer = 0;
function showToast(message) {
  const toast = $('toast');
  if (!toast) return;
  toast.textContent = String(message || '');
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}
async function command(action, payload = {}) {
  try { return await post(action, payload); } catch (error) { showToast(`Command unavailable: ${error.message}`); return false; }
}

// The theme's colours and skin. The server sent the page with them on its root; a snapshot or setup's preview changes them.
const THEME_KEYS = ['bg', 'panel', 'panel_alt', 'panel_raised', 'header', 'input', 'inset', 'border', 'border_soft', 'selection', 'accent', 'orange', 'text', 'muted', 'dim', 'green', 'yellow', 'red'];
export function applyLook(theme = {}) {
  const root = document.documentElement;
  for (const key of THEME_KEYS) {
    const value = theme.palette?.[key];
    if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) root.style.setProperty(`--${key.replaceAll('_', '-')}`, value);
  }
  const skin = /^[a-z]+$/.test(String(theme.skin || '')) ? theme.skin : '';
  if ((root.dataset.skin || '') !== skin) { if (skin) root.dataset.skin = skin; else delete root.dataset.skin; }
}

// ---- The milestones Python waits on ---------------------------------------------------------------------------------
function afterPaint(callback) {
  let settled = false;
  const settle = () => { if (settled) return; settled = true; clearTimeout(fallback); setTimeout(callback, 0); };
  const fallback = setTimeout(settle, PAINT_FALLBACK_MS);
  requestAnimationFrame(() => requestAnimationFrame(settle));
}
let presentedAsked = false, handoffAsked = false;
// The first frame: the boot screen, or setup on a first run. The splash on double-click closes on it.
function framePresented() {
  if (presentedAsked) return;
  presentedAsked = true;
  afterPaint(() => { if (!boot.hidden) milestone('boot_presented'); });
}
function handedOff() {
  if (handoffAsked) return;
  handoffAsked = true;
  afterPaint(() => { if (boot.hidden && body.classList.contains('ready')) milestone('boot_handoff_complete'); });
}

// ---- The galaxy behind it all, round where you last were ------------------------------------------------------------
// The maps' own (galactic_map/galaxy-paint.js): the 42 regions' glow and stars in the theme's colours, the one you're in
// picked out. Its region map comes from the deck's server, about 140 KB; without it, only the stars.
const galaxy = (() => {
  const canvas = $('boot-galaxy');
  const SAG_A = [25.2, 25899.97];
  let painter = null, regions = null, view = null, target = null, glide = 0, drawn = false, here = null, tint = '';
  // The whole galaxy at first; nearer as startup goes on. Your spot sits behind your companion.
  const wanted = (at, progress) => ({x: at ? at[0] : SAG_A[0], z: at ? at[2] : SAG_A[1], span: at ? 64000 - 22000 * progress : 112000});
  const palette = () => { const style = getComputedStyle(document.documentElement); return Object.fromEntries(['text', 'accent', 'orange', 'yellow'].map((key) => [key, style.getPropertyValue(`--${key}`).trim()])); };
  function draw() {
    if (!painter || !view || boot.hidden || !canvas.clientWidth) return;
    // A soft backdrop: drawn at under the screen's own pixels, which the vignette over it hides.
    const ratio = Math.min(1, (devicePixelRatio || 1) * .6), width = Math.max(1, Math.round(canvas.clientWidth * ratio)), height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const span = view.span * Math.max(1, canvas.clientHeight / canvas.clientWidth), colours = palette();
    tint = JSON.stringify(colours);
    painter.paintGalaxy(canvas, {width, height, ratio}, {left: view.x - span / 2, top: view.z + span * height / width / 2, span},
      {regions, palette: colours, hereId: here && regions ? regions.idAt(here[0], here[2]) : 0, named: false});
    if (!drawn) { drawn = true; canvas.classList.add('painted'); }
  }
  function step() {
    glide = 0;
    if (!target) return;
    const ease = still() ? 1 : .085, next = {x: view.x + (target.x - view.x) * ease, z: view.z + (target.z - view.z) * ease, span: view.span + (target.span - view.span) * ease};
    const done = Math.abs(next.x - target.x) < 8 && Math.abs(next.z - target.z) < 8 && Math.abs(next.span - target.span) < 40;
    view = done ? {...target} : next;
    draw();
    if (!done) glide = requestAnimationFrame(step);
  }
  const raster = fetch('/galactic_map/regions.json').then((answer) => answer.ok ? answer.json() : null).catch(() => null);
  Promise.all([import('/galactic_map/galaxy-paint.js'), import('/galactic_map/regions.js'), raster]).then(([paint, map, payload]) => {
    painter = paint;
    try { regions = payload ? map.decodeRegions(payload) : null; } catch { regions = null; }
    draw();
  }).catch(() => { /* the dark behind the cards stays */ });
  new ResizeObserver(() => draw()).observe(canvas);
  return {
    toward(at, progress) {
      here = at;
      const next = wanted(at, progress);
      if (!view || !drawn) { view = {...next}; target = null; draw(); return; }
      target = next;
      if (!glide) glide = requestAnimationFrame(step);
    },
    // In the theme's colours: drawn again when they change (setup's previews, or the deck's own once it's loaded).
    retint() { if (drawn && tint !== JSON.stringify(palette())) draw(); },
    redraw: draw,
    state: () => ({painted: drawn, regions: Boolean(regions), view}),
  };
})();

// ---- Your companion, with the progress round it ---------------------------------------------------------------------
const orbCanvas = $('boot-orb');
let orb = null, orbSeq = 0, orbEye = 'theme', companion = {identity: 'watcher', name: 'The Watcher'};
const orbEvents = [];
const companionId = () => COMPANIONS.includes(companion.identity) ? companion.identity : 'watcher';
function tellOrb(event, tone, effect, weight) {
  orbEvents.push({seq: ++orbSeq, event, tone, effect, weight});
  if (orbEvents.length > 24) orbEvents.shift();
}
function feedOrb() {
  orb?.update({palette: {}, eye: orbEye, crt: false, reducedMotion: still(), stalled: false, events: orbEvents, statusSeq: 0});
}
const onScreen = () => !boot.hidden && !loader.hidden && !document.hidden;
const starting = () => onScreen() && !body.classList.contains('ready');
function feedCompanion() {
  const identity = companionId();
  const model = {orb: {identity, accent: companion.accent, motion: companion.motion !== false, focus_movement: companion.focus || 'tracking',
    liveliness: companion.liveliness || 'standard', frame_rate: 30}, vitals: {}, events: []};
  const live = {working: starting() && lastStatus !== 'FLIGHT DECK READY'};
  const options = {visible: onScreen(), reducedMotion: still()};
  window.AsterCompanion?.update(orbCanvas, model, live, options);
  window.CrewCompanion?.update(orbCanvas, model, live, options);
  boot.dataset.companion = identity;
}
// The orb's scripts come with the deck's (deferred behind its stylesheets): it wakes as they arrive.
function waitForOrb(tries = 0) {
  if (window.HeartbeatOrb) {
    orb = new window.HeartbeatOrb(orbCanvas);
    feedOrb();
    boot.classList.add('awake');
    sync();
    // setup.js wakes its own watcher on this.
    window.dispatchEvent(new CustomEvent('voidcompass:boot', {detail: {orb: true}}));
    return;
  }
  if (tries < 600) setTimeout(() => waitForOrb(tries + 1), 50);
}
window.addEventListener('aster-three-ready', () => feedCompanion());
window.addEventListener('crew-three-ready', () => feedCompanion());

// ---- What's said: the log, the field notes, who's flying -----------------------------------------------------------
const log = [];
const clockText = (ms) => { const seconds = Math.max(0, ms) / 1000; return `T+${String(Math.floor(seconds / 60)).padStart(2, '0')}:${(seconds % 60).toFixed(1).padStart(4, '0')}`; };
function logStatus(status, detail) {
  if (!status) return;
  const last = log.at(-1);
  if (last && last.status === status) last.detail = detail;
  else { log.push({at: performance.now(), status, detail}); if (log.length > 40) log.shift(); }
  $('boot-log').replaceChildren(...log.slice(-LOG_LINES).map((entry, index, shown) => {
    const row = document.createElement('li');
    row.classList.toggle('current', index === shown.length - 1);
    const time = document.createElement('time'), title = document.createElement('b'), note = document.createElement('span');
    time.textContent = clockText(entry.at);
    title.textContent = say(entry.status);
    note.textContent = entry.detail || '';
    row.append(time, title, note);
    return row;
  }));
}
const fact = $('boot-fact'), transmission = document.querySelector('.boot-transmission');
let facts = [], lastFactId = '', voiceTimer = 0;
function nextFact() {
  if (!starting() || !BOOT_FACTS.length) return;
  if (!facts.length) {
    facts = [...BOOT_FACTS];
    for (let i = facts.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [facts[i], facts[j]] = [facts[j], facts[i]]; }
    if (facts.length > 1 && facts.at(-1).id === lastFactId) [facts[0], facts[facts.length - 1]] = [facts.at(-1), facts[0]];
  }
  const note = facts.pop();
  fact.textContent = note.text;
  fact.dataset.factId = lastFactId = note.id;
  transmission.classList.remove('speaking');
  void transmission.offsetWidth;
  transmission.classList.add('speaking');
  clearTimeout(voiceTimer);
  voiceTimer = setTimeout(() => transmission.classList.remove('speaking'), 1800);
  tellOrb('FIELD NOTE', 'accent', 'speak', .5);
  feedOrb();
}
const UPDATE = (update = {}) => update.checking ? ['checking', 'Checking for updates'] : update.error ? ['offline', 'Couldn’t check for updates']
  : update.checked && update.available ? ['available', update.latest_version ? `Update ready · v${update.latest_version}` : 'Update ready'] : update.checked ? ['current', 'Up to date'] : ['waiting', 'Update check waiting'];
function showConnection(data) {
  orbEye = data.eye === 'hal' ? 'hal' : 'theme';
  const commander = String(data.commander || '').replace(/^CMDR\s+/i, '');
  set('boot-greeting', commander ? 'Welcome back' : 'Welcome');
  set('boot-commander', commander ? `CMDR ${commander}` : 'Commander');
  set('boot-system', data.system || 'Waiting for your journal');
  set('boot-ship', data.ship || 'Waiting for your journal');
  const live = data.journalState === 'ready', cached = data.journalState === 'cached';
  set('boot-position-label', live ? 'You’re in' : 'Last known system');
  set('boot-identity-note', live ? 'Your journey is connected.' : cached ? 'Your kept records are ready.' : 'Reconnecting with your journey.');
  set('boot-event-count', data.eventsKnown ? Math.max(0, data.events).toLocaleString() : '—');
  set('boot-events', data.eventsKnown ? 'recent events read' : 'Waiting for the journal reader');
  set('boot-journal-state', live ? 'Live' : cached ? 'From what’s kept' : data.eventsKnown ? 'Catching up' : 'Waiting');
  $('boot-journal-state').dataset.state = live ? 'live' : cached ? 'cached' : 'working';
  set('boot-journal-note', live ? 'Your next flight event arrives live.' : cached ? 'The live journal isn’t there; your kept records are ready.' : `${companion.name || 'The Watcher'} is finding where you left off.`);
  set('boot-link-label', live ? 'Journal live' : cached ? 'Journal kept' : 'Journal connecting');
  $('boot-link').dataset.state = live ? 'live' : cached ? 'cached' : 'working';
  const total = number(data.overlaysTotal);
  set('boot-overlay-count', total ? `${data.overlaysReady} / ${total} surfaces ready` : 'No overlays switched on');
  const [state, words] = UPDATE(data.update);
  $('boot-update').dataset.state = state;
  set('boot-update-text', words);
  set('boot-companion-name', companion.name || 'The Watcher');
  if (data.version) set('boot-version-line', `v${data.version}`);
}

// ---- The hold, the countdown and the jump ---------------------------------------------------------------------------
const countdown = $('boot-countdown');
let handoffAt = 0, lastCount = -1, jumped = false;
function tickCountdown() {
  if (!handoffAt) return;
  const remaining = handoffAt - performance.now(), count = Math.max(0, Math.ceil(remaining / 1000));
  countdown.hidden = false;
  loader.classList.add('counting');
  if (count !== lastCount) {
    lastCount = count;
    countdown.querySelector('b').textContent = count ? String(count) : 'Now';
    if (count) { tellOrb('FSD CHARGE', 'accent', 'charge', .8); feedOrb(); }
  }
  if (!jumped && remaining <= 650) {
    jumped = true;
    logStatus('FRAME SHIFT ENGAGED', 'Handing over to the deck');
    if (!still()) { boot.classList.add('jumping'); tellOrb('JUMP', 'accent', 'warp', 1); feedOrb(); }
  }
}
function resetHandoff() {
  handoffAt = 0; lastCount = -1; jumped = false;
  countdown.hidden = true;
  loader.classList.remove('counting');
  boot.classList.remove('jumping');
}

let factTimer = 0, clockTimer = 0;
function sync() {
  const on = onScreen();
  orb?.setSuspended(!on || companionId() !== 'watcher');
  if (on) feedOrb();
  feedCompanion();
  if (starting()) {
    if (!factTimer) { if (!fact.textContent) nextFact(); factTimer = setInterval(nextFact, FACT_MS); }
    clockTimer ||= setInterval(() => { set('boot-clock', clockText(performance.now())); tickCountdown(); }, 100);
  } else {
    clearInterval(factTimer); clearTimeout(voiceTimer);
    factTimer = 0;
    transmission.classList.remove('speaking');
    // The countdown keeps ticking through the fade, so the jump finishes.
    if (!on) { clearInterval(clockTimer); clockTimer = 0; }
  }
}

// ---- One snapshot onto the screen -----------------------------------------------------------------------------------
const stages = [...document.querySelectorAll('.boot-sequence > [data-boot-stage]')].map((node) => ({
  node, key: node.dataset.bootStage, label: node.dataset.bootLabel || node.dataset.bootStage, threshold: number(node.dataset.bootThreshold)}));
const BADGE = {ready: 'Ready', working: 'Working', waiting: 'Waiting', background: 'In the background', cached: 'From what’s kept', off: 'Off'};
let model = {}, attached = false, readyAt = 0, holdDone = false, holdTimer = 0, hideTimer = 0, lastStage = '', lastStatus = '', lastDetail = '', lastEvents = 0;
let installed = false;
const SETUP_UI = {command, showToast, applyTheme: (theme) => applyLook(theme)};

function clearHold() {
  clearTimeout(holdTimer); holdTimer = 0; readyAt = 0; holdDone = false;
  clearTimeout(hideTimer); hideTimer = 0;
}
function curtain(up) {
  if (up) { boot.hidden = false; body.classList.remove('ready'); $('app')?.setAttribute('aria-hidden', 'true'); }
  else { body.classList.add('ready'); $('app')?.setAttribute('aria-hidden', 'false'); }
}

function show(state, fromDeck) {
  model = state || {};
  // setup.js wakes or lets go of its own watcher on this, once the screen has changed.
  queueMicrotask(() => window.dispatchEvent(new CustomEvent('voidcompass:boot', {detail: {}})));
  if (SOLO) { boot.hidden = true; curtain(false); return; }
  if (model.theme && !fromDeck) applyLook(model.theme);
  galaxy.retint();
  if (!fromDeck) body.classList.toggle('reduced-motion', Boolean(model.ui?.reduced_motion));
  const info = model.boot || {}, onboarding = model.onboarding || {};
  const commissioning = Boolean(onboarding.active);
  boot.classList.toggle('commissioning-active', commissioning);
  loader.hidden = commissioning;
  $('commissioning').hidden = !commissioning;
  if (commissioning) {
    clearHold();
    curtain(true);
    if (!installed) { installed = true; installSetup(SETUP_UI); }
    renderSetup(onboarding, SETUP_UI);
    resetHandoff();
    galaxy.toward(null, 0);
    framePresented();
    sync();
    return;
  }

  const progress = clamp(number(info.progress)), percent = Math.round(progress * 100);
  const marked = stages.map((stage) => ({...stage, ready: progress >= stage.threshold}));
  const activeIndex = marked.findIndex((stage) => !stage.ready);
  const active = activeIndex >= 0 ? marked[activeIndex] : {key: 'handoff', label: 'Handing over'};
  loader.style.setProperty('--boot-progress', String(percent));
  loader.dataset.bootStage = active.key;
  $('boot-progress').style.width = `${percent}%`;
  $('boot-ring').style.strokeDasharray = `${percent} 100`;
  $('boot-track').setAttribute('aria-valuenow', String(percent));
  set('boot-progress-percent', String(percent));
  set('boot-stage-code', activeIndex >= 0 ? String(activeIndex + 1).padStart(2, '0') : '05');
  set('boot-stage-label', active.label);
  if (lastStage && active.key !== lastStage && !still()) {
    loader.classList.remove('stage-changing');
    void loader.offsetWidth;
    loader.classList.add('stage-changing');
  }
  lastStage = active.key;
  for (const [index, stage] of marked.entries()) {
    const reported = info.systems?.[stage.key];
    const state = reported || (stage.ready ? 'ready' : index === activeIndex ? 'working' : 'waiting');
    stage.node.dataset.state = state;
    stage.node.classList.toggle('ready', state === 'ready');
    stage.node.classList.toggle('active', state === 'working');
    stage.node.querySelector(':scope > b').textContent = BADGE[state] || BADGE.waiting;
  }
  if (info.companion && typeof info.companion === 'object') companion = info.companion;
  showConnection({commander: model.profile?.commander || info.commander, system: model.flight?.system, ship: model.flight?.ship, eye: info.eye,
    journalState: info.systems?.journal || (info.status === 'JOURNAL LINK OFFLINE' ? 'cached' : info.journal_live ? 'ready' : 'working'),
    events: number(info.events), eventsKnown: Number.isFinite(info.events), overlaysReady: number(info.overlays_ready), overlaysTotal: number(info.overlays_total),
    update: model.update || {}, version: String(model.app?.version || '')});
  galaxy.toward(Array.isArray(info.at) ? info.at : null, progress);

  let status = String(info.status || ''), detail = String(info.detail || '');
  if (!info.active) {
    status = 'FLIGHT DECK READY';
    detail = fromDeck ? 'Handing over to the deck' : 'The deck is still loading';
    set('boot-progress-percent', '100');
  }
  heard(status, detail, number(info.events));

  if (info.active || !fromDeck) {
    // Python is still starting, or is done before the deck has loaded: the deck takes over from here.
    clearHold();
    resetHandoff();
    curtain(true);
    framePresented();
    sync();
    return;
  }
  if (!readyAt && !holdDone) readyAt = performance.now();
  const remaining = holdDone ? 0 : HOLD_MS - (performance.now() - readyAt);
  if (remaining > 0) {
    curtain(true);
    handoffAt = performance.now() + remaining;
    tickCountdown();
    if (!holdTimer) holdTimer = setTimeout(() => { holdTimer = 0; show(model, true); }, Math.ceil(remaining));
    sync();
    return;
  }
  readyAt = 0;
  holdDone = true;
  curtain(false);
  sync();
  if (!boot.hidden && !hideTimer) {
    hideTimer = setTimeout(() => {
      hideTimer = 0;
      if (!model.boot?.active && !model.onboarding?.active) { boot.hidden = true; handedOff(); sync(); }
    }, 720);
  }
  if (boot.hidden) handedOff();
}

function heard(status, detail, events) {
  set('boot-status', say(status) || 'Waking the flight computer');
  set('boot-detail', detail);
  if (status && status !== lastStatus) {
    const [tone, effect, weight] = REACTIONS[status] || ['accent', 'pulse', .4];
    tellOrb(status, tone, effect, weight);
  }
  if (events > lastEvents) {
    // One mote for each slice of the journal read: your companion takes it in.
    const motes = clamp(Math.ceil(Math.sqrt(events - lastEvents)), 1, 14);
    for (let index = 0; index < motes; index += 1) tellOrb('JOURNAL', 'orange', 'tick', .12);
    const readout = document.querySelector('.boot-journal');
    readout.classList.remove('receiving');
    void readout.offsetWidth;
    readout.classList.add('receiving');
  }
  if (status !== lastStatus || events !== lastEvents) feedOrb();
  if (status !== lastStatus || detail !== lastDetail) logStatus(status, detail);
  lastEvents = Math.max(lastEvents, events);
  lastStatus = status;
  lastDetail = detail;
}

// app.js hands each snapshot here once it's up; from the first, its own loop below stops.
export function renderBoot(state) {
  if (!attached) { attached = true; ownLoop.abort(); }
  show(state, true);
}

// Before app.js: the snapshots, asked for here (from=boot: the host still waits for the deck's own client).
const ownLoop = new AbortController();
async function startOwn() {
  if (SOLO) { show({}, false); return; }
  let revision = -1;
  while (!attached) {
    try {
      const [event, first] = revision < 0
        ? await Promise.all([getJson('/api/events?since=-1&wait=0.05&from=boot', ownLoop.signal), getJson('/api/snapshot?from=boot', ownLoop.signal)])
        : [await getJson(`/api/events?since=${revision}&wait=4&from=boot`, ownLoop.signal), null];
      if (attached || event.closing) return;
      const next = number(event.revision);
      if (first || next !== revision) {
        const state = first || await getJson('/api/snapshot?from=boot', ownLoop.signal);
        if (attached) return;
        show(state, false);
        revision = next;
      }
    } catch (_error) {
      if (attached) return;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
}

const observer = new MutationObserver(sync);
for (const node of [boot, loader, body]) observer.observe(node, {attributes: true, attributeFilter: ['hidden', 'class']});
document.addEventListener('visibilitychange', sync);
motion.addEventListener('change', sync);
window.addEventListener('pagehide', () => {
  ownLoop.abort();
  orb?.dispose();
  window.AsterCompanion?.dispose(orbCanvas);
  window.CrewCompanion?.dispose(orbCanvas);
  clearInterval(factTimer); clearInterval(clockTimer); clearTimeout(voiceTimer);
  observer.disconnect();
}, {once: true});

// What the boot screen is doing, for tests and diagnostics.
window.bootScene = Object.freeze({
  watchRenderer: (callback) => orb?.watchRenderer(callback),
  state: () => ({
    attached, jumped, counting: !countdown.hidden, count: countdown.querySelector('b').textContent,
    log: log.map((entry) => entry.status), orb: orb?.state() || null, companion: companionId(),
    companionDisplay: window.AsterCompanion?.inspect(orbCanvas) || window.CrewCompanion?.inspect(orbCanvas) || null,
    galaxy: galaxy.state(), factInterval: FACT_MS,
  }),
});

logStatus('INITIALISING FLIGHT COMPUTER', 'Starting the private command deck');
sync();
waitForOrb();
startOwn();
