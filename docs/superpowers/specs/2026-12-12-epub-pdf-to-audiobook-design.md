# EPUB/PDF to Audiobook: design

Date: 2026-12-12
Status: approved by the owner on 2026-12-12
Working name: EPUB/PDF to Audiobook

## What this is

A free website that turns an EPUB or PDF the visitor already has into an audiobook. It does only that. The speech model runs in the visitor's browser, so the book never leaves their device and a conversion costs us nothing. Google ads on the pages pay for the site.

The voice model is Kokoro, which runs in a browser through kokoro-js. The pacing rules are under "Turning text into speech".

## Why, and what success looks like

The site should cost next to nothing to run. For v1, success means:

- A visitor drops in a typical novel (EPUB) or a text PDF and gets an audiobook that sounds natural, with chapters, title, author and cover.
- PDFs come out clean, with no running headers, page numbers, footnotes or split words read aloud.
- Each conversion costs nothing. The only running cost is the domain.
- The ad account stays in good standing because the site never stores or serves anyone's book.

## What comes first

Three things, in this order:

1. PDFs, read properly, in the browser.
2. Kokoro's voice. Its best voice is af_heart, graded A by its authors.
3. Listening starts within about a minute, while the rest of the book is still being made.

The price is speed: roughly 2 hours for a 10-hour book in Chrome on a laptop with a usable graphics chip, and much longer without one.

## Approaches considered

| Approach | What it gives | What it costs |
|---|---|---|
| Kokoro in the visitor's browser (chosen) | $0 per book, static hosting, private by design | Slow on weak machines; a one-time model download of 88–310 MB; English only |
| Our own GPU server running Kokoro | 35–100× real time, works on any phone | An always-on GPU costs hundreds of dollars a month; uploaded books sit on our server, which invites takedowns and risks the ad account |
| A paid voice API (OpenAI, ElevenLabs) | The best voices | $7.50–40 per novel, so every free conversion loses money |

The owner chose the browser on 2026-12-11, and on 2026-12-12 the focus on PDFs and Kokoro's voice. A server version is out of scope here.

## Goals for v1

- Accept an EPUB (version 2 or 3) or a text-based PDF, by drag and drop or a file picker. No size limit; books over 1,500 pages or 40 hours of audio get a warning.
- Show what will be read before anything starts: cover, title, author (editable), the chapter list with front and back matter unticked, and the opening text exactly as it will be spoken. For PDFs the preview can also show what was left out (headers, page numbers, footnotes), struck through.
- Let the visitor pick a voice (with a preview), a speed and a format: M4B, the default, or MP3.
- Time the visitor's device on a short passage and show a real estimate before they commit.
- Start playback within about a minute of pressing "Make audiobook" on a laptop with WebGPU, and keep playing as later parts finish.
- Survive a closed tab, a crash or a reload. Picking the same file again offers to continue from the last saved part.
- Produce one M4B with chapter marks, title, author and cover, or a ZIP holding one tagged MP3 per chapter.
- Work in the current and previous major versions of Chrome, Edge, Safari and Firefox on desktop. On phones, previews and listening work; whole books are best effort, because phones pause the page when the screen locks.
- Work by keyboard and with screen readers. Many people who want books read aloud rely on one.
- Show ads outside the tool, and ship the content pages that search traffic and ad approval need.

## Non-goals for v1

- Scanned PDFs. There is no OCR; say so plainly when one comes in.
- Languages other than English. kokoro-js ships only its 28 English voices. The model also has Hindi, Spanish, French and other voices, which a later version could add with its own phonemizing. If a book declares another language, warn but allow.
- Server-side conversion, accounts, payments, or saving books to any cloud.
- Editing the book's text, custom pronunciations, voice blending.
- A mobile app.

## Anti-goals

Any of these would make the site a failure even if everything else worked:

