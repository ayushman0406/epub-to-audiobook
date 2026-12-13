import { beforeAll, describe, expect, it } from 'vitest';
import type { Book } from '../../src/lib/book/types';
import { readPdf } from '../../src/lib/pdf/read-pdf';
import { openPdf } from '../../src/lib/pdf/source';
import type { PdfjsLib, PdfSource, TextRun } from '../../src/lib/pdf/types';
import { makePdf, type PdfFixture, type PdfPage, type PdfText } from '../helpers/pdf-fixture';
import { pdfjsNode } from '../helpers/pdfjs-node';

let pdfjs: PdfjsLib;
beforeAll(async () => { pdfjs = await pdfjsNode(); });

const read = async (fixture: PdfFixture): Promise<Book> => {
  const source = await openPdf(await makePdf(fixture), pdfjs);
  try {
    return await readPdf(source);
  } finally {
    await source.close?.();
  }
};

/** Lines set one under another, 14 apart. */
const set = (lines: (string | [string, Partial<PdfText>])[], at: Partial<PdfText> = {}): PdfText[] =>
  lines.map((entry, i) => {
    const [text, opts] = typeof entry === 'string' ? [entry, {}] : entry;
    return { x: 50, text, ...at, y: (at.y ?? 500) - i * 14, ...opts };
  });
const INDENT = { x: 66 };

const textsOf = (book: Book) => book.chapters.flatMap((c) => c.blocks.flatMap((b) => (b.kind === 'sceneBreak' ? [] : [b.text])));
const titlesOf = (book: Book) => book.chapters.map((c) => c.title);

describe('a novel', () => {
  const page = (n: number, texts: PdfText[]): PdfPage => ({
    texts: [{ text: 'THE TEST NOVEL', x: 160, y: 565, size: 9 }, ...texts, { text: String(n), x: 197, y: 30, size: 9 }],
  });
  const chapter = (text: string): PdfText => ({ text, x: 150, y: 530, size: 18, bold: true });
  const novel: PdfFixture = {
    title: 'The Test Novel', author: 'Ann Lee', lang: 'en-GB',
    pages: [
      page(1, [chapter('Chapter One'), ...set([
        ['The harbour lay quiet under the snow, and nobody came down', INDENT], 'to the boats before noon. It was going to be a won-',
        'derful day, the old man said, if only the wind would turn.', ['Nobody answered him.', INDENT],
      ])]),
      page(2, set([
        ['He had been at sea for forty years and knew every rock on', INDENT], 'the coast. His daughter had never once set foot in a boat.',
        ['It was a bright cold day in April, and all the clocks were', INDENT],
      ])),
      page(3, set(['striking thirteen. She shut the door behind her and ran up', 'the hill as fast as she could go.', ['The lamp was still burning in the hall.', INDENT]])),
      page(4, [chapter('Chapter Two'), ...set([
        ['In the morning there was a letter on the table, addressed', INDENT], 'to nobody in particular. She read it twice and put it in',
        'the fire before anyone else was awake.',
      ])]),
      page(5, set([['Her father asked about it at supper. She told him that it', INDENT], 'was only a bill, and he went back to his soup.'])),
      page(6, set([['That winter was the longest that any of them remembered.', INDENT], 'The boats stayed on the beach until March.'])),
    ],
  };

  it('comes out as chapters of clean paragraphs', async () => {
    const book = await read(novel);
    expect(book).toMatchObject({ source: 'pdf', title: 'The Test Novel', author: 'Ann Lee', language: 'en-GB', pageCount: 6 });
    expect(titlesOf(book)).toEqual(['Chapter One', 'Chapter Two']);
    expect(book.chapters[0]!.blocks).toEqual([
      { kind: 'heading', text: 'Chapter One' },
      { kind: 'paragraph', text: 'The harbour lay quiet under the snow, and nobody came down to the boats before noon. It was going to be a wonderful day, the old man said, if only the wind would turn.' },
      { kind: 'paragraph', text: 'Nobody answered him.' },
      { kind: 'paragraph', text: 'He had been at sea for forty years and knew every rock on the coast. His daughter had never once set foot in a boat.' },
      { kind: 'paragraph', text: 'It was a bright cold day in April, and all the clocks were striking thirteen. She shut the door behind her and ran up the hill as fast as she could go.' },
      { kind: 'paragraph', text: 'The lamp was still burning in the hall.' },
    ]);
    for (const text of textsOf(book)) expect(text).not.toMatch(/THE TEST NOVEL|^\d+$/);
  });

  it('shows the first three pages with what was left out', async () => {
    const { pdfPreview } = await read(novel);
    expect(pdfPreview).toHaveLength(3);
    expect(pdfPreview![1]).toEqual([
      { text: 'THE TEST NOVEL', dropped: 'header' },
      { text: 'He had been at sea for forty years and knew every rock on' },
      { text: 'the coast. His daughter had never once set foot in a boat.' },
      { text: 'It was a bright cold day in April, and all the clocks were' },
      { text: '2', dropped: 'page-number' },
    ]);
  });
});

