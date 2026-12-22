// Draws the pictures at the top of the pages, by day, at sunset and by night, and saves them as src/assets/pictures/<name>.webp.
// Run it after a change to scripts/pictures/ or to the compositions below:
//   node scripts/make-pictures.mjs            all of them
//   node scripts/make-pictures.mjs phone      those whose name starts with "phone"
// The same input always gives the same picture: every random choice comes from a seed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const OUT = new URL('../src/assets/pictures/', import.meta.url);
const read = (path) => readFileSync(new URL(path, import.meta.url));

const FULL_CLOUD = [[-0.95, 0.02, 0.3], [-0.6, -0.2, 0.4], [-0.12, -0.44, 0.5], [0.36, -0.26, 0.44], [0.82, -0.06, 0.34], [1.22, 0.02, 0.2]];
const SMALL_CLOUD = [[-0.8, 0, 0.2], [-0.42, -0.12, 0.3], [0.02, -0.2, 0.34], [0.45, -0.06, 0.26], [0.8, 0, 0.16]];

/** Aesop, in George Fyler Townsend's 1867 translation, like the sample book. */
const text = {
  left: {
    body: 'A hare one day ridiculed the short feet and slow pace of the tortoise, who replied, laughing: “Though you be swift as the wind, I will beat you in a race.” The hare, believing her assertion to be simply impossible, assented to the proposal; and they agreed that the fox should choose the course and fix the goal. On the day appointed for the race the two started together.',
  },
  right: {
    heading: 'The Fox and the Grapes',
    body: 'A famished fox saw some clusters of ripe black grapes hanging from a trellised vine. She resorted to all her tricks to get at them, but wearied herself in vain, for she could not reach them. At last she turned away, hiding her disappointment and saying: “The grapes are sour, and not ripe as I thought.”',
  },
};

// The tall picture on converter pages. The lines of print keep the margins of the two columns under them (src/styles/global.css).
const wide = {
  width: 1920, height: 396, gutter: 960, base: 312, rise: 70, pageWidth: 760, reach: 900, discRadius: 42, discLift: 56,
  margin: { inner: 60, outer: 556 }, firstLine: 30, fontPx: 13, fade: [0.66, 0.5, 0.33, 0.17], wobble: 1.4, stars: 180, text,
  figure: { x: 1198, scale: 0.86, sink: 1.5 },
  clouds: [
    { x: 454, y: 268, size: 96, lobes: FULL_CLOUD }, { x: 692, y: 128, size: 46, lobes: SMALL_CLOUD },
    { x: 1540, y: 262, size: 88, lobes: FULL_CLOUD }, { x: 1358, y: 118, size: 40, lobes: SMALL_CLOUD }, { x: 92, y: 200, size: 56, lobes: SMALL_CLOUD },
  ],
  flock: { word: 'listen', path: [[1225, 178], [1188, 96], [1090, 112], [800, 172]], from: 0.05, turn: 0.52, px: 15, sway: 2.5, count: 9, spread: 70, apart: 34, size: 1 },
};
// The same for phones and tablets, which show the middle of it.
const phone = {
  ...wide, width: 960, height: 312, gutter: 392, base: 250, rise: 56, pageWidth: 560, reach: 560, discRadius: 32, discLift: 42,
  margin: { inner: 34, outer: 300 }, firstLine: 25, fontPx: 11.5, fade: [0.62, 0.44, 0.26, 0.12], stars: 70,
  figure: { x: 548, scale: 0.72, sink: 1.2 },
  clouds: [
    { x: 134, y: 222, size: 70, lobes: FULL_CLOUD }, { x: 322, y: 104, size: 30, lobes: SMALL_CLOUD },
    { x: 786, y: 220, size: 66, lobes: FULL_CLOUD },
  ],
  flock: { word: 'listen', path: [[572, 138], [544, 78], [474, 88], [300, 146]], from: 0.05, turn: 0.56, px: 13, sway: 2, count: 5, spread: 44, apart: 26, size: 0.8 },
};
// The strip on every other page, and on a converter page once a book is open.
const strip = {
  ...wide, height: 150, base: 142, rise: 40, reach: 330, discRadius: 20, discLift: 28, text: undefined, figure: undefined, stars: 80,
  clouds: [{ x: 490, y: 126, size: 54, lobes: FULL_CLOUD }, { x: 1470, y: 124, size: 48, lobes: FULL_CLOUD }],
  flock: { word: '', path: [[1140, 92], [1100, 66], [1040, 74], [800, 92]], from: 0, turn: 0.1, px: 12, sway: 0, count: 5, spread: 26, apart: 30, size: 0.8 },
};

// At sunset the sun is larger and half sunk in the fold, and its light reaches further.
const sunset = {
  wide: { discLift: 36, discRadius: 50, reach: 1080 },
  phone: { discLift: 28, discRadius: 38, reach: 660 },
  strip: { discLift: 20, discRadius: 24, reach: 400 },
};

const only = process.argv[2] ?? '';
const jobs = [];
for (const [name, scene, scales] of [['wide', wide, [1, 2]], ['phone', phone, [1, 2.5]], ['strip', strip, [1, 2]]]) {
  for (const theme of ['day', 'sunset', 'night']) {
    const options = { ...scene, ...(theme === 'sunset' && sunset[name]), theme };
    for (const scale of scales) jobs.push({ file: `${name}-${theme}-${Math.round(scene.width * scale)}.webp`, options: { ...options, scale } });
  }
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const literata = read('../node_modules/@fontsource-variable/literata/files/literata-latin-wght-normal.woff2').toString('base64');
await Promise.all(
  jobs.filter(({ file }) => file.startsWith(only)).map(async ({ file, options }) => {
    const page = await browser.newPage();
    page.on('pageerror', (error) => console.error(file, error));
    for (const script of ['scene.js', 'listener.js']) await page.addScriptTag({ content: read(`pictures/${script}`).toString() });
    const webp = await page.evaluate(async ({ options, literata }) => {
      const font = new FontFace('Literata', `url(data:font/woff2;base64,${literata})`, { weight: '200 900' });
      document.fonts.add(await font.load());
      const blob = await new Promise((resolve) => drawScene(options).toBlob(resolve, 'image/webp', options.scale > 1 ? 0.72 : 0.84));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(binary);
    }, { options, literata });
    const bytes = Buffer.from(webp, 'base64');
    writeFileSync(new URL(file, OUT), bytes);
    console.log(`${file}: ${Math.round(bytes.length / 1000)} kB`);
    await page.close();
  }),
);
await browser.close();
