import type { Server as HttpServer } from 'http';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  partyRoomPlayers,
  partyRooms,
  profiles,
  qaRoomPlayers,
  qaRooms,
  studyRoomMembers,
  studyRooms,
} from '../db/schema.ts';
import { publishSupabaseBroadcast, verifySupabaseToken } from './supabase-admin.ts';
import { isStudyRoomsSchemaReady } from './studyRooms/studyRoomsSchema.ts';
import { isPartySchemaReady } from './party/partySchema.ts';
import { getPartyRuntimeBundle, getUserActivePartySanctions } from './party/partyRuntime.ts';
import { handleRealtimeDrawStroke } from './party/PartyService.ts';

import { recordAdminAudit } from './audit.ts';
import { recordUserActivity } from './activityHistory.ts';

interface AuthedSocket extends WebSocket {
  profileId?: string;
  displayName?: string;
  role?: string;
  joinedRooms?: Set<string>;
  voiceRooms?: Set<string>;
  watchingTargets?: Set<string>;
  subscribedPresence?: boolean;
  isAlive?: boolean;
}

export interface LiveUserPresence {
  profileId: string;
  displayName: string;
  role: string;
  route: string;
  subTab: string;
  activity: string;
  roomContext: string;
  viewportWidth: number;
  viewportHeight: number;
  connectedAt: string;
  lastPingAt: string;
  activeTabCount: number;
}

export interface LiveInspectFrame {
  targetUserId: string;
  html: string;
  route: string;
  subTab: string;
  activity: string;
  roomContext: string;
  scrollY: number;
  scrollHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  darkMode: boolean;
  ts: string;
}

export interface LiveInspectPointer {
  targetUserId: string;
  xPct: number;
  yPct: number;
  clicking: boolean;
  pointerType: 'mouse' | 'touch';
  ts: string;
}

const userSockets = new Map<string, Set<AuthedSocket>>();
const roomSockets = new Map<string, Set<AuthedSocket>>();
const roomVoicePeers = new Map<
  string,
  Map<string, { displayName: string; muted: boolean; speaking: boolean }>
>();
const livePresenceByUser = new Map<string, LiveUserPresence>();
const lastDbPersistByUser = new Map<string, number>();
const adminPresenceSubscribers = new Set<AuthedSocket>();
const inspectWatchersByTarget = new Map<string, Set<AuthedSocket>>();
const latestInspectFrameByTarget = new Map<string, LiveInspectFrame>();
const inspectConsentByTarget = new Map<
  string,
  { requestId: string; adminId: string; adminName: string; granted: boolean; ts: number }
>();

function isAdminInspectorRole(role?: string): boolean {
  return role === 'SUPERADMIN' || role === 'ADMIN';
}

function isStaffWatcherRole(role?: string): boolean {
  return role === 'SUPERADMIN' || role === 'ADMIN' || role === 'MODERATOR';
}

function sanitizeMirrorHtmlServer(raw: string): string {
  return String(raw || '')
    .slice(0, 260_000)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '<div data-mystudent-hidden="iframe"></div>')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, 'blocked:');
}

async function persistUserPresenceToDb(
  profileId: string,
  fields: {
    lastSeenAt: Date;
    lastActiveAt?: Date;
    lastRoute?: string;
    lastSubTab?: string;
    currentActivity?: string;
  }
) {
  try {
    await db
      .update(profiles)
      .set({
        lastSeenAt: fields.lastSeenAt,
        ...(fields.lastActiveAt ? { lastActiveAt: fields.lastActiveAt } : {}),
        ...(fields.lastRoute !== undefined ? { lastRoute: fields.lastRoute.slice(0, 64) } : {}),
        ...(fields.lastSubTab !== undefined ? { lastSubTab: fields.lastSubTab.slice(0, 64) } : {}),
        ...(fields.currentActivity !== undefined
          ? { currentActivity: fields.currentActivity.slice(0, 140) }
          : {}),
      })
      .where(eq(profiles.id, profileId));
  } catch {
    // Column may not exist prior to migration 0026; keep in-memory presence healthy
    try {
      await db
        .update(profiles)
        .set({ lastActiveAt: fields.lastSeenAt })
        .where(eq(profiles.id, profileId));
    } catch {
      // ignore offline DB
    }
  }
}

export function broadcastToAdminPresenceWatchers(event: { type: string; payload: unknown }) {
  if (adminPresenceSubscribers.size === 0) return;
  const serialized = JSON.stringify(event);
  for (const sock of adminPresenceSubscribers) {
    if (sock.readyState === WebSocket.OPEN && isStaffWatcherRole(sock.role)) {
      sock.send(serialized);
    }
  }
}

function stopWatchingTarget(adminSock: AuthedSocket, targetUserId: string) {
  adminSock.watchingTargets?.delete(targetUserId);
  const watchers = inspectWatchersByTarget.get(targetUserId);
  if (watchers) {
    watchers.delete(adminSock);
    if (watchers.size === 0) {
      inspectWatchersByTarget.delete(targetUserId);
      latestInspectFrameByTarget.delete(targetUserId);
      inspectConsentByTarget.delete(targetUserId);
      const targetSockets = userSockets.get(targetUserId);
      if (targetSockets) {
        for (const s of targetSockets) {
          safeSend(s, { type: 'inspect:stop', payload: {} });
        }
      }
    }
  }
}

function safeSend(sock: WebSocket, data: unknown) {
  if (sock.readyState === WebSocket.OPEN) {
    sock.send(typeof data === 'string' ? data : JSON.stringify(data));
  }
}

