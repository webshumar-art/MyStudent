import type { RealtimeChannel } from '@supabase/supabase-js';
import { apiFetch, getAuthToken } from '../../lib/api.ts';
import { getSupabaseBrowserClient } from '../../lib/supabase.ts';
import type {
  RoomPublicMember,
  StudyRoomAIMessageItem,
  StudyRoomChallengeItem,
  StudyRoomInvitationItem,
  StudyRoomMaterialItem,
  StudyRoomMessageItem,
  StudyRoomSummary,
  StudyRoomTaskItem,
  StudyRoomTimerState,
  StudyRoomWhiteboardSnapshot,
  StudyRoomWhiteboardState,
} from '../../types/studyRooms.ts';
import type {
  PartyChatMessageItem,
  PartyDrawStroke,
  PartyRoomStateResponse,
} from '../../types/party.ts';
import type {
  EphemeralStrokeState,
  RemoteCursorState,
  RoomRealtimeEvent,
  RoomRealtimeStatus,
  VoicePeerInfo,
} from '../../modules/studyRooms/useRoomRealtime.ts';
import type {
  PartyTypingUser,
  PartyVoicePeer,
} from '../../modules/party/usePartyRealtime.ts';
import {
  HIDE_SEEK_PROTOCOL_VERSION,
  HIDE_SEEK_WS_PATH,
  type HideSeekClientMessage,
  type HideSeekGameSnapshot,
  type HideSeekPublicRoom,
  type HideSeekRoomState,
  type HideSeekServerMessage,
  type ResumeCredentials,
} from '../../games/hideAndSeek/protocol.ts';

// ---------------------------------------------------------------------------
// 1. Study Room Hydration & Live Session State
// ---------------------------------------------------------------------------

export interface StudyRoomHydrationData {
  room: StudyRoomSummary;
  members: RoomPublicMember[];
  whiteboard: StudyRoomWhiteboardState;
  snapshots: StudyRoomWhiteboardSnapshot[];
  messages: StudyRoomMessageItem[];
  aiMessages: StudyRoomAIMessageItem[];
  materials: StudyRoomMaterialItem[];
  challenges: StudyRoomChallengeItem[];
  tasks: StudyRoomTaskItem[];
  timer: StudyRoomTimerState | null;
  invitations: StudyRoomInvitationItem[];
  friends: Array<{
    id: string;
    displayName: string;
    username: string | null;
    avatarUrl: string | null;
  }>;
  voicePeers: VoicePeerInfo[];
}

export interface StudyRoomConnectionSnapshot {
  roomId: string;
  status: RoomRealtimeStatus;
  onlineUserIds: string[];
  voicePeers: VoicePeerInfo[];
  hasVoicePeersUpdate: boolean;
  typingUsers: Array<{ userId: string; displayName: string }>;
  remoteCursors: Record<string, RemoteCursorState>;
  ephemeralStrokes: Record<string, EphemeralStrokeState>;
  data: StudyRoomHydrationData | null;
  loading: boolean;
  loadError: string | null;
  kickedReason: string | null;
}

class StudyRoomBackgroundSession {
  readonly roomId: string;
  currentUserId: string;

  private status: RoomRealtimeStatus = 'RECONNECTING';
  private onlineUserIds: string[] = [];
  private voicePeers: VoicePeerInfo[] = [];
  private hasVoicePeersUpdate = false;
  private typingUsers: Array<{ userId: string; displayName: string }> = [];
  private remoteCursors: Record<string, RemoteCursorState> = {};
  private ephemeralStrokes: Record<string, EphemeralStrokeState> = {};
  private data: StudyRoomHydrationData | null = null;
  private loading = true;
  private loadError: string | null = null;
  private kickedReason: string | null = null;

  private ws: WebSocket | null = null;
  private sbChannel: RealtimeChannel | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private sweeperTimer: ReturnType<typeof setInterval> | null = null;
  private typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private seenEventIds = new Set<string>();
  private joinedOnce = false;
  private attempt = 0;
  private lastCursorSentAt = 0;
  private lastStrokeSentAt = 0;
  private stopped = false;

  private stateListeners = new Set<(snap: StudyRoomConnectionSnapshot) => void>();
  private eventListeners = new Set<(evt: RoomRealtimeEvent) => void>();
  private onLifecycleChange?: (snap: StudyRoomConnectionSnapshot) => void;

  constructor(
    roomId: string,
    currentUserId: string,
    onLifecycleChange?: (snap: StudyRoomConnectionSnapshot) => void
  ) {
    this.roomId = roomId;
    this.currentUserId = currentUserId;
    this.onLifecycleChange = onLifecycleChange;
    this.start();
  }

  private emitSnapshot(): void {
    const snap = this.getSnapshot();
    this.stateListeners.forEach((fn) => fn(snap));
    this.onLifecycleChange?.(snap);
  }

  getSnapshot(): StudyRoomConnectionSnapshot {
    return {
      roomId: this.roomId,
      status: this.status,
      onlineUserIds: this.onlineUserIds,
      voicePeers: this.voicePeers,
      hasVoicePeersUpdate: this.hasVoicePeersUpdate,
      typingUsers: this.typingUsers,
      remoteCursors: this.remoteCursors,
      ephemeralStrokes: this.ephemeralStrokes,
      data: this.data,
      loading: this.loading,
      loadError: this.loadError,
      kickedReason: this.kickedReason,
    };
  }

  subscribeState(fn: (snap: StudyRoomConnectionSnapshot) => void): () => void {
    this.stateListeners.add(fn);
    fn(this.getSnapshot());
    return () => {
      this.stateListeners.delete(fn);
    };
  }

  subscribeEvents(fn: (evt: RoomRealtimeEvent) => void): () => void {
    this.eventListeners.add(fn);
    return () => {
      this.eventListeners.delete(fn);
    };
  }

  setCachedData(
    updater:
      | StudyRoomHydrationData
      | null
      | ((prev: StudyRoomHydrationData | null) => StudyRoomHydrationData | null)
  ): void {
    this.data = typeof updater === 'function' ? updater(this.data) : updater;
    this.emitSnapshot();
  }

  async hydrate(opts?: { silent?: boolean }): Promise<StudyRoomHydrationData | null> {
    if (this.stopped) return null;
    if (!opts?.silent && !this.data) {
      this.loading = true;
      this.loadError = null;
      this.emitSnapshot();
    }
    try {
      const res = await apiFetch<StudyRoomHydrationData>(`/api/study-rooms/${this.roomId}`);
      if (this.stopped) return null;
      this.data = res;
      this.loading = false;
      this.loadError = null;
      this.emitSnapshot();
      return res;
    } catch (err) {
      if (this.stopped) return null;
      this.loading = false;
      this.loadError = err instanceof Error ? err.message : 'No se pudo abrir la sala.';
      this.emitSnapshot();
      return null;
    }
  }

