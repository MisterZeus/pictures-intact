// Sections 5 to 8: short codes, the file, lists of colours, and see-through pictures.

import { bitmap, prepare } from "./charts.js";
import { number } from "./demo.js";
import { fileSize, PictureDemo } from "./picture-demo.js";
import { encode } from "./png.js";

const MONO = `ui-monospace, "Roboto Mono", Menlo, monospace`, STEP_TIME = 700;
const nameOf = letter => (letter === " " ? "space" : letter);
const plural = (n, word) => `${number(n)} ${word}${n === 1 ? "" : "s"}`;

/** 5. Short codes for common things. */
export class CodesSection extends PictureDemo {
  setUp() {
    const input = this.$("#phrase");
    input.addEventListener("input", () => { this.state.phrase = input.value; this.changed("phrase"); });
    this.controls.push({ sync: () => { input.value = this.state.phrase; } });
    this.sync();
    const row = this.$(".steps"), go = by => () => { this.stop(); this.state.joined += by; this.schedule(); };
    this.back = this.button(row, "Back", go(-1));
    this.play = this.button(row, "Play", () => {
      if (this.timer) return this.stop();
      this.state.joined = 0;
      this.play.textContent = "Stop";
      this.timer = setInterval(() => {
        this.state.joined++;
        if (this.state.joined >= this.joins.length) this.stop();
        this.schedule();
      }, STEP_TIME);
      this.schedule();
    });
    this.play.className = "main";
    this.next = this.button(row, "Next", go(1));
  }

  stop() { clearInterval(this.timer); this.timer = null; this.play.textContent = "Play"; }

  changed(key) {
    this.stop();
    if (key === "phrase") this.state.joined = Infinity;
    super.changed(key);
  }

  /** Join the two rarest again and again, until there's one tree. */
  plant() {
    const letters = [...this.state.phrase], uses = new Map();
    for (const letter of letters) uses.set(letter, (uses.get(letter) ?? 0) + 1);
    this.leaves = [...uses].map(([letter, count]) => ({ letter, count, height: 0 }));
    this.joins = [];
    const loose = [...this.leaves];
    while (loose.length > 1) {
      loose.sort((a, b) => a.count - b.count || a.height - b.height);
      const pair = loose.splice(0, 2), [a, b] = pair, join = { pair, count: a.count + b.count, height: Math.max(a.height, b.height) + 1 };
      this.joins.push(join);
      loose.push(join);
    }
    this.root = loose[0];
    let place = 0;
    this.deepest = 0;
    const settle = (node, depth) => {  // where each one goes: leaves from left to right, and joins between their two
      node.depth = depth;
      this.deepest = Math.max(this.deepest, depth);
      node.pair?.forEach(child => settle(child, depth + 1));
      node.x = node.pair ? (node.pair[0].x + node.pair[1].x) / 2 : place++;
    };
    if (this.root) settle(this.root, 0);
    this.planted = this.state.phrase;
  }

