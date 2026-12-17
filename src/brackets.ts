/** A stretch of a text, in UTF-16 offsets, end exclusive, with no column break inside. */
export interface Span {
  start: number;
  end: number;
}

/**
 * The default longest bracketed group kept whole, counted in characters of about a Mongolian
 * letter: digits, CJK and emoji count two, marks and invisible characters nothing.
 */
export const TOGETHER_LIMIT = 14;

/** No word is this long. Text that reaches it has to be cut somewhere, so nothing is joined to it. */
const LONGEST = 40;

const CLOSERS: ReadonlyMap<string, string> = new Map([
  ['(', ')'],
  ['[', ']'],
  ['{', '}'],
  ['\u00AB', '\u00BB'],
  ['\u2018', '\u2019'],
  ['\u201A', '\u2018\u2019'],
  ['\u201C', '\u201D'],
  ['\u201E', '\u201C\u201D'],
  ['\u2039', '\u203A'],
  ['\u2329', '\u232A'],
  ['\u27E8', '\u27E9'],
  ['\u27EA', '\u27EB'],
  ['\u3008', '\u3009'],
  ['\u300A', '\u300B'],
  ['\u300C', '\u300D'],
  ['\u300E', '\u300F'],
  ['\u3010', '\u3011'],
  ['\u3014', '\u3015'],
  ['\u3016', '\u3017'],
  ['\u3018', '\u3019'],
  ['\u301A', '\u301B'],
  ['\u301D', '\u301E\u301F'],
  ['\uFE17', '\uFE18'],
  ['\uFE35', '\uFE36'],
  ['\uFE37', '\uFE38'],
  ['\uFE39', '\uFE3A'],
  ['\uFE3B', '\uFE3C'],
  ['\uFE3D', '\uFE3E'],
  ['\uFE3F', '\uFE40'],
  ['\uFE41', '\uFE42'],
  ['\uFE43', '\uFE44'],
  ['\uFE47', '\uFE48'],
  ['\uFE59', '\uFE5A'],
  ['\uFE5B', '\uFE5C'],
  ['\uFE5D', '\uFE5E'],
  ['\uFF08', '\uFF09'],
  ['\uFF3B', '\uFF3D'],
  ['\uFF5B', '\uFF5D'],
  ['\uFF5F', '\uFF60'],
  ['\uFF62', '\uFF63'],
]);
const CLOSING: ReadonlySet<string> = new Set([...CLOSERS.values()].flatMap((c) => [...c]));
/** Marks that open in one language and close in another, or double as an apostrophe. */
const TWO_WAY = /[\u00AB\u00BB\u2018\u2019\u201C\u201D\u2039\u203A]/;

const LINE_END = /[\n\v\f\r\u0085\u2028\u2029]/;
const SPACE = /[\t \u1680\u2000-\u2006\u2008-\u200B\u205F\u3000]/;
/** Part of the character before it: marks, selectors, joiners, skin tones, a Hangul syllable's later letters. */
const ATTACHED =
  /[\p{M}\p{Default_Ignorable_Code_Point}\p{Emoji_Modifier}\u1160-\u11FF\uD7B0-\uD7FB]/u;
const FLAG_LETTER = /\p{Regional_Indicator}/u;
const GLUE = /[\u00A0\u180E\u2007\u202F\u2060\uFEFF]|\u200D/;
/** Scripts and pictures that break between any two characters, with no space. */
const FREE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\p{Script=Yi}\p{Emoji_Presentation}\u30FC]/u;
const DOUBLE = /[\p{Nd}\u3001-\u303F\uFF01-\uFF60\uFFE0-\uFFE6\uFFFC]/u;
const WORD = /[\p{L}\p{N}]/u;
/** Line breakers may break after these, as in a web address or a hyphenated word. */
const BREAKS_AFTER = /[-/?&=|\u2010\u2012-\u2014]/;

type Kind = 'end' | 'space' | 'free' | 'word' | 'open' | 'close' | 'other';

interface Cluster {
  kind: Kind;
  base: string;
  start: number;
  end: number;
  weight: number;
  /** No break may follow it: it ends in a connector, a no-break space or a joiner. */
  glued: boolean;
}

