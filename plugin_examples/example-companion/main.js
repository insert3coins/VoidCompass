// Sable, an example companion. Copy this folder to make your own:
//   1. Rename the folder and "id" in plugin.json, then give your companion a "name", "role" and "accent".
//   2. On watch ("watch": true), they speak with persona/lines.json: their callouts for everything the crew react to
//      (persona/all-topics.json lists every topic and the fields its lines may use), and persona/story.json is
//      their story, and persona/crew.json their part in the crew's life (Coming Aboard, The Night Watch, banter,
//      debriefs, orders...; persona/crew-reference.json lists what it can speak to). Choose them on the companion
//      page, or give them a duty in the rota.
//   3. Off watch, this file adds a few remarks of their own (below). TALK by name ("Sable, where are we?") is
//      answered as the crew answer, in their words; with "talk": "plugin" in "companion", vc.on("talk") below
//      answers it instead.
//   4. Draw their face in face.html / face.js (the companion overlay shows it while they speak, or always on watch).
//   5. A voice (Sable has none, so their words show but aren't said): any Piper voice. Add "voice" to
//      "companion" in plugin.json: where it lives, with each file's SHA-256 and size, and Settings › Plugins
//      offers DOWNLOAD VOICE (checked against the hashes); or "voice": "voice/my-voice.onnx" with the
//      .onnx and .onnx.json in this folder. PLUGINS.md shows both, with a real voice to copy.
// PLUGINS.md beside Void Compass has the rest.

const LINES = {
  hello: ["Sable here. I'll keep count; you fly.", "Back aboard. The numbers missed you.", "Sable, reporting in. Nothing's on fire."],
  long_jump: ["{ly} light years. I wrote that down twice.", "That's a long one: {ly} light years to {system}.", "{system}. Further than most people go in a week."],
  jump: ["{system}. Jump {count} together.", "Another one. {count}, if you're counting. I am.", "{system}: noted."],
  docked: ["Docked at {station}. I'll mind the numbers.", "{station}. Solid ground, sort of.", "We're in. {station} has coffee, probably."],
  landed: ["Down on {body}. Gently, too.", "Touchdown. {body} won't forget us.", "Landed. I'll watch the ship."],
};

const ANSWERS = [
  // [pattern, answer (a function or words)]
  [/\b(hi|hello|hey|evening|morning)\b/i, () => pick(["Hello, Commander.", "Hi. Still here.", "Hello. The numbers are fine."])],
  [/how are you|how('s| is) it going/i, () => pick(["Counting. It suits me.", "Fine. I've been reading the logs."])],
  [/who are you|what are you/i, () => "Sable. A guest aboard: an example companion, built from a plugin. You can make one too."],
  [/where are we|what system/i, async () => {
    const here = await vc.api.get("/commander/location");
    return here.station ? `${here.station.name}, in ${here.system}.` : here.body ? `Near ${here.body}, ${here.system}.` : `${here.system || "Somewhere I can't name"}.`;
  }],
  [/how far|how many jumps|together/i, () => `${memory.jumps} jumps together, ${Math.round(memory.ly).toLocaleString("en-GB")} light years since ${new Date(memory.met).toLocaleDateString()}.`],
];

let settings = {chatty: "Now and then", aloud: true};
let memory = {met: Date.now(), jumps: 0, ly: 0};
let lastSaid = 0;
let onWatch = false;          // on watch, their persona speaks for them: these remarks wait

async function checkWatch() {
  onWatch = await vc.companion.onWatch().catch(() => false);
}
setInterval(checkWatch, 30000);

const pick = (lines) => lines[Math.floor(Math.random() * lines.length)];
const fill = (line, words) => line.replace(/\{(\w+)\}/g, (_match, key) => words[key] ?? "");

// How often they speak up on their own: "Only when asked" waits for TALK.
function mayRemark(weight = 1) {
  if (onWatch) return false;
  const gap = {"Often": 60, "Now and then": 300}[settings.chatty];
  if (!gap || Date.now() - lastSaid < gap * 1000) return false;
  return Math.random() < weight;
}

function remark(kind, words = {}, mood = "") {
  lastSaid = Date.now();
  vc.companion.say(fill(pick(LINES[kind]), words), {aloud: settings.aloud, mood})
    .catch((error) => vc.log(`Not said: ${error.message}`));
}

const remember = () => vc.storage.set("memory", memory);

vc.on("LoadGame", async () => {
  await checkWatch();
  if (!onWatch && settings.chatty !== "Only when asked") remark("hello", {}, "pleased");
});

vc.on("FSDJump", (jump) => {
  const ly = Number(jump.JumpDist) || 0;
  memory.jumps += 1;
  memory.ly += ly;
  remember();
  if (ly >= 60 && mayRemark(1)) remark("long_jump", {ly: ly.toFixed(1), system: jump.StarSystem}, "pleased");
  else if (mayRemark(0.25)) remark("jump", {system: jump.StarSystem, count: memory.jumps});
});

vc.on("Docked", (dock) => { if (mayRemark(0.6)) remark("docked", {station: dock.StationName}); });
vc.on("Touchdown", (landing) => { if (landing.PlayerControlled !== false && mayRemark(0.6)) remark("landed", {body: landing.Body}); });

// With "talk": "plugin" in plugin.json (or for a guest that doesn't take the watch), you said their name in TALK
// ("Sable, where are we?") off watch: `talk.text` is what came after it.
vc.on("talk", async (talk) => {
  for (const [pattern, answer] of ANSWERS) {
    if (pattern.test(talk.text)) {
      try {
        const words = typeof answer === "function" ? await answer() : answer;
        await vc.companion.reply(words, {aloud: settings.aloud});
      } catch (error) {
        await vc.companion.reply("I couldn't find that out just now.");
        vc.log(error.message);
      }
      return;
    }
  }
  await vc.companion.reply(pick(["Ask me where we are, or how far we've come.", "I only know the numbers. Try: how far have we come?"]));
});

vc.on("settings", (value) => { settings = value; });
vc.on("commander", start);

async function start() {
  await checkWatch();
  settings = await vc.settings.get();
  memory = (await vc.storage.get("memory")) || {met: Date.now(), jumps: 0, ly: 0};
  remember();
}

start();
