"""The words on Discovery Cards (5.8.8): a line for each card's face, its codex
entry for the back, where to look for one you haven't got, and a paragraph for
each set.

Written for Void Compass in our own words. The facts are the galaxy's and the
game's; the sentences are ours. Life is the exception: its lines are worked out
from where each species grows (catalog.py), with a paragraph per genus here.

Each table: key -> (face line, codex entry, where to look).
"""
from __future__ import annotations

SET_LORE = {
    "stars": (
        "Four hundred billion stars, give or take, and no two pilots have seen the same ones. The main sequence runs "
        "from blue O stars down to dim red dwarfs; around it are the young, the swollen old, the stripped "
        "Wolf-Rayets, and what a star leaves when it dies: white dwarfs, neutron stars and black holes."),
    "worlds": (
        "Every class of world the galaxy makes, from bare rock to Earth-like gardens. Worlds pay more than stars, "
        "a mapped world more again, and one nobody had found before pays its finder more than anyone who comes "
        "after."),
    "rings": (
        "Rings round worlds and belts round stars, by what they're made of. Miners read them like charts: ice for "
        "diamonds and opals, metal for platinum. A pristine reserve has never been worked."),
    "life": (
        "Life the galaxy grew without any help from us, species by species: bacterial mats, fleshy rosettes, "
        "crystal shards and brain trees. Each grows only where the air, the warmth and the gravity suit it, and "
        "Vista Genomics pays for every full sample."),
    "phenomena": (
        "The strange and the beautiful: Lagrange clouds and the molluscs that drift in them, anomalies nobody can "
        "explain, the void's own crystals and forests, the ground's fountains, and what the Guardians and the "
        "Thargoids left behind."),
    "landmarks": (
        "Places with a story: the capitals and the old money runs, the famous stars of Earth's sky, the Pilots "
        "Federation's home, and the long road out to the galaxy's core and its far edge."),
    "ships": (
        "Every hull you've flown, from the Sidewinder up. A ship's card grows rarer with the light years you put "
        "on that kind of hull: uncommon at a thousand, legendary at a hundred and fifty thousand."),
    "regions": (
        "Universal Cartographics divides the galaxy into 42 named regions, from the Inner Orion Spur, where "
        "humanity lives, to the Abyss on the far side. Cross into one and its card is yours; every crossing after "
        "is another copy. Rarity is how far its nearest edge lies from Sol."),
}

# -- stars ------------------------------------------------------------------------------------------------------------
_RARE_STAR = "Rare: FIND THE NEAREST asks Spansh for the closest known one."
_YOUNG = "Young, star-forming regions, often inside or near a nebula."
_CARBON = "Rare, and scattered: FIND THE NEAREST asks Spansh where the closest known one is."
_DWARF = "White dwarfs are common out in the black; neutron routes pass plenty. FIND THE NEAREST for the closest."

