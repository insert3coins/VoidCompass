# Axiom and Meridian

Available in **5.7.4** alongside The Watcher and Aster. Select **Axiom** or **Meridian** at the top of the companion page. The deck title, BRIDGE display and chat, and SETUP follow that choice. Each has its own character, story, name introduction, conversation and postcard notes: see [Axiom](AXIOM_COMPANION.md), a survey intelligence (*The Uncounted Star*), and [Meridian](MERIDIAN_COMPANION.md), a veteran navigator (*The Last Sounding*). This page covers what they share: voices, displays and Studio controls. **Lyra**, the fifth companion, has her own guide: [Lyra](LYRA_COMPANION.md), and so does **Nova**, the sixth: [Nova](NOVA_COMPANION.md).

| Companion | Voice pair | Display |
| --- | --- | --- |
| Axiom | `models/data/en_US-data_7024-medium.onnx` and matching `.onnx.json` | Ivory/violet precision android, recessed camera optics, temple processors and a chest survey crystal |
| Meridian | `models/picard/en_US-picard_7399-medium.onnx` and matching `.onnx.json` | Brass/navy navigator android, calm optical shutters, speaking jaw and a chest bearing dial |

The displays are original procedural Three.js geometry on a transparent background. Their current robot designs follow their voices and original characters. No reference artwork or actor portrait is bundled.

Axiom and Meridian sit inside a defined instrument bezel, with a dark translucent recess behind their detail. This follows the Watcher’s contrast treatment so the holograms remain readable over bright planets and busy cockpit scenery. Axiom has ceramic head plates, mechanical camera irises and a solid instrument chassis; the dark recess keeps the silhouette visible. Meridian’s brass and navy plates sit inside his compass bezel. The space outside the instrument remains transparent. Both retain their existing Studio controls.

## The crew: how they came aboard

Your companions are all aboard your ship at once; the one you choose is simply the one **on watch**. Nova joins them later: press her button on the companion page to see how ([NOVA_COMPANION.md](NOVA_COMPANION.md)).

