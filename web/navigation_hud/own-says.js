// What the overlays with a window of their own say (6.0.1), each about one thing: the trip, the station, the star ahead, the rock,
// the hold. Work that goes on while you fly (a trip, a trade run, a site, your carrier, Powerplay) says what it would on the HUD,
// with its own foot; the rest is here. The facts are dashboard_overlay_moments_mixin.py's, and a reading Elite hasn't given is left
// out. Their lists are whole: nothing's counted instead of shown (hud.js sets a long one tighter). The HUD beside one of these
// leaves out what it says (says.js, `beside`).
import * as W from '../assets/holo/words.js';
import {airWords, clock, credits, esc, known, metres, num, plural, scoopWords, sentence, soon, three, turnWords, warmth} from '../assets/holo/words.js';
import {lookOf} from '../assets/holo/world-looks.js';
import {b, build, carrier, cr, dontBoard, dot, joined, listed, low, power, rhino, rock, rockForm, sale, services, ships, starWords, suitKind, titled, trade, trek} from './says.js';

const parts = (...all) => all.filter(Boolean), row = (name, words, note = '', tone = '') => ({name, words, note, tone}), clamp = (v, a = 0, z = 1) => Math.max(a, Math.min(z, v));
// One with room for its list under it.
const long = (c) => ['tall', 'compact'].includes(c.m.size);
// "MARK THE SURVEY CENTRE", as anyone would write it.
const spoken = (text) => sentence(String(text || '').toLowerCase()).replace(/\brhino\b/gi, 'Rhino').replace(/\bdss\b/gi, 'DSS').replace(/settings › (\w)/i, (x, first) => `Settings › ${first.toUpperCase()}`).replace(/\bkm\b|\bg\b/gi, (x) => x.toLowerCase()).replace(/\b(ctrl|alt|shift|win|num|f\d+)(?=\+)|(?<=\+)[a-z]\w*/gi, sentence);
const compassed = (way) => ({N: 'north', S: 'south', E: 'east', W: 'west', NE: 'north-east', NW: 'north-west', SE: 'south-east', SW: 'south-west'}[String(way || '').toUpperCase()] || String(way || ''));

// ---- The station you're at ------------------------------------------------------------------------------------------------
function place(c) {
  const p = c.f.port || {}, selling = (p.to_sell || []).filter((x) => x.here), total = selling.reduce((sum, x) => sum + (x.cr || 0), 0), names = services(p), [ls, unit] = /^([\d.,]+)\s*(\w+)/.exec(String(p.distance || ''))?.slice(1) || [];
  const figure = total ? {label: 'Data to sell, cr', figure: credits(total), sub: selling.length > 1 ? sentence(selling.map((x) => `${sale(x).name.toLowerCase()} ${credits(x.cr)}`).join(', ')) : c.f.samples && selling[0].label === 'Organic data' ? plural(c.f.samples, 'sample') : sale(selling[0]).name}
    : p.missions ? {label: 'To hand in here', figure: num(p.missions), unit: p.missions === 1 ? 'mission' : 'missions', sub: ''} : ls ? {label: 'From the star', figure: ls, unit: sentence(unit.toLowerCase()), sub: p.type || ''} : {label: 'You’re at', figure: p.type || 'A station', big: 'words', sub: ''};
  const said = total ? {icon: 'yes', mood: 'go', words: 'They’ll buy your data', note: selling.map((x) => x.label === 'Organic data' ? 'Vista Genomics' : 'Universal Cartographics').join(' and ')} : p.missions ? {icon: 'yes', mood: 'go', words: 'Missions to hand in', note: 'On the mission board'}
    : (p.to_sell || []).length ? {icon: 'no', mood: 'plain', words: 'Nobody here buys data', note: 'You’re still carrying yours'} : {icon: 'yes', mood: 'plain', words: 'Nothing to hand in', note: p.state ? sentence(p.state.toLowerCase()) : ''};
  const model = W.drawnAs(`${p.type || ''}`, c.f.place === 'orbital' ? 'slot' : c.f.place), run = /^fleet ?carrier$/i.test(p.faction || '') ? p.own ? 'You' : 'Its commander' : p.faction;
  // With a list under it, that has everything they have, so the row above says what else there is to know.
  const open = long(c), far = p.distance && figure.label !== 'From the star' ? p.distance : '';
  return {key: 'place', tone: 'accent', state: p.own ? 'Your carrier' : 'Station', where: p.named || p.name || 'Docked', about: parts(p.named ? joined(p.name, low(p.type)) : p.type, p.state ? sentence(p.state.toLowerCase()) : '', p.system), ...figure, facts: [], call: said,
    strips: [['words', {name: 'Run by', words: run ? [b(run), p.government ? esc(p.government) : ''].filter(Boolean).join(dot) : 'Not said'}], open ? ['words', {name: 'Pads', parts: parts(p.pads ? b(p.pads) : 'Not said', far ? `${esc(far)} out` : '')}] : ['words', {name: 'They have', words: names.length ? listed(names) : 'Nothing listed'}]],
    foot: parts(open || !p.pads ? null : {name: 'Pads', words: p.pads}, open || !far ? null : {name: 'From the star', words: far}, open || !p.pads && !far ? {name: 'Allegiance', words: p.allegiance || 'None'} : null), chips: [],
    list: {title: 'Here', rows: parts(...(p.to_sell || []).map(sale), p.missions ? row('Missions', `${num(p.missions)} to hand in`, 'Mission board', 'go') : null, p.economy ? row('Economy', p.economy) : null, p.system ? row('System', p.system) : null)},
    also: [{title: 'They have', ...(names.length ? {text: names.join(' · ')} : {rows: [row('Nothing listed', '')]})}, names.length && services(p, false).length ? {title: 'Not here', text: services(p, false).join(' · ')} : null], scene: {stage: 'place', form: model, model, ground: c.f.place === 'surface'}};
}

// ---- The star you're jumping to, or have just reached ------------------------------------------------------------------------
const noted = (x) => row(x.by ? `${x.text} (${x.by})` : x.text, '');
const PORTS = [['starports', 'starport'], ['outposts', 'outpost'], ['settlements', 'settlement'], ['carriers', 'fleet carrier']];
// Whoever EDSM says found it: you, when your own upload put your name there (6.0.3).
const finder = (k) => k.mine ? 'You' : `Cmdr ${k.found_by}`;
function ahead(c) {
  const f = c.f, to = f.to || {}, k = f.known, name = to.name || 'The next star', there = f.phase === 'arrival', ports = PORTS.filter(([key]) => k?.ports?.[key]), way = f.way, on = way?.stops[1]?.name === to.name, traffic = k?.traffic || {};
  // 6.0.3: you've been there before, from your own travel history, whatever EDSM knows of it.
  const been = f.been, before = been ? `You were here ${been.when}` : '';
  const away = f.heard === 'away', figure = !k ? {label: 'What’s known of it', figure: away ? 'Nothing yet' : 'Asking EDSM', big: 'words', sub: ''}
    : !k.logged ? been ? {label: 'You were here', figure: sentence(been.when), big: 'words', sub: 'Not on EDSM'} : {label: 'On EDSM', figure: 'Nobody yet', big: 'words', sub: 'It could be yours', figureMood: 'go'}
    : traffic.total ? {label: 'Ships this week', figure: num(traffic.week), sub: `${num(traffic.total)} ever`} : {label: 'Found by', figure: k.found_by ? finder(k) : 'Somebody', big: 'words', sub: k.found_at ? titled(k.found_at) : ''};
  // What to know of the place. On its own, without the HUD to say whether you can scoop, it says that instead.
  const said = f.alone && to.star ? {icon: to.scoop ? 'yes' : 'wait', mood: to.scoop ? 'go' : 'plain', words: scoopWords({scoop: to.scoop ?? null}), note: known(to.ly) ? `${num(to.ly, 1)} ly` : ''}
    : !k ? {icon: 'wait', mood: 'plain', words: away ? 'EDSM isn’t answering' : 'Nothing heard yet', note: ''}
      : !k.logged ? been ? {icon: 'yes', mood: 'plain', words: before.length <= SAID_LETTERS ? before : 'You’ve been here', note: 'Nobody’s logged it on EDSM', less: ['You’ve been here', 'Not on EDSM']} : {icon: 'yes', mood: 'go', words: 'Nobody’s logged it', note: 'You could be the first'}
      : k.criminal ? {icon: 'no', mood: 'act', words: 'A criminal system', note: k.faction || ''}
      : k.faction ? {icon: 'yes', mood: 'plain', words: `Run by ${k.faction}`, note: W.secured(k.security), less: [k.faction, k.security ? sentence(k.security.toLowerCase()) : '']} : k.found_by ? {icon: 'yes', mood: 'plain', words: k.mine ? 'Found by you' : `Found by Cmdr ${k.found_by}`, note: k.found_at ? titled(k.found_at) : ''} : {icon: 'yes', mood: 'plain', words: 'Somebody’s been', note: ''};
  return {key: 'ahead', tone: 'hud', state: there ? 'You’re here' : 'The star ahead', where: name, star: to.star || '', about: parts(to.star ? starWords(to.star) : '', f.region ? {text: there ? `Now in ${f.region}` : `In ${f.region}`, tone: 'go'} : '', ...(f.notes || []).map((x) => x.text)), ...figure, facts: traffic.day ? [[`${b(num(traffic.day))} today`]] : [], call: said,
    strips: [f.alone && way ? ['line', way] : ['words', {name: 'Who found it', words: k?.found_by ? [b(finder(k)), k.found_at ? esc(titled(k.found_at)) : ''].filter(Boolean).join(dot) : k && !k.logged ? 'Nobody yet' : 'Not known'}], ['words', {name: 'Places to dock', parts: ports.length ? ports.map(([key, one]) => esc(plural(k.ports[key], one))) : [k ? 'None known' : 'Not known']}]],
    foot: parts(k?.updated ? {name: 'Last heard of', words: titled(k.updated)} : {name: 'From', words: 'EDSM'}, f.alone && on && way.jumps > 1 ? {name: 'After this', words: plural(way.jumps - way.stops[1].jumps, 'jump')} : null), chips: [],
    list: {title: `About ${name}`, rows: parts(to.star ? row('Star', starWords(to.star), f.alone ? to.scoop ? 'Scoop' : to.scoop === false ? 'No scoop' : '' : '', to.scoop ? 'go' : '') : null,
      been ? row('You were here', sentence(been.when), been.count > 1 ? `${num(been.count)} times` : '') : null, k && !k.logged ? row('EDSM', 'Nobody’s logged it', '', been ? '' : 'go') : k?.found_by ? row('First found by', finder(k), k.found_at ? titled(k.found_at) : '') : null,
      k?.logged ? ships(k.traffic) : null, k?.criminal ? row('Criminal system', k.faction || '', '', 'warm') : k?.security ? row('Security', sentence(k.security.toLowerCase()), k.government) : k?.government ? row('Government', k.government) : null, !k?.criminal && k?.faction ? row('Run by', k.faction, k.allegiance) : k?.allegiance ? row('Allegiance', k.allegiance) : null,
      ...ports.map(([key, one]) => row(sentence(`${one}s`), num(k.ports[key]))), f.region ? row(there ? 'You’re in' : 'You’ll be in', f.region, '', 'go') : null, ...(f.notes || []).map(noted))},
    scene: {stage: 'star', target: to.star, form: `${to.star}|${!k || k.logged}|${Boolean(been)}`, fresh: Boolean(k && !k.logged && !been), ports: ports.reduce((sum, [key]) => sum + k.ports[key], 0)}};
}

