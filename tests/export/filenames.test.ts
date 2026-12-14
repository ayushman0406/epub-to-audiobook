import { describe, expect, it } from 'vitest';
import { bookFileName, chapterFileName, safeFileName } from '../../src/lib/export/filenames';

describe('safeFileName', () => {
  it.each([
    ['<a>:"b"/\\|?*c', 'abc'], ['One\u0000Two\u007f', 'OneTwo'], ['This : That', 'This That'], ['  Kim ', 'Kim'],
    ['...And Ladies of the Club', 'And Ladies of the Club'], ['Vol. 2.', 'Vol. 2'], ['Café — “東京” 🦊', 'Café — “東京” 🦊'], ['?', ''],
  ])('makes %j %j', (text, expected) => expect(safeFileName(text)).toBe(expected));

  it('cuts between letters, and leaves no space at the end', () => {
    expect(safeFileName('x'.repeat(300))).toBe('x'.repeat(100));
    expect(safeFileName('🦊🦊🦊', 2)).toBe('🦊🦊');
    expect(safeFileName('one two', 4)).toBe('one');
  });
});

describe('bookFileName', () => {
  it.each([
    ['Dune: Messiah', 'Frank Herbert', 'm4b', 'Dune Messiah - Frank Herbert.m4b'],
    ['A/B?', '', 'mp3zip', 'AB (MP3).zip'],
    ['Emma', 'Jane Austen', 'mp3zip', 'Emma - Jane Austen (MP3).zip'],
    ['Why?', 'Martin Luther King Jr.', 'm4b', 'Why - Martin Luther King Jr.m4b'],
    ['', '', 'm4b', 'Audiobook.m4b'],
    ['', 'Ann Lee', 'm4b', 'Audiobook - Ann Lee.m4b'],
  ] as const)('names %j by %j as %s', (title, author, kind, expected) => expect(bookFileName(title, author, kind)).toBe(expected));

  it('holds 100 characters and still says who wrote it', () => {
    expect(bookFileName('x'.repeat(300), '', 'm4b')).toBe(`${'x'.repeat(100)}.m4b`);
    expect(bookFileName('x'.repeat(300), 'Ann Lee', 'mp3zip')).toBe(`${'x'.repeat(90)} - Ann Lee (MP3).zip`);
    expect(bookFileName('x'.repeat(300), 'y'.repeat(300), 'm4b')).toBe(`${'x'.repeat(47)} - ${'y'.repeat(50)}.m4b`);
  });
});

describe('chapterFileName', () => {
  it.each([
    [3, 12, 'The "End"', '03 - The End.mp3'], [7, 150, 'X', '007 - X.mp3'], [1, 1, 'Only', '01 - Only.mp3'], [10, 99, '???', '10.mp3'],
  ])('names chapter %d of %d, %j', (number, total, title, expected) => expect(chapterFileName(number, total, title)).toBe(expected));
});
