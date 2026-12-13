import { describe, expect, it } from 'vitest';
import { buildLines } from '../../src/lib/pdf/lines';
import type { TextRun } from '../../src/lib/pdf/types';

/** A run of 10-unit text on the baseline 500, half as wide per letter as it is tall. */
const run = (text: string, x: number, opts: Partial<TextRun> = {}): TextRun => {
  const size = opts.size ?? 10;
  return { text, x, y: 500, width: text.length * size * 0.5, size, bold: false, ...opts };
};

const texts = (runs: TextRun[]) => buildLines(runs, 1).map((line) => line.text);

describe('buildLines', () => {
  it('joins runs that touch', () => {
    expect(texts([run('Hel', 50), run('lo', 65.5)])).toEqual(['Hello']);
  });

  it('puts a space where the gap calls for one', () => {
    expect(texts([run('Hello', 50), run('world', 78)])).toEqual(['Hello world']);
  });

  it('adds no second space where a run already has one', () => {
    expect(texts([run('Hello ', 50, { width: 25 }), run('world', 78)])).toEqual(['Hello world']);
    expect(texts([run('Hello', 50), run(' world', 78)])).toEqual(['Hello world']);
  });

  it('orders runs left to right, whatever order they come in', () => {
    expect(texts([run('three', 110), run('two', 85), run('one', 60)])).toEqual(['one two three']);
  });

  it('reads lines from the top of the page down', () => {
    expect(texts([run('third', 50, { y: 476 }), run('first', 50), run('second', 50, { y: 488 })]))
      .toEqual(['first', 'second', 'third']);
  });

  it('says where a line is', () => {
    const [line] = buildLines([run('world', 78), run('Hello', 50)], 7);
    expect(line).toMatchObject({ x: 50, y: 500, width: 53, size: 10, page: 7, column: 0, markers: [] });
  });

  it('counts the pieces that wide gaps part, and measures the widest', () => {
    const [line] = buildLines([run('A', 50), run('B', 85), run('C', 140), run('D', 150)], 1);
    expect(line).toMatchObject({ text: 'A B C D', cells: 3, maxGap: 50 });
  });

  it('reads blank runs as spaces, not as ink', () => {
    // pdf.js fills every wide gap with a blank run.
    const [line] = buildLines([run('A', 50), run(' ', 55, { width: 80 }), run('B', 135), run(' ', 140, { width: 40 })], 1);
    expect(line).toMatchObject({ text: 'A B', cells: 2, maxGap: 80, width: 90 });
    expect(texts([run('tight', 50), run(' ', 75, { width: 1 }), run('words', 76)])).toEqual(['tight words']);
    expect(buildLines([run(' ', 50)], 1)).toEqual([]);
  });

  it('takes the size most of the text is set in', () => {
    const [line] = buildLines([run('A', 50, { size: 14 }), run('longer stretch of text', 58)], 1);
    expect(line!.size).toBe(10);
  });

  it('is bold only when all of it is', () => {
    const bold = { bold: true };
    expect(buildLines([run('All', 50, bold), run('bold', 70, bold)], 1)[0]!.bold).toBe(true);
    expect(buildLines([run('One', 50, bold), run('word', 70)], 1)[0]!.bold).toBe(false);
  });

  it('keeps a line apart from a much larger one just above it', () => {
    expect(texts([run('A Large Title', 50, { size: 24 }), run('A smaller line under it', 60, { y: 489 })]))
      .toEqual(['A Large Title', 'A smaller line under it']);
  });

  it('reads text that was drawn twice to look bold only once', () => {
    expect(texts([run('Chapter One', 50), run('Chapter One', 50.4)])).toEqual(['Chapter One']);
  });
});

