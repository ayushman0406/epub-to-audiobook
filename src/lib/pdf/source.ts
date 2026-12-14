import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { BookError } from '../book/errors';
import type { Cover } from '../book/types';
import { beforeSoftHyphens, restoreHyphens } from './soft-hyphens';
import type { OutlineEntry, PageText, PdfjsLib, PdfSource, TextRun } from './types';

// Permission flags from the PDF specification, as pdf.js lists them.
const COPY = 16;
const COPY_FOR_ACCESSIBILITY = 512;

/** The last two are TeX's: Computer Modern's bold faces end in "BX", and those of its Times and Palatino in "Medi". */
const BOLD = /bold|black|heavy|demi|(?:cm|sf|ec)(?:ss)?bx|-medi(?:ital)?$/i;

/** Text tilted by more than about six degrees counts as rotated. Crooked scans tilt less. */
const MAX_TILT = 0.1;

/** How long to wait for a font's details. They only tell us whether it is bold. */
const FONT_WAIT_MS = 3000;

/** A book that splits words at all will have done so within this many lines, even after a few pages of contents. */
const LINES_TO_CHECK = 400;

/** The most a cover measures, in pixels. Only a very tall page reaches the height. */
const COVER_WIDTH = 600;
const COVER_HEIGHT = 1200;

/** What the pages read so far have told us about the document. */
interface Learned {
  /** Whether each font seen is bold. */
  bold: Map<string, boolean>;
  linesChecked: number;
  softHyphens: boolean;
}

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

async function isBold(page: PDFPageProxy, fontName: string): Promise<boolean> {
  const font = await loadedFont(page, fontName);
  return font !== undefined && (BOLD.test(font.name ?? '') || font.bold === true || font.black === true);
}

async function readPage(doc: PDFDocumentProxy, pdfjs: PdfjsLib, pageNumber: number, learned: Learned): Promise<PageText> {
  const page = await doc.getPage(pageNumber);
  const { width, height, point, direction } = pageGeometry(page.view, page.rotate);
  const items = (await page.getTextContent()).items.flatMap((item) => ('str' in item ? [item] : []));
  let texts = items.map((item) => item.str);

  // The operator list is slow to build, above all for a scanned page, so it is fetched only to learn something.
  const fonts = [...new Set(items.filter((item) => isPrinted(item.str)).map((item) => item.fontName))];
  const newFonts = fonts.filter((name) => !learned.bold.has(name));
  if (newFonts.length > 0 || (fonts.length > 0 && (learned.softHyphens || learned.linesChecked < LINES_TO_CHECK))) {
    const ops = await page.getOperatorList().catch(() => undefined);
    await Promise.all(newFonts.map(async (name) => learned.bold.set(name, ops !== undefined && await isBold(page, name))));
    const hyphens = ops ? beforeSoftHyphens(ops, pdfjs.OPS.showText) : [];
    learned.softHyphens ||= hyphens.length > 0;
    learned.linesChecked += items.filter((item) => item.hasEOL).length;
    if (hyphens.length > 0) texts = restoreHyphens(texts, hyphens);
  }

  const runs: TextRun[] = [];
  items.forEach((item, i) => {
    const [a, b, c, d, e, f] = item.transform as [number, number, number, number, number, number];
    const [along = 0, rise = 0] = direction(a, b);
    if (texts[i] === '' || along <= 0 || Math.abs(rise) > along * MAX_TILT) return;
    const [x = 0, y = 0] = point(e, f);
    runs.push({ text: texts[i]!, x, y, width: item.width, size: Math.hypot(c, d), bold: learned.bold.get(item.fontName) ?? false });
  });
  page.cleanup();
  return { pageNumber, width, height, runs };
}

/** Draws page 1 as a JPEG. A book can do without its cover, so nothing that goes wrong here stops the reading. */
async function drawCover(doc: PDFDocumentProxy): Promise<Cover | undefined> {
  try {
    const page = await doc.getPage(1);
    const { width, height } = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(COVER_WIDTH / width, COVER_HEIGHT / height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    page.cleanup();
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return jpeg ? { bytes: new Uint8Array(await jpeg.arrayBuffer()), mimeType: 'image/jpeg' } : undefined;
  } catch {
    return undefined;
  }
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

/** Opens a PDF with pdf.js. Throws BookError for a file we can't or won't read. Only a browser can render the cover. */
export async function openPdf(bytes: Uint8Array, pdfjs: PdfjsLib, { renderCover = false } = {}): Promise<PdfSource> {
  // pdf.js hands the bytes to its worker, which would leave the caller's copy empty.
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes), verbosity: 0, fontExtraProperties: true,
    // Covers stored as JPEG 2000 or JBIG2 stay blank without the files that scripts/copy-runtime-assets.mjs puts there.
    ...(renderCover && { wasmUrl: '/pdfjs/' }),
  });
  try {
    const doc = await task.promise;
    const allowed = await doc.getPermissions();
    if (allowed && !allowed.has(COPY) && !allowed.has(COPY_FOR_ACCESSIBILITY)) throw new BookError('pdf-no-copy');

    const info = await doc.getMetadata().then((meta) => meta.info as Record<string, unknown>, () => ({}) as Record<string, unknown>);
    const learned: Learned = { bold: new Map(), linesChecked: 0, softHyphens: false };
    return {
      pageCount: doc.numPages,
      title: tidy(info.Title),
      author: tidy(info.Author),
      language: tidy(info.Language),
      outline: await readOutline(doc),
      page: (n) => readPage(doc, pdfjs, n, learned).catch((error: unknown) => { throw refusal(error); }),
      ...(renderCover && { renderCover: () => drawCover(doc) }),
      close: () => task.destroy(),
    };
  } catch (error) {
    await task.destroy().catch(() => {});
    throw error instanceof BookError ? error : refusal(error);
  }
}
