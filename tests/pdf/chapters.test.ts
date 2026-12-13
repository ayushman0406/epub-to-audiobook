import { describe, expect, it } from 'vitest';
import type { Chapter } from '../../src/lib/book/types';
import { chaptersFor } from '../../src/lib/pdf/chapters';
import type { PdfBlock } from '../../src/lib/pdf/paragraphs';
import type { OutlineEntry } from '../../src/lib/pdf/types';

const h = (text: string, page: number, size = 18): PdfBlock => ({ kind: 'heading', text, page, size });
/** A paragraph of `words` words. */
const p = (page: number, words = 40, word = 'lamp'): PdfBlock => ({ kind: 'paragraph', text: Array(words).fill(word).join(' '), page });
const entry = (title: string, page?: number, depth = 0): OutlineEntry => ({ title, depth, ...(page !== undefined && { page }) });

const titles = (chapters: Chapter[]) => chapters.map((c) => c.title);
const ticked = (chapters: Chapter[]) => chapters.filter((c) => !c.matter).map((c) => c.title);
/** What each chapter says: its headings, and the first word of its paragraphs. */
const inside = (chapters: Chapter[]) =>
  chapters.map((c) => c.blocks.map((b) => (b.kind === 'sceneBreak' ? '*' : b.kind === 'heading' ? b.text : b.text.split(' ')[0])));

