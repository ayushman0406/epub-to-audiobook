import { DomUtils } from 'htmlparser2';
import { BookError } from '../book/errors';
import { attr, isNamed, parseXml } from './xml';
import type { ZipReader } from './zip';

/** Font obfuscation: plenty of DRM-free books use it, and it hides nothing we read. */
const FONT_OBFUSCATION = new Set(['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC']);
const RIGHTS_FILES = new Set(['meta-inf/rights.xml', 'meta-inf/sinf.xml', 'meta-inf/license.lcpl']);

/** Throws BookError('drm') for a locked book. */
export function assertNoDrm(zip: ZipReader): void {
  if (zip.names.some((name) => RIGHTS_FILES.has(name.toLowerCase()))) throw new BookError('drm');
  const xml = zip.text('META-INF/encryption.xml');
  if (xml === undefined) return;
  for (const data of DomUtils.findAll(isNamed('EncryptedData'), parseXml(xml).children)) {
    const method = DomUtils.findOne(isNamed('EncryptionMethod'), data.children);
    const algorithm = method && attr(method, 'Algorithm')?.trim();
    if (!algorithm || !FONT_OBFUSCATION.has(algorithm)) throw new BookError('drm');
  }
}
