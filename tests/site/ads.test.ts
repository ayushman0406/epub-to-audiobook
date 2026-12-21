import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdSlot from '../../src/components/AdSlot.astro';
import Base from '../../src/layouts/Base.astro';
import { GET as adsTxt } from '../../src/pages/ads.txt';

const ADSENSE = vi.hoisted(() => ({ client: '', slots: { belowTool: '', pageEnd: '', inArticle: '' } }));
vi.mock('../../src/config', async (original) => ({ ...(await original<object>()), ADSENSE }));

const CLIENT = 'ca-pub-1234567890123456';
let container: AstroContainer;

beforeEach(async () => {
  Object.assign(ADSENSE, { client: '', slots: { belowTool: '', pageEnd: '', inArticle: '' } });
  container = await AstroContainer.create({ astroConfig: { site: 'https://example.com' } });
});

const slot = (name: 'belowTool' | 'pageEnd' | 'inArticle') => container.renderToString(AdSlot, { props: { slot: name } });
const page = () => container.renderToString(Base, { props: { title: 'A page', description: 'What it is about.', path: '/a-page' } });

describe('AdSlot', () => {
  it('renders nothing while AdSense is not set up', async () => {
    ADSENSE.slots.belowTool = '1111111111';
    expect((await slot('belowTool')).trim()).toBe('');
  });

  it('renders nothing for a slot without an id', async () => {
    Object.assign(ADSENSE, { client: CLIENT, slots: { belowTool: '1111111111', pageEnd: '', inArticle: '' } });
    expect((await slot('pageEnd')).trim()).toBe('');
  });

  it('renders a labelled frame that keeps 280 px for the ad unit, and asks for an ad', async () => {
    Object.assign(ADSENSE, { client: CLIENT, slots: { belowTool: '', pageEnd: '2222222222', inArticle: '' } });
    const html = await slot('pageEnd');
    const frame = /<aside\b[^>]*aria-label="Advertisement"[^>]*>([\s\S]*)<\/aside>/.exec(html)?.[1];
    expect(frame).toBeDefined();
    expect(frame).toMatch(/<div\b[^>]*style="[^"]*min-height: ?280px[^"]*"[^>]*>\s*<ins\b/);
    const ins = /<ins\b[^>]*>/.exec(frame!)![0];
    expect(ins).toMatch(/class="adsbygoogle"/);
    expect(ins).toMatch(new RegExp(`data-ad-client="${CLIENT}"`));
    expect(ins).toMatch(/data-ad-slot="2222222222"/);
    expect(frame).toContain('(adsbygoogle = window.adsbygoogle || []).push({})');
  });

  it('refuses a publisher id that is not one, so a typo stops the build instead of the ads', async () => {
    Object.assign(ADSENSE, { client: 'pub-1234567890123456', slots: { belowTool: '1111111111', pageEnd: '', inArticle: '' } });
    await expect(slot('belowTool')).rejects.toThrow(/ca-pub-/);
  });
});

describe('Base', () => {
  it("loads Google's ad script only when AdSense is set up", async () => {
    expect(await page()).not.toContain('googlesyndication');
    ADSENSE.client = CLIENT;
    const head = /<head>([\s\S]*)<\/head>/.exec(await page())![1]!;
    expect(head).toMatch(new RegExp(`<script\\b[^>]*async[^>]*src="https://pagead2\\.googlesyndication\\.com/pagead/js/adsbygoogle\\.js\\?client=${CLIENT}"`));
  });
});

describe('ads.txt', () => {
  const body = async () => (await adsTxt({} as Parameters<typeof adsTxt>[0])).text();

  it('names the publisher without the ca- prefix', async () => {
    ADSENSE.client = CLIENT;
    expect(await body()).toBe('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
  });

  it('is one comment line while AdSense is not set up', async () => {
    expect(await body()).toMatch(/^# [^\n]+\n$/);
  });
});
