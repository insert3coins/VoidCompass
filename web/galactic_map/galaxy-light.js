// The galaxy's light (6.0.1), drawn from the 42 Codex regions themselves in the theme's colours: the arms and streams glow, the
// gaps and voids between them stay dark, the core is warm, and the stars come out as you close in. The Atlas and every flat map
// (galaxy-paint.js) draw it with this, so they always agree.
export const GALAXY_LIGHT = `
uniform sampler2D uGlowMap;
uniform vec3 uInk, uArm, uCore;
const vec2 GALAXY_CORE = vec2(25.2, 25900.0);
// The light at \`uv\` on the region map (\`elite\` the same place in light years, \`lyPx\` how many to a pixel), premultiplied;
// \`density\` how bright it is there, \`cover\` how much of what's under it the light hides. It fades out past the outermost
// regions, and as you close in: it's a glow across thousands of light years, and near to it's the dark between the stars.
vec3 galaxyLight(vec2 uv, vec2 elite, float lyPx, out float density, out float cover) {
  float inside = step(0.0, uv.x) * step(0.0, uv.y) * step(uv.x, 1.0) * step(uv.y, 1.0);
  float g = texture2D(uGlowMap, clamp(uv, 0.001, 0.999)).r * inside;
  float fromCore = length(elite - GALAXY_CORE);
  float disc = exp(-pow(fromCore / 26000.0, 1.7)), bulge = exp(-pow(fromCore / 5200.0, 2.0)) * inside;
  float level = min(1.0, pow(g, 1.6) * (0.3 + 0.7 * disc) + 0.5 * bulge);
  density = level;
  cover = (0.02 + 0.36 * level) * smoothstep(0.0, 0.25, g + bulge) * mix(0.3, 1.0, smoothstep(1.5, 40.0, lyPx));
  return mix(mix(uArm, uInk, 0.15 + 0.7 * level), uCore, bulge * 0.6) * cover;
}
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// One star in each cell of \`cell\` light years, most faint, a few bright, in the theme's text colour and the odd one in its accent;
// out once the cells are well apart on screen. A star keeps to its own cell (its glow ends before the cell does), or the cells would
// show as squares. They're only there to see by: the only systems drawn as systems are ones you've been to, your route and places.
vec3 starField(vec2 p, float cell, float lyPx, float seed) {
  vec2 c = floor(p / cell);
  float pick = hash12(c + seed * 1.7);
  if (pick < 0.3) return vec3(0.0);
  vec2 at = (c + 0.2 + 0.6 * hash22(c + seed)) * cell;
  float d = length(p - at) / lyPx, room = 0.19 * cell / lyPx, bright = pick * pick * pick * pick;
  float lit = smoothstep(min(1.0 + bright * 1.3, room), 0.0, d) * (0.3 + 0.7 * bright) + exp(-d * d / (3.0 + 18.0 * bright)) * bright * 0.4 * smoothstep(room, room * 0.4, d);
  return mix(uInk, uArm, step(0.82, hash12(c + seed * 3.3))) * lit * smoothstep(6.0, 18.0, cell / lyPx);
}
// The stars, more where the regions are bright, finer ones as you close in.
vec3 closeIn(vec2 p, float lyPx, float density, vec3 light) {
  float many = 0.35 + 1.6 * density;
  vec3 field = starField(p, 2200.0, lyPx, 7.0) * 0.3 + starField(p, 300.0, lyPx, 1.0) * many + starField(p, 95.0, lyPx, 5.0) * many * 0.8
             + starField(p, 32.0, lyPx, 3.0) * many * 0.6 + starField(p, 11.0, lyPx, 8.0) * many * 0.45;
  return light + field * 0.75;
}`;

// The theme's colours for it: the stars and bright arms in its text colour, the faint glow in its accent, the core in its yellow.
export function themeLight(theme, colour) {
  return {ink: colour(theme.text, '#dcebf3'), arm: colour(theme.accent, '#00d1ff'), core: colour(theme.yellow || theme.orange, '#ffd166')};
}

// How bright each region reads, from what Universal Cartographics named it: the arms and streams carry the galaxy's light, the gaps
// and voids between them are dark, everything else sits between. Averaged down to 512 cells and blurred across about 1,600 ly, so
// the arms are soft bands of light rather than region-shaped blocks. Worked out once for each region map.
const BRIGHT = /\b(arm|spur|stream|conflux|straits|centre)\b/i;
const DARK = /\b(gap|void|abyss|rift|vault|veils|tenebrae|acheron)\b/i;
export const GLOW_SIZE = 512;
const glows = new WeakMap();
export function glowOf(regions) {
  if (!regions?.ids) return null;
  if (glows.has(regions)) return glows.get(regions);
  const {ids, size, names = []} = regions, tones = names.map((name, id) => !id ? 0 : BRIGHT.test(name) ? 1 : DARK.test(name) ? .28 : .62);
  const step = Math.max(1, Math.floor(size / GLOW_SIZE));
  let field = new Float32Array(GLOW_SIZE * GLOW_SIZE);
  for (let z = 0; z < GLOW_SIZE; z += 1) for (let x = 0; x < GLOW_SIZE; x += 1) {
    let sum = 0;
    for (let dz = 0; dz < step; dz += 1) { const row = (z * step + dz) * size + x * step; for (let dx = 0; dx < step; dx += 1) sum += tones[ids[row + dx]] || 0; }
    field[z * GLOW_SIZE + x] = sum / (step * step);
  }
  for (let pass = 0; pass < 3; pass += 1) field = blur(field, GLOW_SIZE, 6);
  const data = new Uint8Array(GLOW_SIZE * GLOW_SIZE);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.round(Math.min(1, field[index]) * 255);
  const glow = {data, size: GLOW_SIZE};
  glows.set(regions, glow);
  return glow;
}
// A separable box blur; three passes come close to a Gaussian.
function blur(source, size, radius) {
  const across = new Float32Array(source.length), out = new Float32Array(source.length), width = radius * 2 + 1;
  for (let z = 0; z < size; z += 1) {
    let sum = 0;
    for (let x = -radius; x <= radius; x += 1) sum += source[z * size + Math.min(size - 1, Math.max(0, x))];
    for (let x = 0; x < size; x += 1) { across[z * size + x] = sum / width; sum += source[z * size + Math.min(size - 1, x + radius + 1)] - source[z * size + Math.max(0, x - radius)]; }
  }
  for (let x = 0; x < size; x += 1) {
    let sum = 0;
    for (let z = -radius; z <= radius; z += 1) sum += across[Math.min(size - 1, Math.max(0, z)) * size + x];
    for (let z = 0; z < size; z += 1) { out[z * size + x] = sum / width; sum += across[Math.min(size - 1, z + radius + 1) * size + x] - across[Math.max(0, z - radius) * size + x]; }
  }
  return out;
}
