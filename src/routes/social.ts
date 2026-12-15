import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, ilike, inArray, ne, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  achievements,
  conversationMembers,
  conversations,
  friendships,
  groupInvitations,
  groupMembers,
  messages,
  notifications,
  profiles,
  reports,
  studyGroups,
  userAchievements,
  userBlocks,
} from '../db/schema.ts';
import { isAdminRole, requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { broadcastToConversation, broadcastToUsers } from '../services/realtime.ts';
import { generateSecureCode } from '../services/growth.ts';
import { getActiveCreatorRankMap } from '../services/creator/CreatorService.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

function toPublicProfile(p: {
  id: string;
  username: string | null;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  educationLevel: string;
  course: string;
  level: number;
  xp: number;
  rankTitle: string;
  featuredAchievementIds: string[];
  createdAt: Date;
  ageTier?: string | null;
  privacySettings?: {
    showBioPublicly?: boolean;
    showCoursePublicly?: boolean;
    highPrivacyMode?: boolean;
  } | null;
}) {
  const priv = p.privacySettings || {};
  const isMinor = p.ageTier === 'UNDER_14' || p.ageTier === 'TEEN_14_17';
  const showBio = priv.showBioPublicly !== false && !priv.highPrivacyMode;
  const showCourse = Boolean(priv.showCoursePublicly) && !isMinor && !priv.highPrivacyMode;

  return {
    id: p.id,
    username: p.username,
    displayName: p.displayName,
    bio: showBio ? p.bio : '',
    avatarUrl: p.avatarUrl,
    educationLevel: p.educationLevel,
    course: showCourse ? p.course : '',
    level: p.level,
    xp: p.xp,
    rankTitle: p.rankTitle,
    featuredAchievementIds: p.featuredAchievementIds,
    createdAt: p.createdAt,
  };
}

// ==================== STUDENTS DIRECTORY & PUBLIC PROFILES ====================
router.get('/users/search', async (req: AuthRequest, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const userId = req.profile!.id;

    const blocks = await db
      .select()
      .from(userBlocks)
      .where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId)));
    const blockedIds = new Set(
      blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId))
    );

    const rows = await db
      .select()
      .from(profiles)
      .where(
        and(
          eq(profiles.onboardingCompleted, true),
          eq(profiles.status, 'ACTIVE'),
          ne(profiles.id, userId),
          q
            ? or(
                ilike(profiles.username, `%${q}%`),
                ilike(profiles.displayName, `%${q}%`),
                ilike(profiles.course, `%${q}%`)
              )
            : undefined
        )
      )
      .orderBy(desc(profiles.xp))
      .limit(24);

    const filtered = rows.filter((r) => !blockedIds.has(r.id));
    const creatorRanks = await getActiveCreatorRankMap(filtered.map((r) => r.id));

    res.json({
      users: filtered.map((r) => ({
        ...toPublicProfile(r),
        creatorRank: creatorRanks.get(r.id) ?? null,
      })),
    });
  } catch (error) {
    console.error('Search users error:', error);
    res.status(500).json({ error: 'No se pudieron buscar estudiantes.' });
  }
});

router.get('/users/:id', async (req: AuthRequest, res) => {
  try {
    const targetId = req.params.id;
    const [p] = await db
      .select()
      .from(profiles)
      .where(and(eq(profiles.id, targetId), eq(profiles.status, 'ACTIVE')))
      .limit(1);

    if (!p) return res.status(404).json({ error: 'Estudiante no encontrado.' });

    const [unlocked, creatorRanks] = await Promise.all([
      db
        .select({
          id: achievements.id,
          name: achievements.name,
          description: achievements.description,
          icon: achievements.icon,
          unlockedAt: userAchievements.unlockedAt,
        })
        .from(userAchievements)
        .innerJoin(achievements, eq(userAchievements.achievementId, achievements.id))
        .where(eq(userAchievements.userId, p.id)),
      getActiveCreatorRankMap([p.id]),
    ]);

    res.json({
      profile: {
        ...toPublicProfile(p),
        creatorRank: creatorRanks.get(p.id) ?? null,
      },
      achievements: unlocked,
    });
  } catch (error) {
    console.error('Get public profile error:', error);
    res.status(500).json({ error: 'No se pudo cargar el perfil público.' });
  }
});

