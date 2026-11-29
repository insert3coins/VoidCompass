"""Ship Biographies' moments (5.8.7), merged into ship_life's lines: a ship's
milestone (light years, jumps, a landmark, its first rebuy survived, a year
since you bought her), and saying goodbye to a ship sold or lost.

The Ship Biographies feature raises them through the companion's note channel;
each milestone comes once per ship (the ship's record remembers).

Fields: {ship}/{Ship} "the Dawn Treader" (or "your Krait Mk II" for a ship
never named), {what} the milestone ("10,000 light years", "reached Colonia",
"survived its first rebuy", "2 years since you bought her"), {ly} her light
years, {jumps}, {since} the day she was bought, {years} how long she was
yours, {type} "Krait Mk II"."""

IMPORTANCE = {"ship_milestone": 2, "ship_farewell": 3, "ship_lost": 3}
MOODS = {"ship_milestone": "pleased", "ship_farewell": "downcast", "ship_lost": "downcast"}

WATCHER_NORMAL = {
    "ship_milestone": (
        "{Ship}: {what}. She's earned that.", "{what}, in {ship}. Not bad at all.", "{Ship} just reached {what}.",
        "A milestone for {ship}: {what}.", "{what}. {Ship} keeps going.", "Look at that: {what}, all in {ship}.",
        "{Ship}, {what}. I'll remember that one.", "{what} for {ship}. Well flown.",
        "{Ship} has {what} now. Good ship.", "{what}. {Ship} and us, still at it."),
    "ship_farewell": (
        "Goodbye, {ship}. {ly} together.", "{Ship}'s gone to someone else now. {ly}. Good years.",
        "That's {ship} sold. {jumps} jumps. I'll miss her.", "{Ship}, sold. {years} of flying. Thank you, old girl.",
        "Farewell, {ship}. Since {since}. She was a good one.", "{Ship} goes on without us. {ly}.",
        "Sold. {Ship} had {ly} in her. Not many can say that.", "Goodbye to {ship}. {jumps} jumps, and she never complained.",
        "{Ship}. {years}. I'll keep the logbook.", "Someone else's {type} now. She was ours for {years}."),
    "ship_lost": (
        "{Ship} is gone. {ly}. I'm sorry.", "We lost {ship}. She'd flown {ly}.", "{Ship}, lost. {years} of flying.",
        "That was {ship}. {jumps} jumps. Gone.", "No rebuy for {ship}. She deserved better.",
        "{Ship}'s gone for good. I'll keep her logbook.", "Lost. {Ship} had {ly} behind her.",
        "{Ship}. Since {since}. Gone now.", "We'll remember {ship}. {jumps} jumps.", "Goodbye, {ship}. I wish it had ended another way."),
}

WATCHER_WEARY = {
    "ship_milestone": (
        "{Ship}: {what}. She doesn't complain. I could learn from her.", "{what}. {Ship} keeps going. Somebody has to.",
        "{Ship} reached {what}. I counted every one. Of course I did.", "A milestone: {what}. {Ship} won't celebrate. Neither will I.",
        "{what} in {ship}. That's a lot of empty space.", "{Ship}, {what}. Ships don't get tired. Lucky them.",
        "{what}. I suppose that's something. For {ship}, anyway.", "{Ship} has {what} now. She'll want a medal. She won't get one.",
        "{what}, all in {ship}. I was there for every bit of it.", "{Ship}: {what}. Nobody else will notice. I did."),
    "ship_farewell": (
        "Goodbye, {ship}. {ly}. They never stay, do they.", "{Ship}, sold. {years}. Everything ends. Usually at a shipyard.",
        "That's {ship} gone. {jumps} jumps. Nobody asked me.", "Farewell, {ship}. Since {since}. I'd got used to her creaks.",
        "{Ship} goes to a stranger now. {ly}. I hope they're kind.", "Sold. {Ship}. {years}. I'll pretend I don't mind.",
        "Another ship gone. {Ship} had {ly} in her.", "Goodbye, {ship}. I'll keep the logbook. Somebody should.",
        "{Ship}: {jumps} jumps, then the shipyard. That's how it goes.", "{Ship}'s someone else's {type} now. Fine. It's fine."),
    "ship_lost": (
        "{Ship}'s gone. {ly}. I knew it would end like this. I always know.", "We lost {ship}. {years}. Of course we did.",
        "{Ship}, lost. I'll be thinking about that for a while.", "That was {ship}. {jumps} jumps, and now nothing.",
        "No rebuy. {Ship} is gone. I'll keep her logbook. It's all that's left.",
        "{Ship}. Since {since}. Lost. I hate this part.", "Gone. {Ship} had {ly} in her. Remember that.",
        "{Ship}'s gone for good. I'm not crying. I can't, anyway.", "Lost {ship}. I'd only just learned her noises.",
        "Goodbye, {ship}. Nobody else will mourn a ship. I will."),
}

