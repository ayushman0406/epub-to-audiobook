/** Kilobits a second by the number in the header. */
const BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

const textAt = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));

/** Where the sound starts, after the ID3v2 tag if there is one. Its size comes in groups of seven bits. */
const soundStart = (bytes: Uint8Array) =>
  (textAt(bytes, 0, 3) === 'ID3' ? 10 + bytes.subarray(6, 10).reduce((size, byte) => (size << 7) | byte, 0) : 0);

/** The length of a frame of 24 kHz mono MP3 sound, or undefined when the header says something else. */
function frameLength([sync, version = 0, format = 0, mode = 0]: Uint8Array): number | undefined {
  // MPEG-2 Layer III, with or without a checksum; 24 kHz; one channel.
  if (sync !== 0xff || (version & 0xfe) !== 0xf2 || (format & 0x0c) !== 0x04 || mode >> 6 !== 3) return undefined;
  const bitrate = BITRATES[format >> 4];
  return bitrate ? 3 * bitrate + ((format >> 1) & 1) : undefined;
}

/** Splits an MP3 file in frames, without its tags and without the first frame when that only describes the others. */
export function parseMp3Frames(bytes: Uint8Array): Uint8Array[] {
  const frames: Uint8Array[] = [];
  for (let at = soundStart(bytes); at < bytes.length;) {
    if (bytes.length - at === 128 && textAt(bytes, at, 3) === 'TAG') break;
    if (at + 4 > bytes.length) throw new Error('The MP3 data is cut off.');
    const length = frameLength(bytes.subarray(at, at + 4));
    if (!length) throw new Error('unexpected MP3 format');
    if (at + length > bytes.length) throw new Error('The MP3 data is cut off.');
    frames.push(bytes.subarray(at, at + length));
    at += length;
  }
  return frames[0] && /Info|Xing/.test(textAt(frames[0], 13, 4)) ? frames.slice(1) : frames;
}
