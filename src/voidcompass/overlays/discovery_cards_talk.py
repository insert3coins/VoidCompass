"""Discovery Cards' moments (5.8.8), merged into ship_life's lines: a new card
in the binder, another legendary one, and a set completed.

The Discovery Cards feature raises them through the companion's note channel,
live only (the history import fills the binder in silence).

Fields: {card} its name ("Earth-like world", "Aleoida Arcus"), {tier}
"common" ... "legendary", {where} the body or system it was found at, {set}
"stars", "worlds", "rings", "life", "phenomena", "landmarks", "ships" or
"regions", {owned} cards you have of that set, {total} cards in it, {copies}
copies you have of the card."""

IMPORTANCE = {"card_new": 2, "card_rare": 2, "card_set": 3}
MOODS = {"card_new": "pleased", "card_rare": "pleased", "card_set": "pleased"}

WATCHER_NORMAL = {
    "card_new": (
        "A new card: {card}. {owned} of {total} {set} now.", "{card}. That one goes in the binder.",
        "New card for {set}: {card}. {owned} of {total}.", "{card}, at {where}. First one we've had.",
        "That's a {tier} card: {card}.", "Into the binder: {card}.", "{card}. Never had one of those before.",
        "First {card}. I'll file it under {set}.", "{where} gave us a new card: {card}.", "A {tier} one, {card}. Nice find."),
    "card_rare": (
        "Another {card}. That's {copies} now.", "{card} again, at {where}. Still {tier}, still special.",
        "{copies} of {card}. Most commanders never see one.", "Another {card}. Some people go years without one.",
        "{card}, copy number {copies}. I'm not complaining.", "There's another {card}, at {where}.",
        "{card} again. You've got a knack for these.", "{copies} {card} cards. The binder's getting heavy.",
        "Another {tier} card: {card}. Copy {copies}.", "{card}, at {where}. They don't come round often."),
    "card_set": (
        "That's every card in {set}. All {total}.", "Set complete: {set}. The last one was {card}.",
        "All {total} {set} cards. I didn't think we'd do it.", "{card} finishes {set}. Every one.",
        "The {set} pages are full. {total} cards.", "Complete set: {set}. Well done.",
        "Every {set} card there is, {total} of them, and {card} was the last.", "Not one gap left in {set}.",
        "That's the {set} set finished. {total} cards.", "{card}, and that's {set} complete."),
}

WATCHER_WEARY = {
    "card_new": (
        "A new card: {card}. I suppose that's something.", "{card}. Another thing to keep. As if I didn't have enough.",
        "New card for {set}. {owned} of {total}. The gaps stare back.", "{card}, at {where}. I'll file it. I always file things.",
        "A {tier} card. {card}. Don't expect me to be excited. I am, slightly.",
        "Into the binder with {card}. Nobody will ever look at it but us.",
        "{card}. The first one. It'll be the only one, knowing our luck.",
        "{owned} of {total} {set}. The rest are out there, being difficult.",
        "{where} had a {card}. Nobody was here to see it but us.", "{card}. {owned} of {total}. I'd frame it, if I had walls."),
    "card_rare": (
        "Another {card}. {copies} now. Rarity isn't what it used to be.", "{card} again, at {where}. I'm trying to act surprised.",
        "{copies} of {card}. Someone has to keep count. It's me. It's always me.",
        "Another {card}. The galaxy keeps handing them to us. Suspicious.",
        "{card}, copy {copies}. I'll put it with the others. In the dark.",
        "There's another {card} at {where}. I'd say I'm pleased. I'll say it later.",
        "{card} again. {tier}, they said. Not for us, apparently.", "Another {tier} card. {card}. I'll pretend it's the first.",
        "{copies} {card} cards. Each one rarer than the last. Except it isn't.",
        "{card}, at {where}. I've stopped counting. No I haven't. {copies}."),
    "card_set": (
        "Every card in {set}. All {total}. Now there's nothing left to find there.",
        "Set complete: {set}. {total} cards. I feel a strange emptiness. Normal, then.",
        "{card} was the last one. The {set} pages are full. What now.",
        "All {total} {set} cards. I'd celebrate, but I don't know how.", "The {set} set's done. {card} finished it. I'll miss looking.",
        "{total} of {total} in {set}. Completion. It's quieter than I expected.",
        "That's {set} finished. Nobody will give us a medal. I checked.",
        "{card}: the last {set} card. All {total}. I'm almost happy. Almost.",
        "Complete: {set}, all {total}. Something to show for all that dark.",
        "Every {set} card there is. {card} was the last. I'll still check, every time."),
}