STARS = {
    "O": ("The hottest, heaviest stars of all, bright enough to cook a careless pilot.",
          "O stars burn at 30,000 K and more, dozens of times Sol's mass and up to a million times as bright. They "
          "use up their fuel in a few million years and die as supernovae. You can scoop them, but come in slowly "
          "and watch the heat.", "Rare everywhere. Young clusters and nebulae are the best bet; FIND THE NEAREST "
                                 "asks Spansh."),
    "B": ("Blue-white and fierce, thousands of times brighter than Sol.",
          "B stars burn at 10,000 to 30,000 K. The Pleiades sisters, Maia and Merope among them, are B stars, "
          "which is why the dust around them shines blue. They're scoopable, and hot: refuel with care.",
          "Uncommon: clusters and the edges of nebulae."),
    "A": ("Hot, white and quick to spin. Sirius and Vega are A stars.",
          "A stars burn at 7,500 to 10,000 K, about twice Sol's mass, and last a billion years or so: short, as "
          "stars go. Sirius A and Vega are the famous ones. Good fuel, and bright company.",
          "Common enough: most long routes pass a few."),
    "F": ("Yellow-white, a little hotter and bigger than Sol.",
          "F stars sit between 6,000 and 7,500 K and live a few billion years. Procyon, one of the brightest "
          "stars in Earth's sky, is one. Safe, steady fuel stops.", "Common: you'll pass them on most routes."),
    "G": ("Yellow and steady for billions of years. Sol is one.",
          "G stars, 5,200 to 6,000 K, are Sol's kind: stable for around ten billion years, which is why so many "
          "of humanity's homes orbit one. Alpha Centauri A is a G star too. Scoopable.",
          "Common: almost every route has one."),
    "K": ("Orange and long-lived: Sol's smaller, cooler cousins.",
          "K stars burn at 3,700 to 5,200 K and can last for tens of billions of years. Alpha Centauri B and "
          "Epsilon Eridani are K stars. Scoopable, and gentle on the heat gauge.", "Very common."),
    "M": ("Small, cool and red: the commonest star in the galaxy.",
          "Most of the stars there are are red dwarfs. They burn at 2,400 to 3,700 K, so slowly that not one has "
          "yet died of old age. Proxima Centauri, Sol's nearest neighbour, is one. Scoopable, if slowly.",
          "Everywhere."),
    "L": ("A brown dwarf: too small to burn hydrogen for long, glowing a deep red.",
          "L dwarfs sit on the line between the smallest stars and the biggest planets, at around 1,300 to "
          "2,400 K. Some fuse a little hydrogen; most only glow with the heat left from their making. There's no "
          "fuel to scoop here.", "Common, often as a companion to another star."),
    "T": ("A cool brown dwarf with methane in its air.",
          "T dwarfs are cooler again, around 550 to 1,300 K, and dim: they shine more in infrared than in light "
          "you can see. Their air holds methane, like a gas giant's. Not scoopable.", "Common."),
    "Y": ("The coldest brown dwarfs: some no warmer than a summer's day.",
          "Below about 550 K, a Y dwarf hardly glows at all; some are cooler than boiling water. They're the dark "
          "end of the star chart, and they give no fuel.", "Common, but faint: easy to miss on the scanner."),
    "TTS": ("A young star, still shrinking, with a disc of dust around it.",
            "T Tauri stars are named for the first one found, in Taurus. They're under ten million years old and "
            "not yet settled: they flare and flicker inside the disc that will make their planets. Not scoopable.",
            _YOUNG),
    "AeBe": ("A young, heavy star still wrapped in the cloud it was born in.",
             "Herbig Ae/Be stars, named for the astronomer George Herbig, are the heavier siblings of the T Tauri "
             "stars: A and B stars not yet on the main sequence, still gathering dust and gas. Not scoopable.",
             _YOUNG),
    "B_BlueWhiteSuperGiant": ("Among the brightest stars in the galaxy.",
                              "A blue-white supergiant shines with the light of tens of thousands of suns. Rigel "
                              "is the famous one. Enormous and scoopable, with an exclusion zone that makes for a "
                              "long fall out of supercruise.", _RARE_STAR),
    "A_BlueWhiteSuperGiant": ("Huge, and blindingly white.",
                              "An A-type supergiant: Deneb, in Earth's Swan, is one. Bright enough to be seen across "
                              "a good part of the galaxy, and generous with fuel if you can stand the glare.",
                              _RARE_STAR),
    "F_WhiteSuperGiant": ("A white supergiant, vast and bright.",
                          "F supergiants are heavy stars swelling as they age, passing through yellow-white on their "
                          "way to red. Polaris, Earth's pole star, is one. Scoopable.", _RARE_STAR),
    "G_WhiteSuperGiant": ("A yellow supergiant: a heavy star in old age.",
                          "A G-type supergiant is a big star caught mid-change, crossing from blue to red as it runs "
                          "short of fuel. None stays this way for long, which is why so few are seen. Scoopable.",
                          _RARE_STAR),
    "K_OrangeGiant": ("An orange giant: a star growing old and swelling.",
                      "When a star like Sol runs low on hydrogen in its core, it swells. Arcturus and Aldebaran are "
                      "orange giants. Scoopable, with a wide exclusion zone.", "Uncommon: FIND THE NEAREST."),
    "M_RedGiant": ("A Sun-like star in old age, swollen to many times its size.",
                   "This is Sol's future, about five billion years from now: a red giant, its outer layers spread "
                   "wide and cooled. Some are big enough to swallow their inner planets. Scoopable.",
                   "Uncommon: FIND THE NEAREST."),
    "M_RedSuperGiant": ("One of the largest stars there are.",
                        "Betelgeuse and Antares are red supergiants. Put one where Sol is and it would reach past the "
                        "orbit of Mars. They end as supernovae. Scoopable, and huge on the approach.", _RARE_STAR),
    "C": ("More carbon than oxygen in its air: a sooty red giant.",
          "Carbon stars are red giants whose air holds more carbon than oxygen, so their light comes through soot "
          "and turns deep red. They seed the galaxy with the carbon that becomes planets, and people. Not "
          "scoopable.", _CARBON),
    "CN": ("The classic carbon star, deep red.",
           "CN stars are the commonest carbon stars: old giants dredging carbon up from their cores. La Superba, in "
           "Earth's Hunting Dogs, is one, and it's among the reddest stars anyone has looked at.", _CARBON),
    "CJ": ("A carbon star rich in carbon-13.",
           "CJ stars carry an unusual amount of carbon-13, the heavier carbon. How they come by it is still argued "
           "over. Not scoopable.", _CARBON),
    "CH": ("An old carbon star, poor in metals.",
           "CH stars are old, from the galaxy's early days, with little metal in them. Their carbon was probably "
           "passed to them by a companion star, long since dead. Not scoopable.", _CARBON),
    "CHd": ("A carbon star with almost no hydrogen left.",
            "CHd stars are hydrogen-poor carbon stars, rare and strange; one idea is that they're what's left when "
            "two white dwarfs merge. Not scoopable.", _CARBON),
    "CS": ("Halfway between a carbon star and an S-type star.",
           "CS stars sit on the boundary, with nearly as much carbon as oxygen in their air: a short stage in a "
           "giant's late life, and few are seen. Not scoopable.", _CARBON),
    "MS": ("Halfway between a red giant and an S-type star.",
           "MS stars are red giants just beginning to dredge up heavy elements; zirconium oxide is creeping into "
           "their light. Not scoopable.", _CARBON),
    "S": ("A cool giant with zirconium oxide in its light.",
          "S-type stars are giants with carbon and oxygen nearly in balance, and heavy elements like zirconium and "
          "technetium in their air: proof they're making new elements inside. Not scoopable.", _CARBON),
    "W": ("A massive star tearing off its outer layers in a furious wind.",
          "Wolf-Rayet stars are named for Charles Wolf and Georges Rayet, who found the first in 1867. They're very "
          "heavy stars near their end, stripped by their own winds down to a blazing core, many of them wrapped in "
          "the nebula they've blown. Not scoopable.", "Very rare: the inner galaxy has more. FIND THE NEAREST."),
    "WN": ("A Wolf-Rayet star with nitrogen in its wind.",
           "WN stars show nitrogen and helium in their winds: the ash of burning hydrogen, laid bare. They're the "
           "commonest Wolf-Rayets, which isn't saying much. Not scoopable.", "Very rare: FIND THE NEAREST."),
    "WNC": ("A Wolf-Rayet star caught between nitrogen and carbon.",
            "WN/C stars show both nitrogen and carbon: caught in the brief change from one stage of a Wolf-Rayet's "
            "life to the next. Not scoopable.", "Very rare: FIND THE NEAREST."),
    "WC": ("A Wolf-Rayet star with carbon in its wind.",
           "WC stars have shed even the ash of their helium: carbon and oxygen pour off them. Some wrap themselves "
           "in spirals of dust as they orbit a partner. Not scoopable.", "Very rare: FIND THE NEAREST."),
    "WO": ("The rarest Wolf-Rayet: oxygen in its wind, close to the end.",
           "WO stars are the last stage: oxygen-rich and fiercely hot, perhaps 200,000 K at the surface. Few are "
           "known anywhere, and the next thing a WO star does may be to explode.", "The rarest of all: FIND THE "
                                                                                    "NEAREST."),
    "D": ("What's left of a Sun-like star: Earth-sized, and slowly cooling.",
          "When a star like Sol has finished, its core stays behind: a white dwarf, about the size of Earth and as "
          "heavy as a star, with nothing left to burn. Fly through its jet cone and your frame shift drive charges "
          "to half again its range, at some cost to the drive.", _DWARF),
    "DA": ("A white dwarf with hydrogen in its air.",
           "DA white dwarfs show hydrogen and little else: the commonest kind. Sirius B, the faint companion of the "
           "brightest star in Earth's sky, is one. Its jet cone boosts a frame shift drive by half.", _DWARF),
    "DAB": ("A white dwarf with hydrogen and helium.",
            "A DAB shows both hydrogen and helium: perhaps a thin skin of one over the other. Its jet cone boosts a "
            "frame shift drive by half, like any white dwarf's.", _DWARF),
    "DAO": ("A white dwarf with hydrogen and ionised helium.",
            "DAO white dwarfs are young and hot: hydrogen, with helium so hot it's lost electrons. Their jet cones "
            "boost a frame shift drive by half.", _DWARF),
    "DAZ": ("A hydrogen white dwarf with metals in its air.",
            "Metal sinks fast in a white dwarf's gravity, so a DAZ's metal must be fresh: rock, and maybe whole "
            "planets, falling in. A white dwarf boost by half from its jet cone.", _DWARF),
    "DAV": ("A hydrogen white dwarf that pulses.",
            "DAVs, also called ZZ Ceti stars, ring like bells as they cool, their light rising and falling every few "
            "minutes. Their jet cones boost a frame shift drive by half.", _DWARF),
    "DB": ("A white dwarf with helium in its air.",
           "A DB white dwarf has lost its hydrogen, so helium is what shows. Its jet cone boosts a frame shift drive "
           "by half.", _DWARF),
    "DBZ": ("A helium white dwarf with metals in its air.",
            "Helium and fresh metal: a DBZ is eating something, rock from a broken world most likely. Its jet cone "
            "boosts a frame shift drive by half.", _DWARF),
    "DBV": ("A helium white dwarf that pulses.",
            "DBVs pulse as the DAVs do, but hotter, with helium in their air. Their jet cones boost a frame shift "
            "drive by half.", _DWARF),
    "DO": ("A very hot white dwarf with ionised helium.",
           "DO white dwarfs are newly made and blisteringly hot, 45,000 K and more, with ionised helium in their "
           "light. Their jet cones boost a frame shift drive by half.", _DWARF),
    "DOV": ("A hot white dwarf that pulses.",
            "DOVs pulse as they cool down from the hottest temperatures a white dwarf has: rare, and quick to pass. "
            "Their jet cones boost a frame shift drive by half.", _DWARF),
    "DQ": ("A white dwarf with carbon in its air.",
           "In a DQ white dwarf, carbon from the core has been stirred up into the atmosphere. Its jet cone boosts a "
           "frame shift drive by half.", _DWARF),
    "DC": ("A white dwarf with no strong lines in its light.",
           "A DC is cool enough that its light comes through with no strong lines at all: a plain, fading ember. Its "
           "jet cone boosts a frame shift drive by half.", _DWARF),
    "DCV": ("A plain white dwarf that pulses.",
            "A DC white dwarf that varies: one of the rarer listings on the charts. Its jet cone boosts a frame "
            "shift drive by half.", _DWARF),
    "DX": ("A white dwarf nobody can classify.",
           "DX is what the catalogue says when a white dwarf's light fits none of the other boxes. Its jet cone "
           "boosts a frame shift drive by half.", _DWARF),
    "N": ("A city-sized core, spinning fast, with jets that boost a frame shift drive.",
          "A neutron star is the crushed core of a supernova: more than Sol's mass in a ball about 20 km across, "
          "spinning many times a second. Fly through its jet cone and your frame shift drive charges to four times "
          "its range; the 'neutron highway' is built on that. Rough on the drive, and rougher if you linger.",
          "Common out in the black: Spansh's neutron router passes one every jump or two."),
    "H": ("Nothing comes back out. Light bends around it.",
          "A stellar black hole is what's left when a very heavy star collapses. You can't scoop it and it doesn't "
          "shine, but its gravity bends the starlight behind it into rings. A scan of one pays well.",
          "Uncommon; the inner galaxy has more. FIND THE NEAREST."),
    "SupermassiveBlackHole": ("Four million suns' worth, at the heart of the galaxy.",
                              "Sagittarius A* is the galaxy's one supermassive black hole, some four million times "
                              "Sol's mass, about 25,900 light years from Sol. Every great expedition goes there, and "
                              "the stars around it are packed tighter than anywhere else.",
                              "Only one: Sagittarius A*, about 25,900 ly from Sol."),
}

# Surface temperature, scoopable, FSD boost, typical mass in Sol's (for what a scan pays).
STAR_FACTS = {
    "O": ("30,000 K and up", True, "", 30), "B": ("10,000–30,000 K", True, "", 6),
    "A": ("7,500–10,000 K", True, "", 2), "F": ("6,000–7,500 K", True, "", 1.3), "G": ("5,200–6,000 K", True, "", 1),
    "K": ("3,700–5,200 K", True, "", .75), "M": ("2,400–3,700 K", True, "", .35), "L": ("1,300–2,400 K", False, "", .08),
    "T": ("550–1,300 K", False, "", .05), "Y": ("Under 550 K", False, "", .02), "TTS": ("3,000–6,000 K", False, "", .8),
    "AeBe": ("8,000–30,000 K", False, "", 3), "B_BlueWhiteSuperGiant": ("10,000–30,000 K", True, "", 20),
    "A_BlueWhiteSuperGiant": ("7,500–10,000 K", True, "", 15), "F_WhiteSuperGiant": ("6,000–7,500 K", True, "", 12),
    "G_WhiteSuperGiant": ("5,000–6,000 K", True, "", 10), "K_OrangeGiant": ("4,000–5,000 K", True, "", 1.5),
    "M_RedGiant": ("3,000–4,000 K", True, "", 1.2), "M_RedSuperGiant": ("3,500–4,500 K", True, "", 15),
    **{code: ("2,500–3,500 K", False, "", 1.5) for code in ("C", "CN", "CJ", "CH", "CS", "MS", "S")},
    "CHd": ("5,000–7,000 K", False, "", 1),
    **{code: ("30,000–200,000 K", False, "", 20) for code in ("W", "WN", "WNC", "WC")},
    "WO": ("100,000–200,000 K", False, "", 20),
    **{code: ("4,000–40,000 K", False, "×1.5", .6) for code in ("D", "DA", "DAB", "DAZ", "DB", "DBZ", "DQ", "DX")},
    "DAO": ("45,000 K and up", False, "×1.5", .6), "DO": ("45,000 K and up", False, "×1.5", .6),
    "DOV": ("75,000 K and up", False, "×1.5", .6), "DAV": ("10,500–12,500 K", False, "×1.5", .6),
    "DBV": ("22,000–29,000 K", False, "×1.5", .6), "DC": ("Under 11,000 K", False, "×1.5", .6),
    "DCV": ("Under 11,000 K", False, "×1.5", .6),
    "N": ("", False, "×4", 1.4), "H": ("", False, "", 8), "SupermassiveBlackHole": ("", False, "", 4_100_000),
}

