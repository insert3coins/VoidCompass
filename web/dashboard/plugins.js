// Plugins on the deck (5.8.7): each plugin's hidden host frame (its main.js runs there, in a Worker),
// its page in the sidebar's PLUGINS group, and Settings › Plugins (turn them on and off, what each
// asks for, the examples, settings and logs). Plugin frames are other origins
// (http://<id>.localhost:<port>): they can't reach the deck, only their SDK.

import {registerPluginCompanions} from "./companion-ui.js";

const FRAME_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-downloads";
let lastState = "";
let lastTheme = "";
let theme = null;
let ui = null;
let settingsData = null;
let settingsBusy = false;
let confirming = "";
let openLog = "";
let voiceTimer = 0;
const VOICE_BUSY = ["starting", "engine", "unpacking", "model"];

// A companion plugin's voice: in the plugin, or downloaded (when you press it) from where the plugin says.
function voiceRow(plugin) {
  const voice = plugin.voice;
  if (!voice) return "";
  if (voice.kind === "file") return `<div class="plg-voice"><span>VOICE</span><b>Its own, in the plugin</b></div>`;
  const state = voice.state || {};
  const busy = VOICE_BUSY.includes(state.stage);
  const percent = state.total ? Math.round((state.done / state.total) * 100) : 0;
  const words = voice.installed ? "Downloaded and checked" : busy ? `Downloading… ${percent}%`
    : state.stage === "failed" ? `Didn't download: ${esc(state.error || "")}` : `Not downloaded: ${Math.round(voice.bytes / 1048576)} MB from ${esc(voice.host)}`;
  const button = voice.installed ? `<button type="button" class="ghost" data-pl-op="voice_remove" data-id="${esc(plugin.id)}">REMOVE VOICE</button>`
    : busy ? `<button type="button" class="ghost" data-pl-op="voice_cancel" data-id="${esc(plugin.id)}">CANCEL</button>`
    : `<button type="button" data-pl-op="voice_download" data-id="${esc(plugin.id)}">DOWNLOAD VOICE</button>`;
  return `<div class="plg-voice"><span>VOICE</span><b>${words}</b>${voice.credit ? `<small>${esc(voice.credit)}</small>` : ""}<div class="plg-actions">${button}</div></div>`;
}

const esc = (value) => (ui?.escapeHtml || ((text) => String(text ?? "")))(value);

function frameOrigin(url) {
  try { return new URL(url).origin; } catch { return ""; }
}

function postTheme(frame) {
  const origin = frameOrigin(frame.dataset.url || "");
  if (!origin || !theme || !frame.contentWindow) return;
  try { frame.contentWindow.postMessage({vc: "theme", theme}, origin); } catch { /* not loaded yet */ }
}

function makeFrame(url, id, title, className, clipboard = false, sound = false) {
  const frame = document.createElement("iframe");
  frame.className = className;
  frame.dataset.plugin = id;
  frame.dataset.url = url;
  frame.title = title;
  frame.setAttribute("sandbox", FRAME_SANDBOX);
  frame.setAttribute("referrerpolicy", "no-referrer");
  // Nothing the browser can grant, except (with the clipboard permission, on its pages) writing the clipboard, and
  // (its pages only) full screen when you press its button.
  frame.setAttribute("allow", [clipboard ? "clipboard-write" : "", sound ? "autoplay" : "", className === "plugin-frame" ? "fullscreen" : ""]
    .filter(Boolean).join("; "));
  frame.addEventListener("load", () => postTheme(frame));
  frame.src = url;
  return frame;
}

// The plugins on, from the deck's snapshot. In a popped-out window only their pages
// (their main.js runs once, in the main window).
export function syncPlugins(state, options) {
  ui = options.ui || ui;
  const plugins = Array.isArray(state?.plugins) ? state.plugins : [];
  const nextTheme = options.theme ? {palette: options.theme.palette || {}, skin: options.theme.skin || ""} : null;
  const themeKey = JSON.stringify(nextTheme);
  if (themeKey !== lastTheme) {
    lastTheme = themeKey;
    theme = nextTheme;
    document.querySelectorAll("iframe[data-plugin]").forEach(postTheme);
  }
  // 5.8.7: the plugin companions in the crew (the picker and their page read COMPANIONS).
  if (registerPluginCompanions(state?.companions || [])) options.onCrewChanged?.();
  const key = JSON.stringify(plugins);
  if (key === lastState) return;
  lastState = key;
  if (!options.solo) syncHosts(plugins);
  syncPages(plugins, options);
  syncPanels(plugins, options);
}

