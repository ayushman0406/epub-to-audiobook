import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JobRecord, PartMeta } from '../../src/lib/plan/job';
import type { JobStore } from '../../src/lib/store/job-store';
import { MemoryJobStore } from '../../src/lib/store/memory-store';
import { openJobStore, OpfsJobStore } from '../../src/lib/store/opfs-store';
import { fakeOpfs } from '../helpers/fake-opfs';

const job = (jobId: string, createdAt = 0): JobRecord => ({
  schema: 1, jobId, fileHash: 'hash', fileName: 'book.epub', createdAt,
  settings: { voice: 'af_heart', speed: 0.9, format: 'm4b' }, pipelineVersion: 1,
  book: { title: 'Café — “Book”', author: '', language: 'en', source: 'epub' },
  chapters: [{ title: 'One', firstPart: 0, partCount: 1 }],
  parts: [{ index: 0, chapter: 0, blocks: [{ text: 'One', pauseAfter: 2.2 }], words: 1, chars: 3 }],
  totalWords: 1, totalChars: 3,
});
const meta = (index: number, bytes: number): PartMeta => ({ index, bytes, samples: 2048, packetSizes: [bytes], chars: 3, wallSeconds: 1, audioSeconds: 2 });
const bytesOf = async (blob: Blob) => [...new Uint8Array(await blob.arrayBuffer())];

describe.each<[string, () => JobStore]>([
  ['MemoryJobStore', () => new MemoryJobStore()],
  ['OpfsJobStore', () => new OpfsJobStore(fakeOpfs(), 'worker')],
])('%s', (_, makeStore) => {
  it('keeps a job and its cover', async () => {
    const store = makeStore();
    await store.saveJob(job('a'), Uint8Array.of(1, 2, 3));
    await store.saveJob(job('b'));
    expect(await store.loadJob('a')).toEqual(job('a'));
    expect(await store.coverBytes('a')).toEqual(Uint8Array.of(1, 2, 3));
    expect(await store.coverBytes('b')).toBeUndefined();
  });

  it('has nothing for a job it doesn’t know', async () => {
    const store = makeStore();
    expect(await store.loadJob('a')).toBeUndefined();
    expect(await store.coverBytes('a')).toBeUndefined();
    expect(await store.partMetas('a')).toEqual(new Map());
    expect(await store.listJobs()).toEqual([]);
    await store.deleteJob('a');
    await expect(store.partBlob('a', 0)).rejects.toThrow();
  });

  it('keeps parts, in order', async () => {
    const store = makeStore();
    await store.saveJob(job('a'));
    await store.savePart('a', Uint8Array.of(5, 6), meta(12, 2));
    await store.savePart('a', Uint8Array.of(7, 8, 9), meta(3, 3));
    expect([...await store.partMetas('a')]).toEqual([[3, meta(3, 3)], [12, meta(12, 2)]]);
    expect(await bytesOf(await store.partBlob('a', 12))).toEqual([5, 6]);
    expect(await bytesOf(await store.partBlob('a', 3))).toEqual([7, 8, 9]);
    await expect(store.partBlob('a', 4)).rejects.toThrow("Part 4 isn't made yet.");
  });

  it('replaces a part made again, and keeps the parts and the cover of a job saved again', async () => {
    const store = makeStore();
    await store.saveJob(job('a'), Uint8Array.of(9));
    await store.savePart('a', Uint8Array.of(1, 2, 3), meta(0, 3));
    await store.savePart('a', Uint8Array.of(4), meta(0, 1));
    await store.saveJob(job('a', 5));
    expect([...await store.partMetas('a')]).toEqual([[0, meta(0, 1)]]);
    expect(await bytesOf(await store.partBlob('a', 0))).toEqual([4]);
    expect(await store.loadJob('a')).toEqual(job('a', 5));
    expect(await store.coverBytes('a')).toEqual(Uint8Array.of(9));
  });

  it('lists jobs, the newest first', async () => {
    const store = makeStore();
    await store.saveJob(job('old', 1));
    await store.saveJob(job('new', 3));
    await store.saveJob(job('middle', 2));
    await store.savePart('old', Uint8Array.of(1, 2, 3), meta(0, 3));
    await store.savePart('old', Uint8Array.of(4, 5), meta(1, 2));
    expect(await store.listJobs()).toEqual([
      { job: job('new', 3), doneParts: 0, bytes: 0 },
      { job: job('middle', 2), doneParts: 0, bytes: 0 },
      { job: job('old', 1), doneParts: 2, bytes: 5 },
    ]);
  });

  it('deletes a job with all its parts', async () => {
    const store = makeStore();
    for (const jobId of ['a', 'b']) {
      await store.saveJob(job(jobId), Uint8Array.of(1));
      await store.savePart(jobId, Uint8Array.of(1), meta(0, 1));
    }
    await store.deleteJob('a');
    expect((await store.listJobs()).map((summary) => summary.job.jobId)).toEqual(['b']);
    expect((await store.partMetas('a')).size).toBe(0);
    expect(await store.coverBytes('a')).toBeUndefined();
    expect((await store.partMetas('b')).size).toBe(1);
  });
});

