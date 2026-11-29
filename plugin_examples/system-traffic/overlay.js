const whole = (value) => Math.round(Number(value) || 0).toLocaleString("en-GB");
const $ = (id) => document.getElementById(id);

vc.overlay.onModel((model) => {
  if (!model) return;
  $("system").textContent = String(model.system || "").toUpperCase();
  const note = model.loading ? "Asking EDSM…" : model.error || (!model.known ? "EDSM doesn't know this system yet" : "");
  $("state").hidden = !note;
  $("state").textContent = note;
  $("counts").hidden = Boolean(model.loading || model.error);
  $("day").textContent = whole(model.day);
  $("week").textContent = whole(model.week);
  $("total").textContent = whole(model.total);
  $("ships").replaceChildren(...(model.ships || []).map(([ship, count]) => {
    const row = document.createElement("li");
    row.textContent = `${ship} · ${whole(count)}`;
    return row;
  }));
});
