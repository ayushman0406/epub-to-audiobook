# EPUB/PDF to Audiobook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static website that turns an EPUB or a text PDF into a chaptered M4B, or a ZIP of MP3s, with the Kokoro voice running in the visitor's browser.

**Architecture:** Astro builds static pages. The converter is one Svelte 5 island. Reading the book and planning the speech run on the main thread in plain TypeScript modules; pdf.js keeps its own worker. One render worker loads kokoro-js and renders one part (about 3 minutes of audio) at a time. It encodes each part with Mediabunny and saves it to OPFS. Export writes the M4B, ID3 and ZIP structures itself and composes them with the saved OPFS files into one Blob, so a long book never sits in memory as a single array.

**Tech Stack:** Node 22, npm, TypeScript (strict), Astro 7.5.1, Svelte 5.60.2, @astrojs/svelte 9.1.7, @astrojs/sitemap 3.7.8, kokoro-js 1.2.1 with @huggingface/transformers 3.8.1, phonemizer 1.2.1, pdfjs-dist 6.5.438, fflate 0.8.4, htmlparser2 12.0.0, mediabunny 1.66.7 with @mediabunny/aac-encoder 1.66.7 and @mediabunny/mp3-encoder 1.66.7. Dev only: Vitest 5.1.2, @playwright/test 1.66.0, @axe-core/playwright, pdf-lib 1.17.1, wasm-media-encoders 0.7.0.

**Spec:** `docs/superpowers/specs/2026-12-12-epub-pdf-to-audiobook-design.md`

## Global Constraints

- Repo: `~/Documents/GitHub/epub-to-audiobook`. Work on a branch, never on `main`. Nothing is pushed, merged, published or deployed without the owner's say-so.
- Every commit message ends with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Commit only the task's own files.
- No copyrighted book goes in the repo, nor anything taken from one. Never fetch a book from a piracy site. Project Gutenberg is fine for public-domain text.
- Dependencies are pinned to exact versions (no `^`) at the versions in the Tech Stack line.
- Model: `onnx-community/Kokoro-82M-v1.0-ONNX` at revision `1939ad2a8e416c0acfeecc08a694d14ef25f2231`. WebGPU uses dtype `fp32` (`onnx/model.onnx`, shown as 310 MB). WASM uses dtype `q8` (`onnx/model_quantized.onnx`, shown as 88 MB). The tokenizer's `model_max_length` is 512.
- Voices, best first: af_heart (default), af_bella, af_nicole, bf_emma, am_fenrir, am_michael, am_puck, bm_george, bm_fable. Speeds: 0.8, 0.9 (default), 1.0, 1.1, 1.25.
- Pauses in seconds: 0.9 after a heading, 0.55 after a paragraph, 2.2 after a chapter, 0.32 between sentences, 0.18 at a clause split, 1.2 at a scene break. Trim floor 0.004, keeping a 0.06 s margin. Chunks aim for under 400 phoneme tokens.
- Audio: 24 kHz mono at 48 kbps; AAC-LC in the M4B, MP3 in the ZIP.
- Refusal messages, verbatim: "This book is locked with DRM, so we can't read it." / "The publisher turned off copying text in this PDF, so we can't read it." / "This PDF is scanned pages, not text. We can't read scanned books yet."
- File names: "Title - Author.m4b" and "Title - Author (MP3).zip", with unsafe characters removed.
- The page talks only to its own origin, Hugging Face and Google's ad servers. No analytics. No COOP or COEP headers. No ads inside the converter or the player, and ad slots reserve their height so nothing shifts.
- Cloudflare Pages serves no file over 25 MiB.
- Targets: desktop Chrome, Edge, Safari and Firefox (current and previous major). Everything works by keyboard and with screen readers (WCAG 2.2 AA).
- Licence: GPL-3.0-or-later for the site's source (the spec's call; the eSpeak NG code inside phonemizer is GPL-3.0).
- Page copy is plain and honest about limits: unusual names, invented words, tables, scanned PDFs, English only, the time a book takes. Use the human-writing skill for copy and docs.

## Calls this plan makes

The spec left these to the builder. Each is cheap to reverse.

1. **htmlparser2**: XML mode for container, OPF and NCX files; HTML mode for content documents and the nav, because it tolerates broken markup and decodes HTML entities.
2. **We write the MP4 ourselves** from the saved packet sizes. `layoutM4b` returns the bytes before and after the audio, and the export composes them with the OPFS part files into one Blob.
3. **Encoding goes through Mediabunny.** AAC is written as ADTS and parsed back into raw packets; MP3 uses `Mp3OutputFormat({ xingHeader: false })`. When `canEncodeAudio` says the browser can't encode 24 kHz mono at 48 kbps, the WASM add-on is registered instead; it takes 24 kHz, so nothing is resampled.
4. **Runtime files are self-hosted.** The build copies the ONNX runtime WASM (20.6 MiB) and the nine voice files (510 KiB each) from `node_modules` into `public/`. The model and tokenizer still come from Hugging Face at the pinned revision. A `KokoroTTS` subclass pins the revision, loads voices from our origin, and throws `TooLongForModel` where kokoro-js would silently truncate.
5. **Reading runs on the main thread**, yielding between documents and pages. Only rendering gets a worker of ours. If huge books make the page stutter, move the readers into a worker later.
6. **Listen now uses one `<audio>` element** and swaps in the next part on `ended`. Every part ends with at least 0.32 s of silence, so the swap gap falls inside a pause. Media Session metadata gives phones lock-screen controls.
7. **Part sizes**: the first part of a job holds at most 75 s of audio, so listening starts sooner; later parts hold 120–240 s (target 180). Sizes come from word counts at 2.33 words per second at speed 0.9, measured on a whole novel (about 89,000 words in 10.6 hours).
8. **The sample book** is five of Aesop's fables in George Fyler Townsend's 1867 translation (public domain). Our script typesets them into a small PDF with running headers, page numbers, a footnote and a hyphenated line, so "Try a sample" shows off the PDF cleaning.
9. **Leading material**: anything before the first chapter becomes a chapter called "Opening pages", unticked when it has fewer than 150 words.
10. **Only the render worker writes to OPFS** (`createSyncAccessHandle` works in workers in every target browser). The main thread reads, lists and deletes.
11. **Two tabs**: a Web Lock per job stops a second tab rendering the same job.
12. **Running heads that change with the chapter.** The spec's header rule (the same text, digits masked, on 3 pages and a quarter of all pages) misses a chapter title used as a running head when a book has many chapters. Task 7 adds a second rule by position: a line slot used on 3 pages and a quarter of all pages whose text mostly repeats.

## Review Focus

1. Text with nothing to say (a dinkus such as "❦", a lone dash, stray symbols) must never reach the model; it becomes a pause. Test in Task 12.
2. A sentence with no usable punctuation and longer than the model takes must split at word boundaries with nothing cut off, even when the token estimate is wrong. Tests in Tasks 10 and 12.
3. A part interrupted while saving (tab closed, crash) must be rendered again on resume and never exported half-written. Test in Task 13.
4. The same book opened in a second tab while the first is still making it must show a message, not write the same files. Test in Task 19.
5. Storage that fills up mid-book, or a browser without OPFS (private windows), must give a clear message. Parts already saved stay exportable, and without OPFS the conversion runs in memory with a warning. Tests in Tasks 13 and 19.

## File map

```
src/config.ts                 site name, model id and revision, AdSense ids, source URL
src/lib/book/                 Book types, errors, readBook, front/back matter
src/lib/epub/                 zip, OPF package, DRM check, content → blocks, TOC, readEpub
src/lib/pdf/                  pdf.js adapter, lines, columns, furniture, paragraphs, chapters, extras, readPdf
src/lib/speech/               numbers, speech text rules, pauses, token counting, splitting
src/lib/plan/                 parts, jobs, estimates
src/lib/tts/                  voices, device choice, Kokoro loader
src/lib/audio/                PCM helpers, ADTS and MP3 frame parsing, Mediabunny encoder
src/lib/render/               renderPart, errors, worker protocol and client, job runner, storage check
src/lib/store/                JobStore in memory and in OPFS
src/lib/export/               MP4 boxes, M4B, ID3, CRC-32, stored ZIP, file names, exports
src/lib/player/               part player
src/workers/render.worker.ts  Kokoro, encoder and OPFS writes
src/components/               layout pieces, AdSlot, the converter (Svelte)
src/pages/                    converter pages, content pages, ads.txt, robots.txt
scripts/                      copy-runtime-assets, make-sample-book, make-voice-samples
tests/                        Vitest; tests/helpers holds fixture builders, fakes and the MP4 parser
e2e/                          Playwright: *.pages.spec.ts (fast) and convert.spec.ts (real model)
```

---

### Task 1: Scaffold the project

**Files:**
- Create: `package.json`, `astro.config.mjs`, `tsconfig.json`, `vitest.config.ts`, `playwright.config.ts`, `.nvmrc`, `LICENSE`, `NOTICE.md`, `README.md`, `src/config.ts`, `src/pages/index.astro`
- Modify: `.gitignore`
- Test: `tests/config.test.ts`

**Interfaces:**
- Produces `src/config.ts`:
  ```ts
  export const SITE_NAME = 'EPUB/PDF to Audiobook';
  export const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
  export const MODEL_REVISION = '1939ad2a8e416c0acfeecc08a694d14ef25f2231';
  export const ADSENSE = { client: '', slots: { belowTool: '', pageEnd: '', inArticle: '' } };
  export const SOURCE_URL = '';   // set when the owner publishes the source
  ```
- Produces npm scripts: `dev`, `build` (`astro build`; Task 18 adds the asset copy), `preview`, `check` (`astro check`), `test` (`vitest run`), `test:pages` (`playwright test --project=pages`), `test:convert` (`playwright test --project=convert`).
- `astro.config.mjs` sets `site: process.env.SITE_URL ?? 'https://epub-pdf-to-audiobook.pages.dev'`, `output: 'static'`, integrations `svelte()` and `sitemap()`. Pages read the site URL from `Astro.site`.

- [ ] **Step 1: Write the failing test** `tests/config.test.ts`:
  ```ts
  test('pins the model and leaves ads off', () => {
    expect(MODEL_ID).toBe('onnx-community/Kokoro-82M-v1.0-ONNX');
    expect(MODEL_REVISION).toMatch(/^[0-9a-f]{40}$/);
    expect(ADSENSE.client).toBe('');
  });
  ```
- [ ] **Step 2: Install and run.** Write `package.json` (`"name": "epub-pdf-to-audiobook"`, `"type": "module"`, `"license": "GPL-3.0-or-later"`, `"engines": { "node": ">=22" }`) and install the Tech Stack versions exactly, plus `@astrojs/check` and the newest `typescript` that `npm view @astrojs/check peerDependencies` accepts. Run `npx playwright install chromium`, then `npm test`. Expected: FAIL, `src/config` not found.
- [ ] **Step 3: Create the rest.** `src/config.ts`; `astro.config.mjs`; `tsconfig.json` extending `astro/tsconfigs/strict` and including `tests`, `scripts` and `e2e`; `vitest.config.ts` (`environment: 'node'`, `include: ['tests/**/*.test.ts']`, `testTimeout: 30_000`); `playwright.config.ts` with a `pages` project (Chromium, `testDir: 'e2e'`, `testMatch: '*.pages.spec.ts'`, `webServer: { command: 'npm run build && npm run preview -- --port 4321', url: 'http://localhost:4321', reuseExistingServer: true }`); a placeholder `src/pages/index.astro` with an `<h1>`; `.nvmrc` holding `22`; `.gitignore` additions (`.astro`, `.cache`, `test-results`, `playwright-report`, `e2e/.fixtures`, `public/ort`, `public/kokoro`); `LICENSE` with the text of https://www.gnu.org/licenses/gpl-3.0.txt; `NOTICE.md` listing each shipped dependency with the licence from its own `package.json` (kokoro-js, @huggingface/transformers, onnxruntime-web, phonemizer and the eSpeak NG it is built from, pdfjs-dist, mediabunny and both add-ons with the FFmpeg and LAME code inside them, fflate, htmlparser2, and the Kokoro-82M model); a three-line `README.md`.
- [ ] **Step 4: Run** `npm test`, `npm run build` and `npm run check`. Expected: 1 test passes, `dist/index.html` exists, 0 errors.
- [ ] **Step 5: Commit** `chore: scaffold Astro, Svelte, Vitest and Playwright`.

### Task 2: Design direction and mockup for the owner

**Files:**
- Create: `DESIGN.md`, `docs/mockup/index.html`

**Interfaces:**
- Produces: the colours, type, spacing and component looks that Tasks 20–22 follow.

- [ ] **Step 1: Choose the direction.** Invoke `website-design:web-design-system` (skip its UXKIN step if it needs a sign-in) and `frontend-design:frontend-design`. Write `DESIGN.md`: colours with their roles in light and dark (body text at least 4.5:1 on every background), a type scale on a system font stack or self-hosted fonts (no third-party font hosts), spacing, radius, the focus ring, and these components: drop zone, file button, chapter checklist, select, primary button, progress bar with part ticks, player bar, notice and alert, ad frame.
- [ ] **Step 2: Build the mockup.** `docs/mockup/index.html` is one self-contained file that makes no network requests. It shows four desktop frames and a 375 px version of the first. (a) Home: the drop zone with "Try a sample", an ad frame below the tool. (b) After a PDF is read: cover, editable title and author, "312 pages · about 9 h 40 min of audio", the chapter checklist with front matter unticked, "What will be read" with two struck-through lines labelled "running header" and "page number", voice with "▶ Hear it", speed, format, "About 1 h 55 min on this computer.", and Make audiobook. (c) Rendering: progress bar, part ticks, Listen now, Pause, time left, "Keep this tab open. A sleeping laptop stops the work." (d) A guide page with an in-article ad frame. Follow the spec's sketch and its plain copy.
- [ ] **Step 3: Look at it.** Open the file in the built-in browser and take screenshots at desktop width and at 375 px. Expected: all frames render, nothing overflows at 375 px, and the console shows no errors.
- [ ] **Step 4: Commit** `docs: add the design direction and mockup`.
- [ ] **Step 5: Send it to the owner.** Use SendUserFile (`display: 'render'`) with the caption "This is the look I'm proposing for the site. Tell me what to change, or say it looks right." Add the ledger line `Task 2: mockup sent; Tasks 20–22 wait for the owner's OK`. Go on with Task 3 without waiting.

