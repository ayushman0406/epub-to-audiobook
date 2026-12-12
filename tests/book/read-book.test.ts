import { describe, expect, test } from 'vitest';
import { BookError, type BookErrorCode } from '../../src/lib/book/errors';
import { readBook } from '../../src/lib/book/read-book';
import { makeEpub } from '../helpers/epub-fixture';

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
  });

  test('takes the file name, without its extension, when the book has no title', async () => {
    expect((await readBook(makeEpub({ title: '', docs: DOCS }), 'My Book.epub')).title).toBe('My Book');
  });
});
