import { GoogleGenAI, Type } from '@google/genai';
import {
  KNOWLEDGE_CATEGORIES,
  type DecisionOptionAnalysis,
  type KnowledgeCategory,
  type SearchCitation,
} from '../src/types/mindgrove.ts';
import {
  analyzeDecisionLocally,
  analyzeLocally,
  answerKnowledgeQueryLocally,
} from './localAnalyzer.ts';
import type { StoredMemoryRecord } from './store.ts';

export class GeminiUnavailableError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 503) {
    super(message);
    this.statusCode = statusCode;
  }
}

const GEMINI_REQUEST_TIMEOUT_MS = 45000;

async function withTimeout<T>(promise: Promise<T>, label: string, ms = GEMINI_REQUEST_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(
            new GeminiUnavailableError(
              `${label} timed out after ${Math.round(ms / 1000)} seconds. Please retry.`,
              504
            )
          );
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new GeminiUnavailableError(
      'GEMINI_API_KEY is not configured yet. Add it in Settings > Secrets to enable AI extraction, embeddings, and reasoning.',
      503
    );
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeCategory(raw: string | undefined): KnowledgeCategory {
  if (!raw) return 'Notes';
  const match = KNOWLEDGE_CATEGORIES.find(
    (cat) => cat.toLowerCase() === raw.trim().toLowerCase()
  );
  return match || 'Notes';
}

export interface ExtractedMemoryAnalysis {
  title: string;
  category: KnowledgeCategory;
  summary: string;
  extractedText: string;
  topics: string[];
  people: string[];
  dates: string[];
  actionableDeadlines: Array<{
    title: string;
    dueDate: string | null;
    rawDateText: string;
    contextQuote: string;
    confidence: 'high' | 'medium' | 'low';
    isAmbiguous: boolean;
    ambiguityNote?: string;
  }>;
}

export async function analyzeAndExtractMemory(input: {
  sourceLabel: string;
  sourceType: 'pdf' | 'txt' | 'docx' | 'note' | 'image' | 'url' | 'youtube';
  textContent?: string;
  inlineFile?: { mimeType: string; base64Data: string };
  explicitTitle?: string;
  overrideCategory?: KnowledgeCategory;
  referenceDateIso: string;
}): Promise<ExtractedMemoryAnalysis> {
  if (!isGeminiConfigured()) {
    return analyzeLocally(input);
  }
  const ai = getAiClient();

  const promptText = [
    `Analyze the following personal knowledge item for Mindgrove (reference current ISO timestamp: ${input.referenceDateIso}).`,
    `Source type: ${input.sourceType}. Source label: ${input.sourceLabel}.`,
    'Tasks:',
    '1. Extract clean readable text (`extractedText`). If an image or PDF is attached, transcribe/OCR all meaningful text accurately.',
    '2. Generate a concise title (`title`) and clear factual summary (`summary`, 2-3 sentences).',
    `3. Choose the single best category from: ${KNOWLEDGE_CATEGORIES.join(', ')}.`,
    '4. Extract up to 6 concise key topics (`topics`), any people/collaborators explicitly named (`people`), and explicit dates mentioned (`dates`).',
    '5. Detect genuine actionable deadlines, meetings, submissions, or reminders (`actionableDeadlines`).',
    '   - Include the exact supporting `contextQuote` from the content.',
    '   - If a date is relative or vague (e.g. "next Friday", "end of month", "soon"), set `isAmbiguous: true`, explain in `ambiguityNote`, and provide best ISO estimate or empty string if unknown.',
    '   - Never invent people, dates, or deadlines not grounded in the input.',
    input.textContent ? `\n--- INPUT CONTENT ---\n${input.textContent.slice(0, 32000)}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (input.inlineFile) {
    parts.push({
      inlineData: {
        mimeType: input.inlineFile.mimeType,
        data: input.inlineFile.base64Data,
      },
    });
  }
  parts.push({ text: promptText });

  const response = await withTimeout(
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
    config: {
      systemInstruction:
        'You are the Mindgrove Knowledge Extraction Engine. Return strictly factual JSON grounded only in the provided source.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          category: { type: Type.STRING },
          summary: { type: Type.STRING },
          extractedText: { type: Type.STRING },
          topics: { type: Type.ARRAY, items: { type: Type.STRING } },
          people: { type: Type.ARRAY, items: { type: Type.STRING } },
          dates: { type: Type.ARRAY, items: { type: Type.STRING } },
          actionableDeadlines: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                dueDate: { type: Type.STRING },
                rawDateText: { type: Type.STRING },
                contextQuote: { type: Type.STRING },
                confidence: { type: Type.STRING },
                isAmbiguous: { type: Type.BOOLEAN },
                ambiguityNote: { type: Type.STRING },
              },
              required: ['title', 'rawDateText', 'contextQuote', 'confidence', 'isAmbiguous'],
            },
          },
        },
        required: [
          'title',
          'category',
          'summary',
          'extractedText',
          'topics',
          'people',
          'dates',
          'actionableDeadlines',
        ],
      },
    },
  }),
    'Gemini document analysis'
  );

  const rawJson = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawJson) as {
    title?: string;
    category?: string;
    summary?: string;
    extractedText?: string;
    topics?: string[];
    people?: string[];
    dates?: string[];
    actionableDeadlines?: Array<{
      title?: string;
      dueDate?: string;
      rawDateText?: string;
      contextQuote?: string;
      confidence?: string;
      isAmbiguous?: boolean;
      ambiguityNote?: string;
    }>;
  };

  const validDateOrNull = (val: string | undefined): string | null => {
    if (!val || !val.trim()) return null;
    const d = new Date(val.trim());
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };

  return {
    title: (input.explicitTitle?.trim() || parsed.title || input.sourceLabel).trim().slice(0, 140),
    category: input.overrideCategory || normalizeCategory(parsed.category),
    summary: (parsed.summary || 'Extracted knowledge memory.').trim().slice(0, 1200),
    extractedText: (parsed.extractedText || input.textContent || '').trim().slice(0, 40000),
    topics: Array.isArray(parsed.topics)
      ? parsed.topics.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
      : [],
    people: Array.isArray(parsed.people)
      ? parsed.people.map((p) => String(p).trim()).filter(Boolean).slice(0, 8)
      : [],
    dates: Array.isArray(parsed.dates)
      ? parsed.dates.map((d) => String(d).trim()).filter(Boolean).slice(0, 8)
      : [],
    actionableDeadlines: Array.isArray(parsed.actionableDeadlines)
      ? parsed.actionableDeadlines
          .filter((d) => d.title && d.contextQuote)
          .slice(0, 6)
          .map((d) => {
            const conf =
              d.confidence === 'high' || d.confidence === 'low' ? d.confidence : 'medium';
            return {
              title: String(d.title).trim().slice(0, 160),
              dueDate: validDateOrNull(d.dueDate),
              rawDateText: String(d.rawDateText || 'Unspecified date').trim().slice(0, 80),
              contextQuote: String(d.contextQuote).trim().slice(0, 400),
              confidence: conf,
              isAmbiguous: Boolean(d.isAmbiguous),
              ambiguityNote: d.ambiguityNote ? String(d.ambiguityNote).trim().slice(0, 240) : undefined,
            };
          })
      : [],
  };
}

export async function embedText(text: string): Promise<number[]> {
  if (!isGeminiConfigured()) return [];
  const ai = getAiClient();
  const normalized = text.trim().slice(0, 12000);
  if (!normalized) return [];
  const result = await withTimeout(
    ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: normalized,
    }),
    'Gemini embedding generation',
    25000
  );
  return result.embeddings?.[0]?.values ?? [];
}

export async function answerKnowledgeQuery(
  query: string,
  candidates: Array<{ memory: StoredMemoryRecord; score: number }>
): Promise<{
  answer: string;
  found: boolean;
  citations: SearchCitation[];
}> {
  if (!candidates.length) {
    return {
      answer:
        "I couldn't find any stored memories in your Mindgrove workspace relevant to that question yet. Try ingesting a document, note, or link first.",
      found: false,
      citations: [],
    };
  }

  if (!isGeminiConfigured()) {
    return answerKnowledgeQueryLocally(query, candidates);
  }

  const ai = getAiClient();
  const contextPayload = candidates.map(({ memory, score }) => ({
    memoryId: memory.id,
    title: memory.title,
    category: memory.category,
    sourceLabel: memory.sourceLabel,
    createdAt: memory.createdAt,
    similarityScore: Number(score.toFixed(3)),
    topics: memory.topics,
    people: memory.people,
    summary: memory.summary,
    excerpt: memory.rawContent.slice(0, 2600),
  }));

  const response = await withTimeout(
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `User question: "${query}"\n\nRetrieved memories:\n${JSON.stringify(contextPayload, null, 2)}`,
    config: {
      systemInstruction:
        'You are Mindgrove Semantic RAG Assistant. Answer ONLY using the provided Retrieved memories. ' +
        'Every claim must be supported by the cited memoryId(s). ' +
        'If the retrieved memories do NOT contain enough information to answer the question reliably, set found=false and clearly explain what was not found—NEVER fabricate or guess facts.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          found: { type: Type.BOOLEAN },
          answer: { type: Type.STRING },
          citations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                memoryId: { type: Type.STRING },
                excerpt: { type: Type.STRING },
              },
              required: ['memoryId', 'excerpt'],
            },
          },
        },
        required: ['found', 'answer', 'citations'],
      },
    },
  }),
    'Gemini knowledge query'
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    found?: boolean;
    answer?: string;
    citations?: Array<{ memoryId?: string; excerpt?: string }>;
  };

  const memoryLookup = new Map(candidates.map((c) => [c.memory.id, c]));
  const citations: SearchCitation[] = [];
  for (const item of parsed.citations || []) {
    const match = item.memoryId ? memoryLookup.get(item.memoryId) : undefined;
    if (match) {
      citations.push({
        memoryId: match.memory.id,
        title: match.memory.title,
        category: match.memory.category,
        sourceLabel: match.memory.sourceLabel,
        relevanceScore: Math.round(match.score * 100),
        excerpt: String(item.excerpt || match.memory.summary).slice(0, 280),
      });
    }
  }

  return {
    found: Boolean(parsed.found),
    answer: (
      parsed.answer ||
      "I couldn't find a grounded answer to that question in your stored memories."
    ).trim(),
    citations,
  };
}

export async function analyzeDecisionWithGemini(
  input: {
    title: string;
    context: string;
    priorities: string[];
    options: string[];
  },
  contextMemories: StoredMemoryRecord[]
): Promise<{
  recommendedOption: string;
  rationale: string;
  optionBreakdown: DecisionOptionAnalysis[];
  uncertaintiesAndTradeoffs: string[];
}> {
  if (!isGeminiConfigured()) {
    return analyzeDecisionLocally(input, contextMemories);
  }
  const ai = getAiClient();

  const memoryContext = contextMemories.map((m) => ({
    title: m.title,
    category: m.category,
    summary: m.summary,
    excerpt: m.rawContent.slice(0, 900),
  }));

  const response = await withTimeout(
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: JSON.stringify(
      {
        decisionTitle: input.title,
        backgroundContext: input.context,
        userPriorities: input.priorities,
        optionsToEvaluate: input.options,
        relevantPersonalMemories: memoryContext,
      },
      null,
      2
    ),
    config: {
      systemInstruction:
        'You are the Mindgrove Decision Assistant. Evaluate each option objectively against the user priorities and any relevant personal memories. ' +
        'Highlight concrete pros, cons, risk notes, a 0-100 alignment score per option, a recommended option with explicit rationale, and honest uncertainties/trade-offs.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendedOption: { type: Type.STRING },
          rationale: { type: Type.STRING },
          optionBreakdown: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                option: { type: Type.STRING },
                score: { type: Type.NUMBER },
                pros: { type: Type.ARRAY, items: { type: Type.STRING } },
                cons: { type: Type.ARRAY, items: { type: Type.STRING } },
                riskNote: { type: Type.STRING },
              },
              required: ['option', 'score', 'pros', 'cons', 'riskNote'],
            },
          },
          uncertaintiesAndTradeoffs: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'recommendedOption',
          'rationale',
          'optionBreakdown',
          'uncertaintiesAndTradeoffs',
        ],
      },
    },
  }),
    'Gemini decision analysis'
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    recommendedOption?: string;
    rationale?: string;
    optionBreakdown?: DecisionOptionAnalysis[];
    uncertaintiesAndTradeoffs?: string[];
  };

  return {
    recommendedOption: parsed.recommendedOption || input.options[0] || '',
    rationale: parsed.rationale || 'Evaluated options against your stated priorities.',
    optionBreakdown: Array.isArray(parsed.optionBreakdown) ? parsed.optionBreakdown : [],
    uncertaintiesAndTradeoffs: Array.isArray(parsed.uncertaintiesAndTradeoffs)
      ? parsed.uncertaintiesAndTradeoffs
      : [],
  };
}
