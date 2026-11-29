// Drawing a constellation in 2D: the night sky (the gallery's cards, the planetarium's constellations, the picture),
// and a plate from an old star atlas (the picture, on parchment, with its cartouche and catalogue of stars).
(function (root) {
  "use strict";

  const STAR_COLOURS = {
    O: "#9bb0ff", B: "#aabfff", A: "#cad7ff", F: "#f8f7ff", G: "#fff1dc", K: "#ffd2a1", M: "#ff9f73",
    L: "#d07a5c", T: "#b8654f", Y: "#9c5646", N: "#d8f0ff", H: "#b28cff",
  };
  // What a star's nights held, as small marks beside it.
  const MARKS = {
    first: {glyph: "◆", colour: "#6fe3ff", label: "First discoveries"},
    rare: {glyph: "✦", colour: "#ffd27a", label: "A rare world"},
    photo: {glyph: "▣", colour: "#f2e6c9", label: "A postcard"},
    capsule: {glyph: "⧗", colour: "#c9a7ff", label: "A time capsule left here"},
  };
  const LINE_COLOURS = {"Starlight white": "#e8f0ff", "Old gold": "#ffd27a"};
  const SERIF = '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif';
  const SANS = 'Bahnschrift, "Segoe UI", sans-serif';
  const SYMBOLS = '"Segoe UI Symbol", "Segoe UI", sans-serif';
  const INK = "#2b1d10";
  const PAPER = "#efe2c4";

  function starColour(kind) {
    const text = String(kind || "").toUpperCase();
    if (text.startsWith("D")) return "#eef6ff";
    if (text.startsWith("W")) return "#c4d4ff";
    if (text.includes("SUPERMASSIVE") || text === "H") return STAR_COLOURS.H;
    return STAR_COLOURS[text.charAt(0)] || "#e8eef5";
  }

  function rgba(hex, alpha) {
    const value = /^#([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    const number = value ? parseInt(value[1], 16) : 0xdce8ef;
    return `rgba(${number >> 16}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`;
  }

  /** The same sky every time for the same constellation. */
  function random(seed) {
    let state = seed >>> 0 || 1;
    return () => {
      state = Math.imul(state ^ (state >>> 15), 2246822507) ^ Math.imul(state ^ (state >>> 13), 3266489909);
      state ^= state >>> 16;
      return (state >>> 0) / 4294967296;
    };
  }

  function seedOf(text) {
    let hash = 2166136261;
    for (const char of String(text)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    return hash >>> 0;
  }

  function hours(seconds) {
    const value = Number(seconds || 0) / 3600;
    return value >= 1 ? `${value.toFixed(1)} h` : `${Math.round(value * 60)} min`;
  }

  function roman(number) {
    const table = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
      [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
    let left = Math.max(1, Math.trunc(number));
    let out = "";
    for (const [value, letters] of table) while (left >= value) { out += letters; left -= value; }
    return out;
  }

  function wrap(context, text, width) {
    const lines = [];
    let line = "";
    for (const word of String(text || "").split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function spaced(context, spacing) {
    if ("letterSpacing" in context) context.letterSpacing = `${spacing}px`;
  }

  function canvas(width, height) {
    if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
    const made = document.createElement("canvas");
    made.width = width;
    made.height = height;
    return made;
  }

  /** Each star's place, radius and rank (α first). */
  function geometry(item, box, sizes) {
    const longest = Math.max(1, ...item.stars.map((star) => star.dwell));
    const ranks = new Map([...item.stars].sort((a, b) => b.dwell - a.dwell).map((star, rank) => [star, rank]));
    const byKey = {};
    const stars = item.stars.map((star, index) => {
      const placed = {star, key: (item.keys || [])[index], rank: ranks.get(star),
        x: box.cx + star.x * box.scale, y: box.cy - star.y * box.scale,
        r: (sizes[0] + sizes[1] * Math.sqrt(star.dwell / longest)) * box.unit};
      byKey[placed.key] = placed;
      return placed;
    });
    return {stars, byKey};
  }

  /** A line between two stars, stopping short of each. */
  function segment(a, b, gapA, gapB, part = 1) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const end = Math.max(gapA, length * part - (part >= 1 ? gapB : 0));
    if (end <= gapA) return null;
    return [a.x + dx / length * gapA, a.y + dy / length * gapA, a.x + dx / length * end, a.y + dy / length * end];
  }

  /** Beside a point, or above or below it (`under`: below first), wherever no other label is, inside the bounds. */
  function placeLabel(context, label, x, y, r, size, placed, bounds, under = false) {
    const wide = context.measureText(label).width;
    const right = [x + r + 6, y + size * 0.35, "left"];
    const left = [x - r - 6, y + size * 0.35, "right"];
    const above = [x, y - r - 6, "center"];
    const below = [x, y + r + size + 4, "center"];
    for (const [lx, ly, align] of under ? [below, above, right, left] : [right, left, above, below]) {
      const left = align === "left" ? lx : align === "right" ? lx - wide : lx - wide / 2;
      const box = [left - 2, ly - size, left + wide + 2, ly + 3];
      if (box[0] < bounds[0] || box[2] > bounds[2] || box[1] < bounds[1] || box[3] > bounds[3]) continue;
      if (placed.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
      placed.push(box);
      return [lx, ly, align];
    }
    return null;
  }

  // -- the night sky ---------------------------------------------------------------------------------------------------
  function nightSky(context, width, height, rng, small) {
    const base = context.createLinearGradient(0, 0, width * 0.35, height);
    base.addColorStop(0, "#03050d");
    base.addColorStop(0.55, "#070c1e");
    base.addColorStop(1, "#02030a");
    context.fillStyle = base;
    context.fillRect(0, 0, width, height);
    const tilt = -0.55 + rng() * 0.5;
    const reach = Math.hypot(width, height);
    context.save();
    context.translate(width / 2, height / 2);
    context.rotate(tilt);
    // The galaxy's band, in three soft layers, and a few clouds of colour in it.
    for (let layer = 0; layer < 3; layer += 1) {
      const thick = height * (0.24 - layer * 0.07);
      const band = context.createLinearGradient(0, -thick, 0, thick);
      band.addColorStop(0, "rgba(120, 150, 255, 0)");
      band.addColorStop(0.5, layer ? `rgba(200, 205, 255, ${0.035 + layer * 0.02})` : "rgba(140, 165, 255, .06)");
      band.addColorStop(1, "rgba(120, 150, 255, 0)");
      context.fillStyle = band;
      context.fillRect(-reach, -thick, reach * 2, thick * 2);
    }
    context.globalCompositeOperation = "lighter";
    const tints = [[90, 120, 255], [150, 90, 220], [60, 160, 210], [220, 110, 160], [255, 190, 140]];
    for (let index = 0; index < (small ? 3 : 7); index += 1) {
      const [r, g, b] = tints[Math.floor(rng() * tints.length)];
      const x = (rng() - 0.5) * width * 1.1;
      const y = (rng() - 0.5) * height * 0.4;
      const radius = (0.12 + rng() * 0.22) * reach;
      const cloud = context.createRadialGradient(x, y, 0, x, y, radius);
      cloud.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.04 + rng() * 0.05})`);
      cloud.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      context.fillStyle = cloud;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
    // Dust: half anywhere, half in the band.
    const dust = small ? 120 : Math.round(width * height / 1500);
    for (let index = 0; index < dust; index += 1) {
      const inBand = index % 2 === 0;
      const x = (rng() - 0.5) * reach;
      const y = inBand ? (rng() + rng() + rng() - 1.5) * height * 0.16 : (rng() - 0.5) * reach;
      const r = rng() < 0.94 ? rng() * 0.7 + 0.2 : rng() * 1.2 + 0.7;
      const warm = rng();
      context.fillStyle = warm < 0.15 ? `rgba(255, 214, 170, ${0.2 + rng() * 0.45})` : warm < 0.3 ? `rgba(170, 195, 255, ${0.2 + rng() * 0.45})`
        : `rgba(225, 233, 255, ${0.12 + rng() * 0.5})`;
      context.beginPath();
      context.arc(x, y, r * (small ? 0.7 : 1), 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
    if (small) return;
    // A few brighter ones with little spikes.
    for (let index = 0; index < Math.round(width * height / 70000); index += 1) {
      const x = rng() * width;
      const y = rng() * height;
      const r = 0.8 + rng() * 1.2;
      const glow = context.createRadialGradient(x, y, 0, x, y, r * 5);
      glow.addColorStop(0, "rgba(235, 240, 255, .55)");
      glow.addColorStop(1, "rgba(235, 240, 255, 0)");
      context.fillStyle = glow;
      context.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
      context.strokeStyle = "rgba(235, 240, 255, .25)";
      context.lineWidth = 0.6;
      context.beginPath();
      context.moveTo(x - r * 4, y); context.lineTo(x + r * 4, y);
      context.moveTo(x, y - r * 4); context.lineTo(x, y + r * 4);
      context.stroke();
    }
  }

  /** The constellation itself, glowing: lines (only so far, while tracing), stars, their marks and names. */
  function glowingStars(context, item, box, options) {
    const {names = true, designations = true, small = false, progress = 1, focus = "", accent = "#00d1ff",
      text = "#dce8ef", labels = true, textScale = 1, bounds = [2, 2, box.width - 2, box.height - 2]} = options;
    const unit = box.unit;
    const {stars, byKey} = geometry(item, box, small ? [1.6, 2] : [3, 4.5]);
    const lines = item.lines || [];
    const shown = progress >= 1 ? lines.length : progress * lines.length;
    const reached = new Set(lines.length ? [lines[0][0]] : (item.keys || []).slice(0, 1));
    context.save();
    context.lineCap = "round";
    lines.forEach(([a, b], index) => {
      if (!byKey[a] || !byKey[b] || index >= shown) return;
      const part = Math.min(1, shown - index);
      const line = segment(byKey[a], byKey[b], byKey[a].r * 1.6 + 2 * unit, byKey[b].r * 1.6 + 2 * unit, part);
      reached.add(a);
      if (part >= 1) reached.add(b);
      if (!line) return;
      for (const [width, alpha, blur] of small ? [[1, 0.6, 0]] : [[5, 0.12, 10], [1.5, 0.8, 4]]) {
        context.shadowColor = accent;
        context.shadowBlur = blur * unit;
        context.strokeStyle = rgba(accent, alpha);
        context.lineWidth = width * unit;
        context.beginPath();
        context.moveTo(line[0], line[1]);
        context.lineTo(line[2], line[3]);
        context.stroke();
      }
    });
    context.shadowBlur = 0;
    // Still growing: a dashed line out to where the next star will be.
    if (!item.complete && !small && progress >= 1 && stars.length) {
      const last = byKey[(item.keys || [])[item.keys.length - 1]];
      const mid = stars.reduce((sum, star) => [sum[0] + star.x / stars.length, sum[1] + star.y / stars.length], [0, 0]);
      let dx = last.x - mid[0];
      let dy = last.y - mid[1];
      const length = Math.hypot(dx, dy) || 1;
      dx /= length;
      dy /= length;
      const x2 = last.x + dx * box.scale * 0.3;
      const y2 = last.y + dy * box.scale * 0.3;
      context.setLineDash([4 * unit, 6 * unit]);
      context.strokeStyle = rgba(accent, 0.45);
      context.lineWidth = unit;
      context.beginPath(); context.moveTo(last.x + dx * last.r * 2, last.y + dy * last.r * 2); context.lineTo(x2, y2); context.stroke();
      context.beginPath(); context.arc(x2, y2, 9 * unit, 0, Math.PI * 2); context.stroke();
      context.setLineDash([]);
      if (labels) {
        context.fillStyle = rgba(text, 0.5);
        context.font = `italic ${12 * unit * textScale}px ${SERIF}`;
        context.textAlign = "center";
        context.fillText("next star", x2, y2 + 24 * unit);
        context.textAlign = "left";
      }
    }
    // The stars: bigger the longer you stayed, coloured by their class; the brightest three with spikes.
    const drawn = [];
    const placed = [];
    for (const star of stars) {
      if (progress < 1 && !reached.has(star.key)) continue;
      const {x, y, r} = star;
      drawn.push({x, y, r, star: star.star, key: star.key});
      const colour = starColour(star.star.star);
      const halo = context.createRadialGradient(x, y, 0, x, y, r * 4.5);
      halo.addColorStop(0, colour);
      halo.addColorStop(0.22, rgba(colour, 0.45));
      halo.addColorStop(1, rgba(colour, 0));
      context.fillStyle = halo;
      context.beginPath(); context.arc(x, y, r * 4.5, 0, Math.PI * 2); context.fill();
      context.fillStyle = "#ffffff";
      context.beginPath(); context.arc(x, y, r * 0.55, 0, Math.PI * 2); context.fill();
      if (!small && star.rank < 3) {
        const long = r * (5.5 - star.rank * 1.2);
        for (const [ax, ay, reachOf] of [[1, 0, 1], [0, 1, 1], [0.707, 0.707, 0.45], [0.707, -0.707, 0.45]]) {
          const spike = long * reachOf;
          const ray = context.createLinearGradient(x - ax * spike, y - ay * spike, x + ax * spike, y + ay * spike);
          ray.addColorStop(0, rgba(colour, 0));
          ray.addColorStop(0.5, rgba("#ffffff", 0.75));
          ray.addColorStop(1, rgba(colour, 0));
          context.strokeStyle = ray;
          context.lineWidth = Math.max(0.6, unit * 0.9);
          context.beginPath(); context.moveTo(x - ax * spike, y - ay * spike); context.lineTo(x + ax * spike, y + ay * spike); context.stroke();
        }
      }
      if (focus && star.key === focus && !small) {
        context.strokeStyle = accent;
        context.lineWidth = 1.4 * unit;
        context.beginPath(); context.arc(x, y, r * 2.6 + 4 * unit, 0, Math.PI * 2); context.stroke();
      }
      if (!small && labels && (star.star.marks || []).length) {
        context.font = `${10 * unit * textScale}px ${SYMBOLS}`;
        context.textAlign = "center";
        star.star.marks.forEach((mark, place) => {
          const angle = Math.PI / 2 + (place - (star.star.marks.length - 1) / 2) * 0.55;
          context.fillStyle = MARKS[mark]?.colour || text;
          context.fillText(MARKS[mark]?.glyph || "•", x + Math.cos(angle) * (r * 2.3 + 10 * unit), y + Math.sin(angle) * (r * 2.3 + 10 * unit) + 3 * unit);
        });
        context.textAlign = "left";
      }
    }
    if (!small && labels && (names || designations)) {
      for (const star of [...stars].sort((a, b) => a.rank - b.rank)) {
        if (progress < 1 && !reached.has(star.key)) continue;
        const greek = designations ? star.star.designation || "" : "";
        const name = names ? star.star.system : "";
        if (!greek && !name) continue;
        const size = 12 * unit * textScale;
        context.font = `600 ${size}px ${SANS}`;
        spaced(context, 0.6 * unit);
        const label = [greek, name].filter(Boolean).join("  ");
        const spot = placeLabel(context, label, star.x, star.y, star.r * 1.8, size, placed, bounds);
        if (!spot) continue;
        const [lx, ly, align] = spot;
        context.textAlign = align;
        context.fillStyle = rgba(text, 0.78);
        context.strokeStyle = "rgba(2, 4, 11, .75)";
        context.lineWidth = 3.5 * unit;
        context.lineJoin = "round";
        context.strokeText(label, lx, ly);
        context.fillText(label, lx, ly);
        if (greek) {
          // The letter again, in the accent's colour, over the first of the label.
          const labelWidth = context.measureText(label).width;
          const left = align === "left" ? lx : align === "right" ? lx - labelWidth : lx - labelWidth / 2;
          context.textAlign = "left";
          context.fillStyle = accent;
          context.fillText(greek, left, ly);
        }
      }
      spaced(context, 0);
      context.textAlign = "left";
    }
    context.restore();
    return drawn;
  }

  /** One constellation, the night-sky way, into a context of width × height. `title`: the saved picture's name and
   *  legend under it; `transparent`: no sky behind (the planetarium's own). Returns the stars drawn, for picking. */
  function drawNight(context, item, width, height, options = {}) {
    const {title = false, legend = true, transparent = false, small = false} = options;
    const unit = options.unit || (title ? width / 1600 : 1);
    if (!transparent) nightSky(context, width, height, random(seedOf(item.name)), small);
    const reserve = title ? height * 0.22 : 0;
    const box = {cx: width / 2, cy: (height - reserve) / 2, scale: Math.min(width * 0.4, (height - reserve) * 0.42), unit, width, height};
    const drawn = glowingStars(context, item, box, {...options, unit, bounds: [2, 2, width - 2, height - reserve - 2]});
    if (title) {
      const text = options.text || "#dce8ef";
      context.save();
      context.fillStyle = text;
      context.font = `italic 600 ${Math.round(height * 0.058)}px ${SERIF}`;
      context.fillText(item.name, width * 0.05, legend ? height * 0.86 : height * 0.93);
      if (legend) {
        context.fillStyle = rgba(text, 0.72);
        context.font = `italic ${Math.round(height * 0.022)}px ${SERIF}`;
        context.fillText(`${item.epithet ? `${item.epithet}. ` : ""}${item.legend}`, width * 0.05, height * 0.905);
        context.fillStyle = options.accent || "#00d1ff";
        context.font = `700 ${Math.round(height * 0.016)}px Consolas, monospace`;
        spaced(context, height * 0.003);
        const where = item.region ? ` · ${item.region.toUpperCase()}` : "";
        context.fillText(`${item.from.toUpperCase()} – ${item.to.toUpperCase()} · ${item.stars.length} STARS${where} · VOID COMPASS`, width * 0.05, height * 0.945);
      }
      context.restore();
    }
    return drawn;
  }

  /** The planetarium's picture of a constellation: a square, transparent, the shape above and its name below. The
   *  stars' places are in the texture's pixels (for picking). */
  function drawDome(context, item, size, options = {}) {
    context.clearRect(0, 0, size, size);
    const unit = size / 640;
    const box = {cx: size / 2, cy: size * 0.45, scale: size * 0.36, unit, width: size, height: size};
    const drawn = glowingStars(context, item, box, {...options, unit, bounds: [4, 4, size - 4, size * 0.86]});
    const text = options.text || "#dce8ef";
    context.save();
    context.textAlign = "center";
    context.shadowColor = "rgba(0, 0, 0, .9)";
    context.shadowBlur = 8 * unit;
    context.fillStyle = rgba(text, options.focused ? 0.95 : 0.7);
    context.font = `italic 600 ${Math.round(size * (options.focused ? 0.056 : 0.06))}px ${SERIF}`;
    context.fillText(item.name, size / 2, size * 0.93);
    if (options.focused || !item.complete) {
      context.fillStyle = rgba(options.accent || "#00d1ff", 0.85);
      context.font = `700 ${Math.round(size * 0.022)}px Consolas, monospace`;
      spaced(context, size * 0.004);
      context.fillText(`${item.complete ? item.from.toUpperCase() : "STILL GROWING"} · ${item.stars.length} STARS`, size / 2, size * 0.975);
    }
    context.restore();
    return drawn;
  }

  // -- a plate from an old star atlas ----------------------------------------------------------------------------------
  function parchment(context, width, height, rng) {
    const base = context.createRadialGradient(width * 0.5, height * 0.45, 0, width * 0.5, height * 0.5, Math.hypot(width, height) * 0.6);
    base.addColorStop(0, "#f4e9cf");
    base.addColorStop(0.55, "#ebdbb8");
    base.addColorStop(1, "#cdb385");
    context.fillStyle = base;
    context.fillRect(0, 0, width, height);
    // Stains, foxing and grain: a page that's been looked at.
    for (let index = 0; index < 10; index += 1) {
      const x = rng() * width;
      const y = rng() * height;
      const radius = (0.05 + rng() * 0.22) * width;
      const stain = context.createRadialGradient(x, y, radius * 0.2, x, y, radius);
      stain.addColorStop(0, `rgba(140, 95, 40, ${0.02 + rng() * 0.05})`);
      stain.addColorStop(0.8, `rgba(120, 80, 30, ${0.015 + rng() * 0.03})`);
      stain.addColorStop(1, "rgba(120, 80, 30, 0)");
      context.fillStyle = stain;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    for (let index = 0; index < Math.round(width * height / 9000); index += 1) {
      context.fillStyle = `rgba(110, 70, 30, ${0.03 + rng() * 0.12})`;
      context.beginPath();
      context.arc(rng() * width, rng() * height, rng() * 1.6 + 0.3, 0, Math.PI * 2);
      context.fill();
    }
    const grain = canvas(256, 256);
    const grainContext = grain.getContext("2d");
    const pixels = grainContext.createImageData(256, 256);
    for (let index = 0; index < pixels.data.length; index += 4) {
      const value = 90 + Math.floor(rng() * 90);
      pixels.data[index] = value; pixels.data[index + 1] = value * 0.8; pixels.data[index + 2] = value * 0.55;
      pixels.data[index + 3] = Math.floor(rng() * 26);
    }
    grainContext.putImageData(pixels, 0, 0);
    context.save();
    context.fillStyle = context.createPattern(grain, "repeat");
    context.fillRect(0, 0, width, height);
    context.restore();
    context.strokeStyle = "rgba(120, 85, 40, .05)";
    context.lineWidth = 1;
    for (let index = 0; index < 160; index += 1) {
      const x = rng() * width;
      const y = rng() * height;
      const reach = 20 + rng() * 90;
      context.beginPath();
      context.moveTo(x, y);
      context.quadraticCurveTo(x + reach * 0.5, y + (rng() - 0.5) * 12, x + reach, y + (rng() - 0.5) * 6);
      context.stroke();
    }
    const edge = context.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.45, width / 2, height / 2, Math.hypot(width, height) * 0.58);
    edge.addColorStop(0, "rgba(90, 55, 20, 0)");
    edge.addColorStop(1, "rgba(90, 55, 20, .28)");
    context.fillStyle = edge;
    context.fillRect(0, 0, width, height);
  }

  /** The border: a double rule with a graduated band between, as engraved charts have. Returns the inner frame. */
  function border(context, width, height, unit) {
    const outer = 46 * unit;
    const band = 13 * unit;
    context.save();
    context.strokeStyle = INK;
    context.fillStyle = INK;
    context.lineWidth = 3.2 * unit;
    context.strokeRect(outer, outer, width - outer * 2, height - outer * 2);
    context.lineWidth = 1 * unit;
    const inner = outer + band;
    context.strokeRect(outer + 5 * unit, outer + 5 * unit, width - (outer + 5 * unit) * 2, height - (outer + 5 * unit) * 2);
    context.strokeRect(inner, inner, width - inner * 2, height - inner * 2);
    // The graduated band: alternate blocks, every 40 units, along each side.
    const step = 40 * unit;
    const top = outer + 5 * unit;
    const thick = inner - top;
    for (let x = inner, index = 0; x < width - inner; x += step, index += 1) {
      if (index % 2) continue;
      const wide = Math.min(step, width - inner - x);
      context.fillRect(x, top, wide, thick);
      context.fillRect(x, height - top - thick, wide, thick);
    }
    for (let y = inner, index = 0; y < height - inner; y += step, index += 1) {
      if (index % 2) continue;
      const tall = Math.min(step, height - inner - y);
      context.fillRect(top, y, thick, tall);
      context.fillRect(width - top - thick, y, thick, tall);
    }
    context.restore();
    return {x: inner, y: inner, w: width - inner * 2, h: height - inner * 2};
  }

  /** A faint graticule over the plate, curved as a conic chart's is, numbered with where the constellation lies from
   *  Sol: galactic longitude along the top, latitude down the sides. */
  function graticule(context, frame, item, unit, titled) {
    const [x, y, z] = item.centre || [0, 0, 0];
    const far = Math.hypot(x, z) > 1;
    const l0 = far ? (Math.atan2(-x, z) / Math.PI * 180 + 360) % 360 : 0;
    const b0 = far || Math.abs(y) > 1 ? Math.atan2(y, Math.hypot(x, z)) / Math.PI * 180 : 0;
    const cx = frame.x + frame.w / 2;
    const cy = frame.y + frame.h * 3.2;
    context.save();
    context.beginPath();
    context.rect(frame.x, frame.y, frame.w, frame.h);
    context.clip();
    context.strokeStyle = "rgba(43, 29, 16, .2)";
    context.lineWidth = 1 * unit;
    const rows = 7;
    const radii = [];
    for (let index = 0; index <= rows; index += 1) radii.push(cy - (frame.y + frame.h * index / rows));
    for (const radius of radii) {
      context.beginPath();
      context.arc(cx, cy, radius, Math.PI * 1.2, Math.PI * 1.8);
      context.stroke();
    }
    const columns = 9;
    const spread = Math.atan2(frame.w * 0.62, cy - frame.y - frame.h / 2);
    const angles = [];
    for (let index = -columns; index <= columns; index += 1) angles.push(-Math.PI / 2 + index * spread / columns);
    for (const angle of angles) {
      context.beginPath();
      context.moveTo(cx + Math.cos(angle) * radii[radii.length - 1] * 0.98, cy + Math.sin(angle) * radii[radii.length - 1] * 0.98);
      context.lineTo(cx + Math.cos(angle) * radii[0] * 1.02, cy + Math.sin(angle) * radii[0] * 1.02);
      context.stroke();
    }
    context.restore();
    // Numbers in the margin, as engraved charts number theirs.
    context.save();
    context.fillStyle = "rgba(43, 29, 16, .7)";
    context.font = `${11 * unit}px ${SERIF}`;
    context.textAlign = "center";
    angles.forEach((angle, index) => {
      if (index % 2) return;
      const px = cx + Math.cos(angle) * radii[0];
      if (px < frame.x + 20 * unit || px > frame.x + frame.w - 20 * unit) return;
      if (titled && Math.abs(px - (frame.x + frame.w / 2)) < 240 * unit) return;
      const value = ((l0 - (index - columns) * 2) % 360 + 360) % 360;
      context.fillText(`${Math.round(value)}°`, px, frame.y - 18 * unit);
    });
    context.textAlign = "right";
    radii.forEach((radius, index) => {
      if (index === 0 || index === rows) return;
      const py = cy - radius;
      const value = b0 + (rows / 2 - index) * 2;
      context.fillText(`${value >= 0 ? "+" : "−"}${Math.abs(Math.round(value))}°`, frame.x - 18 * unit, py + 4 * unit);
    });
    context.restore();
  }

  /** The paper showing round a label, so the lines don't run through it (as on printed charts). */
  function halo(context, text, x, y, unit) {
    context.save();
    context.strokeStyle = rgba(PAPER, 0.9);
    context.lineWidth = 5 * unit;
    context.lineJoin = "round";
    context.strokeText(text, x, y);
    context.restore();
  }

  function starSymbol(context, x, y, r, points) {
    context.beginPath();
    for (let index = 0; index < points * 2; index += 1) {
      const angle = -Math.PI / 2 + index * Math.PI / points;
      const reach = index % 2 ? r * 0.42 : r;
      context[index ? "lineTo" : "moveTo"](x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
    }
    context.closePath();
    context.fill();
  }

  function flourish(context, x, y, wide, unit, flip = 1) {
    context.save();
    context.strokeStyle = INK;
    context.lineWidth = 1.2 * unit;
    context.beginPath();
    for (const side of [-1, 1]) {
      context.moveTo(x, y);
      context.bezierCurveTo(x + side * wide * 0.25, y - flip * 14 * unit, x + side * wide * 0.45, y + flip * 10 * unit, x + side * wide * 0.5, y - flip * 2 * unit);
      context.moveTo(x + side * wide * 0.5, y - flip * 2 * unit);
      context.arc(x + side * wide * 0.5 - side * 4 * unit, y - flip * 2 * unit, 4 * unit, side > 0 ? 0 : Math.PI, side > 0 ? Math.PI * 2 : Math.PI * 3);
    }
    context.stroke();
    context.fillStyle = INK;
    starSymbol(context, x, y, 6 * unit, 4);
    context.restore();
  }

  function rule(context, x, y, wide, unit) {
    context.save();
    context.strokeStyle = INK;
    context.lineWidth = 0.9 * unit;
    context.beginPath();
    context.moveTo(x - wide / 2, y); context.lineTo(x - 8 * unit, y);
    context.moveTo(x + 8 * unit, y); context.lineTo(x + wide / 2, y);
    context.stroke();
    context.fillStyle = INK;
    context.beginPath();
    context.moveTo(x, y - 4 * unit); context.lineTo(x + 5 * unit, y); context.lineTo(x, y + 4 * unit); context.lineTo(x - 5 * unit, y);
    context.closePath();
    context.fill();
    context.restore();
  }

  /** The cartouche: its plate number, name, epithet, legend and lore, a catalogue of its stars, and when and whose. */
  function cartouche(context, item, box, unit, options) {
    context.save();
    context.fillStyle = "rgba(255, 249, 232, .55)";
    context.fillRect(box.x, box.y, box.w, box.h);
    context.strokeStyle = INK;
    context.lineWidth = 2.2 * unit;
    context.strokeRect(box.x, box.y, box.w, box.h);
    context.lineWidth = 0.8 * unit;
    context.strokeRect(box.x + 6 * unit, box.y + 6 * unit, box.w - 12 * unit, box.h - 12 * unit);
    for (const [cx, cy] of [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]]) {
      context.fillStyle = PAPER;
      context.beginPath(); context.arc(cx, cy, 10 * unit, 0, Math.PI * 2); context.fill();
      context.strokeStyle = INK; context.lineWidth = 1.4 * unit; context.stroke();
      context.fillStyle = INK;
      starSymbol(context, cx, cy, 5 * unit, 4);
    }
    const middle = box.x + box.w / 2;
    const room = box.w - 44 * unit;
    let y = box.y + 44 * unit;
    context.textAlign = "center";
    context.fillStyle = INK;
    context.font = `${13 * unit}px ${SERIF}`;
    spaced(context, 5 * unit);
    context.fillText(`TABULA ${roman(item.index)}`, middle, y);
    spaced(context, 0);
    y += 18 * unit;
    flourish(context, middle, y, room * 0.7, unit);
    y += 38 * unit;
    // The name, as large as fits, on two lines when it must.
    let size = 52 * unit;
    context.font = `italic 600 ${size}px ${SERIF}`;
    let nameLines = [item.name];
    while (context.measureText(item.name).width > room && size > 30 * unit) {
      size -= 2 * unit;
      context.font = `italic 600 ${size}px ${SERIF}`;
    }
    if (context.measureText(item.name).width > room) nameLines = wrap(context, item.name, room);
    for (const line of nameLines) {
      context.fillText(line, middle, y + size * 0.4);
      y += size * 1.05;
    }
    y += 6 * unit;
    if (item.epithet) {
      context.font = `${14 * unit}px ${SERIF}`;
      spaced(context, 2.5 * unit);
      context.fillText(item.epithet.toUpperCase(), middle, y);
      spaced(context, 0);
      y += 26 * unit;
    }
    rule(context, middle, y, room * 0.8, unit);
    y += 34 * unit;
    const bottom = box.y + box.h - 30 * unit;
    const footLines = 4;
    const foot = footLines * 20 * unit + 30 * unit;
    if (options.legend !== false) {
      context.font = `italic ${19 * unit}px ${SERIF}`;
      for (const line of wrap(context, item.legend, room).slice(0, 5)) {
        context.fillText(line, middle, y);
        y += 25 * unit;
      }
      y += 8 * unit;
      if (item.lore) {
        context.fillStyle = "rgba(43, 29, 16, .78)";
        context.font = `${15.5 * unit}px ${SERIF}`;
        const lore = wrap(context, item.lore, room);
        if (y + lore.length * 21 * unit < bottom - foot - 160 * unit) {
          for (const line of lore) {
            context.fillText(line, middle, y);
            y += 21 * unit;
          }
          y += 10 * unit;
        }
      }
    }
    // Its stars, catalogued.
    const rows = [...item.stars].sort((a, b) => b.dwell - a.dwell);
    const rowHeight = 21 * unit;
    const fits = Math.max(0, Math.floor((bottom - foot - y - 34 * unit) / rowHeight));
    if (fits >= 3) {
      context.fillStyle = INK;
      context.font = `${12 * unit}px ${SERIF}`;
      spaced(context, 4 * unit);
      context.fillText("STELLAE", middle, y);
      spaced(context, 0);
      y += 10 * unit;
      context.strokeStyle = "rgba(43, 29, 16, .5)";
      context.lineWidth = 0.7 * unit;
      context.beginPath(); context.moveTo(box.x + 30 * unit, y); context.lineTo(box.x + box.w - 30 * unit, y); context.stroke();
      y += 20 * unit;
      const left = box.x + 34 * unit;
      const right = box.x + box.w - 34 * unit;
      for (const star of rows.slice(0, fits)) {
        context.textAlign = "left";
        context.font = `italic ${16 * unit}px ${SERIF}`;
        context.fillText(star.designation || "", left, y);
        context.font = `${14.5 * unit}px ${SERIF}`;
        let name = star.system;
        while (context.measureText(name).width > room - 110 * unit && name.length > 4) name = `${name.slice(0, -2)}…`;
        context.fillText(name, left + 30 * unit, y);
        context.textAlign = "right";
        context.font = `italic ${14 * unit}px ${SERIF}`;
        context.fillText(hours(star.dwell), right, y);
        y += rowHeight;
      }
      context.textAlign = "center";
    }
    // Room to spare: where it lies in the galaxy.
    const spare = bottom - foot - y - 20 * unit;
    if (spare > 84 * unit) {
      const radius = Math.min(room * 0.34, (spare - 36 * unit) / 2);
      locator(context, item, middle, y + spare / 2 + 14 * unit, radius, unit);
    }
    // When, how long, where, whose.
    let footY = bottom - foot + 30 * unit;
    rule(context, middle, footY - 16 * unit, room * 0.5, unit);
    context.fillStyle = INK;
    context.font = `${13 * unit}px ${SERIF}`;
    spaced(context, 2 * unit);
    const lines = [`${item.from.toUpperCase()} – ${item.to.toUpperCase()}`,
      `${item.stars.length} STARS · ${item.sessions} NIGHTS${item.region ? ` · ${item.region.toUpperCase()}` : ""}`];
    for (const line of lines) {
      context.fillText(line, middle, footY + 8 * unit);
      footY += 20 * unit;
    }
    spaced(context, 0);
    context.font = `italic ${14 * unit}px ${SERIF}`;
    if (options.commander) context.fillText(`Charted on the travels of CMDR ${options.commander}`, middle, footY + 8 * unit);
    footY += 20 * unit;
    context.font = `${10 * unit}px ${SERIF}`;
    spaced(context, 4 * unit);
    context.fillStyle = "rgba(43, 29, 16, .6)";
    context.fillText("VOID COMPASS", middle, footY + 6 * unit);
    context.restore();
  }

  /** Where it lies: the galaxy seen from above, the core in the middle, Sol below it, and the constellation. */
  function locator(context, item, cx, cy, radius, unit) {
    const rng = random(seedOf("the galaxy"));
    const span = 46000;
    const at = (x, z) => [cx + (x - 25.2) / span * radius, cy - (z - 25900) / span * radius];
    context.save();
    context.strokeStyle = "rgba(43, 29, 16, .55)";
    context.lineWidth = 0.8 * unit;
    context.beginPath(); context.arc(cx, cy, radius, 0, Math.PI * 2); context.stroke();
    context.setLineDash([2 * unit, 4 * unit]);
    context.beginPath(); context.arc(cx, cy, radius * 1.06, 0, Math.PI * 2); context.stroke();
    context.setLineDash([]);
    // Stippled, as an engraver would: the bulge, and four arms winding out.
    context.fillStyle = "rgba(43, 29, 16, .45)";
    const dots = Math.round(Math.min(900, radius / unit * 9));
    for (let index = 0; index < dots; index += 1) {
      let x;
      let y;
      if (index < dots / 4) {
        const reach = Math.abs(rng() + rng() - 1) * radius * 0.2;
        const angle = rng() * Math.PI * 2;
        [x, y] = [Math.cos(angle) * reach, Math.sin(angle) * reach * 0.8];
      } else {
        const arm = index % 4;
        const t = 0.12 + rng() * 0.86;
        const angle = arm * Math.PI / 2 + Math.log(t) * 2.4 + (rng() - 0.5) * 0.35;
        const reach = t * radius * 0.96 + (rng() - 0.5) * radius * 0.05;
        [x, y] = [Math.cos(angle) * reach, Math.sin(angle) * reach];
      }
      context.beginPath();
      context.arc(cx + x, cy + y, (0.5 + rng() * 0.9) * unit, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = INK;
    const [sx, sy] = at(0, 0);
    context.beginPath(); context.arc(sx, sy, 4 * unit, 0, Math.PI * 2); context.stroke();
    context.beginPath(); context.arc(sx, sy, 1.4 * unit, 0, Math.PI * 2); context.fill();
    context.font = `italic ${13 * unit}px ${SERIF}`;
    context.textAlign = "left";
    context.fillText("Sol", sx + 8 * unit, sy + 12 * unit);
    let [px, py] = at(item.centre?.[0] || 0, item.centre?.[2] || 0);
    const out = Math.hypot(px - cx, py - cy);
    if (out > radius) [px, py] = [cx + (px - cx) / out * radius, cy + (py - cy) / out * radius];
    context.fillStyle = PAPER;
    context.beginPath(); context.arc(px, py, 9 * unit, 0, Math.PI * 2); context.fill();
    context.fillStyle = INK;
    starSymbol(context, px, py, 8 * unit, 5);
    context.textAlign = "center";
    context.font = `${10.5 * unit}px ${SERIF}`;
    spaced(context, 3 * unit);
    context.fillText("WHERE IT LIES", cx, cy - radius - 14 * unit);
    spaced(context, 0);
    context.restore();
  }

  function compassRose(context, x, y, size, unit) {
    context.save();
    context.translate(x, y);
    context.fillStyle = INK;
    context.strokeStyle = INK;
    context.lineWidth = 0.8 * unit;
    context.beginPath(); context.arc(0, 0, size * 0.78, 0, Math.PI * 2); context.stroke();
    for (let index = 0; index < 8; index += 1) {
      const angle = index * Math.PI / 4 - Math.PI / 2;
      const reach = index % 2 ? size * 0.55 : size;
      context.beginPath();
      context.moveTo(Math.cos(angle) * reach, Math.sin(angle) * reach);
      context.lineTo(Math.cos(angle + 0.18) * size * 0.16, Math.sin(angle + 0.18) * size * 0.16);
      context.lineTo(0, 0);
      context.closePath();
      context.fill();
      context.beginPath();
      context.moveTo(Math.cos(angle) * reach, Math.sin(angle) * reach);
      context.lineTo(Math.cos(angle - 0.18) * size * 0.16, Math.sin(angle - 0.18) * size * 0.16);
      context.lineTo(0, 0);
      context.closePath();
      context.stroke();
    }
    context.font = `italic ${13 * unit}px ${SERIF}`;
    context.textAlign = "center";
    context.fillText("the Core", 0, -size - 8 * unit);
    context.restore();
  }

  /** A plate from an old star atlas, width × height (16:10): parchment, an engraved border and graticule, the stars
   *  in ink with a wash of their colour, Bayer's letters, and the cartouche. */
  function drawAtlas(context, item, width, height, options = {}) {
    const unit = width / 1600;
    const rng = random(seedOf(`${item.name} plate`));
    parchment(context, width, height, rng);
    const frame = border(context, width, height, unit);
    graticule(context, frame, item, unit, Boolean(item.region));
    // The title along the top: the region it lies over.
    if (item.region) {
      context.save();
      context.fillStyle = PAPER;
      context.font = `${15 * unit}px ${SERIF}`;
      spaced(context, 6 * unit);
      const title = `· ${item.region.toUpperCase()} ·`;
      const wide = context.measureText(title).width + 30 * unit;
      context.fillRect(width / 2 - wide / 2, frame.y - 30 * unit, wide, 22 * unit);
      context.fillStyle = INK;
      context.textAlign = "center";
      context.fillText(title, width / 2, frame.y - 13 * unit);
      context.restore();
    }
    const panel = {x: frame.x + 34 * unit, y: frame.y + 40 * unit, w: 470 * unit, h: frame.h - 80 * unit};
    const chart = {x: panel.x + panel.w + 40 * unit, y: frame.y + 60 * unit,
      w: frame.x + frame.w - (panel.x + panel.w + 40 * unit) - 50 * unit, h: frame.h - 120 * unit};
    const box = {cx: chart.x + chart.w / 2, cy: chart.y + chart.h / 2, scale: Math.min(chart.w, chart.h) / 2 / 0.95, unit};
    const {stars, byKey} = geometry(item, box, [2.6, 7]);
    context.save();
    // A wash of colour, as a hand-coloured plate has: each star's, and a breath of blue over the figure.
    for (const star of stars) {
      const wash = context.createRadialGradient(star.x, star.y, 0, star.x, star.y, star.r * 5);
      wash.addColorStop(0, rgba(starColour(star.star.star), 0.42));
      wash.addColorStop(1, rgba(starColour(star.star.star), 0));
      context.fillStyle = wash;
      context.beginPath(); context.arc(star.x, star.y, star.r * 5, 0, Math.PI * 2); context.fill();
    }
    context.strokeStyle = rgba("#2b1d10", 0.85);
    context.lineWidth = 1.5 * unit;
    context.lineCap = "round";
    for (const [a, b] of item.lines || []) {
      if (!byKey[a] || !byKey[b]) continue;
      const line = segment(byKey[a], byKey[b], byKey[a].r * 2.1 + 3 * unit, byKey[b].r * 2.1 + 3 * unit);
      if (!line) continue;
      context.beginPath(); context.moveTo(line[0], line[1]); context.lineTo(line[2], line[3]); context.stroke();
    }
    for (const star of stars) {
      context.fillStyle = rgba(PAPER, 0.92);
      context.beginPath(); context.arc(star.x, star.y, star.r * 1.75, 0, Math.PI * 2); context.fill();
      context.fillStyle = INK;
      if (star.rank < 3) {
        starSymbol(context, star.x, star.y, star.r * 1.7, star.rank === 0 ? 8 : 6);
        context.beginPath(); context.arc(star.x, star.y, star.r * 0.7, 0, Math.PI * 2); context.fill();
      } else {
        context.beginPath(); context.arc(star.x, star.y, star.r, 0, Math.PI * 2); context.fill();
      }
      if ((star.star.marks || []).length) {
        context.font = `${11 * unit}px ${SYMBOLS}`;
        context.textAlign = "center";
        star.star.marks.forEach((mark, place) => {
          const angle = Math.PI / 2 + (place - (star.star.marks.length - 1) / 2) * 0.5;
          context.fillText(MARKS[mark]?.glyph || "•", star.x + Math.cos(angle) * (star.r * 2.4 + 10 * unit),
            star.y + Math.sin(angle) * (star.r * 2.4 + 10 * unit) + 4 * unit);
        });
        context.textAlign = "left";
      }
    }
    // Bayer's letters, and the names in small capitals.
    const placed = [];
    const bounds = [chart.x - 40 * unit, chart.y - 40 * unit, frame.x + frame.w - 10 * unit, frame.y + frame.h - 10 * unit];
    for (const star of [...stars].sort((a, b) => a.rank - b.rank)) {
      if (options.designations !== false && star.star.designation) {
        context.font = `italic ${(star.rank < 3 ? 22 : 18) * unit}px ${SERIF}`;
        const spot = placeLabel(context, star.star.designation, star.x, star.y, star.r * 1.9, 18 * unit, placed, bounds);
        if (spot) {
          context.textAlign = spot[2];
          context.fillStyle = INK;
          halo(context, star.star.designation, spot[0], spot[1], unit);
          context.fillText(star.star.designation, spot[0], spot[1]);
        }
      }
      if (options.names !== false) {
        context.font = `${12.5 * unit}px ${SERIF}`;
        spaced(context, 1.6 * unit);
        const name = star.star.system.toUpperCase();
        const spot = placeLabel(context, name, star.x, star.y + 6 * unit, star.r * 2.2 + 10 * unit, 12.5 * unit, placed, bounds, true);
        if (spot) {
          context.textAlign = spot[2];
          context.fillStyle = "rgba(43, 29, 16, .82)";
          halo(context, name, spot[0], spot[1], unit);
          context.fillText(name, spot[0], spot[1]);
        }
        spaced(context, 0);
      }
    }
    context.textAlign = "left";
    context.restore();
    if (options.shape === "map") compassRose(context, frame.x + frame.w - 90 * unit, frame.y + frame.h - 100 * unit, 46 * unit, unit);
    cartouche(context, item, panel, unit, options);
  }

  root.SkyDraw = {STAR_COLOURS, MARKS, LINE_COLOURS, starColour, rgba, random, seedOf, hours, roman, drawNight, drawDome, drawAtlas};
})(typeof self !== "undefined" ? self : globalThis);
