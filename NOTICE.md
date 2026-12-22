# Notices

This site's own source is licensed under the GNU General Public License, version 3 or later (see `LICENSE`).

The site ships the following code, model and files. Each keeps its own licence, taken from its own `package.json`, licence file or model card. The list was checked against a source-mapped build of `dist/` on 22 December 2026; check it again when a dependency changes.

## Code in the site's scripts

| Component | Version | Licence | Notes |
|---|---|---|---|
| kokoro-js | 1.2.1 | Apache-2.0 | Runs the Kokoro voice model in the browser. |
| @huggingface/transformers | 3.8.1 | Apache-2.0 | Loads and runs the model. |
| onnxruntime-web | 1.22.0-dev.20250409-89f8206ba4 | MIT | The runtime behind transformers.js. Its WASM files are copied into the site at build time. |
| onnxruntime-common | 1.21.0 | MIT | Shared code that onnxruntime-web needs. |
| phonemizer | 1.2.1 | Apache-2.0 (package) | Built from eSpeak NG, which is GPL-3.0-or-later. That is why this site's source is GPL-3.0-or-later too. |
| eSpeak NG (inside phonemizer) | — | GPL-3.0-or-later | https://github.com/espeak-ng/espeak-ng |
| pdfjs-dist | 6.5.438 | Apache-2.0 | Reads PDFs. |
| mediabunny | 1.66.7 | MPL-2.0 | Writes the audio files. |
| @mediabunny/aac-encoder | 1.66.7 | MPL-2.0 | Contains a WASM build of FFmpeg's AAC encoder, which is LGPL-2.1-or-later. FFmpeg's licence files ship in the package under `licenses/ffmpeg`. |
| @mediabunny/mp3-encoder | 1.66.7 | MPL-2.0 | Contains a WASM build of the LAME MP3 encoder 3.100, which is LGPL-2.0-or-later. LAME's licence files ship in the package under `licenses/lame`. LAME: https://lame.sourceforge.io/ |
| fflate | 0.8.4 | MIT | Unzips EPUB files. |
| htmlparser2 | 12.0.0 | MIT | Parses EPUB documents. |
| domhandler | 6.0.1 | BSD-2-Clause | Used by htmlparser2. |
| domutils | 4.1.2 | BSD-2-Clause | Used by htmlparser2. |
| domelementtype | 3.0.0 | BSD-2-Clause | Used by htmlparser2. |
| entities | 8.1.0 | BSD-2-Clause | Decodes HTML entities for htmlparser2. |
| svelte | 5.60.2 | MIT | Runs the converter's interface. |
| @astrojs/svelte | 9.1.7 | MIT | Starts the converter on the page. |
| astro | 7.5.1 | MIT | Builds the pages. Its short script that starts the converter is inlined into the converter pages. |

## Files copied into the site

| File | Licence | Notes |
|---|---|---|
| `pdfjs/openjpeg.wasm` | BSD-2-Clause | OpenJPEG's JPEG 2000 decoder, built for pdf.js and copied from pdfjs-dist. Its licence ships beside it as `LICENSE_OPENJPEG`, with pdf.js's own (Apache-2.0) as `LICENSE_PDFJS_OPENJPEG`. |
| `pdfjs/jbig2.wasm` | BSD-3-Clause and Apache-2.0 | PDFium's JBIG2 decoder, built for pdf.js and copied from pdfjs-dist. Both licences ship beside it as `LICENSE_JBIG2`, with pdf.js's own (Apache-2.0) as `LICENSE_PDFJS_JBIG2`. |
| `ort/` | MIT | ONNX Runtime's WASM files, from onnxruntime-web. |
| `kokoro/voices/` | Apache-2.0 | The nine voice files, from kokoro-js. They belong to the model below. |
| `voices/*.mp3` | — | One sample line in each voice, made for this site with the model below by `scripts/make-voice-samples.mjs`. |
| `sample/five-fables.pdf` | Public domain (the text) | Five of Aesop's fables in George Fyler Townsend's 1867 translation, set as a PDF by `scripts/make-sample-book.mjs`. |
| `_astro/fonts/*.woff2` | OFL-1.1 | Literata (the Literata Project Authors) and Atkinson Hyperlegible Next (the Atkinson Hyperlegible Next Project Authors), from `@fontsource-variable/literata` and `@fontsource-variable/atkinson-hyperlegible-next` 5.3.1. Their licences ship as `fonts/OFL-Literata.txt` and `fonts/OFL-Atkinson-Hyperlegible-Next.txt`. |
| `_astro/*.webp` | — | The pictures at the top of the pages, drawn for this site by `scripts/make-pictures.mjs`. The print in them is from Townsend's Aesop, as above. |

## The model

| Component | Version | Licence | Notes |
|---|---|---|---|
| Kokoro-82M (onnx-community/Kokoro-82M-v1.0-ONNX) | revision 1939ad2a8e416c0acfeecc08a694d14ef25f2231 | Apache-2.0 | The voice model and voices, by hexgrad. The visitor's browser downloads the model from Hugging Face. |
