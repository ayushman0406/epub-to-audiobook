import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_RATE, silence } from '../../src/lib/audio/pcm';
import type { JobRecord } from '../../src/lib/plan/job';
import { DownloadFailed } from '../../src/lib/render/errors';
import type { Voice } from '../../src/lib/render/render-part';
import { createRenderService } from '../../src/lib/render/render-service';
import { type RenderFailure, RenderWorkerClient } from '../../src/lib/render/worker-client';
import type { JobStore } from '../../src/lib/store/job-store';
import { MemoryJobStore } from '../../src/lib/store/memory-store';
import { fakeAacEncoder } from '../helpers/fake-encoder';
import { fakeSound, fakeVoice } from '../helpers/fake-voice';
import { FakeWorker } from '../helpers/fake-worker';

const settings = { voice: 'af_heart', speed: 0.9, format: 'm4b' } as const;
const part = { index: 3, chapter: 0, blocks: [{ text: 'The sea was calm.', pauseAfter: 0.55 }], words: 4, chars: 17 };
const job = { jobId: 'job1', createdAt: 1 } as JobRecord;

afterEach(() => {
  vi.restoreAllMocks();
});

/** A client and the service talking as a page and its worker do, with a fake model. */
function setUp({ voice = fakeVoice(), store = new MemoryJobStore() as JobStore | null, openStore = async () => store, loadVoice = async (): Promise<Voice> => voice, createEncoder = async () => fakeAacEncoder() } = {}) {
  const service = { loadVoice: vi.fn(loadVoice), openStore, createEncoder: vi.fn(createEncoder) };
  const client = new RenderWorkerClient(() => new FakeWorker((post) => createRenderService(service, post)) as unknown as Worker);
  return { client, store, service, voice: voice as ReturnType<typeof fakeVoice> };
}
const failureOf = (promise: Promise<unknown>): Promise<RenderFailure> => promise.then(() => expect.unreachable(), (error) => error);
const brokenVoice = (error: Error) => ({ ...fakeVoice(), synthesize: () => Promise.reject(error) });

