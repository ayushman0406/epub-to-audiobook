import { readFileSync } from 'node:fs';
import { test as base, chromium, expect } from '@playwright/test';
import { chaptersOf, findBox, numbersIn, parseMp4 } from '../tests/helpers/mp4-parse';
import { headersFor, readRules, serveLikeCloudflare } from './cloudflare-headers';

/** The browser keeps the voice model here between runs, so the 88 MB download happens once. */
const PROFILE = '.cache/pw-profile';
const WAIT = 25 * 60_000;

const PAGE_POLICY =
  "connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://*.google.com https://*.googlesyndication.com https://*.doubleclick.net https://*.gstatic.com https://*.googleadservices.com https://*.adtrafficquality.google https://fundingchoicesmessages.google.com";
const WORKER_POLICY = "connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co";

// Playwright's config can't open a persistent context, so the test opens one itself.
const test = base.extend({
  context: async ({ baseURL }, use) => {
    const context = await chromium.launchPersistentContext(PROFILE, { baseURL, acceptDownloads: true });
    await use(context);
    await context.close();
  },
  page: async ({ context }, use) => {
    await use(context.pages()[0] ?? (await context.newPage()));
  },
});

test('the headers follow dist/_headers, a header that two rules set joined with a comma', () => {
  const rules = readRules(readFileSync('dist/_headers', 'utf8'));
  expect(headersFor(rules, '/')['content-security-policy']).toBe(PAGE_POLICY);
  expect(headersFor(rules, '/workers/render.worker-abc.js')['content-security-policy']).toBe(`${PAGE_POLICY}, ${WORKER_POLICY}`);
  expect(headersFor(rules, '/workers/render.worker-abc.js')['x-content-type-options']).toBe('nosniff');
});

test('turns two fables into an M4B with the real voice, under the site’s own headers', async ({ page, context, baseURL }) => {
  await serveLikeCloudflare(context, new URL(baseURL!).origin);
  const policies = new Map<string, string | undefined>();
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (pathname === '/' || pathname.startsWith('/workers/')) policies.set(pathname === '/' ? 'page' : 'worker', response.headers()['content-security-policy']);
  });
  const refused: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) refused.push(message.text());
  });

  await page.goto('/?device=wasm');
  // A book left from an earlier run would be found finished, and nothing would be made.
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) await root.removeEntry(name, { recursive: true });
  });
  await page.reload();

  await page.getByRole('button', { name: 'Try a sample' }).click();
  for (const title of ['The Hare and the Tortoise', 'The Shepherd’s Boy and the Wolf', 'The North Wind and the Sun']) {
    await page.getByRole('checkbox', { name: title }).uncheck();
  }
  await page.getByLabel('Format').selectOption('m4b');
  await page.getByRole('button', { name: 'Make audiobook' }).click();

  const listen = page.getByRole('button', { name: 'Listen now' });
  const downloadButton = page.getByRole('button', { name: 'Download M4B' });
  await expect(listen).toBeEnabled({ timeout: WAIT });
  // The first fable can be heard while the second is still being made.
  await expect(downloadButton).toBeHidden();
  await expect(downloadButton).toBeVisible({ timeout: WAIT });

  const downloading = page.waitForEvent('download');
  await downloadButton.click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('Five Fables from Aesop - Aesop.m4b');

  const m4b = new Uint8Array(readFileSync(await download.path()));
  const boxes = parseMp4(m4b);
  const [, duration = 0] = numbersIn(findBox(boxes, 'moov/trak[0]/mdia/mdhd')!, 12);
  const chapters = chaptersOf(m4b);
  expect(chapters.map(({ title }) => title)).toEqual(['The Fox and the Grapes', 'The Lion and the Mouse']);
  expect(chapters[1]!.start).toBeGreaterThan(0);
  expect(chapters[1]!.start).toBeLessThan(duration);
  expect(chapters.reduce((sum, { length }) => sum + length, 0)).toBe(duration);
  expect(numbersIn(findBox(boxes, 'moov/trak[1]/mdia/mdhd')!, 12)[1]).toBe(duration);

  const tag = (name: string) => findBox(boxes, `moov/udta/meta/ilst/${name}/data`);
  const text = (name: string) => new TextDecoder().decode(tag(name)!.body.subarray(8));
  expect(text('©nam')).toBe('Five Fables from Aesop');
  expect(text('©ART')).toBe('Aesop');
  expect(tag('covr')).toBeDefined();

  expect(policies.get('page')).toBe(PAGE_POLICY);
  expect(policies.get('worker')).toBe(`${PAGE_POLICY}, ${WORKER_POLICY}`);
  expect(refused).toEqual([]);
});
