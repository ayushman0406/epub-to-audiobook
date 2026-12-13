import { hasText, openingPages, wordCount } from '../book/blocks';
import { isChapterLabel } from '../book/chapter-label';
import { isMatter } from '../book/matter';
import { trimOrnaments } from '../book/scene-break';
import type { Block, Chapter } from '../book/types';
import type { PdfBlock } from './paragraphs';
import type { OutlineEntry } from './types';

/** A chapter that starts at the block with this index. */
interface Start { at: number; title: string }
type TextBlock = Exclude<PdfBlock, { kind: 'sceneBreak' }>;

/** When one chapter would hold more than this share of the words, the real chapters are somewhere else. */
const LOPSIDED = 0.8;
/** So few chapters, with this many words in each on average, are the parts of a book. */
const FEW_CHAPTERS = 6;
const LONG_CHAPTER = 10_000;

/** With more entries than this, an outline's deepest levels are left out. */
const MAX_ENTRIES = 100;
const PAGES_PER_CHAPTER = 20;
const MAX_TITLE = 120;

const isText = (block: PdfBlock | undefined): block is TextBlock => block !== undefined && block.kind !== 'sceneBreak';

/** Adds a start to those before it. Of two at the same block, the later one has the text; the other has nothing. */
function place(starts: Start[], start: Start): void {
  const last = starts.at(-1)?.at;
  if (start.at < (last ?? 0)) return;
  if (start.at === last) starts.pop();
  starts.push(start);
}

const keyOf = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Whether the page prints this title here, give or take a chapter number and some punctuation. */
function showsTitle(block: PdfBlock, title: string): boolean {
  if (!isText(block)) return false;
  const [shown, wanted] = [keyOf(block.text), keyOf(title)];
  if (shown === '' || wanted === '') return false;
  if (shown.startsWith(wanted)) return true;
  if (isChapterLabel(block.text)) return wanted.startsWith(shown);
  return Math.min(shown.length, wanted.length) >= 4 && (shown.endsWith(wanted) || wanted.endsWith(shown));
}

function fromOutline(blocks: PdfBlock[], outline: OutlineEntry[]): Start[] {
  let entries = outline.filter((entry) => entry.page !== undefined);
  for (let depth = Math.max(0, ...entries.map((e) => e.depth)); depth > 0 && entries.length > MAX_ENTRIES; depth--) {
    entries = entries.filter((entry) => entry.depth < depth);
  }

  const starts: Start[] = [];
  for (const { title, page } of entries.sort((a, b) => a.page! - b.page!)) {
    const onPage = (test: (block: PdfBlock) => boolean) => blocks.findIndex((block) => block.page === page && test(block));
    let at = onPage((block) => block.kind === 'heading' && showsTitle(block, title));
    if (at < 0) at = onPage((block) => showsTitle(block, title));
    if (at < 0) at = blocks.findIndex((block) => block.page >= page!);
    while (isLabelFor(blocks[at - 1], blocks[at])) at -= 1;
    place(starts, { at, title });
  }
  return starts;
}

const LABEL_WORD = /^(chapter|part|book|volume|section|act|scene)\b/i;
const labelWord = (text: string) => LABEL_WORD.exec(text)?.[0].toLowerCase() ?? '';

/** Whether the first block is the chapter number that stands over the second, which is a title. */
const isLabelFor = (label: PdfBlock | undefined, title: PdfBlock | undefined): boolean =>
  isText(label) && title?.kind === 'heading' && label.page === title.page && isChapterLabel(label.text) &&
  (label.kind === 'heading' || labelWord(label.text) !== '');

function titleOf(blocks: PdfBlock[]): string {
  const texts = blocks.filter(isText).map((block) => trimOrnaments(block.text));
  const joined = texts.map((text, i) => (i < texts.length - 1 ? text.replace(/[\s.:;,–—-]+$/u, '') : text)).join(': ');
  return joined.length <= MAX_TITLE ? joined : texts[0]!;
}

