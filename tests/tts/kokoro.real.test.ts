import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TooLongForModel } from '../../src/lib/render/errors';
import { isSilentOrBroken } from '../../src/lib/tts/device';
import { loadKokoro } from '../../src/lib/tts/kokoro';

// Downloads the 88 MB model the first time: KOKORO_REAL=1 npx vitest run tests/tts/kokoro.real.test.ts
describe.skipIf(process.env.KOKORO_REAL !== '1')('the real Kokoro', () => {
  it('speaks, and refuses a text that is too long for it', async () => {
    const voice = await loadKokoro('cpu', { voiceBaseUrl: pathToFileURL('node_modules/kokoro-js/voices').href });
    const options = { voice: 'af_heart', speed: 0.9 } as const;
    const pcm = await voice.synthesize('Hello there.', options);
    expect(isSilentOrBroken(pcm)).toBe(false);
    expect(pcm.length / 24_000).toBeGreaterThan(0.5);
    expect(pcm.length / 24_000).toBeLessThan(3);
    await expect(voice.synthesize('The quick brown fox jumps over the lazy dog. '.repeat(15), options)).rejects.toThrow(TooLongForModel);
  }, 600_000);
});