async function verifyActiveRoomMember(
  roomId: string,
  profileId: string
): Promise<{ ok: boolean; allowVoice: boolean; voiceMutedByMod: boolean; role: string }> {
  if (!roomId || !profileId) {
    return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'MEMBER' };
  }

  if (roomId.startsWith('party:')) {
    const rawPartyId = roomId.slice(6);
    const partyReady = await isPartySchemaReady();
    if (!partyReady || !rawPartyId) {
      return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'PLAYER' };
    }
    const [bundle, sanctions] = await Promise.all([
      getPartyRuntimeBundle(),
      getUserActivePartySanctions(profileId),
    ]);
    if (bundle.global.maintenanceMode) {
      return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'PLAYER' };
    }
    if (sanctions.some((s) => s.sanctionType === 'PARTY_SUSPENSION')) {
      return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'PLAYER' };
    }
    const hasVoiceSanction = sanctions.some((s) => s.sanctionType === 'VOICE_MUTE');
    const [pRoom] = await db
      .select({ id: partyRooms.id, status: partyRooms.status, voiceEnabled: partyRooms.voiceEnabled })
      .from(partyRooms)
      .where(eq(partyRooms.id, rawPartyId))
      .limit(1);
    if (!pRoom || pRoom.status === 'CLOSED') {
      return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'PLAYER' };
    }
    const [pMember] = await db
      .select({
        status: partyRoomPlayers.status,
        role: partyRoomPlayers.role,
        mutedByMod: partyRoomPlayers.mutedByMod,
      })
      .from(partyRoomPlayers)
      .where(
        and(
          eq(partyRoomPlayers.roomId, rawPartyId),
          eq(partyRoomPlayers.userId, profileId),
          inArray(partyRoomPlayers.status, ['ACTIVE', 'DISCONNECTED'])
        )
      )
      .limit(1);
    if (!pMember) {
      return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'PLAYER' };
    }
    return {
      ok: true,
      allowVoice:
        bundle.global.voiceEnabled && pRoom.voiceEnabled && pMember.role !== 'SPECTATOR',
      voiceMutedByMod: pMember.mutedByMod || hasVoiceSanction,
      role: pMember.role,
    };
  }

  if (roomId.startsWith('quiz-arena:')) {
    const rawQaId = roomId.slice(11);
    if (!rawQaId) {
      return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'PLAYER' };
    }
    const [qaRoom] = await db
      .select({ id: qaRooms.id, status: qaRooms.status })
      .from(qaRooms)
      .where(eq(qaRooms.id, rawQaId))
      .limit(1);
    if (!qaRoom || qaRoom.status === 'CANCELLED' || qaRoom.status === 'ENDED') {
      return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'PLAYER' };
    }
    const [qaMember] = await db
      .select({ status: qaRoomPlayers.status, isHost: qaRoomPlayers.isHost })
      .from(qaRoomPlayers)
      .where(
        and(
          eq(qaRoomPlayers.roomId, rawQaId),
          eq(qaRoomPlayers.userId, profileId),
          inArray(qaRoomPlayers.status, ['ACTIVE', 'DISCONNECTED', 'ELIMINATED'])
        )
      )
      .limit(1);
    if (!qaMember) {
      return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'PLAYER' };
    }
    return {
      ok: true,
      allowVoice: false,
      voiceMutedByMod: false,
      role: qaMember.isHost ? 'HOST' : 'PLAYER',
    };
  }

  const ready = await isStudyRoomsSchemaReady();
  if (!ready) {
    return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'MEMBER' };
  }
  const [room] = await db
    .select({ id: studyRooms.id, status: studyRooms.status, allowVoice: studyRooms.allowVoice })
    .from(studyRooms)
    .where(eq(studyRooms.id, roomId))
    .limit(1);
  if (!room || room.status === 'DISABLED') {
    return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'MEMBER' };
  }
  const [member] = await db
    .select({
      status: studyRoomMembers.status,
      role: studyRoomMembers.role,
      voiceMutedByMod: studyRoomMembers.voiceMutedByMod,
    })
    .from(studyRoomMembers)
    .where(and(eq(studyRoomMembers.roomId, roomId), eq(studyRoomMembers.userId, profileId)))
    .limit(1);
  if (!member || member.status !== 'ACTIVE') {
    return { ok: false, allowVoice: false, voiceMutedByMod: false, role: 'MEMBER' };
  }
  return {
    ok: true,
    allowVoice: room.allowVoice,
    voiceMutedByMod: member.voiceMutedByMod,
    role: member.role,
  };
}

function sendToRoomSockets(
  roomId: string,
  event: { type: string; payload: unknown },
  opts?: { excludeSocket?: AuthedSocket; targetUserId?: string; voiceOnly?: boolean }
) {
  const sockets = roomSockets.get(roomId);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify(event);
  for (const sock of sockets) {
    if (opts?.excludeSocket && sock === opts.excludeSocket) continue;
    if (opts?.targetUserId && sock.profileId !== opts.targetUserId) continue;
    if (opts?.voiceOnly && !sock.voiceRooms?.has(roomId)) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(serialized);
    }
  }
}

function hasActiveSocketInRoom(roomId: string, profileId: string): boolean {
  const sockets = roomSockets.get(roomId);
  if (!sockets) return false;
  for (const sock of sockets) {
    if (sock.profileId === profileId && sock.readyState === WebSocket.OPEN) {
      return true;
    }
  }
  return false;
}

function hasActiveVoiceSocketInRoom(
  roomId: string,
  profileId: string,
  excludeSocket?: AuthedSocket
): boolean {
  const sockets = roomSockets.get(roomId);
  if (!sockets) return false;
  for (const sock of sockets) {
    if (excludeSocket && sock === excludeSocket) continue;
    if (
      sock.profileId === profileId &&
      sock.readyState === WebSocket.OPEN &&
      sock.voiceRooms?.has(roomId)
    ) {
      return true;
    }
  }
  return false;
}

function removeSocketFromRoom(ws: AuthedSocket, roomId: string) {
  const sockets = roomSockets.get(roomId);
  if (sockets) {
    sockets.delete(ws);
    if (sockets.size === 0) roomSockets.delete(roomId);
  }
  ws.joinedRooms?.delete(roomId);

  if (ws.voiceRooms?.has(roomId) && ws.profileId) {
    ws.voiceRooms.delete(roomId);
    if (!hasActiveVoiceSocketInRoom(roomId, ws.profileId, ws)) {
      const voiceMap = roomVoicePeers.get(roomId);
      if (voiceMap) {
        voiceMap.delete(ws.profileId);
        if (voiceMap.size === 0) roomVoicePeers.delete(roomId);
      }
      const leftEvt = {
        type: 'webrtc:peer-left',
        eventId: crypto.randomUUID(),
        payload: { roomId, userId: ws.profileId, peers: getRoomVoicePeersList(roomId) },
      };
      sendToRoomSockets(roomId, leftEvt);
      void publishSupabaseBroadcast(`mystudent-room:${roomId}`, 'mystudent_event', leftEvt);
      void publishSupabaseBroadcast(`mystudent-voice:${roomId}`, 'mystudent_event', leftEvt);
    }
  }

  if (ws.profileId) {
    broadcastToRoom(roomId, {
      type: 'room:presence',
      payload: {
        roomId,
        onlineUserIds: getRoomOnlineUserIds(roomId),
        voicePeers: getRoomVoicePeersList(roomId),
      },
    });
  }
}

