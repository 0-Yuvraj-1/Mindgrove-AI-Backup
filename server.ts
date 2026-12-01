import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  KNOWLEDGE_CATEGORIES,
  type DeadlineSuggestion,
  type DecisionRecord,
  type KnowledgeCategory,
  type MemoryConnection,
  type TaskItem,
  type TaskPriority,
} from './src/types/mindgrove.ts';
import { extractWebpageContent, extractYouTubeTranscript } from './server/extractors.ts';
import {
  analyzeAndExtractMemory,
  analyzeDecisionWithGemini,
  answerKnowledgeQuery,
  embedText,
  GeminiUnavailableError,
} from './server/gemini.ts';
import {
  clearSessionCookie,
  getAuthenticatedUserId,
  hashPassword,
  isSafeId,
  setSessionCookie,
  verifyPassword,
} from './server/security.ts';
import {
  cosineSimilarity,
  createUserRecord,
  findUserByEmail,
  findUserById,
  lexicalSimilarity,
  loadWorkspace,
  saveWorkspace,
  stripEmbedding,
  toUserProfile,
  toWorkspaceSnapshot,
  updateUserName,
  type StoredMemoryRecord,
  type StoredUserRecord,
  type StoredWorkspace,
} from './server/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isMdTxt = ext === '.md' || ext === '.txt';
    if (ALLOWED_UPLOAD_MIMES.has(file.mimetype) || (file.mimetype === 'application/octet-stream' && isMdTxt)) {
      cb(null, true);
      return;
    }
    cb(
      new Error(
        `Unsupported file type "${file.mimetype || ext}". Supported formats: PDF, TXT, Markdown, PNG, JPG, WEBP.`
      )
    );
  },
});

interface AuthedRequest extends Request {
  authUser?: StoredUserRecord;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const user = findUserById(userId);
  if (!user) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  req.authUser = user;
  next();
}

function buildGroundedConnections(
  newMemory: StoredMemoryRecord,
  existingMemories: StoredMemoryRecord[]
): MemoryConnection[] {
  const newTopics = new Set(newMemory.topics.map((t) => t.toLowerCase()));
  const newPeople = new Set(newMemory.people.map((p) => p.toLowerCase()));
  const links: MemoryConnection[] = [];

  for (const other of existingMemories) {
    if (other.id === newMemory.id) continue;

    const sharedPeople = other.people.filter((p) => newPeople.has(p.toLowerCase()));
    const sharedTopics = other.topics.filter((t) => newTopics.has(t.toLowerCase()));
    const sharedEntities = Array.from(new Set([...sharedPeople, ...sharedTopics])).slice(0, 5);

    const vectorScore =
      newMemory.embedding.length && other.embedding.length
        ? cosineSimilarity(newMemory.embedding, other.embedding)
        : 0;
    const lexScore = lexicalSimilarity(
      `${newMemory.title} ${newMemory.topics.join(' ')} ${newMemory.people.join(' ')}`,
      other
    );
    const combinedScore = vectorScore > 0 ? vectorScore : lexScore * 0.85;

    const qualifiesByEntities = sharedEntities.length > 0;
    const qualifiesBySemantics = vectorScore >= 0.72;

    if (!qualifiesByEntities && !qualifiesBySemantics) continue;

    const reasons: string[] = [];
    if (sharedPeople.length) reasons.push(`Shared person: ${sharedPeople.join(', ')}`);
    if (sharedTopics.length) reasons.push(`Shared topics: ${sharedTopics.join(', ')}`);
    if (qualifiesBySemantics) reasons.push(`${Math.round(vectorScore * 100)}% semantic match`);

    const finalScore = Math.min(0.99, Math.max(combinedScore, qualifiesByEntities ? 0.74 : 0.72));
    links.push({
      targetMemoryId: other.id,
      reason: reasons.join(' · '),
      score: Number(finalScore.toFixed(3)),
      sharedEntities,
    });
  }

  return links.sort((a, b) => b.score - a.score).slice(0, 6);
}

function attachSymmetricLinks(
  workspace: StoredWorkspace,
  newMemory: StoredMemoryRecord,
  connections: MemoryConnection[]
): void {
  newMemory.connections = connections;
  for (const conn of connections) {
    const target = workspace.memories.find((m) => m.id === conn.targetMemoryId);
    if (!target) continue;
    const exists = target.connections.some((c) => c.targetMemoryId === newMemory.id);
    if (!exists) {
      target.connections.push({
        targetMemoryId: newMemory.id,
        reason: conn.reason,
        score: conn.score,
        sharedEntities: conn.sharedEntities,
      });
    }
  }
}