function clusters(text: string): Cluster[] {
  const out: Cluster[] = [];
  let at = 0;
  for (const ch of text) {
    const start = at;
    at += ch.length;
    const last = out.at(-1);
    const space = SPACE.test(ch);
    const attached =
      last &&
      (FLAG_LETTER.test(ch)
        ? FLAG_LETTER.test(last.base) && last.end - last.start === ch.length
        : !space && ATTACHED.test(ch) && last.kind !== 'space' && last.kind !== 'end');
    if (attached) {
      last.end = at;
      last.glued = GLUE.test(ch);
      continue;
    }
    let kind: Kind = 'other';
    if (LINE_END.test(ch)) kind = 'end';
    else if (space) kind = 'space';
    else if (CLOSERS.has(ch)) kind = 'open';
    else if (CLOSING.has(ch)) kind = 'close';
    else if (FREE.test(ch)) kind = 'free';
    else if (WORD.test(ch)) kind = 'word';
    let weight = kind === 'free' || DOUBLE.test(ch) ? 2 : 1;
    if (kind === 'open' || kind === 'close') weight = 1;
    if (ATTACHED.test(ch)) weight = 0;
    out.push({ kind, base: ch, start, end: at, weight, glued: GLUE.test(ch) });
  }
  return out;
}

/** Pairs of cluster indices. Also settles which way each two-way mark faces, in `all`. */
function pairsOf(all: Cluster[]): [number, number][] {
  const pairs: [number, number][] = [];
  let open: number[] = [];
  const wordish = (c: Cluster | undefined) => c?.kind === 'word' || c?.kind === 'free';
  all.forEach((c, i) => {
    if (c.kind === 'end') open = [];
    if (c.kind !== 'open' && c.kind !== 'close') return;
    const closes = (at: number | undefined) =>
      at !== undefined && CLOSERS.get((all[at] as Cluster).base)?.includes(c.base) === true;

    if (TWO_WAY.test(c.base)) {
      if (closes(open.at(-1))) {
        pairs.push([open.pop() as number, i]);
        c.kind = 'close';
      } else if (c.kind === 'open') {
        if (wordish(all[i - 1]) || all[i - 1]?.kind === 'close') c.kind = 'other';
        else open.push(i);
      } else if (wordish(all[i + 1]) && !c.glued) c.kind = 'other';
      return;
    }
    if (c.kind === 'open') {
      open.push(i);
      return;
    }
    // A quotation mark left open, or an apostrophe taken for one, does not undo the bracket around it.
    while (open.length > 0 && !closes(open.at(-1))) {
      if (!TWO_WAY.test((all[open.at(-1) as number] as Cluster).base)) open = [];
      else open.pop();
    }
    if (open.length > 0) pairs.push([open.pop() as number, i]);
  });
  return pairs.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
}

/** Whether a line breaker may part two characters that no space stands between. */
function parts(a: Cluster, b: Cluster): boolean {
  if (a.glued || GLUE.test(b.base)) return false;
  if (a.kind === 'open' || b.kind === 'close') return false;
  if (a.kind === 'close' && b.kind === 'open') return true;
  if (a.kind === 'free') return b.kind !== 'other';
  if (b.kind === 'free') return true;
  return BREAKS_AFTER.test(a.base) && b.kind === 'word';
}

/** The least a column may hold of a line: what stands between two places it could break. */
interface Unit {
  first: number;
  last: number;
  /** What parts it from the unit before: a line's end, spaces, or nothing. */
  gap: 'end' | 'space' | 'none';
}

function unitsOf(all: Cluster[]): Unit[] {
  const units: Unit[] = [];
  let gap: Unit['gap'] = 'end';
  all.forEach((c, i) => {
    if (c.kind === 'end') gap = 'end';
    else if (c.kind === 'space') gap = gap === 'end' ? 'end' : 'space';
    else {
      const unit = units.at(-1);
      if (unit && gap === 'none' && !parts(all[i - 1] as Cluster, c)) unit.last = i;
      else units.push({ first: i, last: i, gap });
      gap = 'none';
    }
  });
  return units;
}

