// The page asks the Local API (API.md beside Void Compass) where you are, and hears what main.js sends.
const show = (id, text) => { document.getElementById(id).textContent = text; };

async function where() {
  try {
    const here = await vc.api.get("/commander/location");
    show("system", here.system || "unknown");
    show("body", here.body || "—");
    show("flight", (here.flight_state || "—").replaceAll("_", " "));
  } catch (error) {
    show("system", error.message);
  }
}

vc.on("message", (jump) => {
  const list = document.getElementById("jumps");
  if (list.querySelector(".vc-dim")) list.replaceChildren();
  const row = document.createElement("li");
  row.textContent = `${jump.system}: ${Number(jump.ly || 0).toFixed(2)} ly`;
  list.prepend(row);
  where();
});

where();
