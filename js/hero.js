// The header: a small landscape, first as nothing but the misses that a PNG stores, then put back exactly, row by
// row, as a program that opens the file does. It plays once, in about three seconds; Replay runs it again. Readers
// who ask for reduced motion get the finished picture.

import { bitmap, prepare } from "./charts.js";
import { landscape } from "./pictures.js";
import { guessRows } from "./png.js";
import { missesImage } from "./sections.js";

const WAIT = 700, EACH = 25;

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
    const [ctx, w, h] = prepare(canvas), done = Math.round(row / picture.h * h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(misses, 0, 0, w, h);
    ctx.beginPath();
    ctx.rect(0, 0, w, done);
    ctx.clip();
    ctx.drawImage(whole, 0, 0, w, h);
  }
  function tick(now) {
    row = still.matches ? picture.h : Math.min(picture.h, Math.max(0, Math.floor((now - start - WAIT) / EACH)));
    draw();
    frame = row < picture.h ? requestAnimationFrame(tick) : 0;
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
