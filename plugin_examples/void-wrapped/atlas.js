// The atlas: the same year, to explore. The galaxy with your whole route, north up (drag, zoom, right-drag to turn, N or
// the compass for north again; click the route to find that day), your numbers and the film's chapters down one side, the months and a calendar of every day you
// flew along the bottom, and whichever day you pick on the other side: where you were, how long, who stood watch, what
// you found, where you docked, what you lost, and the postcards you took.
import {monthCss} from "./lib/galaxy.js";

const Y = window.Year;
const $ = (id) => document.getElementById(id);
const esc = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"})[c]);
const NAMES = {watcher: "The Watcher", aster: "Aster", axiom: "Axiom", meridian: "Meridian", lyra: "Lyra", nova: "Nova"};

export class Atlas {
  constructor({galaxy, model, onPlay = () => {}, onPoster = () => {}, onAgain = () => {}}) {
    this.galaxy = galaxy;
    this.model = model;
    this.onPlay = onPlay;
    this.onPoster = onPoster;
    this.onAgain = onAgain;
    this.byDate = new Map((model.days || []).map((day) => [day.date, day]));
    this.selected = "";
    this.thumbs = [];
  }

  open() {
    const galaxy = this.galaxy;
    document.body.classList.add("atlas");
    galaxy.controls = true;
    galaxy.follow = false;
    galaxy.focusMarker(null);
    galaxy.setReveal(1, 0);
    galaxy.onPick = (t) => this.select(Y.dateKey(new Date(t * 1000)), {fly: false});
    galaxy.flyTo(galaxy.fitView({pitch: 1.12}), 2.5);
    this.side();
    this.timeline();
    this.calendar();
    if (!this.selected) this.day(null);
  }

  close() {
    document.body.classList.remove("atlas");
    this.galaxy.controls = false;
    this.galaxy.onPick = null;
  }

  side() {
    const model = this.model;
    const sum = model.summary || {};
    const tile = (value, label) => (value ? `<div class="tile"><b>${esc(value)}</b><span>${esc(label)}</span></div>` : "");
    $("a-summary").innerHTML = [
      tile(Y.thousands(sum.ly), "light years"), tile(Y.thousands(sum.jumps), "jumps"), tile(Y.thousands(sum.systems), "systems"),
      tile(Y.thousands(sum.hours), "hours"), tile(Y.thousands(sum.days), "days flown"), tile(sum.firsts && Y.thousands(sum.firsts), "first discoveries"),
      tile(sum.bio && Y.thousands(sum.bio), "organics analysed"), tile(sum.credits && Y.creditsWords(sum.credits), "credits earned"),
      tile(sum.regions && sum.regions, "regions"), tile(sum.deaths && sum.deaths, "rebuys")].join("");
    $("a-title").textContent = model.verdict?.title || "";
    $("a-chapters").innerHTML = (model.chapters || []).map((chapter, index) =>
      `<li><button type="button" data-play="${index}"><small>${esc(chapter.kicker)}</small><span>${esc(chapter.title)}</span></button></li>`).join("");
  }

  timeline() {
    const months = this.model.months || [];
    const most = Math.max(1, ...months.map((month) => month.ly || month.hours || 0));
    $("a-months").innerHTML = months.map((month, index) => {
      const share = Math.max(month.days ? 0.06 : 0, (month.ly || month.hours || 0) / most);
      return `<button type="button" data-month="${index}" title="${esc(month.name)}: ${Y.thousands(month.ly)} ly, ${month.jumps} jumps, ${month.days} days"
        style="--share:${share};--colour:${monthCss(index)}"><i></i><span>${esc(month.name.slice(0, 3))}</span></button>`;
    }).join("");
    const days = this.model.days || [];
    const slider = $("a-scrub");
    slider.max = String(Math.max(0, days.length - 1));
    slider.value = slider.max;
    $("a-scrub-label").textContent = days.length ? "THE WHOLE YEAR" : "";
  }

  calendar() {
    const {start, end} = this.model.window;
    const first = new Date(start * 1000);
    const begin = new Date(first.getFullYear(), first.getMonth(), first.getDate() - first.getDay());
    const most = Math.max(0.1, ...(this.model.days || []).map((day) => day.hours || day.jumps / 20));
    const cells = [];
    for (let moment = new Date(begin); moment.getTime() / 1000 < end; moment.setDate(moment.getDate() + 1)) {
      const key = Y.dateKey(moment);
      const inside = moment.getTime() / 1000 >= start - 86400;
      const day = this.byDate.get(key);
      const level = day ? Math.min(1, 0.18 + 0.82 * ((day.hours || day.jumps / 20) / most)) : 0;
      cells.push(`<button type="button" class="${day ? "flown" : ""}${inside ? "" : " outside"}" data-day="${key}" style="--level:${level.toFixed(2)};--colour:${monthCss(moment.getMonth())}"
        title="${esc(Y.dayText(moment.getTime() / 1000))}${day ? `: ${day.hours} h, ${day.jumps} jumps` : ""}"></button>`);
    }
    $("a-calendar").innerHTML = cells.join("");
  }