// ==================== FRIENDSHIPS ====================
router.get('/friends', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const rows = await db
      .select()
      .from(friendships)
      .where(or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)))
      .orderBy(desc(friendships.updatedAt));

    const otherIds = Array.from(
      new Set(rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId)))
    );

    const [otherProfiles, creatorRanks] =
      otherIds.length > 0
        ? await Promise.all([
            db.select().from(profiles).where(inArray(profiles.id, otherIds)),
            getActiveCreatorRankMap(otherIds),
          ])
        : [[], new Map()];
    const profileMap = new Map(
      otherProfiles.map((p) => [
        p.id,
        { ...toPublicProfile(p), creatorRank: creatorRanks.get(p.id) ?? null },
      ])
    );

    const friends = rows
      .filter((r) => r.status === 'ACCEPTED')
      .map((r) => ({
        friendshipId: r.id,
        user: profileMap.get(r.requesterId === userId ? r.addresseeId : r.requesterId) || null,
        since: r.updatedAt,
      }));

    const incomingRequests = rows
      .filter((r) => r.status === 'PENDING' && r.addresseeId === userId)
      .map((r) => ({
        friendshipId: r.id,
        user: profileMap.get(r.requesterId) || null,
        createdAt: r.createdAt,
      }));

    const outgoingRequests = rows
      .filter((r) => r.status === 'PENDING' && r.requesterId === userId)
      .map((r) => ({
        friendshipId: r.id,
        user: profileMap.get(r.addresseeId) || null,
        createdAt: r.createdAt,
      }));

    res.json({ friends, incomingRequests, outgoingRequests });
  } catch (error) {
    console.error('GET /friends error:', error);
    res.status(500).json({ error: 'No se pudo cargar la lista de amigos.' });
  }
});

router.post('/friends/request', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const targetId = String(req.body.targetUserId || '');

    if (!targetId || targetId === userId) {
      return res.status(400).json({ error: 'Usuario destino no válido.' });
    }

    if (req.profile!.under14AccessLocked) {
      return res.status(403).json({
        error: 'Las funciones sociales requieren autorización parental verificada.',
      });
    }

    const [targetProfile] = await db
      .select({
        id: profiles.id,
        status: profiles.status,
        privacySettings: profiles.privacySettings,
      })
      .from(profiles)
      .where(eq(profiles.id, targetId))
      .limit(1);

    if (!targetProfile || targetProfile.status !== 'ACTIVE') {
      return res.status(404).json({ error: 'Usuario destino no disponible.' });
    }

    if (targetProfile.privacySettings?.allowFriendRequestsFrom === 'NOBODY') {
      return res.status(403).json({
        error: 'Este estudiante no admite nuevas solicitudes de amistad en este momento.',
      });
    }

    // Check blocks
    const block = await db
      .select()
      .from(userBlocks)
      .where(
        or(
          and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, targetId)),
          and(eq(userBlocks.blockerId, targetId), eq(userBlocks.blockedId, userId))
        )
      )
      .limit(1);
    if (block.length > 0) {
      return res.status(403).json({ error: 'No puedes enviar solicitud a este usuario.' });
    }

    const existing = await db
      .select()
      .from(friendships)
      .where(
        or(
          and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, targetId)),
          and(eq(friendships.requesterId, targetId), eq(friendships.addresseeId, userId))
        )
      )
      .limit(1);

    if (existing.length > 0) {
      const f = existing[0];
      if (f.status === 'ACCEPTED') {
        return res.status(409).json({ error: 'Ya sois amigos.' });
      }
      if (f.status === 'PENDING') {
        return res.status(409).json({ error: 'Ya existe una solicitud pendiente entre vosotros.' });
      }
      // If previously REJECTED, reopen cleanly
      const [reopened] = await db
        .update(friendships)
        .set({
          requesterId: userId,
          addresseeId: targetId,
          status: 'PENDING',
          updatedAt: new Date(),
        })
        .where(eq(friendships.id, f.id))
        .returning();

      await db.insert(notifications).values({
        userId: targetId,
        type: 'FRIEND_REQUEST',
        title: 'Nueva solicitud de amistad',
        body: `${req.profile!.displayName} te ha enviado una solicitud de amistad.`,
        linkPath: '/social',
      });
      broadcastToUsers([targetId], { type: 'notification:new', payload: { refresh: true } });

      return res.status(201).json({ friendship: reopened });
    }

    const [created] = await db
      .insert(friendships)
      .values({ requesterId: userId, addresseeId: targetId, status: 'PENDING' })
      .returning();

    await db.insert(notifications).values({
      userId: targetId,
      type: 'FRIEND_REQUEST',
      title: 'Nueva solicitud de amistad',
      body: `${req.profile!.displayName} te ha enviado una solicitud de amistad.`,
      linkPath: '/social',
    });
    broadcastToUsers([targetId], { type: 'notification:new', payload: { refresh: true } });

    res.status(201).json({ friendship: created });
  } catch (error) {
    console.error('POST /friends/request error:', error);
    res.status(500).json({ error: 'No se pudo enviar la solicitud.' });
  }
});

