const MAX_LENGTH = 100;

/** A name that starts with a full stop is hidden on some systems, and others drop one at the end. */
const trimEnds = (text: string) => text.replace(/^[\s.]+|[\s.]+$/g, '');

/** Takes out what Windows, macOS or Linux won't have in a file name. It can come back empty. */
export function safeFileName(s: string, maxLength = MAX_LENGTH): string {
  const name = trimEnds(s.replace(/[\p{Cc}<>:"/\\|?*]/gu, '').replace(/\s+/g, ' '));
  return trimEnds([...name].slice(0, maxLength).join(''));
}

/** "Title - Author.m4b" or "Title - Author (MP3).zip". A long title gives way to the author. */
export function bookFileName(title: string, author: string, kind: 'm4b' | 'mp3zip'): string {
  const name = safeFileName(author, MAX_LENGTH / 2);
  const by = name && ` - ${name}`;
  return `${safeFileName(title, MAX_LENGTH - by.length) || 'Audiobook'}${by}${kind === 'm4b' ? '.m4b' : ' (MP3).zip'}`;
}

/** "03 - Title.mp3", with as many digits as the last chapter needs, so that the files sort in order. */
export function chapterFileName(n: number, total: number, title: string): string {
  const number = String(n).padStart(Math.max(2, String(total).length), '0');
  return `${[number, safeFileName(title)].filter(Boolean).join(' - ')}.mp3`;
}