  private applyEventToCache(rawEvt: RoomRealtimeEvent): void {
    if (!this.data) return;
    const p = (rawEvt.payload || {}) as Record<string, unknown>;
    switch (rawEvt.type) {
      case 'room:chat:new': {
        const msg = p.message as StudyRoomMessageItem | undefined;
        if (!msg) break;
        if (!this.data.messages.some((m) => m.id === msg.id)) {
          this.data = { ...this.data, messages: [...this.data.messages, msg] };
        }
        break;
      }
      case 'room:timer:update': {
        if (p.timer) {
          this.data = { ...this.data, timer: p.timer as StudyRoomTimerState };
        }
        break;
      }
      case 'room:wb:update': {
        if (p.state && typeof p.state === 'object') {
          this.data = { ...this.data, whiteboard: p.state as StudyRoomWhiteboardState };
        }
        break;
      }
      case 'room:ai:message': {
        const aiMsg = p.message as StudyRoomAIMessageItem | undefined;
        if (aiMsg && !this.data.aiMessages.some((m) => m.id === aiMsg.id)) {
          this.data = { ...this.data, aiMessages: [...this.data.aiMessages, aiMsg] };
        }
        break;
      }
      default:
        break;
    }
  }

  private handleIncomingEvent = (rawEvt: RoomRealtimeEvent) => {
    if (this.stopped || !rawEvt || !rawEvt.type) return;
    if (rawEvt.eventId) {
      if (this.seenEventIds.has(rawEvt.eventId)) return;
      this.seenEventIds.add(rawEvt.eventId);
      if (this.seenEventIds.size > 350) {
        const oldest = this.seenEventIds.values().next().value;
        if (oldest) this.seenEventIds.delete(oldest);
      }
    }

    const p = (rawEvt.payload || {}) as Record<string, unknown>;
    if (p.roomId && String(p.roomId) !== this.roomId) return;
    if (p.targetUserId && this.currentUserId && String(p.targetUserId) !== this.currentUserId) return;

    let shouldEmitSnapshot = false;

    switch (rawEvt.type) {
      case 'room:joined': {
        if (Array.isArray(p.onlineUserIds)) {
          this.onlineUserIds = p.onlineUserIds.map(String);
          shouldEmitSnapshot = true;
        }
        if (Array.isArray(p.voicePeers)) {
          this.voicePeers = p.voicePeers as VoicePeerInfo[];
          this.hasVoicePeersUpdate = true;
          shouldEmitSnapshot = true;
        }
        if (this.joinedOnce) {
          void this.hydrate({ silent: true });
        } else {
          this.joinedOnce = true;
        }
        break;
      }
      case 'room:presence': {
        if (Array.isArray(p.onlineUserIds)) {
          this.onlineUserIds = p.onlineUserIds.map(String);
          shouldEmitSnapshot = true;
        }
        if (Array.isArray(p.voicePeers)) {
          this.voicePeers = p.voicePeers as VoicePeerInfo[];
          this.hasVoicePeersUpdate = true;
          shouldEmitSnapshot = true;
        }
        break;
      }
      case 'webrtc:voice-peers':
      case 'webrtc:peer-joined':
      case 'webrtc:peer-left':
      case 'webrtc:voice-state':
      case 'webrtc:force-mute':
      case 'webrtc:force-muted': {
        if (Array.isArray(p.peers)) {
          this.voicePeers = p.peers as VoicePeerInfo[];
          this.hasVoicePeersUpdate = true;
          shouldEmitSnapshot = true;
        }
        break;
      }
      case 'room:wb:update':
      case 'room:wb:cleared': {
        const authorId = String(p.updatedBy || '');
        if (rawEvt.type === 'room:wb:cleared') {
          this.ephemeralStrokes = {};
          shouldEmitSnapshot = true;
        } else if (authorId) {
          const next: Record<string, EphemeralStrokeState> = {};
          let changed = false;
          for (const [k, v] of Object.entries(this.ephemeralStrokes)) {
            if (v.userId === authorId) changed = true;
            else next[k] = v;
          }
          if (changed) {
            this.ephemeralStrokes = next;
            shouldEmitSnapshot = true;
          }
        }
        break;
      }
      case 'room:cursor': {
        const uid = String(p.userId || '');
        if (!uid || uid === this.currentUserId) break;
        this.remoteCursors = {
          ...this.remoteCursors,
          [uid]: {
            userId: uid,
            displayName: String(p.displayName || 'Estudiante'),
            x: Number(p.x || 0),
            y: Number(p.y || 0),
            tool: typeof p.tool === 'string' ? p.tool : undefined,
            updatedAt: Date.now(),
          },
        };
        shouldEmitSnapshot = true;
        break;
      }
      case 'room:wb_stroke': {
        const nested =
          p.stroke && typeof p.stroke === 'object' ? (p.stroke as Record<string, unknown>) : p;
        const uid = String(p.userId || '');
        const strokeId = String(nested.strokeId || '');
        if (!uid || !strokeId || uid === this.currentUserId) break;
        const isEnd = Boolean(nested.ended);
        if (isEnd) {
          if (this.ephemeralStrokes[strokeId]) {
            const next = { ...this.ephemeralStrokes };
            delete next[strokeId];
            this.ephemeralStrokes = next;
            shouldEmitSnapshot = true;
          }
        } else {
          const pts = Array.isArray(nested.points)
            ? (nested.points as Array<{ x: number; y: number }>)
            : [];
          this.ephemeralStrokes = {
            ...this.ephemeralStrokes,
            [strokeId]: {
              strokeId,
              userId: uid,
              displayName: String(p.displayName || 'Estudiante'),
              color: String(nested.color || '#2563eb'),
              strokeWidth: Number(nested.strokeWidth || 3),
              points: pts,
              updatedAt: Date.now(),
            },
          };
          shouldEmitSnapshot = true;
        }
        break;
      }
      case 'room:typing': {
        const uid = String(p.userId || '');
        if (!uid || uid === this.currentUserId) break;
        const isTyping = Boolean(p.isTyping);
        const displayName = String(p.displayName || 'Estudiante');
        const existingTimer = this.typingTimers.get(uid);
        if (existingTimer) clearTimeout(existingTimer);

        if (!isTyping) {
          this.typingUsers = this.typingUsers.filter((t) => t.userId !== uid);
        } else {
          this.typingUsers = [
            ...this.typingUsers.filter((t) => t.userId !== uid),
            { userId: uid, displayName },
          ];
          const timer = setTimeout(() => {
            this.typingUsers = this.typingUsers.filter((t) => t.userId !== uid);
            this.typingTimers.delete(uid);
            this.emitSnapshot();
          }, 3500);
          this.typingTimers.set(uid, timer);
        }
        shouldEmitSnapshot = true;
        break;
      }
      case 'room:kicked': {
        this.kickedReason = String(p.reason || 'Has salido de la sala.');
        shouldEmitSnapshot = true;
        break;
      }
      default:
        break;
    }

    this.applyEventToCache(rawEvt);
    if (shouldEmitSnapshot || rawEvt.type === 'room:chat:new' || rawEvt.type === 'room:timer:update' || rawEvt.type === 'room:wb:update' || rawEvt.type === 'room:ai:message') {
      this.emitSnapshot();
    }
    this.eventListeners.forEach((fn) => fn(rawEvt));
  };

