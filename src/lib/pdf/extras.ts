import type { DropReason } from '../book/types';
import { columnEdges, indentOf, MIN_INDENT, stopsShort } from './edges';
import { isLarge, isWideGap, type DocStats } from './stats';
import type { Line } from './types';

const CAPTION_LABEL = /^(?:figure|fig\.?|table|chart|plate|illustration)\s*(?:[a-z]?\d+(?:[.–-]\d+)*[a-z]?|[ivxlc]+)\b/i;
/** What follows the label in a caption. In a sentence, such as "Figure 3 shows", a small letter or a comma does. */
const CAPTION_TEXT = /^\s*(?:$|[.:;|(—–-]|[\p{Lu}\p{N}“"‘'])/u;

/** The dots that lead from a contents entry to its page number. */
const CONTENTS_LINE = /(?:\.\s?){5,}(?:\d+|[ivxlcdm]+)$/i;

const OPERATOR = /[=+×÷±<>≤≥≈≠∑∏∫√∂∇]/u;
/** Plain sums, such as "2 + 2 = 5", can be read aloud. */
const SUM = /^[\d\s.,=+×÷−-]+$/u;
const FUNCTION_NAME = /\b(?:(?:sin|cos|tan)h?|log|exp|lim|max|min|det|sup|inf|arg|mod)\b/g;
const hasWords = (text: string) => /\p{L}{3}/u.test(text.replace(FUNCTION_NAME, ''));

const isCaption = (text: string) => {
  const label = CAPTION_LABEL.exec(text)?.[0];
  return label !== undefined && CAPTION_TEXT.test(text.slice(label.length));
};
const isLabelOnly = (text: string) => text.replace(CAPTION_LABEL, '').length <= 1;

const isRow = (line: Line) => line.cells >= 3 && line.maxGap > 2 * line.size;

const isBeside = (a: Line, b: Line) => a.page === b.page && a.column === b.column;

/**
 * Finds what makes no sense read aloud: captions, the rows of tables and contents pages, and equations. The lines
 * come in reading order, without the page furniture.
 */
export function markExtras(lines: Line[], stats: DocStats): Map<Line, DropReason> {
  const reasons = new Map<Line, DropReason>();
  const edgesOf = columnEdges(lines, stats.bodySize);
  const isFull = (line: Line) => !stopsShort(line, edgesOf(line));
  const isSetIn = (line: Line) => indentOf(line, edgesOf(line)) >= MIN_INDENT;
  /** Whether the line follows the one above it as the lines of one paragraph do. */
  const follows = (above: Line | undefined, line: Line): above is Line =>
    above !== undefined && isBeside(above, line) && Math.abs(above.size - line.size) <= 0.5 && !isWideGap(above, line, stats);
  /** Whether the line is in the middle of a paragraph, as far as the layout shows. */
  const runsOn = (above: Line | undefined, line: Line) => follows(above, line) && isFull(above) && !isSetIn(line);

  const markCaptions = () => {
    /** Captions can be narrower than their column, with all their lines set in. */
    const isAligned = (above: Line, line: Line) => isSetIn(above) && isSetIn(line) &&
      (Math.abs(above.x - line.x) <= 1 || Math.abs(above.x + above.width / 2 - line.x - line.width / 2) <= line.size);
    lines.forEach((line, i) => {
      const above = lines[i - 1];
      const starts = isCaption(line.text) && !isLarge(line, stats) && !runsOn(above, line);
      const goesOn = follows(above, line) && reasons.has(above) && (isFull(above) || isLabelOnly(above.text) || isAligned(above, line));
      if (starts || goesOn) reasons.set(line, 'caption');
    });
  };

  const markTables = () => {
    /** Wrapped cells leave short lines between the rows. */
    const isCellText = (line: Line) => line.cells === 2 || line.width < 0.5 * (edgesOf(line).right - edgesOf(line).left);
    let table: Line[] = [];
    let between: Line[] = [];
    const finish = () => {
      if (table.filter(isRow).length >= 3) for (const line of table) reasons.set(line, 'table');
      table = [];
      between = [];
    };
    for (const line of lines) {
      if (reasons.has(line)) {
        finish();
        continue;
      }
      if (isRow(line)) {
        table.push(...between, line);
        between = [];
      } else if (table.length > 0 && between.length < 2 && isCellText(line)) {
        between.push(line);
      } else {
        finish();
      }
      if (CONTENTS_LINE.test(line.text)) reasons.set(line, 'table');
    }
    finish();
  };

  const markEquations = () => {
    const isEquation = (line: Line, above: Line | undefined) => {
      const { text } = line;
      if (!OPERATOR.test(text) || SUM.test(text) || isLarge(line, stats) || runsOn(above, line)) return false;
      const letters = text.match(/\p{L}/gu)?.length ?? 0;
      return letters < 0.4 * text.replace(/\s/g, '').length || (isSetIn(line) && !hasWords(text));
    };
    const found = lines.flatMap((line, i) => (!reasons.has(line) && isEquation(line, lines[i - 1]) ? [i] : []));
    for (const i of found) reasons.set(lines[i]!, 'equation');

    // The parts of a fraction and the limits of a sum stand on lines of their own.
    for (const i of found) {
      for (const step of [-1, 1]) {
        for (let at = i + step; lines[at]; at += step) {
          const [line, near] = [lines[at]!, lines[at - step]!];
          const [above, below] = step < 0 ? [line, near] : [near, line];
          if (reasons.has(line) || !isBeside(above, below) || isWideGap(above, below, stats)) break;
          if (isLarge(line, stats) || !isSetIn(line) || hasWords(line.text)) break;
          reasons.set(line, 'equation');
        }
      }
    }
  };

  markCaptions();
  markTables();
  markEquations();
  return reasons;
}
