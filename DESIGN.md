# Design

Direction: **proof marks**. The site reads a book aloud and, for PDFs, leaves out what a person reading aloud would skip: running headers, page numbers, footnotes. The design shows that edit the way an editor would, as blue-pencil strike-throughs with a small note in the margin. Everything else stays quiet: white paper, a sturdy book serif for reading, a humanist sans for controls, and one bottle-green for actions.

UXKIN was not connected, so this direction comes from the spec, the subject and general practice, not from a comparison of real sites. The mockup is `docs/mockup/index.html`.

## Principles

- Serif for words you read: page headings, the book's own text, articles. Sans for the controls you use: buttons, labels, notices, navigation.
- Proof marks are the one bold thing. They appear in "What will be read" and in the small page beside the home headline, nowhere else.
- Left-aligned, one column for the tool. Panels are separated by space and rules, not stacked cards.
- Ads sit in plainly labelled frames outside the tool and the player, and reserve their height so nothing moves.
- Motion only answers an action (a file dragged over, a part finishing) and stops under `prefers-reduced-motion`.

## Colour

Every text colour is at least 4.5:1 on every background it is used on, in both themes (measured: the lowest pair is 5.5:1). Control borders are at least 3:1 against their background.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--paper` | `#FBFBF9` | `#13171B` | Page background |
| `--surface` | `#FFFFFF` | `#1A1F25` | The tool, the drop zone, the preview page, inputs |
| `--sunken` | `#F0F2EF` | `#222830` | Ad frames, the progress track, list hover |
| `--tint` | `#E5EFE9` | `#1E3229` | Drag-over, selected rows, finished-part ticks' background |
| `--ink` | `#1C2127` | `#E6E8EB` | Body text and headings |
| `--ink-muted` | `#4D5560` | `#ACB4BE` | Secondary text, struck-through lines, captions |
| `--rule` | `#CDD2CC` | `#333A43` | Dividers (decorative only) |
| `--control` | `#78808A` | `#6F7882` | Borders of inputs, selects, checkboxes, the drop zone |
| `--primary` | `#1F5C46` | `#78C59C` | Primary buttons, links, progress fill, ticked boxes |
| `--primary-hover` | `#174836` | `#93D4B1` | Hover and pressed state of the above |
| `--on-primary` | `#FFFFFF` | `#0D241A` | Text and icons on `--primary` |
| `--mark` | `#2E5BB0` | `#93B4F0` | Proof marks (strike line and margin label) and the focus ring |
| `--warning-bg` / `--warning-ink` | `#FFF4D8` / `#6E4A00` | `#2A2312` / `#F0C870` | Warnings (long book, other language, low space) |
| `--error-bg` / `--error-ink` | `#FCEAE8` / `#9E2A21` | `#2E1917` / `#F2A39A` | Refusals and failures |

Success uses `--primary`. Dark mode follows `prefers-color-scheme`.

## Typography

No web fonts and no font hosts: both stacks use fonts already on the visitor's system.

- `--font-read`: `Charter, 'Bitstream Charter', 'Sitka Text', Cambria, Georgia, serif`. Headings, the book text in the preview, articles. Weights 400 and 700.
- `--font-ui`: `Seravek, 'Gill Sans Nova', Ubuntu, Calibri, 'DejaVu Sans', source-sans-pro, sans-serif`. Everything you click or that reports state. Weights 400 and 600 (600 falls back to bold where a family has no semibold).

| Token | Size | Line height | Use |
|---|---|---|---|
| `--step--2` | 0.8125rem (13px) | 1.4 | Ad label, proof-mark labels |
| `--step--1` | 0.9375rem (15px) | 1.45 | Secondary text, field labels, footer |
| `--step-0` | 1.0625rem (17px) | 1.55 sans, 1.65 serif | Body |
| `--step-1` | 1.25rem (20px) | 1.4 | Tagline, estimate, drop-zone title |
| `--step-2` | 1.5rem (24px) | 1.3 | h3, the book title field |
| `--step-3` | 1.875rem (30px) | 1.2 | h2 |
| `--step-4` | 2.375rem (38px) | 1.15 | h1 on content pages |
| `--step-5` | 3rem (48px) | 1.08 | h1 on converter pages (2.125rem on phones) |

Article text runs 38rem wide, about 68 characters a line. Headings use sentence case.

## Spacing and layout

A 4-based scale: `--space-1` 4px, `--space-2` 8px, `--space-3` 12px, `--space-4` 16px, `--space-5` 24px, `--space-6` 32px, `--space-7` 48px, `--space-8` 64px, `--space-9` 96px.

