// System Traffic: asks EDSM (https://www.edsm.net/, its traffic API) about each system you arrive in.
// A plugin fetches only from the hosts plugin.json names ("net:www.edsm.net"); the browser refuses the rest.

let settings = {alert_empty: true, ships: 3};

async function traffic(system) {
  if (!system) return;
  vc.overlay.update({system, loading: true}, "traffic");
  try {
    const response = await fetch(`https://www.edsm.net/api-system-v1/traffic?systemName=${encodeURIComponent(system)}`);
    const found = await response.json();
    const counts = found.traffic || {};
    const ships = Object.entries(found.breakdown || {}).sort((a, b) => b[1] - a[1]).slice(0, settings.ships);
    vc.overlay.update({system, known: Boolean(found.id), day: counts.day || 0, week: counts.week || 0, total: counts.total || 0, ships}, "traffic");
    if (settings.alert_empty && !counts.total) {
      vc.notify("Nobody on record", `${system}: EDSM has no visits logged here.`, {severity: "info"}).catch(() => {});
    }
  } catch (error) {
    vc.overlay.update({system, error: "EDSM didn't answer"}, "traffic");
    vc.log(`EDSM: ${error.message}`);
  }
}

vc.on("settings", (value) => { settings = value; });
vc.on("FSDJump", (jump) => traffic(jump.StarSystem));
vc.on("Location", (where) => traffic(where.StarSystem));

vc.settings.get().then((value) => { settings = value; });
