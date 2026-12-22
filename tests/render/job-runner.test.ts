import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Throughput } from '../../src/lib/plan/estimate';
import { type JobRecord, type PartMeta, PIPELINE_VERSION } from '../../src/lib/plan/job';
import type { PartSpec } from '../../src/lib/plan/parts';
import { JobRunner, type RenderBackend, type RunnerEnv, type RunnerEvents, type RunnerState } from '../../src/lib/render/job-runner';
import { RenderFailure } from '../../src/lib/render/worker-client';

afterEach(() => {
  vi.useRealTimers();
});

function jobOf(partCount: number): JobRecord {
  const parts: PartSpec[] = Array.from({ length: partCount }, (_, index) =>
    ({ index, chapter: 0, blocks: [{ text: `Part ${index + 1}.`, pauseAfter: 0.55 }], words: 2, chars: 100 * (index + 1) }));
  return {
    schema: 1, jobId: 'job-1', fileHash: 'hash', fileName: 'book.epub', createdAt: 0,
    settings: { voice: 'af_heart', speed: 0.9, format: 'm4b' }, pipelineVersion: PIPELINE_VERSION,
    book: { title: 'A Book', author: 'Someone', language: 'en', source: 'epub' },
    chapters: [{ title: 'One', firstPart: 0, partCount }], parts,
    totalWords: 2 * partCount, totalChars: parts.reduce((sum, part) => sum + part.chars, 0),
  };
}

/** Ten seconds of audio for any part, made in 2 s on the GPU and 20 s on WASM. */
class FakeBackend implements RenderBackend {
  device: 'webgpu' | 'wasm' = 'webgpu';
  readonly rendered: number[] = [];
  /** Saves and parts, in the order they were asked for. */
  readonly log: string[] = [];
  /** Thrown, one per try, when the job is saved. */
  saveFails: Error[] = [];
  onSave = () => {};
  switches = 0;
  #making = 0;
  mostAtOnce = 0;
  /** Runs as each part starts. What it throws, the part throws. */
  onRender: (index: number) => void = () => {};
  /** How long a part takes. A real one takes seconds, so the page gets to run other tasks meanwhile. */
  takes = () => Promise.resolve();

  async saveJob() {
    this.log.push('save');
    this.onSave();
    const failure = this.saveFails.shift();
    if (failure) throw failure;
  }

  async render(part: PartSpec): Promise<PartMeta> {
    this.rendered.push(part.index);
    this.log.push(`part ${part.index}`);
    this.mostAtOnce = Math.max(this.mostAtOnce, ++this.#making);
    try {
      this.onRender(part.index);
      await Promise.resolve();
      await this.takes();
      return { index: part.index, bytes: 1_000, samples: 240_000, packetSizes: [1_000], chars: part.chars, wallSeconds: this.device === 'webgpu' ? 2 : 20, audioSeconds: 10 };
    } finally {
      this.#making--;
    }
  }

  async switchToWasm() {
    this.switches++;
    this.device = 'wasm';
  }
}

/** Throws these, one per try, for the parts given. */
function failing(byPart: Record<number, Error[]>) {
  return (index: number) => {
    const failure = byPart[index]?.shift();
    if (failure) throw failure;
  };
}

class FakeEnv implements RunnerEnv {
  isPhone = false;
  lockFree = true;
  readonly wakeLocks: { released: boolean }[] = [];
  readonly jobLocks: { jobId: string; released: boolean }[] = [];
  #hidden = false;
  readonly #listeners = new Set<() => void>();

  isHidden() {
    return this.#hidden;
  }

  get watching() {
    return this.#listeners.size;
  }

  onVisibilityChange(callback: () => void) {
    this.#listeners.add(callback);
    return () => this.#listeners.delete(callback);
  }

