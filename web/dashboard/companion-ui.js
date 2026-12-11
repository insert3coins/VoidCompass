import {SIGNATURES, addSignature} from "../assets/companion-colours.js";

export const COMPANIONS = {
  watcher: {name:"The Watcher",role:"Journal companion",description:"Patient company · an ancient eye"},
  aster: {name:"Aster",role:"Manifest officer",description:"Ship’s officer · precision and dry wit"},
  axiom: {name:"Axiom",role:"Survey intelligence",description:"Survey intelligence · precise and curious"},
  meridian: {name:"Meridian",role:"Veteran navigator",description:"Old navigator · measured and steady"},
  lyra: {name:"Lyra",role:"Ship's computer",description:"A ship's computer · bright, exact and fond of full tanks"},
  nova: {name:"Nova",role:"Vessel intelligence",description:"A recovered prototype · observant, curious and a little playful"},
  parallax: {name:"Parallax",role:"Ship's cat",description:"A Devon Rex with a gyroscope collar · curious, superior, unhurried"},
  rivet: {name:"Rivet",role:"Ship's dog",description:"A podenco with a receiver · eager, loyal, nose for a signal"},
};
// 5.8.7: companions that came aboard with a plugin, from the deck's snapshot. True when the crew changed.
let crewRevision = 0;
export const crewChanges = () => crewRevision;
export function registerPluginCompanions(list = []) {
  const wanted = new Map((Array.isArray(list) ? list : []).filter((row) => String(row.identity || "").startsWith("plugin-")).map((row) => [row.identity, row]));
  let changed = false;
  for (const identity of Object.keys(COMPANIONS)) {
    if (identity.startsWith("plugin-") && !wanted.has(identity)) { delete COMPANIONS[identity]; changed = true; }
  }
  for (const [identity, row] of wanted) {
    const next = {name: String(row.name || identity), role: String(row.role || "Guest companion"), description: String(row.description || ""),
      face: String(row.face || ""), plugin: true};
    if (JSON.stringify(COMPANIONS[identity]) !== JSON.stringify(next)) {
      COMPANIONS[identity] = next;
      addSignature(identity, row.accent, `${next.name}'s colour`);
      changed = true;
    }
  }
  if (changed) crewRevision += 1;
  return changed;
}

// 5.8.7: a plugin's companion on watch: its own face page over the display.
export function pluginFace(holder, identity, thought) {
  if (!holder) return;
  const url = identity.startsWith("plugin-") ? String(COMPANIONS[identity]?.face || "") : "";
  let frame = holder.querySelector("iframe.plugin-face");
  if (!url) { frame?.remove(); holder.classList.remove("plugin-face-on"); return; }
  if (!frame || frame.dataset.url !== url) {
    frame?.remove();
    frame = document.createElement("iframe");
    frame.className = "plugin-face";
    frame.dataset.url = url;
    frame.title = `${COMPANIONS[identity]?.name || "Companion"}'s face`;
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.addEventListener("load", () => frame.dispatchEvent(new Event("vc-state")));
    frame.addEventListener("vc-state", () => {
      try { frame.contentWindow?.postMessage({vc: "face", state: frame.vcState || {}}, new URL(url).origin); } catch (_error) { /* loading */ }
    });
    frame.src = url;
    holder.appendChild(frame);
  }
  holder.classList.add("plugin-face-on");
  frame.vcState = {name: COMPANIONS[identity]?.name || "", accent: "", mood: String(thought?.mood || ""), text: String(thought?.text || "")};
  frame.dispatchEvent(new Event("vc-state"));
}

export function companionInfo(source = {}) {
  const selected = source.identity || source.companion_identity;
  const identity = Object.hasOwn(COMPANIONS, selected) ? selected : "watcher";
  return {identity, ...COMPANIONS[identity]};
}

export function renderCompanionChrome(source = {}) {
  const {identity, name} = companionInfo(source);
  if (document.body.dataset.companion === identity) return;
  document.body.dataset.companion = identity;
  const nav = document.querySelector('.nav-item[data-page="watcher"]');
  if (nav) {
    nav.querySelector("span").textContent = name;
    nav.setAttribute("aria-label", name);
    nav.title = `${name}: replies, story and companion settings`;
    if (nav.querySelector("i")) nav.querySelector("i").textContent = {watcher:"◉",aster:"⬡",axiom:"◌",meridian:"◇",lyra:"✧",nova:"✦",parallax:"❂",rivet:"⚙"}[identity] || "✦";
  }
  const heading = document.querySelector('[data-page-name="watcher"] .page-title h2');
  if (heading) heading.textContent = name;
  document.querySelectorAll("[data-companion-name]").forEach(node => { node.textContent = name; });
}

