import { Router } from 'express';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classMembers,
  classes,
  communityEventParticipants,
  communityEvents,
  friendships,
  groupMembers,
  moderationActions,
  notifications,
  pollOptions,
  pollVotes,
  polls,
  postComments,
  postReactions,
  posts,
  profiles,
  studyGroups,
  userBlocks,
} from '../db/schema.ts';
import { isAdminRole, isStaffRole, requireAuth, requireOnboarded, type AuthRequest } from '../middleware/auth.ts';
import { signAttachmentUrlIfNeeded } from '../services/growth.ts';
import { getActiveCreatorRankMap } from '../services/creator/CreatorService.ts';
import { broadcastToUser, broadcastToUsers } from '../services/realtime.ts';
import { publishSupabaseBroadcast } from '../services/supabase-admin.ts';

const router = Router();
router.use(requireAuth, requireOnboarded);

const VALID_SCOPES = new Set(['GLOBAL', 'FRIENDS', 'PRIVATE', 'GROUP', 'CLASS']);
const VALID_REACTIONS = new Set(['LIKE', 'LOVE', 'INTERESTING', 'USEFUL']);

async function getUserContext(userId: string) {
  const [friendRows, groupRows, classRows, blockRows] = await Promise.all([
    db
      .select()
      .from(friendships)
      .where(
        and(
          eq(friendships.status, 'ACCEPTED'),
          or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId))
        )
      ),
    db.select({ groupId: groupMembers.groupId }).from(groupMembers).where(eq(groupMembers.userId, userId)),
    db.select({ classId: classMembers.classId }).from(classMembers).where(eq(classMembers.userId, userId)),
    db.select().from(userBlocks).where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId))),
  ]);

  const blockedIds = new Set(
    blockRows.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId))
  );
  const friendIds = new Set(
    friendRows
      .map((f) => (f.requesterId === userId ? f.addresseeId : f.requesterId))
      .filter((id) => !blockedIds.has(id))
  );
  const groupIds = new Set(groupRows.map((g) => g.groupId));
  const classIds = new Set(classRows.map((c) => c.classId));

  return { blockedIds, friendIds, groupIds, classIds };
}

function canUserSeePost(
  post: {
    authorId: string;
    scopeType: string;
    groupId: string | null;
    classId: string | null;
    isDeleted: boolean;
  },
  userId: string,
  ctx: Awaited<ReturnType<typeof getUserContext>>
): boolean {
  if (post.isDeleted) return false;
  if (post.authorId === userId) return true;
  if (ctx.blockedIds.has(post.authorId)) return false;

  if (post.scopeType === 'GLOBAL') return true;
  if (post.scopeType === 'PRIVATE') return false;
  if (post.scopeType === 'FRIENDS') return ctx.friendIds.has(post.authorId);
  if (post.scopeType === 'GROUP') return Boolean(post.groupId && ctx.groupIds.has(post.groupId));
  if (post.scopeType === 'CLASS') return Boolean(post.classId && ctx.classIds.has(post.classId));
  return false;
}

async function emitCommunitySignal(
  scopeType: string,
  authorId: string,
  groupId: string | null,
  classId: string | null,
  eventType: string,
  payload: Record<string, unknown>
) {
  if (scopeType === 'PRIVATE') {
    broadcastToUser(authorId, { type: eventType, payload });
    return;
  }
  if (scopeType === 'GLOBAL') {
    void publishSupabaseBroadcast('mystudent-community', 'mystudent_event', {
      type: eventType,
      payload,
    });
    return;
  }
  if (scopeType === 'FRIENDS') {
    const fRows = await db
      .select()
      .from(friendships)
      .where(
        and(
          eq(friendships.status, 'ACCEPTED'),
          or(eq(friendships.requesterId, authorId), eq(friendships.addresseeId, authorId))
        )
      );
    const targets = Array.from(
      new Set([
        authorId,
        ...fRows.map((f) => (f.requesterId === authorId ? f.addresseeId : f.requesterId)),
      ])
    );
    broadcastToUsers(targets, { type: eventType, payload });
    return;
  }
  if (scopeType === 'GROUP' && groupId) {
    const mems = await db
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId));
    broadcastToUsers(
      mems.map((m) => m.userId),
      { type: eventType, payload }
    );
    return;
  }
  if (scopeType === 'CLASS' && classId) {
    const mems = await db
      .select({ userId: classMembers.userId })
      .from(classMembers)
      .where(eq(classMembers.classId, classId));
    broadcastToUsers(
      mems.map((m) => m.userId),
      { type: eventType, payload }
    );
  }
}

