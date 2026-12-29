// Cutting a picture down to a list of colours. PNG doesn't say how; this is one common way. No DOM.

/** How many different colours a picture has. */
export const countColours = ({ data }) => new Set(new Uint32Array(data.buffer, data.byteOffset, data.length / 4)).size;

/**
 * Give a picture at most this many colours. `dots` mixes neighbouring pixels to hide the steps between colours.
 * Gives { list, index, picture }: the colours, each pixel's place in the list, and how it looks.
 */
export function fewerColours({ w, h, data }, most, dots) {
  const pixels = new Uint32Array(data.buffer, data.byteOffset, w * h), index = new Uint8Array(w * h), found = new Map();
  for (let i = 0; i < pixels.length && found.size <= most; i++) {
    if (!found.has(pixels[i])) found.set(pixels[i], found.size);
    index[i] = found.get(pixels[i]);
  }
  let list;
  if (found.size <= most) {  // they all fit, so nothing changes
    list = new Uint8Array(found.size * 3);
    [...found.keys()].forEach((v, i) => list.set([v & 255, (v >> 8) & 255, (v >> 16) & 255], i * 3));
    return { list, index, picture: { w, h, data } };
  }

  // Gather similar colours together: 32 shades each of red, green and blue.
  const place = (r, g, b) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3), groups = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const key = place(data[i], data[i + 1], data[i + 2]), group = groups.get(key) ?? { count: 0, sum: [0, 0, 0] };
    group.count++;
    for (let k = 0; k < 3; k++) group.sum[k] += data[i + k];
    groups.set(key, group);
  }
  for (const group of groups.values()) group.colour = group.sum.map(v => v / group.count);
  // Median cut: keep splitting the box with the most to gain, until there are enough.
  const measure = members => {
    const spread = [0, 1, 2].map(k => { const all = members.map(m => m.colour[k]); return Math.max(...all) - Math.min(...all); });
    const longest = spread.indexOf(Math.max(...spread)), count = members.reduce((sum, m) => sum + m.count, 0);
    return { members, longest, count, gain: members.length > 1 ? spread[longest] * Math.sqrt(count) : 0 };
  };
  const boxes = [measure([...groups.values()])];
  while (boxes.length < most) {
    const widest = boxes.reduce((best, box) => (box.gain > best.gain ? box : best));
    if (!widest.gain) break;
    const { members, longest, count } = widest;
    members.sort((a, b) => a.colour[longest] - b.colour[longest]);
    let cut = 0, so = 0;
    while (cut < members.length - 1 && (!cut || so + members[cut].count / 2 < count / 2)) so += members[cut++].count;
    boxes.splice(boxes.indexOf(widest), 1, measure(members.slice(0, cut)), measure(members.slice(cut)));
  }
  let colours = boxes.map(({ members, count }) => [0, 1, 2].map(k => members.reduce((sum, m) => sum + m.sum[k], 0) / count));
  const nearest = (r, g, b) => {
    let best = 0, least = Infinity;
    for (let i = 0; i < colours.length; i++) {
      const c = colours[i], away = 2 * (r - c[0]) ** 2 + 4 * (g - c[1]) ** 2 + 3 * (b - c[2]) ** 2;  // eyes notice green most
      if (away < least) { least = away; best = i; }
    }
    return best;
  };
  for (let pass = 0; pass < 3; pass++) {  // nudge each colour to the middle of what uses it
    const sums = colours.map(() => [0, 0, 0, 0]);
    for (const { colour, sum, count } of groups.values()) {
      const to = sums[nearest(...colour)];
      for (let k = 0; k < 3; k++) to[k] += sum[k];
      to[3] += count;
    }
    colours = colours.map((c, i) => (sums[i][3] ? c.map((_, k) => sums[i][k] / sums[i][3]) : c));
  }
  colours = colours.map(c => c.map(Math.round)).sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
  list = Uint8Array.from(colours.flat());

  const known = new Int16Array(32768).fill(-1), out = new Uint8ClampedArray(data.length), clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v);
  let owed = new Float32Array((w + 2) * 3), owedBelow = new Float32Array((w + 2) * 3);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const from = i * 4, e = (x + 1) * 3;
      const r = clamp(data[from] + owed[e]), g = clamp(data[from + 1] + owed[e + 1]), b = clamp(data[from + 2] + owed[e + 2]), key = place(r, g, b);
      if (known[key] < 0) known[key] = nearest(...[r, g, b].map(v => (v & 248) + 4));
      const chosen = colours[index[i] = known[key]];
      for (let k = 0; k < 3; k++) {
        out[from + k] = chosen[k];
        if (!dots) continue;
        const miss = (k === 0 ? r : k === 1 ? g : b) - chosen[k];  // share what's left over with the pixels still to come
        owed[e + 3 + k] += miss * 7 / 16;
        owedBelow[e - 3 + k] += miss * 3 / 16;
        owedBelow[e + k] += miss * 5 / 16;
        owedBelow[e + 3 + k] += miss / 16;
      }
      out[from + 3] = 255;
    }
    [owed, owedBelow] = [owedBelow, owed.fill(0)];
  }
  return { list, index, picture: { w, h, data: out } };
}
