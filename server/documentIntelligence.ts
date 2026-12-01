import { GoogleGenAI, Type } from '@google/genai';
import type {
  DocumentActionKind,
  DocumentActionSuggestion,
  DocumentChunkRecord,
  DocumentConcept,
  DocumentIntelligenceSummary,
  DocumentQaCitation,
  DocumentQaResponse,
  DocumentSectionSummary,
} from '../src/types/mindgrove.ts';
import {
  extractBigrams,
  extractQueryTerms,
  looksLikeSectionHeading,
  scoreChunksHybrid,
  selectBestChunkExcerpt,
  stemToken,
} from './chunker.ts';
import type { ExtractedPdfPage } from './pdf.ts';

function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function withTimeout<T>(promise: Promise<T>, label: string, ms = 45000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out.`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function embedChunksBatch(chunks: DocumentChunkRecord[]): Promise<DocumentChunkRecord[]> {
  if (!isGeminiConfigured() || !chunks.length) {
    return chunks;
  }
  const ai = getAiClient();
  const capped = chunks.slice(0, 48);
  const out = [...chunks];

  // Embed in small parallel batches of 6 to avoid throttling
  for (let i = 0; i < capped.length; i += 6) {
    const slice = capped.slice(i, i + 6);
    const settled = await Promise.allSettled(
      slice.map(async (chunk) => {
        const text = `${chunk.sectionHeading}: ${chunk.text}`.slice(0, 4000);
        const res = await withTimeout(
          ai.models.embedContent({
            model: 'gemini-embedding-2',
            contents: text,
          }),
          'Chunk embedding',
          20000
        );
        return res.embeddings?.[0]?.values ?? [];
      })
    );
    settled.forEach((res, offset) => {
      const idx = i + offset;
      if (res.status === 'fulfilled' && res.value.length > 0) {
        out[idx] = {
          ...out[idx],
          embedding: res.value,
          hasEmbedding: true,
        };
      }
    });
  }
  return out;
}

function splitCleanSentences(text: string): string[] {
  return text
    .replace(/\[Page \d+\]/g, ' ')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 28 &&
        s.length <= 420 &&
        /[a-zA-Z]{3,}/.test(s) &&
        !/^https?:\/\//i.test(s)
    );
}

function cleanSnippet(s: string, maxLen = 280): string {
  const normalized = s.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 3)}...`;
}

function buildSectionSummariesLocally(
  chunks: DocumentChunkRecord[],
  pages?: ExtractedPdfPage[]
): DocumentSectionSummary[] {
  const bySection = new Map<
    string,
    { heading: string; pageStart: number; pageEnd: number; texts: string[] }
  >();

  for (const ch of chunks) {
    const heading = (ch.sectionHeading || 'General Content').trim();
    const pageNum = ch.pageNumber || 1;
    const key = heading.toLowerCase();
    const existing = bySection.get(key);
    if (!existing) {
      bySection.set(key, {
        heading,
        pageStart: pageNum,
        pageEnd: pageNum,
        texts: [ch.text],
      });
    } else {
      existing.pageStart = Math.min(existing.pageStart, pageNum);
      existing.pageEnd = Math.max(existing.pageEnd, pageNum);
      existing.texts.push(ch.text);
    }
  }

  // Fallback by page ranges if only one generic heading existed in a multi-page PDF
  if (bySection.size <= 1 && pages && pages.filter((p) => !p.unreadable).length >= 3) {
    return pages
      .filter((p) => !p.unreadable && p.text.trim().length > 20)
      .slice(0, 12)
      .map((p) => {
        const sents = splitCleanSentences(p.text);
        const body = sents.slice(0, 2).join(' ') || cleanSnippet(p.text, 240);
        return {
          heading: p.headingHint || `Page ${p.pageNumber}`,
          pageStart: p.pageNumber,
          pageEnd: p.pageNumber,
          summary: cleanSnippet(body, 320),
        };
      });
  }

  return Array.from(bySection.values())
    .slice(0, 14)
    .map((sec) => {
      const combined = sec.texts.join(' ');
      const sents = splitCleanSentences(combined);
      const picked = sents.slice(0, 2).join(' ') || cleanSnippet(combined, 240);
      return {
        heading: sec.heading.slice(0, 140),
        pageStart: sec.pageStart,
        pageEnd: sec.pageEnd,
        summary: cleanSnippet(picked, 340),
      };
    });
}

