// PNG files: guessing each byte from its neighbours, and wrapping up the result. deflate.js does the squeezing.
// Written from https://www.w3.org/TR/png-3/. No DOM.

import { deflate } from "./deflate.js";

export const [NONE, LEFT, ABOVE, AVERAGE, CLOSEST] = [0, 1, 2, 3, 4];

/** Whichever of the three neighbours is closest to left + above - corner. */
function closest(left, above, corner) {
  const aim = left + above - corner, a = Math.abs(aim - left), b = Math.abs(aim - above), c = Math.abs(aim - corner);
  return a <= b && a <= c ? left : b <= c ? above : corner;
}
/** One of PNG's five guesses at a byte. */
export const guess = (way, left, above, corner) => [0, left, above, (left + above) >> 1, way === CLOSEST ? closest(left, above, corner) : 0][way];

/** A miss as it's meant: 255 wraps round to -1. */
export const signed = v => (v << 24) >> 24;

/**
 * Replace every byte with how far the guess missed by. `way` is one guess for the whole picture, or leave it out to
 * choose for each row, by whichever leaves the smallest total. Gives { rows, ways }: each row's guess, then its misses.
 * A picture has three numbers for each pixel, or four if its `channels` says so: the last is how solid it is.
 */
export function guessRows({ w, h, channels = 3, data }, way) {
  const wide = w * channels, rows = new Uint8Array((wide + 1) * h), ways = new Uint8Array(h), tries = way === undefined ? [0, 1, 2, 3, 4] : [way];
  const misses = tries.map(() => new Uint8Array(wide));
  let above = new Uint8Array(wide), row = new Uint8Array(wide);
  for (let y = 0; y < h; y++) {
    for (let x = 0, i = 0, from = y * w * 4; x < w; x++, from += 4) for (let k = 0; k < channels; k++) row[i++] = data[from + k];
    let best = 0, least = Infinity;
    tries.forEach((attempt, n) => {
      const to = misses[n];
      let sum = 0;
      for (let i = 0; i < wide; i++) {
        const left = i < channels ? 0 : row[i - channels], up = above[i], corner = i < channels ? 0 : above[i - channels];
        to[i] = row[i] - (attempt === 0 ? 0 : attempt === 1 ? left : attempt === 2 ? up : attempt === 3 ? (left + up) >> 1 : closest(left, up, corner));
        sum += Math.abs(signed(to[i]));
      }
      if (sum < least) { least = sum; best = n; }
    });
    ways[y] = rows[y * (wide + 1)] = tries[best];
    rows.set(misses[best], y * (wide + 1) + 1);
    [above, row] = [row, above];
  }
  return { rows, ways };
}

/** With a list of up to 256 colours, each pixel is just its place in the list, in as few bits as will do. */
function listedRows({ w, h }, { list, index }) {
  const count = list.length / 3, depth = count <= 2 ? 1 : count <= 4 ? 2 : count <= 16 ? 4 : 8, wide = Math.ceil(w * depth / 8);
  const rows = new Uint8Array((wide + 1) * h);  // each starts with a 0, for no guess
  index.forEach((place, i) => {
    const x = i % w;
    rows[Math.floor(i / w) * (wide + 1) + 1 + Math.floor(x * depth / 8)] |= place << (8 - depth - x * depth % 8);
  });
  return { depth, rows, ways: new Uint8Array(h) };
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
/** The checksum that goes with each part of the file, CRC-32: of its name, and what's in it. */
export function checksum(bytes) {
  let sum = -1;
  for (let i = 0; i < bytes.length; i++) sum = CRC[(sum ^ bytes[i]) & 255] ^ (sum >>> 8);
  return ~sum >>> 0;
}
function chunk(name, body) {
  const out = new Uint8Array(body.length + 12), view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(body, 8);
  view.setUint32(8 + body.length, checksum(out.subarray(4, 8 + body.length)));
  return out;
}

const SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);

/** The seven passes of a blurry-first PNG. For each: where it starts, its steps, and how big to draw its pixels. */
export const PASSES = [
  [0, 0, 8, 8, 8, 8], [4, 0, 8, 8, 4, 8], [0, 4, 4, 8, 4, 4], [2, 0, 4, 4, 2, 4], [0, 2, 2, 4, 2, 2], [1, 0, 2, 2, 1, 2], [0, 1, 1, 2, 1, 1],
];

/** Each pass is guessed like a little picture of its own. */
function passRows({ w, h, channels = 3, data }) {
  const parts = PASSES.map(([left, top, across, down]) => {
    const wide = Math.ceil((w - left) / across), high = Math.ceil((h - top) / down);
    if (wide < 1 || high < 1) return new Uint8Array(0);
    const small = new Uint8ClampedArray(wide * high * 4);
    for (let y = 0, to = 0; y < high; y++) {
      for (let x = 0; x < wide; x++, to += 4) {
        const from = ((top + y * down) * w + left + x * across) * 4;
        for (let k = 0; k < 4; k++) small[to + k] = data[from + k];
      }
    }
    return guessRows({ w: wide, h: high, channels, data: small }).rows;
  });
  const rows = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { rows.set(part, at); at += part.length; }
  return { rows, ways: null };
}

/**
 * Make a PNG file. `colours` is a list and each pixel's place in it, from colours.js; leave it out for full colour.
 * `blurry` sends it in seven passes. `findPieces` is another way to find the copies, given the rows.
 * Gives { file, rows, ways, pieces, blocks, ends }: the file, and every choice along the way.
 */
