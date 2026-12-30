#!/usr/bin/env python3
"""Checks the page in a real browser. See README.md for how to run it.

    python3 tests/check.py             every check
    python3 tests/check.py links fits  only checks with these words in their name

Any error in the console fails the check that caused it. Other sites are
blocked, so running this never adds to the visitor count.
"""

import functools
import http.server
import io
import re
import struct
import sys
import threading
import traceback
import zlib
from pathlib import Path

from PIL import Image
from PIL.PngImagePlugin import PngInfo
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SECTIONS = ("lossless", "guess", "rows", "repeats", "codes", "file", "colours", "clear", "blurry", "harder", "damage", "givenaway", "which", "own")
CHECKS = []


def check(f):
    CHECKS.append(f)
    return f


class Browser:
    def __init__(self, chrome, base):
        self.chrome, self.base, self.errors, self.contexts = chrome, base, [], []

    def open(self, where="", width=390, height=800, **options):
        context = self.chrome.new_context(viewport={"width": width, "height": height}, device_scale_factor=2, **options)
        context.route(lambda url: not url.startswith((self.base, "data:", "blob:")), lambda route: route.abort())
        self.contexts.append(context)
        page = context.new_page()
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        page.on("console", self.heard)
        page.goto(self.base + where, wait_until="domcontentloaded")
        page.wait_for_timeout(500)
        return page

    def heard(self, message):
        address = message.location.get("url", "")
        ours = not address.startswith("http") or address.startswith(self.base)
        if message.type in ("error", "warning") and ours:
            self.errors.append(message.text)


# --- helpers -------------------------------------------------------------------

def visit(page, section):
    page.eval_on_selector(f"#{section} .stage", "e => e.scrollIntoView()")
    page.wait_for_function("s => [...document.querySelectorAll(`#${s} dd`)].every(e => e.textContent && e.textContent !== '…')", arg=section, timeout=15000)
    if section == "rows":
        page.wait_for_timeout(1500)  # the rest of the files
    page.wait_for_timeout(150)


def settle(page, section):
    """Wait for work on other threads: nothing in the readout is still being worked out."""
    page.wait_for_function("s => ![...document.querySelectorAll(`#${s} dd`)].some(e => e.textContent === '…')", arg=section, timeout=30000)
    page.wait_for_timeout(100)


def out(page, section, name):
    return page.text_content(f"#{section} [data-out={name}]")


def press(page, section, name):
    page.click(f"#{section} button:text-is(\"{name}\")")
    page.wait_for_timeout(200)


def look(page, section):
    return page.evaluate("s => [...document.querySelectorAll(`#${s} canvas, #${s} .saying`)].map(c => c.toDataURL?.() ?? c.textContent).join()", section)


# --- the encoder -----------------------------------------------------------------

@check
def other_programs_agree(b):
    """zlib and Pillow must open every file, and get back exactly what went in."""
    page = b.open()
    got = page.evaluate("""async () => {
      const [P, Q] = await Promise.all([import('./js/png.js'), import('./js/pictures.js')]), out = [];
      for (const name in Q.PICTURES) {
        const picture = await Q.getPicture(name);
        for (const way of [undefined, 0, 1, 2, 3, 4]) out.push([name, [...P.encode(picture, { way }).file], way ? null : [...picture.data]]);
      }
      return out;
    }""")
    want = None
    for name, file, pixels in got:
        want = bytes(pixels) if pixels else want
        assert Image.open(io.BytesIO(bytes(file))).convert("RGBA").tobytes() == want, name


@check
def awkward_bytes(b):
    """Empty, tiny, random and very repetitive data, and data long enough for several blocks."""
    got = b.open().evaluate("""async () => {
      const { deflate } = await import('./js/deflate.js'), out = [];
      let seed = 7;
      const next = most => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % most; };
      for (const size of [0, 1, 2, 3, 4, 258, 259, 300, 5000, 70000]) for (const most of [1, 2, 5, 40, 256]) {
        const bytes = Uint8Array.from({ length: size }, () => next(most));
        out.push([[...bytes], [...deflate(bytes).file]]);
      }
      return out;
    }""")
    for before, file in got:
        assert zlib.decompress(bytes(file)) == bytes(before), len(before)


