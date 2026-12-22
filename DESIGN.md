# Design

Direction: **the page you're on is the open book**. A picture like a book print runs along the top of every page: a big sky, with the sun going down in the fold of an open book. The lower edge of the picture is the edge of the book's two pages, and the site goes on below it as those pages, in two columns with the shade of the fold between them. On the converter pages someone lies on the book with headphones on, and the birds in the sky spell "listen".

The type is Literata with Atkinson Hyperlegible. There is one strong blue, the buttons are round, and the spoken sentence is marked in yellow. The picture and the page are one thing, the voices can be heard on the front page before anything is opened, and the sky follows the time of day.

## Principles

- The book is the one bold thing. What lies on its pages stays quiet: space, the fold and thin rules, with no cards or boxes around sections.
- A left page and a right page, each with one job. Below 900px the right page goes under the left one.

  | Where | Left page | Right page |
  |---|---|---|
  | Converter, nothing opened | The headline and the file button | The voices |
  | A book opened | The book and its chapters | What will be read |
  | Making the audiobook | The book and its progress | The player |
  | Pages to read | The title and the contents | The text |

- Literata for words you read: headings, the book's own text, the first lines of an article. Atkinson Hyperlegible for everything you use, and for running text.
- Yellow means "here": the sentence being spoken, the heading a link led to, the text you selected.
- What the PDF reader leaves out is struck through in blue, with what it was beside it ("running header", "page number").
- Ads sit in plainly labelled frames outside the tool and the player, and reserve their height so nothing moves.
- Motion only answers an action, such as the picture drawing back when a book is opened. The one thing that moves by itself is the light: a page left open fades into the next theme. Nothing moves under `prefers-reduced-motion`.

## The pictures

`scripts/make-pictures.mjs` draws them, from the shapes in `scripts/pictures/`, and saves them in `src/assets/pictures/`. The same input always gives the same picture. To change one, change the script and run it again.

| Picture | Where | Files |
|---|---|---|
| Wide | Converter pages from 760px | 1920 and 3840px |
| Phone | Converter pages below 760px | 960 and 2400px |
| Strip, without the listener | Every other page, and the converter once a book is open | 1920 and 3840px |

Each comes by day, at sunset and by night. The shapes are the same, and the light isn't. By day the sun stands in the fold and birds fly out of the book. At sunset it's larger, red and half sunk, its light reaches further, the clouds turn pink and the first few stars are out, high up and away from it. At night the moon stands there and the letters turn into stars.

They are see-through below the edge of the pages, so the paper in the picture is the paper of the site. The print in them is the opening of two of Aesop's fables, and its margins are the margins of the columns below. A little of the sky's own blue lies behind the header, which keeps its white text at 4.5:1 or better (a test measures it at 26 widths, from 320 to 2560px).

The footer starts with the same curve, with two more leaves showing under it.

## Themes

The site follows the day. The clock of the visitor's own device picks the theme, so nothing asks where they are.

| Theme | From | Look |
|---|---|---|
| Day | 6:00 | Near-white pages, navy text, one strong blue, the sun in the fold |
| Sunset | 17:00 | Plum pages, cream text, amber buttons, a red sun half sunk in the fold |
| Night | 20:00 | Navy pages, pale text, light blue buttons, the moon in the fold |

`src/lib/site/theme.ts` has the hours. A script in the `<head>` (`ThemeHead.astro`) puts the theme on `<html>` as `data-theme` before anything is painted, and `global.css` has a block of colours for each. All three pictures are in the page, but only the one that shows is downloaded. Without JavaScript the device's light or dark setting decides between day and night.

A page that's left open looks at the clock every minute, and whenever its tab comes to the front (`ThemePicker.astro`). It fetches the new picture first and then fades over 0.6 s, so everything changes at once.

Whoever wants one theme all day picks it in the footer. The browser keeps the pick (`theme` in `localStorage`) until "Follow the time of day" is picked again. On paper every page has the colours of the day.

## Colour

Every text colour is at least 4.5:1 on every background it is used on, in all three themes (measured: the lowest pair is 5.7:1). Control borders are at least 3:1 (lowest: 3.6:1).

| Token | Day | Sunset | Night | Role |
|---|---|---|---|---|
| `--paper` | `#FBFAF7` | `#32143C` | `#0E1530` | The pages of the book: the background of everything |
| `--surface` | `#FFFFFF` | `#46214F` | `#18214A` | Inputs, and the bar with the settings |
| `--sunken` | `#F1F0EC` | `#3D1A47` | `#141C40` | Notices, ad frames, a row under the pointer |
| `--tint` | `#E8EDFB` | `#612F60` | `#223070` | What is picked, buttons under the pointer, parts still to be made |
| `--ink` | `#14192B` | `#FFF0E4` | `#ECEFFB` | Text and headings |
| `--ink-muted` | `#4B5166` | `#E2BBC4` | `#AEB8DB` | Secondary text, struck-through lines |
| `--rule` | `#E1E0DB` | `#5A315C` | `#2A3566` | Dividers (decorative only) |
| `--control` | `#7C8499` | `#B384AB` | `#7883B4` | Borders of inputs, selects and checkboxes |
| `--primary` | `#2149BE` | `#FFB26B` | `#A9BEFF` | Buttons, links, progress, ticks, the focus ring |
| `--primary-hover` | `#1A3A9A` | `#FFCA94` | `#C5D3FF` | The same under the pointer |
| `--on-primary` | `#FFFFFF` | `#32143C` | `#0E1530` | Text and icons on `--primary` |
| `--highlight` / `--on-highlight` | `#FCE38A` / `#14192B` | `#7A4212` / `#FFEFC9` | `#5B4A10` / `#FFF4CF` | "Here": see above |
| `--sky` | `#1B3C9C` | `#3A1C5C` | `#0A1130` | Under the picture until it arrives, and behind the header |
| `--desk` / `--on-desk` / `--on-desk-muted` | `#14245F` / `#FFFFFF` / `#C9D4F4` | `#200C2A` / `#FFF0E4` / `#E2BBC4` | `#080D22` / `#ECEFFB` / `#AEB8DB` | The footer |
| `--warning-bg` / `--warning-ink` | `#FFF1CC` / `#674600` | `#523010` / `#FFD489` | `#33290C` / `#F5D27C` | Warnings (long book, other language, low space) |
| `--error-bg` / `--error-ink` | `#FDE9E4` / `#A32A16` | `#5A1A2C` / `#FFB9AE` | `#3B1A1C` / `#FFB3A4` | Refusals and failures |

