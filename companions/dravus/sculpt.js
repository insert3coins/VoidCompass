// Sculpting in numbers. A shape is a signed distance: how far a point is from its surface, negative inside. Shapes
// blend like clay (smin), carve (smax) and fold (a ripple added to the distance). sculpt() turns one into a mesh with
// surface nets and shades each vertex as it goes: darker deep in a crease (ambient occlusion), brighter on a crest,
// the way a painted miniature is washed and highlighted. Only numbers: a worker can run it (sculptor.js).

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function sphere(x, y, z, r) {
  return Math.sqrt(x * x + y * y + z * z) - r;
}

export function ellipsoid(x, y, z, a, b, c) {
  const u = x / a, v = y / b, w = z / c;
  const k0 = Math.sqrt(u * u + v * v + w * w);
  const p = u / a, q = v / b, s = w / c;
  const k1 = Math.sqrt(p * p + q * q + s * s);
  return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
}

// A rod with round ends, from a to b.
export function capsule(x, y, z, ax, ay, az, bx, by, bz, r) {
  const px = x - ax, py = y - ay, pz = z - az;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  const qx = px - dx * h, qy = py - dy * h, qz = pz - dz * h;
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - r;
}

// A cone with round ends: radius r1 at a, r2 at b.
export function roundCone(x, y, z, ax, ay, az, bx, by, bz, r1, r2) {
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const pax = x - ax, pay = y - ay, paz = z - az;
  const along = pax * bax + pay * bay + paz * baz;
  const past = along - l2;
  const wx = pax * l2 - bax * along, wy = pay * l2 - bay * along, wz = paz * l2 - baz * along;
  const x2 = wx * wx + wy * wy + wz * wz;
  const y2 = along * along * l2;
  const z2 = past * past * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(past) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(along) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + along * rr) * il2 - r1;
}

// A box of half-sizes bx, by, bz, its edges rounded by r.
export function box(x, y, z, bx, by, bz, r = 0) {
  const qx = Math.abs(x) - bx + r, qy = Math.abs(y) - by + r, qz = Math.abs(z) - bz + r;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

// Blend two shapes (k: how far the blend reaches), or carve one with another.
export function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export function smax(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

// How far a point is above a surface, along z: where a shape's front is at (x, y), for placing things on it.
export function front(field, x, y, from = 2, to = -1, step = 0.01) {
  for (let z = from; z > to; z -= step) if (field(x, y, z) < 0) return z;
  return null;
}

// The slope of a field at a point: its surface's normal there, [x, y, z].
export function slope(field, x, y, z, e = 0.004) {
  const n = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)];
  const length = Math.hypot(n[0], n[1], n[2]) || 1;
  return n.map((v) => v / length);
}

const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

