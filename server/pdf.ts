import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
  unreadable: boolean;
  headingHint?: string;
}

export interface ExtractedPdfResult {
  text: string;
  title?: string;
  pageCount: number;
  pages: ExtractedPdfPage[];
  unreadablePages: number[];
  isScanned: boolean;
}

const MAX_PAGES_TO_PARSE = 200;
const MAX_TEXT_CHARS = 240000;

function detectPageHeadingHint(pageText: string): string | undefined {
  const lines = pageText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 3 && l.length <= 120);

  for (const line of lines.slice(0, 6)) {
    if (
      /^(?:chapter|section|part|module|unit|appendix)\s+\d+/i.test(line) ||
      /^\d+(?:\.\d+){0,2}\s+[A-Z][^\n]{2,90}$/.test(line) ||
      (/^[A-Z][A-Z0-9\s:&,\-]{4,80}$/.test(line) && !/[.!?]$/.test(line)) ||
      (/^[A-Z][a-zA-Z0-9\s:&,\-]{3,72}$/.test(line) &&
        !line.endsWith('.') &&
        line.split(/\s+/).length <= 10)
    ) {
      return line.replace(/\s+/g, ' ').trim();
    }
  }
  return undefined;
}

export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<ExtractedPdfResult> {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) {
    throw new Error('The uploaded PDF file is empty or corrupted.');
  }

  const header = buffer.subarray(0, 8).toString('latin1');
  if (!header.includes('%PDF-')) {
    throw new Error('The uploaded file does not appear to be a valid PDF document.');
  }

  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    useSystemFonts: true,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages || 0;
  let title: string | undefined;

  try {
    const meta = await pdfDoc.getMetadata().catch(() => null);
    const info = meta?.info as Record<string, unknown> | undefined;
    if (info && typeof info.Title === 'string' && info.Title.trim().length > 1) {
      title = info.Title.trim().slice(0, 160);
    }
  } catch {
    // Ignore metadata read errors
  }

  const pages: ExtractedPdfPage[] = [];
  const unreadablePages: number[] = [];
  const readableChunks: string[] = [];
  let totalChars = 0;
  const limitPages = Math.min(pageCount, MAX_PAGES_TO_PARSE);

  for (let pageNum = 1; pageNum <= limitPages; pageNum += 1) {
    try {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      let pageLine = '';
      for (const item of content.items) {
        if ('str' in item && typeof item.str === 'string') {
          pageLine += item.str;
          if ('hasEOL' in item && item.hasEOL) {
            pageLine += '\n';
          } else if (!pageLine.endsWith(' ') && !pageLine.endsWith('\n')) {
            pageLine += ' ';
          }
        }
      }
      const cleanedPage = pageLine
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      const unreadable = cleanedPage.length < 10;
      if (unreadable) {
        unreadablePages.push(pageNum);
        pages.push({
          pageNumber: pageNum,
          text: '',
          unreadable: true,
        });
        continue;
      }

      const headingHint = detectPageHeadingHint(cleanedPage);
      const remaining = MAX_TEXT_CHARS - totalChars;
      const boundedPage = remaining > 0 ? cleanedPage.slice(0, remaining) : '';
      pages.push({
        pageNumber: pageNum,
        text: boundedPage,
        unreadable: false,
        headingHint,
      });
      if (boundedPage) {
        readableChunks.push(`[Page ${pageNum}]\n${boundedPage}`);
        totalChars += boundedPage.length;
      }
      if (totalChars >= MAX_TEXT_CHARS) break;
    } catch {
      unreadablePages.push(pageNum);
      pages.push({
        pageNumber: pageNum,
        text: '',
        unreadable: true,
      });
    }
  }

  await loadingTask.destroy().catch(() => undefined);

  const combined = readableChunks.join('\n\n').slice(0, MAX_TEXT_CHARS).trim();
  const readablePageCount = pages.filter((p) => !p.unreadable).length;
  return {
    text: combined,
    title,
    pageCount,
    pages,
    unreadablePages,
    isScanned: combined.length < 20 || readablePageCount === 0,
  };
}
