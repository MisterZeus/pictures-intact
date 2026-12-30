// Cutting a picture down to a list of colours. PNG doesn't say how; this is one way. No DOM.

/** How many different colours a picture has. */
export const countColours = ({ data }) => new Set(new Uint32Array(data.buffer, data.byteOffset, data.length / 4)).size;

const LIGHT = Float64Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
/** A colour as we see it, in Oklab: how light, how red or green, and how yellow or blue. https://bottosson.github.io/posts/oklab/ */
function asSeen(red, green, blue) {
  const r = LIGHT[Math.round(red)], g = LIGHT[Math.round(green)], b = LIGHT[Math.round(blue)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** How different two colours look. The hue counts for more than the lightness, so that red writing doesn't turn grey. */
const away = (a, b) => (a[0] - b[0]) ** 2 + 3 * ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);

/** Which of some colours looks nearest. */
function nearest(seen, choices) {
  let best = 0, least = Infinity;
  for (let i = 0; i < choices.length; i++) {
    const far = away(seen, choices[i]);
    if (far < least) { least = far; best = i; }
  }
  return best;
}

/** Choose at most this many colours for a picture. Gives a flat list of red, green and blue. */
export function chooseColours({ w, h, data }, most) {
  const pixels = new Uint32Array(data.buffer, data.byteOffset, w * h), found = new Set();
  for (let i = 0; i < pixels.length && found.size <= most; i++) found.add(pixels[i]);
  if (found.size <= most) return Uint8Array.from([...found].flatMap(v => [v & 255, (v >> 8) & 255, (v >> 16) & 255]));

  // Gather similar colours together: 32 shades each of red, green and blue.
  const gathered = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3), group = gathered.get(key) ?? { count: 0, sum: [0, 0, 0] };
    group.count++;
    for (let k = 0; k < 3; k++) group.sum[k] += data[i + k];
    gathered.set(key, group);
  }
  // Going by the number of pixels alone, a little bright red writing would lose out to lots of nearly white paper.
  // So a colour's say in the choice only grows with the square root of how much it's used.
  const groups = [...gathered.values()].map(({ count, sum }) => {
    const colour = sum.map(v => v / count);
    return { colour, seen: asSeen(...colour), say: Math.sqrt(count), count };
  });

  // Start with the commonest colour. Then keep adding whichever helps the most.
  const chosen = [groups.reduce((best, group) => (group.count > best.count ? group : best)).seen];
  let miss = groups.map(({ seen }) => away(seen, chosen[0]));
  while (chosen.length < most) {
    const worst = [...groups.keys()].sort((a, b) => miss[b] * groups[b].say - miss[a] * groups[a].say).slice(0, most > 32 ? 10 : 48);
    const helps = worst.map(i => groups.reduce((sum, { seen, say }, j) => sum + Math.max(0, miss[j] - away(seen, groups[i].seen)) * say, 0));
    const best = Math.max(...helps);
    if (!best) break;
    const next = groups[worst[helps.indexOf(best)]].seen;
    chosen.push(next);
    miss = miss.map((v, j) => Math.min(v, away(groups[j].seen, next)));
  }
  // Settle each one into the middle of the colours that use it. What's stored leans towards the commonest of those,
  // so that white paper stays white.
  let colours;
  for (let pass = 0; pass < (most > 32 ? 3 : 12); pass++) {
    const sums = chosen.map(() => ({ seen: [0, 0, 0], say: 0, colour: [0, 0, 0], weight: 0 }));
    for (const { colour, seen, say, count } of groups) {
      const to = sums[nearest(seen, chosen)], weight = count ** 1.5;
      for (let k = 0; k < 3; k++) { to.seen[k] += seen[k] * say; to.colour[k] += colour[k] * weight; }
      to.say += say;
      to.weight += weight;
    }
    const used = sums.filter(({ say }) => say);
    chosen.splice(0, chosen.length, ...used.map(({ seen, say }) => seen.map(v => v / say)));
    colours = used.map(({ colour, weight }) => colour.map(v => Math.round(v / weight)));
  }
  colours.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
  return Uint8Array.from(colours.flat());
}

/**
 * Give each pixel the nearest colour on a list. `dots` mixes neighbouring pixels to hide the steps between colours.
 * Gives { list, index, picture }: the colours, each pixel's place in the list, and how it looks.
 */
export function useColours({ w, h, data }, list, dots) {
  const count = list.length / 3, colours = Array.from({ length: count }, (_, i) => [...list.subarray(i * 3, i * 3 + 3)]);
  const exact = new Map(colours.map(([r, g, b], i) => [(r << 16) | (g << 8) | b, i])), seen = colours.map(colour => asSeen(...colour));
  const index = new Uint8Array(w * h);
  const known = new Int16Array(1 << 18).fill(-1), out = new Uint8ClampedArray(data.length), clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v);
  let owed = new Float32Array((w + 2) * 3), owedBelow = new Float32Array((w + 2) * 3);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const from = i * 4, e = (x + 1) * 3;
      const r = clamp(data[from] + owed[e]), g = clamp(data[from + 1] + owed[e + 1]), b = clamp(data[from + 2] + owed[e + 2]);
      // Unless it's on the list, very similar colours share an answer. That's near enough, and much quicker.
      const same = exact.get((r << 16) | (g << 8) | b), key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
      if (same === undefined && known[key] < 0) known[key] = nearest(asSeen(r, g, b), seen);
      const colour = colours[index[i] = same ?? known[key]];
      for (let k = 0; k < 3; k++) {
        out[from + k] = colour[k];
        if (!dots) continue;
        const left = (k === 0 ? r : k === 1 ? g : b) - colour[k];  // share what's left over with the pixels still to come
        owed[e + 3 + k] += left * 7 / 16;
        owedBelow[e - 3 + k] += left * 3 / 16;
        owedBelow[e + k] += left * 5 / 16;
        owedBelow[e + 3 + k] += left / 16;
      }
      out[from + 3] = 255;
    }
    [owed, owedBelow] = [owedBelow, owed.fill(0)];
  }
  return { list, index, picture: { w, h, data: out } };
}
