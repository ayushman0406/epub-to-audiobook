import { concat, silence, trim } from '../audio/pcm';
import type { PartSpec } from '../plan/parts';
import { pauseAfter, splitFiner, splitForModel } from '../speech/split';
import type { VoiceId } from '../tts/voices';
import { TooLongForModel } from './errors';

export interface Voice {
  synthesize(text: string, options: { voice: VoiceId; speed: number }): Promise<Float32Array>;
}

/** Makes the sound of a part. A text with no letter or digit is never sent to the voice, which makes noises of it, but its pause counts. */
export async function renderPart(
  part: PartSpec, voice: Voice, { countTokens, ...options }: { voice: VoiceId; speed: number; countTokens: (text: string) => Promise<number> },
): Promise<{ pcm: Float32Array; chars: number }> {
  const sounds: Float32Array[] = [];
  let gap = 0;
  let chars = 0;

  /** Says the pieces of a text one by one. The last is followed by the pause of the whole. */
  async function sayAll(pieces: string[], pause: number, level: 0 | 1 | 2) {
    for (const [i, piece] of pieces.entries()) await say(piece, i === pieces.length - 1 ? pause : pauseAfter(piece), level);
  }

  async function say(text: string, pause: number, level: 0 | 1 | 2): Promise<void> {
    if (!/[\p{L}\p{N}]/u.test(text)) {
      gap = Math.max(gap, pause);
      return;
    }
    let pcm: Float32Array;
    try {
      pcm = await voice.synthesize(text, options);
    } catch (error) {
      if (!(error instanceof TooLongForModel)) throw error;
      const pieces = splitFiner(text, level);
      if (level === 2 && pieces.length < 2) throw error;
      return sayAll(pieces, pause, level === 0 ? 1 : 2);
    }
    sounds.push(silence(gap), trim(pcm));
    gap = pause;
    chars += text.length;
  }

  for (const block of part.blocks) {
    const chunks = await splitForModel(block.text, countTokens);
    await sayAll(chunks.map((chunk) => chunk.text), block.pauseAfter, 0);
  }
  return { pcm: concat([...sounds, silence(gap)]), chars };
}