  private connectWs = async () => {
    if (this.stopped) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;

    const token = await getAuthToken();
    if (this.stopped || !token) {
      this.status = 'DISCONNECTED';
      this.emitSnapshot();
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`);
    this.ws = ws;

    ws.onopen = () => {
      if (this.stopped || this.ws !== ws) {
        ws.close();
        return;
      }
      this.attempt = 0;
      this.status = 'CONNECTED';
      ws.send(JSON.stringify({ type: 'room:join', payload: { roomId: this.roomId } }));
      this.emitSnapshot();
    };

    ws.onmessage = (evt) => {
      if (this.stopped) return;
      try {
        const parsed = JSON.parse(String(evt.data)) as RoomRealtimeEvent;
        this.handleIncomingEvent(parsed);
      } catch {
        // ignore malformed frame
      }
    };

    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      if (this.stopped) return;
      this.status = 'RECONNECTING';
      this.emitSnapshot();
      this.attempt += 1;
      const delayMs = Math.min(10000, 1200 * Math.pow(1.4, Math.min(this.attempt, 6)));
      this.reconnectTimer = setTimeout(() => {
        void this.connectWs();
      }, delayMs);
    };

    ws.onerror = () => {
      // triggers onclose
    };
  };

  private start(): void {
    void this.hydrate();
    void this.connectWs();

    if (typeof window !== 'undefined') {
      void getSupabaseBrowserClient().then((sb) => {
        if (this.stopped || !sb) return;
        const ch = sb.channel(`mystudent-room:${this.roomId}`);
        ch.on('broadcast', { event: 'mystudent_event' }, (msg) => {
          if (msg?.payload) {
            this.handleIncomingEvent(msg.payload as RoomRealtimeEvent);
          }
        }).subscribe();
        this.sbChannel = ch;
      });
    }

    this.heartbeatTimer = setInterval(() => {
      if (this.stopped) return;
      void apiFetch(`/api/study-rooms/${this.roomId}/heartbeat`, { method: 'POST' }).catch(() => {});
    }, 20_000);

    this.sweeperTimer = setInterval(() => {
      const now = Date.now();
      let changed = false;
      const nextCursors: Record<string, RemoteCursorState> = {};
      for (const [k, v] of Object.entries(this.remoteCursors)) {
        if (now - v.updatedAt < 6500) nextCursors[k] = v;
        else changed = true;
      }
      if (changed) this.remoteCursors = nextCursors;

      let strokeChanged = false;
      const nextStrokes: Record<string, EphemeralStrokeState> = {};
      for (const [k, v] of Object.entries(this.ephemeralStrokes)) {
        if (now - v.updatedAt < 5000) nextStrokes[k] = v;
        else strokeChanged = true;
      }
      if (strokeChanged) this.ephemeralStrokes = nextStrokes;
      if (changed || strokeChanged) this.emitSnapshot();
    }, 2500);
  }

  catchUpReconnect(): void {
    if (this.stopped) return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      void this.connectWs();
    }
    void this.hydrate({ silent: true });
  }

  sendRaw(type: string, payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type, payload }));
    return true;
  }

  sendCursor(x: number, y: number, tool?: string): void {
    const now = Date.now();
    if (now - this.lastCursorSentAt < 55) return;
    this.lastCursorSentAt = now;
    this.sendRaw('room:cursor', { roomId: this.roomId, x, y, tool });
  }

  sendEphemeralStroke(
    strokeId: string,
    color: string,
    strokeWidth: number,
    points: Array<{ x: number; y: number }>,
    ended = false
  ): void {
    const now = Date.now();
    if (!ended && now - this.lastStrokeSentAt < 45) return;
    this.lastStrokeSentAt = now;
    this.sendRaw('room:wb_stroke', {
      roomId: this.roomId,
      strokeId,
      color,
      strokeWidth,
      points,
      ended,
    });
  }

  sendTyping(isTyping: boolean): void {
    this.sendRaw('room:typing', { roomId: this.roomId, isTyping });
  }

  sendWebRtcSignal(type: string, payload: Record<string, unknown>): boolean {
    return this.sendRaw(type, { ...payload, roomId: this.roomId });
  }

  close(opts?: { sendLeave?: boolean }): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.sweeperTimer) clearInterval(this.sweeperTimer);
    for (const timer of this.typingTimers.values()) clearTimeout(timer);
    this.typingTimers.clear();

    if (this.ws) {
      try {
        if (opts?.sendLeave !== false && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'room:leave', payload: { roomId: this.roomId } }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    if (this.sbChannel) {
      try {
        void this.sbChannel.unsubscribe();
      } catch {
        // ignore
      }
      this.sbChannel = null;
    }

    this.stateListeners.clear();
    this.eventListeners.clear();
  }
}

// ---------------------------------------------------------------------------
// 2. Party Match Background Session
// ---------------------------------------------------------------------------

export interface PartyConnectionSnapshot {
  roomId: string;
  wsConnected: boolean;
  onlineUserIds: string[];
  voicePeers: PartyVoicePeer[];
  typingUsers: PartyTypingUser[];
  roomState: PartyRoomStateResponse | null;
  localStrokes: PartyDrawStroke[];
  kickedReason: string | null;
}

function makeEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

class PartyBackgroundSession {
  readonly roomId: string;
  private userId: string;
  private displayName: string;
  private inVoice = false;
  private muted = false;
  private speaking = false;

  private wsConnected = false;
  private onlineUserIds: string[] = [];
  private voicePeers: PartyVoicePeer[] = [];
  private typingUsers: PartyTypingUser[] = [];
  private roomState: PartyRoomStateResponse | null = null;
  private localStrokes: PartyDrawStroke[] = [];
  private kickedReason: string | null = null;

  private ws: WebSocket | null = null;
  private sbChannel: RealtimeChannel | null = null;
  private sbSubscribed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pgDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private seenEventIds = new Set<string>();
  private wsOnlineIds = new Set<string>();
  private sbOnlineIds = new Set<string>();
  private wsVoicePeers: PartyVoicePeer[] = [];
  private sbVoicePeers: PartyVoicePeer[] = [];

  private stateVersion = 0;
  private lastStateAppliedAt = 0;
  private inFlightFetch = false;
  private pendingFetch = false;
  private restoreStrokesOnSync = false;
  private stopped = false;

  private stateListeners = new Set<(snap: PartyConnectionSnapshot) => void>();
  private runtimeListeners = new Set<(payload: Record<string, unknown>) => void>();
  private onLifecycleChange?: (snap: PartyConnectionSnapshot) => void;

  constructor(
    opts: {
      roomId: string;
      userId: string;
      displayName: string;
      initialState?: PartyRoomStateResponse | null;
    },
    onLifecycleChange?: (snap: PartyConnectionSnapshot) => void
  ) {
    this.roomId = opts.roomId;
    this.userId = opts.userId;
    this.displayName = opts.displayName || 'Estudiante';
    this.onLifecycleChange = onLifecycleChange;
    if (opts.initialState) {
      this.applyRoomState(opts.initialState, { force: true, restoreStrokes: true });
    }
    this.start();
  }

  private emitSnapshot(): void {
    const snap = this.getSnapshot();
    this.stateListeners.forEach((fn) => fn(snap));
    this.onLifecycleChange?.(snap);
  }

  getSnapshot(): PartyConnectionSnapshot {
    return {
      roomId: this.roomId,
      wsConnected: this.wsConnected,
      onlineUserIds: this.onlineUserIds,
      voicePeers: this.voicePeers,
      typingUsers: this.typingUsers,
      roomState: this.roomState,
      localStrokes: this.localStrokes,
      kickedReason: this.kickedReason,
    };
  }

  subscribeState(fn: (snap: PartyConnectionSnapshot) => void): () => void {
    this.stateListeners.add(fn);
    fn(this.getSnapshot());
    return () => {
      this.stateListeners.delete(fn);
    };
  }

  subscribeRuntime(fn: (payload: Record<string, unknown>) => void): () => void {
    this.runtimeListeners.add(fn);
    return () => {
      this.runtimeListeners.delete(fn);
    };
  }

  updateVoiceMeta(meta: {
    userId?: string;
    displayName?: string;
    inVoice: boolean;
    muted: boolean;
    speaking: boolean;
  }): void {
    if (meta.userId) this.userId = meta.userId;
    if (meta.displayName) this.displayName = meta.displayName;
    this.inVoice = meta.inVoice;
    this.muted = meta.muted;
    this.speaking = meta.speaking;

    if (this.sbChannel && this.userId) {
      void this.sbChannel.track({
        userId: this.userId,
        displayName: this.displayName,
        status: 'ONLINE',
        inVoice: this.inVoice,
        muted: this.muted,
        speaking: this.speaking,
        lastSeenAt: Date.now(),
      });
    }
  }

  applyRoomState(
    next: PartyRoomStateResponse,
    opts?: { force?: boolean; restoreStrokes?: boolean }
  ): void {
    const nextVersion = Number(next.room.stateVersion || 0);
    if (!opts?.force && nextVersion > 0 && nextVersion < this.stateVersion) {
      return;
    }
    this.stateVersion = Math.max(this.stateVersion, nextVersion);
    this.lastStateAppliedAt = Date.now();
    const prevRoundId = this.roomState?.activeRound?.roundId;
    const nextRoundId = next.activeRound?.roundId;
    this.roomState = next;

    if (opts?.restoreStrokes || this.restoreStrokesOnSync || prevRoundId !== nextRoundId) {
      this.restoreStrokesOnSync = false;
      if (next.activeRound?.drawState?.strokes) {
        this.localStrokes = next.activeRound.drawState.strokes;
      } else if (prevRoundId !== nextRoundId) {
        this.localStrokes = [];
      }
    }
    this.emitSnapshot();
  }

  setLocalStrokes(updater: PartyDrawStroke[] | ((prev: PartyDrawStroke[]) => PartyDrawStroke[])): void {
    this.localStrokes = typeof updater === 'function' ? updater(this.localStrokes) : updater;
    this.emitSnapshot();
  }

  async fetchRoomState(opts?: {
    stateVersion?: number;
    reason?: string;
    force?: boolean;
    restoreStrokes?: boolean;
  }): Promise<void> {
    if (this.stopped) return;
    if (opts?.restoreStrokes) this.restoreStrokesOnSync = true;
    if (!opts?.force) {
      if (opts?.stateVersion && opts.stateVersion <= this.stateVersion) return;
      if (
        !opts?.stateVersion &&
        opts?.reason?.startsWith('pg_') &&
        Date.now() - this.lastStateAppliedAt < 500
      ) {
        return;
      }
    }
    if (this.inFlightFetch) {
      this.pendingFetch = true;
      return;
    }

    this.inFlightFetch = true;
    try {
      const next = await apiFetch<PartyRoomStateResponse>(
        `/api/party/rooms/${encodeURIComponent(this.roomId)}`
      );
      if (!this.stopped) {
        this.applyRoomState(next, { force: opts?.force, restoreStrokes: opts?.restoreStrokes });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (
        msg.includes('cerrada') ||
        msg.includes('no encontrada') ||
        msg.includes('no perteneces') ||
        msg.includes('suspendido')
      ) {
        this.kickedReason =
          err instanceof Error ? err.message : 'La sesión de la sala ha finalizado.';
        this.emitSnapshot();
      }
    } finally {
      this.inFlightFetch = false;
      if (this.pendingFetch && !this.stopped) {
        this.pendingFetch = false;
        void this.fetchRoomState({ force: true });
      }
    }
  }

  private syncMergedPresence(): void {
    const mergedIds = new Set<string>([...this.wsOnlineIds, ...this.sbOnlineIds]);
    if (this.userId) mergedIds.add(this.userId);
    this.onlineUserIds = Array.from(mergedIds);

    const peerMap = new Map<string, PartyVoicePeer>();
    for (const vp of this.sbVoicePeers) {
      if (vp?.userId) peerMap.set(vp.userId, vp);
    }
    for (const vp of this.wsVoicePeers) {
      if (vp?.userId) peerMap.set(vp.userId, vp);
    }
    this.voicePeers = Array.from(peerMap.values());
    this.emitSnapshot();
  }

  private recordTyping(typingUserId: string, typingName: string, isTyping: boolean): void {
    if (!typingUserId || typingUserId === this.userId) return;
    const prevTimer = this.typingTimers.get(typingUserId);
    if (prevTimer) {
      clearTimeout(prevTimer);
      this.typingTimers.delete(typingUserId);
    }
    if (!isTyping) {
      this.typingUsers = this.typingUsers.filter((u) => u.userId !== typingUserId);
      this.emitSnapshot();
      return;
    }
    const exists = this.typingUsers.some((u) => u.userId === typingUserId);
    if (exists) {
      this.typingUsers = this.typingUsers.map((u) =>
        u.userId === typingUserId ? { ...u, displayName: typingName } : u
      );
    } else {
      this.typingUsers = [...this.typingUsers, { userId: typingUserId, displayName: typingName }];
    }
    const timer = setTimeout(() => {
      this.typingTimers.delete(typingUserId);
      this.typingUsers = this.typingUsers.filter((u) => u.userId !== typingUserId);
      this.emitSnapshot();
    }, 3200);
    this.typingTimers.set(typingUserId, timer);
    this.emitSnapshot();
  }

  private appendChatMessage(msg: PartyChatMessageItem): void {
    if (!this.roomState) return;
    if (this.roomState.chatMessages.some((m) => m.id === msg.id)) return;
    this.roomState = {
      ...this.roomState,
      chatMessages: [...this.roomState.chatMessages.slice(-49), msg],
    };
    this.emitSnapshot();
  }

  private handleEvent = (evt: {
    type?: string;
    eventId?: string;
    payload?: Record<string, unknown>;
  }) => {
    if (this.stopped || !evt?.type) return;
    if (evt.eventId) {
      if (this.seenEventIds.has(evt.eventId)) return;
      this.seenEventIds.add(evt.eventId);
      if (this.seenEventIds.size > 400) {
        const oldest = this.seenEventIds.values().next().value;
        if (oldest) this.seenEventIds.delete(oldest);
      }
    }

    const p = (evt.payload || {}) as Record<string, unknown>;
    switch (evt.type) {
      case 'party:state':
      case 'party:match_finished': {
        const stateVersion =
          typeof p.stateVersion === 'number' && Number.isFinite(p.stateVersion)
            ? p.stateVersion
            : undefined;
        const reason = typeof p.reason === 'string' ? p.reason : undefined;
        void this.fetchRoomState({ stateVersion, reason });
        break;
      }
      case 'party:room_closed': {
        this.kickedReason = String(p.reason || 'La sala ha sido cerrada.');
        this.emitSnapshot();
        break;
      }
      case 'party:runtime_updated': {
        this.runtimeListeners.forEach((fn) => fn(p));
        break;
      }
      case 'room:joined':
      case 'room:presence': {
        if (Array.isArray(p.onlineUserIds)) {
          this.wsOnlineIds = new Set(p.onlineUserIds.map(String));
        }
        if (Array.isArray(p.voicePeers)) {
          this.wsVoicePeers = p.voicePeers as PartyVoicePeer[];
        }
        this.syncMergedPresence();
        break;
      }
      case 'webrtc:voice-peers':
      case 'webrtc:voice-state':
      case 'webrtc:peer-joined':
      case 'webrtc:peer-left':
      case 'webrtc:force-mute': {
        if (Array.isArray(p.peers)) {
          this.wsVoicePeers = p.peers as PartyVoicePeer[];
          this.syncMergedPresence();
        }
        break;
      }
      case 'party:typing': {
        if (typeof p.userId === 'string') {
          this.recordTyping(
            p.userId,
            typeof p.displayName === 'string' ? p.displayName : 'Estudiante',
            Boolean(p.isTyping)
          );
        }
        break;
      }
      case 'party:chat': {
        if (p.message) {
          const msg = p.message as PartyChatMessageItem;
          if (msg.senderId) this.recordTyping(msg.senderId, msg.senderName, false);
          this.appendChatMessage(msg);
        }
        break;
      }
      case 'party:draw_stroke': {
        if (typeof p.roundId === 'string' && p.stroke) {
          const stroke = p.stroke as PartyDrawStroke;
          if (stroke.userId && this.userId && stroke.userId === this.userId) break;
          if (this.roomState?.activeRound?.roundId === p.roundId) {
            const idx = this.localStrokes.findIndex((s) => s.strokeId === stroke.strokeId);
            if (idx >= 0) {
              const copy = [...this.localStrokes];
              copy[idx] = stroke;
              this.localStrokes = copy;
            } else {
              this.localStrokes = [...this.localStrokes, stroke];
            }
            this.emitSnapshot();
          }
        }
        break;
      }
      case 'party:draw_action': {
        if (
          typeof p.roundId === 'string' &&
          (p.action === 'undo' || p.action === 'clear')
        ) {
          if (p.userId && this.userId && String(p.userId) === this.userId) break;
          if (this.roomState?.activeRound?.roundId === p.roundId) {
            this.localStrokes = p.action === 'clear' ? [] : this.localStrokes.slice(0, -1);
            this.emitSnapshot();
          }
        }
        break;
      }
      case 'party:draw_sync': {
        if (typeof p.roundId === 'string' && Array.isArray(p.strokes)) {
          if (this.roomState?.activeRound?.roundId === p.roundId) {
            this.localStrokes = p.strokes as PartyDrawStroke[];
            this.emitSnapshot();
          }
        }
        break;
      }
      case 'room:kicked': {
        const targetId = p.targetUserId ? String(p.targetUserId) : '';
        if (targetId && this.userId && targetId !== this.userId) break;
        this.kickedReason = String(p.reason || 'Has sido retirado de la sala.');
        this.emitSnapshot();
        break;
      }
      default:
        break;
    }
  };

  private schedulePgRefresh(hint?: { stateVersion?: number; reason?: string }): void {
    if (this.pgDebounceTimer) clearTimeout(this.pgDebounceTimer);
    this.pgDebounceTimer = setTimeout(() => {
      this.pgDebounceTimer = null;
      if (!this.stopped) {
        void this.fetchRoomState(hint);
      }
    }, 140);
  }

  private connectWs = async (attempt = 0) => {
    if (this.stopped || typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const token = await getAuthToken();
    if (!token || this.stopped) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`);
    this.ws = ws;

    ws.onopen = () => {
      if (this.stopped || this.ws !== ws) {
        ws.close();
        return;
      }
      this.wsConnected = true;
      ws.send(JSON.stringify({ type: 'room:join', payload: { roomId: `party:${this.roomId}` } }));
      if (attempt > 0) {
        void this.fetchRoomState({ force: true, restoreStrokes: true });
      }
      this.emitSnapshot();
    };

    ws.onmessage = (msgEvt) => {
      try {
        const parsed = JSON.parse(String(msgEvt.data)) as {
          type?: string;
          eventId?: string;
          payload?: Record<string, unknown>;
        };
        this.handleEvent(parsed);
      } catch {
        // ignore malformed WS frame
      }
    };

    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      this.wsConnected = false;
      this.emitSnapshot();
      if (this.stopped) return;
      const delay = Math.min(8000, 900 * Math.pow(1.4, Math.min(attempt, 5)));
      this.reconnectTimer = setTimeout(() => void this.connectWs(attempt + 1), delay);
    };

