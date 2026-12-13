import { describe, expect, it } from 'vitest';
import { markExtras } from '../../src/lib/pdf/extras';
import type { Line } from '../../src/lib/pdf/types';
import { stack } from '../helpers/pdf-lines';

const STATS = { bodySize: 11, lineGap: 14 };
const BODY = ['Nobody moved for some time after that, and nobody', 'thought of going home until the fire had gone down.'];

/** Lists what each marked line says and why. */
const marked = (lines: Line[]) => {
  const reasons = markExtras(lines, STATS);
  return lines.filter((l) => reasons.has(l)).map((l) => [l.text, reasons.get(l)]);
};
const isMarked = (text: string, opts: Partial<Line> = {}) => marked(stack([...BODY, [text, { gap: 28, ...opts }]])).length > 0;

describe('captions', () => {
  it('drops every line of one, and stops at the text below', () => {
    expect(marked(stack([
      ...BODY, ['Figure 3. A chart of the lamps in old houses, by the', { gap: 28 }], ['year in which they were lit.', { width: 130 }],
      ['The fire was out by then.', { gap: 28 }],
    ]))).toEqual([['Figure 3. A chart of the lamps in old houses, by the', 'caption'], ['year in which they were lit.', 'caption']]);
  });

  it('stops after a short line', () => {
    expect(marked(stack([...BODY, ['Figure 3. A chart of lamps.', { gap: 28, width: 130 }], ...BODY]))).toEqual([['Figure 3. A chart of lamps.', 'caption']]);
  });

  it('stops where the type changes', () => {
    const small = { size: 9 };
    expect(marked(stack([
      ['Table 2: Lamps by the year in which they were first lit, for', small], ['every house in the village', { ...small, gap: 11 }], ...BODY,
    ])).map(([, why]) => why)).toEqual(['caption', 'caption']);
  });

  it('knows the ways captions begin', () => {
    for (const text of [
      'Figure 3. A chart', 'FIGURE 12', 'Fig. 2.1: Lamps', 'Fig 4 | Lamps', 'Figure A1. Lamps', 'Table II. Lamps by Year', 'Table 5 Lamps by Year',
      'Plate 4 — The Hall', 'Chart 3 (continued)', 'Illustration 7. “The Hall”',
    ]) expect(isMarked(text), text).toBe(true);
  });

  it('keeps sentences and headings that begin with the same words', () => {
    for (const text of [
      'Figure 3 shows that the lamps were lit.', 'Table 2, which lists them, is long.', 'Fig. 3 in the last chapter', 'Figure It Out',
      'Table manners', 'Plates 4 and 5 were broken.', 'Chart your own course',
    ]) expect(isMarked(text), text).toBe(false);
    expect(isMarked('Plate 4. The Hall', { size: 18 })).toBe(false);
  });

  it('keeps a line inside a paragraph that happens to begin with one', () => {
    expect(marked(stack(['The years in which they were lit can be seen in', 'Figure 3. By then the fire was out, and nobody', 'was awake.']))).toEqual([]);
  });

  it('drops a caption set narrower than its column', () => {
    expect(marked(stack([
      ...BODY, ['Figure 3. A chart of lamps', { x: 110, width: 180, gap: 28 }], ['in old houses, by the year', { x: 114, width: 172 }],
      ['they were lit', { x: 160, width: 80 }], ['The fire was out by then.', { gap: 28 }],
    ])).map(([text]) => text)).toEqual(['Figure 3. A chart of lamps', 'in old houses, by the year', 'they were lit']);
  });

  it('drops a narrow caption whose lines share their left edge', () => {
    expect(marked(stack([
      ...BODY, ['Figure 3. A chart of lamps', { x: 110, width: 180, gap: 28 }], ['by the year', { x: 110, width: 70 }], ['The fire was out by then.', { gap: 28 }],
    ])).map(([text]) => text)).toEqual(['Figure 3. A chart of lamps', 'by the year']);
  });

  it('drops the title under a label that stands alone', () => {
    expect(marked(stack([...BODY, ['TABLE IV', { gap: 28, width: 50 }], ['Lamps by Year', { width: 80 }], ['The fire was out.', { gap: 28 }]])))
      .toEqual([['TABLE IV', 'caption'], ['Lamps by Year', 'caption']]);
  });
});

