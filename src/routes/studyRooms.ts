import crypto from 'crypto';
import { Router, type NextFunction, type Response } from 'express';
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aiConversations,
  calendarEvents,
  friendships,
  notes,
  notifications,
  profiles,
  reports,
  studyRoomChallengeAttempts,
  studyRoomChallenges,
  studyRoomEvents,
  studyRoomInvitations,
  studyRoomMaterials,
  studyRoomMembers,
  studyRoomMessages,
  studyRoomSessions,
  studyRoomTasks,
  studyRoomWhiteboardSnapshots,
  studyRoomWhiteboardStates,
  studyRooms,
  studySessions,
  subjects,
  tasks,
  uploadedFiles,
  userBlocks,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  ALLOWED_AI_MIME_TYPES,
  extractTextFromDocx,
  sanitizeFileName,
} from '../services/ai/AIFileProcessor.ts';
import { awardXpAndEvaluate } from '../services/gamification.ts';
import { generateSecureCode, generateSecureToken } from '../services/growth.ts';
import {
  broadcastToRoom,
  broadcastToUser,
  forceMuteUserVoiceRealtime,
  forceRemoveUserFromRoomRealtime,
  getRoomOnlineUserIds,
  getRoomVoicePeersList,
} from '../services/realtime.ts';
import { getSupabaseAdminClient } from '../services/supabase-admin.ts';
import { isStudyRoomsSchemaReady } from '../services/studyRooms/studyRoomsSchema.ts';
import {
  gradeRoomChallengeAttempt,
  listRoomAIMessages,
  streamRoomAIChat,
} from '../services/studyRooms/StudyRoomsAIService.ts';
import type { RoomChallengeQuestion } from '../types/studyRooms.ts';

const router = Router();
router.use(requireAuth);

const ROOM_STORAGE_BUCKET = 'mystudent-room-materials';
const MAX_ROOM_MATERIAL_BYTES = 5 * 1024 * 1024; // 5 MB

// In-memory sliding window anti-spam guards
const chatRateWindow = new Map<string, number[]>();
const roomCreateRateWindow = new Map<string, number[]>();

function checkRateLimit(map: Map<string, number[]>, key: string, maxCount: number, windowMs: number) {
  const now = Date.now();
  const list = (map.get(key) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxCount) return false;
  list.push(now);
  map.set(key, list);
  return true;
}

async function requireSchemaReady(_req: AuthRequest, res: Response, next: NextFunction) {
  const ready = await isStudyRoomsSchemaReady();
  if (!ready) {
    return res.status(503).json({
      error:
        'El módulo de Salas de Estudio requiere aplicar la migración SQL 202601010019_study_rooms.sql en Supabase.',
      code: 'STUDY_ROOMS_MIGRATION_REQUIRED',
    });
  }
  return next();
}

router.use(requireSchemaReady);

function assertNotUnder14Locked(req: AuthRequest, res: Response): boolean {
  if (req.profile?.under14AccessLocked) {
    res.status(403).json({
      error:
        'Tu cuenta requiere verificación de padre, madre o tutor legal antes de participar en salas colaborativas.',
      code: 'UNDER14_ACCESS_LOCKED',
    });
    return false;
  }
  return true;
}

function isHostOrMod(role: string) {
  return role === 'OWNER' || role === 'MODERATOR';
}

function canMemberEditWhiteboard(
  room: typeof studyRooms.$inferSelect,
  member: typeof studyRoomMembers.$inferSelect
) {
  if (isHostOrMod(member.role)) return true;
  if (room.whiteboardEditMode === 'HOSTS_ONLY') return false;
  if (room.whiteboardEditMode === 'SELECTED') return Boolean(member.canEditWhiteboard);
  return true;
}

function computeLiveTimerFields(session: typeof studyRoomSessions.$inferSelect) {
  const nowMs = Date.now();
  let elapsed = Number(session.accumulatedSeconds || 0);
  if (session.status === 'RUNNING' && session.lastResumedAt) {
    const delta = Math.max(0, Math.floor((nowMs - new Date(session.lastResumedAt).getTime()) / 1000));
    elapsed += delta;
  }
  const duration = Math.max(60, Number(session.durationSeconds || 1500));
  const cappedElapsed = Math.min(elapsed, duration);
  const remaining = Math.max(0, duration - cappedElapsed);
  return {
    elapsedSeconds: cappedElapsed,
    remainingSeconds: remaining,
    serverTime: new Date(nowMs).toISOString(),
  };
}

async function getBlockedUserIdsSet(userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ blockerId: userBlocks.blockerId, blockedId: userBlocks.blockedId })
    .from(userBlocks)
    .where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId)));
  const set = new Set<string>();
  for (const r of rows) {
    if (r.blockerId !== userId) set.add(r.blockerId);
    if (r.blockedId !== userId) set.add(r.blockedId);
  }
  return set;
}

async function requireActiveMember(roomId: string, userId: string) {
  const [room] = await db.select().from(studyRooms).where(eq(studyRooms.id, roomId)).limit(1);
  if (!room) {
    return { ok: false as const, status: 404, error: 'Sala de estudio no encontrada.' };
  }
  if (room.status === 'DISABLED') {
    return {
      ok: false as const,
      status: 403,
      error: 'Esta sala ha sido deshabilitada por moderación.',
    };
  }
  const [member] = await db
    .select()
    .from(studyRoomMembers)
    .where(and(eq(studyRoomMembers.roomId, roomId), eq(studyRoomMembers.userId, userId)))
    .limit(1);

  if (!member || member.status !== 'ACTIVE') {
    return {
      ok: false as const,
      status: 403,
      error:
        member?.status === 'BANNED'
          ? 'No tienes permiso para acceder a esta sala.'
          : 'Debes unirte activamente a la sala primero.',
    };
  }
  return { ok: true as const, room, member };
}

async function createRoomSystemMessage(roomId: string, content: string) {
  const [msg] = await db
    .insert(studyRoomMessages)
    .values({
      roomId,
      senderId: null,
      senderType: 'SYSTEM',
      messageType: 'SYSTEM',
      content,
      reactionsJson: {},
      isPinned: false,
      isDeleted: false,
    })
    .returning();

  const formatted = {
    id: msg.id,
    roomId: msg.roomId,
    senderId: null,
    senderType: 'SYSTEM' as const,
    messageType: 'SYSTEM' as const,
    content: msg.content,
    replyToId: null,
    reactionsJson: {},
    isPinned: false,
    materialId: null,
    attachmentUrl: null,
    attachmentName: null,
    isDeleted: false,
    createdAt: msg.createdAt.toISOString(),
    senderName: 'Sala',
    senderUsername: null,
    senderAvatar: null,
  };

  broadcastToRoom(roomId, { type: 'room:chat:new', payload: { roomId, message: formatted } });
  return formatted;
}

async function hydrateRoomsList(roomsRows: Array<typeof studyRooms.$inferSelect>, viewerId: string) {
  if (roomsRows.length === 0) return [];
  const roomIds = roomsRows.map((r) => r.id);
  const creatorIds = Array.from(new Set(roomsRows.map((r) => r.creatorId)));

  const [membersRows, creatorRows, timerRows] = await Promise.all([
    db
      .select({
        roomId: studyRoomMembers.roomId,
        userId: studyRoomMembers.userId,
        role: studyRoomMembers.role,
        status: studyRoomMembers.status,
        canEditWhiteboard: studyRoomMembers.canEditWhiteboard,
        voiceMutedByMod: studyRoomMembers.voiceMutedByMod,
      })
      .from(studyRoomMembers)
      .where(inArray(studyRoomMembers.roomId, roomIds)),
    db
      .select({
        id: profiles.id,
        displayName: profiles.displayName,
        username: profiles.username,
        avatarUrl: profiles.avatarUrl,
      })
      .from(profiles)
      .where(inArray(profiles.id, creatorIds)),
    db
      .select({ roomId: studyRoomSessions.roomId, status: studyRoomSessions.status })
      .from(studyRoomSessions)
      .where(inArray(studyRoomSessions.roomId, roomIds)),
  ]);

  const creatorMap = new Map(creatorRows.map((c) => [c.id, c]));
  const activeCountMap = new Map<string, number>();
  const myMemberMap = new Map<string, typeof membersRows[number]>();
  for (const m of membersRows) {
    if (m.status === 'ACTIVE') {
      activeCountMap.set(m.roomId, (activeCountMap.get(m.roomId) || 0) + 1);
    }
    if (m.userId === viewerId) {
      myMemberMap.set(m.roomId, m);
    }
  }
  const activeTimerSet = new Set(
    timerRows.filter((t) => t.status === 'RUNNING').map((t) => t.roomId)
  );

  return roomsRows.map((r) => {
    const my = myMemberMap.get(r.id);
    const creator = creatorMap.get(r.creatorId) || null;
    return {
      ...r,
      activeMembersCount: activeCountMap.get(r.id) || 0,
      myMembership: my
        ? {
            role: my.role,
            status: my.status,
            canEditWhiteboard: my.canEditWhiteboard,
            voiceMutedByMod: my.voiceMutedByMod,
          }
        : null,
      creatorPublic: creator
        ? {
            id: creator.id,
            displayName: creator.displayName,
            username: creator.username,
            avatarUrl: creator.avatarUrl,
          }
        : null,
      hasActiveTimer: activeTimerSet.has(r.id),
      lastActivityAt: r.lastActivityAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
    };
  });
}

