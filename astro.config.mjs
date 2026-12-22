import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import sitemap from '@astrojs/sitemap';
import { FONTS } from './fonts.config.mjs';

export default defineConfig({
  site: process.env.SITE_URL ?? 'https://epub-pdf-to-audiobook.pages.dev',
  output: 'static',
  // pdf-to-mp3.html, which Cloudflare Pages serves at /pdf-to-mp3, the address the links, canonical URLs and sitemap use.
  build: { format: 'file' },
  trailingSlash: 'never',
  fonts: FONTS,
  integrations: [svelte(), sitemap({ filter: (page) => !/\/(?:404|500)$/.test(page) })],
  vite: {
    // The first one stops ONNX Runtime from bringing along a second copy of the 21 MB file in public/ort. The others are Vite's own.
    resolve: { conditions: ['onnxruntime-web-use-extern-wasm', 'module', 'browser', 'development|production'] },
    worker: {
      format: 'es',
      // A folder of its own, so that public/_headers can give the worker a stricter policy than the pages.
      rolldownOptions: { output: { entryFileNames: 'workers/[name]-[hash].js' } },
    },
  },
});
