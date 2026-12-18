# Changelog

## 0.2.0 — 2026-12-18

Brackets: none left alone at a column's end or head, and none facing the wrong
way. New spec page `brackets.md`, with cases for any language in
`spec/fixtures/brackets.json`.

- `unbreakableSpans()`, `adjustBreak()`: the stretches no column may break
  inside, for canvas, SVG and native typesetters. `TOGETHER_LIMIT` is 14
  letters.
- `groupRuns()`: `orientRuns()` with those stretches grouped. `<vui-text>` draws
  them in `span.vui-together`; its `together` attribute sets the limit.
- `standsUpright()`: which characters to turn back in rotated drawing.
- `OrientationPolicy.brackets: 'sideways'`, `<vui-text brackets="sideways">` and
  `.vui-sideways`: turn brackets by hand for a font with no vertical glyph for
  them.

What changes for 0.1 callers:

- `segment()`: an `upright` run holds only characters that stand, with spaces
  and marks. 《》（）「」, dashes and the long vowel mark join the run beside
  them, or an `other` run beside CJK; they were `upright`, and a rotated drawing
  turned them back wrongly. ASCII punctuation after CJK is now `other` too, and half-width
  kana and Hangul are `other`. CJK marks such as U+30FB and the vertical
  presentation forms are now `upright`.
- `orient()` and `orientRuns()` leave the brackets around a short word that
  stands up lying, and don't count them in its length.
- `Orientation` has a new member, `sideways`, returned only when asked for.
- `<vui-text>` has new `span.vui-together` children: a selector that counts on
  its direct children may need a change.

## 0.1.1 — 2026-11-24

- `--vui-font-mongolian` defaults to `sans-serif`; set it to your font. The
  spec no longer names specific fonts.

## 0.1.0 — 2026-11-24

First release: the layout core for vertical Mongolian script.

- Spec pages: terms, page model, spine, orientation, columns, logical
  directions, shaping-safe styling, fonts, scrolling, small screens.
- Spine: `measureSpine()` / `applySpine()` measure any font's spine from five
  U+180A at run time and write `--vui-spine`; `spineEm` overrides a font with
  no nirugu. CSS classes `vui-spine-centered` (text inside a box) and
  `vui-on-spine` (an item beside text).
- Orientation: `segment()`, `orient()`, `orientRuns()`, with separate
  thresholds for digits, Latin and Cyrillic.
- Elements (`/elements`, `/define`): `<vui-text>`, `<vui-scroller>`.
- `/debug`: `showSpines()` draws every vertical Mongolian column's spine.
- `vertical-ui.css` in `@layer vui`; the main entry is safe to import during
  server rendering.