export function renderCompanionStudio(source = {}) {
  const {identity, name} = companionInfo(source);
  const aster = identity !== "watcher";
  const options = {...source,
    companion_size: source.companion_size ?? (aster ? source[`${identity}_hud_size`] ?? 144 : source.heartbeat_orb_size ?? 54),
    companion_accent: source.companion_accent ?? (aster ? source[`${identity}_hud_accent`] ?? "signature" : source.heartbeat_eye_color ?? "theme"),
    companion_motion: source.companion_motion ?? (aster ? source[`${identity}_hud_motion`] !== false : source.heartbeat_idle_motion !== false),
    companion_focus: source.companion_focus ?? (aster ? source[`${identity}_hud_focus`] ?? "tracking" : source.heartbeat_focus_movement ?? "tracking"),
    companion_liveliness: source.companion_liveliness ?? (aster ? source[`${identity}_hud_liveliness`] ?? "standard" : source.heartbeat_liveliness ?? "standard"),
  };
  if (aster && options.companion_accent === "hal") options.companion_accent = "signature";
  const panel = document.querySelector('[data-studio-settings="heartbeat_hud"]');
  if (!panel) return options;
  const changed = panel.dataset.identity !== identity;
  panel.dataset.identity = identity;
  panel.querySelector("h4").textContent = `${name.toUpperCase()} · COMPANION DISPLAY`;
  const choices = (key, values) => {
    const field = panel.querySelector(`[data-studio-setting="${key}"]`);
    if (!field) return;
    if (changed || !field.options.length) field.replaceChildren(...values.map(([value, title]) => {
      const option = document.createElement("option"); option.value = value; option.textContent = title; return option;
    }));
    if (changed || document.activeElement !== field) field.value = String(options[key]);
  };
  choices("companion_size", [54,72,96,120,144,192,256].map(size => [String(size), `${size} PX`]));
  return options;
}

// The companion page's SETUP tab: this companion's colours and what its idle motion looks like.
export function renderCompanionDisplay(panel, source = {}) {
  const {identity} = companionInfo(source);
  const aster = identity !== "watcher";
  const options = source;
  const accent = panel.querySelector('[data-watcher-setting="companion_accent"]');
  if (accent && accent.dataset.identity !== identity) {
    accent.dataset.identity = identity;
    accent.replaceChildren(...[[identity === "watcher" ? "hal" : "signature", SIGNATURES[identity].label],
      ["theme","Theme accent"],["cyan","Ice cyan"],["brass","Brass"]].map(([value, title]) => {
      const option = document.createElement("option"); option.value = value; option.textContent = title; return option;
    }));
  }
  const note = panel.querySelector("[data-companion-motion-note]");
  if (note) note.textContent = identity === "axiom" ? "A ceramic android, camera shutters and active temple processors. Off, it still reacts when addressed." : identity === "meridian" ? "A brass navigator, calm optical shutters and moving compass instruments. Off, it still reacts when addressed." : identity === "lyra" ? "A turning halo, blinking optics and a face that follows her mood. Off, she still reacts when addressed." : identity === "nova" ? "A projected face that blinks, glances and shows her mood. Off, she still reacts when addressed." : identity === "parallax" ? "A cat in a gyroscope ring: she blinks, glances, stalks and yawns. Off, she still reacts when addressed." : identity === "rivet" ? "A dog in a riveted collar ring: he blinks, sniffs, pants and glances. Off, he still reacts when addressed." : aster ? "A command android, expressive visor shutters and moving instrument ring. Off, it still reacts when addressed." : "Aperture, breathing and glances between events; off, it only reacts.";
  if (note && options.companion_motion && (document.body.classList.contains("reduced-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches)) note.textContent += " Reduced motion is currently on, so continuous animation is paused.";
  if (note && identity === "nova") note.textContent = "Her projected face breathes and blinks, listens, thinks and smiles with what she says, and her mouth follows her voice. A faint projection flicker now and then." + (options.companion_motion && (document.body.classList.contains("reduced-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) ? " Reduced motion is currently on, so she holds still." : "");
  if (note && identity === "lyra") note.textContent = "Blinking optics, gentle head movement, antenna motion, a pulsing chest light, a jaw that moves with her voice, and expressions that follow what she says." + (options.companion_motion && (document.body.classList.contains("reduced-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) ? " Reduced motion is currently on, so continuous animation is paused." : "");
}