router.patch('/friends/:id/respond', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const action = req.body.action === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED';

    const [f] = await db
      .select()
      .from(friendships)
      .where(and(eq(friendships.id, req.params.id), eq(friendships.addresseeId, userId)))
      .limit(1);

    if (!f) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    const [updated] = await db
      .update(friendships)
      .set({ status: action, updatedAt: new Date() })
      .where(eq(friendships.id, f.id))
      .returning();

    if (action === 'ACCEPTED') {
      await db.insert(notifications).values({
        userId: f.requesterId,
        type: 'FRIEND_REQUEST',
        title: 'Solicitud aceptada',
        body: `${req.profile!.displayName} ha aceptado tu solicitud de amistad.`,
        linkPath: '/social',
      });
      broadcastToUsers([f.requesterId], { type: 'notification:new', payload: { refresh: true } });
    }

    res.json({ friendship: updated });
  } catch (error) {
    console.error('Respond friend request error:', error);
    res.status(500).json({ error: 'No se pudo responder a la solicitud.' });
  }
});

router.delete('/friends/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [deleted] = await db
      .delete(friendships)
      .where(
        and(
          eq(friendships.id, req.params.id),
          or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId))
        )
      )
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Relación de amistad no encontrada.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('DELETE /friends error:', error);
    res.status(500).json({ error: 'No se pudo eliminar.' });
  }
});

// ==================== BLOCKS & REPORTS ====================
router.get('/blocks', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: userBlocks.id,
        blockedId: userBlocks.blockedId,
        username: profiles.username,
        displayName: profiles.displayName,
        createdAt: userBlocks.createdAt,
      })
      .from(userBlocks)
      .innerJoin(profiles, eq(userBlocks.blockedId, profiles.id))
      .where(eq(userBlocks.blockerId, req.profile!.id));
    res.json({ blocks: rows });
  } catch (error) {
    console.error('GET /blocks error:', error);
    res.status(500).json({ error: 'No se pudieron obtener los usuarios bloqueados.' });
  }
});

router.post('/blocks', async (req: AuthRequest, res) => {
  try {
    const blockerId = req.profile!.id;
    const blockedId = String(req.body.targetUserId || '');
    if (!blockedId || blockedId === blockerId) {
      return res.status(400).json({ error: 'Usuario inválido.' });
    }
    const [row] = await db
      .insert(userBlocks)
      .values({ blockerId, blockedId })
      .onConflictDoNothing({ target: [userBlocks.blockerId, userBlocks.blockedId] })
      .returning();
    res.status(201).json({ block: row });
  } catch (error) {
    console.error('POST /blocks error:', error);
    res.status(500).json({ error: 'No se pudo bloquear al usuario.' });
  }
});

