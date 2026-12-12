import { readEpub } from '../epub/read-epub';
import { BookError } from './errors';
import type { Book } from './types';

export interface ReadDeps {
  /** Loads pdf.js; the browser and Node load it differently. */
  loadPdfjs?: () => Promise<typeof import('pdfjs-dist')>;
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

/** Reads an EPUB or PDF the visitor chose. Throws BookError with a message to show them. */
export async function readBook(bytes: Uint8Array, fileName: string, deps: ReadDeps = {}): Promise<Book> {
  let book: Book;
  if (startsWithAt(bytes, ZIP_SIGNATURE, 0)) {
    book = await readEpub(bytes);
  } else if (isPdf(bytes)) {
    void deps; // The PDF reader arrives in Task 8.
    throw new BookError('unreadable');
  } else {
    throw new BookError('unreadable');
  }
  if (!book.chapters.some((chapter) => chapter.blocks.some((block) => block.kind !== 'sceneBreak'))) {
    throw new BookError('empty');
  }
  if (book.title.trim() === '') book = { ...book, title: fileName.replace(/\.[^.]+$/, '') || fileName };
  return book;
}
