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
