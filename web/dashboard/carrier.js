// Carrier Command (redrawn 6.0.1): your carrier at the top as the Navigation HUD has her, with what she's at and what to do about
// it; under her the route with the tritium it takes, where to mine more, what's in her hold, her crew and money, the Discord posts
// and where she's been. The words and the countdown are the HUD's own (words.js, carrierSays).
import {HoloStage} from "./holo-stage.js";
import {carrierSays, credits, known, num, plural} from "/assets/holo/words.js";

const VIEWS = [["route", "HER ROUTE"], ["tritium", "FIND TRITIUM"], ["hold", "HER HOLD"], ["crew", "CREW & MONEY"], ["discord", "DISCORD"], ["jumps", "JUMPS"]];
const STATE = {jumping: "getting ready to jump", cooldown: "her drive’s cooling", cooldown_cancel: "jump cancelled"};
export const ACCESS = {all: "Everyone", none: "Nobody", friends: "Friends", squadron: "Squadron", squadronfriends: "Squadron and friends"};
// Her services, as Elite names them in the game.
export const SERVICE = {Captain: "Captain", Commodities: "Commodity market", Refuel: "Refuel", Repair: "Repair", Rearm: "Rearm", VoucherRedemption: "Redemption office", Exploration: "Universal Cartographics",
  VistaGenomics: "Vista Genomics", Outfitting: "Outfitting", Shipyard: "Shipyard", BlackMarket: "Secure warehouse", CarrierFuel: "Tritium depot", PioneerSupplies: "Pioneer Supplies", Bartender: "Bar"};

let view = "route", last = null, lastUi = null, drawn = "", tips = [];
const stage = new HoloStage();

const n = (value) => Number(value) || 0;
const day = (value, time = true) => { const at = Date.parse(value || ""); return Number.isFinite(at) ? new Date(at).toLocaleString("en-GB", {day: "numeric", month: "short", ...(time ? {hour: "2-digit", minute: "2-digit"} : {})}) : ""; };
const button = (op, label, {cls = "", off = false, title = "", ...extra} = {}) => `<button type="button" class="${cls}"${title ? ` title="${title}"` : ""} data-ws-page="carrier" data-ws-op="${op}"${Object.entries(extra).map(([key, value]) => ` data-${key}="${value}"`).join("")}${off ? " disabled" : ""}>${label}</button>`;
const panel = (title, body, {note = "", cls = ""} = {}) => `<section class="mn-panel ${cls}"><header><h4>${title}</h4>${note ? `<span>${note}</span>` : ""}</header>${body}</section>`;
const tile = (label, value, detail = "", tone = "") => `<div class="mn-tile ${tone}"><span>${label}</span><b>${value}</b>${detail ? `<small>${detail}</small>` : ""}</div>`;
const empty = (text) => `<p class="mn-dim">${text}</p>`;
const told = (state, words, esc) => words ? `<p class="wide ${state === "failed" ? "mn-error" : "mn-dim"}">${esc(words)}</p>` : "";

// What you're typing stays through a redraw, until what it was typed over (`over`) has changed: it's been saved, or she's moved on.
const drafts = new Map(), under = new Map();
function typed(id, saved, over = saved) {
  under.set(id, String(over)); if (drafts.get(id)?.over !== String(over)) drafts.delete(id);
  return drafts.has(id) ? drafts.get(id).value : saved;
}

// ---- At the top ---------------------------------------------------------------------------------------------------------------
function fleet(data, esc) {
  const rows = data.carriers || [];
  return rows.length < 2 ? "" : `<nav class="fc-fleet" aria-label="Your carriers">${rows.map((row) => `<button type="button" class="${row.active ? "active" : ""}" aria-pressed="${Boolean(row.active)}" data-ws-page="carrier" data-ws-op="select_carrier" data-carrier-id="${esc(row.id)}">
    <small>${row.type === "SquadronCarrier" ? "SQUADRON" : "YOURS"}</small><b>${esc(row.name || row.callsign || "No name yet")}</b><span>${[row.callsign, row.system, STATE[row.status]].filter(Boolean).map(esc).join(" · ")}</span></button>`).join("")}</nav>`;
}
const says = () => carrierSays(last.live.carrier, last.live.route || [], Date.now(), {aboard: last.aboard, transit: last.in_jump === "transit"});
// What moves with the clock: the figure and the line under it.
function counting(said, esc) {
  const {figure, call} = said;
  return `<div class="holo-figure ${figure.figureMood || ""}"><small>${esc(figure.label)}${said.going && figure.sub ? ` · ${esc(figure.sub)}` : ""}</small><strong${figure.big === "words" ? ' class="words"' : ""}>${esc(figure.figure)}${figure.unit ? `<u>${figure.unit}</u>` : ""}</strong></div>
    <div class="holo-call ${call.mood === "plain" ? "" : call.mood}"><b>${esc(call.words)}</b><span>${esc(call.note)}</span></div>`;
}
const scene = (said) => ({stage: "carrier", ship: last.aboard ? last.symbol || "" : "", form: `${said.scene.inside}|${said.scene.arrived || last.in_jump === "arrival"}`, ...said.scene, arrived: said.scene.arrived || last.in_jump === "arrival"});

