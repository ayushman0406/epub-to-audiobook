import { describe, expect, it } from 'vitest';
import type { Book } from '../../src/lib/book/types';
import { chapterStats, tickedTotals } from '../../src/lib/converter/stats';
import { planParts } from '../../src/lib/plan/parts';

const p = (text: string) => ({ kind: 'paragraph' as const, text });
const h = (text: string) => ({ kind: 'heading' as const, text });

const book: Book = {
  source: 'epub', title: 'A Book', author: 'Someone', language: 'en',
  chapters: [
    { title: 'Contents', matter: true, blocks: [p('One'), p('Two')] },
    { title: 'Chapter 1', matter: false, blocks: [p('It was 1984, and the clocks struck 13.'), p('Mr. Smith hurried home.')] },
    { title: 'Chapter 2', matter: false, blocks: [h('Chapter Two'), p('The shop was small, and it smelt of dust.')] },
  ],
};

describe('chapterStats', () => {
  it('counts the words and characters the voice will say in each chapter, as the parts do', () => {
    const stats = chapterStats(book);
    book.chapters.forEach((_, i) => {
      const { parts } = planParts(book, book.chapters.map((__, j) => j === i), 0.9);
      expect(stats[i]).toMatchObject({
        words: parts.reduce((sum, part) => sum + part.words, 0),
        chars: parts.reduce((sum, part) => sum + part.chars, 0),
      });
    });
  });

  it('keeps the spoken blocks, title included', () => {
    expect(chapterStats(book)[1]!.blocks.map((block) => block.text)[0]).toBe('Chapter 1');
  });
});

describe('tickedTotals', () => {
  it('adds up the ticked chapters', () => {
    const stats = [{ words: 2, chars: 10, blocks: [] }, { words: 3, chars: 20, blocks: [] }, { words: 5, chars: 40, blocks: [] }];
    expect(tickedTotals(stats, [true, false, true])).toEqual({ words: 7, chars: 50 });
    expect(tickedTotals(stats, [false, false, false])).toEqual({ words: 0, chars: 0 });
  });
});
