// The galaxy's regions for the HUD's flat map (Expedition's, 6.0.1), from the same raster as the Galaxy Minimap and the Atlas. Half a
// megabyte, so it's asked for the first time that map is drawn, and kept.
import {decodeRegions} from '../galactic_map/regions.js';

const params = new URLSearchParams(location.search), AGAIN_MS = 15000;
let regions = null, asked = -Infinity;
// The regions, or null while they're on their way.
export function chart() {
  if (!regions && performance.now() - asked > AGAIN_MS) {
    asked = performance.now();
    fetch(`/api/file?${new URLSearchParams({token: params.get('token') || '', overlay: params.get('overlay') || 'navigation', name: 'regions'})}`)
      .then((answer) => answer.ok ? answer.json() : Promise.reject(new Error(`HTTP ${answer.status}`)))
      .then((raster) => { regions = decodeRegions(raster); }, (error) => console.warn('Navigation HUD: the galaxy’s regions couldn’t be had yet:', error));
  }
  return regions;
}
