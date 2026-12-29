// Sections 1 to 4: saving again, guessing a pixel, a guess for every row, and finding repeats.

import { bitmap, drawOutline, inkOn, numberText, prepare } from "./charts.js";
import { number } from "./demo.js";
import { GUESSES } from "./guesses.js";
import { fileSize, PictureDemo } from "./picture-demo.js";
import { analyse, rebuild, squeeze } from "./jpeg.js";
import { decode, encode, guess, guessRows, signed } from "./png.js";

export const STRONGER = 4;  // misses are small, so they're drawn this many times stronger

/** What's left after guessing, as a picture. Grey is a perfect guess. */
export function missesImage({ w, h }, rows) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, to = 0, from = 0; y < h; y++) {
    from++;  // the row's guess
    for (let x = 0; x < w; x++, to += 4) {
      for (let k = 0; k < 3; k++) data[to + k] = 128 + signed(rows[from++]) * STRONGER;
      data[to + 3] = 255;
    }
  }
  return bitmap({ w, h, data });
}

const MOST_SAVES = 100, JPEG_QUALITY = 75, CLOSE_UP = 36;  // the marked part is this many pixels across

/** 1. Nothing lost. */
export class LosslessSection extends PictureDemo {
  setUp() {
    this.onPoint("picture");
    const row = this.$(".steps");
    this.once = this.button(row, "Save once", () => { this.stop(); this.saveAgain(); });
    this.play = this.button(row, `Save ${MOST_SAVES} times`, async () => {
      if (this.playing) return this.stop();
      if (!this.png) return;
      if (this.saves >= MOST_SAVES) this.startAgain();
      const mine = this.playing = {};
      this.play.textContent = "Stop";
      while (this.playing === mine && this.saves < MOST_SAVES) {
        await this.saveAgain();
        await new Promise(r => setTimeout(r, 4));
      }
      if (this.playing === mine) this.stop();
    });
    this.play.className = "main";
  }

  choosePlace(x, y) { Object.assign(this.state, { x, y }); this.schedule(); }

  stop() { this.playing = null; this.play.textContent = `Save ${MOST_SAVES} times`; }

  changed(key) {
    if (!key || key === "picture") { this.stop(); this.png = null; }
    super.changed(key);
  }

  startAgain() {
    this.saves = 0;
    this.png = this.jpeg = this.prepared.picture;
    this.schedule();
  }

  /** Save the picture as a PNG and open it, and the same with a JPEG. */
  async saveAgain() {
    const start = this.png;
    if (!start || this.saving) return;
    this.saving = true;
    const { w, h } = start, by = 1 + this.saves % 15;
    /** Move everything right and down, wrapping round at the edges. */
    const move = ({ data }, by) => {
      const moved = new Uint8ClampedArray(data.length), from = new Uint32Array(data.buffer), to = new Uint32Array(moved.buffer);
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) to[(y + by + h) % h * w + (x + by + w) % w] = from[i];
      return { w, h, data: moved };
    };
    const analysis = analyse(move(this.jpeg, by)), jpeg = move(rebuild(analysis, squeeze(analysis, JPEG_QUALITY, { pack: false })), -by);
    const png = move(await decode(encode(move(start, by), { effort: 16 }).file), -by);
    this.saving = false;
    if (this.png !== start) return;  // the reader has chosen another picture meanwhile
    Object.assign(this, { png, jpeg });
    this.saves++;
    this.schedule();
  }

  show({ picture }) {
    if (!this.png) return this.startAgain();
    const { w, h, data } = picture, [ctx, wide, high] = prepare(this.chart("picture")), images = [this.png, this.jpeg].map(bitmap);
    const from = (share, all) => Math.round(Math.max(0, Math.min(all - CLOSE_UP, share * all - CLOSE_UP / 2)));
    const x = from(this.state.x, w), y = from(this.state.y, h);
    ctx.drawImage(images[this.state.view === "png" ? 0 : 1], 0, 0, wide, high);
    drawOutline(ctx, x / w * wide, y / h * high, CLOSE_UP / w * wide, CLOSE_UP / h * high);
    const [close, cw, ch] = prepare(this.chart("close")), each = (cw - 6) / 2;
    close.imageSmoothingEnabled = false;
    images.forEach((image, i) => close.drawImage(image, x, y, CLOSE_UP, CLOSE_UP * ch / each, i * (each + 6), 0, each, ch));
    const change = after => data.reduce((sum, v, i) => sum + Math.abs(v - after.data[i]), 0) / (w * h * 3), none = change(this.png) === 0;
    this.once.disabled = this.saves >= MOST_SAVES;
    this.out("saves", `${this.saves}`);
    this.out("png", none ? "None at all" : `${change(this.png).toFixed(1)} out of 255`);
    this.out("jpeg", this.saves ? `${change(this.jpeg).toFixed(1)} out of 255` : "Not saved yet");
  }
}