// 1. Discovery: My Rooms, Public Explorer & Pending Invitations
router.get('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const q = String(req.query.q || '').trim().toLowerCase();
    const subjectFilter = String(req.query.subject || '').trim().toLowerCase();
    const languageFilter = String(req.query.language || '').trim().toLowerCase();
    const availableOnly = String(req.query.availableOnly || '') === 'true';

    const [myMemberRows, blockedSet, inviteRows] = await Promise.all([
      db
        .select({ roomId: studyRoomMembers.roomId, status: studyRoomMembers.status })
        .from(studyRoomMembers)
        .where(eq(studyRoomMembers.userId, userId)),
      getBlockedUserIdsSet(userId),
      db
        .select({
          inv: studyRoomInvitations,
          roomName: studyRooms.name,
          roomTopic: studyRooms.topic,
          roomSubjectLabel: studyRooms.subjectLabel,
          roomStatus: studyRooms.status,
          inviterName: profiles.displayName,
        })
        .from(studyRoomInvitations)
        .innerJoin(studyRooms, eq(studyRoomInvitations.roomId, studyRooms.id))
        .innerJoin(profiles, eq(studyRoomInvitations.createdBy, profiles.id))
        .where(
          and(
            eq(studyRoomInvitations.invitedUserId, userId),
            eq(studyRoomInvitations.isRevoked, false)
          )
        )
        .orderBy(desc(studyRoomInvitations.createdAt))
        .limit(20),
    ]);

    const activeMyRoomIds = myMemberRows.filter((m) => m.status === 'ACTIVE').map((m) => m.roomId);
    const leftRoomIds = myMemberRows.filter((m) => m.status === 'LEFT').map((m) => m.roomId);
    const excludedRoomIds = new Set(
      myMemberRows.filter((m) => m.status === 'BANNED' || m.status === 'KICKED').map((m) => m.roomId)
    );

    const [myMemberRoomsRaw, creatorOwnedRoomsRaw, leftPrivateRoomsRaw, publicRoomRows] = await Promise.all([
      activeMyRoomIds.length > 0
        ? db
            .select()
            .from(studyRooms)
            .where(and(inArray(studyRooms.id, activeMyRoomIds), ne(studyRooms.status, 'DISABLED')))
            .orderBy(desc(studyRooms.lastActivityAt))
        : Promise.resolve([]),
      db
        .select()
        .from(studyRooms)
        .where(and(eq(studyRooms.creatorId, userId), ne(studyRooms.status, 'DISABLED')))
        .orderBy(desc(studyRooms.lastActivityAt)),
      leftRoomIds.length > 0
        ? db
            .select()
            .from(studyRooms)
            .where(
              and(
                inArray(studyRooms.id, leftRoomIds),
                eq(studyRooms.visibility, 'PRIVATE'),
                ne(studyRooms.status, 'DISABLED')
              )
            )
            .orderBy(desc(studyRooms.lastActivityAt))
        : Promise.resolve([]),
      db
        .select()
        .from(studyRooms)
        .where(and(eq(studyRooms.visibility, 'PUBLIC'), eq(studyRooms.status, 'ACTIVE')))
        .orderBy(desc(studyRooms.lastActivityAt))
        .limit(80),
    ]);

    // Merge active rooms + rooms created by user (host never loses access to own room)
    const myRoomsMap = new Map<string, typeof studyRooms.$inferSelect>();
    for (const r of [...myMemberRoomsRaw, ...creatorOwnedRoomsRaw]) {
      if (!myRoomsMap.has(r.id)) myRoomsMap.set(r.id, r);
    }
    const myRoomRows = Array.from(myRoomsMap.values()).sort(
      (a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime()
    );

    const previousPrivateFiltered = leftPrivateRoomsRaw.filter(
      (r) => !myRoomsMap.has(r.id) && !excludedRoomIds.has(r.id) && !blockedSet.has(r.creatorId)
    );

    const [hydratedMine, hydratedPreviousPrivate, hydratedPublicRaw] = await Promise.all([
      hydrateRoomsList(myRoomRows, userId),
      hydrateRoomsList(previousPrivateFiltered, userId),
      hydrateRoomsList(
        publicRoomRows.filter(
          (r) =>
            (r.creatorId === userId || !excludedRoomIds.has(r.id)) &&
            !blockedSet.has(r.creatorId)
        ),
        userId
      ),
    ]);

    const filteredPublic = hydratedPublicRaw.filter((r) => {
      if (q) {
        const hay = `${r.name} ${r.topic} ${r.subjectLabel} ${r.description} ${(r.tagsJson || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (subjectFilter && !r.subjectLabel.toLowerCase().includes(subjectFilter)) return false;
      if (languageFilter && languageFilter !== 'all' && r.language.toLowerCase() !== languageFilter) {
        return false;
      }
      if (availableOnly && (r.lockNewJoins || r.activeMembersCount >= r.maxParticipants)) {
        return false;
      }
      return true;
    });

    const nowMs = Date.now();
    const pendingInvitations = inviteRows
      .filter(
        ({ inv, roomStatus }) =>
          roomStatus !== 'DISABLED' &&
          !excludedRoomIds.has(inv.roomId) &&
          (!inv.expiresAt || new Date(inv.expiresAt).getTime() > nowMs) &&
          (inv.maxUses === null || inv.useCount < inv.maxUses)
      )
      .map(({ inv, roomName, roomTopic, roomSubjectLabel, inviterName }) => ({
        ...inv,
        roomName,
        roomTopic,
        roomSubjectLabel,
        inviterName,
        createdAt: inv.createdAt.toISOString(),
        expiresAt: inv.expiresAt ? inv.expiresAt.toISOString() : null,
      }));

    res.json({
      myRooms: hydratedMine,
      previousPrivateRooms: hydratedPreviousPrivate,
      publicRooms: filteredPublic,
      pendingInvitations,
    });
  } catch (error) {
    console.error('GET /api/study-rooms error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las salas de estudio.' });
  }
});

// 2. Create Study Room
router.post('/', async (req: AuthRequest, res) => {
  try {
    if (!assertNotUnder14Locked(req, res)) return;
    const userId = req.profile!.id;
    if (!checkRateLimit(roomCreateRateWindow, userId, 8, 60 * 60_000)) {
      return res.status(429).json({
        error: 'Has creado demasiadas salas recientemente. Espera un poco antes de abrir otra.',
      });
    }

    const name = String(req.body.name || '').trim().slice(0, 90);
    const description = String(req.body.description || '').trim().slice(0, 500);
    const topic = String(req.body.topic || '').trim().slice(0, 120);
    const language = ['es', 'en', 'fr', 'de', 'pt'].includes(String(req.body.language || 'es').toLowerCase())
      ? String(req.body.language || 'es').toLowerCase()
      : 'es';
    const visibility = String(req.body.visibility || 'PUBLIC').toUpperCase() === 'PRIVATE'
      ? 'PRIVATE'
      : 'PUBLIC';
    const maxParticipants = Math.min(50, Math.max(2, Number(req.body.maxParticipants || 12)));
    const allowVoice = req.body.allowVoice !== false;
    const allowChallenges = req.body.allowChallenges !== false;
    const allowParticipantMaterials = req.body.allowParticipantMaterials !== false;
    const allowParticipantTasks = req.body.allowParticipantTasks !== false;
    const whiteboardEditMode = ['ALL', 'SELECTED', 'HOSTS_ONLY'].includes(
      String(req.body.whiteboardEditMode || '').toUpperCase()
    )
      ? String(req.body.whiteboardEditMode).toUpperCase()
      : 'ALL';
    const tagsJson = Array.isArray(req.body.tags)
      ? req.body.tags.map((t: unknown) => String(t).trim().slice(0, 28)).filter(Boolean).slice(0, 6)
      : [];

    if (name.length < 3) {
      return res.status(400).json({ error: 'El nombre de la sala debe tener al menos 3 caracteres.' });
    }

    let resolvedSubjectId: string | null = null;
    let subjectLabel = String(req.body.subjectLabel || '').trim().slice(0, 60) || 'General';
    if (req.body.subjectId) {
      const [ownedSubj] = await db
        .select({ id: subjects.id, name: subjects.name })
        .from(subjects)
        .where(and(eq(subjects.id, String(req.body.subjectId)), eq(subjects.userId, userId)))
        .limit(1);
      if (ownedSubj) {
        resolvedSubjectId = ownedSubj.id;
        subjectLabel = ownedSubj.name;
      }
    }

    const slugBase = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32);
    const slug = `${slugBase || 'sala'}-${crypto.randomBytes(3).toString('hex')}`;

    const [sharedConv] = await db
      .insert(aiConversations)
      .values({
        userId,
        subjectId: null,
        title: `Sala: ${name}`,
        mode: 'TUTOR',
        educationLevel: req.profile!.educationLevel || '',
        course: '',
      })
      .returning();

    const [room] = await db
      .insert(studyRooms)
      .values({
        slug,
        name,
        description,
        creatorId: userId,
        subjectId: resolvedSubjectId,
        subjectLabel,
        topic,
        language,
        educationLevel: req.profile!.educationLevel || '',
        tagsJson,
        visibility,
        status: 'ACTIVE',
        lockNewJoins: false,
        maxParticipants,
        allowVoice,
        allowChallenges,
        allowParticipantMaterials,
        allowParticipantTasks,
        whiteboardEditMode,
        sharedAiConversationId: sharedConv.id,
      })
      .returning();

    await Promise.all([
      db.insert(studyRoomMembers).values({
        roomId: room.id,
        userId,
        role: 'OWNER',
        status: 'ACTIVE',
        canEditWhiteboard: true,
        voiceMutedByMod: false,
      }),
      db.insert(studyRoomWhiteboardStates).values({
        roomId: room.id,
        version: 1,
        elementsJson: [],
        aiBlocksJson: null,
        viewportJson: { x: 0, y: 0, zoom: 1 },
        updatedBy: userId,
      }),
      db.insert(studyRoomSessions).values({
        roomId: room.id,
        phase: 'FOCUS',
        focusMinutes: 25,
        breakMinutes: 5,
        durationSeconds: 1500,
        status: 'IDLE',
        accumulatedSeconds: 0,
      }),
      db.insert(studyRoomEvents).values({
        roomId: room.id,
        actorId: userId,
        eventType: 'ROOM_CREATED',
        metadata: { visibility, maxParticipants },
      }),
    ]);

    let initialInvitation = null;
    if (visibility === 'PRIVATE') {
      const [inv] = await db
        .insert(studyRoomInvitations)
        .values({
          roomId: room.id,
          createdBy: userId,
          inviteCode: generateSecureCode('SR', 6),
          token: generateSecureToken(18),
        })
        .returning();
      initialInvitation = inv;
    }

    const [hydrated] = await hydrateRoomsList([room], userId);
    res.status(201).json({ room: hydrated, invitation: initialInvitation });
  } catch (error) {
    console.error('POST /api/study-rooms error:', error);
    res.status(500).json({ error: 'No se pudo crear la sala de estudio.' });
  }
});

// 3. Join Room by Invitation Code or Token
router.post('/join-by-code', async (req: AuthRequest, res) => {
  try {
    if (!assertNotUnder14Locked(req, res)) return;
    const userId = req.profile!.id;
    const rawCode = String(req.body.code || '').trim();
    if (!rawCode) {
      return res.status(400).json({ error: 'Introduce un código o enlace de invitación.' });
    }
    const upperCode = rawCode.toUpperCase();

    const [inv] = await db
      .select()
      .from(studyRoomInvitations)
      .where(or(eq(studyRoomInvitations.inviteCode, upperCode), eq(studyRoomInvitations.token, rawCode)))
      .limit(1);

    if (!inv || inv.isRevoked) {
      return res.status(404).json({ error: 'Código de invitación inválido o revocado.' });
    }
    if (inv.expiresAt && new Date(inv.expiresAt).getTime() <= Date.now()) {
      return res.status(410).json({ error: 'Esta invitación ha caducado.' });
    }
    if (inv.maxUses !== null && inv.useCount >= inv.maxUses) {
      return res.status(410).json({ error: 'Esta invitación ha alcanzado el límite de usos.' });
    }
    if (inv.invitedUserId && inv.invitedUserId !== userId) {
      return res.status(403).json({ error: 'Esta invitación pertenece a otro usuario.' });
    }

    const [room] = await db.select().from(studyRooms).where(eq(studyRooms.id, inv.roomId)).limit(1);
    if (!room || room.status === 'DISABLED') {
      return res.status(404).json({ error: 'La sala ya no está disponible.' });
    }

    const blockedSet = await getBlockedUserIdsSet(userId);
    if (blockedSet.has(room.creatorId)) {
      return res.status(403).json({ error: 'No es posible unirse a esta sala.' });
    }

    const [existingMember] = await db
      .select()
      .from(studyRoomMembers)
      .where(and(eq(studyRoomMembers.roomId, room.id), eq(studyRoomMembers.userId, userId)))
      .limit(1);

    const isCreator = room.creatorId === userId;
    const hasPersonalReinvite = Boolean(inv.invitedUserId && inv.invitedUserId === userId);

    if (existingMember?.status === 'BANNED' && !isCreator) {
      return res.status(403).json({
        error: 'Has sido vetado de esta sala. Pide al anfitrión o administración que te readmita.',
      });
    }
    if (existingMember?.status === 'KICKED' && !isCreator && !hasPersonalReinvite) {
      return res.status(403).json({
        error: 'Fuiste expulsado de esta sala. El anfitrión o un moderador puede readmitirte.',
      });
    }

    if (existingMember?.status !== 'ACTIVE') {
      if (room.lockNewJoins && !isCreator) {
        return res.status(403).json({ error: 'La sala tiene bloqueados nuevos ingresos.' });
      }
      const activeMembers = await db
        .select({ id: studyRoomMembers.id })
        .from(studyRoomMembers)
        .where(and(eq(studyRoomMembers.roomId, room.id), eq(studyRoomMembers.status, 'ACTIVE')));
      if (activeMembers.length >= room.maxParticipants && !isCreator) {
        return res.status(409).json({ error: 'La sala ha alcanzado su aforo máximo.' });
      }

      if (existingMember) {
        await db
          .update(studyRoomMembers)
          .set({
            status: 'ACTIVE',
            role: isCreator ? 'OWNER' : existingMember.role,
            bannedReason: '',
            kickedBy: null,
            canEditWhiteboard: isCreator || room.whiteboardEditMode === 'ALL',
            joinedAt: new Date(),
            lastSeenAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(studyRoomMembers.id, existingMember.id));
      } else {
        await db.insert(studyRoomMembers).values({
          roomId: room.id,
          userId,
          role: isCreator ? 'OWNER' : 'MEMBER',
          status: 'ACTIVE',
          canEditWhiteboard: isCreator || room.whiteboardEditMode === 'ALL',
        });
      }

      await db
        .update(studyRoomInvitations)
        .set({ useCount: inv.useCount + 1 })
        .where(eq(studyRoomInvitations.id, inv.id));

      await createRoomSystemMessage(room.id, `${req.profile!.displayName} se unió a la sala.`);
      broadcastToRoom(room.id, { type: 'room:members:updated', payload: { roomId: room.id } });
    }

    const [hydrated] = await hydrateRoomsList([room], userId);
    res.json({ roomId: room.id, room: hydrated });
  } catch (error) {
    console.error('POST /api/study-rooms/join-by-code error:', error);
    res.status(500).json({ error: 'No se pudo procesar la invitación.' });
  }
});

// 4. Join Public Room Directly (or rejoin own / previously-joined LEFT room)
router.post('/:id/join', async (req: AuthRequest, res) => {
  try {
    if (!assertNotUnder14Locked(req, res)) return;
    const roomId = req.params.id;
    const userId = req.profile!.id;

    const [room] = await db.select().from(studyRooms).where(eq(studyRooms.id, roomId)).limit(1);
    if (!room || room.status === 'DISABLED') {
      return res.status(404).json({ error: 'Sala de estudio no encontrada.' });
    }

    const isCreator = room.creatorId === userId;
    const blockedSet = await getBlockedUserIdsSet(userId);
    if (!isCreator && blockedSet.has(room.creatorId)) {
      return res.status(403).json({ error: 'No puedes acceder a esta sala.' });
    }

    const [existingMember] = await db
      .select()
      .from(studyRoomMembers)
      .where(and(eq(studyRoomMembers.roomId, roomId), eq(studyRoomMembers.userId, userId)))
      .limit(1);

    if (!isCreator && (existingMember?.status === 'BANNED' || existingMember?.status === 'KICKED')) {
      return res.status(403).json({
        error:
          existingMember.status === 'BANNED'
            ? 'Has sido vetado de esta sala. Solo el anfitrión o administración pueden readmitirte.'
            : 'Fuiste expulsado de esta sala. El anfitrión o un moderador puede volver a admitirte.',
      });
    }

    if (existingMember?.status === 'ACTIVE') {
      const [hydrated] = await hydrateRoomsList([room], userId);
      return res.json({ roomId: room.id, room: hydrated });
    }

    const wasPreviouslyMember = existingMember?.status === 'LEFT';
    if (room.visibility !== 'PUBLIC' && !isCreator && !wasPreviouslyMember) {
      return res.status(403).json({ error: 'Esta sala es privada y requiere un código de invitación.' });
    }
    if (room.status === 'PAUSED' && !isCreator) {
      return res.status(403).json({ error: 'Esta sala está pausada temporalmente.' });
    }
    if (room.lockNewJoins && !isCreator) {
      return res.status(403).json({ error: 'El anfitrión ha bloqueado nuevas entradas.' });
    }

    const activeRows = await db
      .select({ id: studyRoomMembers.id })
      .from(studyRoomMembers)
      .where(and(eq(studyRoomMembers.roomId, roomId), eq(studyRoomMembers.status, 'ACTIVE')));
    if (activeRows.length >= room.maxParticipants && !isCreator) {
      return res.status(409).json({ error: 'La sala está completa en este momento.' });
    }

    if (existingMember) {
      await db
        .update(studyRoomMembers)
        .set({
          status: 'ACTIVE',
          role: isCreator ? 'OWNER' : existingMember.role,
          bannedReason: '',
          kickedBy: null,
          canEditWhiteboard: isCreator || room.whiteboardEditMode === 'ALL',
          joinedAt: new Date(),
          lastSeenAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(studyRoomMembers.id, existingMember.id));
    } else {
      await db.insert(studyRoomMembers).values({
        roomId,
        userId,
        role: isCreator ? 'OWNER' : 'MEMBER',
        status: 'ACTIVE',
        canEditWhiteboard: isCreator || room.whiteboardEditMode === 'ALL',
      });
    }

    await createRoomSystemMessage(roomId, `${req.profile!.displayName} se unió a la sala.`);
    broadcastToRoom(roomId, { type: 'room:members:updated', payload: { roomId } });

    const [hydrated] = await hydrateRoomsList([room], userId);
    res.json({ roomId: room.id, room: hydrated });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/join error:', error);
    res.status(500).json({ error: 'No se pudo entrar en la sala.' });
  }
});

// 5. Leave Room
router.post('/:id/leave', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    await db
      .update(studyRoomMembers)
      .set({ status: 'LEFT', updatedAt: new Date() })
      .where(eq(studyRoomMembers.id, access.member.id));

    forceRemoveUserFromRoomRealtime(roomId, userId, 'Has salido de la sala.');
    await createRoomSystemMessage(roomId, `${req.profile!.displayName} salió de la sala.`);
    broadcastToRoom(roomId, { type: 'room:members:updated', payload: { roomId } });

    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/leave error:', error);
    res.status(500).json({ error: 'No se pudo salir de la sala.' });
  }
});

// 6. Heartbeat (Updates lastSeenAt for accurate presence fallback)
router.post('/:id/heartbeat', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    await db
      .update(studyRoomMembers)
      .set({ lastSeenAt: new Date(), updatedAt: new Date() })
      .where(eq(studyRoomMembers.id, access.member.id));

    res.json({
      ok: true,
      onlineUserIds: getRoomOnlineUserIds(roomId),
      voicePeers: getRoomVoicePeersList(roomId),
    });
  } catch {
    res.status(500).json({ error: 'Error de latido de presencia.' });
  }
});

// 7. Full Room Hydration State
router.get('/:id', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const { room, member } = access;
    const onlineSet = new Set(getRoomOnlineUserIds(roomId));
    const nowMs = Date.now();

    const [
      hydratedList,
      membersRows,
      wbRows,
      snapshotRows,
      msgRows,
      aiMsgs,
      matRows,
      challengeRows,
      attemptRows,
      taskRows,
      timerRows,
      inviteRows,
      friendRows,
    ] = await Promise.all([
      hydrateRoomsList([room], userId),
      db
        .select({
          memberId: studyRoomMembers.id,
          userId: studyRoomMembers.userId,
          role: studyRoomMembers.role,
          status: studyRoomMembers.status,
          canEditWhiteboard: studyRoomMembers.canEditWhiteboard,
          voiceMutedByMod: studyRoomMembers.voiceMutedByMod,
          bannedReason: studyRoomMembers.bannedReason,
          joinedAt: studyRoomMembers.joinedAt,
          lastSeenAt: studyRoomMembers.lastSeenAt,
          displayName: profiles.displayName,
          username: profiles.username,
          avatarUrl: profiles.avatarUrl,
          level: profiles.level,
        })
        .from(studyRoomMembers)
        .innerJoin(profiles, eq(studyRoomMembers.userId, profiles.id))
        .where(eq(studyRoomMembers.roomId, roomId)),
      db.select().from(studyRoomWhiteboardStates).where(eq(studyRoomWhiteboardStates.roomId, roomId)).limit(1),
      db
        .select({
          id: studyRoomWhiteboardSnapshots.id,
          roomId: studyRoomWhiteboardSnapshots.roomId,
          version: studyRoomWhiteboardSnapshots.version,
          label: studyRoomWhiteboardSnapshots.label,
          createdBy: studyRoomWhiteboardSnapshots.createdBy,
          createdAt: studyRoomWhiteboardSnapshots.createdAt,
          creatorName: profiles.displayName,
        })
        .from(studyRoomWhiteboardSnapshots)
        .leftJoin(profiles, eq(studyRoomWhiteboardSnapshots.createdBy, profiles.id))
        .where(eq(studyRoomWhiteboardSnapshots.roomId, roomId))
        .orderBy(desc(studyRoomWhiteboardSnapshots.createdAt))
        .limit(20),
      db
        .select({
          msg: studyRoomMessages,
          senderName: profiles.displayName,
          senderUsername: profiles.username,
          senderAvatar: profiles.avatarUrl,
        })
        .from(studyRoomMessages)
        .leftJoin(profiles, eq(studyRoomMessages.senderId, profiles.id))
        .where(and(eq(studyRoomMessages.roomId, roomId), eq(studyRoomMessages.isDeleted, false)))
        .orderBy(desc(studyRoomMessages.createdAt))
        .limit(45),
      listRoomAIMessages(roomId, 60),
      db
        .select({
          mat: studyRoomMaterials,
          uploaderName: profiles.displayName,
        })
        .from(studyRoomMaterials)
        .innerJoin(profiles, eq(studyRoomMaterials.uploadedBy, profiles.id))
        .where(eq(studyRoomMaterials.roomId, roomId))
        .orderBy(desc(studyRoomMaterials.createdAt))
        .limit(40),
      db
        .select({
          chal: studyRoomChallenges,
          creatorName: profiles.displayName,
        })
        .from(studyRoomChallenges)
        .innerJoin(profiles, eq(studyRoomChallenges.createdBy, profiles.id))
        .where(eq(studyRoomChallenges.roomId, roomId))
        .orderBy(desc(studyRoomChallenges.createdAt))
        .limit(25),
      db
        .select()
        .from(studyRoomChallengeAttempts)
        .where(eq(studyRoomChallengeAttempts.roomId, roomId)),
      db
        .select({
          task: studyRoomTasks,
          creatorName: profiles.displayName,
        })
        .from(studyRoomTasks)
        .innerJoin(profiles, eq(studyRoomTasks.createdBy, profiles.id))
        .where(eq(studyRoomTasks.roomId, roomId))
        .orderBy(desc(studyRoomTasks.createdAt))
        .limit(50),
      db
        .select()
        .from(studyRoomSessions)
        .where(eq(studyRoomSessions.roomId, roomId))
        .orderBy(desc(studyRoomSessions.updatedAt))
        .limit(1),
      isHostOrMod(member.role)
        ? db
            .select()
            .from(studyRoomInvitations)
            .where(and(eq(studyRoomInvitations.roomId, roomId), eq(studyRoomInvitations.isRevoked, false)))
            .orderBy(desc(studyRoomInvitations.createdAt))
            .limit(15)
        : Promise.resolve([]),
      db
        .select({
          requesterId: friendships.requesterId,
          addresseeId: friendships.addresseeId,
        })
        .from(friendships)
        .where(
          and(
            eq(friendships.status, 'ACCEPTED'),
            or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId))
          )
        ),
    ]);

    const nameMap = new Map(membersRows.map((m) => [m.userId, m.displayName]));

    const members = membersRows.map((m) => {
      const seenRecently = nowMs - new Date(m.lastSeenAt).getTime() < 45_000;
      const isOnline = m.status === 'ACTIVE' && (onlineSet.has(m.userId) || m.userId === userId || seenRecently);
      return {
        ...m,
        joinedAt: m.joinedAt.toISOString(),
        lastSeenAt: m.lastSeenAt.toISOString(),
        presence: isOnline ? ('ONLINE' as const) : ('OFFLINE' as const),
      };
    });

    const messages = msgRows
      .slice()
      .reverse()
      .map(({ msg, senderName, senderUsername, senderAvatar }) => ({
        ...msg,
        createdAt: msg.createdAt.toISOString(),
        senderName: msg.senderType === 'SYSTEM' ? 'Sala' : senderName || 'Estudiante',
        senderUsername: senderUsername || null,
        senderAvatar: senderAvatar || null,
      }));

    const materials = matRows.map(({ mat, uploaderName }) => ({
      id: mat.id,
      roomId: mat.roomId,
      uploadedBy: mat.uploadedBy,
      uploaderName,
      sourceType: mat.sourceType,
      linkedNoteId: mat.linkedNoteId,
      title: mat.title,
      fileName: mat.fileName,
      mimeType: mat.mimeType,
      sizeBytes: mat.sizeBytes,
      allowDownload: mat.allowDownload,
      extractedText: mat.extractedText,
      processingStatus: mat.processingStatus,
      fileUrl:
        mat.uploadedFileId || mat.storagePath
          ? `/api/study-rooms/${roomId}/materials/${mat.id}/download`
          : null,
      createdAt: mat.createdAt.toISOString(),
    }));

    const challenges = challengeRows.map(({ chal, creatorName }) => {
      const chalAttempts = attemptRows.filter((a) => a.challengeId === chal.id);
      const myAtt = chalAttempts.find((a) => a.userId === userId) || null;
      const teamScoresMap = new Map<string, { sum: number; count: number }>();
      if (chal.mode === 'TEAM') {
        for (const a of chalAttempts) {
          const tn = a.teamName || 'Equipo';
          const cur = teamScoresMap.get(tn) || { sum: 0, count: 0 };
          cur.sum += Number(a.scorePercent || 0);
          cur.count += 1;
          teamScoresMap.set(tn, cur);
        }
      }
      // Hide expected answers until submitted
      const safeQuestions = (chal.questionsJson as unknown as RoomChallengeQuestion[]).map((q) => {
        if (myAtt || isHostOrMod(member.role)) return q;
        return {
          index: q.index,
          type: q.type,
          prompt: q.prompt,
          options: q.options,
          concept: q.concept,
        };
      });

      return {
        ...chal,
        creatorName,
        questionsJson: safeQuestions,
        createdAt: chal.createdAt.toISOString(),
        myAttempt: myAtt
          ? {
              id: myAtt.id,
              teamName: myAtt.teamName,
              answersJson: myAtt.answersJson,
              scorePercent: myAtt.scorePercent,
              aiFeedbackJson: myAtt.aiFeedbackJson,
              aiSummary: myAtt.aiSummary,
              submittedAt: myAtt.submittedAt.toISOString(),
            }
          : null,
        participantsCompletedCount: chalAttempts.length,
        teamScores:
          chal.mode === 'TEAM'
            ? Array.from(teamScoresMap.entries()).map(([teamName, stat]) => ({
                teamName,
                averagePercent: Math.round(stat.sum / Math.max(1, stat.count)),
                submissions: stat.count,
              }))
            : undefined,
      };
    });

    const formattedTasks = taskRows.map(({ task, creatorName }) => ({
      ...task,
      creatorName,
      assigneeName: task.assignedTo ? nameMap.get(task.assignedTo) || 'Miembro' : null,
      dueAt: task.dueAt ? task.dueAt.toISOString() : null,
      completedAt: task.completedAt ? task.completedAt.toISOString() : null,
      createdAt: task.createdAt.toISOString(),
    }));

    const timerRow = timerRows[0] || null;
    const timer = timerRow
      ? {
          ...timerRow,
          ...computeLiveTimerFields(timerRow),
          startedAt: timerRow.startedAt ? timerRow.startedAt.toISOString() : null,
          lastResumedAt: timerRow.lastResumedAt ? timerRow.lastResumedAt.toISOString() : null,
          pausedAt: timerRow.pausedAt ? timerRow.pausedAt.toISOString() : null,
          endedAt: timerRow.endedAt ? timerRow.endedAt.toISOString() : null,
        }
      : null;

    // Fetch public friend profiles for inviting
    const friendIds = Array.from(
      new Set(friendRows.map((f) => (f.requesterId === userId ? f.addresseeId : f.requesterId)))
    );
    const friendsList =
      friendIds.length > 0
        ? await db
            .select({
              id: profiles.id,
              displayName: profiles.displayName,
              username: profiles.username,
              avatarUrl: profiles.avatarUrl,
            })
            .from(profiles)
            .where(and(inArray(profiles.id, friendIds), eq(profiles.status, 'ACTIVE')))
        : [];

    const wb = wbRows[0] || {
      roomId,
      version: 1,
      elementsJson: [],
      aiBlocksJson: null,
      viewportJson: { x: 0, y: 0, zoom: 1 },
      updatedBy: null,
      updatedAt: new Date(),
    };

    res.json({
      room: hydratedList[0],
      members,
      whiteboard: {
        ...wb,
        updatedAt: wb.updatedAt instanceof Date ? wb.updatedAt.toISOString() : String(wb.updatedAt),
      },
      snapshots: snapshotRows.map((s) => ({
        ...s,
        creatorName: s.creatorName || 'Participante',
        createdAt: s.createdAt.toISOString(),
      })),
      messages,
      aiMessages: aiMsgs,
      materials,
      challenges,
      tasks: formattedTasks,
      timer,
      invitations: inviteRows.map((i) => ({
        ...i,
        createdAt: i.createdAt.toISOString(),
        expiresAt: i.expiresAt ? i.expiresAt.toISOString() : null,
      })),
      friends: friendsList,
      voicePeers: getRoomVoicePeersList(roomId),
    });
  } catch (error) {
    console.error('GET /api/study-rooms/:id error:', error);
    res.status(500).json({ error: 'No se pudo cargar el espacio de la sala.' });
  }
});

// 8. Update Room Settings
router.patch('/:id/settings', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (!isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Solo el anfitrión o moderadores pueden editar los ajustes.' });
    }

    const patch: Partial<typeof studyRooms.$inferInsert> = { updatedAt: new Date() };
    if (typeof req.body.name === 'string' && req.body.name.trim().length >= 3) {
      patch.name = req.body.name.trim().slice(0, 90);
    }
    if (typeof req.body.description === 'string') {
      patch.description = req.body.description.trim().slice(0, 500);
    }
    if (typeof req.body.topic === 'string') {
      patch.topic = req.body.topic.trim().slice(0, 120);
    }
    if (typeof req.body.subjectLabel === 'string' && req.body.subjectLabel.trim()) {
      patch.subjectLabel = req.body.subjectLabel.trim().slice(0, 60);
    }
    if (typeof req.body.visibility === 'string' && ['PUBLIC', 'PRIVATE'].includes(req.body.visibility.toUpperCase())) {
      patch.visibility = req.body.visibility.toUpperCase();
    }
    if (typeof req.body.status === 'string' && ['ACTIVE', 'PAUSED'].includes(req.body.status.toUpperCase())) {
      patch.status = req.body.status.toUpperCase();
    }
    if (typeof req.body.lockNewJoins === 'boolean') patch.lockNewJoins = req.body.lockNewJoins;
    if (req.body.maxParticipants !== undefined) {
      patch.maxParticipants = Math.min(50, Math.max(2, Number(req.body.maxParticipants || 12)));
    }
    if (typeof req.body.allowVoice === 'boolean') patch.allowVoice = req.body.allowVoice;
    if (typeof req.body.allowChallenges === 'boolean') patch.allowChallenges = req.body.allowChallenges;
    if (typeof req.body.allowParticipantMaterials === 'boolean') {
      patch.allowParticipantMaterials = req.body.allowParticipantMaterials;
    }
    if (typeof req.body.allowParticipantTasks === 'boolean') {
      patch.allowParticipantTasks = req.body.allowParticipantTasks;
    }
    if (
      typeof req.body.whiteboardEditMode === 'string' &&
      ['ALL', 'SELECTED', 'HOSTS_ONLY'].includes(req.body.whiteboardEditMode.toUpperCase())
    ) {
      patch.whiteboardEditMode = req.body.whiteboardEditMode.toUpperCase();
    }

    const [updated] = await db
      .update(studyRooms)
      .set(patch)
      .where(eq(studyRooms.id, roomId))
      .returning();

    const [hydrated] = await hydrateRoomsList([updated], userId);
    broadcastToRoom(roomId, {
      type: 'room:settings:updated',
      payload: { roomId, room: hydrated },
    });
    res.json({ room: hydrated });
  } catch (error) {
    console.error('PATCH /api/study-rooms/:id/settings error:', error);
    res.status(500).json({ error: 'No se pudieron guardar los ajustes de la sala.' });
  }
});

// 9. Invitations & Friend Invites
router.post('/:id/invitations', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (!isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Solo anfitrión o moderadores pueden crear invitaciones.' });
    }

    const maxUses = req.body.maxUses ? Math.min(200, Math.max(1, Number(req.body.maxUses))) : null;
    const expiresHours = req.body.expiresHours ? Math.min(720, Math.max(1, Number(req.body.expiresHours))) : null;
    const expiresAt = expiresHours ? new Date(Date.now() + expiresHours * 3600_000) : null;

    const [created] = await db
      .insert(studyRoomInvitations)
      .values({
        roomId,
        createdBy: userId,
        inviteCode: generateSecureCode('SR', 6),
        token: generateSecureToken(18),
        maxUses,
        expiresAt,
      })
      .returning();

    res.status(201).json({
      invitation: {
        ...created,
        createdAt: created.createdAt.toISOString(),
        expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
      },
    });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/invitations error:', error);
    res.status(500).json({ error: 'No se pudo generar la invitación.' });
  }
});

router.patch('/:id/invitations/:invId/revoke', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (!isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Sin permisos para revocar invitaciones.' });
    }

    const [revoked] = await db
      .update(studyRoomInvitations)
      .set({ isRevoked: true })
      .where(and(eq(studyRoomInvitations.id, req.params.invId), eq(studyRoomInvitations.roomId, roomId)))
      .returning();

    if (!revoked) return res.status(404).json({ error: 'Invitación no encontrada.' });
    res.json({ invitation: revoked });
  } catch {
    res.status(500).json({ error: 'No se pudo revocar la invitación.' });
  }
});

router.post('/:id/invite-friend', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const friendId = String(req.body.friendId || '').trim();
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (access.room.visibility === 'PRIVATE' && !isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'En salas privadas solo anfitrión o moderadores invitan directamente.' });
    }
    if (!friendId || friendId === userId) {
      return res.status(400).json({ error: 'Selecciona un amigo válido.' });
    }

    const blockedSet = await getBlockedUserIdsSet(userId);
    if (blockedSet.has(friendId)) {
      return res.status(403).json({ error: 'No es posible invitar a este usuario.' });
    }

    const [friendProfile] = await db
      .select({ id: profiles.id, status: profiles.status, under14AccessLocked: profiles.under14AccessLocked })
      .from(profiles)
      .where(eq(profiles.id, friendId))
      .limit(1);
    if (!friendProfile || friendProfile.status !== 'ACTIVE' || friendProfile.under14AccessLocked) {
      return res.status(403).json({ error: 'Este usuario no puede recibir invitaciones en este momento.' });
    }

    // If host or moderator re-invites a kicked/banned friend, automatically allow re-entry
    if (isHostOrMod(access.member.role)) {
      await db
        .update(studyRoomMembers)
        .set({ status: 'LEFT', bannedReason: '', kickedBy: null, updatedAt: new Date() })
        .where(
          and(
            eq(studyRoomMembers.roomId, roomId),
            eq(studyRoomMembers.userId, friendId),
            inArray(studyRoomMembers.status, ['KICKED', 'BANNED'])
          )
        );
    }

    const [inv] = await db
      .insert(studyRoomInvitations)
      .values({
        roomId,
        createdBy: userId,
        invitedUserId: friendId,
        inviteCode: generateSecureCode('SR', 6),
        token: generateSecureToken(18),
        maxUses: 1,
        expiresAt: new Date(Date.now() + 7 * 86400_000),
      })
      .returning();

    await db.insert(notifications).values({
      userId: friendId,
      type: 'STUDY_ROOM_INVITE',
      title: `Invitación a Sala: ${access.room.name}`,
      body: `${req.profile!.displayName} te invitó a estudiar juntos en "${access.room.name}" (${access.room.subjectLabel}). Código: ${inv.inviteCode}`,
      linkPath: `/study-rooms?code=${inv.inviteCode}`,
    });

    broadcastToUser(friendId, {
      type: 'notification:new',
      payload: { type: 'STUDY_ROOM_INVITE', roomId, inviteCode: inv.inviteCode },
    });
    broadcastToUser(friendId, {
      type: 'study_rooms:updated',
      payload: { roomId, action: 'invite' },
    });

    res.status(201).json({ ok: true, invitation: inv });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/invite-friend error:', error);
    res.status(500).json({ error: 'No se pudo enviar la invitación.' });
  }
});

// 10. Members Moderation (Role, Whiteboard Permission, Voice Mute, Kick, Ban, Unban)
router.patch('/:id/members/:targetUserId', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const targetUserId = req.params.targetUserId;
    const actorId = req.profile!.id;
    const access = await requireActiveMember(roomId, actorId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (!isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'No tienes permisos de moderación en esta sala.' });
    }

    const [target] = await db
      .select()
      .from(studyRoomMembers)
      .where(and(eq(studyRoomMembers.roomId, roomId), eq(studyRoomMembers.userId, targetUserId)))
      .limit(1);
    if (!target) return res.status(404).json({ error: 'Miembro no encontrado en esta sala.' });
    if (target.role === 'OWNER' && target.userId !== actorId) {
      return res.status(403).json({ error: 'No se puede modificar al anfitrión creador de la sala.' });
    }

    const action = String(req.body.action || '').toLowerCase();
    const reason = String(req.body.reason || '').trim().slice(0, 240);

    if (action === 'set_role') {
      if (access.member.role !== 'OWNER') {
        return res.status(403).json({ error: 'Solo el anfitrión puede asignar moderadores.' });
      }
      const nextRole = String(req.body.role || 'MEMBER').toUpperCase();
      if (!['MODERATOR', 'MEMBER'].includes(nextRole)) {
        return res.status(400).json({ error: 'Rol inválido.' });
      }
      await db
        .update(studyRoomMembers)
        .set({ role: nextRole, updatedAt: new Date() })
        .where(eq(studyRoomMembers.id, target.id));
    } else if (action === 'toggle_whiteboard') {
      await db
        .update(studyRoomMembers)
        .set({ canEditWhiteboard: Boolean(req.body.canEditWhiteboard), updatedAt: new Date() })
        .where(eq(studyRoomMembers.id, target.id));
    } else if (action === 'mute_voice') {
      const muted = Boolean(req.body.muted);
      await db
        .update(studyRoomMembers)
        .set({ voiceMutedByMod: muted, updatedAt: new Date() })
        .where(eq(studyRoomMembers.id, target.id));
      forceMuteUserVoiceRealtime(roomId, targetUserId, muted);
    } else if (action === 'kick' || action === 'ban') {
      if (targetUserId === actorId) {
        return res.status(400).json({ error: 'Usa la opción Salir para abandonar la sala.' });
      }
      if (access.member.role === 'MODERATOR' && target.role === 'MODERATOR') {
        return res.status(403).json({ error: 'Un moderador no puede expulsar a otro moderador.' });
      }
      const nextStatus = action === 'ban' ? 'BANNED' : 'KICKED';
      await db
        .update(studyRoomMembers)
        .set({
          status: nextStatus,
          bannedReason: reason,
          kickedBy: actorId,
          updatedAt: new Date(),
        })
        .where(eq(studyRoomMembers.id, target.id));
      forceRemoveUserFromRoomRealtime(
        roomId,
        targetUserId,
        action === 'ban'
          ? 'Has sido vetado de esta sala por el anfitrión o moderación.'
          : 'Has sido expulsado de esta sala.'
      );
      await createRoomSystemMessage(
        roomId,
        action === 'ban'
          ? 'Un participante ha sido vetado de la sala.'
          : 'Un participante ha sido retirado de la sala.'
      );
      broadcastToUser(targetUserId, {
        type: 'study_rooms:updated',
        payload: { roomId, action },
      });
    } else if (action === 'unban') {
      await db
        .update(studyRoomMembers)
        .set({ status: 'LEFT', bannedReason: '', kickedBy: null, updatedAt: new Date() })
        .where(eq(studyRoomMembers.id, target.id));

      await db.insert(notifications).values({
        userId: targetUserId,
        type: 'STUDY_ROOM_READMIT',
        title: `Acceso restaurado en ${access.room.name}`,
        body: `El anfitrión o moderación te ha permitido volver a entrar en "${access.room.name}".`,
        linkPath: `/study-rooms/${roomId}`,
      });
      broadcastToUser(targetUserId, {
        type: 'study_rooms:updated',
        payload: { roomId, action: 'unban' },
      });
      broadcastToUser(targetUserId, {
        type: 'notification:new',
        payload: { type: 'STUDY_ROOM_READMIT', roomId },
      });
    } else if (action === 'readmit') {
      if (target.status !== 'ACTIVE') {
        const activeRows = await db
          .select({ id: studyRoomMembers.id })
          .from(studyRoomMembers)
          .where(and(eq(studyRoomMembers.roomId, roomId), eq(studyRoomMembers.status, 'ACTIVE')));
        if (activeRows.length >= access.room.maxParticipants) {
          return res.status(409).json({
            error: 'La sala está llena. Aumenta el aforo máximo en ajustes para readmitir directamente.',
          });
        }
      }

      const [targetProfile] = await db
        .select({ displayName: profiles.displayName })
        .from(profiles)
        .where(eq(profiles.id, targetUserId))
        .limit(1);

      await db
        .update(studyRoomMembers)
        .set({
          status: 'ACTIVE',
          bannedReason: '',
          kickedBy: null,
          canEditWhiteboard: access.room.whiteboardEditMode === 'ALL',
          joinedAt: new Date(),
          lastSeenAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(studyRoomMembers.id, target.id));

      await createRoomSystemMessage(
        roomId,
        `${targetProfile?.displayName || 'Un participante'} ha sido readmitido en la sala.`
      );

      await db.insert(notifications).values({
        userId: targetUserId,
        type: 'STUDY_ROOM_READMIT',
        title: `Readmitido en ${access.room.name}`,
        body: `Has sido readmitido en la sala "${access.room.name}". Ya puedes acceder de nuevo.`,
        linkPath: `/study-rooms/${roomId}`,
      });
      broadcastToUser(targetUserId, {
        type: 'study_rooms:updated',
        payload: { roomId, action: 'readmit' },
      });
      broadcastToUser(targetUserId, {
        type: 'notification:new',
        payload: { type: 'STUDY_ROOM_READMIT', roomId },
      });
    } else {
      return res.status(400).json({ error: 'Acción de miembro desconocida.' });
    }

    await db.insert(studyRoomEvents).values({
      roomId,
      actorId,
      targetUserId,
      eventType: `MEMBER_${action.toUpperCase()}`,
      metadata: { reason },
    });

    broadcastToRoom(roomId, { type: 'room:members:updated', payload: { roomId } });
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/study-rooms/:id/members/:userId error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el miembro.' });
  }
});

// 11. Group Chat (Paginated messages, send, react, pin, soft delete)
router.get('/:id/messages', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const access = await requireActiveMember(roomId, req.profile!.id);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const beforeStr = typeof req.query.before === 'string' ? req.query.before : '';
    const beforeDate = beforeStr ? new Date(beforeStr) : null;
    const hasCursor = Boolean(beforeDate && !Number.isNaN(beforeDate.getTime()));

    const rows = await db
      .select({
        msg: studyRoomMessages,
        senderName: profiles.displayName,
        senderUsername: profiles.username,
        senderAvatar: profiles.avatarUrl,
      })
      .from(studyRoomMessages)
      .leftJoin(profiles, eq(studyRoomMessages.senderId, profiles.id))
      .where(
        hasCursor
          ? and(
              eq(studyRoomMessages.roomId, roomId),
              eq(studyRoomMessages.isDeleted, false),
              lt(studyRoomMessages.createdAt, beforeDate!)
            )
          : and(eq(studyRoomMessages.roomId, roomId), eq(studyRoomMessages.isDeleted, false))
      )
      .orderBy(desc(studyRoomMessages.createdAt))
      .limit(35);

    res.json({
      messages: rows
        .slice()
        .reverse()
        .map(({ msg, senderName, senderUsername, senderAvatar }) => ({
          ...msg,
          createdAt: msg.createdAt.toISOString(),
          senderName: msg.senderType === 'SYSTEM' ? 'Sala' : senderName || 'Estudiante',
          senderUsername: senderUsername || null,
          senderAvatar: senderAvatar || null,
        })),
      hasMore: rows.length === 35,
    });
  } catch {
    res.status(500).json({ error: 'No se pudieron cargar los mensajes.' });
  }
});

router.post('/:id/messages', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    if (!checkRateLimit(chatRateWindow, `${roomId}:${userId}`, 14, 15_000)) {
      return res.status(429).json({ error: 'Estás enviando mensajes demasiado rápido.' });
    }

    const content = String(req.body.content || '').trim().slice(0, 2000);
    const attachmentUrlRaw = typeof req.body.attachmentUrl === 'string' ? req.body.attachmentUrl.trim() : '';
    const attachmentUrl =
      attachmentUrlRaw.startsWith('https://') ||
      attachmentUrlRaw.startsWith('http://') ||
      attachmentUrlRaw.startsWith('/api/')
        ? attachmentUrlRaw
        : null;
    const attachmentName = typeof req.body.attachmentName === 'string'
      ? req.body.attachmentName.trim().slice(0, 120)
      : null;
    const messageType = attachmentUrl
      ? attachmentUrl.startsWith('/api/')
        ? 'FILE'
        : 'LINK'
      : 'CHAT';

    if (!content && !attachmentUrl) {
      return res.status(400).json({ error: 'El mensaje no puede estar vacío.' });
    }

    const [created] = await db
      .insert(studyRoomMessages)
      .values({
        roomId,
        senderId: userId,
        senderType: 'USER',
        messageType,
        content: content || attachmentName || 'Enlace compartido',
        replyToId: typeof req.body.replyToId === 'string' ? req.body.replyToId : null,
        materialId: typeof req.body.materialId === 'string' ? req.body.materialId : null,
        attachmentUrl,
        attachmentName,
      })
      .returning();

    await db
      .update(studyRooms)
      .set({ lastActivityAt: new Date(), updatedAt: new Date() })
      .where(eq(studyRooms.id, roomId));

    const formatted = {
      ...created,
      createdAt: created.createdAt.toISOString(),
      senderName: req.profile!.displayName,
      senderUsername: req.profile!.username,
      senderAvatar: req.profile!.avatarUrl,
    };

    broadcastToRoom(roomId, { type: 'room:chat:new', payload: { roomId, message: formatted } });
    res.status(201).json({ message: formatted });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/messages error:', error);
    res.status(500).json({ error: 'No se pudo enviar el mensaje.' });
  }
});

router.post('/:id/messages/:msgId/react', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const emoji = String(req.body.emoji || '').trim().slice(0, 8);
    if (!emoji) return res.status(400).json({ error: 'Reacción requerida.' });

    const [msg] = await db
      .select()
      .from(studyRoomMessages)
      .where(and(eq(studyRoomMessages.id, req.params.msgId), eq(studyRoomMessages.roomId, roomId)))
      .limit(1);
    if (!msg || msg.isDeleted) return res.status(404).json({ error: 'Mensaje no encontrado.' });

    const nextReactions = { ...(msg.reactionsJson || {}) } as Record<string, string[]>;
    const current = Array.isArray(nextReactions[emoji]) ? nextReactions[emoji] : [];
    if (current.includes(userId)) {
      nextReactions[emoji] = current.filter((u) => u !== userId);
      if (nextReactions[emoji].length === 0) delete nextReactions[emoji];
    } else {
      nextReactions[emoji] = [...current, userId];
    }

    await db
      .update(studyRoomMessages)
      .set({ reactionsJson: nextReactions, updatedAt: new Date() })
      .where(eq(studyRoomMessages.id, msg.id));

    broadcastToRoom(roomId, {
      type: 'room:chat:updated',
      payload: { roomId, messageId: msg.id, reactionsJson: nextReactions, isPinned: msg.isPinned },
    });

    res.json({ reactionsJson: nextReactions });
  } catch {
    res.status(500).json({ error: 'No se pudo actualizar la reacción.' });
  }
});

router.patch('/:id/messages/:msgId/pin', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const access = await requireActiveMember(roomId, req.profile!.id);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (!isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Solo anfitrión o moderadores pueden fijar mensajes.' });
    }

    const [msg] = await db
      .select()
      .from(studyRoomMessages)
      .where(and(eq(studyRoomMessages.id, req.params.msgId), eq(studyRoomMessages.roomId, roomId)))
      .limit(1);
    if (!msg || msg.isDeleted) return res.status(404).json({ error: 'Mensaje no encontrado.' });

    const nextPinned = !msg.isPinned;
    await db
      .update(studyRoomMessages)
      .set({ isPinned: nextPinned, updatedAt: new Date() })
      .where(eq(studyRoomMessages.id, msg.id));

    broadcastToRoom(roomId, {
      type: 'room:chat:updated',
      payload: { roomId, messageId: msg.id, reactionsJson: msg.reactionsJson, isPinned: nextPinned },
    });
    res.json({ isPinned: nextPinned });
  } catch {
    res.status(500).json({ error: 'No se pudo fijar el mensaje.' });
  }
});

router.delete('/:id/messages/:msgId', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [msg] = await db
      .select()
      .from(studyRoomMessages)
      .where(and(eq(studyRoomMessages.id, req.params.msgId), eq(studyRoomMessages.roomId, roomId)))
      .limit(1);
    if (!msg) return res.status(404).json({ error: 'Mensaje no encontrado.' });
    if (msg.senderId !== userId && !isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'No puedes eliminar mensajes de otros participantes.' });
    }

    await db
      .update(studyRoomMessages)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(eq(studyRoomMessages.id, msg.id));

    broadcastToRoom(roomId, {
      type: 'room:chat:deleted',
      payload: { roomId, messageId: msg.id },
    });
    res.json({ deletedId: msg.id });
  } catch {
    res.status(500).json({ error: 'No se pudo eliminar el mensaje.' });
  }
});

// 12. Shared Room MyStudent AI (Isolated context, SSE + Broadcast)
router.get('/:id/ai/messages', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const access = await requireActiveMember(roomId, req.profile!.id);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const messages = await listRoomAIMessages(roomId, 60);
    res.json({ messages });
  } catch (error) {
    console.error('GET /api/study-rooms/:id/ai/messages error:', error);
    res.status(500).json({ error: 'No se pudo cargar el chat de IA de la sala.' });
  }
});

router.post('/:id/ai/stream', async (req: AuthRequest, res) => {
  const roomId = req.params.id;
  const userId = req.profile!.id;
  const access = await requireActiveMember(roomId, userId);
  if (!access.ok) return res.status(access.status).json({ error: access.error });

  const rawPrompt = String(req.body?.message ?? req.body?.prompt ?? '');
  if (!rawPrompt.trim()) {
    return res.status(400).json({ error: 'Escribe una consulta para MyStudent AI antes de enviarla.' });
  }

  const rawMode = req.body?.mode ?? req.body?.intent;
  const rawMatIds = Array.isArray(req.body?.materialIds)
    ? req.body.materialIds
    : Array.isArray(req.body?.selectedMaterialIds)
    ? req.body.selectedMaterialIds
    : [];
  const idempotencyKey =
    typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()
      ? req.body.idempotencyKey.trim().slice(0, 100)
      : undefined;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendSse = (event: string, data: unknown) => {
    if (!res.writableEnded) {
      const payload =
        data && typeof data === 'object' && !Array.isArray(data)
          ? { type: event, ...(data as Record<string, unknown>) }
          : { type: event, data };
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    }
  };

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const result = await streamRoomAIChat({
      roomId,
      requesterUserId: userId,
      requesterDisplayName: req.profile!.displayName,
      message: rawPrompt,
      mode: rawMode ? String(rawMode) : undefined,
      materialIds: rawMatIds.map(String),
      idempotencyKey,
      signal: controller.signal,
      onStatus: (statusUpdate) => sendSse('status', statusUpdate),
      onMeta: (meta) => sendSse('meta', meta),
      onDelta: (delta) => sendSse('delta', { delta }),
      onWhiteboardLesson: (lesson, wbVersion) =>
        sendSse('whiteboard', { whiteboard: lesson, lesson, wbVersion }),
      onStructuredPayload: (payload) => sendSse('structured', payload),
    });

    await db
      .update(studyRooms)
      .set({ lastActivityAt: new Date(), updatedAt: new Date() })
      .where(eq(studyRooms.id, roomId));

    sendSse('done', result);
    res.end();
  } catch (error) {
    const errObj = error as Error & { code?: string; cycleRenewsAt?: string };
    sendSse('error', {
      error: errObj.message || 'No se pudo completar la respuesta de MyStudent AI en la sala.',
      code: errObj.code || 'AI_ROOM_ERROR',
      ...(errObj.cycleRenewsAt ? { cycleRenewsAt: errObj.cycleRenewsAt } : {}),
    });
    res.end();
  }
});

// 13. Collaborative Whiteboard (Optimistic Concurrency + Atomic Element-Level LWW Merge + Snapshots)
function mergeWhiteboardElements(
  existing: Array<Record<string, unknown>>,
  upserts: Array<Record<string, unknown>>,
  deleteIds: string[]
): Array<Record<string, unknown>> {
  const deleteSet = new Set(deleteIds.filter((id) => typeof id === 'string' && id.length > 0));
  const mergedMap = new Map<string, Record<string, unknown>>();
  const order: string[] = [];

  for (const el of existing) {
    const id = typeof el?.id === 'string' ? el.id : '';
    if (!id || deleteSet.has(id)) continue;
    mergedMap.set(id, el);
    order.push(id);
  }

  for (const up of upserts) {
    const id = typeof up?.id === 'string' ? up.id : '';
    if (!id) continue;
    const prev = mergedMap.get(id);
    if (!prev) {
      mergedMap.set(id, up);
      order.push(id);
    } else {
      const prevTs = Date.parse(String(prev.updatedAt || '')) || 0;
      const upTs = Date.parse(String(up.updatedAt || '')) || Date.now();
      if (upTs >= prevTs) {
        mergedMap.set(id, up);
      }
    }
  }

  return order
    .map((id) => mergedMap.get(id))
    .filter((item): item is Record<string, unknown> => Boolean(item))
    .slice(-400);
}

router.get('/:id/whiteboard', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const access = await requireActiveMember(roomId, req.profile!.id);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [wb] = await db
      .select()
      .from(studyRoomWhiteboardStates)
      .where(eq(studyRoomWhiteboardStates.roomId, roomId))
      .limit(1);

    res.json({
      whiteboard: wb
        ? {
            ...wb,
            updatedAt: wb.updatedAt instanceof Date ? wb.updatedAt.toISOString() : String(wb.updatedAt),
          }
        : null,
    });
  } catch {
    res.status(500).json({ error: 'No se pudo cargar la pizarra.' });
  }
});

router.put('/:id/whiteboard', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    if (!canMemberEditWhiteboard(access.room, access.member)) {
      return res.status(403).json({
        error: 'El anfitrión ha restringido la edición de la pizarra en este momento.',
      });
    }

    const baseVersion = req.body.baseVersion !== undefined ? Number(req.body.baseVersion) : undefined;
    const hasDelta = Array.isArray(req.body.upsertElements) || Array.isArray(req.body.deleteIds);
    const upsertElements = Array.isArray(req.body.upsertElements)
      ? (req.body.upsertElements as Array<Record<string, unknown>>).slice(0, 100)
      : [];
    const deleteIds = Array.isArray(req.body.deleteIds)
      ? (req.body.deleteIds as unknown[]).map(String).slice(0, 100)
      : [];
    const fullElementsJson = Array.isArray(req.body.elementsJson)
      ? req.body.elementsJson.slice(0, 400)
      : undefined;
    const aiBlocksJson = req.body.aiBlocksJson !== undefined ? req.body.aiBlocksJson : undefined;
    const viewportJson =
      req.body.viewportJson && typeof req.body.viewportJson === 'object'
        ? req.body.viewportJson
        : undefined;

    let updatedRow: typeof studyRoomWhiteboardStates.$inferSelect | null = null;

    if (hasDelta) {
      // Atomic CAS loop merging deltas by element ID so simultaneous strokes never 409 or overwrite peers
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const [current] = await db
          .select()
          .from(studyRoomWhiteboardStates)
          .where(eq(studyRoomWhiteboardStates.roomId, roomId))
          .limit(1);

        if (!current) {
          return res.status(404).json({ error: 'Estado de pizarra no inicializado.' });
        }

        const existingElements = Array.isArray(current.elementsJson)
          ? (current.elementsJson as Array<Record<string, unknown>>)
          : [];
        const mergedElements = mergeWhiteboardElements(existingElements, upsertElements, deleteIds);
        const nextVersion = current.version + 1;

        const updatedRows = await db
          .update(studyRoomWhiteboardStates)
          .set({
            elementsJson: mergedElements,
            ...(aiBlocksJson !== undefined ? { aiBlocksJson } : {}),
            ...(viewportJson !== undefined ? { viewportJson } : {}),
            version: nextVersion,
            updatedBy: userId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(studyRoomWhiteboardStates.roomId, roomId),
              eq(studyRoomWhiteboardStates.version, current.version)
            )
          )
          .returning();

        if (updatedRows.length > 0) {
          updatedRow = updatedRows[0];
          break;
        }
      }

      if (!updatedRow) {
        const [latest] = await db
          .select()
          .from(studyRoomWhiteboardStates)
          .where(eq(studyRoomWhiteboardStates.roomId, roomId))
          .limit(1);
        return res.status(409).json({
          conflict: true,
          error: 'Conflicto de edición simultánea detectado. Sincronizando...',
          currentState: latest
            ? { ...latest, updatedAt: latest.updatedAt.toISOString() }
            : null,
        });
      }
    } else {
      const [current] = await db
        .select()
        .from(studyRoomWhiteboardStates)
        .where(eq(studyRoomWhiteboardStates.roomId, roomId))
        .limit(1);

      if (!current) {
        return res.status(404).json({ error: 'Estado de pizarra no inicializado.' });
      }

      if (baseVersion !== undefined && Number.isFinite(baseVersion) && baseVersion !== current.version) {
        return res.status(409).json({
          conflict: true,
          error: 'Otro participante acaba de actualizar la pizarra. Sincronizando cambios...',
          currentState: {
            ...current,
            updatedAt: current.updatedAt.toISOString(),
          },
        });
      }

      const nextVersion = current.version + 1;
      const updatedRows = await db
        .update(studyRoomWhiteboardStates)
        .set({
          ...(fullElementsJson !== undefined ? { elementsJson: fullElementsJson } : {}),
          ...(aiBlocksJson !== undefined ? { aiBlocksJson } : {}),
          ...(viewportJson !== undefined ? { viewportJson } : {}),
          version: nextVersion,
          updatedBy: userId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(studyRoomWhiteboardStates.roomId, roomId),
            eq(studyRoomWhiteboardStates.version, current.version)
          )
        )
        .returning();

      if (updatedRows.length === 0) {
        const [latest] = await db
          .select()
          .from(studyRoomWhiteboardStates)
          .where(eq(studyRoomWhiteboardStates.roomId, roomId))
          .limit(1);
        return res.status(409).json({
          conflict: true,
          error: 'Conflicto de edición simultánea detectado. Sincronizando...',
          currentState: latest
            ? { ...latest, updatedAt: latest.updatedAt.toISOString() }
            : null,
        });
      }

      updatedRow = updatedRows[0];
    }

    await db
      .update(studyRooms)
      .set({ lastActivityAt: new Date(), updatedAt: new Date() })
      .where(eq(studyRooms.id, roomId));

    const formattedState = {
      ...updatedRow,
      updatedAt: updatedRow.updatedAt.toISOString(),
    };

    broadcastToRoom(roomId, {
      type: 'room:wb:update',
      payload: {
        roomId,
        version: updatedRow.version,
        elementsJson: updatedRow.elementsJson,
        aiBlocksJson: updatedRow.aiBlocksJson,
        viewportJson: updatedRow.viewportJson,
        updatedBy: userId,
        updatedByName: req.profile!.displayName,
        updatedAt: formattedState.updatedAt,
        state: formattedState,
      },
    });

    res.json({
      whiteboard: formattedState,
    });
  } catch (error) {
    console.error('PUT /api/study-rooms/:id/whiteboard error:', error);
    res.status(500).json({ error: 'No se pudo guardar la pizarra.' });
  }
});

router.post('/:id/whiteboard/clear', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (!isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Solo anfitrión o moderadores pueden limpiar toda la pizarra.' });
    }

    const [current] = await db
      .select()
      .from(studyRoomWhiteboardStates)
      .where(eq(studyRoomWhiteboardStates.roomId, roomId))
      .limit(1);

    if (current) {
      // Auto-snapshot before clearing so work is never lost accidentally
      await db.insert(studyRoomWhiteboardSnapshots).values({
        roomId,
        version: current.version,
        label: `Respaldo antes de limpiar (${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })})`,
        elementsJson: current.elementsJson,
        aiBlocksJson: current.aiBlocksJson,
        createdBy: userId,
      });
    }

    const clearAi = req.body.clearAi !== false && req.body.clearAiBlocks !== false;
    const [updated] = await db
      .update(studyRoomWhiteboardStates)
      .set({
        elementsJson: [],
        ...(clearAi ? { aiBlocksJson: null } : {}),
        version: (current?.version || 1) + 1,
        updatedBy: userId,
        updatedAt: new Date(),
      })
      .where(eq(studyRoomWhiteboardStates.roomId, roomId))
      .returning();

    const formattedState = {
      ...updated,
      updatedAt: updated.updatedAt.toISOString(),
    };

    broadcastToRoom(roomId, {
      type: 'room:wb:cleared',
      payload: {
        roomId,
        version: updated.version,
        elementsJson: updated.elementsJson,
        aiBlocksJson: updated.aiBlocksJson,
        viewportJson: updated.viewportJson,
        updatedBy: userId,
        updatedByName: req.profile!.displayName,
        updatedAt: formattedState.updatedAt,
        state: formattedState,
      },
    });

    res.json({ whiteboard: formattedState });
  } catch {
    res.status(500).json({ error: 'No se pudo limpiar la pizarra.' });
  }
});

router.get('/:id/whiteboard/snapshots', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const access = await requireActiveMember(roomId, req.profile!.id);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const rows = await db
      .select({
        id: studyRoomWhiteboardSnapshots.id,
        roomId: studyRoomWhiteboardSnapshots.roomId,
        version: studyRoomWhiteboardSnapshots.version,
        label: studyRoomWhiteboardSnapshots.label,
        createdBy: studyRoomWhiteboardSnapshots.createdBy,
        createdAt: studyRoomWhiteboardSnapshots.createdAt,
        creatorName: profiles.displayName,
      })
      .from(studyRoomWhiteboardSnapshots)
      .leftJoin(profiles, eq(studyRoomWhiteboardSnapshots.createdBy, profiles.id))
      .where(eq(studyRoomWhiteboardSnapshots.roomId, roomId))
      .orderBy(desc(studyRoomWhiteboardSnapshots.createdAt))
      .limit(25);

    res.json({
      snapshots: rows.map((r) => ({
        ...r,
        creatorName: r.creatorName || 'Participante',
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch {
    res.status(500).json({ error: 'No se pudo cargar el historial de versiones.' });
  }
});

router.post('/:id/whiteboard/snapshots', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [current] = await db
      .select()
      .from(studyRoomWhiteboardStates)
      .where(eq(studyRoomWhiteboardStates.roomId, roomId))
      .limit(1);
    if (!current) return res.status(404).json({ error: 'Pizarra no encontrada.' });

    const label =
      String(req.body.label || '').trim().slice(0, 80) ||
      `Versión v${current.version} · ${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;

    const [created] = await db
      .insert(studyRoomWhiteboardSnapshots)
      .values({
        roomId,
        version: current.version,
        label,
        elementsJson: current.elementsJson,
        aiBlocksJson: current.aiBlocksJson,
        createdBy: userId,
      })
      .returning();

    res.status(201).json({
      snapshot: {
        ...created,
        creatorName: req.profile!.displayName,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch {
    res.status(500).json({ error: 'No se pudo guardar la instantánea.' });
  }
});

router.post('/:id/whiteboard/snapshots/:snapId/restore', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (!isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Solo anfitrión o moderadores pueden restaurar versiones.' });
    }

    const [snap] = await db
      .select()
      .from(studyRoomWhiteboardSnapshots)
      .where(
        and(
          eq(studyRoomWhiteboardSnapshots.id, req.params.snapId),
          eq(studyRoomWhiteboardSnapshots.roomId, roomId)
        )
      )
      .limit(1);
    if (!snap) return res.status(404).json({ error: 'Versión no encontrada.' });

    const [current] = await db
      .select()
      .from(studyRoomWhiteboardStates)
      .where(eq(studyRoomWhiteboardStates.roomId, roomId))
      .limit(1);

    const [updated] = await db
      .update(studyRoomWhiteboardStates)
      .set({
        elementsJson: snap.elementsJson,
        aiBlocksJson: snap.aiBlocksJson,
        version: (current?.version || 1) + 1,
        updatedBy: userId,
        updatedAt: new Date(),
      })
      .where(eq(studyRoomWhiteboardStates.roomId, roomId))
      .returning();

    const formattedState = {
      ...updated,
      updatedAt: updated.updatedAt.toISOString(),
    };

    broadcastToRoom(roomId, {
      type: 'room:wb:update',
      payload: {
        roomId,
        version: updated.version,
        elementsJson: updated.elementsJson,
        aiBlocksJson: updated.aiBlocksJson,
        viewportJson: updated.viewportJson,
        updatedBy: userId,
        updatedByName: req.profile!.displayName,
        updatedAt: formattedState.updatedAt,
        state: formattedState,
      },
    });

    res.json({ whiteboard: formattedState });
  } catch {
    res.status(500).json({ error: 'No se pudo restaurar la versión.' });
  }
});

// 14. Shared Room Materials
router.get('/:id/materials', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const access = await requireActiveMember(roomId, req.profile!.id);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const rows = await db
      .select({ mat: studyRoomMaterials, uploaderName: profiles.displayName })
      .from(studyRoomMaterials)
      .innerJoin(profiles, eq(studyRoomMaterials.uploadedBy, profiles.id))
      .where(eq(studyRoomMaterials.roomId, roomId))
      .orderBy(desc(studyRoomMaterials.createdAt));

    res.json({
      materials: rows.map(({ mat, uploaderName }) => ({
        ...mat,
        uploaderName,
        fileUrl:
          mat.uploadedFileId || mat.storagePath
            ? `/api/study-rooms/${roomId}/materials/${mat.id}/download`
            : null,
        createdAt: mat.createdAt.toISOString(),
      })),
    });
  } catch {
    res.status(500).json({ error: 'No se pudieron cargar los materiales.' });
  }
});

router.post('/:id/materials', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    if (!access.room.allowParticipantMaterials && !isHostOrMod(access.member.role)) {
      return res.status(403).json({
        error: 'El anfitrión ha restringido la subida de materiales a moderadores.',
      });
    }

    const sourceType = String(req.body.sourceType || 'UPLOAD').toUpperCase();
    const allowDownload = req.body.allowDownload !== false;

    if (sourceType === 'NOTE_SHARE') {
      const noteId = String(req.body.noteId || '').trim();
      const [ownedNote] = await db
        .select()
        .from(notes)
        .where(and(eq(notes.id, noteId), eq(notes.userId, userId)))
        .limit(1);
      if (!ownedNote) {
        return res.status(404).json({ error: 'Apunte personal no encontrado.' });
      }

      const contentSnapshot = `# ${ownedNote.title}\nCategoría: ${ownedNote.category}\n\n${ownedNote.content}`.slice(
        0,
        60000
      );

      const [created] = await db
        .insert(studyRoomMaterials)
        .values({
          roomId,
          uploadedBy: userId,
          sourceType: 'NOTE_SHARE',
          linkedNoteId: ownedNote.id,
          title: ownedNote.title.slice(0, 140),
          fileName: `${sanitizeFileName(ownedNote.title)}.md`,
          mimeType: 'text/markdown',
          sizeBytes: Buffer.byteLength(contentSnapshot, 'utf8'),
          allowDownload,
          extractedText: contentSnapshot,
          processingStatus: 'READY',
        })
        .returning();

      const item = {
        ...created,
        uploaderName: req.profile!.displayName,
        fileUrl: null,
        createdAt: created.createdAt.toISOString(),
      };
      broadcastToRoom(roomId, { type: 'room:material:added', payload: { roomId, material: item } });
      await createRoomSystemMessage(
        roomId,
        `${req.profile!.displayName} compartió su apunte "${ownedNote.title}" en los materiales.`
      );
      return res.status(201).json({ material: item });
    }

    // Standard UPLOAD
    const fileName = sanitizeFileName(String(req.body.fileName || 'material'));
    let mimeType = String(req.body.mimeType || '').toLowerCase().trim();
    const dataBase64 = String(req.body.dataBase64 || '');
    const title = String(req.body.title || fileName).trim().slice(0, 140);

    if (!mimeType || mimeType === 'application/octet-stream') {
      const lower = fileName.toLowerCase();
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
      return res.status(400).json({
        error: 'Formato no compatible. Sube PDF, DOCX, TXT, Markdown, CSV o imagen (PNG, JPG, WEBP).',
      });
    }

    const cleanBase64 = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_ROOM_MATERIAL_BYTES) {
      return res.status(400).json({ error: 'El archivo debe ser válido y pesar menos de 5 MB.' });
    }

    let extractedText = '';
    if (mimeType === 'text/plain' || mimeType === 'text/markdown' || mimeType === 'text/csv') {
      extractedText = buffer.toString('utf-8').slice(0, 60000);
    } else if (
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      extractedText = await extractTextFromDocx(buffer);
    } else {
      extractedText = `[Material ${mimeType}: ${fileName} (${Math.round(buffer.length / 1024)} KB)]`;
    }

    let storagePath: string | null = null;
    let uploadedFileId: string | null = null;

    const admin = getSupabaseAdminClient();
    if (admin) {
      const objPath = `${roomId}/${crypto.randomUUID()}_${fileName.replace(/[^\w.-]/g, '_')}`;
      const { error: upErr } = await admin.storage
        .from(ROOM_STORAGE_BUCKET)
        .upload(objPath, buffer, { contentType: mimeType, upsert: false });
      if (!upErr) storagePath = objPath;
    }

    if (!storagePath) {
      const [uf] = await db
        .insert(uploadedFiles)
        .values({
          ownerId: userId,
          bucket: 'study_room_materials',
          fileName,
          mimeType,
          sizeBytes: buffer.length,
          dataBase64: cleanBase64,
        })
        .returning({ id: uploadedFiles.id });
      uploadedFileId = uf.id;
    }

    const [created] = await db
      .insert(studyRoomMaterials)
      .values({
        roomId,
        uploadedBy: userId,
        sourceType: 'UPLOAD',
        uploadedFileId,
        storagePath,
        title,
        fileName,
        mimeType,
        sizeBytes: buffer.length,
        allowDownload,
        extractedText,
        processingStatus: 'READY',
      })
      .returning();

    const item = {
      ...created,
      uploaderName: req.profile!.displayName,
      fileUrl: `/api/study-rooms/${roomId}/materials/${created.id}/download`,
      createdAt: created.createdAt.toISOString(),
    };

    broadcastToRoom(roomId, { type: 'room:material:added', payload: { roomId, material: item } });
    await createRoomSystemMessage(
      roomId,
      `${req.profile!.displayName} compartió el archivo "${title}".`
    );

    res.status(201).json({ material: item });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/materials error:', error);
    res.status(500).json({ error: 'No se pudo subir el material a la sala.' });
  }
});

