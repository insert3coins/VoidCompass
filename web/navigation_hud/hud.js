// The Navigation HUD's layout (6.0.1): a moment in (says.js), the HUD drawn. Nothing is worked out here but how big things
// can be. No inline styles in any markup: the page's policy allows none, so a size or colour that comes from the data is
// carried in a data attribute and set through the style object (see put).
import {WORLD, esc, num, starTint} from '../assets/holo/words.js';
import {LOOKS} from '../assets/holo/world-looks.js';
import {colourOf, flag} from '../assets/holo/life-colours.js';
import {waypoints} from './line.js';

const ring = '<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.4"/>';
const ICON = {
  yes: `<svg viewBox="0 0 24 24">${ring}<path d="M7.4 12.4l3.2 3.2 6-7" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>`,
  no: `<svg viewBox="0 0 24 24">${ring}<path d="M5.4 18.6L18.6 5.4" stroke="currentColor" stroke-width="2.4"/></svg>`,
  wait: `<svg viewBox="0 0 24 24">${ring}<path d="M12 6.4V12l4 2.6" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>`,
  turn: `<svg viewBox="0 0 24 24">${ring}<path d="M8.6 17v-4.2q0-2.6 2.6-2.6h4M13 6.8l3.4 3.4-3.4 3.4" fill="none" stroke="currentColor" stroke-width="2.3"/></svg>`,
  aim: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.4" fill="none" stroke="currentColor" stroke-width="2.3"/><path d="M12 1.5v6M12 16.5v6M1.5 12h6M16.5 12h6" stroke="currentColor" stroke-width="2.3"/></svg>',
  alarm: '<svg viewBox="0 0 24 24"><path d="M12 2.6 22 20.5H2Z" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"/><path d="M12 9v5.4M12 16.4v1.8" stroke="currentColor" stroke-width="2.3"/></svg>',
};
const glyph = (d, more = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${d}"/>${more}</svg>`;
// Every page's name and icon (hud_pages.PAGES has the order the page key goes round).
export const PAGES = {
  nav: ['Route', glyph('M4 18 10 11l5 4 5-9', '<circle cx="20" cy="6" r="2" fill="currentColor"/><circle cx="4" cy="18" r="2" fill="currentColor"/>')], carrier: ['Carrier', glyph('M2 14h20l-3 5H5Z M6 14V7h5v7 M14 11h5')],
  colony: ['Building', glyph('M6 21V4M6 4h13M6 8l5-4M16 4v5M4 21h16M13.5 9h5v5h-5z')], combat: ['Fight', glyph('M12 2v5M12 17v5M2 12h5M17 12h5', '<circle cx="12" cy="12" r="6.5"/>')], expedition: ['Expedition', glyph('M6 22V3M6 4h12l-3 4 3 4H6')],
  jump: ['Jump', glyph('M5 5l7 7-7 7M12 5l7 7-7 7')], mining: ['Asteroids', glyph('M7 4h8l6 7-3 8-9 1-6-8Z M7 4l3 7 8 1 M10 11l-1 9')], planet: ['Planet', glyph('M3 19 9.5 8l4 6 2.5-3.5L21 19Z')], powerplay: ['Powerplay', glyph('M12 2.5 20 6v6c0 5-3.5 8-8 9.5C7.5 20 4 17 4 12V6Z')],
  rhino: ['Rhino', glyph('M3 14V9.5h9l3-3h4L21 14Z', '<circle cx="7" cy="17.5" r="2"/><circle cx="12.5" cy="17.5" r="2"/><circle cx="18" cy="17.5" r="2"/>')], station: ['Station', glyph('M12 2.5 20.5 7v10L12 21.5 3.5 17V7Z M8 12h8')], survey: ['Survey', glyph('M20 20l-4.6-4.6', '<circle cx="11" cy="11" r="6.5"/>')],
  trade: ['Trade', glyph('M4 8h14l-4-4M20 16H6l4 4')],
};
const ROUND = [0, 8, 11, 14, 20], SUN = 12;
// A world as a small round one: its own tint, its ring, and only its outline when others have told of it and you haven't
// scanned it. Life is the colour Elite gives it, or grey while that isn't known: an open dot while it's only likely, a full
// one once it's certain.
const tintOf = (w) => LOOKS[w.look]?.tint || WORLD[w.k] || WORLD.rock;
const orb = (w, size, more = '') => `<i class="orb${w.seen === false ? ' told' : ''}${w.rings === true || w.rings?.length ? ' ringed' : ''}${w.on || w.now ? ' now' : ''}${more}" data-c="${tintOf(w)}" data-s="${size}"></i>`;
const kind = (one) => `<i class="kind ${one.how}" data-c="${colourOf(`${one.name} - ${one.colour}`) || 'var(--quiet)'}"></i>`;

// ---- The rows ---------------------------------------------------------------------------------------------------------
const bar = (v, fill) => `<span class="bar" data-v="${Math.max(0, Math.min(100, Number(v) || 0)).toFixed(1)}"${fill ? ` data-fill="${fill}"` : ''}><i></i></span>`;
function system({worlds = [], left = 0, star = '', words = ''}) {
  // A crowded system is drawn smaller, so it still fits beside its count.
  const room = 372 - (star ? 24 : 0), whole = worlds.reduce((sum, w) => sum + (w.k === 'star' ? SUN + 5 : ROUND[w.s] * (w.rings?.length ? 1.5 : 1)) + 4, 0) + left * 13, k = whole > room ? Math.max(.34, room / whole) : 1;
  const one = (w) => w.k === 'star' ? `<i class="sun" data-c="${starTint(w.star)}" data-s="${(SUN * k).toFixed(1)}"></i>` : orb(w, (ROUND[w.s] * k).toFixed(1), w.did ? ' did' : w.life ? ' life' : w.worth ? ' worth' : '');
  return `<div class="system" data-gap="${(4 * k).toFixed(1)}">${star ? `<i class="sun" data-c="${starTint(star)}" data-s="15"></i>` : ''}${worlds.map(one).join('')}${`<i class="todo" data-s="${(9 * k).toFixed(1)}"></i>`.repeat(left)}</div><p><b>${esc(words)}</b></p>`;
}
const ROWS = {
  system, words: (w) => `<small>${esc(w.name)}</small><p>${w.parts ? w.parts.map((x, i) => `<span>${i ? ' <b>·</b> ' : ''}${x}</span>`).join('') : w.words}</p>`,
  life: (l) => `<small>${esc(l.name)}</small><p class="snug">${l.items.map((one) => `<span class="${one.dot.how}">${kind(one.dot)}${flag(one.flag)}<em>${esc(one.full)}</em><em>${esc(one.short)}</em>${one.words ? `<b>${esc(one.words)}</b>` : ''}</span>`).join('')}</p>`,
  bar: (b) => `<small>${esc(b.name)}</small>${bar(b.v, b.fill)}<p><b>${esc(b.words)}</b>${b.note ? ` &nbsp;<em class="${b.noteTone || ''}">${esc(b.note)}</em>` : ''}</p>`,
  two: (t) => t.map((b) => `<small>${esc(b.name)}</small>${bar(b.v, b.fill)}<b>${esc(b.words)}</b>`).join(''),
  rigs: (r) => `<ul class="rigs">${r.items.map((x, i) => `<li class="${!x ? 'empty' : `${x.fill >= 1 ? 'full' : x.tone} ${x.next ? 'next' : ''}`}"><span><svg viewBox="0 0 25 25"><circle cx="12.5" cy="12.5" r="10.5"/>${x ? `<circle cx="12.5" cy="12.5" r="10.5" stroke-dasharray="${(x.fill * 65.97).toFixed(1)} 66"/>` : ''}</svg>${i + 1}</span>${x ? `<em>${esc(x.time)}</em>` : ''}</li>`).join('')}</ul>${r.words ? `<p>${r.words}</p>` : ''}`,
  steps: (s) => `<small>${esc(s.name)}</small><span class="steps">${Array.from({length: s.of}, (_, i) => `<i class="${i < s.done ? 'on' : ''}"></i>`).join('')}</span><p>${s.words}</p>`,
  pips: (p) => `${halves(p)}<p>${p.words || ''}</p>`,
};
const halves = (p) => `<div class="pips">${['Sys', 'Eng', 'Wep'].map((name, i) => `<span>${name}<em>${[0, 1, 2, 3].map((k) => `<b class="${p.halves[i] >= k * 2 + 2 ? 'on' : p.halves[i] === k * 2 + 1 ? 'half' : ''}"></b>`).join('')}</em></span>`).join('')}</div>`;
const footed = (f) => f.halves ? halves(f) : `<span class="${f.tone || ''}">${esc(f.name)}${f.v === undefined || f.v === null ? '' : bar(f.v, f.fill)}<b>${esc(f.words)}</b></span>`;
const chip = ([words, tone]) => `<li class="${tone || ''}">${esc(words)}</li>`;
// A Tall HUD's lists share the room there is at its tallest (hud.MAX_DESIGN_HEIGHT, or less on a small screen): the first has
// first call on it, and each of the others keeps three rows at least. `cols: 2` sets short rows side by side. What didn't fit
// is counted; a list with no room for a row of its own goes, from the last.
export const TALLEST = 720;
const ROW = 24.1, least = (l) => .85 + (l.text ? Math.ceil(l.text.length / 62) : 1);
export function shared(lists, room) {
  let some = lists.filter((l) => l.text || l.rows?.length); while (some.length && some.reduce((sum, l) => sum + least(l), 0) > room) some = some.slice(0, -1);
  const wants = some.map((l) => l.text ? Math.ceil(l.text.length / 62) : Math.ceil(l.rows.length / (l.cols || 1))); let left = room - some.length * .85;
  return some.map((l, i) => {
    if (l.text) { left -= wants[i]; return l; }
    const later = wants.slice(i + 1).reduce((sum, n, k) => sum + (some[i + 1 + k].text ? n : Math.min(3, n)), 0), n = Math.max(1, Math.min(wants[i], Math.floor(left - later))), rows = l.rows.slice(0, n * (l.cols || 1));
    left -= n; return {...l, rows, more: (l.more || 0) + l.rows.length - rows.length};
  });
}
const rowsOf = ({rows, cols}) => !rows?.length ? '' : `<ol class="rows ${cols ? 'two' : rows.some((r) => r.note) ? '' : 'plain'}">${rows.map((r) => `<li class="${r.tone || ''}${cols || r.note ? '' : !r.words ? ' said' : r.words.length > 16 ? ' far' : ''}">${r.star ? `<i data-star="${starTint(r.star)}"></i>` : ''}<span>${esc(r.name)}</span><b>${esc(r.words)}</b>${cols || !r.note ? '' : `<em>${esc(r.note)}</em>`}</li>`).join('')}</ol>`;
// Names side by side: one never breaks in the middle, and its dot stays with it.
const named = (text) => String(text).split(' · ').map((one, i, all) => `<span>${esc(one)}${i < all.length - 1 ? ' ·' : ''}</span>`).join(' ');
const listed = (l) => l.text ? `<h3>${esc(l.title)}</h3><p>${named(l.text)}</p>` : l.rows?.length ? `<h3>${esc(l.title)}${l.side || l.more ? `<small>${esc([l.side, l.more ? `${l.more} more` : ''].filter(Boolean).join(', '))}</small>` : ''}</h3>${rowsOf(l)}` : '';

// ---- A survey's lists -----------------------------------------------------------------------------------------------------
// Nothing's left out of these: every world worth going to with each kind of life on it, and every other one as a chip. They're
// drawn once, and styles.css sets them tighter (data-tight) until it all fits: see lay().
const marked = (list) => list.map((x) => `<span>${flag(x.flag)}${esc(x.name)}</span>`).join('<i> · </i>'), may = (list, name = '') => `<span class="may${list.length > 3 ? ' long' : ''}">${name}${marked(list)}</span>`;
const kin = (k) => `<li class="kin ${k.dot.how}">${kind(k.dot)}${flag(k.flag) || '<s></s>'}<p><strong>${esc(k.name)}</strong>${k.hue ? ` <small>${esc(k.hue)}</small>` : ''}${k.colours.length ? ` ${may(k.colours)}` : ''}</p> <b>${esc(k.words)}</b><em>${esc(k.note)}</em>${k.species.length ? `<div> ${k.species.map((x) => x.colours.length ? may(x.colours, `${esc(x.name)}: `) : may([x])).join(' ')}</div>` : ''}</li>`;
const kins = ({kinds, said, also}) => kinds.length || also ? `<ul>${said ? `<li class="guess">${esc(said)}</li> ` : ''}${kinds.map(kin).join(' ')}${also ? ` <li class="also">${esc(also)}</li>` : ''}</ul>` : '';
const noted = (x) => x.notes.map((one) => `<small class="note">${esc(one)}</small>`).join('');
const worldly = (w) => `<li class="${[w.on && 'on', w.orb.seen === false && 'told', !w.kinds.length && !w.also && 'bare', w.rare && 'rare'].filter(Boolean).join(' ')}"><div>${orb(w.orb, 12)}<p><strong>${esc(w.id)}</strong> ${flag(w.flag)}<u>${esc(w.name)}</u>${w.times ? `<q>×${w.times}</q>` : ''}${w.map ? '<i class="gem"></i>' : ''}${w.extra.length ? `<small>${esc(w.extra.join(' · '))}</small>` : ''}${noted(w)}</p><b>${w.upTo ? '<i>up to </i>' : ''}${esc(w.pay)}</b><em class="${w.far ? 'far' : ''}">${esc(w.note)}</em></div>${kins(w)}</li>`;
const chipped = (x) => `<li class="${[x.on && 'on', x.orb.seen === false && 'told', (x.extra.length || x.notes.length || x.odd) && 'has', x.rare && 'rare', x.odd && 'odd'].filter(Boolean).join(' ')}">${orb(x.orb, 10)}${x.did ? '<i class="ok"></i>' : ''}<strong>${esc(x.id)}</strong>${flag(x.flag)}<span>${esc(x.name)}</span>${x.extra.length ? `<small>${esc(x.extra.join(' · '))}</small>` : ''}${noted(x)}</li>`;
// ---- A stream's chat (6.0.3) -----------------------------------------------------------------------------------------------------
// As the old chat box had it: each viewer's badges, their name in their own colour, a chip for a first chat, their emotes as pictures,
// and the crew's answers in your companion's colour. Viewers write all of it, so every word is escaped, a colour that isn't one is left
// out, and a picture comes only from Twitch's or BetterTTV's servers (the only ones an overlay's window lets in).
const ROLE = {broadcaster: 'B', moderator: 'M', vip: 'V', subscriber: 'S', founder: 'F'}, EMOTE = /^https:\/\/(static-cdn\.jtvnw\.net|cdn\.betterttv\.net)\//, INK = /^#[0-9a-f]{6}$/i;
const SPOKEN = {chat: 'chat', crew: 'crew', event: 'event'}, roles = (x) => (x.roles || []).filter((r) => Object.hasOwn(ROLE, r)).map((r) => `<i class="role ${r}">${ROLE[r]}</i>`).join('');
const spoke = (x) => `<li class="${SPOKEN[x.kind] || 'chat'}${x.first ? ' first' : ''}" data-id="${esc(x.id)}"${INK.test(x.colour || '') ? ` data-c="${x.colour}"` : ''}><span class="who">${roles(x)}<strong>${esc(x.mark ? `${x.mark} ${x.who}` : x.who)}</strong>${x.chip ? ` <small>${esc(x.chip)}</small>` : ''}</span> ${(x.parts || []).map((one) => one.emote && EMOTE.test(one.emote) ? `<img class="emote" src="${esc(one.emote)}" alt="${esc(one.text)}">` : esc(one.text)).join('')}</li>`;
// A chat keeps its newest lines, as a chat box does: the oldest go from the top until the rest fit. Only lines new since last time come
// in, and none the first time.
const newest = (list, over) => { const lines = [...list.querySelectorAll('.chat > li')]; for (const line of lines) line.hidden = false; while (lines.length > 1 && over()) lines.shift().hidden = true; };
const arrived = (list, heard, calm) => { const lines = [...list.querySelectorAll('.chat > li[data-id]')]; if (heard && !calm) for (const line of lines) if (!heard.has(line.dataset.id)) line.classList.add('arrive'); return new Set(lines.map((line) => line.dataset.id)); };

// Each list as its own piece, so a signal counting down doesn't draw the worlds again. The world you're asked about is a piece
// by itself: it stays put if the rest has to move.
function pieces(lists) {
  return lists.flatMap((l) => {
    const head = `<h3>${esc(l.title)}${l.side ? `<small>${esc(l.side)}</small>` : ''}</h3>`, rows = rowsOf(l);
    if (l.worlds) return [`${head}<ol class="worlds">${worldly(l.worlds[0])}</ol>`, l.worlds.length > 1 ? `<ol class="worlds">${l.worlds.slice(1).map(worldly).join('')}</ol>` : ''];
    if (l.chips) return [`${head}<ul class="stack">${l.chips.map(chipped).join('')}</ul>`];
    if (l.chat) return l.chat.length ? [`${head}<ol class="chat">${l.chat.map(spoke).join('')}</ol>`] : [];
    if (l.kinds) return l.kinds.length || rows ? [`${head}${rowsOf({rows: l.first})}${l.kinds.length || l.also ? `<ol class="worlds"><li>${kins(l)}</li></ol>` : ''}${rows}`] : [];
    return rows || l.text ? [head + (rows || `<p>${named(l.text)}</p>`)] : l.side ? [head] : [];
  });
}
const TIGHTEST = 3, PACE = 18, HOLD = 5, SHUT = {height: '0px', paddingTop: '0px', paddingBottom: '0px', borderTopWidth: '0px'};

const LATE = {v: ['--v', ''], s: ['--s', 'px'], gap: ['--gap', 'px'], from: ['--from', 'px'], to: ['--to', 'px'], c: ['--c', ''], star: ['--star', '']};
const ruler = document.createElement('canvas').getContext('2d');
const wide = (text, font) => { ruler.font = font; return ruler.measureText(text).width; };
const NUMBER = 46, NUMBER_ROOM = 206, WORDS = 27, LABEL_ROOM = 178, SLIM_ROOM = 155;
// Where there's no room for all of "Next: body BC 2 a, up to", "body" is the word it can do without.
const bodiless = (text) => text.replace(/\b[Bb]ody (?=([A-Z]{1,4} )?\d)/, '');
// Whole things or nothing: the last of `parts` go until the rest fit in `row`.
const fits = (row, parts) => { for (const one of parts) one.hidden = false; while (parts.length > 1 && row.scrollWidth > row.clientWidth + 1) parts.pop().hidden = true; if (parts.length === 1 && row.matches('.foot, .rigs + p') && row.scrollWidth > row.clientWidth + 1) parts[0].hidden = true; };
// A row of life has every kind in it: in full with what each pays, then by family, in smaller letters, without the pay, then in
// two small lines, and three for a world that could have anything (the row of worlds above gives up the height).
const SNUG = ['', 'short', 'short small', 'short bare', 'two short', 'two short bare', 'three short bare'];
function snug(row) {
  const strips = row.closest('.strips'); for (const how of SNUG) { row.className = `snug ${how}`; strips.classList.toggle('packed', how.startsWith('three')); if (row.scrollWidth <= row.clientWidth + 1 && row.scrollHeight <= row.clientHeight + 1) return; }
}

export class Hud {
  constructor(host) { this.host = host; this.$ = (q) => host.querySelector(q); this.seen = new WeakMap(); this.zoom = 1; this.want = 0; this.last = null; this.faces = {}; this.clips = new Map(); this.halves = new Map(); }
  put(q, html) { return this.fill(this.$(q), html); }
  fill(host, html) {
    if (this.seen.get(host) === html) return false; this.seen.set(host, html); host.innerHTML = html;
    for (const [key, [name, unit]] of Object.entries(LATE)) for (const node of host.querySelectorAll(`[data-${key}]`)) node.style.setProperty(name, `${node.dataset[key]}${unit}`);
    for (const node of host.querySelectorAll('[data-fill]')) node.style.setProperty('--fill', `var(--${node.dataset.fill})`);
    return true;
  }
  enter(q) { if (this.calm) return; const node = this.$(q); node.classList.remove('in'); void node.offsetWidth; node.classList.add('in'); }
  mark(key, value) { const next = String(value); if (this.host.dataset[key] !== next) this.host.dataset[key] = next; }
  // The faces as they're worn now (a skin's, or the typeface picked), for measuring words with.
  measure() { const style = getComputedStyle(this.host), face = (name) => style.getPropertyValue(name).trim() || 'sans-serif'; this.faces = {text: face('--face'), show: face('--display')}; this.clips.clear(); this.halves.clear(); this.seen = new WeakMap(); this.room = -1; this.shape = ''; }
  // A name cut to the room there is for it, in the waypoint line's own letters.
  clip(text, room) {
    const key = `${text}|${room}`; if (this.clips.has(key)) return this.clips.get(key);
    const font = `600 12.5px ${this.faces.text}`; let out = String(text);
    if (wide(out, font) > room) { while (out.length > 2 && wide(`${out}…`, font) > room) out = out.slice(0, -1); out = `${out.trim()}…`; }
    if (this.clips.size > 300) this.clips.clear(); this.clips.set(key, out); return out;
  }
  // What the number's about, clear of the star beside it.
  label(text) { const said = String(text || ''); return wide(said, `500 13.5px ${this.faces.text}`) > (this.host.dataset.size === 'slim' ? SLIM_ROOM : LABEL_ROOM) ? bodiless(said) : said; }
  // The number as big as it can be in the room it has; words on two lines at most.
  figureSize(m) {
    const face = this.faces.show, text = String(m.figure ?? '');
    if (m.big === 'huge') return 0;
    if (m.big !== 'words') { const long = wide(text, `400 ${NUMBER}px ${face}`) * .985 + (m.unit ? 5 + wide(m.unit, `500 19px ${this.faces.text}`) : 0); return Math.max(20, Math.floor(Math.min(NUMBER, NUMBER * NUMBER_ROOM / Math.max(1, long)))); }
    const words = text.split(/\s+/);
    for (let size = WORDS; size > 13; size -= 1) {
      const font = `400 ${size}px ${face}`, space = wide(' ', font); let lines = 1, at = 0, fits = true;
      for (const word of words) { const long = wide(word, font); if (long > NUMBER_ROOM) { fits = false; break; } if (at && at + space + long > NUMBER_ROOM) { lines += 1; at = long; } else at += (at ? space : 0) + long; }
      if (fits && lines <= 2) return size;
    }
    return 13;
  }
  // One moment: the same object every tick, with whatever has changed in it.
  show(m, {call = m.call, alarm = false, about = null} = {}) {
    const changed = this.last !== m.key; this.last = m.key; this.mark('moment', m.key); this.mark('tone', m.tone); this.mark('mood', m.figureMood || ''); this.mark('figure', m.big || ''); this.mark('pads', Boolean(m.pads)); this.mark('alarm', alarm);
    if (changed) { this.enter('.figure'); this.enter('.top'); }
    if (this.put('.state b', esc(m.state))) this.corner = null; if (this.put('.where b', esc(m.where || ''))) this.corner = null;
    if (this.put('.where span', `${m.star ? `<i data-star="${starTint(m.star)}"></i>` : ''}<em class="${about?.tone || ''}">${esc(about?.text || '')}</em>`)) { this.mark('star', Boolean(m.star)); this.corner = null; }
    // EDSM's ships through it, today, this week and ever, as the old HUD had them: none is a reading too.
    const t = m.ships, traffic = this.put('.where small', t ? `Traffic <strong>${num(t.day)} / ${num(t.week)} / ${num(t.total)}</strong>` : ''); if (traffic) this.corner = null;
    const labelled = this.put('.figure small', `${esc(this.label(m.label))}${m.aside ? `<em>, ${esc(m.aside)}</em>` : ''}`);   // the aside: only at Slim, which has no room for `sub`
    const figured = this.put('.figure strong', `${esc(m.figure ?? '')}${m.unit ? `<u>${esc(m.unit)}</u>` : ''}`); if (figured) {
      this.host.style.setProperty('--figure-size', `${this.figureSize(m)}px`);
      if (m.big === 'huge' && !this.calm) { const f = this.$('.figure strong'); f.classList.remove('pop'); void f.offsetWidth; f.classList.add('pop'); }
    }
    const under = this.put('.figure p', `${flag(m.flag)}${esc(m.sub || '')}`), facts = this.put('.figure ul', m.facts.map(([words, tone]) => `<li class="${tone || ''}">${words}</li>`).join('')); if (labelled || figured || under || facts || traffic) this.clear();
    this.say(call);
    const go = m.strips.find(([kind]) => kind === 'line')?.[1].go ?? null;
    if (this.put('.strips', m.strips.map(([kind, value]) => `<div class="strip${kind === 'line' ? ' wide' : ''}">${kind === 'line' ? waypoints(value, {clip: (text, room) => this.clip(text, room), width: (text) => wide(text, `600 12.5px ${this.faces.text}`), go: go === null ? null : 0}) : ROWS[kind](value)}</div>`).join(''))) { this.$('.strips').classList.remove('packed'); for (const row of this.host.querySelectorAll('.strip > p')) if (row.matches('.snug')) snug(row); else fits(row, [...row.querySelectorAll('span')]); }
    if (go !== null) this.host.style.setProperty('--go', Number(go).toFixed(4));
    this.lay(m);
    if (this.put('.foot', `${m.foot.map(footed).join('')}${m.chips?.length ? `<ul>${m.chips.map(chip).join('')}</ul>` : ''}`)) this.trim();
    this.put('.extra', m.pads && window.VoidPadMap ? window.VoidPadMap.svg(m.pads, 'padmap') : '');
  }
  // The figure grows upward, so with large letters its last facts give way to the system's name; which species it could be never does.
  clear() {
    const box = this.$('.figure'), facts = [...box.querySelectorAll('li')], spare = facts.filter((one) => !one.matches('.names')); for (const one of facts) one.hidden = false; if (this.host.dataset.size === 'slim' || this.host.dataset.holo === 'off') return;
    const named = this.$('.top').offsetTop + this.$('.where').offsetHeight - 2; while (spare.length && box.offsetTop < named) spare.pop().hidden = true;
  }
  // ---- Its lists ------------------------------------------------------------------------------------------------------------
  // In the page's own pixels: how tall something is, the HUD without its list, and the window it wants. That's for the whole list
  // while it's still opening, and for what's left of it while it closes.
  high(node) { return node.getBoundingClientRect().height / this.zoom; }
  // One for each piece of it, after the first (that one's .lead, wherever it is: see glide).
  get slots() { return [...this.$('.moves').children].filter((node) => !node.matches('.lead')); }
  get base() { return this.high(this.host) - this.high(this.$('.list')); }
  get height() { return Math.max(this.high(this.host), this.base + this.want); }
  // A Tall one's lists. Most say what didn't fit. A survey's (`whole`) never leave anything out: they're set tighter a step at a
  // time (shorter rows and the signals side by side, then the kinds, then the worlds only worth mapping), and what's still too
  // long moves.
  lay(m) {
    const list = this.$('.list'), lead = this.$('.lead'), moves = this.$('.moves'), whole = Boolean(m.whole); if (!this.tall) { this.shut(); return; }
    const all = whole ? pieces(m.lists) : [shared(m.lists, ((this.most || TALLEST) - 344 - 18 - (this.rowsGrow || 0)) / (ROW * (this.listScale || 1))).map(listed).join('')], first = whole && m.lists[0]?.worlds ? all.shift() : '';
    while (this.slots.length < all.length) moves.append(document.createElement('div'));
    let changed = this.fill(lead, first); for (const [i, node] of this.slots.entries()) changed = this.fill(node, all[i] || '') || changed;
    if (changed) this.heard = arrived(list, this.heard, this.calm);
    const room = (this.most || TALLEST) - this.base; if (!first && !all.some(Boolean) || room < 60) { this.shut(); return; }
    // Only the figures in it ticking over moves nothing.
    const was = this.shape; if (changed) this.shape = [first, ...all].join().replace(/\d/g, '#');
    if (this.want && this.host.dataset.whole === String(whole) && Math.abs(room - this.room) < 1 && (!changed || this.shape === was)) return;
    const from = this.want || this.closing ? this.high(list) : 0; this.stop(); this.held({}); this.room = room; this.glide(0); this.mark('listed', true); this.mark('whole', whole); this.mark('tight', 0);
    if (whole) { newest(list, () => this.high(list) > room); for (let tight = 0; this.high(list) > room && tight < TIGHTEST;) this.mark('tight', ++tight); if (this.high(list) > room + .5) this.glide(room); }
    this.want = this.high(list); this.slide(from);
  }
  // It opens and closes rather than jumps. Its window takes a moment to follow, so till then there's as much of it as there's
  // room for, with the foot still under it (grow() has the rest, once the window's there).
  slide(from = this.high(this.$('.list'))) {
    const list = this.$('.list'), room = innerHeight / this.zoom - this.base, to = this.want <= room + 2 ? this.want : Math.max(0, room), at = (px) => px < 17 ? SHUT : {height: `${px}px`}; this.stop(); this.held(to < this.want ? at(to) : {});
    if (this.calm || Math.abs(from - to) < 2) { if (!this.want) this.closed(); return; }
    this.closing = !this.want; this.sliding = list.animate([at(from), at(to)], {duration: 260, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: this.want ? 'none' : 'forwards'}); this.slid = setTimeout(() => this.want ? this.stop() : this.closed(), 280);
  }
  grow() { if (this.want) this.slide(); }
  stop() { clearTimeout(this.slid); this.sliding?.cancel(); this.sliding = null; this.closing = false; }
  shut() { if (!this.want || this.closing) return; this.want = 0; this.slide(); }
  held(shape) { for (const key of Object.keys(SHUT)) this.$('.list').style[key] = shape[key] || ''; }
  closed() { this.stop(); this.glide(0); this.mark('listed', false); this.held({}); for (const node of [this.$('.lead'), ...this.slots]) this.fill(node, ''); }
  // Down through what doesn't fit, a moment at each end, and from the top again. With less motion, a page at a time.
  glide(room) {
    const run = this.$('.run'), moves = this.$('.moves'), lead = this.$('.lead'), list = this.$('.list'), high = (node) => this.high(node); if (this.moving) { this.moving.cancel(); this.moving = null; } run.style.height = '';
    if (lead.parentElement !== list) list.prepend(lead); this.mark('glides', Boolean(room)); if (!room) return;
    // The world you're asked about stays where it is, unless that leaves no room to see the rest go by.
    if (room - high(list) + high(run) < 60) moves.prepend(lead);
    const view = Math.max(20, room - high(list) + high(run)), far = high(run) - view, pages = Math.ceil(far / (view * .8)), down = this.calm ? pages * HOLD : far / PACE, long = HOLD + down + HOLD + .8, at = (s) => s / long, y = (px) => `translateY(${-px}px)`;
    run.style.height = `${view}px`;
    this.moving = moves.animate([{offset: 0, transform: y(0), opacity: 1}, {offset: at(HOLD), transform: y(0), opacity: 1, easing: `steps(${Math.max(1, this.calm ? pages : Math.round(far * this.zoom * devicePixelRatio))})`}, {offset: at(HOLD + down), transform: y(far), opacity: 1}, {offset: at(2 * HOLD + down), transform: y(far), opacity: 1}, {offset: at(2 * HOLD + down + .4), transform: y(far), opacity: 0, easing: 'step-end'}, {offset: at(2 * HOLD + down + .401), transform: y(0), opacity: 0}, {offset: 1, transform: y(0), opacity: 1}], {duration: long * 1000, iterations: Infinity});
  }
  say(call) {
    const node = this.$('.call'), strong = this.$('.call strong'), span = this.$('.call span'); this.put('.call i', ICON[call.icon] || ICON.yes); const worded = this.put('.call strong', esc(call.words));
    // New words come in; a number ticking in them doesn't.
    const saying = String(call.words).replace(/[\d.,:°]+/g, '#'); if (this.saying !== saying) { this.saying = saying; this.enter('.call strong'); }
    // `less`: the same in fewer words, for when the note would be cut off where it counts; then in smaller letters, as a Slim
    // one's always are when they have to be.
    const noted = this.put('.call span', esc(call.note || '')), cut = () => span.scrollWidth > span.clientWidth;
    if (worded || noted) {
      strong.textContent = call.words; span.textContent = call.note || ''; span.style.fontSize = '';
      if (cut()) span.textContent = bodiless(span.textContent);
      if (call.less && cut()) [strong.textContent, span.textContent] = call.less;
      if ((call.less || this.host.dataset.size === 'slim') && cut()) span.style.fontSize = `${Math.max(12, Math.floor(parseFloat(getComputedStyle(span).fontSize) * span.clientWidth / span.scrollWidth * 10) / 10)}px`;
    }
    for (const [key, value] of [['mood', call.mood], ['loud', Boolean(call.loud)]]) if (node.dataset[key] !== String(value)) node.dataset[key] = String(value);
  }
  // The switches that fit: the least of them go first.
  trim() { const foot = this.$('.foot'); fits(foot, [...foot.querySelectorAll('li')]); }
  // Choosing a page: which are there now, which one the game would pick, and the one you're on.
  rail({on, auto, pages, held}, seconds = 3) {
    this.put('.rail', `${pages.map(({id, there}) => `<i class="${id === on ? 'on' : there ? '' : 'none'}${id === auto ? ' auto' : ''}">${PAGES[id]?.[1] || ''}</i>`).join('')}<b>${esc(`${PAGES[on]?.[0] || on}, ${held ? 'held' : 'following'}`)}</b>`);
    this.mark('rail', true); clearTimeout(this.railing); this.railing = setTimeout(() => this.mark('rail', false), seconds * 1000);
  }
  // Names that stand over things in the hologram: `list` is [{x, y, text, tone, rank}], in the stage's own pixels. Where two
  // would land on each other, the lower rank stays (the first in the list, when they're the same).
  labels(list, room = 500) {
    const host = this.$('.labels'), taken = [], half = (text) => { if (!this.halves.has(text)) { if (this.halves.size > 300) this.halves.clear(); this.halves.set(text, wide(text, `600 12.5px ${this.faces.text}`) / 2); } return this.halves.get(text); };
    if (!this.corner) { const lines = [...this.$('.where').querySelectorAll('b, em, i, small')].map((node) => { if (node.matches('i')) return node.getBoundingClientRect(); const said = document.createRange(); said.selectNodeContents(node); return said.getBoundingClientRect(); }).filter((one) => one.width), at = this.host.getBoundingClientRect(), said = this.$('.state').getBoundingClientRect(); this.corner = {left: (Math.min(room * this.zoom, ...lines.map((one) => one.left - at.left))) / this.zoom, bottom: Math.max(0, ...lines.map((one) => one.bottom - at.top)) / this.zoom, state: {right: (said.right - at.left) / this.zoom, bottom: (said.bottom - at.top) / this.zoom}}; }
    // Clear of the lines in both top corners, and never over the top edge.
    const placed = list.map((l, i) => { const h = half(l.text), x = Math.max(h + 8, Math.min(room - h - 8, l.x)); return {...l, i, h, x, y: l.y < this.corner.bottom + 7 && x + h > this.corner.left - 6 ? this.corner.bottom + 8 : Math.max(l.y, x - h < this.corner.state.right + 8 ? this.corner.state.bottom + 8 : 11)}; }).sort((a, b) => (a.rank || 0) - (b.rank || 0) || a.i - b.i);
    for (const one of placed) { one.gone = taken.some((t) => Math.abs(t.x - one.x) < t.h + one.h + 3 && Math.abs(t.y - one.y) < 12); if (!one.gone) taken.push(one); }
    while (host.children.length < list.length) host.append(document.createElement('span'));
    [...host.children].forEach((node, i) => { const l = placed.find((one) => one.i === i); node.hidden = !l || l.gone; if (node.hidden) return; if (node.textContent !== l.text) node.textContent = l.text; if (node.dataset.tone !== l.tone) node.dataset.tone = l.tone; node.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px) translate(-50%, -50%)`; });
  }
}
