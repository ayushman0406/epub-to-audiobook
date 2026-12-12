import { DomUtils, parseDocument } from 'htmlparser2';

export type XmlElement = ReturnType<typeof DomUtils.findAll>[number];

/** Parses container, OPF, NCX and encryption files. */
export const parseXml = (text: string) => parseDocument(text, { xmlMode: true });

const localName = (name: string) => name.slice(name.lastIndexOf(':') + 1).toLowerCase();

/** Matches an element by name without its namespace prefix: `dc:title` and `title` both count. */
export function isNamed(name: string): (element: XmlElement) => boolean {
  const wanted = name.toLowerCase();
  return (element) => localName(element.name) === wanted;
}

/** An attribute by exact name, else by name without its prefix (`role` finds `opf:role`). */
export function attr(element: XmlElement, name: string): string | undefined {
  if (Object.hasOwn(element.attribs, name)) return element.attribs[name];
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(element.attribs)) {
    if (localName(key) === wanted) return value;
  }
  return undefined;
}

/** Text content with whitespace collapsed. */
export const textOf = (element: XmlElement) => DomUtils.textContent(element).replace(/\s+/g, ' ').trim();
