import { describe, expect, it } from 'vitest';
import { toBlocks } from '../../src/lib/pdf/paragraphs';
import type { Line } from '../../src/lib/pdf/types';
import { line, stack } from '../helpers/pdf-lines';

const STATS = { bodySize: 11, lineGap: 14 };

const INDENT = { x: 66, width: 284 };
const SHORT = { width: 120 };
const says = (pages: Line[][]) => toBlocks(pages, STATS).map((b) => (b.kind === 'sceneBreak' ? '* * *' : b.text));
const kinds = (pages: Line[][]) => toBlocks(pages, STATS).map((b) => b.kind);

describe('split words', () => {
  it('joins a word hyphenated across a line break', () => {
    expect(says([stack(['It was a won-', 'derful day for a walk'])])).toEqual(['It was a wonderful day for a walk']);
    expect(says([stack(['It was a won\u00ad', 'derful day'])])).toEqual(['It was a wonderful day']);
    expect(says([stack(['It was a won\u2010', 'derful day'])])).toEqual(['It was a wonderful day']);
  });

  it('keeps the hyphen before a capital or a number', () => {
    expect(says([stack(['They met Jean-', 'Paul at the station'])])).toEqual(['They met Jean-Paul at the station']);
    expect(says([stack(['the war of 1914-', '18 was over'])])).toEqual(['the war of 1914-18 was over']);
  });

  it('keeps a hyphen used as a dash', () => {
    expect(says([stack(['He stopped -', 'and then went on'])])).toEqual(['He stopped - and then went on']);
    expect(says([stack(['He stopped--', 'and then went on'])])).toEqual(['He stopped-- and then went on']);
  });
});

