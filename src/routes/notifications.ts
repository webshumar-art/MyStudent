import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminAnnouncements,
  adminAnnouncementRecipients,
  notificationPreferences,
  notifications,
  pushSubscriptions,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { processDueRemindersForUser } from '../services/reminders.ts';
import { getPushServiceStatus, sendWebPushToUser } from '../services/push.ts';
import { getEmailServiceStatus } from '../services/email.ts';
import {
  getEffectiveNotificationPreferences,
  getNotificationChannelCapabilities,
} from '../services/notifications/NotificationEngine.ts';
import { hasExtendedNotificationSchema } from '../services/audio/audioSchema.ts';

const router = Router();
router.use(requireAuth);

async function getOrInitPreferences(userId: string) {
  const extended = await hasExtendedNotificationSchema();
  if (extended) {
    const [existing] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);
    if (existing) return existing;

    const [created] = await db
      .insert(notificationPreferences)
      .values({ userId })
      .onConflictDoNothing()
      .returning();

    if (created) return created;
  }
  return getEffectiveNotificationPreferences(userId);
}

router.get('/', async (req: AuthRequest, res) => {
  try {
    await processDueRemindersForUser(req.profile!.id);
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.profile!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    const unreadCount = rows.filter((n) => !n.isRead).length;
    res.json({ notifications: rows, unreadCount });
  } catch (error) {
    console.error('GET /notifications error:', error);
    res.status(500).json({ error: 'No se pudieron obtener las notificaciones.' });
  }
});

// Notification Preferences Center + Devices + Channel availability
router.get('/preferences', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [prefs, devices] = await Promise.all([
      getEffectiveNotificationPreferences(userId),
      db
        .select({
          id: pushSubscriptions.id,
          deviceLabel: pushSubscriptions.deviceLabel,
          userAgent: pushSubscriptions.userAgent,
          isActive: pushSubscriptions.isActive,
          lastSuccessAt: pushSubscriptions.lastSuccessAt,
          lastErrorAt: pushSubscriptions.lastErrorAt,
          failureCount: pushSubscriptions.failureCount,
          lastErrorMessage: pushSubscriptions.lastErrorMessage,
          createdAt: pushSubscriptions.createdAt,
        })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, userId))
        .orderBy(desc(pushSubscriptions.updatedAt)),
    ]);

    res.json({
      preferences: prefs,
      devices,
      pushStatus: getPushServiceStatus(),
      capabilities: getNotificationChannelCapabilities(),
      emailStatus: {
        configured: getEmailServiceStatus().configured,
      },
    });
  } catch (error) {
    console.error('GET /notifications/preferences error:', error);
    res.status(500).json({ error: 'No se pudieron cargar tus preferencias de notificaciones.' });
  }
});

router.put('/preferences', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const extended = await hasExtendedNotificationSchema();
    const current = await getEffectiveNotificationPreferences(userId);
    const body = req.body || {};

    // Ensure row exists before updating
    await db.insert(notificationPreferences).values({ userId }).onConflictDoNothing();

    const baseValues: Record<string, unknown> = {
      pushEnabled:
        body.pushEnabled !== undefined ? Boolean(body.pushEnabled) : current.pushEnabled,
      emailEnabled:
        body.emailEnabled !== undefined ? Boolean(body.emailEnabled) : current.emailEnabled,
      academicReminders:
        body.academicReminders !== undefined
          ? Boolean(body.academicReminders)
          : current.academicReminders,
      socialActivity:
        body.socialActivity !== undefined ? Boolean(body.socialActivity) : current.socialActivity,
      invitations:
        body.invitations !== undefined ? Boolean(body.invitations) : current.invitations,
      events: body.events !== undefined ? Boolean(body.events) : current.events,
      challenges: body.challenges !== undefined ? Boolean(body.challenges) : current.challenges,
      securityAlerts:
        body.securityAlerts !== undefined ? Boolean(body.securityAlerts) : current.securityAlerts,
      unsubscribedOptionalEmails:
        body.unsubscribedOptionalEmails !== undefined
          ? Boolean(body.unsubscribedOptionalEmails)
          : current.unsubscribedOptionalEmails,
      updatedAt: new Date(),
    };

    if (extended) {
      if (body.roomActivity !== undefined) baseValues.roomActivity = Boolean(body.roomActivity);
      if (body.quietHoursStart !== undefined) {
        const s = body.quietHoursStart ? String(body.quietHoursStart).trim() : null;
        baseValues.quietHoursStart = s && /^\d{2}:\d{2}$/.test(s) ? s : null;
      }
      if (body.quietHoursEnd !== undefined) {
        const e = body.quietHoursEnd ? String(body.quietHoursEnd).trim() : null;
        baseValues.quietHoursEnd = e && /^\d{2}:\d{2}$/.test(e) ? e : null;
      }
      if (typeof body.timezone === 'string' && body.timezone.trim()) {
        baseValues.timezone = body.timezone.trim().slice(0, 64);
      }
    }

    await db
      .update(notificationPreferences)
      .set(baseValues)
      .where(eq(notificationPreferences.userId, userId));

    const updated = await getEffectiveNotificationPreferences(userId);
    res.json({ preferences: updated });
  } catch (error) {
    console.error('PUT /notifications/preferences error:', error);
    res.status(500).json({ error: 'No se pudieron guardar tus preferencias.' });
  }
});

