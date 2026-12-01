import type {
  DeadlineSuggestion,
  DocumentChunkRecord,
  KnowledgeConversationTurn,
  KnowledgeNodeRecord,
  NodeConnectionRecord,
  SearchCitation,
  TaskItem,
} from '../src/types/mindgrove.ts';
import {
  buildDocumentChunks,
  extractBigrams,
  extractQueryTerms,
  scoreChunksHybrid,
  selectBestChunkExcerpt,
  stemToken,
} from './chunker.ts';
import { cosineSimilarity, type StoredMemoryRecord } from './store.ts';

export interface RankedMemoryMatch {
  memory: StoredMemoryRecord;
  score: number;
  matchedPageNumber: number | null;
  matchedSectionHeading: string;
  matchedExcerpt: string;
  viaConnectionReason?: string;
}

export interface RankedNodeMatch {
  node: KnowledgeNodeRecord;
  score: number;
  connectionReason?: string;
}

export interface RankedTaskMatch {
  task: TaskItem;
  score: number;
}

export interface RankedDeadlineMatch {
  deadline: DeadlineSuggestion;
  score: number;
}

export interface ContextualQueryPlan {
  cleanQuery: string;
  retrievalQuery: string;
  isFollowUp: boolean;
  priorCitedIds: Set<string>;
}

const FOLLOW_UP_PATTERN =
  /^(what about|how about|and\b|also\b|why\b|how\b|elaborate|explain|clarify|expand|give (?:me )?(?:an? )?example|tell me more|summarize that|more details?|compare (?:that|them|those)|what else)\b|\b(it|its|they|them|their|that|this|those|these|such|latter|former|above|previous|second|first|third)\b/i;

const TASK_INTENT_PATTERN =
  /\b(task|tasks|todo|to-do|deliverable|deliverables|deadline|deadlines|due|overdue|upcoming|pending|open|checklist|milestone|milestones|action item|action items|remind|schedule)\b/i;

const DECISION_OR_OVERVIEW_PATTERN = /\b(summar|overview|all|everything|workspace|knowledge|what do i have)\b/i;

export function buildContextualSearchQuery(
  query: string,
  history: KnowledgeConversationTurn[] = []
): ContextualQueryPlan {
  const cleanQuery = query.trim().slice(0, 800);
  const queryTerms = extractQueryTerms(cleanQuery);
  const priorCitedIds = new Set<string>();

  for (const turn of history) {
    for (const id of turn.citedSourceIds || []) {
      if (id) priorCitedIds.add(id);
    }
  }

  const isFollowUp =
    history.length > 0 &&
    (FOLLOW_UP_PATTERN.test(cleanQuery) || queryTerms.length <= 2);

  if (!isFollowUp || history.length === 0) {
    return {
      cleanQuery,
      retrievalQuery: cleanQuery,
      isFollowUp: false,
      priorCitedIds,
    };
  }

  const recentTurns = history.slice(-4);
  const contextWords: string[] = [];
  const seen = new Set<string>(queryTerms.map((t) => stemToken(t)));

  for (let i = recentTurns.length - 1; i >= 0; i -= 1) {
    const turn = recentTurns[i];
    // Extract compact domain terms from recent turns (preferring user prompts and cited titles)
    const slice = turn.role === 'user' ? turn.content : turn.content.slice(0, 240);
    const terms = extractQueryTerms(slice);
    for (const term of terms) {
      const stem = stemToken(term);
      if (seen.has(stem)) continue;
      seen.add(stem);
      contextWords.push(term);
      if (contextWords.length >= 10) break;
    }
    if (contextWords.length >= 10) break;
  }

  const retrievalQuery = contextWords.length
    ? `${cleanQuery} ${contextWords.join(' ')}`.slice(0, 900)
    : cleanQuery;

  return {
    cleanQuery,
    retrievalQuery,
    isFollowUp: true,
    priorCitedIds,
  };
}

