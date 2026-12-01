import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  KNOWLEDGE_CATEGORIES,
  RELATIONSHIP_TYPES,
  type DeadlineSuggestion,
  type DecisionRecord,
  type DocumentActionKind,
  type DocumentChunkRecord,
  type DocumentIntelligenceSummary,
  type KnowledgeCategory,
  type KnowledgeConversationTurn,
  type KnowledgeNodeRecord,
  type MemoryConnection,
  type NodeConnectionRecord,
  type RelationshipType,
  type TaskItem,
  type TaskPriority,
} from './src/types/mindgrove.ts';
import {
  deleteServerAttachmentDir,
  readServerAttachment,
  sanitizeAttachmentFilename,
  saveServerAttachment,
} from './server/attachments.ts';
import {
  buildDocumentChunks,
} from './server/chunker.ts';
import {
  buildContextualSearchQuery,
  retrieveWorkspaceContext,
} from './server/knowledgeSearch.ts';
import {
  answerDocumentQuestion,
  embedChunksBatch,
  generateDocumentIntelligenceSummary,
} from './server/documentIntelligence.ts';
import { extractTextFromDocxBuffer } from './server/docx.ts';
import { extractWebpageContent, extractYouTubeTranscript } from './server/extractors.ts';
import {
  analyzeAndExtractMemory,
  analyzeDecisionWithGemini,
  answerKnowledgeQuery,
  embedText,
  GeminiUnavailableError,
  isGeminiConfigured,
} from './server/gemini.ts';
import { extractTextFromPdfBuffer, type ExtractedPdfPage } from './server/pdf.ts';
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

interface FirebaseConfigFile {
  projectId?: string;
  storageBucket?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseConfigFile {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8');
    return JSON.parse(raw) as FirebaseConfigFile;
  } catch {
    return {};
  }
}

const firebaseConfig = loadFirebaseConfig();
const adminApp = firebaseConfig.projectId
  ? getApps().length
    ? getApp()
    : initializeAdminApp({ projectId: firebaseConfig.projectId })
  : null;
const adminAuth = adminApp ? getAdminAuth(adminApp) : null;

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const ALLOWED_UPLOAD_MIMES = new Set([
  'application/pdf',
  DOCX_MIME,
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
    const isOctetAllowed =
      (!file.mimetype || file.mimetype === 'application/octet-stream') &&
      ['.md', '.txt', '.docx', '.pdf', '.png', '.jpg', '.jpeg', '.webp'].includes(ext);
    if (ALLOWED_UPLOAD_MIMES.has(file.mimetype) || isOctetAllowed) {
      cb(null, true);
      return;
    }
    cb(
      new Error(
        `Unsupported file type "${file.mimetype || ext}". Supported formats: PDF, DOCX, TXT, Markdown, PNG, JPG, WEBP.`
      )
    );
  },
});

interface AuthedRequest extends Request {
  authUser?: StoredUserRecord;
  firebaseUser?: DecodedIdToken;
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

async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!adminAuth) {
    res.status(503).json({ error: 'Firebase Authentication is not configured on the server.' });
    return;
  }
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) {
    res.status(401).json({ error: 'Firebase authentication token required.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.firebaseUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase session. Please sign in again.' });
  }
}