function hero(data, esc) {
  const k = data.live.carrier, c = data.carrier || {}, next = (data.live.route || [])[0], tank = n(k.tank) || 1000, share = Math.min(100, n(k.fuel) / tank * 100), access = String(c.access || "").toLowerCase();
  const tone = share <= 15 ? "low" : share <= 40 ? "part" : "";
  const bar = known(k.fuel) ? `<div class="fc-tank ${tone}"><span>TANK</span><i><b style="width:${share.toFixed(1)}%"></b>${next && known(next.fuel) ? `<u style="left:${Math.max(0, (n(k.fuel) - n(next.fuel)) / tank * 100).toFixed(1)}%"></u>` : ""}</i><em>${k.estimated ? "about " : ""}${num(k.fuel)} of ${num(tank)} t</em><small>${[next && known(next.fuel) ? `the next jump takes ${num(next.fuel)} t` : "", k.stored ? `${num(k.stored)} t more in her hold` : ""].filter(Boolean).join(" · ")}</small></div>` : "";
  return `<section class="mn-panel holo-hero fc-hero"><div class="holo-view"></div><div class="holo-said"><header><div><small>${k.squadron ? "SQUADRON CARRIER" : "YOUR CARRIER"}${k.callsign ? ` · ${esc(k.callsign)}` : ""}</small><h3>${esc(k.name)}</h3><span>${data.in_jump === "transit" ? "In witch space" : esc(k.at || "Nobody’s said where she is")}${data.aboard ? " · you’re aboard" : ""}</span></div>${c.read_at ? `<span title="Elite gives her full figures when you open Carrier Management">Figures from ${esc(day(c.read_at))}</span>` : ""}</header>
    <div class="fc-live">${counting(says(), esc)}</div>${bar}</div></section>
    <div class="fc-facts mn-tiles">${tile("RANGE", known(k.range) ? `${num(k.range)} ly` : "—", k.at_most ? "at most" : "a jump")}${tile("CARGO", known(k.cargo) ? `${num(k.cargo)} t` : "—", k.orders ? plural(k.orders, "trade order") : "aboard")}${tile("ROOM FOR", known(k.free) ? `${num(k.free)} t` : "—", c.space_total ? `of ${num(c.space_total)}` : "")}${tile("BALANCE", known(c.balance) ? `${credits(c.balance)}` : "—", known(c.available) && c.available !== c.balance ? `${credits(c.available)} free to spend` : "credits")}${tile("MAY DOCK", ACCESS[access] || esc(c.access || "—"), access === "none" ? "" : c.notorious ? "notorious pilots too" : "but no notorious pilots")}</div>`;
}

