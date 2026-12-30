# Pictures, Intact: Project Plan

> Status: all 14 sections built, 2026-12-30.

## 1. Decisions

| Question | Decision |
|---|---|
| Name | Pictures, Intact |
| Main idea | PNG guesses each pixel from its neighbours, then looks for repeats in the misses. DEFLATE is the star, as no sibling page takes it apart |
| Encoder | Our own, in JavaScript, DEFLATE included. A browser's own doesn't say what it chose |
| Against QOI | A link to Quite OK Formats, which has a section on it |
| Accent colour | Rust. The siblings already have red, teal, raspberry, amber, violet, blue and green |
| Section 4 | Shows pixels and plain sentences, not a list of bytes, which was clunky. New numbers in a row count as one step |
| Example words | ROW ROW ROW YOUR BOAT, in capitals and without commas, in sections 4 and 5 |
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
9. **Blurry first.** Interlacing, and what it costs. Kept, 2026-12-30.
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

- **Saving 100 times** (section 1) moves the picture 1 to 15 pixels before each save, as Pictures, Squeezed does. The pictures are 240 by 180, to be quick.
- **Lists of colours** are chosen one at a time, by which helps most in Oklab, then settled as in k-means. A colour's say grows with the square
  root of its pixels. Median cut came first, but with 4 colours it turned the shopping list's red, green and black into one brown. Dots are Floyd-Steinberg. A list of 256 makes the smooth blend
  bigger than full colour does.
- **The *Colours* slider** lagged on a phone, so its work is done on another thread, and a newer move stops
  an older one. Every size is kept once worked out, and the slider's other stops are worked out ahead.
- **Cut-outs** (section 8): leaving the hidden colours in takes 438 kB, and wiping them 190 kB.

- **Trying harder** (section 10) ends with the cheapest way through all the copies, as Zopfli does, three times over. Runs of one number are also
  looked up by their length and what follows, without which it did worse than the usual way. The drawn landscape goes from 6.6 to 4.2 kB.
- **Times** (section 10) are all in seconds, to three decimal places, so that they can be compared without knowing about units. Once all five are done,
  each gets a bar for its time under the one for its size, against the longest time.
- **Damage** (section 11) is one flipped bit in the squeezed numbers. Our own `inflate` carries on until something makes no sense. How much
  is spoiled is luck: 2% of Tatty at the middle of the range, and up to 98%.
- **The cropped picture** (section 12) is really recovered, by trying each bit after the end as the start of a block. It takes about 40 ms.
- **The reader's own** (section 14) is limited to 3 million pixels, and squeezed on another thread. Only the picture is written, and hidden colours
  are wiped. With 256 colours or fewer, a list that loses nothing is tried too.

- **Files are made once**, on another thread (`js/files.js`), and shared. Before, six sections each made Tatty's file as they came near, and
  froze a slow phone for 1 to 2 seconds each time.
- **Damaged files** (section 14) are found by checking every part's checksum. Sides over 16,000 pixels are refused, as browsers can't draw them.
- **The link-preview image** is made by `tools/og-image.html`.

## 4. Pictures

Tatty the cat and the shopping list come from Pictures, Squeezed. The rest are drawn in code, or shrunk from those.

## 5. Milestones

| # | Milestone | State |
|---|---|---|
| 1 | The encoder, and sections 2 to 4 | Published. Section 4 reworked after a try on a phone |
| 2 | Section 1, and 5 to 8 | Published, and tried in Firefox on a phone |
| 3 | Sections 9 to 14 | Published. To be tried in Firefox on a phone |
| 4 | Full review, link-preview image and `llms.txt` | Done, 2026-12-30 |
| 5 | Links from the sibling pages, and an entry on greeky.org | Done, 2026-12-30 |
