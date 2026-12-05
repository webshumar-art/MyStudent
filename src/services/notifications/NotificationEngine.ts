import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  notificationDeliveries,
  notificationPreferences,
  notifications,
} from '../../db/schema.ts';
import { hasExtendedNotificationSchema } from '../audio/audioSchema.ts';
import { getPushServiceStatus, sendWebPushToUser, type PushCategory } from '../push.ts';
import { broadcastToUser } from '../realtime.ts';

export type NotificationCategory = PushCategory | 'ROOMS';

export interface NotificationDispatchPayload {
  userId: string;
  category: NotificationCategory;
  type: string;
  title: string;
  body: string;
  linkPath?: string;
  tag?: string;
  dedupKey?: string;
  dedupWindowMinutes?: number;
  channels?: {
    inApp?: boolean;
    push?: boolean;
  };
  bypassQuietHours?: boolean;
}

export interface NotificationDispatchResult {
  inAppId: string | null;
  deduplicated: boolean;
  quietHoursDeferred: boolean;
  push: {
    attempted: number;
    sent: number;
    failed: number;
    configured: boolean;
    fcmReady: boolean;
    apnsMetaReady: boolean;
  };
}

const recentDedupCache = new Map<string, number>();

function isWithinQuietHours(
  startHHMM: string | null | undefined,
  endHHMM: string | null | undefined,
  timezone: string | null | undefined
): boolean {
  if (!startHHMM || !endHHMM) return false;
  if (!/^\d{2}:\d{2}$/.test(startHHMM) || !/^\d{2}:\d{2}$/.test(endHHMM)) return false;

  try {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Europe/Madrid',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = fmt.format(now).split(':');
    const nowMinutes = Number(parts[0]) * 60 + Number(parts[1]);
    const [sh, sm] = startHHMM.split(':').map(Number);
    const [eh, em] = endHHMM.split(':').map(Number);
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    if (startMin === endMin) return false;
    if (startMin < endMin) {
      return nowMinutes >= startMin && nowMinutes < endMin;
    }
    // Overnight window (e.g., 23:00 -> 07:30)
    return nowMinutes >= startMin || nowMinutes < endMin;
  } catch {
    return false;
  }
}

export function getNotificationChannelCapabilities() {
  const push = getPushServiceStatus();
  const fcmServerKeyPresent = Boolean(
    (process.env.FCM_SERVER_KEY || process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim()
  );
  return {
    webPushConfigured: push.configured,
    vapidPublicKey: push.publicKey,
    fcmReady: fcmServerKeyPresent,
    apnsMetaReady: push.configured,
    inAppRealtimeReady: true,
  };
}

export async function getEffectiveNotificationPreferences(userId: string) {
  const extended = await hasExtendedNotificationSchema();
  if (extended) {
    const [row] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);
    if (row) return { ...row, extendedReady: true };
    const [created] = await db
      .insert(notificationPreferences)
      .values({ userId })
      .onConflictDoNothing()
      .returning();
    if (created) return { ...created, extendedReady: true };
  }

  const [baseRow] = await db
    .select({
      userId: notificationPreferences.userId,
      pushEnabled: notificationPreferences.pushEnabled,
      emailEnabled: notificationPreferences.emailEnabled,
      academicReminders: notificationPreferences.academicReminders,
      socialActivity: notificationPreferences.socialActivity,
      invitations: notificationPreferences.invitations,
      events: notificationPreferences.events,
      challenges: notificationPreferences.challenges,
      securityAlerts: notificationPreferences.securityAlerts,
      unsubscribedOptionalEmails: notificationPreferences.unsubscribedOptionalEmails,
      updatedAt: notificationPreferences.updatedAt,
    })
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
    .limit(1);

  if (baseRow) {
    return {
      ...baseRow,
      roomActivity: true,
      quietHoursStart: null as string | null,
      quietHoursEnd: null as string | null,
      timezone: 'Europe/Madrid',
      extendedReady: false,
    };
  }

  return {
    userId,
    pushEnabled: false,
    emailEnabled: true,
    academicReminders: true,
    socialActivity: true,
    invitations: true,
    events: true,
    challenges: true,
    securityAlerts: true,
    roomActivity: true,
    quietHoursStart: null as string | null,
    quietHoursEnd: null as string | null,
    timezone: 'Europe/Madrid',
    unsubscribedOptionalEmails: false,
    updatedAt: new Date(),
    extendedReady: false,
  };
}