// ---- Her route -----------------------------------------------------------------------------------------------------------------
// How far she gets with what she has: the tank, and the tritium in her hold it's topped up from. `leaves` is what each jump leaves
// her, as far as they've been worked out.
function sums(data) {
  const e = data.expedition || {}, route = e.route || [], ahead = route.filter((row) => !row.visited), k = data.live.carrier, keep = n(e.reserve), has = known(k.fuel) ? n(k.fuel) + n(k.stored) : null;
  const all = (key) => ahead.length && ahead.every((row) => known(row[key])) ? ahead.reduce((sum, row) => sum + n(row[key]), 0) : null, fuel = all("fuel"), leaves = new Map();
  let left = has; if (known(has)) for (const row of ahead) { if (!known(row.fuel)) break; left -= n(row.fuel); leaves.set(row.index, left); }
  const short = known(fuel) && known(has) ? Math.max(0, fuel + keep - has) : null, stuck = short ? ahead.findIndex((row) => leaves.get(row.index) < keep) : -1, by = stuck > 0 ? ahead[stuck - 1] : null;
  // The last icy ring she passes before then: somewhere to mine it.
  const ring = by && (ahead.slice(0, stuck).findLast((row) => row.icy && row.pristine) || ahead.slice(0, stuck).findLast((row) => row.icy));
  return {route, ahead, keep, fuel, has, ly: all("distance"), leaves, short, by, ring};
}
function verdict(s, k, esc) {
  const takes = `The rest takes ${num(s.fuel)} t${s.keep ? `, and you keep ${num(s.keep)} back` : ""}`, not = s.ahead.filter((row) => !known(row.fuel)).length;
  if (!s.ahead.length) return ["go", "She’s there", "Every jump’s done"];
  if (not) return ["", not < s.ahead.length ? `${plural(not, "jump")} not worked out` : "Tritium not worked out", "Plot it with Spansh and you’ll see what each jump takes"];
  if (!known(s.has)) return ["", `The rest takes ${num(s.fuel)} t`, "Her tank hasn’t been read yet"];
  if (!s.short) return ["go", "She has enough", `${takes}. She has ${num(s.has)}`];
  const has = known(k.stored) ? `She has ${num(s.has)}` : `Her tank has ${num(k.fuel)}; if there’s more in her hold, say how much in the plan`;
  return [s.by ? "act" : "stop", `Find ${num(s.short)} t ${s.by ? `by jump ${s.by.index + 1}` : "before she goes"}`, `${takes}. ${has}${s.ring ? `. There’s an icy ring to mine at ${esc(s.ring.system)}, jump ${s.ring.index + 1}` : ""}`];
}
function tankChart(s, k) {
  if (!s.leaves.size) return "";
  const tank = n(k.tank) || 1000, worked = s.ahead.filter((row) => s.leaves.has(row.index)), rows = [{now: true, left: s.has}, ...worked.map((row) => ({...row, left: s.leaves.get(row.index)}))].map((row) => ({...row, tank: Math.max(0, Math.min(tank, row.left)), hold: Math.max(0, row.left - tank)}));
  const W = 880, H = 196, L = 46, R = 70, T = 24, B = 22, most = Math.max(s.has, tank), power = 10 ** Math.floor(Math.log10(most)), top = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((x) => x * power).find((x) => x >= most);
  const y = (v) => T + (top - v) / top * (H - T - B), slot = (W - L - R) / Math.max(rows.length, 14), wide = Math.max(3, Math.min(24, slot - 2)), mid = (i) => L + (i + .5) * slot, offset = tips.length, every = rows.length > 30 ? 5 : rows.length > 14 ? 2 : 1;
  const marks = [0, top / 2, top].map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="axis" x="${L - 7}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end">${num(v)}</text>`);
  const block = (x, from, to, fill, round) => { const r = round ? Math.min(4, wide / 2, from - to) : 0; return `<path d="M${x} ${from.toFixed(1)}V${(to + r).toFixed(1)}q0 ${-r} ${r} ${-r}h${(wide - 2 * r).toFixed(1)}q${r} 0 ${r} ${r}V${from.toFixed(1)}Z" fill="${fill}"/>`; };
  const dry = rows.findIndex((row) => row.left < 0);
  if (dry > 0) marks.push(`<rect class="dry" x="${(L + dry * slot).toFixed(1)}" y="${T}" width="${((rows.length - dry) * slot).toFixed(1)}" height="${H - T - B}"/><text class="axis dry" x="${(L + (dry + rows.length) / 2 * slot).toFixed(1)}" y="${((T + H - B) / 2).toFixed(1)}" text-anchor="middle">${(rows.length - dry) * slot > 130 ? "out of reach without more" : ""}</text>`);
  rows.forEach((row, i) => {
    const x = Number((mid(i) - wide / 2).toFixed(1)), low = y(row.tank), both = y(row.tank + row.hold), split = row.hold > 0 && low - 2 - both > .5;
    if (row.left > 0) marks.push(block(x, y(0), low, "var(--fc-s1)", !split) + (split ? block(x, low - 2, both, "var(--fc-s2)", true) : ""));
    if (row.now || (row.index + 1) % every === 0 && i > 1) marks.push(`<text class="axis${row.now ? " now" : ""}" x="${mid(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${row.now ? "now" : row.index + 1}</text>`);
    if (s.by && row.index === s.by.index) marks.push(`<path class="find" d="M${mid(i).toFixed(1)} ${(both - 4).toFixed(1)}l-5 -8h10Z"/><text class="axis find" x="${mid(i).toFixed(1)}" y="${(both - 17).toFixed(1)}" text-anchor="middle">find ${num(s.short)} t by here</text>`);
    tips.push({head: row.now ? "Now" : `${row.index + 1}. ${row.system}`, lines: row.left < 0 ? [["", "She can’t get here with what she has"]] : [["var(--fc-s1)", `${num(row.tank)} t in her tank`], ["var(--fc-s2)", `${num(row.hold)} t in her hold`], ...(row.now ? [] : [["", `The jump takes ${num(row.fuel)} t`]])]});
    marks.push(`<rect class="hit" data-tip="${offset + i}" x="${(L + i * slot).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${H - T - B}"/>`);
  });
  if (s.keep) marks.push(`<line class="threshold" x1="${L}" x2="${W - R}" y1="${y(s.keep).toFixed(1)}" y2="${y(s.keep).toFixed(1)}"/><text class="axis note" x="${W - R + 6}" y="${(y(s.keep) - 2).toFixed(1)}">${num(s.keep)} t</text><text class="axis note" x="${W - R + 6}" y="${(y(s.keep) + 10).toFixed(1)}">kept back</text>`);
  return `<div class="mn-chart-box fc-chart"><div class="fc-caption"><b>WHAT EACH JUMP LEAVES HER</b><ul class="mn-legend"><li><i style="background:var(--fc-s1)"></i>In her tank</li><li><i style="background:var(--fc-s2)"></i>In her hold</li></ul></div><svg class="mn-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tritium she has left after each jump">${marks.join("")}</svg><div class="mn-tooltip" hidden></div></div>`;
}
function stops(s, esc) {
  const {route, leaves, keep} = s, next = route.findIndex((row) => !row.visited), passing = route.some((row) => !row.stop);
  return `<div class="fc-stops"><table class="mn-table"><thead><tr><th></th><th class="num">JUMP</th><th>SYSTEM</th><th class="num">LIGHT YEARS</th><th class="num">TAKES</th><th class="num">LEAVES HER</th><th></th></tr></thead><tbody>${route.map((row, i) => { const left = leaves.get(row.index); return `<tr class="${row.visited ? "dim" : i === next ? "next" : ""}">
    <td>${button("mark", row.visited ? "✓" : "○", {cls: "fc-tick", index: row.index, visited: !row.visited, title: row.visited ? "She hasn’t been there after all" : "She’s been there"})}</td><td class="num">${row.index + 1}</td>
    <td><b>${esc(row.system)}</b>${s.by?.index === row.index ? ` <em class="act">Find ${num(s.short)} t by here</em>` : ""}${row.icy ? ` <em>Icy ring${row.pristine ? ", pristine" : ""}</em>` : ""}${passing && row.stop && i < route.length - 1 ? " <em>One of your stops</em>" : ""}</td>
    <td class="num">${known(row.distance) ? num(row.distance, 1) : "—"}</td><td class="num">${known(row.fuel) ? `${num(row.fuel)} t` : "—"}</td><td class="num${known(left) && left < keep ? " low" : ""}">${!known(left) ? "" : left < 0 ? "can’t reach" : `${num(left)} t`}</td>
    <td class="mn-row-actions">${i === next ? button("copy_next", "COPY") : ""}${button("move_stop", "↑", {index: row.index, offset: -1, off: !i, title: "Earlier"})}${button("move_stop", "↓", {index: row.index, offset: 1, off: i === route.length - 1, title: "Later"})}${button("delete_stop", "×", {cls: "danger-action", index: row.index, title: "Take it out"})}</td></tr>`; }).join("")}</tbody></table></div>`;
}
function planForm(data, esc, open = false) {
  const e = data.expedition || {}, t = data.tools || {}, k = data.live.carrier, route = e.route || [], working = t.route_status === "working", hold = known(k.stored) ? n(k.stored) : "";
  // What's left of where you've asked her to go.
  const been = new Set(route.filter((row) => row.visited).map((row) => row.system.toLowerCase())), wanted = ((e.requested || []).length ? e.requested : route.map((row) => row.system)).filter((name) => !been.has(name.toLowerCase())).join("\n");
  return `<div class="fc-plan${open ? " open" : ""}"><label class="where">WHERE SHE’S GOING, ONE SYSTEM A LINE<textarea id="carrier-route-systems" rows="${open ? 6 : 4}" placeholder="Colonia">${esc(typed("carrier-route-systems", wanted))}</textarea></label>
    <label class="name">NAME IT<input id="carrier-route-name" value="${esc(typed("carrier-route-name", e.name || ""))}" placeholder="Colonia run"></label><label>TRITIUM IN HER HOLD (T)<input id="carrier-route-stored" type="number" min="0" max="60000" value="${esc(typed("carrier-route-stored", hold))}" data-saved="${hold}" placeholder="Not counted" title="Elite never says. This is what Void Compass has seen you move: put it right if it’s wrong"></label><label>KEEP BACK (T)<input id="carrier-route-reserve" type="number" min="0" max="25000" value="${esc(typed("carrier-route-reserve", n(e.reserve ?? 200)))}"></label>
    <div class="mn-actions wide">${button("plot_route", working ? "PLOTTING…" : "PLOT WITH SPANSH", {cls: "primary", off: working})}${route.length ? button("update_route_details", "SAVE THESE", {title: "Keeps the name, her tritium and what you keep back. Her route stays as it is"}) : ""}${button("save_route", "SAVE AS TYPED", {title: "Makes these systems her route, with nothing worked out"})}${route.length ? button("clear_route", "DELETE ROUTE", {cls: "danger-action"}) : ""}</div>
    ${t.route_status === "ready" ? "" : told(t.route_status, t.route_detail, esc)}
    <label class="wide">OR BRING ONE IN FROM SPANSH<span class="fc-inline"><input id="carrier-spansh-reference" value="${esc(typed("carrier-spansh-reference", "", e.plotted_at))}" placeholder="A finished result’s link">${button("import_route", "IMPORT", {off: working})}${e.result_url ? button("open_spansh_result", "OPEN THIS ONE") : ""}</span></label></div>`;
}
function routeView(data, esc) {
  const e = data.expedition || {}, k = data.live.carrier, s = sums(data);
  if (!s.route.length) return panel("PLAN HER ROUTE", `<p class="mn-sub">Nothing planned. Say where she’s going and Spansh works out every jump, and the tritium it takes.</p>${planForm(data, esc, true)}`);
  const done = s.route.length - s.ahead.length, [mood, words, note] = verdict(s, k, esc), has = !known(s.has) ? "" : k.stored ? `she has ${num(s.has)} t, ${num(k.fuel)} of it in her tank` : `she has ${num(k.fuel)} t in her tank`;
  return `<div class="fc-route"><div>${panel(esc((e.name || "Her route").toUpperCase()), `<div class="mn-tiles">${tile("JUMPS LEFT", num(s.ahead.length), `${num(done)} of ${num(s.route.length)} done`)}${tile("STILL TO FLY", known(s.ly) ? `${num(s.ly)} ly` : "—", s.ahead.length ? `to ${esc(s.route.at(-1).system)}` : "")}${tile("TRITIUM FOR IT", known(s.fuel) ? `${num(s.fuel)} t` : "—", has)}${tile("ABOUT", s.ahead.length ? `${num(Math.ceil(s.ahead.length / 3))} h` : "—", "at three jumps an hour")}</div>
      <div class="holo-call ${mood}"><b>${words}</b><span>${note}</span></div>${tankChart(s, k)}`, {note: e.plotted_at ? `plotted ${esc(day(e.plotted_at))}` : ""})}${panel("EVERY JUMP", stops(s, esc) + `<div class="fc-inline"><input id="carrier-add-system" value="${esc(typed("carrier-add-system", "", s.route.length))}" placeholder="Add a system at the end">${button("add_stop", "ADD STOP")}</div>`)}</div>${panel("THE PLAN", planForm(data, esc))}</div>`;
}