// A field, meshed within min..max at the given step. shade(x, y, z, nx, ny, nz, ao, crest, rgb) colours each vertex
// (linear rgb, written into rgb); ao runs from 1 (open air) to 0 (buried), measured against `occluder` (the field
// itself unless other shapes crowd it); crest is the surface's curvature (positive on a ridge, negative in a crease).
// extras: {name: [size, fill(x, y, z, out)]}, more numbers for each vertex (where a print falls on it, say).
// What comes back is arrays: {count, position, normal, color, index, extras: {name: {size, values}}}.
export function sculpt(field, {min, max, step, shade = null, occluder = field, reach = 0.2, extras = {}, label = "shape"}) {
  const began = performance.now();
  const [x0, y0, z0] = min;
  const nx = Math.ceil((max[0] - x0) / step) + 1;
  const ny = Math.ceil((max[1] - y0) / step) + 1;
  const nz = Math.ceil((max[2] - z0) / step) + 1;
  const sy = nx, sz = nx * ny;
  const values = new Float32Array(nx * ny * nz);
  const done = new Uint8Array(nx * ny * nz);

  // Blocks far from the surface take one sample; only those near it are sampled point by point.
  const B = 6;
  const far = Math.sqrt(3) * B * step * 0.5 * 1.8;
  const near = [];
  for (let bk = 0; bk < nz - 1; bk += B) {
    const k1 = Math.min(bk + B, nz - 1);
    for (let bj = 0; bj < ny - 1; bj += B) {
      const j1 = Math.min(bj + B, ny - 1);
      for (let bi = 0; bi < nx - 1; bi += B) {
        const i1 = Math.min(bi + B, nx - 1);
        const d = field(x0 + (bi + i1) * 0.5 * step, y0 + (bj + j1) * 0.5 * step, z0 + (bk + k1) * 0.5 * step);
        if (Math.abs(d) > far) {
          for (let k = bk; k <= k1; k++) for (let j = bj; j <= j1; j++) values.fill(d, bi + j * sy + k * sz, i1 + 1 + j * sy + k * sz);
        } else near.push(bi, bj, bk, i1, j1, k1);
      }
    }
  }
  for (let n = 0; n < near.length; n += 6) {
    for (let k = near[n + 2]; k <= near[n + 5]; k++) {
      const z = z0 + k * step;
      for (let j = near[n + 1]; j <= near[n + 4]; j++) {
        const y = y0 + j * step;
        let at = near[n] + j * sy + k * sz;
        for (let i = near[n]; i <= near[n + 3]; i++, at++) {
          if (done[at]) continue;
          values[at] = field(x0 + i * step, y, z);
          done[at] = 1;
        }
      }
    }
  }

  // Surface nets: a vertex in every cell the surface passes through, where it crosses the cell's edges...
  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const cell = new Int32Array(cx * cy * cz).fill(-1);
  const offset = CORNER.map(([a, b, c]) => a + b * sy + c * sz);
  const points = [];
  const v = new Float64Array(8);
  for (let k = 0; k < cz; k++) {
    for (let j = 0; j < cy; j++) {
      for (let i = 0; i < cx; i++) {
        const base = i + j * sy + k * sz;
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const value = values[base + offset[c]];
          v[c] = value;
          if (value < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let px = 0, py = 0, pz = 0, count = 0;
        for (let e = 0; e < 12; e++) {
          const a = EDGE[e][0], b = EDGE[e][1];
          if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
          const t = v[a] / (v[a] - v[b]);
          const A = CORNER[a], C = CORNER[b];
          px += A[0] + (C[0] - A[0]) * t;
          py += A[1] + (C[1] - A[1]) * t;
          pz += A[2] + (C[2] - A[2]) * t;
          count++;
        }
        cell[i + j * cx + k * cx * cy] = points.length / 3;
        points.push(x0 + (i + px / count) * step, y0 + (j + py / count) * step, z0 + (k + pz / count) * step);
      }
    }
  }

  // ...and a quad across every grid edge the surface crosses, joining the four cells round it, facing out.
  const faces = [];
  const at = (i, j, k) => cell[i + j * cx + k * cx * cy];
  const quad = (a, b, c, d, out) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (out) faces.push(a, b, c, a, c, d);
    else faces.push(a, c, b, a, d, c);
  };
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const here = values[i + j * sy + k * sz] < 0;
        if (i < cx && j > 0 && k > 0 && j < cy && k < cz && here !== (values[i + 1 + j * sy + k * sz] < 0)) {
          quad(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k), here);
        }
        if (j < cy && i > 0 && k > 0 && i < cx && k < cz && here !== (values[i + (j + 1) * sy + k * sz] < 0)) {
          quad(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1), here);
        }
        if (k < cz && i > 0 && j > 0 && i < cx && j < cy && here !== (values[i + j * sy + (k + 1) * sz] < 0)) {
          quad(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k), here);
        }
      }
    }
  }

  // Each vertex settles onto the surface and faces along the field's slope; then how buried it is (three looks
  // outward: ambient occlusion) and how it curves (from its neighbours' normals: a crest or a crease) shade it.
  const count = points.length / 3;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const open = shade ? new Float32Array(count) : null;
  const more = Object.entries(extras).map(([name, [size, fill]]) => ({name, size, fill, values: new Float32Array(count * size), out: new Array(size).fill(0)}));
  const e = step * 0.5;
  for (let n = 0; n < count; n++) {
    let x = points[n * 3], y = points[n * 3 + 1], z = points[n * 3 + 2];
    const a = field(x + e, y - e, z - e), b = field(x - e, y - e, z + e);
    const c = field(x - e, y + e, z - e), d = field(x + e, y + e, z + e);
    let gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d;
    const length = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    gx /= length;
    gy /= length;
    gz /= length;
    const move = clamp((a + b + c + d) * 0.25, -step, step);
    x -= gx * move;
    y -= gy * move;
    z -= gz * move;
    position[n * 3] = x;
    position[n * 3 + 1] = y;
    position[n * 3 + 2] = z;
    normal[n * 3] = gx;
    normal[n * 3 + 1] = gy;
    normal[n * 3 + 2] = gz;
    for (const extra of more) {
      extra.fill(x, y, z, extra.out);
      for (let i = 0; i < extra.size; i++) extra.values[n * extra.size + i] = extra.out[i];
    }
    if (!shade) continue;
    let taken = 0, total = 0, weight = 1;
    for (let s = 1; s <= 3; s++) {
      const h = (reach * s) / 3;
      taken += (h - clamp(occluder(x + gx * h, y + gy * h, z + gz * h), 0, h)) * weight;
      total += h * weight;
      weight *= 0.7;
    }
    open[n] = 1 - taken / total;
  }
  let colour = null;
  if (shade) {
    const crest = new Float32Array(count);
    const seen = new Float32Array(count);
    const bend = (i, j) => {
      const dx = position[i * 3] - position[j * 3], dy = position[i * 3 + 1] - position[j * 3 + 1], dz = position[i * 3 + 2] - position[j * 3 + 2];
      const span = dx * dx + dy * dy + dz * dz;
      if (span < 1e-12) return;
      const turn = (normal[i * 3] - normal[j * 3]) * dx + (normal[i * 3 + 1] - normal[j * 3 + 1]) * dy + (normal[i * 3 + 2] - normal[j * 3 + 2]) * dz;
      const k = (2 * turn) / span;
      crest[i] += k;
      crest[j] += k;
      seen[i]++;
      seen[j]++;
    };
    for (let f = 0; f < faces.length; f += 3) {
      bend(faces[f], faces[f + 1]);
      bend(faces[f + 1], faces[f + 2]);
      bend(faces[f + 2], faces[f]);
    }
    colour = new Float32Array(count * 3);
    const rgb = [1, 1, 1];
    for (let n = 0; n < count; n++) {
      shade(position[n * 3], position[n * 3 + 1], position[n * 3 + 2], normal[n * 3], normal[n * 3 + 1], normal[n * 3 + 2], open[n],
        seen[n] ? crest[n] / seen[n] : 0, rgb);
      colour[n * 3] = rgb[0];
      colour[n * 3 + 1] = rgb[1];
      colour[n * 3 + 2] = rgb[2];
    }
  }

  performance.measure(`sculpt: ${label} (${count} vertices)`, {start: began});
  return {count, position, normal, color: colour, index: count > 65535 ? Uint32Array.from(faces) : Uint16Array.from(faces),
    extras: Object.fromEntries(more.map((extra) => [extra.name, {size: extra.size, values: extra.values}]))};
}
