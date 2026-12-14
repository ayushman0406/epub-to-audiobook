import { ROMAN } from './numbers';
import { END, NOT_IN_WORD, re, STARTERS, type Rule } from './rules';

/** The abbreviation belongs to the name after it. "Gen Z" is no general. */
const BEFORE_NAME = `(?=\\s+(?!${STARTERS})\\p{Lu}[\\p{L}.'])`;
const AFTER_NAME = "(?<=\\p{Lu}[\\p{L}']*,?\\s)";
const AFTER_NAME_OR_ORDINAL = "(?<=(?:\\p{Lu}[\\p{L}']*|\\d(?:st|nd|rd|th))\\s)";
const BEFORE_NUMBER = `(?=\\d|(?:[VX](?!\\.)|(?=[CLXVI]{2})${ROMAN})${NOT_IN_WORD})`;

const each = (names: Record<string, string>, rules: (short: string, long: string) => Rule[]) =>
  Object.entries(names).flatMap(([short, long]) => rules(short, long));
/** For an abbreviation that can end a sentence, when its full stop has to stay. */
const closing = (before: string) => (short: string, long: string): Rule[] => [
  [re(`${before}${short}\\.${END}`), `${long}.`],
  [re(`${before}${short}\\b\\.?`), long],
];

export const ABBREVIATIONS: Rule[] = [
  ...each({ 'M[Rr]': 'Mister', 'M[Rr][Ss]': 'Missus', 'D[Rr]': 'Doctor' }, (short, long) => [[re(`\\b${short}\\.`), long]]),
  [/\bMs\b\.?/g, 'Mizz'],
  ...each({
    Messrs: 'Messrs', Mme: 'Madame', Mlle: 'Mademoiselle', Prof: 'Professor', Rev: 'Reverend', Hon: 'Honorable', Fr: 'Father', Sen: 'Senator', Rep: 'Representative',
    Gov: 'Governor', Adm: 'Admiral', Gen: 'General', Col: 'Colonel', Maj: 'Major', Capt: 'Captain', Cmdr: 'Commander', Lt: 'Lieutenant',
    Sgt: 'Sergeant', Cpl: 'Corporal', Pvt: 'Private', Supt: 'Superintendent', Insp: 'Inspector', Det: 'Detective', Mt: 'Mount', Ft: 'Fort', St: 'Saint',
  }, (short, long) => [[re(`\\b${short}\\b\\.?${BEFORE_NAME}`), long]]),
  ...each({
    Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', Aug: 'August', 'Sept?': 'September', Oct: 'October', Nov: 'November', Dec: 'December',
  }, (short, long) => [[re(`\\b${short}\\.(?=\\s+\\d)`), long]]),
  ...each({ St: 'Street', Ave: 'Avenue', Blvd: 'Boulevard', Rd: 'Road' }, closing(AFTER_NAME_OR_ORDINAL)),
  ...each({ Jr: 'Junior', Sr: 'Senior', Esq: 'Esquire', Bros: 'Brothers' }, closing(AFTER_NAME)),
  ...each({ 'Ph\\.\\s?D': 'PhD', 'A\\.\\s?D': 'A-D', 'B\\.\\s?C': 'B-C' }, closing('\\b')),
  [re(`${AFTER_NAME}v\\.(?=\\s+\\p{Lu})`), 'versus'],
  [/\bvs\b\.?/g, 'versus'],
  [/\be\.\s?g\./g, 'for example'],
  [/\bE\.\s?g\./g, 'For example'],
  [/\bi\.\s?e\./g, 'that is'],
  [/\bI\.\s?e\./g, 'That is'],
  [/\bca?\.\s*(?=\d{3})/g, 'circa '],
  [/\b([Aa])pprox\b\.?/g, '$1pproximately'],
  [/\b([Gg])ovt\b\.?/g, '$1overnment'],
  [re(`\\b([Nn])o(s?)\\.\\s*${BEFORE_NUMBER}`, 'giu'), (_, n, s) => `${n}umber${s} `],
  [re(`\\b([Pp])\\.\\s*${BEFORE_NUMBER}`, 'giu'), '$1age '],
  [re(`\\b([Pp])p\\.\\s*${BEFORE_NUMBER}`, 'giu'), '$1ages '],
  [re(`\\b([Cc])h\\.\\s*${BEFORE_NUMBER}`, 'giu'), '$1hapter '],
  [/\bApt\.\s*(?=\d)/g, 'Apartment '],
  [/\b([Ff])ig(s?)\.\s*(?=\d)/g, '$1igure$2 '],
  [/\b([Vv])ol(s?)\./g, '$1olume$2'],
  [/\bWW\s?(?:II|2)\b/g, 'World War 2'],
  [/\bWW\s?(?:I|1)\b/g, 'World War 1'],
  // Read as "at and T", "add", "see", "my five", "ack" and "co two" otherwise.
  [/\b(\p{Lu}{2,})&(?=\p{Lu})/gu, (_, letters) => `${[...letters!].join('-')} and `],
  [/\bAD(?=\s+\d)|(?<=\d\s?)AD\b/g, 'A-D'],
  [/(?<=\d\s?)CE\b/g, 'C-E'],
  [/\bMI(?=[56]\b)/g, 'M-I '],
  [/\bAK-?(?=\d)/g, 'A-K '],
  [/\bCO(?=2\b)/g, 'C-O '],
  // Full stops that can't end a sentence, where the voice would pause. Old books print one after a numeral: "Louis XIII. of France".
  [/(?<=\p{L}{2}|\s[CLXVI])\.(?=\s*[,;:])/gu, ''],
  [re(`(?<=\\b(?:Co|Corp|Inc|Ltd|al|cf|dept|etc|inst|viz)|\\p{L}\\s(?:${ROMAN}|${ROMAN.toLowerCase()}))\\.(?=\\s+\\p{Ll})`), ''],
];

