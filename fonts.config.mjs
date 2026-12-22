import { fontProviders } from 'astro/config';

/** The letters each file holds, as Fontsource splits them. The second is fetched only for names such as Dvořák. */
const LATIN = ['U+0000-00FF', 'U+0131', 'U+0152-0153', 'U+02BB-02BC', 'U+02C6', 'U+02DA', 'U+02DC', 'U+0304', 'U+0308', 'U+0329', 'U+2000-206F', 'U+20AC', 'U+2122', 'U+2191', 'U+2193', 'U+2212', 'U+2215', 'U+FEFF', 'U+FFFD'];
const LATIN_EXT = ['U+0100-02BA', 'U+02BD-02C5', 'U+02C7-02CC', 'U+02CE-02D7', 'U+02DD-02FF', 'U+0304', 'U+0308', 'U+0329', 'U+1D00-1DBF', 'U+1E00-1E9F', 'U+1EF2-1EFF', 'U+2020', 'U+20A0-20AB', 'U+20AD-20C0', 'U+2113', 'U+2C60-2C7F', 'U+A720-A7FF'];

/** One file of a variable font, from its Fontsource package. */
const family = (name, cssVariable, file, weight, unicodeRange, fallbacks) => ({
  provider: fontProviders.local(),
  name,
  cssVariable,
  fallbacks,
  options: { variants: [{ src: [file], weight, style: 'normal', unicodeRange }] },
});

const literata = (subset) => `@fontsource-variable/literata/files/literata-${subset}-wght-normal.woff2`;
const atkinson = (subset) => `@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-${subset}-wght-normal.woff2`;

/**
 * The site's two typefaces, served from the site itself: Literata for what is read, Atkinson Hyperlegible Next for what is
 * used. Each has a second family for rarer letters, so that only the first is preloaded (src/layouts/Base.astro).
 */
export const FONTS = [
  family('Literata', '--font-literata', literata('latin'), '200 900', LATIN, ['Georgia', 'serif']),
  family('Literata Ext', '--font-literata-ext', literata('latin-ext'), '200 900', LATIN_EXT, []),
  family('Atkinson Hyperlegible Next', '--font-atkinson', atkinson('latin'), '200 800', LATIN, ['Verdana', 'sans-serif']),
  family('Atkinson Hyperlegible Next Ext', '--font-atkinson-ext', atkinson('latin-ext'), '200 800', LATIN_EXT, []),
];
