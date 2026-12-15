import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getAuthToken } from '../lib/api.ts';
import { getSupabaseBrowserClient } from '../lib/supabase.ts';
import { useAuth } from './AuthContext.tsx';
import { useToast } from './ToastContext.tsx';

export interface GlobalVoicePeer {
  userId: string;
  displayName: string;
  muted: boolean;
  speaking: boolean;
}

export interface ActiveVoiceCall {
  roomId: string;
  roomName: string;
  subjectLabel?: string;
  startedAt: number;
}

interface JoinCallParams {
  roomId: string;
  roomName: string;
  subjectLabel?: string;
  allowVoice?: boolean;
  voiceMutedByMod?: boolean;
  initialPeers?: GlobalVoicePeer[];
}

interface VoiceCallContextValue {
  activeCall: ActiveVoiceCall | null;
  inVoice: boolean;
  connecting: boolean;
  muted: boolean;
  localSpeaking: boolean;
  audioBlocked: boolean;
  statusError: string | null;
  voicePeers: GlobalVoicePeer[];
  remoteStreams: Record<string, MediaStream>;
  peerVolumes: Record<string, number>;
  joinCall: (params: JoinCallParams) => Promise<void>;
  leaveCall: () => void;
  toggleMute: () => void;
  setMuted: (nextMuted: boolean) => void;
  setPeerVolume: (peerId: string, volume: number) => void;
  unlockAudio: () => void;
  syncRoomModeration: (opts: {
    roomId: string;
    allowVoice: boolean;
    voiceMutedByMod: boolean;
  }) => void;
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
];

const VoiceCallContext = createContext<VoiceCallContextValue | null>(null);

interface VoicePresenceMeta {
  userId: string;
  displayName: string;
  muted: boolean;
  speaking: boolean;
  inVoice: boolean;
}

