export type Block = { kind: 'heading'; text: string } | { kind: 'paragraph'; text: string } | { kind: 'sceneBreak' };

/** `matter`: front or back matter, unticked by default. */
export interface Chapter { title: string; matter: boolean; blocks: Block[] }

export interface Cover { bytes: Uint8Array; mimeType: 'image/jpeg' | 'image/png' }

export type DropReason = 'header' | 'footer' | 'page-number' | 'footnote' | 'note-marker' | 'caption' | 'table' | 'equation';

export interface PreviewLine { text: string; dropped?: DropReason }

export interface Book {
  source: 'epub' | 'pdf';
  title: string;
  author: string;
  /** '' when unknown. */
  language: string;
  cover?: Cover;
  chapters: Chapter[];
  /** PDFs only. */
  pageCount?: number;
  /** PDFs only: the first three pages with text, in reading order. */
  pdfPreview?: PreviewLine[][];
}
