# Magos Dravus Haeloch

A companion for [Void Compass](https://github.com/insert3coins/VoidCompass): a Magos Explorator of the Adeptus
Mechanicus, lost to a warp storm and found in your cargo hold. He joins your crew, takes the watch when you ask, tends
your ship's machine spirit, claims your discoveries for the Omnissiah and prays for the souls of this galaxy's engineers.

Needs Void Compass 5.8.7 or later. What's new in each version: [CHANGELOG.md](CHANGELOG.md).

## Bringing him aboard

1. Copy this `dravus` folder into the `plugins` folder beside Void Compass.
2. In **Settings › Plugins**, press **LOOK AGAIN**, then **TURN ON** on his card.
3. Choose him on the companion page, or give him a duty in the watch rota. Talk to him by name in TALK:
   "Dravus, where are we?"

## What's in him

- `face.html`, `face.js`: his face in the companion overlay's round window, with a flat picture if 3D can't start.
- `face-3d.js`: the bust, in Three.js (Void Compass's own copy): its lights, his moods, how he moves and speaks.
- `shapes.js`, `sculpt.js`, `bust.js`: his hood, robes, mask, chest plate and skulls, sculpted in numbers (signed
  distances) and meshed. `sculptor.js` does it in a worker, a few seconds the first time; after that his face starts
  from his cache (`vc.cache`, kept beside Void Compass from one run to the next), until his shapes change.
- `parts.js`: his hardware: the staff, his hands, the hologram, the hoses, the purity seals. `prints.js`: what's printed
  on his robes, the script on his seals, the cross-hair in his optic, the world in his hologram.
- `persona/lines.json`: what he says, topic by topic. `persona/story.json`: his story, *Liber Haeloch*.
- `main.js`: his mind beside his persona.

Every shape, print and picture of him is made by this code: there are no model files, textures or images from anywhere
else.

## His voice

A voice of the machine: *obadiah*, one of the four speakers of the *semaine* Piper voice (73 MB, from Piper's own
collection on Hugging Face), pitched deeper (`"pitch": 0.86`) and through the machine (`"effect": "machine"`: a rumble an
octave below him, a metal throat). Tertius speaks with another of them, *spike*, through a vox-caster, so one download
gives both their voices. Nothing downloads by itself: press **DOWNLOAD VOICE** on his page or on his card in
Settings › Plugins.

*semaine* (rhasspy/piper-voices) is made from the DFKI SEMAINE data, under CC BY-NC-SA 4.0: free to use, not for sale.

## Tertius

His servo-skull is his familiar (`"familiar"` in plugin.json): a second voice, from the same download as his, that
speaks in turn with him, through a vox-caster, a little quicker than he does. Lines written in turns (` || ` between them, in `persona/lines.json`) are
theirs: Dravus first, then Tertius; a line opening with `||` is Tertius's to begin. When it's Tertius's turn, the skull
on Dravus's face chatters and its optics flare.

## A fan work

Warhammer 40,000, the Adeptus Mechanicus, the Omnissiah and every associated name and symbol belong to Games Workshop
Limited. Magos Dravus Haeloch is an unofficial, free fan work, not affiliated with or endorsed by Games Workshop. Every
word he says, every prayer and every page of his story is written for him, and every shape of him is drawn for him:
none of it is Games Workshop's.
