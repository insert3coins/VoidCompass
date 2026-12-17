# Void Compass Plugins

A plugin adds something of its own to Void Compass: a page on the command deck, an overlay in the cockpit, lines for your companion, its own settings, or just quiet work in the background. Plugins are written in JavaScript, the same as the deck's own pages, and need nothing else installed.

Every plugin runs sandboxed, on a web address of its own. It can't read your files, reach the deck or touch another plugin. It can do only what its `plugin.json` asks for, and you see that list before you turn it on.

## Start here

1. Get the examples: they come with Void Compass, in the `plugin_examples` folder beside it (and in [Void Compass on GitHub](https://github.com/insert3coins/VoidCompass/tree/master/plugin_examples)). A new install copies six of them into your `plugins` folder on its first run, switched off: Void Wrapped, Your Constellation, Real Sky, Music of the Spheres and the Flight Notebook (they were Void Compass's own before they were plugins), and the Pilot's Handbook. **Settings › Plugins** lists every example under **EXAMPLES**: **INSTALL** puts one in your `plugins` folder, and none is on until you turn it on.
2. In Void Compass, open **Settings › Plugins** and press **INSTALL** beside *Hello, Commander* under **EXAMPLES**. Your plugins live in the `plugins` folder beside Void Compass, one folder each (**OPEN FOLDER** opens it): a plugin's folder copied in by hand works too, once you press **LOOK AGAIN**.
3. Turn *Hello, Commander* on. A **Hello** page appears in the sidebar under **PLUGINS**.
4. Tick **Reload when its files change** on its card, then change something in its `main.js` or `page.html` and save: it loads again by itself, `plugin.json` too.

To start your own, press **NEW PLUGIN** in Settings › Plugins and give it a name: it makes a plugin folder to start from (a `plugin.json`, a `main.js`, a page and a `README.md`). Or copy the `hello-plugin` folder, rename the folder, and change `id` in `plugin.json` to match.

**The plugin kit**, in `plugin_examples/sdk`: `vc.d.ts` makes `vc.` autocomplete in your editor, and `vc-mock.js` stands in for Void Compass, so a page, an overlay or `main.js` can be tried outside the app (in Node, or a browser), with the events you send it and the answers you give it (`vc.mock.answer("/exploration/route", (query) => ...)` answers a page at a time).

## The folder

```
plugins/my-plugin/
  plugin.json     what it is and what it asks for
  main.js         its background work (optional)
  page.html       its page on the deck (optional; several pages become tabs)
  overlay.html    its overlay (optional; up to 4)
  face.html       a companion's face (optional: a plugin can bring a guest companion)
  README.md       what it does, for whoever installs it (optional)
  ...             anything else its pages load: scripts, styles, images, fonts, sounds
```

## plugin.json

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "sdk": 1,
  "author": "CMDR You",
  "description": "One or two lines: what it does.",
  "homepage": "https://github.com/you/my-plugin",
  "permissions": ["journal", "read", "page", "overlay"],
  "events": ["FSDJump", "Scan"],
  "main": "main.js",
  "page": {"file": "page.html", "title": "My Page", "icon": "✦"},
  "overlays": [{"id": "panel", "file": "overlay.html", "title": "My Overlay", "width": 320, "height": 140}],
  "settings": [
    {"key": "threshold", "type": "number", "label": "Tell me above", "default": 50, "min": 1, "max": 500},
    {"key": "aloud", "type": "bool", "label": "Out loud", "default": false},
    {"key": "style", "type": "choice", "label": "Style", "choices": ["Short", "Long"], "default": "Short"},
    {"key": "greeting", "type": "text", "label": "Greeting", "default": "o7"},
    {"key": "colour", "type": "color", "label": "Its colour", "default": "#ff8800"},
    {"key": "watch", "type": "list", "label": "Systems to watch", "default": ["Sol"]},
    {"key": "token", "type": "secret", "label": "Your token on my-site.net"}
  ],
  "hotkeys": [{"id": "mark", "label": "Mark this system"}],
  "update": "https://example.net/my-plugin/latest.json"
}
```

| Field | |
|---|---|
| `id` | Lower case letters, numbers and `-`, 2 to 40 characters. It must match the folder's name. |
| `name`, `version`, `author`, `description` | Shown in Settings › Plugins. |
| `homepage` | Optional, `https://` only. |
| `sdk` | `1` |
| `permissions` | What it may do (below). |
| `events` | The journal events `main.js` and its pages hear, by name (`FSDJump`), or `"*"` for every one. Needs `journal`. |
| `main` | Its background script. It runs while the plugin is on, whichever page is open. |
| `page` | Its page on the deck: its own entry in the sidebar, under **PLUGINS**. Needs `page`. |
| `pages` | Instead of `page`: up to 6, each a tab across the top of its page. With more than one, its sidebar entry has the plugin's name (and the first page's icon). |
| `companion` | A guest companion it brings aboard (see **A companion of your own**). Needs `companion`. |
| `overlays` | Up to 4. Each has an `id`, a `file`, a `title` (Overlay Studio shows it) and a starting `width` and `height`. Needs `overlay`. |
| `panels` | Up to 6 panels on Void Compass's own deck pages (see **Adding to Void Compass**). Needs `extend`. |
| `commands` | Things you say in TALK that it answers (see **Adding to Void Compass**). Needs `extend` and `main`. |
| `hotkeys` | Up to 8 shortcut keys, each an `id` and a `label`: you choose the keys in Settings › Plugins (see **Adding to Void Compass**). Needs `extend`. |
| `stream` | Up to 10 `!commands` your stream chat may send it (see **Adding to Void Compass**). Needs `extend`. |
| `update` | Optional, `https://` only: where its newer versions are (see **Sharing a plugin**). |
| `settings` | Types are `bool`, `number` (`min`, `max`, `step`), `choice` (`choices`), `text`, `color` (`#rrggbb`), `list` (lines of text, up to `max`, 50 unless you say) and `secret`. Settings › Plugins draws them, and each commander has their own values. `help` adds a line of explanation. |

A plugin needs at least one of `main`, `page`, `overlays` or `panels`. If anything is wrong, Settings › Plugins says what, and the plugin can't be turned on until it's fixed.

## Permissions

