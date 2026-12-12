import { DomUtils, parseDocument } from 'htmlparser2';
import { resolveHref } from './package';
import { attr, isNamed, parseXml, textOf, type XmlElement } from './xml';

/** `href`: a zip path; `fragment`: the id after '#', if any. */
export interface TocEntry { title: string; href: string; fragment?: string }

type Node = XmlElement['children'][number];
const isElement = (node: Node): node is XmlElement => 'attribs' in node;

function entry(title: string, fromFile: string, href: string): TocEntry {
  const { path, fragment } = resolveHref(fromFile, href);
  return fragment === undefined ? { title, href: path } : { title, href: path, fragment };
}

/** The entries of `<nav epub:type="toc">`, depth first in document order. */
export function parseNav(xhtml: string, navHref: string): TocEntry[] {
  const document = parseDocument(xhtml, {
    xmlMode: false, recognizeSelfClosing: true, decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true,
  });
  const toc = DomUtils.findAll((e) => e.name === 'nav', document.children)
    .find((nav) => (nav.attribs['epub:type'] ?? '').split(/\s+/).includes('toc'));
  if (!toc) return [];
  return DomUtils.findAll((e) => e.name === 'a' && !!e.attribs.href?.trim(), toc.children)
    .map((a) => entry(textOf(a), navHref, a.attribs.href));
}

/** The entries of an NCX navMap, depth first in document order. */
export function parseNcx(xml: string, ncxHref: string): TocEntry[] {
  const navMap = DomUtils.findOne(isNamed('navMap'), parseXml(xml).children);
  if (!navMap) return [];
  const entries: TocEntry[] = [];
  for (const point of DomUtils.findAll(isNamed('navPoint'), navMap.children)) {
    const own = point.children.filter(isElement);
    const label = own.find(isNamed('navLabel'));
    const content = own.find(isNamed('content'));
    const src = content && attr(content, 'src');
    if (src?.trim()) entries.push(entry(label ? textOf(label) : '', ncxHref, src));
  }
  return entries;
}