### Task 3: Book types, the EPUB package and the DRM check

**Files:**
- Create: `src/lib/book/types.ts`, `src/lib/book/errors.ts`, `src/lib/epub/zip.ts`, `src/lib/epub/package.ts`, `src/lib/epub/drm.ts`, `tests/helpers/epub-fixture.ts`
- Test: `tests/epub/package.test.ts`, `tests/epub/drm.test.ts`

**Interfaces:**
- Produces `src/lib/book/types.ts`:
  ```ts
  export type Block = { kind: 'heading'; text: string } | { kind: 'paragraph'; text: string } | { kind: 'sceneBreak' };
  export interface Chapter { title: string; matter: boolean; blocks: Block[] }  // matter: front or back matter, unticked by default
  export interface Cover { bytes: Uint8Array; mimeType: 'image/jpeg' | 'image/png' }
  export type DropReason = 'header' | 'footer' | 'page-number' | 'footnote' | 'note-marker' | 'caption' | 'table' | 'equation';
  export interface PreviewLine { text: string; dropped?: DropReason }
  export interface Book {
    source: 'epub' | 'pdf'; title: string; author: string; language: string;  // '' when unknown
    cover?: Cover; chapters: Chapter[];
    pageCount?: number;            // PDFs only
    pdfPreview?: PreviewLine[][];  // PDFs only: the first three pages with text, in reading order
  }
  ```
- Produces `src/lib/book/errors.ts`: `type BookErrorCode = 'drm' | 'pdf-password' | 'pdf-no-copy' | 'pdf-scanned' | 'unreadable' | 'empty'` and `class BookError extends Error { readonly code: BookErrorCode }`, whose message is `BOOK_ERROR_MESSAGES[code]`: the three refusal messages from Global Constraints for `drm`, `pdf-no-copy` and `pdf-scanned`; "This PDF is locked with a password, so we can't read it." for `pdf-password`; "We couldn't read this file. It may be damaged, or it may not be an EPUB or PDF." for `unreadable`; "We couldn't find any text to read in this file." for `empty`.
- Produces `openZip(bytes: Uint8Array): ZipReader` with `interface ZipReader { names: string[]; read(path: string): Uint8Array | undefined; text(path: string): string | undefined }`. `read` tries the exact path, then a case-insensitive match, and inflates only that entry (fflate `unzipSync(bytes, { filter })`), so images are never inflated unless asked for. Non-zip bytes throw `BookError('unreadable')`.
- Produces `readPackage(zip: ZipReader): EpubPackage`:
  ```ts
  export interface ManifestItem { id: string; href: string; mediaType: string; properties: string[] }  // href: zip path, resolved against the OPF folder, URI-decoded
  export interface SpineItem { href: string; linear: boolean }
  export interface EpubPackage { opfPath: string; version: 2 | 3; title: string; author: string; language: string;
    manifest: Map<string, ManifestItem>; spine: SpineItem[]; navHref?: string; ncxHref?: string; cover?: Cover }
  ```
- Produces `assertNoDrm(zip: ZipReader): void`.
- Produces the test helper `makeEpub(f: EpubFixture): Uint8Array`, built with fflate `zipSync`, with `mimetype` first and stored:
  ```ts
  interface EpubFixture { version?: 2 | 3; title?: string; language?: string;
    creators?: { name: string; role?: string; refinesRole?: string }[];
    docs: { href: string; body: string; linear?: boolean; bodyType?: string }[];
    nav?: TocFixture[]; ncx?: TocFixture[]; cover?: { bytes: Uint8Array; mediaType: string; style: 'epub3' | 'epub2' };
    files?: Record<string, string | Uint8Array> }
  interface TocFixture { label: string; href: string; children?: TocFixture[] }
  ```

- [ ] **Step 1: Write the failing tests.**
  `package.test.ts`:
  - reads title "Test Book", author "Ann Lee" and language "en" from an EPUB 3 fixture;
  - creators Ann Lee (role aut), Bo Chen (no role), Cy Dee (EPUB 2 `opf:role="ill"`) and Di Eve (EPUB 3 refines role `ill`) → author "Ann Lee & Bo Chen";
  - manifest href `Text/Chapter%201.xhtml` in `OEBPS/content.opf` → spine href `OEBPS/Text/Chapter 1.xhtml`;
  - spine order is kept, and `linear="no"` gives `linear: false`;
  - cover: an EPUB 3 `properties="cover-image"` JPEG comes back with its bytes and `image/jpeg`; an EPUB 2 `<meta name="cover" content="img1"/>` PNG is found; a GIF cover gives `undefined`;
  - `navHref` comes from `properties="nav"`, `ncxHref` from `media-type="application/x-dtbncx+xml"`;
  - non-zip bytes, and a zip without `META-INF/container.xml`, throw `BookError` with code `'unreadable'`.
  `drm.test.ts`:
  - encryption.xml entries under `http://www.idpf.org/2008/embedding` and `http://ns.adobe.com/pdf/enc#RC` → no throw;
  - an `EncryptedData` with `http://www.w3.org/2001/04/xmlenc#aes128-cbc` on `OEBPS/ch1.xhtml` → `BookError` code `'drm'` with the exact DRM message;
  - each of `META-INF/rights.xml`, `META-INF/sinf.xml` and `META-INF/license.lcpl` → `'drm'`.
- [ ] **Step 2: Run** `npx vitest run tests/epub`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** Parse container.xml, the OPF and encryption.xml with htmlparser2 `parseDocument(text, { xmlMode: true })` and `DomUtils`, matching element names without their namespace prefix (`dc:title` and `title` both count). Authors are `dc:creator` elements with no role or role `aut`, from the EPUB 2 `opf:role` attribute or an EPUB 3 `<meta refines="#id" property="role">`, joined with " & ". Any `EncryptedData` whose `EncryptionMethod` algorithm is not one of the two font-obfuscation URIs means DRM.
- [ ] **Step 4: Run** `npx vitest run tests/epub` and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: read EPUB packages and refuse DRM`.

### Task 4: EPUB content documents to blocks

**Files:**
- Create: `src/lib/epub/content.ts`
- Test: `tests/epub/content.test.ts`

**Interfaces:**
- Consumes: `Block` (Task 3).
- Produces `readContentDocument(xhtml: string): ContentDocument` with `interface ContentDocument { blocks: Block[]; anchors: Map<string, number>; epubTypes: string[]; firstHeading?: string }`. `anchors` maps every element id to the index of the first block that starts at or after that element. `epubTypes` holds the `epub:type` values on `<body>` and its top-level `<section>` elements.

Rules: parse with htmlparser2 in HTML mode. `h1`–`h6` become headings. `p`, `li`, `dt`, `dd`, and `div` or `section` elements with direct text of their own become paragraphs; the contents of `blockquote` follow the same rules. Text is concatenated with whitespace collapsed; `<br>` and NBSP become spaces. Dropped with their contents: `script`, `style`, `img`, `svg`, `math`, `figure` (with its `figcaption`), `table`, `nav`, and any element whose `epub:type` or `role` marks a note reference, footnote, endnote, rearnote, a notes section or a page break (`noteref`, `footnote`, `endnote`, `rearnote`, `footnotes`, `endnotes`, `rearnotes`, `pagebreak`, `doc-noteref`, `doc-footnote`, `doc-endnote`, `doc-endnotes`, `doc-pagebreak`). A `<sup>` holding only digits or `*†‡§¶` that sits inside or wraps a link is dropped too. An `<hr>`, or a paragraph made only of `*`, `•`, `·`, `⁂`, `~`, `#`, `❦` and spaces, becomes `sceneBreak`. Empty paragraphs are skipped.

- [ ] **Step 1: Write the failing tests**, one per row:

  | body markup | expected blocks |
  |---|---|
  | `<h1>Chapter One</h1><p>It was a <em>bright</em> cold day.</p>` | heading "Chapter One", paragraph "It was a bright cold day." |
  | `<p>Line one<br/>line   two</p>` | paragraph "Line one line two" |
  | `<p>Hello<a epub:type="noteref" href="#n1">1</a> world.</p><aside epub:type="footnote" id="n1"><p>Note.</p></aside>` | paragraph "Hello world." |
  | `<p>Hello<a href="notes.xhtml#n1"><sup>1</sup></a> world.</p>` | paragraph "Hello world." |
  | `<p>A</p><hr/><p>B</p>` | paragraph "A", sceneBreak, paragraph "B" |
  | `<p class="c">* * *</p>`, and separately `<p>⁂</p>` | one sceneBreak each |
  | `<p>Hi<span epub:type="pagebreak" id="p5" title="5"/> there</p>` | paragraph "Hi there" |
  | `<figure><img src="a.jpg"/><figcaption>Map</figcaption></figure><table><tr><td>x</td></tr></table><p>After</p>` | paragraph "After" |
  | `<ul><li>One</li><li>Two</li></ul><blockquote><p>Quoted.</p></blockquote>` | paragraphs "One", "Two", "Quoted." |
  | `<div>Loose <span>text</span></div>` | paragraph "Loose text" |
  | `<p>a&nbsp;b&mdash;c&#8217;s</p>` | paragraph "a b—c’s" |
  | `<p>one<p>two` (unclosed) | paragraphs "one", "two" |

  Also: `<p>a</p><p>b</p><p>c</p><h2 id="c2">Two</h2>` → `anchors.get('c2') === 3`; `<a id="x"></a><p>d</p>` → `x` points at "d"; `<body epub:type="frontmatter"><section epub:type="copyright-page">` → `epubTypes` `['frontmatter', 'copyright-page']`; `firstHeading` is the first heading's text.
- [ ] **Step 2: Run** `npx vitest run tests/epub/content.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `content.ts`.
- [ ] **Step 4: Run** the test file and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: turn EPUB documents into blocks`.

### Task 5: EPUB chapters, front and back matter, and readBook

**Files:**
- Create: `src/lib/epub/toc.ts`, `src/lib/book/matter.ts`, `src/lib/epub/read-epub.ts`, `src/lib/book/read-book.ts`
- Test: `tests/epub/toc.test.ts`, `tests/book/matter.test.ts`, `tests/epub/read-epub.test.ts`, `tests/book/read-book.test.ts`

**Interfaces:**
- Consumes: `openZip`, `readPackage`, `assertNoDrm` (Task 3); `readContentDocument` (Task 4).
- Produces:
  - `parseNav(xhtml: string, navHref: string): TocEntry[]` and `parseNcx(xml: string, ncxHref: string): TocEntry[]`, with `interface TocEntry { title: string; href: string; fragment?: string }`. Entries are flattened depth first in document order, hrefs resolved against the nav or NCX file. Only `<nav epub:type="toc">` counts.
  - `isMatter(title: string, epubTypes?: string[]): boolean`, shared with the PDF reader.
  - `readEpub(bytes: Uint8Array): Promise<Book>`.
  - `readBook(bytes: Uint8Array, fileName: string, deps?: ReadDeps): Promise<Book>` with `interface ReadDeps { loadPdfjs?: () => Promise<PdfjsLib>; renderCover?: boolean }`. `PdfjsLib` comes in Task 6; until Task 8 adds the PDF branch, a PDF throws `BookError('unreadable')`. Bytes starting `PK\x03\x04` go to `readEpub`, `%PDF-` within the first 1,024 bytes to the PDF reader, anything else is `'unreadable'`. A book whose chapters hold no heading or paragraph throws `'empty'`. A book with no title takes the file name without its extension.

`isMatter` is true when the title, lowercased with surrounding punctuation and a leading "the " removed, matches
`/^(cover|title page|half title|copyright( page)?|contents|table of contents|dedication|acknowledge?ments|index|notes|endnotes|footnotes|about the authors?|(also|other books|books) by .+)$/`, or when `epubTypes` includes cover, titlepage, halftitlepage, copyright-page, toc, dedication, acknowledgments, index, endnotes, footnotes or rearnotes.

Chapter rules: use the nav (EPUB 3), else the NCX. Keep entries whose document is in the linear spine. The TOC is usable when at least two entries remain, or when the linear spine has a single document. Each entry is a boundary at (spine position, `anchors.get(fragment) ?? 0`); boundaries are sorted by position and duplicates dropped. Content before the first boundary becomes "Opening pages", which is matter when it has fewer than 150 words. Without a usable TOC, each linear spine document is a chapter named by its first heading, or `Section ${n}`. A chapter's `matter` is `isMatter(title, epubTypes of its first document)`. Chapters with no heading or paragraph are dropped. Yield to the event loop (`await new Promise(r => setTimeout(r))`) between spine documents.

