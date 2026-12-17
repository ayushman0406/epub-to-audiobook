import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { env, type PreTrainedTokenizer, type StyleTextToSpeech2Model, Tensor } from '@huggingface/transformers';
import { InferenceSession, Tensor as RuntimeTensor } from 'onnxruntime-node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MODEL_ID, MODEL_REVISION } from '../../src/config';
import { DownloadFailed, TooLongForModel } from '../../src/lib/render/errors';
import { loadKokoro, PinnedKokoro } from '../../src/lib/tts/kokoro';

const VOICES_FOLDER = 'node_modules/kokoro-js/voices';
const ids = (length: number) => new Tensor('int64', new BigInt64Array(length), [1, length]);

/** The numbers in a voice's file for a text of so many tokens. */
function rowOf(voice: string, tokens: number) {
  const file = readFileSync(`${VOICES_FOLDER}/${voice}.bin`);
  return new Float32Array(file.buffer, file.byteOffset, file.length / 4).slice((tokens - 2) * 256, (tokens - 1) * 256);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PinnedKokoro', () => {
  /** Half a second of sound for any text, and a list of what the model was given. */
  function fakeKokoro(voiceBaseUrl: string) {
    const given: { input_ids: Tensor; style: Tensor; speed: Tensor }[] = [];
    const model = async (inputs: (typeof given)[0]) => {
      given.push(inputs);
      return { waveform: new Tensor('float32', new Float32Array(12_000).fill(0.1), [12_000]) };
    };
    const tokenizer = { model_max_length: 512 };
    return { given, kokoro: new PinnedKokoro(model as unknown as StyleTextToSpeech2Model, tokenizer as unknown as PreTrainedTokenizer, voiceBaseUrl) };
  }
  const onDisk = () => fakeKokoro(pathToFileURL(VOICES_FOLDER).href);

  it('gives the model the row of the voice that fits the length of the text', async () => {
    const { kokoro, given } = onDisk();
    const sound = await kokoro.generate_from_ids(ids(100), { voice: 'af_heart', speed: 0.9 });
    expect(given[0]!.style.data).toEqual(rowOf('af_heart', 100));
    expect(given[0]!.style.dims).toEqual([1, 256]);
    expect([...given[0]!.speed.data]).toEqual([Math.fround(0.9)]);
    expect(given[0]!.input_ids.dims).toEqual([1, 100]);
    expect(sound.sampling_rate).toBe(24_000);
    expect(sound.audio).toHaveLength(12_000);
  });

  it('refuses a text that the tokenizer may have cut off', async () => {
    const { kokoro, given } = onDisk();
    await expect(kokoro.generate_from_ids(ids(512), { voice: 'af_heart', speed: 1 })).rejects.toThrow(TooLongForModel);
    expect(given).toEqual([]);
    await kokoro.generate_from_ids(ids(511), { voice: 'af_heart', speed: 1 });
    expect(given).toHaveLength(1);
  });

  it('fetches a voice once, from our own site', async () => {
    const fetched = vi.fn(async (_: string) => new Response(new Float32Array(510 * 256)));
    vi.stubGlobal('fetch', fetched);
    const { kokoro } = fakeKokoro('/kokoro/voices');
    await Promise.all([1, 2].map(() => kokoro.generate_from_ids(ids(20), { voice: 'bf_emma', speed: 1 })));
    await kokoro.generate_from_ids(ids(30), { voice: 'bf_emma', speed: 1 });
    expect(fetched.mock.calls).toEqual([['/kokoro/voices/bf_emma.bin']]);
  });

  it("doesn't take an error page for a voice, and asks again the next time", async () => {
    const answers = [new Response('Not found!!!', { status: 404 }), new Response(new Float32Array(510 * 256))];
    vi.stubGlobal('fetch', async () => answers.shift());
    const { kokoro, given } = fakeKokoro('/kokoro/voices');
    await expect(kokoro.generate_from_ids(ids(20), { voice: 'bf_emma', speed: 1 })).rejects.toThrow(DownloadFailed);
    expect(given).toEqual([]);
    await kokoro.generate_from_ids(ids(20), { voice: 'bf_emma', speed: 1 });
    expect(given).toHaveLength(1);
  });
});

/** Keeps downloads in memory. In Node, transformers.js leaves it to the cache to report how far the model has come. */
function memoryCache() {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  return {
    match: async (url: string) => files.has(url) ? new Response(files.get(url)) : undefined,
    async put(url: string, response: Response, onProgress?: (progress: { loaded: number; total: number }) => void) {
      const bytes = new Uint8Array(await response.arrayBuffer());
      files.set(url, bytes);
      for (const part of [0.5, 1]) onProgress?.({ loaded: part * bytes.length, total: bytes.length });
    },
  };
}

