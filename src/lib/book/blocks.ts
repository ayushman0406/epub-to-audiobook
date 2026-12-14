import type { Block, Chapter } from './types';

/** The title page and the like run to fewer words than this. A preface or an introduction runs to more. */
const OPENING_PAGES_MIN_WORDS = 150;

/** Whether the blocks hold anything to say. Scene breaks and lone signs don't. */
export const hasText = (blocks: Block[]) => blocks.some((block) => block.kind !== 'sceneBreak' && /[\p{L}\p{N}]/u.test(block.text));

export const wordCount = (blocks: Block[]) =>
  blocks.reduce((n, block) => n + (block.kind === 'sceneBreak' ? 0 : block.text.split(/\s+/).filter(Boolean).length), 0);

/** Project Gutenberg prints this line between its own notice and the book. */
const GUTENBERG_START = /^\*{3} ?START OF (THE|THIS) PROJECT GUTENBERG EBOOK/;

/** Makes what stands before the first chapter a chapter of its own, if there is anything to read in it. */
export function openingPages(blocks: Block[]): Chapter[] {
  if (!hasText(blocks)) return [];
  const start = blocks.findIndex((block) => block.kind !== 'sceneBreak' && GUTENBERG_START.test(block.text));
  return [{ title: 'Opening pages', matter: wordCount(blocks.slice(start + 1)) < OPENING_PAGES_MIN_WORDS, blocks }];
}