function extractConceptsLocally(text: string, topics: string[]): DocumentConcept[] {
  const concepts: DocumentConcept[] = [];
  const seen = new Set<string>();
  const sentences = splitCleanSentences(text);

  // Pattern 1: Explicit definition sentences ("X is defined as ...", "X refers to ...", "X: ...")
  const defRegex =
    /^([A-Z][A-Za-z0-9\s\-/()]{2,48}?)\s+(?:is defined as|refers to|means|is a|is an|represents|enables|manages|handles)\s+(.{15,240})/i;
  const colonRegex = /^([A-Z][A-Za-z0-9\s\-/]{2,42}):\s+(.{15,220})/;

  for (const s of sentences) {
    if (concepts.length >= 7) break;
    const m1 = s.match(defRegex) || s.match(colonRegex);
    if (m1) {
      const term = m1[1].trim().replace(/^the\s+/i, '');
      const key = term.toLowerCase();
      if (term.length >= 3 && !seen.has(key) && term.split(/\s+/).length <= 6) {
        seen.add(key);
        concepts.push({
          term,
          explanation: cleanSnippet(s, 220),
        });
      }
    }
  }

  // Pattern 2: Ground remaining key topics with their richest explanatory sentence in the doc
  for (const topic of topics) {
    if (concepts.length >= 7) break;
    const key = topic.toLowerCase();
    if (seen.has(key)) continue;
    const matchingSentence = sentences.find((s) => s.toLowerCase().includes(key));
    if (matchingSentence) {
      seen.add(key);
      concepts.push({
        term: topic,
        explanation: cleanSnippet(matchingSentence, 220),
      });
    }
  }

  return concepts;
}

function extractRecommendationsLocally(text: string): string[] {
  const cueRegex =
    /\b(?:recommend(?:ed|ation|s)?|should|must|best practice|action item|next step|advise|ensure|mitigate|avoid|prevent|budget|allocate|review|verify|implement)\b/i;
  const sentences = splitCleanSentences(text);
  const picked: string[] = [];
  const seen = new Set<string>();

  for (const s of sentences) {
    if (picked.length >= 6) break;
    if (!cueRegex.test(s)) continue;
    const norm = s.toLowerCase().slice(0, 60);
    if (seen.has(norm)) continue;
    seen.add(norm);
    picked.push(cleanSnippet(s, 230));
  }
  return picked;
}

function buildCohesiveTakeaways(
  text: string,
  sections: DocumentSectionSummary[],
  topics: string[]
): string[] {
  const sentences = splitCleanSentences(text);
  const scored = sentences.map((s, idx) => {
    const lower = s.toLowerCase();
    let score = 0;
    if (/\d+%|\$\d+|\b\d+(?:\.\d+)?\s*(?:ms|s|gb|mb|kb|x|epochs|layers)\b/i.test(s)) score += 3;
    if (
      /\b(?:key|important|finding|result|achieve|outperform|conclude|demonstrate|critical|prevent|strategy|principle|advantage|limit|risk)\b/i.test(
        lower
      )
    ) {
      score += 2.5;
    }
    for (const topic of topics) {
      if (lower.includes(topic.toLowerCase())) score += 1.2;
    }
    // Slight positional coverage spread across doc thirds
    const relativePos = sentences.length > 1 ? idx / (sentences.length - 1) : 0;
    return { s, idx, score, relativePos };
  });

  const picked: string[] = [];
  const usedIdx = new Set<number>();

  // Ensure coverage from early, middle, and late portions when document has many sentences
  const buckets: Array<[number, number]> = [
    [0, 0.34],
    [0.34, 0.68],
    [0.68, 1.01],
  ];
  for (const [lo, hi] of buckets) {
    const bucketCandidates = scored
      .filter((item) => item.relativePos >= lo && item.relativePos < hi && !usedIdx.has(item.idx))
      .sort((a, b) => b.score - a.score);
    for (const cand of bucketCandidates.slice(0, 2)) {
      usedIdx.add(cand.idx);
      picked.push(cleanSnippet(cand.s, 240));
    }
  }

  if (picked.length < 4 && sections.length > 0) {
    for (const sec of sections) {
      if (picked.length >= 6) break;
      const line = `${sec.heading}: ${sec.summary}`;
      if (!picked.some((p) => p.includes(sec.summary.slice(0, 30)))) {
        picked.push(cleanSnippet(line, 240));
      }
    }
  }

  return picked.slice(0, 6);
}

function buildDocumentSpecificQuestions(input: {
  title: string;
  filename: string;
  sections: DocumentSectionSummary[];
  concepts: DocumentConcept[];
  recommendations: string[];
  topics: string[];
  dates: string[];
}): string[] {
  const qs: string[] = [];
  const seen = new Set<string>();
  const addQ = (q: string) => {
    const cleaned = q.replace(/\s+/g, ' ').trim();
    const key = cleaned.toLowerCase();
    if (cleaned.length > 10 && !seen.has(key)) {
      seen.add(key);
      qs.push(cleaned);
    }
  };

  if (input.sections.length >= 2) {
    const secA = input.sections.find((s) => !/overview|main content/i.test(s.heading)) || input.sections[0];
    const secB = input.sections.find((s) => s.heading !== secA.heading);
    if (secA) {
      addQ(`What are the key points explained in "${secA.heading}"?`);
    }
    if (secB) {
      addQ(`How does "${secB.heading}" connect to the rest of ${input.filename}?`);
    }
  }

  for (const c of input.concepts.slice(0, 2)) {
    addQ(`How is ${c.term} defined or applied in ${input.filename}?`);
  }

  if (input.topics.length >= 1 && qs.length < 4) {
    addQ(`What does ${input.filename} conclude about ${input.topics[0]}?`);
  }

  if (input.recommendations.length > 0) {
    addQ(`What specific recommendations or action items are stated in ${input.filename}?`);
  } else if (input.dates.length > 0) {
    addQ(`What dates or milestones are mentioned in ${input.filename}?`);
  }

  if (qs.length < 4) {
    addQ(`What are the main limitations, risks, or open questions in ${input.filename}?`);
  }

  return qs.slice(0, 5);
}

