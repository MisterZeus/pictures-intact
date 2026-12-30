// Cuts a picture down to a list of colours on another thread, for section 7, so that its slider never has to wait.
// It's sent { name, most, dots }, with the picture too when that changes. It answers in small parts, the most wanted
// first, then works ahead through the slider's other stops. Nothing is worked out twice while a picture is chosen,
// and sizes are never worked out twice at all.

import { chooseColours, countColours, useColours } from "./colours.js";
import { encode } from "./png.js";

const STOPS = [2, 4, 8, 16, 32, 64, 128, 256];
const sizes = new Map();  // by picture, colours and dots
let latest = 0, picture, chosen, lists;

onmessage = async ({ data: { name, newPicture, most, dots } }) => {
  const mine = ++latest;
  /** Let any newer request in, and say whether there was one. */
  const overtaken = async () => {
    await new Promise(r => setTimeout(r));
    return latest !== mine;
  };
  if (newPicture) {
    picture = newPicture;
    chosen = new Map();
    lists = new Map();
    postMessage({ name, count: countColours(picture) });
  }
  for (const stop of [most, ...STOPS.filter(stop => stop !== most)]) {
    for (const withDots of [dots, !dots]) {
      const key = `${stop} ${withDots}`;
      if (lists.has(key)) continue;
      if (await overtaken()) return;
      if (!chosen.has(stop)) {
        chosen.set(stop, chooseColours(picture, stop));
        if (await overtaken()) return;
      }
      const made = useColours(picture, chosen.get(stop), withDots), before = picture.data, after = made.picture.data;
      let change = 0;
      for (let i = 0; i < before.length; i++) change += Math.abs(before[i] - after[i]);
      lists.set(key, { list: made.list, index: made.index });
      postMessage({ name, most: stop, dots: withDots, list: made.list, picture: made.picture, change: change / (before.length * 0.75) });
    }
    for (const withDots of [dots, !dots]) {
      const key = `${name} ${stop} ${withDots}`;
      if (sizes.has(key)) continue;
      if (await overtaken()) return;
      sizes.set(key, encode(picture, { colours: lists.get(`${stop} ${withDots}`) }).file.length);
      postMessage({ name, most: stop, dots: withDots, size: sizes.get(key) });
    }
    if (sizes.has(name)) continue;
    if (await overtaken()) return;
    sizes.set(name, encode(picture).file.length);
    postMessage({ name, full: sizes.get(name) });
  }
};
