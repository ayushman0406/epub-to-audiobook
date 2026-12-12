import { lineFrom } from './lines';
import type { Line } from './types';

/** The narrowest gutter, in PDF units. */
const MIN_GUTTER = 12;
/** The widest word space, as a share of the type size. */
const WORD_SPACE = 0.6;
/** Gutters lie between these shares of the page width. */
const GUTTERS_FROM = 0.2;
const GUTTERS_TO = 0.8;
/** The share of a page's lines that may run across a gutter. */
const MAX_CROSSING = 0.25;
/** A column's usual line is at least this share of the page width. Table cells and page numbers are shorter. */
const MIN_LINE = 0.15;

interface Span { from: number; to: number }
interface Gutter extends Span { crossing: number }
/** Part of a line between two gutters, or across them when its column is -1. */
interface Piece extends Span { column: number }

/** Where the line has ink, with its word spaces closed up. */
function inkOf(line: Line): Span[] {
  const runs = line.runs?.filter((run) => run.text.trim() !== '') ?? [];
  if (runs.length === 0) return [{ from: line.x, to: line.x + line.width }];
  const spans: Span[] = [];
  for (const run of [...runs].sort((a, b) => a.x - b.x)) {
    const last = spans.at(-1);
    const to = run.x + run.width;
    if (last && run.x - last.to < WORD_SPACE * run.size) last.to = Math.max(last.to, to);
    else spans.push({ from: run.x, to });
  }
  return spans;
}

/** The upright strips that few lines cross. */
function quietStrips(ink: Span[][], pageWidth: number): Gutter[] {
  const [first, last] = [GUTTERS_FROM * pageWidth, GUTTERS_TO * pageWidth];
  const edges = [...new Set([first, last, ...ink.flat().flatMap((span) => [span.from, span.to])])]
    .filter((x) => x >= first && x <= last)
    .sort((a, b) => a - b);

  const strips: Gutter[] = [];
  let open: Gutter | undefined;
  for (let i = 1; i < edges.length; i++) {
    const [from, to] = [edges[i - 1]!, edges[i]!];
    const middle = (from + to) / 2;
    let crossing = 0;
    let beside = 0;
    for (const spans of ink) {
      if (spans.some((span) => span.from < middle && span.to > middle)) crossing += 1;
      else beside += Number(spans.some((span) => span.to <= middle)) + Number(spans.some((span) => span.from >= middle));
    }
    if (crossing >= MAX_CROSSING * (crossing + beside)) open = undefined;
    else if (open) Object.assign(open, { to, crossing: Math.min(open.crossing, crossing) });
    else strips.push((open = { from, to, crossing }));
  }
  return strips.filter((strip) => strip.to - strip.from >= MIN_GUTTER);
}

/** Cuts a line at every gutter it leaves blank. */
function cut(ink: Span[], gutters: Gutter[]): Piece[] {
  const parts: (Span & { first: number; last: number })[] = [];
  for (const span of ink) {
    // A line that pokes into a gutter belongs to the side it comes from. One inside the gutter belongs to neither.
    const right = gutters.filter((g) => span.from > g.from && span.to > g.to).length;
    const left = gutters.filter((g) => span.from < g.from && span.to < g.to).length;
    const [first, last] = [right, gutters.length - left];
    const before = parts.at(-1);
    if (before && first <= before.last) Object.assign(before, { to: span.to, last: Math.max(before.last, last) });
    else parts.push({ from: span.from, to: span.to, first, last });
  }
  return parts.map(({ from, to, first, last }) => ({ from, to, column: first === last ? first : -1 }));
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** Whether the gutters have a column of text on every side, rather than the cells of a table or a list of names. */
function separateText(ink: Span[][], gutters: Gutter[], pageWidth: number): boolean {
  const widths: number[][] = Array.from({ length: gutters.length + 1 }, () => []);
  for (const spans of ink) {
    for (const piece of cut(spans, gutters)) widths[piece.column]?.push(piece.to - piece.from);
  }
  return widths.every((column) => median(column) >= MIN_LINE * pageWidth);
}

function findGutters(ink: Span[][], pageWidth: number): Gutter[] {
  const strips = quietStrips(ink, pageWidth);
  const pairs = strips.flatMap((a, i) => strips.slice(i + 1).map((b) => [a, b]));
  const crossing = (set: Gutter[]) => set.reduce((sum, g) => sum + g.crossing, 0);
  const width = (set: Gutter[]) => set.reduce((sum, g) => sum + g.to - g.from, 0);
  const best = (sets: Gutter[][]) => sets
    .filter((set) => separateText(ink, set, pageWidth))
    .sort((a, b) => crossing(a) - crossing(b) || width(b) - width(a))[0];
  return best(pairs) ?? best(strips.map((strip) => [strip])) ?? [];
}

/**
 * Finds up to three columns and puts a page's lines in reading order. Lines that share a baseline across a gutter
 * come apart there. A line across the columns is read where it stands: after what is above it in every column.
 */
export function orderColumns(lines: Line[], pageWidth: number): Line[] {
  const ink = lines.map(inkOf);
  const gutters = findGutters(ink, pageWidth);

  const across: Line[] = [];
  let waiting: Line[] = [];
  lines.forEach((line, i) => {
    const pieces = cut(ink[i]!, gutters);
    for (const { from, to, column } of pieces) {
      const own = pieces.length === 1 ? line : lineFrom((line.runs ?? []).filter((run) => {
        const middle = run.x + run.width / 2;
        return middle >= from && middle <= to;
      }), line.page);
      if (!own) continue;
      const { runs: _, ...rest } = own;
      (column === -1 ? across : waiting).push({ ...rest, column });
    }
  });

  waiting.sort((a, b) => a.column - b.column || b.y - a.y || a.x - b.x);
  across.sort((a, b) => b.y - a.y);
  const ordered: Line[] = [];
  for (const line of across) {
    ordered.push(...waiting.filter((other) => other.y > line.y), line);
    waiting = waiting.filter((other) => other.y <= line.y);
  }
  return [...ordered, ...waiting];
}