  setHidden(hidden: boolean) {
    this.#hidden = hidden;
    for (const callback of this.#listeners) callback();
  }

  wakeLock = async () => {
    const lock = { released: false, release: async () => void (lock.released = true) };
    this.wakeLocks.push(lock);
    return lock;
  };

  async lockJob(jobId: string): Promise<{ jobId: string; released: boolean; release(): void | Promise<void> } | null> {
    if (!this.lockFree) return null;
    const lock = { jobId, released: false, release: () => void (lock.released = true) };
    this.jobLocks.push(lock);
    return lock;
  }
}

function setup({ partCount = 5, done = [] as number[] } = {}) {
  const job = jobOf(partCount);
  const backend = new FakeBackend();
  const env = new FakeEnv();
  const madeBefore = new Map(done.map((index) => [index, { index, bytes: 1, samples: 1, packetSizes: [1], chars: 1, wallSeconds: 1, audioSeconds: 1 }]));
  const states: [RunnerState, string?][] = [];
  const totals: Throughput[] = [];
  const waiting: { state: RunnerState; resolve(): void }[] = [];
  const events: RunnerEvents = {
    onState(state, message) {
      states.push(message === undefined ? [state] : [state, message]);
      for (const wait of waiting.filter((wait) => wait.state === state)) wait.resolve();
    },
    onPartDone(_, total) {
      totals.push(total);
    },
  };
  const until = (state: RunnerState) => new Promise<void>((resolve) => waiting.push({ state, resolve }));
  const runner = new JobRunner(job, madeBefore, backend, env, events);
  return { job, done: madeBefore, backend, env, runner, states, totals, until };
}

const gpuLost = () => new RenderFailure('The GPU was lost.', { gpuLost: true });
const fullDisk = () => new RenderFailure('The quota has been exceeded.', { quota: true });
const FULL = 'Your browser has run out of space for this book. Free some space, then press Continue.';

describe('JobRunner', () => {
  it('makes the missing parts in order, one at a time, and ends done', async () => {
    const { runner, backend, done, env, states } = setup({ done: [0, 2] });
    await runner.start();
    expect(backend.rendered).toEqual([1, 3, 4]);
    expect(backend.mostAtOnce).toBe(1);
    expect([...done.keys()].sort()).toEqual([0, 1, 2, 3, 4]);
    expect(runner.state).toBe('done');
    expect(states).toEqual([['running'], ['done']]);
    expect(env.watching).toBe(0);
  });

  it('starts each part as soon as the last one is saved, without timers, which background tabs slow down', async () => {
    vi.useFakeTimers();
    const { runner, backend } = setup();
    await runner.start();
    expect(backend.rendered).toEqual([0, 1, 2, 3, 4]);
  });

  it('lets the part being made finish when paused, then stops', async () => {
    const { runner, backend, done, states } = setup();
    backend.onRender = (index) => index === 1 && runner.pause();
    await runner.start();
    expect(backend.rendered).toEqual([0, 1]);
    expect(done.has(1)).toBe(true);
    expect(runner.state).toBe('paused');
    expect(states).toEqual([['running'], ['pausing'], ['paused']]);
  });

  it('carries on at the next part after resume', async () => {
    const { runner, backend, until } = setup();
    backend.onRender = (index) => index === 1 && runner.pause();
    await runner.start();
    backend.onRender = () => {};
    runner.resume();
    await until('done');
    expect(backend.rendered).toEqual([0, 1, 2, 3, 4]);
  });

  it('carries on without stopping when told to resume before the part being made is finished', async () => {
    const { runner, backend, states } = setup();
    backend.onRender = (index) => {
      if (index === 1) {
        runner.pause();
        runner.resume();
      }
    };
    await runner.start();
    expect(backend.rendered).toEqual([0, 1, 2, 3, 4]);
    expect(states).toEqual([['running'], ['pausing'], ['running'], ['done']]);
  });

  it('switches to WASM once when the GPU is lost, and makes the part again', async () => {
    const { runner, backend } = setup();
    backend.onRender = failing({ 1: [gpuLost()] });
    await runner.start();
    expect(backend.switches).toBe(1);
    expect(backend.rendered).toEqual([0, 1, 1, 2, 3, 4]);
    expect(runner.state).toBe('done');
  });

  it.each<[string, () => Error, 'webgpu' | 'wasm']>([
    ['another failure on the GPU', () => new RenderFailure('Something broke.'), 'webgpu'],
    ['an error that is no RenderFailure', () => new TypeError('x is undefined'), 'webgpu'],
    ['a lost GPU while on WASM already', gpuLost, 'wasm'],
  ])('tries a part once more after %s, on the same device', async (_, failure, device) => {
    const { runner, backend } = setup();
    backend.device = device;
    backend.onRender = failing({ 1: [failure()] });
    await runner.start();
    expect(backend.switches).toBe(0);
    expect(backend.rendered).toEqual([0, 1, 1, 2, 3, 4]);
    expect(runner.state).toBe('done');
  });

  it('fails with a message when the same part fails twice', async () => {
    const { runner, backend, states } = setup();
    backend.onRender = failing({ 2: [gpuLost(), new RenderFailure('Something broke.')] });
    await runner.start();
    expect(backend.rendered).toEqual([0, 1, 2, 2]);
    expect(runner.state).toBe('failed');
    expect(states.at(-1)).toEqual(['failed', 'Something went wrong making part 3. Try again.']);
  });

  it('fails with that message when the switch to WASM fails', async () => {
    const { runner, backend, states } = setup();
    backend.onRender = failing({ 2: [gpuLost()] });
    backend.switchToWasm = async () => {
      throw new RenderFailure("The voice didn't download.");
    };
    await runner.start();
    expect(backend.rendered).toEqual([0, 1, 2]);
    expect(states.at(-1)).toEqual(['failed', 'Something went wrong making part 3. Try again.']);
  });

  it('tries the failed part again when told to', async () => {
    const { runner, backend, until } = setup();
    backend.onRender = failing({ 2: [new RenderFailure('One.'), new RenderFailure('Two.')] });
    await runner.start();
    runner.resume();
    await until('done');
    expect(backend.rendered).toEqual([0, 1, 2, 2, 2, 3, 4]);
  });

  it('stops when storage is full, keeping the parts saved before, and goes on when told to', async () => {
    const { runner, backend, done, states, until } = setup();
    backend.onRender = failing({ 2: [fullDisk()] });
    await runner.start();
    expect(backend.rendered).toEqual([0, 1, 2]);
    expect([...done.keys()]).toEqual([0, 1]);
    expect(runner.state).toBe('storage-full');
    expect(states.at(-1)).toEqual(['storage-full', FULL]);
    runner.resume();
    await until('done');
    expect(backend.rendered).toEqual([0, 1, 2, 2, 3, 4]);
  });

  it("makes nothing when another tab holds the book", async () => {
    const { runner, backend, env, states } = setup();
    env.lockFree = false;
    await runner.start();
    expect(runner.state).toBe('locked-elsewhere');
    expect(states).toEqual([['locked-elsewhere', 'This book is being made in another tab.']]);
    expect(backend.log).toEqual([]);
    expect(env.wakeLocks).toEqual([]);
  });

  it('saves the job once it holds the book, before the first part, and only once', async () => {
    const { runner, backend, env, until } = setup({ partCount: 2 });
    const locksHeld: number[] = [];
    backend.onSave = () => locksHeld.push(env.jobLocks.length);
    backend.onRender = (index) => index === 0 && runner.pause();
    await runner.start();
    backend.onRender = () => {};
    runner.resume();
    await until('done');
    expect(backend.log).toEqual(['save', 'part 0', 'part 1']);
    expect(locksHeld).toEqual([1]);
  });

  it('stops when there is no room to save the job, and saves it when told to go on', async () => {
    const { runner, backend, states, until } = setup({ partCount: 1 });
    backend.saveFails = [fullDisk()];
    await runner.start();
    expect(states).toEqual([['running'], ['storage-full', FULL]]);
    runner.resume();
    await until('done');
    expect(backend.log).toEqual(['save', 'save', 'part 0']);
  });

  it("fails with a message when the job can't be saved, and tries again when told to", async () => {
    const { runner, backend, states, until } = setup({ partCount: 1 });
    backend.saveFails = [new RenderFailure('It broke.', { gpuLost: true })];
    await runner.start();
    expect(states.at(-1)).toEqual(['failed', 'Something went wrong getting this book ready. Try again.']);
    expect(backend.switches).toBe(0);
    runner.resume();
    await until('done');
    expect(backend.log).toEqual(['save', 'save', 'part 0']);
  });

  it('holds the book from the start until it is done, pauses included', async () => {
    const { runner, backend, env, until } = setup();
    backend.onRender = (index) => index === 1 && runner.pause();
    await runner.start();
    expect(env.jobLocks).toEqual([{ jobId: 'job-1', released: false, release: expect.any(Function) }]);
    backend.onRender = () => {};
    runner.resume();
    await until('done');
    expect(env.jobLocks.map((lock) => lock.released)).toEqual([true]);
  });

  it('on a phone, stops after the current part while the page is hidden, and goes on when it is seen again', async () => {
    const { runner, backend, env, states, until } = setup();
    env.isPhone = true;
    backend.onRender = (index) => index === 1 && env.setHidden(true);
    await runner.start();
    expect(backend.rendered).toEqual([0, 1]);
    expect(runner.state).toBe('waiting-visible');
    backend.onRender = () => {};
    env.setHidden(false);
    await until('done');
    expect(backend.rendered).toEqual([0, 1, 2, 3, 4]);
    expect(states).toEqual([['running'], ['waiting-visible'], ['running'], ['done']]);
  });

  it('stays paused when paused while waiting to be seen', async () => {
    const { runner, backend, env } = setup();
    env.isPhone = true;
    backend.onRender = (index) => index === 1 && env.setHidden(true);
    await runner.start();
    runner.pause();
    env.setHidden(false);
    await Promise.resolve();
    expect(runner.state).toBe('paused');
    expect(backend.rendered).toEqual([0, 1]);
  });

  it('on a desktop, keeps going in a hidden tab', async () => {
    const { runner, backend, env, states } = setup();
    backend.onRender = (index) => index === 1 && env.setHidden(true);
    await runner.start();
    expect(backend.rendered).toEqual([0, 1, 2, 3, 4]);
    expect(states).toEqual([['running'], ['done']]);
  });

  it('keeps the screen awake while it runs, and lets it sleep when paused, failed or done', async () => {
    const { runner, backend, env, until } = setup();
    backend.onRender = (index) => index === 1 && runner.pause();
    await runner.start();
    expect(env.wakeLocks.map((lock) => lock.released)).toEqual([true]);

    backend.onRender = failing({ 2: [gpuLost(), gpuLost()] });
    runner.resume();
    await until('failed');
    expect(env.wakeLocks.map((lock) => lock.released)).toEqual([true, true]);

    runner.resume();
    await until('done');
    expect(env.wakeLocks.map((lock) => lock.released)).toEqual([true, true, true]);
  });

  it('asks for the wake lock again when the page is seen again, since the browser let it go', async () => {
    const { runner, backend, env } = setup();
    backend.onRender = (index) => {
      if (index === 1) env.setHidden(true);
      if (index === 3) env.setHidden(false);
    };
    await runner.start();
    expect(env.wakeLocks).toHaveLength(2);
    expect(env.wakeLocks.every((lock) => lock.released)).toBe(true);
  });

  it('runs without a wake lock where the browser has none, or refuses one', async () => {
    const { runner, backend, env } = setup();
    backend.takes = () => new Promise((resolve) => setTimeout(resolve, 1));
    env.wakeLock = async () => {
      throw new DOMException('Not now.', 'NotAllowedError');
    };
    await runner.start();
    expect(runner.state).toBe('done');
    const again = setup();
    delete (again.env as Partial<FakeEnv>).wakeLock;
    await again.runner.start();
    expect(again.runner.state).toBe('done');
  });

  it('reports the running totals of the parts it made', async () => {
    const { runner, totals } = setup({ partCount: 3, done: [0] });
    await runner.start();
    expect(totals).toEqual([
      { chars: 200, audioSeconds: 10, wallSeconds: 2 },
      { chars: 500, audioSeconds: 20, wallSeconds: 4 },
    ]);
  });

  it('counts only the parts made on WASM once it has switched, so that the time left is right', async () => {
    const { runner, backend, totals } = setup({ partCount: 4 });
    backend.onRender = failing({ 2: [gpuLost()] });
    await runner.start();
    expect(totals).toEqual([
      { chars: 100, audioSeconds: 10, wallSeconds: 2 },
      { chars: 300, audioSeconds: 20, wallSeconds: 4 },
      { chars: 300, audioSeconds: 10, wallSeconds: 20 },
      { chars: 700, audioSeconds: 20, wallSeconds: 40 },
    ]);
  });

  it("doesn't take a mistake in the page's handler for a failed part, and make the part again", async () => {
    const backend = new FakeBackend();
    const runner = new JobRunner(jobOf(3), new Map(), backend, new FakeEnv(), {
      onState() {},
      onPartDone() {
        throw new TypeError('progress is undefined');
      },
    });
    await expect(runner.start()).rejects.toThrow('progress is undefined');
    expect(backend.rendered).toEqual([0]);
  });

  it('starts only once', async () => {
    const { runner, backend, env } = setup();
    await Promise.all([runner.start(), runner.start()]);
    expect(env.jobLocks).toHaveLength(1);
    expect(backend.rendered).toEqual([0, 1, 2, 3, 4]);
    expect(runner.state).toBe('done');
  });
});

describe('JobRunner.stop', () => {
  it('makes no more parts once the part being made is saved, and lets go of the book, the screen and the page', async () => {
    const { runner, backend, env, done } = setup();
    let heldWhileMaking: boolean[] = [];
    backend.onRender = (index) => {
      if (index !== 1) return;
      runner.stop();
      heldWhileMaking = env.jobLocks.map((lock) => !lock.released);
    };
    await runner.start();
    expect(heldWhileMaking).toEqual([true]);
    expect(backend.rendered).toEqual([0, 1]);
    expect([...done.keys()]).toEqual([0, 1]);
    expect(env.jobLocks.map((lock) => lock.released)).toEqual([true]);
    expect(env.wakeLocks.map((lock) => lock.released)).toEqual([true]);
    expect(env.watching).toBe(0);
  });

  it("doesn't make the part again or call it a failure when the page stops the worker under it", async () => {
    const { runner, backend, env, done, states } = setup();
    backend.onRender = (index) => {
      if (index !== 1) return;
      runner.stop();
      throw new RenderFailure('The worker was stopped.');
    };
    await runner.start();
    expect(backend.rendered).toEqual([0, 1]);
    expect([...done.keys()]).toEqual([0]);
    expect(states.map(([state]) => state)).not.toContain('failed');
    expect(env.jobLocks.map((lock) => lock.released)).toEqual([true]);
  });

  it('lets go of a paused book at once, and stays stopped', async () => {
    const { runner, backend, env, states } = setup();
    backend.onRender = (index) => index === 1 && runner.pause();
    await runner.start();
    expect(env.jobLocks.map((lock) => lock.released)).toEqual([false]);
    runner.stop();
    expect(env.jobLocks.map((lock) => lock.released)).toEqual([true]);
    expect(env.watching).toBe(0);
    const statesBefore = states.length;
    runner.resume();
    await new Promise((resolve) => setTimeout(resolve));
    expect(backend.rendered).toEqual([0, 1]);
    expect(states.slice(statesBefore)).toEqual([]);
    expect(env.wakeLocks).toHaveLength(1);
  });

  it('lets go of the book when stopped while waiting for it, and makes nothing', async () => {
    const { job, backend, env } = setup();
    let grant!: () => void;
    env.lockJob = (jobId) => new Promise((resolve) => {
      grant = () => {
        const lock = { jobId, released: false, release: () => void (lock.released = true) };
        env.jobLocks.push(lock);
        resolve(lock);
      };
    });
    const states: RunnerState[] = [];
    const runner = new JobRunner(job, new Map(), backend, env, { onState: (state) => states.push(state), onPartDone() {} });
    const started = runner.start();
    let stopped = false;
    const stopping = runner.stop().then(() => (stopped = true));
    await new Promise((resolve) => setTimeout(resolve));
    expect(stopped).toBe(false);
    grant();
    await started;
    await stopping;
    expect(states).toEqual([]);
    expect(env.wakeLocks).toEqual([]);
    expect(backend.rendered).toEqual([]);
    expect(env.jobLocks.map((lock) => lock.released)).toEqual([true]);
    expect(env.watching).toBe(0);
  });

  it('resolves once the book is free for the next holder', async () => {
    const { runner, backend, env } = setup();
    let free!: () => void;
    const freed = new Promise<void>((resolve) => (free = resolve));
    const lockJob = env.lockJob.bind(env);
    env.lockJob = async (jobId) => {
      const lock = await lockJob(jobId);
      return lock && { ...lock, release: () => (lock.release(), freed) };
    };
    backend.onRender = (index) => index === 1 && runner.pause();
    await runner.start();
    let stopped = false;
    const stopping = runner.stop().then(() => (stopped = true));
    await new Promise((resolve) => setTimeout(resolve));
    expect(stopped).toBe(false);
    free();
    await stopping;
    expect(stopped).toBe(true);
  });

  it('never starts once stopped', async () => {
    const { runner, backend, env } = setup();
    runner.stop();
    await runner.start();
    expect(backend.rendered).toEqual([]);
    expect(env.jobLocks).toEqual([]);
  });
});