function syncHosts(plugins) {
  let box = document.getElementById("plugin-hosts");
  if (!box) {
    box = document.createElement("div");
    box.id = "plugin-hosts";
    box.setAttribute("aria-hidden", "true");
    document.body.appendChild(box);
  }
  const wanted = new Map(plugins.filter((row) => row.host).map((row) => [row.id, row]));
  box.querySelectorAll("iframe[data-plugin]").forEach((frame) => {
    const row = wanted.get(frame.dataset.plugin);
    if (!row || row.host !== frame.dataset.url) frame.remove();
  });
  for (const [id, row] of wanted) {
    if (!box.querySelector(`iframe[data-plugin="${CSS.escape(id)}"]`)) box.appendChild(makeFrame(row.host, id, `${row.name} (plugin)`, "plugin-host", false, Boolean(row.sound)));
  }
}

// 5.8.7: plugins' panels on the deck's own pages, at the foot of each page, framed like its pages.
const PANEL_MIN = 40;
const PANEL_MAX = 1200;

function syncPanels(plugins, options) {
  const wanted = new Map();
  for (const row of plugins) {
    for (const panel of row.panels || []) wanted.set(`${row.id}/${panel.id}`, {...panel, plugin: row});
  }
  document.querySelectorAll(".plugin-panel").forEach((card) => {
    const panel = wanted.get(card.dataset.panelKey);
    if (!panel || card.dataset.url !== panel.url) card.remove();
  });
  for (const [key, panel] of wanted) {
    if (document.querySelector(`.plugin-panel[data-panel-key="${CSS.escape(key)}"]`)) continue;
    const section = document.querySelector(`section[data-page-name="${CSS.escape(panel.page)}"]`);
    if (!section) continue;
    let holder = section.querySelector(":scope > .plugin-panels");
    if (!holder) {
      holder = document.createElement("div");
      holder.className = "plugin-panels";
      section.appendChild(holder);
    }
    const card = document.createElement("article");
    card.className = "plugin-panel";
    card.dataset.panelKey = key;
    card.dataset.url = panel.url;
    card.innerHTML = `<header><b>${esc(panel.title)}</b><small>A PLUGIN · ${esc(panel.plugin.name.toUpperCase())}</small></header>`;
    const frame = makeFrame(panel.url, panel.plugin.id, `${panel.title} (${panel.plugin.name})`, "plugin-panel-frame", Boolean(panel.plugin.clipboard), Boolean(panel.plugin.sound));
    frame.style.height = `${Math.max(PANEL_MIN, Math.min(PANEL_MAX, Number(panel.height) || 160))}px`;
    card.appendChild(frame);
    holder.appendChild(card);
  }
  document.querySelectorAll(".plugin-panels").forEach((holder) => { if (!holder.children.length) holder.remove(); });
}

// A panel says how tall it is (as an overlay does); its frame follows.
window.addEventListener("message", (event) => {
  const message = event.data;
  if (!message || typeof message !== "object" || message.vc !== "height") return;
  for (const frame of document.querySelectorAll("iframe.plugin-panel-frame")) {
    if (frame.contentWindow === event.source && frameOrigin(frame.dataset.url) === event.origin) {
      frame.style.height = `${Math.max(PANEL_MIN, Math.min(PANEL_MAX, Math.ceil(Number(message.height) || 0)))}px`;
    }
  }
});