function buildDocumentSpecificActions(input: {
  title: string;
  filename: string;
  concepts: DocumentConcept[];
  sections: DocumentSectionSummary[];
}): DocumentActionSuggestion[] {
  const topicHint = input.concepts[0]?.term || input.sections[0]?.heading || input.title;
  return [
    {
      id: 'act_notes',
      label: 'Create detailed study notes',
      prompt: `Generate structured detailed notes from ${input.filename} covering every major section and finding.`,
      kind: 'notes',
    },
    {
      id: 'act_revision',
      label: 'Generate revision questions',
      prompt: `Create revision questions with grounded answers based strictly on ${input.filename}.`,
      kind: 'revision',
    },
    {
      id: 'act_definitions',
      label: 'Extract key definitions',
      prompt: `Extract and explain all key technical terms and definitions found in ${input.filename}.`,
      kind: 'definitions',
    },
    {
      id: 'act_mindmap',
      label: 'Outline / Mind-map structure',
      prompt: `Build a clear hierarchical outline and topic map of ${input.filename}.`,
      kind: 'mindmap',
    },
    {
      id: 'act_tasks',
      label: 'Turn into actionable tasks',
      prompt: `Extract concrete actionable tasks, recommendations, and next steps from ${input.filename}.`,
      kind: 'tasks',
    },
    {
      id: 'act_concepts',
      label: `Explain ${topicHint.slice(0, 28)} simply`,
      prompt: `Explain the core concepts in ${input.filename} (especially ${topicHint}) in clear, simple language.`,
      kind: 'concepts',
    },
  ];
}

function synthesizeLocally(input: {
  title: string;
  filename: string;
  textContent: string;
  topics: string[];
  dates: string[];
  chunks: DocumentChunkRecord[];
  pages?: ExtractedPdfPage[];
  pageCount: number;
  unreadablePages: number[];
  isScannedOcr: boolean;
}): DocumentIntelligenceSummary {
  const sections = buildSectionSummariesLocally(input.chunks, input.pages);
  const concepts = extractConceptsLocally(input.textContent, input.topics);
  const recommendations = extractRecommendationsLocally(input.textContent);
  const takeaways = buildCohesiveTakeaways(input.textContent, sections, input.topics);
  const sentences = splitCleanSentences(input.textContent);

  const scopeWords = input.topics.length
    ? `covering ${input.topics.slice(0, 4).join(', ')}`
    : 'capturing key concepts and structured details';
  const pageNote =
    input.pageCount > 1
      ? ` across ${input.pageCount} pages`
      : '';
  const leadSentence =
    sentences[0] ||
    cleanSnippet(input.textContent, 240) ||
    `Uploaded document ${input.filename}.`;
  const closingHint =
    sentences.length > 3 ? ` ${cleanSnippet(sentences[sentences.length - 1], 200)}` : '';

  const overview = cleanSnippet(
    `${input.title} (${input.filename}) is a document${pageNote} ${scopeWords}. ${leadSentence}${closingHint}`,
    750
  );

  // Cohesive multi-paragraph detailed summary drawn from early, section-level, and concluding content
  const paragraphs: string[] = [];
  if (sections.length >= 2) {
    paragraphs.push(
      sections
        .slice(0, 4)
        .map((s) => `${s.heading} (Pages ${s.pageStart}${s.pageEnd > s.pageStart ? `–${s.pageEnd}` : ''}): ${s.summary}`)
        .join(' ')
    );
    if (sections.length > 4) {
      paragraphs.push(
        sections
          .slice(4, 8)
          .map((s) => `${s.heading}: ${s.summary}`)
          .join(' ')
      );
    }
  } else {
    const firstPara = sentences.slice(0, 3).join(' ');
    const midStart = Math.floor(sentences.length / 2);
    const secondPara = sentences.length >= 5 ? sentences.slice(midStart, midStart + 3).join(' ') : '';
    if (firstPara) paragraphs.push(firstPara);
    if (secondPara) paragraphs.push(secondPara);
  }
  if (!paragraphs.length && input.textContent.trim()) {
    paragraphs.push(cleanSnippet(input.textContent, 600));
  }

  const detailedSummary = paragraphs.join('\n\n').slice(0, 6000);
  const suggestedQuestions = buildDocumentSpecificQuestions({
    title: input.title,
    filename: input.filename,
    sections,
    concepts,
    recommendations,
    topics: input.topics,
    dates: input.dates,
  });
  const suggestedActions = buildDocumentSpecificActions({
    title: input.title,
    filename: input.filename,
    concepts,
    sections,
  });

  return {
    overview,
    detailedSummary: detailedSummary || overview,
    keyTakeaways: takeaways.length ? takeaways : [overview],
    importantConcepts: concepts,
    importantDatesAndDeadlines: input.dates.slice(0, 10),
    recommendationsAndActionItems: recommendations,
    sections,
    suggestedQuestions,
    suggestedActions,
    pageCount: input.pageCount,
    unreadablePages: input.unreadablePages,
    isScannedOcr: input.isScannedOcr,
  };
}

