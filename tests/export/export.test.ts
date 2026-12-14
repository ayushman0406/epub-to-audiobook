import { unzipSync } from 'fflate';
import { BufferSource, Input, MP3 } from 'mediabunny';
import { describe, expect, it } from 'vitest';
import { createPartEncoder } from '../../src/lib/audio/encode';
import { joinBytes } from '../../src/lib/bytes';
import { exportM4b, exportMp3Zip, partPlaybackBlob } from '../../src/lib/export/export';
import type { AudioFormat, JobRecord, PartMeta } from '../../src/lib/plan/job';
import { MemoryJobStore } from '../../src/lib/store/memory-store';
import { findBox, parseMp4 } from '../helpers/mp4-parse';

const COVER = Uint8Array.of(0xff, 0xd8, 0xff, 7);
/** The packets of each part, where the bytes of packet n of part p are all 10p + n. */
const PACKETS = [[10, 12, 11], [9, 9], [8, 7, 6, 5]].map((sizes, part) => sizes.map((size, n) => new Uint8Array(size).fill(10 * part + n)));

const jobOf = (format: AudioFormat, coverMimeType?: 'image/jpeg'): JobRecord => ({
  schema: 1, jobId: 'job', fileHash: 'hash', fileName: 'book.epub', createdAt: 0,
  settings: { voice: 'af_heart', speed: 0.9, format }, pipelineVersion: 1,
  book: { title: 'Title in the file', author: 'Author in the file', language: 'en', source: 'epub', coverMimeType },
  chapters: [{ title: 'Chapter One', firstPart: 0, partCount: 2 }, { title: 'Chapter Two', firstPart: 2, partCount: 1 }],
  parts: [], totalWords: 0, totalChars: 0,
});
const metaOf = (index: number, packetSizes: number[], samples: number): PartMeta =>
  ({ index, bytes: packetSizes.reduce((sum, size) => sum + size), samples, packetSizes, chars: 1, wallSeconds: 1, audioSeconds: 1 });

