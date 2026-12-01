import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import type { User } from 'firebase/auth';
import {
  KNOWLEDGE_CATEGORIES,
  RELATIONSHIP_TYPES,
  type DeadlineSuggestion,
  type DecisionRecord,
  type DocumentChunkRecord,
  type DocumentIntelligenceSummary,
  type DocumentProcessingStatus,
  type KnowledgeCategory,
  type KnowledgeNodeRecord,
  type MemoryItem,
  type MemorySourceType,
  type NodeConnectionRecord,
  type RelationshipType,
  type TaskItem,
  type TaskPriority,
  type UserProfile,
  type WorkspacePreferences,
  type WorkspaceSnapshot,
} from '../types/mindgrove';
import firebaseConfig from '../../firebase-applet-config.json';
import { db, handleFirestoreError, OperationType, storage } from './firebase';

export function defaultWorkspacePreferences(): WorkspacePreferences {
  return {
    notifications: {
      approachingWindowHours: 72,
      showOverdueAlerts: true,
      showApproachingAlerts: true,
      showSuggestedDeadlines: true,
      showMemoryInsights: true,
    },
    readAlertIds: [],
    dismissedAlertIds: [],
  };
}

function toFlatPreferences(prefs: WorkspacePreferences) {
  return {
    approachingWindowHours: Number(prefs.notifications.approachingWindowHours) || 72,
    showOverdueAlerts: Boolean(prefs.notifications.showOverdueAlerts),
    showApproachingAlerts: Boolean(prefs.notifications.showApproachingAlerts),
    showSuggestedDeadlines: Boolean(prefs.notifications.showSuggestedDeadlines),
    showMemoryInsights: Boolean(prefs.notifications.showMemoryInsights),
    readAlertIds: (prefs.readAlertIds || []).slice(0, 500).map(String),
    dismissedAlertIds: (prefs.dismissedAlertIds || []).slice(0, 500).map(String),
  };
}

function fromFlatPreferences(raw: unknown): WorkspacePreferences {
  const defaults = defaultWorkspacePreferences();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  const hours = Number(obj.approachingWindowHours);
  return {
    notifications: {
      approachingWindowHours:
        Number.isFinite(hours) && hours >= 6 && hours <= 336
          ? Math.round(hours)
          : defaults.notifications.approachingWindowHours,
      showOverdueAlerts:
        typeof obj.showOverdueAlerts === 'boolean'
          ? obj.showOverdueAlerts
          : defaults.notifications.showOverdueAlerts,
      showApproachingAlerts:
        typeof obj.showApproachingAlerts === 'boolean'
          ? obj.showApproachingAlerts
          : defaults.notifications.showApproachingAlerts,
      showSuggestedDeadlines:
        typeof obj.showSuggestedDeadlines === 'boolean'
          ? obj.showSuggestedDeadlines
          : defaults.notifications.showSuggestedDeadlines,
      showMemoryInsights:
        typeof obj.showMemoryInsights === 'boolean'
          ? obj.showMemoryInsights
          : defaults.notifications.showMemoryInsights,
    },
    readAlertIds: Array.isArray(obj.readAlertIds)
      ? obj.readAlertIds.slice(0, 500).map(String)
      : [],
    dismissedAlertIds: Array.isArray(obj.dismissedAlertIds)
      ? obj.dismissedAlertIds.slice(0, 500).map(String)
      : [],
  };
}

function sanitizeId(raw: string, prefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `${prefix}_${Date.now().toString(36)}`;
}

export function generateRecordId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

function readTimestampString(data: Record<string, unknown>, fallback?: string): string {
  if (typeof data.originalCreatedAt === 'string' && data.originalCreatedAt.trim()) {
    return data.originalCreatedAt;
  }
  const created = data.createdAt;
  if (created instanceof Timestamp) {
    return created.toDate().toISOString();
  }
  return fallback || new Date().toISOString();
}

function validCategory(raw: unknown): KnowledgeCategory {
  if (typeof raw === 'string' && KNOWLEDGE_CATEGORIES.includes(raw as KnowledgeCategory)) {
    return raw as KnowledgeCategory;
  }
  return 'Notes';
}

function validRelationshipType(raw: unknown): RelationshipType {
  if (typeof raw === 'string' && RELATIONSHIP_TYPES.includes(raw as RelationshipType)) {
    return raw as RelationshipType;
  }
  return 'Related to';
}

export function connectionPairId(a: string, b: string): string {
  const [first, second] = [sanitizeId(a, 'n'), sanitizeId(b, 'n')].sort();
  return sanitizeId(`conn_${first}_${second}`, 'conn');
}