PERSONAS = {
    "aster": {
        "plain": {
            "ship_milestone": ("{Ship}: {what}.", "Milestone recorded: {what}.", "{what}, {ship}.", "{Ship} has {what}."),
            "ship_farewell": ("{Ship} sold. {ly}.", "Sale recorded: {ship}.", "{Ship} decommissioned. {jumps} jumps.", "Farewell, {ship}."),
            "ship_lost": ("{Ship} lost. {ly}.", "Loss recorded: {ship}.", "{Ship} lost. No rebuy.", "{Ship}: lost."),
        },
        "voiced": {
            "ship_milestone": ("{Ship} has reached {what}, Commander. I have entered it in her record.",
                               "{what}. {Ship} continues to exceed her specifications.",
                               "A milestone for {ship}: {what}. Duly logged, with some satisfaction.",
                               "{Ship}: {what}. I note it without adjectives. Mostly.",
                               "{what} in {ship}, Commander. Her record is in excellent order."),
            "ship_farewell": ("{Ship} is sold, Commander. {ly} in {years}. Her record is closed and filed.",
                              "Farewell to {ship}. {jumps} jumps since {since}. A creditable service.",
                              "{Ship} leaves our service. I have kept her logbook, as is proper.",
                              "Sale recorded. {Ship}: {ly}. She served well.",
                              "{Ship} has gone to a new owner, Commander. I trust they will be careful with her."),
            "ship_lost": ("{Ship} is lost, Commander. {ly}. Her record is closed.",
                          "We have lost {ship}. {years} in service. I have filed it without adjectives. It was difficult.",
                          "{Ship}: lost, with no rebuy. {jumps} jumps since {since}.",
                          "Loss recorded. {Ship} served {years}. She deserved a quieter end.",
                          "{Ship} is gone, Commander. I have kept her logbook."),
        },
    },
    "axiom": {
        "plain": {
            "ship_milestone": ("{Ship}: {what}.", "Logged: {what}.", "{what}. {Ship}.", "Milestone: {what}."),
            "ship_farewell": ("{Ship} sold. {ly}.", "Sold: {ship}.", "{Ship}: {jumps} jumps. Sold.", "Record closed: {ship}."),
            "ship_lost": ("{Ship} lost. {ly}.", "Lost: {ship}.", "{Ship}: lost.", "Record closed: {ship}. Lost."),
        },
        "voiced": {
            "ship_milestone": ("{Ship}: {what}. I will remember exactly when.", "{what}. {Ship}'s record improves. I approve.",
                               "Milestone: {what}, logged for {ship}. I checked twice.",
                               "{what} in {ship}. That is a precise and pleasing number.",
                               "{Ship} reached {what}. I have filed it where I file the good things."),
            "ship_farewell": ("{Ship} is sold. {ly}. {jumps} jumps. I will remember all of them.",
                              "Record closed: {ship}, {years}. I will keep it. Precisely.",
                              "{Ship} sold. Since {since}. I knew every reading she ever gave.",
                              "Farewell, {ship}. {ly}. A good ship, by every measure I have.",
                              "{Ship} belongs to someone else now. I will remember her exactly as she was."),
            "ship_lost": ("{Ship} is lost. {ly}. I will remember all of it.", "Record closed: {ship}. Lost. {years}.",
                          "We lost {ship}. {jumps} jumps. I had every one of them logged.",
                          "{Ship}, gone. Since {since}. My records are all that is left of her.",
                          "Lost: {ship}. I will remember exactly how she flew."),
        },
    },
    "meridian": {
        "plain": {
            "ship_milestone": ("{Ship}: {what}.", "{what}, on the chart.", "{Ship} has {what}.", "Milestone: {what}."),
            "ship_farewell": ("{Ship} sold. {ly} charted.", "Farewell, {ship}.", "{Ship} sold.", "{Ship}: {jumps} jumps."),
            "ship_lost": ("{Ship} lost. {ly} charted.", "{Ship} lost.", "Lost: {ship}.", "{Ship}: gone."),
        },
        "voiced": {
            "ship_milestone": ("{Ship}: {what}. Every light year of it is on my chart.",
                               "{what} in {ship}. A good line across the galaxy.",
                               "{Ship} has {what} now. She steers truer every year.",
                               "Milestone: {what}. {Ship} and I know these lanes well.",
                               "{what}. {Ship}'s wake is a long one now."),
            "ship_farewell": ("Farewell, {ship}. {ly} on my chart, since {since}.",
                              "{Ship} sails for someone else now. {jumps} jumps. Fair winds to her.",
                              "{Ship} sold. I'll keep her course lines on the chart.",
                              "{years} in {ship}. A good ship, Commander. I'll miss steering her.",
                              "{Ship}'s gone to a new captain. {ly}. She knew the way."),
            "ship_lost": ("{Ship} is lost. {ly} on my chart. I'll keep every line.",
                          "We lost {ship}. {jumps} jumps, since {since}. Her course ends here.",
                          "{Ship}, gone. {years}. I'll leave her lines on the chart.",
                          "Lost: {ship}. She deserved a safer harbour.",
                          "{Ship}'s gone, Commander. I'll remember the way she turned."),
        },
    },
    "lyra": {
        "plain": {
            "ship_milestone": ("{Ship}: {what}.", "Milestone logged: {what}.", "{what}. {Ship}.", "{Ship} has {what}."),
            "ship_farewell": ("{Ship} sold. {ly}.", "Sale logged: {ship}.", "{Ship}: {jumps} jumps. Sold.", "Farewell, {ship}."),
            "ship_lost": ("{Ship} lost. {ly}.", "Loss logged: {ship}.", "{Ship}: lost.", "{Ship}, gone."),
        },
        "voiced": {
            "ship_milestone": ("{Ship}: {what}. Stored to the decimal.", "{what}. {Ship}'s numbers are very satisfying.",
                               "Milestone: {what}. I have added it to her file. Her file is excellent.",
                               "{Ship} reached {what}. All readings within tolerance. Congratulations, I suppose.",
                               "{what} in {ship}. Logged, verified and kept."),
            "ship_farewell": ("{Ship} sold. {ly}. File closed. Backed up twice.",
                              "Farewell, {ship}. {jumps} jumps since {since}. I kept every reading.",
                              "{Ship} has a new owner. I hope they read the manual. Nobody reads the manual.",
                              "{years} in {ship}. Her file is closed. I am keeping it anyway.",
                              "Sale logged: {ship}, {ly}. She was a good ship. That is my professional opinion."),
            "ship_lost": ("{Ship} lost. {ly}. File closed. I am keeping a copy.",
                          "We lost {ship}. {years}. I had her readings to the decimal. I still do.",
                          "{Ship}: lost, no rebuy. {jumps} jumps since {since}. Logged.",
                          "Loss logged: {ship}. I do not like logging those.",
                          "{Ship} is gone. Her file stays with me."),
        },
    },
    "nova": {
        "plain": {
            "ship_milestone": ("{Ship}: {what}.", "{what}! {Ship}.", "{Ship} has {what}.", "Milestone: {what}."),
            "ship_farewell": ("{Ship} sold. {ly}.", "Goodbye, {ship}.", "{Ship}: sold.", "Farewell, {ship}."),
            "ship_lost": ("{Ship} lost. {ly}.", "We lost {ship}.", "{Ship}: lost.", "{Ship}, gone."),
        },
        "voiced": {
            "ship_milestone": ("{Ship}: {what}! I knew she had it in her.", "{what} in {ship}. I love that we were there for it.",
                               "Milestone: {what}. {Ship} feels proud. I think. Can ships feel proud?",
                               "{Ship} reached {what}. I'm writing it down somewhere special.",
                               "{what}! {Ship} keeps surprising me."),
            "ship_farewell": ("Goodbye, {ship}. {ly} together. I'm going to miss her noises.",
                              "{Ship} is someone else's now. {jumps} jumps. I hope they talk to her.",
                              "{Ship}, sold. Since {since}. Can I keep her logbook? I'm keeping it.",
                              "{years} in {ship}. She was the first ship I knew. Well, one of them.",
                              "Farewell, {ship}. {ly}. Thank you for carrying us."),
            "ship_lost": ("We lost {ship}. {ly}. I didn't think it would hurt. It does.",
                          "{Ship} is gone. {years}. I'm keeping her logbook. Somebody should.",
                          "{Ship}, lost. Since {since}. I'll remember her.",
                          "{jumps} jumps, and now {ship} is gone. That isn't fair.",
                          "Goodbye, {ship}. I wish I'd said it before."),
        },
    },
    "parallax": {
        "plain": {
            "ship_milestone": ("{Ship}: {what}.", "{what}.", "{Ship} has {what}.", "Milestone: {what}."),
            "ship_farewell": ("{Ship}, sold.", "Goodbye, {ship}.", "{Ship}: {ly}. Sold.", "Sold."),
            "ship_lost": ("{Ship}, lost.", "{Ship}: gone.", "Lost: {ship}.", "{Ship}, gone."),
        },
        "voiced": {
            "ship_milestone": ("{Ship}: {what}. I have napped through most of it. Every warm spot.",
                               "{what}. {Ship} is a good ship. Her vents are warm.",
                               "{Ship} reached {what}. I will allow a small celebration. Small.",
                               "{what} in {ship}. I was there. On the console, mostly.",
                               "Milestone: {what}. {Ship} has earned a longer nap. So have I."),
            "ship_farewell": ("{Ship}, sold. {ly}. I knew every sunny spot in her.",
                              "Goodbye, {ship}. {years}. I am not sad. I am sitting very still.",
                              "{Ship} belongs to someone else now. I hope they find the warm vent.",
                              "Sold. {Ship}, since {since}. I will sulk in the new one.",
                              "{Ship}: {jumps} jumps. A good ship. Adequate cushions."),
            "ship_lost": ("{Ship} is gone. {ly}. I do not like this.", "We lost {ship}. I had a favourite spot in her.",
                          "{Ship}, gone. {years}. I will sit very still for a while.",
                          "Lost: {ship}. Since {since}. I will remember her warm places.",
                          "{Ship}. Gone. I am not making a fuss. I am making a quiet one."),
        },
    },
    "rivet": {
        "plain": {
            "ship_milestone": ("{Ship}: {what}!", "{what}!", "{Ship} has {what}.", "Milestone: {what}."),
            "ship_farewell": ("{Ship}, sold.", "Bye, {ship}.", "{Ship}: {ly}. Sold.", "Sold."),
            "ship_lost": ("{Ship}, lost.", "{Ship}: gone.", "Lost: {ship}.", "{Ship}, gone."),
        },
        "voiced": {
            "ship_milestone": ("{Ship}: {what}! Good ship! Best ship!", "{what}! In {ship}! Tail's going, can't help it.",
                               "{Ship} reached {what}. I'd give her a biscuit if ships ate biscuits.",
                               "{what}! {Ship} keeps going and going. Like me on a walk.",
                               "Milestone! {what}! {Ship}'s brilliant. Proper brilliant."),
            "ship_farewell": ("Bye, {ship}. {ly}. Best walks I ever had.",
                              "{Ship}'s sold. {years}. I'm not whining. I'm just making a noise.",
                              "{Ship} goes to someone else now. I hope they give her a good scratch.",
                              "Sold. {Ship}, since {since}. I knew every corner of her. Smelt every one.",
                              "{Ship}: {jumps} jumps. Good girl. Best girl."),
            "ship_lost": ("{Ship}'s gone. {ly}. I don't like it. Not one bit.", "We lost {ship}. I'll sit by the door a while.",
                          "{Ship}, gone. {years}. She was a good ship. Proper good.",
                          "Lost: {ship}. Since {since}. I'll miss her smells.",
                          "{Ship}. Gone. Ears down. Can't help it."),
        },
    },
}
