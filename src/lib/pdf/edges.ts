import { isBodySize } from './stats';
import type { Line } from './types';

/** Where the text of a column starts and stops. */
export interface Edges { left: number; right: number }

/** How far a paragraph's first line is pushed in, in type sizes. */
export const MIN_INDENT = 0.8;
export const MAX_INDENT = 6;

/** A line that stops this share of the column short of its right edge is the last of its paragraph. */
const SHORT = 0.15;

/** How far in from the left edge the line starts, in type sizes. */
export const indentOf = (line: Line, { left }: Edges) => (line.x - left) / line.size;

export const stopsShort = (line: Line, { left, right }: Edges) => right - (line.x + line.width) > SHORT * (right - left);

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** Finds the left and right edge of the column of text each line stands in. */
export function columnEdges(lines: Line[], bodySize: number): (line: Line) => Edges {
  const columns = new Map<string, Line[]>();
  const columnOf = (line: Line) => `${line.page}/${line.column}`;
  for (const line of lines) {
    if (!isBodySize(line, bodySize)) continue;
    const column = columns.get(columnOf(line));
    if (column) column.push(line);
    else columns.set(columnOf(line), [line]);
  }

  const edges = new Map<string, Edges>();
  const facing = new Map<string, Edges[]>();
  /** Margins can differ between left-hand and right-hand pages. */
  const sideOf = (line: Line) => `${line.page % 2}/${line.column}`;
  for (const [key, column] of columns) {
    // An edge is where several lines start or stop, so that one stray line doesn't move it.
    const enough = column.length < 4 ? 1 : Math.max(2, 0.1 * column.length);
    const settle = (values: number[]) =>
      values.find((value) => values.filter((other) => Math.abs(other - value) <= 0.3 * bodySize).length >= enough) ?? values[0]!;
    const own = {
      left: settle(column.map((line) => line.x).sort((a, b) => a - b)),
      right: settle(column.map((line) => line.x + line.width).sort((a, b) => b - a)),
    };
    edges.set(key, own);
    if (column.length >= 4) facing.set(sideOf(column[0]!), [...(facing.get(sideOf(column[0]!)) ?? []), own]);
  }

  const usual = new Map([...facing].map(([side, all]) => [side, {
    left: middle(all.map((e) => e.left)), right: middle(all.map((e) => e.right)),
  }]));
  for (const [key, column] of columns) {
    const own = edges.get(key)!;
    const other = usual.get(sideOf(column[0]!));
    if (!other) continue;
    // On a page where every line is indented, or every line is short, the other pages know better.
    if (own.left > other.left && own.left - other.left <= MAX_INDENT * bodySize) own.left = other.left;
    if (column.length < 4) own.right = Math.max(own.right, other.right);
  }
  return (line) => edges.get(columnOf(line)) ?? { left: line.x, right: line.x + line.width };
}
