import { useCallback, useEffect, useRef, useState } from 'react';
import { getAuthToken } from '../../lib/api.ts';
import { getSupabaseBrowserClient } from '../../lib/supabase.ts';

export type RoomRealtimeStatus = 'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED';

export interface RemoteCursorState {
  userId: string;
  displayName: string;
  x: number;
  y: number;
  tool?: string;
  updatedAt: number;
}

export interface EphemeralStrokeState {
  strokeId: string;
  userId: string;
  displayName: string;
  color: string;
  strokeWidth: number;
  points: Array<{ x: number; y: number }>;
  updatedAt: number;
}

export interface VoicePeerInfo {
  userId: string;
  displayName: string;
  muted: boolean;
  speaking: boolean;
}

export interface RoomRealtimeEvent {
  type: string;
  eventId?: string;
  payload?: Record<string, unknown>;
}

interface UseRoomRealtimeOptions {
  roomId: string;
  currentUserId: string;
  onEvent: (evt: RoomRealtimeEvent) => void;
  onReconnected?: () => void;
}

export function useRoomRealtime({
  roomId,
  currentUserId,
  onEvent,
  onReconnected,
}: UseRoomRealtimeOptions) {
  const [status, setStatus] = useState<RoomRealtimeStatus>('RECONNECTING');
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [voicePeers, setVoicePeers] = useState<VoicePeerInfo[]>([]);
  const [hasVoicePeersUpdate, setHasVoicePeersUpdate] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Array<{ userId: string; displayName: string }>>([]);
  const [remoteCursors, setRemoteCursors] = useState<Record<string, RemoteCursorState>>({});
  const [ephemeralStrokes, setEphemeralStrokes] = useState<Record<string, EphemeralStrokeState>>({});

  const wsRef = useRef<WebSocket | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const onReconnectedRef = useRef(onReconnected);
  onReconnectedRef.current = onReconnected;
  const joinedOnceRef = useRef(false);
  const seenEventIdsRef = useRef<Set<string>>(new Set());

  const lastCursorSentRef = useRef(0);
  const lastStrokeSentRef = useRef(0);
  const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const handleIncomingEvent = useCallback(
    (rawEvt: RoomRealtimeEvent) => {
      if (!rawEvt || !rawEvt.type) return;
      if (rawEvt.eventId) {
        if (seenEventIdsRef.current.has(rawEvt.eventId)) return;
        seenEventIdsRef.current.add(rawEvt.eventId);
        if (seenEventIdsRef.current.size > 300) {
          const oldest = seenEventIdsRef.current.values().next().value;
          if (oldest) seenEventIdsRef.current.delete(oldest);
        }
      }
      const p = (rawEvt.payload || {}) as Record<string, unknown>;
      if (p.roomId && String(p.roomId) !== roomId) return;
      if (p.targetUserId && currentUserId && String(p.targetUserId) !== currentUserId) return;

      switch (rawEvt.type) {
        case 'room:joined': {
          if (Array.isArray(p.onlineUserIds)) {
            setOnlineUserIds(p.onlineUserIds.map(String));
          }
          if (Array.isArray(p.voicePeers)) {
            setVoicePeers(p.voicePeers as VoicePeerInfo[]);
            setHasVoicePeersUpdate(true);
          }
          if (joinedOnceRef.current) {
            onReconnectedRef.current?.();
          } else {
            joinedOnceRef.current = true;
          }
          break;
        }
        case 'room:presence': {
          if (Array.isArray(p.onlineUserIds)) {
            setOnlineUserIds(p.onlineUserIds.map(String));
          }
          if (Array.isArray(p.voicePeers)) {
            setVoicePeers(p.voicePeers as VoicePeerInfo[]);
            setHasVoicePeersUpdate(true);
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
            setVoicePeers(p.peers as VoicePeerInfo[]);
            setHasVoicePeersUpdate(true);
          }
          break;
        }
        case 'room:wb:update':
        case 'room:wb:cleared': {
          const authorId = String(p.updatedBy || '');
          if (rawEvt.type === 'room:wb:cleared') {
            setEphemeralStrokes({});
          } else if (authorId) {
            setEphemeralStrokes((prev) => {
              let changed = false;
              const next: Record<string, EphemeralStrokeState> = {};
              for (const [k, v] of Object.entries(prev)) {
                if (v.userId === authorId) {
                  changed = true;
                } else {
                  next[k] = v;
                }
              }
              return changed ? next : prev;
            });
          }
          break;
        }
        case 'room:cursor': {
          const uid = String(p.userId || '');
          if (!uid || uid === currentUserId) break;
          setRemoteCursors((prev) => ({
            ...prev,
            [uid]: {
              userId: uid,
              displayName: String(p.displayName || 'Estudiante'),
              x: Number(p.x || 0),
              y: Number(p.y || 0),
              tool: typeof p.tool === 'string' ? p.tool : undefined,
              updatedAt: Date.now(),
            },
          }));
          break;
        }
        case 'room:wb_stroke': {
          const nested =
            p.stroke && typeof p.stroke === 'object' ? (p.stroke as Record<string, unknown>) : p;
          const uid = String(p.userId || '');
          const strokeId = String(nested.strokeId || '');
          if (!uid || !strokeId || uid === currentUserId) break;
          const isEnd = Boolean(nested.ended);
          if (isEnd) {
            setEphemeralStrokes((prev) => {
              if (!prev[strokeId]) return prev;
              const next = { ...prev };
              delete next[strokeId];
              return next;
            });
          } else {
            const pts = Array.isArray(nested.points)
              ? (nested.points as Array<{ x: number; y: number }>)
              : [];
            setEphemeralStrokes((prev) => ({
              ...prev,
              [strokeId]: {
                strokeId,
                userId: uid,
                displayName: String(p.displayName || 'Estudiante'),
                color: String(nested.color || '#2563eb'),
                strokeWidth: Number(nested.strokeWidth || 3),
                points: pts,
                updatedAt: Date.now(),
              },
            }));
          }
          break;
        }
        case 'room:typing': {
          const uid = String(p.userId || '');
          if (!uid || uid === currentUserId) break;
          const isTyping = Boolean(p.isTyping);
          const displayName = String(p.displayName || 'Estudiante');
          const existingTimer = typingTimersRef.current.get(uid);
          if (existingTimer) clearTimeout(existingTimer);

          if (!isTyping) {
            setTypingUsers((prev) => prev.filter((t) => t.userId !== uid));
          } else {
            setTypingUsers((prev) => {
              const without = prev.filter((t) => t.userId !== uid);
              return [...without, { userId: uid, displayName }];
            });
            const timer = setTimeout(() => {
              setTypingUsers((prev) => prev.filter((t) => t.userId !== uid));
              typingTimersRef.current.delete(uid);
            }, 3500);
            typingTimersRef.current.set(uid, timer);
          }
          break;
        }
        default:
          break;
      }

      onEventRef.current(rawEvt);
    },
    [roomId, currentUserId]
  );

  // Stale cursor & ephemeral stroke sweeper
  useEffect(() => {
    const interval = setInterval(() => {
      const now = Date.now();
      setRemoteCursors((prev) => {
        let changed = false;
        const next: Record<string, RemoteCursorState> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (now - v.updatedAt < 6500) {
            next[k] = v;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      setEphemeralStrokes((prev) => {
        let changed = false;
        const next: Record<string, EphemeralStrokeState> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (now - v.updatedAt < 5000) {
            next[k] = v;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 2500);
    return () => clearInterval(interval);
  }, []);

  // Connect authenticated /ws + Supabase room broadcast channel
  useEffect(() => {
    setHasVoicePeersUpdate(false);
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let sbChannel: { unsubscribe: () => void } | null = null;
    joinedOnceRef.current = false;

    const connectWs = async () => {
      if (!active) return;
      if (
        wsRef.current &&
        (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }
      const token = await getAuthToken();
      if (!active || !token) {
        setStatus('DISCONNECTED');
        return;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) {
          ws.close();
          return;
        }
        attempt = 0;
        setStatus('CONNECTED');
        ws.send(JSON.stringify({ type: 'room:join', payload: { roomId } }));
      };

      ws.onmessage = (evt) => {
        if (!active) return;
        try {
          const parsed = JSON.parse(String(evt.data)) as RoomRealtimeEvent;
          handleIncomingEvent(parsed);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (!active) return;
        setStatus('RECONNECTING');
        attempt += 1;
        const delayMs = Math.min(10000, 1200 * Math.pow(1.4, Math.min(attempt, 6)));
        reconnectTimer = setTimeout(() => {
          void connectWs();
        }, delayMs);
      };

      ws.onerror = () => {
        // triggers onclose
      };
    };

    void connectWs();

    const handleResume = () => {
      if (!active) return;
      if (document.visibilityState === 'hidden') return;
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        void connectWs();
      }
    };

    window.addEventListener('online', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    // Multi-instance fallback via Supabase Broadcast
    void getSupabaseBrowserClient().then((sb) => {
      if (!active || !sb) return;
      const ch = sb.channel(`mystudent-room:${roomId}`);
      ch.on('broadcast', { event: 'mystudent_event' }, (msg) => {
        if (msg?.payload) {
          handleIncomingEvent(msg.payload as RoomRealtimeEvent);
        }
      }).subscribe();
      sbChannel = ch;
    });

    return () => {
      active = false;
      window.removeEventListener('online', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      for (const t of typingTimersRef.current.values()) clearTimeout(t);
      typingTimersRef.current.clear();

      if (wsRef.current) {
        try {
          if (wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'room:leave', payload: { roomId } }));
          }
          wsRef.current.close();
        } catch {
          // ignore close errors
        }
        wsRef.current = null;
      }
      if (sbChannel) {
        try {
          sbChannel.unsubscribe();
        } catch {
          // ignore unsubscribe errors
        }
      }
    };
  }, [roomId, handleIncomingEvent]);

  const sendRaw = useCallback((type: string, payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type, payload }));
    return true;
  }, []);

  const sendCursor = useCallback(
    (x: number, y: number, tool?: string) => {
      const now = Date.now();
      if (now - lastCursorSentRef.current < 55) return;
      lastCursorSentRef.current = now;
      sendRaw('room:cursor', { roomId, x, y, tool });
    },
    [roomId, sendRaw]
  );

  const sendEphemeralStroke = useCallback(
    (
      strokeId: string,
      color: string,
      strokeWidth: number,
      points: Array<{ x: number; y: number }>,
      ended = false
    ) => {
      const now = Date.now();
      if (!ended && now - lastStrokeSentRef.current < 45) return;
      lastStrokeSentRef.current = now;
      sendRaw('room:wb_stroke', { roomId, strokeId, color, strokeWidth, points, ended });
    },
    [roomId, sendRaw]
  );

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      sendRaw('room:typing', { roomId, isTyping });
    },
    [roomId, sendRaw]
  );

  const sendWebRtcSignal = useCallback(
    (type: string, payload: Record<string, unknown>) => {
      return sendRaw(type, { ...payload, roomId });
    },
    [roomId, sendRaw]
  );

  return {
    status,
    onlineUserIds,
    voicePeers,
    hasVoicePeersUpdate,
    typingUsers,
    remoteCursors,
    ephemeralStrokes,
    sendCursor,
    sendEphemeralStroke,
    sendTyping,
    sendWebRtcSignal,
  };
}