router.delete('/blocks/:targetUserId', async (req: AuthRequest, res) => {
  try {
    await db
      .delete(userBlocks)
      .where(
        and(
          eq(userBlocks.blockerId, req.profile!.id),
          eq(userBlocks.blockedId, req.params.targetUserId)
        )
      );
    res.json({ unblockedUserId: req.params.targetUserId });
  } catch (error) {
    console.error('DELETE /blocks error:', error);
    res.status(500).json({ error: 'No se pudo desbloquear al usuario.' });
  }
});

router.post('/reports', async (req: AuthRequest, res) => {
  try {
    const targetType = String(req.body.targetType || '').toUpperCase();
    const targetId = String(req.body.targetId || '');
    const reason = String(req.body.reason || '').trim();
    const details = String(req.body.details || '').trim();

    if (!['USER', 'CONVERSATION', 'MESSAGE', 'CLASS', 'GROUP', 'POST', 'COMMENT'].includes(targetType) || !targetId || !reason) {
      return res.status(400).json({ error: 'Completa el motivo del reporte.' });
    }

    const [created] = await db
      .insert(reports)
      .values({
        reporterId: req.profile!.id,
        targetType,
        targetId,
        reason,
        details,
      })
      .returning();

    res.status(201).json({ report: created });
  } catch (error) {
    console.error('POST /reports error:', error);
    res.status(500).json({ error: 'No se pudo enviar el reporte.' });
  }
});

// ==================== DIRECT & GROUP CONVERSATIONS ====================
router.get('/conversations', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const memberships = await db
      .select()
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, userId));

    if (memberships.length === 0) {
      return res.json({ conversations: [] });
    }

    const convIds = memberships.map((m) => m.conversationId);
    const convRows = await db
      .select()
      .from(conversations)
      .where(inArray(conversations.id, convIds))
      .orderBy(desc(conversations.updatedAt));

    const allMembers = await db
      .select({
        conversationId: conversationMembers.conversationId,
        userId: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(conversationMembers)
      .innerJoin(profiles, eq(conversationMembers.userId, profiles.id))
      .where(inArray(conversationMembers.conversationId, convIds));

    const groupIds = convRows.map((c) => c.groupId).filter(Boolean) as string[];
    const groupRows =
      groupIds.length > 0
        ? await db.select().from(studyGroups).where(inArray(studyGroups.id, groupIds))
        : [];
    const groupMap = new Map(groupRows.map((g) => [g.id, g]));

    const myMembershipMap = new Map(memberships.map((m) => [m.conversationId, m]));

    // Fetch latest message and unread count per conversation
    const allMsgs = await db
      .select()
      .from(messages)
      .where(inArray(messages.conversationId, convIds))
      .orderBy(desc(messages.createdAt));

    const enriched = convRows.map((c) => {
      const mems = allMembers.filter((m) => m.conversationId === c.id);
      const otherMember = mems.find((m) => m.userId !== userId) || null;
      const myMem = myMembershipMap.get(c.id);
      const convMsgs = allMsgs.filter((m) => m.conversationId === c.id);
      const lastMessage = convMsgs[0] || null;
      const unreadCount = convMsgs.filter(
        (m) =>
          m.senderId !== userId &&
          myMem &&
          new Date(m.createdAt).getTime() > new Date(myMem.lastReadAt).getTime()
      ).length;

      return {
        ...c,
        group: c.groupId ? groupMap.get(c.groupId) || null : null,
        otherUser: c.type === 'DIRECT' ? otherMember : null,
        membersCount: mems.length,
        lastMessage,
        unreadCount,
      };
    });

    res.json({ conversations: enriched });
  } catch (error) {
    console.error('GET /conversations error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las conversaciones.' });
  }
});

