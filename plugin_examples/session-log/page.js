// The page reads the plugin's storage, and redraws when main.js hands the overlay a new model
// (the page hears that as "model").
const whole = (value) => Math.round(Number(value) || 0).toLocaleString("en-GB");
const show = (id, text) => { document.getElementById(id).textContent = text; };

function current(session) {
  if (!session) return;
  show("jumps", whole(session.jumps));
  show("ly", whole(session.ly));
  show("scans", whole(session.scans));
  show("mapped", whole(session.mapped));
  show("earned", `${whole(session.earned)} CR`);
  show("last", session.last || "—");
}

async function past() {
  const rows = (await vc.storage.get("past")) || [];
  if (!rows.length) return;
  document.getElementById("past").replaceChildren(...rows.map((session) => {
    const row = document.createElement("tr");
    const hours = ((session.ended - session.started) / 3600000).toFixed(1);
    for (const [text, number] of [[new Date(session.started).toLocaleString(), false], [hours, true], [whole(session.jumps), true],
      [whole(session.ly), true], [whole(session.scans), true], [whole(session.mapped), true], [`${whole(session.earned)} CR`, true]]) {
      const cell = document.createElement("td");
      cell.textContent = text;
      if (number) cell.className = "num";
      row.appendChild(cell);
    }
    return row;
  }));
}

vc.on("model", (change) => { current(change.model); if (change.model && change.model.jumps === 0) past(); });
vc.on("commander", () => location.reload());
vc.storage.get("current").then(current);
past();
