/* Real Sky's pages share these: finding things, escaping text, copy buttons, the settings, and number formats. */
(function (root) {
  "use strict";
  const S = root.Sky;
  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[ch]);
  const plural = (count, word) => `${count.toLocaleString("en-GB")} ${word}${count === 1 ? "" : "s"}`;
  const fixed = (value, digits = 1) => (S.finite(value) ? Number(value).toLocaleString("en-GB", {minimumFractionDigits: digits, maximumFractionDigits: digits}) : "—");
  let settings = {};

  async function loadSettings() {
    settings = (await vc.settings.get().catch(() => ({}))) || {};
    return settings;
  }
  vc.on("settings", (next) => { settings = next || {}; });
  const options = () => ({dust: settings.dust !== false, units: settings.units || "Light years"});
  const dist = (ly) => S.distanceText(ly, options().units);

  /** A button that copies its data-copy text ("clipboard"), saying so for a moment. */
  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-copy]");
    if (!button) return;
    const before = button.textContent;
    const ok = await vc.copy(button.dataset.copy).catch(() => false);
    button.textContent = ok ? "COPIED" : "NOT COPIED";
    setTimeout(() => { button.textContent = before; }, 1200);
  });

  const copyButton = (text, label = "COPY") => `<button type="button" class="ghost rs-copy" data-copy="${esc(text)}">${esc(label)}</button>`;

  /** Where you are now, as main.js describes it (or worked out here, if it hasn't yet). */
  async function here() {
    const kept = await vc.storage.get("here").catch(() => null);
    if (kept) return kept;
    const where = await vc.api.get("/commander/location").catch(() => null);
    if (!where?.system || !Array.isArray(where.coordinates)) return null;
    return RealSky.describe(await RealSky.identify(where.system, where.coordinates), {}, options());
  }

  /** A system's game coordinates by its name, from Spansh (as Void Compass looks it up): [x, y, z] and its name. */
  async function locate(name) {
    const found = await vc.galaxy.position(name);
    const coords = Array.isArray(found?.position) ? found.position : Array.isArray(found?.coords) ? found.coords
      : found && ["x", "y", "z"].every((key) => S.finite(found[key])) ? [found.x, found.y, found.z] : null;
    return coords ? {system: found.system || found.name || name, coords} : null;
  }

  root.UI = {$, esc, plural, fixed, loadSettings, options, dist, copyButton, here, locate, get settings() { return settings; }};
})(self);
