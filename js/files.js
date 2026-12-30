// PNG files of the page's pictures, made on another thread, so that scrolling never has to wait. Each is made once, and
// shared by every section that needs it.

import { encode } from "./png.js";

const jobs = new Map(), waiting = new Map();
let worker, count = 0;

/**
 * A promise of a file, as `encode` in png.js gives it. `name` must be different for every different picture. `keep` is
 * whether to remember it: most sections use the same few, but they're big.
 */
export function makeFile(name, picture, options = {}, keep = true) {
  const key = `${name} ${JSON.stringify(options)}`;
  if (jobs.has(key)) return jobs.get(key);
  const job = new Promise(resolve => {
    const makeHere = () => resolve(encode(picture, options));  // for browsers that can't do it on another thread
    if (worker === undefined) {
      worker = new Worker(new URL("./files-worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data: { id, made } }) => { waiting.get(id).resolve(made); waiting.delete(id); };
      worker.onerror = () => {
        worker = null;
        for (const { makeHere } of waiting.values()) makeHere();
        waiting.clear();
      };
    }
    if (!worker) return makeHere();
    waiting.set(++count, { resolve, makeHere });
    worker.postMessage({ id: count, picture, options });
  });
  if (keep) jobs.set(key, job);
  return job;
}
