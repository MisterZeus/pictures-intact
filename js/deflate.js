// DEFLATE, the squeezing inside PNG and ZIP files. Our own encoder, as a browser's doesn't say what it chose.
// It keeps every choice, for the page to show. Written from RFC 1950 and RFC 1951. No DOM, no dependencies.

export const FURTHEST = 32768, LONGEST = 258, SHORTEST = 3;
const PIECES_PER_BLOCK = 16384, END = 256;

// A copy's length and distance are each a code, then some extra bits. These are where each code starts, and its extra bits.
const EXTRA = {
  length: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0],
  distance: [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13],
};
const startsFrom = (first, extra) => extra.map((_, i) => first + extra.slice(0, i).reduce((sum, bits) => sum + 2 ** bits, 0));
const START = { length: startsFrom(SHORTEST, EXTRA.length), distance: startsFrom(1, EXTRA.distance) };
START.length[28] = LONGEST;
/** Which code each length or distance uses. */
const lookUp = (starts, most) => {
  const codes = new Uint8Array(most + 1);
  starts.forEach((from, code) => codes.fill(code, from));
  return codes;
};
const CODE = { length: lookUp(START.length, LONGEST), distance: lookUp(START.distance, FURTHEST) };

/**
 * Find the repeats. Gives a flat list with three numbers for each piece: where it starts, how many bytes it covers,
 * and how far back to copy them from (0 for a byte stored as it is). `effort` is how many earlier places to try.
 */
export function findRepeats(bytes, effort = 1024) {
  const n = bytes.length, pieces = [], newest = new Int32Array(1 << 15).fill(-1), older = new Int32Array(n);
  const remember = at => {
    if (at + 2 >= n) return;
    const key = ((bytes[at] << 10) ^ (bytes[at + 1] << 5) ^ bytes[at + 2]) & 32767;
    older[at] = newest[key];
    newest[key] = at;
  };
  /** The longest match for what starts here, among places already remembered. */
  const longest = at => {
    let length = 0, distance = 0;
    if (at + 2 >= n) return { length, distance };
    const most = Math.min(LONGEST, n - at);
    let from = newest[((bytes[at] << 10) ^ (bytes[at + 1] << 5) ^ bytes[at + 2]) & 32767];
    for (let tries = effort; from >= 0 && at - from <= FURTHEST && tries > 0; tries--, from = older[from]) {
      if (bytes[from + length] !== bytes[at + length]) continue;
      let same = 0;
      while (same < most && bytes[from + same] === bytes[at + same]) same++;
      if (same > length) { length = same; distance = at - from; }
      if (length === most) break;
    }
    // Three bytes from far away cost more than they save.
    return length < SHORTEST || (length === SHORTEST && distance > 4096) ? { length: 0, distance: 0 } : { length, distance };
  };
  for (let at = 0, match = longest(0); at < n;) {
    remember(at);
    const next = match.length && match.length < 64 ? longest(at + 1) : null;
    if (match.length && !(next?.length > match.length)) {
      pieces.push(at, match.length, match.distance);
      for (let i = 1; i < match.length; i++) remember(at + i);
      at += match.length;
      match = longest(at);
    } else {  // store one byte, and see whether the next place does better
      pieces.push(at, 1, 0);
      at++;
      match = next ?? longest(at);
    }
  }
  return pieces;
}

/** The number of bits for each symbol's code, from how often each is used: shorter for common ones, none for unused ones. */
export function codeLengths(uses, most) {
  const lengths = new Uint8Array(uses.length), used = [...uses.keys()].filter(i => uses[i]);
  while (used.length < 2) used.push(used.includes(0) ? 1 : 0);  // some programs object to a code on its own
  // Package-merge: the best lengths that stay within `most` bits.
  const singles = used.map(i => ({ count: uses[i], symbols: [i] })).sort((a, b) => a.count - b.count);
  let list = singles;
  for (let level = 1; level < most; level++) {
    const pairs = [];
    for (let i = 0; i + 1 < list.length; i += 2) pairs.push({ count: list[i].count + list[i + 1].count, symbols: list[i].symbols.concat(list[i + 1].symbols) });
    list = singles.concat(pairs).sort((a, b) => a.count - b.count);
  }
  for (const { symbols } of list.slice(0, 2 * used.length - 2)) for (const i of symbols) lengths[i]++;
  return lengths;
}

