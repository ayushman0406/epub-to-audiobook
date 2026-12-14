import type { Cover } from '../book/types';
import type { JobRecord, PartMeta } from '../plan/job';
import type { JobStore } from '../store/job-store';
import { bookFileName, chapterFileName } from './filenames';
import { id3v23 } from './id3';
import { m4bBlob } from './m4b';
import { zipStore } from './zip-store';

/** The chapters that can be heard, with their parts in order. A book that stopped halfway can be saved as far as it got. */
async function chaptersMade(store: JobStore, { jobId, chapters }: JobRecord): Promise<{ number: number; title: string; parts: PartMeta[] }[]> {
  const made = [...(await store.partMetas(jobId)).values()];
  return chapters
    .map(({ title, firstPart, partCount }, i) =>
      ({ number: i + 1, title, parts: made.filter(({ index }) => index >= firstPart && index < firstPart + partCount) }))
    .filter(({ parts }) => parts.length > 0);
}

const blobsOf = (store: JobStore, { jobId }: JobRecord, parts: PartMeta[]) => Promise.all(parts.map(({ index }) => store.partBlob(jobId, index)));

async function coverOf(store: JobStore, { jobId, book: { coverMimeType: mimeType } }: JobRecord): Promise<Cover | undefined> {
  const bytes = mimeType && await store.coverBytes(jobId);
  return bytes ? { bytes, mimeType } : undefined;
}

/** The title and author are the ones to show, which the visitor may have changed since the job was made. */
export async function exportM4b(store: JobStore, job: JobRecord, title: string, author: string): Promise<{ blob: Blob; fileName: string }> {
  const made = await chaptersMade(store, job);
  let samples = 0;
  const chapters = made.map(({ title: name, parts }) => {
    const startSample = samples;
    samples += parts.reduce((sum, part) => sum + part.samples, 0);
    return { title: name, startSample };
  });
  const parts = made.flatMap((chapter) => chapter.parts);
  const blob = m4bBlob({ parts, chapters, tags: { title, author, cover: await coverOf(store, job) } }, await blobsOf(store, job, parts));
  return { blob, fileName: bookFileName(title, author, 'm4b') };
}

export async function exportMp3Zip(store: JobStore, job: JobRecord, title: string, author: string, now: Date): Promise<{ blob: Blob; fileName: string }> {
  const cover = await coverOf(store, job);
  const trackTotal = job.chapters.length;
  const files = await Promise.all((await chaptersMade(store, job)).map(async ({ number, title: name, parts }) => ({
    name: chapterFileName(number, trackTotal, name),
    blob: new Blob([id3v23({ title: name, album: title, artist: author, track: number, trackTotal, cover }), ...await blobsOf(store, job, parts)], { type: 'audio/mpeg' }),
  })));
  return { blob: await zipStore(files, now), fileName: bookFileName(title, author, 'mp3zip') };
}

/** One part as a file of its own, to listen to while the rest is made. */
export async function partPlaybackBlob(store: JobStore, job: JobRecord, index: number): Promise<Blob> {
  const sound = await store.partBlob(job.jobId, index);
  if (job.settings.format === 'mp3') return new Blob([sound], { type: 'audio/mpeg' });
  const meta = (await store.partMetas(job.jobId)).get(index)!;
  return m4bBlob({ parts: [meta], chapters: [] }, [sound]);
}