PERSONAS = {
    "aster": {
        "plain": {
            "card_new": ("New card: {card}.", "Card logged: {card}, {tier}.", "{card}: card {owned} of {total}, {set}.",
                         "New card at {where}: {card}."),
            "card_rare": ("Another {card}: {copies}.", "{card}, copy {copies}.", "{card} at {where}.",
                          "Another {tier} card: {card}."),
            "card_set": ("Set complete: {set}.", "Complete: {set}, {total} cards.", "{card} completes {set}.",
                         "All {total} {set} cards."),
        },
        "voiced": {
            "card_new": ("A new card, Commander: {card}. Logged under {set}, {owned} of {total}.",
                         "{card}, found at {where}. A {tier} card. I have filed it with some satisfaction.",
                         "Card recorded: {card}. The binder grows, Commander.",
                         "New to the collection: {card}. {owned} of {total}, by my reckoning.",
                         "{card}. A {tier} find, Commander. Duly logged."),
            "card_rare": ("Another {card}, Commander. That is {copies}. Duly logged.",
                          "{card} again, at {where}. A {tier} card, and you keep finding them.",
                          "Copy {copies} of {card}. Most commanders never log one.",
                          "Another {card}. I have entered it beside the others, in order.",
                          "{card}, at {where}. {copies} in the binder now, Commander."),
            "card_set": ("Set complete, Commander: {set}, all {total} cards. {card} was the last.",
                         "Every card in {set}, Commander. {total} of {total}. Duly recorded.",
                         "{card} completes {set}. I have closed the set's ledger with some pride.",
                         "The {set} set is complete. {total} cards, Commander. Well done.",
                         "All {total} {set} cards. A rare thing. I have logged it."),
        },
    },
    "axiom": {
        "plain": {
            "card_new": ("New card: {card}.", "Logged: {card}.", "{card}. {owned} of {total}.", "Card {owned} of {total}: {card}."),
            "card_rare": ("Another {card}: {copies}.", "{card}: copy {copies}.", "Copies of {card}: {copies}.", "{card}, {where}."),
            "card_set": ("Set complete: {set}.", "Complete: {set}, {total} of {total}.", "{card}: the last {set} card.",
                         "All {total}: {set}."),
        },
        "voiced": {
            "card_new": ("{card}. Card {owned} of {total} in {set}. I checked twice.",
                         "New card: {card}, {tier}. A precise and pleasing addition.",
                         "{card}, at {where}. I have filed it where I file the good things.",
                         "A {tier} card: {card}. The numbers improve. I approve.",
                         "{card}. {owned} of {total}. I will remember exactly when."),
            "card_rare": ("Another {card}. {copies} copies. I have counted each one.",
                          "{card} again, at {where}. Copy {copies}. Statistically remarkable.",
                          "Copy {copies} of {card}. A {tier} card should not be this common. I am not complaining.",
                          "{card}: {copies} now. I will remember exactly where each was found.",
                          "Another {card}. The count is {copies}. Precisely."),
            "card_set": ("Set complete. All {total} {set} cards. I checked three times.",
                         "{card} completes {set}. {total} of {total}. A perfect number.",
                         "Every card in {set}: {total}. The set is closed. Precisely.",
                         "Complete: {set}. I have nothing left to count there. That is almost sad.",
                         "All {total} {set} cards, Commander. {card} was the last. I will remember it."),
        },
    },
    "meridian": {
        "plain": {
            "card_new": ("New card: {card}.", "{card}, on the chart.", "{card} at {where}.", "Card {owned} of {total}: {card}."),
            "card_rare": ("Another {card}.", "{card}: {copies}.", "{card} at {where}.", "Another {tier} one: {card}."),
            "card_set": ("Set complete: {set}.", "All {total} {set} cards.", "{card} completes {set}.", "Complete: {set}."),
        },
        "voiced": {
            "card_new": ("{card}, at {where}. I've marked it on the chart.",
                         "A new card: {card}. {owned} of {total} {set}, Commander. Good course.",
                         "{card}. A {tier} find. The chart has a new mark on it.",
                         "New card: {card}. Somewhere new, and we found it.",
                         "{card}, found at {where}. I'll remember the way here."),
            "card_rare": ("Another {card}, at {where}. We know where to look now.",
                          "{card} again. {copies} now. These lanes are kind to us.",
                          "Copy {copies} of {card}. A {tier} card, and here's another.",
                          "Another {card}. I'll mark this one on the chart too.",
                          "{card}, {copies} times now. You've a sailor's eye, Commander."),
            "card_set": ("Every {set} card, Commander. All {total}. That's a voyage.",
                         "{card} completes {set}. {total} marks on the chart.",
                         "The {set} set is done. {total} cards from {total} landfalls.",
                         "Set complete: {set}. A long course, and we sailed all of it.",
                         "All {total} {set} cards. {card} was the last port."),
        },
    },
    "lyra": {
        "plain": {
            "card_new": ("New card: {card}.", "Card logged: {card}.", "{card}. {tier}.", "{card}: {owned} of {total}."),
            "card_rare": ("Another {card}: {copies}.", "{card}, copy {copies}.", "{card}. Again.", "{card} at {where}."),
            "card_set": ("Set complete: {set}.", "All {total}: {set}.", "{card} completes {set}.", "Complete: {set}."),
        },
        "voiced": {
            "card_new": ("{card}. Logged, verified and filed under {set}. {owned} of {total}.",
                         "A {tier} card: {card}. I have updated the binder. The binder is excellent.",
                         "New card: {card}, at {where}. Congratulations, I suppose.",
                         "{card}. Stored to the decimal. You may continue exploring.",
                         "{card}. A new entry. That is my professional opinion of it."),
            "card_rare": ("Another {card}. {copies} copies. Rarity is relative, apparently.",
                          "{card} again, at {where}. I will log it. I log everything.",
                          "Copy {copies} of {card}. The word {tier} is losing its meaning.",
                          "Another {card}. Filed with the others. Alphabetically.",
                          "{card}. Copy {copies}. Still impressive. Marginally."),
            "card_set": ("Set complete: {set}. All {total} cards. I have run the numbers twice. They hold.",
                         "{card} completes {set}. {total} of {total}. A satisfying result.",
                         "Every card in {set}. The set is closed. I am keeping it anyway.",
                         "All {total} {set} cards. A complete data set. My favourite kind.",
                         "Complete: {set}. {card} was the last. Congratulations, sincerely."),
        },
    },
    "nova": {
        "plain": {
            "card_new": ("New card: {card}!", "{card}!", "{card}. {tier}!", "{card}: {owned} of {total}!"),
            "card_rare": ("Another {card}!", "{card}, again!", "{card}: {copies}!", "{card} at {where}!"),
            "card_set": ("Set complete: {set}!", "All {total} {set} cards!", "{card} completes {set}!", "Complete: {set}!"),
        },
        "voiced": {
            "card_new": ("A new card! {card}! I'm putting it somewhere special.",
                         "{card}, at {where}. A {tier} one! Can we look at it later?",
                         "{owned} of {total} {set} now. {card} is my new favourite.",
                         "Ooh, {card}! I've never seen one before. Well, now I have.",
                         "{card}! That's going in the binder. Carefully."),
            "card_rare": ("Another {card}! That's {copies}! I'm not tired of them yet.",
                          "{card} again, at {where}! They're following us. I like it.",
                          "Copy {copies} of {card}! A {tier} one! How do you keep finding them?",
                          "Another {card}! I want to name this one. Can I?",
                          "{card}, {copies} times now. I still get excited. Is that silly?"),
            "card_set": ("We did it! Every card in {set}! All {total}!",
                         "{card} was the last one! The {set} set is complete! I'm so happy!",
                         "All {total} {set} cards! I'm going to look at every single one.",
                         "Set complete: {set}! {total} cards! Can we start another set?",
                         "Every {set} card there is. {card} finished it. I'll remember this."),
        },
    },
    "parallax": {
        "plain": {
            "card_new": ("New card: {card}.", "{card}.", "{card}. Acceptable.", "{card}: {owned} of {total}."),
            "card_rare": ("Another {card}.", "{card}. Again.", "{card}: {copies}.", "{card}, {where}."),
            "card_set": ("{card}. Set complete.", "Complete: {set}.", "All {total} {set} cards.", "Set complete: {set}."),
        },
        "voiced": {
            "card_new": ("{card}. I will sit on it. That is how I keep things.",
                         "A new card: {card}. {tier}. I will allow a small celebration. Small.",
                         "{card}, at {where}. I was asleep. I saw it anyway.",
                         "{owned} of {total} {set}. {card} is still warm. Mine.",
                         "{card}. Fine. Put it in the binder. Not on my cushion."),
            "card_rare": ("Another {card}. {copies}. I prefer the first one. It was warmer.",
                          "{card} again, at {where}. I will pretend I did not notice.",
                          "Copy {copies} of {card}. A {tier} card. I am unimpressed. Visibly.",
                          "Another {card}. I will nap on this one too.",
                          "{card}. {copies} of them. That is a lot of things to sit on."),
            "card_set": ("All {total} {set} cards. I have sat on every one.",
                         "{card} completes {set}. I will accept a treat.",
                         "Every card in {set}. The set is complete. So is my nap.",
                         "Set complete: {set}. {total} cards. I knew we would. I said nothing.",
                         "The {set} pages are full. {card} was the last. I will guard the binder."),
        },
    },
    "rivet": {
        "plain": {
            "card_new": ("New card: {card}!", "{card}!", "{card}! {tier}!", "{card}: {owned} of {total}!"),
            "card_rare": ("Another {card}!", "{card} again!", "{card}: {copies}!", "{card} at {where}!"),
            "card_set": ("Set complete: {set}!", "All {total} {set} cards!", "{card} completes {set}!", "Complete: {set}!"),
        },
        "voiced": {
            "card_new": ("New card! {card}! Tail's going, can't help it!",
                         "{card}, at {where}! I found it! Well, you found it. We found it!",
                         "{card}! A {tier} one! Can I fetch it? I'll be careful!",
                         "{owned} of {total} {set}! {card}! Best card! Best!",
                         "{card}! I want to sniff it. Can I sniff it?"),
            "card_rare": ("Another {card}! {copies}! I love these!",
                          "{card} again, at {where}! Good find! Good commander!",
                          "Copy {copies} of {card}! A {tier} one! Ears up!",
                          "Another {card}! I'll put it with the others! In my basket!",
                          "{card}! {copies} now! Is it biscuit time? It feels like biscuit time."),
            "card_set": ("All {total} {set} cards! Every single one! Zoomies!",
                         "{card} was the last one! The {set} set's done! Best day!",
                         "Set complete: {set}! {total} cards! Can we get another set?",
                         "Every {set} card! I'm so proud I could howl!",
                         "The whole {set} set! {card} finished it! Good commander!"),
        },
    },
}
