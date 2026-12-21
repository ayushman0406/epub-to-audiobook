import { describe, expect, it } from 'vitest';
import { cutAtSentence, openingLines, spokenText, tickedOpening } from '../../src/lib/converter/text';

const block = (text: string) => ({ text, pauseAfter: 0.55 });

describe('spokenText', () => {
  it('gives a title without a full stop one, so that the voice pauses after it', () => {
    expect(spokenText([block('The Fox and the Grapes'), block('A famished fox saw some grapes.')]))
      .toBe('The Fox and the Grapes. A famished fox saw some grapes.');
  });

  it('leaves text that already ends a sentence as it is', () => {
    expect(spokenText([block('“Stop!”'), block('Is it you?'), block('Yes…'), block('(He left.)')])).toBe('“Stop!” Is it you? Yes… (He left.)');
  });
});

describe('cutAtSentence', () => {
  it('keeps the whole sentences that fit', () => {
    expect(cutAtSentence('One two. Three four. Five six.', 20)).toBe('One two. Three four.');
  });

  it('keeps a text that fits as it is', () => {
    expect(cutAtSentence('One two. Three.', 100)).toBe('One two. Three.');
  });

  it('leaves no space at the end of a cut', () => {
    expect(cutAtSentence('One two  three four', 9)).toBe('One two');
  });

  it('cuts a first sentence that is too long at a space', () => {
    expect(cutAtSentence('A famished fox saw some clusters of ripe black grapes.', 20)).toBe('A famished fox saw');
  });
});

describe('tickedOpening', () => {
  const chapters = [
    [block('Opening pages'), block('By Aesop.')],
    [block('Left out'), block('Not this.')],
    [block('The Fox'), block('A fox saw grapes. He wanted them badly.')],
  ];

  it('reads on into the next ticked chapter when the first is short, and skips the unticked ones', () => {
    expect(tickedOpening(chapters, [true, false, true], 55)).toBe('Opening pages. By Aesop. The Fox. A fox saw grapes.');
  });

  it('starts at the first chapter when none is ticked', () => {
    expect(tickedOpening(chapters, [false, false, false], 26)).toBe('Opening pages. By Aesop.');
  });
});

describe('openingLines', () => {
  it('shows the first characters as paragraphs, the last cut at a word, with an ellipsis', () => {
    expect(openingLines([block('The Fox and the Grapes'), block('A famished fox saw some clusters of ripe black grapes.'), block('Never shown.')], 40))
      .toEqual(['The Fox and the Grapes', 'A famished fox saw…']);
  });

  it('stops after a paragraph that fills the room exactly', () => {
    expect(openingLines([block('Twelve chars'), block('And more after it.')], 12)).toEqual(['Twelve chars']);
  });

  it('shows short chapters whole', () => {
    expect(openingLines([block('One.'), block('Two.')], 600)).toEqual(['One.', 'Two.']);
  });
});
