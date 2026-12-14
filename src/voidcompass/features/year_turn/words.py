"""The Turn of the Year in the crew's own words (5.9.1).

Every line is the companion's own. A look-back line is the first of its list whose figures the year has (each name in
``needs`` must be more than nothing); the last of each list needs nothing, for a quiet year. Fields are filled by
scene.fields: numbers come with commas, big ones in words ("1.2 million"), credits in words ("21.9 billion");
{x_s} is "s" unless x is one, {x_ies} "y" or "ies".
Never "ly" or "cr": these are spoken.
"""

# Said by whoever's on watch, to begin.
OPENINGS = {
    "turn": {
        "watcher": "It's nearly midnight, galactic standard. The crew asked to be here for it. So did I.",
        "aster": "Commander, it is a few minutes to midnight, galactic standard. The crew have assembled. I took the register.",
        "axiom": "Midnight, galactic standard, in a few minutes. The whole crew is here. I calculated that this happens once a year.",
        "meridian": "Eight bells soon, Commander. The year's last watch. The crew have come up to stand it with you.",
        "lyra": "It is almost midnight, galactic standard. The whole crew is on the bridge. I have never had a whole crew before.",
        "nova": "Commander, it's nearly midnight. Everyone's here. I asked if this was a tradition and they said it is now.",
        "parallax": "Midnight soon. The crew has gathered. I was already here. I am always already here.",
        "rivet": "Commander! It's nearly midnight! Everyone's here! I counted them twice!",
        "guest": "It's nearly midnight, Commander. The whole crew is here.",
    },
    "missed": {
        "watcher": "You missed the turn of the year, Commander. We didn't. We kept it for you.",
        "aster": "Welcome back, Commander. You were away for the turn of the year, so the crew held the ceremony over. It is in the log as postponed.",
        "axiom": "The year turned while you were away, Commander. We waited. It was the only way to have it together.",
        "meridian": "The year turned without you, Commander. The crew stood by the chart table anyway, and kept you a place.",
        "lyra": "Commander. The year changed while the ship was asleep. I logged the moment so we could have it properly now.",
        "nova": "You missed midnight! That's alright. We saved it. I didn't know you could save a midnight, but we did.",
        "parallax": "The year turned. You were not here. We waited, which cats do not do. Remember that.",
        "rivet": "You're back! The year changed and you weren't here! We waited! We're good at waiting! Mostly!",
        "guest": "The year turned while you were away, Commander. We waited for you.",
    },
    "asked": {
        "watcher": "You want to look back? Alright. Gather round, crew.",
        "aster": "A review of the year, Commander? I have the ledger open already.",
        "axiom": "A look back at the year. Excellent. I've been keeping figures.",
        "meridian": "Let's take a bearing on the year, then. Gather round, crew.",
        "lyra": "A look back at the year. I have every figure. Every single one.",
        "nova": "Oh, a look back! Can everyone say something? Everyone should say something.",
        "parallax": "A look back. Fine. I will allow it.",
        "rivet": "Look back? At the year? Yes! Everyone, look back!",
        "guest": "A look back at the year, then.",
    },
}

