import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import type { PdfjsLib } from '../../src/lib/pdf/types';

const require = createRequire(import.meta.url);

/** pdf.js for Node: the legacy build, with its worker loaded from node_modules. */
export async function pdfjsNode(): Promise<PdfjsLib> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href;
  return pdfjs;
}
