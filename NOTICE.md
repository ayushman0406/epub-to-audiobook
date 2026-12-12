# Notices

This site's own source is licensed under the GNU General Public License, version 3 or later (see `LICENSE`).

The site ships the following code and model. Each keeps its own licence, taken from its own `package.json` or model card.

| Component | Version | Licence | Notes |
|---|---|---|---|
| kokoro-js | 1.2.1 | Apache-2.0 | Runs the Kokoro voice model in the browser. |
| @huggingface/transformers | 3.8.1 | Apache-2.0 | Loads and runs the model. |
| onnxruntime-web | 1.22.0-dev.20250409-89f8206ba4 | MIT | The runtime behind transformers.js. Its WASM files are copied into the site at build time. |
| phonemizer | 1.2.1 | Apache-2.0 (package) | Built from eSpeak NG, which is GPL-3.0-or-later. That is why this site's source is GPL-3.0-or-later too. |
| eSpeak NG (inside phonemizer) | — | GPL-3.0-or-later | https://github.com/espeak-ng/espeak-ng |
| pdfjs-dist | 6.5.438 | Apache-2.0 | Reads PDFs. |
| mediabunny | 1.66.7 | MPL-2.0 | Writes the audio files. |
| @mediabunny/aac-encoder | 1.66.7 | MPL-2.0 | Contains a WASM build of FFmpeg's AAC encoder, which is LGPL-2.1-or-later. FFmpeg's licence files ship in the package under `licenses/ffmpeg`. |
| @mediabunny/mp3-encoder | 1.66.7 | MPL-2.0 | Contains a WASM build of the LAME MP3 encoder 3.100, which is LGPL-2.0-or-later. LAME's licence files ship in the package under `licenses/lame`. LAME: https://lame.sourceforge.io/ |
| fflate | 0.8.4 | MIT | Unzips EPUB files. |
| htmlparser2 | 12.0.0 | MIT | Parses EPUB documents. Its helpers domhandler, domutils, domelementtype and entities are BSD-2-Clause; dom-serializer is MIT. |
| Kokoro-82M (onnx-community/Kokoro-82M-v1.0-ONNX) | revision 1939ad2a8e416c0acfeecc08a694d14ef25f2231 | Apache-2.0 | The voice model and voices, by hexgrad. Downloaded from Hugging Face by the visitor's browser; the nine voice files are copied into the site at build time. |
