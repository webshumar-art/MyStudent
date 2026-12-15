import { Router } from 'express';
import { and, eq, like } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classMembers,
  exchangeResources,
  friendships,
  groupMembers,
  noteShares,
  notes,
  portfolioItems,
  portfolioLinks,
  portfolioProjects,
  portfolios,
  posts,
  sharedLinks,
  studyRoomMaterials,
  studyRoomMembers,
  uploadedFiles,
  userBlocks,
} from '../db/schema.ts';
import { getOrCreateProfile, isAdminRole, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { verifySignedFileToken } from '../services/growth.ts';
import { verifySupabaseToken } from '../services/supabase-admin.ts';

const router = Router();

const ALLOWED_BUCKETS = new Set(['avatars', 'groups', 'notes', 'portfolio', 'resource_exchange']);
const ALLOWED_MIME_TYPES: Record<string, string[]> = {
  avatars: ['image/png', 'image/jpeg', 'image/webp'],
  groups: ['image/png', 'image/jpeg', 'image/webp'],
  notes: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'text/markdown'],
  portfolio: [
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf',
    'text/plain',
    'text/markdown',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ],
  resource_exchange: [
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/json',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ],
};
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

router.post('/upload', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bucket = String(req.body.bucket || '');
    const fileName = String(req.body.fileName || 'archivo').slice(0, 120);
    const mimeType = String(req.body.mimeType || '');
    const dataBase64 = String(req.body.dataBase64 || '');

    if (!ALLOWED_BUCKETS.has(bucket)) {
      return res.status(400).json({ error: 'Destino de archivo no permitido.' });
    }
    if (!ALLOWED_MIME_TYPES[bucket].includes(mimeType)) {
      return res.status(400).json({ error: 'Formato de archivo no permitido.' });
    }

    const cleanBase64 = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_BYTES) {
      return res.status(400).json({ error: 'El archivo debe pesar menos de 2 MB.' });
    }

    const [created] = await db
      .insert(uploadedFiles)
      .values({
        ownerId: req.profile!.id,
        bucket,
        fileName,
        mimeType,
        sizeBytes: buffer.length,
        dataBase64: cleanBase64,
      })
      .returning({
        id: uploadedFiles.id,
        bucket: uploadedFiles.bucket,
        fileName: uploadedFiles.fileName,
        mimeType: uploadedFiles.mimeType,
        sizeBytes: uploadedFiles.sizeBytes,
      });

    res.status(201).json({
      file: created,
      url: `/api/files/${created.id}`,
    });
  } catch (error) {
    console.error('Upload file error:', error);
    res.status(500).json({ error: 'No se pudo subir el archivo.' });
  }
});

