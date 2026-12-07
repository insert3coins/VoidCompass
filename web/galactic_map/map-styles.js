// The Galactic Atlas's styles: each draws the same galaxy and the same journey in its own way. boot.js starts the one
// chosen (the page's ?style=, else the commander's saved one); either style's Style list switches to another, which
// Python saves (the Galaxy Minimap follows it) before the page starts again in the new one. A new style is a row here
// and a module that draws it.
export const MAP_STYLES = [
  { id: 'standard', label: 'Standard', module: '/app.js' },
  { id: 'paper', label: 'Paper', module: '/paper/atlas.js' },
];

const params = new URLSearchParams(window.location.search);
export const token = params.get('token') || '';
export const api = (path) => `${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;

/** A command for Python, read to the end (an unread reply holds native buffers until GC). */
export function command(payload) {
  return fetch(api('/api/command'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    .then(async (response) => { await response.arrayBuffer().catch(() => null); return response.ok; }).catch(() => false);
}

/** Fills a <select> with the styles, `current` chosen. */
export function styleOptions(select, current) {
  if (!select) return;
  select.replaceChildren(...MAP_STYLES.map((style) => new Option(style.label, style.id, style.id === current, style.id === current)));
}

/** Saves the style and starts the page again in it. `also`: more for the new page's address (layer: a layer to show). */
export async function switchStyle(id, also = {}) {
  if (!MAP_STYLES.some((style) => style.id === id)) return false;
  await command({ action: 'set_style', style: id });
  const next = new URLSearchParams(window.location.search);
  next.set('style', id);
  next.delete('layer');
  for (const [key, value] of Object.entries(also)) if (value) next.set(key, String(value));
  window.location.replace(`${window.location.pathname}?${next}`);
  return true;
}
