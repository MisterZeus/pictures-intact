# Pictures, Intact

A scrollable, interactive web page that shows, in plain English, how PNG makes a picture smaller and still gives
every pixel back. Sibling to [Pictures, Squeezed](https://github.com/MisterZeus/pictures-squeezed) (JPEG),
[Quite OK Formats](https://github.com/MisterZeus/quite-ok-formats) and
[Sound, Intact](https://github.com/MisterZeus/sound-intact) (FLAC).

All 14 sections are built. See [PLAN.md](PLAN.md).

No build step. ES modules need HTTP, so to run it locally:

```sh
python3 -m http.server
# then open http://localhost:8000
```

## Code layout

| File | Role |
|---|---|
| `js/main.js` | What each section starts with, and its layout |
| `js/deflate.js` | DEFLATE: finding repeats, the quick way and the slow way, short codes, and undoing it all. No DOM, no dependencies |
| `js/png.js` | PNG: the five guesses, making files, and opening them |
| `js/files.js`, `js/files-worker.js` | Making the page's PNG files on another thread, and sharing them |
| `js/colours.js`, `js/colours-worker.js` | Cutting a picture down to a list of colours, on another thread |
| `js/jpeg.js` | JPEG, for section 1. From Pictures, Squeezed |
| `js/sections.js` | Sections 1 to 4 |
| `js/more-sections.js` | Sections 5 to 8 |
| `js/last-sections.js`, `js/squeeze-worker.js` | Sections 9 to 14, and slow squeezing on another thread |
| `js/guesses.js` | What the page calls the five guesses |
| `js/picture-demo.js` | Shared by all sections: loading, layout, taps |
| `js/pictures.js` | The pictures: drawn in code, or opened from `photos/` |
| `js/qoi.js` | Opens the photos. From Quite OK Formats |
| `js/charts.js` | Drawing helpers |
| `js/hero.js` | The landscape in the header |
| `js/demo.js`, `js/controls.js`, `js/address.js`, `js/abbr-tips.js`, `js/csp-report.js` | Shared with the sibling projects |

## Checks

```sh
pip install playwright pillow   # once; it uses the Chrome you already have
python3 tests/check.py          # all of them
python3 tests/check.py jump     # only checks with "jump" in their name
```

It only tries Chrome. Test on a real phone too.

## Licence

[Mozilla Public License 2.0](LICENSE). The cat is Tatty, and the photo of her is this project's own.
