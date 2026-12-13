import { DomUtils, parseDocument } from 'htmlparser2';
import { isDinkus } from '../book/scene-break';
import type { Block } from '../book/types';

export interface ContentDocument {
  blocks: Block[];
  /** Every element id → the index of the first block that starts at or after that element. */
  anchors: Map<string, number>;
  /** The epub:type values on <body> and its top-level <section> elements. */
  epubTypes: string[];
  firstHeading?: string;
}

type Node = ReturnType<typeof parseDocument>['children'][number];
type Element = ReturnType<typeof DomUtils.findAll>[number];

const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const PARAGRAPHS = new Set(['p', 'li', 'dt', 'dd', 'pre']);
/** Blocks whose loose text, if any, reads as paragraphs between their child blocks. */
const CONTAINERS = new Set([
  'html', 'body', 'div', 'section', 'article', 'blockquote', 'aside', 'main', 'header', 'footer', 'hgroup',
  'address', 'center', 'details', 'summary', 'dialog', 'fieldset', 'form', 'ul', 'ol', 'dl', 'menu',
]);
const DROPPED_TAGS = new Set(['head', 'script', 'style', 'img', 'svg', 'math', 'figure', 'table', 'nav']);
const NOTE_TYPES = new Set([
  'noteref', 'footnote', 'endnote', 'rearnote', 'footnotes', 'endnotes', 'rearnotes', 'pagebreak',
  'doc-noteref', 'doc-footnote', 'doc-endnote', 'doc-endnotes', 'doc-pagebreak',
]);
const NOTE_MARKER = /^[0-9*†‡§¶\s]+$/;
const INVISIBLE = /[\u00ad\u200b-\u200d\u2060\ufeff]/g;

const isElement = (node: Node): node is Element => 'attribs' in node;
const tokens = (value: string | undefined) => (value ?? '').split(/\s+/).filter(Boolean);
const clean = (text: string) => text.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();

function isDropped(element: Element, inLink: boolean): boolean {
  if (DROPPED_TAGS.has(element.name)) return true;
  const types = [...tokens(element.attribs['epub:type']), ...tokens(element.attribs.role)];
  if (types.some((type) => NOTE_TYPES.has(type))) return true;
  if (element.name === 'sup') {
    const text = DomUtils.textContent(element).trim();
    const wrapsLink = DomUtils.findOne((e) => e.name === 'a', element.children) !== null;
    return text !== '' && NOTE_MARKER.test(text) && (inLink || wrapsLink);
  }
  return false;
}

/** Turns one XHTML content document into headings, paragraphs and scene breaks. */
export function readContentDocument(xhtml: string): ContentDocument {
  const document = parseDocument(xhtml, {
    xmlMode: false,
    recognizeSelfClosing: true,
    decodeEntities: true,
    lowerCaseTags: true,
    lowerCaseAttributeNames: true,
  });
  const body = DomUtils.findOne((e) => e.name === 'body', document.children);

  const blocks: Block[] = [];
  const anchors = new Map<string, number>();
  let buffer = '';
  // Ids waiting for the next block, and ids that start inside the current block's text.
  let pending: string[] = [];
  let afterCurrent: string[] = [];

  const push = (block: Block) => {
    for (const id of pending) if (!anchors.has(id)) anchors.set(id, blocks.length);
    pending = afterCurrent;
    afterCurrent = [];
    blocks.push(block);
  };

  const flush = (kind: 'heading' | 'paragraph') => {
    const text = clean(buffer);
    buffer = '';
    if (text === '') {
      pending.push(...afterCurrent);
      afterCurrent = [];
    } else if (isDinkus(text)) {
      push({ kind: 'sceneBreak' });
    } else {
      push({ kind, text });
    }
  };

  const noteId = (element: Element) => {
    const id = element.attribs.id;
    if (!id || anchors.has(id)) return;
    (clean(buffer) === '' ? pending : afterCurrent).push(id);
  };

  const walk = (node: Node, inLink: boolean): void => {
    if (node.type === 'text') {
      buffer += (node as { data: string }).data;
      return;
    }
    if (!isElement(node)) return;
    noteId(node);
    if (isDropped(node, inLink)) return;
    const name = node.name;
    if (name === 'br') {
      buffer += ' ';
      return;
    }
    if (name === 'hr') {
      flush('paragraph');
      push({ kind: 'sceneBreak' });
      return;
    }
    const childInLink = inLink || name === 'a';
    const walkChildren = () => { for (const child of node.children) walk(child, childInLink); };
    if (HEADINGS.has(name)) {
      flush('paragraph');
      walkChildren();
      flush('heading');
    } else if (PARAGRAPHS.has(name) || CONTAINERS.has(name)) {
      flush('paragraph');
      walkChildren();
      flush('paragraph');
    } else {
      walkChildren();
    }
  };

  if (body) walk(body, false);
  else for (const child of document.children) walk(child, false);
  flush('paragraph');
  for (const id of [...pending, ...afterCurrent]) if (!anchors.has(id)) anchors.set(id, blocks.length);

  const epubTypes = body ? tokens(body.attribs['epub:type']) : [];
  for (const child of body?.children ?? []) {
    if (isElement(child) && child.name === 'section') epubTypes.push(...tokens(child.attribs['epub:type']));
  }

  const firstHeading = blocks.find((block) => block.kind === 'heading');
  return { blocks, anchors, epubTypes, firstHeading: firstHeading?.kind === 'heading' ? firstHeading.text : undefined };
}
