// PictureDemo: what every section shares. It loads the picture, and lays out the charts,
// buttons, controls and readout. From Pictures, Squeezed.
//
// A subclass fills in `show(prepared, theme)`, where `prepared` is { name, picture, image }.

import { bitmap, drawOutline, prepare, themeColours } from "./charts.js";
import { Demo, number } from "./demo.js";
import { makeFile } from "./files.js";
import { getPicture, PICTURES } from "./pictures.js";

const GETTING = "Getting the picture…", LOST = "The picture didn't arrive. Check your connection, then choose it again.";
const cache = new Map();

/** A number of bytes, in words. */
export function fileSize(bytes) {
  if (bytes < 1e4) return `${number(bytes)} bytes`;
  if (bytes < 999500) return `${(bytes / 1000).toFixed(bytes < 99950 ? 1 : 0)} kB`;
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

/** A picture, ready to use. Each is made ready once, and shared by every section. */
export function getPrepared(name) {
  if (!cache.has(name)) {
    const job = getPicture(name).then(picture => ({ name, picture, image: bitmap(picture) }));
    job.catch(() => cache.delete(name));
    cache.set(name, job);
  }
  return cache.get(name);
}

export class PictureDemo extends Demo {
  build(stage) {
    // `layout` is a list, from top to bottom. An entry with a `chart` is one, `buttons` choose a value for a key of
    // the state, `spots` are places to jump to, `controls` are the sliders and menus, and `html` is anything else.
    const { layout, readout } = this.config;
    const chartHtml = ({ chart, type = "picture", names, label, caption }) => `
      <figure class="chart ${type}">
        ${names ? `<div class="names">${names.map(name => `<span>${name}</span>`).join("")}</div>` : ""}
        <div class="canvas-wrap"><canvas data-chart="${chart}" role="img" aria-label="${label}"></canvas></div>
        ${caption ? `<figcaption>${caption}</figcaption>` : ""}
      </figure>`;
    const buttonsHtml = ({ buttons, key }) => `<div class="versions" role="group" aria-label="Show">${Object.entries(buttons)
      .map(([value, words]) => `<button type="button" data-key="${key}" data-value="${value}">${words}</button>`).join("")}</div>`;
    const partHtml = part => {
      if (part.chart) return chartHtml(part);
      if (part.buttons) return buttonsHtml(part);
      if (part.spots) return `<div class="canvas-actions spots" role="group" aria-label="Places to look"></div>`;
      return part.html ?? `<div class="controls"></div>`;
    };
    stage.innerHTML = `${layout.map(partHtml).join("")}
      <p class="note" role="status"></p>
      <div class="readout">
        <dl>${readout.map(([key, label]) => `<dt>${label}</dt><dd data-out="${key}"></dd>`).join("")}</dl>
        <div class="actions"></div>
      </div>`;
    const choose = { kind: "select", key: "picture", label: "Picture", options: this.config.pictures.map(name => [name, PICTURES[name].label]) };
    this.buildControls([...(this.config.pictures.length > 1 ? [choose] : []), ...layout.find(part => part.controls).controls]);
    this.buildReset();
    this.choices = [...stage.querySelectorAll("[data-key]")];
    for (const b of this.choices) b.addEventListener("click", () => { this.state[b.dataset.key] = b.dataset.value; this.changed(b.dataset.key); });
    this.setUp();
  }

  /** Where the picture comes from. Section 14 has one of its own. */
  fetchPrepared(name) { return getPrepared(name); }

  /** A PNG file of a picture, or null if it isn't ready yet. When it is, this demo draws again. Don't change what it gives. */
  fileOf({ name, picture }, options) {
    const key = `${name} ${JSON.stringify(options)}`;
    this.files ??= new Map();
    if (!this.files.has(key)) {
      this.files.set(key, null);
      makeFile(name, picture, options).then(made => { this.files.set(key, made); this.schedule(); });
    }
    return this.files.get(key);
  }

  /** The page parts are in place: listen for taps and add buttons here. */
  setUp() {}

  chart(name) { return this.$(`[data-chart=${name}]`); }

  /** Say what a chart shows, for readers who can't see it. */
  describe(name, words) {
    const canvas = this.chart(name);
    canvas.dataset.label ??= canvas.ariaLabel;
    canvas.ariaLabel = `${canvas.dataset.label}. ${words}`;
  }

  /** The reader has chosen a place, given as shares of the width and height. */
  choosePlace() {}

  /** Tapping or dragging on a chart chooses a place on it. */
  onPoint(name, f = (x, y) => this.choosePlace(x, y)) {
    const canvas = this.chart(name);
    canvas.classList.add("touchable");
    const point = e => {
      const box = canvas.getBoundingClientRect(), keep = v => Math.min(0.9999, Math.max(0, v));
      f(keep((e.clientX - box.left) / box.width), keep((e.clientY - box.top) / box.height));
      this.sync();
    };
    canvas.addEventListener("click", point);
    canvas.addEventListener("pointermove", e => { if (e.buttons && e.pointerType === "mouse") point(e); });
  }

  /** Draw a picture of any shape with a small part marked, and that part of two pictures much larger, side by side. */
  drawCloseUp(shown, pair, size = 48) {
    const canvas = this.chart("picture"), { width: w, height: h } = shown;
    if (canvas.parentElement.parentElement.classList.contains("own")) canvas.style.aspectRatio = `${Math.max(w / h, 0.8)}`;  // never too tall
    const [ctx, wide, high] = prepare(canvas), scale = Math.min(wide / w, high / h), left = (wide - w * scale) / 2, top = (high - h * scale) / 2;
    const part = Math.min(size, w, h), keepInside = (at, all) => Math.round(Math.max(0, Math.min(all - part, at - part / 2)));
    const x = keepInside((this.state.x * wide - left) / scale, w), y = keepInside((this.state.y * high - top) / scale, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(shown, left, top, w * scale, h * scale);
    drawOutline(ctx, left + x * scale, top + y * scale, part * scale, part * scale);
    const [close, cw, ch] = prepare(this.chart("close")), each = (cw - 6) / 2;
    close.imageSmoothingEnabled = false;
    pair.forEach((image, i) => close.drawImage(image, x, y, part, part * ch / each, i * (each + 6), 0, each, ch));
  }

  async draw() {
    const name = this.state.picture;
    if (this.prepared?.name !== name) {
      const note = this.$(".note"), wait = setTimeout(() => (note.textContent = GETTING), 300);
      try {
        const prepared = await this.fetchPrepared(name);
        if (this.state.picture !== name) return;  // the reader has moved on
        this.prepared = prepared;
        note.textContent = "";
      } catch (e) {
        console.error(e);
        if (this.state.picture === name) note.textContent = LOST;
        return;
      } finally { clearTimeout(wait); }
      const spots = this.$(".spots");
      if (spots) {
        spots.replaceChildren();
        for (const [label, [x, y]] of Object.entries(PICTURES[name].spots)) this.button(spots, label, () => { this.choosePlace(x, y); this.sync(); });
      }
    }
    for (const b of this.choices) b.setAttribute("aria-pressed", b.dataset.value === this.state[b.dataset.key]);
    this.show(this.prepared, themeColours(this.stage));
  }
}
