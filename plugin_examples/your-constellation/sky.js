// The page: the planetarium (lib/dome.js), the constellation you're looking at beside it, the night behind a star, the
// gallery of every constellation and your saved pictures. main.js works the sky out and keeps it in sky.json.
const C = self.Constellation;
const D = self.SkyDraw;
const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[ch]);
const number = (value) => Number(value || 0).toLocaleString("en");
const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const SIZES = {"1600 × 1000": [1600, 1000], "2560 × 1600": [2560, 1600], "3840 × 2400": [3840, 2400]};
const PNG_MAX = 3 * 1024 * 1024;     // bigger than this (a parchment's grain), a JPEG as fine as it gets

let book = null;
let sky = [];
let settings = {};
let tonight = null;
let selected = -1;          // the constellation shown beside the sky (-1: the newest)
let picked = "";            // the star whose night is open (its key)
let labels = true;
let greek = true;
let guides = sessionStorage.getItem("yc-guides") !== "off";
let dome = null;
let commander = "";
const postcards = new Map();   // postcard id -> its picture (an object URL)

const current = () => sky[selected >= 0 && selected < sky.length ? selected : sky.length - 1] || null;
const currentIndex = () => (selected >= 0 && selected < sky.length ? selected : sky.length - 1);
const lineColour = () => D.LINE_COLOURS[settings.lines] || css("--accent", "#00d1ff");
const drawOptions = () => ({names: labels, designations: greek, accent: lineColour(), text: css("--text", "#dce8ef"),
  drift: settings.drift !== false});

function toast(text) {
  const note = $("save-note");
  note.textContent = text;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { note.textContent = ""; }, 6000);
}

// -- the almanac -----------------------------------------------------------------------------------------------------
function drawAlmanac() {
  const facts = book?.almanac || {};
  const cell = (label, value, detail = "") => `<div><dt>${label}</dt><dd>${value}</dd>${detail ? `<span>${detail}</span>` : ""}</div>`;
  $("almanac").innerHTML = facts.stars ? [
    cell("CONSTELLATIONS", number(facts.constellations), `${number(facts.complete)} finished`),
    cell("STARS", number(facts.stars), `${number(facts.hours)} hours lingered`),
    cell("POLE STAR", esc(facts.pole_star?.system || "Not yet"), facts.pole_star ? `you came back ${number(facts.pole_star.visits)} times` : "a place you return to"),
    cell("BRIGHTEST", esc(facts.brightest?.system || "—"), facts.brightest ? `${facts.brightest.hours} h · ${esc(facts.brightest.in)}` : ""),
    cell("FARTHEST", esc(facts.farthest?.name || "—"),
      facts.farthest ? `${number(facts.farthest.ly)} ly from Sol${facts.farthest.region ? ` · ${esc(facts.farthest.region)}` : ""}` : ""),
  ].join("") : "";
}

// -- the constellation beside the sky --------------------------------------------------------------------------------
const chip = (label, value) => `<span><b>${value}</b><small>${label}</small></span>`;

function drawAbout() {
  const item = current();
  $("about").hidden = !item;
  if (!item) return;
  $("number").textContent = `CONSTELLATION ${item.index} OF ${sky.length}${item.complete ? "" : " · GROWING"}`;
  $("name").textContent = item.name;
  $("epithet").textContent = item.epithet || "";
  $("legend").textContent = item.legend;
  $("lore").textContent = item.lore || "";
  $("meta").textContent = [`${item.from} – ${item.to}`, `${item.stars.length} stars`, `${item.sessions} sessions`,
    item.region ? `over the ${item.region}` : "", item.from_sol != null ? `${number(item.from_sol)} ly from Sol` : ""].filter(Boolean).join(" · ");
  const totals = item.totals || {};
  $("figures").innerHTML = [chip("hours", totals.hours ?? "—"), chip("jumps", number(totals.jumps)), chip("ly", number(totals.distance)),
    chip("firsts", number(totals.firsts)), chip("credits", esc(totals.credits_text || "0"))].join("");
  const toGo = (book?.per || 9) - item.stars.length;
  $("growing").hidden = item.complete;
  $("growing").textContent = `Still growing: ${toGo} more star${toGo === 1 ? "" : "s"} to finish it.`;
  const order = item.stars.map((star, index) => [star, item.keys[index]]).sort((a, b) => b[0].dwell - a[0].dwell);
  $("stars").innerHTML = order.map(([star, key]) => `<li><button type="button" data-star="${esc(key)}" class="${key === picked ? "active" : ""}">
      <em>${esc(star.designation || "")}</em><i style="--star:${D.starColour(star.star)}"></i><b>${esc(star.system)}</b>
      <span class="yc-marks">${(star.marks || []).map((mark) => `<i style="color:${D.MARKS[mark].colour}" title="${D.MARKS[mark].label}">${D.MARKS[mark].glyph}</i>`).join("")}</span>
      <span>${D.hours(star.dwell)}${star.visits > 1 ? ` · ${star.visits}×` : ""}</span></button></li>`).join("");
  drawNight(item);
  drawTonight(item);
}

