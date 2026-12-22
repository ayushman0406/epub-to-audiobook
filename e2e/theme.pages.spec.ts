import { expect, type Page, test } from '@playwright/test';
import { SKY, type Theme } from '../src/lib/site/theme';
import { blockModel } from './no-model';
import { pictures } from './themes';

// Here the clock decides, so these visitors haven't picked a theme.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'Asia/Kolkata' });

test.beforeEach(async ({ page }) => {
  await blockModel(page);
});

const PAPER: Record<Theme, string> = { day: 'rgb(251, 250, 247)', sunset: 'rgb(50, 20, 60)', night: 'rgb(14, 21, 48)' };

/** A time of day in India. */
const at = (time: string) => new Date(`2026-12-22T${time}:00+05:30`);

/** The page wears this theme: its colours, its picture and the browser's own bar. */
async function expectTheme(page: Page, theme: Theme, picture = 'wide') {
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect(page.locator('body')).toHaveCSS('background-color', PAPER[theme]);
  await expect(page.locator('html')).toHaveCSS('color-scheme', theme === 'day' ? 'light' : 'dark');
  await expect.poll(() => pictures(page)).toEqual([expect.stringContaining(`${picture}-${theme}-`)]);
  const bars = await page.evaluate(() => ({
    sky: getComputedStyle(document.documentElement).getPropertyValue('--sky').toUpperCase(),
    bar: [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map(({ content }) => content.toUpperCase()),
  }));
  expect(bars).toEqual({ sky: SKY[theme], bar: [SKY[theme], SKY[theme]] });
}

for (const [time, theme] of [['05:59', 'night'], ['06:00', 'day'], ['16:59', 'day'], ['17:00', 'sunset'], ['19:59', 'sunset'], ['20:00', 'night']] as const) {
  test(`is ${theme} at ${time}`, async ({ page }) => {
    await page.clock.setFixedTime(at(time));
    await page.goto('/');
    await expectTheme(page, theme);
    await page.goto('/faq');
    await expectTheme(page, theme, 'strip');
  });
}

test.describe('in New York', () => {
  test.use({ timezoneId: 'America/New_York' });

  test('goes by the clock there', async ({ page }) => {
    // Half past five in the evening in India is seven in the morning in New York.
    await page.clock.setFixedTime(at('17:30'));
    await page.goto('/');
    await expectTheme(page, 'day');
  });
});

test.describe('on a device set to dark', () => {
  test.use({ colorScheme: 'dark' });

  test('goes by the clock all the same', async ({ page }) => {
    await page.clock.setFixedTime(at('10:00'));
    await page.goto('/');
    await expectTheme(page, 'day');
  });
});

test('has its theme before there is anything to show', async ({ page }) => {
  await page.clock.setFixedTime(at('18:00'));
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.body) return;
      Object.assign(window, { themeAtFirst: document.documentElement.dataset.theme ?? 'none' });
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/');
  expect(await page.evaluate(() => (window as unknown as { themeAtFirst: string }).themeAtFirst)).toBe('sunset');
});

for (const [picture, viewport, files] of [
  ['wide', { width: 1280, height: 800 }, ['strip-sunset-1920', 'wide-sunset-1920']],
  ['phone', { width: 390, height: 844 }, ['phone-sunset-960', 'strip-sunset-1920']],
] as const) {
  test(`downloads the ${picture} picture and the strip of one theme, once each`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.clock.setFixedTime(at('18:00'));
    const asked: string[] = [];
    page.on('request', (request) => {
      const [name, ...rest] = new URL(request.url()).pathname.split('/').pop()!.split('.');
      if (rest.at(-1) === 'webp') asked.push(name!);
    });
    await page.goto('/', { waitUntil: 'networkidle' });
    expect(asked.sort()).toEqual(files);
  });

  test(`asks for the ${picture} picture before the styles have come`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.clock.setFixedTime(at('18:00'));
    const asked = page.waitForRequest(RegExp(`/${picture}-sunset-`), { timeout: 5_000 });
    await page.route('**/*.css', async (route) => {
      await asked.catch(() => {});
      await route.continue();
    });
    await page.goto('/');
    await asked;
  });
}

for (const [colorScheme, theme] of [['light', 'day'], ['dark', 'night']] as const) {
  test(`is ${theme} without JavaScript on a device set to ${colorScheme}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, colorScheme, baseURL });
    const page = await context.newPage();
    await page.goto('/faq');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme');
    const look = () => page.evaluate(() => {
      const root = document.documentElement;
      const tokens = [...root.computedStyleMap()].filter(([name]) => name.startsWith('--')).map(([name, value]) => `${name}: ${value}`);
      return { tokens: tokens.sort(), scheme: getComputedStyle(root).colorScheme, paper: getComputedStyle(document.body).backgroundColor };
    });
    const without = await look();
    expect(without.paper).toBe(PAPER[theme]);
    expect(without.tokens.length).toBeGreaterThan(20);
    // The same values as in the theme itself, down to the last one.
    await page.locator('html').evaluate((root, name) => { root.dataset.theme = name; }, theme);
    expect(without).toEqual(await look());
    await expect.poll(() => pictures(page)).toEqual([expect.stringContaining(`strip-${theme}-`)]);
    await context.close();
  });
}
