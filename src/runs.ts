import { type Span, TOGETHER_LIMIT, unbreakableSpans } from './brackets.js';

export type RunKind = 'mongolian' | 'latin' | 'cyrillic' | 'digits' | 'upright' | 'other';

export interface Run {
  kind: RunKind;
  text: string;
  /** UTF-16 offsets into the source string. */
  start: number;
  end: number;
}

/** CJK, kana, Hangul, emoji, and the punctuation set among them. */
const CJK_OR_EMOJI =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\p{Script=Yi}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u2FF0-\u303F\u3099-\u309C\u30A0\u30FB\u30FC\u3190-\u319F\u31C0-\u31EF\u3200-\u33FF\u4DC0-\u4DFF\uFE10-\uFE19\uFE30-\uFE48\uFE50-\uFE6B\uFF01-\uFFEE]/u;
/**
 * The ones among them that turn with the line (UAX #50 `vo=Tr` and `vo=R`, Unicode 17.0):
 * brackets, dashes, the long vowel mark, colons, and half-width forms.
 */
const TURNS =
  /[\u3008-\u3011\u3014-\u301F\u3030\u30A0\u30FC\uFE58-\uFE5E\uFE63-\uFE66\uFF08\uFF09\uFF0D\uFF1A-\uFF1E\uFF3B\uFF3D\uFF3F\uFF5B-\uFFDF\uFFE3\uFFE8-\uFFEE]/;

/**
 * Whether a character stands upright in a column, where text is turned by hand: CJK, kana,
 * Hangul, emoji and their punctuation, but not the brackets and dashes among them, which turn
 * with the line. Give it a character with its marks and selectors, or the first of them.
 */
export function standsUpright(character: string): boolean {
  const first = String.fromCodePoint(character.codePointAt(0) ?? 0);
  return CJK_OR_EMOJI.test(first) && !TURNS.test(first);
}

/** Half-width kana and Hangul lie on their side, as Latin does. */
const HALFWIDTH = /[\uFF66-\uFF9D\uFFA0-\uFFDC]/;
const DIGIT = /[0-9]/;
/** Separators that stay inside a number when a digit follows: 3.5, 1,000, 12:30. */
const NUMBER_JOINER = /[.,:]/;
const MONGOLIAN = /\p{Script=Mongolian}/u;
const LATIN = /\p{Script=Latin}/u;
const CYRILLIC = /\p{Script=Cyrillic}/u;
/** Spaces, punctuation, joiners, variation selectors: they belong to the run around them. */
const NEUTRAL = /[\p{Script=Common}\p{Script=Inherited}]/u;
/** The only neutrals an upright run takes: turned back with it, a bracket would face the wrong way. */
const FACELESS = /^[\s\p{M}\p{Default_Ignorable_Code_Point}]*$/u;
/** Brackets and spaces at the edges of a word that stands up do not stand with it. */
const EDGES = /^([\s\p{Ps}\p{Pe}\p{Pi}\p{Pf}]*)([\s\S]*?)([\s\p{Ps}\p{Pe}\p{Pi}\p{Pf}]*)$/u;
/** Brackets UAX #50 lets a font draw with a vertical glyph (`vo=Tr`). */
const TURNING_BRACKETS =
  /([\u2329\u232A\u3008-\u3011\u3014-\u301B\uFE59-\uFE5E\uFF08\uFF09\uFF3B\uFF3D\uFF5B\uFF5D\uFF5F\uFF60]+)/;

function classify(ch: string): RunKind | null {
  if (standsUpright(ch)) return 'upright';
  if (HALFWIDTH.test(ch)) return 'other';
  if (DIGIT.test(ch)) return 'digits';
  if (MONGOLIAN.test(ch)) return 'mongolian';
  if (LATIN.test(ch)) return 'latin';
  if (CYRILLIC.test(ch)) return 'cyrillic';
  if (NEUTRAL.test(ch)) return null;
  return 'other';
}

/**
 * Splits text into script runs, so each run can be given its own orientation
 * while the stored string stays byte-identical. Neutral characters join the
 * run before them (or the first run, at the start), so a run boundary never
 * falls inside a Mongolian word or between a letter and its FVS.
 */
export function segment(text: string): Run[] {
  const runs: Run[] = [];
  const chars = Array.from(text);
  let offset = 0;
  let pending = '';
  let pendingStart = 0;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i] as string;
    let kind = classify(ch);
    let last = runs.at(-1);

    if (
      kind === null &&
      last?.kind === 'digits' &&
      NUMBER_JOINER.test(ch) &&
      DIGIT.test(chars[i + 1] ?? '')
    ) {
      kind = 'digits';
    }

    // A number touching a letter belongs to the word: H2O, MP3, 3D.
    const prev = chars[i - 1] ?? '';
    if (last && pending === '') {
      if (
        kind === 'digits' &&
        (last.kind === 'latin' || last.kind === 'cyrillic') &&
        /\p{L}/u.test(prev)
      ) {
        kind = last.kind;
      } else if (
        (kind === 'latin' || kind === 'cyrillic') &&
        last.kind === 'digits' &&
        DIGIT.test(prev)
      ) {
        last.kind = kind;
        const before = runs.at(-2);
        if (before?.kind === kind && before.end === last.start) {
          before.text += last.text;
          before.end = last.end;
          runs.pop();
          last = before;
        }
      }
    }

    if (kind === null) {
      // After a number, punctuation and spaces go forward instead, so "12, " doesn't combine as one box.
      if (last?.kind === 'upright' && pending === '' && !FACELESS.test(ch)) {
        runs.push({ kind: 'other', text: ch, start: offset, end: offset + ch.length });
      } else if (last && last.kind !== 'digits' && pending === '') {
        last.text += ch;
        last.end = offset + ch.length;
      } else {
        if (pending === '') pendingStart = offset;
        pending += ch;
      }
    } else if (last && last.kind === kind && pending === '') {
      last.text += ch;
      last.end = offset + ch.length;
    } else {
      // Neutrals never lead a number either: they become their own run.
      if (pending && (kind === 'digits' || (kind === 'upright' && !FACELESS.test(pending)))) {
        runs.push({ kind: 'other', text: pending, start: pendingStart, end: offset });
        pending = '';
      }
      runs.push({
        kind,
        text: pending + ch,
        start: pending ? pendingStart : offset,
        end: offset + ch.length,
      });
      pending = '';
    }
    offset += ch.length;
  }

  if (pending) runs.push({ kind: 'other', text: pending, start: pendingStart, end: offset });
  return runs;
}