describe('loadKokoro', () => {
  /** Stands in for the runtime. The real one for Node aborts when Vitest ends a process that has used it. */
  const run = vi.fn();
  beforeEach(() => {
    Object.assign(env, { allowLocalModels: false, useCustomCache: true, customCache: memoryCache() });
    run.mockImplementation(async () => ({ waveform: new RuntimeTensor('float32', Float32Array.of(0.5, -0.5), [1, 2]) }));
    vi.spyOn(InferenceSession, 'create').mockResolvedValue({ inputNames: ['input_ids', 'style', 'speed'], outputNames: ['waveform'], run } as unknown as InferenceSession);
  });

  const MODEL_SIZE = 200_000;
  /** Hugging Face with small files. `modelAnswer` is what it says when asked for the model. */
  function fakeHub(modelAnswer = async () => new Response(new Uint8Array(MODEL_SIZE), { headers: { 'Content-Length': String(MODEL_SIZE) } })) {
    const files: Record<string, object> = {
      'config.json': { model_type: 'style_text_to_speech_2' },
      // One token for every sound, as in the real one.
      'tokenizer.json': {
        added_tokens: [], normalizer: null, post_processor: null, decoder: null,
        pre_tokenizer: { type: 'Split', pattern: { Regex: '' }, behavior: 'Isolated', invert: false }, model: { vocab: { $: 0, h: 50, l: 54 } },
      },
      'tokenizer_config.json': { tokenizer_class: 'PreTrainedTokenizer', model_max_length: 512, unk_token: '$' },
    };
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(String(url));
      const json = files[String(url).split('/').at(-1)!];
      return json ? new Response(JSON.stringify(json), { headers: { 'Content-Length': String(JSON.stringify(json).length) } }) : modelAnswer();
    });
    return asked;
  }
  const load = (onProgress?: (loaded: number, total: number) => void) => loadKokoro('cpu', { voiceBaseUrl: pathToFileURL(VOICES_FOLDER).href, onProgress });

  it('gives a voice that speaks', async () => {
    fakeHub();
    const voice = await load();
    expect(voice.device).toBe('cpu');
    expect(await voice.synthesize('Hello.', { voice: 'af_bella', speed: 1.25 })).toEqual(Float32Array.of(0.5, -0.5));
    const [{ input_ids, style, speed }] = run.mock.calls[0]!;
    expect(input_ids.dims).toEqual([1, [...'həlˈoʊ.'].length]);
    expect(style.data).toEqual(rowOf('af_bella', 7));
    expect(speed.data).toEqual(Float32Array.of(1.25));
  });

  it('asks for the 8-bit model at the pinned revision, and nothing else than Kokoro', async () => {
    const asked = fakeHub();
    await load();
    const base = `https://huggingface.co/${MODEL_ID}/resolve/${MODEL_REVISION}/`;
    expect(asked.sort()).toEqual(['config.json', 'onnx/model_quantized.onnx', 'tokenizer.json', 'tokenizer_config.json'].map((name) => base + name));
  });

  it('reports the progress of all files as one, which never goes back', async () => {
    fakeHub();
    const seen: [number, number][] = [];
    await load((loaded, total) => seen.push([loaded, total]));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(([, total]) => total > MODEL_SIZE && total < MODEL_SIZE + 1000)).toBe(true);
    expect(seen.map(([loaded]) => loaded)).toEqual(seen.map(([loaded]) => loaded).toSorted((a, b) => a - b));
    expect(seen.at(-1)![0]).toBe(seen.at(-1)![1]);
  });

  it.each<[string, () => Promise<Response>]>([
    ['the connection drops', () => Promise.reject(new TypeError('fetch failed'))],
    ['Hugging Face is down', async () => new Response('', { status: 503 })],
  ])('says the download failed when %s', async (_, modelAnswer) => {
    fakeHub(modelAnswer);
    await expect(load()).rejects.toThrow(DownloadFailed);
  });

  // Last, because transformers.js remembers for good when the runtime doesn't start the first time.
  it("doesn't blame the download when the model is there but won't run", async () => {
    fakeHub();
    vi.mocked(InferenceSession.create).mockRejectedValue(new Error("This model won't run."));
    await expect(load()).rejects.toThrow("This model won't run.");
  });
});
