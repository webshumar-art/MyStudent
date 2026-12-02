import crypto from 'crypto';
import JSZip from 'jszip';
import { and, count, eq, gte, inArray, lte } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { aiBudgetConfig, aiDocuments, uploadedFiles } from '../../db/schema.ts';
import { getSmartStudySchemaStatus } from '../smartStudySchema.ts';
import { getSupabaseAdminClient } from '../supabase-admin.ts';
import type { ResolvedDocumentInput } from './types.ts';

export const ALLOWED_AI_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
  'text/csv',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export type AIStorageMode = 'PERMANENT' | 'TEMPORARY';

const PRIVATE_STORAGE_BUCKET =
  (process.env.SUPABASE_STORAGE_BUCKET || 'mystudent-private-docs').trim() || 'mystudent-private-docs';

export function sanitizeFileName(name: string): string {
  return (
    String(name || 'documento')
      .replace(/[^\w.\-\s()áéíóúÁÉÍÓÚñÑ]/g, '_')
      .trim()
      .slice(0, 120) || 'documento'
  );
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file('word/document.xml')?.async('string');
    if (!docXml) return '';

    const withBreaks = docXml
      .replace(/<\/w:p>/g, '\n')
      .replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<w:tab[^>]*\/>/g, '\t')
      .replace(/<[^>]+>/g, '');

    return decodeXmlEntities(withBreaks)
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 80000);
  } catch {
    return '';
  }
}

async function tryUploadToSupabaseStorage(params: {
  userId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  storageMode: AIStorageMode;
}): Promise<string | null> {
  const admin = getSupabaseAdminClient();
  if (!admin) return null;

  const safeSlug = params.fileName.replace(/[^\w.-]/g, '_').slice(0, 60);
  const folder = params.storageMode === 'TEMPORARY' ? 'temp' : 'permanent';
  const objectPath = `${params.userId}/${folder}/${crypto.randomUUID()}_${safeSlug}`;

  try {
    const { error } = await admin.storage
      .from(PRIVATE_STORAGE_BUCKET)
      .upload(objectPath, params.buffer, {
        contentType: params.mimeType,
        upsert: false,
      });

    if (error) {
      return null;
    }
    return objectPath;
  } catch {
    return null;
  }
}

async function tryReadFromSupabaseStorage(storagePath: string): Promise<string | undefined> {
  const admin = getSupabaseAdminClient();
  if (!admin || !storagePath) return undefined;
  try {
    const { data, error } = await admin.storage.from(PRIVATE_STORAGE_BUCKET).download(storagePath);
    if (error || !data) return undefined;
    const arrBuf = await data.arrayBuffer();
    return Buffer.from(arrBuf).toString('base64');
  } catch {
    return undefined;
  }
}

async function tryRemoveFromSupabaseStorage(paths: string[]): Promise<void> {
  const cleanPaths = paths.map((p) => p.trim()).filter(Boolean);
  if (cleanPaths.length === 0) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;
  try {
    await admin.storage.from(PRIVATE_STORAGE_BUCKET).remove(cleanPaths);
  } catch {
    // Non-fatal: DB row cleanup still completes cleanly
  }
}

export interface StoredAIDocumentSummary {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  subjectId: string | null;
  status: string;
  storageMode: AIStorageMode;
  expiresAt: Date | null;
  batchId: string | null;
  retentionExpiresAt: Date | null;
  createdAt: Date;
}

