import type { DropReason } from '../book/types';
import { formatDuration, LONG_BOOK } from '../plan/estimate';
import type { JobSettings } from '../plan/job';
import type { PlayerState } from '../player/part-player';
import { VOICES } from '../tts/voices';

export const LANGUAGE_WARNING = "This book says it's in another language. The voice only speaks English, so it may sound wrong.";
export const LONG_BOOK_WARNING = 'This is a very long book. It will take a long time and a lot of space.';
export const SLOW_WARNING = "That's a long time. Chrome or Edge on a computer with a graphics chip is much faster.";

/** How "What will be read" labels a line the PDF reader leaves out. */
export const DROP_LABELS: Record<DropReason, string> = {
  header: 'running header',
  footer: 'running footer',
  'page-number': 'page number',
  footnote: 'footnote',
  'note-marker': 'note marker',
  caption: 'caption',
  table: 'table',
  equation: 'equation',
};

export const FORMAT_NAMES = { m4b: 'M4B', mp3: 'MP3s in a ZIP' } as const;

/** "220 MB", or "1.3 GB" past a thousand megabytes. */
export function formatBytes(bytes: number): string {
  const megabytes = bytes / 1e6;
  if (megabytes < 1) return 'under 1 MB';
  return megabytes < 999.5 ? `${Math.round(megabytes)} MB` : `${(megabytes / 1000).toFixed(1)} GB`;
}

/** "about 1 h 10 min", or "under a minute". */
export const about = (seconds: number) => (seconds < 60 ? 'under a minute' : `about ${formatDuration(seconds)}`);

/** "12 min", "1 h 10 min" or "< 1 min", to stand beside a chapter. */
export const shortLength = (seconds: number) => (seconds < 60 ? '< 1 min' : formatDuration(seconds));

/** "About 1 h 55 min on this computer." */
export function onThisComputer(seconds: number): string {
  const time = about(seconds);
  return `${time[0]!.toUpperCase()}${time.slice(1)} on this computer.`;
}

/** "Part 4 of 57 · about 1 h 10 min left": the part being made, after `done` of them. */
export function makingStatus(done: number, total: number, secondsLeft?: number): string {
  const part = `Part ${Math.min(done + 1, total)} of ${total}`;
  return secondsLeft === undefined ? part : `${part} · ${about(secondsLeft)} left`;
}

/** The line under the chapter in Listen now, with `made` parts in a row from the first. "Part 3. Parts 1 to 4 are ready." */
export function listeningStatus(state: PlayerState, part: number, made: number, total: number): string {
  if (made === 0) return 'You can listen once the first part is made.';
  if (state === 'waiting') return `Waiting for part ${part + 1} to be made.`;
  if (made === 1 && total > 1) return 'Part 1 is ready.';
  const ready = made === total ? 'All parts are ready.' : `Parts 1 to ${made} are ready.`;
  return state === 'idle' ? ready : `Part ${part + 1}. ${ready}`;
}

/** A speed as the Speed menu shows it: "0.9", "1.0", "1.25". */
export const speedName = (speed: number) => (Number.isInteger(speed) ? speed.toFixed(1) : String(speed));

/** "Heart voice, speed 0.9, M4B." */
export function settingsLine({ voice, speed, format }: JobSettings): string {
  const name = VOICES.find(({ id }) => id === voice)?.name ?? voice;
  return `${name} voice, speed ${speedName(speed)}, ${FORMAT_NAMES[format]}.`;
}

/** A language the book gives that isn't English. Kokoro's voices here speak English only. */
export const isOtherLanguage = (language: string) => language.trim() !== '' && !language.trim().toLowerCase().startsWith('en');

export const isLongBook = (pages: number, audioSeconds: number) => pages > LONG_BOOK.pages || audioSeconds > LONG_BOOK.audioHours * 3_600;
