import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { crc32 } from '../../src/lib/export/crc32';
import { zipStore } from '../../src/lib/export/zip-store';

const text = (string: string) => new TextEncoder().encode(string);

describe('crc32', () => {
  it('matches the standard', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('can go on where it stopped', () => {
    expect(crc32(text('6789'), crc32(text('12345')))).toBe(0xcbf43926);
  });
});

describe('zipStore', () => {
  const entries = [
    { name: 'Café.mp3', blob: new Blob([new Uint8Array(300_000).map((_, i) => i), text('end')]) },
    { name: '東京 🦊.mp3', blob: new Blob([text('123456789')]) },
    { name: 'nothing.txt', blob: new Blob([]) },
  ];
  const date = new Date(2026, 11, 14, 18, 30, 43);

  it('can be unpacked', async () => {
    const zip = await zipStore(entries, date);
    expect(zip.type).toBe('application/zip');
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(files)).toEqual(entries.map(({ name }) => name));
    for (const { name, blob } of entries) expect(files[name]).toEqual(new Uint8Array(await blob.arrayBuffer()));
  });

  it('describes each file twice: in front of it and in the list at the end', async () => {
    const bytes = new Uint8Array(await (await zipStore(entries.slice(1, 2), date)).arrayBuffer());
    const view = new DataView(bytes.buffer);
    const name = text('東京 🦊.mp3');
    const list = 30 + name.length + 9;
    expect([0, list, list + 46 + name.length].map((at) => view.getUint32(at, true))).toEqual([0x04034b50, 0x02014b50, 0x06054b50]);
    for (const at of [4, list + 6]) {
      expect(view.getUint16(at + 2, true)).toBe(0x0800); // the name is UTF-8
      expect(view.getUint16(at + 4, true)).toBe(0); // not compressed
      expect(view.getUint16(at + 6, true)).toBe((18 << 11) | (30 << 5) | 21);
      expect(view.getUint16(at + 8, true)).toBe((46 << 9) | (12 << 5) | 14);
      expect([10, 14, 18].map((offset) => view.getUint32(at + offset, true))).toEqual([0xcbf43926, 9, 9]);
    }
  });

  it('says it comes from Unix, or the unzip of macOS garbles names', async () => {
    const bytes = new Uint8Array(await (await zipStore(entries.slice(1, 2), date)).arrayBuffer());
    const list = 30 + text('東京 🦊.mp3').length + 9;
    const view = new DataView(bytes.buffer, list);
    expect(view.getUint16(4, true)).toBe(0x0314);
    // Unix files have permissions too: the owner may write, everyone may read.
    expect(view.getUint32(38, true) >>> 16).toBe(0o100644);
  });

  it('adds up the checksum of a file that comes in pieces', async () => {
    const [{ blob }] = entries as [typeof entries[number]];
    expect(await Array.fromAsync(blob.stream() as AsyncIterable<Uint8Array>)).not.toHaveLength(1);
    const zip = await (await zipStore(entries, date)).arrayBuffer();
    expect(new DataView(zip).getUint32(14, true)).toBe(crc32(new Uint8Array(await blob.arrayBuffer())));
  });

  it('refuses more than a ZIP can hold, before reading anything', async () => {
    const large = (size: number) => ({ name: 'large.mp3', blob: { size, stream: () => { throw new Error('This was read.'); } } as unknown as Blob });
    const message = 'This book is too long for one ZIP. Choose M4B instead.';
    await expect(zipStore([large(2 ** 31), large(2 ** 31)], date)).rejects.toThrow(message);
    // The list at the end has to start before the last 32-bit number. In front of it are the file, 30 bytes and the name.
    await expect(zipStore([large(2 ** 32 - 1 - 39)], date)).rejects.toThrow(message);
    await expect(zipStore([large(2 ** 32 - 2 - 39)], date)).rejects.toThrow('This was read.');
  });
});