function syncPages(plugins, options) {
  const withPage = plugins.filter((row) => row.page && row.page.url);
  const nav = document.querySelector("nav .nav-item")?.parentElement;
  if (nav) {
    nav.querySelectorAll("[data-plugin-nav]").forEach((node) => node.remove());
    if (withPage.length) {
      const before = [...nav.querySelectorAll(":scope > p")].find((node) => node.textContent.trim() === "APPLICATION") || null;
      const header = document.createElement("p");
      header.dataset.pluginNav = "";
      header.textContent = "PLUGINS";
      nav.insertBefore(header, before);
      for (const row of withPage) {
        const button = document.createElement("button");
        button.className = "nav-item";
        button.dataset.page = `plugin-${row.id}`;
        button.dataset.pluginNav = "";
        // One page: its title. Several (tabs): the plugin's name, with the first page's icon.
        const label = (row.pages || []).length > 1 ? row.name : row.page.title;
        button.title = `${label}: a plugin (${row.name})`;
        button.setAttribute("aria-label", label);
        button.innerHTML = `<i>${esc(row.page.icon || "✦")}</i><span>${esc(label)}</span><b></b>`;
        nav.insertBefore(button, before);
      }
    }
  }
  const pages = document.querySelector("main.pages");
  if (!pages) return;
  const wanted = new Map(withPage.map((row) => [`plugin-${row.id}`, row]));
  pages.querySelectorAll("section[data-plugin-page]").forEach((section) => {
    const row = wanted.get(section.dataset.pageName);
    if (row && section.dataset.signature === pageSignature(row)) return;
    // Gone, or changed (its pages, or the server's port): drawn again.
    const showing = section.classList.contains("active");
    section.remove();
    if (showing && !row) options.showPage?.("overview");
    if (showing && row) pages.appendChild(pageSection(`plugin-${row.id}`, row)).classList.add("active");
  });
  for (const [name, row] of wanted) {
    if (!pages.querySelector(`section[data-page-name="${CSS.escape(name)}"]`)) pages.appendChild(pageSection(name, row));
  }
}

const pageList = (row) => (Array.isArray(row.pages) && row.pages.length ? row.pages : [row.page]);
const pageSignature = (row) => JSON.stringify([row.name, pageList(row)]);

// A plugin's page: its first page in the sidebar, and its pages as tabs across the top when it has more than one.
function pageSection(name, row) {
  const list = pageList(row);
  const section = document.createElement("section");
  section.className = "page plugin-page";
  section.dataset.pageName = name;
  section.dataset.pluginPage = row.id;
  section.dataset.signature = pageSignature(row);
  const tabs = list.length > 1 ? `<nav class="suite-tabs plugin-tabs" aria-label="${esc(row.name)}"><span>${esc(row.name.toUpperCase())}</span>${list.map((page, index) =>
    `<button type="button" data-plugin-tab="${index}" class="${index === 0 ? "active" : ""}">${esc(page.title.toUpperCase())}</button>`).join("")}</nav>` : "";
  section.innerHTML = `<header class="page-title"><div><p>PLUGIN · ${esc(row.name.toUpperCase())}</p><h2>${esc(list[0].title)}</h2><span>A plugin: its page is its own, and it reaches Void Compass only as you allowed it.</span></div>
    <div class="title-actions"><button type="button" data-page="settings" data-settings-section="plugins">PLUGINS</button></div></header>${tabs}`;
  const first = makeFrame(list[0].url, row.id, list[0].title, "plugin-frame", Boolean(row.clipboard), Boolean(row.sound));
  first.dataset.tab = "0";
  section.appendChild(first);
  section.addEventListener("click", (event) => {
    const button = event.target.closest("[data-plugin-tab]");
    if (!button) return;
    const index = Number(button.dataset.pluginTab);
    const page = list[index];
    if (!page) return;
    section.querySelectorAll("[data-plugin-tab]").forEach((tab) => tab.classList.toggle("active", tab === button));
    section.querySelector("h2").textContent = page.title;
    let frame = section.querySelector(`iframe.plugin-frame[data-tab="${index}"]`);
    if (!frame) {
      frame = makeFrame(page.url, row.id, page.title, "plugin-frame", Boolean(row.clipboard), Boolean(row.sound));
      frame.dataset.tab = String(index);
      section.appendChild(frame);
    }
    section.querySelectorAll("iframe.plugin-frame").forEach((each) => { each.hidden = each !== frame; });
  });
  return section;
}

// -- Settings › Plugins ----------------------------------------------------------------
async function op(operation, extra = {}) {
  settingsBusy = true;
  const before = settingsData?.handled;
  try {
    const sent = await ui.command("workspace", {page: "plugins", operation, ...extra});
    // The deck queues the command and answers at once: what it changed shows once the app has done it.
    if (sent && typeof before === "number") await done(before);
    return sent;
  } finally {
    settingsBusy = false;
    refresh();
  }
}