router.get('/:id/materials/:matId/download', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [mat] = await db
      .select()
      .from(studyRoomMaterials)
      .where(and(eq(studyRoomMaterials.id, req.params.matId), eq(studyRoomMaterials.roomId, roomId)))
      .limit(1);
    if (!mat) return res.status(404).json({ error: 'Material no encontrado.' });
    if (!mat.allowDownload && mat.uploadedBy !== userId && !isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'La descarga de este material está restringida.' });
    }

    let buffer: Buffer | null = null;
    if (mat.uploadedFileId) {
      const [uf] = await db
        .select()
        .from(uploadedFiles)
        .where(eq(uploadedFiles.id, mat.uploadedFileId))
        .limit(1);
      if (uf) buffer = Buffer.from(uf.dataBase64, 'base64');
    } else if (mat.storagePath) {
      const admin = getSupabaseAdminClient();
      if (admin) {
        const { data } = await admin.storage.from(ROOM_STORAGE_BUCKET).download(mat.storagePath);
        if (data) buffer = Buffer.from(await data.arrayBuffer());
      }
    } else if (mat.extractedText) {
      buffer = Buffer.from(mat.extractedText, 'utf8');
    }

    if (!buffer) return res.status(404).json({ error: 'Contenido de archivo no disponible.' });
    res.setHeader('Content-Type', mat.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(mat.fileName)}"`);
    res.send(buffer);
  } catch {
    res.status(500).json({ error: 'No se pudo descargar el material.' });
  }
});

