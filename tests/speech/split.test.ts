import { describe, expect, it, vi } from 'vitest';
import { PAUSE, TOKEN_TARGET } from '../../src/lib/speech/pauses';
import { sentences, splitFiner, splitForModel } from '../../src/lib/speech/split';
import { countPhonemeTokens } from '../../src/lib/speech/tokens';

const texts = async (text: string) => (await splitForModel(text, countPhonemeTokens)).map((chunk) => chunk.text);
const pauses = async (text: string) => (await splitForModel(text, countPhonemeTokens)).map((chunk) => chunk.pauseAfter);
/** Splits with a model that takes `target` characters. */
const byLength = async (text: string, target: number) => (await splitForModel(text, async (piece) => piece.length, target)).map((chunk) => chunk.text);

describe('sentences', () => {
  it.each([
    ['It was cold.  The clocks struck. ', ['It was cold.', 'The clocks struck.']],
    ['What?! No… Yes! Well…', ['What?!', 'No… Yes!', 'Well…']],
    ['He said no. "Go," she said.', ['He said no.', '"Go," she said.']],
    ['No full stop', ['No full stop']],
    ['', []],
  ])('%j', (text, expected) => expect(sentences(text)).toEqual(expected));

  it('keeps "he said" with the words it follows', () => {
    expect(sentences('"Stop!" he said. "Why?" (she asked him twice.) Then he ran.')).toEqual([
      '"Stop!" he said.', '"Why?" (she asked him twice.)', 'Then he ran.',
    ]);
  });
});

describe('splitFiner', () => {
  it('splits after semicolons, colons and dashes first', () => {
    expect(splitFiner('One; two: three—four, at 16:9', 0)).toEqual(['One;', 'two:', 'three—', 'four, at 16:9']);
  });

  it('leaves a quote with the words it closes or opens', () => {
    expect(splitFiner('"I never—" he said; "oh:" then—"Go!"', 0)).toEqual(['"I never—"', 'he said;', '"oh:"', 'then—', '"Go!"']);
  });

  it('splits lowercase text at the ends of its sentences', () => {
    expect(splitFiner('ok. see "you!" at the U.S. army… bye', 0)).toEqual(['ok.', 'see "you!"', 'at the U.S. army…', 'bye']);
  });

  it('splits after commas next, but not inside a number', () => {
    expect(splitFiner('One, "two," three; 1,250 men', 1)).toEqual(['One,', '"two,"', 'three; 1,250 men']);
  });

  it('splits at the word boundary nearest the middle last', () => {
    expect(splitFiner('aaaa bbbb cc dddd', 2)).toEqual(['aaaa bbbb', 'cc dddd']);
  });

  it('cuts a word with no boundary in half, between whole characters', () => {
    expect(splitFiner('abcdef', 2)).toEqual(['abc', 'def']);
    expect(splitFiner('𝒜𝒜𝒜', 2)).toEqual(['𝒜𝒜', '𝒜']);
  });

  it('gives back what it can’t split', () => {
    expect(splitFiner('word', 0)).toEqual(['word']);
    expect(splitFiner('a', 2)).toEqual(['a']);
  });
});

describe('splitForModel', () => {
  it('makes a chunk of each sentence', async () => {
    const text = 'It was a bright cold day in April. The clocks were striking thirteen.';
    expect(await texts(text)).toEqual(['It was a bright cold day in April.', 'The clocks were striking thirteen.']);
    expect(await pauses(text)).toEqual([PAUSE.afterSentence, PAUSE.afterSentence]);
  });

  it('sees the end of a sentence inside a closing quote', async () => {
    expect(await splitForModel('She said, "Stop." Then she left.', countPhonemeTokens)).toEqual([
      { text: 'She said, "Stop."', pauseAfter: 0.32 }, { text: 'Then she left.', pauseAfter: 0.32 },
    ]);
    expect([await pauses('(He left.)'), await pauses('Well…'), await pauses('"Chapter 1"')]).toEqual([[0.32], [0.32], [0.18]]);
  });

  it('splits a long sentence at its semicolons', async () => {
    const clause = 'the men who had waited by the gate all night went slowly home across the frozen fields';
    const text = `${Array.from({ length: 14 }, () => clause).join(';  ')}.`;
    expect(text.length).toBeGreaterThan(1200);
    const chunks = await splitForModel(text, countPhonemeTokens);
    for (const chunk of chunks) expect(await countPhonemeTokens(chunk.text)).toBeLessThanOrEqual(TOKEN_TARGET);
    expect(chunks.map((chunk) => chunk.text).join(' ')).toBe(text.replace(/\s+/g, ' '));
    expect(chunks.map((chunk) => chunk.pauseAfter)).toEqual([...chunks.slice(1).map(() => 0.18), 0.32]);
    // Pieces that fit together stay together.
    for (let i = 1; i < chunks.length; i++) {
      expect(await countPhonemeTokens(`${chunks[i - 1]!.text} ${chunks[i]!.text}`)).toBeGreaterThan(TOKEN_TARGET);
    }
  });

  it('splits an endless sentence with no punctuation between words, and loses none', async () => {
    const words = Array.from({ length: 500 }, (_, i) => ['walking', 'and', 'talking', 'under', 'trees'][i % 5]! + (i % 7));
    const text = words.join(' ');
    expect(text.length).toBeGreaterThan(3000);
    const chunks = await splitForModel(text, countPhonemeTokens);
    for (const chunk of chunks) {
      expect(chunk.text).not.toBe('');
      expect(await countPhonemeTokens(chunk.text)).toBeLessThanOrEqual(TOKEN_TARGET);
    }
    expect(chunks.flatMap((chunk) => chunk.text.split(' '))).toEqual(words);
  });

  it('splits at a comma before it splits between words', async () => {
    const [a, b, c] = ['a'.repeat(100), 'b'.repeat(80), 'c'.repeat(100)];
    expect(await byLength(`${a} ${b}, ${c}`, 183)).toEqual([`${a} ${b},`, c]);
  });

  it('puts a dash back without a space', async () => {
    const long = 'a'.repeat(150);
    expect(await byLength(`${long}—b, c—${long}`, 220)).toEqual([`${long}—b, c—`, long]);
  });

  it('cuts a word the model can’t take whole', async () => {
    expect(await byLength(`${'a'.repeat(210)}, b.`, 110)).toEqual(['a'.repeat(106), `${'a'.repeat(104)}, b.`]);
  });

  it('gives up on a single character instead of cutting for ever', async () => {
    expect(await splitForModel('a'.repeat(201), async () => TOKEN_TARGET + 1)).toHaveLength(201);
  });

  it('doesn’t count sentences of 200 characters or fewer', async () => {
    const count = vi.fn(async (text: string) => text.length);
    await splitForModel(`${'a'.repeat(199)}. Short one.`, count);
    expect(count).not.toHaveBeenCalled();
    await splitForModel(`${'a'.repeat(200)}.`, count);
    expect(count).toHaveBeenCalled();
  });
});
