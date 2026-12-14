import { describe, expect, it } from 'vitest';
import { concat, SAMPLE_RATE, silence, trim } from '../../src/lib/audio/pcm';

describe('trim', () => {
  const second = (loudFrom: number, loudTo: number, level = 0.5) =>
    new Float32Array(SAMPLE_RATE).fill(level, loudFrom * SAMPLE_RATE, loudTo * SAMPLE_RATE);

  it('cuts the quiet off both ends, and leaves a margin', () => {
    const trimmed = trim(second(0.4, 0.6));
    expect(trimmed).toHaveLength(7680);
    expect(trimmed.findIndex((sample) => sample > 0)).toBe(1440);
  });

  it('keeps all of a sound that fills the buffer', () => {
    expect(trim(second(0, 1))).toHaveLength(SAMPLE_RATE);
    expect(trim(second(0, 0.5))).toHaveLength(13_440);
  });

  it('leaves nothing of a quiet buffer', () => {
    expect(trim(second(0.4, 0.6, 0.0039))).toHaveLength(0);
    expect(trim(second(0.4, 0.6, -0.0041))).toHaveLength(7680);
    expect(trim(new Float32Array(0))).toHaveLength(0);
  });
});

it('makes silence and joins sounds', () => {
  expect(silence(0.18)).toEqual(new Float32Array(4320));
  expect(silence(1 / 7)).toHaveLength(3429);
  expect(concat([Float32Array.of(1, 2), Float32Array.of(), Float32Array.of(3)])).toEqual(Float32Array.of(1, 2, 3));
});
