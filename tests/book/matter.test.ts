import { describe, expect, test } from 'vitest';
import { isMatter } from '../../src/lib/book/matter';

describe('isMatter', () => {
  test.each([
    'Copyright', 'Table of Contents', 'Acknowledgements', 'Acknowledgments', 'Also by Jane Doe', 'About the Author', '“Contents”', 'The Dedication',
    'Front Cover', 'List of Figures', 'References', '7. REFERENCES', '8 Acknowledgements', 'Bibliography', 'Works Cited', 'Colophon', 'General Index', 'Index of First Lines',
    'License', 'Licence', 'THE FULL PROJECT GUTENBERG™ LICENSE',
  ])(
    '%s is front or back matter', (title) => {
      expect(isMatter(title)).toBe(true);
    });

  test.each(['Chapter 1', 'The Cover Story', 'Notes from Underground', 'Index Cards', '1984', 'List of Demands', 'Chapter 3 Notes', 'Licence to Kill'])('%s is not', (title) => {
    expect(isMatter(title)).toBe(false);
  });

  test('an epub:type marks matter whatever the title', () => {
    expect(isMatter('For Mum', ['dedication'])).toBe(true);
    expect(isMatter('Further Reading', ['bibliography'])).toBe(true);
    expect(isMatter('Chapter 1', ['bodymatter', 'chapter'])).toBe(false);
  });
});