describe('note markers', () => {
  it('takes a raised number out of the text', () => {
    const [line] = buildLines([run('He left.', 50), run('12', 90, { size: 7, y: 503 })], 1);
    expect(line).toMatchObject({ text: 'He left.', markers: ['12'] });
  });

  it('closes the gap the marker leaves', () => {
    const [line] = buildLines([run('word', 50), run('3', 70, { size: 7, y: 503 }), run(', then more', 73.5)], 1);
    expect(line).toMatchObject({ text: 'word, then more', markers: ['3'], cells: 1 });
  });

  it('knows the signs notes use', () => {
    for (const sign of ['*', '†', '‡', '§', '¶', '1,2']) {
      const [line] = buildLines([run('word', 50), run(sign, 70, { size: 7, y: 503 })], 1);
      expect(line).toMatchObject({ text: 'word', markers: [sign] });
    }
  });

  it('keeps raised letters and lowered digits', () => {
    expect(texts([run('19', 50), run('th', 60, { size: 7, y: 503 }), run('century', 70)])).toEqual(['19th century']);
    expect(texts([run('H', 50), run('2', 55, { size: 7, y: 498 }), run('O', 58.5)])).toEqual(['H2O']);
  });

  it('gives a marker to the line it is raised from, not the line above', () => {
    // Tight leading: the marker is within reach of both lines.
    const lines = buildLines([run('first', 50), run('second', 50, { y: 491 }), run('4', 80, { size: 6, y: 495 })], 1);
    expect(lines.map((line) => [line.text, line.markers])).toEqual([['first', []], ['second', ['4']]]);
  });
});

describe('opening letters', () => {
  it('joins a drop cap to the first line beside it', () => {
    const lines = buildLines([
      run('T', 50, { size: 36, y: 476, width: 22 }),
      run('he clocks were striking', 73),
      run('thirteen. Winston Smith,', 73, { y: 488 }),
      run('his chin nuzzled', 73, { y: 476 }),
      run('into his breast', 50, { y: 464 }),
    ], 1);
    expect(lines.map((line) => line.text)).toEqual([
      'The clocks were striking', 'thirteen. Winston Smith,', 'his chin nuzzled', 'into his breast',
    ]);
    // The lines beside the letter are no more indented than the rest.
    expect(lines.map((line) => line.x)).toEqual([50, 50, 50, 50]);
    expect(lines[0]!.size).toBe(10);
  });

  it('keeps a space after a drop cap that is a word of its own', () => {
    expect(texts([
      run('A', 50, { size: 24, y: 488, width: 17 }),
      run('man walked in', 70.5),
      run('from the rain', 68, { y: 488 }),
    ])).toEqual(['A man walked in', 'from the rain']);
  });

  it('counts a line that the foot of the letter pushes in', () => {
    const lines = buildLines([
      run('I', 50, { size: 42, y: 479, width: 16 }),
      run('t was the custom', 68),
      run('to leave the lamp', 68, { y: 487 }),
      run('burning in the hall', 68, { y: 473 }),
      run('until morning', 50, { y: 459 }),
    ], 1);
    expect(lines.map((line) => [line.text, line.x])).toEqual([
      ['It was the custom', 50], ['to leave the lamp', 50], ['burning in the hall', 50], ['until morning', 50],
    ]);
  });

  it('leaves the line under the letter alone', () => {
    const lines = buildLines([
      run('T', 50, { size: 24, y: 488, width: 15 }),
      run('he clocks', 66), run('were striking', 66, { y: 488 }),
      run('He', 50, { y: 479 }), run('said', 63, { y: 479 }), run('nothing', 86, { y: 479 }),
    ], 1);
    expect(lines.map((line) => line.text)).toEqual(['The clocks', 'were striking', 'He said nothing']);
  });

  it('joins a large first letter on the same baseline', () => {
    expect(texts([run('T', 50, { size: 24, width: 15 }), run('he clocks', 65.5)])).toEqual(['The clocks']);
    expect(texts([run('A', 50, { size: 24, width: 17 }), run('man', 69.5)])).toEqual(['A man']);
  });
});

describe('letter-spaced text', () => {
  it('closes up letters set wide apart', () => {
    // What pdf.js gives for tracked headings: a space after every letter, and a blank run between words.
    expect(texts([run('C H A P T E R', 50), run(' ', 115, { width: 8 }), run('O N E', 123)])).toEqual(['CHAPTER ONE']);
  });

  it('finds the number in a spaced chapter heading with no wider gap before it', () => {
    expect(texts([run('C H A P T E R O N E', 50)])).toEqual(['CHAPTER ONE']);
    expect(texts([run('P A R T 2', 50)])).toEqual(['PART 2']);
  });

  it('leaves short rows of letters and numbers alone', () => {
    expect(texts([run('a b c', 50)])).toEqual(['a b c']);
    expect(texts([run('1 2 3 4 5', 50)])).toEqual(['1 2 3 4 5']);
    expect(texts([run('P A R T I N G', 50)])).toEqual(['PARTING']);
  });
});