function createStarterRecords(uid: string) {
  const now = Date.now();
  const iso = (offsetHours: number) => new Date(now + offsetHours * 3600 * 1000).toISOString();

  const memories: Array<MemoryItem & { createdAtIso: string }> = [
    {
      id: 'mem_seed_mangrove',
      title: 'Mangrove Second Brain Design Principles',
      category: 'Personal knowledge',
      sourceType: 'note',
      sourceLabel: 'Starter Workspace Note',
      summary:
        'Outlines how Mindgrove connects scattered notes, PDFs, people, and deadlines into an interconnected living root network instead of static folders.',
      rawContent:
        'Mindgrove Architecture Note: Information should never stay trapped inside silos. Every captured PDF, screenshot, web article, or voice transcript becomes a memory node linked by shared people, concepts, and semantic similarity. When Dr. Maya Lin reviewed our Q4 Knowledge Graph milestones, she emphasized keeping citations explicit so nothing is hallucinated.',
      topics: ['Knowledge Graph', 'Semantic Memory', 'Citation Integrity'],
      people: ['Dr. Maya Lin'],
      dates: ['2026-12-01'],
      connections: [],
      hasEmbedding: false,
      embedding: [],
      createdAt: iso(-48),
      createdAtIso: iso(-48),
      isSeededExample: true,
    },
    {
      id: 'mem_seed_research',
      title: 'Dr. Maya Lin — Cognitive Retrieval Review',
      category: 'People',
      sourceType: 'note',
      sourceLabel: 'Starter Meeting Note',
      summary:
        'Notes from a design review with Dr. Maya Lin covering hybrid vector + entity linking and deadline confirmation UX.',
      rawContent:
        'Meeting with Dr. Maya Lin: Agreed that automatic deadline extraction must always surface the exact source quote and allow user confirmation before scheduling. Target milestone: finalize the Q4 Knowledge Graph usability evaluation by next week.',
      topics: ['Knowledge Graph', 'Deadline Extraction', 'Usability Evaluation'],
      people: ['Dr. Maya Lin'],
      dates: [iso(44).slice(0, 10)],
      connections: [],
      hasEmbedding: false,
      embedding: [],
      createdAt: iso(-28),
      createdAtIso: iso(-28),
      isSeededExample: true,
    },
    {
      id: 'mem_seed_brief',
      title: 'Hybrid Semantic Search & Grounded RAG Notes',
      category: 'Learning',
      sourceType: 'txt',
      sourceLabel: 'Starter Study Summary',
      summary:
        'Explains why pairing vector embeddings with explicit source quotes keeps personal knowledge retrieval accurate and verifiable.',
      rawContent:
        'Study Note: Pure vector search can miss exact names or dates, while pure keyword search misses conceptual synonyms. Combining Gemini embeddings with entity matching ensures Mindgrove cites exact memories and explicitly says when an answer is missing.',
      topics: ['Semantic Memory', 'Vector Embeddings', 'RAG Grounding'],
      people: [],
      dates: [],
      connections: [],
      hasEmbedding: false,
      embedding: [],
      createdAt: iso(-16),
      createdAtIso: iso(-16),
      isSeededExample: true,
    },
    {
      id: 'mem_seed_project',
      title: 'Q4 Knowledge Graph Sprint Plan',
      category: 'Projects',
      sourceType: 'note',
      sourceLabel: 'Starter Project Brief',
      summary:
        'Active project milestone plan tracking interactive tree exploration, memory ingestion pipelines, and decision comparisons.',
      rawContent:
        'Sprint Deliverables: 1. Upload first real document, screenshot, or web link into AI Memory. 2. Verify extracted dates in Smart Deadlines before adding them to Task Manager. 3. Test Decision Assistant against stored project context.',
      topics: ['Knowledge Graph', 'Sprint Deliverables', 'Decision Assistant'],
      people: [],
      dates: [iso(24).slice(0, 10)],
      connections: [],
      hasEmbedding: false,
      embedding: [],
      createdAt: iso(-8),
      createdAtIso: iso(-8),
      isSeededExample: true,
    },
  ];

  const connections: NodeConnectionRecord[] = [
    {
      id: connectionPairId('mem_seed_mangrove', 'mem_seed_research'),
      fromNodeId: 'mem_seed_mangrove',
      toNodeId: 'mem_seed_research',
      relationshipType: 'Related to',
      reason: 'Shared collaborator Dr. Maya Lin & overlapping Knowledge Graph concepts',
      sharedEntities: ['Dr. Maya Lin', 'Knowledge Graph'],
      score: 0.88,
      isAiGenerated: true,
      createdAt: iso(-28),
    },
    {
      id: connectionPairId('mem_seed_mangrove', 'mem_seed_brief'),
      fromNodeId: 'mem_seed_mangrove',
      toNodeId: 'mem_seed_brief',
      relationshipType: 'Supports',
      reason: 'Shared focus on Semantic Memory & Citation Integrity',
      sharedEntities: ['Semantic Memory'],
      score: 0.81,
      isAiGenerated: true,
      createdAt: iso(-16),
    },
    {
      id: connectionPairId('mem_seed_project', 'mem_seed_mangrove'),
      fromNodeId: 'mem_seed_project',
      toNodeId: 'mem_seed_mangrove',
      relationshipType: 'Part of',
      reason: 'Connected via Knowledge Graph architecture',
      sharedEntities: ['Knowledge Graph'],
      score: 0.79,
      isAiGenerated: true,
      createdAt: iso(-8),
    },
    {
      id: connectionPairId('mem_seed_project', 'mem_seed_research'),
      fromNodeId: 'mem_seed_project',
      toNodeId: 'mem_seed_research',
      relationshipType: 'Depends on',
      reason: 'Shared Knowledge Graph milestone alignment',
      sharedEntities: ['Knowledge Graph'],
      score: 0.76,
      isAiGenerated: true,
      createdAt: iso(-8),
    },
  ];

  const deadlines: DeadlineSuggestion[] = [
    {
      id: 'dl_seed_1',
      title: 'Finalize Q4 Knowledge Graph usability evaluation',
      dueDate: iso(44),
      rawDateText: 'Within 48 hours',
      sourceMemoryId: 'mem_seed_research',
      sourceTitle: 'Dr. Maya Lin — Cognitive Retrieval Review',
      contextQuote:
        'Target milestone: finalize the Q4 Knowledge Graph usability evaluation by next week.',
      confidence: 'medium',
      isAmbiguous: true,
      ambiguityNote:
        '"Next week" was interpreted relative to the note timestamp — confirm your preferred date.',
      status: 'pending',
      createdAt: iso(-28),
    },
  ];

  const tasks: TaskItem[] = [
    {
      id: 'tsk_seed_1',
      title: 'Ingest your first real PDF, image, note, or webpage into Mindgrove',
      description:
        'Try uploading a study PDF, screenshot, or web article in AI Memory to grow a real branch.',
      category: 'Projects',
      priority: 'High',
      dueDate: iso(30),
      completed: false,
      completedAt: null,
      sourceMemoryId: 'mem_seed_project',
      sourceLabel: 'Q4 Knowledge Graph Sprint Plan',
      createdAt: iso(-8),
    },
  ];

  const nodes: KnowledgeNodeRecord[] = [
    {
      id: 'node_seed_architecture',
      title: 'Mangrove Graph Architecture',
      summary:
        'Core hub connecting personal research notes, retrieval workflows, and milestone execution across Mindgrove.',
      category: 'Ideas',
      tags: ['Knowledge Graph', 'Architecture', 'Second Brain'],
      linkedMemoryIds: ['mem_seed_mangrove', 'mem_seed_project'],
      sourceLabel: 'Starter Concept Node',
      createdAt: iso(-12),
    },
  ];

  const extraConnections: NodeConnectionRecord[] = [
    {
      id: connectionPairId('node_seed_architecture', 'mem_seed_mangrove'),
      fromNodeId: 'node_seed_architecture',
      toNodeId: 'mem_seed_mangrove',
      relationshipType: 'Inspired by',
      reason: 'Synthesizes Mangrove design principles into interactive graph architecture',
      sharedEntities: ['Knowledge Graph'],
      score: 0.9,
      isAiGenerated: false,
      createdAt: iso(-12),
    },
  ];

  return {
    uid,
    memories,
    nodes,
    connections: [...connections, ...extraConnections],
    deadlines,
    tasks,
  };
}

export interface LegacyMigrationPayload {
  user?: { name?: string; email?: string; createdAt?: string };
  memories?: Array<MemoryItem & { embedding?: number[] }>;
  deadlineSuggestions?: DeadlineSuggestion[];
  tasks?: TaskItem[];
  decisions?: DecisionRecord[];
  preferences?: WorkspacePreferences;
}

export async function computeFileSha256(file: File): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return `${file.name}_${file.size}_${file.lastModified}`;
  }
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sanitizeDocumentIntelligence(
  intel?: DocumentIntelligenceSummary
): DocumentIntelligenceSummary | undefined {
  if (!intel) return undefined;
  return {
    overview: String(intel.overview || '').slice(0, 3800),
    detailedSummary: String(intel.detailedSummary || '').slice(0, 15000),
    keyTakeaways: Array.isArray(intel.keyTakeaways)
      ? intel.keyTakeaways.slice(0, 15).map((s) => String(s).slice(0, 500))
      : [],
    importantConcepts: Array.isArray(intel.importantConcepts)
      ? intel.importantConcepts.slice(0, 15).map((c) => ({
          term: String(c?.term || '').slice(0, 120),
          explanation: String(c?.explanation || '').slice(0, 450),
        }))
      : [],
    importantDatesAndDeadlines: Array.isArray(intel.importantDatesAndDeadlines)
      ? intel.importantDatesAndDeadlines.slice(0, 15).map((s) => String(s).slice(0, 200))
      : [],
    recommendationsAndActionItems: Array.isArray(intel.recommendationsAndActionItems)
      ? intel.recommendationsAndActionItems.slice(0, 15).map((s) => String(s).slice(0, 500))
      : [],
    sections: Array.isArray(intel.sections)
      ? intel.sections.slice(0, 24).map((s) => ({
          heading: String(s?.heading || 'Section').slice(0, 140),
          pageStart: Math.max(1, Number(s?.pageStart) || 1),
          pageEnd: Math.max(1, Number(s?.pageEnd) || 1),
          summary: String(s?.summary || '').slice(0, 600),
        }))
      : [],
    suggestedQuestions: Array.isArray(intel.suggestedQuestions)
      ? intel.suggestedQuestions.slice(0, 8).map((s) => String(s).slice(0, 300))
      : [],
    suggestedActions: Array.isArray(intel.suggestedActions)
      ? intel.suggestedActions.slice(0, 8).map((a) => ({
          id: String(a?.id || 'act'),
          label: String(a?.label || 'Explore').slice(0, 80),
          prompt: String(a?.prompt || '').slice(0, 300),
          kind: a?.kind || 'notes',
        }))
      : [],
    pageCount: Math.max(0, Number(intel.pageCount) || 0),
    unreadablePages: Array.isArray(intel.unreadablePages)
      ? intel.unreadablePages.slice(0, 150).map((n) => Number(n) || 0)
      : [],
    isScannedOcr: Boolean(intel.isScannedOcr),
  };
}

