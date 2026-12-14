import type { JobRecord, PartMeta } from '../plan/job';
import { inOrder, type JobStore, newestFirst, summarize } from './job-store';

interface Entry { job: JobRecord; cover?: Uint8Array; parts: Map<number, { meta: PartMeta; blob: Blob }> }

/** For browsers that won't keep files, such as private windows. Everything is gone when the tab closes. */
export class MemoryJobStore implements JobStore {
  #jobs = new Map<string, Entry>();

  async saveJob(job: JobRecord, cover?: Uint8Array) {
    const saved = this.#jobs.get(job.jobId);
    this.#jobs.set(job.jobId, { job, cover: cover ?? saved?.cover, parts: saved?.parts ?? new Map() });
  }

  async loadJob(jobId: string) {
    return this.#jobs.get(jobId)?.job;
  }

  async listJobs() {
    return newestFirst(await Promise.all([...this.#jobs.values()].map(async ({ job }) => summarize(job, await this.partMetas(job.jobId)))));
  }

  async deleteJob(jobId: string) {
    this.#jobs.delete(jobId);
  }

  async savePart(jobId: string, data: Uint8Array, meta: PartMeta) {
    this.#entry(jobId).parts.set(meta.index, { meta, blob: new Blob([data as Uint8Array<ArrayBuffer>]) });
  }

  async partMetas(jobId: string) {
    return inOrder([...this.#jobs.get(jobId)?.parts.values() ?? []].map((part) => part.meta));
  }

  async partBlob(jobId: string, index: number) {
    const part = this.#entry(jobId).parts.get(index);
    if (!part) throw new Error(`Part ${index} isn't made yet.`);
    return part.blob;
  }

  async coverBytes(jobId: string) {
    return this.#jobs.get(jobId)?.cover;
  }

  #entry(jobId: string): Entry {
    const entry = this.#jobs.get(jobId);
    if (!entry) throw new Error(`There is no job ${jobId}.`);
    return entry;
  }
}
