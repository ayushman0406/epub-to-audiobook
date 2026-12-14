import { joinBytes } from '../bytes';
import { crc32 } from './crc32';

/** A ZIP has the small end of its numbers first. */
const u16 = (...values: number[]) => Uint8Array.from(values.flatMap((value) => [value, value >> 8]));
const u32 = (...values: number[]) => Uint8Array.from(values.flatMap((value) => [value, value >> 8, value >> 16, value >> 24]));

const VERSION = 20;
/** For an unpacker that can't read UTF-8 names. It takes them as they are when the ZIP comes from Unix, and otherwise as MS-DOS text. */
const FROM_UNIX = 3 << 8;
const READABLE_FILE = 0o100644 * 2 ** 16;
const UTF8_NAME = 0x0800;
const NOT_COMPRESSED = 0;
/** The bytes in front of each file, not counting its name. */
const FILE_HEADER = 30;

async function checksum(blob: Blob): Promise<number> {
  const reader = blob.stream().getReader();
  let crc = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) crc = crc32(read.value, crc);
  return crc;
}

/** Packs files in a ZIP without compressing them: sound doesn't get smaller. Their contents are read once, but not kept in memory. */
export async function zipStore(entries: { name: string; blob: Blob }[], date: Date): Promise<Blob> {
  const named = entries.map(({ name, blob }) => ({ name: new TextEncoder().encode(name), blob }));
  const listStart = named.reduce((sum, { name, blob }) => sum + FILE_HEADER + name.length + blob.size, 0);
  if (listStart >= 0xffffffff) throw new Error('This book is too long for one ZIP. Choose M4B instead.');

  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const files: BlobPart[] = [];
  const list: Uint8Array[] = [];
  let at = 0;
  for (const { name, blob } of named) {
    const description = joinBytes([
      u16(VERSION, UTF8_NAME, NOT_COMPRESSED, time, day), u32(await checksum(blob), blob.size, blob.size), u16(name.length, 0),
    ]);
    files.push(joinBytes([u32(0x04034b50), description, name]), blob);
    list.push(u32(0x02014b50), u16(FROM_UNIX | VERSION), description, u16(0, 0, 0), u32(READABLE_FILE, at), name);
    at += FILE_HEADER + name.length + blob.size;
  }
  const listBytes = joinBytes(list);
  const end = joinBytes([u32(0x06054b50), u16(0, 0, entries.length, entries.length), u32(listBytes.length, listStart), u16(0)]);
  return new Blob([...files, listBytes, end], { type: 'application/zip' });
}
