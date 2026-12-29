// The header: a small landscape arrives row by row, as it does when a program opens a PNG. The newest rows are still
// the misses that the file stores, and the ones above have been put right. It plays once, in about three seconds;
// Replay runs it again. Readers who ask for reduced motion get the finished picture.

import { bitmap, prepare } from "./charts.js";
import { landscape } from "./pictures.js";
import { guessRows } from "./png.js";
import { missesImage } from "./sections.js";

const EACH = 22, BAND = 14;  // milliseconds for each row, and how many rows are still misses

export function initHero(hero) {
  const canvas = hero.querySelector(".hero-picture");  // in the page already, so that nothing moves when this arrives
  const button = document.createElement("button");
  button.type = "button";
  button.className = "hero-pause";
  button.textContent = "Replay";
  button.setAttribute("aria-label", "Replay the title animation");
  hero.append(button);
  const still = matchMedia("(prefers-reduced-motion: reduce)"), picture = landscape(160, 120);
  const misses = missesImage(picture, guessRows(picture).rows), whole = bitmap(picture);
  let start = 0, frame = 0, row = 0;

  function draw() {
    const [ctx, w, h] = prepare(canvas), { w: cols, h: rows } = picture, tall = h / rows;
    const right = Math.max(0, row - BAND), arrived = Math.min(rows, row);
    ctx.imageSmoothingEnabled = false;
    if (right) ctx.drawImage(whole, 0, 0, cols, right, 0, 0, w, right * tall);
    if (arrived > right) ctx.drawImage(misses, 0, right, cols, arrived - right, 0, right * tall, w, (arrived - right) * tall);
  }
  function tick(now) {
    const last = picture.h + BAND;
    row = still.matches ? last : Math.min(last, Math.max(0, Math.floor((now - start) / EACH)));
    draw();
    frame = row < last ? requestAnimationFrame(tick) : 0;
  }
  function run() {
    cancelAnimationFrame(frame);
    button.hidden = still.matches;
    start = performance.now();
    tick(start);
  }
  button.addEventListener("click", run);
  run();
  new ResizeObserver(draw).observe(canvas);
  still.addEventListener("change", run);
}
