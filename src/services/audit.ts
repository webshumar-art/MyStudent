import crypto from 'crypto';
import type { Request } from 'express';
import { db } from '../db/index.ts';
import { adminLogs, systemIncidents } from '../db/schema.ts';

export interface AuditLogInput {
  actorId: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  result?: 'SUCCESS' | 'DENIED' | 'ERROR';
  metadata?: Record<string, unknown>;
  req?: Request;
}

function hashIp(ip: string): string {
  const salt = process.env.ANALYTICS_HASH_SALT || 'mystudent-audit-salt';
  return crypto.createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 16);
}

function extractSafeContext(req?: Request): Record<string, unknown> {
  if (!req) return {};
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    (Array.isArray(forwarded) ? forwarded[0] : String(forwarded || '').split(',')[0]) ||
    req.socket?.remoteAddress ||
    'unknown';
  const ua = String(req.headers['user-agent'] || '').slice(0, 140);
  return {
    method: req.method,
    path: req.originalUrl?.split('?')[0] || req.path,
    ipHash: hashIp(rawIp.trim()),
    userAgent: ua,
  };
}

export async function recordAdminAudit(input: AuditLogInput): Promise<void> {
  try {
    await db.insert(adminLogs).values({
      actorId: input.actorId,
      actorRole: input.actorRole || 'ADMIN',
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      result: input.result || 'SUCCESS',
      metadata: input.metadata || {},
      contextInfo: extractSafeContext(input.req),
    });
  } catch (err) {
    console.error('[Audit] Failed to insert admin_logs row:', err);
  }
}

export async function recordSystemIncident(input: {
  source?: string;
  severity?: 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';
  title: string;
  details?: string;
}): Promise<void> {
  try {
    const safeTitle = String(input.title || 'Error de sistema').slice(0, 240);
    // Strip any accidental bearer/key fragments before persisting
    const safeDetails = String(input.details || '')
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
      .replace(/re_[A-Za-z0-9_]+/g, '[REDACTED_KEY]')
      .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[REDACTED_DB_URL]')
      .slice(0, 1500);

    await db.insert(systemIncidents).values({
      source: (input.source || 'API').slice(0, 40),
      severity: input.severity || 'ERROR',
      title: safeTitle,
      details: safeDetails,
      status: 'OPEN',
    });
  } catch (err) {
    console.error('[Monitor] Failed to record system incident:', err);
  }
}
