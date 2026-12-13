import { describe, expect, it } from 'vitest';
import { isDinkus, trimOrnaments } from '../../src/lib/book/scene-break';

describe('isDinkus', () => {
  it.each(['* * *', '***', '•', '⁂', '~', '# # #', '❦', '❧', '◆ ◆ ◆', '✦', '· · ·', '————', '-----', '_______', '= = = =', '— • —'])('knows %s', (text) => {
    expect(isDinkus(text)).toBe(true);
  });

  it.each(['', '   ', '—', '--', '…', '* See page 4', '# 12', 'a — b'])('leaves %j', (text) => {
    expect(isDinkus(text)).toBe(false);
  });
});

describe('trimOrnaments', () => {
  it.each([['———— The Lamp ————', 'The Lamp'], ['• “The Fire!”', '“The Fire!”'], ['* * Rain * *', 'Rain'], ['Chapter 1 —', 'Chapter 1']])(
    'cleans %s', (text, cleaned) => expect(trimOrnaments(text)).toBe(cleaned));

  it.each(['Programming in C#', '#MeToo', '—and then', 'One – Two', '-5 degrees'])('leaves %s', (text) => {
    expect(trimOrnaments(text)).toBe(text);
  });
});