# -- worlds -----------------------------------------------------------------------------------------------------------
WORLDS = {
    "elw": ("Liquid water, breathable-looking air and green land: the jewel of any survey.",
            "Earth-like worlds have oceans of liquid water, a nitrogen and oxygen sky and temperatures people can "
            "live in. They pay more than any other body a scanner can find, and a mapped one you were first to is "
            "worth a small fortune. Earth is the original; every other one is somebody's find.",
            "Rare: they orbit at just the right distance from a steady star. The warm zones of G, K and F stars."),
    "ww": ("One ocean, from pole to pole.",
           "A water world is covered by a single ocean, often hundreds of kilometres deep, under thick air. Few "
           "bodies pay better, and a terraformable one pays as well as an Earth-like.",
           "Uncommon: in the warm middle of a system."),
    "tf-ww": ("An ocean world that could be made fit to live on.",
              "A terraformable water world is prime ground for colony planners: the ocean's already there, and the "
              "air could be made breathable. Mapped, it pays as well as an Earth-like.",
              "Rare: the warm middle of a system, around a steady star."),
    "aw": ("Seas of ammonia, and maybe life of its own kind.",
           "Ammonia worlds have liquid ammonia where an Earth-like has water: cold, poisonous to us, and perhaps "
           "home to a different chemistry of life. Valuable, and never terraformable.",
           "Rare: further out than water worlds, where it's cold enough for ammonia seas."),
    "hmc": ("Heavy, metal-rich rock.",
            "High metal content worlds are rock with a lot of iron and other metals in it: dense, often with strong "
            "gravity. The bread and butter of a survey, but many can be landed on, and their ground holds useful "
            "materials.", "Common."),
    "tf-hmc": ("Metal-rich rock that could be given air and water.",
               "A terraformable high metal content world is one the planners could warm, water and give a "
               "breathable sky: the work of a century, and its first scan is worth far more than an ordinary one's.",
               "Uncommon: the warm inner part of a system."),
    "rocky": ("Bare rock, the stuff of moons.",
              "Rocky bodies are the commonest worlds of all: silicate rock, often airless, cratered by billions of "
              "years of impacts. Little value, but many can be landed on, and their rocks hold raw materials.",
              "Everywhere."),
    "tf-rocky": ("Rock that could be given a sky.",
                 "A terraformable rocky world is the right size and temperature to be made into a home. Rarer than "
                 "its metal-rich cousin, and worth a good deal more than plain rock.", "Uncommon."),
    "mr": ("Mostly metal, often with the rarest ores.",
           "Metal-rich bodies are dense, mostly iron and nickel: the bare cores of worlds that lost their rock. They "
           "pay more than most rocky bodies and are good hunting grounds for raw materials.",
           "Uncommon: often close in to their star."),
    "icy": ("Ice over rock, far from its star.",
            "Icy bodies are frozen water, methane and other ices over a rocky core, mostly in the cold outer parts of "
            "a system. Geysers and fumaroles break through on some.", "Everywhere, out in the cold."),
    "rockyice": ("Rock and ice together.",
                 "Rocky ice worlds are half and half: rock and ice mixed, many with thin air, and on some, life that "
                 "has found a way.", "Common, in the cooler parts of a system."),
    "gg1": ("A cold giant under ammonia clouds.",
            "Class I gas giants are the coldest, below about 150 K, with ammonia clouds like Jupiter's and Saturn's. "
            "The astronomer David Sudarsky sorted gas giants by temperature, and the classes still carry his name.",
            "Common, in the outer system."),
    "gg2": ("A giant with water clouds, pale and bright.",
            "Class II giants are warmer, up to about 250 K: their clouds are water, and they reflect a lot of light. "
            "They pay better than any other gas giant.", "Uncommon: the middle of a system."),
    "gg3": ("A clear blue giant with hardly a cloud.",
            "Class III giants, around 350 to 800 K, are too hot for water clouds and too cool for anything else: "
            "clear skies, deep blue from scattered light.", "Common, in the warmer parts of a system."),
    "gg4": ("A hot giant with alkali metals in its sky.",
            "Class IV giants run at 900 K and more, with sodium and potassium in their air drinking the light: dark, "
            "brownish giants.", "Uncommon: close in to their star."),
    "gg5": ("The hottest gas giant, with clouds of silicate and iron.",
            "Class V giants are above about 1,400 K, often very close to their star. Their clouds are rock vapour and "
            "iron, and they glow.", "Rare: hugging their star."),
    "ggw": ("Life drifting in its water clouds.",
            "Somewhere in this giant's water clouds, something lives: the scanner can tell, though nobody has seen "
            "it. A class II giant with a biosphere of its own.", "Uncommon: the warm middle of a system."),
    "gga": ("Life drifting in its ammonia clouds.",
            "A cold giant whose ammonia clouds hold life: stranger than its water-life cousin, and rarer.",
            "Rare: the cold outer system."),
    "wg": ("A giant of steam and water vapour.",
           "A water giant is a world of water too big to have a surface: a deep atmosphere of steam over a hot ocean "
           "under crushing pressure.", "Rare."),
    "wgl": ("A water giant with life in it.",
            "A water giant whose deep, warm layers hold life. Few of these have ever been charted.", "Very rare."),
    "hrgg": ("A gas giant rich in helium.",
             "A helium-rich gas giant has lost much of its hydrogen and kept its helium. They're rare, and most "
             "explorers remember their first.", "Rare: FIND THE NEAREST."),
    "hgg": ("A gas giant made almost wholly of helium.",
            "A helium gas giant is the rarer, purer kind, with hardly any hydrogen left at all. Few commanders have "
            "ever logged one; among explorers they're a legend.", "Very rare: FIND THE NEAREST."),
}
# Earth masses, for what a typical one pays scanned and mapped.
WORLD_MASS = {"elw": 1, "ww": 1, "tf-ww": 1, "aw": .6, "hmc": .3, "tf-hmc": .5, "rocky": .05, "tf-rocky": .2, "mr": .3,
              "icy": .1, "rockyice": .2, "gg1": 150, "gg2": 200, "gg3": 300, "gg4": 400, "gg5": 800, "ggw": 150,
              "gga": 150, "wg": 30, "wgl": 30, "hrgg": 200, "hgg": 150}
LANDABLE = {"hmc": "Often", "tf-hmc": "Sometimes", "rocky": "Often", "tf-rocky": "Sometimes", "mr": "Often",
            "icy": "Often", "rockyice": "Often"}

# -- rings ------------------------------------------------------------------------------------------------------------
RINGS = {
    "rocky-ring": ("A ring of rock and dust.",
                   "Rocky rings are silicate rock: grey, plentiful, and good core-mining country, where alexandrite, "
                   "monazite and musgravite are cracked out of asteroid hearts.", "Common round gas giants."),
    "metalrich-ring": ("A ring of metal-rich rock.",
                       "Metal-rich rings mix rock and metal. Miners come for painite and the platinum-group metals, "
                       "and for the gems some of its asteroids hide at their cores.", "Common."),
    "metallic-ring": ("A ring of metal: platinum country.",
                      "Metallic rings are nearly pure metal: where laser miners find platinum, palladium, gold and "
                      "osmium. On a good hotspot a hold fills fast.", "Uncommon: the inner parts of a system."),
    "icy-ring": ("A ring of ice: low temperature diamonds and tritium.",
                 "Icy rings are frozen water and gas. Miners come for low temperature diamonds, for void opals cracked "
                 "from asteroid cores, and for tritium, the fuel that fleet carriers burn.",
                 "Uncommon: round the giants of the outer system."),
    "rocky-belt": ("An asteroid belt of rock.",
                   "A belt circles a star, not a planet. Its rock is spread thin and gathered in clusters you find "
                   "with the scanner: no hotspots to map, but no crowds either.", "Common round stars."),
    "metalrich-belt": ("An asteroid belt of metal-rich rock.",
                       "A star's belt of metal-rich rock: a scatter of asteroid clusters, each a small mine of its own. "
                       "A pristine one is a miner's quiet treasure.", "Common round stars."),
    "metallic-belt": ("An asteroid belt of metal.",
                      "Metallic belts are thin, rich and rare: metal asteroids strewn round a star, leftovers of worlds "
                      "that never formed.", "Uncommon."),
    "icy-belt": ("An asteroid belt of ice, far out from its star.",
                 "An icy belt forms a long way out, where it's cold enough for ice to last, like the belt beyond "
                 "Neptune in Sol's own system.", "Rare: the far edge of a system."),
}
RING_MINING = {"rocky": "Alexandrite · Monazite · Musgravite", "metalrich": "Painite · Platinum · Osmium",
               "metallic": "Platinum · Palladium · Gold", "icy": "Diamonds · Void opals · Tritium"}