async function done(before, wait = 5000) {
  const until = Date.now() + wait;
  while (Date.now() < until) {
    const json = await load();
    if (json && Number(json.handled) > before) return;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
}

// A look on a timer waits while you're typing in one of the cards: redrawing would take your words away.
function typing() {
  const element = document.activeElement;
  return Boolean(element && ui?.byId("plugins-workspace")?.contains(element) && /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName)
    && element.type !== "checkbox");
}

async function refresh(timed = false) {
  if (timed === true && typing()) {
    clearTimeout(voiceTimer);
    voiceTimer = setTimeout(() => refresh(true), 1500);
    return;
  }
  const json = await load();
  if (json) {
    settingsData = json;
    draw();
  }
}

async function load() {
  try {
    const response = await fetch(ui.apiUrl("/api/data/plugins"), {cache: "no-store"});
    const json = await response.json();
    return response.ok && json ? json : null;
  } catch {
    return null;    // the next mount tries again
  }
}

export function mountPluginSettings(workshopUi) {
  ui = workshopUi;
  const root = ui.byId("plugins-workspace");
  if (!root) return;
  if (root.dataset.bound !== "1") {
    root.dataset.bound = "1";
    root.innerHTML = `<p class="plg-empty">Looking for plugins…</p>`;
    root.addEventListener("click", onClick);
    root.addEventListener("change", onChange);
    root.addEventListener("submit", onSubmit);
    document.addEventListener("keydown", onKey, true);
    if (settingsData) draw();
    refresh();
  }
}

// What each health state reads as, on the card.
const HEALTH = {running: "", starting: "STARTING", stuck: "NOT ANSWERING"};
let openActivity = "";
let confirmForget = "";
let naming = false;
let capturing = "";
let installNote = null;

function settingControl(plugin, spec) {
  const value = (plugin.settings_values || {})[spec.key];
  const attrs = `data-pl-setting="${esc(spec.key)}" data-id="${esc(plugin.id)}" data-type="${esc(spec.type)}"`;
  let control;
  if (spec.type === "bool") control = `<input type="checkbox" ${attrs}${value ? " checked" : ""}>`;
  else if (spec.type === "choice") control = `<select ${attrs}>${spec.choices.map((choice) => `<option${choice === value ? " selected" : ""}>${esc(choice)}</option>`).join("")}</select>`;
  else if (spec.type === "number") control = `<input type="number" ${attrs} value="${esc(value)}"${spec.min !== undefined ? ` min="${spec.min}"` : ""}${spec.max !== undefined ? ` max="${spec.max}"` : ""}${spec.step !== undefined ? ` step="${spec.step}"` : ""}>`;
  else if (spec.type === "color") control = `<input type="color" ${attrs} value="${esc(value || "#00d1ff")}">`;
  else if (spec.type === "list") control = `<textarea ${attrs} rows="3" placeholder="One a line">${esc((Array.isArray(value) ? value : []).join("\n"))}</textarea>`;
  else if (spec.type === "secret") {
    // Never shown back: a new one replaces it, CLEAR takes it away.
    const set = (plugin.secrets_set || {})[spec.key];
    control = `<span class="plg-secret"><input type="password" ${attrs} autocomplete="off" placeholder="${set ? "Kept (type to replace)" : "Not set"}">
      ${set ? `<button type="button" class="ghost" data-pl-op="secret_clear" data-id="${esc(plugin.id)}" data-key="${esc(spec.key)}">CLEAR</button>` : ""}</span>`;
  }
  else control = `<input type="text" ${attrs} value="${esc(value)}" maxlength="500">`;
  return `<label class="plg-setting"><span>${esc(spec.label)}${spec.help ? `<small>${esc(spec.help)}</small>` : ""}</span>${control}</label>`;
}

// What it may do: a tick for each permission, yours to give or keep.
function permissionList(plugin, checkedOf) {
  return `<ul class="plg-grants">${(plugin.ask_list || []).map((row) => `<li><label>
    <input type="checkbox" data-pl-grant="${esc(row.permission)}"${checkedOf(row.permission) ? " checked" : ""}>
    <span>${esc(row.text)}</span></label></li>`).join("")}</ul>`;
}

