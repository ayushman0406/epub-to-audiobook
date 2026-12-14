/** `start` counts from the start of the file, `size` is the one the box gives, and `body` is what comes after its header. */
export interface Mp4Box { type: string; start: number; size: number; body: Uint8Array; children?: Mp4Box[] }

/** The boxes that hold other boxes, with the number of bytes that come first. */
const CONTAINERS: Record<string, number> = {
  moov: 0, trak: 0, tref: 0, mdia: 0, minf: 0, gmhd: 0, dinf: 0, dref: 8, stbl: 0, stsd: 8, mp4a: 28, udta: 0, meta: 4, ilst: 0,
};

function readBoxes(bytes: Uint8Array, start: number, end: number, parent?: string): Mp4Box[] {
  const boxes: Mp4Box[] = [];
  for (let at = start; at < end;) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const isLarge = view.getUint32(0) === 1;
    const size = isLarge ? Number(view.getBigUint64(8)) : view.getUint32(0);
    const bodyAt = at + (isLarge ? 16 : 8);
    const isBroken = size < bodyAt - at || (at + size > end && type !== 'mdat');
    if (isBroken) throw new Error(`The box “${type}” at ${at} can't be ${size} bytes long.`);
    const skipped = parent === 'ilst' ? 0 : CONTAINERS[type];
    boxes.push({
      type, start: at, size, body: bytes.subarray(bodyAt, at + size),
      ...(skipped !== undefined && { children: readBoxes(bytes, bodyAt + skipped, at + size, type) }),
    });
    at += size;
  }
  return boxes;
}

/** Reads an MP4 file. The last box may be an `mdat` whose contents aren't all there. */
export const parseMp4 = (bytes: Uint8Array): Mp4Box[] => readBoxes(bytes, 0, bytes.length);

/** Finds a box by its path, such as `moov/trak[1]/mdia/minf/stbl/stsz`. */
export function findBox(boxes: Mp4Box[], path: string): Mp4Box | undefined {
  const [step = '', ...rest] = path.split('/');
  const [type, index = '0'] = step.replace(']', '').split('[');
  const box = boxes.filter((candidate) => candidate.type === type)[Number(index)];
  return box && rest.length > 0 ? findBox(box.children ?? [], rest.join('/')) : box;
}

/** The 32-bit numbers in a box from byte `from` of its body on. */
export function numbersIn({ body }: Mp4Box, from: number): number[] {
  const view = new DataView(body.buffer, body.byteOffset, body.length);
  return Array.from({ length: (body.length - from) / 4 }, (_, i) => view.getUint32(from + 4 * i));
}

/** The chapters in a file's track of titles. Starts and lengths are in samples. */
export function chaptersOf(file: Uint8Array): { title: string; start: number; length: number }[] {
  const boxes = parseMp4(file);
  const table = (type: string) => findBox(boxes, `moov/trak[1]/mdia/minf/stbl/${type}`)!;
  const lengths = numbersIn(table('stts'), 8).filter((_, i) => i % 2 === 1);
  let [at = 0] = numbersIn(table('stco'), 8);
  let start = 0;
  return numbersIn(table('stsz'), 12).map((size, i) => {
    const textLength = new DataView(file.buffer, file.byteOffset + at).getUint16(0);
    const chapter = { title: new TextDecoder().decode(file.subarray(at + 2, at + 2 + textLength)), start, length: lengths[i]! };
    at += size;
    start += chapter.length;
    return chapter;
  });
}