    ws.onerror = () => {
      // triggers onclose
    };
  };

  private start(): void {
    if (!this.roomState) {
      void this.fetchRoomState({ force: true, restoreStrokes: true });
    }
    void this.connectWs(0);

    if (typeof window !== 'undefined') {
      void getSupabaseBrowserClient().then((sb) => {
        if (!sb || this.stopped) return;
        const channelId = `party:${this.roomId}`;
        const presenceKey = this.userId || `anon-${Math.random().toString(36).slice(2, 7)}`;
        const ch = sb.channel(`mystudent-room:${channelId}`, {
          config: {
            broadcast: { self: false },
            presence: { key: presenceKey },
          },
        });

        ch.on('broadcast', { event: 'mystudent_event' }, (msg) => {
          if (msg?.payload) {
            this.handleEvent(
              msg.payload as { type?: string; eventId?: string; payload?: Record<string, unknown> }
            );
          }
        })
          .on('broadcast', { event: 'party_draw' }, (msg) => {
            if (msg?.payload) {
              this.handleEvent(
                msg.payload as { type?: string; eventId?: string; payload?: Record<string, unknown> }
              );
            }
          })
          .on('broadcast', { event: 'party_typing' }, (msg) => {
            if (msg?.payload) {
              this.handleEvent(
                msg.payload as { type?: string; eventId?: string; payload?: Record<string, unknown> }
              );
            }
          })
          .on('presence', { event: 'sync' }, () => {
            const state = ch.presenceState<{
              userId?: string;
              displayName?: string;
              inVoice?: boolean;
              muted?: boolean;
              speaking?: boolean;
            }>();
            const ids = new Set<string>();
            const voiceList: PartyVoicePeer[] = [];
            for (const entries of Object.values(state)) {
              if (!Array.isArray(entries)) continue;
              for (const entry of entries) {
                if (!entry?.userId) continue;
                ids.add(entry.userId);
                if (entry.inVoice) {
                  voiceList.push({
                    userId: entry.userId,
                    displayName: entry.displayName || 'Estudiante',
                    muted: Boolean(entry.muted),
                    speaking: Boolean(entry.speaking),
                  });
                }
              }
            }
            this.sbOnlineIds = ids;
            this.sbVoicePeers = voiceList;
            this.syncMergedPresence();
          })
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'party_rooms', filter: `id=eq.${this.roomId}` },
            (payload) => {
              if (payload.eventType === 'DELETE') {
                this.kickedReason = 'La sala fue cerrada.';
                this.emitSnapshot();
                return;
              }
              const nextRow = (payload.new || {}) as Record<string, unknown>;
              if (String(nextRow.status || '') === 'CLOSED') {
                this.kickedReason = 'La sala fue cerrada.';
                this.emitSnapshot();
                return;
              }
              const ver = Number(nextRow.state_version || 0);
              this.schedulePgRefresh({
                stateVersion: Number.isFinite(ver) && ver > 0 ? ver : undefined,
                reason: 'pg_rooms',
              });
            }
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'party_room_players',
              filter: `room_id=eq.${this.roomId}`,
            },
            () => {
              this.schedulePgRefresh({ reason: 'pg_players' });
            }
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'party_rounds', filter: `room_id=eq.${this.roomId}` },
            () => {
              this.schedulePgRefresh({ reason: 'pg_rounds' });
            }
          )
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'party_chat_messages',
              filter: `room_id=eq.${this.roomId}`,
            },
            (payload) => {
              const row = (payload.new || {}) as Record<string, unknown>;
              if (!row.id || !row.content) return;
              this.appendChatMessage({
                id: String(row.id),
                roomId: String(row.room_id || this.roomId),
                senderId: row.sender_id ? String(row.sender_id) : null,
                senderName: String(row.sender_name || 'Sistema'),
                messageType:
                  row.message_type === 'GUESS_CORRECT' || row.message_type === 'SYSTEM'
                    ? row.message_type
                    : 'CHAT',
                content: String(row.content),
                createdAt: String(row.created_at || new Date().toISOString()),
              });
            }
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED' && !this.stopped) {
              this.sbSubscribed = true;
              if (this.userId) {
                void ch.track({
                  userId: this.userId,
                  displayName: this.displayName,
                  status: 'ONLINE',
                  inVoice: this.inVoice,
                  muted: this.muted,
                  speaking: this.speaking,
                  lastSeenAt: Date.now(),
                });
              }
            }
          });

        this.sbChannel = ch;
      });
    }
  }

  catchUpReconnect(): void {
    if (this.stopped) return;
    void this.fetchRoomState({ force: true, restoreStrokes: true });
    if (!this.ws || this.ws.readyState > WebSocket.OPEN) {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      void this.connectWs(1);
    }
    if (this.sbSubscribed && this.sbChannel && this.userId) {
      void this.sbChannel.track({
        userId: this.userId,
        displayName: this.displayName,
        status: 'ONLINE',
        inVoice: this.inVoice,
        muted: this.muted,
        speaking: this.speaking,
        lastSeenAt: Date.now(),
      });
    }
  }

  sendTyping(isTyping: boolean): boolean {
    const eventId = makeEventId();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'party:typing',
          payload: { roomId: `party:${this.roomId}`, isTyping },
        })
      );
      return true;
    }
    if (this.sbChannel && this.userId) {
      void this.sbChannel.send({
        type: 'broadcast',
        event: 'party_typing',
        payload: {
          type: 'party:typing',
          eventId,
          payload: {
            roomId: this.roomId,
            userId: this.userId,
            displayName: this.displayName,
            isTyping,
          },
        },
      });
      return true;
    }
    return false;
  }

  sendDrawStroke(roundId: string, stroke: PartyDrawStroke): boolean {
    const eventId = makeEventId();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'party:draw_stroke',
          payload: { roomId: `party:${this.roomId}`, roundId, stroke },
        })
      );
      return true;
    }
    if (this.sbChannel) {
      void this.sbChannel.send({
        type: 'broadcast',
        event: 'party_draw',
        payload: {
          type: 'party:draw_stroke',
          eventId,
          payload: { roomId: this.roomId, roundId, stroke },
        },
      });
      return true;
    }
    return false;
  }

  sendDrawAction(roundId: string, action: 'undo' | 'clear'): boolean {
    const eventId = makeEventId();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'party:draw_action',
          payload: { roomId: `party:${this.roomId}`, roundId, action },
        })
      );
      return true;
    }
    if (this.sbChannel) {
      void this.sbChannel.send({
        type: 'broadcast',
        event: 'party_draw',
        payload: {
          type: 'party:draw_action',
          eventId,
          payload: { roomId: this.roomId, roundId, action, userId: this.userId },
        },
      });
      return true;
    }
    return false;
  }

  close(opts?: { sendLeave?: boolean }): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pgDebounceTimer) clearTimeout(this.pgDebounceTimer);
    for (const timer of this.typingTimers.values()) clearTimeout(timer);
    this.typingTimers.clear();

    if (this.ws) {
      try {
        if (opts?.sendLeave !== false && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(
            JSON.stringify({ type: 'room:leave', payload: { roomId: `party:${this.roomId}` } })
          );
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    if (this.sbChannel) {
      try {
        void this.sbChannel.untrack();
      } catch {
        // ignore
      }
      try {
        void this.sbChannel.unsubscribe();
      } catch {
        // ignore
      }
      this.sbChannel = null;
    }

    this.stateListeners.clear();
    this.runtimeListeners.clear();
  }
}

// ---------------------------------------------------------------------------
// 3. Hide & Seek 3D Background Connection Controller
// ---------------------------------------------------------------------------

export type HideSeekConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'unauthenticated';

export interface HideSeekConnectionSnapshot {
  connection: HideSeekConnectionState;
  profileId: string;
  displayName: string;
  rooms: HideSeekPublicRoom[];
  room: HideSeekRoomState | null;
  gameSnapshot: HideSeekGameSnapshot | null;
  error: string;
  notice: string;
}

const HIDE_SEEK_RESUME_KEY = 'mystudent:hide-seek:resume';
const HIDE_SEEK_CONN_TIMEOUT_MS = 10_000;
const HIDE_SEEK_MAX_RECONNECT_MS = 15_000;

function readHideSeekResume(): ResumeCredentials | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.sessionStorage.getItem(HIDE_SEEK_RESUME_KEY);
    if (!stored) return null;
    const value: unknown = JSON.parse(stored);
    if (
      typeof value === 'object' &&
      value !== null &&
      'roomId' in value &&
      'resumeToken' in value &&
      typeof value.roomId === 'string' &&
      typeof value.resumeToken === 'string' &&
      value.roomId.length > 0 &&
      value.resumeToken.length > 0
    ) {
      return { roomId: value.roomId, resumeToken: value.resumeToken };
    }
  } catch {
    // ignore
  }
  return null;
}

