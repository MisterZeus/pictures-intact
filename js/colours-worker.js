// Cuts a picture down to a list of colours on another thread, for section 7, so that its slider never has to wait.
// It's sent { id, most, dots }, with the picture too when that changes. It answers in small parts, the most wanted first. A newer request stops an older one.

import { countColours, fewerColours } from "./colours.js";
import { encode } from "./png.js";

let latest = 0, picture, count, full;

onmessage = async ({ data: { id, newPicture, most, dots } }) => {
  latest = id;
  /** Let any newer request in, and say whether there was one. */
  const overtaken = async () => {
    await new Promise(r => setTimeout(r));
    return latest !== id;
  };
  if (newPicture) {
    picture = newPicture;
    count = countColours(picture);
    full = undefined;
  }
  postMessage({ id, count, full });
  const versions = [];
  for (const withDots of [dots, !dots]) {
    if (await overtaken()) return;
    const made = versions[+withDots] = fewerColours(picture, most, withDots), before = picture.data, after = made.picture.data;
    let change = 0;
    for (let i = 0; i < before.length; i++) change += Math.abs(before[i] - after[i]);
    postMessage({ id, version: +withDots, list: made.list, picture: made.picture, change: change / (before.length * 0.75) });
  }
  for (const withDots of [dots, !dots]) {
    if (await overtaken()) return;
    postMessage({ id, version: +withDots, size: encode(picture, { colours: versions[+withDots] }).file.length });
  }
  if (full || await overtaken()) return;
  full = encode(picture).file.length;
  postMessage({ id, full });
};
