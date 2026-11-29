// The film: your year, chapter by chapter, across the galaxy. Each chapter flies to its place (or pulls back to the whole
// route), shows its figures, and is told by whoever stood watch then, or by the narrator you chose, in their own words
// and their own voice (made by Void Compass, played here in the film's mix: vc.narrate with audio), with the words on
// screen too. The road draws itself month by month; postcards hang where you took them; the crew speak in their own
// words; the Watcher gives its verdict. Space pauses, the arrows step, Esc ends it (and the atlas opens).
import {monthCss} from "./lib/galaxy.js";

const NAMES = {watcher: "The Watcher", aster: "Aster", axiom: "Axiom", meridian: "Meridian", lyra: "Lyra", nova: "Nova"};
const $ = (id) => document.getElementById(id);
const esc = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"})[c]);
const words = (text) => String(text || "").split(/\s+/).filter(Boolean).length;

/** The crew's lines in their own voices, made ahead (one at a time) and played in the film's mix. */
export class Voices {
  constructor({context, output, volume = 0.9}) {
    this.context = context;
    this.volume = volume;
    this.gain = context.createGain();
    this.gain.gain.value = volume;
    this.gain.connect(output);
    // How loud the line is as it plays (before its volume), for the speaker's display to move with it.
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.connect(this.gain);
    this.samples = new Float32Array(this.analyser.fftSize);
    this.cache = new Map();
    this.queue = Promise.resolve();
    this.last = 0;
  }

  /** A line's sound (an AudioBuffer), or null when that crewmate's voice isn't downloaded. */
  get(line) {
    const key = `${line.as}|${line.text}`;
    if (!this.cache.has(key)) {
      const round = this.round || 0;
      this.waiting ||= new Set();
      this.waiting.add(key);
      this.cache.set(key, this.queue = this.queue.then(() => this.make(line, round)).finally(() => this.waiting.delete(key)));
    }
    return this.cache.get(key);
  }

  /** The film stopped: lines asked for ahead and not yet begun aren't made (they're asked for again if needed). */
  forget() {
    this.round = (this.round || 0) + 1;
    for (const key of this.waiting || []) this.cache.delete(key);
  }

  async make(line, round = this.round || 0) {
    if (round !== (this.round || 0)) return null;
    const wait = 250 - (performance.now() - this.last);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    if (round !== (this.round || 0)) return null;
    this.last = performance.now();
    try {
      const {audio} = await vc.narrate(line.text, {as: line.as, audio: true});
      return audio ? await this.context.decodeAudioData(await audio.arrayBuffer()) : null;
    } catch (_error) {
      return null;
    }
  }

  /** Every line made, before a recording starts (so the film never waits on one). */
  async prepare(lines, progress = () => {}) {
    let done = 0;
    for (const line of lines) {
      await this.get(line);
      done += 1;
      progress(done, lines.length);
    }
  }

  /** Plays a line; done when it ends, when the film moves on, or (if the mix's clock stalls) when it should have ended,
   *  counting only while the mix runs (so a pause holds it). */
  play(buffer, cancelled) {
    return new Promise((resolve) => {
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.analyser);
      let left = buffer.duration + 0.6;
      let last = performance.now();
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearInterval(check);
        try { source.stop(); } catch { /* ended */ }
        source.disconnect();
        resolve();
      };
      const check = setInterval(() => {
        const now = performance.now();
        if (this.context.state === "running") left -= (now - last) / 1000;
        last = now;
        if (cancelled() || left <= 0) finish();
      }, 100);
      source.onended = finish;
      source.start();
    });
  }

  /** How loud the line playing is now, 0..1. */
  level() {
    this.analyser.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const sample of this.samples) sum += sample * sample;
    return Math.min(1, Math.sqrt(sum / this.samples.length) * 4.5);
  }

  /** Their volume (the "voices volume" setting: 0 is quiet), now. */
  setVolume(volume) {
    this.volume = volume;
    this.gain.gain.setTargetAtTime(volume, this.context.currentTime, 0.1);
  }
}

