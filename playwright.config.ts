import { defineConfig, devices } from '@playwright/test';
import { THEME_KEY } from './src/lib/site/theme';

const SITE = 'http://localhost:4321';

export default defineConfig({
  testDir: 'e2e',
  // Writes the books the page tests choose: a DRM EPUB, a scanned PDF, a French EPUB and a PDF with a JPEG 2000 cover.
  globalSetup: './e2e/global-setup.ts',
  use: { baseURL: SITE },
  projects: [
    {
      name: 'pages',
      testDir: 'e2e',
      testMatch: '*.pages.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        // Someone who has picked the day theme, so that the hour the tests run at makes no difference. e2e/themes.ts picks another.
        storageState: { cookies: [], origins: [{ origin: SITE, localStorage: [{ name: THEME_KEY, value: 'day' }] }] },
      },
    },
    {
      // The sample made with the real voice. The spec opens a browser whose profile lives in .cache/pw-profile, so the voice
      // model downloads once; Playwright's config can't open a persistent context itself.
      name: 'convert',
      testDir: 'e2e',
      testMatch: 'convert.spec.ts',
      timeout: 30 * 60_000,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    // --ignore-lock keeps the server in the foreground: Astro moves it to the background when it thinks an AI agent ran it,
    // and Playwright would take that for a crash.
    command: 'npm run build && npm run preview -- --port 4321 --ignore-lock',
    url: SITE,
    // A server left running would serve an old build without rebuilding.
    reuseExistingServer: false,
  },
});