- [ ] **Step 1: Write the failing tests.**
  - toc: a nested nav `<ol>` gives its entries in order with resolved hrefs and fragments; a `landmarks` nav is ignored; nested NCX `navPoint`s give their entries in order.
  - matter: true for "Copyright", "Table of Contents", "Acknowledgements", "Also by Jane Doe", "About the Author" and `epubTypes` `['dedication']`; false for "Chapter 1", "The Cover Story" and "Notes from Underground".
  - read-epub:
    - three documents with a nav → three chapters with the nav titles and the right blocks;
    - a nav entry `ch2.xhtml#part2` → a chapter that starts at that heading, partway through `ch2.xhtml`;
    - an entry for a `linear="no"` document is ignored, and that document's text appears nowhere;
    - an EPUB 2 with only an NCX → chapters from the NCX;
    - no nav and no NCX → one chapter per document named by its first heading, and "Section 2" for a document without one;
    - "Copyright" and "Acknowledgements" chapters have `matter: true`, "Chapter 1" has `false`;
    - a cover-image JPEG becomes `book.cover`;
    - TOC entries listed out of spine order come out in spine order;
    - a DRM fixture rejects with code `'drm'`.
  - read-book: EPUB bytes → `source: 'epub'`; random bytes → `'unreadable'`; an EPUB whose documents hold only images → `'empty'`; an EPUB with an empty `dc:title`, read as `My Book.epub` → title "My Book".
- [ ] **Step 2: Run** `npx vitest run tests/epub tests/book`. Expected: FAIL.
- [ ] **Step 3: Implement** the four files.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: build chapters from EPUB tables of contents`.

### Task 6: The PDF source, lines and columns

**Files:**
- Create: `src/lib/pdf/types.ts`, `src/lib/pdf/source.ts`, `src/lib/pdf/lines.ts`, `src/lib/pdf/columns.ts`, `tests/helpers/pdf-fixture.ts`, `tests/helpers/pdfjs-node.ts`
- Test: `tests/pdf/source.test.ts`, `tests/pdf/lines.test.ts`, `tests/pdf/columns.test.ts`

**Interfaces:**
- Consumes: `BookError`, `Cover` (Task 3).
- Produces `src/lib/pdf/types.ts`:
  ```ts
  export type PdfjsLib = typeof import('pdfjs-dist');
  export interface TextRun { text: string; x: number; y: number; width: number; size: number; bold: boolean }  // PDF units, y up from the page bottom
  export interface PageText { pageNumber: number; width: number; height: number; runs: TextRun[] }
  export interface OutlineEntry { title: string; page?: number; depth: number }  // page is 1-based
  export interface PdfSource { pageCount: number; title: string; author: string; language: string; outline: OutlineEntry[];
    page(n: number): Promise<PageText>; renderCover?(): Promise<Cover | undefined> }
  export interface Line { text: string; x: number; y: number; width: number; size: number; bold: boolean;
    page: number; column: number; runCount: number; maxGap: number; markers: string[] }
  ```
  `column` is -1 for a line that crosses a gutter. `maxGap` is the widest gap between the line's runs. `markers` holds superscript note markers taken out of `text`.
- Produces `openPdf(bytes: Uint8Array, pdfjs: PdfjsLib, opts?: { renderCover?: boolean }): Promise<PdfSource>`. A `PasswordException` → `BookError('pdf-password')`. A file whose security handler pdf.js doesn't know, as DRM schemes use, → `'drm'`; find the error message pdf.js 6.5 gives for that (in `CipherTransformFactory`) and match it. Any other load failure → `'unreadable'`. When `getPermissions()` is not null and includes neither `PermissionFlag.COPY` (16) nor `PermissionFlag.COPY_FOR_ACCESSIBILITY` (512) → `'pdf-no-copy'`. Runs come from `getTextContent()`: `x = transform[4]`, `y = transform[5]`, `size = Math.hypot(transform[2], transform[3])`; empty strings and rotated runs (non-zero `transform[1]`) are skipped. `bold` is true when the font's name, `page.commonObjs.get(item.fontName).name`, matches `/bold|black|heavy|semibold|demi/i`. Fonts reach `commonObjs` only through `page.getOperatorList()`, so call it only on pages whose text uses a font not seen before; a book uses a handful of fonts. Title and author come from `getMetadata().info`, language from `info.Language`. The outline is flattened with depth, each destination resolved to a page through `getDestination` and `getPageIndex`.
- Produces `buildLines(runs: TextRun[], pageNumber: number): Line[]`, top to bottom. A run joins a line when its baseline is within half the line's font size. Runs are ordered by x and joined with a space when the gap is over 0.15 × size and neither side already has one. A run smaller than 0.75 × the line's size, raised at least 0.25 × size, and holding only digits or `*†‡§¶`, is left out of `text` and kept in `markers`.
- Produces `orderColumns(lines: Line[], pageWidth: number): Line[]`. It finds up to two gutters (x-ranges at least 12 units wide, between 20% and 80% of the page width, crossed by fewer than 10% of the lines), sets `column`, and returns reading order: lines crossing a gutter above the columns, then each column top to bottom, then crossing lines below.
- Produces test helpers. `makePdf(spec: PdfFixture): Promise<Uint8Array>` uses pdf-lib with Times-Roman and Times-Bold, builds the outline with pdf-lib's low-level `context.obj` dictionaries, sets `/Lang` on the catalog, and gives `image: true` pages only an embedded PNG. `pdfjsNode(): Promise<PdfjsLib>` loads `pdfjs-dist/legacy/build/pdf.mjs` with the legacy worker path set.
  ```ts
  interface PdfFixture { title?: string; author?: string; lang?: string; outline?: { title: string; page: number }[];
    pages: { width?: number; height?: number; image?: boolean;
      texts?: { text: string; x: number; y: number; size?: number; bold?: boolean }[] }[] }
  ```
  Pages default to 400 × 600. pdf-lib's standard fonts only encode WinAnsi characters, so fixtures avoid characters such as ∑.

- [ ] **Step 1: Write the failing tests.**
  - lines: runs "Hel" and "lo" 0.05 × size apart → "Hello"; "Hello" and "world" 0.3 × size apart → "Hello world"; runs given right to left come out in x order; a 7-unit "12" raised 3 units inside a 10-unit line → `text` without it and `markers` `['12']`.
  - columns: a page with two columns and a title across both → the title first with `column` -1, then the left column's lines, then the right's; three columns → columns 0, 1 and 2 in order; one column → every line in column 0.
  - source (pdf-lib fixtures through the legacy build): runs carry the drawn text and size (±0.1); Times-Bold runs have `bold: true`; an outline fixture → `[{ title: 'Part A', page: 1, depth: 0 }, { title: 'Part B', page: 3, depth: 0 }]`; the info title and author and `/Lang` come through; a fake pdf.js whose document reports permissions `[4]` → `'pdf-no-copy'`, while `[16]`, `[512]` and `null` open; a fake `getDocument` rejecting with `{ name: 'PasswordException' }` → `'pdf-password'`, and with the unknown-security-handler message → `'drm'`; random bytes → `'unreadable'`.
- [ ] **Step 2: Run** `npx vitest run tests/pdf`. Expected: FAIL.
- [ ] **Step 3: Implement** the four source files and both helpers.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: extract positioned lines and columns from PDFs`.

### Task 7: PDF page furniture, footnotes, paragraphs and headings

**Files:**
- Create: `src/lib/pdf/stats.ts`, `src/lib/pdf/furniture.ts`, `src/lib/pdf/paragraphs.ts`, `tests/helpers/pdf-lines.ts` (a `line(text, opts)` builder)
- Test: `tests/pdf/furniture.test.ts`, `tests/pdf/paragraphs.test.ts`

**Interfaces:**
- Consumes: `Line` (Task 6); `Block`, `DropReason` (Task 3).
- Produces:
  - `docStats(pages: Line[][]): DocStats` with `interface DocStats { bodySize: number; lineGap: number }`: the median run size weighted by text length, and the median baseline step between consecutive body-size lines in one column.
  - `markFurniture(pages: { lines: Line[]; height: number }[], stats: DocStats): Map<Line, DropReason>`.
  - `toBlocks(pages: Line[][], stats: DocStats): PdfBlock[]` with `type PdfBlock = Block & { page: number; size?: number }`. `pages` hold the lines left after furniture, in reading order. Headings carry their `size`.

Starting numbers. Tune them against the fixtures and ledger every change:
- Margin zones are the top and bottom 10% of the page. A line at least 1.25 × body size is never furniture.
- Headers and footers (`'header'` at the top, `'footer'` at the bottom): (a) a margin line whose key (lowercased; digits and whole-word roman numerals replaced by `#`; spaces collapsed) appears on at least 3 pages and on at least 25% of pages; (b) every line in a slot (zone, baseline rounded to 2 units, size rounded to 0.5) used on at least 3 pages and 25% of pages whose lines have no more distinct keys than half the slot's pages. Rule (b) catches chapter titles used as running heads; its key count keeps it from taking the first body line of every page when the top margin is small.
- Page numbers: margin lines matching `/^(page\s+)?(\d+|[ivxlcdm]+)$/i` → `'page-number'`.
- Footnotes: the run of lines at the foot of the body area, below the last body-size line, each at most 0.85 × body size → `'footnote'`.
- A new paragraph starts at a baseline gap over 1.4 × `lineGap`; at a first-line indent of 0.8 to 6 × size from the column's left edge; or when the previous line ends a sentence and stops more than 15% of the column width short of its right edge.
- Split words: a line ending in `-`, U+00AD or U+2010, followed by a line starting in lowercase, joins without the hyphen or a space. Followed by an uppercase start, it keeps the hyphen and adds no space ("Jean-" + "Paul" → "Jean-Paul").
- A heading is a line at least 1.25 × body size, or a line that is all bold, at most 12 words long and a paragraph on its own. Adjacent heading lines of the same size merge with a space.
- A paragraph carries across a page or column break when it doesn't end in `.`, `!`, `?`, `…`, `:`, or a closing quote or bracket.

- [ ] **Step 1: Write the failing tests.**
  - furniture: "THE TEST NOVEL" at the top of pages 2, 4 and 6 and "A Chapter Title" in the same place on pages 3 and 5 of six → `'header'`; "Page 3 of 10"-style lines at the bottom of every page → `'footer'`; a bare "17" and a bare "xii" at the bottom → `'page-number'`; a 24-unit "IV" near the top → kept; a top line repeated on 2 pages of 10 → kept; body text whose first line sits inside the top tenth of every page → kept; 8-unit lines at the foot under 11-unit body text → `'footnote'`; an 8-unit line mid-page → kept.
  - paragraphs: "won-" + "derful" → "wonderful"; "Jean-" + "Paul" → "Jean-Paul"; indented lines start paragraphs; a 1.6 × gap starts one; page 1 ending "the clocks were" and page 2 starting "striking thirteen." → one paragraph; an 18-unit line → a heading with `size: 18`; a bold 11-unit "A New Beginning" alone → a heading; a bold word inside a body line → no heading; a short last line ending in "." followed by a flush-left line → two paragraphs.
- [ ] **Step 2: Run** `npx vitest run tests/pdf`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the three files.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: drop PDF page furniture and rebuild paragraphs`.

### Task 8: PDF chapters, readPdf and the sample book

**Files:**
- Create: `src/lib/pdf/chapters.ts`, `src/lib/pdf/extras.ts`, `src/lib/pdf/read-pdf.ts`, `src/lib/pdf/pdfjs-browser.ts`, `scripts/make-sample-book.mjs`, `samples/five-fables.txt`, `samples/README.md`, `public/sample/five-fables.pdf`
- Modify: `src/lib/book/read-book.ts` (the PDF branch: `openPdf(bytes, await deps.loadPdfjs(), { renderCover })`, then `readPdf`)
- Test: `tests/pdf/chapters.test.ts`, `tests/pdf/read-pdf.test.ts`, `tests/pdf/sample-book.test.ts`

**Interfaces:**
- Consumes: Tasks 3 and 5 (`isMatter`, `readBook`), Task 6, Task 7.
- Produces:
  - `readPdf(source: PdfSource): Promise<Book>`.
  - `chaptersFor(blocks: PdfBlock[], outline: OutlineEntry[], pageCount: number): Chapter[]`.
  - `markExtras(lines: Line[], stats: DocStats): Map<Line, DropReason>` for captions, tables and equations.
  - `loadPdfjs(): Promise<PdfjsLib>` for the browser: imports `pdfjs-dist` and sets `GlobalWorkerOptions.workerSrc` from `pdfjs-dist/build/pdf.worker.min.mjs?url`.
  - With `renderCover`, `openPdf` gains `renderCover()`: page 1 rendered about 600 px wide on a canvas, then `canvas.toBlob('image/jpeg', 0.85)`. Any failure gives `undefined`, never an error.

Rules:
- Scanned: more than half the pages carry fewer than 20 characters, or the file has no text at all → `'pdf-scanned'`.
- Chapters, in order of preference. (1) Outline entries that have a page, in page order. Each starts at the first block on its page whose text begins with the entry's title (case-insensitive), else at the first block on that page. (2) The largest heading size, rounded to 0.5, that appears on more than one page. Each heading of that size starts a chapter named by its text, and adjacent chapter-size headings merge into one title joined by ": ". (3) 20-page ranges named "Pages 1–20", "Pages 21–40" and so on, with an en dash, the last ending at the last page. Content before the first chapter becomes "Opening pages", as in Task 5. `matter` comes from `isMatter(title)`.
- Metadata: the title is the info title without a leading "Microsoft Word - " or a trailing `.docx`, `.doc`, `.pdf` or `.indd`; else the largest line on the first page with text, up to 120 characters; else ''. Author and language come from the source.
- Extras: a paragraph starting `/^(figure|fig\.|table|chart|plate|illustration)\s*\d+/i` → `'caption'`; three or more consecutive lines each with at least 3 runs and a gap over 2 × size → `'table'`; a line containing one of `= + × ÷ ± < > ≤ ≥ ∑ ∫ √` whose letters make up under 40% of its non-space characters → `'equation'`.
- `pdfPreview`: the first three pages with text, every line in reading order; dropped lines carry their reason, and removed markers appear as `'note-marker'` lines.
- `pageCount` is the page count. Yield to the event loop between pages.
- The sample: five fables in George Fyler Townsend's translation (1867), copied from Project Gutenberg ebook #21 without the Gutenberg header, footer or licence: "The Fox and the Grapes", "The Lion and the Mouse", "The Hare and the Tortoise", "The Shepherd's Boy and the Wolf" and "The North Wind and the Sun". `samples/README.md` says where the text came from and that it is in the public domain. The script typesets 360 × 540-unit pages with pdf-lib: a title page ("Five Fables from Aesop" in Times-Bold 22, "Translated by George Fyler Townsend" in Times-Roman 12); each fable starting a new page with its title in Times-Bold 15; body text in Times-Roman 11 with first-line indents and greedy line wrapping; a running header, "FIVE FABLES FROM AESOP" in 8.5, at the top of every page after the title page; centred page numbers in 9 at the foot; one footnote in 8, written for the site, with a raised marker in the body; and one word hyphenated across a line break. Info Title "Five Fables from Aesop", Author "Aesop". The PDF is committed.

- [ ] **Step 1: Write the failing tests.**
  - chapters: outline [Part A → page 1, Part B → page 3] → chapters "Part A" and "Part B", split at page 3; 18-unit headings on two different pages → two chapters; 45 pages with no headings or outline → "Pages 1–20", "Pages 21–40", "Pages 41–45"; adjacent 18-unit headings "CHAPTER 1" and "The Beginning" → one chapter titled "CHAPTER 1: The Beginning".
  - read-pdf (fixtures through `openPdf` and the legacy build):
    - four image-only pages → `'pdf-scanned'` with the exact message;
    - a six-page novel fixture (running headers, page numbers, indented paragraphs, "Chapter One" and "Chapter Two" in bold 18, "won-"/"derful", a paragraph crossing a page) → chapters "Chapter One" and "Chapter Two"; no block contains the header text or a lone number; one block contains "wonderful"; the crossing paragraph is a single block;
    - a two-column fixture → the left column's text comes before the right's;
    - a footnote fixture → neither the note nor its marker appears in any block;
    - a fixture with "Figure 3. A chart", a three-row grid and "E = mc² × 2" → none of them in the blocks, and the preview shows them as `'caption'`, `'table'` and `'equation'`;
    - info title "Microsoft Word - Report.docx" → title "Report".
  - sample-book: `readBook` on `public/sample/five-fables.pdf` (Node pdf.js) → title "Five Fables from Aesop"; chapter titles `['Opening pages', 'The Fox and the Grapes', 'The Lion and the Mouse', 'The Hare and the Tortoise', "The Shepherd's Boy and the Wolf", 'The North Wind and the Sun']`, with "Opening pages" as matter; no block contains "FIVE FABLES FROM AESOP" or a bare number; the footnote's text appears in no block; the hyphenated word appears whole.
- [ ] **Step 2: Run** `npx vitest run tests/pdf`. Expected: FAIL.
- [ ] **Step 3: Implement.** Fetch the Gutenberg text once, commit the five fables in `samples/five-fables.txt`, then run `node scripts/make-sample-book.mjs`.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: find PDF chapters and add the sample book`.