/** Finds the chapters that headings of this size start, together with the larger headings between them. */
function startsOfSize(blocks: PdfBlock[], size: number): Start[] {
  const isTitle = (block: PdfBlock) => sizeOf(block) >= size;
  /** Whether two neighbouring blocks are lines of one title, such as "CHAPTER 1" and "The Beginning". */
  const joins = (a: PdfBlock | undefined, b: PdfBlock | undefined) => {
    if (!isText(a) || !isText(b) || isMatter(a.text)) return false;
    const isLabel = isChapterLabel(a.text);
    if (isLabel && isChapterLabel(b.text) && labelWord(a.text) === labelWord(b.text)) return false;
    if (isTitle(a) && isTitle(b)) return isLabel || a.page === b.page;
    return (isTitle(a) || isTitle(b)) && isLabelFor(a, b);
  };

  const starts: Start[] = [];
  let first = -1;
  for (let at = 0; at < blocks.length; at++) {
    let end = at;
    while (joins(blocks[end], blocks[end + 1])) end += 1;
    const lines = blocks.slice(at, end + 1);
    if (lines.some(isTitle)) starts.push({ at, title: titleOf(lines) });
    if (first < 0 && lines.some((block) => sizeOf(block) === size)) first = starts.length - 1;
    at = end;
  }
  // Larger headings before the first of this size belong to the title page.
  return starts.slice(first);
}

/** A heading's type size to the nearest half, or 0 for anything else. */
const sizeOf = (block: PdfBlock) =>
  (block.kind === 'heading' && hasText([block]) ? Math.round(2 * (block.size ?? 0)) / 2 : 0);

/** The words in each chapter, starting with those before the first. */
const lengths = (blocks: PdfBlock[], starts: Start[]) =>
  [{ at: 0 }, ...starts].map(({ at }, i) => wordCount(blocks.slice(at, starts[i]?.at)));
const longest = (blocks: PdfBlock[], starts: Start[]) => Math.max(...lengths(blocks, starts));

function fromHeadings(blocks: PdfBlock[]): Start[] {
  const pages = new Map<number, Set<number>>();
  for (const block of blocks) {
    const size = sizeOf(block);
    if (size > 0) pages.set(size, (pages.get(size) ?? new Set()).add(block.page));
  }
  const options = [...pages]
    .filter(([, on]) => on.size > 1)
    .sort(([a], [b]) => b - a)
    .map(([size]) => startsOfSize(blocks, size));

  const total = wordCount(blocks);
  const fits = (starts: Start[]) =>
    longest(blocks, starts) <= LOPSIDED * total && (starts.length > FEW_CHAPTERS || total / starts.length <= LONG_CHAPTER);
  return options.find(fits) ?? options.sort((a, b) => longest(blocks, a) - longest(blocks, b))[0] ?? [];
}

function fromPages(blocks: PdfBlock[], pageCount: number): Start[] {
  const starts: Start[] = [];
  for (let from = 1; from <= pageCount; from += PAGES_PER_CHAPTER) {
    const to = Math.min(from + PAGES_PER_CHAPTER - 1, pageCount);
    place(starts, {
      at: blocks.findIndex((block) => block.page >= from),
      title: from === to ? `Page ${from}` : `Pages ${from}–${to}`,
    });
  }
  return starts;
}

const plain = (blocks: PdfBlock[]): Block[] =>
  blocks.map((block) => (block.kind === 'sceneBreak' ? { kind: 'sceneBreak' } : { kind: block.kind, text: block.text }));

/** Splits a document into chapters: by its outline, else by its largest headings, else every twenty pages. */
export function chaptersFor(blocks: PdfBlock[], outline: OutlineEntry[], pageCount: number): Chapter[] {
  if (!hasText(blocks)) return [];
  const total = wordCount(blocks);
  const options = [fromOutline(blocks, outline), fromHeadings(blocks)].filter((starts) => starts.length > 1);
  const starts = options.find((option) => longest(blocks, option) <= LOPSIDED * total) ?? options[0] ?? fromPages(blocks, pageCount);

  const chapters = starts.map(({ at, title }, i) => {
    const own = plain(blocks.slice(at, starts[i + 1]?.at));
    // However it is called, a chapter with most of the words is the book itself.
    return { title, matter: isMatter(title) && wordCount(own) <= total / 2, blocks: own };
  });
  return [...openingPages(plain(blocks.slice(0, starts[0]!.at))), ...chapters].filter((chapter) => hasText(chapter.blocks));
}
