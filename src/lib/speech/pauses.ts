/** Seconds of silence after each kind of text. */
export const PAUSE = {
  afterHeading: 0.9, afterParagraph: 0.55, afterChapter: 2.2, sceneBreak: 1.2, afterSentence: 0.32, afterClause: 0.18,
} as const;

/** The most sounds in one chunk. Kokoro drops whatever comes after 510, and it also counts the punctuation, which we don't. */
export const TOKEN_TARGET = 400;
