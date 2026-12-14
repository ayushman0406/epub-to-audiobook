import { expect, it } from 'vitest';
import type { Book } from '../../src/lib/book/types';
import { estimateAudioSeconds, estimateWallSeconds, formatDuration, pagesFor } from '../../src/lib/plan/estimate';

const bookOf = (words: number, rest: Partial<Book> = {}): Book => ({
  source: 'epub', title: '', author: '', language: '', ...rest,
  chapters: [1, 2].map(() => ({ title: '', matter: false, blocks: [{ kind: 'paragraph', text: 'word '.repeat(words / 2) }] })),
});

it('estimates the length of the audio from its words and the speed', () => {
  expect(estimateAudioSeconds(2330, 0.9)).toBeCloseTo(1000);
  expect(estimateAudioSeconds(2330, 1.0)).toBeCloseTo(900);
});

it('estimates the time left from the speed so far', () => {
  expect(estimateWallSeconds(1000, { chars: 500, audioSeconds: 40, wallSeconds: 10 })).toBe(20);
});

it.each([
  [6900, '1 h 55 min'], [2400, '40 min'], [7200, '2 h'], [3599, '1 h'], [60, '1 min'], [59, 'under a minute'], [30, 'under a minute'],
])('writes %d seconds as %s', (seconds, text) => expect(formatDuration(seconds)).toBe(text));

it('counts the pages of a PDF, and works out those of an EPUB', () => {
  expect(pagesFor(bookOf(27_500))).toBe(100);
  expect(pagesFor(bookOf(27_500, { source: 'pdf', pageCount: 312 }))).toBe(312);
  expect(pagesFor(bookOf(20))).toBe(1);
});
