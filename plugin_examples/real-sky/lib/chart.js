/* Real Sky's charts of Earth's sky, on a canvas: the Bright Star Catalogue in its own colours, the constellations'
 * borders and names, the Milky Way's plane, a grid, and marks of your own (where you are, where you've been).
 *
 *   Chart.whole(centreRa)          the whole sky (Hammer-Aitoff), centred on a right ascension
 *   Chart.close(ra, dec, degrees)  a patch of sky round a point (stereographic), `degrees` across
 *   Chart.draw(canvas, view, data, layers, marks)
 *
 * A view turns ra, dec into [x, y] on a unit chart (or null), and back. Needs lib/sky.js. */
(function (root) {
  "use strict";
  const S = root.Sky;
  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;

  /** The whole sky, 2√2 by √2 units, east to the left. */
  function whole(centre = 0) {
    return {
      kind: "whole", width: 4 * Math.SQRT2, height: 2 * Math.SQRT2, centre,
      project: (ra, dec) => S.hammer(ra, dec, centre),
      unproject: (x, y) => S.unhammer(x, y, centre),
      seam: (a, b) => Math.abs(a[0] - b[0]) > 1.4,
    };
  }

  /** A patch of sky round ra0, dec0, `across` degrees wide. */
  function close(ra0, dec0, across = 40) {
    const d0 = dec0 * RAD;
    const scale = 2 * Math.tan((across / 2) * RAD / 2);
    return {
      kind: "close", width: 2 * scale, height: 2 * scale, centre: ra0,
      project(ra, dec) {
        const d = dec * RAD;
        const h = (ra - ra0) * RAD;
        const cosc = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(h);
        if (cosc < 0) return null;
        const k = 2 / (1 + cosc);
        return [-k * Math.cos(d) * Math.sin(h), k * (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(h))];
      },
      unproject(x, y) {
        const p = Math.hypot(x, y);
        if (p < 1e-9) return [ra0, dec0];
        const c = 2 * Math.atan(p / 2);
        const dec = Math.asin(Math.cos(c) * Math.sin(d0) + (y * Math.sin(c) * Math.cos(d0)) / p) * DEG;
        const ra = ra0 + Math.atan2(-x * Math.sin(c), p * Math.cos(d0) * Math.cos(c) - y * Math.sin(d0) * Math.sin(c)) * DEG;
        return [((ra % 360) + 360) % 360, dec];
      },
      seam: () => false,
    };
  }

  const css = (name, fallback) => {
    const value = typeof getComputedStyle === "function" ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : "";
    return value || fallback;
  };

  /** The chart's frame on the canvas: its centre, units to pixels, and zoom/pan. */
  function frame(canvas, view, zoom = 1, pan = [0, 0]) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const unit = Math.min((width - 16) / view.width, (height - 16) / view.height) * zoom;
    return {width, height, unit, cx: width / 2 + pan[0], cy: height / 2 + pan[1],
      toPixel: ([x, y]) => [width / 2 + pan[0] + x * unit, height / 2 + pan[1] - y * unit],
      toChart: (px, py) => [(px - width / 2 - pan[0]) / unit, -(py - height / 2 - pan[1]) / unit]};
  }

  function polyline(ctx, view, f, points) {
    let last = null;
    ctx.beginPath();
    for (const [ra, dec] of points) {
      const at = view.project(ra, dec);
      if (!at) { last = null; continue; }
      const px = f.toPixel(at);
      if (!last || view.seam(last, at)) ctx.moveTo(px[0], px[1]);
      else ctx.lineTo(px[0], px[1]);
      last = at;
    }
    ctx.stroke();
  }

  /** Draws it all. data: {constellations, stars} (RealSky's). layers: {grid, milkyway, borders, names, stars, limit}.
   *  marks: [{ra, dec, kind, colour, size, label}]. Returns the frame (for clicks). */
  function draw(canvas, view, data, layers = {}, marks = [], zoom = 1, pan = [0, 0]) {
    const ratio = root.devicePixelRatio || 1;
    const f = frame(canvas, view, zoom, pan);
    canvas.width = Math.round(f.width * ratio);
    canvas.height = Math.round(f.height * ratio);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, f.width, f.height);
    const accent = css("--accent", "#00d1ff");
    const dim = css("--dim", "#607584");
    const border = css("--border", "#243746");

    // The sky's own edge, and its background.
    ctx.save();
    ctx.beginPath();
    if (view.kind === "whole") {
      for (let step = 0; step <= 360; step += 3) {
        const p = f.toPixel([2 * Math.SQRT2 * Math.cos(step * RAD), Math.SQRT2 * Math.sin(step * RAD)]);
        if (step === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
    } else {
      ctx.rect(0, 0, f.width, f.height);
    }
    ctx.fillStyle = "rgba(2, 6, 14, 0.92)";
    ctx.fill();
    ctx.clip();

    if (layers.milkyway !== false) {
      for (const [b, alpha, width] of [[0, 0.16, 26], [0, 0.10, 54]]) {
        ctx.strokeStyle = `rgba(150, 170, 210, ${alpha})`;
        ctx.lineWidth = width * Math.min(2, f.unit / 120);
        ctx.lineCap = "round";
        polyline(ctx, view, f, Array.from({length: 181}, (_, i) => S.fromGalacticAngles(i * 2, b)));
      }
      ctx.lineCap = "butt";
    }
    if (layers.grid !== false) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 0.6;
      for (let ra = 0; ra < 360; ra += view.kind === "whole" ? 30 : 15) {
        polyline(ctx, view, f, Array.from({length: 61}, (_, i) => [ra, -90 + i * 3]));
      }
      for (let dec = -60; dec <= 60; dec += 30) {
        polyline(ctx, view, f, Array.from({length: 121}, (_, i) => [i * 3, dec]));
      }
    }
    const table = data.constellations;
    if (table && layers.borders !== false) {
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.32;
      ctx.lineWidth = 0.7;
      ctx.setLineDash([3, 3]);
      for (const line of table.lines) {
        const points = [];
        for (let i = 0; i < line.length; i += 2) points.push([line[i], line[i + 1]]);
        polyline(ctx, view, f, points);
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    if (data.stars && layers.stars !== false) {
      const limit = layers.limit ?? 5.5;
      const grow = Math.max(0.7, Math.min(2.4, Math.sqrt(f.unit / 150)));
      for (const star of data.stars) {
        const mag = star[4];
        if (mag === null || mag > limit) continue;
        const at = view.project(star[2], star[3]);
        if (!at) continue;
        const [x, y] = f.toPixel(at);
        if (x < -4 || y < -4 || x > f.width + 4 || y > f.height + 4) continue;
        const r = Math.max(0.5, (limit + 1.2 - mag) * 0.42 * grow);
        ctx.fillStyle = S.colour(star[5]);
        ctx.globalAlpha = Math.min(1, 0.45 + (limit - mag) * 0.12);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (table && layers.names !== false) {
      ctx.font = `600 ${Math.max(9, Math.min(13, f.unit / 22))}px "Bahnschrift SemiCondensed", "Segoe UI", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = dim;
      for (const [abbr, [ra, dec]] of Object.entries(table.labels)) {
        const at = view.project(ra, dec);
        if (!at) continue;
        const [x, y] = f.toPixel(at);
        const label = f.unit > 170 ? table.names[abbr][0].toUpperCase() : abbr.toUpperCase();
        ctx.fillStyle = layers.highlight && layers.highlight.has(abbr) ? accent : dim;
        ctx.fillText(label, x, y);
      }
    }
    for (const mark of marks) {
      const at = view.project(mark.ra, mark.dec);
      if (!at) continue;
      const [x, y] = f.toPixel(at);
      const colour = mark.colour || accent;
      ctx.strokeStyle = colour;
      ctx.fillStyle = colour;
      ctx.lineWidth = 1.4;
      const size = mark.size || 4;
      ctx.beginPath();
      if (mark.kind === "here") {
        ctx.arc(x, y, size + 4, 0, Math.PI * 2);
        ctx.moveTo(x - size - 10, y); ctx.lineTo(x - size - 3, y);
        ctx.moveTo(x + size + 3, y); ctx.lineTo(x + size + 10, y);
        ctx.moveTo(x, y - size - 10); ctx.lineTo(x, y - size - 3);
        ctx.moveTo(x, y + size + 3); ctx.lineTo(x, y + size + 10);
        ctx.stroke();
      } else if (mark.kind === "ring") {
        ctx.globalAlpha = mark.alpha ?? 1;
        ctx.lineWidth = mark.width ?? 1.4;
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (mark.kind === "diamond") {
        ctx.moveTo(x, y - size); ctx.lineTo(x + size, y); ctx.lineTo(x, y + size); ctx.lineTo(x - size, y); ctx.closePath();
        ctx.stroke();
      } else {
        ctx.globalAlpha = mark.alpha ?? 0.85;
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (mark.label) {
        ctx.font = `700 10px Consolas, monospace`;
        ctx.textAlign = "left";
        ctx.fillText(mark.label, x + size + 6, y - size - 2);
      }
    }
    ctx.restore();
    return f;
  }

  root.Chart = {whole, close, draw, frame};
})(typeof self !== "undefined" ? self : globalThis);