export class Film {
  /** `telling`: who tells it (the settings): {words (no voices), tellers ({chapter id: who}: Year.tellers), crew (who's
   *  in the crew chapter; empty: all of them), names ({id: name})}. */
  constructor({galaxy, model, music = null, voices = null, context = null, telling = {}, recording = false, onEnd = () => {}}) {
    this.galaxy = galaxy;
    this.model = model;
    this.chapters = model.chapters || [];
    this.music = music;
    this.context = context;
    this.recording = recording;
    this.onEnd = onEnd;
    this.index = 0;
    this.token = 0;
    this.playing = false;
    this.paused = false;
    this.names = {...NAMES};
    for (const chapter of this.chapters) for (const voice of chapter.voices || []) this.names[voice.as] = voice.name;
    this.setTelling(telling, voices);
    this.keys = (event) => {
      // Not while you're in its settings or picking a track.
      if (!this.playing || this.recording || event.target.closest?.("input, select, textarea, .vw-picker, .vw-film-options")) return;
      if (event.key === " ") { event.preventDefault(); this.toggle(); }
      else if (event.key === "ArrowRight") this.next();
      else if (event.key === "ArrowLeft") this.previous();
      else if (event.key === "Escape") this.stop(true);
    };
    document.addEventListener("keydown", this.keys);
  }

  nameOf(who) {
    return this.names[who] || (String(who).startsWith("plugin-") ? String(who).slice(7).replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "Your crew");
  }

  /** Who tells it, from the next line on (also when the settings change while it plays). */
  setTelling({words = false, tellers = {}, crew = [], names = {}} = {}, voices = this.allVoices) {
    this.allVoices = voices;
    this.voices = words ? null : voices;
    this.words = words;
    this.tellers = tellers;
    this.crew = crew;
    Object.assign(this.names, names);
  }

  /** A chapter's narration as this film tells it. */
  lineOf(chapter) {
    return window.Year.narrateAs(this.model, chapter, this.tellers[chapter.id] || "");
  }

  /** The crew chapter's own words, of those in the film. */
  voicesOf(chapter) {
    return window.Year.inTheFilm(chapter, this.crew);
  }

  /** Every line the film says, in order (to make the voices ahead). */
  lines() {
    const out = [];
    for (const chapter of this.chapters) {
      out.push(this.lineOf(chapter));
      out.push(...this.voicesOf(chapter));
    }
    return out.filter((line) => line?.text);
  }

  // -- playing --------------------------------------------------------------------------------------------------------------
  async play(from = 0) {
    this.playing = true;
    this.paused = false;
    this.index = Math.max(0, Math.min(from, this.chapters.length - 1));
    document.body.classList.add("filming");
    document.body.classList.toggle("film-recording", this.recording);
    this.dots();
    this.music?.start();
    if (this.voices) for (const line of this.lines().slice(0, 4)) this.voices.get(line);
    for (;;) {
      if (!this.playing || this.index >= this.chapters.length) break;
      const token = this.token;
      try {
        await this.chapter(this.chapters[this.index], this.index, token);
      } catch (error) {
        vc.warn("A chapter stumbled:", error);
      }
      if (!this.playing) return;
      if (token === this.token) this.index += 1;
    }
    if (this.playing) this.stop(true);
  }

  stop(ended = false) {
    if (!this.playing) return;
    this.playing = false;
    this.token += 1;
    this.galaxy.settle();
    this.galaxy.follow = false;
    this.galaxy.onFrame = null;
    this.speaker = "";
    this.talking = this.voiced = false;
    this.allVoices?.forget?.();
    this.music?.duck(false);
    if (this.paused) this.context?.resume();
    document.body.classList.remove("filming", "film-paused", "film-recording");
    $("f-options").hidden = true;
    $("f-settings").classList.remove("on");
    $("f-month").textContent = "";
    this.subtitle(null);
    this.postcard(null);
    if (ended) this.onEnd();
  }

  dispose() {
    this.stop(false);
    document.removeEventListener("keydown", this.keys);
  }

  toggle() {
    if (this.recording) return;
    this.paused = !this.paused;
    document.body.classList.toggle("film-paused", this.paused);
    $("f-pause").textContent = this.paused ? "▶" : "❚❚";
    if (this.paused) { this.context?.suspend(); this.music?.pause?.(); } else { this.context?.resume(); this.music?.resume?.(); }
  }

