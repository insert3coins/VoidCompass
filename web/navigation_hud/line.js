// The way ahead as a line of stars: the next few with their names, the rest as close together as they need to be, and
// where it ends. Green as far as the tank takes you, with a mark over the star to scoop at by then. A filled star is one
// you can scoop, a ring one you can't; a neutron star has its jets, and one of your own stops is a diamond.
import {esc, known, num, starChip, starTint} from '../assets/holo/words.js';

const WIDE = 468, Y = 24, f = (n) => Number(n.toFixed(1));
// How far each leg is: light years, or how many jumps when it's more than one.
const leg = (stop) => stop.jumps > 1 ? `${num(stop.jumps)} jumps` : known(stop.ly) ? num(stop.ly, stop.ly < 100 ? 1 : 0) : '';

// `way` is the deck's (hud_moments.way_ahead): {stops, count, done, tank}, its stops from the one you're at, each with its
// place on the route (n), since a long one comes thinned. `clip(text, room)` cuts a name to the room it has, `width(text)`
// is how long it is.
// `go`, nought to one, is how far you are to the next while you're in witch space; null when you aren't.
export function waypoints(way, {clip = (text) => text, width = (text) => text.length * 6.6, go = null} = {}) {
  const stops = way?.stops || [], count = way?.count ?? stops.length - 1; if (count < 1 || stops.length < 2) return '';
  const x0 = way.done ? 30 : 13, end = WIDE - 13, few = count <= 5, shown = few ? count : 3, step = few ? (end - x0) / count : 92, rest = few ? 0 : count - shown - 1, from = x0 + step * shown + 30, to = end - 30;
  const x = (n) => n <= shown ? x0 + step * n : n >= count ? end : rest > 1 ? from + (to - from) * (n - shown - 1) / (rest - 1) : (from + to) / 2;
  const tank = way.tank, reach = Math.min(count, tank?.reach ?? 0), out = [], names = [];
  if (way.done) out.push(`<line class="gone" x1="0" x2="${x0 - 15}" y1="${Y}" y2="${Y}"/>`);
  out.push(`<line class="ahead" x1="${f(x(reach))}" x2="${end}" y1="${Y}" y2="${Y}"/>`);
  if (reach) out.push(`<line class="reach" x1="${x0}" x2="${f(x(reach))}" y1="${Y}" y2="${Y}"/>`);
  if (reach && reach < count && tank.sure) out.push(`<path class="dry" d="M${f(x(reach))} ${Y - 11}v22"/>`);
  if (rest) {
    const wide = rest > 1 ? (to - from) / (rest - 1) : 8, dots = wide >= 9, thick = Math.max(1, Math.min(3, wide - .8));
    for (const stop of stops) {
      if (stop.n <= shown || stop.n >= count) continue; const at = x(stop.n), tint = starTint(stop.star), dull = stop.scoop === false;
      out.push(dots ? `<circle cx="${f(at)}" cy="${Y}" r="3.6" fill="${dull ? 'var(--line)' : tint}" stroke="${tint}" stroke-width="1.3"/>`
        : `<rect x="${f(at - thick / 2)}" y="${Y - (dull ? 3.5 : 7.5)}" width="${f(thick)}" height="${dull ? 7 : 15}" fill="${tint}"/>`);
    }
    out.push(`<text class="leg" x="${f((from + to) / 2)}" y="${Y - 12}">${num(rest)} more</text>`);
  }
  for (const stop of stops) {
    const i = stop.n; if (i > shown && i < count) continue;
    const at = f(x(i)), tint = starTint(stop.star), here = i === 0, next = i === 1, last = i === count, r = here ? 9 : next ? 12.5 : last ? 10 : 9.5;
    if (stop.boost && !here) out.push(`<path class="jets" d="M${at} ${Y - r - 9}V${Y + r + 9}"/>`);
    if (last) out.push(`<path class="end" d="M${at} ${Y - 16}l16 16-16 16-16-16z"/>`);
    if (stop.stop) out.push(`<path d="M${at} ${Y - r}l${r} ${r}-${r} ${r}-${r}-${r}z" fill="${next ? 'var(--text)' : 'var(--line)'}" stroke="var(--text)" stroke-width="1.5"/>`);
    else out.push(`<circle class="${next ? 'next' : ''}" cx="${at}" cy="${Y}" r="${r}" fill="${here || stop.scoop === false || !stop.star ? 'var(--line)' : next ? tint : `color-mix(in srgb, ${tint} 34%, var(--line))`}" stroke="${tint}" stroke-width="${here ? 2 : 1.6}"/>`);
    if (here) out.push(`<circle cx="${at}" cy="${Y}" r="3.2" fill="var(--text)"/>`);
    else if (!stop.stop) out.push(`<text class="star${next ? ' big' : ''}" x="${at}" y="${Y + (next ? 4.9 : 4.3)}" fill="${next && stop.star && stop.scoop !== false ? '#0a0d11' : tint}">${esc(stop.star ? starChip(stop.star) : '?')}</text>`);
    if (i && i <= shown) { const far = leg(stop); if (far) out.push(`<text class="leg${next ? ' go' : ''}" x="${f((x(i - 1) + x(i)) / 2)}" y="${Y - 10}">${esc(far)}</text>`); }
    names.push({at: x(i), text: here ? 'Here' : stop.name, next, last, here, room: here ? 60 : last ? Math.max(128, step * .75) : step - 6});
  }
  // From the last one back: each under its star, moved along or cut short where it would run into the one after it, and left
  // out when there'd only be a letter or two of it.
  let edge = WIDE;
  for (const one of names.reverse()) {
    let text = clip(one.text, one.room), long = width(text), right = one.last ? WIDE : one.here ? long : Math.min(one.at + long / 2, edge);
    if (right > edge || right < one.at + 6) { const left = edge - (one.here ? 0 : one.at - 13); if (left < 44) continue; text = clip(one.text, left); long = width(text); right = Math.min(edge, one.here ? long : one.at - 13 + long); }
    edge = right - long - 9; out.push(`<text class="name${one.next ? ' go' : ''}" x="${f(right)}" y="${Y + 31}">${esc(text)}</text>`);
  }
  if (tank?.sure && tank.scoop_by && reach < count && tank.scoop_by <= shown) out.push(`<path class="cup" d="M${f(x(tank.scoop_by) - 5)} ${Y - 19}h10l-5 6z"/>`);
  if (go !== null) out.push(`<g class="you" data-from="${f(x(0))}" data-to="${f(x(1))}"><path d="M-7 -6L8 0L-7 6L-4 0Z"/></g>`);
  return `<svg class="line" viewBox="0 0 ${WIDE} 62">${out.join('')}</svg>`;
}
