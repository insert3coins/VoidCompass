// Flight Notebook's shared code: its data (kept per commander in the plugin's storage), where you are,
// and the sums. main.js loads it with importScripts("/lib/notebook.js"); each page with a <script> tag.
(function (root) {
  "use strict";

  const VERSION = 2;
  const STORAGE_BYTES = 1024 * 1024;           // what Void Compass keeps for a plugin, per commander
  const KINDS = {
    system: {label: "System", icon: "✦"},
    body: {label: "Body", icon: "◐"},
    station: {label: "Station", icon: "⬡"},
    surface: {label: "Surface spot", icon: "⌖"},
  };

  const text = (value, most = 4000) => String(value ?? "").trim().slice(0, most);
  const same = (a, b) => text(a).toLowerCase() === text(b).toLowerCase() && text(a) !== "";
  const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const finite = (value) => value !== null && value !== "" && Number.isFinite(Number(value));
  const number = (value) => (finite(value) ? Number(value) : null);

  function tags(value) {
    const list = Array.isArray(value) ? value : String(value || "").split(",");
    return [...new Set(list.map((tag) => text(tag, 30).toLowerCase()).filter(Boolean))].slice(0, 12);
  }

  function escape(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
  }

  // -- sums ---------------------------------------------------------------------------------
  function lightYears(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length < 3 || b.length < 3) return null;
    if (![...a, ...b].every(finite)) return null;
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }

  const radians = (degrees) => (degrees * Math.PI) / 180;

  // Over a planet's surface: the great-circle distance in metres, and the bearing to set off on (0 to 360).
  function surface(from, to, radius) {
    const p1 = radians(from.lat), p2 = radians(to.lat), dp = p2 - p1, dl = radians(to.lon - from.lon);
    const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    const metres = 2 * radius * Math.asin(Math.min(1, Math.sqrt(a)));
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return {metres, bearing: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360};
  }

  function metresText(metres) {
    if (!finite(metres)) return "";
    if (metres < 1000) return `${Math.round(metres)} m`;
    return `${(metres / 1000).toLocaleString("en-GB", {maximumFractionDigits: metres < 100000 ? 1 : 0})} km`;
  }

  function lyText(value) {
    if (!finite(value)) return "";
    return `${Number(value).toLocaleString("en-GB", {maximumFractionDigits: value < 100 ? 2 : 0})} ly`;
  }

  function whenText(at) {
    const date = new Date(Number(at) || Date.parse(at) || 0);
    return Number.isNaN(date.getTime()) || date.getTime() === 0 ? "" : date.toLocaleString("en-GB", {dateStyle: "medium", timeStyle: "short"});
  }

  // -- storage --------------------------------------------------------------------------------
  async function load(key) {
    const value = await vc.storage.get(key);
    return Array.isArray(value) ? value : [];
  }

  // Saved, then the plugin's other parts hear it changed (they load it again).
  async function save(key, rows) {
    await vc.storage.set(key, rows);
    vc.send({changed: key}).catch(() => {});
    return rows;
  }

  async function update(key, change) {
    const rows = await load(key);
    const next = change(rows);
    return save(key, Array.isArray(next) ? next : rows);
  }

  async function usage() {
    const parts = await Promise.all(["log", "bookmarks", "checklist"].map((key) => vc.storage.get(key)));
    const bytes = parts.reduce((sum, part) => sum + (part == null ? 0 : JSON.stringify(part).length), 0);
    return {bytes, share: bytes / STORAGE_BYTES};
  }

  // Version 1 kept one note per system under "notes": each becomes a log entry, once.
  async function migrate() {
    const old = await vc.storage.get("notes");
    if (!old || typeof old !== "object" || Array.isArray(old)) return false;
    const log = await load("log");
    const have = new Set(log.map((row) => row.id));
    for (const [system, note] of Object.entries(old)) {
      const id = `v1-${system.toLowerCase()}`;
      if (have.has(id) || !text(note && note.text)) continue;
      log.push(entry({id, at: Number(note.at) || Date.now(), title: system, text: note.text, system}));
    }
    await vc.storage.set("log", log);
    await vc.storage.remove("notes");
    vc.send({changed: "log"}).catch(() => {});
    return true;
  }

  // -- rows ---------------------------------------------------------------------------------
  const point = (value) => (Array.isArray(value) && value.length === 3 && value.every(finite) ? value.map(Number) : null);

  function entry(raw = {}) {
    const system = text(raw.system, 80);
    return {id: text(raw.id, 40) || uid(), at: Number(raw.at) || Date.now(), edited: Number(raw.edited) || 0,
      title: text(raw.title, 120), text: text(raw.text, 8000), tags: tags(raw.tags),
      system, body: text(raw.body, 80), pinned: Boolean(raw.pinned), coords: system ? point(raw.coords) : null};
  }

  function bookmark(raw = {}) {
    const kind = KINDS[raw.kind] ? raw.kind : "system";
    const coords = point(raw.coords);
    return {id: text(raw.id, 40) || uid(), at: Number(raw.at) || Date.now(), kind,
      label: text(raw.label, 120) || text(raw.station || raw.body || raw.system, 120),
      system: text(raw.system, 80), body: kind === "system" ? "" : text(raw.body, 80),
      station: kind === "station" ? text(raw.station, 80) : "", coords,
      lat: kind === "surface" ? number(raw.lat) : null, lon: kind === "surface" ? number(raw.lon) : null,
      note: text(raw.note, 2000), tags: tags(raw.tags)};
  }

  function where(row) {
    return [row.system, row.station || (row.body && !same(row.body, row.system) ? row.body : "")].filter(Boolean).join(" · ");
  }

  // -- where you are ---------------------------------------------------------------------------
  function place() {
    return {system: "", coords: null, body: "", station: "", docked: false, lat: null, lon: null, heading: null,
      radius: null, altitude: null, onSurface: false};
  }

  async function locate() {
    const here = place();
    const location = await vc.api.get("/commander/location").catch(() => null);
    if (!location) return here;
    here.system = text(location.system, 80);
    here.coords = Array.isArray(location.coordinates) ? location.coordinates : null;
    here.body = text(location.body, 80);
    here.station = text(location.station && location.station.name, 80);
    here.docked = Boolean(location.docked);
    const surfaceNow = location.surface || {};
    here.lat = number(surfaceNow.latitude);
    here.lon = number(surfaceNow.longitude);
    here.heading = number(surfaceNow.heading);
    here.radius = number(surfaceNow.planet_radius_m);
    here.altitude = number(surfaceNow.altitude_m);
    here.onSurface = here.lat !== null && here.lon !== null;
    return here;
  }

  // A journal event moves you: "system" when you're somewhere new, "place" for a body or station, else "".
  function hear(here, event) {
    const name = event && event.event;
    if (name === "FSDJump" || name === "CarrierJump" || name === "Location") {
      const moved = !same(here.system, event.StarSystem);
      here.system = text(event.StarSystem, 80);
      here.coords = Array.isArray(event.StarPos) ? event.StarPos : here.coords;
      here.body = text(event.Body, 80);
      here.docked = Boolean(event.Docked);
      here.station = here.docked ? text(event.StationName, 80) : "";
      return moved ? "system" : "place";
    }
    if (name === "Docked") { here.docked = true; here.station = text(event.StationName, 80); return "place"; }
    if (name === "Undocked") { here.docked = false; here.station = ""; return "place"; }
    if (name === "ApproachBody" || name === "Touchdown") { here.body = text(event.Body, 80); return "place"; }
    if (name === "LeaveBody") { here.body = ""; here.onSurface = false; return "place"; }
    return "";
  }

  // Status.json: your latitude, longitude and heading near a planet.
  function hearStatus(here, status) {
    if (!status || typeof status !== "object") return false;
    const before = `${here.lat}|${here.lon}|${here.heading}|${here.body}`;
    here.lat = number(status.Latitude);
    here.lon = number(status.Longitude);
    here.heading = number(status.Heading);
    here.altitude = number(status.Altitude);
    here.radius = number(status.PlanetRadius) ?? here.radius;
    here.onSurface = here.lat !== null && here.lon !== null;
    if (status.BodyName) here.body = text(status.BodyName, 80);
    return before !== `${here.lat}|${here.lon}|${here.heading}|${here.body}`;
  }

  // -- what the notebook has for a place -------------------------------------------------------
  function notesFor(log, here) {
    return log.filter((row) => row.system && same(row.system, here.system) && (!row.body || !here.body || same(row.body, here.body)))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
  }

  const bookmarksIn = (bookmarks, system) => bookmarks.filter((row) => same(row.system, system));

  // Surface spots on the body you're near, nearest first, with the way to each.
  function spots(bookmarks, here) {
    if (!here.onSurface || !here.body) return [];
    const radius = here.radius || 0;
    return bookmarks.filter((row) => row.kind === "surface" && same(row.body, here.body) && finite(row.lat) && finite(row.lon))
      .map((row) => {
        const way = radius ? surface({lat: here.lat, lon: here.lon}, {lat: row.lat, lon: row.lon}, radius) : {metres: null, bearing: null};
        const turn = finite(here.heading) && finite(way.bearing) ? ((way.bearing - here.heading + 540) % 360) - 180 : null;
        return {...row, metres: way.metres, bearing: way.bearing, turn};
      })
      .sort((a, b) => (a.metres ?? 9e15) - (b.metres ?? 9e15));
  }

  function nearest(bookmarks, here, count = 1) {
    return bookmarks.filter((row) => row.coords && !same(row.system, here.system))
      .map((row) => ({...row, ly: lightYears(here.coords, row.coords)}))
      .filter((row) => row.ly !== null)
      .sort((a, b) => a.ly - b.ly)
      .slice(0, count);
  }

  // A system's coordinates: from your own travels (the Local API), else EDSM when you allow it.
  async function coordsOf(system, useEdsm) {
    const name = text(system, 80);
    if (!name) return null;
    const visited = await vc.api.get("/exploration/systems", {query: name, limit: 10}).catch(() => null);
    const row = ((visited && visited.systems) || []).find((item) => same(item.system, name));
    if (row && Array.isArray(row.position) && row.position.every(finite)) return row.position.map(Number);
    if (!useEdsm) return null;
    try {
      const response = await fetch(`https://www.edsm.net/api-v1/system?systemName=${encodeURIComponent(name)}&showCoordinates=1`);
      const found = await response.json();
      if (found && found.coords) return [found.coords.x, found.coords.y, found.coords.z].map(Number);
    } catch (_error) {
      // EDSM unreachable: the bookmark is kept without its distance.
    }
    return null;
  }

  // -- backup ---------------------------------------------------------------------------------
  async function exportAll() {
    const [log, bookmarks, checklist] = await Promise.all(["log", "bookmarks", "checklist"].map((key) => vc.storage.get(key)));
    return {app: "Flight Notebook", version: VERSION, exported: new Date().toISOString(),
      log: log || [], bookmarks: bookmarks || [], checklist: checklist || []};
  }

  // A backup read back: "merge" keeps what's here and adds (or updates) by id; "replace" starts over from it.
  async function importAll(data, mode = "merge") {
    if (!data || data.app !== "Flight Notebook" || !Array.isArray(data.log) || !Array.isArray(data.bookmarks)) {
      throw new Error("That isn't a Flight Notebook backup");
    }
    const incoming = {log: data.log.map(entry), bookmarks: data.bookmarks.map(bookmark),
      checklist: Array.isArray(data.checklist) ? data.checklist.filter((row) => row && text(row.text)).map((row) => ({text: text(row.text, 120), done: Boolean(row.done)})) : []};
    const counts = {};
    for (const key of ["log", "bookmarks"]) {
      const rows = mode === "replace" ? [] : await load(key);
      const byId = new Map(rows.map((row) => [row.id, row]));
      for (const row of incoming[key]) byId.set(row.id, row);
      counts[key] = incoming[key].length;
      await save(key, [...byId.values()]);
    }
    if (mode === "replace" || !(await vc.storage.get("checklist"))) await save("checklist", incoming.checklist);
    return counts;
  }

  root.Notebook = {VERSION, KINDS, STORAGE_BYTES, text, same, uid, tags, escape, lightYears, surface, metresText, lyText,
    whenText, load, save, update, usage, migrate, entry, bookmark, where, place, locate, hear, hearStatus, notesFor,
    bookmarksIn, spots, nearest, coordsOf, exportAll, importAll};
})(typeof self !== "undefined" ? self : this);
