export function joinBytes(pieces: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(pieces.reduce((length, piece) => length + piece.length, 0));
  let at = 0;
  for (const piece of pieces) {
    joined.set(piece, at);
    at += piece.length;
  }
  return joined;
}

/** Numbers of one, two, four and eight bytes with the large end first, as in MP4 files and ID3 tags. */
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

/** Latin-1, which takes one byte a letter. */
export const latin1 = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0));
