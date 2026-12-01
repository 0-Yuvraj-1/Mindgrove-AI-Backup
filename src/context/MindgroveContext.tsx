import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { api, deriveWorkspaceAlerts } from '../lib/api';
import {
  auth,
  formatFirebaseAuthError,
  registerWithEmailPassword,
  sendPasswordReset,
  signInWithEmailPassword,
  signInWithGoogle,
  signOutFirebase,
} from '../lib/firebase';
import {
  createKnowledgeNodeInFirestore,
  createNodeConnectionInFirestore,
  createTaskInFirestore,
  deleteDecisionInFirestore,
  deleteKnowledgeNodeInFirestore,
  deleteMemoryAttachment,
  deleteMemoryInFirestore,
  deleteNodeConnectionInFirestore,
  deleteTaskInFirestore,
  ensureUserWorkspaceInitialized,
  fetchAllUserChunksFromFirestore,
  generateRecordId,
  importLegacyWorkspaceToFirestore,
  isFirebaseStorageAvailable,
  MAX_UPLOAD_SIZE_BYTES,
  resolveDeadlineInFirestore,
  resolveSupportedFileContentType,
  saveDecisionInFirestore,
  saveMemoryAndConnectionsInFirestore,
  subscribeWorkspaceSnapshot,
  updateKnowledgeNodeInFirestore,
  updateMemoryMetadataInFirestore,
  updatePreferencesInFirestore,
  updateTaskInFirestore,
  updateUserNameInFirestore,
  uploadMemoryAttachment,
} from '../lib/firestoreStore';
import type {
  AppRoute,
  DerivedAlert,
  DocumentChunkRecord,
  KnowledgeCategory,
  KnowledgeChatMessage,
  KnowledgeConversation,
  KnowledgeConversationTurn,
  KnowledgeNodeRecord,
  MemoryItem,
  NodeConnectionRecord,
  RelationshipType,
  RootAttachmentOptions,
  SearchResultResponse,
  TaskItem,
  TaskPriority,
  UploadProgressState,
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
  firebaseUser: User | null;
  authLoading: boolean;
  authError: string | null;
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
  storageConfigured: boolean;
  alerts: DerivedAlert[];
  unreadAlertCount: number;
  lastSearchResult: SearchResultResponse | null;
  confirmRequest: ConfirmRequest | null;
  requestConfirm: (req: ConfirmRequest) => void;
  closeConfirm: () => void;
  toast: { message: string; tone: 'info' | 'success' | 'danger' } | null;
  showToast: (message: string, tone?: 'info' | 'success' | 'danger') => void;

  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  migrateLegacyLocalAccount: (email: string, password: string) => Promise<{ importedCount: number }>;

  ingestText: (
    payload: RootAttachmentOptions & {
      content: string;
      sourceLabel?: string;
    }
  ) => Promise<MemoryItem>;
  ingestUrl: (
    payload: RootAttachmentOptions & { url: string; mode?: 'web' | 'youtube' }
  ) => Promise<MemoryItem>;
  ingestFile: (
    file: File,
    onProgress?: (progress: UploadProgressState) => void,
    options?: RootAttachmentOptions
  ) => Promise<MemoryItem>;
  deleteMemory: (id: string) => Promise<void>;
  updateMemoryMetadata: (
    memoryId: string,
    patch: {
      title: string;
      summary: string;
      category: KnowledgeCategory;
      topics: string[];
      people?: string[];
    }
  ) => Promise<void>;

  createKnowledgeNode: (payload: {
    title: string;
    summary: string;
    category: KnowledgeCategory;
    tags: string[];
    linkedMemoryIds?: string[];
    sourceLabel?: string;
  }) => Promise<KnowledgeNodeRecord>;
  updateKnowledgeNode: (
    nodeId: string,
    patch: {
      title: string;
      summary: string;
      category: KnowledgeCategory;
      tags: string[];
      linkedMemoryIds?: string[];
      sourceLabel?: string;
    }
  ) => Promise<void>;
  deleteKnowledgeNode: (nodeId: string) => Promise<void>;
  createNodeConnection: (payload: {
    fromNodeId: string;
    toNodeId: string;
    relationshipType: RelationshipType;
    reason?: string;
  }) => Promise<NodeConnectionRecord>;
  deleteNodeConnection: (connectionId: string) => Promise<void>;

  runSearch: (query: string) => Promise<SearchResultResponse>;
  exploreConversations: KnowledgeConversation[];
  activeExploreConversation: KnowledgeConversation | null;
  exploreSearching: boolean;
  exploreError: string | null;
  clearExploreError: () => void;
  startNewExploreConversation: () => void;
  selectExploreConversation: (conversationId: string) => void;
  clearExploreHistory: () => void;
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

const getExploreStorageKey = (uid: string) => `mindgrove_explore_threads_v1:${uid}`;

function sanitizeExploreResultForStorage(res: SearchResultResponse): SearchResultResponse {
  return {
    ...res,
    matches: (res.matches || []).map((m) => ({
      ...m,
      memory: {
        ...m.memory,
        embedding: undefined,
      },
    })),
  };
}

function loadUserExploreConversations(uid: string): KnowledgeConversation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getExploreStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 15) : [];
  } catch {
    return [];
  }
}

