// Starts the Galactic Atlas in its style: the one in the page's address (a style just chosen), else the one this
// commander last chose (Python keeps it), else Standard. Any error on the way is said on the loading card.
const say = (text) => {
  const line = document.getElementById('loading-status') || document.getElementById('fs-loading-line');
  if (line) line.textContent = text;
};
window.addEventListener('error', (event) => say(`Atlas script error: ${event.message || 'unknown error'}`));
window.addEventListener('unhandledrejection', (event) => say(`Atlas startup error: ${event.reason?.message || event.reason || 'unknown error'}`));

(async () => {
  const {MAP_STYLES, api} = await import('/map-styles.js');
  let id = new URLSearchParams(window.location.search).get('style');
  if (!MAP_STYLES.some((style) => style.id === id)) {
    try {
      const reply = await fetch(api('/api/style'), {cache: 'no-store'});
      id = reply.ok ? (await reply.json())?.style : '';
    } catch (_error) {
      id = '';
    }
  }
  const style = MAP_STYLES.find((row) => row.id === id) || MAP_STYLES[0];
  document.documentElement.dataset.mapStyle = style.id;
  await import(style.module);
})().catch((error) => {
  console.error(error);
  say(`Atlas module unavailable: ${error.message || error}`);
});
