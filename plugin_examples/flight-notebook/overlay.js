// The overlay draws what main.js hands it: arrows to the spots you saved on the body below (turned by your
// heading), your notes for here, a pinned note from elsewhere, and the nearest bookmark. Overlay Studio places it.
const $ = (id) => document.getElementById(id);
const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);

function show(id, html) {
  $(id).hidden = !html;
  $(id).innerHTML = html || "";
}

vc.overlay.onModel((model) => {
  $("panel").hidden = !model;
  if (!model) return;
  $("where").textContent = [model.system, model.body].filter(Boolean).join(" · ");
  show("spots", (model.spots || []).map((spot) => `<li class="${spot.close ? "close" : ""}">
    <i class="arrow" style="transform: rotate(${Number(spot.turn) || 0}deg)" ${spot.turn === null ? "hidden" : ""}>▲</i>
    <b>${escape(spot.label)}</b><span>${escape(spot.distance)}${spot.bearing === null ? "" : ` · ${spot.bearing}°`}</span></li>`).join(""));
  show("notes", (model.notes || []).map((note) => `<article>${note.pinned ? "<em>📌</em> " : ""}<b>${escape(note.title)}</b>
    ${note.text ? `<p>${escape(note.text)}</p>` : ""}</article>`).join(""));
  const pinned = (model.pinned || [])[0];
  show("pinned", pinned ? `<em>📌</em> ${escape(pinned.title)}${pinned.where ? ` <small>${escape(pinned.where)}</small>` : ""}` : "");
  show("nearest", model.nearest ? `<span>NEAREST BOOKMARK</span> ${escape(model.nearest.label)} <small>${escape(model.nearest.ly)}</small>` : "");
  const nothing = !(model.spots || []).length && !(model.notes || []).length;
  show("quiet", nothing ? (model.bookmarks ? `${model.bookmarks} bookmark${model.bookmarks === 1 ? "" : "s"} in this system.` : "Nothing noted for here.") : "");
});