// ---- More tritium ------------------------------------------------------------------------------------------------------------------
function tritiumView(data, esc) {
  const t = data.tools || {}, working = t.tritium_status === "working", rows = t.tritium_results || [];
  return panel("WHERE TO MINE IT", `<div class="fc-plan fc-find"><label>NEAR<input id="tritium-reference" value="${esc(typed("tritium-reference", data.carrier?.system || ""))}"></label><label>WITHIN (LY)<input id="tritium-range" type="number" min="1" value="${esc(typed("tritium-range", 300))}"></label><div class="mn-actions">${button("tritium_search", working ? "SEARCHING…" : "FIND TRITIUM", {cls: "primary", off: working})}</div></div>
    ${told(t.tritium_status, t.tritium_detail, esc) || empty("Rings others have found tritium in, from Spansh. A laser run in one of these fills her hold for nothing.")}
    ${rows.length ? `<table class="mn-table"><thead><tr><th>RING</th><th class="num">HOTSPOTS</th><th>KIND</th><th>RESERVES</th><th class="num">AWAY</th><th class="num">FROM THE STAR</th><th></th></tr></thead><tbody>${rows.map((row, i) => `<tr><td><b>${esc(row.body || row.system)}</b>${row.body && row.body !== row.system ? `<small>${esc(row.system)}</small>` : ""}</td><td class="num">${num(row.hotspots)}</td><td>${esc(row.ring_type || "—")}</td><td>${esc(row.reserve || "—")}</td><td class="num">${known(row.distance) ? `${num(row.distance, 1)} ly` : "—"}</td><td class="num">${known(row.arrival) ? `${num(row.arrival)} Ls` : "—"}</td><td class="mn-row-actions">${button("tritium_copy", "COPY", {"result-index": i})}${button("tritium_add", "ADD TO HER ROUTE", {"result-index": i})}${button("tritium_open", "SPANSH", {"result-index": i})}</td></tr>`).join("")}</tbody></table>` : ""}`, {note: rows.length ? plural(rows.length, "ring") : ""});
}

