import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DeadlineSuggestion,
  DecisionRecord,
  MemoryItem,
  TaskItem,
  UserProfile,
  WorkspacePreferences,
  WorkspaceSnapshot,
} from '../src/types/mindgrove.ts';
import { isSafeId } from './security.ts';

const DATA_DIR = path.join(process.cwd(), '.mindgrove-data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const WORKSPACES_DIR = path.join(DATA_DIR, 'workspaces');

export interface StoredUserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

export interface StoredMemoryRecord extends MemoryItem {
  embedding: number[];
}

export interface StoredWorkspace {
  memories: StoredMemoryRecord[];
  deadlineSuggestions: DeadlineSuggestion[];
  tasks: TaskItem[];
  decisions: DecisionRecord[];
  preferences: WorkspacePreferences;
}

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  if (!fs.existsSync(WORKSPACES_DIR)) {
    fs.mkdirSync(WORKSPACES_DIR, { recursive: true, mode: 0o700 });
  }
}

export function listUsers(): StoredUserRecord[] {
  ensureDirectories();
  if (!fs.existsSync(USERS_FILE)) return [];
  try {
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveUsers(users: StoredUserRecord[]): void {
  ensureDirectories();
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), { mode: 0o600 });
}

export function findUserByEmail(email: string): StoredUserRecord | undefined {
  const normalized = email.trim().toLowerCase();
  return listUsers().find((u) => u.email.toLowerCase() === normalized);
}

export function findUserById(userId: string): StoredUserRecord | undefined {
  if (!isSafeId(userId)) return undefined;
  return listUsers().find((u) => u.id === userId);
}

export function createUserRecord(input: {
  name: string;
  email: string;
  passwordHash: string;
  seedStarterKnowledge?: boolean;
}): StoredUserRecord {
  const users = listUsers();
  const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const record: StoredUserRecord = {
    id,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    passwordHash: input.passwordHash,
    createdAt: new Date().toISOString(),
  };
  users.push(record);
  saveUsers(users);
  const initialWorkspace = input.seedStarterKnowledge
    ? createStarterWorkspace()
    : createEmptyWorkspace();
  saveWorkspace(id, initialWorkspace);
  return record;
}

export function updateUserName(userId: string, name: string): UserProfile | null {
  const users = listUsers();
  const target = users.find((u) => u.id === userId);
  if (!target) return null;
  target.name = name.trim();
  saveUsers(users);
  return toUserProfile(target);
}

export function toUserProfile(user: StoredUserRecord): UserProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

function getWorkspacePath(userId: string): string {
  if (!isSafeId(userId)) {
    throw new Error('Invalid user identifier');
  }
  ensureDirectories();
  return path.join(WORKSPACES_DIR, `${userId}.json`);
}

