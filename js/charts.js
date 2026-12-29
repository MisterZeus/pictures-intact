// Drawing helpers. Every chart asks `prepare` for a cleared canvas at the
// screen's own resolution, measured in CSS pixels. From Pictures, Squeezed.

export function themeColours(element) {
  const style = getComputedStyle(element);
  const get = name => style.getPropertyValue(`--${name}`).trim();
  return {
    fg: get("fg"), bg: get("bg"), muted: get("muted"), line: get("line"), faint: get("faint"), accent: get("accent"), font: style.fontFamily,
    guesses: [0, 1, 2, 3, 4].map(way => get(`guess-${way}`)),
  };
}

export function prepare(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return [ctx, w, h];
}

/** A number as text, with commas and a proper minus sign. */
export const numberText = v => v.toLocaleString("en-GB", { maximumFractionDigits: 1 }).replace("-", "\u2212");

/** Pixels as a canvas of their own, ready to be drawn at any size. */
export function bitmap({ w, h, data }) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
  return canvas;
}

/** An outline that shows on any colour. */
export function drawOutline(ctx, x, y, w, h) {
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#000";
  ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#fff";
  ctx.strokeRect(x, y, w, h);
}

/** Black or white, whichever can be read on this colour. */
export const inkOn = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b < 140 ? "#fff" : "#000");
