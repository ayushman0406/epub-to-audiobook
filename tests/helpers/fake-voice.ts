import { concat, SAMPLE_RATE, silence } from '../../src/lib/audio/pcm';
import type { Voice } from '../../src/lib/render/render-part';

/** A tone as long as the text, between two tenths of a second of silence. */
export function fakeSound(text: string): Float32Array {
  const tone = Float32Array.from({ length: text.length * 100 }, (_, i) => 0.5 * Math.cos((2 * Math.PI * 200 * i) / SAMPLE_RATE));
  return concat([silence(0.1), tone, silence(0.1)]);
}

/** A voice that makes those tones. `calls` lists what it was given. It refuses a text when `check` throws. */
export function fakeVoice(check: (text: string) => void = () => {}) {
  const calls: [text: string, options: Parameters<Voice['synthesize']>[1]][] = [];
  const voice: Voice = {
    async synthesize(text, options) {
      check(text);
      calls.push([text, options]);
      return fakeSound(text);
    },
  };
  return { ...voice, calls, texts: () => calls.map(([text]) => text) };
}