@check
def text_matches_the_numbers(b):
    page = b.open(bypass_csp=True)
    size = page.evaluate("""async () => {
      const [P, Q] = await Promise.all([import('./js/png.js'), import('./js/pictures.js')]), out = {};
      for (const name in Q.PICTURES) {
        const picture = await Q.getPicture(name);
        out[name] = [undefined, 0, 1, 2, 3, 4].map(way => { const made = P.encode(picture, { way }); const { pieces } = made;
          return [made.file.length, pieces.filter((_, i) => i % 3 === 2 && !pieces[i]).length, made.rows.length]; });
      }
      return out;
    }""")
    kb = lambda name, i: size[name][i][0] / 1000
    text = re.sub(r"<[^>]+>", "", (ROOT / "index.html").read_text())
    for claim in (f"from {kb('tatty', 1):.0f} kB with no guessing to {kb('tatty', 0):.0f} kB", f"between {kb('blend', 1):.0f} kB and {kb('blend', 0):.1f} kB",
                  f"Out of {size['little'][1][2]:,} numbers, only {size['little'][1][1]} have"):
        assert claim in text, claim
    more = page.evaluate("""async () => {
      const [P, Q, C] = await Promise.all([import('./js/png.js'), import('./js/pictures.js'), import('./js/colours.js')]), out = {};
      for (const name of ['tatty', 'list', 'landscape', 'blend']) {
        const picture = await Q.getPicture(name);
        out[name] = { count: C.countColours(picture) };
        for (const most of [16, 256]) out[name][most] = [false, true].map(dots => P.encode(picture, { colours: C.useColours(picture, C.chooseColours(picture, most), dots) }).file.length);
      }
      return out;
    }""")
    for claim in (f"shrinks from {kb('list', 0):.1f} kB to {more['list']['16'][0] / 1000:.1f} kB", f"Tatty has {more['tatty']['count']:,}",
                  f"it's {more['blend']['16'][1] / 1000:.0f} kB instead of {more['blend']['16'][0] / 1000:.1f} kB", f"only {more['landscape']['count']} colours"):
        assert claim in text, claim
    assert more["blend"]["256"][0] > size["blend"][0][0], "a list of 256 should make the blend bigger"
    assert min(range(6), key=lambda i: size["list"][i][0]) == 1, "no guess should be smallest for the list"


@check
def every_miss_adds_back(b):
    """What the close-up shows: the guess plus the miss is the pixel, for each guess."""
    page = b.open()
    wrong = page.evaluate("""async () => {
      const [P, Q] = await Promise.all([import('./js/png.js'), import('./js/pictures.js')]);
      const { w, h, data } = await Q.getPicture('tatty');
      let wrong = 0;
      for (const way of [0, 1, 2, 3, 4]) {
        const { rows } = P.guessRows({ w, h, data }, way);
        for (let i = 0; i < w * h * 3; i += 97) {
          const y = Math.floor(i / 3 / w), x = Math.floor(i / 3) % w, k = i % 3, at = (u, v) => (u < 0 || v < 0 ? 0 : data[(v * w + u) * 4 + k]);
          if (((P.guess(way, at(x - 1, y), at(x, y - 1), at(x - 1, y - 1)) + rows[y * (w * 3 + 1) + 1 + x * 3 + k]) & 255) !== at(x, y)) wrong++;
        }
      }
      return wrong;
    }""")
    assert wrong == 0, wrong


@check
def lists_and_see_through_files(b):
    """Pillow must get back the pixels that the page shows, for lists of every size and for four numbers a pixel."""
    got = b.open().evaluate("""async () => {
      const [P, Q, C] = await Promise.all([import('./js/png.js'), import('./js/pictures.js'), import('./js/colours.js')]), out = [];
      for (const name of ['list', 'halfcat', 'littlecat']) {
        const picture = await Q.getPicture(name);
        for (const most of [2, 4, 16, 64, 256]) for (const dots of [false, true]) {
          const colours = C.useColours(picture, C.chooseColours(picture, most), dots);
          out.push([`${name} ${most}`, [...P.encode(picture, { colours }).file], [...colours.picture.data], most]);
        }
        const clear = { ...picture, channels: 4, data: picture.data.map((v, i) => (i & 3) === 3 ? i / 4 & 255 : v) };
        out.push([`${name} clear`, [...P.encode(clear).file], [...clear.data], 0]);
      }
      return out;
    }""")
    for name, file, pixels, most in got:
        image = Image.open(io.BytesIO(bytes(file)))
        assert image.convert("RGBA").tobytes() == bytes(pixels), name
        assert not most or len(image.getpalette()) // 3 <= most, name


