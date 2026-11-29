// The overlay draws the model main.js hands it (vc.overlay.update). Void Compass places it,
// themes it, scales its text and hides it in menus as you set in Overlay Studio.
const whole = (value) => Math.round(Number(value) || 0).toLocaleString("en-GB");
const show = (id, text) => { document.getElementById(id).textContent = text; };

vc.overlay.onModel((session) => {
  if (!session) return;
  show("jumps", whole(session.jumps));
  show("ly", whole(session.ly));
  show("scans", whole(session.scans));
  show("mapped", whole(session.mapped));
  show("earned", `${whole(session.earned)} CR`);
  const minutes = Math.round((Date.now() - session.started) / 60000);
  show("since", minutes < 60 ? `${minutes} MIN` : `${(minutes / 60).toFixed(1)} H`);
  document.querySelectorAll(".more").forEach((row) => { row.hidden = session.mode !== "Everything"; });
});