export function attachWebSocketServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost:3000');
      if (url.pathname !== '/ws') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (ws: AuthedSocket, req) => {
    ws.isAlive = true;
    ws.joinedRooms = new Set();
    ws.voiceRooms = new Set();
    ws.watchingTargets = new Set();
    ws.subscribedPresence = false;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    let authResolved = false;
    let socketClosed = false;
    const pendingMessages: Array<Parameters<WebSocket['on']>[1] extends (...args: infer A) => unknown ? A[0] : unknown> = [];

    const handleSocketMessage = async (rawData: unknown) => {
      try {
        const text = typeof rawData === 'string' ? rawData : String(rawData);
        const maxLen = text.includes('"inspect:frame"') ? 340_000 : 65_536;
        if (!text || text.length > maxLen) return;
        const msg = JSON.parse(text) as { type?: string; payload?: Record<string, unknown> };
        const msgType = String(msg?.type || '');
        const payload = (msg?.payload || {}) as Record<string, unknown>;

        if (!ws.profileId) return;

        // 1. Global Presence Telemetry (sent on navigation/activity changes)
        if (msgType === 'presence:update') {
          const now = Date.now();
          const route = String(payload.route || 'dashboard').slice(0, 64);
          const subTab = String(payload.subTab || '').slice(0, 64);
          const activity = String(payload.activity || '').slice(0, 140);
          const roomContext = String(payload.roomContext || '').slice(0, 120);
          const viewportWidth = Math.min(4096, Math.max(0, Number(payload.viewportWidth || 0)));
          const viewportHeight = Math.min(4096, Math.max(0, Number(payload.viewportHeight || 0)));
          const existing = livePresenceByUser.get(ws.profileId);
          const updated: LiveUserPresence = {
            profileId: ws.profileId,
            displayName: ws.displayName || existing?.displayName || 'Estudiante',
            role: ws.role || existing?.role || 'STUDENT',
            route,
            subTab,
            activity,
            roomContext,
            viewportWidth: viewportWidth || existing?.viewportWidth || 1280,
            viewportHeight: viewportHeight || existing?.viewportHeight || 720,
            connectedAt: existing?.connectedAt || new Date(now).toISOString(),
            lastPingAt: new Date(now).toISOString(),
            activeTabCount: userSockets.get(ws.profileId)?.size || 1,
          };
          const changed =
            !existing ||
            existing.route !== route ||
            existing.subTab !== subTab ||
            existing.activity !== activity ||
            existing.roomContext !== roomContext;
          livePresenceByUser.set(ws.profileId, updated);

          const lastSaved = lastDbPersistByUser.get(ws.profileId) || 0;
          if (changed || now - lastSaved > 15_000) {
            lastDbPersistByUser.set(ws.profileId, now);
            void persistUserPresenceToDb(ws.profileId, {
              lastSeenAt: new Date(now),
              lastActiveAt: new Date(now),
              lastRoute: route,
              lastSubTab: subTab,
              currentActivity: activity,
            });
          }

          if (changed) {
            broadcastToAdminPresenceWatchers({
              type: 'admin:presence:delta',
              payload: { online: true, presence: updated },
            });
            void recordUserActivity({
              userId: ws.profileId,
              eventType: payload.activity && existing?.route === route && existing?.subTab === subTab
                ? 'ACTIVITY_HINT'
                : 'NAVIGATION',
              route,
              subTab,
              activity: activity || `Visitó ${route}`,
              roomContext,
              metadata: { viewportWidth: updated.viewportWidth, viewportHeight: updated.viewportHeight },
            });
          }
          return;
        }

        // 2. Admin Presence Radar Subscription
        if (msgType === 'admin:presence:subscribe') {
          if (!isStaffWatcherRole(ws.role)) return;
          ws.subscribedPresence = true;
          adminPresenceSubscribers.add(ws);
          safeSend(ws, {
            type: 'admin:presence:snapshot',
            payload: { onlineUsers: getLivePresenceSnapshot() },
          });
          return;
        }

        if (msgType === 'admin:presence:unsubscribe') {
          ws.subscribedPresence = false;
          adminPresenceSubscribers.delete(ws);
          return;
        }

        // 3. Admin Live Screen/State Mirror Controls (ADMIN / SUPERADMIN only) — User Consent Required
        if (msgType === 'admin:inspect:start') {
          if (!isAdminInspectorRole(ws.role)) return;
          const targetUserId = typeof payload.targetUserId === 'string' ? payload.targetUserId : '';
          if (!targetUserId) return;
          if (!inspectWatchersByTarget.has(targetUserId)) {
            inspectWatchersByTarget.set(targetUserId, new Set());
          }
          inspectWatchersByTarget.get(targetUserId)!.add(ws);
          ws.watchingTargets!.add(targetUserId);

          void recordAdminAudit({
            actorId: ws.profileId,
            actorRole: ws.role || 'ADMIN',
            action: 'ADMIN_LIVE_INSPECT_REQUEST',
            targetType: 'USER',
            targetId: targetUserId,
            metadata: { route: livePresenceByUser.get(targetUserId)?.route || null },
          });

          const targetSockets = userSockets.get(targetUserId);
          if (!targetSockets || targetSockets.size === 0) {
            safeSend(ws, {
              type: 'admin:inspect:offline',
              payload: { targetUserId },
            });
            return;
          }

          const existingConsent = inspectConsentByTarget.get(targetUserId);
          if (existingConsent && existingConsent.granted) {
            safeSend(ws, {
              type: 'admin:inspect:accepted',
              payload: { targetUserId },
            });
            const watcherIds = Array.from(inspectWatchersByTarget.get(targetUserId) || [])
              .map((s) => s.profileId)
              .filter((id): id is string => Boolean(id));
            const socketsArr = Array.from(targetSockets);
            const primaryTarget = socketsArr[socketsArr.length - 1];
            safeSend(primaryTarget, {
              type: 'inspect:start',
              payload: {
                adminId: ws.profileId,
                adminName: ws.displayName || 'Administrador',
                watcherAdminIds: watcherIds,
              },
            });
            const cached = latestInspectFrameByTarget.get(targetUserId);
            if (cached) {
              safeSend(ws, { type: 'admin:inspect:frame', payload: cached });
            }
            return;
          }

          // Request explicit user consent with visible prompt on target user's device
          const requestId = existingConsent?.requestId || crypto.randomUUID();
          const adminName = ws.displayName || 'Administrador';
          inspectConsentByTarget.set(targetUserId, {
            requestId,
            adminId: ws.profileId,
            adminName,
            granted: false,
            ts: Date.now(),
          });

          safeSend(ws, {
            type: 'admin:inspect:pending',
            payload: { targetUserId, requestId },
          });

          for (const targetSock of targetSockets) {
            safeSend(targetSock, {
              type: 'inspect:request',
              payload: {
                requestId,
                adminId: ws.profileId,
                adminName,
                requestedAt: new Date().toISOString(),
              },
            });
          }
          return;
        }

        if (msgType === 'admin:inspect:stop') {
          const targetUserId = typeof payload.targetUserId === 'string' ? payload.targetUserId : '';
          if (targetUserId) {
            stopWatchingTarget(ws, targetUserId);
          }
          return;
        }

        if (msgType === 'inspect:consent') {
          const accepted = Boolean(payload.accepted);
          const requestId = typeof payload.requestId === 'string' ? payload.requestId : '';
          const consentEntry = inspectConsentByTarget.get(ws.profileId);
          const watchers = inspectWatchersByTarget.get(ws.profileId);

          // Dismiss the consent modal on any other open tabs of the user
          const ownSockets = userSockets.get(ws.profileId);
          if (ownSockets) {
            for (const s of ownSockets) {
              safeSend(s, {
                type: 'inspect:request_resolved',
                payload: { requestId, accepted },
              });
            }
          }

          if (!accepted) {
            void recordUserActivity({
              userId: ws.profileId,
              eventType: 'SCREEN_SHARE',
              route: livePresenceByUser.get(ws.profileId)?.route || 'dashboard',
              subTab: livePresenceByUser.get(ws.profileId)?.subTab || '',
              activity: `Rechazó solicitud de pantalla compartida de ${consentEntry?.adminName || 'administración'}`,
            });
            inspectConsentByTarget.delete(ws.profileId);
            latestInspectFrameByTarget.delete(ws.profileId);
            if (watchers) {
              for (const adminSock of watchers) {
                adminSock.watchingTargets?.delete(ws.profileId);
                safeSend(adminSock, {
                  type: 'admin:inspect:rejected',
                  payload: {
                    targetUserId: ws.profileId,
                    displayName: ws.displayName || 'Usuario',
                  },
                });
              }
              inspectWatchersByTarget.delete(ws.profileId);
            }
            return;
          }

          void recordUserActivity({
            userId: ws.profileId,
            eventType: 'SCREEN_SHARE',
            route: livePresenceByUser.get(ws.profileId)?.route || 'dashboard',
            subTab: livePresenceByUser.get(ws.profileId)?.subTab || '',
            activity: `Aceptó compartir pantalla en vivo con ${consentEntry?.adminName || 'administración'}`,
          });

          if (!watchers || watchers.size === 0) {
            inspectConsentByTarget.delete(ws.profileId);
            return;
          }

          inspectConsentByTarget.set(ws.profileId, {
            requestId: requestId || consentEntry?.requestId || crypto.randomUUID(),
            adminId: consentEntry?.adminId || '',
            adminName: consentEntry?.adminName || 'Administrador',
            granted: true,
            ts: Date.now(),
          });

          const watcherIds = Array.from(watchers)
            .map((s) => s.profileId)
            .filter((id): id is string => Boolean(id));

          for (const adminSock of watchers) {
            safeSend(adminSock, {
              type: 'admin:inspect:accepted',
              payload: { targetUserId: ws.profileId },
            });
          }

          safeSend(ws, {
            type: 'inspect:start',
            payload: {
              adminId: consentEntry?.adminId || watcherIds[0] || '',
              adminName: consentEntry?.adminName || 'Administrador',
              watcherAdminIds: watcherIds,
            },
          });
          return;
        }

        if (msgType === 'inspect:stop_by_user') {
          inspectConsentByTarget.delete(ws.profileId);
          latestInspectFrameByTarget.delete(ws.profileId);
          const ownSockets = userSockets.get(ws.profileId);
          if (ownSockets) {
            for (const s of ownSockets) {
              safeSend(s, { type: 'inspect:stop', payload: {} });
            }
          }
          const watchers = inspectWatchersByTarget.get(ws.profileId);
          if (watchers) {
            for (const adminSock of watchers) {
              adminSock.watchingTargets?.delete(ws.profileId);
              safeSend(adminSock, {
                type: 'admin:inspect:ended_by_user',
                payload: {
                  targetUserId: ws.profileId,
                  displayName: ws.displayName || 'Usuario',
                },
              });
            }
            inspectWatchersByTarget.delete(ws.profileId);
          }
          return;
        }

        // 4. WebRTC 30-60 FPS Screen Video Signaling (with consent verification)
        if (msgType === 'inspect:rtc:offer') {
          const watchers = inspectWatchersByTarget.get(ws.profileId);
          const consent = inspectConsentByTarget.get(ws.profileId);
          if (!watchers || watchers.size === 0 || !consent?.granted) return;
          const targetAdminId = typeof payload.targetAdminId === 'string' ? payload.targetAdminId : '';
          for (const adminSock of watchers) {
            if (
              adminSock.readyState === WebSocket.OPEN &&
              isAdminInspectorRole(adminSock.role) &&
              (!targetAdminId || adminSock.profileId === targetAdminId)
            ) {
              safeSend(adminSock, {
                type: 'admin:inspect:rtc:offer',
                payload: {
                  targetUserId: ws.profileId,
                  sdp: payload.sdp,
                },
              });
            }
          }
          return;
        }

        if (msgType === 'inspect:rtc:answer') {
          if (!isAdminInspectorRole(ws.role)) return;
          const targetUserId = typeof payload.targetUserId === 'string' ? payload.targetUserId : '';
          const consent = inspectConsentByTarget.get(targetUserId);
          if (!targetUserId || !ws.watchingTargets?.has(targetUserId) || !consent?.granted) return;
          const targetSockets = userSockets.get(targetUserId);
          if (!targetSockets) return;
          for (const targetSock of targetSockets) {
            safeSend(targetSock, {
              type: 'inspect:rtc:answer',
              payload: {
                fromAdminId: ws.profileId,
                sdp: payload.sdp,
              },
            });
          }
          return;
        }

        if (msgType === 'inspect:rtc:ice') {
          const targetAdminId = typeof payload.targetAdminId === 'string' ? payload.targetAdminId : '';
          const targetUserId = typeof payload.targetUserId === 'string' ? payload.targetUserId : '';

          if (targetAdminId) {
            // User -> Admin ICE candidate
            const watchers = inspectWatchersByTarget.get(ws.profileId);
            const consent = inspectConsentByTarget.get(ws.profileId);
            if (!watchers || !consent?.granted) return;
            for (const adminSock of watchers) {
              if (adminSock.profileId === targetAdminId && isAdminInspectorRole(adminSock.role)) {
                safeSend(adminSock, {
                  type: 'admin:inspect:rtc:ice',
                  payload: {
                    targetUserId: ws.profileId,
                    candidate: payload.candidate,
                  },
                });
              }
            }
          } else if (targetUserId && isAdminInspectorRole(ws.role)) {
            // Admin -> User ICE candidate
            const consent = inspectConsentByTarget.get(targetUserId);
            if (!ws.watchingTargets?.has(targetUserId) || !consent?.granted) return;
            const targetSockets = userSockets.get(targetUserId);
            if (!targetSockets) return;
            for (const targetSock of targetSockets) {
              safeSend(targetSock, {
                type: 'inspect:rtc:ice',
                payload: {
                  fromAdminId: ws.profileId,
                  candidate: payload.candidate,
                },
              });
            }
          }
          return;
        }

        // 5. Target client live pointer/cursor + 60Hz scroll + deduplicated DOM fallback
        if (msgType === 'inspect:pointer') {
          const watchers = inspectWatchersByTarget.get(ws.profileId);
          const consent = inspectConsentByTarget.get(ws.profileId);
          if (!watchers || watchers.size === 0 || !consent?.granted) {
            return;
          }
          const pointer: LiveInspectPointer = {
            targetUserId: ws.profileId,
            xPct: Math.min(1, Math.max(0, Number(payload.xPct ?? 0.5))),
            yPct: Math.min(1, Math.max(0, Number(payload.yPct ?? 0.5))),
            clicking: Boolean(payload.clicking),
            pointerType: payload.pointerType === 'touch' ? 'touch' : 'mouse',
            ts: new Date().toISOString(),
          };
          const serialized = JSON.stringify({ type: 'admin:inspect:pointer', payload: pointer });
          for (const adminSock of watchers) {
            if (adminSock.readyState === WebSocket.OPEN && isAdminInspectorRole(adminSock.role)) {
              adminSock.send(serialized);
            }
          }
          return;
        }

        if (msgType === 'inspect:scroll') {
          const watchers = inspectWatchersByTarget.get(ws.profileId);
          const consent = inspectConsentByTarget.get(ws.profileId);
          if (!watchers || watchers.size === 0 || !consent?.granted) {
            return;
          }
          const scrollPayload = {
            targetUserId: ws.profileId,
            scrollY: Math.max(0, Math.round(Number(payload.scrollY || 0))),
            scrollHeight: Math.max(0, Math.round(Number(payload.scrollHeight || 0))),
            ts: new Date().toISOString(),
          };
          const serialized = JSON.stringify({ type: 'admin:inspect:scroll', payload: scrollPayload });
          for (const adminSock of watchers) {
            if (adminSock.readyState === WebSocket.OPEN && isAdminInspectorRole(adminSock.role)) {
              adminSock.send(serialized);
            }
          }
          return;
        }

        if (msgType === 'inspect:frame') {
          const watchers = inspectWatchersByTarget.get(ws.profileId);
          const consent = inspectConsentByTarget.get(ws.profileId);
          if (!watchers || watchers.size === 0 || !consent?.granted) {
            safeSend(ws, { type: 'inspect:stop', payload: {} });
            return;
          }
          const cleanHtml = sanitizeMirrorHtmlServer(String(payload.html || ''));
          const presence = livePresenceByUser.get(ws.profileId);
          const frame: LiveInspectFrame = {
            targetUserId: ws.profileId,
            html: cleanHtml,
            route: String(payload.route || presence?.route || 'dashboard').slice(0, 64),
            subTab: String(payload.subTab || presence?.subTab || '').slice(0, 64),
            activity: String(payload.activity || presence?.activity || '').slice(0, 140),
            roomContext: String(payload.roomContext || presence?.roomContext || '').slice(0, 120),
            scrollY: Math.max(0, Math.round(Number(payload.scrollY || 0))),
            scrollHeight: Math.max(0, Math.round(Number(payload.scrollHeight || 0))),
            viewportWidth: Math.min(4096, Math.max(320, Math.round(Number(payload.viewportWidth || 1280)))),
            viewportHeight: Math.min(4096, Math.max(240, Math.round(Number(payload.viewportHeight || 720)))),
            darkMode: Boolean(payload.darkMode),
            ts: new Date().toISOString(),
          };
          latestInspectFrameByTarget.set(ws.profileId, frame);
          const serialized = JSON.stringify({ type: 'admin:inspect:frame', payload: frame });
          for (const adminSock of watchers) {
            if (adminSock.readyState === WebSocket.OPEN && isAdminInspectorRole(adminSock.role)) {
              adminSock.send(serialized);
            }
          }
          return;
        }

        const roomId = typeof payload.roomId === 'string' ? payload.roomId : '';
        if (!roomId) return;

        if (msgType === 'room:join') {
          const access = await verifyActiveRoomMember(roomId, ws.profileId);
          if (!access.ok) {
            safeSend(ws, {
              type: 'room:error',
              payload: { roomId, error: 'No tienes acceso activo a esta sala.' },
            });
            return;
          }
          if (!roomSockets.has(roomId)) roomSockets.set(roomId, new Set());
          roomSockets.get(roomId)!.add(ws);
          ws.joinedRooms!.add(roomId);

          const onlineUserIds = getRoomOnlineUserIds(roomId);
          const voicePeers = getRoomVoicePeersList(roomId);
          safeSend(ws, {
            type: 'room:joined',
            payload: { roomId, onlineUserIds, voicePeers },
          });
          broadcastToRoom(roomId, {
            type: 'room:presence',
            payload: { roomId, onlineUserIds, voicePeers },
          });
          void recordUserActivity({
            userId: ws.profileId,
            eventType: 'ROOM_JOIN',
            route: roomId.startsWith('party:')
              ? 'party'
              : roomId.startsWith('quiz-arena:')
              ? 'quiz_arena'
              : 'study',
            subTab: roomId.startsWith('party:') || roomId.startsWith('quiz-arena:') ? '' : 'rooms',
            activity: roomId.startsWith('party:')
              ? 'Entró en una sala de MyStudent Party'
              : roomId.startsWith('quiz-arena:')
              ? 'Entró en una sala de Quiz Arena'
              : 'Entró en una Sala de Estudio',
            roomContext: roomId,
          });
          return;
        }

        if (msgType === 'room:leave') {
          removeSocketFromRoom(ws, roomId);
          return;
        }

        // All remaining room/WebRTC actions require membership in joinedRooms or DB
        const isJoined = ws.joinedRooms?.has(roomId);
        if (!isJoined) {
          const access = await verifyActiveRoomMember(roomId, ws.profileId);
          if (!access.ok) return;
          if (!roomSockets.has(roomId)) roomSockets.set(roomId, new Set());
          roomSockets.get(roomId)!.add(ws);
          ws.joinedRooms!.add(roomId);
        }

        if (msgType === 'room:cursor') {
          sendToRoomSockets(
            roomId,
            {
              type: 'room:cursor',
              payload: {
                roomId,
                userId: ws.profileId,
                displayName: ws.displayName,
                x: Number(payload.x || 0),
                y: Number(payload.y || 0),
                tool: typeof payload.tool === 'string' ? payload.tool.slice(0, 24) : 'select',
              },
            },
            { excludeSocket: ws }
          );
          return;
        }

        if (msgType === 'room:typing') {
          sendToRoomSockets(
            roomId,
            {
              type: 'room:typing',
              payload: {
                roomId,
                userId: ws.profileId,
                displayName: ws.displayName,
                channel: payload.channel === 'ai' ? 'ai' : 'chat',
                isTyping: Boolean(payload.isTyping),
              },
            },
            { excludeSocket: ws }
          );
          return;
        }

        if (msgType === 'room:wb_stroke') {
          const nested =
            payload.stroke && typeof payload.stroke === 'object'
              ? (payload.stroke as Record<string, unknown>)
              : payload;
          const strokeId = typeof nested.strokeId === 'string' ? nested.strokeId.slice(0, 80) : '';
          if (!strokeId) return;
          const rawPoints = Array.isArray(nested.points) ? nested.points.slice(0, 260) : [];
          const points = rawPoints
            .filter(
              (pt): pt is { x: number; y: number } =>
                Boolean(pt) &&
                typeof pt === 'object' &&
                Number.isFinite(Number((pt as { x?: unknown }).x)) &&
                Number.isFinite(Number((pt as { y?: unknown }).y))
            )
            .map((pt) => ({
              x: Math.round(Number(pt.x) * 10) / 10,
              y: Math.round(Number(pt.y) * 10) / 10,
            }));
          const color = typeof nested.color === 'string' ? nested.color.slice(0, 24) : '#2563eb';
          const strokeWidth = Math.min(16, Math.max(1, Number(nested.strokeWidth || 3)));
          const ended = Boolean(nested.ended);

          sendToRoomSockets(
            roomId,
            {
              type: 'room:wb_stroke',
              payload: {
                roomId,
                userId: ws.profileId,
                displayName: ws.displayName,
                strokeId,
                color,
                strokeWidth,
                points,
                ended,
              },
            },
            { excludeSocket: ws }
          );
          return;
        }

        if (msgType === 'party:typing' && roomId.startsWith('party:')) {
          const typingEvt = {
            type: 'party:typing',
            eventId: crypto.randomUUID(),
            payload: {
              roomId: roomId.slice(6),
              userId: ws.profileId,
              displayName: ws.displayName || 'Estudiante',
              isTyping: Boolean(payload.isTyping),
            },
          };
          sendToRoomSockets(roomId, typingEvt, { excludeSocket: ws });
          void publishSupabaseBroadcast(`mystudent-room:${roomId}`, 'mystudent_event', typingEvt);
          return;
        }

        if (msgType === 'party:draw_stroke' && roomId.startsWith('party:')) {
          const roundId = typeof payload.roundId === 'string' ? payload.roundId : '';
          const strokeObj =
            payload.stroke && typeof payload.stroke === 'object'
              ? (payload.stroke as Record<string, unknown>)
              : payload;
          const strokeId = typeof strokeObj.strokeId === 'string' ? strokeObj.strokeId.slice(0, 80) : '';
          if (!roundId || !strokeId) return;
          const rawPoints = Array.isArray(strokeObj.points) ? strokeObj.points.slice(0, 300) : [];
          const points = rawPoints
            .filter(
              (pt): pt is { x: number; y: number } =>
                Boolean(pt) &&
                typeof pt === 'object' &&
                Number.isFinite(Number((pt as { x?: unknown }).x)) &&
                Number.isFinite(Number((pt as { y?: unknown }).y))
            )
            .map((pt) => ({
              x: Math.round(Number(pt.x) * 10000) / 10000,
              y: Math.round(Number(pt.y) * 10000) / 10000,
            }));
          const cleanStroke = {
            strokeId,
            userId: ws.profileId,
            color: typeof strokeObj.color === 'string' ? strokeObj.color.slice(0, 24) : '#2563EB',
            strokeWidth: Math.min(28, Math.max(2, Number(strokeObj.strokeWidth || 4))),
            isEraser: Boolean(strokeObj.isEraser),
            points,
            ended: Boolean(strokeObj.ended),
          };
          handleRealtimeDrawStroke(roundId, cleanStroke, 'stroke');
          const strokeEvt = {
            type: 'party:draw_stroke',
            eventId: crypto.randomUUID(),
            payload: {
              roomId: roomId.slice(6),
              roundId,
              stroke: cleanStroke,
            },
          };
          sendToRoomSockets(roomId, strokeEvt, { excludeSocket: ws });
          void publishSupabaseBroadcast(`mystudent-room:${roomId}`, 'mystudent_event', strokeEvt);
          return;
        }

        if (msgType === 'party:draw_action' && roomId.startsWith('party:')) {
          const roundId = typeof payload.roundId === 'string' ? payload.roundId : '';
          const actionKind = payload.action === 'clear' ? 'clear' : payload.action === 'undo' ? 'undo' : null;
          if (!roundId || !actionKind) return;
          handleRealtimeDrawStroke(
            roundId,
            { strokeId: 'noop', color: '#000', strokeWidth: 4, points: [] },
            actionKind
          );
          const actionEvt = {
            type: 'party:draw_action',
            eventId: crypto.randomUUID(),
            payload: { roomId: roomId.slice(6), roundId, action: actionKind, userId: ws.profileId },
          };
          sendToRoomSockets(roomId, actionEvt, { excludeSocket: ws });
          void publishSupabaseBroadcast(`mystudent-room:${roomId}`, 'mystudent_event', actionEvt);
          return;
        }

        // Screen sharing is intentionally disabled across Study Rooms
        if (msgType.startsWith('room:screen:') || msgType.startsWith('webrtc:screen:')) {
          if (msgType === 'room:screen:start') {
            safeSend(ws, {
              type: 'room:screen:rejected',
              payload: {
                roomId,
                reason: 'Compartir pantalla está deshabilitado en MyStudent Study Rooms.',
              },
            });
          }
          return;
        }

        if (msgType === 'webrtc:join-voice') {
          const access = await verifyActiveRoomMember(roomId, ws.profileId);
          if (!access.ok || !access.allowVoice) {
            safeSend(ws, {
              type: 'webrtc:error',
              payload: { roomId, error: 'La voz en esta sala está deshabilitada.' },
            });
            return;
          }
          if (!roomVoicePeers.has(roomId)) roomVoicePeers.set(roomId, new Map());
          const peersMap = roomVoicePeers.get(roomId)!;
          const muted = access.voiceMutedByMod || Boolean(payload.muted);
          peersMap.set(ws.profileId, {
            displayName: ws.displayName || 'Estudiante',
            muted,
            speaking: false,
          });
          ws.voiceRooms!.add(roomId);

          const peerList = getRoomVoicePeersList(roomId);
          safeSend(ws, {
            type: 'webrtc:voice-peers',
            eventId: crypto.randomUUID(),
            payload: { roomId, peers: peerList },
          });
          const joinedEvt = {
            type: 'webrtc:peer-joined',
            eventId: crypto.randomUUID(),
            payload: {
              roomId,
              userId: ws.profileId,
              displayName: ws.displayName,
              muted,
              peers: peerList,
            },
          };
          sendToRoomSockets(roomId, joinedEvt, { excludeSocket: ws });
          broadcastToRoom(roomId, {
            type: 'room:presence',
            payload: {
              roomId,
              onlineUserIds: getRoomOnlineUserIds(roomId),
              voicePeers: peerList,
            },
          });
          void publishSupabaseBroadcast(`mystudent-voice:${roomId}`, 'mystudent_event', joinedEvt);
          void recordUserActivity({
            userId: ws.profileId,
            eventType: 'VOICE_JOIN',
            route: roomId.startsWith('party:') ? 'party' : 'study',
            subTab: roomId.startsWith('party:') ? '' : 'rooms',
            activity: 'Se unió al canal de voz en directo',
            roomContext: roomId,
          });
          return;
        }

        if (msgType === 'webrtc:leave-voice') {
          ws.voiceRooms?.delete(roomId);
          if (!hasActiveVoiceSocketInRoom(roomId, ws.profileId, ws)) {
            const peersMap = roomVoicePeers.get(roomId);
            if (peersMap) {
              peersMap.delete(ws.profileId);
              if (peersMap.size === 0) roomVoicePeers.delete(roomId);
            }
            const peerList = getRoomVoicePeersList(roomId);
            const leftEvt = {
              type: 'webrtc:peer-left',
              eventId: crypto.randomUUID(),
              payload: { roomId, userId: ws.profileId, peers: peerList },
            };
            sendToRoomSockets(roomId, leftEvt, { excludeSocket: ws });
            broadcastToRoom(roomId, {
              type: 'room:presence',
              payload: {
                roomId,
                onlineUserIds: getRoomOnlineUserIds(roomId),
                voicePeers: peerList,
              },
            });
            void publishSupabaseBroadcast(`mystudent-voice:${roomId}`, 'mystudent_event', leftEvt);
          }
          return;
        }

        if (msgType === 'webrtc:voice-state') {
          const peersMap = roomVoicePeers.get(roomId);
          if (peersMap && peersMap.has(ws.profileId)) {
            const cur = peersMap.get(ws.profileId)!;
            peersMap.set(ws.profileId, {
              ...cur,
              muted: typeof payload.muted === 'boolean' ? payload.muted : cur.muted,
              speaking: typeof payload.speaking === 'boolean' ? payload.speaking : cur.speaking,
            });
            const stateEvt = {
              type: 'webrtc:voice-state',
              eventId: crypto.randomUUID(),
              payload: {
                roomId,
                userId: ws.profileId,
                muted: peersMap.get(ws.profileId)!.muted,
                speaking: peersMap.get(ws.profileId)!.speaking,
                peers: getRoomVoicePeersList(roomId),
              },
            };
            sendToRoomSockets(roomId, stateEvt, { excludeSocket: ws });
            void publishSupabaseBroadcast(`mystudent-room:${roomId}`, 'mystudent_event', stateEvt);
            void publishSupabaseBroadcast(`mystudent-voice:${roomId}`, 'mystudent_event', stateEvt);
          }
          return;
        }

        if (msgType === 'webrtc:offer' || msgType === 'webrtc:answer' || msgType === 'webrtc:ice') {
          const targetUserId = typeof payload.targetUserId === 'string' ? payload.targetUserId : '';
          if (!targetUserId) return;
          const signalEvt = {
            type: msgType,
            eventId: crypto.randomUUID(),
            payload: {
              roomId,
              fromUserId: ws.profileId,
              fromDisplayName: ws.displayName,
              targetUserId,
              sdp: payload.sdp,
              candidate: payload.candidate,
            },
          };
          if (hasActiveVoiceSocketInRoom(roomId, targetUserId)) {
            sendToRoomSockets(roomId, signalEvt, { targetUserId, voiceOnly: true });
          } else {
            void publishSupabaseBroadcast(`mystudent-voice:${roomId}`, 'mystudent_event', signalEvt);
          }
        }
      } catch {
        // ignore malformed WS frames
      }
    };

    ws.on('message', (rawData) => {
      if (!authResolved) {
        if (pendingMessages.length < 32) {
          pendingMessages.push(rawData);
        }
        return;
      }
      void handleSocketMessage(rawData);
    });

    ws.on('close', () => {
      socketClosed = true;
      pendingMessages.length = 0;
      adminPresenceSubscribers.delete(ws);
      if (ws.watchingTargets && ws.watchingTargets.size > 0) {
        for (const targetId of Array.from(ws.watchingTargets)) {
          stopWatchingTarget(ws, targetId);
        }
      }
      if (ws.profileId && userSockets.has(ws.profileId)) {
        const set = userSockets.get(ws.profileId)!;
        set.delete(ws);
        if (set.size === 0) {
          const lastPresence = livePresenceByUser.get(ws.profileId);
          userSockets.delete(ws.profileId);
          livePresenceByUser.delete(ws.profileId);
          latestInspectFrameByTarget.delete(ws.profileId);
          inspectConsentByTarget.delete(ws.profileId);
          const disconnectedAt = new Date();
          void persistUserPresenceToDb(ws.profileId, {
            lastSeenAt: disconnectedAt,
          });
          void recordUserActivity({
            userId: ws.profileId,
            eventType: 'SESSION_END',
            route: lastPresence?.route || 'dashboard',
            subTab: lastPresence?.subTab || '',
            activity: 'Cerró sesión / desconectado de MyStudent',
            roomContext: lastPresence?.roomContext || '',
          });
          broadcastToAdminPresenceWatchers({
            type: 'admin:presence:delta',
            payload: {
              online: false,
              profileId: ws.profileId,
              lastSeenAt: disconnectedAt.toISOString(),
            },
          });
          const watchers = inspectWatchersByTarget.get(ws.profileId);
          if (watchers && watchers.size > 0) {
            for (const adminSock of watchers) {
              safeSend(adminSock, {
                type: 'admin:inspect:offline',
                payload: { targetUserId: ws.profileId },
              });
            }
          }
        } else {
          const cur = livePresenceByUser.get(ws.profileId);
          if (cur) {
            cur.activeTabCount = set.size;
          }
          // If the watched tab closed, reassign inspect:start only if user already granted consent
          const watchers = inspectWatchersByTarget.get(ws.profileId);
          const consent = inspectConsentByTarget.get(ws.profileId);
          if (watchers && watchers.size > 0 && consent?.granted) {
            const remaining = Array.from(set);
            const nextPrimary = remaining[remaining.length - 1];
            if (nextPrimary) {
              safeSend(nextPrimary, { type: 'inspect:start', payload: { adminName: consent.adminName } });
            }
          }
        }
      }
      if (ws.joinedRooms && ws.joinedRooms.size > 0) {
        for (const roomId of Array.from(ws.joinedRooms)) {
          removeSocketFromRoom(ws, roomId);
        }
      }
    });

    const url = new URL(req.url || '/ws', 'http://localhost:3000');
    const token = url.searchParams.get('token');

    if (!token) {
      ws.close(4001, 'Missing auth token');
      return;
    }

    try {
      const sbUser = await verifySupabaseToken(token);
      if (socketClosed) return;
      if (!sbUser) {
        ws.close(4001, 'Invalid token');
        return;
      }

      const [profile] = await db
        .select({
          id: profiles.id,
          status: profiles.status,
          displayName: profiles.displayName,
          role: profiles.role,
        })
        .from(profiles)
        .where(eq(profiles.uid, sbUser.id))
        .limit(1);

      if (socketClosed) return;
      if (!profile || profile.status === 'SUSPENDED' || profile.status === 'BLOCKED') {
        ws.close(4003, 'Unauthorized');
        return;
      }

      ws.profileId = profile.id;
      ws.displayName = profile.displayName || 'Estudiante';
      ws.role = profile.role || 'STUDENT';

      if (!userSockets.has(profile.id)) {
        userSockets.set(profile.id, new Set());
      }
      const userSockSet = userSockets.get(profile.id)!;
      const wasOffline = userSockSet.size === 0;
      userSockSet.add(ws);

      const nowIso = new Date().toISOString();
      const existingPresence = livePresenceByUser.get(profile.id);
      const nextPresence: LiveUserPresence = existingPresence
        ? {
            ...existingPresence,
            displayName: ws.displayName,
            role: ws.role,
            lastPingAt: nowIso,
            activeTabCount: userSockSet.size,
          }
        : {
            profileId: profile.id,
            displayName: ws.displayName,
            role: ws.role,
            route: 'dashboard',
            subTab: '',
            activity: 'Conectado en MyStudent',
            roomContext: '',
            viewportWidth: 1280,
            viewportHeight: 720,
            connectedAt: nowIso,
            lastPingAt: nowIso,
            activeTabCount: userSockSet.size,
          };
      livePresenceByUser.set(profile.id, nextPresence);
      if (wasOffline) {
        void persistUserPresenceToDb(profile.id, {
          lastSeenAt: new Date(),
          lastActiveAt: new Date(),
        });
        void recordUserActivity({
          userId: profile.id,
          eventType: 'SESSION_START',
          route: nextPresence.route,
          subTab: nextPresence.subTab,
          activity: 'Se conectó a MyStudent',
          roomContext: nextPresence.roomContext,
        });
        broadcastToAdminPresenceWatchers({
          type: 'admin:presence:delta',
          payload: { online: true, presence: nextPresence },
        });
      }

      authResolved = true;
      safeSend(ws, { type: 'ws:connected', payload: { profileId: profile.id } });

      // If an admin was already inspecting with consent while user reconnected, resume; if pending, re-prompt
      if (inspectWatchersByTarget.has(profile.id)) {
        const consent = inspectConsentByTarget.get(profile.id);
        if (consent?.granted) {
          safeSend(ws, { type: 'inspect:start', payload: { adminName: consent.adminName } });
        } else if (consent) {
          safeSend(ws, {
            type: 'inspect:request',
            payload: {
              requestId: consent.requestId,
              adminId: consent.adminId,
              adminName: consent.adminName,
              requestedAt: new Date(consent.ts).toISOString(),
            },
          });
        }
      }

      while (pendingMessages.length > 0 && !socketClosed) {
        const queued = pendingMessages.shift();
        if (queued !== undefined) {
          await handleSocketMessage(queued);
        }
      }
    } catch (error) {
      console.error('WebSocket auth failed:', error);
      ws.close(4001, 'Invalid token');
    }
  });



  const interval = setInterval(() => {
    wss.clients.forEach((client) => {
      const sock = client as AuthedSocket;
      if (sock.isAlive === false) {
        return sock.terminate();
      }
      sock.isAlive = false;
      sock.ping();
    });
  }, 30000);

  wss.on('close', () => {
    clearInterval(interval);
  });

  return wss;
}

