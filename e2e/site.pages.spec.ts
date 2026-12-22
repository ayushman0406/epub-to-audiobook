import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { ADSENSE } from '../src/config';
import { THEMES } from '../src/lib/site/theme';
import { blockModel } from './no-model';
import { pickTheme } from './themes';

/** The same default as astro.config.mjs. */
const SITE = process.env.SITE_URL ?? 'https://epub-pdf-to-audiobook.pages.dev';
const SUFFIX = ' · EPUB/PDF to Audiobook';
const TAGLINE = 'The voice runs on your computer. Your book never leaves.';

const CONVERTER_PAGES = [
  { path: '/', h1: 'Turn an EPUB or PDF into an audiobook' },
  { path: '/pdf-to-audiobook', h1: 'PDF to audiobook' },
  { path: '/pdf-to-mp3', h1: 'PDF to MP3' },
  { path: '/epub-to-audiobook', h1: 'EPUB to audiobook' },
  { path: '/epub-to-m4b', h1: 'EPUB to M4B' },
  { path: '/epub-to-mp3', h1: 'EPUB to MP3' },
];

/** Waits until Astro has started the converter, so that its buttons work. */
const converterReady = (page: Page) => page.locator('astro-island:not([ssr])').waitFor({ state: 'attached' });

async function head(page: Page) {
  return page.evaluate(() => ({
    title: document.title,
    description: document.querySelector('meta[name="description"]')?.getAttribute('content'),
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
    og: Object.fromEntries([...document.querySelectorAll('meta[property^="og:"]')].map((meta) => [meta.getAttribute('property'), meta.getAttribute('content')])),
  }));
}

for (const { path, h1 } of CONVERTER_PAGES) {
  test.describe(`the converter page ${path}`, () => {
    test('answers with one h1, the tagline and its own title, description, canonical URL and Open Graph tags', async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('h1')).toHaveText(h1);
      await expect(page.locator('h1 + p')).toHaveText(TAGLINE);

      const { title, description, canonical, og } = await head(page);
      expect(title.endsWith(SUFFIX) && title.length > SUFFIX.length).toBe(true);
      expect(description?.length).toBeGreaterThan(50);
      expect(canonical).toBe(new URL(path, SITE).href);
      expect(og).toEqual({ 'og:title': title.slice(0, -SUFFIX.length), 'og:description': description, 'og:url': canonical, 'og:type': 'website', 'og:site_name': 'EPUB/PDF to Audiobook' });
    });

    for (const theme of THEMES) {
      test(`has no serious or critical accessibility problems in the ${theme} theme`, async ({ page }) => {
        await pickTheme(page, theme);
        await page.goto(path);
        await converterReady(page);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical').map(({ id, nodes }) => `${id} ${nodes.map((node) => node.target).join(', ')}`)).toEqual([]);
      });
    }

    test('fits a phone without scrolling sideways', async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    });

    test('shows ads only when AdSense is set up, and never inside the converter', async ({ page }) => {
      await page.goto(path);
      const ads = page.locator('aside[aria-label="Advertisement"]');
      if (!ADSENSE.client) {
        await expect(page.locator('.adsbygoogle')).toHaveCount(0);
        await expect(page.locator('script[src*="googlesyndication"]')).toHaveCount(0);
        await expect(ads).toHaveCount(0);
      } else {
        await expect(page.locator('head script[src*="googlesyndication"]')).toHaveCount(1);
        await expect(ads).toHaveCount([ADSENSE.slots.belowTool, ADSENSE.slots.pageEnd].filter(Boolean).length);
      }
      await expect(page.locator('astro-island aside, astro-island .adsbygoogle')).toHaveCount(0);
    });
  });
}

test('every converter page has a title and description of its own', async ({ page }) => {
  const heads = [];
  for (const { path } of CONVERTER_PAGES) {
    await page.goto(path);
    heads.push(await head(page));
  }
  expect(new Set(heads.map(({ title }) => title)).size).toBe(CONVERTER_PAGES.length);
  expect(new Set(heads.map(({ description }) => description)).size).toBe(CONVERTER_PAGES.length);
});

test('the sitemap leads to all six converter pages and not to the 404 page', async ({ request }) => {
  const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url!);
  const local = (url: string) => new URL(url).pathname;
  const index = await request.get('/sitemap-index.xml');
  expect(index.status()).toBe(200);
  const pages = [];
  for (const sitemap of locs(await index.text())) {
    expect(sitemap.startsWith(SITE)).toBe(true);
    pages.push(...locs(await (await request.get(local(sitemap))).text()));
  }
  for (const { path } of CONVERTER_PAGES) expect(pages).toContain(new URL(path, SITE).href);
  expect(pages.filter((url) => url.includes('404'))).toEqual([]);
});

