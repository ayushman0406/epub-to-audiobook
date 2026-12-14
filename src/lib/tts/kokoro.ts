import { AutoTokenizer, type PreTrainedTokenizer, type ProgressInfo, RawAudio, StyleTextToSpeech2Model, Tensor } from '@huggingface/transformers';
import { env, type GenerateOptions, KokoroTTS } from 'kokoro-js';
import { MODEL_ID, MODEL_REVISION } from '../../config';
import { SAMPLE_RATE } from '../audio/pcm';
import { DownloadFailed, TooLongForModel } from '../render/errors';
import type { Voice } from '../render/render-part';
import type { Device } from './device';

/** A voice file has one row of numbers for every length of text, up to 510 tokens. */
const ROW = 256;
const LAST_ROW = 509;

async function readVoice(url: string): Promise<Float32Array> {
  if (url.startsWith('file:')) {
    const { buffer } = await process.getBuiltinModule('node:fs/promises').readFile(new URL(url));
    return new Float32Array(buffer);
  }
  const response = await fetch(url).catch((cause: unknown) => { throw new DownloadFailed(`No connection for ${url}.`, { cause }); });
  if (!response.ok) throw new DownloadFailed(`${url} answered ${response.status}.`);
  return new Float32Array(await response.arrayBuffer());
}

/**
 * kokoro-js with two changes. It takes the voices from `voiceBaseUrl`, not from the newest version on Hugging Face, and it
 * throws TooLongForModel where kokoro-js would drop the end of a text.
 */
export class PinnedKokoro extends KokoroTTS {
  readonly #voices = new Map<string, Promise<Float32Array>>();

  constructor(model: StyleTextToSpeech2Model, tokenizer: PreTrainedTokenizer, private readonly voiceBaseUrl: string) {
    super(model, tokenizer);
  }

  override async generate_from_ids(ids: Tensor, { voice = 'af_heart', speed = 1 }: GenerateOptions = {}): Promise<RawAudio> {
    const tokens = ids.dims.at(-1)!;
    if (tokens >= this.tokenizer.model_max_length) throw new TooLongForModel(`The text has ${tokens} tokens or more.`);
    const start = Math.min(Math.max(tokens - 2, 0), LAST_ROW) * ROW;
    const { waveform } = await this.model({
      input_ids: ids,
      style: new Tensor('float32', (await this.#voice(voice)).slice(start, start + ROW), [1, ROW]),
      speed: new Tensor('float32', [speed], [1]),
    });
    return new RawAudio(waveform.data, SAMPLE_RATE);
  }

  #voice(voice: string): Promise<Float32Array> {
    const loading = this.#voices.get(voice) ?? readVoice(`${this.voiceBaseUrl}/${voice}.bin`);
    this.#voices.set(voice, loading);
    loading.catch(() => this.#voices.delete(voice));
    return loading;
  }
}

export interface KokoroVoice extends Voice { device: Device }

/** Downloads the model, or takes it from the browser's cache, and starts it. Throws DownloadFailed when it doesn't arrive. */
export async function loadKokoro(
  device: Device, { voiceBaseUrl, onProgress = () => {} }: { voiceBaseUrl: string; onProgress?: (loaded: number, total: number) => void },
): Promise<KokoroVoice> {
  // A whole address, because Vite's dev server won't serve `/ort/` to an import.
  if (device !== 'cpu') env.wasmPaths = new URL('/ort/', self.location.href).href;

  const files = new Map<string, { loaded: number; total: number }>();
  const sum = (key: 'loaded' | 'total') => [...files.values()].reduce((total, file) => total + file[key], 0);
  let modelArrived = false;
  const options = {
    revision: MODEL_REVISION,
    progress_callback(event: ProgressInfo) {
      if (!('file' in event)) return;
      const isModel = event.file.endsWith('.onnx');
      if (event.status === 'done') modelArrived ||= isModel;
      if (event.status !== 'progress') return;
      files.set(event.file, event);
      // The small files come first. Without the model they would look like the whole.
      if ([...files.keys()].some((file) => file.endsWith('.onnx'))) onProgress(sum('loaded'), sum('total'));
    },
  };
  try {
    const [model, tokenizer] = await Promise.all([
      StyleTextToSpeech2Model.from_pretrained(MODEL_ID, { ...options, device, dtype: device === 'webgpu' ? 'fp32' : 'q8' }),
      AutoTokenizer.from_pretrained(MODEL_ID, options),
    ]);
    const kokoro = new PinnedKokoro(model as StyleTextToSpeech2Model, tokenizer, voiceBaseUrl);
    return { device, synthesize: async (text, { voice, speed }) => (await kokoro.generate(text, { voice, speed })).audio };
  } catch (cause) {
    if (modelArrived) throw cause;
    throw new DownloadFailed("The voice model didn't arrive.", { cause });
  }
}
