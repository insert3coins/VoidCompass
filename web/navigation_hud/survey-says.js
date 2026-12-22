// The survey, in words (6.0.1), for the Survey overlay or the Navigation HUD without that: where next, and is it worth it? Every number is what Elite's given, or the
// app's own sum of it, and says which: "up to" is the best of what could be there, one of each kind, as many as were counted.
// What's likely and what's certain never look the same: an open dot and a full one, here and in the hologram. And nothing's
// counted instead of shown: every world with life or worth mapping is in the list with every kind on it, the rest under them.
import * as W from '../assets/holo/words.js';
import {airWords, credits, esc, known, metres, num, plural, sentence, soon, three, turnTo, turnWords, warmth} from '../assets/holo/words.js';
import {LOOKS} from '../assets/holo/world-looks.js';
import {flag} from '../assets/holo/life-colours.js';
import {CRAFT, about, b, body, call, cr, craftFoot, dot as point, fuel, heard, inSystem, joined, low, position, speed, stateWords, suitFoot, suitKind, switches, towards} from './says.js';

// ---- A world, in words ------------------------------------------------------------------------------------------------------
const FAR = 100000, HEAVY = 2;
export const kindOf = (x) => x.rare || LOOKS[x.look]?.name || sentence(String(x.body || '').split(' · ')[1] || 'A world'), short = (x) => W.bodyName(x), living = (x) => Boolean(x.bio_signals && !x.bio_done);
// The same, where there's little room: "High metal", "Gas giant I".
const briefly = (x) => kindOf(x).replace(' content', '').replace(/^Class (\w+) gas giant/, 'Gas giant $1').replace(/^(Ammonia) world/, '$1');
const todo = (x) => living(x) || x.worth_mapping, worth = (x) => W.bodyWorth(x), out = (x) => known(x.ls) ? `${num(x.ls)} Ls` : '';
const what = (x) => living(x) ? !x.land && known(x.land) ? 'Map it' : x.needs_mapping ? 'Map it, then land' : 'Land and sample' : 'Map it';
const lifeLeft = (x) => (x.life || []).filter((one) => !one.done), flagged = (x, how) => lifeLeft(x).filter((one) => one.flag === how);
// What else the scan found there. A Guardian or Thargoid keeps its capital.
const sites = (x) => W.siteList(x.sites).map(([name, n]) => [n, /^[GT]/.test(name) ? name : low(name)]), things = (x) => [...sites(x), [x.geo_signals, 'geology'], [x.mining_sites, 'mining']].filter(([n]) => n);
const found = (x) => [x.bio_signals ? [x.bio_signals, 'biology'] : null, ...things(x)].filter(Boolean).map(([n, name]) => `${b(num(n))} ${name}`);
// What the hologram needs of it: each kind as the best it could be, in its colour if there's only one that could have.
const sole = (one) => one?.colours?.length === 1 ? one.colours[0].name : '';
const shown = (x) => ({look: x.look, name: x.full || x.body, rings: x.rings || [], air: x.air, lava: x.lava, known: x.seen !== false}), alive = (x, all = false) => (all ? x.life || [] : lifeLeft(x)).map(({name, genus, colour, sure, done, could}) => ({name: could?.length > 1 ? `${genus} ${could[0].name}` : name || genus, colour: colour || sole(could?.[0]), sure: sure && x.seen !== false, done}));
// One world as itself with all its life on it, for a page about it (dashboard/planetary.js).
export const worldScene = (x) => ({stage: 'next', world: shown(x), life: alive(x, true), naming: naming(x), sites: W.siteList(x.sites).length, form: formed(x, 'next')});
const formed = (x, step) => [step, x?.body, x?.seen, (x?.life || []).map((one) => `${one.name}${one.sure}${one.done}`)].join('|');
const naming = (x) => { const best = lifeLeft(x)[0]; return !best ? '' : best.could?.length > 1 ? best.genus : best.name || best.genus; };
// All of it named by the probes or your sampler, and only one thing it could pay.
const settled = (x) => Boolean(x.value_cr && x.low_cr === x.value_cr && lifeLeft(x).length && lifeLeft(x).every((one) => one.sure));

