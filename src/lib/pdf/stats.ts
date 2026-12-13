import type { Line } from './types';

/** What the body text of a document looks like. Everything else is judged against it. */
export interface DocStats {
  bodySize: number;
  /** The usual distance from one baseline to the next. */
  lineGap: number;
}

/** Type this many times the body size is a heading. */
const LARGE = 1.25;
/** A gap this many times the usual one sets two lines apart. */
const WIDE_GAP = 1.4;

export const isBodySize = (line: Line, bodySize: number) => Math.abs(line.size - bodySize) <= 0.1 * bodySize;

export const isLarge = ({ size }: { size: number }, stats: DocStats) => size >= LARGE * stats.bodySize;

/** Whether more than the usual space stands between two lines. Larger type is set with more. */
export const isWideGap = (above: Line, line: Line, stats: DocStats) =>
  above.y - line.y > WIDE_GAP * stats.lineGap * Math.max(1, line.size / stats.bodySize);

function median(entries: { value: number; weight: number }[]): number | undefined {
  const half = entries.reduce((sum, entry) => sum + entry.weight, 0) / 2;
  let passed = 0;
  for (const { value, weight } of [...entries].sort((a, b) => a.value - b.value)) {
    passed += weight;
    if (passed >= half) return value;
  }
  return undefined;
}

/** Measures a document from the lines on its pages. */
export function docStats(pages: Line[][]): DocStats {
  const bodySize = median(pages.flat().map((line) => ({ value: line.size, weight: line.text.length }))) ?? 0;
  const steps = pages.flatMap((lines) => lines.flatMap((line, i) => {
    const above = lines[i - 1];
    if (above?.column !== line.column || !isBodySize(above, bodySize) || !isBodySize(line, bodySize)) return [];
    return [{ value: above.y - line.y, weight: 1 }];
  }));
  return { bodySize, lineGap: median(steps) ?? 1.2 * bodySize };
}