router.delete('/:id/materials/:matId', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [mat] = await db
      .select()
      .from(studyRoomMaterials)
      .where(and(eq(studyRoomMaterials.id, req.params.matId), eq(studyRoomMaterials.roomId, roomId)))
      .limit(1);
    if (!mat) return res.status(404).json({ error: 'Material no encontrado.' });
    if (mat.uploadedBy !== userId && !isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Sin permisos para eliminar este material.' });
    }

    if (mat.uploadedFileId) {
      await db.delete(uploadedFiles).where(eq(uploadedFiles.id, mat.uploadedFileId));
    }
    if (mat.storagePath) {
      const admin = getSupabaseAdminClient();
      if (admin) {
        await admin.storage.from(ROOM_STORAGE_BUCKET).remove([mat.storagePath]).catch(() => {});
      }
    }
    await db.delete(studyRoomMaterials).where(eq(studyRoomMaterials.id, mat.id));

    broadcastToRoom(roomId, {
      type: 'room:material:deleted',
      payload: { roomId, materialId: mat.id },
    });
    res.json({ deletedId: mat.id });
  } catch {
    res.status(500).json({ error: 'No se pudo eliminar el material.' });
  }
});

// 15. Challenges & Exercises
router.post('/:id/challenges', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    if (!access.room.allowChallenges && !isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Los retos están deshabilitados por el anfitrión.' });
    }

    const title = String(req.body.title || '').trim().slice(0, 120);
    const prompt = String(req.body.prompt || '').trim().slice(0, 500);
    const subjectTopic = String(req.body.subjectTopic || access.room.subjectLabel || 'General').slice(0, 80);
    const mode = ['COLLABORATIVE', 'INDIVIDUAL', 'TEAM'].includes(String(req.body.mode || '').toUpperCase())
      ? String(req.body.mode).toUpperCase()
      : 'COLLABORATIVE';
    const createdByAi = Boolean(req.body.createdByAi);

    const rawQs = Array.isArray(req.body.questionsJson) ? req.body.questionsJson : [];
    const questions: RoomChallengeQuestion[] = rawQs.slice(0, 10).map((q: Record<string, unknown>, idx: number) => ({
      index: idx,
      type: q.type === 'SHORT_ANSWER' ? 'SHORT_ANSWER' : 'MULTIPLE_CHOICE',
      prompt: String(q.prompt || '').trim().slice(0, 500),
      options: Array.isArray(q.options) ? q.options.map((o) => String(o)).slice(0, 5) : [],
      expectedAnswer: String(q.expectedAnswer || '').trim().slice(0, 300),
      concept: String(q.concept || 'General').trim().slice(0, 80),
    })).filter((q: RoomChallengeQuestion) => q.prompt.length > 0);

    if (!title || questions.length === 0) {
      return res.status(400).json({ error: 'El reto necesita un título y al menos una pregunta.' });
    }

    const [created] = await db
      .insert(studyRoomChallenges)
      .values({
        roomId,
        createdBy: userId,
        mode,
        createdByAi,
        title,
        prompt,
        subjectTopic,
        questionsJson: questions as unknown as Array<Record<string, unknown>>,
        teamAssignmentsJson:
          req.body.teamAssignmentsJson && typeof req.body.teamAssignmentsJson === 'object'
            ? req.body.teamAssignmentsJson
            : {},
      })
      .returning();

    const item = {
      ...created,
      creatorName: req.profile!.displayName,
      createdAt: created.createdAt.toISOString(),
      myAttempt: null,
      participantsCompletedCount: 0,
    };

    broadcastToRoom(roomId, { type: 'room:challenge:updated', payload: { roomId, challenge: item } });
    await createRoomSystemMessage(roomId, `${req.profile!.displayName} lanzó el reto "${title}".`);

    res.status(201).json({ challenge: item });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/challenges error:', error);
    res.status(500).json({ error: 'No se pudo crear el reto.' });
  }
});

