// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here.

import { initAbbrTips } from "./abbr-tips.js";
import { keepPlace } from "./address.js";
import { GUESSES, LEGEND } from "./guesses.js";
import { initHero } from "./hero.js";
import { GuessSection, RepeatsSection, RowsSection } from "./sections.js";

const row = { kind: "range", key: "row", label: "Row", min: 0, max: 359, format: v => `${v + 1}` };

const SECTIONS = {
  guess: {
    type: GuessSection,
    pictures: ["tatty", "list", "landscape", "blend"],
    layout: [
      { chart: "picture", label: "The picture, or the misses, with one pixel marked" },
      { spots: true },
      { buttons: { picture: "The picture", misses: "All the misses" }, key: "view" },
      { buttons: Object.fromEntries(GUESSES.map((name, way) => [way, name])), key: "way" },
      {
        chart: "close", type: "two", names: ["Its neighbours", "Red, green, blue"],
        label: "The chosen pixel and its three neighbours, then the guess and how far it missed by",
      },
      { controls: [{ kind: "range", key: "col", label: "Across", min: 0, max: 479, format: v => `${v + 1}` }, { ...row, label: "Down" }] },
    ],
    readout: [["where", "Pixel"], ["average", "Average miss"]],
    state: { picture: "tatty", way: "2", view: "picture", col: 62, row: 141 },
  },
  rows: {
    type: RowsSection,
    pictures: ["tatty", "list", "landscape", "blend"],
    layout: [
      { chart: "picture", label: "The picture, with each row in the colour of its guess, and one row marked" },
      { html: LEGEND },
      { buttons: { guesses: "The guesses", misses: "The misses", picture: "The picture" }, key: "view" },
      { controls: [
        {
          kind: "select", key: "way", label: "Guess",
          options: [["best", "Best for each row"], ...GUESSES.map((name, way) => [`${way}`, `${name}, every row`])],
        },
        row,
      ] },
      {
        chart: "bars", type: "bars", label: "The size of the PNG file with each choice of guess",
        caption: "The size of the finished PNG. Tap one to use it.",
      },
    ],
    readout: [["raw", "Plain"], ["png", "As a PNG"], ["row", "Marked row"]],
    state: { picture: "tatty", way: "best", view: "guesses", row: 200 },
  },
  repeats: {
    type: RepeatsSection,
    pictures: ["little", "littleblend", "littlecat"],
    layout: [
      {
        chart: "picture", label: "The numbers being stored, as a picture, with the newest piece marked, and where it was copied from",
        caption: "Orange is this piece. Blue is where it's copied from.",
      },
      { buttons: { plain: "Don't guess", guess: "Guess first" }, key: "first" },
      { controls: [] },
      { html: `<div class="canvas-actions steps"></div>
        <div class="pieces" tabindex="0" role="group" aria-label="The pieces of the file"></div>
        <table class="meanings"><tbody><tr><th scope="row"></th><td></td></tr><tr><th scope="row"></th><td></td></tr></tbody></table>` },
    ],
    readout: [["piece", "This piece"], ["bytes", "Bytes before"], ["pieces", "Pieces after"], ["copied", "Copied"]],
    state: { picture: "little", first: "plain", piece: -1 },
  },
};

initHero(document.querySelector(".hero"));
for (const root of document.querySelectorAll(".demo")) {
  const config = SECTIONS[root.dataset.section];
  new config.type(root, config);
}
keepPlace();
initAbbrTips({ focusable: ".text abbr" });