function handleApiError(err: unknown, res: Response): void {
  if (err instanceof GeminiUnavailableError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : 'Unexpected server error.';
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
    res.status(502).json({
      error:
        'Gemini API rejected the request. Check GEMINI_API_KEY in Settings > Secrets and retry.',
    });
    return;
  }
  if (message.includes('RESOURCE_EXHAUSTED')) {
    res.status(429).json({
      error: 'Gemini API rate/quota limit reached. Please wait a moment and try again.',
    });
    return;
  }
  res.status(500).json({ error: message });
}

async function createServerApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      firebaseConfigured: false,
      googleWorkspaceConfigured: false,
    });
  });

  // --- Auth Endpoints ---
  app.get('/api/auth/me', (req, res) => {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Not signed in' });
      return;
    }
    const user = findUserById(userId);
    if (!user) {
      clearSessionCookie(res);
      res.status(401).json({ error: 'Session not found' });
      return;
    }
    res.json({ user: toUserProfile(user) });
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, email, password, seedStarterKnowledge } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      seedStarterKnowledge?: boolean;
    };

    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (findUserByEmail(email)) {
      res.status(409).json({ error: 'An account with that email already exists. Try signing in.' });
      return;
    }

    const user = createUserRecord({
      name,
      email,
      passwordHash: hashPassword(password),
      seedStarterKnowledge: seedStarterKnowledge !== false,
    });

    setSessionCookie(res, user.id);
    const workspace = loadWorkspace(user.id);
    res.status(201).json(toWorkspaceSnapshot(user, workspace));
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const user = findUserByEmail(email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }
    setSessionCookie(res, user.id);
    const workspace = loadWorkspace(user.id);
    res.json(toWorkspaceSnapshot(user, workspace));
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // --- Workspace Snapshot & Account ---
  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const workspace = loadWorkspace(user.id);
    res.json(toWorkspaceSnapshot(user, workspace));
  });

  app.patch('/api/account', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const { name } = req.body as { name?: string };
    if (!name || name.trim().length < 2 || name.trim().length > 80) {
      res.status(400).json({ error: 'Display name must be between 2 and 80 characters.' });
      return;
    }
    const updated = updateUserName(user.id, name);
    if (!updated) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ user: updated });
  });

  app.patch('/api/preferences', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const workspace = loadWorkspace(user.id);
    const { notifications, readAlertIds, dismissedAlertIds } = req.body as Partial<
      StoredWorkspace['preferences']
    >;

    if (notifications) {
      const windowHours = Number(notifications.approachingWindowHours);
      workspace.preferences.notifications = {
        ...workspace.preferences.notifications,
        ...notifications,
        approachingWindowHours:
          Number.isFinite(windowHours) && windowHours >= 6 && windowHours <= 336
            ? Math.round(windowHours)
            : workspace.preferences.notifications.approachingWindowHours,
      };
    }
    if (Array.isArray(readAlertIds)) {
      workspace.preferences.readAlertIds = readAlertIds.slice(0, 500).map(String);
    }
    if (Array.isArray(dismissedAlertIds)) {
      workspace.preferences.dismissedAlertIds = dismissedAlertIds.slice(0, 500).map(String);
    }

    saveWorkspace(user.id, workspace);
    res.json({ preferences: workspace.preferences });
  });

  // --- AI Memory Ingestion ---
  async function commitIngestedMemory(params: {
    user: StoredUserRecord;
    sourceType: StoredMemoryRecord['sourceType'];
    sourceLabel: string;
    sourceUrl?: string;
    mimeType?: string;
    textContent?: string;
    inlineFile?: { mimeType: string; base64Data: string };
    overrideCategory?: KnowledgeCategory;
  }) {
    const nowIso = new Date().toISOString();
    const analysis = await analyzeAndExtractMemory({
      sourceLabel: params.sourceLabel,
      sourceType: params.sourceType,
      textContent: params.textContent,
      inlineFile: params.inlineFile,
      referenceDateIso: nowIso,
    });

    const embeddingInput = [
      analysis.title,
      analysis.category,
      analysis.summary,
      `Topics: ${analysis.topics.join(', ')}`,
      `People: ${analysis.people.join(', ')}`,
      analysis.extractedText.slice(0, 6000),
    ]
      .filter(Boolean)
      .join('\n');

    const embedding = await embedText(embeddingInput);
    const workspace = loadWorkspace(params.user.id);

    const newMemory: StoredMemoryRecord = {
      id: `mem_${crypto.randomBytes(6).toString('hex')}`,
      title: analysis.title,
      category: params.overrideCategory || analysis.category,
      sourceType: params.sourceType,
      sourceLabel: params.sourceLabel,
      sourceUrl: params.sourceUrl,
      mimeType: params.mimeType,
      summary: analysis.summary,
      rawContent: analysis.extractedText,
      topics: analysis.topics,
      people: analysis.people,
      dates: analysis.dates,
      connections: [],
      hasEmbedding: embedding.length > 0,
      embedding,
      createdAt: nowIso,
    };

    const connections = buildGroundedConnections(newMemory, workspace.memories);
    attachSymmetricLinks(workspace, newMemory, connections);
    workspace.memories.unshift(newMemory);

    const createdSuggestions: DeadlineSuggestion[] = analysis.actionableDeadlines.map((dl) => ({
      id: `dl_${crypto.randomBytes(6).toString('hex')}`,
      title: dl.title,
      dueDate: dl.dueDate,
      rawDateText: dl.rawDateText,
      sourceMemoryId: newMemory.id,
      sourceTitle: newMemory.title,
      contextQuote: dl.contextQuote,
      confidence: dl.confidence,
      isAmbiguous: dl.isAmbiguous || !dl.dueDate,
      ambiguityNote:
        dl.ambiguityNote ||
        (!dl.dueDate ? 'No explicit calendar date was found — please set a due date before approving.' : undefined),
      status: 'pending',
      createdAt: nowIso,
    }));

    if (createdSuggestions.length) {
      workspace.deadlineSuggestions.unshift(...createdSuggestions);
    }

    saveWorkspace(params.user.id, workspace);

    return {
      memory: stripEmbedding(newMemory),
      createdSuggestions,
      snapshot: toWorkspaceSnapshot(params.user, workspace),
    };
  }

  app.post('/api/memories/ingest-text', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { title, content, sourceLabel, category } = req.body as {
        title?: string;
        content?: string;
        sourceLabel?: string;
        category?: KnowledgeCategory;
      };
      if (!content || content.trim().length < 8) {
        res.status(400).json({ error: 'Please enter at least a few words to remember.' });
        return;
      }
      const overrideCategory =
        category && KNOWLEDGE_CATEGORIES.includes(category) ? category : undefined;
      const label = (title || sourceLabel || 'Personal Note').trim().slice(0, 120);
      const result = await commitIngestedMemory({
        user: req.authUser!,
        sourceType: 'note',
        sourceLabel: label,
        textContent: title ? `Title: ${title.trim()}\n\n${content.trim()}` : content.trim(),
        overrideCategory,
      });
      res.status(201).json(result);
    } catch (err) {
      handleApiError(err, res);
    }
  });

  app.post('/api/memories/ingest-url', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { url, mode } = req.body as { url?: string; mode?: 'web' | 'youtube' };
      if (!url || !url.trim()) {
        res.status(400).json({ error: 'Please provide a valid URL.' });
        return;
      }

      const isYouTube =
        mode === 'youtube' ||
        /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url.trim());

      if (isYouTube) {
        const yt = await extractYouTubeTranscript(url);
        const result = await commitIngestedMemory({
          user: req.authUser!,
          sourceType: 'youtube',
          sourceLabel: `YouTube: ${yt.title}`,
          sourceUrl: yt.watchUrl,
          textContent: `Video Title: ${yt.title}\nURL: ${yt.watchUrl}\n\nTranscript:\n${yt.transcript}`,
        });
        res.status(201).json(result);
        return;
      }

      const web = await extractWebpageContent(url);
      const result = await commitIngestedMemory({
        user: req.authUser!,
        sourceType: 'url',
        sourceLabel: web.title,
        sourceUrl: web.finalUrl,
        textContent: `Webpage Title: ${web.title}\nURL: ${web.finalUrl}\n\n${web.text}`,
      });
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof GeminiUnavailableError) {
        handleApiError(err, res);
        return;
      }
      const message = err instanceof Error ? err.message : 'Could not ingest URL.';
      res.status(400).json({ error: message });
    }
  });

  app.post(
    '/api/memories/ingest-file',
    requireAuth,
    (req: AuthedRequest, res, next) => {
      upload.single('file')(req, res, (uploadErr) => {
        if (uploadErr) {
          const message =
            uploadErr instanceof Error ? uploadErr.message : 'File upload failed validation.';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    },
    async (req: AuthedRequest, res) => {
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Please select a PDF, TXT, Markdown, or image file.' });
          return;
        }

        const ext = path.extname(file.originalname || '').toLowerCase();
        const isTxt =
          file.mimetype === 'text/plain' ||
          file.mimetype === 'text/markdown' ||
          ext === '.txt' ||
          ext === '.md';

        if (isTxt) {
          const textContent = file.buffer.toString('utf8').trim();
          if (textContent.length < 4) {
            res.status(400).json({ error: 'The uploaded text file appears to be empty.' });
            return;
          }
          const result = await commitIngestedMemory({
            user: req.authUser!,
            sourceType: 'txt',
            sourceLabel: file.originalname || 'text-document.txt',
            mimeType: file.mimetype || 'text/plain',
            textContent,
          });
          res.status(201).json(result);
          return;
        }

        const sourceType = file.mimetype === 'application/pdf' ? 'pdf' : 'image';
        const result = await commitIngestedMemory({
          user: req.authUser!,
          sourceType,
          sourceLabel: file.originalname || `upload.${sourceType}`,
          mimeType: file.mimetype,
          inlineFile: {
            mimeType: file.mimetype,
            base64Data: file.buffer.toString('base64'),
          },
        });
        res.status(201).json(result);
      } catch (err) {
        handleApiError(err, res);
      }
    }
  );

  app.delete('/api/memories/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'Invalid memory ID.' });
      return;
    }
    const user = req.authUser!;
    const workspace = loadWorkspace(user.id);
    const exists = workspace.memories.some((m) => m.id === id);
    if (!exists) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }

    workspace.memories = workspace.memories
      .filter((m) => m.id !== id)
      .map((m) => ({
        ...m,
        connections: m.connections.filter((c) => c.targetMemoryId !== id),
      }));
    workspace.deadlineSuggestions = workspace.deadlineSuggestions.filter(
      (s) => s.sourceMemoryId !== id
    );
    workspace.tasks = workspace.tasks.map((t) =>
      t.sourceMemoryId === id ? { ...t, sourceMemoryId: null } : t
    );

    saveWorkspace(user.id, workspace);
    res.json(toWorkspaceSnapshot(user, workspace));
  });

  // --- Semantic Search & Grounded RAG ---
  app.post('/api/search', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { query } = req.body as { query?: string };
      if (!query || query.trim().length < 2) {
        res.status(400).json({ error: 'Please enter a search query or question.' });
        return;
      }
      const cleanQuery = query.trim().slice(0, 600);
      const user = req.authUser!;
      const workspace = loadWorkspace(user.id);

      if (!workspace.memories.length) {
        res.json({
          query: cleanQuery,
          answer:
            'Your Mindgrove knowledge network is currently empty. Add notes, PDFs, images, or links in AI Memory first.',
          found: false,
          citations: [],
          matches: [],
        });
        return;
      }

      const queryEmbedding = await embedText(cleanQuery);

      const scored = workspace.memories
        .map((memory) => {
          const vec =
            queryEmbedding.length && memory.embedding.length
              ? cosineSimilarity(queryEmbedding, memory.embedding)
              : 0;
          const lex = lexicalSimilarity(cleanQuery, memory);
          const score = memory.embedding.length ? vec * 0.8 + lex * 0.2 : lex;
          return { memory, score };
        })
        .sort((a, b) => b.score - a.score);

      const topMatches = scored.filter((item) => item.score >= 0.38).slice(0, 6);
      const ragResult = await answerKnowledgeQuery(cleanQuery, topMatches);

      res.json({
        query: cleanQuery,
        answer: ragResult.answer,
        found: ragResult.found,
        citations: ragResult.citations,
        matches: topMatches.map((m) => ({
          memory: stripEmbedding(m.memory),
          score: Number(m.score.toFixed(3)),
        })),
      });
    } catch (err) {
      handleApiError(err, res);
    }
  });

  // --- Smart Deadline Suggestions ---
  app.post('/api/deadlines/:id/resolve', requireAuth, (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'Invalid deadline suggestion ID.' });
      return;
    }

    const { action, title, dueDate, priority } = req.body as {
      action?: 'approve' | 'dismiss';
      title?: string;
      dueDate?: string | null;
      priority?: TaskPriority;
    };

    const user = req.authUser!;
    const workspace = loadWorkspace(user.id);
    const suggestion = workspace.deadlineSuggestions.find((s) => s.id === id);
    if (!suggestion) {
      res.status(404).json({ error: 'Deadline suggestion not found.' });
      return;
    }

    if (action === 'dismiss') {
      suggestion.status = 'dismissed';
      saveWorkspace(user.id, workspace);
      res.json(toWorkspaceSnapshot(user, workspace));
      return;
    }

    if (action === 'approve') {
      const resolvedDue =
        dueDate !== undefined ? dueDate : suggestion.dueDate;
      const validPriority: TaskPriority =
        priority === 'Critical' || priority === 'High' || priority === 'Low' ? priority : 'High';

      const sourceMemory = workspace.memories.find((m) => m.id === suggestion.sourceMemoryId);
      const newTask: TaskItem = {
        id: `tsk_${crypto.randomBytes(6).toString('hex')}`,
        title: (title || suggestion.title).trim().slice(0, 160),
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

      suggestion.status = 'approved';
      if (title) suggestion.title = title.trim().slice(0, 160);
      if (dueDate !== undefined) suggestion.dueDate = dueDate;
      workspace.tasks.unshift(newTask);

      saveWorkspace(user.id, workspace);
      res.json(toWorkspaceSnapshot(user, workspace));
      return;
    }

    res.status(400).json({ error: 'Action must be "approve" or "dismiss".' });
  });

  // --- Task Manager CRUD ---
  app.post('/api/tasks', requireAuth, (req: AuthedRequest, res) => {
    const { title, description, category, priority, dueDate, sourceMemoryId } = req.body as {
      title?: string;
      description?: string;
      category?: KnowledgeCategory;
      priority?: TaskPriority;
      dueDate?: string | null;
      sourceMemoryId?: string | null;
    };

    if (!title || title.trim().length < 2) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }

    const user = req.authUser!;
    const workspace = loadWorkspace(user.id);
    const linkedMem = sourceMemoryId
      ? workspace.memories.find((m) => m.id === sourceMemoryId)
      : undefined;

    const validCategory =
      category && KNOWLEDGE_CATEGORIES.includes(category) ? category : 'Tasks';
    const validPriority: TaskPriority =
      priority === 'Critical' || priority === 'High' || priority === 'Low'
        ? priority
        : 'Medium';

    const parsedDue =
      dueDate && !Number.isNaN(new Date(dueDate).getTime())
        ? new Date(dueDate).toISOString()
        : null;

    const newTask: TaskItem = {
      id: `tsk_${crypto.randomBytes(6).toString('hex')}`,
      title: title.trim().slice(0, 160),
      description: (description || '').trim().slice(0, 1000),
      category: validCategory,
      priority: validPriority,
      dueDate: parsedDue,
      completed: false,
      completedAt: null,
      sourceMemoryId: linkedMem?.id || null,
      sourceLabel: linkedMem?.title,
      createdAt: new Date().toISOString(),
    };

    workspace.tasks.unshift(newTask);
    saveWorkspace(user.id, workspace);
    res.status(201).json(toWorkspaceSnapshot(user, workspace));
  });

  app.patch('/api/tasks/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const user = req.authUser!;
    const workspace = loadWorkspace(user.id);
    const task = workspace.tasks.find((t) => t.id === id);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    const { title, description, priority, dueDate, completed, category } = req.body as Partial<TaskItem>;
    if (typeof title === 'string' && title.trim().length >= 2) {
      task.title = title.trim().slice(0, 160);
    }
    if (typeof description === 'string') {
      task.description = description.trim().slice(0, 1000);
    }
    if (priority === 'Critical' || priority === 'High' || priority === 'Medium' || priority === 'Low') {
      task.priority = priority;
    }
    if (category && KNOWLEDGE_CATEGORIES.includes(category)) {
      task.category = category;
    }
    if (dueDate !== undefined) {
      task.dueDate =
        dueDate && !Number.isNaN(new Date(dueDate).getTime())
          ? new Date(dueDate).toISOString()
          : null;
    }
    if (typeof completed === 'boolean') {
      task.completed = completed;
      task.completedAt = completed ? new Date().toISOString() : null;
    }

    saveWorkspace(user.id, workspace);
    res.json(toWorkspaceSnapshot(user, workspace));
  });

  app.delete('/api/tasks/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const user = req.authUser!;
    const workspace = loadWorkspace(user.id);
    const nextTasks = workspace.tasks.filter((t) => t.id !== id);
    if (nextTasks.length === workspace.tasks.length) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    workspace.tasks = nextTasks;
    saveWorkspace(user.id, workspace);
    res.json(toWorkspaceSnapshot(user, workspace));
  });

  // --- Decision Assistant ---
  app.post('/api/decisions/analyze', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { title, context, priorities, options, useMemories } = req.body as {
        title?: string;
        context?: string;
        priorities?: string[];
        options?: string[];
        useMemories?: boolean;
      };

      const cleanOptions = (options || []).map((o) => String(o).trim()).filter(Boolean);
      const cleanPriorities = (priorities || []).map((p) => String(p).trim()).filter(Boolean);

      if (!title || title.trim().length < 3) {
        res.status(400).json({ error: 'Please describe the decision you are evaluating.' });
        return;
      }
      if (cleanOptions.length < 2) {
        res.status(400).json({ error: 'Please provide at least two options to compare.' });
        return;
      }

      const user = req.authUser!;
      const workspace = loadWorkspace(user.id);

      let contextMemories: StoredMemoryRecord[] = [];
      if (useMemories !== false && workspace.memories.length) {
        const decisionQuery = `${title} ${context || ''} ${cleanPriorities.join(' ')} ${cleanOptions.join(' ')}`;
        const queryVec = await embedText(decisionQuery);
        contextMemories = workspace.memories
          .map((memory) => {
            const vec =
              queryVec.length && memory.embedding.length
                ? cosineSimilarity(queryVec, memory.embedding)
                : 0;
            const lex = lexicalSimilarity(decisionQuery, memory);
            return { memory, score: memory.embedding.length ? vec * 0.8 + lex * 0.2 : lex };
          })
          .filter((item) => item.score >= 0.35)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
          .map((item) => item.memory);
      }

      const analysis = await analyzeDecisionWithGemini(
        {
          title: title.trim(),
          context: (context || '').trim(),
          priorities: cleanPriorities,
          options: cleanOptions,
        },
        contextMemories
      );

      const record: DecisionRecord = {
        id: `dec_${crypto.randomBytes(6).toString('hex')}`,
        title: title.trim().slice(0, 160),
        context: (context || '').trim().slice(0, 2000),
        priorities: cleanPriorities.slice(0, 8),
        options: cleanOptions.slice(0, 6),
        usedMemoryIds: contextMemories.map((m) => m.id),
        usedMemoryTitles: contextMemories.map((m) => m.title),
        recommendedOption: analysis.recommendedOption,
        rationale: analysis.rationale,
        optionBreakdown: analysis.optionBreakdown,
        uncertaintiesAndTradeoffs: analysis.uncertaintiesAndTradeoffs,
        createdAt: new Date().toISOString(),
      };

      workspace.decisions.unshift(record);
      saveWorkspace(user.id, workspace);
      res.status(201).json({
        decision: record,
        snapshot: toWorkspaceSnapshot(user, workspace),
      });
    } catch (err) {
      handleApiError(err, res);
    }
  });

  app.delete('/api/decisions/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'Invalid decision ID.' });
      return;
    }
    const user = req.authUser!;
    const workspace = loadWorkspace(user.id);
    workspace.decisions = workspace.decisions.filter((d) => d.id !== id);
    saveWorkspace(user.id, workspace);
    res.json(toWorkspaceSnapshot(user, workspace));
  });

  // --- Vite Dev Middleware or Production Static ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Mindgrove AI server running on http://${HOST}:${PORT}`);
  });
}

createServerApp().catch((err) => {
  console.error('Failed to start Mindgrove AI server:', err);
  process.exit(1);
});
