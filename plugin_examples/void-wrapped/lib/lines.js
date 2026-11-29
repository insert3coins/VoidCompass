// What the crew say: the film's narration, chapter by chapter, in each crewmate's own words (whoever stood watch then
// tells it; anyone without lines of their own, a plugin's companion say, reads "any"), and December's notice that your
// year is wrapped. {name} is filled in from the chapter; lib/year.js picks one line, the same one for the same year.
(function (root) {
  "use strict";

  // December: your year is wrapped (vc.say picks whoever is on watch).
  const WRAPPED = {
    watcher: [
      "Your {year} is wrapped. I kept the log all year; it's a film now. Come and see.",
      "{year}, told back. I've put it together for you. Void Wrapped, when you're ready.",
      "The year's nearly done, and I've wrapped it. Every jump of {year}, across the galaxy.",
    ],
    watcher_weary: [
      "{year} is wrapped. I watched all of it. Now you can too.",
      "I made your {year} into a film. It's mostly jumps. Some of them were good.",
      "Another year, wrapped: {year}. I kept the log. I always keep the log.",
    ],
    aster: [
      "Your {year} has been compiled, Commander. Void Wrapped holds the full account.",
      "The {year} record is complete and wrapped. I recommend viewing it at your convenience.",
    ],
    axiom: ["{year}, wrapped. Every jump counted once, as is proper.", "The year's figures are in. {year} is wrapped and ready."],
    meridian: ["{year}'s voyage is charted and wrapped. A fine log to look back on.", "The year's chart is finished: {year}, wrapped. Have a look, Commander."],
    lyra: [
      "{year} has been wrapped. I checked the figures twice. They are, regrettably, impressive.",
      "Your year, {year}, is wrapped. I have made it into a film, since you seem to like those.",
    ],
    nova: ["Your {year} is wrapped! I put it all together. I think you'll like it.", "{year}, told back. I didn't know a year could look like that. Come and see."],
    any: ["Your {year} is wrapped: the whole year, as a film across the galaxy. It's under PLUGINS.", "{year} is wrapped. Void Wrapped has the whole year."],
  };

  // The film, a chapter at a time.
  const NARRATION = {
    opening: {
      watcher: ["This is your {year}. {days} days in the black. I watched all of them. Let me show you.",
        "Every year leaves a line across the stars. This is yours: {year}."],
      aster: ["Commander. Your {year}, compiled: {days} days of flight, in order. Shall we begin?",
        "The record for {year} is complete. {days} days. I have arranged them for viewing."],
      axiom: ["{year}. {days} days of flight, every one of them logged. Let's look at the data.",
        "I've assembled {year} from {days} days of observations. It's a good dataset."],
      meridian: ["Here's the chart of {year}, Commander. {days} days at the helm. Let's walk it from the start.",
        "Every voyage deserves a look back. This was {year}: {days} days of it."],
      lyra: ["Welcome to {year}, as I recorded it. {days} days. I have removed nothing, however much you might want me to.",
        "{days} days of {year}. I have prepared a presentation. Please hold your applause until the end."],
      nova: ["This is your {year}! {days} days out here. I've been waiting to show you this.",
        "{days} days, all of {year}. I put it together myself. Ready?"],
      any: ["This was your {year}: {days} days in the black.", "{year}, told back: {days} days of it."],
    },
    began: {
      watcher: ["It began in {system}, on {date}. You didn't know yet where the year would take you. Neither did I.",
        "{date}, {system}. The first jump of the year. I remember it; the first ones are always quiet."],
      aster: ["The year's first entry: {system}, {date}. Noted at the time, and noted again now.",
        "Point of departure: {system}, on {date}."],
      axiom: ["First recorded position of the year: {system}, {date}. Everything after starts here.",
        "{date}. {system}. Observation one."],
      meridian: ["We set out from {system} on {date}. Every long voyage starts with an ordinary jump.",
        "{system}, {date}. That's where the year's log opens."],
      lyra: ["The year began in {system}, on {date}. Not a remarkable place. You would make up for that.",
        "{date}: {system}. The fuel was full. I was optimistic."],
      nova: ["It started here, in {system}, on {date}! That's where your year begins.",
        "{system}, {date}. Look, that's the very first one."],
      any: ["The year began in {system}, on {date}."],
    },
    road: {
      watcher: ["{ly} light years. {jumps} jumps. {systems} systems. Watch it draw itself, month by month.",
        "This is the road: {ly} light years of it, {jumps} jumps. Some of it was lonely. All of it was yours."],
      aster: ["{ly} light years across {jumps} jumps and {systems} systems. {times} times {trip}. A substantial manifest.",
        "Distance for the year: {ly} light years. Jumps: {jumps}. Systems: {systems}. All accounted for."],
      axiom: ["{jumps} jumps. {ly} light years. {systems} distinct systems. That's {times} times {trip}.",
        "Here is every jump of the year, in order. {ly} light years in all. Beautiful, isn't it?"],
      meridian: ["{ly} light years, Commander. That's {times} times {trip}. A long road, well travelled.",
        "Watch the course unroll: {jumps} jumps, {systems} systems. You held a steady heading."],
      lyra: ["{ly} light years. {jumps} jumps. Each one cost fuel, and I noticed every one.",
        "Here is your route. {times} times {trip}. I have opinions about some of these jumps."],
      nova: ["{ly} light years! That's {times} times {trip}. I didn't know a year could go that far.",
        "Look at it go, {jumps} jumps, {systems} systems. That's us. That's all of us."],
      any: ["{ly} light years across {jumps} jumps and {systems} systems: {times} times {trip}."],
    },
    furthest: {
      watcher: ["{system}. {distance} light years from Sol, in {region}. The furthest we went. It was very quiet there.",
        "On {date} you reached {system}, {distance} light years from home. I looked back. Sol was just another star."],
      aster: ["Furthest point of the year: {system}, {distance} light years from Sol, {region}. Recorded on {date}.",
        "{system}. {distance} light years out. The return journey was, I note, also completed."],
      axiom: ["Maximum distance from Sol: {distance} light years, at {system} in {region}. I measured it twice.",
        "{system}, {region}. {distance} light years from where humanity started. Remarkable."],
      meridian: ["{system}, in {region}. {distance} light years from Sol: the far edge of this year's chart.",
        "The furthest we sailed: {system}, on {date}. {distance} light years. A navigator remembers those."],
      lyra: ["{system}. {distance} light years from Sol. Help would have taken a while.",
        "The furthest we went: {region}, {system}. I kept the tank full. Mostly."],
      nova: ["{system}! {distance} light years from Sol, all the way out in {region}. Nobody was out there but us.",
        "This was the furthest, {system}. {distance} light years. I think about it sometimes."],
      any: ["The furthest you went: {system}, {distance} light years from Sol, in {region}."],
    },
    find: {
      watcher: ["{name}. {A_label}. {first_words} I've seen a great many worlds; I remember this one.",
        "Of everything you found this year, {name} was the rarest: {a_label}. {first_words}"],
      aster: ["Rarest find of the year: {name}, {a_label}. {first_words} Entered in the record with some satisfaction.",
        "{name}. Classification: {label}. {first_words}"],
      axiom: ["{name}: {a_label}. Statistically, the rarest thing you found all year. {first_words}",
        "This is {name}. {A_label}. {first_words} I'd like to go back."],
      meridian: ["{name}, {a_label}. {first_words} The kind of find you mark on the chart in ink.",
        "Of {firsts} first discoveries, this one shines brightest: {name}, {a_label}."],
      lyra: ["{name}. {A_label}. {first_words} I would say I was impressed, but I have a reputation.",
        "{name}, {a_label}. The rarest object you found. I've added it to my list of things you got right."],
      nova: ["{name}! {A_label}! {first_words} I still can't believe we found that.",
        "Remember {name}? {A_label}. {first_words} It's my favourite."],
      any: ["The rarest thing you found: {name}, {a_label}. {first_words}"],
    },
    firsts: {
      watcher: ["{firsts} worlds that nobody had seen before you. They'll always have been yours first.",
        "{firsts} first discoveries. Somewhere, someone will fly past them and wonder who came first. It was you."],
      aster: ["First discoveries: {firsts}. Each one filed under your name.", "{firsts} first discoveries, Commander. The cartographers are in your debt."],
      axiom: ["{firsts} bodies, never observed before. That's {firsts} new data points for the galaxy.", "{firsts} first discoveries. I catalogued every one."],
      meridian: ["{firsts} worlds charted for the very first time. That's what explorers are for.", "You filled in {firsts} blank spaces on the map this year."],
      lyra: ["{firsts} first discoveries. Nobody was there before you. I can see why.", "{firsts} new worlds. Your name is on all of them. I checked the spelling."],
      nova: ["{firsts} worlds nobody had ever seen! We saw them first!", "{firsts} first discoveries. That's {firsts} brand new places."],
      any: ["{firsts} first discoveries this year."],
    },
    life: {
      watcher: ["{bio} living things, analysed one by one. {top} most of all. Life is rare out here. You knelt beside it anyway.",
        "You knelt beside {kinds} of life this year. {bio} samples. The galaxy is less lonely for being known."],
      aster: ["Organic analyses: {bio}, across {species} species. Most frequent: {top}. Thorough work.",
        "{bio} samples, {species} species, {codex} Codex entries. Vista Genomics will be pleased."],
      axiom: ["{bio} biological analyses. {species} species. {top} turned up the most. I find them fascinating.",
        "Life, {bio} times over. {species} distinct species. Each one fitted its world exactly."],
      meridian: ["{bio} samples taken by hand, {species} species in all. Patient work. The best kind.",
        "You went down to the surface {bio} times for something small and alive. {top} most of all."],
      lyra: ["{bio} organic samples. {species} species. {top}, repeatedly. You do enjoy kneeling in the dirt.",
        "{bio} things you went outside to scrape. {kinds}. I stayed in the ship."],
      nova: ["{bio} living things! {kinds}! {top} was everywhere we went.",
        "You found life {bio} times this year. {species} species. I wanted to see every one."],
      any: ["{bio} organic analyses, {species} species: {top} most of all."],
    },
    home: {
      watcher: ["{system}. You came back on {days} days. Every traveller needs a harbour, even out here.",
        "{system} was home this year. {days} days there. I always knew where we were going next."],
      aster: ["Most frequented system: {system}, on {days} separate days. Practically a home port.",
        "{system}. Visited on {days} days. I have stopped logging the approach."],
      axiom: ["{system}: {days} days of the year began, ended or passed there. A centre of gravity.",
        "You returned to {system} on {days} days. A stable orbit."],
      meridian: ["{system}. Home port. {days} days, coming and going. Every chart has a harbour.",
        "Whatever the voyage, you came back to {system}. {days} days of it."],
      lyra: ["{system}. Again. {days} days. I could fly the approach myself. I have offered.",
        "{system}, {days} days. Familiar. Reassuringly close to a refuel."],
      nova: ["{system}! We kept coming back. {days} days. It feels like home now.",
        "{system} is home. {days} days. I like it there."],
      any: ["{system} was home this year: {days} days."],
    },
    ship: {
      watcher: ["{ship}. {hours} hours of this year were spent in her. She carried us well.",
        "The ship of the year: {ship}. {hours} hours aboard. I know her sounds now."],
      aster: ["Vessel of the year: {ship}, {type}. {hours} hours of service. Satisfactory.",
        "{ship}. {hours} hours aboard. Maintenance records available on request."],
      axiom: ["{ship}, a {type}. {hours} hours of flight time. The data agrees: she was your ship this year.",
        "{hours} hours in {ship}. That's more than in any other ship."],
      meridian: ["{ship}. {hours} hours under your hand. A good ship, and a good captain for her.",
        "She's been your ship this year: {ship}. {hours} hours. Look after her."],
      lyra: ["{ship}. {hours} hours. She has been very patient with you.", "{hours} hours in {ship}. I've grown fond of her. Don't tell her."],
      nova: ["{ship}! {hours} hours together. She's our home.", "This was your ship, {ship}. {hours} hours. I know every corner of her."],
      any: ["The ship of the year: {ship}, {hours} hours aboard."],
    },
    fights: {
      watcher: ["{kills} ships that won't fly again. {combat_cr} credits for them. I logged every one.",
        "{kill_words} this year. Not every year is quiet."],
      aster: ["Confirmed kills: {kills}. Bounties and bonds: {combat_cr} credits. Efficient.",
        "{kills} hostile vessels removed from service. {combat_cr} credits in compensation."],
      axiom: ["{kills} engagements won. {combat_cr} credits. I'd prefer to count stars, but I counted these.",
        "{kill_words}, {combat_cr} credits. The numbers are clear."],
      meridian: ["{kills} fights, and we sailed out of every one. {combat_cr} credits for the trouble.",
        "Rough waters this year: {kill_words}. You kept us afloat."],
      lyra: ["{kill_words}. {combat_cr} credits. I enjoyed fewer of them than you did.",
        "You shot {kills} ships this year. They started it. Mostly."],
      nova: ["{kills} fights! I was scared for some of them. You won them all.", "{kill_words} and {combat_cr} credits. You were brave."],
      any: ["{kill_words} this year, and {combat_cr} credits in bounties and bonds."],
    },
    losses: {
      watcher: ["We lost the ship {times}. {killer_words} You came back every time. That's the part that matters.",
        "{rebuys}. {killer_words} I remember each one. You don't have to."],
      aster: ["Vessel losses: {deaths}. {killer_words} Insurance claims were processed promptly.",
        "{rebuys} this year. {killer_words} Each one entered, regrettably, in the record."],
      axiom: ["{deaths} losses. {killer_words} Each one taught us something. I wrote it down.",
        "{rebuys}. {killer_words} The data suggests we learned."],
      meridian: ["We went down {times}. {killer_words} And {times} you came back to the helm.",
        "Not every voyage ends in harbour. {deaths_words} didn't. {killer_words}"],
      lyra: ["{rebuys}. {killer_words} I have the invoices.", "We exploded {times} this year. {killer_words} I'd like it noted that I warned you."],
      nova: ["We lost the ship {times}. {killer_words} But we're still here!", "{Times}. {killer_words} I'm glad you always came back."],
      any: ["{rebuys} this year. {killer_words}"],
    },
    money: {
      watcher: ["{credits} credits earned. Most of it from {source}. I never understood money. You seemed to.",
        "{credits} credits, this year, most of it from {source}."],
      aster: ["Total earnings: {credits} credits. Principal source: {source}. The books balance.",
        "{credits} credits, Commander, led by {source}."],
      axiom: ["{credits} credits earned, {source} most of all. A tidy result.", "Income for the year: {credits} credits, most of it from {source}."],
      meridian: ["{credits} credits in the hold by year's end. {source} paid for most of the voyage.",
        "A profitable year: {credits} credits, mostly from {source}."],
      lyra: ["{credits} credits, mostly from {source}. You could have bought a lot of fuel.", "{credits} credits earned. I would have spent it on a bigger tank."],
      nova: ["{credits} credits! Most of it from {source}. That's so much.", "We earned {credits} credits this year. The best was {source}."],
      any: ["{credits} credits earned this year, most of it from {source}."],
    },
    postcards: {
      watcher: ["You stopped {times} to keep a picture. These are the moments you wanted to remember.",
        "{postcards}. You don't keep many. These are the ones that mattered."],
      aster: ["Photographic record: {postcards}, filed where they were taken.", "{postcards} this year. A fine album."],
      axiom: ["{postcards}. Each one is a place and a moment. Here they are, where they happened.",
        "You kept {count} view{s} this year. Let me put them back where they belong."],
      meridian: ["{postcards} from the voyage. Every good log has pictures in the margins.", "Here are your {postcards}, pinned to the chart."],
      lyra: ["{postcards}. You took pictures while I did the flying. Lovely.", "{postcards}. Some of them are even in focus."],
      nova: ["{postcards}! I love these. Look, here's where you took them.", "You kept {count} picture{s}. These are my favourite part."],
      any: ["{postcards}, where you took them."],
    },
    crew: {
      watcher: ["You weren't alone out here. {top} stood watch most, {hours} hours of it. Listen.",
        "The crew kept you company this year. {top}, most of all. Here's what they said."],
      aster: ["Duty roster for the year: {top} stood the longest watch, {hours} hours. Some of what was said, for the record.",
        "Crew report: {top}, {hours} hours on watch. A few remarks follow."],
      axiom: ["{top} kept watch for {hours} hours. Here's what the crew said, in their own words.", "The crew's log, abridged."],
      meridian: ["A ship's only as good as her crew. {top} stood watch {hours} hours. Hear them out.", "Here's the crew, Commander, in their own words."],
      lyra: ["Your crew. {top} talked the most, for {hours} hours. I have selected highlights.", "Here are some things the crew said this year. I left in the good ones."],
      nova: ["Here's everyone! {top} was with you the most, {hours} hours. Listen to what they said.", "The crew! I'm in it now. Here's what everyone said."],
      any: ["The crew, in their own words. {top} stood watch most: {hours} hours."],
    },
    music: {
      watcher: ["And all year, there was music. {title}, {plays} times. I know it by heart now.",
        "{title}, by {artist}. You played it {plays} times. I didn't mind."],
      aster: ["Most played track: {title}, {plays} plays. Most played artist: {top_artist}.", "{title}, {artist}: {plays} plays. Noted, and tolerated."],
      axiom: ["{title}, {plays} plays. {top_artist} more than anyone. Music changes how long a jump feels.", "Your soundtrack: {title}. {plays} times."],
      meridian: ["{title}, {plays} times over. Every voyage has its song. That was yours.", "{top_artist} kept us company, and {title} most of all."],
      lyra: ["{title}. {plays} times. I could hum it, if I were a lesser computer.", "You played {title} {plays} times. I counted. I always count."],
      nova: ["{title}! {plays} times! I love that one.", "Your song this year was {title}, by {artist}. {plays} times."],
      any: ["The song of the year: {title}, by {artist}, {plays} plays."],
    },
    finale: {
      watcher: ["That was your {year}. {ly} light years, and I was there for all of them. I'll keep the log.",
        "{year}, wrapped. Close it gently. Next year, I'll be watching."],
      aster: ["That concludes {year}. {ly} light years, all accounted for. Same time next year, Commander.",
        "End of record: {year}. It was an honour to keep it."],
      axiom: ["{year}, complete. {ly} light years of data. I can't wait to see what next year finds.",
        "And that's the year. Every jump counted. Here's to the next."],
      meridian: ["That's the chart of {year}, Commander. {ly} light years. Where to next?", "{year}, done. A fine voyage. Here's to the next horizon."],
      lyra: ["That was {year}. {ly} light years. I would do it again. Probably.", "End of presentation. {year} is wrapped. You may applaud now."],
      nova: ["That was your {year}! {ly} light years. I can't wait for the next one.", "{year}, all of it. Thank you for bringing me."],
      any: ["That was your {year}: {ly} light years."],
    },
  };

  const fill = (line, fields) => String(line).replace(/\{(\w+)\}/g, (all, key) => (key in fields ? String(fields[key]) : all));

  /** December's notice, for vc.say(): each crewmate's lines, filled in. `weary`: the Watcher's weary nature. */
  function wrapped(fields, weary) {
    const lines = {};
    for (const [who, list] of Object.entries(WRAPPED)) {
      if (who === "watcher_weary") continue;
      lines[who] = (who === "watcher" && weary ? WRAPPED.watcher_weary : list).map((line) => fill(line, fields));
    }
    return lines;
  }

  /** A chapter's line for `who`, filled in: the `pick`th of theirs (or of "any"). */
  function narrate(chapter, who, fields, pick = 0) {
    const set = NARRATION[chapter] || {};
    const list = set[who] || set.any || [];
    return list.length ? fill(list[Math.abs(pick) % list.length], fields) : "";
  }

  root.WrappedLines = {WRAPPED, NARRATION, wrapped, narrate, fill};
})(typeof self !== "undefined" ? self : globalThis);