// ---- The rock you last prospected ----------------------------------------------------------------------------------------------
function prospected(c) {
  const m = rock(c), d = c.f.rock || {}, k = d.rock || {}, r = W.rockShare(d), want = r.lead, left = known(k.remaining) ? Number(k.remaining) : null, got = c.f.refined || [], others = (k.ores || []).filter(([name]) => name !== want);
  return {...m, state: 'Prospected', facts: [], about: [], where: c.f.place?.ring || c.system, strips: [['words', {name: others.length && want ? 'With it' : 'In it', parts: (others.length ? others : k.ores || []).slice(0, 4).map(([name, part]) => `${esc(name)} ${b(`${num(part, 1)}%`)}`)}], known(left) ? ['bar', {name: 'Left in it', v: left, fill: left < 10 ? 'red' : 'green', words: `${num(left)}%`, note: got.length ? `${num(got.reduce((sum, x) => sum + x.t, 0))} t out of it` : ''}] : ['words', {name: 'Left in it', words: 'Not said'}]],
    foot: parts(known(d.limpets) ? {name: 'Limpets', words: num(d.limpets), tone: d.limpets <= 5 ? 'bad' : ''} : null, {name: 'This run', words: `${num(d.refined || 0)} t${d.rocks?.length > 1 ? `, ${num(d.rocks.length)} rocks` : ''}`}), chips: [],
    // How much is in it and how much is left are above.
    list: m.list && {...m.list, rows: m.list.rows.filter((x) => !['Content', 'Refined from it'].includes(x.name))}, also: [got.length > 1 ? {title: 'Out of it so far', rows: got.map((x) => row(x.name, `${num(x.t)} t`, '', 'go'))} : null], scene: rockForm(d.seed, r.leadShare)};
}

// ---- What's in the ground -------------------------------------------------------------------------------------------------------
// "Rocky World [silicate]": the forecast's own name for it, in plain words.
const groundly = (kind) => { const [, world, with_] = /^(.*?)(?:\s*\[(.*)\])?$/.exec(String(kind || '')); return sentence(joined(world.toLowerCase(), with_ || '')); };
// Your saved sites: how far, what's left of each, and what you found there.
const sites_ = (saved) => saved?.length ? {title: 'Your sites here', rows: saved.flatMap((y) => parts(row(y.name, known(y.distance_m) ? metres(y.distance_m).join(' ') : '', sentence(low(y.left))), y.holds?.length || y.amount || y.density ? row(sentence(joined(...(y.holds || []), y.amount ? `${low(y.amount)} amount` : '', y.density ? `${low(y.density)} density` : '')), '') : null))} : null;
function ground(c) {
  const p = c.f.place || {}, at = known(p.lat) && known(p.lon) ? row(`${num(p.lat, 4)}°, ${num(p.lon, 4)}°`, known(p.heading) ? `Heading ${three(p.heading)}` : '') : null;
  const f = {...c.f, kind: groundly(c.f.kind)}, w = f.world || {}, x = w.facts || {}, g = f.ground || {}, best = g.best || [], first = best[0], rare = (g.materials || []).filter((y) => y.rare), t = f.target, sites = Number(g.sites) || 0;
  const stuff = [...(g.materials || [])].sort((y, z) => Number(z.rare) - Number(y.rare) || z.percent - y.percent);
  const figure = sites ? {label: 'Mining sites', figure: num(sites), sub: f.kind || 'For the Rhino'} : rare.length ? {label: 'Rarest here', figure: rare[0].name, big: 'words', sub: `${num(rare[0].percent, 1)}% of the ground`} : stuff.length ? {label: 'Materials', figure: num(stuff.length), sub: ''} : {label: 'Its ground', figure: f.kind || 'Not known yet', big: 'words', sub: ''};
  const said = first ? {icon: 'aim', mood: 'go', words: first.name.length > 24 ? sentence(low(first.name)) : `Likely: ${low(first.name)}`, note: first.name.length > 24 ? 'Likely' : joined(known(first.share) && first.name.length < 22 ? `${num(first.share)}% of sites` : '', first.value ? `${credits(first.value)} a t` : ''), brief: first.value ? `${credits(first.value)} a t` : ''} : rare.length ? {icon: 'yes', mood: 'go', words: `${plural(rare.length, 'rare material')}`, note: rare.map((y) => y.name).join(', ')} : stuff.length ? {icon: 'yes', mood: 'plain', words: 'Nothing rare', note: ''} : {icon: 'wait', mood: 'plain', words: 'Scan it to see', note: ''};
  return {key: 'ground', tone: 'yellow', state: 'In the ground', where: w.body || c.system, about: parts(x.class, f.kind, low(airWords({body: x}))), ...figure, facts: [], call: said,
    strips: [best.length ? ['words', {name: 'For the Rhino', parts: best.slice(0, 3).map((y) => `${esc(y.name)}${y.value ? ` ${b(credits(y.value))}` : ''}`)}] : ['words', {name: 'For the Rhino', words: sites ? 'Not known yet' : 'No mining sites'}], ['words', {name: 'Materials', parts: stuff.length ? stuff.slice(0, 4).map((y) => `${esc(y.name)} ${b(`${num(y.percent, 1)}%`)}`) : ['Not scanned yet']}]],
    foot: parts(known(x.gravity_g) ? {name: 'Gravity', words: `${num(x.gravity_g, 2)} g`, tone: x.gravity_g >= 2 ? 'warm' : ''} : {name: 'Scanned', words: 'Not yet'}, known(x.temperature_k) ? {name: 'Outside', words: `${warmth(x.temperature_k)}°C`} : null), chips: [],
    list: {title: sites ? `For the Rhino, ${plural(sites, 'mining site')} here` : 'For the Rhino', rows: best.map((y) => row(y.name, y.value ? `${credits(y.value)} a t` : '', known(y.share) ? `${num(y.share)}% of sites` : ''))},
    also: [f.seen && best.length ? {title: 'From others’ finds', rows: [row('Ground like this', plural(f.seen, 'find'))]} : null, sites_(g.saved), {title: 'Materials', cols: 2, rows: stuff.map((y) => ({name: y.name, words: `${num(y.percent, 1)}%`, tone: y.rare ? 'warm' : ''}))},
      x.volcanism ? {title: 'Volcanism', rows: [row(sentence(low(x.volcanism).replace(/ volcanism$/i, '')), '')]} : null, at ? {title: 'You’re at', rows: parts(at, t ? row(`To ${t.label}`, metres(t.distance_m).join(' '), known(t.turn) ? turnWords(t.turn) : '', 'go') : null)} : null],
    scene: {stage: 'globe', form: `${w.body}|${sites}`, world: {look: lookOf(x.class), name: w.body || 'ground', air: x.atmosphere, lava: /magma/i.test(x.volcanism || '') ? 1 : 0, known: Boolean(x.class)}, sites, ore: Boolean(best.length)}};
}

