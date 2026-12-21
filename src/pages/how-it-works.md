---
layout: ../layouts/Content.astro
title: How it works
description: How your browser turns an EPUB or PDF into an audiobook with the Kokoro voice, why a long book takes hours, and which words the voice gets wrong.
---

Your browser does all of it. It reads the book, speaks it and packs the audio into a file on your own computer. The book never goes to a server.

## From file to audiobook

1. The browser reads the file. From an EPUB it takes the chapters in order, the title, the author and the cover. A PDF is harder: the browser collects the text of each page, puts the lines back in reading order across up to three columns, and leaves out what isn't part of the book, such as running headers, page numbers and footnotes. Words split across two lines are joined again.
2. It works out what to say. "Dr." becomes "doctor", "Chapter XIV" becomes "Chapter 14", and citation numbers like [12] are dropped. A web address is read as "link". Each chapter starts with its title.
3. The chapters you ticked are cut into parts of two to four minutes, always between paragraphs.
4. The voice reads each part one sentence at a time. The pauses follow fixed rules: a third of a second between sentences, half a second after a paragraph, nearly a second after a heading and two seconds between chapters.
5. Each finished part is saved in your browser's storage for this site. You can start listening as soon as the first part is done, while the rest are made.
6. At the end, the parts become one M4B file with chapter marks and the cover, or a ZIP with one MP3 for each chapter.

If you close the tab halfway, the parts made so far stay saved. Open the site again, choose the same file, and it offers to carry on where it stopped.

## The voice

The voice is [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), an open speech model small enough to run in a browser. Your browser downloads it from Hugging Face the first time and keeps it for next time. On a computer whose graphics chip the browser can use, that's the full model, 310 MB. Otherwise it's a smaller version, 88 MB, which runs on the processor instead.

The model runs in the background of the page, so the page keeps working while it speaks.

## Why it takes a while

Your computer does the speaking, so the speed depends on the computer and the browser. These are rough figures for a laptop:

| Browser | Speaks at | A 10-hour book takes |
| --- | --- | --- |
| Chrome or Edge, with a graphics chip | about 5 times real time | about 2 hours |
| Safari, with a graphics chip | about 3 times real time | about 3½ hours |
| Firefox, with a graphics chip | about 1.5 times real time | about 7 hours |
| Any browser, without one | about half real time | about 20 hours |

You don't have to guess. Before you start, the site reads a few lines of your book to time your computer, then tells you how long the whole book will take.

The work carries on in a background tab, but it stops while the computer sleeps, so keep a laptop plugged in and open. On a phone it pauses whenever the screen locks or you switch apps, and picks up again when you come back.

## What the voice gets wrong

The voice reads what's printed without knowing the book, so expect a few slips:

- It guesses names it hasn't met from their spelling, so a name like Siobhan or Nguyen can come out wrong.
- The invented words of fantasy and science fiction get the same guesswork.
- Some words are spelt the same but said two ways, like "read", "lead" and "tear". The voice goes by the sentence and sometimes picks the wrong one.
- Tables, pictures, captions and equations are left out, and nothing says they were there. Text inside a picture isn't read.
- One voice reads every character in a conversation, with no change of tone for who is speaking.

## Your book stays with you

Apart from the site itself, your browser downloads two things: the voice model, from Hugging Face, and the ads, from Google. The book file never leaves your computer. The [privacy page](/privacy) has the details.
