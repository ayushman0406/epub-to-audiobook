import type { JobRecord, PartMeta } from '../plan/job';

export interface JobSummary { job: JobRecord; doneParts: number; bytes: number }

/** Keeps jobs and the parts made so far, so that a book can go on after the tab was closed. */
export interface JobStore {
  /** Saving a job again keeps its parts. */
  saveJob(job: JobRecord, cover?: Uint8Array): Promise<void>;
  loadJob(jobId: string): Promise<JobRecord | undefined>;
  /** The newest first. */
  listJobs(): Promise<JobSummary[]>;
  deleteJob(jobId: string): Promise<void>;
  savePart(jobId: string, data: Uint8Array, meta: PartMeta): Promise<void>;
  /** The parts that were saved to the end, in order. */
  partMetas(jobId: string): Promise<Map<number, PartMeta>>;
  partBlob(jobId: string, index: number): Promise<Blob>;
  coverBytes(jobId: string): Promise<Uint8Array | undefined>;
}

export const summarize = (job: JobRecord, parts: Map<number, PartMeta>): JobSummary =>
  ({ job, doneParts: parts.size, bytes: [...parts.values()].reduce((sum, part) => sum + part.bytes, 0) });
export const newestFirst = (jobs: JobSummary[]) => jobs.sort((a, b) => b.job.createdAt - a.job.createdAt);
export const inOrder = (parts: PartMeta[]) => new Map(parts.sort((a, b) => a.index - b.index).map((part) => [part.index, part]));
