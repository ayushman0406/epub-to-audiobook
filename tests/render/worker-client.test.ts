import { describe, expect, it, vi } from 'vitest';
import type { RenderReply, RenderRequest } from '../../src/lib/render/protocol';
import { RenderFailure, RenderWorkerClient } from '../../src/lib/render/worker-client';
import { FakeWorker } from '../helpers/fake-worker';

type Answer = (request: RenderRequest, post: (reply: RenderReply) => void) => void;

/** A client with workers that load at once and leave every other request to `answer`. */
function setUp(answer: Answer) {
  const workers: (FakeWorker & { requests: RenderRequest[] })[] = [];
  const client = new RenderWorkerClient(() => {
    const requests: RenderRequest[] = [];
    const worker = Object.assign(new FakeWorker((post) => (request) => {
      requests.push(request);
      if (request.type === 'load') post({ id: request.id, type: 'ok', result: { persistent: true } });
      else answer(request, post);
    }), { requests });
    workers.push(worker);
    return worker as unknown as Worker;
  });
  return { client, workers };
}

const failure = { type: 'error', message: 'It broke.', gpuLost: false, quota: false } as const;
const preview = (client: RenderWorkerClient, text = 'Hello.') => client.preview(text, 'af_heart', 0.9);
const failureOf = (promise: Promise<unknown>): Promise<RenderFailure> => promise.then(() => expect.unreachable(), (error) => error);

describe('RenderWorkerClient', () => {
  it('matches answers with requests when they come out of order', async () => {
    const waiting: (() => void)[] = [];
    const { client } = setUp((request, post) => {
      if (request.type !== 'preview') throw new Error('Unexpected request');
      waiting.push(() => post({ id: request.id, type: 'ok', result: Float32Array.of(request.text.length) }));
    });
    await client.load('wasm', () => {});
    const sounds = [preview(client, 'a'), preview(client, 'bcd')];
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    waiting.reverse().forEach((answer) => answer());
    expect((await Promise.all(sounds)).map(([first]) => first)).toEqual([1, 3]);
  });

  it('passes on what went wrong', async () => {
    const { client } = setUp(({ id }, post) => post({ ...failure, id, gpuLost: true }));
    await client.load('webgpu', () => {});
    const error = await failureOf(preview(client));
    expect(error).toBeInstanceOf(RenderFailure);
    expect(error).toMatchObject({ message: 'It broke.', gpuLost: true, quota: false });
  });

  it('reports the progress of the download', async () => {
    const seen: number[][] = [];
    const client = new RenderWorkerClient(() => new FakeWorker((post) => ({ id }) => {
      post({ type: 'progress', loaded: 1, total: 4 });
      post({ type: 'progress', loaded: 4, total: 4 });
      post({ id, type: 'ok', result: { persistent: false } });
    }) as unknown as Worker);
    expect(await client.load('webgpu', (...numbers) => seen.push(numbers))).toEqual({ persistent: false });
    expect(seen).toEqual([[1, 4], [4, 4]]);
  });

  it('starts another worker after a failure, as a model that failed once keeps failing', async () => {
    let broken = true;
    const { client, workers } = setUp(({ id }, post) => post(broken ? { ...failure, id } : { id, type: 'ok', result: Float32Array.of(7) }));
    await client.load('webgpu', () => {});
    await failureOf(preview(client));
    expect(workers[0]!.terminated).toBe(true);
    broken = false;
    // Both wait for the same new worker.
    expect(await Promise.all([preview(client), preview(client)])).toEqual([Float32Array.of(7), Float32Array.of(7)]);
    expect(workers).toHaveLength(2);
    expect(workers[1]!.requests.map(({ type }) => type)).toEqual(['load', 'preview', 'preview']);
    expect(workers[1]!.requests[0]).toMatchObject({ device: 'webgpu' });
  });

  it('keeps the worker when only the storage is full', async () => {
    const { client, workers } = setUp(({ id }, post) => post({ ...failure, id, quota: true }));
    await client.load('wasm', () => {});
    expect((await failureOf(preview(client))).quota).toBe(true);
    await failureOf(preview(client));
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
  });

  it('gives up what it was doing when stopped', async () => {
    const { client, workers } = setUp(() => {});
    await client.load('wasm', () => {});
    const sound = failureOf(preview(client));
    await vi.waitFor(() => expect(workers[0]!.requests).toHaveLength(2));
    client.terminate();
    expect(await sound).toMatchObject({ gpuLost: false, quota: false });
    expect(workers[0]!.terminated).toBe(true);
  });

  it('moves to another device in a new worker', async () => {
    const { client, workers } = setUp(() => {});
    await client.load('webgpu', () => {});
    await client.load('wasm', () => {});
    expect(workers.map(({ terminated }) => terminated)).toEqual([true, false]);
    expect(workers.map(({ requests }) => requests)).toMatchObject([[{ device: 'webgpu' }], [{ device: 'wasm' }]]);
  });

  it("fails when the worker's script doesn't load", async () => {
    const worker = new FakeWorker(() => () => {});
    const loading = failureOf(new RenderWorkerClient(() => worker as unknown as Worker).load('webgpu', () => {}));
    worker.dispatchEvent(new Event('error'));
    expect(await loading).toMatchObject({ name: 'RenderFailure', gpuLost: false, quota: false });
  });
});