# --- the page --------------------------------------------------------------------

@check
def everything_does_something(b):
    page = b.open()
    for s in SECTIONS:
        visit(page, s)
        buttons = page.locator(f"#{s} .versions button, #{s} .spots button, #{s} .steps button")
        for n in range(buttons.count()):
            press(page, s, "Reset")
            if buttons.nth(n).text_content() in ("Sofa", "Play", "Save 100 times", "Save once", "The JPEG", "Try them all", "Choose a picture", "Download .png", "Eye") or buttons.nth(n).get_attribute("aria-pressed") == "true" or buttons.nth(n).is_disabled():
                continue
            settle(page, s)
            before = look(page, s)
            buttons.nth(n).click()
            page.wait_for_timeout(200)
            settle(page, s)
            assert look(page, s) != before, (s, buttons.nth(n).text_content())
        for i in range(page.locator(f"#{s} input[type=range]").count()):
            press(page, s, "Reset")
            before = look(page, s)
            page.locator(f"#{s} input[type=range]").nth(i).press("ArrowLeft")
            page.wait_for_timeout(200)
            assert look(page, s) != before, (s, "slider", i)
        for name in page.eval_on_selector_all(f"#{s} select option", "l => l.map(o => o.value)"):
            page.locator(f"#{s} select").first.select_option(name) if name in page.eval_on_selector(f"#{s} select", "e => [...e.options].map(o => o.value)") else None
            page.wait_for_timeout(200)


@check
def stepping(b):
    page = b.open()
    visit(page, "repeats")
    saying = lambda: page.text_content("#repeats .saying")
    first = saying()
    assert first.startswith("Copy") and first.endswith("from the row above."), first
    press(page, "repeats", "Next")
    assert saying() != first
    press(page, "repeats", "Back")
    assert saying() == first
    page.click("#repeats canvas", position={"x": 20, "y": 3})
    page.wait_for_timeout(200)
    assert saying() == "Repeat the last pixel 39 times.", saying()
    press(page, "repeats", "Back")
    assert saying().startswith("New") and page.is_disabled("#repeats button:text-is('Back')"), saying()
    press(page, "repeats", "Play")
    page.wait_for_timeout(1000)
    press(page, "repeats", "Stop")
    stopped = look(page, "repeats")
    page.wait_for_timeout(500)
    assert look(page, "repeats") == stopped
    for picture in ("little", "littleblend", "littlecat"):
        page.select_option("#repeats select", picture)
        press(page, "repeats", "Play")
        page.wait_for_selector("#repeats button:text-is('Play')", timeout=15000)
        assert page.is_disabled("#repeats button:text-is('Next')"), picture


@check
def saving_as_the_text_says(b):
    page = b.open()
    visit(page, "lossless")
    press(page, "lossless", "Save once")
    page.wait_for_timeout(500)
    assert out(page, "lossless", "saves") == "1"
    page.click("#lossless button:text-is('Save 100 times')")
    page.wait_for_function("() => document.querySelector('#lossless [data-out=saves]').textContent === '100'", timeout=60000)
    assert out(page, "lossless", "png") == "None at all" and float(out(page, "lossless", "jpeg").split()[0]) > 20, out(page, "lossless", "jpeg")
    page.click("#lossless button:text-is('Save 100 times')")
    page.wait_for_timeout(500)
    page.click("#lossless button:text-is('Stop')")
    page.wait_for_timeout(200)
    at = out(page, "lossless", "saves")
    page.wait_for_timeout(300)
    assert 0 < int(at) < 100 and out(page, "lossless", "saves") == at


