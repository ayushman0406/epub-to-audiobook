import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { VOICES } from '../../src/lib/tts/voices';

const out = mkdtempSync(join(tmpdir(), 'runtime-assets-'));
afterAll(() => rmSync(out, { recursive: true }));

it('copies the files the workers fetch from our own site', () => {
  execFileSync(process.execPath, ['scripts/copy-runtime-assets.mjs', out]);
  const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name)).map((path) => ({ name: path.slice(out.length + 1), size: statSync(path).size }));
  const names = files.map(({ name }) => name);
  expect(names.filter((name) => name.startsWith('ort/')).sort()).toEqual(['ort/ort-wasm-simd-threaded.jsep.mjs', 'ort/ort-wasm-simd-threaded.jsep.wasm']);
  expect(names.filter((name) => name.startsWith('kokoro/')).sort()).toEqual(VOICES.map(({ id }) => `kokoro/voices/${id}.bin`).sort());
  expect(files.filter(({ name }) => name.startsWith('kokoro/')).map(({ size }) => size)).toEqual(VOICES.map(() => 522_240));
  // What pdf.js needs to draw covers stored as JPEG 2000 or JBIG2.
  expect(names.filter((name) => name.startsWith('pdfjs/')).sort()).toEqual([
    'pdfjs/LICENSE_JBIG2', 'pdfjs/LICENSE_OPENJPEG', 'pdfjs/LICENSE_PDFJS_JBIG2', 'pdfjs/LICENSE_PDFJS_OPENJPEG', 'pdfjs/jbig2.wasm', 'pdfjs/openjpeg.wasm',
  ]);
  // The Open Font License has to travel with the fonts.
  for (const name of ['fonts/OFL-Literata.txt', 'fonts/OFL-Atkinson-Hyperlegible-Next.txt']) {
    expect(names).toContain(name);
    expect(readFileSync(join(out, name), 'utf8')).toMatch(/^Copyright [\s\S]*SIL OPEN FONT LICENSE Version 1\.1/);
  }
  // Cloudflare Pages serves nothing over 25 MiB.
  for (const { name, size } of files) expect(size, name).toBeLessThan(25 * 1024 * 1024);
});
