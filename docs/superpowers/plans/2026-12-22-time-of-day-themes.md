# Themes by the time of day: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The site is light by day, a sunset in the evening and dark at night, by the visitor's own clock, with a choice of theme in the footer.

**Architecture:** `data-theme` on `<html>` is `day`, `sunset` or `night`. An inline script in the `<head>` sets it before the first paint; a module script in the footer keeps it right while the page is open and runs the choice. `global.css` has one block of colours for each theme, and each block also says which of the three pictures shows.

**Tech Stack:** Astro 7.5, TypeScript, plain CSS custom properties, the View Transitions API for the fade, Vitest, Playwright with Chromium.

**Spec:** `docs/superpowers/specs/2026-12-22-time-of-day-themes-design.md`

## Global Constraints

- Day is 6:00 to 16:59, sunset 17:00 to 19:59, night 20:00 to 5:59, by `new Date().getHours()` in the browser.
- Day and night don't change by a pixel, apart from the choice in the footer. The six new pictures are added; the twelve old files stay byte for byte.
- Text is at least 4.5:1 on what it lies on and borders of controls 3:1, in all three themes.
- The page talks only to its own origin, Hugging Face and Google's ad servers. No cookies. Nothing is stored until a theme is picked.
- No new dependency.
- Tests give the same result at any hour of the day.
- Nothing is pushed, merged or deployed without the owner's say-so. Commit only the task's own files.

## Review Focus

- A visitor in another time zone: their own clock counts, not the server's or the builder's. (Task 2)
- A page left open for hours, in the background or asleep, with a book open: the right theme when it's looked at again, and the book as it was. (Task 3)
- No connection, or a slow one, at the moment of the change: the page changes within about a second, with its picture or without. (Task 3)
- A browser that allows no storage, or that holds an unknown word under `theme`: the clock decides, and a pick still works on that page. (Task 4)
- A pick on another page or tab, then Back: the page shows that pick, and so does its menu. (Task 4)

---

### Task 1: The sunset pictures

**Files:**
- Modify: `scripts/make-pictures.mjs`, `scripts/pictures/scene.js`, `scripts/pictures/listener.js`
- Create: `src/assets/pictures/{wide,strip}-sunset-{1920,3840}.webp`, `src/assets/pictures/phone-sunset-{960,2400}.webp`

**Interfaces:**
- Produces: the six files, named like their neighbours, for Task 2.

- [ ] **Step 1: Give `THEMES` in `scene.js` a `sunset` entry**, and move what now asks `theme === 'night'` or `'day'` into the entries: `edge` (weight and strength of the line along the pages), `stars` (the share of `options.stars` that is out), `calm` (how far from the sun, as a share of `reach`, the first star stands), `moonlight`, and whether the flock is `birds`.

```js
sunset: {
  inks: ['#3a1c5c', '#57297a', '#8c3581', '#c9486f', '#ee6b50', '#fb964a', '#ffc05c', '#ffdc92'],
  at: [0, 0.19, 0.35, 0.49, 0.62, 0.74, 0.86, 0.95],
  disc: '#ee4423', discEdge: '#ffe3ab', cloud: '#ffb497', cloudShade: '#b9527f',
  ink: '#1c0828', page: '#32143c', speck: '#ffd3bd', mark: '#f3bfb0', flock: '#2a1040',
}
```

The line along the pages is 1.5 wide at 0.9, as at night. The stars: 22% of night's, in the upper 62% of their sky, none within `0.55 * reach` of the fold sideways.

- [ ] **Step 2: Give `listener.js` a palette for sunset** beside the other two.

```js
{ ink: '#240d36', trousers: '#40296f', lit: '#f59f86', top: '#e0432c', topLit: '#ffc389', skin: '#9a5336', skinLit: '#f3a16b', hair: '#1f0d33', curl: '#8d58a3', phones: '#ffcf57', phonesDark: '#d98f12', shoe: '#fff3e8', sock: '#ffcf57', cover: '#ffcf57', leaf: '#fff3e8' }
```

- [ ] **Step 3: Draw the third theme in `make-pictures.mjs`**, with the sun lower and larger and its light reaching further: `discLift`, `discRadius`, `reach` are 36, 50, 1080 for `wide`, 28, 38, 660 for `phone` and 20, 24, 400 for `strip`.
- [ ] **Step 4: Run `node scripts/make-pictures.mjs`.** Expected: 18 files, and `git status` shows six new ones and no change to the other twelve.
- [ ] **Step 5: Compare with the approved picture**: draw `wide`, `phone` and `strip` with the finished scripts at the size and quality of the approved ones. Expected: the same bytes.
- [ ] **Step 6: Commit** the scripts, the six files and the pictures section of `DESIGN.md`: `feat: draw the pictures at sunset`.