// ==================== POSTS & FEED ====================
router.get('/posts', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const scopeFilter = String(req.query.scope || 'ALL').toUpperCase();
    const filterGroupId = req.query.groupId ? String(req.query.groupId) : null;
    const filterClassId = req.query.classId ? String(req.query.classId) : null;

    const ctx = await getUserContext(userId);

    const rawPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.isDeleted, false))
      .orderBy(desc(posts.createdAt))
      .limit(120);

    const visiblePosts = rawPosts.filter((p) => {
      if (!canUserSeePost(p, userId, ctx)) return false;

      // Never show PRIVATE posts inside global/shared feeds unless explicitly filtering PRIVATE (and then only own)
      if (scopeFilter === 'ALL') {
        return p.scopeType !== 'PRIVATE';
      }
      if (scopeFilter === 'GLOBAL') return p.scopeType === 'GLOBAL';
      if (scopeFilter === 'FRIENDS') return p.scopeType === 'FRIENDS';
      if (scopeFilter === 'PRIVATE') return p.scopeType === 'PRIVATE' && p.authorId === userId;
      if (scopeFilter === 'GROUP') {
        if (p.scopeType !== 'GROUP') return false;
        return filterGroupId ? p.groupId === filterGroupId : true;
      }
      if (scopeFilter === 'CLASS') {
        if (p.scopeType !== 'CLASS') return false;
        return filterClassId ? p.classId === filterClassId : true;
      }
      return p.scopeType !== 'PRIVATE';
    });

    if (visiblePosts.length === 0) {
      return res.json({ posts: [] });
    }

    const postIds = visiblePosts.map((p) => p.id);
    const [commentRows, reactionRows] = await Promise.all([
      db
        .select()
        .from(postComments)
        .where(inArray(postComments.postId, postIds))
        .orderBy(asc(postComments.createdAt)),
      db.select().from(postReactions).where(inArray(postReactions.postId, postIds)),
    ]);

    const profileIds = Array.from(
      new Set([
        ...visiblePosts.map((p) => p.authorId),
        ...commentRows.map((c) => c.authorId),
      ])
    );
    const groupIds = Array.from(
      new Set(visiblePosts.map((p) => p.groupId).filter(Boolean) as string[])
    );
    const classIds = Array.from(
      new Set(visiblePosts.map((p) => p.classId).filter(Boolean) as string[])
    );

    const [profileRows, groupRows, classRows, creatorRankMap] = await Promise.all([
      profileIds.length > 0
        ? db
            .select({
              id: profiles.id,
              username: profiles.username,
              displayName: profiles.displayName,
              avatarUrl: profiles.avatarUrl,
              level: profiles.level,
              rankTitle: profiles.rankTitle,
            })
            .from(profiles)
            .where(inArray(profiles.id, profileIds))
        : [],
      groupIds.length > 0
        ? db.select({ id: studyGroups.id, name: studyGroups.name }).from(studyGroups).where(inArray(studyGroups.id, groupIds))
        : [],
      classIds.length > 0
        ? db.select({ id: classes.id, name: classes.name }).from(classes).where(inArray(classes.id, classIds))
        : [],
      getActiveCreatorRankMap(profileIds),
    ]);

    const profileMap = new Map(
      profileRows.map((p) => [p.id, { ...p, creatorRank: creatorRankMap.get(p.id) ?? null }])
    );
    const groupMap = new Map(groupRows.map((g) => [g.id, g.name]));
    const classMap = new Map(classRows.map((c) => [c.id, c.name]));

    const enriched = visiblePosts.map((p) => {
      const pReacts = reactionRows.filter((r) => r.postId === p.id);
      const counts = { LIKE: 0, LOVE: 0, INTERESTING: 0, USEFUL: 0 };
      let myReaction: string | null = null;
      for (const r of pReacts) {
        if (r.reactionType in counts) {
          counts[r.reactionType as keyof typeof counts]++;
        }
        if (r.userId === userId) {
          myReaction = r.reactionType;
        }
      }

      const pComments = commentRows
        .filter((c) => c.postId === p.id && !ctx.blockedIds.has(c.authorId))
        .map((c) => ({
          ...c,
          author: profileMap.get(c.authorId) || null,
        }));

      return {
        ...p,
        attachmentUrl: signAttachmentUrlIfNeeded(p.attachmentUrl),
        author: profileMap.get(p.authorId) || null,
        groupName: p.groupId ? groupMap.get(p.groupId) || null : null,
        className: p.classId ? classMap.get(p.classId) || null : null,
        reactionCounts: counts,
        totalReactions: pReacts.length,
        myReaction,
        comments: pComments,
      };
    });

    res.json({ posts: enriched });
  } catch (error) {
    console.error('GET /community/posts error:', error);
    res.status(500).json({ error: 'No se pudo cargar el muro de comunidad.' });
  }
});

router.post('/posts', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const scopeType = String(req.body.scopeType || 'GLOBAL').toUpperCase();
    const content = String(req.body.content || '').trim();
    const groupId = req.body.groupId ? String(req.body.groupId) : null;
    const classId = req.body.classId ? String(req.body.classId) : null;
    const imageUrl = req.body.imageUrl ? String(req.body.imageUrl) : null;
    const attachmentUrl = req.body.attachmentUrl ? String(req.body.attachmentUrl) : null;
    const attachmentName = req.body.attachmentName ? String(req.body.attachmentName) : null;

    if (!VALID_SCOPES.has(scopeType)) {
      return res.status(400).json({ error: 'Visibilidad de publicación no válida.' });
    }
    if (!content && !imageUrl && !attachmentUrl) {
      return res.status(400).json({ error: 'Escribe algo o adjunta un archivo para publicar.' });
    }
    if (content.length > 3000) {
      return res.status(400).json({ error: 'La publicación supera los 3000 caracteres.' });
    }

    if (scopeType === 'GROUP') {
      if (!groupId) return res.status(400).json({ error: 'Selecciona un grupo de estudio.' });
      const [gm] = await db
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
        .limit(1);
      if (!gm) return res.status(403).json({ error: 'No perteneces a ese grupo.' });
    }

    if (scopeType === 'CLASS') {
      if (!classId) return res.status(400).json({ error: 'Selecciona una clase.' });
      const [cm] = await db
        .select()
        .from(classMembers)
        .where(and(eq(classMembers.classId, classId), eq(classMembers.userId, userId)))
        .limit(1);
      if (!cm) return res.status(403).json({ error: 'No perteneces a esa clase.' });
    }

    const [created] = await db
      .insert(posts)
      .values({
        authorId: userId,
        scopeType,
        groupId: scopeType === 'GROUP' ? groupId : null,
        classId: scopeType === 'CLASS' ? classId : null,
        content,
        imageUrl,
        attachmentUrl,
        attachmentName,
      })
      .returning();

    await emitCommunitySignal(scopeType, userId, created.groupId, created.classId, 'community:post', {
      postId: created.id,
      action: 'created',
    });

    res.status(201).json({ post: created });
  } catch (error) {
    console.error('POST /community/posts error:', error);
    res.status(500).json({ error: 'No se pudo crear la publicación.' });
  }
});

