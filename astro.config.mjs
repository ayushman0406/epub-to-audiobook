import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: process.env.SITE_URL ?? 'https://epub-pdf-to-audiobook.pages.dev',
  output: 'static',
  integrations: [svelte(), sitemap()],
});
