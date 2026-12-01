/* A stand-in for Void Compass's plugin SDK (5.8.7): try a plugin's page, overlay or main.js outside the app.
 *
 * In a page: load this instead of /__void/vc.js (<script src="vc-mock.js"></script>) and open the page from a
 * local web server. In Node: globalThis.vc = require("./vc-mock.js"), then require your main.js.
 *
 *   vc.mock.emit("FSDJump", {StarSystem: "Sol", StarPos: [0, 0, 0], JumpDist: 4.4})   an event, as the app sends it
 *   vc.mock.answer("/commander/location", {system: "Sol", coordinates: [0, 0, 0]})    what vc.api.get answers
 *   vc.mock.answer("/exploration/route", (query) => ({...}))                         or a function of its query (pages)
 *   vc.mock.answer("deck:postcards", {rows: [...]})                                   what vc.deck.data("postcards") answers
 *   vc.mock.answer("music:library", {tracks: [...]})                                  what vc.music.library() answers
 *   vc.mock.calls                                                                     every call it made
 *   vc.mock.settings = {threshold: 50}                                                its settings
 *
 * Everything is kept in memory; nothing reaches the game or Void Compass. */
(function (root) {
  "use strict";
  const handlers = new Map();
  const storage = new Map();
  const files = new Map();
  const saved = new Map();
  const cache = new Map();
  const answers = new Map();
  const calls = [];
  const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
  const record = (method, args) => { calls.push({method, args: clone(args)}); return Promise.resolve(); };
  const done = (value) => Promise.resolve(value);

  function emit(name, data) {
    for (const fn of handlers.get(name) || []) fn(clone(data), {type: name});
    if (data && typeof data === "object" && data.event === name) {
      for (const fn of handlers.get("journal") || []) fn(clone(data), {type: "journal"});
    }
  }

  const mock = {calls, saved, cache, settings: {}, info: {id: "my-plugin", name: "My Plugin", version: "0.1.0", sdk: 1, app: "mock",
    permissions: [], theme: {}, main: "main.js", overlays: []}, emit,
    answer(path, value) { answers.set(String(path).replace(/^\/api\/v1/, ""), value); }};

  const vc = {
    sdk: 1, role: typeof document === "undefined" ? "main" : "page", overlayId: "", mock,
    get ready() { return done(mock.info); },
    on(name, fn) { if (!handlers.has(name)) handlers.set(name, new Set()); handlers.get(name).add(fn); return () => vc.off(name, fn); },
    off(name, fn) { handlers.get(name)?.delete(fn); },
    call: (method, args = {}) => record(method, args).then(() => null),
    api: {
      get: (path, query = {}) => record("api.get", {path, query}).then(() => {
        const key = String(path).replace(/^\/api\/v1/, "");
        if (!answers.has(key)) return Promise.reject(new Error(`vc-mock: no answer for ${key} (vc.mock.answer)`));
        const answer = answers.get(key);
        return clone(typeof answer === "function" ? answer(query) : answer);
      }),
      post: (path, body = {}) => record("api.post", {path, body}).then(() => ({ok: true})),
    },
    storage: {
      get: (key) => done(clone(storage.get(key)) ?? null),
      set: (key, value) => { storage.set(key, clone(value)); return done(true); },
      remove: (key) => { storage.delete(key); return done(true); },
    },
    settings: {get: () => done(clone(mock.settings)), set: (key, value) => { mock.settings[key] = value; emit("settings", mock.settings); return done(value); }},
    say: (text, options) => record("say", {text, ...options}).then(() => true),
    narrate: (text, options = {}) => record("narrate", {text, as: options.as || "", audio: Boolean(options.audio)})
      .then(() => (options.audio ? {audio: null, voice: options.as || "watcher"} : {spoken: false, voice: null})),
    notify: (title, text, options) => record("notify", {title, text, ...options}).then(() => true),
    feed: (text, options) => record("feed", {text, ...options}).then(() => true),
    overlay: {
      update: (model, id) => record("overlay.update", {id, model}).then(() => { emit("model", {id, model}); return true; }),
      clear: (id) => record("overlay.clear", {id}).then(() => true),
      onModel: (fn) => vc.on("model", (data) => fn(data.model, data)),
    },
    companion: {say: (text, o) => record("companion.say", {text, ...o}).then(() => true), reply: (text, o) => record("companion.reply", {text, ...o}).then(() => true),
      onWatch: () => done(false)},
    face: {onState: (fn) => vc.on("face", fn)},
    send: (data) => record("message", {data}).then(() => { emit("message", data); return true; }),
    copy: (text) => record("copy", {text}).then(() => true),
    deck: {command: (page, operation, payload) => record("deck.command", {page, operation, payload}).then(() => true),
      action: (action, payload) => record("deck.action", {action, payload}).then(() => true),
      data: (page) => record("deck.data", {page}).then(() => clone(answers.get(`deck:${page}`)) ?? {}), show: (page) => record("deck.show", {page}).then(() => true),
      picture: (kind, id) => record("deck.picture", {kind, id}).then(() => new Blob([], {type: "image/jpeg"})),
      commands: () => done({pages: {}, actions: {}})},
    config: {get: () => done({}), set: (values) => record("config.set", {values}).then(() => ({changed: Object.keys(values || {}), refused: {}}))},
    files: {
      write: (name, data) => { const text = typeof data === "string" ? data : JSON.stringify(data); files.set(name, text); return done({name, bytes: text.length}); },
      read: (name) => (files.has(name) ? done(files.get(name)) : Promise.reject(new Error(`No file ${name}`))),
      readJSON: (name) => vc.files.read(name).then(JSON.parse),
      list: () => done({files: [...files].map(([name, text]) => ({name, bytes: text.length, modified: new Date().toISOString()})), bytes: 0, max: 64 * 1048576}),
      remove: (name) => done(files.delete(name)),
      // What it saved: vc.mock.saved (name -> bytes), as plugins/<id>/saved/<commander>/ would hold it.
      save: async (name, data) => {
        const bytes = typeof Blob !== "undefined" && data instanceof Blob ? new Uint8Array(await data.arrayBuffer())
          : data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer) : new TextEncoder().encode(String(data));
        let kept = name;
        for (let count = 2; saved.has(kept); count += 1) kept = name.replace(/(\.[^./]*)?$/, ` (${count})$1`);
        saved.set(kept, bytes);
        await record("files.save", {name: kept, bytes: bytes.length});
        return {name: kept, folder: "plugins/mock/saved/Commander", bytes: bytes.length};
      },
    },
    // Its cache: vc.mock.cache (name -> bytes), kept only while the page is open here.
    cache: {
      get: (name) => done(cache.has(name) ? cache.get(name).slice().buffer : null),
      set: async (name, data) => {
        const bytes = typeof Blob !== "undefined" && data instanceof Blob ? new Uint8Array(await data.arrayBuffer())
          : data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
            : new TextEncoder().encode(String(data));
        cache.set(name, bytes.slice());
        return {name, bytes: bytes.length};
      },
      remove: (name) => done(cache.delete(name)),
    },
    places: {note: (note) => record("places.note", note).then(() => note), set: (notes) => record("places.set", {notes}).then(() => notes.length),
      clear: (id) => record("places.clear", {id}).then(() => 0), list: () => done([])},
    cues: {add: (cue) => record("cues.add", cue).then(() => true), clear: (id) => record("cues.clear", {id}).then(() => 0)},
    talk: {reply: (text, o) => record("talk.reply", {text, ...o}).then(() => true)},
    stream: {reply: (ask, text) => record("stream.reply", {ask, text}).then(() => true)},
    sound: {play: (sound, o) => record("sound", typeof sound === "string" ? {file: sound, ...o}
      : {generated: true, bytes: sound.byteLength ?? sound.size ?? 0, ...o}).then(() => true),
      stop: () => record("sound.stop", {}).then(() => true)},
    // Your library: vc.mock.answer("music:library", {tracks: [...]}); a track's audio: vc.mock.answer("music:<id>", blob).
    music: {library: () => record("music.library", {}).then(() => clone(answers.get("music:library")) ?? {tracks: [], playlists: []}),
      track: (id) => record("music.track", {id}).then(() => answers.get(`music:${id}`) ?? Promise.reject(new Error("No such track in your library")))},
    galaxy: {...Object.fromEntries(["system", "bodies", "traffic", "position", "stations"].map((kind) =>
      [kind, (name, ...rest) => record("galaxy", {kind, system: name, rest}).then(() => ({}))])),
      region: (position) => record("galaxy", {kind: "region", position})
        .then(() => (Array.isArray(position?.[0]) ? position.map(() => null) : null))},
    log: (...parts) => { console.log("[plugin]", ...parts); return done(); },
    warn: (...parts) => { console.warn("[plugin]", ...parts); return done(); },
    error: (...parts) => { console.error("[plugin]", ...parts); return done(); },
  };
  root.vc = vc;
  if (typeof module !== "undefined" && module.exports) module.exports = vc;
})(typeof globalThis !== "undefined" ? globalThis : this);
