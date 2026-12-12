import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BookError } from '../../src/lib/book/errors';
import { openPdf } from '../../src/lib/pdf/source';
import type { PdfjsLib } from '../../src/lib/pdf/types';
import { encryptedPdf, makePdf } from '../helpers/pdf-fixture';
import { pdfjsNode } from '../helpers/pdfjs-node';

let pdfjs: PdfjsLib;
beforeAll(async () => {
  pdfjs = await pdfjsNode();
});

async function codeOf(opening: Promise<unknown>): Promise<string> {
  const error = await opening.then(() => undefined, (e: unknown) => e);
  if (!(error instanceof BookError)) throw new Error(`expected a BookError, got ${String(error)}`);
  return error.code;
}

describe('openPdf on real files', () => {
  it('gives each run its text, place and size', async () => {
    const source = await openPdf(await makePdf({
      pages: [{ texts: [{ text: 'It was a bright cold day', x: 50, y: 500, size: 12 }, { text: 'in April', x: 60, y: 480, size: 9 }] }],
    }), pdfjs);
    expect(source.pageCount).toBe(1);
    const page = await source.page(1);
    expect(page).toMatchObject({ pageNumber: 1, width: 400, height: 600 });
    expect(page.runs.map((r) => r.text)).toEqual(['It was a bright cold day', 'in April']);
    expect(page.runs[0]!.x).toBeCloseTo(50, 1);
    expect(page.runs[0]!.y).toBeCloseTo(500, 1);
    expect(page.runs[0]!.size).toBeCloseTo(12, 1);
    expect(page.runs[1]!.size).toBeCloseTo(9, 1);
    expect(page.runs[0]!.width).toBeGreaterThan(100);
  });

  it('knows which runs are bold', async () => {
    const source = await openPdf(await makePdf({
      pages: [{ texts: [{ text: 'Chapter One', x: 50, y: 500, bold: true }, { text: 'Plain text', x: 50, y: 480 }] }],
    }), pdfjs);
    const { runs } = await source.page(1);
    expect(runs.map((r) => [r.text, r.bold])).toEqual([['Chapter One', true], ['Plain text', false]]);
  });

  it('reads the outline with page numbers', async () => {
    const source = await openPdf(await makePdf({
      outline: [{ title: 'Part A', page: 1 }, { title: 'Part B', page: 3 }],
      pages: [{}, {}, {}],
    }), pdfjs);
    expect(source.outline).toEqual([{ title: 'Part A', page: 1, depth: 0 }, { title: 'Part B', page: 3, depth: 0 }]);
  });

  it('reads the title, author and language', async () => {
    const source = await openPdf(await makePdf({ title: 'Five Fables', author: 'Aesop', lang: 'en-GB', pages: [{}] }), pdfjs);
    expect(source).toMatchObject({ title: 'Five Fables', author: 'Aesop', language: 'en-GB' });
    const bare = await openPdf(await makePdf({ pages: [{}] }), pdfjs);
    expect(bare).toMatchObject({ title: '', author: '', language: '', outline: [] });
  });

  it('skips text that runs up the side of the page or upside down', async () => {
    const source = await openPdf(await makePdf({
      pages: [{ texts: [
        { text: 'Level', x: 50, y: 500 }, { text: 'Up the side', x: 380, y: 100, rotate: 90 }, { text: 'Upside down', x: 300, y: 100, rotate: 180 },
      ] }],
    }), pdfjs);
    expect((await source.page(1)).runs.map((r) => r.text)).toEqual(['Level']);
  });

  it('reads a page that is stored on its side and shown upright', async () => {
    // Landscape pages are often stored turned, with /Rotate to set them right.
    const turned = async (rotate: number, text: { x: number; y: number; rotate: number }) => {
      const source = await openPdf(await makePdf({
        pages: [{ width: 600, height: 400, rotate, texts: [{ text: 'Hello', ...text }] }],
      }), pdfjs);
      const page = await source.page(1);
      return { width: page.width, height: page.height, runs: page.runs.map((r) => [r.text, Math.round(r.x), Math.round(r.y)]) };
    };
    expect(await turned(90, { x: 100, y: 50, rotate: 90 })).toEqual({ width: 400, height: 600, runs: [['Hello', 50, 500]] });
    expect(await turned(180, { x: 550, y: 300, rotate: 180 })).toEqual({ width: 600, height: 400, runs: [['Hello', 50, 100]] });
    expect(await turned(270, { x: 100, y: 350, rotate: 270 })).toEqual({ width: 400, height: 600, runs: [['Hello', 50, 100]] });
  });

  it('refuses bytes that are not a PDF', async () => {
    expect(await codeOf(openPdf(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), pdfjs))).toBe('unreadable');
  });

  it("leaves the caller's bytes as they were", async () => {
    const bytes = await makePdf({ pages: [{ texts: [{ text: 'Hello', x: 50, y: 500 }] }] });
    const length = bytes.length;
    await openPdf(bytes, pdfjs);
    expect(bytes.length).toBe(length);
  });

  it('takes a Node Buffer, which pdf.js itself refuses', async () => {
    const bytes = await makePdf({ pages: [{ texts: [{ text: 'Hello', x: 50, y: 500 }] }] });
    expect((await openPdf(Buffer.from(bytes), pdfjs)).pageCount).toBe(1);
  });
});

