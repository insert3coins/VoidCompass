# Pilot's Handbook

*How do I core mine? Where's Farseer? What does this mission want?*

A Void Compass plugin. The guides of the **Elite Dangerous Field Manual**, written by its contributors, inside Void
Compass: 372 pages on ships and modules, engineers and how to unlock each one, mining, exploration and exobiology,
missions and the BGS, Powerplay, fleet carriers and colonisation, Thargoids and Guardians, and more. It opens at what
you're doing in the game, searches every page as you type, keeps your bookmarks, and your crew reads a page aloud.

## Installing it

A new install of Void Compass has it in its plugins folder already, switched off: turn it on in Settings › Plugins.
Otherwise:

1. Copy this `pilots-handbook` folder into the `plugins` folder beside Void Compass (Settings › Plugins › **OPEN
   FOLDER** opens it), or install it from its zip with **INSTALL FROM ZIP**.
2. In Settings › Plugins, press **LOOK AGAIN**, read what it asks for, and turn it on.
3. Its page is in the sidebar under **PLUGINS**: *Pilot's Handbook*.

## What it does

- **The front page**: what you're doing right now (below), the shelves (Getting started, Ships, SRVs and modules,
  Engineering, Mining, Exploration and exobiology, Missions, trade and the BGS, Powerplay and factions, Fleet carriers
  and colonisation, Thargoids and Guardians, Places and lore, The game and its tools), your bookmarks and what you
  read last.
- **Search** as you type, over every page's words: titles first, then headings, then the rest, with the line that
  matched. `/` jumps to the search box; **Enter** opens the first result.
- **A page**: its steps, things to have first, tips and warnings, facts, tables (click a heading to sort), sources as
  footnotes, and links to the handbook's other pages. A link out of the handbook copies its address (a plugin opens
  nothing outside Void Compass). **BACK** (or Alt+Left) goes back.
- **A long page, a section at a time.** A long guide opens on its overview: how it starts, its facts, and a card for
  each section with its first line (from a search, the sections with your words are marked). Pick one to read just
  that section, with the sections down the side and **PREVIOUS** and **NEXT** at its foot (or the ← and → keys).
  **ALL ON ONE PAGE** shows the whole of it. Short pages, and step-by-step procedures, stay one page.
- **☆ BOOKMARK** keeps a page, for each commander.
- **▶ READ IT TO ME**: whoever is on watch reads the page aloud in their own voice, a line lit as it's read, or the
  crewmate you choose in its settings. In a long page, **▶ READ THIS SECTION** reads the section, then **READ ON**
  offers the next. **■ STOP READING** stops after the line being said. Your crew's voice has to be
  on (the companion page's **SETUP**).
- **Opens at what you're doing.** It follows the journal and keeps *right now*: the pages for what you're doing.
  Nothing goes on Void Compass's overlays.

  | When you... | Right now |
  |---|---|
  | dock at an engineer's workshop (or come near an on-foot engineer's) | how to unlock them, and their page |
  | jump into a system with an engineer, or one the handbook knows | that place, and who works there |
  | scan a species, or find biology on a body | that species, exobiology, and choosing where to search |
  | prospect, collect, refine, or find a motherlode | laser mining, limpets, the refinery, or core mining |
  | scan a ring with hotspots | finding and using hotspots |
  | accept a mission | that kind of mission, reading one, and influence |
  | meet Thargoids or Guardians (Codex, signal sources, a war system) | those pages |
  | manage your carrier, colonise, earn merits, buy a module, launch the SRV | those pages |

  When it's an engineer's workshop or a species, the page opens straight at it, once (turn that off in its
  settings); otherwise the front page shows it, and a line across the top offers it while you're reading something
  else. Engineering stays reading: it doesn't keep track of who you've unlocked.

## Where its pages come from

Every page is the Elite Dangerous Field Manual's (<https://edfieldmanual.com>), by its contributors, from its public
content archive, and licensed **CC BY-SA 4.0** (<https://creativecommons.org/licenses/by-sa/4.0/>). Pilot's Handbook
adapts them: it draws them in Void Compass's own style and leaves out the site's templates, images, navigation boxes
and anything the site builds from its own data. Each page says where it came from, its revision and its licence, at
its top and its foot; a page that lost part of itself says so and gives its address. The adapted pages are shared
under CC BY-SA 4.0 too. `data/NOTICE.md` says it in full, and `data/LICENSE-CC-BY-SA-4.0.txt` is the licence.

Pilot's Handbook isn't affiliated with, or endorsed by, the Field Manual.

## What it asks for, and why

| Permission | For |
|---|---|
| `journal` | Following what you're doing (the events it lists) |
| `read` | Where you are when it starts (docked at a workshop counts), and the voice's events, to read a page a line at a time |
| `page` | Its page |
| `storage` | Right now, your bookmarks and what you read last (for each commander) |
| `speak` | Reading a page aloud in a crewmate's voice |
| `clipboard` | Copying a link's address (only when you click one) |

Nothing is sent anywhere: every page is in the plugin.

## The files

| File | |
|---|---|
| `lib/book.js` | The book: loads the pages and their index, searches, shelves, and a page's words for reading aloud. Start here. |
| `lib/render.js` | Draws a page from its blocks, with its credit |
| `lib/reader.js` | Reads a page aloud, a sentence or two at a time |
| `lib/context.js` | What you're doing, from the journal, as pages: the rules for *right now* |
| `main.js` | Runs in the background while the plugin is on: follows the journal and keeps *right now* |
| `handbook.*` | The page |
| `data/articles.json` | The pages, as blocks: headings, paragraphs, lists, tables, steps, boxes, facts, footnotes |
| `data/search.json` | Every word, and the pages it's in, weighted |
| `data/context.json` | Every title, each page's shelf, and each engineer's workshop and system |
| `data/snapshot.json` | Which export of the Field Manual, and how many pages |
| `data/source.json` | Where it's from, and its licence, for the credit on each page |

### Changing it

- What counts as *right now*: `event()` in `lib/context.js` (each rule names the pages it offers by their titles).
- The shelves, and which page sits on which: they come with the data, in `data/snapshot.json` and each page's `shelf`.
- How a crewmate says things (units, abbreviations): `speakable()` in `lib/book.js`.
- PLUGINS.md beside Void Compass is the guide to the SDK (`vc`).
