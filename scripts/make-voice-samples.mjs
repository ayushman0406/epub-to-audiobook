// Speaks one line in each voice and saves it as public/voices/<id>.mp3: the samples on the Voices page, which "Hear it"
// also plays until the visitor's browser has the voice. Run it after a change to the voices or the line:
//   node scripts/make-voice-samples.mjs
// The first run downloads the 8-bit voice model from Hugging Face (88 MB) to node_modules/@huggingface/transformers/.cache.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runnerImport } from 'vite';
import { createMp3Encoder } from 'wasm-media-encoders';

const SPEED = 0.9;
const KBPS = 48;
const OUT = new URL('../public/voices/', import.meta.url);
const VOICE_FILES = pathToFileURL(fileURLToPath(new URL('../node_modules/kokoro-js/voices', import.meta.url))).href;

/** Imports one of the site's TypeScript modules, which Node can't import itself: their imports leave out the extension. */
const load = async (path) => (await runnerImport(fileURLToPath(new URL(path, import.meta.url)))).module;

const [{ loadKokoro }, { VOICES, sampleLine }, { SAMPLE_RATE, trim }] = await Promise.all([
  load('../src/lib/tts/kokoro.ts'),
  load('../src/lib/tts/voices.ts'),
  load('../src/lib/audio/pcm.ts'),
]);

const kokoro = await loadKokoro('cpu', { voiceBaseUrl: VOICE_FILES });
mkdirSync(OUT, { recursive: true });

for (const { id, name } of VOICES) {
  const sound = trim(await kokoro.synthesize(sampleLine(name), { voice: id, speed: SPEED }));
  const encoder = await createMp3Encoder();
  encoder.configure({ channels: 1, sampleRate: SAMPLE_RATE, bitrate: KBPS });
  // Both calls hand back a view of the encoder's memory, which the next call writes over, so each is copied.
  const mp3 = Buffer.concat([encoder.encode([sound]).slice(), encoder.finalize().slice()]);
  writeFileSync(new URL(`${id}.mp3`, OUT), mp3);
  console.log(`${id}.mp3: ${(sound.length / SAMPLE_RATE).toFixed(1)} s, ${Math.round(mp3.length / 1000)} kB`);
}

// No process.exit(): ONNX Runtime aborts when a process that ran it ends that way.