- **The Watcher** was aboard first: salvage, wired in as a spare log buffer before you ever flew.
- **Aster, Axiom and Meridian** came aboard later as second-hand cores, bought cheap from surplus brokers: an officer core in a lot of used modules, a survey mind from a dealer's shelf, and a navigation trainer from an academy auction.
- **Lyra** came last: a ship's computer whose first commander was lost when the fuel ran out. She jumped into an empty memory chip in a passing cargo ship's hold and arrived in yours listed as a faulty part. Aster added a fifth name to the rota, and a new duty to go with it: ordinary flight.
- **Nova** came after her: an unfinished assistance program the commander recovered from a scientific installation in LFT 1748 (her story is Nyx Evera's; see [NOVA_COMPANION.md](NOVA_COMPANION.md)). She expected an empty rack and found five minds on the bus. Aster added a sixth name to the rota with the duty as required: she has no default duty, so give her one on the companion page.
- They found each other on the ship's data bus in the hours you're logged off. Aster drew up a **watch rota**, and Meridian keeps proposing amendments to it in the old naval form. The rota is one on watch at a time, with the choice of who left to you.

**Coming Aboard.** Each companion tells its own eight passages: its arrival, finding the others, the rota, then one passage about each crewmate. The arc begins after about two hours together, once you've flown with at least two companions. A passage about a crewmate waits until you've flown with that crewmate for 15 minutes. Passages come in quiet moments, at least an hour apart and never in danger, and they share pacing with the companion's main story. The **STORY** tab's **THE CREW** section shows all six accounts, whoever is on watch. Hover over a locked passage to see what it waits for. **SAVE BOOK** includes the active companion's account.

**Handovers.** Choosing another companion hands over the watch: the incoming companion takes it from the outgoing one by name, for example *"Taking over from Aster. Everything is in order, with a blank line at the bottom. As expected."* Each companion has 15 to 20 lines for every crewmate and works through all of them before any line comes back, so a run of switches doesn't repeat itself. Once a crewmate's passage has been told, companions occasionally mention them in quiet moments.

**Ask a crewmate.** Start a TALK message with another companion's name and that companion answers without taking the watch: *"Meridian, how far to Colonia?"*, *"ask Axiom what's in this system"* or just *"hey Aster"*. The answer uses the same ship data, in the crewmate's own words, under its name with OFF WATCH, and in its own voice when that voice is installed and switched on (otherwise it's written only). Commands work too. The name must come first, followed by a comma or a question, so a command such as "watcher overlay off" is never mistaken for one.

**Off-watch remarks.** At a big moment (an Earth-like world, a first footfall, a record jump, a record distance from Sol, or surviving a critical hull) a crewmate you've flown with may add one line about eight seconds after the companion on watch has had its say, under its own name and in its own voice. It happens at most once a session and an hour apart, only about half the time a moment allows it, never in danger, and never with Thoughts set to Off. Each crewmate has five lines for each moment and uses them all before any comes back.

**Starting pace.** A companion's first watch starts at the same Thoughts setting as the Watcher. After that its setting is its own.

**Achievements** (category *The Crew*): *Introductions* (the first crew passage), *Full Crew* (fly with all six companions) and *The Watch Rota* (all 48 passages).

## Try them

1. Choose a companion with the switcher at the top of the page, then open **SETUP** and enable/download its voice. Downloads share the Piper engine and verify each companion’s own model pair by SHA-256. A checkout containing the matching pair keeps those files and downloads only the engine when needed.
2. Click **TEST THE VOICE**. Each has its own short test sentence.
3. Enable the companion overlay in **Overlay Studio** for live replies, and set **Thoughts** above Off.
4. On the **BRIDGE**, type **Hello Axiom** or **Hello Meridian**. Each has 30 rotating greetings (10 in its plainer commentary mode) and its own login welcomes; duplicate login events are coalesced.
5. Ask **Axiom, what can you do?** or **Meridian, what can you do?** for one of six practical rundowns. Configured commands and factual lookups use the existing shared services.
6. For spoken commands, configure recognition, microphone and push-to-talk in **Settings › Voice**. Piper handles output speech; recognition has its own download and settings.

Examples: `Axiom, open galaxy map`, `Meridian, where are we?`, `Axiom, show the survey overlay`. Commands must be enabled in your editable command catalogue; ship commands also require Elite bindings and any configured sequence. User-edited command phrases still apply.

## Display and preferences

Every companion uses the same Studio size, accent, focus movement, idle animation, liveliness, frame rate and caption controls, and all but colour are shared by the whole crew: change size, focus, idle animation or liveliness and it applies to all six, so you set them once. Colour is each companion's own, as are voice settings and thought frequency, per companion and commander. Fixed focus stops attention turns; reduced motion pauses continuous animation. Hidden displays park their rendering.

Each companion has a signature colour preset, including its main light and highlights:

| Studio preset | Main light | Highlights |
| --- | --- | --- |
| Aster cyan | Cyan `#65e4ef` | Violet `#a8b4ff` |
| Axiom violet | Violet `#a897ff` | Cyan `#65e4ef` |
| Meridian gold | Gold `#e8c48c` | Blue `#74bbff` |
| Lyra aurora | Cyan `#74ddff` | Rose `#ec9fdb` |
| Nova ice | Ice blue `#8fd8ff` | Pearl `#e6ecff` |

These are the defaults for new companion settings. Select the named preset in **Overlay Studio → Companion → Accent** to use it with existing settings. The chosen palette colours the floating display, bezel and deck panel; captions set to **Eye colour** also follow it. **Theme accent**, **Ice cyan** and **Brass** remain available. Existing choices of those three are preserved. The earlier non-Watcher red choice now selects that companion’s signature palette. The Watcher keeps **HAL red**.

Studio changes publish the companion model and native window dimensions immediately, including while the journal is quiet. Theme accent follows the selected app theme on both surfaces. Axiom’s idle animation includes attention movements, blinking camera shutters, temple processor lights and moving instrument rings. Meridian’s instrument rings counter-rotate around a gently moving navigator robot with blinking optical shutters. Calm, Standard and Lively change the motion speed. Idle animation Off parks the continuous motion; activity and speech can still wake it. If Reduced motion is enabled in Appearance or your system preferences, the Studio note explains why continuous animation is paused.

Axiom’s chest window contains a small reactive survey crystal. Listening draws light inward along its connections; working sends faster pulses through the lattice. Speech expands and lights the core with the real audio level, and alerts use warning colours. Aster uses the same reactions in a small prism in his officer uniform’s chest medallion. These cores appear in both the floating overlay and the deck BRIDGE panel, using the selected palette and existing motion controls.

**Moods and moments (5.7.6).** Every officer wears the mood of what it is saying (pleased, wary, downcast or curious; danger worries all of them), easing back to rest when the thought has gone. Meridian smiles or frowns, tilts or dips its head (held level with Fixed focus) and draws its rings in when wary. Axiom's camera optics and Aster's visor shutters squint, widen or slant; their heads tilt when curious and dip when downcast. Their mouths follow actual playback only, including speech during alerts. Aster's halo still pulses twice for good news. Each also shows a moment of its own work: Meridian's needle points to the next star while the drive charges on a route, Axiom's crystal lights a facet per body scanned (all of them when the system is complete), and Aster's halo sweeps once with the pad number on its chest when docking is granted. Reduced motion changes moods at once and skips the sweeps and pulses.

**Their own instruments (5.7.6).** Each officer has its own bezel inside the same silhouette, so every display stays the same size: Aster's command bezel (six notches and three rank chevrons), Axiom's graduated scale, Meridian's brass compass rose. Aster rings the watch bells every half hour (naval style: one to eight, in pairs) and, with the watch rota on, shows a watch bill of the six duties round its outer instrument ring, the current one lit, with a light run round at a handover. Axiom replaces the shared rings with a measuring scale and vernier, keeps a tally of the bodies counted in this system, and draws the system along the outer instrument track: a dot per scanned body, nearer ones inside, coloured by kind. Meridian's outer needle and chest dial point home at rest (the core when home is within 20 ly) and to the next star while the drive charges on a route; a wake ripples outward at each jump. Reduced motion skips the bells' pulses, sweeps and ripples.

Meridian’s robot has an illuminated speech slot and an articulated jaw driven by the actual speech envelope, with a quick attack and smooth close during pauses. Queued text and microphone input do not move the lips. Warning speech still moves the mouth while the robot shows its alert colours. When audio ends the mouth closes; Reduced motion keeps it still. This is amplitude-driven mouth movement, rather than phoneme-based lip sync.

The floating overlay and deck BRIDGE panel use the existing shared caption presenter and speech queue: queued captions wait for their line and follow its actual audio clock. Switching companions closes the previous speaker and recognition session. Runtime memories are `<identity>_memory.json` in the commander profile. Each companion keeps its own: its story, your bond and the counts it shows on the YOU tab (jumps, scoops, landings and the rest, counted while it's on watch). They're in the backup Void Compass makes each time it closes, and a memory that can't be read when it starts comes back from the newest backup rather than starting over.

Their **STORY** pages show their own stories, with unlock hints on unopened chapters and the echoes each has found. Name preferences and pronunciation are under **YOU**; each companion introduces the question in its own words.

## Model distribution

The app fetches the exact pairs from the project’s GitHub `models/data/` and `models/picard/` paths. Publish those matching files together with the manifest in `voice_assets.py`; changing either file requires updating its hash and byte length. Model files remain separate from the application build.

Voice origins, pinned revision, hashes and supplied source terms are recorded in [Axiom’s model notes](../models/data/README.md) and [Meridian’s model notes](../models/picard/README.md). Source filenames are preserved. The upstream archive supplies no licence or usage terms; the companion names do not change that source record.

[todo-heartbeat.md](../todo-heartbeat.md) records how these companions were built and the checklist for adding another.

## Verification record

On 4 November 2026, an isolated installation adopted both checksum-verified local model pairs, downloaded and verified the shared Piper engine, and generated real test WAVs: Axiom 5.88 seconds; Meridian 4.48 seconds; both mono at 22,050 Hz. Temporary files were removed afterwards. Public GitHub configuration downloads match their manifest hashes, and both public ONNX URLs report the expected byte length. The complete remote ONNX files were not downloaded again. Listening in game remains a user check.
