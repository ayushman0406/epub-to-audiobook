import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { env, type PreTrainedTokenizer, type StyleTextToSpeech2Model, Tensor } from '@huggingface/transformers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MODEL_ID, MODEL_REVISION } from '../../src/config';
import { DownloadFailed, TooLongForModel } from '../../src/lib/render/errors';
import { loadKokoro, PinnedKokoro } from '../../src/lib/tts/kokoro';

const VOICES_FOLDER = 'node_modules/kokoro-js/voices';
const ids = (length: number) => new Tensor('int64', new BigInt64Array(length), [1, length]);

afterEach(() => {
  vi.unstubAllGlobals();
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
    const file = readFileSync(`${VOICES_FOLDER}/af_heart.bin`);
    const voice = new Float32Array(file.buffer, file.byteOffset, file.length / 4);
    expect(given[0]!.style.data).toEqual(voice.slice(98 * 256, 99 * 256));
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

describe('loadKokoro', () => {
  beforeEach(() => {
    env.cacheDir = mkdtempSync(join(tmpdir(), 'kokoro-'));
    env.allowLocalModels = false;
    return () => rmSync(env.cacheDir!, { recursive: true });
  });

  const MODEL_SIZE = 200_000;
  /** Hugging Face with a model that is no model. `modelAnswer` is what it says when asked for that. */
  function fakeHub(modelAnswer = async () => new Response(new Uint8Array(MODEL_SIZE), { headers: { 'Content-Length': String(MODEL_SIZE) } })) {
    const files: Record<string, object> = {
      'config.json': { model_type: 'style_text_to_speech_2' },
      'tokenizer.json': { added_tokens: [], normalizer: null, pre_tokenizer: null, post_processor: null, decoder: null, model: { type: 'Unigram', vocab: [['a', 0]], unk_id: 0 } },
      'tokenizer_config.json': { tokenizer_class: 'PreTrainedTokenizer', model_max_length: 512, unk_token: 'a' },
    };
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(String(url));
      const json = files[String(url).split('/').at(-1)!];
      return json ? Response.json(json) : modelAnswer();
    });
    return asked;
  }
  const load = (onProgress?: (loaded: number, total: number) => void) => loadKokoro('cpu', { voiceBaseUrl: 'file:///none', onProgress });

  it('asks for the 8-bit model at the pinned revision, and nothing else than Kokoro', async () => {
    const asked = fakeHub();
    await load().catch(() => {});
    const base = `https://huggingface.co/${MODEL_ID}/resolve/${MODEL_REVISION}/`;
    expect(asked.sort()).toEqual(['config.json', 'onnx/model_quantized.onnx', 'tokenizer.json', 'tokenizer_config.json'].map((name) => base + name));
  });

  it('reports the progress of all files as one, which never goes back', async () => {
    fakeHub();
    const seen: [number, number][] = [];
    await load((loaded, total) => seen.push([loaded, total])).catch(() => {});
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

  it("doesn't blame the download when the model is there but won't run", async () => {
    fakeHub();
    const error: Error = await load().then(() => expect.unreachable(), (reason) => reason);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(DownloadFailed);
  });
});