### Task 9: Speech text rules

**Files:**
- Create: `src/lib/speech/numbers.ts`, `src/lib/speech/normalize.ts`
- Test: `tests/speech/numbers.test.ts`, `tests/speech/normalize.test.ts`

**Interfaces:**
- Produces `toSpeechText(text: string, kind: 'heading' | 'paragraph'): string`, `cardinal(n: number): string` (0 to 999,999,999,999, written like "twenty-one"), `ordinal(n: number): string`, `yearWords(y: number): string` and `ACRONYMS`.

- [ ] **Step 1: Find out what kokoro-js already normalizes.** Read `normalize_text` and its helpers in `node_modules/kokoro-js/dist/kokoro.js` and write a ledger line with what you find. Expected: it expands Dr., Mr., Ms. and Mrs., splits four-digit numbers and times, reads $ and £ amounts and decimals, and turns digit-hyphen-digit into "to", leaving digits for eSpeak. Our rules turn these into words first, so the result doesn't hang on those internals.
- [ ] **Step 2: Write the failing tests.**
  numbers: `cardinal(0)` "zero", `cardinal(21)` "twenty-one", `cardinal(1250)` "one thousand two hundred fifty", `cardinal(3_000_017)` "three million seventeen"; `ordinal(1)` "first", `ordinal(12)` "twelfth", `ordinal(21)` "twenty-first", `ordinal(100)` "one hundredth"; `yearWords(1984)` "nineteen eighty-four", `yearWords(1900)` "nineteen hundred", `yearWords(1905)` "nineteen oh five", `yearWords(2000)` "two thousand", `yearWords(2005)` "two thousand five", `yearWords(2026)` "twenty twenty-six".
  normalize (kind `paragraph` unless the row says heading):

  | input | output |
  |---|---|
  | `Mr. Smith and Mrs. Jones met Dr. Watson.` | `Mister Smith and Missus Jones met Doctor Watson.` |
  | `He lived on Baker St. near St. Paul’s.` | `He lived on Baker Street near Saint Paul's.` |
  | `See No. 5, p. 12 and pp. 14–16.` | `See Number 5, page 12 and pages 14 to 16.` |
  | `Cats vs. dogs, e.g. Rex, i.e. a dog.` | `Cats versus dogs, for example Rex, that is a dog.` |
  | `Fig. 3 in Ch. 2 of Vol. 1` | `Figure 3 in Chapter 2 of Volume 1` |
  | heading `Chapter XIV` | `Chapter 14` |
  | heading `XIV. The Storm` | `14. The Storm` |
  | heading `IV` | `4` |
  | heading `I Remember` | `I Remember` |
  | `Chapter XIV` | `Chapter XIV` |
  | `In 1984, he was 39.` | `In nineteen eighty-four, he was 39.` |
  | `The 1960s, 2005 and 2026` | `The nineteen sixties, two thousand five and twenty twenty-six` |
  | `the 21st, 2nd and 100th` | `the twenty-first, second and one hundredth` |
  | `It cost $3.50, £20 and $1 million.` | `It cost three dollars and fifty cents, twenty pounds and one million dollars.` |
  | `$1, $0.99 and $1,250` | `one dollar, ninety-nine cents and one thousand two hundred fifty dollars` |
  | `45% and 3.5%` | `forty-five percent and three point five percent` |
  | `At 10:30, 7:05 p.m. and 10:00` | `At ten thirty, seven oh five p m and ten o'clock` |
  | `From 1914–1918, ages 3-5` | `From nineteen fourteen to nineteen eighteen, ages 3 to 5` |
  | `Studies agree [12]. Others differ [3–5].` | `Studies agree. Others differ.` |
  | `Visit https://example.com/a or www.example.org.` | `Visit link or link.` |
  | `“Hello,” she said -- quietly... ‘fine’. . .` | `"Hello," she said—quietly… 'fine'…` |
  | `IT WAS a cold day at the FBI and NASA` | `it was a cold day at the FBI and NASA` |
  | `Henry VIII and WORLD WAR II` | `Henry VIII and world war II` |
  | heading `CHAPTER XIV` | `chapter 14` |
  | `ﬁne ﬂow, won­derful` | `fine flow, wonderful` |
  | `Great 😀 day` | `Great day` |
- [ ] **Step 3: Run** `npx vitest run tests/speech`. Expected: FAIL.
- [ ] **Step 4: Implement**, applying the rules in this order:
  1. Expand the ligatures ﬀ ﬁ ﬂ ﬃ ﬄ ﬅ ﬆ; remove soft hyphens and zero-width characters; NBSP becomes a space; remove `\p{Extended_Pictographic}`.
  2. Remove bracketed citation numbers with the space before them.
  3. URLs become "link", leaving trailing punctuation in place.
  4. Curly quotes become straight; `\s*--\s*` and a spaced en dash between words become "—"; "..." and ". . ." become "…".
  5. Abbreviations: St. is "Saint" before a capitalised word and "Street" after one; No., p., pp. and Ch. expand only before a number.
  6. Roman numerals, in headings only: after Chapter, Part, Book, Volume, Section, Act or Scene; as the whole heading; or at its start before "." or ":".
  7. Money, percentages, times, number ranges, ordinals, then years (1100–2099 standing alone, with an optional "s").
  8. Words of two or more capitals are lowercased, except those in `ACRONYMS = ['AI','BBC','CEO','CIA','DNA','EU','FBI','ID','NASA','NATO','OK','TV','UK','UN','USA']` and valid Roman numerals (`/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/`), which are left for the phonemizer.
  9. Collapse spaces and trim.
- [ ] **Step 5: Run** `npx vitest run tests/speech` and `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: add speech text rules`.

### Task 10: Sentence and clause splitting

**Files:**
- Create: `src/lib/speech/pauses.ts`, `src/lib/speech/tokens.ts`, `src/lib/speech/split.ts`
- Test: `tests/speech/tokens.test.ts`, `tests/speech/split.test.ts`

**Interfaces:**
- Produces:
  - `PAUSE = { afterHeading: 0.9, afterParagraph: 0.55, afterChapter: 2.2, sceneBreak: 1.2, afterSentence: 0.32, afterClause: 0.18 } as const` and `TOKEN_TARGET = 400`.
  - `countPhonemeTokens(text: string): Promise<number>`: `phonemize(text, 'en-us')` from `phonemizer`, joined with spaces, counted in code points.
  - `sentences(text: string): string[]`: `new Intl.Segmenter('en', { granularity: 'sentence' })`, trimmed, empties dropped.
  - `interface Chunk { text: string; pauseAfter: number }` and `splitForModel(text: string, countTokens: (t: string) => Promise<number>, target = TOKEN_TARGET): Promise<Chunk[]>`.
  - `splitFiner(text: string, level: 0 | 1 | 2): string[]`: level 0 splits after `;`, `:` and `—`; level 1 after commas; level 2 at the word boundary nearest the middle.

Behaviour: a sentence of 200 characters or fewer is taken to be under the target without counting. A longer sentence that is over the target splits at level 0, then 1, then 2, recursively; adjacent pieces merge back together while they stay under the target. `pauseAfter` is `PAUSE.afterSentence` when the chunk, ignoring closing quotes and brackets, ends in `.`, `!`, `?` or `…`, and `PAUSE.afterClause` otherwise.

- [ ] **Step 1: Write the failing tests** (the real phonemizer):
  - `countPhonemeTokens('Hello world.')` is between 5 and 30;
  - "It was a bright cold day in April. The clocks were striking thirteen." → two chunks, the two sentences, pauses `[0.32, 0.32]`;
  - `She said, "Stop." Then she left.` → two chunks, the first ending `"Stop."` with pause 0.32;
  - a 1,200-character sentence with semicolons → every chunk counts at most 400 tokens; the chunks joined with spaces equal the input with whitespace collapsed; every pause is 0.18 except the last, which is 0.32;
  - Review Focus: a 3,000-character sentence with no punctuation → every chunk at most 400 tokens, no empty chunk, every word in order;
  - sentences of 200 characters or fewer never reach `countTokens` (spy).
