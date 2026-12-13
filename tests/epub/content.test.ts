import { describe, expect, test } from 'vitest';
import type { Block } from '../../src/lib/book/types';
import { readContentDocument } from '../../src/lib/epub/content';

const doc = (body: string, bodyAttributes = '') => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head><title>Test</title></head>
<body${bodyAttributes}>${body}</body>
</html>`;

const p = (text: string): Block => ({ kind: 'paragraph', text });
const h = (text: string): Block => ({ kind: 'heading', text });
const scene: Block = { kind: 'sceneBreak' };

describe('readContentDocument blocks', () => {
  test.each<[string, Block[]]>([
    ['<h1>Chapter One</h1><p>It was a <em>bright</em> cold day.</p>', [h('Chapter One'), p('It was a bright cold day.')]],
    ['<p>Line one<br/>line   two</p>', [p('Line one line two')]],
    ['<p>Hello<a epub:type="noteref" href="#n1">1</a> world.</p><aside epub:type="footnote" id="n1"><p>Note.</p></aside>', [p('Hello world.')]],
    ['<p>Hello<a href="notes.xhtml#n1"><sup>1</sup></a> world.</p>', [p('Hello world.')]],
    ['<p>A</p><hr/><p>B</p>', [p('A'), scene, p('B')]],
    ['<p class="c">* * *</p>', [scene]],
    ['<p>⁂</p>', [scene]],
    ['<p>Hi<span epub:type="pagebreak" id="p5" title="5"/> there</p>', [p('Hi there')]],
    ['<figure><img src="a.jpg"/><figcaption>Map</figcaption></figure><table><tr><td>x</td></tr></table><p>After</p>', [p('After')]],
    ['<ul><li>One</li><li>Two</li></ul><blockquote><p>Quoted.</p></blockquote>', [p('One'), p('Two'), p('Quoted.')]],
    ['<div>Loose <span>text</span></div>', [p('Loose text')]],
    ['<p>a&nbsp;b&mdash;c&#8217;s</p>', [p('a b—c’s')]],
    ['<p>one<p>two', [p('one'), p('two')]],
  ])('%s', (markup, expected) => {
    expect(readContentDocument(doc(markup)).blocks).toEqual(expected);
  });

  test('keeps a superscript that is not a note marker', () => {
    expect(readContentDocument(doc('<p>E = mc<sup>2</sup></p>')).blocks).toEqual([p('E = mc2')]);
  });

  test('drops a superscript that wraps a note link', () => {
    expect(readContentDocument(doc('<p>Hello<sup><a href="#n3">3</a></sup> world.</p>')).blocks).toEqual([p('Hello world.')]);
  });

  test('drops a note reference marked by its ARIA role', () => {
    expect(readContentDocument(doc('<p>See<a role="doc-noteref" href="#n2">2</a>.</p>')).blocks).toEqual([p('See.')]);
  });

  test('drops a whole document marked as endnotes', () => {
    expect(readContentDocument(doc('<h1>Notes</h1><p>1. A note.</p>', ' epub:type="rearnotes"')).blocks).toEqual([]);
  });

  test('turns a heading made only of a dinkus into a scene break', () => {
    expect(readContentDocument(doc('<p>A</p><h2>* * *</h2><p>B</p>')).blocks).toEqual([p('A'), scene, p('B')]);
  });

  test('removes soft hyphens and zero-width characters', () => {
    expect(readContentDocument(doc('<p>hy\u00adphen\u200b ok\ufeff</p>')).blocks).toEqual([p('hyphen ok')]);
  });

  test('skips empty paragraphs', () => {
    expect(readContentDocument(doc('<p> </p><p><img src="x.png"/></p><p>Text</p>')).blocks).toEqual([p('Text')]);
  });
});

describe('readContentDocument anchors, types and first heading', () => {
  test('maps an id to the first block that starts at or after its element', () => {
    const { anchors } = readContentDocument(doc('<p>a</p><p>b</p><p>c</p><h2 id="c2">Two</h2>'));
    expect(anchors.get('c2')).toBe(3);
  });

  test('maps an empty anchor to the paragraph after it', () => {
    const { blocks, anchors } = readContentDocument(doc('<p>before</p><a id="x"></a><p>d</p>'));
    expect(blocks[anchors.get('x')!]).toEqual(p('d'));
  });

  test('maps an id that starts partway through a paragraph to the next block', () => {
    const { anchors } = readContentDocument(doc('<p>Hello <span id="s">world</span></p><p>Next</p>'));
    expect(anchors.get('s')).toBe(1);
  });

  test('collects epub:type from the body and its top-level sections', () => {
    const { epubTypes } = readContentDocument(doc('<section epub:type="copyright-page"><p>© 2020</p></section>', ' epub:type="frontmatter"'));
    expect(epubTypes).toEqual(['frontmatter', 'copyright-page']);
  });

  test('gives the first heading', () => {
    expect(readContentDocument(doc('<p>Intro</p><h2>Part <em>One</em></h2><h3>Later</h3>')).firstHeading).toBe('Part One');
    expect(readContentDocument(doc('<p>No headings</p>')).firstHeading).toBeUndefined();
  });
});