export async function dispatchNotification(
  input: NotificationDispatchPayload
): Promise<NotificationDispatchResult> {
  const caps = getNotificationChannelCapabilities();
  const dedupWindowMs = Math.max(1, input.dedupWindowMinutes ?? 10) * 60_000;

  if (input.dedupKey) {
    const memKey = `${input.userId}:${input.dedupKey}`;
    const lastTs = recentDedupCache.get(memKey);
    if (lastTs && Date.now() - lastTs < dedupWindowMs) {
      return {
        inAppId: null,
        deduplicated: true,
        quietHoursDeferred: false,
        push: {
          attempted: 0,
          sent: 0,
          failed: 0,
          configured: caps.webPushConfigured,
          fcmReady: caps.fcmReady,
          apnsMetaReady: caps.apnsMetaReady,
        },
      };
    }

    const extended = await hasExtendedNotificationSchema();
    if (extended) {
      const since = new Date(Date.now() - dedupWindowMs);
      const [recent] = await db
        .select({ id: notificationDeliveries.id })
        .from(notificationDeliveries)
        .where(
          and(
            eq(notificationDeliveries.userId, input.userId),
            eq(notificationDeliveries.dedupKey, input.dedupKey),
            gte(notificationDeliveries.createdAt, since)
          )
        )
        .orderBy(desc(notificationDeliveries.createdAt))
        .limit(1);
      if (recent) {
        recentDedupCache.set(memKey, Date.now());
        return {
          inAppId: null,
          deduplicated: true,
          quietHoursDeferred: false,
          push: {
            attempted: 0,
            sent: 0,
            failed: 0,
            configured: caps.webPushConfigured,
            fcmReady: caps.fcmReady,
            apnsMetaReady: caps.apnsMetaReady,
          },
        };
      }
    }
    recentDedupCache.set(memKey, Date.now());
  }

  const prefs = await getEffectiveNotificationPreferences(input.userId);
  const inQuiet =
    !input.bypassQuietHours &&
    input.category !== 'SECURITY' &&
    isWithinQuietHours(prefs.quietHoursStart, prefs.quietHoursEnd, prefs.timezone);

  const allowInApp = input.channels?.inApp !== false;
  const categoryAllowed = (() => {
    switch (input.category) {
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
      case 'ROOMS':
        return prefs.roomActivity !== false;
      default:
        return true;
    }
  })();

  let inAppId: string | null = null;
  if (allowInApp) {
    const [created] = await db
      .insert(notifications)
      .values({
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        linkPath: input.linkPath || '/',
      })
      .returning({ id: notifications.id });
    inAppId = created?.id || null;

    broadcastToUser(input.userId, {
      type: 'notification:new',
      payload: {
        id: inAppId,
        category: input.category,
        title: input.title,
        body: input.body,
        linkPath: input.linkPath || '/',
        quietHours: inQuiet,
      },
    });
  }

  let pushSummary = {
    attempted: 0,
    sent: 0,
    failed: 0,
    configured: caps.webPushConfigured,
    fcmReady: caps.fcmReady,
    apnsMetaReady: caps.apnsMetaReady,
  };

  if (input.channels?.push !== false && categoryAllowed && !inQuiet) {
    const pushCategory: PushCategory =
      input.category === 'ROOMS' ? 'SOCIAL' : input.category;
    const res = await sendWebPushToUser(input.userId, pushCategory, {
      title: input.title,
      body: input.body,
      url: input.linkPath || '/',
      tag: input.tag || `mystudent-${input.category.toLowerCase()}`,
    });
    pushSummary = {
      attempted: res.attempted,
      sent: res.sent,
      failed: res.failed,
      configured: res.configured,
      fcmReady: caps.fcmReady,
      apnsMetaReady: caps.apnsMetaReady,
    };
  }

  return {
    inAppId,
    deduplicated: false,
    quietHoursDeferred: inQuiet,
    push: pushSummary,
  };
}