export function broadcastToUser(profileId: string, event: { type: string; payload: unknown }) {
  const sockets = userSockets.get(profileId);
  if (sockets && sockets.size > 0) {
    const serialized = JSON.stringify(event);
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(serialized);
      }
    }
  }

  void publishSupabaseBroadcast(`mystudent-user:${profileId}`, 'mystudent_event', event);
}

export function broadcastToUsers(profileIds: string[], event: { type: string; payload: unknown }) {
  for (const pid of profileIds) {
    broadcastToUser(pid, event);
  }
}

export function broadcastToConversation(
  conversationId: string,
  event: { type: string; payload: unknown }
) {
  void publishSupabaseBroadcast(`mystudent-conv:${conversationId}`, 'mystudent_event', event);
}

export function broadcastToRoom(roomId: string, event: { type: string; payload: unknown; eventId?: string }) {
  const stamped = event.eventId ? event : { ...event, eventId: crypto.randomUUID() };
  sendToRoomSockets(roomId, stamped);
  void publishSupabaseBroadcast(`mystudent-room:${roomId}`, 'mystudent_event', stamped);
}

export function broadcastToPartyHub(event: { type: string; payload: unknown; eventId?: string }) {
  const stamped = event.eventId ? event : { ...event, eventId: crypto.randomUUID() };
  void publishSupabaseBroadcast('mystudent-party-hub', 'mystudent_event', stamped);
}

