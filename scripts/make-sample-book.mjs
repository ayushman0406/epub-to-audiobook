// Typesets samples/five-fables.txt as public/sample/five-fables.pdf, the book behind "Try a sample". The PDF has what
// real ones have and nobody wants read aloud: a running head, page numbers, a footnote and a word split between lines.
// Run it after a change to the text: node scripts/make-sample-book.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const TEXT = new URL('../samples/five-fables.txt', import.meta.url);
const BOOK = new URL('../public/sample/five-fables.pdf', import.meta.url);

const TITLE = 'Five Fables from Aesop';
const NOTE = { after: 'thought.”', text: '1 The saying “sour grapes” comes from this fable.' };
/** The one word to split, if it comes at the end of a line. */
const SPLIT = { word: 'disappointment', first: 'disappoint' };

const [WIDTH, HEIGHT] = [360, 540];
const MARGIN = 42;
const BODY = 11;
const LEADING = 15;
const INDENT = 16;

const doc = await PDFDocument.create();
const roman = await doc.embedFont(StandardFonts.TimesRoman);
const bold = await doc.embedFont(StandardFonts.TimesRomanBold);

const centre = (page, text, y, size, font = roman) =>
  page.drawText(text, { x: (WIDTH - font.widthOfTextAtSize(text, size)) / 2, y, size, font });

let splits = 0;
/** Fills lines with as many words as fit. The first is pushed in. */
function wrap(text) {
  const fits = (line, i) => roman.widthOfTextAtSize(line, BODY) <= WIDTH - 2 * MARGIN - (i === 0 ? INDENT : 0);
  const lines = [''];
  for (const word of text.split(' ')) {
    const i = lines.length - 1;
    const longer = lines[i] === '' ? word : `${lines[i]} ${word}`;
    const firstHalf = `${lines[i]} ${SPLIT.first}-`;
    if (fits(longer, i)) {
      lines[i] = longer;
    } else if (word === SPLIT.word && fits(firstHalf, i)) {
      lines[i] = firstHalf;
      lines.push(word.slice(SPLIT.first.length));
      splits += 1;
    } else {
      lines.push(word);
    }
  }
  return lines;
}

const titlePage = doc.addPage([WIDTH, HEIGHT]);
centre(titlePage, TITLE, 340, 22, bold);
centre(titlePage, 'Translated by George Fyler Townsend', 306, 12);

let notes = 0;
for (const fable of readFileSync(TEXT, 'utf8').trim().split('\n\n\n')) {
  const [title, ...paragraphs] = fable.split('\n\n').map((part) => part.replace(/\n/g, ' '));
  const page = doc.addPage([WIDTH, HEIGHT]);
  centre(page, TITLE.toUpperCase(), 500, 8.5);
  centre(page, String(doc.getPageCount()), 30, 9);
  centre(page, title, 446, 15, bold);

  let y = 410;
  for (const paragraph of paragraphs) {
    for (const [i, text] of wrap(paragraph).entries()) {
      const x = MARGIN + (i === 0 ? INDENT : 0);
      page.drawText(text, { x, y, size: BODY, font: roman });
      if (text.endsWith(NOTE.after)) {
        page.drawText('1', { x: x + roman.widthOfTextAtSize(text, BODY) + 0.6, y: y + 4, size: 6.5, font: roman });
        page.drawLine({ start: { x: MARGIN, y: 76 }, end: { x: MARGIN + 60, y: 76 }, thickness: 0.5 });
        page.drawText(NOTE.text, { x: MARGIN, y: 64, size: 8, font: roman });
        notes += 1;
      }
      y -= LEADING;
    }
  }
}
if (splits !== 1 || notes !== 1) throw new Error(`Expected one split word and one footnote, found ${splits} and ${notes}. Pick others.`);

doc.setTitle(TITLE);
doc.setAuthor('Aesop');
doc.setLanguage('en');
// A fixed date, so that the same text gives the same file.
doc.setCreationDate(new Date('2026-12-13T00:00:00Z'));
doc.setModificationDate(new Date('2026-12-13T00:00:00Z'));
mkdirSync(new URL('.', BOOK), { recursive: true });
writeFileSync(BOOK, await doc.save());
