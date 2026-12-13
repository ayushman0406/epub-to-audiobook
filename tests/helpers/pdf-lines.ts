import type { Line } from '../../src/lib/pdf/types';

/** A full line of 11-unit body text on a 400 × 600 page with margins of 50. */
export const line = (text: string, opts: Partial<Line> = {}): Line => ({
  text, x: 50, y: 500, width: 300, size: 11, bold: false, page: 1, column: 0, runCount: 1, maxGap: 0, markers: [], ...opts,
});

/** Lines set one under another, 14 units apart. `gap` on a line is its distance from the line above. */
export function stack(lines: (string | [text: string, opts: Partial<Line> & { gap?: number }])[], opts: Partial<Line> = {}): Line[] {
  let y = opts.y ?? 500;
  return lines.map((entry, i) => {
    const [text, { gap = 14, ...own }] = typeof entry === 'string' ? [entry, {}] : entry;
    if (i > 0) y -= gap;
    return line(text, { ...opts, ...own, y });
  });
}
