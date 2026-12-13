import { CHAPTER_NUMBER } from '../book/chapter-label';
import type { Line, TextRun } from './types';

/** Runs that share a baseline. `size` is the largest of them. */
interface Row { y: number; size: number; runs: TextRun[] }

/** A gap wider than this share of the type size is a space. */
const SPACE = 0.15;

const NOTE_MARKER = /^[\d*†‡§¶]+(?:[,\s–-]+[\d*†‡§¶]+)*$/;
const DROP_CAP = /^["'“‘]?\p{Lu}$/u;

// pdf.js puts a space after every letter of text set with wide tracking, as chapter headings often are.
const LETTER_SPACED = /^\p{L}(?: \p{L}){3,}(?: \S)*$/u;
const SINGLE_CHARACTERS = /^\S(?: \S)*$/u;
const CHAPTER_RUN_ON = new RegExp(`^(chapter|part|book)(${CHAPTER_NUMBER})$`, 'i');
const closeUp = (text: string) => text.replace(/ /g, '').replace(CHAPTER_RUN_ON, '$1 $2');

const isBlank = (run: TextRun) => run.text.trim() === '';
const endOf = (run: TextRun) => run.x + run.width;

/** The size most of the text is set in. */
function mainSize(runs: TextRun[]): number {
  const letters = new Map<number, number>();
  for (const run of runs) letters.set(run.size, (letters.get(run.size) ?? 0) + run.text.trim().length);
  let main = 0;
  for (const [size, count] of letters) {
    const most = letters.get(main) ?? 0;
    if (count > most || (count === most && size > main)) main = size;
  }
  return main;
}

/** Builds the line that the runs of one baseline make, or nothing if they are all blank. */
export function lineFrom(runs: TextRun[], page: number): Line | undefined {
  const sorted = [...runs].sort((a, b) => a.x - b.x);
  const ink = sorted.filter((run) => !isBlank(run));
  if (ink.length === 0) return undefined;

  const size = mainSize(ink);
  const main = ink.filter((run) => run.size === size).reduce((a, b) => (b.text.length > a.text.length ? b : a));
  const isMarker = (run: TextRun) =>
    run.size < 0.75 * size && run.y - main.y >= 0.25 * size && NOTE_MARKER.test(run.text.trim());
  const spaced = ink.some((run) => LETTER_SPACED.test(run.text.trim()));

  const markers: string[] = [];
  const printed: TextRun[] = [];
  let text = '';
  let cells = 1;
  let maxGap = 0;
  let afterBlank = false;
  let last: TextRun | undefined;
  for (const run of sorted) {
    if (isBlank(run)) {
      afterBlank = true;
      continue;
    }
    const gap = last ? run.x - endOf(last) : 0;
    const wide = last !== undefined && gap > SPACE * Math.min(last.size, run.size);
    if (gap > size) cells += 1;
    maxGap = Math.max(maxGap, gap);
    last = run;
    if (isMarker(run)) {
      markers.push(run.text.trim());
      afterBlank ||= wide;
      continue;
    }
    if (afterBlank || wide) text += ' ';
    text += spaced && SINGLE_CHARACTERS.test(run.text.trim()) ? closeUp(run.text) : run.text;
    printed.push(run);
    afterBlank = false;
  }

  const x = Math.min(...printed.map((run) => run.x));
  return {
    text: text.replace(/\s+/g, ' ').trim(),
    x,
    y: main.y,
    width: Math.max(...printed.map(endOf)) - x,
    size,
    bold: printed.every((run) => run.bold),
    page,
    column: 0,
    cells,
    maxGap,
    markers,
    runs: sorted,
  };
}

/** Some headings are drawn twice, a hair apart, to look bold. */
function withoutRepeats(runs: TextRun[]): TextRun[] {
  const seen = new Map<string, TextRun[]>();
  return runs.filter((run) => {
    const same = seen.get(run.text) ?? [];
    const near = 0.2 * run.size;
    if (same.some((other) => Math.abs(other.x - run.x) < near && Math.abs(other.y - run.y) < near)) return false;
    seen.set(run.text, [...same, run]);
    return true;
  });
}

/** Two runs that print over each other can't be on the same line, however close their baselines are. */
const overlap = (a: TextRun, b: TextRun) =>
  Math.min(endOf(a), endOf(b)) - Math.max(a.x, b.x) > 0.5 * Math.min(a.width, b.width);

/** The nearest row within half its type size that has room for the run. */
function rowFor(run: TextRun, rows: Row[]): Row | undefined {
  let best: Row | undefined;
  for (const row of rows) {
    const distance = Math.abs(row.y - run.y);
    if (distance > row.size / 2 || (best && distance >= Math.abs(best.y - run.y))) continue;
    if (isBlank(run) || !row.runs.some((other) => overlap(other, run))) best = row;
  }
  return best;
}

/** Joins a large opening letter to the first of the lines beside it. Says whether it found any. */
function placeDropCap(cap: TextRun, rows: Row[]): boolean {
  const beside = rows
    .filter((row) => row.y > cap.y - row.size && row.y < cap.y + 0.8 * cap.size && !row.runs.some((run) => overlap(run, cap)))
    .flatMap((row) => {
      const next = row.runs.filter((run) => run.x > cap.x + cap.width / 2).sort((a, b) => a.x - b.x)[0];
      return next && next.x - endOf(cap) < row.size ? [{ row, next }] : [];
    })
    .sort((a, b) => b.row.y - a.row.y);
  const [first, second] = beside;
  if (!first || first.row.y - cap.y <= first.row.size / 2) return false;

  // When the letter is a word of its own, the space after it pushes the first line in past the others.
  const { size, y } = first.row;
  const isWord = second !== undefined && first.next.x - second.next.x > SPACE * size;
  first.row.runs.push({ ...cap, y, size, width: first.next.x - cap.x - (isWord ? size / 4 : 0), bold: first.next.bold });
  // The other lines start where the letter does, so that they don't look indented.
  for (const { row, next } of beside.slice(1)) {
    row.runs[row.runs.indexOf(next)] = { ...next, x: cap.x, width: endOf(next) - cap.x };
  }
  return true;
}

/** Groups the runs of a page into lines, top to bottom. */
export function buildLines(runs: TextRun[], pageNumber: number): Line[] {
  const kept = withoutRepeats(runs);
  const ink = kept.filter((run) => !isBlank(run));
  const body = mainSize(ink);
  const isDropCap = (run: TextRun) => run.size >= 1.8 * body && DROP_CAP.test(run.text.trim());

  const rows: Row[] = [];
  const place = (run: TextRun) => {
    const row = rowFor(run, rows);
    if (row) row.runs.push(run);
    else if (!isBlank(run)) rows.push({ y: run.y, size: run.size, runs: [run] });
  };
  // Larger runs first, so that a superscript finds the line it is raised from.
  ink.filter((run) => !isDropCap(run)).sort((a, b) => b.size - a.size || b.y - a.y || a.x - b.x).forEach(place);
  for (const cap of ink.filter(isDropCap)) if (!placeDropCap(cap, rows)) place(cap);
  kept.filter(isBlank).forEach(place);

  return rows
    .flatMap((row) => lineFrom(row.runs, pageNumber) ?? [])
    .sort((a, b) => b.y - a.y || a.x - b.x);
}