  /** A day: the route up to its end, the camera there, and what happened that day. */
  select(key, {fly = true} = {}) {
    const day = this.byDate.get(key);
    this.selected = key;
    document.querySelectorAll("#a-calendar button").forEach((cell) => cell.classList.toggle("picked", cell.dataset.day === key));
    if (!day) return this.day(null, key);
    const dayEnd = new Date(`${key}T23:59:59`).getTime() / 1000;
    this.galaxy.setReveal(this.galaxy.progressAt(dayEnd), 0);
    const where = day.last || day.first;
    if (where && fly) this.galaxy.flyTo({pos: where, distance: Math.min(this.galaxy.view.distance, 5), pitch: 0.85}, 2.2);
    const index = (this.model.days || []).findIndex((row) => row.date === key);
    if (index >= 0) { $("a-scrub").value = String(index); $("a-scrub-label").textContent = Y.dayText(dayEnd).toUpperCase(); }
    this.day(day, key);
  }

  day(day, key = "") {
    for (const url of this.thumbs) URL.revokeObjectURL(url);
    this.thumbs = [];
    const box = $("a-day");
    if (!day) {
      box.innerHTML = key ? `<h3>${esc(Y.dayText(new Date(`${key}T12:00:00`).getTime() / 1000))}</h3><p class="quiet">You didn't fly that day.</p>`
        : `<p class="quiet">Pick a day on the calendar, scrub the year along the bottom, or click your route.</p>`;
      return;
    }
    const at = new Date(`${day.date}T12:00:00`).getTime() / 1000;
    const list = (title, items, more = 0) => (items?.length ? `<section><h4>${esc(title)}</h4><ul>${items.slice(0, 10).map((item) => `<li>${esc(item)}</li>`).join("")}${more + Math.max(0, items.length - 10) ? `<li class="quiet">and ${more + Math.max(0, items.length - 10)} more</li>` : ""}</ul></section>` : "");
    const crew = (day.crew || []).map((who) => NAMES[who] || who);
    box.innerHTML = `<h3>${esc(new Date(at * 1000).toLocaleDateString(undefined, {weekday: "long", day: "numeric", month: "long"}))}</h3>
      <div class="day-figures"><span><b>${esc(day.hours)}</b> h</span><span><b>${esc(day.jumps)}</b> jumps</span><span><b>${esc(Y.thousands(day.ly))}</b> ly</span>
        ${day.first_count ? `<span><b>${esc(day.first_count)}</b> firsts</span>` : ""}${day.sold ? `<span><b>${esc(Y.creditsWords(day.sold))}</b> cr</span>` : ""}</div>
      ${day.sessions?.length ? `<p class="quiet">${day.sessions.map((row) => `${new Date(row.began * 1000).toLocaleTimeString(undefined, {hour: "2-digit", minute: "2-digit"})}, ${row.hours} h${row.ship ? ` in ${esc(row.ship)}` : ""}`).join(" · ")}${crew.length ? `<br>On watch: ${esc(crew.join(", "))}` : ""}</p>` : ""}
      ${list("Where you went", day.systems, day.more)}
      ${list("First discovered", day.firsts, Math.max(0, (day.first_count || 0) - (day.firsts || []).length))}
      ${list("Life", day.bio)}${list("The Codex", day.codex)}${list("Docked at", day.docked)}
      ${day.landed ? `<p class="quiet">Touched down ${day.landed} time${day.landed === 1 ? "" : "s"}.</p>` : ""}
      ${day.deaths?.length ? `<section class="lost"><h4>Lost the ship</h4><ul>${day.deaths.map((who) => `<li>${esc(who || "Destroyed")}</li>`).join("")}</ul></section>` : ""}
      ${day.postcards?.length ? `<section><h4>Postcards</h4><div class="thumbs">${day.postcards.map((card) => `<figure data-card="${esc(card.id)}"><img alt=""><figcaption>${esc(card.title)}</figcaption></figure>`).join("")}</div></section>` : ""}`;
    for (const figure of box.querySelectorAll("figure[data-card]")) {
      vc.deck.picture("postcard", figure.dataset.card).then((blob) => {
        const url = URL.createObjectURL(blob);
        this.thumbs.push(url);
        figure.querySelector("img").src = url;
      }).catch(() => figure.classList.add("gone"));
    }
  }

  /** The panel's own clicks (wired once by the page). */
  click(event) {
    const play = event.target.closest("[data-play]");
    if (play) return this.onPlay(Number(play.dataset.play));
    const cell = event.target.closest("[data-day]");
    if (cell) return this.select(cell.dataset.day);
    const month = event.target.closest("[data-month]");
    if (month) {
      const index = Number(month.dataset.month);
      const day = (this.model.days || []).filter((row) => Number(row.date.slice(5, 7)) - 1 === index).slice(-1)[0];
      if (day) this.select(day.date);
    }
    return undefined;
  }

  scrub(value) {
    const day = (this.model.days || [])[Number(value)];
    if (day) this.select(day.date, {fly: false});
  }
}
