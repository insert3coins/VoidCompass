// Session Log: counts this session as the journal arrives, keeps it in the plugin's storage
// (per commander) and hands the overlay its numbers. A new LoadGame starts a new session.

let session = null;
let settings = {overlay: "Everything", keep: 20};
let saveTimer = 0;

const fresh = () => ({started: Date.now(), jumps: 0, ly: 0, scans: 0, mapped: 0, earned: 0, last: ""});

function show() {
  // The overlay draws whatever model it's given (overlay.js); a new model redraws it.
  vc.overlay.update({...session, mode: settings.overlay}, "session");
}

function changed() {
  show();
  // Many scans arrive at once in a busy system: write once they've settled.
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => vc.storage.set("current", session), 2000);
}

async function start() {
  settings = await vc.settings.get();
  session = (await vc.storage.get("current")) || fresh();
  show();
}

vc.on("LoadGame", async () => {
  if (session && session.jumps + session.scans > 0) {
    const past = (await vc.storage.get("past")) || [];
    past.unshift({...session, ended: Date.now()});
    await vc.storage.set("past", past.slice(0, settings.keep));
  }
  session = fresh();
  changed();
});

vc.on("FSDJump", (jump) => {
  session.jumps += 1;
  session.ly += Number(jump.JumpDist) || 0;
  session.last = jump.StarSystem || "";
  changed();
});

vc.on("Scan", (scan) => {
  if (scan.ScanType === "NavBeaconDetail") return;   // read off a beacon, not scanned by you
  session.scans += 1;
  changed();
});

vc.on("SAAScanComplete", () => { session.mapped += 1; changed(); });

const sold = (sale) => Number(sale.TotalEarnings) || (Number(sale.BaseValue) || 0) + (Number(sale.Bonus) || 0);
vc.on("SellExplorationData", (sale) => { session.earned += sold(sale); changed(); });
vc.on("MultiSellExplorationData", (sale) => { session.earned += sold(sale); changed(); });
vc.on("SellOrganicData", (sale) => {
  session.earned += (sale.BioData || []).reduce((sum, row) => sum + (Number(row.Value) || 0) + (Number(row.Bonus) || 0), 0);
  changed();
});

// You changed a setting in Settings › Plugins; another commander took the seat.
vc.on("settings", (value) => { settings = value; show(); });
vc.on("commander", start);

start();
