import { describe, expect, it } from 'vitest';
import { orderColumns } from '../../src/lib/pdf/columns';
import { buildLines } from '../../src/lib/pdf/lines';
import type { Line, TextRun } from '../../src/lib/pdf/types';

const PAGE = 400;

const line = (text: string, x: number, y: number, width: number): Line => ({
  text, x, y, width, size: 10, bold: false, page: 1, column: 0, runCount: 1, maxGap: 0, markers: [],
});
const run = (text: string, x: number, y: number, width: number, size = 10): TextRun =>
  ({ text, x, y, width, size, bold: false });

/** `count` lines from `top` down, 12 units apart, named "L1", "L2" and so on. */
const stack = (name: string, x: number, width: number, count: number, top = 500) =>
  Array.from({ length: count }, (_, i) => line(`${name}${i + 1}`, x, top - i * 12, width));
const runs = (name: string, x: number, width: number, count: number, top = 500) =>
  Array.from({ length: count }, (_, i) => run(`${name}${i + 1}`, x, top - i * 12, width));

const names = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
const read = (lines: Line[]) => lines.map((l) => l.text);
const columnsOf = (lines: Line[]) => lines.map((l) => l.column);

describe('orderColumns', () => {
  it('reads one column from top to bottom', () => {
    const ordered = orderColumns(stack('L', 50, 300, 8).reverse(), PAGE);
    expect(read(ordered)).toEqual(names('L', 8));
    expect(columnsOf(ordered)).toEqual(Array(8).fill(0));
  });

  it('reads a title across both columns, then the left column, then the right', () => {
    const page = [
      // The right column's baselines fall between the left's.
      ...stack('R', 210, 150, 8, 493),
      ...stack('L', 40, 150, 8, 500),
      line('Title', 60, 540, 280),
    ];
    const ordered = orderColumns(page, PAGE);
    expect(read(ordered)).toEqual(['Title', ...names('L', 8), ...names('R', 8)]);
    expect(columnsOf(ordered)).toEqual([-1, ...Array(8).fill(0), ...Array(8).fill(1)]);
  });

  it('separates columns whose lines share baselines', () => {
    const built = buildLines([
      run('Title', 60, 540, 280), ...runs('L', 40, 150, 6), ...runs('R', 210, 150, 6),
    ], 3);
    const ordered = orderColumns(built, PAGE);
    expect(read(ordered)).toEqual(['Title', ...names('L', 6), ...names('R', 6)]);
    expect(columnsOf(ordered)).toEqual([-1, ...Array(6).fill(0), ...Array(6).fill(1)]);
    expect(ordered[1]).toMatchObject({ x: 40, width: 150, page: 3, runCount: 1, maxGap: 0 });
    expect(ordered[7]).toMatchObject({ x: 210, width: 150, page: 3 });
  });

  it('reads three columns in order', () => {
    const built = buildLines([...runs('A', 30, 100, 7), ...runs('B', 150, 100, 7), ...runs('C', 270, 100, 7)], 1);
    const ordered = orderColumns(built, PAGE);
    expect(read(ordered)).toEqual([...names('A', 7), ...names('B', 7), ...names('C', 7)]);
    expect(columnsOf(ordered)).toEqual([...Array(7).fill(0), ...Array(7).fill(1), ...Array(7).fill(2)]);
  });

  it('reads a line across the columns where it stands', () => {
    const built = buildLines([
      ...runs('L', 40, 150, 6), ...runs('R', 210, 150, 6),
      run('Across', 40, 420, 320),
      ...runs('M', 40, 150, 6, 400), ...runs('S', 210, 150, 6, 400),
      run('Foot', 100, 320, 200),
    ], 1);
    expect(read(orderColumns(built, PAGE))).toEqual([
      ...names('L', 6), ...names('R', 6), 'Across', ...names('M', 6), ...names('S', 6), 'Foot',
    ]);
  });

  it('finds the columns under a summary set across the page', () => {
    const summary = runs('S', 40, 320, 8, 590);
    const ordered = orderColumns(buildLines([...summary, ...runs('L', 40, 150, 15, 480), ...runs('R', 210, 150, 15, 480)], 1), PAGE);
    expect(read(ordered)).toEqual([...names('S', 8), ...names('L', 15), ...names('R', 15)]);
  });

  it('separates a last page whose right column is short', () => {
    const built = buildLines([...runs('L', 40, 150, 8), ...runs('R', 210, 150, 2)], 1);
    expect(read(orderColumns(built, PAGE))).toEqual([...names('L', 8), ...names('R', 2)]);
  });

  it('keeps a line that only pokes into the gutter in its own column', () => {
    const left = runs('L', 40, 150, 12);
    left[4] = run('L5', 40, left[4]!.y, 161);
    const ordered = orderColumns(buildLines([...left, ...runs('R', 210, 150, 12)], 1), PAGE);
    expect(read(ordered)).toEqual([...names('L', 12), ...names('R', 12)]);
  });

  it('puts a centred page number after the columns', () => {
    const built = buildLines([...runs('L', 40, 150, 12), ...runs('R', 210, 150, 12), run('17', 195, 30, 10)], 1);
    const ordered = orderColumns(built, PAGE);
    expect(ordered.at(-1)).toMatchObject({ text: '17', column: -1 });
  });

  it('keeps the rows of a table whole', () => {
    const grid = (top: number) => [0, 1, 2].flatMap((i) =>
      [run(`a${i}`, 50, top - i * 12, 20), run(`b${i}`, 150, top - i * 12, 20), run(`c${i}`, 300, top - i * 12, 20)]);
    const amongText = orderColumns(buildLines([...runs('L', 50, 300, 5), ...grid(420)], 1), PAGE);
    expect(read(amongText)).toEqual([...names('L', 5), 'a0 b0 c0', 'a1 b1 c1', 'a2 b2 c2']);
    const alone = orderColumns(buildLines(grid(500), 1), PAGE);
    expect(read(alone)).toEqual(['a0 b0 c0', 'a1 b1 c1', 'a2 b2 c2']);
    expect(alone[0]).toMatchObject({ column: 0, runCount: 3, maxGap: 130 });
  });

  it("keeps a speaker's name with the speech beside it", () => {
    const page = [0, 1, 2, 3, 4].flatMap((i) => [run(`NAME${i}`, 50, 500 - i * 24, 40), run(`speech${i}`, 120, 500 - i * 24, 230)]);
    expect(read(orderColumns(buildLines(page, 1), PAGE))).toEqual([0, 1, 2, 3, 4].map((i) => `NAME${i} speech${i}`));
  });

  it('keeps contents entries with their page numbers', () => {
    const page = [0, 1, 2, 3].flatMap((i) => [run(`Chapter${i}`, 50, 500 - i * 14, 120), run(`${i}9`, 300, 500 - i * 14, 10)]);
    expect(read(orderColumns(buildLines(page, 1), PAGE))).toEqual([0, 1, 2, 3].map((i) => `Chapter${i} ${i}9`));
  });

  it('hands back nothing for an empty page', () => {
    expect(orderColumns([], PAGE)).toEqual([]);
  });
});
