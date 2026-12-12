import { DomUtils } from 'htmlparser2';
import { BookError } from '../book/errors';
import type { Cover } from '../book/types';
import { attr, isNamed, parseXml, textOf, type XmlElement } from './xml';
import type { ZipReader } from './zip';

/** `href`: the zip path, resolved against the OPF folder and URI-decoded. */
export interface ManifestItem { id: string; href: string; mediaType: string; properties: string[] }
export interface SpineItem { href: string; linear: boolean }
export interface EpubPackage {
  opfPath: string;
  version: 2 | 3;
  title: string;
  author: string;
  language: string;
  manifest: Map<string, ManifestItem>;
  spine: SpineItem[];
  navHref?: string;
  ncxHref?: string;
  cover?: Cover;
}

const NCX_TYPE = 'application/x-dtbncx+xml';

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** Resolves an href found in the zip file `fromFile` to a zip path, URI-decoded, with its fragment split off. */
export function resolveHref(fromFile: string, href: string): { path: string; fragment?: string } {
  const hashAt = href.indexOf('#');
  const fragment = hashAt >= 0 ? decode(href.slice(hashAt + 1)) : '';
  const pathPart = (hashAt >= 0 ? href.slice(0, hashAt) : href).split('?')[0].trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(pathPart)) return { path: pathPart, fragment: fragment || undefined };
  if (pathPart === '') return { path: fromFile, fragment: fragment || undefined };

  const segments = pathPart.startsWith('/') ? [] : fromFile.split('/').slice(0, -1);
  for (const part of pathPart.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') segments.pop();
    else segments.push(decode(part));
  }
  return { path: segments.join('/'), fragment: fragment || undefined };
}

function sniffImage(bytes: Uint8Array): Cover['mimeType'] | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  return undefined;
}

function first(scope: XmlElement, name: string): string {
  const element = DomUtils.findOne(isNamed(name), scope.children);
  return element ? textOf(element) : '';
}

function readAuthor(metadata: XmlElement, metas: XmlElement[]): string {
  const refinedRoles = new Map<string, string[]>();
  for (const meta of metas) {
    const refines = attr(meta, 'refines')?.trim();
    if (!refines?.startsWith('#') || attr(meta, 'property')?.trim() !== 'role') continue;
    const id = refines.slice(1);
    refinedRoles.set(id, [...(refinedRoles.get(id) ?? []), textOf(meta)]);
  }
  return DomUtils.findAll(isNamed('creator'), metadata.children)
    .filter((creator) => {
      const id = attr(creator, 'id') ?? '';
      const roles = [attr(creator, 'role'), ...(refinedRoles.get(id) ?? [])]
        .map((role) => role?.trim().toLowerCase())
        .filter((role): role is string => !!role);
      return roles.length === 0 || roles.includes('aut');
    })
    .map(textOf)
    .filter((name) => name !== '')
    .join(' & ');
}

function readCover(zip: ZipReader, opfPath: string, manifest: Map<string, ManifestItem>, metas: XmlElement[]): Cover | undefined {
  const items = [...manifest.values()];
  const candidates: ManifestItem[] = [];
  const epub3 = items.find((item) => item.properties.includes('cover-image'));
  if (epub3) candidates.push(epub3);
  const coverMeta = metas.find((meta) => attr(meta, 'name')?.trim().toLowerCase() === 'cover');
  const content = coverMeta && attr(coverMeta, 'content')?.trim();
  if (content) {
    const named = manifest.get(content) ?? items.find((item) => item.href === resolveHref(opfPath, content).path);
    if (named) candidates.push(named);
  }
  for (const candidate of candidates) {
    const bytes = zip.read(candidate.href);
    const mimeType = bytes && sniffImage(bytes);
    if (bytes && mimeType) return { bytes, mimeType };
  }
  return undefined;
}

/** Follows META-INF/container.xml to the OPF and reads its metadata, manifest and spine. */
export function readPackage(zip: ZipReader): EpubPackage {
  const containerText = zip.text('META-INF/container.xml');
  if (containerText === undefined) throw new BookError('unreadable');
  const rootfiles = DomUtils.findAll(isNamed('rootfile'), parseXml(containerText).children);
  const rootfile = rootfiles.find((r) => attr(r, 'media-type')?.trim() === 'application/oebps-package+xml') ?? rootfiles[0];
  const opfPath = rootfile && attr(rootfile, 'full-path')?.trim();
  if (!opfPath) throw new BookError('unreadable');
  const opfText = zip.text(opfPath);
  if (opfText === undefined) throw new BookError('unreadable');

  const pkg = DomUtils.findOne(isNamed('package'), parseXml(opfText).children);
  if (!pkg) throw new BookError('unreadable');
  const version = attr(pkg, 'version')?.trim().startsWith('3') ? 3 : 2;
  const metadata = DomUtils.findOne(isNamed('metadata'), pkg.children) ?? pkg;
  const metas = DomUtils.findAll(isNamed('meta'), metadata.children);

  const manifest = new Map<string, ManifestItem>();
  const manifestElement = DomUtils.findOne(isNamed('manifest'), pkg.children);
  for (const item of manifestElement ? DomUtils.findAll(isNamed('item'), manifestElement.children) : []) {
    const id = attr(item, 'id')?.trim();
    const href = attr(item, 'href');
    if (!id || !href) continue;
    manifest.set(id, {
      id,
      href: resolveHref(opfPath, href).path,
      mediaType: (attr(item, 'media-type') ?? '').trim().toLowerCase(),
      properties: (attr(item, 'properties') ?? '').split(/\s+/).filter(Boolean),
    });
  }

  const spineElement = DomUtils.findOne(isNamed('spine'), pkg.children);
  const spine: SpineItem[] = [];
  for (const ref of spineElement ? DomUtils.findAll(isNamed('itemref'), spineElement.children) : []) {
    const item = manifest.get(attr(ref, 'idref')?.trim() ?? '');
    if (item) spine.push({ href: item.href, linear: attr(ref, 'linear')?.trim().toLowerCase() !== 'no' });
  }

  const items = [...manifest.values()];
  const tocId = spineElement && attr(spineElement, 'toc')?.trim();
  const ncx = (tocId ? manifest.get(tocId) : undefined) ?? items.find((item) => item.mediaType === NCX_TYPE);

  return {
    opfPath,
    version,
    title: first(metadata, 'title'),
    author: readAuthor(metadata, metas),
    language: first(metadata, 'language'),
    manifest,
    spine,
    navHref: items.find((item) => item.properties.includes('nav'))?.href,
    ncxHref: ncx?.href,
    cover: readCover(zip, opfPath, manifest, metas),
  };
}
