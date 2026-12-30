// Sections 9 to 14: blurry first, trying harder, damage, what a PNG can give away, PNG or JPEG, and the reader's own picture.

import { bitmap, prepare } from "./charts.js";
import { inflate } from "./deflate.js";
import { number } from "./demo.js";
import { analyse, rebuild, squeeze } from "./jpeg.js";
import { fileSize, PictureDemo } from "./picture-demo.js";
import { PICTURES } from "./pictures.js";
import { checksum, decode as openPng, encode, PASSES, undoGuesses } from "./png.js";
import { decode as openQoi } from "./qoi.js";

const percentText = share => (share > 0.995 && share < 1 ? "over 99%" : share > 0 && share < 0.005 ? "under 1%" : `${Math.round(share * 100)}%`);

/** The numbers from a file's rows, as a picture. Anything past `count` bytes is left clear. */
function toImage(rows, w, h, count, from = 0) {
  const data = new Uint8ClampedArray(w * h * 4), wide = w * 3 + 1;
  for (let y = 0, to = 0; y < h; y++) {
    for (let x = 0; x < w; x++, to += 4) {
      const at = y * wide + 1 + x * 3;
      if (at < from || at + 3 > count) continue;
      for (let k = 0; k < 3; k++) data[to + k] = rows[at + k];
      data[to + 3] = 255;
    }
  }
  return { w, h, data };
}

/** Grey stripes, for where there's no picture. */
function drawNothing(ctx, theme, w, h) {
  ctx.fillStyle = theme.faint;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = -h; x < w; x += 16) { ctx.moveTo(x, h); ctx.lineTo(x + h, 0); }
  ctx.stroke();
}

const ARRIVES_IN = 6000;  // milliseconds

/** 9. Blurry first. */
export class BlurrySection extends PictureDemo {
  setUp() {
    this.play = this.button(this.$(".steps"), "Play", () => {
      if (this.timer) return this.stop();
      const start = performance.now();
      this.play.textContent = "Stop";
      this.timer = setInterval(() => {
        this.state.arrived = Math.min(100, (performance.now() - start) / ARRIVES_IN * 100);
        if (this.state.arrived === 100) this.stop();
        this.sync();
        this.schedule();
      }, 60);
    });
    this.play.className = "main";
  }

  stop() { clearInterval(this.timer); this.timer = null; this.play.textContent = "Play"; }

  changed(key) { if (key !== "order") this.stop(); super.changed(key); }

  show({ name, picture }, theme) {
    const { w, h, data } = picture;
    const made = { rows: this.fileOf({ name, picture }, {}), blurry: this.fileOf({ name, picture }, { blurry: true }) };
    const [ctx, cw, ch] = prepare(this.chart("picture"));
    drawNothing(ctx, theme, cw, ch);
    if (!made.rows || !made.blurry) return void ["arrived", "pass", "rows", "blurry"].forEach(key => this.out(key, "…"));
    const { arrived, order } = this.state, { file, pieces, ends } = made[order], sent = made.blurry.file.length * arrived / 100;
    // Which copies have arrived whole, and so how many of the numbers can be worked out.
    let low = 0, high = ends.length;
    while (low < high) { const middle = (low + high) >> 1; if (ends[middle] <= (sent - 41) * 8) low = middle + 1; else high = middle; }
    let count = low ? pieces[low * 3 - 3] + pieces[low * 3 - 2] : 0;

    const shown = new Uint32Array(w * h), from = new Uint32Array(data.buffer);
    let pass = 0;
    if (order === "rows") shown.set(from.subarray(0, Math.floor(count / (w * 3 + 1)) * w));
    else {
      for (const [left, top, across, down, blockWide, blockHigh] of PASSES) {
        const wide = Math.ceil((w - left) / across), rowBytes = wide * 3 + 1;
        for (let y = top; y < h && count >= rowBytes; y += down, count -= rowBytes) {
          if (y === top) pass++;
          for (let x = left; x < w; x += across) {
            const pixel = from[y * w + x];
            for (let v = y; v < Math.min(h, y + blockHigh); v++) for (let u = x; u < Math.min(w, x + blockWide); u++) shown[v * w + u] = pixel;
          }
        }
        if (count < rowBytes) break;
      }
    }
    ctx.drawImage(bitmap({ w, h, data: new Uint8ClampedArray(shown.buffer) }), 0, 0, cw, ch);
    this.out("arrived", sent >= file.length ? "All of it" : fileSize(sent));
    this.out("pass", order === "rows" ? "Top to bottom" : `${pass} of 7`);
    this.out("rows", fileSize(made.rows.file.length));
    this.out("blurry", fileSize(made.blurry.file.length));
  }
}