describe('scans', () => {
  it('are refused when the pages are pictures', async () => {
    await expect(read({ pages: Array(4).fill({ image: true }) }))
      .rejects.toMatchObject({ code: 'pdf-scanned', message: "This PDF is scanned pages, not text. We can't read scanned books yet." });
  });

  it('are refused when the only text is a stamp on each page', async () => {
    const stamp = { text: 'Downloaded from the library of lamps on 4 May', x: 50, y: 20, size: 7 };
    await expect(read({ pages: Array(5).fill({ image: true, texts: [stamp] }) })).rejects.toMatchObject({ code: 'pdf-scanned' });
  });

  it('are refused when hardly anything on a page is text', async () => {
    const marks = ['Plate A', 'a lamp', 'two boats', 'the hill', 'rain'];
    await expect(read({ pages: marks.map((text) => ({ image: true, texts: [{ text, x: 150, y: 300 }] })) })).rejects.toMatchObject({ code: 'pdf-scanned' });
  });

  it('are not books with a few picture pages', async () => {
    const texts = set(['The harbour lay quiet under the snow.']);
    expect(textsOf(await read({ pages: [{ image: true }, { texts }, { texts: set(['Nobody came down to the boats.']) }, { image: true }] }))).toHaveLength(2);
  });
});

describe('papers', () => {
  it('read the left column before the right', async () => {
    const column = (name: string, x: number) => set(Array.from({ length: 8 }, (_, i) => `The ${name} column says this in line ${i + 1}`), { x, size: 9 });
    const text = textsOf(await read({ pages: [{ texts: [...column('left', 40), ...column('right', 215)] }] })).join(' ');
    expect(text.indexOf('left column says this in line 8')).toBeLessThan(text.indexOf('right column says this in line 1'));
  });

  it('leave out footnotes and their markers', async () => {
    const book = await read({ pages: [{ texts: [
      ...set(['The lamps were lit every evening of the year, whether or not', 'there was anyone at home to see them.']),
      { text: '1', x: 220, y: 490, size: 6 },
      { text: '1 Except in the winter of 1840, when there was no oil.', x: 50, y: 60, size: 8 },
    ] }] });
    expect(textsOf(book)).toEqual(['The lamps were lit every evening of the year, whether or not there was anyone at home to see them.']);
    expect(book.pdfPreview![0]!.slice(1)).toEqual([
      { text: 'there was anyone at home to see them.' }, { text: '1', dropped: 'note-marker' },
      { text: '1 Except in the winter of 1840, when there was no oil.', dropped: 'footnote' },
    ]);
  });

  it('leave out captions, tables and equations', async () => {
    const cells = (texts: string[], y: number) => texts.map((text, i) => ({ text, x: 70 + i * 100, y }));
    const book = await read({ pages: [{ texts: [
      ...set(['The lamps were counted twice in every year, and the share of', 'those that were lit is given below.']),
      { text: 'Figure 3. A chart', x: 160, y: 440 },
      ...cells(['Year', 'Lamps', 'Lit'], 400), ...cells(['1840', '12', '4'], 386), ...cells(['1850', '20', '7'], 372),
      { text: 'E = mc² × 2', x: 170, y: 330 },
      ...set(['Nobody could say where the others had gone.'], { y: 290 }),
    ] }] });
    expect(textsOf(book)).toEqual([
      'The lamps were counted twice in every year, and the share of those that were lit is given below.', 'Nobody could say where the others had gone.',
    ]);
    expect(book.pdfPreview![0]!.filter((l) => l.dropped)).toEqual([
      { text: 'Figure 3. A chart', dropped: 'caption' },
      { text: 'Year Lamps Lit', dropped: 'table' }, { text: '1840 12 4', dropped: 'table' }, { text: '1850 20 7', dropped: 'table' },
      { text: 'E = mc² × 2', dropped: 'equation' },
    ]);
  });
});