export async function generateDocumentIntelligenceSummary(input: {
  title: string;
  filename: string;
  sourceType: string;
  textContent: string;
  topics: string[];
  dates: string[];
  chunks: DocumentChunkRecord[];
  pages?: ExtractedPdfPage[];
  pageCount?: number;
  unreadablePages?: number[];
  isScannedOcr?: boolean;
}): Promise<DocumentIntelligenceSummary> {
  const pageCount = input.pageCount ?? (input.pages?.length || (input.textContent ? 1 : 0));
  const unreadablePages = input.unreadablePages ?? [];
  const isScannedOcr = Boolean(input.isScannedOcr);

  if (!isGeminiConfigured() || input.textContent.trim().length < 20) {
    return synthesizeLocally({
      title: input.title,
      filename: input.filename,
      textContent: input.textContent,
      topics: input.topics,
      dates: input.dates,
      chunks: input.chunks,
      pages: input.pages,
      pageCount,
      unreadablePages,
      isScannedOcr,
    });
  }

  try {
    const ai = getAiClient();
    const detectedHeadings = Array.from(
      new Set(
        input.chunks
          .map((c) => c.sectionHeading)
          .filter(Boolean)
          .concat(
            input.textContent
              .split(/\r?\n/)
              .map((l) => looksLikeSectionHeading(l) || '')
              .filter(Boolean)
          )
      )
    ).slice(0, 20);

    const isLongDoc = input.textContent.length > 18000 || pageCount > 6;
    const excerptForModel = isLongDoc
      ? [
          input.textContent.slice(0, 16000),
          input.textContent.slice(
            Math.floor(input.textContent.length * 0.45),
            Math.floor(input.textContent.length * 0.45) + 12000
          ),
          input.textContent.slice(-12000),
        ].join('\n\n--- [SECTION EXCERPT] ---\n\n')
      : input.textContent.slice(0, 40000);

    const prompt = [
      `Analyze "${input.filename}" (title: "${input.title}", type: ${input.sourceType}, pages: ${pageCount}).`,
      detectedHeadings.length ? `Detected headings: ${detectedHeadings.join(' | ')}` : '',
      unreadablePages.length
        ? `Note: pages ${unreadablePages.join(', ')} had no extractable text layer.`
        : '',
      'Generate a comprehensive, well-written, coherent structured summary strictly grounded in the text:',
      '- overview: clear introductory paragraph explaining what the document is about.',
      '- detailedSummary: 2-4 coherent explanatory paragraphs adapting depth to document complexity (not raw sentence copying).',
      '- keyTakeaways: 4-7 crisp bullet points of the most important points.',
      '- importantConcepts: up to 8 technical terms/concepts with clear grounded explanations.',
      '- importantDatesAndDeadlines: explicit dates, timelines, or deadlines mentioned.',
      '- recommendationsAndActionItems: explicit recommendations, conclusions, or action items.',
      `- sections: ${isLongDoc ? '3-10' : 'up to 6'} section summaries with heading, pageStart, pageEnd, summary.`,
      '- suggestedQuestions: 4-5 SPECIFIC follow-up questions tailored directly to this document’s content (NO generic questions).',
      '\n--- DOCUMENT CONTENT ---\n' + excerptForModel,
    ]
      .filter(Boolean)
      .join('\n');

    const response = await withTimeout(
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are the Mindgrove Document Intelligence Engine. Produce accurate, structured, cohesive JSON summaries grounded strictly in the provided document.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overview: { type: Type.STRING },
              detailedSummary: { type: Type.STRING },
              keyTakeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
              importantConcepts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                  required: ['term', 'explanation'],
                },
              },
              importantDatesAndDeadlines: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendationsAndActionItems: { type: Type.ARRAY, items: { type: Type.STRING } },
              sections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    heading: { type: Type.STRING },
                    pageStart: { type: Type.NUMBER },
                    pageEnd: { type: Type.NUMBER },
                    summary: { type: Type.STRING },
                  },
                  required: ['heading', 'pageStart', 'pageEnd', 'summary'],
                },
              },
              suggestedQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'overview',
              'detailedSummary',
              'keyTakeaways',
              'importantConcepts',
              'importantDatesAndDeadlines',
              'recommendationsAndActionItems',
              'sections',
              'suggestedQuestions',
            ],
          },
        },
      }),
      'Gemini structured document summary',
      45000
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<DocumentIntelligenceSummary>;
    const concepts = Array.isArray(parsed.importantConcepts)
      ? parsed.importantConcepts
          .filter((c) => c && c.term && c.explanation)
          .slice(0, 10)
          .map((c) => ({
            term: String(c.term).slice(0, 120),
            explanation: String(c.explanation).slice(0, 400),
          }))
      : [];
    const sections = Array.isArray(parsed.sections)
      ? parsed.sections
          .filter((s) => s && s.heading && s.summary)
          .slice(0, 16)
          .map((s) => ({
            heading: String(s.heading).slice(0, 140),
            pageStart: Math.max(1, Number(s.pageStart) || 1),
            pageEnd: Math.max(1, Number(s.pageEnd) || Number(s.pageStart) || 1),
            summary: String(s.summary).slice(0, 600),
          }))
      : [];

    const suggestedActions = buildDocumentSpecificActions({
      title: input.title,
      filename: input.filename,
      concepts,
      sections,
    });

    return {
      overview: String(parsed.overview || '').slice(0, 3500) || `Summary of ${input.filename}.`,
      detailedSummary:
        String(parsed.detailedSummary || parsed.overview || '').slice(0, 14000),
      keyTakeaways: Array.isArray(parsed.keyTakeaways)
        ? parsed.keyTakeaways.map(String).filter(Boolean).slice(0, 10)
        : [],
      importantConcepts: concepts,
      importantDatesAndDeadlines: Array.isArray(parsed.importantDatesAndDeadlines)
        ? parsed.importantDatesAndDeadlines.map(String).filter(Boolean).slice(0, 12)
        : input.dates.slice(0, 10),
      recommendationsAndActionItems: Array.isArray(parsed.recommendationsAndActionItems)
        ? parsed.recommendationsAndActionItems.map(String).filter(Boolean).slice(0, 10)
        : [],
      sections,
      suggestedQuestions: Array.isArray(parsed.suggestedQuestions)
        ? parsed.suggestedQuestions.map(String).filter(Boolean).slice(0, 6)
        : [],
      suggestedActions,
      pageCount,
      unreadablePages,
      isScannedOcr,
    };
  } catch (err) {
    console.warn('Falling back to deterministic structured document summary:', err);
    return synthesizeLocally({
      title: input.title,
      filename: input.filename,
      textContent: input.textContent,
      topics: input.topics,
      dates: input.dates,
      chunks: input.chunks,
      pages: input.pages,
      pageCount,
      unreadablePages,
      isScannedOcr,
    });
  }
}

