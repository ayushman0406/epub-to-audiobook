import { cardinal, ordinal, yearWords } from './numbers';
import { END, re, type Rule } from './rules';

const NUMBER = '\\d+(?:,\\d{3})*(?:\\.\\d+)?';
const ALONE = '(?<![\\p{L}\\d]|\\d[,.:])';
const NOT_LONGER = '(?![\\p{L}\\d]|[,.:]\\d)';

const CURRENCIES: Record<string, [one: string, many: string, part?: string, parts?: string]> = {
  '$': ['dollar', 'dollars', 'cent', 'cents'],
  '£': ['pound', 'pounds', 'penny', 'pence'],
  '€': ['euro', 'euros', 'cent', 'cents'],
  '₹': ['rupee', 'rupees', 'paisa', 'paise'],
  '¥': ['yen', 'yen'],
};
const SIGN = '[$£€₹¥]';
const SCALES: Record<string, string> = { k: 'thousand', m: 'million', bn: 'billion' };
const FRACTIONS: Record<number, string> = {
  2: 'half', 3: 'third', 4: 'quarter', 5: 'fifth', 6: 'sixth', 8: 'eighth', 10: 'tenth', 16: 'sixteenth',
};
const UNITS: Record<string, [one: string, many: string]> = {
  'km/h': ['kilometer per hour', 'kilometers per hour'], km: ['kilometer', 'kilometers'], cm: ['centimeter', 'centimeters'],
  mm: ['millimeter', 'millimeters'], kg: ['kilogram', 'kilograms'], ft: ['foot', 'feet'], lb: ['pound', 'pounds'],
  hr: ['hour', 'hours'], min: ['minute', 'minutes'], sec: ['second', 'seconds'],
};

function numberWords(digits: string): string {
  const [whole = '', fraction] = digits.replace(/,/g, '').split('.');
  const words = whole.length > 12 ? whole : cardinal(Number(whole));
  return fraction === undefined ? words : `${words} point ${[...fraction].map((digit) => cardinal(Number(digit))).join(' ')}`;
}

/** `isOneThing` is for "a $20 bill", which is a "twenty dollar bill". */
function moneyWords(sign: string, amount: string, scale: string | undefined, isOneThing: boolean): string {
  const [one, many, part, parts] = CURRENCIES[sign]!;
  if (scale) return `${numberWords(amount)} ${SCALES[scale.toLowerCase()] ?? scale} ${isOneThing ? one : many}`;
  const [whole = '', fraction = ''] = amount.split('.');
  if (fraction.length > 2 || (fraction && !part)) return `${numberWords(amount)} ${many}`;
  const small = Number(fraction.padEnd(2, '0'));
  const large = `${numberWords(whole)} ${isOneThing || whole === '1' ? one : many}`;
  const change = `${cardinal(small)} ${small === 1 ? part : parts}`;
  if (small === 0) return large;
  return Number(whole) === 0 ? change : `${large} and ${change}`;
}

function timeWords(hour: number, minutes = '0', half = ''): string {
  // "am" would be read as the word.
  const tail = half && (/a/i.test(half) ? ' a-m' : ' p m');
  const minute = Number(minutes);
  if (minute > 0) return `${cardinal(hour)} ${minute < 10 ? 'oh ' : ''}${cardinal(minute)}${tail}`;
  if (tail) return cardinal(hour) + tail;
  return cardinal(hour) + (hour > 12 ? ' hundred' : " o'clock");
}

/** Digit by digit, with a pause between the groups. "500-1000" and "997-1001" are ranges. */
function phoneWords(number: string): string {
  const groups = number.match(/\d+/g)!;
  const [from, to] = groups.map(Number) as [number, number];
  const isRange = groups.length === 2 && from !== 555 && from < to && (to < 2 * from || /0-\d+00$/.test(number));
  return isRange ? number : groups.map((group) => [...group].join(' ')).join(', ');
}
const plural = (words: string) => `${words.replace(/y$/, 'ie')}s`;