// ---- The life on it ----------------------------------------------------------------------------------------------------------
const dot = (one, told = false) => ({name: one.name || one.genus, colour: one.colour, how: one.done ? 'done' : one.sure && !told ? 'sure' : 'likely'});
// More kinds it could be than it has signals: some of them aren't there.
const doubtful = (x) => lifeLeft(x).length > Math.max(0, x.bio_signals - (x.life || []).filter((one) => one.done).length);
const some = (x) => { const left = lifeLeft(x); return left.length && left.every((one) => one.sure) || !left.length ? 'Life here' : doubtful(x) ? `${num(x.bio_signals - (x.life || []).filter((one) => one.done).length)} of these` : 'Likely'; };
// Short enough for a column: 501K, 4.2M.
const round = (n) => n >= 1000 && n < 1e6 ? `${num(n / 1000)}K` : credits(n);
const pays = (one) => one.value ? one.sure === 'species' || one.done || one.low === one.value || !one.low ? credits(one.value) : `up to ${credits(one.value)}` : '';
// The one colour it would be whichever species it is, said once: the flags are on the species then, else on each colour.
const oneColour = (could) => { const first = could[0]?.colours?.[0]?.name; return first && could.every((one) => one.colours?.length === 1 && one.colours[0].name === first) ? first : ''; };
const species = (one) => { const could = one.could || [], hue = oneColour(could); return could.length < 2 ? [] : could.map((x) => hue || !x.colours?.length ? {name: x.name, flag: x.flag, colours: []} : {name: x.name, flag: '', colours: x.colours}); };
// One kind for a list: what it is, or each it could be, and what that pays.
export function kindRow(one, told = false) {
  const could = one.could || [], only = could.length === 1 ? could[0] : null;
  return {dot: dot(one, told), flag: one.flag, name: could.length > 1 ? one.genus : one.name || one.genus, hue: oneColour(could) || (could.some((x) => x.colours?.length) ? '' : one.colour), colours: only?.colours?.length > 1 ? only.colours : [], species: species(one),
    words: one.progress && !one.done ? `${num(one.progress)} of 3` : pays(one), note: told ? '' : one.done ? 'Logged' : one.sure ? 'Found' : 'Predicted'};
}
// Over a world's kinds when its scan predicts more than it has signals for: that only so many of them are there.
export function lifeSaid(x, signals = x?.bio_signals ?? x?.signals) {
  const left = lifeLeft(x || {}), n = Math.max(0, (signals || 0) - (x?.life || []).filter((one) => one.done).length);
  return x?.seen === false || !n || n >= left.length || left.some((one) => one.sure) ? '' : `Predicted from its scan: ${num(n)} of these ${num(left.length)}`;
}
// Under them: the kinds your probes ruled out, once they've been; else those that are possible but not likely.
const and = (names) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || '';
export const alsoOf = (x, signals) => [x?.not_there?.length ? `Your probes ruled out ${and(x.not_there)}` : '', maybes(x, signals)].filter(Boolean).join('. ');
// Kinds that are possible there but not likely. With more signals than there are likely kinds, some of these are there as well.
export function maybes(x, signals = x?.signals) {
  const also = x?.also || [], n = (signals || 0) - (x?.life || []).length; if (!also.length) return '';
  return n > 0 && n < also.length ? sentence(`${x.life?.length ? 'and ' : ''}${n === 1 ? 'one' : num(n)} of these: ${also.join(', ')}`) : `Also possible: ${also.join(', ')}`;
}
// The same, for a line: "Excutitus: ⚑ Lime · Teal, Paleas: Lime".
const flaggedName = (x) => `${flag(x.flag)}${esc(x.name)}`, spelled = (x) => `<span class="may">${flaggedName(x)}${x.colours?.length ? `: ${x.colours.map(flaggedName).join(' · ')}` : ''}</span>`;
const NEW = {new: 'New to you', region: 'New in region'};
const newTo = (how, n = 1) => how === 'new' && n > 1 ? [`${flag('new')}${b(num(n))} new to you`, 'new'] : NEW[how] ? [`${flag(how)}${NEW[how]}`, 'new'] : null;
// For the second row, every kind with its flag.
// What your probes have just found there, and the kinds its scan predicted that they didn't, struck through.
const probed = (x) => ['life', {name: 'Your probes found', items: [...lifeLeft(x).map((one) => ({dot: dot(one), flag: one.flag, full: one.could?.length > 1 ? one.genus : one.name || one.genus, short: one.genus || one.name, words: one.value ? credits(one.value) : ''})),
  ...(x.not_there || []).map((name) => ({dot: {name, colour: '', how: 'gone'}, flag: '', full: name, short: name, words: ''}))]}];
const lifeStrip = (x, all = false) => ['life', {name: x.seen === false ? 'Others report' : some(x), items: (all ? x.life : lifeLeft(x)).map((one) => ({dot: dot(one, x.seen === false), flag: one.flag, full: one.could?.length > 1 ? one.genus : one.name || one.genus, short: one.genus || one.name, words: one.value ? credits(one.value) : ''}))}];
// A Tall one has them in its list, so its second row has something else to say; with no room for a list, it's these again. (Not
// the HUD beside the Survey overlay, which has the list then: `apart`.)
const listed = (c) => c.data.size === 'tall' && !c.m.apart && (c.data.window?.most ?? 720) >= 420;

// ---- Which step of it you're on ----------------------------------------------------------------------------------------------
const finished = (x) => !todo(x) && Boolean(x.mapped || x.bio_done);
export function stepOf(c) {
  const v = c.f.survey || {}, worlds = v.bodies || [], on = (id) => worlds.find((x) => known(id) && x.body_id === id) || null, next = on(v.next) || worlds.find((x) => x.seen !== false && todo(x)) || null, here = on(v.here), aim = on(v.target);
  // In Elite's system map, the world you've targeted there, or else the next.
  if (/SYSTEM MAP|ORRERY/.test(c.label)) return {step: 'map', x: aim || next}; if (c.label === 'FSS') return {step: 'found', x: on(v.latest)};
  if (on(v.mapped?.body_id)) return {step: 'mapped', x: on(v.mapped.body_id), next}; if (c.label === 'DSS') return {step: 'mapping', x: here || aim || next};
  // The world you're at, while there's something left on it; flying, one you've targeted since comes first. One that's finished
  // with isn't where you're going, targeted or not.
  if (here && todo(here) && (c.f.ground || !aim || aim === here || finished(aim))) return {step: 'here', x: here};
  if (aim && !(next && finished(aim))) return {step: 'target', x: aim, next}; if (next) return {step: 'next', x: next};
  return v.gave ? {step: 'done', x: null} : {step: 'found', x: on(v.latest)};
}