## Typography

Both typefaces are open and served from the site itself, so no font host learns who visits (`fonts.config.mjs`). Each comes as one variable file for ordinary English, which is preloaded, and a second for rarer letters, fetched only when a page needs one.

- `--font-read`: **Literata**, drawn for reading books on screens. 600 for headings, 400 for text.
- `--font-ui`: **Atkinson Hyperlegible Next**, whose letters are hard to mix up. 400 and 600.

| Token | Size | Use |
|---|---|---|
| `--step--2` | 0.8125rem (13px) | Ad label, labels of left-out lines |
| `--step--1` | 0.9375rem (15px) | Field labels, hints, chapter lengths, footer |
| `--step-0` | 1.0625rem (17px) | Body |
| `--step-1` | 1.25rem (20px) | h3 on pages, the chapter in the player |
| `--step-2` | 1.5rem (24px) | Headings in the tool, the book's title field |
| `--step-3` | 1.875rem (30px) | h2 on converter pages |
| `--step-4` | 2.25rem (36px) | The book's title while it's being made |
| `--step-5` | 2.75rem (44px) | h1 (40px below 900px, 34px below 480px) |

The sample line the voices speak is 26px, the book's text in the preview 19px. Headings use sentence case and balanced lines.

## Spacing and layout

A 4-based scale: `--space-1` 4px, `--space-2` 8px, `--space-3` 12px, `--space-4` 16px, `--space-5` 24px, `--space-6` 32px, `--space-7` 48px, `--space-8` 64px, `--space-9` 96px.

- `.wrap`: 69.5rem wide at most, with 32px at the sides (`--side`; 16px below 480px).
- `.spread`: the two pages, equally wide, with a gutter of 7.5rem. `.fold` adds the shade between them.
- A line of running text has about 55 characters.
- On a touch screen, buttons, fields, rows and voices are at least 44px tall, and the links in the footer 34px.

## Shape and depth

- `--radius-s` 4px: covers. `--radius-m` 10px: text fields, notices, rows. `--radius-l` 20px: the bar. `--radius-pill`: buttons, selects, voices.
- One shadow, `--shadow-lift`: for what lies on the page, which is only the cover and the bar.
- Focus: a 3px outline in `--primary`, 3px away, for every control. White in the header, light in the footer.

## Components

- **Header**: white, on the picture. The mark (a book with the sun in its fold) and the name in Literata; PDF, EPUB, Voices, Guides. Below 720px PDF and EPUB go, since they'd lie on the light around the sun and the footer has them. Below 346px the mark goes too.
- **Buttons**: pills, 44px tall, 56px for the one that matters most. Primary is filled, secondary outlined, quiet has no border. A button inside a sentence looks like a link (`.btn-text`).
- **Play button**: a filled circle, 56px, 48px in the list of voices and 72px in the player.
- **File button**: "Choose a file". A file can also be dropped anywhere on the page, which then fades behind a dashed frame and "Drop it to open it".
- **Voices** on the front page: the sample line set like a page of the book, a play button and the nine names. The one picked there is the one the converter starts with.
- **Bar**: voice, speed, format, the estimate and "Make audiobook", floating at the foot of the window while a book is open. What has the focus never ends up behind it, and the page stays put while the focus moves through it. Below 1100px the button goes under the settings. Below 860px only the button and the estimate stay in reach, and the settings scroll with the page. In a window 520px tall or lower nothing floats.
- **Chapters**: rows 48px tall with a drawn checkbox, the name (600 when ticked) and its length.
- **Switch**: "Show what was left out".
- **Progress**: a 14px track with one cell for each part: done in `--primary`, the one being made at 45%, the rest `--tint`. A real `<progress>` carries the value for screen readers.
- **Notice**: a tinted panel with an icon and one or two sentences, in grey, amber or red. A red one has `role="alert"`.
- **Contents**: on pages to read, the page's own headings stay beside the text as it scrolls.
- **Ad frame**: an `aside` labelled "Advertisement", 280px tall at least, in `--sunken`.
- **Footer**: the desk under the book, with every page of the site in three groups. The theme is picked here, under the site's name: Follow the time of day, Day, Sunset or Night.

## Icons

Drawn inline as SVG on a 24px grid, in `currentColor`: play, pause, stop, info, warning, alert. No emoji and no stock photos.