router.delete('/posts/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const isStaff = isStaffRole(req.profile!.role);

    const [post] = await db.select().from(posts).where(eq(posts.id, req.params.id)).limit(1);
    if (!post) return res.status(404).json({ error: 'Publicación no encontrada.' });

    if (post.authorId !== userId && !isStaff) {
      return res.status(403).json({ error: 'No tienes permisos para eliminar esta publicación.' });
    }

    await db
      .update(posts)
      .set({ isDeleted: true, updatedAt: new Date() })
      .where(eq(posts.id, post.id));

    if (post.authorId !== userId && isStaff) {
      await db.insert(moderationActions).values({
        moderatorId: userId,
        targetUserId: post.authorId,
        actionType: 'DELETE_POST',
        reason: String(req.body.reason || 'Moderación de publicación en comunidad'),
      });
    }

    await emitCommunitySignal(
      post.scopeType,
      post.authorId,
      post.groupId,
      post.classId,
      'community:post',
      { postId: post.id, action: 'deleted' }
    );

    res.json({ deletedId: post.id });
  } catch (error) {
    console.error('DELETE /community/posts/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la publicación.' });
  }
});

router.post('/posts/:id/react', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const reactionType = String(req.body.reactionType || '').toUpperCase();
    if (!VALID_REACTIONS.has(reactionType)) {
      return res.status(400).json({ error: 'Tipo de reacción no válido.' });
    }

    const [post] = await db.select().from(posts).where(eq(posts.id, req.params.id)).limit(1);
    if (!post || post.isDeleted) return res.status(404).json({ error: 'Publicación no encontrada.' });

    const ctx = await getUserContext(userId);
    if (!canUserSeePost(post, userId, ctx)) {
      return res.status(403).json({ error: 'Sin acceso a esta publicación.' });
    }

    const [existing] = await db
      .select()
      .from(postReactions)
      .where(and(eq(postReactions.postId, post.id), eq(postReactions.userId, userId)))
      .limit(1);

    let activeReaction: string | null = reactionType;

    if (existing && existing.reactionType === reactionType) {
      await db.delete(postReactions).where(eq(postReactions.id, existing.id));
      activeReaction = null;
    } else if (existing) {
      await db
        .update(postReactions)
        .set({ reactionType, updatedAt: new Date() })
        .where(eq(postReactions.id, existing.id));
    } else {
      await db
        .insert(postReactions)
        .values({ postId: post.id, userId, reactionType })
        .onConflictDoUpdate({
          target: [postReactions.postId, postReactions.userId],
          set: { reactionType, updatedAt: new Date() },
        });

      if (post.authorId !== userId) {
        const labelMap: Record<string, string> = {
          LIKE: 'Me gusta',
          LOVE: 'Me encanta',
          INTERESTING: 'Interesante',
          USEFUL: 'Útil',
        };
        await db.insert(notifications).values({
          userId: post.authorId,
          type: 'COMMUNITY_REACTION',
          title: 'Nueva reacción en tu publicación',
          body: `${req.profile!.displayName} reaccionó "${labelMap[reactionType]}" a tu publicación.`,
          linkPath: '/social',
        });
        broadcastToUser(post.authorId, { type: 'notification:new', payload: { refresh: true } });
      }
    }

    await emitCommunitySignal(
      post.scopeType,
      post.authorId,
      post.groupId,
      post.classId,
      'community:reaction',
      { postId: post.id }
    );

    res.json({ postId: post.id, myReaction: activeReaction });
  } catch (error) {
    console.error('POST /community/posts/:id/react error:', error);
    res.status(500).json({ error: 'No se pudo actualizar la reacción.' });
  }
});

router.post('/posts/:id/comments', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const content = String(req.body.content || '').trim();
    const parentCommentId = req.body.parentCommentId ? String(req.body.parentCommentId) : null;

    if (!content) return res.status(400).json({ error: 'El comentario no puede estar vacío.' });
    if (content.length > 1500) return res.status(400).json({ error: 'Comentario demasiado largo.' });

    const [post] = await db.select().from(posts).where(eq(posts.id, req.params.id)).limit(1);
    if (!post || post.isDeleted) return res.status(404).json({ error: 'Publicación no encontrada.' });

    const ctx = await getUserContext(userId);
    if (!canUserSeePost(post, userId, ctx)) {
      return res.status(403).json({ error: 'Sin acceso a esta publicación.' });
    }

    let parentAuthorId: string | null = null;
    if (parentCommentId) {
      const [parent] = await db
        .select()
        .from(postComments)
        .where(and(eq(postComments.id, parentCommentId), eq(postComments.postId, post.id)))
        .limit(1);
      if (!parent) return res.status(404).json({ error: 'Comentario padre no encontrado.' });
      parentAuthorId = parent.authorId;
    }

    const [created] = await db
      .insert(postComments)
      .values({ postId: post.id, authorId: userId, parentCommentId, content })
      .returning();

    const notifyTargets = new Set<string>();
    if (post.authorId !== userId) notifyTargets.add(post.authorId);
    if (parentAuthorId && parentAuthorId !== userId) notifyTargets.add(parentAuthorId);

    if (notifyTargets.size > 0) {
      await db.insert(notifications).values(
        Array.from(notifyTargets).map((uid) => ({
          userId: uid,
          type: 'COMMUNITY_COMMENT',
          title: parentCommentId ? 'Respuesta a tu comentario' : 'Nuevo comentario en tu publicación',
          body: `${req.profile!.displayName}: ${content.slice(0, 90)}`,
          linkPath: '/social',
        }))
      );
      broadcastToUsers(Array.from(notifyTargets), {
        type: 'notification:new',
        payload: { refresh: true },
      });
    }

    await emitCommunitySignal(
      post.scopeType,
      post.authorId,
      post.groupId,
      post.classId,
      'community:comment',
      { postId: post.id, commentId: created.id }
    );

    res.status(201).json({ comment: created });
  } catch (error) {
    console.error('POST /community/posts/:id/comments error:', error);
    res.status(500).json({ error: 'No se pudo publicar el comentario.' });
  }
});

