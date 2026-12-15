import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classInvitations,
  classMembers,
  classes,
  profiles,
} from '../db/schema.ts';
import { isAdminRole, requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { awardXpAndEvaluate } from '../services/gamification.ts';
import { getActiveCreatorRankMap } from '../services/creator/CreatorService.ts';
import { generateSecureCode } from '../services/growth.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

function generateInviteCode() {
  return generateSecureCode('CLS', 10);
}

// List my classes
router.get('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const memberships = await db
      .select()
      .from(classMembers)
      .where(eq(classMembers.userId, userId));

    if (memberships.length === 0) {
      return res.json({ classes: [] });
    }

    const classIds = memberships.map((m) => m.classId);
    const classRows = await db
      .select()
      .from(classes)
      .where(inArray(classes.id, classIds))
      .orderBy(desc(classes.createdAt));

    const allMembers = await db
      .select({
        classId: classMembers.classId,
        userId: classMembers.userId,
      })
      .from(classMembers)
      .where(inArray(classMembers.classId, classIds));

    const countMap = new Map<string, number>();
    for (const m of allMembers) {
      countMap.set(m.classId, (countMap.get(m.classId) || 0) + 1);
    }

    const myRoleMap = new Map(memberships.map((m) => [m.classId, m.role]));

    res.json({
      classes: classRows.map((c) => ({
        ...c,
        myRole: myRoleMap.get(c.id) || 'MEMBER',
        memberCount: countMap.get(c.id) || 1,
      })),
    });
  } catch (error) {
    console.error('GET /classes error:', error);
    res.status(500).json({ error: 'No se pudieron obtener las clases.' });
  }
});

// Create class
router.post('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const educationLevel = String(req.body.educationLevel || req.profile!.educationLevel).trim();
    const course = String(req.body.course || req.profile!.course).trim();

    if (!name) return res.status(400).json({ error: 'El nombre de la clase es obligatorio.' });

    const created = await db.transaction(async (tx) => {
      const [cls] = await tx
        .insert(classes)
        .values({ name, description, educationLevel, course, ownerId: userId })
        .returning();

      await tx.insert(classMembers).values({
        classId: cls.id,
        userId,
        role: 'OWNER',
      });

      const [inv] = await tx
        .insert(classInvitations)
        .values({
          classId: cls.id,
          code: generateInviteCode(),
          createdBy: userId,
        })
        .returning();

      return { cls, inv };
    });

    await awardXpAndEvaluate(userId, {
      amount: 0,
      sourceType: 'ACHIEVEMENT',
      sourceId: `class-join-${created.cls.id}`,
      description: 'Clase creada',
    });

    res.status(201).json({ class: created.cls, invitation: created.inv });
  } catch (error) {
    console.error('POST /classes error:', error);
    res.status(500).json({ error: 'No se pudo crear la clase.' });
  }
});

// Join class by invitation code
router.post('/join', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const code = String(req.body.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: 'Introduce un código de invitación válido.' });

    const result = await db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(classInvitations)
        .where(eq(classInvitations.code, code))
        .limit(1);

      if (!inv || inv.isRevoked) {
        return { error: 'El código de invitación no existe o ha sido revocado.', status: 404 };
      }
      if (inv.expiresAt && new Date(inv.expiresAt) < new Date()) {
        return { error: 'Este código de invitación ha caducado.', status: 400 };
      }
      if (inv.maxUses && inv.useCount >= inv.maxUses) {
        return { error: 'Este código ha alcanzado el límite máximo de usos.', status: 400 };
      }

      const existing = await tx
        .select()
        .from(classMembers)
        .where(and(eq(classMembers.classId, inv.classId), eq(classMembers.userId, userId)))
        .limit(1);

      if (existing.length > 0) {
        return { error: 'Ya perteneces a esta clase.', status: 409 };
      }

      await tx.insert(classMembers).values({
        classId: inv.classId,
        userId,
        role: 'MEMBER',
      });

      await tx
        .update(classInvitations)
        .set({ useCount: inv.useCount + 1 })
        .where(eq(classInvitations.id, inv.id));

      const [cls] = await tx.select().from(classes).where(eq(classes.id, inv.classId)).limit(1);
      return { cls };
    });

    if ('error' in result) {
      return res.status(result.status ?? 400).json({ error: result.error });
    }

    await awardXpAndEvaluate(userId, {
      amount: 0,
      sourceType: 'ACHIEVEMENT',
      sourceId: `class-join-${result.cls!.id}`,
      description: 'Unión a clase',
    });

    res.json({ class: result.cls });
  } catch (error) {
    console.error('POST /classes/join error:', error);
    res.status(500).json({ error: 'No se pudo unir a la clase.' });
  }
});

