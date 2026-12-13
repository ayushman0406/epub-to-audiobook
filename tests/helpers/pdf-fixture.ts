import { createHash } from 'node:crypto';
import { PDFDict, PDFDocument, type PDFFont, PDFHexString, PDFName, StandardFonts, degrees } from 'pdf-lib';

export interface PdfText { text: string; x: number; y: number; size?: number; bold?: boolean; rotate?: number }

export interface PdfPage {
  width?: number;
  height?: number;
  /** The page holds only a picture, like a scan. */
  image?: boolean;
  /** The page's /Rotate entry, in degrees clockwise. */
  rotate?: number;
  texts?: PdfText[];
}

export interface PdfFixture {
  title?: string;
  author?: string;
  lang?: string;
  outline?: { title: string; page: number }[];
  /** The fonts say their hyphen is U+00AD, as some publishers' do. */
  softHyphens?: boolean;
  pages: PdfPage[];
}

const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function addOutline(doc: PDFDocument, entries: { title: string; page: number }[]): void {
  const { context } = doc;
  const root = context.nextRef();
  const refs = entries.map(() => context.nextRef());
  entries.forEach((entry, i) => {
    context.assign(refs[i]!, context.obj({
      Title: PDFHexString.fromText(entry.title),
      Parent: root,
      Dest: [doc.getPage(entry.page - 1).ref, PDFName.of('Fit')],
      ...(i > 0 && { Prev: refs[i - 1]! }),
      ...(i < refs.length - 1 && { Next: refs[i + 1]! }),
    }));
  });
  context.assign(root, context.obj({
    Type: PDFName.of('Outlines'),
    First: refs[0]!,
    Last: refs[refs.length - 1]!,
    Count: refs.length,
  }));
  doc.catalog.set(PDFName.of('Outlines'), root);
}

/** Gives a font a /ToUnicode table that is plain ASCII but for the hyphen. */
async function softenHyphens(doc: PDFDocument, font: PDFFont): Promise<void> {
  await font.embed();
  const table = [
    '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Soft def /CMapType 2 def',
    '1 begincodespacerange <00> <FF> endcodespacerange',
    '2 beginbfrange <20> <2C> <0020> <2E> <7E> <002E> endbfrange',
    '1 beginbfchar <2D> <00AD> endbfchar',
    'endcmap CMapName currentdict /CMap defineresource pop end end',
  ].join('\n');
  doc.context.lookup(font.ref, PDFDict).set(PDFName.of('ToUnicode'), doc.context.register(doc.context.stream(table)));
}

/** Builds a PDF in memory, set in Times-Roman and Times-Bold. Pages are 400 × 600 unless they say otherwise. */
export async function makePdf(f: PdfFixture): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  if (f.title !== undefined) doc.setTitle(f.title);
  if (f.author !== undefined) doc.setAuthor(f.author);
  if (f.lang !== undefined) doc.setLanguage(f.lang);
  const roman = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);

  for (const spec of f.pages) {
    const width = spec.width ?? 400;
    const height = spec.height ?? 600;
    const page = doc.addPage([width, height]);
    if (spec.rotate) page.setRotation(degrees(spec.rotate));
    if (spec.image) page.drawImage(await doc.embedPng(PIXEL), { x: 0, y: 0, width, height });
    for (const t of spec.texts ?? []) {
      page.drawText(t.text, {
        x: t.x, y: t.y, size: t.size ?? 11, font: t.bold ? bold : roman, rotate: degrees(t.rotate ?? 0),
      });
    }
  }

  if (f.softHyphens) for (const font of [roman, bold]) await softenHyphens(doc, font);
  if (f.outline?.length) addOutline(doc, f.outline);
  return doc.save();
}

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const state = Array.from({ length: 256 }, (_, i) => i);
  const swap = (i: number, j: number) => { [state[i], state[j]] = [state[j]!, state[i]!]; };
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + state[i]! + key[i % key.length]!) & 255;
    swap(i, j);
  }
  let [i, j] = [0, 0];
  return data.map((byte) => {
    i = (i + 1) & 255;
    j = (j + state[i]!) & 255;
    swap(i, j);
    return byte ^ state[(state[i]! + state[j]!) & 255]!;
  });
}

/**
 * A one-page PDF with an encryption dictionary, which pdf-lib can't write. `handler` is the security handler's name,
 * `permissions` the /P flags and `password` what a reader must type to open it.
 */
export function encryptedPdf({ handler = 'Standard', permissions = -1, password = '' }): Uint8Array {
  // The 40-bit scheme from the PDF 1.4 reference, section 3.5. The file holds no strings or streams to encrypt.
  const filler = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
  const padded = (text: string) => Buffer.concat([Buffer.from(text, 'latin1'), filler]).subarray(0, 32);
  const md5 = (...parts: Uint8Array[]) => createHash('md5').update(Buffer.concat(parts)).digest().subarray(0, 5);
  const hex = (data: Uint8Array) => `<${Buffer.from(data).toString('hex')}>`;

  const id = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
  const flags = Buffer.alloc(4);
  flags.writeInt32LE(permissions);
  const owner = rc4(md5(padded('owner')), padded(password));
  const user = rc4(md5(padded(password), owner, flags, id), filler);
  return new TextEncoder().encode([
    '%PDF-1.4',
    '1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj',
    '2 0 obj <</Type /Pages /Kids [4 0 R] /Count 1>> endobj',
    `3 0 obj <</Filter /${handler} /V 1 /R 2 /Length 40 /P ${permissions} /O ${hex(owner)} /U ${hex(user)}>> endobj`,
    '4 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 400 600]>> endobj',
    `trailer <</Root 1 0 R /Encrypt 3 0 R /ID [${hex(id)} ${hex(id)}] /Size 5>>`,
    '%%EOF',
  ].join('\n'));
}
