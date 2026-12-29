// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here.

import { initAbbrTips } from "./abbr-tips.js";
import { keepPlace } from "./address.js";
import { GUESSES, LEGEND } from "./guesses.js";
import { initHero } from "./hero.js";
import { ClearSection, CodesSection, ColoursSection, FileSection } from "./more-sections.js";
import { GuessSection, LosslessSection, RepeatsSection, RowsSection } from "./sections.js";

const row = { kind: "range", key: "row", label: "Row", min: 0, max: 359, format: v => `${v + 1}` };

const STEP = `<div class="step"><p class="saying"></p><p class="exact"></p></div>`, STEPS = `<div class="canvas-actions steps"></div>`;

const SECTIONS = {
  lossless: {
    type: LosslessSection,
    pictures: ["halfcat", "halflandscape"],
    layout: [
      { chart: "picture", label: "The picture after being saved again and again, with a small part marked" },
      { buttons: { png: "The PNG", jpeg: "The JPEG" }, key: "view" },
      { html: STEPS },
      { chart: "close", type: "two", names: ["PNG", "JPEG"], label: "The marked part, much larger, as a PNG and as a JPEG" },
      { controls: [] },
    ],
    readout: [["saves", "Times saved"], ["png", "PNG has changed"], ["jpeg", "JPEG has changed"]],
    state: { picture: "halfcat", view: "png", x: 0.4, y: 0.4 },
  },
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
        chart: "picture", label: "The picture so far, with the newest part marked, and where it was copied from",
        caption: "Orange is the newest part. Blue is what it copies.",
      },
      { html: STEPS + STEP },
      { buttons: { plain: "Don't guess", guess: "Guess first" }, key: "first" },
      { controls: [] },
    ],
    readout: [["all", "Numbers in all"], ["full", "Stored in full"], ["copied", "Copied"]],
    state: { picture: "little", first: "plain", step: -1 },
  },
  codes: {
    type: CodesSection,
    pictures: ["tatty", "list", "landscape"],
    layout: [
      { html: `<div class="control wide"><label for="phrase">Your words</label><input id="phrase" type="text" maxlength="24" autocomplete="off"></div>` },
      { chart: "tree", type: "graph", label: "A tree that joins the letters, rarest first. Common letters end up near the top" },
      { html: `${STEPS}${STEP}<div class="codes" role="group" aria-label="The code for each letter"></div>` },
      {
        chart: "lengths", type: "graph", label: "How many bits the code for each miss takes in a real PNG. Small misses have the shortest",
        caption: "In a real PNG: how many bits each miss takes.",
      },
      { controls: [] },
    ],
    readout: [["plain", "Words, 8 bits a letter"], ["short", "With short codes"], ["none", "A perfect guess"]],
    state: { picture: "tatty", phrase: "ROW ROW ROW YOUR BOAT", joined: Infinity },
  },
  file: {
    type: FileSection,
    pictures: ["little", "littleblend"],
    layout: [
      { html: `<div class="bytes" tabindex="0" role="group" aria-label="The bytes of the file"></div>${STEPS}${STEP}` },
      { controls: [] },
    ],
    readout: [["which", "Part"], ["file", "Whole file"], ["raw", "Plain"]],
    state: { picture: "little", part: 0 },
  },
  colours: {
    type: ColoursSection,
    pictures: ["tatty", "list", "landscape", "blend"],
    layout: [
      { chart: "picture", label: "The picture, with fewer colours" },
      { buttons: { plain: "Plain", dots: "Mix with dots" }, key: "dots" },
      { controls: [{
        kind: "range", key: "most", label: "Colours", min: 1, max: 8, toSlider: Math.log2, fromSlider: v => 2 ** v, format: v => `${v}`,
      }] },
      { chart: "list", type: "strip", label: "The list of colours" },
      { chart: "sizes", type: "three", label: "The size of the file in full colour, with a list, and with a list and dots" },
    ],
    readout: [["count", "Colours to start with"], ["used", "In the list"], ["change", "Average change"]],
    state: { picture: "list", most: 16, dots: "plain" },
  },
  clear: {
    type: ClearSection,
    pictures: ["tatty"],
    layout: [
      { chart: "picture", label: "Tatty's face in an oval, with something else showing around her" },
      { buttons: { cut: "Cut out", colours: "Hidden colours" }, key: "view" },
      { buttons: { soft: "Soft edge", hard: "Hard edge" }, key: "edge" },
      { controls: [
        { kind: "toggle", key: "wipe", label: "Wipe colours" },
        { kind: "select", key: "behind", label: "Behind her", options: [["checks", "Checks"], ["blue", "Blue"], ["white", "White"], ["black", "Black"]] },
      ] },
      { chart: "solid", type: "two", label: "Part of the edge, much larger", caption: "Part of the edge, much larger." },
    ],
    readout: [["clear", "Clear pixels"], ["hidden", "Colours still there"], ["size", "File"]],
    state: { picture: "tatty", view: "cut", edge: "soft", wipe: false, behind: "blue" },
  },
};

initHero(document.querySelector(".hero"));
for (const root of document.querySelectorAll(".demo")) {
  const config = SECTIONS[root.dataset.section];
  new config.type(root, config);
}
keepPlace();
initAbbrTips({ focusable: ".text abbr" });