/** The codes themselves, from their lengths. Both ends of the file work these out the same way, so only lengths are stored. */
export function codesFrom(lengths) {
  const codes = new Uint16Array(lengths.length);
  let code = 0;
  for (let bits = 1; bits < 16; bits++) {
    lengths.forEach((length, i) => { if (length === bits) codes[i] = code++; });
    code <<= 1;
  }
  return codes;
}

class BitWriter {
  constructor(size) { this.bytes = new Uint8Array(size); this.at = 0; this.waiting = 0; this.held = 0; }

  /** Add a number, lowest bit first. */
  number(value, bits) {
    this.held |= value << this.waiting;
    this.waiting += bits;
    while (this.waiting >= 8) { this.bytes[this.at++] = this.held; this.held >>>= 8; this.waiting -= 8; }
  }

  /** Add a code, highest bit first. */
  code(value, bits) { for (let i = bits - 1; i >= 0; i--) this.number((value >> i) & 1, 1); }

  fillByte() { if (this.waiting) this.number(0, 8 - this.waiting); }
}

const FIXED = {
  main: Uint8Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)),
  distance: new Uint8Array(30).fill(5),
};
const LENGTHS_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** The two lists of code lengths, squeezed in turn: runs are shortened, and what's left gets codes of its own. */
function packLengths(main, distance) {
  const trim = (list, least) => { let n = list.length; while (n > least && !list[n - 1]) n--; return n; };
  const mainCount = trim(main, 257), distanceCount = trim(distance, 1), all = [...main.subarray(0, mainCount), ...distance.subarray(0, distanceCount)];
  const steps = [], uses = new Uint32Array(19);  // each step is [symbol, extra, how many bits of extra]
  for (let i = 0; i < all.length;) {
    let run = 1;
    while (all[i + run] === all[i]) run++;
    if (!all[i] && run >= 3) {
      run = Math.min(138, run);
      steps.push(run < 11 ? [17, run - 3, 3] : [18, run - 11, 7]);
      i += run;
    } else {
      steps.push([all[i], 0, 0]);
      i++;
      for (run--; run >= 3;) { const n = Math.min(6, run); steps.push([16, n - 3, 2]); i += n; run -= n; }
    }
  }
  for (const [symbol] of steps) uses[symbol]++;
  const lengths = codeLengths(uses, 7);
  let orderCount = 19;
  while (orderCount > 4 && !lengths[LENGTHS_ORDER[orderCount - 1]]) orderCount--;
  const bits = 14 + orderCount * 3 + steps.reduce((sum, [symbol, , extra]) => sum + lengths[symbol] + extra, 0);
  return { mainCount, distanceCount, steps, lengths, orderCount, bits };
}