export function defaultPreferences(): WorkspacePreferences {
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

export function createEmptyWorkspace(): StoredWorkspace {
  return {
    memories: [],
    deadlineSuggestions: [],
    tasks: [],
    decisions: [],
    preferences: defaultPreferences(),
  };
}

function createStarterWorkspace(): StoredWorkspace {
  const now = Date.now();
  const iso = (offsetHours: number) => new Date(now + offsetHours * 3600 * 1000).toISOString();

  const mem1: StoredMemoryRecord = {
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
    connections: [
      {
        targetMemoryId: 'mem_seed_research',
        reason: 'Shared collaborator Dr. Maya Lin & overlapping Knowledge Graph concepts',
        score: 0.88,
        sharedEntities: ['Dr. Maya Lin', 'Knowledge Graph'],
      },
      {
        targetMemoryId: 'mem_seed_brief',
        reason: 'Shared focus on Semantic Memory & Retrieval workflows',
        score: 0.81,
        sharedEntities: ['Semantic Memory'],
      },
    ],
    hasEmbedding: false,
    embedding: [],
    createdAt: iso(-48),
    isSeededExample: true,
  };

  const mem2: StoredMemoryRecord = {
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
    connections: [
      {
        targetMemoryId: 'mem_seed_mangrove',
        reason: 'Shared collaborator Dr. Maya Lin & overlapping Knowledge Graph concepts',
        score: 0.88,
        sharedEntities: ['Dr. Maya Lin', 'Knowledge Graph'],
      },
    ],
    hasEmbedding: false,
    embedding: [],
    createdAt: iso(-28),
    isSeededExample: true,
  };

  const mem3: StoredMemoryRecord = {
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
    connections: [
      {
        targetMemoryId: 'mem_seed_mangrove',
        reason: 'Shared focus on Semantic Memory & Citation Integrity',
        score: 0.81,
        sharedEntities: ['Semantic Memory'],
      },
    ],
    hasEmbedding: false,
    embedding: [],
    createdAt: iso(-16),
    isSeededExample: true,
  };

  const mem4: StoredMemoryRecord = {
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
    connections: [
      {
        targetMemoryId: 'mem_seed_mangrove',
        reason: 'Connected via Knowledge Graph architecture',
        score: 0.79,
        sharedEntities: ['Knowledge Graph'],
      },
      {
        targetMemoryId: 'mem_seed_research',
        reason: 'Shared Knowledge Graph milestone alignment',
        score: 0.76,
        sharedEntities: ['Knowledge Graph'],
      },
    ],
    hasEmbedding: false,
    embedding: [],
    createdAt: iso(-8),
    isSeededExample: true,
  };

  const suggestion1: DeadlineSuggestion = {
    id: 'dl_seed_1',
    title: 'Finalize Q4 Knowledge Graph usability evaluation',
    dueDate: iso(44),
    rawDateText: 'Within 48 hours',
    sourceMemoryId: 'mem_seed_research',
    sourceTitle: 'Dr. Maya Lin — Cognitive Retrieval Review',
    contextQuote: 'Target milestone: finalize the Q4 Knowledge Graph usability evaluation by next week.',
    confidence: 'medium',
    isAmbiguous: true,
    ambiguityNote: '"Next week" was interpreted relative to the note timestamp — confirm your preferred date.',
    status: 'pending',
    createdAt: iso(-28),
  };

  const task1: TaskItem = {
    id: 'tsk_seed_1',
    title: 'Ingest your first real PDF, image, note, or webpage into Mindgrove',
    description: 'Try uploading a study PDF, screenshot, or web article in AI Memory to grow a real branch.',
    category: 'Projects',
    priority: 'High',
    dueDate: iso(30),
    completed: false,
    completedAt: null,
    sourceMemoryId: 'mem_seed_project',
    sourceLabel: 'Q4 Knowledge Graph Sprint Plan',
    createdAt: iso(-8),
  };

  return {
    memories: [mem1, mem2, mem3, mem4],
    deadlineSuggestions: [suggestion1],
    tasks: [task1],
    decisions: [],
    preferences: defaultPreferences(),
  };
}

export function loadWorkspace(userId: string): StoredWorkspace {
  const filePath = getWorkspacePath(userId);
  if (!fs.existsSync(filePath)) {
    const empty = createEmptyWorkspace();
    saveWorkspace(userId, empty);
    return empty;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredWorkspace>;
    return {
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
      deadlineSuggestions: Array.isArray(parsed.deadlineSuggestions)
        ? parsed.deadlineSuggestions
        : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      decisions: Array.isArray(parsed.decisions) ? parsed.decisions : [],
      preferences: parsed.preferences
        ? {
            notifications: {
              ...defaultPreferences().notifications,
              ...(parsed.preferences.notifications ?? {}),
            },
            readAlertIds: Array.isArray(parsed.preferences.readAlertIds)
              ? parsed.preferences.readAlertIds
              : [],
            dismissedAlertIds: Array.isArray(parsed.preferences.dismissedAlertIds)
              ? parsed.preferences.dismissedAlertIds
              : [],
          }
        : defaultPreferences(),
    };
  } catch {
    return createEmptyWorkspace();
  }
}

export function saveWorkspace(userId: string, workspace: StoredWorkspace): void {
  const filePath = getWorkspacePath(userId);
  fs.writeFileSync(filePath, JSON.stringify(workspace, null, 2), { mode: 0o600 });
}

export function stripEmbedding(memory: StoredMemoryRecord): MemoryItem {
  const { embedding: _embedding, ...rest } = memory;
  return {
    ...rest,
    hasEmbedding: Array.isArray(memory.embedding) && memory.embedding.length > 0,
  };
}

export function toWorkspaceSnapshot(
  user: StoredUserRecord,
  workspace: StoredWorkspace
): WorkspaceSnapshot {
  return {
    user: toUserProfile(user),
    memories: workspace.memories.map(stripEmbedding),
    nodes: [],
    nodeConnections: [],
    deadlineSuggestions: workspace.deadlineSuggestions,
    tasks: workspace.tasks,
    decisions: workspace.decisions,
    preferences: workspace.preferences,
  };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function lexicalSimilarity(query: string, memory: StoredMemoryRecord): number {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  if (!terms.length) return 0;
  const haystack = [
    memory.title,
    memory.summary,
    memory.rawContent,
    memory.category,
    ...memory.topics,
    ...memory.people,
  ]
    .join(' ')
    .toLowerCase();
  let hits = 0;
  for (const term of terms) {
    if (haystack.includes(term)) hits++;
  }
  return hits / terms.length;
}