# -- life: a paragraph per genus (catalog.py adds where each species grows and what it pays) --------------------------
GENUS = {
    "Aleoida": "Aleoida grow as thick, fleshy rosettes, like Earth's aloes, hugging the ground of rocky and "
               "metal-rich worlds.",
    "Bacterium": "The commonest life in the galaxy: mats of microbes spread thin over rock and ice, tinting the "
                 "ground. They'll live under almost any thin air, so most surveys meet them first.",
    "Cactoida": "Cactoida stand in tall, ribbed columns, like Earth's cacti, holding in their water against thin, "
                "cold air.",
    "Clypeus": "Clypeus grow as low domes under a hard, shield-like shell, sealed against the thin air of warmer "
               "rocky worlds.",
    "Concha": "Concha grow as hard, ridged shells, half open like a clam's, clustered on rocky ground: slow-growing "
              "and tough.",
    "Electricae": "Electricae are glowing, branching growths that crackle with stored charge, on icy worlds with thin "
                  "noble-gas air. They need a particular light: a bright star nearby, or a nebula's.",
    "Fonticulua": "Fonticulua rise like frozen fountains on icy and rocky ice worlds, feeding on thin noble-gas air.",
    "Frutexa": "Frutexa are bushy, branching shrubs of hard tissue, a little like coral, rooted on rocky worlds.",
    "Fumerola": "Fumerola live only where the ground breathes: round volcanic vents, feeding on the minerals in the "
                "gas. Find the vents and you've found them.",
    "Fungoida": "Fungoida send up stalks and caps like fungi, living off the rock they grow from.",
    "Osseus": "Osseus look like bone: hard, layered discs and pipes, stacked like coral or fossils.",
    "Recepta": "Recepta grow as bulbous sacs that hold gas, and only where there's sulphur dioxide in the air, "
               "however little. They're among the more valuable finds.",
    "Stratum": "Stratum spread flat across the ground in thin, layered sheets on warm worlds. Stratum Tectonicas is "
               "one of the most valuable species there is.",
    "Tubus": "Tubus grow as tall, slender tubes in clusters, and need low gravity to stand.",
    "Tussock": "Tussock is the galaxy's grass: tufts and fronds in more species than any other genus, each fussy about "
               "its world.",
    "Anemone": "Anemones are round, bright growths fringed like their namesakes in Earth's seas. Each colour keeps to "
               "worlds round a particular kind of star.",
    "Amphora Plant": "The amphora plant grows like a tall vase and keeps to a few kinds of system: rare, and prized by "
                     "those who've seen one.",
    "Bark Mounds": "Bark mounds are low hills of living bark, found on worlds a short hop from a nebula.",
    "Brain Tree": "Brain trees stand tall, crowned with folded, brain-like heads. They grow on volcanic worlds, often "
                  "not far from Guardian ruins.",
    "Crystalline Shards": "Crystalline shards are spikes of living crystal on cold worlds in the outer galaxy, in "
                          "systems that also hold an Earth-like, water or ammonia world, or a giant with life.",
    "Sinuous Tubers": "Sinuous tubers are twisting, coloured roots breaking the surface of volcanic worlds; each "
                      "colour keeps to its own part of the galaxy.",
}

# -- phenomena: key -> (face, codex, where to look; category, where it is) -------------------------------------------
_NSP = "Notable stellar phenomena: the FSS picks them out, most often in and near nebulae."
_ANOMALY = ("Anomalies are bright, pulsing objects nobody can explain, found where the phenomena gather. The Codex "
            "sorts them into six types by shape and light; what they are is anyone's guess.")
_VOID = ("The void has its own forests: pods that drift between the stars, and the trees they grow into. "
         "Scientists still argue over whether they're plants, animals or something else.")
_GEOLOGY = "Volcanic worlds: the FSS shows geological signals, and a surface scan pins them down."
_GUARDIAN = ("The Guardians were an ancient civilisation, gone long before humanity left Earth. Their ruins lie on "
             "worlds several hundred light years from Sol, and archaeologists are still piecing them together. ")
_GUARDIAN_LOOK = "Guardian sites: the ruins and structures in the Synuefe, Col 173 and nearby sectors."
_THARGOID = ("The Thargoids are the alien species humanity has fought on and off for centuries; the last war, in the "
             "3300s, brought them deep into human space. ")
_THARGOID_LOOK = "Thargoid sites and the old war zones: the Pleiades and Witch Head sectors, and beyond."

