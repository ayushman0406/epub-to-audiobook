import type { SpeechBlock } from '../plan/parts';
import { sentences } from '../speech/split';

const ENDS_SENTENCE = /[.!?…]["'”’)\]]*$/;

/** The blocks as one text to say, with a full stop after a title that has none, so that the voice pauses there. */
export const spokenText = (blocks: SpeechBlock[]) => blocks.map(({ text }) => (ENDS_SENTENCE.test(text) ? text : `${text}.`)).join(' ');

/** Cuts at the last space within `limit` characters, or in the middle of a word that has none. */
function cutAtWord(text: string, limit: number): string {
  const space = text.slice(0, limit + 1).lastIndexOf(' ');
  return (space > 0 ? text.slice(0, space) : text.slice(0, limit)).trimEnd();
}

/** As much of the text as fits in `limit` characters, ending at the end of a sentence where one fits. */
export function cutAtSentence(text: string, limit: number): string {
  let kept = '';
  for (const sentence of sentences(text)) {
    const longer = kept ? `${kept} ${sentence}` : sentence;
    if (longer.length > limit) break;
    kept = longer;
  }
  return kept || cutAtWord(text, limit);
}

/** The start of the ticked chapters, or of the book when none is ticked, as text to say, cut at a sentence end. */
export function tickedOpening(chapters: SpeechBlock[][], ticked: boolean[], limit: number): string {
  const chosen = ticked.some(Boolean) ? chapters.filter((_, i) => ticked[i]) : chapters;
  let text = '';
  for (const blocks of chosen) {
    if (text.length > limit) break;
    text = [text, spokenText(blocks)].filter(Boolean).join(' ');
  }
  return cutAtSentence(text, limit);
}

/** The first `limit` characters of a chapter as paragraphs, the last cut at a word. */
export function openingLines(blocks: SpeechBlock[], limit: number): string[] {
  const lines: string[] = [];
  let left = limit;
  for (const { text } of blocks) {
    if (text.length <= left) {
      lines.push(text);
      left -= text.length;
      continue;
    }
    if (left > 0) lines.push(`${cutAtWord(text, left)}…`);
    break;
  }
  return lines;
}