const LEVELS = ["In a hurry", "The usual way", "Search further back", "Every guess as well", "Weigh up every copy"];

/** 10. Trying harder. */
export class HarderSection extends PictureDemo {
  setUp() {
    this.results = {};
    this.go = this.button(this.$(".steps"), "Try them all", () => {
      const { name, picture } = this.prepared ?? {};
      if (!name) return;
      this.worker ??= new Worker(new URL("./squeeze-worker.js", import.meta.url), { type: "module" });
      this.worker.onmessage = ({ data }) => { this.results[data.name][data.level] = data; this.schedule(); };
      this.worker.onerror = () => { this.$(".note").textContent = "Your browser can't run this one. A newer one could."; };
      this.results[name] = [];
      this.worker.postMessage({ name, picture, levels: true });
      this.schedule();
    });
    this.go.className = "main";
  }

  show({ name, picture, image }, theme) {
    let [ctx, w, h] = prepare(this.chart("picture"));
    ctx.drawImage(image, 0, 0, w, h);
    [ctx, w, h] = prepare(this.chart("bars"));
    const results = this.results[name] ?? [], tall = h / LEVELS.length, most = Math.max(...results.map(r => r.size)), started = !!this.results[name];
    const done = results.length === LEVELS.length, longest = Math.max(...results.map(r => r.time));
    LEVELS.forEach((label, level) => {
      const result = results[level], top = level * tall;
      ctx.font = `14px ${theme.font}`;
      ctx.fillStyle = result ? theme.fg : theme.muted;
      ctx.textAlign = "left";
      ctx.fillText(label, 10, top + 21);
      ctx.textAlign = "right";
      const waiting = started && level === results.length ? "Working…" : "–";
      ctx.fillText(result ? fileSize(result.size) : waiting, w - 10, top + 21);
      if (!result) return;
      ctx.fillStyle = level === LEVELS.length - 1 ? theme.accent : theme.muted;
      ctx.fillRect(10, top + 29, result.size / most * (w - 20), 9);
      ctx.font = `12px ${theme.font}`;
      ctx.textAlign = "left";
      ctx.fillStyle = theme.fg;
      ctx.fillText(`${(result.time / 1000).toFixed(3)} seconds`, 10, top + 53);  // always the same unit, so they're easy to compare
      if (!done) return;  // the longest time isn't known until the end
      ctx.fillStyle = theme.guesses[1];
      ctx.fillRect(10, top + 59, Math.max(2, result.time / longest * (w - 20)), 9);
    });
    const usual = results[1], last = results[4];
    if (results.length) {
      this.describe("bars", results.map(({ size, time }, i) => `${LEVELS[i]}: ${fileSize(size)}, ${(time / 1000).toFixed(3)} seconds`).join(". "));
    }
    this.go.disabled = started && !done;
    this.out("raw", fileSize(picture.w * picture.h * 3));
    this.out("saved", done ? `${percentText(1 - last.size / usual.size)} smaller` : "–");
    this.out("slower", done ? `${number(last.time / usual.time)} times as long` : "–");
  }
}

/** 11. When a file is damaged. */
export class DamageSection extends PictureDemo {
  setUp() {
    const row = this.$(".steps"), go = by => () => { this.state.bit = (this.state.bit + by + 8) % 8; this.schedule(); };
    this.button(row, "Previous bit", go(-1));
    this.button(row, "Next bit", go(1)).className = "main";
  }