describe('paragraphs', () => {
  it('joins the lines of one paragraph with spaces', () => {
    const [block] = toBlocks([stack(['It was a bright cold day in April,', 'and the clocks were striking', ['thirteen.', SHORT]])], STATS);
    expect(block).toEqual({ kind: 'paragraph', text: 'It was a bright cold day in April, and the clocks were striking thirteen.', page: 1 });
  });

  it('starts one at an indented line', () => {
    expect(says([stack(['First paragraph, which fills its last line.', ['Second paragraph starts', INDENT], 'and runs on.', ['Third.', INDENT]])]))
      .toEqual(['First paragraph, which fills its last line.', 'Second paragraph starts and runs on.', 'Third.']);
  });

  it('starts one after a wider gap', () => {
    expect(says([stack(['First paragraph, set flush,', 'with two lines.', ['Second after a space.', { gap: 14 * 1.6 }], 'Same paragraph.'])]))
      .toEqual(['First paragraph, set flush, with two lines.', 'Second after a space. Same paragraph.']);
  });

  it('starts one after a short line that ends a sentence', () => {
    expect(says([stack(['A paragraph whose last line', ['stops short.', SHORT], 'The next one is set flush', 'with no gap.'])]))
      .toEqual(['A paragraph whose last line stops short.', 'The next one is set flush with no gap.']);
  });

  it('reads a run of indented speeches as paragraphs of their own', () => {
    expect(says([stack([
      'They looked at one another across the table.', ['“Well?”', { ...INDENT, width: 40 }], ['“Well what?”', { ...INDENT, width: 60 }],
      ['“Do you not think that we ought to go home now?”', INDENT], ['“No.”', { ...INDENT, width: 30 }], 'Nobody moved for some time after that,', 'not even the cat.',
    ])])).toEqual([
      'They looked at one another across the table.', '“Well?”', '“Well what?”', '“Do you not think that we ought to go home now?”',
      '“No.”', 'Nobody moved for some time after that, not even the cat.',
    ]);
  });

  it('keeps an indented quotation together', () => {
    expect(says([stack([
      'He read the letter out to them slowly:', ['I have been in the north since', INDENT], ['Michaelmas, and the roads are', INDENT],
      ['closed with snow.', { ...INDENT, width: 90 }], 'Nobody spoke when he had finished,', 'for a while.',
    ])])).toEqual([
      'He read the letter out to them slowly:', 'I have been in the north since Michaelmas, and the roads are closed with snow.',
      'Nobody spoke when he had finished, for a while.',
    ]);
  });

  it('keeps the short lines of an indented verse together', () => {
    expect(says([stack([
      'He sang it softly to himself as he went:', ['Over the hills and far away,', { ...INDENT, width: 130 }], ['The wind shall blow my hat away.', { ...INDENT, width: 150 }],
      'Nobody heard him.',
    ])])).toEqual(['He sang it softly to himself as he went:', 'Over the hills and far away, The wind shall blow my hat away.', 'Nobody heard him.']);
  });

  it('starts one at an indented line under a short line', () => {
    expect(says([stack([['My dear Jane,', { width: 70 }], ['We reached the north', INDENT], 'on Tuesday night.'])]))
      .toEqual(['My dear Jane,', 'We reached the north on Tuesday night.']);
  });

  it('keeps an entry with a hanging indent together', () => {
    expect(says([stack([
      'Townsend, G. F., Three Hundred Aesop’s Fables,', ['literally translated from the Greek,', INDENT], ['London, 1867.', { ...INDENT, width: 80 }],
    ])])).toEqual(['Townsend, G. F., Three Hundred Aesop’s Fables, literally translated from the Greek, London, 1867.']);
  });

  it('knows an indent on a page where every line has one', () => {
    const flush = (page: number) => stack(['Nobody moved for some time', 'after that, and nobody thought', 'of going home until the fire', 'had gone down.'], { page });
    const speeches = stack(['“Do you not think we ought to go home?”', '“We ought to have gone home long ago.”'], { page: 3, ...INDENT });
    expect(says([flush(1), flush(2), speeches]).slice(-2)).toEqual(['“Do you not think we ought to go home?”', '“We ought to have gone home long ago.”']);
  });

  it('knows a short line on a page that has nothing longer', () => {
    const full = stack(['Nobody moved for some time', 'after that, and nobody thought', 'of going home until the fire', ['had gone down.', SHORT]]);
    expect(says([full, [], stack([['He went home.', SHORT], ['That was all.', SHORT]], { page: 3 })]).slice(-2)).toEqual(['He went home.', 'That was all.']);
  });

  it('allows for the wider spacing of slightly larger type', () => {
    expect(says([stack([['An introduction set in larger type,', { size: 13 }], ['With more room between the lines.', { size: 13, gap: 20 }]])]))
      .toEqual(['An introduction set in larger type, With more room between the lines.']);
  });

  it('does not take a centred line for an indented one', () => {
    expect(says([stack(['The notice on the door said', ['No Admittance', { x: 160, width: 80 }]])])).toEqual(['The notice on the door said No Admittance']);
  });

  it('starts one at each bullet', () => {
    expect(says([stack(['There were three things on the table:', '• a lamp, which nobody had thought', ['to light;', INDENT], '• a letter; and', '• the cat'])]))
      .toEqual(['There were three things on the table:', '• a lamp, which nobody had thought to light;', '• a letter; and', '• the cat']);
  });

  it('does not take a closing bracket for the end of a sentence', () => {
    expect(says([stack(['• Functions provided by the shell, such as the old system()', ['C library function, and others.', INDENT]])]))
      .toEqual(['• Functions provided by the shell, such as the old system() C library function, and others.']);
    expect(says([stack([['They gave it to a committee (the second)', { width: 220 }], 'Mary had never heard of.'])]))
      .toEqual(['They gave it to a committee (the second) Mary had never heard of.']);
  });

  it('does not break inside a sentence where a line is pushed down', () => {
    // A superscript or a symbol can open up the space above its line.
    expect(says([stack(['The area of the circle is then', ['equal to the square on', { gap: 21 }], 'the side.'])]))
      .toEqual(['The area of the circle is then equal to the square on the side.']);
  });
});

describe('page and column breaks', () => {
  it('carries a sentence on to the next page', () => {
    const [block, ...rest] = toBlocks([
      stack(['It was a bright cold day in April, and the clocks were']), stack(['striking thirteen.'], { page: 2 }),
    ], STATS);
    expect(block).toMatchObject({ text: 'It was a bright cold day in April, and the clocks were striking thirteen.', page: 1 });
    expect(rest).toEqual([]);
  });

  it('joins a word split by the page break', () => {
    expect(says([stack(['The day was won-']), stack(['derful.'], { page: 2 })])).toEqual(['The day was wonderful.']);
  });

  it('carries a sentence on to the next column', () => {
    expect(says([[...stack(['The left column ends in the middle of']), ...stack(['a sentence.'], { column: 1, x: 220 })]]))
      .toEqual(['The left column ends in the middle of a sentence.']);
  });

  it('starts a new paragraph when the page ended a sentence', () => {
    for (const end of ['The end.', 'The end!', 'The end?', 'The end…', 'As follows:', '“The end.”', '(The end.)', '[The end]']) {
      expect(says([stack([end]), stack(['Another page.'], { page: 2 })])).toEqual([end, 'Another page.']);
    }
  });

  it('carries on after a closing quote when the next page starts in lowercase', () => {
    expect(says([stack(['“Where have you been?”']), stack(['he asked.'], { page: 2 })])).toEqual(['“Where have you been?” he asked.']);
  });
});

