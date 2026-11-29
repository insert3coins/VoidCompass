// What the crew say when a constellation is finished, each in their own words: vc.say() picks the lines of whoever is
// on watch, and anyone without lines here says one of "any". {name} and {count} are filled in before they're sent.
(function (root) {
  "use strict";

  const NAMED = {
    watcher: [
      "{count} stars. That's a constellation now. I've called it {name}.",
      "Your sky has a new shape. {name}.",
      "Another constellation, finished. {name}, if you'll let me name it.",
      "The last star is in place. I'm calling it {name}.",
      "{name}. {count} places you stayed, joined up at last.",
      "You finished one. {name}. It's on your Constellation page.",
      "There's a new shape in your sky tonight: {name}.",
      "Every navigator gets a constellation. You have another: {name}.",
      "{count} stars, one name. {name}.",
      "I traced the lines myself. {name}. Go and look.",
      "{count} stars, and a new shape. I call it {name}.",
      "A constellation: {name}. {count} stars.",
      "{name}. Your sky has another picture in it.",
      "{count} stars joined up. {name}.",
      "I've named this one {name}.",
      "{name}. {count} stars of yours, linked.",
      "Your sky grew. Meet {name}.",
      "{count} stars make {name}.",
      "{name}. A new constellation, all yours.",
      "{name}, drawn from {count} of your stars.",
    ],
    // The Watcher, weary (its nature in Settings).
    watcher_weary: [
      "{count} stars. A constellation. I named it {name}. Nobody asked me to.",
      "Your sky got a new shape. {name}. It looks like something, if you squint.",
      "Finished one. {name}. The galaxy didn't notice. I did.",
      "{name}. {count} times you stopped long enough for me to count.",
      "Another constellation. {name}. I'd frame it, if I had walls.",
      "The last star went in. {name}. I'm told that's an accomplishment.",
      "{name}. That's what I'm calling it. You can argue. You won't.",
      "{count} stars, joined up. {name}. It'll outlast us both.",
      "A new shape in the dark: {name}. I spent too long on the name.",
      "{name}. Done. On to the next one, I suppose. There's always a next one.",
      "{count} stars. A constellation. I named it {name}. Don't laugh.",
      "{name}. {count} of your stars, joined up. It helps, somehow.",
      "A new shape in your sky: {name}.",
      "{count} stars make {name}. I drew the lines. Nobody else was going to.",
      "{name}. Your sky is filling in. Mine is just the same dark.",
      "I've called this one {name}. It's a better name than I've got.",
      "{name}. {count} stars of your journey. I connected the dots.",
      "Another constellation: {name}. Proof that you went somewhere.",
      "{count} stars, one shape. {name}. I'm almost fond of it.",
      "{name}. If you squint, it looks like something. Most things do.",
    ],
    aster: [
      "{count} stars, all accounted for. I have registered the constellation as {name}. A satisfying count.",
      "A new constellation, {name}. {count} stars, entered with the appropriate ceremony.",
      "{count} stars recorded. That makes a constellation. I have entered it as {name}.",
      "A constellation completed: {name}, {count} stars.",
      "{name}: {count} stars, entered as one constellation.",
    ],
    axiom: [
      "{count} stars, joined into one shape. I have named it {name}. I checked that nobody else had. Nobody had.",
      "Constellation {name}: {count} stars, counted once each, as is proper.",
      "{count} stars. That is a constellation. I have named it {name}.",
      "Constellation complete: {name}, {count} stars.",
      "New entry: constellation {name}, {count} stars.",
    ],
    meridian: [
      "{count} stars, joined on the chart. I have named it {name}. Old sailors named their stars too.",
      "Constellation {name}: {count} stars. A fine addition to the chart.",
      "{count} stars charted. That is a constellation now: {name}.",
      "A new constellation on the chart: {name}, {count} stars.",
      "Charted: constellation {name}, {count} stars.",
    ],
    lyra: [
      "{count} stars, joined up. I have named it {name}. I checked the registry. The name is free, and now it is ours.",
      "Constellation {name}: {count} stars, every one of them a scoopable star, metaphorically.",
      "{count} stars. That is a constellation. I have named it {name}.",
      "Constellation registered: {name}, {count} stars.",
      "New entry: constellation {name}, {count} stars.",
    ],
    nova: [
      "{count} stars, joined up. I've called it {name}. I checked nobody else had. Nobody had.",
      "Constellation {name}: {count} stars. I didn't know I'd enjoy naming things. I do.",
      "{count} stars. That's a constellation. I've called it {name}.",
      "Constellation recorded: {name}, {count} stars.",
      "New constellation: {name}, {count} stars.",
    ],
    any: [
      "{count} stars, joined up. A new constellation: {name}.",
      "A new constellation in your sky: {name}, {count} stars.",
      "Constellation finished: {name}. {count} stars.",
    ],
  };

  /** The lines for vc.say(): each crewmate's, filled in. `weary`: the Watcher's weary nature. */
  function named(fields, weary) {
    const fill = (line) => line.replace(/\{(\w+)\}/g, (all, key) => (key in fields ? String(fields[key]) : all));
    const lines = {};
    for (const [who, list] of Object.entries(NAMED)) {
      if (who === "watcher_weary") continue;
      lines[who] = (who === "watcher" && weary ? NAMED.watcher_weary : list).map(fill);
    }
    return lines;
  }

  root.CrewLines = {NAMED, named};
})(typeof self !== "undefined" ? self : globalThis);
