import { describe, expect, it } from 'vitest';
import { createPartEncoder } from '../../src/lib/audio/encode';

/** Node has no encoder of its own, so this runs the add-ons that Safari and Firefox need. */
describe.each([['m4b', 1024], ['mp3', 576]] as const)('createPartEncoder(%j)', (format, packetLength) => {
  const tone = (hertz: number, seconds: number) => Float32Array.from({ length: seconds * 24_000 }, (_, i) => 0.4 * Math.sin((2 * Math.PI * hertz * i) / 24_000));

  it('makes packets of 48 kbps', async () => {
    const { data, packetSizes, samples } = await (await createPartEncoder(format)).encode(tone(440, 2.5));
    expect(samples).toBe(packetSizes.length * packetLength);
    expect(samples).toBeGreaterThanOrEqual(60_000);
    expect(samples).toBeLessThan(60_000 + 4 * packetLength);
    expect(packetSizes.reduce((sum, size) => sum + size)).toBe(data.length);
    expect(data.length / 2.5).toBeGreaterThan(5000);
    expect(data.length / 2.5).toBeLessThan(7000);
  });

  it('makes nothing of one part depend on another', async () => {
    const encoder = await createPartEncoder(format);
    const first = await encoder.encode(tone(440, 1));
    const second = await encoder.encode(tone(300, 1));
    expect(second.data).not.toEqual(first.data);
    expect(await encoder.encode(tone(440, 1))).toEqual(first);
    expect(await (await createPartEncoder(format)).encode(tone(440, 1))).toEqual(first);
  });
});
