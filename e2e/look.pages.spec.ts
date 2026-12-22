import { expect, type Page, test } from '@playwright/test';
import { VOICES } from '../src/lib/tts/voices';
import { blockModel } from './no-model';

test.beforeEach(async ({ page }) => {
  await blockModel(page);
});

async function open(page: Page, path = '/') {
  await page.goto(path);
  await page.locator('astro-island:not([ssr])').waitFor({ state: 'attached' });
}

async function trySample(page: Page) {
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Five Fables from Aesop');
}

/** A file being dragged, as the browser hands it to the page. */
const dragged = (page: Page, name: string) => page.evaluateHandle((fileName) => {
  const transfer = new DataTransfer();
  transfer.items.add(new File(['%PDF-1.7'], fileName, { type: 'application/pdf' }));
  return transfer;
}, name);

/** The files of the pictures on top that can be seen. */
const pictures = (page: Page) => page.locator('.picture img').evaluateAll((images) => (images as HTMLImageElement[])
  .filter((image) => image.complete && image.naturalWidth > 0 && getComputedStyle(image).opacity !== '0')
  .map((image) => new URL(image.currentSrc).pathname.split('/').pop()!.split('.')[0]!));

const heightOf = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())?.height ?? 0;

test('opens a file dropped anywhere on the page', async ({ page }) => {
  await open(page);
  const dataTransfer = await dragged(page, 'paper.pdf');
  const headline = page.locator('h1');
  await headline.dispatchEvent('dragenter', { dataTransfer });
  await headline.dispatchEvent('dragover', { dataTransfer });
  await expect(page.locator('.dropzone')).toHaveClass(/dragging/);
  await headline.dispatchEvent('drop', { dataTransfer });
  await expect(page.locator('.dropzone')).not.toHaveClass(/dragging/);
  await expect(page.getByRole('status')).toContainText('paper.pdf');
});

test('keeps its message steady in Safari, which never says where a dragged file went, and drops it once the file is gone', async ({ page }) => {
  await open(page);
  const dataTransfer = await dragged(page, 'paper.pdf');
  const message = page.getByText('Drop it to open it');
  const vanished = await page.evaluate(async (transfer) => {
    const [headline, tagline] = [document.querySelector('h1')!, document.querySelector('h1 + p')!];
    const fire = (type: string, on: Element) => on.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
    const settle = () => new Promise((done) => setTimeout(done, 30));
    let count = 0;
    new MutationObserver((changes) => {
      for (const { removedNodes } of changes) count += [...removedNodes].filter((node) => node.textContent?.includes('Drop it to open it')).length;
    }).observe(document.body, { childList: true, subtree: true });
    fire('dragenter', headline);
    fire('dragover', headline);
    await settle();
    for (const [from, to] of [[headline, tagline], [tagline, headline], [headline, tagline]] as const) {
      fire('dragenter', to);
      fire('dragleave', from);
      await settle();
      fire('dragover', to);
      await settle();
    }
    return count;
  }, dataTransfer);
  expect(vanished).toBe(0);
  await expect(message).toBeVisible();
  await page.locator('h1 + p').dispatchEvent('dragleave', { dataTransfer });
  await expect(message).toHaveCount(0);
});

test('ignores a file dropped while a book is being made, and keeps the browser from opening it', async ({ page }) => {
  await open(page);
  await trySample(page);
  await page.getByRole('button', { name: 'Make audiobook' }).click();
  const making = page.getByRole('heading', { name: 'Making your audiobook' });
  await expect(making).toBeVisible();
  const dataTransfer = await dragged(page, 'paper.pdf');
  const stopped = await page.evaluate((transfer) => ['dragover', 'drop'].map((type) => {
    const event = new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  }), dataTransfer);
  expect(stopped).toEqual([true, true]);
  await expect(making).toBeVisible();
  await expect(page.getByText('paper.pdf')).toHaveCount(0);
});

test('makes room once a book is open: a slim picture, no headline and no voices, until another file is wanted', async ({ page }) => {
  await open(page);
  const demo = page.locator('voice-demo');
  const tall = await heightOf(page, '.picture');
  expect(tall).toBeGreaterThan(250);
  await expect(demo).toBeVisible();

  await trySample(page);
  await expect(demo).toBeHidden();
  await expect.poll(() => heightOf(page, '.picture')).toBeLessThan(tall * 0.5);
  await expect.poll(() => pictures(page)).toEqual([expect.stringMatching(/^strip-day-/)]);
  expect((await page.locator('h1').boundingBox())!.width).toBeLessThanOrEqual(1);

  await page.getByRole('button', { name: 'Choose another file' }).click();
  await expect(demo).toBeVisible();
  await expect.poll(() => heightOf(page, '.picture')).toBe(tall);
  await expect.poll(() => pictures(page)).toEqual([expect.stringMatching(/^wide-day-/)]);
});

