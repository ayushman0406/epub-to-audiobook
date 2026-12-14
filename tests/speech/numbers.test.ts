import { describe, expect, it } from 'vitest';
import { cardinal, fromRoman, ordinal, yearWords } from '../../src/lib/speech/numbers';

describe('cardinal', () => {
  it.each([
    [0, 'zero'], [7, 'seven'], [13, 'thirteen'], [20, 'twenty'], [21, 'twenty-one'], [100, 'one hundred'], [342, 'three hundred forty-two'],
    [1000, 'one thousand'], [1250, 'one thousand two hundred fifty'], [3_000_017, 'three million seventeen'],
    [999_999_999_999, 'nine hundred ninety-nine billion nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine'],
  ])('%d is %s', (n, words) => expect(cardinal(n)).toBe(words));
});

describe('ordinal', () => {
  it.each([
    [1, 'first'], [2, 'second'], [3, 'third'], [5, 'fifth'], [8, 'eighth'], [9, 'ninth'], [12, 'twelfth'], [20, 'twentieth'], [21, 'twenty-first'],
    [100, 'one hundredth'], [102, 'one hundred second'], [1000, 'one thousandth'],
  ])('%d is %s', (n, words) => expect(ordinal(n)).toBe(words));
});

describe('yearWords', () => {
  it.each([
    [1100, 'eleven hundred'], [1900, 'nineteen hundred'], [1905, 'nineteen oh five'], [1984, 'nineteen eighty-four'], [2000, 'two thousand'],
    [2005, 'two thousand five'], [2010, 'twenty ten'], [2026, 'twenty twenty-six'],
  ])('%d is %s', (y, words) => expect(yearWords(y)).toBe(words));
});

describe('fromRoman', () => {
  it.each([['I', 1], ['IV', 4], ['IX', 9], ['XIV', 14], ['XL', 40], ['LXXXVIII', 88], ['XC', 90], ['CXXXV', 135]])('%s is %d', (text, n) => expect(fromRoman(text)).toBe(n));
  it.each(['', 'IIII', 'VX', 'IC', 'LL', 'ABC', 'iv'])('%j is none', (text) => expect(fromRoman(text)).toBeUndefined());
});