/** 2. Guess the pixel. */
export class GuessSection extends PictureDemo {
  setUp() { this.onPoint("picture"); }

  choosePlace(x, y) {
    const { w, h } = this.prepared?.picture ?? { w: 480, h: 360 };
    Object.assign(this.state, { col: Math.floor(x * w), row: Math.floor(y * h) });
    this.changed("col");
  }

  show({ name, picture, image }, theme) {
    const { col, row, view } = this.state, way = +this.state.way, { w, h, data } = picture, key = `${name} ${way}`;
    if (this.key !== key) {
      const { rows } = guessRows(picture, way);
      let total = 0;
      rows.forEach((v, i) => { if (i % (w * 3 + 1)) total += Math.abs(signed(v)); });
      this.average = total / (w * h * 3);
      this.misses = missesImage(picture, rows);
      this.key = key;
    }
    let [ctx, wide, high] = prepare(this.chart("picture"));
    ctx.drawImage(view === "misses" ? this.misses : image, 0, 0, wide, high);
    const x = (col + 0.5) / w * wide, y = (row + 0.5) / h * high;
    drawOutline(ctx, x - 7, y - 7, 14, 14);

    // Neighbours off the edge of the picture count as black.
    const colourAt = (x, y) => (x < 0 || y < 0 ? [0, 0, 0] : Array.from(data.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)));
    const corner = colourAt(col - 1, row - 1), above = colourAt(col, row - 1), left = colourAt(col - 1, row), real = colourAt(col, row);
    const guessed = real.map((_, k) => guess(way, left[k], above[k], corner[k])), missed = real.map((v, k) => v - guessed[k]);
    [ctx, wide, high] = prepare(this.chart("close"));
    const cell = (wide - 10) / 4, tall = high / 2;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const tile = (left, top, width, colour, title, numbers, ink = inkOn(colour)) => {
      ctx.fillStyle = Array.isArray(colour) ? `rgb(${colour})` : colour;
      ctx.fillRect(left, top, width + 0.5, tall + 0.5);
      ctx.fillStyle = ink;
      ctx.font = `600 13px ${theme.font}`;
      ctx.fillText(title, left + width / 2, top + tall / 2 - 29);
      ctx.font = `${width > cell ? 15 : 13}px ${theme.font}`;
      if (width > cell) ctx.fillText(numbers.join(", "), left + width / 2, top + tall / 2);
      else numbers.forEach((v, k) => ctx.fillText(v, left + width / 2, top + tall / 2 - 9 + k * 17));
    };
    tile(0, 0, cell, corner, "Corner", corner);
    tile(cell, 0, cell, above, "Above", above);
    tile(0, tall, cell, left, "Left", left);
    tile(cell, tall, cell, real, "This one", real);
    drawOutline(ctx, cell + 2, tall + 2, cell - 4, tall - 4);
    tile(cell * 2 + 10, 0, cell * 2, guessed, "The guess", guessed);
    tile(cell * 2 + 10, tall, cell * 2, theme.faint, "Stored: the miss", missed.map(v => (v > 0 ? `+${v}` : numberText(v))), theme.fg);

    this.out("where", `${number(col + 1)} across, ${number(row + 1)} down`);
    this.out("average", `${this.average.toFixed(1)} out of 255`);
  }
}

const CHOICES = ["best", "0", "1", "2", "3", "4"], CHOICE_NAMES = ["Best for each row", ...GUESSES];

/** 3. A guess for every row. */
export class RowsSection extends PictureDemo {
  setUp() {
    this.files = new Map();
    this.onPoint("picture", (_, y) => { this.state.row = Math.floor(y * this.prepared.picture.h); this.changed("row"); });
    this.onPoint("bars", (_, y) => { this.state.way = CHOICES[Math.floor(y * CHOICES.length)]; this.changed("way"); });
  }