// ---- The way to your planet waypoint ---------------------------------------------------------------------------------------------
const at_ = (lat, lon) => known(lat) && known(lon) ? `${b(`${num(lat, 4)}°`)} ${b(`${num(lon, 4)}°`)}` : '';
function waypoint(c) {
  const d = c.f.waypoint || {}, [far, unit] = known(d.distance_m) ? metres(d.distance_m) : ['', ''], there = known(d.distance_m) && d.distance_m <= 25, turn = d.heading_delta, down = known(d.altitude_m) && d.distance_m ? Math.atan2(d.altitude_m, d.distance_m) * 180 / Math.PI : null, pace = d.closing_mps, name = d.target_label || 'Your target';
  const note = there ? name : !known(pace) ? '' : pace > .5 ? `Closing at ${num(pace)} m/s` : pace < -.5 ? 'Going away from it' : 'Not moving';
  return {key: 'waypoint', tone: 'accent', state: 'Waypoint', where: d.body_short ? (/^[A-Z\d ]{1,8}$/i.test(d.body_short) ? `Body ${d.body_short}` : d.body_short) : c.system, about: parts(c.system), label: name, figure: far, unit, sub: there ? 'You’re there' : d.eta_s && pace > .5 ? `About ${soon(d.eta_s)}` : known(d.bearing) ? `Bearing ${three(d.bearing)}` : '', figureMood: there ? 'go' : '', facts: down >= 1 && !there ? [[`${b(`${num(down)}°`)} down`, down > 60 ? 'warm' : '']] : [],
    call: there ? {icon: 'yes', mood: 'go', words: 'You’re there', note: name} : known(turn) ? {icon: Math.abs(turn) < 12 ? 'yes' : 'turn', mood: Math.abs(turn) < 12 ? 'go' : 'act', words: turnWords(turn), note} : {icon: 'turn', mood: 'act', words: `Bearing ${three(d.bearing)}`, note},
    strips: [['words', {name: 'It’s at', words: `${at_(d.target_lat, d.target_lon)}${known(d.bearing) ? ` &nbsp;bearing ${b(three(d.bearing))}` : ''}`}], ['words', {name: 'You’re at', words: at_(d.current_lat, d.current_lon) ? `${at_(d.current_lat, d.current_lon)}${known(d.heading) ? ` &nbsp;heading ${b(three(d.heading))}` : ''}` : 'Not known'}]],
    foot: parts(known(d.altitude_m) ? {name: 'Height', words: metres(d.altitude_m).join(' ')} : null, known(c.f.facts?.gravity_g) ? {name: 'Gravity', words: `${num(c.f.facts.gravity_g, 2)} g`} : null, {name: 'You’re', words: {foot: 'on foot', srv: `in the ${sentence(c.f.vehicle || 'SRV')}`, fighter: 'in the fighter', passenger: 'a passenger'}[d.mode] || (d.landed ? 'landed' : 'in your ship')}), chips: [], list: null,
    scene: {stage: 'way', form: `${d.mode}${c.f.vehicle}`, mode: d.mode, vehicle: c.f.vehicle || 'srv', suit: suitKind({name: c.f.suit}), heading: d.heading, bearing: d.bearing, distance: d.distance_m, there, goal: name}};
}

// ---- Your rigs, and the work on the ground -----------------------------------------------------------------------------------------
// What the app says of where the next rig can go (surface_map.rig_words), as anyone would.
const radarSays = (text) => { const [, pin, far] = /^RIG P(\d*) (.+?) ·/.exec(text) || []; return /^TOO CLOSE/.test(text) ? ['Too close for another', 'warm'] : /^NO ROOM/.test(text) ? ['No room for a rig here', 'bad'] : /JUST$/.test(text) ? ['Only just room here', 'warm'] : far ? [`${pin ? `Spot ${pin} of your plan` : 'The next spot'} is ${far.toLowerCase()} off`, ''] : [/^RIG OK/.test(text) ? 'There’s room here' : spoken(text), '']; };
function rigs(c) {
  const f = c.f, t = f.tracker || {}, part = t.sections || {}, on = new Set(part.sections || []), home = t.aboard, m = home ? aboard(c, home) : rhino(c), survey = t.survey || {}, guide = on.has('guide') ? part.guide : null, spot = on.has('deposit') ? part.deposit : null, near = spot?.near, way = (far, compass) => known(far) ? `${metres(far).join(' ')}` : '';
  const facing = (bearing) => known(bearing) && known(part.heading) ? low(turnWords(W.turnTo(part.heading, bearing))).replace('turn ', '') : known(bearing) ? `bearing ${three(bearing)}` : '';
  const found = parts(survey.tracing ? row('Tracing the deposit', '', 'Drive back to the start', 'warm') : null, survey.survey?.edge ? row('Survey', `${num(Math.floor(survey.survey.percent || 0))}% swept`, survey.survey.next ? `Next stop ${way(survey.survey.next.distance)} ${compassed(survey.survey.next.compass)}` : 'All of it', survey.survey.next ? '' : 'go') : survey.survey ? row('Survey', `Centre ${way(survey.survey.centre_m)}`, survey.survey.edge_ok ? 'Mark the edge there' : 'Drive to its edge') : null,
    survey.plan ? row('Your plan', `${num(survey.plan.filled)} of ${num(survey.plan.pins)} down`, survey.plan.next ? survey.plan.next.distance < 20 ? 'The next is here' : `Next ${way(survey.plan.next.distance)} ${compassed(survey.plan.next.compass)}` : '') : null, survey.patch ? row('Best patch', survey.patch.distance < 40 ? 'Here' : way(survey.patch.distance), joined(survey.patch.distance < 40 ? '' : compassed(survey.patch.compass), survey.patch.rigs ? plural(survey.patch.rigs, 'rig') : ''), 'go') : null,
    survey.deposits?.next ? row(`Next: ${low(survey.deposits.next.commodity)}`, way(survey.deposits.next.distance), compassed(survey.deposits.next.compass)) : null, survey.rig_spot && survey.rig_spot.distance >= 10 ? row('Next rig spot', way(survey.rig_spot.distance), compassed(survey.rig_spot.compass)) : null, survey.circle ? survey.circle.room >= 0 ? row('Planning circle', `${way(survey.circle.room)} left`, '') : row('Outside your planning circle', way(-survey.circle.room), '', 'warm') : null);
  const here = near ? near.rig ? parts(row(`Rig ${near.rig}${near.commodity ? `, ${low(near.commodity)}` : ''}`, way(near.distance), facing(near.bearing)), near.tonnes ? row('Refined', `${num(near.tonnes)} t`, near.value ? `about ${cr(near.value)}` : '') : null, row('This deposit', 'Not marked yet', ''))
    : parts(row(near.commodity || 'A deposit', way(near.distance), facing(near.bearing), near.depleted ? '' : 'go'), near.depleted ? row('Mined out', near.regrowth ? spoken(near.regrowth) : '', '', near.due ? 'warm' : '') : row('What’s in it', joined(near.amount ? String(near.amount).toLowerCase() : '', near.density ? `${String(near.density).toLowerCase()} density` : '') || 'Not marked', near.rigs ? `Room for ${plural(near.rigs, 'rig')}` : ''), near.value ? row('Worth about', cr(near.value)) : null) : spot ? [row('None marked within 500 m', '')] : [];
  // The rig radar's word, where the line above hasn't said it: it matters as each rig goes down.
  const radar = home ? '' : String(part.radar?.words || ''), spot_ = /^(TOO|NO|.*JUST$)/.test(radar) ? radarSays(radar) : null, order = t.order || [];
  if (m.list && order.length > 1 && !home) m.list = {...m.list, side: `Collect ${order.join(', ')}`};
  // Going aboard would lose them: that's said before where the next can go.
  const stay = home ? [] : dontBoard(W.rigRound(f.rhino || {}, c.now)), gone = f.far, loud = gone ? {icon: 'alarm', mood: 'stop', words: `Rig ${gone.slot} too far`, note: `${num(gone.distance / 1000, 1)} km, it’s lost at 5`, loud: true} : null;
  return {...m, key: 'rigs', state: home ? 'Back aboard' : 'Your rigs', call: loud || m.call, strips: home || t.holds?.length ? m.strips : [m.strips[0], ['words', {name: 'Outside', words: known(f.rhino?.body?.temperature_k) ? `${b(`${warmth(f.rhino.body.temperature_k)}°C`)}${known(f.rhino.body.gravity_g) ? `${dot}${b(`${num(f.rhino.body.gravity_g, 2)} g`)}` : ''}` : 'Not scanned yet'}]], chips: parts(part.hazard && !gone ? [spoken(part.hazard.split('·')[0]), 'bad'] : null, ...stay, stay.length || guide?.detail === radar && long(c) ? null : spot_, ...(part.hazard && !gone ? [] : (m.chips || []).slice(stay.length))),
    foot: home ? m.foot : parts(...m.foot, spot?.refined ? {name: 'Refined here', words: `${num(spot.refined)} t`} : null),
    list: guide && !home ? {title: `Step ${num(guide.step)} of ${num(guide.total)}`, side: guide.next ? `Then: ${low(spoken(guide.next))}` : '', rows: parts(row(spoken(guide.title), '', guide.key ? /NO KEY/.test(guide.key) ? 'No key set' : guide.key : '', 'go'), gone ? null : row(radar && guide.detail === radar ? radarSays(radar)[0] : guide.detail === guide.detail.toUpperCase() ? spoken(guide.detail) : guide.detail, ''))} : m.list,
    also: [guide && !home ? m.list : null, here.length && !home ? {title: 'The deposit here', side: known(part.signal) ? `Mining location ${part.signal}` : '', rows: here} : null, found.length && !home ? {title: 'The survey', rows: found} : null, ...(home ? m.also : (m.also || []).filter((x) => x?.title !== 'The ground here')), t.hint && !home ? {title: 'First', rows: [row(spoken(t.hint), '')]} : null], scene: {...m.scene, stage: 'rhino', form: m.scene.vehicle}};
}
// Back in the ship: what the run gave, and the rigs going aboard lost.
function aboard(c, d) {
  const lost = d.lost || [], taken = d.taken || [], holds = (c.f.tracker?.holds || []).filter((x) => x.capacity), ship = holds.find((x) => x.name === 'SHIP') || holds[0];
  return {key: 'rigs', tone: 'accent', where: c.f.place?.body || c.system, about: parts(d.site?.name), label: 'This run gave', figure: num(d.refined_t || 0), unit: 't', sub: d.minutes >= 1 ? `In ${num(d.minutes)} min` : '', figureMood: d.refined_t ? 'go' : '', facts: d.tph ? [[`${b(num(d.tph))} t an hour`]] : [],
    call: lost.length ? {icon: 'alarm', mood: 'stop', words: lost.length > 1 ? `${num(lost.length)} rigs were lost` : `Rig ${lost[0].slot} was lost`, note: 'Still out when you went aboard'} : {icon: 'yes', mood: 'go', words: 'Every rig’s in', note: ''},
    strips: [ship ? ['bar', {name: ship.partial ? 'This trip' : 'Hold', v: ship.used / ship.capacity * 100, fill: ship.free === 0 ? 'red' : 'orange', words: `${num(ship.used)} of ${num(ship.capacity)} t`, note: ship.partial ? '' : `${num(ship.free)} t free`}] : ['words', {name: 'Hold', words: 'Not read yet'}], ['words', {name: 'You took', parts: taken.length ? taken.slice(0, 3).map((x) => `${esc(x.commodity)} ${b(`${num(x.t)} t`)}`) : ['Nothing']}]],
    foot: parts({name: 'Rigs', words: lost.length ? `${num(lost.length)} lost` : 'All in', tone: lost.length ? 'bad' : 'go'}, d.history ? {name: 'Run', words: `${num(d.history.run)} here`} : null), chips: [], list: {title: 'What you took', rows: taken.map((x) => row(x.commodity, `${num(x.t)} t`))},
    also: [lost.length ? {title: 'Lost', rows: lost.map((x) => row(`Rig ${x.slot}${x.commodity ? `, ${low(x.commodity)}` : ''}`, known(x.distance_m) ? `${metres(x.distance_m).join(' ')} off` : '', '', 'bad'))} : null, {title: 'The site', rows: parts(d.site ? row(d.site.name, known(d.site.swept) ? `${num(Math.floor(d.site.swept))}% swept` : 'Saved') : null, d.history?.best_tph ? row('Best run before', `${num(d.history.best_tph)} t an hour`) : null)}, d.next ? {title: 'Next', text: d.next} : null],
    scene: {...rhino(c).scene, vehicle: 'ship', home: null}};
}