function buildMemorySearchFields(memory: StoredMemoryRecord) {
  const intel = memory.documentIntelligence;
  const intelText = intel
    ? [
        intel.overview,
        intel.detailedSummary.slice(0, 5000),
        ...intel.keyTakeaways,
        ...intel.importantConcepts.map((c) => `${c.term} ${c.explanation}`),
        ...intel.importantDatesAndDeadlines,
        ...intel.recommendationsAndActionItems,
        ...intel.sections.map((s) => `${s.heading} ${s.summary}`),
      ]
        .filter(Boolean)
        .join(' ')
    : '';

  return {
    highSignalText: [
      memory.title,
      memory.summary,
      memory.sourceLabel,
      ...memory.topics,
      ...memory.people,
      ...memory.dates,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase(),
    bodyText: [intelText, memory.rawContent].filter(Boolean).join(' ').toLowerCase(),
    categoryLower: memory.category.toLowerCase(),
  };
}

function scoreMemoryLexical(query: string, memory: StoredMemoryRecord): {
  score: number;
  matchedTerms: number;
  distinctRatio: number;
  hasBigram: boolean;
} {
  const queryTerms = extractQueryTerms(query);
  if (!queryTerms.length) {
    return { score: 0, matchedTerms: 0, distinctRatio: 0, hasBigram: false };
  }

  const fields = buildMemorySearchFields(memory);
  const fullContent = `${fields.highSignalText} ${fields.bodyText}`;
  const bigrams = extractBigrams(queryTerms);

  let matchedTerms = 0;
  let weightedHits = 0;

  for (const term of queryTerms) {
    const stem = stemToken(term);
    const inHigh =
      fields.highSignalText.includes(term) ||
      (stem.length >= 3 && fields.highSignalText.includes(stem));
    const inBody =
      fields.bodyText.includes(term) ||
      (stem.length >= 3 && fields.bodyText.includes(stem));

    if (inHigh) {
      matchedTerms += 1;
      weightedHits += 1.25;
    } else if (inBody) {
      matchedTerms += 1;
      weightedHits += 0.9;
    } else if (fields.categoryLower.includes(term)) {
      // Category alone is a weak signal so e.g. "machine learning" does not false-match category "Learning"
      weightedHits += 0.08;
    }
  }

  let hasBigram = false;
  for (const bg of bigrams) {
    if (fullContent.includes(bg)) {
      hasBigram = true;
      weightedHits += 0.75;
    }
  }

  const distinctRatio = matchedTerms / queryTerms.length;
  const rawScore = Math.min(1, weightedHits / (queryTerms.length * 1.35));
  const combined = rawScore * 0.65 + distinctRatio * 0.35;
  return {
    score: Math.min(1, combined),
    matchedTerms,
    distinctRatio,
    hasBigram,
  };
}

function buildBestExcerptForMemory(memory: StoredMemoryRecord, query: string): string {
  const terms = extractQueryTerms(query);
  const candidates: string[] = [];
  if (memory.documentIntelligence?.keyTakeaways?.length) {
    candidates.push(...memory.documentIntelligence.keyTakeaways);
  }
  if (memory.documentIntelligence?.overview) {
    candidates.push(memory.documentIntelligence.overview);
  }
  if (memory.summary) {
    candidates.push(memory.summary);
  }
  const rawSentences = memory.rawContent
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s.trim().length > 18);
  candidates.push(...rawSentences.slice(0, 40));

  let best = memory.summary || memory.rawContent.slice(0, 280);
  let bestHits = -1;
  for (const line of candidates) {
    const lower = line.toLowerCase();
    let hits = 0;
    for (const t of terms) {
      if (lower.includes(t) || lower.includes(stemToken(t))) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      best = line;
    }
  }
  return best.trim().slice(0, 320);
}

