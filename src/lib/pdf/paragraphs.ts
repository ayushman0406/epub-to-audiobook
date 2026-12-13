import { isChapterLabel } from '../book/chapter-label';
import { isDinkus } from '../book/scene-break';
import type { Block } from '../book/types';
import { isBodySize, type DocStats } from './stats';
import type { Line } from './types';

/** A block and the page it starts on. Headings carry their type size. */
export type PdfBlock = Block & { page: number; size?: number };

/** Type this many times the body size is a heading. */
const LARGE = 1.25;
/** A longer passage in larger type is an introduction, not a heading. */
const MAX_HEADING_WORDS = 30;
const MAX_BOLD_WORDS = 12;

/** A gap this many times the usual one starts a paragraph. */
const WIDE_GAP = 1.4;
/** How far a paragraph's first line is pushed in, in type sizes. */
const MIN_INDENT = 0.8;
const MAX_INDENT = 6;
/** A line that stops this share of the column short of its right edge is the last of its paragraph. */
const SHORT = 0.15;

/** Where a page can end without its last sentence running on. */
const ENDED = /[.!?…:"'”’»)\]}]$/u;
const SENTENCE_END = /[.!?…:]["'”’»)\]}]*$/u;
const STARTS_LOWER = /^\p{Ll}/u;
const BULLET = /^[•◦▪‣⁃●○■□◆➢✓]/u;
const SPLIT_WORD = /[\p{L}\p{N}][-\u00ad\u2010]$/u;

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Joins two lines of one paragraph, and the halves of a word split between them. */
function join(text: string, next: string): string {
  if (!SPLIT_WORD.test(text)) return `${text} ${next}`;
  return text.slice(0, -1) + (STARTS_LOWER.test(next) ? '' : '-') + next;
}

interface Edges { left: number; right: number }

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** Finds the left and right edge of the column of text each line stands in. */
function columnEdges(lines: Line[], bodySize: number): (line: Line) => Edges {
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

/**
 * Rebuilds headings, paragraphs and scene breaks from the lines that are left once the page furniture is gone.
 * The lines of each page come in reading order.
 */
export function toBlocks(pages: Line[][], stats: DocStats): PdfBlock[] {
  const lines = pages.flat();
  const edgesOf = columnEdges(lines, stats.bodySize);
  const isLarge = (line: Line) => line.size >= LARGE * stats.bodySize;
  const letters = (some: Line[]) => some.reduce((sum, line) => sum + line.text.length, 0);
  const allBold = letters(lines.filter((line) => line.bold)) > letters(lines) / 2;

  const stopsShort = (line: Line) => {
    const { left, right } = edgesOf(line);
    return right - (line.x + line.width) > SHORT * (right - left);
  };
  /** A bold line that could be a heading. One that fills its line is more likely part of a bold passage. */
  const isBoldTitle = (line: Line) => line.bold && !allBold && stopsShort(line) && wordCount(line.text) <= MAX_BOLD_WORDS;

  const continuesHeading = (above: Line, line: Line) =>
    above.page === line.page && above.column === line.column && Math.abs(above.size - line.size) <= 0.5 &&
    above.y - line.y <= 1.5 * line.size && !isChapterLabel(above.text);

  const continuesParagraph = (above: Line, line: Line) => {
    const ended = SENTENCE_END.test(above.text);
    const startsLower = STARTS_LOWER.test(line.text);
    if (isBoldTitle(above) && !line.bold) return false;
    if (isBoldTitle(line) && !above.bold && (ended || stopsShort(above))) return false;
    if (above.page !== line.page || above.column !== line.column) return !ENDED.test(above.text) || startsLower;
    if (!ended && startsLower) return true;

    if (BULLET.test(line.text) || above.y - line.y > WIDE_GAP * stats.lineGap * Math.max(1, line.size / stats.bodySize)) return false;
    const indent = line.x - edgesOf(line).left;
    const isIndented = indent >= MIN_INDENT * line.size && indent <= MAX_INDENT * line.size;
    // The lines of an indented quotation are all pushed in alike, and only the first of them starts anything.
    // In a list with hanging indents, every line but the first is pushed in, and follows a line that was full.
    if (isIndented && (ended || (stopsShort(above) && line.x - above.x >= MIN_INDENT * line.size))) return false;
    return !(ended && stopsShort(above));
  };

  const blocks: PdfBlock[] = [];
  let group: Line[] = [];
  const finish = () => {
    const [first] = group;
    if (!first) return;
    const text = group.map((line) => line.text).reduce(join);
    const isHeading = isLarge(first)
      ? wordCount(text) <= MAX_HEADING_WORDS
      : !allBold && group.every((line) => line.bold) && wordCount(text) <= MAX_BOLD_WORDS;
    blocks.push(isHeading ? { kind: 'heading', text, page: first.page, size: first.size } : { kind: 'paragraph', text, page: first.page });
    group = [];
  };

  for (const line of lines) {
    if (isDinkus(line.text)) {
      finish();
      blocks.push({ kind: 'sceneBreak', page: line.page });
      continue;
    }
    const above = group.at(-1);
    if (above) {
      const goesOn = isLarge(above) || isLarge(line) ? continuesHeading(above, line) : continuesParagraph(above, line);
      if (!goesOn) finish();
    }
    group.push(line);
  }
  finish();
  return blocks;
}