  show({ name, picture }, theme) {
    if (this.planted !== this.state.phrase) this.plant();
    const { leaves, joins, root, deepest } = this, joined = this.state.joined = Math.min(joins.length, Math.max(0, this.state.joined));
    let [ctx, w, h] = prepare(this.chart("tree"));
    const x = node => (node.x + 0.5) / leaves.length * (w - 16) + 8, y = node => 20 + node.depth * (h - 56) / Math.max(1, deepest);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const leaf of leaves) leaf.code = "";
    /** Put a 0 or 1 in front of every code below here. */
    const lengthen = (node, bit) => { if (node.pair) node.pair.forEach(child => lengthen(child, bit)); else node.code = bit + node.code; };
    joins.slice(0, joined).forEach((join, i) => {
      join.pair.forEach((child, bit) => {
        lengthen(child, `${bit}`);
        ctx.strokeStyle = i === joined - 1 ? theme.accent : theme.muted;
        ctx.lineWidth = i === joined - 1 ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(x(join), y(join));
        ctx.lineTo(x(child), y(child));
        ctx.stroke();
      });
    });
    ctx.font = `600 12px ${theme.font}`;
    for (const join of joins.slice(0, joined)) {
      ctx.fillStyle = join === joins[joined - 1] ? theme.accent : theme.muted;
      ctx.beginPath();
      ctx.arc(x(join), y(join), 11, 0, 7);
      ctx.fill();
      ctx.fillStyle = theme.bg;
      ctx.fillText(join.count, x(join), y(join) + 0.5);
    }
    for (const leaf of leaves) {
      ctx.fillStyle = theme.bg;
      ctx.fillRect(x(leaf) - 8, y(leaf) - 9, 16, 36);
      ctx.fillStyle = theme.fg;
      ctx.font = `600 17px ${MONO}`;
      if (leaf.letter === " ") {  // a space, as a little tray
        ctx.strokeStyle = theme.fg;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (const [right, down] of [[-5, 0], [-5, 5], [5, 5], [5, 0]]) ctx.lineTo(x(leaf) + right, y(leaf) + down);
        ctx.stroke();
      } else ctx.fillText(leaf.letter, x(leaf), y(leaf));
      ctx.fillStyle = theme.muted;
      ctx.font = `12px ${theme.font}`;
      ctx.fillText(leaf.count, x(leaf), y(leaf) + 18);
    }

    const calls = node => (node.pair ? `a group used ${node.count} times` : `“${nameOf(node.letter)}”`), latest = joins[joined - 1];
    this.$(".saying").textContent = !joins.length ? "Type at least two different letters."
      : joined === joins.length ? "Done: every letter has a code."
        : latest ? `Join ${calls(latest.pair[0])} and ${calls(latest.pair[1])}.` : "Count how often each letter is used.";
    this.$(".exact").textContent = joined === joins.length ? "Read each code from the top: left is 0, right is 1." : "Next, join the two that are used least.";
    this.$(".codes").replaceChildren(...[...leaves].sort((a, b) => b.count - a.count).map(({ letter, code }) => {
      const item = document.createElement("span"), what = document.createElement("b");
      what.textContent = nameOf(letter);
      item.append(what, ` ${code || "–"}`);
      return item;
    }));
    this.back.disabled = joined === 0;
    this.next.disabled = joined === joins.length;
    const total = leaves.reduce((sum, leaf) => sum + leaf.count, 0), bits = joins.reduce((sum, join) => sum + join.count, 0);
    this.out("plain", `${total * 8} bits`);
    this.out("short", joined === joins.length && joins.length ? `${bits} bits` : "Not finished");

    // The real thing: the codes from the middle of a file.
    const blocks = this.fileOf({ name, picture }, {})?.blocks, lengths = blocks?.[blocks.length >> 1].main ?? new Uint8Array(256);
    [ctx, w, h] = prepare(this.chart("lengths"));
    const most = 100, start = 52, wide = (w - start - 8) / (most * 2 + 1), bottom = h - 24;
    ctx.font = `12px ${theme.font}`;
    ctx.textBaseline = "alphabetic";
    ctx.strokeStyle = theme.line;
    ctx.fillStyle = theme.muted;
    for (const bits of [5, 10, 15]) {
      const at = bottom - bits / 15 * (bottom - 18);
      ctx.beginPath(); ctx.moveTo(start, at); ctx.lineTo(w - 8, at); ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillText(`${bits} bits`, 8, at + 4);
    }
    for (let miss = -most; miss <= most; miss++) {
      const bits = lengths[miss & 255];
      ctx.fillStyle = theme.accent;
      ctx.fillRect(start + (miss + most) * wide, bottom - bits / 15 * (bottom - 18), wide + 0.2, bits / 15 * (bottom - 18));
    }
    ctx.fillStyle = theme.fg;
    for (const miss of [-80, -40, 0, 40, 80]) {
      ctx.textAlign = "center";
      ctx.fillText(miss > 0 ? `+${miss}` : `${miss}`.replace("-", "\u2212"), start + (miss + most + 0.5) * wide, h - 6);
    }
    this.out("none", !blocks ? "…" : lengths[0] ? plural(lengths[0], "bit") : "Never used");
  }
}

