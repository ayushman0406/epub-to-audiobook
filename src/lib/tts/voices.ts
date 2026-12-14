export type VoiceId = 'af_heart' | 'af_bella' | 'af_nicole' | 'bf_emma' | 'am_fenrir' | 'am_michael' | 'am_puck' | 'bm_george' | 'bm_fable';

/** Kokoro's best English voices, the best graded first. */
export const VOICES: readonly { id: VoiceId; name: string; accent: 'American' | 'British'; gender: 'female' | 'male' }[] = [
  { id: 'af_heart', name: 'Heart', accent: 'American', gender: 'female' },
  { id: 'af_bella', name: 'Bella', accent: 'American', gender: 'female' },
  { id: 'af_nicole', name: 'Nicole', accent: 'American', gender: 'female' },
  { id: 'bf_emma', name: 'Emma', accent: 'British', gender: 'female' },
  { id: 'am_fenrir', name: 'Fenrir', accent: 'American', gender: 'male' },
  { id: 'am_michael', name: 'Michael', accent: 'American', gender: 'male' },
  { id: 'am_puck', name: 'Puck', accent: 'American', gender: 'male' },
  { id: 'bm_george', name: 'George', accent: 'British', gender: 'male' },
  { id: 'bm_fable', name: 'Fable', accent: 'British', gender: 'male' },
];

export const SPEEDS = [0.8, 0.9, 1.0, 1.1, 1.25] as const;
export const DEFAULT_SPEED = 0.9;
export const DEFAULT_VOICE: VoiceId = 'af_heart';