  /** Make a file with each choice, the one on show first. One at a time, letting the page breathe in between. */
  async makeFiles({ name, picture }) {
    this.making = name;
    for (const choice of [this.state.way, ...CHOICES]) {
      const key = `${name} ${choice}`;
      if (this.files.has(key)) continue;
      const { file, rows, ways } = encode(picture, { way: choice === "best" ? undefined : +choice });
      this.files.set(key, { size: file.length, ways, misses: missesImage(picture, rows) });
      this.schedule();
      await new Promise(r => setTimeout(r, 30));
      if (this.making !== name) return;  // the reader has moved on
    }
  }

  show(prepared, theme) {
    const { name, picture, image } = prepared, { way, view, row } = this.state, { w, h, data } = picture;
    if (this.making !== name) setTimeout(() => this.making !== name && this.makeFiles(prepared));
    const made = this.files.get(`${name} ${way}`);
    let [ctx, wide, high] = prepare(this.chart("picture"));
    let shown = view === "misses" ? made?.misses : null;
    if (view === "guesses" && made) {
      const key = `${name} ${way} ${theme.guesses}`;
      if (this.tintedKey !== key) {
        const tints = theme.guesses.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))), tinted = new Uint8ClampedArray(data.length);
        for (let i = 0; i < data.length; i += 4) {
          const light = 0.45 + 0.75 * (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
          for (let k = 0; k < 3; k++) tinted[i + k] = tints[made.ways[Math.floor(i / 4 / w)]][k] * light;
          tinted[i + 3] = 255;
        }
        this.tinted = bitmap({ w, h, data: tinted });
        this.tintedKey = key;
      }
      shown = this.tinted;
    }
    ctx.drawImage(shown ?? image, 0, 0, wide, high);
    drawOutline(ctx, 2, (row + 0.5) / h * high - 3, wide - 4, 6);

    [ctx, wide, high] = prepare(this.chart("bars"));
    const sizes = CHOICES.map(choice => this.files.get(`${name} ${choice}`)?.size), tall = high / CHOICES.length;
    const most = Math.max(...sizes.map(size => size ?? 0));
    const least = sizes.includes(undefined) ? 0 : Math.min(...sizes);
    ctx.textBaseline = "alphabetic";
    CHOICES.forEach((choice, i) => {
      const top = i * tall, here = choice === way;
      if (here) { ctx.fillStyle = theme.faint; ctx.fillRect(0, top, wide, tall); }
      ctx.font = `${here ? 600 : 400} 14px ${theme.font}`;
      ctx.fillStyle = theme.fg;
      ctx.textAlign = "left";
      ctx.fillText(CHOICE_NAMES[i], 10, top + 19);
      ctx.textAlign = "right";
      ctx.fillText(sizes[i] ? `${sizes[i] === least ? "Smallest: " : ""}${fileSize(sizes[i])}` : "…", wide - 10, top + 19);
      ctx.fillStyle = i ? theme.guesses[i - 1] : theme.accent;
      if (sizes[i]) ctx.fillRect(10, top + 27, Math.max(2, sizes[i] / most * (wide - 20)), 9);
    });
    this.out("raw", fileSize(w * h * 3));
    this.out("png", made ? fileSize(made.size) : "…");
    this.out("row", made ? `Row ${number(row + 1)}: ${GUESSES[made.ways[row]]}` : "…");
  }
}

const STEP_TIME = 150, MOST_STEPS = 80;  // milliseconds, and how many steps Play takes at most

/** 4. Seen this before. */
export class RepeatsSection extends PictureDemo {
  setUp() {
    const row = this.$(".steps");
    this.back = this.button(row, "Back", () => this.go(this.state.step - 1));
    this.play = this.button(row, "Play", () => {
      if (this.timer) return this.stop();
      if (!this.steps) return;
      const stride = Math.ceil(this.steps.length / MOST_STEPS);
      this.state.step = 0;
      this.play.textContent = "Stop";
      this.timer = setInterval(() => {
        this.state.step = Math.min(this.steps.length - 1, this.state.step + stride);
        if (this.state.step === this.steps.length - 1) this.stop();
        this.schedule();
      }, STEP_TIME);
      this.schedule();
    });
    this.play.className = "main";
    this.next = this.button(row, "Next", () => this.go(this.state.step + 1));
    this.onPoint("picture", (x, y) => {
      if (!this.steps) return;
      const { w, h } = this.prepared.picture, at = Math.floor(y * h) * (w * 3 + 1) + 1 + Math.floor(x * w) * 3;
      this.go(this.steps.findLastIndex(step => step.at <= at));
    });
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.play.textContent = "Play";
  }

