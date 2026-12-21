import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Content from '../../src/layouts/Content.astro';

const ADSENSE = vi.hoisted(() => ({ client: '', slots: { belowTool: '', pageEnd: '', inArticle: '' } }));
vi.mock('../../src/config', async (original) => ({ ...(await original<object>()), ADSENSE }));

const CLIENT = 'ca-pub-1234567890123456';
let container: AstroContainer;

beforeEach(async () => {
  Object.assign(ADSENSE, { client: '', slots: { belowTool: '', pageEnd: '', inArticle: '' } });
  container = await AstroContainer.create({ astroConfig: { site: 'https://example.com' } });
});

const render = (path: string, props: Record<string, unknown> = { title: 'A guide', description: 'What it is about.' }) =>
  container.renderToString(Content, { props, request: new Request(`https://example.com${path}`), slots: { default: '<p>Text.</p>' } });

describe('Content', () => {
  it('puts one ad, the in-article unit, after the article', async () => {
    Object.assign(ADSENSE, { client: CLIENT, slots: { belowTool: '1111111111', pageEnd: '2222222222', inArticle: '3333333333' } });
    const html = await render('/faq');
    expect(html.match(/aria-label="Advertisement"/g)).toHaveLength(1);
    expect(html).toMatch(/<\/article>\s*<aside\b[^>]*aria-label="Advertisement"[\s\S]*data-ad-slot="3333333333"/);
  });

  it('takes the title and description from a Markdown page', async () => {
    const html = await render('/terms', { frontmatter: { title: 'Terms of use', description: 'The terms.' } });
    expect(html).toMatch(/<title>Terms of use · /);
    expect(html).toMatch(/<h1\b[^>]*>Terms of use<\/h1>/);
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/example\.com\/terms"/);
  });

  it('shows a heading of its own when the page has one', async () => {
    const html = await render('/faq', { title: 'FAQ', h1: 'Questions and answers', description: 'Answers.' });
    expect(html).toMatch(/<title>FAQ · /);
    expect(html).toMatch(/<h1\b[^>]*>Questions and answers<\/h1>/);
  });

  it('heads a guide with a link back to the guides, and no other page', async () => {
    const crumbs = /<p class="crumbs"[^>]*><a href="\/guides"[^>]*>Guides<\/a><\/p>\s*<h1/;
    expect(await render('/guides/audiobook-on-iphone')).toMatch(crumbs);
    expect(await render('/faq')).not.toMatch(/class="crumbs"/);
  });
});