export function encode(picture, { way, effort, colours, blurry, findPieces } = {}) {
  const guessed = blurry ? passRows : guessRows, { depth = 8, rows, ways } = colours ? listedRows(picture, colours) : guessed(picture, way);
  const { file: squeezed, pieces, blocks, ends } = deflate(rows, { effort, pieces: findPieces?.(rows) });
  const head = new Uint8Array(13), view = new DataView(head.buffer);
  view.setUint32(0, picture.w);
  view.setUint32(4, picture.h);
  head[8] = depth;  // bits for each number
  head[9] = colours ? 3 : picture.channels === 4 ? 6 : 2;  // a list, see-through, or red, green and blue
  head[12] = blurry ? 1 : 0;
  const parts = [SIGNATURE, chunk("IHDR", head)];
  if (colours) parts.push(chunk("PLTE", colours.list));
  parts.push(chunk("IDAT", squeezed), chunk("IEND", new Uint8Array(0)));
  const file = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { file.set(part, at); at += part.length; }
  return { file, rows, ways, pieces, blocks, ends };
}

/**
 * Put the numbers back, row by row, from the guesses and misses. It changes `rows` itself. `wide` is how many bytes a
 * row has, without its guess, and `step` how many a pixel has. Stops at a guess that doesn't exist, and gives the rows done.
 */
export function undoGuesses(rows, wide, step, h) {
  for (let y = 0; y < h; y++) {
    const from = y * (wide + 1) + 1, way = rows[from - 1], above = from - wide - 1;
    if (way > CLOSEST) return y;
    if (!way) continue;
    for (let i = 0; i < wide; i++) {
      const left = i < step ? 0 : rows[from + i - step], up = y ? rows[above + i] : 0, corner = y && i >= step ? rows[above + i - step] : 0;
      rows[from + i] += guess(way, left, up, corner);
    }
  }
  return h;
}

const PER_PIXEL = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/**
 * Open a PNG file exactly. The browser undoes the DEFLATE. Gives null for the rarer kinds (blurry first, 16-bit, moving,
 * or with one see-through colour) and for more than `most` pixels, which are left to the browser. Throws if it's broken.
 */
export async function decode(file, most = Infinity) {
  if (SIGNATURE.some((v, i) => file[i] !== v)) throw new Error("Not a PNG file");
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength), body = [];
  let w, h, depth, type, colours, solid;
  for (let at = 8; at + 12 <= file.length;) {
    const length = view.getUint32(at), kind = String.fromCharCode(...file.subarray(at + 4, at + 8)), from = at + 8;
    if (from + length + 4 > file.length) throw new Error("The file stops early");
    if (kind === "IHDR") {
      [w, h, depth, type] = [view.getUint32(from), view.getUint32(from + 4), file[from + 8], file[from + 9]];
      if (file[from + 12] || depth > 8 || (depth < 8 && type !== 3 && type !== 0) || !PER_PIXEL[type] || w * h > most) return null;
    } else if (kind === "PLTE") colours = file.subarray(from, from + length);
    else if (kind === "tRNS") { if (type !== 3) return null; solid = file.subarray(from, from + length); }
    else if (kind === "acTL") return null;  // it moves
    else if (kind === "IDAT") body.push(file.subarray(from, from + length));
    else if (kind === "IEND") break;
    at = from + length + 4;
  }
  if (!w || !h || !body.length || (type === 3 && !colours)) throw new Error("Not a proper PNG file");

  const wide = Math.ceil(w * depth * PER_PIXEL[type] / 8), step = Math.max(1, (depth * PER_PIXEL[type]) >> 3), rows = new Uint8Array((wide + 1) * h);
  const reader = new Blob(body).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  for (let at = 0; at < rows.length;) {  // stop at the size the picture needs, however much more there is
    const { done, value } = await reader.read();
    if (done) throw new Error("The file stops early");
    rows.set(value.subarray(0, rows.length - at), at);
    at += value.length;
  }
  reader.cancel().catch(() => {});
  if (undoGuesses(rows, wide, step, h) < h) throw new Error("Not a proper PNG file");

  const data = new Uint8ClampedArray(w * h * 4), stretch = 255 / (2 ** depth - 1);
  let channels = 3;
  for (let y = 0, to = 0; y < h; y++) {
    const from = y * (wide + 1) + 1;
    for (let x = 0; x < w; x++, to += 4) {
      const at = from + x * step;
      if (type === 2 || type === 6) {
        for (let k = 0; k < 3; k++) data[to + k] = rows[at + k];
        data[to + 3] = type === 6 ? rows[at + 3] : 255;
      } else if (type === 4) {
        data[to] = data[to + 1] = data[to + 2] = rows[at];
        data[to + 3] = rows[at + 1];
      } else {
        const place = (rows[from + ((x * depth) >> 3)] >> (8 - depth - x * depth % 8)) & (2 ** depth - 1);
        for (let k = 0; k < 3; k++) data[to + k] = type === 3 ? colours[place * 3 + k] : place * stretch;
        data[to + 3] = type === 3 ? solid?.[place] ?? 255 : 255;
      }
      if (data[to + 3] < 255) channels = 4;
    }
  }
  return { w, h, channels, data };
}
