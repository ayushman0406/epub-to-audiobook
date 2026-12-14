import { AAC_ASC_24K_MONO } from '../audio/adts';
import { SAMPLE_RATE } from '../audio/pcm';
import type { Cover } from '../book/types';
import { joinBytes } from '../bytes';
import { box, fullBox, letters, u16, u32, u32s, u64, u8 } from './mp4-boxes';

export interface M4bInput {
  parts: { packetSizes: number[] }[];
  /** None for a file that only plays one part. The first starts at 0. */
  chapters: { title: string; startSample: number }[];
  tags?: { title: string; author: string; cover?: Cover };
}

const PACKET_SAMPLES = 1024;
const MAX_U32 = 0xffffffff;
const SOUND_TRACK = 1;
const TITLE_TRACK = 2;
/** "eng", in five bits a letter. All our voices are English, and Apple's players look for chapters in the listener's language. */
const ENGLISH = 0x15c7;

const UNSCALED = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
/** Says that the sound is in this same file. */
const DATA_INFORMATION = box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1)));

/** QuickTime wants these in a track of chapter titles. The bytes are the ones FFmpeg writes. */
const TITLE_MEDIA_HEADER = box('gmhd',
  fullBox('gmin', 0, 0, u16(0x40, 0x8000, 0x8000, 0x8000, 0, 0)),
  box('text', u16(1), u32(0, 0, 0, 1, 0, 0, 0, 0x4000), u16(0)));
const TITLE_STYLE = [
  u32(1), u16(0), u32(0), // how to show it, where, and on what colour
  u32(0, 0), // the box it goes in
  u32(0), u16(1, 0), u32(0), // which letters have which font, size and colour
  box('ftab', u16(1, 1), u8(0)), // the one font, without a name
];
/** Follows each title, to say that it's UTF-8. */
const IS_UTF8 = box('encd', u32(0x100));

/** A text in UTF-8, cut to `limit` bytes without splitting a letter. */
function utf8(text: string, limit = 3 * text.length): Uint8Array {
  const bytes = new Uint8Array(Math.min(limit, 3 * text.length));
  return bytes.subarray(0, new TextEncoder().encodeInto(text, bytes).written);
}

const milliseconds = (samples: number) => Math.ceil((samples * 1000) / SAMPLE_RATE);

/** A header with two dates, which we leave empty, and a duration that takes 64 bits when it has to. */
function datedBox(type: string, flags: number, between: number[], duration: number, ...contents: Uint8Array[]) {
  const isLong = duration > MAX_U32;
  const time = isLong ? u64 : u32;
  return fullBox(type, isLong ? 1 : 0, flags, time(0, 0), u32(...between), time(duration), ...contents);
}

const handler = (type: string, name: string, maker = '\0\0\0\0') =>
  fullBox('hdlr', 0, 0, u32(0), letters(type + maker), u32(0, 0), letters(`${name}\0`));

const table = (type: string, rows: number[][]) => fullBox(type, 0, 0, u32(rows.length), u32s(rows.flat()));
const sizeTable = (sizes: number[]) => fullBox('stsz', 0, 0, u32(0, sizes.length), u32s(sizes));
const offsetTable = (offsets: number[]) => (offsets.some((offset) => offset > MAX_U32)
  ? fullBox('co64', 0, 0, u32(offsets.length), u64(...offsets))
  : fullBox('stco', 0, 0, u32(offsets.length), u32(...offsets)));

/** A tag, the length of the contents in four groups of seven bits, and the contents. */
function descriptor(tag: number, ...contents: Uint8Array[]): Uint8Array {
  const body = joinBytes(contents);
  return joinBytes([u8(tag, 0x80, 0x80, 0x80, body.length), body]);
}

/** Tells the decoder what the sound is: AAC, at 48 kbps. */
function soundDescription(largestPacket: number): Uint8Array {
  const decoder = descriptor(4,
    u8(0x40, 0x15, largestPacket >> 16, largestPacket >> 8, largestPacket), u32(48_000, 48_000), descriptor(5, AAC_ASC_24K_MONO));
  return fullBox('stsd', 0, 0, u32(1), box('mp4a',
    u16(0, 0, 0, 1), u32(0, 0), u16(1, 16, 0, 0), u32(SAMPLE_RATE * 0x10000),
    fullBox('esds', 0, 0, descriptor(3, u16(SOUND_TRACK), u8(0), decoder, descriptor(6, u8(2))))));
}

interface Track { id: number; flags: number; volume: number; type: string; name: string; mediaHeader: Uint8Array }

const SOUND: Track = { id: SOUND_TRACK, flags: 3, volume: 0x100, type: 'soun', name: 'SoundHandler', mediaHeader: fullBox('smhd', 0, 0, u32(0)) };
/** In the file but not switched on, or players would show the titles as subtitles. */
const TITLES: Track = { id: TITLE_TRACK, flags: 2, volume: 0, type: 'text', name: 'Chapters', mediaHeader: TITLE_MEDIA_HEADER };

/** Both tracks last as long as the sound, which they say in samples and in milliseconds. */
function track({ id, flags, volume, type, name, mediaHeader }: Track, samples: number, tables: Uint8Array[], references: Uint8Array[] = []) {
  return box('trak',
    datedBox('tkhd', flags, [id, 0], milliseconds(samples), u32(0, 0), u16(0, 0, volume, 0), UNSCALED, u32(0, 0)),
    ...references,
    box('mdia',
      datedBox('mdhd', 0, [SAMPLE_RATE], samples, u16(ENGLISH, 0)),
      handler(type, name),
      box('minf', mediaHeader, DATA_INFORMATION, box('stbl', ...tables))));
}