router.post('/conversations/direct', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const targetUserId = String(req.body.targetUserId || '');
    if (!targetUserId || targetUserId === userId) {
      return res.status(400).json({ error: 'Usuario destino inválido.' });
    }

    if (req.profile!.under14AccessLocked) {
      return res.status(403).json({
        error: 'La mensajería requiere autorización parental verificada.',
      });
    }

    const [targetUser] = await db
      .select({
        id: profiles.id,
        status: profiles.status,
        privacySettings: profiles.privacySettings,
      })
      .from(profiles)
      .where(eq(profiles.id, targetUserId))
      .limit(1);

    if (!targetUser || targetUser.status !== 'ACTIVE') {
      return res.status(404).json({ error: 'Usuario destino no encontrado.' });
    }

    const dmPolicy = targetUser.privacySettings?.allowDirectMessagesFrom || 'FRIENDS_ONLY';
    if (dmPolicy === 'NOBODY') {
      return res.status(403).json({
        error: 'Este usuario ha limitado los mensajes directos privados.',
      });
    }
    if (dmPolicy === 'FRIENDS_ONLY') {
      const [acceptedFriendship] = await db
        .select({ id: friendships.id })
        .from(friendships)
        .where(
          and(
            eq(friendships.status, 'ACCEPTED'),
            or(
              and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, targetUserId)),
              and(eq(friendships.requesterId, targetUserId), eq(friendships.addresseeId, userId))
            )
          )
        )
        .limit(1);
      if (!acceptedFriendship) {
        return res.status(403).json({
          error: 'Este estudiante solo acepta mensajes directos de sus amistades.',
        });
      }
    }

    const block = await db
      .select()
      .from(userBlocks)
      .where(
        or(
          and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, targetUserId)),
          and(eq(userBlocks.blockerId, targetUserId), eq(userBlocks.blockedId, userId))
        )
      )
      .limit(1);
    if (block.length > 0) {
      return res.status(403).json({ error: 'Esta conversación está bloqueada.' });
    }

    const sorted = [userId, targetUserId].sort();
    const directKey = `${sorted[0]}:${sorted[1]}`;

    const existing = await db
      .select()
      .from(conversations)
      .where(eq(conversations.directKey, directKey))
      .limit(1);

    if (existing.length > 0) {
      return res.json({ conversation: existing[0] });
    }

    const created = await db.transaction(async (tx) => {
      const [conv] = await tx
        .insert(conversations)
        .values({ type: 'DIRECT', directKey })
        .returning();

      await tx.insert(conversationMembers).values([
        { conversationId: conv.id, userId },
        { conversationId: conv.id, userId: targetUserId },
      ]);

      return conv;
    });

    res.status(201).json({ conversation: created });
  } catch (error) {
    console.error('POST /conversations/direct error:', error);
    res.status(500).json({ error: 'No se pudo iniciar la conversación.' });
  }
});

router.get('/conversations/:id/messages', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const convId = req.params.id;

    const [membership] = await db
      .select()
      .from(conversationMembers)
      .where(
        and(eq(conversationMembers.conversationId, convId), eq(conversationMembers.userId, userId))
      )
      .limit(1);

    if (!membership) {
      return res.status(403).json({ error: 'No tienes acceso a esta conversación.' });
    }

    const rows = await db
      .select({
        id: messages.id,
        conversationId: messages.conversationId,
        senderId: messages.senderId,
        content: messages.content,
        createdAt: messages.createdAt,
        senderName: profiles.displayName,
        senderUsername: profiles.username,
        senderAvatar: profiles.avatarUrl,
      })
      .from(messages)
      .innerJoin(profiles, eq(messages.senderId, profiles.id))
      .where(eq(messages.conversationId, convId))
      .orderBy(messages.createdAt);

    await db
      .update(conversationMembers)
      .set({ lastReadAt: new Date() })
      .where(eq(conversationMembers.id, membership.id));

    res.json({ messages: rows });
  } catch (error) {
    console.error('GET /conversations/:id/messages error:', error);
    res.status(500).json({ error: 'No se pudieron obtener los mensajes.' });
  }
});

