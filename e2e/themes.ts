import type { Page } from '@playwright/test';
import { type Theme, THEME_KEY } from '../src/lib/site/theme';

/** From here on, every page is opened by someone who has picked this theme. */
export const pickTheme = (page: Page, theme: Theme) =>
  page.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_KEY, theme] as const);

/** The files of the pictures on top that can be seen. */
export const pictures = (page: Page) => page.locator('.picture img').evaluateAll((images) => (images as HTMLImageElement[])
  .filter((image) => image.checkVisibility({ opacityProperty: true }) && image.complete && image.naturalWidth > 0)
  .map((image) => new URL(image.currentSrc).pathname.split('/').pop()!.split('.')[0]!));
