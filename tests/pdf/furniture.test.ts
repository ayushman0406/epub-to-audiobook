import { describe, expect, it } from 'vitest';
import { markFurniture } from '../../src/lib/pdf/furniture';
import { docStats } from '../../src/lib/pdf/stats';
import type { Line } from '../../src/lib/pdf/types';
import { line, stack } from '../helpers/pdf-lines';

const STATS = { bodySize: 11, lineGap: 14 };
const TOP = 560;
const FOOT = 30;

// Digits are masked when lines are compared, so each page's text differs in words.
const SUBJECTS = ['the harbour', 'the lamp', 'a letter', 'the winter', 'her brother', 'the orchard', 'a journey', 'the clock', 'an island', 'the rain'];
const body = (page: number, opts: Partial<Line> = {}) =>
  stack(['first', 'then', 'again', 'last'].map((word) => `Of ${SUBJECTS[page - 1]} he ${word} said nothing.`), { page, ...opts });

/** Marks a document given as the lines on each page, and lists what each marked line says and why. */
function marked(pages: Line[][], height = 600): [string, string][] {
  const reasons = markFurniture(pages.map((lines) => ({ lines, height })), STATS);
  return pages.flat().flatMap((l) => (reasons.has(l) ? [[l.text, reasons.get(l)!] as [string, string]] : []));
}

describe('docStats', () => {
  it('takes the size and line step most of the text is set in', () => {
    const pages = [1, 2].map((page) => [
      line('A Title', { page, size: 24, y: 560 }),
      ...body(page),
      ...stack(['a note', 'in small type'], { page, size: 8, y: 80 }),
    ]);
    expect(docStats(pages)).toEqual({ bodySize: 11, lineGap: 14 });
  });

  it('goes by how much text there is, not by how many lines', () => {
    const notes = stack(Array.from({ length: 12 }, (_, i): [string, { gap: number }] => [`${i}`, { gap: 9 }]), { size: 8, y: 300 });
    expect(docStats([[...body(1), ...notes]])).toEqual({ bodySize: 11, lineGap: 14 });
  });

  it('measures line steps inside a column, not from one to the next', () => {
    const page = [...stack(['a', 'b', 'c'], { y: 500 }), ...stack(['d', 'e', 'f'], { y: 493, column: 1 })];
    expect(docStats([page]).lineGap).toBe(14);
  });

  it('guesses the step when there is nothing to measure', () => {
    expect(docStats([[line('Alone', { size: 10 })]])).toEqual({ bodySize: 10, lineGap: 12 });
    expect(docStats([])).toEqual({ bodySize: 0, lineGap: 0 });
  });
});