PHENOMENA = {
    "lagrange-cloud": ("A glowing cloud where gravity holds still.",
                       "Lagrange clouds gather at the balance points between a world and its moons, or a star and its "
                       "planets, where gravity cancels out. Some glow every colour, and space molluscs drift in many.",
                       _NSP, "Cloud", "In space"),
    "storm-cloud": ("A Lagrange cloud with lightning inside it.",
                    "Storm clouds are Lagrange clouds with a charge: lightning flickers through them. Pilots fly in to "
                    "look, at some cost to their paintwork.", _NSP, "Cloud", "In space"),
    **{f"{kind.lower()}-anomaly": (f"An unexplained energy source, {kind}-type.",
                                   f"{_ANOMALY} The {kind}-type is one of them.", _NSP, "Anomaly", "In space")
       for kind in "EKLPQT"},
    "fumarole": ("Gas and steam venting from a world's crust.",
                 "Fumaroles are vents where hot gas escapes: water vapour, sulphur dioxide, carbon dioxide or rock "
                 "vapour, depending on the world. They mean the world is alive underneath.", _GEOLOGY, "Geology",
                 "On the surface"),
    "geyser": ("Water or ice thrown up from below the surface.",
               "Geysers fire liquid and gas from underground: water, ammonia, carbon dioxide, methane or nitrogen, "
               "freezing as it falls. On icy worlds they're spectacular.", _GEOLOGY, "Geology", "On the surface"),
    "gas-vent": ("Hot gas breaking through the ground.",
                 "Gas vents let out a steady stream from deep below: silicate vapour on hot worlds, ammonia or water "
                 "on cold ones.", _GEOLOGY, "Geology", "On the surface"),
    "lava-spout": ("Molten rock or iron fountaining up.",
                   "Lava spouts throw molten silicate or iron up through the crust: the rarest of the ground's "
                   "fountains, on worlds still hot inside.", _GEOLOGY, "Geology", "On the surface"),
    "molluscs": ("Bells, gourds, squids and more, drifting through the clouds.",
                 "Space molluscs are the void's jellyfish: soft, drifting creatures that live in Lagrange clouds, in a "
                 "dozen shapes. How they feed and breed is still a mystery.", "Inside Lagrange clouds: " + _NSP,
                 "Organic structure", "In space"),
    "ice-crystals": ("Living crystals of ice.",
                     "Ice crystals grow in deep space in branching clusters, part mineral and part something more: "
                     "they answer to light and to scanners.", _NSP, "Organic structure", "In space"),
    "silicate-crystals": ("Living crystals of silicate.",
                          "Silicate crystals grow in slow, glittering clusters in the phenomena fields, built like "
                          "minerals and behaving a little like life.", _NSP, "Organic structure", "In space"),
    "metallic-crystals": ("Living crystals of metal.",
                          "Metallic crystals are the rarest of the space crystals: spines of metal that grow, catch the "
                          "light and give back a colour of their own.", _NSP, "Organic structure", "In space"),
    "calcite-plates": ("Plates of living calcite, adrift.",
                       "Calcite plates drift in loose shoals: thin, chalky discs that grow like shells with nothing to "
                       "hold them.", _NSP, "Organic structure", "In space"),
    "mineral-spheres": ("Spheres of mineral drifting in the clouds.",
                        "Mineral spheres are round, lattice-like growths that drift in the phenomena fields, solid "
                        "outside and strange within.", _NSP, "Organic structure", "In space"),
    "aster": ("Pods and trees that grow in the void.", f"{_VOID} Aster pods and trees are among the commoner kinds.",
              _NSP, "Organic structure", "In space"),
    "chalice": ("Cup-shaped pods that live in space.", f"{_VOID} Chalice pods are shaped like cups, open to the light.",
                _NSP, "Organic structure", "In space"),
    "collared": ("Collared pods, adrift in the dark.", f"{_VOID} Collared pods wear a ring of tissue round their middle.",
                 _NSP, "Organic structure", "In space"),
    "gyre": ("Spiralling pods and trees of the void.", f"{_VOID} Gyre pods and trees grow in slow spirals.", _NSP,
             "Organic structure", "In space"),
    "peduncle": ("Stalked pods and trees of the void.", f"{_VOID} Peduncle pods hang from stalks, like fruit.", _NSP,
                 "Organic structure", "In space"),
    "quadripartite": ("Four-part pods that drift in space.", f"{_VOID} Quadripartite pods split into four lobes.", _NSP,
                      "Organic structure", "In space"),
    "rhizome": ("Root-like pods of the void.", f"{_VOID} Rhizome pods trail roots into nothing at all.", _NSP,
                "Organic structure", "In space"),
    "stolon": ("A runner pod and its tree, rarely seen.",
               f"{_VOID} The stolon pod and its tree are among the rarest: few commanders have logged one.", _NSP,
               "Organic structure", "In space"),
    "void": ("Eight-sided pods, and the Void Heart.",
             f"{_VOID} Octahedral pods are the strangest of them, and the Void Heart the tree they come from.", _NSP,
             "Organic structure", "In space"),
    "guardian-codex": ("Left by the Guardians, long gone.",
                       _GUARDIAN + "Their codex obelisks keep fragments of their history.", _GUARDIAN_LOOK, "Guardian",
                       "On the surface"),
    "guardian-terminal": ("A Guardian data terminal, still holding its secrets.",
                          _GUARDIAN + "Their data terminals still hold the plans pilots use to build Guardian modules.",
                          _GUARDIAN_LOOK, "Guardian", "On the surface"),
    "guardian-pylon": ("A Guardian pylon.",
                       _GUARDIAN + "Pylons once powered their sites; bring them back to life and the sites wake.",
                       _GUARDIAN_LOOK, "Guardian", "On the surface"),
    "guardian-relic": ("A Guardian relic tower.",
                       _GUARDIAN + "Relic towers hold the orbs, caskets and tablets the obelisks answer to.",
                       _GUARDIAN_LOOK, "Guardian", "On the surface"),
    "guardian-sentinel": ("A Guardian sentinel. It still keeps watch.",
                          _GUARDIAN + "Their sentinels still guard the ruins and still fire on anything that comes "
                                      "near.", _GUARDIAN_LOOK, "Guardian", "On the surface"),
    "guardian-beacon": ("A Guardian beacon.",
                        _GUARDIAN + "Their beacons orbit in space and point the way to their structures, for anyone "
                                    "who can read them.", _GUARDIAN_LOOK, "Guardian", "In space"),
    "thargoid-interceptors": ("The Thargoids' great warships.",
                              _THARGOID + "Interceptors are their heavy ships, flower-like and enormous: the Cyclops, "
                                          "Basilisk, Medusa, Hydra and Orthrus.", _THARGOID_LOOK, "Thargoid",
                              "In space"),
    "thargoid-scouts": ("The Thargoids' small, quick ships.",
                        _THARGOID + "Scouts are their small, fast ships: the Marauder, Berserker, Inciter and "
                                    "Regenerator, each with its own trick.", _THARGOID_LOOK, "Thargoid", "In space"),
    "thargoid-hunters": ("Thargoid hunters, the Glaive and the Scythe.",
                         _THARGOID + "Hunters, the Glaive and the Scythe, came with the last war and chase down "
                                     "ships that try to run.", _THARGOID_LOOK, "Thargoid", "In space"),
    "thargoid-revenants": ("Thargoid guardians of their own sites.",
                           _THARGOID + "Revenants and banshees are drones that rise from their sites to meet "
                                       "intruders.", _THARGOID_LOOK, "Thargoid", "On the surface"),
    "thargoid-scavengers": ("Thargoid drones that guard their sites.",
                            _THARGOID + "Scavengers are small drones that swarm out to defend their surface sites.",
                            _THARGOID_LOOK, "Thargoid", "On the surface"),
    "thargoid-barnacles": ("Thargoid barnacles, grown from the ground.",
                           _THARGOID + "Barnacles grow from the ground on their worlds, and humans harvest their "
                                       "meta-alloys. They were one of the first signs the Thargoids were back.",
                           _THARGOID_LOOK, "Thargoid", "On the surface"),
    "thargoid-coral": ("Coral trees, coral roots and spear roots.",
                       _THARGOID + "Coral trees and roots spread round the worlds they took in the last war: living "
                                   "machinery nobody fully understands.", _THARGOID_LOOK, "Thargoid", "On the surface"),
    "thargoid-spires": ("Thargoid spires, rising from the ground.",
                        _THARGOID + "Spires are the towers they raised on the worlds they took.", _THARGOID_LOOK,
                        "Thargoid", "On the surface"),
    "thargoid-wrecks": ("Wrecked Thargoid ships.",
                        _THARGOID + "Their wrecks lie where they fell, some from old battles, some from the last war.",
                        _THARGOID_LOOK, "Thargoid", "On the surface"),
    "thargoid-devices": ("Thargoid pods, uplinks and generators.",
                         _THARGOID + "Pods, uplinks, devices and caustic generators are the machinery of their sites.",
                         _THARGOID_LOOK, "Thargoid", "On the surface"),
    "green-giant": ("A gas giant that glows green. Nobody quite knows why.",
                    "Now and then a gas giant glows green, and the scanner can't say why: to it, the giant's ordinary. "
                    "Only a Codex entry marks one, which makes them the hardest find in the binder to plan for.",
                    "Luck, mostly: look at every gas giant you pass.", "Planet", "In orbit"),
}

# -- landmarks: key -> (face, codex, where to look; light years from Sol when known, permit needed) -------------------
LANDMARKS = {
    "sirius": ("The brightest star in Earth's night sky.",
               "Sirius is a pair, a bright A star and a white dwarf, 8.6 light years from Sol. Today it's the seat of "
               "the Sirius Corporation, and you need a permit to go in.", "8.6 ly from Sol. A permit is needed.",
               8.6, True),
    "vega": ("A bright star of Earth's summer nights.",
             "Vega, 25 light years from Sol, was Earth's pole star twelve thousand years ago and will be again. A "
             "bright A star circled by a disc of dust.", "25 ly from Sol.", 25, False),
    "canopus": ("The second brightest star in Earth's night sky.",
                "Canopus is a white giant some 300 light years from Sol. Old spacecraft steered by it, and its light "
                "still reaches Earth brighter than any star but Sirius.", "About 300 ly from Sol.", 310, False),
    "deciat": ("Home of Farseer Inc.",
               "Deciat is home to Felicity Farseer and Farseer Inc. She has tuned more frame shift drives than anyone, "
               "and she's the first engineer most pilots meet.", "Close to the Bubble's middle.", None, False),
    "ceos": ("One end of the long passenger runs of old.",
             "Ceos and its neighbour Sothis were famous for long-haul passenger missions to distant beacons: a "
             "fortune a trip, in their day, for a pilot with a big enough ship.", "Next door to Sothis.", None, False),
    "sothis": ("Ceos's partner on the long passenger runs.",
               "Sothis and Ceos sent pilots on the long passenger runs of their heyday, and Sothis was where the "
               "Robigo run ended.", "Next door to Ceos.", None, False),
    "robigo": ("The prison mines, and the smugglers' run.",
               "Robigo Mines is a prison colony, and where the Robigo run began: smuggling missions to Sothis that paid "
               "well for a fast, quiet ship.", "A few jumps from Sothis.", None, False),
    "alioth": ("The capital of the Alliance.",
               "Alioth is the capital of the Alliance of Independent Systems, the youngest of the three powers, about "
               "82 light years from Sol. A permit is needed to go in.", "About 82 ly from Sol. A permit is needed.",
               82, True),
    "hutton": ("Nearly a quarter of a light year from its star. They give you a mug.",
               "Hutton Orbital orbits Proxima Centauri, a quarter of a light year from where you drop in at Alpha "
               "Centauri: about an hour in supercruise. Those who make it can buy the famous Hutton mug.",
               "Alpha Centauri, 4.4 ly from Sol. Bring a book.", 4.4, False),
    "maia": ("A sister of the Pleiades.",
             "Maia is one of the Pleiades, the Seven Sisters, about 400 light years from Sol, lit blue by its nebula. "
             "The Pleiades are where humanity met the Thargoids again, after a century of quiet.",
             "The Pleiades, about 400 ly from Sol.", 380, False),
    "merope": ("A sister of the Pleiades, in her own reflection nebula.",
               "Merope lights the brightest of the Pleiades' reflection nebulae. On one of its moons explorers found "
               "the first Thargoid barnacle, and the Thargoid story began again.", "The Pleiades, about 400 ly from "
                                                                                     "Sol.", 380, False),
    "witch-head": ("A reflection nebula with a witch's profile, near Rigel.",
                   "The Witch Head Nebula is a cloud of dust lit by Rigel; from Earth it looks like a witch in "
                   "profile. Its stars lie in the Witch Head Sector, a favourite first trip out of the Bubble.",
                   "Towards Rigel and Orion.", None, False),
    "synuefe": ("Where many of the Guardians' ruins lie.",
                "The Synuefe sectors, several hundred light years from Sol, are where the Guardians left many of their "
                "ruins and structures, and where most of what's known of them was found.",
                "Any Synuefe system will do; the Guardian sites are a bonus.", None, False),
    "sol": ("Humanity's home, behind a Federation permit.",
            "Sol is where it all started: Earth, Mars and the rest, the capital of the Federation, behind a Federation "
            "permit. Every distance in the galaxy is measured from here.", "A Federation permit is needed.", 0, True),
    "achenar": ("The capital of the Empire.",
                "Achenar is the capital of the Empire, about 139 light years from Sol: palaces, senators and a permit "
                "at the door.", "About 139 ly from Sol. A permit is needed.", 139, True),
    "shinrarta": ("Home of the Pilots Federation.",
                  "Shinrarta Dezhra, the Founders' World, is the Pilots Federation's home. Only pilots ranked Elite, or "
                  "with a permit earned some other way, may go in.", "Earn an Elite rank, then go in.", None, True),
    "jameson": ("The Pilots Federation's station in Shinrarta Dezhra.",
                "Jameson Memorial is named for Commander John Jameson, a hero of the first war with the Thargoids. "
                "Its shipyard and outfitting sell almost everything there is, to the pilots allowed in.",
                "In Shinrarta Dezhra: an Elite rank opens the door.", None, True),
    "eta-carinae": ("A hypergiant in the Carina Nebula, 7,500 light years out.",
                    "Eta Carinae is a pair of huge stars wrapped in the Homunculus, the cloud thrown off in the Great "
                    "Eruption of 1843, when it briefly became the second brightest star in Earth's sky.",
                    "About 7,500 ly from Sol, in the Carina Nebula.", 7500, False),
    "lave": ("Where the old charts began.",
             "Lave was the first system many pilots of the old Cobras ever saw, and Lave Station still stands. Its "
             "neighbours, Leesti, Diso, Zaonce and Riedquat, are the Old Worlds.", "The Old Worlds, near the Bubble.",
             None, False),
    "colonia": ("The frontier colony, 22,000 light years from Sol.",
                "Colonia began as a mining outpost, Jaques Station, 22,000 light years from Sol, and grew into a "
                "colony of its own: the largest human settlement beyond the Bubble.",
                "About 22,000 ly from Sol: the Colonia Highway's neutron stars help.", 22000, False),
    "explorers-anchorage": ("The station at the galaxy's core.",
                            "Explorer's Anchorage stands near the galactic core in Stuemeae FG-Y d7561: a port where "
                            "explorers can rest, repair and sell their data a very long way from home.",
                            "Stuemeae FG-Y d7561, near the core.", None, False),
    "great-annihilator": ("A black hole close to the galactic centre.",
                          "The Great Annihilator is a black hole near the galactic centre, named for the light given off "
                          "when matter and antimatter meet around it.", "Near the galactic core.", None, False),
    "sagittarius": ("The black hole at the centre of the galaxy.",
                    "Sagittarius A* is the supermassive black hole at the heart of the galaxy, about 25,900 light years "
                    "from Sol: four million suns' worth of gravity, with the galaxy turning round it.",
                    "About 25,900 ly from Sol, at the core.", 25900, False),
    "beagle-point": ("The far side of the galaxy, 65,000 light years from Sol.",
                     "Beagle Point is the far rim: about 65,000 light years from Sol. Named after HMS Beagle, Darwin's "
                     "ship, it's the goal of every great expedition.", "About 65,000 ly from Sol, beyond the core.",
                     65300, False),
}

