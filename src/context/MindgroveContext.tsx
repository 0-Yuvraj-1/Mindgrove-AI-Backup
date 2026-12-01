import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api, deriveWorkspaceAlerts } from '../lib/api';
import type {
  AppRoute,
  DerivedAlert,
  KnowledgeCategory,
  MemoryItem,
  SearchResultResponse,
  TaskItem,
  TaskPriority,
  UserProfile,
  WorkspacePreferences,
  WorkspaceSnapshot,
} from '../types/mindgrove';

interface ConfirmRequest {
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

interface MindgroveContextValue {
  user: UserProfile | null;
  authLoading: boolean;
  workspace: WorkspaceSnapshot | null;
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  recentNodeId: string | null;
  viewingMemoryId: string | null;
  setViewingMemoryId: (id: string | null) => void;
  quickCaptureOpen: boolean;
  setQuickCaptureOpen: (open: boolean) => void;
  geminiConfigured: boolean;
  alerts: DerivedAlert[];
  unreadAlertCount: number;
  lastSearchResult: SearchResultResponse | null;
  confirmRequest: ConfirmRequest | null;
  requestConfirm: (req: ConfirmRequest) => void;
  closeConfirm: () => void;
  toast: { message: string; tone: 'info' | 'success' | 'danger' } | null;
  showToast: (message: string, tone?: 'info' | 'success' | 'danger') => void;

  login: (email: string, password: string) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string,
    seedStarterKnowledge: boolean
  ) => Promise<void>;
  logout: () => Promise<void>;

  ingestText: (payload: {
    title?: string;
    content: string;
    sourceLabel?: string;
    category?: KnowledgeCategory;
  }) => Promise<MemoryItem>;
  ingestUrl: (payload: { url: string; mode?: 'web' | 'youtube' }) => Promise<MemoryItem>;
  ingestFile: (file: File) => Promise<MemoryItem>;
  deleteMemory: (id: string) => Promise<void>;

