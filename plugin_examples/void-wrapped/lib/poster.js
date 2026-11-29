// The poster: the whole year in one picture, 2160 x 2700. The galaxy from above with your route across it (a colour a
// month), then the year, the Watcher's title for it, your numbers and the months. Saved straight into the plugin's
// saved folder.
import {monthCss} from "./galaxy.js";

const W = 2160;
const H = 2700;
const FONT = '"Bahnschrift SemiBold", "Bahnschrift", "Segoe UI", sans-serif';
const MONO = 'Consolas, "Cascadia Mono", monospace';

export async function makePoster(galaxy, model) {
  const Y = window.Year;
  const top = Math.round(H * 0.5);
  const view = galaxy.fitView({pitch: 1.48, yaw: 0, margin: 1.55, aspect: W / top});
  const sky = galaxy.still(W, top, view);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d");
  c.fillStyle = "#02040b";
  c.fillRect(0, 0, W, H);
  c.drawImage(sky, 0, 0);
  const fade = c.createLinearGradient(0, top - 420, 0, top);
  fade.addColorStop(0, "rgba(2,4,11,0)");
  fade.addColorStop(1, "rgba(2,4,11,1)");
  c.fillStyle = fade;
  c.fillRect(0, top - 420, W, 420);
  const head = c.createLinearGradient(0, 0, 0, 260);
  head.addColorStop(0, "rgba(2,4,11,.85)");
  head.addColorStop(1, "rgba(2,4,11,0)");
  c.fillStyle = head;
  c.fillRect(0, 0, W, 260);

  const text = (words, x, y, {size = 40, font = FONT, colour = "#e9eef8", align = "left", spacing = 0, alpha = 1} = {}) => {
    c.save();
    c.globalAlpha = alpha;
    c.font = `${size}px ${font}`;
    c.fillStyle = colour;
    c.textAlign = align;
    c.textBaseline = "alphabetic";
    if ("letterSpacing" in c) c.letterSpacing = `${spacing}px`;
    c.fillText(words, x, y);
    c.restore();
  };
  const accent = monthCss(6);
  text("VOID WRAPPED", 120, 150, {size: 44, font: MONO, colour: accent, spacing: 14});
  if (model.commander) text(`CMDR ${model.commander}`.toUpperCase(), W - 120, 150, {size: 40, font: MONO, colour: "#b8c2d6", align: "right", spacing: 8});

  let y = top + 90;
  text(model.trip ? model.trip.name : `YOUR ${model.elite_year}`, 120, y + 150, {size: 200, colour: "#ffffff"});
  y += 250;
  text(model.verdict?.title || "", 120, y, {size: 72, colour: "#dfe6f5", alpha: 0.92});
  y += 70;

  const sum = model.summary || {};
  const figures = [[sum.ly, "LIGHT YEARS"], [sum.jumps, "JUMPS"], [sum.systems, "SYSTEMS"], [sum.hours, "HOURS"],
    [sum.firsts, "FIRST DISCOVERIES"], [sum.bio, "ORGANICS"], [sum.credits && Y.creditsWords(sum.credits), "CREDITS"],
    [sum.regions, "REGIONS"], [sum.days, "DAYS IN THE BLACK"]].filter(([value]) => value).slice(0, 6);
  const columns = 3;
  const cell = (W - 240) / columns;
  figures.forEach(([value, label], index) => {
    const x = 120 + (index % columns) * cell;
    const row = y + 120 + Math.floor(index / columns) * 170;
    text(typeof value === "number" ? Y.thousands(value) : String(value), x, row, {size: 104, colour: "#ffffff"});
    text(label, x, row + 52, {size: 30, font: MONO, colour: "#8f9ab3", spacing: 6});
  });
  y += 120 + Math.ceil(figures.length / columns) * 170 + 30;

  // The months: how far you flew in each, a colour each.
  const months = model.months || [];
  const most = Math.max(1, ...months.map((month) => month.ly || month.hours || 0));
  const barWidth = (W - 240) / 12;
  const barTop = y;
  const barHeight = Math.max(80, H - 170 - barTop);
  months.forEach((month, index) => {
    const share = (month.ly || month.hours || 0) / most;
    const height = Math.max(month.days ? 8 : 2, share * barHeight);
    c.fillStyle = monthCss(index);
    c.globalAlpha = month.days ? 0.9 : 0.25;
    c.fillRect(120 + index * barWidth + 8, barTop + barHeight - height, barWidth - 16, height);
    c.globalAlpha = 1;
    text(month.name.slice(0, 1), 120 + index * barWidth + barWidth / 2, barTop + barHeight + 46, {size: 30, font: MONO, colour: "#8f9ab3", align: "center"});
  });
  text("VOID COMPASS", W / 2, H - 50, {size: 26, font: MONO, colour: "#5d6780", align: "center", spacing: 10});
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