describe('OpfsJobStore', () => {
  type WorkerFileHandle = FileSystemFileHandle & { createSyncAccessHandle(): Promise<{ write(data: Uint8Array): void; close(): void }> };
  async function openFile(root: FileSystemDirectoryHandle, path: string) {
    const names = path.split('/');
    let folder = root;
    for (const name of names.slice(0, -1)) folder = await folder.getDirectoryHandle(name, { create: true });
    return (await folder.getFileHandle(names.at(-1)!, { create: true }) as WorkerFileHandle).createSyncAccessHandle();
  }

  /** Writes a file as it would be after the tab closed halfway through. */
  async function put(root: FileSystemDirectoryHandle, path: string, text: string) {
    const handle = await openFile(root, path);
    handle.write(new TextEncoder().encode(text));
    handle.close();
  }

  it('leaves out parts that were not saved to the end', async () => {
    const root = fakeOpfs();
    const store = new OpfsJobStore(root, 'worker');
    await store.saveJob(job('a'));
    await store.savePart('a', Uint8Array.of(1, 2), meta(0, 2));
    await put(root, 'jobs/a/parts/00001.bin', 'sound');
    await put(root, 'jobs/a/parts/00002.bin', 'sound');
    await put(root, 'jobs/a/parts/00002.json', JSON.stringify(meta(2, 6)));
    await put(root, 'jobs/a/parts/00003.bin', 'sound');
    await put(root, 'jobs/a/parts/00003.json', JSON.stringify(meta(3, 5)).slice(0, 20));
    await put(root, 'jobs/a/parts/00004.json', JSON.stringify(meta(4, 5)));
    await put(root, 'jobs/a/parts/00005.bin', 'sound');
    await put(root, 'jobs/a/parts/00005.json', JSON.stringify(meta(5, 5)));
    expect([...(await store.partMetas('a')).keys()]).toEqual([0, 5]);
    expect((await store.listJobs())[0]).toMatchObject({ doneParts: 2, bytes: 7 });
    expect(await (await store.partBlob('a', 5)).text()).toBe('sound');
  });

  it('leaves out a job that was not saved to the end', async () => {
    const root = fakeOpfs();
    const store = new OpfsJobStore(root, 'worker');
    await store.saveJob(job('a'));
    await put(root, 'jobs/b/job.json', JSON.stringify(job('b')).slice(0, 20));
    await put(root, 'jobs/c/cover', 'picture');
    expect((await store.listJobs()).map((summary) => summary.job.jobId)).toEqual(['a']);
  });

  it.each(['throw', 'write less'] as const)('says so when space runs out, and keeps the parts before (browsers that %s)', async (whenFull) => {
    const store = new OpfsJobStore(fakeOpfs({ quota: 2000, whenFull }), 'worker');
    await store.saveJob(job('a'));
    await store.savePart('a', new Uint8Array(100), meta(0, 100));
    await store.savePart('a', new Uint8Array(100), meta(1, 100));
    await expect(store.savePart('a', new Uint8Array(5000), meta(1, 5000))).rejects.toMatchObject({ name: 'QuotaExceededError' });
    expect([...(await store.partMetas('a')).keys()]).toEqual([0]);
    await store.savePart('a', new Uint8Array(100), meta(1, 100));
    expect([...(await store.partMetas('a')).keys()]).toEqual([0, 1]);
  });

  it('never leaves a new sound with the old meta', async () => {
    const root = fakeOpfs();
    const store = new OpfsJobStore(root, 'worker');
    await store.saveJob(job('a'));
    await store.savePart('a', Uint8Array.of(1, 1), meta(0, 2));
    const oldMeta = await openFile(root, 'jobs/a/parts/00000.json');
    await expect(store.savePart('a', Uint8Array.of(2, 2), meta(0, 2))).rejects.toThrow();
    oldMeta.close();
    expect(await bytesOf(await store.partBlob('a', 0))).toEqual([1, 1]);
  });

  it('says so when a job can’t be deleted, because it is being made', async () => {
    const root = fakeOpfs();
    const store = new OpfsJobStore(root, 'worker');
    await store.saveJob(job('a'));
    const part = await openFile(root, 'jobs/a/parts/00000.bin');
    await expect(store.deleteJob('a')).rejects.toMatchObject({ name: 'NoModificationAllowedError' });
    part.close();
    await store.deleteJob('a');
    expect(await store.listJobs()).toEqual([]);
  });

  it('reads and deletes on the page, but doesn’t write there', async () => {
    const root = fakeOpfs();
    await new OpfsJobStore(root, 'worker').saveJob(job('a'));
    const store = new OpfsJobStore(root, 'main');
    await expect(store.saveJob(job('b'))).rejects.toThrow('writes happen in the render worker');
    await expect(store.savePart('a', Uint8Array.of(1), meta(0, 1))).rejects.toThrow('writes happen in the render worker');
    expect(await store.loadJob('a')).toEqual(job('a'));
    await store.deleteJob('a');
    expect(await store.listJobs()).toEqual([]);
  });
});