router.post('/conversations/:id/messages', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const convId = req.params.id;
    const content = String(req.body.content || '').trim();

    if (!content) return res.status(400).json({ error: 'El mensaje no puede estar vacío.' });
    if (content.length > 2000) {
      return res.status(400).json({ error: 'El mensaje supera el límite de 2000 caracteres.' });
    }

    const members = await db
      .select()
      .from(conversationMembers)
      .where(eq(conversationMembers.conversationId, convId));

    const isMember = members.some((m) => m.userId === userId);
    if (!isMember) {
      return res.status(403).json({ error: 'No perteneces a esta conversación.' });
    }

    // Check direct block
    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, convId))
      .limit(1);
    if (conv?.type === 'DIRECT') {
      const other = members.find((m) => m.userId !== userId);
      if (other) {
        const block = await db
          .select()
          .from(userBlocks)
          .where(
            or(
              and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, other.userId)),
              and(eq(userBlocks.blockerId, other.userId), eq(userBlocks.blockedId, userId))
            )
          )
          .limit(1);
        if (block.length > 0) {
          return res.status(403).json({ error: 'No puedes enviar mensajes porque hay un bloqueo activo.' });
        }
      }
    }

    const [created] = await db
      .insert(messages)
      .values({ conversationId: convId, senderId: userId, content })
      .returning();

    await db
      .update(conversations)
      .set({ updatedAt: new Date() })
      .where(eq(conversations.id, convId));

    await db
      .update(conversationMembers)
      .set({ lastReadAt: new Date() })
      .where(and(eq(conversationMembers.conversationId, convId), eq(conversationMembers.userId, userId)));

    const payload = {
      ...created,
      senderName: req.profile!.displayName,
      senderUsername: req.profile!.username,
      senderAvatar: req.profile!.avatarUrl,
    };

    broadcastToConversation(convId, { type: 'message:new', payload });

    const recipientIds = members.filter((m) => m.userId !== userId).map((m) => m.userId);
    if (recipientIds.length > 0) {
      broadcastToUsers(recipientIds, { type: 'message:new', payload });
      await db.insert(notifications).values(
        recipientIds.map((rid) => ({
          userId: rid,
          type: 'NEW_MESSAGE',
          title: `Nuevo mensaje de ${req.profile!.displayName}`,
          body: content.slice(0, 90),
          linkPath: '/messages',
        }))
      );
      broadcastToUsers(recipientIds, { type: 'notification:new', payload: { refresh: true } });
    }

    res.status(201).json({ message: payload });
  } catch (error) {
    console.error('POST message error:', error);
    res.status(500).json({ error: 'No se pudo enviar el mensaje.' });
  }
});

// ==================== STUDY GROUPS ====================
function generateGroupCode() {
  return generateSecureCode('GRP', 10);
}

router.get('/groups', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const memberships = await db
      .select()
      .from(groupMembers)
      .where(eq(groupMembers.userId, userId));

    if (memberships.length === 0) return res.json({ groups: [] });

    const groupIds = memberships.map((m) => m.groupId);
    const groupRows = await db
      .select()
      .from(studyGroups)
      .where(inArray(studyGroups.id, groupIds))
      .orderBy(desc(studyGroups.createdAt));

    const allMembers = await db
      .select({ groupId: groupMembers.groupId })
      .from(groupMembers)
      .where(inArray(groupMembers.groupId, groupIds));

    const countMap = new Map<string, number>();
    for (const m of allMembers) {
      countMap.set(m.groupId, (countMap.get(m.groupId) || 0) + 1);
    }

    const myRoleMap = new Map(memberships.map((m) => [m.groupId, m.role]));

    res.json({
      groups: groupRows.map((g) => ({
        ...g,
        myRole: myRoleMap.get(g.id) || 'MEMBER',
        memberCount: countMap.get(g.id) || 1,
      })),
    });
  } catch (error) {
    console.error('GET /groups error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los grupos.' });
  }
});