router.patch('/comments/:commentId', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const content = String(req.body.content || '').trim();
    if (!content) return res.status(400).json({ error: 'El comentario no puede quedar vacío.' });

    const [existing] = await db
      .select()
      .from(postComments)
      .where(and(eq(postComments.id, req.params.commentId), eq(postComments.authorId, userId)))
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Comentario no encontrado o sin permisos.' });

    const [updated] = await db
      .update(postComments)
      .set({ content, isEdited: true, updatedAt: new Date() })
      .where(eq(postComments.id, existing.id))
      .returning();

    const [post] = await db.select().from(posts).where(eq(posts.id, existing.postId)).limit(1);
    if (post) {
      await emitCommunitySignal(
        post.scopeType,
        post.authorId,
        post.groupId,
        post.classId,
        'community:comment',
        { postId: post.id, commentId: updated.id }
      );
    }

    res.json({ comment: updated });
  } catch (error) {
    console.error('PATCH /community/comments/:commentId error:', error);
    res.status(500).json({ error: 'No se pudo editar el comentario.' });
  }
});

router.delete('/comments/:commentId', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const isStaff = isStaffRole(req.profile!.role);

    const [existing] = await db
      .select()
      .from(postComments)
      .where(eq(postComments.id, req.params.commentId))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Comentario no encontrado.' });

    if (existing.authorId !== userId && !isStaff) {
      return res.status(403).json({ error: 'No puedes eliminar este comentario.' });
    }

    await db.delete(postComments).where(eq(postComments.id, existing.id));

    if (existing.authorId !== userId && isStaff) {
      await db.insert(moderationActions).values({
        moderatorId: userId,
        targetUserId: existing.authorId,
        actionType: 'DELETE_COMMENT',
        reason: 'Moderación de comentario en comunidad',
      });
    }

    const [post] = await db.select().from(posts).where(eq(posts.id, existing.postId)).limit(1);
    if (post) {
      await emitCommunitySignal(
        post.scopeType,
        post.authorId,
        post.groupId,
        post.classId,
        'community:comment',
        { postId: post.id, commentId: existing.id }
      );
    }

    res.json({ deletedId: existing.id });
  } catch (error) {
    console.error('DELETE /community/comments/:commentId error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el comentario.' });
  }
});

// ==================== POLLS (ENCUESTAS EN GRUPOS Y CLASES) ====================
router.get('/polls', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const scopeType = req.query.scopeType ? String(req.query.scopeType).toUpperCase() : null;
    const scopeId = req.query.scopeId ? String(req.query.scopeId) : null;

    const ctx = await getUserContext(userId);
    const myGroupIds = Array.from(ctx.groupIds);
    const myClassIds = Array.from(ctx.classIds);

    if (myGroupIds.length === 0 && myClassIds.length === 0) {
      return res.json({ polls: [] });
    }

    const allPolls = await db.select().from(polls).orderBy(desc(polls.createdAt)).limit(100);
    const visiblePolls = allPolls.filter((p) => {
      const hasAccess =
        (p.scopeType === 'GROUP' && p.groupId && ctx.groupIds.has(p.groupId)) ||
        (p.scopeType === 'CLASS' && p.classId && ctx.classIds.has(p.classId));
      if (!hasAccess) return false;
      if (scopeType && p.scopeType !== scopeType) return false;
      if (scopeId) {
        return p.scopeType === 'GROUP' ? p.groupId === scopeId : p.classId === scopeId;
      }
      return true;
    });

    if (visiblePolls.length === 0) return res.json({ polls: [] });

    const pollIds = visiblePolls.map((p) => p.id);
    const [optionRows, voteRows] = await Promise.all([
      db
        .select()
        .from(pollOptions)
        .where(inArray(pollOptions.pollId, pollIds))
        .orderBy(asc(pollOptions.position)),
      db.select().from(pollVotes).where(inArray(pollVotes.pollId, pollIds)),
    ]);

    const userIdsToLoad = Array.from(
      new Set([
        ...visiblePolls.map((p) => p.authorId),
        ...voteRows.map((v) => v.userId),
      ])
    );
    const groupIdsToLoad = Array.from(
      new Set(visiblePolls.map((p) => p.groupId).filter(Boolean) as string[])
    );
    const classIdsToLoad = Array.from(
      new Set(visiblePolls.map((p) => p.classId).filter(Boolean) as string[])
    );

    const [profileRows, groupRows, classRows] = await Promise.all([
      userIdsToLoad.length > 0
        ? db
            .select({
              id: profiles.id,
              displayName: profiles.displayName,
              username: profiles.username,
              avatarUrl: profiles.avatarUrl,
            })
            .from(profiles)
            .where(inArray(profiles.id, userIdsToLoad))
        : [],
      groupIdsToLoad.length > 0
        ? db.select({ id: studyGroups.id, name: studyGroups.name }).from(studyGroups).where(inArray(studyGroups.id, groupIdsToLoad))
        : [],
      classIdsToLoad.length > 0
        ? db.select({ id: classes.id, name: classes.name }).from(classes).where(inArray(classes.id, classIdsToLoad))
        : [],
    ]);

    const profileMap = new Map(profileRows.map((p) => [p.id, p]));
    const groupMap = new Map(groupRows.map((g) => [g.id, g.name]));
    const classMap = new Map(classRows.map((c) => [c.id, c.name]));

    const nowMs = Date.now();
    const enriched = visiblePolls.map((p) => {
      const pOptions = optionRows.filter((o) => o.pollId === p.id);
      const pVotes = voteRows.filter((v) => v.pollId === p.id);
      const distinctVoters = new Set(pVotes.map((v) => v.userId));
      const myVotes = pVotes.filter((v) => v.userId === userId).map((v) => v.optionId);
      const effectiveClosed =
        p.isClosed || (p.closesAt !== null && new Date(p.closesAt).getTime() <= nowMs);

      return {
        ...p,
        effectiveClosed,
        author: profileMap.get(p.authorId) || null,
        scopeName:
          p.scopeType === 'GROUP'
            ? p.groupId
              ? groupMap.get(p.groupId) || null
              : null
            : p.classId
            ? classMap.get(p.classId) || null
            : null,
        participantCount: distinctVoters.size,
        totalVotes: pVotes.length,
        myVotes,
        options: pOptions.map((opt) => {
          const optVotes = pVotes.filter((v) => v.optionId === opt.id);
          return {
            id: opt.id,
            label: opt.label,
            votesCount: optVotes.length,
            percentage:
              pVotes.length > 0 ? Math.round((optVotes.length / pVotes.length) * 100) : 0,
            voters: p.isAnonymous
              ? []
              : optVotes.map((v) => profileMap.get(v.userId)).filter(Boolean),
          };
        }),
      };
    });

    res.json({ polls: enriched });
  } catch (error) {
    console.error('GET /community/polls error:', error);
    res.status(500).json({ error: 'No se pudieron cargar las encuestas.' });
  }
});

