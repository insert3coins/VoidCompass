// The panel on Explore: the system you're in, as Earth sees it (main.js works it out and keeps it as "here").
const S = Sky;
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[ch]);

async function draw() {
  const here = await vc.storage.get("here").catch(() => null);
  const panel = document.getElementById("panel");
  if (!here) {
    panel.innerHTML = `<span class="rs-label">FROM EARTH</span><p>Somewhere unknown, for now.</p>`;
    return;
  }
  if (here.sol) {
    panel.innerHTML = `<span class="rs-label">FROM EARTH</span><p><b>Home.</b> Earth's whole sky is around you.</p>`;
    return;
  }
  const rows = [`<span class="rs-label">FROM EARTH</span><p><b class="rs-big">${esc(here.constellation?.name || "?")}</b>
    ${here.bright ? ` · magnitude <b>${esc(S.magText(here.bright.mag))}</b>: ${esc(here.verdict.text)}` : ""}</p>`];
  if (here.star) {
    rows.push(`<span class="rs-label">REAL STAR</span><p><b>${esc(here.title)}</b>${here.star.sp ? ` · ${esc(here.star.sp)}` : ""}${here.star.note ? `<br>${esc(here.star.note)}` : ""}</p>`);
  } else if (here.procedural) {
    rows.push(`<span class="rs-label">MADE BY</span><p>The game's Stellar Forge: no telescope has seen it.</p>`);
  }
  if (here.host) {
    const matched = (here.matches || []).length;
    rows.push(`<span class="rs-label">NASA</span><p><b>${here.host.planets.length}</b> confirmed planet${here.host.planets.length === 1 ? "" : "s"} around ${esc(here.host.name)}${matched ? `, ${matched} found in the game` : ""}.</p>`);
  }
  panel.innerHTML = rows.join("");
}

vc.on("message", (message) => { if (message?.here) draw(); });
vc.on("commander", draw);
draw();
