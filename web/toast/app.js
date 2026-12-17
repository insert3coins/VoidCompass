// Cockpit notifications and achievements (redrawn 5.9.2 as the Navigation HUD is): what happened, and a small hologram of the
// thing itself (things.js). One page, two overlays: the notifications window shows notices, the achievements window (its own
// switch and place on screen) shows unlocks. It's laid out at a set width and zoomed to its window, and every line wraps, so
// nothing is cut off (overlayfix.md). The hologram is loaded with the first card that has one, and let go when there haven't
// been any for a while.
(() => {
  "use strict";

  const params = new URLSearchParams(location.search);
  const token = params.get("token") || "";
  const overlay = params.get("overlay") || "toast";
  const root = document.getElementById("notifications");
  const deck = document.querySelector(".deck");
  if (overlay === "achievements") deck.classList.add("medal");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const REST_MS = Number(window.__restMs) || 240000;
  const MOOD = {info: "plain", warn: "act", fail: "stop", success: "go"};
  const ring = '<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.2"/>';
  const ICON = {
    plain: `<svg viewBox="0 0 24 24"><path d="M12 2.5 21.5 12 12 21.5 2.5 12Z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 11v6M12 7v1.8" stroke="currentColor" stroke-width="2.2"/></svg>`,
    go: `<svg viewBox="0 0 24 24">${ring}<path d="M7.4 12.4l3.2 3.2 6-7" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>`,
    act: '<svg viewBox="0 0 24 24"><path d="M12 2.6 22 20.5H2Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 9v5.4M12 16.4v1.8" stroke="currentColor" stroke-width="2.2"/></svg>',
  };
  ICON.stop = ICON.act;

  const number = (value, fallback = 0) => { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; };
  function node(tag, className = "", text = "") {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== "") element.textContent = String(text);
    return element;
  }

  // "DSS SIGNALS" as the HUD would say it: "DSS signals". Only a title all in capitals; what has its own letters keeps them.
  const KEPT = /^(DSS|FSS|FSD|SRV|AFMU|HUD|EDSM|EDDN|API|CR|II|III|IV|VI|VII|VIII|[A-Z]?\d.*)$/, NAMES = {RHINO: "Rhino", SCORPION: "Scorpion", SCARAB: "Scarab", NOMAD: "Nomad", "NOVA'S": "Nova's", NOVA: "Nova", LYRA: "Lyra", ASTER: "Aster", AXIOM: "Axiom", MERIDIAN: "Meridian", CODEX: "Codex"};
  function spoken(title) {
    const text = String(title || "");
    if (text !== text.toUpperCase() || !/[A-Z]{2}/.test(text)) return text;
    const said = text.split(" ").map((word) => NAMES[word] || (KEPT.test(word) ? word : word.toLowerCase())).join(" ");
    return said.charAt(0).toUpperCase() + said.slice(1);
  }

  // ---- A card ------------------------------------------------------------------------------------------------------------
  // Where the hologram goes; its symbol is there until that's drawn, and stays when there's nothing to draw.
  function thing(item, mood) {
    const box = node("div", `thing${item.about?.form ? "" : " blank"}`);
    box.setAttribute("aria-hidden", "true");
    const mark = node("i", "mark");
    if (item.icon) mark.textContent = item.icon; else mark.innerHTML = ICON[mood];
    box.append(mark, node("canvas"));
    return box;
  }

  function cardOf(item) {
    const meta = item.meta || {}, won = item.kind === "achievement", mood = won ? "act" : MOOD[item.severity] || "plain";
    const card = node("article", `card ${won ? "achievement" : "notice"}`);
    card.dataset.mood = mood;
    card.append(thing(item, mood));
    const said = node("div", "said");
    if (won) {
      const tier = meta.tier == null ? "" : String(meta.tier).trim(), head = node("small");
      head.append(node("b", "", "Achievement"), node("span", "", `${meta.category || "Exploration"}${tier ? `, ${/^\d+$/.test(tier) ? `tier ${tier}` : tier.toLowerCase()}` : ""}`));
      said.append(head);
    }
    said.append(node("strong", "title", won ? item.title || "Achievement" : spoken(item.title) || "Notification"));
    const words = item.message || (won ? meta.description || "" : "");
    if (words) said.append(node("p", "", words));
    const points = Math.max(0, Math.round(number(meta.points)));
    if (won && points) said.append(node("em", "points", `+${points.toLocaleString()} points`));
    card.append(said, node("i", "life"));
    card.dataset.notificationId = String(item.id);
    // Each card is its own shape for the Dark box fix (5.5.3.3.1).
    card.dataset.windowShape = "box";
    return card;
  }

  // What makes a card: a notice the game repeats while it's up (UNDER ATTACK, hit after hit) stays the same card, its
  // count going up and its time starting again (refresh), without coming in again.
  const signature = (item) => JSON.stringify([item.kind, item.title, item.message, item.icon, item.severity, item.created_at, item.meta]);

  function refresh(card, item) {
    const repeat = Math.max(1, Math.round(number(item.repeat, 1)));
    let count = card.querySelector(".count");
    if (repeat > 1) {
      if (!count) count = card.querySelector(".title").appendChild(node("span", "count"));
      count.textContent = `×${repeat}`;
    } else {
      count?.remove();
    }
    const expires = String(item.expire_at);
    if (card.dataset.expireAt === expires) return;
    const first = card.dataset.expireAt === undefined;
    card.dataset.expireAt = expires;
    card.style.setProperty("--life", `${Math.max(.2, number(item.expire_at) - Date.now() / 1000).toFixed(2)}s`);
    if (!first) card.querySelector(".life").replaceWith(node("i", "life"));   // a new bar drains anew
  }

  // ---- The holograms ---------------------------------------------------------------------------------------------------------
  let holograms = null, loading = false, failed = false, resting = 0, latest = null, theme = {};
  const tones = () => ({plain: theme.accent, go: theme.green, act: theme.yellow, stop: theme.red});
  const won = () => overlay === "achievements";
  function draw() {
    if (!latest) return;
    // An achievement has its medal whatever it was for, with its symbol in it when there's nothing to draw.
    const scene = latest.look?.scene || "full", items = scene === "off" ? [] : (latest.notifications || []).filter((item) => item.about?.form || item.kind === "achievement");
    root.dataset.holo = scene;
    if (!items.length) {
      holograms?.show([], {palette: theme});
      if (holograms && !resting) resting = setTimeout(rest, REST_MS);
      return;
    }
    clearTimeout(resting); resting = 0;
    if (!holograms) { load(); return; }
    const tone = tones();
    holograms.show(items.flatMap((item) => {
      const card = root.querySelector(`[data-notification-id="${Number(item.id)}"]`);
      return card ? [{id: item.id, canvas: card.querySelector("canvas"), about: item.about || {form: "blank"}, tone: tone[card.dataset.mood], medal: item.kind === "achievement"}] : [];
    }), {palette: {...theme, hud: theme.orange, state: theme.accent}, mode: scene, calm: root.classList.contains("reduced-motion")});
  }
  function load() {
    if (loading || failed) return;
    loading = true;
    import("./things.js").then(({Holograms}) => {
      holograms = new Holograms(document.getElementById("deck")); window.toastHolograms = holograms;
      if (holograms.failed) { holograms.dispose(); holograms = null; failed = true; return; }
      draw();
    }).catch((error) => { failed = true; console.warn("Notifications: the holograms couldn’t load:", error); }).finally(() => { loading = false; });
  }
  function rest() {
    resting = 0;
    if (!holograms || holograms.cards.size) return;
    holograms.dispose(); holograms = window.toastHolograms = null;
    const canvas = document.getElementById("deck"); canvas.replaceWith(canvas.cloneNode());
  }

  // ---- What the app sends ----------------------------------------------------------------------------------------------------------
  const wide = (snapshot) => number(snapshot.design_width, won() ? 420 : 400);
  let textScale = 1, designWidth = wide({});
  function fit() { const zoom = Math.max(.4, Math.min(4, innerWidth / designWidth)) || 1; root.style.zoom = deck.style.zoom = zoom.toFixed(4); holograms?.resize(); return zoom; }

  function render(snapshot = {}) {
    latest = snapshot;
    const effects = snapshot.effects || {}, look = snapshot.look || {};
    theme = VoidCompassOverlay.applyTheme(root, snapshot.theme || {}, effects);
    document.documentElement.style.setProperty("--glass", String(Math.max(.25, Math.min(1, number(look.glass, .7)))));
    root.dataset.face = ["clear", "terminal"].includes(look.face) ? look.face : "cockpit";
    root.classList.toggle("reduced-motion", Boolean(effects.reduced_motion) || still.matches);
    textScale = Math.max(.75, Math.min(2, number(effects.text_scale, 1))); designWidth = wide(snapshot); fit();
    const existing = new Map([...root.children].map((card) => [card.dataset.notificationId, card])), kept = new Set();
    for (const [index, item] of (snapshot.notifications || []).entries()) {
      const next = signature(item);
      let card = existing.get(String(item.id));
      if (!card || card.dataset.signature !== next) { card = cardOf(item); card.dataset.signature = next; }
      refresh(card, item);
      if (root.children[index] !== card) root.insertBefore(card, root.children[index] || null);
      kept.add(card);
    }
    for (const card of [...root.children]) if (!kept.has(card)) card.remove();
    draw();
  }

  // Every card's real height at the text size, whatever the window has been given so far, so the window shows them all.
  const contentHeight = () => (root.children.length ? Math.ceil(root.getBoundingClientRect().height / (Number(root.style.zoom) || 1) * textScale + 1) : 0);

  addEventListener("resize", fit);
  VoidCompassOverlay.startPolling({token, overlay, render, contentHeight, interval: 220});
  window.toastPage = {render, get height() { return contentHeight(); }};
})();