describe('tables', () => {
  const row = { cells: 3, maxGap: 60 };

  it('drops three rows or more, and keeps two', () => {
    expect(marked(stack([...BODY, ['Year Lamps Houses', { ...row, gap: 28 }], ['1840 12 4', row], ['1850 20 7', row], ['The fire was out.', { gap: 28 }]])))
      .toEqual([['Year Lamps Houses', 'table'], ['1840 12 4', 'table'], ['1850 20 7', 'table']]);
    expect(marked(stack([...BODY, ['Name Date Place', row], ['Ann Lee 1840 London', row], 'The fire was out.']))).toEqual([]);
  });

  it('takes the lines that wrapped cells leave between rows', () => {
    const cell = { x: 150, width: 90 };
    expect(marked(stack([
      ...BODY, ['1840 A lamp of brass 4', row], ['with a glass shade', cell], ['1850 A lamp of tin', row], ['painted green, and', cell], ['a wick', { ...cell, width: 30 }],
      ['1860 None 0', row], 'The fire was out.',
    ])).map(([text]) => text)).toEqual(['1840 A lamp of brass 4', 'with a glass shade', '1850 A lamp of tin', 'painted green, and', 'a wick', '1860 None 0']);
  });

  it('carries on to the next page', () => {
    expect(marked([...stack([['Year Lamps Houses', row], ['1840 12 4', row]], { y: 60 }), ...stack([['1850 20 7', row]], { page: 2 })])).toHaveLength(3);
  });

  it('needs its rows close together', () => {
    const rows: [string, Partial<Line>][] = [['1840 12 4', row], ['1850 20 7', row]];
    const short: [string, Partial<Line>] = ['a short line', { width: 60 }];
    expect(marked(stack([rows[0]!, short, rows[1]!]))).toEqual([]);
    expect(marked(stack([...rows, short, short, short, rows[0]!]))).toEqual([]);
    expect(marked(stack([...rows, BODY[0]!, rows[0]!]))).toEqual([]);
  });

  it('keeps speeches set beside the names of their speakers', () => {
    const speech = { cells: 2, maxGap: 40 };
    expect(marked(stack([['HAMLET Who is there?', speech], ['GHOST Nobody.', speech], ['HAMLET Then go home.', speech], ['GHOST I am home.', speech]]))).toEqual([]);
  });

  it('keeps loosely set lines of text', () => {
    const loose = { cells: 4, maxGap: 15 };
    expect(marked(stack([['nobody moved for', loose], ['some time after', loose], ['that, and nobody', loose]]))).toEqual([]);
  });

  it('drops contents lines that lead to a page number', () => {
    expect(marked(stack(['1 Basic Features . . . . . . . . 5', 'Preface.........xii', '. . . . . . . . 26', 'Wait.....', 'He counted ... 5'])))
      .toEqual([['1 Basic Features . . . . . . . . 5', 'table'], ['Preface.........xii', 'table'], ['. . . . . . . . 26', 'table']]);
  });
});

describe('equations', () => {
  const display = { x: 150, width: 80, gap: 24 };

  it('drops lines that are mostly signs', () => {
    expect(isMarked('(x + 1)² = x² + 2x + 1')).toBe(true);
    expect(isMarked('∑ 1/n² = π²/6', display)).toBe(true);
  });

  it('drops one set apart from the text, whatever its share of letters', () => {
    for (const text of ['E = mc² × 2', 'y = mx + b', 'f(x) = sin(x) + cos(x)', 'a = b + c (3)']) expect(isMarked(text, display), text).toBe(true);
  });

  it('keeps the end of a sentence, and a title, that hold little else', () => {
    expect(marked(stack(['All of the programs in this book are written in', ['C++.', { width: 25 }], ['The next chapter is not.', { gap: 28 }]]))).toEqual([]);
    expect(isMarked('C++', { size: 18 })).toBe(false);
  });

  it('keeps sentences with a sign in them', () => {
    expect(isMarked('so y = mx + b')).toBe(false);
    expect(isMarked('The total was 5 + 3 = 8 lamps.', display)).toBe(false);
    expect(isMarked('Let f = g + h be as in (3).', { x: 66 })).toBe(false);
  });

  it('keeps plain sums, which can be read aloud', () => {
    expect(isMarked('2 + 2 = 5', display)).toBe(false);
  });

  it('takes the parts of a fraction with it', () => {
    const part = (x: number, gap: number) => ({ x, width: 12, gap });
    expect(marked(stack([
      'The share of the lamps that were lit is then', ['n', part(190, 20)], ['p =', part(160, 7)], ['2m', part(192, 7)], ['where n counts the lamps.', { gap: 20 }],
    ]))).toEqual([['n', 'equation'], ['p =', 'equation'], ['2m', 'equation']]);
  });

  it('leaves what else stands near one', () => {
    const near = (text: string, opts: Partial<Line> & { gap?: number }) =>
      marked(stack([...BODY, ['y = mx + b', display], [text, opts]])).map(([marked]) => marked);
    const setIn = { x: 66, width: 12 };
    expect(near('“So.”', { ...setIn, gap: 28 })).toEqual(['y = mx + b']);
    const nextPage = stack([['“So.”', setIn], ...BODY], { page: 2 });
    expect(marked([...stack([...BODY, ['y = mx + b', display]]), ...nextPage])).toEqual([['y = mx + b', 'equation']]);
    expect(near('for all n', setIn)).toEqual(['y = mx + b']);
    expect(near('so', { width: 12 })).toEqual(['y = mx + b']);
    expect(near('IV', { x: 190, width: 20, size: 18 })).toEqual(['y = mx + b']);
  });
});
