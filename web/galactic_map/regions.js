// The 42 Universal Cartographics regions, from the same raster the app uses
// to name a journal position (Ben Peddell's EliteDangerousRegionMap, MIT).
// Each of its 2048 rows runs south to north from z0, as `length, region`
// runs across x from x0; one cell is about 49 ly. The atlas draws borders
// straight from it, so they are exact, and it answers "which region is
// this?" for any point without asking Python. (The galaxy's light, drawn
// from its regions, is galaxy-light.js's.)

export function decodeRegions(payload) {
  const size = Number(payload.size) || 2048;
  const ids = new Uint8Array(size * size);
  (payload.rows || []).forEach((row, z) => {
    let x = 0;
    for (let index = 0; index + 1 < row.length; index += 2) {
      const length = row[index];
      ids.fill(row[index + 1], z * size + x, Math.min(size * (z + 1), z * size + x + length));
      x += length;
    }
  });
  const names = ["", ...(payload.names || [])];
  const x0 = Number(payload.x0), z0 = Number(payload.z0), scale = Number(payload.scale);
  const extent = size * scale;
  const idAt = (x, z) => {
    const px = Math.floor((x - x0) / scale), pz = Math.floor((z - z0) / scale);
    return px < 0 || pz < 0 || px >= size || pz >= size ? 0 : ids[pz * size + px];
  };
  return {
    ids, size, x0, z0, scale, extent, names, idAt,
    labels: payload.labels || [],
    centre: payload.centre || [25.2, -20.9, 25900],
  };
}

// Where the commander has been, region by region: distinct systems, and the
// first and last time the journal put them there.
export function regionVisits(regions, route) {
  const visits = new Map();
  const seen = new Set();
  for (const row of route) {
    const id = regions.idAt(row.pos[0], row.pos[2]);
    if (!id) continue;
    const entry = visits.get(id) || {id, systems: 0, first: row.timestamp || "", last: row.timestamp || ""};
    const key = `${id}|${String(row.system || "").toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      entry.systems += 1;
    }
    if (row.timestamp && (!entry.first || row.timestamp < entry.first)) entry.first = row.timestamp;
    if (row.timestamp && row.timestamp > entry.last) entry.last = row.timestamp;
    visits.set(id, entry);
  }
  return visits;
}
