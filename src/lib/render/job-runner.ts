import type { Throughput } from '../plan/estimate';
import type { JobRecord, PartMeta } from '../plan/job';
import type { PartSpec } from '../plan/parts';
import { RenderFailure } from './worker-client';

/** Makes and saves one part at a time. */
export interface RenderBackend {
  readonly device: 'webgpu' | 'wasm';
  /** Saves the job itself. The runner asks once this tab holds the job, so that a tab that finds it taken writes nothing. */
  saveJob(): Promise<void>;
  render(part: PartSpec): Promise<PartMeta>;
  switchToWasm(): Promise<void>;
}

/** What the runner needs from the page. `lockJob` gives null when another tab holds the job. */
export interface RunnerEnv {
  isPhone: boolean;
  isHidden(): boolean;
  /** Gives a function that stops the calls. */
  onVisibilityChange(callback: () => void): () => void;
  wakeLock?: () => Promise<{ release(): Promise<void> }>;
  /** `release` may resolve once the job is free for the next holder. */
  lockJob(jobId: string): Promise<{ release(): void | Promise<void> } | null>;
}

export type RunnerState = 'idle' | 'running' | 'pausing' | 'paused' | 'waiting-visible' | 'storage-full' | 'locked-elsewhere' | 'failed' | 'done';

export interface RunnerEvents {
  onState(state: RunnerState, message?: string): void;
  /** `totals` add up the parts made since the start, or since the switch to WASM. */
  onPartDone(meta: PartMeta, totals: Throughput): void;
}

const LOCKED_ELSEWHERE = 'This book is being made in another tab.';
const STORAGE_FULL = 'Your browser has run out of space for this book. Free some space, then press Continue.';
const NOT_READY = 'Something went wrong getting this book ready. Try again.';
const failedAt = (index: number) => `Something went wrong making part ${index + 1}. Try again.`;

interface Stop { state: 'paused' | 'waiting-visible' | 'storage-full' | 'failed' | 'done'; message?: string }
const NOTHING_YET: Throughput = { chars: 0, audioSeconds: 0, wallSeconds: 0 };

/**
 * Makes a job's missing parts in order and adds each one to `done`. A part starts once the one before it is saved, never
 * from a timer, because browsers slow timers down in background tabs. The job stays locked to this tab until it is done.
 */
export class JobRunner {
  #state: RunnerState = 'idle';
  #starting?: Promise<void>;
  #jobLock?: { release(): void };
  #wakeLock?: Promise<{ release(): Promise<void> } | undefined>;
  #stopWatching = () => {};
  #totals = NOTHING_YET;
  #stopped = false;
  #saved = false;
  #running = false;
  #acquiring = false;
  #gone?: Promise<void>;
  #markGone = () => {};

  constructor(
    private readonly job: JobRecord,
    private readonly done: Map<number, PartMeta>,
    private readonly backend: RenderBackend,
    private readonly env: RunnerEnv,
    private readonly events: RunnerEvents,
  ) {}

  get state() {
    return this.#state;
  }