router.post('/polls', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const scopeType = String(req.body.scopeType || '').toUpperCase();
    const groupId = req.body.groupId ? String(req.body.groupId) : null;
    const classId = req.body.classId ? String(req.body.classId) : null;
    const question = String(req.body.question || '').trim();
    const isAnonymous = Boolean(req.body.isAnonymous);
    const allowMultiple = Boolean(req.body.allowMultiple);
    const closesAt = req.body.closesAt ? new Date(req.body.closesAt) : null;
    const rawOptions: string[] = Array.isArray(req.body.options)
      ? req.body.options.map((o: unknown) => String(o).trim()).filter(Boolean)
      : [];

    if (!['GROUP', 'CLASS'].includes(scopeType)) {
      return res.status(400).json({ error: 'Las encuestas pertenecen a un grupo o clase.' });
    }
    if (!question) return res.status(400).json({ error: 'La pregunta es obligatoria.' });
    if (rawOptions.length < 2 || rawOptions.length > 10) {
      return res.status(400).json({ error: 'Añade entre 2 y 10 opciones de respuesta.' });
    }

    let memberIds: string[] = [];
    if (scopeType === 'GROUP') {
      if (!groupId) return res.status(400).json({ error: 'Grupo requerido.' });
      const mems = await db
        .select({ userId: groupMembers.userId })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, groupId));
      if (!mems.some((m) => m.userId === userId)) {
        return res.status(403).json({ error: 'No perteneces a este grupo.' });
      }
      memberIds = mems.map((m) => m.userId);
    } else {
      if (!classId) return res.status(400).json({ error: 'Clase requerida.' });
      const mems = await db
        .select({ userId: classMembers.userId })
        .from(classMembers)
        .where(eq(classMembers.classId, classId));
      if (!mems.some((m) => m.userId === userId)) {
        return res.status(403).json({ error: 'No perteneces a esta clase.' });
      }
      memberIds = mems.map((m) => m.userId);
    }

    const created = await db.transaction(async (tx) => {
      const [poll] = await tx
        .insert(polls)
        .values({
          authorId: userId,
          scopeType,
          groupId: scopeType === 'GROUP' ? groupId : null,
          classId: scopeType === 'CLASS' ? classId : null,
          question,
          isAnonymous,
          allowMultiple,
          closesAt: closesAt && !isNaN(closesAt.getTime()) ? closesAt : null,
        })
        .returning();

      await tx.insert(pollOptions).values(
        rawOptions.map((label, idx) => ({
          pollId: poll.id,
          label,
          position: idx,
        }))
      );

      return poll;
    });

    const otherMembers = memberIds.filter((id) => id !== userId);
    if (otherMembers.length > 0) {
      await db.insert(notifications).values(
        otherMembers.map((uid) => ({
          userId: uid,
          type: 'POLL_CREATED',
          title: 'Nueva encuesta en tu comunidad',
          body: `${req.profile!.displayName} ha creado: "${question.slice(0, 80)}"`,
          linkPath: scopeType === 'GROUP' ? '/social' : '/classes',
        }))
      );
      broadcastToUsers(otherMembers, { type: 'notification:new', payload: { refresh: true } });
    }
    broadcastToUsers(memberIds, { type: 'community:poll', payload: { pollId: created.id } });

    res.status(201).json({ poll: created });
  } catch (error) {
    console.error('POST /community/polls error:', error);
    res.status(500).json({ error: 'No se pudo crear la encuesta.' });
  }
});

