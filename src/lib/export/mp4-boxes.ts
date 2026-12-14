import { joinBytes, latin1, u32, u8 } from '../bytes';

/** An MP4 file is made of boxes: a length, a type of four letters, and contents that can be more boxes. */
export function box(type: string, ...contents: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const body = joinBytes(contents);
  return joinBytes([u32(8 + body.length), latin1(type), body]);
}

/** A box that starts with a version and 24 bits of flags. */
export const fullBox = (type: string, version: number, flags: number, ...contents: Uint8Array[]) =>
  box(type, u8(version, flags >> 16, flags >> 8, flags), ...contents);
