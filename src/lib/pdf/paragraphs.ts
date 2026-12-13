import { isChapterLabel } from '../book/chapter-label';
import { isDinkus } from '../book/scene-break';
import type { Block } from '../book/types';
import { columnEdges, indentOf, MAX_INDENT, MIN_INDENT, stopsShort as isShort } from './edges';
import { isLarge, isWideGap, type DocStats } from './stats';
import type { Line } from './types';

/** A block and the page it starts on. Headings carry their type size. */
export type PdfBlock = Block & { page: number; size?: number };

/** A longer passage in larger type is an introduction, not a heading. */
const MAX_HEADING_WORDS = 30;
const MAX_BOLD_WORDS = 12;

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

/**
 * Rebuilds headings, paragraphs and scene breaks from the lines that are left once the page furniture is gone.
 * The lines of each page come in reading order.
 */
export function toBlocks(pages: Line[][], stats: DocStats): PdfBlock[] {
  const lines = pages.flat();
  const edgesOf = columnEdges(lines, stats.bodySize);
  const letters = (some: Line[]) => some.reduce((sum, line) => sum + line.text.length, 0);
  const allBold = letters(lines.filter((line) => line.bold)) > letters(lines) / 2;

  const stopsShort = (line: Line) => isShort(line, edgesOf(line));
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

    if (BULLET.test(line.text) || isWideGap(above, line, stats)) return false;
    const indent = indentOf(line, edgesOf(line));
    const isIndented = indent >= MIN_INDENT && indent <= MAX_INDENT;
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
    const isHeading = isLarge(first, stats)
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
      const goesOn = isLarge(above, stats) || isLarge(line, stats) ? continuesHeading(above, line) : continuesParagraph(above, line);
      if (!goesOn) finish();
    }
    group.push(line);
  }
  finish();
  return blocks;
}