- [ ] **Step 2: Run** `npx vitest run tests/speech`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the three files.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: split speech into chunks the model can take`.

### Task 11: Voices, part planning, jobs and estimates

**Files:**
- Create: `src/lib/tts/voices.ts`, `src/lib/plan/parts.ts`, `src/lib/plan/job.ts`, `src/lib/plan/estimate.ts`
- Test: `tests/plan/parts.test.ts`, `tests/plan/job.test.ts`, `tests/plan/estimate.test.ts`

**Interfaces:**
- Consumes: `Book`, `Chapter` (Task 3); `toSpeechText` (Task 9); `PAUSE`, `sentences` (Task 10).
- Produces:
  ```ts
  // voices.ts
  export type VoiceId = 'af_heart' | 'af_bella' | 'af_nicole' | 'bf_emma' | 'am_fenrir' | 'am_michael' | 'am_puck' | 'bm_george' | 'bm_fable';
  export const VOICES: readonly { id: VoiceId; name: string; accent: 'American' | 'British'; gender: 'female' | 'male' }[];
  // in Global Constraints order; names Heart, Bella, Nicole, Emma, Fenrir, Michael, Puck, George, Fable
  export const SPEEDS = [0.8, 0.9, 1.0, 1.1, 1.25] as const;
  export const DEFAULT_SPEED = 0.9; export const DEFAULT_VOICE: VoiceId = 'af_heart';
  // estimate.ts
  export const WORDS_PER_SECOND_AT_0_9 = 2.33;
  export function estimateAudioSeconds(words: number, speed: number): number;  // words / (2.33 × speed / 0.9)
  export interface Throughput { chars: number; audioSeconds: number; wallSeconds: number }
  export function estimateWallSeconds(remainingChars: number, t: Throughput): number;  // remainingChars × t.wallSeconds / t.chars
  export function formatDuration(seconds: number): string;   // "1 h 55 min", "40 min", "under a minute"
  export const LONG_BOOK = { pages: 1500, audioHours: 40 } as const;
  export const SLOW_WARNING_HOURS = 12;
  export function pagesFor(book: Book): number;              // pageCount, else Math.round(words / 275)
  // parts.ts
  export const PART_SECONDS = { firstMax: 75, min: 120, target: 180, max: 240 } as const;
  export interface SpeechBlock { text: string; pauseAfter: number }
  export interface PartSpec { index: number; chapter: number; blocks: SpeechBlock[]; words: number; chars: number }
  export interface PlannedChapter { title: string; firstPart: number; partCount: number }
  export function speechBlocksForChapter(chapter: Chapter): SpeechBlock[];
  export function planParts(book: Book, ticked: boolean[], speed: number): { parts: PartSpec[]; chapters: PlannedChapter[] };
  // job.ts
  export const PIPELINE_VERSION = 1;
  export type AudioFormat = 'm4b' | 'mp3';
  export interface JobSettings { voice: VoiceId; speed: number; format: AudioFormat }
  export interface JobRecord { schema: 1; jobId: string; fileHash: string; fileName: string; createdAt: number;
    settings: JobSettings; pipelineVersion: number;
    book: { title: string; author: string; language: string; source: 'epub' | 'pdf'; coverMimeType?: 'image/jpeg' | 'image/png' };
    chapters: PlannedChapter[]; parts: PartSpec[]; totalWords: number; totalChars: number }
  export interface PartMeta { index: number; bytes: number; samples: number; packetSizes: number[];
    chars: number; wallSeconds: number; audioSeconds: number }
  export function sha256Hex(data: Uint8Array): Promise<string>;   // crypto.subtle
  export function makeJobId(fileHash: string, s: JobSettings): Promise<string>;
  // the first 32 hex digits of sha256(`${fileHash}|${voice}|${speed}|${format}|${PIPELINE_VERSION}`)
  export function createJob(input: { book: Book; ticked: boolean[]; settings: JobSettings; fileHash: string; fileName: string; now: number }): Promise<JobRecord>;
  ```

`speechBlocksForChapter` starts with the title as a heading block, then adds every block's speech text (`toSpeechText`). The title is never spoken twice. Leading blocks (up to three headings or paragraphs of at most 80 characters) whose comparable text (lowercased, letters and digits only) is contained in the title's are dropped. If instead the title's comparable text is contained in the first heading's, the title is dropped and the heading spoken. Pauses: 0.9 after a heading and 0.55 after a paragraph; the block before a scene break gets 1.2; a scene break makes no block of its own and adds nothing at the start of a chapter or straight after another one; the chapter's last block gets 2.2. Blocks whose speech text is empty are dropped.

`planParts` uses ticked chapters only, in order, numbering `chapter` among the ticked ones. A part never crosses a chapter. First, every block longer than `firstMax` seconds splits at sentence ends into pieces of at most `firstMax` (a single longer sentence stays whole), with 0.32 s between pieces and the block's own pause after the last. The job's first part takes pieces while it stays within `firstMax`, and always at least one. Every later part takes pieces while it stays within `target`, then keeps taking them while it is still under `min`; since no piece passes `firstMax`, the part stays within `max`. A chapter's last part may be shorter. Seconds come from `estimateAudioSeconds`.

- [ ] **Step 1: Write the failing tests.**
  - The title is spoken once, one test per case: title "Chapter One" with heading "Chapter One" then text → "Chapter One" once; title "Chapter One: The Beginning" with headings "Chapter One" and "The Beginning" → the title once, both headings dropped; title "The Beginning" with heading "Chapter One: The Beginning" → only the heading; title "Chapter 1" with paragraph "CHAPTER 1" → once; title "Prologue" with text → "Prologue", then the text.
  - Pauses: 0.9 after a heading, 0.55 after a paragraph, 1.2 before a scene break, 2.2 at the end; a scene break first in a chapter, or doubled, adds nothing.
  - `planParts`: unticked chapters are left out; no part spans two chapters; at speed 0.9 the first part holds at most 174 words; in a chapter of 100 paragraphs of 50 words, every part but the first and the chapter's last holds between 280 and 559 words; a 900-word paragraph of 30-word sentences splits at sentence ends into pieces of at most 174 words; indexes run 0…n−1; each `PlannedChapter`'s `firstPart` and `partCount` match the parts; `words` and `chars` add up.
  - job: `sha256Hex` of "abc" → `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`; `makeJobId` gives 32 hex digits, the same for the same inputs and a different id when the voice, speed or format changes; `createJob` totals words and characters.
  - estimate: `estimateAudioSeconds(2330, 0.9)` = 1000; `estimateAudioSeconds(2330, 1.0)` = 900; `formatDuration(6900)` = "1 h 55 min"; `formatDuration(2400)` = "40 min"; `formatDuration(30)` = "under a minute"; `estimateWallSeconds(1000, { chars: 500, audioSeconds: 40, wallSeconds: 10 })` = 20; `pagesFor` an EPUB of 27,500 words = 100.
- [ ] **Step 2: Run** `npx vitest run tests/plan`. Expected: FAIL.
- [ ] **Step 3: Implement** the four files.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: plan parts and jobs`.

### Task 12: Trimming, pauses and rendering a part

**Files:**
- Create: `src/lib/audio/pcm.ts`, `src/lib/render/errors.ts`, `src/lib/render/render-part.ts`, `tests/helpers/fake-voice.ts`
- Test: `tests/render/pcm.test.ts`, `tests/render/render-part.test.ts`

**Interfaces:**
- Consumes: `PartSpec`, `VoiceId` (Task 11); `splitForModel`, `splitFiner`, `PAUSE` (Task 10).
- Produces:
  ```ts
  export const SAMPLE_RATE = 24_000;
  export function trim(pcm: Float32Array, floor = 0.004, margin = 0.06): Float32Array;
  export function silence(seconds: number): Float32Array;   // Math.round(seconds × 24000) zeros
  export function concat(chunks: Float32Array[]): Float32Array;
  export class TooLongForModel extends Error {}
  export interface Voice { synthesize(text: string, opts: { voice: VoiceId; speed: number }): Promise<Float32Array> }
  export function renderPart(part: PartSpec, voice: Voice,
    opts: { voice: VoiceId; speed: number; countTokens: (t: string) => Promise<number> }): Promise<{ pcm: Float32Array; chars: number }>;
  ```

`trim` keeps from the first sample louder than `floor` minus the margin to the last one plus the margin, clipped to the buffer; a buffer with no loud sample becomes empty. Each block's chunks are synthesized, trimmed and followed by their pause, the block's `pauseAfter` replacing the last chunk's. A chunk with no letter or digit is never synthesized, but its pause still counts: the gap after the previous chunk becomes the larger of the two. When `synthesize` throws `TooLongForModel`, the chunk splits with `splitFiner` at the next level and each piece is rendered; level 2 repeats until the pieces fit. Any other error propagates. `chars` counts the characters sent to the voice.

- [ ] **Step 1: Write the failing tests.** `fakeVoice()` returns, for each text, 0.1 s of silence, then `text.length × 100` samples of a 200 Hz tone at amplitude 0.5, then 0.1 s of silence, and records every call.
  - trim: a 1 s buffer loud from 0.4 s to 0.6 s → 0.32 s long; an all-quiet buffer → length 0; a buffer loud from its first sample keeps its start.
  - One block of two sentences with `pauseAfter` 0.55 → length = trimmed sentence 1 + 0.32 s + trimmed sentence 2 + 0.55 s.
  - Review Focus: a "❦" block between two paragraphs is never sent to the voice, and the gap after the first paragraph is still that paragraph's pause; a block that is only "—" is skipped the same way.
  - A voice that throws `TooLongForModel` for texts over 50 characters → `renderPart` succeeds, every call is at most 50 characters, and the calls joined hold every word in order.
  - A voice that throws `new Error('GPU device lost')` → `renderPart` rejects with that error.
  - `chars` equals the total length of the texts sent.
- [ ] **Step 2: Run** `npx vitest run tests/render`. Expected: FAIL.
- [ ] **Step 3: Implement** the three files and the fake.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: render a part with trims and pauses`.

### Task 13: The job store

**Files:**
- Create: `src/lib/store/job-store.ts`, `src/lib/store/memory-store.ts`, `src/lib/store/opfs-store.ts`, `tests/helpers/fake-opfs.ts`
- Test: `tests/store/job-store.test.ts`

**Interfaces:**
- Consumes: `JobRecord`, `PartMeta` (Task 11).
- Produces:
  ```ts
  export interface JobSummary { job: JobRecord; doneParts: number; bytes: number }
  export interface JobStore {
    saveJob(job: JobRecord, cover?: Uint8Array): Promise<void>;
    loadJob(jobId: string): Promise<JobRecord | undefined>;
    listJobs(): Promise<JobSummary[]>;                            // newest first
    deleteJob(jobId: string): Promise<void>;
    savePart(jobId: string, data: Uint8Array, meta: PartMeta): Promise<void>;
    partMetas(jobId: string): Promise<Map<number, PartMeta>>;    // complete parts only
    partBlob(jobId: string, index: number): Promise<Blob>;
    coverBytes(jobId: string): Promise<Uint8Array | undefined>;
  }
  export class MemoryJobStore implements JobStore {}
  export class OpfsJobStore implements JobStore { constructor(root: FileSystemDirectoryHandle, mode: 'worker' | 'main') }
  export function openJobStore(mode: 'worker' | 'main'): Promise<JobStore | null>;  // null when navigator.storage.getDirectory is missing or throws
  ```

Layout: `jobs/<jobId>/job.json`, `jobs/<jobId>/cover`, and for each part `jobs/<jobId>/parts/<index as 5 digits>.bin` followed by `.json` (the meta, always written last). A part is complete only when its `.json` parses and its `.bin` is exactly `meta.bytes` long; `savePart` deletes an old `.json` before writing the `.bin`. In worker mode, writes go through `createSyncAccessHandle()` (truncate, write, flush, close). In main mode every write method throws `Error('writes happen in the render worker')`.

- [ ] **Step 1: Write the failing tests**, as one suite run against `MemoryJobStore` and against `OpfsJobStore` on `fakeOpfs()`, an in-memory `FileSystemDirectoryHandle` with `getDirectoryHandle`, `getFileHandle`, `removeEntry({ recursive })`, `entries()`, `getFile()` and `createSyncAccessHandle()`:
  - a job round-trips; `listJobs` reports `doneParts` and `bytes`, newest first;
  - after `savePart`, `partMetas` holds the part and `partBlob` returns exactly the saved bytes;
  - Review Focus: a `.bin` with no `.json`, and a `.json` whose `bytes` differ from the `.bin` size, are left out of `partMetas`;
  - `deleteJob` removes everything; the cover round-trips;
  - `OpfsJobStore` in main mode throws on `saveJob` and `savePart`;
  - `openJobStore` returns `null` when `navigator.storage` is missing.
- [ ] **Step 2: Run** `npx vitest run tests/store`. Expected: FAIL.
- [ ] **Step 3: Implement** the three files and the fake.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: save jobs and parts in OPFS`.

### Task 14: Encoding parts

**Files:**
- Create: `src/lib/audio/adts.ts`, `src/lib/audio/mp3-frames.ts`, `src/lib/audio/encode.ts`
- Test: `tests/audio/adts.test.ts`, `tests/audio/mp3-frames.test.ts`

**Interfaces:**
- Consumes: `AudioFormat` (Task 11), `SAMPLE_RATE` (Task 12).
- Produces:
  ```ts
  export const AAC_ASC_24K_MONO = new Uint8Array([0x13, 0x08]);   // AudioSpecificConfig: AAC-LC, 24 kHz, mono
  export function parseAdts(bytes: Uint8Array): Uint8Array[];      // raw packets; throws unless every header is LC, 24 kHz, mono, one raw block
  export function parseMp3Frames(bytes: Uint8Array): Uint8Array[]; // skips an ID3v2 tag, an Xing or Info frame, and an ID3v1 tag
  export interface EncodedPart { data: Uint8Array; packetSizes: number[]; samples: number }  // samples: packets × 1024 (AAC) or frames × 576 (MP3)
  export interface PartEncoder { encode(pcm: Float32Array): Promise<EncodedPart> }
  export function createPartEncoder(format: AudioFormat): Promise<PartEncoder>;
  ```
  `createPartEncoder` calls `registerAacEncoder()` (m4b) or `registerMp3Encoder()` (mp3) when `canEncodeAudio(codec, { numberOfChannels: 1, sampleRate: 24000, bitrate: 48000 })` is false. Each `encode` runs a Mediabunny `Output` with `AdtsOutputFormat` (m4b) or `Mp3OutputFormat({ xingHeader: false })` (mp3) into a `BufferTarget`, fed by an `AudioSampleSource({ codec, bitrate: 48000 })` with one `AudioSample` (`format: 'f32'`, 1 channel, 24 kHz, timestamp 0), and parses the result. Node has neither WebCodecs nor the add-ons' workers, so `encode.ts` is first exercised by the browser test in Task 23. Keep it thin.

- [ ] **Step 1: Write the failing tests.**
  - ADTS: three frames built in the test, with headers like `FF F1 58 40 0C 9F FC` (frame length 100) and lengths 100, 120 and 90 → packets of 93, 113 and 83 bytes; a header with sampling index 4 (44.1 kHz) → throws "unexpected AAC format"; a 9-byte header with CRC → the packet starts after 9 bytes; a truncated last frame → throws.
  - MP3: frames with header `FF F3 64 C4` (MPEG-2 Layer III, 48 kbps, 24 kHz, mono) are 144 bytes, or 145 with the padding bit (`FF F3 66 C4`); a leading ID3v2 tag is skipped; a first frame with "Info" at byte 13 (4-byte header plus 9 bytes of side information) is skipped; a trailing 128-byte "TAG" block is skipped.
