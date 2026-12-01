import {
  KNOWLEDGE_CATEGORIES,
  type DecisionOptionAnalysis,
  type KnowledgeCategory,
  type KnowledgeConversationTurn,
  type SearchAnswerSource,
  type SearchCitation,
} from '../src/types/mindgrove.ts';
import type { ExtractedMemoryAnalysis } from './gemini.ts';
import type {
  RankedDeadlineMatch,
  RankedMemoryMatch,
  RankedNodeMatch,
  RankedTaskMatch,
} from './knowledgeSearch.ts';
import type { StoredMemoryRecord } from './store.ts';

const STOP_WORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'almost', 'alone', 'along', 'already',
  'also', 'although', 'always', 'among', 'another', 'any', 'anyone', 'anything', 'around',
  'because', 'been', 'before', 'being', 'below', 'between', 'both', 'cannot', 'could',
  'does', 'doing', 'done', 'down', 'during', 'each', 'either', 'enough', 'even', 'every',
  'example', 'file', 'first', 'following', 'from', 'further', 'have', 'having', 'here',
  'however', 'into', 'itself', 'just', 'known', 'large', 'less', 'like', 'likely', 'made',
  'make', 'many', 'more', 'most', 'much', 'must', 'name', 'need', 'neither', 'never',
  'next', 'none', 'note', 'notes', 'often', 'only', 'other', 'others', 'otherwise', 'ours',
  'over', 'page', 'paper', 'part', 'perhaps', 'provide', 'provides', 'quite', 'rather',
  'really', 'regarding', 'section', 'several', 'shall', 'should', 'since', 'some', 'someone',
  'something', 'sometimes', 'still', 'study', 'such', 'system', 'systems', 'take', 'taken',
  'than', 'that', 'their', 'them', 'then', 'there', 'therefore', 'these', 'they', 'this',
  'those', 'though', 'three', 'through', 'thus', 'today', 'together', 'toward', 'towards',
  'under', 'until', 'upon', 'used', 'using', 'various', 'very', 'want', 'well', 'were',
  'what', 'whatever', 'when', 'where', 'whereas', 'wherever', 'whether', 'which', 'while',
  'within', 'without', 'would', 'your', 'https', 'http', 'www', 'com', 'org', 'html',
]);

const CATEGORY_KEYWORDS: Array<{ category: KnowledgeCategory; keywords: string[] }> = [
  {
    category: 'Projects',
    keywords: [
      'project', 'roadmap', 'sprint', 'milestone', 'architecture', 'implementation',
      'deliverable', 'repository', 'deployment', 'system', 'prototype', 'ieee', 'vault',
    ],
  },
  {
    category: 'Learning',
    keywords: [
      'research', 'paper', 'study', 'lecture', 'course', 'algorithm', 'analysis',
      'experiment', 'abstract', 'methodology', 'evaluation', 'theorem', 'tutorial', 'learn',
    ],
  },
  {
    category: 'Tasks',
    keywords: [
      'todo', 'task', 'action item', 'checklist', 'submit', 'complete', 'assign',
      'deadline', 'follow up', 'deliver', 'fix', 'verify',
    ],
  },
  {
    category: 'Events',
    keywords: [
      'meeting', 'conference', 'workshop', 'schedule', 'agenda', 'webinar',
      'summit', 'calendar', 'session', 'event', 'symposium',
    ],
  },
  {
    category: 'People',
    keywords: [
      'interview', 'collaborator', 'advisor', 'team', 'author', 'professor',
      'manager', 'contact', 'mentor', 'colleague',
    ],
  },
  {
    category: 'Ideas',
    keywords: [
      'idea', 'brainstorm', 'concept', 'hypothesis', 'proposal', 'vision',
      'explore', 'design', 'innovation', 'future',
    ],
  },
  {
    category: 'Documents',
    keywords: [
      'document', 'report', 'specification', 'contract', 'policy', 'manual',
      'pdf', 'docx', 'whitepaper', 'invoice', 'guide',
    ],
  },
];

