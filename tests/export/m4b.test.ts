import { BufferSource, EncodedPacketSink, Input, MP4 } from 'mediabunny';
import { describe, expect, it } from 'vitest';
import { createPartEncoder } from '../../src/lib/audio/encode';
import { joinBytes } from '../../src/lib/bytes';
import { layoutM4b, m4bBlob, type M4bInput } from '../../src/lib/export/m4b';
import { findBox, parseMp4, type Mp4Box } from '../helpers/mp4-parse';

const PARTS = [{ packetSizes: [10, 12, 11] }, { packetSizes: [9, 9] }];
const CHAPTERS = [{ title: 'One', startSample: 0 }, { title: 'Two', startSample: 3072 }];

/** The sound of each part, where the bytes of packet n are all n. */
function soundOf({ parts }: M4bInput): Uint8Array<ArrayBuffer>[] {
  let packet = 0;
  return parts.map(({ packetSizes }) => joinBytes(packetSizes.map((size) => new Uint8Array(size).fill(packet += 1))));
}

/** A whole file, and a way to read its boxes. */
function open(input: M4bInput) {
  const { head, tail } = layoutM4b(input);
  const file = joinBytes([head, ...soundOf(input), tail]);
  return { file, ...reader(parseMp4(file)) };
}

function reader(boxes: Mp4Box[]) {
  const box = (path: string) => {
    const found = findBox(boxes, path);
    if (!found) throw new Error(`There is no ${path}.`);
    return found;
  };
  return { boxes, box, has: (path: string) => findBox(boxes, path) !== undefined };
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
const textOf = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const u16 = ({ body }: Mp4Box, at: number) => viewOf(body).getUint16(at);
const u32 = ({ body }: Mp4Box, at: number) => viewOf(body).getUint32(at);
const u64 = ({ body }: Mp4Box, at: number) => Number(viewOf(body).getBigUint64(at));

/** The rows of a table, after `before` bytes and the number of rows. */
function rows(box: Mp4Box, { before = 4, columns = 1, read = u32, width = 4 } = {}): number[][] {
  const from = before + 4;
  return Array.from({ length: u32(box, before) }, (_, row) =>
    Array.from({ length: columns }, (__, column) => read(box, from + (row * columns + column) * width)));
}

/** Version, timescale and duration of an `mvhd` or `mdhd` box. */
function times(box: Mp4Box) {
  const version = box.body[0];
  return version === 1
    ? { version, timescale: u32(box, 20), duration: u64(box, 24) }
    : { version, timescale: u32(box, 12), duration: u32(box, 16) };
}

describe('layoutM4b', () => {
  it('puts what a player needs first in front of the sound', () => {
    const { boxes, box, file } = open({ parts: PARTS, chapters: CHAPTERS });
    expect(boxes.map(({ type }) => type)).toEqual(['ftyp', 'moov', 'mdat']);
    expect(textOf(box('ftyp').body)).toBe('M4B \0\0\0\0M4B M4A mp42isom');
    expect(box('mdat').start + box('mdat').size).toBe(file.length);
    expect(times(box('moov/mvhd'))).toEqual({ version: 0, timescale: 1000, duration: 214 });
    expect(u32(box('moov/mvhd'), 96)).toBe(3);
  });

  it('describes the sound', () => {
    const { box, file } = open({ parts: PARTS, chapters: [] });
    const table = 'moov/trak/mdia/minf/stbl';
    expect(times(box('moov/trak/mdia/mdhd'))).toEqual({ version: 0, timescale: 24_000, duration: 5120 });
    expect(rows(box(`${table}/stts`), { columns: 2 })).toEqual([[5, 1024]]);
    expect(rows(box(`${table}/stsc`), { columns: 3 })).toEqual([[1, 3, 1], [2, 2, 1]]);
    expect(rows(box(`${table}/stsz`), { before: 8 })).toEqual([[10], [12], [11], [9], [9]]);
    const offsets = rows(box(`${table}/stco`)).flat();
    expect(offsets.map((at) => [...file.subarray(at - 1, at + 2)])).toEqual([[expect.any(Number), 1, 1], [3, 4, 4]]);
    expect(offsets[0]).toBe(box('mdat').start + 8);

    const { body } = box(`${table}/stsd/mp4a`);
    expect([viewOf(body).getUint16(16), viewOf(body).getUint16(18), viewOf(body).getUint32(24)]).toEqual([1, 16, 24_000 << 16 >>> 0]);
    // Object type and stream type, the largest packet, 48 kbps twice, then the decoder's own setting.
    expect(hex(box(`${table}/stsd/mp4a/esds`).body)).toContain('401500000c0000bb800000bb8005808080021308');
    const { box: boxOfLarger } = open({ parts: [{ packetSizes: [20, 300] }], chapters: [] });
    expect(hex(boxOfLarger(`${table}/stsd/mp4a/esds`).body)).toContain('401500012c');
  });

  it('merges parts of the same length in its list of parts', () => {
    const parts = [3, 3, 3, 2, 3].map((count) => ({ packetSizes: new Array<number>(count).fill(8) }));
    const { box } = open({ parts, chapters: [] });
    expect(rows(box('moov/trak/mdia/minf/stbl/stsc'), { columns: 3 })).toEqual([[1, 3, 1], [4, 2, 1], [5, 3, 1]]);
  });

  it('has nothing for chapters or tags when there are none', () => {
    const { has, box } = open({ parts: PARTS, chapters: [] });
    expect([has('moov/trak'), has('moov/trak[1]'), has('moov/trak/tref'), has('moov/udta')]).toEqual([true, false, false, false]);
    expect(u32(box('moov/mvhd'), 96)).toBe(2);
  });

  it('marks chapters for Apple’s players with a track of titles', () => {
    const { box, file } = open({ parts: PARTS, chapters: CHAPTERS });
    const [sound, titles] = ['moov/trak[0]', 'moov/trak[1]'];
    expect(u32(box(`${sound}/tref/chap`), 0)).toBe(2);
    expect([u32(box(`${sound}/tkhd`), 12), u32(box(`${titles}/tkhd`), 12)]).toEqual([1, 2]);
    // Both are part of the file, but a track of titles must not be switched on.
    expect([u32(box(`${sound}/tkhd`), 0), u32(box(`${titles}/tkhd`), 0)]).toEqual([3, 2]);
    expect([u32(box(`${sound}/tkhd`), 20), u32(box(`${titles}/tkhd`), 20)]).toEqual([214, 214]);
    const handler = (track: string) => textOf(box(`${track}/mdia/hdlr`).body.subarray(8));
    expect([handler(sound), handler(titles)]).toEqual([`soun${'\0'.repeat(12)}SoundHandler\0`, `text${'\0'.repeat(12)}Chapters\0`]);
    expect(times(box(`${titles}/mdia/mdhd`))).toEqual({ version: 0, timescale: 24_000, duration: 5120 });
    // In English ("eng" in five bits a letter): Apple's players look for titles in the listener's language.
    expect([sound, titles].map((track) => u16(box(`${track}/mdia/mdhd`), 20))).toEqual([0x15c7, 0x15c7]);

    const table = `${titles}/mdia/minf/stbl`;
    expect(rows(box(`${table}/stts`), { columns: 2 })).toEqual([[1, 3072], [1, 2048]]);
    expect(rows(box(`${table}/stsc`), { columns: 3 })).toEqual([[1, 2, 1]]);
    const [first, second] = rows(box(`${table}/stsz`), { before: 8 }).flat();
    expect([first, second]).toEqual([17, 17]);
    const [at] = rows(box(`${table}/stco`)).flat();
    // The length in bytes, the title, and a box that says it's UTF-8.
    expect(hex(file.subarray(at, at + 17))).toBe(`0003${hex(new TextEncoder().encode('One'))}0000000c656e636400000100`);
    expect(hex(file.subarray(at + 17))).toBe(`0003${hex(new TextEncoder().encode('Two'))}0000000c656e636400000100`);
  });

  it('writes the same fixed bytes as FFmpeg', () => {
    const { box } = open({ parts: PARTS, chapters: CHAPTERS });
    // Shows everything at its own size, and takes the sound from this same file.
    const unscaled = '000100000000000000000000' + '000000000001000000000000' + '000000000000000040000000';
    expect(hex(box('moov/mvhd').body.subarray(36, 72))).toBe(unscaled);
    expect(hex(box('moov/trak/tkhd').body.subarray(36, 76))).toBe(`01000000${unscaled}`);
    expect(hex(box('moov/trak/mdia/minf/dinf/dref').body)).toBe('00000000000000010000000c75726c2000000001');
    const media = 'moov/trak[1]/mdia/minf';
    expect(hex(box(`${media}/gmhd/gmin`).body)).toBe('00000000004080008000800000000000');
    expect(hex(box(`${media}/gmhd/text`).body)).toBe('000100000000000000000000000000000001000000000000000000000000000040000000');
    expect(hex(box(`${media}/stbl/stsd/text`).body))
      .toBe('0000000000000001' + '00000001000000000000' + '0000000000000000' + '000000000001000000000000' + '0000000d66746162' + '0001000100');
  });

  it('marks chapters for other players with a list', () => {
    const { body } = open({ parts: PARTS, chapters: CHAPTERS }).box('moov/udta/chpl');
    const list = { type: 'chpl', start: 0, size: 0, body };
    expect([body[0], body[8]]).toEqual([1, 2]);
    expect([u64(list, 9), body[17], textOf(body.subarray(18, 21))]).toEqual([0, 3, 'One']);
    expect([u64(list, 21), body[29], textOf(body.subarray(30))]).toEqual([1_280_000, 3, 'Two']);
  });

  it('says what the book is', () => {
    const cover = { bytes: Uint8Array.of(0xff, 0xd8, 0xff, 1, 2, 3), mimeType: 'image/jpeg' } as const;
    const { box } = open({ parts: PARTS, chapters: [], tags: { title: 'Émile', author: 'Jean-Jacques Rousseau', cover } });
    const tag = (name: string) => box(`moov/udta/meta/ilst/${name}/data`);
    const text = (name: string) => [u32(tag(name), 0), textOf(tag(name).body.subarray(8))];
    expect(text('©nam')).toEqual([1, 'Émile']);
    expect(text('©ART')).toEqual([1, 'Jean-Jacques Rousseau']);
    expect(text('©alb')).toEqual([1, 'Émile']);
    expect(text('©gen')).toEqual([1, 'Audiobook']);
    expect([u32(tag('stik'), 0), ...tag('stik').body.subarray(8)]).toEqual([21, 2]);
    expect([u32(tag('covr'), 0), ...tag('covr').body.subarray(8)]).toEqual([13, ...cover.bytes]);
    expect(textOf(box('moov/udta/meta/hdlr').body.subarray(8, 16))).toBe('mdirappl');
  });

  it('marks a PNG cover as one, and leaves out what it doesn’t know', () => {
    const cover = { bytes: Uint8Array.of(0x89, 0x50), mimeType: 'image/png' } as const;
    const { box, has } = open({ parts: PARTS, chapters: [], tags: { title: 'Beowulf', author: '', cover } });
    expect(u32(box('moov/udta/meta/ilst/covr/data'), 0)).toBe(14);
    expect(has('moov/udta/meta/ilst/©ART')).toBe(false);
    expect(open({ parts: PARTS, chapters: [], tags: { title: 'Beowulf', author: 'Unknown' } }).has('moov/udta/meta/ilst/covr')).toBe(false);
  });

  it('keeps every chapter in the track and the first 255 in the list', () => {
    const chapters = Array.from({ length: 300 }, (_, i) => ({ title: `Chapter ${i + 1}`, startSample: i * 1024 }));
    const { box } = open({ parts: [{ packetSizes: new Array<number>(300).fill(4) }], chapters });
    expect(u32(box('moov/trak[1]/mdia/minf/stbl/stsz'), 8)).toBe(300);
    expect(box('moov/udta/chpl').body[8]).toBe(255);
    expect(textOf(box('moov/udta/chpl').body.subarray(-11))).toBe('Chapter 255');
  });

  it.each([
    ['one byte', 'x'.repeat(400), 'x'.repeat(255)], ['two bytes', 'é'.repeat(200), 'é'.repeat(127)],
    ['three bytes', `a${'漢'.repeat(133)}`, `a${'漢'.repeat(84)}`],
  ])('cuts a long title between letters of %s', (_, title, expected) => {
    const { body } = open({ parts: PARTS, chapters: [{ title, startSample: 0 }] }).box('moov/udta/chpl');
    expect(textOf(body.subarray(18))).toBe(expected);
    expect(body[17]).toBe(body.length - 18);
  });

  it('holds a title of any length in the track', () => {
    const { box, file } = open({ parts: PARTS, chapters: [{ title: `a${'漢'.repeat(30_000)}`, startSample: 0 }] });
    const [at] = rows(box('moov/trak[1]/mdia/minf/stbl/stco')).flat();
    const length = viewOf(file).getUint16(at);
    expect(textOf(file.subarray(at + 2, at + 2 + length))).toBe(`a${'漢'.repeat(21_844)}`);
    expect(at + 2 + length + 12).toBe(file.length);
  });

  it('takes a book of 60 hours', () => {
    const { head } = layoutM4b({ parts: [{ packetSizes: new Array<number>(5_062_500).fill(180) }], chapters: [{ title: 'All', startSample: 0 }] });
    const { box } = reader(parseMp4(head));
    expect(times(box('moov/trak[0]/mdia/mdhd'))).toEqual({ version: 1, timescale: 24_000, duration: 5_184_000_000 });
    expect(times(box('moov/mvhd'))).toEqual({ version: 0, timescale: 1000, duration: 216_000_000 });
    // A chapter can't be longer than 32 bits; that one still starts where it should.
    expect(rows(box('moov/trak[1]/mdia/minf/stbl/stts'), { columns: 2 })).toEqual([[1, 0xffffffff]]);
  });

  it('takes a file of more than 4 GB', () => {
    const twoGigabytes = 2 ** 31;
    const { head, tail } = layoutM4b({ parts: new Array(3).fill({ packetSizes: [twoGigabytes] }), chapters: CHAPTERS.slice(0, 1) });
    const { box, has } = reader(parseMp4(head));
    const table = 'moov/trak[0]/mdia/minf/stbl';
    expect(has(`${table}/stco`)).toBe(false);
    expect(rows(box(`${table}/co64`), { read: u64, width: 8 }).flat()).toEqual([0, 1, 2].map((n) => head.length + n * twoGigabytes));
    expect(rows(box('moov/trak[1]/mdia/minf/stbl/co64'), { read: u64, width: 8 })).toEqual([[head.length + 3 * twoGigabytes]]);
    expect(viewOf(head).getUint32(box('mdat').start)).toBe(1);
    expect(box('mdat')).toMatchObject({ start: head.length - 16, size: 16 + 3 * twoGigabytes + tail.length });
  });

  it('takes 64 bits only when a number needs them', () => {
    const layout = (...packetSizes: number[]) => {
      const { head } = layoutM4b({ parts: packetSizes.map((size) => ({ packetSizes: [size] })), chapters: [] });
      const { box, has } = reader(parseMp4(head));
      return { head, box, has, headerSize: head.length - box('mdat').start };
    };
    expect(layout(0xffffffff - 8)).toMatchObject({ headerSize: 8 });
    expect(layout(0xffffffff - 7)).toMatchObject({ headerSize: 16 });
    // The second part starts past the limit only because of what comes before the sound.
    const { head, box } = layout(0xffffffff - 100, 5);
    expect(rows(box('moov/trak/mdia/minf/stbl/co64'), { read: u64, width: 8 }).flat()).toEqual([head.length, head.length + 0xffffffff - 100]);
    expect(layout(0xffffffff - 100).has('moov/trak/mdia/minf/stbl/stco')).toBe(true);
  });

  it('can be read by others', async () => {
    const encoder = await createPartEncoder('m4b');
    const tone = (hertz: number) => encoder.encode(Float32Array.from({ length: 24_000 }, (_, i) => 0.4 * Math.sin((2 * Math.PI * hertz * i) / 24_000)));
    const parts = [await tone(440), await tone(300)];
    const tags = { title: 'Two Tones', author: 'A. Fork', cover: { bytes: Uint8Array.of(0x89, 0x50), mimeType: 'image/png' } as const };
    const chapters = [{ title: 'High', startSample: 0 }, { title: 'Low', startSample: parts[0].samples }];
    const blob = m4bBlob({ parts, chapters, tags }, parts.map(({ data }) => new Blob([data as Uint8Array<ArrayBuffer>])));
    const { head, tail } = layoutM4b({ parts, chapters, tags });
    expect(blob.type).toBe('audio/mp4');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(joinBytes([head, ...parts.map(({ data }) => data), tail]));

    const input = new Input({ source: new BufferSource(await blob.arrayBuffer()), formats: [MP4] });
    const track = (await input.getPrimaryAudioTrack())!;
    expect(await track.getDecoderConfig()).toMatchObject({ codec: 'mp4a.40.2', numberOfChannels: 1, sampleRate: 24_000, description: Uint8Array.of(0x13, 0x08) });
    expect(await track.computeDuration()).toBeCloseTo((parts[0].samples + parts[1].samples) / 24_000, 5);
    const packets: Uint8Array[] = [];
    for await (const { data } of new EncodedPacketSink(track).packets()) packets.push(data);
    expect(packets.map(({ length }) => length)).toEqual([...parts[0].packetSizes, ...parts[1].packetSizes]);
    expect(joinBytes(packets)).toEqual(joinBytes(parts.map(({ data }) => data)));
    expect(await input.getMetadataTags()).toMatchObject({ title: 'Two Tones', artist: 'A. Fork', album: 'Two Tones', genre: 'Audiobook', images: [{ mimeType: 'image/png' }] });
  });
});