/** A stand-in for pdf.js, for files pdf-lib can't make. */
function fakePdfjs(doc: Record<string, unknown> | Promise<never>) {
  const destroy = vi.fn(async () => {});
  const whole = doc instanceof Promise ? doc : Promise.resolve({
    numPages: 1, getPermissions: async () => null, getMetadata: async () => ({ info: {} }), getOutline: async () => null, ...doc,
  });
  return { lib: { getDocument: () => ({ promise: whole, destroy }) } as unknown as PdfjsLib, destroy };
}
const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

describe('openPdf refusals', () => {
  // The /P flags are a 32-bit field with a bit per permission. 16 is copying text, 512 copying it for accessibility.
  it('refuses a PDF that forbids copying text, even for accessibility', async () => {
    expect(await codeOf(openPdf(encryptedPdf({ permissions: ~(16 | 512) }), pdfjs))).toBe('pdf-no-copy');
    expect(await codeOf(openPdf(bytes, fakePdfjs({ getPermissions: async () => new Set([4]) }).lib))).toBe('pdf-no-copy');
  });

  it('opens a PDF that allows copying, or copying for accessibility, or says nothing', async () => {
    for (const permissions of [~512, ~16]) {
      expect((await openPdf(encryptedPdf({ permissions }), pdfjs)).pageCount).toBe(1);
    }
    for (const permissions of [new Set([16]), new Set([512]), null]) {
      await expect(openPdf(bytes, fakePdfjs({ getPermissions: async () => permissions }).lib)).resolves.toBeTruthy();
    }
  });

  it('refuses a PDF locked with a password', async () => {
    expect(await codeOf(openPdf(encryptedPdf({ password: 'secret' }), pdfjs))).toBe('pdf-password');
    expect(await codeOf(openPdf(bytes, fakePdfjs(Promise.reject({ name: 'PasswordException' })).lib))).toBe('pdf-password');
  });

  it('calls a security handler pdf.js does not know DRM', async () => {
    // DRM schemes name a handler of their own instead of /Standard. This one is Adobe's.
    expect(await codeOf(openPdf(encryptedPdf({ handler: 'EBX_HANDLER' }), pdfjs))).toBe('drm');
  });

  it('calls any other failure unreadable', async () => {
    expect(await codeOf(openPdf(bytes, fakePdfjs(Promise.reject(new Error('Invalid PDF structure.'))).lib))).toBe('unreadable');
  });

  it('lets go of the document when it refuses, and when closed', async () => {
    const refused = fakePdfjs({ getPermissions: async () => new Set([4]) });
    await codeOf(openPdf(bytes, refused.lib));
    expect(refused.destroy).toHaveBeenCalledOnce();

    const opened = fakePdfjs({});
    const source = await openPdf(bytes, opened.lib);
    expect(opened.destroy).not.toHaveBeenCalled();
    await source.close?.();
    expect(opened.destroy).toHaveBeenCalledOnce();
  });
});