router.post('/polls/:id/vote', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const optionIds: string[] = Array.isArray(req.body.optionIds)
      ? Array.from(new Set(req.body.optionIds.map(String).filter(Boolean)))
      : req.body.optionId
      ? [String(req.body.optionId)]
      : [];

    if (optionIds.length === 0) {
      return res.status(400).json({ error: 'Selecciona al menos una opción.' });
    }

    const result = await db.transaction(async (tx) => {
      const [poll] = await tx.select().from(polls).where(eq(polls.id, req.params.id)).limit(1);
      if (!poll) return { status: 404, error: 'Encuesta no encontrada.' };

      const isMember =
        poll.scopeType === 'GROUP' && poll.groupId
          ? (
              await tx
                .select()
                .from(groupMembers)
                .where(and(eq(groupMembers.groupId, poll.groupId), eq(groupMembers.userId, userId)))
                .limit(1)
            ).length > 0
          : poll.scopeType === 'CLASS' && poll.classId
          ? (
              await tx
                .select()
                .from(classMembers)
                .where(and(eq(classMembers.classId, poll.classId), eq(classMembers.userId, userId)))
                .limit(1)
            ).length > 0
          : false;

      if (!isMember) return { status: 403, error: 'No perteneces a este grupo o clase.' };
      if (poll.isClosed || (poll.closesAt && new Date(poll.closesAt).getTime() <= Date.now())) {
        return { status: 400, error: 'Esta encuesta ya está cerrada.' };
      }

      if (!poll.allowMultiple && optionIds.length > 1) {
        return { status: 400, error: 'Esta encuesta solo permite elegir una opción.' };
      }

      const validOptions = await tx
        .select({ id: pollOptions.id })
        .from(pollOptions)
        .where(and(eq(pollOptions.pollId, poll.id), inArray(pollOptions.id, optionIds)));
      if (validOptions.length !== optionIds.length) {
        return { status: 400, error: 'Alguna opción seleccionada no pertenece a la encuesta.' };
      }

      const existingVotes = await tx
        .select()
        .from(pollVotes)
        .where(and(eq(pollVotes.pollId, poll.id), eq(pollVotes.userId, userId)));

      if (!poll.allowMultiple && existingVotes.length > 0) {
        return { status: 409, error: 'Ya has registrado tu voto en esta encuesta.' };
      }

      if (poll.allowMultiple) {
        await tx
          .delete(pollVotes)
          .where(and(eq(pollVotes.pollId, poll.id), eq(pollVotes.userId, userId)));
      }

      await tx.insert(pollVotes).values(
        optionIds.map((optionId) => ({
          pollId: poll.id,
          optionId,
          userId,
        }))
      );

      return { poll };
    });

    if ('error' in result) {
      return res.status(result.status || 400).json({ error: result.error });
    }

    await emitCommunitySignal(
      result.poll.scopeType,
      result.poll.authorId,
      result.poll.groupId,
      result.poll.classId,
      'community:poll',
      { pollId: result.poll.id }
    );

    res.json({ ok: true });
  } catch (error) {
    console.error('POST /community/polls/:id/vote error:', error);
    res.status(500).json({ error: 'No se pudo registrar tu voto.' });
  }
});

router.patch('/polls/:id/close', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [poll] = await db.select().from(polls).where(eq(polls.id, req.params.id)).limit(1);
    if (!poll) return res.status(404).json({ error: 'Encuesta no encontrada.' });

    let isAdmin = poll.authorId === userId || isAdminRole(req.profile!.role);
    if (!isAdmin && poll.scopeType === 'GROUP' && poll.groupId) {
      const [m] = await db
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, poll.groupId), eq(groupMembers.userId, userId)))
        .limit(1);
      isAdmin = m?.role === 'OWNER' || m?.role === 'ADMIN';
    }
    if (!isAdmin && poll.scopeType === 'CLASS' && poll.classId) {
      const [m] = await db
        .select()
        .from(classMembers)
        .where(and(eq(classMembers.classId, poll.classId), eq(classMembers.userId, userId)))
        .limit(1);
      isAdmin = m?.role === 'OWNER' || m?.role === 'ADMIN';
    }

    if (!isAdmin) return res.status(403).json({ error: 'Sin permisos para cerrar esta encuesta.' });

    const [updated] = await db
      .update(polls)
      .set({ isClosed: true, updatedAt: new Date() })
      .where(eq(polls.id, poll.id))
      .returning();

    await emitCommunitySignal(
      poll.scopeType,
      poll.authorId,
      poll.groupId,
      poll.classId,
      'community:poll',
      { pollId: poll.id }
    );

    res.json({ poll: updated });
  } catch (error) {
    console.error('PATCH /community/polls/:id/close error:', error);
    res.status(500).json({ error: 'No se pudo cerrar la encuesta.' });
  }
});

router.delete('/polls/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [poll] = await db.select().from(polls).where(eq(polls.id, req.params.id)).limit(1);
    if (!poll) return res.status(404).json({ error: 'Encuesta no encontrada.' });

    if (poll.authorId !== userId && !isAdminRole(req.profile!.role)) {
      return res.status(403).json({ error: 'Solo el autor puede eliminar esta encuesta.' });
    }

    await db.delete(polls).where(eq(polls.id, poll.id));
    await emitCommunitySignal(
      poll.scopeType,
      poll.authorId,
      poll.groupId,
      poll.classId,
      'community:poll',
      { pollId: poll.id }
    );
    res.json({ deletedId: poll.id });
  } catch (error) {
    console.error('DELETE /community/polls/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar la encuesta.' });
  }
});

