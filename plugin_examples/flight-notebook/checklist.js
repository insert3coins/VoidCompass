// CHECKLIST: things to do, ticked off, kept for this commander.
const N = Notebook;
const STARTER = ["Fuel scoop fitted", "Repair limpets or AFMU", "Exploration data sold before a risky trip", "Bookmarks set for the way home"];
let items = [];

async function load() {
  const saved = await vc.storage.get("checklist");
  items = Array.isArray(saved) ? saved : STARTER.map((text) => ({text, done: false}));
  draw();
}

const save = () => N.save("checklist", items).catch((error) => vc.warn("Checklist not saved:", error));

function draw() {
  document.getElementById("items").replaceChildren(...items.map((item, index) => {
    const row = document.createElement("li");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = item.done;
    box.addEventListener("change", () => { item.done = box.checked; row.classList.toggle("done", box.checked); save(); });
    const label = document.createElement("span");
    label.textContent = item.text;
    row.append(box, label);
    row.classList.toggle("done", item.done);
    row.dataset.index = String(index);
    return row;
  }));
}

document.getElementById("add").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.getElementById("text");
  const text = input.value.trim();
  if (!text) return;
  items.push({text, done: false});
  input.value = "";
  save();
  draw();
});

document.getElementById("clear").addEventListener("click", () => {
  items = items.filter((item) => !item.done);
  save();
  draw();
});

vc.on("message", async (data) => { if (data && data.changed === "checklist") { const saved = await vc.storage.get("checklist"); if (Array.isArray(saved)) { items = saved; draw(); } } });
vc.on("commander", () => location.reload());
load();
