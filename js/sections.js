// Sections 2 to 4: guessing a pixel, a guess for every row, and finding repeats.

import { bitmap, drawOutline, inkOn, numberText, prepare } from "./charts.js";
import { number } from "./demo.js";
import { GUESSES } from "./guesses.js";
import { fileSize, PictureDemo } from "./picture-demo.js";
import { encode, guess, guessRows, signed } from "./png.js";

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

/** 4. Seen this before. */
export class RepeatsSection extends PictureDemo {
  setUp() {
    const row = this.$(".steps");
    this.back = this.button(row, "Back", () => this.go(this.state.piece - 1));
    this.next = this.button(row, "Next", () => this.go(this.state.piece + 1));
    this.next.className = "main";
    this.nextCopy = this.button(row, "Next copy", () => this.go(this.copyAfter(this.state.piece)));
    this.list = this.$(".pieces");
    this.list.addEventListener("click", e => {
      // Firefox on Android may say the list itself was tapped, and a finger can land in a gap, so find the nearest.
      let hit = e.target.closest("i"), least = 24;
      if (!hit) {
        for (const item of this.list.children) {
          const { left, right, top, bottom } = item.getBoundingClientRect();
          const away = Math.hypot(Math.max(left - e.clientX, 0, e.clientX - right), Math.max(top - e.clientY, 0, e.clientY - bottom));
          if (away < least) { least = away; hit = item; }
        }
      }
      if (!hit) return;
      this.go([...this.list.children].indexOf(hit));
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.chart("picture").scrollIntoView({ block: "nearest", behavior: calm ? "instant" : "smooth" });
    });
    this.onPoint("picture", (x, y) => {
      if (!this.made) return;
      const { w, h } = this.prepared.picture, { pieces } = this.made, at = Math.floor(y * h) * (w * 3 + 1) + 1 + Math.floor(x * w) * 3;
      let piece = 0;
      while (pieces[piece * 3 + 3] <= at) piece++;
      this.go(piece);
    });
  }

  go(piece) { if (piece >= 0) { this.state.piece = piece; this.schedule(); } }

  /** The first copy after this piece, or -1. */
  copyAfter(piece) {
    const { pieces } = this.made;
    for (let i = piece + 1; i * 3 < pieces.length; i++) if (pieces[i * 3 + 2]) return i;
    return -1;
  }

  changed(key) {
    if (key !== "piece") this.state.piece = -1;  // another list, so start again
    super.changed(key);
  }

  show({ name, picture, image }, theme) {
    const { w, h } = picture, guessing = this.state.first === "guess", key = `${name} ${guessing}`, wide = w * 3 + 1;
    if (this.key !== key) {
      this.made = encode(picture, { way: guessing ? undefined : 0 });
      this.shown = guessing ? missesImage(picture, this.made.rows) : image;
      const { pieces, rows } = this.made, items = [];
      for (let i = 0; i < pieces.length; i += 3) {
        const [at, length, back] = [pieces[i], pieces[i + 1], pieces[i + 2]];
        items.push(back ? `<i class="copy">copy ${length}</i>` : `<i>${guessing && at % wide ? numberText(signed(rows[at])) : rows[at]}</i>`);
      }
      this.list.innerHTML = items.join("");
      this.list.scrollTop = 0;
      this.key = key;
    }
    const { pieces, rows } = this.made, count = pieces.length / 3;
    if (this.state.piece < 0) {  // start partway down, where there's some picture to see, with a copy from another row
      let start = 0;
      while (start < count - 1 && !(pieces[start * 3] > rows.length * 0.4 && pieces[start * 3 + 2] >= wide)) start++;
      this.state.piece = start < count - 1 ? start : Math.max(0, this.copyAfter(-1));
    }
    const { piece } = this.state, [at, length, back] = pieces.slice(piece * 3, piece * 3 + 3);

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
    for (const [y, from, to] of spans(at + length, rows.length)) {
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
    const target = spans(at, at + length), source = back ? spans(at - back, at - back + Math.min(length, back)) : [];
    mark(source, "#257de0");
    mark(target, "#c2410c");

    const list = this.list, item = list.children[piece];
    list.querySelector(".now")?.classList.remove("now");
    item.classList.add("now");
    // Only move the list if the marked piece is out of sight, so a tapped one stays under the finger.
    if (item.offsetTop < list.scrollTop || item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = item.offsetTop - list.clientHeight / 2;
    }
    const place = byte => {
      const y = Math.floor(byte / wide), i = byte % wide - 1;
      return i < 0 ? `the start of row ${y + 1}` : `the ${["red", "green", "blue"][i % 3]} of pixel ${Math.floor(i / 3) + 1}, row ${y + 1}`;
    };
    const meaning = back ? [
      ["Go back", `${number(back)} byte${back > 1 ? "s" : ""}, to ${place(at - back)}`],
      ["Copy", `${number(length)} bytes, starting at ${place(at)}${back < length ? ". It repeats itself" : ""}`],
    ] : [
      ["New byte", at % wide ? `${guessing ? `A miss of ${numberText(signed(rows[at]))}` : rows[at]}` : `Guess number ${rows[at]}: ${GUESSES[rows[at]]}`],
      ["Where", `It's ${place(at)}`],
    ];
    this.stage.querySelectorAll(".meanings tr").forEach((tr, i) => [...tr.children].forEach((cell, k) => (cell.textContent = meaning[i][k])));
    this.back.disabled = piece === 0;
    this.next.disabled = piece === count - 1;
    this.nextCopy.disabled = this.copyAfter(piece) < 0;
    let copied = 0;
    for (let i = 0; i < pieces.length; i += 3) if (pieces[i + 2]) copied += pieces[i + 1];
    this.out("piece", `${number(piece + 1)} of ${number(count)}`);
    this.out("bytes", number(rows.length));
    this.out("pieces", number(count));
    this.out("copied", `${Math.round(copied / rows.length * 100)}% of the bytes`);
  }
}