// ---- What's been heard in this system -------------------------------------------------------------------------------------------------
const HEARD = {uss: 'unknown signal', phenomena: ['phenomenon', 'phenomena'], titan: 'titan', poi: ['point of interest', 'points of interest'], tourist: 'tourist beacon', megaship: 'megaship', combat: 'conflict zone', res: 'extraction site', station: 'station', outpost: 'outpost', installation: 'installation', beacon: 'nav beacon', signal: 'signal'};
const heardOf = (x) => { const [one, many] = [].concat(HEARD[x.kind] || String(x.name || 'signal').toLowerCase()); return plural(x.count, one, many); };
// Carriers go by name while there's a handful. Deciat can have 120 of them: there they're counted, and only yours is named.
const CARRIERS_NAMED = 12;
function signals(c) {
  const f = c.f, fleet = f.carriers, few = fleet && fleet.count <= CARRIERS_NAMED, all = f.signals || [], first = all[0], bad = f.threat, left = f.unresolved, say = (x) => x.until ? `${clock(Math.max(0, x.until - c.now / 1000))} left` : x.faction || (x.label && !x.name.toLowerCase().includes(x.label.toLowerCase()) ? x.label : x.detail || '');
  const figure = bad ? {label: 'Threat', figure: num(bad), sub: `${plural(f.named, 'signal')} here`, figureMood: bad >= 3 ? 'stop' : 'act'} : {label: 'Signals here', figure: num(f.named), sub: left ? `${num(left)} ${f.bodies_done ? 'to tune to' : 'to resolve'}` : f.honked ? 'That’s all of them' : 'Honk for the full count'}, worth = first && (first.threat || first.until || !['station', 'outpost', 'installation', 'megaship', 'beacon'].includes(first.kind));
  return {key: 'signals', tone: bad >= 3 ? 'red' : 'accent', state: 'Signals', where: c.system, about: (f.groups || []).map(heardOf), ...figure, facts: bad && left ? [[`${b(num(left))} to resolve`]] : [],
    call: worth ? {icon: first.threat >= 3 ? 'alarm' : 'aim', mood: first.threat >= 3 ? 'stop' : 'act', words: first.name, note: joined(first.threat ? `Threat ${num(first.threat)}` : '', say(first))} : first ? {icon: 'yes', mood: 'plain', words: 'Nothing unusual', note: first.name} : left ? {icon: 'wait', mood: 'plain', words: `${plural(left, 'signal')} to resolve`, note: 'In the full spectrum scan'} : {icon: 'yes', mood: 'plain', words: 'Quiet here', note: ''},
    strips: [['words', {name: 'Here', parts: (f.groups || []).length ? f.groups.map((x) => esc(heardOf(x)).replace(/^[\d,]+/, (n) => `<b>${n}</b>`)) : ['Nothing named yet']}], few ? ['words', {name: 'Carriers', parts: fleet.names.slice(0, 3).map(esc)}] : ['words', {name: 'To resolve', words: known(left) ? left ? `${b(num(left))}${f.bodies_done ? ', and the bodies are done' : ' in the full spectrum scan'}` : 'None' : 'Honk to count them'}]],
    foot: parts({name: 'Carriers', words: fleet ? num(fleet.count) : 'None heard'}, f.honked ? null : {name: 'Full count', words: 'Honk for it'}), chips: [],
    list: {title: 'Signals here', rows: all.map((x) => row(x.name, x.threat ? `Threat ${num(x.threat)}` : x.count > 1 ? `×${num(x.count)}` : '', say(x), x.threat >= 3 ? 'bad' : x.threat ? 'warm' : ''))},
    also: [few ? {title: plural(fleet.count, 'fleet carrier'), text: fleet.names.join(' · ')} : fleet?.yours?.length ? {title: plural(fleet.count, 'fleet carrier'), text: `${fleet.yours.join(' and ')}, yours`} : null], scene: {stage: 'scope', form: all.map((x) => x.kind + x.threat + x.count).join(), blips: all.flatMap((x) => Array.from({length: Math.min(6, x.count)}, () => ({kind: x.kind, threat: x.threat}))), carriers: Math.min(12, fleet?.count || 0), unresolved: Math.min(24, left || 0)}};
}

// ---- A world that pulls hard ---------------------------------------------------------------------------------------------------------------
function heavy(c) {
  const d = c.f.gravity || {}, x = c.f.world || {}, s = c.f.yours || {}, over = known(d.g) && d.threshold ? d.g / d.threshold : null, close = d.phase === 'final', high = known(d.altitude_m) ? metres(d.altitude_m).join(' ') : '', fast = known(d.descent_mps) && d.descent_mps > 1 ? `${num(d.descent_mps)} m/s` : '', bad = d.severity === 'critical' || close;
  return {key: 'heavy', tone: bad ? 'red' : 'yellow', state: 'Heavy world', where: d.body_short ? (/^[A-Z\d ]{1,8}$/i.test(d.body_short) ? `Body ${d.body_short}` : d.body_short) : 'A world', about: parts(x.class, d.system), label: 'It pulls', figure: num(d.g, 2), unit: 'g', sub: known(over) ? `${num(over, 1)} times your limit` : '', figureMood: bad ? 'stop' : 'act', facts: [],
    call: {icon: 'alarm', mood: bad ? 'stop' : 'act', words: close ? 'Slow down' : 'Come down slowly', note: [high ? `${high} up` : '', fast ? `falling at ${fast}` : ''].filter(Boolean).join(', '), brief: fast && close ? `Falling at ${fast}` : high ? `${high} up` : '', loud: close},
    strips: [['bar', {name: 'Your limit', v: clamp((d.g || 0) / (2 * (d.threshold || 1))) * 100, fill: bad ? 'red' : 'yellow', words: `${num(d.threshold, 1)} g`}], ['words', {name: 'Your ship', words: [known(s.shields) ? s.shields ? b('Shields up') : '<em>Shields down</em>' : '', known(s.hull) ? `${b(`${num(s.hull)}%`)} hull` : ''].filter(Boolean).join(dot) || 'Not read yet'}]],
    foot: parts(known(x.temperature_k) ? {name: 'Outside', words: `${warmth(x.temperature_k)}°C`} : {name: 'Scanned', words: 'Not yet'}, x.volcanism && !/^no/i.test(x.volcanism) ? {name: 'Ground', words: sentence(low(x.volcanism).replace(/ volcanism$/i, ''))} : null), chips: [], list: null, scene: {stage: 'heavy', form: d.body, g: d.g, close, world: {look: lookOf(x.class), name: d.body || 'heavy', air: x.atmosphere, lava: /magma/i.test(x.volcanism || '') ? 1 : 0, known: Boolean(x.class)}}};
}

