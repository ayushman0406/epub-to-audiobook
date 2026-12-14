import type { PartEncoder } from '../../src/lib/audio/encode';
import { joinBytes } from '../../src/lib/bytes';

/** Makes packets that look like AAC only in number: one for every 1024 samples, and two for the delay. Packet i is 20 to 26 bytes of the value i. */
export function fakeAacEncoder(): PartEncoder {
  return {
    async encode(pcm) {
      const packets = Array.from({ length: Math.ceil(pcm.length / 1024) + 2 }, (_, i) => new Uint8Array((i % 7) + 20).fill(i));
      return { data: joinBytes(packets), packetSizes: packets.map(({ length }) => length), samples: packets.length * 1024 };
    },
  };
}