for (const [name, viewport] of Object.entries({ wide: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } })) {
  for (const [colorScheme, time] of [['light', 'day'], ['dark', 'night']] as const) {
    test(`shows the ${name} picture by ${time} in a ${colorScheme} theme`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await expect.poll(() => pictures(page)).toEqual([expect.stringContaining(`${name}-${time}-`)]);
      await page.goto('/faq');
      await expect.poll(() => pictures(page)).toEqual([expect.stringContaining(`strip-${time}-`)]);
    });
  }
}

/** The header's white text against the picture behind it: the link that's hardest to read, and its contrast. */
async function headerContrast(page: Page) {
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].filter(({ loading }) => loading === 'eager').map((image) => image.decode())]));
  const links = await page.locator('.site-header a').evaluateAll((all) => all.map((link) => {
    const range = document.createRange();
    range.selectNodeContents(link);
    const { left, top, width, height } = range.getBoundingClientRect();
    return { text: link.textContent!.trim(), left, top, width, height };
  }).filter(({ width }) => width > 0));
  const picture = await page.screenshot({ style: '.site-header { visibility: hidden; }' });
  return page.evaluate(async ({ links, picture }) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (byte) => byte.charCodeAt(0))]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    canvas.drawImage(bitmap, 0, 0);
    const light = (value: number) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
    return links.map(({ text, left, top, width, height }) => {
      const { data } = canvas.getImageData(left, top + height * 0.2, width, height * 0.6);
      const contrasts: number[] = [];
      for (let i = 0; i < data.length; i += 4) contrasts.push(1.05 / (0.2126 * light(data[i]!) + 0.7152 * light(data[i + 1]!) + 0.0722 * light(data[i + 2]!) + 0.05));
      // Not the very lightest dots: a speck in the sky doesn't hide a letter.
      return { text, contrast: contrasts.sort((a, b) => a - b)[Math.floor(contrasts.length / 20)]! };
    }).reduce((worst, link) => (link.contrast < worst.contrast ? link : worst));
  }, { links, picture: picture.toString('base64') });
}