router.post('/:id/challenges/:chalId/submit', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const chalId = req.params.chalId;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [chal] = await db
      .select()
      .from(studyRoomChallenges)
      .where(and(eq(studyRoomChallenges.id, chalId), eq(studyRoomChallenges.roomId, roomId)))
      .limit(1);
    if (!chal) return res.status(404).json({ error: 'Reto no encontrado.' });
    if (chal.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'Este reto ya está cerrado.' });
    }

    const [existingAttempt] = await db
      .select()
      .from(studyRoomChallengeAttempts)
      .where(
        and(
          eq(studyRoomChallengeAttempts.challengeId, chalId),
          eq(studyRoomChallengeAttempts.userId, userId)
        )
      )
      .limit(1);
    if (existingAttempt) {
      return res.status(409).json({
        error: 'Ya enviaste tu respuesta para este reto.',
        attempt: existingAttempt,
      });
    }

    const answers = (req.body.answers && typeof req.body.answers === 'object'
      ? req.body.answers
      : {}) as Record<string, string>;
    const teamName =
      chal.mode === 'TEAM'
        ? String(req.body.teamName || chal.teamAssignmentsJson?.[userId] || 'Equipo A').slice(0, 40)
        : null;

    const questions = chal.questionsJson as unknown as RoomChallengeQuestion[];
    const graded = await gradeRoomChallengeAttempt({
      roomId,
      requesterUserId: userId,
      challengeTitle: chal.title,
      questions,
      answers,
    });

    const xpEarned = graded.scorePercent >= 50 ? 25 : 10;

    const [created] = await db
      .insert(studyRoomChallengeAttempts)
      .values({
        challengeId: chalId,
        roomId,
        userId,
        teamName,
        answersJson: answers,
        scorePercent: graded.scorePercent,
        aiFeedbackJson: graded.feedbackByIndex,
        aiSummary: graded.aiSummary,
        xpAwarded: true,
      })
      .returning();

    const gamificationRes = await awardXpAndEvaluate(userId, {
      amount: xpEarned,
      sourceType: 'STUDY_ROOM_CHALLENGE',
      sourceId: `${chalId}:${userId}`,
      description: `Reto colaborativo completado en sala: ${chal.title}`,
    });

    broadcastToRoom(roomId, {
      type: 'room:challenge:updated',
      payload: { roomId, challengeId: chalId },
    });

    res.status(201).json({
      attempt: {
        ...created,
        submittedAt: created.submittedAt.toISOString(),
      },
      xpEarned,
      gamification: gamificationRes,
    });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/challenges/:chalId/submit error:', error);
    res.status(500).json({ error: 'No se pudo corregir el reto.' });
  }
});