/** A checksum of the whole of the data, which goes at the end. */
export function adler32(bytes) {
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length;) {
    for (const stop = Math.min(bytes.length, i + 3800); i < stop; i++) { a += bytes[i]; b += a; }
    a %= 65521; b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/**
 * Squeeze some bytes. Gives { file, pieces, blocks }. `pieces` is as in findRepeats, and each block is
 * { from, to, kind, main, distance, headBits, bits }: which pieces it holds, its code lengths, and what it cost.
 */
export function deflate(bytes, { effort = 1024, pieces = findRepeats(bytes, effort) } = {}) {
  const out = new BitWriter(bytes.length + Math.ceil(bytes.length / 65535) * 5 + 64), count = pieces.length / 3, blocks = [];
  out.number(0x78, 8);
  out.number(0xda, 8);
  for (let from = 0; from < count || !blocks.length;) {
    const to = Math.min(count, from + PIECES_PER_BLOCK), mainUses = new Uint32Array(286), distanceUses = new Uint32Array(30);
    mainUses[END] = 1;
    let extraBits = 0;
    for (let i = from * 3; i < to * 3; i += 3) {
      const [at, length, distance] = [pieces[i], pieces[i + 1], pieces[i + 2]];
      if (!distance) { mainUses[bytes[at]]++; continue; }
      const lengthCode = CODE.length[length], distanceCode = CODE.distance[distance];
      mainUses[257 + lengthCode]++;
      distanceUses[distanceCode]++;
      extraBits += EXTRA.length[lengthCode] + EXTRA.distance[distanceCode];
    }
    const costWith = (main, distance) => extraBits + mainUses.reduce((sum, uses, i) => sum + uses * main[i], 0)
      + distanceUses.reduce((sum, uses, i) => sum + uses * distance[i], 0);
    let main = codeLengths(mainUses, 15), distance = codeLengths(distanceUses, 15);
    const head = packLengths(main, distance), last = to === count ? 1 : 0;
    const start = count ? pieces[from * 3] : 0, stop = count ? pieces[to * 3 - 3] + pieces[to * 3 - 2] : 0;
    const costs = { own: head.bits + costWith(main, distance), fixed: costWith(FIXED.main, FIXED.distance) };
    costs.plain = (stop - start) * 8 + 40 * Math.max(1, Math.ceil((stop - start) / 65535));
    const kind = count && costs.plain < Math.min(costs.own, costs.fixed) ? "plain" : costs.fixed <= costs.own ? "fixed" : "own";
    if (kind === "plain") {
      for (let at = start; at < stop; at += 65535) {
        const size = Math.min(65535, stop - at);
        out.number(last && at + size === stop ? 1 : 0, 3);
        out.fillByte();
        out.number(size, 16);
        out.number(size ^ 65535, 16);
        out.bytes.set(bytes.subarray(at, at + size), out.at);
        out.at += size;
      }
    } else {
      out.number(last, 1);
      out.number(kind === "own" ? 2 : 1, 2);
      if (kind === "own") {
        out.number(head.mainCount - 257, 5);
        out.number(head.distanceCount - 1, 5);
        out.number(head.orderCount - 4, 4);
        for (const symbol of LENGTHS_ORDER.slice(0, head.orderCount)) out.number(head.lengths[symbol], 3);
        const codes = codesFrom(head.lengths);
        for (const [symbol, extra, bits] of head.steps) { out.code(codes[symbol], head.lengths[symbol]); out.number(extra, bits); }
      } else ({ main, distance } = FIXED);
      const mainCodes = codesFrom(main), distanceCodes = codesFrom(distance);
      for (let i = from * 3; i < to * 3; i += 3) {
        const back = pieces[i + 2], first = back ? 257 + CODE.length[pieces[i + 1]] : bytes[pieces[i]];
        out.code(mainCodes[first], main[first]);
        if (!back) continue;
        const lengthCode = first - 257, distanceCode = CODE.distance[back];
        out.number(pieces[i + 1] - START.length[lengthCode], EXTRA.length[lengthCode]);
        out.code(distanceCodes[distanceCode], distance[distanceCode]);
        out.number(back - START.distance[distanceCode], EXTRA.distance[distanceCode]);
      }
      out.code(mainCodes[END], main[END]);
    }
    blocks.push({ from, to, kind, main, distance, headBits: kind === "own" ? head.bits : 0, bits: costs[kind] + 3 });
    from = to;
  }
  out.fillByte();
  const sum = adler32(bytes);
  for (const shift of [24, 16, 8, 0]) out.number((sum >>> shift) & 255, 8);
  return { file: out.bytes.slice(0, out.at), pieces, blocks };
}
