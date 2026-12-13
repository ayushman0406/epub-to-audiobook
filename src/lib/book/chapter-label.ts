const UNITS = 'one|two|three|four|five|six|seven|eight|nine';
const TEENS = 'ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen';
const TENS = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
const ROMAN = '(?=[ivxlc])c{0,3}(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})';

/** A chapter's number: "12", "XII", "Twelve". A pattern to build others from, for use without regard to case. */
export const CHAPTER_NUMBER = `(?:\\d+|(?:${TENS})(?:[-\\s]?(?:${UNITS}))?|${TEENS}|${UNITS}|${ROMAN})`;

const LABEL = new RegExp(`^(?:(?:chapter|part|book|volume|section|act|scene)\\s+)?${CHAPTER_NUMBER}[.:]?$`, 'i');

/** Whether a heading only numbers its chapter: "Chapter 1", "PART TWO", "IV". */
export const isChapterLabel = (text: string) => LABEL.test(text.trim());