describe('headings', () => {
  it('reads larger type as a heading and keeps its size', () => {
    expect(toBlocks([[line('Chapter One', { y: 540, size: 18 }), ...stack(['It was a bright cold day in April.'])]], STATS)).toEqual([
      { kind: 'heading', text: 'Chapter One', page: 1, size: 18 },
      { kind: 'paragraph', text: 'It was a bright cold day in April.', page: 1 },
    ]);
  });

  it('reads a bold line on its own as a heading', () => {
    expect(toBlocks([stack(['The paragraph before.', ['A New Beginning', { bold: true, width: 90, gap: 28 }], ['The paragraph after.', { gap: 28 }]])], STATS)[1])
      .toEqual({ kind: 'heading', text: 'A New Beginning', page: 1, size: 11 });
  });

  it('parts a bold heading from text set right under it', () => {
    const blocks = [stack([['1. Introduction', { bold: true, width: 80 }], 'There was a light in the garden,', 'moving slowly.'])];
    expect(says(blocks)).toEqual(['1. Introduction', 'There was a light in the garden, moving slowly.']);
    expect(kinds(blocks)).toEqual(['heading', 'paragraph']);
  });

  it('parts a bold heading at the foot of a page from the text on the next', () => {
    expect(kinds([stack(['The last paragraph.', ['2. Method', { bold: true, width: 60, gap: 24 }]]), stack(['There was a light.'], { page: 2 })]))
      .toEqual(['paragraph', 'heading', 'paragraph']);
  });

  it('reads no heading into bold words inside a paragraph', () => {
    expect(kinds([stack([
      'He had never once, in all the years that they had worked together,', ['said that it was to be kept a secret', { bold: true }],
      'until the war was over, and nobody had thought of asking him why.',
    ])])).toEqual(['paragraph']);
  });

  it('parts a bold heading from a paragraph that ends right above it', () => {
    const blocks = [stack(['There was a light in the garden, moving', 'slowly between the apple trees that night.', ['Next Section', { bold: true, width: 60 }], 'The clock on the stairs struck seven.'])];
    expect(says(blocks)).toEqual([
      'There was a light in the garden, moving slowly between the apple trees that night.', 'Next Section', 'The clock on the stairs struck seven.',
    ]);
  });

  it('parts a bold heading from a short line above it that has no full stop', () => {
    expect(says([stack([['bash, the Bourne-Again Shell', SHORT], ['SYNOPSIS', { bold: true, width: 60 }], 'bash is run with options or a file name.'])]))
      .toEqual(['bash, the Bourne-Again Shell', 'SYNOPSIS', 'bash is run with options or a file name.']);
  });

  it('reads no headings into a book that is bold throughout', () => {
    expect(kinds([stack([['“Well?”', { bold: true, ...INDENT, width: 40 }], ['“Well what?”', { bold: true, ...INDENT, width: 60 }]])]))
      .toEqual(['paragraph', 'paragraph']);
  });

  it('joins the lines of one heading', () => {
    expect(says([stack([['The Strange Case of', { size: 18 }], ['Dr Jekyll and Mr Hyde', { size: 18, gap: 22 }]])]))
      .toEqual(['The Strange Case of Dr Jekyll and Mr Hyde']);
  });

  it('keeps a chapter number apart from the title under it', () => {
    expect(says([stack([['CHAPTER 1', { size: 18 }], ['The Beginning', { size: 18, gap: 22 }]])])).toEqual(['CHAPTER 1', 'The Beginning']);
    expect(says([stack([['An Opening', { size: 18 }], ['A Separate Title', { size: 18, gap: 40 }]])])).toEqual(['An Opening', 'A Separate Title']);
  });

  it('reads a long passage in larger type as a paragraph', () => {
    const passage = stack(Array.from({ length: 6 }, (_, i) => [`Line ${i + 1} of a summary set in larger type`, { size: 14, gap: 18 }]));
    expect(kinds([passage])).toEqual(['paragraph']);
  });
});

describe('scene breaks', () => {
  it('reads a row of stars as a break', () => {
    expect(says([stack(['The end of one scene.', ['* * *', { x: 180, width: 30, gap: 24 }], ['The start of another.', { gap: 24 }]])]))
      .toEqual(['The end of one scene.', '* * *', 'The start of another.']);
  });
});