export async function listUserAIDocuments(userId: string, limit = 40): Promise<StoredAIDocumentSummary[]> {
  const schema = await getSmartStudySchemaStatus();
  if (schema.aiDocumentsExtended) {
    const rows = await db
      .select({
        id: aiDocuments.id,
        fileName: aiDocuments.fileName,
        mimeType: aiDocuments.mimeType,
        sizeBytes: aiDocuments.sizeBytes,
        subjectId: aiDocuments.subjectId,
        status: aiDocuments.status,
        storageMode: aiDocuments.storageMode,
        expiresAt: aiDocuments.expiresAt,
        batchId: aiDocuments.batchId,
        retentionExpiresAt: aiDocuments.retentionExpiresAt,
        createdAt: aiDocuments.createdAt,
      })
      .from(aiDocuments)
      .where(eq(aiDocuments.userId, userId))
      .orderBy(aiDocuments.createdAt)
      .limit(limit);

    const nowMs = Date.now();
    return rows
      .filter((r) => !(r.storageMode === 'TEMPORARY' && r.expiresAt && new Date(r.expiresAt).getTime() <= nowMs))
      .reverse()
      .map((r) => ({
        ...r,
        storageMode: r.storageMode === 'TEMPORARY' ? 'TEMPORARY' : 'PERMANENT',
      }));
  }

  const rows = await db
    .select({
      id: aiDocuments.id,
      fileName: aiDocuments.fileName,
      mimeType: aiDocuments.mimeType,
      sizeBytes: aiDocuments.sizeBytes,
      subjectId: aiDocuments.subjectId,
      status: aiDocuments.status,
      retentionExpiresAt: aiDocuments.retentionExpiresAt,
      createdAt: aiDocuments.createdAt,
    })
    .from(aiDocuments)
    .where(eq(aiDocuments.userId, userId))
    .limit(limit);

  return rows.reverse().map((r) => ({
    ...r,
    storageMode: 'PERMANENT' as const,
    expiresAt: null,
    batchId: null,
  }));
}

