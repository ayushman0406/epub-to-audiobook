import type { JobRecord, JobSettings, PartMeta } from '../plan/job';
import type { PartSpec } from '../plan/parts';
import type { VoiceId } from '../tts/voices';

interface Speech { text: string; voice: VoiceId; speed: number }

/** What the page can ask of the render worker, and what it gets. */
export interface RenderCalls {
  /** `persistent` is what the page's first worker found. A later worker keeps the parts the same way, or fails. */
  load: { request: { device: 'webgpu' | 'wasm'; persistent?: boolean }; result: { persistent: boolean } };
  selftest: { request: Speech; result: { ok: boolean; wallSeconds: number; audioSeconds: number; chars: number } };
  preview: { request: Speech; result: Float32Array };
  'save-job': { request: { job: JobRecord; cover?: Uint8Array }; result: void };
  /** `data` only comes when the browser won't keep files. */
  render: { request: { jobId: string; settings: JobSettings; part: PartSpec }; result: { meta: PartMeta; data?: Uint8Array } };
}

export type RenderRequest = { [Type in keyof RenderCalls]: { id: number; type: Type } & RenderCalls[Type]['request'] }[keyof RenderCalls];

export type RenderReply =
  | { id: number; type: 'ok'; result: RenderCalls[keyof RenderCalls]['result'] }
  | { id: number; type: 'error'; message: string; gpuLost: boolean; quota: boolean }
  | { type: 'progress'; loaded: number; total: number };