// ---- The hold -------------------------------------------------------------------------------------------------------------------------------------
const limpet = (x) => /^limpets?$/i.test(x.name), moved = (x) => `${x.came > 0 ? '+' : '−'}${num(Math.abs(x.came))} t`;
const stacked = (rows) => rows.map((x) => row(x.name, x.t ? `${num(x.t)} t` : 'None left', x.came ? moved(x) : x.stolen ? x.stolen >= x.t ? 'Stolen' : `${num(x.stolen)} stolen` : x.mission ? x.mission >= x.t ? 'For a mission' : `${num(x.mission)} for a mission` : x.worth ? `about ${cr(x.worth)}` : '', x.stolen ? 'bad' : x.came > 0 ? 'go' : x.mission ? 'warm' : ''));
// Their names, or how many there are when that's too much for a line.
const goodsNamed = (rows) => { const names = rows.map((x) => x.name).join(', '); return names.length <= 30 ? names : `${num(rows.length)} kinds`; };
// What's come aboard in the last few seconds, or gone. Limpets come and go all the time: their own row says so.
function lately(rows) {
  const all = rows.filter((x) => x.came && !limpet(x)), into = all.filter((x) => x.came > 0), out = all.filter((x) => x.came < 0), tonnes = (list) => num(Math.abs(list.reduce((sum, x) => sum + x.came, 0)));
  return all.length ? {icon: 'yes', mood: into.length ? 'go' : 'plain', words: into.length && out.length ? `${tonnes(into)} t in, ${tonnes(out)} t out` : `${tonnes(all)} t ${into.length ? 'came aboard' : 'gone'}`, note: goodsNamed(all)} : null;
}
function hold(c) {
  const d = c.f.hold || {}, rows = (d.rows || []).filter((x) => x.t), most = [...rows].sort((x, y) => y.t - x.t), news = lately(d.rows || []), used = d.used || 0, size = d.size, free = size ? Math.max(0, size - used) : null, full = free === 0, worth = rows.reduce((sum, x) => sum + (x.worth || 0), 0), yours = rows.filter((x) => x.worth).every((x) => x.source === 'yours'), stolen = rows.reduce((sum, x) => sum + (x.stolen || 0), 0), jobs = rows.reduce((sum, x) => sum + (x.mission || 0), 0), limpets = rows.find(limpet), where = d.in === 'Ship' ? '' : d.in, ship = (c.f.others || []).find((x) => x.size && !x.partial), goods = most.filter((x) => x !== limpets);
  const figure = d.none ? {label: 'Cargo racks', figure: 'None fitted', big: 'words', sub: ''} : full ? {label: where ? `The ${where}’s` : 'The hold’s', figure: 'Full', big: 'words', sub: `${num(used)} t aboard`, figureMood: 'stop'} : known(free) ? {label: 'Room for', figure: num(free), unit: 't', sub: used ? `${num(used)} t aboard` : 'All of it'} : {label: 'Aboard', figure: num(used), unit: 't', sub: ''};
  const said = stolen ? {icon: 'no', mood: 'stop', words: `${num(stolen)} t stolen`, note: 'Mind the scanners'} : news || (jobs ? {icon: 'aim', mood: 'act', words: `${num(jobs)} t for missions`, note: goodsNamed(rows.filter((x) => x.mission))} : worth ? {icon: 'yes', mood: 'go', words: `About ${cr(worth)}`, note: yours ? 'At what you’re paid' : 'At the usual prices'}
    : goods.length ? {icon: 'yes', mood: 'plain', words: goods.length > 1 ? plural(goods.length, 'good') : goods[0].name, note: goods.length > 1 ? `Mostly ${low(goods[0].name)}` : `${num(goods[0].t)} t`} : used ? {icon: 'yes', mood: 'plain', words: 'Only limpets', note: `${num(limpets.t)} aboard`} : {icon: 'yes', mood: 'plain', words: d.none ? 'Nothing to carry' : 'Nothing aboard', note: ''});
  return {key: 'hold', tone: 'accent', state: where ? `The ${where}’s hold` : 'Your hold', where: where ? `In the ${where}` : d.name || d.type || 'Your ship', about: parts(where ? c.system : d.name ? d.type : ''), ...figure, facts: [], call: said,
    strips: d.none ? [['words', {name: 'Your ship', words: b(d.type || d.name || 'Not known')}], ['words', {name: 'To carry cargo', words: 'Fit a rack at Outfitting'}]] : [size ? ['bar', {name: 'Hold', v: used / size * 100, fill: full ? 'red' : 'orange', words: `${num(used)} of ${num(size)} t`, note: `${num(used / size * 100)}%`}] : ['words', {name: 'Hold', words: `${b(`${num(used)} t`)}${dot}size not read yet`}], rows.length ? ['words', {name: 'Most of it', parts: most.slice(0, 3).map((x) => `${esc(x.name)} ${b(`${num(x.t)} t`)}`)}] : ship ? ['words', {name: 'In the ship', words: `${b(`${num(ship.used)} of ${num(ship.size)} t`)}`}] : ['words', {name: 'Limpets', words: 'None'}]],
    foot: parts(limpets ? {name: 'Limpets', words: num(limpets.t), tone: limpets.t <= 5 ? 'bad' : ''} : null, rows.length ? {name: 'Kinds', words: num(rows.length)} : null, ship && rows.length && !long(c) ? {name: 'In the ship', words: `${num(ship.used)} of ${num(ship.size)} t`} : null, rows.length ? null : {name: where ? 'It holds' : 'Racks', words: size ? `${num(size)} t` : 'None'}), chips: [],
    list: {title: where ? `In the ${where}` : 'In the hold', rows: stacked(d.rows || [])}, also: (c.f.others || []).map((x) => ({title: x.partial ? 'Moved to the ship this trip' : 'In the ship', side: x.size && !x.partial ? `${num(x.used)} of ${num(x.size)} t` : '', rows: stacked(x.rows || [])})),
    // With its size not read yet, the rack's as big as it has to be.
    scene: {stage: 'hold', form: `${d.craft}|${size || Math.ceil(used / 48)}|${d.none}`, craft: d.craft, none: d.none, size: size || Math.ceil(used / 48) * 48, used, rows: most.map((x) => ({name: x.name, t: x.t, how: x.stolen ? 'red' : x.mission ? 'yellow' : x === limpets ? 'white' : 'accent'}))}};
}