// ---- The list a Tall HUD has ----------------------------------------------------------------------------------------------------
const FEW = {biology: 'bio', geology: 'geo'}, tally = (pairs) => pairs.filter(([n]) => n).map(([n, name]) => `${n} ${FEW[name] || name}`);
const orb = (x, more = {}) => ({look: x.look, rings: Boolean(x.rings?.length), seen: x.seen !== false, ...more});
const rare = (x) => sites(x).some(([, name]) => /^[GT]/.test(name));
function worldRow(x, on) {
  const pay = x.seen === false ? 0 : worth(x), all = x.life || [], did = all.filter((one) => one.done).length;
  return {orb: orb(x), id: x.designation, name: briefly(x), flag: x.type_flag, on, times: living(x) && x.footfall ? 5 : 0, map: x.worth_mapping, rare: rare(x), extra: [...tally([[x.bio_signals && did ? `${num(did)} of ${num(x.bio_signals)}` : x.bio_signals, 'biology'], ...things(x)]), x.rhino && !all.length ? `Rhino: ${low(x.rhino)}` : '', x.seen === false ? 'reported' : ''].filter(Boolean),
    notes: x.notes || [], pay: pay ? round(pay) : '', upTo: Boolean(pay && !(settled(x) && !x.worth_mapping)), note: out(x), far: x.ls >= FAR, kinds: all.map((one) => kindRow(one, x.seen === false)), said: lifeSaid(x), also: alsoOf(x, x.bio_signals)};
}
const chip = (x, on) => ({orb: orb(x), id: x.designation, name: briefly(x), odd: Boolean(x.rare), notes: x.notes || [], flag: x.type_flag, on, did: x.seen !== false && Boolean(x.mapped || x.bio_done), rare: rare(x), extra: [...tally(things(x)), x.rhino ? `Rhino: ${low(x.rhino)}` : ''].filter(Boolean)});
const signalsHere = (c) => { const here = heard(c, 'Signals here'); return here?.more ? {...here, more: 0, rows: [...here.rows, {name: 'Others', words: num(here.more)}]} : here; };
function lists(c, x) {
  const all = c.f.survey?.bodies || [], on = (one) => Boolean(x) && one.body_id === x.body_id, go = all.filter((one) => one.seen !== false && todo(one)), told = all.filter((one) => one.worth_scanning), both = [...go, ...told], worlds = [...both.filter(on), ...both.filter((one) => !on(one))], total = go.reduce((sum, one) => sum + worth(one), 0), rest = all.filter((one) => !both.includes(one));
  const v = c.f.survey || {}, looked = v.total && v.scanned >= v.total;
  return {list: !worlds.length ? {title: 'Worth the trip', ...(all.length ? {side: looked ? 'Nothing here' : 'Nothing yet'} : {text: v.scanned ? 'Nothing yet. Each world worth going to turns up here as you scan it.' : 'Nothing scanned yet. Honk, then look round with your full spectrum scanner: each world worth going to turns up here.'})} : {title: 'Worth the trip', side: go.length > 1 ? `${num(go.length)} worlds, up to ${credits(total)}` : '', worlds: worlds.map((one) => worldRow(one, on(one)))}, also: [rest.length ? {title: 'Also here', chips: rest.map((one) => chip(one, on(one)))} : null, signalsHere(c)]};
}
const about_ = (c) => about(c, ...(c.f.survey?.notes || []).filter((one) => one.text).map(({text, tone}) => ({text, tone})));
const facts = (x, here = false) => [here ? logged(x) : known(x.ls) ? [`${b(num(x.ls))} Ls out`, x.ls >= FAR ? 'warm' : ''] : null, x.land && x.g >= HEAVY ? [`${b(num(x.g, 2))} g`, 'warm'] : null, living(x) && x.footfall ? [`First footfall, ${b('×5')}`, 'go'] : null, !living(x) && x.tf ? ['Terraformable', 'go'] : null,
  flagged(x, 'new').length ? newTo('new', flagged(x, 'new').length) : flagged(x, 'region').length ? newTo('region') : null].filter(Boolean);
const sampled = (x) => (x.life || []).filter((one) => one.done).length, logged = (x) => x.bio_signals ? [`${b(num(sampled(x)))} of ${b(num(x.bio_signals))} logged`] : null;
const longWay = (x) => ({icon: 'wait', mood: 'act', words: 'A long way out', note: `${out(x)} for up to ${cr(worth(x))}`, brief: out(x)});
const upTo = (x) => `${short(x)}, up to ${credits(worth(x))}`;

