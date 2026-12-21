import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:4321' },
  projects: [
    {
      name: 'pages',
      testDir: 'e2e',
      testMatch: '*.pages.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    // --ignore-lock keeps the server in the foreground: Astro moves it to the background when it thinks an AI agent ran it,
    // and Playwright would take that for a crash.
    command: 'npm run build && npm run preview -- --port 4321 --ignore-lock',
    url: 'http://localhost:4321',
    // A server left running would serve an old build without rebuilding.
    reuseExistingServer: false,
  },
});
