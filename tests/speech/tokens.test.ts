import { expect, it } from 'vitest';
import { countPhonemeTokens } from '../../src/lib/speech/tokens';

it('counts a short sentence', async () => {
  const count = await countPhonemeTokens('Hello world.');
  expect(count).toBeGreaterThanOrEqual(5);
  expect(count).toBeLessThanOrEqual(30);
});

it('counts every part of a sentence that eSpeak reads in pieces', async () => {
  const [whole, first, second] = await Promise.all(['Yes, we can.', 'Yes', 'we can'].map(countPhonemeTokens));
  expect(whole).toBeGreaterThanOrEqual(first! + second!);
});

it('finds nothing in an empty text', async () => {
  expect(await countPhonemeTokens('')).toBe(0);
});
