import type { Page } from '@playwright/test';

/** Makes the voice download fail at once, so that page tests never fetch the 88 or 310 MB model. */
export async function blockModel(page: Page) {
  await page.route('**/huggingface.co/**', (route) => route.abort());
  await page.route('**/*.hf.co/**', (route) => route.abort());
}
