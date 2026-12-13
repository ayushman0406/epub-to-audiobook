import type { Cover } from '../book/types';

export type PdfjsLib = typeof import('pdfjs-dist');

/** A piece of text where it sits on the page, in PDF units with y going up from the page bottom. */
export interface TextRun { text: string; x: number; y: number; width: number; size: number; bold: boolean }

export interface PageText { pageNumber: number; width: number; height: number; runs: TextRun[] }

/** `page` counts from 1 and is missing when the entry leads nowhere we can find. */
export interface OutlineEntry { title: string; page?: number; depth: number }

export interface PdfSource {
  pageCount: number;
  title: string;
  author: string;
  language: string;
  outline: OutlineEntry[];
  page(n: number): Promise<PageText>;
  renderCover?(): Promise<Cover | undefined>;
  /** Frees the document and pdf.js's worker. */
  close?(): Promise<void>;
}

export interface Line {
  text: string;
  x: number;
  /** The baseline. */
  y: number;
  width: number;
  size: number;
  bold: boolean;
  page: number;
  /** 0 for the leftmost column, -1 for a line that crosses a gutter. */
  column: number;
  /** How many pieces the line falls into at gaps wider than its type size. */
  cells: number;
  /** The widest gap between the line's runs. */
  maxGap: number;
  /** Superscript note markers taken out of `text`. */
  markers: string[];
  /** What the line was built from. `orderColumns` splits lines at a gutter with it, then drops it. */
  runs?: TextRun[];
}
