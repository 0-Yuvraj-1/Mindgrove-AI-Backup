import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isSafeId } from './security.ts';

const ATTACHMENTS_ROOT = path.join(process.cwd(), '.mindgrove-data', 'attachments');
const SECRET_FILE = path.join(process.cwd(), '.mindgrove-data', '.session-secret');

function getAttachmentHmacSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const dataDir = path.dirname(SECRET_FILE);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  }
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, 'utf8').trim();
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
  return generated;
}

export function sanitizeAttachmentFilename(raw: string): string {
  const base = path.basename(raw || 'attachment');
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || 'attachment';
}

export function signAttachmentToken(uid: string, memoryId: string, safeName: string): string {
  return crypto
    .createHmac('sha256', getAttachmentHmacSecret())
    .update(`att:${uid}:${memoryId}:${safeName}`)
    .digest('base64url');
}

export function verifyAttachmentToken(
  uid: string,
  memoryId: string,
  safeName: string,
  sig: string
): boolean {
  if (!sig) return false;
  const expected = signAttachmentToken(uid, memoryId, safeName);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

export function saveServerAttachment(params: {
  uid: string;
  memoryId: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}): { storagePath: string; downloadUrl: string; fileSize: number } {
  if (!isSafeId(params.uid) || !isSafeId(params.memoryId)) {
    throw new Error('Invalid attachment identifier.');
  }
  const safeName = sanitizeAttachmentFilename(params.originalName);
  const targetDir = path.join(ATTACHMENTS_ROOT, params.uid, params.memoryId);
  fs.mkdirSync(targetDir, { recursive: true, mode: 0o700 });

  const filePath = path.join(targetDir, safeName);
  const metaPath = path.join(targetDir, `${safeName}.meta.json`);
  fs.writeFileSync(filePath, params.buffer, { mode: 0o600 });
  fs.writeFileSync(
    metaPath,
    JSON.stringify({ mimeType: params.mimeType || 'application/octet-stream' }),
    { mode: 0o600 }
  );

  const sig = signAttachmentToken(params.uid, params.memoryId, safeName);
  return {
    storagePath: `server://attachments/${params.uid}/${params.memoryId}/${safeName}`,
    downloadUrl: `/api/attachments/${encodeURIComponent(params.uid)}/${encodeURIComponent(params.memoryId)}/${encodeURIComponent(safeName)}?sig=${encodeURIComponent(sig)}`,
    fileSize: params.buffer.length,
  };
}

export function readServerAttachment(params: {
  uid: string;
  memoryId: string;
  fileName: string;
  sig: string;
}): { filePath: string; mimeType: string } | null {
  if (!isSafeId(params.uid) || !isSafeId(params.memoryId)) return null;
  const safeName = sanitizeAttachmentFilename(params.fileName);
  if (!verifyAttachmentToken(params.uid, params.memoryId, safeName, params.sig)) {
    return null;
  }

  const targetDir = path.resolve(ATTACHMENTS_ROOT, params.uid, params.memoryId);
  const filePath = path.resolve(targetDir, safeName);
  if (!filePath.startsWith(targetDir + path.sep) || !fs.existsSync(filePath)) {
    return null;
  }

  let mimeType = 'application/octet-stream';
  const metaPath = path.resolve(targetDir, `${safeName}.meta.json`);
  if (fs.existsSync(metaPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { mimeType?: string };
      if (parsed.mimeType) mimeType = parsed.mimeType;
    } catch {
      // Fallback to default MIME
    }
  }
  return { filePath, mimeType };
}

export function deleteServerAttachmentDir(uid: string, memoryId: string): void {
  if (!isSafeId(uid) || !isSafeId(memoryId)) return;
  const targetDir = path.resolve(ATTACHMENTS_ROOT, uid, memoryId);
  const rootResolved = path.resolve(ATTACHMENTS_ROOT);
  if (!targetDir.startsWith(rootResolved + path.sep)) return;
  if (fs.existsSync(targetDir)) {
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
}
