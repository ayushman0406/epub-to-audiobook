import type { Cover } from '../book/types';
import { joinBytes, latin1, u16, u32, u8 } from '../bytes';

function frame(name: string, ...contents: Uint8Array[]): Uint8Array {
  const body = joinBytes(contents);
  return joinBytes([latin1(name), u32(body.length), u16(0), body]);
}

/** In Latin-1 when it has all the letters, and otherwise in UTF-16, small end first, after the mark that says so. */
function textFrame(name: string, text: string): Uint8Array {
  if (/^[\0-\xff]*$/.test(text)) return frame(name, u8(0), latin1(text));
  return frame(name, u8(1, 0xff, 0xfe), Uint8Array.from({ length: 2 * text.length }, (_, i) => text.charCodeAt(i >> 1) >> (8 * (i % 2))));
}

/** An ID3v2.3 tag, which goes in front of an MP3 file's sound. */
export function id3v23(
  { title, album, artist, track, trackTotal, cover }: { title: string; album: string; artist: string; track: number; trackTotal: number; cover?: Cover },
): Uint8Array<ArrayBuffer> {
  const texts = { TIT2: title, TALB: album, TPE1: artist, TRCK: `${track}/${trackTotal}`, TCON: 'Audiobook' };
  const frames = joinBytes([
    ...Object.entries(texts).filter(([, text]) => text).map(([name, text]) => textFrame(name, text)),
    // Its type, "front cover" and an empty description.
    ...(cover ? [frame('APIC', latin1(`\0${cover.mimeType}\0\x03\0`), cover.bytes)] : []),
  ]);
  // Seven bits a byte, so that nothing in the size looks like the start of a sound frame.
  const size = [21, 14, 7, 0].map((shift) => (frames.length >> shift) & 0x7f);
  return joinBytes([latin1('ID3'), u8(3, 0, 0, ...size), frames]);
}
