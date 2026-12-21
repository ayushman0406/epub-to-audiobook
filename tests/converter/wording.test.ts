import { describe, expect, it } from 'vitest';
import { about, DROP_LABELS, formatBytes, isLongBook, isOtherLanguage, makingStatus, onThisComputer, settingsLine } from '../../src/lib/converter/wording';

describe('formatBytes', () => {
  it('gives megabytes, or gigabytes past a thousand', () => {
    expect([500_000, 1_400_000, 220_000_000, 999_400_000, 999_700_000, 1_250_000_000].map(formatBytes))
      .toEqual(['under 1 MB', '1 MB', '220 MB', '999 MB', '1.0 GB', '1.3 GB']);
  });
});

describe('makingStatus', () => {
  it('names the part being made, and the time left once it is known', () => {
    expect(makingStatus(3, 57, 4_200)).toBe('Part 4 of 57 · about 1 h 10 min left');
    expect(makingStatus(0, 57)).toBe('Part 1 of 57');
    expect(makingStatus(57, 57, 0)).toBe('Part 57 of 57 · under a minute left');
  });
});

describe('about', () => {
  it('rounds to minutes, and says so below one', () => {
    expect([30, 59, 60, 4_200].map(about)).toEqual(['under a minute', 'under a minute', 'about 1 min', 'about 1 h 10 min']);
  });
});

describe('onThisComputer', () => {
  it('says how long making the book will take here', () => {
    expect(onThisComputer(6_900)).toBe('About 1 h 55 min on this computer.');
    expect(onThisComputer(20)).toBe('Under a minute on this computer.');
  });
});

describe('settingsLine', () => {
  it('names the voice, speed and format', () => {
    expect(settingsLine({ voice: 'af_heart', speed: 0.9, format: 'm4b' })).toBe('Heart voice, speed 0.9, M4B.');
    expect(settingsLine({ voice: 'bm_fable', speed: 1, format: 'mp3' })).toBe('Fable voice, speed 1.0, MP3s in a ZIP.');
    expect(settingsLine({ voice: 'am_puck', speed: 1.1, format: 'm4b' })).toBe('Puck voice, speed 1.1, M4B.');
    expect(settingsLine({ voice: 'am_puck', speed: 1.25, format: 'm4b' })).toBe('Puck voice, speed 1.25, M4B.');
  });
});

describe('DROP_LABELS', () => {
  it('names each kind of line the PDF reader leaves out', () => {
    expect(DROP_LABELS).toEqual({
      header: 'running header', footer: 'running footer', 'page-number': 'page number', footnote: 'footnote',
      'note-marker': 'note marker', caption: 'caption', table: 'table', equation: 'equation',
    });
  });
});

describe('isOtherLanguage', () => {
  it('is true for a language that is set and is not English', () => {
    expect(['fr', 'fr-CA', 'de'].map(isOtherLanguage)).toEqual([true, true, true]);
    expect(['en', 'en-GB', 'EN-us', 'eng', '', '  '].map(isOtherLanguage)).toEqual([false, false, false, false, false, false]);
  });
});

describe('isLongBook', () => {
  it('is true past 1,500 pages or 40 hours of audio', () => {
    expect(isLongBook(1_501, 0)).toBe(true);
    expect(isLongBook(1_500, 40 * 3_600)).toBe(false);
    expect(isLongBook(10, 40 * 3_600 + 1)).toBe(true);
  });
});
