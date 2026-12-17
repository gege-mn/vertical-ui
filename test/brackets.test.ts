import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adjustBreak, unbreakableSpans } from '../src/brackets.js';
import { defaultPolicy, groupRuns, standsUpright } from '../src/runs.js';

interface Fixture {
  spans: { name: string; text: string; limit: number; spans: [number, number][] }[];
  breaks: {
    name: string;
    text: string;
    limit: number;
    lineStart: number;
    suggested: number;
    expected: number;
  }[];
  orientation: { character: string; codePoint: string; vo: string; stands: boolean }[];
}
const fixture: Fixture = JSON.parse(
  readFileSync(new URL('../spec/fixtures/brackets.json', import.meta.url), 'utf8'),
);

const NOM = '\u1828\u1823\u182E';
const ULUS = '\u1824\u182F\u1824\u1830';
const MVS_UN = '\u180E\u1824\u1828';
const OPENING = /[([{\u00AB\u201C\u300A\u300C\uFF08]/;
const CLOSING = /[)\]}\u00BB\u201D\u300B\u300D\uFF09]/;

describe('unbreakableSpans', () => {
  it.each(fixture.spans)('$name', ({ text, limit, spans }) => {
    expect(unbreakableSpans(text, limit).map((s) => [s.start, s.end])).toEqual(spans);
  });

  it('reads a long line of brackets in a time that grows with the line', () => {
    const started = performance.now();
    for (const line of ['()', '( ', ' )', ' )a(', '(1) ', '\u300A \u300B']) {
      const spans = unbreakableSpans(line.repeat(20_000));
      for (const { start, end } of spans) expect(end - start).toBeLessThanOrEqual(60);
    }
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

/** A breaker as careless as the real ones: it breaks after any space, beside any ideograph and after a closing bracket. */
function columnsOf(text: string, room: number): string[] {
  const spans = unbreakableSpans(text);
  const may = (i: number) =>
    i === text.length ||
    / |\u3000/.test(text[i - 1] as string) ||
    /\p{Script=Han}/u.test((text[i - 1] as string) + text[i]) ||
    (CLOSING.test(text[i - 1] as string) && !/\u180E/.test(text[i] as string));
  const columns: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + room, text.length);
    while (end > start && !may(end)) end--;
    if (end === start) end = Math.min(start + room, text.length);
    end = adjustBreak(spans, start, end);
    columns.push(text.slice(start, end).trim());
    start = end;
  }
  return columns;
}

describe('adjustBreak', () => {
  it.each(fixture.breaks)('$name', ({ text, limit, lineStart, suggested, expected }) => {
    expect(adjustBreak(unbreakableSpans(text, limit), lineStart, suggested)).toBe(expected);
  });

  it.each(
    fixture.spans.filter(
      (c) => c.limit === 14 && !/\n|https|\u00BB\u1828|\u300A[^\u300B]*$/.test(c.text),
    ),
  )('strands no bracket at any column length: $name', ({ text }) => {
    const longest = Math.max(0, ...unbreakableSpans(text).map((s) => s.end - s.start));
    for (let room = Math.max(longest, 8) + 1; room <= text.length + 1; room++) {
      const columns = columnsOf(text, room);
      columns.slice(0, -1).forEach((c) => {
        expect(c.at(-1)).not.toMatch(OPENING);
      });
      columns.slice(1).forEach((c) => {
        expect(c[0]).not.toMatch(CLOSING);
      });
    }
  });
});

describe('standsUpright', () => {
  it.each(fixture.orientation)('$codePoint is $vo', ({ character, stands }) => {
    expect(standsUpright(character)).toBe(stands);
  });
});

describe('groupRuns', () => {
  const text = `${NOM} \u300A ${NOM} 12 \u300B${MVS_UN} ${ULUS}`;

  it('puts a group in one piece, its runs turned as they would be outside it', () => {
    expect(groupRuns(text)).toEqual([
      { together: false, runs: [{ text: `${NOM} `, orientation: 'native' }] },
      {
        together: true,
        runs: [
          { text: `\u300A ${NOM} `, orientation: 'native' },
          { text: '12', orientation: 'combine' },
          { text: ` \u300B${MVS_UN}`, orientation: 'native' },
        ],
      },
      { together: false, runs: [{ text: ` ${ULUS}`, orientation: 'native' }] },
    ]);
  });

  it('turns brackets by hand when asked, and keeps a connector with its suffix', () => {
    const [, group] = groupRuns(text, { ...defaultPolicy, brackets: 'sideways' });
    expect(group?.runs.filter((r) => r.orientation === 'sideways').map((r) => r.text)).toEqual([
      '\u300A',
      '\u300B',
    ]);
    expect(group?.runs.at(-1)).toEqual({ text: MVS_UN, orientation: 'native' });
  });

  it.each(fixture.spans)('reassembles the source exactly: $name', ({ text: source, limit }) => {
    const groups = groupRuns(source, { ...defaultPolicy, uprightLatin: 3 }, limit);
    expect(groups.flatMap((g) => g.runs.map((r) => r.text)).join('')).toBe(source);
    const held = groups.filter((g) => g.together).map((g) => g.runs.map((r) => r.text).join(''));
    expect(held).toEqual(unbreakableSpans(source, limit).map((s) => source.slice(s.start, s.end)));
  });
});