describe('running headers and footers', () => {
  it('drops a repeated title, and chapter titles that take its place', () => {
    const heads = [undefined, 'THE TEST NOVEL', 'A Chapter Title', 'THE TEST NOVEL', 'A Chapter Title', 'THE TEST NOVEL'];
    const pages = heads.map((text, i) => [...(text ? [line(text, { page: i + 1, y: TOP, size: 9 })] : []), ...body(i + 1)]);
    expect(marked(pages)).toEqual(heads.filter((t) => t !== undefined).map((t) => [t, 'header']));
  });

  it('drops a repeated header that stands a little higher or lower on each page', () => {
    const pages = [1, 2, 3, 4].map((page) => [line('THE TEST NOVEL', { page, y: TOP - page * 5 }), ...body(page)]);
    expect(marked(pages).map(([, why]) => why)).toEqual(Array(4).fill('header'));
  });

  it('drops a header that carries the page number', () => {
    const pages = [1, 2, 3, 4].map((page) => [line(`${page + 11} THE TEST NOVEL`, { page, y: TOP }), ...body(page)]);
    expect(marked(pages).map(([, why]) => why)).toEqual(Array(4).fill('header'));
  });

  it('drops footers that count pages', () => {
    const pages = Array.from({ length: 10 }, (_, i) => [...body(i + 1), line(`Page ${i + 1} of 10`, { page: i + 1, y: FOOT })]);
    expect(marked(pages)).toEqual(pages.map((_, i) => [`Page ${i + 1} of 10`, 'footer']));
  });

  it('reaches the headers of documents with deep margins', () => {
    // LaTeX's standard classes set headers 12.6% down a letter page, and page numbers 11.4% up.
    const pages = [1, 2, 3, 4].map((page) => [
      line('1 INTRODUCTION', { page, y: 692 }), ...body(page, { y: 660 }), line(String(page), { page, y: 90, x: 300, width: 5 }),
    ]);
    expect(marked(pages, 792)).toEqual(pages.flatMap((_, i) => [['1 INTRODUCTION', 'header'], [String(i + 1), 'page-number']]));
  });

  it('keeps a top line that only two pages of ten share', () => {
    const pages = Array.from({ length: 10 }, (_, i) =>
      [...(i === 2 || i === 6 ? [line('In the same place', { page: i + 1, y: TOP })] : []), ...body(i + 1)]);
    expect(marked(pages)).toEqual([]);
  });

  it('keeps body text that starts in the top margin of every page', () => {
    const pages = Array.from({ length: 8 }, (_, i) => body(i + 1, { y: TOP }));
    expect(marked(pages)).toEqual([]);
  });

  it('keeps a large heading, whatever it says and wherever it stands', () => {
    const pages = [1, 2, 3, 4].map((page) => [line('IV', { page, y: TOP, size: 24 }), ...body(page)]);
    expect(marked(pages)).toEqual([]);
  });
});

describe('page numbers', () => {
  it('drops a number that stands alone at the foot or the top', () => {
    expect(marked([[...body(1), line('17', { y: FOOT })]])).toEqual([['17', 'page-number']]);
    expect(marked([[...body(1), line('xii', { y: FOOT })]])).toEqual([['xii', 'page-number']]);
    expect(marked([[line('Page 9', { y: TOP }), ...body(1)]])).toEqual([['Page 9', 'page-number']]);
    expect(marked([[...body(1), line('Page 1 of 2', { y: FOOT })]])).toEqual([['Page 1 of 2', 'page-number']]);
  });

  it('keeps a number that ends a paragraph just above the margin', () => {
    const lines = stack(['It was the last summer before the war, and the', 'year was, as far as anyone could tell,', '1984'], { y: 98 });
    expect(marked([lines])).toEqual([]);
  });

  it('keeps a number in the middle of the page', () => {
    expect(marked([[...body(1), line('17', { y: 300 })]])).toEqual([]);
  });
});

describe('footnotes', () => {
  it('drops small type under the body text', () => {
    const lines = [...body(1), ...stack(['1 A note about the first line,', 'which runs on.'], { y: 90, size: 8 })];
    expect(marked([lines])).toEqual([['1 A note about the first line,', 'footnote'], ['which runs on.', 'footnote']]);
  });

  it('drops notes above a page number', () => {
    const lines = [...body(1), line('2 Another note.', { y: 80, size: 8 }), line('41', { y: FOOT })];
    expect(marked([lines])).toEqual([['2 Another note.', 'footnote'], ['41', 'page-number']]);
  });

  it('finds the notes under each column', () => {
    const lines = [
      ...body(1), line('1 Under the left column.', { y: 90, size: 8 }),
      // The right column runs on below the note.
      ...body(1, { column: 1, x: 220, y: 110 }),
    ];
    expect(marked([lines])).toEqual([['1 Under the left column.', 'footnote']]);
  });

  it('keeps small type above body text, and pages all in small type', () => {
    expect(marked([[...body(1), line('A small aside', { y: 430, size: 8 }), ...body(1, { y: 400 })]])).toEqual([]);
    expect(marked([body(1, { size: 8 })])).toEqual([]);
  });
});