@check
def codes_are_right(b):
    """The same total as Huffman's method worked out here, no code starting another, and odd words don't break it."""
    page = b.open()
    visit(page, "codes")
    text = re.sub(r"<[^>]+>", "", (ROOT / "index.html").read_text())
    for words in ("ROW ROW ROW YOUR BOAT", "BANANA", "a", "", "<b>&amp;</b>", "abcdefghijklmnopqrstuvwx", "aaaaaaaaaaaabbbbbbcccdde", "\U0001F431\U0001F431 cat"):
        page.fill("#phrase", words)
        page.wait_for_timeout(150)
        counts = sorted(words.count(c) for c in set(words))
        total = 0
        while len(counts) > 1:
            total += counts[0] + counts[1]
            counts = sorted(counts[2:] + [counts[0] + counts[1]])
        if total:
            assert out(page, "codes", "short") == f"{total} bits", (words, total)
            codes = page.eval_on_selector_all("#codes .codes span", "l => l.map(e => e.lastChild.textContent.trim())")
            assert not any(a != c and c.startswith(a) for a in codes for c in codes), codes
        if words.startswith("ROW"):
            assert f"takes {total} bits instead of {len(words) * 8}" in text, (total, len(words) * 8)
    page.click("#codes button:text-is('Reset')")
    page.click("#codes button:text-is('Play')")
    page.wait_for_selector("#codes button:text-is('Play')", timeout=15000)
    assert page.text_content("#codes .saying").startswith("Done")


@check
def colours_slider_keeps_up(b):
    """On a slow phone, moving the slider must never hold the page up, and what's left at the end must be right."""
    page = b.open()
    visit(page, "colours")
    page.select_option("#colours select", "tatty")
    page.wait_for_timeout(1500)
    page.context.new_cdp_session(page).send("Emulation.setCPUThrottlingRate", {"rate": 4})
    longest = page.evaluate("""async () => {
      const slider = document.querySelector('#colours input[type=range]');
      let longest = 0;
      for (const v of [1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 5, 6]) {
        const start = performance.now();
        slider.value = v;
        slider.dispatchEvent(new Event('input'));
        await new Promise(r => requestAnimationFrame(() => setTimeout(r)));
        longest = Math.max(longest, performance.now() - start);
      }
      return longest;
    }""")
    assert longest < 300, longest  # it was 722 when it felt slow on a real phone, and a busy computer adds some
    page.wait_for_timeout(4000)
    assert out(page, "colours", "used") == "64" and out(page, "colours", "count") == "130,052", out(page, "colours", "used")
    print("      slider's longest wait:", round(longest), "ms")
    page.wait_for_timeout(16000)  # the other stops, worked out ahead
    for v in range(1, 9):
        page.evaluate("v => { const e = document.querySelector('#colours input[type=range]'); e.value = v; e.dispatchEvent(new Event('input')); }", v)
        page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
        assert out(page, "colours", "used") == str(2 ** v) and out(page, "colours", "change") != "…", v
    before = look(page, "colours")
    page.select_option("#colours select", "list")
    page.wait_for_timeout(1500)
    page.select_option("#colours select", "tatty")
    page.wait_for_timeout(1500)
    assert look(page, "colours") == before, "coming back to a picture should look the same"


@check
def striking_colours_survive(b):
    """With four colours, the shopping list must keep its white paper, blue bar, red writing and green writing."""
    page = b.open()
    white, blue, red, green = page.evaluate("""async () => {
      const [Q, C] = await Promise.all([import('./js/pictures.js'), import('./js/colours.js')]);
      const list = [...C.chooseColours(await Q.getPicture('list'), 4)], all = [0, 3, 6, 9].map(i => list.slice(i, i + 3));
      const most = f => all.reduce((best, c) => (f(c) > f(best) ? c : best));
      return [most(c => Math.min(...c)), most(([r, g, b]) => b - r), most(([r, g, b]) => r - g), most(([r, g, b]) => g - (r + b) / 2)];
    }""")
    assert min(white) >= 254 and blue[2] > blue[0] + 80 and red[0] > red[1] + 100 and green[1] > max(green[0], green[2]) + 15, (white, blue, red, green)


