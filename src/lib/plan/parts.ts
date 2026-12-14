import type { Block, Book, Chapter } from '../book/types';
import { toSpeechText } from '../speech/normalize';
import { cardinal } from '../speech/numbers';
import { PAUSE } from '../speech/pauses';
import { cut, pauseAfter, sentences } from '../speech/split';
import { estimateAudioSeconds } from './estimate';

/** Seconds of audio in a part, which is made, saved and played as one. The first of a book is short, so that listening can start soon. */
export const PART_SECONDS = { firstMax: 75, min: 120, target: 180, max: 240 } as const;
/** Parts stay short until this much is made: a title page can be a part of a few words. */
const SHORT_UNTIL_SECONDS = 60;

export interface SpeechBlock { text: string; pauseAfter: number }
/** `chapter` counts the ticked chapters only. */
export interface PartSpec { index: number; chapter: number; blocks: SpeechBlock[]; words: number; chars: number }
export interface PlannedChapter { title: string; firstPart: number; partCount: number }

/** The lines at the start of a chapter that can repeat its title: headings, or paragraphs no longer than this. */
const TITLE_LINES = 3;
const TITLE_LINE_LENGTH = 80;

function takeWhile<T>(list: T[], test: (item: T) => boolean): T[] {
  const end = list.findIndex((item) => !test(item));
  return end < 0 ? list : list.slice(0, end);
}

/** A text's words between spaces, with numbers written out, so that "CHAPTER I." matches "Chapter 1" and "Chapter One". */
function wordsOf(text: string): string {
  const spoken = toSpeechText(text, 'heading').toLowerCase().replace(/\d{1,12}/g, (digits) => ` ${cardinal(Number(digits))} `);
  return ` ${(spoken.match(/[\p{L}\p{N}]+/gu) ?? []).join(' ')} `;
}

/** A chapter's text with its title in front, said only once. */
function withTitle({ title, blocks }: Chapter): Block[] {
  const titleWords = wordsOf(title);
  const textOf = (block: Block) => (block.kind === 'sceneBreak' ? '' : block.text);
  const isInTitle = (block: Block) => titleWords.includes(wordsOf(textOf(block)));
  const opening = takeWhile(blocks.slice(0, TITLE_LINES), (block) =>
    block.kind === 'heading' || (block.kind === 'paragraph' && block.text.length <= TITLE_LINE_LENGTH));

  // The headings may say all of the title and more: "Part I" and "Chapter One" for "Chapter One".
  const headings = takeWhile(opening, (block) => block.kind === 'heading');
  const printed = wordsOf(headings.map(textOf).join(' — '));
  if (printed.includes(titleWords) && !headings.every(isInTitle)) return blocks;
  return [{ kind: 'heading', text: title }, ...opening.filter((block) => !isInTitle(block)), ...blocks.slice(opening.length)];
}

export function speechBlocksForChapter(chapter: Chapter): SpeechBlock[] {
  const spoken: SpeechBlock[] = [];
  for (const block of withTitle(chapter)) {
    const last = spoken.at(-1);
    if (block.kind === 'sceneBreak') {
      if (last?.pauseAfter === PAUSE.afterParagraph) last.pauseAfter = PAUSE.sceneBreak;
      continue;
    }
    const text = toSpeechText(block.text, block.kind);
    if (text) spoken.push({ text, pauseAfter: block.kind === 'heading' ? PAUSE.afterHeading : PAUSE.afterParagraph });
  }
  const last = spoken.at(-1);
  if (last) last.pauseAfter = PAUSE.afterChapter;
  return spoken;
}

const countWords = (text: string) => text.match(/\S+/g)?.length ?? 0;

/** Cuts a sentence of more than `limit` words, at its clauses where it can. The pieces join back to the same text. */
function cutSentence(sentence: string, limit: number, level: 0 | 1 | 2 = 0): string[] {
  if (countWords(sentence) <= limit) return [sentence];
  return cut(sentence, level).flatMap((piece) => cutSentence(piece, limit, level === 0 ? 1 : 2));
}

/** Cuts a block of more than `limit` words, between sentences where it can. */
function cutBlock(block: SpeechBlock, limit: number): SpeechBlock[] {
  if (countWords(block.text) <= limit) return [block];
  const pieces = [''];
  for (const next of sentences(block.text).flatMap((sentence) => cutSentence(`${sentence} `, limit))) {
    if (countWords(pieces.at(-1) + next) <= limit) pieces.push(pieces.pop() + next);
    else pieces.push(next);
  }
  return pieces.map((piece) => piece.trim()).map((text, i) => ({ text, pauseAfter: i === pieces.length - 1 ? block.pauseAfter : pauseAfter(text) }));
}

export function planParts(book: Book, ticked: boolean[], speed: number): { parts: PartSpec[]; chapters: PlannedChapter[] } {
  const seconds = (words: number) => estimateAudioSeconds(words, speed);
  const limit = Math.floor(PART_SECONDS.firstMax / seconds(1));
  const parts: PartSpec[] = [];
  const chapters: PlannedChapter[] = [];
  let isShort = true;

  for (const chapter of book.chapters.filter((_, i) => ticked[i])) {
    const pieces = speechBlocksForChapter(chapter).flatMap((block) => cutBlock(block, limit));
    if (pieces.length === 0) continue;
    const firstPart = parts.length;
    let part: PartSpec | undefined;
    for (const piece of pieces) {
      const words = countWords(piece.text);
      const isFull = part && (isShort
        ? seconds(part.words + words) > PART_SECONDS.firstMax
        : seconds(part.words + words) > PART_SECONDS.target && seconds(part.words) >= PART_SECONDS.min);
      if (!part || isFull) {
        isShort &&= seconds(parts.reduce((sum, { words }) => sum + words, 0)) < SHORT_UNTIL_SECONDS;
        parts.push(part = { index: parts.length, chapter: chapters.length, blocks: [], words: 0, chars: 0 });
      }
      part.blocks.push(piece);
      part.words += words;
      part.chars += piece.text.length;
    }
    chapters.push({ title: chapter.title, firstPart, partCount: parts.length - firstPart });
  }
  return { parts, chapters };
}
