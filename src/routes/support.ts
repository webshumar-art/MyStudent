import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  notifications,
  profiles,
  supportMessages,
  supportTicketEvents,
  supportTickets,
} from '../db/schema.ts';
import { isStaffRole, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { broadcastToUsers } from '../services/realtime.ts';
import { sendEmailNotification } from '../services/email.ts';
import { sendWebPushToUser } from '../services/push.ts';
import { recordAdminAudit } from '../services/audit.ts';

const router = Router();
router.use(requireAuth);

// List staff members eligible for ticket assignment
router.get(
  '/staff',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (_req: AuthRequest, res) => {
    try {
      const staff = await db
        .select({
          id: profiles.id,
          displayName: profiles.displayName,
          username: profiles.username,
          role: profiles.role,
        })
        .from(profiles)
        .where(inArray(profiles.role, ['SUPERADMIN', 'ADMIN', 'MODERATOR']));
      res.json({ staff });
    } catch (error) {
      console.error('GET /support/staff error:', error);
      res.status(500).json({ error: 'No se pudo obtener el equipo de soporte.' });
    }
  }
);

// List tickets: students only see their own; SUPERADMIN/ADMIN/MODERATOR see all
router.get('/', async (req: AuthRequest, res) => {
  try {
    const isStaff = isStaffRole(req.profile!.role);
    const scopeAll = isStaff && req.query.scope === 'all';
    const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : null;
    const priorityFilter = req.query.priority ? String(req.query.priority).toUpperCase() : null;

    const conditions = [];
    if (!scopeAll) {
      conditions.push(eq(supportTickets.userId, req.profile!.id));
    }
    if (statusFilter && statusFilter !== 'ALL') {
      conditions.push(eq(supportTickets.status, statusFilter));
    }
    if (priorityFilter && priorityFilter !== 'ALL') {
      conditions.push(eq(supportTickets.priority, priorityFilter));
    }

    const rows = await db
      .select({
        id: supportTickets.id,
        userId: supportTickets.userId,
        subject: supportTickets.subject,
        category: supportTickets.category,
        status: supportTickets.status,
        priority: supportTickets.priority,
        assignedTo: supportTickets.assignedTo,
        createdAt: supportTickets.createdAt,
        updatedAt: supportTickets.updatedAt,
        authorName: profiles.displayName,
        authorUsername: profiles.username,
      })
      .from(supportTickets)
      .innerJoin(profiles, eq(supportTickets.userId, profiles.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(supportTickets.updatedAt));

    res.json({ tickets: rows });
  } catch (error) {
    console.error('GET /support error:', error);
    res.status(500).json({ error: 'No se pudieron obtener los tickets de soporte.' });
  }
});

router.post('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const subject = String(req.body.subject || '').trim();
    const category = ['ACCOUNT', 'ACADEMIC', 'SOCIAL', 'BUG', 'MODERATION', 'OTHER'].includes(
      req.body.category
    )
      ? req.body.category
      : 'OTHER';
    const priority = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(String(req.body.priority || '').toUpperCase())
      ? String(req.body.priority).toUpperCase()
      : 'MEDIUM';
    const body = String(req.body.body || '').trim();

    if (!subject || !body) {
      return res.status(400).json({ error: 'El asunto y la descripción del problema son obligatorios.' });
    }

    const created = await db.transaction(async (tx) => {
      const [ticket] = await tx
        .insert(supportTickets)
        .values({ userId, subject, category, priority, status: 'OPEN' })
        .returning();

      await tx.insert(supportMessages).values({
        ticketId: ticket.id,
        senderId: userId,
        body,
        isInternalNote: false,
      });

      await tx.insert(supportTicketEvents).values({
        ticketId: ticket.id,
        actorId: userId,
        eventType: 'CREATED',
        toValue: `${category} · ${priority}`,
        isInternal: false,
      });

      return ticket;
    });

    res.status(201).json({ ticket: created });
  } catch (error) {
    console.error('POST /support error:', error);
    res.status(500).json({ error: 'No se pudo crear el ticket.' });
  }
});

