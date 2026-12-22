# EPUB/PDF to Audiobook

A free website that turns an EPUB or a text PDF into an audiobook in the visitor's own browser. The voice is Kokoro, an open speech model, which runs on the visitor's graphics chip where the browser allows it (WebGPU) and on the processor everywhere else (WebAssembly). The book never leaves their device. Out comes one M4B file with chapters, or a ZIP of MP3s. Google ads on the pages pay for the site.

It's a static Astro site with one Svelte island, the converter. The design and the reasons behind it are in [the spec](docs/superpowers/specs/2026-12-12-epub-pdf-to-audiobook-design.md); [the plan](docs/superpowers/plans/2026-12-12-epub-pdf-to-audiobook.md) is how it was built.

## Running it

You need Node 22.23.4 or later, because Astro 7.5.1 refuses anything older. The build and the tests ran on Node 26.8.1.

```bash
npm install
npm run dev
```

The site is then at http://localhost:4321. `npm run build` writes it to `dist/`. Both first copy ONNX Runtime's WebAssembly, the voice files, pdf.js's image decoders and the fonts' licences out of `node_modules` into `public/`, since the site serves them itself. The model comes from Hugging Face.

The look is described in [DESIGN.md](DESIGN.md). The pictures at the top of the pages are kept in the repo; `node scripts/make-pictures.mjs` draws them again after a change to their shapes.

## Tests

| Command | What it checks |
|---|---|
| `npm test` | Vitest, in a few seconds: reading EPUBs and PDFs, the speech rules, splitting a book into parts, the encoders, the M4B, MP3 and ZIP writers, and the pages. A fake voice stands in for the model. |
| `npm run check` | Types in the `.astro` and `.svelte` files. |
| `npm run test:pages` | Playwright and Chromium on the built site, with the model blocked: every page, the links, accessibility in all three themes, and the converter up to the point where it needs the voice. |
| `npm run test:convert` | Playwright makes the sample book with the real voice, under the site's own headers, and checks the M4B it downloads. It takes a few minutes. The first run downloads the 88 MB model into `.cache/pw-profile`, and later runs reuse it. |

Before the first Playwright run, install its browser with `npx playwright install chromium`.

Phones, other browsers, audiobook players and listening by ear are on [the device checklist](docs/device-checklist.md).

## Putting it online

[docs/deploy.md](docs/deploy.md) has the steps that need the owner's accounts: Cloudflare Pages, the domain, AdSense and publishing the source.

## Licence

The site's source is under the GNU General Public License, version 3 or later (`LICENSE`). The voice needs phonemizer, which is built from eSpeak NG, and eSpeak NG is under the GPL. Everything else the site ships keeps its own licence; [NOTICE.md](NOTICE.md) lists each one.
