// The ground round you in the Rhino, in words (6.0.1): how long each rig has left, and the one line that says what to do now.
// The Rhino Map overlay and the deck's Rhino page both use it, so they always say the same. The model is the app's own
// (overlays/surface_map.py); nothing here touches the page.
import {known, num, clock, metres, way} from './words.js';

// One colour per commodity, everywhere it's drawn.
const ORES = {
  iridium: '#37c6d4', sapphire: '#7896ff', ruby: '#ff5c78', diamond: '#ebf0ff', rhodplumsite: '#a6e36e', bastnasite: '#ffc457', monazite: '#ff9646', painite: '#dc6eff', alexandrite: '#b478ff',
  musgravite: '#78e6c8', serendibite: '#5adc8c', benitoite: '#64beff', grandidierite: '#46a0e6', platinum: '#d2dce6', palladium: '#c8c8aa', gold: '#ffd746', silver: '#bec8d2', osmium: '#8caac8',
  haematite: '#c85a46', thortveitite: '#96d2ff', olivine: '#96c850', periclase: '#e6d2a0', magnesite: '#f0e6c8', jadeite: '#50c878', copper: '#e68c50', uranium: '#8cff78', lithium: '#ffaad2', tantalum: '#a0a0e6',
};
export function oreTint(name) {
  const key = String(name || '').toLowerCase().replace(/[^a-z]/g, ''); for (const [ore, tint] of Object.entries(ORES)) if (key.startsWith(ore)) return tint;
  let hash = 0; for (const c of key) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  const part = (n) => { const k = (n + hash % 360 / 30) % 12; return Math.round(255 * (.62 - .266 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${part(0)}${part(8)}${part(4)}`;
}

const BESIDE_M = 60;             // near enough to your ship to transfer the cargo
const far = (m) => metres(m).join(' '), aside = (turn) => Math.abs(turn) < 12 ? 'ahead' : Math.abs(turn) > 150 ? 'behind' : `${turn > 0 ? 'right' : 'left'} ${Math.round(Math.abs(turn))}°`;

// The model with everything that moves with the clock worked out: each rig's `fill` (0 to 1, null while its time isn't known),
// `left` in seconds, `ready` and `busy`; your `hold`; and `says`, the line: `go` is where it sends you, `brief` the note in fewer letters.
export function groundOf(model, {now = Date.now() / 1000, up = ''} = {}) {
  const d = {...model, up: up || model.up}, you = d.you?.at, heading = d.you?.heading, here = Number(d.here_m) || 25, in_rhino = d.vehicle === 'RHINO';
  d.hold = (d.holds || []).find((row) => row.name === (d.vehicle === 'SHIP' ? 'SHIP' : 'RHINO')) || null;
  const rigs = d.rigs = (d.rigs || []).map((rig) => {
    const since = known(rig.fill_from) ? rig.fill_from : now - (rig.age_s || 0), busy = Boolean(rig.collecting), gone = Math.max(0, now - since), ready = !busy && (rig.ready_s ? gone >= rig.ready_s : Boolean(rig.ready));
    return {...rig, busy, ready, gone: busy ? 0 : gone, left: rig.ready_s && !busy ? Math.max(0, rig.ready_s - gone) : null, fill: busy ? .04 : ready ? 1 : rig.ready_s ? Math.min(.99, gone / rig.ready_s) : null};
  });
  const to = (at) => you && at ? way(you, heading, at) : null, span = (at) => Math.hypot(at[0] - you[0], at[1] - you[1]);
  const off = (at) => { const t = to(at); return !t ? '' : span(at) < here ? 'Right here' : `${t.m} ${t.u}${known(heading) ? `, ${aside(t.turn)}` : ''}`; };
  // One you're on that's ready is the one to collect, whatever was next.
  const on = rigs.find((rig) => rig.ready && you && span(rig.at) < here), next = on || rigs.find((rig) => rig.slot === d.next_rig), busy = rigs.find((rig) => rig.busy); if (next) d.next_rig = next.slot;
  const say = (icon, mood, words, note = '', go = null, brief) => ({icon, mood, words, note, go: go?.at ? go : null, brief}), go = (kind, at, tone) => ({kind, at, tone});
  const {hold, survey, ship, next_spot: spot} = d, full = Boolean(hold?.capacity && hold.used >= hold.capacity), lost = (d.too_far || [])[0], target = d.target, ore = d.next_deposit, mother = (d.holds || []).find((row) => row.name === 'SHIP');
  d.full = full; d.shows_spot = Boolean(in_rhino && d.placing && spot?.at);
  d.says = !you ? say('wait', 'plain', 'Waiting for the ground')
    : d.vehicle === 'SHIP' && rigs.length ? say('no', 'stop', rigs.length === 1 ? `Rig ${rigs[0].slot}’s still out` : `${rigs.length} rigs still out`, 'Docking loses them', null, 'Don’t dock')
    : lost ? say('no', 'stop', `Rig ${lost.slot} is ${num(lost.distance / 1000, 1)} km away`, 'Lost at 5 km', go('rig', rigs.find((rig) => rig.slot === lost.slot)?.at, 'red'))
    : d.tracing ? say('turn', 'act', 'Drive round it', d.tracing.length > 8 ? `${far(span(d.tracing[0]))} to the start` : 'Back to the start')
    // It goes over to your ship from beside her: going aboard would lose the rigs. Called back, she's there but nobody says where.
    : in_rhino && full ? mother?.capacity && !mother.partial && mother.used >= mother.capacity ? say('no', 'stop', 'Both holds full', 'No room in the ship', null, '')
      : ship?.at && span(ship.at) >= BESIDE_M ? say('turn', 'act', 'Transfer to your ship', off(ship.at), go('ship', ship.at, 'gold'), far(span(ship.at)))
      : ship?.at || d.ship_there ? say('yes', 'act', 'Transfer to your ship', 'Request to board first', null, 'Request to board') : say('no', 'stop', 'Call your ship', 'Then transfer the cargo', null, 'Then transfer')
    : busy ? say('wait', 'act', `Collecting rig ${busy.slot}`, hold?.capacity ? `Room for ${num(hold.capacity - hold.used)} t` : '')
    : next?.ready ? say('yes', 'go', in_rhino ? `Collect rig ${next.slot}` : `Rig ${next.slot} is ready`, off(next.at), go('rig', next.at, 'green'), far(span(next.at)))
    : d.shows_spot ? spot.here ? say('yes', 'go', spot.pin ? `Rig ${spot.pin} goes here` : 'Rig OK here', `Rig ${spot.pin || rigs.length + 1} of ${spot.pin ? d.plan.length : 6}`)
      : say('turn', 'act', spot.pin ? `Rig ${spot.pin} goes next` : d.radar?.state === 'close' ? 'Too close, move on' : 'Room for another', off(spot.at), go('spot', spot.at, 'green'), far(span(spot.at)))
    : next ? say('wait', 'plain', next.left === null ? `Rig ${next.slot} next` : `Rig ${next.slot} next, ${clock(next.left)}`, off(next.at), go('rig', next.at, 'state'), far(span(next.at)))
    : survey && !survey.edge ? survey.edge_ok ? say('yes', 'go', 'Mark its edge here', `${far(survey.centre_m)} out`, null, far(survey.centre_m)) : say('turn', 'act', 'Drive out to its edge', known(survey.centre_m) ? `${far(survey.centre_m)} so far` : '')
    : survey?.next?.at ? say('turn', 'act', 'Sweep here next', off(survey.next.at), go('sweep', survey.next.at, 'state'), far(span(survey.next.at)))
    : ore ? say('turn', 'act', `${ore.commodity} next`, off(ore.at), go('deposit', ore.at, 'state'), far(span(ore.at)))
    : target?.at ? say('turn', 'act', `To ${target.label || 'your target'}`, off(target.at), go('target', target.at, 'green'), far(span(target.at)))
    : in_rhino ? say('wait', 'plain', 'No rigs down', `${num(d.spacing_m)} m between them`)
    : ship?.at ? say('turn', 'plain', 'To your ship', off(ship.at), go('ship', ship.at, 'state'), far(span(ship.at))) : say('wait', 'plain', 'Nothing marked here');
  return d;
}
