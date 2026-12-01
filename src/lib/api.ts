import type {
  DerivedAlert,
  KnowledgeCategory,
  SearchResultResponse,
  TaskItem,
  TaskPriority,
  UserProfile,
  WorkspacePreferences,
  WorkspaceSnapshot,
} from '../types/mindgrove';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options?.headers || {}),
    },
  });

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

export const api = {
  health: () =>
    requestJson<{
      ok: boolean;
      geminiConfigured: boolean;
      firebaseConfigured: boolean;
      googleWorkspaceConfigured: boolean;
    }>('/api/health'),

  me: () => requestJson<{ user: UserProfile }>('/api/auth/me'),

  register: (payload: {
    name: string;
    email: string;
    password: string;
    seedStarterKnowledge: boolean;
  }) =>
    requestJson<WorkspaceSnapshot>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<WorkspaceSnapshot>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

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

  ingestText: (payload: {
    title?: string;
    content: string;
    sourceLabel?: string;
    category?: KnowledgeCategory;
  }) =>
    requestJson<{
      memory: WorkspaceSnapshot['memories'][number];
      createdSuggestions: WorkspaceSnapshot['deadlineSuggestions'];
      snapshot: WorkspaceSnapshot;
    }>('/api/memories/ingest-text', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  ingestUrl: (payload: { url: string; mode?: 'web' | 'youtube' }) =>
    requestJson<{
      memory: WorkspaceSnapshot['memories'][number];
      createdSuggestions: WorkspaceSnapshot['deadlineSuggestions'];
      snapshot: WorkspaceSnapshot;
    }>('/api/memories/ingest-url', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  ingestFile: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return requestJson<{
      memory: WorkspaceSnapshot['memories'][number];
      createdSuggestions: WorkspaceSnapshot['deadlineSuggestions'];
      snapshot: WorkspaceSnapshot;
    }>('/api/memories/ingest-file', {
      method: 'POST',
      body: formData,
    });
  },

  deleteMemory: (memoryId: string) =>
    requestJson<WorkspaceSnapshot>(`/api/memories/${encodeURIComponent(memoryId)}`, {
      method: 'DELETE',
    }),

  searchKnowledge: (query: string) =>
    requestJson<SearchResultResponse>('/api/search', {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),

  resolveDeadline: (
    id: string,
    payload: {
      action: 'approve' | 'dismiss';
      title?: string;
      dueDate?: string | null;
      priority?: TaskPriority;
    }
  ) =>
    requestJson<WorkspaceSnapshot>(`/api/deadlines/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createTask: (payload: {
    title: string;
    description?: string;
    category?: KnowledgeCategory;
    priority?: TaskPriority;
    dueDate?: string | null;
    sourceMemoryId?: string | null;
  }) =>
    requestJson<WorkspaceSnapshot>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTask: (id: string, payload: Partial<TaskItem>) =>
    requestJson<WorkspaceSnapshot>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteTask: (id: string) =>
    requestJson<WorkspaceSnapshot>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  analyzeDecision: (payload: {
    title: string;
    context: string;
    priorities: string[];
    options: string[];
    useMemories: boolean;
  }) =>
    requestJson<{
      decision: WorkspaceSnapshot['decisions'][number];
      snapshot: WorkspaceSnapshot;
    }>('/api/decisions/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteDecision: (id: string) =>
    requestJson<WorkspaceSnapshot>(`/api/decisions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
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
