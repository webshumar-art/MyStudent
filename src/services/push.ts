import * as webpush from 'web-push';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  notificationDeliveries,
  notificationPreferences,
  pushSubscriptions,
} from '../db/schema.ts';

export type PushCategory =
  | 'ACADEMIC'
  | 'SOCIAL'
  | 'INVITATIONS'
  | 'EVENTS'
  | 'CHALLENGES'
  | 'SECURITY'
  | 'SYSTEM';

export interface PushServiceStatus {
  configured: boolean;
  publicKey: string | null;
  subject: string | null;
  missingVars: string[];
}

let vapidInitializedForKey: string | null = null;

export function getPushServiceStatus(): PushServiceStatus {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || '').trim();
  const missingVars: string[] = [];
  if (!publicKey) missingVars.push('VAPID_PUBLIC_KEY');
  if (!privateKey) missingVars.push('VAPID_PRIVATE_KEY');
  if (!subject) missingVars.push('VAPID_SUBJECT');

  return {
    configured: Boolean(publicKey && privateKey && subject),
    publicKey: publicKey || null,
    subject: subject || null,
    missingVars,
  };
}

function ensureWebPushConfigured(): boolean {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || '').trim();
  if (!publicKey || !privateKey || !subject) return false;

  const signature = `${publicKey}:${subject}`;
  if (vapidInitializedForKey !== signature) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidInitializedForKey = signature;
  }
  return true;
}

function isPushAllowedByPreferences(
  prefs: typeof notificationPreferences.$inferSelect | undefined,
  category: PushCategory
): boolean {
  if (!prefs) return false; // Safe opt-in default: requires user opt-in
  if (!prefs.pushEnabled) return false;

  switch (category) {
    case 'ACADEMIC':
      return prefs.academicReminders;
    case 'SOCIAL':
      return prefs.socialActivity;
    case 'INVITATIONS':
      return prefs.invitations;
    case 'EVENTS':
      return prefs.events;
    case 'CHALLENGES':
      return prefs.challenges;
    case 'SECURITY':
      return prefs.securityAlerts;
    case 'SYSTEM':
    default:
      return true;
  }
}

export async function sendWebPushToUser(
  userId: string,
  category: PushCategory,
  payload: { title: string; body: string; url?: string; tag?: string },
  options?: { bypassPreferencesForTest?: boolean }
): Promise<{
  attempted: number;
  sent: number;
  failed: number;
  disabledExpired: number;
  configured: boolean;
}> {
  const configured = ensureWebPushConfigured();
  if (!configured) {
    return { attempted: 0, sent: 0, failed: 0, disabledExpired: 0, configured: false };
  }

  if (!options?.bypassPreferencesForTest) {
    const [prefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);

    if (!isPushAllowedByPreferences(prefs, category)) {
      return { attempted: 0, sent: 0, failed: 0, disabledExpired: 0, configured: true };
    }
  }

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.isActive, true)));

  if (subs.length === 0) {
    return { attempted: 0, sent: 0, failed: 0, disabledExpired: 0, configured: true };
  }

  let sent = 0;
  let failed = 0;
  let disabledExpired = 0;

  const jsonPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/',
    tag: payload.tag || `mystudent-${category.toLowerCase()}`,
  });

  for (const sub of subs) {
    if (!sub.endpoint || !sub.p256dh || !sub.authSecret) {
      await db
        .update(pushSubscriptions)
        .set({
          isActive: false,
          lastErrorAt: new Date(),
          lastErrorMessage: 'Suscripción sin claves de cifrado completas.',
          updatedAt: new Date(),
        })
        .where(eq(pushSubscriptions.id, sub.id));
      disabledExpired++;
      continue;
    }

    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.authSecret },
        },
        jsonPayload
      );

      sent++;
      await db
        .update(pushSubscriptions)
        .set({
          lastSuccessAt: new Date(),
          failureCount: 0,
          lastErrorMessage: '',
          updatedAt: new Date(),
        })
        .where(eq(pushSubscriptions.id, sub.id));

      await db.insert(notificationDeliveries).values({
        userId,
        channel: 'PUSH',
        category,
        status: 'SENT',
      });
    } catch (err: unknown) {
      failed++;
      const statusCode = (err as { statusCode?: number })?.statusCode;
      const msg = err instanceof Error ? err.message : 'Error Web Push';
      const isGone = statusCode === 404 || statusCode === 410;

      if (isGone) {
        disabledExpired++;
      }

      await db
        .update(pushSubscriptions)
        .set({
          isActive: isGone ? false : sub.isActive,
          lastErrorAt: new Date(),
          failureCount: sub.failureCount + 1,
          lastErrorMessage: msg.slice(0, 240),
          updatedAt: new Date(),
        })
        .where(eq(pushSubscriptions.id, sub.id));

      await db.insert(notificationDeliveries).values({
        userId,
        channel: 'PUSH',
        category,
        status: 'FAILED',
        errorMessage: isGone ? `Endpoint expirado (${statusCode})` : msg.slice(0, 240),
      });
    }
  }

  return { attempted: subs.length, sent, failed, disabledExpired, configured: true };
}