export function classifyCategoryLocally(
  text: string,
  sourceType: ExtractedMemoryAnalysis['category'] | string,
  overrideCategory?: KnowledgeCategory
): KnowledgeCategory {
  if (overrideCategory && KNOWLEDGE_CATEGORIES.includes(overrideCategory)) {
    return overrideCategory;
  }
  const lower = text.toLowerCase();
  let best: KnowledgeCategory =
    sourceType === 'pdf' || sourceType === 'docx'
      ? 'Documents'
      : sourceType === 'url' || sourceType === 'youtube'
        ? 'Learning'
        : 'Notes';
  let bestScore = 0;

  for (const entry of CATEGORY_KEYWORDS) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (lower.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry.category;
    }
  }
  return best;
}

function cleanLabelAsTitle(sourceLabel: string): string {
  return sourceLabel
    .replace(/\.[a-zA-Z0-9]{2,5}$/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

function inferTitle(text: string, sourceLabel: string, explicitTitle?: string): string {
  if (explicitTitle && explicitTitle.trim().length >= 2) {
    return explicitTitle.trim().slice(0, 140);
  }
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 4 && l.length <= 120 && !/^https?:\/\//i.test(l));

  const firstHeading = lines.find(
    (l) =>
      !/^(abstract|introduction|table of contents|page \d+|title:)/i.test(l) &&
      /[a-zA-Z]{3,}/.test(l)
  );
  if (firstHeading && sourceLabel.startsWith('Personal Note')) {
    return firstHeading.replace(/^#+\s*/, '').slice(0, 140);
  }
  const cleanedLabel = cleanLabelAsTitle(sourceLabel);
  if (cleanedLabel && !/^(upload|attachment|document)$/i.test(cleanedLabel)) {
    return cleanedLabel;
  }
  return (firstHeading || 'Captured Knowledge').replace(/^#+\s*/, '').slice(0, 140);
}

function extractSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 24 && s.length <= 420 && /[a-zA-Z]{3,}/.test(s));
}

function buildExtractiveSummary(text: string, title: string, sourceLabel: string): string {
  const sentences = extractSentences(text);
  if (sentences.length === 0) {
    const trimmed = text.replace(/\s+/g, ' ').trim();
    if (trimmed.length >= 16) {
      return trimmed.slice(0, 420);
    }
    return `Captured "${title}" from ${sourceLabel}.`;
  }
  const picked = sentences.slice(0, 3).join(' ');
  return picked.length > 520 ? `${picked.slice(0, 517)}...` : picked;
}

function extractTopicsLocally(text: string, sourceLabel: string): string[] {
  const counts = new Map<string, number>();
  const combined = `${sourceLabel.replace(/\.[a-z0-9]+$/i, '')} ${text.slice(0, 20000)}`;

  // Prefer multi-word Title-Case phrases and acronyms
  const phraseMatches = combined.match(/\b(?:[A-Z][a-zA-Z0-9-]{2,}(?:\s+[A-Z][a-zA-Z0-9-]{2,}){0,2}|[A-Z]{2,8})\b/g) || [];
  for (const rawPhrase of phraseMatches) {
    const phrase = rawPhrase.trim();
    const lower = phrase.toLowerCase();
    if (phrase.length < 3 || STOP_WORDS.has(lower)) continue;
    counts.set(phrase, (counts.get(phrase) || 0) + 2);
  }

  const wordMatches = combined.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) || [];
  for (const word of wordMatches) {
    if (STOP_WORDS.has(word) || word.length > 28) continue;
    const formatted = word.charAt(0).toUpperCase() + word.slice(1);
    counts.set(formatted, (counts.get(formatted) || 0) + 1);
  }

  const dedup = new Map<string, { label: string; score: number }>();
  for (const [label, score] of counts.entries()) {
    const key = label.toLowerCase();
    const prev = dedup.get(key);
    if (!prev || score > prev.score) {
      dedup.set(key, { label, score });
    }
  }

  return Array.from(dedup.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((item) => item.label);
}

function extractPeopleLocally(text: string): string[] {
  const found = new Set<string>();
  const titled = text.match(/\b(?:Dr\.|Prof\.|Mr\.|Ms\.|Mrs\.)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}/g) || [];
  for (const name of titled) {
    found.add(name.trim());
  }
  const byLines = text.match(/(?:Author(?:s)?|By|Speaker|Presenter):\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})/g) || [];
  for (const line of byLines) {
    const cleaned = line.replace(/^(?:Author(?:s)?|By|Speaker|Presenter):\s*/i, '').trim();
    if (cleaned.length >= 4) found.add(cleaned);
  }
  return Array.from(found).slice(0, 6);
}

