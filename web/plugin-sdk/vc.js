/* Void Compass plugin SDK 1 (5.8.7): the `vc` global, in a plugin's main.js (a Worker),
 * its page and its overlays. Load it with <script src="/__void/vc.js"></script>
 * (main.js has it already). Everything is a Promise; plugins.md is the guide.
 *
 *   vc.on("FSDJump", (event) => ...)        journal events (manifest "events", the journal permission)
 *   vc.on("status" | "exploration" | "thought" | "cargo" | "navroute" | "market" | ..., fn)   ("read")
 *   vc.on("message" | "settings" | "model" | "commander", fn)                 its own
 *   vc.api.get("/commander/location")        the whole Local API (api.md): GET needs "read"
 *   vc.api.post("/route/waypoints", {...})   its actions need "control"
 *   vc.storage.get(key) / .set(key, value)   its own data, for this commander
 *   vc.settings.get() / .set(key, value)     the settings plugin.json declares
 *   vc.say(text, {speak})                    your companion says it ("speak"); {aster: [...], any: [...]}: lines for each
 *   vc.narrate(text, {as})                   read aloud in a crewmate's own voice, for its page ("speak"): {spoken, voice}
 *   vc.narrate(text, {as, audio: true})      the same line as a WAV for its page to play or record: {audio: Blob | null, voice}
 *   vc.notify(title, text) / vc.feed(text)   a cockpit notification, a feed line ("notify")
 *   vc.overlay.update(model, id)             what its overlay draws ("overlay"); in the overlay: vc.overlay.onModel(fn)
 *   vc.send(data)                            to its other parts (they hear "message")
 *   vc.deck.command(page, operation, payload) anything you could do on the deck ("control")
 *   vc.deck.data(page) / vc.deck.show(page)  what a page shows ("read") / open it ("control")
 *   vc.deck.picture("postcard" | "screenshot", id)   a postcard or a screenshot, small, as a Blob ("read")
 *   vc.config.get(keys) / .set(values)       Void Compass's settings, keys hidden ("settings")
 *   vc.files.write(name, data) / .read / .list / .remove   its own files, for this commander ("storage")
 *   vc.files.save(name, blob)               something it made for you, kept in plugins/<id>/saved/<commander>/ ("storage")
 *   vc.music.library() / .track(id)         your music library's tracks, and one track's audio as a Blob ("music")
 *   vc.places.note({system, body, text}) / vc.cues.add({id, title}) / vc.talk.reply(text)   added to Void Compass ("extend")
 *   vc.sound.play("chime.wav" | wavBytes)    a sound of its own, or one it made ("notify"); vc.sound.stop()
 *   vc.galaxy.system(name) / .bodies / .traffic / .position / .stations(name, service)   as Void Compass looks them up ("read")
 *   vc.galaxy.region([x, y, z] | [[x, y, z], ...])   the galaxy's region there ("read")
 *   vc.on("hotkey" | "stream", fn) / vc.stream.reply(ask, text)   its shortcut keys; its stream chat !commands ("extend")
 *   vc.log(...) / vc.error(...)              Settings › Plugins shows its log
 */