/**
 * - `native`: leave it to `text-orientation: mixed` (Mongolian, and CJK/emoji,
 *   which mixed already sets upright).
 * - `combine`: `text-combine-upright: all`, one em box; only sane for 1–2 characters.
 * - `upright`: each character stacked upright.
 * - `horizontal`: a small horizontal-tb island, read like a label.
 * - `sideways`: turned a quarter clockwise whatever the font offers; only for
 *   brackets, and only where `OrientationPolicy.brackets` asks.
 */
export type Orientation = 'native' | 'combine' | 'upright' | 'horizontal' | 'sideways';

export interface OrientationPolicy {
  /** Digit runs of at most this many characters are combined. Default 2. */
  combineDigits: number;
  /** What longer digit runs become. Default `native` (sideways, like Latin). */
  longDigits: Orientation;
  /** Latin runs of at most this many letters stand upright. Default 0 (never). */
  uprightLatin: number;
  /** Cyrillic runs of at most this many letters stand upright. Default 0 (never). */
  uprightCyrillic: number;
  /**
   * `sideways` turns brackets such as U+300A and U+FF08 by hand, for a font with no vertical
   * glyph for them: some engines stand such a bracket up unturned. Default `native`.
   */
  brackets?: 'native' | 'sideways';
}

export const defaultPolicy: OrientationPolicy = {
  combineDigits: 2,
  longDigits: 'native',
  uprightLatin: 0,
  uprightCyrillic: 0,
};

export function orient(run: Run, policy: OrientationPolicy = defaultPolicy): Orientation {
  const length = () => Array.from(EDGES.exec(run.text)?.[2] ?? '').length;
  switch (run.kind) {
    case 'digits':
      return length() <= policy.combineDigits ? 'combine' : policy.longDigits;
    case 'latin':
      return length() <= policy.uprightLatin ? 'upright' : 'native';
    case 'cyrillic':
      return length() <= policy.uprightCyrillic ? 'upright' : 'native';
    default:
      return 'native';
  }
}

export interface OrientedRun {
  text: string;
  orientation: Orientation;
}

/**
 * Runs ready to render: whitespace and brackets at a turned run's edges stay
 * outside it (an upright space takes a full em, and a bracket turns), and neighbouring `native` text is merged
 * into one piece, so it is shaped as one.
 */
export function orientRuns(text: string, policy: OrientationPolicy = defaultPolicy): OrientedRun[] {
  const out: OrientedRun[] = [];
  const push = (t: string, orientation: Orientation) => {
    if (!t) return;
    if (orientation === 'native' && policy.brackets === 'sideways') {
      t.split(TURNING_BRACKETS).forEach((part, i) => {
        add(part, i % 2 === 1 ? 'sideways' : 'native');
      });
    } else add(t, orientation);
  };
  const add = (t: string, orientation: Orientation) => {
    if (!t) return;
    const last = out.at(-1);
    if (last && orientation === 'native' && last.orientation === 'native') last.text += t;
    else out.push({ text: t, orientation });
  };
  for (const run of segment(text)) {
    const o = orient(run, policy);
    if (o === 'native') {
      push(run.text, o);
      continue;
    }
    const [, lead = '', core = '', trail = ''] = EDGES.exec(run.text) ?? [];
    push(lead, 'native');
    push(core, o);
    push(trail, 'native');
  }
  return out;
}

export interface RunGroup {
  /** Whether a column may not break inside it. */
  together: boolean;
  runs: OrientedRun[];
}

/**
 * `orientRuns()` cut where the spans of `unbreakableSpans()` begin and end, ready to render:
 * each group that is `together` goes in one element with the class `vui-together`.
 */
export function groupRuns(
  text: string,
  policy: OrientationPolicy = defaultPolicy,
  limit: number = TOGETHER_LIMIT,
): RunGroup[] {
  const spans: Span[] = unbreakableSpans(text, limit);
  const groups: RunGroup[] = [];
  let next = 0;
  let at = 0;
  for (const { text: t, orientation } of orientRuns(text, policy)) {
    const end = at + t.length;
    while (at < end) {
      while ((spans[next]?.end ?? Number.POSITIVE_INFINITY) <= at) next++;
      const span = spans[next];
      const together = span !== undefined && span.start <= at;
      const to = Math.min(end, (together ? span.end : span?.start) ?? end);
      const piece = { text: text.slice(at, to), orientation };
      const last = groups.at(-1);
      if (last && last.together === together && !(together && span.start === at)) {
        last.runs.push(piece);
      } else groups.push({ together, runs: [piece] });
      at = to;
    }
  }
  return groups;
}
