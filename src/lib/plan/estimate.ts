import { wordCount } from '../book/blocks';
import type { Book } from '../book/types';

/** Measured on a whole novel: about 89,000 words in 10.6 hours. */
export const WORDS_PER_SECOND_AT_0_9 = 2.33;

export const estimateAudioSeconds = (words: number, speed: number) => words / ((WORDS_PER_SECOND_AT_0_9 * speed) / 0.9);

/** How fast the voice has been so far: the characters it read, the audio they made and the time that took. */
export interface Throughput { chars: number; audioSeconds: number; wallSeconds: number }

export const estimateWallSeconds = (remainingChars: number, t: Throughput) => (remainingChars * t.wallSeconds) / t.chars;

/** "1 h 55 min", "40 min" or "under a minute". */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return 'under a minute';
  const total = Math.round(seconds / 60);
  const [hours, minutes] = [Math.floor(total / 60), total % 60];
  return [hours > 0 ? `${hours} h` : '', minutes > 0 ? `${minutes} min` : ''].filter(Boolean).join(' ');
}

/** A book past either of these gets a warning. */
export const LONG_BOOK = { pages: 1500, audioHours: 40 } as const;
export const SLOW_WARNING_HOURS = 12;

const WORDS_PER_PAGE = 275;

export function pagesFor(book: Book): number {
  const words = book.chapters.reduce((sum, chapter) => sum + wordCount(chapter.blocks), 0);
  return book.pageCount ?? Math.max(1, Math.round(words / WORDS_PER_PAGE));
}
