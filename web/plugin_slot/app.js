// A plugin overlay slot (5.8.7): frames the plugin's overlay page (its own origin) and hands it,
// by message, the model the plugin set, the theme and the effects. The plugin page says how tall
// it is, and the window follows.
(() => {
  "use strict";
  const params = new URLSearchParams(location.search);
  const token = params.get("token") || "";
  const overlay = params.get("overlay") || "plugin-1";
  const slot = document.getElementById("slot");
  const frame = document.getElementById("frame");
  let url = "";
  let origin = "";
  let height = 0;
  let last = null;

  function post() {
    if (!last || !origin || !frame.contentWindow) return;
    // The theme with the skin the overlays wear (5.8.1), so a plugin's overlay matches the rest.
    const theme = {...(last.theme || {}), skin: last.skin || ""};
    frame.contentWindow.postMessage({vc: "overlay", model: last.plugin.model, theme, effects: last.effects || {}}, origin);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow || event.origin !== origin) return;
    const message = event.data;
    if (!message || typeof message !== "object") return;
    if (message.vc === "height") {
      height = Math.max(0, Math.min(2000, Math.ceil(Number(message.height) || 0)));
      frame.style.height = `${height}px`;
    }
    if (message.vc === "hello") post();
  });
  frame.addEventListener("load", post);

  function render(snapshot = {}) {
    VoidCompassOverlay.applyTheme(slot, snapshot.theme || {}, snapshot.effects || {});
    const plugin = snapshot.plugin && snapshot.plugin.url ? snapshot.plugin : null;
    last = plugin ? snapshot : null;
    slot.classList.toggle("empty", !plugin);
    if (!plugin) {
      if (url) {
        url = "";
        origin = "";
        frame.removeAttribute("src");
      }
      return;
    }
    if (plugin.url !== url) {
      url = plugin.url;
      try { origin = new URL(url).origin; } catch (_error) { origin = ""; }
      height = 0;
      frame.style.width = "100%";
      // Sound only for a plugin allowed to (notify): set before it loads.
      frame.setAttribute("allow", plugin.sound ? "autoplay" : "");
      frame.src = url;
    } else {
      post();
    }
  }

  function contentHeight() {
    return height || Number(last?.plugin?.height) || 0;
  }

  VoidCompassOverlay.startPolling({token, overlay, render, contentHeight, interval: 250});
})();