- Page content: 64rem wide at most, with 32px gutters (16px under 480px).
- Sections: 64px apart on desktop, 48px on phones.
- Touch targets: at least 44px tall.

## Shape and depth

- `--radius-s` 3px: checkboxes, labels, part ticks.
- `--radius-m` 6px: buttons, inputs, selects, notices, ad frames.
- `--radius-l` 12px: the drop zone, the preview page, the player bar.
- One shadow, `--shadow-page`: `0 1px 2px rgb(28 33 39 / 0.06), 0 8px 24px rgb(28 33 39 / 0.07)`, for the preview page and the player bar only. Dark mode drops it and relies on `--surface` against `--paper`.
- Focus ring: `outline: 3px solid var(--mark); outline-offset: 2px` on `:focus-visible`, for every focusable element. Never removed.

## Components

- **Header**: the wordmark (a small open-book-and-sound glyph, then "EPUB/PDF to Audiobook" in the serif, 700) on the left; links PDF, EPUB, Voices, Guides on the right. On phones the links wrap under the wordmark.
- **Drop zone**: `--surface`, a 2px dashed `--control` border, `--radius-l`, 40px padding (24px on phones). A file icon, "Drop an EPUB or PDF here" at `--step-1` 600, one line of muted help, then the file button and "Try a sample". While a file is dragged over it: solid `--primary` border, `--tint` background.
- **File button and other buttons**: 44px tall, `--radius-m`, sans 600 at `--step-0`.
  - Primary: `--primary` fill, `--on-primary` text; hover `--primary-hover`. One per view: "Choose a file", then "Make audiobook", then "Download M4B".
  - Secondary: `--surface` fill, 1.5px `--primary` border and text. "Try a sample", Pause, Continue.
  - Quiet: no border, `--primary` text, underline on hover. "▶ Hear it", "Tick all".
  - Disabled: 45% opacity, `cursor: not-allowed`, and the reason in text nearby ("Tick at least one chapter").
- **Chapter checklist**: a `fieldset` whose legend is the "Chapters" heading. Rows 44px tall with a 20px checkbox (`--radius-s`, 1.5px `--control` border; ticked: `--primary` fill and a white tick). Unticked front and back matter show in `--ink-muted`. The list scrolls inside a 22rem box when long.
- **Select**: native `select` with `appearance: none`, `--surface` fill, 1.5px `--control` border, `--radius-m`, a chevron drawn in CSS, 44px tall, with a visible label above it.
- **Text field** (title, author): the same box as the select; the title field uses the serif at `--step-2`.
- **Proof page** ("What will be read"): a `--surface` sheet with `--shadow-page` and `--radius-l`, the book's text in the serif. A left-out line is `--ink-muted`, struck through with a 2px `--mark` line, followed by its label in `--mark` at `--step--2` ("running header", "page number", "footnote"). A switch above it, "Show what was left out", turns the struck lines on and off.
- **Progress bar with part ticks**: a 12px track of equal cells, one per part, 1px apart, `--radius-s` at the ends. Finished cells `--primary`, the part being made `--primary` at 40% opacity, waiting cells `--sunken`. A real `<progress>` carries the value for screen readers; the cells are `aria-hidden`. Under it, "Part 9 of 194 · about 1 h 50 min left".
- **Player bar**: `--surface`, `--radius-l`, `--shadow-page`. A 48px round play/pause button in `--primary`, then the chapter title (serif) and the part being played (sans, muted), then the elapsed time.
- **Notice**: `--sunken` background, a 4px left border in `--ink-muted`, an icon and one or two sentences. **Warning**: the warning colours with a 4px `--warning-ink` left border. **Alert** (refusals, failures): the error colours, `role="alert"`, a 4px `--error-ink` left border, and focus moves to it.
- **Ad frame**: an `aside` labelled "Advertisement" in `--step--2` muted text above a `--sunken` box with `--radius-m`, reserving `min-height: 280px`. Never inside the tool or the player.
- **Links**: `--primary`, underlined, 1px offset 3px; hover thickens the underline to 2px.
- **Footer**: a rule on top, then a plain row of links (How it works, Voices, FAQ, Privacy, Terms, About) at `--step--1`.

## Icons and images

One icon set, drawn inline as SVG: 24px grid, 1.75px stroke, round caps and joins, `currentColor`. File, play, pause, check, info, alert, download. No emoji. No stock photos or illustrations. The book's own cover is the only picture in the tool; a book without one gets a plain `--primary` block with its title in the serif.
