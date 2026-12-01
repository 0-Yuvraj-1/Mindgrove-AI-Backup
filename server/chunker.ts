import type { DocumentChunkRecord } from '../src/types/mindgrove.ts';
import type { ExtractedPdfPage } from './pdf.ts';

export const CHUNK_TARGET_CHARS = 1050;
export const CHUNK_OVERLAP_CHARS = 180;
export const MAX_CHUNKS_PER_DOCUMENT = 180;

export const QUERY_STOP_WORDS = new Set([
  'a', 'about', 'above', 'according', 'after', 'again', 'against', 'all', 'also', 'am',
  'an', 'and', 'any', 'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being',
  'between', 'both', 'but', 'by', 'can', 'could', 'describe', 'described', 'did', 'do',
  'document', 'does', 'doing', 'done', 'down', 'during', 'each', 'either', 'explain',
  'explains', 'file', 'find', 'for', 'from', 'further', 'give', 'had', 'has', 'have',
  'having', 'here', 'how', 'however', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just',
  'know', 'like', 'list', 'made', 'make', 'many', 'may', 'me', 'mention', 'mentioned',
  'mentions', 'might', 'more', 'most', 'much', 'must', 'my', 'need', 'no', 'nor', 'not',
  'note', 'notes', 'now', 'of', 'off', 'on', 'once', 'only', 'or', 'other', 'our', 'out',
  'over', 'own', 'page', 'pages', 'paper', 'part', 'please', 'provide', 'provides',
  'said', 'same', 'say', 'says', 'section', 'sections', 'see', 'several', 'shall',
  'should', 'show', 'shows', 'since', 'so', 'some', 'such', 'summarize', 'summary',
  'talk', 'talks', 'tell', 'than', 'that', 'the', 'their', 'them', 'then', 'there',
  'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up',
  'upon', 'use', 'used', 'using', 'very', 'want', 'was', 'we', 'were', 'what',
  'whatever', 'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will', 'with',
  'within', 'without', 'would', 'you', 'your',
]);

export function sanitizeChunkId(documentId: string, index: number): string {
  const safeDoc = documentId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 90) || 'doc';
  return `${safeDoc}_chk_${index}`;
}

