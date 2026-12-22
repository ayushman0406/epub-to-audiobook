import { describe, expect, it } from 'vitest';
import { isTheme, themeAt } from '../../src/lib/site/theme';

describe('themeAt', () => {
  it('is day from 6, sunset from 17 and night from 20 until 6', () => {
    const hours = (theme: string) => Array.from({ length: 24 }, (_, hour) => hour).filter((hour) => themeAt(hour) === theme);
    expect(hours('day')).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    expect(hours('sunset')).toEqual([17, 18, 19]);
    expect(hours('night')).toEqual([0, 1, 2, 3, 4, 5, 20, 21, 22, 23]);
  });
});

describe('isTheme', () => {
  it('knows the three themes and nothing else', () => {
    expect(['day', 'sunset', 'night'].every(isTheme)).toBe(true);
    for (const other of ['', 'Day', 'toString', 'dark', null, undefined, 1]) expect(isTheme(other)).toBe(false);
  });
});
