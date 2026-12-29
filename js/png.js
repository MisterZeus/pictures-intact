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
 */
export function guessRows({ w, h, data }, way) {
  const wide = w * 3, rows = new Uint8Array((wide + 1) * h), ways = new Uint8Array(h), tries = way === undefined ? [0, 1, 2, 3, 4] : [way];
  const misses = tries.map(() => new Uint8Array(wide));
  let above = new Uint8Array(wide), row = new Uint8Array(wide);
  for (let y = 0; y < h; y++) {
    for (let x = 0, i = 0, from = y * w * 4; x < w; x++, from += 4) for (let k = 0; k < 3; k++) row[i++] = data[from + k];
    let best = 0, least = Infinity;
    tries.forEach((attempt, n) => {
      const to = misses[n];
      let sum = 0;
      for (let i = 0; i < wide; i++) {
        const left = i < 3 ? 0 : row[i - 3], up = above[i], corner = i < 3 ? 0 : above[i - 3];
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

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function chunk(name, body) {
  const out = new Uint8Array(body.length + 12), view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(body, 8);
  let sum = -1;
  for (let i = 4; i < 8 + body.length; i++) sum = CRC[(sum ^ out[i]) & 255] ^ (sum >>> 8);
  view.setUint32(8 + body.length, ~sum);
  return out;
}

/** Make a PNG file in full colour. Gives { file, rows, ways, pieces, blocks }: the file, and every choice along the way. */
export function encode(picture, { way, effort } = {}) {
  const { rows, ways } = guessRows(picture, way), { file: squeezed, pieces, blocks } = deflate(rows, { effort });
  const head = new Uint8Array(13), view = new DataView(head.buffer);
  view.setUint32(0, picture.w);
  view.setUint32(4, picture.h);
  head[8] = 8;  // bits for each number
  head[9] = 2;  // red, green and blue
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", head), chunk("IDAT", squeezed), chunk("IEND", new Uint8Array(0))];
  const file = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { file.set(part, at); at += part.length; }
  return { file, rows, ways, pieces, blocks };
}