export function looksLikeSectionHeading(line: string): string | null {
  const trimmed = line.replace(/\s+/g, ' ').trim();
  if (trimmed.length < 3 || trimmed.length > 130) return null;
  if (/^\[Page \d+\]$/i.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return null;

  if (/^#{1,4}\s+/.test(trimmed)) {
    return trimmed.replace(/^#{1,4}\s+/, '').trim();
  }
  if (/^(?:chapter|section|part|module|unit|appendix)\s+[0-9ivxlcdm]+(?:[:.\-\s]+.*)?$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^\d+(?:\.\d+){0,2}\s+[A-Z][A-Za-z0-9\s,&:\-()/]{2,95}$/.test(trimmed) && !/[.!?]$/.test(trimmed)) {
    return trimmed;
  }
  if (
    /^(?:abstract|introduction|background|overview|methodology|methods|architecture|implementation|evaluation|results|experiments|discussion|conclusion|conclusions|recommendations|action items|references|summary|limitations|future work|glossary|key takeaways)\b[:\s\-]*$/i.test(
      trimmed
    )
  ) {
    return trimmed.replace(/[:\-]+$/, '').trim();
  }
  if (
    /^[A-Z][A-Z0-9\s:&,\-()]{4,75}$/.test(trimmed) &&
    !/[.!?]$/.test(trimmed) &&
    trimmed.split(/\s+/).length <= 9
  ) {
    return trimmed;
  }
  return null;
}

function splitParagraphWithOverlap(text: string, maxChars: number, overlapChars: number): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const slices: string[] = [];
  let cursor = 0;
  while (cursor < clean.length) {
    let end = Math.min(clean.length, cursor + maxChars);
    if (end < clean.length) {
      const windowSlice = clean.slice(cursor, end);
      const lastBreak = Math.max(
        windowSlice.lastIndexOf('. '),
        windowSlice.lastIndexOf('.\n'),
        windowSlice.lastIndexOf('\n'),
        windowSlice.lastIndexOf(' ')
      );
      if (lastBreak > maxChars * 0.45) {
        end = cursor + lastBreak + 1;
      }
    }
    const segment = clean.slice(cursor, end).trim();
    if (segment) slices.push(segment);
    if (end >= clean.length) break;
    cursor = Math.max(end - overlapChars, cursor + Math.floor(maxChars * 0.5));
  }
  return slices;
}

function chunkTextBlock(params: {
  text: string;
  pageNumber: number | null;
  initialHeading: string;
}): Array<{ pageNumber: number | null; sectionHeading: string; text: string }> {
  const lines = params.text.split(/\r?\n/);
  const blocks: Array<{ heading: string; content: string }> = [];
  let currentHeading = params.initialHeading;
  let bufferLines: string[] = [];

  const flush = () => {
    const joined = bufferLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (joined) {
      blocks.push({ heading: currentHeading, content: joined });
    }
    bufferLines = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (bufferLines.length && bufferLines[bufferLines.length - 1] !== '') {
        bufferLines.push('');
      }
      continue;
    }
    if (/^\[Page \d+\]$/i.test(line)) continue;

    const detected = looksLikeSectionHeading(line);
    if (detected) {
      flush();
      currentHeading = detected;
      bufferLines.push(detected);
      continue;
    }
    bufferLines.push(line);
  }
  flush();

  const out: Array<{ pageNumber: number | null; sectionHeading: string; text: string }> = [];
  let carryTail = '';

  for (const block of blocks) {
    const paragraphs = block.content.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
    let current = carryTail ? `${carryTail}\n\n` : '';

    for (const para of paragraphs) {
      if ((current + para).length <= CHUNK_TARGET_CHARS) {
        current = current ? `${current}\n\n${para}` : para;
      } else {
        if (current.trim().length > 40) {
          out.push({
            pageNumber: params.pageNumber,
            sectionHeading: block.heading,
            text: current.trim().slice(0, 3800),
          });
          carryTail = current.trim().slice(-CHUNK_OVERLAP_CHARS);
          current = '';
        }
        if (para.length > CHUNK_TARGET_CHARS) {
          const splitSlices = splitParagraphWithOverlap(
            para,
            CHUNK_TARGET_CHARS,
            CHUNK_OVERLAP_CHARS
          );
          for (const sl of splitSlices) {
            out.push({
              pageNumber: params.pageNumber,
              sectionHeading: block.heading,
              text: sl.slice(0, 3800),
            });
          }
          carryTail = (splitSlices[splitSlices.length - 1] || '').slice(-CHUNK_OVERLAP_CHARS);
        } else {
          current = carryTail ? `${carryTail}\n\n${para}` : para;
        }
      }
    }

    if (current.trim().length > 0) {
      out.push({
        pageNumber: params.pageNumber,
        sectionHeading: block.heading,
        text: current.trim().slice(0, 3800),
      });
      carryTail = current.trim().slice(-CHUNK_OVERLAP_CHARS);
    }
  }

  return out;
}