export function retrieveWorkspaceContext(params: {
  cleanQuery: string;
  retrievalQuery: string;
  isFollowUp: boolean;
  priorCitedIds: Set<string>;
  queryEmbedding: number[];
  memories: StoredMemoryRecord[];
  suppliedChunks: DocumentChunkRecord[];
  nodes: KnowledgeNodeRecord[];
  nodeConnections: NodeConnectionRecord[];
  tasks: TaskItem[];
  deadlines: DeadlineSuggestion[];
}): {
  topMemories: RankedMemoryMatch[];
  topNodes: RankedNodeMatch[];
  topTasks: RankedTaskMatch[];
  topDeadlines: RankedDeadlineMatch[];
  graphNotes: string[];
} {
  const {
    cleanQuery,
    retrievalQuery,
    isFollowUp,
    priorCitedIds,
    queryEmbedding,
    memories,
    suppliedChunks,
    nodes,
    nodeConnections,
    tasks,
    deadlines,
  } = params;

  const cleanTerms = extractQueryTerms(cleanQuery);
  const asksTasks = TASK_INTENT_PATTERN.test(cleanQuery) || TASK_INTENT_PATTERN.test(retrievalQuery);
  const asksWorkspaceOverview =
    DECISION_OR_OVERVIEW_PATTERN.test(cleanQuery) && cleanTerms.length <= 4;

  // 1. Assemble complete chunk index for all memories
  const chunksByDoc = new Map<string, DocumentChunkRecord[]>();
  for (const ch of suppliedChunks) {
    const list = chunksByDoc.get(ch.documentId) || [];
    list.push(ch);
    chunksByDoc.set(ch.documentId, list);
  }

  const allChunks: DocumentChunkRecord[] = [];
  for (const mem of memories) {
    const existing = chunksByDoc.get(mem.id);
    if (existing && existing.length > 0) {
      allChunks.push(...existing);
    } else if (mem.rawContent.trim() || mem.summary.trim()) {
      const generated = buildDocumentChunks({
        documentId: mem.id,
        filename: mem.sourceLabel || mem.title,
        textContent: mem.rawContent.trim() || mem.summary.trim(),
        createdAt: mem.createdAt,
      });
      allChunks.push(...generated);
    }
  }

  const directChunkScores = scoreChunksHybrid({
    query: cleanQuery,
    chunks: allChunks,
    queryEmbedding,
  });

  const contextChunkById = new Map<string, number>();
  if (retrievalQuery !== cleanQuery) {
    const ctxScores = scoreChunksHybrid({
      query: retrievalQuery,
      chunks: allChunks,
      queryEmbedding,
    });
    for (const item of ctxScores) {
      contextChunkById.set(item.chunk.id, item.score);
    }
  }

  const bestChunkPerDoc = new Map<
    string,
    {
      score: number;
      matchedTermCount: number;
      matchedDistinctRatio: number;
      pageNumber: number | null;
      sectionHeading: string;
      excerpt: string;
    }
  >();

  for (const item of directChunkScores) {
    const ctxScore = contextChunkById.get(item.chunk.id) || 0;
    const effectiveScore = Math.max(item.score, ctxScore * 0.88);
    const prev = bestChunkPerDoc.get(item.chunk.documentId);
    if (!prev || effectiveScore > prev.score) {
      bestChunkPerDoc.set(item.chunk.documentId, {
        score: effectiveScore,
        matchedTermCount: item.matchedTermCount,
        matchedDistinctRatio: item.matchedDistinctRatio,
        pageNumber: item.chunk.pageNumber,
        sectionHeading: item.chunk.sectionHeading,
        excerpt: selectBestChunkExcerpt(
          item.chunk.text,
          item.matchedTermCount > 0 ? cleanQuery : retrievalQuery
        ),
      });
    }
  }

  // 2. Score memories with strict anti-false-positive gating
  const scoredMemories: RankedMemoryMatch[] = memories
    .map((memory) => {
      const vec =
        queryEmbedding.length && memory.embedding.length
          ? Math.max(0, cosineSimilarity(queryEmbedding, memory.embedding))
          : 0;
      const directLex = scoreMemoryLexical(cleanQuery, memory);
      const ctxLex =
        retrievalQuery !== cleanQuery
          ? scoreMemoryLexical(retrievalQuery, memory)
          : directLex;

      const lexScore = Math.max(directLex.score, ctxLex.score * 0.85);
      const docLevelScore =
        queryEmbedding.length && memory.embedding.length
          ? vec * 0.72 + lexScore * 0.28
          : lexScore;

      const chunkHit = bestChunkPerDoc.get(memory.id);
      let combinedScore = chunkHit
        ? Math.max(chunkHit.score, docLevelScore * 0.94)
        : docLevelScore;

      const wasCitedBefore = isFollowUp && priorCitedIds.has(memory.id);
      if (wasCitedBefore) {
        combinedScore = Math.min(0.98, Math.max(combinedScore + 0.14, 0.42));
      } else if (asksTasks && deadlines.some((d) => d.sourceMemoryId === memory.id && d.status === 'pending')) {
        combinedScore = Math.min(0.95, combinedScore + 0.18);
      }

      // Coherence check: reject accidental 1-word matches on multi-word unrelated queries
      const hasVectorConfidence = queryEmbedding.length > 0 && memory.embedding.length > 0 && vec >= 0.48;
      const requiredTerms = cleanTerms.length >= 2 ? Math.min(2, Math.ceil(cleanTerms.length * 0.45)) : cleanTerms.length;
      const directEvidence =
        directLex.matchedTerms >= requiredTerms ||
        directLex.hasBigram ||
        (chunkHit?.matchedTermCount || 0) >= requiredTerms;

      const contextEvidence =
        isFollowUp &&
        (wasCitedBefore || ctxLex.matchedTerms >= 2 || ctxLex.hasBigram);

      const qualifies =
        memories.length > 0 &&
        (hasVectorConfidence ||
          directEvidence ||
          contextEvidence ||
          asksWorkspaceOverview ||
          (asksTasks && deadlines.some((d) => d.sourceMemoryId === memory.id)));

      return {
        qualifies,
        match: {
          memory,
          score: combinedScore,
          matchedPageNumber: chunkHit?.pageNumber ?? null,
          matchedSectionHeading: chunkHit?.sectionHeading || '',
          matchedExcerpt: chunkHit?.excerpt || buildBestExcerptForMemory(memory, cleanQuery),
        },
      };
    })
    .filter((entry) => entry.qualifies && entry.match.score >= (queryEmbedding.length ? 0.24 : 0.11))
    .map((entry) => entry.match)
    .sort((a, b) => b.score - a.score);

  const topMemories = scoredMemories.slice(0, 6);

  // 3. Score custom Knowledge Nodes
  const scoredNodes: RankedNodeMatch[] = nodes
    .map((node) => {
      const high = `${node.title} ${node.tags.join(' ')} ${node.sourceLabel}`.toLowerCase();
      const full = `${high} ${node.summary}`.toLowerCase();
      const termsToScore = isFollowUp ? extractQueryTerms(retrievalQuery) : cleanTerms;
      let matched = 0;
      let weight = 0;
      for (const t of termsToScore) {
        const stem = stemToken(t);
        if (high.includes(t) || (stem.length >= 3 && high.includes(stem))) {
          matched += 1;
          weight += 1.2;
        } else if (full.includes(t) || (stem.length >= 3 && full.includes(stem))) {
          matched += 1;
          weight += 0.85;
        }
      }
      const rawScore = termsToScore.length
        ? Math.min(1, weight / (termsToScore.length * 1.25))
        : 0;
      const linkedHit = topMemories.some((m) => node.linkedMemoryIds.includes(m.memory.id));
      let score = rawScore * 0.7 + (termsToScore.length ? matched / termsToScore.length : 0) * 0.3;
      if (isFollowUp && priorCitedIds.has(node.id)) {
        score = Math.max(score + 0.14, 0.4);
      }
      if (linkedHit && score < 0.35) {
        score = Math.max(score, 0.38);
      }
      return {
        node,
        score: Math.min(0.99, score),
        matched,
        linkedHit,
      };
    })
    .filter(
      (item) =>
        item.score >= 0.18 &&
        (item.matched >= (cleanTerms.length >= 2 && !isFollowUp ? 1 : 0) ||
          item.linkedHit ||
          (isFollowUp && priorCitedIds.has(item.node.id)))
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ node, score }) => ({ node, score }));

  // 4. Traverse 1-hop graph connections around top memories and top nodes
  const graphNotes: string[] = [];
  const memoryMap = new Map(memories.map((m) => [m.id, m]));
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const seedIds = new Set([
    ...topMemories.slice(0, 3).map((m) => m.memory.id),
    ...topNodesSliceIds(scoredNodes),
  ]);

  for (const edge of nodeConnections) {
    const fromSeed = seedIds.has(edge.fromNodeId);
    const toSeed = seedIds.has(edge.toNodeId);
    if (!fromSeed && !toSeed) continue;

    const neighborId = fromSeed ? edge.toNodeId : edge.fromNodeId;
    const anchorId = fromSeed ? edge.fromNodeId : edge.toNodeId;
    const anchorTitle =
      memoryMap.get(anchorId)?.title || nodeMap.get(anchorId)?.title || anchorId;
    const neighborMem = memoryMap.get(neighborId);
    const neighborNode = nodeMap.get(neighborId);

    if (neighborMem) {
      graphNotes.push(
        `"${anchorTitle}" connects to memory "${neighborMem.title}" (${edge.relationshipType}${edge.reason ? `: ${edge.reason}` : ''})`
      );
      if (
        topMemories.length < 6 &&
        !topMemories.some((m) => m.memory.id === neighborMem.id)
      ) {
        topMemories.push({
          memory: neighborMem,
          score: Math.min(0.75, Math.max(0.32, edge.score * 0.72)),
          matchedPageNumber: null,
          matchedSectionHeading: '',
          matchedExcerpt: neighborMem.summary || neighborMem.rawContent.slice(0, 260),
          viaConnectionReason: `${edge.relationshipType} "${anchorTitle}"${edge.reason ? ` · ${edge.reason}` : ''}`,
        });
      }
    } else if (neighborNode) {
      graphNotes.push(
        `"${anchorTitle}" connects to node "${neighborNode.title}" (${edge.relationshipType}${edge.reason ? `: ${edge.reason}` : ''})`
      );
      if (
        scoredNodes.length < 5 &&
        !scoredNodes.some((n) => n.node.id === neighborNode.id)
      ) {
        scoredNodes.push({
          node: neighborNode,
          score: Math.min(0.75, Math.max(0.32, edge.score * 0.72)),
          connectionReason: `${edge.relationshipType} "${anchorTitle}"`,
        });
      }
    }
    if (graphNotes.length >= 6) break;
  }

  // 5. Score Tasks & Pending Deadlines
  const topTasks: RankedTaskMatch[] = tasks
    .map((task) => {
      const hay = `${task.title} ${task.description} ${task.category} ${task.sourceLabel || ''}`.toLowerCase();
      let hits = 0;
      for (const term of cleanTerms) {
        const stem = stemToken(term);
        if (hay.includes(term) || (stem.length >= 3 && hay.includes(stem))) {
          hits += 1;
        }
      }
      const linkedToTopMemory =
        Boolean(task.sourceMemoryId) &&
        topMemories.some((m) => m.memory.id === task.sourceMemoryId);
      let score = cleanTerms.length ? hits / cleanTerms.length : 0;
      if (asksTasks && !task.completed) score = Math.max(score, 0.72);
      else if (asksTasks && task.completed) score = Math.max(score, 0.35);
      if (linkedToTopMemory) score = Math.max(score, 0.55);
      return { task, score };
    })
    .filter((t) => t.score >= 0.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  const topDeadlines: RankedDeadlineMatch[] = deadlines
    .filter((d) => d.status === 'pending')
    .map((deadline) => {
      const hay = `${deadline.title} ${deadline.sourceTitle} ${deadline.contextQuote} ${deadline.rawDateText}`.toLowerCase();
      let hits = 0;
      for (const term of cleanTerms) {
        const stem = stemToken(term);
        if (hay.includes(term) || (stem.length >= 3 && hay.includes(stem))) hits += 1;
      }
      const linked = topMemories.some((m) => m.memory.id === deadline.sourceMemoryId);
      let score = cleanTerms.length ? hits / cleanTerms.length : 0;
      if (asksTasks) score = Math.max(score, 0.7);
      if (linked) score = Math.max(score, 0.58);
      return { deadline, score };
    })
    .filter((d) => d.score >= 0.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  return {
    topMemories,
    topNodes: scoredNodes,
    topTasks,
    topDeadlines,
    graphNotes,
  };
}

function topNodesSliceIds(nodes: RankedNodeMatch[]): string[] {
  return nodes.slice(0, 2).map((n) => n.node.id);
}

export function buildVerifiedCitations(params: {
  memories: RankedMemoryMatch[];
  nodes: RankedNodeMatch[];
  requestedCitations?: Array<{
    sourceId?: string;
    memoryId?: string;
    sourceKind?: string;
    excerpt?: string;
  }>;
}): SearchCitation[] {
  const memMap = new Map(params.memories.map((m) => [m.memory.id, m]));
  const nodeMap = new Map(params.nodes.map((n) => [n.node.id, n]));
  const seen = new Set<string>();
  const citations: SearchCitation[] = [];

  for (const item of params.requestedCitations || []) {
    const id = (item.sourceId || item.memoryId || '').trim();
    if (!id || seen.has(id)) continue;

    const memHit = memMap.get(id);
    if (memHit) {
      seen.add(id);
      citations.push({
        memoryId: memHit.memory.id,
        sourceKind: 'memory',
        title: memHit.memory.title,
        category: memHit.memory.category,
        sourceLabel: memHit.memory.sourceLabel,
        sourceFilename: memHit.memory.sourceLabel,
        pageNumber: memHit.matchedPageNumber,
        sectionHeading: memHit.matchedSectionHeading,
        relevanceScore: Math.round(Math.min(0.99, Math.max(0.32, memHit.score)) * 100),
        excerpt: String(
          item.excerpt || memHit.matchedExcerpt || memHit.memory.summary
        ).slice(0, 300),
      });
      continue;
    }

    const nodeHit = nodeMap.get(id);
    if (nodeHit) {
      seen.add(id);
      citations.push({
        memoryId: nodeHit.node.id,
        sourceKind: 'node',
        title: nodeHit.node.title,
        category: nodeHit.node.category,
        sourceLabel: nodeHit.node.sourceLabel,
        sourceFilename: nodeHit.node.sourceLabel,
        pageNumber: null,
        sectionHeading: nodeHit.node.tags.slice(0, 3).join(', '),
        relevanceScore: Math.round(Math.min(0.99, Math.max(0.35, nodeHit.score)) * 100),
        excerpt: String(item.excerpt || nodeHit.node.summary).slice(0, 300),
      });
    }
  }

  return citations;
}