# Each one's own part of the year: (needs, line), the first that fits.
LOOK_BACK = {
    "meridian": (
        (("jumps", "furthest_ly", "furthest_system"),
         "{jumps} jump{jumps_s} this year, Commander, and {ly} light years in the log. The farthest we stood from Sol was "
         "{furthest_system}, {furthest_ly} light years out. A navigator's year, that."),
        (("jumps",), "{jumps} jump{jumps_s} and {ly} light years this year. Honest navigation, every one of them. I've charted worse years."),
        ((), "A quiet year on the charts, Commander. Hardly a jump. The black keeps. It'll be there in the new one."),
    ),
    "axiom": (
        (("discovered", "mapped", "codex"),
         "I count {discovered} world{discovered_s} that nobody had seen before you, {mapped} you were first to map, and "
         "{codex} new entr{codex_ies} in your Codex. I have checked these figures twice. They're good."),
        (("discovered",), "{discovered} first discover{discovered_ies} this year, Commander. Worlds nobody had seen before you. I find that "
                          "statistically delightful."),
        (("codex",), "{codex} new entr{codex_ies} in your Codex this year. The catalogue of everything grows by your hand."),
        ((), "No first discoveries this year. That leaves the whole unexplored galaxy for the next one. Roughly four hundred "
             "billion stars. I've started a list."),
    ),
    "aster": (
        (("earned", "payday", "ship_bought"),
         "The ledger, Commander: {earned} credits earned this year. The best single payday was {payday}, for "
         "{payday_what}. And we bought the {ship_bought}. Entered, audited, and frankly impressive."),
        (("earned", "payday"),
         "Ledger closed for the year: {earned} credits earned. The best single payday was {payday}, for {payday_what}. "
         "I have checked the arithmetic three times."),
        (("earned",), "{earned} credits earned this year. Modest, but every one of them accounted for."),
        ((), "The ledger shows no earnings this year. I've left the page open. Optimistically."),
    ),
    "lyra": (
        (("scooped", "deaths"),
         "I scooped {scooped} tonne{scooped_s} of starlight this year. We were destroyed {deaths} time{deaths_s}. I counted every rebuy. "
         "I have forgiven you for most of them."),
        (("scooped",), "{scooped} tonne{scooped_s} of fuel scooped this year, and not once did we run dry. Not once. I would like that noted."),
        (("deaths",), "We were destroyed {deaths} time{deaths_s} this year. Every time, I came back with you. That is what a ship's "
                      "computer is for."),
        (("engineering",), "{engineering} engineering roll{engineering_s} this year. The ship is better than she was. So am I."),
        ((), "A careful year. Full tanks, no rebuys. I have nothing to complain about, and I do enjoy complaining."),
    ),
    "nova": (
        (("species", "footfalls"),
         "You knelt beside life {species} time{species_s} this year, Commander, and you were first to walk on {footfalls} "
         "world{footfalls_s}. "
         "I've been keeping a list. It's my favourite list."),
        (("species",), "{species} sample{species_s} of life analysed this year. Every one of them alive somewhere nobody had looked. "
                       "I think that matters."),
        (("postcards",), "You took {postcards} picture{postcards_s} this year. I looked at all of them. Some of them twice. The ones "
                         "with rings, mostly."),
        (("footfalls",), "First footsteps on {footfalls} world{footfalls_s} this year. Nobody else will ever be first there. Just you."),
        ((), "This was my first year with all of you. I didn't know a year could hold so much. I'd like another, please."),
    ),
    "parallax": (
        (("landings",), "We landed on {landings} world{landings_s} this year. I approved of three of them. The warm ones."),
        (("docked",), "We docked {docked} time{docked_s} this year. I slept through most of them. It was a good year for sleeping."),
        ((), "A quiet year. Excellent. I slept through it, and I recommend it."),
    ),
    "rivet": (
        (("kills",), "We chased {kills} bad ship{kills_s} this year! And we caught them! Good commander! Good year!"),
        (("mined",), "We dug up {mined} tonne{mined_s} of rocks this year! Shiny ones! I helped! I barked at them!"),
        (("jumps",), "{jumps} jump{jumps_s}! Every single one went whoosh! I like whoosh!"),
        ((), "Best year ever! I don't remember the others, but this one was the best!"),
    ),
    # The Watcher has the last word.
    "watcher": (
        (("hours", "busiest_month"),
         "{hours} hour{hours_s} in the black together this year, Commander. {busiest_month} was the busiest. I watched all of "
         "it. I'd watch it again."),
        (("hours",), "{hours} hour{hours_s} in the black with you this year. I don't sleep, so I noticed every one."),
        ((), "We hardly flew this year. I waited. I'm good at waiting. It's most of what I am."),
    ),
}

# At midnight, or after it, one each, the one on watch last.
TOAST = {
    "meridian": "To {next_year}, Commander. Fair skies and short jumps.",
    "aster": "To {next_year}. May the ledger balance and the hull hold.",
    "axiom": "Happy {next_year}. I have already started counting.",
    "lyra": "Happy new year, Commander. Full tanks in {next_year}. I insist.",
    "nova": "Happy new year, everyone! Is this the part where we make a wish? I'm making one.",
    "parallax": "Happy new year. I will now sleep through the next one.",
    "rivet": "Happy new year! Woo! Happy new year! Sorry. Happy new year!",
    "watcher": "Happy {next_year}, Commander. Another year watched. I'm glad it was you.",
    "guest": "Happy {next_year}, Commander.",
}