| Permission | It may |
|---|---|
| `journal` | hear the journal events it lists |
| `read` | read everything Void Compass knows: what every deck page shows (`vc.deck.data`), everything the Local API reads (every `GET` in API.md), and hear status, exploration, companion thoughts, cargo, route and market changes as they happen |
| `control` | do anything you could on the command deck (`vc.deck.command`), and the Local API's actions: overlays, route and waypoints, music, theme, the companion's thoughts and voice, and the rest |
| `settings` | read Void Compass's settings and change them (`vc.config`) |
| `extend` | add to Void Compass's own pages, overlays and TALK: panels, notes on systems and bodies, cues in the Mission Directive and the Focused Log, and things you say in TALK |
| `speak` | have your companion on watch say its lines, and make lines in the crew's own voices for its pages (`vc.narrate`) |
| `music` | play the tracks in your music library in its own pages (`vc.music`) |
| `notify` | show cockpit notifications and add lines to the event feed |
| `overlay` | draw its overlays |
| `page` | add its page to the deck |
| `storage` | keep its own data (`vc.storage`) and files (`vc.files`), for each commander, and save what it makes for you in its saved folder (`vc.files.save`) |
| `companion` | bring a guest companion aboard: its own name, face and voice, answering when you talk to it by name |
| `clipboard` | copy text or a picture to your clipboard from its pages (`vc.copy`), when you press one of its buttons |
| `net:<host>` | fetch from that host, for example `net:www.edsm.net` (https only) |

**You choose.** Turning a plugin on, you see each permission it asks for with a tick: untick any you'd rather it didn't have. Later, **What it may do** on its card changes them. Without a permission, what needs it isn't there (its page without `page`, its overlays without `overlay`, its panels, TALK phrases, keys and `!commands` without `extend`) and its calls that need it are refused, so write a plugin to carry on without what it may not have.

If a new version of a plugin asks for more than you allowed, it stays off until you look at it again in Settings › Plugins.

**What no plugin can do, whatever it asks for.** Your keys, tokens, webhooks and passwords (EDSM, Inara, Raven Colonial, Discord, Twitch) read as `<hidden>` and can't be changed. Nothing outside Void Compass: no file or folder a plugin names (only its own files, below), no opening folders, links or programs, no downloads or installs, no backups, exports or imports of files. And no plugin turns plugins on or off, changes what they're allowed, opens the Local API to your network, changes Pocket Deck (who can open it, its buttons or who may press them) or runs the updater.

## The SDK: `vc`

`main.js` has `vc` already. Pages and overlays load it:

```html
<link rel="stylesheet" href="/__void/vc.css">
<script src="/__void/vc.js"></script>
```

Everything that asks Void Compass something returns a Promise.

### Events

```js
vc.on("FSDJump", (jump) => { ... });      // a journal event, field for field as the game wrote it
vc.on("journal", (event) => { ... });     // every journal event the plugin hears
vc.on("status", (status) => { ... });     // Status.json changes ("read")
const stop = vc.on("Scan", fn);  stop();  // or vc.off("Scan", fn)
```

