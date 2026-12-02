import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { profiles, studyRoomMembers, studyRooms } from '../db/schema.ts';
import { publishSupabaseBroadcast, verifySupabaseToken } from './supabase-admin.ts';
import { isStudyRoomsSchemaReady } from './studyRooms/studyRoomsSchema.ts';

interface AuthedSocket extends WebSocket {
  profileId?: string;
  displayName?: string;
  joinedRooms?: Set<string>;
  voiceRooms?: Set<string>;
  isAlive?: boolean;
}

const userSockets = new Map<string, Set<AuthedSocket>>();
const roomSockets = new Map<string, Set<AuthedSocket>>();
const roomVoicePeers = new Map<string, Map<string, { displayName: string; muted: boolean; speaking: boolean }>>();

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
  opts?: { excludeSocket?: AuthedSocket; targetUserId?: string }
) {
  const sockets = roomSockets.get(roomId);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify(event);
  for (const sock of sockets) {
    if (opts?.excludeSocket && sock === opts.excludeSocket) continue;
    if (opts?.targetUserId && sock.profileId !== opts.targetUserId) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(serialized);
    }
  }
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
    const voiceMap = roomVoicePeers.get(roomId);
    if (voiceMap) {
      voiceMap.delete(ws.profileId);
      if (voiceMap.size === 0) roomVoicePeers.delete(roomId);
    }
    broadcastToRoom(roomId, {
      type: 'webrtc:peer-left',
      payload: { roomId, userId: ws.profileId },
    });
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
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', async (ws: AuthedSocket, req) => {
    ws.isAlive = true;
    ws.joinedRooms = new Set();
    ws.voiceRooms = new Set();

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const url = new URL(req.url || '/ws', 'http://localhost:3000');
    const token = url.searchParams.get('token');

    if (!token) {
      ws.close(4001, 'Missing auth token');
      return;
    }

    try {
      const sbUser = await verifySupabaseToken(token);
      if (!sbUser) {
        ws.close(4001, 'Invalid token');
        return;
      }

      const [profile] = await db
        .select({
          id: profiles.id,
          status: profiles.status,
          displayName: profiles.displayName,
        })
        .from(profiles)
        .where(eq(profiles.uid, sbUser.id))
        .limit(1);

      if (!profile || profile.status === 'SUSPENDED' || profile.status === 'BLOCKED') {
        ws.close(4003, 'Unauthorized');
        return;
      }

      ws.profileId = profile.id;
      ws.displayName = profile.displayName || 'Estudiante';

      if (!userSockets.has(profile.id)) {
        userSockets.set(profile.id, new Set());
      }
      userSockets.get(profile.id)!.add(ws);

      safeSend(ws, { type: 'ws:connected', payload: { profileId: profile.id } });

      ws.on('message', async (rawData) => {
        try {
          const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
          if (!text || text.length > 65536) return;
          const msg = JSON.parse(text) as { type?: string; payload?: Record<string, unknown> };
          const msgType = String(msg?.type || '');
          const payload = (msg?.payload || {}) as Record<string, unknown>;
          const roomId = typeof payload.roomId === 'string' ? payload.roomId : '';

          if (!ws.profileId || !roomId) return;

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
            sendToRoomSockets(
              roomId,
              {
                type: 'room:wb_stroke',
                payload: {
                  roomId,
                  userId: ws.profileId,
                  displayName: ws.displayName,
                  stroke: payload.stroke || null,
                },
              },
              { excludeSocket: ws }
            );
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
              payload: { roomId, peers: peerList },
            });
            sendToRoomSockets(
              roomId,
              {
                type: 'webrtc:peer-joined',
                payload: {
                  roomId,
                  userId: ws.profileId,
                  displayName: ws.displayName,
                  muted,
                  peers: peerList,
                },
              },
              { excludeSocket: ws }
            );
            return;
          }

          if (msgType === 'webrtc:leave-voice') {
            ws.voiceRooms?.delete(roomId);
            const peersMap = roomVoicePeers.get(roomId);
            if (peersMap) {
              peersMap.delete(ws.profileId);
              if (peersMap.size === 0) roomVoicePeers.delete(roomId);
            }
            sendToRoomSockets(
              roomId,
              {
                type: 'webrtc:peer-left',
                payload: { roomId, userId: ws.profileId, peers: getRoomVoicePeersList(roomId) },
              },
              { excludeSocket: ws }
            );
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
              sendToRoomSockets(
                roomId,
                {
                  type: 'webrtc:voice-state',
                  payload: {
                    roomId,
                    userId: ws.profileId,
                    muted: peersMap.get(ws.profileId)!.muted,
                    speaking: peersMap.get(ws.profileId)!.speaking,
                    peers: getRoomVoicePeersList(roomId),
                  },
                },
                { excludeSocket: ws }
              );
            }
            return;
          }

          if (msgType === 'webrtc:offer' || msgType === 'webrtc:answer' || msgType === 'webrtc:ice') {
            const targetUserId = typeof payload.targetUserId === 'string' ? payload.targetUserId : '';
            if (!targetUserId) return;
            sendToRoomSockets(
              roomId,
              {
                type: msgType,
                payload: {
                  roomId,
                  fromUserId: ws.profileId,
                  fromDisplayName: ws.displayName,
                  targetUserId,
                  sdp: payload.sdp,
                  candidate: payload.candidate,
                },
              },
              { targetUserId }
            );
          }
        } catch {
          // ignore malformed WS frames
        }
      });

      ws.on('close', () => {
        if (ws.profileId && userSockets.has(ws.profileId)) {
          userSockets.get(ws.profileId)!.delete(ws);
          if (userSockets.get(ws.profileId)!.size === 0) {
            userSockets.delete(ws.profileId);
          }
        }
        if (ws.joinedRooms && ws.joinedRooms.size > 0) {
          for (const roomId of Array.from(ws.joinedRooms)) {
            removeSocketFromRoom(ws, roomId);
          }
        }
      });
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

export function broadcastToRoom(roomId: string, event: { type: string; payload: unknown }) {
  sendToRoomSockets(roomId, event);
  void publishSupabaseBroadcast(`mystudent-room:${roomId}`, 'mystudent_event', event);
}

export function forceRemoveUserFromRoomRealtime(roomId: string, targetUserId: string, reason?: string) {
  const sockets = roomSockets.get(roomId);
  if (sockets) {
    for (const sock of Array.from(sockets)) {
      if (sock.profileId === targetUserId) {
        safeSend(sock, {
          type: 'room:kicked',
          payload: { roomId, reason: reason || 'Has sido retirado de esta sala.' },
        });
        removeSocketFromRoom(sock, roomId);
      }
    }
  }
  const voiceMap = roomVoicePeers.get(roomId);
  if (voiceMap && voiceMap.has(targetUserId)) {
    voiceMap.delete(targetUserId);
    broadcastToRoom(roomId, {
      type: 'webrtc:peer-left',
      payload: { roomId, userId: targetUserId, peers: getRoomVoicePeersList(roomId) },
    });
  }
}

export function forceMuteUserVoiceRealtime(roomId: string, targetUserId: string, muted: boolean) {
  const voiceMap = roomVoicePeers.get(roomId);
  if (voiceMap && voiceMap.has(targetUserId)) {
    const cur = voiceMap.get(targetUserId)!;
    voiceMap.set(targetUserId, { ...cur, muted, speaking: muted ? false : cur.speaking });
  }
  broadcastToRoom(roomId, {
    type: 'webrtc:force-mute',
    payload: {
      roomId,
      targetUserId,
      muted,
      peers: getRoomVoicePeersList(roomId),
    },
  });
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