function writeHideSeekResume(credentials: ResumeCredentials | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!credentials) {
      window.sessionStorage.removeItem(HIDE_SEEK_RESUME_KEY);
    } else {
      window.sessionStorage.setItem(HIDE_SEEK_RESUME_KEY, JSON.stringify(credentials));
    }
  } catch {
    // ignore
  }
}

class HideSeekBackgroundController {
  private connection: HideSeekConnectionState = 'idle';
  private profileId = '';
  private displayName = '';
  private rooms: HideSeekPublicRoom[] = [];
  private room: HideSeekRoomState | null = null;
  private gameSnapshot: HideSeekGameSnapshot | null = null;
  private error = '';
  private notice = '';

  private socket: WebSocket | null = null;
  private authenticated = false;
  private connecting = false;
  private wantConnected = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectionTimeout: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private resume: ResumeCredentials | null = readHideSeekResume();

  private listeners = new Set<(snap: HideSeekConnectionSnapshot) => void>();
  private onLifecycleChange?: (snap: HideSeekConnectionSnapshot) => void;

  constructor(onLifecycleChange?: (snap: HideSeekConnectionSnapshot) => void) {
    this.onLifecycleChange = onLifecycleChange;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
    this.onLifecycleChange?.(snap);
  }

  getSnapshot(): HideSeekConnectionSnapshot {
    return {
      connection: this.connection,
      profileId: this.profileId,
      displayName: this.displayName,
      rooms: this.rooms,
      room: this.room,
      gameSnapshot: this.gameSnapshot,
      error: this.error,
      notice: this.notice,
    };
  }