- [ ] **Step 2: Run** `npx vitest run tests/audio`. Expected: FAIL.
- [ ] **Step 3: Implement** both parsers and `encode.ts`, then run `npm run check`. Expected: 0 errors.
- [ ] **Step 4: Run** `npx vitest run tests/audio` and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: encode parts with Mediabunny`.

### Task 15: The M4B writer

**Files:**
- Create: `src/lib/export/mp4-boxes.ts`, `src/lib/export/m4b.ts`, `tests/helpers/mp4-parse.ts`
- Test: `tests/export/m4b.test.ts`

**Interfaces:**
- Consumes: `Cover` (Task 3), `AAC_ASC_24K_MONO` (Task 14).
- Produces:
  ```ts
  export interface M4bInput { parts: { packetSizes: number[] }[];
    chapters: { title: string; startSample: number }[];   // [] for a one-part playback file; the first starts at 0
    tags?: { title: string; author: string; cover?: Cover } }
  export function layoutM4b(input: M4bInput): { head: Uint8Array; tail: Uint8Array };  // file = head + each part's packets in order + tail
  export function m4bBlob(input: M4bInput, partBlobs: Blob[]): Blob;                   // new Blob([head, ...partBlobs, tail], { type: 'audio/mp4' })
  // tests/helpers/mp4-parse.ts
  export interface Mp4Box { type: string; start: number; size: number; body: Uint8Array; children?: Mp4Box[] }
  export function parseMp4(bytes: Uint8Array): Mp4Box[];
  export function findBox(boxes: Mp4Box[], path: string): Mp4Box | undefined;   // e.g. 'moov/trak[1]/mdia/minf/stbl/stsz'
  ```

Layout, with `moov` before `mdat`:
- `ftyp`: major brand `M4B `, minor version 0, compatible `M4B `, `M4A `, `mp42`, `isom`.
- `moov/mvhd`: timescale 1000; `next_track_ID` 3, or 2 without chapters.
- Audio `trak`, ID 1. `tkhd` flags 3, volume 0x0100. `tref/chap` → [2] when there are chapters. `mdia/mdhd`: timescale 24000, duration packets × 1024, language `und`. `hdlr` `soun` named "SoundHandler". `minf/smhd`, and `dinf/dref` with one self-contained `url `. `stbl`: `stsd` with an `mp4a` entry (1 channel, 16-bit, 24000 << 16) holding `esds` (object type 0x40, stream type 0x15, buffer size = the largest packet, maximum and average bitrate 48000, decoder-specific info = the ASC, SL config 0x02); `stts` with one entry (count, 1024); `stsc` with one chunk per part, runs of equal counts merged; `stsz` with every packet size; `stco`, or `co64` once an offset passes 0xFFFFFFFF, pointing at each part's first byte.
- Chapter `trak`, ID 2, only with chapters. `tkhd` not enabled (use the flags FFmpeg gives its chapter track). `mdhd` timescale 24000. `hdlr` `text` named "Chapters". `minf` holds `gmhd` (a `gmin` with graphics mode 0x40, opcolor 0x8000 three times, balance 0 and reserved 0, then the 44-byte `text` atom: u16 1; u32 0, 0, 0, 1, 0, 0, 0, 0x00004000; u16 0) and `dinf`. `stsd` holds a `text` sample entry: 6 reserved bytes, data_reference_index 1, then the 43-byte stub FFmpeg writes in `mov_create_chapter_track` (display flags 1, zeroed colours and text box, a style record for font 1, and an `ftab` box listing font 1). `stts` has one entry per chapter with its length in samples; `stsc` one chunk holding every sample; `stsz` the sample sizes; `stco` or `co64` pointing into the tail. Each text sample is a u16 byte length, the UTF-8 title, then `00 00 00 0C 65 6E 63 64 00 00 01 00` (an `encd` box). Check the `tkhd` flags and the `gmhd`, `text` and sample-entry bytes against FFmpeg's `libavformat/movenc.c` (`mov_write_tkhd_tag`, `mov_write_gmhd_tag`, `mov_create_chapter_track`) before writing them.
- `moov/udta/chpl` (Nero chapters), only with chapters: version 1, flags 0, u32 0, a u8 count (the first 255 chapters), then for each chapter a u64 start in 100-nanosecond units and a u8 length with the UTF-8 title, cut to 255 bytes at a character boundary.
- `moov/udta/meta` (version 0), only with `tags`: `hdlr` `mdir` with manufacturer `appl`, and an `ilst` holding `©nam` (title), `©ART` (author), `©alb` (title), `©gen` "Audiobook", `stik` 2 (audiobook; data type 21, one byte) and, when there is a cover, `covr` (data type 13 for JPEG, 14 for PNG). Text items use data type 1.
- `mdat` holds the audio packets, then the chapter text samples (the tail), and its size covers both. Its header is 8 bytes, or 16 with a 64-bit size past 0xFFFFFFFF.
- `mvhd`, `tkhd` and `mdhd` switch to version 1 when a duration passes 0xFFFFFFFF.

- [ ] **Step 1: Write the failing tests**, parsing back `head + fake packet bytes + tail`:
  - the brands are right and `moov` comes before `mdat`;
  - two parts (packets of 10, 12 and 11 bytes; then 9 and 9) → `stsz` [10, 12, 11, 9, 9]; `stts` [(5, 1024)]; `stsc` chunk 1 → 3 samples, chunk 2 → 2; the bytes at each `stco` offset are that part's first packet; `mdhd` duration 5120;
  - `esds` holds `13 08` and object type 0x40; `mp4a` has 1 channel at 24000;
  - chapters [("One", 0), ("Two", 3072)] → `tref/chap` [2]; the text track's `tkhd` has the enabled bit clear; text `stts` [(1, 3072), (1, 2048)]; the samples decode to "One" and "Two", each followed by an `encd` box; `chpl` version 1 with starts 0 and 1,280,000;
  - tags → `©nam`, `©ART`, `©alb`, `©gen` "Audiobook", `stik` 2 and `covr` type 13 holding the cover's bytes;
  - no chapters and no tags → no second `trak` and no `udta`;
  - limits: 300 chapters → 300 text samples and 255 `chpl` entries; a 400-byte title → a `chpl` title of at most 255 bytes that decodes cleanly; one part of 5,062,500 packets (60 hours) → `mdhd` version 1; three parts of one 2 GiB packet each (sizes only, no data) → `co64` and a 64-bit `mdat` size.
- [ ] **Step 2: Run** `npx vitest run tests/export/m4b.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the box helpers, the writer and the parser.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: write M4B files with chapters`.

### Task 16: MP3 tags, the ZIP and the exports

**Files:**
- Create: `src/lib/export/id3.ts`, `src/lib/export/crc32.ts`, `src/lib/export/zip-store.ts`, `src/lib/export/filenames.ts`, `src/lib/export/export.ts`
- Test: `tests/export/id3.test.ts`, `tests/export/zip-store.test.ts`, `tests/export/filenames.test.ts`, `tests/export/export.test.ts`

**Interfaces:**
- Consumes: `JobStore`, `MemoryJobStore` (Task 13); `JobRecord`, `PartMeta` (Task 11); `layoutM4b`, `m4bBlob` (Task 15).
- Produces:
  ```ts
  export function id3v23(t: { title: string; album: string; artist: string; track: number; trackTotal: number; cover?: Cover }): Uint8Array;
  // frames TIT2, TALB, TPE1, TRCK "n/total", TCON "Audiobook", APIC (front cover)
  export function crc32(data: Uint8Array, previous?: number): number;
  export function zipStore(entries: { name: string; blob: Blob }[], date: Date): Promise<Blob>;  // stored, UTF-8 names (flag 0x0800), each blob streamed once for its CRC
  export function safeFileName(s: string, maxLength?: number): string;   // maxLength defaults to 100
  export function bookFileName(title: string, author: string, kind: 'm4b' | 'mp3zip'): string;
  export function chapterFileName(n: number, total: number, title: string): string;  // "03 - Title.mp3", zero-padded to max(2, digits of total)
  export function exportM4b(store: JobStore, job: JobRecord, title: string, author: string): Promise<{ blob: Blob; fileName: string }>;
  export function exportMp3Zip(store: JobStore, job: JobRecord, title: string, author: string, now: Date): Promise<{ blob: Blob; fileName: string }>;
  export function partPlaybackBlob(store: JobStore, job: JobRecord, index: number): Promise<Blob>;  // m4b jobs: a one-part M4A; mp3 jobs: the frames as audio/mpeg
  ```
  The exports take the title and author from the caller, because they stay editable until export. ID3 text frames use encoding 0 (ISO-8859-1) when every character is below U+0100, otherwise 1 (UTF-16 with a BOM). Frame sizes are plain 32-bit; the tag size is syncsafe. A ZIP over 4 GiB in total is refused with "This book is too long for one ZIP. Choose M4B instead." (no ZIP64).

- [ ] **Step 1: Write the failing tests.**
  - filenames:

    | call | result |
    |---|---|
    | `bookFileName('Dune: Messiah', 'Frank Herbert', 'm4b')` | `Dune Messiah - Frank Herbert.m4b` |
    | `bookFileName('A/B?', '', 'mp3zip')` | `AB (MP3).zip` |
    | `bookFileName('', '', 'm4b')` | `Audiobook.m4b` |
    | `chapterFileName(3, 12, 'The "End"')` | `03 - The End.mp3` |
    | `chapterFileName(7, 150, 'X')` | `007 - X.mp3` |

    and a 300-character title is cut to 100 characters before the extension.
  - crc32 of "123456789" → `0xCBF43926`.
  - id3, parsed back: "ID3" version 2.3 with a syncsafe size; TIT2, TALB, TPE1, TRCK "2/9", TCON "Audiobook", and APIC with MIME "image/jpeg", picture type 3 and the cover's bytes; "Zoë" uses encoding 0, "東京" encoding 1 with a BOM.
  - zipStore: fflate's `unzipSync` reads both entries back with their bytes; the name "Café.mp3" survives; the local header's date is the given date in DOS format.
  - export, on a `MemoryJobStore` holding fake parts for two chapters over three parts:
    - `exportM4b` → each chapter starts at the summed `samples` of the parts before it; `©nam` and `©ART` are the given title and author; `covr` is present when a cover was saved; the file name follows `bookFileName`;
    - `exportMp3Zip` → entries "01 - Chapter One.mp3" and "02 - Chapter Two.mp3", each starting with "ID3" followed by its chapter's parts in order;
    - `partPlaybackBlob` for an m4b job parses as an MP4 holding that part's packets and no chapter track.
- [ ] **Step 2: Run** `npx vitest run tests/export`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the five files.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: export M4B files and MP3 ZIPs`.

### Task 17: The whole pipeline in Node

**Files:**
- Create: `tests/helpers/fake-encoder.ts`
- Test: `tests/pipeline/pipeline.test.ts`

**Interfaces:**
- Consumes: everything in Tasks 3–16.
- Produces `fakeAacEncoder(): PartEncoder`, which returns `Math.ceil(pcm.length / 1024) + 2` packets (two for the encoder delay); packet i is `(i % 7) + 20` bytes, filled with the value i.

- [ ] **Step 1: Write the test.** A three-chapter EPUB fixture → `readBook` → `createJob` with every chapter ticked (af_heart, 0.9, m4b) → for each part, `renderPart` with `fakeVoice` and the real `countPhonemeTokens`, then `fakeAacEncoder().encode`, then `MemoryJobStore.savePart` → `exportM4b` → parse. Expected: the chapter titles are the nav titles; each chapter starts at the summed `samples` of the parts before its first part; the text track's `stts` durations equal the chapter lengths and add up to the `mdhd` duration; `stsz` lists every saved packet size in order.
- [ ] **Step 2: Run** `npx vitest run tests/pipeline`. Expected: PASS. This task adds no product code, so a failure is a bug in an earlier task. Find it with superpowers:systematic-debugging, pin it with a failing unit test in that task's test file, fix it, and ledger it.
- [ ] **Step 3: Commit** `test: run the whole pipeline in Node with a fake voice`.

### Task 18: The Kokoro engine, runtime files and the render worker

**Files:**
- Create: `src/lib/tts/device.ts`, `src/lib/tts/kokoro.ts`, `src/lib/render/protocol.ts`, `src/lib/render/worker-client.ts`, `src/workers/render.worker.ts`, `scripts/copy-runtime-assets.mjs`
- Modify: `package.json` (`build` becomes `node scripts/copy-runtime-assets.mjs && astro build`, and `dev` runs the copy first too), `astro.config.mjs` (Vite `worker.format: 'es'` and `worker.rollupOptions.output.entryFileNames: 'workers/[name]-[hash].js'`)
- Test: `tests/scripts/copy-runtime-assets.test.ts`, `tests/tts/device.test.ts`, `tests/tts/kokoro.test.ts`, `tests/tts/kokoro.real.test.ts`, `tests/render/worker-client.test.ts`

**Interfaces:**
- Consumes: `MODEL_ID`, `MODEL_REVISION` (Task 1); `countPhonemeTokens` (Task 10); `JobRecord`, `JobSettings`, `PartSpec`, `PartMeta`, `VoiceId` (Task 11); `Voice`, `TooLongForModel`, `renderPart` (Task 12); `openJobStore`, `MemoryJobStore` (Task 13); `createPartEncoder` (Task 14).
- Produces:
  ```ts
  // device.ts
  export type Device = 'webgpu' | 'wasm' | 'cpu';   // 'cpu' only in Node scripts
  export const MODEL_DOWNLOAD_MB = { webgpu: 310, wasm: 88 } as const;
  export function pickDevice(nav: { gpu?: { requestAdapter(): Promise<unknown | null> } }): Promise<'webgpu' | 'wasm'>;
  export function isSilentOrBroken(pcm: Float32Array): boolean;   // shorter than 0.1 s, any NaN, or RMS under 0.005
  // kokoro.ts
  export class PinnedKokoro extends KokoroTTS {}                  // exported for tests
  export interface KokoroVoice extends Voice { device: Device }
  export function loadKokoro(device: Device, opts: { voiceBaseUrl: string; onProgress?: (loaded: number, total: number) => void }): Promise<KokoroVoice>;
  // worker-client.ts
  export class RenderFailure extends Error { gpuLost: boolean; quota: boolean }
  export class RenderWorkerClient {
    constructor(makeWorker: () => Worker);
    load(device: 'webgpu' | 'wasm', onProgress: (loaded: number, total: number) => void): Promise<{ persistent: boolean }>;
    selfTest(text: string, voice: VoiceId, speed: number): Promise<{ ok: boolean; wallSeconds: number; audioSeconds: number; chars: number }>;
    preview(text: string, voice: VoiceId, speed: number): Promise<Float32Array>;
    saveJob(job: JobRecord, cover?: Uint8Array): Promise<void>;
    render(jobId: string, settings: JobSettings, part: PartSpec): Promise<{ meta: PartMeta; data?: Uint8Array }>;  // rejects with RenderFailure
    terminate(): void;
  }
  ```