router.patch('/:id/challenges/:chalId', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const access = await requireActiveMember(roomId, req.profile!.id);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (!isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Solo anfitrión o moderadores pueden modificar retos.' });
    }

    const status = ['ACTIVE', 'COMPLETED', 'ARCHIVED'].includes(String(req.body.status || '').toUpperCase())
      ? String(req.body.status).toUpperCase()
      : undefined;

    const [updated] = await db
      .update(studyRoomChallenges)
      .set({
        ...(status ? { status } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(studyRoomChallenges.id, req.params.chalId), eq(studyRoomChallenges.roomId, roomId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Reto no encontrado.' });
    broadcastToRoom(roomId, { type: 'room:challenge:updated', payload: { roomId, challengeId: updated.id } });
    res.json({ challenge: updated });
  } catch {
    res.status(500).json({ error: 'No se pudo actualizar el reto.' });
  }
});

// 16. Shared Room Tasks & Opt-In Personal Export
router.post('/:id/tasks', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (!access.room.allowParticipantTasks && !isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Solo anfitrión o moderadores pueden crear tareas en esta sala.' });
    }

    const title = String(req.body.title || '').trim().slice(0, 140);
    if (!title) return res.status(400).json({ error: 'El título de la tarea es obligatorio.' });
    const description = String(req.body.description || '').trim().slice(0, 400);
    const priority = ['LOW', 'MEDIUM', 'HIGH'].includes(String(req.body.priority || 'MEDIUM').toUpperCase())
      ? String(req.body.priority).toUpperCase()
      : 'MEDIUM';
    const assignedTo = typeof req.body.assignedTo === 'string' && req.body.assignedTo ? req.body.assignedTo : null;
    const linkedMaterialId =
      typeof req.body.linkedMaterialId === 'string' && req.body.linkedMaterialId ? req.body.linkedMaterialId : null;
    const dueAt = req.body.dueAt ? new Date(String(req.body.dueAt)) : null;

    const [created] = await db
      .insert(studyRoomTasks)
      .values({
        roomId,
        createdBy: userId,
        assignedTo,
        linkedMaterialId,
        title,
        description,
        priority,
        status: 'PENDING',
        dueAt: dueAt && !Number.isNaN(dueAt.getTime()) ? dueAt : null,
        createdByAi: Boolean(req.body.createdByAi),
      })
      .returning();

    broadcastToRoom(roomId, { type: 'room:tasks:updated', payload: { roomId } });
    res.status(201).json({ task: created });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/tasks error:', error);
    res.status(500).json({ error: 'No se pudo crear la tarea compartida.' });
  }
});