export function broadcastToPartyAdmin(event: { type: string; payload: unknown; eventId?: string }) {
  const stamped = event.eventId ? event : { ...event, eventId: crypto.randomUUID() };
  void publishSupabaseBroadcast('mystudent-party-admin', 'mystudent_event', stamped);
}

export function forceRemoveUserFromRoomRealtime(roomId: string, targetUserId: string, reason?: string) {
  const kickReason = reason || 'Has sido retirado de esta sala.';
  const sockets = roomSockets.get(roomId);
  if (sockets) {
    for (const sock of Array.from(sockets)) {
      if (sock.profileId === targetUserId) {
        safeSend(sock, {
          type: 'room:kicked',
          payload: { roomId, targetUserId, reason: kickReason },
        });
        removeSocketFromRoom(sock, roomId);
      }
    }
  }
  broadcastToUser(targetUserId, {
    type: 'room:kicked',
    payload: { roomId, targetUserId, reason: kickReason },
  });
  void publishSupabaseBroadcast(`mystudent-voice:${roomId}`, 'mystudent_event', {
    type: 'room:kicked',
    eventId: crypto.randomUUID(),
    payload: { roomId, targetUserId, reason: kickReason },
  });
  const voiceMap = roomVoicePeers.get(roomId);
  if (voiceMap && voiceMap.has(targetUserId)) {
    voiceMap.delete(targetUserId);
    const leftEvt = {
      type: 'webrtc:peer-left',
      eventId: crypto.randomUUID(),
      payload: { roomId, userId: targetUserId, peers: getRoomVoicePeersList(roomId) },
    };
    sendToRoomSockets(roomId, leftEvt);
    void publishSupabaseBroadcast(`mystudent-room:${roomId}`, 'mystudent_event', leftEvt);
    void publishSupabaseBroadcast(`mystudent-voice:${roomId}`, 'mystudent_event', leftEvt);
  }
}