/**
 * The stretches of `text` no column may break inside, in order and apart from one another:
 *
 * - an opening bracket with the word after it and a closing one with the word before it,
 *   whatever spaces stand between them;
 * - a bracketed group that weighs at most `limit`, whole, with what touches its brackets.
 *
 * A heavier group may break inside, and then keeps its first and last words with their
 * brackets. `limit` 0 keeps only brackets to their words. No span begins or ends inside a word,
 * so each can be an element of its own without changing letter shapes. The text is only read.
 */
export function unbreakableSpans(text: string, limit: number = TOGETHER_LIMIT): Span[] {
  const all = clusters(text);
  const pairs = pairsOf(all);
  if (!all.some((c) => c.kind === 'open' || c.kind === 'close')) return [];
  const units = unitsOf(all);

  const weights = [0];
  for (const c of all) weights.push((weights.at(-1) as number) + c.weight);
  const weigh = (from: number, to: number) =>
    (weights[(units[to] as Unit).last + 1] as number) -
    (weights[(units[from] as Unit).first] as number);

  // Each group of units is known by its first unit: `last` holds its end, `head` leads to it.
  const last = units.map((_, i) => i);
  const head = units.map((_, i) => i);
  const whole = new Set<number>();
  const join = (from: number, to: number) => {
    for (let i = from; i <= to; i++) head[i] = from;
    last[from] = to;
  };

  for (let i = 1; i < units.length; i++) {
    const unit = units[i] as Unit;
    const before = units[i - 1] as Unit;
    if (unit.gap !== 'space') continue;
    const held =
      (all[before.last] as Cluster).kind === 'open' ||
      (all[unit.first] as Cluster).kind === 'close';
    const from = head[i - 1] as number;
    if (held && weigh(from, i) <= Math.max(limit, LONGEST)) join(from, i);
  }

  const unitOf = new Int32Array(all.length);
  units.forEach((unit, i) => {
    unitOf.fill(i, unit.first, unit.last + 1);
  });
  for (const [open, close] of pairs) {
    const from = head[unitOf[open] as number] as number;
    const to = last[head[unitOf[close] as number] as number] as number;
    if (weigh(from, to) > limit) continue;
    if (from !== to) join(from, to);
    whole.add(from);
  }

  // What touches a whole group comes with it: another whole group, or the rest of a hyphenated word.
  const touches = (i: number) => {
    const a = all[(units[i] as Unit).last] as Cluster;
    const b = all[(units[i + 1] as Unit).first] as Cluster;
    if (units[i + 1]?.gap !== 'none' || a.kind === 'free' || b.kind === 'free') return false;
    const [left, right] = [head[i] as number, i + 1];
    if (a.kind === 'close' && b.kind === 'open') return whole.has(left) && whole.has(right);
    return whole.has(left) || whole.has(right);
  };
  for (let i = 0; i + 1 < units.length; i++) {
    if (last[head[i] as number] !== i || !touches(i)) continue;
    const from = head[i] as number;
    const to = last[i + 1] as number;
    if (weigh(from, to) > limit) continue;
    join(from, to);
    whole.add(from);
  }

  const bracketed = new Set<number>();
  all.forEach((c, i) => {
    if (c.kind === 'open' || c.kind === 'close') bracketed.add(unitOf[i] as number);
  });
  const spans: Span[] = [];
  for (let i = 0; i < units.length; i = (last[i] as number) + 1) {
    const to = last[i] as number;
    const alone = to === i && weigh(i, i) <= Math.max(limit, TOGETHER_LIMIT);
    if (to === i && !(alone && bracketed.has(i))) continue;
    spans.push({
      start: (all[(units[i] as Unit).first] as Cluster).start,
      end: (all[(units[to] as Unit).last] as Cluster).end,
    });
  }
  return spans;
}

/**
 * Where a column that starts at `lineStart` ends, given where a line breaker would end it:
 * before the span that `suggested` falls inside, or at `suggested` where it falls in none.
 * A span that begins the column is longer than it: it is broken where the line breaker said.
 */
export function adjustBreak(spans: readonly Span[], lineStart: number, suggested: number): number {
  let low = 0;
  let high = spans.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((spans[middle] as Span).end <= suggested) low = middle + 1;
    else high = middle;
  }
  const span = spans[low];
  return span && span.start < suggested && span.start > lineStart ? span.start : suggested;
}