function extractDatesAndDeadlinesLocally(text: string, referenceDateIso: string) {
  const dates = new Set<string>();
  const isoMatches = text.match(/\b20\d{2}-\d{2}-\d{2}\b/g) || [];
  for (const d of isoMatches) dates.add(d);

  const monthMatches =
    text.match(
      /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s*20\d{2})?\b/gi
    ) || [];
  for (const d of monthMatches) dates.add(d.trim());

  const deadlines: ExtractedMemoryAnalysis['actionableDeadlines'] = [];
  const sentences = text
    .split(/(?<=[.!?\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12 && s.length <= 320);

  const refYear = new Date(referenceDateIso).getUTCFullYear() || 2026;
  const deadlineCue = /\b(?:deadline|due(?:\s+by|\s+on)?|submit(?:\s+by)?|submission|deliver(?:y|able)?|milestone|review\s+by|expires?|must\s+complete)\b/i;
  const relativeCue = /\b(?:next\s+(?:week|monday|tuesday|wednesday|thursday|friday)|tomorrow|end\s+of\s+(?:week|month))\b/i;

  for (const sentence of sentences) {
    if (deadlines.length >= 4) break;
    if (!deadlineCue.test(sentence)) continue;

    const isoMatch = sentence.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    const monthMatch = sentence.match(
      /\b((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:,\s*20\d{2})?)\b/i
    );
    const relMatch = sentence.match(relativeCue);

    let dueDate: string | null = null;
    let rawDateText = 'Unspecified date';
    let isAmbiguous = true;
    let ambiguityNote: string | undefined;

    if (isoMatch) {
      const parsed = new Date(isoMatch[1]);
      if (!Number.isNaN(parsed.getTime())) {
        dueDate = parsed.toISOString();
        rawDateText = isoMatch[1];
        isAmbiguous = false;
      }
    } else if (monthMatch) {
      const raw = monthMatch[1].includes('20') ? monthMatch[1] : `${monthMatch[1]}, ${refYear}`;
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) {
        dueDate = parsed.toISOString();
        rawDateText = monthMatch[1];
        isAmbiguous = !monthMatch[1].includes('20');
        if (isAmbiguous) {
          ambiguityNote = `Year was inferred as ${refYear}; please confirm exact due date.`;
        }
      }
    } else if (relMatch) {
      rawDateText = relMatch[0];
      isAmbiguous = true;
      ambiguityNote = `Relative timeframe "${relMatch[0]}" detected — confirm the target date.`;
    } else {
      ambiguityNote = 'Actionable deadline phrasing detected without an explicit calendar date.';
    }

    deadlines.push({
      title: sentence.slice(0, 120),
      dueDate,
      rawDateText,
      contextQuote: sentence.slice(0, 320),
      confidence: dueDate && !isAmbiguous ? 'high' : dueDate ? 'medium' : 'low',
      isAmbiguous,
      ambiguityNote,
    });
  }

  return {
    dates: Array.from(dates).slice(0, 6),
    actionableDeadlines: deadlines,
  };
}