  runSearch: (query: string) => Promise<SearchResultResponse>;
  resolveDeadline: (
    id: string,
    payload: {
      action: 'approve' | 'dismiss';
      title?: string;
      dueDate?: string | null;
      priority?: TaskPriority;
    }
  ) => Promise<void>;
  createTask: (payload: {
    title: string;
    description?: string;
    category?: KnowledgeCategory;
    priority?: TaskPriority;
    dueDate?: string | null;
    sourceMemoryId?: string | null;
  }) => Promise<void>;
  updateTask: (id: string, payload: Partial<TaskItem>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;

  analyzeDecision: (payload: {
    title: string;
    context: string;
    priorities: string[];
    options: string[];
    useMemories: boolean;
  }) => Promise<void>;
  deleteDecision: (id: string) => Promise<void>;

  updatePreferences: (payload: Partial<WorkspacePreferences>) => Promise<void>;
  updateAccountName: (name: string) => Promise<void>;
  markAlertRead: (alertId: string) => Promise<void>;
  dismissAlert: (alertId: string) => Promise<void>;
  markAllAlertsRead: () => Promise<void>;
  focusMemoryOnTree: (memoryId: string) => void;
}

const MindgroveContext = createContext<MindgroveContextValue | null>(null);

export const MindgroveProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [route, setRoute] = useState<AppRoute>('knowledge-tree');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [recentNodeId, setRecentNodeId] = useState<string | null>(null);
  const [viewingMemoryId, setViewingMemoryId] = useState<string | null>(null);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [lastSearchResult, setLastSearchResult] = useState<SearchResultResponse | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'info' | 'success' | 'danger';
  } | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'info' | 'success' | 'danger' = 'info') => {
      setToast({ message, tone });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const health = await api.health();
        if (active) setGeminiConfigured(health.geminiConfigured);
      } catch {
        // Ignore transient health check error
      }
      try {
        const snap = await api.getWorkspace();
        if (active) {
          setWorkspace(snap);
          setRoute('knowledge-tree');
        }
      } catch {
        if (active) {
          setWorkspace(null);
          setRoute('welcome');
        }
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const snap = await api.login({ email, password });
      setWorkspace(snap);
      setSelectedNodeId(null);
      setRoute('knowledge-tree');
      showToast(`Welcome back to Mindgrove, ${snap.user.name}.`, 'success');
    },
    [showToast]
  );

  const register = useCallback(
    async (
      name: string,
      email: string,
      password: string,
      seedStarterKnowledge: boolean
    ) => {
      const snap = await api.register({ name, email, password, seedStarterKnowledge });
      setWorkspace(snap);
      setSelectedNodeId(null);
      setRoute('knowledge-tree');
      showToast('Your Mindgrove knowledge network is ready.', 'success');
    },
    [showToast]
  );

  const logout = useCallback(async () => {
    await api.logout();
    setWorkspace(null);
    setSelectedNodeId(null);
    setLastSearchResult(null);
    setRoute('welcome');
  }, []);

  const handleIngestSuccess = useCallback(
    (res: {
      memory: MemoryItem;
      createdSuggestions: WorkspaceSnapshot['deadlineSuggestions'];
      snapshot: WorkspaceSnapshot;
    }) => {
      setWorkspace(res.snapshot);
      setRecentNodeId(res.memory.id);
      setSelectedNodeId(res.memory.id);
      setTimeout(() => {
        setRecentNodeId((prev) => (prev === res.memory.id ? null : prev));
      }, 4500);
      const dlCount = res.createdSuggestions.length;
      showToast(
        dlCount > 0
          ? `Rooted "${res.memory.title}" (${dlCount} deadline suggestion${dlCount === 1 ? '' : 's'} detected).`
          : `Rooted "${res.memory.title}" into ${res.memory.category}.`,
        'success'
      );
      return res.memory;
    },
    [showToast]
  );

  const ingestText = useCallback(
    async (payload: {
      title?: string;
      content: string;
      sourceLabel?: string;
      category?: KnowledgeCategory;
    }) => {
      const res = await api.ingestText(payload);
      return handleIngestSuccess(res);
    },
    [handleIngestSuccess]
  );

  const ingestUrl = useCallback(
    async (payload: { url: string; mode?: 'web' | 'youtube' }) => {
      const res = await api.ingestUrl(payload);
      return handleIngestSuccess(res);
    },
    [handleIngestSuccess]
  );

  const ingestFile = useCallback(
    async (file: File) => {
      const res = await api.ingestFile(file);
      return handleIngestSuccess(res);
    },
    [handleIngestSuccess]
  );

  const deleteMemory = useCallback(
    async (id: string) => {
      const snap = await api.deleteMemory(id);
      setWorkspace(snap);
      setSelectedNodeId((prev) => (prev === id ? null : prev));
      setViewingMemoryId((prev) => (prev === id ? null : prev));
      showToast('Memory removed from your knowledge network.', 'info');
    },
    [showToast]
  );

  const runSearch = useCallback(async (query: string) => {
    const res = await api.searchKnowledge(query);
    setLastSearchResult(res);
    return res;
  }, []);

  const resolveDeadline = useCallback(
    async (
      id: string,
      payload: {
        action: 'approve' | 'dismiss';
        title?: string;
        dueDate?: string | null;
        priority?: TaskPriority;
      }
    ) => {
      const snap = await api.resolveDeadline(id, payload);
      setWorkspace(snap);
      showToast(
        payload.action === 'approve'
          ? 'Deadline confirmed and added to Task Manager.'
          : 'Deadline suggestion dismissed.',
        payload.action === 'approve' ? 'success' : 'info'
      );
    },
    [showToast]
  );

  const createTask = useCallback(
    async (payload: {
      title: string;
      description?: string;
      category?: KnowledgeCategory;
      priority?: TaskPriority;
      dueDate?: string | null;
      sourceMemoryId?: string | null;
    }) => {
      const snap = await api.createTask(payload);
      setWorkspace(snap);
      showToast('Task added.', 'success');
    },
    [showToast]
  );

  const updateTask = useCallback(async (id: string, payload: Partial<TaskItem>) => {
    const snap = await api.updateTask(id, payload);
    setWorkspace(snap);
  }, []);

  const deleteTask = useCallback(
    async (id: string) => {
      const snap = await api.deleteTask(id);
      setWorkspace(snap);
      showToast('Task deleted.', 'info');
    },
    [showToast]
  );

  const analyzeDecision = useCallback(
    async (payload: {
      title: string;
      context: string;
      priorities: string[];
      options: string[];
      useMemories: boolean;
    }) => {
      const res = await api.analyzeDecision(payload);
      setWorkspace(res.snapshot);
      showToast('Decision analysis complete.', 'success');
    },
    [showToast]
  );

  const deleteDecision = useCallback(
    async (id: string) => {
      const snap = await api.deleteDecision(id);
      setWorkspace(snap);
      showToast('Decision record deleted.', 'info');
    },
    [showToast]
  );

  const updatePreferences = useCallback(async (payload: Partial<WorkspacePreferences>) => {
    const res = await api.updatePreferences(payload);
    setWorkspace((prev) => (prev ? { ...prev, preferences: res.preferences } : prev));
  }, []);

  const updateAccountName = useCallback(
    async (name: string) => {
      const res = await api.updateAccountName(name);
      setWorkspace((prev) => (prev ? { ...prev, user: res.user } : prev));
      showToast('Profile name updated.', 'success');
    },
    [showToast]
  );

  const alerts = useMemo(() => {
    if (!workspace) return [];
    return deriveWorkspaceAlerts(workspace);
  }, [workspace]);

  const unreadAlertCount = useMemo(
    () => alerts.filter((a) => !a.read).length,
    [alerts]
  );

  const markAlertRead = useCallback(
    async (alertId: string) => {
      if (!workspace) return;
      const next = Array.from(new Set([...workspace.preferences.readAlertIds, alertId]));
      await updatePreferences({ readAlertIds: next });
    },
    [workspace, updatePreferences]
  );

  const dismissAlert = useCallback(
    async (alertId: string) => {
      if (!workspace) return;
      const next = Array.from(new Set([...workspace.preferences.dismissedAlertIds, alertId]));
      await updatePreferences({ dismissedAlertIds: next });
    },
    [workspace, updatePreferences]
  );

  const markAllAlertsRead = useCallback(async () => {
    if (!workspace) return;
    const next = Array.from(
      new Set([...workspace.preferences.readAlertIds, ...alerts.map((a) => a.id)])
    );
    await updatePreferences({ readAlertIds: next });
  }, [workspace, alerts, updatePreferences]);

  const focusMemoryOnTree = useCallback((memoryId: string) => {
    setSelectedNodeId(memoryId);
    setRoute('knowledge-tree');
  }, []);

  const value: MindgroveContextValue = {
    user: workspace?.user ?? null,
    authLoading,
    workspace,
    route,
    setRoute,
    selectedNodeId,
    setSelectedNodeId,
    recentNodeId,
    viewingMemoryId,
    setViewingMemoryId,
    quickCaptureOpen,
    setQuickCaptureOpen,
    geminiConfigured,
    alerts,
    unreadAlertCount,
    lastSearchResult,
    confirmRequest,
    requestConfirm: setConfirmRequest,
    closeConfirm: () => setConfirmRequest(null),
    toast,
    showToast,
    login,
    register,
    logout,
    ingestText,
    ingestUrl,
    ingestFile,
    deleteMemory,
    runSearch,
    resolveDeadline,
    createTask,
    updateTask,
    deleteTask,
    analyzeDecision,
    deleteDecision,
    updatePreferences,
    updateAccountName,
    markAlertRead,
    dismissAlert,
    markAllAlertsRead,
    focusMemoryOnTree,
  };

  return <MindgroveContext.Provider value={value}>{children}</MindgroveContext.Provider>;
};

export function useMindgrove(): MindgroveContextValue {
  const ctx = useContext(MindgroveContext);
  if (!ctx) throw new Error('useMindgrove must be used within MindgroveProvider');
  return ctx;
}