export async function processAndStoreAIDocument(params: {
  userId: string;
  subjectId?: string | null;
  fileName: string;
  mimeType: string;
  dataBase64: string;
  maxFileBytes: number;
  maxFilesPerDay: number;
  storageMode?: AIStorageMode;
  expiresInMinutes?: number;
  batchId?: string | null;
}): Promise<StoredAIDocumentSummary> {
  const safeName = sanitizeFileName(params.fileName);
  const storageMode: AIStorageMode = params.storageMode === 'TEMPORARY' ? 'TEMPORARY' : 'PERMANENT';
  let mimeType = String(params.mimeType || '').toLowerCase().trim();

  if (!mimeType || mimeType === 'application/octet-stream') {
    const lower = safeName.toLowerCase();
    if (lower.endsWith('.md')) mimeType = 'text/markdown';
    else if (lower.endsWith('.txt')) mimeType = 'text/plain';
    else if (lower.endsWith('.csv')) mimeType = 'text/csv';
    else if (lower.endsWith('.docx'))
      mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    else if (lower.endsWith('.pdf')) mimeType = 'application/pdf';
    else if (lower.endsWith('.png')) mimeType = 'image/png';
    else if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) mimeType = 'image/jpeg';
    else if (lower.endsWith('.webp')) mimeType = 'image/webp';
  }

  if (!ALLOWED_AI_MIME_TYPES.has(mimeType)) {
    throw new Error(
      'Formato no compatible. Sube PDF, DOCX, TXT, Markdown, CSV o imagen (PNG, JPG, WEBP).'
    );
  }

  const cleanBase64 = params.dataBase64.includes(',')
    ? params.dataBase64.split(',')[1]
    : params.dataBase64;
  const buffer = Buffer.from(cleanBase64, 'base64');

  if (buffer.length === 0) {
    throw new Error('El archivo está vacío o no se pudo decodificar.');
  }
  if (buffer.length > params.maxFileBytes) {
    const mb = (params.maxFileBytes / (1024 * 1024)).toFixed(1);
    throw new Error(`El archivo supera el máximo permitido de ${mb} MB para tu plan.`);
  }

  // Daily guardrail: temporary activity files enjoy a generous multiplier while keeping abuse bounded
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const [{ value: todayCount }] = await db
    .select({ value: count() })
    .from(aiDocuments)
    .where(and(eq(aiDocuments.userId, params.userId), gte(aiDocuments.createdAt, startOfDay)));

  const effectiveDailyCap =
    storageMode === 'TEMPORARY' ? Math.max(params.maxFilesPerDay * 3, 25) : params.maxFilesPerDay;
  if (Number(todayCount || 0) >= effectiveDailyCap) {
    throw new Error(
      `Has alcanzado el límite diario de ${effectiveDailyCap} subidas en MyStudent AI.`
    );
  }

  let extractedText = '';
  let storeBinary = false;

  if (mimeType === 'text/plain' || mimeType === 'text/markdown' || mimeType === 'text/csv') {
    extractedText = buffer.toString('utf-8').slice(0, 80000);
  } else if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    extractedText = await extractTextFromDocx(buffer);
    if (!extractedText) {
      throw new Error('No se pudo extraer texto legible del documento Word (.docx).');
    }
  } else if (mimeType === 'application/pdf' || mimeType.startsWith('image/')) {
    storeBinary = true;
    extractedText = `[Archivo multimodal ${mimeType}: ${safeName} (${Math.round(buffer.length / 1024)} KB)]`;
  }

  const schema = await getSmartStudySchemaStatus();
  let uploadedFileId: string | null = null;
  let storagePath: string | null = null;

  if (storeBinary) {
    if (schema.aiDocumentsExtended) {
      storagePath = await tryUploadToSupabaseStorage({
        userId: params.userId,
        fileName: safeName,
        mimeType,
        buffer,
        storageMode,
      });
    }
    if (!storagePath) {
      const [uploaded] = await db
        .insert(uploadedFiles)
        .values({
          ownerId: params.userId,
          bucket: storageMode === 'TEMPORARY' ? 'ai_temp_docs' : 'ai_docs',
          fileName: safeName,
          mimeType,
          sizeBytes: buffer.length,
          dataBase64: cleanBase64,
        })
        .returning({ id: uploadedFiles.id });
      uploadedFileId = uploaded.id;
    }
  }

  const expiresMinutes = Math.min(1440, Math.max(15, Number(params.expiresInMinutes || 240)));
  const tempExpiresAt =
    storageMode === 'TEMPORARY' ? new Date(Date.now() + expiresMinutes * 60_000) : null;

  let retentionDays = 90;
  try {
    const [budget] = await db
      .select({ retentionDays: aiBudgetConfig.retentionDays })
      .from(aiBudgetConfig)
      .where(eq(aiBudgetConfig.id, 'default'))
      .limit(1);
    retentionDays = Math.max(7, Number(budget?.retentionDays || 90));
  } catch {
    retentionDays = 90;
  }
  const retentionExpiresAt =
    storageMode === 'TEMPORARY'
      ? tempExpiresAt!
      : new Date(Date.now() + retentionDays * 86400 * 1000);

  if (schema.aiDocumentsExtended) {
    const [doc] = await db
      .insert(aiDocuments)
      .values({
        userId: params.userId,
        subjectId: params.subjectId || null,
        uploadedFileId,
        fileName: safeName,
        mimeType,
        sizeBytes: buffer.length,
        extractedText,
        status: 'READY',
        storageMode,
        expiresAt: tempExpiresAt,
        batchId: params.batchId ? String(params.batchId).slice(0, 80) : null,
        storagePath,
        retentionExpiresAt,
      })
      .returning({
        id: aiDocuments.id,
        fileName: aiDocuments.fileName,
        mimeType: aiDocuments.mimeType,
        sizeBytes: aiDocuments.sizeBytes,
        subjectId: aiDocuments.subjectId,
        status: aiDocuments.status,
        storageMode: aiDocuments.storageMode,
        expiresAt: aiDocuments.expiresAt,
        batchId: aiDocuments.batchId,
        retentionExpiresAt: aiDocuments.retentionExpiresAt,
        createdAt: aiDocuments.createdAt,
      });

    return {
      ...doc,
      storageMode: doc.storageMode === 'TEMPORARY' ? 'TEMPORARY' : 'PERMANENT',
    };
  }

  const [doc] = await db
    .insert(aiDocuments)
    .values({
      userId: params.userId,
      subjectId: params.subjectId || null,
      uploadedFileId,
      fileName: safeName,
      mimeType,
      sizeBytes: buffer.length,
      extractedText,
      status: 'READY',
      retentionExpiresAt,
    })
    .returning({
      id: aiDocuments.id,
      fileName: aiDocuments.fileName,
      mimeType: aiDocuments.mimeType,
      sizeBytes: aiDocuments.sizeBytes,
      subjectId: aiDocuments.subjectId,
      status: aiDocuments.status,
      retentionExpiresAt: aiDocuments.retentionExpiresAt,
      createdAt: aiDocuments.createdAt,
    });

  return {
    ...doc,
    storageMode,
    expiresAt: tempExpiresAt,
    batchId: params.batchId ? String(params.batchId).slice(0, 80) : null,
  };
}