/** "Vitamin C" and "plan B" name a thing by a letter. */
const LABELS = [
  'appendix', 'block', 'class', 'exhibit', 'figure', 'grade', 'group', 'hepatitis', 'letter', 'option', 'part', 'plan', 'point', 'section', 'team', 'type',
  'unit', 'vitamin', 'wing',
];
/** Headings use these too, with a letter or a numeral: "CHAPTER V." But in "the book V. S. Naipaul wrote" the V is an initial. */
const HEADING_LABELS = [...LABELS, 'act', 'book', 'chapter', 'scene', 'volume'].flatMap((label) => [label[0]!.toUpperCase() + label.slice(1), label.toUpperCase()]);
const LETTERED = `(?<!\\b(?:${[...LABELS, ...HEADING_LABELS].join('|')})\\s)`;
/** "B. Leasing" starts an item of a list, but "J. Edgar Hoover" is a name. */
const NOT_LISTED = '(?!^[A-E]\\.\\s+\\p{Lu}\\p{Ll})';
const ALONE = `${LETTERED}${NOT_LISTED}(?<![\\p{L}\\p{N}.'])`;
const SURNAME = `(?:\\p{Lu}\\.|(?!${STARTERS})\\p{Lu}[\\p{Ll}'])`;

/** Takes the full stops out of initials, which eSpeak and the voice read as the ends of sentences. */
export const INITIALS: Rule[] = [
  [re(`(?<![\\p{L}\\p{N}.])((?:\\p{Lu}\\.){2,})(?=\\s+(?!${STARTERS})\\p{Lu})`), (_, letters) => letters!.slice(0, -1).replace(/\./g, '-')],
  // Joined to the name, since an A standing alone is read as the article.
  [re(`${ALONE}A\\.\\s+(?=${SURNAME})`), 'A-'],
  [re(`${ALONE}I\\.(?=\\s+\\p{Lu}\\.)`), 'I'],
  [re(`${ALONE}([^\\P{Lu}I])\\.(?=\\s+${SURNAME})`), '$1'],
];
