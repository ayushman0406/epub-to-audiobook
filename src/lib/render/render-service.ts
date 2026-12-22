import type { PartEncoder } from '../audio/encode';
import { SAMPLE_RATE } from '../audio/pcm';
import type { AudioFormat } from '../plan/job';
import { countPhonemeTokens } from '../speech/tokens';
import type { JobStore } from '../store/job-store';
import { isSilentOrBroken } from '../tts/device';
import { DownloadFailed } from './errors';
import type { RenderCalls, RenderReply, RenderRequest } from './protocol';
import { renderPart, type Voice } from './render-part';

interface Parts {
  loadVoice(device: 'webgpu' | 'wasm', onProgress: (loaded: number, total: number) => void): Promise<Voice>;
  /** Null when the browser won't keep files. The page then gets the parts and keeps them itself. */
  openStore(): Promise<JobStore | null>;
  createEncoder(format: AudioFormat): Promise<PartEncoder>;
}

type Handlers = { [Type in keyof RenderCalls]: (request: RenderCalls[Type]['request']) => Promise<RenderCalls[Type]['result']> };

const secondsSince = (start: number) => (performance.now() - start) / 1000;

/** The worker's side of the conversation: gives back a function that does what the page asks, and answers with `post`. */
export function createRenderService({ loadVoice, openStore, createEncoder }: Parts, post: (reply: RenderReply, transfer?: Transferable[]) => void) {
  let device: 'webgpu' | 'wasm';
  let voice: Voice;
  let store: JobStore | null;
  const encoders: Partial<Record<AudioFormat, PartEncoder>> = {};

  const handlers: Handlers = {
    async load(request) {
      device = request.device;
      [voice, store] = await Promise.all([
        loadVoice(device, (loaded, total) => post({ type: 'progress', loaded, total })),
        request.persistent === false ? null : openStore(),
      ]);
      // The page keeps the parts where the first worker said. It can't take them from this one instead.
      if (request.persistent && !store) throw new Error('The browser stopped keeping files.');
      return { persistent: store !== null };
    },

    async selftest({ text, ...options }) {
      // The first text takes far longer than the next ones, because a graphics chip gets its programs ready.
      await voice.synthesize('Hello.', options);
      const start = performance.now();
      const pcm = await voice.synthesize(text, options);
      return { ok: !isSilentOrBroken(pcm), wallSeconds: secondsSince(start), audioSeconds: pcm.length / SAMPLE_RATE, chars: text.length };
    },

    preview: ({ text, ...options }) => voice.synthesize(text, options),

    async 'save-job'({ job, cover }) {
      await store?.saveJob(job, cover);
    },

    async render({ jobId, settings: { voice: voiceId, speed, format }, part }) {
      const encoder = encoders[format] ??= await createEncoder(format);
      const start = performance.now();
      const { pcm, chars } = await renderPart(part, voice, { voice: voiceId, speed, countTokens: countPhonemeTokens });
      const { data, packetSizes, samples } = await encoder.encode(pcm);
      const meta = { index: part.index, bytes: data.length, samples, packetSizes, chars, wallSeconds: secondsSince(start), audioSeconds: pcm.length / SAMPLE_RATE };
      if (!store) return { meta, data };
      await store.savePart(jobId, data, meta);
      return { meta };
    },
  };

  return async ({ id, type, ...request }: RenderRequest): Promise<void> => {
    try {
      const result = await (handlers[type] as (request: unknown) => Promise<RenderCalls[typeof type]['result']>)(request);
      const bytes = result instanceof Float32Array ? result : result && 'data' in result ? result.data : undefined;
      post({ id, type: 'ok', result }, bytes && [bytes.buffer]);
    } catch (error) {
      const { name, message } = error as Error;
      const quota = name === 'QuotaExceededError';
      post({ id, type: 'error', message, gpuLost: device === 'webgpu' && !quota && !(error instanceof DownloadFailed), quota });
    }
  };
}
