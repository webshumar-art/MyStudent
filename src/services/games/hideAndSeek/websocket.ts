import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { eq } from 'drizzle-orm';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import {
  HIDE_SEEK_PROTOCOL_VERSION,
  HIDE_SEEK_WS_PATH,
  isHideSeekAbility,
  isHideSeekMode,
  isHideSeekProp,
  isHideSeekVisibility,
  type HideSeekClientMessage,
  type HideSeekInput,
  type HideSeekRoomState,
  type HideSeekServerMessage,
} from '../../../games/hideAndSeek/protocol.ts';
import { db } from '../../../db/index.ts';
import { profiles } from '../../../db/schema.ts';
import { HIDE_SEEK_RULES } from '../../../games/hideAndSeek/config.ts';
import { verifySupabaseToken } from '../../supabase-admin.ts';
import {
  RoomManager,
  RoomManagerError,
} from './RoomManager.ts';
import { GameSessionManager } from './GameSessionManager.ts';
import { HideSeekGameError } from '../../../games/hideAndSeek/simulation.ts';

const MAX_PAYLOAD_BYTES = 4_096;
const AUTH_TIMEOUT_MS = 5_000;
const MESSAGE_WINDOW_MS = 10_000;
const MAX_MESSAGES_PER_WINDOW = 300;
const MAX_ACTIONS_PER_WINDOW = 30;
const ACTION_WINDOW_MS = 10_000;
const INPUT_WINDOW_MS = 1_000;
const MAX_INPUTS_PER_WINDOW = 24;
const MAX_CONNECTIONS_GLOBAL = 500;
const MAX_CONNECTIONS_PER_IP = 10;
const MAX_ROOMS = 200;
const MAX_SOCKET_BUFFER_BYTES = 256 * 1024;
const HEARTBEAT_INTERVAL_MS = 30_000;

interface LobbySocket extends WebSocket {
  isAlive: boolean;
  profileId?: string;
  displayName?: string;
  ipKey: string;
  messageWindowStartedAt: number;
  messagesInWindow: number;
  actionWindowStartedAt: number;
  actionsInWindow: number;
  inputWindowStartedAt: number;
  inputsInWindow: number;
  releasedConnectionSlot: boolean;
  authInProgress: boolean;
}

interface AuthenticatedProfile {
  id: string;
  displayName: string;
}

const attachedServers = new WeakMap<HttpServer, WebSocketServer>();

function send(socket: LobbySocket, message: HideSeekServerMessage): void {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > MAX_SOCKET_BUFFER_BYTES) {
    socket.close(4009, 'Slow consumer');
    return;
  }
  socket.send(JSON.stringify(message));
}

function sendError(socket: LobbySocket, code: string, message: string): void {
  send(socket, {
    protocol: HIDE_SEEK_PROTOCOL_VERSION,
    type: 'game:error',
    payload: { code, message },
  });
}

function asText(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}

function parseMessage(text: string): HideSeekClientMessage | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const value = parsed as Record<string, unknown>;
    if (value.protocol !== HIDE_SEEK_PROTOCOL_VERSION || typeof value.type !== 'string') return null;
    const payload = value.payload;
    if (payload !== undefined && (!payload || typeof payload !== 'object' || Array.isArray(payload))) return null;
    return parsed as HideSeekClientMessage;
  } catch {
    return null;
  }
}