describe('chapters from the outline', () => {
  it('starts one on the page of each entry', () => {
    const chapters = chaptersFor([p(1, 40, 'one'), p(2, 40, 'two'), p(3, 40, 'three'), p(4, 40, 'four')], [entry('Part A', 1), entry('Part B', 3)], 4);
    expect(titles(chapters)).toEqual(['Part A', 'Part B']);
    expect(inside(chapters)).toEqual([['one', 'two'], ['three', 'four']]);
  });

  it('gives plain blocks, without the page and size', () => {
    expect(chaptersFor([h('A', 1), p(1, 1), { kind: 'sceneBreak', page: 1 }, h('B', 2), p(2, 1)], [entry('A', 1), entry('B', 2)], 2)[0]!.blocks)
      .toEqual([{ kind: 'heading', text: 'A' }, { kind: 'paragraph', text: 'lamp' }, { kind: 'sceneBreak' }]);
  });

  it('starts one at its title when that stands further down the page', () => {
    const blocks = [h('THE LAMP', 1), p(1), p(2, 40, 'tail'), h('2. The Fire', 2), p(2, 40, 'fire')];
    expect(inside(chaptersFor(blocks, [entry('The Lamp', 1), entry('2 The Fire', 2)], 2)))
      .toEqual([['THE LAMP', 'lamp', 'tail'], ['2. The Fire', 'fire']]);
  });

  it('knows a title that the page splits or numbers in another way', () => {
    const blocks = [h('CHAPTER 1', 1), h('The Lamp', 1), p(1), p(2, 40, 'tail'), h('The Fire', 2), p(2, 40, 'fire')];
    expect(inside(chaptersFor(blocks, [entry('Chapter 1: The Lamp', 1), entry('2 The Fire', 2)], 2)))
      .toEqual([['CHAPTER 1', 'The Lamp', 'lamp', 'tail'], ['The Fire', 'fire']]);
  });

  it('finds a title by its number, or by its first words', () => {
    const blocks = [p(1), p(2, 40, 'tail'), h('CHAPTER 2', 2), p(2, 40, 'fire'), p(3, 40, 'tail'), h('Chapter Three: The Rain', 3), p(3, 40, 'rain')];
    expect(inside(chaptersFor(blocks, [entry('One', 1), entry('Chapter 2: The Fire', 2), entry('Chapter Three', 3)], 3)))
      .toEqual([['lamp', 'tail'], ['CHAPTER 2', 'fire', 'tail'], ['Chapter Three: The Rain', 'rain']]);
  });

  it('does not take a heading of a letter or two for the end of a title', () => {
    const blocks = [p(1), h('E', 2, 14), p(2, 40, 'tail'), h('The Fire', 2), p(2, 40, 'fire')];
    expect(inside(chaptersFor(blocks, [entry('One', 1), entry('The Fire', 2)], 2))[1]).toEqual(['The Fire', 'fire']);
  });

  it('keeps a part on its own page apart from the chapter after it', () => {
    const blocks = [h('PART ONE', 1), h('The Lamp', 3), p(3), h('The Fire', 5), p(5)];
    expect(titles(chaptersFor(blocks, [entry('Part One', 1), entry('The Lamp', 3, 1), entry('The Fire', 5, 1)], 6))).toEqual(['Part One', 'The Lamp', 'The Fire']);
  });

  it('takes the chapter number above the title along', () => {
    const blocks = [p(1), p(2, 40, 'tail'), h('CHAPTER 2', 2), h('1. The Fire', 2), p(2, 40, 'fire')];
    expect(inside(chaptersFor(blocks, [entry('One', 1), entry('The Fire', 2)], 2))[1]).toEqual(['CHAPTER 2', '1. The Fire', 'fire']);
  });

  it('prefers a heading to a paragraph that begins with the title', () => {
    const blocks = [h('The Lamp', 1), p(1), { kind: 'paragraph' as const, text: 'The fire was out.', page: 2 }, h('The Fire', 2), p(2, 40, 'fire')];
    expect(inside(chaptersFor(blocks, [entry('The Lamp', 1), entry('The Fire', 2)], 2))[1]).toEqual(['The Fire', 'fire']);
  });

  it('puts what comes before the first entry in a chapter of its own', () => {
    const few = chaptersFor([h('A Novel', 1), p(1, 20), p(3), p(5)], [entry('One', 3), entry('Two', 5)], 6);
    expect(titles(few)).toEqual(['Opening pages', 'One', 'Two']);
    expect(ticked(few)).toEqual(['One', 'Two']);
    expect(ticked(chaptersFor([p(1, 200), p(3, 200), p(5, 200)], [entry('One', 3), entry('Two', 5)], 6))).toEqual(['Opening pages', 'One', 'Two']);
  });

  it('unticks front and back matter', () => {
    const outline = [entry('Copyright', 1), entry('One', 2), entry('Two', 3), entry('Index', 4)];
    expect(ticked(chaptersFor([p(1), p(2), p(3), p(4)], outline, 4))).toEqual(['One', 'Two']);
  });

  it('drops an entry whose pages have nothing left to read', () => {
    // The contents page is all leader dots, so its lines are gone by now.
    const chapters = chaptersFor([p(1, 10), p(3, 40, 'one'), p(4, 40, 'two')], [entry('Title', 1), entry('Contents', 2), entry('One', 3), entry('Two', 4)], 4);
    expect(titles(chapters)).toEqual(['Title', 'One', 'Two']);
    expect(inside(chapters)[1]).toEqual(['one']);
    const ornament: PdfBlock = { kind: 'sceneBreak', page: 2 };
    expect(titles(chaptersFor([p(1), ornament, p(3)], [entry('One', 1), entry('Picture', 2), entry('Three', 3)], 3))).toEqual(['One', 'Three']);
  });

  it('passes over an outline whose entries all lead to one place', () => {
    expect(titles(chaptersFor([p(3), p(25)], [entry('Cover', 1), entry('Contents', 2)], 30))).toEqual(['Pages 1–20', 'Pages 21–30']);
  });

  it('leaves an entry it cannot place to the chapter before', () => {
    const blocks = [p(1), p(2, 40, 'tail'), h('The Fire', 2), p(2, 40, 'fire'), p(3, 40, 'three')];
    expect(titles(chaptersFor(blocks, [entry('One', 1), entry('The Fire', 2), entry('Lost', 2), entry('Three', 3)], 3))).toEqual(['One', 'The Fire', 'Three']);
  });

  it('reads entries in page order and skips those that lead nowhere', () => {
    expect(titles(chaptersFor([p(1), p(2), p(3)], [entry('Three', 3), entry('Nowhere'), entry('One', 1)], 3))).toEqual(['One', 'Three']);
  });

  it('leaves out the deepest levels of a very long outline', () => {
    const blocks = Array.from({ length: 150 }, (_, i) => p(i + 1));
    const outline = Array.from({ length: 150 }, (_, i) => entry(`Section ${i + 1}`, i + 1, i % 10 === 0 ? 0 : i % 2 === 0 ? 1 : 2));
    const chapters = chaptersFor(blocks, outline, 150);
    expect(chapters).toHaveLength(75);
    expect(chaptersFor(blocks, outline.slice(0, 100), 150)).toHaveLength(100);
  });

  it('looks for headings when the outline leaves the book in one piece', () => {
    const book = [p(1, 5), p(2, 30), h('One', 3), p(3, 500), h('Two', 9), p(9, 500)];
    expect(titles(chaptersFor(book, [entry('Cover', 1), entry('Contents', 2)], 12))).toEqual(['Opening pages', 'One', 'Two']);
    expect(titles(chaptersFor(book, [entry('My Novel', 1)], 12))).toEqual(['Opening pages', 'One', 'Two']);
  });

  it('never unticks most of the book', () => {
    expect(ticked(chaptersFor([p(1, 5), p(2, 1000)], [entry('Cover', 1), entry('Contents', 2)], 12))).toEqual(['Contents']);
  });
});

