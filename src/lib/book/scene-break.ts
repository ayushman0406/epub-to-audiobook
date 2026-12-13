const DINKUS = /^[*•·⁂~#❦\s]+$/u;

/** Whether a line holds nothing but the ornaments that part two scenes, such as "* * *". */
export const isDinkus = (text: string) => DINKUS.test(text) && text.trim() !== '';