@check
def blurry_files_are_real(b):
    """Pillow must open them, and with everything arrived, the page must show the whole picture either way."""
    page = b.open()
    for name, w in (("tatty", 480), ("littlecat", 40)):
        file, pixels = page.evaluate("""async name => {
          const [P, Q] = await Promise.all([import('./js/png.js'), import('./js/pictures.js')]), picture = await Q.getPicture(name);
          return [[...P.encode(picture, { blurry: true }).file], [...picture.data]];
        }""", name)
        image = Image.open(io.BytesIO(bytes(file)))
        assert image.info["interlace"] == 1 and image.convert("RGBA").tobytes() == bytes(pixels)
    visit(page, "blurry")
    text = re.sub(r"<[^>]+>", "", (ROOT / "index.html").read_text())
    assert f"grows from {out(page, 'blurry', 'rows')} to {out(page, 'blurry', 'blurry')}" in text
    shown = []
    for order in ("Blurry first", "Rows in order"):
        press(page, "blurry", order)
        page.eval_on_selector("#blurry input[type=range]", "e => { e.value = 100; e.dispatchEvent(new Event('input')); }")
        page.wait_for_timeout(200)
        assert out(page, "blurry", "arrived") == "All of it"
        shown.append(page.eval_on_selector("#blurry canvas", "c => c.toDataURL()"))
    assert shown[0] == shown[1]
    page.select_option("#blurry select", "list")
    page.wait_for_timeout(500)
    assert f"shopping list from {out(page, 'blurry', 'rows')} to {out(page, 'blurry', 'blurry')}" in text


@check
def trying_harder(b):
    page = b.open()
    page.evaluate("""() => { const Real = Worker; self.sizes = []; self.Worker = class extends Real {
      constructor(...a) { super(...a); this.addEventListener('message', e => { if (e.data.level !== undefined) sizes.push(e.data.size); }); } }; }""")
    visit(page, "harder")
    press(page, "harder", "Try them all")
    page.wait_for_function("() => document.querySelector('#harder [data-out=saved]').textContent !== '–'", timeout=90000)
    sizes = page.evaluate("sizes")
    assert len(sizes) == 5 and sizes == sorted(sizes, reverse=True) and sizes[4] < sizes[1] * 0.75, sizes


@check
def slow_squeezing_is_exact(b):
    got = b.open().evaluate("""async () => {
      const [D, P, Q] = await Promise.all([import('./js/deflate.js'), import('./js/png.js'), import('./js/pictures.js')]), out = [];
      for (const name of ['littlecat', 'little', 'littleblend', 'halfcat']) {
        const { rows } = P.guessRows(await Q.getPicture(name));
        let last = D.deflate(rows);
        const first = last.file.length;
        for (let i = 0; i < 3; i++) last = D.deflate(rows, { pieces: D.findCheapest(rows, last) });
        const back = D.inflate(last.file, rows.length);
        out.push([[...rows], [...last.file], first, back.finished && back.bytes.every((v, i) => v === rows[i])]);
      }
      return out;
    }""")
    for rows, file, first, ours in got:
        assert zlib.decompress(bytes(file)) == bytes(rows) and len(file) <= first + 2 and ours, (len(file), first)


@check
def damage_as_the_text_says(b):
    """A flipped bit must always spoil something, the checksum must always notice, and nothing may break."""
    page = b.open()
    visit(page, "damage")
    first = out(page, "damage", "place")
    press(page, "damage", "Previous bit")
    assert out(page, "damage", "place").startswith("Bit 8 of") and first.startswith("Bit 1 of")
    press(page, "damage", "Next bit")
    assert out(page, "damage", "place") == first
    for name in ("tatty", "list", "landscape"):
        page.select_option("#damage select", name)
        for at in (0, 333, 777, 1000):
            page.eval_on_selector("#damage input[type=range]", "(e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }", str(at))
            press(page, "damage", "Next bit")
            assert (out(page, "damage", "wrong"), out(page, "damage", "missing")) != ("0%", "None"), (name, at)