function normalizeHost(value: string): { hostname: string; port?: string } | null {
  const trimmed = value.trim();
  if (!trimmed || /[\s,/@?#]/.test(trimmed)) return null;
  try {
    const parsed = new URL(`http://${trimmed}`);
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return null;
    const explicitPort = trimmed.startsWith('[')
      ? /^\[[^\]]+\]:(\d+)$/.exec(trimmed)?.[1]
      : /:(\d+)$/.exec(trimmed)?.[1];
    return {
      hostname: parsed.hostname.toLowerCase().replace(/\.$/, ''),
      ...(explicitPort ? { port: String(Number(explicitPort)) } : {}),
    };
  } catch {
    return null;
  }
}

function originMatchesRequest(originHeader: string, request: IncomingMessage): boolean {
  let origin: URL;
  try {
    origin = new URL(originHeader);
  } catch {
    return false;
  }
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) return false;
  const originPort = origin.port || (origin.protocol === 'https:' ? '443' : '80');
  const originHost = `${origin.hostname.toLowerCase().replace(/\.$/, '')}:${originPort}`;
  const forwardedHost = request.headers['x-forwarded-host'];
  const candidate = (typeof forwardedHost === 'string' ? forwardedHost.split(',')[0] : undefined) || request.headers.host;
  if (!candidate) return false;
  const normalized = normalizeHost(candidate);
  if (!normalized) return false;
  const candidatePort = normalized.port || (origin.protocol === 'https:' ? '443' : '80');
  return originHost === `${normalized.hostname}:${candidatePort}`;
}