export function analyzeLocally(input: {
  sourceLabel: string;
  sourceType: 'pdf' | 'txt' | 'docx' | 'note' | 'image' | 'url' | 'youtube';
  textContent?: string;
  explicitTitle?: string;
  overrideCategory?: KnowledgeCategory;
  referenceDateIso: string;
}): ExtractedMemoryAnalysis {
  const rawText = (input.textContent || '').trim();
  const title = inferTitle(rawText, input.sourceLabel, input.explicitTitle);
  const category = classifyCategoryLocally(
    `${title} ${input.sourceLabel} ${rawText.slice(0, 4000)}`,
    input.sourceType,
    input.overrideCategory
  );
  const summary = buildExtractiveSummary(rawText, title, input.sourceLabel);
  const topics = extractTopicsLocally(rawText, input.sourceLabel);
  const people = extractPeopleLocally(rawText);
  const { dates, actionableDeadlines } = extractDatesAndDeadlinesLocally(
    rawText,
    input.referenceDateIso
  );

  return {
    title,
    category,
    summary,
    extractedText: rawText.slice(0, 240000),
    topics,
    people,
    dates,
    actionableDeadlines,
  };
}

export function answerKnowledgeQueryLocally(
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
): {
  answer: string;
  found: boolean;
  answerSource: SearchAnswerSource;
  generalKnowledgeNote?: string;
  citations: SearchCitation[];
} {
  const usable = candidates.filter((c) => c.score > 0.08).slice(0, 6);
  const usableNodes = (extras?.nodes || []).slice(0, 4);
  const usableTasks = (extras?.tasks || []).slice(0, 5);
  const usableDeadlines = (extras?.deadlines || []).slice(0, 4);

  if (!usable.length && !usableNodes.length && !usableTasks.length && !usableDeadlines.length) {
    return {
      answer: extras?.workspaceHasData
        ? `I couldn't find matching documents, notes, knowledge nodes, or tasks in your Mindgrove workspace for "${query}".\n\nTo answer general-knowledge questions outside your stored sources, add a GEMINI_API_KEY in Settings > Secrets, or ingest relevant notes/files into AI Memory.`
        : 'Your Mindgrove knowledge network is currently empty. Add notes, PDFs, images, or links in AI Memory first, or configure GEMINI_API_KEY in Settings > Secrets for general AI exploration.',
      found: false,
      answerSource: 'not_found',
      generalKnowledgeNote:
        'No matching stored sources were found in your personal workspace, and Gemini API is not configured on the server for open-domain general knowledge answers.',
      citations: [],
    };
  }

  const queryTerms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  const citations: SearchCitation[] = [];

  for (const {
    memory,
    score,
    matchedPageNumber,
    matchedSectionHeading,
    matchedExcerpt,
  } of usable) {
    const sentences = extractSentences(memory.rawContent);
    const bestSentence =
      matchedExcerpt ||
      sentences.find((s) => queryTerms.some((t) => s.toLowerCase().includes(t))) ||
      memory.documentIntelligence?.overview ||
      memory.summary ||
      memory.rawContent.slice(0, 260);

    citations.push({
      memoryId: memory.id,
      sourceKind: 'memory',
      title: memory.title,
      category: memory.category,
      sourceLabel: memory.sourceLabel,
      sourceFilename: memory.sourceLabel,
      pageNumber: matchedPageNumber ?? null,
      sectionHeading: matchedSectionHeading || '',
      relevanceScore: Math.round(Math.min(0.99, Math.max(0.28, score)) * 100),
      excerpt: bestSentence.replace(/\*\*/g, '').slice(0, 300),
    });
  }

  for (const { node, score } of usableNodes) {
    citations.push({
      memoryId: node.id,
      sourceKind: 'node',
      title: node.title,
      category: node.category,
      sourceLabel: node.sourceLabel,
      sourceFilename: node.sourceLabel,
      pageNumber: null,
      sectionHeading: node.tags.slice(0, 3).join(', '),
      relevanceScore: Math.round(Math.min(0.99, Math.max(0.3, score)) * 100),
      excerpt: (node.summary || node.tags.join(', ')).slice(0, 300),
    });
  }

  const sections: string[] = [];

  if (citations.length) {
    const leadHeader = extras?.isFollowUp
      ? 'Following up from your stored Mindgrove sources:'
      : 'Grounded answer from your stored Mindgrove knowledge:';
    const itemLines = citations.slice(0, 5).map((c) => {
      const locParts = [
        c.sourceKind === 'node' ? 'Knowledge Node' : c.sourceFilename || c.sourceLabel,
        c.pageNumber ? `Page ${c.pageNumber}` : null,
        c.sectionHeading ? `Section: ${c.sectionHeading}` : null,
      ].filter(Boolean);
      return `• ${c.title} (${locParts.join(' · ')})\n  ${c.excerpt}`;
    });
    sections.push(`${leadHeader}\n\n${itemLines.join('\n\n')}`);
  }

  if (usableTasks.length || usableDeadlines.length) {
    const taskLines: string[] = [];
    for (const { task } of usableTasks) {
      const dueStr = task.dueDate
        ? `due ${new Date(task.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
        : 'no fixed due date';
      taskLines.push(
        `• [${task.completed ? 'Completed' : 'Open'} · ${task.priority}] ${task.title} (${dueStr}${task.sourceLabel ? ` · from "${task.sourceLabel}"` : ''})`
      );
    }
    for (const { deadline } of usableDeadlines) {
      const dueStr = deadline.dueDate
        ? new Date(deadline.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
        : deadline.rawDateText;
      taskLines.push(
        `• [Pending Smart Deadline] ${deadline.title} (${dueStr} · from "${deadline.sourceTitle}")`
      );
    }
    sections.push(`Related Tasks & Deadlines:\n${taskLines.join('\n')}`);
  }

  if (extras?.graphNotes?.length) {
    sections.push(`Connected Roots:\n• ${extras.graphNotes.slice(0, 3).join('\n• ')}`);
  }

  return {
    found: true,
    answerSource: 'personal',
    answer: sections.join('\n\n'),
    citations,
  };
}

export function analyzeDecisionLocally(
  input: {
    title: string;
    context: string;
    priorities: string[];
    options: string[];
  },
  contextMemories: StoredMemoryRecord[]
): {
  recommendedOption: string;
  rationale: string;
  optionBreakdown: DecisionOptionAnalysis[];
  uncertaintiesAndTradeoffs: string[];
} {
  const memoryTokens = new Set(
    contextMemories
      .flatMap((m) => [
        ...m.topics,
        ...m.title.split(/\s+/),
        ...m.summary.split(/\s+/),
      ])
      .map((t) => t.toLowerCase().replace(/[^a-z0-9]/g, ''))
      .filter((t) => t.length >= 3)
  );

  const breakdown: DecisionOptionAnalysis[] = input.options.map((opt, idx) => {
    const optTokens = opt.toLowerCase().split(/\s+/).filter((t) => t.length >= 3);
    const memoryMatches = optTokens.filter((t) => memoryTokens.has(t)).length;
    const priorityMatches = input.priorities.filter((p) =>
      `${input.context} ${opt}`.toLowerCase().includes(p.toLowerCase())
    ).length;
    const baseScore = Math.min(92, Math.max(58, 68 + memoryMatches * 6 + priorityMatches * 5 - idx * 3));

    return {
      option: opt,
      score: baseScore,
      pros: [
        memoryMatches > 0
          ? `Aligns with stored knowledge context (${memoryMatches} topic match${memoryMatches === 1 ? '' : 'es'})`
          : `Directly addresses "${input.title}"`,
        input.priorities[0] ? `Evaluated against priority: ${input.priorities[0]}` : 'Feasible execution path',
      ],
      cons: ['Evaluated using structured local heuristic (add GEMINI_API_KEY for deeper LLM synthesis)'],
      riskNote: 'Verify effort, timeline, and dependencies before committing.',
    };
  });

  breakdown.sort((a, b) => b.score - a.score);
  const top = breakdown[0];

  return {
    recommendedOption: top?.option || input.options[0] || '',
    rationale: `Recommended "${top?.option || input.options[0]}" based on alignment with your stated priorities (${input.priorities.join(', ') || 'balanced trade-offs'}) and ${contextMemories.length} related Mindgrove memor${contextMemories.length === 1 ? 'y' : 'ies'}.`,
    optionBreakdown: breakdown,
    uncertaintiesAndTradeoffs: [
      'Confirm concrete deadlines and external constraints before final commitment.',
    ],
  };
}