async function storeOf(job: JobRecord, parts = [0, 1, 2]) {
  const store = new MemoryJobStore();
  await store.saveJob(job, job.book.coverMimeType && COVER);
  for (const index of parts) {
    const packets = PACKETS[index]!;
    await store.savePart(job.jobId, joinBytes(packets), metaOf(index, packets.map(({ length }) => length), packets.length * 1024));
  }
  return store;
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const textOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
/** The numbers of a table from `from` on. */
const numbers = ({ body }: { body: Uint8Array }, from: number) => Array.from({ length: (body.length - from) / 4 }, (_, i) => new DataView(body.buffer, body.byteOffset).getUint32(from + 4 * i));

describe('exportM4b', () => {
  it('joins the parts, with chapters, and the title and author as they are now', async () => {
    const job = jobOf('m4b', 'image/jpeg');
    const { blob, fileName } = await exportM4b(await storeOf(job), job, 'Emma', 'Jane Austen');
    expect(fileName).toBe('Emma - Jane Austen.m4b');
    const file = await bytesOf(blob);
    const boxes = parseMp4(file);
    const tag = (name: string) => findBox(boxes, `moov/udta/meta/ilst/${name}/data`)!.body.subarray(8);
    expect([textOf(tag('©nam')), textOf(tag('©ART'))]).toEqual(['Emma', 'Jane Austen']);
    expect(tag('covr')).toEqual(COVER);

    const chapters = findBox(boxes, 'moov/udta/chpl')!.body;
    expect(textOf(chapters)).toContain('Chapter One');
    expect(textOf(chapters)).toContain('Chapter Two');
    // Both chapters, with their lengths in samples.
    expect(numbers(findBox(boxes, 'moov/trak[1]/mdia/minf/stbl/stts')!, 8)).toEqual([1, 5 * 1024, 1, 4 * 1024]);
    expect(numbers(findBox(boxes, 'moov/trak/mdia/minf/stbl/stsz')!, 12)).toEqual(PACKETS.flat().map(({ length }) => length));
    const sound = findBox(boxes, 'mdat')!.body;
    expect(sound.subarray(0, joinBytes(PACKETS.flat()).length)).toEqual(joinBytes(PACKETS.flat()));
  });

  it('can do without a cover', async () => {
    const job = jobOf('m4b');
    const { blob } = await exportM4b(await storeOf(job), job, 'Emma', '');
    expect(findBox(parseMp4(await bytesOf(blob)), 'moov/udta/meta/ilst/covr')).toBeUndefined();
  });

  it('holds what there is of a book that stopped halfway', async () => {
    const job = jobOf('m4b');
    const { blob } = await exportM4b(await storeOf(job, [0]), job, 'Emma', '');
    const boxes = parseMp4(await bytesOf(blob));
    expect(numbers(findBox(boxes, 'moov/trak[1]/mdia/minf/stbl/stts')!, 8)).toEqual([1, 3 * 1024]);
    expect(findBox(boxes, 'moov/udta/chpl')!.body[8]).toBe(1);
  });
});

describe('exportMp3Zip', () => {
  const now = new Date(2026, 11, 14);

  it('holds one tagged file for each chapter', async () => {
    const job = jobOf('mp3', 'image/jpeg');
    const { blob, fileName } = await exportMp3Zip(await storeOf(job), job, 'Emma', 'Jane Austen', now);
    expect(fileName).toBe('Emma - Jane Austen (MP3).zip');
    const files = unzipSync(await bytesOf(blob));
    expect(Object.keys(files)).toEqual(['01 - Chapter One.mp3', '02 - Chapter Two.mp3']);
    const [one, two] = Object.values(files) as [Uint8Array, Uint8Array];
    for (const [file, parts, track] of [[one, PACKETS.slice(0, 2), '1/2'], [two, PACKETS.slice(2), '2/2']] as const) {
      const sound = joinBytes(parts.flat());
      const tag = textOf(file.subarray(0, file.length - sound.length));
      expect(tag.slice(0, 3)).toBe('ID3');
      expect(tag).toContain(track);
      expect(file.subarray(file.length - sound.length)).toEqual(sound);
    }
  });

  it('numbers the files of a book that stopped halfway as it will when it is whole', async () => {
    const job = jobOf('mp3');
    const { blob } = await exportMp3Zip(await storeOf(job, [2]), job, 'Emma', '', now);
    const files = unzipSync(await bytesOf(blob));
    expect(Object.keys(files)).toEqual(['02 - Chapter Two.mp3']);
    expect(textOf(files['02 - Chapter Two.mp3']!)).toContain('2/2');
  });

  it('can be read by others', async () => {
    const job = jobOf('mp3', 'image/jpeg');
    const store = new MemoryJobStore();
    await store.saveJob(job, COVER);
    const encoder = await createPartEncoder('mp3');
    let samples = 0;
    for (const [index, hertz] of [440, 330, 262].entries()) {
      const part = await encoder.encode(Float32Array.from({ length: 24_000 }, (_, i) => 0.4 * Math.sin((2 * Math.PI * hertz * i) / 24_000)));
      await store.savePart(job.jobId, part.data, metaOf(index, part.packetSizes, part.samples));
      if (index < 2) samples += part.samples;
    }
    const files = unzipSync(await bytesOf((await exportMp3Zip(store, job, '東京', 'Zoë', now)).blob));
    const input = new Input({ source: new BufferSource(files['01 - Chapter One.mp3']!), formats: [MP3] });
    expect(await input.getMetadataTags()).toMatchObject({
      title: 'Chapter One', album: '東京', artist: 'Zoë', genre: 'Audiobook', trackNumber: 1, tracksTotal: 2,
      images: [{ data: COVER, mimeType: 'image/jpeg', kind: 'coverFront' }],
    });
    expect(await input.computeDuration()).toBeCloseTo(samples / 24_000, 5);
  });
});

describe('partPlaybackBlob', () => {
  it('makes a small file of one AAC part', async () => {
    const job = jobOf('m4b', 'image/jpeg');
    const blob = await partPlaybackBlob(await storeOf(job), job, 1);
    expect(blob.type).toBe('audio/mp4');
    const boxes = parseMp4(await bytesOf(blob));
    expect(numbers(findBox(boxes, 'moov/trak/mdia/minf/stbl/stsz')!, 12)).toEqual([9, 9]);
    expect(findBox(boxes, 'mdat')!.body).toEqual(joinBytes(PACKETS[1]!));
    expect([findBox(boxes, 'moov/trak[1]'), findBox(boxes, 'moov/udta')]).toEqual([undefined, undefined]);
  });

  it('plays an MP3 part as it is', async () => {
    const job = jobOf('mp3');
    const blob = await partPlaybackBlob(await storeOf(job), job, 2);
    expect(blob.type).toBe('audio/mpeg');
    expect(await bytesOf(blob)).toEqual(joinBytes(PACKETS[2]!));
  });

  it.each(['m4b', 'mp3'] as const)('has nothing to play before a part is made (%s)', async (format) => {
    const job = jobOf(format);
    await expect(partPlaybackBlob(await storeOf(job, [0]), job, 1)).rejects.toThrow("Part 1 isn't made yet.");
  });
});
