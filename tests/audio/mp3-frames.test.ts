import { describe, expect, it } from 'vitest';
import { parseMp3Frames } from '../../src/lib/audio/mp3-frames';
import { joinBytes } from '../../src/lib/bytes';

/** A frame of 48 kbps, 24 kHz mono sound, with another bitrate or a padding byte when the third byte of the header says so. */
function frame(fill: number, length = 144, header = [0xff, 0xf3, 0x64, 0xc4]) {
  const bytes = new Uint8Array(length).fill(fill);
  bytes.set(header);
  return bytes;
}
const text = (string: string) => new TextEncoder().encode(string);

describe('parseMp3Frames', () => {
  const sound = [frame(1), frame(2, 145, [0xff, 0xf3, 0x66, 0xc4]), frame(3, 24, [0xff, 0xf3, 0x14, 0xc4]), frame(4, 480, [0xff, 0xf3, 0xe4, 0xc4])];

  it('splits sound in frames', () => {
    expect(parseMp3Frames(joinBytes(sound))).toEqual(sound);
    expect(parseMp3Frames(frame(1, 144, [0xff, 0xf2, 0x64, 0xc4]))).toHaveLength(1);
  });

  it('skips a tag at the start', () => {
    // The size is in four groups of seven bits: 0x01 0x02 is 130.
    const tag = joinBytes([text('ID3'), Uint8Array.of(3, 0, 0, 0, 0, 1, 2), new Uint8Array(130).fill(0xff)]);
    expect(parseMp3Frames(joinBytes([tag, ...sound]))).toEqual(sound);
  });

  it('skips a tag at the end', () => {
    const tag = joinBytes([text('TAG'), new Uint8Array(125)]);
    expect(parseMp3Frames(joinBytes([...sound, tag]))).toEqual(sound);
    expect(() => parseMp3Frames(joinBytes([tag, ...sound]))).toThrow('unexpected MP3 format');
  });

  it.each(['Info', 'Xing'])('skips a first frame that only says %s', (word) => {
    const info = frame(0);
    info.set(text(word), 13);
    expect(parseMp3Frames(joinBytes([info, ...sound]))).toEqual(sound);
    expect(parseMp3Frames(joinBytes([...sound, info]))).toHaveLength(5);
  });

  it.each([
    ['44.1 kHz', [0xff, 0xfb, 0x64, 0xc4]], ['22.05 kHz', [0xff, 0xf3, 0x60, 0xc4]], ['stereo', [0xff, 0xf3, 0x64, 0x04]],
    ['no set bitrate', [0xff, 0xf3, 0x04, 0xc4]], ['a bitrate that doesn’t exist', [0xff, 0xf3, 0xf4, 0xc4]], ['a lost start', [0xfe, 0xf3, 0x64, 0xc4]],
  ])('refuses %s', (_, header) => {
    expect(() => parseMp3Frames(joinBytes([frame(1), frame(1, 144, header)]))).toThrow('unexpected MP3 format');
  });

  it('refuses a frame that is cut off', () => {
    expect(() => parseMp3Frames(joinBytes([frame(1), frame(1).subarray(0, 143)]))).toThrow('cut off');
    expect(() => parseMp3Frames(joinBytes([frame(1), frame(1).subarray(0, 3)]))).toThrow('cut off');
  });
});
