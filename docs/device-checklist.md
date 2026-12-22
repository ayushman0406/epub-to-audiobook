# Device checklist

The automated tests run Chromium on a Mac, with the 8-bit voice on WASM. Everything below needs a real phone, another browser, an audiobook player or a pair of ears. Work through it on the deployed site before launch, and note the browser version next to each result.

## Browsers

- [ ] Chrome, Edge, Safari and Firefox on a computer, each in its current and previous version: try the sample, press Hear it, make the two-fable book, listen while it's being made, and download both the M4B and the MP3 ZIP.
- [ ] Safari on an iPhone: the same, keeping the screen on while it works.
- [ ] Chrome on an Android phone: the same.
- [ ] On a laptop with a graphics chip the browser can use (WebGPU), the first part is ready to hear within about a minute of pressing Make audiobook, once the voice has downloaded.
- [ ] On a computer without WebGPU, a full-length novel's estimate runs over 12 hours and the page suggests Chrome or Edge on a computer with a graphics chip.
- [ ] Hear it plays the voice's recorded sample before the voice has downloaded, and a passage of the book after.
- [ ] Drop a book anywhere on the page in Safari and in Firefox: the page fades behind "Drop it to open it", and the book opens. Dropped while an audiobook is being made, the file does nothing, and the browser doesn't open it either.
- [ ] Play each of the nine samples on the front page and on Voices. The yellow mark is on the sentence being spoken.
- [ ] On a phone and on an upright tablet, "Make audiobook" stays at the foot of the screen while a book's chapters scroll, and nothing hides behind it or behind the browser's own bar.
- [ ] Leave a page open past 5 PM and past 8 PM, in Safari and in Firefox, once with an audiobook being made. It fades to the next theme, with its picture, and the work carries on.
- [ ] In each theme on a phone, the browser's own bar matches the page, and nothing flashes in another theme while a page loads.
- [ ] In Safari and in Firefox, the network list shows the pictures of one theme only.
- [ ] Only the keyboard, with VoiceOver on a Mac and with NVDA on Windows: open the sample, make the book and download it. Progress, finished parts and errors are read out.

## Players

- [ ] The M4B in Apple Books on a Mac. Double-clicking it opens Books, and the chapters, cover, title and author show. Jumping to a chapter starts at its first words. Apple Books reads the chapters from the QuickTime chapter track.
- [ ] The same M4B synced to an iPhone from Finder's Audiobooks tab, with its chapters in Books on the phone.
- [ ] The M4B in BookPlayer on an iPhone, sent once by AirDrop and once from Files → Share. The chapters show, and jumping to one works.
- [ ] The MP3 ZIP imported into BookPlayer as it is.
- [ ] The M4B in Voice and in Smart AudioBook Player on Android. These read the chapters from the `chpl` list.
- [ ] The MP3 ZIP extracted with Files by Google, then played in order in a music player.
- [ ] The MP3 ZIP in a desktop player such as Apple Music, VLC or foobar2000: tracks in order, with their titles, the album, the author and the cover.
- [ ] On a phone, Listen now shows the book on the lock screen, and play and pause work from there.
- [ ] One whole chapter, by ear. The pauses between sentences, paragraphs and chapters sound right, and no word is cut off. In Listen now, the move from one part to the next falls in a pause.

## Books

- [ ] A real DRM-free novel as an EPUB, from start to finish.
- [ ] A two-column paper as a PDF: the columns are read in order.
- [ ] A textbook PDF with running heads, page numbers, footnotes and tables. The heads, numbers and footnotes don't reach the audio, and "Show what was left out" marks them. Listen to how a table comes out.
- [ ] A scanned PDF: "This PDF is scanned pages, not text. We can't read scanned books yet."
- [ ] A DRM-locked EPUB: "This book is locked with DRM, so we can't read it."

## Encoders

- [ ] MP3 export in Safari. Safari can't encode MP3 itself, so the WebAssembly encoder runs in a worker inside the voice worker.
- [ ] M4B in Chrome on Windows. Windows may not encode AAC at 24 kHz, in which case the WebAssembly encoder takes over. The file should play the same.
- [ ] M4B in Chrome on macOS, which encodes AAC itself. The file plays, and each chapter starts on its first sentence.

## Ads and headers

- [ ] Ads load with both Content Security Policy lines live, and none appears inside the converter or the player.
- [ ] Visiting from the EEA, the UK or Switzerland (a VPN will do) shows Google's consent message first, and ads load after it.
- [ ] `/ads.txt` shows the publisher line.
- [ ] The live site's headers match `public/_headers`. Check the page and the file under `/workers/` in the browser's developer tools, under Network.

## Storage and interruptions

- [ ] A private window shows "This browser won't keep the audio if you close the tab (a private window?)", and a short book can still be made and downloaded.
- [ ] Two tabs on one book: the second says "This book is being made in another tab.", and Delete there refuses while the first tab works.
- [ ] Close the tab halfway through a book, reopen the site and choose the same file. It offers to continue where it stopped, and carries on from the last saved part.
- [ ] On a computer, switch to another tab while a book is being made. The work carries on in the background, and the screen doesn't go to sleep while the tab is in front.
- [ ] Put a laptop to sleep halfway through a book. When it wakes, the work carries on, or stops with a message and a way to continue. No part is lost.
- [ ] Lock a phone halfway through a book. The work pauses, and carries on from the last saved part when the page is in front again.
- [ ] Turn off the connection while the voice downloads. A clear message appears, and Retry works once the connection is back. On a computer with WebGPU, Retry downloads the 310 MB voice again, not the 88 MB one.
- [ ] Run out of space halfway through a book: a long book on a nearly full disk. The page says it has run out of space. Reload: the book is still under Saved books, Continue says it's out of space until there is room, and then carries on from the last saved part.

## The site on Cloudflare

- [ ] Every page answers at its address without `.html`, including `/guides` beside the guides themselves, and an unknown address shows the 404 page.
- [ ] Safari on an iPhone saves the downloaded M4B to the Files app.