(function (root) {
  "use strict";
  if (root.vc) return;
  const inWorker = typeof WorkerGlobalScope !== "undefined" && root instanceof WorkerGlobalScope;
  let token = "";
  let role = "main";
  let overlayId = "";
  if (inWorker) {
    token = (root.__vcBoot && root.__vcBoot.token) || "";
  } else {
    const params = new URLSearchParams((root.location.hash || "").slice(1));
    let store;
    try {
      store = root.sessionStorage;
      store.getItem("vc.token");
    } catch (_error) {
      const kept = new Map();
      store = {getItem: (key) => (kept.has(key) ? kept.get(key) : null), setItem: (key, value) => kept.set(key, String(value))};
    }
    token = params.get("vc") || store.getItem("vc.token") || "";
    role = params.get("role") || store.getItem("vc.role") || "page";
    overlayId = params.get("overlay") || store.getItem("vc.overlay") || "";
    if (params.get("vc")) {
      store.setItem("vc.token", token);
      store.setItem("vc.role", role);
      store.setItem("vc.overlay", overlayId);
      root.history.replaceState(null, "", root.location.pathname + root.location.search);
    }
  }
  if (!inWorker && (role === "overlay" || role === "face")) root.document.documentElement.classList.add("vc-overlay-root");

  async function call(method, args = {}) {
    return answer(await fetch("/__void/call", {
      method: "POST", cache: "no-store",
      headers: {"Content-Type": "application/json", "X-Void-Token": token},
      body: JSON.stringify({method, args}),
    }));
  }

  // A setting is saved one value at a time, the newest last: a slider sends one per step, and the app takes calls
  // side by side, so without this an older value could be the one kept. Values that arrive while one is saving wait,
  // and only the newest of them is sent next.
  const settingRunning = new Map();   // key -> the save under way
  const settingQueued = new Map();    // key -> {value, promise}: the next save
  function setSetting(key, value) {
    const waiting = settingQueued.get(key);
    if (waiting) {
      waiting.value = value;
      return waiting.promise;
    }
    const entry = {value};
    const ahead = settingRunning.get(key) || Promise.resolve();
    entry.promise = ahead.catch(() => {}).then(() => {
      settingQueued.delete(key);
      const sent = call("settings.set", {key, value: entry.value});
      settingRunning.set(key, sent);
      return sent.finally(() => { if (settingRunning.get(key) === sent) settingRunning.delete(key); });
    });
    settingQueued.set(key, entry);
    return entry.promise;
  }

  async function answer(response) {
    const text = await response.text();
    let json = {};
    try { json = JSON.parse(text); } catch (_error) { json = {}; }
    if (!response.ok) {
      const error = new Error((json.error && json.error.message) || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return json.value;
  }

  // Sounds a page plays itself, so vc.sound.stop() can stop them.
  const sounding = new Set();
  function playing(url, volume, done = () => {}) {
    const audio = new Audio(url);
    audio.volume = volume;
    sounding.add(audio);
    audio.addEventListener("ended", () => { sounding.delete(audio); done(); });
    return audio.play().catch(() => {});
  }

  // -- events ----------------------------------------------------------------------------
  const handlers = new Map();
  let since = -1;
  let listening = false;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function emit(name, data, event) {
    for (const fn of handlers.get(name) || []) {
      try { fn(data, event); } catch (error) { report(error, `on("${name}")`); }
    }
  }

  function dispatch(event) {
    const data = event.data || {};
    if (event.type === "journal") {
      emit(String(data.event || ""), data, event);
      emit("journal", data, event);
    } else if (event.type === "plugin") {
      const kind = data.kind === "overlay" ? "model" : data.kind;
      emit(kind, kind === "message" ? data.data : kind === "settings" ? data.settings : data, event);
    } else {
      emit(event.type, data, event);
    }
  }

  async function poll(share) {
    while (true) {
      try {
        const response = await fetch(`/__void/events?since=${since}&wait=${since < 0 ? 0 : 15}`,
          {cache: "no-store", headers: {"X-Void-Token": token}});
        const text = await response.text();
        const json = JSON.parse(text || "{}");
        if (!response.ok) throw new Error((json.error && json.error.message) || `HTTP ${response.status}`);
        if (Number.isFinite(Number(json.seq))) since = Number(json.seq);
        const events = json.events || [];
        if (share) share.postMessage({seq: since, events});
        for (const event of events) dispatch(event);
      } catch (_error) {
        await sleep(3000);
      }
    }
  }

  // One wait for events per plugin: each of its frames (main.js, pages, overlays) waiting on its own held a connection,
  // and a browser opens only six to one host, so a plugin with several tabs open had its calls queue behind them.
  // The part holding the lock listens and passes what it hears to the rest; when it closes, another takes over.
  async function listen() {
    if (listening) return;
    listening = true;
    const locks = root.navigator && root.navigator.locks;
    if (typeof BroadcastChannel !== "function" || !locks) return poll(null);
    const share = new BroadcastChannel("vc-events");
    share.onmessage = (message) => {
      const data = message.data || {};
      if (Number.isFinite(Number(data.seq))) since = Number(data.seq);
      for (const event of data.events || []) dispatch(event);
    };
    locks.request("vc-events", () => poll(share)).catch(() => poll(null));
  }

  function on(name, fn) {
    if (typeof fn !== "function") throw new TypeError("vc.on(name, function)");
    if (!handlers.has(name)) handlers.set(name, new Set());
    handlers.get(name).add(fn);
    listen();
    return () => off(name, fn);
  }

  function off(name, fn) {
    handlers.get(name)?.delete(fn);
  }

  // -- the log ---------------------------------------------------------------------------
  function words(parts) {
    return parts.map((part) => {
      if (part instanceof Error) return part.stack || part.message;
      if (typeof part === "string") return part;
      try { return JSON.stringify(part); } catch (_error) { return String(part); }
    }).join(" ").slice(0, 500);
  }

  function log(level, parts) {
    return call("log", {level, text: words(parts), from: role}).catch(() => {});
  }

  function report(error, where) {
    log("error", [`${where}: `, error]);
  }

  root.addEventListener("error", (event) => log("error", [`${event.message} (${event.filename}:${event.lineno})`]));
  root.addEventListener("unhandledrejection", (event) => log("error", ["Unhandled: ", event.reason]));

  // -- the look (pages and overlays) -------------------------------------------------------
  const THEME_KEYS = ["bg", "panel", "panel_alt", "panel_raised", "header", "input", "inset", "border", "border_soft",
    "selection", "accent", "orange", "text", "muted", "dim", "green", "yellow", "red"];
  // The commander's skin theme (its fonts, case and corners), as the deck and the overlays wear it.
  function wearSkin(skin) {
    const name = /^[a-z]+$/.test(String(skin || "")) ? String(skin) : "";
    const html = root.document.documentElement;
    if ((html.dataset.skin || "") === name) return;
    if (name && !root.document.getElementById("vc-skins")) {
      const link = root.document.createElement("link");
      link.id = "vc-skins";
      link.rel = "stylesheet";
      link.href = "/__void/skins/plugin-skins.css";
      root.document.head.appendChild(link);
    }
    if (name) html.dataset.skin = name;
    else delete html.dataset.skin;
  }

  function applyTheme(theme) {
    if (inWorker || !theme) return;
    if ("skin" in theme) wearSkin(theme.skin);
    const palette = theme.palette || theme;
    for (const key of THEME_KEYS) {
      const value = palette[key];
      if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) {
        root.document.documentElement.style.setProperty(`--${key.replaceAll("_", "-")}`, value);
      }
    }
  }

  const modelHandlers = new Set();
  const faceHandlers = new Set();
  let lastModel;
  let lastFace;
  if (!inWorker) {
    root.addEventListener("message", (event) => {
      if (event.source !== root.parent || !event.data || typeof event.data !== "object" || !event.data.vc) return;
      const message = event.data;
      if (message.vc === "theme") applyTheme(message.theme);
      if (message.vc === "face") {
        lastFace = message.state || {};
        for (const fn of faceHandlers) {
          try { fn(lastFace); } catch (error) { report(error, "face.onState"); }
        }
      }
      if (message.vc === "overlay") {
        applyTheme(message.theme);
        const effects = message.effects || {};
        root.document.documentElement.style.setProperty("--vc-scale", String(Number(effects.text_scale) || 1));
        // 5.8.8: below 1 when Windows draws the page smaller than its window was sized for (.vc-overlay zooms by it).
        root.document.documentElement.style.setProperty("--vc-fit", String(Number(message.fit) || 1));
        root.document.documentElement.classList.toggle("vc-reduced-motion", Boolean(effects.reduced_motion));
        lastModel = message.model;
        for (const fn of modelHandlers) {
          try { fn(message.model, message); } catch (error) { report(error, "overlay.onModel"); }
        }
      }
    });
    if ((role === "overlay" || role === "panel") && root.parent !== root) {
      // The overlay window (or the deck's panel) follows the page's height: its content's, not its frame's (the
      // document's scrollHeight is never less than the frame, so a page that got shorter, or was zoomed to fit,
      // 5.8.8, kept the window it had). Anything placed out of the flow still has to fit in the window.
      const contentHeight = () => {
        const doc = root.document;
        let bottom = doc.documentElement.getBoundingClientRect().bottom;
        for (const el of doc.body ? doc.body.querySelectorAll("*") : []) {
          const style = root.getComputedStyle(el);
          if ((style.position === "absolute" || style.position === "fixed") && style.display !== "none" && style.visibility !== "hidden") {
            bottom = Math.max(bottom, el.getBoundingClientRect().bottom);
          }
        }
        return Math.ceil(bottom + root.scrollY);
      };
      const tell = () => root.parent.postMessage({vc: "height", height: contentHeight()}, "*");
      root.addEventListener("load", tell);
      if (root.ResizeObserver) new root.ResizeObserver(tell).observe(root.document.documentElement);
      root.parent.postMessage({vc: "hello"}, "*");
    }
  }

  function toBase64(bytes) {
    let text = "";
    for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    return btoa(text);
  }

  function fromBase64(text) {
    const raw = atob(String(text || ""));
    const bytes = new Uint8Array(raw.length);
    for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
    return bytes;
  }

  let readyPromise = null;
  const vc = {
    sdk: 1,
    role,
    overlayId,
    get ready() {
      if (!readyPromise) {
        readyPromise = call("info").then((info) => { applyTheme(info.theme); vc.info = info; return info; });
      }
      return readyPromise;
    },
    on, off,
    call,
    api: {
      get: (path, query = {}) => call("api", {method: "GET", path, query}),
      post: (path, body = {}) => call("api", {method: "POST", path, body}),
    },
    storage: {
      get: (key) => call("storage.get", {key}),
      set: (key, value) => call("storage.set", {key, value}),
      remove: (key) => call("storage.set", {key, value: null}),
    },
    settings: {
      get: () => call("settings.get"),
      set: setSetting,
    },
    say: (text, options = {}) => call("say", {text, ...options}),
    async narrate(text, options = {}) {
      const answer = await call("narrate", {text, as: options.as || "", audio: Boolean(options.audio)});
      if (!options.audio) return answer;
      return {voice: answer.voice, audio: answer.audio ? new Blob([fromBase64(answer.audio)], {type: "audio/wav"}) : null};
    },
    notify: (title, text = "", options = {}) => call("notify", {title, text, ...options}),
    feed: (text, options = {}) => call("feed", {text, ...options}),
    overlay: {
      update: (model, id) => call("overlay.update", {id, model}),
      clear: (id) => call("overlay.update", {id, model: null}),
      onModel(fn) {
        modelHandlers.add(fn);
        if (lastModel !== undefined) fn(lastModel, {});
        return () => modelHandlers.delete(fn);
      },
    },
    // A guest companion (plugin.json "companion"): its own lines, its answers when you talk to it by name
    // (it hears "talk"), and in its face page the state it's in.
    companion: {
      say: (text, options = {}) => call("companion.say", {text, ...options}),
      reply: (text, options = {}) => call("companion.reply", {text, ...options}),
      onWatch: () => call("companion.on_watch"),
    },
    face: {
      onState(fn) {
        faceHandlers.add(fn);
        if (lastFace !== undefined) fn(lastFace);
        return () => faceHandlers.delete(fn);
      },
    },
    send: (data) => call("message", {from: role, data}),
    // Everything you could do on the command deck (5.8.7), and everything it shows. Never your keys, nor the PC.
    deck: {
      command: (page, operation, payload = {}) => call("deck.command", {page, operation, payload}),
      action: (action, payload = {}) => call("deck.action", {action, payload}),
      commands: () => call("deck.commands"),
      data: (page = "overview") => call("deck.data", {page}),
      show: (page) => call("deck.show", {page}),
      async picture(kind, id) {
        const answer = await call("deck.picture", {kind, id});
        return new Blob([fromBase64(answer.base64)], {type: answer.type});
      },
    },
    config: {
      get: (keys) => call("config.get", Array.isArray(keys) ? {keys} : {}),
      set: (values) => call("config.set", {values}),
    },
    // Added to Void Compass's own pages, overlays and TALK ("extend"): a note on a place (Jump Info, Explore, the Survey
    // overlay, the System Map), a cue (the Mission Directive and the Focused Log), an answer to a command you said.
    places: {
      note: (note) => call("places.note", note || {}),
      set: (notes) => call("places.set", {notes: Array.isArray(notes) ? notes : []}),
      clear: (id) => call("places.clear", id === undefined ? {} : {id}),
      list: () => call("places.list"),
    },
    cues: {
      add: (cue) => call("cues.add", cue || {}),
      clear: (id) => call("cues.clear", id === undefined ? {} : {id}),
    },
    talk: {
      reply: (text, options = {}) => call("talk.reply", {text, ...options}),
    },
    stream: {
      reply: (ask, text) => call("stream.reply", {ask: ask && typeof ask === "object" ? ask.ask : ask, text}),
    },
    // A sound: a .mp3, .ogg or .wav in the plugin, or one it made (a WAV, MP3 or OGG as bytes or a Blob). main.js has
    // its host page play it; stop() stops what it started.
    sound: {
      async play(sound, options = {}) {
        const volume = Math.max(0, Math.min(1, Number(options.volume ?? 1)));
        if (typeof sound === "string") {
          const answer = await call("sound", {file: sound});
          if (inWorker) root.postMessage({vc: "sound", file: answer.file, volume});
          else await playing(`/${answer.file}`, volume);
          return true;
        }
        const blob = sound instanceof Blob ? sound : new Blob([sound instanceof ArrayBuffer ? sound
          : new Uint8Array(sound.buffer, sound.byteOffset, sound.byteLength)], {type: options.type || "audio/wav"});
        await call("sound", {generated: true, bytes: blob.size});
        if (inWorker) root.postMessage({vc: "sound", blob, volume});
        else {
          const url = URL.createObjectURL(blob);
          await playing(url, volume, () => URL.revokeObjectURL(url));
        }
        return true;
      },
      stop() {
        if (inWorker) root.postMessage({vc: "sound-stop"});
        else for (const audio of sounding) audio.pause();
        sounding.clear();
        return Promise.resolve(true);
      },
    },
    // The galaxy as Void Compass looks it up: EDSM through its own client (paced, cached), Spansh for the rest.
    galaxy: {
      system: (name) => call("galaxy", {kind: "system", system: name}),
      bodies: (name) => call("galaxy", {kind: "bodies", system: name}),
      traffic: (name) => call("galaxy", {kind: "traffic", system: name}),
      position: (name) => call("galaxy", {kind: "position", system: name}),
      stations: (name, service, options = {}) => call("galaxy", {kind: "stations", system: name, service, size: options.size}),
      region: (position) => call("galaxy", {kind: "region", position}),
    },
    // Its own files, for this commander: text, JSON or bytes (a Uint8Array, an ArrayBuffer or a Blob).
    files: {
      async write(name, data) {
        if (typeof Blob !== "undefined" && data instanceof Blob) data = await data.arrayBuffer();
        if (data instanceof ArrayBuffer) data = new Uint8Array(data);
        if (data instanceof Uint8Array) return call("files.write", {name, base64: toBase64(data)});
        return call("files.write", {name, text: typeof data === "string" ? data : JSON.stringify(data, null, 2)});
      },
      async read(name, options = {}) {
        const answer = await call("files.read", {name, binary: Boolean(options.binary)});
        return options.binary ? fromBase64(answer.base64) : answer.text;
      },
      async readJSON(name) { return JSON.parse(await vc.files.read(name)); },
      list: () => call("files.list"),
      remove: (name) => call("files.remove", {name}),
      // 5.8.7: something it made for you (a card, a picture, a video), kept without asking where: in its own saved
      // folder, plugins/<id>/saved/<commander>/. A name already there gets " (2)". {name, folder, bytes}.
      async save(name, data) {
        const body = typeof Blob !== "undefined" && data instanceof Blob ? data
          : new Blob([data instanceof ArrayBuffer || ArrayBuffer.isView(data) ? data
            : typeof data === "string" ? data : JSON.stringify(data, null, 2)]);
        return answer(await fetch(`/__void/save?name=${encodeURIComponent(name)}`, {
          method: "POST", cache: "no-store",
          headers: {"Content-Type": "application/octet-stream", "X-Void-Token": token},
          body,
        }));
      },
    },
    // 5.8.7: its cache, for what it worked out and would rather not work out again (a mesh, a table, a picture): kept
    // beside Void Compass from one run to the next, for every commander, no permission needed. Bytes in (a
    // Uint8Array, an ArrayBuffer, a Blob or text), an ArrayBuffer out, or null when nothing is kept under that name.
    // Up to 64 MB a thing and 256 MB in all; when it's full, the thing it used longest ago goes.
    cache: {
      async get(name) {
        const response = await fetch(`/__void/cache?name=${encodeURIComponent(name)}`, {cache: "no-store", headers: {"X-Void-Token": token}});
        if (response.status === 204) return null;
        if (!response.ok) await answer(response);
        return response.arrayBuffer();
      },
      async set(name, data) {
        const body = typeof Blob !== "undefined" && data instanceof Blob ? data
          : new Blob([data instanceof ArrayBuffer || ArrayBuffer.isView(data) ? data : String(data)]);
        return answer(await fetch(`/__void/cache?name=${encodeURIComponent(name)}`, {
          method: "POST", cache: "no-store",
          headers: {"Content-Type": "application/octet-stream", "X-Void-Token": token},
          body,
        }));
      },
      async remove(name) {
        return answer(await fetch(`/__void/cache?name=${encodeURIComponent(name)}&remove=1`, {
          method: "POST", cache: "no-store", headers: {"X-Void-Token": token},
        }));
      },
    },
    // Your music library ("music"): its tracks ({id, title, artist, album, duration, missing}), and one track's audio.
    music: {
      library: () => call("music.library"),
      async track(id) {
        const response = await fetch(`/__void/music/${encodeURIComponent(id)}`, {cache: "no-store", headers: {"X-Void-Token": token}});
        if (!response.ok) await answer(response);
        return response.blob();
      },
    },
    // Copy text, or a picture (a PNG Blob), to the clipboard, from a button press on its page ("clipboard"): true when it did.
    async copy(text) {
      try {
        if (typeof Blob !== "undefined" && text instanceof Blob) {
          await navigator.clipboard.write([new ClipboardItem({[text.type || "image/png"]: text})]);
          return true;
        }
        await navigator.clipboard.writeText(String(text ?? ""));
        return true;
      } catch (_error) {
        return false;
      }
    },
    log: (...parts) => log("info", parts),
    warn: (...parts) => log("warn", parts),
    error: (...parts) => log("error", parts),
  };
  root.vc = vc;
  if (!inWorker) vc.ready.catch(() => {});
  // The watchdog (5.8.7): main.js says it's alive; one that stops (stuck in a loop) is started again.
  if (inWorker) {
    const alive = () => call("alive").catch(() => {});
    alive();
    setInterval(alive, 10000);
  }
})(typeof self !== "undefined" ? self : this);
