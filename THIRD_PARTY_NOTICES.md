# Third-Party Notices


## Elite Dangerous Character Portraits

`assets/images/people/powerplay` includes official, non-fanmade Elite Dangerous
Powerplay character artwork. Nine portraits were sourced from
[Venefilyn/EDAssets](https://github.com/Venefilyn/EDAssets), pinned at commit
`5a9b2f82796fc65abace9439aea000155f1e6eb3`. The current Powerplay 2.0
portraits missing from that collection (Jerome Archer, Nakato Kaine and Yuri
Grom) were sourced from the Elite Dangerous Wiki's Frontier artwork archive.

The EDAssets repository is MIT-licensed.
The character designs and original game artwork remain the property of
Frontier Developments plc and are used here by an unofficial fan project.

## three.js

The offline HTML Galactic Atlas bundles three.js 0.185.1 from
[three.js](https://threejs.org/). It provides the local WebGL 2 renderer; Void
Compass does not load the library from a CDN. The same copy draws the crew's 3D
displays, and plugins may use it (Void Compass serves it to them).

MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## EliteDangerousRegionMap

The 42 Codex region boundaries used to name a position's region, and drawn by
the Galactic Atlas, come from `RegionMapData.json` in Ben Peddell's
[EliteDangerousRegionMap](https://github.com/klightspeed/EliteDangerousRegionMap)
at commit 6c1191a58e1e593966f44f16235ab39d1ad24d84, stored compressed but
otherwise unchanged. The Void Wrapped example plugin draws its galaxy from the
same map (`plugin_examples/void-wrapped/data`: each region's glow, softened, and
where each region lies).

MIT License

Copyright (c) 2020 Ben Peddell

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Tcl/Tk (the splash on start-up)

The picture a double-click puts up while Void Compass starts (6.0.1) is shown by PyInstaller's bootloader with Tcl/Tk
8.6, which is bundled for it in the `_internal` folder. Tcl/Tk is copyright the Regents of the University of
California, Sun Microsystems, Inc., Scriptics Corporation, ActiveState Corporation and other parties, and is
distributed under the Tcl/Tk license, a BSD-style licence; its full terms ship beside it, in
`_internal/_tk_data/license.terms`. The picture itself is our own, the galaxy as Void Compass's maps draw it.

## pywebview

The Windows HTML command deck and cockpit overlay suite use [pywebview](https://pywebview.flowrl.com/)
to host their bundled, offline HTML/CSS/JavaScript UI in the installed Microsoft
Edge WebView2 runtime. No remote page or CDN is loaded by the overlays.

BSD 3-Clause License

Copyright (c) 2014-2017, Roman Sirokov
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the copyright holder nor the names of its contributors
  may be used to endorse or promote products derived from this software without
  specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## mutagen

The music player reads each track's tags (title, artist, album, length) and its
embedded album art with [mutagen](https://github.com/quodlibet/mutagen). Tags
are only read; your music files are never changed or copied.

mutagen is distributed under the GNU General Public License, version 2 or (at
your option) any later version, which is compatible with Void Compass's own
GNU General Public License version 3.

Copyright (C) 2005-2024 Joe Wreschnig, Michael Urman, Lukáš Lalinský,
Christoph Reiter, Ben Ockmore and contributors.


## SrvSurvey colonisation data and design

The v5.5.2 Colonisation tab follows the colonisation features of
[SrvSurvey](https://github.com/njthomson/SrvSurvey) by njthomson,
released under the GNU General Public License v3.0, the same
licence as VoidCompass. `data/colonisation/build_costs.json` (the build types
and the cargo each takes) and `data/colonisation/commodities.json` (commodity
names and market categories) are generated from SrvSurvey's
`colonization-costs2.json` and commodity resources by
`tools/vendor_colonisation_data.py`. VoidCompass's colonisation code is its own
Python and HTML implementation of the same features, including the
[Raven Colonial](https://ravencolonial.com) API client.

## Raven Colonial website: system planner model and site data

The v5.5.2.1 system planner follows
[RavenColonialWeb](https://github.com/njthomson/RavenColonialWeb) by njthomson,
the Raven Colonial website, released under the GNU General Public License
v3.0. `src/voidcompass/colonisation/planner.py` is a Python port of its
`system-model2.ts` and `economy-model2.ts` (tier points, economies, links,
system effects, score and unlocks), checked against the website's own results
by `tests/test_colonisation_planner.py`. `data/colonisation/site_types.json`
(site types, pads, unlocks and prerequisites, from `site-data.ts` and
`system-model2.ts`) and `data/colonisation/haul_costs.json` (from
`haul-costs.json`) are generated by `tools/vendor_colonisation_data.py`.

Copyright © SrvSurvey contributors. Licence: <https://www.gnu.org/licenses/gpl-3.0.html>

## Fonts for the skin themes

`web/assets/fonts` bundles the typefaces the skin themes use: Antonio, Barlow
Condensed, Cinzel, Cormorant Garamond, Exo 2, Inter, Marcellus, Metal Mania,
Michroma, Orbitron, Oxanium, Rajdhani, Russo One, Saira Semi Condensed and
Share Tech Mono. Each is licensed under the SIL Open Font License 1.1, and its
licence (with its copyright holders) is beside it as `OFL-<Name>.txt`.

## Elite Dangerous: game data and ship art

The game data behind the Materials page and the ship builder (materials, blueprints, engineers, ships and modules)
is the intellectual property of Frontier Developments plc and is used under Frontier's terms, as by the other Elite
Dangerous community tools. The ship illustrations and schematics (and the ships' portraits the deck shows)
represent ships of Elite Dangerous and are the property of Frontier Developments plc, used under Frontier's
[media-usage rules](https://forums.frontier.co.uk/threads/elite-dangerous-media-usage-rules.510879/):

    VoidCompass was created using assets and imagery from Elite Dangerous, with the permission of Frontier
    Developments plc, for non-commercial purposes. It is not endorsed by nor reflects the views or opinions of
    Frontier Developments and no employee of Frontier Developments was involved in the making of it.

## Discovery Cards: Codex pictures (Canonn Research)

The real pictures on the Discovery Cards' life and phenomena cards come from [Canonn Research](https://canonn.science)'s
Codex reference: screenshots from Elite Dangerous sent in by the commanders who took them, each credited by name on
the card that shows it ("Photo: CMDR ..."). A picture is fetched when a card shows it and kept, shrunk, in Void
Compass's cache folder; none ship with Void Compass. The pictures are their commanders' and Canonn's, and show
Elite Dangerous, the property of Frontier Developments plc, used under Frontier's media-usage rules (above).

## BGS-Tally: how BGS work is counted

The v5.5.2.4 BGS tab counts the work you do for factions the way
[BGS-Tally](https://github.com/aussig/BGS-Tally) by aussig does, released under
the MIT licence: mission influence from FactionEffects, election and war
missions with no influence counted as +1, trade profit against the average
price paid, bounties at fleet carriers halved, a conflict zone counted once on
its first combat bond, ground conflict zone size from the bond's value
(5,000 and 38,000 credits), and its Discord report layout. VoidCompass's BGS
code (`src/voidcompass/bgs`) is its own implementation of these rules.

### Data looked up as you play

Systems, bodies, stations and routes come from [Spansh](https://spansh.co.uk), with [EDSM](https://www.edsm.net) for
your own flight log when you ask for it. Known Guardian sites and reported geology come from Canonn's services when a
body's panel opens; nothing is stored or sent about you. Each source's data stays under its own terms.

## Where life can grow: EDEXO, by way of Starling

The conditions each species of life needs (`data/bio_rules.json`: planet types, atmospheres, temperatures, gravity and
the rest) are Starling's reduced copy of the species data of [EDEXO](https://github.com/bahuckel/EDEXO) by bahuckel,
licensed [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/), and are shared under that licence, for
non-commercial use. [Starling](https://github.com/Daddyg88/Starling), by Daddyg88, reduced it to the fields it uses and
tuned it on real players' journals (November 2026: 1,042 species found, all of them fitting); Void Compass uses it with
his permission. Some species' prices also follow what Starling's testers were really paid.

## Material sites and High Grade Emission states (the Materials page)

The Materials page's raw material sites and its table of which faction states and allegiances give each High Grade
Emission material (`src/voidcompass/engineering/material_sites.py`, 5.8.7) are community knowledge, gathered by
commanders and shared on [Inara](https://inara.cz) and elsewhere:

- "Raw Materials Gathering" by Spacejock's Spares (Inara squadron document): the crystal shard sites at HIP 36601,
  Outotz GZ-M c21-0 and Outotz JI-J d9-4, with their surface coordinates.
- "Raw mat' coordinates" by CMDR Torumon (Inara logbook, December 2022): spots on the crystal shard bodies at HIP 36601
  and Outotz LS-K d8-3 and on the HR 3230 brain tree moon, and the way in to the first ruthenium spot.
- The raw materials database (version 2026-08.2) of
  [ED Engineering Companion](https://github.com/CMDRForcer/ED-Engineering-Companion) by CMDRForcer, released under
  the GNU GPL v3: spots on the crystal shard and HR 3230 bodies, the brain tree sites at 35 G. Carinae,
  Synuefe AA-P c22-7 and Synuefe SE-V b49-4, and the Orrere crash site.
- "Crystalline Shards" by ED Blackbox ([edblackbox.com](https://edblackbox.com), July 2026): a spot on each of the
  HIP 36601 crystal shard bodies, and that relogging doesn't bring shards or brain tree pods back.
- "Material Gathering" by CMDR Fyrefly (Inara logbook, December 2022): the Koli Discii crash site, the brain tree
  sites, the HIP 36601, Outotz LS-K d8-3 and LHS 417 sites, and the High Grade Emission states.
- "Farming Engineering Materials, a Compiled Guide" by CMDR Billy Butcher (Inara logbook, October 2021): the same
  sites, and the High Grade Emission states.
- A community spreadsheet of High Grade Emission materials by faction state and allegiance (Google Sheets).

The systems' positions come from [EDSM](https://www.edsm.net). The search for nearby systems asks
[Spansh](https://spansh.co.uk) for factions' current states.

## Real Sky (an example plugin): star catalogues, constellations and planets

`plugin_examples/real-sky/data` is built from these catalogues, as published by the CDS (Strasbourg) through VizieR and by
the NASA Exoplanet Archive:

- **The Hipparcos Catalogue** (ESA, 1997; VizieR I/239): positions, magnitudes, colours, parallaxes and spectral types.
- **The Yale Bright Star Catalogue, 5th revised edition** (Hoffleit and Warren, 1991; VizieR V/50).
- **Identification of a Constellation From Position** (Roman, 1987, PASP 99, 695; VizieR VI/42), and the constellation
  boundaries of Davenport, with Bill J. Gray's ordered boundaries (VizieR VI/49), after the IAU's boundaries (Delporte, 1930).
- **The NASA Exoplanet Archive**: confirmed planets (the Planetary Systems Composite Parameters table). This research has
  made use of the NASA Exoplanet Archive, which is operated by the California Institute of Technology, under contract
  with the National Aeronautics and Space Administration under the Exoplanet Exploration Program.

When you ask, the plugin also looks a star up in **SIMBAD** through CDS's Sesame name resolver: this research has made use
of the SIMBAD database, operated at CDS, Strasbourg, France. Its **FIND ONE** asks [EDSM](https://www.edsm.net) for systems
near a point.

## Piper voices for Parallax and Rivet

Downloaded on request from [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) (tag `v1.0.0`), not bundled.
Their model cards, sources and hashes are kept in `models/parallax` and `models/rivet`.

- **Parallax:** the voice of **Jenny (Dioco)**, `en_GB-jenny_dioco-medium`, trained on the
  [Jenny TTS dataset](https://github.com/dioco-group/jenny-tts-dataset). Its licence permits commercial use and requires the
  voice to be credited as "Jenny (Dioco)" in software that generates audio from it.
- **Rivet:** `en_GB-northern_english_male-medium`, trained on [OpenSLR 83](http://www.openslr.org/83/) (Crowdsourced
  high-quality UK and Ireland English Dialect speech data set, Google), licensed
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
