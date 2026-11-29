# Void Wrapped

*Your year in the black, as a film across the galaxy.*

A Void Compass plugin. Pick a year and watch it: your route draws itself across Elite's own galaxy, month by month,
and the film stops at the real places of your year. Where it began, the furthest you went, the rarest thing you found,
the life you knelt beside, home, your ship, the fights and the losses, the money, your postcards hung where you took
them, the crew in their own words, your music, and at the end the Watcher's verdict. Each chapter is told aloud by
whoever stood watch then, in their own voice (or by the crewmate you choose). Save it as a film to keep or share. When
it's over, the year becomes an atlas to explore a day at a time. An expedition gets its own film, from its first day to
its last.

It was Void Compass's own Void Wrapped page until 5.8.7, then a plugin, and in 5.8.7 it was made again from scratch.

## Installing it

1. Copy this `void-wrapped` folder into the `plugins` folder beside Void Compass (Settings › Plugins › **OPEN FOLDER**
   opens it), or install it from its zip with **INSTALL FROM ZIP**.
2. In Settings › Plugins, press **LOOK AGAIN**, read what it asks for, and turn it on.
3. Its page is in the sidebar under **PLUGINS**. The first time it makes a year it reads that year's journals, so it
   takes a moment; after that it remembers them.

## What it does

**Choose a year** along the top (or an expedition) and **PLAY YOUR YEAR**. Its settings sit under it: the galaxy it's
drawn on, who tells it, its music, and how loud the music and the voices are. They're one set, for watching it here and
for a saved film alike, and the same panel is in the atlas and over the film (**⚙**), where a change applies at once.

- **The galaxy** is Void Compass's own Galactic Atlas: its galaxy, the 42 regions' borders and the grid, in your
  theme's colours, with the regions your year went through lit and the region of each chapter's place picked out.
  **THE GALAXY** can make it a starfield instead: the glow of the regions (the arms bright, the gaps and voids dark),
  stars where the arms are, and the core's light. Either way your route is a ribbon of light across it, a colour a
  month, and it's north up as the Galactic Atlas is: the bubble at the bottom, Beagle Point at the top.
- **The film** flies from chapter to chapter: to where the year began, along the road as it draws itself, out to the
  furthest point, down to the rarest world you found. Its figures come up beside each place.
- **Told by your crew.** Each chapter is read aloud by whoever stood watch then, in their own words and their own
  voice (when their voice is downloaded): Aster's precision, Nova's wonder, Meridian's charts. **TOLD BY** can have
  the crew **take turns** instead, a chapter each, or one crewmate tell it all, or **Words only**. **IN THE FILM**
  picks who's in it (a plugin's crewmate too, while they're aboard): whoever stood watch, or taking turns, is always
  one of them, and the crew chapter lets each of them say one thing they said this year. The verdict is always the
  Watcher's. Whoever is speaking is in the corner, as their overlay shows them (the Watcher's eye, Aster, Axiom,
  Meridian, Lyra, Nova), moving as they speak; **Show who's speaking** turns it off. The words are on
  screen too; **VOICES** quietens them mid-film (it's the voices volume: press it again for them back).
- **Its music** (**MUSIC**): composed from your year (the kind of year it was picks the mode, a pathfinder's Lydian, a
  warrior's Phrygian, a naturalist's Dorian..., you and the year the key and the tempo, moving on with each chapter),
  **your song of the year** (the track you played most, from your music library), **any track from your library**, or
  none. **CHOOSE…** (and later **CHANGE…**) opens your library: find a track by its title, artist or album, or look
  through a playlist, hear a few seconds of one (▶), and click it. It plays as Void Compass's own player plays it, so
  a long track or a whole mix is fine. It steps back while the crew speak; **♪** quietens it mid-film (the music volume, the same way).
- **Controls**: Space pauses, the arrows step a chapter, Esc ends it; the dots jump to any chapter.

**The atlas**, when the film ends (or with **EXPLORE IT**): the whole year on the galaxy, north up, to drag, zoom and
turn (right-drag); the compass, or **N**, puts north back up. Your
numbers and the film's chapters down one side (click one to replay from there); the months and a calendar of every day
you flew along the bottom, and a scrubber to run the year forward. Pick a day (or click your route) and the other side
tells you that day: where you went, how long, in which ship, who stood watch, what you discovered first, the life and
the Codex, where you docked, what you lost, and the postcards you took.

**SAVE AS A FILM** (on the title, or in the atlas): the film recorded as it plays, at 1920 x 1080 with its music and
the crew's voices, as an MP4 (or a WebM where an MP4 can't be made). It makes the crew's lines first, then records the
whole film, so it takes as long as the film does; keep its page open meanwhile. **CANCEL** stops it. The film goes
straight into its saved folder.