- The site receiving, storing or serving anyone's book or audio.
- Removing DRM, or explaining how. A locked book gets a plain refusal.
- Ads inside the converter or player, ads that make sound, or ads that shift the controls while someone is using them.
- Presenting the voice as human or the result as flawless. Say what it gets wrong: unusual names, invented words, tables.

## Constraints found during research

- kokoro-js 1.2.1 (Apache-2.0) runs `onnx-community/Kokoro-82M-v1.0-ONNX`, loaded from the Hugging Face CDN and cached by the browser. Pin the model to a fixed Hugging Face revision so an upstream change can't alter a voice halfway through a book. WebGPU runs the fp32 model (310 MB); without WebGPU, WASM runs the 8-bit model (`model_quantized.onnx`, 88 MB). The library exposes `generate(text, {voice, speed})` and `generate_from_ids(ids, {voice, speed})` and returns 24 kHz mono audio. Input past about 510 phoneme tokens gets cut off, so text must be split before it reaches the model.
- Speed on WebGPU (HeadTTS benchmark): about 5× real time in Chrome and Edge, 3× in Safari, 1.5× in Firefox. WASM is slower.
- kokoro-js depends on `phonemizer` 1.2.1. That package is labelled Apache-2.0 but is built from eSpeak NG, which is GPL-3.0. My call: publish the site's source under GPL-3.0 at launch. It costs nothing, but anyone could copy the site. The owner can overrule this.
- Multi-threaded WASM needs cross-origin isolation (the COOP and COEP headers), and those headers break AdSense's iframes. The site won't set them, so the WASM fallback runs on one thread.
- `DOMParser` doesn't exist in Web Workers or in Node. Any parsing that runs in a worker or a Node test needs a library parser, such as htmlparser2 or @xmldom/xmldom.
- Mediabunny 1.66 (MPL-2.0) writes MP4 and MP3 files. Its add-ons encode AAC (from libavcodec) and MP3 (from LAME) in browsers whose WebCodecs can't, Firefox among them. It doesn't write MP4 chapters (its code mentions chapters only when reading Matroska), so the chapter track is ours to write.
- Static hosting on Cloudflare Pages' free plan. Its 25 MiB per-file limit is why the model stays on Hugging Face.
- AdSense needs the owner's account, an `ads.txt` file, a privacy policy, a Google-certified consent banner for visitors from the EEA, UK and Switzerland, and enough original content to pass review.

## How it works

### The page

```
┌────────────────────────────────────────────────────────────┐
│ EPUB/PDF to Audiobook            PDF  EPUB  Voices  Guides  │
│                                                            │
│  Turn an EPUB or PDF into an audiobook.                    │
│  The voice runs on your computer. Your book never leaves.  │
│ ┌────────────────────────────────────────────────────────┐ │
│ │        Drop an EPUB or PDF here, or choose a file       │ │
│ │                    [ Try a sample ]                     │ │
│ └────────────────────────────────────────────────────────┘ │
│                    (ad, below the tool)                    │
│  How it works · Why it takes a while · FAQ                 │
└────────────────────────────────────────────────────────────┘

After a file is read:
┌────────────────────────────────────────────────────────────┐
│ [cover]  The Title                          Author Name     │
│          312 pages · about 9 h 40 min of audio              │
│  Chapters                       What will be read           │
│  ☐ Copyright                    "Chapter One. It was a      │
│  ☑ 1. The Beginning             bright cold day in..."      │
│  ☑ 2. ...                                                   │
│  Voice [Heart ▾] ▶ Hear it   Speed [0.9 ▾]  Format [M4B ▾]  │
│  About 1 h 55 min on this computer.    [ Make audiobook ]   │
└────────────────────────────────────────────────────────────┘

While it runs: an overall progress bar, ticks on finished parts,
a "Listen now" player, Pause, time left, "keep this tab open".
```

The visual design is the builder's call, shown to the owner as a mockup before any UI is built.

### Pipeline