router.post('/push/subscribe', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const endpoint = String(req.body.endpoint || '').trim();
    const p256dh = String(req.body.keys?.p256dh || req.body.p256dh || '').trim();
    const authSecret = String(req.body.keys?.auth || req.body.authSecret || '').trim();
    const deviceLabel = String(req.body.deviceLabel || '').trim().slice(0, 80);
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 180);

    if (!endpoint || !p256dh || !authSecret) {
      return res.status(400).json({ error: 'Faltan datos válidos de suscripción Web Push.' });
    }

    const [saved] = await db
      .insert(pushSubscriptions)
      .values({
        userId,
        endpoint,
        p256dh,
        authSecret,
        deviceLabel: deviceLabel || 'Navegador web',
        userAgent,
        isActive: true,
        failureCount: 0,
        lastErrorMessage: '',
      })
      .onConflictDoUpdate({
        target: [pushSubscriptions.userId, pushSubscriptions.endpoint],
        set: {
          p256dh,
          authSecret,
          deviceLabel: deviceLabel || 'Navegador web',
          userAgent,
          isActive: true,
          failureCount: 0,
          lastErrorMessage: '',
          updatedAt: new Date(),
        },
      })
      .returning({
        id: pushSubscriptions.id,
        deviceLabel: pushSubscriptions.deviceLabel,
        userAgent: pushSubscriptions.userAgent,
        isActive: pushSubscriptions.isActive,
        createdAt: pushSubscriptions.createdAt,
      });

    await getOrInitPreferences(userId);
    await db
      .update(notificationPreferences)
      .set({ pushEnabled: true, updatedAt: new Date() })
      .where(eq(notificationPreferences.userId, userId));

    res.status(201).json({ device: saved });
  } catch (error) {
    console.error('POST /notifications/push/subscribe error:', error);
    res.status(500).json({ error: 'No se pudo registrar el dispositivo para notificaciones push.' });
  }
});

router.delete('/push/subscriptions/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(pushSubscriptions)
      .where(
        and(eq(pushSubscriptions.id, req.params.id), eq(pushSubscriptions.userId, req.profile!.id))
      )
      .returning({ id: pushSubscriptions.id });

    if (!deleted) return res.status(404).json({ error: 'Dispositivo no encontrado.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /notifications/push/subscriptions/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el dispositivo.' });
  }
});

router.post('/push/test', async (req: AuthRequest, res) => {
  try {
    const result = await sendWebPushToUser(
      req.profile!.id,
      'SYSTEM',
      {
        title: 'Prueba de notificaciones MyStudent',
        body: 'Las notificaciones push reales están funcionando correctamente en este dispositivo.',
        url: '/reminders',
        tag: 'mystudent-push-test',
      },
      { bypassPreferencesForTest: true }
    );

    if (!result.configured) {
      return res.status(503).json({
        error:
          'El servidor no tiene configuradas las claves VAPID (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT).',
      });
    }
    if (result.attempted === 0) {
      return res.status(400).json({
        error: 'No tienes ningún dispositivo activo suscrito. Activa primero las notificaciones push.',
      });
    }

    res.json({ result });
  } catch (error) {
    console.error('POST /notifications/push/test error:', error);
    res.status(500).json({ error: 'No se pudo enviar la notificación push de prueba.' });
  }
});

router.patch('/:id/read', async (req: AuthRequest, res) => {
  try {
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, req.params.id), eq(notifications.userId, req.profile!.id)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Notificación no encontrada.' });
    res.json({ notification: updated });
  } catch (error) {
    console.error('PATCH /notifications/:id/read error:', error);
    res.status(500).json({ error: 'No se pudo marcar como leída.' });
  }
});

router.post('/read-all', async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.profile!.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('POST /notifications/read-all error:', error);
    res.status(500).json({ error: 'No se pudieron marcar las notificaciones.' });
  }
});