test('robots.txt allows everything and names the sitemap', async ({ request }) => {
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toMatch(/^User-agent: \*$/m);
  expect(robots).toMatch(/^Allow: \/$/m);
  expect(robots).toMatch(new RegExp(`^Sitemap: ${new URL('/sitemap-index.xml', SITE).href}$`, 'm'));
});

test('ads.txt answers, with a comment while AdSense is not set up', async ({ request }) => {
  const response = await request.get('/ads.txt');
  expect(response.status()).toBe(200);
  const lines = (await response.text()).trim().split('\n');
  if (!ADSENSE.client) expect(lines).toEqual([expect.stringMatching(/^# /)]);
  else expect(lines).toEqual([`google.com, ${ADSENSE.client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0`]);
});

test('an unknown address answers 404 with a page that leads back to the converter', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('main a[href="/"]')).toHaveCount(1);
});

test('the built _headers give the pages and the worker their policies, and no COOP or COEP', () => {
  const rules = new Map<string, string[]>();
  let rule = '';
  for (const line of readFileSync('dist/_headers', 'utf8').split('\n')) {
    if (!line.trim()) continue;
    if (!line.startsWith(' ')) rules.set((rule = line.trim()), []);
    else rules.get(rule)!.push(line.trim());
  }
  const google = 'https://*.google.com https://*.googlesyndication.com https://*.doubleclick.net https://*.gstatic.com https://*.googleadservices.com https://*.adtrafficquality.google https://fundingchoicesmessages.google.com';
  const huggingFace = "'self' https://huggingface.co https://*.huggingface.co https://*.hf.co";
  expect(Object.fromEntries(rules)).toEqual({
    '/*': [`Content-Security-Policy: connect-src ${huggingFace} ${google}`, 'Referrer-Policy: strict-origin-when-cross-origin', 'X-Content-Type-Options: nosniff'],
    '/workers/*': [`Content-Security-Policy: connect-src ${huggingFace}`],
  });
  expect(readFileSync('dist/_headers', 'utf8')).not.toMatch(/Cross-Origin-(Opener|Embedder)-Policy/i);
});

test.describe('the drop zone', () => {
  test.beforeEach(async ({ page }) => {
    await blockModel(page);
  });

  test('is reached with Tab, and Enter opens the file chooser for EPUBs and PDFs', async ({ page }) => {
    await page.goto('/');
    await converterReady(page);
    // Playwright turns on catching file choosers without waiting for it, so a busy machine can show the chooser first.
    // Asking before the Tab presses gives it time.
    const chooser = page.waitForEvent('filechooser');
    const button = page.getByRole('button', { name: 'Choose a file' });
    for (let presses = 0; presses < 20 && !(await button.evaluate((element) => element === document.activeElement)); presses++) {
      await page.keyboard.press('Tab');
    }
    await expect(button).toBeFocused();
    await page.keyboard.press('Enter');
    const fileChooser = await chooser;
    expect(fileChooser.isMultiple()).toBe(false);
    expect(await fileChooser.element().getAttribute('accept')).toBe('.epub,.pdf,application/epub+zip,application/pdf');
    await fileChooser.setFiles({ name: 'A Book.epub', mimeType: 'application/epub+zip', buffer: Buffer.from('PK') });
    await expect(page.getByRole('status')).toContainText('A Book.epub');
  });

  test('takes a file dropped on it', async ({ page }) => {
    await page.goto('/pdf-to-mp3');
    await converterReady(page);
    const zone = page.locator('.dropzone');
    const dataTransfer = await page.evaluateHandle(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['%PDF-1.7'], 'paper.pdf', { type: 'application/pdf' }));
      return transfer;
    });
    await zone.dispatchEvent('dragenter', { dataTransfer });
    await zone.dispatchEvent('dragover', { dataTransfer });
    await expect(zone).toHaveClass(/dragging/);
    await zone.dispatchEvent('drop', { dataTransfer });
    await expect(zone).not.toHaveClass(/dragging/);
    await expect(page.getByRole('status')).toContainText('paper.pdf');
  });

  test('loads the sample book', async ({ page }) => {
    await page.goto('/epub-to-m4b');
    await converterReady(page);
    const sample = page.waitForResponse('**/sample/five-fables.pdf');
    await page.getByRole('button', { name: 'Try a sample' }).click();
    expect((await sample).status()).toBe(200);
    await expect(page.getByLabel('Title')).toHaveValue('Five Fables from Aesop');
  });
});