// ---- Your crew's orders (6.0.3) -----------------------------------------------------------------------------------------------------------------
// The one waiting for your answer first, the newest of them; then a campaign, then the rest in the order you took them. The first is the
// page and the rest are listed under it. Where it sends you, the map has the way there, as an expedition's does.
const pct = (v) => `${num(Math.round(clamp(Number(v) || 0) * 100))}%`;
// "CTRL+ALT+Y", as it's written on the keys.
const keyName = (key) => String(key || '').toLowerCase().replace(/(^|\+)([a-z])/g, (x, plus, first) => plus + first.toUpperCase());
// A step short enough to be the line itself ("Reach Sol", "Ten minutes by a yellow star").
const SAID_LETTERS = 28;
function orders(c) {
  const f = c.f, all = f.orders || [], o = all[0] || {}, rest = all.slice(1), offer = o.state === 'offer', steps = o.objectives || o.steps || [], next = steps.find((x) => !x.done), done = steps.filter((x) => x.done).length;
  const keys = f.keys || {}, answer = offer && o.keys && keys.accept, far = known(o.ly) && o.ly >= 1 ? o.ly : null, there = Boolean(o.system) && known(o.ly) && o.ly < 1, from = o.officer_name || 'Your crew';
  const figure = far ? {label: offer ? 'Its target' : 'To the target', figure: num(far), unit: 'ly', sub: o.system || ''}
    : !offer && known(o.progress) ? {label: 'Done', figure: num(Math.round(clamp(o.progress) * 100)), unit: '%', sub: steps.length > 1 ? `${num(done)} of ${num(steps.length)}` : ''}
    : {label: 'From', figure: from, big: 'words', sub: ''};
  // The next step when it fits on the line. A longer one names somewhere (a world, a system): the line says to head there, and the
  // list has the step whole. `less` is each said shorter, for when the note won't fit.
  const said = offer ? answer ? {icon: 'aim', mood: 'act', words: 'Take it on?', note: `${keyName(keys.accept)} yes${keys.decline ? `, ${keyName(keys.decline)} no` : ''}`, brief: `${keyName(keys.accept)} yes`, less: ['Take it on?', `${keyName(keys.accept)} yes`]}
      : {icon: 'aim', mood: 'plain', words: 'Answer it on the deck', note: 'On the companion page', less: ['Answer it on the deck', '']}
    : !next ? {icon: 'yes', mood: 'go', words: 'All done', note: 'Your crew will see'}
    : next.text.length <= SAID_LETTERS ? {icon: there ? 'yes' : far ? 'turn' : 'aim', mood: there ? 'go' : 'act', words: next.text, note: there ? `You’re in ${o.system}` : far ? `${num(far)} ly to ${o.system || 'it'}` : '', brief: far ? `${num(far)} ly` : '', less: [next.text, far ? `${num(far)} ly` : '']}
    : far ? {icon: 'turn', mood: 'act', words: 'Head for its target', note: `${num(far)} ly to ${o.system}`, brief: `${num(far)} ly`, less: ['Head there', `${num(far)} ly`]}
    : there ? {icon: 'yes', mood: 'go', words: 'You’re there', note: o.system, less: ['You’re there', '']}
    : {icon: 'aim', mood: 'act', words: steps.length > 1 ? `Step ${num(done + 1)} of ${num(steps.length)}` : 'Next', note: next.text, less: [steps.length > 1 ? `Step ${num(done + 1)} of ${num(steps.length)}` : 'Next', '']};
  const waiting = all.filter((x) => x.state === 'offer').length, under = all.length - waiting;
  // One line each, short enough never to be cut: what's said at length (each step, the officer's own words) is in the list, at
  // Compact and Tall. A title too long for the line goes by whose order it is.
  const whose = ['words', {name: offer ? 'From' : 'Given by', parts: parts(b(from), o.stage ? esc(o.stage) : '')}], onBoard = ['words', {name: 'Under way', words: under ? `${b(num(under))} ${under === 1 ? 'order' : 'orders'}` : 'Nothing yet'}];
  const titled_ = (x) => x.title && x.title.length <= 30 ? x.title : `${x.officer_name || 'The crew'}’s order`;
  const strips = offer ? [whose, onBoard] : [['bar', {name: 'Done', v: clamp(Number(o.progress) || 0) * 100, fill: 'green', words: pct(o.progress), note: steps.length > 1 ? `${num(done)} of ${num(steps.length)} steps` : ''}],
    rest.length && c.m.size !== 'tall' ? ['words', {name: rest.length > 1 ? `${num(rest.length)} more orders` : 'One more order', parts: rest.slice(0, 3).map((x) => esc(titled_(x)))}] : whose];
  return {key: 'orders', tone: offer ? 'hud' : 'accent', state: sentence(String(o.tag || 'Order').toLowerCase()), where: o.title || 'An order', about: parts(offer ? `From ${from}` : from, o.stage, there ? `You’re in ${o.system}` : ''), ...figure, facts: [], call: said, strips,
    foot: parts(under && !offer ? {name: 'Under way', words: num(under)} : null, waiting ? {name: 'Waiting', words: num(waiting), tone: 'warm'} : null, !offer && far && known(o.progress) ? {name: 'Done', words: pct(o.progress)} : null), chips: [],
    list: {title: offer ? 'It asks' : 'To do', rows: steps.map((x) => row(x.text, x.done ? 'Done' : x.fraction > 0 ? pct(x.fraction) : '', '', x.done ? 'go' : ''))},
    also: [offer && o.line && long(c) ? {title: from, text: `“${o.line}”`} : null, rest.length ? {title: 'Your other orders', rows: rest.map((x) => row(x.title, x.state === 'offer' ? 'Waiting' : known(x.progress) ? pct(x.progress) : '', joined(x.officer_name, known(x.ly) && x.ly >= 1 ? `${num(x.ly)} ly` : x.system), x.state === 'offer' ? 'warm' : ''))} : null],
    // Framed on the way there: a few hundred light years, not an expedition's thousands. Nowhere to go, it's the region you're in.
    scene: {stage: 'trek', form: `${o.id}|${o.at}`, stops: o.at ? [{at: o.at, name: o.system || o.title, done: false}] : [], here: f.here, frame: 'route', least: far ? Math.max(150, far * 2.5) : 2000}};
}

// ---- GalNet (6.0.3) ----------------------------------------------------------------------------------------------------------------------------
// Its latest dispatches, one at a time, each up for as long as it takes to read (the deck says which): the headline where a station's
// name would be, or heading the list at Compact, where there's no room for it; the story in the list. Its number is how long ago
// GalNet dated the one that's up. There's no Slim: a headline doesn't fit its one row. The Ticker (6.0.4) has them all going by on one
// bar instead (`tape`, ticker.js).
const monthed = (stamp) => String(stamp || '').replace(/\b([A-Za-z])([A-Za-z]{2})\b/, (x, first, rest) => first.toUpperCase() + rest.toLowerCase());
function news(c) {
  const d = c.f.news || {}, all = d.stories || [], n = all.length, at = clamp(Number(d.on) || 0, 0, Math.max(0, n - 1)), s = all[at] || {}, fresh = Boolean(s.new), compact = c.m.size === 'compact';
  const when = d.dates ? monthed(s.stamp) : '', days = d.dates && known(s.days) ? s.days : null, others = all.filter((_, i) => i !== at), place = n > 1 ? `Story ${num(at + 1)} of ${num(n)}` : 'The latest';
  const figure = days === null ? {label: 'Dispatch', figure: num(at + 1), unit: `of ${num(n)}`, sub: ''}
    : days === 0 ? {label: 'Dispatched', figure: 'Today', big: 'words', sub: when} : {label: 'Dispatched', figure: num(days), unit: days === 1 ? 'day ago' : 'days ago', sub: when};
  const next = n > 1 && known(d.left) ? `Next in ${d.left >= 60 ? `${Math.floor(d.left / 60)} min ${num(d.left % 60)} s` : `${num(d.left)} s`}` : '';
  const said = fresh ? {icon: 'aim', mood: 'act', words: 'Just in', note: n > 1 ? place : '', less: ['Just in', '']}
    : {icon: 'wait', mood: 'plain', words: place, note: next, less: [place, '']};
  const headlines = (title, mark = false) => ({title, rows: (mark ? all : others).map((x) => row(x.title, x === s ? 'Now' : x.new ? 'Just in' : '', d.dates ? monthed(x.stamp) : '', x === s ? 'go' : x.new ? 'warm' : ''))});
  const newest = all[0] || {};
  return {key: 'news', tone: fresh ? 'warm' : 'accent', state: 'GalNet', where: s.title || 'GalNet', about: [], ...figure, facts: [], call: said,
    strips: [['words', {name: 'While you flew', words: d.new ? `${b(num(d.new))} new` : 'Nothing new'}], d.dates && newest.stamp ? ['words', {name: 'Newest', words: esc(monthed(newest.stamp))}] : ['words', {name: 'Stories', words: num(n)}]],
    foot: parts(d.new ? {name: 'New', words: num(d.new), tone: 'warm'} : null, {name: 'From', words: 'GalNet'}), chips: [],
    list: s.text ? {title: compact ? s.title : 'The story', text: s.text} : compact ? headlines('GalNet', true) : others.length ? headlines('Also on GalNet') : null,
    also: [s.text && others.length && c.m.size === 'tall' ? headlines('Also on GalNet') : null],
    scene: {stage: 'news', form: `galnet|${n}|${c.m.size === 'ticker'}`, on: at, of: n, fresh, bar: c.m.size === 'ticker'},
    tape: c.m.size === 'ticker' ? {run: d.run, on: at, news: d.new || 0, stories: all.map((x) => ({id: x.id, title: x.title, when: d.dates ? monthed(x.stamp) : '', text: x.text || '', fresh: Boolean(x.new)}))} : null};
}

