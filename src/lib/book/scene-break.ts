const ORNAMENT = '[*•·⁂~#❦❧☙❖◆◇✦★☆∗]';
const RULE = '[—–_=-]';
const ANY = `(?:${ORNAMENT}|${RULE})`;

/** Ornaments, or a rule drawn with three dashes or more. A lone dash can be a whole line of dialogue. */
const DINKUS = new RegExp(`^(?=.*(?:${ORNAMENT}|(?:${RULE}\\s*){3}))(?:${ANY}|\\s)+$`, 'u');
const AT_EDGES = new RegExp(`^(?:${ANY}+\\s+)+|(?:\\s+${ANY}+)+$`, 'gu');

/** Whether a line holds nothing but what parts two scenes, such as "* * *" or a ruled line. */
export const isDinkus = (text: string) => DINKUS.test(text);

/** Takes off what is drawn around a title, as in "——— The Lamp ———". */
export const trimOrnaments = (text: string) => text.replace(AT_EDGES, '');