---

### Task 2: The clock picks the theme

**Files:**
- Create: `src/lib/site/theme.ts`, `src/lib/site/pictures.ts`, `src/components/ThemeHead.astro`, `e2e/pick-theme.ts`, `e2e/theme.pages.spec.ts`, `tests/site/theme.test.ts`
- Modify: `src/layouts/Base.astro`, `src/components/SitePicture.astro`, `src/styles/global.css`, `playwright.config.ts`, `DESIGN.md`, `README.md`
- Test: the two new ones, and `e2e/{look,site,content,converter}.pages.spec.ts`, which now go through three themes

**Interfaces:**
- Produces, in `theme.ts`: `THEMES: readonly ['day', 'sunset', 'night']`, `type Theme`, `THEME_KEY = 'theme'`, `SKY: Record<Theme, string>` (each theme's `--sky`, for the browser's own bar), `isTheme(value: unknown): value is Theme`, `themeAt(hour: number): Theme`.
- Produces, in `pictures.ts`: `topPicture(name: 'scene' | 'strip', theme: Theme): { wide: Candidates; phone?: Candidates }` with `interface Candidates { files: ImageMetadata[]; srcset: string; sizes: string }`, and `PHONE = '(max-width: 759px)'`.
- Produces, in the page: `data-theme` on `<html>`; `<picture class="day|sunset|night">` inside `.picture`; `--by-day`, `--by-sunset`, `--by-night` (`block` or `none`).
- Produces, for tests: `pickTheme(page: Page, theme: Theme): Promise<void>`, which makes every later page load one by a visitor who picked that theme.

- [ ] **Step 1: Write the failing unit test**: `themeAt` gives night for 0 to 5, day for 6 to 16, sunset for 17 to 19 and night for 20 to 23.
- [ ] **Step 2: Write the failing page tests** in `e2e/theme.pages.spec.ts`. They start with empty storage, in `Asia/Kolkata`.

```ts
for (const [time, theme] of [['05:59', 'night'], ['06:00', 'day'], ['16:59', 'day'], ['17:00', 'sunset'], ['19:59', 'sunset'], ['20:00', 'night']] as const) {
  test(`is ${theme} at ${time}`, …);           // data-theme, the page's colour, the browser's bar, the picture's file name
}
test('goes by the clock where the visitor is', …);                     // 17:30 in Kolkata is 7:00 in New York: day
test('doesn’t go by the device’s light or dark setting', …);           // dark device, 10:00: day, and color-scheme is light
test('has its theme before there is anything to show', …);             // data-theme is set when <body> appears
test('downloads the pictures of one theme only', …);                   // every .webp asked for is a sunset one
test('asks for the picture on top before the styles have come', …);    // the stylesheets are held back until it's asked for
test('goes by the device’s setting without JavaScript', …);            // dark: every custom property equals night's; light: day's
```

- [ ] **Step 3: Run both.** Expected: the unit test can't find `theme.ts`; every page test fails on `data-theme`, except the one without JavaScript.
- [ ] **Step 4: Write `theme.ts` and `pictures.ts`.**
- [ ] **Step 5: Write `ThemeHead.astro`**, with the prop `scene: 'book' | 'strip'`: the `color-scheme` and the two `theme-color` metas that `Base.astro` has now, and the inline script. In this order it takes the theme kept under `THEME_KEY` if it's one of the three, or else the one for the hour; sets `data-theme`; writes `SKY[theme]` into both `theme-color` metas; and adds a `<link rel="preload" as="image">` with high priority for the first picture (two links with opposite `media` for `scene`, which has a phone version). Reading storage may throw. `Base.astro` puts it right after the viewport.
- [ ] **Step 6: Turn `SitePicture.astro` to three `<picture>`s per scene**, all lazy, shown by `display: var(--by-day)` and so on. The first scene keeps `fetchpriority="high"`.
- [ ] **Step 7: Write the blocks in `global.css`**: day on `:root` with `color-scheme: light`, then `:root[data-theme='sunset']` and `:root[data-theme='night']` with `color-scheme: dark`, then night's values again on `:root:not([data-theme])` under `prefers-color-scheme: dark`.
- [ ] **Step 8: Pin the other page tests to a theme.** `playwright.config.ts` gives the `pages` project a `storageState` with `theme` = `day`. The tests that went through light and dark go through `THEMES` with `pickTheme`: the picture on top, the header's contrast at 26 widths, and accessibility on every page and with a book open.
- [ ] **Step 9: Run `npm run check`, `npx vitest run` and all page tests.** Expected: all pass.
- [ ] **Step 10: Commit** with the colours and a "Themes" section in `DESIGN.md`: `feat: pick the theme by the time of day`.

