import type { Throughput } from '../plan/estimate';
import { RenderFailure } from '../render/worker-client';
import type { VoiceId } from '../tts/voices';

type Device = 'webgpu' | 'wasm';

/** The parts of RenderWorkerClient that get the voice ready. */
export interface VoiceClient {
  load(device: Device, onProgress: (loaded: number, total: number) => void): Promise<{ persistent: boolean }>;
  selfTest(text: string, voice: VoiceId, speed: number): Promise<{ ok: boolean; wallSeconds: number; audioSeconds: number; chars: number }>;
}

export const VOICE_MESSAGES = {
  download: "We couldn't download the voice. Check your connection and try again.",
  broken: "The voice didn't work in this browser. Try again, or try Chrome or Edge.",
} as const;

export class VoiceSetupFailed extends Error {
  override name = 'VoiceSetupFailed';

  constructor(readonly kind: keyof typeof VOICE_MESSAGES, options?: { cause?: unknown }) {
    super(VOICE_MESSAGES[kind], options);
  }
}

interface Options {
  device: Device;
  /** A few sentences of the book, which the test reads aloud to time this computer. */
  text: string;
  voice: VoiceId;
  speed: number;
  onDevice(device: Device): void;
  onProgress(loaded: number, total: number): void;
  onTesting(): void;
}

/**
 * Downloads the voice and times it. The graphics chip goes first; the processor takes over when the chip can't start the
 * voice, or makes silence or an error in the test. A download that fails asks to try again, on the same device: it says
 * nothing about the chip, and the processor's voice is ten times slower.
 */
export async function prepareVoice(client: VoiceClient, { device, text, voice, speed, onDevice, onProgress, onTesting }: Options) {
  let current = device;
  const moveToWasm = () => {
    current = 'wasm';
    onDevice(current);
  };

  async function load(): Promise<{ persistent: boolean }> {
    try {
      return await client.load(current, onProgress);
    } catch (error) {
      if (current === 'webgpu' && error instanceof RenderFailure && error.gpuLost) {
        moveToWasm();
        return load();
      }
      throw new VoiceSetupFailed('download', { cause: error });
    }
  }

  async function test() {
    onTesting();
    const result = await client.selfTest(text, voice, speed).catch(() => undefined);
    return result?.ok ? result : undefined;
  }

  let { persistent } = await load();
  let result = await test();
  if (!result && current === 'webgpu') {
    moveToWasm();
    ({ persistent } = await load());
    result = await test();
  }
  if (!result) throw new VoiceSetupFailed('broken');
  const { chars, audioSeconds, wallSeconds } = result;
  const throughput: Throughput = { chars, audioSeconds, wallSeconds };
  return { device: current, persistent, throughput };
}