@check
def cropped_picture_comes_back(b):
    page = b.open()
    visit(page, "givenaway")
    text = re.sub(r"<[^>]+>", "", (ROOT / "index.html").read_text())
    assert f"the file is still {out(page, 'givenaway', 'file')}" in text
    assert 70 < int(out(page, "givenaway", "back").split("%")[0]) < 95, out(page, "givenaway", "back")


@check
def png_or_jpeg_as_the_text_says(b):
    page = b.open()
    visit(page, "which")
    assert out(page, "which", "smaller").startswith("The PNG"), out(page, "which", "smaller")
    page.select_option("#which select", "tatty")
    page.wait_for_timeout(600)
    assert out(page, "which", "smaller") == f"The JPEG, by {395.89 / 51.886:.1f} times", out(page, "which", "smaller")


def give(page, name, data):
    page.set_input_files("#own input[type=file]", {"name": name, "mimeType": "application/octet-stream", "buffer": data})
    page.wait_for_function("""() => !document.querySelector('#own .note').textContent.startsWith('Opening')
      && ![...document.querySelectorAll('#own dd')].some(e => e.textContent === '…')""", timeout=60000)
    page.wait_for_timeout(200)


def picture_file(w, h, kind, mode="RGB", **options):
    image = Image.frombytes(mode, (w, h), bytes((x * 5 + y * (3 + k)) % 256 for y in range(h) for x in range(w) for k in range(len(mode))))
    file = io.BytesIO()
    image.save(file, kind, **options)
    return file.getvalue(), image


@check
def own_pictures(b):
    page = b.open()
    visit(page, "own")
    note = lambda: page.text_content("#own .note")

    def saved():
        with page.expect_download() as d:
            page.click("#own button:text-is('Download .png')")
        return d.value.suggested_filename, Image.open(d.value.path())
    assert note() == "Your pictures stay on this device. They're never uploaded or kept."
    notes = PngInfo()
    notes.add_text("Comment", "<b>at home</b>")
    data, image = picture_file(301, 77, "PNG", pnginfo=notes)
    give(page, "My <b>cat</b>.png", data + b"leftovers")
    assert "read exactly" in note() and note().endswith("They're never uploaded or kept."), note()
    inside = page.text_content("#own .inside")
    assert "A note: Comment: <b>at home</b>" in inside and "Left over after the end" in inside, inside
    name, got = saved()
    assert name == "My bcatb-squeezed.png" and got.convert("RGB").tobytes() == image.tobytes() and not got.text and out(page, "own", "change") == "None at all"
    page.check("#own input[id^=ctl-harder]")
    page.wait_for_function("() => document.querySelector('#own [data-out=png]').textContent !== '…'", timeout=60000)
    assert saved()[1].convert("RGB").tobytes() == image.tobytes()
    press(page, "own", "A list of colours")
    page.wait_for_function("() => document.querySelector('#own [data-out=png]').textContent !== '…'", timeout=60000)
    assert saved()[1].mode == "P" and "out of 255" in out(page, "own", "change")
    page.click("#own .actions button:text-is('Reset')")
    data, image = picture_file(60, 200, "PNG", "RGBA")
    give(page, "clear.png", data)
    got, want = saved()[1].convert("RGBA"), image
    assert all(p == q if q[3] else p == (0, 0, 0, 0) for p, q in zip(got.getdata(), want.getdata())), "hidden colours should be wiped, and nothing else"
    for options in ({"mode": "L"}, {"mode": "LA"}):
        data, image = picture_file(33, 9, "PNG", **options)
        give(page, "grey.png", data)
        if options["mode"] == "L":
            assert saved()[1].convert("L").tobytes() == image.tobytes()
    palette = picture_file(50, 40, "PNG")[1].quantize(7)
    file = io.BytesIO()
    palette.save(file, "PNG")
    give(page, "few.png", file.getvalue())
    assert saved()[1].convert("RGB").tobytes() == palette.convert("RGB").tobytes() and saved()[1].mode == "P"
    give(page, "tiny.png", picture_file(1, 1, "PNG")[0])
    assert out(page, "own", "shape") == "1 × 1"
    give(page, "photo.jpg", picture_file(640, 480, "JPEG")[0])
    assert "Your browser opened" in note() and page.is_hidden("#own .inside")
    page.set_input_files("#own input[type=file]", {"name": "no.png", "mimeType": "image/png", "buffer": b"\x89PNG" + bytes(50)})
    page.wait_for_timeout(500)
    assert "couldn't be opened" in note()
    page.click("#own .actions button:text-is('Reset')")
    page.wait_for_timeout(500)
    assert page.eval_on_selector("#own select", "e => e.value") == "list"
    b.errors.clear()  # broken files are meant to be mentioned there