async function postcard(card) {
  if (postcards.has(card.id)) return postcards.get(card.id);
  const url = await vc.deck.picture("postcard", card.id).then((blob) => URL.createObjectURL(blob)).catch(() => "");
  postcards.set(card.id, url);
  return url;
}

function drawNight(item) {
  const box = $("night");
  const index = (item.keys || []).indexOf(picked);
  const star = index >= 0 ? item.stars[index] : null;
  box.hidden = !star;
  if (!star) return;
  const nights = (star.nights || []).map((night) => {
    const figures = night.figures || {};
    const chips = [figures.jumps ? chip("jumps", number(figures.jumps)) : "", figures.distance ? chip("ly", number(figures.distance)) : "",
      figures.firsts ? chip("firsts", number(figures.firsts)) : "", figures.bio ? chip("bio", number(figures.bio)) : "",
      figures.credits ? chip("credits", number(figures.credits)) : "", figures.deaths ? chip("lost", number(figures.deaths)) : ""].join("");
    const cards = (night.postcards || []).map((card) => `<img data-card="${esc(card.id)}" alt="${esc(card.title)}" title="${esc(card.title)}">`).join("");
    return `<article><header><b>${esc(night.date)}</b><span>${esc(night.flown)}${night.ship ? ` · ${esc(night.ship)}` : ""}</span></header>
      ${chips ? `<div class="yc-chips">${chips}</div>` : ""}
      ${(night.highlights || []).length ? `<ul>${night.highlights.map((title) => `<li>✦ ${esc(title)}</li>`).join("")}</ul>` : ""}
      ${cards ? `<div class="yc-cards">${cards}</div>` : ""}</article>`;
  }).join("");
  box.innerHTML = `<small class="yc-label">THE NIGHT BEHIND ${esc(star.designation || "")} ${esc(star.system.toUpperCase())}</small>
    <p>${esc(star.star ? `A class ${star.star} star.` : "A star.")} You stayed ${D.hours(star.dwell)}${star.visits > 1 ? ` over ${star.visits} visits` : ""}.${star.capsules ? ` ${star.capsules} time capsule${star.capsules === 1 ? "" : "s"} left here.` : ""}</p>
    ${nights || "<p>No session record for it: it's older than the Captain's Log.</p>"}`;
  for (const image of box.querySelectorAll("img[data-card]")) {
    postcard({id: image.dataset.card}).then((url) => { if (url) image.src = url; else image.remove(); });
  }
}

function drawTonight(item) {
  const card = $("tonight");
  card.hidden = !tonight || item.complete || item !== sky[sky.length - 1];
  if (card.hidden) return;
  card.innerHTML = `<small class="yc-label">${esc(String(tonight.when || "This session").toUpperCase())} SO FAR</small><b>${esc(tonight.system)}</b>
    <span>${number(tonight.minutes)} min${tonight.here ? ", and counting" : ""} · ${tonight.lingering
      ? "your next star, unless you stay somewhere longer"
      : `stay ${number(settings.linger_min || 10)} min somewhere and it becomes a star`}</span>`;
}

// -- the gallery: every constellation, by the year (in the game's calendar) it began ---------------------------------
function drawGallery() {
  const box = $("gallery-box");
  box.hidden = !sky.length;
  const gallery = $("gallery");
  const key = JSON.stringify([sky.map((item) => [item.name, item.stars.length]), currentIndex(), lineColour()]);
  if (gallery.dataset.key === key) return;
  gallery.dataset.key = key;
  const years = [];
  sky.forEach((item, index) => {
    const year = String(item.from || "").split(" ").pop();
    if (years[years.length - 1]?.year !== year) years.push({year, rows: []});
    years[years.length - 1].rows.push(index);
  });
  gallery.innerHTML = years.reverse().map((group) => `<section><h3>${esc(group.year)}<span>${group.rows.length}</span></h3><ol>${group.rows.slice().reverse().map((index) => {
    const item = sky[index];
    return `<li><button type="button" data-pick="${index}" class="${index === currentIndex() ? "active" : ""}">
      <canvas width="320" height="200" data-thumb="${index}"></canvas><b>${esc(item.name)}</b>
      <small>${esc(item.from)}${item.complete ? "" : " · GROWING"}${item.character ? ` · ${esc(item.character.toUpperCase())}` : ""}</small></button></li>`;
  }).join("")}</ol></section>`).join("");
  for (const canvas of gallery.querySelectorAll("canvas[data-thumb]")) {
    D.drawNight(canvas.getContext("2d"), sky[Number(canvas.dataset.thumb)], 320, 200, {...drawOptions(), small: true, names: false, unit: 0.8});
  }
}

