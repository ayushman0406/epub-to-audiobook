import type { Book } from '../book/types';
import type { VoiceId } from '../tts/voices';
import { type PartSpec, type PlannedChapter, planParts } from './parts';

/** Raise this when the same parts would be turned into different audio. */
export const PIPELINE_VERSION = 1;

export type AudioFormat = 'm4b' | 'mp3';
export interface JobSettings { voice: VoiceId; speed: number; format: AudioFormat }

/** Everything needed to carry on with a book after the page was closed, without the book file. */
export interface JobRecord {
  schema: 1;
  jobId: string;
  fileHash: string;
  fileName: string;
  createdAt: number;
  settings: JobSettings;
  pipelineVersion: number;
  book: { title: string; author: string; language: string; source: 'epub' | 'pdf'; coverMimeType?: 'image/jpeg' | 'image/png' };
  chapters: PlannedChapter[];
  parts: PartSpec[];
  totalWords: number;
  totalChars: number;
}

/** What is known of a part once it is made. `samples` counts those in the encoded packets. */
export interface PartMeta {
  index: number;
  bytes: number;
  samples: number;
  packetSizes: number[];
  chars: number;
  wallSeconds: number;
  audioSeconds: number;
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Saved parts are found again by this id, so it covers their text too: other chapters ticked make another job. */
export async function makeJobId(fileHash: string, { voice, speed, format }: JobSettings, parts: PartSpec[]): Promise<string> {
  const key = [fileHash, voice, speed, format, PIPELINE_VERSION, JSON.stringify(parts)].join('|');
  return (await sha256Hex(new TextEncoder().encode(key))).slice(0, 32);
}

export async function createJob(
  { book, ticked, settings, fileHash, fileName, now }: { book: Book; ticked: boolean[]; settings: JobSettings; fileHash: string; fileName: string; now: number },
): Promise<JobRecord> {
  const { parts, chapters } = planParts(book, ticked, settings.speed);
  const { title, author, language, source, cover } = book;
  return {
    schema: 1,
    jobId: await makeJobId(fileHash, settings, parts),
    fileHash, fileName, createdAt: now, settings,
    pipelineVersion: PIPELINE_VERSION,
    book: { title, author, language, source, ...(cover && { coverMimeType: cover.mimeType }) },
    chapters, parts,
    totalWords: parts.reduce((sum, part) => sum + part.words, 0),
    totalChars: parts.reduce((sum, part) => sum + part.chars, 0),
  };
}
