import type { DropReason } from '../book/types';
import type { DocStats } from './stats';
import type { Line } from './types';

/** The margins where headers, footers and page numbers stand, as shares of the page height. */
const MARGIN = 0.15;
const OUTER_MARGIN = 0.1;

/** A line this many times the body size is a heading, wherever it stands. */
const LARGE = 1.25;
/** A footnote is at most this many times the body size. */
const SMALL = 0.85;

const PAGE_NUMBER = /^(page\s+)?(\d+|[ivxlcdm]+)$/i;
const PAGE_OF_PAGES = /^(page\s+)?\d+\s*(of|\/)\s*\d+$/i;

/** The text with its numbers masked, so that "Page 3 of 10" and "Page 4 of 10" are the same. */
const keyOf = (text: string) =>
  text.toLowerCase().replace(/\b[ivxlcdm]+\b|\d+/g, '#').replace(/\s+/g, ' ').trim();

interface MarginLine { line: Line; page: number; zone: 'header' | 'footer'; key: string; slot: string; isNumber: boolean }

/** The lines in the margins of one page. */
function marginLines({ lines, height }: { lines: Line[]; height: number }, page: number, stats: DocStats): MarginLine[] {
  return lines.flatMap((line) => {
    const zone = line.y >= (1 - MARGIN) * height ? 'header' : line.y <= MARGIN * height ? 'footer' : undefined;
    if (!zone || line.size >= LARGE * stats.bodySize) return [];

    // Near the body text, a number only counts as a page number if it stands clear of it.
    const toBody = (other: Line) => (zone === 'header' ? line.y - other.y : other.y - line.y);
    const outermost = Math.min(line.y, height - line.y) <= OUTER_MARGIN * height;
    const standsClear = outermost || !lines.some((other) => toBody(other) > 0 && toBody(other) <= 1.4 * stats.lineGap);

    return [{
      line,
      page,
      zone,
      key: `${zone} ${keyOf(line.text)}`,
      slot: `${zone} ${Math.round(line.y / 2)} ${Math.round(line.size * 2)}`,
      isNumber: standsClear && PAGE_NUMBER.test(line.text),
    }];
  });
}

function groupBy<T>(items: T[], keyFor: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(keyFor(item));
    if (group) group.push(item);
    else groups.set(keyFor(item), [item]);
  }
  return groups;
}

const shareColumn = (a: Line, b: Line) => a.column === b.column || a.column === -1 || b.column === -1;

/** Finds what a page prints around its text: running headers and footers, page numbers and footnotes. */
export function markFurniture(pages: { lines: Line[]; height: number }[], stats: DocStats): Map<Line, DropReason> {
  const reasons = new Map<Line, DropReason>();
  const margins = pages.flatMap((page, i) => marginLines(page, i, stats));
  const common = Math.max(3, 0.25 * pages.length);
  const pagesOf = (group: MarginLine[]) => new Set(group.map((entry) => entry.page)).size;

  for (const { line, isNumber } of margins) if (isNumber) reasons.set(line, 'page-number');

  const repeated = [...groupBy(margins, (entry) => entry.key).values()].filter((group) => pagesOf(group) >= common);
  // A chapter's title used as a running head changes with the chapter, but always stands in the same place.
  const slots = [...groupBy(margins, (entry) => entry.slot).values()].filter((group) =>
    pagesOf(group) >= common && new Set(group.map((entry) => entry.key)).size <= pagesOf(group) / 2);
  for (const { line, zone } of [...repeated, ...slots].flat()) if (!reasons.has(line)) reasons.set(line, zone);

  for (const { line } of margins) if (!reasons.has(line) && PAGE_OF_PAGES.test(line.text)) reasons.set(line, 'page-number');

  for (const { lines } of pages) {
    const left = lines.filter((line) => !reasons.has(line));
    const body = left.filter((line) => line.size > SMALL * stats.bodySize);
    for (const line of left) {
      if (line.size > SMALL * stats.bodySize) continue;
      const column = body.filter((other) => shareColumn(other, line));
      if (column.length > 0 && column.every((other) => other.y > line.y)) reasons.set(line, 'footnote');
    }
  }
  return reasons;
}