def make_png(w, h, raw, extra=b""):
    part = lambda kind, body: struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + extra + part(b"IDAT", zlib.compress(raw)) + part(b"IEND", b"")


@check
def damaged_and_hostile_files(b):
    page = b.open()
    visit(page, "own")
    note = lambda: page.text_content("#own .note")
    note_part = struct.pack(">I", 5) + b"tEXta\0bcd" + struct.pack(">I", 1234)  # a wrong checksum
    good = make_png(5, 5, (b"\0" + b"\1" * 15) * 5)
    give(page, "a.png", make_png(5, 5, (b"\0" + b"\1" * 15) * 5, note_part))
    assert "checksum doesn't match" in note() and "Damaged" in page.text_content("#own .inside"), note()
    give(page, "a.png", good)
    assert "damaged" not in note() and "read exactly" in note(), note()

    def refused(data, words):
        page.set_input_files("#own input[type=file]", {"name": "a.png", "mimeType": "image/png", "buffer": data})
        page.wait_for_function("() => !document.querySelector('#own .note').textContent.startsWith('Opening')", timeout=30000)
        assert words in note(), (words, note())
        assert out(page, "own", "shape") == "5 × 5", "the last picture should stay"
    broken = bytearray(good)
    broken[-25] ^= 8
    refused(bytes(broken), "is damaged")
    refused(make_png(60000, 60000, b"\0" * 50), "couldn't be opened")
    refused(make_png(2900000, 1, b"\0" * 8700001), "too big")
    refused(b"qoif" + struct.pack(">IIBB", 60000, 60000, 4, 0) + b"\0" * 20, "too big")
    give(page, "a.png", make_png(10, 10, b"\0" * 50_000_000))  # far more than the picture needs
    assert out(page, "own", "shape") == "10 × 10"
    many = b"".join(struct.pack(">I", 3) + b"tEXt" + body + struct.pack(">I", zlib.crc32(b"tEXt" + body)) for body in (b"%d\0a" % (i % 10) for i in range(500)))
    give(page, "a.png", make_png(5, 5, (b"\0" + b"\1" * 15) * 5, many))
    assert page.locator("#own tbody tr").count() == 61 and "And 443 more" in page.text_content("#own .inside"), page.text_content("#own .inside")[-200:]
    b.errors.clear()  # broken files are meant to be mentioned there


@check
def changing_your_mind(b):
    """Trying harder can take a long time. Choosing something else must not have to wait for it."""
    page = b.open()
    visit(page, "own")
    page.select_option("#own select", "tatty")
    page.check("#own input[id^=ctl-harder]")
    page.wait_for_timeout(300)
    page.uncheck("#own input[id^=ctl-harder]")
    page.wait_for_function("() => document.querySelector('#own [data-out=png]').textContent !== '…'", timeout=2500)


@check
def every_byte_explained(b):
    page = b.open()
    visit(page, "file")
    parts = page.eval_on_selector_all("#file .bytes i", "l => l.map(e => +e.dataset.part)")
    assert parts == sorted(parts) and str(len(parts)) == out(page, "file", "file").split()[0]
    seen = []
    while page.locator("#file button:text-is('Next')").is_enabled():
        seen.append(page.text_content("#file .saying"))
        page.click("#file button:text-is('Next')")
        page.wait_for_timeout(60)
    assert "Width: 40 pixels" in seen and "Height: 30 pixels" in seen and len(seen) == parts[-1], seen


