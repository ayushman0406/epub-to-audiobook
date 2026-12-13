import { isChapterLabel } from '../book/chapter-label';
import { BookError } from '../book/errors';
import type { Book, DropReason, PreviewLine } from '../book/types';
import { yieldToEventLoop } from '../yield';
import { chaptersFor } from './chapters';
import { orderColumns } from './columns';
import { markExtras } from './extras';
import { markFurniture } from './furniture';
import { buildLines } from './lines';
import { toBlocks, type PdfBlock } from './paragraphs';
import { docStats, isLarge, type DocStats } from './stats';
import type { Line, PdfSource } from './types';

/** A page with less text than this is a picture, or blank. */
const MIN_PAGE_TEXT = 20;
const PREVIEW_PAGES = 3;
const MAX_TITLE = 120;

/** What programs put around the title, or in place of one. */
const PROGRAM_NAME = /^microsoft (?:word|powerpoint|excel|publisher) - /i;
const FILE_EXTENSION = /\.(?:pdf|docx?|rtf|odt|txt|pptx?|pub|indd|qxd|tex|dvi|ps)$/i;
const NO_TITLE = /^(?:untitled|document)[\s_-]*\d*$/i;

function titleFrom(info: string): string {
  const title = info.replace(PROGRAM_NAME, '').replace(FILE_EXTENSION, '').trim();
  return NO_TITLE.test(title) ? '' : title;
}

/** The largest heading on the first page, if that could be the title. */
function printedTitle(blocks: PdfBlock[], stats: DocStats): string {
  const [largest] = blocks
    .flatMap((block) => (block.kind === 'heading' && block.page === blocks[0]!.page ? [{ text: block.text, size: block.size ?? 0 }] : []))
    .sort((a, b) => b.size - a.size);
  if (!largest || !isLarge(largest, stats)) return '';
  return largest.text.length <= MAX_TITLE && !isChapterLabel(largest.text) ? largest.text : '';
}

const previewOf = (lines: Line[], dropped: Map<Line, DropReason>): PreviewLine[] =>
  lines.flatMap((line) => {
    const reason = dropped.get(line);
    if (reason) return [{ text: line.text, dropped: reason }];
    return [{ text: line.text }, ...line.markers.map((text): PreviewLine => ({ text, dropped: 'note-marker' }))];
  });

/** Reads an open PDF into a Book, leaving out what makes no sense read aloud. */
export async function readPdf(source: PdfSource): Promise<Book> {
  const pages: { lines: Line[]; height: number }[] = [];
  for (let n = 1; n <= source.pageCount; n++) {
    const { runs, width, height } = await source.page(n);
    pages.push({ lines: orderColumns(buildLines(runs, n), width), height });
    await yieldToEventLoop();
  }

  const stats = docStats(pages.map((page) => page.lines));
  const dropped = markFurniture(pages, stats);
  const keptOn = ({ lines }: { lines: Line[] }) => lines.filter((line) => !dropped.has(line));

  // Libraries stamp their scans with a line of real text, so only what is left on a page counts.
  const withText = pages.filter((page) => keptOn(page).reduce((sum, line) => sum + line.text.length, 0) >= MIN_PAGE_TEXT);
  if (withText.length < pages.length / 2) throw new BookError('pdf-scanned');

  for (const [line, reason] of markExtras(pages.flatMap(keptOn), stats)) dropped.set(line, reason);
  const blocks = toBlocks(pages.map(keptOn), stats);
  const cover = await source.renderCover?.();
  return {
    source: 'pdf',
    title: titleFrom(source.title) || printedTitle(blocks, stats),
    author: source.author,
    language: source.language,
    ...(cover && { cover }),
    chapters: chaptersFor(blocks, source.outline, source.pageCount),
    pageCount: source.pageCount,
    pdfPreview: pages.filter((page) => page.lines.length > 0).slice(0, PREVIEW_PAGES).map((page) => previewOf(page.lines, dropped)),
  };
}