// -- the sky itself ----------------------------------------------------------------------------------------------------
function tip(found) {
  const box = $("tip");
  box.hidden = !found;
  if (!found) return;
  const item = sky[found.index];
  if (found.star && found.index === dome?.focused) {
    const star = found.star.star;
    const marks = (star.marks || []).map((mark) => D.MARKS[mark]?.label).filter(Boolean).join(" · ");
    box.innerHTML = `<b>${esc(`${star.designation || ""} ${star.system}`.trim())}</b><span>${esc(star.star ? `Class ${star.star}` : "Star")} · stayed ${D.hours(star.dwell)}${star.visits > 1 ? ` over ${star.visits} visits` : ""}</span>${marks ? `<span>${esc(marks)}</span>` : ""}<em>Click for the night behind it</em>`;
  } else {
    box.innerHTML = `<b>${esc(item.name)}</b><span>${esc(item.epithet || "")}</span>
      <span>${esc([item.region, item.from_sol != null ? `${number(item.from_sol)} ly from Sol` : "", `${item.stars.length} stars`].filter(Boolean).join(" · "))}</span>
      <em>${found.index === dome?.focused ? "Click a star for its night" : "Click to fly there"}</em>`;
  }
  const area = $("dome").getBoundingClientRect();
  box.style.left = `${Math.min(area.width - 250, found.x + 16)}px`;
  box.style.top = `${Math.max(6, found.y - 56)}px`;
}

function show(index, fly = true) {
  selected = index;
  picked = "";
  if (dome) dome.focus(index, fly);
  else paintFlat();
  drawAbout();
  drawGallery();
}

function pickStar(key) {
  picked = picked === key ? "" : key;
  if (dome) {
    if (dome.focused !== currentIndex()) dome.focus(currentIndex());
    dome.pick(picked);
  } else {
    paintFlat();
  }
  drawAbout();
}

// Without WebGL: the constellation alone, as the gallery draws it, large.
let flatStars = [];
function paintFlat() {
  const canvas = $("flat");
  const item = current();
  if (!item) return;
  const box = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(box.width * ratio));
  canvas.height = Math.max(1, Math.round(box.height * ratio));
  const context = canvas.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  flatStars = D.drawNight(context, item, box.width, box.height, {...drawOptions(), focus: picked});
}

async function startSky() {
  const module = await import("./lib/dome.js").catch((error) => {
    vc.warn("The planetarium needs Three.js:", error);
    return null;
  });
  if (module && module.webgl()) {
    try {
      dome = new module.Dome($("sky"), {
        onHover: tip,
        onFocus: (index) => {
          if (index < 0) {
            dome.focus(-1);
            return;
          }
          show(index);
        },
        onStar: (key) => pickStar(key),
      });
      dome.setGuides(guides, css("--muted", "#9fb3c8"));
      return;
    } catch (error) {
      vc.warn("No planetarium here (WebGL):", error);
      dome = null;
    }
  }
  $("sky").hidden = true;
  $("flat").hidden = false;
  for (const id of ["whole", "zoom-in", "zoom-out", "guides"]) $(id).hidden = true;
  $("hint").textContent = "Click a star for the night behind it.";
  const flat = $("flat");
  flat.addEventListener("click", (event) => {
    const box = flat.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const hit = flatStars.find((star) => Math.hypot(star.x - x, star.y - y) <= Math.max(12, star.r * 2.5));
    if (hit) pickStar(hit.key);
  });
  new ResizeObserver(() => paintFlat()).observe($("dome"));
}