// ==================== COMMUNITY EVENTS ====================
router.get('/events', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const scopeType = req.query.scopeType ? String(req.query.scopeType).toUpperCase() : null;
    const scopeId = req.query.scopeId ? String(req.query.scopeId) : null;

    const ctx = await getUserContext(userId);
    const allEvents = await db
      .select()
      .from(communityEvents)
      .orderBy(asc(communityEvents.startsAt))
      .limit(100);

    const visibleEvents = allEvents.filter((ev) => {
      if (ctx.blockedIds.has(ev.creatorId)) return false;
      const access =
        ev.creatorId === userId ||
        ev.scopeType === 'GLOBAL' ||
        (ev.scopeType === 'FRIENDS' && ctx.friendIds.has(ev.creatorId)) ||
        (ev.scopeType === 'GROUP' && Boolean(ev.groupId && ctx.groupIds.has(ev.groupId))) ||
        (ev.scopeType === 'CLASS' && Boolean(ev.classId && ctx.classIds.has(ev.classId)));
      if (!access) return false;
      if (scopeType && ev.scopeType !== scopeType) return false;
      if (scopeId) {
        return ev.scopeType === 'GROUP' ? ev.groupId === scopeId : ev.classId === scopeId;
      }
      return true;
    });

    if (visibleEvents.length === 0) return res.json({ events: [] });

    const eventIds = visibleEvents.map((e) => e.id);
    const participants = await db
      .select()
      .from(communityEventParticipants)
      .where(inArray(communityEventParticipants.eventId, eventIds));

    const userIdsToLoad = Array.from(
      new Set([...visibleEvents.map((e) => e.creatorId), ...participants.map((p) => p.userId)])
    );
    const groupIdsToLoad = Array.from(
      new Set(visibleEvents.map((e) => e.groupId).filter(Boolean) as string[])
    );
    const classIdsToLoad = Array.from(
      new Set(visibleEvents.map((e) => e.classId).filter(Boolean) as string[])
    );

    const [profileRows, groupRows, classRows, eventCreatorRanks] = await Promise.all([
      userIdsToLoad.length > 0
        ? db
            .select({
              id: profiles.id,
              displayName: profiles.displayName,
              username: profiles.username,
              avatarUrl: profiles.avatarUrl,
            })
            .from(profiles)
            .where(inArray(profiles.id, userIdsToLoad))
        : [],
      groupIdsToLoad.length > 0
        ? db.select({ id: studyGroups.id, name: studyGroups.name }).from(studyGroups).where(inArray(studyGroups.id, groupIdsToLoad))
        : [],
      classIdsToLoad.length > 0
        ? db.select({ id: classes.id, name: classes.name }).from(classes).where(inArray(classes.id, classIdsToLoad))
        : [],
      getActiveCreatorRankMap(userIdsToLoad),
    ]);

    const profileMap = new Map(
      profileRows.map((p) => [p.id, { ...p, creatorRank: eventCreatorRanks.get(p.id) ?? null }])
    );
    const groupMap = new Map(groupRows.map((g) => [g.id, g.name]));
    const classMap = new Map(classRows.map((c) => [c.id, c.name]));

    const enriched = visibleEvents.map((ev) => {
      const evParts = participants.filter((p) => p.eventId === ev.id);
      const myPart = evParts.find((p) => p.userId === userId);
      const goingParts = evParts
        .filter((p) => p.status === 'GOING')
        .map((p) => ({ userId: p.userId, status: p.status, user: profileMap.get(p.userId) || null }));
      const maybeCount = evParts.filter((p) => p.status === 'MAYBE').length;

      return {
        ...ev,
        creator: profileMap.get(ev.creatorId) || null,
        scopeName:
          ev.scopeType === 'GLOBAL'
            ? 'Creator Program · Comunidad'
            : ev.scopeType === 'GROUP'
            ? ev.groupId
              ? groupMap.get(ev.groupId) || null
              : null
            : ev.scopeType === 'CLASS'
            ? ev.classId
              ? classMap.get(ev.classId) || null
              : null
            : 'Amigos',
        myStatus: myPart?.status || null,
        goingCount: goingParts.length,
        maybeCount,
        participants: goingParts,
      };
    });

    res.json({ events: enriched });
  } catch (error) {
    console.error('GET /community/events error:', error);
    res.status(500).json({ error: 'No se pudieron cargar los eventos.' });
  }
});

