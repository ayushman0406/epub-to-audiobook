const TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 && 0xedb88320);
  return crc;
});

/** The checksum a ZIP file wants. Pass the one so far to go on with more data. */
export function crc32(data: Uint8Array, previous = 0): number {
  let crc = ~previous;
  // Four times as fast as for…of, for a book of 200 MB.
  for (let i = 0; i < data.length; i++) crc = TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  return ~crc >>> 0;
}