// Class details (members + invitations if authorized)
router.get('/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const classId = req.params.id;

    const [membership] = await db
      .select()
      .from(classMembers)
      .where(and(eq(classMembers.classId, classId), eq(classMembers.userId, userId)))
      .limit(1);

    if (!membership && !isAdminRole(req.profile!.role)) {
      return res.status(403).json({ error: 'No eres miembro de esta clase.' });
    }

    const [cls] = await db.select().from(classes).where(eq(classes.id, classId)).limit(1);
    if (!cls) return res.status(404).json({ error: 'Clase no encontrada.' });

    const memberRows = await db
      .select({
        memberId: classMembers.id,
        role: classMembers.role,
        joinedAt: classMembers.joinedAt,
        profileId: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        level: profiles.level,
        xp: profiles.xp,
        rankTitle: profiles.rankTitle,
        course: profiles.course,
      })
      .from(classMembers)
      .innerJoin(profiles, eq(classMembers.userId, profiles.id))
      .where(eq(classMembers.classId, classId))
      .orderBy(desc(profiles.xp));

    const canManage = membership?.role === 'OWNER' || membership?.role === 'ADMIN' || isAdminRole(req.profile!.role);
    const invitations = canManage
      ? await db
          .select()
          .from(classInvitations)
          .where(eq(classInvitations.classId, classId))
          .orderBy(desc(classInvitations.createdAt))
      : [];

    const creatorRanks = await getActiveCreatorRankMap(memberRows.map((m) => m.profileId));

    res.json({
      class: cls,
      myRole: membership?.role || 'ADMIN',
      members: memberRows.map((m) => ({
        ...m,
        creatorRank: creatorRanks.get(m.profileId) ?? null,
      })),
      invitations,
    });
  } catch (error) {
    console.error('GET /classes/:id error:', error);
    res.status(500).json({ error: 'No se pudo cargar el detalle de la clase.' });
  }
});

// Create new invitation code
router.post('/:id/invitations', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const classId = req.params.id;

    const [membership] = await db
      .select()
      .from(classMembers)
      .where(and(eq(classMembers.classId, classId), eq(classMembers.userId, userId)))
      .limit(1);

    if (!membership || (membership.role !== 'OWNER' && membership.role !== 'ADMIN')) {
      return res.status(403).json({ error: 'Solo el propietario o administradores de la clase pueden crear invitaciones.' });
    }

    const expiresInDays = req.body.expiresInDays ? Number(req.body.expiresInDays) : null;
    const maxUsesRaw = req.body.maxUses ? Number(req.body.maxUses) : null;
    const expiresAt =
      expiresInDays && Number.isFinite(expiresInDays) && expiresInDays > 0
        ? new Date(Date.now() + Math.min(365, expiresInDays) * 86400000)
        : null;
    const maxUses =
      maxUsesRaw && Number.isFinite(maxUsesRaw) && maxUsesRaw > 0
        ? Math.min(1000, Math.floor(maxUsesRaw))
        : null;

    const [inv] = await db
      .insert(classInvitations)
      .values({
        classId,
        code: generateInviteCode(),
        createdBy: userId,
        expiresAt,
        maxUses,
      })
      .returning();

    res.status(201).json({ invitation: inv });
  } catch (error) {
    console.error('POST /classes/:id/invitations error:', error);
    res.status(500).json({ error: 'No se pudo generar la invitación.' });
  }
});