export function VoiceCallProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [activeCall, setActiveCall] = useState<ActiveVoiceCall | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [unlockSignal, setUnlockSignal] = useState(0);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [voicePeers, setVoicePeers] = useState<GlobalVoicePeer[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});

  const activeCallRef = useRef<ActiveVoiceCall | null>(null);
  activeCallRef.current = activeCall;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const localSpeakingRef = useRef(localSpeaking);
  localSpeakingRef.current = localSpeaking;
  const currentUserIdRef = useRef(profile?.id || '');
  currentUserIdRef.current = profile?.id || '';
  const currentDisplayNameRef = useRef(profile?.displayName || 'Tú');
  currentDisplayNameRef.current = profile?.displayName || 'Tú';

  const wsRef = useRef<WebSocket | null>(null);
  const sbChannelRef = useRef<{
    unsubscribe: () => void;
    untrack?: () => Promise<unknown>;
    track?: (payload: VoicePresenceMeta) => Promise<unknown>;
    send?: (msg: { type: 'broadcast'; event: string; payload: unknown }) => Promise<unknown>;
  } | null>(null);
  const sbSubscribedRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectVoiceWsRef = useRef<(() => void) | null>(null);
  const fallbackOfferTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const retryIceTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const voiceMutedByModRef = useRef(false);
  const wsPeersRef = useRef<GlobalVoicePeer[]>([]);
  const sbPeersRef = useRef<GlobalVoicePeer[]>([]);
  const blockedPeersRef = useRef<Set<string>>(new Set());

  const trackSupabasePresence = useCallback(() => {
    const ch = sbChannelRef.current;
    const myId = currentUserIdRef.current;
    if (!ch?.track || !sbSubscribedRef.current || !myId || !activeCallRef.current) return;
    void ch.track({
      userId: myId,
      displayName: currentDisplayNameRef.current || 'Estudiante',
      muted: mutedRef.current,
      speaking: !mutedRef.current && localSpeakingRef.current,
      inVoice: true,
    });
  }, []);

  const mergeAndSetVoicePeers = useCallback(() => {
    const map = new Map<string, GlobalVoicePeer>();
    for (const vp of sbPeersRef.current) {
      if (vp?.userId) map.set(vp.userId, vp);
    }
    for (const vp of wsPeersRef.current) {
      if (vp?.userId) {
        const prev = map.get(vp.userId);
        map.set(vp.userId, {
          userId: vp.userId,
          displayName: vp.displayName || prev?.displayName || 'Estudiante',
          muted: vp.muted,
          speaking: vp.speaking,
        });
      }
    }
    const myId = currentUserIdRef.current;
    if (activeCallRef.current && myId) {
      map.set(myId, {
        userId: myId,
        displayName: currentDisplayNameRef.current || map.get(myId)?.displayName || 'Tú',
        muted: mutedRef.current,
        speaking: !mutedRef.current && localSpeakingRef.current,
      });
    }
    const merged = Array.from(map.values());
    setVoicePeers(merged);
    return merged;
  }, []);

  const handlePeerPlaybackBlocked = useCallback((peerId: string, blocked: boolean) => {
    if (blocked) {
      blockedPeersRef.current.add(peerId);
    } else {
      blockedPeersRef.current.delete(peerId);
    }
    setAudioBlocked(blockedPeersRef.current.size > 0);
  }, []);

  const unlockAudio = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
          playbackCtxRef.current = new AudioCtx();
        }
        if (playbackCtxRef.current.state === 'suspended') {
          void playbackCtxRef.current.resume().catch(() => {});
        }
      }
    } catch {
      // ignore AudioContext restriction
    }
    blockedPeersRef.current.clear();
    setAudioBlocked(false);
    setUnlockSignal((n) => n + 1);
  }, []);

  const sendSignal = useCallback((type: string, payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    const call = activeCallRef.current;
    if (!call) return false;
    let sent = false;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload: { ...payload, roomId: call.roomId } }));
      sent = true;
    }
    // Also mirror over Supabase broadcast when WS isn't open (multi-instance / transient WS reconnect)
    if (!sent && sbChannelRef.current?.send) {
      const eventId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      void sbChannelRef.current.send({
        type: 'broadcast',
        event: 'mystudent_event',
        payload: {
          type,
          eventId,
          payload: {
            ...payload,
            roomId: call.roomId,
            fromUserId: currentUserIdRef.current,
            fromDisplayName: currentDisplayNameRef.current,
          },
        },
      });
      sent = true;
    }
    return sent;
  }, []);

  const cleanupPeer = useCallback((peerId: string) => {
    const fallbackTimer = fallbackOfferTimersRef.current.get(peerId);
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackOfferTimersRef.current.delete(peerId);
    }
    const iceTimer = retryIceTimersRef.current.get(peerId);
    if (iceTimer) {
      clearTimeout(iceTimer);
      retryIceTimersRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    blockedPeersRef.current.delete(peerId);
    setAudioBlocked(blockedPeersRef.current.size > 0);
    const pc = peerConnsRef.current.get(peerId);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore
      }
      peerConnsRef.current.delete(peerId);
    }
    setRemoteStreams((prev) => {
      if (!prev[peerId]) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const teardownMediaAndSockets = useCallback(
    (notifyLeave: boolean) => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      for (const timer of fallbackOfferTimersRef.current.values()) {
        clearTimeout(timer);
      }
      fallbackOfferTimersRef.current.clear();
      for (const timer of retryIceTimersRef.current.values()) {
        clearTimeout(timer);
      }
      retryIceTimersRef.current.clear();
      pendingIceRef.current.clear();
      seenEventIdsRef.current.clear();
      wsPeersRef.current = [];
      sbPeersRef.current = [];
      blockedPeersRef.current.clear();
      setAudioBlocked(false);

      if (speakingTimerRef.current) {
        clearInterval(speakingTimerRef.current);
        speakingTimerRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      if (playbackCtxRef.current) {
        void playbackCtxRef.current.close().catch(() => {});
        playbackCtxRef.current = null;
      }
      if (localStreamRef.current) {
        for (const t of localStreamRef.current.getTracks()) {
          t.stop();
        }
        localStreamRef.current = null;
      }
      for (const peerId of Array.from(peerConnsRef.current.keys())) {
        cleanupPeer(peerId);
      }
      if (wsRef.current) {
        try {
          const call = activeCallRef.current;
          if (notifyLeave && call && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({ type: 'webrtc:leave-voice', payload: { roomId: call.roomId } })
            );
          }
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      sbSubscribedRef.current = false;
      if (sbChannelRef.current) {
        try {
          void sbChannelRef.current.untrack?.();
        } catch {
          // ignore
        }
        try {
          sbChannelRef.current.unsubscribe();
        } catch {
          // ignore
        }
        sbChannelRef.current = null;
      }
    },
    [cleanupPeer]
  );

  const leaveCall = useCallback(() => {
    teardownMediaAndSockets(true);
    setActiveCall(null);
    setConnecting(false);
    setLocalSpeaking(false);
    setVoicePeers([]);
    setRemoteStreams({});
    setStatusError(null);
    voiceMutedByModRef.current = false;
  }, [teardownMediaAndSockets]);

  useEffect(() => {
    if (!profile?.id && activeCallRef.current) {
      leaveCall();
    }
  }, [profile?.id, leaveCall]);

  useEffect(() => {
    return () => {
      teardownMediaAndSockets(true);
    };
  }, [teardownMediaAndSockets]);

  useEffect(() => {
    const handleOnline = () => {
      if (!activeCallRef.current) return;
      if (!wsRef.current || wsRef.current.readyState > WebSocket.OPEN) {
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        reconnectVoiceWsRef.current?.();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore transient ICE candidate failure
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerId: string, opts?: { forceRecreate?: boolean }) => {
      const existing = peerConnsRef.current.get(peerId);
      if (existing) {
        if (
          !opts?.forceRecreate &&
          existing.connectionState !== 'closed' &&
          existing.connectionState !== 'failed'
        ) {
          return existing;
        }
        cleanupPeer(peerId);
      }

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peerConnsRef.current.set(peerId, pc);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendSignal('webrtc:ice', {
            targetUserId: peerId,
            candidate: e.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (e) => {
        const stream = (e.streams && e.streams[0]) || new MediaStream([e.track]);
        setRemoteStreams((prev) => ({ ...prev, [peerId]: stream }));
        e.track.onunmute = () => {
          setUnlockSignal((n) => n + 1);
        };
      };

      const scheduleIceRestart = () => {
        if (retryIceTimersRef.current.has(peerId)) return;
        const timer = setTimeout(() => {
          retryIceTimersRef.current.delete(peerId);
          const curPc = peerConnsRef.current.get(peerId);
          if (!curPc || !activeCallRef.current) return;
          if (curPc.iceConnectionState === 'connected' || curPc.iceConnectionState === 'completed') {
            return;
          }
          try {
            curPc.restartIce();
            const myId = currentUserIdRef.current;
            if ((!myId || myId < peerId) && curPc.signalingState === 'stable') {
              void curPc
                .createOffer({ iceRestart: true })
                .then((offer) => curPc.setLocalDescription(offer))
                .then(() => {
                  if (curPc.localDescription) {
                    sendSignal('webrtc:offer', {
                      targetUserId: peerId,
                      sdp: curPc.localDescription,
                    });
                  }
                })
                .catch(() => {});
            }
          } catch {
            // ignore
          }
        }, 1800);
        retryIceTimersRef.current.set(peerId, timer);
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          const t = retryIceTimersRef.current.get(peerId);
          if (t) {
            clearTimeout(t);
            retryIceTimersRef.current.delete(peerId);
          }
        } else if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
          scheduleIceRestart();
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setUnlockSignal((n) => n + 1);
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeer(peerId);
        }
      };

      return pc;
    },
    [cleanupPeer, sendSignal]
  );

  const initiateOfferToPeer = useCallback(
    async (peerId: string) => {
      const myId = currentUserIdRef.current;
      if (!peerId || peerId === myId || !activeCallRef.current) return;
      const existing = peerConnsRef.current.get(peerId);
      if (
        existing &&
        (existing.connectionState === 'connected' ||
          existing.connectionState === 'connecting' ||
          existing.signalingState !== 'stable')
      ) {
        return;
      }
      const pc = createPeerConnection(peerId);
      try {
        const offer = await pc.createOffer();
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        sendSignal('webrtc:offer', { targetUserId: peerId, sdp: pc.localDescription });
      } catch {
        cleanupPeer(peerId);
      }
    },
    [cleanupPeer, createPeerConnection, sendSignal]
  );

  const schedulePeerNegotiation = useCallback(
    (peerId: string) => {
      const myId = currentUserIdRef.current;
      if (!peerId || peerId === myId || !activeCallRef.current) return;
      const existing = peerConnsRef.current.get(peerId);
      if (
        existing &&
        (existing.connectionState === 'connected' ||
          existing.connectionState === 'connecting' ||
          existing.signalingState !== 'stable')
      ) {
        return;
      }

      const prevTimer = fallbackOfferTimersRef.current.get(peerId);
      if (prevTimer) {
        clearTimeout(prevTimer);
        fallbackOfferTimersRef.current.delete(peerId);
      }

      const isInitiator = !myId || myId < peerId;
      if (isInitiator) {
        void initiateOfferToPeer(peerId);
        // Safety retry if peer's socket wasn't ready on first offer
        const retryTimer = setTimeout(() => {
          fallbackOfferTimersRef.current.delete(peerId);
          if (!activeCallRef.current) return;
          const pc = peerConnsRef.current.get(peerId);
          if (!pc || (pc.connectionState === 'new' && pc.iceConnectionState === 'new')) {
            if (pc && pc.signalingState !== 'stable') {
              cleanupPeer(peerId);
            }
            void initiateOfferToPeer(peerId);
          }
        }, 2600);
        fallbackOfferTimersRef.current.set(peerId, retryTimer);
      } else {
        // Polite peer waits cleanly for initiator's offer; initiates only as fallback
        const fallbackTimer = setTimeout(() => {
          fallbackOfferTimersRef.current.delete(peerId);
          if (!activeCallRef.current) return;
          const pc = peerConnsRef.current.get(peerId);
          if (!pc || pc.connectionState === 'new') {
            void initiateOfferToPeer(peerId);
          }
        }, 2200);
        fallbackOfferTimersRef.current.set(peerId, fallbackTimer);
      }
    },
    [cleanupPeer, initiateOfferToPeer]
  );

  const handleSignalMessage = useCallback(
    async (evt: { type?: string; eventId?: string; payload?: Record<string, unknown> }) => {
      const call = activeCallRef.current;
      const myId = currentUserIdRef.current;
      if (!call || !evt?.type) return;
      if (evt.eventId) {
        if (seenEventIdsRef.current.has(evt.eventId)) return;
        seenEventIdsRef.current.add(evt.eventId);
        if (seenEventIdsRef.current.size > 400) {
          const oldest = seenEventIdsRef.current.values().next().value;
          if (oldest) seenEventIdsRef.current.delete(oldest);
        }
      }
      const p = (evt.payload || {}) as Record<string, unknown>;
      if (p.roomId && String(p.roomId) !== call.roomId) return;
      if (p.targetUserId && myId && String(p.targetUserId) !== myId && evt.type !== 'webrtc:force-mute') {
        return;
      }

      switch (evt.type) {
        case 'webrtc:voice-peers':
        case 'room:presence': {
          const list = Array.isArray(p.peers)
            ? (p.peers as GlobalVoicePeer[])
            : Array.isArray(p.voicePeers)
            ? (p.voicePeers as GlobalVoicePeer[])
            : null;
          if (list) {
            wsPeersRef.current = list;
            const merged = mergeAndSetVoicePeers();
            for (const vp of merged) {
              if (vp.userId && vp.userId !== myId) {
                schedulePeerNegotiation(vp.userId);
              }
            }
          }
          break;
        }
        case 'webrtc:voice-state': {
          if (Array.isArray(p.peers)) {
            wsPeersRef.current = p.peers as GlobalVoicePeer[];
            mergeAndSetVoicePeers();
          }
          break;
        }
        case 'webrtc:error': {
          const msg = String(p.error || 'Error de voz en la sala.');
          setStatusError(msg);
          showToast(msg, 'error');
          break;
        }
        case 'room:kicked': {
          showToast('Has sido retirado de la sala. Llamada finalizada.', 'error');
          leaveCall();
          break;
        }
        case 'room:moderated': {
          if (String(p.status || '') === 'DISABLED') {
            showToast('La sala fue deshabilitada. Llamada finalizada.', 'error');
            leaveCall();
          }
          break;
        }
        case 'webrtc:force-mute':
        case 'webrtc:force-muted': {
          const targetId = String(p.targetUserId || myId);
          if (Array.isArray(p.peers)) {
            wsPeersRef.current = p.peers as GlobalVoicePeer[];
            mergeAndSetVoicePeers();
          }
          if (targetId === myId) {
            const nextMuted = p.muted !== undefined ? Boolean(p.muted) : true;
            voiceMutedByModRef.current = nextMuted;
            setMuted(nextMuted);
            if (localStreamRef.current) {
              for (const t of localStreamRef.current.getAudioTracks()) t.enabled = !nextMuted;
            }
            if (nextMuted) {
              setLocalSpeaking(false);
              localSpeakingRef.current = false;
              showToast('Un moderador ha silenciado tu micrófono en la sala.', 'info');
            }
            trackSupabasePresence();
            mergeAndSetVoicePeers();
          }
          break;
        }
        case 'webrtc:peer-joined': {
          if (Array.isArray(p.peers)) {
            wsPeersRef.current = p.peers as GlobalVoicePeer[];
          }
          const peerId = String(p.userId || '');
          const merged = mergeAndSetVoicePeers();
          for (const vp of merged) {
            if (vp.userId && vp.userId !== myId) {
              schedulePeerNegotiation(vp.userId);
            }
          }
          if (peerId && peerId !== myId) {
            schedulePeerNegotiation(peerId);
          }
          break;
        }
        case 'webrtc:peer-left': {
          if (Array.isArray(p.peers)) {
            wsPeersRef.current = p.peers as GlobalVoicePeer[];
            mergeAndSetVoicePeers();
          }
          const peerId = String(p.userId || '');
          if (peerId && peerId !== myId) cleanupPeer(peerId);
          break;
        }
        case 'webrtc:offer': {
          const fromId = String(p.fromUserId || '');
          if (!fromId || fromId === myId || !p.sdp) return;
          const pendingTimer = fallbackOfferTimersRef.current.get(fromId);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            fallbackOfferTimersRef.current.delete(fromId);
          }
          const pc = createPeerConnection(fromId);
          try {
            // Consistent Perfect Negotiation: smaller userId initiates, larger userId is polite
            const polite = Boolean(myId && fromId && myId > fromId);
            if (pc.signalingState !== 'stable') {
              if (!polite) return;
              await pc.setLocalDescription({ type: 'rollback' });
            }
            await pc.setRemoteDescription(
              new RTCSessionDescription(p.sdp as RTCSessionDescriptionInit)
            );
            await flushPendingIce(fromId, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal('webrtc:answer', { targetUserId: fromId, sdp: pc.localDescription });
          } catch {
            cleanupPeer(fromId);
          }
          break;
        }
        case 'webrtc:answer': {
          const fromId = String(p.fromUserId || '');
          const pc = peerConnsRef.current.get(fromId);
          if (pc && p.sdp && pc.signalingState === 'have-local-offer') {
            try {
              await pc.setRemoteDescription(
                new RTCSessionDescription(p.sdp as RTCSessionDescriptionInit)
              );
              await flushPendingIce(fromId, pc);
            } catch {
              // ignore mismatched state
            }
          }
          break;
        }
        case 'webrtc:ice': {
          const fromId = String(p.fromUserId || '');
          if (!fromId || fromId === myId || !p.candidate) return;
          const pc = peerConnsRef.current.get(fromId);
          if (!pc || !pc.remoteDescription) {
            const list = pendingIceRef.current.get(fromId) || [];
            if (list.length < 40) {
              list.push(p.candidate as RTCIceCandidateInit);
              pendingIceRef.current.set(fromId, list);
            }
            return;
          }
          try {
            await pc.addIceCandidate(new RTCIceCandidate(p.candidate as RTCIceCandidateInit));
          } catch {
            // ignore transient ICE candidate failure
          }
          break;
        }
        default:
          break;
      }
    },
    [
      cleanupPeer,
      createPeerConnection,
      flushPendingIce,
      leaveCall,
      mergeAndSetVoicePeers,
      schedulePeerNegotiation,
      sendSignal,
      showToast,
      trackSupabasePresence,
    ]
  );

  const openPersistentVoiceSocket = useCallback(
    async (roomId: string, startMuted: boolean) => {
      const connect = async (attempt = 0) => {
        if (!activeCallRef.current || activeCallRef.current.roomId !== roomId) return;
        const token = await getAuthToken();
        if (!token || !activeCallRef.current || activeCallRef.current.roomId !== roomId) {
          setStatusError('Sesión no disponible para señalización de voz.');
          return;
        }

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!activeCallRef.current || activeCallRef.current.roomId !== roomId) {
            ws.close();
            return;
          }
          setConnecting(false);
          setStatusError(null);
          ws.send(
            JSON.stringify({
              type: 'webrtc:join-voice',
              payload: { roomId, muted: mutedRef.current || startMuted },
            })
          );
        };

        ws.onmessage = (msgEvt) => {
          try {
            const parsed = JSON.parse(String(msgEvt.data)) as {
              type?: string;
              eventId?: string;
              payload?: Record<string, unknown>;
            };
            void handleSignalMessage(parsed);
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = () => {
          if (wsRef.current === ws) wsRef.current = null;
          if (!activeCallRef.current || activeCallRef.current.roomId !== roomId) return;
          const delay = Math.min(8000, 1000 * Math.pow(1.4, Math.min(attempt, 5)));
          reconnectTimerRef.current = setTimeout(() => {
            void connect(attempt + 1);
          }, delay);
        };

        ws.onerror = () => {
          // triggers onclose reconnect
        };
      };

      reconnectVoiceWsRef.current = () => {
        if (!activeCallRef.current || activeCallRef.current.roomId !== roomId) return;
        if (wsRef.current && wsRef.current.readyState <= WebSocket.OPEN) return;
        void connect(0);
      };

      await connect(0);

      // Dedicated Supabase voice channel: Presence (full multi-user discovery) + Broadcast fallback
      const sb = await getSupabaseBrowserClient();
      if (sb && activeCallRef.current?.roomId === roomId) {
        sbSubscribedRef.current = false;
        if (sbChannelRef.current) {
          try {
            void sbChannelRef.current.untrack?.();
          } catch {
            // ignore
          }
          try {
            sbChannelRef.current.unsubscribe();
          } catch {
            // ignore
          }
          sbChannelRef.current = null;
        }
        const presenceKey =
          currentUserIdRef.current || `voice-${Math.random().toString(36).slice(2, 7)}`;
        const ch = sb.channel(`mystudent-voice:${roomId}`, {
          config: {
            broadcast: { self: false },
            presence: { key: presenceKey },
          },
        });
        ch.on('broadcast', { event: 'mystudent_event' }, (msg) => {
          if (msg?.payload) {
            void handleSignalMessage(
              msg.payload as { type?: string; eventId?: string; payload?: Record<string, unknown> }
            );
          }
        })
          .on('presence', { event: 'sync' }, () => {
            if (!activeCallRef.current || activeCallRef.current.roomId !== roomId) return;
            const state = ch.presenceState<VoicePresenceMeta>();
            const list: GlobalVoicePeer[] = [];
            for (const entries of Object.values(state)) {
              if (!Array.isArray(entries)) continue;
              for (const entry of entries) {
                if (!entry?.userId || entry.inVoice === false) continue;
                list.push({
                  userId: entry.userId,
                  displayName: entry.displayName || 'Estudiante',
                  muted: Boolean(entry.muted),
                  speaking: Boolean(entry.speaking),
                });
              }
            }
            sbPeersRef.current = list;
            const merged = mergeAndSetVoicePeers();
            const myId = currentUserIdRef.current;
            for (const vp of merged) {
              if (vp.userId && vp.userId !== myId) {
                schedulePeerNegotiation(vp.userId);
              }
            }
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED' && activeCallRef.current?.roomId === roomId) {
              sbSubscribedRef.current = true;
              setConnecting(false);
              trackSupabasePresence();
            }
          });
        sbChannelRef.current = ch as unknown as typeof sbChannelRef.current;
      }
    },
    [
      handleSignalMessage,
      mergeAndSetVoicePeers,
      schedulePeerNegotiation,
      trackSupabasePresence,
    ]
  );

  const joinCall = useCallback(
    async ({
      roomId,
      roomName,
      subjectLabel,
      allowVoice = true,
      voiceMutedByMod = false,
      initialPeers = [],
    }: JoinCallParams) => {
      setStatusError(null);
      if (!allowVoice) {
        const msg = 'El anfitrión desactivó el audio en esta sala.';
        setStatusError(msg);
        showToast(msg, 'error');
        return;
      }
      if (activeCallRef.current?.roomId === roomId) {
        return;
      }
      if (activeCallRef.current && activeCallRef.current.roomId !== roomId) {
        teardownMediaAndSockets(true);
      }

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        const msg = 'Tu navegador no soporta captura de audio WebRTC.';
        setStatusError(msg);
        showToast(msg, 'error');
        return;
      }

      // Synchronously unlock playback AudioContext inside the user click gesture BEFORE awaiting getUserMedia
      unlockAudio();

      setConnecting(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        localStreamRef.current = stream;
        const startMuted = Boolean(voiceMutedByMod);
        voiceMutedByModRef.current = startMuted;
        mutedRef.current = startMuted;
        setMuted(startMuted);
        for (const t of stream.getAudioTracks()) {
          t.enabled = !startMuted;
        }

        const nextCall: ActiveVoiceCall = {
          roomId,
          roomName,
          subjectLabel,
          startedAt: Date.now(),
        };
        activeCallRef.current = nextCall;
        setActiveCall(nextCall);
        wsPeersRef.current = [...initialPeers];
        sbPeersRef.current = [...initialPeers];
        mergeAndSetVoicePeers();

        // Local VAD / speaking level monitor
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          if (ctx.state === 'suspended') {
            void ctx.resume().catch(() => {});
          }
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          let lastSpeaking = false;

          speakingTimerRef.current = setInterval(() => {
            if (!activeCallRef.current) return;
            if (mutedRef.current) {
              if (lastSpeaking) {
                lastSpeaking = false;
                localSpeakingRef.current = false;
                setLocalSpeaking(false);
                sendSignal('webrtc:voice-state', { muted: true, speaking: false });
                trackSupabasePresence();
                mergeAndSetVoicePeers();
              }
              return;
            }
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) sum += data[i];
            const avg = sum / data.length;
            const isSpeaking = avg > 14;
            if (isSpeaking !== lastSpeaking) {
              lastSpeaking = isSpeaking;
              localSpeakingRef.current = isSpeaking;
              setLocalSpeaking(isSpeaking);
              sendSignal('webrtc:voice-state', {
                muted: mutedRef.current,
                speaking: isSpeaking,
              });
              trackSupabasePresence();
              mergeAndSetVoicePeers();
            }
          }, 240);
        }

        await openPersistentVoiceSocket(roomId, startMuted);
      } catch {
        teardownMediaAndSockets(false);
        setActiveCall(null);
        setConnecting(false);
        const msg = 'Permiso de micrófono denegado o dispositivo no disponible.';
        setStatusError(msg);
        showToast(msg, 'error');
      }
    },
    [
      mergeAndSetVoicePeers,
      openPersistentVoiceSocket,
      sendSignal,
      showToast,
      teardownMediaAndSockets,
      trackSupabasePresence,
      unlockAudio,
    ]
  );

  const setVoiceMuted = useCallback(
    (nextMuted: boolean) => {
      if (!nextMuted && voiceMutedByModRef.current) {
        showToast('Estás silenciado por moderación de la sala.', 'error');
        return;
      }
      if (mutedRef.current === nextMuted) return;
      mutedRef.current = nextMuted;
      setMuted(nextMuted);
      if (localStreamRef.current) {
        for (const t of localStreamRef.current.getAudioTracks()) {
          t.enabled = !nextMuted;
        }
      }
      if (nextMuted) {
        localSpeakingRef.current = false;
        setLocalSpeaking(false);
      }
      sendSignal('webrtc:voice-state', {
        muted: nextMuted,
        speaking: !nextMuted && localSpeakingRef.current,
      });
      trackSupabasePresence();
      mergeAndSetVoicePeers();
    },
    [mergeAndSetVoicePeers, sendSignal, showToast, trackSupabasePresence]
  );

  const toggleMute = useCallback(() => {
    setVoiceMuted(!mutedRef.current);
  }, [setVoiceMuted]);

  const setPeerVolume = useCallback((peerId: string, volume: number) => {
    setPeerVolumes((prev) => ({
      ...prev,
      [peerId]: Math.max(0, Math.min(1, volume)),
    }));
  }, []);

  const syncRoomModeration = useCallback(
    ({ roomId, allowVoice, voiceMutedByMod }: { roomId: string; allowVoice: boolean; voiceMutedByMod: boolean }) => {
      if (!activeCallRef.current || activeCallRef.current.roomId !== roomId) return;
      if (!allowVoice) {
        showToast('El anfitrión desactivó el canal de voz de la sala.', 'info');
        leaveCall();
        return;
      }
      voiceMutedByModRef.current = voiceMutedByMod;
      if (voiceMutedByMod && !mutedRef.current) {
        mutedRef.current = true;
        setMuted(true);
        localSpeakingRef.current = false;
        setLocalSpeaking(false);
        if (localStreamRef.current) {
          for (const t of localStreamRef.current.getAudioTracks()) t.enabled = false;
        }
        sendSignal('webrtc:voice-state', { muted: true, speaking: false });
        trackSupabasePresence();
        mergeAndSetVoicePeers();
      }
    },
    [leaveCall, mergeAndSetVoicePeers, sendSignal, showToast, trackSupabasePresence]
  );

  const contextValue = useMemo<VoiceCallContextValue>(
    () => ({
      activeCall,
      inVoice: Boolean(activeCall),
      connecting,
      muted,
      localSpeaking,
      audioBlocked,
      statusError,
      voicePeers,
      remoteStreams,
      peerVolumes,
      joinCall,
      leaveCall,
      toggleMute,
      setMuted: setVoiceMuted,
      setPeerVolume,
      unlockAudio,
      syncRoomModeration,
    }),
    [
      activeCall,
      connecting,
      muted,
      localSpeaking,
      audioBlocked,
      statusError,
      voicePeers,
      remoteStreams,
      peerVolumes,
      joinCall,
      leaveCall,
      toggleMute,
      setVoiceMuted,
      setPeerVolume,
      unlockAudio,
      syncRoomModeration,
    ]
  );

  return (
    <VoiceCallContext.Provider value={contextValue}>
      {children}

      {/* Persistent WebRTC Remote Audio Output — stays mounted across all routes */}
      {Object.entries(remoteStreams).map(([peerId, stream]) => (
        <PersistentRemoteAudio
          key={peerId}
          peerId={peerId}
          stream={stream}
          volume={peerVolumes[peerId] ?? 1}
          unlockSignal={unlockSignal}
          onPlaybackBlocked={handlePeerPlaybackBlocked}
        />
      ))}
    </VoiceCallContext.Provider>
  );
}

