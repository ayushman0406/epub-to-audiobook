import { describe, expect, it } from 'vitest';
import { parseAdts } from '../../src/lib/audio/adts';
import { joinBytes } from '../../src/lib/bytes';

/** An AAC frame of `length` bytes with its header, filled with `fill`. */
function frame(length: number, fill = 0, { profile = 1, sampling = 6, channels = 1, blocks = 1, mpeg2 = 0, crc = false } = {}) {
  const bytes = new Uint8Array(length).fill(fill);
  bytes.set([
    0xff, 0xf0 | (mpeg2 << 3) | (crc ? 0 : 1), (profile << 6) | (sampling << 2) | (channels >> 2),
    ((channels & 3) << 6) | (length >> 11), (length >> 3) & 0xff, ((length & 7) << 5) | 0x1f, 0xfc | (blocks - 1),
  ]);
  return bytes;
}

describe('parseAdts', () => {
  it('takes the headers off', () => {
    expect([...frame(100).subarray(0, 7)]).toEqual([0xff, 0xf1, 0x58, 0x40, 0x0c, 0x9f, 0xfc]);
    const packets = parseAdts(joinBytes([frame(100, 1), frame(120, 2), frame(90, 3), frame(5000, 4)]));
    expect(packets).toEqual([new Uint8Array(93).fill(1), new Uint8Array(113).fill(2), new Uint8Array(83).fill(3), new Uint8Array(4993).fill(4)]);
  });

  it('takes the checksum off too', () => {
    const withChecksum = frame(100, 1, { crc: true });
    withChecksum.set([7, 7], 7);
    expect(parseAdts(withChecksum)).toEqual([new Uint8Array(91).fill(1)]);
  });

  it('takes frames marked as MPEG-2, which hold the same', () => {
    expect(parseAdts(frame(100, 1, { mpeg2: 1 }))).toHaveLength(1);
  });

  it.each([
    ['44.1 kHz', { sampling: 4 }], ['stereo', { channels: 2 }], ['five channels', { channels: 5 }], ['another profile', { profile: 0 }],
    ['two blocks in a frame', { blocks: 2 }],
  ])('refuses %s', (_, options) => {
    expect(() => parseAdts(joinBytes([frame(100), frame(100, 0, options)]))).toThrow('unexpected AAC format');
  });

  it.each([[0, 0xfe], [1, 0xe1], [1, 0xf3]])('refuses a header whose byte %d is %d', (index, value) => {
    const bytes = frame(100);
    bytes[index] = value;
    expect(() => parseAdts(bytes)).toThrow('unexpected AAC format');
  });

  it('refuses what is not a whole number of frames', () => {
    expect(() => parseAdts(joinBytes([frame(100), frame(100).subarray(0, 99)]))).toThrow('cut off');
    expect(() => parseAdts(joinBytes([frame(100), frame(100).subarray(0, 5)]))).toThrow('cut off');
    const empty = frame(100);
    empty.set([0, 0x1f], 4);
    expect(() => parseAdts(empty)).toThrow('cut off');
  });
});
