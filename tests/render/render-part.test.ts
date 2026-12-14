import { describe, expect, it } from 'vitest';
import { concat, silence, trim } from '../../src/lib/audio/pcm';
import type { SpeechBlock } from '../../src/lib/plan/parts';
import { TooLongForModel } from '../../src/lib/render/errors';
import { renderPart, type Voice } from '../../src/lib/render/render-part';
import { countPhonemeTokens } from '../../src/lib/speech/tokens';
import { fakeSound, fakeVoice } from '../helpers/fake-voice';

const block = (text: string, pauseAfter = 0.55): SpeechBlock => ({ text, pauseAfter });
const render = (voice: Voice, ...blocks: SpeechBlock[]) =>
  renderPart({ index: 0, chapter: 0, blocks, words: 0, chars: 0 }, voice, { voice: 'bm_fable', speed: 1.1, countTokens: countPhonemeTokens });

/** The sound of these texts, with this many seconds of silence where a number stands. */
const sound = (...pieces: (string | number)[]) => concat(pieces.map((piece) => (typeof piece === 'string' ? trim(fakeSound(piece)) : silence(piece))));

describe('renderPart', () => {
  it('says a block sentence by sentence, with pauses between', async () => {
    const voice = fakeVoice();
    const { pcm, chars } = await render(voice, block('It rained. We stayed in.', 0.9), block('Then it stopped.', 2.2));
    expect(pcm).toEqual(sound('It rained.', 0.32, 'We stayed in.', 0.9, 'Then it stopped.', 2.2));
    expect(chars).toBe(voice.texts().join('').length);
    expect(voice.calls[0]).toEqual(['It rained.', { voice: 'bm_fable', speed: 1.1 }]);
  });

  describe('never gives the voice a text with nothing to say', () => {
    it.each(['❦', '—', '…?!', '* * *'])('such as %s', async (sign) => {
      const voice = fakeVoice();
      const { pcm } = await render(voice, block('One.'), block(sign), block('Two.', 0.9), block(sign), block('Three.'), block(sign, 1.2), block('Four.'));
      expect(voice.texts()).toEqual(['One.', 'Two.', 'Three.', 'Four.']);
      expect(pcm).toEqual(sound('One.', 0.55, 'Two.', 0.9, 'Three.', 1.2, 'Four.', 0.55));
    });

    it('and makes a pause of a part that has nothing else', async () => {
      expect((await render(fakeVoice(), block('—'), block('…', 2.2))).pcm).toEqual(silence(2.2));
    });
  });

  describe('when the model can’t take a text', () => {
    const upTo = (length: number) => fakeVoice((text) => {
      if (text.length > length) throw new TooLongForModel();
    });

    it('splits it at clauses, with short pauses between', async () => {
      const voice = upTo(50);
      const { pcm, chars } = await render(voice, block('The rain came down all night; the roof leaked, the cellar filled, and the cat left for good.'));
      const texts = ['The rain came down all night;', 'the roof leaked,', 'the cellar filled,', 'and the cat left for good.'];
      expect(voice.texts()).toEqual(texts);
      expect(pcm).toEqual(sound(texts[0]!, 0.18, texts[1]!, 0.18, texts[2]!, 0.18, texts[3]!, 0.55));
      expect(chars).toBe(texts.join('').length);
    });

    it('splits it between words when it has no punctuation', async () => {
      const voice = upTo(50);
      const text = `so ${'on and on and '.repeat(30)}on`;
      await render(voice, block(text));
      expect(voice.texts().join(' ')).toBe(text);
    });

    it('gives up when nothing is left to split', async () => {
      await expect(render(upTo(0), block('Oh.'))).rejects.toThrow(TooLongForModel);
    });
  });

  it('passes on any other error at once', async () => {
    const lost = new Error('GPU device lost');
    const tried: string[] = [];
    const voice = fakeVoice((text) => {
      tried.push(text);
      throw lost;
    });
    await expect(render(voice, block('One; two. Three.'))).rejects.toBe(lost);
    expect(tried).toEqual(['One; two.']);
  });
});
