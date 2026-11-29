// Saving the film: each frame, the galaxy and everything over it (the chapter, the crew's words, a postcard, the places'
// names, the month) drawn into one 1920 x 1080 picture, and recorded with the film's own mix (its music and the crew's
// voices) by the browser's MediaRecorder: an MP4 where the browser can make one, else a WebM. It records as it plays,
// so a film takes as long to save as to watch; the picture it records is the one on screen meanwhile.
const FONT = '"Bahnschrift SemiBold", "Bahnschrift", "Segoe UI", sans-serif';
const BODY = '"Segoe UI", sans-serif';
const MONO = 'Consolas, "Cascadia Mono", monospace';
const KINDS = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
const WHO = {watcher: "#e0574f", aster: "#d9a441", axiom: "#8f9bff", meridian: "#3fbf8f", lyra: "#74ddff", nova: "#e3b0ff"};
const $ = (id) => document.getElementById(id);

/** What it can record here: a MediaRecorder type, or "" when it can't. */
export function recordingKind() {
  if (typeof MediaRecorder === "undefined") return "";
  return KINDS.find((kind) => MediaRecorder.isTypeSupported(kind)) || "";
}

function wrap(c, text, width) {
  const lines = [];
  let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (c.measureText(next).width > width && line) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export class Recorder {
  /** `officer`: the speaker's display canvas now (or null), to draw in the corner as the page shows it. */
  constructor({galaxy, context, mix, accent = "#00d1ff", brand = "", width = 1920, height = 1080, officer = () => null}) {
    this.galaxy = galaxy;
    this.officer = officer;
    this.context = context;
    this.mix = mix;
    this.accent = accent;
    this.brand = brand;
    this.width = width;
    this.height = height;
    this.kind = recordingKind();
    this.fades = {};
  }

  get extension() { return this.kind.startsWith("video/mp4") ? "mp4" : "webm"; }
  get seconds() { return this.started ? (performance.now() - this.started) / 1000 : 0; }

  /** The picture being recorded, to show on screen while it records. */
  start() {
    if (!this.kind) throw new Error("Films can't be recorded here");
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.canvas.className = "vw-recording-view";
    this.c = this.canvas.getContext("2d");
    this.galaxy.fixedSize = [this.width, this.height];
    this.galaxy.resize();
    this.galaxy.afterRender = () => this.draw();
    this.destination = this.context.createMediaStreamDestination();
    this.mix.connect(this.destination);
    const stream = new MediaStream([...this.canvas.captureStream(30).getVideoTracks(), ...this.destination.stream.getAudioTracks()]);
    this.chunks = [];
    this.recorder = new MediaRecorder(stream, {mimeType: this.kind, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 192_000});
    this.recorder.ondataavailable = (event) => { if (event.data?.size) this.chunks.push(event.data); };
    this.stopped = new Promise((resolve) => { this.recorder.onstop = resolve; });
    this.recorder.start(1000);
    this.started = performance.now();
    return this.canvas;
  }

  /** The film, as a Blob. */
  async stop() {
    if (this.recorder?.state !== "inactive") this.recorder.stop();
    await this.stopped;
    this.cleanup();
    return new Blob(this.chunks, {type: this.kind.split(";")[0]});
  }

  cancel() {
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    this.cleanup();
    this.chunks = [];
  }

  cleanup() {
    this.galaxy.afterRender = null;
    this.galaxy.fixedSize = null;
    this.galaxy.resize();
    try { this.mix.disconnect(this.destination); } catch { /* already */ }
    this.canvas?.remove();
  }

  /** How far in (0..1) a piece of the picture has faded since it last changed. */
  fade(name, key, ms = 900) {
    const now = performance.now();
    if (this.fades[name]?.key !== key) this.fades[name] = {key, since: now};
    return Math.min(1, (now - this.fades[name].since) / ms);
  }

  text(words, x, y, {size = 32, font = FONT, colour = "#ffffff", align = "left", spacing = 0, alpha = 1, shadow = 18} = {}) {
    const c = this.c;
    c.save();
    c.globalAlpha = alpha;
    c.font = `${size}px ${font}`;
    c.fillStyle = colour;
    c.textAlign = align;
    if ("letterSpacing" in c) c.letterSpacing = `${spacing}px`;
    c.shadowColor = "rgba(0,0,0,.65)";
    c.shadowBlur = shadow;
    c.fillText(words, x, y);
    c.restore();
  }

  draw() {
    const c = this.c;
    const W = this.width, H = this.height;
    c.drawImage(this.galaxy.renderer.domElement, 0, 0, W, H);
    this.labels();
    // The month, while the road draws itself.
    const month = $("f-month");
    if (month?.textContent) this.text(month.textContent, W - 110, 150, {size: 54, colour: month.style.color || "#fff", align: "right", spacing: 16, shadow: 30});
    this.card();
    this.postcard();
    this.speaker();
    this.subtitle();
    if (this.brand) this.text(this.brand, W - 40, H - 32, {size: 18, font: MONO, colour: "rgba(220,230,245,.45)", align: "right", spacing: 6, shadow: 0});
  }

  labels() {
    const galaxy = this.galaxy;
    const point = galaxy.camera.position.clone();
    for (const marker of galaxy.markers) {
      if (!marker.label) continue;
      point.copy(marker.sprite.position).project(galaxy.camera);
      if (point.z >= 1 || Math.abs(point.x) > 1.05 || Math.abs(point.y) > 1.05) continue;
      if (!(marker.focused || galaxy.view.distance < 30 || marker.always)) continue;
      const x = ((point.x + 1) / 2) * this.width + 14, y = ((1 - point.y) / 2) * this.height + 14;
      const c = this.c;
      c.save();
      c.font = `600 ${marker.focused ? 22 : 17}px ${FONT}`;
      const width = c.measureText(marker.label.textContent).width;
      c.fillStyle = "rgba(2,5,12,.6)";
      c.fillRect(x, y, width + 18, marker.focused ? 32 : 26);
      c.fillStyle = marker.focused ? this.accent : "rgba(255,255,255,.55)";
      c.fillRect(x, y, 3, marker.focused ? 32 : 26);
      c.fillStyle = "#dfe6f5";
      c.textBaseline = "middle";
      c.fillText(marker.label.textContent, x + 11, y + (marker.focused ? 16 : 13));
      c.restore();
    }
  }

  card() {
    const card = $("f-card");
    if (!card?.classList.contains("in")) return;
    const kicker = $("f-kicker").textContent;
    const title = $("f-title").textContent;
    const figures = [...document.querySelectorAll("#f-figures .fig")].map((fig) => [fig.querySelector("b")?.textContent || "", fig.querySelector("span")?.textContent || ""]);
    const alpha = this.fade("card", `${kicker}|${title}`, 1100);
    const rise = (1 - alpha) * 24;
    const centred = card.dataset.chapter === "verdict";
    const c = this.c;
    const x = centred ? this.width / 2 : 112;
    const align = centred ? "center" : "left";
    let y = (centred ? 240 : 150) + rise;
    this.text(kicker, x, y, {size: 20, font: MONO, colour: this.accent, align, spacing: 6, alpha});
    c.font = `${centred ? 96 : 92}px ${FONT}`;
    const lines = wrap(c, title, centred ? 1500 : 1100);
    for (const line of lines) { y += centred ? 104 : 98; this.text(line, x, y, {size: centred ? 96 : 92, align, alpha, shadow: 34}); }
    if (!figures.length) return;
    y += 92;
    let fx = x;
    figures.forEach(([value, label], index) => {
      const share = Math.max(0, Math.min(1, alpha * 1.6 - 0.25 - index * 0.18));
      c.font = `50px ${FONT}`;
      const width = Math.max(c.measureText(value).width, label.length * 13);
      this.text(value, fx, y, {size: 50, alpha: share});
      this.text(label, fx, y + 30, {size: 15, font: MONO, colour: "#8f9ab3", spacing: 3, alpha: share, shadow: 8});
      fx += width + 52;
    });
  }

  postcard() {
    const frame = $("f-postcard");
    const image = $("f-postcard-image");
    if (!frame?.classList.contains("in")) return;
    const alpha = this.fade("postcard", $("f-postcard-title").textContent, 900);
    const c = this.c;
    const w = 560, h = 315;
    c.save();
    c.globalAlpha = alpha;
    c.translate(this.width - 140 - w / 2, 220 + h / 2 + (1 - alpha) * 30);
    c.rotate(-0.026);
    c.shadowColor = "rgba(0,0,0,.6)";
    c.shadowBlur = 40;
    c.fillStyle = "#f4efe4";
    c.fillRect(-w / 2 - 14, -h / 2 - 14, w + 28, h + 96);
    c.shadowBlur = 0;
    c.fillStyle = "#222";
    c.fillRect(-w / 2, -h / 2, w, h);
    if (image?.complete && image.naturalWidth) {
      const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
      const sw = w / scale, sh = h / scale;
      c.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, -w / 2, -h / 2, w, h);
    }
    c.fillStyle = "#2a2620";
    c.font = `26px ${FONT}`;
    c.fillText($("f-postcard-title").textContent, -w / 2, h / 2 + 40);
    c.fillStyle = "#6b6255";
    c.font = `18px ${MONO}`;
    c.fillText($("f-postcard-when").textContent, -w / 2, h / 2 + 68);
    c.restore();
  }

  /** The crewmate speaking, bottom left, as their overlay draws them. */
  speaker() {
    const canvas = this.officer?.();
    if (!canvas?.width) return;
    const c = this.c;
    const size = 250;
    const alpha = this.fade("officer", canvas, 700);
    c.save();
    c.globalAlpha = alpha;
    c.shadowColor = "rgba(0,0,0,.55)";
    c.shadowBlur = 30;
    c.drawImage(canvas, 56, this.height - 86 - size, size, size);
    c.restore();
  }

  subtitle() {
    const box = $("f-subtitle");
    if (!box?.classList.contains("in")) return;
    const words = $("f-words").textContent;
    const speaker = $("f-speaker").textContent;
    const alpha = this.fade("subtitle", `${speaker}|${words}`, 500);
    const c = this.c;
    c.font = `34px ${BODY}`;
    const lines = wrap(c, words, 1400);
    const bottom = this.height - 86;
    const top = bottom - lines.length * 48 - 40;
    const shade = c.createRadialGradient(this.width / 2, (top + bottom) / 2, 40, this.width / 2, (top + bottom) / 2, 820);
    shade.addColorStop(0, `rgba(1,3,10,${0.7 * alpha})`);
    shade.addColorStop(1, "rgba(1,3,10,0)");
    c.fillStyle = shade;
    c.fillRect(0, top - 80, this.width, bottom - top + 160);
    this.text(speaker.toUpperCase(), this.width / 2, top, {size: 18, font: MONO, colour: WHO[box.dataset.who] || this.accent, align: "center", spacing: 4, alpha, shadow: 0});
    lines.forEach((line, index) => this.text(line, this.width / 2, top + 48 + index * 48, {size: 34, font: BODY, align: "center", alpha, shadow: 14}));
  }
}