---

### Task 3: A page that's left open

**Files:**
- Create: `src/components/ThemePicker.astro` (its script; the menu comes in Task 4)
- Modify: `src/components/SiteFooter.astro`, `src/styles/global.css`, `DESIGN.md`, `docs/device-checklist.md`
- Test: `e2e/theme.pages.spec.ts`

**Interfaces:**
- Consumes: Task 2's `theme.ts`, `data-theme` and the classes of the `<picture>`s.
- Produces: `follow(): Promise<void>` inside the script, which shows the theme that's wanted now. Task 4 calls it after a pick.

- [ ] **Step 1: Write the failing tests.**

```ts
test('turns to sunset at five and to night at eight while the page is open', …);   // clock.install at 16:59, fastForward a minute, then three hours
test('is right as soon as the tab is looked at again', …);                          // the clock jumps, then visibilitychange, with no minute passing
test('leaves an open book as it is', …);                                            // a typed title survives, and the strip on top is sunset's
test('fades, but not for people who ask for less motion', …);                       // startViewTransition runs once, or never with reducedMotion
test('changes without its picture when that doesn’t come', …);                      // the night pictures never answer
```

- [ ] **Step 2: Run them.** Expected: the theme stays what it was at the start.
- [ ] **Step 3: Write `follow`.** It does nothing when the theme is right. Otherwise it makes the new theme's pictures load (`loading = 'eager'`, then `decode()`), waits for them for a second at most, checks that this theme is still the one wanted, and sets `data-theme` and the `theme-color` metas inside `document.startViewTransition` (or straight away when that's missing, the page is hidden or less motion is asked for). It runs at the start, every 60 s, on `visibilitychange` and on `pageshow`.
- [ ] **Step 4: Set the length of the fade in `global.css`**: `animation-duration: 0.6s` on `::view-transition-old(root)` and `::view-transition-new(root)`.
- [ ] **Step 5: Run the file.** Expected: all pass.
- [ ] **Step 6: Commit**, with the motion principle in `DESIGN.md` and the lines for other browsers in the checklist: `feat: change the theme while a page is open`.

---

### Task 4: The choice in the footer

**Files:**
- Modify: `src/components/ThemePicker.astro`, `src/components/SiteFooter.astro`, `src/pages/privacy.md`, `DESIGN.md`
- Test: `e2e/theme.pages.spec.ts`

**Interfaces:**
- Consumes: `follow()` from Task 3; `THEME_KEY` and `isTheme` from Task 2.

- [ ] **Step 1: Write the failing tests.**

```ts
test('a theme picked in the footer holds on every page, until it follows the time again', …);  // 10:00, Night, then /faq, then Follow the time of day: day, and nothing stored
test('a pick works on the page when the browser keeps nothing', …);     // localStorage throws; the pick outlives the next minute
test('a stored theme it doesn’t know counts for nothing', …);           // "toString": day at 10:00, and the menu says Follow the time of day
test('shows a theme picked on another page', …);                        // a second page in the same context, then pageshow
test('isn’t offered without JavaScript', …);
```

- [ ] **Step 2: Run them.** Expected: there is no field labelled "Theme".
- [ ] **Step 3: Write the menu**: a `<label>` "Theme" and a `<select>` with "Follow the time of day" (value `''`), "Day", "Sunset" and "Night", in the first column of the footer under "Free to use…". A pill in the footer's colours, 44px tall on a touch screen, hidden without `data-theme`. A pick is stored (or the key removed for `''`), and kept in a variable when the browser refuses. `follow` also sets the menu to what is stored.
- [ ] **Step 4: Run the file.** Expected: all pass.
- [ ] **Step 5: Say it on the privacy page**, in "What's kept in your browser": "The theme, if you pick one at the foot of a page."
- [ ] **Step 6: Commit**: `feat: let visitors pick a theme`.

---

## Before it's finished

- [ ] `npm run check`, `npx vitest run`, all page tests and `npm run test:convert` pass.
- [ ] Photographs of the front page, a page to read and an open book, by day and at night, on a computer and on a phone, are the same pixels as before this plan, with the footer left out.
- [ ] Every kind of page is looked at in the sunset theme, on a computer and on a phone, in each state of the converter.
- [ ] One review of the whole diff against the spec, with the lines of the Review Focus in hand.
