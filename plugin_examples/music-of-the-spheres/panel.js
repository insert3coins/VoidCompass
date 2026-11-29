// The panel on Explore: the system you're in, as music. PLAY asks main.js to play its song (as it does when you've
// scanned it all), so it sounds the same wherever you are on the deck.
const P = Spheres;
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[ch]);

async function draw() {
  const system = await vc.storage.get("system").catch(() => null);
  const song = document.getElementById("song");
  if (!system) {
    song.textContent = "Somewhere unknown, for now.";
    return;
  }
  const worlds = system.bodies.filter((body) => !body.star).length;
  const score = P.compose(system);
  const harmonies = score.harmonies.length
    ? ` · <b class="ms-ratio">♪ ${[...new Set(score.harmonies.map((row) => row.ratio))].map(esc).join(", ")}</b>` : "";
  song.innerHTML = `<span class="ms-label">THE SONG OF ${esc(system.name.toUpperCase())}</span><br><b>${esc(score.key.name)}</b>`
    + ` · ${worlds ? `${system.bodies.length}${system.count ? ` of ${system.count}` : ""} bodies scanned` : "scan its worlds and they join in"}${harmonies}`;
}

document.getElementById("play").addEventListener("click", () => vc.send({play: "here"}).catch(() => {}));
document.getElementById("stop").addEventListener("click", () => vc.send({stop: true}).catch(() => {}));
vc.on("message", (data) => { if (data?.system || data?.harmonies) draw(); });
vc.on("commander", draw);
draw();