// ---- Her hold -----------------------------------------------------------------------------------------------------------------------
// Where all her tonnes go, as one bar. What Elite leaves out of its own sums is said to be left out.
function space(c) {
  const total = n(c.space_total); if (!total) return empty("Elite gives these when you open Carrier Management.");
  const parts = [["Cargo", c.cargo, "var(--fc-s1)"], ["Crew and services", c.space_crew, "var(--fc-s2)"], ["Kept for buy orders", c.space_reserved, "var(--fc-s3)"], ["Ships and modules", c.space_packs, "var(--fc-s4)"]].filter(([, t]) => n(t) > 0);
  const rest = total - parts.reduce((all, [, t]) => all + n(t), 0) - n(c.free); if (rest > total / 500) parts.push(["Elite doesn’t say", rest, "color-mix(in srgb, var(--muted) 55%, var(--inset))"]);
  return `<div class="fc-space"><div role="img" aria-label="${parts.map(([name, t]) => `${name} ${num(t)} t`).join(", ")}, free ${num(c.free)} t">${parts.map(([name, t, colour]) => `<i style="width:${(n(t) / total * 100).toFixed(2)}%;background:${colour}" title="${name}: ${num(t)} t"></i>`).join("")}</div><ul>${parts.map(([name, t, colour]) => `<li><i style="background:${colour}"></i>${name} <b>${num(t)} t</b></li>`).join("")}<li><i></i>Free <b>${num(c.free)} t</b></li></ul></div>`;
}
function holdView(data, esc) {
  const c = data.carrier || {}, k = data.live.carrier, cargo = (data.inventory || []).filter((row) => row.count), seen = cargo.reduce((all, row) => all + n(row.count), 0), orders = data.orders || [], most = Math.max(1, ...cargo.map((row) => row.count));
  return `${panel(c.space_total ? `HER ${num(c.space_total)} T` : "HER SPACE", space({...c, cargo: k.cargo, free: k.free}))}
    <div class="mn-grid">${panel("CARGO YOU’VE MOVED", cargo.length ? `<ul class="mn-grades">${cargo.map((row) => `<li><span>${esc(row.name)}</span><i><b style="width:${(row.count / most * 100).toFixed(1)}%"></b></i><strong>${num(row.count)} t</strong></li>`).join("")}</ul>${empty("Elite doesn’t list what’s in a carrier’s hold. This is what Void Compass has seen you move on and off her. If the tritium’s wrong, put it right in the plan on HER ROUTE.")}` : empty("Elite doesn’t list what’s in a carrier’s hold. Move cargo on or off her and it’s counted here."), {note: cargo.length && known(k.cargo) ? `${num(seen)} t counted, she carries ${num(k.cargo)}` : ""})}
    ${panel("TRADE ORDERS", orders.length ? `<table class="mn-table fc-orders"><thead><tr><th>WHAT</th><th></th><th class="num">TONNES</th><th class="num">EACH</th><th class="num">IN ALL</th></tr></thead><tbody>${orders.map((row) => `<tr><td><b>${esc(row.name)}</b>${row.black_market ? "<small>Secure warehouse</small>" : ""}</td><td>${row.side === "buy" ? "Buying" : "Selling"}</td><td class="num">${num(row.quantity)}</td><td class="num">${num(row.price_cr)} cr</td><td class="num">${credits(n(row.quantity) * n(row.price_cr))} cr</td></tr>`).join("")}</tbody></table>` : empty("Nothing for sale and nothing wanted."), {note: orders.length ? plural(orders.length, "order") : ""})}</div>`;
}

