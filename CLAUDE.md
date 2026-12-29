# CLAUDE.md

Pictures, Intact is a scrollable, interactive page that explains PNG. Read [PLAN.md](PLAN.md) for the sections,
decisions and milestones, and record new decisions there. [README.md](README.md) has the code map.

- No build step. Serve the folder (`python3 -m http.server`); ES modules don't load from `file://`.
- Style, controls and conventions follow MisterZeus/pictures-squeezed. Keep `abbr-tips.js`, `address.js`, `csp-report.js`, `controls.js`, `demo.js`, `qoi.js` and `jpeg.js` in step with it.
- Never read a picture back from a canvas: some browsers alter it. Photos are QOI files.
- Every number comes from `js/png.js` and `js/deflate.js`, which make real files. If a demo simplifies something, the text must say so.
- Main text in plain English; real terms and links go in "The technical bit". British spelling, short sentences.
- Say "guess", "miss" and "copy" in the main text, not filter, residual and match.
- Whenever "Your pictures stay on this device." appears, follow it with "They're never uploaded or kept."
- Code is for people to read: names say what a thing is or does, and lines stay under 160 characters.
- Don't split code up for no reason: fold functions used only once into where they're called.
- The page has a strict Content-Security-Policy: no inline styles or scripts in HTML.
- Anything that moves needs a way to stop it. The header stays still under `prefers-reduced-motion`.
- A new module needs a `modulepreload` line in `index.html`.
- Run `python3 tests/check.py` before pushing. Add a check with each new feature, and for each claim in the text that depends on numbers.