  go(step) { this.stop(); this.state.step = step; this.schedule(); }

  changed(key) {
    this.stop();
    this.state.step = -1;  // another list of steps, so start again
    super.changed(key);
  }

  show({ name, picture, image }, theme) {
    const { w, h } = picture, guessing = this.state.first === "guess", key = `${name} ${guessing}`, wide = w * 3 + 1;
    if (this.key !== key) {
      const { pieces, rows } = encode(picture, { way: guessing ? undefined : 0 });
      this.shown = guessing ? missesImage(picture, rows) : image;
      this.steps = [];  // each copy, and each run of new numbers
      for (let i = 0; i < pieces.length; i += 3) {
        const [at, length, back] = [pieces[i], pieces[i + 1], pieces[i + 2]], last = this.steps.at(-1);
        if (!back && last && !last.back) last.length++;
        else this.steps.push({ at, length, back });
      }
      this.total = rows.length;
      this.key = key;
    }
    const { steps, total } = this;
    if (this.state.step < 0) {  // start partway down, where there's some picture to see, with a copy of the row above
      this.state.step = Math.max(0, steps.findIndex(({ at, back }) => at > total * 0.4 && back === wide));
    }
    const { at, length, back } = steps[this.state.step];

    const [ctx, cw, ch] = prepare(this.chart("picture")), sx = cw / w, sy = ch / h;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.shown, 0, 0, cw, ch);
    /** The pixels that some bytes belong to, as [row, from, to]. A row's first byte is its guess, which belongs to none. */
    const spans = (from, to) => {
      const list = [];
      for (let y = Math.floor(from / wide); y * wide < to; y++) {
        const a = Math.max(from, y * wide + 1) - y * wide - 1, b = Math.min(to, (y + 1) * wide) - y * wide - 1;
        if (b > a) list.push([y, Math.floor(a / 3), Math.ceil(b / 3)]);
      }
      return list;
    };
    ctx.globalAlpha = 0.82;  // cover what isn't in the file yet
    ctx.fillStyle = theme.bg;
    for (const [y, from, to] of spans(at + length, total)) {
      const top = Math.round(y * sy);  // whole numbers, so no lines show between the rows
      ctx.fillRect(from * sx, top, (to - from) * sx, Math.round((y + 1) * sy) - top);
    }
    ctx.globalAlpha = 1;
    const mark = (list, colour) => {
      for (const [colourNow, thick] of [["#fff", 5], [colour, 2.5]]) {
        ctx.strokeStyle = colourNow;
        ctx.lineWidth = thick;
        for (const [y, from, to] of list) ctx.strokeRect(from * sx, y * sy, (to - from) * sx, sy);
      }
    };
    if (back) mark(spans(at - back, at - back + Math.min(length, back)), "#257de0");
    mark(spans(at, at + length), "#c2410c");

    const things = n => (n < 6 ? `${n} number${n > 1 ? "s" : ""}` : `${n % 3 ? "about " : ""}${number(n / 3)} pixels`);
    const up = Math.round(back / wide), about = back % wide ? "about " : "";
    const saying = !back ? `New: ${things(length)}, stored in full.`
      : back === 1 ? `Repeat the last number ${number(length)} times.`
        : back === 3 && length >= 6 ? `Repeat the last pixel ${length % 3 ? "about " : ""}${number(length / 3)} times.`
          : `Copy ${things(length)} from ${up === 0 ? "just before" : up === 1 ? (about ? "about one row up" : "the row above") : `${about}${up} rows up`}.`;
    this.$(".saying").textContent = saying;
    this.$(".exact").textContent = back ? `In the file: go back ${number(back)}, copy ${number(length)}` : "In the file: the numbers themselves";
    this.back.disabled = this.state.step === 0;
    this.next.disabled = this.state.step === steps.length - 1;
    const inFull = steps.reduce((sum, step) => sum + (step.back ? 0 : step.length), 0);
    this.out("all", number(total));
    this.out("full", number(inFull));
    this.out("copied", `${number(total - inFull)} (${Math.round((1 - inFull / total) * 100)}%)`);
  }
}
