# Real Sky

*Look up: some of these stars are real.*

A Void Compass plugin. Every system you visit has a place in Earth's night sky. Real Sky shows it: the constellation
it's in, how bright it would shine from Earth, and what you'd need to see it. Arrive at a real star and it tells you
about it; where NASA has confirmed planets, it sets them beside the game's. You can collect all 88 constellations, see
your whole journey drawn across Earth's sky, and find the real planet systems near you.

## Installing it

1. Copy this `real-sky` folder into the `plugins` folder beside Void Compass (Settings › Plugins › **OPEN FOLDER** opens
   it), or install it from its zip with **INSTALL FROM ZIP**.
2. In Settings › Plugins, press **LOOK AGAIN**, read what it asks for, and turn it on.
3. Its page is in the sidebar under **PLUGINS**, with four tabs. It catches up with your travels the first time it runs.

## What it does

| Tab | |
|---|---|
| **Here** | Where you are, as Earth sees it: the constellation, its place in the sky, how bright it would be and what it would take to see it (the naked eye, binoculars, a backyard telescope of a given size, a big observatory, Hubble, JWST, or nothing yet built), the month it's best seen and where on Earth it rises. At a real star: its names and catalogue numbers, its type and colour, the distance Hipparcos measured beside the game's, and a story for the famous ones. **MORE FROM SIMBAD** asks the astronomers' database for its newest measures and every name it goes by. Where NASA has confirmed planets, they're listed, and the game's planets are set beside them (**THE GAME'S PLANETS** asks EDSM). Look up any system, or any real star by name or number, even one you haven't been to. A chart shows its patch of Earth's sky. |
| **Sky** | Earth's night sky, the real one: 9,000 stars in their own colours, the 88 constellations, the Milky Way. On it, every system you've visited, in the direction Earth sees it; the stars with confirmed planets; the galaxy's landmarks; and you. Drag to move it, the wheel to zoom, hover for names. |
| **Real planets** | Every planet NASA has confirmed within 3,260 light years of Sol (about 5,300, around 3,900 stars), by distance from you or from Sol, with filters for temperate and Earth-sized planets. **FIND IN THE GAME** tries each of a star's catalogue names on the galaxy, and checks the answer is where the star is. |
| **Collection** | The 88 constellations. One is yours once you've been to a system that lies in it, as Earth sees it. **FIND ONE** works out the nearest place in that direction from you and asks EDSM for a system there. And the real stars you've visited, brightest first. |

**As you fly**, it tells you when you arrive at a real star (with its story) or collect a constellation (a chime if you
like). It also tells you when a planet you scan turns out to be a real one: its year matches one NASA confirmed
around the same star. Settings turn each of these off.

**In Void Compass itself** (settings turn each off):

- Real stars along your plotted route show on Jump Info as you jump to them, and on Explore when you're there.
- A real planet you've scanned shows by name on the Survey overlay and the System Map.
- The 150 real planet systems nearest you are marked on the Galactic Atlas (its *From your plugins* layer) and the minimap.
- At a real planet system, the Mission Directive asks you to scan its planets.
- A panel at the foot of Explore: the system you're in, from Earth.
- TALK: "where are we in Earth's sky", "is this a real star", "what constellation is this", "nearest real planet",
  "how many constellations".
- Shortcut keys, chosen on its card in Settings › Plugins: **Where is this in Earth's sky?** and **The nearest real planet system**.
- Your stream chat's `!sky`: where your star is in Earth's sky. Off until you turn it on.

## Something it found

The game placed its real stars by running their positions (J2000) through the B1950 galactic conversion. Undone with
today's conversion, they come out up to a degree from where astronomers put them. Undone with the B1950 one, they land
within the game's own rounding: Polaris 0.003°, Betelgeuse 0.002°. Sagittarius A* is the exception: the game put it at
its true place. `lib/sky.js` holds both.

## What it asks for, and why

| Permission | For |
|---|---|
| `journal` | Following where you go, the star class of where you're jumping, and your scans |
| `read` | Where you are, your plotted route, the systems you've visited (the Local API), and the galaxy lookups (`vc.galaxy`: EDSM's bodies, Spansh's positions) |
| `page` | Its four tabs |
| `storage` | Where you are, your constellations and the real stars you've visited (for each commander) |
| `notify` | The arrival notifications, and the chime |
| `clipboard` | The COPY buttons (only when you press one) |
| `extend` | Its notes on Jump Info, Explore, the Survey overlay, the System Map, the Galactic Atlas and the minimap; its cue; its panel; TALK; its shortcut keys; `!sky` |
| `net:cds.unistra.fr`, `net:vizier.cfa.harvard.edu` | **MORE FROM SIMBAD** (CDS's Sesame name resolver, and its Harvard mirror): only when you press it |
| `net:www.edsm.net` | **FIND ONE**: systems near a point (EDSM's sphere search), only when you press it |

## Where its facts come from

| File | |
|---|---|
| `data/hipparcos.csv` | The Hipparcos Catalogue (ESA, 1997): 118,000 stars, their positions, magnitudes, colours, parallaxes and types |
| `data/bright-stars.json` | The Yale Bright Star Catalogue, 5th edition (Hoffleit and Warren, 1991): the 9,100 stars you can see, with their Bayer and Flamsteed names |
| `data/constellations.json` | The constellations' boundaries as the IAU set them in 1930: which constellation a place is in (Roman, 1987) and their borders for drawing (Davenport's ordered boundaries) |
| `data/exoplanets.json` | The NASA Exoplanet Archive's confirmed planets within 1,000 parsecs, as of the date it records |
| `data/names.json` | Traditional names of 106 stars, and a line about some of them |

All of it is read on your PC. Nothing is sent anywhere except the two lookups above, when you ask.

## The files

| File | |
|---|---|
| `lib/sky.js` | The astronomy: the game's coordinates into Earth's sky, the constellations, magnitudes and dust, what it takes to see a star, the month and the latitudes, the charts' projection. Start here. |
| `lib/catalog.js` | The catalogues: which real star a system is (by its name, or by its place and a distance its parallax allows), its planets, and the sentences everyone says about it |
| `lib/chart.js` | Drawing Earth's sky on a canvas |
| `lib/ui.js` | What the pages share |
| `main.js` | Runs in the background while the plugin is on: follows where you are, keeps it for the pages and the panel, collects constellations, notes real stars where Void Compass shows places, answers TALK, its keys and `!sky` |
| `here.*`, `sky.*`, `worlds.*`, `collection.*` | One page per tab |
| `panel.*` | The panel on Explore |
| `realsky.css` | The pages' look, on top of Void Compass's own (`/__void/vc.css`) |
| `sounds/collect.wav` | The chime |

### Changing it

- What it says: `sentence()` and `describe()` in `lib/catalog.js`, and the TALK answers in `main.js`.
- How bright a star looks: `verdict()` (what it takes to see it) and `dust()` (an estimate) in `lib/sky.js`.
- The stars it has a story for: `data/names.json`, keyed by Hipparcos number.
- PLUGINS.md beside Void Compass is the guide to the SDK (`vc`).
