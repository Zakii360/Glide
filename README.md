<div align="center">
  <h1>Glide</h1>
  <img width="128" height="128" alt="Glide logo" src="https://github.com/Zakii360/Glide/blob/master/icons/icon-128.png?raw=true" />
</div>

<div align="center">
   <p>Install Glide for free by clicking the FireFox logo!</p>
  <a href="https://addons.mozilla.org/en-US/firefox/addon/glide/" aria-label="Install Glide for Firefox"><img src="https://upload.wikimedia.org/wikipedia/commons/a/a0/Firefox_logo%2C_2019.svg" width="48" height="48" alt="Firefox"></a>
  <br>
  <a href="https://www.youtube.com/watch?v=rAfRk5ybyAA"><img src="https://img.youtube.com/vi/rAfRk5ybyAA/hqdefault.jpg" width="640" alt="Watch the Glide trailer"></a>
</div>

A smooth text caret and a better mouse pointer, for Firefox and Chrome. Everything runs on your device. There are no accounts, no network requests, no analytics, no web fonts.

## What it does

**Caret**
- The text caret glides to where you type or click instead of jumping, like in Microsoft Word.
- It can stretch while it travels, and blink with a fade, a classic step, or a slow breathe.
- Bar, block or underline. Any colour, the colour of your text, or a theme gradient. Optional glow and typing sparks.
- It stays solid while you type, so it never disappears under your fingers.

**Pointer**
- Shake the mouse and the pointer grows, then settles back (like macOS). The more you shake, the bigger it gets.
- A custom pointer with six skins (arrow, classic, dot, ring, orb, crosshair). Dot, ring and orb change shape over links and text, and squeeze when you press.
- Mouse smoothing: the pointer eases after your mouse instead of snapping to it.
- A trail (comet, dots or sparkle), click ripples and a halo around the pointer.

**Around the page**
- A focus ring that glides between controls when you tab through a page.
- Five themes (Aurora, Sunset, Neon, Violet, Mono) that colour all of the above together.
- Looks: Word (a quiet Word-like caret), Calm (the default), Showcase (everything on).
- Pause on a single site from the toolbar popup, or turn everything off at once.
- It follows your system's "reduce motion" setting unless you turn that off.

## Install

One source folder builds both browsers. You need Node (only to build). Then:

    npm run build            # both
    npm run build:firefox    # or just one
    npm run build:chrome

This makes `dist/firefox`, `dist/chrome` and a zip of each.

- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose *Load Temporary Add-on*, and pick `dist/firefox/manifest.json`. Needs Firefox 125 or newer.
- **Chrome, Edge, Brave:** open `chrome://extensions`, turn on *Developer mode*, choose *Load unpacked*, and pick `dist/chrome`. Needs version 114 or newer.

## Good to know

- The drawn pointer only exists inside web pages. The browser's own toolbar and menus keep the system pointer.
- With smoothing on, the drawn pointer trails your real one. Clicks land where the real pointer is. Keep smoothing low (under 40 ms) for precise work, or leave it at 0.
- Glide hides the real pointer only while its own is drawn. Turning it off, pausing the site or leaving the page brings the real one back.
- The caret is drawn for normal text fields, text areas and rich text editors. If Glide can't work out where the caret is (some custom editors, editors inside shadow DOM), it leaves the real caret alone.
- Pages that draw their own caret on a canvas (Google Docs, for example) are not touched.
- Modal dialogs, popovers and full screen video sit in the browser's top layer. Glide puts its overlays there too, so they stay visible.

## Checks

    npm install
    npx playwright install chromium
    npm test

Runs in Chromium: caret positions against the browser's own measurements (including the Firefox fallback path), glide timing, shake detection, skins, smoothing, trails, modal dialogs, clean-up, and the built Chrome extension loaded for real. The Firefox build uses the same code and has not been run in Firefox yet.

## Files

    manifests/   one manifest per browser (Firefox has the gecko settings, Chrome does not)
    src/         common.js (settings), caret.js, pointer.js, focus.js
    popup/       the toolbar popup
    build.js     writes dist/

MIT licensed. Didact Gothic (SIL Open Font License) is bundled for the popup.