- Produces `protocol.ts`: every request carries an `id`; the worker answers `{ id, type: 'ok', result }` or `{ id, type: 'error', message, gpuLost, quota }`, and sends `{ type: 'progress', loaded, total }` while loading. Requests: `load { device }`, `selftest { text, voice, speed }`, `preview { text, voice, speed }`, `save-job { job, cover? }`, `render { jobId, settings, part }`. PCM and part bytes are transferred, not copied.

`loadKokoro` loads `StyleTextToSpeech2Model.from_pretrained(MODEL_ID, { revision: MODEL_REVISION, dtype, device, progress_callback })` and `AutoTokenizer.from_pretrained(MODEL_ID, { revision: MODEL_REVISION, progress_callback })` from `@huggingface/transformers` (dtype `fp32` on WebGPU, `q8` on WASM and CPU) and wraps them in `PinnedKokoro`. Its `generate_from_ids(ids, { voice, speed })` throws `TooLongForModel` when `ids.dims.at(-1) >= this.tokenizer.model_max_length`; otherwise it does what kokoro-js 1.2.1 does (the style row is `Math.min(Math.max(tokens - 2, 0), 509) × 256` floats into the voice file; a `speed` tensor; `this.model(inputs)`; a 24 kHz waveform), except that the voice file comes from `${voiceBaseUrl}/${voice}.bin` (fetched, or read from disk for a `file:` URL) and is cached in memory. In a browser, set kokoro-js `env.wasmPaths = '/ort/'` before loading. `synthesize` calls `generate(text, { voice, speed })` and returns its `audio`. Check `npm ls @huggingface/transformers` shows a single copy, or kokoro-js's `Tensor` won't match ours.

The worker: `load` runs `loadKokoro` with `voiceBaseUrl: '/kokoro/voices'`, summing progress across files, and opens `openJobStore('worker')`, falling back to a `MemoryJobStore` (`persistent: false`). `selftest` synthesizes "Hello." untimed, then the given text timed; `ok` is `!isSilentOrBroken(pcm)`. `preview` synthesizes and transfers the PCM. `save-job` calls `store.saveJob`. `render` runs `renderPart` with `countPhonemeTokens`, encodes, saves the part with `PartMeta { index, bytes, samples, packetSizes, chars, wallSeconds, audioSeconds: pcm.length / 24000 }`, and includes `data` only when the store isn't persistent, so the main thread can keep its own `MemoryJobStore`. Any error while on WebGPU reports `gpuLost: true`; a `QuotaExceededError` reports `quota: true`. `copy-runtime-assets.mjs [outDir=public]` copies `node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.{mjs,wasm}` to `<outDir>/ort/` and the nine voices from `node_modules/kokoro-js/voices/` to `<outDir>/kokoro/voices/`.

- [ ] **Step 1: Write the failing tests.**
  - copy-runtime-assets, run into a temporary folder: the two `ort/` files and nine `kokoro/voices/<id>.bin` files exist; each voice is 522,240 bytes; every file is under 26,214,400 bytes (25 MiB).
  - device: no `gpu` → 'wasm'; `requestAdapter` resolving null → 'wasm'; an adapter → 'webgpu'. `isSilentOrBroken`: zeros → true; one NaN → true; 0.05 s of tone → true; 0.2 s of tone at 0.3 → false.
  - kokoro, without downloading: `PinnedKokoro` built with a fake model (records its inputs, returns 0.5 s of waveform) and a fake tokenizer `{ model_max_length: 512 }`, with the voice base pointing at `node_modules/kokoro-js/voices`. `generate_from_ids` with `dims` [1, 512] → `TooLongForModel`. With `dims` [1, 100] → the style tensor equals floats 98 × 256 to 99 × 256 of `af_heart.bin`, the speed tensor is [0.9], and the result is 24 kHz.
  - worker-client, with a fake `Worker`: two `preview` calls answered out of order each get their own PCM; an `error` reply with `gpuLost: true` rejects with a `RenderFailure` whose `gpuLost` is true; `progress` messages reach the `load` callback.
  - `kokoro.real.test.ts`, skipped unless `KOKORO_REAL=1`: `loadKokoro('cpu', { voiceBaseUrl: <file URL of node_modules/kokoro-js/voices> })`, then `synthesize('Hello there.', { voice: 'af_heart', speed: 0.9 })` → not `isSilentOrBroken`.
- [ ] **Step 2: Run** `npx vitest run tests/tts tests/scripts tests/render/worker-client.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the six files and the config changes.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS. Then run `KOKORO_REAL=1 npx vitest run tests/tts/kokoro.real.test.ts` once (it downloads the 88 MB model). Expected: PASS. Then `npm run build`. Expected: `dist/ort/ort-wasm-simd-threaded.jsep.wasm`, `dist/kokoro/voices/af_heart.bin` and a `dist/workers/render.worker-*.js` exist.
- [ ] **Step 5: Commit** `feat: run Kokoro in a render worker`.

### Task 19: The job runner, storage check and part player

**Files:**
- Create: `src/lib/render/job-runner.ts`, `src/lib/render/storage-check.ts`, `src/lib/player/part-player.ts`
- Test: `tests/render/job-runner.test.ts`, `tests/render/storage-check.test.ts`, `tests/player/part-player.test.ts`

**Interfaces:**
- Consumes: `RenderFailure` (Task 18); `JobRecord`, `PartSpec`, `PartMeta`, `Throughput` (Task 11).
- Produces:
  ```ts
  export interface RenderBackend { readonly device: 'webgpu' | 'wasm'; render(part: PartSpec): Promise<PartMeta>; switchToWasm(): Promise<void> }
  export interface RunnerEnv { isPhone: boolean; isHidden(): boolean; onVisibilityChange(cb: () => void): () => void;
    wakeLock?: () => Promise<{ release(): Promise<void> }>; lockJob(jobId: string): Promise<{ release(): void } | null> }
  export type RunnerState = 'idle' | 'running' | 'pausing' | 'paused' | 'waiting-visible' | 'storage-full' | 'locked-elsewhere' | 'failed' | 'done';
  export interface RunnerEvents { onState(s: RunnerState, message?: string): void; onPartDone(meta: PartMeta, totals: Throughput): void }
  export class JobRunner {
    constructor(job: JobRecord, done: Map<number, PartMeta>, backend: RenderBackend, env: RunnerEnv, events: RunnerEvents);
    start(): Promise<void>; pause(): void; resume(): void; readonly state: RunnerState }
  export const BYTES_PER_AUDIO_SECOND = 6_000;   // 48 kbps
  export function checkStorage(nav: { storage?: StorageManager }, neededBytes: number): Promise<{ persisted: boolean; enough: boolean; availableBytes?: number }>;
  export interface AudioLike { src: string; currentTime: number; readonly paused: boolean; play(): Promise<void>; pause(): void;
    addEventListener(type: 'ended' | 'error', cb: () => void): void }
  export class PartPlayer {
    constructor(audio: AudioLike, source: { total: number; isReady(i: number): boolean; blob(i: number): Promise<Blob> },
      urls?: { create(b: Blob): string; revoke(u: string): void });
    play(fromPart?: number): Promise<void>; pause(): void; partReady(i: number): void;
    readonly state: 'idle' | 'playing' | 'paused' | 'waiting' | 'ended'; readonly part: number }
  ```

Runner rules:
- Take the job's lock first. No lock → 'locked-elsewhere' with "This book is being made in another tab."
- Render the missing parts in index order, one at a time. The next part starts from the previous part's promise, never from a timer, because background tabs throttle timers.
- `pause()` lets the current part finish, then the state is 'paused'.
- A `RenderFailure` with `gpuLost` on WebGPU → `switchToWasm()` and the same part again. A second failure of the same part → 'failed' with "Something went wrong making part N. Try again." (N counts from 1).
- `quota` → 'storage-full' with "Your browser has run out of space for this book. Free some space, then press Continue."
- On a phone, a hidden page stops after the current part ('waiting-visible') and goes on when the page is visible again. On a desktop it keeps going.
- Hold a wake lock while running; release it on pause, failure and done; ask again when the page becomes visible.
- `onPartDone` reports running throughput totals.

Player rules: `play(fromPart = 0)` plays that part if it is ready, otherwise waits ('waiting'). On `ended` it moves to the next part, waiting if that isn't ready and starting it as soon as `partReady` reports it. After the last part the state is 'ended'. Each blob URL is revoked once the next part is playing.

- [ ] **Step 1: Write the failing tests** (fake backend, environment and audio):
  - runner: parts 0 and 2 done → renders 1, 3 and 4 in that order and ends 'done'; `pause()` during part 1 → part 1 finishes, part 2 never starts, state 'paused'; `resume()` carries on at 2; `gpuLost` on WebGPU → `switchToWasm` called once and the part rendered again; the same part failing twice → 'failed' with the exact message;
  - Review Focus: `quota` → 'storage-full' with the exact message, and the parts saved before it stay in `done`;
  - Review Focus: `lockJob` returning null → 'locked-elsewhere', and nothing is rendered;
  - a hidden page on a phone → 'waiting-visible' after the current part, then it resumes on becoming visible; a hidden page on a desktop → keeps going; the wake lock is requested at start and released on 'paused', 'failed' and 'done'.
  - storage: `persist()` true with quota minus usage at least the need → `{ persisted: true, enough: true }`; less than the need → `enough: false` with `availableBytes`; no `navigator.storage` → `{ persisted: false, enough: true }`.
  - player: plays 0, then 1 on `ended`; at a part that isn't ready → 'waiting', and `partReady` starts it; after the last → 'ended'; old URLs are revoked.
- [ ] **Step 2: Run** `npx vitest run tests/render tests/player`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the three files.
- [ ] **Step 4: Run** the same command and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: run jobs part by part and play finished parts`.

### Task 20: The site layout, converter pages, ads and headers

**Gate:** the owner has approved the mockup from Task 2. Look for their reply. If there is none, stop and ask before starting.

**Files:**
- Create: `src/layouts/Base.astro`, `src/components/Seo.astro`, `src/components/SiteHeader.astro`, `src/components/SiteFooter.astro`, `src/components/AdSlot.astro`, `src/components/ConverterPage.astro`, `src/components/converter/Converter.svelte` (the drop zone only; Task 21 fills it in), `src/styles/global.css`, `src/pages/pdf-to-audiobook.astro`, `src/pages/pdf-to-mp3.astro`, `src/pages/epub-to-audiobook.astro`, `src/pages/epub-to-m4b.astro`, `src/pages/epub-to-mp3.astro`, `src/pages/ads.txt.ts`, `src/pages/robots.txt.ts`, `src/pages/404.astro`, `public/_headers`
- Modify: `src/pages/index.astro`, `astro.config.mjs` (the sitemap leaves out 404)
- Test: `e2e/site.pages.spec.ts`

**Interfaces:**
- Consumes: `SITE_NAME`, `ADSENSE` (Task 1); `DESIGN.md` and the approved mockup (Task 2).
- Produces: `<Base title description path>`; `<AdSlot slot="belowTool" | "pageEnd" | "inArticle" />`; `<ConverterPage title description h1 defaultFormat>`; `Converter.svelte` with props `{ defaultFormat: 'm4b' | 'mp3' }`.

| path | h1 | default format |
|---|---|---|
| `/` | Turn an EPUB or PDF into an audiobook | m4b |
| `/pdf-to-audiobook` | PDF to audiobook | m4b |
| `/pdf-to-mp3` | PDF to MP3 | mp3 |
| `/epub-to-audiobook` | EPUB to audiobook | m4b |
| `/epub-to-m4b` | EPUB to M4B | m4b |
| `/epub-to-mp3` | EPUB to MP3 | mp3 |

- Every converter page takes both file types. Under each h1: "The voice runs on your computer. Your book never leaves."
- Ads: `AdSlot` renders nothing unless `ADSENSE.client` and its slot id are both set. When they are, it renders an `<aside aria-label="Advertisement">` with a reserved `min-height: 280px` around the standard `<ins class="adsbygoogle">` unit and its push call. The AdSense script goes in `<head>` only when the client is set. Converter pages put `belowTool` under the tool and `pageEnd` above the footer, never inside the island. No auto ads.
- `ads.txt` is `google.com, pub-…, DIRECT, f08c47fec0942fa0`, using the client id without its `ca-` prefix, or a single comment line while the client is unset. `robots.txt` allows everything and points at `/sitemap-index.xml`.
- `public/_headers`:
  ```
  /*
    Content-Security-Policy: connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://*.google.com https://*.googlesyndication.com https://*.doubleclick.net https://*.gstatic.com https://*.googleadservices.com https://*.adtrafficquality.google https://fundingchoicesmessages.google.com
    Referrer-Policy: strict-origin-when-cross-origin
    X-Content-Type-Options: nosniff
  /workers/*
    Content-Security-Policy: connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co
  ```
  Cloudflare sends both policies for worker scripts, and browsers enforce both, so the worker holding the book gets the narrower one.
- Each page has `<title>` "{page title} · EPUB/PDF to Audiobook", a meta description, a canonical URL (`new URL(path, Astro.site)`), and `og:title`, `og:description`, `og:url`, `og:type` (website) and `og:site_name`.
- For now `Converter.svelte` is the drop zone: a `<button>` that opens a hidden `<input type="file" accept=".epub,.pdf,application/epub+zip,application/pdf">`, drag and drop onto the zone, and "Try a sample", which loads `/sample/five-fables.pdf`. After a pick it shows the file's name.