router.patch('/:id/tasks/:taskId', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [existing] = await db
      .select()
      .from(studyRoomTasks)
      .where(and(eq(studyRoomTasks.id, req.params.taskId), eq(studyRoomTasks.roomId, roomId)))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Tarea no encontrada.' });

    const nextStatus = ['PENDING', 'IN_PROGRESS', 'COMPLETED'].includes(
      String(req.body.status || '').toUpperCase()
    )
      ? String(req.body.status).toUpperCase()
      : existing.status;

    const [updated] = await db
      .update(studyRoomTasks)
      .set({
        ...(typeof req.body.title === 'string' && req.body.title.trim()
          ? { title: req.body.title.trim().slice(0, 140) }
          : {}),
        ...(typeof req.body.description === 'string'
          ? { description: req.body.description.trim().slice(0, 400) }
          : {}),
        ...(req.body.assignedTo !== undefined ? { assignedTo: req.body.assignedTo || null } : {}),
        status: nextStatus,
        completedBy: nextStatus === 'COMPLETED' ? userId : null,
        completedAt: nextStatus === 'COMPLETED' ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(studyRoomTasks.id, existing.id))
      .returning();

    broadcastToRoom(roomId, { type: 'room:tasks:updated', payload: { roomId } });
    res.json({ task: updated });
  } catch {
    res.status(500).json({ error: 'No se pudo actualizar la tarea.' });
  }
});

