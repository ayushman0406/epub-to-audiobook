/**
 * Some publishers' fonts call their hyphen U+00AD, a soft hyphen. pdf.js leaves that character out of a page's text,
 * which would turn "won-" and "derful" into two words. Its operator list, slower to build, still has it.
 */
const SOFT_HYPHEN = '\u00ad';

/** How many letters before a hyphen are enough to find its place. */
const CONTEXT = 16;

const lettersOf = (text: string) => text.normalize('NFKC').replace(/\s+/g, '');

/** For each soft hyphen the page draws, the letters drawn just before it. */
export function beforeSoftHyphens(ops: { fnArray: number[]; argsArray: unknown[] }, showText: number): string[] {
  const found: string[] = [];
  let drawn = '';
  ops.fnArray.forEach((fn, i) => {
    if (fn !== showText) return;
    const [glyphs] = ops.argsArray[i] as [({ unicode?: string } | number | null)[]];
    for (const glyph of glyphs) {
      if (typeof glyph !== 'object' || !glyph?.unicode) continue;
      if (glyph.unicode === SOFT_HYPHEN) found.push(drawn);
      else drawn = (drawn + lettersOf(glyph.unicode)).slice(-CONTEXT);
    }
  });
  return found;
}

/** Puts a hyphen back in each place `beforeSoftHyphens` found. The texts are the page's, in drawing order. */
export function restoreHyphens(texts: string[], found: string[]): string[] {
  let page = '';
  /** Where each letter of `page` ends: which text, and how far into it. */
  const ends: { text: number; at: number }[] = [];
  texts.forEach((value, text) => {
    let at = 0;
    for (const character of value) {
      at += character.length;
      for (const letter of lettersOf(character)) {
        page += letter;
        ends.push({ text, at });
      }
    }
  });

  const restored = [...texts];
  const places: { text: number; at: number }[] = [];
  let from = 0;
  for (const before of found) {
    const start = before === '' ? -1 : page.indexOf(before, from);
    if (start < 0) continue;
    places.push(ends[start + before.length - 1]!);
    from = start + 1;
  }
  // Last first, so that an insertion doesn't move the places still to come.
  for (const { text, at } of places.reverse()) {
    restored[text] = `${restored[text]!.slice(0, at)}-${restored[text]!.slice(at)}`;
  }
  return restored;
}
