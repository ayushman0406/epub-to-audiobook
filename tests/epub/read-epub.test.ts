import { describe, expect, test } from 'vitest';
import { BookError } from '../../src/lib/book/errors';
import type { Block } from '../../src/lib/book/types';
import { readEpub } from '../../src/lib/epub/read-epub';
import { makeEpub, type EpubFixture } from '../helpers/epub-fixture';

const p = (text: string): Block => ({ kind: 'paragraph', text });
const h = (text: string): Block => ({ kind: 'heading', text });
const read = (f: EpubFixture) => readEpub(makeEpub(f));
const titles = async (f: EpubFixture) => (await read(f)).chapters.map((c) => c.title);
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

const THREE = [
  { href: 'ch1.xhtml', body: '<h1>One</h1><p>First.</p>' },
  { href: 'ch2.xhtml', body: '<h1>Two</h1><p>Second.</p>' },
  { href: 'ch3.xhtml', body: '<h1>Three</h1><p>Third.</p>' },
];

describe('readEpub', () => {
  test('makes one chapter per nav entry, with the nav titles and the right blocks', async () => {
    const book = await read({
      docs: THREE,
      nav: [{ label: 'Chapter 1', href: 'ch1.xhtml' }, { label: 'Chapter 2', href: 'ch2.xhtml' }, { label: 'Chapter 3', href: 'ch3.xhtml' }],
    });
    expect(book.source).toBe('epub');
    expect(book.chapters).toEqual([
      { title: 'Chapter 1', matter: false, blocks: [h('One'), p('First.')] },
      { title: 'Chapter 2', matter: false, blocks: [h('Two'), p('Second.')] },
      { title: 'Chapter 3', matter: false, blocks: [h('Three'), p('Third.')] },
    ]);
  });

  test('starts a chapter at the heading a fragment points to', async () => {
    const book = await read({
      docs: [
        { href: 'ch1.xhtml', body: '<h1>Part 1</h1><p>A.</p>' },
        { href: 'ch2.xhtml', body: '<p>Still part one.</p><h2 id="part2">Part 2</h2><p>B.</p>' },
      ],
      nav: [{ label: 'Part 1', href: 'ch1.xhtml' }, { label: 'Part 2', href: 'ch2.xhtml#part2' }],
    });
    expect(book.chapters.map((c) => c.blocks)).toEqual([
      [h('Part 1'), p('A.'), p('Still part one.')],
      [h('Part 2'), p('B.')],
    ]);
  });

  test('ignores an entry for a linear="no" document and leaves its text out', async () => {
    const book = await read({
      docs: [THREE[0], { href: 'notes.xhtml', body: '<p>Secret note text.</p>', linear: false }, THREE[1]],
      nav: [{ label: 'Chapter 1', href: 'ch1.xhtml' }, { label: 'Notes', href: 'notes.xhtml' }, { label: 'Chapter 2', href: 'ch2.xhtml' }],
    });
    expect(book.chapters.map((c) => c.title)).toEqual(['Chapter 1', 'Chapter 2']);
    expect(JSON.stringify(book.chapters)).not.toContain('Secret note text');
  });

  test('uses the NCX of an EPUB 2 book', async () => {
    expect(await titles({
      version: 2,
      docs: THREE,
      ncx: [{ label: 'I', href: 'ch1.xhtml' }, { label: 'II', href: 'ch2.xhtml' }, { label: 'III', href: 'ch3.xhtml' }],
    })).toEqual(['I', 'II', 'III']);
  });

  test('without a table of contents, names each document by its first heading', async () => {
    expect(await titles({
      docs: [
        { href: 'a.xhtml', body: '<h1>Alpha</h1><p>a</p>' },
        { href: 'b.xhtml', body: '<p>No heading here.</p>' },
        { href: 'c.xhtml', body: '<h2>Gamma</h2><p>c</p>' },
      ],
    })).toEqual(['Alpha', 'Section 2', 'Gamma']);
  });

  test('marks front and back matter', async () => {
    const book = await read({
      docs: [
        { href: 'copy.xhtml', body: '<p>Copyright 2020 Ann Lee.</p>' },
        { href: 'ch1.xhtml', body: '<h1>Chapter 1</h1><p>Text.</p>' },
        { href: 'ack.xhtml', body: '<p>Thanks to everyone.</p>' },
      ],
      nav: [{ label: 'Copyright', href: 'copy.xhtml' }, { label: 'Chapter 1', href: 'ch1.xhtml' }, { label: 'Acknowledgements', href: 'ack.xhtml' }],
    });
    expect(book.chapters.map((c) => [c.title, c.matter])).toEqual([['Copyright', true], ['Chapter 1', false], ['Acknowledgements', true]]);
  });

  test('marks matter from the epub:type of a chapter\'s first document', async () => {
    const book = await read({
      docs: [{ href: 'ded.xhtml', body: '<p>For Mum.</p>', bodyType: 'dedication' }, THREE[0]],
      nav: [{ label: 'For Mum', href: 'ded.xhtml' }, { label: 'Chapter 1', href: 'ch1.xhtml' }],
    });
    expect(book.chapters.map((c) => c.matter)).toEqual([true, false]);
  });

  test('takes the cover image', async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6]);
    const book = await read({ docs: THREE, cover: { bytes, mediaType: 'image/jpeg', style: 'epub3' } });
    expect(book.cover).toEqual({ bytes, mimeType: 'image/jpeg' });
  });

  test('puts chapters in spine order even when the TOC lists them out of order', async () => {
    expect(await titles({
      docs: THREE,
      nav: [{ label: 'Three', href: 'ch3.xhtml' }, { label: 'One', href: 'ch1.xhtml' }, { label: 'Two', href: 'ch2.xhtml' }],
    })).toEqual(['One', 'Two', 'Three']);
  });

  test('gathers short material before the first entry into unticked "Opening pages"', async () => {
    const book = await read({
      docs: [{ href: 'title.xhtml', body: '<p>The Book</p><p>by Ann Lee</p>' }, ...THREE.slice(0, 2)],
      nav: [{ label: 'One', href: 'ch1.xhtml' }, { label: 'Two', href: 'ch2.xhtml' }],
    });
    expect(book.chapters[0]).toEqual({ title: 'Opening pages', matter: true, blocks: [p('The Book'), p('by Ann Lee')] });
  });

  test('keeps "Opening pages" of 150 words or more ticked', async () => {
    const book = await read({
      docs: [{ href: 'prologue.xhtml', body: `<p>${words(150)}</p>` }, ...THREE.slice(0, 2)],
      nav: [{ label: 'One', href: 'ch1.xhtml' }, { label: 'Two', href: 'ch2.xhtml' }],
    });
    expect([book.chapters[0].title, book.chapters[0].matter]).toEqual(['Opening pages', false]);
  });

  test('drops chapters with nothing to read', async () => {
    expect(await titles({
      docs: [{ href: 'cover.xhtml', body: '<img src="c.jpg"/>' }, ...THREE.slice(0, 2)],
      nav: [{ label: 'Cover', href: 'cover.xhtml' }, { label: 'One', href: 'ch1.xhtml' }, { label: 'Two', href: 'ch2.xhtml' }],
    })).toEqual(['One', 'Two']);
  });

  test('refuses a DRM book', async () => {
    const error = await read({ docs: THREE, files: { 'META-INF/rights.xml': '<rights/>' } }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BookError);
    expect((error as BookError).code).toBe('drm');
  });
});
