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
  let fit = 1;

  // Fit to the window it really got (5.8.8, as the deck's own overlays do: notes on overlay fit). The window is the
  // plugin's width x the text size x the monitor's scaling; when Windows draws the page at another scale than that,
  // the page is narrower than its width. Its frame then tells it how much (--vc-fit: a .vc-overlay page zooms by it,
  // a page of its own may scale itself by it), and its height goes to the app as it would be at its width, or the
  // window comes out too short for its last rows.
  function fitFor(snapshot) {
    const scale = Math.min(2, Math.max(.75, Number(snapshot?.effects?.text_scale) || 1));
    const wanted = (Number(snapshot?.plugin?.width) || 0) * scale;
    const ratio = window.innerWidth > 0 && wanted > 0 ? window.innerWidth / wanted : 1;
    return ratio < .985 ? Math.max(.4, ratio) : 1;
  }

  function post() {
    if (!last || !origin || !frame.contentWindow) return;
    fit = fitFor(last);
    // The theme with the skin the overlays wear (5.8.1), so a plugin's overlay matches the rest.
    const theme = {...(last.theme || {}), skin: last.skin || ""};
    frame.contentWindow.postMessage({vc: "overlay", model: last.plugin.model, theme, effects: last.effects || {}, fit}, origin);
  }
  window.addEventListener("resize", () => {
    if (last && fitFor(last) !== fit) post();
  });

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

  // The frame is as tall as the page says (its own pixels); the app hears it in the plugin's units.
  function contentHeight() {
    return height ? Math.ceil(height / fit) : Number(last?.plugin?.height) || 0;
  }

  VoidCompassOverlay.startPolling({token, overlay, render, contentHeight, interval: 250});
})();