function buildGroundedConnections(
  newMemory: StoredMemoryRecord,
  existingMemories: StoredMemoryRecord[],
  excludeIds: Set<string> = new Set()
): MemoryConnection[] {
  const newTopics = new Set(newMemory.topics.map((t) => t.toLowerCase()));
  const newPeople = new Set(newMemory.people.map((p) => p.toLowerCase()));
  const links: MemoryConnection[] = [];

  for (const other of existingMemories) {
    if (other.id === newMemory.id || excludeIds.has(other.id)) continue;

    const sharedPeople = other.people.filter((p) => newPeople.has(p.toLowerCase()));
    const sharedTopics = other.topics.filter((t) => newTopics.has(t.toLowerCase()));
    const sharedEntities = Array.from(new Set([...sharedPeople, ...sharedTopics])).slice(0, 5);

    const hasBothVectors = newMemory.embedding.length > 0 && other.embedding.length > 0;
    const vectorScore = hasBothVectors ? cosineSimilarity(newMemory.embedding, other.embedding) : 0;
    const lexScore = lexicalSimilarity(
      `${newMemory.title} ${newMemory.topics.join(' ')} ${newMemory.people.join(' ')}`,
      other
    );
    const combinedScore = vectorScore > 0 ? vectorScore : lexScore * 0.85;

    const qualifiesByEntities = sharedEntities.length > 0;
    const qualifiesBySemantics = vectorScore >= 0.72;
    const qualifiesByLexical = !hasBothVectors && lexScore >= 0.16;

    if (!qualifiesByEntities && !qualifiesBySemantics && !qualifiesByLexical) continue;

    const reasons: string[] = [];
    if (sharedPeople.length) reasons.push(`Shared person: ${sharedPeople.join(', ')}`);
    if (sharedTopics.length) reasons.push(`Shared topics: ${sharedTopics.join(', ')}`);
    if (qualifiesBySemantics) reasons.push(`${Math.round(vectorScore * 100)}% semantic match`);
    if (!reasons.length && qualifiesByLexical) {
      reasons.push(`Overlapping terms (${Math.round(lexScore * 100)}% keyword match)`);
    }

    const finalScore = Math.min(
      0.99,
      Math.max(combinedScore, qualifiesByEntities ? 0.74 : qualifiesBySemantics ? 0.72 : 0.64)
    );
    links.push({
      targetMemoryId: other.id,
      reason: reasons.join(' · '),
      score: Number(finalScore.toFixed(3)),
      sharedEntities,
      relationshipType: 'Related to',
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

function sanitizeConnectionIdPart(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 52) || 'node';
}

function toNodeConnections(
  sourceId: string,
  links: Array<MemoryConnection & { isManual?: boolean }>,
  createdAt: string
): NodeConnectionRecord[] {
  const safeSource = sanitizeConnectionIdPart(sourceId);
  const seen = new Set<string>();
  const out: NodeConnectionRecord[] = [];
  for (const link of links) {
    const safeTarget = sanitizeConnectionIdPart(link.targetMemoryId);
    if (!safeTarget || safeTarget === safeSource) continue;
    const sorted = [safeSource, safeTarget].sort();
    const id = `conn_${sorted[0]}_${sorted[1]}`.slice(0, 120);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      fromNodeId: safeSource,
      toNodeId: safeTarget,
      relationshipType: link.relationshipType || 'Related to',
      reason: link.reason.slice(0, 480),
      sharedEntities: link.sharedEntities.slice(0, 10),
      score: Math.min(1, Math.max(0, link.score)),
      isAiGenerated: !link.isManual,
      createdAt,
    });
  }
  return out;
}

function normalizeCandidateMemories(raw: unknown): StoredMemoryRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 200)
    .map((m) => ({
      id: String(m.id || ''),
      title: String(m.title || ''),
      category: KNOWLEDGE_CATEGORIES.includes(m.category as KnowledgeCategory)
        ? (m.category as KnowledgeCategory)
        : 'Notes',
      sourceType: (['pdf', 'txt', 'docx', 'note', 'image', 'url', 'youtube'].includes(
        String(m.sourceType)
      )
        ? m.sourceType
        : 'note') as StoredMemoryRecord['sourceType'],
      sourceLabel: String(m.sourceLabel || ''),
      sourceUrl: typeof m.sourceUrl === 'string' ? m.sourceUrl : undefined,
      mimeType: typeof m.mimeType === 'string' ? m.mimeType : undefined,
      fileHash: typeof m.fileHash === 'string' ? m.fileHash : undefined,
      pageCount: typeof m.pageCount === 'number' ? m.pageCount : undefined,
      unreadablePages: Array.isArray(m.unreadablePages)
        ? m.unreadablePages.map(Number).filter((n) => Number.isFinite(n))
        : undefined,
      documentIntelligence:
        m.documentIntelligence && typeof m.documentIntelligence === 'object'
          ? (m.documentIntelligence as DocumentIntelligenceSummary)
          : undefined,
      summary: String(m.summary || ''),
      rawContent: String(m.rawContent || '').slice(0, 240000),
      topics: Array.isArray(m.topics) ? m.topics.map(String) : [],
      people: Array.isArray(m.people) ? m.people.map(String) : [],
      dates: Array.isArray(m.dates) ? m.dates.map(String) : [],
      connections: [],
      hasEmbedding: Array.isArray(m.embedding) && m.embedding.length > 0,
      embedding: Array.isArray(m.embedding) ? m.embedding.map(Number) : [],
      createdAt: String(m.createdAt || new Date().toISOString()),
    }))
    .filter((m) => Boolean(m.id));
}

function normalizeCandidateChunks(raw: unknown): DocumentChunkRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 800)
    .map((c, idx) => ({
      id: String(c.id || `chk_${idx}`),
      documentId: String(c.documentId || ''),
      ownerId: typeof c.ownerId === 'string' ? c.ownerId : undefined,
      filename: String(c.filename || 'Document'),
      chunkIndex: Number(c.chunkIndex) || idx,
      pageNumber:
        c.pageNumber === null || c.pageNumber === undefined
          ? null
          : Number.isFinite(Number(c.pageNumber))
            ? Number(c.pageNumber)
            : null,
      sectionHeading: String(c.sectionHeading || 'General'),
      text: String(c.text || '').slice(0, 3800),
      tokenEstimate: Number(c.tokenEstimate) || 0,
      hasEmbedding: Array.isArray(c.embedding) && c.embedding.length > 0,
      embedding: Array.isArray(c.embedding) ? c.embedding.map(Number) : [],
      createdAt: String(c.createdAt || new Date().toISOString()),
    }))
    .filter((c) => Boolean(c.documentId) && c.text.trim().length > 0);
}

function normalizeCandidateNodes(raw: unknown): KnowledgeNodeRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 150)
    .map((n) => ({
      id: String(n.id || ''),
      title: String(n.title || ''),
      summary: String(n.summary || ''),
      category: KNOWLEDGE_CATEGORIES.includes(n.category as KnowledgeCategory)
        ? (n.category as KnowledgeCategory)
        : 'Ideas',
      tags: Array.isArray(n.tags) ? n.tags.map(String) : [],
      linkedMemoryIds: Array.isArray(n.linkedMemoryIds) ? n.linkedMemoryIds.map(String) : [],
      sourceLabel: String(n.sourceLabel || 'Knowledge Node'),
      createdAt: String(n.createdAt || new Date().toISOString()),
    }))
    .filter((n) => Boolean(n.id));
}

function normalizeCandidateConnections(raw: unknown): NodeConnectionRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 300)
    .map((c, idx) => ({
      id: String(c.id || `conn_${idx}`),
      fromNodeId: String(c.fromNodeId || ''),
      toNodeId: String(c.toNodeId || ''),
      relationshipType: parseRelationshipTypeField(c.relationshipType),
      reason: String(c.reason || '').slice(0, 500),
      sharedEntities: Array.isArray(c.sharedEntities) ? c.sharedEntities.map(String) : [],
      score: Math.min(1, Math.max(0, Number(c.score) || 0.5)),
      isAiGenerated: Boolean(c.isAiGenerated),
      createdAt: String(c.createdAt || new Date().toISOString()),
    }))
    .filter((c) => Boolean(c.fromNodeId) && Boolean(c.toNodeId));
}

