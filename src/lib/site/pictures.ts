import type { ImageMetadata } from 'astro';
import type { Theme } from './theme';

const FILES = import.meta.glob<ImageMetadata>('../../assets/pictures/*.webp', { eager: true, import: 'default' });

/** Below this width the listener has a narrower picture. */
export const PHONE = '(max-width: 759px)';
const ACROSS = 'max(1920px, 100vw)';

/** One picture in two sizes, for an `<img>` or a `<source>`. */
export interface Candidates {
  files: ImageMetadata[];
  srcset: string;
  sizes: string;
}

function candidates(shape: 'wide' | 'phone' | 'strip', theme: Theme, widths: number[], sizes: string): Candidates {
  const files = widths.map((width) => FILES[`../../assets/pictures/${shape}-${theme}-${width}.webp`]!);
  return { files, srcset: files.map(({ src, width }) => `${src} ${width}w`).join(', '), sizes };
}

/** The picture on top of a page in one theme: "scene" has someone lying on the book, listening, "strip" doesn't. scripts/make-pictures.mjs draws them. */
export function topPicture(name: 'scene' | 'strip', theme: Theme): { wide: Candidates; phone?: Candidates } {
  if (name === 'strip') return { wide: candidates('strip', theme, [1920, 3840], ACROSS) };
  return { wide: candidates('wide', theme, [1920, 3840], ACROSS), phone: candidates('phone', theme, [960, 2400], '960px') };
}