  show({ name, picture }, theme) {
    const { w, h, data } = picture, { at, bit } = this.state, wide = w * 3 + 1;
    const made = this.fileOf({ name, picture }, {}), [ctx, cw, ch] = prepare(this.chart("picture"));
    drawNothing(ctx, theme, cw, ch);
    if (!made) return void ["place", "wrong", "missing", "noticed"].forEach(key => this.out(key, "…"));
    // The squeezed numbers, without the wrapping or the two bytes at the start. The slider never touches those.
    const squeezed = made.file.slice(41, -20), place = 2 + Math.floor(at / 1000 * (squeezed.length - 6));
    squeezed[place] ^= 1 << bit;
    const { bytes, count, finished } = inflate(squeezed, wide * h), rows = undoGuesses(bytes, w * 3, 3, h), reached = Math.min(count, rows * wide);
    const after = toImage(bytes, w, h, reached);
    let wrong = 0, missing = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (!after.data[i + 3]) missing++;
      else if (data[i] !== after.data[i] || data[i + 1] !== after.data[i + 1] || data[i + 2] !== after.data[i + 2]) wrong++;
    }
    ctx.drawImage(bitmap(after), 0, 0, cw, ch);
    this.out("place", `Bit ${bit + 1} of byte ${number(place + 42)}`);
    this.out("wrong", percentText(wrong / (w * h)));
    this.out("missing", missing ? percentText(missing / (w * h)) : finished ? "None" : "None, but it never ends");
    this.out("noticed", "Yes, by the checksum");
  }
}

const CROP = { x: 150, y: 95, w: 160, h: 120 };  // just her eyes

/** 12. What a PNG can give away. */
export class GivenAwaySection extends PictureDemo {
  show(prepared, theme) {
    const { w, h, data } = prepared.picture, wide = w * 3 + 1, whole = this.fileOf(prepared, {});
    if (!whole) return void ["needs", "file", "back"].forEach(key => this.out(key, "…"));
    if (!this.found) {
      const small = new Uint8ClampedArray(CROP.w * CROP.h * 4);
      for (let y = 0; y < CROP.h; y++) {
        const from = ((CROP.y + y) * w + CROP.x) * 4;
        small.set(data.subarray(from, from + CROP.w * 4), y * CROP.w * 4);
      }
      // What the faulty programs did: write the cropped picture over the start of the old file, and leave the rest.
      const cropped = { w: CROP.w, h: CROP.h, data: small }, file = whole.file.slice(), newer = encode(cropped).file;
      file.set(newer);
      // Now forget all that, and look for the old picture. Try every bit after the end, until one is the start of a block
      // that makes sense all the way to the finish. The last row found is the picture's last, so count back from there.
      let old = null;
      for (let bit = newer.length * 8; bit < file.length * 8 && !old; bit++) {
        const peek = (file[bit >> 3] | (file[(bit >> 3) + 1] << 8)) >> (bit & 7);
        if (((peek >> 1) & 3) !== 2) continue;  // not the usual kind of block
        const found = inflate(file, wide * h, bit);
        if (found.finished && found.count > wide) old = found;
      }
      const rows = new Uint8Array(wide * h), from = rows.length - old.count, firstRow = Math.ceil(from / wide);
      rows.set(old.bytes.subarray(0, old.count), from);
      rows.fill(0, 0, firstRow * wide);
      undoGuesses(rows, w * 3, 3, h);
      this.found = { whole: bitmap(toImage(rows, w, h, rows.length, firstRow * wide)), rows: h - firstRow };
      this.cropped = { image: bitmap(cropped), size: newer.length };
      this.file = file;
    }
    const [ctx, cw, ch] = prepare(this.chart("picture"));
    if (this.state.view === "shared") ctx.drawImage(this.cropped.image, 0, 0, cw, ch);
    else {
      drawNothing(ctx, theme, cw, ch);
      ctx.drawImage(this.found.whole, 0, 0, cw, ch);
    }
    this.out("needs", fileSize(this.cropped.size));
    this.out("file", fileSize(this.file.length));
    this.out("back", `${percentText(this.found.rows / h)} of the picture`);
  }
}

/** 13. PNG or JPEG? */
export class WhichSection extends PictureDemo {
  setUp() { this.onPoint("picture"); }

  choosePlace(x, y) { Object.assign(this.state, { x, y }); this.schedule(); }