export function forceMuteUserVoiceRealtime(roomId: string, targetUserId: string, muted: boolean) {
  const voiceMap = roomVoicePeers.get(roomId);
  if (voiceMap && voiceMap.has(targetUserId)) {
    const cur = voiceMap.get(targetUserId)!;
    voiceMap.set(targetUserId, { ...cur, muted, speaking: muted ? false : cur.speaking });
  }
  const muteEvt = {
    type: 'webrtc:force-mute',
    eventId: crypto.randomUUID(),
    payload: {
      roomId,
      targetUserId,
      muted,
      peers: getRoomVoicePeersList(roomId),
    },
  };
  broadcastToRoom(roomId, muteEvt);
  void publishSupabaseBroadcast(`mystudent-voice:${roomId}`, 'mystudent_event', muteEvt);
}

export function getRoomOnlineUserIds(roomId: string): string[] {
  const sockets = roomSockets.get(roomId);
  if (!sockets) return [];
  const ids = new Set<string>();
  for (const sock of sockets) {
    if (sock.profileId) ids.add(sock.profileId);
  }
  return Array.from(ids);
}

export function getRoomVoicePeersList(
  roomId: string
): Array<{ userId: string; displayName: string; muted: boolean; speaking: boolean }> {
  const peers = roomVoicePeers.get(roomId);
  if (!peers) return [];
  return Array.from(peers.entries()).map(([userId, info]) => ({
    userId,
    displayName: info.displayName,
    muted: info.muted,
    speaking: info.speaking,
  }));
}

export function getOnlineProfileIds(): string[] {
  return Array.from(userSockets.keys());
}

export function getLivePresenceSnapshot(): LiveUserPresence[] {
  return Array.from(livePresenceByUser.values());
}

export function isUserOnlineRealtime(profileId: string): boolean {
  const set = userSockets.get(profileId);
  return Boolean(set && set.size > 0);
}

export function broadcastToRole(roles: string[], event: { type: string; payload: unknown }) {
  const allowed = new Set(roles.map((r) => r.toUpperCase()));
  const serialized = JSON.stringify(event);
  for (const [, sockets] of userSockets.entries()) {
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN && sock.role && allowed.has(sock.role.toUpperCase())) {
        sock.send(serialized);
      }
    }
  }
}

export function broadcastToAllOnline(event: { type: string; payload: unknown }) {
  const serialized = JSON.stringify(event);
  for (const [, sockets] of userSockets.entries()) {
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(serialized);
      }
    }
  }
}