router.delete('/:id/tasks/:taskId', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [existing] = await db
      .select()
      .from(studyRoomTasks)
      .where(and(eq(studyRoomTasks.id, req.params.taskId), eq(studyRoomTasks.roomId, roomId)))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Tarea no encontrada.' });
    if (existing.createdBy !== userId && !isHostOrMod(access.member.role)) {
      return res.status(403).json({ error: 'Sin permisos para eliminar esta tarea.' });
    }

    await db.delete(studyRoomTasks).where(eq(studyRoomTasks.id, existing.id));
    broadcastToRoom(roomId, { type: 'room:tasks:updated', payload: { roomId } });
    res.json({ deletedId: existing.id });
  } catch {
    res.status(500).json({ error: 'No se pudo eliminar la tarea.' });
  }
});

router.post('/:id/tasks/:taskId/export-personal', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [roomTask] = await db
      .select()
      .from(studyRoomTasks)
      .where(and(eq(studyRoomTasks.id, req.params.taskId), eq(studyRoomTasks.roomId, roomId)))
      .limit(1);
    if (!roomTask) return res.status(404).json({ error: 'Tarea no encontrada.' });

    const addToCalendar = Boolean(req.body.addToCalendar);

    const [personalTask] = await db
      .insert(tasks)
      .values({
        userId,
        subjectId: null,
        title: `[Sala: ${access.room.name}] ${roomTask.title}`.slice(0, 160),
        description: roomTask.description,
        dueDate: roomTask.dueAt,
        priority: roomTask.priority,
        status: 'PENDING',
      })
      .returning();

    let createdEvent = null;
    if (addToCalendar) {
      const targetStart = roomTask.dueAt || new Date(Date.now() + 3600_000);
      const [ev] = await db
        .insert(calendarEvents)
        .values({
          userId,
          subjectId: null,
          title: `[Sala: ${access.room.name}] ${roomTask.title}`.slice(0, 160),
          description: roomTask.description,
          eventType: 'STUDY',
          startAt: targetStart,
          endAt: new Date(targetStart.getTime() + 3600_000),
          allDay: false,
        })
        .returning();
      createdEvent = ev;
    }

    res.status(201).json({ personalTask, calendarEvent: createdEvent });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/tasks/:taskId/export-personal error:', error);
    res.status(500).json({ error: 'No se pudo copiar la tarea a tu agenda personal.' });
  }
});

// 17. Synchronized Group Pomodoro Timer & Opt-In Personal Study Log
router.get('/:id/timer', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const access = await requireActiveMember(roomId, req.profile!.id);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [timerRow] = await db
      .select()
      .from(studyRoomSessions)
      .where(eq(studyRoomSessions.roomId, roomId))
      .orderBy(desc(studyRoomSessions.updatedAt))
      .limit(1);

    if (!timerRow) return res.json({ timer: null });
    res.json({
      timer: {
        ...timerRow,
        ...computeLiveTimerFields(timerRow),
        startedAt: timerRow.startedAt ? timerRow.startedAt.toISOString() : null,
        lastResumedAt: timerRow.lastResumedAt ? timerRow.lastResumedAt.toISOString() : null,
        pausedAt: timerRow.pausedAt ? timerRow.pausedAt.toISOString() : null,
        endedAt: timerRow.endedAt ? timerRow.endedAt.toISOString() : null,
      },
    });
  } catch {
    res.status(500).json({ error: 'No se pudo consultar el temporizador.' });
  }
});

router.post('/:id/timer/action', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });
    if (!isHostOrMod(access.member.role)) {
      return res.status(403).json({
        error: 'Solo el anfitrión o moderadores controlan el temporizador sincronizado de la sala.',
      });
    }

    const action = String(req.body.action || '').toLowerCase();
    let [cur] = await db
      .select()
      .from(studyRoomSessions)
      .where(eq(studyRoomSessions.roomId, roomId))
      .orderBy(desc(studyRoomSessions.updatedAt))
      .limit(1);

    if (!cur) {
      [cur] = await db
        .insert(studyRoomSessions)
        .values({
          roomId,
          phase: 'FOCUS',
          focusMinutes: 25,
          breakMinutes: 5,
          durationSeconds: 1500,
          status: 'IDLE',
          accumulatedSeconds: 0,
        })
        .returning();
    }

    const now = new Date();
    const live = computeLiveTimerFields(cur);
    let patch: Partial<typeof studyRoomSessions.$inferInsert> = { updatedAt: now };

    if (action === 'configure') {
      const focusMinutes = Math.min(120, Math.max(5, Number(req.body.focusMinutes || cur.focusMinutes || 25)));
      const breakMinutes = Math.min(30, Math.max(1, Number(req.body.breakMinutes || cur.breakMinutes || 5)));
      const durSec = (cur.phase === 'BREAK' ? breakMinutes : focusMinutes) * 60;
      patch = {
        ...patch,
        focusMinutes,
        breakMinutes,
        durationSeconds: cur.status === 'IDLE' ? durSec : cur.durationSeconds,
      };
    } else if (action === 'start') {
      const focusMinutes = Math.min(120, Math.max(5, Number(req.body.focusMinutes || cur.focusMinutes || 25)));
      const breakMinutes = Math.min(30, Math.max(1, Number(req.body.breakMinutes || cur.breakMinutes || 5)));
      const phase = req.body.phase === 'BREAK' ? 'BREAK' : 'FOCUS';
      const durSec = (phase === 'BREAK' ? breakMinutes : focusMinutes) * 60;
      patch = {
        ...patch,
        phase,
        focusMinutes,
        breakMinutes,
        durationSeconds: durSec,
        status: 'RUNNING',
        startedBy: userId,
        startedAt: now,
        lastResumedAt: now,
        pausedAt: null,
        endedAt: null,
        accumulatedSeconds: 0,
        completedSummaryJson: {
          ...cur.completedSummaryJson,
          loggedUserIds: [],
        },
      };
    } else if (action === 'pause') {
      patch = {
        ...patch,
        status: 'PAUSED',
        pausedAt: now,
        lastResumedAt: null,
        accumulatedSeconds: live.elapsedSeconds,
      };
    } else if (action === 'resume') {
      patch = {
        ...patch,
        status: 'RUNNING',
        lastResumedAt: now,
        pausedAt: null,
      };
    } else if (action === 'complete' || action === 'switch_phase') {
      const nextPhase = action === 'switch_phase' ? (cur.phase === 'FOCUS' ? 'BREAK' : 'FOCUS') : cur.phase;
      const focusBonus = cur.phase === 'FOCUS' ? live.elapsedSeconds : 0;
      const totalFocusSeconds = Number(cur.completedSummaryJson?.totalFocusSeconds || 0) + focusBonus;
      const completedCycles =
        Number(cur.completedSummaryJson?.completedCycles || 0) + (cur.phase === 'FOCUS' && live.elapsedSeconds >= 60 ? 1 : 0);

      if (action === 'switch_phase') {
        const nextDur = (nextPhase === 'BREAK' ? cur.breakMinutes : cur.focusMinutes) * 60;
        patch = {
          ...patch,
          phase: nextPhase,
          durationSeconds: nextDur,
          status: 'IDLE',
          startedAt: null,
          lastResumedAt: null,
          pausedAt: null,
          endedAt: null,
          accumulatedSeconds: 0,
          completedSummaryJson: {
            loggedUserIds: [],
            totalFocusSeconds,
            completedCycles,
          },
        };
      } else {
        patch = {
          ...patch,
          status: 'COMPLETED',
          endedAt: now,
          lastResumedAt: null,
          accumulatedSeconds: live.elapsedSeconds,
          completedSummaryJson: {
            loggedUserIds: cur.completedSummaryJson?.loggedUserIds || [],
            totalFocusSeconds,
            completedCycles,
          },
        };
      }
    } else if (action === 'reset') {
      const durSec = (cur.phase === 'BREAK' ? cur.breakMinutes : cur.focusMinutes) * 60;
      patch = {
        ...patch,
        durationSeconds: durSec,
        status: 'IDLE',
        startedAt: null,
        lastResumedAt: null,
        pausedAt: null,
        endedAt: null,
        accumulatedSeconds: 0,
        completedSummaryJson: {
          ...cur.completedSummaryJson,
          loggedUserIds: [],
        },
      };
    } else {
      return res.status(400).json({ error: 'Acción de temporizador no válida.' });
    }

    const [updated] = await db
      .update(studyRoomSessions)
      .set(patch)
      .where(eq(studyRoomSessions.id, cur.id))
      .returning();

    const formatted = {
      ...updated,
      ...computeLiveTimerFields(updated),
      startedAt: updated.startedAt ? updated.startedAt.toISOString() : null,
      lastResumedAt: updated.lastResumedAt ? updated.lastResumedAt.toISOString() : null,
      pausedAt: updated.pausedAt ? updated.pausedAt.toISOString() : null,
      endedAt: updated.endedAt ? updated.endedAt.toISOString() : null,
    };

    broadcastToRoom(roomId, { type: 'room:timer:update', payload: { roomId, timer: formatted } });
    res.json({ timer: formatted });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/timer/action error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el temporizador.' });
  }
});

router.post('/:id/timer/claim-personal', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const [cur] = await db
      .select()
      .from(studyRoomSessions)
      .where(eq(studyRoomSessions.roomId, roomId))
      .orderBy(desc(studyRoomSessions.updatedAt))
      .limit(1);
    if (!cur) return res.status(404).json({ error: 'No hay sesión de enfoque activa en la sala.' });

    const live = computeLiveTimerFields(cur);
    const loggedUsers = cur.completedSummaryJson?.loggedUserIds || [];
    if (loggedUsers.includes(userId)) {
      return res.status(409).json({ error: 'Ya registraste este bloque de estudio en tu historial personal.' });
    }
    if (cur.phase !== 'FOCUS' || live.elapsedSeconds < 60) {
      return res.status(400).json({
        error: 'Completa al menos 1 minuto de bloque de enfoque antes de registrarlo en tu estudio personal.',
      });
    }

    const realSeconds = Math.min(live.elapsedSeconds, cur.durationSeconds, 4 * 3600);
    const now = new Date();
    const startAt = cur.startedAt || new Date(now.getTime() - realSeconds * 1000);

    const [personalSession] = await db
      .insert(studySessions)
      .values({
        userId,
        subjectId: null,
        description: `Sesión grupal en sala: ${access.room.name} (${access.room.subjectLabel})`.slice(0, 180),
        status: 'COMPLETED',
        startedAt: startAt,
        endedAt: now,
        accumulatedSeconds: realSeconds,
        durationSeconds: realSeconds,
      })
      .returning();

    const nextLogged = Array.from(new Set([...loggedUsers, userId]));
    await db
      .update(studyRoomSessions)
      .set({
        completedSummaryJson: {
          ...cur.completedSummaryJson,
          loggedUserIds: nextLogged,
        },
        updatedAt: now,
      })
      .where(eq(studyRoomSessions.id, cur.id));

    const xpEarned = Math.min(35, Math.max(8, Math.round(realSeconds / 120)));
    await awardXpAndEvaluate(userId, {
      amount: xpEarned,
      sourceType: 'STUDY_ROOM_SESSION',
      sourceId: `${cur.id}:${userId}:${cur.startedAt ? new Date(cur.startedAt).getTime() : now.getTime()}`,
      description: `Bloque de estudio grupal registrado (${Math.round(realSeconds / 60)} min)`,
      activityMetrics: { studyMinutes: Math.max(1, Math.round(realSeconds / 60)) },
    });

    res.status(201).json({
      session: personalSession,
      minutesLogged: Math.round(realSeconds / 60),
      xpEarned,
    });
  } catch (error) {
    console.error('POST /api/study-rooms/:id/timer/claim-personal error:', error);
    res.status(500).json({ error: 'No se pudo registrar en tu historial personal.' });
  }
});

// 18. Safety Reporting inside Study Rooms
router.post('/:id/report', async (req: AuthRequest, res) => {
  try {
    const roomId = req.params.id;
    const userId = req.profile!.id;
    const access = await requireActiveMember(roomId, userId);
    if (!access.ok) return res.status(access.status).json({ error: access.error });

    const targetType = String(req.body.targetType || 'STUDY_ROOM').toUpperCase();
    if (!['STUDY_ROOM', 'STUDY_ROOM_MESSAGE', 'STUDY_ROOM_MATERIAL', 'USER'].includes(targetType)) {
      return res.status(400).json({ error: 'Tipo de reporte inválido.' });
    }
    const targetId = String(req.body.targetId || roomId);
    const reason = String(req.body.reason || '').trim().slice(0, 140);
    const details = String(req.body.details || '').trim().slice(0, 800);
    if (reason.length < 3) {
      return res.status(400).json({ error: 'Indica el motivo del reporte.' });
    }

    const priority = targetType === 'USER' ? 'HIGH' : 'MEDIUM';
    const [created] = await db
      .insert(reports)
      .values({
        reporterId: userId,
        targetType,
        targetId,
        reason,
        details: details || `Reporte desde Sala de Estudio "${access.room.name}" (${roomId})`,
        priority,
      })
      .returning();

    res.status(201).json({ report: created });
  } catch {
    res.status(500).json({ error: 'No se pudo enviar el reporte.' });
  }
});

export default router;