function buildChunkFirestoreDoc(uid: string, chunk: DocumentChunkRecord) {
  const id = sanitizeId(chunk.id, 'chk');
  const documentId = sanitizeId(chunk.documentId, 'mem');
  return {
    id,
    ownerId: uid,
    documentId,
    filename: (chunk.filename || 'Document').trim().slice(0, 240),
    chunkIndex: Math.max(0, Number(chunk.chunkIndex) || 0),
    pageNumber:
      typeof chunk.pageNumber === 'number' && Number.isFinite(chunk.pageNumber)
        ? Math.max(1, Math.round(chunk.pageNumber))
        : null,
    sectionHeading: (chunk.sectionHeading || 'General').trim().slice(0, 240),
    text: (chunk.text || '').slice(0, 3900) || ' ',
    tokenEstimate: Math.max(0, Math.min(2000, Math.round(Number(chunk.tokenEstimate) || 0))),
    embedding: Array.isArray(chunk.embedding)
      ? chunk.embedding.slice(0, 4096).map((v) => Number(v) || 0)
      : [],
    hasEmbedding: Boolean(chunk.hasEmbedding || (chunk.embedding && chunk.embedding.length > 0)),
    originalCreatedAt: (chunk.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildMemoryFirestoreDoc(uid: string, mem: MemoryItem & { embedding?: number[] }) {
  const id = sanitizeId(mem.id, 'mem');
  const cleanIntel = sanitizeDocumentIntelligence(mem.documentIntelligence);
  return {
    id,
    ownerId: uid,
    title: (mem.title || 'Untitled Memory').trim().slice(0, 200),
    category: validCategory(mem.category),
    sourceType: (['pdf', 'txt', 'docx', 'note', 'image', 'url', 'youtube'].includes(mem.sourceType)
      ? mem.sourceType
      : 'note') as MemorySourceType,
    sourceLabel: (mem.sourceLabel || 'Personal Memory').trim().slice(0, 240),
    sourceUrl: (mem.sourceUrl || '').slice(0, 2000),
    mimeType: (mem.mimeType || '').slice(0, 120),
    storagePath: (mem.storagePath || '').slice(0, 500),
    downloadUrl: (mem.downloadUrl || '').slice(0, 2000),
    fileSize: Math.max(0, Number(mem.fileSize) || 0),
    ...(mem.fileHash ? { fileHash: mem.fileHash.slice(0, 128) } : {}),
    ...(mem.processingStatus ? { processingStatus: mem.processingStatus } : {}),
    ...(mem.processingError ? { processingError: mem.processingError.slice(0, 600) } : {}),
    ...(typeof mem.pageCount === 'number' ? { pageCount: Math.max(0, mem.pageCount) } : {}),
    ...(Array.isArray(mem.unreadablePages)
      ? { unreadablePages: mem.unreadablePages.slice(0, 150).map((n) => Number(n) || 0) }
      : {}),
    ...(typeof mem.chunkCount === 'number' ? { chunkCount: Math.max(0, mem.chunkCount) } : {}),
    ...(cleanIntel ? { documentIntelligence: cleanIntel } : {}),
    summary: (mem.summary || '').slice(0, 3000),
    rawContent: (mem.rawContent || '').slice(0, 240000),
    topics: Array.isArray(mem.topics) ? mem.topics.slice(0, 12).map(String) : [],
    people: Array.isArray(mem.people) ? mem.people.slice(0, 12).map(String) : [],
    dates: Array.isArray(mem.dates) ? mem.dates.slice(0, 12).map(String) : [],
    embedding: Array.isArray(mem.embedding)
      ? mem.embedding.slice(0, 4096).map((v) => Number(v) || 0)
      : [],
    hasEmbedding: Boolean(mem.hasEmbedding || (mem.embedding && mem.embedding.length > 0)),
    isSeededExample: Boolean(mem.isSeededExample),
    originalCreatedAt: (mem.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildNodeFirestoreDoc(uid: string, node: KnowledgeNodeRecord) {
  const id = sanitizeId(node.id, 'node');
  return {
    id,
    ownerId: uid,
    title: (node.title || 'Untitled Node').trim().slice(0, 200),
    summary: (node.summary || '').slice(0, 3000),
    category: validCategory(node.category),
    tags: Array.isArray(node.tags) ? node.tags.slice(0, 15).map(String) : [],
    linkedMemoryIds: Array.isArray(node.linkedMemoryIds)
      ? node.linkedMemoryIds.slice(0, 20).map(String)
      : [],
    sourceLabel: (node.sourceLabel || 'Knowledge Node').slice(0, 240),
    originalCreatedAt: (node.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildConnectionFirestoreDoc(uid: string, conn: NodeConnectionRecord) {
  const id = sanitizeId(conn.id, 'conn');
  return {
    id,
    ownerId: uid,
    fromNodeId: sanitizeId(conn.fromNodeId, 'node'),
    toNodeId: sanitizeId(conn.toNodeId, 'node'),
    relationshipType: validRelationshipType(conn.relationshipType),
    reason: (conn.reason || '').slice(0, 500),
    sharedEntities: Array.isArray(conn.sharedEntities)
      ? conn.sharedEntities.slice(0, 10).map(String)
      : [],
    score: Math.min(1, Math.max(0, Number(conn.score) || 0)),
    isAiGenerated: Boolean(conn.isAiGenerated),
    originalCreatedAt: (conn.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildDeadlineFirestoreDoc(uid: string, dl: DeadlineSuggestion) {
  const id = sanitizeId(dl.id, 'dl');
  return {
    id,
    ownerId: uid,
    title: (dl.title || 'Detected Deadline').trim().slice(0, 200),
    dueDate: dl.dueDate ? String(dl.dueDate).slice(0, 64) : null,
    rawDateText: (dl.rawDateText || '').slice(0, 120),
    sourceMemoryId: sanitizeId(dl.sourceMemoryId || 'unknown', 'mem'),
    sourceTitle: (dl.sourceTitle || 'Source Memory').slice(0, 240),
    contextQuote: (dl.contextQuote || '').slice(0, 500),
    confidence: dl.confidence === 'high' || dl.confidence === 'low' ? dl.confidence : 'medium',
    isAmbiguous: Boolean(dl.isAmbiguous),
    ambiguityNote: (dl.ambiguityNote || '').slice(0, 300),
    status: 'pending' as const,
    originalCreatedAt: (dl.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildTaskFirestoreDoc(uid: string, task: TaskItem) {
  const id = sanitizeId(task.id, 'tsk');
  const priority: TaskPriority =
    task.priority === 'Critical' ||
    task.priority === 'High' ||
    task.priority === 'Medium' ||
    task.priority === 'Low'
      ? task.priority
      : 'Medium';

  return {
    id,
    ownerId: uid,
    title: (task.title || 'Untitled Task').trim().slice(0, 200),
    description: (task.description || '').slice(0, 1200),
    category: validCategory(task.category),
    priority,
    dueDate: task.dueDate ? String(task.dueDate).slice(0, 64) : null,
    completed: Boolean(task.completed),
    completedAt: task.completedAt ? String(task.completedAt).slice(0, 64) : null,
    sourceMemoryId: task.sourceMemoryId ? sanitizeId(task.sourceMemoryId, 'mem') : null,
    sourceLabel: (task.sourceLabel || '').slice(0, 240),
    originalCreatedAt: (task.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildDecisionFirestoreDoc(uid: string, dec: DecisionRecord) {
  const id = sanitizeId(dec.id, 'dec');
  return {
    id,
    ownerId: uid,
    title: (dec.title || 'Decision Evaluation').trim().slice(0, 200),
    context: (dec.context || '').slice(0, 2500),
    priorities: Array.isArray(dec.priorities) ? dec.priorities.slice(0, 12).map(String) : [],
    options: Array.isArray(dec.options) ? dec.options.slice(0, 10).map(String) : [],
    usedMemoryIds: Array.isArray(dec.usedMemoryIds)
      ? dec.usedMemoryIds.slice(0, 12).map(String)
      : [],
    usedMemoryTitles: Array.isArray(dec.usedMemoryTitles)
      ? dec.usedMemoryTitles.slice(0, 12).map(String)
      : [],
    recommendedOption: (dec.recommendedOption || '').slice(0, 240),
    rationale: (dec.rationale || '').slice(0, 4000),
    optionBreakdown: Array.isArray(dec.optionBreakdown) ? dec.optionBreakdown.slice(0, 10) : [],
    uncertaintiesAndTradeoffs: Array.isArray(dec.uncertaintiesAndTradeoffs)
      ? dec.uncertaintiesAndTradeoffs.slice(0, 15).map(String)
      : [],
    originalCreatedAt: (dec.createdAt || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

/**
 * Safely imports legacy local workspace data into Cloud Firestore without creating duplicates
 * and without deleting local files.
 */
export async function importLegacyWorkspaceToFirestore(
  uid: string,
  payload: LegacyMigrationPayload
): Promise<{ importedCount: number }> {
  const existingMemoriesSnap = await getDocs(
    query(collection(db, 'users', uid, 'memories'), where('ownerId', '==', uid))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/memories`));

  const existingNodesSnap = await getDocs(
    query(collection(db, 'users', uid, 'nodes'), where('ownerId', '==', uid))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/nodes`));

  const existingConnSnap = await getDocs(
    query(collection(db, 'users', uid, 'connections'), where('ownerId', '==', uid))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/connections`));

  const existingDeadlinesSnap = await getDocs(
    query(collection(db, 'users', uid, 'deadlines'), where('ownerId', '==', uid))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/deadlines`));

  const existingTasksSnap = await getDocs(
    query(collection(db, 'users', uid, 'tasks'), where('ownerId', '==', uid))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/tasks`));

  const existingDecisionsSnap = await getDocs(
    query(collection(db, 'users', uid, 'decisions'), where('ownerId', '==', uid))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/decisions`));

  const existingMemIds = new Set(existingMemoriesSnap.docs.map((d) => d.id));
  const existingNodeIds = new Set(existingNodesSnap.docs.map((d) => d.id));
  const existingConnIds = new Set(existingConnSnap.docs.map((d) => d.id));
  const existingDeadlineIds = new Set(existingDeadlinesSnap.docs.map((d) => d.id));
  const existingTaskIds = new Set(existingTasksSnap.docs.map((d) => d.id));
  const existingDecisionIds = new Set(existingDecisionsSnap.docs.map((d) => d.id));

  const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
  const seenQueuedIds = new Set<string>();

  for (const mem of payload.memories || []) {
    const id = sanitizeId(mem.id, 'mem');
    if (!existingMemIds.has(id) && !seenQueuedIds.has(`m:${id}`)) {
      seenQueuedIds.add(`m:${id}`);
      ops.push({
        ref: doc(db, 'users', uid, 'memories', id),
        data: buildMemoryFirestoreDoc(uid, { ...mem, id }),
      });
    }

    for (const legacyConn of mem.connections || []) {
      const targetId = sanitizeId(legacyConn.targetMemoryId, 'mem');
      if (targetId === id) continue;
      const connId = connectionPairId(id, targetId);
      if (!existingConnIds.has(connId) && !seenQueuedIds.has(`c:${connId}`)) {
        seenQueuedIds.add(`c:${connId}`);
        ops.push({
          ref: doc(db, 'users', uid, 'connections', connId),
          data: buildConnectionFirestoreDoc(uid, {
            id: connId,
            fromNodeId: id,
            toNodeId: targetId,
            relationshipType: legacyConn.relationshipType || 'Related to',
            reason: legacyConn.reason || 'Migrated memory connection',
            sharedEntities: legacyConn.sharedEntities || [],
            score: legacyConn.score ?? 0.78,
            isAiGenerated: true,
            createdAt: mem.createdAt || new Date().toISOString(),
          }),
        });
      }
    }
  }

  for (const dl of payload.deadlineSuggestions || []) {
    // Only pending suggestions can be created under strict rules; approved ones live in tasks
    if (dl.status !== 'pending') continue;
    const id = sanitizeId(dl.id, 'dl');
    if (!existingDeadlineIds.has(id) && !seenQueuedIds.has(`dl:${id}`)) {
      seenQueuedIds.add(`dl:${id}`);
      ops.push({
        ref: doc(db, 'users', uid, 'deadlines', id),
        data: buildDeadlineFirestoreDoc(uid, { ...dl, id }),
      });
    }
  }

  for (const task of payload.tasks || []) {
    const id = sanitizeId(task.id, 'tsk');
    if (!existingTaskIds.has(id) && !seenQueuedIds.has(`t:${id}`)) {
      seenQueuedIds.add(`t:${id}`);
      ops.push({
        ref: doc(db, 'users', uid, 'tasks', id),
        data: buildTaskFirestoreDoc(uid, { ...task, id }),
      });
    }
  }

  for (const dec of payload.decisions || []) {
    const id = sanitizeId(dec.id, 'dec');
    if (!existingDecisionIds.has(id) && !seenQueuedIds.has(`dec:${id}`)) {
      seenQueuedIds.add(`dec:${id}`);
      ops.push({
        ref: doc(db, 'users', uid, 'decisions', id),
        data: buildDecisionFirestoreDoc(uid, { ...dec, id }),
      });
    }
  }

  // Ensure at least starter node isn't duplicated if already seeded
  void existingNodeIds;

  // Commit in chunks of 400 (well under Firestore's 500-write batch limit)
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const item of ops.slice(i, i + 400)) {
      batch.set(item.ref, item.data);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/migration`);
    }
  }

  // Mark migratedFromLocal on user profile
  const userRef = doc(db, 'users', uid);
  try {
    await updateDoc(userRef, {
      initialized: true,
      migratedFromLocal: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  return { importedCount: ops.length };
}

export async function ensureUserWorkspaceInitialized(
  firebaseUser: User,
  autoMigrateFetcher?: () => Promise<LegacyMigrationPayload | null>,
  preferredDisplayName?: string
): Promise<void> {
  const uid = firebaseUser.uid;
  const userRef = doc(db, 'users', uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  if (snap.exists() && snap.data()?.initialized === true) {
    return;
  }

  const nowIso = new Date().toISOString();
  const displayName = (
    preferredDisplayName?.trim() ||
    firebaseUser.displayName ||
    firebaseUser.email?.split('@')[0] ||
    'Mindgrove Explorer'
  )
    .trim()
    .slice(0, 120);
  const email = (firebaseUser.email || '').trim().toLowerCase();

  // Create parent user document FIRST so parentUserExists(uid) succeeds for subcollection writes
  if (!snap.exists()) {
    try {
      await setDoc(userRef, {
        uid,
        name: displayName,
        email,
        photoURL: (firebaseUser.photoURL || '').slice(0, 1000),
        initialized: false,
        migratedFromLocal: false,
        preferences: toFlatPreferences(defaultWorkspacePreferences()),
        originalCreatedAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
    }
  }

  // Attempt non-destructive auto-migration if matching verified email exists in legacy local store
  let migrated = false;
  if (autoMigrateFetcher) {
    try {
      const legacyPayload = await autoMigrateFetcher();
      if (
        legacyPayload &&
        ((legacyPayload.memories && legacyPayload.memories.length > 0) ||
          (legacyPayload.tasks && legacyPayload.tasks.length > 0) ||
          (legacyPayload.decisions && legacyPayload.decisions.length > 0))
      ) {
        await importLegacyWorkspaceToFirestore(uid, legacyPayload);
        migrated = true;
      }
    } catch (err) {
      console.warn('Automatic local workspace check skipped:', err);
    }
  }

  if (migrated) return;

  // Otherwise seed idempotent starter Knowledge Grove if user's cloud workspace is empty
  const existingMemories = await getDocs(
    query(collection(db, 'users', uid, 'memories'), where('ownerId', '==', uid))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/memories`));

  if (existingMemories.empty) {
    const starter = createStarterRecords(uid);
    const batch = writeBatch(db);
    for (const mem of starter.memories) {
      batch.set(doc(db, 'users', uid, 'memories', mem.id), buildMemoryFirestoreDoc(uid, mem));
    }
    for (const node of starter.nodes) {
      batch.set(doc(db, 'users', uid, 'nodes', node.id), buildNodeFirestoreDoc(uid, node));
    }
    for (const conn of starter.connections) {
      batch.set(
        doc(db, 'users', uid, 'connections', conn.id),
        buildConnectionFirestoreDoc(uid, conn)
      );
    }
    for (const dl of starter.deadlines) {
      batch.set(doc(db, 'users', uid, 'deadlines', dl.id), buildDeadlineFirestoreDoc(uid, dl));
    }
    for (const task of starter.tasks) {
      batch.set(doc(db, 'users', uid, 'tasks', task.id), buildTaskFirestoreDoc(uid, task));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/starter-seed`);
    }
  }

  try {
    await updateDoc(userRef, {
      initialized: true,
      migratedFromLocal: false,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export function subscribeWorkspaceSnapshot(
  uid: string,
  firebaseUser: User,
  onChange: (snapshot: WorkspaceSnapshot) => void
): Unsubscribe {
  let profile: UserProfile = {
    id: uid,
    name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Mindgrove Explorer',
    email: firebaseUser.email || '',
    photoURL: firebaseUser.photoURL || '',
    migratedFromLocal: false,
    createdAt: new Date().toISOString(),
  };
  let preferences: WorkspacePreferences = defaultWorkspacePreferences();
  let rawMemories: MemoryItem[] = [];
  let nodes: KnowledgeNodeRecord[] = [];
  let nodeConnections: NodeConnectionRecord[] = [];
  let deadlineSuggestions: DeadlineSuggestion[] = [];
  let tasks: TaskItem[] = [];
  let decisions: DecisionRecord[] = [];

  const emit = () => {
    // Project symmetric connections onto MemoryItem.connections for compatibility with all views
    const connByMem = new Map<string, MemoryItem['connections']>();
    for (const edge of nodeConnections) {
      const addEdge = (sourceId: string, targetId: string) => {
        const arr = connByMem.get(sourceId) || [];
        if (!arr.some((c) => c.targetMemoryId === targetId)) {
          arr.push({
            targetMemoryId: targetId,
            reason: `${edge.relationshipType}${edge.reason ? ` · ${edge.reason}` : ''}`,
            score: edge.score,
            sharedEntities: edge.sharedEntities,
            relationshipType: edge.relationshipType,
          });
        }
        connByMem.set(sourceId, arr);
      };
      addEdge(edge.fromNodeId, edge.toNodeId);
      addEdge(edge.toNodeId, edge.fromNodeId);
    }

    const memories = rawMemories
      .map((m) => ({
        ...m,
        connections: connByMem.get(m.id) || [],
      }))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    onChange({
      user: profile,
      memories,
      nodes: [...nodes].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      nodeConnections: [...nodeConnections].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      deadlineSuggestions: [...deadlineSuggestions].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      tasks: [...tasks].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      decisions: [...decisions].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      preferences,
    });
  };

  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data() as Record<string, unknown>;
          profile = {
            id: uid,
            name: typeof d.name === 'string' && d.name ? d.name : profile.name,
            email: typeof d.email === 'string' && d.email ? d.email : profile.email,
            photoURL: typeof d.photoURL === 'string' ? d.photoURL : profile.photoURL,
            migratedFromLocal: Boolean(d.migratedFromLocal),
            createdAt: readTimestampString(d, profile.createdAt),
          };
          preferences = fromFlatPreferences(d.preferences);
          emit();
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'memories'), where('ownerId', '==', uid)),
      (snap) => {
        rawMemories = snap.docs.map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          return {
            id: docSnap.id,
            title: String(d.title || 'Untitled Memory'),
            category: validCategory(d.category),
            sourceType: (['pdf', 'txt', 'docx', 'note', 'image', 'url', 'youtube'].includes(
              String(d.sourceType)
            )
              ? d.sourceType
              : 'note') as MemorySourceType,
            sourceLabel: String(d.sourceLabel || 'Memory'),
            sourceUrl: typeof d.sourceUrl === 'string' && d.sourceUrl ? d.sourceUrl : undefined,
            mimeType: typeof d.mimeType === 'string' && d.mimeType ? d.mimeType : undefined,
            storagePath:
              typeof d.storagePath === 'string' && d.storagePath ? d.storagePath : undefined,
            downloadUrl:
              typeof d.downloadUrl === 'string' && d.downloadUrl ? d.downloadUrl : undefined,
            fileSize: typeof d.fileSize === 'number' && d.fileSize > 0 ? d.fileSize : undefined,
            fileHash: typeof d.fileHash === 'string' && d.fileHash ? d.fileHash : undefined,
            processingStatus:
              typeof d.processingStatus === 'string'
                ? (d.processingStatus as DocumentProcessingStatus)
                : 'Ready',
            processingError:
              typeof d.processingError === 'string' && d.processingError
                ? d.processingError
                : undefined,
            pageCount: typeof d.pageCount === 'number' ? d.pageCount : undefined,
            unreadablePages: Array.isArray(d.unreadablePages)
              ? d.unreadablePages.map(Number).filter((n) => Number.isFinite(n))
              : undefined,
            chunkCount: typeof d.chunkCount === 'number' ? d.chunkCount : undefined,
            documentIntelligence:
              d.documentIntelligence && typeof d.documentIntelligence === 'object'
                ? (d.documentIntelligence as DocumentIntelligenceSummary)
                : undefined,
            summary: String(d.summary || ''),
            rawContent: String(d.rawContent || ''),
            topics: Array.isArray(d.topics) ? d.topics.map(String) : [],
            people: Array.isArray(d.people) ? d.people.map(String) : [],
            dates: Array.isArray(d.dates) ? d.dates.map(String) : [],
            connections: [],
            hasEmbedding: Boolean(d.hasEmbedding),
            embedding: Array.isArray(d.embedding) ? d.embedding.map(Number) : [],
            createdAt: readTimestampString(d),
            isSeededExample: Boolean(d.isSeededExample),
          };
        });
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/memories`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'nodes'), where('ownerId', '==', uid)),
      (snap) => {
        nodes = snap.docs.map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          return {
            id: docSnap.id,
            title: String(d.title || 'Untitled Node'),
            summary: String(d.summary || ''),
            category: validCategory(d.category),
            tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
            linkedMemoryIds: Array.isArray(d.linkedMemoryIds)
              ? d.linkedMemoryIds.map(String)
              : [],
            sourceLabel: String(d.sourceLabel || 'Knowledge Node'),
            createdAt: readTimestampString(d),
          };
        });
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/nodes`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'connections'), where('ownerId', '==', uid)),
      (snap) => {
        nodeConnections = snap.docs.map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          return {
            id: docSnap.id,
            fromNodeId: String(d.fromNodeId || ''),
            toNodeId: String(d.toNodeId || ''),
            relationshipType: validRelationshipType(d.relationshipType),
            reason: String(d.reason || ''),
            sharedEntities: Array.isArray(d.sharedEntities)
              ? d.sharedEntities.map(String)
              : [],
            score: Number(d.score) || 0,
            isAiGenerated: Boolean(d.isAiGenerated),
            createdAt: readTimestampString(d),
          };
        });
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/connections`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'deadlines'), where('ownerId', '==', uid)),
      (snap) => {
        deadlineSuggestions = snap.docs.map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const conf =
            d.confidence === 'high' || d.confidence === 'low' ? d.confidence : 'medium';
          const status =
            d.status === 'approved' || d.status === 'dismissed' ? d.status : 'pending';
          return {
            id: docSnap.id,
            title: String(d.title || ''),
            dueDate: typeof d.dueDate === 'string' && d.dueDate ? d.dueDate : null,
            rawDateText: String(d.rawDateText || ''),
            sourceMemoryId: String(d.sourceMemoryId || ''),
            sourceTitle: String(d.sourceTitle || ''),
            contextQuote: String(d.contextQuote || ''),
            confidence: conf,
            isAmbiguous: Boolean(d.isAmbiguous),
            ambiguityNote:
              typeof d.ambiguityNote === 'string' && d.ambiguityNote
                ? d.ambiguityNote
                : undefined,
            status,
            createdAt: readTimestampString(d),
          };
        });
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/deadlines`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'tasks'), where('ownerId', '==', uid)),
      (snap) => {
        tasks = snap.docs.map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const priority: TaskPriority =
            d.priority === 'Critical' ||
            d.priority === 'High' ||
            d.priority === 'Medium' ||
            d.priority === 'Low'
              ? d.priority
              : 'Medium';
          return {
            id: docSnap.id,
            title: String(d.title || ''),
            description: String(d.description || ''),
            category: validCategory(d.category),
            priority,
            dueDate: typeof d.dueDate === 'string' && d.dueDate ? d.dueDate : null,
            completed: Boolean(d.completed),
            completedAt:
              typeof d.completedAt === 'string' && d.completedAt ? d.completedAt : null,
            sourceMemoryId:
              typeof d.sourceMemoryId === 'string' && d.sourceMemoryId ? d.sourceMemoryId : null,
            sourceLabel:
              typeof d.sourceLabel === 'string' && d.sourceLabel ? d.sourceLabel : undefined,
            createdAt: readTimestampString(d),
          };
        });
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/tasks`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'decisions'), where('ownerId', '==', uid)),
      (snap) => {
        decisions = snap.docs.map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          return {
            id: docSnap.id,
            title: String(d.title || ''),
            context: String(d.context || ''),
            priorities: Array.isArray(d.priorities) ? d.priorities.map(String) : [],
            options: Array.isArray(d.options) ? d.options.map(String) : [],
            usedMemoryIds: Array.isArray(d.usedMemoryIds) ? d.usedMemoryIds.map(String) : [],
            usedMemoryTitles: Array.isArray(d.usedMemoryTitles)
              ? d.usedMemoryTitles.map(String)
              : [],
            recommendedOption: String(d.recommendedOption || ''),
            rationale: String(d.rationale || ''),
            optionBreakdown: Array.isArray(d.optionBreakdown)
              ? (d.optionBreakdown as DecisionRecord['optionBreakdown'])
              : [],
            uncertaintiesAndTradeoffs: Array.isArray(d.uncertaintiesAndTradeoffs)
              ? d.uncertaintiesAndTradeoffs.map(String)
              : [],
            createdAt: readTimestampString(d),
          };
        });
        emit();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/decisions`)
    )
  );

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

// --- Storage Operations ---

const DOCX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;

export function resolveSupportedFileContentType(file: File): string {
  const name = (file.name || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'application/pdf';
  if (mime === DOCX_CONTENT_TYPE || name.endsWith('.docx')) return DOCX_CONTENT_TYPE;
  if (mime === 'text/markdown' || name.endsWith('.md')) return 'text/markdown';
  if (mime === 'text/plain' || name.endsWith('.txt')) return 'text/plain';
  if (mime === 'image/png' || name.endsWith('.png')) return 'image/png';
  if (mime === 'image/jpeg' || name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (mime === 'image/webp' || name.endsWith('.webp')) return 'image/webp';
  if (mime.startsWith('image/')) return mime;

  throw new Error(
    `Unsupported file format "${file.name || mime}". Supported types: PDF, DOCX, TXT, MD, PNG, JPG, WEBP.`
  );
}

function formatStorageUploadError(err: unknown): Error {
  const code = (err as { code?: string })?.code || '';
  if (code === 'storage/unauthorized') {
    return new Error(
      'Firebase Storage denied upload permissions. Publish storage.rules in Firebase Console > Storage > Rules and retry.'
    );
  }
  if (code === 'storage/unauthenticated') {
    return new Error('Your session expired. Please sign in again and retry.');
  }
  if (code === 'storage/retry-limit-exceeded') {
    return new Error(
      'Firebase Storage upload timed out (check Firebase Storage initialization, CORS settings, or network connection) and retry.'
    );
  }
  if (code === 'storage/quota-exceeded') {
    return new Error('Firebase Storage quota exceeded for this project.');
  }
  if (code === 'storage/canceled') {
    return new Error('File upload timed out or was canceled. Please check Storage rules/CORS and retry.');
  }
  return err instanceof Error
    ? new Error(`File upload to Firebase Storage failed: ${err.message}`)
    : new Error('File upload to Firebase Storage failed.');
}

export async function uploadMemoryAttachment(
  uid: string,
  memoryId: string,
  file: File,
  onProgress?: (percent: number) => void,
  timeoutMs = 22000
): Promise<{ storagePath: string; downloadUrl: string; fileSize: number }> {
  const contentType = resolveSupportedFileContentType(file);
  if (file.size <= 0) {
    throw new Error('The selected file is empty (0 bytes).');
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new Error('File exceeds the 10 MB maximum upload size.');
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'attachment';
  const storagePath = `users/${uid}/memories/${memoryId}/${safeName}`;
  const storageRef = ref(storage, storagePath);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, { contentType });
    let settled = false;
    let lastProgressAt = Date.now();

    const finish = (err?: unknown) => {
      if (settled) return;
      settled = true;
      clearInterval(stallTimer);
      if (err) reject(err);
      else resolve();
    };

    const stallTimer = setInterval(() => {
      if (Date.now() - lastProgressAt >= timeoutMs) {
        try {
          task.cancel();
        } catch {
          // Ignore cancel error
        }
        finish(
          new Error(
            'Upload timed out waiting for Firebase Storage. Verify Firebase Storage is enabled in Firebase Console with storage.rules published and retry.'
          )
        );
      }
    }, 1000);

    task.on(
      'state_changed',
      (snapshot) => {
        lastProgressAt = Date.now();
        if (snapshot.totalBytes > 0 && onProgress) {
          const pct = Math.min(
            100,
            Math.max(0, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100))
          );
          onProgress(pct);
        }
      },
      (err) => {
        finish(formatStorageUploadError(err));
      },
      () => {
        if (onProgress) onProgress(100);
        finish();
      }
    );
  });

  const downloadUrl = await Promise.race([
    getDownloadURL(storageRef),
    new Promise<string>((_resolve, reject) =>
      setTimeout(
        () => reject(new Error('Timed out retrieving uploaded file URL from Firebase Storage.')),
        10000
      )
    ),
  ]);

  return {
    storagePath,
    downloadUrl,
    fileSize: file.size,
  };
}

let storageAvailabilityCache: { value: boolean; checkedAt: number } | null = null;

export async function isFirebaseStorageAvailable(): Promise<boolean> {
  if (!firebaseConfig.storageBucket) return false;
  if (
    storageAvailabilityCache &&
    Date.now() - storageAvailabilityCache.checkedAt < 120000
  ) {
    return storageAvailabilityCache.value;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2200);
  try {
    const res = await fetch(
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(firebaseConfig.storageBucket)}/o?maxResults=1`,
      { method: 'GET', signal: controller.signal }
    );
    const available = res.status !== 404;
    storageAvailabilityCache = { value: available, checkedAt: Date.now() };
    return available;
  } catch {
    storageAvailabilityCache = { value: false, checkedAt: Date.now() };
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function deleteMemoryAttachment(storagePath?: string): Promise<void> {
  if (!storagePath || storagePath.startsWith('server://')) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== 'storage/object-not-found') {
      console.warn('Storage attachment cleanup warning:', err);
    }
  }
}

// --- Firestore Write Operations ---

export async function updateUserNameInFirestore(uid: string, name: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      name: name.trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updatePreferencesInFirestore(
  uid: string,
  preferences: WorkspacePreferences
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferences: toFlatPreferences(preferences),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchAllUserChunksFromFirestore(
  uid: string
): Promise<DocumentChunkRecord[]> {
  const snap = await getDocs(
    query(collection(db, 'users', uid, 'chunks'), where('ownerId', '==', uid))
  ).catch((err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/chunks`));

  return snap.docs
    .map((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      return {
        id: docSnap.id,
        documentId: String(d.documentId || ''),
        ownerId: String(d.ownerId || uid),
        filename: String(d.filename || 'Document'),
        chunkIndex: Number(d.chunkIndex) || 0,
        pageNumber:
          typeof d.pageNumber === 'number' && Number.isFinite(d.pageNumber)
            ? d.pageNumber
            : null,
        sectionHeading: String(d.sectionHeading || 'General'),
        text: String(d.text || ''),
        tokenEstimate: Number(d.tokenEstimate) || 0,
        hasEmbedding: Boolean(d.hasEmbedding),
        embedding: Array.isArray(d.embedding) ? d.embedding.map(Number) : [],
        createdAt: readTimestampString(d),
      };
    })
    .filter((c) => Boolean(c.documentId) && c.text.trim().length > 0);
}

export async function fetchChunksForDocumentFromFirestore(
  uid: string,
  documentId: string
): Promise<DocumentChunkRecord[]> {
  const all = await fetchAllUserChunksFromFirestore(uid);
  // Strict document-level isolation filter BEFORE sorting or returning
  return all
    .filter((c) => c.documentId === documentId)
    .sort((a, b) => a.chunkIndex - b.chunkIndex);
}

export async function saveMemoryAndConnectionsInFirestore(
  uid: string,
  memory: MemoryItem & { embedding?: number[] },
  connections: NodeConnectionRecord[],
  suggestions: DeadlineSuggestion[],
  chunks: DocumentChunkRecord[] = []
): Promise<void> {
  const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [
    {
      ref: doc(db, 'users', uid, 'memories', memory.id),
      data: buildMemoryFirestoreDoc(uid, memory),
    },
  ];
  for (const conn of connections) {
    ops.push({
      ref: doc(db, 'users', uid, 'connections', conn.id),
      data: buildConnectionFirestoreDoc(uid, conn),
    });
  }
  for (const dl of suggestions) {
    ops.push({
      ref: doc(db, 'users', uid, 'deadlines', dl.id),
      data: buildDeadlineFirestoreDoc(uid, dl),
    });
  }
  for (const chunk of chunks) {
    const cid = sanitizeId(chunk.id, 'chk');
    ops.push({
      ref: doc(db, 'users', uid, 'chunks', cid),
      data: buildChunkFirestoreDoc(uid, { ...chunk, id: cid, documentId: memory.id }),
    });
  }

  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const item of ops.slice(i, i + 400)) {
      batch.set(item.ref, item.data);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/memories/${memory.id}`);
    }
  }
}

export async function saveReprocessedMemoryInFirestore(
  uid: string,
  memory: MemoryItem,
  patch: {
    summary: string;
    processingStatus: DocumentProcessingStatus;
    pageCount: number;
    unreadablePages: number[];
    chunkCount: number;
    documentIntelligence: DocumentIntelligenceSummary;
  },
  chunks: DocumentChunkRecord[]
): Promise<void> {
  const existingChunks = await fetchChunksForDocumentFromFirestore(uid, memory.id).catch(() => []);
  const cleanIntel = sanitizeDocumentIntelligence(patch.documentIntelligence);

  const ops: Array<
    | { type: 'delete'; ref: ReturnType<typeof doc> }
    | { type: 'set'; ref: ReturnType<typeof doc>; data: Record<string, unknown> }
    | { type: 'update'; ref: ReturnType<typeof doc>; data: Record<string, unknown> }
  > = [
    {
      type: 'update',
      ref: doc(db, 'users', uid, 'memories', memory.id),
      data: {
        summary: patch.summary.slice(0, 3000),
        processingStatus: patch.processingStatus,
        pageCount: Math.max(0, patch.pageCount),
        unreadablePages: patch.unreadablePages.slice(0, 150),
        chunkCount: Math.max(0, patch.chunkCount),
        ...(cleanIntel ? { documentIntelligence: cleanIntel } : {}),
        updatedAt: serverTimestamp(),
      },
    },
  ];

  for (const oldChunk of existingChunks) {
    ops.push({ type: 'delete', ref: doc(db, 'users', uid, 'chunks', oldChunk.id) });
  }
  for (const newChunk of chunks) {
    const cid = sanitizeId(newChunk.id, 'chk');
    ops.push({
      type: 'set',
      ref: doc(db, 'users', uid, 'chunks', cid),
      data: buildChunkFirestoreDoc(uid, { ...newChunk, id: cid, documentId: memory.id }),
    });
  }

  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + 400)) {
      if (op.type === 'delete') batch.delete(op.ref);
      else if (op.type === 'set') batch.set(op.ref, op.data);
      else batch.update(op.ref, op.data);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/memories/${memory.id}`);
    }
  }
}

export async function deleteMemoryInFirestore(
  uid: string,
  memory: MemoryItem,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  if (memory.storagePath) {
    await deleteMemoryAttachment(memory.storagePath);
  }
  const docChunks = await fetchChunksForDocumentFromFirestore(uid, memory.id).catch(() => []);
  const ops: Array<
    | { type: 'delete'; ref: ReturnType<typeof doc> }
    | { type: 'update'; ref: ReturnType<typeof doc>; data: Record<string, unknown> }
  > = [{ type: 'delete', ref: doc(db, 'users', uid, 'memories', memory.id) }];

  for (const chunk of docChunks) {
    ops.push({ type: 'delete', ref: doc(db, 'users', uid, 'chunks', chunk.id) });
  }
  for (const conn of snapshot.nodeConnections) {
    if (conn.fromNodeId === memory.id || conn.toNodeId === memory.id) {
      ops.push({ type: 'delete', ref: doc(db, 'users', uid, 'connections', conn.id) });
    }
  }
  for (const dl of snapshot.deadlineSuggestions) {
    if (dl.sourceMemoryId === memory.id) {
      ops.push({ type: 'delete', ref: doc(db, 'users', uid, 'deadlines', dl.id) });
    }
  }
  for (const task of snapshot.tasks) {
    if (task.sourceMemoryId === memory.id) {
      ops.push({
        type: 'update',
        ref: doc(db, 'users', uid, 'tasks', task.id),
        data: {
          sourceMemoryId: null,
          updatedAt: serverTimestamp(),
        },
      });
    }
  }

  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + 400)) {
      if (op.type === 'delete') batch.delete(op.ref);
      else batch.update(op.ref, op.data);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/memories/${memory.id}`);
    }
  }
}

// --- Knowledge Tree Node & Connection CRUD ---

export async function createKnowledgeNodeInFirestore(
  uid: string,
  input: {
    title: string;
    summary: string;
    category: KnowledgeCategory;
    tags: string[];
    linkedMemoryIds?: string[];
    sourceLabel?: string;
  }
): Promise<KnowledgeNodeRecord> {
  const id = generateRecordId('node');
  const nowIso = new Date().toISOString();
  const node: KnowledgeNodeRecord = {
    id,
    title: input.title.trim().slice(0, 200),
    summary: input.summary.trim().slice(0, 3000),
    category: input.category,
    tags: input.tags.map((t) => t.trim()).filter(Boolean).slice(0, 15),
    linkedMemoryIds: (input.linkedMemoryIds || []).slice(0, 20),
    sourceLabel: (input.sourceLabel || 'Custom Knowledge Node').trim().slice(0, 240),
    createdAt: nowIso,
  };
  try {
    await setDoc(doc(db, 'users', uid, 'nodes', id), buildNodeFirestoreDoc(uid, node));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/nodes/${id}`);
  }
  return node;
}

export async function updateKnowledgeNodeInFirestore(
  uid: string,
  nodeId: string,
  patch: {
    title: string;
    summary: string;
    category: KnowledgeCategory;
    tags: string[];
    linkedMemoryIds?: string[];
    sourceLabel?: string;
  }
): Promise<void> {
  const path = `users/${uid}/nodes/${nodeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'nodes', nodeId), {
      title: patch.title.trim().slice(0, 200),
      summary: patch.summary.trim().slice(0, 3000),
      category: patch.category,
      tags: patch.tags.map((t) => t.trim()).filter(Boolean).slice(0, 15),
      ...(patch.linkedMemoryIds !== undefined
        ? { linkedMemoryIds: patch.linkedMemoryIds.slice(0, 20) }
        : {}),
      ...(patch.sourceLabel !== undefined
        ? { sourceLabel: patch.sourceLabel.trim().slice(0, 240) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateMemoryMetadataInFirestore(
  uid: string,
  memoryId: string,
  patch: {
    title: string;
    summary: string;
    category: KnowledgeCategory;
    topics: string[];
    people?: string[];
  }
): Promise<void> {
  const path = `users/${uid}/memories/${memoryId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'memories', memoryId), {
      title: patch.title.trim().slice(0, 200),
      summary: patch.summary.trim().slice(0, 3000),
      category: patch.category,
      topics: patch.topics.map((t) => t.trim()).filter(Boolean).slice(0, 12),
      ...(patch.people !== undefined
        ? { people: patch.people.map((p) => p.trim()).filter(Boolean).slice(0, 12) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteKnowledgeNodeInFirestore(
  uid: string,
  nodeId: string,
  connections: NodeConnectionRecord[]
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', uid, 'nodes', nodeId));
  for (const conn of connections) {
    if (conn.fromNodeId === nodeId || conn.toNodeId === nodeId) {
      batch.delete(doc(db, 'users', uid, 'connections', conn.id));
    }
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/nodes/${nodeId}`);
  }
}

export async function createNodeConnectionInFirestore(
  uid: string,
  input: {
    fromNodeId: string;
    toNodeId: string;
    relationshipType: RelationshipType;
    reason?: string;
    sharedEntities?: string[];
    score?: number;
  },
  existingConnections: NodeConnectionRecord[]
): Promise<NodeConnectionRecord> {
  if (input.fromNodeId === input.toNodeId) {
    throw new Error('Cannot connect a node to itself.');
  }

  const duplicate = existingConnections.some(
    (c) =>
      (c.fromNodeId === input.fromNodeId && c.toNodeId === input.toNodeId) ||
      (c.fromNodeId === input.toNodeId && c.toNodeId === input.fromNodeId)
  );
  if (duplicate) {
    throw new Error('These two nodes are already connected.');
  }

  const id = connectionPairId(input.fromNodeId, input.toNodeId);
  const conn: NodeConnectionRecord = {
    id,
    fromNodeId: input.fromNodeId,
    toNodeId: input.toNodeId,
    relationshipType: input.relationshipType,
    reason: (input.reason || `Linked as "${input.relationshipType}"`).trim().slice(0, 500),
    sharedEntities: (input.sharedEntities || []).slice(0, 10),
    score: input.score ?? 0.92,
    isAiGenerated: false,
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(
      doc(db, 'users', uid, 'connections', id),
      buildConnectionFirestoreDoc(uid, conn)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/connections/${id}`);
  }
  return conn;
}

export async function deleteNodeConnectionInFirestore(
  uid: string,
  connectionId: string
): Promise<void> {
  const path = `users/${uid}/connections/${connectionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'connections', connectionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Deadlines, Tasks & Decisions ---

export async function resolveDeadlineInFirestore(
  uid: string,
  suggestion: DeadlineSuggestion,
  memories: MemoryItem[],
  payload: {
    action: 'approve' | 'dismiss';
    title?: string;
    dueDate?: string | null;
    priority?: TaskPriority;
  }
): Promise<void> {
  const dlRef = doc(db, 'users', uid, 'deadlines', suggestion.id);

  if (payload.action === 'dismiss') {
    try {
      await updateDoc(dlRef, {
        status: 'dismissed',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/deadlines/${suggestion.id}`);
    }
    return;
  }

  const resolvedTitle = (payload.title || suggestion.title).trim().slice(0, 200);
  const resolvedDue = payload.dueDate !== undefined ? payload.dueDate : suggestion.dueDate;
  const sourceMemory = memories.find((m) => m.id === suggestion.sourceMemoryId);
  const validPriority: TaskPriority =
    payload.priority === 'Critical' || payload.priority === 'High' || payload.priority === 'Low'
      ? payload.priority
      : 'High';

  const newTask: TaskItem = {
    id: generateRecordId('tsk'),
    title: resolvedTitle,
    description: `Detected from "${suggestion.sourceTitle}": "${suggestion.contextQuote}"`,
    category: sourceMemory?.category || 'Tasks',
    priority: validPriority,
    dueDate: resolvedDue || null,
    completed: false,
    completedAt: null,
    sourceMemoryId: suggestion.sourceMemoryId,
    sourceLabel: suggestion.sourceTitle,
    createdAt: new Date().toISOString(),
  };

  const batch = writeBatch(db);
  batch.update(dlRef, {
    status: 'approved',
    title: resolvedTitle,
    dueDate: resolvedDue || null,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', uid, 'tasks', newTask.id), buildTaskFirestoreDoc(uid, newTask));

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/deadlines/${suggestion.id}`);
  }
}

export async function createTaskInFirestore(
  uid: string,
  payload: {
    title: string;
    description?: string;
    category?: KnowledgeCategory;
    priority?: TaskPriority;
    dueDate?: string | null;
    sourceMemoryId?: string | null;
  },
  memories: MemoryItem[]
): Promise<void> {
  const linkedMem = payload.sourceMemoryId
    ? memories.find((m) => m.id === payload.sourceMemoryId)
    : undefined;
  const parsedDue =
    payload.dueDate && !Number.isNaN(new Date(payload.dueDate).getTime())
      ? new Date(payload.dueDate).toISOString()
      : null;

  const newTask: TaskItem = {
    id: generateRecordId('tsk'),
    title: payload.title.trim().slice(0, 200),
    description: (payload.description || '').trim().slice(0, 1200),
    category: payload.category || 'Tasks',
    priority: payload.priority || 'Medium',
    dueDate: parsedDue,
    completed: false,
    completedAt: null,
    sourceMemoryId: linkedMem?.id || null,
    sourceLabel: linkedMem?.title || '',
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'tasks', newTask.id), buildTaskFirestoreDoc(uid, newTask));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/tasks/${newTask.id}`);
  }
}

export async function updateTaskInFirestore(
  uid: string,
  taskId: string,
  patch: Partial<TaskItem>
): Promise<void> {
  const updateBody: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.completed === 'boolean') {
    updateBody.completed = patch.completed;
    updateBody.completedAt = patch.completed ? new Date().toISOString() : null;
  } else {
    if (typeof patch.title === 'string' && patch.title.trim().length >= 2) {
      updateBody.title = patch.title.trim().slice(0, 200);
    }
    if (typeof patch.description === 'string') {
      updateBody.description = patch.description.trim().slice(0, 1200);
    }
    if (patch.priority) updateBody.priority = patch.priority;
    if (patch.category) updateBody.category = patch.category;
    if (patch.dueDate !== undefined) {
      updateBody.dueDate =
        patch.dueDate && !Number.isNaN(new Date(patch.dueDate).getTime())
          ? new Date(patch.dueDate).toISOString()
          : null;
    }
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'tasks', taskId), updateBody);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/tasks/${taskId}`);
  }
}

export async function deleteTaskInFirestore(uid: string, taskId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/tasks/${taskId}`);
  }
}

export async function saveDecisionInFirestore(
  uid: string,
  record: DecisionRecord
): Promise<void> {
  try {
    await setDoc(
      doc(db, 'users', uid, 'decisions', record.id),
      buildDecisionFirestoreDoc(uid, record)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/decisions/${record.id}`);
  }
}

export async function deleteDecisionInFirestore(
  uid: string,
  decisionId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'decisions', decisionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/decisions/${decisionId}`);
  }
}