@check
def wiping_as_the_text_says(b):
    page = b.open()
    visit(page, "clear")
    before = out(page, "clear", "size")
    page.check("#clear input[type=checkbox]")
    page.wait_for_timeout(200)
    settle(page, "clear")
    text = re.sub(r"<[^>]+>", "", (ROOT / "index.html").read_text())
    assert f"goes from {before} to {out(page, 'clear', 'size')}" in text, (before, out(page, "clear", "size"))


@check
def fits_the_screen(b):
    for width in (320, 390, 768, 1200):
        page = b.open(width=width)
        for s in SECTIONS:
            visit(page, s)
        wide = page.evaluate("document.documentElement.scrollWidth")
        assert wide <= width, f"{wide} px wide on a {width} px screen"


@check
def nothing_jumps(b):
    """Pressing anything must not change a section's height."""
    for width in (320, 390):
        page = b.open(width=width)
        for s in SECTIONS:
            visit(page, s)
            tall = set()
            for button in page.locator(f"#{s} .versions button, #{s} .steps button").all() * 3:
                if button.is_enabled() and button.text_content() not in ("Save 100 times", "Try them all"):
                    button.click()
                page.wait_for_timeout(60)
                tall.add(page.eval_on_selector(f"#{s} .stage", "e => Math.round(e.getBoundingClientRect().height)"))
            assert max(tall) - min(tall) <= 1, (width, s, tall)


@check
def links_modules_and_names(b):
    page = b.open()
    size = Image.open(ROOT / "og-image.png").size
    assert size == (1200, 630) and (ROOT / "llms.txt").exists(), size
    broken = page.evaluate("[...document.querySelectorAll('a[href^=\"#\"]')].filter(a => !document.querySelector(a.getAttribute('href'))).map(a => a.href)")
    assert not broken, broken
    html = (ROOT / "index.html").read_text()
    missing = [f.name for f in (ROOT / "js").glob("*.js") if f.name not in html and f.name not in ("colours-worker.js", "colours.js", "squeeze-worker.js", "files-worker.js")]
    assert not missing, f"no modulepreload for {missing}"
    nameless = page.evaluate("""[...document.querySelectorAll('button, input:not([hidden]), select, a[href], canvas[role=img]')]
      .filter(e => !(e.ariaLabel || e.labels?.[0]?.textContent || e.textContent || '').trim()).map(e => e.outerHTML.slice(0, 90))""")
    assert not nameless, nameless
    long = [(f.name, n) for f in (ROOT / "js").glob("*.js") if f.name not in ("csp-report.js", "jpeg.js") for n, line in enumerate(f.read_text().splitlines(), 1) if len(line) > 160]
    assert not long, f"lines over 160 characters: {long}"


@check
def still_when_asked(b):
    page = b.open(reduced_motion="reduce")
    first = page.eval_on_selector(".hero-picture", "c => c.toDataURL()")
    page.wait_for_timeout(700)
    assert page.eval_on_selector(".hero-picture", "c => c.toDataURL()") == first and page.locator(".hero-pause").is_hidden()


@check
def title_picture_finishes(b):
    """It must end as the same picture that readers who ask for no motion get."""
    page = b.open()
    page.wait_for_timeout(4000)
    done = page.eval_on_selector(".hero-picture", "c => c.toDataURL()")
    assert done == b.open(reduced_motion="reduce").eval_on_selector(".hero-picture", "c => c.toDataURL()")
    page.click(".hero-pause")
    page.wait_for_timeout(600)
    assert page.eval_on_selector(".hero-picture", "c => c.toDataURL()") != done


def main():
    words = sys.argv[1:]
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base, failed = f"http://127.0.0.1:{server.server_port}/", 0
    with sync_playwright() as p:
        chrome = p.chromium.launch(channel="chrome")
        for f in CHECKS:
            if words and not any(w in f.__name__ for w in words):
                continue
            b = Browser(chrome, base)
            try:
                f(b)
                assert not b.errors, f"errors in the console: {b.errors[:3]}"
                print(f"ok    {f.__name__}")
            except Exception as e:
                failed += 1
                print(f"FAIL  {f.__name__}: {e if isinstance(e, AssertionError) and str(e) else traceback.format_exc()}")
            for c in b.contexts:
                c.close()
        chrome.close()
    print(f"{failed} failed" if failed else "All passed")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
