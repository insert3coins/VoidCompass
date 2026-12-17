import {renderPowerplayWorkspace as renderPowerplayOperationsWorkspace} from "./powerplay.js";
import {
  openExploreBody, renderExploreSystem, renderExploreWorkspace, resetExploreProfile, setExploreView, exploreView,
} from "./explore.js";
import {renderStatusStrip} from "./status-strip.js";
import {renderCmdr} from "./cmdr.js";
import {renderHistory} from "./history.js";
import {renderBridge} from "./bridge.js";
import {renderRoute as renderRoutePlotter} from "./explore-route.js";

// 5.7.8: every page can pop out into its own window, for a second monitor.
function installPopOut() {
  if (SOLO_PAGE) return;
  for (const actions of document.querySelectorAll(".page:not(.overview-page) > .page-title .title-actions, .atlas-page > .atlas-dockbar .title-actions")) {
    if (actions.querySelector("[data-popout]")) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ghost";
    button.dataset.popout = "";
    button.title = "Open this page in a window of its own";
    button.textContent = "⧉ POP OUT";
    actions.append(button);
  }
  document.addEventListener("click", (event) => {
    // The Focused Log in a window of its own; the deck goes back to the Dashboard.
    const log = event.target.closest("[data-flightlog-popout]");
    if (log) {
      window.pywebview?.api?.pop_out?.("focused-log", model?.popout_geometry?.["focused-log"] || null);
      if (model?.ui?.flight_log_mode) command("set_flight_log_mode", {enabled: false});
      return;
    }
    const button = event.target.closest("[data-popout]");
    if (!button) return;
    const page = button.closest(".page")?.dataset.pageName;
    // Where that page's window was last put (5.7.8), if it was ever moved.
    if (page) window.pywebview?.api?.pop_out?.(page, model?.popout_geometry?.[page] || null);
  });
}
import {renderExplorationArchive} from "./archive.js";
import {createMusicDeck} from "./music.js";
import {installSetup, renderSetup} from "./setup.js";
import {applyTextSize} from "./text-size.js";
import {
  handleColonisationChange, handleColonisationClick, handleColonisationSubmit, renderColonisation, resetColonisation,
} from "./colonisation.js";
import {handleBgsChange, handleBgsClick, handleBgsSubmit, renderBgs} from "./bgs.js";
import {handleTradingClick, handleTradingInput, handleTradingSubmit, renderTrading, resetTrading} from "./trading.js";
import {handleMiningClick, handleMiningInput, handleMiningSubmit, renderMining, resetMining} from "./mining.js";
import {handleRhinoClick, handleRhinoInput, handleRhinoSubmit, renderRhino, resetRhino} from "./rhino.js";
import {renderMaterials, resetMaterials} from "./materials.js";
import {mountHelm, helmBusy} from "./helm.js";
import {renderShipBuilderPage, resetShipBuilderPage} from "./ship-builder.js";
import {handleThemeWorkshopClick, handleThemeWorkshopInput, themeSettings, themeWorkshopOpen, workshopTheme} from "./theme-workshop.js";
import {groupChips, groupChipsFingerprint, handleOverlayGroupsClick, handleOverlayGroupsInput, handleOverlayGroupsSubmit,
  renderGroupMembership, renderOverlayGroups} from "./overlay-groups.js";
import {handleExpeditionsChange, handleExpeditionsClick, handleExpeditionsInput, handleExpeditionsSubmit, renderExpeditions, resetExpeditions} from "./expeditions.js";
import {handlePlanetaryChange, handlePlanetaryClick, handlePlanetaryInput, handlePlanetarySubmit, renderPlanetary, resetPlanetary, setPlanetaryView} from "./planetary.js";
import {renderWatcher, openWatcherTab} from "./watcher.js";
import {renderCompanionChrome, renderCompanionStudio, companionInfo} from "./companion-ui.js";
import {startFaces, updateFaces, faceState, shipVitals} from "./console-face.js";
import {CUES as SOUND_CUES, playSound, setSounds, soundsConfig, startSounds} from "./deck-sounds.js";
import {startPulse} from "./console-pulse.js";
import {renderPostcards} from "./postcards.js";
import {renderScreenshots} from "./screenshots.js";
import {renderCapsules} from "./capsules.js";
import {renderCards, resetCards} from "./cards.js";
import {handleOrdersClick} from "./orders.js";
import {renderGames} from "./games.js";
import {renderJournalLog} from "./explore-log.js";
import {renderAbout} from "./about.js";
import {mountPluginSettings, syncPlugins} from "./plugins.js";
import {installSystemMap,renderSystemMap,setSystemMapActive,resetSystemMap,openSystemMap,systemMapState} from "./system-map.js";

const query = new URLSearchParams(window.location.search);
const token = query.get("token") || "";
// 5.7.8: a page popped out into its own window shows that page alone.
const SOLO_PAGE = query.get("solo") === "1" ? String(query.get("page") || "") : "";
if (SOLO_PAGE) {
  document.body.classList.add("solo");
  document.getElementById("boot")?.setAttribute("hidden", "");
}
if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", installPopOut, {once: true});
else installPopOut();
let revision = -1;
let model = {};
// The music player runs behind every page once the deck is up (music.js).
let musicDeck = null;
let currentPage = "overview";
let profileKey = "default";
let feedFilter = "ALL";
let flightLogFilter = "ALL";
let flightLogSearch = "";
let flightLogEventsFingerprint = "";
let toastTimer = 0;
let feedFingerprint = "";
let galnetFingerprint = "";
let galnetRenderKey = "";
let galnetTickerIndex = 0;
let galnetTickerId = "";
let galnetSelectedId = "";
let galnetRotationTimer = 0;
let galnetRotationSettingsKey = "";
let atlasRequested = false;
let lastClientError = "";
let bootActive = true;
let bootHideTimer = 0;
let bootReleaseStarted = false;
let bootRecoveryPending = false;
let bootPresentedRequested = false;
let bootHandoffRequested = false;
// Keep the finished deck visible long enough to see the lens and a field note.
const BOOT_READY_HOLD_MS = 5000;
let bootReadyAt = 0;
let bootHoldComplete = false;
let bootHoldTimer = 0;
let lastBootStage = "";
let bootStageTransitionTimer = 0;
let themeFingerprint = "";
let pageRequestId = 0;
let studioSelectedId = "";
let studioMonitorId = "";
let studioDragging = null;
let studioFingerprint = "";
let studioMoveSentAt = 0;
let studioMoveSequence = 0;
let studioOpacitySequence = 0;
let studioOpacityTimer = 0;
let studioOpacityLastSentAt = 0;
let studioOpacityLastSentValue = null;
let studioOpacityPending = null;
let studioOpacityPendingAt = 0;
let studioDragFrame = 0;
let studioPendingPosition = null;
let studioFilter = "all";
let studioSearch = "";
let workspaceFingerprints = {};
let workspaceSyncTimer = 0;
let workspaceSyncTicket = 0;
let groundTargetRefreshTimer = 0;
const achievementUi = {category: "all", status: "all", search: "", sort: "progress", visible: 24};
let hotkeyCaptureAction = "";
let analyticsView = "trends";
let deckLayoutDraft = null;
let deckLayoutFingerprint = "";
let atlasLayerRequest = "";
let decisionTagsFingerprint = "";
let preflightFingerprint = "";
let preflightSignalFingerprint = "";
let preflightExpanded = false;
let surveyBodiesFingerprint = "";
let surveyBodyObserver = null;
let routeHorizonFingerprint = "";
let sessionHighlightsFingerprint = "";
let codexCandidatesFingerprint = "";
let pageLayoutEditing = "";
let pageLayoutOriginal = null;
let pageLayoutDrag = null;
let pageLayoutDrop = null;
const pageLayoutDefaults = {};

const PAGE_SUITES = [
  {parent: "explore", label: "EXPLORATION COMMAND", pages: [
    // Expeditions has its own place on the rail since 5.6.1.
    ["explore", "SYSTEM SURVEY"],
    ["chronicle", "HISTORY"],
  ]},
  {parent: "profile", label: "COMMANDER RECORD", pages: [
    ["profile", "COMMANDER"], ["records", "FLIGHT RECORD"],
    ["achievements", "ACHIEVEMENTS"],
  ]},
];
const PAGE_SUITE_BY_PAGE = new Map();
for (const suite of PAGE_SUITES) {
  for (const [page] of suite.pages) PAGE_SUITE_BY_PAGE.set(page, suite);
}
// Ground & Exobio is the Planetary page's ON THE GROUND tab since 5.5.12.
// 5.7.7: Crew Orders live on the companion page, in its ORDERS tab.
const LEGACY_PAGE_REDIRECTS = {operations: "overview", ground: "planet-materials", "system-map": "explore", orders: "watcher", hatchling: "games",
  // 5.7.8: Explore & Survey and History do their work now.
  recon: "explore", ledger: "chronicle"};

const HOTKEY_MODIFIER_KEYS = new Set([
  "Alt", "AltGraph", "Control", "Meta", "OS", "Shift",
]);
// The keyboard's media keys: the only keys a shortcut may use on their own.
const HOTKEY_MEDIA_KEYS = {
  MediaPlayPause: "MediaPlayPause", MediaTrackNext: "MediaNext",
  MediaTrackPrevious: "MediaPrevious", MediaStop: "MediaStop",
};
const HOTKEY_CODE_NAMES = {
  Space: "Space", ArrowLeft: "Left", ArrowRight: "Right",
  ArrowUp: "Up", ArrowDown: "Down", PageUp: "PageUp",
  PageDown: "PageDown", Enter: "Enter", NumpadEnter: "Enter",
  Delete: "Delete", Insert: "Insert", Home: "Home", End: "End",
  Backspace: "Backspace", Tab: "Tab", Escape: "Escape",
};

const STRUCTURAL_BUTTON_SELECTOR = [
  ".nav-item", "[data-feed-filter]", ".overlay-quick button", "#overlay-all-toggle", "#overlay-quick-more", ".studio-overlay-card", ".studio-monitor", "[data-setup-go]", ".studio-text-link",
  ".studio-index-select", ".mission-row", ".workspace-tabs button", ".watcher-chapter", ".album-grid button", ".sky-gallery button", ".flightlog-nights button",
  ".suite-tabs button", "[data-analytics-view]",
  // 5.7.8: the tables' small icon buttons stay plain icons.
  ".xn-acts button", ".xt-table button", ".xt-box button",
  ".galnet-headline-row", "#status-galnet",
  ".survey-body-row", ".explore-views button", "[data-explore-filter]", ".body-select",
  ".settings-tab", ".theme-option", ".settings-group-link", ".settings-clear-search", ".settings-studio-link",
  ".music-button", ".music-mode", ".music-playlist", ".music-smart", ".music-list-play", ".music-track-head button", ".music-upnext li button", ".music-viz-menu button",
  "[data-follow-fold]",
  ".pp-tabs button", ".pp-task-main", ".pp-power", "[data-pp-filter]",
  ".co-tabs button", ".co-actions button", ".pl-mini", ".pl-chip",
  ".bgs-star", ".bgs-link", ".bgs-row-main", ".bgs-card", ".bgs-ranges button",
  ".tr-ranges button", ".tr-station-row", ".tools-filter button", ".tools-segments button",
  ".pc-tabs button", ".pc-filter button", ".pc-look", ".pc-grid button", ".pc-step",
  ".game-card",
  ".pe button", ".pc-show button", ".pc-hero-card", ".pc-timeline li button",
  ".companion-switch button", ".talk-prompt", ".talk-send", ".talk-mic", ".talk-link",
  ".bf-slot", ".bf-link", ".bf-tab", ".bf-chip", ".bf-pick",
  // 5.8.9: a ship builder mount sits on its hull plate (absolute); a cockpit button is relative and drifts.
  ".mt-mark",
  // The header's fold sits in the face's corner (absolute).
  ".console-header-toggle",
].join(",");

function decorateCockpitButtons(root = document) {
  const buttons = [];
  if (root instanceof HTMLButtonElement) buttons.push(root);
  if (root?.querySelectorAll) buttons.push(...root.querySelectorAll("button"));
  let fresh = false;
  for (const button of buttons) {
    if (button.matches(STRUCTURAL_BUTTON_SELECTOR)) continue;
    // Note: a panel redrawn and then measured (its scroll kept) lays its new
    // buttons out before this runs, so they faded from the plain look into
    // this one on every redraw: the "blinking" (5.5.5). New ones skip it.
    if (!button.classList.contains("cockpit-button")) {
      button.classList.add("cockpit-fresh");
      fresh = true;
    }
    button.classList.add("cockpit-button");
    button.classList.toggle("cockpit-primary", button.matches(
      ".primary, .commission-action, #save-deck-layout, [data-page-layout-save]",
    ));
    button.classList.toggle("cockpit-danger", button.matches(
      ".danger-action, .row-delete, #studio-delete-preset, #annotation-delete",
    ));
    button.classList.toggle("cockpit-ghost", button.matches(".ghost, .quiet-action"));
  }
  if (fresh) settleFreshButtons();
}

// Two frames on, they may animate as usual (hover and the like); a timer too,
// as a minimised window runs no frames.
let freshButtonsPending = false;
function settleFreshButtons() {
  if (freshButtonsPending) return;
  freshButtonsPending = true;
  const settle = () => {
    if (!freshButtonsPending) return;
    freshButtonsPending = false;
    document.querySelectorAll("button.cockpit-fresh").forEach((button) => button.classList.remove("cockpit-fresh"));
  };
  requestAnimationFrame(() => requestAnimationFrame(settle));
  setTimeout(settle, 250);
}

const cockpitButtonObserver = new MutationObserver((records) => {
  for (const record of records) {
    for (const node of record.addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) decorateCockpitButtons(node);
    }
  }
});

function hotkeyFinalKey(event) {
  const code = String(event.code || "");
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  if (HOTKEY_CODE_NAMES[code]) return HOTKEY_CODE_NAMES[code];
  const names = {
    " ": "Space", ArrowLeft: "Left", ArrowRight: "Right",
    ArrowUp: "Up", ArrowDown: "Down", PageUp: "PageUp",
    PageDown: "PageDown", Escape: "Escape", Enter: "Enter",
    Delete: "Delete", Insert: "Insert", Home: "Home", End: "End",
    Backspace: "Backspace", Tab: "Tab",
  };
  const key = names[event.key] || String(event.key || "");
  if (/^[A-Za-z0-9]$/.test(key)) return key.toUpperCase();
  if (/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key)) return key.toUpperCase();
  return "";
}

async function finishHotkeyCapture(message) {
  hotkeyCaptureAction = "";
  document.querySelectorAll(".hotkey-row.recording").forEach((row) => row.classList.remove("recording"));
  text("hotkey-status", message);
  await command("workspace", {page: "settings", operation: "capture_end"});
}

const byId = (id) => document.getElementById(id);
const text = (id, value, fallback = "—") => {
  const node = byId(id);
  const next = value === null || value === undefined || value === "" ? fallback : String(value);
  if (node && node.textContent !== next) node.textContent = next;
};
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, low = 0, high = 100) => Math.max(low, Math.min(high, number(value)));
const percentWidth = (id, value) => {
  const node = byId(id);
  if (node) node.style.width = `${clamp(value)}%`;
};
const apiUrl = (path) => `${path}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`;
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[char]));
const credits = (value) => Number.isFinite(Number(value)) ? `${Math.round(Number(value)).toLocaleString()} CR` : "—";
const numeric = (value, digits = 0) => Number.isFinite(Number(value)) ? Number(value).toLocaleString(undefined, {minimumFractionDigits: digits, maximumFractionDigits: digits}) : "—";
// What the page modules draw and talk with.
// A rounded −0 (an empty hold, a zero resistance) reads as 0.
const WORKSHOP_UI = {
  byId, escapeHtml, credits, showToast, command, apiUrl: (path) => apiUrl(path),
  numeric: (value, digits = 0) => numeric(value, digits).replace(/^-(?=0(?:[.,]0+)?$)/, ""),
  workspaceCard: (...args) => workspaceCard(...args), workspaceTable: (...args) => workspaceTable(...args),
};
// Settings › Helm (5.8.6) draws Void Compass's own shortcuts with Settings' own
// pieces (they were Settings › Hotkeys): the same rows, saves and live readout.
const HELM_UI = {...WORKSHOP_UI};
const duration = (seconds) => {
  const total = Math.max(0, Math.round(number(seconds)));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total % 3600 / 60);
  const secs = total % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}` : `${minutes}:${String(secs).padStart(2, "0")}`;
};

async function getJson(path) {
  const response = await fetch(apiUrl(path), {cache: "no-store"});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function command(action, payload = {}) {
  try {
    const response = await fetch(apiUrl("/api/command"), {
      method: "POST",
      cache: "no-store",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({action, ...payload}),
    });
    // Read to the end: an unread reply holds native buffers until GC.
    await response.arrayBuffer().catch(() => null);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return true;
  } catch (error) {
    showToast(`Command unavailable: ${error.message}`);
    return false;
  }
}

function postBootMilestone(action) {
  fetch(apiUrl("/api/command"), {
    method: "POST",
    cache: "no-store",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({action}),
  }).then(async (response) => {
    await response.arrayBuffer().catch(() => null);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  }).catch(() => window.setTimeout(() => postBootMilestone(action), 1000));
}

// A minimized WebView2 stops requestAnimationFrame outright (timers still run,
// throttled to about once a second). Waiting on frames alone held the whole
// Python startup, overlays included, until the window was restored. A hidden
// window has no frame to present, so the timer releases the milestone instead.
const BOOT_PAINT_FALLBACK_MS = 800;

function afterBootPaint(callback) {
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    window.clearTimeout(fallback);
    window.setTimeout(callback, 0);
  };
  const fallback = window.setTimeout(settle, BOOT_PAINT_FALLBACK_MS);
  requestAnimationFrame(() => requestAnimationFrame(settle));
}

function acknowledgeBootPresented() {
  if (bootPresentedRequested) return;
  bootPresentedRequested = true;
  afterBootPaint(() => {
    if (!byId("boot").hidden) postBootMilestone("boot_presented");
  });
}

function acknowledgeBootHandoff() {
  if (bootHandoffRequested) return;
  bootHandoffRequested = true;
  afterBootPaint(() => {
    if (byId("boot").hidden && document.body.classList.contains("ready")) {
      postBootMilestone("boot_handoff_complete");
    }
  });
}

function reportClientError(error, source = "runtime") {
  const message = String(error?.stack || error?.message || error || "unknown dashboard error").slice(0, 2000);
  const fingerprint = `${source}:${message}`;
  if (fingerprint === lastClientError) return;
  lastClientError = fingerprint;
  command("client_error", {source, message});
}

function showToast(message) {
  const toast = byId("toast");
  toast.textContent = String(message || "");
  toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2800);
}

const PAGE_LAYOUT_CONTAINER_SELECTOR = [
  ".record-metrics", ".records-grid",
  ".tool-grid", ".about-grid",
  ".workspace-shell .workspace-metrics", ".workspace-shell .workspace-grid",
  ".workspace-shell .mission-layout", ".workspace-shell .chronicle-list",
  ".workspace-shell .region-passport-grid", ".workspace-shell .achievement-grid",
  ".workspace-shell .mining-command-grid",
].join(",");

function layoutSlug(value, fallback = "panel") {
  const slug = String(value || "").toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return slug || fallback;
}

function pageLayoutContainers(pageName) {
  const page = document.querySelector(`[data-page-name="${CSS.escape(pageName)}"]`);
  if (!page) return [];
  const containers = [...page.querySelectorAll(PAGE_LAYOUT_CONTAINER_SELECTOR)]
    .filter((node) => node.closest(".page") === page);
  const used = new Set();
  containers.forEach((container, index) => {
    if (!container.dataset.layoutContainer) {
      const specific = [...container.classList].filter((name) => ![
        "workspace-grid", "two", "card", "core-module",
      ].includes(name)).join("-");
      let key = layoutSlug(container.id || specific || `container-${index + 1}`, `container-${index + 1}`);
      let suffix = 2;
      while (used.has(key)) key = `${layoutSlug(container.id || specific || "container")}-${suffix++}`;
      container.dataset.layoutContainer = key;
    }
    used.add(container.dataset.layoutContainer);
  });
  return containers.filter((container) => layoutPanels(container).length > 1);
}

function layoutPanels(container) {
  const candidates = [...container.children].filter((node) => node.matches(
    "article, aside, main, .card, .mission-detail, section.telemetry-strip, section.workspace-card, section.bridge-activity, .tool-card",
  ));
  const used = new Set();
  candidates.forEach((panel, index) => {
    if (!panel.dataset.layoutPanel) {
      const heading = panel.querySelector(":scope > header span")?.textContent
        ?.split("·", 1)[0]?.trim();
      const identity = panel.dataset.deckModule
        || heading
        || panel.querySelector(":scope > h3")?.textContent
        || panel.querySelector(":scope > h4")?.textContent
        || panel.querySelector(":scope > small")?.textContent
        || [...panel.classList].find((name) => name !== "card" && name !== "workspace-card")
        || `panel-${index + 1}`;
      let key = layoutSlug(identity, `panel-${index + 1}`);
      let suffix = 2;
      while (used.has(key)) key = `${layoutSlug(identity)}-${suffix++}`;
      panel.dataset.layoutPanel = key;
    }
    used.add(panel.dataset.layoutPanel);
  });
  return candidates;
}

function pageLayoutPanelTitle(panel, fallback = "Dashboard panel") {
  return String(
    panel.querySelector(":scope > header span")?.textContent?.split("·", 1)[0]
    || panel.querySelector(":scope > h3, :scope > h4")?.textContent
    || panel.querySelector(":scope > small")?.textContent
    || panel.dataset.deckModule
    || panel.dataset.layoutPanel
    || fallback
  ).trim();
}

function capturePageLayout(pageName) {
  return Object.fromEntries(pageLayoutContainers(pageName).map((container) => [
    container.dataset.layoutContainer,
    layoutPanels(container).map((panel) => panel.dataset.layoutPanel),
  ]));
}

function applyPageLayout(pageName, layout) {
  if (!layout || typeof layout !== "object") return;
  for (const container of pageLayoutContainers(pageName)) {
    const saved = layout[container.dataset.layoutContainer];
    if (!Array.isArray(saved)) continue;
    const panels = layoutPanels(container);
    const indexed = new Map(panels.map((panel) => [panel.dataset.layoutPanel, panel]));
    const ordered = saved.map((key) => indexed.get(key)).filter(Boolean);
    ordered.push(...panels.filter((panel) => !ordered.includes(panel)));
    const current = panels.map((panel) => panel.dataset.layoutPanel).join("\u0000");
    const desired = ordered.map((panel) => panel.dataset.layoutPanel).join("\u0000");
    if (pageName === "overview") panels.forEach((panel) => { panel.style.order = ""; });
    if (current !== desired) container.append(...ordered);
  }
}

function ensurePageLayoutControl(pageName) {
  if (["map", "overlay-studio"].includes(pageName)) return;
  const containers = pageLayoutContainers(pageName);
  if (!containers.length) return;
  const page = document.querySelector(`[data-page-name="${CSS.escape(pageName)}"]`);
  const header = page?.querySelector(":scope > .page-title, :scope > .about-hero");
  if (!header || header.querySelector("[data-page-layout-open]")) return;
  let actions = header.querySelector(":scope > .title-actions");
  if (!actions) {
    actions = document.createElement("div");
    actions.className = "title-actions";
    header.appendChild(actions);
  }
  const button = document.createElement("button");
  button.className = "ghost";
  button.dataset.pageLayoutOpen = pageName;
  button.textContent = "ARRANGE PANELS";
  actions.prepend(button);
  decorateCockpitButtons(button);
}

function preparePageLayout(pageName) {
  const containers = pageLayoutContainers(pageName);
  if (!containers.length) return;
  if (!pageLayoutDefaults[pageName]) pageLayoutDefaults[pageName] = capturePageLayout(pageName);
  if (pageLayoutEditing !== pageName) applyPageLayout(pageName, model.page_layouts?.[pageName]);
  ensurePageLayoutControl(pageName);
}

function normalisePageVisualOrder(pageName) {
  for (const container of pageLayoutContainers(pageName)) {
    const panels = layoutPanels(container);
    const originalIndex = new Map(panels.map((panel, index) => [panel, index]));
    const ordered = [...panels].sort((left, right) => {
      const leftOrder = Number.parseFloat(getComputedStyle(left).order);
      const rightOrder = Number.parseFloat(getComputedStyle(right).order);
      const a = Number.isFinite(leftOrder) ? leftOrder : 0;
      const b = Number.isFinite(rightOrder) ? rightOrder : 0;
      return a - b || originalIndex.get(left) - originalIndex.get(right);
    });
    container.append(...ordered);
    panels.forEach((panel) => { panel.style.order = ""; });
  }
}

function addPanelLayoutHandles(pageName) {
  for (const container of pageLayoutContainers(pageName)) {
    const panels = layoutPanels(container);
    panels.forEach((panel, index) => {
      panel.classList.add("layout-panel");
      const handle = document.createElement("div");
      handle.className = "panel-layout-handle";
      const title = pageLayoutPanelTitle(panel, `Panel ${index + 1}`);
      handle.innerHTML = `<span class="panel-layout-grip" title="Drag ${escapeHtml(title)}" role="button" aria-label="Drag ${escapeHtml(title)}">⠿</span><div><small>PANEL ${String(index + 1).padStart(2, "0")} / ${String(panels.length).padStart(2, "0")}</small><strong>${escapeHtml(title)}</strong></div><button type="button" data-panel-move="up" ${index === 0 ? "disabled" : ""} aria-label="Move panel earlier">↑</button><button type="button" data-panel-move="down" ${index === panels.length - 1 ? "disabled" : ""} aria-label="Move panel later">↓</button>`;
      panel.appendChild(handle);
    });
  }
}

function refreshPanelLayoutHandles(pageName) {
  for (const container of pageLayoutContainers(pageName)) {
    const panels = layoutPanels(container);
    panels.forEach((panel, index) => {
      const controls = panel.querySelector(":scope > .panel-layout-handle");
      if (!controls) return;
      const position = controls.querySelector(":scope > div > small");
      if (position) position.textContent = `PANEL ${String(index + 1).padStart(2, "0")} / ${String(panels.length).padStart(2, "0")}`;
      controls.querySelector('[data-panel-move="up"]').disabled = index === 0;
      controls.querySelector('[data-panel-move="down"]').disabled = index === panels.length - 1;
    });
  }
}

function clearPageLayoutPointer() {
  const drag = pageLayoutDrag;
  if (drag?.panel) drag.panel.classList.remove("layout-dragging");
  if (drag?.ghost) drag.ghost.remove();
  document.body.classList.remove("layout-pointer-dragging");
  document.querySelectorAll(".layout-drop-before,.layout-drop-after").forEach((panel) => {
    panel.classList.remove("layout-drop-before", "layout-drop-after");
  });
  pageLayoutDrag = null;
  pageLayoutDrop = null;
}

function removePanelLayoutHandles(pageName) {
  clearPageLayoutPointer();
  const page = document.querySelector(`[data-page-name="${CSS.escape(pageName)}"]`);
  page?.querySelectorAll(":scope .panel-layout-handle").forEach((node) => node.remove());
  page?.querySelectorAll(":scope .layout-panel").forEach((panel) => {
    panel.classList.remove(
      "layout-panel", "layout-dragging", "layout-drop-before", "layout-drop-after",
    );
  });
  page?.querySelector(":scope > .page-layout-toolbar")?.remove();
  page?.classList.remove("layout-editing");
  pageLayoutDrop = null;
}

function beginPageLayout(pageName) {
  if (pageLayoutEditing) cancelPageLayout();
  normalisePageVisualOrder(pageName);
  pageLayoutEditing = pageName;
  pageLayoutOriginal = capturePageLayout(pageName);
  const page = document.querySelector(`[data-page-name="${CSS.escape(pageName)}"]`);
  page.classList.add("layout-editing");
  const toolbar = document.createElement("section");
  toolbar.className = "page-layout-toolbar";
  toolbar.innerHTML = `<div><small>PROFILE-AWARE PANEL LAYOUT</small><strong>${escapeHtml(page.querySelector(":scope > .page-title h2")?.textContent || pageName)}</strong><span>Cards are compact while arranging, so every panel is easy to place. Drag a tile or use its arrow controls.</span></div><div><button type="button" data-page-layout-cancel>CANCEL</button><button type="button" data-page-layout-reset>RESET DEFAULT</button><button type="button" class="primary" data-page-layout-save>SAVE TO THIS PROFILE</button></div>`;
  page.querySelector(":scope > .page-title, :scope > .about-hero")?.insertAdjacentElement("afterend", toolbar);
  addPanelLayoutHandles(pageName);
  decorateCockpitButtons(toolbar);
  toolbar.scrollIntoView({block: "nearest", behavior: "smooth"});
}

function cancelPageLayout() {
  if (!pageLayoutEditing) return;
  const pageName = pageLayoutEditing;
  removePanelLayoutHandles(pageName);
  if (pageLayoutOriginal) applyPageLayout(pageName, pageLayoutOriginal);
  pageLayoutEditing = "";
  pageLayoutOriginal = null;
  pageLayoutDrag = null;
  pageLayoutDrop = null;
}

async function savePageLayout() {
  if (!pageLayoutEditing) return;
  const pageName = pageLayoutEditing;
  const containers = capturePageLayout(pageName);
  const accepted = await command("save_page_layout", {page: pageName, containers});
  if (!accepted) {
    showToast("Panel layout could not be saved");
    return;
  }
  model.page_layouts ||= {};
  model.page_layouts[pageName] = containers;
  removePanelLayoutHandles(pageName);
  pageLayoutEditing = "";
  pageLayoutOriginal = null;
  pageLayoutDrag = null;
  pageLayoutDrop = null;
  showToast("Panel layout saved to this commander profile");
}

async function resetPageLayout() {
  if (!pageLayoutEditing) return;
  const pageName = pageLayoutEditing;
  const accepted = await command("reset_page_layout", {page: pageName});
  if (!accepted) return;
  removePanelLayoutHandles(pageName);
  model.page_layouts ||= {};
  delete model.page_layouts[pageName];
  applyPageLayout(pageName, pageLayoutDefaults[pageName] || {});
  pageLayoutEditing = "";
  pageLayoutOriginal = null;
  pageLayoutDrag = null;
  pageLayoutDrop = null;
  showToast("Default panel order restored for this profile");
}

function applyTheme(theme = {}) {
  // The Theme Workshop's draft, while it's open (5.8.2).
  theme = workshopTheme(theme);
  const keys = ["bg", "panel", "panel_alt", "panel_raised", "header", "input", "inset", "border", "border_soft", "selection", "accent", "orange", "text", "muted", "dim", "green", "yellow", "red"];
  for (const key of keys) {
    const value = theme.palette?.[key];
    if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) {
      document.documentElement.style.setProperty(`--${key.replaceAll("_", "-")}`, value);
    }
  }
  // A skin theme's whole look (fonts, case, corners): web/assets/skins/deck-skins.css.
  const skin = /^[a-z]+$/.test(String(theme.skin || "")) ? theme.skin : "";
  if ((document.documentElement.dataset.skin || "") !== skin) {
    if (skin) document.documentElement.dataset.skin = skin;
    else delete document.documentElement.dataset.skin;
  }
  const names = Array.isArray(theme.available) ? theme.available : [];
  const nextFingerprint = JSON.stringify({name: theme.name || "", palette: theme.palette || {}, names});
  if (nextFingerprint !== themeFingerprint) {
    themeFingerprint = nextFingerprint;
  }
}

function renderBoot(state) {
  if (SOLO_PAGE) {
    // A popped-out window joins the deck already running: no boot screen.
    byId("boot").hidden = true;
    document.body.classList.add("ready");
    byId("app").setAttribute("aria-hidden", "false");
    return;
  }
  const boot = state.boot || {};
  const onboarding = state.onboarding || {};
  const commissioning = Boolean(onboarding.active);
  const bootRoot = byId("boot");
  bootRoot.classList.toggle("commissioning-active", commissioning);
  byId("boot-loader").hidden = commissioning;
  byId("commissioning").hidden = !commissioning;
  if (commissioning) {
    window.clearTimeout(bootHoldTimer);
    bootHoldTimer = 0;
    bootReadyAt = 0;
    bootHoldComplete = false;
    bootRoot.hidden = false;
    window.clearTimeout(bootHideTimer);
    bootHideTimer = 0;
    document.body.classList.remove("ready");
    byId("app").setAttribute("aria-hidden", "true");
    renderCommissioning(onboarding);
    announceBoot({commissioning: true});
    return;
  }

  text("boot-status", boot.status, "INITIALISING FLIGHT COMPUTER");
  text("boot-detail", boot.detail, "Preparing local state");
  const progress = Math.max(0, Math.min(1, number(boot.progress)));
  const progressPercent = Math.round(progress * 100);
  percentWidth("boot-progress", progressPercent);
  text("boot-progress-percent", `${String(progressPercent).padStart(2, "0")}%`);
  byId("boot-track").setAttribute("aria-valuenow", String(progressPercent));
  const stages = bootStages().map((stage) => ({...stage, ready: progress >= stage.threshold}));
  const activeIndex = stages.findIndex((stage) => !stage.ready);
  const activeStage = activeIndex >= 0 ? stages[activeIndex] : {
    key: "handoff", label: "LIVE HANDOFF",
  };
  const loader = byId("boot-loader");
  loader.style.setProperty("--boot-progress", String(progressPercent));
  loader.dataset.bootStage = activeStage.key;
  text("boot-stage-code", activeIndex >= 0
    ? String(activeIndex + 1).padStart(2, "0") : "05");
  text("boot-stage-label", activeStage.label);
  text("boot-stage-footer", `${activeStage.label} // ${progressPercent}%`);
  if (lastBootStage && activeStage.key !== lastBootStage) {
    loader.classList.remove("stage-changing");
    void loader.offsetWidth;
    loader.classList.add("stage-changing");
    window.clearTimeout(bootStageTransitionTimer);
    bootStageTransitionTimer = window.setTimeout(() => {
      loader.classList.remove("stage-changing");
      bootStageTransitionTimer = 0;
    }, 720);
  }
  lastBootStage = activeStage.key;
  for (const [index, stage] of stages.entries()) {
    const reported = boot.systems?.[stage.key];
    const systemState = reported || (stage.ready ? "ready" : index === activeIndex ? "working" : "waiting");
    const active = systemState === "working";
    stage.node.dataset.state = systemState;
    stage.node.classList.toggle("ready", systemState === "ready");
    stage.node.classList.toggle("active", active);
    const badge = stage.node.querySelector(":scope > b");
    if (badge) badge.textContent = ({ready: "READY", working: "ACTIVE", waiting: "WAIT", background: "BACKGROUND", cached: "CACHED", off: "OFF"})[systemState] || "WAIT";
  }
  const announcement = {
    active: Boolean(boot.active),
    status: String(boot.status || ""),
    detail: String(boot.detail || ""),
    progress,
    events: number(boot.events),
    eventsKnown: Number.isFinite(boot.events),
    commander: String(state.profile?.commander || boot.commander || ""),
    system: String(state.flight?.system || ""),
    ship: String(state.flight?.ship || ""),
    journalState: boot.systems?.journal || (boot.status === "JOURNAL LINK OFFLINE" ? "cached" : boot.journal_live ? "ready" : "working"),
    overlaysReady: number(boot.overlays_ready),
    overlaysTotal: number(boot.overlays_total),
    eye: boot.eye === "hal" ? "hal" : "theme",
    companion: boot.companion && typeof boot.companion === "object" ? boot.companion : {identity: "watcher"},
    update: state.update || {},
    stage: activeStage.key,
    version: String(state.app?.version || ""),
  };
  if (!boot.active) {
    if (!bootReadyAt && !bootHoldComplete) bootReadyAt = performance.now();
    const remaining = bootHoldComplete ? 0 : BOOT_READY_HOLD_MS - (performance.now() - bootReadyAt);
    if (remaining > 0) {
      bootRoot.hidden = false;
      document.body.classList.remove("ready");
      byId("app").setAttribute("aria-hidden", "true");
      text("boot-status", "FLIGHT DECK READY");
      text("boot-detail", "Stand by for live handoff");
      // The boot scene counts down to this moment and jumps into the deck.
      announceBoot({...announcement, handoffAt: performance.now() + remaining});
      if (!bootHoldTimer) {
        bootHoldTimer = window.setTimeout(() => {
          bootHoldTimer = 0;
          renderBoot(model);
        }, Math.ceil(remaining));
      }
      return;
    }
    bootReadyAt = 0;
    bootHoldComplete = true;
    announceBoot({...announcement, handoffAt: performance.now()});
    document.body.classList.add("ready");
    byId("app").setAttribute("aria-hidden", "false");
    if (!bootRoot.hidden && !bootHideTimer) {
      bootHideTimer = window.setTimeout(() => {
        bootHideTimer = 0;
        if (!model.boot?.active && !model.onboarding?.active) {
          bootRoot.hidden = true;
          acknowledgeBootHandoff();
        }
      }, 720);
    }
    if (bootRoot.hidden) acknowledgeBootHandoff();
  } else {
    window.clearTimeout(bootHoldTimer);
    bootHoldTimer = 0;
    bootReadyAt = 0;
    bootHoldComplete = false;
    bootRoot.hidden = false;
    window.clearTimeout(bootHideTimer);
    bootHideTimer = 0;
    document.body.classList.remove("ready");
    byId("app").setAttribute("aria-hidden", "true");
    acknowledgeBootPresented();
    announceBoot(announcement);
  }
}

// The startup systems and the progress each one completes at live in the
// boot markup, so the progress ring's markers and this code agree.
function bootStages() {
  return [...document.querySelectorAll(".boot-sequence > [data-boot-stage]")].map((node) => ({
    node,
    key: node.dataset.bootStage,
    label: node.dataset.bootLabel || node.dataset.bootStage.toUpperCase(),
    threshold: number(node.dataset.bootThreshold),
  }));
}

// boot-scene.js draws the watcher, sky, log and countdown from these.
function announceBoot(detail) {
  window.dispatchEvent(new CustomEvent("voidcompass:boot", {detail}));
}

// First commissioning lives in setup.js.
const THEME_UI = {command: (...args) => command(...args), showToast: (...args) => showToast(...args),
  refreshTheme: () => applyTheme(model.theme || {})};
const SETUP_UI = {command: (...args) => command(...args), showToast: (...args) => showToast(...args), applyTheme: (...args) => applyTheme(...args)};
function renderCommissioning(onboarding) {
  renderSetup(onboarding, SETUP_UI);
}

function renderHeader(state) {
  const flight = state.flight || {};
  const source = String(state.sources?.overall || "CACHED").toUpperCase();
  text("header-system", flight.system, "---");
  text("header-context", flight.context, "WAITING FOR LIVE JOURNAL");
  text("header-region", regionName(state), "REGION UNKNOWN");
  text("header-state", flight.state, "STANDBY");
  text("header-link", source);
  byId("header-link").dataset.source = source.toLowerCase();
  renderStatusStrip(state.tiles || {}, {profileKey: () => profileKey});
  text("header-commander", state.profile?.commander, "UNKNOWN");
  text("header-ship", `${flight.ship || "SHIP"} // ${flight.state || "FLIGHT"}`.toUpperCase());
  renderOverlaySwitchboard(state.overlay_studio || {});
  text("overview-link-state", `JOURNAL ${source}`);
  byId("overview-link-state").dataset.source = source.toLowerCase();
  renderConsoleBand(state, source);
}

// The console's band over the top bar, and the face in its corner. The
// line is your companion's latest; another crewmate speaking signs theirs.
const FACE_STATE = {idle: "ON WATCH", speaking: "SPEAKING", listening: "LISTENING", working: "ASSESSING", alert: "ATTENTION"};
function renderConsoleBand(state, source) {
  text("console-link", `JOURNAL ${source}`);
  byId("console-link").dataset.source = source.toLowerCase();
  const companion = state.companion || {};
  const watcher = state.watcher || {};
  const other = watcher.text && watcher.speaker && watcher.speaker !== companionInfo(companion).identity ? ` — ${watcher.name || watcher.speaker}` : "";
  text("console-comms-line", watcher.text ? `“${watcher.text}”${other}` : "On watch.");
  const minutes = Math.max(0, Math.round((Date.now() / 1000 - number(watcher.at)) / 60));
  const when = !watcher.text || !number(watcher.at) ? "" : minutes < 1 ? "JUST NOW" : minutes < 60 ? `${minutes} MIN AGO` : `${Math.round(minutes / 60)} H AGO`;
  const rota = (state.activity?.panels || []).find((panel) => panel.id === "crew")?.rota || "";
  text("console-comms-when", [rota.toUpperCase(), when].filter(Boolean).join("  ·  "), "");
  updateFaces(companion, watcher.text ? {text: watcher.text} : null);
  setSounds(companion.sounds);
  renderFaceState();
  // One click silences (or wakes) your companion's voice; offered once it's installed.
  const voice = byId("console-voice");
  voice.hidden = !companion.voice?.can;
  const speaking = Boolean(companion.voice?.on);
  if (voice.getAttribute("aria-pressed") !== String(speaking)) {
    voice.setAttribute("aria-pressed", String(speaking));
    voice.textContent = speaking ? "VOICE ON" : "VOICE OFF";
    voice.title = speaking ? "Silence your companion's voice" : "Let your companion speak aloud again";
  }
}

// What the face is doing, by the face and on the companion card.
function renderFaceState() {
  const state = faceState();
  // The jump's moment: the pulse races and the ship card's stars stream while the drive charges and jumps.
  const vitals = shipVitals();
  const moment = vitals.jumping ? "jump" : vitals.fsd_charging ? "charging" : vitals.danger ? "danger" : "";
  if ((document.documentElement.dataset.shipMoment || "") !== moment) document.documentElement.dataset.shipMoment = moment;
  for (const id of ["console-core-state", "console-comms-light"]) {
    const node = byId(id);
    if (!node) continue;
    if (node.dataset.state !== state) node.dataset.state = state;
    if (id !== "console-comms-light") text(id, FACE_STATE[state] || "ON WATCH");
  }
}

// The header folds to the slim bar it used to be, and stays that way.
function setConsoleHeader(slim) {
  document.documentElement.classList.toggle("console-slim", slim);
  const toggle = byId("console-header-toggle");
  toggle.setAttribute("aria-expanded", String(!slim));
  toggle.title = slim ? "Open the header: your companion and the console" : "Fold the header to a slim bar";
  toggle.innerHTML = slim ? 'EXPAND <i aria-hidden="true">▾</i>' : 'COLLAPSE <i aria-hidden="true">▴</i>';
  try { localStorage.setItem("voidcompass.deck.header", slim ? "slim" : "open"); } catch (_error) { /* private storage */ }
  updateFaces();
}

// The header switchboard: one switch per overlay (its Overlay Studio on/off)
// and ALL, the show/hide-all curtain, reachable from every page.
let overlayQuickFingerprint = "";
// The region you're in: from your coordinates (always known once the system
// is), else the exploration summary's, which only learns it on a jump.
function regionName(state) {
  const known = (value) => (value && !/^unknown$/i.test(String(value)) ? String(value) : "");
  return known(state?.tiles?.where?.region) || known(state?.intelligence?.region);
}

// Settings › Flight & exploration (5.8.3): the pads learnt at surface
// stations, and the file to share them.
function surfacePadsSettings(pads) {
  const count = (n, one, many) => `${numeric(n)} ${Number(n) === 1 ? one : many}`;
  const learnt = Number(pads.pads) ? `${count(pads.pads, "pad", "pads")} at ${count(pads.stations, "station", "stations")}; ${count(pads.designs, "station design", "station designs")}, ${numeric(pads.trusted)} trusted.`
    : "Nothing yet: each pad you land on at a planetary port, surface outpost or settlement is learnt.";
  return `<div class="setting-row" data-search="${settingSearchText("surface pads landing pads planetary port outpost settlement export share designs")}"><span class="setting-copy"><b>Learnt so far</b><small>${escapeHtml(learnt)}</small><small>Export them as a plain JSON file (stations by MarketID, and each design's pad layout in metres) to share with other commanders, or for other apps to use. Import theirs to pool them with yours: pads you've landed on keep your own landings. The Local API gives the same at GET /api/v1/pads.</small></span><span class="setting-control"><button type="button" data-ws-page="settings" data-ws-op="export_pads_picker"${Number(pads.pads) ? "" : " disabled"}>EXPORT PAD LAYOUTS</button><button type="button" data-ws-page="settings" data-ws-op="import_pads_picker">IMPORT PAD LAYOUTS</button></span></div>`;
}

function renderOverlaySwitchboard(studio = {}) {
  const host = byId("overlay-quick");
  if (!host) return;
  const overlays = Array.isArray(studio.overlays) ? studio.overlays : [];
  const allHidden = Boolean((studio.options || {}).all_hidden);
  const board = host.closest(".overlay-switchboard");
  board.hidden = !overlays.length;
  board.classList.toggle("all-hidden", allHidden);
  const all = byId("overlay-all-toggle");
  all.setAttribute("aria-pressed", String(allHidden));
  all.title = allHidden ? "Overlays are hidden: show them again" : "Hide every overlay for now (each keeps its own setting)";
  text("overlay-all-state", allHidden ? "HIDDEN" : "SHOWN");
  text("overlay-quick-count", `${overlays.filter((row) => row.enabled).length} / ${overlays.length} ON`);
  const fingerprint = JSON.stringify(overlays.map((row) => [row.id, row.short_label, row.label, Boolean(row.enabled)])) + groupChipsFingerprint(studio);
  if (fingerprint === overlayQuickFingerprint) return;
  overlayQuickFingerprint = fingerprint;
  host.replaceChildren(...groupChips(studio), ...overlays.map((row) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.overlayQuick = row.id;
    button.className = row.enabled ? "on" : "";
    button.setAttribute("aria-pressed", String(Boolean(row.enabled)));
    button.title = `${row.label}: ${row.enabled ? "on. Click to turn it off" : "off. Click to turn it on"}`;
    button.append(document.createElement("i"));
    const label = document.createElement("span");
    label.textContent = row.short_label || row.label;
    button.append(label);
    return button;
  }));
}

function renderAdaptive(state) {
  const adaptive = state.adaptive || {};
  // Activity awareness now stays automatic and quietly drives contextual
  // emphasis; the retired manual mode strip no longer consumes dashboard space.
  document.body.dataset.activity = adaptive.mode || "general";
}

function renderDecision(state) {
  const decision = state.decision || {};
  text("decision-doctrine", decision.doctrine_label || "BALANCED");
  document.querySelector(".decision-card")?.classList.toggle("warn", String(decision.severity || "").toUpperCase() === "WARN");
  text("decision-confidence", decision.confidence || "JOURNAL-BACKED");
  text("decision-title", decision.title || "HOLD FOR EXPLORATION TELEMETRY");
  text("decision-detail", decision.detail || "No unresolved journal-backed objective is currently known.");
  text("decision-context", state.flight?.system, "UNKNOWN SYSTEM");
  const tags = Array.isArray(decision.tags) ? decision.tags : [];
  const tagsFingerprint = tags.join("\u0000");
  if (tagsFingerprint !== decisionTagsFingerprint) {
    decisionTagsFingerprint = tagsFingerprint;
    byId("decision-tags").replaceChildren(...tags.map((value) => {
      const tag = document.createElement("span");
      tag.textContent = value;
      return tag;
    }));
  }
  const primary = decision.primary || {};
  text("decision-primary", primary.label || "OPEN SYSTEM SURVEY");
  byId("decision-primary").disabled = !primary.command;
}

function renderPreflight(state) {
  const preflight = state.preflight || {};
  const checks = Array.isArray(preflight.checks) ? preflight.checks : [];
  const attention = checks.filter((row) => ["warn", "fail"].includes(String(row.status || "").toLowerCase()));
  const visible = preflightExpanded ? checks : attention;
  const signal = byId("preflight-signal");
  signal.setAttribute("aria-label", `${checks.length} departure checks; ${attention.length} need attention`);
  const signalFingerprint = JSON.stringify(checks.map((row) => [row.id, row.label, row.status, row.value]));
  if (signalFingerprint !== preflightSignalFingerprint) {
    preflightSignalFingerprint = signalFingerprint;
    signal.replaceChildren(...checks.map((row) => {
      const light = document.createElement("i");
      light.className = String(row.status || "warn").toLowerCase();
      light.title = `${row.label || "Check"}: ${row.value || "—"}`;
      return light;
    }));
  }
  const badge = byId("preflight-status");
  text("preflight-status", preflight.status || "CHECK");
  if (badge) badge.dataset.state = String(preflight.status || "check").toLowerCase();
  text("preflight-summary", preflight.summary || "Checking departure systems.");
  const toggle = byId("preflight-toggle");
  toggle.disabled = checks.length === 0;
  toggle.setAttribute("aria-expanded", String(preflightExpanded));
  toggle.textContent = preflightExpanded ? "HIDE CHECKS" : `SHOW ALL ${checks.length} CHECKS`;
  const list = byId("preflight-checks");
  list.hidden = visible.length === 0;
  const fingerprint = JSON.stringify([preflightExpanded, visible.map((row) => [row.id, row.status, row.label, row.value, row.detail])]);
  if (fingerprint === preflightFingerprint) return;
  preflightFingerprint = fingerprint;
  list.replaceChildren(...visible.map((row) => {
    const node = document.createElement("div");
    node.className = `preflight-check ${String(row.status || "warn").toLowerCase()}`;
    const light = document.createElement("i");
    const copy = document.createElement("span");
    const label = document.createElement("small");
    const value = document.createElement("b");
    const detail = document.createElement("em");
    label.textContent = row.label || "CHECK";
    value.textContent = row.value || "—";
    detail.textContent = row.detail || "";
    copy.append(label, value, detail);
    node.append(light, copy);
    return node;
  }));
}

function renderFlightLog(state) {
  // Its own window (popped out), or the deck shrunk to it.
  const enabled = SOLO_PAGE === "focused-log" || (!SOLO_PAGE && Boolean(state.ui?.flight_log_mode));
  document.body.classList.toggle("flight-log-mode", enabled);
  byId("flight-log-shell")?.setAttribute("aria-hidden", String(!enabled));
  if (!enabled) return;
  const flight = state.flight || {};
  const session = state.session || {};
  const source = String(state.sources?.overall || "CACHED").toUpperCase();
  const sourceNode = byId("flightlog-source");
  sourceNode.dataset.source = ["LIVE", "RECENT", "CACHED"].includes(source) ? source.toLowerCase() : "cached";
  text("flightlog-source", sourceNode.dataset.source.toUpperCase());
  text("flightlog-commander", state.profile?.commander, "UNKNOWN");
  text("flightlog-ship", flight.ship, "—");
  text("flightlog-session-time", session.elapsed, "00:00:00");
  text("flightlog-system", flight.system, "NO SYSTEM DATA");
  text("flightlog-state", flight.context, "WAITING FOR LIVE JOURNAL");
  text("flightlog-directive", state.decision?.title, "AWAITING THE JOURNAL");
  text("flightlog-directive-detail", state.decision?.detail, "");
  renderFlightLogDirective(state);
  renderFlightLogStrip(state);
  const priorities = Array.isArray(state.priorities) ? state.priorities.slice(0, 3) : [];
  const priorityList = byId("flightlog-priorities");
  const priorityKey = JSON.stringify(priorities.map((row) => [row.title, row.detail, row.severity]));
  if (priorityList.dataset.renderKey !== priorityKey) {
    priorityList.dataset.renderKey = priorityKey;
    priorityList.innerHTML = priorities.map((row) => `<li${row.severity === "DANGER" ? ' class="danger"' : ""}><b>${escapeHtml(row.title || "To do")}</b>${row.detail ? `<span>${escapeHtml(row.detail)}</span>` : ""}</li>`).join("");
    priorityList.hidden = !priorities.length;
  }
  renderFlightLogEvents(state);
}

// What's under way, small: the survey, the route and the data aboard while
// exploring; otherwise the lead panel of what you're doing (mining, trade,
// docked, combat), with the route if one is plotted.
function renderFlightLogStrip(state) {
  const survey = state.survey || {}, route = state.route || {}, data = state.data || {};
  const activity = state.activity || {};
  const cell = (label, value, detail = "", extra = "") => `<div class="fl-cell"><small>${escapeHtml(label)}</small><b>${escapeHtml(value)}</b>${extra}${detail ? `<span>${escapeHtml(detail)}</span>` : ""}</div>`;
  const cells = [];
  const lead = (activity.panels || []).find((panel) => panel.blocks?.length && !["crew", "orders"].includes(panel.id));
  if (lead && activity.activity && activity.activity !== "exploring") {
    const hero = (lead.blocks || []).find((block) => block.type === "hero");
    const stats = ((lead.blocks || []).find((block) => block.type === "stats")?.items || []).slice(0, 3);
    cells.push(cell(`${lead.label || activity.label || ""}${lead.title ? ` · ${lead.title}` : ""}`,
      hero?.value || stats[0]?.value || "—", hero?.sub || "",
      stats.length ? `<em>${stats.map((item) => `${escapeHtml(item.label)} <i>${escapeHtml(item.value)}</i>`).join(" · ")}</em>` : ""));
  } else {
    const known = Boolean(survey.total_known);
    const work = survey.completion || {};
    const share = known ? Math.max(0, Math.min(100, number(survey.percent))) : 0;
    const left = `FSS ${known ? numeric(work.unknown_bodies) : "?"} · DSS ${numeric(Math.max(0, number(work.dss_targets) - number(work.dss_complete)))} · BIO ${numeric(Math.max(0, number(work.bio_total) - number(work.bio_complete)))}`;
    cells.push(cell(known && survey.complete ? "SURVEY · COMPLETE" : "SURVEY", `${numeric(survey.scanned)} / ${known ? numeric(survey.total) : "?"}`, left,
      `<i class="fl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(share)}"><em style="width:${share.toFixed(1)}%"></em></i>`));
  }
  if (route.next) cells.push(cell(`ROUTE · ${route.source || "PLOTTED"}`, route.next, [route.summary, route.final ? `to ${route.final}` : ""].filter(Boolean).join(" · ")));
  if (number(data.unsold_total)) cells.push(cell("DATA ABOARD", credits(data.unsold_total), data.unsold_bio ? `${credits(data.unsold_bio)} biology` : "cartography"));
  const session = state.session || {};
  if (number(session.jumps) || number(session.earned)) {
    const firsts = number(session.first_discoveries);
    cells.push(cell("THIS SESSION", `${numeric(session.jumps)} JUMPS · ${number(session.distance_ly).toLocaleString(undefined, {maximumFractionDigits: 1})} LY`,
      [number(session.earned) ? `earned ${credits(session.earned)}` : "", firsts ? `${numeric(firsts)} first${firsts === 1 ? "" : "s"}` : "",
        session.flown ? `${session.flown} flown` : ""].filter(Boolean).join(" · ")));
  }
  const markup = cells.join("");
  const strip = byId("flightlog-strip");
  if (strip.dataset.renderKey !== markup) {
    strip.dataset.renderKey = markup;
    strip.innerHTML = markup;
  }
}

// The Focused Log's directive: the same tags and action as the Mission
// Directive, a warning tone for fuel, and the Watcher's latest thought.
function renderFlightLogDirective(state) {
  const decision = state.decision || {};
  const panel = document.querySelector(".flightlog-directive");
  panel?.classList.toggle("warn", String(decision.severity || "").toUpperCase() === "WARN");
  const tags = Array.isArray(decision.tags) ? decision.tags : [];
  const host = byId("flightlog-directive-tags");
  const key = tags.join(" ");
  if (host.dataset.renderKey !== key) {
    host.dataset.renderKey = key;
    host.replaceChildren(...tags.map((value) => Object.assign(document.createElement("span"), {textContent: value})));
  }
  const primary = decision.primary || {};
  const button = byId("flightlog-directive-primary");
  button.hidden = !primary.command;
  button.textContent = primary.label || "OPEN";
  const watcher = state.watcher || {};
  const quote = byId("flightlog-watcher");
  quote.hidden = !watcher.text;
  if (watcher.text) {
    text("flightlog-watcher-text", watcher.text);
    text("flightlog-watcher-name", watcher.name, "THE WATCHER");
    const minutes = Math.max(0, Math.round((Date.now() / 1000 - number(watcher.at)) / 60));
    text("flightlog-watcher-when", !number(watcher.at) ? "" : minutes < 1 ? "JUST NOW" : minutes < 60 ? `${minutes} MIN AGO` : `${Math.round(minutes / 60)} H AGO`, "");
  }
}

function renderFlightLogEvents(state, resetScroll = false) {
  const recent = (Array.isArray(state.events) ? state.events : []).slice(0, 40);
  const query = flightLogSearch.trim().toLocaleLowerCase();
  const filtered = recent.filter((row) =>
    (flightLogFilter === "ALL" || eventGroup(row.tag, row.severity) === flightLogFilter)
    && (!query || `${row.time || ""} ${row.tag || ""} ${row.message || ""}`.toLocaleLowerCase().includes(query)));
  text("flightlog-event-count", `${filtered.length} SHOWN / ${recent.length} RECENT`);
  text("flightlog-event-limit", (state.events || []).length > 40
    ? `Showing the latest 40 of ${(state.events || []).length} curated events.`
    : "Recent curated events only · not a permanent flight archive.");
  for (const button of document.querySelectorAll("[data-flightlog-filter]")) {
    const active = button.dataset.flightlogFilter === flightLogFilter;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  const fingerprint = JSON.stringify([flightLogFilter, query, filtered.map((row) => [row.ts, row.time, row.tag, row.severity, row.message])]);
  if (fingerprint === flightLogEventsFingerprint) return;
  flightLogEventsFingerprint = fingerprint;
  const list = byId("flightlog-event-list");
  const scrollTop = list.scrollTop;
  const rows = filtered.map((row) => {
    const item = document.createElement("article");
    const severity = String(row.severity || "info").toLowerCase();
    item.className = `flightlog-event ${["info", "warn", "fail", "error"].includes(severity) ? severity : "info"}`;
    const timeNode = document.createElement("time");
    timeNode.textContent = row.time || "--:--:--";
    const tag = document.createElement("b");
    tag.textContent = row.tag || "INFO";
    const message = document.createElement("p");
    message.textContent = row.message || "";
    item.append(timeNode, tag, message);
    return item;
  });
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "flightlog-empty";
    empty.textContent = recent.length
      ? "No recent events match this filter. Change the category or search."
      : "Waiting for curated exploration events from the local journal.";
    rows.push(empty);
  }
  list.replaceChildren(...rows);
  list.scrollTop = resetScroll ? 0 : scrollTop;
}

function surveyPlanetKind(planetClass) {
  const label = String(planetClass || "").trim().toLowerCase();
  if (/earth[- ]?like/.test(label)) return "earthlike";
  if (/ammonia world/.test(label)) return "ammonia";
  if (/water world/.test(label)) return "water";
  if (/water giant|gas giant.*water/.test(label)) return "gas-water";
  if (/gas giant.*ammonia/.test(label)) return "gas-ammonia";
  if (/gas giant|helium rich giant/.test(label)) return "gas";
  if (/rocky ice/.test(label)) return "rocky-ice";
  if (/icy body/.test(label)) return "icy";
  if (/high metal content|metal rich/.test(label)) return "metal";
  if (/rocky body/.test(label)) return "rocky";
  return "unknown";
}

function renderSurveyBodies(survey, system) {
  const bodies = Array.isArray(survey.bodies) ? survey.bodies : [];
  const fingerprint = JSON.stringify([system, bodies]);
  if (fingerprint === surveyBodiesFingerprint) return;
  surveyBodiesFingerprint = fingerprint;
  const list = byId("survey-body-list");
  surveyBodyObserver?.disconnect();
  const previousSystem = list.dataset.system || "";
  const previousLatest = list.dataset.latest || "";
  const scrollTop = list.scrollTop;
  const latest = bodies.find((row) => row.latest_scan);
  const latestKey = latest ? String(latest.body_id ?? latest.name ?? "") : "";
  const ordered = latest ? [latest, ...bodies.filter((row) => row !== latest)] : bodies;
  text("survey-body-total", `${bodies.length} ${bodies.length === 1 ? "BODY RECORD" : "BODY RECORDS"}`);
  list.dataset.system = system;
  list.dataset.latest = latestKey;
  list.classList.toggle("empty", bodies.length === 0);
  if (!bodies.length) {
    surveyBodyObserver = null;
    list.textContent = survey.archive_loading ? "Recovering known-system body records…"
      : number(survey.scanned) ? "Scan progress retained; detailed body records are unavailable for this profile."
      : "Planets and moons appear here as their journal records arrive.";
    return;
  }
  list.replaceChildren(...ordered.map((body) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = ["survey-body-row", body.latest_scan ? "latest" : "", body.priority ? "priority" : "", body.archived ? "archived" : ""].filter(Boolean).join(" ");
    row.dataset.bodyId = String(body.body_id ?? "");
    const fullName = String(body.name || "UNKNOWN BODY");
    row.dataset.bodyName = fullName;
    row.setAttribute("aria-label", `Open ${fullName} in the Survey Board`);
    const name = system && fullName.toLowerCase().startsWith(`${system} `.toLowerCase())
      ? fullName.slice(system.length + 1) : fullName;
    const planetClass = String(body.planet_class || body.type || "");
    const ringCount = Math.max(0, number(body.ring_count));
    const kind = surveyPlanetKind(planetClass);
    row.title = [fullName, planetClass || "Class unconfirmed", body.detail || ""].filter(Boolean).join(" · ");
    const orb = document.createElement("span");
    orb.className = `bridge-planet-orb bridge-planet-${kind}${ringCount ? " has-rings" : ""}`;
    orb.setAttribute("aria-hidden", "true");
    for (const part of ["ring", "sphere", "glint"]) {
      const layer = document.createElement("i");
      layer.className = `bridge-planet-${part}`;
      orb.appendChild(layer);
    }
    const copy = document.createElement("span");
    copy.className = "survey-body-copy";
    const title = document.createElement("b");
    title.textContent = name;
    const detail = document.createElement("small");
    detail.textContent = `${body.archived ? "KNOWN ARCHIVE · " : ""}${planetClass || "CLASS UNCONFIRMED"}`;
    copy.append(title, detail);
    const flags = document.createElement("span");
    flags.className = "survey-body-flags";
    const status = [];
    if (body.latest_scan) status.push(["latest", "LATEST"]);
    if (number(body.bio_count)) status.push(["bio", `BIO ${number(body.bio_count)}`]);
    if (number(body.geo_count)) status.push(["geo", `GEO ${number(body.geo_count)}`]);
    if (body.terraformable) status.push(["terraformable", "TF"]);
    if (!status.length && body.mapped) status.push(["mapped", "MAPPED"]);
    if (!status.length && body.landable) status.push(["landable", "LANDABLE"]);
    if (!status.length && body.archived) status.push(["archive", "ARCHIVE"]);
    if (!status.length) status.push(["scan", planetClass ? "SCAN" : "SIGNAL"]);
    for (const [className, label] of status) {
      const badge = document.createElement("em");
      badge.className = className;
      badge.textContent = label;
      flags.appendChild(badge);
    }
    row.append(orb, copy, flags);
    return row;
  }));
  if ("IntersectionObserver" in window) {
    surveyBodyObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) entry.target.classList.toggle("in-view", entry.isIntersecting);
    }, {root: list, rootMargin: "10px"});
    for (const row of list.querySelectorAll(".survey-body-row")) surveyBodyObserver.observe(row);
  } else {
    for (const row of list.querySelectorAll(".survey-body-row")) row.classList.add("in-view");
  }
  list.scrollTop = previousSystem !== system || previousLatest !== latestKey ? 0 : scrollTop;
}

function renderSurvey(state) {
  const survey = state.survey || {};
  const intel = state.intelligence || {};
  const completion = number(survey.percent);
  const surveyCard = document.querySelector(".overview-modules .survey-card");
  surveyCard.dataset.surveyState = survey.complete ? "complete" : survey.total_known ? "active" : "awaiting";
  surveyCard.dataset.starClass = String(survey.star_class || "").trim().charAt(0).toUpperCase();
  const orbital = byId("survey-orbital");
  orbital.style.setProperty("--survey-angle", `${Math.max(0, Math.min(100, completion)) * 3.6}deg`);
  orbital.setAttribute("aria-valuetext", survey.total_known ? `${Math.round(completion)}% of bodies scanned` : "System body total unknown");
  if (survey.total_known) orbital.setAttribute("aria-valuenow", String(Math.round(completion)));
  else orbital.removeAttribute("aria-valuenow");
  text("survey-system", state.flight?.system, "NO SYSTEM DATA");
  text("survey-star", survey.star_class ? `STAR CLASS ${survey.star_class}` : "STAR CLASS —");
  text("survey-count", `${number(survey.scanned)} / ${survey.total_known ? number(survey.total) : "?"}`);
  text("survey-bio", `${number(survey.bio_signals)} SIGNALS`);
  text("survey-valuable", `${number(survey.valuable_count)} BODIES`);
  text("survey-region", intel.region, "UNKNOWN");
  text("survey-percent", survey.total_known ? `${Math.round(completion)}%` : "UNKNOWN");
  percentWidth("survey-progress", completion);
  renderSurveyBodies(survey, String(state.flight?.system || ""));
  const badge = byId("survey-badge");
  const badgeText = survey.complete ? "COMPLETE" : survey.undiscovered ? "NEW SYSTEM" : survey.total_known ? "IN PROGRESS" : "AWAITING";
  badge.textContent = badgeText;
  badge.style.color = survey.complete ? "var(--green)" : survey.undiscovered ? "var(--yellow)" : "var(--dim)";

  const rows = Array.isArray(survey.notables) ? survey.notables : [];
  const notable = byId("survey-notables");
  const shown = rows.slice(0, 4);
  const overflow = Math.max(0, number(survey.notable_total, rows.length) - shown.length);
  const overflowNode = byId("survey-overflow");
  overflowNode.hidden = overflow === 0;
  overflowNode.textContent = overflow ? `+${overflow} MORE PRIORITY ${overflow === 1 ? "BODY" : "BODIES"}` : "";
  if (!rows.length) {
    notable.className = "notable-list empty";
    notable.textContent = survey.total_known ? "No priority bodies or surface signals recorded yet." : "Awaiting scan telemetry.";
  } else {
    notable.className = "notable-list";
    notable.replaceChildren(...shown.map((item) => {
      const span = document.createElement("span");
      span.textContent = String(item);
      return span;
    }));
  }

  // Keep Explore's state current; it paints only its visible tab.
  if (currentPage !== "explore") renderExploreSystem(state, EXPLORE_WORKSPACE_UI);
}

function renderRoute(state) {
  const route = state.route || {};
  document.querySelector(".overview-modules .route-card")?.classList.toggle("has-route", Boolean(route.next));
  text("route-badge", route.mode === "none" ? "NO ROUTE" : route.mode === "game" ? "GAME ROUTE" : "WAYPOINT PLAN");
  text("route-source", route.source, "NAVIGATION");
  text("route-next", route.next, "NO ACTIVE ROUTE");
  text("route-final", route.final ? `FINAL // ${route.final}` : "Plot a route in Elite or on the Route page.");
  text("route-progress-label", route.text, "INACTIVE");
  text("route-distance", route.distance_text, "— LY");
  text("route-remaining", `${number(route.remaining)} ${number(route.remaining) === 1 ? "JUMP" : "JUMPS"} LEFT`);
  percentWidth("route-progress", route.percent);
  byId("copy-next").disabled = !route.next;
  // 5.8.3: the name itself copies it too.
  const nextName = byId("route-next");
  if (nextName) nextName.disabled = !route.next;
  const autoCopy = byId("auto-copy");
  if (autoCopy) {
    autoCopy.textContent = `AUTO-COPY NEXT WAYPOINT ON ARRIVAL · ${route.auto_copy ? "ON" : "OFF"}`;
    autoCopy.setAttribute("aria-pressed", String(Boolean(route.auto_copy)));
    autoCopy.dataset.enabled = String(!route.auto_copy);
    autoCopy.classList.toggle("on", Boolean(route.auto_copy));
  }
  // The tank against the stars ahead (the status strip's figures): only when it won't reach the next one to scoop.
  const ahead = state.tiles?.route;
  const fuel = state.tiles?.fuel || {};
  const tank = Number(fuel.own?.jumps ?? fuel.jumps);
  let warning = "";
  if (ahead && Number.isFinite(tank) && !state.flight?.docked) {
    const toScoop = Number(ahead.to_scoop);
    if (ahead.to_scoop === null || ahead.to_scoop === undefined) {
      if (tank < number(ahead.jumps)) warning = `NO STAR TO SCOOP AHEAD · FUEL FOR ≈${numeric(tank)} OF ${numeric(ahead.jumps)} JUMPS`;
    } else if (Number.isFinite(toScoop) && tank < toScoop) {
      warning = `NEXT STAR TO SCOOP IS ${numeric(toScoop)} JUMPS AWAY · FUEL FOR ≈${numeric(tank)}`;
    }
  }
  const fuelWarning = byId("route-fuel-warning");
  fuelWarning.hidden = !warning;
  text("route-fuel-warning", warning, "");
  const horizon = route.horizon || {};
  const rows = Array.isArray(horizon.jumps) ? horizon.jumps : [];
  const parent = byId("route-horizon");
  const horizonFingerprint = JSON.stringify({summary: horizon.summary || "", rows, more: horizon.more || 0});
  if (horizonFingerprint === routeHorizonFingerprint) return;
  routeHorizonFingerprint = horizonFingerprint;
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.textContent = horizon.summary || "No plotted jump horizon.";
    parent.replaceChildren(empty);
  } else {
    parent.replaceChildren(...rows.map((row) => {
      const item = document.createElement("div");
      item.className = `${row.hazard ? "hazard" : ""} ${row.region_crossing ? "crossing" : ""}`.trim();
      const index = document.createElement("i");
      index.textContent = row.index || "·";
      const system = document.createElement("span");
      system.textContent = row.system || "UNKNOWN SYSTEM";
      const detail = document.createElement("small");
      detail.textContent = `${row.distance_ly === null || row.distance_ly === undefined ? "—" : `${number(row.distance_ly).toFixed(1)} LY`} · ${row.star_class || "?"}`;
      const status = document.createElement("b");
      status.textContent = row.hazard || (row.scoopable === true ? "SCOOP" : row.scoopable === false ? "DRY" : "UNKNOWN");
      item.append(index, system, detail, status);
      item.title = row.region_crossing ? `Region crossing: ${row.region || "unknown"}` : row.region || "";
      return item;
    }));
    // The jumps after these: every stop is on the Route page.
    const more = number(horizon.more);
    if (more > 0) {
      const link = document.createElement("button");
      link.type = "button";
      link.className = "route-horizon-more";
      link.dataset.page = "route";
      link.title = "Every stop on the route, on the Route page";
      link.textContent = `+${more} MORE · ALL STOPS ›`;
      parent.append(link);
    }
  }
}

function formatCredits(value) {
  const credits = Math.max(0, number(value));
  if (credits >= 1e9) return `${(credits / 1e9).toFixed(1)}B CR`;
  if (credits >= 1e6) return `${(credits / 1e6).toFixed(1)}M CR`;
  if (credits >= 1e3) return `${Math.round(credits / 1e3)}K CR`;
  return `${Math.round(credits).toLocaleString()} CR`;
}

function renderMetrics(state) {
  const flight = state.flight || {};
  const session = state.session || {};
  const survey = state.survey || {};
  const data = state.data || {};
  const sources = state.sources || {};
  // Out in an SRV, its own tank (5.5.12): the ship's reads as empty there.
  const vehicleFuel = flight.vehicle_fuel;
  if (vehicleFuel) {
    const known = vehicleFuel.percent !== null && vehicleFuel.percent !== undefined;
    text("metric-fuel", known ? `${Math.round(number(vehicleFuel.percent))}%`
      : vehicleFuel.tonnes === null || vehicleFuel.tonnes === undefined ? "—" : `${number(vehicleFuel.tonnes).toFixed(2)} T`);
    text("metric-fuel-detail", `${vehicleFuel.name || "SRV"} TANK${known ? "" : " · SIZE BEING LEARNT"}`);
  } else {
    text("metric-fuel", flight.fuel_percent === null || flight.fuel_percent === undefined ? "—" : `${Math.round(number(flight.fuel_percent))}%`);
    text("metric-fuel-detail", flight.fuel_detail, "AWAITING LOADOUT");
  }
  text("metric-data", formatCredits(data.unsold_total));
  text("metric-data-detail", data.unsold_bio ? `${formatCredits(data.unsold_bio)} BIOLOGICAL` : "EXPLORATION LEDGER");
  const completion = survey.completion || {};
  const fss = Math.max(0, number(completion.unknown_bodies));
  const dss = Math.max(0, number(completion.dss_targets) - number(completion.dss_complete));
  const bio = Math.max(0, number(completion.bio_total) - number(completion.bio_complete));
  const outstanding = fss + dss + bio;
  const surveyKnown = Boolean(survey.total_known || number(survey.scanned));
  text("metric-work", !surveyKnown ? "AWAITING SURVEY" : outstanding ? `${outstanding} OPEN ${outstanding === 1 ? "TASK" : "TASKS"}` : survey.complete ? "CLEAR" : "FSS UNCONFIRMED");
  text("metric-work-detail", !surveyKnown ? "FSS / DSS / BIO UNKNOWN" : `FSS ${survey.total_known ? fss : "?"} · DSS ${dss} · BIO ${bio}`);
  text("metric-health", sources.overall, "CACHED");
  text("metric-health-detail", sources.detail, "WAITING FOR GAME");
  text("record-jumps", number(session.jumps));
  text("record-distance", `${number(session.distance_ly).toLocaleString(undefined, {maximumFractionDigits: 1})} LY`);
  text("record-systems", number(session.systems));
  text("record-bio", number(state.survey?.bio_complete));
}

// The ship you're flying: its illustration (ship-art/<symbol>/, a mask
// the theme fills, as the Shipyard's), make and ident, hull and hold.
let shipArtIndex = null;
let shipArtAsked = false;
function renderShipCard(state) {
  const flight = state.flight || {};
  if (!shipArtAsked && flight.ship_symbol) {
    shipArtAsked = true;
    // A missed index (the server still starting) is asked for again in a minute.
    fetch(apiUrl("/ship-art/index.json"), {cache: "no-cache"})
      .then((response) => (response.ok ? response.json() : response.arrayBuffer().then(() => null)))
      .catch(() => null)
      .then((index) => {
        shipArtIndex = index || {};
        if (!index) window.setTimeout(() => { shipArtAsked = false; }, 60000);
        renderShipCard(model);
      });
  }
  const symbol = String(flight.ship_symbol || "");
  const art = byId("ship-card-art");
  const known = Boolean(symbol && shipArtIndex && Object.hasOwn(shipArtIndex, symbol));
  art.hidden = !known;
  const url = known ? `url("${apiUrl(`/ship-art/${encodeURIComponent(symbol)}/illustration.webp`)}")` : "";
  if (art.style.getPropertyValue("--art") !== url) art.style.setProperty("--art", url);
  const where = flight.ship_state ? [flight.ship_state, flight.ship_state_label || "IN FLIGHT"]
    : flight.on_foot ? ["foot", "ON FOOT"] : flight.landed ? ["landed", "LANDED"] : flight.docked ? ["docked", "DOCKED"] : ["flight", "NORMAL SPACE"];
  const status = byId("ship-card-status");
  if (status.dataset.state !== where[0] || status.lastChild.textContent !== where[1]) {
    status.dataset.state = where[0];
    status.lastChild.textContent = where[1];
  }
  const switches = Array.isArray(flight.ship_switches) ? flight.ship_switches : [];
  const switchHost = byId("ship-card-switches");
  if (switchHost.dataset.renderKey !== switches.join("|")) {
    switchHost.dataset.renderKey = switches.join("|");
    switchHost.replaceChildren(...switches.map((label) => Object.assign(document.createElement("span"),
      {textContent: label, className: /OVERHEATING|LOW FUEL/.test(label) ? "warn" : ""})));
  }
  const shields = byId("ship-card-shields");
  text("ship-card-shields", flight.shields_up === true ? "UP" : flight.shields_up === false ? "DOWN" : "—");
  shields.closest("div").dataset.tone = flight.shields_up === false ? "danger" : flight.shields_up ? "good" : "";
  const pips = Array.isArray(flight.pips) && flight.pips.length === 3 ? flight.pips : null;
  const pipHost = byId("ship-card-pips");
  pipHost.hidden = !pips;
  if (pips) {
    ["sys", "eng", "wep"].forEach((key, index) => {
      const bar = pipHost.querySelector(`[data-pip="${key}"] em`);
      const width = `${Math.round(pips[index] * 100 / 8)}%`;
      if (bar.style.width !== width) bar.style.width = width;
    });
    pipHost.setAttribute("aria-label", `Power: systems ${pips[0] / 2}, engines ${pips[1] / 2}, weapons ${pips[2] / 2}`);
  }
  const named = flight.ship && flight.ship !== "SHIP" ? flight.ship : "";
  text("ship-card-name", String(named || flight.ship_type || "Your ship").toUpperCase());
  text("ship-card-type", [named ? flight.ship_type : "", flight.ship_ident].filter(Boolean).join("  ·  ") || "Awaiting the loadout");
  text("ship-card-badge", flight.ship_type ? String(flight.ship_type).toUpperCase() : "—");
  const hull = Number.isFinite(Number(flight.hull_percent)) && flight.hull_percent !== null ? Number(flight.hull_percent) : null;
  text("ship-card-hull", hull === null ? "—" : `${numeric(hull, hull % 1 ? 1 : 0)}%`);
  percentWidth("ship-card-hull-bar", hull ?? 0);
  byId("ship-card-hull").closest("div").dataset.tone = hull === null ? "" : hull < 40 ? "danger" : hull < 75 ? "warn" : "good";
  const capacity = number(flight.cargo_capacity_t);
  text("ship-card-cargo", capacity ? `${numeric(flight.cargo_t)} / ${numeric(capacity)} T` : "NO HOLD");
  percentWidth("ship-card-cargo-bar", capacity ? number(flight.cargo_t) * 100 / capacity : 0);
  text("ship-card-rebuy", Number(flight.rebuy) > 0 ? formatCredits(flight.rebuy) : "—");
}

// Law and standing where you are: from the journal's arrival, and Status.json's
// legal state. Shown where someone lives, or wherever you're wanted.
const LEGAL = {Clean: ["CLEAN", "good"], IllegalCargo: ["ILLEGAL CARGO", "warn"], Speeding: ["SPEEDING", "warn"], Wanted: ["WANTED", "danger"],
  Hostile: ["HOSTILE", "danger"], PassengerWanted: ["WANTED PASSENGER", "warn"], Warrant: ["WARRANT", "danger"], Allied: ["ALLIED", "good"],
  Thargoid: ["THARGOID SPACE", "danger"]};
function renderSystemStatus(state) {
  const status = state.system_status || {};
  const card = document.querySelector('[data-deck-module="status"]');
  const legal = LEGAL[status.legal] || (status.legal ? [String(status.legal).toUpperCase(), ""] : ["CLEAN", "good"]);
  const peopled = Boolean(status.population || status.controlling);
  card.hidden = !peopled && legal[1] !== "danger";
  const badge = byId("status-card-legal");
  text("status-card-legal", legal[0]);
  if (badge.dataset.tone !== legal[1]) badge.dataset.tone = legal[1];
  text("status-card-security", status.security || (peopled ? "—" : "NONE"));
  text("status-card-allegiance", status.allegiance || "INDEPENDENT");
  text("status-card-government", status.government || "—");
  const economy2 = state.system_facts?.economy2;
  text("status-card-economy", status.economy ? `${status.economy}${economy2 ? ` / ${economy2}` : ""}` : "—");
  text("status-card-faction", status.controlling || "No one");
  text("status-card-faction-state", status.controlling_state ? String(status.controlling_state).toUpperCase() : "", "");
  const rep = Number(status.reputation);
  const known = status.reputation !== null && status.reputation !== undefined && Number.isFinite(rep);
  const standing = !known ? "" : rep >= 90 ? "ALLIED" : rep >= 35 ? "FRIENDLY" : rep >= 4 ? "CORDIAL" : rep > -35 ? "NEUTRAL" : rep > -90 ? "UNFRIENDLY" : "HOSTILE";
  text("status-card-rep", known ? `YOUR STANDING · ${standing} (${numeric(rep, 0)})` : "", "");
  const bar = byId("status-card-rep-bar");
  bar.parentElement.hidden = !known;
  if (known) {
    bar.style.left = rep < 0 ? `${50 + rep / 2}%` : "50%";
    bar.style.width = `${Math.abs(rep) / 2}%`;
    bar.dataset.tone = rep < -35 ? "danger" : rep < 4 ? "" : "good";
  }
  const power = byId("status-card-power");
  power.hidden = !status.power;
  text("status-card-power", status.power ? `${status.power}${status.power_state ? ` · ${status.power_state}` : ""}` : "", "");
  const thargoid = byId("status-card-thargoid");
  thargoid.hidden = !status.thargoid;
  text("status-card-thargoid", status.thargoid ? `Thargoid war: ${status.thargoid}` : "", "");
}

// The system's facts: who lives here, the star you're at, every faction by influence, and the ships EDSM counted.
const bigCount = (value) => {
  const n = number(value);
  return n >= 1e9 ? `${numeric(n / 1e9, 2)} BN` : n >= 1e6 ? `${numeric(n / 1e6, 1)} M` : n >= 1e4 ? `${numeric(n / 1e3, 0)} K` : numeric(n);
};
const standingWord = (rep) => rep >= 90 ? "ALLIED" : rep >= 35 ? "FRIENDLY" : rep >= 4 ? "CORDIAL" : rep > -35 ? "NEUTRAL" : rep > -90 ? "UNFRIENDLY" : "HOSTILE";
const ships = (count) => `${numeric(count)} ${number(count) === 1 ? "SHIP" : "SHIPS"}`;
function renderSystemFacts(state) {
  const facts = state.system_facts || {};
  const card = document.querySelector('[data-deck-module="facts"]');
  if (!card) return;
  card.hidden = !facts.system;
  const factions = Array.isArray(facts.factions) ? facts.factions : [];
  const known = facts.population !== undefined && facts.population !== null;
  const peopled = number(facts.population) > 0;
  text("facts-card-badge", factions.length ? `${factions.length} ${factions.length === 1 ? "FACTION" : "FACTIONS"}` : !known ? "—" : peopled ? "INHABITED" : "UNINHABITED");
  text("facts-card-population", !known ? "—" : peopled ? bigCount(facts.population) : "NONE");
  const star = facts.star;
  text("facts-card-star", star ? `${star.label || star.class}${star.scoopable === true ? " · SCOOPABLE" : star.scoopable === false ? " · NO FUEL" : ""}` : "—");
  const starNode = byId("facts-card-star");
  const tone = star?.scoopable === true ? "good" : star?.scoopable === false ? "warn" : "";
  if ((starNode.dataset.tone || "") !== tone) starNode.dataset.tone = tone;
  const traffic = facts.traffic;
  text("facts-card-day", traffic ? ships(traffic.day) : "—");
  text("facts-card-week", traffic ? ships(traffic.week) : "—");
  byId("facts-card-week").title = traffic ? `${numeric(traffic.total)} since EDSM began counting` : "Asked of EDSM on arrival";
  const list = byId("facts-card-factions");
  const shown = factions.slice(0, 8);
  const key = JSON.stringify(shown);
  if (list.dataset.renderKey === key) return;
  list.dataset.renderKey = key;
  list.hidden = !shown.length;
  list.innerHTML = shown.map((row) => {
    const rep = Number(row.reputation);
    const hasRep = row.reputation !== null && row.reputation !== undefined && Number.isFinite(rep);
    const notes = [row.controls ? "CONTROLS" : "", row.squadron ? "YOUR SQUADRON'S" : "", ...(row.states || []),
      ...(row.pending || []).map((state) => `→ ${state}`), row.happiness].filter(Boolean);
    return `<li class="${row.controls ? "controls" : ""}">
      <span><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(notes.join(" · "))}</small></span>
      <em>${numeric(row.influence, 1)}%</em>
      <i class="facts-inf" aria-hidden="true"><b style="width:${Math.max(0, Math.min(100, number(row.influence)))}%"></b></i>
      ${hasRep ? `<b class="facts-rep" data-tone="${rep < -35 ? "danger" : rep < 4 ? "" : "good"}" title="Your standing: ${numeric(rep, 0)}">${standingWord(rep)}</b>` : ""}</li>`;
  }).join("");
}

// What other commanders reported to Canonn here, a line a body; the life found, counted.
const SITE_KIND = {guardian: "GUARDIAN", thargoid: "THARGOID", geology: "GEOLOGY", cloud: "CLOUD", anomaly: "ANOMALY", tourist: "TOURIST", other: "REPORTED"};
function renderSites(state) {
  const sites = state.sites || {};
  const card = document.querySelector('[data-deck-module="sites"]');
  if (!card) return;
  const groups = Array.isArray(sites.groups) ? sites.groups : [];
  const bio = sites.bio || {};
  card.hidden = sites.status !== "ready";
  const count = groups.reduce((sum, group) => sum + (group.sites || []).length, 0);
  text("sites-card-count", count ? `${count} ${count === 1 ? "SITE" : "SITES"}` : bio.species ? "LIFE" : "—");
  const shown = groups.slice(0, 8);
  const fresh = shown.some((group) => (group.sites || []).some((site) => site.new));
  text("sites-card-note", `${groups.length > shown.length ? `+${groups.length - shown.length} more · ` : ""}As commanders reported them to Canonn.${fresh ? " NEW: not in your Codex yet." : ""}`);
  const list = byId("sites-card-list");
  const key = JSON.stringify([shown, bio]);
  if (list.dataset.renderKey === key) return;
  list.dataset.renderKey = key;
  list.innerHTML = shown.map((group) => `<li data-kind="${escapeHtml(group.kind)}">
      <b class="sites-kind">${SITE_KIND[group.kind] || "REPORTED"}</b>
      <span><strong>${group.body ? escapeHtml(group.body) : "IN SPACE"}</strong><small>${(group.sites || []).map((site) => `${escapeHtml(site.name)}${site.new ? " <em>NEW</em>" : ""}`).join(" · ")}</small></span></li>`).join("")
    + (number(bio.species) ? `<li data-kind="biology"><b class="sites-kind">LIFE</b>
      <span><strong>${numeric(bio.species)} SPECIES</strong><small>${escapeHtml((bio.bodies || []).join(" · "))}</small></span></li>` : "");
}

// The ports here (EDSM, through Jump Info's ask): nearest first, by kind.
let portFilter = "all";
const portKind = (type) => {
  const kind = String(type || "").toLowerCase();
  return kind.includes("carrier") ? "carrier" : kind.includes("mega") ? "megaship"
    : /planetary|settlement|odyssey|surface/.test(kind) ? "surface" : "orbital";
};
const portPad = (type) => {
  const kind = String(type || "").toLowerCase();
  return kind.includes("outpost") && !kind.includes("planetary") ? "M" : /settlement|odyssey/.test(kind) ? "?" : "L";
};
function renderPorts(state) {
  const ports = state.ports || {};
  const stations = Array.isArray(ports.stations) ? ports.stations : [];
  const card = document.querySelector('[data-deck-module="ports"]');
  card.hidden = ports.status !== "ready" && ports.status !== "loading";
  const shown = stations.filter((row) => portFilter === "all" || portKind(row.type) === portFilter);
  text("ports-card-count", ports.status === "loading" ? "ASKING EDSM" : `${stations.length} ${stations.length === 1 ? "PORT" : "PORTS"}`);
  card.querySelectorAll("[data-port-filter]").forEach((button) => {
    const pressed = String(button.dataset.portFilter === portFilter);
    if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
    button.hidden = button.dataset.portFilter !== "all" && !stations.some((row) => portKind(row.type) === button.dataset.portFilter);
  });
  const list = byId("ports-card-list");
  const key = JSON.stringify([portFilter, shown.slice(0, 8).map((row) => [row.name, row.distance_ls, row.here, row.services])]);
  if (list.dataset.renderKey !== key) {
    list.dataset.renderKey = key;
    list.innerHTML = shown.slice(0, 8).map((row) => `<li class="${row.here ? "here" : ""}" data-kind="${portKind(row.type)}">
      <b class="ports-pad" title="Largest pad">${portPad(row.type)}</b>
      <span><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.here ? "DOCKED HERE · " : "")}${escapeHtml(row.type || "Station")}${row.services?.length ? ` · ${escapeHtml(row.services.join(", "))}` : ""}</small></span>
      <em>${row.distance_ls === null || row.distance_ls === undefined ? "—" : `${numeric(row.distance_ls, row.distance_ls < 100 ? 1 : 0)} Ls`}</em></li>`).join("")
      || `<li class="empty"><span><small>${ports.status === "loading" ? "Asking EDSM for this system's ports…" : "No ports of that kind here."}</small></span></li>`;
  }
  text("ports-card-note", shown.length > 8 ? `+${shown.length - 8} more · as EDSM lists them` : "As EDSM lists them.");
}

function renderSessionPulse(state) {
  const session = state.session || {};
  text("pulse-jumps", numeric(session.jumps));
  text("pulse-distance", `${numeric(session.distance_ly, 1)} LY`);
  text("pulse-surveys", `${numeric(session.fss_surveys)} / ${numeric(session.dss_maps)}`);
  text("pulse-discoveries", `${numeric(session.bio_analyses)} / ${numeric(session.codex)}`);
  text("pulse-flown", session.flown || session.elapsed || "—");
  text("pulse-earned", formatCredits(session.earned));
  text("pulse-firsts", numeric(session.first_discoveries));
  text("pulse-rare", numeric(session.rare_worlds));
  text("session-pulse-summary", session.summary || "The current exploration session is waiting for journal activity.");
  const rows = Array.isArray(session.highlights) ? session.highlights : [];
  const highlightsFingerprint = JSON.stringify(rows.slice(0, 3));
  if (highlightsFingerprint !== sessionHighlightsFingerprint) {
    sessionHighlightsFingerprint = highlightsFingerprint;
    byId("session-highlights").replaceChildren(...rows.slice(0, 3).map((row) => {
      const item = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = row.title || row.kind || "SESSION EVENT";
      const detail = document.createElement("span");
      detail.textContent = row.detail || row.kind || "Journal highlight";
      item.append(title, detail);
      return item;
    }));
  }
  text("session-pulse-badge", number(session.jumps) || number(session.fss_surveys) ? "LIVE SESSION" : "STANDING BY");
}

function renderCodexHunt(state) {
  const hunt = state.codex_hunt || {};
  text("codex-region", hunt.region || "UNKNOWN REGION");
  text("codex-coverage", `${Math.round(number(hunt.personal_coverage_percent))}%`);
  text("codex-coverage-detail", `${numeric(hunt.personal_entries_here)} OF ${numeric(hunt.personal_entries_total)} PERSONAL ENTRIES`);
  percentWidth("codex-coverage-bar", hunt.personal_coverage_percent);
  text("codex-note", hunt.availability_note || "Personal coverage comparison; local availability is not inferred.");
  const rows = Array.isArray(hunt.candidates) ? hunt.candidates : [];
  const candidatesFingerprint = JSON.stringify({rows: rows.slice(0, 3), total: hunt.personal_entries_total || 0});
  if (candidatesFingerprint !== codexCandidatesFingerprint) {
    codexCandidatesFingerprint = candidatesFingerprint;
    const candidateNodes = rows.slice(0, 3).map((row) => {
    const item = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = row.name || "CODEX ENTRY";
    const category = document.createElement("span");
    category.textContent = row.category || "UNCLASSIFIED";
    item.append(name, category);
    return item;
    });
    if (!candidateNodes.length) {
      const empty = document.createElement("p");
      empty.className = "codex-empty";
      empty.textContent = hunt.personal_entries_total ? "No personal cross-region gaps are visible in the retained Codex ledger." : "Codex discoveries will build this personal regional comparison.";
      candidateNodes.push(empty);
    }
    byId("codex-candidates").replaceChildren(...candidateNodes);
  }
  byId("codex-add-objective").disabled = !hunt.active_expedition_id || !hunt.target_category;
  byId("codex-add-objective").title = hunt.active_expedition_id ? `Add ${hunt.target_category || "Codex"} to ${hunt.active_expedition_name || "the active expedition"}` : "Start or resume an expedition first";
}

// The Dashboard's three lanes: each panel in its lane, in its order. A
// panel is only moved when its place changes, so the feed keeps its scroll.
const DECK_DEFAULT_ORDER = ["flight", "system", "status", "facts", "ports", "sites", "activity", "route", "session", "priorities", "codex", "feed"];
// Ports sit under Law and standing: the system's own side of things, together (its facts and sites with them).
const DECK_DEFAULT_LANES = {flight: "main", system: "main", route: "main", feed: "main", session: "left", priorities: "left",
  status: "side", facts: "side", ports: "side", sites: "side", activity: "side", codex: "side"};
const DECK_LANES = ["left", "main", "side"];
const deckLane = (lanes, id) => (DECK_LANES.includes(lanes[id]) ? lanes[id] : "main");
const DECK_FIXED = ["system"];

// The deck sends a whole order; one saved before a panel existed gets it in its usual place.
function deckNormalised(layout) {
  const order = [...new Set((Array.isArray(layout.module_order) ? layout.module_order : []).filter((id) => DECK_DEFAULT_ORDER.includes(id)))];
  DECK_DEFAULT_ORDER.forEach((id, index) => {
    if (order.includes(id)) return;
    const before = DECK_DEFAULT_ORDER.slice(0, index).filter((other) => order.includes(other));
    order.splice(before.length ? order.indexOf(before[before.length - 1]) + 1 : 0, 0, id);
  });
  return {order, hidden: Array.isArray(layout.hidden_modules) ? [...layout.hidden_modules] : [],
    lanes: {...DECK_DEFAULT_LANES, ...(layout.module_lanes || {})}};
}

function renderDeckLayout(state) {
  const layout = state.dashboard_layout || {};
  const normal = deckNormalised(layout);
  const order = normal.order;
  const hidden = new Set(normal.hidden);
  const lanes = normal.lanes;
  const host = byId("overview-modules");
  if (host) {
    for (const lane of DECK_LANES) {
      const target = host.querySelector(`[data-lane="${lane}"]`);
      if (!target) continue;
      const wanted = order.filter((id) => deckLane(lanes, id) === lane)
        .map((id) => host.querySelector(`[data-deck-module="${CSS.escape(id)}"]`)).filter(Boolean);
      const current = [...target.children];
      if (wanted.length !== current.length || wanted.some((node, index) => node !== current[index])) target.append(...wanted);
    }
    host.querySelectorAll("[data-deck-module]").forEach((node) => node.classList.toggle("deck-hidden", hidden.has(node.dataset.deckModule)));
  }

  const panel = byId("deck-customiser");
  if (!panel.hidden && deckLayoutDraft) return;
  deckLayoutDraft = {order: [...order], hidden: [...hidden], lanes: {...lanes}};
  const fingerprint = JSON.stringify({available: layout.available_modules || [], order, hidden: [...hidden], lanes, doctrines: layout.doctrines || [], doctrine: layout.doctrine});
  if (fingerprint === deckLayoutFingerprint) return;
  deckLayoutFingerprint = fingerprint;
  const doctrine = byId("exploration-doctrine");
  doctrine.replaceChildren(...(layout.doctrines || []).map((row) => {
    const option = document.createElement("option");
    option.value = row.id;
    option.textContent = row.label;
    return option;
  }));
  doctrine.value = layout.doctrine || "balanced";
  deckAvailable = layout.available_modules || [];
  renderDeckModuleControls(deckAvailable);
}

let deckAvailable = [];

// One row a panel: shown or not, which lane, and up or down within it.
function renderDeckModuleControls(available = []) {
  if (!deckLayoutDraft) return;
  const info = Object.fromEntries(available.map((row) => [row.id, row]));
  const rows = (lane) => deckLayoutDraft.order.filter((id) => deckLane(deckLayoutDraft.lanes, id) === lane);
  const row = (id, lane, index, count) => {
    const fixed = Boolean(info[id]?.fixed) || DECK_FIXED.includes(id);
    const shown = fixed || !deckLayoutDraft.hidden.includes(id);
    return `<div class="deck-module-row${shown ? "" : " off"}" data-module-id="${escapeHtml(id)}">
      <input type="checkbox" data-deck-visible="${escapeHtml(id)}"${shown ? " checked" : ""}${fixed ? " disabled title=\"Always shown\"" : ""}>
      <label>${escapeHtml(info[id]?.label || id)}</label>
      <button type="button" data-deck-move="${escapeHtml(id)}" data-step="-1"${index === 0 ? " disabled" : ""} aria-label="Up">▲</button>
      <button type="button" data-deck-move="${escapeHtml(id)}" data-step="1"${index === count - 1 ? " disabled" : ""} aria-label="Down">▼</button>
      <button type="button" data-deck-lane="${escapeHtml(id)}" data-step="-1"${lane === "left" ? " disabled" : ""} title="Move a lane to the left" aria-label="Move left">◀</button>
      <button type="button" data-deck-lane="${escapeHtml(id)}" data-step="1"${lane === "side" ? " disabled" : ""} title="Move a lane to the right" aria-label="Move right">▶</button></div>`;
  };
  const column = (lane, title) => {
    const ids = rows(lane);
    return `<div class="deck-lane-controls"><small>${title}</small>${ids.map((id, index) => row(id, lane, index, ids.length)).join("") || "<p>Nothing here.</p>"}</div>`;
  };
  byId("deck-module-controls").innerHTML = column("left", "LEFT · A NARROW LANE") + column("main", "MIDDLE · THE WIDE LANE") + column("side", "RIGHT · THE NARROW LANE");
}

function moveDeckModule(id, step) {
  const lane = deckLane(deckLayoutDraft.lanes, id);
  const same = deckLayoutDraft.order.filter((other) => deckLane(deckLayoutDraft.lanes, other) === lane);
  const at = same.indexOf(id), swap = same[at + step];
  if (swap === undefined) return;
  const order = deckLayoutDraft.order;
  const a = order.indexOf(id), b = order.indexOf(swap);
  [order[a], order[b]] = [order[b], order[a]];
}

function renderPriorities(state) {
  const priorities = Array.isArray(state.priorities) && state.priorities.length ? state.priorities.slice(0, 4) : [{title: "No urgent objective", detail: "Continue surveying or follow the current route."}];
  const list = byId("priority-list");
  list.replaceChildren(...priorities.map((row, index) => {
    const item = document.createElement("div");
    const rank = document.createElement("b");
    rank.textContent = String(index + 1).padStart(2, "0");
    const copy = document.createElement("p");
    const title = document.createElement("strong");
    title.textContent = row.title || "Exploration task";
    const detail = document.createElement("span");
    detail.textContent = row.detail || "Journal-backed field objective.";
    copy.append(title, detail);
    item.append(rank, copy);
    if (row.severity) item.dataset.severity = String(row.severity).toLowerCase();
    return item;
  }));
  text("priority-badge", priorities.some((row) => row.severity === "DANGER") ? "DANGER" : priorities.some((row) => row.severity === "WARN") ? "ATTENTION" : "NOMINAL");
}

function eventGroup(tag, severity) {
  const key = String(tag || "INFO").toUpperCase();
  if (["SCAN", "DSS", "BIO", "MILESTONE", "VALUABLE"].includes(key)) return "DISCOVERY";
  if (["JUMP", "ROUTE", "SYSTEM", "NAV"].includes(key)) return "NAVIGATION";
  if (["ALERT", "WARN", "FAIL"].includes(key) || ["WARN", "FAIL", "ERROR"].includes(String(severity || "").toUpperCase())) return "ALERTS";
  return "OPERATIONS";
}

function createEventRow(row) {
  const item = document.createElement("div");
  const group = eventGroup(row.tag, row.severity);
  item.className = `event-row ${String(row.severity || "").toLowerCase()} ${group.toLowerCase()}`;
  const timeNode = document.createElement("time");
  timeNode.textContent = row.time || "--:--:--";
  const tag = document.createElement("b");
  tag.textContent = row.tag || "INFO";
  const message = document.createElement("p");
  message.textContent = row.message || "";
  item.append(timeNode, tag, message);
  return item;
}

function renderEvents(state) {
  const all = Array.isArray(state.events) ? state.events : [];
  const filtered = feedFilter === "ALL" ? all : all.filter((row) => eventGroup(row.tag, row.severity) === feedFilter);
  const fingerprint = `${feedFilter}:${filtered.map((row) => `${row.ts}:${row.tag}:${row.message}`).join("|")}`;
  if (fingerprint !== feedFingerprint) {
    feedFingerprint = fingerprint;
    byId("event-feed").replaceChildren(...filtered.slice(0, 45).map(createEventRow));
  }
  const record = byId("record-feed");
  const recordKey = JSON.stringify(all.slice(0, 80));
  if (record.dataset.renderKey !== recordKey) {
    record.dataset.renderKey = recordKey;
    record.replaceChildren(...all.slice(0, 80).map(createEventRow));
  }
}

function galnetArticles(state = model) {
  return Array.isArray(state.galnet?.articles) ? state.galnet.articles : [];
}

function galnetTimestamp(value, fallback = "UNKNOWN") {
  if (!value) return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value).toUpperCase();
  return `${parsed.toLocaleString(undefined, {
    timeZone: "UTC", day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).toUpperCase()} UTC`;
}

function renderGalnetReader(state = model) {
  const articles = galnetArticles(state);
  if (!articles.some((row) => row.id === galnetSelectedId)) {
    galnetSelectedId = articles[Math.min(galnetTickerIndex, Math.max(0, articles.length - 1))]?.id || "";
  }
  const selected = articles.find((row) => row.id === galnetSelectedId) || articles[0];
  const selectedIndex = articles.findIndex((row) => row.id === selected?.id);
  const selectedOrdinal = selectedIndex >= 0 ? selectedIndex + 1 : 0;
  const archive = byId("galnet-headlines");
  const archiveKey = `${galnetSelectedId}:${articles.map((row) => `${row.id}:${row.stamp}:${row.title}`).join("|")}`;
  if (archive.dataset.renderKey !== archiveKey) {
    archive.dataset.renderKey = archiveKey;
    archive.replaceChildren(...articles.map((row, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `galnet-headline-row${row.id === selected?.id ? " active" : ""}`;
      button.dataset.galnetSelect = row.id || "";
      if (row.id === selected?.id) button.setAttribute("aria-current", "true");
      const indexNode = document.createElement("span");
      indexNode.className = "galnet-headline-index";
      indexNode.textContent = String(index + 1).padStart(2, "0");
      const copy = document.createElement("span");
      copy.className = "galnet-headline-copy";
      const stamp = document.createElement("small"); stamp.textContent = row.stamp || "GALNET";
      const title = document.createElement("strong"); title.textContent = row.title || "UNTITLED DISPATCH";
      copy.append(stamp, title);
      const chevron = document.createElement("i");
      chevron.className = "galnet-headline-chevron";
      chevron.setAttribute("aria-hidden", "true");
      button.append(indexNode, copy, chevron);
      return button;
    }));
  }
  const feed = state.galnet || {};
  const relayState = feed.busy ? "refreshing" : String(feed.status || "waiting").toLowerCase();
  byId("galnet-reader-shell").dataset.relayState = relayState;
  text("galnet-reader-status", feed.detail || "Galnet relay");
  text("galnet-reader-count", String(articles.length).padStart(2, "0"));
  text("galnet-archive-count", `${String(articles.length).padStart(2, "0")} RECORDS`);
  text("galnet-reader-updated", galnetTimestamp(feed.updated_at, "NOT SYNCED"));
  text("galnet-reader-source", feed.source || "FRONTIER GALNET");
  text("galnet-article-stamp", selected?.stamp || "NO DISPATCH SELECTED");
  text("galnet-article-title", selected?.title || "GALNET RELAY");
  text("galnet-article-number", `DISPATCH ${String(selectedOrdinal).padStart(2, "0")}`);
  text("galnet-article-published", galnetTimestamp(selected?.published, selected?.stamp || "UNKNOWN"));
  text("galnet-article-integrity", relayState === "live" ? "VERIFIED LIVE" : relayState === "cached" ? "CACHED COPY" : relayState === "refreshing" ? "RECEIVING" : relayState === "error" ? "SIGNAL ERROR" : "LOCAL COPY");
  text("galnet-article-position", `${String(selectedOrdinal).padStart(2, "0")} // ${String(articles.length).padStart(2, "0")}`);
  text("galnet-reader-link", relayState === "live" ? "RELAY LINK ESTABLISHED" : relayState === "cached" ? "LOCAL ARCHIVE LINK" : relayState === "refreshing" ? "RECEIVING TRANSMISSIONS" : relayState === "error" ? "RELAY LINK DEGRADED" : "RELAY STANDING BY");
  const articleBody = byId("galnet-article-body");
  const articleChanged = articleBody.dataset.articleId !== (selected?.id || "");
  if (articleChanged) {
    articleBody.dataset.articleId = selected?.id || "";
    text("galnet-article-body", selected?.body || "No Galnet dispatch is available yet.");
    articleBody.scrollTop = 0;
  }
  byId("galnet-previous").disabled = selectedIndex <= 0;
  byId("galnet-next").disabled = selectedIndex < 0 || selectedIndex >= articles.length - 1;
}

function renderGalnet(state, force = false) {
  const feed = state.galnet || {};
  const articles = galnetArticles(state);
  const fingerprint = JSON.stringify({status: feed.status, busy: feed.busy, articles: articles.map((row) => [row.id, row.title, row.stamp])});
  if (fingerprint !== galnetFingerprint) {
    galnetFingerprint = fingerprint;
    const retainedIndex = articles.findIndex((row) => row.id === galnetTickerId);
    galnetTickerIndex = retainedIndex >= 0 ? retainedIndex : 0;
  }
  if (galnetTickerIndex >= articles.length) galnetTickerIndex = 0;
  const row = articles[galnetTickerIndex];
  galnetTickerId = row?.id || "";
  const status = feed.busy ? "refreshing" : (feed.status || "waiting");
  const renderKey = `${fingerprint}:${galnetTickerIndex}`;
  if (force || renderKey !== galnetRenderKey) {
    galnetRenderKey = renderKey;
    text("footer-galnet-title", row?.title || "AWAITING DISPATCHES");
  }
  const ticker = byId("status-galnet");
  const enabled = feed.enabled !== false;
  ticker.hidden = !enabled;
  if (!enabled && !byId("galnet-reader").hidden) byId("galnet-reader").hidden = true;
  ticker.className = `status-galnet ${status}`;
  ticker.title = row ? `${row.stamp || "GALNET"} · ${row.title || ""}` : (feed.detail || "Galnet relay");
  text("footer-galnet-state", status === "refreshing" ? "RX" : (articles.length ? `${galnetTickerIndex + 1}/${articles.length}` : status.toUpperCase()));
  configureGalnetRotation(feed, articles);
  if (enabled && !byId("galnet-reader").hidden) renderGalnetReader(state);
}

function configureGalnetRotation(feed, articles) {
  const enabled = feed.enabled !== false && feed.auto_rotate !== false && articles.length > 1;
  const seconds = Math.max(4, Math.min(60, Math.round(number(feed.rotation_seconds, 7))));
  const key = `${enabled}:${seconds}:${articles.length}`;
  if (key === galnetRotationSettingsKey) return;
  galnetRotationSettingsKey = key;
  if (galnetRotationTimer) window.clearTimeout(galnetRotationTimer);
  galnetRotationTimer = 0;
  if (!enabled) return;
  const rotate = () => {
    if (!document.hidden && byId("galnet-reader").hidden) {
      const current = galnetArticles();
      if (current.length > 1) {
        galnetTickerIndex = (galnetTickerIndex + 1) % current.length;
        renderGalnet(model, true);
      }
    }
    galnetRotationTimer = window.setTimeout(rotate, seconds * 1000);
  };
  galnetRotationTimer = window.setTimeout(rotate, seconds * 1000);
}

function setFactList(id, rows) {
  const parent = byId(id);
  if (!parent) return;
  parent.replaceChildren(...rows.map(([label, value]) => {
    const row = document.createElement("div");
    const left = document.createElement("span");
    left.textContent = label;
    const right = document.createElement("b");
    right.textContent = value;
    row.append(left, right);
    return row;
  }));
}

function renderIntelligence(state) {
  const survey = state.survey || {};
  const intel = state.intelligence || {};
  const data = state.data || {};
  // Explore's readouts: the data aboard, cartography and exobiology apart
  // (what each sells for), and the region. Biology and geology progress sit
  // in the Explore survey band.
  text("intel-carto", formatCredits(data.unsold_exploration));
  text("intel-bio", formatCredits(data.unsold_bio));
  const samples = number(data.unsold_bio_samples);
  text("intel-bio-label", samples ? `EXOBIOLOGY · ${samples} SAMPLE${samples === 1 ? "" : "S"}` : "EXOBIOLOGY");
  const bioReadout = document.getElementById("intel-bio");
  if (bioReadout) {
    bioReadout.title = number(data.unsold_bio_bonus)
      ? `Unsold exobiology: ${formatCredits(data.unsold_bio)}, including ${formatCredits(data.unsold_bio_bonus)} first-footfall bonus (5x)`
      : `Unsold exobiology: ${formatCredits(data.unsold_bio)}`;
  }
  text("explore-region", intel.region, "UNKNOWN");
  setFactList("record-facts", [
    ["Current system", state.flight?.system || "UNKNOWN"],
    ["Survey completion", survey.total_known ? `${Math.round(number(survey.percent))}%` : "UNKNOWN"],
    ["Valuable bodies", String(number(survey.valuable_count))],
    ["Unsold exploration", formatCredits(data.unsold_exploration)],
    ["Unsold biology", formatCredits(data.unsold_bio)],
    ["Galactic region", regionName(state) || "UNKNOWN"],
  ]);
  text("footer-region", `REGION ${(regionName(state) || "UNKNOWN").toUpperCase()}`);
}

function renderExpedition(state) {
  const expedition = state.expedition || {};
  const active = Boolean(expedition.active);
  text("expedition-badge", active ? String(expedition.status || "ACTIVE").toUpperCase() : "NO MISSION");
  text("expedition-name", active ? expedition.name : "NO ACTIVE EXPEDITION");
  text("expedition-detail", active ? expedition.detail : "Plan one on the Expeditions page.");
  const total = number(expedition.total);
  const complete = number(expedition.complete);
  percentWidth("expedition-progress", total ? (complete / total) * 100 : 0);
  text("expedition-progress-label", `${complete} / ${total}`);
  // Explore & Survey's link to it shows only while one is on (5.6.1).
  const banner = byId("explore-expedition");
  if (banner) banner.hidden = !active;
}

function renderSources(state) {
  const sources = state.sources || {};
  const mapping = [["journal", "journal-state"], ["status", "status-state"], ["navigation", "nav-state"]];
  for (const [key, id] of mapping) text(id, String(sources[key] || "cached").toUpperCase());
  for (const key of ["journal", "status", "nav"]) {
    const sourceKey = key === "nav" ? "navigation" : key;
    byId(`${key}-light`)?.classList.toggle("live", sources[sourceKey] === "live");
  }
  text("ui-state", sources.ui === "warn" ? "RECOVERED" : "LIVE");
  // EDSM and Inara (5.5.4).
  for (const key of ["edsm", "inara"]) {
    const row = (sources.services || {})[key] || {};
    text(`${key}-state`, row.label || "OFF");
    const light = byId(`${key}-light`);
    light?.classList.toggle("live", row.state === "live");
    light?.classList.toggle("warn", row.state === "warn");
    light?.classList.toggle("recent", row.state === "recent");
    light?.classList.toggle("off", !row.state || row.state === "off");
  }
  byId("ui-light")?.classList.toggle("live", sources.ui !== "warn");
  byId("ui-light")?.classList.toggle("warn", sources.ui === "warn");
  const heartbeat = sources.heartbeat || {};
  const uiHeartbeat = byId("ui-heartbeat");
  const pulseId = String(heartbeat.pulse_id ?? "");
  if (pulseId && uiHeartbeat?.dataset.pulse !== pulseId) {
    uiHeartbeat.dataset.pulse = pulseId;
    uiHeartbeat.classList.remove("beat");
    void uiHeartbeat.offsetWidth;
    uiHeartbeat.classList.add("beat");
    uiHeartbeat.title = `${heartbeat.activity || "TELEMETRY"} · ${heartbeat.state || "FLIGHT"}`;
  }
}

function renderAtlas(state) {
  const atlas = state.atlas || {};
  const frame = byId("atlas-frame");
  const shell = byId("atlas-frame-shell");
  if (!frame || !shell) return;
  // The WebGL atlas is deliberately lazy. Loading it behind the boot curtain
  // or an inactive page competes with the command-deck handoff for GPU time.
  if (currentPage !== "map" || state.boot?.active) return;
  const url = typeof atlas.url === "string" ? atlas.url : "";
  if (url && frame.dataset.url !== url) {
    shell.classList.remove("ready");
    frame.dataset.url = url;
    frame.src = url;
    text("atlas-status", "Live map linked to this commander profile");
  } else if (!url) {
    text("atlas-status", atlasRequested ? "Starting the private atlas renderer…" : "Atlas renderer is ready on demand");
  }
}

function syncAtlasViewport() {
  const frame = byId("atlas-frame");
  if (!frame?.contentWindow) return;
  let targetOrigin = "*";
  try {
    const origin = new URL(model.atlas?.url || frame.dataset.url).origin;
    if (origin && origin !== "null") targetOrigin = origin;
  } catch (_error) {}
  const notify = () => {
    try { frame.contentWindow?.postMessage({type: "voidcompass-atlas-viewport"}, targetOrigin); } catch (_error) {}
  };
  // Focus mode changes several grid rows and columns at once. Two animation
  // frames let Chromium commit that layout before the atlas measures itself;
  // the short follow-up also covers slower WebView2 window resizes.
  requestAnimationFrame(() => requestAnimationFrame(notify));
  window.setTimeout(notify, 120);
}

function syncAtlasLayerRequest() {
  if (!atlasLayerRequest) return;
  const frame = byId("atlas-frame");
  if (!frame?.contentWindow || !byId("atlas-frame-shell")?.classList.contains("ready")) return;
  let targetOrigin = "*";
  try {
    const origin = new URL(model.atlas?.url || frame.dataset.url).origin;
    if (origin && origin !== "null") targetOrigin = origin;
  } catch (_error) {}
  try {
    frame.contentWindow.postMessage({type: "voidcompass-atlas-focus-layer", layer: atlasLayerRequest}, targetOrigin);
    atlasLayerRequest = "";
  } catch (_error) {}
}

function studioData() {
  return model.overlay_studio || {desktop: {}, monitors: [], overlays: [], presets: [], options: {}};
}

function studioOverlay(id) {
  return (studioData().overlays || []).find((row) => row.id === id) || null;
}

// Displays in the overlays' own screen coordinates. The Studio shows one at a
// time; without a monitor list the whole virtual desktop is one display.
function studioMonitors() {
  const studio = studioData();
  if (Array.isArray(studio.monitors) && studio.monitors.length) return studio.monitors;
  const desktop = studio.desktop || {};
  return [{
    id: "display-1", number: 1, label: "DISPLAY 1", primary: true,
    left: number(desktop.left), top: number(desktop.top),
    width: Math.max(1, number(desktop.width, 1920)), height: Math.max(1, number(desktop.height, 1080)),
  }];
}

function studioMonitor(id = studioMonitorId) {
  const monitors = studioMonitors();
  return monitors.find((monitor) => monitor.id === id)
    || monitors.find((monitor) => monitor.primary) || monitors[0];
}

function studioMonitorOf(row) {
  return studioMonitors().find((monitor) => monitor.id === row?.monitor) || studioMonitor();
}

function studioIntersects(row, monitor) {
  return row.x < monitor.left + monitor.width && row.x + row.width > monitor.left
    && row.y < monitor.top + monitor.height && row.y + row.height > monitor.top;
}

function studioDisplayTag(id) {
  const monitor = studioMonitors().find((item) => item.id === id);
  return monitor ? `D${monitor.number}` : "";
}

function placeStudioCard(node, row, monitor) {
  node.style.left = `${(row.x - monitor.left) * 100 / monitor.width}%`;
  node.style.top = `${(row.y - monitor.top) * 100 / monitor.height}%`;
  node.style.width = `${Math.max(2.5, row.width * 100 / monitor.width)}%`;
  node.style.height = `${Math.max(3.5, row.height * 100 / monitor.height)}%`;
  // Every surface stays named: a short card (the Galnet ticker's bar) puts its
  // name and size in one row, and one too small for its name (the heartbeat
  // orb) hangs the name beside it, on the left when it sits near the right.
  // New cards are placed before they are attached, so measure the stage itself.
  const stage = byId("studio-overlay-cards");
  if (stage?.clientWidth && stage.clientHeight) {
    const width = stage.clientWidth * parseFloat(node.style.width) / 100;
    const height = stage.clientHeight * parseFloat(node.style.height) / 100;
    node.classList.toggle("slim", height < 30);
    node.classList.toggle("tiny", width < 70);
    node.classList.toggle("label-left", (row.x - monitor.left + row.width) / monitor.width > .85);
  }
}

// Where the Watcher's words go beside the orb (5.5.3.5): a quiet outline on
// the stage, from the side and room the app works out for its monitor. The
// orb's card stays the orb's size, however long the thought on screen.
function studioThoughtZone(row, monitor) {
  const zone = row.thought;
  if (!zone || !(Number(zone.width) > 0)) return null;
  const node = document.createElement("div");
  node.className = "studio-thought-zone";
  node.dataset.side = zone.side === "left" ? "left" : "right";
  node.setAttribute("aria-hidden", "true");
  node.style.left = `${(number(zone.x) - monitor.left) * 100 / monitor.width}%`;
  node.style.top = `${(number(zone.y) - monitor.top) * 100 / monitor.height}%`;
  node.style.width = `${number(zone.width) * 100 / monitor.width}%`;
  node.style.height = `${number(zone.height) * 100 / monitor.height}%`;
  node.innerHTML = `<span>${escapeHtml(row.short_label)}</span>`;
  return node;
}

function renderStudioMoveDisplay(row, monitor) {
  const host = byId("studio-move-display");
  if (!host) return;
  const others = studioMonitors().filter((item) => item.id !== monitor?.id);
  host.replaceChildren(...others.map((target) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.studioMoveDisplay = target.id;
    button.textContent = `MOVE TO ${target.label}`;
    return button;
  }));
  host.hidden = !row || !others.length;
}

function selectStudioOverlay(id, follow = false) {
  const selected = studioOverlay(id);
  if (!selected) return;
  studioSelectedId = id;
  // Choosing a surface from the roster brings its display onto the stage.
  if (follow && selected.monitor && selected.monitor !== studioMonitorId) {
    studioMonitorId = selected.monitor;
    studioFingerprint = "";
    renderOverlayStudio(model);
    return;
  }
  document.querySelectorAll(".studio-overlay-card, .studio-index-row").forEach((node) => {
    node.classList.toggle("selected", node.dataset.overlayId === id);
  });
  const monitor = studioMonitorOf(selected);
  text("studio-selected-state", selected.state, "READY");
  text("studio-selected-short", selected.short_label, "SURFACE");
  text("studio-selected-name", selected.label, "Overlay");
  text("studio-selected-position", `X ${selected.x - monitor.left} · Y ${selected.y - monitor.top}`);
  text("studio-selected-size", `${selected.width} × ${selected.height}`);
  text("studio-selected-display", monitor.label);
  text("studio-selected-renderer", selected.html_ready ? "HTML READY" : selected.enabled ? "LINKING" : "STANDBY");
  // On the Navigation HUD or in a window of its own (5.9.2): yours to pick, for each one the HUD can show.
  text("studio-selected-what", selected.hud_can ? "In a window of its own" : "Enabled");
  text("studio-selected-visibility", selected.shown ? "On screen now"
    : selected.enabled ? selected.in_hud ? "Your Tall HUD shows it now, so this hides" : "Shows when it has something to report"
      : selected.in_hud ? "It's on your Navigation HUD" : "Off for this commander");
  // A focused switch keeps the click just made while its save is in flight,
  // but only for the overlay it was clicked for: choosing another overlay
  // (the stage cards don't take focus) always shows that overlay's own state.
  const fill = (input, value) => {
    if (!input) return;
    if (document.activeElement !== input || input.dataset.overlayId !== id) input.checked = value;
    input.dataset.overlayId = id;
  };
  fill(byId("studio-selected-enabled"), Boolean(selected.enabled));
  const tallKeep = byId("studio-selected-tallkeep"), standsIn = (studioData().options || {}).hud_pages_takeover !== false;
  byId("studio-own-tall").hidden = !selected.enabled || typeof selected.tall_keep !== "boolean";
  fill(tallKeep, !standsIn || selected.tall_keep === true);
  tallKeep.disabled = !standsIn;
  text("studio-selected-tallkeep-note", !standsIn ? "It stays: your HUD doesn't stand in for other overlays"
    : selected.tall_keep ? "It stays, and the HUD leaves out what it says" : "A Tall HUD shows it for you, and this hides");
  // 5.8.3: the groups it's in, a switch each.
  renderGroupMembership(studioData(), id);
  // Each overlay's own choice (5.8.4): there's no switch for all to wait on.
  const layoutOn = Boolean((studioData().options || {}).layout_mode);
  const mapHide = byId("studio-selected-maphide");
  fill(mapHide, selected.hide_on_maps !== false);
  if (mapHide) mapHide.disabled = false;
  text("studio-selected-maphide-note", selected.hide_on_maps === false ? "Stays on screen on the maps"
    : layoutOn ? "Hides on maps when Layout mode is off" : "Hides on the Galaxy Map, System Map and Orrery");
  const menuHide = byId("studio-selected-menuhide");
  fill(menuHide, selected.hide_in_menus === true);
  if (menuHide) menuHide.disabled = false;
  text("studio-selected-menuhide-note", selected.hide_in_menus !== true ? "Stays on screen in the menus"
    : layoutOn ? "Hides in menus when Layout mode is off" : "Hides on ship panels, station services and menus");
  // Its own opacity (5.5.3.3), or the one set for all overlays.
  const ownOpacity = byId("studio-selected-opacity");
  if (ownOpacity && document.activeElement !== ownOpacity) ownOpacity.value = String(Number(selected.own_opacity) || 0);
  text("studio-selected-opacity-note", Number(selected.own_opacity) ? "Its own, whatever OPACITY is set to" : "Same as all overlays (OPACITY)");
  // Its own text size (5.5.4), or the one set for all overlays. The Watcher's
  // words have theirs on the Watcher page.
  const ownText = byId("studio-selected-text");
  const watcher = id === "heartbeat_hud";
  byId("studio-own-text").hidden = watcher;
  if (ownText && document.activeElement !== ownText) ownText.value = String(Number(selected.own_text) || 0);
  text("studio-selected-text-note", Number(selected.own_text) ? "Its own, whatever TEXT SIZE is set to" : "Same as all overlays (Settings › Appearance)");
  // The inspector shows only this surface's own settings.
  let own = false;
  document.querySelectorAll("[data-studio-settings]").forEach((node) => {
    const match = node.dataset.studioSettings === id;
    node.hidden = !match;
    own ||= match;
  });
  const none = document.querySelector('[data-studio-settings="none"]');
  if (none) none.hidden = own;
  // Drawn as the Navigation HUD is (5.9.2), so how it looks is set there.
  byId("studio-hud-look").hidden = !document.querySelector(`[data-studio-settings="${id}"][data-hud-look]`);
  renderStudioMoveDisplay(selected, monitor);
}

function applyStudioFilters() {
  const queryText = studioSearch.trim().toLocaleLowerCase();
  const matches = (row) => {
    if (!row) return false;
    const stateMatch = studioFilter === "all" || (studioFilter === "enabled" && row.enabled)
      || (studioFilter === "disabled" && !row.enabled) || (studioFilter === "visible" && row.shown)
      || (studioFilter === "display" && studioIntersects(row, studioMonitor()));
    const textMatch = !queryText || `${row.label} ${row.short_label} ${row.id}`.toLocaleLowerCase().includes(queryText);
    return stateMatch && textMatch;
  };
  document.querySelectorAll(".studio-index-row").forEach((node) => {
    node.hidden = !matches(studioOverlay(node.dataset.overlayId));
  });
  document.querySelectorAll(".studio-overlay-card").forEach((node) => {
    node.classList.toggle("filtered-out", !matches(studioOverlay(node.dataset.overlayId)));
  });
}

function syncStudioOpacity(value) {
  const percent = Math.max(40, Math.min(100, Math.round(number(value, 100))));
  byId("studio-desktop-viewport")?.style.setProperty("--studio-global-opacity", String(percent / 100));
  const input = byId("studio-global-fade");
  if (input) input.value = percent;
  text("studio-global-fade-value", `${percent}%`);
  return percent;
}

function sendStudioOpacity(value) {
  if (studioOpacityTimer) clearTimeout(studioOpacityTimer);
  studioOpacityTimer = 0;
  const percent = Math.max(40, Math.min(100, Math.round(number(value, 100))));
  if (percent === studioOpacityLastSentValue) return;
  studioOpacityLastSentValue = percent;
  studioOpacityLastSentAt = Date.now();
  const sequence = ++studioOpacitySequence;
  command("overlay_studio", {operation: "set_opacity", value: percent, sequence}).then((accepted) => {
    if (accepted || sequence !== studioOpacitySequence) return;
    studioOpacityLastSentValue = null;
    studioOpacityPending = null;
    syncStudioOpacity(studioData().options?.overlay_opacity_percent);
  });
}

function queueStudioOpacity(value, flush = false) {
  const percent = syncStudioOpacity(value);
  studioOpacityPending = percent;
  studioOpacityPendingAt = Date.now();
  if (studioOpacityTimer) clearTimeout(studioOpacityTimer);
  const delay = flush ? 0 : Math.max(0, 120 - (Date.now() - studioOpacityLastSentAt));
  if (!delay) sendStudioOpacity(percent);
  else studioOpacityTimer = setTimeout(() => sendStudioOpacity(percent), delay);
}

// The Navigation HUD's pages that have an overlay of their own (hud_pages.OWN_WINDOW), by that overlay's name.
const STUDIO_WINDOWS = {survey: "Survey", expedition: "Expedition", trade: "Trade Route", colony: "Construction Needs", carrier: "Fleet Carrier", powerplay: "Powerplay"};

function updateStudioOptionControls(options, groundTarget = {}) {
  options = renderCompanionStudio(options);
  document.querySelectorAll("[data-overlay-option]").forEach((input) => {
    if (document.activeElement !== input) input.checked = Boolean(options[input.dataset.overlayOption]);
  });
  document.querySelectorAll("[data-studio-setting]").forEach((field) => {
    if (document.activeElement !== field) field.value = options[field.dataset.studioSetting] ?? "";
  });
  document.querySelectorAll("[data-studio-percent]").forEach((note) => {
    const field = document.querySelector(`[data-studio-setting="${note.dataset.studioPercent}"]`);
    note.textContent = `${Math.round(number(field?.value, 0))}%`;
  });
  // The Navigation HUD's options that only count with others: "size:tall", "survey:off". Several rules must all hold.
  const apart = new Set(options.hud_pages_apart || []);
  const hudNow = {size: options.hud_size, pages: options.hud_pages, scene: options.hud_scene_mode, ...Object.fromEntries(Object.keys(STUDIO_WINDOWS).map((page) => [page, apart.has(page) ? "on" : "off"]))};
  const windows = Object.entries(STUDIO_WINDOWS).filter(([page]) => apart.has(page)).map(([, name]) => name);
  const apartNote = byId("studio-hud-apart");
  if (apartNote) {
    apartNote.hidden = !windows.length;
    const named = windows.length > 1 ? `${windows.slice(0, -1).join(", ")} and ${windows.at(-1)}` : windows[0] || "";
    apartNote.textContent = `${named} ${windows.length > 1 ? "have overlays of their own. Turn one" : "has an overlay of its own. Turn it"} off and it comes up here instead.`;
  }
  for (const option of byId("studio-hud-page-held")?.options || []) option.disabled = apart.has(option.value);
  document.querySelectorAll("[data-hud-when]").forEach((node) => {
    node.hidden = !node.dataset.hudWhen.split(" ").map((rule) => rule.split(":")).every(([what, wants]) => wants.split(",").includes(hudNow[what]));
  });
  const layoutMode = byId("studio-layout-mode");
  if (layoutMode && document.activeElement !== layoutMode) layoutMode.checked = Boolean(options.layout_mode);
  const layoutNote = byId("studio-layout-mode-note");
  if (layoutNote) layoutNote.hidden = !options.layout_mode;
  const savedOpacity = Math.max(40, Math.min(100, Math.round(number(options.overlay_opacity_percent, 100))));
  if (studioOpacityPending === savedOpacity || Date.now() - studioOpacityPendingAt > 3000) {
    studioOpacityPending = null;
  }
  const fade = byId("studio-global-fade");
  syncStudioOpacity(document.activeElement === fade ? fade.value : studioOpacityPending ?? savedOpacity);
  const stationTimeout = byId("studio-station-timeout");
  if (stationTimeout) stationTimeout.disabled = !Boolean(options.station_info_auto_hide_enabled);
  const targetFields = {
    "studio-ground-lat": groundTarget.active ? groundTarget.lat : null,
    "studio-ground-lon": groundTarget.active ? groundTarget.lon : null,
  };
  for (const [id, value] of Object.entries(targetFields)) {
    const field = byId(id);
    if (field && document.activeElement !== field) {
      field.value = value === null || value === undefined ? "" : Number(value).toFixed(6);
    }
  }
  const overlayEnabled = Boolean(studioOverlay("ground_popup")?.enabled);
  text("studio-ground-target-state", groundTarget.navigation_ready ? "COMPASS LIVE"
    : groundTarget.active ? "TARGET ARMED" : "TARGET OFF");
  text("studio-ground-target-detail", groundTarget.active
    ? `${Number(groundTarget.lat).toFixed(6)}, ${Number(groundTarget.lon).toFixed(6)}`
    : "NO COORDINATES SET");
  text("studio-ground-visibility", !overlayEnabled ? "OVERLAY OFF"
    : groundTarget.navigation_ready ? "LIVE PLANET GUIDANCE" : "HIDDEN UNTIL APPROACH");
  const readout = document.querySelector(".studio-ground-readout");
  readout?.classList.toggle("live", Boolean(groundTarget.navigation_ready && overlayEnabled));
  readout?.classList.toggle("armed", Boolean(groundTarget.active && !groundTarget.navigation_ready && overlayEnabled));
  const current = byId("studio-ground-current");
  if (current) current.disabled = !Boolean(groundTarget.current_available);
  const clear = byId("studio-ground-clear");
  if (clear) clear.disabled = !Boolean(groundTarget.active);
}

// A small map of the desktop's displays, in their real arrangement; each
// display is a tab that brings it onto the stage.
function renderStudioMonitors(monitors, overlays) {
  const host = byId("studio-monitors");
  const left = Math.min(...monitors.map((item) => item.left));
  const top = Math.min(...monitors.map((item) => item.top));
  const width = Math.max(1, Math.max(...monitors.map((item) => item.left + item.width)) - left);
  const height = Math.max(1, Math.max(...monitors.map((item) => item.top + item.height)) - top);
  host.style.setProperty("--studio-map-aspect", `${width} / ${height}`);
  host.hidden = monitors.length < 2;
  host.replaceChildren(...monitors.map((monitor) => {
    const button = document.createElement("button");
    const active = monitor.id === studioMonitorId;
    const count = overlays.filter((row) => row.enabled && row.monitor === monitor.id).length;
    button.type = "button";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", active ? "true" : "false");
    button.dataset.studioDisplay = monitor.id;
    button.className = `studio-monitor${active ? " active" : ""}${monitor.primary ? " main-display" : ""}`;
    button.style.left = `${(monitor.left - left) * 100 / width}%`;
    button.style.top = `${(monitor.top - top) * 100 / height}%`;
    button.style.width = `${monitor.width * 100 / width}%`;
    button.style.height = `${monitor.height * 100 / height}%`;
    button.title = `${monitor.label} · ${monitor.width} × ${monitor.height}${monitor.primary ? " · primary" : ""} · ${count} on`;
    button.innerHTML = `<b>${monitor.number}</b><small>${count}</small>`;
    return button;
  }));
}

function showStudioDisplay(id) {
  if (!studioMonitors().some((monitor) => monitor.id === id) || id === studioMonitorId) return;
  studioMonitorId = id;
  // Keep a selection the stage can show.
  const selected = studioOverlay(studioSelectedId);
  if (!selected || !studioIntersects(selected, studioMonitor())) {
    const onDisplay = (studioData().overlays || []).filter((row) => studioIntersects(row, studioMonitor()));
    studioSelectedId = (onDisplay.find((row) => row.enabled) || onDisplay[0] || selected || {}).id || "";
  }
  studioFingerprint = "";
  renderOverlayStudio(model);
}

function renderStudioVisibility(studio) {
  const options = studio.options || {}, live = studio.visibility || {};
  let label = "GAME STATUS UNKNOWN", detail = "Waiting for Elite Dangerous status. Your visibility choices are saved for this commander.";
  if (options.layout_mode) {
    label = "LAYOUT PREVIEW";
    detail = "Layout mode shows overlays for placement. Turn it off to apply map, menu and game-closed hiding.";
  } else if (options.all_hidden) {
    label = "HIDDEN BY OVERLAYS SWITCH";
    detail = "The all-overlays switch is hiding your overlays. Your individual settings are unchanged.";
  } else if (live.game_running === false) {
    if (options.overlay_hide_when_game_closed !== false) {
      label = "WAITING FOR ELITE";
      detail = "Elite Dangerous is not running. Overlays are hidden, except your companion, and gameplay overlays will return when you load into the game.";
    } else {
      label = "DESKTOP OVERLAYS ALLOWED";
      detail = "Elite Dangerous is not running. Turn on Hide when Elite is not running to keep overlays off your desktop.";
    }
  } else if (options.overlay_hide_when_game_closed !== false && (live.session_closed || live.main_menu)) {
    label = "WAITING FOR GAME LOAD";
    detail = "Gameplay overlays are hidden until you load into the game. Your companion stays, and the music player can stay at the main menu.";
  } else if (live.in_map && everyCount("hide_on_maps")) {
    label = "MAP HIDING ACTIVE";
    detail = "A map is open. Each overlay follows its own Hide on maps choice.";
  } else if (live.in_menu && everyCount("hide_in_menus")) {
    label = "MENU HIDING ACTIVE";
    detail = "A reported menu is open. Each overlay follows its own Hide in menus choice.";
  } else if (live.game_running === true) {
    label = "ELITE RUNNING";
    detail = "Enabled overlays follow their usual display rules, groups and individual settings.";
  }
  text("studio-visibility-status", label);
  text("studio-visibility-detail", detail);
  const total = (studioData().overlays || []).length;
  text("studio-every-maps", `${everyCount("hide_on_maps")} of ${total} hide on the Galaxy Map, System Map and Orrery`);
  text("studio-every-menus", `${everyCount("hide_in_menus")} of ${total} hide on ship panels, station services and menus`);
}

// How many overlays hide on the maps (or in the menus), each by its own choice.
function everyCount(field) {
  return (studioData().overlays || []).filter((row) => field === "hide_on_maps" ? row.hide_on_maps !== false : row.hide_in_menus === true).length;
}

function renderOverlayStudio(state) {
  const studio = state.overlay_studio || {};
  renderStudioVisibility(studio);
  renderOverlayGroups(studio);
  const overlays = Array.isArray(studio.overlays) ? studio.overlays : [];
  const monitors = studioMonitors();
  if (!studioSelectedId || !overlays.some((row) => row.id === studioSelectedId)) {
    studioSelectedId = overlays.find((row) => row.enabled)?.id || overlays[0]?.id || "";
  }
  if (!monitors.some((monitor) => monitor.id === studioMonitorId)) {
    studioMonitorId = studioOverlay(studioSelectedId)?.monitor || studioMonitor("").id;
  }
  const monitor = studioMonitor();

  const fingerprint = JSON.stringify({monitors, overlays, display: studioMonitorId});
  if (!studioDragging && fingerprint !== studioFingerprint) {
    studioFingerprint = fingerprint;
    renderStudioMonitors(monitors, overlays);
    const stage = byId("studio-desktop");
    stage.style.setProperty("--studio-aspect", `${monitor.width} / ${monitor.height}`);
    stage.style.setProperty("--studio-aspect-number", String(monitor.width / monitor.height));
    const cards = overlays.filter((row) => studioIntersects(row, monitor)).flatMap((row) => {
      const node = document.createElement("button");
      node.type = "button";
      node.className = `studio-overlay-card${row.enabled ? " enabled" : " disabled"}${row.shown ? " shown" : ""}`;
      node.dataset.overlayId = row.id;
      node.title = `${row.label}: drag to place`;
      placeStudioCard(node, row, monitor);
      node.innerHTML = `<span>${escapeHtml(row.short_label)}</span><small>${row.width} × ${row.height}</small>`;
      // The orb's words have their outline, which carries its name too (at a
      // screen edge a name hung beside the orb fell off the stage).
      const zone = studioThoughtZone(row, monitor);
      node.classList.toggle("zoned", Boolean(zone));
      return zone ? [zone, node] : [node];
    });
    byId("studio-overlay-cards").replaceChildren(...cards);

    const several = monitors.length > 1;
    // The list beside the stage, in alphabetical order.
    const byName = [...overlays].sort((a, b) => String(a.label || "").localeCompare(String(b.label || ""), undefined, {sensitivity: "base"}));
    const index = byName.map((row) => {
      const item = document.createElement("div");
      item.className = `studio-index-row${row.enabled ? " enabled" : ""}${row.shown ? " shown" : ""}`;
      item.dataset.overlayId = row.id;
      const status = row.in_hud ? "IN THE NAV HUD" : row.shown ? "ON SCREEN" : row.enabled ? "READY" : "OFF";
      item.innerHTML = `<button type="button" class="studio-index-select"><i></i><span><b>${escapeHtml(row.label)}</b><small>${several ? `${studioDisplayTag(row.monitor)} · ` : ""}${status}</small></span></button>`
        + `<label class="studio-row-switch" title="Enable or disable ${escapeHtml(row.label)}"><input type="checkbox" data-overlay-enable="${escapeHtml(row.id)}"${row.enabled ? " checked" : ""} aria-label="Enable ${escapeHtml(row.label)}"><i></i></label>`;
      return item;
    });
    byId("studio-overlay-index").replaceChildren(...index);
  }

  const enabled = overlays.filter((row) => row.enabled).length;
  const shown = overlays.filter((row) => row.shown).length;
  text("studio-enabled-count", `${enabled} OF ${overlays.length} ON`);
  text("studio-roster-summary", `${shown} ON SCREEN · ${overlays.filter((row) => row.html_ready).length} LINKED`);
  text("studio-desktop-label", `${monitor.label} · ${monitor.width} × ${monitor.height}${monitor.primary ? " · PRIMARY" : ""}`);
  const presetSelect = byId("studio-preset-select");
  const previousPreset = presetSelect.value;
  const presetNames = Array.isArray(studio.presets) ? studio.presets : [];
  const presetKey = presetNames.join("\u0000");
  if (presetSelect.dataset.presets !== presetKey) {
    const empty = document.createElement("option");
    empty.value = "";
    empty.textContent = presetNames.length ? "SAVED LAYOUTS" : "NO SAVED LAYOUTS";
    presetSelect.replaceChildren(empty, ...presetNames.map((name) => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      return option;
    }));
    presetSelect.dataset.presets = presetKey;
    if (presetNames.includes(previousPreset)) presetSelect.value = previousPreset;
  }
  updateStudioOptionControls(studio.options || {}, studio.ground_target || {});
  if (studioSelectedId) selectStudioOverlay(studioSelectedId);
  applyStudioFilters();
}

async function ensureAtlas() {
  const url = model.atlas?.url;
  if (url) {
    renderAtlas(model);
    return true;
  }
  if (atlasRequested) return false;
  atlasRequested = true;
  text("atlas-status", "Starting the private atlas renderer…");
  const accepted = await command("open", {target: "map"});
  if (!accepted) {
    atlasRequested = false;
    text("atlas-status", "Galactic Atlas could not be started");
  }
  return accepted;
}

function workspaceMetrics(items = []) {
  return `<section class="workspace-metrics">${items.map((item) => `
    <article><small>${escapeHtml(item.label)}</small><strong>${escapeHtml(item.value ?? "—")}</strong><span>${escapeHtml(item.detail || "")}</span></article>
  `).join("")}</section>`;
}

function workspaceCard(title, body, badge = "", extraClass = "") {
  return `<article class="card workspace-card${extraClass ? ` ${escapeHtml(extraClass)}` : ""}"><header><span>${escapeHtml(title)}</span>${badge ? `<b>${escapeHtml(badge)}</b>` : ""}</header>${body}</article>`;
}

function workspaceRows(rows = [], empty = "No journal-backed records are available yet.") {
  if (!rows.length) return `<p class="workspace-empty">${escapeHtml(empty)}</p>`;
  return `<div class="workspace-rows">${rows.join("")}</div>`;
}

function workspaceTable(columns, rows, empty = "No records available.") {
  if (!rows.length) return `<p class="workspace-empty">${escapeHtml(empty)}</p>`;
  return `<div class="workspace-table-wrap"><table class="workspace-table"><thead><tr>${columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${columns.map((column) => `<td>${column.render ? column.render(row) : escapeHtml(row[column.key] ?? "—")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

// The value breakdown, the discovery record and the body's scan facts
// (after EDDiscovery's scan panel, 5.5.3.1).
function orreryValueBlock(body) {
  const values = body.values || {};
  const table = (body.facts || {}).value_table || {};
  const parts = [];
  if (body.kind !== "star" && number(values.scan)) {
    parts.push(`SCAN <b>${credits(values.scan)}</b>`);
    if (number(values.mapped)) parts.push(`MAPPED <b>${credits(values.mapped)}</b>`);
    if (number(values.mapped_plain) && number(values.mapped_plain) !== number(values.mapped)) {
      parts.push(`WITHOUT EFFICIENCY <b>${credits(values.mapped_plain)}</b>`);
    }
  }
  // What it would pay in each case (EDDiscovery's value table).
  const cases = [
    ["NO BONUS", table.base], ["IF FIRST DISCOVERED", table.first_discovered], ["IF MAPPED", table.mapped],
    ["IF FIRST MAPPED", table.first_mapped], ["IF FIRST TO BOTH", table.first_discovered_mapped],
  ].filter(([, value]) => number(value));
  const record = [];
  if (body.was_discovered === true) record.push("ALREADY DISCOVERED");
  // Stars cannot be mapped.
  if (body.kind !== "star" && body.was_mapped === true) record.push("ALREADY MAPPED");
  else if (body.kind !== "star" && body.was_mapped === false) record.push(body.mapped ? "FIRST MAPPED" : "NEVER MAPPED");
  if (body.was_footfalled === true) record.push("ALREADY FOOTFALLED");
  const dss = (body.facts || {}).dss;
  if (dss) record.push(`DSS ${dss.probes}/${dss.target} ${dss.efficient ? "· EFFICIENT" : "· OVER TARGET"}`);
  const scanType = (body.facts || {}).scan_type;
  if (scanType) record.push(`SCAN: ${String(scanType).replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase()}`);
  return (parts.length ? `<div class="orrery-values">${parts.map((part) => `<span>${part}</span>`).join("")}</div>` : "")
    + (cases.length > 1 ? `<div class="orrery-group"><small>VALUE IN EACH CASE</small><div class="orrery-values cases">${cases.map(([label, value]) => `<span>${label} <b>${credits(value)}</b></span>`).join("")}</div></div>` : "")
    + (record.length ? `<div class="orrery-flags record">${record.map((flag) => `<em>${escapeHtml(flag)}</em>`).join("")}</div>` : "");
}

// Every fact the scan gives, grouped (after EDDiscovery's scan panel).
function orreryFactsBlock(body) {
  const facts = body.facts || {};
  const star = body.kind === "star";
  const group = (title, rows) => {
    const cells = rows.filter(([, value]) => value !== null && value !== undefined && value !== "")
      .map(([label, value]) => `<span>${label} <b>${escapeHtml(String(value))}</b></span>`);
    return cells.length ? `<div class="orrery-group"><small>${title}</small><div class="orrery-facts more">${cells.join("")}</div></div>` : "";
  };
  const chips = (title, rows, tone = "") => rows.length
    ? `<div class="orrery-flags composition${tone ? ` ${tone}` : ""}"><small>${title}</small>${rows.map((text) => `<em>${escapeHtml(text)}</em>`).join("")}</div>` : "";
  const deg = (value, places = 1) => value == null ? null : `${numeric(value, places)}°`;
  const sma = body.semi_major_axis;
  const smaText = !sma ? null : sma < 0.01 * 149597870700
    ? `${numeric(sma / 1000, 0)} KM` : `${numeric(sma / 149597870700, 3)} AU`;
  const physical = group(star ? "STAR" : "BODY", [
    ["CLASS", facts.classification || null],
    ["TEMPERATURE", body.temperature_k == null ? null : `${numeric(body.temperature_k, 0)} K`],
    ["PRESSURE", !(facts.pressure_atm > 0) ? null : `${numeric(facts.pressure_atm, facts.pressure_atm < .1 ? 3 : 2)} ATM`],
    ["RADIUS", facts.radius_sr != null ? `${numeric(facts.radius_sr, 3)} SR` : facts.radius_km == null ? null : `${numeric(facts.radius_km, 0)} KM`],
    ["MASS", facts.earth_masses != null ? `${numeric(facts.earth_masses, 4)} EM` : facts.solar_masses != null ? `${numeric(facts.solar_masses, 3)} SM` : null],
    ["AGE", facts.age_my == null ? null : `${numeric(facts.age_my, 0)} MY`],
    ["ABS MAGNITUDE", facts.absolute_magnitude == null ? null : numeric(facts.absolute_magnitude, 2)],
    ["VOLCANISM", facts.volcanism || null],
    ["RESERVES", facts.reserve || null],
  ]);
  const orbit = group("ORBIT", [
    ["ORBITS", facts.orbits || null],
    ["SEMI-MAJOR AXIS", smaText],
    ["ECCENTRICITY", body.eccentricity == null ? null : numeric(body.eccentricity, 4)],
    ["INCLINATION", deg(facts.inclination_deg, 2)],
    ["PERIAPSIS", deg(facts.periapsis_deg, 2)],
    ["ASCENDING NODE", deg(facts.ascending_node_deg, 2)],
    ["MEAN ANOMALY", deg(facts.mean_anomaly_deg, 2)],
    ["ROTATION", facts.tidal_lock ? "TIDALLY LOCKED" : body.rotation_period ? `${numeric(Math.abs(body.rotation_period) / 86400, 3)} DAYS${body.rotation_period < 0 ? " (RETROGRADE)" : ""}` : null],
    ["AXIAL TILT", deg(facts.axial_tilt_deg, 2)],
  ]);
  const zones = facts.zones || {};
  const range = (pair) => Array.isArray(pair) ? `${numeric(pair[0], 0)}–${numeric(pair[1], 0)} LS` : null;
  const zoneBlock = star && Object.keys(zones).length ? group("CIRCUMSTELLAR ZONES", [
    ["HABITABLE", range(zones.habitable)], ["EARTH-LIKE", range(zones.earth_like)],
    ["WATER WORLDS", range(zones.water_world)], ["AMMONIA WORLDS", range(zones.ammonia_world)],
    ["METAL-RICH", range(zones.metal_rich)], ["ICY FROM", zones.icy_from == null ? null : `${numeric(zones.icy_from, 0)} LS`],
  ]) : "";
  const atmosphere = (facts.atmosphere_composition || []).map((row) => `${row.name} ${numeric(row.percent, 1)}%`);
  const composition = Object.entries(facts.composition || {}).map(([name, percent]) => `${name} ${numeric(percent, 1)}%`);
  const rings = (facts.rings || []).map((ring) => [
    `${ring.class || "Ring"} ${ring.belt ? "belt" : "ring"}`,
    ring.inner_km && ring.outer_km ? `${numeric(ring.inner_km, 0)}–${numeric(ring.outer_km, 0)} KM` : ring.width_km ? `${numeric(ring.width_km, 0)} KM WIDE` : "",
    ring.mass_mt ? `${numeric(ring.mass_mt, 0)} MT` : "",
  ].filter(Boolean).join(" · "));
  const organics = (facts.organics || []).map((row) => `${row.name} · ${String(row.state).toUpperCase()}`);
  return physical + orbit + zoneBlock
    + chips("ATMOSPHERE", atmosphere) + chips("MAKE-UP", composition) + chips("RINGS", rings)
    + chips("GENERA", facts.genera || [], "life") + chips("ORGANICS", organics, "life") + chips("CODEX", facts.codex || [], "life")
    + chips("NOTES", facts.notes || [], "notes");
}

function orreryDetail(body) {
  if (!body) return `<p class="workspace-empty">Select a body in the system architecture.</p>`;
  const period = body.orbital_period ? `${numeric(body.orbital_period / 86400, 2)} DAYS` : "UNREPORTED";
  const position = body.orbit?.resolved ? "LIVE KEPLER POSITION" : body.source === "edsm" ? "EDSM ORBIT · POSITION APPROXIMATE" : "SCHEMATIC POSITION";
  const flags = [...(body.flags || []), position, body.rings ? `${numeric(body.rings)} RING${number(body.rings) === 1 ? "" : "S"}` : ""].filter(Boolean);
  const materials = (body.materials || []).slice(0, 8).map((row) => `<em>${escapeHtml(row.name)} ${numeric(row.percent, 1)}%</em>`).join("");
  return `<div class="orrery-body-title"><i class="${escapeHtml(body.kind)}"></i><div><small>BODY ${escapeHtml(body.body_id ?? "—")} · ${body.is_moon ? "MOON" : escapeHtml(String(body.kind || "BODY").toUpperCase())}</small><h3>${escapeHtml(body.name)}</h3><span>${escapeHtml(body.class)}</span></div><b>${credits(body.value)}</b></div><div class="orrery-facts"><span>ORBIT <b>${period}</b></span><span>DISTANCE <b>${body.distance_ls === null ? "—" : `${numeric(Math.abs(body.distance_ls), 1)} LS`}</b></span>${body.kind === "star" ? "" : `<span>GRAVITY <b>${body.gravity_g === null ? "—" : `${numeric(body.gravity_g, 2)} G`}</b></span><span>ATMOSPHERE <b>${escapeHtml(body.atmosphere || "AIRLESS")}</b></span><span>BIOLOGY <b>${numeric(body.bio_complete)} / ${numeric(body.bio)}</b></span><span>GEOLOGY <b>${numeric(body.geo)}</b></span><span>MINING SITES <b>${numeric(body.mining)}</b></span>`}</div><div class="orrery-flags">${flags.map((flag) => `<em>${escapeHtml(flag)}</em>`).join("") || "<em>STANDARD SURVEY RECORD</em>"}</div>${materials ? `<div class="orrery-flags resource-composition">${materials}</div>` : ""}${orreryValueBlock(body)}${orreryFactsBlock(body)}`;
}

// The Planetary page lives in planetary.js (5.5.12).
const PLANETARY_UI = {
  byId, escapeHtml, showToast, command,
  syncSnapshot: () => syncSnapshot(),
  forgetFingerprint: (page) => { delete workspaceFingerprints[page]; },
};

const EXPLORE_WORKSPACE_UI = Object.freeze({
  byId, credits, escapeHtml, formatCredits, number, numeric,
  orreryDetail, percentWidth, showPage, text,
  planetKind: surveyPlanetKind,
  profileKey: () => profileKey,
  command, showToast, apiUrl: (path) => apiUrl(path),
  onViewChange: () => syncSystemMap(),
  renderArchive: (archive) => renderExploreArchive(archive),
});

// The System Map is Explore & Survey's SYSTEM MAP tab (5.6.9): it draws only
// on that tab, and warms up while Explore is open so the tab opens ready.
function syncSystemMap() {
  setSystemMapActive(currentPage === "explore" && exploreView() === "map", currentPage === "explore");
}

function renderProfileWorkspace(data) {
  const root = byId("profile-workspace");
  const ship = data.ship || {};
  const achievements = data.achievements || {};
  const log = data.log || {};
  const rankRows = (data.ranks || []).map((row) => `<div class="progress-row"><div><b>${escapeHtml(row.category)}</b><span>${escapeHtml(row.rank)}</span></div><i><em style="width:${clamp(row.progress)}%"></em></i><strong>${row.progress === null || row.progress === undefined ? "—" : `${numeric(row.progress)}%`}</strong></div>`);
  const repRows = (data.reputation || []).map((row) => `<div class="progress-row"><div><b>${escapeHtml(row.name)}</b><span>SUPERPOWER STANDING</span></div><i><em class="orange" style="width:${clamp(row.value)}%"></em></i><strong>${numeric(row.value)}%</strong></div>`);
  const careerRows = (data.career || []).map((row) => `<div><span>${escapeHtml(row.label)}</span><b>${row.credits ? credits(row.value) : `${numeric(row.value)}${escapeHtml(row.suffix || "")}`}</b></div>`);
  const fleet = workspaceTable([
    {label: "Vessel", render: (row) => `<b>${escapeHtml(row.name)}</b><small>${escapeHtml(row.type)}</small>`},
    {label: "Location", key: "system"},
    {label: "State", render: (row) => row.in_transit ? "IN TRANSIT" : row.hot ? "HOT" : "STORED"},
    {label: "Transfer", render: (row) => row.transfer_cr ? credits(row.transfer_cr) : "—"},
  ], data.fleet || [], "Open a shipyard in Elite to synchronise stored vessels.");
  const missions = workspaceTable([
    {label: "Mission", render: (row) => `<b>${escapeHtml(row.name)}</b><small>${escapeHtml(row.kind)}</small>`},
    {label: "Destination", key: "destination"},
    {label: "Expiry", key: "expiry"},
    {label: "Reward", render: (row) => credits(row.reward)},
  ], data.missions || [], "No active mission responsibilities.");
  const surfaceVehicles = workspaceTable([
    {label: "Vehicle", render: (row) => `<b>${escapeHtml(row.name)}</b><small>${escapeHtml(row.symbol || "JOURNAL VEHICLE")}</small>`},
    {label: "ID", render: (row) => row.id ?? "—"},
    {label: "Loadout", key: "loadout"},
    {label: "Launches", key: "launches"},
    {label: "Restocks", key: "restocks"},
    {label: "Last state", render: (row) => row.destroyed ? "DESTROYED" : escapeHtml(row.last_event || "OBSERVED")},
  ], data.surface_vehicles || [], "Launch, dock or restock an SRV to establish the observed vehicle ledger.");
  // Odyssey on foot (5.5.2.8): suit, loadout, weapons, what's carried, and
  // the on-foot and exobiology record, all from the journal.
  const foot = data.on_foot || {};
  const kit = foot.loadout;
  const figure = (row) => row.unit === "cr" ? credits(row.value)
    : row.unit === "m" ? `${numeric(row.value / 1000, 1)} KM` : numeric(row.value);
  const factRows = (rows) => (rows || []).map((row) => `<div><span>${escapeHtml(row.label)}</span><b>${figure(row)}</b></div>`).join("");
  const chips = (labels) => (labels || []).map((label) => `<span class="onfoot-chip">${escapeHtml(label)}</span>`).join("");
  const kitCard = kit ? `<div class="onfoot-body"><div class="onfoot-suit"><div><span>SUIT</span><b>${escapeHtml(kit.suit)}${kit.grade ? ` <em>G${numeric(kit.grade)}</em>` : ""}</b></div>
      <div><span>LOADOUT</span><b>${escapeHtml(kit.loadout || "—")}</b></div></div>
    <div class="onfoot-chips">${chips(kit.suit_mods) || "<small>No suit modifications</small>"}</div>
    ${workspaceTable([
      {label: "Slot", key: "slot"},
      {label: "Weapon", render: (row) => `<b>${escapeHtml(row.name)}</b>`},
      {label: "Grade", render: (row) => row.grade ? `G${numeric(row.grade)}` : "—"},
      {label: "Modifications", render: (row) => chips(row.mods) || "—"},
    ], kit.weapons || [], "No weapons in this loadout.")}</div>`
    : "<p class='workspace-empty'>Your suit and loadout show here after the game logs them (at login, or when you change loadout).</p>";
  const inventory = (store, empty) => {
    const parts = [["items", "ITEMS"], ["components", "COMPONENTS"], ["consumables", "CONSUMABLES"], ["data", "DATA"]]
      .filter(([key]) => (store?.[key] || []).length)
      .map(([key, label]) => `<div class="onfoot-store"><h5>${label}</h5>${(store[key] || []).slice(0, 14).map((row) => `<div><span>${escapeHtml(row.name)}</span><b>${numeric(row.count)}</b></div>`).join("")}${(store[key] || []).length > 14 ? `<small>+${numeric(store[key].length - 14)} more</small>` : ""}</div>`);
    return parts.length ? `<div class="onfoot-body"><div class="onfoot-stores">${parts.join("")}</div></div>` : `<p class='workspace-empty'>${empty}</p>`;
  };
  root.classList.remove("loading-panel");
  root.innerHTML = `
    <section class="workspace-hero"><div><small>ACTIVE COMMANDER // ${escapeHtml(data.key)}</small><h3>${escapeHtml(data.name)}</h3><span>${escapeHtml(data.fid || "FID awaiting journal")} · ${escapeHtml(ship.name || ship.type || "No active ship")}</span></div><div><button data-ws-page="profile" data-ws-op="open_folder">OPEN PROFILE FOLDER</button><button data-ws-page="profile" data-ws-op="backup_picker">BACKUP</button><button data-ws-page="profile" data-ws-op="restore_picker">RESTORE</button></div></section>
    ${workspaceMetrics([
      {label: "Credits", value: credits(data.balance), detail: data.session_credit_delta === null ? "LIVE BALANCE" : `${data.session_credit_delta >= 0 ? "+" : ""}${credits(data.session_credit_delta)} THIS SESSION`},
      {label: "Active vessel", value: ship.name || ship.type || "—", detail: `${ship.type || "SHIP"} · ${ship.ident || "NO IDENT"}`},
      {label: "Achievements", value: `${numeric(achievements.unlocked)} / ${numeric(achievements.total)}`, detail: `${numeric(achievements.points)} POINTS`},
      {label: "Captain's Log", value: `${numeric(log.sessions)} FLIGHTS`, detail: `${numeric(log.distance, 1)} LY · ${numeric(log.jumps)} JUMPS`},
    ])}
    <section class="workspace-grid two profile-workspace-grid">
      ${workspaceCard("CAREER RANKS", workspaceRows(rankRows, "Awaiting Rank and Progress journal events."), `${rankRows.length} TRACKED`)}
      ${workspaceCard("SUPERPOWER REPUTATION", workspaceRows(repRows, "Awaiting Reputation journal data."))}
      ${workspaceCard("CAREER RECORDS", `<div class="fact-list spacious">${careerRows.join("") || "<p class='workspace-empty'>Elite will provide lifetime statistics through its Statistics event.</p>"}</div>`)}
      ${workspaceCard("ON FOOT · SUIT & LOADOUT", kitCard, kit?.ts ? `LOGGED ${escapeHtml(String(kit.ts).slice(0, 16).replace("T", " "))}` : "ODYSSEY")}
      ${workspaceCard("ON-FOOT RECORD", `<div class="fact-list spacious">${factRows(foot.record) || "<p class='workspace-empty'>Elite sends on-foot figures in its Statistics event at login.</p>"}</div>`)}
      ${workspaceCard("EXOBIOLOGY CAREER", `<div class="fact-list spacious">${factRows(foot.exobiology) || "<p class='workspace-empty'>Elite sends exobiology figures in its Statistics event at login.</p>"}</div>`)}
      ${workspaceCard("BACKPACK", inventory(foot.backpack, "Your backpack is empty, or the game hasn't logged it yet."), "ON YOU")}
      ${workspaceCard("SHIP LOCKER", inventory(foot.locker, "The ship locker shows here once the game writes it (open your locker, or log in)."), "STORED")}
      ${workspaceCard("ACTIVE SHIP & LOADOUT", `<div class="profile-ship-grid"><div><span>TYPE</span><b>${escapeHtml(ship.type || "—")}</b></div><div><span>IDENT</span><b>${escapeHtml(ship.ident || "—")}</b></div><div><span>CARGO</span><b>${numeric(ship.cargo)} T</b></div><div><span>JUMP RANGE</span><b>${numeric(ship.jump_range, 2)} LY</b></div><div><span>REBUY</span><b>${credits(ship.rebuy)}</b></div><div><span>HULL</span><b>${ship.hull === null || ship.hull === undefined ? "—" : `${numeric(Number(ship.hull) * 100, 1)}%`}</b></div></div><div class="workspace-actions"><button data-ws-page="profile" data-ws-op="open_edsy" ${data.loadout_ready ? "" : "disabled"}>OPEN IN EDSY</button><button data-ws-page="profile" data-ws-op="copy_slef" ${data.loadout_ready ? "" : "disabled"}>COPY SLEF</button></div>`, data.loadout_ready ? "EXPORT READY" : "AWAITING LOADOUT")}
      ${workspaceCard(`STORED FLEET · ${(data.fleet || []).length}`, fleet)}
      ${workspaceCard(`OBSERVED SURFACE VEHICLES · ${(data.surface_vehicles || []).length}`, surfaceVehicles, "JOURNAL OBSERVATIONS")}
      ${workspaceCard("FLEET CARRIER", `<div class="fact-list spacious"><div><span>CARRIER</span><b>${escapeHtml(data.carrier?.name || "NO OWNED CARRIER DATA")}</b></div><div><span>CALLSIGN</span><b>${escapeHtml(data.carrier?.callsign || "—")}</b></div><div><span>LOCATION</span><b>${escapeHtml(data.carrier?.system || "—")}</b></div><div><span>TRITIUM</span><b>${numeric(data.carrier?.fuel)} T</b></div></div><div class="workspace-actions"><button data-page="carrier">OPEN CARRIER COMMAND</button></div>`)}
      ${workspaceCard(`MISSION RESPONSIBILITIES · ${(data.missions || []).length}`, missions)}
      ${workspaceCard("PROFILE CUSTODY", `<div class="fact-list spacious"><div><span>PROFILE KEY</span><b>${escapeHtml(data.key)}</b></div><div><span>PROFILE FOLDER</span><b class="path-value">${escapeHtml(data.folder)}</b></div><div><span>GAME MODE</span><b>${escapeHtml(data.session?.game_mode || "UNKNOWN")}</b></div><div><span>REPAIR DRONE RECORDS</span><b>${numeric(data.session?.repair_drone_events)}</b></div><div><span>EDSM UPLOAD</span><b>${data.integrations?.edsm ? "ON" : "OFF"}</b></div><div><span>EDDN MARKET</span><b>${data.integrations?.eddn ? "ON" : "OFF"}</b></div><div><span>CARRIER DISCORD</span><b>${data.integrations?.discord ? "CONFIGURED" : "OFF"}</b></div></div>`)}
    </section>`;
  // 5.7.8: the record in tabs, with the books from the journal.
  renderCmdr(root, WORKSHOP_UI, profileKey);
}

function renderArchiveWorkspace(data) {
  renderExplorationArchive(data, {byId, credits, escapeHtml, number, numeric, workspaceTable, analyticsView, profileKey});
}

// The archive inside Explore & Survey (5.5.4): drawn again only when it changed.
let lastArchiveKey = "";
function renderExploreArchive(archive) {
  const key = JSON.stringify({...archive, current: {...(archive.current || {}), elapsed: ""},
    science_status: {...(archive.science_status || {}), age_seconds: null}, profileKey});
  if (key === lastArchiveKey && byId("analytics-workspace")?.childElementCount) return;
  lastArchiveKey = key;
  renderArchiveWorkspace(archive);
}


function renderMiningWorkspace(data) {
  renderMining(data, WORKSHOP_UI);
}

function installPageSuites() {
  for (const suite of PAGE_SUITES) {
    for (const [pageName, pageLabel] of suite.pages) {
      const page = document.querySelector(`[data-page-name="${CSS.escape(pageName)}"]`);
      const header = page?.querySelector(":scope > .page-title, :scope > .studio-title");
      if (!page || !header || page.querySelector(":scope > .suite-tabs")) continue;
      const tabs = document.createElement("nav");
      tabs.className = "suite-tabs";
      tabs.setAttribute("aria-label", suite.label);
      tabs.innerHTML = `<span>${escapeHtml(suite.label)}</span>${suite.pages.map(([target, label]) => `<button type="button" data-page="${escapeHtml(target)}">${escapeHtml(label)}</button>`).join("")}`;
      header.insertAdjacentElement("afterend", tabs);
    }
  }
}

function navigationPage(pageName) {
  return PAGE_SUITE_BY_PAGE.get(pageName)?.parent || pageName;
}

// Settings › Diagnostics: the result of the last check, live.
function renderSettingsUpdate(update = {}) {
  const state = byId("settings-update-state");
  if (!state) return;
  const box = byId("settings-update");
  const current = update.current_version || model.app?.version || "";
  const when = (seconds) => seconds ? new Date(seconds * 1000).toLocaleString([], {dateStyle: "medium", timeStyle: "short"}) : "";
  let tone = "idle";
  let label = "NOT CHECKED";
  let detail = "Void Compass checks GitHub once when it starts.";
  if (update.checking) {
    tone = "busy"; label = "CHECKING…"; detail = "Asking GitHub for the latest release.";
  } else if (update.error && Number(update.failed_at || 0) >= Number(update.checked_at || 0)) {
    tone = "bad"; label = "CHECK FAILED"; detail = `${update.error}. Try again in a moment.`;
  } else if (update.available) {
    tone = "new"; label = `v${update.latest_version} AVAILABLE`;
    detail = `You have v${current}. Checked ${when(update.checked_at) || "this session"}.`;
  } else if (update.checked) {
    tone = "good"; label = "UP TO DATE"; detail = `v${current} is the latest release. Checked ${when(update.checked_at) || "this session"}.`;
  }
  box.dataset.tone = tone;
  state.textContent = label;
  text("settings-update-detail", detail);
  const check = document.querySelector("#settings-workspace [data-update-check]");
  if (check) {
    check.disabled = Boolean(update.checking);
    check.textContent = update.checking ? "CHECKING…" : "CHECK FOR UPDATES";
  }
  const view = byId("settings-update-view");
  if (view) view.hidden = !update.available;
}

function forgetUpdateDismissal() {
  try {
    Object.keys(sessionStorage).filter((key) => key.startsWith("voidcompass.update.dismissed.")).forEach((key) => sessionStorage.removeItem(key));
  } catch (_error) { /* storage can be unavailable */ }
}

// Asking again means the answer should show, even if it was dismissed.
document.addEventListener("click", (event) => {
  if (event.target.closest("[data-update-check]")) forgetUpdateDismissal();
  if (event.target.closest("[data-update-view]")) {
    forgetUpdateDismissal();
    renderUpdateNotice(model.update || {});
  }
});

function renderUpdateNotice(update = {}) {
  renderSettingsUpdate(update);
  const dialog = byId("release-update");
  if (!dialog) return;
  const latest = String(update.latest_version || "").trim();
  const dismissalKey = latest ? `voidcompass.update.dismissed.${latest}` : "";
  const dismissed = dismissalKey && sessionStorage.getItem(dismissalKey) === "1";
  if (!update.available || !latest || dismissed) {
    dialog.hidden = true;
    return;
  }
  dialog.dataset.version = latest;
  text("release-update-current", `INSTALLED v${update.current_version || model.app?.version || "—"}`);
  text("release-update-title", `VOID COMPASS v${latest} IS AVAILABLE`);
  text("release-update-summary", update.title || "A newer Void Compass release is ready on GitHub.");
  text("release-update-notes", update.notes || "Open the GitHub release page for downloads and the complete change log.");
  renderUpdateInstaller(update.installer || {});
  dialog.hidden = false;
}

// In-app update (5.5.2.5): INSTALL UPDATE downloads and checks the release,
// then RESTART TO UPDATE closes the app so the new version swaps itself in.
function renderUpdateInstaller(installer) {
  const install = byId("release-update-install");
  const open = byId("release-update-open");
  const progress = byId("release-update-progress");
  const state = installer.state || "idle";
  const mb = (bytes) => `${(Number(bytes || 0) / 1048576).toFixed(1)} MB`;
  // The last try to install this version didn't finish (the old version was kept): say why, and offer GitHub first.
  const lastFailed = Boolean(installer.last_failure) && state === "idle";
  install.hidden = !installer.can_install;
  open.classList.toggle("primary", !installer.can_install || lastFailed);
  install.disabled = state === "downloading" || state === "verifying";
  install.dataset.action = state === "ready" ? "restart_to_update" : "install_update";
  install.textContent = {downloading: "DOWNLOADING…", verifying: "CHECKING…", ready: "RESTART TO UPDATE", failed: "TRY AGAIN"}[state] || (lastFailed ? "TRY AGAIN" : "INSTALL UPDATE");
  progress.hidden = !installer.can_install || (state === "idle" && !lastFailed);
  progress.classList.toggle("failed", state === "failed" || lastFailed);
  const total = Number(installer.total || 0);
  const share = state === "ready" || state === "verifying" ? 1 : (total ? Math.min(1, Number(installer.received || 0) / total) : 0);
  byId("release-update-bar").style.width = `${Math.round(share * 100)}%`;
  text("release-update-status", {
    downloading: `DOWNLOADING ${mb(installer.received)}${total ? ` OF ${mb(total)}` : ""}`,
    verifying: "CHECKING THE DOWNLOAD AGAINST THE RELEASE CHECKSUMS",
    ready: "READY · VOID COMPASS WILL CLOSE, UPDATE ITSELF AND OPEN AGAIN. YOUR SETTINGS AND PROFILES ARE KEPT.",
    failed: `UPDATE FAILED: ${installer.error || "unknown error"}. NOTHING WAS CHANGED; YOU CAN STILL DOWNLOAD IT FROM GITHUB.`,
  }[state] || (lastFailed ? `THE LAST TRY DIDN'T INSTALL, SO THIS VERSION WAS KEPT: ${installer.last_failure}. TRY AGAIN, OR DOWNLOAD IT FROM GITHUB.` : ""));
}

function dismissUpdateNotice() {
  const dialog = byId("release-update");
  const version = String(dialog?.dataset.version || "");
  if (version) sessionStorage.setItem(`voidcompass.update.dismissed.${version}`, "1");
  if (dialog) dialog.hidden = true;
}

// The BGS tab lives in bgs.js.
function renderBgsWorkspace(data) {
  renderBgs(data, WORKSHOP_UI);
}

// The Trading tab lives in trading.js.
function renderTradingWorkspace(data) {
  renderTrading(data, WORKSHOP_UI);
}

// The Colonisation tab lives in colonisation.js.
function renderColonisationWorkspace(data) {
  renderColonisation(data, WORKSHOP_UI);
}

function renderPowerplayWorkspace(data) {
  renderPowerplayOperationsWorkspace(data, {
    byId, escapeHtml, workspaceMetrics, workspaceCard, workspaceTable, numeric, credits,
  });
}

function renderCarrierWorkspace(data) {
  const root = byId("carrier-workspace");
  const carrier = data.carrier || {};
  const carriers = data.carriers || [];
  const expedition = data.expedition || {};
  const route = expedition.route || [];
  const tools = data.tools || {};
  const discord = data.discord || {};
  const discordEvents = (discord.events || []).map((row) => `<span class="${row.enabled ? "enabled" : "disabled"}">${row.enabled ? "◆" : "◇"} ${escapeHtml(row.label)}</span>`).join("");
  const routeRows = route.map((row) => `<div class="carrier-stop${row.visited ? " visited" : ""}"><button data-ws-page="carrier" data-ws-op="mark" data-index="${row.index}" data-visited="${!row.visited}">${row.visited ? "✓" : "○"}</button><span><b>${String(row.index + 1).padStart(2, "0")} · ${escapeHtml(row.system)}</b><small>${row.distance === null ? "DISTANCE UNKNOWN" : `${numeric(row.distance, 1)} LY`} · ${row.fuel === null ? "FUEL UNKNOWN" : `${numeric(row.fuel)} T`} ${row.tank_after === null ? "" : `· TANK ${numeric(row.tank_after)} T`}${row.restock ? ` · REFILL ${numeric(row.restock)} T` : ""}</small></span><div><button data-ws-page="carrier" data-ws-op="move_stop" data-index="${row.index}" data-offset="-1">↑</button><button data-ws-page="carrier" data-ws-op="move_stop" data-index="${row.index}" data-offset="1">↓</button><button class="danger-action" data-ws-page="carrier" data-ws-op="delete_stop" data-index="${row.index}">×</button></div></div>`);
  const destinations = (expedition.requested || []).length ? expedition.requested : route.map((row) => row.system);
  const tritiumRows = workspaceTable([
    {label: "System", render: (row) => `<b>${escapeHtml(row.system)}</b><small>${escapeHtml(row.body)}</small>`},
    {label: "Signals", render: (row) => numeric(row.hotspots)},
    {label: "Ring", key: "ring_type"},
    {label: "Distance", render: (row) => row.distance === null ? "—" : `${numeric(row.distance, 1)} LY`},
    {label: "Arrival", render: (row) => row.arrival === null ? "—" : `${numeric(row.arrival)} LS`},
    {label: "Reserve", key: "reserve"},
    {label: "Actions", render: (row) => `<div class="table-actions"><button data-ws-page="carrier" data-ws-op="tritium_copy" data-result-index="${row.index}">COPY</button><button data-ws-page="carrier" data-ws-op="tritium_add" data-result-index="${row.index}">ADD</button><button data-ws-page="carrier" data-ws-op="tritium_open" data-result-index="${row.index}">VIEW</button></div>`},
  ], (tools.tritium_results || []).map((row, index) => ({...row, index})), "Search from a system to find known community-reported Tritium ring signals.");
  root.dataset.carrierId = carrier.id === null || carrier.id === undefined ? "" : String(carrier.id);
  const carrierSwitcher = carriers.length ? `<section class="carrier-switcher">${carriers.map((row) => `
    <button class="${row.active ? "active" : ""}" data-ws-page="carrier" data-ws-op="select_carrier" data-carrier-id="${escapeHtml(row.id)}">
      <span>${escapeHtml(row.kind || row.type || "CARRIER")}</span>
      <b>${escapeHtml(row.name || row.callsign || "UNKNOWN CARRIER")}</b>
      <small>${escapeHtml(row.callsign || "—")} · ${escapeHtml(row.system || "LOCATION UNKNOWN")} · ${escapeHtml(String(row.status || "idle").toUpperCase())}</small>
    </button>`).join("")}</section>${carrierRemoveRow(carriers.find((row) => row.active), data.remove_armed)}` : `<p class="workspace-empty carrier-empty">No personal or Squadron Carrier record has reached this profile yet.</p>`;
  root.classList.remove("loading-panel");
  root.innerHTML = `${carrierSwitcher}${workspaceMetrics([
    {label: "Carrier", value: carrier.name || "NO CARRIER DATA", detail: carrier.callsign || carrier.type || "JOURNAL AWAITING"},
    {label: "Location", value: carrier.system || "—", detail: carrier.status || "IDLE"},
    {label: "Tritium", value: `${numeric(carrier.fuel)} / ${numeric(carrier.fuel_capacity)} T`, detail: `${numeric(carrier.jump_range)} LY RANGE`},
    {label: "Cargo capacity", value: `${numeric(carrier.space_cargo)} T`, detail: `${numeric(carrier.space_free)} T FREE`},
  ])}<section class="workspace-grid carrier-grid">
    ${workspaceCard("CARRIER STATUS", `<div class="fact-list spacious"><div><span>DESTINATION</span><b>${escapeHtml(carrier.destination || "NO JUMP PLOTTED")}</b></div><div><span>DEPARTURE</span><b>${escapeHtml(carrier.departure || "—")}</b></div><div><span>DOCKING ACCESS</span><b>${escapeHtml(carrier.access || "—")}</b></div><div><span>BALANCE</span><b>${credits(carrier.balance)}</b></div><div><span>RESERVE</span><b>${credits(carrier.reserve)}</b></div><div><span>SQUADRON</span><b>${escapeHtml(carrier.squadron || "PERSONAL / UNKNOWN")}</b></div></div>`)}
    ${workspaceCard("FUEL READINESS", `<div class="fact-list spacious"><div><span>AVAILABLE</span><b>${numeric(data.readiness?.available_t)} T</b></div><div><span>ROUTE REQUIRED</span><b>${numeric(data.readiness?.tritium_required_t)} T</b></div><div><span>RESERVE</span><b>${numeric(data.readiness?.reserve_t)} T</b></div><div><span>DEFICIT</span><b class="${number(data.readiness?.deficit_t) > 0 ? "warn-text" : "ok-text"}">${numeric(data.readiness?.deficit_t)} T</b></div><div><span>INVENTORY SOURCE</span><b>${escapeHtml(data.inventory_source || "JOURNAL EVIDENCE")}</b></div></div>`)}
    ${workspaceCard("CARRIER EXPEDITION NAVIGATOR", `<div class="carrier-plan-form"><label>ROUTE NAME<input id="carrier-route-name" value="${escapeHtml(expedition.name || "Carrier expedition")}"></label><label>RESERVE TRITIUM<input id="carrier-route-reserve" type="number" min="0" max="25000" value="${number(expedition.reserve, 200)}"></label><label class="carrier-destinations">DESTINATIONS · ONE SYSTEM PER LINE<textarea id="carrier-route-systems">${escapeHtml(destinations.join("\n"))}</textarea></label></div><div class="workspace-actions wrap"><button class="primary" data-ws-page="carrier" data-ws-op="plot_route" ${tools.route_status === "working" ? "disabled" : ""}>${tools.route_status === "working" ? "PLOTTING…" : "PLOT WITH SPANSH"}</button><button data-ws-page="carrier" data-ws-op="save_route">SAVE MANUAL ROUTE</button><button data-ws-page="carrier" data-ws-op="update_route_details">SAVE DETAILS</button><button data-ws-page="carrier" data-ws-op="open_spansh_result" ${expedition.result_url ? "" : "disabled"}>OPEN RESULT</button><button class="danger-action" data-ws-page="carrier" data-ws-op="clear_route">DELETE ROUTE</button></div><div class="carrier-import"><input id="carrier-spansh-reference" placeholder="COMPLETED SPANSH RESULT URL OR UUID"><button data-ws-page="carrier" data-ws-op="import_route" ${tools.route_status === "working" ? "disabled" : ""}>IMPORT RESULT</button></div><p class="workspace-status ${escapeHtml(tools.route_status || "ready")}">${escapeHtml(tools.route_detail || "Carrier route service ready.")}</p>${workspaceRows(routeRows, "No Carrier expedition route saved.")}<div class="carrier-route-edit"><input id="carrier-add-system" placeholder="ADD ONE SYSTEM"><button data-ws-page="carrier" data-ws-op="add_stop">ADD STOP</button><button data-ws-page="carrier" data-ws-op="copy_next">COPY NEXT</button></div>`, `${route.filter((row) => row.visited).length}/${route.length} COMPLETE`, "carrier-expedition-card")}
    ${workspaceCard("DISCORD OPERATIONS", `<div class="carrier-discord-state ${discord.configured ? "configured" : "offline"}"><i></i><span><b>${discord.configured ? "WEBHOOK CONFIGURED" : "WEBHOOK NOT CONFIGURED"}</b><small>${escapeHtml(discord.carrier_kind || "PERSONAL FLEET CARRIER")} · PROFILE-AWARE</small></span></div><div class="carrier-discord-events">${discordEvents || "<span class='disabled'>◇ AUTOMATIC EVENTS UNAVAILABLE</span>"}</div><div class="carrier-discord-form"><label>PLANNED DESTINATION<input id="carrier-discord-destination" value="${escapeHtml(discord.destination_note || "")}" placeholder="OPTIONAL DESTINATION SHOWN IN STATUS POSTS"></label><label>LOCAL DEPARTURE TIME<input id="carrier-discord-departure" placeholder="18:30 OR 26/05 18:30"></label><label class="carrier-discord-note">OPERATOR NOTE<textarea id="carrier-discord-note" placeholder="OPTIONAL EXPEDITION OR CARRIER STATUS NOTE">${escapeHtml(discord.operator_note || "")}</textarea></label></div><p class="workspace-status ${escapeHtml(discord.status || "ready")}">${escapeHtml(discord.detail || "Carrier Discord operations ready.")}</p><div class="workspace-actions wrap"><button data-ws-page="carrier" data-ws-op="save_discord_details">SAVE POST DETAILS</button><button class="primary" data-ws-page="carrier" data-ws-op="discord_status" ${discord.configured ? "" : "disabled"}>POST CARRIER STATUS</button><button data-page="settings">CONFIGURE WEBHOOK</button></div>`, discord.configured ? "CONNECTED" : "SETUP REQUIRED")}
    ${workspaceCard("TRITIUM HOTSPOT FINDER", `<div class="tritium-search-form"><label>SEARCH FROM<input id="tritium-reference" value="${escapeHtml(carrier.system || "")}"></label><label>RANGE LY<input id="tritium-range" type="number" min="1" value="300"></label><button data-ws-page="carrier" data-ws-op="tritium_search" ${tools.tritium_status === "working" ? "disabled" : ""}>${tools.tritium_status === "working" ? "SEARCHING…" : "SEARCH SPANSH"}</button></div><p class="workspace-status ${escapeHtml(tools.tritium_status || "ready")}">${escapeHtml(tools.tritium_detail || "Search known community ring signals.")}</p>${tritiumRows}`, `${numeric((tools.tritium_results || []).length)} RESULTS`)}
    ${workspaceCard("CARGO EVIDENCE", workspaceTable([{label: "Commodity", key: "name"}, {label: "Quantity", render: (row) => `${numeric(row.count)} T`}, {label: "Symbol", key: "symbol"}], data.inventory || [], "No Carrier manifest baseline has been observed."), `${(data.inventory || []).length} COMMODITIES`)}
    ${workspaceCard("INSTALLED SERVICES", workspaceTable([{label: "Service", key: "role"}, {label: "Crew", key: "name"}, {label: "State", render: (row) => row.enabled ? "ACTIVE" : row.active ? "SUSPENDED" : "INACTIVE"}], data.services || [], "CarrierStats has not supplied service records."))}
    ${workspaceCard("TRADE ORDERS", workspaceTable([{label: "Commodity", key: "name"}, {label: "Side", key: "side"}, {label: "Quantity", key: "quantity"}, {label: "Price", render: (row) => credits(row.price_cr)}], data.orders || [], "No active Carrier trade orders."))}
    ${workspaceCard("JUMP HISTORY", workspaceTable([{label: "System", key: "system"}, {label: "When", key: "timestamp"}, {label: "Fuel", render: (row) => row.fuel === null ? "—" : `${numeric(row.fuel)} T`}], [...(data.jump_history || [])].reverse(), "Carrier jumps will be retained here."))}
  </section>`;
}


function achievementPercent(row) {
  return row.unlocked ? 100 : number(row.target) > 0
    ? clamp(number(row.current) * 100 / number(row.target)) : 0;
}

function achievementState(row) {
  if (row.unlocked) return "earned";
  return number(row.current) > 0 && number(row.target) > 0 ? "active" : "locked";
}

function achievementDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString(undefined, {
    timeZone: "UTC", day: "numeric", month: "short", year: "numeric",
  }).toUpperCase();
}

function achievementTile(row) {
  const state = achievementState(row);
  const percent = achievementPercent(row);
  const hasTarget = number(row.target) > 0;
  const current = Math.max(0, number(row.current));
  const target = Math.max(0, number(row.target));
  const progressText = row.unlocked ? "COMPLETE" : hasTarget
    ? `${numeric(Math.min(current, target))} / ${numeric(target)}` : "DISCOVERY MILESTONE";
  const earnedDate = achievementDate(row.unlocked_at);
  const symbol = String(row.category || "M").trim().slice(0, 2).toUpperCase();
  return `<article class="achievement-tile ${state}">
    <div class="achievement-tile-head"><span class="achievement-category-mark" aria-hidden="true">${escapeHtml(symbol)}</span><span class="achievement-tile-category">${escapeHtml(row.category || "Milestone")}</span><b>${numeric(row.points)} <small>PTS</small></b></div>
    <div class="achievement-tile-body"><span class="achievement-state"><i aria-hidden="true"></i>${state === "earned" ? "EARNED" : state === "active" ? "IN PROGRESS" : "UNDISCOVERED"}</span><h3>${escapeHtml(row.title || "Untitled milestone")}</h3><p>${escapeHtml(row.description || "Journal-driven commander milestone.")}</p></div>
    <div class="achievement-progress"><div><span>${progressText}</span><b>${hasTarget || row.unlocked ? `${numeric(percent)}%` : ""}</b></div><i role="progressbar" aria-label="${escapeHtml(row.title || "Milestone")} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(percent)}"><em style="width:${percent}%"></em></i></div>
    <footer><span>${state === "earned" ? `UNLOCKED${earnedDate ? ` · ${earnedDate}` : ""}` : state === "active" ? "JOURNAL PROGRESS" : "AWAITING JOURNAL EVENT"}</span><div>${row.unlocked ? "" : `<button type="button" data-ws-page="achievements" data-ws-op="manual_unlock" data-achievement-id="${escapeHtml(row.id)}">MARK EARNED</button>`}<button type="button" class="danger-action" data-ws-page="achievements" data-ws-op="reset" data-achievement-id="${escapeHtml(row.id)}" ${row.unlocked || current > 0 ? "" : "disabled"}>RESET</button></div></footer>
  </article>`;
}

function renderAchievementCatalogue(data) {
  const rows = Array.isArray(data.achievements) ? data.achievements : [];
  const categories = new Map();
  rows.forEach((row) => {
    const category = String(row.category || "Milestone");
    categories.set(category, (categories.get(category) || 0) + 1);
  });
  if (achievementUi.category !== "all" && !categories.has(achievementUi.category)) achievementUi.category = "all";
  const categoryOptions = [...categories].sort(([a], [b]) => a.localeCompare(b));
  byId("achievement-categories").innerHTML = [["all", rows.length], ...categoryOptions].map(([name, count]) => `<button type="button" data-achievement-category="${escapeHtml(name)}" aria-pressed="${achievementUi.category === name}">${name === "all" ? "ALL FIELDS" : escapeHtml(name)} <b>${numeric(count)}</b></button>`).join("");
  const search = achievementUi.search.trim().toLocaleLowerCase();
  const scoped = rows.filter((row) => (achievementUi.category === "all" || String(row.category || "Milestone") === achievementUi.category)
    && (!search || [row.title, row.description, row.category].some((value) => String(value || "").toLocaleLowerCase().includes(search))));
  const counts = {all: scoped.length, earned: 0, active: 0, locked: 0};
  scoped.forEach((row) => { counts[achievementState(row)] += 1; });
  byId("achievement-states").innerHTML = [["all", "ALL"], ["active", "IN PROGRESS"], ["earned", "EARNED"], ["locked", "UNDISCOVERED"]].map(([state, label]) => `<button type="button" data-achievement-state="${state}" aria-pressed="${achievementUi.status === state}">${label} <b>${numeric(counts[state])}</b></button>`).join("");
  const filtered = scoped.filter((row) => achievementUi.status === "all" || achievementState(row) === achievementUi.status);
  const originalOrder = new Map(rows.map((row, index) => [row.id, index]));
  filtered.sort((a, b) => {
    if (achievementUi.sort === "points") return number(b.points) - number(a.points) || (originalOrder.get(a.id) || 0) - (originalOrder.get(b.id) || 0);
    if (achievementUi.sort === "recent") return String(b.unlocked_at || "").localeCompare(String(a.unlocked_at || "")) || (originalOrder.get(a.id) || 0) - (originalOrder.get(b.id) || 0);
    if (achievementUi.sort === "progress") {
      const rank = {active: 0, earned: 1, locked: 2};
      const difference = rank[achievementState(a)] - rank[achievementState(b)];
      if (difference) return difference;
      if (achievementState(a) === "active") return achievementPercent(b) - achievementPercent(a) || number(b.current) - number(a.current);
      if (a.unlocked && b.unlocked) return String(b.unlocked_at || "").localeCompare(String(a.unlocked_at || ""));
    }
    return (originalOrder.get(a.id) || 0) - (originalOrder.get(b.id) || 0);
  });
  const visible = filtered.slice(0, achievementUi.visible);
  byId("achievement-results").textContent = `${numeric(filtered.length ? visible.length : 0)} OF ${numeric(filtered.length)} MILESTONES`;
  byId("achievement-grid").innerHTML = visible.map(achievementTile).join("") || `<div class="achievement-empty"><span aria-hidden="true">◇</span><b>${rows.length ? "NO MILESTONES MATCH" : "CATALOGUE UNAVAILABLE"}</b><p>${rows.length ? "Try another field, status or search term." : "The milestone catalogue could not be loaded for this profile."}</p></div>`;
  const more = byId("achievement-more");
  more.hidden = visible.length >= filtered.length;
  more.textContent = `SHOW MORE · ${numeric(filtered.length - visible.length)} REMAINING`;
}

function renderAchievementsWorkspace(data) {
  const root = byId("achievements-workspace");
  const rows = Array.isArray(data.achievements) ? data.achievements : [];
  const total = Math.max(0, number(data.total));
  const unlocked = Math.max(0, Math.min(total, number(data.unlocked)));
  const percent = total ? clamp(unlocked * 100 / total) : 0;
  const active = rows.filter((row) => achievementState(row) === "active")
    .sort((a, b) => achievementPercent(b) - achievementPercent(a) || number(a.target) - number(b.target))[0];
  const latest = rows.filter((row) => row.unlocked)
    .sort((a, b) => String(b.unlocked_at || "").localeCompare(String(a.unlocked_at || "")))[0];
  const activePercent = active ? achievementPercent(active) : 0;
  root.classList.remove("loading-panel");
  root.innerHTML = `<div class="achievement-dashboard">
    <section class="achievement-overview" aria-label="Commander achievement record">
      <div class="achievement-overview-head"><span>VOID COMPASS <i>／</i> COMMANDER RECORD</span><b class="${data.enabled ? "" : "paused"}">${data.enabled ? "TRACKING ACTIVE" : "TRACKING PAUSED"}</b></div>
      <div class="achievement-overview-main"><div class="achievement-dial" style="--achievement-complete:${percent}%" role="img" aria-label="${numeric(percent, 1)} percent of milestones earned"><div><strong>${numeric(percent, 1)}<small>%</small></strong><span>COMPLETE</span></div></div><div class="achievement-overview-copy"><span class="achievement-kicker">FIELD HONOURS</span><h3>Your journey, recorded.</h3><p>Every discovery, expedition and hard won first adds to this commander record.</p><div class="achievement-overview-count"><strong>${numeric(unlocked)}</strong><span>OF ${numeric(total)}<br>MILESTONES EARNED</span></div></div></div>
      <div class="achievement-overview-stats"><div><span>ACHIEVEMENT POINTS</span><strong>${numeric(data.points)}</strong></div><div><span>IN PROGRESS</span><strong>${numeric(rows.filter((row) => achievementState(row) === "active").length)}</strong></div><div><span>FIELDS OF DISCOVERY</span><strong>${numeric((data.categories || []).length)}</strong></div></div>
    </section>
    <div class="achievement-side"><section class="achievement-spotlight"><span class="achievement-kicker">NEXT ON THE HORIZON</span><div class="achievement-spotlight-emblem" aria-hidden="true">✦</div><h3>${escapeHtml(active?.title || "The next milestone awaits")}</h3><p>${escapeHtml(active?.description || "Keep exploring. Your journal will chart the way to the next unlock.")}</p><div class="achievement-spotlight-progress"><span>${active ? `${numeric(Math.max(0, number(active.current)))} / ${numeric(Math.max(0, number(active.target)))}` : "NO ACTIVE MILESTONE"}</span><b>${active ? `${numeric(activePercent)}%` : ""}</b></div><i class="achievement-spotlight-bar"><em style="width:${activePercent}%"></em></i></section>
      <section class="achievement-latest"><span class="achievement-kicker">LATEST UNLOCK</span><strong>${escapeHtml(latest?.title || "Your story starts here")}</strong><small>${latest ? `${escapeHtml(latest.category || "MILESTONE")} · ${numeric(latest.points)} PTS${achievementDate(latest.unlocked_at) ? ` · ${achievementDate(latest.unlocked_at)}` : ""}` : "Earn a milestone to begin your record."}</small></section></div>
    <section class="achievement-preferences" aria-label="Achievement settings"><div><span>RECORD SIGNALS</span><small>Profile settings for progress tracking and unlock notices.</small></div><div class="achievement-preference"><span><i class="${data.enabled ? "on" : ""}"></i>TRACKING ${data.enabled ? "ON" : "OFF"}</span><button type="button" data-ws-page="achievements" data-ws-op="set_enabled" data-enabled="${!data.enabled}">${data.enabled ? "PAUSE" : "RESUME"}</button></div><div class="achievement-preference"><span><i class="${data.notifications_enabled ? "on" : ""}"></i>UNLOCK NOTICES ${data.notifications_enabled ? "ON" : "OFF"}</span><button type="button" data-ws-page="achievements" data-ws-op="set_notifications" data-enabled="${!data.notifications_enabled}">${data.notifications_enabled ? "MUTE" : "ENABLE"}</button></div></section>
    <section class="achievement-archive" aria-label="Achievement catalogue"><div class="achievement-archive-head"><div><span class="achievement-kicker">THE ARCHIVE</span><h3>Milestone catalogue</h3><p>Follow the milestones still ahead, or revisit what you have earned.</p></div><span id="achievement-results" role="status" aria-live="polite"></span></div>
      <div class="achievement-catalogue-controls"><label for="achievement-filter">FIND A MILESTONE<input id="achievement-filter" type="search" autocomplete="off" placeholder="Search title, field or description" value="${escapeHtml(achievementUi.search)}"></label><label for="achievement-sort">ORDER BY<select id="achievement-sort"><option value="progress" ${achievementUi.sort === "progress" ? "selected" : ""}>Closest progress</option><option value="catalogue" ${achievementUi.sort === "catalogue" ? "selected" : ""}>Catalogue order</option><option value="recent" ${achievementUi.sort === "recent" ? "selected" : ""}>Recently earned</option><option value="points" ${achievementUi.sort === "points" ? "selected" : ""}>Highest points</option></select></label></div>
      <div id="achievement-categories" class="achievement-categories" role="group" aria-label="Filter by field"></div><div id="achievement-states" class="achievement-states" role="group" aria-label="Filter by status"></div><div id="achievement-grid" class="achievement-grid"></div><button id="achievement-more" type="button" class="achievement-more"></button>
    </section>
  </div>`;
  renderAchievementCatalogue(data);
}


const SETTINGS_SECTIONS = [
  {id: "journal", title: "Journal & files", heading: "Journal & files", category: "FLIGHT RECORDS", detail: "Connect your flight journals and screenshots. Every discovery begins with a good record."},
  {id: "appearance", title: "Appearance", heading: "Make yourself at home", category: "PRESENTATION", detail: "Choose your palette, find a comfortable text size and make the deck your own."},
  {id: "flight", title: "Flight & exploration", heading: "Flight & exploration", category: "FIELD PREFERENCES", detail: "Tune the helpers that travel with you, from fuel warnings to your next expedition."},
  // Helm: Elite's own controls, edited, checked and backed up.
  {id: "controls", title: "Helm", heading: "Take the helm", category: "CONTROLS", detail: "Elite's controls on every device: checked, edited, and your control files backed up before anything changes. Void Compass's own keys are in Shortcuts."},
  // Void Compass's own keys, out of Helm into a section of their own (they were hard to find there).
  {id: "hotkeys", title: "Shortcuts", heading: "Keys of your own", category: "SHORTCUTS", detail: "Void Compass's own keys, on the keyboard or a controller button: overlays and their groups, your companion, music, Rhino rigs, expeditions and more. Elite's own controls are in Helm."},
  {id: "voice", title: "Voice", heading: "Say the word", category: "VOICE CONTROL", detail: "Talk to your companion by voice, and let it work the ship: maps, gear, lights, pips and more, with Elite's own keys."},
  {id: "galnet", title: "Galnet", heading: "A signal from the Bubble", category: "NEWS RELAY", detail: "Choose how often the news arrives and how headlines move through your deck."},
  {id: "integrations", title: "Integrations", heading: "Connections you choose", category: "EXTERNAL SERVICES", detail: "Manage community services, sharing and your local API. Each connection has its own controls."},
  {id: "diagnostics", title: "Diagnostics & recovery", heading: "Keep the compass steady", category: "SYSTEM CARE", detail: "Check the runtime, collect a useful report and look after this commander's local history."},
  {id: "updates", title: "Updates", heading: "Ready for the next leg", category: "RELEASE CHANNEL", detail: "Your installed version, the latest check and a clear path to the next release."},
  // 5.8.7: plugins, turned on and off here, each showing what it asks for first.
  {id: "plugins", title: "Plugins", heading: "Bring your own", category: "EXTENSIONS", detail: "Plugins add their own pages, overlays and crew lines. Each runs sandboxed and does only what you allow it."},
  // 5.9.1: Pocket Deck, out of Integrations into a section of its own: it's yours, not a service.
  {id: "pocket", title: "Pocket Deck", heading: "A second screen", category: "YOUR DEVICES", detail: "A screen for what you're doing, on your second monitor, or on a phone, a tablet or another computer at home."},
].sort((a, b) => a.title.localeCompare(b.title, "en"));
let settingsSection = "journal";
let settingsSaveSequence = 0;
const settingsPendingSaves = new Map();

const settingSearchText = (...parts) => escapeHtml(parts.filter(Boolean).join(" ").toLocaleLowerCase());

// Native schematics stay sharp when the deck's text or window scale changes.
function settingsIcon(id) {
  const paths = {
    journal: '<path d="M6 3h10l3 3v15H6zM15 3v5h4M9 12h7M9 16h5"/>',
    appearance: '<path d="M3 6h18M3 12h18M3 18h18"/><path d="M7 3v6M16 9v6M10 15v6" stroke-width="3"/>',
    flight: '<path d="m12 2 9 18-9-4-9 4zM12 2v14"/>',
    plugins: '<path d="M9 3v4M15 3v4M6 7h12v5a6 6 0 0 1-12 0zM12 18v3"/>',
    pocket: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M10 5h4M11 18h2"/>',
    hotkeys: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h2m3 0h2m3 0h2M5 13h2m3 0h2m3 0h4M7 16h10"/>',
    controls: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
    galnet: '<path d="M12 5v15M7 20h10M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/><circle cx="12" cy="10" r="2"/>',
    integrations: '<rect x="8" y="8" width="8" height="8"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3"/>',
    diagnostics: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
    voice: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    updates: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  };
  return `<svg class="settings-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[id] || paths.journal}</svg>`;
}

// Settings › Hotkeys' groups (5.7.3), in order; the server says which each shortcut is in.
const HOTKEY_GROUPS = [["overlays", "OVERLAYS"], ["controls", "OVERLAY CONTROLS"], ["navigation", "NAVIGATION"],
  ["rhino", "RHINO, RIGS AND SURVEY"], ["field", "EXPEDITIONS AND COLONIES"], ["watcher", "COMPANION"], ["music", "MUSIC"]];
let hotkeyFilter = (() => {
  try { return window.localStorage.getItem("voidcompass.settings.hotkeyFilter") || "all"; } catch (_error) { return "all"; }
})();

// Settings › Hotkeys' filter: all, bound, clashes or free (the rows stay in the page, for its search).
function applyHotkeyFilter() {
  // Settings › Shortcuts.
  const panel = document.querySelector('[data-settings-panel="hotkeys"]');
  if (!panel) return;
  panel.querySelectorAll(".hotkey-row").forEach((row) => {
    const shown = hotkeyFilter === "all" || (hotkeyFilter === "clashes" ? row.dataset.hotkeyClash === "1"
      : row.dataset.hotkeyState === hotkeyFilter);
    row.classList.toggle("filtered-out", !shown);
  });
  panel.querySelectorAll(".settings-group").forEach((group) => {
    const rows = [...group.querySelectorAll(".hotkey-row")];
    group.classList.toggle("filtered-out", rows.length > 0 && rows.every((row) => row.classList.contains("filtered-out")));
  });
  panel.querySelectorAll("[data-hotkey-filter]").forEach((button) =>
    button.setAttribute("aria-pressed", String(button.dataset.hotkeyFilter === hotkeyFilter)));
}

let voiceFilter = "all";
let voiceSearch = "";
const voiceOpenEditors = new Set();
const voiceActiveTabs = new Map();
function applyVoiceFilter() {
  const panel = document.querySelector('[data-settings-panel="voice"]');
  if (!panel) return;
  let shown = 0;
  panel.querySelectorAll(".voice-command").forEach((row) => {
    const matches = (voiceFilter === "all" || (voiceFilter === "custom" ? row.dataset.custom === "true"
      : voiceFilter === "edited" ? row.dataset.edited === "true" : voiceFilter === "disabled" ? row.dataset.commandEnabled === "false"
      : voiceFilter === "missing" ? row.dataset.state !== "ready" : row.dataset.state !== "none" && row.dataset.commandEnabled !== "false"))
      && (row.dataset.voiceSearch || "").includes(voiceSearch.toLowerCase().trim());
    row.classList.toggle("voice-filtered", !matches);
    if (matches) shown++;
  });
  panel.querySelectorAll(".settings-group").forEach((group) => {
    const rows = [...group.querySelectorAll(".voice-command")];
    group.classList.toggle("voice-filtered", rows.length > 0 && rows.every((row) => row.classList.contains("voice-filtered")));
  });
  panel.querySelectorAll("[data-voice-filter]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.voiceFilter === voiceFilter)));
  if (byId("voice-filter-empty")) byId("voice-filter-empty").hidden = shown > 0;
}

let sequenceUi = {state: {status: "idle"}, draft: "", stamp: "", timer: 0, fetching: false};

function sequenceRecorderContent() {
  const state = sequenceUi.state;
  if (state.status === "saved") return '<header><b>SEQUENCE RECORDER</b><span>SAVED</span></header><p role="status">Recorded sequence saved. Start another recording from any sequence editor.</p>';
  const active = ["armed", "recording"].includes(state.status);
  const review = state.status === "review";
  return `<header><b>CAPTURE & REVIEW</b><span>${escapeHtml(state.status.toUpperCase())}</span></header><p>Choose RECORD beside a sequence, switch to Elite and perform the steps. Return here to stop. Keyboard keys and controller buttons use Elite’s bindings; axes and mouse movement are not recorded.</p>${state.target ? `<p><b>${escapeHtml(state.target === "new" ? "New custom command" : state.target)}</b> · ${escapeHtml({ship: "Ship", srv: "SRV", foot: "On foot"}[state.place] || "")}</p>` : ""}<p role="status">${escapeHtml(state.note || "Actions are assigned automatically from Elite’s bindings and the current panel. Review or change a suggested action before using it. Saved steps stay unchanged until then; app hotkeys and automatic ship commands pause during recording.")}</p>${active ? '<button type="button" data-sequence-stop>STOP RECORDING</button>' : ""}${(state.events || []).length ? `<ol class="sequence-recorded-inputs">${state.events.map((event) => `<li><span>${escapeHtml(event.input)} · ${numeric(event.seconds, 2)} s${event.focus > 0 ? ` · panel ${event.focus}` : ""}</span><label>Elite action<select data-sequence-choice="${event.index}"${review ? "" : " disabled"}>${event.choice ? "" : '<option value="">Choose the intended action…</option>'}${event.actions.map((action) => `<option value="${escapeHtml(action.action)}"${event.choice === action.action ? " selected" : ""}>${escapeHtml(action.label)} · ${escapeHtml(action.action)}${action.playable ? "" : " · NEEDS KEYBOARD BINDING"}</option>`).join("")}<option value="skip"${event.choice === "skip" ? " selected" : ""}>Skip this input</option></select></label>${event.match_note ? `<small class="sequence-match-note">${escapeHtml(event.match_note)}. Change the action above if needed.</small>` : ""}</li>`).join("")}</ol>` : ""}${review ? `<label class="sequence-preview">REVIEW STEPS<textarea id="sequence-recording-preview" rows="7" spellcheck="false">${escapeHtml(sequenceUi.draft)}</textarea></label>${(state.errors || []).map((error) => `<p class="elite-error" role="alert">${escapeHtml(error)}</p>`).join("")}<p>Recorded panel keys add focus checks. Elite remembers its tabs and highlighted contacts: record from the same starting panel and return it to that state. Timings include playback’s minimum key gaps; review them before use.</p><button type="button" data-sequence-use${state.can_use ? "" : " disabled"}>${state.target === "new" ? "USE IN NEW COMMAND" : "USE & SAVE SEQUENCE"}</button>` : ""}${state.id && state.status !== "discarded" ? '<button type="button" data-sequence-discard>DISCARD RECORDING</button>' : ""}`;
}

function paintSequenceRecorder() {
  const state = sequenceUi.state;
  const active = ["armed", "recording"].includes(state.status);
  document.querySelectorAll("[data-sequence-inline]").forEach((inline) => {
    inline.hidden = inline.dataset.sequenceInline !== state.target || ["idle", "discarded", "saved"].includes(state.status);
    if (inline.hidden) return;
    const count = (state.events || []).length;
    const note = `${state.status.toUpperCase()} · ${count} ${count === 1 ? "input" : "inputs"} captured. ${state.note || ""}`;
    const status = inline.querySelector("[role=status]");
    if (status.textContent !== note) status.textContent = note;
    inline.querySelector("[data-sequence-stop]").hidden = !active;
    inline.querySelector("[data-sequence-review]").hidden = active;
  });
  const box = byId("sequence-recorder");
  if (!box) return;
  const stamp = JSON.stringify(sequenceUi.state);
  if (box.dataset.stamp === stamp) return;
  box.innerHTML = sequenceRecorderContent();
  box.dataset.stamp = stamp;
}

function sequenceInlineStatus(target) {
  return `<div class="sequence-inline-status" data-sequence-inline="${escapeHtml(target)}" hidden><p role="status" aria-live="polite"></p><div class="sequence-actions"><button type="button" data-sequence-stop>STOP RECORDING</button><button type="button" data-sequence-review hidden>REVIEW RECORDING</button></div></div>`;
}

function returnToRecordedSequence(state) {
  if (state.status !== "saved" || sequenceUi.returnedId === state.id) return;
  const input = [...document.querySelectorAll("[data-ship-macro]")].find((item) => item.dataset.shipMacro === state.target);
  if (!input) return;
  const row = input.closest(".voice-command");
  voiceOpenEditors.add(row.dataset.voiceRow);
  voiceActiveTabs.set(row.dataset.voiceRow, state.target);
  row.querySelector(".voice-editor").hidden = false;
  const edit = row.querySelector("[data-voice-edit]");
  edit.setAttribute("aria-expanded", "true"); edit.textContent = "CLOSE EDITOR";
  row.querySelectorAll("[data-voice-editor]").forEach((editor) => { editor.hidden = editor.dataset.voiceEditor !== state.target; });
  row.querySelectorAll("[data-voice-tab]").forEach((tab) => tab.setAttribute("aria-pressed", String(tab.dataset.voiceTab === state.target)));
  const newForm = byId("voice-command-new")?.querySelector(".voice-definition");
  if (newForm?.dataset.recordingId === state.id) byId("voice-command-new").hidden = true;
  input.focus({preventScroll: true});
  input.scrollIntoView({block: "nearest"});
  sequenceUi.returnedId = state.id;
  showToast("Recorded sequence saved.");
}

async function sequenceLive() {
  if (sequenceUi.fetching) return sequenceUi.fetching;
  window.clearTimeout(sequenceUi.timer);
  sequenceUi.timer = 0;
  if (!byId("sequence-recorder")) return;
  sequenceUi.fetching = (async () => {
    try {
      const response = await fetch(apiUrl("/api/data/sequence-recording"), {cache: "no-store"});
      if (response.ok) {
        const state = await response.json();
        const stamp = JSON.stringify([state.id, state.events, state.steps, state.status]);
        if (stamp !== sequenceUi.stamp) {
          sequenceUi.draft = (state.steps || []).join("\n");
          sequenceUi.stamp = stamp;
        }
        sequenceUi.state = state;
        paintSequenceRecorder();
        returnToRecordedSequence(state);
      }
    } catch (_error) {
      // A pending command or refresh can finish before the next poll.
    } finally {
      sequenceUi.fetching = false;
      if (byId("sequence-recorder")) sequenceUi.timer = window.setTimeout(sequenceLive, ["armed", "recording"].includes(sequenceUi.state.status) ? 250 : 1000);
    }
  })();
  return sequenceUi.fetching;
}

async function sequenceControl(operation, payload = {}) {
  const accepted = await command("workspace", {page: "settings", operation, record_id: sequenceUi.state.id, ...payload});
  if (!accepted) showToast("The recorder could not do that. Check its status and try again.");
  await sequenceLive();
}

async function useSequenceRecording() {
  const id = sequenceUi.state.id;
  const draft = byId("sequence-recording-preview")?.value || "";
  await sequenceLive();
  const state = sequenceUi.state;
  if (state.id !== id || !state.can_use) { showToast("Review the current recording before using it."); return; }
  if (state.target === "new") {
    const box = byId("voice-command-new");
    if (box.hidden) { showToast("Open Add command first, then use the recording."); return; }
    const form = box.querySelector(".voice-definition");
    form.dataset.recordedProfile = state.profile;
    form.dataset.recordingId = state.id;
    form.querySelector('[data-command-field="sequence"]').value = draft;
    form.querySelectorAll("[data-command-place]").forEach((input) => { input.checked = input.dataset.commandPlace === state.place; });
    form.querySelector('[data-command-field="sequence"]').focus();
    showToast("Recording added. Review the name and phrases, then create the command.");
    return;
  }
  const input = [...document.querySelectorAll("[data-ship-macro]")].find((item) => item.dataset.shipMacro === state.target);
  if (!input) { showToast("This command is no longer available. Your saved steps have not changed."); return; }
  input.value = draft;
  if (await saveShipSequence(input, false, state.profile, id)) showToast("Recording applied; saving sequence…");
}

function voiceSequencePanels(editors, active, row) {
  if (!editors.length) return `<p class="input-note">This is a Void Compass action; it does not need an Elite key binding.${row.native?.kind === "uplink" ? " Keep {commodity} in the main phrase and each alias, for example ‘find prices for {commodity}’." : ""}</p>`;
  return `<h5>BOUND-ACTION SEQUENCES</h5><div class="voice-editor-tabs" role="group" aria-label="Choose a sequence">${editors.map((editor) => `<button type="button" data-voice-tab="${escapeHtml(editor.id)}" aria-pressed="${editor.id === active}">${escapeHtml(editor.where || "Ship")} · ${escapeHtml(editor.say)}</button>`).join("")}</div>${editors.map((editor) => `<div class="voice-sequence" data-voice-editor="${escapeHtml(editor.id)}"${editor.id !== active ? " hidden" : ""}><label>One step per line<textarea data-ship-macro="${escapeHtml(editor.id)}" aria-label="${escapeHtml(editor.say)} ${escapeHtml(editor.where || "")} sequence" rows="5" spellcheck="false">${escapeHtml((editor.sequence?.length ? editor.sequence : editor.default_sequence || []).join("\n"))}</textarea></label><small>Use a bound Elite action, ‘UI_Down x3’, ‘wait 0.5’, ‘hold UI_Select 1.2’, ‘focus FocusLeftPanel 2’ or ‘leave UI_Back 2’. Saves when you leave the field.</small><div class="sequence-actions"><button type="button" data-sequence-record="${escapeHtml(editor.id)}">RECORD IN ELITE</button><button type="button" data-ship-macro-reset="${escapeHtml(editor.id)}">RESTORE DEFAULT STEPS</button></div>${sequenceInlineStatus(editor.id)}${editor.error ? `<p role="alert">${escapeHtml(editor.error)}</p>` : ""}</div>`).join("")}`;
}

function voiceCommandFields(row = {}, creating = false) {
  const field = (key, title, value, multiline = false) => `<label>${title}${multiline ? `<textarea data-command-field="${key}" rows="3" spellcheck="false">${escapeHtml(value || "")}</textarea>` : `<input data-command-field="${key}" value="${escapeHtml(value || "")}" maxlength="${key === "phrase" ? 70 : key === "reply" ? 300 : 80}">`}</label>`;
  const custom = creating || row.custom;
  return `<div class="voice-definition" data-command-id="${escapeHtml(row.id || "")}"${creating ? ' data-command-new="true"' : ""}><div class="voice-definition-fields">${field("name", "DISPLAY NAME", row.name || row.say)}${field("phrase", "MAIN SPOKEN PHRASE", row.phrase || row.say)}${field("aliases", "ALIASES · ONE COMPLETE PHRASE PER LINE", (row.aliases || []).join("\n"), true)}${field("group", "GROUP", row.group || "Custom commands")}${custom ? field("reply", "WATCHER'S REPLY", row.reply || "Done.") : ""}</div><div class="voice-definition-options"><label><input type="checkbox" data-command-field="enabled"${row.enabled !== false ? " checked" : ""}> ENABLED</label>${custom ? `<fieldset><legend>AVAILABLE IN</legend>${[["ship", "Ship"], ["srv", "SRV"], ["foot", "On foot"]].map(([key, label]) => `<label><input type="checkbox" data-command-place="${key}"${(row.places || ["ship"]).includes(key) ? " checked" : ""}> ${label}</label>`).join("")}</fieldset>` : `<label><input type="checkbox" data-command-field="keep_defaults"${row.keep_defaults !== false ? " checked" : ""}> ALSO ACCEPT ORIGINAL BUILT-IN PHRASES</label>`}</div>${creating ? field("sequence", "DEFAULT SEQUENCE · ONE BOUND ACTION PER LINE", "UI_Select", true) + `<div class="sequence-actions"><label>RECORD FOR<select id="sequence-new-place"><option value="ship">Ship</option><option value="srv">SRV</option><option value="foot">On foot</option></select></label><button type="button" data-sequence-record="new">RECORD IN ELITE</button></div>${sequenceInlineStatus("new")}` : ""}<p class="input-note">The display name labels the command. Say its main phrase or an alias. Names and phrases save together; sequence edits below save when you leave the field.</p><div class="voice-definition-actions"><button type="button" data-command-save>${creating ? "CREATE COMMAND" : "SAVE NAME & PHRASES"}</button>${creating ? '<button type="button" data-command-cancel>CANCEL</button>' : custom ? '<button type="button" class="danger-action" data-command-delete>DELETE CUSTOM COMMAND</button>' : '<button type="button" data-command-restore>RESTORE NAME & PHRASES</button>'}</div><p class="voice-definition-note" role="status"></p>${settingFlag()}</div>`;
}

async function saveVoiceCommand(root, operation = "save") {
  const ship = model.workspace?.data?.voice?.ship || {};
  const definitions = JSON.parse(JSON.stringify(ship.definitions || {}));
  const id = root.dataset.commandId;
  if (operation === "delete" || operation === "restore") delete definitions[id];
  else {
    const value = {...(definitions[id] || {})};
    root.querySelectorAll("[data-command-field]").forEach((input) => {
      const key = input.dataset.commandField;
      value[key] = input.type === "checkbox" ? input.checked : ["aliases", "sequence"].includes(key)
        ? input.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : input.value.trim();
    });
    const places = [...root.querySelectorAll("[data-command-place]:checked")].map((input) => input.dataset.commandPlace);
    if (root.querySelector("[data-command-place]")) value.places = places;
    definitions[id] = value;
  }
  root.querySelector(".voice-definition-note").textContent = "Saving command…";
  await saveSettings({watcher_ship_commands: definitions}, [root], {revert: () => {
    if (root.isConnected) root.querySelector(".voice-definition-note").textContent = "Not saved. Check the message above, then correct the fields and try again.";
  }, recordedProfile: root.dataset.recordedProfile, recordingId: root.dataset.recordingId, recordedCommandId: id});
}

const SETTINGS_GROUP_NOTES = {
  "TALK BY VOICE": "Hold your talk key, speak, let go: it carries out a command or answers from your ship’s systems.",
  "SHIP COMMANDS": "It presses Elite's own keys, from your bindings, when you ask. Status.json tells it what's done already.",
  "WHAT YOU CAN SAY": "A few of the ways to say each. Typed or spoken, please and thank you included.",
  INPUT: "What Void Compass listens to, and the bindings Elite already uses.",
  OVERLAYS: "Show or hide each overlay, wherever you are.",
  "OVERLAY CONTROLS": "Overlay Studio, every overlay at once, and the overlays' own options.",
  "COMPANION": "Call it, answer its questions, and push to talk.",
  MUSIC: "The music player, from anywhere.",
  "RIGS AND EXPEDITIONS": "Mark rigs as they go down, and places along an expedition.",
  JOURNAL: "The source of your flight history.", SCREENSHOTS: "Bring your captures into the journey.",
  THEME: "A different atmosphere, applied as soon as you choose it.", DISPLAY: "Comfortable reading, at your preferred scale.",
  FLIGHT: "Small helps for the next jump.", EXPEDITIONS: "Choose what matters on the long route.",
  HOME: "A familiar point to measure the distance from.", "COMMAND DECK": "How the dashboard follows your flight.",
  ACHIEVEMENTS: "Milestones earned along the way.", SHORTCUTS: "Show all of them, or just those bound, clashing with Elite, or free.",
  RELAY: "A connection to Frontier's Galnet feed.", "NEWS BAR": "Set the pace of your headlines.",
  EDSM: "Your exploration record in the community atlas.", INARA: "Your commander, ships and activity on Inara.",
  "RAVEN COLONIAL": "Keep your colonisation team in the loop.", BGS: "Online reference data for the background simulation.",
  TRADING: "Market and route searches when you ask for them.", EDDN: "Contribute the markets you visit to the network.",
  "LOCAL API": "Connect your own tools and devices.", DISCORD: "Carrier and expedition updates for your channel.",
  "ON YOUR TABLET": "Or a phone, or another computer at home. Just its address: no code, nothing to install.",
  "YOUR DEVICES": "Each pairs once with a code, and stays paired until you forget it.",
  DIAGNOSTICS: "Useful evidence when something needs attention.", RECOVERY: "Checkpoints for this commander, and backups of everything as Void Compass closes.",
  "JOURNAL CACHE": "Rebuild the local exploration archive from your journals.",
};

function settingFlag() {
  return `<em class="setting-flag" aria-live="polite"></em>`;
}

// The Rhino's surface commodities, each on or off: an off one isn't offered
// first on the Rhino page (it's still in the full list).
function rhinoCommoditySwitches(value, data) {
  const hidden = new Set(String(value.rhino_commodities_hidden || "").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean));
  const names = data.rhino_commodities || [];
  return settingNote("The surface commodities the Rhino finds. Ones you never mine are offered last on the Rhino page and drop out of its quick filters.")
    + names.map((name) => settingSwitch({label: name, detail: "", checked: !hidden.has(name.toLowerCase()),
      attrs: ` data-rhino-commodity="${escapeHtml(name)}"`})).join("");
}

function settingSwitch({key = "", id = "", label, detail = "", checked, attrs = ""}) {
  const target = key ? ` data-setting="${escapeHtml(key)}"` : "";
  return `<label class="setting-row switch" data-search="${settingSearchText(label, detail, key)}"><span class="setting-copy"><b>${escapeHtml(label)}</b>${detail ? `<small>${escapeHtml(detail)}</small>` : ""}</span><span class="setting-control"><input type="checkbox"${id ? ` id="${escapeHtml(id)}"` : ""}${target} ${checked ? "checked" : ""}${attrs}><i class="setting-switch" aria-hidden="true"></i></span>${settingFlag()}</label>`;
}

function settingSelect({key, label, detail = "", value, options, type = "text"}) {
  const choices = options.map(([option, text]) => `<option value="${escapeHtml(option)}" ${String(option) === String(value) ? "selected" : ""}>${escapeHtml(text)}</option>`).join("");
  return `<label class="setting-row" data-search="${settingSearchText(label, detail, key, options.map((item) => item[1]).join(" "))}"><span class="setting-copy"><b>${escapeHtml(label)}</b>${detail ? `<small>${escapeHtml(detail)}</small>` : ""}</span><span class="setting-control"><select data-setting="${escapeHtml(key)}" data-setting-type="${escapeHtml(type)}">${choices}</select></span>${settingFlag()}</label>`;
}

function settingText({key, id = "", label, detail = "", value, secret = false, browse = false, open = "", status = null, placeholder = ""}) {
  const chip = status ? `<span class="setting-status ${escapeHtml(status.tone)}">${escapeHtml(status.text)}</span>` : "";
  const tools = [
    browse ? `<button type="button" data-settings-browse="${escapeHtml(key)}">BROWSE</button>` : "",
    open ? `<button type="button" data-command="${escapeHtml(open)}" title="Open this folder">OPEN</button>` : "",
    secret ? `<button type="button" data-settings-reveal aria-pressed="false">SHOW</button>` : "",
  ].join("");
  const fieldId = id || `setting-${key}`;
  return `<div class="setting-row wide" data-search="${settingSearchText(label, detail, key)}"><label class="setting-copy" for="${escapeHtml(fieldId)}"><b>${escapeHtml(label)}</b>${detail ? `<small>${escapeHtml(detail)}</small>` : ""}</label>${chip}<span class="setting-control"><input id="${escapeHtml(fieldId)}" type="${secret ? "password" : "text"}" data-setting="${escapeHtml(key)}" value="${escapeHtml(value ?? "")}" placeholder="${escapeHtml(placeholder)}" autocomplete="off" spellcheck="false">${tools}</span>${settingFlag()}</div>`;
}

function settingActions(buttons, search = "") {
  return `<div class="setting-row actions" data-search="${settingSearchText(search)}">${buttons}</div>`;
}

// 5.9.1: the backups made as the app closes, newest first, each one RESTORE from going back at the next start.
function settingsBackups(backups = {}) {
  const rows = backups.rows || [];
  const when = (seconds) => seconds ? new Date(seconds * 1000).toLocaleString([], {dateStyle: "medium", timeStyle: "short"}) : "";
  const size = (bytes) => Number(bytes) >= 1e6 ? `${(Number(bytes) / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(Number(bytes || 0) / 1e3))} KB`;
  const why = {close: "as it closed", "before restore": "before a restore"};
  const status = backups.failed ? `<span class="setting-status bad">THE LAST ONE DIDN'T FINISH: ${escapeHtml(backups.failed)}</span>` : "";
  const chosen = rows.find((row) => row.name === backups.pending);
  const pending = backups.pending
    ? `<p class="settings-backups-pending"><span><b>${escapeHtml(chosen ? `The backup from ${when(chosen.created)}` : backups.pending)}</b> goes back the next time Void Compass starts.</span><button type="button" data-ws-page="settings" data-ws-op="backup_restore_cancel">DON'T PUT IT BACK</button></p>` : "";
  const list = rows.length
    ? `<ol class="settings-backups-list">${rows.map((row) => `<li${row.name === backups.pending ? ' class="pending"' : ""}><span><b>${escapeHtml(when(row.created))}</b><small>${escapeHtml([row.version ? `v${row.version}` : "", why[row.reason] || "", size(row.size)].filter(Boolean).join(" · "))}</small></span><button type="button" data-ws-page="settings" data-ws-op="backup_restore" data-name="${escapeHtml(row.name)}"${row.ok === false ? " disabled" : ""}>RESTORE</button></li>`).join("")}</ol>`
    : `<p class="settings-backups-empty">${backups.supported === false ? "The packaged app makes these, beside VoidCompass.exe." : "None yet. The first is made when Void Compass next closes."}</p>`;
  return `<div class="setting-row wide settings-backups" data-search="${settingSearchText("Backups restore backup put back", "app_backups")}"><span class="setting-copy"><b>Backups</b><small>The five newest, and the last one of each day before them. RESTORE puts one back the next time Void Compass starts; what's there then is backed up first.</small></span>${status}<div class="setting-control">${pending}${list}</div></div>`;
}

function settingNote(textValue, id = "") {
  return `<p class="setting-note"${id ? ` id="${escapeHtml(id)}"` : ""}>${escapeHtml(textValue)}</p>`;
}

// Settings › Pocket Deck (5.9.1, redone 5.9.2): its window on this PC; on your tablet, phone or another computer, by its
// address alone (or its QR code), with a code for new devices only where that's switched on; and who may press its buttons.
function pocketSettings(value, pocket) {
  const running = Boolean(pocket.running);
  const urls = Array.isArray(pocket.urls) ? pocket.urls : [];
  const asks = value.pocket_code === true;
  const status = running ? {tone: "good", text: `LISTENING ON PORT ${pocket.port}`} : pocket.error ? {tone: "bad", text: pocket.error} : null;
  const picture = (svg) => String(svg || "").startsWith("<svg") ? svg : "";
  const address = !running ? "" : urls.length ? `<div class="pocket-pairing" data-search="${settingSearchText("pocket deck address open browser qr phone tablet")}">
        <div class="pocket-qr" aria-label="QR code for its address">${picture(pocket.qr)}</div>
        <div class="pocket-code"><small>OPEN THIS ON YOUR TABLET</small><b class="pocket-address">${escapeHtml(urls[0])}</b>
          <span>Type it into the browser on any device on your home network, or point the device's camera at the QR code. ${asks ? "New devices are asked for a code." : "That's all: there's no code."}${urls.length > 1 ? ` If it doesn't open, try ${urls.slice(1).map(escapeHtml).join(" or ")}.` : ""}</span></div></div>`
    : settingNote("This PC isn't on a home network just now, so other devices can't reach it.");
  const pairing = asks ? pocket.pairing : null;
  const minutes = pairing ? Math.max(1, Math.ceil((Number(pairing.until) - Date.now() / 1000) / 60)) : 0;
  const pair = !running ? "" : pairing
    ? `<div class="pocket-pairing" data-search="${settingSearchText("pocket deck pair code qr phone tablet")}">
        <div class="pocket-qr" aria-label="QR code for the pairing link">${picture(pairing.qr)}</div>
        <div class="pocket-code"><small>PAIRING CODE</small><b>${escapeHtml(pairing.code)}</b>
          <span>Scan the QR code with the device's camera, or open ${escapeHtml(urls[0] || "the address above")} in its browser and type the code. It works once, for ${minutes} more minute${minutes === 1 ? "" : "s"}.</span>
          <button type="button" data-ws-page="settings" data-ws-op="pocket_pair_stop">STOP</button></div></div>`
    : settingActions('<button type="button" data-ws-page="settings" data-ws-op="pocket_pair">PAIR A DEVICE</button>', "pocket deck pair a device phone tablet");
  const devices = Array.isArray(pocket.devices) ? pocket.devices : [];
  const seen = (at) => {
    const minutes = Math.round((Date.now() / 1000 - Number(at || 0)) / 60);
    return !at ? "never" : minutes < 2 ? "just now" : minutes < 90 ? `${minutes} min ago` : minutes < 2880 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} days ago`;
  };
  const list = devices.length ? `<ul class="pocket-devices">${devices.map((row) => `<li><span><b>${escapeHtml(row.name)}</b><small>Last seen ${escapeHtml(seen(row.last_seen))}${row.address ? ` · ${escapeHtml(row.address)}` : ""}</small></span>
      <button type="button" data-pocket-forget="${escapeHtml(row.id)}">FORGET</button></li>`).join("")}</ul>` : "";
  const none = devices.length ? "" : settingNote(running ? "No devices paired yet." : "Switch it on above, then pair your tablet, phone or other computer here.");
  return settingGroup("ON THIS PC", settingActions('<button type="button" data-pocket-window>OPEN POCKET DECK</button>', "pocket deck second monitor window open this pc")
      + settingNote("A screen for what you're doing, made for a second monitor: on foot, in the Rhino, among asteroids and flying, with your companion beside it. It changes by itself as you step out, drive, mine, fight or dock. F11 fills the screen.")
      + settingSwitch({key: "pocket_window_at_start", label: "Open it with Void Compass", detail: "It comes back where you last put it.", checked: value.pocket_window_at_start === true}))
    + settingGroup("ON YOUR TABLET", settingSwitch({key: "pocket_enabled", label: "Open it on other devices", detail: "The same on your tablet, phone or another computer: open its address in the device's browser. Anyone on your home network can then see it and talk to your companion. Windows may ask to let Void Compass through its firewall: allow it on private networks.", checked: value.pocket_enabled === true}) + address
      + settingText({key: "pocket_port", id: "setting-pocket-port", label: "Port", detail: "Where it listens, 1024 to 65535. Keep 7390 unless another program uses it.", value: String(value.pocket_port ?? 7390), status})
      + settingSwitch({key: "pocket_code", label: "Ask new devices for a code", detail: "For a network you share with people you don't know. Each device then pairs once, with a code from here.", checked: asks}))
    + (asks ? settingGroup("YOUR DEVICES", pair + list + none) : "")
    + settingGroup("ITS BUTTONS", settingActions('<button type="button" data-page="settings" data-settings-section="controls" data-helm-tab="pocket">CHOOSE THEM IN HELM</button>', "pocket deck buttons keys helm landing gear lights pips press elite controls")
      + settingNote(`A row under each screen: landing gear, lights, shield, medkit, the maps and more, and the power pips. They press Elite's own controls, so the buttons, their keys and who may press them are all in Helm. ${({all: "Now: on this PC and your other devices.", off: "Now: off."})[value.pocket_buttons] || "Now: on this PC only."}`));
}

// The deck's sounds (deck-sounds.js): on or off, how loud, a TRY for each, and your own files in place of ours.
function soundSettings(value) {
  const yours = Object.keys(soundsConfig().files || {});
  const tries = SOUND_CUES.map(([cue, label]) => `<button type="button" data-sound-try="${cue}" title="${yours.includes(cue) ? "Your own file" : "Made by the deck"}">${escapeHtml(label.toUpperCase())}${yours.includes(cue) ? " ★" : ""}</button>`).join("");
  return settingSwitch({key: "deck_sounds", label: "Deck sounds", detail: "A soft click on the deck's buttons, and a short sound for the drive charging, the jump, the arrival, a first discovery, life, danger, a target lock, and Guardian or Thargoid signals. Off until you turn it on.", checked: value.deck_sounds === true})
    + settingSelect({key: "deck_sounds_volume", label: "Sound volume", detail: "How loud the deck's sounds are.", value: number(value.deck_sounds_volume, 50), options: [[10, "10%"], [25, "25%"], [50, "50%"], [75, "75%"], [100, "100%"]], type: "number"})
    + settingActions(tries, "sounds try hear click lock alert jump arrival discovery bio guardian thargoid")
    + settingNote(`Your own sounds: put a sound file named for its cue (${SOUND_CUES.map(([cue]) => cue).join(", ")}; .mp3, .wav or .ogg) in the sounds folder beside the app, and it plays instead of ours.${yours.length ? ` Yours: ${yours.join(", ")} (★).` : ""}`)
    + settingActions('<button type="button" data-command="open_sounds">OPEN SOUNDS FOLDER</button>', "sounds folder own files");
}

function settingGroup(title, body) {
  const note = SETTINGS_GROUP_NOTES[title.toUpperCase()];
  return `<div class="settings-group" data-settings-group="${layoutSlug(title)}"><header class="settings-group-head"><h4>${escapeHtml(title)}</h4>${note ? `<p>${escapeHtml(note)}</p>` : ""}</header>${body}</div>`;
}

function settingsSummaries(data) {
  const value = data.values || {};
  const journal = data.paths?.journal || {};
  const galnet = data.galnet || {};
  const bound = (data.hotkeys || []).filter((row) => row.value).length;
  const buttonsBound = Object.keys(data.controllers?.buttons || {}).length;
  const pocketDevices = (data.pocket?.devices || []).length;
  return {
    journal: journal.exists ? `JOURNAL LINKED · ${numeric(journal.logs)} LOGS` : "JOURNAL FOLDER NOT FOUND",
    appearance: String(data.theme_editor?.name || "Void Cyan").toUpperCase(),
    flight: `LOW FUEL AT ${Math.round(number(value.low_fuel_threshold_pct, .25) * 100)}%`,
    hotkeys: value.overlay_hotkeys_enabled ? `${numeric(bound)} KEY${bound === 1 ? "" : "S"} · ${numeric(buttonsBound)} BUTTON${buttonsBound === 1 ? "" : "S"}` : "HOTKEYS OFF",
    voice: `${data.voice?.listen?.enabled ? "VOICE ON" : "VOICE OFF"} · ${data.voice?.ship?.enabled === false ? "COMMANDS OFF" : `${numeric(data.voice?.ship?.ready)} OF ${numeric(data.voice?.ship?.total)} COMMANDS READY`}`,
    galnet: value.galnet_enabled ? `${String(galnet.status || "standby").toUpperCase()} · ${numeric((galnet.articles || []).length)} DISPATCHES` : "RELAY OFF",
    integrations: [value.edsm_upload_enabled ? "EDSM ON" : "EDSM OFF", value.inara_upload_enabled ? "INARA ON" : "INARA OFF", value.eddn_market_upload_enabled ? "EDDN ON" : "EDDN OFF", value.api_enabled ? "API ON" : "API OFF", value.stream_chat_enabled ? "CHAT ON" : ""].filter(Boolean).join(" · "),
    diagnostics: String(data.health?.level || "NOMINAL").toUpperCase(),
    updates: "NEW RELEASES FROM GITHUB",
    pocket: !value.pocket_enabled ? "ON THIS PC" : !data.pocket?.running ? "NOT LISTENING"
      : value.pocket_code !== true ? "ON · OTHER DEVICES TOO" : `ON · ${numeric(pocketDevices)} DEVICE${pocketDevices === 1 ? "" : "S"} PAIRED`,
  };
}

function settingsSectionBody(id, data) {
  const value = data.values || {};
  const paths = data.paths || {};
  const galnet = data.galnet || {};
  const health = data.health || {};
  const editor = data.theme_editor || {};
  if (id === "journal") {
    const journal = paths.journal || {};
    const journalStatus = journal.exists
      ? {tone: "good", text: `${numeric(journal.logs)} JOURNALS${journal.latest ? ` · LATEST ${journal.latest.replace(/^Journal\./, "").replace(/\.log$/, "")}` : ""}`}
      : {tone: "bad", text: "FOLDER NOT FOUND"};
    const shotsStatus = paths.screenshots?.exists ? {tone: "good", text: "FOLDER FOUND"} : {tone: "bad", text: "FOLDER NOT FOUND"};
    return settingGroup("JOURNAL", `${settingText({key: "journal_path", id: "setting-journal", label: "Journal folder", detail: "The folder holding Frontier's Journal.*.log files. Void Compass only ever reads it. A new folder is watched straight away, from the end of its newest journal.", value: value.journal_path, browse: true, open: "open_journal", status: journalStatus})}`)
      + settingGroup("SCREENSHOTS", `${settingText({key: "screenshots_path", id: "setting-screenshots", label: "Screenshot folder", detail: "Where Elite saves its BMP screenshots.", value: value.screenshots_path, browse: true, status: shotsStatus})}${settingSwitch({key: "screenshots_enabled", label: "Convert screenshots to PNG", detail: "Watch the screenshot folder and convert each new BMP.", checked: value.screenshots_enabled})}<p class="setting-note">How postcards look, keeping them as pictures, their folder and caption files: the Postcards page.</p>${settingActions(`<button type="button" data-command="open_screenshots">OPEN SCREENSHOTS</button><button type="button" data-command="open_postcards">OPEN POSTCARDS</button><button type="button" data-page="screenshots">SCREENSHOTS</button><button type="button" data-page="postcards">POSTCARDS</button>`, "open screenshots postcards album caption style gallery")}`);
  }
  if (id === "appearance") {
    return settingGroup("THEME", `<div data-search="${settingSearchText("theme palette colour color skin font workshop custom", (data.themes || []).map((theme) => theme.name).join(" "))}">${themeSettings(data)}</div>`)
      + settingGroup("DISPLAY", `${settingSelect({key: "ui_text_scale_percent", label: "Text size", detail: "Makes all the deck's text bigger, keeping the layout as it is.", value: number(value.ui_text_scale_percent, 100), options: [[100, "Standard"], [110, "110%"], [120, "120%"], [135, "135%"], [150, "150%"]], type: "number"})}${settingSelect({key: "ui_text_min_px", label: "Smallest text", detail: "Raises the small labels to at least this size and leaves the headings alone. The easiest fix if the fine print is hard to read.", value: number(value.ui_text_min_px, 0), options: [[0, "As designed"], [10, "10 px"], [11, "11 px"], [12, "12 px"], [13, "13 px"], [14, "14 px"]], type: "number"})}${settingSelect({key: "overlay_text_scale_percent", label: "Overlay text size", detail: "Text on every cockpit overlay. Overlays grow to fit it; one overlay can have its own size in Overlay Studio.", value: number(value.overlay_text_scale_percent, 100), options: [75, 90, 100, 110, 125, 140, 160, 180, 200].map((item) => [item, item === 100 ? "Standard" : `${item}%`]), type: "number"})}${settingSelect({key: "ui_scale_percent", label: "Command deck scale", detail: "Zooms everything in this window, text, panels and maps, as Ctrl+ does in a browser. Less fits on screen.", value: number(value.ui_scale_percent, 100), options: [90, 100, 110, 125, 140, 160].map((item) => [item, `${item}%`]), type: "number"})}${settingSwitch({key: "reduced_motion_enabled", label: "Reduced motion", detail: "Still frames instead of animation on the deck and every overlay.", checked: value.reduced_motion_enabled})}${settingSwitch({key: "console_pulse_music", label: "Music on the ship's pulse", detail: "While your music plays, the line in the header follows it (your companion, the drive and danger still come first).", checked: value.console_pulse_music !== false})}${settingSelect({key: "start_page", label: "Start page", detail: "The page the deck opens on.", value: value.start_page || "last", options: [["last", "The page you last had open"], ["overview", "Dashboard"], ["explore", "Explore & Survey"]]})}`)
      + settingGroup("SOUNDS", soundSettings(value));
  }
  if (id === "flight") {
    return settingGroup("FLIGHT", `${settingSelect({key: "low_fuel_threshold_pct", label: "Low fuel warning", detail: "Warn when the main tank falls below this.", value: String(number(value.low_fuel_threshold_pct, .25)), options: [.1, .15, .2, .25, .3, .4, .5].map((item) => [String(item), `${Math.round(item * 100)}%`]), type: "number"})}${settingSwitch({key: "auto_copy_waypoint", label: "Auto-copy the next waypoint", detail: "As you arrive in a system, your next saved waypoint goes on the clipboard, ready to paste into the galaxy map. Also on the Command Deck, under COPY NEXT DESTINATION.", checked: value.auto_copy_waypoint})}`)
      + settingGroup("EXPEDITIONS", settingSelect({key: "expedition_risk_cr", label: "Data at risk", detail: "On an expedition, a nudge (and a word from your companion) each time the unsold data aboard passes another step of this.", value: String(number(value.expedition_risk_cr, 100000000)), options: [["0", "Off"], ["25000000", "25 M CR"], ["50000000", "50 M CR"], ["100000000", "100 M CR"], ["250000000", "250 M CR"], ["500000000", "500 M CR"], ["1000000000", "1 BN CR"]]})
        + settingSwitch({key: "expedition_gec_enabled", label: "Points of interest near the route", detail: "Sights from EDAstro's Galactic Exploration Catalog near your expedition's route, on its PLACES tab. Fetched from edastro.com at most once a day; off means nothing is fetched.", checked: value.expedition_gec_enabled !== false})
        + settingSelect({key: "expedition_poi_range_ly", label: "How far off the route", detail: "Points of interest this close to the line of your route are shown.", value: number(value.expedition_poi_range_ly, 150), options: [[50, "50 ly"], [100, "100 ly"], [150, "150 ly"], [250, "250 ly"], [500, "500 ly"], [1000, "1,000 ly"]], type: "number"}))
      + settingGroup("CREW ORDERS", settingSwitch({key: "orders_enabled", label: "Crew orders", detail: "The officers ask things of you: a species you've never logged, a faster route, a better price, a long journey for the Watcher. The journal finishes each one. Your orders are on the companion page, under ORDERS.", checked: value.orders_enabled !== false})
        + settingSelect({key: "orders_frequency", label: "How often they offer", detail: "Never in a fight, a menu or a jump, and never in a session's first minutes. You can always ask for one on the Crew Orders page.", value: value.orders_frequency || "session", options: [["session", "Once a session"], ["sometimes", "Now and then (every two hours at most)"], ["often", "Often (every hour at most)"], ["off", "Only when I ask"]]})
        + [["exobiology", "Exobiology", "Species and colours missing from your Codex, and cashing in samples."], ["exploration", "Exploration", "Worlds worth mapping, full system surveys, first discoveries, selling charts."], ["travel", "Travel and routes", "Neutron routes, regions you've never visited, distance records."], ["trade", "Trade", "Better prices for what's in your hold."], ["colonisation", "Colonisation", "Deliveries your construction sites still need."], ["powerplay", "Powerplay", "A week's merits for your power."]].map(([kind, label, detail]) => settingSwitch({key: `orders_kind_${kind}`, label: `Orders: ${label}`, detail, checked: value[`orders_kind_${kind}`] !== false})).join("")
        + settingSwitch({key: "orders_campaigns", label: "Campaigns", detail: "Orders in several stages, handed between officers, with targets from your own record. One at a time.", checked: value.orders_campaigns !== false})
        + settingSwitch({key: "orders_watcher", label: "The Watcher's long orders and errands", detail: "Far places it wants to see, and odd small errands. The reward is a story you can't hear any other way.", checked: value.orders_watcher !== false})
        + settingSwitch({key: "orders_copy_target", label: "Copy the target when you accept", detail: "The order's system goes on the clipboard, ready to paste into the galaxy map.", checked: value.orders_copy_target !== false})
        + settingSwitch({key: "orders_open_map", label: "Open the galaxy map when you accept", detail: "Uses your Elite key bindings (Voice settings), then you paste the system into the search.", checked: value.orders_open_map === true})
        + settingActions(`<button type="button" data-page="watcher" data-watcher-open="orders">CREW ORDERS</button>`, "crew orders officers campaigns errands"))
      + settingGroup("CREW CALLS", settingSelect({key: "target_remarks", label: "When you target a system", detail: "Whether it's new to everyone, known but unscanned by you, or a place you've finished.", value: value.target_remarks || "crew", options: [["crew", "Your companion says"], ["tone", "A notification"], ["off", "Nothing"]]})
        + settingSelect({key: "leave_behind_cr", label: "Money left behind", detail: "Target onward with mapping or biology undone worth at least this, and you're told before you go.", value: number(value.leave_behind_cr, 2000000), options: [[0, "Never"], [1000000, "1 million"], [2000000, "2 million"], [5000000, "5 million"], [10000000, "10 million"], [25000000, "25 million"]], type: "number"})
        + settingSwitch({key: "pad_location", label: "Where your pad is", detail: "\"Pad 34: at the back, up on your right, with the green lights on your right\" as docking is granted, with a small diagram on the Dashboard (from bgol's LandingPad tables). On a carrier it's the side you see it on from the end nearest you, and which side that is from the other end. At surface ports, outposts and settlements, where no pad tables exist, each pad you land on is remembered, and the next time you're given it there the pad finder (the Nav HUD and the Bridge's pad card) shows where it is around you, with callouts at 1 km, 300 m and overhead. Every station's pad shows on the pad finder from clearance until you're down.", checked: value.pad_location !== false})
        + settingSelect({key: "pad_lights", label: "Green lights as you fly in", detail: "A starport's way in has green lights at one end and red at the other. Elite doesn't say which way up you are, so tell Void Compass which side you keep the green ones on: left and right, up and down are then yours, on the Nav HUD, on the Dashboard and in what your companion says. If a pad at a starport turns up on the opposite side to where you were told, this is the one to change.", value: value.pad_lights === "left" ? "left" : "right", options: [["right", "On your right"], ["left", "On your left"]]})
        + settingSelect({key: "pad_carrier_end", label: "Carriers as you come in", detail: "Which end of a carrier is usually nearest you as you come in to land. A pad that's on your right from the tower end is on your left from the engine end, and Elite doesn't say which end you're at, so Void Compass goes by this one, draws it nearest you, and always tells you the other one too. From either end, your ship lands facing the tower.", value: value.pad_carrier_end === "engines" ? "engines" : "tower", options: [["tower", "The tower is nearest"], ["engines", "The engines are nearest"]]})
        + settingSwitch({key: "crew_warnings", label: "Crew warnings", detail: "Wanted (and the nearest Interstellar Factors), the wrong suit for biology, oxygen or health low with data aboard, no limpets on undock.", checked: value.crew_warnings !== false})
        + settingSwitch({key: "mining_recap", label: "Mining recap", detail: "After a stint of 20 t or more: what you refined, your rate and the best rock.", checked: value.mining_recap !== false})
        + settingSwitch({key: "canonn_reports", label: "Phenomena reports", detail: "On arriving in a system, ask Canonn what other commanders found there: hear the phenomena in space not yet in your Codex for the region, and see every site reported on the Dashboard's Sites here. Only the system's name is sent.", checked: value.canonn_reports !== false}))
      + settingGroup("SURFACE PADS", surfacePadsSettings(data.surface_pads || {}))
      + settingGroup("RHINO COMMODITIES", rhinoCommoditySwitches(value, data))
      + settingGroup("MATERIALS", materialsSettings(value))
      + settingGroup("HOME", `${settingText({key: "home_system", id: "setting-home", label: "Home system", detail: "Distances \"from home\" start here: your companion's remarks and the Galaxy Minimap. Leave it empty for Sol.", value: value.home_system, placeholder: "Sol", status: homeStatus(data.home)})}`)
      + settingGroup("COMMAND DECK", `${settingSwitch({key: "adaptive_command_enabled", label: "Adaptive command deck", detail: "The dashboard follows what you are doing: exploring, mining, on foot, docked.", checked: value.adaptive_command_enabled})}`)
      + settingGroup("ACHIEVEMENTS", `${settingSwitch({key: "achievements_enabled", label: "Track achievements", detail: "Unlock achievements from your journal as you play.", checked: value.achievements_enabled})}${settingNote("Unlocks pop up in the cockpit's Achievements overlay: switch it on or off, and place it, in Overlay Studio.")}`);
  }
  if (id === "voice") {
    const voice = data.voice || {};
    const listen = voice.listen || {};
    const ship = voice.ship || {};
    const mics = Array.isArray(listen.mics) ? listen.mics : [];
    const chosen = String(listen.mic || "");
    const names = chosen && !mics.includes(chosen) ? [...mics, chosen] : mics;
    const choice = (key, selected, options, disabled = false) => `<div class="voice-choices" role="group">${options.map(([id, title, detail]) => `<button type="button" data-voice-choice="${key}" data-value="${escapeHtml(id)}" aria-pressed="${String(selected) === String(id)}"${disabled ? " disabled" : ""}><b>${escapeHtml(title)}</b><small>${escapeHtml(detail || "")}</small></button>`).join("")}</div>`;
    const models = listen.models || [];
    const keyNote = !listen.hotkey ? "Set a talk key in Shortcuts › your companion."
      : listen.hotkeys_on === false ? "Turn on system-wide hotkeys in Shortcuts." : "Use your keyboard shortcut or controller talk button.";
    const hearing = settingGroup("TALK BY VOICE",
      settingSwitch({key: "watcher_listen_enabled", label: "Talk to your companion", detail: "Speak a command or ask a question. Release the key to send it.", checked: listen.enabled})
      + `<div class="input-cards voice-setup-grid"><section class="input-card" data-search="recognition model whisper fast accuracy speed download"><header><b>1 · RECOGNITION</b><span>LOCAL TO THIS PC</span></header>${choice("watcher_listen_model", listen.model || "accurate", [["fast", "Fast · recommended", "Base English · 148 MB. Quick commands; may miss unusual names."], ["accurate", "Accuracy", "Small English · 488 MB. Better with names; more time to recognise."]], listen.downloading)}<div class="setting-row voice-hearing" id="voice-hearing" data-search="hearing download whisper speech model"><span class="setting-copy"><b>${escapeHtml(models.find((item) => item.id === listen.model)?.name || "Speech model")}</b><small id="voice-hearing-state">${listen.installed ? "Downloaded." : "Download this model to use it."}</small><small id="voice-latency">Recognition warms in the background while voice is on.</small></span><span class="setting-control voice-actions"><button type="button" id="voice-download"${listen.installed || listen.downloading ? " hidden" : ""}>DOWNLOAD · ${numeric(listen.download_mb)} MB</button><button type="button" id="voice-cancel"${listen.downloading ? "" : " hidden"}>CANCEL</button><button type="button" class="danger-action" id="voice-remove"${models.some((item) => item.installed) || listen.installed ? "" : " hidden"}>REMOVE MODELS</button></span><div class="voice-progress" id="voice-progress" hidden><i></i><span></span></div></div>${settingFlag()}</section>
      <section class="input-card" data-search="${settingSearchText("microphone input device", names.join(" "))}"><header><b>2 · MICROPHONE</b><span>CHOOSE AN INPUT</span></header>${choice("watcher_listen_mic", chosen, [["", "Windows default", "Follows Windows Sound settings."], ...names.map((name) => [name, name, mics.includes(name) ? "Available" : "Not connected"])])}${settingFlag()}</section>
      <section class="input-card" data-search="talk key hold tap hotkey control"><header><b>3 · TALK CONTROL</b><span>${escapeHtml(listen.hotkey || "NO KEY SET")}</span></header>${choice("watcher_listen_mode", listen.mode === "tap" ? "tap" : "hold", [["hold", "Hold to talk", "Hold, speak, release for the quickest reply."], ["tap", "Tap to talk", "Tap to start; tap again to send."]])}<div class="voice-key"><kbd>${escapeHtml(listen.hotkey || "NONE")}</kbd><button type="button" data-settings-goto="hotkeys">CHANGE IN SHORTCUTS</button><p>${escapeHtml(keyNote)}</p></div>${settingFlag()}</section></div>`
      + `<div class="setting-row voice-test" data-search="test microphone mic level hear it back"><span class="setting-copy"><b>Check your microphone</b><small id="voice-test-note">Say something for a few seconds, then hear it back.</small></span><span class="setting-control"><span class="voice-meter" id="voice-meter" aria-hidden="true"><i></i></span><button type="button" id="voice-test"${listen.enabled && listen.installed ? "" : " disabled"}>TEST MIC</button><button type="button" id="voice-play"${listen.has_test ? "" : " hidden"}>HEAR IT BACK</button></span></div>`
      + settingNote("Replies aloud also need your companion’s voice switched on (its page, SETUP), and its display enabled in Overlay Studio.")
      + settingNote("Your overlay groups answer to their names: “show the Rhino group”, “hide the exploring group”, “switch to the combat group”.")
      + (listen.notice ? settingNote(listen.notice) : ""));
    const missing = Array.isArray(ship.missing) ? ship.missing : [];
    const commands = settingGroup("COMMAND CONTROLS",
      settingSwitch({key: "watcher_ship_enabled", label: "Allow Elite key commands", detail: "Maps, panels, docking, gear, pips and custom key sequences. App controls and conversation remain available when this is off.", checked: ship.enabled !== false})
      + `<div class="voice-ship-state"><span class="${ship.running ? "on" : ""}"><b>ELITE</b>${ship.running ? "RUNNING" : "NOT RUNNING"}</span><span class="on"><b>READY</b>${numeric(ship.ready)} OF ${numeric(ship.total)}</span><span class="${missing.length ? "warn" : "on"}"><b>KEYS MISSING</b>${numeric(missing.length)}</span></div>`
      + (ship.error ? settingNote(ship.error) : "")
      + `<div class="setting-row" data-search="${settingSearchText("missing keys helm assign keyboard bindings crew keys")}"><span class="setting-copy"><b>${missing.length ? `${numeric(missing.length)} action${missing.length === 1 ? "" : "s"} need a keyboard key` : "Every action has a key"}</b><small>Pad or stick buttons alone can't be pressed by voice, and Elite must be in front. Helm's CREW KEYS gives the missing ones free, safe keys (you check them, then APPLY).</small></span><span class="setting-control"><button type="button" data-page="settings" data-settings-section="controls" data-helm-tab="crew">${missing.length ? "ASSIGN IN HELM" : "OPEN HELM"}</button></span></div>`
      + settingNote("Panels reopen on Elite’s remembered tab. Use ‘next tab’, ‘menu down’, ‘select’ or ‘go back’, or edit the command’s sequence to suit your layout."));
    const allRows = (ship.groups || []).flatMap((group) => group.rows || []);
    const custom = (row) => (row.editors?.length ? row.editors : row.default_sequence?.length ? [row] : []).some((editor) => JSON.stringify(editor.sequence || []) !== JSON.stringify(editor.default_sequence || []));
    const counts = {all: allRows.length, ready: allRows.filter((row) => row.enabled !== false && row.state !== "none").length,
      missing: allRows.filter((row) => row.state !== "ready").length, custom: allRows.filter((row) => row.custom).length,
      edited: allRows.filter((row) => custom(row) || ship.definitions?.[row.id]).length, disabled: allRows.filter((row) => row.enabled === false).length};
    const toolbar = settingGroup("WHAT YOU CAN SAY", `<div class="hotkey-toolbar"><div class="hotkey-filters" role="group" aria-label="Filter voice commands">${[["all", "ALL"], ["ready", "READY"], ["missing", "NEEDS KEYS"], ["custom", "CUSTOM COMMANDS"], ["edited", "EDITED"], ["disabled", "DISABLED"]].map(([key, label]) => `<button type="button" data-voice-filter="${key}" aria-pressed="${voiceFilter === key}">${label} <b>${numeric(counts[key])}</b></button>`).join("")}</div><button type="button" id="voice-command-add">ADD COMMAND</button><label class="voice-search">FIND A COMMAND<input id="voice-command-search" type="search" value="${escapeHtml(voiceSearch)}" placeholder="Maps, panels, docking…"></label></div><p class="input-note">Every app and ship command can be renamed. EDIT COMMAND opens its name, spoken phrases, aliases, group and sequences. Custom commands use your bound Elite actions.</p><div id="voice-command-new" hidden>${voiceCommandFields({}, true)}</div><p id="voice-filter-empty" hidden>No commands match. Try another phrase or filter.</p>`);
    const catalogue = (ship.groups || []).map((group) => {
      const rows = Array.isArray(group.rows) ? group.rows : [];
      return settingGroup(group.title, `<div class="voice-command-head" aria-hidden="true"><span>COMMAND / SPOKEN PHRASE</span><span>ELITE KEYBOARD BINDINGS</span><span>SEQUENCE</span></div>` + rows.map((row, index) => {
        const editors = row.editors?.length ? row.editors : row.default_sequence?.length ? [row] : [];

        const rowKey = row.id || editors[0]?.id || row.say;
        const isOpen = voiceOpenEditors.has(rowKey);
        const active = voiceActiveTabs.get(rowKey) || editors[0]?.id;
        const cells = (row.cells || []).map((item) => `<em class="${item.problem ? "missing" : ""}"><i>${escapeHtml(item.where)} · ${escapeHtml(item.action)}</i>${escapeHtml(item.key || (item.problem === "odd_key" ? "CAN’T PRESS" : "ADD A KEY IN ELITE"))}</em>`).join("");
        return `<div class="voice-command" data-state="${escapeHtml(row.state)}" data-custom="${Boolean(row.custom)}" data-command-enabled="${row.enabled !== false}" data-edited="${custom(row) || Boolean(ship.definitions?.[row.id])}" data-voice-row="${escapeHtml(rowKey)}" data-voice-search="${escapeHtml([row.name || "", row.say, ...(row.aliases || []), group.title, ...(row.cells || []).map((cell) => cell.action)].join(" ").toLowerCase())}" data-search="${settingSearchText(row.say, group.title, "voice command")}"><span class="voice-command-say"><b>${escapeHtml(row.name || row.say)}</b><span>Say “${escapeHtml(row.phrase || row.say)}”</span><small>${row.enabled === false ? "DISABLED · " : ""}${row.state === "ready" ? "Ready" : row.state === "some" ? "Ready in some vehicles · check bindings" : "Needs keyboard bindings"}${custom(row) ? " · Custom steps" : ""}</small></span><span class="voice-keys">${cells || (row.native ? "VOID COMPASS" : "")}</span>${row.id || editors.length ? `<button type="button" data-voice-edit aria-expanded="${isOpen}">${isOpen ? "CLOSE EDITOR" : "EDIT COMMAND"}</button><div class="voice-editor"${isOpen ? "" : " hidden"}>${voiceCommandFields(row)}${voiceSequencePanels(editors, active, row)}</div>` : ""}${settingFlag()}</div>`;
      }).join(""));
    }).join("");
    return hearing + commands + settingGroup("SEQUENCE RECORDER", `<section id="sequence-recorder" class="sequence-recorder">${sequenceRecorderContent()}</section>`) + toolbar + catalogue;
  }
  if (id === "pocket") return pocketSettings(value, data.pocket || {});
  if (id === "plugins") {
    // Plugins draw themselves (plugins.js) from /api/data/plugins; Settings' redraws leave them be.
    return `<div id="plugins-workspace" class="plugins-host" data-morph-keep data-search="${settingSearchText("plugins plugin extensions add-ons addons mods scripts sdk examples install permissions")}"></div>`;
  }
  if (id === "controls") {
    // Helm draws itself (helm.js) and refreshes on its own; Settings' redraws leave it be.
    return `<div id="helm-workspace" class="helm-host" data-morph-keep data-search="${settingSearchText("helm elite bindings keybinds binds controls presets crew keys devices backup restore conflicts joystick hotas pad")}"></div>`;
  }
  if (id === "hotkeys") {
    // Settings › Shortcuts (Settings › Hotkeys, redone for 5.7.3; in Helm for a while):
    // what Void Compass listens to (keyboard, controllers) and what Elite already
    // uses; then the shortcuts, in groups.
    const controllers = data.controllers || {};
    const buttons = controllers.buttons || {};
    const keyClashes = controllers.keys || {};
    const learning = controllers.learning || {};
    const hotkeys = data.hotkeys || [];
    const clashes = (row) => (row.value ? keyClashes[row.action]?.clashes?.length || 0 : 0)
      + (buttons[row.action]?.clashes?.length || 0);
    const inElite = (found, what) => found?.clashes?.length
      ? `<small class="hotkey-clash">${what} in Elite: ${found.clashes.map(escapeHtml).join(", ")}${found.more ? ` and ${numeric(found.more)} more` : ""}</small>` : "";
    const shortcut = (row) => {
      const action = escapeHtml(row.action);
      const label = escapeHtml(row.label);
      const button = buttons[row.action];
      const listening = learning.action === row.action && learning.status === "listening";
      const note = learning.action === row.action && !listening && learning.note
        ? `<small class="hotkey-learn-note" data-status="${escapeHtml(learning.status || "")}">${escapeHtml(learning.note)}</small>` : "";
      return `<div class="setting-row hotkey-row${listening ? " learning" : ""}" data-hotkey-state="${row.value || button ? "bound" : "free"}" data-hotkey-clash="${clashes(row) ? "1" : ""}" data-search="${settingSearchText(row.label, row.action, row.value, button?.label || "", "hotkey shortcut controller button pad joystick")}"><span class="setting-copy"><b>${label}</b><small>${escapeHtml(row.default ? `Default ${row.default}` : "No default key")}</small>${row.value ? inElite(keyClashes[row.action], "Key") : ""}${inElite(button, "Button")}${note}</span><span class="setting-control hotkey-cell hotkey-key"><input data-hotkey-action="${action}" data-saved="${escapeHtml(row.value || "")}" value="${escapeHtml(row.value || "")}" placeholder="No key" readonly aria-label="${label} shortcut"><button type="button" data-hotkey-record="${action}" aria-label="Record ${label} shortcut">RECORD</button><button type="button" class="hotkey-x" data-hotkey-clear="${action}" title="Clear the key" aria-label="Clear ${label} shortcut"${row.value ? "" : " disabled"}>✕</button></span><span class="setting-control hotkey-cell hotkey-pad controller-control"><output class="${button ? "" : "unset"}" data-controller-label="${action}">${listening ? "PRESS A BUTTON…" : escapeHtml(button?.label || "No button")}</output><button type="button" data-controller-learn="${action}" aria-label="Set a controller button for ${label}">${listening ? "CANCEL" : "SET"}</button><button type="button" class="hotkey-x" data-controller-clear="${action}" title="Clear the button" aria-label="Clear the controller button for ${label}"${button ? "" : " disabled"}>✕</button></span>${settingFlag()}</div>`;
    };
    const elite = controllers.elite || {};
    const eliteRows = (elite.groups || []).map((group) => `<li><span>${escapeHtml(group.label)}</span><b>${escapeHtml(group.preset)}</b><small>${group.found ? (group.built_in ? "built-in" : "your file") : "not found"}</small></li>`).join("");
    const keysBound = hotkeys.filter((row) => row.value).length;
    const buttonsBound = hotkeys.filter((row) => buttons[row.action]).length;
    const input = settingGroup("INPUT", `<div class="input-cards"><section class="input-card"><header><b>KEYBOARD</b><span>${numeric(keysBound)} BOUND</span></header>${settingSwitch({key: "overlay_hotkeys_enabled", label: "System-wide hotkeys", detail: "Your shortcuts work while Elite has focus.", checked: value.overlay_hotkeys_enabled})}<p class="input-note">A shortcut is Ctrl, Alt or Shift with a key: press RECORD, then the whole combination. Esc cancels.</p></section><section class="input-card"><header><b>CONTROLLERS</b><span>${numeric(buttonsBound)} BOUND</span></header>${settingSwitch({key: "controller_hotkeys_enabled", label: "Controller buttons", detail: "Pad, stick and HOTAS buttons, or a combination: hold one, press another.", checked: value.controller_hotkeys_enabled !== false})}<div class="controller-live" id="controller-live" data-search="${settingSearchText("controllers connected pad joystick hotas held buttons")}"><b>CONNECTED</b><span id="controller-devices">Looking…</span><b>HELD NOW</b><span id="controller-down">Nothing</span></div></section><section class="input-card controller-elite" data-search="${settingSearchText("elite bindings preset keybinds default custom game folder")}"><header><b>ELITE'S BINDINGS</b><span>${eliteRows ? "READ FROM THE GAME" : "NOT FOUND"}</span></header>${eliteRows ? `<ul class="elite-groups">${eliteRows}</ul>` : ""}${elite.error ? `<p class="elite-error">${escapeHtml(elite.error)}</p>` : `<p class="elite-note">A key or button Elite already uses is shown under its shortcut, so you can pick a free one.</p>`}<details class="elite-folder"${elite.error || value.elite_game_folder ? " open" : ""}><summary>GAME FOLDER</summary>${settingText({key: "elite_game_folder", id: "setting-elite-folder", label: "Elite's game folder", detail: "Only if its built-in presets aren't found by themselves: the folder Elite is installed in.", value: value.elite_game_folder, placeholder: "Found by itself"})}</details></section></div>`);
    const counts = {all: hotkeys.length, bound: hotkeys.filter((row) => row.value || buttons[row.action]).length,
      clashes: hotkeys.filter((row) => clashes(row)).length};
    counts.free = counts.all - counts.bound;
    const filters = [["all", "ALL"], ["bound", "BOUND"], ["clashes", "CLASHES"], ["free", "FREE"]].map(([key, label]) =>
      `<button type="button" data-hotkey-filter="${key}" aria-pressed="${hotkeyFilter === key}">${label} <b>${numeric(counts[key])}</b></button>`).join("");
    const toolbar = settingGroup("SHORTCUTS", `<div class="hotkey-toolbar" data-search="${settingSearchText("filter shortcuts bound clashes free restore default keys")}"><div class="hotkey-filters" role="group" aria-label="Show these shortcuts">${filters}</div><button type="button" id="hotkey-defaults">RESTORE DEFAULT KEYS</button></div><p class="hotkey-status" id="hotkey-status">RECORD a key, or SET a controller button: each saves as soon as you press it.</p>`);
    const head = `<div class="hotkey-head" aria-hidden="true"><span>SHORTCUT</span><span>KEYBOARD</span><span>CONTROLLER</span></div>`;
    const groups = HOTKEY_GROUPS.map(([key, title]) => {
      const rows = hotkeys.filter((row) => (row.group || "controls") === key);
      return rows.length ? settingGroup(key === "watcher" ? (model.companion?.name || "The Watcher").toUpperCase() : title, head + rows.map(shortcut).join("")) : "";
    }).join("");
    return input + toolbar + groups;
  }
  if (id === "galnet") {
    const updated = galnet.updated_at ? ` · UPDATED ${String(galnet.updated_at).toUpperCase()}` : "";
    return settingGroup("RELAY", `${settingSwitch({key: "galnet_enabled", label: "Galnet relay", detail: "Fetch Frontier's Galnet feed for the news bar, the archive and the cockpit's Galnet Ticker.", checked: value.galnet_enabled})}${settingSelect({key: "galnet_refresh_minutes", label: "Check for news every", value: number(value.galnet_refresh_minutes, 30), options: [5, 15, 30, 60, 120, 240].map((item) => [item, item < 60 ? `${item} minutes` : `${item / 60} hour${item === 60 ? "" : "s"}`]), type: "number"})}<p class="setting-note" id="settings-galnet-status">${escapeHtml(galnet.detail || "Galnet relay standing by.")} · ${numeric((galnet.articles || []).length)} dispatches cached${escapeHtml(updated)}</p>${settingActions(`<button type="button" id="galnet-settings-refresh">REFRESH NOW</button><button type="button" id="galnet-settings-clear" class="danger-action">CLEAR CACHE</button>`, "refresh galnet clear cache")}`)
      + settingGroup("NEWS BAR", `${settingSwitch({key: "galnet_auto_rotate_enabled", label: "Rotate headlines", detail: "Step through the dispatches in the deck's news bar.", checked: value.galnet_auto_rotate_enabled})}${settingSelect({key: "galnet_rotation_seconds", label: "Next headline every", value: number(value.galnet_rotation_seconds, 7), options: [4, 7, 10, 15, 30, 60].map((item) => [item, `${item} seconds`]), type: "number"})}`)
;
  }
  if (id === "integrations") {
    return settingGroup("EDSM", `${settingText({key: "edsm_cmdr_name", id: "setting-edsm-name", label: "Commander name on EDSM", value: value.edsm_cmdr_name})}${settingText({key: "edsm_api_key", id: "setting-edsm-key", label: "EDSM API key", detail: "From your EDSM account settings.", value: value.edsm_api_key, secret: true})}${settingSwitch({key: "edsm_upload_enabled", label: "Send exploration to EDSM", detail: "Upload journal events with this commander's key.", checked: value.edsm_upload_enabled})}${settingActions(`<button type="button" data-ws-page="settings" data-ws-op="test_edsm">TEST EDSM</button>`, "test edsm credentials")}`)
      + settingGroup("INARA", `${settingText({key: "inara_cmdr_name", id: "setting-inara-name", label: "Commander name on Inara", detail: "Only used until the journal names your commander: Inara asks for the in-game name.", value: value.inara_cmdr_name, placeholder: data.profile?.name || ""})}${settingText({key: "inara_api_key", id: "setting-inara-key", label: "Inara API key", detail: "Your personal key, from inara.cz › Settings › API key.", value: value.inara_api_key, secret: true, status: inaraStatus(data.inara)})}${settingSwitch({key: "inara_upload_enabled", label: "Sync with Inara", detail: "Keep your Inara profile up to date as you play: credits, ranks, reputation, ships and loadouts, materials, cargo, missions, and your flight and combat logs. Sent in batches as you dock and jump, never more than once a minute.", checked: value.inara_upload_enabled})}${settingActions(`<button type="button" data-ws-page="settings" data-ws-op="test_inara">TEST INARA</button><button type="button" data-command="open" data-target="inara">INARA</button>`, "test inara key profile sync")}`)
      + settingGroup("RAVEN COLONIAL", `${settingText({key: "raven_api_key", id: "setting-raven-key", label: "Raven Colonial API key", detail: "From your account at ravencolonial.com/user. Colonisation shares your projects with it.", value: value.raven_api_key, secret: true})}${settingSwitch({key: "raven_sync_enabled", label: "Sync colonisation", detail: "Send deliveries, depot updates and fleet carrier cargo to Raven Colonial as they happen, under this commander.", checked: value.raven_sync_enabled})}${settingSwitch({key: "raven_share_ship_cargo", label: "Share your ship's cargo", detail: "Let your project's team see what you are carrying.", checked: value.raven_share_ship_cargo})}${settingActions(`<button type="button" data-ws-page="settings" data-ws-op="test_raven">CHECK KEY</button><button type="button" data-page="colonisation">COLONISATION</button>`, "test raven colonial key colonisation")}`)
      + settingGroup("BGS", `${settingSwitch({key: "bgs_online_enabled", label: "BGS online", detail: "Ask the EDCD tick service when the galaxy tick happened, and let the BGS tab look systems up on EDSM. Your own journal record works without it.", checked: value.bgs_online_enabled})}${settingActions(`<button type="button" data-page="bgs">BGS</button>`, "bgs tick edsm factions background simulation")}`)
      + settingGroup("Trading", `${settingSwitch({key: "trading_online_enabled", label: "Trading searches (Spansh)", detail: "Let the Trading tab ask Spansh for trade routes, prices and station markets, only when you search. Your own trading record works without it.", checked: value.trading_online_enabled})}${settingActions(`<button type="button" data-page="trading">TRADING</button>`, "trading trade routes spansh market prices commodities profit")}`)
      + settingGroup("EDDN", `${settingSwitch({key: "eddn_market_upload_enabled", label: "Share markets on EDDN", detail: "Publish the markets you visit to the community network.", checked: value.eddn_market_upload_enabled})}${settingNote(`${numeric(data.eddn?.uploads)} uploads this session${data.eddn?.last_error ? ` · last error: ${data.eddn.last_error}` : ""}`)}`)
      + settingGroup("LOCAL API", `${settingSwitch({key: "api_enabled", label: "Local API", detail: "Let your own tools read Void Compass and drive it: scripts, Stream Deck buttons, OBS scenes and widgets, Discord bots. No key needed: it answers this PC only, and web pages only when they're files on this PC (OBS browser sources too).", checked: value.api_enabled})}${settingText({key: "api_port", id: "setting-api-port", label: "Port", detail: "Where it listens, 1024 to 65535. Keep 7380 unless another program uses it.", value: String(value.api_port ?? 7380), status: apiStatus(data.api, value)})}${settingSwitch({key: "api_allow_control", label: "Allow control", detail: "Let tools change things: overlays, deck pages, the theme, your companion's thoughts and voice, music. Off, the API only reads.", checked: value.api_allow_control !== false})}${settingSwitch({key: "api_allow_lan", label: "Allow other devices", detail: "Answer other computers, tablets and phones on your network, not only this PC. There's no key, so anyone on the network can use it: only on a network you trust.", checked: value.api_allow_lan})}${settingActions(`<button type="button" data-ws-page="settings" data-ws-op="api_open_docs">API DOCS</button>`, "local api port docs stream deck obs scripts bot")}`)
      + settingGroup("STREAM CHAT", streamChatSettings(value, data.stream || {}))
      + settingGroup("DISCORD", `${settingText({key: "carrier_discord_webhook_url", id: "setting-discord", label: "Carrier webhook", detail: "One webhook for your personal and Squadron Carrier: status, jumps and expedition updates.", value: value.carrier_discord_webhook_url, secret: true})}${settingActions(`<button type="button" data-ws-page="settings" data-ws-op="test_discord">SEND TEST</button><button type="button" data-page="carrier">CARRIER COMMAND</button>`, "test discord carrier")}`)
;
  }
  if (id === "updates") {
    const version = escapeHtml(model.app?.version || "");
    return `<div class="update-page" data-search="${settingSearchText("check for updates update version new release download install github")}">
      <section class="update-card settings-update" id="settings-update" aria-live="polite">
        <div class="update-mark" aria-hidden="true"><i></i></div>
        <div class="update-words">
          <small>VOID COMPASS</small>
          <h4>You have <span id="update-current">v${version}</span></h4>
          <b id="settings-update-state">NOT CHECKED</b>
          <p id="settings-update-detail">Void Compass checks GitHub once when it starts.</p>
        </div>
        <div class="update-actions">
          <button type="button" class="primary" data-command="check_updates" data-update-check>CHECK FOR UPDATES</button>
          <button type="button" id="settings-update-view" data-update-view hidden>SEE THE UPDATE</button>
          <button type="button" data-command="open" data-target="releases">ALL RELEASES</button>
        </div>
      </section>
      <section class="update-how">
        <h4>HOW UPDATES WORK</h4>
        <ol>
          <li><b>It asks GitHub</b><span>once as Void Compass starts, or whenever you press CHECK FOR UPDATES.</span></li>
          <li><b>You choose</b><span>nothing downloads until you say so.</span></li>
          <li><b>It checks every byte</b><span>the download must match the checksum published with the release, or it's thrown away.</span></li>
          <li><b>It only replaces its own files</b><span>your settings, profiles, music, postcards, capsules and companion voices are never touched.</span></li>
        </ol>
      </section>
    </div>`;
  }
  const rebuildPanel = `<div id="settings-cache-rebuild" class="cache-rebuild-state ready" role="status" aria-live="polite"><header><span><b id="settings-cache-phase">READY</b><small id="settings-cache-detail">No cache rebuild has run for this profile this session.</small></span><strong id="settings-cache-percent">0%</strong></header><div id="settings-cache-meter" class="cache-rebuild-meter" role="progressbar" aria-label="Cache rebuild progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="settings-cache-bar"></i></div><footer><span id="settings-cache-meta">WAITING TO START</span><span id="settings-cache-elapsed"></span></footer></div>`;
  return `<div class="settings-health" id="settings-health"><b id="settings-health-level">${escapeHtml(health.level || "NOMINAL")}</b><span id="settings-health-detail">${escapeHtml(settingsHealthDetail(health))}</span></div>`
    + settingGroup("DIAGNOSTICS", `${settingSwitch({key: "runtime_trace_enabled", label: "Performance trace", detail: "Keep startup and UI timing in the logs folder.", checked: value.runtime_trace_enabled})}${settingSwitch({key: "crash_reporting_enabled", label: "Crash and freeze reports", detail: "Keep the current and previous reports in the logs folder.", checked: value.crash_reporting_enabled})}${settingActions(`<button type="button" data-command="open_logs">OPEN LOGS</button><button type="button" data-ws-page="settings" data-ws-op="support_bundle">CREATE SUPPORT BUNDLE</button>`, "open logs support bundle")}`)
    + settingGroup("RECOVERY", `${settingSwitch({key: "recovery_safe_mode_enabled", label: "Safe recovery after a crash", detail: "Start from the last clean profile checkpoint after an unclean shutdown.", checked: value.recovery_safe_mode_enabled})}${settingSwitch({key: "automatic_profile_backups_enabled", label: "Automatic profile snapshots", detail: "Keep up to five, taken before upgrades and cache rebuilds.", checked: value.automatic_profile_backups_enabled})}${settingSwitch({key: "app_backups_on_close", label: "Back up everything as it closes", detail: "Every commander, their crew and history, your settings and plugins, zipped into the backups folder beside Void Compass. Ten are kept.", checked: value.app_backups_on_close !== false})}${settingsBackups(data.backups || {})}${settingActions(`<button type="button" data-ws-page="settings" data-ws-op="open_backups">OPEN BACKUPS FOLDER</button><button type="button" data-ws-page="settings" data-ws-op="run_setup">RUN FIRST-TIME SETUP</button>`, "run setup onboarding backups folder")}`)
    + settingGroup("JOURNAL CACHE", `${settingNote("Rebuilds this profile's exploration history from every journal. Progress shows here and in the live feed.")}${rebuildPanel}${settingSwitch({key: "edsm_backfill_on_cache_rebuild", id: "setting-cache-edsm", label: "Send history to EDSM while rebuilding", detail: "Backfill EDSM from the journals being read.", checked: value.edsm_backfill_on_cache_rebuild})}${settingActions(`<button type="button" id="settings-cache-rebuild-button" data-ws-page="settings" data-ws-op="rebuild_cache">REBUILD CACHE</button>`, "rebuild journal cache")}`);
}

// Removing a carrier you no longer have (5.5.4): asked twice. Decommissioned
// ones go by themselves once scrapped; leaving a squadron drops its carrier.
function carrierRemoveRow(row, armed) {
  if (!row || row.id === null || row.id === undefined) return "";
  const pressed = armed !== null && armed !== undefined && String(armed) === String(row.id);
  const scrap = Number(row.decommission_at) > 0
    ? ` Decommissioning: it goes from this list once it's scrapped, ${new Date(Number(row.decommission_at) * 1000).toLocaleDateString([], {day: "numeric", month: "short"})}.` : "";
  return `<div class="carrier-remove"><small>${escapeHtml(`No longer yours? Remove ${row.name || row.callsign || "this carrier"} from Void Compass.${scrap}`)}</small>
    <button type="button" class="danger-action" data-ws-page="carrier" data-ws-op="remove_carrier" data-carrier-id="${escapeHtml(row.id)}">${pressed ? "PRESS AGAIN TO REMOVE" : "REMOVE CARRIER"}</button></div>`;
}

// Inara (5.5.4): how this session's sync is going.
// The local API (5.5.7): where it listens, or why it doesn't.
// Settings › Integrations › Stream chat (5.8.3): your Twitch chat talks to your companion.
function streamChatStatus(stream = {}, value = {}) {
  if (!value.stream_chat_enabled) return {tone: "", text: "OFF"};
  if (!stream.channel) return {tone: "bad", text: "NOT A CHANNEL NAME"};
  if (stream.status === "connected") {
    // Chat, and whether the stream itself is live (Twitch is asked once a minute).
    const minutes = Math.floor(Number(stream.on_air_s || 0) / 60);
    const air = stream.on_air === true ? ` · ON AIR ${minutes >= 60 ? `${Math.floor(minutes / 60)} H ${String(minutes % 60).padStart(2, "0")} MIN` : `${minutes} MIN`}`
      : stream.on_air === false ? " · OFF AIR" : "";
    return {tone: "good", text: `LISTENING · #${String(stream.channel).toUpperCase()}${air}`};
  }
  if (stream.status === "error") return {tone: "bad", text: String(stream.error || "ERROR").toUpperCase()};
  return {tone: "", text: stream.status === "reconnecting" ? "RECONNECTING" : "CONNECTING"};
}

function materialsSettings(value) {
  return settingSwitch({key: "materials_wanted_toast", label: "Wanted pickups", detail: "A note each time you pick up something your wishlist is short of (on foot or in your ship), with how many you have of what it needs.", checked: value.materials_wanted_toast !== false})
    + settingSwitch({key: "materials_ready_toast", label: "Ready to make", detail: "A note when you've collected everything a wishlist item takes.", checked: value.materials_ready_toast !== false})
    + settingSwitch({key: "materials_hide_unused", label: "Hide unused items in the locker", detail: "The Materials page's LOCKER opens without the items nothing uses (or you've marked not used). Its filters still show them.", checked: value.materials_hide_unused === true})
    + settingSelect({key: "materials_locker_sort", label: "Locker order", detail: "How the LOCKER is sorted when the page opens.", value: value.materials_locker_sort || "name", options: [["name", "By name"], ["count", "Most held"], ["worth", "Most valuable"], ["need", "Most short for the wishlist"]]})
    + settingSelect({key: "materials_roll", label: "Ship builder rolls", detail: "How good the engineering rolls are when the ship builder works out a build's figures (each slot can differ).", value: String(number(value.materials_roll, 100)), options: [["0", "Worst (0%)"], ["25", "25%"], ["50", "Average (50%)"], ["75", "75%"], ["100", "Best (100%)"]], type: "number"})
    + settingActions(`<button type="button" data-page="materials">MATERIALS</button>`, "materials engineering wishlist locker blueprints");
}

function streamChatSettings(value, stream) {
  const top = (stream.top || []).map((row) => `${row.name} (${numeric(row.points)})`).join(", ");
  const summary = Number(stream.crew) ? `${numeric(stream.crew)} crew so far · ${numeric(stream.worlds)} world${Number(stream.worlds) === 1 ? "" : "s"} named by chat${top ? ` · top: ${top}` : ""}${stream.muted ? " · REPLIES MUTED" : ""}`
    : "No crew yet: everyone who chats while it's on is remembered, with their points and rank.";
  return `${settingSwitch({key: "stream_chat_enabled", label: "Stream chat", detail: "Your Twitch chat talks to your companion. Viewers type !where, !ship, !route, !session, !rigs, !crew or !ask a question, and the companion on watch answers in its own voice and on the Stream Chat overlay. It only reads chat: nothing is ever posted, and no Twitch account or sign-in is needed.", checked: value.stream_chat_enabled})}`
    + settingText({key: "stream_chat_channel", id: "setting-stream-channel", label: "Twitch channel", detail: "Yours, as in twitch.tv/yourname (the address works too).", value: value.stream_chat_channel, placeholder: "yourname", status: streamChatStatus(stream, value)})
    + settingSwitch({key: "stream_chat_voice", label: "Say the answers", detail: "Your companion speaks its answer when a viewer uses a command, naming who asked (filtered), and never what they typed; ordinary chat and unknown commands get nothing. Welcomes, thanks and naming votes are shown, not said. Off: the overlay only. Replies wait while you're in danger, being interdicted or docking; the mute key (Settings › Helm › Shortcuts) or a moderator's !quiet silences them.", checked: value.stream_chat_voice !== false})
    + settingSwitch({key: "stream_chat_welcomes", label: "Welcome the crew", detail: "Newcomers welcomed, regulars welcomed back by name (\"fourth stream running\"), and raids, subs, gifts and bits thanked, on the overlay.", checked: value.stream_chat_welcomes !== false})
    + settingSwitch({key: "stream_chat_naming", label: "Chat names your first discoveries", detail: "Be first to an Earth-like, water or ammonia world (or a terraformable one) and chat suggests names with !name, then votes. The winner is shown on the overlay and kept with the world.", checked: value.stream_chat_naming !== false})
    + settingSelect({key: "stream_chat_where", label: "Where it says you are", detail: "Against stream sniping: what !where, !route and !ask give away.", value: value.stream_chat_where || "region",
      options: [["exact", "Exactly where"], ["region", "The galactic region only"], ["delay10", "Where you were 10 minutes ago"], ["delay30", "Where you were 30 minutes ago"]]})
    + settingSelect({key: "stream_chat_cooldown_s", label: "A viewer can ask again after", value: number(value.stream_chat_cooldown_s, 20), type: "number",
      options: [10, 20, 30, 60, 120].map((item) => [item, `${item} seconds`])})
    + settingSelect({key: "stream_chat_game_gap_min", label: "A new naming vote at most every", value: number(value.stream_chat_game_gap_min, 3), type: "number",
      options: [[0, "Whenever there's one"], [2, "2 minutes"], [3, "3 minutes"], [5, "5 minutes"], [10, "10 minutes"], [20, "20 minutes"]]})
    + settingText({key: "stream_chat_blocked", id: "setting-stream-blocked", label: "Words never said or shown", detail: "Your own, separated by commas, on top of the built-in list. A viewer name with one in it isn't said, and a suggested world name with one isn't shown.", value: value.stream_chat_blocked, placeholder: "word, another"})
    + settingNote(summary)
    + settingActions(`<button type="button" data-ws-page="settings" data-ws-op="stream_test" data-text="!where">TRY !WHERE</button><button type="button" data-ws-page="settings" data-ws-op="stream_test" data-text="!session">TRY !SESSION</button><button type="button" data-ws-page="settings" data-ws-op="stream_test" data-text="!ask how many bodies are here?">TRY !ASK</button><button type="button" data-ws-page="settings" data-ws-op="stream_credits">ROLL THE CREDITS</button><button type="button" data-page="overlay-studio">OVERLAY STUDIO</button>`, "stream chat twitch obs viewers commands credits naming");
}

function apiStatus(api = {}, value = {}) {
  if (api.running) return {tone: "good", text: `LISTENING · ${String(api.url || "").replace("http://", "").toUpperCase()}${api.lan ? " · NETWORK" : ""}`};
  if (api.error && value.api_enabled) return {tone: "bad", text: String(api.error).toUpperCase()};
  return {tone: "", text: "OFF"};
}

function inaraStatus(inara = {}) {
  if (inara.status === "rejected") return {tone: "bad", text: "KEY REJECTED"};
  if (inara.status === "error") return {tone: "bad", text: "UNREACHABLE · RETRYING"};
  if (inara.status === "paused") return {tone: "", text: "NOT THE LIVE GAME"};
  if (Number(inara.sent) > 0) return {tone: "good", text: `${numeric(inara.sent)} SENT${Number(inara.pending) ? ` · ${numeric(inara.pending)} WAITING` : ""}`};
  return null;
}

// Your home system (5.5.4): the one in use, or how its lookup went.
function homeStatus(home = {}) {
  if (home.status === "looking") return {tone: "", text: "LOOKING UP…"};
  if (home.status === "unknown") return {tone: "bad", text: "NOT FOUND · USING SOL"};
  if (home.custom) return {tone: "good", text: `HOME · ${String(home.name || "").toUpperCase()}`};
  return {tone: "good", text: "HOME · SOL"};
}

function settingsHealthDetail(health = {}) {
  return (`UI queue ${numeric(health.ui?.pending ?? health.ui_pending)} · max lag ${numeric(health.ui?.max_lag_ms ?? health.ui_max_lag_ms)} ms · disk queue ${numeric(health.persistence?.pending ?? health.writes_pending)}`);
}

function renderSettingsWorkspace(data) {
  const root = byId("settings-workspace");
  const scroller = root.closest(".pages");
  const scrollTop = scroller?.scrollTop || 0;
  const previousNew = byId("voice-command-new");
  const keepNew = root.dataset.commander === data.profile?.key && previousNew && !previousNew.hidden;
  const newDraft = keepNew ? [...previousNew.querySelectorAll("input, textarea, select")].map((input) => ({value: input.value, checked: input.checked})) : null;
  const newId = keepNew ? previousNew.querySelector(".voice-definition")?.dataset.commandId : "";
  const newProfile = keepNew ? previousNew.querySelector(".voice-definition")?.dataset.recordedProfile : undefined;
  const newRecording = keepNew ? previousNew.querySelector(".voice-definition")?.dataset.recordingId : undefined;
  if (root.dataset.commander !== data.profile?.key) {
    sequenceUi.state = {status: "idle"}; sequenceUi.draft = ""; sequenceUi.stamp = "";
  }
  root.dataset.commander = data.profile?.key || "";
  const summaries = settingsSummaries(data);
  const profile = data.profile || {};
  if (!SETTINGS_SECTIONS.some((section) => section.id === settingsSection)) settingsSection = "journal";
  root.classList.remove("loading-panel");
  const panels = SETTINGS_SECTIONS.map((section, index) => {
    const body = document.createElement("template");
    body.innerHTML = settingsSectionBody(section.id, data);
    const groups = [...body.content.querySelectorAll(".settings-group")];
    const links = groups.map((group) => {
      const heading = group.querySelector("h4");
      const name = heading?.textContent || "";
      group.id = `settings-${section.id}-${group.dataset.settingsGroup || layoutSlug(name)}`;
      if (heading) {
        heading.id = `${group.id}-heading`;
        heading.tabIndex = -1;
        group.setAttribute("aria-labelledby", heading.id);
      }
      return `<button type="button" class="settings-group-link" data-settings-jump="${group.id}">${escapeHtml(name)}</button>`;
    }).join("");
    return `<section class="settings-section" data-settings-panel="${section.id}" aria-labelledby="settings-heading-${section.id}">
      <header class="settings-section-head"><div><p>${String(index + 1).padStart(2, "0")} / ${section.category}</p><h3 id="settings-heading-${section.id}">${escapeHtml(section.heading)}</h3><span class="settings-section-detail">${escapeHtml(section.detail)}</span><small class="settings-section-summary">${escapeHtml(summaries[section.id] || "")}</small></div><div class="settings-section-emblem">${settingsIcon(section.id)}</div></header>
      ${groups.length > 1 ? `<nav class="settings-group-nav" aria-label="Jump within ${escapeHtml(section.title)}"><span>JUMP TO</span>${links}</nav>` : ""}
      <div class="settings-section-body">${body.innerHTML}</div></section>`;
  }).join("");
  const html = `<div class="settings-shell">
    <aside class="settings-rail">
      <header class="settings-commander"><span class="settings-profile-mark" aria-hidden="true">${settingsIcon("flight")}</span><div><small>COMMANDER PREFERENCES</small><b>CMDR ${escapeHtml(profile.name || "Unknown Commander")}</b><span>${escapeHtml(profile.fid ? `FID ${profile.fid}` : "No Frontier ID yet")}</span></div></header>
      <nav class="settings-rail-links" aria-label="Settings sections">${SETTINGS_SECTIONS.map((section) => `<button type="button" class="settings-tab" data-settings-section="${section.id}">${settingsIcon(section.id)}<span><b>${escapeHtml(section.title)}</b><small>${escapeHtml(summaries[section.id] || "")}</small></span><em class="settings-tab-count"></em></button>`).join("")}</nav>
      <footer class="settings-rail-footer"><small>Looking for overlay windows &amp; effects?</small><button type="button" class="settings-studio-link" data-page="overlay-studio">OPEN OVERLAY STUDIO <span aria-hidden="true">↗</span></button></footer>
    </aside>
    <div class="settings-panels">${panels}<div class="settings-no-match" hidden><h3>No settings found.</h3><p>Try a shorter word, a feature name, or clear the search to browse.</p><button type="button" class="settings-clear-search" data-settings-clear>CLEAR SEARCH</button></div></div>
  </div>`;
  // Note: patched in place after the first draw, so a save doesn't flash the
  // whole page or take the caret out of the field you're typing in.
  const shell = root.querySelector(".settings-shell");
  if (shell) {
    const fresh = document.createElement("template");
    fresh.innerHTML = html;
    morphNode(shell, fresh.content.firstElementChild);
  } else {
    root.innerHTML = html;
  }
  applySettingsView();
  renderSettingsUpdate(model.update || {});
  updateSettingsLive(data);
  showSettingsTestResult(data.tools || {});
  if (scroller) scroller.scrollTop = scrollTop;
  applyHotkeyFilter();
  applyVoiceFilter();
  startControllerLive();
  startVoiceLive();
  if (newDraft) {
    const box = byId("voice-command-new");
    box.hidden = false;
    const form = box.querySelector(".voice-definition");
    form.dataset.commandId = newId;
    if (newProfile !== undefined) form.dataset.recordedProfile = newProfile;
    if (newRecording !== undefined) form.dataset.recordingId = newRecording;
    box.querySelectorAll("input, textarea, select").forEach((input, index) => {
      if (newDraft[index]) { input.value = newDraft[index].value; input.checked = newDraft[index].checked; }
    });
  }
  paintSequenceRecorder();
  if (!sequenceUi.timer) sequenceLive();
  mountHelm(HELM_UI);
  mountPluginSettings(WORKSHOP_UI);
}

// Brings an element in line with a freshly built copy, touching only what
// differs. Inputs being typed in keep their value; a row's save flash keeps
// its class.
const MORPH_KEEP_CLASSES = ["saving", "saved", "rejected"];
function morphNode(current, next) {
  if (current.nodeType !== next.nodeType || current.nodeName !== next.nodeName) {
    current.replaceWith(next.cloneNode(true));
    return;
  }
  if (current.nodeType === Node.TEXT_NODE || current.nodeType === Node.COMMENT_NODE) {
    if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue;
    return;
  }
  if (current.nodeType !== Node.ELEMENT_NODE) return;
  // Helm's host keeps what it drew (it refreshes itself).
  if (current.hasAttribute("data-morph-keep") && next.hasAttribute?.("data-morph-keep")) return;
  for (const {name} of [...current.attributes]) {
    if (!next.hasAttribute(name) && name !== "class") current.removeAttribute(name);
  }
  for (const {name, value} of [...next.attributes]) {
    if (name === "class") {
      const keep = MORPH_KEEP_CLASSES.filter((cls) => current.classList.contains(cls));
      const wanted = [value, ...keep].join(" ").trim();
      if (current.getAttribute("class") !== wanted) current.setAttribute("class", wanted);
    } else if (current.getAttribute(name) !== value) {
      current.setAttribute(name, value);
    }
  }
  if (!next.hasAttribute("class") && current.hasAttribute("class")) {
    const keep = MORPH_KEEP_CLASSES.filter((cls) => current.classList.contains(cls));
    if (keep.length) current.setAttribute("class", keep.join(" ")); else current.removeAttribute("class");
  }
  const editing = current === document.activeElement;
  if (current instanceof HTMLInputElement) {
    if (current.type === "checkbox" || current.type === "radio") current.checked = next.hasAttribute("checked");
    else if (!editing && current.value !== (next.getAttribute("value") ?? "")) current.value = next.getAttribute("value") ?? "";
  }
  if (current instanceof HTMLTextAreaElement) {
    if (!editing && current.value !== next.value) current.value = next.value;
    return;
  }
  if (current instanceof HTMLSelectElement) {
    morphChildren(current, next);
    const chosen = [...next.options].find((option) => option.hasAttribute("selected"));
    if (!editing && chosen && current.value !== chosen.value) current.value = chosen.value;
    return;
  }
  morphChildren(current, next);
}

function morphChildren(current, next) {
  const fresh = [...next.childNodes];
  let index = 0;
  for (; index < fresh.length; index += 1) {
    const existing = current.childNodes[index];
    if (!existing) current.appendChild(fresh[index].cloneNode(true));
    else morphNode(existing, fresh[index]);
  }
  while (current.childNodes.length > fresh.length) current.lastChild.remove();
}

// An integration test's answer, right beside the button that ran it.
function showSettingsTestResult(tool = {}) {
  const op = String(tool.op || "");
  document.querySelectorAll(".setting-test-result").forEach((chip) => {
    if (chip.dataset.op !== op) chip.remove();
  });
  if (!op || !tool.status) return;
  const button = document.querySelector(`#settings-workspace [data-ws-op="${CSS.escape(op)}"]`);
  const row = button?.closest(".setting-row");
  if (!row) return;
  let chip = row.querySelector(".setting-test-result");
  if (!chip) {
    chip = document.createElement("span");
    chip.className = "setting-test-result";
    chip.setAttribute("role", "status");
    row.appendChild(chip);
  }
  const state = tool.status === "working" ? "working" : tool.status === "failed" ? "failed" : "ready";
  chip.dataset.op = op;
  chip.className = `setting-test-result ${state}`;
  chip.textContent = `${state === "working" ? "…" : state === "failed" ? "✗" : "✓"} ${tool.detail || ""}`;
}

// Shows the chosen section, or every row that matches the find box.
function applySettingsView() {
  const root = byId("settings-workspace");
  const shell = root?.querySelector(".settings-shell");
  if (!shell) return;
  const query = String(byId("settings-search")?.value || "").trim().toLocaleLowerCase();
  const words = query.split(/\s+/).filter(Boolean);
  shell.classList.toggle("searching", Boolean(words.length));
  let matches = 0;
  let matchingSections = 0;
  for (const panel of shell.querySelectorAll("[data-settings-panel]")) {
    const id = panel.dataset.settingsPanel;
    let panelMatches = 0;
    for (const row of panel.querySelectorAll("[data-search]")) {
      const hit = !words.length || words.every((word) => row.dataset.search.includes(word));
      // Helm's host holds rows of its own: it's never hidden for its keywords alone.
      row.hidden = !hit && !row.hasAttribute("data-morph-keep");
      if (hit) panelMatches += 1;
    }
    for (const group of panel.querySelectorAll(".settings-group")) {
      const rows = group.matches("[data-search]") ? [group] : [...group.querySelectorAll("[data-search]")];
      group.hidden = words.length > 0 && rows.every((row) => row.hidden);
    }
    const jumps = panel.querySelector(".settings-group-nav");
    if (jumps) jumps.hidden = words.length > 0;
    const health = panel.querySelector(".settings-health");
    if (health) health.hidden = words.length > 0;
    panel.hidden = words.length ? !panelMatches : id !== settingsSection;
    matches += panelMatches;
    if (panelMatches) matchingSections += 1;
    const tab = shell.querySelector(`[data-settings-section="${id}"]`);
    if (tab) {
      tab.classList.toggle("active", !words.length && id === settingsSection);
      tab.classList.toggle("empty", words.length > 0 && !panelMatches);
      tab.querySelector(".settings-tab-count").textContent = words.length ? String(panelMatches) : "";
      tab.setAttribute("aria-current", !words.length && id === settingsSection ? "page" : "false");
    }
  }
  shell.querySelector(".settings-no-match").hidden = !words.length || matches > 0;
  document.querySelector(".settings-toolbar [data-settings-clear]").hidden = !words.length;
  text("settings-search-summary", words.length
    ? `${matches} match${matches === 1 ? "" : "es"} across ${matchingSections} section${matchingSections === 1 ? "" : "s"}`
    : `Search across all ${SETTINGS_SECTIONS.length} sections`);
}

function settingsSaveState(state, detail = "") {
  const badge = byId("settings-save-state");
  if (!badge) return;
  badge.className = `settings-save-state ${state}`;
  badge.textContent = {
    saving: "SAVING…", saved: "ALL CHANGES SAVED", failed: detail ? `NOT SAVED · ${detail}` : "NOT SAVED",
  }[state] || "ALL CHANGES SAVED";
}

function flagSettingRow(row, state) {
  const flag = row?.querySelector(":scope > .setting-flag");
  if (!row || !flag) return;
  row.classList.remove("saving", "saved", "rejected");
  void row.offsetWidth;
  row.classList.add(state);
  flag.textContent = {saving: "SAVING", saved: "SAVED", rejected: "NOT SAVED"}[state] || "";
}

async function saveSettings(values, rows = [], extra = {}) {
  const id = ++settingsSaveSequence;
  settingsPendingSaves.set(id, {rows, revert: extra.revert, started: Date.now()});
  rows.forEach((row) => flagSettingRow(row, "saving"));
  settingsSaveState("saving");
  const accepted = await command("workspace", {page: "settings", operation: "save", save_id: id, values, ...(extra.hotkeys ? {hotkeys: extra.hotkeys} : {}), ...(extra.recordedProfile !== undefined ? {recorded_profile: extra.recordedProfile} : {}), ...(extra.recordingId ? {recording_id: extra.recordingId, recorded_command_id: extra.recordedCommandId} : {})});
  if (!accepted) settleSettingsSave(id, false, "the command deck could not reach Void Compass");
  // Should no snapshot confirm it, a save the channel accepted stands.
  window.setTimeout(() => { if (settingsPendingSaves.has(id)) settleSettingsSave(id, true); }, 4000);
  return accepted;
}

function settleSettingsSave(id, ok, detail = "") {
  const pending = settingsPendingSaves.get(id);
  if (!pending) return;
  settingsPendingSaves.delete(id);
  pending.rows.forEach((row) => flagSettingRow(row, ok ? "saved" : "rejected"));
  if (!ok) pending.revert?.();
  settingsSaveState(ok ? (settingsPendingSaves.size ? "saving" : "saved") : "failed", ok ? "" : detail);
}

function settleSettingsSaves(data = {}) {
  const result = data.last_save || {};
  const id = number(result.id);
  if (!id) return;
  // Saves up to this one have been applied in order; this one may have failed.
  for (const pendingId of [...settingsPendingSaves.keys()]) {
    if (pendingId < id) settleSettingsSave(pendingId, true);
    else if (pendingId === id) settleSettingsSave(pendingId, Boolean(result.ok), String(result.detail || ""));
  }
}

function settingValue(input) {
  if (input.type === "checkbox") return input.checked;
  if (input.dataset.settingType === "number") return number(input.value);
  return input.value.trim();
}

async function saveShipSequence(input, reset = false, recordedProfile = undefined, recordingId = undefined) {
  const rows = (model.workspace?.data?.voice?.ship?.groups || []).flatMap((group) => group.rows || []);
  const editors = rows.flatMap((row) => row.editors?.length ? row.editors : row.default_sequence?.length ? [row] : []);
  const defaults = new Map(editors.map((editor) => [editor.id, editor.default_sequence || []]));
  const previous = input.defaultValue;
  if (reset) input.value = (defaults.get(input.dataset.shipMacro) || []).join("\n");
  const macros = {};
  document.querySelectorAll("[data-ship-macro]").forEach((editor) => {
    const steps = editor.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (JSON.stringify(steps) !== JSON.stringify(defaults.get(editor.dataset.shipMacro))) macros[editor.dataset.shipMacro] = steps;
  });
  const revert = () => { input.value = previous; input.defaultValue = previous; };
  const accepted = await saveSettings({watcher_ship_macros: macros}, [input.closest(".voice-command")], {revert, recordedProfile, recordingId});
  if (accepted) input.defaultValue = input.value;
  return accepted;
}

async function saveSettingsHotkeys(rows, message) {
  const inputs = [...document.querySelectorAll("[data-hotkey-action]")];
  const hotkeys = Object.fromEntries(inputs.map((input) => [input.dataset.hotkeyAction, input.value.trim()]));
  // The same shortcut on two actions is refused by Python; say why here.
  const owners = new Map();
  for (const input of inputs) {
    const chord = input.value.trim().toLocaleLowerCase();
    if (!chord) continue;
    if (owners.has(chord)) {
      text("hotkey-status", `${input.value.trim()} is already used by ${owners.get(chord)}. Choose another shortcut.`);
      inputs.forEach((item) => { item.value = item.dataset.saved || ""; });
      rows.forEach((row) => flagSettingRow(row, "rejected"));
      return false;
    }
    owners.set(chord, input.closest(".setting-row")?.querySelector(".setting-copy b")?.textContent || "another action");
  }
  const revert = () => {
    inputs.forEach((item) => { item.value = item.dataset.saved || ""; });
    text("hotkey-status", "That shortcut could not be used; the previous bindings are kept.");
  };
  const accepted = await saveSettings({}, rows, {hotkeys, revert});
  if (accepted) {
    inputs.forEach((item) => { item.dataset.saved = item.value; });
    if (message) text("hotkey-status", message);
  }
  return accepted;
}

// A re-render must not wipe what the commander is doing: an input with
// focus, a hotkey being recorded, unsaved theme colours or saves in flight.
function settingsCanRerender() {
  const root = byId("settings-workspace");
  if (!root) return false;
  if (hotkeyCaptureAction || settingsPendingSaves.size || helmBusy()) return false;
  if (themeWorkshopOpen()) return false;
  const focused = document.activeElement;
  // The rail's sections and the JUMP TO links only move about the page: one just clicked doesn't hold redraws back
  // (Settings › Pocket Deck wouldn't list a phone pairing while its tab had the focus).
  return !(focused && root.contains(focused) && focused.matches("input, select, textarea, button")
    && !focused.matches(".settings-tab, .settings-group-link"));
}

// What the page shows, without the live numbers updateSettingsLive handles.
// Settings › Hotkeys' live readout (5.7.3): the controllers Void Compass sees and
// what's held, asked of the app a few times a second while it's on screen.
let controllerLiveTimer = 0;
async function controllerLive() {
  controllerLiveTimer = 0;
  const box = document.getElementById("controller-live");
  if (!box || !box.isConnected) return;
  // Asked only while it's on screen; looked at again now and then until it is.
  if (box.offsetParent === null || document.hidden) {
    controllerLiveTimer = window.setTimeout(controllerLive, 1000);
    return;
  }
  try {
    const response = await fetch(apiUrl("/api/data/controllers"), {cache: "no-store"});
    const live = response.ok ? await response.json() : null;
    if (live) {
      const devices = (live.devices || []).map((row) => row.name).join(" · ");
      text("controller-devices", devices || (live.error ? `None seen (${live.error})` : "None seen: plug one in and it shows here"));
      text("controller-down", (live.down || []).join(" · ") || "Nothing");
    }
  } catch (_error) {
    // The next look tries again.
  }
  if (!controllerLiveTimer && document.getElementById("controller-live")) {
    controllerLiveTimer = window.setTimeout(controllerLive, document.hidden ? 1500 : 250);
  }
}

function startControllerLive() {
  if (!controllerLiveTimer && document.getElementById("controller-live")) controllerLive();
}

// Settings › Voice's live parts (5.7.3): the download, the level meter and the
// mic test, asked of the app quickly only while something is moving.
const VOICE_STAGES = {starting: "Starting…", engine: "Downloading whisper.cpp…", unpacking: "Unpacking whisper.cpp…",
  model: "Downloading the speech model…"};
const VOICE_OPEN = ["opening", "listening", "test"];
let voiceLiveTimer = 0;
let voiceRemoveArmed = 0;

function drawVoiceLive(live) {
  const listen = model.workspace?.data?.voice?.listen || {};
  const download = live.download || {};
  const busy = Boolean(VOICE_STAGES[download.stage]);
  const open = VOICE_OPEN.includes(live.stage);
  const progress = byId("voice-progress");
  if (progress) {
    progress.hidden = !busy;
    const share = Math.round(100 * (Number(download.done) || 0) / Math.max(1, Number(download.total) || 1));
    progress.style.setProperty("--done", `${share}%`);
    progress.querySelector("span").textContent = busy ? `${VOICE_STAGES[download.stage]} ${share}%` : "";
  }
  const fetchButton = byId("voice-download");
  if (fetchButton) fetchButton.hidden = Boolean(listen.installed) || busy;
  const remove = byId("voice-remove");
  if (remove) remove.disabled = busy || open || live.stage === "hearing";
  const cancel = byId("voice-cancel");
  if (cancel) cancel.hidden = !busy;
  text("voice-hearing-state", download.stage === "failed" ? `The download failed: ${download.error || "no reason given"}. Try again in a moment.`
    : busy ? "Downloading its hearing…" : !listen.installed ? "Not downloaded yet."
    : !listen.enabled ? "Downloaded. Switch it on above." : live.blocked || "Ready: hold your talk key and speak.");
  text("voice-latency", live.stage === "hearing" ? "Recognising your words…" : live.engine === "warming" ? "Warming recognition in the background…"
    : `${live.engine === "ready" ? "Recognition is warm." : "Recognition wakes when you speak."}${live.latency_ms != null ? ` Last recognition: ${(live.latency_ms / 1000).toFixed(2)} s after release.` : ""}`);
  const meter = byId("voice-meter");
  if (meter) meter.style.setProperty("--level", open ? String(Math.min(1, (Number(live.level) || 0) * 6)) : "0");
  const test = byId("voice-test");
  if (test) {
    test.disabled = !(listen.enabled && listen.installed) || open || live.stage === "hearing";
    test.textContent = live.testing && open ? "LISTENING…" : live.testing && live.stage === "hearing" ? "HEARING…" : "TEST MIC";
  }
  text("voice-test-note", open ? (live.stage === "opening" ? "Opening the microphone…"
    : `${live.stage === "test" ? "Testing… say something." : "Listening…"} ${Number(live.seconds || 0).toFixed(1)} s`)
    : live.stage === "hearing" ? "Working out what you said…"
    : live.heard ? `It heard: “${live.heard}”` : live.note || "Say something for a few seconds, then hear it back.");
  return open || busy || live.stage === "hearing";
}

async function voiceLive() {
  voiceLiveTimer = 0;
  const box = document.getElementById("voice-hearing");
  if (!box || !box.isConnected) return;
  if (box.offsetParent === null || document.hidden) {
    voiceLiveTimer = window.setTimeout(voiceLive, 1000);
    return;
  }
  let quick = false;
  try {
    const response = await fetch(apiUrl("/api/data/listen"), {cache: "no-store"});
    const live = response.ok ? await response.json() : null;
    if (live) quick = drawVoiceLive(live);
  } catch (_error) {
    // The next look tries again.
  }
  if (!voiceLiveTimer && document.getElementById("voice-hearing")) {
    voiceLiveTimer = window.setTimeout(voiceLive, quick ? 120 : 1000);
  }
}

function startVoiceLive() {
  if (!voiceLiveTimer && document.getElementById("voice-hearing")) voiceLive();
}

function voiceLiveNow() {
  window.clearTimeout(voiceLiveTimer);
  voiceLiveTimer = 0;
  voiceLive();
}

function settingsFingerprint(data = {}) {
  const pocket = data.pocket || {};
  return JSON.stringify({
    values: data.values, hotkeys: data.hotkeys, themes: data.themes,
    profile: data.profile, paths: data.paths, editor: [data.theme_editor?.name, data.theme_editor?.custom],
    galnet: [data.galnet?.status, data.galnet?.detail, (data.galnet?.articles || []).length, data.galnet?.updated_at],
    eddn: data.eddn, controllers: data.controllers, voice: data.voice, backups: data.backups,
    // Pocket Deck: its server coming up, a pairing code, a device paired or forgotten. Not a device's last-seen
    // time, which moves each time it asks for news.
    pocket: [pocket.running, pocket.port, pocket.error, pocket.urls, pocket.code, pocket.pairing?.code, pocket.pairing?.until,
      (pocket.devices || []).map((row) => [row.id, row.name, row.address])],
  });
}

// A control whose change alters what else Settings shows lets go of the focus that holds a redraw back, and the
// page is drawn from the newest snapshot (the one its change brought may have come already).
function letSettingsRedraw(control) {
  control?.blur?.();
  if (model.workspace?.page === "settings") renderWorkspace(model);
}

function cacheRebuildMeta(state = {}) {
  const parts = [];
  const processed = Math.max(0, number(state.processed));
  const total = Math.max(0, number(state.total));
  const systems = Math.max(0, number(state.systems));
  if (total) parts.push(`${numeric(Math.min(processed, total))} / ${numeric(total)} JOURNAL FILES`);
  if (systems) parts.push(`${numeric(systems)} SYSTEMS`);
  return parts.join(" · ") || (state.running ? "COUNTING JOURNAL FILES" : "WAITING TO START");
}

function updateSettingsLive(data = {}) {
  const state = data.cache_rebuild || {};
  const running = Boolean(state.running);
  const status = ["working", "failed", "warning", "ready"].includes(state.status) ? state.status : "ready";
  const percent = clamp(state.percent);
  const panel = byId("settings-cache-rebuild");
  if (panel) panel.className = `cache-rebuild-state ${status}`;
  text("settings-cache-phase", state.phase || (running ? "Preparing" : "Ready"));
  text("settings-cache-detail", state.detail || "No cache rebuild has run for this profile this session.");
  text("settings-cache-percent", `${numeric(percent)}%`);
  text("settings-cache-meta", cacheRebuildMeta(state));
  text("settings-cache-elapsed", number(state.elapsed_seconds) > 0 ? `${numeric(state.elapsed_seconds, 1)}S ELAPSED` : "");
  const meter = byId("settings-cache-meter");
  if (meter) meter.setAttribute("aria-valuenow", String(percent));
  const bar = byId("settings-cache-bar");
  if (bar) bar.style.width = `${percent}%`;
  const button = byId("settings-cache-rebuild-button");
  if (button) {
    button.disabled = running;
    button.textContent = running ? "REBUILDING CACHE…" : "REBUILD CACHE";
    button.classList.toggle("busy", running);
    if (running) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }
  if (data.health) {
    text("settings-health-level", data.health.level || "NOMINAL");
    text("settings-health-detail", settingsHealthDetail(data.health));
  }
}

let heldControl = null;
let deferredWorkspace = null;
document.addEventListener("pointerdown", (event) => {
  heldControl = event.target.closest?.("button, select, a, [role='button'], label") || null;
}, true);
function releaseHeldControl() {
  heldControl = null;
  const waiting = deferredWorkspace;
  deferredWorkspace = null;
  // After the click this release makes has been handled.
  if (waiting) setTimeout(() => renderWorkspace(model.workspace?.page === waiting.workspace?.page ? model : waiting), 0);
}
document.addEventListener("pointerup", releaseHeldControl, true);
document.addEventListener("pointercancel", releaseHeldControl, true);
window.addEventListener("blur", releaseHeldControl);

function renderWorkspace(state) {
  const workspace = state.workspace || {};
  const page = workspace.page || "";
  if (page !== currentPage || !workspace.ready) {
    if (page === currentPage && workspace.error) {
      const root = byId(`${page}-workspace`);
      if (root) {
        root.classList.remove("loading-panel");
        root.innerHTML = `<div class="workspace-empty"><b>COMMANDER RECORD LINK INTERRUPTED</b><span>${escapeHtml(workspace.error)}</span><button type="button" data-page="${escapeHtml(page)}">RETRY PANEL</button></div>`;
      }
    }
    return;
  }
  workspaceSyncTicket += 1;
  if (workspaceSyncTimer) window.clearTimeout(workspaceSyncTimer);
  workspaceSyncTimer = 0;
  if (pageLayoutEditing === page) return;
  // The archive's session clock ticks every second, and its science read
  // reports its age in tenths: neither alone may redraw Explore. Redrawn
  // every refresh, its orrery was rebuilt and the page wouldn't scroll.
  const archive = workspace.data?.archive;
  const fingerprintData = page === "explore" && archive
    ? {...workspace.data, archive: {...archive, current: {...(archive.current || {}), elapsed: ""},
      science_status: {...(archive.science_status || {}), age_seconds: null}}}
    : (workspace.data || {});
  const fingerprint = page === "settings" ? settingsFingerprint(workspace.data) : JSON.stringify(fingerprintData);
  if (page === "settings" && workspaceFingerprints[page]) {
    updateSettingsLive(workspace.data || {});
    startControllerLive();
    startVoiceLive();
    settleSettingsSaves(workspace.data || {});
    showSettingsTestResult(workspace.data?.tools || {});
    if (fingerprint === workspaceFingerprints[page] || !settingsCanRerender()) return;
    workspaceFingerprints[page] = fingerprint;
    renderSettingsWorkspace(workspace.data || {});
    return;
  }
  if (page === "explore" && workspace.data?.archive) {
    const elapsed = byId("analytics-workspace")?.querySelector(".archive-current > strong");
    if (elapsed) elapsed.textContent = String(workspace.data.archive.current?.elapsed || "00:00:00");
  }
  if (workspaceFingerprints[page] === fingerprint) return;
  const root = byId(`${page}-workspace`);
  const focused = document.activeElement;
  const profileChanged = (page === "planet-materials" && root?.dataset.profileKey !== workspace.data?.profile_key)
    || (page === "explore" && byId("analytics-workspace")?.dataset.profileKey !== profileKey);
  if (!profileChanged && root?.contains(focused) && focused?.matches("input, textarea, select, [contenteditable='true']") && !focused?.matches("[data-refresh-on-change]")) return;
  // A button held down mustn't be redrawn before it's let go: the press and
  // the release would land on two different buttons and the click is lost
  // (5.5.5). The redraw waits for the release.
  if (root && heldControl && root.contains(heldControl)) {
    deferredWorkspace = state;
    return;
  }
  workspaceFingerprints[page] = fingerprint;
  const renderers = {
    "system-map": renderSystemMap,
    "planet-materials": (data) => renderPlanetary(data, PLANETARY_UI),
    explore: (data) => {
      renderExploreWorkspace(data, EXPLORE_WORKSPACE_UI);
    },
    profile: renderProfileWorkspace,
    chronicle: () => renderHistory(WORKSHOP_UI, profileKey),
    // 5.6.1: Mission Control is the Expeditions page (expeditions.js).
    mission: (data) => renderExpeditions(data, WORKSHOP_UI),
    mining: renderMiningWorkspace,
    rhino: (data) => renderRhino(data, WORKSHOP_UI),
    materials: (data) => renderMaterials(data, WORKSHOP_UI),
    "ship-builder": (data) => renderShipBuilderPage(data, WORKSHOP_UI),
    powerplay: renderPowerplayWorkspace,
    carrier: renderCarrierWorkspace,
    achievements: renderAchievementsWorkspace,
    settings: renderSettingsWorkspace,
    colonisation: renderColonisationWorkspace,
    bgs: renderBgsWorkspace,
    trading: renderTradingWorkspace,
    watcher: (data) => renderWatcher(data, WORKSHOP_UI),
    postcards: (data) => renderPostcards(data, WORKSHOP_UI),
    screenshots: (data) => renderScreenshots(data, WORKSHOP_UI),
    capsules: (data) => renderCapsules(data, WORKSHOP_UI),
    cards: (data) => renderCards(data, WORKSHOP_UI),
    games: (data) => renderGames(data, WORKSHOP_UI),
  };
  renderers[page]?.(workspace.data || {});
  preparePageLayout(page);
}

function renderOverview(state) {
  // Your companion is the header's (face, line and rota), so not a panel here as well.
  const activity = state.activity || {};
  renderBridge({...activity, panels: (activity.panels || []).filter((panel) => panel.id !== "crew")}, WORKSHOP_UI);
  renderShipCard(state);
  renderSystemStatus(state);
  renderSystemFacts(state);
  renderPorts(state);
  renderSites(state);
  renderDecision(state);
  renderPreflight(state);
  renderSurvey(state);
  renderRoute(state);
  renderMetrics(state);
  renderSessionPulse(state);
  renderCodexHunt(state);
  renderDeckLayout(state);
  renderPriorities(state);
  renderEvents(state);
}

function renderDashboard(state) {
  renderCompanionChrome(state.companion || (state.workspace?.page === "watcher" ? state.workspace.data : null) || state.overlay_studio?.options || {});
  const nextProfileKey = model.profile?.key || "default";
  if (nextProfileKey !== profileKey) {
    cancelPageLayout();
    resetSystemMap();
    profileKey = nextProfileKey;
    Object.keys(pageLayoutDefaults).forEach((page) => delete pageLayoutDefaults[page]);
    workspaceFingerprints = {};
    resetColonisation();
    resetTrading();
    resetMining();
    resetRhino();
    resetMaterials();
    resetShipBuilderPage();
    resetCards();
    resetExpeditions();
    resetPlanetary();
    analyticsView = "trends";
    deckLayoutDraft = null;
    deckLayoutFingerprint = "";
    decisionTagsFingerprint = "";
    flightLogFilter = "ALL";
    flightLogSearch = "";
    flightLogEventsFingerprint = "";
    const flightLogSearchInput = byId("flightlog-search");
    if (flightLogSearchInput) flightLogSearchInput.value = "";
    preflightFingerprint = "";
    preflightSignalFingerprint = "";
    preflightExpanded = false;
    surveyBodiesFingerprint = "";
    resetExploreProfile();
    routeHorizonFingerprint = "";
    sessionHighlightsFingerprint = "";
    codexCandidatesFingerprint = "";
    galnetRenderKey = "";
    galnetTickerIndex = 0;
    galnetTickerId = "";
    galnetSelectedId = "";
    galnetRotationSettingsKey = "";
    if (galnetRotationTimer) window.clearTimeout(galnetRotationTimer);
    galnetRotationTimer = 0;
    byId("galnet-reader").hidden = true;
    atlasRequested = false;
    const atlasFrame = byId("atlas-frame");
    if (atlasFrame) {
      atlasFrame.removeAttribute("src");
      atlasFrame.dataset.url = "";
    }
    byId("atlas-frame-shell")?.classList.remove("ready");
    // 5.7.8: Settings › Appearance › Start page, else the page you last had open.
    const startPage = SOLO_PAGE || (["overview", "explore"].includes(model.profile?.start_page) ? model.profile.start_page : null);
    const savedPage = startPage || localStorage.getItem(`voidcompass.dashboard.page.${profileKey}`) || "overview";
    showPage(document.querySelector(`[data-page-name="${CSS.escape(savedPage)}"]`) ? savedPage : "overview");
  }
  renderHeader(model);
  // 5.8.7: the plugins on: their hidden hosts, their pages in the sidebar.
  syncPlugins(model.plugins, {ui: WORKSHOP_UI, solo: Boolean(SOLO_PAGE), theme: model.theme, showPage});
  renderAdaptive(model);
  renderFlightLog(model);
  if (currentPage === "overview" && !model.ui?.flight_log_mode) renderOverview(model);
  if (currentPage === "explore") {
    renderExploreSystem(model, EXPLORE_WORKSPACE_UI);
    renderIntelligence(model);
    renderExpedition(model);
  }
  if (currentPage === "records") {
    renderMetrics(model);
    renderIntelligence(model);
    renderEvents(model);
  }
  renderGalnet(model);
  text("footer-region", `REGION ${(regionName(model) || "UNKNOWN").toUpperCase()}`);
  renderSources(model);
  renderUpdateNotice(model.update || {});
  renderWorkspace(model);
  preparePageLayout(currentPage);
  // The Studio has a richer DOM than the briefing pages. Hydrate it only
  // while visible so routine journal publications stay inexpensive.
  if (currentPage === "overlay-studio") renderOverlayStudio(model);
  const requestedPage = model.ui?.page_request || {};
  const requestedId = number(requestedPage.id, 0);
  if (!SOLO_PAGE && requestedId > pageRequestId && document.querySelector(`[data-page-name="${CSS.escape(requestedPage.page || "")}"]`)) {
    pageRequestId = requestedId;
    showPage(requestedPage.page);
  }
  // The Route page follows each publish while it's open (its plots and dock searches land here).
  renderRoutePage();
  renderAtlas(model);
  if (model.system_map) renderSystemMap(model.system_map);
  const appVersion = model.app?.version || "DEV";
  text("rail-version", `v${appVersion} // WEBVIEW2`);
  text("boot-version", `v${appVersion}`);
  renderAbout(model);
  text("overview-subtitle", model.profile?.profile_label || "Journal-backed field intelligence");
  if (currentPage === "map" && !model.boot?.active) ensureAtlas();
}

function renderState(state) {
  const incoming = state || {};
  // A response fetched before Python stopped booting may arrive after a newer
  // inactive snapshot. Reject it and let syncSnapshot fetch the current one.
  if (bootReleaseStarted && incoming.boot?.active && !incoming.onboarding?.active) return false;
  if (incoming.onboarding?.active) {
    bootReleaseStarted = false;
  } else if (!incoming.boot?.active) {
    bootReleaseStarted = true;
  }
  model = incoming;
  if (SOLO_PAGE && model.popout_workspaces?.[SOLO_PAGE] && model.workspace?.page !== SOLO_PAGE) {
    // Sent as the main window's is, {page, ready, data}: wrapped again, the page saw none of its data
    // (a popped-out companion page fell back to The Watcher once the main window moved on).
    model = {...model, workspace: model.popout_workspaces[SOLO_PAGE]};
  }
  if (model.watcher_renderer_logging) {
    window.bootScene?.watchRenderer?.((renderer, reason) => command("watcher_renderer", {surface: "boot", renderer, ...(reason ? {reason} : {})}));
  }
  applyTheme(model.theme || {});
  applyTextSize(model.ui?.text_scale_percent, model.ui?.text_min_px);
  document.body.classList.toggle("reduced-motion", Boolean(model.ui?.reduced_motion));
  const nextBootActive = Boolean(model.boot?.active || model.onboarding?.active);
  const leavingBoot = bootActive && !nextBootActive;
  bootActive = nextBootActive;
  // Keep startup work out of the active boot phase; the final five-second
  // handoff hold below is the safe window to hydrate the deck behind it.
  renderBoot(model);
  if (nextBootActive) return true;
  if (!musicDeck) {
    musicDeck = createMusicDeck({apiUrl, showToast, byId, escapeHtml, duration});
    musicDeck.showPage(currentPage === "music");
  }
  musicDeck.update(model);
  if (leavingBoot) {
    // The boot curtain remains visible for five seconds. Hydrate the deck
    // behind it now so the first revealed frame is already complete.
    renderDashboard(model);
    return true;
  }
  renderDashboard(model);
  return true;
}

function setConnection(online) {
  const node = byId("connection-light").parentElement;
  node.classList.toggle("online", online);
  text("connection-state", online ? "LIVE" : "RECONNECTING");
}

async function syncSnapshot() {
  for (let attempt = 0; attempt < 3; attempt++) {
    const state = await getJson("/api/snapshot");
    if (renderState(state) !== false) {
      lastClientError = "";
      setConnection(true);
      return;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 120));
  }
  throw new Error("Stale boot snapshot persisted after handoff");
}

window.addEventListener("voidcompass:boot-recover", async () => {
  if (bootRecoveryPending || model.onboarding?.active
      || (document.body.classList.contains("ready") && byId("boot").hidden)) return;
  bootRecoveryPending = true;
  try {
    await syncSnapshot();
  } catch (error) {
    reportClientError(error, "boot-recover");
  } finally {
    bootRecoveryPending = false;
  }
});

// Ground targets are profile data as well as overlay state. The command is
// accepted by the loopback server before its coalesced snapshot publication
// runs, so give that publication one compositor turn and then pull the
// authoritative state. This keeps the coordinate fields, Studio readout,
// workspace and cockpit compass in step after a manual edit.
function queueGroundTargetRefresh() {
  if (groundTargetRefreshTimer) window.clearTimeout(groundTargetRefreshTimer);
  groundTargetRefreshTimer = window.setTimeout(async () => {
    groundTargetRefreshTimer = 0;
    try {
      await syncSnapshot();
    } catch (error) {
      reportClientError(error, "ground-target-refresh");
    }
  }, 90);
}

async function eventLoop() {
  while (true) {
    try {
      const event = await getJson(`/api/events?since=${revision}&wait=12`);
      if (event.closing) return;
      const nextRevision = number(event.revision, -1);
      if (nextRevision !== revision) {
        // Commit the revision only after its snapshot has fetched and rendered.
        // Otherwise one transient WebView2/loopback failure leaves the page
        // waiting forever because the failed revision appears consumed.
        await syncSnapshot();
        revision = nextRevision;
      }
    } catch (_error) {
      reportClientError(_error, "event-loop");
      setConnection(false);
      await new Promise((resolve) => window.setTimeout(resolve, 700));
    }
  }
}

function showPage(name) {
  if (name === "orders") openWatcherTab("orders");
  if (name === "ground") setPlanetaryView("ground");
  if (name === "system-map") setExploreView("map", EXPLORE_WORKSPACE_UI);
  name = LEGACY_PAGE_REDIRECTS[name] || name;
  const page = document.querySelector(`[data-page-name="${CSS.escape(name)}"]`);
  if (!page) return;
  if (pageLayoutEditing && pageLayoutEditing !== name) cancelPageLayout();
  if (name === "settings" && currentPage !== "settings") workspaceFingerprints.settings = "";
  currentPage = name;
  syncSystemMap();
  if (!SOLO_PAGE) localStorage.setItem(`voidcompass.dashboard.page.${profileKey}`, name);
  document.querySelectorAll(".page").forEach((node) => node.classList.toggle("active", node === page));
  const navPage = navigationPage(name);
  document.querySelectorAll(".nav-item[data-page]").forEach((node) => {
    const active = node.dataset.page === navPage;
    node.classList.toggle("active", active);
    if (active) node.setAttribute("aria-current", "page");
    else node.removeAttribute("aria-current");
  });
  document.querySelectorAll(".suite-tabs [data-page]").forEach((node) => node.classList.toggle("active", node.dataset.page === name));
  document.querySelector(".pages").classList.toggle("atlas-active", name === "map");
  if (name !== "map") {
    document.body.classList.remove("atlas-focus");
    text("atlas-focus-toggle", "FOCUS MAP");
  }
  document.querySelector(".pages").scrollTo({top: 0, behavior: "instant"});
  updateFaces();
  requestPageChange(name);
  if (name === "map" && !model.boot?.active) ensureAtlas();
  if (name === "map") syncAtlasViewport();
  if (name === "map") window.setTimeout(syncAtlasLayerRequest, 160);
  if (name === "overlay-studio") renderOverlayStudio(model);
  if (name === "route") renderRoutePage();
  // 5.8.3: the Journal Log, a page of its own.
  if (name === "journal-log") renderJournalLog(byId("journal-log-workspace"), EXPLORE_WORKSPACE_UI);
  if (name === "overview") renderOverview(model);
  if (name === "records") {
    renderMetrics(model);
    renderIntelligence(model);
    renderEvents(model);
  }
  // Refresh immediately when returning to a page that was idle.
  if (name === "explore" && model?.flight) {
    renderExploreSystem(model, EXPLORE_WORKSPACE_UI);
    renderIntelligence(model);
    renderExpedition(model);
  }
  musicDeck?.showPage(name === "music");
  preparePageLayout(name);
}

// The Route page (5.7.8): PLOT ROUTE out of Explore & Survey, as it was.
function renderRoutePage() {
  if (currentPage !== "route") return;
  // Elite's own route is listed there too while the page has none: a new one plotted in the galaxy map redraws it.
  const game = model?.tiles?.route;
  renderRoutePlotter(byId("route-workspace"), EXPLORE_WORKSPACE_UI, `${model?.survey_rev ?? 0}:${model?.flight?.system || ""}:${game?.destination || ""}:${game?.jumps ?? ""}`);
}

let soloBeat = 0;
function requestPageChange(name) {
  if (SOLO_PAGE) {
    if (name !== SOLO_PAGE) return;
    // A popped-out window says which page it shows, every few seconds, without
    // moving the main window's page.
    command("page_changed", {page: name, window: "popout"});
    window.clearInterval(soloBeat);
    soloBeat = window.setInterval(() => command("page_changed", {page: name, window: "popout"}), 10000);
    return;
  }
  const ticket = ++workspaceSyncTicket;
  if (workspaceSyncTimer) window.clearTimeout(workspaceSyncTimer);
  workspaceSyncTimer = 0;
  command("page_changed", {page: name});
  if (!byId(`${name}-workspace`)) return;
  let attempt = 0;
  const retry = () => {
    if (ticket !== workspaceSyncTicket || currentPage !== name) return;
    const workspace = model.workspace || {};
    if (workspace.page === name && workspace.ready) return;
    attempt += 1;
    command("page_changed", {page: name});
    if (attempt < 5) {
      workspaceSyncTimer = window.setTimeout(retry, 350 + attempt * 300);
    }
  };
  workspaceSyncTimer = window.setTimeout(retry, 450);
}

// Drags happen on one display: the pointer maps onto that display's pixels
// and the surface stays inside it. MOVE TO DISPLAY crosses between screens.
function studioPointerPosition(event, drag) {
  const rect = byId("studio-desktop").getBoundingClientRect();
  const monitor = studioMonitor();
  const row = studioOverlay(drag.id);
  if (!row || !monitor || rect.width <= 0 || rect.height <= 0) return null;
  const x = Math.round(drag.startX + (event.clientX - drag.clientX) * monitor.width / rect.width);
  const y = Math.round(drag.startY + (event.clientY - drag.clientY) * monitor.height / rect.height);
  return {
    x: Math.max(monitor.left, Math.min(x, monitor.left + monitor.width - row.width)),
    y: Math.max(monitor.top, Math.min(y, monitor.top + monitor.height - row.height)),
    monitor,
  };
}

function beginStudioDrag(event, card) {
  const row = studioOverlay(card.dataset.overlayId);
  if (!row || event.button !== 0) return;
  selectStudioOverlay(row.id);
  studioDragging = {
    id: row.id, pointerId: event.pointerId,
    clientX: event.clientX, clientY: event.clientY,
    startX: row.x, startY: row.y,
  };
  card.setPointerCapture(event.pointerId);
  card.classList.add("dragging");
  event.preventDefault();
}

function moveStudioDrag(event, card) {
  if (!studioDragging || studioDragging.ending || studioDragging.pointerId !== event.pointerId || studioDragging.id !== card.dataset.overlayId) return;
  const position = studioPointerPosition(event, studioDragging);
  if (!position) return;
  studioPendingPosition = {card, position};
  if (!studioDragFrame) studioDragFrame = requestAnimationFrame(() => {
    studioDragFrame = 0;
    const pending = studioPendingPosition;
    studioPendingPosition = null;
    if (!pending || !studioDragging) return;
    const {card: activeCard, position: active} = pending;
    const row = studioOverlay(studioDragging.id);
    placeStudioCard(activeCard, {...row, x: active.x, y: active.y}, active.monitor);
    const local = `X ${active.x - active.monitor.left} · Y ${active.y - active.monitor.top}`;
    text("studio-pointer-position", `${active.monitor.label} · ${local}`);
    text("studio-selected-position", local);
  });
  const now = performance.now();
  if (now - studioMoveSentAt >= 50) {
    studioMoveSentAt = now;
    command("overlay_studio", {operation: "move", overlay_id: studioDragging.id, x: position.x, y: position.y, commit: false, sequence: ++studioMoveSequence});
  }
}

function endStudioDrag(event, card) {
  if (!studioDragging || studioDragging.pointerId !== event.pointerId || studioDragging.id !== card.dataset.overlayId) return;
  const drag = studioDragging;
  const position = studioPointerPosition(event, drag);
  studioDragging.ending = true;
  card.classList.remove("dragging");
  try { card.releasePointerCapture(event.pointerId); } catch (_error) { /* already released */ }
  if (!position) {
    studioDragging = null;
    return;
  }
  const row = studioOverlay(drag.id);
  placeStudioCard(card, {...row, x: position.x, y: position.y}, position.monitor);
  command("overlay_studio", {operation: "move", overlay_id: drag.id, x: position.x, y: position.y, commit: true, sequence: ++studioMoveSequence})
    .finally(() => {
      const current = studioOverlay(drag.id);
      if (current) Object.assign(current, {x: position.x, y: position.y, monitor: position.monitor.id});
      studioDragging = null;
      studioFingerprint = "";
      renderOverlayStudio(model);
    });
}

async function nudgeStudioOverlay(vector) {
  const row = studioOverlay(studioSelectedId);
  if (!row) return false;
  const [dx, dy] = String(vector || "0,0").split(",").map((value) => number(value));
  const monitor = studioMonitorOf(row);
  const x = Math.max(monitor.left, Math.min(row.x + dx, monitor.left + monitor.width - row.width));
  const y = Math.max(monitor.top, Math.min(row.y + dy, monitor.top + monitor.height - row.height));
  return command("overlay_studio", {operation: "move", overlay_id: row.id, x, y, commit: true, sequence: ++studioMoveSequence});
}

// Keep the surface's place on its screen when it moves to another display.
async function moveStudioToDisplay(targetId) {
  const row = studioOverlay(studioSelectedId);
  const target = studioMonitors().find((monitor) => monitor.id === targetId);
  if (!row || !target) return false;
  const source = studioMonitorOf(row);
  const x = target.left + Math.max(0, Math.min(row.x - source.left, target.width - row.width));
  const y = target.top + Math.max(0, Math.min(row.y - source.top, target.height - row.height));
  const accepted = await command("overlay_studio", {operation: "move", overlay_id: row.id, x, y, commit: true, sequence: ++studioMoveSequence});
  if (accepted) {
    Object.assign(row, {x, y, monitor: target.id});
    studioMonitorId = target.id;
    studioFingerprint = "";
    renderOverlayStudio(model);
  }
  return accepted;
}

async function toggleStudioOverlay(id, wanted) {
  const row = studioOverlay(id);
  if (!row || Boolean(row.enabled) === Boolean(wanted)) return true;
  const accepted = await command("overlay_studio", {operation: "toggle", overlay_id: id});
  if (accepted) showToast(`${row.label} ${wanted ? "enabled" : "disabled"}`);
  return accepted;
}

document.addEventListener("click", async (event) => {
  const flightLogFilterButton = event.target.closest("[data-flightlog-filter]");
  if (flightLogFilterButton) {
    flightLogFilter = flightLogFilterButton.dataset.flightlogFilter || "ALL";
    flightLogEventsFingerprint = "";
    renderFlightLogEvents(model, true);
    return;
  }
  const layoutOpen = event.target.closest("[data-page-layout-open]");
  if (layoutOpen) {
    beginPageLayout(layoutOpen.dataset.pageLayoutOpen);
    return;
  }
  if (event.target.closest("[data-page-layout-cancel]")) {
    cancelPageLayout();
    return;
  }
  if (event.target.closest("[data-page-layout-reset]")) {
    await resetPageLayout();
    return;
  }
  if (event.target.closest("[data-page-layout-save]")) {
    await savePageLayout();
    return;
  }
  const panelMove = event.target.closest("[data-panel-move]");
  if (panelMove && pageLayoutEditing) {
    const panel = panelMove.closest("[data-layout-panel]");
    const panels = panel ? layoutPanels(panel.parentElement) : [];
    const index = panels.indexOf(panel);
    const targetIndex = index + (panelMove.dataset.panelMove === "up" ? -1 : 1);
    if (index >= 0 && targetIndex >= 0 && targetIndex < panels.length) {
      if (targetIndex < index) panel.parentElement.insertBefore(panel, panels[targetIndex]);
      else panel.parentElement.insertBefore(panel, panels[targetIndex].nextSibling);
      refreshPanelLayoutHandles(pageLayoutEditing);
    }
    return;
  }
  const analyticsTab = event.target.closest("[data-analytics-view]");
  if (analyticsTab) {
    analyticsView = analyticsTab.dataset.analyticsView || "trends";
    document.querySelectorAll("[data-analytics-view]").forEach((button) => {
      const active = button === analyticsTab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll("[data-analytics-panel]").forEach((panel) => { panel.hidden = panel.dataset.analyticsPanel !== analyticsView; });
    return;
  }
  const studioDisplay = event.target.closest("[data-studio-display]");
  if (studioDisplay) {
    showStudioDisplay(studioDisplay.dataset.studioDisplay);
    return;
  }
  const studioMoveDisplay = event.target.closest("[data-studio-move-display]");
  if (studioMoveDisplay) {
    const target = studioMonitors().find((monitor) => monitor.id === studioMoveDisplay.dataset.studioMoveDisplay);
    if (await moveStudioToDisplay(studioMoveDisplay.dataset.studioMoveDisplay)) showToast(`Moved to ${target?.label || "the other display"}`);
    return;
  }
  if (handleColonisationClick(event, WORKSHOP_UI, () => renderColonisationWorkspace(model.workspace?.data || {}))) return;
  if (handleBgsClick(event, WORKSHOP_UI)) return;
  if (handleOrdersClick(event, WORKSHOP_UI)) return;
  if (handleTradingClick(event, WORKSHOP_UI)) return;
  if (handleMiningClick(event, WORKSHOP_UI)) return;
  if (handleRhinoClick(event, WORKSHOP_UI)) return;
  if (event.target.closest?.("#studio-groups [data-og-op], #studio-selected-groups [data-og-member]")) {
    handleOverlayGroupsClick(event, WORKSHOP_UI, model?.overlay_studio || {});
    return;
  }
  if (handleExpeditionsClick(event, WORKSHOP_UI)) return;
  if (handlePlanetaryClick(event, PLANETARY_UI)) return;
  const studioCard = event.target.closest(".studio-overlay-card");
  if (studioCard) {
    selectStudioOverlay(studioCard.dataset.overlayId);
    return;
  }
  // A row's switch toggles the surface in its change handler; the rest of the
  // row selects it and brings its display onto the stage.
  const studioRow = event.target.closest(".studio-index-row");
  if (studioRow && !event.target.closest(".studio-row-switch")) {
    selectStudioOverlay(studioRow.dataset.overlayId, true);
    return;
  }
  const studioNudge = event.target.closest("[data-studio-nudge]");
  if (studioNudge) {
    await nudgeStudioOverlay(studioNudge.dataset.studioNudge);
    return;
  }
  const surveyBodyButton = event.target.closest("#survey-body-list .survey-body-row");
  if (surveyBodyButton) {
    openExploreBody(surveyBodyButton, EXPLORE_WORKSPACE_UI);
    return;
  }
  const systemMapButton = event.target.closest("[data-system-map-body]");
  if (systemMapButton) {
    event.preventDefault();
    openSystemMap({system: systemMapButton.dataset.system || model.survey?.system || "", bodyId: systemMapButton.dataset.systemMapBody, name: systemMapButton.dataset.body || ""});
    return;
  }
  const pageButton = event.target.closest("[data-page]");
  if (pageButton) {
    // Links into the companion page may name its tab (5.7.7: ORDERS).
    if (pageButton.dataset.page === "watcher" && pageButton.dataset.watcherOpen) openWatcherTab(pageButton.dataset.watcherOpen);
    // Links into Explore may name the view they belong to.
    if (pageButton.dataset.page === "explore" && pageButton.dataset.exploreView === "route") {
      // An old link into the PLOT ROUTE tab: it's the Route page now.
      event.preventDefault();
      showPage("route");
      return;
    }
    if (pageButton.dataset.page === "explore" && pageButton.dataset.exploreView) {
      setExploreView(pageButton.dataset.exploreView, EXPLORE_WORKSPACE_UI);
    }
    // Links into Settings may name the section to open.
    if (pageButton.dataset.page === "settings" && pageButton.dataset.settingsSection) {
      settingsSection = pageButton.dataset.settingsSection;
      // From inside Settings (Voice's and Pocket Deck's buttons to Helm) it isn't drawn again: the section changes here.
      const search = byId("settings-search");
      if (search) search.value = "";
      applySettingsView();
    }
    // Links into Overlay Studio may name the overlay to select there.
    if (pageButton.dataset.page === "overlay-studio" && pageButton.dataset.studioSelect) {
      studioSelectedId = pageButton.dataset.studioSelect;
      studioFingerprint = "";
    }
    showPage(pageButton.dataset.page);
    return;
  }
  if (event.target.closest("[data-settings-clear]")) {
    byId("settings-search").value = "";
    applySettingsView();
    byId("settings-search").focus();
    return;
  }
  const settingsJump = event.target.closest("[data-settings-jump]");
  if (settingsJump) {
    const group = byId(settingsJump.dataset.settingsJump);
    if (group?.matches("details")) group.open = true;
    group?.querySelector("h4")?.focus({preventScroll: true});
    group?.scrollIntoView({block: "start", behavior: model.ui?.reduced_motion || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
    return;
  }
  const settingsTab = event.target.closest("[data-settings-section], [data-settings-goto]");
  if (settingsTab) {
    settingsSection = settingsTab.dataset.settingsSection || settingsTab.dataset.settingsGoto;
    const search = byId("settings-search");
    if (search) search.value = "";
    applySettingsView();
    settingsTab.closest(".pages")?.scrollTo({top: 0, behavior: "instant"});
    return;
  }
  if (handleThemeWorkshopClick(event, THEME_UI)) return;
  const themeOption = event.target.closest("[data-theme-name]");
  if (themeOption) {
    const name = themeOption.dataset.themeName;
    if (themeOption.classList.contains("active")) return;
    if (await command("set_theme", {name})) {
      document.querySelectorAll(".theme-option").forEach((node) => {
        const active = node === themeOption;
        node.classList.toggle("active", active);
        node.setAttribute("aria-pressed", String(active));
      });
      showToast(`Theme changed to ${name}`);
    }
    return;
  }
  const browseFolder = event.target.closest("[data-settings-browse]");
  if (browseFolder) {
    const input = browseFolder.closest(".setting-row")?.querySelector("input[data-setting]");
    browseFolder.disabled = true;
    try {
      const api = window.pywebview?.api;
      if (!api?.choose_folder) throw new Error("Folder picker unavailable");
      const selected = await api.choose_folder();
      if (selected && input) {
        input.value = String(selected);
        input.dispatchEvent(new Event("change", {bubbles: true}));
      }
    } catch (error) {
      showToast(error.message || "Folder picker unavailable");
    } finally {
      browseFolder.disabled = false;
    }
    return;
  }
  const revealSecret = event.target.closest("[data-settings-reveal]");
  if (revealSecret) {
    const input = revealSecret.closest(".setting-control")?.querySelector("input");
    if (input) {
      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      revealSecret.textContent = showing ? "SHOW" : "HIDE";
      revealSecret.setAttribute("aria-pressed", String(!showing));
    }
    return;
  }
  const achievementCategory = event.target.closest("[data-achievement-category]");
  const achievementStatus = event.target.closest("[data-achievement-state]");
  if (achievementCategory || achievementStatus) {
    if (achievementCategory) achievementUi.category = achievementCategory.dataset.achievementCategory;
    if (achievementStatus) achievementUi.status = achievementStatus.dataset.achievementState;
    achievementUi.visible = 24;
    renderAchievementCatalogue(model.workspace?.data || {});
    const attribute = achievementCategory ? "achievementCategory" : "achievementState";
    const selected = achievementCategory ? achievementUi.category : achievementUi.status;
    [...document.querySelectorAll("#achievement-categories button, #achievement-states button")]
      .find((button) => button.dataset[attribute] === selected)?.focus({preventScroll: true});
    return;
  }
  if (event.target.closest("#achievement-more")) {
    achievementUi.visible += 24;
    renderAchievementCatalogue(model.workspace?.data || {});
    return;
  }
  const recordHotkey = event.target.closest("[data-hotkey-record]");
  if (recordHotkey) {
    if (hotkeyCaptureAction) await finishHotkeyCapture("Starting a new capture…");
    hotkeyCaptureAction = recordHotkey.dataset.hotkeyRecord;
    const accepted = await command("workspace", {page: "settings", operation: "capture_begin"});
    if (!accepted) {
      hotkeyCaptureAction = "";
      text("hotkey-status", "Recorder could not suspend the active shortcuts.");
      return;
    }
    text("hotkey-status", "PRESS THE COMPLETE SHORTCUT · ESC CANCELS");
    recordHotkey.closest(".hotkey-row")?.classList.add("recording");
    recordHotkey.focus({preventScroll: true});
    return;
  }
  const addCommand = event.target.closest("#voice-command-add");
  if (addCommand) {
    const box = byId("voice-command-new");
    const form = box.querySelector(".voice-definition");
    if (!form.dataset.commandId) form.dataset.commandId = "custom_" + Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, "0")).join("");
    box.hidden = false;
    form.querySelector('[data-command-field="name"]').focus();
    return;
  }
  const commandControl = event.target.closest("[data-command-save], [data-command-delete], [data-command-restore], [data-command-cancel]");
  if (commandControl) {
    const root = commandControl.closest(".voice-definition");
    if (commandControl.hasAttribute("data-command-cancel")) { byId("voice-command-new").hidden = true; return; }
    commandControl.blur();
    await saveVoiceCommand(root, commandControl.hasAttribute("data-command-delete") ? "delete" : commandControl.hasAttribute("data-command-restore") ? "restore" : "save");
    return;
  }
  const voiceChoice = event.target.closest("[data-voice-choice]");
  if (voiceChoice) {
    const key = voiceChoice.dataset.voiceChoice;
    const card = voiceChoice.closest(".input-card");
    const choices = [...card.querySelectorAll("[data-voice-choice]")];
    const previous = choices.find((button) => button.getAttribute("aria-pressed") === "true");
    const paint = (selected) => choices.forEach((button) => button.setAttribute("aria-pressed", String(button === selected)));
    paint(voiceChoice);
    await saveSettings({[key]: voiceChoice.dataset.value}, [card], {revert: () => paint(previous)});
    voiceChoice.blur();
    voiceLiveNow();
    return;
  }
  const voiceFilterButton = event.target.closest("[data-voice-filter]");
  if (voiceFilterButton) {
    voiceFilter = voiceFilterButton.dataset.voiceFilter;
    voiceFilterButton.blur();
    applyVoiceFilter();
    return;
  }
  const voiceEdit = event.target.closest("[data-voice-edit]");
  if (voiceEdit) {
    const row = voiceEdit.closest(".voice-command");
    const editor = row.querySelector(".voice-editor");
    editor.hidden = !editor.hidden;
    if (editor.hidden) voiceOpenEditors.delete(row.dataset.voiceRow);
    else voiceOpenEditors.add(row.dataset.voiceRow);
    voiceEdit.setAttribute("aria-expanded", String(!editor.hidden));
    voiceEdit.textContent = editor.hidden ? "EDIT COMMAND" : "CLOSE EDITOR";
    return;
  }
  const voiceTab = event.target.closest("[data-voice-tab]");
  if (voiceTab) {
    const root = voiceTab.closest(".voice-editor");
    voiceActiveTabs.set(root.closest(".voice-command").dataset.voiceRow, voiceTab.dataset.voiceTab);
    root.querySelectorAll("[data-voice-tab]").forEach((tab) => tab.setAttribute("aria-pressed", String(tab === voiceTab)));
    root.querySelectorAll("[data-voice-editor]").forEach((editor) => { editor.hidden = editor.dataset.voiceEditor !== voiceTab.dataset.voiceTab; });
    return;
  }
  const recordSequence = event.target.closest("[data-sequence-record]");
  if (recordSequence) {
    recordSequence.blur();
    await sequenceControl("sequence_record", {target: recordSequence.dataset.sequenceRecord, place: byId("sequence-new-place")?.value || "ship"});
    return;
  }
  if (event.target.closest("[data-sequence-review]")) { byId("sequence-recorder")?.scrollIntoView({block: "center"}); return; }
  if (event.target.closest("[data-sequence-stop]")) { await sequenceControl("sequence_stop"); return; }
  if (event.target.closest("[data-sequence-discard]")) { await sequenceControl("sequence_discard"); return; }
  if (event.target.closest("[data-sequence-use]")) { await useSequenceRecording(); return; }
  const resetSequence = event.target.closest("[data-ship-macro-reset]");
  if (resetSequence) {
    const input = resetSequence.closest(".voice-sequence")?.querySelector("[data-ship-macro]");
    if (input) await saveShipSequence(input, true);
    return;
  }
  // Settings › Voice (5.7.3): its hearing's buttons.
  const voiceButton = event.target.closest("#voice-download, #voice-cancel, #voice-test, #voice-play, #voice-remove");
  if (voiceButton) {
    voiceButton.blur();
    if (voiceButton.id === "voice-play") {
      const sound = new Audio(apiUrl(`/api/data/listen-test?at=${Date.now()}`));
      sound.play().catch(() => showToast("It couldn't be played"));
      return;
    }
    if (voiceButton.id === "voice-remove" && !voiceRemoveArmed) {
      voiceButton.textContent = "PRESS AGAIN TO REMOVE";
      voiceRemoveArmed = window.setTimeout(() => { voiceRemoveArmed = 0; voiceButton.textContent = "REMOVE MODELS"; }, 4000);
      return;
    }
    if (voiceButton.id === "voice-remove") {
      window.clearTimeout(voiceRemoveArmed);
      voiceRemoveArmed = 0;
      voiceButton.textContent = "REMOVE MODELS";
    }
    const operation = {"voice-download": "listen_download", "voice-cancel": "listen_cancel", "voice-test": "listen_test",
      "voice-remove": "listen_remove"}[voiceButton.id];
    const accepted = await command("workspace", {page: "settings", operation});
    if (voiceButton.id === "voice-remove") showToast(accepted ? "Its hearing is removed" : "Some of its files couldn't be removed");
    voiceLiveNow();
    return;
  }
  const hotkeyFilterButton = event.target.closest("[data-hotkey-filter]");
  if (hotkeyFilterButton) {
    hotkeyFilter = hotkeyFilterButton.dataset.hotkeyFilter || "all";
    try { window.localStorage.setItem("voidcompass.settings.hotkeyFilter", hotkeyFilter); } catch (_error) { /* private */ }
    hotkeyFilterButton.blur();
    applyHotkeyFilter();
    applyVoiceFilter();
    return;
  }
  // 5.7.3: a controller button, learned by Void Compass itself (the page can't see a pad without focus).
  const learnButton = event.target.closest("[data-controller-learn]");
  if (learnButton) {
    const listening = learnButton.closest(".hotkey-row")?.classList.contains("learning");
    learnButton.blur();
    await command("workspace", {page: "settings", operation: listening ? "controller_cancel" : "controller_learn",
      hotkey: learnButton.dataset.controllerLearn});
    return;
  }
  const clearButton = event.target.closest("[data-controller-clear]");
  if (clearButton) {
    clearButton.blur();
    await command("workspace", {page: "settings", operation: "controller_clear", hotkey: clearButton.dataset.controllerClear});
    return;
  }
  const clearHotkey = event.target.closest("[data-hotkey-clear]");
  if (clearHotkey) {
    const input = document.querySelector(`[data-hotkey-action="${CSS.escape(clearHotkey.dataset.hotkeyClear)}"]`);
    if (input) input.value = "";
    await saveSettingsHotkeys([clearHotkey.closest(".setting-row")], "Shortcut cleared.");
    return;
  }
  if (event.target.closest("#hotkey-defaults")) {
    for (const row of model.workspace?.data?.hotkeys || []) {
      const input = document.querySelector(`[data-hotkey-action="${CSS.escape(row.action)}"]`);
      if (input) input.value = row.default || "";
    }
    await saveSettingsHotkeys([...document.querySelectorAll(".hotkey-row")], "Default shortcuts restored.");
    return;
  }
  const galnetSettingsRefresh = event.target.closest("#galnet-settings-refresh");
  if (galnetSettingsRefresh) {
    await refreshGalnet(galnetSettingsRefresh);
    return;
  }
  if (event.target.closest("#galnet-settings-clear")) {
    if (!window.confirm("Clear locally cached Galnet dispatches?")) return;
    const accepted = await command("clear_galnet_cache");
    showToast(accepted ? "Galnet cache cleared" : "Galnet is busy; try again after the current refresh");
    return;
  }
  const workspaceButton = event.target.closest("[data-ws-page]");
  if (workspaceButton) {
    event.preventDefault();
    if (workspaceButton.disabled) return;
    const page = workspaceButton.dataset.wsPage;
    const operation = workspaceButton.dataset.wsOp;
    const payload = {page, operation};
    for (const [datasetKey, payloadKey] of [["expeditionId", "expedition_id"], ["objectiveId", "objective_id"], ["achievementId", "achievement_id"], ["bodyKey", "body_key"], ["pinId", "pin_id"], ["planId", "plan_id"], ["bookmarkId", "bookmark_id"], ["sessionIndex", "session_index"], ["carrierId", "carrier_id"], ["shipId", "ship_id"], ["returnLaterId", "id"], ["slot", "slot"], ["system", "system"], ["name", "name"], ["dossier", "dossier"], ["text", "text"]]) {
      if (workspaceButton.dataset[datasetKey] !== undefined) payload[payloadKey] = workspaceButton.dataset[datasetKey];
    }
    if (page === "carrier" && payload.carrier_id === undefined) {
      payload.carrier_id = byId("carrier-workspace")?.dataset.carrierId || null;
    }
    if (workspaceButton.dataset.status !== undefined) payload.status = workspaceButton.dataset.status;
    if (workspaceButton.dataset.index !== undefined) payload.index = number(workspaceButton.dataset.index, -1);
    if (workspaceButton.dataset.offset !== undefined) payload.offset = number(workspaceButton.dataset.offset);
    if (workspaceButton.dataset.resultIndex !== undefined) payload.result_index = number(workspaceButton.dataset.resultIndex, -1);
    if (workspaceButton.dataset.visited !== undefined) payload.visited = workspaceButton.dataset.visited === "true";
    if (workspaceButton.dataset.enabled !== undefined) payload.enabled = workspaceButton.dataset.enabled === "true";
    if (["delete", "remove_objective", "delete_objective", "delete_stop", "clear_route", "delete_candidate", "reset", "delete_waypoint", "clear_waypoints", "delete_theme", "delete_bookmark", "delete_build", "clear_slot"].includes(operation)) {
      if (!window.confirm("Confirm this profile-local change?")) return;
      payload.confirmed = true;
    }
    if (operation === "backup_restore") {
      if (!window.confirm("Put this backup back the next time Void Compass starts? What it holds replaces what's there then, and what's there is backed up first.")) return;
      payload.confirmed = true;
    }
    if (operation === "import_pads_picker") {
      try {
        const files = await window.pywebview?.api?.choose_pad_files?.();
        if (!files || !files.length) return;
        payload.operation = "import_pads";
        payload.paths = files;
      } catch (error) {
        showToast(error.message || "Native file picker unavailable");
        return;
      }
    } else if (operation === "backup_picker" || operation === "restore_picker" || operation === "export_pads_picker") {
      try {
        const selected = await window.pywebview?.api?.choose_folder?.();
        if (!selected) return;
        payload.operation = {backup_picker: "backup", restore_picker: "restore", export_pads_picker: "export_pads"}[operation];
        payload.path = String(selected);
        if (payload.operation === "restore") {
          if (!window.confirm("Restore this backup on the next VoidCompass start? The current profile will be preserved as a rollback snapshot.")) return;
          payload.confirmed = true;
        }
      } catch (error) {
        showToast(error.message || "Native folder picker unavailable");
        return;
      }
    } else if (page === "explore" && operation === "add_waypoint") {
      payload.name = byId("waypoint-name")?.value.trim() || "";
      payload.note = byId("waypoint-note")?.value.trim() || "";
      if (!payload.name) return;
    } else if (page === "explore" && operation === "edit_waypoint") {
      const name = window.prompt("Waypoint system:", workspaceButton.dataset.name || "") || "";
      if (!name.trim()) return;
      const note = window.prompt("Waypoint note (optional):", workspaceButton.dataset.note || "");
      if (note === null) return;
      payload.name = name.trim();
      payload.note = note.trim();
    } else if (page === "explore" && operation === "scout_search") {
      Object.assign(payload, {
        reference: byId("scout-reference")?.value.trim() || "",
        mode: byId("scout-mode")?.value || "biology",
        radius: byId("scout-radius")?.value,
        min_signals: byId("scout-signals")?.value,
        min_value: byId("scout-min-value")?.value,
        jump_range: byId("scout-range")?.value,
        max_results: byId("scout-limit")?.value,
      });
      if (!payload.reference || number(payload.radius) <= 0 || number(payload.max_results) <= 0 || number(payload.jump_range) <= 0) {
        showToast("Enter a reference system and positive search values"); return;
      }
    } else if (page === "ground" && operation === "set") {
      const prefix = {
        studio: "studio-ground",
      }[workspaceButton.dataset.groundSource] || "ground";
      payload.lat = byId(`${prefix}-lat`)?.value?.trim() || "";
      payload.lon = byId(`${prefix}-lon`)?.value?.trim() || "";
      const latitude = Number(payload.lat);
      const longitude = Number(payload.lon);
      if (!payload.lat || !payload.lon
          || !Number.isFinite(latitude) || !Number.isFinite(longitude)
          || latitude < -90 || latitude > 90
          || longitude < -180 || longitude > 180) {
        showToast("Enter a latitude from −90 to 90 and longitude from −180 to 180");
        return;
      }
    } else if (page === "ground" && operation === "add_pin") {
      payload.label = byId("field-marker-label")?.value.trim() || "Field marker";
    } else if (page === "powerplay" && operation === "add_objective") {
      Object.assign(payload, {
        title: byId("powerplay-objective-title")?.value.trim() || "",
        kind: byId("powerplay-objective-kind")?.value || "general",
        system: byId("powerplay-objective-system")?.value.trim() || "",
        commodity: byId("powerplay-objective-commodity")?.value.trim() || "",
        target: byId("powerplay-objective-target")?.value,
        notes: byId("powerplay-objective-notes")?.value.trim() || "",
      });
      if (!payload.title || number(payload.target) < 1) return;
    } else if (page === "carrier" && ["plot_route", "save_route", "update_route_details"].includes(operation)) {
      payload.name = byId("carrier-route-name")?.value.trim() || "Carrier expedition";
      payload.reserve = byId("carrier-route-reserve")?.value;
      payload.systems = (byId("carrier-route-systems")?.value || "").split(/\r?\n/).map((row) => row.trim()).filter(Boolean);
      if (operation === "plot_route" && !payload.systems.length) return;
    } else if (page === "carrier" && operation === "import_route") {
      payload.reference = byId("carrier-spansh-reference")?.value.trim() || "";
      payload.name = byId("carrier-route-name")?.value.trim() || "Carrier expedition";
      payload.reserve = byId("carrier-route-reserve")?.value;
      if (!payload.reference) return;
    } else if (page === "carrier" && operation === "tritium_search") {
      payload.reference = byId("tritium-reference")?.value.trim() || "";
      payload.range = byId("tritium-range")?.value;
      if (!payload.reference || number(payload.range) <= 0) return;
    } else if (page === "carrier" && operation === "add_stop") {
      payload.system = byId("carrier-add-system")?.value.trim() || "";
      if (!payload.system) return;
    } else if (page === "carrier" && ["save_discord_details", "discord_status"].includes(operation)) {
      payload.destination = byId("carrier-discord-destination")?.value.trim() || "";
      payload.note = byId("carrier-discord-note")?.value.trim() || "";
      payload.departure = byId("carrier-discord-departure")?.value.trim() || "";
    } else if (page === "settings" && operation === "test_edsm") {
      payload.commander = byId("setting-edsm-name")?.value.trim() || "";
      payload.api_key = byId("setting-edsm-key")?.value.trim() || "";
      if (!payload.commander || !payload.api_key) return;
    } else if (page === "settings" && operation === "test_raven") {
      payload.api_key = byId("setting-raven-key")?.value.trim() || "";
      if (!payload.api_key) return;
    } else if (page === "settings" && operation === "test_discord") {
      payload.url = byId("setting-discord")?.value.trim() || "";
      if (!payload.url) return;
    } else if (page === "settings" && operation === "rebuild_cache") {
      if (!window.confirm("Rebuild the active profile's journal cache now?")) return;
      payload.upload_edsm = Boolean(byId("setting-cache-edsm")?.checked);
      updateSettingsLive({cache_rebuild: {
        running: true, status: "working", phase: "Preparing", percent: 0,
        detail: "Preparing the active profile before scanning journal history.",
      }});
    }
    const cacheRebuildCommand = page === "settings" && operation === "rebuild_cache";
    workspaceButton.disabled = true;
    const accepted = await command("workspace", payload);
    if (!cacheRebuildCommand) workspaceButton.disabled = false;
    // PAIR A DEVICE and STOP: the code shown, or taken away, at once.
    if (page === "settings" && String(operation).startsWith("pocket_")) letSettingsRedraw(workspaceButton);
    if (cacheRebuildCommand) {
      if (!accepted) updateSettingsLive(model.workspace?.data || {});
      showToast(accepted ? "Cache rebuild started — progress is shown in Diagnostics" : "A cache rebuild is already running");
    } else {
      const groundTargetCommand = page === "ground" && ["set", "set_current", "return_ship", "clear", "toggle_popup"].includes(operation);
      showToast(accepted
        ? groundTargetCommand ? "Compass target saved and overlay refreshed" : "Command applied"
        : "That action is not available from current journal state");
      if (accepted && groundTargetCommand) {
        workspaceFingerprints.ground = "";
        workspaceFingerprints["planet-materials"] = "";
        queueGroundTargetRefresh();
      }
    }
    return;
  }
  const filterButton = event.target.closest("[data-feed-filter]");
  if (filterButton) {
    feedFilter = filterButton.dataset.feedFilter || "ALL";
    document.querySelectorAll("[data-feed-filter]").forEach((node) => node.classList.toggle("active", node === filterButton));
    feedFingerprint = "";
    renderEvents(model);
    return;
  }
  const button = event.target.closest("[data-command]");
  if (!button || button.disabled) return;
  const action = button.dataset.command;
  if (action === "rebuild_cache" && !window.confirm("Rebuild the profile's journal cache now?")) return;
  button.classList.add("busy");
  button.setAttribute("aria-busy", "true");
  const payload = button.dataset.target ? {target: button.dataset.target} : {};
  if (button.dataset.enabled !== undefined) payload.enabled = button.dataset.enabled === "true";
  const accepted = await command(action, payload);
  button.classList.remove("busy");
  button.removeAttribute("aria-busy");
  // A copy reports in the Event Feed: whether it reached the clipboard.
  if (accepted && !["copy_next", "set_auto_copy"].includes(action)) showToast("Command handed to the flight computer");
});

document.addEventListener("input", (event) => {
  if (event.target.id === "sequence-recording-preview") sequenceUi.draft = event.target.value;
  if (event.target.id === "flightlog-search") {
    flightLogSearch = event.target.value;
    flightLogEventsFingerprint = "";
    renderFlightLogEvents(model, true);
  } else if (event.target.id === "achievement-filter") {
    achievementUi.search = event.target.value;
    achievementUi.visible = 24;
    renderAchievementCatalogue(model.workspace?.data || {});
  }
});

// Settings save as they change. Overlays are Overlay Studio's alone.
document.addEventListener("change", (event) => {
  if (handleExpeditionsChange(event, WORKSHOP_UI)) return;
  handlePlanetaryChange(event, PLANETARY_UI);
});

document.addEventListener("change", async (event) => {
  const target = event.target;
  if (!target.closest?.("#settings-workspace, [data-settings-host]")) return;
  if (target.matches("[data-sequence-choice]")) {
    await sequenceControl("sequence_choose", {index: Number(target.dataset.sequenceChoice), action: target.value});
    return;
  }
  if (target.matches("[data-ship-macro]")) {
    await saveShipSequence(target);
    return;
  }
  if (target.matches("[data-rhino-commodity]")) {
    // The Rhino commodities: one list of the ones switched off.
    const all = [...document.querySelectorAll("[data-rhino-commodity]")];
    const hidden = all.filter((input) => !input.checked).map((input) => input.dataset.rhinoCommodity);
    await saveSettings({rhino_commodities_hidden: hidden.join(",")}, [target.closest(".setting-row")], {revert: () => { target.checked = !target.checked; }});
    return;
  }
  if (target.matches("[data-setting]")) {
    const row = target.closest(".setting-row");
    // What to put back if Python refuses this save.
    const previous = target.type === "checkbox" ? !target.checked
      : target.tagName === "SELECT" ? ([...target.options].find((option) => option.defaultSelected)?.value ?? target.value)
        : target.defaultValue;
    const revert = () => {
      if (target.type === "checkbox") target.checked = previous;
      else target.value = previous;
    };
    const accepted = await saveSettings({[target.dataset.setting]: settingValue(target)}, [row], {revert});
    if (accepted && target.tagName === "SELECT") [...target.options].forEach((option) => { option.defaultSelected = option.selected; });
    else if (accepted && target.type !== "checkbox") target.defaultValue = target.value;
    // Pocket Deck switched on or moved: where to open it and PAIR A DEVICE come with the server.
    if (accepted && ["pocket_enabled", "pocket_port"].includes(target.dataset.setting)) letSettingsRedraw(target);
  }
});

document.addEventListener("input", (event) => {
  if (event.target.id === "settings-search") applySettingsView();
  else if (handleThemeWorkshopInput(event, THEME_UI)) return;
  else if (handleOverlayGroupsInput(event)) return;
  else if (!handleMiningInput(event, WORKSHOP_UI) && !handleRhinoInput(event, WORKSHOP_UI) && !handleExpeditionsInput(event) && !handlePlanetaryInput(event, PLANETARY_UI)) handleTradingInput(event, WORKSHOP_UI);
});


document.addEventListener("change", async (event) => {
  if (event.target.id === "achievement-sort") {
    achievementUi.sort = event.target.value;
    achievementUi.visible = 24;
    renderAchievementCatalogue(model.workspace?.data || {});
  } else if (event.target.dataset.deckVisible && deckLayoutDraft) {
    const id = event.target.dataset.deckVisible;
    const hidden = new Set(deckLayoutDraft.hidden);
    if (event.target.checked) hidden.delete(id); else hidden.add(id);
    deckLayoutDraft.hidden = [...hidden];
    event.target.closest(".deck-module-row")?.classList.toggle("off", !event.target.checked);
  } else if (!handleColonisationChange(event, WORKSHOP_UI, model.workspace?.data)) {
    handleBgsChange(event, WORKSHOP_UI);
  }
});

document.addEventListener("submit", (event) => {
  if (handleColonisationSubmit(event, WORKSHOP_UI)) return;
  if (handleTradingSubmit(event, WORKSHOP_UI)) return;
  if (handleMiningSubmit(event, WORKSHOP_UI)) return;
  if (handleRhinoSubmit(event, WORKSHOP_UI)) return;
  if (event.target.closest?.("[data-og-form]")) {
    handleOverlayGroupsSubmit(event, WORKSHOP_UI, model?.overlay_studio || {});
    return;
  }
  if (handleExpeditionsSubmit(event, WORKSHOP_UI)) return;
  if (handlePlanetarySubmit(event, PLANETARY_UI)) return;
  handleBgsSubmit(event, WORKSHOP_UI);
});

byId("customise-deck").addEventListener("click", () => {
  const layout = model.dashboard_layout || {};
  deckLayoutDraft = deckNormalised(layout);
  byId("exploration-doctrine").value = layout.doctrine || "balanced";
  deckAvailable = layout.available_modules || [];
  renderDeckModuleControls(deckAvailable);
  byId("deck-customiser").hidden = false;
  byId("deck-customiser").scrollIntoView({block: "nearest", behavior: "smooth"});
});

byId("preflight-toggle").addEventListener("click", () => {
  preflightExpanded = !preflightExpanded;
  renderPreflight(model);
});

byId("deck-module-controls").addEventListener("click", (event) => {
  const move = event.target.closest("[data-deck-move]");
  const lane = event.target.closest("[data-deck-lane]");
  if (!deckLayoutDraft || (!move && !lane)) return;
  if (move) moveDeckModule(move.dataset.deckMove, Number(move.dataset.step));
  if (lane) {
    const id = lane.dataset.deckLane;
    const at = DECK_LANES.indexOf(deckLane(deckLayoutDraft.lanes, id)) + Number(lane.dataset.step || 1);
    if (DECK_LANES[at]) deckLayoutDraft.lanes[id] = DECK_LANES[at];
  }
  renderDeckModuleControls(deckAvailable);
});

byId("close-deck-customiser").addEventListener("click", () => {
  byId("deck-customiser").hidden = true;
  deckLayoutDraft = null;
  renderDeckLayout(model);
});

byId("save-deck-layout").addEventListener("click", async () => {
  if (!deckLayoutDraft) return;
  const doctrine = byId("exploration-doctrine").value || "balanced";
  const layoutSaved = await command("save_dashboard_layout", {module_order: deckLayoutDraft.order, hidden_modules: deckLayoutDraft.hidden,
    module_lanes: deckLayoutDraft.lanes});
  const doctrineSaved = layoutSaved && await command("set_exploration_doctrine", {doctrine});
  if (layoutSaved && doctrineSaved) {
    byId("deck-customiser").hidden = true;
    deckLayoutDraft = null;
    showToast("Explorer deck saved to this commander profile");
  }
});

function openGalnetReader() {
  const articles = galnetArticles();
  if (!articles.length) return showToast(model.galnet?.detail || "No Galnet dispatches are available");
  galnetSelectedId = articles[galnetTickerIndex]?.id || articles[0].id;
  renderGalnetReader();
  byId("galnet-reader").hidden = false;
  byId("galnet-close").focus();
}

function closeGalnetReader() {
  byId("galnet-reader").hidden = true;
  byId("status-galnet").focus();
}

function moveGalnetSelection(offset) {
  const articles = galnetArticles();
  if (!articles.length) return;
  const current = Math.max(0, articles.findIndex((row) => row.id === galnetSelectedId));
  const next = Math.max(0, Math.min(articles.length - 1, current + offset));
  if (next === current) return;
  galnetSelectedId = articles[next].id || "";
  renderGalnetReader();
  byId("galnet-headlines").querySelector(".galnet-headline-row.active")?.scrollIntoView({block: "nearest"});
}

byId("status-galnet").addEventListener("click", openGalnetReader);
byId("galnet-close").addEventListener("click", closeGalnetReader);
byId("galnet-previous").addEventListener("click", () => moveGalnetSelection(-1));
byId("galnet-next").addEventListener("click", () => moveGalnetSelection(1));
byId("galnet-reader").addEventListener("click", (event) => {
  if (event.target === byId("galnet-reader")) return closeGalnetReader();
  const headline = event.target.closest?.("[data-galnet-select]");
  if (!headline) return;
  galnetSelectedId = headline.dataset.galnetSelect || "";
  renderGalnetReader();
});

async function refreshGalnet(button) {
  button.disabled = true;
  const accepted = await command("refresh_galnet");
  button.disabled = false;
  if (accepted) showToast("Galnet refresh requested");
}
byId("galnet-reader-refresh").addEventListener("click", () => refreshGalnet(byId("galnet-reader-refresh")));

async function performDecisionAction() {
  const primary = model.decision?.primary || {};
  if (!primary.command) return;
  const payload = primary.target ? {target: primary.target} : {};
  const accepted = await command(primary.command, payload);
  if (accepted && primary.command === "open_codex_atlas") {
    atlasLayerRequest = "Codex";
    showPage("map");
  }
}
byId("flightlog-directive-primary").addEventListener("click", performDecisionAction);
byId("decision-primary").addEventListener("click", performDecisionAction);

byId("codex-open-atlas").addEventListener("click", async () => {
  atlasLayerRequest = "Codex";
  const accepted = await command("open_codex_atlas");
  if (accepted) showPage("map");
});

byId("codex-add-objective").addEventListener("click", async () => {
  const target = model.codex_hunt?.target_category || "";
  if (!target) return;
  const accepted = await command("add_codex_objective", {target});
  showToast(accepted ? `${target} added to the active expedition` : "An active expedition is required");
});

byId("studio-overlay-cards").addEventListener("pointerdown", (event) => {
  const card = event.target.closest(".studio-overlay-card");
  if (card) beginStudioDrag(event, card);
});
byId("studio-overlay-cards").addEventListener("pointermove", (event) => {
  const card = event.target.closest(".studio-overlay-card");
  if (card) moveStudioDrag(event, card);
});
byId("studio-overlay-cards").addEventListener("pointerup", (event) => {
  const card = event.target.closest(".studio-overlay-card");
  if (card) endStudioDrag(event, card);
});
byId("studio-overlay-cards").addEventListener("pointercancel", (event) => {
  const card = event.target.closest(".studio-overlay-card");
  if (card) endStudioDrag(event, card);
});

byId("studio-selected-opacity").addEventListener("change", async (event) => {
  const wanted = event.target.value;
  if (!studioSelectedId || !(await command("overlay_studio", {operation: "own_opacity", overlay_id: studioSelectedId, value: Number(wanted)}))) {
    event.target.value = "0";
  }
});
byId("studio-selected-text").addEventListener("change", async (event) => {
  const wanted = event.target.value;
  if (!studioSelectedId || !(await command("overlay_studio", {operation: "own_text", overlay_id: studioSelectedId, value: Number(wanted)}))) {
    event.target.value = "0";
  }
});
document.addEventListener("click", async (event) => {
  const every = event.target.closest?.("[data-studio-every]");
  if (!every) return;
  const where = every.dataset.studioEvery, hide = every.dataset.hide === "1";
  if (hide === false || window.confirm(`Hide every overlay ${where === "maps" ? "on the maps" : "in the menus"}? Each overlay can still be changed in its inspector.`)) {
    if (await command("overlay_studio", {operation: "every_hiding", where, hide})) showToast(`Every overlay ${hide ? "hides" : "stays on screen"} ${where === "maps" ? "on the maps" : "in the menus"}`);
  }
});
byId("studio-selected-tallkeep").addEventListener("change", async (event) => {
  const wanted = event.target.checked;
  if (!studioSelectedId || !(await command("overlay_studio", {operation: "tall_keep", overlay_id: studioSelectedId, keep: wanted}))) {
    event.target.checked = !wanted;
  }
});
byId("studio-selected-maphide").addEventListener("change", async (event) => {
  const wanted = event.target.checked;
  if (!studioSelectedId || !(await command("overlay_studio", {operation: "map_hiding", overlay_id: studioSelectedId, hide: wanted}))) {
    event.target.checked = !wanted;
  }
});
byId("studio-selected-menuhide").addEventListener("change", async (event) => {
  const wanted = event.target.checked;
  if (!studioSelectedId || !(await command("overlay_studio", {operation: "menu_hiding", overlay_id: studioSelectedId, hide: wanted}))) {
    event.target.checked = !wanted;
  }
});
byId("studio-selected-enabled").addEventListener("change", async (event) => {
  const wanted = event.target.checked;
  if (!studioSelectedId || !(await toggleStudioOverlay(studioSelectedId, wanted))) event.target.checked = !wanted;
});
byId("overlay-quick")?.addEventListener("click", async (event) => {
  if (event.target.closest("[data-overlay-group]")) {
    await handleOverlayGroupsClick(event, WORKSHOP_UI, model?.overlay_studio || {});
    return;
  }
  const chip = event.target.closest("[data-overlay-quick]");
  if (!chip || chip.disabled) return;
  const wanted = chip.getAttribute("aria-pressed") !== "true";
  chip.disabled = true;
  try {
    if (await toggleStudioOverlay(chip.dataset.overlayQuick, wanted)) {
      chip.classList.toggle("on", wanted);
      chip.setAttribute("aria-pressed", String(wanted));
    }
  } finally {
    chip.disabled = false;
  }
});
function setOverlayQuickOpen(open) {
  const board = byId("overlay-quick")?.closest(".overlay-switchboard");
  if (!board) return;
  board.classList.toggle("open", open);
  byId("overlay-quick-more")?.setAttribute("aria-expanded", String(open));
}
byId("overlay-quick-more")?.addEventListener("click", () => {
  setOverlayQuickOpen(byId("overlay-quick-more").getAttribute("aria-expanded") !== "true");
});
// The dropdown closes on a click elsewhere or Escape, as menus do.
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest?.(".overlay-switchboard")) setOverlayQuickOpen(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setOverlayQuickOpen(false);
  if (event.key === "Escape" && event.target.id === "settings-search") {
    event.target.value = "";
    applySettingsView();
  }
});
byId("overlay-all-toggle")?.addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const hide = button.getAttribute("aria-pressed") !== "true";
  if (await command("overlay_studio", {operation: "hide_all"})) {
    button.setAttribute("aria-pressed", String(hide));
    button.closest(".overlay-switchboard")?.classList.toggle("all-hidden", hide);
    text("overlay-all-state", hide ? "HIDDEN" : "SHOWN");
  }
});
byId("studio-overlay-index").addEventListener("change", async (event) => {
  const input = event.target.closest("[data-overlay-enable]");
  if (!input) return;
  const wanted = input.checked;
  if (!(await toggleStudioOverlay(input.dataset.overlayEnable, wanted))) input.checked = !wanted;
});
byId("studio-snap-selected").addEventListener("click", async () => {
  if (!studioSelectedId) return;
  if (await command("overlay_studio", {operation: "snap", overlay_id: studioSelectedId})) showToast("Snapped to the nearest edge");
});
byId("studio-reset-selected").addEventListener("click", async () => {
  if (!studioSelectedId || !window.confirm("Reset this overlay to its default screen position?")) return;
  if (await command("overlay_studio", {operation: "reset", overlay_id: studioSelectedId})) showToast("Overlay position reset");
});
// Arrow keys nudge the selected surface 1 px, or 10 px with Shift.
byId("studio-desktop").addEventListener("keydown", async (event) => {
  const step = event.shiftKey ? 10 : 1;
  const vector = {ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0]}[event.key];
  if (!vector || !studioSelectedId) return;
  event.preventDefault();
  await nudgeStudioOverlay(vector.join(","));
});

byId("studio-search").addEventListener("input", (event) => {
  studioSearch = event.target.value || "";
  applyStudioFilters();
});
byId("studio-filter").addEventListener("change", (event) => {
  studioFilter = event.target.value || "all";
  applyStudioFilters();
});

document.querySelectorAll("[data-overlay-option]").forEach((input) => {
  input.addEventListener("change", async () => {
    const requested = Boolean(input.checked);
    if (input.dataset.overlayOption === "station_info_auto_hide_enabled") {
      const timeout = byId("studio-station-timeout");
      if (timeout) timeout.disabled = !requested;
    }
    const accepted = await command("overlay_studio", {
      operation: "toggle_option", key: input.dataset.overlayOption, value: requested,
    });
    if (!accepted) input.checked = !requested;
  });
});

// Each setting saves on its own as it changes; nothing waits on an Apply.
document.querySelectorAll("[data-studio-percent]").forEach((note) => {
  document.querySelector(`[data-studio-setting="${note.dataset.studioPercent}"]`)?.addEventListener("input", (event) => { note.textContent = `${event.target.value}%`; });
});
document.querySelectorAll("[data-studio-setting]").forEach((field) => {
  field.addEventListener("change", async () => {
    const accepted = await command("overlay_studio", {
      operation: "save_settings", [field.dataset.studioSetting]: field.value,
    });
    const flag = field.closest(".studio-field");
    if (!flag) return;
    flag.classList.remove("saved", "rejected");
    void flag.offsetWidth;
    flag.classList.add(accepted ? "saved" : "rejected");
  });
});

byId("studio-layout-mode")?.addEventListener("change", async (event) => {
  const input = event.currentTarget;
  const requested = input.checked;
  if (!(await command("overlay_studio", {operation: "layout_mode", enabled: requested}))) input.checked = !requested;
});

byId("studio-global-fade").addEventListener("input", (event) => queueStudioOpacity(event.target.value));
byId("studio-global-fade").addEventListener("change", (event) => queueStudioOpacity(event.target.value, true));

byId("studio-save-preset").addEventListener("click", async () => {
  const name = window.prompt("Name this overlay layout preset:", "");
  if (!name?.trim()) return;
  const exists = (studioData().presets || []).includes(name.trim());
  if (exists && !window.confirm(`Replace the existing '${name.trim()}' layout?`)) return;
  if (await command("overlay_studio", {operation: "save_preset", name: name.trim()})) showToast(`Saved ${name.trim()}`);
});
byId("studio-apply-preset").addEventListener("click", async () => {
  const name = byId("studio-preset-select").value;
  if (!name) return showToast("Choose a saved layout first");
  if (await command("overlay_studio", {operation: "apply_preset", name})) showToast(`Applied ${name}`);
});
byId("studio-delete-preset").addEventListener("click", async () => {
  const name = byId("studio-preset-select").value;
  if (!name || !window.confirm(`Delete the '${name}' layout preset?`)) return;
  if (await command("overlay_studio", {operation: "delete_preset", name})) showToast(`Deleted ${name}`);
});

installSetup(SETUP_UI);
// A popped-out page is the page alone: no header, so no face drawing behind it.
if (!SOLO_PAGE) {
  startFaces([byId("console-core-face")], apiUrl);
  startPulse(document.querySelector(".console-pulse"));
}
startSounds(apiUrl);
// 5.9.2: Pocket Deck in a window of its own on this PC (Settings, and the Dashboard's button).
document.addEventListener("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest("[data-pocket-window]") : null;
  if (!button) return;
  button.blur();  // (keeping the focus would hold Settings' redraws back)
  window.pywebview?.api?.pop_out?.("pocket-deck", model?.popout_geometry?.["pocket-deck"] || null);
});
// Settings › Pocket Deck: forget one paired device.
document.addEventListener("click", async (event) => {
  const button = event.target instanceof Element ? event.target.closest("[data-pocket-forget]") : null;
  if (!button) return;
  if (!window.confirm("Forget this device? It would need a new code to pair again.")) return;
  button.disabled = true;
  const forgotten = await command("workspace", {page: "settings", operation: "pocket_forget", id: button.dataset.pocketForget});
  showToast(forgotten ? "Device forgotten" : "It couldn't be forgotten");
  if (!forgotten) button.disabled = false;
  letSettingsRedraw(button);
});
// Settings › Appearance › SOUNDS: hear one at the volume chosen (saved or not).
document.addEventListener("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest("[data-sound-try]") : null;
  if (!button) return;
  const volume = Number(document.querySelector('[data-setting="deck_sounds_volume"]')?.value);
  if (Number.isFinite(volume)) setSounds({...soundsConfig(), volume});
  playSound(button.dataset.soundTry, {force: true});
});
byId("console-voice").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const wanted = button.getAttribute("aria-pressed") !== "true";
  button.disabled = true;
  const done = await command("workspace", {page: "watcher", operation: "voice_toggle", value: wanted});
  button.disabled = false;
  showToast(done ? (wanted ? "Your companion speaks aloud again" : "Your companion's voice is off") : "The voice couldn't be changed");
});
document.querySelector('[data-deck-module="ports"]')?.addEventListener("click", (event) => {
  const filter = event.target.closest("[data-port-filter]");
  if (!filter) return;
  portFilter = filter.dataset.portFilter;
  renderPorts(model);
});
byId("console-header-toggle").addEventListener("click", () => setConsoleHeader(!document.documentElement.classList.contains("console-slim")));
setConsoleHeader(document.documentElement.classList.contains("console-slim"));
window.setInterval(renderFaceState, 500);

byId("atlas-frame").addEventListener("load", () => {
  text("atlas-status", "Initialising map scene and commander layers…");
});

window.addEventListener("message", (event) => {
  const frame = byId("atlas-frame");
  const atlasUrl = model.atlas?.url;
  if (!atlasUrl || event.source !== frame.contentWindow) return;
  let expectedOrigin = "";
  try { expectedOrigin = new URL(atlasUrl).origin; } catch (_error) { return; }
  if (event.origin !== expectedOrigin || event.data?.type !== "voidcompass-atlas-ready") return;
  byId("atlas-frame-shell").classList.add("ready");
  text("atlas-status", "Live map linked to this commander profile");
  syncAtlasLayerRequest();
});

byId("atlas-focus-toggle").addEventListener("click", () => {
  const focused = document.body.classList.toggle("atlas-focus");
  text("atlas-focus-toggle", focused ? "DOCK MAP" : "FOCUS MAP");
  syncAtlasViewport();
});

window.addEventListener("keydown", async (event) => {
  if (hotkeyCaptureAction) {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (event.key === "Escape" && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
      await finishHotkeyCapture("Capture cancelled.");
      return;
    }
    if (HOTKEY_MODIFIER_KEYS.has(event.key) || /^(?:Control|Alt|Shift|Meta)(?:Left|Right)$/.test(event.code || "")) {
      text("hotkey-status", "KEEP HOLDING THE MODIFIER · PRESS THE FINAL KEY");
      return;
    }
    const modifiers = [];
    if (event.ctrlKey) modifiers.push("Ctrl");
    if (event.altKey) modifiers.push("Alt");
    if (event.shiftKey) modifiers.push("Shift");
    if (event.metaKey) modifiers.push("Win");
    const media = HOTKEY_MEDIA_KEYS[event.key] || HOTKEY_MEDIA_KEYS[event.code] || "";
    const key = media || hotkeyFinalKey(event);
    if ((!modifiers.length && !media) || !key) {
      text("hotkey-status", "Use Ctrl, Alt, Shift or Win plus a letter, number, F-key or navigation key, or a media key on its own.");
      return;
    }
    const chord = [...modifiers, key].join("+");
    const input = document.querySelector(`[data-hotkey-action="${CSS.escape(hotkeyCaptureAction)}"]`);
    if (input) input.value = chord;
    await finishHotkeyCapture(`Captured ${chord}.`);
    if (input) await saveSettingsHotkeys([input.closest(".setting-row")], `${chord} saved.`);
    return;
  }
  if (event.key === "Escape" && !byId("galnet-reader").hidden) {
    event.preventDefault();
    closeGalnetReader();
    return;
  }
  if (event.key === "Escape" && document.body.classList.contains("atlas-focus")) {
    document.body.classList.remove("atlas-focus");
    text("atlas-focus-toggle", "FOCUS MAP");
    syncAtlasViewport();
  }
}, true);

function movePageLayoutGhost(drag, clientX, clientY) {
  if (!drag.ghost) {
    drag.ghost = document.createElement("div");
    drag.ghost.className = "panel-layout-ghost";
    drag.ghost.innerHTML = `<small>REPOSITION PANEL</small><strong>${escapeHtml(pageLayoutPanelTitle(drag.panel))}</strong>`;
    document.body.appendChild(drag.ghost);
  }
  drag.ghost.style.transform = `translate3d(${Math.round(clientX + 16)}px,${Math.round(clientY + 14)}px,0)`;
}

function pageLayoutDropAt(drag, clientX, clientY) {
  const panels = layoutPanels(drag.container).filter((panel) => panel !== drag.panel);
  if (!panels.length) return null;
  const hit = document.elementFromPoint(clientX, clientY)?.closest?.("[data-layout-panel]");
  let target = hit && hit !== drag.panel && hit.parentElement === drag.container ? hit : null;
  if (!target) {
    target = panels.reduce((nearest, panel) => {
      const rect = panel.getBoundingClientRect();
      const dx = clientX - (rect.left + rect.width / 2);
      const dy = clientY - (rect.top + rect.height / 2);
      const distance = dx * dx + dy * dy;
      return !nearest || distance < nearest.distance ? {panel, distance} : nearest;
    }, null)?.panel || null;
  }
  if (!target) return null;
  const rect = target.getBoundingClientRect();
  const withinRow = clientY >= rect.top && clientY <= rect.bottom;
  const after = withinRow
    ? clientX >= rect.left + rect.width / 2
    : clientY >= rect.top + rect.height / 2;
  return {target, after};
}

function updatePageLayoutDrop(drag, clientX, clientY) {
  const scroller = document.querySelector(".pages");
  const scrollRect = scroller?.getBoundingClientRect();
  if (scroller && scrollRect) {
    const edge = 58;
    if (clientY < scrollRect.top + edge) scroller.scrollTop -= 18;
    else if (clientY > scrollRect.bottom - edge) scroller.scrollTop += 18;
  }
  const nextDrop = pageLayoutDropAt(drag, clientX, clientY);
  if (!nextDrop) return;
  const {target, after} = nextDrop;
  if (pageLayoutDrop?.target === target && pageLayoutDrop.after === after) return;
  document.querySelectorAll(".layout-drop-before,.layout-drop-after").forEach((panel) => {
    panel.classList.remove("layout-drop-before", "layout-drop-after");
  });
  pageLayoutDrop = {target, after};
  target.classList.add(after ? "layout-drop-after" : "layout-drop-before");
}

document.addEventListener("pointerdown", (event) => {
  if (!pageLayoutEditing || (event.button !== undefined && event.button !== 0)) return;
  const grip = event.target.closest?.(".panel-layout-grip");
  const panel = grip?.closest("[data-layout-panel]");
  if (!panel?.parentElement) return;
  event.preventDefault();
  pageLayoutDrag = {
    panel,
    container: panel.parentElement,
    grip,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    active: false,
    ghost: null,
  };
  try { grip.setPointerCapture(event.pointerId); } catch (_error) { /* WebView capture is best effort. */ }
});

document.addEventListener("pointermove", (event) => {
  const drag = pageLayoutDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  event.preventDefault();
  if (!drag.active) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return;
    drag.active = true;
    drag.panel.classList.add("layout-dragging");
    document.body.classList.add("layout-pointer-dragging");
  }
  movePageLayoutGhost(drag, event.clientX, event.clientY);
  updatePageLayoutDrop(drag, event.clientX, event.clientY);
});

function finishPageLayoutDrag(event, commit) {
  const drag = pageLayoutDrag;
  if (!drag || (event?.pointerId !== undefined && drag.pointerId !== event.pointerId)) return;
  if (commit && drag.active && pageLayoutDrop) {
    const {target, after} = pageLayoutDrop;
    if (target !== drag.panel && target.parentElement === drag.container) {
      drag.container.insertBefore(drag.panel, after ? target.nextSibling : target);
    }
  }
  try { drag.grip?.releasePointerCapture(drag.pointerId); } catch (_error) { /* Already released. */ }
  clearPageLayoutPointer();
  if (commit && drag.active) refreshPanelLayoutHandles(pageLayoutEditing);
}

document.addEventListener("pointerup", (event) => finishPageLayoutDrag(event, true));
document.addEventListener("pointercancel", (event) => finishPageLayoutDrag(event, false));

window.addEventListener("error", (event) => {
  reportClientError(event.error || event.message, "window-error");
});

window.addEventListener("unhandledrejection", (event) => {
  reportClientError(event.reason, "unhandled-rejection");
});

window.setInterval(() => text("footer-clock", new Date().toLocaleTimeString([], {hour12: false})), 500);
byId("release-update-later").addEventListener("click", dismissUpdateNotice);
byId("release-update-open").addEventListener("click", async () => {
  if (await command("open", {target: "release_update"})) dismissUpdateNotice();
});
byId("release-update-install").addEventListener("click", (event) => {
  const action = event.currentTarget.dataset.action || "install_update";
  event.currentTarget.disabled = true;
  command(action, {});
});
installPageSuites();
decorateCockpitButtons();
cockpitButtonObserver.observe(document.body, {childList: true, subtree: true});
showPage("overview");
// page-start.js watches for this: a page that never sets it is reported.
window.__voidcompassDeckStarted = true;
eventLoop();

installSystemMap({showPage});

 document.addEventListener("input", (event) => {
  if (event.target.id === "voice-command-search") {
    voiceSearch = event.target.value;
    applyVoiceFilter();
  }
});