1. Read the file into a `Book`: title, author, language, cover image, and ordered chapters, each a list of blocks (heading, paragraph or scene break).
2. Make speech text for every block: what to say, which can differ from what's printed.
3. Cut the ticked chapters into parts of roughly 2–4 minutes of audio, always at paragraph boundaries. A part is the unit of rendering, saving, resuming and early listening.
4. Render each part in a Web Worker with kokoro-js, sentence by sentence, trimmed and joined with the pauses below.
5. Encode each part (AAC for M4B, MP3 for MP3) and save its packets and its length in samples to the browser's Origin Private File System (OPFS). A job is keyed by the SHA-256 of the file plus voice, speed, format and the pipeline version.
6. Play finished parts in order while the rest renders.
7. Export by joining the saved packets into one M4B with chapter marks, or one MP3 per chapter in a ZIP. Chapter start times come from the saved sample counts.

### Reading EPUBs

- Unzip with fflate. Follow `META-INF/container.xml` to the OPF, then the spine for reading order. Skip spine items marked `linear="no"`.
- Take title, author, language and cover from the OPF: the EPUB 3 `cover-image` property, or the EPUB 2 `<meta name="cover">`.
- Take chapters from the EPUB 3 nav document or the EPUB 2 NCX, mapped onto spine positions and fragment ids. With no usable table of contents, each spine document is a chapter, named by its first heading.
- Untick front and back matter by default when its `epub:type` or title marks it as cover, title page, copyright, contents, dedication, acknowledgements, index, "also by" or about the author.
- In each document, read headings, paragraphs, list items and block quotes. Drop scripts, styles, images, page-break markers, note references (`epub:type="noteref"`) and the bodies of footnotes and endnotes. An `<hr>`, or a line such as `* * *` or `⁂`, becomes a scene break.
- Refuse DRM. If `META-INF/encryption.xml` lists any content document under an algorithm other than the two font-obfuscation ones (`http://www.idpf.org/2008/embedding` and `http://ns.adobe.com/pdf/enc#RC`), or the file carries `rights.xml`, `sinf.xml` or `license.lcpl`, say: "This book is locked with DRM, so we can't read it." Font obfuscation on its own is fine; plenty of DRM-free books use it.

### Reading PDFs

This matters most, so it gets the most care and the most tests.

- Use pdf.js (`pdfjs-dist` 6.x, Apache-2.0) in its own worker to get positioned text runs for each page.
- Refuse password-locked PDFs and DRM PDFs that pdf.js can't open. Refuse PDFs whose permissions forbid extracting text even for accessibility: "The publisher turned off copying text in this PDF, so we can't read it."
- Detect scanned PDFs (most pages carry fewer than about 20 characters of text) and say: "This PDF is scanned pages, not text. We can't read scanned books yet."
- Group runs that share a baseline into lines, ordered left to right, with spaces where the gaps call for them.
- Find columns by looking for a vertical gutter that no line crosses through most of the text area. Read the left column, then the right. Handle one to three columns.
- Drop running headers and footers: lines in the top or bottom tenth of a page whose text, with digits masked, repeats on at least three pages and at least a quarter of all pages. Drop lines that hold only a page number, arabic or roman, with or without "Page".
- Drop footnotes: the block of smaller type (about 85% of the body size or less) below the body text at the foot of a page. Drop superscript note markers inside the body.
- Rejoin split words: a line that ends in a hyphen, followed by one that starts in lowercase, joins without the hyphen.
- Start a new paragraph at a larger than usual gap (about 1.4× the median line spacing) or at an indented first line. Carry a paragraph across a page break when the page ended mid-sentence.
- Treat short lines set noticeably larger than body text (about 1.25×), or in bold on their own, as headings.
- Take chapters from the PDF outline when there is one; otherwise from the largest heading size that appears more than once; otherwise from 20-page ranges named "Pages 1–20".
- Render page 1 to a JPEG for the cover.
- Drop captions, tables and lines that are mostly symbols (equations) on a best-effort basis.

