import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { BookError } from '../book/errors';
import type { OutlineEntry, PageText, PdfjsLib, PdfSource, TextRun } from './types';

// Permission flags from the PDF specification, as pdf.js lists them.
const COPY = 16;
const COPY_FOR_ACCESSIBILITY = 512;

const BOLD = /bold|black|heavy|demi/i;

/** Text tilted by more than about six degrees counts as rotated. Crooked scans tilt less. */
const MAX_TILT = 0.1;

/** How long to wait for a font's details. They only tell us whether it is bold. */
const FONT_WAIT_MS = 3000;

/** How the page is shown: /Rotate applied, measured from the bottom left corner of the page box. */
function pageGeometry(view: number[], rotate: number) {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = view;
  const [across, up] = [x1 - x0, y1 - y0];
  switch (rotate) {
    case 90:
      return { width: up, height: across, point: (x: number, y: number) => [y - y0, x1 - x], direction: (x: number, y: number) => [y, -x] };
    case 180:
      return { width: across, height: up, point: (x: number, y: number) => [x1 - x, y1 - y], direction: (x: number, y: number) => [-x, -y] };
    case 270:
      return { width: up, height: across, point: (x: number, y: number) => [y1 - y, x - x0], direction: (x: number, y: number) => [-y, x] };
    default:
      return { width: across, height: up, point: (x: number, y: number) => [x - x0, y - y0], direction: (x: number, y: number) => [x, y] };
  }
}

const isPrinted = (text: string) => text.trim() !== '';

/** Waits for pdf.js to load a font, which can finish after the operator list is in. */
function loadedFont(page: PDFPageProxy, name: string): Promise<{ name?: string; bold?: boolean; black?: boolean } | undefined> {
  return new Promise((resolve) => {
    const giveUp = setTimeout(resolve, FONT_WAIT_MS, undefined);
    page.commonObjs.get(name, (font: { name?: string } | undefined) => {
      clearTimeout(giveUp);
      resolve(font);
    });
  });
}

/** Adds the page's fonts to `bold`. Building the operator list is slow, so it happens only when a font is new. */
async function learnFonts(page: PDFPageProxy, names: Set<string>, bold: Map<string, boolean>): Promise<void> {
  const unseen = [...names].filter((name) => !bold.has(name));
  if (unseen.length === 0) return;
  const loaded = await page.getOperatorList().then(() => true, () => false);
  await Promise.all(unseen.map(async (name) => {
    const font = loaded ? await loadedFont(page, name) : undefined;
    bold.set(name, font !== undefined && (BOLD.test(font.name ?? '') || font.bold === true || font.black === true));
  }));
}

async function readPage(doc: PDFDocumentProxy, pageNumber: number, bold: Map<string, boolean>): Promise<PageText> {
  const page = await doc.getPage(pageNumber);
  const { width, height, point, direction } = pageGeometry(page.view, page.rotate);
  const items = (await page.getTextContent()).items.flatMap((item) => ('str' in item && item.str !== '' ? [item] : []));
  await learnFonts(page, new Set(items.filter((item) => isPrinted(item.str)).map((item) => item.fontName)), bold);

  const runs: TextRun[] = [];
  for (const item of items) {
    const [a, b, c, d, e, f] = item.transform as [number, number, number, number, number, number];
    const [along = 0, rise = 0] = direction(a, b);
    if (along <= 0 || Math.abs(rise) > along * MAX_TILT) continue;
    const [x = 0, y = 0] = point(e, f);
    runs.push({ text: item.str, x, y, width: item.width, size: Math.hypot(c, d), bold: bold.get(item.fontName) ?? false });
  }
  page.cleanup();
  return { pageNumber, width, height, runs };
}

async function pageOf(doc: PDFDocumentProxy, dest: string | unknown[] | null): Promise<number | undefined> {
  try {
    const [target] = (typeof dest === 'string' ? await doc.getDestination(dest) : dest) ?? [];
    if (typeof target === 'number') return target + 1;
    if (target && typeof target === 'object') return (await doc.getPageIndex(target as Parameters<typeof doc.getPageIndex>[0])) + 1;
  } catch {
    // A broken link in the outline. The entry stays, without a page.
  }
  return undefined;
}

async function readOutline(doc: PDFDocumentProxy): Promise<OutlineEntry[]> {
  const entries: OutlineEntry[] = [];
  const walk = async (nodes: Awaited<ReturnType<typeof doc.getOutline>>, depth: number): Promise<void> => {
    for (const node of nodes ?? []) {
      const title = tidy(node.title);
      const page = await pageOf(doc, node.dest);
      if (title !== '') entries.push({ title, ...(page !== undefined && { page }), depth });
      await walk(node.items, depth + 1);
    }
  };
  await walk(await doc.getOutline().catch(() => []), 0);
  return entries;
}

/** Titles do come with stray control characters and line breaks. */
const tidy = (value: unknown) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim() : '');

/** Why pdf.js couldn't open the file, in our terms. */
function refusal(error: unknown): BookError {
  const { name, message } = (error ?? {}) as { name?: string; message?: string };
  if (name === 'PasswordException') return new BookError('pdf-password', { cause: error });
  // DRM schemes bring their own security handler, and this is what pdf.js says about one it doesn't know.
  if (message?.includes('unknown encryption method')) return new BookError('drm', { cause: error });
  return new BookError('unreadable', { cause: error });
}

/** Opens a PDF with pdf.js. Throws BookError for a file we can't or won't read. */
export async function openPdf(bytes: Uint8Array, pdfjs: PdfjsLib): Promise<PdfSource> {
  // pdf.js hands the bytes to its worker, which would leave the caller's copy empty.
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0, fontExtraProperties: true });
  try {
    const doc = await task.promise;
    const allowed = await doc.getPermissions();
    if (allowed && !allowed.has(COPY) && !allowed.has(COPY_FOR_ACCESSIBILITY)) throw new BookError('pdf-no-copy');

    const info = await doc.getMetadata().then((meta) => meta.info as Record<string, unknown>, () => ({}) as Record<string, unknown>);
    const bold = new Map<string, boolean>();
    return {
      pageCount: doc.numPages,
      title: tidy(info.Title),
      author: tidy(info.Author),
      language: tidy(info.Language),
      outline: await readOutline(doc),
      page: (n) => readPage(doc, n, bold),
      close: () => task.destroy(),
    };
  } catch (error) {
    await task.destroy().catch(() => {});
    throw error instanceof BookError ? error : refusal(error);
  }
}