  show({ name, picture, image }, theme) {
    const { quality, view } = this.state, key = `${name} ${quality}`;
    if (this.made?.name !== name) this.made = { name, analysis: analyse(picture) };
    if (this.key !== key) {
      const squeezed = squeeze(this.made.analysis, quality);
      this.jpeg = { image: bitmap(rebuild(this.made.analysis, squeezed)), size: squeezed.file.length };
      this.key = key;
    }
    this.drawCloseUp(view === "png" ? image : this.jpeg.image, [image, this.jpeg.image]);
    const [ctx, w, h] = prepare(this.chart("sizes")), tall = h / 2;
    const sizes = [this.fileOf({ name, picture }, {})?.file.length ?? 0, this.jpeg.size], most = Math.max(...sizes);
    const labels = ["PNG, perfect", `JPEG, quality ${quality}`];
    this.describe("sizes", labels.map((label, i) => `${label}: ${sizes[i] ? fileSize(sizes[i]) : "not ready"}`).join(". "));
    labels.forEach((label, i) => {
      ctx.font = `${sizes[i] <= sizes[1 - i] ? 600 : 400} 14px ${theme.font}`;
      ctx.fillStyle = theme.fg;
      ctx.textAlign = "left";
      ctx.fillText(label, 10, i * tall + 19);
      ctx.textAlign = "right";
      ctx.fillText(sizes[i] ? fileSize(sizes[i]) : "…", w - 10, i * tall + 19);
      ctx.fillStyle = i ? theme.muted : theme.accent;
      ctx.fillRect(10, i * tall + 27, Math.max(2, sizes[i] / most * (w - 20)), 9);
    });
    this.out("raw", fileSize(picture.w * picture.h * 3));
    const [less, more] = [...sizes].sort((a, b) => a - b);
    this.out("smaller", !less ? "…" : `${sizes[0] < sizes[1] ? "The PNG" : "The JPEG"}, by ${(more / less).toFixed(1)} times`);
  }
}

const PRIVACY = "Your pictures stay on this device. They're never uploaded or kept.";
const MOST_PIXELS = 3e6, LONGEST_SIDE = 16000;  // browsers can't draw much longer ones
const PARTS = {
  IHDR: "The header: its size, and how it's stored", PLTE: "A list of colours", IDAT: "The picture", IEND: "The end",
  tRNS: "How solid the colours are", tIME: "When it was last changed", eXIf: "Details from a camera, which may say where it was taken",
  tEXt: "A note", iTXt: "A note", zTXt: "A note, squeezed", pHYs: "How big to print it", gAMA: "How bright it should look",
  sRGB: "How its colours should look", iCCP: "How its colours should look", cICP: "How its colours should look", cHRM: "How its colours should look",
  sBIT: "How exact its colours were", bKGD: "What to put behind it", acTL: "It moves", fcTL: "One frame of movement", fdAT: "One frame's picture",
};

