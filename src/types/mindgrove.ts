export type AppRoute =
  | 'knowledge-tree'
  | 'ai-memory'
  | 'smart-deadlines'
  | 'task-manager'
  | 'decisions'
  | 'explore'
  | 'notifications'
  | 'connections'
  | 'settings'
  | 'welcome';

export type KnowledgeCategory =
  | 'Personal knowledge'
  | 'Documents'
  | 'Notes'
  | 'People'
  | 'Events'
  | 'Tasks'
  | 'Ideas'
  | 'Learning'
  | 'Projects';

export const KNOWLEDGE_CATEGORIES: KnowledgeCategory[] = [
  'Personal knowledge',
  'Documents',
  'Notes',
  'People',
  'Events',
  'Tasks',
  'Ideas',
  'Learning',
  'Projects',
];

export type RelationshipType =
  | 'Related to'
  | 'Depends on'
  | 'Part of'
  | 'Inspired by'
  | 'Supports'
  | 'Contradicts';

export const RELATIONSHIP_TYPES: RelationshipType[] = [
  'Related to',
  'Depends on',
  'Part of',
  'Inspired by',
  'Supports',
  'Contradicts',
];

export type MemorySourceType = 'pdf' | 'txt' | 'docx' | 'note' | 'image' | 'url' | 'youtube';

export type UploadStage =
  | 'preparing'
  | 'uploading'
  | 'uploaded'
  | 'analysing'
  | 'extracting'
  | 'creating_nodes'
  | 'saving'
  | 'completed'
  | 'error';

export interface UploadProgressState {
  stage: UploadStage;
  progress: number;
  label: string;
  detail?: string;
  error?: string;
}

export interface RootAttachmentOptions {
  title?: string;
  category?: KnowledgeCategory;
  tags?: string[];
  attachedRootIds?: string[];
  relationshipType?: RelationshipType;
}

export interface MemoryConnection {
  targetMemoryId: string;
  reason: string;
  score: number;
  sharedEntities: string[];
  relationshipType?: RelationshipType;
}

export interface MemoryItem {
  id: string;
  title: string;
  category: KnowledgeCategory;
  sourceType: MemorySourceType;
  sourceLabel: string;
  sourceUrl?: string;
  mimeType?: string;
  storagePath?: string;
  downloadUrl?: string;
  fileSize?: number;
  summary: string;
  rawContent: string;
  topics: string[];
  people: string[];
  dates: string[];
  connections: MemoryConnection[];
  hasEmbedding: boolean;
  embedding?: number[];
  createdAt: string;
  isSeededExample?: boolean;
}

export interface KnowledgeNodeRecord {
  id: string;
  title: string;
  summary: string;
  category: KnowledgeCategory;
  tags: string[];
  linkedMemoryIds: string[];
  sourceLabel: string;
  createdAt: string;
  updatedAt?: string;
}

export interface NodeConnectionRecord {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  relationshipType: RelationshipType;
  reason: string;
  sharedEntities: string[];
  score: number;
  isAiGenerated: boolean;
  createdAt: string;
}

export interface DeadlineSuggestion {
  id: string;
  title: string;
  dueDate: string | null;
  rawDateText: string;
  sourceMemoryId: string;
  sourceTitle: string;
  contextQuote: string;
  confidence: 'high' | 'medium' | 'low';
  isAmbiguous: boolean;
  ambiguityNote?: string;
  status: 'pending' | 'approved' | 'dismissed';
  createdAt: string;
}

export type TaskPriority = 'Critical' | 'High' | 'Medium' | 'Low';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  category: KnowledgeCategory;
  priority: TaskPriority;
  dueDate: string | null;
  completed: boolean;
  completedAt?: string | null;
  sourceMemoryId?: string | null;
  sourceLabel?: string;
  createdAt: string;
}

export interface DecisionOptionAnalysis {
  option: string;
  score: number;
  pros: string[];
  cons: string[];
  riskNote: string;
}

export interface DecisionRecord {
  id: string;
  title: string;
  context: string;
  priorities: string[];
  options: string[];
  usedMemoryIds: string[];
  usedMemoryTitles: string[];
  recommendedOption: string;
  rationale: string;
  optionBreakdown: DecisionOptionAnalysis[];
  uncertaintiesAndTradeoffs: string[];
  createdAt: string;
}

export interface NotificationSettings {
  approachingWindowHours: number;
  showOverdueAlerts: boolean;
  showApproachingAlerts: boolean;
  showSuggestedDeadlines: boolean;
  showMemoryInsights: boolean;
}

export interface WorkspacePreferences {
  notifications: NotificationSettings;
  readAlertIds: string[];
  dismissedAlertIds: string[];
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  photoURL?: string;
  migratedFromLocal?: boolean;
  createdAt: string;
}

export interface WorkspaceSnapshot {
  user: UserProfile;
  memories: MemoryItem[];
  nodes: KnowledgeNodeRecord[];
  nodeConnections: NodeConnectionRecord[];
  deadlineSuggestions: DeadlineSuggestion[];
  tasks: TaskItem[];
  decisions: DecisionRecord[];
  preferences: WorkspacePreferences;
}

export interface SearchCitation {
  memoryId: string;
  title: string;
  category: KnowledgeCategory;
  sourceLabel: string;
  relevanceScore: number;
  excerpt: string;
}

export interface SearchResultResponse {
  query: string;
  answer: string;
  found: boolean;
  citations: SearchCitation[];
  matches: Array<{
    memory: MemoryItem;
    score: number;
  }>;
}

export interface DerivedAlert {
  id: string;
  kind: 'overdue' | 'approaching' | 'deadline_suggestion' | 'memory';
  title: string;
  detail: string;
  severity: 'danger' | 'warning' | 'info' | 'success';
  targetRoute: AppRoute;
  targetId?: string;
  timestamp: string;
  read: boolean;
}