function PersistentRemoteAudio({
  peerId,
  stream,
  volume,
  unlockSignal,
  onPlaybackBlocked,
}: {
  peerId: string;
  stream: MediaStream;
  volume: number;
  unlockSignal: number;
  onPlaybackBlocked: (peerId: string, blocked: boolean) => void;
}) {
  const ref = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.muted = false;

    let retryCleanup: (() => void) | null = null;
    const tryPlay = () => {
      void el
        .play()
        .then(() => {
          onPlaybackBlocked(peerId, false);
        })
        .catch(() => {
          onPlaybackBlocked(peerId, true);
          if (retryCleanup) return;
          const unlock = () => {
            void el
              .play()
              .then(() => onPlaybackBlocked(peerId, false))
              .catch(() => {});
            window.removeEventListener('pointerdown', unlock);
            window.removeEventListener('keydown', unlock);
            retryCleanup = null;
          };
          window.addEventListener('pointerdown', unlock, { once: true });
          window.addEventListener('keydown', unlock, { once: true });
          retryCleanup = () => {
            window.removeEventListener('pointerdown', unlock);
            window.removeEventListener('keydown', unlock);
          };
        });
    };

    const onAddTrack = () => tryPlay();
    stream.addEventListener('addtrack', onAddTrack);
    tryPlay();

    return () => {
      stream.removeEventListener('addtrack', onAddTrack);
      if (retryCleanup) retryCleanup();
    };
  }, [peerId, stream, onPlaybackBlocked]);

  useEffect(() => {
    const el = ref.current;
    if (!el || unlockSignal === 0) return;
    el.muted = false;
    void el
      .play()
      .then(() => onPlaybackBlocked(peerId, false))
      .catch(() => {});
  }, [unlockSignal, peerId, onPlaybackBlocked]);

  useEffect(() => {
    if (ref.current) {
      ref.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [volume]);

  return <audio ref={ref} autoPlay playsInline className="sr-only pointer-events-none" />;
}

export function useVoiceCall() {
  const ctx = useContext(VoiceCallContext);
  if (!ctx) {
    throw new Error('useVoiceCall must be used inside VoiceCallProvider');
  }
  return ctx;
}