describe('openPdf on a page', () => {
  const item = (str: string, fontName: string, x = 150, y = 200) =>
    ({ str, width: 20, height: 10, transform: [10, 0, 0, 10, x, y], fontName, hasEOL: false });

  function fakePage(items: unknown[], fonts: Record<string, unknown> = {}, view = [0, 0, 400, 600]) {
    const getOperatorList = vi.fn(async () => ({}));
    const page = {
      view, rotate: 0, getTextContent: async () => ({ items }), getOperatorList, cleanup: () => true,
      // pdf.js calls back once the font has loaded, which can be after the operator list is in.
      commonObjs: { get: (id: string, done: (font: unknown) => void) => { if (id in fonts) setTimeout(done, 1, fonts[id]); } },
    };
    return { page, getOperatorList };
  }

  it('loads fonts only for pages that bring a new one', async () => {
    const fonts = { f1: { name: 'ABCDEF+Garamond' }, f2: { name: 'ABCDEF+Garamond-SemiBold' } };
    const pages = [fakePage([item('one', 'f1')], fonts), fakePage([item('two', 'f1')], fonts), fakePage([item('three', 'f2')], fonts)];
    const source = await openPdf(bytes, fakePdfjs({ numPages: 3, getPage: async (n: number) => pages[n - 1]!.page }).lib);
    const bold = [];
    for (const n of [1, 2, 3]) bold.push((await source.page(n)).runs[0]!.bold);
    expect(bold).toEqual([false, false, true]);
    expect(pages.map((p) => p.getOperatorList.mock.calls.length)).toEqual([1, 0, 1]);
  });

  it('measures from the corner of the page box', async () => {
    const { page } = fakePage([item('Hello', 'f1')], { f1: { name: 'Garamond' } }, [100, 120, 500, 720]);
    const source = await openPdf(bytes, fakePdfjs({ getPage: async () => page }).lib);
    expect(await source.page(1)).toMatchObject({ width: 400, height: 600, runs: [{ text: 'Hello', x: 50, y: 80 }] });
  });

  it('drops empty runs and survives a font it cannot load', async () => {
    const { page, getOperatorList } = fakePage([item('', 'f1'), item('Hello', 'f1')]);
    getOperatorList.mockRejectedValue(new Error('bad image'));
    const source = await openPdf(bytes, fakePdfjs({ getPage: async () => page }).lib);
    expect((await source.page(1)).runs).toMatchObject([{ text: 'Hello', bold: false }]);
  });

  it('gives up on a font that never arrives', async () => {
    const { page } = fakePage([item('Hello', 'f1')]);
    const source = await openPdf(bytes, fakePdfjs({ getPage: async () => page }).lib);
    vi.useFakeTimers();
    try {
      const reading = source.page(1);
      await vi.advanceTimersByTimeAsync(60_000);
      expect((await reading).runs).toMatchObject([{ text: 'Hello', bold: false }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads text that a crooked scan tilts slightly', async () => {
    const tilted = { ...item('Hello', 'f1'), transform: [10, 0.15, -0.15, 10, 150, 200] };
    const { page } = fakePage([tilted], { f1: { name: 'Garamond' } });
    const source = await openPdf(bytes, fakePdfjs({ getPage: async () => page }).lib);
    expect((await source.page(1)).runs.map((r) => r.text)).toEqual(['Hello']);
  });
});