# Asked for before the year is out: the one on watch, instead of the toast.
NOT_YET = {
    "watcher": "The year isn't done yet. When it turns, we'll be here.",
    "aster": "The year is not closed yet, Commander. I'll keep the ledger open until midnight.",
    "axiom": "There's still time left in the year. The figures may yet improve.",
    "meridian": "There's still some of the year left to sail, Commander. We'll stand the last watch together.",
    "lyra": "The year is not over. I will count every remaining second. I enjoy that.",
    "nova": "And when midnight comes, can we do this again? Properly? I'd like that.",
    "parallax": "The year is not over. Wake me when it is.",
    "rivet": "Is it midnight yet? No? Okay! Tell me when!",
    "guest": "And when the year turns, we'll be here.",
}

# Offering a resolution for the new year: {goal} as a phrase, {Goal} to start a sentence.
OFFER = {
    "meridian": "My resolution for us, Commander: {goal}.",
    "aster": "For the record, I propose a resolution: {goal}.",
    "axiom": "I've set us a target for the new year: {goal}. It's achievable. I checked.",
    "lyra": "My resolution: {goal}. I will be keeping count.",
    "nova": "Can I pick one? {Goal}. Is that a good one?",
    "watcher": "Mine's simple: {goal}.",
    "parallax": "My resolution: {goal}. You may thank me later.",
    "rivet": "Ooh! Ooh! {Goal}! That's mine! Can we?",
}

# After the offers, the one on watch.
CLOSING = {
    "watcher": "They're on the deck, Commander, on the companion page's YEAR tab. Say yes to the ones you want.",
    "aster": "The resolutions are filed on the companion page, under YEAR, Commander. Accept the ones you mean to keep.",
    "axiom": "The resolutions are on the companion page, under YEAR. Accept any you like. I'll track them.",
    "meridian": "They're on the companion page, Commander, under YEAR. Choose the ones you'll sail by.",
    "lyra": "The resolutions are on the companion page, under YEAR. Choose. I will keep count of the ones you choose.",
    "nova": "They're all on the companion page, under YEAR. You don't have to say yes to all of them. But you could.",
    "parallax": "The resolutions are on the companion page, under YEAR. Choose wisely. Or at all.",
    "rivet": "They're on the companion page! Under YEAR! Say yes! Say yes to mine!",
    "guest": "The resolutions are on the companion page, under YEAR.",
}

# A resolution kept, by the one who offered it.
KEPT = {
    "meridian": "Resolution kept, Commander: {goal}. Logged and charted.",
    "aster": "Resolution kept: {goal}. I've marked it in the ledger. In ink.",
    "axiom": "Target met: {goal}. I said it was achievable.",
    "lyra": "Resolution kept: {goal}. I said I would keep count. I kept count.",
    "nova": "We did it! {Goal}! I knew we would. Well, I hoped.",
    "watcher": "There. {Goal}. Done. I watched you do it.",
    "parallax": "{Goal}. Done. I had faith. Cats always have faith. Quietly.",
    "rivet": "We did it! {Goal}! Good commander! Best commander!",
}

# What each resolution asks, by its measure: a phrase that takes the target.
GOALS = {
    "ly": "travel {n} light years",
    "jumps": "make {n} jumps",
    "furthest": "reach {n} light years from Sol",
    "regions": "fly through {n} of the galaxy's regions",
    "discovered": "make {n} first discoveries",
    "mapped": "be first to map {n} worlds",
    "codex": "add {n} new entries to your Codex",
    "species": "analyse {n} samples of life",
    "footfalls": "be first to walk on {n} worlds",
    "postcards": "take {n} pictures of the galaxy",
    "earned": "earn {n} credits",
    "missions": "complete {n} missions",
    "scooped": "scoop {n} tonnes of fuel",
    "engineering": "make {n} engineering rolls",
    "hours": "spend {n} hours in the black together",
    "landings": "land on {n} worlds",
    "kills": "claim {n} bounties and bonds",
    "mined": "mine {n} tonnes",
}