**SAVE THE POSTER**: the whole year in one picture, 2160 x 2700: the galaxy from above with your route across it, the
year, the Watcher's title for it, your numbers and the months. It goes straight into its saved folder.

**In Void Compass itself:**

- TALK: "my year", "how was my year": your year so far, in a line.
- Your stream chat's `!year`: the same, for your viewers. Off until you turn it on.
- In December, your companion tells you your year is wrapped, in their own words.

## Its settings

The galaxy it's drawn on, who tells the film and who's in it, its music, the music's and the voices' volume,
December's notice and `!year`. The page's settings panel sets the same ones (one set, whether you watch it or save it), and the library
track you pick is kept too. Each commander has their own.

## What it asks for, and why

| Permission | For |
|---|---|
| `journal` | Knowing when you jump (December's notice, and your newest travels) |
| `read` | Everything a year is made from (the Local API, below), your postcards' pictures (`vc.deck.picture`) and the galaxy's regions (`vc.galaxy.region`) |
| `page` | Its page |
| `storage` | The years and expeditions, each year once made, the regions it has looked up, each journal file once read (for each commander), the track you picked, and the films and posters in its saved folder |
| `speak` | The crew's lines in their own voices for the film to play and record (`vc.narrate` with `audio`), and telling you in December |
| `music` | Your song of the year, or a track you pick, under the film (`vc.music`) |
| `notify` | December's notice |
| `extend` | TALK, `!year` |

It asks nothing of anyone outside Void Compass. Films and posters go straight into its saved folder,
`plugins/void-wrapped/saved/<your commander>/`, without asking where; the page says which file it was, and
**OPEN SAVED** on its card in Settings › Plugins opens the folder.

## Where a year comes from

All of it through the Local API, a page at a time, with nothing capped: your travels (`/exploration/route`), every
body you scanned (`/exploration/scans`), the journals of that year, a file at a time (`/journal/files`,
`/journal/history?file=`), and from them every flight session and the ship you flew, worked out as the Captain's Log
does (the Log keeps only its newest 250; `/log` still says who stood watch in those), your music (`/music/diary`),
trades (`/trading/trades`), factions (`/bgs/work`), the crew's diaries (`/crew/diary`), orders (`/orders/history`),
postcards (`vc.deck.data("postcards")`) and the expeditions (`/expeditions`).

## How it's made

| File | |
|---|---|
| `plugin.json` | What it is, what it asks for, its page, settings, TALK and stream command |
| `main.js` | The background: gathers a year, makes it with `lib/year.js`, keeps it in `years/<year>.json`; December's notice; TALK and `!year` |
| `lib/year.js` | The year, in plain JavaScript that `main.js`, the page and Node all load: its chapters at real places and who tells each, its numbers, the route, and every day for the atlas. The same history always makes the same film |
| `lib/lines.js` | What the crew say: each chapter in each crewmate's own words, and December's notice |
| `lib/sessions.js` | Your flight sessions from the journals, the Captain's Log's way (each file boiled down once to its marks) |
| `lib/galaxy.js` | The galaxy in Three.js: the Galactic Atlas's own (`/__void/atlas/`, drawn first each frame) or the starfield (the regions' glow from `data/galaxy.png`, the stars, the core); over either, your route as a ribbon that draws itself, the places, and the camera |
| `lib/music.js` | The film's music, in Web Audio: composed from the year, or a library track |
| `lib/poster.js` | The poster |
| `lib/recorder.js` | Saving the film: each frame and everything over it drawn into one picture, recorded with the film's own mix |
| `film.js` | The film: each chapter's flight, figures and narration, and the crew's voices in its mix (and how loud they are, for the speaker's display: `/__void/crew-display.js`) |
| `atlas.js` | The atlas: your numbers, the chapters, the months, the calendar and the day you pick |
| `index.html`, `wrapped.js`, `wrapped.css` | The page |
| `data/galaxy.png`, `data/regions.json` | The starfield's glow and its regions, from the region map Void Compass names regions with |

Change anything: a new chapter is a few lines in `lib/year.js` and its words in `lib/lines.js`.