/** What every byte of a file is for, as [length, group, saying, explanation]. */
function explain(file, ways) {
  const view = new DataView(file.buffer), parts = [
    [1, 0, "A byte that isn't text", "Some old connections could only carry plain text, and would spoil this one. So a damaged file is spotted at once."],
    [3, 0, "The letters P, N and G", "So that people can tell what it is, too."],
    [2, 0, "A Windows line ending", "Some programs “tidy up” line endings when they copy a file. If that has happened, these two will have changed."],
    [1, 0, "Stop here", "On an old DOS computer, typing the file to the screen stops at this byte, before the gibberish."],
    [1, 0, "A Unix line ending", "This catches the opposite kind of tidying."],
  ];
  const kinds = {
    IHDR: ["The header", "The first part is always this one."],
    IDAT: ["The picture", "Big pictures are often split over several of these."],
    IEND: ["The end", "So a program knows that nothing is missing. Anything after this is ignored."],
  };
  for (let at = 8; at < file.length;) {
    const length = view.getUint32(at), kind = String.fromCharCode(...file.subarray(at + 4, at + 8)), group = { IHDR: 1, IDAT: 2, IEND: 3 }[kind];
    parts.push([4, group, `Length: ${plural(length, "byte")}`,
      length ? "How much there is in the next part of the file." : "Nothing is in the last part. Its name is all that matters."]);
    parts.push([4, group, `${kind}: ${kinds[kind][0].toLowerCase()}`, kinds[kind][1]]);
    if (kind === "IHDR") {
      parts.push([4, 1, `Width: ${view.getUint32(at + 8)} pixels`, "Four bytes leave room for a picture two billion pixels wide."]);
      parts.push([4, 1, `Height: ${view.getUint32(at + 12)} pixels`, "The same again, downwards."]);
      parts.push([1, 1, `${file[at + 16]} bits for each number`, "That gives 256 levels. PNG allows from 1 bit to 16."]);
      parts.push([1, 1, "Red, green and blue", "The other choices are grey, a list of colours, and either grey or colour with see-through parts."]);
      parts.push([1, 1, "Squeezed with DEFLATE", "Always 0. It's the only way there is, but room was left for another."]);
      parts.push([1, 1, "Guessed in the five ways", "Always 0 here as well."]);
      parts.push([1, 1, "Rows in order", "A 1 here would mean a picture that arrives blurry first, then sharpens."]);
    } else if (kind === "IDAT") {
      parts.push([2, 2, "DEFLATE starts here", "And how far back its copies may go: up to 32,768 bytes."]);
      parts.push([length - 6, 2, "The picture itself",
        `First the list of codes, then ${number(ways.length)} rows of guesses, misses and copies. All in ${number(length - 6)} bytes.`]);
      parts.push([4, 2, "A checksum of the numbers", "Worked out before squeezing. If it doesn't match when the file is opened, something is wrong."]);
    }
    parts.push([4, group, "A checksum of this part", "Every part has its own, so a program can tell which one is damaged."]);
    at += length + 12;
  }
  return parts;
}