describe('openJobStore', () => {
  afterEach(() => void vi.unstubAllGlobals());
  const open = (mode: 'worker' | 'main', getDirectory?: () => Promise<FileSystemDirectoryHandle>) => {
    vi.stubGlobal('navigator', getDirectory ? { storage: { getDirectory } } : {});
    return openJobStore(mode);
  };

  it('opens the browser’s private file system', async () => {
    const root = fakeOpfs();
    await (await open('worker', async () => root))!.saveJob(job('a'));
    expect(await (await open('main', async () => root))!.loadJob('a')).toEqual(job('a'));
    expect(await Array.fromAsync(root.entries(), ([name]) => name)).toEqual(['jobs']);
  });

  it('gives null where there is none, or where it can’t be used', async () => {
    expect(await open('worker')).toBeNull();
    expect(await open('main', async () => { throw new DOMException('Private window.', 'SecurityError'); })).toBeNull();
    const full = fakeOpfs({ quota: 0 });
    expect(await open('worker', async () => full)).toBeNull();
    expect(await open('main', async () => full)).not.toBeNull();
    expect(await Array.fromAsync(full.entries())).toEqual([]);
  });

  it('opens a full file system that holds saved books, so that they can be carried on once there is room', async () => {
    const full = fakeOpfs({ quota: 2000, whenFull: 'write less' });
    const filling = new OpfsJobStore(full, 'worker');
    await filling.saveJob(job('a'));
    await expect(filling.savePart('a', new Uint8Array(5000), meta(0, 5000))).rejects.toMatchObject({ name: 'QuotaExceededError' });
    const store = await open('worker', async () => full);
    expect(store).not.toBeNull();
    expect((await store!.listJobs()).map((summary) => summary.job.jobId)).toEqual(['a']);
    await expect(store!.savePart('a', Uint8Array.of(1), meta(1, 1))).rejects.toMatchObject({ name: 'QuotaExceededError' });
  });
});
