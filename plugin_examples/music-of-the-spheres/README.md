# Music of the Spheres

*Every star system has a song. Almost nobody has heard one.*

A Void Compass plugin. It plays the systems you scan as music made from their real orbits, and listens for the
harmonies in them: worlds whose orbits keep time with each other, as Jupiter's moons do.

## Installing it

1. Copy this `music-of-the-spheres` folder into the `plugins` folder beside Void Compass (Settings › Plugins › **OPEN
   FOLDER** opens it), or install it from its zip with **INSTALL FROM ZIP**.
2. In Settings › Plugins, press **LOOK AGAIN**, read what it asks for, and turn it on.
3. Its page is in the sidebar under **PLUGINS**, with three tabs. Scan a system's bodies (the FSS) and, when you've
   found them all, you hear its song.

## How a system sounds

| | |
|---|---|
| **The key** | The main star's. A hot blue star plays in a bright Lydian, a white star in a major key, a star like the Sun in a warm major pentatonic, an orange star in Dorian, a red dwarf in a dark minor pentatonic. A white dwarf rings in a whole-tone scale; a neutron star adds a pulsar's tick; a black hole is a rumble, felt more than heard. Giants play lower. |
| **The voices** | Each world is an instrument, by what it's made of: an icy body a bell, a rocky body a marimba, rocky ice a kalimba, metal a struck bar, a gas giant a warm pad (an octave down), an Earth-like, water or ammonia world a choir. Rings shimmer; biological signals add a few high pings; a terraformable world sounds its fifth. Other stars hold the chord. |
| **Its pitch** | How close it orbits: the nearest highest, the farthest lowest. Moons ring above their planet. |
| **Its rhythm** | Its orbit. Each world sounds once each time round, as it passes the top of its circle. Worlds round the same parent keep their real timing against each other (the slowest are hurried along so you hear them), so two in resonance play a rhythm that locks. With the journal's mean anomaly, they start where they really are. |

## What it does

| Tab | |
|---|---|
| **Orrery** | The system as it plays: each world going round at the pace of its music, flashing as it sounds, harmonies linked. Play it live (tempo, volume, keep time or let the orbits drift), quiet any world, play its signature, save a minute of it as a WAV (into its saved folder, `plugins/music-of-the-spheres/saved/<your commander>/`), keep it in your album. Listen to any system EDSM knows by name. Where you haven't scanned, EDSM fills in. |
| **Harmonies** | Every resonance you've found: two worlds in a whole-number ratio (2:1, 3:2, 4:3, 5:3, 3:1, 5:2, within 0.15%), chains of three or more (1:2:4 is a Laplace chain, the rarest), and spin-orbit resonances (a world that turns three times every two orbits, as Mercury does). Play each system's song, or open it in the orrery. |
| **Album** | The songs you've kept: every system where you found a harmony is kept for you, and you keep any other. Play one, save it as a WAV (into its saved folder), or tick several for a medley: the soundtrack of a trip. |

**As you fly**: when you've found all of a system's bodies, its signature plays: its star rises, each world sounds once,
nearest first, then those in harmony together (a setting plays it as you arrive, or only when you ask). When a
system's orbits turn out to be in harmony, a notification says so.

**In Void Compass itself** (settings turn each off):

- Systems where you found harmonies are marked on the Galactic Atlas (its *From your plugins* layer) and the minimap, and
  show on Jump Info as you jump back to them.
- Worlds in harmony are marked on the Survey overlay and the System Map ("♪ 2:1 with 3").
- A panel at the foot of Explore: the system's key and what you've scanned, and a button that plays its song.
- TALK: "play this system's song", "stop the song", "what does this system sound like", "any harmonies here",
  "keep this song".
- Shortcut keys, chosen on its card in Settings › Plugins: **Play this system's song** and **Stop the song**.
- Your stream chat's `!song` plays the system's song for your viewers and says what it is. Off until you turn it on.

## What it asks for, and why

| Permission | For |
|---|---|
| `journal` | Your scans, signals and FSS, and where you jump |
| `read` | Where you are, and the bodies of systems you haven't scanned (EDSM, through Void Compass's own lookup) |
| `page` | Its three tabs |
| `storage` | The system you're in, your harmonies and your album (for each commander); the album's systems as files of its own |
| `notify` | Its songs (sound it makes itself), and the harmony notifications |
| `extend` | Its notes on the Atlas, the minimap, Jump Info, the Survey overlay and the System Map; its panel; TALK; its keys; `!song` |

It sends nothing anywhere. The music is made on your PC, sample by sample.

## The files

| File | |
|---|---|
| `lib/spheres.js` | The system as music: bodies from the journal or EDSM in one shape, the key, the voices and their timing, the signature, and the harmonies. Start here. |
| `lib/synth.js` | The synthesiser: each instrument worked out sample by sample, in plain JavaScript (main.js runs in a Worker, where there's no Web Audio), a little reverb, and WAV files |
| `lib/player.js` | Playing in a page: a score live with Web Audio, a rendered piece, and saving one |
| `main.js` | Runs in the background while the plugin is on: follows your scans, plays songs (`vc.sound.play` with the WAV it made), listens for harmonies, keeps the album, answers TALK, its keys and `!song` |
| `orrery.*`, `harmonies.*`, `album.*` | One page per tab |
| `panel.*` | The panel on Explore |
| `music.css` | The pages' look, on top of Void Compass's own (`/__void/vc.css`) |

### Changing it

- How a world sounds: `INSTRUMENT` (what plays it) in `lib/spheres.js`, and the instruments in `lib/synth.js`.
- The keys: `KEYS` in `lib/spheres.js`, a scale and a root for each kind of star.
- What counts as a harmony: `RATIOS` and `TOLERANCE` in `lib/spheres.js`.
- PLUGINS.md beside Void Compass is the guide to the SDK (`vc`).
