// GalNet's Ticker (6.0.4): its latest dispatches going by on one bar, each its headline, its date and its story. own-says.js says
// which (`tape`) and how fast; this lays them out and moves them. The track holds enough copies to cover the bar and moves by exactly
// one of them before it starts again, so it never jumps. With less motion it holds one story still, and the deck says when the next is up.
import {esc} from '../assets/holo/words.js';

const PACE = 75;          // the track's own speed, in the page's pixels a second; playbackRate makes it yours
const LEAD = 22;          // the first headline starts clear of the bar's soft edge (styles.css, .track)
const SOFT = 34;          // how much of the bar's far end fades out
const READING = .3;       // how far along the bar a story is being read: its light on the relay is the one that's lit

const one = (s) => `<span class="story${s.fresh ? ' fresh' : ''}">${s.fresh ? '<em>Just in</em>' : ''}<b>${esc(s.title)}</b>${s.when ? `<time>${esc(s.when)}</time>` : ''}${s.text ? `<span>${esc(s.text)}</span>` : ''}</span>`;

export class Tape {
  constructor(host) { Object.assign(this, {host, bar: host.querySelector('.by'), track: host.querySelector('.track'), count: host.querySelector('.count'), key: '', ids: [], starts: [], long: 0, view: 0, moving: null}); }
  // Laid out again at the next show: the letters it was measured in have changed.
  forget() { this.key = ''; }
  show(tape, {calm = false, zoom = 1, visible = true, words = ''} = {}) {
    const all = tape?.stories || [], held = calm ? [all[tape?.on] || all[0]].filter(Boolean) : all, key = JSON.stringify([calm, zoom.toFixed(3), Math.round(innerWidth), held, held.length ? '' : words]);
    const news = tape?.news && !calm ? `${tape.news} new` : ''; if (this.count.textContent !== news) { this.count.textContent = news; this.count.hidden = !news; this.key = ''; }
    if (key !== this.key) { this.key = key; this.lay(held, calm, zoom, words); }
    if (!this.moving) return;
    this.moving.playbackRate = (Number(tape.run) || PACE) / PACE;
    if (visible && this.moving.playState === 'paused') this.moving.play(); else if (!visible && this.moving.playState === 'running') this.moving.pause();
  }
  lay(stories, calm, zoom, words) {
    // Where it had got to, to go on from there; from the newest when one has just come in.
    const at = this.reading(), ids = stories.map((s) => s.id), more = ids.some((id) => !this.ids.includes(id)); this.ids = ids;
    this.moving?.cancel(); this.moving = null; this.starts = []; this.host.dataset.still = String(calm || !stories.length);
    this.track.innerHTML = stories.length ? `<div class="round">${stories.map((s) => `${one(s)}${calm ? '' : '<i></i>'}`).join('')}</div>` : `<div class="round"><span class="story"><span>${esc(words)}</span></span></div>`;
    if (!stories.length) return; if (calm) { this.fit(zoom); return; }
    const wide = (node) => node.getBoundingClientRect().width / zoom, first = this.track.firstElementChild, left = first.getBoundingClientRect().left; this.long = wide(first); this.view = wide(this.bar);
    if (!this.long || !this.view) { this.key = ''; return; }        // no room to measure in yet
    this.starts = [...first.querySelectorAll('.story')].map((node) => (node.getBoundingClientRect().left - left) / zoom);
    for (let n = Math.ceil(this.view / this.long); n > 0; n--) { const copy = first.cloneNode(true); copy.setAttribute('aria-hidden', 'true'); this.track.append(copy); }
    this.moving = this.track.animate([{transform: 'translateX(0)'}, {transform: `translateX(${-this.long}px)`}], {duration: this.long / PACE * 1000, iterations: Infinity});
    // Starting afresh, the newest is at the reading mark, with the end of the last one ahead of it: there's time to read how it begins.
    const back = at && !more ? ids.indexOf(at.id) : -1, from = (back >= 0 ? this.starts[back] + at.into : .5) + LEAD - this.view * READING;
    this.moving.currentTime = (from % this.long + this.long) % this.long / PACE * 1000;
  }
  // Held still, nothing brings the end of a headline into view: one that's too long for the bar goes in smaller letters, by itself.
  fit(zoom) {
    const story = this.track.querySelector('.story'), headline = story.querySelector('b'), edge = this.bar.getBoundingClientRect().right - SOFT * zoom, right = (node) => node.getBoundingClientRect().right, date = story.querySelector('time');
    if (!this.bar.clientWidth) { this.key = ''; return; }
    if (right(date || headline) > edge) story.classList.add('lone');
    if (right(headline) <= edge) return;
    const {left, width} = headline.getBoundingClientRect(); headline.style.fontSize = `${Math.min(16, Math.max(12 / zoom, 15.7 * (edge - left) / width)).toFixed(2)}px`; story.classList.add('fitted');
  }
  // The story at the reading mark: which it is, and how far into it the mark is.
  reading() {
    if (!this.moving || !this.long) return null;
    const gone = (Number(this.moving.currentTime) || 0) / 1000 * PACE % this.long, mark = (gone + this.view * READING - LEAD + this.long) % this.long, index = Math.max(0, this.starts.findLastIndex((x) => x <= mark));
    return {index, id: this.ids[index], into: mark - this.starts[index]};
  }
}