for (const path of ['/', '/faq']) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`keeps the header readable on the picture at every width: ${path}, ${colorScheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      const hard: string[] = [];
      for (const width of [320, 345, 346, 390, 430, 479, 480, 540, 599, 600, 634, 680, 719, 720, 759, 760, 820, 899, 900, 1024, 1099, 1100, 1280, 1440, 1920, 2560]) {
        await page.setViewportSize({ width, height: 300 });
        await page.goto(path);
        const { text, contrast } = await headerContrast(page);
        if (contrast < 4.5) hard.push(`${text} at ${width}px: ${contrast.toFixed(2)}`);
      }
      expect(hard).toEqual([]);
    });
  }
}

test('sets its text in its own typefaces, and asks no other site for anything', async ({ page, baseURL }) => {
  const origins = new Set<string>();
  page.on('request', (request) => origins.add(new URL(request.url()).origin));
  await open(page);
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter(({ status }) => status === 'loaded').map(({ family }) => family).join();
  });
  expect(loaded).toMatch(/Literata/);
  expect(loaded).toMatch(/Atkinson/);
  expect([...origins]).toEqual([new URL(baseURL!).origin]);
  await expect(page.locator('link[rel="preload"][as="font"]')).toHaveCount(2);
});

test('shows how long each chapter is', async ({ page }) => {
  await open(page);
  await trySample(page);
  const lengths = page.locator('.chapter-row .chapter-length');
  await expect(lengths).toHaveCount(6);
  for (const length of await lengths.allTextContents()) expect(length.trim()).toMatch(/^(< 1 min|(\d+ h ?)?(\d+ min)?)$/);
});

test.describe('the voices beside the headline', () => {
  const audioState = (page: Page) => page.locator('voice-demo audio').evaluate((audio: HTMLAudioElement) => ({ paused: audio.paused, file: new URL(audio.src).pathname }));

  test('read the line aloud and mark the sentence being spoken', async ({ page }) => {
    await open(page);
    const marked = page.locator('voice-demo .spoken');
    await expect(marked).toHaveText('Hello, I’m Heart.');
    await page.getByRole('button', { name: 'Hear Heart' }).click();
    await expect.poll(() => audioState(page)).toEqual({ paused: false, file: '/voices/af_heart.mp3' });
    await expect(marked).toHaveText(/^I can read your book aloud/, { timeout: 15_000 });
    await expect(marked).toHaveText('Your file never leaves your computer.', { timeout: 15_000 });
    await expect(marked).toHaveText('Hello, I’m Heart.', { timeout: 15_000 });
    expect((await audioState(page)).paused).toBe(true);
  });

  test('play as they are picked, and the one picked is the one the converter starts with', async ({ page }) => {
    await open(page);
    await page.locator('voice-demo label').filter({ hasText: 'George' }).click();
    await expect(page.locator('voice-demo .spoken')).toHaveText('Hello, I’m George.');
    await expect.poll(() => audioState(page)).toEqual({ paused: false, file: '/voices/bm_george.mp3' });
    await page.getByRole('button', { name: 'Stop George' }).click();
    expect((await audioState(page)).paused).toBe(true);
    await trySample(page);
    await expect(page.getByLabel('Voice', { exact: true })).toHaveValue('bm_george');
  });

  test('stop when a book is opened', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Hear Heart' }).click();
    await expect.poll(async () => (await audioState(page)).paused).toBe(false);
    await trySample(page);
    await expect.poll(async () => (await audioState(page)).paused).toBe(true);
  });

  test('know where each sentence starts: just after a pause in the recording', async ({ page }) => {
    await open(page);
    const starts = await page.locator('voice-demo input[type="radio"]').evaluateAll((radios) => radios.map((radio) => ({
      id: (radio as HTMLInputElement).value,
      starts: JSON.parse((radio as HTMLInputElement).dataset.starts!) as number[],
    })));
    expect(starts.map(({ id }) => id)).toEqual(VOICES.map(({ id }) => id));
    for (const { id, starts: times } of starts) {
      expect(times).toHaveLength(3);
      expect(times[0]).toBe(0);
      const around = await page.evaluate(async ({ url, times }) => {
        const RATE = 24_000;
        const sound = (await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await (await fetch(url)).arrayBuffer())).getChannelData(0);
        /** How loud the loudest 10 ms of a stretch are. */
        const loudest = (from: number, to: number) => {
          let most = 0;
          for (let at = Math.round(from * RATE); at < to * RATE; at += RATE / 100) {
            most = Math.max(most, Math.sqrt(sound.subarray(at, at + RATE / 100).reduce((sum, sample) => sum + sample * sample, 0) / (RATE / 100)));
          }
          return most;
        };
        const all = loudest(0, sound.length / RATE);
        // The MP3 starts about 50 ms after the sound the times were taken from.
        return times.slice(1).map((time) => ({ before: loudest(time - 0.06, time + 0.02) / all, after: loudest(time + 0.02, time + 0.35) / all }));
      }, { url: `/voices/${id}.mp3`, times });
      for (const { before, after } of around) {
        expect(before, id).toBeLessThan(0.08);
        expect(after, id).toBeGreaterThan(0.25);
      }
    }
  });
});

test.describe('the bar with the settings and the button', () => {
  /** Whether what has the focus can be seen, and isn't under something else. */
  const focusShows = (page: Page) => page.evaluate(() => {
    const focused = document.activeElement!;
    const { left, top, width, height } = focused.getBoundingClientRect();
    const there = document.elementFromPoint(left + width / 2, top + height / 2);
    return { what: focused.outerHTML.slice(0, 80), shows: there !== null && (focused.contains(there) || there.contains(focused)) };
  });

  test('shows the whole text of every voice and format in its menu, at every width', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await trySample(page);
    const cut: string[] = [];
    for (const width of [320, 360, 390, 599, 600, 700, 768, 859, 860, 899, 900, 960, 1024, 1099, 1100, 1199, 1200, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      cut.push(...await page.locator('.settings select').evaluateAll((menus, width) => (menus as HTMLSelectElement[]).flatMap((menu) => {
        const style = getComputedStyle(menu);
        const pen = document.createElement('canvas').getContext('2d')!;
        pen.font = style.font;
        const room = menu.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return [...menu.options].filter(({ text }) => pen.measureText(text).width > room).map(({ text }) => `${text} at ${width}px`);
      }), width));
    }
    expect(cut).toEqual([]);
  });

  for (const [name, viewport] of Object.entries({
    laptop: { width: 1280, height: 720 }, 'half a screen': { width: 960, height: 700 }, tablet: { width: 768, height: 1024 }, phone: { width: 390, height: 700 },
  })) {
    test(`keeps the button in reach, and never covers what has the focus: ${name}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page);
      await trySample(page);
      const make = page.getByRole('button', { name: 'Make audiobook' });
      await expect(make).toBeInViewport({ ratio: 1 });
      await page.getByRole('button', { name: 'Choose another file' }).focus();
      for (let i = 0; i < 16; i++) {
        await page.keyboard.press('Tab');
        const { what, shows } = await focusShows(page);
        expect(shows, what).toBe(true);
      }
      await expect(make).toBeInViewport({ ratio: 1 });
    });
  }

  for (const [name, viewport, first, controls] of [
    ['laptop', { width: 1280, height: 720 }, 'Voice', ['Hear it', 'Speed', 'Format', 'Make audiobook', 'Retry']],
    ['half a screen', { width: 960, height: 700 }, 'Voice', ['Hear it', 'Speed', 'Format', 'Make audiobook', 'Retry']],
    // Here the settings scroll with the page, and only the button is in the bar.
    ['tablet', { width: 768, height: 700 }, 'Format', ['Make audiobook', 'Retry']],
    ['phone', { width: 390, height: 700 }, 'Format', ['Make audiobook', 'Retry']],
  ] as const) {
    test(`leaves the page where it is while the focus moves through the bar: ${name}`, async ({ page }) => {
      // The picture would still be drawing back, and the page with it.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize(viewport);
      await open(page);
      await trySample(page);
      await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
      await page.getByLabel(first, { exact: true }).focus();
      const before = await page.evaluate(() => scrollY);
      for (const control of controls) {
        await page.keyboard.press('Tab');
        await expect(page.getByLabel(control, { exact: true }).or(page.getByRole('button', { name: control }))).toBeFocused();
        expect(await page.evaluate(() => scrollY), control).toBe(before);
        expect((await focusShows(page)).shows, control).toBe(true);
      }
    });
  }

  test('lets go in a window too low for it, and what has the focus still shows', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await open(page);
    await trySample(page);
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await page.getByRole('button', { name: 'Choose another file' }).focus();
    for (const key of [...Array(20).fill('Tab'), ...Array(20).fill('Shift+Tab')]) {
      await page.keyboard.press(key);
      const { what, shows } = await focusShows(page);
      expect(shows, `${key}: ${what}`).toBe(true);
    }
  });
});