  next() { if (this.recording) return; if (this.index < this.chapters.length - 1) this.go(this.index + 1); else this.stop(true); }
  previous() { if (!this.recording) this.go(Math.max(0, this.index - 1)); }

  go(index) {
    if (this.recording) return;
    this.index = index;
    this.token += 1;
    this.galaxy.settle();
  }

  /** Waits `ms` (not while paused), or until the film moves on: false when it did. */
  sleep(ms, token) {
    return new Promise((resolve) => {
      let left = ms;
      let last = performance.now();
      const tick = () => {
        if (token !== this.token || !this.playing) return resolve(false);
        const now = performance.now();
        if (!this.paused) left -= now - last;
        last = now;
        if (left <= 0) return resolve(true);
        setTimeout(tick, 60);
      };
      tick();
    });
  }

  /** A line in its crewmate's own voice (when theirs is downloaded) and on screen; the words alone at reading pace. */
  async speak(line, token) {
    if (!line?.text || token !== this.token) return;
    this.subtitle(this.nameOf(line.as), line.text, line.as);
    // Who's speaking, for their display: `talking` while the line lasts, `voiced` while it's heard.
    this.speaker = line.as;
    const buffer = this.voices ? await this.voices.get(line) : null;
    if (token !== this.token) return;
    // A mix the browser hasn't let start (no click yet) would never finish a line: the words alone, then.
    const running = !this.context || this.context.state === "running" || this.paused;
    this.talking = true;
    if (buffer && running) {
      this.voiced = true;
      this.music?.duck(true);
      await this.voices.play(buffer, () => token !== this.token || !this.playing);
      this.voiced = false;
      this.talking = false;
      this.music?.duck(false);
      await this.sleep(450, token);
    } else {
      await this.sleep(Math.max(3400, words(line.text) * 340), token);
      this.talking = false;
    }
  }

  // -- a chapter ----------------------------------------------------------------------------------------------------------
  async chapter(chapter, index, token) {
    const galaxy = this.galaxy;
    this.show(chapter, index);
    this.music?.chapter(index, chapter.id);
    galaxy.follow = false;
    galaxy.focusMarker(chapter.place ? chapter.id : null);
    // The next few lines made while this one plays.
    if (this.voices) for (const line of this.lines().slice(0, 8 + index * 2)) this.voices.get(line);
    if (chapter.id === "opening") galaxy.setReveal(0, 0);
    if (chapter.id === "road") return this.road(chapter, token);
    // North up all the way, as the Galactic Atlas has it (the bubble at the bottom, Beagle Point at the top): the
    // camera rises, dives and tilts, but never turns the galaxy round.
    const moves = [];
    if (chapter.shot === "galaxy") {
      moves.push(galaxy.flyTo(galaxy.galaxyView(), 4.5));
    } else if (chapter.shot === "route" || (chapter.shot === "tour" && !chapter.place)) {
      moves.push(galaxy.flyTo(galaxy.fitView({pitch: 1.05, upTo: Math.max(galaxy.reveal, 0.001)}), 3.5));
    } else if (chapter.place) {
      const at = chapter.at ? galaxy.progressAt(chapter.at) : null;
      if (at !== null && at > galaxy.reveal) moves.push(galaxy.revealTo(at, 2.6));
      moves.push(galaxy.flyTo({pos: chapter.place.pos, distance: chapter.id === "began" ? 2.2 : 3.2, pitch: 0.72, yaw: 0}, 4));
    }
    const told = this.speak(this.lineOf(chapter), token);
    await Promise.all([...moves, told]);
    if (token !== this.token) return;
    if (chapter.tour) await this.tour(chapter.tour, token);
    for (const voice of this.voicesOf(chapter)) {
      if (token !== this.token) return;
      await this.speak(voice, token);
    }
    await this.sleep(chapter.id === "finale" ? 2600 : 1100, token);
  }

