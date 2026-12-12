import { isMatter } from '../book/matter';
import type { Block, Book, Chapter } from '../book/types';
import { readContentDocument, type ContentDocument } from './content';
import { assertNoDrm } from './drm';
import { readPackage } from './package';
import { parseNav, parseNcx, type TocEntry } from './toc';
import { openZip } from './zip';

const OPENING_PAGES = 'Opening pages';
const OPENING_PAGES_MIN_WORDS = 150;

interface Boundary { doc: number; block: number; title: string }

const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve));
const hasText = (blocks: Block[]) => blocks.some((block) => block.kind !== 'sceneBreak');
const wordCount = (blocks: Block[]) =>
  blocks.reduce((n, block) => n + (block.kind === 'sceneBreak' ? 0 : block.text.split(/\s+/).filter(Boolean).length), 0);

/** Reads an EPUB 2 or 3 into a Book. Throws BookError for DRM and unreadable files. */
export async function readEpub(bytes: Uint8Array): Promise<Book> {
  const zip = openZip(bytes);
  assertNoDrm(zip);
  const pkg = readPackage(zip);

  const spine = pkg.spine.filter((item) => item.linear);
  const docs: ContentDocument[] = [];
  for (const item of spine) {
    const text = zip.text(item.href);
    docs.push(text === undefined ? { blocks: [], anchors: new Map(), epubTypes: [] } : readContentDocument(text));
    await yieldToEventLoop();
  }

  const position = new Map<string, number>();
  spine.forEach((item, i) => {
    const key = item.href.toLowerCase();
    if (!position.has(key)) position.set(key, i);
  });

  let toc: TocEntry[] = [];
  const navText = pkg.navHref === undefined ? undefined : zip.text(pkg.navHref);
  if (navText !== undefined && pkg.navHref) toc = parseNav(navText, pkg.navHref);
  if (toc.length === 0 && pkg.ncxHref) {
    const ncxText = zip.text(pkg.ncxHref);
    if (ncxText !== undefined) toc = parseNcx(ncxText, pkg.ncxHref);
  }
  const kept = toc.filter((entry) => position.has(entry.href.toLowerCase()));
  const usable = kept.length >= 2 || (spine.length === 1 && kept.length === 1);

  const chapters: Chapter[] = usable
    ? chaptersFromToc(kept, position, docs)
    : docs.map((doc, i) => {
      const title = doc.firstHeading ?? `Section ${i + 1}`;
      return { title, matter: isMatter(title, doc.epubTypes), blocks: doc.blocks };
    });

  return {
    source: 'epub',
    title: pkg.title,
    author: pkg.author,
    language: pkg.language,
    cover: pkg.cover,
    chapters: chapters.filter((chapter) => hasText(chapter.blocks)),
  };
}

function chaptersFromToc(entries: TocEntry[], position: Map<string, number>, docs: ContentDocument[]): Chapter[] {
  const boundaries: Boundary[] = entries
    .map((entry) => {
      const doc = position.get(entry.href.toLowerCase())!;
      const block = entry.fragment === undefined ? 0 : docs[doc].anchors.get(entry.fragment) ?? 0;
      return { doc, block, title: entry.title };
    })
    .sort((a, b) => a.doc - b.doc || a.block - b.block)
    .filter((b, i, all) => i === 0 || b.doc !== all[i - 1].doc || b.block !== all[i - 1].block);

  const blocksBetween = (from: { doc: number; block: number }, to: { doc: number; block: number }): Block[] => {
    const blocks: Block[] = [];
    for (let d = from.doc; d <= Math.min(to.doc, docs.length - 1); d++) {
      const start = d === from.doc ? from.block : 0;
      const end = d === to.doc ? to.block : docs[d].blocks.length;
      blocks.push(...docs[d].blocks.slice(start, end));
    }
    return blocks;
  };

  const chapters: Chapter[] = [];
  const opening = blocksBetween({ doc: 0, block: 0 }, boundaries[0]);
  if (hasText(opening)) {
    chapters.push({ title: OPENING_PAGES, matter: wordCount(opening) < OPENING_PAGES_MIN_WORDS, blocks: opening });
  }
  const end = { doc: docs.length, block: 0 };
  boundaries.forEach((boundary, i) => {
    const blocks = blocksBetween(boundary, boundaries[i + 1] ?? end);
    const firstHeading = blocks.find((block) => block.kind === 'heading');
    const title = boundary.title || (firstHeading?.kind === 'heading' ? firstHeading.text : `Section ${chapters.length + 1}`);
    chapters.push({ title, matter: isMatter(title, docs[boundary.doc].epubTypes), blocks });
  });
  return chapters;
}
