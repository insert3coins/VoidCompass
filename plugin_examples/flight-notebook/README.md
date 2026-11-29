# Flight Notebook

*In a galaxy of 400 billion star systems, you're going to need a notepad.*

A Void Compass plugin: a commander's log, bookmarks, the systems you've visited, a checklist and backups, in its own
deck page, with an overlay that shows your notes for where you are and points you at the spots you saved on a planet.

## Installing it

1. Copy this `flight-notebook` folder into the `plugins` folder beside Void Compass (Settings › Plugins › **OPEN
   FOLDER** opens it).
2. In Settings › Plugins, press **LOOK AGAIN**, read what it asks for, and turn it on.
3. Its page is in the sidebar under **PLUGINS**. Its overlay is in Overlay Studio as *Flight Notebook*: turn it on and
   place it there.

To update it, replace the folder with the new one and press **LOOK AGAIN**. Your notes are kept by Void Compass
(per commander), not in this folder, so they stay.

## What it does

| Tab | |
|---|---|
| **Log** | Notes with a title, tags and the place you wrote them (a system, and a body if you like), or for anywhere. Search them, filter by tag, pin one to the top (a pinned note shows on the overlay wherever you are). |
| **Bookmarks** | Systems, bodies, stations and surface spots (latitude and longitude). The buttons at the top keep where you are; the form takes any place by name. Each shows how far it is, and copies its system's name for the galaxy map. |
| **Systems** | Every system you've visited, from Void Compass's record of your travels: visits, when you were last there, how far it is, its star and how many bodies you've found. Bookmark one, or copy its name. |
| **Checklist** | Things to do, ticked off. |
| **Backup** | Backups Void Compass keeps with the commander's profile (restore one to merge it back), an export to a JSON file of your own (saved in its saved folder, `plugins/flight-notebook/saved/<your commander>/`, to copy wherever you like), and importing one (merged with yours, or in its place). Shows how full the notebook is (Void Compass keeps 1 MB for a plugin, per commander). |

**The overlay** shows, for where you are: arrows to your surface spots on the body below (turned by your heading,
green when you're within 500 m), your notes for the system or body, a pinned note, and your nearest bookmark. It hides
when there's nothing for here (a setting).

**On arrival** in a system where you left a note or a bookmark, or approaching a body with saved spots, a cockpit
notification says so, with a chime if you like (settings).

**In Void Compass itself** (settings turn each off):

- Your notes and bookmarks show where Void Compass shows those places: on Jump Info as you jump to a system, on
  Explore for the system you're in, and on the Survey overlay and the System Map for a body. Those whose system has
  coordinates show on the Galactic Atlas (its *From your plugins* layer) and the minimap too.
- While you're somewhere you left notes, the Mission Directive (and the Focused Log) says so.
- A panel at the foot of Explore: what the notebook has for this system, a quick note and a bookmark button.
- TALK: "take a note, ..." (a note for where you are), "bookmark here", "nearest bookmark", "notes here".
- Shortcut keys, chosen on its card in Settings › Plugins: **Bookmark where you are** and **My nearest bookmark**.
- Your stream chat's `!bookmarks`: how many bookmarks you keep and the nearest. Off until you turn it on in its
  settings; it never shares your notes.

## What it asks for, and why

| Permission | For |
|---|---|
| `journal` | Following where you are (jumps, docking, approaching bodies) |
| `read` | Where you are now, `Status.json` for your latitude, longitude and heading, and the systems you've visited (the Local API) |
| `page`, `overlay` | Its deck page and its overlay |
| `storage` | Your notes, bookmarks and checklist, and the backups kept for you (its own files) |
| `notify` | The arrival notification, and its chime |
| `clipboard` | The COPY buttons (only when you press one) |
| `extend` | Its notes on Jump Info, Explore, the Survey overlay, the System Map, the Galactic Atlas and the minimap; its cue in the Mission Directive; its panel on Explore; what you say to it in TALK; its shortcut keys; `!bookmarks` in your stream chat |
| `net:www.edsm.net` | Coordinates of systems you bookmark but haven't visited, so they get a distance (a setting turns it off) |

## The files

| File | |
|---|---|
| `plugin.json` | The manifest: its pages (tabs), overlay, permissions, journal events and settings |
| `lib/notebook.js` | Shared by everything: the data (`log`, `bookmarks`, `checklist` in the plugin's storage), where you are, distances and bearings, backups. Start here. |
| `main.js` | Runs in the background while the plugin is on: follows where you are, builds the overlay's model, puts your notes on their places, keeps the cue, answers TALK, its keys and `!bookmarks`, sends the arrival notifications |
| `sounds/arrive.wav` | The arrival chime |
| `log.*`, `bookmarks.*`, `systems.*`, `checklist.*`, `backup.*` | One page per tab |
| `overlay.html`, `overlay.js`, `overlay.css` | The overlay: draws the model `main.js` hands it |
| `panel.html`, `panel.js` | The panel on Explore |
| `notebook.css` | The pages' look, on top of Void Compass's own (`/__void/vc.css`) |

### The data

Kept per commander with `vc.storage`. A page that saves tells the others (`vc.send({changed: key})`), and they load it
again.

```js
// "log": notes
{id, at, edited, title, text, tags: ["exobiology"], system: "Sol", body: "Earth", pinned: false, coords: [x, y, z] | null}
// "bookmarks"
{id, at, kind: "system" | "body" | "station" | "surface", label, system, body, station,
 coords: [x, y, z] | null, lat: null | -12.3456, lon: null | 45.6789, note, tags: []}
// "checklist"
{text, done}
```

Version 1 kept one note per system under `notes`; `Notebook.migrate()` turns each into a log entry, once.

### Changing it

- New tab: add a page to `pages` in `plugin.json` (at most six), with its own `.html` and `.js` that load
  `/__void/vc.js` and `lib/notebook.js`.
- A new field on a note or bookmark: add it in `Notebook.entry` or `Notebook.bookmark` (they clean what's saved and
  read from backups), then in the page's form.
- The overlay's content: `model()` in `main.js` builds it, `overlay.js` draws it.
- Where your notes show in Void Compass: `publishPlaces()` in `main.js`. What you can say in TALK: `commands` in
  `plugin.json`, answered in `main.js` (`vc.on("command")`). Its keys: `hotkeys`, answered by `vc.on("hotkey")`;
  stream chat: `stream`, answered by `vc.on("stream")` and `vc.stream.reply`.
- PLUGINS.md beside Void Compass is the guide to the SDK (`vc`).