  /** The road: the route draws itself month by month, the camera riding along, then the whole of it. */
  async road(chapter, token) {
    const galaxy = this.galaxy;
    const fit = galaxy.fitView({pitch: 1.0});
    const follow = Math.min(22, Math.max(1.8, fit.distance * 0.3));
    const head = galaxy.pointAt(galaxy.reveal) || galaxy.points?.[0];
    if (head) await galaxy.flyTo({pos: head, distance: follow, pitch: 0.82, yaw: 0}, 2.5);
    if (token !== this.token) return;
    galaxy.follow = true;
    const seconds = Math.min(28, Math.max(12, (this.model.months || []).filter((month) => month.jumps).length * 2.2));
    galaxy.onFrame = () => this.month(galaxy.pointAt(galaxy.reveal));
    // Over the months you flew, not the calendar: a year that stopped in March shouldn't sit still till December.
    const last = galaxy.progress?.length ? galaxy.progress[galaxy.progress.length - 1] : 1;
    const drawn = galaxy.revealTo(last, seconds);
    await Promise.all([drawn, this.speak(this.lineOf(chapter), token)]);
    galaxy.onFrame = null;
    galaxy.setReveal(1, 0);
    galaxy.follow = false;
    $("f-month").textContent = "";
    if (token !== this.token) return;
    await galaxy.flyTo(fit, 3.5);
    await this.sleep(1200, token);
  }

  /** The postcards, where you took them. */
  async tour(stops, token) {
    for (const stop of stops) {
      if (token !== this.token) break;
      this.postcard(stop);
      if (stop.place) await this.galaxy.flyTo({pos: stop.place.pos, distance: 2.4, pitch: 0.7, yaw: 0}, 3);
      await this.sleep(3400, token);
    }
    this.postcard(null);
  }

  // -- on screen ------------------------------------------------------------------------------------------------------------
  dots() {
    $("f-dots").innerHTML = this.chapters.map((chapter, index) =>
      `<button type="button" data-chapter="${index}" title="${esc(chapter.kicker || chapter.id)}"></button>`).join("");
  }

  show(chapter, index) {
    const card = $("f-card");
    card.classList.remove("in");
    void card.offsetWidth;
    $("f-kicker").textContent = chapter.kicker || "";
    $("f-title").textContent = chapter.title || "";
    $("f-figures").innerHTML = (chapter.figures || []).map((figure) =>
      `<div class="fig"><b>${esc(figure.value)}</b><span>${esc(figure.label)}</span></div>`).join("");
    card.dataset.chapter = chapter.id;
    card.classList.add("in");
    document.querySelectorAll("#f-dots button").forEach((dot, at) => { dot.classList.toggle("on", at === index); dot.classList.toggle("done", at < index); });
  }

  month(point) {
    if (!point) return;
    const moment = new Date(point[3] * 1000);
    const name = moment.toLocaleString(undefined, {month: "long"}).toUpperCase();
    const label = $("f-month");
    if (label.dataset.month !== String(moment.getMonth()) || !label.textContent) {
      label.dataset.month = String(moment.getMonth());
      label.textContent = name;
      label.style.color = monthCss(moment.getMonth());
    }
  }

  subtitle(name, text, who = "") {
    const box = $("f-subtitle");
    if (!text) { box.classList.remove("in"); return; }
    $("f-speaker").textContent = name || "";
    $("f-words").textContent = text;
    box.dataset.who = who;
    box.classList.remove("in");
    void box.offsetWidth;
    box.classList.add("in");
  }

  async postcard(stop) {
    const frame = $("f-postcard");
    if (!stop) { frame.classList.remove("in"); return; }
    $("f-postcard-title").textContent = stop.title || "A postcard";
    $("f-postcard-when").textContent = new Date(stop.at * 1000).toLocaleDateString(undefined, {day: "numeric", month: "long"});
    const image = $("f-postcard-image");
    image.removeAttribute("src");
    frame.classList.add("in");
    try {
      const blob = await vc.deck.picture("postcard", stop.id);
      if (image.dataset.url) URL.revokeObjectURL(image.dataset.url);
      image.dataset.url = URL.createObjectURL(blob);
      image.src = image.dataset.url;
    } catch (_error) { /* the picture is gone; its title still shows */ }
  }
}
