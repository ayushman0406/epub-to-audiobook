import { describe, expect, test } from 'vitest';
import { sampleLine } from '../../src/lib/tts/voices';

describe('sampleLine', () => {
  test('is what each voice says on the Voices page', () => {
    expect(sampleLine('Heart')).toBe(
      "Hello, I'm Heart. I can read your book aloud, chapter by chapter, right here in your browser. Your file never leaves your computer.",
    );
  });
});
