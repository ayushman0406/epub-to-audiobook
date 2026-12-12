import { describe, expect, test } from 'vitest';
import { BookError } from '../../src/lib/book/errors';
import { assertNoDrm } from '../../src/lib/epub/drm';
import { openZip } from '../../src/lib/epub/zip';
import { makeEpub } from '../helpers/epub-fixture';

const DOCS = [{ href: 'ch1.xhtml', body: '<p>Hello.</p>' }];

function encryption(entries: { algorithm: string; uri: string }[]): string {
  const data = entries.map((e) => `
  <enc:EncryptedData>
    <enc:EncryptionMethod Algorithm="${e.algorithm}"/>
    <enc:CipherData><enc:CipherReference URI="${e.uri}"/></enc:CipherData>
  </enc:EncryptedData>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#">${data}
</encryption>`;
}

const check = (files: Record<string, string>) => () => assertNoDrm(openZip(makeEpub({ docs: DOCS, files })));

function drmError(run: () => void): BookError {
  let caught: unknown;
  try { run(); } catch (e) { caught = e; }
  expect(caught).toBeInstanceOf(BookError);
  return caught as BookError;
}

describe('assertNoDrm', () => {
  test('lets a book with no encryption.xml through', () => {
    expect(check({})).not.toThrow();
  });

  test('lets font obfuscation through', () => {
    const xml = encryption([
      { algorithm: 'http://www.idpf.org/2008/embedding', uri: 'OEBPS/fonts/serif.otf' },
      { algorithm: 'http://ns.adobe.com/pdf/enc#RC', uri: 'OEBPS/fonts/sans.otf' },
    ]);
    expect(check({ 'META-INF/encryption.xml': xml })).not.toThrow();
  });

  test('refuses an encrypted content document with the DRM message', () => {
    const xml = encryption([
      { algorithm: 'http://www.idpf.org/2008/embedding', uri: 'OEBPS/fonts/serif.otf' },
      { algorithm: 'http://www.w3.org/2001/04/xmlenc#aes128-cbc', uri: 'OEBPS/ch1.xhtml' },
    ]);
    const error = drmError(check({ 'META-INF/encryption.xml': xml }));
    expect(error.code).toBe('drm');
    expect(error.message).toBe("This book is locked with DRM, so we can't read it.");
  });

  test.each(['META-INF/rights.xml', 'META-INF/sinf.xml', 'META-INF/license.lcpl'])('refuses a book carrying %s', (path) => {
    expect(drmError(check({ [path]: '<rights/>' })).code).toBe('drm');
  });
});
