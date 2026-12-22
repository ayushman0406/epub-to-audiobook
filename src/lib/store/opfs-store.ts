import type { JobRecord, PartMeta } from '../plan/job';
import { inOrder, type JobStore, newestFirst, summarize } from './job-store';

/** Only workers have this, so TypeScript's types for pages leave it out. */
type WorkerFileHandle = FileSystemFileHandle & {
  createSyncAccessHandle(): Promise<{ truncate(size: number): void; write(data: Uint8Array): number; flush(): void; close(): void }>;
};
type Folder = FileSystemDirectoryHandle;

/** The result, or undefined when the file or folder isn't there. */
async function unlessMissing<T>(result: Promise<T>): Promise<T | undefined> {
  try {
    return await result;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return undefined;
    throw error;
  }
}

const read = (folder: Folder, name: string): Promise<File | undefined> =>
  unlessMissing(folder.getFileHandle(name).then((file) => file.getFile()));

/** A file cut short when the tab closed doesn't parse, and counts as missing. */
async function readJson<T>(folder: Folder, name: string): Promise<T | undefined> {
  const text = await (await read(folder, name))?.text();
  try {
    return text && JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function write(folder: Folder, name: string, data: Uint8Array) {
  const file = await folder.getFileHandle(name, { create: true }) as WorkerFileHandle;
  const handle = await file.createSyncAccessHandle();
  try {
    handle.truncate(0);
    if (handle.write(data) < data.length) throw new DOMException('Only part of the file fitted.', 'QuotaExceededError');
    handle.flush();
  } finally {
    handle.close();
  }
}

const writeJson = (folder: Folder, name: string, value: unknown) => write(folder, name, new TextEncoder().encode(JSON.stringify(value)));

const partName = (index: number) => String(index).padStart(5, '0');

/**
 * Keeps each job in a folder of the browser's private file system: `jobs/<id>/job.json`, `cover`, and `parts/00000.bin`
 * followed by `parts/00000.json`. A part counts only when its .json is there and gives the size of its .bin.
 */
export class OpfsJobStore implements JobStore {
  constructor(private readonly root: Folder, private readonly mode: 'worker' | 'main') {}

  async saveJob(job: JobRecord, cover?: Uint8Array) {
    const folder = await this.#folderToWrite(job.jobId);
    if (cover) await write(folder, 'cover', cover);
    await writeJson(folder, 'job.json', job);
  }

  async loadJob(jobId: string) {
    const folder = await this.#folder(jobId);
    return folder && readJson<JobRecord>(folder, 'job.json');
  }

  async listJobs() {
    const jobs = await this.#jobs();
    const names = jobs ? await Array.fromAsync(jobs.entries(), ([name]) => name) : [];
    const summaries = await Promise.all(names.map(async (jobId) => {
      const job = await this.loadJob(jobId);
      return job ? [summarize(job, await this.partMetas(jobId))] : [];
    }));
    return newestFirst(summaries.flat());
  }

  async deleteJob(jobId: string) {
    const jobs = await this.#jobs();
    if (jobs) await unlessMissing(jobs.removeEntry(jobId, { recursive: true }));
  }

  async savePart(jobId: string, data: Uint8Array, meta: PartMeta) {
    const parts = await (await this.#folderToWrite(jobId)).getDirectoryHandle('parts', { create: true });
    const name = partName(meta.index);
    await unlessMissing(parts.removeEntry(`${name}.json`));
    await write(parts, `${name}.bin`, data);
    await writeJson(parts, `${name}.json`, meta);
  }

  async partMetas(jobId: string) {
    const parts = await this.#parts(jobId);
    const names = parts ? await Array.fromAsync(parts.entries(), ([name]) => name) : [];
    const metas = await Promise.all(names.filter((name) => name.endsWith('.json')).map(async (name) => {
      const meta = await readJson<PartMeta>(parts!, name);
      return meta && (await read(parts!, name.replace('.json', '.bin')))?.size === meta.bytes ? [meta] : [];
    }));
    return inOrder(metas.flat());
  }

  async partBlob(jobId: string, index: number) {
    const parts = await this.#parts(jobId);
    const blob = parts && await read(parts, `${partName(index)}.bin`);
    if (!blob) throw new Error(`Part ${index} isn't made yet.`);
    return blob;
  }

  async coverBytes(jobId: string) {
    const folder = await this.#folder(jobId);
    const cover = folder && await read(folder, 'cover');
    return cover && new Uint8Array(await cover.arrayBuffer());
  }

  #jobs(): Promise<Folder | undefined> {
    return unlessMissing(this.root.getDirectoryHandle('jobs'));
  }

  #folder(jobId: string): Promise<Folder | undefined> {
    return unlessMissing(this.root.getDirectoryHandle('jobs').then((jobs) => jobs.getDirectoryHandle(jobId)));
  }

  async #parts(jobId: string): Promise<Folder | undefined> {
    const folder = await this.#folder(jobId);
    return folder && unlessMissing(folder.getDirectoryHandle('parts'));
  }

  async #folderToWrite(jobId: string): Promise<Folder> {
    if (this.mode === 'main') throw new Error('writes happen in the render worker');
    return (await this.root.getDirectoryHandle('jobs', { create: true })).getDirectoryHandle(jobId, { create: true });
  }
}

/**
 * Opens the store, or gives null where the browser won't keep files: in private windows and in old versions. A full one
 * still opens when it holds saved books: hiding them would look like losing them, and they go on once there is room.
 */
export async function openJobStore(mode: 'worker' | 'main'): Promise<JobStore | null> {
  let root: Folder;
  try {
    root = await navigator.storage.getDirectory();
  } catch {
    return null;
  }
  const store = new OpfsJobStore(root, mode);
  if (mode === 'main') return store;
  try {
    // Some browsers open the folder and then refuse to write in it.
    const name = `test-${crypto.randomUUID()}`;
    try {
      await write(root, name, Uint8Array.of(1));
    } finally {
      await root.removeEntry(name);
    }
    return store;
  } catch (error) {
    const full = error instanceof DOMException && error.name === 'QuotaExceededError';
    return full && (await store.listJobs().catch(() => [])).length > 0 ? store : null;
  }
}