function render(first = false) {
  labels = settings.names !== false;
  greek = settings.designations !== false;
  $("empty").hidden = sky.length > 0;
  $("main").classList.toggle("yc-alone", !sky.length);
  for (const [id, on] of [["names", labels], ["greek", greek], ["guides", guides]]) {
    $(id).classList.toggle("active", on);
    $(id).setAttribute("aria-pressed", String(on));
  }
  drawAlmanac();
  if (dome) {
    dome.setSky(sky, drawOptions());
    if (first && sky.length) {
      const newest = dome.items[sky.length - 1]?.dir;
      if (newest) dome.flyTo(Math.atan2(newest.x, newest.z), Math.asin(newest.y), 62, 2200);
    }
  } else {
    paintFlat();
  }
  drawAbout();
  drawGallery();
}

// -- saving a picture --------------------------------------------------------------------------------------------------
const safeName = (text) => String(text).replace(/[^A-Za-z0-9 ._-]/g, "").trim().slice(0, 60) || "Constellation";
const stamp = () => new Date().toISOString().slice(0, 19).replace("T", " ").replace(/:/g, "-");
const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/** A copy you can find: in its saved folder (plugins/your-constellation/saved/<you>/), without asking where. */
async function keepCopy(blob, name) {
  const kept = await vc.files.save(name, blob);
  return `${kept.folder}/${kept.name}`;
}

async function commanderName() {
  if (commander) return commander;
  const found = await vc.api.get("/commander").catch(() => null);
  commander = String(found?.name || found?.commander || "").replace(/^CMDR\s+/i, "");
  return commander;
}

async function save(button) {
  const item = current();
  if (!item) return;
  button.disabled = true;
  toast("Drawing it…");
  try {
    const [width, height] = SIZES[settings.picture] || SIZES["2560 × 1600"];
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (settings.picture_style === "The night sky") {
      D.drawNight(context, item, width, height, {...drawOptions(), title: true, legend: settings.picture_legend !== false});
    } else {
      D.drawAtlas(context, item, width, height, {names: labels, designations: greek, legend: settings.picture_legend !== false,
        commander: await commanderName(), shape: book?.shape});
    }
    let picture = await toBlob(canvas, "image/png");
    let kind = "png";
    if (!picture || picture.size > PNG_MAX) {
      picture = await toBlob(canvas, "image/jpeg", 0.94);
      kind = "jpg";
    }
    const name = `${safeName(item.name)} - ${stamp()}`;
    await vc.files.write(`pictures/${name}.${kind}`, picture);
    const small = document.createElement("canvas");
    small.width = 480;
    small.height = 300;
    small.getContext("2d").drawImage(canvas, 0, 0, 480, 300);
    await vc.files.write(`pictures/${name}.thumb.jpg`, await toBlob(small, "image/jpeg", 0.82));
    const where = await keepCopy(picture, `${name}.${kind}`);
    toast(`${item.name} is under SAVED PICTURES, and saved in ${where}`);
    await drawSaved();
  } catch (error) {
    vc.warn("The picture wasn't saved:", error);
    toast(`It wasn't saved: ${error.message || error}`);
  } finally {
    button.disabled = false;
  }
}

// -- saved pictures ----------------------------------------------------------------------------------------------------
let saved = [];
let shown = null;
const thumbs = new Map();

