import type { Book } from '../book/types';
import { type SpeechBlock, speechBlocksForChapter } from '../plan/parts';

/** What the voice will say in a chapter, and how much of it there is. */
export interface ChapterStats { words: number; chars: number; blocks: SpeechBlock[] }

const countWords = (text: string) => text.match(/\S+/g)?.length ?? 0;

/** Done once when a book is read, so that ticking a chapter doesn't plan the whole book again. */
export function chapterStats(book: Book): ChapterStats[] {
  return book.chapters.map((chapter) => {
    const blocks = speechBlocksForChapter(chapter);
    return {
      blocks,
      words: blocks.reduce((sum, { text }) => sum + countWords(text), 0),
      chars: blocks.reduce((sum, { text }) => sum + text.length, 0),
    };
  });
}

export function tickedTotals(stats: ChapterStats[], ticked: boolean[]): { words: number; chars: number } {
  return stats.reduce((sum, { words, chars }, i) => (ticked[i] ? { words: sum.words + words, chars: sum.chars + chars } : sum), { words: 0, chars: 0 });
}
