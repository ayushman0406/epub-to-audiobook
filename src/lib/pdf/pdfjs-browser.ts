import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import type { PdfjsLib } from './types';

/**
 * Loads pdf.js and its worker in the browser. It takes the legacy build, which brings along the newest language
 * features; the plain one fails in browsers only a few months old.
 */
export async function loadPdfjs(): Promise<PdfjsLib> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs;
}