/** 6. The file, step by step. */
export class FileSection extends PictureDemo {
  setUp() {
    const row = this.$(".steps"), go = by => () => { this.state.part += by; this.schedule(); };
    this.back = this.button(row, "Back", go(-1));
    this.next = this.button(row, "Next", go(1));
    this.next.className = "main";
    this.list = this.$(".bytes");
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
      if (hit) { this.state.part = +hit.dataset.part; this.schedule(); }
    });
  }

  changed(key) {
    this.state.part = this.initial.part;
    super.changed(key);
  }

  show({ name, picture }) {
    if (this.made !== name) {
      const { file, ways } = encode(picture);
      this.file = file;
      this.parts = explain(file, ways);
      let at = 0;
      this.list.innerHTML = this.parts.map(([length, group], part) => Array.from(file.subarray(at, at += length), v =>
        `<i class="guess-${[3, 1, 2, 4][group]}" data-part="${part}">${v.toString(16).toUpperCase().padStart(2, "0")}</i>`).join("")).join("");
      this.made = name;
    }
    const { part } = this.state, [length, , saying, explanation] = this.parts[part];
    for (const old of this.list.querySelectorAll(".now")) old.classList.remove("now");
    const marked = [...this.list.querySelectorAll(`[data-part="${part}"]`)], first = marked[0], end = marked.at(-1);
    for (const byte of marked) byte.classList.add("now");
    // Only move the list if the start is out of sight, so a tapped byte stays under the finger.
    if (first.offsetTop < this.list.scrollTop || first.offsetTop + first.offsetHeight > this.list.scrollTop + this.list.clientHeight) {
      const tapped = end.offsetTop >= this.list.scrollTop && first.offsetTop < this.list.scrollTop;
      if (!tapped) this.list.scrollTop = first.offsetTop - 40;
    }
    this.$(".saying").textContent = saying;
    this.$(".exact").textContent = explanation;
    this.back.disabled = part === 0;
    this.next.disabled = part === this.parts.length - 1;
    this.out("which", `${part + 1} of ${this.parts.length}, ${plural(length, "byte")}`);
    this.out("file", fileSize(this.file.length));
    this.out("raw", fileSize(picture.w * picture.h * 3));
  }
}

/** 7. Fewer colours. */
export class ColoursSection extends PictureDemo {
  arrive() {
    this.known = new Map();  // sizes and changes, by picture, colours and dots. Kept for good, as they never change
    this.images = new Map();  // how each looks, for the chosen picture only, as these are big
    this.worker = new Worker(new URL("./colours-worker.js", import.meta.url), { type: "module" });
    this.worker.onmessage = ({ data: { name, most, dots, picture, ...facts } }) => {
      const key = most ? `${name} ${most} ${dots}` : name;
      this.known.set(key, { ...this.known.get(key), ...facts });
      if (picture && name === this.asked) this.images.set(key, bitmap(picture));
      if (name === this.asked && (!most || most === this.state.most)) this.schedule();
    };
    this.worker.onerror = () => { this.$(".note").textContent = "Your browser can't run this one. A newer one could."; };
  }

