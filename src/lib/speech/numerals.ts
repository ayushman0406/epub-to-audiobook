import { fromRoman, ordinal, ROMAN } from './numbers';
import { NOT_IN_WORD, re, STARTERS } from './rules';

/** Kings, queens, popes and the like, whose numerals are ordinals: "Henry the eighth". */
const RULERS = [
  'Albert', 'Alexander', 'Alfonso', 'Amenhotep', 'Antiochus', 'Baldwin', 'Benedict', 'Boniface', 'Carlos', 'Catherine', 'Charles', 'Christian', 'Clement',
  'Constantine', 'Darius', 'David', 'Edward', 'Elizabeth', 'Ferdinand', 'Francis', 'Frederick', 'George', 'Gregory', 'Gustav', 'Haakon', 'Harald', 'Henry',
  'Innocent', 'Ivan', 'James', 'John', 'Joseph', 'Julius', 'Leo', 'Leopold', 'Louis', 'Mary', 'Mehmed', 'Murad', 'Napoleon', 'Nicholas', 'Olaf', 'Otto',
  'Paul', 'Peter', 'Philip', 'Pius', 'Ptolemy', 'Ramses', 'Ramesses', 'Richard', 'Robert', 'Seti', 'Sixtus', 'Stephen', 'Suleiman', 'Theodosius',
  'Thutmose', 'Urban', 'Victor', 'Wilhelm', 'William', 'Xerxes',
];
const TITLES = ['King', 'Queen', 'Emperor', 'Empress', 'Pope', 'Prince', 'Tsar', 'Czar', 'Kaiser', 'Sultan'];
const inCapitalsToo = (names: string[]) => [...names, ...names.map((name) => name.toUpperCase())].join('|');
/** One of those names, or any name after a title, but not the And of "The King And I". */
const RULER = `(?:${inCapitalsToo(RULERS)}|(?<=\\b(?:${inCapitalsToo(TITLES)})\\s)(?!A(?:nd|ND)\\b)\\p{Lu}\\p{L}+)`;
const NUMBERED = 'chapter|part|book|volume|section|act|scene|canto|page|article|appendix|class|figure|phase|plate|stage|table|title|type|war';

/** More numerals after the first: "Parts I–III", "chapters IV and V". The I of "Part I, I think" isn't one. */
const MORE = `(?:(?:\\s*[,&-]\\s*|\\s+(?:and|or|to)\\s+)(?![CIL]\\b)${ROMAN}${NOT_IN_WORD})*`;
/** A group that matches '' where the I of "Part I" is a numeral, and is undefined in "the part I like". */
const CLOSED = `(?:(?=$|\\s*[.,;:!?)\\]"'—…]|\\s+(?:of|and|or|to)\\b)()|)`;

/** A group for a letter that stands alone after the numeral. */
const NEXT_LETTER = '(?:(?=\\s+(\\p{L})\\b)|)';

const isOneCase = (text: string) => text === text.toUpperCase() || text === text.toLowerCase();
const digits = (numeral: string) => String(fromRoman(numeral.toUpperCase()));

/** Reads a numeral that stands alone or starts the text. "C. Results" starts with a letter and "V. Woolf", in a paragraph, with an initial. */
export function readFirstNumeral(text: string, kind: 'heading' | 'paragraph'): string {
  const shortest = kind === 'heading' ? 1 : 2;
  return text
    .replace(re(`^(?![CL]\\b)${ROMAN}(?=[.:]?$)`), digits)
    .replace(re(`^(?![CL]\\b)(?=[CLXVI]{${shortest}})${ROMAN}(?=[.:]\\s(?!\\p{Lu}\\.))`), digits)
    .replace(re(`^(?=[XVI]{2})${ROMAN}(?=\\s+["']?\\p{Lu})`), digits);
}

function isNumber(label: string, numeral: string, isClosed: boolean, nextLetter = ''): boolean {
  if (numeral.length > 1) return true;
  if (/[CL]/i.test(numeral)) return /^chapter$/i.test(label);
  // Both letters are initials in "the book V S Naipaul wrote", but not in "Part V A New Life".
  if (/[B-HJ-Z]/.test(nextLetter)) return false;
  return numeral !== 'I' || (isClosed && /^\p{Lu}/u.test(label) && !/^war$/i.test(label));
}

/** Turns Roman numerals into numbers. eSpeak reads "Henry VIII" as "Henry roman eight". */
export function readNumerals(text: string, kind: 'heading' | 'paragraph'): string {
  return text
    .replace(/\b(world war )(i)\b/gi, '$11')
    .replace(re(`\\b((?:${NUMBERED})s?)(\\s+)(${ROMAN})${NOT_IN_WORD}(${MORE})${CLOSED}${NEXT_LETTER}`, 'giu'),
      (whole, label: string, space: string, first: string, more: string, closed?: string, nextLetter?: string) => {
        if (!more && !isNumber(label, first, kind === 'heading' || closed !== undefined, nextLetter)) return whole;
        return label + space + digits(first) + more.replace(/[CLXVI]+/gi, (numeral) => (isOneCase(numeral) ? digits(numeral) : numeral));
      })
    .replace(re(`\\b(${RULER})\\s+(?![CL]\\b|[VX]\\.?\\s+(?!${STARTERS})\\p{Lu})(${ROMAN})${NOT_IN_WORD}${CLOSED}`),
      (whole, name: string, numeral: string, closed?: string) =>
        (numeral === 'I' && closed === undefined ? whole : `${name} the ${ordinal(fromRoman(numeral)!)}`))
    .replace(re(`(?<=\\p{Lu}[\\p{L}']*\\s)(?:II|IV|VI|IX|XI|XV|XX|XXX)${NOT_IN_WORD}`), digits)
    .replace(re(`(?<![\\p{L}\\p{N}'])(?=[LXVI]{3})(?!XXX)${ROMAN}${NOT_IN_WORD}`), digits)
    .replace(re(`(?<![\\p{L}\\p{N}'])IV${NOT_IN_WORD}`), 'I-V')
    .replace(re(`(?<![\\p{L}\\p{N}])\\((?=[xvi]+\\))(${ROMAN})\\)`, 'giu'), (_, numeral: string) => `(${digits(numeral)})`);
}
