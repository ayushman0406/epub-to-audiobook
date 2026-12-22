import { expect, type Page, test } from '@playwright/test';
import { SKY, type Theme, THEME_KEY } from '../src/lib/site/theme';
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

for (const time of ['18:00', '22:00']) {
  test(`prints dark text on white at ${time}`, async ({ page }) => {
    await page.clock.setFixedTime(at(time));
    await page.goto('/faq');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'day');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('body')).toHaveCSS('color', 'rgb(20, 25, 43)');
    await expect(page.locator('body')).toHaveCSS('background-color', PAPER.day);
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
  });
}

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

test.describe('a page that is left open', () => {
  test('turns to sunset at five and to night at eight', async ({ page }) => {
    await page.clock.install({ time: at('16:59') });
    await page.goto('/');
    await expectTheme(page, 'day');
    await page.clock.fastForward('01:00');
    await expectTheme(page, 'sunset');
    await page.clock.fastForward('03:00:00');
    await expectTheme(page, 'night');
  });

  test('is right as soon as it’s looked at again', async ({ page }) => {
    await page.clock.setFixedTime(at('16:59'));
    await page.goto('/faq');
    await expectTheme(page, 'day', 'strip');
    await page.clock.setFixedTime(at('21:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expectTheme(page, 'night', 'strip');
  });

  test('keeps the book that’s open in it as it is', async ({ page }) => {
    await page.clock.install({ time: at('16:59') });
    await page.goto('/');
    await page.locator('astro-island:not([ssr])').waitFor({ state: 'attached' });
    await page.getByRole('button', { name: 'Try a sample' }).click();
    await page.getByLabel('Title').fill('Fables for the evening');
    await page.getByRole('checkbox', { name: /The Fox and the Grapes/ }).uncheck();
    await expect.poll(() => pictures(page)).toEqual([expect.stringContaining('strip-day-')]);
    await page.getByLabel('Title').focus();
    await page.clock.fastForward('01:00');
    await expectTheme(page, 'sunset', 'strip');
    await expect(page.getByLabel('Title')).toHaveValue('Fables for the evening');
    await expect(page.getByLabel('Title')).toBeFocused();
    await expect(page.getByRole('checkbox', { name: /The Fox and the Grapes/ })).not.toBeChecked();
  });

  for (const [reducedMotion, fades] of [['no-preference', 1], ['reduce', 0]] as const) {
    test(`fades ${fades ? 'once' : 'not at all for people who ask for less motion'}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await page.addInitScript(() => {
        const start = Document.prototype.startViewTransition;
        const count = Object.assign(window, { fades: 0 });
        Document.prototype.startViewTransition = function (...all) { count.fades++; return start.apply(this, all); };
      });
      await page.clock.setFixedTime(at('16:59'));
      await page.goto('/');
      await page.clock.setFixedTime(at('17:00'));
      for (let i = 0; i < 3; i++) await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expectTheme(page, 'sunset');
      expect(await page.evaluate(() => (window as unknown as { fades: number }).fades)).toBe(fades);
    });
  }

  test('has its picture there when it changes', async ({ page }) => {
    await page.route(/-sunset-/, async (route) => {
      await new Promise((done) => { setTimeout(done, 400); });
      await route.continue();
    });
    await page.clock.setFixedTime(at('16:59'));
    await page.goto('/');
    await page.evaluate(() => new MutationObserver(() => {
      const images = [...document.querySelectorAll<HTMLImageElement>('.picture .sunset img')];
      Object.assign(window, { there: images.map(({ complete, naturalWidth }) => complete && naturalWidth > 0) });
    }).observe(document.documentElement, { attributeFilter: ['data-theme'] }));
    await page.clock.setFixedTime(at('17:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expectTheme(page, 'sunset');
    expect(await page.evaluate(() => (window as unknown as { there: boolean[] }).there)).toEqual([true, true]);
  });

  test('changes without its picture when that doesn’t come', async ({ page }) => {
    await page.route(/-night-/, () => {});
    await page.clock.setFixedTime(at('19:59'));
    await page.goto('/');
    await page.clock.setFixedTime(at('20:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night', { timeout: 3_000 });
    await expect(page.locator('body')).toHaveCSS('background-color', PAPER.night);
  });
});

test.describe('the choice in the footer', () => {
  const FOLLOW = 'Follow the time of day';
  const menu = (page: Page) => page.getByRole('contentinfo').getByLabel('Theme');
  const stored = (page: Page) => page.evaluate(() => ({ ...localStorage }));

  test('holds on every page, until it follows the time of day again', async ({ page }) => {
    await page.clock.setFixedTime(at('10:00'));
    await page.goto('/');
    await expect(menu(page).locator('option')).toHaveText([FOLLOW, 'Day', 'Sunset', 'Night']);
    await expect(menu(page).locator('option:checked')).toHaveText(FOLLOW);
    expect(await stored(page)).toEqual({});

    await menu(page).selectOption('Night');
    await expectTheme(page, 'night');
    await page.goto('/faq');
    await expectTheme(page, 'night', 'strip');
    await expect(menu(page).locator('option:checked')).toHaveText('Night');

    await menu(page).selectOption('Sunset');
    await expectTheme(page, 'sunset', 'strip');
    await menu(page).selectOption(FOLLOW);
    await expectTheme(page, 'day', 'strip');
    expect(await stored(page)).toEqual({});
  });

  test('stays when the hour changes', async ({ page }) => {
    await page.clock.install({ time: at('16:59') });
    await page.goto('/faq');
    await menu(page).selectOption('Night');
    await expectTheme(page, 'night', 'strip');
    await page.clock.fastForward('01:00');
    await page.clock.fastForward('01:00');
    await expectTheme(page, 'night', 'strip');
  });

  test('ends up at the last one when several are picked in a row', async ({ page }) => {
    await page.clock.setFixedTime(at('10:00'));
    await page.goto('/faq');
    for (const theme of ['Night', 'Sunset', 'Day', 'Night', 'Sunset']) await menu(page).selectOption(theme);
    await expectTheme(page, 'sunset', 'strip');
    await menu(page).selectOption('Night');
    await menu(page).selectOption('Sunset');
    await page.waitForTimeout(1_500);
    await expectTheme(page, 'sunset', 'strip');
  });

  test('works on the page when the browser keeps nothing', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Access is denied', 'SecurityError'); } });
    });
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.clock.install({ time: at('10:00') });
    await page.goto('/faq');
    await expectTheme(page, 'day', 'strip');
    await menu(page).selectOption('Sunset');
    await expectTheme(page, 'sunset', 'strip');
    await page.clock.fastForward('01:00');
    await expectTheme(page, 'sunset', 'strip');
    await expect(menu(page).locator('option:checked')).toHaveText('Sunset');
    expect(errors).toEqual([]);
  });

  test('counts a word it doesn’t know as nothing', async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem(key, 'toString'), THEME_KEY);
    await page.clock.setFixedTime(at('10:00'));
    await page.goto('/faq');
    await expectTheme(page, 'day', 'strip');
    await expect(menu(page).locator('option:checked')).toHaveText(FOLLOW);
  });

  test('shows what was picked on another page in the meantime', async ({ page, context }) => {
    await page.clock.setFixedTime(at('10:00'));
    await page.goto('/faq');
    const other = await context.newPage();
    await other.goto('/voices');
    await menu(other).selectOption('Night');
    await expect(other.locator('html')).toHaveAttribute('data-theme', 'night');
    // As when the browser brings a page back from memory.
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await expectTheme(page, 'night', 'strip');
    await expect(menu(page).locator('option:checked')).toHaveText('Night');
  });

  test('keeps its shape when the keyboard gets to it', async ({ page }) => {
    await page.goto('/faq');
    const corners = await menu(page).evaluate((element) => getComputedStyle(element).borderRadius);
    await page.getByRole('contentinfo').getByRole('link').first().focus();
    await page.keyboard.press('Tab');
    await expect(menu(page)).toBeFocused();
    await expect(menu(page)).toHaveCSS('outline-style', 'solid');
    await expect(menu(page)).toHaveCSS('border-radius', corners);
  });

  test('isn’t offered without JavaScript', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    await page.goto('/faq');
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await expect(menu(page)).toHaveCount(1);
    await expect(menu(page)).toBeHidden();
    await context.close();
  });
});

test.describe('the choice in the footer on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('is tall enough for a finger', async ({ page }) => {
    await page.goto('/faq');
    expect((await page.getByLabel('Theme').boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});