/** "Five eighths" for 5/8. Others are left to be read as two numbers, as "6/8 time" and "9/11" are. */
function fractionWords(top: number, bottom: number): string | undefined {
  const name = FRACTIONS[bottom];
  const isLowest = [2, 3, 5].every((divisor) => top % divisor > 0 || bottom % divisor > 0);
  return name && top < bottom && isLowest ? `${cardinal(top)} ${name}${top > 1 ? 's' : ''}` : undefined;
}

const NOUN = '(?=(\\s(?!(?:in|of|and|or|from|for|to|at|per|on|by|with|is|was)\\b)\\p{Ll})?)';
const TIME = '(?<![\\d:])(\\d{1,2})(?:[:.]([0-5]\\d))?\\s?([AaPp])(?:\\.\\s?[Mm]\\.|[Mm]\\b)';

export const AMOUNTS: Rule[] = [
  [/(?<![\d–-])(?:1-)?(?:\(\d{3}\)\s?|\d{3}-)?\d{3}-\d{4}(?![\d–-])/g, (number) => phoneWords(number)],
  [re(`${ALONE}(?<!${SIGN})911${NOT_LONGER}`), '9 1 1'],
  [/(?<![\d–-])\d+(?:[–-]\d+){2,}(?![\d–-])/g, (chain) => chain.replace(/[–-]/g, ' ')],
  [/(?<=\d)-(?=\d{5})/g, ' '],
  [re(`(?<=\\d%?)\\s?[–-]\\s?(?=${SIGN}?\\d)`), ' to '],
  [/(?<![\d/])(\d+\s)?(\d{1,2})\/(\d{1,2})(?![\d/])/g, (whole, count, top, bottom) => {
    const fraction = fractionWords(Number(top), Number(bottom));
    return fraction ? `${count ? `${count}and ` : ''}${fraction}` : whole;
  }],
  [/(?<=\d)\s?(?=[¼-¾⅐-⅞])/g, ' and '],
  [/(?<=\d)\/(?=\d)/g, ' '],
  [/(?<=\d)\s?x\s?(?=\d)/g, ' by '],
  [re(`${TIME}${END}`), (_, hour, minutes, half) => `${timeWords(Number(hour), minutes, half)}.`],
  [re(TIME), (_, hour, minutes, half) => timeWords(Number(hour), minutes, half)],
  [/(?<![\d:])(\d|1\d|2[0-4]):([0-5]\d)(?![\d:])/g, (_, hour, minutes) => timeWords(Number(hour), minutes)],
  [re(`\\bUS(?=\\$\\d)`), ''],
  [re(`(?<=\\p{L})(?=${SIGN}\\d)`), ' '],
  [re(`(\\ban?\\s)?(${SIGN})\\s?(${NUMBER})(?:\\s(hundred|thousand|million|billion|trillion)\\b|(bn|m|k)\\b)?${NOUN}`, 'giu'),
    (_, article, sign, amount, scale, short, noun) => (article ?? '') + moneyWords(sign!, amount!, scale ?? short, Boolean(article && noun))],
  [re(`(\\ban?\\s)?(${NUMBER})\\s?(km/h|(?:km|cm|mm|kg|ft|lb|hr|min|sec)(?=s?\\b))s?(?:\\.(?=\\s+\\p{Ll}))?`),
    (_, article, amount, unit) => `${article ?? ''}${amount} ${UNITS[unit!]![amount === '1' || article ? 0 : 1]}`],
  [re(`(${NUMBER})\\s?%`), (_, amount) => `${numberWords(amount!)} percent`],
  [/(\d{1,3}(?:,\d{3})*|\d{1,12})(?:st|nd|rd|th)\b/g, (_, digits) => ordinal(Number(digits!.replace(/,/g, '')))],
  [re(`${ALONE}'?([2-9]0)s${NOT_LONGER}`), (_, decade) => plural(cardinal(Number(decade)))],
  [re(`${ALONE}(1\\d{3}|20\\d\\d)(s?)${NOT_LONGER}`), (_, year, s) => (s ? plural(yearWords(Number(year))) : yearWords(Number(year)))],
];
