import { strToU8, zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { BookError, type BookErrorCode } from '../../src/lib/book/errors';
import { readPackage } from '../../src/lib/epub/package';
import { openZip } from '../../src/lib/epub/zip';
import { makeEpub, type EpubFixture } from '../helpers/epub-fixture';

const ONE_DOC = [{ href: 'ch1.xhtml', body: '<p>Hello.</p>' }];
const packageOf = (f: EpubFixture) => readPackage(openZip(makeEpub(f)));

function expectBookError(run: () => unknown, code: BookErrorCode) {
  let caught: unknown;
  try { run(); } catch (e) { caught = e; }
  expect(caught).toBeInstanceOf(BookError);
  expect((caught as BookError).code).toBe(code);
}

describe('readPackage', () => {
  test('reads title, author and language from an EPUB 3 package', () => {
    const p = packageOf({ title: 'Test Book', language: 'en', creators: [{ name: 'Ann Lee', role: 'aut' }], docs: ONE_DOC });
    expect(p.version).toBe(3);
    expect(p.opfPath).toBe('OEBPS/content.opf');
    expect(p.title).toBe('Test Book');
    expect(p.author).toBe('Ann Lee');
    expect(p.language).toBe('en');
  });

  test('reads an EPUB 2 package', () => {
    expect(packageOf({ version: 2, docs: ONE_DOC }).version).toBe(2);
  });

  test('joins authors with " & " and leaves out illustrators, by either role syntax', () => {
    const p = packageOf({
      creators: [
        { name: 'Ann Lee', role: 'aut' },
        { name: 'Bo Chen' },
        { name: 'Cy Dee', role: 'ill' },
        { name: 'Di Eve', refinesRole: 'ill' },
      ],
      docs: ONE_DOC,
    });
    expect(p.author).toBe('Ann Lee & Bo Chen');
  });

  test('resolves manifest hrefs against the OPF folder and decodes them', () => {
    const p = packageOf({ docs: [{ href: 'Text/Chapter%201.xhtml', body: '<p>One.</p>' }] });
    expect(p.spine).toEqual([{ href: 'OEBPS/Text/Chapter 1.xhtml', linear: true }]);
    expect([...p.manifest.values()].map((m) => m.href)).toContain('OEBPS/Text/Chapter 1.xhtml');
  });

  test('keeps the spine order and marks linear="no" items', () => {
    const p = packageOf({
      docs: [
        { href: 'c.xhtml', body: '<p>C</p>' },
        { href: 'a.xhtml', body: '<p>A</p>', linear: false },
        { href: 'b.xhtml', body: '<p>B</p>' },
      ],
    });
    expect(p.spine).toEqual([
      { href: 'OEBPS/c.xhtml', linear: true },
      { href: 'OEBPS/a.xhtml', linear: false },
      { href: 'OEBPS/b.xhtml', linear: true },
    ]);
  });

  test('finds an EPUB 3 cover-image JPEG', () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const p = packageOf({ docs: ONE_DOC, cover: { bytes, mediaType: 'image/jpeg', style: 'epub3' } });
    expect(p.cover).toEqual({ bytes, mimeType: 'image/jpeg' });
  });

  test('finds an EPUB 2 cover named by <meta name="cover">', () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 8, 7]);
    const p = packageOf({ version: 2, docs: ONE_DOC, cover: { bytes, mediaType: 'image/png', style: 'epub2' } });
    expect(p.cover).toEqual({ bytes, mimeType: 'image/png' });
  });

  test('leaves out a GIF cover', () => {
    const bytes = new Uint8Array([0x47, 0x49, 0x46, 0x38]);
    expect(packageOf({ docs: ONE_DOC, cover: { bytes, mediaType: 'image/gif', style: 'epub3' } }).cover).toBeUndefined();
  });

  test('finds the nav document and the NCX', () => {
    const toc = [{ label: 'One', href: 'ch1.xhtml' }];
    const p = packageOf({ docs: ONE_DOC, nav: toc, ncx: toc });
    expect(p.navHref).toBe('OEBPS/nav.xhtml');
    expect(p.ncxHref).toBe('OEBPS/toc.ncx');
  });

  test('has no nav or NCX when the package names none', () => {
    const p = packageOf({ docs: ONE_DOC });
    expect(p.navHref).toBeUndefined();
    expect(p.ncxHref).toBeUndefined();
  });

  test('refuses bytes that are not a zip', () => {
    expectBookError(() => openZip(strToU8('This is not a zip file at all.')), 'unreadable');
  });

  test('refuses a zip without META-INF/container.xml', () => {
    expectBookError(() => readPackage(openZip(zipSync({ 'notes.txt': strToU8('hello') }))), 'unreadable');
  });
});

describe('openZip', () => {
  test('lists entries and reads one by exact or case-insensitive path', () => {
    const zip = openZip(zipSync({ 'OEBPS/Ch1.xhtml': strToU8('one'), 'b.txt': strToU8('two') }));
    expect(zip.names).toEqual(['OEBPS/Ch1.xhtml', 'b.txt']);
    expect(zip.text('OEBPS/Ch1.xhtml')).toBe('one');
    expect(zip.text('oebps/ch1.XHTML')).toBe('one');
    expect(zip.read('missing.txt')).toBeUndefined();
  });
});
