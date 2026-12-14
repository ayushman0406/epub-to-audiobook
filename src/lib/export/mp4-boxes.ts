import { joinBytes } from '../bytes';

/** An MP4 file is made of boxes: a length, a type of four letters, and contents that can be more boxes. Its numbers are big-endian. */
export const u8 = (...values: number[]) => Uint8Array.from(values);

export const u16 = (...values: number[]) => Uint8Array.from(values.flatMap((value) => [value >> 8, value]));

/** Takes an array, for tables too long to pass as arguments. */
export function u32s(values: number[]): Uint8Array<ArrayBuffer> {
  const view = new DataView(new ArrayBuffer(4 * values.length));
  values.forEach((value, i) => view.setUint32(4 * i, value));
  return new Uint8Array(view.buffer);
}
export const u32 = (...values: number[]) => u32s(values);

export function u64(...values: number[]): Uint8Array<ArrayBuffer> {
  const view = new DataView(new ArrayBuffer(8 * values.length));
  values.forEach((value, i) => view.setBigUint64(8 * i, BigInt(value)));
  return new Uint8Array(view.buffer);
}

/** One byte a letter: the © in `©nam` is the byte A9. */
export const letters = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));

export function box(type: string, ...contents: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const body = joinBytes(contents);
  return joinBytes([u32(8 + body.length), letters(type), body]);
}

/** A box that starts with a version and 24 bits of flags. */
export const fullBox = (type: string, version: number, flags: number, ...contents: Uint8Array[]) =>
  box(type, u8(version, flags >> 16, flags >> 8, flags), ...contents);
