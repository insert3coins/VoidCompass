// The galaxy on a flat map (6.0.1): the Galaxy Minimap's, Expedition's small one on the Navigation HUD, its overlay and Pocket Deck,
// and the boot screen's backdrop. The graphics card draws it in a canvas of its own, a few milliseconds, and it's copied onto the
// map's canvas. Space is left clear, so the map's own background shows through. It's lit as the Atlas lights it (galaxy-light.js):
// the Codex regions' glow and stars in the theme's colours, their borders, and the one you're in picked out.
import {GALAXY_LIGHT, glowOf} from './galaxy-light.js';
import {rgb} from './flat-map.js';

const VERTEX = `#version 300 es
in vec2 aCorner;
uniform vec4 uView;
out vec2 vElite;
void main() { vElite = vec2(mix(uView.x, uView.z, aCorner.x * 0.5 + 0.5), mix(uView.w, uView.y, aCorner.y * 0.5 + 0.5)); gl_Position = vec4(aCorner, 0.0, 1.0); }`;
const FRAGMENT = `#version 300 es
precision highp float;
#define texture2D texture
${GALAXY_LIGHT}
uniform sampler2D uIds;
uniform vec2 uOrigin;
uniform float uExtent, uCurrent;
uniform vec3 uLine, uHere;
in vec2 vElite;
out vec4 outColour;
float regionAt(vec2 uv) { if (uv.x < 0.0 || uv.y < 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return 0.0; return floor(texture(uIds, uv).r * 255.0 + 0.5); }
void main() {
  vec2 uv = (vElite - uOrigin) / uExtent, duv = fwidth(uv);
  float lyPx = max(fwidth(vElite).x, fwidth(vElite).y), density, cover;
  float id = regionAt(uv), edges = 0.0, mine = 0.0;
  vec3 glow = galaxyLight(uv, vElite, lyPx, density, cover);
  vec3 light = closeIn(vElite, lyPx, density, glow);
  for (int i = 0; i < 4; i++) {
    vec2 offset = i == 0 ? vec2(duv.x, 0.0) : i == 1 ? vec2(-duv.x, 0.0) : i == 2 ? vec2(0.0, duv.y) : vec2(0.0, -duv.y);
    float other = regionAt(uv + offset);
    if (abs(other - id) > 0.5 && other > 0.5 && id > 0.5) { edges += 0.25; if (abs(id - uCurrent) < 0.5 || abs(other - uCurrent) < 0.5) mine = 1.0; }
  }
  // Premultiplied: the glow covers as much as it's bright, a star as much as it shines, and a border is ink laid over both.
  float shine = max(light.r - glow.r, max(light.g - glow.g, light.b - glow.b));
  vec4 lit = vec4(light, min(1.0, cover + shine));
  float here = step(0.5, id) * (1.0 - step(0.5, abs(id - uCurrent))) * step(0.5, uCurrent);
  lit = vec4(uHere, 1.0) * 0.06 * here + lit * (1.0 - 0.06 * here);
  outColour = mix(lit, vec4(mix(uLine, uHere, mine), 1.0), min(1.0, edges * 2.0) * (0.3 + mine * 0.4));
}`;

let gl = null, glCanvas = null, at = null, idsOf = undefined;
function ready(regions) {
  if (!gl) {
    glCanvas = document.createElement('canvas');
    gl = glCanvas.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: false});
    if (!gl) return false;
    glCanvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); gl = null; idsOf = undefined; });
    const shader = (type, source) => { const one = gl.createShader(type); gl.shaderSource(one, source); gl.compileShader(one); if (!gl.getShaderParameter(one, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(one)); return one; };
    const program = gl.createProgram(); gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(program); gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'aCorner'); gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const places = new Map(); at = (name) => { if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name)); return places.get(name); };
    gl.uniform1i(at('uGlowMap'), 0); gl.uniform1i(at('uIds'), 1);
  }
  // No regions (theirs hadn't come): only the stars, on nothing.
  if (idsOf !== regions) {
    const glow = regions ? glowOf(regions) : {size: 1, data: new Uint8Array(1)};
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, glow.size, glow.size, 0, gl.RED, gl.UNSIGNED_BYTE, glow.data);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, regions?.size || 1, regions?.size || 1, 0, gl.RED, gl.UNSIGNED_BYTE, regions?.ids || new Uint8Array(1));
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
    gl.uniform2f(at('uOrigin'), regions?.x0 ?? -1e7, regions?.z0 ?? -1e7); gl.uniform1f(at('uExtent'), regions?.extent || 1);
    idsOf = regions;
  }
  return true;
}

const unit = (value, fallback) => rgb(value, fallback).map((part) => part / 255);
const mixed = (a, b, t) => a.map((value, k) => value + (b[k] - value) * t);

// Onto `canvas` (`size` is its own pixels and their ratio to the page's), the square of the galaxy `view` shows, in `palette`'s
// colours. What comes back is where to name each region (unless `named` is false): its share of the map and the middle of what's
// in view, in page pixels.
export function paintGalaxy(canvas, size, view, {regions = null, palette = {}, hereId = 0, named = true} = {}) {
  const context = canvas.getContext('2d');
  context.save(); context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, size.width, size.height);
  if (ready(regions?.ids ? regions : null)) {
    if (glCanvas.width !== size.width || glCanvas.height !== size.height) { glCanvas.width = size.width; glCanvas.height = size.height; }
    const text = unit(palette.text, [220, 232, 239]), accent = unit(palette.accent, [0, 209, 255]), orange = unit(palette.orange, [255, 122, 24]);
    gl.viewport(0, 0, size.width, size.height);
    gl.uniform4f(at('uView'), view.left, view.top, view.left + view.span, view.top - view.span * size.height / size.width);
    gl.uniform3fv(at('uInk'), text); gl.uniform3fv(at('uArm'), accent); gl.uniform3fv(at('uCore'), unit(palette.yellow || palette.orange, [255, 209, 102]));
    gl.uniform3fv(at('uLine'), mixed(text, accent, .45)); gl.uniform3fv(at('uHere'), orange); gl.uniform1f(at('uCurrent'), hereId || 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    context.drawImage(glCanvas, 0, 0);
  }
  context.restore();
  return named && regions?.idAt ? spotsIn(regions, view, size) : [];
}

// Each region on the map: its share of it, and the middle of its part, from the region map itself.
function spotsIn(regions, view, size) {
  const step = view.span / size.width, stride = Math.max(1, Math.round(size.ratio * 2)), sums = new Map();
  for (let py = 0; py < size.height; py += stride) {
    const z = view.top - (py + .5) * step;
    for (let px = 0; px < size.width; px += stride) {
      const id = regions.idAt(view.left + (px + .5) * step, z);
      if (!id) continue;
      const sum = sums.get(id) || [0, 0, 0];
      sum[0] += px; sum[1] += py; sum[2] += 1; sums.set(id, sum);
    }
  }
  const cells = (size.width / stride) * (size.height / stride);
  return [...sums.entries()].map(([id, sum]) => ({id, name: regions.names[id] || '', share: sum[2] / cells, x: sum[0] / sum[2] / size.ratio, y: sum[1] / sum[2] / size.ratio}))
    .sort((a, b) => b.share - a.share);
}