async function canAuthenticatedUserReadNoteFile(fileId: string, ownerId: string, requesterId: string) {
  // Private notes strictly belong to their owner unless explicitly shared
  if (ownerId === requesterId) return true;

  const urlPrefix = `/api/files/${fileId}%`;

  // Check if referenced by a shared note with DOWNLOAD permission (or shared link with DOWNLOAD)
  const matchingNotes = await db
    .select()
    .from(notes)
    .where(like(notes.attachmentUrl, urlPrefix));

  for (const n of matchingNotes) {
    if (n.visibility !== 'SHARED') continue;

    // Check blocks
    const [blocked] = await db
      .select()
      .from(userBlocks)
      .where(and(eq(userBlocks.blockerId, n.userId), eq(userBlocks.blockedId, requesterId)))
      .limit(1);
    if (blocked) continue;

    // Direct / group / class note_shares with DOWNLOAD permission
    const shares = await db.select().from(noteShares).where(eq(noteShares.noteId, n.id));
    for (const s of shares) {
      if (s.permission !== 'DOWNLOAD') continue;
      if (s.shareTargetType === 'USER' && s.targetId === requesterId) return true;
      if (s.shareTargetType === 'GROUP') {
        const [gm] = await db
          .select()
          .from(groupMembers)
          .where(and(eq(groupMembers.groupId, s.targetId), eq(groupMembers.userId, requesterId)))
          .limit(1);
        if (gm) return true;
      }
      if (s.shareTargetType === 'CLASS') {
        const [cm] = await db
          .select()
          .from(classMembers)
          .where(and(eq(classMembers.classId, s.targetId), eq(classMembers.userId, requesterId)))
          .limit(1);
        if (cm) return true;
      }
    }

    // Active shared_links with DOWNLOAD permission
    const activeLinks = await db
      .select()
      .from(sharedLinks)
      .where(and(eq(sharedLinks.resourceType, 'NOTE'), eq(sharedLinks.resourceId, n.id)));
    for (const lnk of activeLinks) {
      if (
        !lnk.isRevoked &&
        lnk.permission === 'DOWNLOAD' &&
        (!lnk.expiresAt || new Date(lnk.expiresAt) > new Date())
      ) {
        return true;
      }
    }
  }

  // Check if attached to a community post visible to requester
  const matchingPosts = await db
    .select()
    .from(posts)
    .where(like(posts.attachmentUrl, urlPrefix));
  for (const p of matchingPosts) {
    if (p.isDeleted) continue;
    if (p.scopeType === 'GLOBAL') return true;
    if (p.scopeType === 'FRIENDS') {
      const [fr] = await db
        .select()
        .from(friendships)
        .where(eq(friendships.status, 'ACCEPTED'))
        .limit(1);
      if (fr && ((fr.requesterId === p.authorId && fr.addresseeId === requesterId) || (fr.addresseeId === p.authorId && fr.requesterId === requesterId))) {
        return true;
      }
    }
    if (p.scopeType === 'GROUP' && p.groupId) {
      const [gm] = await db
        .select()
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, p.groupId), eq(groupMembers.userId, requesterId)))
        .limit(1);
      if (gm) return true;
    }
    if (p.scopeType === 'CLASS' && p.classId) {
      const [cm] = await db
        .select()
        .from(classMembers)
        .where(and(eq(classMembers.classId, p.classId), eq(classMembers.userId, requesterId)))
        .limit(1);
      if (cm) return true;
    }
  }

  return false;
}