// ---- The Galaxy Minimap (6.0.3) -----------------------------------------------------------------------------------------------------------------
// Its map is the hologram, framed as Overlay Studio's View says: your route (you, this session's trail and the way ahead), around you,
// or the whole galaxy. How far you are from Sol, or your home, is its number; where your route goes, its line.
const MAP_VIEWS = {route: 'Your route', local: 'Around you', galaxy: 'The galaxy'};
// Framed on at least 600 ly, so a short route fills the map (the old one's 2,000 was for a bigger square), and 16,000 round you.
const LEAST_MAP_LY = 600, AROUND_LY = 16000;
function minimap(c) {
  const d = c.f.minimap || {}, h = d.here || {}, home = d.home || {}, route = d.route, trip = d.trip, view = MAP_VIEWS[d.view] ? d.view : 'route';
  const away = home.custom ? h.from_home : h.from_sol, from = home.custom ? home.name || 'Home' : 'Sol', jumps = d.session_jumps || 0, system = /^-+$/.test(h.system || '') ? '' : h.system;
  const to = route && `To ${route.name}`, said = route ? {icon: 'turn', mood: 'act', words: to.length <= SAID_LETTERS ? to : 'Follow your route', note: `${plural(route.jumps, 'jump')}, ${num(route.distance)} ly${to.length <= SAID_LETTERS ? '' : ` to ${route.name}`}`, brief: plural(route.jumps, 'jump'), less: [to.length <= SAID_LETTERS ? to : 'Follow your route', plural(route.jumps, 'jump')]}
    : trip ? {icon: 'turn', mood: 'act', words: 'Plot the next leg', note: `${plural(trip.jumps, 'jump')} to ${trip.name}`, brief: plural(trip.jumps, 'jump'), less: ['Plot the next leg', '']}
    : {icon: 'aim', mood: 'plain', words: 'No route plotted', note: jumps ? `${plural(jumps, 'jump')} this session` : '', less: ['No route plotted', '']};
  const ahead = parts(route ? row(to, `${num(route.distance)} ly`, plural(route.jumps, 'jump')) : null, trip ? row(`${trip.source === 'neutron' ? 'Neutron plot' : 'Your waypoints'} to ${trip.name}`, `${num(Math.round(trip.distance))} ly`, plural(trip.jumps, 'jump')) : null);
  const pins = [...(d.capsules || []).map((at) => ({at, kind: 'capsule'})), ...(d.marks || []).map((x) => ({at: [x.x, x.z], kind: 'mark'})),
    ...(d.orders || []).map((x) => ({at: [x.x, x.z], kind: 'order', officer: x.officer, hollow: x.offered})), ...(home.custom ? [{at: [home.x, home.z], kind: 'home'}] : [])];
  return {key: 'minimap', tone: 'accent', state: 'Galaxy map', where: system || h.region || 'Deep space', about: parts(system ? h.region : ''), label: `From ${from}`, figure: known(away) ? num(Math.round(away)) : '—', unit: known(away) ? 'ly' : '', sub: '', facts: [], call: said,
    strips: [['words', {name: 'This session', words: `${b(num(jumps))} ${jumps === 1 ? 'jump' : 'jumps'}`}], ['words', {name: 'Regions', words: `${b(num(d.regions_visited || 0))} of ${num(d.regions_total || 42)} visited`}]],
    foot: parts({name: 'View', words: MAP_VIEWS[view]}, (d.capsules || []).length ? {name: 'Capsules', words: num(d.capsules.length)} : null, (d.orders || []).length ? {name: 'Orders', words: num(d.orders.length)} : null), chips: [],
    list: {title: 'The way ahead', rows: ahead.length ? ahead : [row('Nothing plotted', '')]}, also: [],
    scene: {stage: 'trek', form: `minimap|${view}`, trail: d.trail || [], route: route ? {points: route.points, stars: route.stars} : null, trip: trip ? {points: trip.points, neutron: trip.neutron} : null,
      here: known(h.x) ? [h.x, 0, h.z] : null, frame: view === 'local' ? 'here' : '', whole: view === 'galaxy', least: view === 'local' ? AROUND_LY : LEAST_MAP_LY, names: d.labels !== false, pins}};
}

// ---- Stream Chat (6.0.3) ----------------------------------------------------------------------------------------------------------------------
// Your companion answering your stream's chat: its newest answer, the game chat's playing, a banner for a raid or a sub, and at the end
// the credits, which the list rolls through. Under it is the chat itself, as the old chat box had it: newest at the bottom, each viewer
// with their badges and their own colour, a chip for a first chat or a welcome back, their emotes as pictures, and the crew's answers in
// your companion's colour. Viewers write all of it: hud.js escapes every word, and lets pictures in from Twitch's and BetterTTV's only.
const BANNERS = {raid: 'Raid', sub: 'Thank you', win: 'Result', rank: 'Promotion', named: 'World named', welcome: 'Welcome', muted: 'Chat'};
// What chat's doing, said plainly (a game's own title is the list's heading). Its answer: a name, or which of them by number.
const playing = (game) => game.kind === 'name' ? game.stage === 'vote' ? 'Vote on its name' : 'Name this world' : 'Game on';
const won = (game) => game.answer == null ? null : (game.choices || []).find((x) => String(x.n) === String(game.answer) || x.name === game.answer) || null;
// A name with no colour of its own gets one of these, always the same one, as the old chat box gave it; an event its mark.
const NAME_INKS = ['#00f0ff', '#ff2bd6', '#9b5cff', '#39ff88', '#ffc53d', '#ff7a45', '#4da3ff', '#ff4d6d'], EVENT_MARKS = {raid: '🚀', sub: '★', gift: '🎁', bits: '💎'}, CHAT_LINES = 8;
const inkOf = (who) => { let hash = 0; for (const ch of String(who || '')) hash = (hash * 31 + ch.charCodeAt(0)) | 0; return NAME_INKS[Math.abs(hash) % NAME_INKS.length]; };
const spoken_ = (x, crew) => x.kind === 'chat' ? {id: x.id, kind: 'chat', who: x.who, colour: /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : inkOf(x.who), roles: x.badges || [], first: Boolean(x.first),
  chip: x.first ? 'First chat' : x.back ? 'Welcome back' : '', parts: x.parts?.length ? x.parts : [{text: x.text || ''}]}
  : x.kind === 'event' ? {id: x.id, kind: 'event', who: x.who, mark: EVENT_MARKS[x.type] || '✦', parts: [{text: x.text || ''}]}
  : {id: x.id, kind: 'crew', who: x.who || crew, mark: '✦', colour: W.OFFICER[x.identity] || '', chip: x.to ? `@${x.to}${x.asked ? ` ${x.asked}` : ''}` : '', parts: [{text: x.text || ''}]};
function chat(c) {
  const d = c.f.chat || {}, crew = d.companion || 'Your companion', card = (d.cards || [])[0], game = d.game, banner = d.banner, roll = d.credits, lines = d.lines || [];
  const live = d.status === 'connected', air = d.on_air === true ? 'On air' : d.on_air === false ? 'Off air' : '', talking = new Set(lines.filter((x) => x.kind === 'chat').map((x) => x.who)).size;
  const open = Boolean(game && !game.done && game.open), choices = game?.choices || [], votes = choices.reduce((sum, x) => sum + (Number(x.votes) || 0), 0), short = (text, or) => String(text || '').length <= SAID_LETTERS && text ? String(text) : or;
  const figure = roll ? {label: 'Tonight', figure: 'The end', big: 'words', sub: ''}
    : open && known(game.closes_in) ? {label: 'Closes in', figure: num(Math.max(0, game.closes_in)), unit: 's', sub: ''}
    : game?.done && game.answer != null ? {label: 'The answer', figure: String(won(game)?.name || game.answer_name || game.answer), big: 'words', sub: ''}
    : {label: 'In chat', figure: num(talking), unit: talking === 1 ? 'viewer' : 'viewers', sub: ''};
  const asked = card ? `@${card.who}${card.asked ? ` ${card.asked}` : ''}` : '', state = live ? 'Listening to chat' : d.status === 'off' ? 'Chat’s off' : 'Connecting to chat';
  const said = roll ? {icon: 'yes', mood: 'go', words: short(roll.title, 'Tonight’s flight'), note: `With ${crew} on watch`, less: [short(roll.title, 'Tonight’s flight'), '']}
    : banner ? {icon: 'aim', mood: 'act', words: BANNERS[banner.kind] || 'Chat', note: banner.text || '', less: [BANNERS[banner.kind] || 'Chat', '']}
    : open ? {icon: 'wait', mood: 'act', words: playing(game), note: game.prompt || '', less: [playing(game), '']}
    : card ? {icon: 'yes', mood: 'go', words: short(`${crew} answered`, 'Answered'), note: asked, less: [short(`${crew} answered`, 'Answered'), '']}
    : {icon: 'aim', mood: 'plain', words: state, note: air, less: [state, '']};
  const strips = game ? [['words', {name: choices.length ? 'Votes' : 'Guesses', words: b(num(choices.length ? votes : game.guesses || 0))}], ['words', {name: 'The game', words: game.done ? 'Settled' : open ? 'On' : 'Waiting on it'}]]
    : [['words', {name: 'Chat', words: live ? b('Connected') : d.status === 'off' ? 'Off' : 'Connecting'}], ['words', {name: crew, words: d.muted ? 'Muted' : d.holding ? 'Holding' : 'Answering'}]];
  const credits = roll ? [{title: 'The flight', rows: (roll.figures || []).map((x) => row(x.label, String(x.value)))}, (roll.top || []).length ? {title: 'Top crew', rows: roll.top.map((x) => row(`${x.name} · ${x.rank}`, `${num(x.points)} pts`))} : null,
    (roll.named || []).length ? {title: 'Worlds named by chat', rows: roll.named.map((x) => row(`“${x.name}”`, '', `${x.world} · by ${x.by}`))} : null, (roll.raids || []).length ? {title: 'Raids', rows: roll.raids.map((x) => row(x.name, `${num(x.viewers)} aboard`))} : null,
    (roll.supporters || []).length ? {title: 'Supported by', text: roll.supporters.join(' · ')} : null, Number(roll.bits) ? {title: 'Bits', rows: [row('In all', num(roll.bits))]} : null,
    (roll.crew || []).length ? {title: 'The crew', text: roll.crew.join(' · ')} : null, roll.signoff ? {title: crew, text: `“${roll.signoff}”`} : null] : [];
  // The chat as it goes, its newest lines (the answer up top is in it too, in its place); hud.js keeps the newest that fit.
  const talk = lines.length && !roll ? {title: 'Chat', chat: lines.slice(-CHAT_LINES).map((x) => spoken_(x, crew))} : null;
  const first = roll ? credits.shift() : game ? {title: game.title || 'The game', rows: choices.length ? choices.map((x) => row(`${x.n}. ${x.name}`, num(x.votes), x.by ? `by ${x.by}` : '', won(game) === x ? 'go' : '')) : (game.tally || []).map((x) => row(String(x.value).toUpperCase(), num(x.count), '', game.answer != null && String(x.value).toUpperCase() === String(game.answer).toUpperCase() ? 'go' : ''))}
    : talk || (card ? {title: asked, text: card.text || ''} : d.hint ? {title: 'Ask the crew', text: d.commands || ''} : null);
  // One line under the channel (the line there takes turns between its parts): on air or not, and whether the crew's muted.
  const status = parts(air, d.muted ? 'Muted' : d.holding ? 'Holding' : '');
  return {key: 'chat', tone: banner || open ? 'warm' : 'accent', state: 'Stream chat', where: d.channel ? `#${d.channel}` : crew, about: status.length ? [status.join(' · ')] : [], ...figure, facts: [], call: said, strips,
    foot: parts(d.hint && d.commands ? {name: 'Ask the crew', words: `${String(d.commands).split(' · ').slice(0, 3).join(' · ')}…`} : null, d.muted ? {name: crew, words: 'Muted', tone: 'warm'} : null), chips: [],
    list: first, also: [...credits, game ? talk : null],
    scene: {stage: 'chat', form: 'chat', said: lines.length + (d.cards || []).length, last: lines.at(-1)?.id || '', crew: d.identity || '', warm: Boolean(banner || open)}};
}

