import { phonemize } from 'phonemizer';

/** Counts the sounds eSpeak makes of a text, which is about how many tokens the model will see. */
export async function countPhonemeTokens(text: string): Promise<number> {
  return [...(await phonemize(text, 'en-us')).join(' ')].length;
}