async function drawSaved() {
  const listing = await vc.files.list().catch(() => ({files: []}));
  saved = (listing.files || []).filter((file) => /^pictures\/.+\.(png|jpg)$/.test(file.name) && !file.name.endsWith(".thumb.jpg"))
    .sort((a, b) => Date.parse(b.modified) - Date.parse(a.modified));
  $("saved-box").hidden = !saved.length;
  $("saved").innerHTML = saved.map((file, index) => {
    const title = file.name.replace(/^pictures\//, "").replace(/ - \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.(png|jpg)$/, "");
    const when = new Date(file.modified);
    return `<li><button type="button" data-open="${index}" title="${esc(title)}"><img data-thumb-of="${esc(file.name)}" alt="">
      <b>${esc(title)}</b><small>SAVED ${when.getDate()} ${when.toLocaleString("en", {month: "short"}).toUpperCase()} ${when.getFullYear() + C.ELITE_YEARS}</small></button></li>`;
  }).join("");
  for (const image of $("saved").querySelectorAll("img[data-thumb-of]")) {
    const thumb = image.dataset.thumbOf.replace(/\.(png|jpg)$/, ".thumb.jpg");
    if (!thumbs.has(thumb)) {
      thumbs.set(thumb, await vc.files.read(thumb, {binary: true}).then((bytes) => URL.createObjectURL(new Blob([bytes], {type: "image/jpeg"}))).catch(() => ""));
    }
    if (thumbs.get(thumb)) image.src = thumbs.get(thumb);
  }
}

async function openSaved(index) {
  const file = saved[index];
  if (!file) return;
  const bytes = await vc.files.read(file.name, {binary: true}).catch(() => null);
  if (!bytes) return;
  shown = {file, blob: new Blob([bytes], {type: file.name.endsWith(".png") ? "image/png" : "image/jpeg"})};
  shown.url = URL.createObjectURL(shown.blob);
  $("viewer-img").src = shown.url;
  $("viewer-title").textContent = file.name.replace(/^pictures\//, "");
  $("viewer").hidden = false;
}

function closeSaved() {
  if (shown?.url) URL.revokeObjectURL(shown.url);
  shown = null;
  $("viewer").hidden = true;
  $("viewer-img").removeAttribute("src");
}

async function pngOf(blob) {
  if (blob.type === "image/png") return blob;
  const image = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d").drawImage(image, 0, 0);
  return toBlob(canvas, "image/png");
}

async function savedAction(action) {
  if (action === "close" || !shown) return closeSaved();
  if (action === "copy") {
    const done = await vc.copy(await pngOf(shown.blob));
    $("viewer-title").textContent = done ? "Copied: paste it anywhere" : "It couldn't be copied";
    return undefined;
  }
  if (action === "download") {
    const where = await keepCopy(shown.blob, shown.file.name.replace(/^pictures\//, "")).catch((error) => `nowhere: ${error.message || error}`);
    $("viewer-title").textContent = `Saved in ${where}`;
    return undefined;
  }
  if (action === "delete") {
    await vc.files.remove(shown.file.name).catch(() => {});
    await vc.files.remove(shown.file.name.replace(/\.(png|jpg)$/, ".thumb.jpg")).catch(() => {});
    closeSaved();
    return drawSaved();
  }
  return undefined;
}

// -- wiring ------------------------------------------------------------------------------------------------------------
document.addEventListener("click", (event) => {
  const pick = event.target.closest("[data-pick]");
  if (pick) {
    show(Number(pick.dataset.pick));
    window.scrollTo({top: 0, behavior: "smooth"});
    return;
  }
  const star = event.target.closest("[data-star]");
  if (star) return pickStar(star.dataset.star);
  const open = event.target.closest("[data-open]");
  if (open) return openSaved(Number(open.dataset.open));
  const action = event.target.closest("[data-saved]");
  if (action) return savedAction(action.dataset.saved);
  if (event.target === $("viewer")) return closeSaved();
  return undefined;
});
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("viewer").hidden) closeSaved(); });
$("whole").addEventListener("click", () => dome?.focus(-1));
$("zoom-in").addEventListener("click", () => dome?.zoom(0.8));
$("zoom-out").addEventListener("click", () => dome?.zoom(1.25));
$("trace").addEventListener("click", () => {
  if (!dome) return;
  if (dome.focused !== currentIndex()) {
    dome.focus(currentIndex());
    setTimeout(() => dome.trace(), 1300);
  } else {
    dome.trace();
  }
});
for (const [id, key] of [["names", "names"], ["greek", "designations"]]) {
  $(id).addEventListener("click", () => {
    settings[key] = settings[key] === false;
    vc.settings.set(key, settings[key]).catch(() => {});
    render();
  });
}
$("guides").addEventListener("click", () => {
  guides = !guides;
  sessionStorage.setItem("yc-guides", guides ? "on" : "off");
  dome?.setGuides(guides, css("--muted", "#9fb3c8"));
  render();
});
$("save").addEventListener("click", (event) => save(event.currentTarget));
// A new theme: the lines and names in its colours.
window.addEventListener("message", (event) => {
  if (event.data?.vc === "theme") setTimeout(() => { $("gallery").dataset.key = ""; render(); }, 50);
});

async function load(first = false) {
  settings = (await vc.settings.get().catch(() => null)) || {};
  book = await vc.files.readJSON("sky.json").catch(() => null);
  tonight = await vc.storage.get("tonight").catch(() => null);
  if (!book) vc.send({refresh: true}).catch(() => {});
  sky = book?.sky || [];
  render(first);
}

vc.on("message", async (data) => {
  if (data?.sky) await load();
  else if (data?.tonight) {
    tonight = await vc.storage.get("tonight").catch(() => null);
    drawAbout();
  }
});
vc.on("settings", (next) => {
  settings = next || {};
  render();
});
vc.on("commander", () => {
  commander = "";
  selected = -1;
  picked = "";
  load(true);
  drawSaved();
});

await vc.ready.catch(() => {});
await startSky();
await load(true);
drawSaved();
