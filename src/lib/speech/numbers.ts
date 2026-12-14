const UNITS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen',
  'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES: [number, string][] = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand'], [100, 'hundred']];

/** A whole number from 0 to 999,999,999,999 in words. */
export function cardinal(n: number): string {
  for (const [size, name] of SCALES) {
    if (n < size) continue;
    const rest = n % size;
    return `${cardinal(Math.floor(n / size))} ${name}${rest > 0 ? ` ${cardinal(rest)}` : ''}`;
  }
  if (n < 20) return UNITS[n]!;
  return TENS[Math.floor(n / 10)]! + (n % 10 > 0 ? `-${UNITS[n % 10]}` : '');
}

const IRREGULAR: Record<string, string> = {
  one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth',
};

/** "twenty-first" for 21. */
export const ordinal = (n: number) =>
  cardinal(n).replace(/\w+$/, (last) => IRREGULAR[last] ?? `${last.replace(/y$/, 'ie')}th`);

/** A year as people say it: "nineteen oh five", "two thousand five". */
export function yearWords(y: number): string {
  if (y % 1000 < 10) return cardinal(y);
  const [century, year] = [cardinal(Math.floor(y / 100)), y % 100];
  if (year === 0) return `${century} hundred`;
  return `${century} ${year < 10 ? 'oh ' : ''}${cardinal(year)}`;
}

/** Matches a Roman numeral up to 399 in capitals. Nothing in a book is numbered higher, and D and M make words. */
export const ROMAN = '(?=[CLXVI])C{0,3}(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})';
const ROMAN_ONLY = new RegExp(`^${ROMAN}$`);
const LETTERS: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };

/** 14 for "XIV", and undefined for anything that isn't a numeral. */
export function fromRoman(text: string): number | undefined {
  if (!ROMAN_ONLY.test(text)) return undefined;
  const values = [...text].map((letter) => LETTERS[letter]!);
  return values.reduce((sum, value, i) => sum + (value < (values[i + 1] ?? 0) ? -value : value), 0);
}