describe('chapters from headings', () => {
  it('starts one at each heading of the largest size found on more than one page', () => {
    const chapters = chaptersFor([
      h('A Novel', 1, 24), p(1, 10), h('One', 2), p(2, 40, 'one'), h('A Letter', 2, 14), p(2, 40, 'letter'), h('Two', 5), p(5, 40, 'two'), h('Notes', 6, 14), p(6, 10),
    ], [], 6);
    expect(titles(chapters)).toEqual(['Opening pages', 'One', 'Two']);
    expect(inside(chapters)[1]).toEqual(['One', 'one', 'A Letter', 'letter']);
  });

  it('passes over larger type that is used only once', () => {
    expect(titles(chaptersFor([h('One', 1), p(1), h('Lamps for Sale', 2, 30), p(2), h('Two', 3), p(3)], [], 3))).toEqual(['One', 'Lamps for Sale', 'Two']);
    expect(titles(chaptersFor([h('One', 1), p(1), h('Two', 3), p(3), h('THE END', 4, 30), p(4)], [], 4))).toEqual(['One', 'Two', 'THE END']);
  });

  it('allows for sizes that differ by a hair', () => {
    expect(titles(chaptersFor([h('One', 1, 18.02), p(1), h('Two', 2, 17.96), p(2)], [], 2))).toEqual(['One', 'Two']);
  });

  it('joins neighbouring headings into one title', () => {
    const book = (first: string) => [h(first, 1), h('The Beginning', 1), p(1), h('CHAPTER 2', 4), h('The End', 4), p(4)];
    expect(titles(chaptersFor(book('CHAPTER 1'), [], 5))).toEqual(['CHAPTER 1: The Beginning', 'CHAPTER 2: The End']);
    expect(titles(chaptersFor(book('Chapter 1.'), [], 5))[0]).toBe('Chapter 1: The Beginning');
  });

  it('keeps neighbours apart that each name something of their own', () => {
    const plates = [h('1', 1), h('2', 2), h('3', 3), p(3), h('4', 4), p(4)];
    expect(titles(chaptersFor(plates, [], 4))).toEqual(['1', '2', '3', '4']);
    expect(titles(chaptersFor([h('The Lamp', 1), h('The Fire', 2), p(2), h('The Rain', 3), p(3)], [], 4))).toEqual(['The Lamp', 'The Fire', 'The Rain']);
    expect(titles(chaptersFor([h('Contents', 1), h('The Fire', 1), p(1), h('The Rain', 3), p(3)], [], 4))).toEqual(['Contents', 'The Fire', 'The Rain']);
  });

  it('trims the rules and bullets drawn around a heading', () => {
    expect(titles(chaptersFor([h('———— The Lamp ————', 1), p(1), h('• “The Fire!”', 3), p(3)], [], 4))).toEqual(['The Lamp', '“The Fire!”']);
  });

  it('keeps titles short', () => {
    const long = 'A Full and True Account of the Lamps in the Old Houses by the Harbour';
    expect(titles(chaptersFor([h(long, 1), h(`${long}, Continued`, 1), p(1), h('Two', 3), p(3)], [], 4))).toEqual([long, 'Two']);
  });

  it('takes in a chapter number set in another size, above or below', () => {
    const above = [h('CHAPTER ONE', 1, 12), h('The Beginning', 1), p(1), { kind: 'paragraph' as const, text: 'Chapter Two', page: 4 }, h('The End', 4), p(4)];
    expect(titles(chaptersFor(above, [], 5))).toEqual(['CHAPTER ONE: The Beginning', 'Chapter Two: The End']);
    expect(inside(chaptersFor(above, [], 5))[0]).toEqual(['CHAPTER ONE', 'The Beginning', 'lamp']);
    const pageNumber = [h('The Beginning', 1), p(1), { kind: 'paragraph' as const, text: '4', page: 4 }, h('The End', 4), p(4)];
    expect(titles(chaptersFor(pageNumber, [], 5))).toEqual(['The Beginning', 'The End']);
    const below = [h('1', 1, 40), h('The Beginning', 1), p(1), h('2', 4, 40), h('The End', 4), p(4)];
    expect(titles(chaptersFor(below, [], 5))).toEqual(['1: The Beginning', '2: The End']);
  });

  it('looks past a title printed on both the half title and the title page', () => {
    const book = [h('A Novel', 1, 24), p(2, 60), h('A Novel', 3, 24), p(3, 20), h('One', 5), p(5, 900), h('Two', 9), p(9, 900), h('Three', 12), p(12, 900)];
    expect(titles(chaptersFor(book, [], 14))).toEqual(['Opening pages', 'One', 'Two', 'Three']);
  });

  it('makes the best of a book that is nearly all one chapter', () => {
    const book = [h('A Novel', 1, 24), p(2, 60), h('A Novel', 3, 24), p(3, 20), h('One', 5), p(5, 50), h('Two', 9), p(9, 2000)];
    expect(titles(chaptersFor(book, [], 14))).toEqual(['Opening pages', 'One', 'Two']);
  });

  it('looks inside the parts of a long book', () => {
    const part = (n: number) => [h(`PART ${n}`, n * 100, 24), ...[1, 2, 3, 4].flatMap((c) => [h(`Chapter ${c}`, n * 100 + c * 20), p(n * 100 + c * 20, 4000)])];
    expect(titles(chaptersFor([...part(1), ...part(2), ...part(3)], [], 400))).toEqual([1, 2, 3].flatMap((n) =>
      [`PART ${n}: Chapter 1`, 'Chapter 2', 'Chapter 3', 'Chapter 4']));
  });

  it('keeps the chapters of a long book whole', () => {
    const chapter = (n: number) => [h(`Chapter ${n}`, n * 20, 24), ...[1, 2, 3].flatMap((s) => [h(`Section ${s}`, n * 20 + s), p(n * 20 + s, 4000)])];
    expect(chaptersFor([1, 2, 3, 4, 5, 6, 7].flatMap(chapter), [], 170)).toHaveLength(7);
  });

  it('takes no chapters from ornaments', () => {
    expect(titles(chaptersFor([h('—', 1, 40), h('One', 1), p(1), h('—', 5, 40), h('Two', 5), p(5)], [], 6))).toEqual(['One', 'Two']);
  });
});

describe('chapters from pages', () => {
  it('makes one of every twenty pages when there is nothing better', () => {
    const blocks = Array.from({ length: 45 }, (_, i) => p(i + 1, 40, `page${i + 1}`));
    const chapters = chaptersFor(blocks, [], 45);
    expect(titles(chapters)).toEqual(['Pages 1–20', 'Pages 21–40', 'Pages 41–45']);
    expect(inside(chapters)[1]![0]).toBe('page21');
    expect(ticked(chapters)).toHaveLength(3);
  });

  it('names a page that is left over', () => {
    expect(titles(chaptersFor([p(1), p(21)], [], 21))).toEqual(['Pages 1–20', 'Page 21']);
    expect(titles(chaptersFor([p(1)], [], 1))).toEqual(['Page 1']);
  });

  it('skips pages with nothing to read', () => {
    expect(titles(chaptersFor([p(5), p(50)], [], 60))).toEqual(['Pages 1–20', 'Pages 41–60']);
  });

  it('gives no chapters when there is no text', () => {
    expect(chaptersFor([], [entry('One', 1)], 3)).toEqual([]);
  });
});
