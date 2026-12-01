import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface ExtractedPdfResult {
  text: string;
  title?: string;
  pageCount: number;
  isScanned: boolean;
}

const MAX_PAGES_TO_PARSE = 60;
const MAX_TEXT_CHARS = 80000;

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

  const pageTexts: string[] = [];
  let totalChars = 0;
  const limitPages = Math.min(pageCount, MAX_PAGES_TO_PARSE);

  for (let pageNum = 1; pageNum <= limitPages; pageNum += 1) {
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

    if (cleanedPage) {
      pageTexts.push(cleanedPage);
      totalChars += cleanedPage.length;
      if (totalChars >= MAX_TEXT_CHARS) break;
    }
  }

  await loadingTask.destroy().catch(() => undefined);

  const combined = pageTexts.join('\n\n').slice(0, MAX_TEXT_CHARS).trim();
  return {
    text: combined,
    title,
    pageCount,
    isScanned: combined.length < 20,
  };
}
