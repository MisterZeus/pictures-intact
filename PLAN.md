# Pictures, Intact: Project Plan

> Status: prototype of sections 2 to 4, 2026-12-29.

## 1. Decisions

| Question | Decision |
|---|---|
| Name | Pictures, Intact |
| Main idea | PNG guesses each pixel from its neighbours, then looks for repeats in the misses. DEFLATE is the star, as no sibling page takes it apart |
| Encoder | Our own, in JavaScript, DEFLATE included. A browser's own doesn't say what it chose |
| Against QOI | A link to Quite OK Formats, which has a section on it |
| Accent colour | Rust. The siblings already have red, teal, raspberry, amber, violet, blue and green |
| Section 4 | Shows pixels and plain sentences, not a list of bytes, which was clunky. New numbers in a row count as one step |
| Licence | Mozilla Public License 2.0 |

## 2. Sections

1. **Nothing lost.** Save a picture 100 times, and it stays the same.
2. **Guess the pixel.** The five guesses, and the miss.
3. **A guess for every row.** And why the smallest misses don't always make the smallest file.
4. **Seen this before.** Repeats, copied from further back.
5. **Short codes for common things.** Huffman codes.
6. **The file, step by step.** Every byte, from the clever first eight.
7. **Fewer colours.** Lists of colours, and why dithering makes files bigger.
8. **See-through.** And the colours still hidden under clear pixels.
9. **Blurry first.** Interlacing, and what it costs. First to go if the page is too long.
10. **Trying harder.** The same picture, a smaller file, more time.
11. **Damage.** One flipped bit, and how checksums notice.
12. **What a PNG can give away.** Hidden text, and “cropped” screenshots that kept the rest.
13. **PNG or JPEG?** A photo against a screenshot.
14. **Try your own picture.**

## 3. Technical notes

- **Checked** against zlib and Pillow, which open every file and get every pixel back.
- **Sizes**, 480 by 360, full colour, no guess and then the best for each row: Tatty 502 and 396 kB, the smooth blend 62 and 1.5 kB,
  the shopping list 12.0 and 14.8 kB, the drawn landscape 5.4 and 5.8 kB.
- **Repeats** are found with hash chains, trying up to 1,024 earlier places, and looking one byte ahead for something better.
  Code lengths come from package-merge. There's a new block, with new codes, every 16,384 pieces.

## 4. Pictures

Tatty the cat and the shopping list come from Pictures, Squeezed. The rest are drawn in code, or shrunk from those.

## 5. Milestones

| # | Milestone | State |
|---|---|---|
| 1 | The encoder, and sections 2 to 4 | Built. To be tried in Firefox on a phone |
| 2 | Section 1, and 5 to 8 | |
| 3 | Sections 9 to 14 | |
| 4 | Full review, link-preview image, `llms.txt`, and an entry on greeky.org | |