// At a world: what's left to do on it. From the ground it's the life; a map has to wait till you're up again.
function doing(c, x) {
  const s = c.f.sampling, left = Math.max(0, x.bio_signals - sampled(x)), now = s && String(s.body) === String(x.body_id) && s.progress && s.progress < 3;
  return !c.f.ground ? {icon: 'turn', mood: 'plain', words: what(x)} : !living(x) ? {icon: 'turn', mood: 'plain', words: 'Map it before you go'} : now ? {icon: 'aim', mood: 'act', words: `Sampling ${s.genus || s.species}`, note: `${num(s.progress)} of 3 taken`} : {icon: 'aim', mood: 'plain', words: left === 1 ? 'One left to sample' : `${num(left)} left to sample`};
}

// ---- The survey --------------------------------------------------------------------------------------------------------------------
export function survey(c) {
  const f = c.f, v = f.survey || {}, n = v.scanned || 0, total = v.total || 0, left = total ? Math.max(0, total - n) : null, {step, x, next} = stepOf(c), {list, also} = lists(c, x), count = total ? `${num(Math.min(n, total))} of ${num(total)}` : n ? `${num(n)} scanned` : 'Nothing scanned yet';
  const m = {key: 'survey', tone: 'accent', state: stateWords(c.label, c.d, 'Surveying'), where: c.system, star: c.star, about: about_(c), foot: [fuel(c), f.carrying ? {name: 'Carrying', words: `${cr(f.carrying)} of data`} : null], chips: switches(c), list, also, whole: true, facts: [], soon: [x, next, ...(v.bodies || []).filter((one) => todo(one)).slice(0, 2)].filter(Boolean).flatMap((one) => alive(one).slice(0, 5).map(({name}) => name)),
    row: ['system', {...(f.row || {worlds: [], left: 0}), worlds: (f.row?.worlds || []).map((w) => ({...w, now: !x && w.now, on: Boolean(x && w.id === x.body_id)})), star: c.star, words: count}]};
  if (step === 'map') {
    // A world you've targeted is said by its name, and one with nothing to do on it says so.
    const aimed = Boolean(x && x.body_id === v.target), pay = x && x.seen !== false ? worth(x) : 0;
    return {...m, ...(x ? pay ? {label: `${aimed ? sentence(short(x)) : `Next: ${short(x)}`}, up to`, figure: credits(pay), unit: 'cr', sub: kindOf(x), flag: x.type_flag, facts: facts(x)} : {label: sentence(short(x)), figure: x.seen === false ? 'Not scanned' : c.data.size === 'slim' ? briefly(x) : kindOf(x), big: 'words', sub: '', facts: facts(x)}
      : {label: 'Bodies found', figure: num(n), unit: total ? `of ${num(total)}` : '', sub: left ? `${num(left)} to find` : ''}),
      call: !x ? call(W.surveySays(v)) : !todo(x) ? {icon: 'wait', mood: 'plain', words: 'Nothing to map or sample', note: sentence(joined(short(x), out(x)))} : x.ls >= FAR ? longWay(x) : {icon: 'turn', mood: 'plain', words: what(x), note: sentence(joined(short(x), out(x)))}, strips: [m.row, x ? there(c, x) : signals(v)],
      scene: orbits(c, m)};
  }
  if (step === 'found') {
    const good = x && todo(x), built = x && W.siteList(x.sites).length;
    return {...m, label: 'Bodies found', figure: num(n), unit: total ? `of ${num(total)}` : '', sub: left ? `${num(left)} to find` : total ? 'That’s all of them' : 'Honk to count them', figureMood: total && !left ? 'go' : '', facts: [f.life ? [`${b(num(f.life))} with life`, 'go'] : null, f.worth ? [`${b(num(f.worth))} worth mapping`, 'warm'] : null],
      call: !x ? call(W.surveySays(v)) : good ? {icon: 'yes', mood: 'go', words: living(x) ? 'Worth the trip' : 'Worth mapping', note: `${sentence(upTo(x))} cr`} : built ? {icon: 'aim', mood: 'plain', words: 'Something’s down there', note: sentence(short(x))} : {icon: 'wait', mood: 'plain', words: left ? 'Keep scanning' : 'All scanned', note: `${sentence(short(x))}, nothing to stop for`},
      strips: [m.row, x ? ['words', {name: kindOf(x), parts: [...found(x), x.land && known(x.g) ? `${b(num(x.g, 2))} g` : '', known(x.ls) ? `${b(num(x.ls))} Ls out` : '', x.tf ? 'terraformable' : '', x.air && x.land ? esc(x.air) : '', ...said(c, x)].filter(Boolean)}] : signals(v)], scene: {stage: 'found', target: c.star, world: x && shown(x), total, scanned: n, form: formed(x, 'found') + total + n}};
  }
  if (step === 'done') {
    const g = v.gave || {}, way = f.way?.stops?.[1], parts = [g.species ? `${b(num(g.species))} species` : '', g.mapped ? `${b(num(g.mapped))} mapped` : '', g.footfalls ? `${b(num(g.footfalls))} first ${g.footfalls === 1 ? 'footfall' : 'footfalls'}` : '', g.firsts ? `${b(num(g.firsts))} first found` : ''].filter(Boolean), did = (v.bodies || []).filter((one) => one.mapped || one.bio_done), rest = (v.bodies || []).filter((one) => !did.includes(one));
    return {...m, label: 'From this system', figure: credits(g.total || 0), unit: 'cr', figureMood: 'go', sub: parts.length ? '' : `${plural(n, 'body', 'bodies')} scanned`, facts: [g.fresh ? newTo('new', g.fresh) : null],
      call: {icon: 'yes', mood: 'go', words: 'All done here', note: way ? `Next: ${way.name}${known(way.ly) ? `, ${num(way.ly, 1)} ly` : ''}` : 'Nothing left to do', brief: way ? `Next: ${way.name}` : ''}, strips: [m.row, parts.length ? ['words', {name: 'It gave you', parts}] : signals(v, 'No signals')],
      list: did.length ? {title: 'What it gave you', side: cr(g.total || 0), worlds: did.map((one) => ({...worldRow(one, false), extra: tally(things(one)), times: one.walked ? 5 : 0, map: false, pay: one.gave ? round(one.gave) : '', upTo: false, note: one.mapped ? 'Mapped' : '', far: false, kinds: (one.life || []).map((y) => kindRow(y))}))} : null, also: [rest.length ? {title: 'Also here', chips: rest.map((one) => chip(one, false))} : null, signalsHere(c)],
      // Nothing mapped or sampled: the system itself.
      scene: !did.length ? orbits(c, m) : {stage: 'done', target: c.star, worlds: did.map(shown), life: did.flatMap((one) => alive(one, true).filter((y) => y.done)), form: `done|${did.map((one) => one.body).join()}`}};
  }
  const after = (v.bodies || []).filter((one) => one.seen !== false && todo(one) && one.body_id !== x?.body_id)[0];
  const x_ = x || {}, has = living(x_), far = x_.ls >= FAR, unseen = x_.seen === false, pay = unseen ? 0 : worth(x_), scene = {stage: {mapping: 'mapping', mapped: 'mapped'}[step] || 'next', target: c.star, world: shown(x_), life: has ? alive(x_) : [], naming: has ? naming(x_) : '', sites: W.siteList(x_.sites).length, aimed: step === 'target', form: formed(x_, step === 'here' ? 'next' : step)};
  const rows = [m.row, there(c, x_)];
  const number = pay ? {label: `${step === 'target' ? sentence(short(x_)) : `Next: ${short(x_)}`}, up to`, figure: credits(pay), unit: 'cr', sub: kindOf(x_), flag: x_.type_flag, facts: facts(x_)} : {label: sentence(short(x_)), figure: unseen ? 'Not scanned' : c.data.size === 'slim' ? briefly(x_) : kindOf(x_), big: 'words', sub: unseen ? kindOf(x_) : '', facts: [...facts(x_), newTo(x_.type_flag)].filter(Boolean)};
  if (step === 'mapped') {
    const low_ = x_.low_cr, p = v.mapped;
    return {...m, state: 'Surface scan', ...(has ? {label: `${sentence(short(x_))}, now ${settled(x_) ? 'worth' : 'up to'}`, figure: credits(pay), unit: 'cr', sub: low_ && low_ < pay ? `At least ${credits(low_)}` : kindOf(x_), facts: facts(x_)} : {label: `${sentence(short(x_))} pays`, figure: credits(x_.gave || x_.map_value_cr || 0), unit: 'cr', figureMood: 'go', sub: kindOf(x_), facts: facts(x_)}),
      call: {icon: 'yes', mood: 'go', words: 'Mapped', note: p.used ? `${plural(p.used, 'probe')}, ${p.used <= p.allowed ? `${num(p.allowed)} allowed` : `over the ${num(p.allowed)} allowed`}` : '', brief: has ? 'Land and sample' : ''}, strips: has ? [m.row, probed(x_)] : rows, scene};
  }
  if (step === 'here') return {...m, state: 'You’re here', label: `${sentence(short(x_))}, ${settled(x_) && !x_.worth_mapping ? 'worth' : 'up to'}`, figure: credits(pay), unit: 'cr', sub: kindOf(x_), flag: x_.type_flag, facts: facts(x_, true),
    call: {note: after ? `Then ${upTo(after)}` : 'The last one here', brief: after ? `Then ${short(after)}` : '', ...doing(c, x_)}, strips: rows, scene};
  if (step === 'mapping') return {...m, ...number, ...(pay ? {label: `${sentence(short(x_))}, up to`} : {}), call: {icon: 'aim', mood: 'plain', words: 'Cover all of it', note: has ? 'Then you’ll know what’s there' : 'Use as few probes as you can'}, strips: rows, scene};
  if (step === 'target') {
    const other = next && next.body_id !== x_.body_id, better = other ? `${sentence(short(next))} pays up to ${credits(worth(next))}` : '', there_ = other ? sentence(upTo(next)) : '', here = W.siteList(x_.sites);
    return {...m, state: stateWords('BODY TARGET'), ...number, call: unseen ? {icon: 'wait', mood: 'plain', words: x_.bio_signals ? 'Scan it first' : 'Not scanned yet', note: better || 'Then it’s in your list', brief: out(x_)} : !todo(x_) && here.length ? {icon: 'aim', mood: 'plain', words: /guardian|thargoid/i.test(here[0][0]) ? `${here[0][0]} signals` : 'Something’s there', note: better, brief: there_}
      : !todo(x_) ? {icon: 'no', mood: 'plain', words: x_.mapped || x_.bio_done ? 'You’ve finished there' : 'Nothing for you there', note: better, brief: there_} : far ? longWay(x_) : {icon: 'yes', mood: 'go', words: 'Worth the trip', note: better && worth(next) > pay ? better : what(x_), brief: joined(what(x_), out(x_))}, strips: rows,
      // Targeted a minute ago or more (Elite never says you've let it go): the system again, with it picked out.
      scene: v.target_new === false && !c.m.world ? orbits(c, m) : scene};
  }
  // The one to go to next is only a suggestion: until you target a world, the system as it lies, with that one picked out.
  // (`world`: Pocket Deck's whole screen is about that world, so there it's the world.)
  return {...m, ...number, call: far ? longWay(x_) : {icon: 'turn', mood: 'plain', words: what(x_), note: after ? `Then ${upTo(after)}` : 'The only one here', brief: joined(out(x_), has ? `${num(x_.bio_signals)} biology` : low(what(x_)))}, strips: rows, scene: c.m.world ? scene : orbits(c, m)};
}
// The system from above: its star and every world where it lies, the one you're asked about picked out.
const orbits = (c, m) => ({stage: 'orbits', target: c.star, row: m.row[1], form: JSON.stringify(m.row[1].worlds)});
const said = (c, x) => listed(c) ? [] : (x.notes || []).map(esc);
// The second row for the world you're asked about: its life by name; what it's like, where a list has that already; or what it pays.
function there(c, x) {
  const unseen = x.seen === false, like = [x.land !== false && known(x.g) ? `${b(num(x.g, 2))} g` : '', x.land !== false && known(x.t) ? `${b(`${warmth(x.t)}°C`)}` : '', x.land !== false && x.air ? esc(x.air) : '', x.lava ? 'magma' : ''];
  if (living(x) && x.life?.length && !listed(c)) return lifeStrip(x, true);
  if (unseen) return ['words', {name: 'Others report', parts: [...found(x), ...like, ...said(c, x)].filter(Boolean)}];
  if (living(x) && x.life?.length) return ['words', {name: 'Down there', parts: [...like, ...things(x).map(([n, name]) => `${b(num(n))} ${name}`)].filter(Boolean)}];
  return ['words', {name: x.worth_mapping && !found(x).length ? 'It pays' : 'There', parts: [...found(x), like[0], x.worth_mapping && x.scan_cr ? `${b(round(x.scan_cr))} now` : '', x.worth_mapping ? `${b(round(x.map_value_cr))} mapped` : '', x.first ? 'first found by you' : '', x.rings?.length ? 'rings' : '', ...said(c, x)].filter(Boolean)}];
}
const signals = (v, none = 'No signals yet') => { const sum = (key) => (v.bodies || []).filter((x) => x.seen !== false).reduce((n, x) => n + (x[key] || 0), 0), all = {}; for (const x of v.bodies || []) for (const [key, n] of Object.entries(x.sites || {})) all[key] = (all[key] || 0) + n; const parts = found({bio_signals: sum('bio_signals'), geo_signals: sum('geo_signals'), mining_sites: sum('mining_sites'), sites: all}); return ['words', {name: 'Found here', parts: parts.length ? parts : [none]}]; };