### Turning text into speech

The pacing rules:

- Pauses: 0.9 s after a heading, 0.55 s after a paragraph, 2.2 s after a chapter, 0.32 s between sentences, 0.18 s where a long sentence is split at a clause, 1.2 s at a scene break.
- Trim quiet from the start and end of every generated piece before adding pauses (amplitude floor 0.004, keeping a 0.06 s margin).
- Default speed 0.9, with 0.8, 1.0, 1.1 and 1.25 on offer.
- Each chapter starts by speaking its title.

Speech text rules, each covered by tests:

- Split sentences with `Intl.Segmenter`. A sentence too long for the model (aim for under about 400 phoneme tokens, checked in tests with the real phonemizer) splits at semicolons, colons and dashes, then commas.
- Expand common abbreviations: Mr., Mrs., Dr., St., No., vs., e.g., i.e., p., pp., Fig., Ch., Vol. Turn Roman numerals in headings into numbers ("Chapter XIV" becomes "Chapter 14").
- Find out what kokoro-js already normalizes, then fill the gaps: years, ordinals, money, percentages, times, number ranges.
- Drop bracketed citation numbers such as [12] or [3–5]. Say "link" for a URL.
- Turn curly quotes, dashes and ellipses into plain punctuation the model handles well.

### Voices

Offer the best-graded voices, best first: af_heart (the default), af_bella, af_nicole, bf_emma, am_fenrir, am_michael, am_puck, bm_george, bm_fable. A Voices page plays a sample of each; the samples are generated once with kokoro-js in Node and committed as small audio files. The preview on the converter reads a passage from the visitor's own book.

### Rendering in the browser

- The model download starts as soon as a book has been read, with its size on screen (310 MB or 88 MB, once per browser). The timing check runs when it arrives. The "about a minute" goal counts from a downloaded model.
- kokoro-js runs in a dedicated Web Worker. Try WebGPU with the fp32 model first. If WebGPU is missing, or a short self-test produces silence or an error, use WASM with the 8-bit model.
- The self-test doubles as the timing check. The estimate is the measured real-time factor times the audio length of the ticked chapters, from word counts at first and corrected as parts finish. Past 12 hours, say so plainly and suggest Chrome or Edge on a computer.
- If the GPU fails partway through, switch to WASM and continue from the last saved part.
- Hold a Screen Wake Lock while rendering, and warn that a sleeping laptop stops the work. On desktop, rendering continues in a background tab. On phones it pauses while the page is hidden and picks up from the last saved part.
- Before starting, ask for persistent storage (`navigator.storage.persist()`) and check free space (`navigator.storage.estimate()`). A 10-hour book needs about 220 MB.
- Settings lock once a book starts. Changing voice, speed or format starts a new job, and the old one stays until deleted.
- The page lists the books saved on this device with progress, size, Continue and Delete.

### Audio and files

- Encode at 24 kHz mono, 48 kbps. That's enough for one voice, and it works out to about 22 MB per hour. Use AAC-LC through WebCodecs where the browser supports it, otherwise Mediabunny's AAC add-on. Use Mediabunny's LAME add-on for MP3. If a platform encoder won't take 24 kHz, resample.
- The M4B is one file tagged with title, author, album (the title), genre "Audiobook" and cover. Chapters are written twice, because players read different ones: a QuickTime chapter text track referenced from the audio track, which Apple Books reads, and a Nero `chpl` atom, which many Android players read. Since Mediabunny writes neither, the builder either writes the MP4 directly from the saved AAC packets or adds the chapter boxes to Mediabunny's output. Either way the file streams from OPFS into a Blob, so a 300 MB book never sits in memory as one array.
- The MP3 option gives one file per chapter, tagged with chapter title, the book title as album, author, track number and cover, zipped without compression.
- Files are named "Title - Author.m4b" and "Title - Author (MP3).zip", with unsafe characters removed.

