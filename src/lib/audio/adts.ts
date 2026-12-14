/** The AudioSpecificConfig of the sound we make: AAC-LC, 24 kHz, mono. */
export const AAC_ASC_24K_MONO = new Uint8Array([0x13, 0x08]);

/** Takes AAC packets out of an ADTS stream, where each has a header of 7 bytes, or 9 with a checksum. An M4B file wants them bare. */
export function parseAdts(bytes: Uint8Array): Uint8Array[] {
  const packets: Uint8Array[] = [];
  for (let at = 0; at < bytes.length;) {
    const [sync = 0, flags = 0, format = 0, channels = 0, size = 0, sizeEnd = 0, blocks = 0] = bytes.subarray(at, at + 7);
    // Bit by bit: the sync word and layer 0, then AAC-LC at 24 kHz, then one channel, then a single block.
    const isOurs = sync === 0xff && (flags & 0xf6) === 0xf0 && (format & 0xfd) === 0x58 && channels >> 6 === 1 && (blocks & 3) === 0;
    if (!isOurs) throw new Error('unexpected AAC format');
    const headerLength = flags & 1 ? 7 : 9;
    const length = ((channels & 3) << 11) | (size << 3) | (sizeEnd >> 5);
    if (length <= headerLength || at + length > bytes.length) throw new Error('The AAC data is cut off.');
    packets.push(bytes.subarray(at + headerLength, at + length));
    at += length;
  }
  return packets;
}