describe('the render worker', () => {
  it('loads the voice and says whether the parts will be kept', async () => {
    const { client, service } = setUp();
    expect(await client.load('webgpu', () => {})).toEqual({ persistent: true });
    expect(service.loadVoice).toHaveBeenCalledWith('webgpu', expect.any(Function));
    expect(await setUp({ store: null }).client.load('wasm', () => {})).toEqual({ persistent: false });
  });

  it('times a text after a short warm-up', async () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    // The first text takes a minute, the second 2 seconds.
    const voice = fakeVoice(() => { now += voice.calls.length === 0 ? 60_000 : 2000; });
    const { client } = setUp({ voice });
    await client.load('wasm', () => {});
    expect(await client.selfTest('The sea was calm.', 'bf_emma', 1.1)).toEqual({ ok: true, wallSeconds: 2, audioSeconds: fakeSound('The sea was calm.').length / SAMPLE_RATE, chars: 17 });
    expect(voice.calls).toEqual([['Hello.', { voice: 'bf_emma', speed: 1.1 }], ['The sea was calm.', { voice: 'bf_emma', speed: 1.1 }]]);
  });

  it('finds out that the voice is silent', async () => {
    const { client } = setUp({ voice: { ...fakeVoice(), synthesize: async () => silence(1) } });
    await client.load('webgpu', () => {});
    expect((await client.selfTest('The sea was calm.', 'af_heart', 1)).ok).toBe(false);
  });

  it('says a text for the page to play, without copying the sound', async () => {
    const sound = fakeSound('Hello.');
    const expected = sound.slice();
    const { client } = setUp({ voice: { ...fakeVoice(), synthesize: async () => sound } });
    await client.load('wasm', () => {});
    expect(await client.preview('Hello.', 'af_heart', 0.9)).toEqual(expected);
    expect(sound).toHaveLength(0);
  });

  it('makes a part and keeps it', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 500));
    const { client, store, voice } = setUp();
    await client.load('wasm', () => {});
    await client.saveJob(job, Uint8Array.of(1, 2));
    const { meta, data } = await client.render('job1', settings, part);
    expect(voice.calls).toEqual([['The sea was calm.', { voice: 'af_heart', speed: 0.9 }]]);
    const blob = await store!.partBlob('job1', 3);
    expect(meta).toEqual({
      index: 3, bytes: blob.size, samples: meta.packetSizes.length * 1024, packetSizes: expect.any(Array), chars: 17, wallSeconds: 0.5, audioSeconds: expect.any(Number),
    });
    expect(meta.packetSizes.reduce((sum, size) => sum + size, 0)).toBe(blob.size);
    expect(Math.ceil(meta.audioSeconds * SAMPLE_RATE / 1024) + 2).toBe(meta.packetSizes.length);
    expect(await store!.partMetas('job1')).toEqual(new Map([[3, meta]]));
    expect(await store!.coverBytes('job1')).toEqual(Uint8Array.of(1, 2));
    expect(data).toBeUndefined();
  });

  it("hands parts to the page when the browser won't keep files", async () => {
    const { client } = setUp({ store: null });
    await client.load('wasm', () => {});
    await client.saveJob(job);
    const { meta, data } = await client.render('job1', settings, part);
    expect(data).toHaveLength(meta.bytes);
    expect(data!.slice(0, 21)).toEqual(Uint8Array.from([...Array(20).fill(0), 1]));
  });

  it('keeps the parts where the first worker said, in every new worker', async () => {
    // The browser's files fail the first worker and work for the next.
    const store = new MemoryJobStore();
    const stores = [null, store];
    const { client } = setUp({ openStore: async () => stores.shift() ?? null });
    expect(await client.load('webgpu', () => {})).toEqual({ persistent: false });
    expect(await client.load('wasm', () => {})).toEqual({ persistent: false });
    await client.saveJob(job);
    const { meta, data } = await client.render('job1', settings, part);
    expect(data).toHaveLength(meta.bytes);
    expect(await store.listJobs()).toEqual([]);
  });

  it("fails when a new worker can't keep the parts the first one kept", async () => {
    const stores = [new MemoryJobStore(), null];
    const { client } = setUp({ openStore: async () => stores.shift() ?? null });
    expect(await client.load('webgpu', () => {})).toEqual({ persistent: true });
    expect(await failureOf(client.load('wasm', () => {}))).toMatchObject({ message: 'The browser stopped keeping files.' });
  });

  it('opens each encoder once, before a part is made', async () => {
    const { client, service, voice } = setUp();
    service.createEncoder.mockRejectedValueOnce(new Error('No encoder.'));
    await client.load('wasm', () => {});
    await client.saveJob(job);
    await failureOf(client.render('job1', settings, part));
    expect(voice.calls).toEqual([]);
    await client.render('job1', settings, part);
    await client.render('job1', settings, part);
    await client.render('job1', { ...settings, format: 'mp3' }, part);
    expect(service.createEncoder.mock.calls).toEqual([['m4b'], ['m4b'], ['mp3']]);
  });

  describe('when something goes wrong', () => {
    it('blames the GPU for a failure on WebGPU', async () => {
      const { client } = setUp({ voice: brokenVoice(new Error('Device lost.')) });
      await client.load('webgpu', () => {});
      expect(await failureOf(client.render('job1', settings, part))).toMatchObject({ message: 'Device lost.', gpuLost: true, quota: false });
      await client.load('wasm', () => {});
      expect(await failureOf(client.render('job1', settings, part))).toMatchObject({ message: 'Device lost.', gpuLost: false, quota: false });
    });

    it("blames the GPU when the model doesn't start there", async () => {
      const { client } = setUp({ loadVoice: () => Promise.reject(new Error('No available backend.')) });
      expect(await failureOf(client.load('webgpu', () => {}))).toMatchObject({ gpuLost: true });
    });

    it("doesn't blame the GPU for a download that failed", async () => {
      const { client } = setUp({ loadVoice: () => Promise.reject(new DownloadFailed('Offline.')) });
      expect(await failureOf(client.load('webgpu', () => {}))).toMatchObject({ message: 'Offline.', gpuLost: false });
    });

    it('says when the storage is full, on WebGPU too', async () => {
      const store = new MemoryJobStore();
      store.savePart = () => Promise.reject(new DOMException('No space.', 'QuotaExceededError'));
      const { client } = setUp({ store });
      await client.load('webgpu', () => {});
      await client.saveJob(job);
      expect(await failureOf(client.render('job1', settings, part))).toMatchObject({ message: 'No space.', gpuLost: false, quota: true });
    });
  });
});
