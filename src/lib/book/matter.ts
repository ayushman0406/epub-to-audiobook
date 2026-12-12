const MATTER_TITLE =
  /^(cover|title page|half title|copyright( page)?|contents|table of contents|dedication|acknowledge?ments|index|notes|endnotes|footnotes|about the authors?|(also|other books|books) by .+)$/;

const MATTER_TYPES = new Set([
  'cover', 'titlepage', 'halftitlepage', 'copyright-page', 'toc', 'dedication', 'acknowledgments', 'index',
  'endnotes', 'footnotes', 'rearnotes',
]);

/** Front or back matter, unticked by default: copyright, contents, "Also by", and so on. */
export function isMatter(title: string, epubTypes: string[] = []): boolean {
  if (epubTypes.some((type) => MATTER_TYPES.has(type))) return true;
  const plain = title
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '')
    .replace(/^the /, '');
  return MATTER_TITLE.test(plain);
}