function rejectUpgrade(socket: import('node:stream').Duplex, status: number, text: string): void {
  if (socket.destroyed) return;
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isValidGameInput(value: unknown): value is HideSeekInput {
  if (!isObject(value)) return false;
  return Number.isSafeInteger(value.sequence) && Number(value.sequence) > 0 &&
    typeof value.forward === 'number' && Number.isFinite(value.forward) && Math.abs(value.forward) <= 1 &&
    typeof value.strafe === 'number' && Number.isFinite(value.strafe) && Math.abs(value.strafe) <= 1 &&
    typeof value.yaw === 'number' && Number.isFinite(value.yaw) && Math.abs(value.yaw) <= Math.PI * 4 &&
    typeof value.jump === 'boolean' && typeof value.sprint === 'boolean';
}

function sendSession(socket: LobbySocket, roomId: string, resumeToken: string): void {
  send(socket, {
    protocol: HIDE_SEEK_PROTOCOL_VERSION,
    type: 'room:session',
    payload: {
      roomId,
      resumeToken,
    },
  });
}

function makeLobbyAdapter(wss: WebSocketServer, roomManager: RoomManager, gameManager: GameSessionManager): {
  onConnection: (socket: LobbySocket, request: IncomingMessage) => void;
  broadcastRoomState: (roomId: string) => void;
  broadcastGameState: (roomId: string) => void;
  dispose: () => void;
} {
  const profileSockets = new Map<string, LobbySocket>();

  function broadcastRoomState(roomId: string): void {
    const room = roomManager.getRoomState(roomId);
    if (!room) return;
    for (const socket of profileSockets.values()) {
      const member = room.players.some((player) => player.profileId === socket.profileId && player.connected);
      if (!member || !socket.profileId) continue;
      const personalizedRoom = roomManager.getRoomState(roomId, socket.profileId) ?? room;
      send(socket, {
        protocol: HIDE_SEEK_PROTOCOL_VERSION,
        type: 'room:state',
        payload: { room: personalizedRoom },
      });
    }
  }

  function sendRoomStateTo(socket: LobbySocket, room: HideSeekRoomState): void {
    if (!socket.profileId) return;
    const personalized = roomManager.getRoomState(room.roomId, socket.profileId) ?? room;
    send(socket, {
      protocol: HIDE_SEEK_PROTOCOL_VERSION,
      type: 'room:state',
      payload: { room: personalized },
    });
  }

  function broadcastGameState(roomId: string): void {
    const room = roomManager.getRoomState(roomId);
    if (!room) return;
    for (const socket of profileSockets.values()) {
      if (!socket.profileId || socket.readyState !== WebSocket.OPEN) continue;
      const isMember = room.players.some((player) => player.profileId === socket.profileId && player.connected);
      if (!isMember) continue;
      const state = gameManager.getSnapshot(roomId, socket.profileId);
      if (!state) continue;
      send(socket, {
        protocol: HIDE_SEEK_PROTOCOL_VERSION,
        type: 'game:state',
        payload: { state },
      });
    }
  }

  function authFailed(socket: LobbySocket, reason = 'No se pudo autenticar la conexión.', code = 'auth_failed'): void {
    sendError(socket, code, reason);
    if (socket.readyState === WebSocket.OPEN) socket.close(4003, 'Authentication failed');
  }

  async function authenticate(socket: LobbySocket, message: HideSeekClientMessage): Promise<void> {
    if (message.type !== 'auth' || !isObject(message.payload) || typeof message.payload.accessToken !== 'string' || !message.payload.accessToken) {
      authFailed(socket, 'El primer mensaje debe contener credenciales válidas.');
      return;
    }
    const { accessToken, resume } = message.payload;
    try {
      const sbUser = await verifySupabaseToken(accessToken);
      if (!sbUser || socket.readyState !== WebSocket.OPEN) {
        authFailed(socket);
        return;
      }
      const [profile] = await db
        .select({ id: profiles.id, status: profiles.status, displayName: profiles.displayName })
        .from(profiles)
        .where(eq(profiles.uid, sbUser.id))
        .limit(1);
      if (socket.readyState !== WebSocket.OPEN) return;
      if (!profile || profile.status === 'SUSPENDED' || profile.status === 'BLOCKED') {
        authFailed(socket);
        return;
      }
      const authenticated: AuthenticatedProfile = {
        id: profile.id,
        displayName: profile.displayName || 'Estudiante',
      };

      let resumed: ReturnType<RoomManager['resume']> | null = null;
      if (resume !== undefined) {
        if (!isObject(resume) || typeof resume.roomId !== 'string' || typeof resume.resumeToken !== 'string') {
          authFailed(socket, 'La sesión de sala ya no se puede reanudar.', 'resume_invalid');
          return;
        }
        try {
          resumed = roomManager.resume(authenticated.id, resume.roomId, resume.resumeToken);
        } catch {
          authFailed(socket, 'La plaza expiró o ya no se puede reanudar.', 'resume_invalid');
          return;
        }
      } else if (roomManager.getRoomForProfile(authenticated.id)) {
        authFailed(socket, 'Debes reanudar la sesión de sala para recuperar tu plaza.');
        return;
      }

      const previousSocket = profileSockets.get(authenticated.id);
      if (previousSocket && previousSocket !== socket && previousSocket.readyState === WebSocket.OPEN && !resumed) {
        authFailed(socket, 'Ya existe una conexión activa para este perfil.');
        return;
      }
      socket.profileId = authenticated.id;
      socket.displayName = authenticated.displayName;
      profileSockets.set(authenticated.id, socket);
      send(socket, {
        protocol: HIDE_SEEK_PROTOCOL_VERSION,
        type: 'auth:ok',
        payload: { profileId: authenticated.id, displayName: authenticated.displayName },
      });
      if (resumed) {
        if (previousSocket && previousSocket !== socket && previousSocket.readyState === WebSocket.OPEN) {
          previousSocket.close(4000, 'Session replaced');
        }
        sendSession(socket, resumed.room.roomId, resumed.resumeToken);
        broadcastRoomState(resumed.room.roomId);
        gameManager.setConnected(resumed.room.roomId, authenticated.id, true);
        broadcastGameState(resumed.room.roomId);
      }
    } catch {
      // Never log JWTs, decoded claims, database rows, or exception payloads here.
      authFailed(socket);
    }
  }

  function sendManagerError(socket: LobbySocket, error: unknown): void {
    if (error instanceof RoomManagerError) {
      sendError(socket, error.code, error.message);
      return;
    }
    if (error instanceof HideSeekGameError) {
      sendError(socket, error.code, error.message);
      return;
    }
    sendError(socket, 'operation_failed', 'No se pudo completar la operación.');
  }

  function handleAuthedMessage(socket: LobbySocket, message: HideSeekClientMessage): void {
    if (!socket.profileId || !socket.displayName) return;
    const profileId = socket.profileId;
    try {
      switch (message.type) {
        case 'auth':
          sendError(socket, 'already_authenticated', 'La conexión ya está autenticada.');
          break;
        case 'room:list':
          send(socket, {
            protocol: HIDE_SEEK_PROTOCOL_VERSION,
            type: 'room:list',
            payload: { rooms: roomManager.listPublicRooms() },
          });
          break;
        case 'room:create': {
          if (!isObject(message.payload) || !isHideSeekMode(message.payload.mode) || !isHideSeekVisibility(message.payload.visibility)) {
            sendError(socket, 'invalid_payload', 'La configuración de sala no es válida.');
            break;
          }
          if (roomManager.roomCount >= MAX_ROOMS) {
            sendError(socket, 'server_busy', 'No se pueden crear más salas ahora.');
            break;
          }
          const membership = roomManager.createRoom(profileId, socket.displayName, message.payload.mode, message.payload.visibility);
          sendSession(socket, membership.room.roomId, membership.resumeToken);
          sendRoomStateTo(socket, membership.room);
          break;
        }
        case 'room:join': {
          if (!isObject(message.payload)) {
            sendError(socket, 'invalid_payload', 'La sala indicada no es válida.');
            break;
          }
          const roomId = typeof message.payload.roomId === 'string' ? message.payload.roomId : undefined;
          const inviteCode = typeof message.payload.inviteCode === 'string' ? message.payload.inviteCode : undefined;
          if ((!roomId && !inviteCode) || (roomId && inviteCode)) {
            sendError(socket, 'invalid_payload', 'Indica una sala pública o un código de invitación.');
            break;
          }
          const membership = roomManager.joinRoom(profileId, socket.displayName, { roomId, inviteCode });
          sendSession(socket, membership.room.roomId, membership.resumeToken);
          broadcastRoomState(membership.room.roomId);
          break;
        }
        case 'room:ready': {
          if (!isObject(message.payload) || typeof message.payload.ready !== 'boolean') {
            sendError(socket, 'invalid_payload', 'El estado de disponibilidad no es válido.');
            break;
          }
          const room = roomManager.setReady(profileId, message.payload.ready);
          broadcastRoomState(room.roomId);
          break;
        }
        case 'room:leave': {
          const roomId = roomManager.getRoomForProfile(profileId)?.roomId;
          const room = roomManager.leaveRoom(profileId);
          if (roomId) {
            if (room) {
              gameManager.removePlayer(roomId, profileId);
              const phase = gameManager.getPhase(roomId);
              if (phase) roomManager.setPhase(roomId, phase);
              broadcastRoomState(roomId);
              if (phase) broadcastGameState(roomId);
            } else {
              gameManager.delete(roomId);
            }
          }
          if (roomId) {
            send(socket, {
              protocol: HIDE_SEEK_PROTOCOL_VERSION,
              type: 'room:left',
              payload: { roomId },
            });
          } else {
            sendError(socket, 'not_in_room', 'No estás en una sala.');
          }
          break;
        }
        case 'room:kick': {
          if (!isObject(message.payload) || typeof message.payload.targetProfileId !== 'string') {
            sendError(socket, 'invalid_payload', 'El jugador indicado no es válido.');
            break;
          }
          const targetProfileId = message.payload.targetProfileId;
          const roomId = roomManager.getRoomForProfile(profileId)?.roomId;
          const room = roomManager.kick(profileId, targetProfileId);
          const targetSocket = profileSockets.get(targetProfileId);
          if (targetSocket && roomId) {
            send(targetSocket, {
              protocol: HIDE_SEEK_PROTOCOL_VERSION,
              type: 'room:left',
              payload: { roomId },
            });
          }
          broadcastRoomState(room.roomId);
          break;
        }
        case 'game:start': {
          const room = roomManager.getRoomForProfile(profileId);
          if (!room) throw new RoomManagerError('not_in_room', 'No estás en una sala.');
          if (room.hostProfileId !== profileId) throw new RoomManagerError('host_only', 'Solo el anfitrión puede iniciar la partida.');
          const initial = gameManager.start(room);
          roomManager.setPhase(room.roomId, initial.phase);
          broadcastRoomState(room.roomId);
          broadcastGameState(room.roomId);
          break;
        }
        case 'game:input': {
          if (!isValidGameInput(message.payload)) {
            sendError(socket, 'invalid_input', 'El movimiento enviado no es válido.');
            break;
          }
          const room = roomManager.getRoomForProfile(profileId);
          if (!room) throw new RoomManagerError('not_in_room', 'No estás en una sala.');
          gameManager.setInput(room.roomId, profileId, message.payload);
          break;
        }
        case 'game:tag': {
          if (!isObject(message.payload) || typeof message.payload.targetEntityId !== 'string' || message.payload.targetEntityId.length > 80) {
            sendError(socket, 'invalid_payload', 'El objetivo indicado no es válido.');
            break;
          }
          const room = roomManager.getRoomForProfile(profileId);
          if (!room) throw new RoomManagerError('not_in_room', 'No estás en una sala.');
          gameManager.tag(room.roomId, profileId, message.payload.targetEntityId);
          const phase = gameManager.getPhase(room.roomId);
          if (phase) roomManager.setPhase(room.roomId, phase);
          broadcastRoomState(room.roomId);
          broadcastGameState(room.roomId);
          break;
        }
        case 'game:transform': {
          if (!isObject(message.payload) || !(message.payload.propType === null || isHideSeekProp(message.payload.propType))) {
            sendError(socket, 'invalid_payload', 'La transformación indicada no es válida.');
            break;
          }
          const room = roomManager.getRoomForProfile(profileId);
          if (!room) throw new RoomManagerError('not_in_room', 'No estás en una sala.');
          gameManager.transform(room.roomId, profileId, message.payload.propType);
          broadcastGameState(room.roomId);
          break;
        }
        case 'game:ability': {
          if (!isObject(message.payload) || !isHideSeekAbility(message.payload.ability)) {
            sendError(socket, 'invalid_payload', 'La habilidad indicada no es válida.');
            break;
          }
          const room = roomManager.getRoomForProfile(profileId);
          if (!room) throw new RoomManagerError('not_in_room', 'No estás en una sala.');
          gameManager.ability(room.roomId, profileId, message.payload.ability);
          broadcastGameState(room.roomId);
          break;
        }
        case 'game:return-lobby': {
          const room = roomManager.getRoomForProfile(profileId);
          if (!room) throw new RoomManagerError('not_in_room', 'No estás en una sala.');
          if (room.hostProfileId !== profileId) throw new RoomManagerError('host_only', 'Solo el anfitrión puede devolver la sala al lobby.');
          if (room.phase !== 'RESULTS') throw new HideSeekGameError('game_not_finished', 'La partida aún no ha terminado.');
          gameManager.delete(room.roomId);
          const lobby = roomManager.returnToLobby(room.roomId);
          if (lobby) broadcastRoomState(lobby.roomId);
          break;
        }
      }
    } catch (error) {
      sendManagerError(socket, error);
    }
  }

  function onConnection(socket: LobbySocket, _request: IncomingMessage): void {
    socket.isAlive = true;
    socket.messageWindowStartedAt = Date.now();
    socket.messagesInWindow = 0;
    socket.actionWindowStartedAt = Date.now();
    socket.actionsInWindow = 0;
    socket.inputWindowStartedAt = Date.now();
    socket.inputsInWindow = 0;
    socket.authInProgress = false;
    let authenticated = false;
    const authTimer = setTimeout(() => {
      if (!authenticated && socket.readyState === WebSocket.OPEN) {
        sendError(socket, 'auth_timeout', 'La autenticación debe realizarse en 5 segundos.');
        socket.close(4001, 'Authentication timeout');
      }
    }, AUTH_TIMEOUT_MS);
    authTimer.unref?.();

    socket.on('pong', () => {
      socket.isAlive = true;
    });
    socket.on('message', (data: RawData) => {
      const now = Date.now();
      if (now - socket.messageWindowStartedAt >= MESSAGE_WINDOW_MS) {
        socket.messageWindowStartedAt = now;
        socket.messagesInWindow = 0;
      }
      socket.messagesInWindow += 1;
      if (socket.messagesInWindow > MAX_MESSAGES_PER_WINDOW) {
        sendError(socket, 'rate_limited', 'Demasiados mensajes; inténtalo de nuevo más tarde.');
        socket.close(4008, 'Rate limited');
        return;
      }
      const message = parseMessage(asText(data));
      if (!message) {
        sendError(socket, 'invalid_message', 'El mensaje no respeta el protocolo.');
        if (!authenticated) socket.close(4002, 'Invalid protocol message');
        return;
      }
      if (message.type === 'game:input') {
        if (now - socket.inputWindowStartedAt >= INPUT_WINDOW_MS) {
          socket.inputWindowStartedAt = now;
          socket.inputsInWindow = 0;
        }
        socket.inputsInWindow += 1;
        if (socket.inputsInWindow > MAX_INPUTS_PER_WINDOW) {
          sendError(socket, 'rate_limited', 'Demasiados inputs de movimiento.');
          socket.close(4008, 'Movement rate limited');
          return;
        }
      } else {
        if (now - socket.actionWindowStartedAt >= ACTION_WINDOW_MS) {
          socket.actionWindowStartedAt = now;
          socket.actionsInWindow = 0;
        }
        socket.actionsInWindow += 1;
        if (socket.actionsInWindow > MAX_ACTIONS_PER_WINDOW) {
          sendError(socket, 'rate_limited', 'Demasiadas acciones; inténtalo más tarde.');
          socket.close(4008, 'Action rate limited');
          return;
        }
      }
      if (!authenticated) {
        if (socket.authInProgress) {
          socket.close(4002, 'Authentication must be first');
          return;
        }
        socket.authInProgress = true;
        void authenticate(socket, message).then(() => {
          if (socket.profileId && socket.readyState === WebSocket.OPEN) {
            authenticated = true;
            clearTimeout(authTimer);
          }
        });
        return;
      }
      handleAuthedMessage(socket, message);
    });

    socket.on('close', () => {
      clearTimeout(authTimer);
      if (!socket.profileId || profileSockets.get(socket.profileId) !== socket) return;
      profileSockets.delete(socket.profileId);
      const disconnected = roomManager.disconnect(socket.profileId);
      if (disconnected) {
        gameManager.setConnected(disconnected.room.roomId, socket.profileId, false);
        broadcastRoomState(disconnected.room.roomId);
        broadcastGameState(disconnected.room.roomId);
      }
    });
    socket.on('error', () => {
      // Intentionally avoid logging connection data or payloads.
    });
  }

  const sweepTimer = setInterval(() => {
    const expired = roomManager.expireReservations();
    for (const item of expired) {
      gameManager.removePlayer(item.roomId, item.profileId);
      const phase = gameManager.getPhase(item.roomId);
      if (phase) roomManager.setPhase(item.roomId, phase);
      if (!roomManager.getRoomState(item.roomId)) gameManager.delete(item.roomId);
      broadcastRoomState(item.roomId);
      broadcastGameState(item.roomId);
    }
  }, 1_000);
  sweepTimer.unref?.();

  return {
    onConnection,
    broadcastRoomState,
    broadcastGameState,
    dispose: () => clearInterval(sweepTimer),
  };
}

/** Attach the isolated lobby endpoint without intercepting the existing /ws endpoint. */
export function attachHideAndSeekWebSocketServer(httpServer: HttpServer): WebSocketServer {
  const existing = attachedServers.get(httpServer);
  if (existing) return existing;

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
  const roomManager = new RoomManager();
  const gameManager = new GameSessionManager();
  const adapter = makeLobbyAdapter(wss, roomManager, gameManager);
  const countsByIp = new Map<string, number>();
  let totalConnections = 0;

  const releaseConnectionCount = (ipKey: string) => {
    totalConnections = Math.max(0, totalConnections - 1);
    const current = countsByIp.get(ipKey) ?? 0;
    if (current <= 1) countsByIp.delete(ipKey);
    else countsByIp.set(ipKey, current - 1);
  };

  const onUpgrade = (request: IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) => {
    let url: URL;
    try {
      url = new URL(request.url || '/', 'http://localhost');
    } catch {
      return;
    }
    if (url.pathname !== HIDE_SEEK_WS_PATH) return;
    if ([...url.searchParams.keys()].some((key) => /token/i.test(key))) {
      rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }
    const origin = request.headers.origin;
    if (origin && !originMatchesRequest(origin, request)) {
      rejectUpgrade(socket, 403, 'Forbidden');
      return;
    }

    const ipKey = request.socket.remoteAddress || 'unknown';
    if (totalConnections >= MAX_CONNECTIONS_GLOBAL || (countsByIp.get(ipKey) ?? 0) >= MAX_CONNECTIONS_PER_IP) {
      rejectUpgrade(socket, 429, 'Too Many Requests');
      return;
    }
    totalConnections += 1;
    countsByIp.set(ipKey, (countsByIp.get(ipKey) ?? 0) + 1);
    let handshakeAccepted = false;
    socket.once('close', () => {
      if (!handshakeAccepted) releaseConnectionCount(ipKey);
    });
    wss.handleUpgrade(request, socket, head, (upgraded) => {
      handshakeAccepted = true;
      const lobbySocket = upgraded as LobbySocket;
      lobbySocket.ipKey = ipKey;
      lobbySocket.releasedConnectionSlot = false;
      wss.emit('connection', upgraded, request);
      adapter.onConnection(lobbySocket, request);
    });
  };

  const trackClose = (socket: WebSocket) => {
    const lobbySocket = socket as LobbySocket;
    // The WSS connection listener owns the global/per-IP counters for accepted sockets.
    socket.once('close', () => {
      if (lobbySocket.releasedConnectionSlot) return;
      lobbySocket.releasedConnectionSlot = true;
      releaseConnectionCount(lobbySocket.ipKey);
    });
  };
  wss.on('connection', trackClose);

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const lobbySocket = client as LobbySocket;
      if (!lobbySocket.isAlive) {
        lobbySocket.terminate();
        continue;
      }
      lobbySocket.isAlive = false;
      lobbySocket.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref?.();

  const gameTick = setInterval(() => {
    const transitions = new Set(gameManager.tick().map((transition) => transition.roomId));
    for (const roomId of gameManager.roomIds()) {
      const room = roomManager.getRoomState(roomId);
      if (!room) {
        gameManager.delete(roomId);
        continue;
      }
      gameManager.reconcileMembers(roomId, room.players.map((player) => player.profileId));
      const phase = gameManager.getPhase(roomId);
      if (phase && phase !== room.phase) {
        roomManager.setPhase(roomId, phase);
        transitions.add(roomId);
      }
      adapter.broadcastGameState(roomId);
      if (transitions.has(roomId)) adapter.broadcastRoomState(roomId);
    }
  }, HIDE_SEEK_RULES.snapshotTickMs);
  gameTick.unref?.();

  // Preserve host application upgrade listeners, including its independent /ws listener.
  httpServer.on('upgrade', onUpgrade);
  wss.once('close', () => {
    clearInterval(heartbeat);
    clearInterval(gameTick);
    adapter.dispose();
    httpServer.off('upgrade', onUpgrade);
  });
  attachedServers.set(httpServer, wss);
  return wss;
}