test.describe('the pages that are read', () => {
  const PAGES = ['/how-it-works', '/faq', '/about', '/privacy', '/terms', '/guides/audiobook-on-iphone', '/guides/audiobook-on-android', '/guides/getting-the-best-from-pdfs'];

  test('a heading that a link leads to stops short of the window’s edge', async ({ page }) => {
    await page.goto('/faq');
    const second = page.locator('article h2').nth(1);
    await page.getByRole('navigation', { name: 'On this page' }).getByRole('link').nth(1).click();
    await expect.poll(async () => Math.round((await second.boundingBox())!.y)).toBeLessThan(80);
    expect((await second.boundingBox())!.y).toBeGreaterThan(24);
  });

  for (const path of PAGES) {
    test(`${path} lists its headings beside the text, and each leads to its own`, async ({ page }) => {
      await page.goto(path);
      const contents = page.getByRole('navigation', { name: 'On this page' });
      const headings = await page.locator('article h2').allTextContents();
      await expect(contents.getByRole('link')).toHaveText(headings);
      const last = page.locator('article h2').last();
      await expect(last).not.toBeInViewport();
      await contents.getByRole('link').last().click();
      await expect(last).toBeInViewport();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(contents).toBeHidden();
    });
  }
});

test.describe('the voices page', () => {
  const playing = (page: Page) => page.locator('main audio').evaluateAll((players) => (players as HTMLAudioElement[]).filter(({ paused }) => !paused).map(({ src }) => src.split('/').pop()));

  test('plays one voice at a time and marks the sentence it is at', async ({ page }) => {
    await page.goto('/voices');
    const marked = page.locator('main .spoken');
    await expect(marked).toHaveText('Hello, I’m Heart.');
    await page.getByRole('button', { name: 'Hear Puck' }).click();
    await expect.poll(() => playing(page)).toEqual(['am_puck.mp3']);
    await expect(marked).toHaveText('Hello, I’m Puck.');
    await expect(marked).toHaveText(/^I can read your book aloud/, { timeout: 10_000 });
    await page.getByRole('button', { name: 'Hear Emma' }).click();
    await expect.poll(() => playing(page)).toEqual(['bf_emma.mp3']);
    await expect(marked).toHaveText('Hello, I’m Emma.');
    await page.getByRole('button', { name: 'Stop Emma' }).click();
    expect(await playing(page)).toEqual([]);
  });

  test('falls back to the browser’s own players without scripts', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    await page.goto('/voices');
    await expect(page.locator('main audio').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hear Heart' })).toBeHidden();
    await context.close();
  });
});
