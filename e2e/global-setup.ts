import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { makeEpub } from '../tests/helpers/epub-fixture';
import { makePdf } from '../tests/helpers/pdf-fixture';

/** Where the books the page tests choose are written. Git leaves the folder out. */
export const FIXTURES = new URL('./.fixtures/', import.meta.url);

const paragraphs = (...texts: string[]) => texts.map((text) => `<p>${text}</p>`).join('');

function frenchEpub(): Uint8Array {
  const chapters = [
    ['Le renard', 'Un renard affamé vit des raisins mûrs pendus à une treille.', 'Il sauta tant qu’il put, mais il ne put les atteindre.'],
    ['Le lion', 'Un lion dormait dans sa caverne quand une souris lui passa sur le nez.', 'Le lion la prit dans sa patte et voulut la manger.'],
    ['Le lièvre', 'Un lièvre se moquait de la lenteur de la tortue.', 'La tortue lui proposa une course, et elle la gagna.'],
  ];
  return makeEpub({
    title: 'Trois fables',
    language: 'fr',
    docs: chapters.map(([title, ...texts], i) => ({ href: `ch${i + 1}.xhtml`, body: `<h1>${title}</h1>${paragraphs(...texts)}` })),
    nav: chapters.map(([title], i) => ({ label: title!, href: `ch${i + 1}.xhtml` })),
  });
}

/** A PDF whose first page is a JPEG 2000 picture, which pdf.js decodes with a WebAssembly file of its own. */
async function jpxCoverPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('A Checkered Book');
  const jpx = readFileSync(new URL('./fixtures/checkerboard.jp2', import.meta.url));
  const image = doc.context.register(doc.context.stream(jpx, { Type: 'XObject', Subtype: 'Image', Width: 60, Height: 90, Filter: 'JPXDecode' }));
  const cover = doc.addPage([300, 450]);
  cover.node.set(PDFName.of('Resources'), doc.context.obj({ XObject: { Im: image } }));
  cover.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream('q 300 0 0 450 0 0 cm /Im Do Q')));
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  for (let number = 1; number <= 3; number++) {
    const page = doc.addPage([300, 450]);
    for (let line = 0; line < 20; line++) {
      page.drawText(`This is line ${line + 1} of page ${number}, which says very little.`, { x: 30, y: 400 - 15 * line, size: 10, font });
    }
  }
  return doc.save();
}

export default async function globalSetup() {
  mkdirSync(FIXTURES, { recursive: true });
  const write = (name: string, bytes: Uint8Array) => writeFileSync(new URL(name, FIXTURES), bytes);
  write('drm.epub', makeEpub({
    title: 'A Locked Book',
    docs: [{ href: 'ch1.xhtml', body: '<h1>One</h1><p>Words nobody can read.</p>' }],
    files: { 'META-INF/rights.xml': '<rights/>' },
  }));
  write('scanned.pdf', await makePdf({ pages: Array(4).fill({ image: true }) }));
  write('french.epub', frenchEpub());
  write('jpx-cover.pdf', await jpxCoverPdf());
}
