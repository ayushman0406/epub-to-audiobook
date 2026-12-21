import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseMp3Frames } from '../../src/lib/audio/mp3-frames';
import { VOICES } from '../../src/lib/tts/voices';

/** An MPEG-2 Layer III frame holds 576 samples. */
const SAMPLES_PER_FRAME = 576;

describe('the voice samples in public/voices', () => {
  for (const { id } of VOICES) {
    test(`${id}.mp3 is the sample line at 48 kbps, 24 kHz and mono`, () => {
      const frames = parseMp3Frames(new Uint8Array(readFileSync(`public/voices/${id}.mp3`)));
      // parseMp3Frames takes only 24 kHz mono frames. 144 bytes, or 145 with padding, is 48 kbps.
      expect(frames.filter(({ length }) => length !== 144 && length !== 145)).toEqual([]);
      // The line takes 7.5 to 9.5 seconds at speed 0.9, and Nicole, who pauses long, 13. A lost sentence would show.
      const seconds = (frames.length * SAMPLES_PER_FRAME) / 24_000;
      expect(seconds).toBeGreaterThan(6);
      expect(seconds).toBeLessThan(15);
    });
  }
});
