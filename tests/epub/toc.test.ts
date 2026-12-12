import { describe, expect, test } from 'vitest';
import { parseNav, parseNcx } from '../../src/lib/epub/toc';

describe('parseNav', () => {
  const nav = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Contents</title></head>
<body>
  <nav epub:type="toc" id="toc"><h1>Contents</h1>
    <ol>
      <li><a href="Text/part1.xhtml">Part   One</a>
        <ol>
          <li><a href="Text/ch1.xhtml">Chapter 1</a></li>
          <li><a href="Text/ch1.xhtml#sec2">Chapter 1, continued</a></li>
        </ol>
      </li>
      <li><a href="Text/ch%202.xhtml">Chapter 2</a></li>
    </ol>
  </nav>
  <nav epub:type="landmarks"><ol><li><a epub:type="bodymatter" href="Text/ch1.xhtml">Start of content</a></li></ol></nav>
</body>
</html>`;

  test('flattens a nested list depth first, resolving hrefs against the nav file', () => {
    expect(parseNav(nav, 'OEBPS/nav.xhtml')).toEqual([
      { title: 'Part One', href: 'OEBPS/Text/part1.xhtml' },
      { title: 'Chapter 1', href: 'OEBPS/Text/ch1.xhtml' },
      { title: 'Chapter 1, continued', href: 'OEBPS/Text/ch1.xhtml', fragment: 'sec2' },
      { title: 'Chapter 2', href: 'OEBPS/Text/ch 2.xhtml' },
    ]);
  });

  test('ignores a nav that is not the table of contents', () => {
    const onlyLandmarks = nav.replace('epub:type="toc"', 'epub:type="page-list"');
    expect(parseNav(onlyLandmarks, 'OEBPS/nav.xhtml')).toEqual([]);
  });
});

describe('parseNcx', () => {
  test('flattens nested navPoints depth first, resolving src against the NCX file', () => {
    const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <navMap>
    <navPoint id="a" playOrder="1"><navLabel><text>Book One</text></navLabel><content src="../Text/b1.xhtml"/>
      <navPoint id="b" playOrder="2"><navLabel><text>Chapter I</text></navLabel><content src="../Text/b1.xhtml#c1"/></navPoint>
    </navPoint>
    <navPoint id="c" playOrder="3"><navLabel><text>Book Two</text></navLabel><content src="../Text/b2.xhtml"/></navPoint>
  </navMap>
</ncx>`;
    expect(parseNcx(ncx, 'OEBPS/toc/toc.ncx')).toEqual([
      { title: 'Book One', href: 'OEBPS/Text/b1.xhtml' },
      { title: 'Chapter I', href: 'OEBPS/Text/b1.xhtml', fragment: 'c1' },
      { title: 'Book Two', href: 'OEBPS/Text/b2.xhtml' },
    ]);
  });
});