describe('titles', () => {
  const body = set(['The harbour lay quiet under the snow, and nobody came down', 'to the boats before noon. The old man sat and waited for the', 'wind to turn, and his daughter lit the lamp.']);
  const titleOf = async (title: string | undefined, texts = body) => (await read({ ...(title !== undefined && { title }), pages: [{ texts }] })).title;

  it('come from the file, without what the writing program added', async () => {
    expect(await titleOf('Microsoft Word - Report.docx')).toBe('Report');
    expect(await titleOf('A Book of Lamps.pdf')).toBe('A Book of Lamps');
    expect(await titleOf('lamps_final.indd')).toBe('lamps_final');
    expect(await titleOf('Lamps vs. Candles')).toBe('Lamps vs. Candles');
  });

  it('come from the largest heading on the first page when the file has none', async () => {
    const printed = [{ text: 'Ann Lee', x: 50, y: 560, size: 14 }, { text: 'A Book of', x: 50, y: 540, size: 24 }, { text: 'Lamps', x: 50, y: 512, size: 24 }, ...body.map((t) => ({ ...t, y: t.y - 40 }))];
    for (const none of [undefined, '', 'Untitled', 'untitled-1', 'Document1', 'Microsoft Word - Document2']) expect(await titleOf(none, printed), none).toBe('A Book of Lamps');
  });

  it('are left empty rather than guessed from the text', async () => {
    expect(await titleOf(undefined)).toBe('');
    expect(await titleOf(undefined, [{ text: 'Chapter 3', x: 50, y: 540, size: 24 }, ...body])).toBe('');
    expect(await titleOf(undefined, [{ text: 'What this is about', x: 50, y: 540, bold: true }, ...body])).toBe('');
    expect((await read({ pages: [{ texts: body }, { texts: [{ text: 'The Lamp', x: 50, y: 540, size: 24 }, ...body] }] })).title).toBe('');
    const long = ['In this paper we set out everything that is known of', 'the lamps in the old houses by the harbour and what', 'became of them all in the end'];
    expect(await titleOf(undefined, [...long.map((text, i) => ({ text, x: 50, y: 560 - i * 16, size: 14 })), ...body])).toBe('');
  });
});

describe('readPdf', () => {
  const run = (text: string, y: number): TextRun => ({ text, x: 50, y, width: 300, size: 11, bold: false });
  const source = (pages: TextRun[][], more: Partial<PdfSource> = {}): PdfSource => ({
    pageCount: pages.length, title: '', author: '', language: '', outline: [],
    page: async (pageNumber) => ({ pageNumber, width: 400, height: 600, runs: pages[pageNumber - 1]! }), ...more,
  });
  const text = (n: number) => [run(`This is what page ${n} has to say for itself.`, 400)];

  it('finds the chapters that the outline names', async () => {
    const outline = [{ title: 'The Lamp', page: 1, depth: 0 }, { title: 'The Fire', page: 3, depth: 0 }];
    expect(titlesOf(await readPdf(source([text(1), text(2), text(3)], { outline })))).toEqual(['The Lamp', 'The Fire']);
  });

  it('previews the first three pages that have text', async () => {
    const { pdfPreview } = await readPdf(source([[], text(2), [], text(4), text(5), text(6), text(7)]));
    expect(pdfPreview!.map(([line]) => line!.text)).toEqual([2, 4, 5].map((n) => `This is what page ${n} has to say for itself.`));
  });

  it('takes the cover when there is one', async () => {
    const cover = { bytes: new Uint8Array([1]), mimeType: 'image/jpeg' as const };
    expect((await readPdf(source([text(1)], { renderCover: async () => cover }))).cover).toBe(cover);
    expect(await readPdf(source([text(1)], { renderCover: async () => undefined }))).not.toHaveProperty('cover');
    expect(await readPdf(source([text(1)]))).not.toHaveProperty('cover');
  });
});
