// Slow squeezing on another thread. Section 10 asks for { picture, levels: true }, and gets each level's size and time.
// Section 14 asks for { id, picture, most, dots, harder }, where `picture` can be left out if it hasn't changed.

import { chooseColours, countColours, useColours } from "./colours.js";
import { deflate, findCheapest } from "./deflate.js";
import { encode } from "./png.js";

const smallest = files => files.reduce((best, made) => (made.file.length < best.file.length ? made : best));
const everyGuess = picture => smallest([undefined, 0, 1, 2, 3, 4].map(way => encode(picture, { way, effort: 4096 })));
/** Go over the copies again and again, each time with better codes. */
function weighUp(picture, best, options, rounds = 3) {
  let last = best, least = Infinity, pieces;
  for (let i = 0; i < rounds; i++) {
    last = deflate(best.rows, { pieces: findCheapest(best.rows, last, 1024) });
    if (last.file.length < least) { least = last.file.length; pieces = last.pieces; }
  }
  // The rows are the same, so making the file again with these copies gives the same guesses.
  return smallest([best, encode(picture, { ...options, findPieces: () => pieces })]);
}
const wayOf = ({ ways }) => (ways.every(way => way === ways[0]) ? ways[0] : undefined);

let picture, latest = 0;

onmessage = async ({ data }) => {
  if (data.picture) picture = data.picture;
  if (data.levels) {
    let best;
    const levels = [
      () => encode(picture, { way: 1, effort: 1 }),
      () => encode(picture, { effort: 128 }),
      () => encode(picture, { effort: 4096 }),
      () => (best = everyGuess(picture)),
      () => weighUp(picture, best, { way: wayOf(best) }),
    ];
    // A browser runs code slowly until it has seen it a few times, so warm up first, or the quickest way looks slow.
    for (let i = 0; i < 3; i++) { levels[0](); levels[1](); }
    levels.forEach((make, level) => {
      const start = performance.now(), { file } = make();
      postMessage({ name: data.name, level, size: file.length, time: performance.now() - start });
    });
    return;
  }

  const { id, most, dots, harder } = data;
  latest = id;
  await new Promise(r => setTimeout(r));  // let any newer request in
  if (latest !== id) return;
  try {
    const whole = { ...picture };
    if (picture.channels === 4) {  // wipe what's under the clear pixels
      whole.data = picture.data.slice();
      for (let i = 0; i < whole.data.length; i += 4) if (!whole.data[i + 3]) whole.data[i] = whole.data[i + 1] = whole.data[i + 2] = 0;
    }
    let after = whole, options = {}, best;
    if (most && picture.channels !== 4) {
      const colours = useColours(whole, chooseColours(whole, most), dots);
      after = colours.picture;
      options = { colours };
      best = encode(whole, options);
    } else {
      best = harder ? everyGuess(whole) : encode(whole, { effort: 128 });
      options = { way: wayOf(best) };
      if (picture.channels !== 4 && countColours(whole) <= 256) {  // they'd all fit on a list, so see if that's smaller
        const colours = useColours(whole, chooseColours(whole, 256), false), listed = encode(whole, { colours });
        if (listed.file.length < best.file.length) { best = listed; options = { colours }; }
      }
    }
    if (harder) best = weighUp(whole, best, options, 2);
    let change = 0;
    for (let i = 0; i < whole.data.length; i++) change += Math.abs(whole.data[i] - after.data[i]);
    postMessage({ id, file: best.file, after: { w: whole.w, h: whole.h, data: after.data }, change: change / (whole.w * whole.h * 3) });
  } catch (e) {
    postMessage({ id, failed: e.message });
  }
};