export async function deleteUserAIDocument(userId: string, docId: string): Promise<boolean> {
  const schema = await getSmartStudySchemaStatus();
  if (schema.aiDocumentsExtended) {
    const [deleted] = await db
      .delete(aiDocuments)
      .where(and(eq(aiDocuments.id, docId), eq(aiDocuments.userId, userId)))
      .returning({
        id: aiDocuments.id,
        uploadedFileId: aiDocuments.uploadedFileId,
        storagePath: aiDocuments.storagePath,
      });
    if (!deleted) return false;
    if (deleted.uploadedFileId) {
      await db
        .delete(uploadedFiles)
        .where(and(eq(uploadedFiles.id, deleted.uploadedFileId), eq(uploadedFiles.ownerId, userId)));
    }
    if (deleted.storagePath) {
      await tryRemoveFromSupabaseStorage([deleted.storagePath]);
    }
    return true;
  }

  const [deleted] = await db
    .delete(aiDocuments)
    .where(and(eq(aiDocuments.id, docId), eq(aiDocuments.userId, userId)))
    .returning({
      id: aiDocuments.id,
      uploadedFileId: aiDocuments.uploadedFileId,
    });
  if (!deleted) return false;
  if (deleted.uploadedFileId) {
    await db
      .delete(uploadedFiles)
      .where(and(eq(uploadedFiles.id, deleted.uploadedFileId), eq(uploadedFiles.ownerId, userId)));
  }
  return true;
}

export async function cleanupExpiredTempDocuments(userId?: string): Promise<number> {
  try {
    const schema = await getSmartStudySchemaStatus();
    const now = new Date();

    if (schema.aiDocumentsExtended) {
      const condition = userId
        ? and(
            eq(aiDocuments.userId, userId),
            eq(aiDocuments.storageMode, 'TEMPORARY'),
            lte(aiDocuments.expiresAt, now)
          )
        : and(eq(aiDocuments.storageMode, 'TEMPORARY'), lte(aiDocuments.expiresAt, now));

      const expired = await db
        .delete(aiDocuments)
        .where(condition)
        .returning({
          id: aiDocuments.id,
          uploadedFileId: aiDocuments.uploadedFileId,
          storagePath: aiDocuments.storagePath,
        });

      if (expired.length === 0) return 0;

      const fileIds = expired.map((d) => d.uploadedFileId).filter(Boolean) as string[];
      if (fileIds.length > 0) {
        await db.delete(uploadedFiles).where(inArray(uploadedFiles.id, fileIds));
      }
      const paths = expired.map((d) => d.storagePath).filter(Boolean) as string[];
      if (paths.length > 0) {
        await tryRemoveFromSupabaseStorage(paths);
      }
      return expired.length;
    }

    // Fallback cleanup using retentionExpiresAt when extended columns aren't migrated yet
    const condition = userId
      ? and(eq(aiDocuments.userId, userId), lte(aiDocuments.retentionExpiresAt, now))
      : lte(aiDocuments.retentionExpiresAt, now);

    const expired = await db
      .delete(aiDocuments)
      .where(condition)
      .returning({
        id: aiDocuments.id,
        uploadedFileId: aiDocuments.uploadedFileId,
      });

    const fileIds = expired.map((d) => d.uploadedFileId).filter(Boolean) as string[];
    if (fileIds.length > 0) {
      await db.delete(uploadedFiles).where(inArray(uploadedFiles.id, fileIds));
    }
    return expired.length;
  } catch (err) {
    console.warn('cleanupExpiredTempDocuments warning:', err);
    return 0;
  }
}

