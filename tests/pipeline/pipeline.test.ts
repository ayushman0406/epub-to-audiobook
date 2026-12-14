import { readFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createPartEncoder, type PartEncoder } from '../../src/lib/audio/encode';
import { parseMp3Frames } from '../../src/lib/audio/mp3-frames';
import { SAMPLE_RATE } from '../../src/lib/audio/pcm';
import { readBook } from '../../src/lib/book/read-book';
import type { Book } from '../../src/lib/book/types';
import { exportM4b, exportMp3Zip } from '../../src/lib/export/export';
import { type AudioFormat, createJob, sha256Hex } from '../../src/lib/plan/job';
import { renderPart } from '../../src/lib/render/render-part';
import { countPhonemeTokens } from '../../src/lib/speech/tokens';
import { MemoryJobStore } from '../../src/lib/store/memory-store';
import { makeEpub } from '../helpers/epub-fixture';
import { fakeAacEncoder } from '../helpers/fake-encoder';
import { fakeVoice } from '../helpers/fake-voice';
import { chaptersOf, findBox, numbersIn, parseMp4 } from '../helpers/mp4-parse';
import { pdfjsNode } from '../helpers/pdfjs-node';

/** Makes every part of a book's ticked chapters, as the render worker does. */
async function convert(file: Uint8Array, book: Book, ticked: boolean[], format: AudioFormat, encoder: PartEncoder) {
  const settings = { voice: 'af_heart', speed: 0.9, format } as const;
  const job = await createJob({ book, ticked, settings, fileHash: await sha256Hex(file), fileName: 'book', now: 0 });
  const store = new MemoryJobStore();
  await store.saveJob(job, book.cover?.bytes);
  const voice = fakeVoice();
  for (const part of job.parts) {
    const { pcm, chars } = await renderPart(part, voice, { ...settings, countTokens: countPhonemeTokens });
    const { data, packetSizes, samples } = await encoder.encode(pcm);
    const audioSeconds = pcm.length / SAMPLE_RATE;
    await store.savePart(job.jobId, data, { index: part.index, bytes: data.length, samples, packetSizes, chars, wallSeconds: 1, audioSeconds });
  }
  const metas = [...(await store.partMetas(job.jobId)).values()];
  const chapters = job.chapters.map(({ title, firstPart, partCount }) => {
    const samplesOf = (from: number, to: number) => metas.slice(from, to).reduce((sum, { samples }) => sum + samples, 0);
    return { title, start: samplesOf(0, firstPart), length: samplesOf(firstPart, firstPart + partCount) };
  });
  return { job, store, metas, chapters, said: voice.texts().join(' ') };
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

describe('from a book to an audiobook', () => {
  it('turns an EPUB into an M4B', async () => {
    const sentences = (count: number, about: string) => Array.from({ length: count }, (_, i) => `<p>Sentence ${i + 1} is about ${about}, which Mr. Lee had seen on p. ${i + 1}.</p>`).join('');
    const titles = ['The Sea', 'A Harbour', 'Home'];
    const file = makeEpub({
      title: 'Three Places',
      docs: [
        { href: 'one.xhtml', body: `<h1>The Sea</h1>${sentences(120, 'the sea')}` },
        { href: 'two.xhtml', body: `<h1>A Harbour</h1>${sentences(5, 'ships')}<hr/>${sentences(60, 'ropes')}` },
        { href: 'three.xhtml', body: `<h1>Home</h1>${sentences(4, 'tea')}` },
      ],
      nav: titles.map((label, i) => ({ label, href: `${['one', 'two', 'three'][i]}.xhtml` })),
    });
    const book = await readBook(file, 'three-places.epub');
    const { job, store, metas, chapters, said } = await convert(file, book, book.chapters.map(() => true), 'm4b', fakeAacEncoder());
    expect(job.chapters.map(({ partCount }) => partCount > 1)).toEqual([true, true, false]);
    expect(said).toMatch(/^The Sea Sentence 1 is about the sea, which Mister Lee had seen on page 1\./);
    expect(said.match(/Sentence/g)).toHaveLength(189);

    const m4b = await bytesOf((await exportM4b(store, job, book.title, book.author)).blob);
    expect(chapters.map(({ title }) => title)).toEqual(titles);
    expect(chaptersOf(m4b)).toEqual(chapters);
    const boxes = parseMp4(m4b);
    const total = metas.reduce((sum, { samples }) => sum + samples, 0);
    for (const track of [0, 1]) expect(numbersIn(findBox(boxes, `moov/trak[${track}]/mdia/mdhd`)!, 12).slice(0, 2)).toEqual([SAMPLE_RATE, total]);
    expect(numbersIn(findBox(boxes, 'moov/trak/mdia/minf/stbl/stsz')!, 12)).toEqual(metas.flatMap(({ packetSizes }) => packetSizes));
  });

  it('turns a PDF into MP3s', async () => {
    const file = new Uint8Array(readFileSync('public/sample/five-fables.pdf'));
    const book = await readBook(file.slice(), 'five-fables.pdf', { loadPdfjs: pdfjsNode });
    const { job, store, chapters } = await convert(file, book, book.chapters.map(({ matter }) => !matter), 'mp3', await createPartEncoder('mp3'));
    const { blob } = await exportMp3Zip(store, job, book.title, book.author, new Date(2026, 11, 14));
    const files = unzipSync(await bytesOf(blob));
    expect(Object.keys(files)).toEqual([
      '01 - The Fox and the Grapes.mp3', '02 - The Lion and the Mouse.mp3', '03 - The Hare and the Tortoise.mp3',
      '04 - The Shepherd’s Boy and the Wolf.mp3', '05 - The North Wind and the Sun.mp3',
    ]);
    expect(Object.values(files).map((mp3) => parseMp3Frames(mp3).length * 576)).toEqual(chapters.map(({ length }) => length));
  });
});
