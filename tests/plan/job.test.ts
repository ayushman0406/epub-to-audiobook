import { expect, it } from 'vitest';
import type { Book } from '../../src/lib/book/types';
import { createJob, type JobSettings, makeJobId, sha256Hex } from '../../src/lib/plan/job';
import { planParts } from '../../src/lib/plan/parts';

const book: Book = {
  source: 'pdf', title: 'A Book', author: 'A Writer', language: 'en', cover: { bytes: new Uint8Array([1]), mimeType: 'image/png' },
  chapters: ['One', 'Two'].map((title) => ({ title, matter: false, blocks: [{ kind: 'paragraph', text: 'It rained all day.' }] })),
};
const settings: JobSettings = { voice: 'af_heart', speed: 0.9, format: 'm4b' };

it('hashes bytes with SHA-256', async () => {
  expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

it('gives the same job the same id, and any other job another', async () => {
  const { parts } = planParts(book, [true, true], 0.9);
  const id = await makeJobId('hash', settings, parts);
  expect(id).toMatch(/^[0-9a-f]{32}$/);
  expect(await makeJobId('hash', { ...settings }, planParts(book, [true, true], 0.9).parts)).toBe(id);
  const others = await Promise.all([
    makeJobId('other', settings, parts),
    makeJobId('hash', { ...settings, voice: 'bm_fable' }, parts),
    makeJobId('hash', { ...settings, speed: 1 }, parts),
    makeJobId('hash', { ...settings, format: 'mp3' }, parts),
    makeJobId('hash', settings, planParts(book, [true, false], 0.9).parts),
  ]);
  expect(new Set([id, ...others]).size).toBe(6);
});

it('makes a job of a book', async () => {
  const job = await createJob({ book, ticked: [true, true], settings, fileHash: 'hash', fileName: 'book.pdf', now: 1234 });
  const { parts, chapters } = planParts(book, [true, true], 0.9);
  expect(job).toEqual({
    schema: 1, jobId: await makeJobId('hash', settings, parts), fileHash: 'hash', fileName: 'book.pdf', createdAt: 1234, settings, pipelineVersion: 1,
    book: { title: 'A Book', author: 'A Writer', language: 'en', source: 'pdf', coverMimeType: 'image/png' },
    chapters, parts, totalWords: 10, totalChars: 42,
  });
  const { cover: _, ...plain } = book;
  expect((await createJob({ book: plain, ticked: [true, true], settings, fileHash: 'hash', fileName: '', now: 0 })).book).not.toHaveProperty('coverMimeType');
});