# -- ships: hull key -> (face, codex, where to look) ------------------------------------------------------------------
_YARD = "Sold at most shipyards."
SHIPS = {
    "adder": ("A small hull with room for a second seat.",
              "Zorgon Peterson's Adder has been in service for centuries: a light multipurpose ship, a step up from "
              "the Sidewinder for traders and explorers on a budget.", _YARD),
    "alliance-challenger": ("The Chieftain's armoured, heavier-gunned sibling.",
                            "Lakon built the Challenger for the Alliance: slower than the Chieftain but tougher, with "
                            "more guns. A brawler for close work.", "Alliance shipyards."),
    "alliance-chieftain": ("The Alliance's agile medium fighter.",
                           "The Chieftain was Lakon's first ship for the Alliance: a nimble, hard-hitting medium combat "
                           "ship that turns better than its size suggests.", "Alliance shipyards."),
    "alliance-crusader": ("An Alliance fighter carrier, with room for a wing.",
                          "The Crusader trades some of the Chieftain's agility for a fighter bay and more seats, so a "
                          "crew can fly with it.", "Alliance shipyards."),
    "anaconda": ("The great all-rounder: explorer, warship, freighter.",
                 "Faulcon DeLacy's Anaconda has been the big ship to aspire to since the oldest charts: heavy, slow to "
                 "turn, and fit to be built for almost anything, from deep exploration to war.", _YARD),
    "anaconda-mkii": ("The Anaconda, rebuilt for a new century.",
                       "Faulcon DeLacy's modern take on its most famous hull: more mass, more power, and the same habit "
                       "of becoming whatever its owner needs.", _YARD),
    "asp-explorer": ("The explorer's classic: long legs and a big canopy.",
                     "Lakon's Asp Explorer has carried more explorers to the core than most ships: a long jump range, "
                     "room for scanners, and a canopy made for looking out.", _YARD),
    "asp-scout": ("The Asp's lighter, nimbler cousin.",
                  "The Asp Scout trades range and room for agility: a small, quick Lakon for pilots who'd rather turn "
                  "than haul.", _YARD),
    "beluga-liner": ("A luxury liner for passengers who pay well.",
                     "Saud Kruger's Beluga carries passengers in comfort: huge, graceful and slow, with the cabin space "
                     "of a hotel.", _YARD),
    "cobra-mk-iii": ("The legend: fast, tough and good at everything.",
                     "Faulcon DeLacy's Cobra Mk III is one of the most famous hulls ever built: a small, fast all-rounder "
                     "that has carried traders, bounty hunters and explorers for generations.", _YARD),
    "cobra-mk-iv": ("A heavier, roomier Cobra, and a rarer sight than the Mk III.",
                    "The Cobra Mk IV is bigger and slower than the Mk III, with more room for cargo and modules. Few "
                    "pilots own one, which makes it a curiosity at any dock.", "Rarely sold: few pilots can buy one."),
    "cobra-mk-v": ("The newest Cobra, quick and well armed.",
                   "The Mk V brings the Cobra line up to date: a small ship with three seats, quick and well armed.",
                   _YARD),
    "copperhead": ("A smuggler's ship, built not to be noticed.",
                   "Faulcon DeLacy's Copperhead hides its engines and heat vents under plating to run cool, and carries "
                   "modules of its own that keep a hold's contents from a scan. It lands on a medium pad.",
                   "Early access for ARX at first; shipyards after."),
    "diamondback-scout": ("A small ship that runs cool.",
                          "Lakon's Diamondback Scout is built to keep its heat down, which suits pilots who need to stay "
                          "hidden, or to fight with heat-hungry weapons.", _YARD),
    "diamondback-explorer": ("A small ship with a very long jump.",
                             "The Diamondback Explorer, the DBX to its pilots, packs a long jump range and a big fuel "
                             "tank into a small, cool-running hull: a favourite for long trips on a budget.", _YARD),
    "dolphin": ("A small, elegant passenger ship.",
                "Saud Kruger's Dolphin is a small liner for passengers who want comfort on a short trip: quiet, pretty "
                "and quicker than it looks.", _YARD),
    "eagle-mk-ii": ("A light, nimble fighter.",
              "Core Dynamics' Eagle is a light fighter, cheap and agile: many pilots' first taste of combat.", _YARD),
    "caspian-explorer": ("Zorgon Peterson's large explorer.",
                         "A large ship built for long journeys: room for a crew and the gear to take them far from "
                         "home.", _YARD),
    "federal-assault-ship": ("A Federal Navy warship built to fight.",
                             "Core Dynamics' Federal Assault Ship is the Dropship made for combat: more agile and better "
                             "shielded, sold to pilots ranked Chief Petty Officer in the Federal Navy.",
                             "Federal shipyards: Federal Navy rank Chief Petty Officer."),
    "federal-corvette": ("The Federal Navy's heaviest ship you can own.",
                         "The Corvette is Core Dynamics' great warship: enormous firepower and a fighter bay, sold only "
                         "to pilots ranked Rear Admiral in the Federal Navy.",
                         "Federal shipyards: Federal Navy rank Rear Admiral."),
    "federal-dropship": ("A tough Federal troop carrier.",
                         "The Dropship was built to carry troops into battle; pilots use its armour for fighting and its "
                         "room for cargo.", "Federal shipyards: Federal Navy rank Midshipman."),
    "federal-gunship": ("A slow, heavily armed Federal warship.",
                        "The Gunship carries more guns than its siblings, and a fighter bay, at the cost of speed.",
                        "Federal shipyards: Federal Navy rank Ensign."),
    "fer-de-lance": ("A fast, deadly combat ship.",
                     "Zorgon Peterson's Fer-de-Lance is the classic duellist: a medium hull with a huge weapon and the "
                     "shields to match, a bounty hunter's dream since the old days.", _YARD),
    "hauler": ("A small, cheap cargo hauler.",
               "The Hauler does one thing: it carries cargo cheaply. Zorgon Peterson's little freighter has started "
               "more trading careers than any other ship.", _YARD),
    "imperial-clipper": ("Fast, beautiful and very Imperial.",
                         "Gutamaya's Clipper is the Empire's statement ship: big, fast and elegant, sold to pilots ranked "
                         "Baron in the Imperial Navy.", "Imperial shipyards: Imperial Navy rank Baron."),
    "corsair": ("Gutamaya's medium ship, quick and sleek.",
                "The Corsair is a medium Gutamaya hull: quick and sleek, in the Imperial style.", _YARD),
    "imperial-courier": ("A small, fast Imperial fighter.",
                         "The Courier is Gutamaya's small ship: quick, and shielded far beyond its size. Sold to pilots "
                         "ranked Master in the Imperial Navy.", "Imperial shipyards: Imperial Navy rank Master."),
    "imperial-cutter": ("The Empire's mightiest ship you can own.",
                        "The Cutter is Gutamaya's biggest hull: fast for its size, with vast room for cargo or guns, "
                        "sold only to pilots ranked Duke in the Imperial Navy.",
                        "Imperial shipyards: Imperial Navy rank Duke."),
    "imperial-eagle": ("The Empire's light fighter.",
                       "Gutamaya's take on the Eagle: lighter, faster and better dressed, in the Imperial style.",
                       "Imperial shipyards."),
    "keelback": ("A tough trader with a fighter bay.",
                 "Lakon's Keelback is an armoured Type-6 with a fighter bay: built for traders who expect trouble.",
                 _YARD),
    "kestrel-mk-ii": ("A compact Core Dynamics fighter.",
                      "A small Core Dynamics combat ship, quick and heavily armed for its size.", _YARD),
    "krait-mk-ii": ("A medium fighter with a bay for fighters and room for a crew.",
                    "Faulcon DeLacy's Krait Mk II is a versatile medium ship: fast, well armed, with a fighter bay and "
                    "three seats.", _YARD),
    "krait-phantom": ("The Krait, stripped for range.",
                      "The Phantom drops the Krait's fighter bay for a lighter hull and a longer jump: the explorer's "
                      "Krait.", _YARD),
    "mamba": ("A fast, hard-hitting combat ship.",
              "Zorgon Peterson's Mamba is the Fer-de-Lance's racing cousin: quicker in a straight line, with a big gun "
              "of its own.", _YARD),
    "mandalay": ("A medium explorer with long legs.",
                 "The Mandalay is Zorgon Peterson's medium explorer: a long jump range in a sleek hull, built for pilots "
                 "heading out into the black.", _YARD),
    "lynx-highliner": ("A medium passenger ship.",
                       "Zorgon Peterson's Lynx Highliner carries passengers in style, and it fits a medium pad.", _YARD),
    "orca": ("A fast luxury liner.",
             "Saud Kruger's Orca is the quick liner: sleek and fast, for passengers who want to arrive sooner.", _YARD),
    "panther-clipper-mk-ii": ("A giant freighter.",
                              "Zorgon Peterson's Panther Clipper Mk II is a huge freighter, with more room for cargo than "
                              "almost any other ship.", _YARD),
    "python": ("The medium all-rounder.",
               "Faulcon DeLacy's Python was long the biggest ship that lands on a medium pad: a workhorse for traders, "
               "miners and fighters alike.", _YARD),
    "python-mk-ii": ("The Python, rebuilt for combat.",
                     "The Python Mk II reworks the classic hull into a combat ship: quicker, harder-hitting, still on a "
                     "medium pad.", _YARD),
    "sidewinder": ("Where almost every pilot starts.",
                   "Faulcon DeLacy's Sidewinder is the ship most commanders first flew: small, cheap and forgiving.",
                   _YARD),
    "type-10-defender": ("Lakon's heavy warship.",
                         "The Type-10 Defender is the Type-9 made into a warship, built with the Alliance against the "
                         "Thargoids: slow, enormous and bristling with hardpoints.", _YARD),
    "type-11-prospector": ("Lakon's mining ship.",
                           "The Type-11 Prospector is built to mine: a medium hull with room for the refinery and the "
                           "limpets a long session needs.", _YARD),
    "type-6-transporter": ("A small freighter for a medium pad.",
                           "Lakon's Type-6 is the next step up from the Hauler: cheap, roomy and quick for a trader.",
                           _YARD),
    "type-7-transporter": ("A big freighter on a budget.",
                           "The Type-7 is Lakon's budget large freighter: lots of cargo room for the price, though it "
                           "needs a large pad.", _YARD),
    "type-8-transporter": ("A medium freighter, built to carry the most.",
                           "The Type-8 is Lakon's medium freighter, carrying more than other ships that fit a medium "
                           "pad.", _YARD),
    "type-9-heavy": ("The great freighter: slow, huge and full.",
                     "Lakon's Type-9 Heavy carries an enormous hold, turns like a station and needs a large pad: the "
                     "trader's classic big ship.", _YARD),
    "viper-mk-iii": ("A fast fighter, the police's choice.",
                     "Faulcon DeLacy's Viper Mk III is fast and agile, the workhorse of system security across the "
                     "Bubble.", _YARD),
    "viper-mk-iv": ("A tougher, roomier Viper.",
                    "The Viper Mk IV is heavier than the Mk III: slower, but with more room and more armour.", _YARD),
    "vulture": ("A small heavy fighter with two big guns.",
                "Core Dynamics' Vulture is a heavy fighter: only two hardpoints, but large ones, and the agility to put "
                "them on target.", _YARD),
}

