// Pilot's Handbook's background (it runs while the plugin is on): it follows the journal and keeps "right now", the
// handbook's pages for what you're doing, for its page to open at. Nothing goes on Void Compass's overlays.
importScripts("/lib/context.js");
const C = self.HandbookContext;

let engine = null;
let waiting = [];   // events heard before it had started
let timer = 0;

async function keep() {
  try {
    await vc.storage.set("now", engine.list());
  } catch (error) {
    vc.warn("Right now wasn't kept:", error);
  }
  vc.send({now: true}).catch(() => {});
}

function soon() {
  clearTimeout(timer);
  timer = setTimeout(keep, 250);
}

function heard(event) {
  if (!engine) {
    waiting.push(event);
    return;
  }
  if (engine.event(event)) soon();
}

vc.on("journal", heard);
vc.on("commander", () => start());
setInterval(() => {
  if (engine && engine.expire()) soon();
}, 60e3);

async function start() {
  engine = null;
  const data = await fetch("/data/context.json").then((response) => response.json());
  const kept = await vc.storage.get("now").catch(() => null);
  const next = C.create(data, Array.isArray(kept) ? kept : []);
  next.expire();
  // Where you are now: docked at a workshop counts from the start.
  next.where(await vc.api.get("/commander/location").catch(() => null));
  engine = next;
  for (const event of waiting.splice(0)) engine.event(event);
  await keep();
}

start().catch((error) => vc.error("Pilot's Handbook didn't start:", error));