// ---- On a world: its life, for coming down to it and for the list --------------------------------------------------------------------
// How far you are with it, for a Tall one: which they are is in its list.
const counted = (done, of, words) => of <= 6 ? ['steps', {name: 'Life here', done, of, words}] : ['words', {name: 'Life here', words: `${b(num(done))} of ${b(num(of))} logged`}];
const NONE = (seen) => ['words', {name: 'Life here', words: seen ? 'None found' : 'Not scanned yet'}];
export const worldLife = (c, w) => { const x = w.survey; return !x?.signals ? NONE((w.facts || {}).class) : x.life?.length && !listed(c) ? lifeStrip({...x, bio_signals: x.signals}, true) : counted(x.logged, x.signals, x.best ? `up to ${b(credits(x.best))} cr` : `${b(num(x.logged))} of ${b(num(x.signals))}`); };
export const lifeList = (x) => (x?.life || []).map((one) => kindRow(one));

// ---- On foot --------------------------------------------------------------------------------------------------------------------------
// And back in a craft while you're still after the life here (`d.craft`): the same page, for something you land or stop instead of
// walk. `up`: it's in the air.
const ridden = (d) => d.craft ? {...d.craft, name: CRAFT[d.craft.type] || 'Your ship', up: d.craft.kind !== 'srv' && !d.craft.landed} : null;
// Where that has you, for the second row: how high and how fast, the way back to the ship, or the spot you're on.
const whereabouts = (c, craft, home) => {
  if (craft.up && known(craft.height_m)) return ['words', {name: 'Height', words: [b(metres(craft.height_m).join(' ')), low(speed(c.d.vertical_mps))].filter(Boolean).join(point)}];
  if (home) return ['words', {name: sentence(W.toShip(c.f.foot.home.name)), words: `${b(`${home.m} ${home.u}`)} &nbsp;${esc(low(home.words))}`}];
  const spot = position(c.f.place); return ['words', {name: craft.up ? 'You’re over' : 'You’re at', words: spot || b(c.f.place?.body || 'the surface')}];
};
// What to do about the next sample, from in there.
const hopSays = (craft, s, at, way) => {
  const one = s.genus || s.species;
  if (!known(at.near) || !at.need) return null;       // why not is the same wherever you are
  if (!at.clear) return {icon: 'turn', mood: 'act', words: 'On to the next one', note: `Sample ${s.progress + 1} of 3`, brief: way};
  return {icon: 'yes', mood: 'go', words: craft.up ? 'Clear to land' : 'Clear to sample', note: craft.up ? `By the next ${one}` : craft.kind === 'srv' ? `Stop by the next ${one}` : 'Step out for it'};
};
export function foot(c) {
  const d = c.f.foot || {}, craft = ridden(d), s = d.sample?.taken ? d.sample : null, you = d.you?.at, heading = d.you?.heading, home = d.home && you ? W.way(you, heading, d.home.at) : null, all = d.signals && d.logged >= d.signals, t = d.target, life = d.life || [], left = life.filter((one) => !one.done), best = left[0], going = Boolean(c.up.has('survey') && best && !all), far = home && W.away(you, d.home.at) > 60, away = far && !going ? `${home.m} ${home.u} ${W.toShip(d.home.name)}` : '';
  const worthLeft = left.map((one) => one.value || 0).sort((one, two) => two - one).slice(0, Math.max(0, (d.signals || life.length) - (d.logged || 0))).reduce((sum, n) => sum + n, 0);
  // Beside the Survey overlay, which has the life here: the way back while there's more to find, or what's in your hand. From a
  // craft, what it's like down there.
  const strip = !d.signals && !life.length ? NONE(d.body?.class) : craft && c.up.has('survey') ? ['words', {name: 'Down there', words: [known(d.body?.temperature_k) ? b(`${warmth(d.body.temperature_k)}°C`) : '', esc(airWords({body: d.body || {}}))].filter(Boolean).join(point) || 'Not scanned yet'}] : c.up.has('survey') ? ['words', home && going ? far ? {name: sentence(W.toShip(d.home.name)), words: `${b(`${home.m} ${home.u}`)} &nbsp;${esc(low(home.words))}`} : {name: d.home.name, words: 'Right beside you'} : {name: 'In your hand', words: d.hand ? b(d.hand) : 'Nothing'}] : life.length && !listed(c) ? lifeStrip({life, bio_signals: d.signals}, true) : counted(d.logged || 0, d.signals || life.length, worthLeft ? `up to ${b(credits(worthLeft))} cr` : `${b(num(d.logged || 0))} of ${b(num(d.signals || life.length))} logged`);
  const m = {key: 'foot', tone: 'accent', state: stateWords(c.label, c.d, craft ? craft.name : 'On foot'), where: c.f.place?.body || c.system, about: about(c, joined(d.body?.class, low(airWords({body: d.body || {}}))), inSystem(c, c.f.place?.body)), foot: craft ? craftFoot(c, craft, d.body) : suitFoot(d), chips: switches(c), figureMood: '', facts: [], strips: [strip, craft ? whereabouts(c, craft, home) : body(d)], whole: true,
    list: c.m.apart ? null : {title: 'Life on this world', side: d.signals ? `${num(d.logged)} of ${num(d.signals)} logged` : '', first: t ? [towards(t)] : [], kinds: lifeList(d), said: lifeSaid(d), also: alsoOf(d)}, scene: {you, heading, home: d.home?.at, target: s ? null : t?.at, goal: t?.label, suit: suitKind(d.suit), riding: craft && {type: craft.type, up: craft.up, height: craft.height_m}, left: d.home && !d.home.ship ? d.home.name : '', colony: s?.colony_m || 0, samples: (s?.taken || []).map((x) => x.at), out: null}};
  const form = (name) => [name, craft?.type || '', m.scene.left].join('|'), map = (extra = {}) => ({...m.scene, stage: you ? 'foot' : '', ...extra, form: form(extra.form)});
  if (d.just) {   // the third sample, just taken
    const one = d.just, after = best ? {icon: 'turn', mood: 'go', words: `Next: ${best.genus}`, note: joined(best.value ? `Up to ${credits(best.value)}` : '', best.colony_m ? `${num(best.colony_m)} m apart` : '')} : {icon: 'yes', mood: 'go', words: 'All logged here', note: away};
    return {...m, label: one.name, figure: credits(one.value), unit: 'cr', figureMood: 'go', sub: 'Logged', facts: [d.signals ? [`${b(num(d.logged))} of ${b(num(d.signals))} here`] : null, newTo(one.flag)].filter(Boolean), call: after, scene: {...m.scene, stage: 'logged', one: {name: one.name || one.genus, colour: one.colour}, form: `logged|${one.name}`}};
  }
  if (s) {
    const at = W.sampling(d), way = !at.out ? '' : known(heading) ? turnWords(turnTo(heading, at.out.deg)) : `Bearing ${three(at.out.deg)}`, said = craft && hopSays(craft, s, at, way) || W.sampleSays(d, at), clear = at.clear, plant = {name: s.species, colour: s.colour}, its = life.find((one) => one.genus === s.genus && !one.done); m.strips[0] = ['steps', {name: s.species, done: s.progress, of: 3, words: s.value ? `${b(credits(s.value))} cr` : ''}];
    return {...m, ...(clear ? {label: s.species, figure: `Sample ${s.progress + 1} of 3`, big: 'words', figureMood: 'go', sub: s.progress === 2 ? 'The last one it needs' : 'Then one last one', facts: [newTo(its?.flag)].filter(Boolean)}
      : at.out ? {label: 'Clear ground in', figure: metres(at.out.m)[0], unit: metres(at.out.m)[1], sub: way, facts: [[`${esc(s.genus || 'These')} ${b(num(at.need))} m apart`]]} : {label: s.species, figure: `Sample ${s.progress + 1} of 3`, big: 'words', sub: known(at.near) ? `${metres(at.near).join(' ')} from the last` : ''}),
    call: {...call(said), ...(said.brief ? {brief: said.brief} : {}), ...(clear ? {...(craft ? {} : {note: s.value ? `Worth ${cr(s.value)}` : ''}), loud: true} : {})}, scene: map({out: at.out?.at || null, plant, form: `map|${s.species}`})};
  }
  if (t) return {...m, label: `To ${t.label}`, figure: metres(t.distance_m)[0], unit: metres(t.distance_m)[1], sub: t.eta_s ? `About ${soon(t.eta_s)} away` : `Bearing ${three(t.bearing)}`, facts: away ? [[esc(away)]] : [], call: {...call(W.footGoing(t)), note: t.distance_m < 15 ? t.label : all ? 'All the life here’s logged' : best ? `${best.genus} ${best.sure ? 'is here' : 'is likely here'}` : ''}, scene: map({form: 'map'})};
  if (all) return {...m, label: 'Life here', figure: 'All logged', big: 'words', figureMood: 'go', sub: plural(d.logged, 'species', 'species'), facts: away ? [[esc(away)]] : [], call: home ? {icon: 'turn', mood: 'go', words: away ? home.words : 'Back aboard', note: away || d.home.name} : call(W.searchSays(d)), scene: map({form: 'map'})};
  if (best) {
    // Which species it is, each with its flag; or its one colour. (The names are the last to go when there's little room: hud.js.)
    const could = best.could || [], may = species(best), hue = best.colour || oneColour(could), only = could.length === 1 && could[0].colours?.length > 1 ? could[0].colours : [];
    return {...m, label: best.sure ? 'Look for' : 'Most likely here', figure: best.genus, big: 'words', sub: best.value ? `Up to ${cr(best.value)}` : '', facts: [listed(c) ? newTo(best.flag) : may.length ? [may.map(spelled).join(' '), 'names'] : only.length ? [only.map((x) => `<span class="may">${flaggedName(x)}</span>`).join(' '), 'names'] : newTo(best.flag), hue ? [`${best.sure === 'species' ? '' : 'Likely '}${b(best.sure === 'species' ? hue : low(hue))}`] : null].filter(Boolean),
      call: {icon: 'aim', mood: 'plain', words: craft?.up ? 'Find one and land' : craft?.kind === 'srv' ? 'Find one and stop' : 'Find one to sample', note: away || (best.colony_m ? `Then go ${num(best.colony_m)} m for the next` : ''), brief: best.value ? `Up to ${cr(best.value)}` : ''}, scene: {...m.scene, stage: 'search', look: [{name: could.length ? `${best.genus} ${could[0].name}` : best.name || best.genus, colour: hue || sole(could[0]), sure: best.sure === 'species'}, ...could.slice(1).map((y) => ({name: `${best.genus} ${y.name}`, colour: hue || sole(y), sure: false}))], form: form(`search|${best.name}|${craft?.up || ''}`)}};
  }
  return {...m, ...(home ? {label: sentence(W.toShip(d.home.name)), figure: home.m, unit: home.u, sub: home.words} : {label: 'You’re on', figure: d.body?.class || 'Foot', big: 'words', sub: ''}), call: home ? {icon: 'turn', mood: 'plain', words: home.words, note: `${d.home.name}, ${home.m} ${home.u}`} : {icon: 'wait', mood: 'plain', words: d.signals ? 'Something lives here' : 'Nothing to sample here', note: d.signals ? `${num(d.signals - (d.logged || 0))} not logged yet` : ''}, scene: map({form: 'map'})};
}