// ---- Postcards (6.0.3) ------------------------------------------------------------------------------------------------------------------------
// The screenshot you've just taken as a postcard: the picture is the hologram, the place heads it, the time you took it is its number
// (Elite's date under it), your greeting and what you were doing are its line, and your companion's note is in the list. A quick run
// of them stacks, the newest on top.
function postcard(c) {
  const d = c.f.postcard || {}, cards = d.cards || [], p = cards[0] || {}, facts = p.facts || [], from = p.signed || 'Your companion';
  const hello = !p.greeting ? '' : /\b(from|at|in|to|on|near)$/i.test(p.greeting) ? `${p.greeting} ${p.title}` : p.greeting, line = hello && hello.length <= SAID_LETTERS ? hello : 'Postcard taken';
  const figure = p.time ? {label: 'Taken at', figure: p.time, sub: p.date || ''} : {label: 'Taken', figure: p.date || 'Just now', big: 'words', sub: ''};
  const earlier = cards.slice(1).map((x) => row(x.title, x.time || '', x.doing || ''));
  return {key: 'postcard', tone: 'accent', state: 'Postcard', where: p.title || 'Somewhere out here', about: parts(parts(p.place, p.region).join(' · ')), ...figure, facts: [],
    call: {icon: 'yes', mood: 'go', words: line, note: p.doing || '', less: [line, '']},
    strips: [['words', {name: 'The place', words: esc(facts[0] || p.kind || 'Out here')}], p.coordinates ? ['words', {name: 'Exactly', words: esc(p.coordinates)}] : ['words', {name: 'Also', words: esc(facts[1] || p.region || 'Nothing more')}]],
    foot: parts(cards.length > 1 ? {name: 'In this run', words: num(cards.length)} : null, p.high_res ? {name: 'High res', words: 'Yes'} : null, p.file ? {name: 'Saved as', words: p.file} : null), chips: [],
    list: p.note ? {title: from, text: `“${p.note}”`} : facts.length ? {title: 'The place', text: facts.join(' · ')} : null,
    also: [p.note && facts.length > 1 ? {title: 'The place', text: facts.join(' · ')} : null, earlier.length ? {title: 'Earlier in this run', rows: earlier} : null],
    scene: {stage: 'postcard', form: `postcard|${p.id}|${p.photo && d.photo ? 1 : 0}|${Math.min(4, cards.length)}`, photo: p.photo && d.photo ? `photo-${p.id}` : '', stack: cards.length}};
}

// ---- Work that goes on while you fly ----------------------------------------------------------------------------------------------------------------
// As on the HUD, but about itself: its foot and its switches are its own, not your ship's.
const mine = (say, foot, chips = () => []) => (c) => { const m = say(c); return {...m, foot: foot(c), chips: chips(c, m)}; };
export const OWN_WAITS = {trek: ['Expedition', 'Shows during an expedition'], trade: ['Trade run', 'Shows while you follow a route'], build: ['Construction', 'Shows at a construction site'], carrier: ['Your carrier', 'Shows once she’s been read'], power: ['Powerplay', 'Shows while you’re pledged'], rock: ['Prospected', 'Shows when you prospect a rock'],
  place: ['Station', 'Shows while you’re docked'], ahead: ['The star ahead', 'Shows as you jump'], ground: ['In the ground', 'Shows at a world'], waypoint: ['Waypoint', 'Shows when you’ve set one'], rigs: ['Your rigs', 'Shows in the Rhino'], signals: ['Signals', 'Shows once something’s heard'], heavy: ['Heavy world', 'Shows over one that pulls hard'], hold: ['Your hold', 'Shows once your cargo’s read'],
  orders: ['Crew orders', 'Shows when your crew give you one'], news: ['GalNet', 'Shows once its dispatches are in'], minimap: ['Galaxy map', 'Shows once you’re somewhere'], chat: ['Stream chat', 'Shows while stream chat is connected'], postcard: ['Postcard', 'Shows when you take a screenshot']};
// At one row there's no corner with the name in it: the station, the star and the carrier go by theirs instead of by what they are.
const named = (say) => (c) => { const m = say(c); return ['slim', 'compact'].includes(c.m.size) ? {...m, state: m.where || m.state} : m; };
export const OWN = {
  place: named(place), ahead: named(ahead), ground, waypoint, rigs, signals, heavy, hold, rock: prospected, orders, news, minimap: named(minimap), chat, postcard: named(postcard),
  trek: mine(trek, (c) => { const d = c.f.trek || {}, legs = d.legs || []; return parts(known(d.hull) ? {name: 'Hull', words: `${num(d.hull)}%`, tone: d.hull < 40 ? 'bad' : d.hull < 70 ? 'warm' : ''} : null, d.streak ? {name: 'Without losing a ship', words: plural(d.streak, 'jump')} : {name: 'Stops', words: `${num(legs.filter((x) => x.reached).length)} of ${num(legs.length)} reached`}); }, (c) => { const d = c.f.trek || {}; return parts(d.risk_over ? ['Time to sell', 'bad'] : null, d.low?.length ? [`${d.low[0]} low`, 'warm'] : null); }),
  trade: mine(trade, (c) => { const d = c.f.trade || {}; const h = c.f.hold || {}; return parts(known(h.used) && h.size ? {name: 'Hold', v: h.used / h.size * 100, fill: 'green', words: `${num(h.used)} of ${num(h.size)} t`} : null, {name: d.done ? 'Legs' : 'Legs left', words: num(d.done ? d.hops : d.hops - d.hop + 1)}); }, (c) => (c.f.trade?.changes || []).some((x) => !x.gone) ? [['Prices moved', 'warm']] : []),
  build: mine(build, (c) => { const d = c.f.build || {}; return parts(known(d.hold) && d.hold_size ? {name: 'Room left', words: `${num(d.hold_size - d.hold)} t`} : null, {name: 'Still needed', words: d.complete ? 'Nothing' : plural((d.needs || []).filter((x) => x.need > 0).length, 'kind')}); }, (c) => c.f.build?.sending ? [['Sending', 'go']] : []),
  carrier: mine(named((c) => carrier({...c, docked: Boolean(c.f.aboard)})), (c) => { const k = c.f.carrier || {}; return parts(known(k.cargo) ? {name: 'Cargo', words: `${num(k.cargo)} t`} : {name: 'Callsign', words: k.callsign || 'Not read yet'}, known(k.free) ? {name: 'Room for', words: `${num(k.free)} t`} : null); }, (c, m) => m.chips),
  power: mine(power, (c) => { const d = c.f.power || {}, ends = d.cycle_ends ? (Date.parse(d.cycle_ends) - c.now) / 1000 : null; return parts(known(ends) && ends > 0 ? {name: 'The week ends in', words: ends >= 172800 ? `${Math.floor(ends / 86400)} d ${Math.floor(ends % 86400 / 3600)} h` : ends >= 3600 ? `${Math.floor(ends / 3600)} h ${Math.floor(ends % 3600 / 60)} min` : `${Math.max(1, Math.floor(ends / 60))} min`} : {name: 'Pledged to', words: d.power || 'Nobody'}); }),
};
