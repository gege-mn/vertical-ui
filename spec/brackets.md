# Brackets: left alone at a column's end, or facing the wrong way

## Problem

A column ends with an opening bracket, or the next one begins with a closing
bracket and nothing else. A two-word title in 《》 is cut between its words. In
a share card or an exported picture, 《》 stand as they do in a horizontal line,
pointing left and right instead of up and down the column.

## Why

**Breaking.** Line breakers break after a space, also where a bracket stands
beside it. UAX #14 keeps an opening bracket with what follows even across
spaces (LB14) and a closing one with what precedes it (LB13), but the
implementations in use do not hold to both: with a space inside the brackets,
《 is left at a column's end, 》 at the next one's head, or both. Code that
splits a text at its spaces, as most canvas and image typesetters do, does the
same. A closing bracket may also be parted from a suffix written tight against
it, because UAX #14 allows a break between U+300B and a letter.

**Turning.** Brackets turn with the line in every vertical script. UAX #50
gives 《》「」（） and their kind `Vertical_Orientation=Tr`: draw the font's
vertical glyph, or, where it has none, the ordinary glyph turned a quarter
clockwise. Three things go wrong:

- Code that turns "the CJK punctuation" back upright by its block (U+3000 to
  U+303F, U+FF01 to U+FF60) turns the brackets in it back too.
- An engine may stand a `Tr` character up without looking for the vertical
  glyph. With a font that has none, the bracket is drawn unturned.
- A font may draw a mark lying down, ready for the turn. Turned by its usual
  rule, it comes out wrong.

## Rules

### Breaking

1. **MUST NOT** end a column with an opening bracket or begin one with a
   closing bracket, whatever spaces stand beside it. The bracket stays with the
   nearest word inside it.
2. **SHOULD** keep a short bracketed group in one column, with what touches
   its brackets: a suffix, a stop, the word before it. Short is at most 14
   letters, about 9em of Mongolian; a digit, an ideograph or an emoji counts
   two, marks and invisible characters nothing. Another limit **MAY** be
   chosen, as long as the group fits the shortest column.
3. **MAY** break a longer group inside. It then keeps at least its first and
   last words with their brackets; in CJK, its first and last characters.
4. **MUST** give up rule 2 for a group longer than its column, and keep only
   rule 1 (`limit` 0). A column never overflows to hold a group.
5. **MUST NOT** write a no-break space or a joiner into the stored text to get
   this. Find the groups when drawing.
6. **SHOULD** leave marks that face both ways (« », “ ”, ‘ ’) alone unless their
   side is clear from the text, and straight quotation marks always.

### Turning

7. **MUST** turn brackets with the line: never stand them up with
   `text-orientation: upright`, and never turn them back in rotated text. This
   holds for ASCII, CJK and full-width brackets alike.
8. **MUST**, in rotated drawing, use the ordinary horizontal glyph and the
   same quarter turn as the letters. A font's `vert` glyph is already turned: if
   it is used, it is drawn without the turn.
9. **SHOULD**, in CSS, check that the font has a vertical glyph for each bracket
   in use. Where it has none, set the bracket in `text-orientation: sideways`,
   which turns it in every engine.
10. **SHOULD**, where any font may be used, measure the horizontal glyph of
    ( ) [ ] 〈 〉 《 》 and their full-width forms: standing, each is taller than
    it is wide. One more than 1.2 times as wide as it is tall is already turned,
    and is drawn without the turn. « » and quotation marks can't be told this
    way.
11. **MUST NOT** use the vertical presentation forms (U+FE35 to U+FE48) in
    stored text to force the shape.

## Code

In a page, `<vui-text>` does all of it, and `groupRuns()` gives a framework the
same pieces. Each group that is `together` goes in one element:

```css
.vui-together { text-wrap-mode: nowrap; } /* the package also sets white-space for older engines */
.vui-sideways { text-orientation: sideways; }
```

```ts
import { defaultPolicy, groupRuns } from '@gege-mn/vertical-ui';
const groups = groupRuns(text, { ...defaultPolicy, brackets: 'sideways' });
// [{ together, runs: [{ text, orientation }, …] }, …]
```

`brackets: 'sideways'` (in HTML, `<vui-text brackets="sideways">`) is rule 9,
for a font without the vertical glyphs.

For canvas, SVG or a native typesetter, take the spans and move each break the
line breaker suggests:

```ts
import { adjustBreak, unbreakableSpans } from '@gege-mn/vertical-ui';
const spans = unbreakableSpans(text); // [{ start, end }, …] in UTF-16 units
const end = adjustBreak(spans, columnStart, suggestedEnd);
```

`adjustBreak()` is small enough to write in any language: if the suggested end
falls strictly inside a span that starts after the column does, end the column
where the span starts. A typesetter that measures words first **MUST** measure
each span as one word, or a search for the shortest column will find one too
short to hold it.

A typesetter that splits at spaces can instead split only at the spaces outside
every span. `standsUpright(character)` tells which characters to turn back.

## Test

[fixtures/brackets.json](fixtures/brackets.json) holds the cases for an
implementation in any language: texts with a limit and the spans expected,
breaks before and after moving, and the orientation of each bracket and CJK
mark. Offsets count UTF-16 code units; ends are exclusive.

For a typesetter, lay each text out at every column length from its longest span
up, and check that no column but the last ends in an opening bracket and none
but the first begins with a closing one.

For turning, shape U+300A top to bottom with the font (`hb-shape
--direction=ttb`). If the glyph is the same as left to right, the font has no
vertical glyph and rule 9 applies.

## Status

- `unbreakableSpans()`, `adjustBreak()`, `groupRuns()`, `standsUpright()`:
  unit-tested. `standsUpright()` agrees with UAX #50 (Unicode 17.0) on every
  character of the CJK, kana, Hangul and full-width blocks.
- Stray brackets with a space inside them: measured in Chromium, Firefox and
  WebKit (2026-11-14), CoreText (macOS 27.2, 2026-12-17: both brackets) and
  Android 15's `StaticLayout` (its text stack in a JVM test, 2026-12-17: the
  closing bracket, and the opening one before U+3000).
- The fixture's texts laid out with CoreText in 2,159 ways, each at many column
  lengths (2026-12-17): 52 had a stray bracket with the breaks as suggested,
  none with the breaks moved.
- Engines that stand `Tr` up without the vertical glyph, read in their source:
  Chromium (2026-12-17) and WebKit (0a1d005e6567, 2026-12-18), the latter for
  U+3000 to U+303F and most full-width brackets. Firefox's source turns the
  ordinary glyph instead. On screen: **untested**.
- Fonts: of 228 Mongolian fonts with U+300A (2026-12-17), 35 had no `vert` glyph
  for it. None drew a bracket already turned; some do draw `?` or `!` so.
- `.vui-together` and `.vui-sideways` in a browser: **untested**.