  subscribe(fn: (snap: HideSeekConnectionSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => {
      this.listeners.delete(fn);
    };
  }

  setError(msg: string): void {
    this.error = msg;
    this.emit();
  }

  setNotice(msg: string): void {
    this.notice = msg;
    this.emit();
  }

  hasActiveMatch(): boolean {
    return this.room !== null || this.resume !== null;
  }

  ensureConnected(): void {
    this.wantConnected = true;
    void this.connect();
  }

  reconnectNow(): void {
    this.wantConnected = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.clearConnectionTimeout();
    if (this.socket) {
      try {
        this.socket.onclose = null;
        this.socket.close();
      } catch {
        // ignore
      }
      this.socket = null;
    }
    this.authenticated = false;
    this.connecting = false;
    this.reconnectAttempt = 0;
    this.error = '';
    void this.connect();
  }

  private clearConnectionTimeout(): void {
    if (this.connectionTimeout) {
      clearTimeout(this.connectionTimeout);
      this.connectionTimeout = null;
    }
  }

  private scheduleReconnect(): void {
    if (!this.wantConnected || this.reconnectTimer) return;
    this.reconnectAttempt += 1;
    const exponent = Math.min(this.reconnectAttempt - 1, 5);
    const delay = Math.min(HIDE_SEEK_MAX_RECONNECT_MS, 800 * 2 ** exponent);
    this.connection = 'reconnecting';
    this.emit();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }

  private async connect(): Promise<void> {
    if (!this.wantConnected || this.connecting || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      return;
    }
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.connecting = true;
    this.connection = this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting';
    this.error = '';
    this.emit();

    try {
      const accessToken = await getAuthToken();
      if (!this.wantConnected) return;
      if (!accessToken) {
        this.authenticated = false;
        this.connection = 'unauthenticated';
        this.error = 'Inicia sesión en MyStudent para acceder al lobby.';
        this.emit();
        return;
      }

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}${HIDE_SEEK_WS_PATH}`;
      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        this.error = 'No se pudo abrir la conexión con el servidor de juego.';
        this.scheduleReconnect();
        return;
      }

      this.socket = socket;
      this.authenticated = false;
      this.clearConnectionTimeout();
      this.connectionTimeout = setTimeout(() => {
        if (this.socket !== socket) return;
        this.error = 'La conexión tardó demasiado. Se volverá a intentar automáticamente.';
        this.emit();
        try {
          socket.close();
        } catch {
          // ignore
        }
      }, HIDE_SEEK_CONN_TIMEOUT_MS);

      socket.onopen = () => {
        if (!this.wantConnected || this.socket !== socket) {
          socket.close();
          return;
        }
        const authMessage: HideSeekClientMessage = {
          protocol: HIDE_SEEK_PROTOCOL_VERSION,
          type: 'auth',
          payload: {
            accessToken,
            ...(this.resume ? { resume: this.resume } : {}),
          },
        };
        try {
          socket.send(JSON.stringify(authMessage));
        } catch {
          this.error = 'No se pudo autenticar la conexión.';
          this.emit();
          socket.close();
        }
      };

      socket.onmessage = (event) => {
        if (!this.wantConnected || this.socket !== socket) return;
        let parsed: unknown;
        try {
          parsed = JSON.parse(String(event.data));
        } catch {
          this.error = 'El servidor respondió con un mensaje ilegible.';
          this.emit();
          return;
        }
        if (
          typeof parsed !== 'object' ||
          parsed === null ||
          !('protocol' in parsed) ||
          parsed.protocol !== HIDE_SEEK_PROTOCOL_VERSION ||
          !('type' in parsed) ||
          typeof parsed.type !== 'string'
        ) {
          return;
        }

        const message = parsed as HideSeekServerMessage;
        switch (message.type) {
          case 'auth:ok': {
            this.clearConnectionTimeout();
            this.authenticated = true;
            this.reconnectAttempt = 0;
            this.connection = 'connected';
            this.error = '';
            this.profileId = message.payload.profileId;
            this.displayName = message.payload.displayName;
            this.sendMessage({
              protocol: HIDE_SEEK_PROTOCOL_VERSION,
              type: 'room:list',
              payload: {},
            });
            this.emit();
            break;
          }
          case 'room:list': {
            this.rooms = Array.isArray(message.payload.rooms) ? message.payload.rooms : [];
            this.emit();
            break;
          }
          case 'room:state': {
            this.room = message.payload.room;
            if (message.payload.room.phase === 'LOBBY') {
              this.gameSnapshot = null;
            }
            this.notice = '';
            this.emit();
            break;
          }
          case 'game:state': {
            this.gameSnapshot = message.payload.state;
            this.emit();
            break;
          }
          case 'room:session': {
            const credentials: ResumeCredentials = {
              roomId: message.payload.roomId,
              resumeToken: message.payload.resumeToken,
            };
            this.resume = credentials;
            writeHideSeekResume(credentials);
            break;
          }
          case 'room:left': {
            this.room = null;
            this.gameSnapshot = null;
            this.resume = null;
            writeHideSeekResume(null);
            this.notice = 'Has salido de la sala.';
            this.emit();
            break;
          }
          case 'game:error': {
            if (message.payload.code === 'resume_invalid') {
              this.resume = null;
              writeHideSeekResume(null);
              this.room = null;
              this.gameSnapshot = null;
              this.notice = 'La plaza anterior expiró. Ya puedes crear o unirte a otra sala.';
              this.emit();
              socket.close(4003, 'Resume token expired');
              break;
            }
            this.error =
              message.payload.message ||
              `El servidor rechazó la solicitud (${message.payload.code}).`;
            this.emit();
            break;
          }
          default:
            break;
        }
      };

      socket.onerror = () => {
        if (this.socket === socket) {
          this.error = 'Error de red al conectar con el servidor del lobby.';
          this.emit();
        }
      };

      socket.onclose = () => {
        this.clearConnectionTimeout();
        if (this.socket === socket) this.socket = null;
        this.authenticated = false;
        if (!this.wantConnected) return;
        this.connection = 'reconnecting';
        this.emit();
        this.scheduleReconnect();
      };
    } catch {
      if (this.wantConnected) {
        this.error = 'No se pudo comprobar la sesión. Comprueba tu conexión e inténtalo de nuevo.';
        this.scheduleReconnect();
      }
    } finally {
      this.connecting = false;
    }
  }

  sendMessage(message: HideSeekClientMessage): boolean {
    if (!this.authenticated || !this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.error = 'No hay una conexión autenticada con el servidor. Espera o vuelve a intentar.';
      this.emit();
      return false;
    }
    try {
      this.socket.send(JSON.stringify(message));
      return true;
    } catch {
      this.error = 'No se pudo enviar la solicitud. Comprueba tu conexión e inténtalo de nuevo.';
      this.emit();
      return false;
    }
  }

  leaveRoom(): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN && this.authenticated) {
      this.sendMessage({
        protocol: HIDE_SEEK_PROTOCOL_VERSION,
        type: 'room:leave',
        payload: {},
      });
    }
    this.room = null;
    this.gameSnapshot = null;
    this.resume = null;
    writeHideSeekResume(null);
    this.emit();
  }

  disconnectIfIdle(): void {
    if (this.room !== null || this.resume !== null) return;
    this.disconnect({ clearResume: false });
  }

  disconnect(opts?: { clearResume?: boolean }): void {
    this.wantConnected = false;
    this.authenticated = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.clearConnectionTimeout();
    if (this.socket) {
      const s = this.socket;
      this.socket = null;
      s.onopen = null;
      s.onmessage = null;
      s.onerror = null;
      s.onclose = null;
      try {
        s.close();
      } catch {
        // ignore
      }
    }
    if (opts?.clearResume) {
      this.room = null;
      this.gameSnapshot = null;
      this.resume = null;
      writeHideSeekResume(null);
    }
    this.connection = 'idle';
    this.emit();
  }
}

// ---------------------------------------------------------------------------
// 4. Unified BackgroundConnectionManager Singleton
// ---------------------------------------------------------------------------

export class BackgroundConnectionManager {
  private studyRooms = new Map<string, StudyRoomBackgroundSession>();
  private partySession: PartyBackgroundSession | null = null;
  readonly hideSeek: HideSeekBackgroundController;

  private studyRoomLifecycleListeners = new Set<(snap: StudyRoomConnectionSnapshot) => void>();
  private partyLifecycleListeners = new Set<(snap: PartyConnectionSnapshot | null) => void>();
  private hideSeekLifecycleListeners = new Set<(snap: HideSeekConnectionSnapshot) => void>();

  constructor() {
    this.hideSeek = new HideSeekBackgroundController((snap) => {
      this.hideSeekLifecycleListeners.forEach((fn) => fn(snap));
    });
  }

  subscribeStudyRoomLifecycle(fn: (snap: StudyRoomConnectionSnapshot) => void): () => void {
    this.studyRoomLifecycleListeners.add(fn);
    return () => {
      this.studyRoomLifecycleListeners.delete(fn);
    };
  }

  subscribePartyLifecycle(fn: (snap: PartyConnectionSnapshot | null) => void): () => void {
    this.partyLifecycleListeners.add(fn);
    return () => {
      this.partyLifecycleListeners.delete(fn);
    };
  }

  subscribeHideSeekLifecycle(fn: (snap: HideSeekConnectionSnapshot) => void): () => void {
    this.hideSeekLifecycleListeners.add(fn);
    return () => {
      this.hideSeekLifecycleListeners.delete(fn);
    };
  }

  // ---- Study Rooms ----
  ensureStudyRoom(roomId: string, currentUserId: string): StudyRoomBackgroundSession {
    const existing = this.studyRooms.get(roomId);
    if (existing) {
      existing.currentUserId = currentUserId;
      return existing;
    }
    const created = new StudyRoomBackgroundSession(roomId, currentUserId, (snap) => {
      this.studyRoomLifecycleListeners.forEach((fn) => fn(snap));
    });
    this.studyRooms.set(roomId, created);
    return created;
  }

  getStudyRoom(roomId: string): StudyRoomBackgroundSession | null {
    return this.studyRooms.get(roomId) || null;
  }

  getActiveStudyRoomIds(): string[] {
    return Array.from(this.studyRooms.keys());
  }

  closeStudyRoom(roomId: string, opts?: { sendLeave?: boolean }): void {
    const session = this.studyRooms.get(roomId);
    if (!session) return;
    session.close(opts);
    this.studyRooms.delete(roomId);
  }

  // ---- Party ----
  ensurePartyRoom(opts: {
    roomId: string;
    userId: string;
    displayName: string;
    initialState?: PartyRoomStateResponse | null;
  }): PartyBackgroundSession {
    if (this.partySession && this.partySession.roomId === opts.roomId) {
      if (opts.initialState) {
        this.partySession.applyRoomState(opts.initialState, { force: true, restoreStrokes: true });
      }
      return this.partySession;
    }
    if (this.partySession) {
      this.partySession.close({ sendLeave: true });
      this.partySession = null;
    }
    const created = new PartyBackgroundSession(opts, (snap) => {
      this.partyLifecycleListeners.forEach((fn) => fn(snap));
    });
    this.partySession = created;
    this.partyLifecycleListeners.forEach((fn) => fn(created.getSnapshot()));
    return created;
  }

  getPartyRoom(): PartyBackgroundSession | null {
    return this.partySession;
  }

  closePartyRoom(roomId?: string, opts?: { sendLeave?: boolean }): void {
    if (!this.partySession) return;
    if (roomId && this.partySession.roomId !== roomId) return;
    this.partySession.close(opts);
    this.partySession = null;
    this.partyLifecycleListeners.forEach((fn) => fn(null));
  }

  // ---- Catch-up & Lifecycle ----
  catchUpAll(): void {
    for (const room of this.studyRooms.values()) {
      room.catchUpReconnect();
    }
    if (this.partySession) {
      this.partySession.catchUpReconnect();
    }
    if (this.hideSeek.hasActiveMatch()) {
      this.hideSeek.reconnectNow();
    }
  }

  releaseIdleConnections(currentRoute: string): void {
    if (currentRoute !== 'games') {
      this.hideSeek.disconnectIfIdle();
    }
  }

  getOpenConnectionCount(): number {
    let count = this.studyRooms.size;
    if (this.partySession) count += 1;
    if (this.hideSeek.getSnapshot().connection !== 'idle') count += 1;
    return count;
  }

  disconnectAll(opts?: { sendLeave?: boolean; clearHideSeekResume?: boolean }): void {
    for (const roomId of Array.from(this.studyRooms.keys())) {
      this.closeStudyRoom(roomId, { sendLeave: opts?.sendLeave });
    }
    if (this.partySession) {
      this.closePartyRoom(undefined, { sendLeave: opts?.sendLeave });
    }
    this.hideSeek.disconnect({ clearResume: opts?.clearHideSeekResume ?? true });
  }
}

export const backgroundConnectionManager = new BackgroundConnectionManager();
