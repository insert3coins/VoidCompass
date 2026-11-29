// A plugin's background (5.8.7): the deck keeps this page in a hidden frame and it runs
// the plugin's main.js in a Worker, so a plugin stuck in a loop can't hold up the deck.
(function () {
  "use strict";
  const params = new URLSearchParams((location.hash || "").slice(1));
  let saved = "";
  try { saved = sessionStorage.getItem("vc.token") || ""; } catch (_error) { saved = ""; }
  const token = params.get("vc") || saved;
  if (params.get("vc")) {
    try { sessionStorage.setItem("vc.token", token); } catch (_error) { /* kept for this load only */ }
    history.replaceState(null, "", location.pathname + location.search);
  }
  const say = (level, text) => fetch("/__void/call", {
    method: "POST", cache: "no-store", headers: {"Content-Type": "application/json", "X-Void-Token": token},
    body: JSON.stringify({method: "log", args: {level, text, from: "host"}}),
  }).then((response) => response.text()).catch(() => {});

  fetch("/__void/call", {
    method: "POST", cache: "no-store", headers: {"Content-Type": "application/json", "X-Void-Token": token},
    body: JSON.stringify({method: "info", args: {}}),
  })
    .then((response) => response.json())
    .then((reply) => {
      const main = reply && reply.value && reply.value.main;
      if (!main) return;
      // Held for the page's life, so nothing can collect it while its main.js runs.
      const worker = window.__vcWorker = new Worker("/__void/worker.js");
      worker.addEventListener("error", (event) => say("error", `${event.message || "main.js stopped"} (${event.filename || main}:${event.lineno || 0})`));
      // vc.sound.play from main.js: a Worker can't play sound, so this page does (Void Compass checked it first): a
      // file of the plugin's, or a sound it made.
      const sounding = new Set();
      worker.addEventListener("message", (event) => {
        const message = event.data || {};
        if (message.vc === "sound-stop") {
          for (const audio of sounding) audio.pause();
          sounding.clear();
          return;
        }
        if (message.vc !== "sound") return;
        let url = "";
        if (message.blob instanceof Blob && /^audio\//.test(message.blob.type)) url = URL.createObjectURL(message.blob);
        else if (/^[A-Za-z0-9_][A-Za-z0-9_./-]*\.(mp3|ogg|wav)$/i.test(String(message.file || ""))) url = `/${message.file}`;
        if (!url) return;
        const audio = new Audio(url);
        audio.volume = Math.max(0, Math.min(1, Number(message.volume ?? 1)));
        sounding.add(audio);
        audio.addEventListener("ended", () => {
          sounding.delete(audio);
          if (url.startsWith("blob:")) URL.revokeObjectURL(url);
        });
        audio.play().catch((error) => say("warn", `A sound didn't play: ${error}`));
      });
      worker.postMessage({token, main});
    })
    .catch((error) => say("error", `The plugin couldn't start: ${error}`));
})();
