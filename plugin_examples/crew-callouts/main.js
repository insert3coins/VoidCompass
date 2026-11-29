// Crew Callouts: your companion on watch says these lines (vc.say), under the plugin's name.
// Change the words to your own; {ly} and {system} are filled in.

const LONG_JUMP = [
  "{ly} light years in one go. {system}, here we are.",
  "That was a long one: {ly} light years.",
  "{system}. {ly} light years behind us in a single jump.",
];
const FULL_TANK = [
  "Tank's full. We can go.",
  "Fuel's topped up.",
  "Full tank. Clear of the star when you're ready.",
];

let settings = {long_jump: 60, full_tank: true, aloud: false};
let tank = 0;            // the main tank's size, from the ship's loadout
let saidFull = false;

const pick = (lines) => lines[Math.floor(Math.random() * lines.length)];
const fill = (line, words) => line.replace(/\{(\w+)\}/g, (_match, key) => words[key] ?? "");

function say(line) {
  // A plugin may speak once every few seconds; more often is refused (and logged here).
  vc.say(line, {speak: settings.aloud}).catch((error) => vc.log(`Not said: ${error.message}`));
}

async function start() {
  settings = await vc.settings.get();
  // The last loadout, from the journal on disk (the Local API's journal history): the tank's size.
  try {
    const found = await vc.api.get("/journal/history", {event: "Loadout", limit: 1, files: 10});
    tank = Number(found.events?.[0]?.FuelCapacity?.Main) || 0;
  } catch (error) {
    vc.log(`No loadout yet: ${error.message}`);
  }
}

vc.on("settings", (value) => { settings = value; });
vc.on("Loadout", (loadout) => { tank = Number(loadout.FuelCapacity?.Main) || tank; });

vc.on("FSDJump", (jump) => {
  saidFull = false;
  const ly = Number(jump.JumpDist) || 0;
  if (ly >= settings.long_jump) say(fill(pick(LONG_JUMP), {ly: ly.toFixed(1), system: jump.StarSystem}));
});

vc.on("FuelScoop", (scoop) => {
  if (!settings.full_tank || saidFull || !tank) return;
  if (Number(scoop.Total) >= tank - 0.05) {
    saidFull = true;
    say(pick(FULL_TANK));
  }
});

start();
