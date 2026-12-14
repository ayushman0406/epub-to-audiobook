// Copies what the workers fetch from our own site out of node_modules: ONNX Runtime, the voices, and what pdf.js needs to
// draw some covers. The model itself comes from Hugging Face. Runs before every build: node scripts/copy-runtime-assets.mjs [folder]
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [outDir = 'public'] = process.argv.slice(2);

/** Kept in step with src/lib/tts/voices.ts by a test. */
const VOICES = ['af_heart', 'af_bella', 'af_nicole', 'bf_emma', 'am_fenrir', 'am_michael', 'am_puck', 'bm_george', 'bm_fable'];
const PDF_IMAGES = ['openjpeg.wasm', 'LICENSE_OPENJPEG', 'LICENSE_PDFJS_OPENJPEG', 'jbig2.wasm', 'LICENSE_JBIG2', 'LICENSE_PDFJS_JBIG2'];

function copy(from, names, to) {
  mkdirSync(join(outDir, to), { recursive: true });
  for (const name of names) copyFileSync(join(from, name), join(outDir, to, name));
}

copy('node_modules/@huggingface/transformers/dist', ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm'], 'ort');
copy('node_modules/kokoro-js/voices', VOICES.map((voice) => `${voice}.bin`), 'kokoro/voices');
copy('node_modules/pdfjs-dist/wasm', PDF_IMAGES, 'pdfjs');