router.post('/events', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const scopeType = String(req.body.scopeType || 'FRIENDS').toUpperCase();
    const groupId = req.body.groupId ? String(req.body.groupId) : null;
    const classId = req.body.classId ? String(req.body.classId) : null;
    const title = String(req.body.title || '').trim();
    const description = String(req.body.description || '').trim();
    const location = String(req.body.location || '').trim();
    const imageUrl = req.body.imageUrl ? String(req.body.imageUrl) : null;
    const startsAt = req.body.startsAt ? new Date(req.body.startsAt) : null;
    const endsAt = req.body.endsAt ? new Date(req.body.endsAt) : null;

    if (!['FRIENDS', 'GROUP', 'CLASS'].includes(scopeType)) {
      return res.status(400).json({ error: 'Ámbito de evento no válido.' });
    }
    if (!title || !startsAt || isNaN(startsAt.getTime())) {
      return res.status(400).json({ error: 'El nombre y la fecha del evento son obligatorios.' });
    }

    let notifyTargets: string[] = [];
    if (scopeType === 'GROUP') {
      if (!groupId) return res.status(400).json({ error: 'Grupo requerido.' });
      const mems = await db
        .select({ userId: groupMembers.userId })
        .from(groupMembers)
        .where(eq(groupMembers.groupId, groupId));
      if (!mems.some((m) => m.userId === userId)) {
        return res.status(403).json({ error: 'No perteneces a ese grupo.' });
      }
      notifyTargets = mems.map((m) => m.userId).filter((id) => id !== userId);
    } else if (scopeType === 'CLASS') {
      if (!classId) return res.status(400).json({ error: 'Clase requerida.' });
      const mems = await db
        .select({ userId: classMembers.userId })
        .from(classMembers)
        .where(eq(classMembers.classId, classId));
      if (!mems.some((m) => m.userId === userId)) {
        return res.status(403).json({ error: 'No perteneces a esa clase.' });
      }
      notifyTargets = mems.map((m) => m.userId).filter((id) => id !== userId);
    } else {
      const ctx = await getUserContext(userId);
      notifyTargets = Array.from(ctx.friendIds);
    }

    const created = await db.transaction(async (tx) => {
      const [ev] = await tx
        .insert(communityEvents)
        .values({
          creatorId: userId,
          scopeType,
          groupId: scopeType === 'GROUP' ? groupId : null,
          classId: scopeType === 'CLASS' ? classId : null,
          title,
          description,
          startsAt,
          endsAt: endsAt && !isNaN(endsAt.getTime()) ? endsAt : null,
          location,
          imageUrl,
        })
        .returning();

      await tx.insert(communityEventParticipants).values({
        eventId: ev.id,
        userId,
        status: 'GOING',
      });

      return ev;
    });

    if (notifyTargets.length > 0) {
      await db.insert(notifications).values(
        notifyTargets.map((uid) => ({
          userId: uid,
          type: 'EVENT_CREATED',
          title: `Nuevo evento: ${created.title}`,
          body: `${req.profile!.displayName} te ha invitado el ${new Date(created.startsAt).toLocaleDateString('es-ES')}.`,
          linkPath: scopeType === 'CLASS' ? '/classes' : '/social',
        }))
      );
      broadcastToUsers(notifyTargets, { type: 'notification:new', payload: { refresh: true } });
    }

    res.status(201).json({ event: created });
  } catch (error) {
    console.error('POST /community/events error:', error);
    res.status(500).json({ error: 'No se pudo crear el evento.' });
  }
});

router.patch('/events/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [existing] = await db
      .select()
      .from(communityEvents)
      .where(eq(communityEvents.id, req.params.id))
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Evento no encontrado.' });
    if (existing.creatorId !== userId && !isAdminRole(req.profile!.role)) {
      return res.status(403).json({ error: 'Solo el creador puede editar este evento.' });
    }

    const [updated] = await db
      .update(communityEvents)
      .set({
        ...(req.body.title !== undefined ? { title: String(req.body.title).trim() } : {}),
        ...(req.body.description !== undefined ? { description: String(req.body.description).trim() } : {}),
        ...(req.body.location !== undefined ? { location: String(req.body.location).trim() } : {}),
        ...(req.body.startsAt !== undefined ? { startsAt: new Date(req.body.startsAt) } : {}),
        ...(req.body.endsAt !== undefined
          ? { endsAt: req.body.endsAt ? new Date(req.body.endsAt) : null }
          : {}),
        ...(req.body.imageUrl !== undefined ? { imageUrl: req.body.imageUrl || null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(communityEvents.id, existing.id))
      .returning();

    res.json({ event: updated });
  } catch (error) {
    console.error('PATCH /community/events/:id error:', error);
    res.status(500).json({ error: 'No se pudo actualizar el evento.' });
  }
});

router.delete('/events/:id', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const isStaff = isStaffRole(req.profile!.role);
    const [existing] = await db
      .select()
      .from(communityEvents)
      .where(eq(communityEvents.id, req.params.id))
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Evento no encontrado.' });
    if (existing.creatorId !== userId && !isStaff) {
      return res.status(403).json({ error: 'Solo el creador puede eliminar este evento.' });
    }

    await db.delete(communityEvents).where(eq(communityEvents.id, existing.id));
    res.json({ deletedId: existing.id });
  } catch (error) {
    console.error('DELETE /community/events/:id error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el evento.' });
  }
});

router.post('/events/:id/rsvp', async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const status = String(req.body.status || 'GOING').toUpperCase();
    if (!['GOING', 'MAYBE', 'NOT_GOING'].includes(status)) {
      return res.status(400).json({ error: 'Estado de asistencia inválido.' });
    }

    const [ev] = await db
      .select()
      .from(communityEvents)
      .where(eq(communityEvents.id, req.params.id))
      .limit(1);
    if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });

    const ctx = await getUserContext(userId);
    const hasAccess =
      ev.creatorId === userId ||
      ev.scopeType === 'GLOBAL' ||
      (!ctx.blockedIds.has(ev.creatorId) &&
        ((ev.scopeType === 'FRIENDS' && ctx.friendIds.has(ev.creatorId)) ||
          (ev.scopeType === 'GROUP' && Boolean(ev.groupId && ctx.groupIds.has(ev.groupId))) ||
          (ev.scopeType === 'CLASS' && Boolean(ev.classId && ctx.classIds.has(ev.classId)))));

    if (!hasAccess) return res.status(403).json({ error: 'Sin acceso a este evento.' });

    if (status === 'NOT_GOING') {
      await db
        .delete(communityEventParticipants)
        .where(
          and(
            eq(communityEventParticipants.eventId, ev.id),
            eq(communityEventParticipants.userId, userId)
          )
        );
      return res.json({ status: null });
    }

    await db
      .insert(communityEventParticipants)
      .values({ eventId: ev.id, userId, status })
      .onConflictDoUpdate({
        target: [communityEventParticipants.eventId, communityEventParticipants.userId],
        set: { status, updatedAt: new Date() },
      });

    res.json({ status });
  } catch (error) {
    console.error('POST /community/events/:id/rsvp error:', error);
    res.status(500).json({ error: 'No se pudo actualizar tu asistencia.' });
  }
});

export default router;
