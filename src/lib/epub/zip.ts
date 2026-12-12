import { unzipSync } from 'fflate';
import { BookError } from '../book/errors';

export interface ZipReader {
  names: string[];
  read(path: string): Uint8Array | undefined;
  text(path: string): string | undefined;
}

const decoder = new TextDecoder('utf-8');

/** Lists a zip's entries without inflating them; `read` inflates one entry when asked. */
export function openZip(bytes: Uint8Array): ZipReader {
  const names: string[] = [];
  try {
    unzipSync(bytes, { filter: (file) => { names.push(file.name); return false; } });
  } catch (cause) {
    throw new BookError('unreadable', { cause });
  }

  const exact = new Set(names);
  const byLowerCase = new Map<string, string>();
  for (const name of names) {
    const key = name.toLowerCase();
    if (!byLowerCase.has(key)) byLowerCase.set(key, name);
  }

  const read = (path: string): Uint8Array | undefined => {
    const name = exact.has(path) ? path : byLowerCase.get(path.toLowerCase());
    if (name === undefined) return undefined;
    try {
      return unzipSync(bytes, { filter: (file) => file.name === name })[name];
    } catch (cause) {
      throw new BookError('unreadable', { cause });
    }
  };

  return {
    names,
    read,
    text: (path) => {
      const data = read(path);
      return data === undefined ? undefined : decoder.decode(data);
    },
  };
}