router.get('/:id', async (req: AuthRequest, res) => {
  try {
    const isStaff = isStaffRole(req.profile!.role);
    const [ticket] = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, req.params.id))
      .limit(1);

    if (!ticket) return res.status(404).json({ error: 'Ticket no encontrado.' });
    if (ticket.userId !== req.profile!.id && !isStaff) {
      return res.status(403).json({ error: 'No tienes acceso a este ticket.' });
    }

    const [msgs, events] = await Promise.all([
      db
        .select({
          id: supportMessages.id,
          ticketId: supportMessages.ticketId,
          senderId: supportMessages.senderId,
          body: supportMessages.body,
          isInternalNote: supportMessages.isInternalNote,
          createdAt: supportMessages.createdAt,
          senderName: profiles.displayName,
          senderRole: profiles.role,
        })
        .from(supportMessages)
        .innerJoin(profiles, eq(supportMessages.senderId, profiles.id))
        .where(
          and(
            eq(supportMessages.ticketId, ticket.id),
            isStaff ? undefined : eq(supportMessages.isInternalNote, false)
          )
        )
        .orderBy(supportMessages.createdAt),
      db
        .select({
          id: supportTicketEvents.id,
          eventType: supportTicketEvents.eventType,
          fromValue: supportTicketEvents.fromValue,
          toValue: supportTicketEvents.toValue,
          isInternal: supportTicketEvents.isInternal,
          createdAt: supportTicketEvents.createdAt,
          actorName: profiles.displayName,
          actorRole: profiles.role,
        })
        .from(supportTicketEvents)
        .innerJoin(profiles, eq(supportTicketEvents.actorId, profiles.id))
        .where(
          and(
            eq(supportTicketEvents.ticketId, ticket.id),
            isStaff ? undefined : eq(supportTicketEvents.isInternal, false)
          )
        )
        .orderBy(supportTicketEvents.createdAt),
    ]);

    res.json({ ticket, messages: msgs, events });
  } catch (error) {
    console.error('GET /support/:id error:', error);
    res.status(500).json({ error: 'No se pudo cargar el ticket.' });
  }
});

router.post('/:id/messages', async (req: AuthRequest, res) => {
  try {
    const isStaff = isStaffRole(req.profile!.role);
    const [ticket] = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.id, req.params.id))
      .limit(1);

    if (!ticket) return res.status(404).json({ error: 'Ticket no encontrado.' });
    if (ticket.userId !== req.profile!.id && !isStaff) {
      return res.status(403).json({ error: 'No tienes acceso a este ticket.' });
    }

    const body = String(req.body.body || '').trim();
    const isInternalNote = isStaff && Boolean(req.body.isInternalNote);
    if (!body) return res.status(400).json({ error: 'El mensaje no puede estar vacío.' });

    const [msg] = await db
      .insert(supportMessages)
      .values({
        ticketId: ticket.id,
        senderId: req.profile!.id,
        body,
        isInternalNote,
      })
      .returning();

    await db.insert(supportTicketEvents).values({
      ticketId: ticket.id,
      actorId: req.profile!.id,
      eventType: isInternalNote ? 'INTERNAL_NOTE' : isStaff ? 'STAFF_REPLY' : 'USER_REPLY',
      toValue: body.slice(0, 120),
      isInternal: isInternalNote,
    });

    await db
      .update(supportTickets)
      .set({
        updatedAt: new Date(),
        ...(isStaff && !isInternalNote && ticket.status === 'OPEN'
          ? { status: 'AWAITING_REPLY' }
          : {}),
      })
      .where(eq(supportTickets.id, ticket.id));

    if (isStaff && !isInternalNote && ticket.userId !== req.profile!.id) {
      const notifTitle = `Respuesta en tu ticket: ${ticket.subject}`;
      const notifBody = body.slice(0, 140);

      await db.insert(notifications).values({
        userId: ticket.userId,
        type: 'SYSTEM',
        title: notifTitle,
        body: notifBody,
        linkPath: '/support',
      });
      broadcastToUsers([ticket.userId], { type: 'notification:new', payload: { refresh: true } });

      void sendWebPushToUser(ticket.userId, 'SYSTEM', {
        title: notifTitle,
        body: notifBody,
        url: '/support',
      });

      void sendEmailNotification({
        userId: ticket.userId,
        templateKey: 'SUPPORT_REPLY',
        category: 'SUPPORT',
        subject: `[MyStudent Soporte] ${notifTitle}`,
        title: notifTitle,
        body: `El equipo de MyStudent ha respondido a tu consulta:\n\n"${body.slice(0, 600)}"`,
        ctaLabel: 'Ver respuesta en Soporte',
      });
    }

    res.status(201).json({ message: msg });
  } catch (error) {
    console.error('POST /support/:id/messages error:', error);
    res.status(500).json({ error: 'No se pudo enviar la respuesta.' });
  }
});