router.get('/:id', async (req, res) => {
  try {
    const fileId = req.params.id;
    const [file] = await db
      .select()
      .from(uploadedFiles)
      .where(eq(uploadedFiles.id, fileId))
      .limit(1);

    if (!file) return res.status(404).send('Archivo no encontrado');

    if (file.bucket === 'notes') {
      const ft = typeof req.query.ft === 'string' ? req.query.ft : '';
      let allowed = verifySignedFileToken(fileId, ft);

      if (!allowed) {
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
          const jwt = authHeader.split('Bearer ')[1];
          const sbUser = await verifySupabaseToken(jwt);
          if (sbUser) {
            const prof = await getOrCreateProfile(
              sbUser.id,
              sbUser.email || '',
              (sbUser.user_metadata || {}) as Record<string, unknown>
            );
            allowed = await canAuthenticatedUserReadNoteFile(
              fileId,
              file.ownerId,
              prof.id
            );
          }
        }
      }

      if (!allowed) {
        return res.status(403).json({
          error: 'No tienes permiso para acceder a este archivo privado.',
        });
      }
      res.setHeader('Cache-Control', 'private, max-age=300');
    } else if (file.bucket === 'study_room_materials') {
      let allowed = false;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const jwt = authHeader.split('Bearer ')[1];
        const sbUser = await verifySupabaseToken(jwt);
        if (sbUser) {
          const prof = await getOrCreateProfile(
            sbUser.id,
            sbUser.email || '',
            (sbUser.user_metadata || {}) as Record<string, unknown>
          );
          if (isAdminRole(prof.role) || prof.id === file.ownerId) {
            allowed = true;
          } else {
            const [mat] = await db
              .select({ roomId: studyRoomMaterials.roomId })
              .from(studyRoomMaterials)
              .where(eq(studyRoomMaterials.uploadedFileId, fileId))
              .limit(1);
            if (mat) {
              const [mem] = await db
                .select({ status: studyRoomMembers.status })
                .from(studyRoomMembers)
                .where(
                  and(
                    eq(studyRoomMembers.roomId, mat.roomId),
                    eq(studyRoomMembers.userId, prof.id)
                  )
                )
                .limit(1);
              if (mem?.status === 'ACTIVE') allowed = true;
            }
          }
        }
      }
      if (!allowed) {
        return res.status(403).json({
          error: 'No tienes permiso para acceder a este archivo de sala.',
        });
      }
      res.setHeader('Cache-Control', 'private, max-age=300');
    } else if (file.bucket === 'portfolio') {
      let allowed = false;
      const pt = typeof req.query.pt === 'string' ? req.query.pt : '';
      if (pt) {
        const [lnk] = await db
          .select()
          .from(portfolioLinks)
          .where(eq(portfolioLinks.token, pt))
          .limit(1);
        if (
          lnk &&
          !lnk.isRevoked &&
          (!lnk.expiresAt || new Date(lnk.expiresAt) > new Date()) &&
          lnk.userId === file.ownerId
        ) {
          allowed = true;
        }
      }
      if (!allowed) {
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
          const jwt = authHeader.split('Bearer ')[1];
          const sbUser = await verifySupabaseToken(jwt);
          if (sbUser) {
            const prof = await getOrCreateProfile(
              sbUser.id,
              sbUser.email || '',
              (sbUser.user_metadata || {}) as Record<string, unknown>
            );
            if (isAdminRole(prof.role) || prof.id === file.ownerId) {
              allowed = true;
            }
          }
        }
      }
      if (!allowed) {
        const urlPrefix = `/api/files/${fileId}%`;
        const [port] = await db
          .select()
          .from(portfolios)
          .where(eq(portfolios.userId, file.ownerId))
          .limit(1);
        if (port && port.visibility === 'PUBLIC' && !port.publicRestrictions) {
          const [itemMatch] = await db
            .select({ id: portfolioItems.id, visibility: portfolioItems.visibility })
            .from(portfolioItems)
            .where(and(eq(portfolioItems.portfolioId, port.id), like(portfolioItems.fileUrl, urlPrefix)))
            .limit(1);
          if (itemMatch && itemMatch.visibility !== 'PRIVATE') {
            allowed = true;
          } else {
            const projMatches = await db
              .select({ visibility: portfolioProjects.visibility, coverImageUrl: portfolioProjects.coverImageUrl })
              .from(portfolioProjects)
              .where(eq(portfolioProjects.portfolioId, port.id));
            if (projMatches.some((p) => p.visibility !== 'PRIVATE' && (p.coverImageUrl || '').includes(fileId))) {
              allowed = true;
            }
          }
        }
      }
      if (!allowed) {
        return res.status(403).json({ error: 'No tienes permiso para acceder a este archivo del portfolio.' });
      }
      res.setHeader('Cache-Control', 'private, max-age=300');
    } else if (file.bucket === 'resource_exchange') {
      let allowed = false;
      const urlPrefix = `/api/files/${fileId}%`;
      const [publishedRes] = await db
        .select({ id: exchangeResources.id })
        .from(exchangeResources)
        .where(and(eq(exchangeResources.status, 'PUBLISHED'), like(exchangeResources.fileUrl, urlPrefix)))
        .limit(1);
      if (publishedRes) {
        allowed = true;
      } else {
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
          const jwt = authHeader.split('Bearer ')[1];
          const sbUser = await verifySupabaseToken(jwt);
          if (sbUser) {
            const prof = await getOrCreateProfile(
              sbUser.id,
              sbUser.email || '',
              (sbUser.user_metadata || {}) as Record<string, unknown>
            );
            if (isAdminRole(prof.role) || prof.id === file.ownerId) {
              allowed = true;
            }
          }
        }
      }
      if (!allowed) {
        return res.status(403).json({ error: 'Este recurso no está disponible para descarga.' });
      }
      res.setHeader('Cache-Control', 'private, max-age=300');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }

    const buffer = Buffer.from(file.dataBase64, 'base64');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.fileName)}"`);
    res.send(buffer);
  } catch (error) {
    console.error('Serve file error:', error);
    res.status(500).send('Error al leer el archivo');
  }
});

router.delete('/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const isAdmin = isAdminRole(req.profile!.role);
    const [deleted] = await db
      .delete(uploadedFiles)
      .where(
        isAdmin
          ? eq(uploadedFiles.id, req.params.id)
          : and(eq(uploadedFiles.id, req.params.id), eq(uploadedFiles.ownerId, req.profile!.id))
      )
      .returning({ id: uploadedFiles.id });

    if (!deleted) return res.status(404).json({ error: 'Archivo no encontrado o sin permisos.' });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    console.error('Delete file error:', error);
    res.status(500).json({ error: 'No se pudo eliminar el archivo.' });
  }
});

export default router;