router.post('/groups', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const imageUrl = req.body.imageUrl ? String(req.body.imageUrl) : null;

    if (!name) return res.status(400).json({ error: 'El nombre del grupo es obligatorio.' });

    const created = await db.transaction(async (tx) => {
      const [grp] = await tx
        .insert(studyGroups)
        .values({ name, description, imageUrl, ownerId: userId })
        .returning();

      const [conv] = await tx
        .insert(conversations)
        .values({ type: 'GROUP', groupId: grp.id })
        .returning();

      const [updatedGrp] = await tx
        .update(studyGroups)
        .set({ conversationId: conv.id })
        .where(eq(studyGroups.id, grp.id))
        .returning();

      await tx.insert(groupMembers).values({ groupId: grp.id, userId, role: 'OWNER' });
      await tx.insert(conversationMembers).values({ conversationId: conv.id, userId });

      const [inv] = await tx
        .insert(groupInvitations)
        .values({ groupId: grp.id, code: generateGroupCode(), createdBy: userId })
        .returning();

      return { grp: updatedGrp, inv };
    });

    res.status(201).json({ group: created.grp, invitation: created.inv });
  } catch (error) {
    console.error('POST /groups error:', error);
    res.status(500).json({ error: 'No se pudo crear el grupo.' });
  }
});

router.post('/groups/join', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const code = String(req.body.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: 'Introduce un código de grupo válido.' });

    const result = await db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(groupInvitations)
        .where(eq(groupInvitations.code, code))
        .limit(1);

      if (!inv || inv.isRevoked) {
        return { error: 'Código inválido o revocado.', status: 404 };
      }
      if (inv.expiresAt && new Date(inv.expiresAt) <= new Date()) {
        return { error: 'Este código de grupo ha caducado.', status: 400 };
      }
      if (inv.maxUses && inv.useCount >= inv.maxUses) {
        return { error: 'Este código de grupo ha alcanzado el límite de usos.', status: 400 };
      }

      const existing = await tx
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, inv.groupId), eq(groupMembers.userId, userId)))
        .limit(1);

      if (existing.length > 0) {
        return { error: 'Ya perteneces a este grupo.', status: 409 };
      }

      const [grp] = await tx
        .select()
        .from(studyGroups)
        .where(eq(studyGroups.id, inv.groupId))
        .limit(1);

      if (!grp) return { error: 'Grupo no encontrado.', status: 404 };

      await tx.insert(groupMembers).values({ groupId: grp.id, userId, role: 'MEMBER' });
      if (grp.conversationId) {
        await tx
          .insert(conversationMembers)
          .values({ conversationId: grp.conversationId, userId })
          .onConflictDoNothing();
      }
      await tx
        .update(groupInvitations)
        .set({ useCount: inv.useCount + 1 })
        .where(eq(groupInvitations.id, inv.id));

      return { grp };
    });

    if ('error' in result) return res.status(result.status ?? 400).json({ error: result.error });
    res.json({ group: result.grp });
  } catch (error) {
    console.error('POST /groups/join error:', error);
    res.status(500).json({ error: 'No se pudo unir al grupo.' });
  }
});

router.get('/groups/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const groupId = req.params.id;

    const [membership] = await db
      .select()
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
      .limit(1);

    if (!membership && !isAdminRole(req.profile!.role)) {
      return res.status(403).json({ error: 'No perteneces a este grupo.' });
    }

    const [grp] = await db.select().from(studyGroups).where(eq(studyGroups.id, groupId)).limit(1);
    if (!grp) return res.status(404).json({ error: 'Grupo no encontrado.' });

    const members = await db
      .select({
        memberId: groupMembers.id,
        role: groupMembers.role,
        joinedAt: groupMembers.joinedAt,
        profileId: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        level: profiles.level,
      })
      .from(groupMembers)
      .innerJoin(profiles, eq(groupMembers.userId, profiles.id))
      .where(eq(groupMembers.groupId, groupId));

    const canManage = membership?.role === 'OWNER' || membership?.role === 'ADMIN' || isAdminRole(req.profile!.role);
    const invitations = canManage
      ? await db
          .select()
          .from(groupInvitations)
          .where(eq(groupInvitations.groupId, groupId))
          .orderBy(desc(groupInvitations.createdAt))
      : [];

    res.json({
      group: grp,
      myRole: membership?.role || 'ADMIN',
      members,
      invitations,
    });
  } catch (error) {
    console.error('GET /groups/:id error:', error);
    res.status(500).json({ error: 'No se pudo cargar el grupo.' });
  }
});

