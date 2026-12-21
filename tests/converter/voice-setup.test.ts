import { describe, expect, it } from 'vitest';
import { prepareVoice, VOICE_MESSAGES, VoiceSetupFailed, type VoiceClient } from '../../src/lib/converter/voice-setup';
import { RenderFailure } from '../../src/lib/render/worker-client';
import type { VoiceId } from '../../src/lib/tts/voices';

type Device = 'webgpu' | 'wasm';

/** Loads and tests fine unless told otherwise: `loadFails` and `testGives` hold what each try on a device does. */
class FakeClient implements VoiceClient {
  readonly loads: Device[] = [];
  readonly tests: { device: Device; text: string; voice: VoiceId; speed: number }[] = [];
  loadFails: Partial<Record<Device, Error[]>> = {};
  testGives: Partial<Record<Device, (boolean | Error)[]>> = {};
  #device: Device = 'wasm';

  async load(device: Device, onProgress: (loaded: number, total: number) => void) {
    this.loads.push(device);
    this.#device = device;
    const failure = this.loadFails[device]?.shift();
    if (failure) throw failure;
    onProgress(5, 10);
    return { persistent: device === 'webgpu' };
  }

  async selfTest(text: string, voice: VoiceId, speed: number) {
    this.tests.push({ device: this.#device, text, voice, speed });
    const result = this.testGives[this.#device]?.shift() ?? true;
    if (result instanceof Error) throw result;
    return { ok: result, wallSeconds: this.#device === 'webgpu' ? 1 : 10, audioSeconds: 5, chars: text.length };
  }
}

const options = (device: Device, events: string[] = []) => ({
  device, text: 'Hello there.', voice: 'af_bella' as const, speed: 1.1,
  onDevice: (now: Device) => events.push(`device ${now}`),
  onProgress: (loaded: number, total: number) => events.push(`${loaded} of ${total}`),
  onTesting: () => events.push('testing'),
});

const gpuLost = () => new RenderFailure('The GPU was lost.', { gpuLost: true });
const downloadFailed = () => new RenderFailure('Failed to fetch', { gpuLost: false });

describe('prepareVoice', () => {
  it('loads the voice on the device asked for, times it on the text given, and gives what it measured', async () => {
    const client = new FakeClient();
    const events: string[] = [];
    expect(await prepareVoice(client, options('webgpu', events)))
      .toEqual({ device: 'webgpu', persistent: true, throughput: { chars: 12, audioSeconds: 5, wallSeconds: 1 } });
    expect(client.tests).toEqual([{ device: 'webgpu', text: 'Hello there.', voice: 'af_bella', speed: 1.1 }]);
    expect(events).toEqual(['5 of 10', 'testing']);
  });

  it('moves to WASM when the graphics chip fails to load the voice', async () => {
    const client = new FakeClient();
    client.loadFails.webgpu = [gpuLost()];
    const events: string[] = [];
    expect(await prepareVoice(client, options('webgpu', events))).toMatchObject({ device: 'wasm', persistent: false });
    expect(client.loads).toEqual(['webgpu', 'wasm']);
    expect(events).toEqual(['device wasm', '5 of 10', 'testing']);
  });

  it('moves to WASM, whose download is smaller, when the download for the graphics chip fails', async () => {
    const client = new FakeClient();
    client.loadFails.webgpu = [downloadFailed()];
    expect(await prepareVoice(client, options('webgpu'))).toMatchObject({ device: 'wasm' });
    expect(client.loads).toEqual(['webgpu', 'wasm']);
  });

  it('asks to try again when the download fails on the graphics chip and on WASM', async () => {
    const client = new FakeClient();
    client.loadFails.webgpu = [downloadFailed()];
    client.loadFails.wasm = [downloadFailed()];
    const failure = await prepareVoice(client, options('webgpu')).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(VoiceSetupFailed);
    expect(failure).toMatchObject({ kind: 'download', message: VOICE_MESSAGES.download });
    expect(VOICE_MESSAGES.download).toBe("We couldn't download the voice. Check your connection and try again.");
    expect(client.loads).toEqual(['webgpu', 'wasm']);
  });

  it('asks to try again when WASM fails to load', async () => {
    const client = new FakeClient();
    client.loadFails.wasm = [new RenderFailure('Failed to fetch')];
    await expect(prepareVoice(client, options('wasm'))).rejects.toMatchObject({ kind: 'download' });
  });

  it('moves to WASM and times it there when the graphics chip makes silence', async () => {
    const client = new FakeClient();
    client.testGives.webgpu = [false];
    const events: string[] = [];
    expect(await prepareVoice(client, options('webgpu', events))).toMatchObject({ device: 'wasm', throughput: { wallSeconds: 10 } });
    expect(client.loads).toEqual(['webgpu', 'wasm']);
    expect(client.tests.map((test) => test.device)).toEqual(['webgpu', 'wasm']);
    expect(events).toEqual(['5 of 10', 'testing', 'device wasm', '5 of 10', 'testing']);
  });

  it('moves to WASM when the test on the graphics chip fails', async () => {
    const client = new FakeClient();
    client.testGives.webgpu = [gpuLost()];
    expect(await prepareVoice(client, options('webgpu'))).toMatchObject({ device: 'wasm' });
  });

  it('asks to try again when the voice download fails on the way to WASM', async () => {
    const client = new FakeClient();
    client.testGives.webgpu = [false];
    client.loadFails.wasm = [downloadFailed()];
    await expect(prepareVoice(client, options('webgpu'))).rejects.toMatchObject({ kind: 'download' });
  });

  it('gives up with a message of its own when WASM makes silence or fails its test', async () => {
    for (const result of [false, new Error('Aborted()')]) {
      const client = new FakeClient();
      client.testGives.wasm = [result];
      const failure = await prepareVoice(client, options('wasm')).catch((error: unknown) => error);
      expect(failure).toMatchObject({ kind: 'broken', message: VOICE_MESSAGES.broken });
      expect(client.loads).toEqual(['wasm']);
    }
  });
});
