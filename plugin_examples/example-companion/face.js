// Sable's face. It hears the state it's in through vc.face.onState: {name, accent, mood, text, speaking}.
// "text" is what they're saying now (empty when they've finished).
const host = document.getElementById("face");
const talkTime = (text) => Math.max(1500, String(text || "").length * 60);

// -- Pictures: PNG frames, swapped (as Nova's face is) --------------------------------------
function pictures() {
  const frames = Object.fromEntries(["idle", "blink", "talk-a", "talk-b"].map((name) => {
    const image = new Image();
    image.src = `face/${name}.png`;
    return [name, image.src];
  }));
  const shown = new Image();
  shown.alt = "";
  shown.src = frames.idle;
  host.appendChild(shown);
  let talkingUntil = 0;
  let blinkUntil = 0;
  vc.face.onState((state) => { if (state.text) talkingUntil = Date.now() + talkTime(state.text); });
  setInterval(() => {
    const now = Date.now();
    if (now > blinkUntil + 3600 && Math.random() < 0.05) blinkUntil = now + 140;
    const frame = now < blinkUntil ? "blink" : now < talkingUntil ? (Math.floor(now / 120) % 2 ? "talk-a" : "talk-b") : "idle";
    if (shown.src !== frames[frame]) shown.src = frames[frame];
  }, 60);
}

// -- Three.js: a head drawn live (face-3d.js; Three.js comes with Void Compass at /__void/three/) --
function threeD() {
  import("./face-3d.js")
    .then((module) => module.start(host, (fn) => vc.face.onState(fn), talkTime))
    .catch((error) => { vc.error("The 3D face didn't start:", error); pictures(); });
}

vc.settings.get()
  .then((settings) => (settings.face === "3D (Three.js)" ? threeD() : pictures()))
  .catch(() => pictures());
// A face chosen in Settings › Plugins shows the next time they speak.
vc.on("settings", () => location.reload());
