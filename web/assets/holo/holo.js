// A small hologram renderer (6.0.1): solid models lit in the theme's colour, with bright outlines and
// panel lines. Plain WebGL2, no library, so a phone has little to load. Models are built from surfaces (lofts), armour
// plates that follow them, bevelled boxes, cut shapes and tubes; each piece hangs on a bone so a suit can walk. y up,
// z toward the viewer, x to the viewer's right.

const TAU = Math.PI * 2;
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; },
  mix: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k],
};
// Column-major 4x4.
const M = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul: (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
  move: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  size: (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  rx: (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  ry: (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  rz: (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
  chain: (...list) => list.reduce((a, b) => M.mul(a, b)),
  point: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
  dir: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]],
  perspective: (fov, aspect, near, far) => { const f = 1 / Math.tan(fov / 2), d = 1 / (near - far); return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * d, -1, 0, 0, 2 * far * near * d, 0]; },
  look: (eye, at) => { const z = V.norm(V.sub(eye, at)), x = V.norm(V.cross([0, 1, 0], z)), y = V.cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, eye), -V.dot(y, eye), -V.dot(z, eye), 1]; },
};
const KIND = {solid: 0, visor: 1, lit: 2, warm: 3, ore: 4};

// ---- Building models ------------------------------------------------------------------------------------------
class Kit {
  constructor() { this.tri = []; this.seg = []; this.bone = 0; this.m = M.id(); this.tone = .7; this.kind = 'solid'; this.ink = .55; }
  // Build with another bone, place, tone or kind, then put things back.
  on(options, build) {
    const kept = [this.bone, this.m, this.tone, this.kind, this.ink];
    if (options.bone !== undefined) { this.bone = options.bone; if (!options.keep) this.m = M.id(); }
    if (options.m) this.m = M.mul(this.m, options.m);
    for (const key of ['tone', 'kind', 'ink']) if (options[key] !== undefined) this[key] = options[key];
    build(this); [this.bone, this.m, this.tone, this.kind, this.ink] = kept;
    return this;
  }
  // Both sides: built for the right (+x), mirrored for the left.
  both(build) { for (const side of [1, -1]) this.on({m: M.size(side, 1, 1)}, () => build(side)); return this; }
  triangle(a, b, c, na, nb, nc, tones) {
    const p = [a, b, c].map((v) => M.point(this.m, v)), face = V.cross(V.sub(p[1], p[0]), V.sub(p[2], p[0])); if (V.dot(face, face) < 1e-16) return;   // nothing to see
    const n = [na, nb || na, nc || na].map((v) => V.norm(M.dir(this.m, v))), lean = V.dot(face, V.add(V.add(n[0], n[1]), n[2]));
    for (const i of lean >= 0 ? [0, 1, 2] : [0, 2, 1]) this.tri.push(...p[i], ...n[i], tones ? tones[i] : this.tone, this.bone, KIND[this.kind]);
  }
  quad(a, b, c, d, n) { n = n || V.cross(V.sub(b, a), V.sub(d, a)); this.triangle(a, b, c, n); this.triangle(a, c, d, n); }
  line(points, ink = this.ink, closed = false) {
    const p = points.map((v) => M.point(this.m, v)); if (closed) p.push(p[0]);
    for (let i = 1; i < p.length; i++) for (const [end, side] of [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]]) this.seg.push(...p[i - 1], ...p[i], end, side, ink, this.bone);
    return this;
  }
  // A surface through cross-sections. Each ring: {at:[x,y,z], x, f, b, n}: half width, half depth front and back, and
  // how square it is. axis 'y' stacks them upward, 'z' runs them forward (then f and b are up and down).
  surface(rings, axis = 'y') {
    const fit = (key, u) => {
      const t = Math.min(rings.length - 1.0001, Math.max(0, u * (rings.length - 1))), i = Math.floor(t), k = t - i;
      const g = (j) => { const r = rings[Math.min(rings.length - 1, Math.max(0, j))]; return typeof key === 'number' ? r.at[key] : r[key] ?? (key === 'b' ? r.f : key === 'n' ? 2.3 : 0); };
      const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
      return .5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k);
    };
    const at = (u, v) => {
      const a = v * TAU, s = Math.sin(a), c = Math.cos(a), n = fit('n', u), e = 2 / n;
      const x = Math.sign(s) * Math.abs(s) ** e * fit('x', u), w = Math.sign(c) * Math.abs(c) ** e * (c > 0 ? fit('f', u) : fit('b', u));
      return axis === 'y' ? [fit(0, u) + x, fit(1, u), fit(2, u) + w] : [fit(0, u) + x, fit(1, u) + w, fit(2, u)];
    };
    const middle = (u) => [fit(0, u), fit(1, u), fit(2, u)];
    return {at, middle, normal: normalOf(at, middle)};
  }
  skin(surface, {u0 = 0, u1 = 1, rows = 18, cols = 28, caps = true} = {}) {
    const grid = [];
    for (let i = 0; i <= rows; i++) { const u = u0 + (u1 - u0) * i / rows; grid.push(Array.from({length: cols + 1}, (_, j) => [surface.at(u, j / cols), surface.normal(u, j / cols)])); }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const [a, na] = grid[i][j], [b, nb] = grid[i][j + 1], [c, nc] = grid[i + 1][j + 1], [d, nd] = grid[i + 1][j];
      this.triangle(a, b, c, na, nb, nc); this.triangle(a, c, d, na, nc, nd);
    }
    if (caps) for (const [row, u, out] of [[grid[0], u0, u0 + .01], [grid[rows], u1, u1 - .01]]) {
      const mid = surface.middle(u), n = V.sub(mid, surface.middle(out));
      for (let j = 0; j < cols; j++) this.triangle(mid, row[j][0], row[j + 1][0], n);
    }
    return this;
  }
  // A line drawn on a surface, through [u, v] points.
  seam(surface, points, ink = this.ink, lift = .0015) {
    const out = [];
    points.forEach((p, i) => {
      if (!i) return; const q = points[i - 1], steps = Math.max(2, Math.ceil(Math.abs(p[1] - q[1]) * 36 + Math.abs(p[0] - q[0]) * 18));
      for (let k = i === 1 ? 0 : 1; k <= steps; k++) { const u = q[0] + (p[0] - q[0]) * k / steps, v = q[1] + (p[1] - q[1]) * k / steps; out.push(V.add(surface.at(u, v), V.mul(surface.normal(u, v), lift))); }
    });
    return this.line(out, ink);
  }
  // Armour that follows a surface: rows of {u, l, r} (left and right edge as angles, 0 = front, .25 = its right),
  // standing `lift` off it with a bevelled edge.
  plate(surface, rows, {lift = .012, bevel = .008, cols = 8, ink = .95} = {}) {
    const F = [];
    rows.forEach((row, i) => { if (!i) { F.push(0); return; } const steps = Math.max(1, Math.ceil(Math.abs(row.u - rows[i - 1].u) * 22)); for (let k = 1; k <= steps; k++) F.push(i - 1 + k / steps); });
    const last = rows.length - 1, pick = (f, key) => { const i = Math.min(last - 1, Math.floor(f)); return rows[i][key] + (rows[i + 1][key] - rows[i][key]) * (f - i); };
    const spot = (f, t) => { const u = pick(f, 'u'), l = pick(f, 'l'), r = pick(f, 'r'); return [u, l + (r - l) * t]; };
    const raise = ([u, v], h) => V.add(surface.at(u, v), V.mul(surface.normal(u, v), h));
    const long = Math.hypot(...V.sub(raise(spot(0, .5), 0), raise(spot(last, .5), 0))) || 1;
    const R = F.length - 1, bs = Math.min(.3, bevel / long);
    const inner = (i, j) => { const f = (bs + (1 - 2 * bs) * F[i] / last) * last, wide = Math.hypot(...V.sub(raise(spot(f, 0), 0), raise(spot(f, 1), 0))) || 1, bt = Math.min(.3, bevel / wide); return spot(f, bt + (1 - 2 * bt) * j / cols); };
    const top = F.map((_, i) => Array.from({length: cols + 1}, (_, j) => { const p = inner(i, j); return [raise(p, lift), surface.normal(...p)]; }));
    for (let i = 0; i < R; i++) for (let j = 0; j < cols; j++) {
      const [a, na] = top[i][j], [b, nb] = top[i][j + 1], [c, nc] = top[i + 1][j + 1], [d, nd] = top[i + 1][j];
      this.triangle(a, b, c, na, nb, nc); this.triangle(a, c, d, na, nc, nd);
    }
    const loop = []; for (let j = 0; j <= cols; j++) loop.push([0, j]); for (let i = 1; i <= R; i++) loop.push([i, cols]); for (let j = cols - 1; j >= 0; j--) loop.push([R, j]); for (let i = R - 1; i > 0; i--) loop.push([i, 0]);
    const rim = loop.map(([i, j]) => { const p = spot(F[i], j / cols); return [top[i][j][0], raise(p, lift * .35), raise(p, -.004), surface.normal(...p)]; });
    const centre = raise(spot(last / 2, .5), 0);
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % rim.length];
      for (const [p, q, r, s] of [[a[0], b[0], b[1], a[1]], [a[1], b[1], b[2], a[2]]]) { let n = V.cross(V.sub(q, p), V.sub(s, p)); if (V.dot(n, V.sub(p, centre)) < 0) n = V.mul(n, -1); this.quad(p, q, r, s, n); }
    });
    this.line(rim.map((p) => p[0]), ink, true); this.line(rim.map((p) => p[1]), ink * .5, true);
    return this;
  }
  // A flat shape cut to a thickness, bevelled, lying in x/y and centred on z.
  cut(shape, depth, {bevel = .004, ink = .9, shrink = 1} = {}) {
    const area = shape.reduce((sum, p, i) => { const q = shape[(i + 1) % shape.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
    const p = area < 0 ? [...shape].reverse() : shape, count = p.length, face = [];
    for (let i = 0; i < count; i++) {   // each corner moved inward by the bevel
      const a = p[(i + count - 1) % count], b = p[i], c = p[(i + 1) % count];
      const n1 = V.norm([-(b[1] - a[1]), b[0] - a[0], 0]), n2 = V.norm([-(c[1] - b[1]), c[0] - b[0], 0]), s = V.norm(V.add(n1, n2)), k = Math.min(2.2, 1 / Math.max(.3, V.dot(s, n1)));
      face.push([b[0] + s[0] * bevel * k, b[1] + s[1] * bevel * k]);
    }
    const z = depth / 2;
    for (const side of [1, -1]) {
      const h = side * z, tris = ear(face);
      for (const [a, b, c] of tris) this.triangle([...face[a], h], [...face[b], h], [...face[c], h], [0, 0, side]);
      this.line(face.map((q) => [...q, h]), ink, true);
      for (let i = 0; i < count; i++) { const j = (i + 1) % count, e = V.norm([p[j][1] - p[i][1], -(p[j][0] - p[i][0]), side]); this.quad([...face[i], h], [...face[j], h], [...p[j], h - side * bevel], [...p[i], h - side * bevel], e); }
    }
    for (let i = 0; i < count; i++) { const j = (i + 1) % count; this.quad([...p[i], z - bevel], [...p[j], z - bevel], [...p[j], bevel - z], [...p[i], bevel - z], [p[j][1] - p[i][1], -(p[j][0] - p[i][0]), 0]); }
    return this;
  }
  box(w, h, d, options = {}) { const x = w / 2, y = h / 2, c = Math.min(options.corner ?? .25 * Math.min(w, h), x, y); return this.cut([[-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]], d, {bevel: Math.min(.008, d / 4), ...options}); }
  // A round piece along z.
  round(r, depth, {sides = 24, r2 = r, ink = .8, bevel = .12} = {}) {
    const ring = (radius, z) => Array.from({length: sides}, (_, i) => [Math.cos(i / sides * TAU) * radius, Math.sin(i / sides * TAU) * radius, z]);
    const z = depth / 2, b = Math.min(r * bevel, depth * .3), rings = [ring(r * (1 - bevel), -z), ring(r, -z + b), ring(r2, z - b), ring(r2 * (1 - bevel), z)];
    for (let k = 0; k < 3; k++) for (let i = 0; i < sides; i++) { const j = (i + 1) % sides, a = rings[k], c = rings[k + 1], lean = k === 0 ? -1 : k === 2 ? 1 : 0; const n = (p) => [p[0], p[1], lean * r * .9]; this.triangle(a[i], a[j], c[j], n(a[i]), n(a[j]), n(c[j])); this.triangle(a[i], c[j], c[i], n(a[i]), n(c[j]), n(c[i])); }
    for (const [loop, side] of [[rings[0], -1], [rings[3], 1]]) { for (let i = 0; i < sides; i++) this.triangle([0, 0, side * z], loop[i], loop[(i + 1) % sides], [0, 0, side]); this.line(loop, ink, true); }
    return this;
  }
  tube(path, r, {sides = 8, ink = 0, closed = false} = {}) {
    const count = path.length, rings = path.map((p, i) => {
      const before = path[closed ? (i + count - 1) % count : Math.max(0, i - 1)], after = path[closed ? (i + 1) % count : Math.min(count - 1, i + 1)];
      const t = V.norm(V.sub(after, before)), x = V.norm(V.cross(Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0], t)), y = V.cross(t, x);
      return Array.from({length: sides}, (_, k) => { const a = k / sides * TAU, n = V.add(V.mul(x, Math.cos(a)), V.mul(y, Math.sin(a))); return [V.add(p, V.mul(n, r)), n]; });
    });
    for (let i = 0; i < (closed ? count : count - 1); i++) for (let k = 0; k < sides; k++) {
      const A = rings[i], B = rings[(i + 1) % count], l = (k + 1) % sides;
      this.triangle(A[k][0], A[l][0], B[l][0], A[k][1], A[l][1], B[l][1]); this.triangle(A[k][0], B[l][0], B[k][0], A[k][1], B[l][1], B[k][1]);
    }
    if (!closed) for (const [ring, p, q] of [[rings[0], path[0], path[1]], [rings[count - 1], path[count - 1], path[count - 2]]]) for (let k = 0; k < sides; k++) this.triangle(p, ring[k][0], ring[(k + 1) % sides][0], V.sub(p, q));
    if (ink) this.line(path.map((p, i) => V.add(p, V.mul(rings[i][0][1], r * 1.04))), ink, closed);
    return this;
  }
}
function normalOf(at, middle) {
  return (u, v) => {
    const e = .004, a = at(Math.max(0, u - e), v), b = at(Math.min(1, u + e), v), c = at(u, v - e), d = at(u, v + e);
    const p = at(u, v), out = V.sub(p, middle(u)); let n = V.cross(V.sub(b, a), V.sub(d, c));
    if (Math.hypot(...n) < 1e-9) n = out;
    return V.norm(V.dot(n, out) < 0 ? V.mul(n, -1) : n);
  };
}
// Ear clipping, for a simple outline given anticlockwise.
function ear(p) {
  const left = p.map((_, i) => i), out = [], turn = (a, b, c) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
  for (let guard = 0; left.length > 3 && guard < 4000; guard++) {
    let found = false;
    for (let i = 0; i < left.length; i++) {
      const a = left[(i + left.length - 1) % left.length], b = left[i], c = left[(i + 1) % left.length];
      if (turn(a, b, c) <= 1e-12) continue;
      if (left.some((q) => q !== a && q !== b && q !== c && turn(a, b, q) >= 0 && turn(b, c, q) >= 0 && turn(c, a, q) >= 0)) continue;
      out.push([a, b, c]); left.splice(i, 1); found = true; break;
    }
    if (!found) break;
  }
  if (left.length === 3) out.push([...left]);
  return out;
}

// ---- Drawing them ---------------------------------------------------------------------------------------------
const BONES = 20;
const SOLID_VS = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 m;
  uniform mat4 pv; uniform mat4 bones[${BONES}]; uniform float swell; out vec3 N, W; out float tone; flat out int kind;
  void main() { mat4 b = bones[int(m.y + .5)]; vec4 w = b * vec4(p, 1.); N = mat3(b) * n; w.xyz += normalize(N) * swell; W = w.xyz; tone = m.x; kind = int(m.z + .5); gl_Position = pv * w; }`;
const SOLID_FS = `#version 300 es
  precision highp float; in vec3 N, W; in float tone; flat in int kind; out vec4 o;
  uniform vec3 eye, tint, deep, pale, warm, along; uniform float time, px, flat_, sweep;
  void main() {
    if (flat_ > 0.) { o = vec4(tint * flat_, 1.) * .9; return; }
    vec3 n = normalize(N), v = normalize(eye - W); if (dot(n, v) < 0.) n = -n;
    float key = max(dot(n, normalize(vec3(-.55, .75, .7))), 0.), fill = max(dot(n, normalize(vec3(.9, .1, .25))), 0.), rim = pow(1. - max(dot(n, v), 0.), 2.6);
    float gloss = pow(max(dot(reflect(-v, n), normalize(vec3(-.5, .8, .6))), 0.), 22.);
    vec3 c = mix(deep, tint, (.08 + .74 * key + .16 * fill + .1 * n.y) * tone * tone * 1.15 + .05);
    c += tint * rim * (.28 + .3 * tone) + pale * gloss * .34 * tone;
    if (kind == 1) { vec3 r = reflect(-v, n); float sky = smoothstep(-.15, .9, r.y), band = smoothstep(.02, .06, r.y) * (1. - smoothstep(.16, .42, r.y)); c = mix(deep * .7, tint, .16 + .5 * sky) + pale * (band * .5 + gloss * .7) + tint * rim * .9; }
    if (kind == 2) c = mix(tint, pale, .55);
    if (kind == 3) c = mix(deep, warm, .35 + .7 * key) + warm * rim * .5;
    if (kind == 4) { vec3 stone = mix(deep, tint, (.06 + .66 * key + .14 * fill) * .62 + .04) + tint * rim * .34 + pale * gloss * .1; float w = fwidth(tone) + .004, ore = 1. - smoothstep(-w, w, tone), lip = 1. - smoothstep(w, w * 3. + .02, abs(tone)); c = mix(stone, mix(deep, warm, .3 + .8 * key) + pale * gloss * .5 + warm * rim * .6, ore) + warm * lip * .35; }
    float line = .91 + .09 * step(.5, fract(gl_FragCoord.y / px / 3.5));
    float lift = sweep > -9. ? exp(-pow((dot(W, along) - sweep) * 16., 2.)) : 0.;
    c = c * line + tint * lift * .5;
    o = vec4(c, 1.) * .97;
  }`;
const LINE_VS = `#version 300 es
  layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in vec4 m;
  uniform mat4 pv; uniform mat4 bones[${BONES}]; uniform vec2 view; uniform float wide; out float ink;
  void main() { mat4 k = bones[int(m.w + .5)]; vec4 A = pv * (k * vec4(a, 1.)), B = pv * (k * vec4(b, 1.)); vec4 c = mix(A, B, m.x);
    vec2 d = (B.xy / B.w - A.xy / A.w) * view; d = length(d) > 0. ? normalize(d) : vec2(1., 0.);
    c.xy += vec2(-d.y, d.x) * m.y * wide / view * c.w; c.z -= .0009 * c.w; ink = m.z; gl_Position = c; }`;
const LINE_FS = `#version 300 es
  precision highp float; in float ink; out vec4 o; uniform vec3 tint, pale; void main() { o = vec4(mix(tint, pale, max(0., ink - .6) * .9), 1.) * min(1., ink); }`;

class Stage {
  constructor(canvas) {
    this.canvas = canvas; const gl = this.gl = canvas.getContext('webgl2', {antialias: true, alpha: true, premultipliedAlpha: true});
    const make = (vs, fs) => { const program = gl.createProgram(); for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(program, s); } gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program)); const cache = {}; return {program, at: (name) => cache[name] ??= gl.getUniformLocation(program, name)}; };
    this.solid = make(SOLID_VS, SOLID_FS); this.lines = make(LINE_VS, LINE_FS); this.models = new Map();
  }
  load(kit) {
    const gl = this.gl, pack = (data, layout) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); const stride = layout.reduce((a, b) => a + b); let at = 0; layout.forEach((size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, at * 4); at += size; }); return [vao, data.length / stride, buffer]; };
    return {tri: pack(kit.tri, [3, 3, 3]), seg: pack(kit.seg, [3, 3, 4])};
  }
  // Models built once, by name, and given back when there's no more use for them.
  drop(name) { const gl = this.gl, model = this.models.get(name); if (!model) return; for (const [vao, , buffer] of [model.tri, model.seg]) { gl.deleteVertexArray(vao); gl.deleteBuffer(buffer); } this.models.delete(name); }
  model(name, build) { if (!this.models.has(name)) { const kit = new Kit(); const extra = build(kit) || {}; this.models.set(name, {...this.load(kit), ...extra}); } return this.models.get(name); }
  begin({width, height, ratio, eye, at, fov = .42, depth = 3.2, colours, time = 0, sweep = -99, along = [0, 1, 0], shift = [0, 0]}) {
    const gl = this.gl, w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.pv = M.mul(M.mul(M.move(shift[0], shift[1], 0), M.perspective(fov, w / h, Math.max(.2, Math.hypot(...V.sub(eye, at)) - depth), Math.hypot(...V.sub(eye, at)) + depth + .8)), M.look(eye, at));
    this.frame = {width, height, ratio, eye, colours, time, sweep, along, w, h}; return this;
  }
  draw(model, bones, {outline = .0055, wide = 1.15, only} = {}) {
    const gl = this.gl, {eye, colours: c, time, sweep, along, ratio, w, h} = this.frame, flat = new Float32Array(BONES * 16);
    for (let i = 0; i < BONES; i++) flat.set(bones[i] || bones[0], i * 16);
    if (only !== 'lines') {
      const s = this.solid; gl.useProgram(s.program); gl.uniformMatrix4fv(s.at('pv'), false, this.pv); gl.uniformMatrix4fv(s.at('bones'), false, flat);
      gl.uniform3fv(s.at('eye'), eye); for (const key of ['tint', 'deep', 'pale', 'warm']) gl.uniform3fv(s.at(key), c[key]);
      gl.uniform1f(s.at('time'), time); gl.uniform1f(s.at('px'), ratio); gl.uniform1f(s.at('sweep'), sweep); gl.uniform3fv(s.at('along'), along); gl.bindVertexArray(model.tri[0]);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.uniform1f(s.at('swell'), outline); gl.uniform1f(s.at('flat_'), .95); gl.drawArrays(gl.TRIANGLES, 0, model.tri[1]);
      gl.disable(gl.CULL_FACE); gl.uniform1f(s.at('swell'), 0); gl.uniform1f(s.at('flat_'), 0); gl.drawArrays(gl.TRIANGLES, 0, model.tri[1]);
    }
    const l = this.lines; gl.useProgram(l.program); gl.uniformMatrix4fv(l.at('pv'), false, this.pv); gl.uniformMatrix4fv(l.at('bones'), false, flat);
    gl.uniform2f(l.at('view'), w, h); gl.uniform1f(l.at('wide'), wide * ratio); gl.uniform3fv(l.at('tint'), c.tint); gl.uniform3fv(l.at('pale'), c.pale); gl.depthMask(false); gl.bindVertexArray(model.seg[0]); gl.drawArrays(gl.TRIANGLES, 0, model.seg[1]); gl.depthMask(true);
    return this;
  }
  // Where a point of the model lands on the canvas, in CSS pixels.
  spot(p) { const m = this.pv, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15], c = M.point(m, p); return [(c[0] / w * .5 + .5) * this.frame.width, (.5 - c[1] / w * .5) * this.frame.height]; }
}
export {Kit, Stage, V, M, TAU};
