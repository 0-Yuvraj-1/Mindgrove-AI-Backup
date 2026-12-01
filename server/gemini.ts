import { GoogleGenAI, Type } from '@google/genai';
import {
  KNOWLEDGE_CATEGORIES,
  type DecisionOptionAnalysis,
  type KnowledgeCategory,
  type KnowledgeConversationTurn,
  type SearchAnswerSource,
  type SearchCitation,
} from '../src/types/mindgrove.ts';
import {
  buildVerifiedCitations,
  type RankedDeadlineMatch,
  type RankedMemoryMatch,
  type RankedNodeMatch,
  type RankedTaskMatch,
} from './knowledgeSearch.ts';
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
    input.textContent ? `\n--- INPUT CONTENT ---\n${input.textContent.slice(0, 48000)}` : '',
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
    extractedText: (parsed.extractedText || input.textContent || '').trim().slice(0, 240000),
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
  candidates: RankedMemoryMatch[],
  extras?: {
    nodes?: RankedNodeMatch[];
    tasks?: RankedTaskMatch[];
    deadlines?: RankedDeadlineMatch[];
    graphNotes?: string[];
    conversationHistory?: KnowledgeConversationTurn[];
    isFollowUp?: boolean;
    workspaceHasData?: boolean;
  }
): Promise<{
  answer: string;
  found: boolean;
  answerSource: SearchAnswerSource;
  generalKnowledgeNote?: string;
  usedGemini: boolean;
  citations: SearchCitation[];
}> {
  const nodes = extras?.nodes || [];
  const tasks = extras?.tasks || [];
  const deadlines = extras?.deadlines || [];
  const graphNotes = extras?.graphNotes || [];
  const conversationHistory = extras?.conversationHistory || [];

  if (!isGeminiConfigured()) {
    const localRes = answerKnowledgeQueryLocally(query, candidates, extras);
    return {
      ...localRes,
      usedGemini: false,
    };
  }

  const ai = getAiClient();
  const memoryPayload = candidates.map(
    ({
      memory,
      score,
      matchedPageNumber,
      matchedSectionHeading,
      matchedExcerpt,
      viaConnectionReason,
    }) => ({
      sourceId: memory.id,
      sourceKind: 'memory',
      title: memory.title,
      category: memory.category,
      sourceFilename: memory.sourceLabel,
      pageNumber: matchedPageNumber ?? null,
      sectionHeading: matchedSectionHeading || '',
      createdAt: memory.createdAt,
      similarityScore: Number(score.toFixed(3)),
      viaConnection: viaConnectionReason || undefined,
      topics: memory.topics,
      people: memory.people,
      summary: memory.documentIntelligence?.overview || memory.summary,
      keyTakeaways: memory.documentIntelligence?.keyTakeaways?.slice(0, 6) || [],
      matchedPassage:
        matchedExcerpt ||
        memory.documentIntelligence?.detailedSummary?.slice(0, 1800) ||
        memory.rawContent.slice(0, 2400),
    })
  );

  const nodePayload = nodes.map(({ node, score, connectionReason }) => ({
    sourceId: node.id,
    sourceKind: 'node',
    title: node.title,
    category: node.category,
    tags: node.tags,
    sourceLabel: node.sourceLabel,
    summary: node.summary,
    viaConnection: connectionReason || undefined,
    similarityScore: Number(score.toFixed(3)),
  }));

  const taskPayload = tasks.map(({ task }) => ({
    taskId: task.id,
    title: task.title,
    description: task.description,
    status: task.completed ? 'completed' : 'open',
    priority: task.priority,
    dueDate: task.dueDate,
    linkedSource: task.sourceLabel || null,
  }));

  const deadlinePayload = deadlines.map(({ deadline }) => ({
    deadlineId: deadline.id,
    title: deadline.title,
    dueDate: deadline.dueDate,
    rawDateText: deadline.rawDateText,
    sourceTitle: deadline.sourceTitle,
    contextQuote: deadline.contextQuote,
  }));

  const hasPersonalCandidates =
    memoryPayload.length > 0 ||
    nodePayload.length > 0 ||
    taskPayload.length > 0 ||
    deadlinePayload.length > 0;

  const historyPayload = conversationHistory.slice(-10).map((turn) => ({
    role: turn.role,
    content: turn.content.slice(0, 1200),
  }));

  const userTurnPrompt = JSON.stringify(
    {
      currentQuestion: query,
      conversationHistory: historyPayload,
      retrievedPersonalKnowledge: hasPersonalCandidates
        ? {
            memoriesAndDocuments: memoryPayload,
            knowledgeNodes: nodePayload,
            graphConnections: graphNotes,
            tasks: taskPayload,
            pendingDeadlines: deadlinePayload,
          }
        : null,
    },
    null,
    2
  );

  const response = await withTimeout(
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: userTurnPrompt,
      config: {
        systemInstruction:
          'You are Mindgrove Knowledge Explorer, an intelligent personal knowledge assistant supporting multi-turn conversation. ' +
          '1) Use `conversationHistory` to resolve follow-up questions, pronouns ("it", "its", "the second one", "explain that further"), and multi-step reasoning naturally. ' +
          '2) Examine `retrievedPersonalKnowledge` carefully. If stored memories, document chunks, knowledge nodes, or tasks contain relevant information that answers the question, ground your response in them, clearly cite document titles/filenames/pageNumber/sectionHeading when relevant, and return only matching sourceIds in `citations`. ' +
          '3) Set `answerSource` accurately:\n' +
          '   - "personal": answered directly from the user\'s stored Mindgrove knowledge.\n' +
          '   - "hybrid": combines stored Mindgrove knowledge with helpful general explanation.\n' +
          '   - "general": `retrievedPersonalKnowledge` is null or does NOT contain information relevant to the question, so you are answering cleanly using general AI knowledge.\n' +
          '4) CRITICAL CITATION RULE: NEVER invent or fabricate citations. If `answerSource` is "general", `citations` MUST be an empty array `[]`, and set `generalKnowledgeNote` to explain clearly that no matching sources were found in the user\'s Mindgrove workspace so this answer comes from general AI knowledge. ' +
          '5) Write clear, natural, well-structured answers without ugly raw markdown asterisks (`**`). Use clean paragraphs and concise bullet lines starting with `•` when helpful.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            answerSource: { type: Type.STRING },
            foundInPersonalKnowledge: { type: Type.BOOLEAN },
            generalKnowledgeNote: { type: Type.STRING },
            answer: { type: Type.STRING },
            citations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sourceId: { type: Type.STRING },
                  sourceKind: { type: Type.STRING },
                  excerpt: { type: Type.STRING },
                },
                required: ['sourceId', 'excerpt'],
              },
            },
          },
          required: ['answerSource', 'foundInPersonalKnowledge', 'answer', 'citations'],
        },
      },
    }),
    'Gemini knowledge query'
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    answerSource?: string;
    foundInPersonalKnowledge?: boolean;
    generalKnowledgeNote?: string;
    answer?: string;
    citations?: Array<{ sourceId?: string; memoryId?: string; sourceKind?: string; excerpt?: string }>;
  };

  let answerSource: SearchAnswerSource =
    parsed.answerSource === 'personal' ||
    parsed.answerSource === 'hybrid' ||
    parsed.answerSource === 'general'
      ? parsed.answerSource
      : parsed.foundInPersonalKnowledge && hasPersonalCandidates
        ? 'personal'
        : 'general';

  const verifiedCitations =
    answerSource === 'general'
      ? []
      : buildVerifiedCitations({
          memories: candidates,
          nodes,
          requestedCitations: parsed.citations,
        });

  if ((answerSource === 'personal' || answerSource === 'hybrid') && !verifiedCitations.length && !taskPayload.length && !deadlinePayload.length) {
    if (hasPersonalCandidates && parsed.foundInPersonalKnowledge) {
      // Only attach top candidate if Gemini explicitly flagged personal grounding
      const fallbackCite = buildVerifiedCitations({
        memories: candidates.slice(0, 2),
        nodes: nodes.slice(0, 1),
        requestedCitations: candidates.slice(0, 2).map((c) => ({
          sourceId: c.memory.id,
          excerpt: c.matchedExcerpt || c.memory.summary,
        })),
      });
      verifiedCitations.push(...fallbackCite);
    } else if (!taskPayload.length && !deadlinePayload.length) {
      answerSource = 'general';
    }
  }

  const foundInPersonal = answerSource === 'personal' || answerSource === 'hybrid';
  const cleanNote =
    answerSource === 'general'
      ? (parsed.generalKnowledgeNote ||
          'No matching notes, documents, or knowledge nodes were found in your Mindgrove workspace, so this response is from general AI knowledge.').trim()
      : answerSource === 'hybrid'
        ? (parsed.generalKnowledgeNote ||
            'Combines your stored Mindgrove sources with general AI explanation.').trim()
        : undefined;

  return {
    found: foundInPersonal,
    answerSource,
    generalKnowledgeNote: cleanNote,
    usedGemini: true,
    answer: (
      parsed.answer ||
      "I couldn't generate a complete answer for that question. Please try rephrasing."
    ).trim(),
    citations: verifiedCitations,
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
