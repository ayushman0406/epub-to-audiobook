// Speaks one line in each voice and saves it as public/voices/<id>.mp3: the samples on the Voices page and beside the
// headline, which "Hear it" also plays until the visitor's browser has the voice. Where each sentence starts goes to
// src/lib/tts/sample-starts.json, for marking the sentence being spoken. Run it after a change to the voices or the line:
//   node scripts/make-voice-samples.mjs
// The first run downloads the 8-bit voice model from Hugging Face (88 MB) to node_modules/@huggingface/transformers/.cache.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runnerImport } from 'vite';
import { createMp3Encoder } from 'wasm-media-encoders';

const SPEED = 0.9;
const KBPS = 48;
const OUT = new URL('../public/voices/', import.meta.url);
const STARTS = new URL('../src/lib/tts/sample-starts.json', import.meta.url);
const VOICE_FILES = pathToFileURL(fileURLToPath(new URL('../node_modules/kokoro-js/voices', import.meta.url))).href;

/** Imports one of the site's TypeScript modules, which Node can't import itself: their imports leave out the extension. */
const load = async (path) => (await runnerImport(fileURLToPath(new URL(path, import.meta.url)))).module;

const [{ loadKokoro }, { VOICES, sampleLine }, { SAMPLE_RATE, trim }, { sentences }] = await Promise.all([
  load('../src/lib/tts/kokoro.ts'),
  load('../src/lib/tts/voices.ts'),
  load('../src/lib/audio/pcm.ts'),
  load('../src/lib/speech/split.ts'),
]);

/** The quiet stretches of a sound, in seconds: under a twentieth of its loudest moment, a click or a breath between two allowed. */
function quietStretches(sound) {
  const STEP = 0.01;
  const CLICK = 0.05;
  const size = SAMPLE_RATE * STEP;
  const loudness = [];
  for (let at = 0; at + size <= sound.length; at += size) {
    loudness.push(Math.sqrt(sound.subarray(at, at + size).reduce((sum, sample) => sum + sample * sample, 0) / size));
  }
  const quiet = 0.05 * loudness.reduce((most, value) => Math.max(most, value), 0);
  const stretches = [];
  loudness.forEach((value, i) => {
    if (value >= quiet) return;
    const last = stretches.at(-1);
    if (last && i * STEP - last.to <= CLICK) last.to = (i + 1) * STEP;
    else stretches.push({ from: i * STEP, to: (i + 1) * STEP });
  });
  return stretches;
}

/** Where each sentence starts, in seconds: after the longest quiet near the place its share of the letters puts it. */
function sentenceStarts(sound, line) {
  const length = ({ from, to }) => to - from;
  const quiets = quietStretches(sound);
  const seconds = sound.length / SAMPLE_RATE;
  const parts = sentences(line);
  let letters = 0;
  return parts.map((sentence, i) => {
    if (i === 0) return 0;
    letters += parts[i - 1].length + 1;
    const expected = (letters / line.length) * seconds;
    const near = quiets.filter(({ to }) => Math.abs(to - expected) < 0.16 * seconds);
    const pause = near.reduce((longest, quiet) => (length(quiet) > length(longest) ? quiet : longest));
    if (length(pause) < 0.15) throw new Error(`No pause before "${sentence}"`);
    return Number(pause.to.toFixed(2));
  });
}

const kokoro = await loadKokoro('cpu', { voiceBaseUrl: VOICE_FILES });
mkdirSync(OUT, { recursive: true });
const starts = {};

for (const { id, name } of VOICES) {
  const sound = trim(await kokoro.synthesize(sampleLine(name), { voice: id, speed: SPEED }));
  const encoder = await createMp3Encoder();
  encoder.configure({ channels: 1, sampleRate: SAMPLE_RATE, bitrate: KBPS });
  // Both calls hand back a view of the encoder's memory, which the next call writes over, so each is copied.
  const mp3 = Buffer.concat([encoder.encode([sound]).slice(), encoder.finalize().slice()]);
  writeFileSync(new URL(`${id}.mp3`, OUT), mp3);
  starts[id] = sentenceStarts(sound, sampleLine(name));
  console.log(`${id}.mp3: ${(sound.length / SAMPLE_RATE).toFixed(1)} s, ${Math.round(mp3.length / 1000)} kB, sentences at ${starts[id].join(', ')} s`);
}
writeFileSync(STARTS, `${JSON.stringify(starts, null, 2).replace(/\[\s+([^\]]+?)\s+\]/g, (_, list) => `[${list.replace(/\s+/g, ' ')}]`)}\n`);

// No process.exit(): ONNX Runtime aborts when a process that ran it ends that way.
