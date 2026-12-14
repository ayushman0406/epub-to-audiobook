import { SAMPLE_RATE } from '../audio/pcm';

/** 'cpu' only works in Node. */
export type Device = 'webgpu' | 'wasm' | 'cpu';

/** The graphics chip gets the full model, the processor one with 8-bit numbers. */
export const MODEL_DOWNLOAD_MB = { webgpu: 310, wasm: 88 } as const;

export async function pickDevice(nav: { gpu?: { requestAdapter(): Promise<unknown | null> } }): Promise<'webgpu' | 'wasm'> {
  const adapter = await nav.gpu?.requestAdapter().catch(() => null);
  return adapter ? 'webgpu' : 'wasm';
}

/** Some graphics chips run the model without an error and get nothing sensible out of it. */
export function isSilentOrBroken(pcm: Float32Array): boolean {
  const loudness = Math.sqrt(pcm.reduce((sum, sample) => sum + sample * sample, 0) / pcm.length);
  return pcm.length < 0.1 * SAMPLE_RATE || !Number.isFinite(loudness) || loudness < 0.005;
}