export function buildDocumentChunks(input: {
  documentId: string;
  filename: string;
  textContent: string;
  pages?: ExtractedPdfPage[];
  createdAt: string;
}): DocumentChunkRecord[] {
  const createdAt = input.createdAt || new Date().toISOString();
  const filename = (input.filename || 'Document').trim().slice(0, 220);
  const rawSegments: Array<{ pageNumber: number | null; sectionHeading: string; text: string }> = [];

  if (input.pages && input.pages.length > 0) {
    let activeHeading = 'Overview';
    for (const page of input.pages) {
      if (page.unreadable || !page.text.trim()) continue;
      if (page.headingHint) activeHeading = page.headingHint;
      const pageSegments = chunkTextBlock({
        text: page.text,
        pageNumber: page.pageNumber,
        initialHeading: activeHeading,
      });
      for (const seg of pageSegments) {
        activeHeading = seg.sectionHeading;
        rawSegments.push(seg);
      }
    }
  }

  if (rawSegments.length === 0 && input.textContent.trim()) {
    // Check if textContent contains [Page N] markers (e.g. legacy or reprocessed PDF text)
    const pageMarkerRegex = /\[Page (\d+)\]\n?/g;
    const markers = Array.from(input.textContent.matchAll(pageMarkerRegex));
    if (markers.length > 0) {
      let activeHeading = 'Overview';
      for (let i = 0; i < markers.length; i += 1) {
        const m = markers[i];
        const pageNum = Number(m[1]) || null;
        const start = (m.index ?? 0) + m[0].length;
        const end = i + 1 < markers.length ? (markers[i + 1].index ?? input.textContent.length) : input.textContent.length;
        const slice = input.textContent.slice(start, end).trim();
        if (!slice) continue;
        const pageSegments = chunkTextBlock({
          text: slice,
          pageNumber: pageNum,
          initialHeading: activeHeading,
        });
        for (const seg of pageSegments) {
          activeHeading = seg.sectionHeading;
          rawSegments.push(seg);
        }
      }
    } else {
      rawSegments.push(
        ...chunkTextBlock({
          text: input.textContent,
          pageNumber: null,
          initialHeading: 'Main Content',
        })
      );
    }
  }

  const trimmed = rawSegments.slice(0, MAX_CHUNKS_PER_DOCUMENT);
  return trimmed.map((seg, idx) => ({
    id: sanitizeChunkId(input.documentId, idx),
    documentId: input.documentId,
    filename,
    chunkIndex: idx,
    pageNumber: seg.pageNumber,
    sectionHeading: (seg.sectionHeading || 'General').slice(0, 220),
    text: seg.text.slice(0, 3800),
    tokenEstimate: Math.max(1, Math.round(seg.text.split(/\s+/).length * 1.3)),
    hasEmbedding: false,
    embedding: [],
    createdAt,
  }));
}

export function stemToken(word: string): string {
  const lower = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (lower.length <= 3) return lower;
  if (lower.endsWith('ies') && lower.length > 5) return `${lower.slice(0, -3)}y`;
  if (lower.endsWith('ing') && lower.length > 6) return lower.slice(0, -3);
  if (lower.endsWith('ed') && lower.length > 5) return lower.slice(0, -2);
  if (lower.endsWith('es') && lower.length > 5) return lower.slice(0, -2);
  if (lower.endsWith('s') && !lower.endsWith('ss') && lower.length > 4) return lower.slice(0, -1);
  return lower;
}