### Pages

Astro builds static pages. The converter is a Svelte island, embedded on every converter page with that page's default format.

- Converter pages: `/` (EPUB and PDF, M4B), `/pdf-to-audiobook`, `/pdf-to-mp3`, `/epub-to-audiobook`, `/epub-to-m4b`, `/epub-to-mp3`.
- Content pages: `/how-it-works`, `/voices`, `/faq`, and three guides at launch (an audiobook on an iPhone, an audiobook on Android, getting the best out of PDFs).
- `/privacy`, `/terms`, `/about`.
- Every page gets its own title, description and Open Graph tags. A sitemap and robots.txt are generated.

The page copy is written plainly, and the owner reads it before launch.

### Ads

- AdSense, with the publisher ID in a single config value. Until it's set, ad slots render nothing and the site works without them.
- Two units on converter pages, both outside the tool and the player; one or two on content pages. Auto ads stay off, because they can land inside the tool.
- Google's own consent message (AdSense "Privacy & messaging") for visitors from the EEA, UK and Switzerland.
- `ads.txt` at the site root.

### Privacy and trust

- The page talks only to its own files, Hugging Face (the model and voices) and Google's ad servers. A Content Security Policy limits `connect-src` to those. If AdSense can't run under it, the policy moves to the workers, which hold the book.
- No analytics beyond AdSense's own reports.
- The privacy page says what's stored (parts of the audiobook, in this browser, until deleted) and what isn't (the book never leaves the device). The terms say to convert only books you have the right to use.

## Testing

- Unit tests with Vitest:
  - The EPUB reader, on fixture books built inside the tests with fflate: TOC mapping, nav versus NCX, cover, `linear="no"`, front matter, DRM versus font obfuscation.
  - The PDF reader, on fixture PDFs built with pdf-lib: headers, footers, page numbers, two columns, footnotes, split words, outline, scanned pages.
  - Speech text rules, and sentence and clause splitting with the real phonemizer.
  - Pause and trim arithmetic, and cutting the book into parts.
  - The M4B writer, checked by parsing its output back: sample tables, chapter track, `chpl`, tags, cover.
  - MP3 tags, saving and resuming against a fake OPFS, and the time estimate.
- A pipeline test in Node. A fake voice that returns tones runs book → parts → encoded audio → M4B, and the chapter times are checked against the sample counts.
- One Playwright test in Chromium. It converts the bundled sample with the real model on WASM, downloads the M4B and checks its chapters. It fetches the 88 MB model once and caches it, and it runs as its own npm script, apart from the unit tests.
- A device checklist in `docs/device-checklist.md`:
  - each desktop browser, iPhone Safari and Android Chrome;
  - the M4B in Apple Books, BookPlayer and an Android player, and the MP3 ZIP in a desktop player;
  - a real DRM-free novel, a two-column paper, a textbook PDF, a scanned PDF and a DRM-locked EPUB.

No copyrighted book goes in the repo. The "Try a sample" book is in the public domain or written for the site.

## Repo and delivery

- A new git repo at `~/Documents/GitHub/epub-to-audiobook`, in TypeScript with Node 22 and npm.
- The builder writes `docs/deploy.md` for the owner's own steps: create the Cloudflare Pages project, buy and connect the domain, apply to AdSense, set the publisher ID.
- Nothing is published, pushed or deployed without the owner's say-so.

## Left to the builder

- The visual design (shown as a mockup first), the page copy, and the exact numbers in the PDF heuristics, tuned against the fixtures.
- Library picks where two are named: htmlparser2 or xmldom; writing the MP4 directly or patching Mediabunny's output.
- How "Listen now" moves from one part to the next, provided the joins fall inside the pauses.
- The "Try a sample" book.

## Open for the owner (doesn't block the build)

- The name and domain.
- Publishing the source under GPL-3.0 (my call, above).
