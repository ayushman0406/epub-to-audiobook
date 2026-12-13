import { readEpub } from '../epub/read-epub';
import { readPdf } from '../pdf/read-pdf';
import { openPdf } from '../pdf/source';
import type { PdfjsLib } from '../pdf/types';
import { hasText } from './blocks';
import { BookError } from './errors';
import type { Book } from './types';

export interface ReadDeps {
  /** Loads pdf.js; the browser and Node load it differently. */
  loadPdfjs?: () => Promise<PdfjsLib>;
  /** Render page 1 of a PDF as its cover (browser only). */
  renderCover?: boolean;
}

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

const startsWithAt = (bytes: Uint8Array, signature: number[], at: number) =>
  signature.every((byte, i) => bytes[at + i] === byte);

function isPdf(bytes: Uint8Array): boolean {
  const last = Math.min(1024, bytes.length) - PDF_SIGNATURE.length;
  for (let at = 0; at <= last; at++) if (startsWithAt(bytes, PDF_SIGNATURE, at)) return true;
  return false;
}

async function readPdfFile(bytes: Uint8Array, { loadPdfjs, renderCover }: ReadDeps): Promise<Book> {
  if (!loadPdfjs) throw new Error('Reading a PDF takes loadPdfjs.');
  const source = await openPdf(bytes, await loadPdfjs(), { renderCover });
  try {
    return await readPdf(source);
  } finally {
    await source.close?.();
  }
}

/** Reads an EPUB or PDF the visitor chose. Throws BookError with a message to show them. */
export async function readBook(bytes: Uint8Array, fileName: string, deps: ReadDeps = {}): Promise<Book> {
  let book: Book;
  if (startsWithAt(bytes, ZIP_SIGNATURE, 0)) {
    book = await readEpub(bytes);
  } else if (isPdf(bytes)) {
    book = await readPdfFile(bytes, deps);
  } else {
    throw new BookError('unreadable');
  }
  if (!book.chapters.some((chapter) => hasText(chapter.blocks))) throw new BookError('empty');
  if (book.title.trim() === '') book = { ...book, title: fileName.replace(/\.[^.]+$/, '') || fileName };
  return book;
}
