export type BookErrorCode = 'drm' | 'pdf-password' | 'pdf-no-copy' | 'pdf-scanned' | 'unreadable' | 'empty';

export const BOOK_ERROR_MESSAGES: Record<BookErrorCode, string> = {
  drm: "This book is locked with DRM, so we can't read it.",
  'pdf-password': "This PDF is locked with a password, so we can't read it.",
  'pdf-no-copy': "The publisher turned off copying text in this PDF, so we can't read it.",
  'pdf-scanned': "This PDF is scanned pages, not text. We can't read scanned books yet.",
  unreadable: "We couldn't read this file. It may be damaged, or it may not be an EPUB or PDF.",
  empty: "We couldn't find any text to read in this file.",
};

/** A file we can't or won't read. Its message is shown to the visitor as it is. */
export class BookError extends Error {
  readonly code: BookErrorCode;

  constructor(code: BookErrorCode, options?: { cause?: unknown }) {
    super(BOOK_ERROR_MESSAGES[code], options);
    this.name = 'BookError';
    this.code = code;
  }
}
