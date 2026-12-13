import { describe, expect, test } from 'vitest';
import { BookError, type BookErrorCode } from '../../src/lib/book/errors';
import { readBook } from '../../src/lib/book/read-book';
import { makeEpub } from '../helpers/epub-fixture';
import { makePdf, type PdfPage } from '../helpers/pdf-fixture';
import { pdfjsNode } from '../helpers/pdfjs-node';

async function codeOf(promise: Promise<unknown>): Promise<BookErrorCode | 'no error'> {
  try {
    await promise;
    return 'no error';
  } catch (e) {
    expect(e).toBeInstanceOf(BookError);
    return (e as BookError).code;
  }
}

const DOCS = [{ href: 'ch1.xhtml', body: '<h1>One</h1><p>Text.</p>' }];

describe('readBook', () => {
  test('reads EPUB bytes as an EPUB', async () => {
    expect((await readBook(makeEpub({ docs: DOCS }), 'book.epub')).source).toBe('epub');
  });

  test('refuses bytes that are neither EPUB nor PDF', async () => {
    const bytes = new Uint8Array(2048).map((_, i) => (i * 7919) % 251);
    expect(await codeOf(readBook(bytes, 'mystery.bin'))).toBe('unreadable');
  });

  test('refuses an EPUB with nothing to read', async () => {
    const epub = makeEpub({ docs: [{ href: 'a.xhtml', body: '<img src="a.jpg"/>' }, { href: 'b.xhtml', body: '<p><img src="b.jpg"/></p>' }] });
    expect(await codeOf(readBook(epub, 'pictures.epub'))).toBe('empty');
    const signs = makeEpub({ docs: [{ href: 'a.xhtml', body: '<h1>—</h1><p>…</p>' }] });
    expect(await codeOf(readBook(signs, 'signs.epub'))).toBe('empty');
  });

  test('takes the file name, without its extension, when the book has no title', async () => {
    expect((await readBook(makeEpub({ title: '', docs: DOCS }), 'My Book.epub')).title).toBe('My Book');
  });

  test('reads PDF bytes as a PDF, and frees the document whatever comes of it', async () => {
    const pdfjs = await pdfjsNode();
    const tasks: { destroyed: boolean }[] = [];
    const loadPdfjs = async () => ({
      ...pdfjs,
      getDocument: (...args: Parameters<typeof pdfjs.getDocument>) => {
        const task = pdfjs.getDocument(...args);
        tasks.push(task);
        return task;
      },
    });
    const pdf = (page: PdfPage) => makePdf({ pages: [page] });
    const book = await readBook(await pdf({ texts: [{ text: 'The harbour lay quiet under the snow.', x: 50, y: 500 }] }), 'My Harbour.pdf', { loadPdfjs });
    expect(book).toMatchObject({ source: 'pdf', title: 'My Harbour', pageCount: 1 });
    expect(await codeOf(readBook(await pdf({ image: true }), 'scan.pdf', { loadPdfjs }))).toBe('pdf-scanned');
    expect(tasks.map((task) => task.destroyed)).toEqual([true, true]);
  });
});
