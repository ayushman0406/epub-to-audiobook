import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { THEMES } from '../src/lib/site/theme';
import { FIXTURES } from './global-setup';
import { blockModel } from './no-model';
import { pickTheme } from './themes';

const DOWNLOAD_FAILED = "We couldn't download the voice. Check your connection and try again.";
const FABLES = ['The Fox and the Grapes', 'The Lion and the Mouse', 'The Hare and the Tortoise', 'The Shepherd’s Boy and the Wolf', 'The North Wind and the Sun'];

test.beforeEach(async ({ page }) => {
  await blockModel(page);
});

async function open(page: Page, path = '/') {
  await page.goto(path);
  await page.locator('astro-island:not([ssr])').waitFor({ state: 'attached' });
}

async function choose(page: Page, name: string) {
  await page.locator('input[type="file"]').setInputFiles(fileURLToPath(new URL(name, FIXTURES)));
}

async function trySample(page: Page) {
  await open(page);
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Five Fables from Aesop');
}

test('reads the sample: title, author, chapters with the opening pages unticked, and what will be read', async ({ page }) => {
  await trySample(page);
  await expect(page.getByLabel('Author')).toHaveValue('Aesop');
  await expect(page.getByRole('heading', { name: 'Your book', exact: true })).toBeFocused();
  await expect(page.getByText(/^6 pages · about \d+ min of audio$/)).toBeVisible();

  const chapters = page.getByRole('group', { name: 'Chapters' }).getByRole('checkbox');
  await expect(chapters).toHaveCount(6);
  expect(await chapters.evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).checked))).toEqual([false, true, true, true, true, true]);
  await expect(page.getByRole('checkbox', { name: 'Opening pages' })).not.toBeChecked();

  const read = page.getByRole('region', { name: 'What will be read' });
  await expect(read.locator('.proof')).toHaveText(/^The Fox and the Grapes/);
  await expect(read.locator('s')).toHaveCount(0);
  await read.getByRole('switch', { name: 'Show what was left out' }).check();
  const header = read.locator('.struck').filter({ hasText: 'FIVE FABLES FROM AESOP' }).first();
  await expect(header.locator('s')).toHaveText('FIVE FABLES FROM AESOP');
  await expect(header.locator('.mark-label')).toContainText('running header');
});

test('says why it cannot read a DRM book or a scanned PDF, and moves focus to the message', async ({ page }) => {
  await open(page);
  await choose(page, 'drm.epub');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText("This book is locked with DRM, so we can't read it.");
  await expect(alert).toBeFocused();
  await choose(page, 'scanned.pdf');
  await expect(alert).toContainText("This PDF is scanned pages, not text. We can't read scanned books yet.");
  await expect(alert).toBeFocused();
});

test('warns that the voice speaks English only when a book says it is in another language', async ({ page }) => {
  await open(page);
  await choose(page, 'french.epub');
  await expect(page.getByLabel('Title')).toHaveValue('Trois fables');
  await expect(page.getByText("This book says it's in another language. The voice only speaks English, so it may sound wrong.")).toBeVisible();
});

test('asks to try again when the voice cannot be downloaded', async ({ page }) => {
  await trySample(page);
  await expect(page.getByRole('alert')).toContainText(DOWNLOAD_FAILED, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});

test('works by keyboard: Space unticks a chapter and the length follows, and with nothing ticked there is nothing to make', async ({ page }) => {
  await trySample(page);
  const length = page.getByText(/pages · about .+ of audio/);
  const before = await length.textContent();
  const lion = page.getByRole('checkbox', { name: FABLES[1] });
  for (let presses = 0; presses < 12 && !(await lion.evaluate((box) => box === document.activeElement)); presses++) {
    await page.keyboard.press('Tab');
  }
  await expect(lion).toBeFocused();
  await page.keyboard.press('Space');
  await expect(lion).not.toBeChecked();
  await expect(length).not.toHaveText(before!);

  const make = page.getByRole('button', { name: 'Make audiobook' });
  await expect(make).toBeEnabled();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('checkbox', { name: FABLES[0] })).toBeFocused();
  await page.keyboard.press('Space');
  // Back past the Lion, unticked already.
  await page.keyboard.press('Tab');
  for (const title of FABLES.slice(2)) {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('checkbox', { name: title })).toBeFocused();
    await page.keyboard.press('Space');
  }
  await expect(page.getByRole('group', { name: 'Chapters' }).getByRole('checkbox', { checked: true })).toHaveCount(0);
  await expect(make).toBeDisabled();
});

test('shows the cover of a PDF whose first page is a JPEG 2000 picture', async ({ page }) => {
  await open(page);
  await choose(page, 'jpx-cover.pdf');
  const cover = page.locator('.book-head img');
  await expect(cover).toBeVisible();
  const redShare = await cover.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
    const context = canvas.getContext('2d')!;
    context.drawImage(img, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let red = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i]! > 150 && data[i + 1]! < 110) red++;
    return red / (data.length / 4);
  });
  // The checkerboard is half red; a cover drawn without the decoder comes out white.
  expect(redShare).toBeGreaterThan(0.3);
});

for (const theme of THEMES) {
  test(`has no serious accessibility problems once a book is read, in the ${theme} theme`, async ({ page }) => {
    await pickTheme(page, theme);
    await trySample(page);
    await page.getByRole('switch', { name: 'Show what was left out' }).check();
    await expect(page.getByRole('alert')).toContainText(DOWNLOAD_FAILED, { timeout: 30_000 });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical').map(({ id, nodes }) => ({ id, nodes: nodes.map(({ html }) => html) }))).toEqual([]);
  });
}
