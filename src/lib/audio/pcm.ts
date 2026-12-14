/** Samples a second, in the voice's sound and in both file formats. */
export const SAMPLE_RATE = 24_000;

/** Cuts the quiet off both ends of a sound, up to a margin in seconds. */
export function trim(pcm: Float32Array, floor = 0.004, margin = 0.06): Float32Array {
  const isLoud = (sample: number) => Math.abs(sample) > floor;
  const first = pcm.findIndex(isLoud);
  if (first < 0) return pcm.subarray(0, 0);
  const kept = Math.round(margin * SAMPLE_RATE);
  return pcm.subarray(Math.max(0, first - kept), pcm.findLastIndex(isLoud) + 1 + kept);
}

export const silence = (seconds: number) => new Float32Array(Math.round(seconds * SAMPLE_RATE));

export function concat(sounds: Float32Array[]): Float32Array {
  const joined = new Float32Array(sounds.reduce((length, sound) => length + sound.length, 0));
  let at = 0;
  for (const sound of sounds) {
    joined.set(sound, at);
    at += sound.length;
  }
  return joined;
}