function hotkeyRows(plugin) {
  if (!plugin.on || !(plugin.hotkeys || []).length || !(plugin.granted || []).includes("extend")) return "";
  return `<div class="plg-hotkeys"><span class="plg-label">ITS SHORTCUT KEYS</span>${plugin.hotkeys.map((row) => {
    const key = `${plugin.id}/${row.id}`;
    const chosen = (plugin.hotkeys_chosen || {})[row.id] || "";
    return `<div class="plg-hotkey"><span>${esc(row.label)}</span>
      <button type="button" class="${capturing === key ? "" : "ghost"}" data-pl-op="hotkey_capture" data-id="${esc(plugin.id)}" data-hotkey="${esc(row.id)}">${
        capturing === key ? "PRESS THE KEYS…" : esc(chosen || "CHOOSE A KEY")}</button>
      ${chosen ? `<button type="button" class="ghost" data-pl-op="hotkey_clear" data-id="${esc(plugin.id)}" data-hotkey="${esc(row.id)}">CLEAR</button>` : ""}
      ${plugin.hotkey_refused?.id === row.id && plugin.hotkey_refused.keys ? `<small class="plg-refused">${esc(plugin.hotkey_refused.keys)} is taken, or can't be used: try another</small>` : ""}</div>`;
  }).join("")}</div>`;
}

function activityList(plugin) {
  if (openActivity !== plugin.id) return "";
  const rows = (plugin.activity || []).map((row) => `<li class="${row.by_you ? "you" : ""}${row.undone ? " undone" : ""}">
    <time>${new Date(row.at * 1000).toLocaleString()}</time><b>${esc(row.by_you ? "YOU" : row.kind.toUpperCase())}</b><span>${esc(row.text)}</span>
    ${row.undo && !row.undone ? `<button type="button" class="ghost" data-pl-op="undo" data-id="${esc(plugin.id)}" data-activity="${esc(row.id)}">UNDO</button>` : ""}</li>`);
  return `<ol class="plg-activity">${rows.join("") || "<li>Nothing changed by it yet.</li>"}</ol>`;
}

function updateRow(plugin) {
  const offer = plugin.update_offer;
  if (!offer) return "";
  if (offer.error) return `<p class="plg-note">${esc(offer.error)}</p>`;
  return `<div class="plg-update"><b>Version ${esc(offer.version)} is out.</b>${offer.notes ? `<small>${esc(offer.notes)}</small>` : ""}
    <div class="plg-actions"><button type="button" data-pl-op="update" data-id="${esc(plugin.id)}">UPDATE TO ${esc(offer.version)}</button></div></div>`;
}

