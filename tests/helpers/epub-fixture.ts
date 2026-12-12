import { strToU8, zipSync, type Zippable } from 'fflate';

export interface TocFixture { label: string; href: string; children?: TocFixture[] }

export interface EpubFixture {
  version?: 2 | 3;
  title?: string;
  language?: string;
  creators?: { name: string; role?: string; refinesRole?: string }[];
  docs: { href: string; body: string; linear?: boolean; bodyType?: string }[];
  nav?: TocFixture[];
  ncx?: TocFixture[];
  cover?: { bytes: Uint8Array; mediaType: string; style: 'epub3' | 'epub2' };
  files?: Record<string, string | Uint8Array>;
}

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' };

function xhtml(body: string, bodyType?: string, title = 'Document'): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head><title>${escape(title)}</title></head>
<body${bodyType ? ` epub:type="${escape(bodyType)}"` : ''}>${body}</body>
</html>`;
}

function navList(entries: TocFixture[]): string {
  const items = entries.map((e) =>
    `<li><a href="${escape(e.href)}">${escape(e.label)}</a>${e.children?.length ? navList(e.children) : ''}</li>`);
  return `<ol>${items.join('')}</ol>`;
}

function ncxPoints(entries: TocFixture[], counter: { n: number }): string {
  return entries.map((e) => {
    counter.n += 1;
    const n = counter.n;
    return `<navPoint id="np${n}" playOrder="${n}"><navLabel><text>${escape(e.label)}</text></navLabel>` +
      `<content src="${escape(e.href)}"/>${e.children?.length ? ncxPoints(e.children, counter) : ''}</navPoint>`;
  }).join('');
}

/** Builds an EPUB in memory: mimetype first and stored, the OPF at OEBPS/content.opf. */
export function makeEpub(f: EpubFixture): Uint8Array {
  const version = f.version ?? 3;
  const title = f.title ?? 'Test Book';
  const language = f.language ?? 'en';
  const creators = f.creators ?? [{ name: 'Ann Lee', role: 'aut' }];

  const files: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`),
  };

  const manifest: string[] = [];
  const meta: string[] = [];
  const spine: string[] = [];

  f.docs.forEach((doc, i) => {
    const id = `doc${i + 1}`;
    manifest.push(`<item id="${id}" href="${escape(doc.href)}" media-type="application/xhtml+xml"/>`);
    spine.push(`<itemref idref="${id}"${doc.linear === false ? ' linear="no"' : ''}/>`);
    files[`OEBPS/${decodeURIComponent(doc.href)}`] = strToU8(xhtml(doc.body, doc.bodyType));
  });

  if (f.nav) {
    manifest.push('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>');
    files['OEBPS/nav.xhtml'] = strToU8(xhtml(`<nav epub:type="toc"><h1>Contents</h1>${navList(f.nav)}</nav>`, undefined, 'Contents'));
  }
  if (f.ncx) {
    manifest.push('<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>');
    files['OEBPS/toc.ncx'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="test"/></head>
  <docTitle><text>${escape(title)}</text></docTitle>
  <navMap>${ncxPoints(f.ncx, { n: 0 })}</navMap>
</ncx>`);
  }
  if (f.cover) {
    const ext = EXTENSIONS[f.cover.mediaType] ?? 'bin';
    const href = `images/cover.${ext}`;
    if (f.cover.style === 'epub3') {
      manifest.push(`<item id="cover-image" href="${href}" media-type="${f.cover.mediaType}" properties="cover-image"/>`);
    } else {
      manifest.push(`<item id="img1" href="${href}" media-type="${f.cover.mediaType}"/>`);
      meta.push('<meta name="cover" content="img1"/>');
    }
    files[`OEBPS/${href}`] = f.cover.bytes;
  }

  const creatorXml = creators.map((c, i) => {
    const id = `creator${i + 1}`;
    const role = c.role ? ` opf:role="${escape(c.role)}"` : '';
    if (c.refinesRole) {
      meta.push(`<meta refines="#${id}" property="role" scheme="marc:relators">${escape(c.refinesRole)}</meta>`);
    }
    return `<dc:creator id="${id}"${role}>${escape(c.name)}</dc:creator>`;
  });

  files['OEBPS/content.opf'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="${version}.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
    <dc:identifier id="uid">urn:uuid:00000000-0000-0000-0000-000000000000</dc:identifier>
    <dc:title>${escape(title)}</dc:title>
    <dc:language>${escape(language)}</dc:language>
    ${creatorXml.join('\n    ')}
    ${meta.join('\n    ')}
  </metadata>
  <manifest>
    ${manifest.join('\n    ')}
  </manifest>
  <spine${f.ncx ? ' toc="ncx"' : ''}>
    ${spine.join('\n    ')}
  </spine>
</package>`);

  for (const [path, content] of Object.entries(f.files ?? {})) {
    files[path] = typeof content === 'string' ? strToU8(content) : content;
  }

  return zipSync(files);
}