router.patch(
  '/:id',
  requireRole(['SUPERADMIN', 'ADMIN', 'MODERATOR']),
  async (req: AuthRequest, res) => {
    try {
      const status = req.body.status;
      const priority = req.body.priority;
      const assignedTo = req.body.assignedTo;

      const validStatuses = ['OPEN', 'IN_REVIEW', 'AWAITING_REPLY', 'RESOLVED', 'CLOSED'];
      const validPriorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
      if (status !== undefined && !validStatuses.includes(status)) {
        return res.status(400).json({ error: 'Estado de ticket no válido.' });
      }
      if (priority !== undefined && !validPriorities.includes(priority)) {
        return res.status(400).json({ error: 'Prioridad de ticket no válida.' });
      }

      const [existing] = await db
        .select()
        .from(supportTickets)
        .where(eq(supportTickets.id, req.params.id))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Ticket no encontrado.' });

      const [updated] = await db
        .update(supportTickets)
        .set({
          ...(status !== undefined ? { status } : {}),
          ...(priority !== undefined ? { priority } : {}),
          ...(assignedTo !== undefined ? { assignedTo: assignedTo || null } : {}),
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, req.params.id))
        .returning();

      const eventInserts = [];
      if (status !== undefined && status !== existing.status) {
        eventInserts.push({
          ticketId: existing.id,
          actorId: req.profile!.id,
          eventType: 'STATUS_CHANGED',
          fromValue: existing.status,
          toValue: status,
          isInternal: false,
        });
      }
      if (priority !== undefined && priority !== existing.priority) {
        eventInserts.push({
          ticketId: existing.id,
          actorId: req.profile!.id,
          eventType: 'PRIORITY_CHANGED',
          fromValue: existing.priority,
          toValue: priority,
          isInternal: true,
        });
      }
      if (assignedTo !== undefined && (assignedTo || null) !== existing.assignedTo) {
        eventInserts.push({
          ticketId: existing.id,
          actorId: req.profile!.id,
          eventType: 'ASSIGNED',
          fromValue: existing.assignedTo,
          toValue: assignedTo || 'Sin asignar',
          isInternal: true,
        });
      }

      if (eventInserts.length > 0) {
        await db.insert(supportTicketEvents).values(eventInserts);
      }

      void recordAdminAudit({
        actorId: req.profile!.id,
        actorRole: req.profile!.role,
        action: 'SUPPORT_TICKET_UPDATED',
        targetType: 'SUPPORT_TICKET',
        targetId: updated.id,
        metadata: { status, priority, assignedTo },
        req,
      });

      res.json({ ticket: updated });
    } catch (error) {
      console.error('PATCH /support/:id error:', error);
      res.status(500).json({ error: 'No se pudo actualizar el ticket.' });
    }
  }
);

export default router;
