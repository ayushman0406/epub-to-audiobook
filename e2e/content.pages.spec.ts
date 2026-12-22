import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { ADSENSE } from '../src/config';
import { THEMES } from '../src/lib/site/theme';
import { VOICES } from '../src/lib/tts/voices';
import { pickTheme } from './themes';

/** The same default as astro.config.mjs. */
const SITE = process.env.SITE_URL ?? 'https://epub-pdf-to-audiobook.pages.dev';

const GUIDES = ['/guides/audiobook-on-iphone', '/guides/audiobook-on-android', '/guides/getting-the-best-from-pdfs'];
/** The pages the header and footer lead to. The guides are reached from the guides page. */
const TOP_PAGES = ['/how-it-works', '/voices', '/guides', '/faq', '/privacy', '/terms', '/about'];
const CONTENT_PAGES = [...TOP_PAGES, ...GUIDES];
const CONVERTER_PAGES = ['/', '/pdf-to-audiobook', '/pdf-to-mp3', '/epub-to-audiobook', '/epub-to-m4b', '/epub-to-mp3'];

const QUESTIONS = [
  'Is it free?',
  'Does my book get uploaded?',
  'Why does it take so long?',
  'Which browser is fastest?',
  'Can I close the tab?',
  'Why can’t it read my PDF?',
  'Where is the audio kept, and how do I delete it?',
  'Which apps play M4B files?',
  'Can I use it on my phone?',
  'Which languages does it speak?',
  'Do I need to download the voice every time?',
];

const head = (page: Page) => page.evaluate(() => ({
  title: document.title,
  description: document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '',
  canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
}));

const links = (page: Page, selector: string) =>
  page.locator(selector).locator('a[href]').evaluateAll((anchors) => anchors.map((anchor) => new URL((anchor as HTMLAnchorElement).href).pathname));

for (const path of CONTENT_PAGES) {
  test.describe(`the content page ${path}`, () => {
    test('answers with one h1 and its own canonical URL', async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      const { title, description, canonical } = await head(page);
      expect(title).not.toBe('');
      expect(description.length).toBeGreaterThan(50);
      expect(canonical).toBe(new URL(path, SITE).href);
    });

    for (const theme of THEMES) {
      test(`has no serious or critical accessibility problems in the ${theme} theme`, async ({ page }) => {
        await pickTheme(page, theme);
        await page.goto(path);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical').map(({ id, nodes }) => ({ id, nodes: nodes.map(({ html }) => html) }))).toEqual([]);
      });
    }

    test('shows its one ad after the article, only when AdSense is set up', async ({ page }) => {
      await page.goto(path);
      const ads = page.locator('aside[aria-label="Advertisement"]');
      await expect(ads).toHaveCount(ADSENSE.client && ADSENSE.slots.inArticle ? 1 : 0);
      if (ADSENSE.client && ADSENSE.slots.inArticle) await expect(page.locator('main article + aside[aria-label="Advertisement"]')).toHaveCount(1);
    });
  });
}

test('every page has a title and a description of its own', async ({ page }) => {
  const heads = [];
  for (const path of [...CONTENT_PAGES, ...CONVERTER_PAGES]) {
    await page.goto(path);
    heads.push(await head(page));
  }
  expect(new Set(heads.map(({ title }) => title)).size).toBe(heads.length);
  expect(new Set(heads.map(({ description }) => description)).size).toBe(heads.length);
});

for (const path of GUIDES) {
  test(`the guide ${path} runs to at least 600 words`, async ({ page }) => {
    await page.goto(path);
    const words = (await page.locator('main').innerText()).match(/\S+/g)?.length ?? 0;
    expect(words).toBeGreaterThanOrEqual(600);
  });
}

test('the guides page leads to every guide, the phones first', async ({ page }) => {
  await page.goto('/guides');
  expect(await links(page, 'main')).toEqual(GUIDES);
});

test('the voices page has a sample of each voice, and every sample is there', async ({ page, request }) => {
  await page.goto('/voices');
  const audio = page.locator('main audio');
  await expect(audio).toHaveCount(VOICES.length);
  const sources = await audio.evaluateAll((players) => players.map((player) => new URL((player as HTMLAudioElement).src).pathname));
  expect(sources).toEqual(VOICES.map(({ id }) => `/voices/${id}.mp3`));
  for (const source of sources) {
    const response = await request.get(source);
    expect(response.status(), source).toBe(200);
    expect(response.headers()['content-type']).toMatch(/^audio\/mpeg/);
  }
});

test('the FAQ asks its eleven questions as headings', async ({ page }) => {
  await page.goto('/faq');
  await expect(page.locator('main h2')).toHaveText(QUESTIONS);
});

test('the header and footer lead to every page of the site', async ({ page }) => {
  await page.goto('/');
  const header = await links(page, 'header');
  const footer = await links(page, 'footer');
  expect(header).toEqual(expect.arrayContaining(['/voices', '/guides']));
  expect([...new Set([...header, ...footer])]).toEqual(expect.arrayContaining([...TOP_PAGES, ...CONVERTER_PAGES.slice(1)]));
});

test('the privacy page says where the voice comes from and what the ads do', async ({ page }) => {
  await page.goto('/privacy');
  const text = await page.locator('main').innerText();
  expect(text).toContain('Hugging Face');
  expect(text).toContain('AdSense');
});