| Name | What | Needs |
|---|---|---|
| `FSDJump`, `Scan`, ... | journal events listed in `events` | `journal` |
| `journal` | all of those | `journal` |
| `status`, `cargo`, `navroute`, `market`, `shiplocker` | the game's companion files, when they change | `read` |
| `exploration` | what Void Compass made of a scan or a first (as the Local API's event stream gives it) | `read` |
| `thought` | something your companion said | `read` |
| `feed`, `overlay`, `voice`, `music` | the event feed, overlays shown or hidden, the voice, the music player | `read` |
| `message` | what another part of this plugin sent (`vc.send`) | |
| `settings` | its settings, after you change one | |
| `model` | one of its overlays has a new model (`{id, model}`) | |
| `commander` | another commander took the seat (storage and settings are theirs now) | |
| `talk` | you spoke to its companion by name in TALK (`{text, said, voice}`) | `companion` |
| `command` | you said one of its `commands` in TALK (`{id, text, said, voice}`: `text` is what came after the words) | `extend` |
| `hotkey` | you pressed one of its keys (`{id}`) | `extend` |
| `stream` | a viewer sent one of its `!commands` in your stream chat (`{id, ask, text, who, mod}`) | `extend` |

Events arrive while the plugin runs, from the moment it starts. Nothing is replayed from before that.

### The Local API

```js
const here = await vc.api.get("/commander/location");
const ship = await vc.api.get("/commander/ship");
const jumps = await vc.api.get("/journal/history", {event: "FSDJump", limit: 10});
await vc.api.post("/route/waypoints", {name: "Colonia"});     // needs "control"
```

This is the whole Local API, as API.md describes it (write paths without `/api/v1`). Plugins use it inside the app, so it works with the Local API turned off in Settings. `GET` calls need `read`, and the API's actions need `control`. Use `vc.on` for its event streams.

### Its own data, and its settings

```js
await vc.storage.set("best", {system: "Sol", ly: 12.3});   // any JSON, up to 1 MB per plugin
const best = await vc.storage.get("best");
await vc.storage.remove("best");

const settings = await vc.settings.get();      // {threshold: 50, aloud: false, ...}
await vc.settings.set("threshold", 60);         // from its page too (a slider of its own, say)
vc.on("settings", (settings) => { ... });       // after one changes, here or in Settings › Plugins
```

`vc.settings.set` saves a setting one value at a time, the newest last: a slider can call it at every step, and the one it's left at is the one kept (the ones in between, still waiting, are skipped).

Both are kept per commander. A `color` reads as `"#ff8800"`, a `list` as `["Sol", "Colonia"]`. A `secret` (a token or a password for a site of its own) reads as itself only to the plugin: Settings › Plugins never shows it again once it's typed, only whether it's set, and nothing else in Void Compass reads it. **FORGET ITS DATA** takes it away with the rest.

**Its own files**, for what one JSON value can't hold (config files, exports, caches, pictures): up to 8 MB each and 64 MB in all, for each commander, in a folder of its own in their profile. A name is a file in that folder (`exports/today.json`, up to four folders deep), never a path anywhere else.

```js
await vc.files.write("exports/today.json", {jumps: 12});   // text, JSON, or bytes (Uint8Array, ArrayBuffer, Blob)
const today = await vc.files.readJSON("exports/today.json");
const bytes = await vc.files.read("pic.png", {binary: true});
const {files, bytes: used} = await vc.files.list();       // [{name, bytes, modified}]
await vc.files.remove("exports/today.json");
```

**What it makes for you** (a card, a picture, a song, a video, a backup) is saved without asking where: in its own saved folder, `plugins/<id>/saved/<commander>/`, beside its files, where you'll find it. Up to 512 MB a file, 4 GB in all. A name already there gets ` (2)`, so nothing is written over. Its card in Settings › Plugins has **OPEN SAVED** once there's something in it; an update or a reinstall keeps the folder, and **FORGET ITS DATA** leaves it alone (it's yours).

```js
const kept = await vc.files.save("Sol.png", blob);   // a Blob, bytes or text
note(`Saved in ${kept.folder}/${kept.name}`);          // {name, folder: "plugins/<id>/saved/<commander>", bytes}
```

**Its cache**, for what it worked out and would rather not work out again (a mesh it built, a table it computed, a picture it drew): kept beside Void Compass in `cache/plugins/<id>/`, for every commander, from one run to the next. It needs no permission: it's the plugin's own working, not your data. Up to 64 MB a thing and 256 MB in all; when it's full, the thing used longest ago goes first, so treat what's there as a gift, never a promise. **FORGET ITS DATA** clears it. A page's own browser storage doesn't last from one run of Void Compass to the next (each run it has a new address, and overlays keep nothing), so this is the place for it.

```js
const kept = await vc.cache.get("bust");             // an ArrayBuffer, or null when nothing is kept under that name
if (!kept) await vc.cache.set("bust", made);         // bytes (Uint8Array, ArrayBuffer, Blob) or text
await vc.cache.remove("bust");
```

A name is letters, numbers, `_`, `.` and `-` (up to 80). Keep what it was made from in what you keep (a version, a hash of your inputs), and make it again when that's changed.

### Everything in Void Compass

With `control`, a plugin can do anything you could on the command deck, through the same checks your clicks go through: each page's buttons are a page, an operation and its details. With `read`, it reads what any page shows. With `settings`, it reads Void Compass's settings and changes them.

```js
await vc.deck.command("mining", "set_target", {commodity: "Platinum"});   // a button, on any page
await vc.deck.action("set_theme", {name: "Void Cyan"});                   // the deck's other actions
await vc.deck.action("overlay_studio", {operation: "toggle", overlay_id: "music_player_hud"});
const explore = await vc.deck.data("explore");                            // what a page shows ("overview": the Dashboard)
const picture = await vc.deck.picture("postcard", explore.rows?.[0]?.id);  // a postcard or a screenshot, small: a Blob ("postcard-full": the whole picture)
await vc.deck.show("route");                                              // open a page
const all = await vc.deck.commands();                                     // every page, operation and action, and what each reads

const config = await vc.config.get(["low_fuel_threshold_pct"]);          // all of them without a list; keys hidden
const {changed, refused} = await vc.config.set({low_fuel_threshold_pct: 20, heartbeat_orb_size: 192});
```

A setting from Settings is checked and applied as if you'd changed it there. Any other setting may change as long as it keeps its kind (a switch stays a switch, a number a number). `refused` says why one wasn't changed: a key, a folder on your PC, or the switches above. Every change a plugin makes to your settings shows in its **ACTIVITY**, with **UNDO**.

`vc.deck.commands()` answers with every page's operations and the deck's actions, read from Void Compass itself: each with the payload keys it reads, and why a plugin can't send it when it can't (`closed`) or what it needs (`"needs": "clipboard"`).

### Your companion, notifications, the feed

```js
vc.say("Long jump, that one.", {speak: true});          // "speak": a line from whoever is on watch (aloud if their voice is on)
vc.say({aster: ["Noted."], nova: ["Ooh."], any: ["A long one."]}, {speak: true});   // a line in each crewmate's words
const {spoken} = await vc.narrate("This is where your year began.", {as: "aster"});   // "speak": read aloud, for its page
vc.notify("Nobody's been here", "EDSM has no visits");   // "notify": a cockpit notification
vc.feed("Hello from a plugin", {tag: "HELLO"});          // "notify": a line in the event feed
```

One `say` every 8 seconds, one `notify` every 3 and one `feed` a second, per plugin. Calls that come sooner are refused.

`vc.narrate` reads words aloud for its page (a film's narration): in the voice of the crewmate `as` names, or whoever is on watch, and nothing shows on the overlay. `spoken` is `false` when that voice is off or hushed, so show the words too. With `read`, the `voice` event says when it has `finished` (or was `stopped`). One a second.

With `{audio: true}` nothing is said: the line comes back made in that crewmate's voice, as a WAV `Blob` for the page to play or record (`audio` is `null` when their voice isn't downloaded). Void Wrapped records its film's narration this way.

```js
const {audio} = await vc.narrate("This is where your year began.", {as: "nova", audio: true});
if (audio) new Audio(URL.createObjectURL(audio)).play();
```

Lines for each crewmate are by their id (`watcher`, `aster`, `axiom`, `meridian`, `lyra`, `nova`); whoever is on watch says one of theirs (picked at random), and anyone you haven't written for says one of `any`.

### Overlays

`main.js` (or a page) hands an overlay its model, any JSON you like:

```js
vc.overlay.update({jumps: 12, ly: 340.5}, "panel");   // shows it (with the overlay on in Overlay Studio)
vc.overlay.clear("panel");                             // hides it until the next update
```

The overlay page draws it:

```html
<body class="vc-overlay">
  <section class="vc-panel"><header>MY OVERLAY</header><b id="jumps"></b></section>
  <script src="overlay.js"></script>
</body>
```

```js
vc.overlay.onModel((model) => { document.getElementById("jumps").textContent = model.jumps; });
```

Each overlay of a plugin that's on takes one of four plugin overlay slots and shows up in **Overlay Studio** under its title. There you place it, put it in groups, and set its opacity, its text size and whether it hides in menus. Its window follows its page's height. Keep the page's background transparent, as `vc-overlay` does.

The window is its `width` times its text size, and it fits that window the way Void Compass's own overlays do. On a PC where Windows draws the page at another scale than its window was sized for, the page comes out narrower than its width. `vc-overlay` zooms it to fit, and the window still holds all of it. Two variables follow along: `--vc-scale` (its text size, 1 at 100%) and `--vc-fit` (below 1 when the page is drawn smaller than its window). A page that lays itself out without `vc-overlay` (a canvas as wide as the window, say) can size its own text by `calc(11px * var(--vc-scale) * var(--vc-fit))`. Wrap long names rather than cutting them short, and give nothing a fixed width that text has to fit in.

### Its parts, talking

```js
vc.send({system: "Sol"});              // from main.js, a page or an overlay
vc.on("message", (data) => { ... });   // heard by its other parts
```

### The rest

```js
await vc.copy("Colonia");              // "clipboard": from a button press on its page; true when it copied
await vc.copy(pngBlob);                // a picture, the same way
vc.sound.play("sounds/ping.wav", {volume: 0.6});   // "notify": a .mp3, .ogg or .wav of its own, one every half second
vc.sound.play(wavBytes);               // or a sound it made: WAV, MP3 or OGG bytes (a Uint8Array, ArrayBuffer or Blob), up to 24 MB
vc.sound.stop();                       // stops what it started
vc.log("Something worth knowing");     // Settings › Plugins › LOG
vc.error("Something went wrong", err); // errors you don't catch are logged too
const info = await vc.ready;           // {id, name, version, sdk, app, permissions, theme, overlays}
vc.role;                               // "main", "page", "overlay", "panel" or "face"
```

**The galaxy, as Void Compass looks it up** (`read`): EDSM and Spansh through Void Compass's own lookups, at their pace and from their cache, so a plugin needs no `net:` permission for them. Each waits up to 20 seconds, and one goes every quarter of a second.

```js
const sol = await vc.galaxy.system("Sol");                 // EDSM: its information and primary star
const bodies = await vc.galaxy.bodies("Sol");              // EDSM: its bodies
const traffic = await vc.galaxy.traffic("Sol");            // EDSM: ships through it
const {position} = await vc.galaxy.position("Colonia");    // Spansh: [x, y, z]
const {stations} = await vc.galaxy.stations("Sol", "Interstellar Factors", {size: 5});   // Spansh: the nearest with a service
const region = await vc.galaxy.region([-9530.5, -910.28, 19808.13]);   // the Codex's region there: {id, name}, worked out here
const regions = await vc.galaxy.region([[0, 0, 0], [25.2, -20.9, 25900]]);   // up to 2000 at once
```

**Saving a file** a page made (a picture, a CSV, a sound, a video) goes into its saved folder with `vc.files.save` (above). A link with `download` still works, and asks where to save it.

**Your music library** (`music`), for its own pages to play: a film's music, say. A track is its id; no file paths are given.

```js
const {tracks} = await vc.music.library();   // [{id, title, artist, album, duration, missing}], and the playlists
const blob = await vc.music.track(tracks[0].id);   // its audio (MP3, FLAC, OGG, WAV...), streamed from its own file
const buffer = await audioContext.decodeAudioData(await blob.arrayBuffer());
```

Void Wrapped plays your song of the year (or a track you pick) under its film this way.

## A companion of your own

A plugin can bring a companion aboard, in its own name, with its own face and, if you give it one, its own voice. You talk to it by name in TALK. Off watch it speaks beside your crew as a guest. Give it `"watch": true` and lines of its own, and it can **take the watch** like Aster or Axiom (see below).

```json
"permissions": ["journal", "read", "companion", "storage"],
"main": "main.js",
"companion": {
  "name": "Sable",
  "role": "Navigator's mate",
  "description": "Dry, curious, keeps count of everything.",
  "accent": "#c9a0ff",
  "face": "face.html",
  "voice": "voice/sable.onnx",
  "watch": true,
  "lines": "persona/lines.json",
  "story": "persona/story.json",
  "crew": "persona/crew.json",
  "fallback": "plain"
}
```

**Its mind is `main.js`.** It hears the journal, decides what to say and remembers what it likes:

```js
vc.on("FSDJump", (jump) => vc.companion.say(`${jump.StarSystem}. Noted.`, {aloud: true, mood: "pleased"}));
vc.on("talk", async (talk) => {                 // "Sable, where are we?": talk.text is "where are we?"
  const here = await vc.api.get("/commander/location");
  vc.companion.reply(`${here.system}.`, {aloud: true});
});
```

A guest says something of its own (`companion.say`) at most once every 8 seconds; answers (`companion.reply`) may come quicker. Its lines show in the companion overlay under its name, as a crewmate's do, and are said aloud when `aloud` is set and your companion's voice is on.

**Its face** is a page of its own (`face`), shown in the companion overlay's round window while it speaks. Draw it as Void Compass's crew are drawn:

- **Pictures**: PNG frames you swap (resting, blinking, mouth open), the way Nova's face works.
- **Three.js**: a 3D head drawn live, the way Aster, Axiom, Meridian and Lyra are. Void Compass ships Three.js and serves it to plugins: `import * as THREE from "/__void/three/three.module.min.js";`
- Anything else HTML can show: a canvas, SVG, a video.

Keep the page's background transparent, and its colour scheme the normal one (don't declare `dark`): Void Compass frames it to match, so it's see-through over the game.

**Framed as the crew are.** The crew's own frame, dark glass behind them and the steel bezel round them, is Void Compass's `companion-frame.js`, served to plugins. Draw it in your Three.js face with its own square camera: the glass first, then your scene, then the bezel.

```js
const {createCompanionFrame, COMPANION_EXTENT: e} = await import("/__void/crew/companion-frame.js");
const frameCamera = new THREE.OrthographicCamera(-e, e, e, -e, 0.1, 20);
frameCamera.position.z = 5;
const colour = {value: new THREE.Color("#c1272d")}, energy = {value: 0};   // its light; brighter as it speaks (0..1)
const [glass, bezel] = createCompanionFrame({colour, energy, opening: 0}).children;
const behind = new THREE.Scene().add(glass), front = new THREE.Scene().add(bezel);
renderer.autoClear = false;
// each frame:
renderer.clear(); renderer.render(behind, frameCamera); renderer.clearDepth();
renderer.render(scene, camera); renderer.render(front, frameCamera);
```

The bezel covers the outer eighth of the round window: keep what matters inside it.

It hears what's happening with `vc.face.onState((state) => ...)`: `state.name`, `state.accent`, `state.mood`, `state.text` (what it's saying now, empty once it's done), and `state.familiar` (true while its familiar is the one speaking: see below).

**Its voice** can be any Piper voice (an `.onnx` model and its `.onnx.json`, as Piper voices come), in any language. Void Compass speaks it with its own Piper. Without a voice, a guest's words show but aren't said aloud. There are two ways to give it one:

- **Where it lives (best for sharing).** Voices are big (20 to 120 MB), so keep yours where it already lives (Hugging Face, your plugin's GitHub releases, your own site) and tell Void Compass where, with each file's SHA-256 and size. Nothing downloads by itself: Settings › Plugins (and the companion's own page, on the deck) shows a **DOWNLOAD VOICE** button with the size and where it comes from, checks both files against their hashes, and brings Piper too if it isn't there yet. For example, the *alba* voice from Piper's own collection:

  ```json
  "voice": {
    "model": {"url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_GB/alba/medium/en_GB-alba-medium.onnx",
              "sha256": "401369c4a81d09fdd86c32c5c864440811dbdcc66466cde2d64f7133a66ad03b", "size": 63201294},
    "config": {"url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_GB/alba/medium/en_GB-alba-medium.onnx.json",
               "sha256": "aa965a2f02ecced632c2694e1fc72bbff6d65f265fab567ca945918c73dd89f4", "size": 4888},
    "credit": "alba (rhasspy/piper-voices), trained on the Edinburgh alba dataset, CC BY 4.0"
  }
  ```

  Hugging Face shows a file's SHA-256 and size on its page; for any other file, `certutil -hashfile voice.onnx SHA256` (Windows) or `sha256sum voice.onnx` gives the hash. Put the voice's own credit and licence in `credit`: it's shown before anyone downloads it.
- **In the plugin folder.** For your own use, or a small voice: put `voice/my-voice.onnx` and `voice/my-voice.onnx.json` in the folder and name the `.onnx`: `"voice": "voice/my-voice.onnx"`.

**One speaker of several.** Some Piper voices hold more than one speaker (*semaine* has four, *vctk* a hundred and more). Name the one your companion speaks with in `"speaker"`, beside `"voice"`: a name from the voice's `.onnx.json` (its `speaker_id_map`), or its number.

```json
"voice": {"model": {...}, "config": {...}, "credit": "..."},
"speaker": "obadiah"
```

A voice in your plugin's folder is checked when the plugin loads. A voice downloaded when asked is checked once it's here, and if it has no speaker by that name your companion speaks with its first, and its log says so.

Void Compass's Piper is the 2023.11.14 release. In Piper's own collection, take voices from the `v1.0.0` folder (the address above has it): a voice whose model card says *Requires Piper 1.5 or higher* stays silent with it.

**Deeper or higher, and what it speaks through.** Beside its voice:

- `"pitch"`: 0.75 (deeper) to 1.25 (higher), at its own pace (Piper speaks it that much quicker, and it's read back slower).
- `"effect": "vox"`: over the comms, a small speaker's band, ring-modulated, as if it spoke through a grille.
- `"effect": "machine"`: a voice of the machine: a rumble an octave below it that follows it, a metal throat, slowly ring-modulated.

**Words its voice says wrong.** Piper reads by rules, so invented and borrowed words can come out wrong (*Merope* as "meh-ROPE"). `"say"`, beside its voice, respells them for the voice alone: the words on screen stay as written, and its familiar shares them.

```json
"say": {"Merope": "Merra-pee", "Pleiades": "Plee-a-deez", "Achenar": "Ak-en-ar"}
```

Up to 200 words, each respelled in letters (a space, `'` or `-` between parts is fine). A word matches whole and in any case: *Merope*, *merope* and *MEROPE*, never *Meropean*.

**A familiar: a second voice.** A companion may bring a familiar (a drone, a limpet, a pet) that speaks in turn with it. Write a line in turns, ` || ` between them: the companion says the first turn, its familiar the next, and so on, each in its own voice and name, the way a conversation goes. A line that opens with `||` is the familiar's to begin. It works everywhere your companion's words do: its callouts, greetings, story and crew lines, and `vc.companion.say`.

```json
"companion": {
  "name": "Sable",
  "voice": {"model": {...}, "config": {...}, "credit": "..."},
  "familiar": {"name": "Pip", "role": "Survey drone", "accent": "#7fd4ff", "speaker": "spike", "pace": 0.9, "effect": "vox"}
}
```

```json
"fuel_low": ["|| Fuel at {fuel}. Fuel at {fuel}. || We heard you the first time, Pip."]
```

- `name` heads its turns ("PIP · SURVEY DRONE", with `role`); you talk to its companion, not to it.
- Its voice is its companion's unless it brings its own: `"voice"` as above (a file in your folder, or downloaded with its companion's, one **DOWNLOAD VOICE** for both), or `"speaker"`, another speaker of its companion's voice (cheapest: nothing more to download, and the two take turns without a pause).
- `pace`: 0.85 (quicker) to 1.2 (slower). `pitch` and `effect` as above.
- It shares its companion's face page: while it speaks, `state.familiar` is true there, so the face can show which of them is talking.

Without a familiar, a line's turns are said as one.

### Taking the watch

With `"watch": true`, the companion joins the crew while its plugin is on. Choose it on the companion page, where its button sits beside the others, or give it a duty in the watch rota. On watch it does what the crew do, from files you write:

- **Its callouts** (`lines`): what it says about everything the crew react to, such as jumps, scans, first discoveries, docking, fuel, mining and combat, about 330 topics in all. `persona/all-topics.json` in the Sable example lists every topic, the fields its lines may use (`{system}`, `{body}`...) and a plain line for each.

  ```json
  {
    "voiced": {"arrival": ["{system}. Counted, and kept."]},
    "plain":  {"arrival": ["{system}."]},
    "greetings": ["Sable here. What are we counting today?"],
    "capabilities": ["Ask me where we are, or how far we've come."]
  }
  ```

  `voiced` lines are its character; `plain` lines are what it says with its commentary set to plain (and with the rest, in character). A topic you don't write uses the crew's plain callout (`"fallback": "plain"`), or stays quiet (`"none"`). Your lines can also cover the handover when it takes the watch from another companion (`handover_from_aster`, `handover_from_watcher`...).
- **Its story** (`story`): entries told on watch as you fly together, each once it's earned. `need` is what earns it: `["play", 20]` (minutes together), `["jumps", 25]`, `["ly", 500]`, `["first_maps", 3]`, `["first_systems", 5]`, `["fss_systems", 10]`, `["species", 5]`, `["genera", 3]`, `["bio_bodies", 3]`, `["uc_credits", 1000000]`, `["vista_credits", 1000000]` or `["nsp", 2]`, or `{"any": [...]}` for whichever comes first. An entry can ask you something (`ask`, with `yes`, `no` and `silent` replies) and set an `objective` for its page. `gap_minutes` keeps entries apart, and `"quiet_start": true` has it say nothing, only watch, until its first entry is told.

  ```json
  {
    "title": "The Count",
    "gap_minutes": 20,
    "entries": [
      {"chapter": "I", "title": "A Log Already Open", "need": ["play", 20],
       "lines": ["Can I tell you something odd? My log didn't start when I came aboard."]}
    ]
  }
  ```
- **Its name for you, its keepsakes, its headings.** `naming` holds how it learns your name (`notice`, `ask`, `first`, `commander`, `other`, `renamed`). `keepsakes` holds the words on its page (`feeling`, `notes_title`, `notes`) and `log`, its own paragraph in the Flight Recorder (`openings`, one line per moment in `moments`, and `closings`). `postcards` holds the notes on postcards taken on its watch, and `headings` the titles over what it says. Leave any of them out for plain ones.

Everything it says on watch is in its own name and heading, and in its voice. Its page is the companion page: its words, its story, what it calls you. Its settings (how often it speaks, its display) are kept per commander. Turn the plugin off and it leaves the crew: the Watcher takes the watch until the plugin is back on.

### Its part in the crew

The crew file (`crew`) gives it a place in everything the crew share, as long as its plugin is on:

| Section | What it is |
|---|---|
| `arc` | How it came aboard and met the others, told in quiet moments on the companion page's **Coming Aboard**: `[{"title": ..., "about": null or a crewmate, "text": ...}]`. A passage about a crewmate waits until you've flown with them. |
| `crew_passages` | What each crewmate tells about it, after their own story: `{"axiom": {"title": ..., "text": ...}}` |
| `handovers`, `crew_handovers` | Its lines for taking the watch from anyone (`{previous}`, `{Previous}`, `{name}` name them), and the crew's when they take it from it. The crew use their own general handovers where you write none. |
| `remarks`, `crew_remarks` | Passing remarks: its about each crewmate, and theirs about it, once the passage about them has been told. |
| `night_watch` | Its line in each scene of *The Night Watch*, the crew's story told together: `{"night_1": "..."}`. |
| `chimes` | What it says off watch when something big happens on another's watch (an earth-like, a record jump, first footfall, a close call). |
| `debrief`, `postscripts` | Its line before an expedition (`{name}` is the expedition's) and its postscript in the Flight Recorder when it stood a watch. |
| `banter` | Exchanges between it (`"me"`) and the crew, for moments like a long jump run or low fuel: `[["me", "..."], ["axiom", "..."]]`. Banter is heard, not read, so it needs its voice and theirs. |
| `orders` | The order kinds it gives while it's on watch (`gives`), and its words for orders (`plain` and `voiced`, by topic). Topics it doesn't write use the crew's plain words. |
| `order_file` | Its Order File: up to five passages, told as you finish its orders. |
| `stream` | Its lines in stream chat. |

`persona/crew-reference.json` in the Sable example lists every banter moment, chime, Night Watch scene, order topic and kind, and stream chat line, with the fields each may use. The crew a companion can name are the Watcher, Aster, Axiom, Meridian, Lyra and Nova. What it leaves out, it either sits out (banter, chimes, *The Night Watch*) or says plainly (debriefs, postscripts, handovers, order words). Its passages never hold back the crew's own story.

### On watch and off

On watch, its lines come from these files, so `main.js` should hold back its own remarks. `await vc.companion.onWatch()` says whether it's on watch now. On watch or off, TALK reaches it by name ("Sable, where are we?") and it answers as the crew do, in its own words. With `"talk": "plugin"` in its `companion`, `main.js` answers it off watch instead (`vc.on("talk", ...)`), as it does for a guest that doesn't take the watch.

Void Compass checks the files when the plugin loads. Anything it can't use (a line with a field its topic doesn't have, a `need` or a scene it doesn't know, a crewmate it can't name) is listed in Settings › Plugins, and the companion doesn't come aboard until it's fixed.

The *Sable* example is a whole companion to start from: guest remarks in `main.js`, both kinds of face, and in `persona/` its own callouts, story, log, name for you and part in the crew.

## Adding to Void Compass

With `extend`, a plugin adds to Void Compass's own pages, overlays and TALK, in their own look.

**Notes on places.** A line of text about a system or a body, shown wherever Void Compass shows that place: the Jump Info overlay for the system you're jumping to, Explore for the system you're in, the Survey overlay and the System Map for a body (its `label`, short), and the Local API (`/plugins/places`). Each carries the plugin's name. They're only text: Void Compass's overlays never run a plugin's code.

```js
await vc.places.note({id: "galileo", system: "Sol", text: "Sell exploration data at Galileo", label: "Sell here"});
await vc.places.note({system: "Sol", body: "Earth", text: "Crashed ship at 10.5, -20.2", label: "Crash site"});
await vc.places.set([{system: "Sol", text: "..."}, ...]);   // all of its notes at once, in place of the ones it had
await vc.places.clear("galileo");                         // one, or all of them with no id
```

Notes are set while the plugin runs: when it's turned off they go, so `main.js` sets them again when it starts. A plugin keeps up to 500.

With `coords` (the system's `[x, y, z]` in light years, as `StarPos` gives them), a note shows on the Galactic Atlas too, in its *From your plugins* layer, and as a mark on the minimap overlay: one for each system.

```js
await vc.places.note({system: "Colonia", coords: [-9530.5, -910.28, 19808.125], text: "Home", label: "Home"});
```

**Cues.** Something to do now, in the Mission Directive and the Focused Log, under its name. A cue never outranks a fuel warning, and goes after its `minutes` (30 unless you say).

```js
await vc.cues.add({id: "sell", title: "Sell your data at Galileo", detail: "12 systems unsold", score: 80, minutes: 60});
await vc.cues.clear("sell");
```

**Things you say in TALK.** `commands` in `plugin.json` lists what you might say; the plugin hears `command` and answers with `vc.talk.reply`, as the companion on watch. A phrase matches at the start of what you say, after a companion's name ("Aster, take a note…"); the longest match wins.

```json
"commands": [
  {"id": "note", "say": ["take a note", "make a note"], "help": "A note for where you are"},
  {"id": "nearest", "say": ["nearest bookmark"]}
]
```

```js
vc.on("command", async ({id, text}) => {        // "take a note, three bio signals": text is "three bio signals"
  if (id === "note") { await saveNote(text); vc.talk.reply("Noted."); }
});
```

**Panels.** A page of its own at the foot of one of Void Compass's deck pages, framed like its pages and as tall as it needs (it says, as an overlay does). The page is any deck page's name: `explore`, `overview` (the Dashboard), `route`, `mining`, `materials`, `trading`, `carrier`, `colonisation`, `powerplay`, `bgs`, `watcher` (the companion page) and the rest.

```json
"panels": [{"id": "here", "page": "explore", "file": "panel.html", "title": "Notebook: this system", "height": 150}]
```

**Shortcut keys.** `hotkeys` in `plugin.json` names them; you choose the keys on its card in Settings › Plugins (a key another shortcut has is refused), and it hears `hotkey` when you press one, in the game or out of it.

```json
"hotkeys": [{"id": "mark", "label": "Mark this system"}]
```

```js
vc.on("hotkey", ({id}) => { if (id === "mark") markHere(); });
```

**Your stream chat's `!commands`.** With stream chat on (Settings › Stream chat), a viewer's `!command` that isn't one of Void Compass's own goes to the plugin whose `stream` lists it; it answers once with `vc.stream.reply`, in the chat and on the stream overlay, as the companion. `!help` lists them after Void Compass's own. A viewer waits as long between asks as for Void Compass's commands.

```json
"stream": [{"id": "jumps", "command": "jumps", "help": "How far we've come tonight"}]
```

```js
vc.on("stream", ({id, ask, who}) => { if (id === "jumps") vc.stream.reply(ask, `${jumps} jumps so far, ${who}.`); });
```

The *Flight Notebook* example does them all: its notes on places (on the Atlas and the minimap too), a cue where you left some, "take a note" and "nearest bookmark" in TALK, a panel on Explore, shortcut keys and `!bookmarks`.

## Pages and overlays

- `vc.css` gives you Void Compass's colours and look: `--accent`, `--text`, `--muted`, `--dim`, `--panel`, `--border` and the rest, plus `.vc-card`, `.vc-tiles`/`.vc-tile`, `.vc-panel`, tables, buttons and inputs. The colours follow the commander's theme as it changes.
- Pages and overlays wear the commander's skin theme too, as Void Compass's own do: its fonts, the case of its headings and its corners, on headings, `.vc-panel` (and its `header`), `.vc-card`, `.vc-tile`, buttons and inputs. `<html data-skin="crystal">` names the skin (none for the plain look), for any styling of your own.
- Scripts must be files of the plugin's own (no inline `<script>` code, no scripts from elsewhere). Inline styles are fine.
- `fetch` reaches only the plugin itself and the hosts its `net:` permissions name.
- A page fills the deck's page area. Make it scroll if it needs to.
- With `pages`, each tab is its own page (and loads the first time you open it); they share the plugin's storage, and can talk with `vc.send`.
- A page needs no `main.js`: it runs while it's open, and hears events then. `main.js` runs whenever the plugin is on, so it's the place for work that mustn't wait for a page (*Flight Notebook* keeps its overlay up to date there).
- Every part of a plugin (`main.js`, each page, each overlay) hears the same events; one of them listens for all.
- **Three.js** is served to every plugin: `import * as THREE from "/__void/three/three.module.min.js";`.
- **The Galactic Atlas's own drawing**, for a map of your own: its galaxy, the 42 regions' borders and the grid, drawn the way the Atlas draws them, on the same Three.js. Everything is in Elite's light years; `toScene(x, y, z)` turns a position into the scene's.

  ```js
  import {createScene} from "/__void/atlas/scene.js";
  import {createCamera, toScene} from "/__void/atlas/camera.js";
  import {decodeRegions} from "/__void/atlas/regions.js";

  const regions = decodeRegions(await (await fetch("/__void/atlas/regions.json")).json());
  const atlas = createScene(document.getElementById("map"));   // adds its canvas there
  atlas.setRegions(regions);
  atlas.setTheme({bg: "#070b10", accent: "#00d1ff", text: "#dcebf3", border: "#243746"});   // or your page's --bg, --accent...
  atlas.setVisibility({Regions: true, Travel: true});
  atlas.setRoute(points.map((pos) => ({pos})));                 // [{pos: [x, y, z]}...]
  const camera = createCamera(atlas.renderer.domElement);        // drag to pan, wheel to zoom, right-drag to turn and tilt
  atlas.useCamera(camera.camera);
  atlas.resize(width, height); camera.resize(width, height);
  requestAnimationFrame(function frame(now) { camera.step(now); atlas.render(now, {lyPerPixel: camera.lyPerPixel()}); requestAnimationFrame(frame); });
  regions.idAt(x, z);                                            // which region a position is in (its name: regions.names[id])
  ```

  Or draw your own camera and things over it: Void Wrapped renders the Atlas first each frame, then its film's route on top.
- **A crewmate's own display**, as their overlay draws them: the Watcher's eye, Aster, Axiom, Meridian, Lyra or Nova, filling the element you give it (a plugin's own crewmate shows its initial in a ring).

  ```js
  import {createCrewDisplay} from "/__void/crew-display.js";
  const officer = await createCrewDisplay(document.getElementById("officer"));
  officer.show("nova");                  // whose ("" for none); each is made once and kept
  officer.state("speaking", level);      // "idle", "speaking", "listening", "working" or "alert", and how loud (0..1)
  officer.canvas;                        // what's showing, to draw into a picture or a recording at any time
  ```

  Void Wrapped shows whoever is narrating this way, moving with their voice.
- **A ship's portrait**, the one the deck shows: `/__void/ships/<ship>.png`, by the journal's name for the ship (a `Loadout`'s `Ship`, or `/commander`'s `ship.ship`: `krait_mkii`) or by its name (`Krait Mk II`). A ship with no picture answers 404.

  ```js
  const {ship} = await vc.api.get("/commander");   // "read"
  document.getElementById("ship").src = `/__void/ships/${encodeURIComponent(ship.ship)}.png`;
  ```

## Keeping an eye on it

Each plugin's card in Settings › Plugins shows how it's doing, and what it did:

- **Its state.** ON, or STARTING, or NOT ANSWERING when its `main.js` has stopped answering (a loop that never ends, say): Void Compass starts it again once by itself, and **RESTART** tries again. How many calls a minute it makes shows beside its buttons.
- **ACTIVITY**: everything it changed outside itself (your settings, the deck's buttons it pressed, its files), and what you changed for it. A setting it changed has **UNDO**.
- **LOG**: what it logged (`vc.log`, `vc.warn`, `vc.error`), and its errors.
- **FORGET ITS DATA**, with the plugin off: its storage, files, settings, keys and activity, for every commander. Its folder stays.

## Sharing a plugin

Zip its folder (the zip may hold the folder, or just what's in it). Whoever gets it presses **INSTALL FROM ZIP** in Settings › Plugins and picks it, or unzips the folder into their `plugins` folder and presses **LOOK AGAIN**; then reads what it asks for and turns it on. A zip of a plugin they have already asks before it replaces it, and the one it replaced is kept in `plugins/.previous`. Nothing in a zip runs as it's installed, and updating Void Compass never touches the plugins folder.

**Where others find it.** Put it on GitHub with the topic **`voidcompass-plugin`** (a repository's **About** box, the gear beside it), and attach its zip to a release: commanders browse [github.com/topics/voidcompass-plugin](https://github.com/topics/voidcompass-plugin) and install it with **INSTALL FROM ZIP**. Say in its README what it does and what it asks for.

**Updates.** With `update` in its `plugin.json`, **CHECK FOR UPDATES** looks there for a newer version; the card offers it, and **UPDATE TO** downloads it, checks it against its SHA-256 and installs it. A new version that asks for more stays off until it's looked at again. The address answers with:

```json
{"version": "1.1.0", "notes": "What's new", "zip": {"url": "https://example.net/my-plugin-1.1.0.zip", "sha256": "<64 hex digits>", "size": 48213}}
```

## Examples

They come with Void Compass, in the `plugin_examples` folder beside it (and [on GitHub](https://github.com/insert3coins/VoidCompass/tree/master/plugin_examples)). To use one, press **INSTALL** beside it under **EXAMPLES** in Settings › Plugins, then turn it on; a newer version than yours shows **UPDATE TO**, and keeps what it saved for you. Then read it, and change it. On a new install's first run, Void Wrapped, Your Constellation, Real Sky, Music of the Spheres, the Flight Notebook and the Pilot's Handbook are copied in for you (off); a folder already there is never written over.

| | Shows how to |
|---|---|
| **Hello, Commander** | do the least: a background script, a page, the Local API, messages between its parts |
| **Session Log** | count from journal events, keep data per commander, use settings, draw an overlay and a page |
| **Crew Callouts** | give your companion lines of your own, with settings, and read the journal's history |
| **System Traffic** | fetch from another site (EDSM), draw an overlay, show notifications |
| **Flight Notebook** | build a whole feature: a commander's log, bookmarks with coordinates, the systems you've visited, a checklist and backups in five tabs, an overlay with arrows to the spots you saved on a planet, arrival notifications with a chime, EDSM lookups and the clipboard; and add to Void Compass's own: notes on places (the Atlas and the minimap too), a cue, a panel on Explore, TALK, shortcut keys and `!bookmarks`. Its `README.md` walks through its files. |
| **The plugin kit** (`sdk`) | not a plugin: `vc.d.ts` for your editor, and `vc-mock.js` to try a plugin outside Void Compass |
| **Real Sky** | build with real data: the Hipparcos and Bright Star catalogues and NASA's planets shipped in the plugin (118,000 stars, read as CSV), astronomy in a shared library that `main.js`, the pages and Node all load, a canvas chart of the sky, lookups on demand (`vc.galaxy`, SIMBAD, EDSM), and a collection that catches up with your travels (`/exploration/systems`, a page at a time). Its `README.md` walks through it. |
| **Music of the Spheres** | make sound: a synthesiser in plain JavaScript that works in `main.js` (a Worker, with no Web Audio) as in its pages, songs played with `vc.sound.play(bytes)`, live music in a page with Web Audio, saving WAV files, files of its own for an album, and harmonies found in your scans. Its `README.md` walks through it. |
| **Your Constellation** | turn one of the deck's pages into a plugin: Void Compass's own Constellation page, moved out and redrawn. Your travels read a page at a time (`/exploration/route`, `/log`), a library that `main.js`, the page and Node all load (tested to draw the same sky the page did), a planetarium in Three.js, pictures drawn on a canvas and kept as files of its own and in its saved folder (`vc.files.save`), lines in each crewmate's words (`vc.say({aster: [...]})`), regions (`vc.galaxy.region`), postcards (`vc.deck.picture`), notes on the Atlas, TALK, a shortcut key and `!constellation`. Its `README.md` walks through it. |
| **Void Wrapped** | a whole feature, self-contained, and the biggest example: your year as a film across a Three.js galaxy, then an atlas to explore it a day at a time. It reads a year itself through the Local API, a page at a time (`/exploration/scans`, `/journal/files` and `/journal/history?file=` for the journals a file at a time and kept until they grow, every flight session worked out from them, `/music/diary`, `/trading/trades`, `/bgs/work`, `/crew/diary`, `/orders/history`), makes its chapters at real places in a library `main.js`, the page and Node all load, has each told by whoever stood watch then (or the crewmate you pick) in their own voice, made for the page to play (`vc.narrate` with `audio`), composes its music with Web Audio or plays a track from your library (`vc.music`), draws its route as a ribbon in a shader over the Galactic Atlas's own galaxy (`/__void/atlas/`), and records the whole film (`MediaRecorder`) and its poster into its saved folder (`vc.files.save`). Its `README.md` walks through it. |
| **Pilot's Handbook** | carry a library of text: the Elite Dangerous Field Manual's guides (372 pages) as blocks of its own that its page draws, with a search index made ahead and searched as you type, a library that the page, `main.js` and Node all load, what you're doing worked out from journal events in `main.js` and kept for the page to open at (it notices when its tab is shown again), and a page read aloud a line at a time in a crewmate's voice (`vc.narrate`, waiting on the `voice` event between lines) |
| **Sable (example companion)** | bring a companion aboard: lines, TALK answers, memory, a face as PNG frames or in Three.js, and where a voice goes |