// ---- Her crew and money ------------------------------------------------------------------------------------------------------------
function crewView(data, esc) {
  const c = data.carrier || {}, tax = c.taxes || {}, taxes = [["Refuel", tax.refuel], ["Repair", tax.repair], ["Rearm", tax.rearm]].filter(([, v]) => known(v));
  // Only what Elite lists for her: a squadron's carrier can't have them all.
  const order = Object.keys(SERVICE), place = (row) => (order.indexOf(row.role) + 1) || order.length + 1;
  const crew = [...(data.services || [])].sort((a, b) => place(a) - place(b)).map((row) => ({name: SERVICE[row.role] || row.role, on: row.active && row.enabled, off: row.active && !row.enabled, who: row.active ? row.name : ""}));
  return `${panel("HER MONEY", `<div class="mn-tiles">${tile("BALANCE", known(c.balance) ? `${credits(c.balance)} cr` : "—", "in her bank")}${tile("FREE TO SPEND", known(c.available) ? `${credits(c.available)} cr` : "—", "after buy orders and the reserve")}${tile("SET ASIDE", known(c.reserve) ? `${credits(c.reserve)} cr` : "—", "for her upkeep")}${tile("YOUR CUT", taxes.length ? taxes.every(([, v]) => v === taxes[0][1]) ? `${num(taxes[0][1])}%` : taxes.map(([, v]) => `${num(v)}%`).join(" / ") : "—", taxes.length ? taxes.map(([name]) => name.toLowerCase()).join(", ") : "")}</div>`)}
    ${panel("HER CREW", crew.length ? `<ul class="mn-kit fc-crew">${crew.map((one) => `<li class="${one.on ? "yes" : one.off ? "off" : "no"}"><i>${one.on ? "✓" : one.off ? "‖" : "✕"}</i><span>${esc(one.name)}${one.who ? `<small>${esc(one.who)}</small>` : ""}</span><em>${one.on ? "" : one.off ? "suspended" : "not aboard"}</em></li>`).join("")}</ul>` : empty(c.read_at ? "Elite didn’t list her crew the last time you opened Carrier Management." : "Elite says who’s aboard when you open Carrier Management."), {note: crew.length ? `${num(crew.filter((one) => one.on).length)} working` : ""})}
    ${remove(data, esc)}`;
}
function remove(data, esc) {
  const row = (data.carriers || []).find((one) => one.active); if (!known(row?.id)) return "";
  const armed = data.remove_armed !== null && data.remove_armed !== undefined && String(data.remove_armed) === String(row.id), scrap = n(row.decommission_at) ? ` She’s being scrapped, and goes from here on ${day(new Date(row.decommission_at * 1000).toISOString(), false)}.` : "";
  return `<div class="fc-remove"><small>${esc(`Not yours any more? This takes ${row.name || row.callsign || "her"} out of Void Compass.${scrap}`)}</small>${button("remove_carrier", armed ? "PRESS AGAIN TO REMOVE" : "REMOVE HER", {cls: "danger-action", "carrier-id": esc(row.id)})}</div>`;
}