function isDocumentOverviewOrActionRequest(
  question: string,
  actionKind?: DocumentActionKind
): DocumentActionKind | 'overview' | 'limitations' | 'conclusions' | 'sections' | null {
  if (actionKind) return actionKind;
  const q = question.toLowerCase();
  if (/\b(?:detailed\s+(?:study\s+)?notes|study\s+notes|bulleted?\s+notes)\b/.test(q)) {
    return 'notes';
  }
  if (/\b(?:revision\s+question|quiz|practice\s+question|test\s+me)\b/.test(q)) {
    return 'revision';
  }
  if (/\b(?:key\s+definitions?|glossary|define\s+terms?)\b/.test(q)) {
    return 'definitions';
  }
  if (/\b(?:outline|mind[-\s]?map|structure|chapter[-\s]?wise|section[-\s]?by[-\s]?section|table\s+of\s+contents)\b/.test(q)) {
    return 'mindmap';
  }
  if (/\b(?:actionable\s+tasks?|action\s+items?|next\s+steps?|recommendations?)\b/.test(q)) {
    return 'tasks';
  }
  if (/\b(?:simplify|simple\s+language|eli5|explain\s+this\s+document|what\s+is\s+this\s+(?:file|pdf|document)\s+about|summarize\s+this)\b/.test(q)) {
    return 'overview';
  }
  if (/\b(?:limitation|limitations|weakness|drawback|future\s+work)\b/.test(q)) {
    return 'limitations';
  }
  if (/\b(?:conclusion|conclusions|main\s+findings|key\s+takeaways)\b/.test(q)) {
    return 'conclusions';
  }
  return null;
}

