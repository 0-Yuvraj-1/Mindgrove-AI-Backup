import type {
  DeadlineSuggestion,
  DecisionRecord,
  DerivedAlert,
  DocumentActionKind,
  DocumentChunkRecord,
  DocumentIntelligenceSummary,
  DocumentProcessingStatus,
  DocumentQaResponse,
  KnowledgeCategory,
  KnowledgeConversationTurn,
  KnowledgeNodeRecord,
  MemoryItem,
  NodeConnectionRecord,
  RelationshipType,
  SearchResultResponse,
  TaskItem,
  UserProfile,
  WorkspacePreferences,
  WorkspaceSnapshot,
} from '../types/mindgrove';
import { getFirebaseIdToken } from './firebase';
import type { LegacyMigrationPayload } from './firestoreStore';

async function requestJson<T>(
  url: string,
  options?: RequestInit,
  withFirebaseAuth = false,
  timeoutMs = 65000
): Promise<T> {
  const authHeader: Record<string, string> = {};
  if (withFirebaseAuth) {
    const token = await getFirebaseIdToken();
    authHeader.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'include',
      ...options,
      signal: options?.signal ?? controller.signal,
      headers: {
        ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...authHeader,
        ...(options?.headers || {}),
      },
    });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new Error(
        `Request timed out after ${Math.round(timeoutMs / 1000)} seconds. Please check your connection or retry.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || `Request failed with status ${res.status}` };
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

function roundEmbedding(vec?: number[]): number[] {
  if (!Array.isArray(vec) || vec.length === 0) return [];
  return vec.map((v) => Math.round((Number(v) || 0) * 100000) / 100000);
}

function summarizeExistingMemoriesForServer(memories: MemoryItem[], maxRawChars = 24000) {
  return memories.slice(0, 150).map((m) => ({
    id: m.id,
    title: m.title,
    category: m.category,
    sourceType: m.sourceType,
    sourceLabel: m.sourceLabel,
    fileHash: m.fileHash,
    pageCount: m.pageCount,
    unreadablePages: m.unreadablePages,
    documentIntelligence: m.documentIntelligence
      ? {
          overview: m.documentIntelligence.overview,
          detailedSummary: m.documentIntelligence.detailedSummary.slice(0, 6000),
          keyTakeaways: m.documentIntelligence.keyTakeaways,
          importantConcepts: m.documentIntelligence.importantConcepts,
          importantDatesAndDeadlines: m.documentIntelligence.importantDatesAndDeadlines,
          recommendationsAndActionItems: m.documentIntelligence.recommendationsAndActionItems,
          sections: m.documentIntelligence.sections,
        }
      : undefined,
    summary: m.summary,
    rawContent: m.rawContent.slice(0, maxRawChars),
    topics: m.topics,
    people: m.people,
    dates: m.dates,
    embedding: roundEmbedding(m.embedding),
    createdAt: m.createdAt,
  }));
}

function summarizeChunksForServer(chunks: DocumentChunkRecord[], maxChunks = 450) {
  return chunks.slice(0, maxChunks).map((c, idx) => ({
    id: c.id,
    documentId: c.documentId,
    filename: c.filename,
    chunkIndex: c.chunkIndex,
    pageNumber: c.pageNumber,
    sectionHeading: c.sectionHeading,
    text: c.text.slice(0, 3800),
    tokenEstimate: c.tokenEstimate,
    hasEmbedding: c.hasEmbedding,
    // Keep vectors for top chunks to guarantee payload stays comfortably within Express JSON limits
    embedding: idx < 220 ? roundEmbedding(c.embedding) : [],
    createdAt: c.createdAt,
  }));
}

function summarizeExistingNodesForServer(nodes: KnowledgeNodeRecord[]) {
  return nodes.slice(0, 120).map((n) => ({
    id: n.id,
    title: n.title,
    summary: n.summary,
    category: n.category,
    tags: n.tags,
    linkedMemoryIds: n.linkedMemoryIds,
    sourceLabel: n.sourceLabel,
    createdAt: n.createdAt,
  }));
}

function summarizeConnectionsForServer(connections: NodeConnectionRecord[]) {
  return connections.slice(0, 240).map((c) => ({
    id: c.id,
    fromNodeId: c.fromNodeId,
    toNodeId: c.toNodeId,
    relationshipType: c.relationshipType,
    reason: c.reason,
    sharedEntities: c.sharedEntities,
    score: c.score,
  }));
}

function summarizeTasksForServer(tasks: TaskItem[]) {
  return tasks.slice(0, 120).map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description.slice(0, 600),
    category: t.category,
    priority: t.priority,
    dueDate: t.dueDate,
    completed: t.completed,
    sourceMemoryId: t.sourceMemoryId || null,
    sourceLabel: t.sourceLabel || '',
    createdAt: t.createdAt,
  }));
}

function summarizeDeadlinesForServer(deadlines: DeadlineSuggestion[]) {
  return deadlines
    .filter((d) => d.status === 'pending')
    .slice(0, 50)
    .map((d) => ({
      id: d.id,
      title: d.title,
      dueDate: d.dueDate,
      rawDateText: d.rawDateText,
      sourceMemoryId: d.sourceMemoryId,
      sourceTitle: d.sourceTitle,
      contextQuote: d.contextQuote.slice(0, 300),
      status: d.status,
    }));
}

export const api = {
  health: () =>
    requestJson<{
      ok: boolean;
      geminiConfigured: boolean;
      localFallbackEnabled?: boolean;
      firebaseConfigured: boolean;
      storageConfigured?: boolean;
      serverAttachmentsEnabled?: boolean;
      googleWorkspaceConfigured: boolean;
    }>('/api/health'),

  // --- Firebase-authenticated stateless AI calls ---
  extractTextAi: (payload: {
    title?: string;
    content: string;
    sourceLabel?: string;
    category?: KnowledgeCategory;
    tags?: string[];
    attachedRootIds?: string[];
    relationshipType?: RelationshipType;
    existingMemories: MemoryItem[];
    existingNodes?: KnowledgeNodeRecord[];
  }) =>
    requestJson<{
      memory: MemoryItem & { embedding?: number[] };
      chunks: DocumentChunkRecord[];
      createdConnections: NodeConnectionRecord[];
      createdSuggestions: DeadlineSuggestion[];
    }>(
      '/api/ai/extract-text',
      {
        method: 'POST',
        body: JSON.stringify({
          title: payload.title,
          content: payload.content,
          sourceLabel: payload.sourceLabel,
          category: payload.category,
          tags: payload.tags,
          attachedRootIds: payload.attachedRootIds,
          relationshipType: payload.relationshipType,
          existingMemories: summarizeExistingMemoriesForServer(payload.existingMemories, 6000),
          existingNodes: summarizeExistingNodesForServer(payload.existingNodes || []),
        }),
      },
      true
    ),

  extractUrlAi: (payload: {
    url: string;
    mode?: 'web' | 'youtube';
    title?: string;
    category?: KnowledgeCategory;
    tags?: string[];
    attachedRootIds?: string[];
    relationshipType?: RelationshipType;
    existingMemories: MemoryItem[];
    existingNodes?: KnowledgeNodeRecord[];
  }) =>
    requestJson<{
      memory: MemoryItem & { embedding?: number[] };
      chunks: DocumentChunkRecord[];
      createdConnections: NodeConnectionRecord[];
      createdSuggestions: DeadlineSuggestion[];
    }>(
      '/api/ai/extract-url',
      {
        method: 'POST',
        body: JSON.stringify({
          url: payload.url,
          mode: payload.mode,
          title: payload.title,
          category: payload.category,
          tags: payload.tags,
          attachedRootIds: payload.attachedRootIds,
          relationshipType: payload.relationshipType,
          existingMemories: summarizeExistingMemoriesForServer(payload.existingMemories, 6000),
          existingNodes: summarizeExistingNodesForServer(payload.existingNodes || []),
        }),
      },
      true
    ),

  extractFileAi: (payload: {
    file: File;
    memoryId: string;
    existingMemories: MemoryItem[];
    existingNodes?: KnowledgeNodeRecord[];
    hasClientStorage?: boolean;
    title?: string;
    category?: KnowledgeCategory;
    tags?: string[];
    attachedRootIds?: string[];
    relationshipType?: RelationshipType;
  }) => {
    const formData = new FormData();
    formData.append('file', payload.file);
    formData.append('memoryId', payload.memoryId);
    formData.append('hasClientStorage', String(Boolean(payload.hasClientStorage)));
    if (payload.title) formData.append('title', payload.title);
    if (payload.category) formData.append('category', payload.category);
    if (payload.tags?.length) formData.append('tags', JSON.stringify(payload.tags));
    if (payload.attachedRootIds?.length) {
      formData.append('attachedRootIds', JSON.stringify(payload.attachedRootIds));
    }
    if (payload.relationshipType) {
      formData.append('relationshipType', payload.relationshipType);
    }
    formData.append(
      'existingMemories',
      JSON.stringify(summarizeExistingMemoriesForServer(payload.existingMemories, 6000))
    );
    formData.append(
      'existingNodes',
      JSON.stringify(summarizeExistingNodesForServer(payload.existingNodes || []))
    );
    return requestJson<{
      memory: MemoryItem & { embedding?: number[] };
      chunks: DocumentChunkRecord[];
      createdConnections: NodeConnectionRecord[];
      createdSuggestions: DeadlineSuggestion[];
    }>(
      '/api/ai/extract-file',
      {
        method: 'POST',
        body: formData,
      },
      true
    );
  },

  deleteServerAttachment: (memoryId: string) =>
    requestJson<{ ok: boolean }>(
      `/api/attachments/${encodeURIComponent(memoryId)}`,
      { method: 'DELETE' },
      true
    ),

  askDocumentQuestionAi: (payload: {
    memory: MemoryItem;
    chunks: DocumentChunkRecord[];
    question: string;
    actionKind?: DocumentActionKind;
  }) =>
    requestJson<DocumentQaResponse>(
      '/api/ai/document-qa',
      {
        method: 'POST',
        body: JSON.stringify({
          documentId: payload.memory.id,
          filename: payload.memory.sourceLabel || payload.memory.title,
          title: payload.memory.title,
          rawContent: payload.memory.rawContent.slice(0, 240000),
          documentIntelligence: payload.memory.documentIntelligence,
          question: payload.question,
          actionKind: payload.actionKind,
          // Strictly enforce documentId filter on client before network send too
          chunks: payload.chunks.filter((c) => c.documentId === payload.memory.id),
        }),
      },
      true
    ),

  reprocessDocumentAi: (memory: MemoryItem) =>
    requestJson<{
      memoryId: string;
      summary: string;
      processingStatus: DocumentProcessingStatus;
      pageCount: number;
      unreadablePages: number[];
      chunkCount: number;
      documentIntelligence: DocumentIntelligenceSummary;
      chunks: DocumentChunkRecord[];
    }>(
      '/api/ai/reprocess-document',
      {
        method: 'POST',
        body: JSON.stringify({
          memory: {
            id: memory.id,
            title: memory.title,
            sourceType: memory.sourceType,
            sourceLabel: memory.sourceLabel,
            rawContent: memory.rawContent.slice(0, 240000),
            summary: memory.summary,
            topics: memory.topics,
            dates: memory.dates,
            pageCount: memory.pageCount,
            unreadablePages: memory.unreadablePages,
            createdAt: memory.createdAt,
          },
        }),
      },
      true
    ),

  searchKnowledgeAi: (payload: {
    query: string;
    memories: MemoryItem[];
    chunks?: DocumentChunkRecord[];
    nodes?: KnowledgeNodeRecord[];
    nodeConnections?: NodeConnectionRecord[];
    tasks?: TaskItem[];
    deadlineSuggestions?: DeadlineSuggestion[];
    conversationHistory?: KnowledgeConversationTurn[];
  }) =>
    requestJson<SearchResultResponse>(
      '/api/ai/search',
      {
        method: 'POST',
        body: JSON.stringify({
          query: payload.query,
          memories: summarizeExistingMemoriesForServer(payload.memories, 20000),
          chunks: summarizeChunksForServer(payload.chunks || []),
          nodes: summarizeExistingNodesForServer(payload.nodes || []),
          nodeConnections: summarizeConnectionsForServer(payload.nodeConnections || []),
          tasks: summarizeTasksForServer(payload.tasks || []),
          deadlines: summarizeDeadlinesForServer(payload.deadlineSuggestions || []),
          conversationHistory: (payload.conversationHistory || []).slice(-14),
        }),
      },
      true
    ),

  analyzeDecisionAi: (payload: {
    title: string;
    context: string;
    priorities: string[];
    options: string[];
    useMemories: boolean;
    memories: MemoryItem[];
  }) =>
    requestJson<{ decision: DecisionRecord }>(
      '/api/ai/decision',
      {
        method: 'POST',
        body: JSON.stringify({
          title: payload.title,
          context: payload.context,
          priorities: payload.priorities,
          options: payload.options,
          useMemories: payload.useMemories,
          memories: summarizeExistingMemoriesForServer(payload.memories),
        }),
      },
      true
    ),

  // --- Non-destructive Legacy Migration Exports ---
  exportLegacyByVerifiedEmail: () =>
    requestJson<{ found: boolean; workspace: LegacyMigrationPayload | null }>(
      '/api/migration/export-by-verified-email',
      { method: 'POST' },
      true
    ),

  exportLegacyWithCredentials: (payload: { email: string; password: string }) =>
    requestJson<{ found: boolean; workspace: LegacyMigrationPayload | null }>(
      '/api/migration/export-local',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true
    ),

  // --- Legacy compatibility helpers ---
  me: () => requestJson<{ user: UserProfile }>('/api/auth/me'),
  logout: () => requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  getWorkspace: () => requestJson<WorkspaceSnapshot>('/api/workspace'),
  updateAccountName: (name: string) =>
    requestJson<{ user: UserProfile }>('/api/account', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  updatePreferences: (payload: Partial<WorkspacePreferences>) =>
    requestJson<{ preferences: WorkspacePreferences }>('/api/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};

export type TaskTimingStatus = 'completed' | 'overdue' | 'approaching' | 'upcoming';

export function getTaskTimingStatus(
  task: TaskItem,
  approachingWindowHours = 72
): TaskTimingStatus {
  if (task.completed) return 'completed';
  if (!task.dueDate) return 'upcoming';
  const dueMs = new Date(task.dueDate).getTime();
  if (Number.isNaN(dueMs)) return 'upcoming';
  const diffMs = dueMs - Date.now();
  if (diffMs < 0) return 'overdue';
  if (diffMs <= approachingWindowHours * 3600 * 1000) return 'approaching';
  return 'upcoming';
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'No due date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'No due date';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatRelativeDue(iso: string | null | undefined): string {
  if (!iso) return 'Flexible schedule';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Flexible schedule';
  const diffHours = Math.round((d.getTime() - Date.now()) / 3600000);
  if (diffHours < -48) return `${Math.abs(Math.round(diffHours / 24))}d overdue`;
  if (diffHours < 0) return `${Math.abs(diffHours)}h overdue`;
  if (diffHours < 24) return `Due in ${Math.max(1, diffHours)}h`;
  const days = Math.round(diffHours / 24);
  if (days <= 7) return `Due in ${days}d`;
  return formatShortDate(iso);
}

export function deriveWorkspaceAlerts(snapshot: WorkspaceSnapshot): DerivedAlert[] {
  const { notifications, readAlertIds, dismissedAlertIds } = snapshot.preferences;
  const readSet = new Set(readAlertIds);
  const dismissedSet = new Set(dismissedAlertIds);
  const alerts: DerivedAlert[] = [];

  for (const task of snapshot.tasks) {
    const status = getTaskTimingStatus(task, notifications.approachingWindowHours);
    if (status === 'overdue' && notifications.showOverdueAlerts) {
      const id = `alert_overdue_${task.id}`;
      if (!dismissedSet.has(id)) {
        alerts.push({
          id,
          kind: 'overdue',
          title: `Overdue: ${task.title}`,
          detail: `${formatRelativeDue(task.dueDate)} · ${task.priority} priority`,
          severity: 'danger',
          targetRoute: 'task-manager',
          targetId: task.id,
          timestamp: task.dueDate || task.createdAt,
          read: readSet.has(id),
        });
      }
    } else if (status === 'approaching' && notifications.showApproachingAlerts) {
      const id = `alert_approaching_${task.id}`;
      if (!dismissedSet.has(id)) {
        alerts.push({
          id,
          kind: 'approaching',
          title: `Approaching deadline: ${task.title}`,
          detail: `${formatRelativeDue(task.dueDate)} (${formatShortDate(task.dueDate)})`,
          severity: 'warning',
          targetRoute: 'task-manager',
          targetId: task.id,
          timestamp: task.dueDate || task.createdAt,
          read: readSet.has(id),
        });
      }
    }
  }

  if (notifications.showSuggestedDeadlines) {
    for (const dl of snapshot.deadlineSuggestions.filter((d) => d.status === 'pending')) {
      const id = `alert_suggestion_${dl.id}`;
      if (!dismissedSet.has(id)) {
        alerts.push({
          id,
          kind: 'deadline_suggestion',
          title: `Confirm detected deadline: ${dl.title}`,
          detail: dl.isAmbiguous
            ? `${dl.rawDateText} (ambiguous date) · from "${dl.sourceTitle}"`
            : `${formatShortDate(dl.dueDate)} · from "${dl.sourceTitle}"`,
          severity: dl.isAmbiguous ? 'warning' : 'info',
          targetRoute: 'smart-deadlines',
          targetId: dl.id,
          timestamp: dl.createdAt,
          read: readSet.has(id),
        });
      }
    }
  }

  if (notifications.showMemoryInsights) {
    for (const mem of snapshot.memories.slice(0, 3)) {
      if (mem.connections.length > 0) {
        const id = `alert_memory_${mem.id}_${mem.connections.length}`;
        if (!dismissedSet.has(id)) {
          alerts.push({
            id,
            kind: 'memory',
            title: `Knowledge root linked: ${mem.title}`,
            detail: `Connected to ${mem.connections.length} related memor${mem.connections.length === 1 ? 'y' : 'ies'} in ${mem.category}`,
            severity: 'success',
            targetRoute: 'knowledge-tree',
            targetId: mem.id,
            timestamp: mem.createdAt,
            read: readSet.has(id),
          });
        }
      }
    }
  }

  return alerts.sort((a, b) => {
    const rank = { danger: 0, warning: 1, info: 2, success: 3 };
    if (rank[a.severity] !== rank[b.severity]) return rank[a.severity] - rank[b.severity];
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
  });
}