function saveUserExploreConversations(uid: string, list: KnowledgeConversation[]): void {
  if (typeof window === 'undefined') return;
  try {
    const compact = list.slice(0, 15).map((conv) => ({
      ...conv,
      messages: conv.messages.slice(-40).map((msg) => ({
        ...msg,
        searchResult: msg.searchResult ? sanitizeExploreResultForStorage(msg.searchResult) : undefined,
      })),
    }));
    window.localStorage.setItem(getExploreStorageKey(uid), JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

const MindgroveContext = createContext<MindgroveContextValue | null>(null);

export const MindgroveProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [route, setRoute] = useState<AppRoute>('knowledge-tree');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [recentNodeId, setRecentNodeId] = useState<string | null>(null);
  const [viewingMemoryId, setViewingMemoryId] = useState<string | null>(null);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [storageConfigured, setStorageConfigured] = useState(true);
  const [lastSearchResult, setLastSearchResult] = useState<SearchResultResponse | null>(null);
  const [exploreConversations, setExploreConversations] = useState<KnowledgeConversation[]>([]);
  const [activeExploreConversationId, setActiveExploreConversationId] = useState<string | null>(null);
  const [exploreSearching, setExploreSearching] = useState(false);
  const [exploreError, setExploreError] = useState<string | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'info' | 'success' | 'danger';
  } | null>(null);

  const workspaceRef = useRef<WorkspaceSnapshot | null>(null);
  workspaceRef.current = workspace;
  const exploreConversationsRef = useRef<KnowledgeConversation[]>([]);
  exploreConversationsRef.current = exploreConversations;
  const activeExploreIdRef = useRef<string | null>(null);
  activeExploreIdRef.current = activeExploreConversationId;
  const exploreSubmittingRef = useRef(false);
  const userChunksCacheRef = useRef<{
    uid: string;
    signature: string;
    chunks: DocumentChunkRecord[];
  } | null>(null);
  const pendingProfileNameRef = useRef<string | null>(null);
  const activeFileUploadRef = useRef(false);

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
        if (active) {
          setGeminiConfigured(health.geminiConfigured);
          setStorageConfigured(Boolean(health.storageConfigured));
        }
      } catch {
        // Ignore transient health check error
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let unsubscribeSnapshot: (() => void) | null = null;
    let active = true;

    const unsubscribeAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }

      if (!active) return;

      if (!fbUser) {
        setFirebaseUser(null);
        setWorkspace(null);
        setSelectedNodeId(null);
        setLastSearchResult(null);
        setExploreConversations([]);
        setActiveExploreConversationId(null);
        setExploreError(null);
        setExploreSearching(false);
        exploreSubmittingRef.current = false;
        userChunksCacheRef.current = null;
        setRoute('welcome');
        setAuthLoading(false);
        return;
      }

      setAuthLoading(true);
      setAuthError(null);
      setFirebaseUser(fbUser);
      userChunksCacheRef.current = null;
      const savedThreads = loadUserExploreConversations(fbUser.uid);
      setExploreConversations(savedThreads);
      const latestThread = savedThreads[0] || null;
      setActiveExploreConversationId(latestThread ? latestThread.id : null);
      const latestResult =
        latestThread?.messages
          .slice()
          .reverse()
          .find((m) => m.role === 'assistant' && m.searchResult)?.searchResult || null;
      setLastSearchResult(latestResult);
      setExploreError(null);

      try {
        const preferredName = pendingProfileNameRef.current || undefined;
        pendingProfileNameRef.current = null;
        await ensureUserWorkspaceInitialized(
          fbUser,
          async () => {
            try {
              const res = await api.exportLegacyByVerifiedEmail();
              return res.found ? res.workspace : null;
            } catch {
              return null;
            }
          },
          preferredName
        );

        if (!active) return;

        unsubscribeSnapshot = subscribeWorkspaceSnapshot(fbUser.uid, fbUser, (snap) => {
          if (!active) return;
          setWorkspace(snap);
          setAuthLoading(false);
        });

        setRoute((prev) => (prev === 'welcome' ? 'knowledge-tree' : prev));
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to initialize your Cloud workspace.';
        setAuthError(msg);
        setAuthLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribeAuth();
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const user = await signInWithGoogle();
      setRoute('knowledge-tree');
      showToast(
        `Welcome to Mindgrove, ${user.displayName || user.email || 'Explorer'}.`,
        'success'
      );
    } catch (err) {
      const message = formatFirebaseAuthError(err);
      setAuthError(message);
      throw new Error(message);
    }
  }, [showToast]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      try {
        const user = await signInWithEmailPassword(email, password);
        setRoute('knowledge-tree');
        showToast(
          `Welcome back to Mindgrove, ${user.displayName || user.email || 'Explorer'}.`,
          'success'
        );
      } catch (err) {
        const message = formatFirebaseAuthError(err);
        setAuthError(message);
        throw new Error(message);
      }
    },
    [showToast]
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      setAuthError(null);
      const trimmedName = name.trim();
      pendingProfileNameRef.current = trimmedName || null;
      try {
        const user = await registerWithEmailPassword(trimmedName, email, password);
        setRoute('knowledge-tree');
        showToast(
          `Welcome to Mindgrove, ${trimmedName || user.email || 'Explorer'}.`,
          'success'
        );
      } catch (err) {
        pendingProfileNameRef.current = null;
        const message = formatFirebaseAuthError(err);
        setAuthError(message);
        throw new Error(message);
      }
    },
    [showToast]
  );

  const resetPassword = useCallback(async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordReset(email);
    } catch (err) {
      const message = formatFirebaseAuthError(err);
      throw new Error(message);
    }
  }, []);

  const logout = useCallback(async () => {
    await signOutFirebase();
    try {
      await api.logout();
    } catch {
      // Ignore legacy cookie clear error
    }
    setWorkspace(null);
    setFirebaseUser(null);
    setSelectedNodeId(null);
    setLastSearchResult(null);
    setRoute('welcome');
  }, []);

  const migrateLegacyLocalAccount = useCallback(
    async (email: string, password: string) => {
      if (!firebaseUser) throw new Error('Sign in first.');
      const res = await api.exportLegacyWithCredentials({ email, password });
      if (!res.found || !res.workspace) {
        throw new Error('No legacy local workspace data was found for that account.');
      }
      const result = await importLegacyWorkspaceToFirestore(firebaseUser.uid, res.workspace);
      showToast(
        result.importedCount > 0
          ? `Safely migrated ${result.importedCount} local item(s) to Cloud Firestore.`
          : 'All items from that legacy account are already present in your Cloud workspace.',
        'success'
      );
      return result;
    },
    [firebaseUser, showToast]
  );

  const requireSignedInUid = useCallback((): string => {
    if (!firebaseUser) {
      throw new Error('Please sign in to continue.');
    }
    return firebaseUser.uid;
  }, [firebaseUser]);

  const pulseRecentNode = useCallback((nodeId: string) => {
    setRecentNodeId(nodeId);
    setSelectedNodeId(nodeId);
    setTimeout(() => {
      setRecentNodeId((prev) => (prev === nodeId ? null : prev));
    }, 4500);
  }, []);

  const ingestText = useCallback(
    async (
      payload: RootAttachmentOptions & {
        content: string;
        sourceLabel?: string;
      }
    ) => {
      const uid = requireSignedInUid();
      const existingMemories = workspaceRef.current?.memories || [];
      const existingNodes = workspaceRef.current?.nodes || [];
      const extracted = await api.extractTextAi({
        ...payload,
        existingMemories,
        existingNodes,
      });

      await saveMemoryAndConnectionsInFirestore(
        uid,
        extracted.memory,
        extracted.createdConnections,
        extracted.createdSuggestions
      );

      pulseRecentNode(extracted.memory.id);
      const dlCount = extracted.createdSuggestions.length;
      const rootCount = extracted.createdConnections.length;
      showToast(
        dlCount > 0
          ? `Rooted "${extracted.memory.title}" (${dlCount} deadline suggestion${dlCount === 1 ? '' : 's'} detected).`
          : `Rooted "${extracted.memory.title}" into ${extracted.memory.category}${rootCount > 0 ? ` (${rootCount} connection${rootCount === 1 ? '' : 's'})` : ''}.`,
        'success'
      );
      return extracted.memory;
    },
    [requireSignedInUid, pulseRecentNode, showToast]
  );

  const ingestUrl = useCallback(
    async (payload: RootAttachmentOptions & { url: string; mode?: 'web' | 'youtube' }) => {
      const uid = requireSignedInUid();
      const existingMemories = workspaceRef.current?.memories || [];
      const existingNodes = workspaceRef.current?.nodes || [];
      const extracted = await api.extractUrlAi({
        ...payload,
        existingMemories,
        existingNodes,
      });

      await saveMemoryAndConnectionsInFirestore(
        uid,
        extracted.memory,
        extracted.createdConnections,
        extracted.createdSuggestions
      );

      pulseRecentNode(extracted.memory.id);
      const dlCount = extracted.createdSuggestions.length;
      const rootCount = extracted.createdConnections.length;
      showToast(
        dlCount > 0
          ? `Rooted "${extracted.memory.title}" (${dlCount} deadline suggestion${dlCount === 1 ? '' : 's'} detected).`
          : `Rooted "${extracted.memory.title}" into ${extracted.memory.category}${rootCount > 0 ? ` (${rootCount} connection${rootCount === 1 ? '' : 's'})` : ''}.`,
        'success'
      );
      return extracted.memory;
    },
    [requireSignedInUid, pulseRecentNode, showToast]
  );

  const ingestFile = useCallback(
    async (
      file: File,
      onProgress?: (progress: UploadProgressState) => void,
      options?: RootAttachmentOptions
    ) => {
      if (activeFileUploadRef.current) {
        throw new Error('Another file upload is already in progress. Please wait for it to finish.');
      }
      activeFileUploadRef.current = true;

      const emitProgress = (state: UploadProgressState) => {
        onProgress?.(state);
      };

      let storageMeta: { storagePath: string; downloadUrl: string; fileSize: number } | null = null;
      let memoryId = '';
      let uid = '';
      try {
        uid = requireSignedInUid();
        const existingMemories = workspaceRef.current?.memories || [];
        const existingNodes = workspaceRef.current?.nodes || [];

        emitProgress({
          stage: 'preparing',
          progress: 8,
          label: 'Preparing file',
          detail: `Validating ${file.name}...`,
        });

        resolveSupportedFileContentType(file);
        if (file.size <= 0) {
          throw new Error('The selected file is empty (0 bytes).');
        }
        if (file.size > MAX_UPLOAD_SIZE_BYTES) {
          throw new Error('File exceeds the 10 MB maximum upload limit.');
        }

        memoryId = generateRecordId('mem');

        emitProgress({
          stage: 'uploading',
          progress: 16,
          label: 'Uploading file',
          detail: 'Checking cloud storage availability...',
        });

        const cloudStorageReady = await isFirebaseStorageAvailable();
        if (cloudStorageReady) {
          try {
            storageMeta = await uploadMemoryAttachment(
              uid,
              memoryId,
              file,
              (pct) => {
                emitProgress({
                  stage: 'uploading',
                  progress: Math.round(16 + pct * 0.3),
                  label: `Uploading file (${pct}%)`,
                  detail: 'Uploading attachment to Firebase Storage...',
                });
              },
              10000
            );
          } catch (storageErr) {
            console.warn(
              'Firebase Storage unavailable or rejected upload; falling back to Mindgrove Attachment Vault:',
              storageErr
            );
            storageMeta = null;
          }
        }

        if (!storageMeta) {
          emitProgress({
            stage: 'uploading',
            progress: 38,
            label: 'Uploading to Mindgrove',
            detail: 'Transferring file to Mindgrove Attachment Vault...',
          });
        } else {
          emitProgress({
            stage: 'uploaded',
            progress: 48,
            label: 'Upload complete',
            detail: 'Attachment stored securely in cloud storage.',
          });
        }

        emitProgress({
          stage: 'analysing',
          progress: 56,
          label: 'Analysing content',
          detail: 'Reading document text and extracting structure...',
        });

        const extracted = await api.extractFileAi({
          file,
          memoryId,
          existingMemories,
          existingNodes,
          hasClientStorage: Boolean(storageMeta),
          title: options?.title,
          category: options?.category,
          tags: options?.tags,
          attachedRootIds: options?.attachedRootIds,
          relationshipType: options?.relationshipType,
        });

        emitProgress({
          stage: 'extracting',
          progress: 74,
          label: 'Extracting knowledge',
          detail: `Extracted "${extracted.memory.title}" (${extracted.memory.topics.length} topics)`,
        });

        emitProgress({
          stage: 'creating_nodes',
          progress: 84,
          label: 'Creating knowledge nodes',
          detail: `Linking ${extracted.createdConnections.length} connection${extracted.createdConnections.length === 1 ? '' : 's'} into your tree...`,
        });

        const memoryWithStorage: MemoryItem = {
          ...extracted.memory,
          id: memoryId,
          storagePath: storageMeta?.storagePath || extracted.memory.storagePath,
          downloadUrl: storageMeta?.downloadUrl || extracted.memory.downloadUrl,
          fileSize: storageMeta?.fileSize || extracted.memory.fileSize || file.size,
        };

        emitProgress({
          stage: 'saving',
          progress: 92,
          label: 'Saving to Mindgrove',
          detail: 'Committing memory, roots, and deadlines to Cloud Firestore...',
        });

        await saveMemoryAndConnectionsInFirestore(
          uid,
          memoryWithStorage,
          extracted.createdConnections,
          extracted.createdSuggestions
        );

        emitProgress({
          stage: 'completed',
          progress: 100,
          label: 'Completed',
          detail: `Rooted "${memoryWithStorage.title}" into ${memoryWithStorage.category}.`,
        });

        pulseRecentNode(memoryWithStorage.id);
        const dlCount = extracted.createdSuggestions.length;
        const rootCount = extracted.createdConnections.length;
        showToast(
          dlCount > 0
            ? `Rooted "${memoryWithStorage.title}" (${dlCount} deadline suggestion${dlCount === 1 ? '' : 's'}).`
            : `Rooted "${memoryWithStorage.title}" into ${memoryWithStorage.category}${rootCount > 0 ? ` (${rootCount} root link${rootCount === 1 ? '' : 's'})` : ''}.`,
          'success'
        );
        return memoryWithStorage;
      } catch (err) {
        if (storageMeta?.storagePath) {
          await deleteMemoryAttachment(storageMeta.storagePath);
        }
        if (memoryId) {
          await api.deleteServerAttachment(memoryId).catch(() => undefined);
        }
        const message = err instanceof Error ? err.message : 'File upload and analysis failed.';
        emitProgress({
          stage: 'error',
          progress: 0,
          label: 'Processing failed',
          error: message,
        });
        throw err;
      } finally {
        activeFileUploadRef.current = false;
      }
    },
    [requireSignedInUid, pulseRecentNode, showToast]
  );

  const deleteMemory = useCallback(
    async (id: string) => {
      const uid = requireSignedInUid();
      const snap = workspaceRef.current;
      if (!snap) return;
      const target = snap.memories.find((m) => m.id === id);
      if (!target) return;

      await deleteMemoryInFirestore(uid, target, snap);
      if (target.storagePath?.startsWith('server://')) {
        await api.deleteServerAttachment(target.id).catch(() => undefined);
      }
      setSelectedNodeId((prev) => (prev === id ? null : prev));
      setViewingMemoryId((prev) => (prev === id ? null : prev));
      showToast('Memory removed from your knowledge network.', 'info');
    },
    [requireSignedInUid, showToast]
  );

  const updateMemoryMetadata = useCallback(
    async (
      memoryId: string,
      patch: {
        title: string;
        summary: string;
        category: KnowledgeCategory;
        topics: string[];
        people?: string[];
      }
    ) => {
      const uid = requireSignedInUid();
      await updateMemoryMetadataInFirestore(uid, memoryId, patch);
      showToast('Memory updated.', 'success');
    },
    [requireSignedInUid, showToast]
  );

  const createKnowledgeNode = useCallback(
    async (payload: {
      title: string;
      summary: string;
      category: KnowledgeCategory;
      tags: string[];
      linkedMemoryIds?: string[];
      sourceLabel?: string;
    }) => {
      const uid = requireSignedInUid();
      const created = await createKnowledgeNodeInFirestore(uid, payload);
      pulseRecentNode(created.id);
      showToast(`Added node "${created.title}" to ${created.category}.`, 'success');
      return created;
    },
    [requireSignedInUid, pulseRecentNode, showToast]
  );

  const updateKnowledgeNode = useCallback(
    async (
      nodeId: string,
      patch: {
        title: string;
        summary: string;
        category: KnowledgeCategory;
        tags: string[];
        linkedMemoryIds?: string[];
        sourceLabel?: string;
      }
    ) => {
      const uid = requireSignedInUid();
      await updateKnowledgeNodeInFirestore(uid, nodeId, patch);
      showToast(`Updated node "${patch.title}".`, 'success');
    },
    [requireSignedInUid, showToast]
  );

  const deleteKnowledgeNode = useCallback(
    async (nodeId: string) => {
      const uid = requireSignedInUid();
      const conns = workspaceRef.current?.nodeConnections || [];
      await deleteKnowledgeNodeInFirestore(uid, nodeId, conns);
      setSelectedNodeId((prev) => (prev === nodeId ? null : prev));
      showToast('Node removed from Knowledge Tree.', 'info');
    },
    [requireSignedInUid, showToast]
  );

  const createNodeConnection = useCallback(
    async (payload: {
      fromNodeId: string;
      toNodeId: string;
      relationshipType: RelationshipType;
      reason?: string;
    }) => {
      const uid = requireSignedInUid();
      const existing = workspaceRef.current?.nodeConnections || [];
      const created = await createNodeConnectionInFirestore(uid, payload, existing);
      showToast(`Connected nodes (${payload.relationshipType}).`, 'success');
      return created;
    },
    [requireSignedInUid, showToast]
  );

  const deleteNodeConnection = useCallback(
    async (connectionId: string) => {
      const uid = requireSignedInUid();
      await deleteNodeConnectionInFirestore(uid, connectionId);
      showToast('Connection removed.', 'info');
    },
    [requireSignedInUid, showToast]
  );

  const activeExploreConversation = useMemo(
    () => exploreConversations.find((c) => c.id === activeExploreConversationId) || null,
    [exploreConversations, activeExploreConversationId]
  );

  const clearExploreError = useCallback(() => {
    setExploreError(null);
  }, []);

  const startNewExploreConversation = useCallback(() => {
    setActiveExploreConversationId(null);
    setLastSearchResult(null);
    setExploreError(null);
  }, []);

  const selectExploreConversation = useCallback((conversationId: string) => {
    const target = exploreConversationsRef.current.find((c) => c.id === conversationId) || null;
    setActiveExploreConversationId(target ? target.id : null);
    const latestResult =
      target?.messages
        .slice()
        .reverse()
        .find((m) => m.role === 'assistant' && m.searchResult)?.searchResult || null;
    setLastSearchResult(latestResult);
    setExploreError(null);
  }, []);

  const clearExploreHistory = useCallback(() => {
    const uid = firebaseUser?.uid;
    setExploreConversations([]);
    setActiveExploreConversationId(null);
    setLastSearchResult(null);
    setExploreError(null);
    if (uid && typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(getExploreStorageKey(uid));
      } catch {
        // Ignore storage errors
      }
    }
    showToast('Knowledge Explorer conversation history cleared.', 'info');
  }, [firebaseUser, showToast]);

  const runSearch = useCallback(
    async (rawQuery: string) => {
      const uid = requireSignedInUid();
      const cleanQuery = rawQuery.trim();
      if (cleanQuery.length < 2) {
        const msg = 'Please enter at least 2 characters to ask Mindgrove.';
        setExploreError(msg);
        throw new Error(msg);
      }

      if (exploreSubmittingRef.current) {
        throw new Error('A Knowledge Explorer request is already in progress.');
      }

      exploreSubmittingRef.current = true;
      setExploreSearching(true);
      setExploreError(null);

      const nowIso = new Date().toISOString();
      const existingList = exploreConversationsRef.current;
      let targetConv = activeExploreIdRef.current
        ? existingList.find((c) => c.id === activeExploreIdRef.current) || null
        : null;

      const priorHistory: KnowledgeConversationTurn[] = (targetConv?.messages || [])
        .filter((m) => !m.error)
        .slice(-12)
        .map((m) => ({
          role: m.role,
          content: m.content,
          citedSourceIds: m.searchResult?.citations?.map((c) => c.memoryId).filter(Boolean),
        }));

      const userMessage: KnowledgeChatMessage = {
        id: generateRecordId('msg'),
        role: 'user',
        content: cleanQuery,
        createdAt: nowIso,
      };

      const convId = targetConv ? targetConv.id : generateRecordId('conv');
      const convTitle = targetConv
        ? targetConv.title
        : cleanQuery.length > 56
          ? `${cleanQuery.slice(0, 53)}...`
          : cleanQuery;

      const updatedWithUser: KnowledgeConversation = {
        id: convId,
        title: convTitle,
        createdAt: targetConv?.createdAt || nowIso,
        updatedAt: nowIso,
        messages: [...(targetConv?.messages || []), userMessage],
      };

      const nextListAfterUser = [
        updatedWithUser,
        ...existingList.filter((c) => c.id !== convId),
      ].slice(0, 15);
      setExploreConversations(nextListAfterUser);
      setActiveExploreConversationId(convId);
      saveUserExploreConversations(uid, nextListAfterUser);

      try {
        const snap = workspaceRef.current;
        const memories = snap?.memories || [];
        const nodes = snap?.nodes || [];
        const nodeConnections = snap?.nodeConnections || [];
        const tasks = snap?.tasks || [];
        const deadlineSuggestions = snap?.deadlineSuggestions || [];

        const memorySig = memories
          .map((m) => `${m.id}:${m.chunkCount || 0}:${m.processingStatus || ''}`)
          .join('|');
        let chunks: DocumentChunkRecord[] = [];
        if (
          userChunksCacheRef.current &&
          userChunksCacheRef.current.uid === uid &&
          userChunksCacheRef.current.signature === memorySig
        ) {
          chunks = userChunksCacheRef.current.chunks;
        } else {
          chunks = await fetchAllUserChunksFromFirestore(uid).catch(() => []);
          userChunksCacheRef.current = { uid, signature: memorySig, chunks };
        }

        const res = await api.searchKnowledgeAi({
          query: cleanQuery,
          memories,
          chunks,
          nodes,
          nodeConnections,
          tasks,
          deadlineSuggestions,
          conversationHistory: priorHistory,
        });

        const assistantMessage: KnowledgeChatMessage = {
          id: generateRecordId('msg'),
          role: 'assistant',
          content: res.answer,
          createdAt: new Date().toISOString(),
          searchResult: res,
        };

        const currentList = exploreConversationsRef.current;
        const currentTarget = currentList.find((c) => c.id === convId) || updatedWithUser;
        const completedConv: KnowledgeConversation = {
          ...currentTarget,
          updatedAt: assistantMessage.createdAt,
          messages: [...currentTarget.messages, assistantMessage],
        };
        const finalList = [
          completedConv,
          ...currentList.filter((c) => c.id !== convId),
        ].slice(0, 15);

        setExploreConversations(finalList);
        saveUserExploreConversations(uid, finalList);
        setLastSearchResult(res);
        return res;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to complete Knowledge Explorer request.';
        setExploreError(message);

        const currentList = exploreConversationsRef.current;
        const currentTarget = currentList.find((c) => c.id === convId) || updatedWithUser;
        const errorMessage: KnowledgeChatMessage = {
          id: generateRecordId('msg'),
          role: 'assistant',
          content: message,
          createdAt: new Date().toISOString(),
          error: message,
        };
        const failedConv: KnowledgeConversation = {
          ...currentTarget,
          updatedAt: errorMessage.createdAt,
          messages: [...currentTarget.messages, errorMessage],
        };
        const finalList = [
          failedConv,
          ...currentList.filter((c) => c.id !== convId),
        ].slice(0, 15);
        setExploreConversations(finalList);
        saveUserExploreConversations(uid, finalList);
        throw err;
      } finally {
        exploreSubmittingRef.current = false;
        setExploreSearching(false);
      }
    },
    [requireSignedInUid]
  );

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
      const uid = requireSignedInUid();
      const snap = workspaceRef.current;
      if (!snap) return;
      const suggestion = snap.deadlineSuggestions.find((d) => d.id === id);
      if (!suggestion) return;
      await resolveDeadlineInFirestore(uid, suggestion, snap.memories, payload);
      showToast(
        payload.action === 'approve'
          ? 'Deadline confirmed and added to Task Manager.'
          : 'Deadline suggestion dismissed.',
        payload.action === 'approve' ? 'success' : 'info'
      );
    },
    [requireSignedInUid, showToast]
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
      const uid = requireSignedInUid();
      const memories = workspaceRef.current?.memories || [];
      await createTaskInFirestore(uid, payload, memories);
      showToast('Task added.', 'success');
    },
    [requireSignedInUid, showToast]
  );

  const updateTask = useCallback(
    async (id: string, payload: Partial<TaskItem>) => {
      const uid = requireSignedInUid();
      await updateTaskInFirestore(uid, id, payload);
    },
    [requireSignedInUid]
  );

  const deleteTask = useCallback(
    async (id: string) => {
      const uid = requireSignedInUid();
      await deleteTaskInFirestore(uid, id);
      showToast('Task deleted.', 'info');
    },
    [requireSignedInUid, showToast]
  );

  const analyzeDecision = useCallback(
    async (payload: {
      title: string;
      context: string;
      priorities: string[];
      options: string[];
      useMemories: boolean;
    }) => {
      const uid = requireSignedInUid();
      const memories = workspaceRef.current?.memories || [];
      const res = await api.analyzeDecisionAi({ ...payload, memories });
      await saveDecisionInFirestore(uid, res.decision);
      showToast('Decision analysis complete.', 'success');
    },
    [requireSignedInUid, showToast]
  );

  const deleteDecision = useCallback(
    async (id: string) => {
      const uid = requireSignedInUid();
      await deleteDecisionInFirestore(uid, id);
      showToast('Decision record deleted.', 'info');
    },
    [requireSignedInUid, showToast]
  );

  const updatePreferences = useCallback(
    async (payload: Partial<WorkspacePreferences>) => {
      const uid = requireSignedInUid();
      const current = workspaceRef.current?.preferences;
      if (!current) return;
      const merged: WorkspacePreferences = {
        notifications: {
          ...current.notifications,
          ...(payload.notifications || {}),
        },
        readAlertIds: payload.readAlertIds ?? current.readAlertIds,
        dismissedAlertIds: payload.dismissedAlertIds ?? current.dismissedAlertIds,
      };
      await updatePreferencesInFirestore(uid, merged);
    },
    [requireSignedInUid]
  );

  const updateAccountName = useCallback(
    async (name: string) => {
      const uid = requireSignedInUid();
      await updateUserNameInFirestore(uid, name);
      showToast('Profile name updated.', 'success');
    },
    [requireSignedInUid, showToast]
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
    firebaseUser,
    authLoading,
    authError,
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
    storageConfigured,
    alerts,
    unreadAlertCount,
    lastSearchResult,
    confirmRequest,
    requestConfirm: setConfirmRequest,
    closeConfirm: () => setConfirmRequest(null),
    toast,
    showToast,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resetPassword,
    logout,
    migrateLegacyLocalAccount,
    ingestText,
    ingestUrl,
    ingestFile,
    deleteMemory,
    updateMemoryMetadata,
    createKnowledgeNode,
    updateKnowledgeNode,
    deleteKnowledgeNode,
    createNodeConnection,
    deleteNodeConnection,
    runSearch,
    exploreConversations,
    activeExploreConversation,
    exploreSearching,
    exploreError,
    clearExploreError,
    startNewExploreConversation,
    selectExploreConversation,
    clearExploreHistory,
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