function normalizeCandidateTasks(raw: unknown): TaskItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 150)
    .map((t, idx) => {
      const priority: TaskPriority =
        t.priority === 'Critical' || t.priority === 'High' || t.priority === 'Low'
          ? t.priority
          : 'Medium';
      return {
        id: String(t.id || `tsk_${idx}`),
        title: String(t.title || '').slice(0, 200),
        description: String(t.description || '').slice(0, 1000),
        category: KNOWLEDGE_CATEGORIES.includes(t.category as KnowledgeCategory)
          ? (t.category as KnowledgeCategory)
          : 'Tasks',
        priority,
        dueDate: typeof t.dueDate === 'string' && t.dueDate ? t.dueDate : null,
        completed: Boolean(t.completed),
        sourceMemoryId: typeof t.sourceMemoryId === 'string' ? t.sourceMemoryId : null,
        sourceLabel: typeof t.sourceLabel === 'string' ? t.sourceLabel : undefined,
        createdAt: String(t.createdAt || new Date().toISOString()),
      };
    })
    .filter((t) => Boolean(t.title));
}

function normalizeCandidateDeadlines(raw: unknown): DeadlineSuggestion[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 60)
    .map((d, idx): DeadlineSuggestion => {
      const confidence: DeadlineSuggestion['confidence'] =
        d.confidence === 'high' || d.confidence === 'low' ? d.confidence : 'medium';
      const status: DeadlineSuggestion['status'] =
        d.status === 'approved' || d.status === 'dismissed' ? d.status : 'pending';
      return {
        id: String(d.id || `dl_${idx}`),
        title: String(d.title || '').slice(0, 200),
        dueDate: typeof d.dueDate === 'string' && d.dueDate ? d.dueDate : null,
        rawDateText: String(d.rawDateText || ''),
        sourceMemoryId: String(d.sourceMemoryId || ''),
        sourceTitle: String(d.sourceTitle || ''),
        contextQuote: String(d.contextQuote || '').slice(0, 400),
        confidence,
        isAmbiguous: Boolean(d.isAmbiguous),
        status,
        createdAt: String(d.createdAt || new Date().toISOString()),
      };
    })
    .filter((d) => Boolean(d.title));
}

function normalizeConversationHistory(raw: unknown): KnowledgeConversationTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(-14)
    .map((turn): KnowledgeConversationTurn => ({
      role: turn.role === 'assistant' ? 'assistant' : 'user',
      content: String(turn.content || '').trim().slice(0, 1600),
      citedSourceIds: Array.isArray(turn.citedSourceIds)
        ? turn.citedSourceIds.map(String).filter(Boolean).slice(0, 10)
        : undefined,
    }))
    .filter((turn) => turn.content.length > 0);
}

function parseStringArrayField(raw: unknown, max = 12): string[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = trimmed.split(',');
      }
    } else {
      list = trimmed.split(',');
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const val = String(item || '').trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val.slice(0, 80));
    if (out.length >= max) break;
  }
  return out;
}

