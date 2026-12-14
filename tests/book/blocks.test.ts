import { expect, it } from 'vitest';
import { openingPages } from '../../src/lib/book/blocks';
import type { Block } from '../../src/lib/book/types';

const paragraphOf = (words: number): Block => ({ kind: 'paragraph', text: 'word '.repeat(words) });

it('ticks the opening pages when there is something to read in them', () => {
  const isTicked = (...blocks: Block[]) => openingPages(blocks).map((chapter) => !chapter.matter);
  expect(isTicked()).toEqual([]);
  expect(isTicked(paragraphOf(149))).toEqual([false]);
  expect(isTicked(paragraphOf(150))).toEqual([true]);
  const notice: Block[] = [paragraphOf(200), { kind: 'paragraph', text: '*** START OF THE PROJECT GUTENBERG EBOOK EMMA ***' }];
  expect(isTicked(...notice, paragraphOf(149))).toEqual([false]);
  expect(isTicked(...notice, paragraphOf(150))).toEqual([true]);
});
