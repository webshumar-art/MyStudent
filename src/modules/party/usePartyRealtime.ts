import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getAuthToken } from '../../lib/api.ts';
import { getSupabaseBrowserClient } from '../../lib/supabase.ts';
import type { PartyChatMessageItem, PartyDrawStroke } from '../../types/party.ts';

export interface PartyVoicePeer {
  userId: string;
  displayName: string;
  muted: boolean;
  speaking: boolean;
}

export interface PartyTypingUser {
  userId: string;
  displayName: string;
}

interface PartyPresencePayload {
  userId: string;
  displayName: string;
  status: 'ONLINE';
  inVoice: boolean;
  muted: boolean;
  speaking: boolean;
  lastSeenAt: number;
}

export interface UsePartyRealtimeOptions {
  roomId: string | null;
  userId?: string;
  displayName?: string;
  inVoice?: boolean;
  muted?: boolean;
  speaking?: boolean;
  onStateRefresh: (hint?: { stateVersion?: number; reason?: string }) => void;
  onCatchUpSync?: () => void;
  onChatMessage: (msg: PartyChatMessageItem) => void;
  onDrawStroke: (roundId: string, stroke: PartyDrawStroke) => void;
  onDrawAction: (roundId: string, action: 'undo' | 'clear') => void;
  onDrawSync?: (roundId: string, strokes: PartyDrawStroke[]) => void;
  onRuntimeUpdated?: (payload: Record<string, unknown>) => void;
  onKicked?: (reason: string) => void;
}

function makeEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function usePartyRealtime(options: UsePartyRealtimeOptions) {
  const {
    roomId,
    userId,
    displayName,
    inVoice = false,
    muted = false,
    speaking = false,
  } = options;

  const [wsConnected, setWsConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [voicePeers, setVoicePeers] = useState<PartyVoicePeer[]>([]);
  const [typingUsers, setTypingUsers] = useState<PartyTypingUser[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const sbChannelRef = useRef<RealtimeChannel | null>(null);
  const cbRef = useRef(options);
  cbRef.current = options;

  const userIdRef = useRef(userId || '');
  userIdRef.current = userId || '';

  const presenceMetaRef = useRef({
    userId: userId || '',
    displayName: displayName || 'Estudiante',
    inVoice,
    muted,
    speaking,
  });
  presenceMetaRef.current = {
    userId: userId || '',
    displayName: displayName || 'Estudiante',
    inVoice,
    muted,
    speaking,
  };

  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const wsOnlineIdsRef = useRef<Set<string>>(new Set());
  const sbOnlineIdsRef = useRef<Set<string>>(new Set());
  const wsVoicePeersRef = useRef<PartyVoicePeer[]>([]);
  const sbVoicePeersRef = useRef<PartyVoicePeer[]>([]);
  const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const syncMergedPresence = useCallback(() => {
    const mergedIds = new Set<string>([...wsOnlineIdsRef.current, ...sbOnlineIdsRef.current]);
    if (userIdRef.current) mergedIds.add(userIdRef.current);
    setOnlineUserIds(Array.from(mergedIds));

    const peerMap = new Map<string, PartyVoicePeer>();
    for (const vp of sbVoicePeersRef.current) {
      if (vp?.userId) peerMap.set(vp.userId, vp);
    }
    for (const vp of wsVoicePeersRef.current) {
      if (vp?.userId) peerMap.set(vp.userId, vp);
    }
    setVoicePeers(Array.from(peerMap.values()));
  }, []);

  useEffect(() => {
    if (!roomId) {
      setWsConnected(false);
      setOnlineUserIds([]);
      setVoicePeers([]);
      setTypingUsers([]);
      return;
    }

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pgDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    let sbSubscribed = false;
    const channelId = `party:${roomId}`;

    seenEventIdsRef.current.clear();
    wsOnlineIdsRef.current.clear();
    sbOnlineIdsRef.current.clear();
    wsVoicePeersRef.current = [];
    sbVoicePeersRef.current = [];
    for (const timer of typingTimersRef.current.values()) {
      clearTimeout(timer);
    }
    typingTimersRef.current.clear();

    const recordTyping = (typingUserId: string, typingName: string, isTyping: boolean) => {
      if (!typingUserId || typingUserId === userIdRef.current) return;
      const prevTimer = typingTimersRef.current.get(typingUserId);
      if (prevTimer) {
        clearTimeout(prevTimer);
        typingTimersRef.current.delete(typingUserId);
      }
      if (!isTyping) {
        setTypingUsers((prev) => prev.filter((u) => u.userId !== typingUserId));
        return;
      }
      setTypingUsers((prev) => {
        const exists = prev.some((u) => u.userId === typingUserId);
        if (exists) {
          return prev.map((u) => (u.userId === typingUserId ? { ...u, displayName: typingName } : u));
        }
        return [...prev, { userId: typingUserId, displayName: typingName }];
      });
      const timer = setTimeout(() => {
        typingTimersRef.current.delete(typingUserId);
        setTypingUsers((prev) => prev.filter((u) => u.userId !== typingUserId));
      }, 3200);
      typingTimersRef.current.set(typingUserId, timer);
    };

    const schedulePgRefresh = (hint?: { stateVersion?: number; reason?: string }) => {
      if (pgDebounceTimer) clearTimeout(pgDebounceTimer);
      pgDebounceTimer = setTimeout(() => {
        pgDebounceTimer = null;
        if (!cancelled) {
          cbRef.current.onStateRefresh(hint);
        }
      }, 140);
    };

    const handleEvent = (evt: { type?: string; eventId?: string; payload?: Record<string, unknown> }) => {
      if (!evt?.type) return;
      if (evt.eventId) {
        if (seenEventIdsRef.current.has(evt.eventId)) return;
        seenEventIdsRef.current.add(evt.eventId);
        if (seenEventIdsRef.current.size > 400) {
          const oldest = seenEventIdsRef.current.values().next().value;
          if (oldest) seenEventIdsRef.current.delete(oldest);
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
          cbRef.current.onStateRefresh({ stateVersion, reason });
          break;
        }
        case 'party:room_closed': {
          cbRef.current.onKicked?.(String(p.reason || 'La sala ha sido cerrada.'));
          break;
        }
        case 'party:runtime_updated': {
          cbRef.current.onRuntimeUpdated?.(p);
          break;
        }
        case 'room:joined':
        case 'room:presence': {
          if (Array.isArray(p.onlineUserIds)) {
            wsOnlineIdsRef.current = new Set(p.onlineUserIds.map(String));
          }
          if (Array.isArray(p.voicePeers)) {
            wsVoicePeersRef.current = p.voicePeers as PartyVoicePeer[];
          }
          syncMergedPresence();
          break;
        }
        case 'webrtc:voice-peers':
        case 'webrtc:voice-state':
        case 'webrtc:peer-joined':
        case 'webrtc:peer-left':
        case 'webrtc:force-mute': {
          if (Array.isArray(p.peers)) {
            wsVoicePeersRef.current = p.peers as PartyVoicePeer[];
            syncMergedPresence();
          }
          break;
        }
        case 'party:typing': {
          if (typeof p.userId === 'string') {
            recordTyping(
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
            if (msg.senderId) {
              recordTyping(msg.senderId, msg.senderName, false);
            }
            cbRef.current.onChatMessage(msg);
          }
          break;
        }
        case 'party:draw_stroke': {
          if (typeof p.roundId === 'string' && p.stroke) {
            const stroke = p.stroke as PartyDrawStroke;
            if (stroke.userId && userIdRef.current && stroke.userId === userIdRef.current) {
              break;
            }
            cbRef.current.onDrawStroke(p.roundId, stroke);
          }
          break;
        }
        case 'party:draw_action': {
          if (
            typeof p.roundId === 'string' &&
            (p.action === 'undo' || p.action === 'clear')
          ) {
            if (p.userId && userIdRef.current && String(p.userId) === userIdRef.current) {
              break;
            }
            cbRef.current.onDrawAction(p.roundId, p.action);
          }
          break;
        }
        case 'party:draw_sync': {
          if (typeof p.roundId === 'string' && Array.isArray(p.strokes)) {
            cbRef.current.onDrawSync?.(p.roundId, p.strokes as PartyDrawStroke[]);
          }
          break;
        }
        case 'room:kicked': {
          const targetId = p.targetUserId ? String(p.targetUserId) : '';
          if (targetId && userIdRef.current && targetId !== userIdRef.current) {
            break;
          }
          cbRef.current.onKicked?.(String(p.reason || 'Has sido retirado de la sala.'));
          break;
        }
        default:
          break;
      }
    };

    const connectWs = async (attempt = 0) => {
      if (cancelled) return;
      const token = await getAuthToken();
      if (!token || cancelled) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        setWsConnected(true);
        ws.send(JSON.stringify({ type: 'room:join', payload: { roomId: channelId } }));
        if (attempt > 0) {
          cbRef.current.onCatchUpSync?.();
        }
      };

      ws.onmessage = (msgEvt) => {
        try {
          const parsed = JSON.parse(String(msgEvt.data)) as {
            type?: string;
            eventId?: string;
            payload?: Record<string, unknown>;
          };
          handleEvent(parsed);
        } catch {
          // ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        setWsConnected(false);
        if (cancelled) return;
        const delay = Math.min(8000, 900 * Math.pow(1.4, Math.min(attempt, 5)));
        reconnectTimer = setTimeout(() => void connectWs(attempt + 1), delay);
      };

      ws.onerror = () => {
        // triggers onclose reconnect
      };
    };

    void connectWs(0);

    void getSupabaseBrowserClient().then((sb) => {
      if (!sb || cancelled) return;
      const presenceKey = presenceMetaRef.current.userId || `anon-${Math.random().toString(36).slice(2, 7)}`;
      const ch = sb.channel(`mystudent-room:${channelId}`, {
        config: {
          broadcast: { self: false },
          presence: { key: presenceKey },
        },
      });

      ch.on('broadcast', { event: 'mystudent_event' }, (msg) => {
        if (msg?.payload) {
          handleEvent(
            msg.payload as { type?: string; eventId?: string; payload?: Record<string, unknown> }
          );
        }
      })
        .on('broadcast', { event: 'party_draw' }, (msg) => {
          if (msg?.payload) {
            handleEvent(
              msg.payload as { type?: string; eventId?: string; payload?: Record<string, unknown> }
            );
          }
        })
        .on('broadcast', { event: 'party_typing' }, (msg) => {
          if (msg?.payload) {
            handleEvent(
              msg.payload as { type?: string; eventId?: string; payload?: Record<string, unknown> }
            );
          }
        })
        .on('presence', { event: 'sync' }, () => {
          const state = ch.presenceState<PartyPresencePayload>();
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
          sbOnlineIdsRef.current = ids;
          sbVoicePeersRef.current = voiceList;
          syncMergedPresence();
        })
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_rooms', filter: `id=eq.${roomId}` },
          (payload) => {
            if (payload.eventType === 'DELETE') {
              cbRef.current.onKicked?.('La sala fue cerrada.');
              return;
            }
            const nextRow = (payload.new || {}) as Record<string, unknown>;
            if (String(nextRow.status || '') === 'CLOSED') {
              cbRef.current.onKicked?.('La sala fue cerrada.');
              return;
            }
            const ver = Number(nextRow.state_version || 0);
            schedulePgRefresh({
              stateVersion: Number.isFinite(ver) && ver > 0 ? ver : undefined,
              reason: 'pg_rooms',
            });
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_room_players', filter: `room_id=eq.${roomId}` },
          () => {
            schedulePgRefresh({ reason: 'pg_players' });
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'party_rounds', filter: `room_id=eq.${roomId}` },
          () => {
            schedulePgRefresh({ reason: 'pg_rounds' });
          }
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'party_chat_messages', filter: `room_id=eq.${roomId}` },
          (payload) => {
            const row = (payload.new || {}) as Record<string, unknown>;
            if (!row.id || !row.content) return;
            cbRef.current.onChatMessage({
              id: String(row.id),
              roomId: String(row.room_id || roomId),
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
          if (status === 'SUBSCRIBED' && !cancelled) {
            sbSubscribed = true;
            const meta = presenceMetaRef.current;
            if (meta.userId) {
              void ch.track({
                userId: meta.userId,
                displayName: meta.displayName,
                status: 'ONLINE',
                inVoice: meta.inVoice,
                muted: meta.muted,
                speaking: meta.speaking,
                lastSeenAt: Date.now(),
              });
            }
          }
        });

      sbChannelRef.current = ch;
    });

    const handleOnlineOrVisible = () => {
      if (cancelled) return;
      if (document.visibilityState === 'hidden') return;
      cbRef.current.onCatchUpSync?.();
      if (!wsRef.current || wsRef.current.readyState > WebSocket.OPEN) {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        void connectWs(1);
      }
      if (sbSubscribed && sbChannelRef.current && presenceMetaRef.current.userId) {
        const meta = presenceMetaRef.current;
        void sbChannelRef.current.track({
          userId: meta.userId,
          displayName: meta.displayName,
          status: 'ONLINE',
          inVoice: meta.inVoice,
          muted: meta.muted,
          speaking: meta.speaking,
          lastSeenAt: Date.now(),
        });
      }
    };

    window.addEventListener('online', handleOnlineOrVisible);
    document.addEventListener('visibilitychange', handleOnlineOrVisible);

    return () => {
      cancelled = true;
      setWsConnected(false);
      window.removeEventListener('online', handleOnlineOrVisible);
      document.removeEventListener('visibilitychange', handleOnlineOrVisible);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pgDebounceTimer) clearTimeout(pgDebounceTimer);
      for (const timer of typingTimersRef.current.values()) {
        clearTimeout(timer);
      }
      typingTimersRef.current.clear();

      if (wsRef.current) {
        try {
          if (wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({ type: 'room:leave', payload: { roomId: channelId } })
            );
          }
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }

      if (sbChannelRef.current) {
        try {
          void sbChannelRef.current.untrack();
        } catch {
          // ignore
        }
        try {
          void sbChannelRef.current.unsubscribe();
        } catch {
          // ignore
        }
        sbChannelRef.current = null;
      }
    };
  }, [roomId, syncMergedPresence]);

  // Keep Supabase Presence in sync with live voice state changes
  useEffect(() => {
    if (!roomId || !userId || !sbChannelRef.current) return;
    void sbChannelRef.current.track({
      userId,
      displayName: displayName || 'Estudiante',
      status: 'ONLINE',
      inVoice,
      muted,
      speaking,
      lastSeenAt: Date.now(),
    });
  }, [roomId, userId, displayName, inVoice, muted, speaking]);

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      if (!roomId) return false;
      const eventId = makeEventId();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'party:typing',
            payload: { roomId: `party:${roomId}`, isTyping },
          })
        );
        return true;
      }
      if (sbChannelRef.current && userIdRef.current) {
        void sbChannelRef.current.send({
          type: 'broadcast',
          event: 'party_typing',
          payload: {
            type: 'party:typing',
            eventId,
            payload: {
              roomId,
              userId: userIdRef.current,
              displayName: presenceMetaRef.current.displayName,
              isTyping,
            },
          },
        });
        return true;
      }
      return false;
    },
    [roomId]
  );

  const sendDrawStroke = useCallback(
    (roundId: string, stroke: PartyDrawStroke) => {
      if (!roomId) return false;
      const eventId = makeEventId();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'party:draw_stroke',
            payload: { roomId: `party:${roomId}`, roundId, stroke },
          })
        );
        return true;
      }
      if (sbChannelRef.current) {
        void sbChannelRef.current.send({
          type: 'broadcast',
          event: 'party_draw',
          payload: {
            type: 'party:draw_stroke',
            eventId,
            payload: { roomId, roundId, stroke },
          },
        });
        return true;
      }
      return false;
    },
    [roomId]
  );

  const sendDrawAction = useCallback(
    (roundId: string, action: 'undo' | 'clear') => {
      if (!roomId) return false;
      const eventId = makeEventId();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'party:draw_action',
            payload: { roomId: `party:${roomId}`, roundId, action },
          })
        );
        return true;
      }
      if (sbChannelRef.current) {
        void sbChannelRef.current.send({
          type: 'broadcast',
          event: 'party_draw',
          payload: {
            type: 'party:draw_action',
            eventId,
            payload: { roomId, roundId, action, userId: userIdRef.current },
          },
        });
        return true;
      }
      return false;
    },
    [roomId]
  );

  return {
    wsConnected,
    onlineUserIds,
    voicePeers,
    typingUsers,
    sendTyping,
    sendDrawStroke,
    sendDrawAction,
  };
}