function buildActionResponseLocally(params: {
  mode: DocumentActionKind | 'overview' | 'limitations' | 'conclusions' | 'sections';
  documentId: string;
  filename: string;
  title: string;
  intel?: DocumentIntelligenceSummary;
  docChunks: DocumentChunkRecord[];
  question: string;
}): DocumentQaResponse | null {
  const { mode, documentId, filename, title, intel, docChunks } = params;
  const makeCitations = (subset: DocumentChunkRecord[]): DocumentQaCitation[] =>
    subset.slice(0, 4).map((c, idx) => ({
      chunkId: c.id,
      filename,
      pageNumber: c.pageNumber,
      sectionHeading: c.sectionHeading,
      excerpt: selectBestChunkExcerpt(c.text, params.question),
      score: Math.max(78, 96 - idx * 5),
    }));

  if (mode === 'overview' && intel) {
    const lines = [
      `Based on **${filename}** (${title}):`,
      '',
      `**Overview:** ${intel.overview}`,
      '',
      ...(intel.keyTakeaways.length
        ? ['**Key Points:**', ...intel.keyTakeaways.slice(0, 4).map((t) => `• ${t}`)]
        : []),
    ];
    return {
      documentId,
      filename,
      found: true,
      answerMode: 'explicit',
      answer: lines.join('\n'),
      citations: makeCitations(docChunks.slice(0, 3)),
    };
  }

  if (mode === 'notes' && intel) {
    const lines = [
      `Detailed Notes from **${filename}**:`,
      '',
      intel.detailedSummary || intel.overview,
      '',
      ...(intel.sections.length
        ? [
            '**Section Breakdown:**',
            ...intel.sections.map(
              (s) =>
                `• **${s.heading}** (Page ${s.pageStart}${s.pageEnd > s.pageStart ? `–${s.pageEnd}` : ''}): ${s.summary}`
            ),
          ]
        : []),
      ...(intel.keyTakeaways.length
        ? ['', '**Key Takeaways:**', ...intel.keyTakeaways.map((t) => `• ${t}`)]
        : []),
    ];
    return {
      documentId,
      filename,
      found: true,
      answerMode: 'explicit',
      answer: lines.join('\n'),
      citations: makeCitations(docChunks.slice(0, 4)),
    };
  }

  if (mode === 'definitions' && intel) {
    if (!intel.importantConcepts.length) return null;
    const lines = [
      `Key Concepts & Definitions in **${filename}**:`,
      '',
      ...intel.importantConcepts.map((c) => `• **${c.term}**: ${c.explanation}`),
    ];
    return {
      documentId,
      filename,
      found: true,
      answerMode: 'explicit',
      answer: lines.join('\n'),
      citations: makeCitations(docChunks.slice(0, 3)),
    };
  }

  if (mode === 'mindmap' && intel) {
    const lines = [
      `Document Outline & Topic Map for **${filename}**:`,
      '',
      ...(intel.sections.length
        ? intel.sections.map(
            (s, i) =>
              `${i + 1}. **${s.heading}** (Page ${s.pageStart}${s.pageEnd > s.pageStart ? `–${s.pageEnd}` : ''})\n   ${s.summary}`
          )
        : docChunks.slice(0, 6).map((c, i) => `${i + 1}. **${c.sectionHeading}** — ${selectBestChunkExcerpt(c.text, '')}`)),
    ];
    return {
      documentId,
      filename,
      found: true,
      answerMode: 'explicit',
      answer: lines.join('\n'),
      citations: makeCitations(docChunks.slice(0, 4)),
    };
  }

  if (mode === 'revision' && intel) {
    const qs = [
      ...intel.suggestedQuestions,
      ...intel.importantConcepts.slice(0, 2).map((c) => `Explain "${c.term}" as presented in ${filename}.`),
    ].slice(0, 5);
    const lines = [
      `Revision Questions grounded in **${filename}**:`,
      '',
      ...qs.map((q, idx) => {
        const answerHint =
          intel.keyTakeaways[idx] ||
          intel.importantConcepts[idx]?.explanation ||
          intel.sections[idx]?.summary ||
          intel.overview;
        return `${idx + 1}. **Q:** ${q}\n   **Grounded Answer:** ${answerHint}`;
      }),
    ];
    return {
      documentId,
      filename,
      found: true,
      answerMode: 'interpreted',
      answer: lines.join('\n'),
      citations: makeCitations(docChunks.slice(0, 3)),
    };
  }

  if (mode === 'tasks' && intel) {
    if (!intel.recommendationsAndActionItems.length && !intel.importantDatesAndDeadlines.length) {
      return null;
    }
    const lines = [
      `Recommendations & Actionable Items in **${filename}**:`,
      '',
      ...intel.recommendationsAndActionItems.map((r) => `• ${r}`),
      ...(intel.importantDatesAndDeadlines.length
        ? ['', '**Mentioned Dates / Deadlines:**', ...intel.importantDatesAndDeadlines.map((d) => `• ${d}`)]
        : []),
    ];
    return {
      documentId,
      filename,
      found: true,
      answerMode: 'explicit',
      answer: lines.join('\n'),
      citations: makeCitations(docChunks.slice(0, 3)),
    };
  }

  if (mode === 'concepts' && intel) {
    const lines = [
      `Core Concepts from **${filename}** explained clearly:`,
      '',
      intel.overview,
      '',
      ...intel.importantConcepts.map((c) => `• **${c.term}**: ${c.explanation}`),
    ];
    return {
      documentId,
      filename,
      found: true,
      answerMode: 'interpreted',
      answer: lines.join('\n'),
      citations: makeCitations(docChunks.slice(0, 3)),
    };
  }

  if (mode === 'conclusions' && intel) {
    const lines = [
      `Main Findings & Conclusions in **${filename}**:`,
      '',
      ...intel.keyTakeaways.map((t) => `• ${t}`),
      ...(intel.recommendationsAndActionItems.length
        ? ['', '**Closing Recommendations:**', ...intel.recommendationsAndActionItems.slice(0, 3).map((r) => `• ${r}`)]
        : []),
    ];
    return {
      documentId,
      filename,
      found: true,
      answerMode: 'explicit',
      answer: lines.join('\n'),
      citations: makeCitations(docChunks.slice(-3)),
    };
  }

  return null;
}