# -- regions: name -> (face, codex) and the region's distances: nearest edge from Sol, its middle from Sol, its
#    middle from the core (light years) and its share of the galaxy's area (%), from the Codex region raster. --------
REGIONS = {
    "Galactic Centre": ("The galaxy's heart, where Sagittarius A* turns and the stars crowd close.",
                        "The crowded, warm bulge round Sagittarius A*, where stars sit closer together than anywhere "
                        "else. Explorer's Anchorage keeps a light on here for travellers."),
    "Empyrean Straits": ("A narrow way beside the core, named for the highest heaven.",
                         "The Empyrean was the highest heaven of the old cosmologies, and these straits lie close beside "
                         "the core, bright with the bulge's light."),
    "Ryker's Hope": ("Just past the galaxy's heart, on its far side.",
                     "A region on the core's far side: past the bulge, before the dark of the outer galaxy. Most pilots "
                     "who see it are on their way to somewhere further."),
    "Odin's Hold": ("Beside the core, named for the one-eyed king of the Norse gods.",
                    "Odin was the all-father of the Norse gods, and his hold lies beside the core, rich in old, dense "
                    "star fields."),
    "Norma Arm": ("The spiral arm between the Bubble and the core.",
                  "The Norma Arm is named for the constellation Norma, the carpenter's square. It lies between the "
                  "Bubble and the core, a stretch every core run crosses."),
    "Arcadian Stream": ("A long stream of stars past the core, named for the poets' green idyll.",
                        "Arcadia was the poets' perfect countryside. The Arcadian Stream is a long band of stars beside "
                        "the core, on the way out to the galaxy's far side."),
    "Izanami": ("Beyond the core, named for the goddess of creation and death.",
                "Izanami made the world in Japanese myth and then ruled the land of the dead. Her region lies beyond the "
                "core, on the long road to the far rim."),
    "Inner Orion-Perseus Conflux": ("Where the Orion and Perseus arms meet, close by the core.",
                                    "Here the Orion and Perseus arms run together, on the side nearest the core: a "
                                    "crossroads of the galaxy's structure."),
    "Inner Scutum-Centaurus Arm": ("Colonia's home, some 22,000 light years from Sol.",
                                   "The inner reaches of the great Scutum-Centaurus arm. Colonia lies here, 22,000 light "
                                   "years from Sol, and so do the busy lanes that serve it."),
    "Norma Expanse": ("The open reaches beside the Norma Arm, coreward of the Bubble.",
                      "A broad expanse beside the Norma Arm, between the Bubble and the core: wide, rich and lightly "
                      "travelled."),
    "Trojan Belt": ("Past the core, named like the asteroids that share Jupiter's orbit.",
                    "Trojan asteroids share a planet's orbit, ahead and behind it. The Trojan Belt lies past the core, "
                    "on the galaxy's far side."),
    "The Veils": ("Far beyond the core, hidden from the Bubble behind the galaxy's heart.",
                  "The Veils lie past the core, far out on the galaxy's far side: thinly travelled, and a long way from "
                  "any port."),
    "Newton's Vault": ("A vault of stars behind the core, far from any light of home.",
                       "Isaac Newton gave us gravity's law, and his vault lies beyond the core, on the galaxy's far "
                       "side."),
    "The Conduit": ("A long channel of stars on the far side of the core.",
                    "The Conduit runs out beyond the core towards the far rim: one of the long, quiet ways to the edge."),
    "Outer Orion-Perseus Conflux": ("Where the Orion and Perseus arms meet again, further out.",
                                    "The outer meeting of the Orion and Perseus arms, beyond the inner conflux, on the "
                                    "way round the galaxy."),
    "Orion-Cygnus Arm": ("The arm of Orion and the Swan, curving coreward from our spur.",
                         "The Orion-Cygnus arm is another name for the arm Sol sits in; this region is its far stretch, "
                         "well beyond the Bubble."),
    "Temple": ("Coreward of the Bubble, and quieter than its name.",
               "Temple lies between the Bubble and the inner arms: a quiet region most core runs skirt."),
    "Inner Orion Spur": ("The Bubble: humanity's home, and every journey's start.",
                         "Sol and every inhabited system round it sit in the Inner Orion Spur. Almost every commander "
                         "starts here, which makes it the commonest card in the set."),
    "Hawking's Gap": ("A gap between the arms, named for Stephen Hawking.",
                      "Stephen Hawking taught us how black holes glow. His gap is a darker stretch beside the Bubble, "
                      "between the brighter arms."),
    "Dryman's Point": ("Level with the core, out toward the galaxy's edge.",
                       "Dryman's Point lies a long way out from the Bubble, past the inner arms: a region for pilots "
                       "who've already come a long way."),
    "Sagittarius-Carina Arm": ("The arm named for the Archer and the Keel.",
                               "The Sagittarius-Carina arm takes its name from two of Earth's constellations, the Archer "
                               "and the ship's Keel; this region is its far reach."),
    "Mare Somnia": ("The Sea of Sleep, far past the core, where the stars thin.",
                    "Mare Somnia is Latin for the sea of sleep: a wide, dim stretch on the galaxy's far side, a very "
                    "long way from home."),
    "Acheron": ("Named for the river of woe, far past the core.",
                "In Greek myth the Acheron was the river of woe the dead crossed. This region lies on the galaxy's far "
                "rim: few go, fewer come back the same."),
    "Formorian Frontier": ("Straight past the core, named for the giants of Irish myth.",
                           "The Fomorians were the giants of the old Irish tales, beings of the sea and the dark. Their "
                           "frontier lies far beyond the core, at the galaxy's outer edge."),
    "Hieronymus Delta": ("A delta of stars at the galaxy's far edge.",
                         "Hieronymus Delta fans out at the galaxy's far edge, past the core: deep-space country."),
    "Outer Scutum-Centaurus Arm": ("The great arm's far end, curling round the far side.",
                                   "The outer reaches of the Scutum-Centaurus arm, sweeping round the far side of the "
                                   "galaxy: vast, and very far from Sol."),
    "Outer Arm": ("The outermost of the galaxy's arms, wide and lonely.",
                  "The Outer Arm is the last of the spiral arms, wrapped round the rest: thin starlight, and a long way "
                  "between ports."),
    "Aquila's Halo": ("Named for the Eagle, out at the galaxy's edge.",
                      "Aquila is the Eagle of Earth's sky. Its halo lies at the galaxy's edge, where the arms thin out "
                      "into the dark."),
    "Errant Marches": ("Borderlands that wander out to the galaxy's rim.",
                       "Marches is an old word for borderlands. The Errant Marches are a huge region at the galaxy's "
                       "rim: the widest card in the set."),
    "Perseus Arm": ("The great arm beyond ours, named for the hero.",
                    "The Perseus Arm is the major spiral arm outside our own, named for the hero of Greek myth."),
    "Formidine Rift": ("A dark rift past the Bubble, out toward the rim.",
                       "The Formidine Rift is a dark gap between the arms, beyond the Bubble. It has long been the "
                       "subject of explorers' rumours."),
    "Vulcan Gate": ("Named for the god of the forge, out toward the rim.",
                    "Vulcan was the Roman god of fire and the forge. His gate lies out towards the galaxy's rim, a "
                    "long way from the Bubble."),
    "Elysian Shore": ("Named for the fields of the blessed, and close to home.",
                      "Elysium was where the blessed rested, in Greek myth. Its shore lies close to the Bubble: one of "
                      "the easiest first trips out."),
    "Sanguineous Rim": ("The blood-red rim, out behind the Bubble.",
                        "Sanguineous means blood-red. The rim lies close to the Bubble, rimward: one of the nearest "
                        "regions to home."),
    "Outer Orion Spur": ("Our own spur's far end, a short trip from the Bubble.",
                         "The Outer Orion Spur carries on past the Bubble, the rest of the spur humanity lives in."),
    "Achilles's Altar": ("Named for the hero of Troy, out past the Bubble's flank.",
                         "Achilles was the great hero of the war at Troy. His altar lies in the outer galaxy, well "
                         "beyond the Bubble."),
    "Xibalba": ("Named for the Maya underworld, out at the rim.",
                "Xibalba was the Maya underworld, the place of fear. This region lies far out towards the galaxy's "
                "rim."),
    "Lyra's Song": ("Named for the lyre, out on the galaxy's edge.",
                    "Lyra is the lyre of Orpheus, whose song could charm the dead. Its region lies out towards the "
                    "galaxy's edge."),
    "Tenebrae": ("Latin for darkness: the galaxy's dark edge.",
                 "Tenebrae means darkness, and the region lives up to it: far out, with thin starlight."),
    "The Abyss": ("The galaxy's far side: Beagle Point lies here.",
                  "The Abyss is the galaxy's far edge, past the core and out to the rim. Beagle Point is here, 65,000 "
                  "light years from Sol: the end of the road for most expeditions."),
    "Kepler's Crest": ("Named for Johannes Kepler, on the rim behind the Bubble.",
                       "Johannes Kepler worked out how planets move. His crest lies rimward of the Bubble, in the outer "
                       "galaxy."),
    "The Void": ("Where the stars give out, at the galaxy's farthest edge.",
                 "The Void lies at the galaxy's far edge, beyond the arms: fewer stars, longer jumps, and a great deal "
                 "of nothing."),
}
REGION_STATS = {
    "Galactic Centre": (23600, 27200, 1300, 0.4), "Empyrean Straits": (18600, 25800, 3500, 1.4),
    "Ryker's Hope": (29700, 34400, 8600, 1.0), "Odin's Hold": (17300, 25600, 6300, 1.2),
    "Norma Arm": (13600, 16300, 9600, 0.7), "Arcadian Stream": (16500, 32200, 11200, 2.7),
    "Izanami": (33000, 37200, 12200, 1.2), "Inner Orion-Perseus Conflux": (25400, 31000, 12500, 1.0),
    "Inner Scutum-Centaurus Arm": (8600, 16500, 13600, 1.4), "Norma Expanse": (8600, 21100, 15800, 2.7),
    "Trojan Belt": (30000, 37300, 20700, 1.5), "The Veils": (39700, 46600, 23300, 2.1),
    "Newton's Vault": (40100, 45400, 20000, 2.1), "The Conduit": (39900, 47100, 26300, 1.6),
    "Outer Orion-Perseus Conflux": (32200, 37700, 17800, 1.2), "Orion-Cygnus Arm": (19300, 25700, 18300, 1.3),
    "Temple": (10300, 15200, 20800, 0.8), "Inner Orion Spur": (0, 4500, 22300, 1.6),
    "Hawking's Gap": (5300, 19700, 23800, 2.7), "Dryman's Point": (27800, 37600, 29900, 2.5),
    "Sagittarius-Carina Arm": (38000, 47700, 33200, 2.5), "Mare Somnia": (45800, 58300, 39100, 4.2),
    "Acheron": (52000, 63600, 39900, 5.3), "Formorian Frontier": (47600, 54200, 28300, 3.4),
    "Hieronymus Delta": (49500, 58200, 34000, 2.3), "Outer Scutum-Centaurus Arm": (50700, 61900, 41100, 5.7),
    "Outer Arm": (31300, 42200, 30700, 3.3), "Aquila's Halo": (38900, 46700, 41200, 2.0),
    "Errant Marches": (15100, 31500, 38700, 6.2), "Perseus Arm": (26600, 34500, 23500, 1.5),
    "Formidine Rift": (8300, 17500, 39500, 3.8), "Vulcan Gate": (15300, 23000, 27100, 1.9),
    "Elysian Shore": (2100, 9300, 29100, 1.8), "Sanguineous Rim": (1500, 9300, 32200, 1.8),
    "Outer Orion Spur": (2300, 10300, 26200, 1.0), "Achilles's Altar": (12400, 21400, 34200, 1.9),
    "Xibalba": (20600, 33500, 44200, 3.6), "Lyra's Song": (25700, 32800, 36900, 1.9),
    "Tenebrae": (36500, 47600, 41500, 4.1), "The Abyss": (58500, 67000, 41100, 3.9),
    "Kepler's Crest": (8200, 18300, 42200, 4.2), "The Void": (46400, 56500, 43100, 2.8),
}
# A region's rarity: how far its nearest edge is from Sol (below each, the tier before it).
REGION_BANDS = ((1_000, "common"), (6_000, "uncommon"), (20_000, "rare"), (40_000, "epic"))