// ---- Discord, and where she's been ---------------------------------------------------------------------------------------------------
function discordView(data, esc) {
  const d = data.discord || {}, on = d.configured, k = data.live.carrier, pictures = d.pictures !== false && d.post;
  const form = panel("TELL YOUR DISCORD", `<div class="holo-call ${on ? "go" : ""}"><b>${on ? "Linked" : "Not linked"}</b><span>${on ? "Posts as your webhook, for either carrier" : "Paste a webhook’s address in Settings and she posts her jumps by herself"}</span></div>
    <div class="fc-chips">${(d.events || []).map((row) => `<span class="${row.enabled && on ? "on" : ""}">${row.enabled && on ? "✓" : "✕"} ${esc(String(row.label).toLowerCase().replace(/^./, (c) => c.toUpperCase()))}</span>`).join("")}</div>
    <div class="fc-plan"><label>WHERE SHE’S HEADED<input id="carrier-discord-destination" value="${esc(typed("carrier-discord-destination", d.destination_note || ""))}" placeholder="Shown in the post"></label><label>LEAVES AT, YOUR TIME<input id="carrier-discord-departure" value="${esc(typed("carrier-discord-departure", "", k.at))}" placeholder="18:30, or 26/12 18:30"></label><label class="wide">A NOTE<textarea id="carrier-discord-note" rows="3" placeholder="Anything your crew should know">${esc(typed("carrier-discord-note", d.operator_note || ""))}</textarea></label>
    <div class="mn-actions wide">${button("discord_status", "POST IT NOW", {cls: "primary", off: !on})}${button("save_discord_details", "KEEP THIS FOR LATER")}<button type="button" data-page="settings" data-settings-section="integrations">THE WEBHOOK</button></div>${told(d.status, d.detail, esc)}</div>`);
  return !pictures ? form : `<div class="fc-post">${form}${panel("WHAT IT LOOKS LIKE", `<div class="fc-picture"></div>${empty("Over it goes a line of text with both systems to click, and her time in each reader’s own clock. Her jumps are posted the same way, by themselves.")}`)}</div>`;
}
// The picture POST IT NOW would send, as you've typed it: drawn again a moment after you stop.
let picture = null, pictured = "", pausing = 0, drawing = false;
const draft = (id, saved) => drafts.get(id)?.value ?? saved ?? "";
// "18:30", or "26/12 18:30", in your own time, as html_dashboard.py reads it.
function typedTime(words) {
  const [, date, month, hours, minutes] = /^\s*(?:(\d{1,2})\/(\d{1,2})(?:\/\d{4})?\s+)?(\d{1,2}):(\d{2})(?::\d{2})?\s*$/.exec(words) || []; if (hours === undefined) return null;
  const now = new Date(); return new Date(now.getFullYear(), date ? month - 1 : now.getMonth(), date || now.getDate(), hours, minutes).getTime();
}
function showPicture() {
  const host = document.querySelector("#carrier-workspace .fc-picture"), d = last?.discord; if (!host || !d?.post) return;
  if (picture && picture.parentElement !== host) host.replaceChildren(picture);
  const post = {...d.post, headed: draft("carrier-discord-destination", d.destination_note).trim(), note: draft("carrier-discord-note", d.operator_note).trim(), planned: typedTime(draft("carrier-discord-departure")) ?? d.post.planned};
  const root = document.documentElement, key = JSON.stringify([post, root.dataset.skin, root.getAttribute("style")]); if (key === pictured || drawing) return;
  clearTimeout(pausing); pausing = setTimeout(async () => {
    drawing = true; pictured = key;
    try { const {paint} = await import("./carrier-picture.js"); picture = await paint(post); picture.setAttribute("role", "img"); picture.setAttribute("aria-label", "The picture that goes to Discord"); } catch (error) { console.warn("Void Compass: the post couldn't be drawn", error); }
    drawing = false; showPicture();
  }, picture ? 300 : 0);
}
new MutationObserver(showPicture).observe(document.documentElement, {attributes: true, attributeFilter: ["style", "data-skin"]});
function jumpsView(data, esc) {
  const rows = data.jump_history || [], here = data.live.carrier.at;
  return panel("WHERE SHE’S BEEN", rows.length || here ? `<ol class="fc-been">${here ? `<li class="here"><b>${esc(here)}</b><span>${rows[0]?.timestamp ? `since ${esc(day(rows[0].timestamp))}` : "now"}</span></li>` : ""}${rows.map((row) => `<li><b>${esc(row.system)}</b><span>${row.timestamp ? `left ${esc(day(row.timestamp))}` : ""}</span></li>`).join("")}</ol>` : empty("Her jumps are kept here once she makes one."), {note: rows.length ? plural(rows.length, "jump") : ""});
}