// Revoke invitation
router.patch('/:id/invitations/:invId/revoke', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const classId = req.params.id;

    const [membership] = await db
      .select()
      .from(classMembers)
      .where(and(eq(classMembers.classId, classId), eq(classMembers.userId, userId)))
      .limit(1);

    if (!membership || (membership.role !== 'OWNER' && membership.role !== 'ADMIN')) {
      return res.status(403).json({ error: 'Sin permisos para revocar códigos.' });
    }

    const [updated] = await db
      .update(classInvitations)
      .set({ isRevoked: true })
      .where(and(eq(classInvitations.id, req.params.invId), eq(classInvitations.classId, classId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Invitación no encontrada.' });
    res.json({ invitation: updated });
  } catch (error) {
    console.error('Revoke invite error:', error);
    res.status(500).json({ error: 'No se pudo revocar la invitación.' });
  }
});

// Kick member
router.delete('/:id/members/:targetUserId', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const classId = req.params.id;
    const targetUserId = req.params.targetUserId;

    const [membership] = await db
      .select()
      .from(classMembers)
      .where(and(eq(classMembers.classId, classId), eq(classMembers.userId, userId)))
      .limit(1);

    if (!membership || (membership.role !== 'OWNER' && membership.role !== 'ADMIN')) {
      return res.status(403).json({ error: 'No tienes permisos para expulsar miembros.' });
    }

    if (targetUserId === userId) {
      return res.status(400).json({ error: 'Usa la opción de abandonar clase para salir.' });
    }

    const [target] = await db
      .select()
      .from(classMembers)
      .where(and(eq(classMembers.classId, classId), eq(classMembers.userId, targetUserId)))
      .limit(1);

    if (!target) return res.status(404).json({ error: 'Miembro no encontrado.' });
    if (target.role === 'OWNER') {
      return res.status(403).json({ error: 'No puedes expulsar al propietario de la clase.' });
    }

    await db.delete(classMembers).where(eq(classMembers.id, target.id));
    res.json({ removedUserId: targetUserId });
  } catch (error) {
    console.error('Kick class member error:', error);
    res.status(500).json({ error: 'No se pudo expulsar al miembro.' });
  }
});

// Leave class (or delete if owner)
router.post('/:id/leave', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const classId = req.params.id;

    const [cls] = await db.select().from(classes).where(eq(classes.id, classId)).limit(1);
    if (!cls) return res.status(404).json({ error: 'Clase no encontrada.' });

    if (cls.ownerId === userId) {
      return res.status(400).json({
        error: 'Eres el propietario de esta clase. Elimínala si deseas cerrarla.',
      });
    }

    await db
      .delete(classMembers)
      .where(and(eq(classMembers.classId, classId), eq(classMembers.userId, userId)));
    res.json({ leftClassId: classId });
  } catch (error) {
    console.error('Leave class error:', error);
    res.status(500).json({ error: 'No se pudo abandonar la clase.' });
  }
});

router.delete('/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [cls] = await db.select().from(classes).where(eq(classes.id, req.params.id)).limit(1);
    if (!cls) return res.status(404).json({ error: 'Clase no encontrada.' });
    if (cls.ownerId !== userId && !isAdminRole(req.profile!.role)) {
      return res.status(403).json({ error: 'Solo el propietario puede eliminar la clase.' });
    }
    await db.delete(classes).where(eq(classes.id, cls.id));
    res.json({ deletedId: cls.id });
  } catch (error) {
    console.error('Delete class error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la clase.' });
  }
});

export default router;