function parseRelationshipTypeField(raw: unknown): RelationshipType {
  if (typeof raw === 'string' && RELATIONSHIP_TYPES.includes(raw as RelationshipType)) {
    return raw as RelationshipType;
  }
  return 'Related to';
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
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: isGeminiConfigured(),
      localFallbackEnabled: true,
      firebaseConfigured: Boolean(firebaseConfig.projectId),
      storageConfigured: Boolean(firebaseConfig.storageBucket),
      serverAttachmentsEnabled: true,
      googleWorkspaceConfigured: false,
    });
  });

  // --- Signed Attachment Vault Download & Cleanup ---
  app.get('/api/attachments/:uid/:memoryId/:fileName', (req, res) => {
    const uid = String(req.params.uid || '');
    const memoryId = String(req.params.memoryId || '');
    const fileName = String(req.params.fileName || '');
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

    const found = readServerAttachment({ uid, memoryId, fileName, sig });
    if (!found) {
      res.status(404).json({ error: 'Attachment not found or signature expired.' });
      return;
    }

    const safeName = sanitizeAttachmentFilename(fileName);
    res.setHeader('Content-Type', found.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(found.filePath);
  });

  app.delete('/api/attachments/:memoryId', requireFirebaseAuth, (req: AuthedRequest, res) => {
    const memoryId = String(req.params.memoryId || '');
    if (!isSafeId(memoryId)) {
      res.status(400).json({ error: 'Invalid memory ID.' });
      return;
    }
    deleteServerAttachmentDir(req.firebaseUser!.uid, memoryId);
    res.json({ ok: true });
  });

  // --- Stateless Firebase-Authenticated AI Endpoints ---
  async function extractMemoryStateless(params: {
    sourceType: StoredMemoryRecord['sourceType'];
    sourceLabel: string;
    sourceUrl?: string;
    mimeType?: string;
    textContent?: string;
    inlineFile?: { mimeType: string; base64Data: string };
    explicitTitle?: string;
    overrideCategory?: KnowledgeCategory;
    userTags?: string[];
    attachedRootIds?: string[];
    relationshipType?: RelationshipType;
    existingMemories: StoredMemoryRecord[];
    existingNodes?: KnowledgeNodeRecord[];
    attachmentMeta?: { storagePath: string; downloadUrl: string; fileSize: number };
    memoryId?: string;
    fileHash?: string;
    pages?: ExtractedPdfPage[];
    pageCount?: number;
    unreadablePages?: number[];
    isScannedOcr?: boolean;
  }) {
    const nowIso = new Date().toISOString();
    const analysis = await analyzeAndExtractMemory({
      sourceLabel: params.sourceLabel,
      sourceType: params.sourceType,
      textContent: params.textContent,
      inlineFile: params.inlineFile,
      explicitTitle: params.explicitTitle,
      overrideCategory: params.overrideCategory,
      referenceDateIso: nowIso,
    });

    // Merge any explicit user root tags into extracted topics cleanly (max 10)
    const mergedTopicsMap = new Map<string, string>();
    for (const t of [...(params.userTags || []), ...analysis.topics]) {
      const cleaned = t.trim().slice(0, 60);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!mergedTopicsMap.has(key)) mergedTopicsMap.set(key, cleaned);
    }
    const mergedTopics = Array.from(mergedTopicsMap.values()).slice(0, 10);

    const id = params.memoryId || `mem_${crypto.randomBytes(6).toString('hex')}`;
    const resolvedTitle = (params.explicitTitle?.trim() || analysis.title || params.sourceLabel).slice(
      0,
      140
    );

    const rawChunks = buildDocumentChunks({
      documentId: id,
      filename: params.sourceLabel,
      textContent: analysis.extractedText,
      pages: params.pages,
      createdAt: nowIso,
    });

    const embeddedChunks = await embedChunksBatch(rawChunks).catch(() => rawChunks);

    const documentIntelligence = await generateDocumentIntelligenceSummary({
      title: resolvedTitle,
      filename: params.sourceLabel,
      sourceType: params.sourceType,
      textContent: analysis.extractedText,
      topics: mergedTopics,
      dates: analysis.dates,
      chunks: embeddedChunks,
      pages: params.pages,
      pageCount: params.pageCount ?? (params.pages?.length || (analysis.extractedText ? 1 : 0)),
      unreadablePages: params.unreadablePages ?? [],
      isScannedOcr: Boolean(params.isScannedOcr),
    });

    const embeddingInput = [
      resolvedTitle,
      params.overrideCategory || analysis.category,
      documentIntelligence.overview || analysis.summary,
      `Topics: ${mergedTopics.join(', ')}`,
      `People: ${analysis.people.join(', ')}`,
      analysis.extractedText.slice(0, 6000),
    ]
      .filter(Boolean)
      .join('\n');

    let embedding: number[] = [];
    try {
      embedding = await embedText(embeddingInput);
    } catch (embedErr) {
      if (embedErr instanceof GeminiUnavailableError && embedErr.statusCode === 503) {
        throw embedErr;
      }
      console.warn('Embedding fallback (continuing without vector):', embedErr);
    }

    const newMemory: StoredMemoryRecord = {
      id,
      title: resolvedTitle,
      category: params.overrideCategory || analysis.category,
      sourceType: params.sourceType,
      sourceLabel: params.sourceLabel,
      sourceUrl: params.sourceUrl,
      mimeType: params.mimeType,
      storagePath: params.attachmentMeta?.storagePath,
      downloadUrl: params.attachmentMeta?.downloadUrl,
      fileSize: params.attachmentMeta?.fileSize,
      fileHash: params.fileHash,
      processingStatus: 'Ready',
      pageCount: documentIntelligence.pageCount,
      unreadablePages: documentIntelligence.unreadablePages,
      chunkCount: embeddedChunks.length,
      documentIntelligence,
      summary: (documentIntelligence.overview || analysis.summary).slice(0, 1200),
      rawContent: analysis.extractedText,
      topics: mergedTopics,
      people: analysis.people,
      dates: analysis.dates,
      connections: [],
      hasEmbedding: embedding.length > 0,
      embedding,
      createdAt: nowIso,
    };

    // Combine existing memories and custom concept nodes as candidate targets for grounding
    const nodeCandidates: StoredMemoryRecord[] = (params.existingNodes || []).map((n) => ({
      id: n.id,
      title: n.title,
      category: n.category,
      sourceType: 'note',
      sourceLabel: n.sourceLabel,
      summary: n.summary,
      rawContent: `${n.title} ${n.summary} ${n.tags.join(' ')}`,
      topics: n.tags,
      people: [],
      dates: [],
      connections: [],
      hasEmbedding: false,
      embedding: [],
      createdAt: n.createdAt,
    }));
    const allTargets = [...params.existingMemories, ...nodeCandidates];
    const targetById = new Map(allTargets.map((t) => [t.id, t]));

    // 1. Build explicit manual root attachments requested by user
    const explicitLinks: Array<MemoryConnection & { isManual?: boolean }> = [];
    const attachedSet = new Set<string>();
    const chosenRelation = params.relationshipType || 'Related to';
    for (const rootId of params.attachedRootIds || []) {
      const cleanId = rootId.trim();
      if (!cleanId || cleanId === id || attachedSet.has(cleanId)) continue;
      const target = targetById.get(cleanId);
      if (!target) continue;
      attachedSet.add(cleanId);
      const shared = target.topics.filter((t) =>
        mergedTopics.some((mt) => mt.toLowerCase() === t.toLowerCase())
      );
      explicitLinks.push({
        targetMemoryId: cleanId,
        reason: `Root attached (${chosenRelation}) to "${target.title}"`,
        score: 0.96,
        sharedEntities: shared.slice(0, 5),
        relationshipType: chosenRelation,
        isManual: true,
      });
    }

    // 2. Build automatic semantic/entity connections for remaining targets
    const autoGrounded = buildGroundedConnections(newMemory, allTargets, attachedSet);
    const allLinks: Array<MemoryConnection & { isManual?: boolean }> = [
      ...explicitLinks,
      ...autoGrounded,
    ];
    const createdConnections = toNodeConnections(newMemory.id, allLinks, nowIso);
    newMemory.connections = allLinks.map(({ isManual: _m, ...rest }) => rest);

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
        (!dl.dueDate
          ? 'No explicit calendar date was found — please set a due date before approving.'
          : undefined),
      status: 'pending',
      createdAt: nowIso,
    }));

    return {
      memory: newMemory,
      chunks: embeddedChunks,
      createdConnections,
      createdSuggestions,
    };
  }

  app.post('/api/ai/extract-text', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    try {
      const {
        title,
        content,
        sourceLabel,
        category,
        tags,
        attachedRootIds,
        relationshipType,
        existingMemories,
        existingNodes,
      } = req.body as {
        title?: string;
        content?: string;
        sourceLabel?: string;
        category?: KnowledgeCategory;
        tags?: unknown;
        attachedRootIds?: unknown;
        relationshipType?: unknown;
        existingMemories?: unknown;
        existingNodes?: unknown;
      };
      if (!content || content.trim().length < 8) {
        res.status(400).json({ error: 'Please enter at least a few words to remember.' });
        return;
      }
      const overrideCategory =
        category && KNOWLEDGE_CATEGORIES.includes(category) ? category : undefined;
      const label = (title || sourceLabel || 'Personal Note').trim().slice(0, 120);
      const result = await extractMemoryStateless({
        sourceType: 'note',
        sourceLabel: label,
        textContent: title ? `Title: ${title.trim()}\n\n${content.trim()}` : content.trim(),
        explicitTitle: title?.trim() || undefined,
        overrideCategory,
        userTags: parseStringArrayField(tags, 8),
        attachedRootIds: parseStringArrayField(attachedRootIds, 12),
        relationshipType: parseRelationshipTypeField(relationshipType),
        existingMemories: normalizeCandidateMemories(existingMemories),
        existingNodes: normalizeCandidateNodes(existingNodes),
      });
      res.status(200).json(result);
    } catch (err) {
      handleApiError(err, res);
    }
  });

  app.post('/api/ai/extract-url', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    try {
      const {
        url,
        mode,
        title,
        category,
        tags,
        attachedRootIds,
        relationshipType,
        existingMemories,
        existingNodes,
      } = req.body as {
        url?: string;
        mode?: 'web' | 'youtube';
        title?: string;
        category?: KnowledgeCategory;
        tags?: unknown;
        attachedRootIds?: unknown;
        relationshipType?: unknown;
        existingMemories?: unknown;
        existingNodes?: unknown;
      };
      if (!url || !url.trim()) {
        res.status(400).json({ error: 'Please provide a valid URL.' });
        return;
      }

      const overrideCategory =
        category && KNOWLEDGE_CATEGORIES.includes(category) ? category : undefined;
      const userTags = parseStringArrayField(tags, 8);
      const parsedRoots = parseStringArrayField(attachedRootIds, 12);
      const chosenRel = parseRelationshipTypeField(relationshipType);
      const candidates = normalizeCandidateMemories(existingMemories);
      const nodeCandidates = normalizeCandidateNodes(existingNodes);
      const isYouTube =
        mode === 'youtube' ||
        /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url.trim());

      if (isYouTube) {
        const yt = await extractYouTubeTranscript(url);
        const result = await extractMemoryStateless({
          sourceType: 'youtube',
          sourceLabel: `YouTube: ${yt.title}`,
          sourceUrl: yt.watchUrl,
          textContent: `Video Title: ${yt.title}\nURL: ${yt.watchUrl}\n\nTranscript:\n${yt.transcript}`,
          explicitTitle: title?.trim() || undefined,
          overrideCategory,
          userTags,
          attachedRootIds: parsedRoots,
          relationshipType: chosenRel,
          existingMemories: candidates,
          existingNodes: nodeCandidates,
        });
        res.status(200).json(result);
        return;
      }

      const web = await extractWebpageContent(url);
      const result = await extractMemoryStateless({
        sourceType: 'url',
        sourceLabel: web.title,
        sourceUrl: web.finalUrl,
        textContent: `Webpage Title: ${web.title}\nURL: ${web.finalUrl}\n\n${web.text}`,
        explicitTitle: title?.trim() || undefined,
        overrideCategory,
        userTags,
        attachedRootIds: parsedRoots,
        relationshipType: chosenRel,
        existingMemories: candidates,
        existingNodes: nodeCandidates,
      });
      res.status(200).json(result);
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
    '/api/ai/extract-file',
    requireFirebaseAuth,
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
      const uid = req.firebaseUser!.uid;
      let savedAttachmentId: string | null = null;
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Please select a PDF, DOCX, TXT, Markdown, or image file.' });
          return;
        }
        if (!file.buffer || file.buffer.length === 0) {
          res.status(400).json({ error: 'The selected file is empty (0 bytes).' });
          return;
        }

        const rawId = typeof req.body?.memoryId === 'string' ? req.body.memoryId : undefined;
        const memoryId = rawId && isSafeId(rawId) ? rawId : `mem_${crypto.randomBytes(6).toString('hex')}`;
        const hasClientStorage =
          req.body?.hasClientStorage === 'true' || req.body?.hasClientStorage === true;

        const explicitTitle =
          typeof req.body?.title === 'string' && req.body.title.trim()
            ? req.body.title.trim().slice(0, 140)
            : undefined;
        const rawCat = typeof req.body?.category === 'string' ? req.body.category : undefined;
        const overrideCategory =
          rawCat && KNOWLEDGE_CATEGORIES.includes(rawCat as KnowledgeCategory)
            ? (rawCat as KnowledgeCategory)
            : undefined;
        const userTags = parseStringArrayField(req.body?.tags, 8);
        const attachedRootIds = parseStringArrayField(req.body?.attachedRootIds, 12);
        const relationshipType = parseRelationshipTypeField(req.body?.relationshipType);

        let parsedExisting: unknown = [];
        if (typeof req.body?.existingMemories === 'string') {
          try {
            parsedExisting = JSON.parse(req.body.existingMemories);
          } catch {
            parsedExisting = [];
          }
        }
        let parsedNodes: unknown = [];
        if (typeof req.body?.existingNodes === 'string') {
          try {
            parsedNodes = JSON.parse(req.body.existingNodes);
          } catch {
            parsedNodes = [];
          }
        }
        const candidates = normalizeCandidateMemories(parsedExisting);
        const nodeCandidates = normalizeCandidateNodes(parsedNodes);

        const ext = path.extname(file.originalname || '').toLowerCase();
        const isTxt =
          file.mimetype === 'text/plain' ||
          file.mimetype === 'text/markdown' ||
          ext === '.txt' ||
          ext === '.md';
        const isDocx = file.mimetype === DOCX_MIME || ext === '.docx';
        const isPdf = file.mimetype === 'application/pdf' || ext === '.pdf';

        const normalizedMime = isTxt
          ? ext === '.md'
            ? 'text/markdown'
            : 'text/plain'
          : isDocx
            ? DOCX_MIME
            : isPdf
              ? 'application/pdf'
              : file.mimetype && file.mimetype !== 'application/octet-stream'
                ? file.mimetype
                : ext === '.png'
                  ? 'image/png'
                  : ext === '.webp'
                    ? 'image/webp'
                    : 'image/jpeg';

        const fileHash = crypto.createHash('sha256').update(file.buffer).digest('hex');

        let attachmentMeta:
          | { storagePath: string; downloadUrl: string; fileSize: number }
          | undefined;
        if (!hasClientStorage) {
          attachmentMeta = saveServerAttachment({
            uid,
            memoryId,
            originalName: file.originalname || 'attachment',
            mimeType: normalizedMime,
            buffer: file.buffer,
          });
          savedAttachmentId = memoryId;
        }

        if (isTxt) {
          const textContent = file.buffer.toString('utf8').trim();
          if (textContent.length < 4) {
            if (savedAttachmentId) deleteServerAttachmentDir(uid, savedAttachmentId);
            res.status(400).json({ error: 'The uploaded text file appears to be empty.' });
            return;
          }
          const result = await extractMemoryStateless({
            memoryId,
            fileHash,
            sourceType: 'txt',
            sourceLabel: file.originalname || 'text-document.txt',
            mimeType: normalizedMime,
            textContent,
            explicitTitle,
            overrideCategory,
            userTags,
            attachedRootIds,
            relationshipType,
            existingMemories: candidates,
            existingNodes: nodeCandidates,
            attachmentMeta,
          });
          res.status(200).json(result);
          return;
        }

        if (isDocx) {
          let docxText: string;
          try {
            docxText = extractTextFromDocxBuffer(file.buffer);
          } catch (docxErr) {
            if (savedAttachmentId) deleteServerAttachmentDir(uid, savedAttachmentId);
            res.status(400).json({
              error: docxErr instanceof Error ? docxErr.message : 'Unable to parse DOCX file.',
            });
            return;
          }
          const result = await extractMemoryStateless({
            memoryId,
            fileHash,
            sourceType: 'docx',
            sourceLabel: file.originalname || 'document.docx',
            mimeType: DOCX_MIME,
            textContent: docxText,
            explicitTitle,
            overrideCategory,
            userTags,
            attachedRootIds,
            relationshipType,
            existingMemories: candidates,
            existingNodes: nodeCandidates,
            attachmentMeta,
          });
          res.status(200).json(result);
          return;
        }

        if (isPdf) {
          let pdfRes: Awaited<ReturnType<typeof extractTextFromPdfBuffer>>;
          try {
            pdfRes = await extractTextFromPdfBuffer(file.buffer);
          } catch (pdfErr) {
            if (savedAttachmentId) deleteServerAttachmentDir(uid, savedAttachmentId);
            res.status(400).json({
              error: pdfErr instanceof Error ? pdfErr.message : 'Unable to parse PDF document.',
            });
            return;
          }

          const pdfFallbackText =
            pdfRes.text ||
            `Scanned PDF document "${file.originalname}" (${pdfRes.pageCount} page(s), ${(file.buffer.length / 1024).toFixed(1)} KB). No selectable text layer was found; the original PDF file is attached and viewable. Add GEMINI_API_KEY in Settings > Secrets for full multimodal OCR.`;

          const result = await extractMemoryStateless({
            memoryId,
            fileHash,
            pages: pdfRes.pages,
            pageCount: pdfRes.pageCount,
            unreadablePages: pdfRes.unreadablePages,
            isScannedOcr: pdfRes.isScanned,
            sourceType: 'pdf',
            sourceLabel: file.originalname || 'document.pdf',
            mimeType: 'application/pdf',
            textContent: pdfFallbackText,
            inlineFile:
              isGeminiConfigured() && (pdfRes.isScanned || file.buffer.length <= 4 * 1024 * 1024)
                ? { mimeType: 'application/pdf', base64Data: file.buffer.toString('base64') }
                : undefined,
            explicitTitle: explicitTitle || pdfRes.title,
            overrideCategory,
            userTags,
            attachedRootIds,
            relationshipType,
            existingMemories: candidates,
            existingNodes: nodeCandidates,
            attachmentMeta,
          });
          res.status(200).json(result);
          return;
        }

        const imageFallbackText = !isGeminiConfigured()
          ? `Image attachment "${file.originalname || 'image'}" (${normalizedMime}, ${(file.buffer.length / 1024).toFixed(1)} KB). The original image is stored and viewable in Source Viewer. Add GEMINI_API_KEY in Settings > Secrets for automatic visual OCR.`
          : undefined;

        const result = await extractMemoryStateless({
          memoryId,
          fileHash,
          sourceType: 'image',
          sourceLabel: file.originalname || 'upload.image',
          mimeType: normalizedMime,
          textContent: imageFallbackText,
          inlineFile: isGeminiConfigured()
            ? { mimeType: normalizedMime, base64Data: file.buffer.toString('base64') }
            : undefined,
          explicitTitle,
          overrideCategory,
          userTags,
          attachedRootIds,
          relationshipType,
          existingMemories: candidates,
          existingNodes: nodeCandidates,
          attachmentMeta,
        });
        res.status(200).json(result);
      } catch (err) {
        if (savedAttachmentId) {
          deleteServerAttachmentDir(uid, savedAttachmentId);
        }
        handleApiError(err, res);
      }
    }
  );

  // --- Mode A: Strict Document-Specific Question Answering ---
  app.post('/api/ai/document-qa', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    try {
      const {
        documentId,
        filename,
        title,
        rawContent,
        documentIntelligence,
        question,
        actionKind,
        chunks,
      } = req.body as {
        documentId?: string;
        filename?: string;
        title?: string;
        rawContent?: string;
        documentIntelligence?: DocumentIntelligenceSummary;
        question?: string;
        actionKind?: DocumentActionKind;
        chunks?: unknown;
      };

      if (!documentId || !isSafeId(documentId)) {
        res.status(400).json({ error: 'Valid active documentId is required.' });
        return;
      }
      if (!question || question.trim().length < 2) {
        res.status(400).json({ error: 'Please ask a question about the opened document.' });
        return;
      }

      const cleanQuestion = question.trim().slice(0, 800);
      // Strict isolation filter BEFORE embedding or ranking
      const activeChunks = normalizeCandidateChunks(chunks).filter(
        (c) => c.documentId === documentId
      );

      const queryEmbedding = await embedText(cleanQuestion).catch(() => []);
      const qaResponse = await answerDocumentQuestion({
        documentId,
        filename: (filename || title || 'Active Document').trim().slice(0, 240),
        title: (title || filename || 'Active Document').trim().slice(0, 200),
        rawContent: String(rawContent || '').slice(0, 240000),
        documentIntelligence,
        chunks: activeChunks,
        question: cleanQuestion,
        actionKind,
        queryEmbedding,
      });

      res.status(200).json(qaResponse);
    } catch (err) {
      handleApiError(err, res);
    }
  });

  // --- Reprocess / Retry Document Analysis & Chunk Indexing ---
  app.post('/api/ai/reprocess-document', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    try {
      const { memory } = req.body as { memory?: Record<string, unknown> };
      if (!memory || typeof memory !== 'object' || !memory.id) {
        res.status(400).json({ error: 'Valid memory payload is required to reprocess.' });
        return;
      }
      const id = String(memory.id);
      if (!isSafeId(id)) {
        res.status(400).json({ error: 'Invalid memory ID.' });
        return;
      }
      const rawContent = String(memory.rawContent || '').trim();
      const sourceLabel = String(memory.sourceLabel || memory.title || 'Document');
      const title = String(memory.title || sourceLabel);
      const sourceType = String(memory.sourceType || 'note') as StoredMemoryRecord['sourceType'];
      const nowIso = new Date().toISOString();

      const rawChunks = buildDocumentChunks({
        documentId: id,
        filename: sourceLabel,
        textContent: rawContent,
        createdAt: String(memory.createdAt || nowIso),
      });
      const embeddedChunks = await embedChunksBatch(rawChunks).catch(() => rawChunks);

      const topics = Array.isArray(memory.topics) ? memory.topics.map(String) : [];
      const dates = Array.isArray(memory.dates) ? memory.dates.map(String) : [];
      const pageNums = embeddedChunks
        .map((c) => c.pageNumber)
        .filter((n): n is number => typeof n === 'number');
      const derivedPageCount =
        Number(memory.pageCount) || (pageNums.length ? Math.max(...pageNums) : 1);

      const documentIntelligence = await generateDocumentIntelligenceSummary({
        title,
        filename: sourceLabel,
        sourceType,
        textContent: rawContent,
        topics,
        dates,
        chunks: embeddedChunks,
        pageCount: derivedPageCount,
        unreadablePages: Array.isArray(memory.unreadablePages)
          ? memory.unreadablePages.map(Number)
          : [],
        isScannedOcr: rawContent.includes('No selectable text layer was found'),
      });

      res.status(200).json({
        memoryId: id,
        summary: documentIntelligence.overview.slice(0, 1200) || String(memory.summary || ''),
        processingStatus: 'Ready',
        pageCount: documentIntelligence.pageCount,
        unreadablePages: documentIntelligence.unreadablePages,
        chunkCount: embeddedChunks.length,
        documentIntelligence,
        chunks: embeddedChunks,
      });
    } catch (err) {
      handleApiError(err, res);
    }
  });

  // --- Mode B: Global Multi-Source Knowledge Explorer (Multi-Turn + Personal + General Distinction) ---
  app.post('/api/ai/search', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    try {
      const {
        query,
        memories,
        chunks,
        nodes,
        nodeConnections,
        tasks,
        deadlines,
        conversationHistory,
      } = req.body as {
        query?: string;
        memories?: unknown;
        chunks?: unknown;
        nodes?: unknown;
        nodeConnections?: unknown;
        tasks?: unknown;
        deadlines?: unknown;
        conversationHistory?: unknown;
      };

      if (!query || query.trim().length < 2) {
        res.status(400).json({ error: 'Please enter a search query or question.' });
        return;
      }

      const candidates = normalizeCandidateMemories(memories);
      const suppliedChunks = normalizeCandidateChunks(chunks);
      const candidateNodes = normalizeCandidateNodes(nodes);
      const candidateConnections = normalizeCandidateConnections(nodeConnections);
      const candidateTasks = normalizeCandidateTasks(tasks);
      const candidateDeadlines = normalizeCandidateDeadlines(deadlines);
      const history = normalizeConversationHistory(conversationHistory);

      const queryPlan = buildContextualSearchQuery(query, history);

      const hasAnyStoredVectors =
        candidates.some((m) => m.embedding.length > 0) ||
        suppliedChunks.some((c) => (c.embedding?.length || 0) > 0);

      let queryEmbedding: number[] = [];
      if (isGeminiConfigured() && hasAnyStoredVectors) {
        queryEmbedding = await embedText(queryPlan.retrievalQuery);
      }

      const retrieved = retrieveWorkspaceContext({
        cleanQuery: queryPlan.cleanQuery,
        retrievalQuery: queryPlan.retrievalQuery,
        isFollowUp: queryPlan.isFollowUp,
        priorCitedIds: queryPlan.priorCitedIds,
        queryEmbedding,
        memories: candidates,
        suppliedChunks,
        nodes: candidateNodes,
        nodeConnections: candidateConnections,
        tasks: candidateTasks,
        deadlines: candidateDeadlines,
      });

      const ragResult = await answerKnowledgeQuery(queryPlan.cleanQuery, retrieved.topMemories, {
        nodes: retrieved.topNodes,
        tasks: retrieved.topTasks,
        deadlines: retrieved.topDeadlines,
        graphNotes: retrieved.graphNotes,
        conversationHistory: history,
        isFollowUp: queryPlan.isFollowUp,
        workspaceHasData:
          candidates.length > 0 || candidateNodes.length > 0 || candidateTasks.length > 0,
      });

      res.json({
        query: queryPlan.cleanQuery,
        answer: ragResult.answer,
        found: ragResult.found,
        answerSource: ragResult.answerSource,
        generalKnowledgeNote: ragResult.generalKnowledgeNote,
        usedGemini: ragResult.usedGemini,
        citations: ragResult.citations,
        matches:
          ragResult.answerSource === 'general'
            ? []
            : retrieved.topMemories.map((m) => ({
                memory: stripEmbedding(m.memory),
                score: Number(m.score.toFixed(3)),
                matchedPageNumber: m.matchedPageNumber,
                matchedSectionHeading: m.matchedSectionHeading,
                matchedExcerpt: m.matchedExcerpt,
              })),
        relatedNodes:
          ragResult.answerSource === 'general'
            ? []
            : retrieved.topNodes.map((n) => ({
                node: n.node,
                score: Number(n.score.toFixed(3)),
                connectionReason: n.connectionReason,
              })),
        relatedTasks:
          ragResult.answerSource === 'general'
            ? []
            : retrieved.topTasks.map((t) => ({
                task: t.task,
                score: Number(t.score.toFixed(3)),
              })),
      });
    } catch (err) {
      handleApiError(err, res);
    }
  });

  app.post('/api/ai/decision', requireFirebaseAuth, async (req: AuthedRequest, res) => {
    try {
      const { title, context, priorities, options, useMemories, memories } = req.body as {
        title?: string;
        context?: string;
        priorities?: string[];
        options?: string[];
        useMemories?: boolean;
        memories?: unknown;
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

      const candidates = normalizeCandidateMemories(memories);
      let contextMemories: StoredMemoryRecord[] = [];
      if (useMemories !== false && candidates.length) {
        const decisionQuery = `${title} ${context || ''} ${cleanPriorities.join(' ')} ${cleanOptions.join(' ')}`;
        const queryVec = await embedText(decisionQuery);
        const minThreshold = queryVec.length ? 0.32 : 0.14;
        contextMemories = candidates
          .map((memory) => {
            const vec =
              queryVec.length && memory.embedding.length
                ? cosineSimilarity(queryVec, memory.embedding)
                : 0;
            const lex = lexicalSimilarity(decisionQuery, memory);
            return { memory, score: queryVec.length && memory.embedding.length ? vec * 0.8 + lex * 0.2 : lex };
          })
          .filter((item) => item.score >= minThreshold)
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

      res.status(200).json({ decision: record });
    } catch (err) {
      handleApiError(err, res);
    }
  });

  // --- Non-Destructive Legacy Local Workspace Migration Endpoints ---
  app.post(
    '/api/migration/export-by-verified-email',
    requireFirebaseAuth,
    (req: AuthedRequest, res) => {
      const fbUser = req.firebaseUser;
      if (!fbUser?.email || !fbUser.email_verified) {
        res.json({ found: false, workspace: null });
        return;
      }
      const localUser = findUserByEmail(fbUser.email);
      if (!localUser) {
        res.json({ found: false, workspace: null });
        return;
      }
      const ws = loadWorkspace(localUser.id);
      res.json({
        found: true,
        workspace: {
          user: toUserProfile(localUser),
          memories: ws.memories,
          deadlineSuggestions: ws.deadlineSuggestions,
          tasks: ws.tasks,
          decisions: ws.decisions,
          preferences: ws.preferences,
        },
      });
    }
  );

  app.post('/api/migration/export-local', requireFirebaseAuth, (req: AuthedRequest, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password) {
      res.status(400).json({ error: 'Legacy account email and password are required.' });
      return;
    }
    const localUser = findUserByEmail(email);
    if (!localUser || !verifyPassword(password, localUser.passwordHash)) {
      res.status(401).json({ error: 'No matching legacy local account found with those credentials.' });
      return;
    }
    const ws = loadWorkspace(localUser.id);
    res.json({
      found: true,
      workspace: {
        user: toUserProfile(localUser),
        memories: ws.memories,
        deadlineSuggestions: ws.deadlineSuggestions,
        tasks: ws.tasks,
        decisions: ws.decisions,
        preferences: ws.preferences,
      },
    });
  });

  // --- Legacy Local Auth & Workspace Endpoints (preserved for backward safety) ---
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

  // --- Legacy Workspace Snapshot & Account ---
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

  // --- Legacy AI Memory Ingestion ---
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
        (!dl.dueDate
          ? 'No explicit calendar date was found — please set a due date before approving.'
          : undefined),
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
      const ragResult = await answerKnowledgeQuery(
        cleanQuery,
        topMatches.map((m) => ({
          memory: m.memory,
          score: m.score,
          matchedPageNumber: null,
          matchedSectionHeading: '',
          matchedExcerpt: m.memory.summary,
        })),
        { workspaceHasData: workspace.memories.length > 0 }
      );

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
      const resolvedDue = dueDate !== undefined ? dueDate : suggestion.dueDate;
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
      priority === 'Critical' || priority === 'High' || priority === 'Low' ? priority : 'Medium';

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

    const { title, description, priority, dueDate, completed, category } =
      req.body as Partial<TaskItem>;
    if (typeof title === 'string' && title.trim().length >= 2) {
      task.title = title.trim().slice(0, 160);
    }
    if (typeof description === 'string') {
      task.description = description.trim().slice(0, 1000);
    }
    if (
      priority === 'Critical' ||
      priority === 'High' ||
      priority === 'Medium' ||
      priority === 'Low'
    ) {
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
