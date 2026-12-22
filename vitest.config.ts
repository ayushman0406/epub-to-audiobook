import { getViteConfig } from 'astro/config';
import { defineConfig } from 'vitest/config';
import { FONTS } from './fonts.config.mjs';

export default defineConfig({
  test: {
    testTimeout: 30_000,
    projects: [
      { extends: true, test: { name: 'unit', environment: 'node', include: ['tests/**/*.test.ts'], exclude: ['tests/site/**'] } },
      // Astro components need Astro's Vite plugins. configFile: false leaves out astro.config.mjs, whose browser export
      // conditions would change which builds of packages the other tests get.
      getViteConfig(
        { test: { name: 'site', environment: 'node', include: ['tests/site/**/*.test.ts'], testTimeout: 30_000 } },
        { configFile: false, site: 'https://example.com', fonts: FONTS },
      ),
    ],
  },
});