  show({ name, picture, image }, theme) {
    const { most } = this.state, dots = this.state.dots === "dots", key = `${name} ${most} ${dots}`;
    if (this.key !== key) {
      const isNew = this.asked !== name;
      if (isNew) { this.images.clear(); this.last = null; }
      this.worker.postMessage({ name, newPicture: isNew ? picture : null, most, dots });
      this.asked = name;
      this.key = key;
    }
    const facts = key => this.known.get(key) ?? {}, now = facts(key), whole = facts(name);
    this.last = this.images.get(key) ?? this.last;  // the last picture stays until the next is ready
    let [ctx, w, h] = prepare(this.chart("picture"));
    ctx.drawImage(this.last ?? image, 0, 0, w, h);
    [ctx, w, h] = prepare(this.chart("list"));
    const count = (now.list?.length ?? 0) / 3, across = Math.min(count, 32), down = Math.ceil(count / across);
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = `rgb(${now.list.subarray(i * 3, i * 3 + 3)})`;
      ctx.fillRect(i % across * w / across, Math.floor(i / across) * h / down, w / across + 0.5, h / down + 0.5);
    }
    [ctx, w, h] = prepare(this.chart("sizes"));
    const sizes = [whole.full, ...[false, true].map(withDots => facts(`${name} ${most} ${withDots}`).size)];
    const biggest = Math.max(...sizes.map(size => size ?? 0)), tall = h / 3;
    const labels = ["Full colour", "A list, plain", "A list, with dots"];
    this.describe("sizes", labels.map((label, i) => `${label}: ${sizes[i] ? fileSize(sizes[i]) : "not ready"}`).join(", "));
    labels.forEach((label, i) => {
      const here = i === (dots ? 2 : 1);
      if (here) { ctx.fillStyle = theme.faint; ctx.fillRect(0, i * tall, w, tall); }
      ctx.font = `${here ? 600 : 400} 14px ${theme.font}`;
      ctx.fillStyle = theme.fg;
      ctx.textAlign = "left";
      ctx.fillText(label, 10, i * tall + 19);
      ctx.textAlign = "right";
      ctx.fillText(sizes[i] ? fileSize(sizes[i]) : "…", w - 10, i * tall + 19);
      ctx.fillStyle = i ? theme.accent : theme.muted;
      if (sizes[i]) ctx.fillRect(10, i * tall + 27, Math.max(2, sizes[i] / biggest * (w - 20)), 9);
    });
    this.out("count", whole.count ? number(whole.count) : "…");
    this.out("used", count ? number(count) : "…");
    this.out("change", now.change ? `${now.change.toFixed(1)} out of 255` : now.change === 0 ? "None: they all fit" : "…");
  }
}

/** 8. See-through. */
export class ClearSection extends PictureDemo {
  show({ picture }) {
    const { edge, wipe, view, behind } = this.state, { w, h, data } = picture, key = `${edge} ${wipe}`;
    this.made ??= {};
    if (!this.made[key]) {
      // An oval round her face is solid, and the rest is clear.
      const cut = new Uint8ClampedArray(data), colours = new Uint8ClampedArray(data);
      let clear = 0;
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i += 4) {
          const inside = (1 - Math.hypot((x / w - 0.48) / 0.27, (y / h - 0.42) / 0.45)) * 0.35 * w;  // about how many pixels from the edge
          cut[i + 3] = edge === "soft" ? Math.min(1, Math.max(0, inside / 14 + 0.5)) * 255 : inside > 0 ? 255 : 0;
          if (cut[i + 3]) continue;
          clear++;
          if (wipe) for (let k = 0; k < 3; k++) cut[i + k] = colours[i + k] = 0;
        }
      }
      this.made[key] = { clear, picture: { w, h, channels: 4, data: cut }, cut: bitmap({ w, h, data: cut }), colours: bitmap({ w, h, data: colours }) };
    }
    const made = this.made[key];
    let [ctx, wide, high] = prepare(this.chart("picture"));
    if (behind === "checks") {
      for (let y = 0; y * 12 < high; y++) {
        for (let x = 0; x * 12 < wide; x++) { ctx.fillStyle = (x + y) % 2 ? "#ccc" : "#fff"; ctx.fillRect(x * 12, y * 12, 12, 12); }
      }
    } else { ctx.fillStyle = { white: "#fff", black: "#000", blue: "#7cc4f0" }[behind]; ctx.fillRect(0, 0, wide, high); }
    ctx.drawImage(view === "colours" ? made.colours : made.cut, 0, 0, wide, high);
    const x = Math.round(0.66 * w), y = Math.round(0.6 * h), across = 60;
    [ctx, wide, high] = prepare(this.chart("solid"));
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#7cc4f0";
    ctx.fillRect(0, 0, wide, high);
    ctx.drawImage(made.cut, x, y, across, across * high / wide, 0, 0, wide, high);
    this.out("clear", `${number(made.clear)} of ${number(w * h)}`);
    this.out("hidden", wipe ? "No" : "Yes, all of them");
    const file = this.fileOf({ name: `cut out, ${key}`, picture: made.picture }, {})?.file;
    this.out("size", file ? fileSize(file.length) : "…");
  }
}