  /** Resolves when it stops making parts, for whatever reason; `state` says which. */
  start(): Promise<void> {
    return (this.#starting ??= this.#start());
  }

  /** Lets the part being made finish, then stops. */
  pause() {
    if (this.#state === 'running') this.#set('pausing');
    else if (this.#state === 'waiting-visible') this.#set('paused');
  }

  /** Goes on after a pause, a failure or a full disk. */
  resume() {
    if (this.#stopped) return;
    if (this.#state === 'pausing') this.#set('running');
    else if (this.#state === 'paused' || this.#state === 'failed' || this.#state === 'storage-full') void this.#run();
  }

  /**
   * Stops for good, as when the visitor starts over: makes no more parts, and lets go of the job once the part being made
   * has ended. To end that part at once, the page stops the worker; the runner then neither makes it again nor fails.
   */
  stop(): Promise<void> {
    if (!this.#gone) {
      this.#stopped = true;
      this.#gone = new Promise((resolve) => (this.#markGone = resolve));
      if (!this.#running && !this.#acquiring) this.#letGo();
    }
    return this.#gone;
  }

  async #start() {
    if (this.#stopped) return;
    this.#acquiring = true;
    const lock = await this.env.lockJob(this.job.jobId);
    this.#acquiring = false;
    this.#jobLock = lock ?? undefined;
    if (this.#stopped) return this.#letGo();
    if (!lock) return this.#set('locked-elsewhere', LOCKED_ELSEWHERE);
    this.#stopWatching = this.env.onVisibilityChange(() => this.#visibilityChanged());
    return this.#run();
  }

  async #run() {
    this.#running = true;
    this.#set('running');
    this.#keepAwake();
    const { state, message } = (await this.#saveJob()) ?? (await this.#makeParts());
    this.#running = false;
    this.#letSleep();
    if (state === 'done' || this.#stopped) this.#letGo();
    this.#set(state, message);
  }

  /** Lets go of the job and stops watching the page. `stop()` resolves once the job is free for the next holder. */
  #letGo() {
    this.#stopWatching();
    this.#stopWatching = () => {};
    const lock = this.#jobLock;
    this.#jobLock = undefined;
    void Promise.resolve(lock?.release()).then(this.#markGone);
  }

  /** Saves the job before its first part. Gives what to stop with if it can't. */
  async #saveJob(): Promise<Stop | undefined> {
    if (this.#saved) return undefined;
    try {
      await this.backend.saveJob();
      this.#saved = true;
      return undefined;
    } catch (error) {
      if (this.#stopped) return { state: 'paused' };
      if (error instanceof RenderFailure && error.quota) return { state: 'storage-full', message: STORAGE_FULL };
      return { state: 'failed', message: NOT_READY };
    }
  }

  async #makeParts(): Promise<Stop> {
    for (;;) {
      const part = this.job.parts.find(({ index }) => !this.done.has(index));
      if (!part) return { state: 'done' };
      if (this.#state === 'pausing' || this.#stopped) return { state: 'paused' };
      // Phones stop pages they can't see, so stop between parts instead of in the middle of one.
      if (this.env.isPhone && this.env.isHidden()) return { state: 'waiting-visible' };
      const stop = await this.#make(part);
      if (stop) return stop;
    }
  }

  /** Makes a part, trying once more after a failure. Gives what to stop with if it can't. */
  async #make(part: PartSpec): Promise<Stop | undefined> {
    for (let tries = 1; ; tries++) {
      let meta: PartMeta;
      try {
        meta = await this.backend.render(part);
      } catch (error) {
        if (this.#stopped) return { state: 'paused' };
        // Trying again won't make space.
        if (error instanceof RenderFailure && error.quota) return { state: 'storage-full', message: STORAGE_FULL };
        if (tries === 2) return { state: 'failed', message: failedAt(part.index) };
        if (error instanceof RenderFailure && error.gpuLost && this.backend.device === 'webgpu') {
          try {
            await this.backend.switchToWasm();
          } catch {
            return { state: 'failed', message: failedAt(part.index) };
          }
          // Parts made on the GPU say nothing about how fast WASM is.
          this.#totals = NOTHING_YET;
        }
        continue;
      }
      this.done.set(part.index, meta);
      const { chars, audioSeconds, wallSeconds } = this.#totals;
      this.#totals = { chars: chars + meta.chars, audioSeconds: audioSeconds + meta.audioSeconds, wallSeconds: wallSeconds + meta.wallSeconds };
      this.events.onPartDone(meta, this.#totals);
      return undefined;
    }
  }

  #visibilityChanged() {
    if (this.env.isHidden()) return;
    if (this.#state === 'waiting-visible') void this.#run();
    else if (this.#state === 'running' || this.#state === 'pausing') {
      // Browsers let the wake lock go while the page is hidden.
      this.#letSleep();
      this.#keepAwake();
    }
  }

  #keepAwake() {
    this.#wakeLock = Promise.resolve().then(() => this.env.wakeLock?.()).catch(() => undefined);
  }

  #letSleep() {
    void this.#wakeLock?.then((lock) => lock?.release()).catch(() => {});
    this.#wakeLock = undefined;
  }

  #set(state: RunnerState, message?: string) {
    this.#state = state;
    this.events.onState(state, message);
  }
}
