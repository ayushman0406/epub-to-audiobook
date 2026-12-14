import { describe, expect, it } from 'vitest';
import { id3v23 } from '../../src/lib/export/id3';

const latin1 = (bytes: Uint8Array) => String.fromCharCode(...bytes);

/** The tag's frames by name, after checking that its lengths add up. */
function framesOf(tag: Uint8Array): Record<string, Uint8Array> {
  expect([latin1(tag.subarray(0, 3)), ...tag.subarray(3, 6)]).toEqual(['ID3', 3, 0, 0]);
  const size = tag.subarray(6, 10);
  expect(size.every((byte) => byte < 128)).toBe(true);
  expect(size.reduce((sum, byte) => sum * 128 + byte, 0)).toBe(tag.length - 10);
  const view = new DataView(tag.buffer, tag.byteOffset);
  const frames: Record<string, Uint8Array> = {};
  for (let at = 10; at < tag.length;) {
    const length = view.getUint32(at + 4);
    expect([...tag.subarray(at + 8, at + 10)]).toEqual([0, 0]);
    frames[latin1(tag.subarray(at, at + 4))] = tag.subarray(at + 10, at + 10 + length);
    at += 10 + length;
  }
  return frames;
}

describe('id3v23', () => {
  const tag = { title: 'Chapter 2', album: 'Emma', artist: 'Jane Austen', track: 2, trackTotal: 9 };

  it('says which chapter of which book it is', () => {
    const frames = framesOf(id3v23(tag));
    expect(Object.entries(frames).map(([name, body]) => [name, latin1(body)])).toEqual([
      ['TIT2', '\0Chapter 2'], ['TALB', '\0Emma'], ['TPE1', '\0Jane Austen'], ['TRCK', '\x002/9'], ['TCON', '\0Audiobook'],
    ]);
  });

  it('holds the cover', () => {
    const bytes = new Uint8Array(40_000).map((_, i) => i);
    const { APIC } = framesOf(id3v23({ ...tag, cover: { bytes, mimeType: 'image/jpeg' } }));
    const before = '\0image/jpeg\0\x03\0';
    expect(latin1(APIC!.subarray(0, before.length))).toBe(before);
    expect(APIC!.subarray(before.length)).toEqual(bytes);
  });

  it('writes letters outside Latin-1 in UTF-16', () => {
    const frames = framesOf(id3v23({ ...tag, title: 'Zoë ÿ', album: '東京', artist: 'L’Été' }));
    expect(latin1(frames.TIT2!)).toBe('\0Zoë ÿ');
    expect([...frames.TALB!]).toEqual([1, 0xff, 0xfe, 0x71, 0x67, 0xac, 0x4e]);
    expect(new TextDecoder('utf-16').decode(frames.TPE1!.subarray(1))).toBe('L’Été');
  });

  it('leaves out an author it doesn’t know', () => {
    expect(Object.keys(framesOf(id3v23({ ...tag, artist: '' })))).not.toContain('TPE1');
  });
});
