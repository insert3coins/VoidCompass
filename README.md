# Void Compass

**Current version: 6.0.3**

Void Compass is a companion app for *Elite Dangerous*. It reads the journal and status files the game already writes, and turns them into a command deck on your desktop and a set of overlays in your cockpit. Everything runs and stays on your own PC: there's no account and no cloud service.

[Download a release](https://github.com/insert3coins/VoidCompass/releases) · [Report a problem](https://github.com/insert3coins/VoidCompass/issues/new/choose)

You don't fly alone. **The Watcher**, **Aster**, **Axiom**, **Meridian** and **Lyra** are aboard from the start, with one more to meet on your travels, and you choose who's on watch. Each has a face, a voice and a story of their own. [Meet the crew](docs/CREW_COMPANIONS.md).

## What's in it

The command deck has a tab for each part of the game:

- **Dashboard**: the ship's bridge. A compact flight header shows where you are and the route ahead, with full ship and service readings under **FLIGHT DETAILS**. Below it: the system you're in, your route and the ship across the top; cards for exploring, mining, trading, fighting, on foot or docked, and your crew and their orders, each when it has something to report; your session, priorities and the region's Codex; and the live feed.
- **Explore & Survey**: seven tabs.
  - Overview: the system you're in as a hologram, with where to go next, what it could pay and what's left to scan. Under it, Nearby (every known system round you, with who's been there, its main star and notable worlds) beside this system's body table, with the route ahead.
  - System: every body in one sortable table, yours laid over Spansh's: class, distance, gravity, biology and geology, rings, firsts and records, value now and fully mapped, the order to scan them in, and potential green gas giants.
  - Search: systems, bodies and stations, from your own journals or Spansh.
  - Firsts: unsold data and what you'd leave behind, your records and a firsts watch.
  - Checklist: the Codex's organics for the region you're in, colour by colour.
  - System Map and Archive (with the Journal Log, every event as a readable line).
- **System Map** (a tab of Explore & Survey): a live Three.js view of your current system, with detailed planets, stars, atmospheres and rings. Spansh supplies known architecture while your journal scans take priority. Open a body from the Survey list, move between overview and true scale, and follow orbital time and starlight without losing your camera when new scans arrive. It marks where you are, your target, stations, settlements, fleet carriers, ring hotspots and your saved places; gives the distance and supercruise time to any body, its coming eclipses, day and night on locked worlds and a sky view from the surface; and has a survey layer with filters and a Quality setting. Public records remain separate from your discoveries; surface patterns are illustrative.
- **Galactic Atlas**: an offline map of the galaxy's regions and everywhere you've been. Its **Flight Recorder** plays any past session back on the map, jump by jump, with your discoveries, sales and postcards where they happened and the music you were listening to.
- **Route**: Spansh's neutron, exact, road to riches, exobiology, Earth-like, ammonia, terraformable and tourist routes, followed as you jump, with fuel warnings and pace. A plotted route becomes your waypoint route, so the Nav HUD, the Galaxy Minimap and the Atlas follow it; Expeditions plots on the same plotter. The nearest place to dock is on it too, and a route plotted in Elite's galaxy map is listed there stop by stop when you haven't plotted one on the page. Trade along the way finds what's worth buying at one stop and selling at a later one, for your hold.
- **Planetary Operations**: everything on a planet's surface, in three tabs.
  - On the ground: the world you're on, or the best one here to land on, as a hologram with what's there and what it's worth. Under it, a compass to any coordinates (or back to your ship), a field map of your trail, samples and markers, the planet itself and every other world here you can land on.
  - Exobiology: what lives on the planet you're on, or on any world here you pick, what's worth sampling and what's new to the Codex, and how far to move before your next sample.
  - Sites: your saved surface sites, ready to send to the compass.
- **Mining Command**: asteroid and Rhino mining, in four tabs.
  - Live run: the rock you just prospected and whether it beats your minimum, your rate and how long until the hold is full; or, in the Rhino, your rigs, both holds, fuel and what the ground tends to hold.
  - Find: rings by mineral, and planets with the right ground for the Rhino.
  - Sell: what your haul is worth and who pays most for it.
  - Record: all your mining from your journals, month by month.
- **Rhino Mining**: surface mining in the Rhino, round one wide map of the ground you're on.
  - Map: your rigs as they fill, each with its countdown and its button, your deposits, the survey and the rig plan, and what to do next.
  - Sites and Deposits: every mining location you've worked, with its own ground and its runs, and every deposit you've marked, with when a worked-out one is worth another look.
  - Where to land: this system's worlds by what's likely in their ground.
- **Commander Record**: your ranks, history and achievements. The CMDR tabs add your money and ranks, every ship and stored module, missions soonest first, sessions, and earnings by kind and month; History (on Explore & Survey) has a row per session, trips from sale to sale, your top 25 finds, exports and your EDSM flight log.
- **Carrier Command**: your own carrier and your squadron's, with the countdown to her next jump, what's in her hold, and a route that says whether she has the tritium to finish it. Her jumps can go to your Discord by themselves, as pictures in your theme.
- **Colonisation**: your construction projects, shared with your team through [Raven Colonial](https://ravencolonial.com).
  - Track what each site still needs and what your ship and carriers hold, and find where to buy it.
  - Plan a whole system's sites with Raven Colonial's own economy and score model.
- **BGS**: the Background Simulation.
  - Every faction in every system you visit: influence, states, conflicts, and how they change between ticks.
  - Track the factions you care about and get warned when they're in trouble.
  - Look up any system by name, and see the work you've done for each faction, per tick, with a report ready to paste into Discord.
- **Trading**: every trade you've made, with your profit per day, per hour and per route, plus trade routes, loop routes, where to sell what's in your hold, where to buy or sell any commodity, and station markets from [Spansh](https://spansh.co.uk).
- **Powerplay**: your pledge, rank, merits and the current cycle, system by system.
- **Void Wrapped**: your year in Elite as a film across the Galactic Atlas, chapter by chapter at the real places of your year, told aloud by your crew, with music composed from the year or your own, and the Watcher's verdict; then an atlas of the year a day at a time. Save it as a film, or its poster. A plugin since 5.8.7: a new install has it in its plugins folder, off, with Your Constellation, Real Sky, Music of the Spheres, the Flight Notebook and the Pilot's Handbook (Settings › Plugins turns each on).
- **Keepsakes**: postcards from your screenshots, time capsules (notes you leave in a system, handed back when you return) and On this day.
- **Discovery Cards**: everything you find as a card in a binder of eight sets (stars, worlds, rings, life, phenomena, landmarks, the ships you fly and the galaxy's regions), rarer the rarer it is in the galaxy, holo only for your own first discoveries, and filled from your journals on day one. Life and phenomena can wear Canonn's Codex pictures, and any card but a ship or a region your own screenshot from where you found it. Turn a card over for its codex entry, its facts and your record with it; find the nearest card you're missing through Spansh, save a card as a picture, or give one to another commander as a gift code.
- **Pocket Deck**: one big screen for what you're doing, in a window on your second monitor, or on a tablet, phone or another computer on your home network: just open its address, with no code to type. On foot, in the Rhino, mining asteroids, in flight and surveying a system it shows live readings, a hologram and what to do next, with your companion in the corner. Its buttons press Elite's keys for you, from your PC or your tablet. Which buttons, their keys and where they work are in Settings › Helm › POCKET DECK.
- **Music**: a player for your own music files, with an overlay you can show in game.
- **Games**: thirteen arcade cabinets in Elite's world to play in the deck, from Docking Computer to Trumble Trouble.
- **The Watcher**: an eye that watches your journal and thinks out loud beside it, about what you're doing, where you've been and its own long story. It remembers you between sessions and, once you know each other, asks whether it may use your name. Its thoughts and story come from written lines, spoken by its optional Piper voice. The TALK tab takes typed or spoken commands and answers questions from your ship's systems. Whisper hears push-to-talk speech on this PC; the uplink can look up commodity prices through Spansh.

Any page except the Dashboard can pop out into a window of its own for a second monitor (**⧉ POP OUT** beside its title), without the main deck's header or status bars.

Everything else is quiet on purpose: it shows up on the deck, in notifications and on the overlays.

The Watcher can also work Elite's controls when you ask: open or close maps and cockpit panels, navigate their menus, set pips, target ships, issue fighter orders and use on-foot equipment. **Settings › Voice** lists the commands and any keyboard bindings they need. Docking requests, Nomad deployment, launch and wingman assistance can run several actions in sequence; expand **Edit sequence** there to adjust their steps and timing. See the [voice command reference](docs/VOICE_COMMANDS.md) for phrases, sequences and panel-tab behaviour.

## Cockpit overlays

Overlays sit on top of the game. Each one can be switched on and off, moved and themed on its own:

Navigation HUD, Survey, Jump Info, Deep Space Contact Scope, Expedition, Construction Needs, Trade Route, Cargo Manifest, Fleet/Squadron Carrier, Prospector Analysis, Rig Tracker, Rhino Map, Planet Materials, Planet Waypoint Navigation, Powerplay Operations, Station Information, Gravity Warning, Cockpit Notifications, Achievements, your companion, Crew Orders, Galaxy Minimap, Postcards, Galnet Ticker, Stream Chat and Music Player.

The **Rig Tracker** is for Rhino mining: press a hotkey as you deploy each mining rig and it points the way back to every one, with how far and how long it's been down, and how full your holds are. The **Rhino Map** is the ground round you as a hologram: your rigs as they fill, with how long each has left, your ship, the deposits you've marked, your survey and your rig plan, and a line that says what to do next. It closes in or draws back to fit what you're doing.

The **Navigation HUD** shows the one thing you're doing: your ship, suit or Rhino as a hologram in the scene you're in, the number that matters now, and a line that says what to do. It changes by itself between your route, a jump, landing, docking, walking, driving, mining, fighting, your carrier, building, trading, expeditions and Powerplay. Take samples and it maps them, on foot and on the way to the next one in the Nomad, an SRV or your ship. It comes Slim, Standard or Tall (with lists, standing in for other overlays if you like), and its hologram can be Full, Still or Off. If 3D graphics don't work on a PC, its words are all still there.

The **Survey** overlay comes up beside it when you start scanning a system, and goes as you leave: the world to go to next as a hologram with the life on it, what that could pay and what to do about it, then a list of every world worth the trip with every species, colour and Codex flag. At a world it says what's left to sample there and where to go after. Switch it off and surveys come up on the Navigation HUD instead.

Jump Info, Deep Space Contacts, Expedition, Construction Needs, Trade Route, Cargo, the carrier, Prospector, Rig Tracker, Planet Materials, Planet Waypoint, Powerplay, Station Information and Gravity Warning are drawn the same way, each with a size of its own: Slim, Compact, Standard or Tall. Have one in its own window, or switch it off and the Navigation HUD shows it when it matters. Notifications and achievements come with a small hologram of what they're about.

A picture of the galaxy is up the moment you double-click, then the boot screen: the galaxy round where you last were, your companion in the middle with the startup's progress round them, one line saying what's happening, and cards for who's flying, the journal catching up and what's starting.

**Overlay Studio** lays them out on your actual monitors. It also has their opacity, a frame-rate cap and per-overlay options. Overlays can hide themselves while the galaxy or system map is open, or in the game's menus, and come and go together. The switches along the top of the deck turn any of them on or off quickly. OBS can capture each overlay as its own window.

The shared host pushes changed models to visible and hidden overlay pages. Each model travels with its revision; ordinary readings can catch up to the latest state while notification and companion event changes retain their order. Height and shape reports identify the page generation and layout they measured, protecting newer layouts from delayed replies and preserving text and monitor scaling.

## Plugins

Plugins add to Void Compass: their own pages, overlays, settings and lines for your crew, made by other commanders or by you, in JavaScript. Each runs sandboxed and does only what it asks for; **Settings › Plugins** shows what that is before you turn one on, and what it did afterwards.

- **Six come with a new install**, in the `plugins` folder beside Void Compass, switched off: Void Wrapped, Your Constellation, Real Sky, Music of the Spheres, the Flight Notebook and the **Pilot's Handbook** (the Elite Dangerous Field Manual's 372 guides, opening at what you're doing in the game).
- **More examples** come with Void Compass: **Settings › Plugins** lists them under **EXAMPLES**, and **INSTALL** puts one in your `plugins` folder to turn on.
- **Making one**: [PLUGINS.md](plugins.md) is the guide, from a first page to a companion of your own.
- **Finding and sharing them**: plugins are shared on GitHub with the topic [`voidcompass-plugin`](https://github.com/topics/voidcompass-plugin). **INSTALL FROM ZIP** in Settings › Plugins installs one from its zip. Read what a plugin asks for before you turn it on.

## Commanders and your data

Each commander gets their own profile: history, settings, theme, layouts and the rest. The app picks up who you're flying from the journal. It knows you by your Frontier ID, so renaming your commander in game doesn't lose anything.

Your data lives in the app's folder on your PC. On first run, Void Compass reads all your old journals, so your history starts as far back as they go.

Each time it closes, Void Compass backs up everything it keeps for you (every commander, your crew and all they remember, your settings and plugins) into the `backups` folder beside it, and keeps the last ten. **Settings › Diagnostics & recovery** lists them, and RESTORE puts one back the next time it starts.

Some features talk to community services, and you can switch any of them off in **Settings › Integrations**:

- **EDSM**: uploading your journal (optional), plus system information and faction history for the BGS tab.
- **EDDN**: sharing the markets you visit.
- **Raven Colonial**: colonisation projects. Only used once you've added your own API key.
- **EDCD tick service**: when the BGS tick happened.
- **Spansh**: only when you ask for a search, including trade routes, prices, rings and planets for mining.
- **Inara**: keeping your Inara profile up to date. Only used once you've added your own API key and switched it on.
- **Discord**: your carrier's jumps and updates, if you add a webhook.

Your own tools can work with Void Compass too. Its **Local API** (off until you switch it on in Settings › Integrations) lets scripts, Stream Deck buttons, stream widgets and bots read your commander, journal, overlays and command deck (your mining record, rigs, routes and more), and drive them: overlays, waypoints, rig keys, the Watcher's thoughts and voice, the theme and the music. It's plain HTTP and JSON on your own PC; see [api.md](api.md).

## Installing

Grab the latest zip from the [releases page](https://github.com/insert3coins/VoidCompass/releases), unzip it wherever you like, and run `VoidCompass.exe`. That's it: no installer, and you don't need Python. Keep the `_internal` folder beside `VoidCompass.exe`: it's the app's own files. It's for Windows x64, and it needs Microsoft Edge WebView2, which most Windows 10 and 11 PCs already have.

The first time you run it, a short setup asks where your journals are. It usually finds them by itself, and shows your commander, ship and last system so you know it's reading the right folder. The usual place is:

```text
C:\Users\<You>\Saved Games\Frontier Developments\Elite Dangerous
```

You can change it later in **Settings**.

To update, use the update the app offers (or **Settings › Updates**): it keeps everything. You can also unzip a new version over your old folder. Unzip it into a new folder instead, and the first-time setup finds the folder you used before and offers to bring everything over.

## Running from source

You don't need to do this to use Void Compass; the releases above are all most commanders need. If you'd like to run or change the code yourself:

```powershell
git clone https://github.com/insert3coins/VoidCompass.git
cd VoidCompass
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip install -e .
python VoidCompass.py
```

The code lives in `src/voidcompass`, grouped by area: `core`, `dashboard`, `overlays`, `exploration`, `engineering`, `mining`, `powerplay`, `colonisation`, `bgs` and `services`. The deck and overlay pages are in `web` and reference data in `data`.

To diagnose the Watcher renderer, close the app and set `"watcher_renderer_logging": true` in the root `config.json` beside the executable (or in the source run's folder). On the next launch, `logs/watcher_renderer.log` records whether the boot eye uses Three.js or the canvas fallback. It also records the dashboard Watcher and Heartbeat overlay once each when they have drawn. A fallback report says whether the Three.js module failed to load or the renderer could not start. Set it back to `false` to turn this diagnostic off; the setting is off by default.

## Contributing

Bug reports, journal snippets that show a problem, and focused fixes are all welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first.

Before you share a log or journal excerpt, take out your commander name, Frontier ID, API keys and webhooks.

## License

Void Compass is free software under the [GNU General Public License v3.0](LICENSE). It builds on work from ED Outrider, SrvSurvey, Raven Colonial, BGS-Tally and others. The credits are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Disclaimer

Void Compass is a community project, not affiliated with or endorsed by Frontier Developments. *Elite Dangerous* and its marks belong to their owners.
