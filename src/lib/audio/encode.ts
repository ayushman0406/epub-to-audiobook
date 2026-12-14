import { AdtsOutputFormat, AudioSample, AudioSampleSource, BufferTarget, canEncodeAudio, Mp3OutputFormat, Output, Quality } from 'mediabunny';
import { joinBytes } from '../bytes';
import type { AudioFormat } from '../plan/job';
import { parseAdts } from './adts';
import { parseMp3Frames } from './mp3-frames';
import { SAMPLE_RATE } from './pcm';

/** `samples` counts those in the packets, a little more than went in: encoders add some before and after. */
export interface EncodedPart { data: Uint8Array; packetSizes: number[]; samples: number }
export interface PartEncoder { encode(pcm: Float32Array): Promise<EncodedPart> }

const SOUND = { numberOfChannels: 1, sampleRate: SAMPLE_RATE };
const QUALITY = new Quality({ bitrate: 48_000 });

const FORMATS = {
  m4b: {
    codec: 'aac',
    packetSamples: 1024,
    outputFormat: () => new AdtsOutputFormat(),
    parse: parseAdts,
    addEncoder: async () => (await import('@mediabunny/aac-encoder')).registerAacEncoder(),
  },
  mp3: {
    codec: 'mp3',
    packetSamples: 576,
    outputFormat: () => new Mp3OutputFormat({ xingHeader: false }),
    parse: parseMp3Frames,
    addEncoder: async () => (await import('@mediabunny/mp3-encoder')).registerMp3Encoder(),
  },
} as const;

/** Uses the browser's own encoder where it has one for this sound, and one in WebAssembly elsewhere. */
export async function createPartEncoder(format: AudioFormat): Promise<PartEncoder> {
  const { codec, packetSamples, outputFormat, parse, addEncoder } = FORMATS[format];
  if (!await canEncodeAudio(codec, { ...SOUND, quality: QUALITY })) await addEncoder();

  return {
    async encode(pcm) {
      const target = new BufferTarget();
      const output = new Output({ format: outputFormat(), target });
      const source = new AudioSampleSource({ codec, quality: QUALITY });
      output.addAudioTrack(source);
      await output.start();
      // A second at a time, so that the encoder can hold us up.
      for (let at = 0; at < pcm.length; at += SAMPLE_RATE) {
        const sample = new AudioSample({ ...SOUND, data: pcm.subarray(at, at + SAMPLE_RATE), format: 'f32', timestamp: at / SAMPLE_RATE });
        await source.add(sample);
        sample.close();
      }
      await output.finalize();
      const packets = parse(new Uint8Array(target.buffer!));
      return { data: joinBytes(packets), packetSizes: packets.map((packet) => packet.length), samples: packets.length * packetSamples };
    },
  };
}
