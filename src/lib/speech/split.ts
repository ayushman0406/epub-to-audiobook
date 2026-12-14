import { PAUSE, TOKEN_TARGET } from './pauses';

/** Text to synthesize in one go, and the seconds of silence after it. */
export interface Chunk { text: string; pauseAfter: number }

const SEGMENTER = new Intl.Segmenter('en', { granularity: 'sentence' });
/** The segmenter ends a sentence at every "!" and "?", even in `"Stop!" he said.` */
const GOES_ON = /^["'([]*\p{Ll}/u;

export function sentences(text: string): string[] {
  const found: string[] = [];
  for (const { segment } of SEGMENTER.segment(text)) {
    const sentence = segment.trim();
    if (found.length > 0 && GOES_ON.test(sentence)) found.push(`${found.pop()} ${sentence}`);
    else if (sentence) found.push(sentence);
  }
  return found;
}

/** Everything up to a break, with the closing quotes and the space after it. Text with no capitals can still hold the end of a sentence. */
const PIECES = [
  /.+?(?:—(?:["')\]]+(?=\s|$))?\s*|(?:[;:]|(?<=\p{Ll})[.!?…])["')\]]*\s+|$)/gsu,
  /.+?(?:,["')\]]*\s+|$)/gsu,
];

/** Cuts at the space nearest the middle, or through a word that has none. */
function halve(text: string): string[] {
  const middle = text.trimEnd().length / 2;
  const gaps = [...text.trimEnd().matchAll(/\s+/g)].map((gap) => gap.index + gap[0].length);
  if (gaps.length > 0) {
    const cut = gaps.reduce((best, gap) => (Math.abs(gap - middle) < Math.abs(best - middle) ? gap : best));
    return [text.slice(0, cut), text.slice(cut)];
  }
  const characters = [...text];
  const half = Math.ceil(characters.length / 2);
  return [characters.slice(0, half).join(''), characters.slice(half).join('')].filter(Boolean);
}

/** Cuts after semicolons, colons and dashes (level 0), after commas (1), or in two near the middle (2). The pieces join back to the same text. */
export const cut = (text: string, level: 0 | 1 | 2): string[] => (level === 2 ? halve(text) : text.match(PIECES[level]!) ?? []);

export const splitFiner = (text: string, level: 0 | 1 | 2): string[] => cut(text, level).map((piece) => piece.trim());

/** Seconds of silence between a piece of a paragraph and the next. */
export const pauseAfter = (piece: string) => (/[.!?…]["')\]]*$/.test(piece) ? PAUSE.afterSentence : PAUSE.afterClause);

const SURELY_SHORT = 200;

/** Splits a paragraph in sentences, and a sentence too long for the model in as few pieces as fit. */
export async function splitForModel(text: string, countTokens: (text: string) => Promise<number>, target = TOKEN_TARGET): Promise<Chunk[]> {
  const fits = async (piece: string) => (await countTokens(piece)) <= target;

  async function divide(piece: string, level: 0 | 1 | 2 = 0): Promise<string[]> {
    if (await fits(piece)) return [piece];
    const pieces = cut(piece, level);
    if (level === 2 && pieces.length < 2) return pieces;
    return (await Promise.all(pieces.map((smaller) => divide(smaller, level === 0 ? 1 : 2)))).flat();
  }

  const chunks: string[] = [];
  for (const sentence of sentences(text.replace(/\s+/g, ' '))) {
    let chunk = '';
    for (const piece of sentence.length <= SURELY_SHORT ? [sentence] : await divide(sentence)) {
      if (chunk && !(await fits(chunk + piece))) {
        chunks.push(chunk);
        chunk = '';
      }
      chunk += piece;
    }
    chunks.push(chunk);
  }
  return chunks.map((chunk) => chunk.trim()).map((chunk) => ({ text: chunk, pauseAfter: pauseAfter(chunk) }));
}