- [ ] **Step 1: Write the failing test** `e2e/site.pages.spec.ts`: every route answers 200; titles and descriptions are unique; the canonical URL is the site URL plus the path; the four `og:` tags exist; exactly one `h1`, with the text above; no `.adsbygoogle` element and no googlesyndication script while `ADSENSE.client` is empty; `@axe-core/playwright` finds no serious or critical violations; `/sitemap-index.xml` leads to all six converter pages; `/robots.txt` names the sitemap; `dist/_headers` holds both policies and neither `Cross-Origin-Opener-Policy` nor `Cross-Origin-Embedder-Policy`; Tab reaches the drop-zone button, and Enter opens the file chooser.
- [ ] **Step 2: Run** `npm run test:pages`. Expected: FAIL.
- [ ] **Step 3: Implement**, following `DESIGN.md` and the approved mockup.
- [ ] **Step 4: Run** `npm run test:pages` and `npm run check`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat: add the site layout, converter pages and ad slots`.

### Task 21: The converter

**Gate:** as in Task 20.

**Files:**
- Create: `src/components/converter/state.svelte.ts`, `src/components/converter/BookPreview.svelte`, `ChapterList.svelte`, `Settings.svelte`, `Estimate.svelte`, `Progress.svelte`, `ListenNow.svelte`, `SavedBooks.svelte`, `Notice.svelte` (all in `src/components/converter/`), `e2e/global-setup.ts`
- Modify: `src/components/converter/Converter.svelte`, `playwright.config.ts` (`globalSetup`)
- Test: `e2e/converter.pages.spec.ts`

**Interfaces:**
- Consumes: `readBook` (Tasks 5 and 8), `loadPdfjs` (Task 8), everything in Task 11, `openJobStore` and `MemoryJobStore` (Task 13), `exportM4b`, `exportMp3Zip` and `partPlaybackBlob` (Task 16), `RenderWorkerClient`, `pickDevice` and `MODEL_DOWNLOAD_MB` (Task 18), `JobRunner`, `checkStorage`, `BYTES_PER_AUDIO_SECOND` and `PartPlayer` (Task 19).
- Produces: the converter island. `state.svelte.ts` owns the flow; the components only render it.

Flow:
1. **Choose.** Read the file with `readBook` (passing `loadPdfjs` and `renderCover: true`) and hash it at the same time. A `BookError` shows its message in a `role="alert"` notice.
2. **Preview.** Cover; editable title and author; "N pages · about X of audio" (`pagesFor`, and `estimateAudioSeconds` over the ticked words); the chapter checklist (a `fieldset` of checkboxes, matter unticked); "What will be read": the first 600 characters of the first ticked chapter's speech text. For PDFs, a "Show what was left out" toggle shows the preview lines, the dropped ones struck through and labelled "running header", "running footer", "page number", "footnote", "note marker", "caption", "table" or "equation". Then voice (a select and "▶ Hear it"), speed, and format, defaulting to the page's. Make audiobook stays disabled while no chapter is ticked. Warnings:
   - a language that is set and doesn't start with "en": "This book says it's in another language. The voice only speaks English, so it may sound wrong."
   - over 1,500 pages or 40 hours: "This is a very long book. It will take a long time and a lot of space."
   - a saved job for the same file hash: "You've started this book before. Continue where it stopped?" with Continue.
3. **The voice download** starts as soon as the preview shows: `pickDevice` (or `?device=wasm` in the URL), then `client.load`, showing "Downloading the voice: 120 of 310 MB. This happens once per browser." A failure on WebGPU → a new worker on WASM. A failure on WASM → "We couldn't download the voice. Check your connection and try again." with a Retry button.
4. **Once loaded,** run the self-test on the first 300 characters of the first ticked chapter, cut at a sentence end. Silence or an error on WebGPU → WASM, and test again. Then show "About X on this computer." (`estimateWallSeconds` over the ticked characters), adding, over 12 hours, "That's a long time. Chrome or Edge on a computer with a graphics chip is much faster." Until the model is loaded, "▶ Hear it" plays `/voices/<id>.mp3`; after that it previews up to 250 characters of the book's opening, cut at a sentence end, through an `AudioContext` at 24 kHz.
5. **Make audiobook.** `checkStorage` with estimated audio seconds × `BYTES_PER_AUDIO_SECOND` × 1.1; a shortfall shows a warning but doesn't block. `createJob`, `saveJob` through the worker, then start `JobRunner`, with `lockJob` backed by `navigator.locks.request(jobId, { ifAvailable: true }, …)` held until the job ends. Settings and ticks lock; to change them, "Start over" makes a new job and keeps the old one in Saved books.
6. **Rendering.** A `<progress>` with "Part 4 of 57 · about 1 h 10 min left", ticks for finished parts, Pause and Continue, "Keep this tab open. A sleeping laptop stops the work.", and a polite live region updated once per finished part. "Listen now" appears once part 0 is done: one `<audio>` element driven by `PartPlayer`, with Media Session metadata (chapter, author, book, cover).
7. **Done.** "Download M4B" or "Download MP3s (ZIP)" exports with the current title and author and saves through an `<a download>`.
8. **Saved books** sit under the tool: title, progress, size, Continue, and Delete (which asks first).

Focus moves to the preview's heading after a book is read, and to the notice after an error. Without OPFS, show "This browser won't keep the audio if you close the tab (a private window?). Keep it open until you download." and use a `MemoryJobStore`.

- [ ] **Step 1: Write the failing test** `e2e/converter.pages.spec.ts`. Route `**/huggingface.co/**` and `**/*.hf.co/**` to abort so no model downloads. `e2e/global-setup.ts` writes the fixtures with the Task 3 and Task 6 helpers: a DRM EPUB, a scanned PDF and a three-chapter EPUB with `<dc:language>fr</dc:language>`.
  - "Try a sample" → title field "Five Fables from Aesop"; six chapters with "Opening pages" unticked; "What will be read" starts with "The Fox and the Grapes"; "Show what was left out" shows "FIVE FABLES FROM AESOP" struck through and labelled "running header";
  - the DRM EPUB → the alert reads "This book is locked with DRM, so we can't read it."; the scanned PDF → "This PDF is scanned pages, not text. We can't read scanned books yet.";
  - the French EPUB → the language warning;
  - with the model blocked → "We couldn't download the voice. Check your connection and try again." and a Retry button;
  - by keyboard alone: Tab to the chapter list, Space unticks a chapter, and the audio length updates; with every chapter unticked, Make audiobook is disabled;
  - axe on the preview: no serious or critical violations.
- [ ] **Step 2: Run** `npm run test:pages`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:pages`, `npm test` and `npm run check`. Expected: PASS, 0 errors.
- [ ] **Step 5: Commit** `feat: build the converter`.

### Task 22: Content pages and voice samples

**Gate:** as in Task 20.

**Files:**
- Create: `src/layouts/Content.astro`, `src/pages/how-it-works.md`, `src/pages/voices.astro`, `src/pages/faq.astro`, `src/pages/guides/index.astro`, `src/pages/guides/audiobook-on-iphone.md`, `src/pages/guides/audiobook-on-android.md`, `src/pages/guides/getting-the-best-from-pdfs.md`, `src/pages/privacy.md`, `src/pages/terms.md`, `src/pages/about.md`, `scripts/make-voice-samples.mjs`, `public/voices/<id>.mp3` (nine)
- Modify: `src/components/SiteHeader.astro`, `src/components/SiteFooter.astro`
- Test: `e2e/content.pages.spec.ts`

**Interfaces:**
- Consumes: `loadKokoro` (Task 18), `VOICES` (Task 11), `SOURCE_URL` (Task 1), the layout pieces and `AdSlot` (Task 20).

`Content.astro` wraps these pages and puts one `inArticle` ad slot after the article, above the footer.

What the pages say (write them with the human-writing skill):
- how-it-works: the spec's pipeline in plain words; why it takes a while, with the spec's speeds by browser; what the voice gets wrong (unusual names, invented words, tables).
- voices: each voice's name and accent with an `<audio controls>` sample.
- faq, one heading per question: Is it free? Does my book get uploaded? Why does it take so long? Which browser is fastest? Can I close the tab? Why can't it read my PDF? Where is the audio kept, and how do I delete it? Which apps play M4B files? Can I use it on my phone? Which languages does it speak? Do I need to download the voice every time?
- guides, at least 600 words each: an audiobook on an iPhone (Apple Books, BookPlayer); on Android (a player app, M4B versus a folder of MP3s); getting the best from PDFs (text versus scanned, reading the preview, unticking front matter, two-column papers, footnotes).
- privacy: what is stored (parts of the audiobook, in this browser, until deleted) and what isn't (the book never leaves the device); the voice model comes from Hugging Face; AdSense and its cookies, with Google's consent message in the EEA, UK and Switzerland; no analytics.
- terms: convert only books you have the right to use; the site doesn't remove DRM; no warranty.
- about: what the site is and why; open source under GPL-3.0, linking `SOURCE_URL` once it's set. No personal names.
- Voice samples: `node scripts/make-voice-samples.mjs` loads `loadKokoro('cpu', …)`, speaks "Hello, I'm {name}. I can read your book aloud, chapter by chapter, right here in your browser. Your file never leaves your computer." for each voice at speed 0.9, trims it, and encodes a 48 kbps MP3 with `wasm-media-encoders` to `public/voices/<id>.mp3`. The MP3s are committed.

- [ ] **Step 1: Write the failing test** `e2e/content.pages.spec.ts`: every content page answers 200 with one `h1`, a unique title and description, and no serious or critical axe violations; each guide's `<main>` holds at least 600 words; `/voices` has nine `<audio>` elements whose sources answer 200; `/faq` has the eleven questions as headings; the header and footer link to every content page; `/privacy` mentions "Hugging Face" and "AdSense".
- [ ] **Step 2: Run** `npm run test:pages`. Expected: the new tests FAIL.
- [ ] **Step 3: Write the pages and run the sample script.**
- [ ] **Step 4: Run** `npm run test:pages`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: add content pages and voice samples`.

### Task 23: End-to-end conversion with the real model

**Files:**
- Create: `e2e/convert.spec.ts`, `e2e/cloudflare-headers.ts`
- Modify: `playwright.config.ts` (a `convert` project: Chromium, `testMatch: 'convert.spec.ts'`, a 30-minute timeout, and a persistent context whose profile lives in `.cache/pw-profile`, so the 88 MB model downloads only once)

**Interfaces:**
- Consumes: the converter (Task 21), `parseMp4` and `findBox` (Task 15).

- [ ] **Step 1: Write the test.** Serve the site through `e2e/cloudflare-headers.ts`, a `context.route` handler that adds to each same-origin response the headers `dist/_headers` gives its path (joining a header set by two rules with ", ", as Cloudflare does), so the conversion runs under the real Content Security Policy. Open `/?device=wasm`, press "Try a sample", untick the third, fourth and fifth fables, choose M4B, press Make audiobook, wait up to 25 minutes for "Download M4B", download and parse the file. Expected: two chapters, "The Fox and the Grapes" and "The Lion and the Mouse"; the second starts after 0 and before the end; the text track's durations add up to the `mdhd` duration; `©nam` is "Five Fables from Aesop", `©ART` is "Aesop", and `covr` is present; "Listen now" became enabled before the download button appeared.
- [ ] **Step 2: Run** `npm run test:convert`. Expected: PASS. This is the first time `encode.ts`, the worker and the M4B writer run together in a browser, under the real Content Security Policy. Playwright's Chromium has no AAC encoder of its own, so the run exercises the WASM AAC add-on. A failure belongs to the task that owns the failing piece: write a failing unit test there where one can show it, then fix it and ledger it.
- [ ] **Step 3: Commit** `test: convert the sample end to end with the real model`.

### Task 24: The owner's docs and the device checklist

**Files:**
- Create: `docs/deploy.md`, `docs/device-checklist.md`
- Modify: `README.md`, `NOTICE.md`

- [ ] **Step 1: Write `docs/deploy.md`**, the owner's own steps in plain words:
  1. Create the Cloudflare Pages project from the repo: build command `npm run build`, output `dist`, Node 22.
  2. Buy and connect a domain, then set the `SITE_URL` environment variable.
  3. Apply to AdSense once the content pages are live.
  4. Put the publisher id in `ADSENSE.client` and the three ad unit ids in `ADSENSE.slots` (`src/config.ts`).
  5. Turn on Google's consent message in AdSense "Privacy & messaging" for the EEA, the UK and Switzerland.
  6. Check that `/ads.txt` shows the publisher line.
  7. If ads don't load under the page's Content Security Policy, delete the first `Content-Security-Policy` line in `public/_headers`; the worker policy stays.
  8. Publishing the source under GPL-3.0 means pushing the repo somewhere public and setting `SOURCE_URL`.
- [ ] **Step 2: Write `docs/device-checklist.md`**, with the spec's list and the checks this plan's calls need:
  - each desktop browser, iPhone Safari and Android Chrome;
  - the M4B in Apple Books (chapters from the QuickTime track), BookPlayer and an Android player (chapters from `chpl`); the MP3 ZIP in a desktop player;
  - a real DRM-free novel, a two-column paper, a textbook PDF, a scanned PDF and a DRM-locked EPUB;
  - ads loading with both CSP policies live;
  - MP3 export in Safari (the add-on's nested worker) and M4B in Chrome on Windows (24 kHz may fall to the WASM encoder);
  - a private window (the no-OPFS notice); two tabs on one book; closing the tab mid-book and continuing; a laptop going to sleep mid-book;
  - the first audio within about a minute on a laptop with WebGPU; the 12-hour warning on a machine without it.
- [ ] **Step 3: Finish `README.md`** (what the site is; `npm install`, `npm run dev`, `npm test`, `npm run test:pages`, `npm run test:convert`; the licence) and check `NOTICE.md` against every package that ships in `dist/`.
- [ ] **Step 4: Run** `npm test`, `npm run test:pages` and `npm run build`. Expected: all pass.
- [ ] **Step 5: Commit** `docs: add deploy steps and the device checklist`.
