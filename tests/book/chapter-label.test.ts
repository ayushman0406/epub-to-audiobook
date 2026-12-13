import { describe, expect, it } from 'vitest';
import { isChapterLabel } from '../../src/lib/book/chapter-label';

describe('isChapterLabel', () => {
  it('knows a heading that only numbers its chapter', () => {
    for (const text of [
      'Chapter 1', 'CHAPTER ONE', 'Chapter XIV', 'PART TWO', 'Book iv', 'Chapter Twenty-One', 'chapter twenty one', 'Chapter 7.',
      'Act III', '12', 'IV', 'Nine', ' Chapter 3 ',
    ]) expect(isChapterLabel(text), text).toBe(true);
  });

  it('leaves real titles alone', () => {
    for (const text of [
      'The Beginning', 'Chapter 1: The Beginning', 'Part of the Family', 'Civil', 'Mild', 'One Summer', 'Chapter', '', 'Book Club', 'Ivy',
    ]) expect(isChapterLabel(text), text).toBe(false);
  });
});