router.post('/groups/:id/invitations', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const groupId = req.params.id;

    const [membership] = await db
      .select()
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
      .limit(1);

    if (!membership || (membership.role !== 'OWNER' && membership.role !== 'ADMIN')) {
      return res.status(403).json({ error: 'Sin permisos para invitar.' });
    }

    const invitedUserId = req.body.invitedUserId ? String(req.body.invitedUserId) : null;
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
      .insert(groupInvitations)
      .values({ groupId, code: generateGroupCode(), createdBy: userId, invitedUserId, expiresAt, maxUses })
      .returning();

    if (invitedUserId) {
      const [grp] = await db.select().from(studyGroups).where(eq(studyGroups.id, groupId)).limit(1);
      await db.insert(notifications).values({
        userId: invitedUserId,
        type: 'GROUP_INVITE',
        title: `Invitación al grupo ${grp?.name || ''}`,
        body: `${req.profile!.displayName} te ha invitado con el código ${inv.code}.`,
        linkPath: '/groups',
      });
      broadcastToUsers([invitedUserId], { type: 'notification:new', payload: { refresh: true } });
    }

    res.status(201).json({ invitation: inv });
  } catch (error) {
    console.error('POST /groups/:id/invitations error:', error);
    res.status(500).json({ error: 'No se pudo crear la invitación al grupo.' });
  }
});

router.patch('/groups/:id/invitations/:invId/revoke', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const groupId = req.params.id;
    const [membership] = await db
      .select()
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
      .limit(1);
    if (!membership || (membership.role !== 'OWNER' && membership.role !== 'ADMIN')) {
      return res.status(403).json({ error: 'Sin permisos para revocar invitaciones.' });
    }
    const [updated] = await db
      .update(groupInvitations)
      .set({ isRevoked: true })
      .where(and(eq(groupInvitations.id, req.params.invId), eq(groupInvitations.groupId, groupId)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Invitación no encontrada.' });
    res.json({ invitation: updated });
  } catch (error) {
    console.error('Revoke group invitation error:', error);
    res.status(500).json({ error: 'No se pudo revocar la invitación.' });
  }
});

router.post('/groups/:id/leave', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const groupId = req.params.id;

    const [grp] = await db.select().from(studyGroups).where(eq(studyGroups.id, groupId)).limit(1);
    if (!grp) return res.status(404).json({ error: 'Grupo no encontrado.' });
    if (grp.ownerId === userId) {
      return res.status(400).json({ error: 'Eres el propietario. Elimina el grupo si deseas cerrarlo.' });
    }

    await db
      .delete(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)));
    if (grp.conversationId) {
      await db
        .delete(conversationMembers)
        .where(
          and(
            eq(conversationMembers.conversationId, grp.conversationId),
            eq(conversationMembers.userId, userId)
          )
        );
    }

    res.json({ leftGroupId: groupId });
  } catch (error) {
    console.error('Leave group error:', error);
    res.status(500).json({ error: 'No se pudo abandonar el grupo.' });
  }
});

router.delete('/groups/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [grp] = await db
      .select()
      .from(studyGroups)
      .where(eq(studyGroups.id, req.params.id))
      .limit(1);
    if (!grp) return res.status(404).json({ error: 'Grupo no encontrado.' });
    if (grp.ownerId !== userId && !isAdminRole(req.profile!.role)) {
      return res.status(403).json({ error: 'Solo el propietario puede eliminar el grupo.' });
    }
    await db.delete(studyGroups).where(eq(studyGroups.id, grp.id));
    res.json({ deletedId: grp.id });
  } catch (error) {
    console.error('Delete group error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el grupo.' });
  }
});

export default router;
