import { describe, expect, it } from 'vitest';
import { SAMPLE_RATE } from '../../src/lib/audio/pcm';
import { isSilentOrBroken, pickDevice } from '../../src/lib/tts/device';

const tone = (seconds: number, loudness: number) => Float32Array.from({ length: seconds * SAMPLE_RATE }, (_, i) => loudness * Math.sin(i / 10));

describe('pickDevice', () => {
  it.each<[string, Parameters<typeof pickDevice>[0], 'webgpu' | 'wasm']>([
    ['no WebGPU', {}, 'wasm'],
    ['WebGPU without a graphics chip it can use', { gpu: { requestAdapter: async () => null } }, 'wasm'],
    ['WebGPU that fails', { gpu: { requestAdapter: () => Promise.reject(new Error('The GPU process crashed.')) } }, 'wasm'],
    ['WebGPU with a graphics chip', { gpu: { requestAdapter: async () => ({}) } }, 'webgpu'],
  ])('with %s', async (_, nav, device) => {
    expect(await pickDevice(nav)).toBe(device);
  });
});

describe('isSilentOrBroken', () => {
  it.each<[string, Float32Array, boolean]>([
    ['nothing', new Float32Array(), true],
    ['silence', new Float32Array(SAMPLE_RATE), true],
    ['almost silence', tone(1, 0.006), true],
    ['one NaN', tone(1, 0.3).with(1000, NaN), true],
    ['one infinite value', tone(1, 0.3).with(1000, Infinity), true],
    ['a twentieth of a second', tone(0.05, 0.3), true],
    ['a fifth of a second', tone(0.2, 0.3), false],
    ['a quiet voice', tone(1, 0.02), false],
  ])('%s', (_, pcm, expected) => {
    expect(isSilentOrBroken(pcm)).toBe(expected);
  });
});
