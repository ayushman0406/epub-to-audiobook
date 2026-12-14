const MATTER_TITLE = new RegExp(`^(${[
  '((front|back) )?cover', 'title page', 'half title', 'copyright( page)?', 'colophon', '(also|other books|books) by .+', 'dedication',
  'contents', 'table of contents', 'list of (figures|tables|illustrations|plates|maps)',
  'acknowledge?ments', 'notes', 'endnotes', 'footnotes', 'references', 'bibliography', 'works cited',
  '((general|subject|author|name) )?index', 'index of .+', 'about the authors?', '(full )?(project gutenberg\\S* )?licen[cs]e',
].join('|')})$`);

const MATTER_TYPES = new Set([
  'cover', 'titlepage', 'halftitlepage', 'copyright-page', 'colophon', 'dedication', 'toc', 'loi', 'lot', 'acknowledgments',
  'endnotes', 'footnotes', 'rearnotes', 'bibliography', 'index',
]);

/** Front or back matter, unticked by default: copyright, contents, "Also by", and so on. */
export function isMatter(title: string, epubTypes: string[] = []): boolean {
  if (epubTypes.some((type) => MATTER_TYPES.has(type))) return true;
  const plain = title
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '')
    .replace(/^\d{1,2}\.? /, '')
    .replace(/^the /, '');
  return MATTER_TITLE.test(plain);
}