export function extractQueryTerms(query: string): string[] {
  const raw = query
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length >= 2 && !QUERY_STOP_WORDS.has(t));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of raw) {
    if (!seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

export function extractBigrams(terms: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < terms.length - 1; i += 1) {
    out.push(`${terms[i]} ${terms[i + 1]}`);
  }
  return out;
}

export function cosineVec(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function computeChunkIdfMap(chunks: DocumentChunkRecord[]): Map<string, number> {
  const docCount = Math.max(1, chunks.length);
  const df = new Map<string, number>();
  for (const chunk of chunks) {
    const tokens = new Set(
      `${chunk.sectionHeading} ${chunk.text}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .map(stemToken)
        .filter((t) => t.length >= 2)
    );
    for (const tok of tokens) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const [tok, count] of df.entries()) {
    idf.set(tok, Math.log(1 + (docCount - count + 0.5) / (count + 0.5)));
  }
  return idf;
}

export interface ChunkScoreBreakdown {
  chunk: DocumentChunkRecord;
  score: number;
  lexicalScore: number;
  vectorScore: number;
  matchedTermCount: number;
  matchedDistinctRatio: number;
}

export function scoreChunksHybrid(params: {
  query: string;
  chunks: DocumentChunkRecord[];
  queryEmbedding?: number[];
}): ChunkScoreBreakdown[] {
  const { query, chunks, queryEmbedding = [] } = params;
  if (!chunks.length) return [];

  const queryTerms = extractQueryTerms(query);
  const stemmedQueryTerms = queryTerms.map(stemToken);
  const bigrams = extractBigrams(queryTerms);
  const idfMap = computeChunkIdfMap(chunks);
  const avgLen =
    chunks.reduce((acc, c) => acc + Math.max(20, c.text.split(/\s+/).length), 0) /
    chunks.length;

  const k1 = 1.4;
  const b = 0.65;

  return chunks
    .map((chunk) => {
      const bodyLower = chunk.text.toLowerCase();
      const headingLower = (chunk.sectionHeading || '').toLowerCase();
      const fullLower = `${headingLower} ${bodyLower}`;
      const bodyTokens = fullLower
        .split(/[^a-z0-9]+/)
        .map(stemToken)
        .filter((t) => t.length >= 2);
      const docLen = Math.max(15, bodyTokens.length);

      const tf = new Map<string, number>();
      for (const tok of bodyTokens) {
        tf.set(tok, (tf.get(tok) || 0) + 1);
      }

      let bm25Raw = 0;
      let matchedTerms = 0;

      for (let i = 0; i < queryTerms.length; i += 1) {
        const rawTerm = queryTerms[i];
        const stem = stemmedQueryTerms[i];
        const exactSub = fullLower.includes(rawTerm);
        const freq = (tf.get(stem) || 0) + (exactSub && !tf.has(stem) ? 1 : 0);
        if (freq > 0) {
          matchedTerms += 1;
          const idf = idfMap.get(stem) || 1.1;
          const tfNorm = (freq * (k1 + 1)) / (freq + k1 * (1 - b + b * (docLen / avgLen)));
          bm25Raw += idf * tfNorm;
          if (headingLower.includes(rawTerm)) {
            bm25Raw += 0.75;
          }
        }
      }

      let bigramHits = 0;
      for (const bg of bigrams) {
        if (fullLower.includes(bg)) bigramHits += 1;
      }
      if (bigramHits > 0) {
        bm25Raw += bigramHits * 1.15;
      }

      const distinctRatio = queryTerms.length > 0 ? matchedTerms / queryTerms.length : 0;
      const maxPossibleApprox = Math.max(2.0, queryTerms.length * 2.2);
      const lexicalScore = Math.min(
        1,
        queryTerms.length === 0 ? 0 : (bm25Raw / maxPossibleApprox) * 0.65 + distinctRatio * 0.35
      );

      const hasVec = queryEmbedding.length > 0 && (chunk.embedding?.length || 0) > 0;
      const vectorScore = hasVec ? Math.max(0, cosineVec(queryEmbedding, chunk.embedding!)) : 0;
      const score = hasVec ? vectorScore * 0.7 + lexicalScore * 0.3 : lexicalScore;

      return {
        chunk,
        score,
        lexicalScore,
        vectorScore,
        matchedTermCount: matchedTerms,
        matchedDistinctRatio: distinctRatio,
      };
    })
    .sort((a, b) => b.score - a.score);
}

export function selectBestChunkExcerpt(chunkText: string, query: string): string {
  const clean = chunkText.replace(/\s+/g, ' ').trim();
  if (clean.length <= 280) return clean;
  const terms = extractQueryTerms(query);
  const sentences = clean.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 15);
  if (!sentences.length) return clean.slice(0, 280);

  let bestIdx = 0;
  let bestHits = -1;
  for (let i = 0; i < sentences.length; i += 1) {
    const lower = sentences[i].toLowerCase();
    let hits = 0;
    for (const term of terms) {
      if (lower.includes(term) || lower.includes(stemToken(term))) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestIdx = i;
    }
  }
  const primary = sentences[bestIdx];
  const neighbor = sentences[bestIdx + 1] ? ` ${sentences[bestIdx + 1]}` : '';
  const combined = `${primary}${neighbor}`.trim();
  return combined.length > 320 ? `${combined.slice(0, 317)}...` : combined;
}