/** 14. Try your own picture. */
export class OwnSection extends PictureDemo {
  setUp() {
    this.onPoint("picture");
    const row = this.$(".again"), input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.hidden = true;
    this.stage.append(input);
    this.button(row, "Choose a picture", () => input.click()).className = "main";
    input.addEventListener("change", () => { const file = input.files[0]; input.value = ""; if (file) this.openFile(file); });
    this.downloadButton = this.button(row, "Download .png", () => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([this.result.file], { type: "image/png" }));
      link.download = `${this.prepared.title ?? PICTURES[this.prepared.name].label}-squeezed.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    });
    this.message = PRIVACY;
  }

  choosePlace(x, y) { Object.assign(this.state, { x, y }); this.schedule(); }

  changed(key) {
    if (key === "most" || key === "dots") this.state.how = "list";  // moving these only makes sense with a list
    super.changed(key);
  }

  async openFile(blob) {
    const mine = this.opening = {};
    this.$(".note").textContent = this.message = "Opening…";
    let parts = null, damaged = false;
    await new Promise(r => setTimeout(r, 30));  // so that the words show before the work starts
    try {
      if (blob.size > 100e6) throw new Error("Too big");
      const bytes = new Uint8Array(await blob.arrayBuffer()), isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
      if (isPng) ({ parts, damaged } = this.lookInside(bytes));
      let howRead = "exact", picture = null;
      if (bytes[0] === 0x71 && bytes[1] === 0x6f) {  // "qo"
        const view = new DataView(bytes.buffer);
        if (bytes.length > 12 && view.getUint32(4) * view.getUint32(8) > MOST_PIXELS) throw new Error("Too big");
        picture = openQoi(bytes);
        picture.channels = picture.data.some((v, i) => (i & 3) === 3 && v < 255) ? 4 : 3;
      } else if (isPng) picture = await openPng(bytes, MOST_PIXELS).catch(() => null);  // the browser may still manage
      if (!picture) {
        // The one place that a picture is read from a canvas: only the browser can open every kind of file.
        const image = await createImageBitmap(blob), by = Math.min(1, Math.sqrt(MOST_PIXELS / (image.width * image.height)));
        const w = Math.max(1, Math.floor(image.width * by)), h = Math.max(1, Math.floor(image.height * by)), canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(image, 0, 0, w, h);
        image.close();
        const { data } = ctx.getImageData(0, 0, w, h);
        picture = { w, h, channels: data.some((v, i) => (i & 3) === 3 && v < 255) ? 4 : 3, data };
        // Some browsers change a few pixels, to stop pages tracking people. Put some known ones in, and see if they come back.
        const known = new Uint8ClampedArray(128 * 128 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 7919) >> 4)), testCanvas = document.createElement("canvas");
        testCanvas.width = testCanvas.height = 128;
        const test = testCanvas.getContext("2d", { willReadFrequently: true });
        test.putImageData(new ImageData(known.slice(), 128, 128), 0, 0);
        howRead = test.getImageData(0, 0, 128, 128).data.some((v, i) => v !== known[i]) ? "altered" : by < 1 ? "shrunk" : "browser";
      }
      if (this.opening !== mine) return;  // the reader has chosen another one meanwhile
      if (Math.max(picture.w, picture.h) > LONGEST_SIDE) throw new Error("Too big");
      const title = (blob.name ?? "picture").replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 80) || "picture";
      this.own = { name: "own", title, picture, image: bitmap(picture), before: bytes.length, parts };
      const menu = this.controlFor.picture.input;
      if (![...menu.options].some(o => o.value === "own")) menu.add(new Option("Your picture", "own"));
      Object.assign(this.state, { picture: "own", x: 0.5, y: 0.5 });
      this.prepared = null;
      this.message = `${damaged ? "This file is damaged: a checksum doesn't match. Its picture may be wrong. " : ""}${{
        exact: "Your file was read exactly, pixel for pixel.",
        browser: "Your browser opened that one, and passed its pixels on.",
        shrunk: `That was very big, so it was shrunk to ${number(picture.w)} by ${number(picture.h)}.`,
        altered: "Your browser slightly changes the pixels that pages read, to protect your privacy. "
          + "So this copy has faint specks, and its PNG is bigger than it should be.",
      }[howRead]} ${PRIVACY}`;
      this.sync();
      this.schedule();
    } catch (e) {
      if (this.opening !== mine) return;
      console.warn(e);
      this.message = e.message === "Too big" ? "That picture is too big for this page."
        : damaged ? "That file is damaged: a checksum doesn't match, so its picture couldn't be opened."
          : "That file couldn't be opened. Try a PNG, JPEG, WebP or QOI picture.";
    }
    this.$(".note").textContent = this.message;
  }

  /**
   * Gives { parts, damaged }: every part of a PNG file, as [name, what it is, bytes], and whether any fails its checksum.
   * Parts of the same kind in a row count as one.
   */
  lookInside(bytes) {
    const view = new DataView(bytes.buffer), parts = [];
    let at = 8, damaged = false;
    while (at + 12 <= bytes.length) {
      const length = view.getUint32(at), name = String.fromCharCode(...bytes.subarray(at + 4, at + 8)), body = bytes.subarray(at + 8, at + 8 + length);
      if (at + 12 + length > bytes.length) { parts.push([name, "It's cut short", bytes.length - at]); return { parts, damaged: true }; }
      let what = PARTS[name] ?? "Something this page doesn't know";
      const isWrong = view.getUint32(at + 8 + length) !== checksum(bytes.subarray(at + 4, at + 8 + length));
      if (name === "tEXt" || (name === "iTXt" && !body[body.indexOf(0) + 1])) {  // an iTXt can be squeezed, too
        const words = new TextDecoder(name === "tEXt" ? "latin1" : "utf-8").decode(body.subarray(0, 600)).split("\0").filter(word => word.trim());
        what = `A note: ${words.join(": ").slice(0, 300)}`;
      }
      if (isWrong) { what += ". Damaged: its checksum doesn't match"; damaged = true; }
      const last = parts.at(-1);
      if (last?.[0] === name && PARTS[name] === what) last[2] += length + 12; else parts.push([name, what, length + 12]);
      at += length + 12;
      if (name === "IEND") break;
    }
    if (at < bytes.length) parts.push(["Extra", "Left over after the end. It could be part of an older picture", bytes.length - at]);
    return { parts, damaged };
  }

  /** The reader's picture is kept here, and not with the others, so that the last one can be forgotten. */
  fetchPrepared(name) { return name === "own" ? Promise.resolve(this.own) : super.fetchPrepared(name); }

  show(prepared) {
    const { picture, image, before, parts } = prepared, { w, h } = picture, { how, dots, harder } = this.state, most = how === "list" ? this.state.most : 0;
    const wanted = [most, most && dots, harder].join(), isNew = this.sent !== prepared || this.wanted !== wanted;
    if (isNew && this.worker && !this.result) {  // it's still busy with something that's no longer wanted, which can take a while
      this.worker.terminate();
      this.worker = null;
    }
    if (!this.worker) {
      this.sentPicture = null;
      this.worker = new Worker(new URL("./squeeze-worker.js", import.meta.url), { type: "module" });
      this.worker.onmessage = ({ data }) => {
        if (data.id !== this.asked) return;
        this.result = data.failed ? { failed: true } : { ...data, image: bitmap(data.after) };
        this.schedule();
      };
      this.worker.onerror = () => { this.result = { failed: true }; this.schedule(); };
    }
    if (isNew) {
      this.asked = (this.asked ?? 0) + 1;
      if (this.sent !== prepared) this.last = null;
      this.result = null;
      this.worker.postMessage({ id: this.asked, picture: this.sentPicture === picture ? null : picture, most, dots, harder });
      Object.assign(this, { sent: prepared, sentPicture: picture, wanted });
    }
    const { result } = this, done = result && !result.failed;
    this.last = result?.image ?? this.last;
    if (!this.message.startsWith("Opening")) {
      const clear = most && picture.channels === 4 ? "This one has see-through parts, so it keeps all its colours. " : "";
      this.$(".note").textContent = result?.failed ? "Something went wrong. Try a smaller picture." : clear + this.message;
    }
    this.downloadButton.disabled = !done;
    this.drawCloseUp(this.last ?? image, [image, this.last ?? image]);
    this.out("shape", `${number(w)} × ${number(h)}`);
    this.out("before", before ? fileSize(before) : "Made here");
    this.out("raw", fileSize(w * h * picture.channels));
    this.out("png", done ? fileSize(result.file.length) : "…");
    this.out("change", !done ? "…" : result.change ? `${result.change.toFixed(1)} out of 255` : "None at all");
    if (this.listed !== prepared) {
      this.listed = prepared;
      const list = this.$(".inside");
      list.hidden = !parts;
      const some = (parts ?? []).slice(0, 60);
      if (parts?.length > 60) some.push(["…", `And ${number(parts.length - 60)} more`, parts.slice(60).reduce((sum, [, , size]) => sum + size, 0)]);
      list.querySelector("tbody").replaceChildren(...some.map(([name, what, size]) => {
        const row = document.createElement("tr");
        row.append(...[name, what, fileSize(size)].map((words, i) => {
          const cell = document.createElement(i ? "td" : "th");
          cell.textContent = words;
          return cell;
        }));
        row.firstChild.scope = "row";
        return row;
      }));
    }
  }
}
