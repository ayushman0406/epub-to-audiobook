import { ABBREVIATIONS, INITIALS } from './abbreviations';
import { AMOUNTS } from './amounts';
import { readFirstNumeral, readNumerals } from './numerals';
import { fromRoman } from './numbers';
import { apply, re, type Rule } from './rules';

/** Kept in capitals when other words are not. eSpeak, which turns the text into sounds, says them right. */
export const ACRONYMS = ['AI', 'BBC', 'CEO', 'CIA', 'DNA', 'EU', 'FBI', 'ID', 'NASA', 'NATO', 'OK', 'TV', 'UK', 'UN', 'USA'];
/** Words as well as acronyms. They are words in a passage set in capitals. */
const MAYBE_ACRONYMS = ['GI', 'IT', 'LA', 'MIT', 'US'];
/** eSpeak reads these as words ("ick" for IQ) unless the letters are kept apart. */
const SPELLED_OUT = [
  'ACLU', 'AP', 'DEA', 'EMS', 'EMT', 'EPA', 'ER', 'ESP', 'ETA', 'FAQ', 'GOP', 'ICU', 'IMF', 'IPO', 'IQ', 'IRA', 'NGO', 'NYC', 'PLO', 'POW', 'SEC',
  'SOS', 'TSA', 'USS', 'VIP', 'YMCA',
];

const CHARACTERS: Rule[] = [
  [/[ﬀ-ﬆ]/g, (ligature) => ligature.normalize('NFKC')],
  [/[­​-‍⁠﻿]/g, ''],
  [/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}️⃣]/gu, ''],
  [/\s*\[\d+(?:\s*[,;–-]\s*\d+)*\]/g, ''],
  [/\b(?:https?:\/\/(?:\swww\.)?|www\.)\S*[^\s.,;:!?'"”’)\]]/gi, 'link'],
];

const PRONOUN = '(?:he|she|him|her|his|hers|himself|herself)';
const PUNCTUATION: Rule[] = [
  [/[“”„‟«»″]/g, '"'],
  [/[‘’‚‛′]/g, "'"],
  [/[‐‑]|−(?=\p{L})/gu, '-'],
  [/\s*(?:-{2,}|―)\s*/g, '—'],
  [/(?<!\d)\s+[–−-]\s+|\s+[–−-]\s+(?!\d)/g, '—'],
  [/(?<=\p{L})–(?=\p{L})/gu, '-'],
  [/\s*\.(?:\s*\.){2,}|\s+…/g, '…'],
  [/(?<=\d)\s*\*\s*(?=\d)/g, ' times '],
  [/\*+/g, ''],
  [/~(?=\d)/g, 'about '],
  [/#(?=\d)/g, 'number '],
  [/#(?=\p{L})/gu, 'hashtag '],
  [/\band\/or\b/g, 'and or'],
  [re(`\\b(${PRONOUN})/(?=${PRONOUN}\\b)`, 'giu'), '$1 or '],
  [/(?<=\p{Lu}{2})\/(?=\p{Lu}{2})/gu, ' '],
  [/(?<=\p{Lu}{2})s\b/gu, "'s"],
];

/** Each word, with the words on either side of it when only a space or a hyphen lies between. */
const WORDS = re(`(?:(?<=([\\p{L}']+)[\\s-]+)|)([\\p{L}\\p{N}]+(?:'[\\p{L}\\p{N}]+)*)(?:(?=[\\s-]+([\\p{L}']+))|)`);
const isCapitals = (word: string | undefined) => word !== undefined && /^(?=(?:'?\p{Lu}){2})[\p{Lu}']+$/u.test(word);

/** Lowers words in capitals. eSpeak would spell the short ones: "G-O-D". */
function lowerCapitals(text: string): string {
  return text.replace(WORDS, (whole, before: string | undefined, _, after: string | undefined, at: number) => {
    const [word = '', tail = ''] = whole.split(/(?='s$)/);
    if (!isCapitals(word) || ACRONYMS.includes(word) || fromRoman(word) !== undefined) return whole;
    if (SPELLED_OUT.includes(word)) return [...word].join('-') + tail;
    // Some books set the first words of a chapter in capitals, or only the first.
    const standsAlone = !isCapitals(before) && !isCapitals(after) && !(word === 'IT' && at === 0);
    if (MAYBE_ACRONYMS.includes(word) && (standsAlone || (word === 'US' && before === 'THE'))) return whole;
    return whole.toLowerCase();
  });
}

/** Rewrites a heading or paragraph the way a reader would say it. The result is '' when there is nothing to say. */
export function toSpeechText(text: string, kind: 'heading' | 'paragraph'): string {
  const plain = apply(text.normalize('NFC'), [...CHARACTERS, ...PUNCTUATION, ...ABBREVIATIONS]);
  const named = apply(readFirstNumeral(plain, kind), INITIALS);
  return lowerCapitals(apply(readNumerals(named, kind), AMOUNTS)).replace(/\s+/g, ' ').trim();
}