router.delete('/:id', async (req: AuthRequest, res) => {
  try {
    const [deleted] = await db
      .delete(notifications)
      .where(and(eq(notifications.id, req.params.id), eq(notifications.userId, req.profile!.id)))
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Notificación no encontrada.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /notifications/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la notificación.' });
  }
});

router.get('/announcements', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const rows = await db
      .select({
        id: adminAnnouncements.id,
        title: adminAnnouncements.title,
        message: adminAnnouncements.message,
        category: adminAnnouncements.category,
        priority: adminAnnouncements.priority,
        displayMode: adminAnnouncements.displayMode,
        requiresAck: adminAnnouncements.requiresAck,
        ctaLabel: adminAnnouncements.ctaLabel,
        ctaPath: adminAnnouncements.ctaPath,
        sentAt: adminAnnouncements.sentAt,
        expiresAt: adminAnnouncements.expiresAt,
        status: adminAnnouncementRecipients.status,
        readAt: adminAnnouncementRecipients.readAt,
        acknowledgedAt: adminAnnouncementRecipients.acknowledgedAt,
      })
      .from(adminAnnouncementRecipients)
      .innerJoin(
        adminAnnouncements,
        eq(adminAnnouncementRecipients.announcementId, adminAnnouncements.id)
      )
      .where(eq(adminAnnouncementRecipients.userId, userId))
      .orderBy(desc(adminAnnouncements.sentAt))
      .limit(30);

    res.json({ announcements: rows });
  } catch (error) {
    console.error('GET /notifications/announcements error:', error);
    res.status(500).json({ error: 'No se pudieron obtener los avisos.' });
  }
});

router.get('/announcements/pending', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const now = new Date();
    const rows = await db
      .select({
        id: adminAnnouncements.id,
        title: adminAnnouncements.title,
        message: adminAnnouncements.message,
        category: adminAnnouncements.category,
        priority: adminAnnouncements.priority,
        displayMode: adminAnnouncements.displayMode,
        requiresAck: adminAnnouncements.requiresAck,
        ctaLabel: adminAnnouncements.ctaLabel,
        ctaPath: adminAnnouncements.ctaPath,
        sentAt: adminAnnouncements.sentAt,
        expiresAt: adminAnnouncements.expiresAt,
        status: adminAnnouncementRecipients.status,
      })
      .from(adminAnnouncementRecipients)
      .innerJoin(
        adminAnnouncements,
        eq(adminAnnouncementRecipients.announcementId, adminAnnouncements.id)
      )
      .where(
        and(
          eq(adminAnnouncementRecipients.userId, userId),
          eq(adminAnnouncementRecipients.status, 'DELIVERED')
        )
      )
      .orderBy(desc(adminAnnouncements.sentAt))
      .limit(10);

    const pending = rows.filter(
      (r) =>
        (r.displayMode === 'MODAL' || r.displayMode === 'BOTH') &&
        (!r.expiresAt || new Date(r.expiresAt).getTime() > now.getTime())
    );

    res.json({ alerts: pending });
  } catch (error) {
    console.error('GET /notifications/announcements/pending error:', error);
    res.json({ alerts: [] });
  }
});

router.post('/announcements/:id/read', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const announcementId = req.params.id;
    const now = new Date();

    const [updated] = await db
      .update(adminAnnouncementRecipients)
      .set({
        status: 'READ',
        readAt: now,
        acknowledgedAt: now,
      })
      .where(
        and(
          eq(adminAnnouncementRecipients.announcementId, announcementId),
          eq(adminAnnouncementRecipients.userId, userId)
        )
      )
      .returning();

    res.json({ ok: true, recipient: updated || null });
  } catch (error) {
    console.error('POST /notifications/announcements/:id/read error:', error);
    res.status(500).json({ error: 'No se pudo marcar el aviso como leído.' });
  }
});

router.post('/announcements/:id/ack', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const announcementId = req.params.id;
    const status = req.body?.action === 'dismiss' ? 'DISMISSED' : 'READ';
    const now = new Date();

    const [updated] = await db
      .update(adminAnnouncementRecipients)
      .set({
        status,
        readAt: now,
        acknowledgedAt: now,
        ...(status === 'DISMISSED' ? { dismissedAt: now } : {}),
      })
      .where(
        and(
          eq(adminAnnouncementRecipients.announcementId, announcementId),
          eq(adminAnnouncementRecipients.userId, userId)
        )
      )
      .returning();

    res.json({ ok: true, recipient: updated || null });
  } catch (error) {
    console.error('POST /notifications/announcements/:id/ack error:', error);
    res.status(500).json({ error: 'No se pudo confirmar el aviso.' });
  }
});

export default router;