// ---- The page ----------------------------------------------------------------------------------------------------------------------------
export function renderCarrier(data, ui) {
  const root = ui.byId("carrier-workspace"); if (!root) return;
  last = data || {}; lastUi = ui; tips = [];
  const esc = ui.escapeHtml, id = String(last.carrier?.id ?? ""), s = last.live?.carrier ? sums(last) : null, count = {route: s?.route.length ? `${s.route.length - s.ahead.length}/${s.route.length}` : ""};
  if (root.dataset.carrierId !== id) { drafts.clear(); root.dataset.carrierId = id; }
  root.classList.remove("loading-panel");
  const body = {route: routeView, tritium: tritiumView, hold: holdView, crew: crewView, discord: discordView, jumps: jumpsView}[view] || routeView;
  const markup = !s ? panel("NO CARRIER YET", empty("Log in with a carrier of your own, or open Carrier Management, and she’s here: yours and your squadron’s."))
    : `${fleet(last, esc)}${hero(last, esc)}<nav class="co-tabs" role="tablist">${VIEWS.map(([key, label]) => `<button type="button" role="tab" aria-selected="${view === key}" class="${view === key ? "active" : ""}" data-fc-view="${key}">${label}${count[key] ? ` <small>${count[key]}</small>` : ""}</button>`).join("")}</nav><div class="mn-body">${body(last, esc)}</div>`;
  // Written again only when it's different to look at: a redraw closes what's open and can swallow a click.
  if (markup !== drawn || !root.firstElementChild) {
    const at = root.querySelector(".fc-stops")?.scrollTop; drawn = markup; root.innerHTML = markup; hovers(root);
    // The list opens at the jump she's making next, and stays where you've scrolled it.
    const list = root.querySelector(".fc-stops"), next = list?.querySelector("tr.next"); if (list) list.scrollTop = at ?? (next ? Math.max(0, next.offsetTop - 110) : 0);
  }
  stage.show(root.querySelector(".holo-hero > .holo-view"), s && scene(says())); showPicture();
}
export function handleCarrierClick(event) {
  const tab = event.target.closest?.("#carrier-workspace [data-fc-view]"); if (!tab) return false;
  view = tab.dataset.fcView; renderCarrier(last, lastUi); return true;
}
export function handleCarrierInput(event) {
  const {id, value} = event.target; if (!under.has(id)) return false;
  drafts.set(id, {value, over: under.get(id)}); if (id.startsWith("carrier-discord")) showPicture(); return true;
}
export function resetCarrier() { view = "route"; last = null; drawn = ""; drafts.clear(); }
// Her countdown moves between one look at the deck and the next.
function tick() {
  const live = document.querySelector("#carrier-workspace .fc-live"); if (!live?.offsetParent || !last?.live?.carrier) return;
  const said = says(); if (!said.going && last.live.carrier.status === "idle") return;
  live.innerHTML = counting(said, lastUi.escapeHtml); stage.show(live.closest(".holo-hero").querySelector(".holo-view"), scene(said));
}
window.setInterval(tick, 1000);
function hovers(root) {
  root.querySelectorAll(".fc-chart").forEach((box) => {
    const tip = box.querySelector(".mn-tooltip"), svg = box.querySelector("svg"), off = () => { tip.hidden = true; svg.querySelectorAll(".hit.on").forEach((one) => one.classList.remove("on")); };
    svg.addEventListener("mousemove", (event) => {
      const hit = event.target.closest?.(".hit"), data = hit && tips[n(hit.dataset.tip)]; if (!data) return; off(); hit.classList.add("on");
      const head = document.createElement("b"); head.textContent = data.head;
      tip.replaceChildren(head, ...data.lines.map(([colour, words]) => { const line = document.createElement("span"); if (colour) { const key = document.createElement("i"); key.style.background = colour; line.append(key); } line.append(words); return line; }));
      tip.hidden = false; const rect = box.getBoundingClientRect(); tip.style.left = `${Math.max(4, Math.min(rect.width - tip.offsetWidth - 4, event.clientX - rect.left + 14))}px`;
    });
    svg.addEventListener("mouseleave", off);
  });
}