export async function answerDocumentQuestion(input: {
  documentId: string;
  filename: string;
  title: string;
  rawContent: string;
  documentIntelligence?: DocumentIntelligenceSummary;
  chunks: DocumentChunkRecord[];
  question: string;
  actionKind?: DocumentActionKind;
  queryEmbedding?: number[];
}): Promise<DocumentQaResponse> {
  const filename = (input.filename || input.title || 'this document').trim();
  const notFoundReply = (): DocumentQaResponse => ({
    documentId: input.documentId,
    filename,
    found: false,
    answerMode: 'not_found',
    answer: `I couldn't find this information in ${filename}.`,
    citations: [],
  });

  // CRITICAL ISOLATION RULE: Filter strictly by active documentId BEFORE any ranking or LLM prompt.
  let docChunks = (input.chunks || []).filter((c) => c.documentId === input.documentId);
  if (docChunks.length === 0 && input.rawContent.trim()) {
    const { buildDocumentChunks } = await import('./chunker.ts');
    docChunks = buildDocumentChunks({
      documentId: input.documentId,
      filename,
      textContent: input.rawContent,
      createdAt: new Date().toISOString(),
    });
  }

  if (docChunks.length === 0) {
    return notFoundReply();
  }

  const detectedMode = isDocumentOverviewOrActionRequest(input.question, input.actionKind);
  if (!isGeminiConfigured() && detectedMode) {
    const actionRes = buildActionResponseLocally({
      mode: detectedMode,
      documentId: input.documentId,
      filename,
      title: input.title,
      intel: input.documentIntelligence,
      docChunks,
      question: input.question,
    });
    if (actionRes) return actionRes;
  }

  const ranked = scoreChunksHybrid({
    query: input.question,
    chunks: docChunks,
    queryEmbedding: input.queryEmbedding,
  });

  const queryTerms = extractQueryTerms(input.question);
  const bigrams = extractBigrams(queryTerms);

  // Strict grounding check: verify active document actually contains the question's core concepts
  const combinedDocLower = docChunks
    .map((c) => `${c.sectionHeading} ${c.text}`)
    .join(' ')
    .toLowerCase();

  let matchedAcrossDoc = 0;
  for (const term of queryTerms) {
    const stem = stemToken(term);
    if (combinedDocLower.includes(term) || (stem.length >= 3 && combinedDocLower.includes(stem))) {
      matchedAcrossDoc += 1;
    }
  }
  const bigramHit = bigrams.some((bg) => combinedDocLower.includes(bg));
  const minRequiredTerms =
    queryTerms.length <= 1
      ? queryTerms.length
      : queryTerms.length === 2
        ? 1
        : Math.ceil(queryTerms.length * 0.45);

  const topCandidate = ranked[0];
  const hasLexicalEvidence =
    queryTerms.length === 0
      ? Boolean(detectedMode)
      : matchedAcrossDoc >= minRequiredTerms &&
        (bigramHit || (topCandidate?.matchedTermCount || 0) >= 1) &&
        (topCandidate?.score || 0) >= 0.12;

  const hasVectorEvidence =
    (input.queryEmbedding?.length || 0) > 0 &&
    (topCandidate?.vectorScore || 0) >= 0.56 &&
    matchedAcrossDoc >= 1;

  if (!detectedMode && !hasLexicalEvidence && !hasVectorEvidence) {
    return notFoundReply();
  }

  const topChunks = ranked
    .filter((r) => r.matchedTermCount > 0 || r.vectorScore >= 0.45 || detectedMode)
    .slice(0, 6);

  if (!topChunks.length) {
    return notFoundReply();
  }

  if (isGeminiConfigured()) {
    try {
      const ai = getAiClient();
      const payload = {
        activeDocument: {
          documentId: input.documentId,
          filename,
          title: input.title,
          overview: input.documentIntelligence?.overview || '',
        },
        question: input.question,
        actionKind: input.actionKind || null,
        retrievedDocumentChunks: topChunks.map((item) => ({
          chunkId: item.chunk.id,
          filename: item.chunk.filename,
          pageNumber: item.chunk.pageNumber,
          sectionHeading: item.chunk.sectionHeading,
          relevance: Number(item.score.toFixed(3)),
          text: item.chunk.text,
        })),
      };

      const response = await withTimeout(
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: JSON.stringify(payload, null, 2),
          config: {
            systemInstruction:
              `You are Mindgrove Document Intelligence Assistant answering strictly about ONE active document: "${filename}" (ID: ${input.documentId}). ` +
              `Use ONLY the provided retrievedDocumentChunks and activeDocument metadata. NEVER use outside knowledge or infer missing facts. ` +
              `If the answer is not present in the provided chunks, set found=false, answerMode="not_found", and answer EXACTLY: "I couldn't find this information in ${filename}." ` +
              `When found=true, clearly distinguish explicit facts (answerMode="explicit") vs reasonable synthesis across sections (answerMode="interpreted"), and cite exact chunkId(s) with verbatim excerpts.`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                found: { type: Type.BOOLEAN },
                answerMode: { type: Type.STRING },
                answer: { type: Type.STRING },
                citations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      chunkId: { type: Type.STRING },
                      excerpt: { type: Type.STRING },
                    },
                    required: ['chunkId', 'excerpt'],
                  },
                },
              },
              required: ['found', 'answerMode', 'answer', 'citations'],
            },
          },
        }),
        'Document-scoped Q&A',
        35000
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        found?: boolean;
        answerMode?: string;
        answer?: string;
        citations?: Array<{ chunkId?: string; excerpt?: string }>;
      };

      if (!parsed.found) {
        return notFoundReply();
      }

      const chunkById = new Map(topChunks.map((t) => [t.chunk.id, t]));
      const citations: DocumentQaCitation[] = [];
      for (const c of parsed.citations || []) {
        const hit = c.chunkId ? chunkById.get(c.chunkId) : undefined;
        if (hit) {
          citations.push({
            chunkId: hit.chunk.id,
            filename,
            pageNumber: hit.chunk.pageNumber,
            sectionHeading: hit.chunk.sectionHeading,
            excerpt: cleanSnippet(String(c.excerpt || hit.chunk.text), 280),
            score: Math.round(Math.min(0.99, Math.max(0.35, hit.score)) * 100),
          });
        }
      }
      if (!citations.length) {
        citations.push({
          chunkId: topChunks[0].chunk.id,
          filename,
          pageNumber: topChunks[0].chunk.pageNumber,
          sectionHeading: topChunks[0].chunk.sectionHeading,
          excerpt: selectBestChunkExcerpt(topChunks[0].chunk.text, input.question),
          score: Math.round(Math.min(0.99, Math.max(0.4, topChunks[0].score)) * 100),
        });
      }

      const mode =
        parsed.answerMode === 'interpreted' ? 'interpreted' : 'explicit';
      return {
        documentId: input.documentId,
        filename,
        found: true,
        answerMode: mode,
        answer: String(parsed.answer || '').trim(),
        citations,
      };
    } catch (err) {
      console.warn('Gemini document QA fallback to local grounded retrieval:', err);
    }
  }

  // Deterministic grounded Q&A using ONLY topChunks of this document
  const citations: DocumentQaCitation[] = topChunks.slice(0, 3).map((item) => ({
    chunkId: item.chunk.id,
    filename,
    pageNumber: item.chunk.pageNumber,
    sectionHeading: item.chunk.sectionHeading,
    excerpt: selectBestChunkExcerpt(item.chunk.text, input.question),
    score: Math.round(Math.min(0.99, Math.max(0.35, item.score)) * 100),
  }));

  const bulletParts = citations.map((c) => {
    const loc = [
      c.pageNumber ? `Page ${c.pageNumber}` : null,
      c.sectionHeading ? `Section "${c.sectionHeading}"` : null,
    ]
      .filter(Boolean)
      .join(' · ');
    return `• ${loc ? `[${loc}] ` : ''}${c.excerpt}`;
  });

  const answerMode = citations.length > 1 ? 'interpreted' : 'explicit';
  const headerLine = `From **${filename}** (${answerMode === 'explicit' ? 'Explicitly stated in document' : 'Synthesized across matched sections'}):`;

  return {
    documentId: input.documentId,
    filename,
    found: true,
    answerMode,
    answer: `${headerLine}\n\n${bulletParts.join('\n')}`,
    citations,
  };
}
