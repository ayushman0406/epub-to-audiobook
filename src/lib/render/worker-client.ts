import type { JobRecord, JobSettings } from '../plan/job';
import type { PartSpec } from '../plan/parts';
import type { VoiceId } from '../tts/voices';
import type { RenderCalls, RenderReply } from './protocol';

/** `gpuLost` means that the graphics chip is no use for this, `quota` that the browser has run out of space. */
export class RenderFailure extends Error {
  override name = 'RenderFailure';
  readonly gpuLost: boolean;
  readonly quota: boolean;

  constructor(message: string, { gpuLost = false, quota = false } = {}) {
    super(message);
    this.gpuLost = gpuLost;
    this.quota = quota;
  }
}

type Device = RenderCalls['load']['request']['device'];
type Progress = (loaded: number, total: number) => void;
type Result<Type extends keyof RenderCalls> = Promise<RenderCalls[Type]['result']>;

/**
 * The page's side of the render worker. Call `load` first. After a failure the next request gets a new worker, because
 * transformers.js never runs again once a run has failed.
 */
export class RenderWorkerClient {
  #worker?: Worker;
  #loading?: Result<'load'>;
  #device: Device = 'wasm';
  /** Whether the first worker found that the browser keeps files. Every later worker keeps the parts the same way. */
  #persistent?: boolean;
  #lastId = 0;
  readonly #waiting = new Map<number, { resolve(result: any): void; reject(error: RenderFailure): void }>();

  constructor(private readonly makeWorker: () => Worker) {}

  /** Starts a new worker, in place of the one there was. */
  load(device: Device, onProgress: Progress): Result<'load'> {
    this.terminate();
    this.#device = device;
    this.#worker = this.makeWorker();
    this.#worker.addEventListener('message', ({ data }: MessageEvent<RenderReply>) => {
      if (data.type === 'progress') onProgress(data.loaded, data.total);
      else this.#answer(data);
    });
    this.#worker.addEventListener('error', ({ message }) => this.#stop(new RenderFailure(message || "The worker didn't start.")));
    return this.#loading = this.#post('load', { device, persistent: this.#persistent }).then((result) => {
      this.#persistent ??= result.persistent;
      return result;
    });
  }

  selfTest(text: string, voice: VoiceId, speed: number) {
    return this.#ask('selftest', { text, voice, speed });
  }

  preview(text: string, voice: VoiceId, speed: number) {
    return this.#ask('preview', { text, voice, speed });
  }

  saveJob(job: JobRecord, cover?: Uint8Array) {
    return this.#ask('save-job', { job, cover });
  }

  render(jobId: string, settings: JobSettings, part: PartSpec) {
    return this.#ask('render', { jobId, settings, part });
  }

  terminate() {
    this.#stop(new RenderFailure('The worker was stopped.'));
  }

  async #ask<Type extends keyof RenderCalls>(type: Type, request: RenderCalls[Type]['request']): Result<Type> {
    await (this.#loading ?? this.load(this.#device, () => {}));
    return this.#post(type, request);
  }

  #post<Type extends keyof RenderCalls>(type: Type, request: RenderCalls[Type]['request']): Result<Type> {
    return new Promise((resolve, reject) => {
      const id = ++this.#lastId;
      this.#waiting.set(id, { resolve, reject });
      this.#worker!.postMessage({ id, type, ...request });
    });
  }

  #answer(reply: Exclude<RenderReply, { type: 'progress' }>) {
    const waiting = this.#waiting.get(reply.id);
    this.#waiting.delete(reply.id);
    if (reply.type === 'ok') return waiting?.resolve(reply.result);
    const failure = new RenderFailure(reply.message, reply);
    waiting?.reject(failure);
    if (!failure.quota) this.#stop(failure);
  }

  #stop(failure: RenderFailure) {
    this.#worker?.terminate();
    this.#worker = undefined;
    this.#loading = undefined;
    for (const { reject } of this.#waiting.values()) reject(failure);
    this.#waiting.clear();
  }
}
