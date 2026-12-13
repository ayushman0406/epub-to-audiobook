# The sample book

`five-fables.txt` holds five of Aesop's fables in George Fyler Townsend's English translation, first published in 1867. The text comes from [Project Gutenberg ebook 21](https://www.gutenberg.org/ebooks/21), *Three hundred Aesop's fables*. Translation and text are in the public domain.

Two things differ from the Gutenberg file. Its header, footer and licence are left out, and "The Lion And The Mouse" is now "The Lion and the Mouse", to match the other titles.

`scripts/make-sample-book.mjs` sets the text as `public/sample/five-fables.pdf`, which is what visitors get when they try a sample. The script adds a title page, a running head, page numbers and a footnote about sour grapes, and splits one word between two lines, so that the sample shows what the PDF reader cleans up. After changing the text, run:

```sh
node scripts/make-sample-book.mjs
```