function card(plugin) {
  const health = plugin.on ? HEALTH[plugin.health?.state] || "" : "";
  const state = plugin.on ? (health || "ON") : plugin.needs_approval ? "ASKS FOR MORE" : plugin.ok ? "OFF" : "CAN'T RUN";
  const tone = plugin.on ? (plugin.health?.state === "stuck" ? "warn" : "on") : plugin.ok ? (plugin.needs_approval ? "warn" : "off") : "bad";
  const asks = (plugin.asks || []).map((line) => `<li>${esc(line)}</li>`).join("");
  const parts = [plugin.companion ? `${plugin.companion.name}, a guest companion` : "",
    plugin.pages > 1 ? `a deck page with ${plugin.pages} tabs` : plugin.page ? "a deck page" : "", plugin.overlays.length ? `${plugin.overlays.length} overlay${plugin.overlays.length > 1 ? "s" : ""}` : "",
    plugin.settings.length ? `${plugin.settings.length} setting${plugin.settings.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ");
  const log = openLog === plugin.id ? `<ol class="plg-log">${(plugin.log || []).slice().reverse().map((line) =>
    `<li class="${esc(line.level)}"><time>${new Date(line.at * 1000).toLocaleTimeString()}</time><b>${esc(line.from || "")}</b><span>${esc(line.text)}</span></li>`).join("") || "<li>Nothing logged yet.</li>"}</ol>` : "";
  const declined = new Set(plugin.declined || []);
  const confirm = confirming === plugin.id ? `<div class="plg-confirm"><b>Turn on ${esc(plugin.name)}?</b><p>It asks to (untick what you'd rather it didn't):</p>
    ${permissionList(plugin, (permission) => !declined.has(permission))}${asks ? `<ul>${asks}</ul>` : "<ul><li>Nothing beyond its own page</li></ul>"}
    <div class="plg-actions"><button type="button" data-pl-op="enable" data-id="${esc(plugin.id)}">TURN ON</button><button type="button" class="ghost" data-pl-op="cancel">CANCEL</button></div></div>` : "";
  const granted = new Set(plugin.granted || []);
  const may = plugin.on ? `<details class="plg-asks"><summary>What it may do</summary>${permissionList(plugin, (permission) => granted.has(permission))}
      <div class="plg-actions"><button type="button" class="ghost" data-pl-op="permissions" data-id="${esc(plugin.id)}">KEEP THESE</button></div>${asks ? `<ul>${asks}</ul>` : ""}</details>`
    : asks && !confirm ? `<details class="plg-asks"><summary>What it may do</summary><ul>${asks}</ul></details>` : "";
  const calls = plugin.on && plugin.health?.calls_per_minute ? `<small class="plg-calls">${plugin.health.calls_per_minute} calls a minute</small>` : "";
  const forget = !plugin.on && plugin.kept ? `<button type="button" class="ghost danger" data-pl-op="forget" data-id="${esc(plugin.id)}">${confirmForget === plugin.id ? "SURE? FORGET ITS DATA" : "FORGET ITS DATA"}</button>` : "";
  return `<article class="plg-card ${tone}" data-plugin-card="${esc(plugin.id)}">
    <header><div><h5>${esc(plugin.name)} <small>${esc(plugin.version || "")}</small></h5><p>${esc(plugin.author ? `by ${plugin.author}` : plugin.id)}${parts ? ` · ${esc(parts)}` : ""}</p></div><em class="plg-state">${state}</em></header>
    ${plugin.description ? `<p class="plg-desc">${esc(plugin.description)}</p>` : ""}
    ${plugin.problems.length ? `<ul class="plg-problems">${plugin.problems.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>` : ""}
    ${plugin.needs_approval ? `<p class="plg-note">Since you turned it on, it asks for more. Look at what it asks before turning it on again.</p>` : ""}
    ${plugin.on && plugin.health?.state === "stuck" ? `<p class="plg-note">Its main.js stopped answering${plugin.health.restarts ? ", even after starting again" : ""}. RESTART tries again; its LOG may say why.</p>` : ""}
    ${updateRow(plugin)}
    ${may}
    ${plugin.on ? voiceRow(plugin) : ""}
    ${plugin.on && plugin.settings.length ? `<div class="plg-settings">${plugin.settings.map((spec) => settingControl(plugin, spec)).join("")}</div>` : ""}
    ${hotkeyRows(plugin)}
    ${confirm}
    <div class="plg-actions">${plugin.ok ? (plugin.on ? `<button type="button" class="ghost" data-pl-op="disable" data-id="${esc(plugin.id)}">TURN OFF</button>`
      : `<button type="button" data-pl-op="ask" data-id="${esc(plugin.id)}">TURN ON</button>`) : ""}
      ${plugin.on && plugin.main ? `<button type="button" class="ghost" data-pl-op="restart" data-id="${esc(plugin.id)}">RESTART</button>` : ""}
      <button type="button" class="ghost" data-pl-op="log" data-id="${esc(plugin.id)}">${openLog === plugin.id ? "HIDE LOG" : "LOG"}</button>
      <button type="button" class="ghost" data-pl-op="activity" data-id="${esc(plugin.id)}">${openActivity === plugin.id ? "HIDE ACTIVITY" : "ACTIVITY"}</button>
      ${plugin.saved ? `<button type="button" class="ghost" data-pl-op="open_saved" data-id="${esc(plugin.id)}" title="What it saved for you: plugins/${esc(plugin.id)}/saved">OPEN SAVED</button>` : ""}
      ${plugin.homepage ? `<button type="button" class="ghost" data-pl-op="homepage" data-id="${esc(plugin.id)}">HOMEPAGE ↗</button>` : ""}
      ${forget}${calls}</div>
    ${plugin.on || plugin.dev ? `<label class="plg-dev"><input type="checkbox" data-pl-dev="${esc(plugin.id)}"${plugin.dev ? " checked" : ""}> Reload when its files change (while you're writing it)</label>` : ""}
    ${activityList(plugin)}${log}</article>`;
}

// 5.9.1: the examples that come with Void Compass, each a click from your plugins folder (they used to be copied in
// by hand): INSTALL, then it's a card above, off, to turn on.
function exampleRow(example) {
  const action = !example.installed ? `<button type="button" data-pl-op="install_example" data-id="${esc(example.id)}">INSTALL</button>`
    : example.newer ? `<button type="button" class="ghost" data-pl-op="install_example" data-id="${esc(example.id)}" title="Yours is ${esc(example.installed_version)}">UPDATE TO ${esc(example.version)}</button>`
    : `<i class="plg-state">INSTALLED</i>`;
  return `<article class="plg-example${example.installed && !example.newer ? " installed" : ""}" data-example="${esc(example.id)}">
    <div><h5>${esc(example.name)} <small>${esc(example.version)}</small></h5><p title="${esc(example.description)}">${esc(example.description)}</p></div>
    ${action}</article>`;
}

function examplesList(examples) {
  if (!examples.length) return "";
  return `<section class="plg-examples" aria-label="Examples"><header><h4>EXAMPLES</h4>
      <p>They come with Void Compass. INSTALL puts one in your plugins folder, switched off: it's a card above then, to turn on.</p></header>
    <div class="plg-example-list">${examples.map(exampleRow).join("")}</div></section>`;
}

let showInstalled = "";

function draw() {
  const root = ui?.byId("plugins-workspace");
  if (!root || !settingsData) return;
  const data = settingsData;
  const installed = data.plugins || [];
  const note = installNote || data.last_install;
  const updatable = installed.some((plugin) => plugin.update);
  root.innerHTML = `<div class="plg-bar"><p>Plugins live in <code>${esc(data.folder)}</code>: each one a folder with a plugin.json. Nothing turns itself on.</p>
      <div class="plg-actions"><button type="button" data-pl-op="open_folder">OPEN FOLDER</button><button type="button" class="ghost" data-pl-op="reload">LOOK AGAIN</button>
        <button type="button" class="ghost" data-pl-op="install_zip">INSTALL FROM ZIP</button>
        ${updatable ? `<button type="button" class="ghost" data-pl-op="check_updates">CHECK FOR UPDATES</button>` : ""}
        <button type="button" class="ghost" data-pl-op="new_plugin">NEW PLUGIN</button></div></div>
    <input type="file" id="plg-zip" accept=".zip,application/zip" hidden>
    ${naming ? `<form class="plg-bar plg-new" data-pl-form="new"><p>A new plugin, to start your own from: what's it called?</p>
      <input type="text" id="plg-new-name" maxlength="40" placeholder="My Plugin"><div class="plg-actions"><button>MAKE IT</button>
      <button type="button" class="ghost" data-pl-op="new_cancel">CANCEL</button></div></form>` : ""}
    ${note ? `<p class="plg-note ${note.ok ? "ok" : ""}" data-install-note>${esc(note.message || "")}${!note.ok && note.installed ? ` <button type="button" class="ghost" data-pl-op="install_replace">REPLACE IT</button>` : ""}</p>` : ""}
    ${installed.length ? `<div class="plg-cards">${installed.map(card).join("")}</div>`
      : `<p class="plg-empty">No plugins yet. INSTALL one of the examples below, install one from its zip, or copy a plugin's folder into the plugins folder and press LOOK AGAIN.</p>`}
    ${examplesList(data.examples || [])}
    <p class="plg-foot">Writing your own? PLUGINS.md, beside Void Compass, is the guide, and NEW PLUGIN gives you one to start from.</p>`;
  // Just installed: its card, where TURN ON is.
  if (showInstalled && installed.some((plugin) => plugin.id === showInstalled)) {
    root.querySelector(`[data-plugin-card="${CSS.escape(showInstalled)}"]`)?.scrollIntoView({block: "center", behavior: "smooth"});
    showInstalled = "";
  }
  // A voice downloading: its progress, every second, until it's done. An update or a stuck plugin: a look every 3 s.
  clearTimeout(voiceTimer);
  if (installed.some((plugin) => VOICE_BUSY.includes(plugin.voice?.state?.stage))) voiceTimer = setTimeout(() => refresh(true), 1000);
  else if (installed.some((plugin) => plugin.on && plugin.health?.state !== "running")) voiceTimer = setTimeout(() => refresh(true), 3000);
}

let pendingZip = null;

async function sendZip(bytes, replace) {
  settingsBusy = true;
  try {
    const response = await fetch(ui.apiUrl(`/api/plugin-install${replace ? "?replace=1" : ""}`), {
      method: "POST", cache: "no-store", headers: {"Content-Type": "application/zip"}, body: bytes});
    installNote = await response.json().catch(() => ({ok: false, message: `HTTP ${response.status}`}));
    if (installNote.ok) pendingZip = null;
  } catch (error) {
    installNote = {ok: false, message: `Not installed: ${error}`};
  } finally {
    settingsBusy = false;
    draw();
    setTimeout(refresh, 600);
  }
}

function grantsOf(button) {
  const holder = button.closest(".plg-confirm, .plg-asks");
  return [...(holder?.querySelectorAll("[data-pl-grant]") || [])].filter((box) => box.checked).map((box) => box.dataset.plGrant);
}

function onClick(event) {
  const button = event.target.closest("[data-pl-op]");
  if (!button || settingsBusy) return;
  event.preventDefault();
  const id = button.dataset.id || "";
  const action = button.dataset.plOp;
  if (action === "ask") { confirming = id; draw(); return; }
  if (action === "cancel") { confirming = ""; draw(); return; }
  if (action === "log") { openLog = openLog === id ? "" : id; draw(); refresh(); return; }
  if (action === "activity") { openActivity = openActivity === id ? "" : id; draw(); refresh(); return; }
  if (action === "new_plugin") { naming = true; draw(); ui.byId("plg-new-name")?.focus(); return; }
  if (action === "new_cancel") { naming = false; draw(); return; }
  if (action === "install_zip") { ui.byId("plg-zip")?.click(); return; }
  if (action === "install_replace") { if (pendingZip) sendZip(pendingZip, true); return; }
  if (action === "hotkey_capture") { capturing = capturing === `${id}/${button.dataset.hotkey}` ? "" : `${id}/${button.dataset.hotkey}`; draw(); return; }
  if (action === "hotkey_clear") { op("hotkey", {id, hotkey: button.dataset.hotkey, keys: ""}); return; }
  if (action === "secret_clear") { op("setting", {id, key: button.dataset.key, value: ""}); return; }
  if (action === "undo") { op("undo", {id, activity: button.dataset.activity}); return; }
  if (action === "forget") {
    if (confirmForget !== id) { confirmForget = id; draw(); return; }
    confirmForget = "";
    op("forget", {id, confirm: "FORGET"});
    return;
  }
  if (action === "enable") {
    const grant = grantsOf(button);
    confirming = "";
    op("enable", {id, grant});
    return;
  }
  if (action === "permissions") { op("permissions", {id, grant: grantsOf(button)}); return; }
  if (action === "install_example") {
    installNote = null;
    showInstalled = id;
    op("install_example", {id});
    return;
  }
  op(action, {id});
}

function onChange(event) {
  if (event.target.id === "plg-zip") {
    const file = event.target.files?.[0];
    if (!file) return;
    file.arrayBuffer().then((bytes) => { pendingZip = bytes; sendZip(bytes, false); });
    event.target.value = "";
    return;
  }
  const dev = event.target.closest("[data-pl-dev]");
  if (dev) { op("dev", {id: dev.dataset.plDev, on: dev.checked}); return; }
  const input = event.target.closest("[data-pl-setting]");
  if (!input) return;
  const type = input.dataset.type;
  if (type === "secret" && !input.value) return;
  const value = input.type === "checkbox" ? input.checked : input.type === "number" ? Number(input.value)
    : type === "list" ? input.value.split("\n").map((line) => line.trim()).filter(Boolean) : input.value;
  op("setting", {id: input.dataset.id, key: input.dataset.plSetting, value});
}

function onSubmit(event) {
  if (event.target.closest('[data-pl-form="new"]')) {
    event.preventDefault();
    naming = false;
    op("new_plugin", {name: ui.byId("plg-new-name")?.value || ""});
  }
}

// A key for one of a plugin's shortcuts: the next combination pressed (Esc lets it go).
const KEY_NAMES = {" ": "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right"};
function onKey(event) {
  if (!capturing) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.key === "Escape") { capturing = ""; draw(); return; }
  if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) return;
  const name = KEY_NAMES[event.key] || (event.key.length === 1 ? event.key.toUpperCase() : event.key);
  const keys = [event.ctrlKey && "Ctrl", event.altKey && "Alt", event.shiftKey && "Shift", event.metaKey && "Win", name].filter(Boolean).join("+");
  const [id, hotkey] = capturing.split("/");
  capturing = "";
  op("hotkey", {id, hotkey, keys});
}