export async function cleanupTempBatch(
  userId: string,
  options?: { batchId?: string | null; allTemporary?: boolean }
): Promise<number> {
  const schema = await getSmartStudySchemaStatus();
  if (!schema.aiDocumentsExtended) {
    return cleanupExpiredTempDocuments(userId);
  }

  const condition = options?.batchId
    ? and(
        eq(aiDocuments.userId, userId),
        eq(aiDocuments.storageMode, 'TEMPORARY'),
        eq(aiDocuments.batchId, options.batchId)
      )
    : options?.allTemporary
    ? and(eq(aiDocuments.userId, userId), eq(aiDocuments.storageMode, 'TEMPORARY'))
    : and(
        eq(aiDocuments.userId, userId),
        eq(aiDocuments.storageMode, 'TEMPORARY'),
        lte(aiDocuments.expiresAt, new Date())
      );

  const deleted = await db
    .delete(aiDocuments)
    .where(condition)
    .returning({
      id: aiDocuments.id,
      uploadedFileId: aiDocuments.uploadedFileId,
      storagePath: aiDocuments.storagePath,
    });

  if (deleted.length === 0) return 0;

  const fileIds = deleted.map((d) => d.uploadedFileId).filter(Boolean) as string[];
  if (fileIds.length > 0) {
    await db
      .delete(uploadedFiles)
      .where(and(eq(uploadedFiles.ownerId, userId), inArray(uploadedFiles.id, fileIds)));
  }
  const paths = deleted.map((d) => d.storagePath).filter(Boolean) as string[];
  if (paths.length > 0) {
    await tryRemoveFromSupabaseStorage(paths);
  }
  return deleted.length;
}

export async function resolveOwnedDocuments(
  userId: string,
  documentIds: string[]
): Promise<ResolvedDocumentInput[]> {
  if (!documentIds || documentIds.length === 0) return [];
  const uniqueIds = Array.from(new Set(documentIds.filter(Boolean))).slice(0, 12);
  const schema = await getSmartStudySchemaStatus();

  const docs = schema.aiDocumentsExtended
    ? await db
        .select({
          id: aiDocuments.id,
          fileName: aiDocuments.fileName,
          mimeType: aiDocuments.mimeType,
          extractedText: aiDocuments.extractedText,
          uploadedFileId: aiDocuments.uploadedFileId,
          storageMode: aiDocuments.storageMode,
          expiresAt: aiDocuments.expiresAt,
          storagePath: aiDocuments.storagePath,
        })
        .from(aiDocuments)
        .where(and(eq(aiDocuments.userId, userId), inArray(aiDocuments.id, uniqueIds)))
    : await db
        .select({
          id: aiDocuments.id,
          fileName: aiDocuments.fileName,
          mimeType: aiDocuments.mimeType,
          extractedText: aiDocuments.extractedText,
          uploadedFileId: aiDocuments.uploadedFileId,
        })
        .from(aiDocuments)
        .where(and(eq(aiDocuments.userId, userId), inArray(aiDocuments.id, uniqueIds)));

  const nowMs = Date.now();
  const validDocs = docs.filter((d) => {
    const ext = d as { storageMode?: string; expiresAt?: Date | null };
    if (ext.storageMode === 'TEMPORARY' && ext.expiresAt && new Date(ext.expiresAt).getTime() <= nowMs) {
      return false;
    }
    return true;
  });

  const fileIds = validDocs.map((d) => d.uploadedFileId).filter(Boolean) as string[];
  const files =
    fileIds.length > 0
      ? await db
          .select({ id: uploadedFiles.id, dataBase64: uploadedFiles.dataBase64 })
          .from(uploadedFiles)
          .where(and(eq(uploadedFiles.ownerId, userId), inArray(uploadedFiles.id, fileIds)))
      : [];

  const fileMap = new Map(files.map((f) => [f.id, f.dataBase64]));

  const resolved: ResolvedDocumentInput[] = [];
  for (const d of validDocs) {
    let dataBase64 = d.uploadedFileId ? fileMap.get(d.uploadedFileId) : undefined;
    const storagePath = (d as { storagePath?: string | null }).storagePath;
    if (!dataBase64 && storagePath) {
      dataBase64 = await tryReadFromSupabaseStorage(storagePath);
    }
    resolved.push({
      id: d.id,
      fileName: d.fileName,
      mimeType: d.mimeType,
      extractedText: d.extractedText,
      dataBase64,
    });
  }

  return resolved;
}
