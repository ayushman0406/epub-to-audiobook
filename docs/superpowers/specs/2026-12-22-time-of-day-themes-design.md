# Themes by the time of day: design

Approved by the owner on 2026-12-22, in chat: the hours, a picture of the front page in each theme, and the darker of two evening pages.

## What and why

The owner asked for a light look in the morning, a sunset look in the evening and the dark look at night. The picture on top of every page has the sun in the fold of a book. From now on it follows the day.

| On the visitor's clock | Theme | Look |
|---|---|---|
| 6:00 to 16:59 | Day | The light look, unchanged |
| 17:00 to 19:59 | Sunset | New: a plum page with amber buttons, under a red sun half sunk in the fold |
| 20:00 to 5:59 | Night | The dark look, unchanged |

## What a visitor gets

- The clock of their own device decides. The site doesn't ask where they are, and tells nobody.
- The page has the right theme from the first moment it shows.
- A page left open changes within a minute of the hour, and at once when its tab is looked at again. It fades over 0.6 s, or changes without a fade for people who ask for less motion. A book being read or made carries on.
- At the foot of every page, "Theme": Follow the time of day, Day, Sunset, Night. A pick holds on every page and every visit, until "Follow the time of day" is picked again. It's kept in the browser. Following the clock keeps nothing.
- Only the pictures of the theme that shows are downloaded, and the one on top arrives as soon as it does today.

## What changes for people who are used to it

Today the device's light or dark setting decides. Now the clock does, for everyone. The choice in the footer is for those who need a dark page by day or a light one at night. Without JavaScript nothing can tell the time, so there the device's setting still decides, between day and night.

## Ways to build it

1. **The clock names the theme on `<html>`, and the styles have a block of colours for each.** Picked. A short script in the `<head>` sets `data-theme` before anything is painted, and the three pictures sit in the page with two of them hidden, which browsers don't download when they're lazy.
2. **The real sunset where the visitor is.** It needs their location, by asking for it or from an outside service. The site promises that nothing leaves the computer, and 5 PM is close enough for a mood.
3. **A sky that changes a little every minute.** Prettier, but every shade in between would need its own readable text, and the pictures are drawn beforehand.

## Sunset

The palette of the approved picture:

| Token | Value | Token | Value |
|---|---|---|---|
| `--paper` | `#32143C` | `--highlight` / `--on-highlight` | `#7A4212` / `#FFEFC9` |
| `--surface` | `#46214F` | `--sky` | `#3A1C5C` |
| `--sunken` | `#3D1A47` | `--desk` / `--on-desk` / `--on-desk-muted` | `#200C2A` / `#FFF0E4` / `#E2BBC4` |
| `--tint` | `#612F60` | `--warning-bg` / `--warning-ink` | `#523010` / `#FFD489` |
| `--ink` / `--ink-muted` | `#FFF0E4` / `#E2BBC4` | `--error-bg` / `--error-ink` | `#5A1A2C` / `#FFB9AE` |
| `--rule` / `--control` | `#5A315C` / `#B384AB` | `--fold` | `20 4 26` |
| `--primary` / `--primary-hover` / `--on-primary` | `#FFB26B` / `#FFCA94` / `#32143C` | `--shadow-lift` | `0 0 0 1px rgb(255 190 150 / 0.12), 0 16px 40px rgb(20 4 26 / 0.6)` |

Measured: text is 5.7:1 or better on everything it lies on, and borders of controls 4.3:1.

The pictures keep the shapes of the other two. The sun is larger and lower, its light reaches further, the clouds are pink, the birds are out as by day, and the first few stars show high up, away from the sun. The header stays white on the sky, at 4.5:1 or better at every width.

## What stays as it is

Day and night, to the pixel, apart from the new choice in the footer. The site still talks only to itself, Hugging Face and Google's ad servers, and sets no cookies.
