---
layout: ../../layouts/Content.astro
title: Getting the best from PDFs
description: Why some PDFs read well aloud and others don't, and how to check the preview, untick front matter, and deal with scanned pages, columns and footnotes.
order: 3
---

A PDF is a printed page turned into a file. It knows where every word sits on the page, but nothing in it says which line is a page number or which column comes first. The converter works that out from the layout, and gets it right for most books. This guide covers the cases where it needs your help.

## If you can, use an EPUB

An EPUB says what each part of the book is: this is a chapter, this is a heading, this is a footnote. Nothing has to be guessed. If the same book is available as an EPUB, from the publisher or from a library of public-domain books such as Project Gutenberg, choose that and skip the rest of this page.

## Text or scanned?

The converter reads the text inside a PDF. A scanned PDF has none: each page is a photograph of paper. To tell which you have, open the PDF in any reader and try to select a sentence. If the words highlight one by one, there's text. If the whole page highlights as a picture, or nothing does, it's scanned, and the converter will say "This PDF is scanned pages, not text."

An OCR program can add the missing text by reading the words in the pictures. OCRmyPDF is free, and Adobe Acrobat and most scanner apps can do it too. OCR misreads faded or skewed pages, and the voice reads its mistakes as they are, so look over a page or two of the result before you make a whole audiobook from it.

## Read the preview

After you choose a PDF, the converter shows "What will be read": the opening of the first ticked chapter, as the voice will read it. Read it before you press Make audiobook. Missing lines or sentences in the wrong order are much easier to spot here than an hour into the audio.

Then turn on "Show what was left out". Each page appears with its lines as printed, and the lines the converter drops are struck through and labelled: running header, page number, footnote and so on. If it dropped something you wanted, or kept something you didn't, this is where you'll see it.

## Untick what you don't want read

The chapter list starts with front and back matter unticked: the cover, the copyright page, the contents, the acknowledgements, the notes, the references and the index. The converter knows these by their titles, so look down the list. A preface you'd like to hear is ticked, and you might want to untick a foreword or an appendix too.

The chapters come from the PDF's bookmarks, which most published books have. Without bookmarks, the converter looks for the biggest headings that repeat through the book, and if it can't find any, it cuts the book into 20-page pieces named "Pages 1–20", "Pages 21–40" and so on. All the text is still there; it's just divided differently, and the chapter marks in your audiobook follow the same divisions.

## Running headers and page numbers

Most books print the book's title or the chapter's title at the top of every page, and a page number at the top or bottom. The converter finds the lines that repeat in those margins on page after page and leaves them out, along with the page numbers. That's why the audio doesn't say "Chapter Three, 47" every few minutes.

A word broken across two lines with a hyphen, like "disappoint-" at the end of one line and "ment" at the start of the next, is joined back into one word.

## Two columns

Academic papers and many magazines print text in two or three columns. The converter looks for the gap running down the page between the columns, then reads the left column before the right one. It handles up to three.

It can go wrong when a figure or a box of text spans both columns, or when a sidebar sits beside the main text. In the preview, that shows up as a sentence that suddenly jumps to somewhere else. If a document has a lot of these, an EPUB or a single-column version of it will come out better.

## Footnotes and endnotes

Footnotes at the bottom of a page, in smaller type, are left out, and so are the little numbers in the text that point to them. A footnote read out in the middle of a sentence is rarely what anyone wants.

Endnotes work differently. They're gathered at the end of a chapter or of the book, in ordinary type, so nothing on the page marks them as notes. When they're a chapter of their own called Notes, the converter unticks it for you. When they come at the end of every chapter, they're read with the chapter. If you'd rather not hear them, check the preview, and make the book from an EPUB if you can find one.

## Tables, figures and equations

Tables, captions and equations are left out as well as the converter can tell them apart from the text, because a table read cell by cell makes no sense out loud. If a book leans on its tables, the audiobook will skip over them, so it suits books you read for the words.

## PDFs that won't open

Some PDFs can't be read at all:

- PDFs locked with a password or with DRM.
- PDFs whose publisher turned off copying text. The converter respects that setting.
- Damaged files, or files that aren't really PDFs. Opening the file in another PDF reader and saving it again sometimes fixes those.

If a PDF opens but the preview looks wrong in ways this page doesn't cover, the voice will read it just as wrongly. An EPUB of the same book, if there is one, will almost always come out better.
