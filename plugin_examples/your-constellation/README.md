# Your Constellation

*Your journey, drawn in the stars.*

A Void Compass plugin. Each session, the place you stayed longest becomes a star. Nine stars make a constellation,
joined in the order you flew, named, and given a legend; then the next one begins, so your sky fills over the years.
Stand at Sol under a planetarium of every constellation you've made, each hanging where its stars really lie. Open one
to see the nights behind its stars. Save it as a plate from an old star atlas.

This was Void Compass's own Constellation page until 5.8.7. It's a plugin now: one you can change, and the example of
turning one of the deck's pages into one. Your constellations come back exactly as they were, with the same names,
legends and shapes, because they're drawn from your travels the same way.

## Installing it

1. Copy this `your-constellation` folder into the `plugins` folder beside Void Compass (Settings › Plugins ›
   **OPEN FOLDER** opens it), or install it from its zip with **INSTALL FROM ZIP**.
2. In Settings › Plugins, press **LOOK AGAIN**, read what it asks for, and turn it on.
3. Its page is in the sidebar under **PLUGINS**. It reads all your travels the first time it runs.

Pictures you saved on the old page stay where they were, in the `constellations` folder beside Void Compass.

## What it does

**The sky.** You're at Sol. Around you is the Milky Way, brightest toward the galaxy's core, and on the sky each of
your constellations, in the direction its stars really lie from here (nudged apart where two would overlap). Drag to
look around, scroll to zoom, click a constellation to fly to it, and click one of its stars for the night behind it.
**WHOLE SKY** flies back out. **GUIDES** shows galactic latitude and longitude, and the landmarks: Sagittarius A*,
Colonia, Beagle Point, the rim and the poles. **TRACE** draws a constellation's lines again, in the order you flew them.
The sky turns slowly while you watch (never with reduced motion, and you can turn it off).

**Beside it**, the constellation you're looking at: its number, name, epithet (a pathfinder's, a gardener's, a
scholar's, a survivor's or a wanderer's), legend and lore, when it was drawn, how far it lies from Sol and over which
region, its hours, jumps, light years, first discoveries and credits, and its stars, brightest first. A star's Greek
letter is its rank: α is where you stayed longest, as astronomers name stars by brightness. A star's marks say what its
nights held: ◆ first discoveries, ✦ a rare world, ▣ a postcard, ⧗ a time capsule. **The night behind a star** lists
the sessions that made it, with their figures, their finds and the postcards you took. While the newest constellation
is growing, it shows **tonight so far**: where you've stayed longest this session, your next star unless you stay
somewhere longer.

**The almanac** along the top: how many constellations and stars, your pole star (the place you keep coming back to),
the brightest star and the farthest constellation. **Your constellations**, below, are every one you've made, by year.

**SAVE AS PICTURE** draws the constellation at 1600, 2560 or 3840 wide, as a plate from an old star atlas (parchment,
an engraved border, its stars in ink washed with their colours, Bayer's letters, and a cartouche with its legend, a
catalogue of its stars and a little map of where it lies) or as the night sky. A copy goes straight into its saved
folder (`plugins/your-constellation/saved/<your commander>/`), and one stays under **SAVED PICTURES**, where **COPY**
puts it on your clipboard and **SAVE A COPY** saves it again.

**As you fly**, when you finish a constellation, your companion names it on your next jump, in their own words.

**In Void Compass itself:**

- The stars of your newest constellation (or every constellation, or none) on the Galactic Atlas (its *From your
  plugins* layer) and the minimap.
- TALK: "my constellation", "tonight's star", "my constellations".
- A shortcut key, chosen on its card in Settings › Plugins: **Tonight's star, and your newest constellation**.
- Your stream chat's `!constellation`: your newest constellation. Off until you turn it on.

## Its settings

Stars in a constellation (5 to 12), how long a stay must be to become a star, whether stars come from the longest stay
each session or every stay, the shape (your own branching walk, or true to the map: the stars where they really are,
seen from above the galaxy), the lines' colour, star names and Greek letters, the legends' voice, the pictures' look,
size and cartouche, whether your companion names new constellations, which stars go on the Atlas, the sky's slow turn,
and `!constellation`. Each commander has their own.

## What it asks for, and why

| Permission | For |
|---|---|
| `journal` | Knowing when you arrive somewhere |
| `read` | Your travels, the Captain's Log, your postcards and time capsules (the Local API and the deck's pages), the galaxy's regions (`vc.galaxy.region`), your postcards' pictures (`vc.deck.picture`), your commander's name on a picture |
| `page` | Its page |
| `storage` | Your sky (`sky.json`), tonight's star, the regions it has looked up, and your saved pictures (for each commander) |
| `speak` | Your companion naming a constellation you've finished |
| `notify` | A notification when your companion can't say it, a line in the event feed, and its shortcut key's answer |
| `clipboard` | **COPY** on a saved picture (only when you press it) |
| `extend` | Its stars on the Galactic Atlas and the minimap, TALK, its shortcut key, `!constellation` |

It asks nothing of anyone outside Void Compass.

## How it's made

| File | |
|---|---|
| `plugin.json` | What it is, what it asks for, its page, settings, TALK, key and stream command |
| `main.js` | The background: reads your travels (`/exploration/route` and `/log`, a page at a time), works your sky out and keeps it in `sky.json`, names new constellations, marks the Atlas, answers TALK, the key and chat |
| `lib/constellation.js` | The sky itself, in plain JavaScript that `main.js`, the page and Node all load: stars from sessions, the branching walk and the map shape, names, legends, designations, the nights behind the stars, characters and lore, the almanac and tonight's star. It works numbers out the way Void Compass's Python did (rounding halves to even, compensated sums, zlib's CRC-32 for the seeds), so the same history draws the same sky |
| `lib/lines.js` | What each crewmate says when a constellation is finished, for `vc.say({watcher: [...], aster: [...], any: [...]})` |
| `lib/draw.js` | Drawing in 2D: the night sky (the gallery, the planetarium's constellations, a picture) and the star atlas plate |
| `lib/dome.js` | The planetarium, in Three.js (`/__void/three/three.module.min.js`): the Milky Way painted once, twinkling stars, the guides, the constellations as pictures on the sky, picking with a raycaster. Without WebGL the page draws the constellation alone instead |
| `index.html`, `sky.js`, `sky.css` | The page |

Change anything. A new name list, other legends, a different way to choose a session's star, a new picture style:
`lib/constellation.js` and `lib/draw.js` are where they'd go. Note that changing how stars are chosen or named changes
everyone's sky, so keep the old way as a setting if you share it.