/** How to decode and find the packets, apart from where the parts start. */
function soundTables(parts: M4bInput['parts'], packets: number[]): Uint8Array[] {
  const counts = parts.map(({ packetSizes }) => packetSizes.length);
  return [
    soundDescription(packets.reduce((largest, size) => Math.max(largest, size), 0)),
    table('stts', [[packets.length, PACKET_SAMPLES]]),
    // Each part is a chunk, and only chunks with another number of packets than the last get a row.
    table('stsc', counts.map((count, i) => [i + 1, count, 1]).filter(([, count], i) => count !== counts[i - 1])),
    sizeTable(packets),
  ];
}

/** The same for the titles, which are one chunk. */
function titleTables(chapters: M4bInput['chapters'], titles: Uint8Array[], samples: number): Uint8Array[] {
  const lengths = chapters.map(({ startSample }, i) => (chapters[i + 1]?.startSample ?? samples) - startSample);
  return [
    fullBox('stsd', 0, 0, u32(1), box('text', u16(0, 0, 0, 1), ...TITLE_STYLE)),
    table('stts', lengths.map((length) => [1, Math.min(length, MAX_U32)])),
    table('stsc', [[1, chapters.length, 1]]),
    sizeTable(titles.map(({ length }) => length)),
  ];
}

/** The list of chapters that Nero made up, which many Android players read. It has room for 255. */
function chapterList(chapters: M4bInput['chapters']): Uint8Array {
  const listed = chapters.slice(0, 255);
  return fullBox('chpl', 1, 0, u32(0), u8(listed.length), ...listed.flatMap(({ title, startSample }) => {
    const name = utf8(title, 255);
    return [u64(Math.round((startSample * 10_000_000) / SAMPLE_RATE)), u8(name.length), name];
  }));
}

function tagBox({ title, author, cover }: NonNullable<M4bInput['tags']>): Uint8Array {
  const item = (name: string, type: number, value: Uint8Array) => box(name, box('data', u32(type, 0), value));
  const text = (name: string, value: string) => (value ? [item(name, 1, utf8(value))] : []);
  return fullBox('meta', 0, 0, handler('mdir', '', 'appl'), box('ilst',
    ...text('©nam', title), ...text('©ART', author), ...text('©alb', title), ...text('©gen', 'Audiobook'),
    item('stik', 21, u8(2)), // an audiobook
    ...(cover ? [item('covr', cover.mimeType === 'image/png' ? 14 : 13, cover.bytes)] : [])));
}

const soundDataHeader = (length: number) => (length + 8 > MAX_U32
  ? joinBytes([u32(1), letters('mdat'), u64(length + 16)])
  : joinBytes([u32(length + 8), letters('mdat')]));

/** The bytes of an M4B file that come before and after its sound, which is each part's packets in order. */
export function layoutM4b({ parts, chapters, tags }: M4bInput): { head: Uint8Array<ArrayBuffer>; tail: Uint8Array<ArrayBuffer> } {
  const packets = parts.flatMap(({ packetSizes }) => packetSizes);
  const samples = packets.length * PACKET_SAMPLES;
  let soundLength = 0;
  const partStarts = parts.map(({ packetSizes }) => {
    const start = soundLength;
    soundLength += packetSizes.reduce((sum, size) => sum + size, 0);
    return start;
  });
  const titles = chapters.map(({ title }) => {
    const name = utf8(title, 0xffff);
    return joinBytes([u16(name.length), name, IS_UTF8]);
  });
  const tail = joinBytes(titles);

  const hasChapters = chapters.length > 0;
  const forSound = soundTables(parts, packets);
  const forTitles = titleTables(chapters, titles, samples);
  const userData = [...(hasChapters ? [chapterList(chapters)] : []), ...(tags ? [tagBox(tags)] : [])];

  const headOf = (length: number) => joinBytes([
    box('ftyp', letters('M4B \0\0\0\0M4B M4A mp42isom')),
    box('moov',
      datedBox('mvhd', 0, [1000], milliseconds(samples),
        u32(0x10000), u16(0x100, 0), u32(0, 0), UNSCALED, u32(0, 0, 0, 0, 0, 0), u32(hasChapters ? 3 : 2)),
      track(SOUND, samples, [...forSound, offsetTable(partStarts.map((start) => length + start))],
        hasChapters ? [box('tref', box('chap', u32(TITLE_TRACK)))] : []),
      ...(hasChapters ? [track(TITLES, samples, [...forTitles, offsetTable([length + soundLength])])] : []),
      ...(userData.length > 0 ? [box('udta', ...userData)] : [])),
    soundDataHeader(soundLength + tail.length),
  ]);
  // The head says where the sound starts, which depends on the head's own length, and that on how large its numbers get.
  let head = headOf(0);
  let length: number;
  do {
    length = head.length;
    head = headOf(length);
  } while (head.length !== length);
  return { head, tail };
}

/** The whole file. The sound stays where the browser keeps it until the file is saved. */
export function m4bBlob(input: M4bInput, partBlobs: Blob[]): Blob {
  const { head, tail } = layoutM4b(input);
  return new Blob([head, ...partBlobs, tail], { type: 'audio/mp4' });
}
