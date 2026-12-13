import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { readBook } from '../../src/lib/book/read-book';
import type { Book } from '../../src/lib/book/types';
import { pdfjsNode } from '../helpers/pdfjs-node';

describe('the sample book', () => {
  let book: Book;
  let texts: string[];
  beforeAll(async () => {
    const bytes = readFileSync(new URL('../../public/sample/five-fables.pdf', import.meta.url));
    book = await readBook(bytes, 'five-fables.pdf', { loadPdfjs: pdfjsNode });
    texts = book.chapters.flatMap((c) => c.blocks.flatMap((b) => (b.kind === 'sceneBreak' ? [] : [b.text])));
  });

  it('has a title, an author and a chapter for each fable', () => {
    expect(book).toMatchObject({ title: 'Five Fables from Aesop', author: 'Aesop', language: 'en', pageCount: 6 });
    expect(book.chapters.map((c) => c.title)).toEqual([
      'Opening pages', 'The Fox and the Grapes', 'The Lion and the Mouse', 'The Hare and the Tortoise', 'The Shepherd’s Boy and the Wolf', 'The North Wind and the Sun',
    ]);
    expect(book.chapters.map((c) => c.matter)).toEqual([true, false, false, false, false, false]);
  });

  it('keeps the words of the fables and nothing else', () => {
    const source = readFileSync(new URL('../../samples/five-fables.txt', import.meta.url), 'utf8');
    const paragraphs = source.trim().split(/\n{2,}/).map((paragraph) => paragraph.replace(/\n/g, ' '));
    expect(texts.slice(2)).toEqual(paragraphs);
    expect(texts.slice(0, 2)).toEqual(['Five Fables from Aesop', 'Translated by George Fyler Townsend']);
  });

  it('shows what is left out: the running head, a page number, a footnote and its marker', () => {
    const second = book.pdfPreview![1]!;
    expect(second.filter((line) => line.dropped)).toEqual([
      { text: 'FIVE FABLES FROM AESOP', dropped: 'header' },
      { text: '1', dropped: 'note-marker' },
      { text: '1 The saying “sour grapes” comes from this fable.', dropped: 'footnote' },
      { text: '2', dropped: 'page-number' },
    ]);
    expect(texts.join('\n')).not.toMatch(/FIVE FABLES FROM AESOP|sour grapes|^\d+$/m);
  });

  it('joins the word that is split between two lines', () => {
    const split = book.pdfPreview!.flat().filter((line) => line.text.endsWith('-'));
    expect(split).toHaveLength(1);
    expect(texts.join('\n')).not.toMatch(/\w- /);
  });
});
