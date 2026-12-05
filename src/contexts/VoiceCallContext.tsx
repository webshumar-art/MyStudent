import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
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
  statusError: string | null;
  voicePeers: GlobalVoicePeer[];
  remoteStreams: Record<string, MediaStream>;
  peerVolumes: Record<string, number>;
  joinCall: (params: JoinCallParams) => Promise<void>;
  leaveCall: () => void;
  toggleMute: () => void;
  setPeerVolume: (peerId: string, volume: number) => void;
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

export function VoiceCallProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [activeCall, setActiveCall] = useState<ActiveVoiceCall | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [voicePeers, setVoicePeers] = useState<GlobalVoicePeer[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});

  const activeCallRef = useRef<ActiveVoiceCall | null>(null);
  activeCallRef.current = activeCall;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const currentUserIdRef = useRef(profile?.id || '');
  currentUserIdRef.current = profile?.id || '';
  const currentDisplayNameRef = useRef(profile?.displayName || 'Tú');
  currentDisplayNameRef.current = profile?.displayName || 'Tú';

  const wsRef = useRef<WebSocket | null>(null);
  const sbChannelRef = useRef<{ unsubscribe: () => void } | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackOfferTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const voiceMutedByModRef = useRef(false);

  const sendSignal = useCallback((type: string, payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    const call = activeCallRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !call) return false;
    ws.send(JSON.stringify({ type, payload: { ...payload, roomId: call.roomId } }));
    return true;
  }, []);

  const cleanupPeer = useCallback((peerId: string) => {
    const fallbackTimer = fallbackOfferTimersRef.current.get(peerId);
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackOfferTimersRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    const pc = peerConnsRef.current.get(peerId);
    if (pc) {
      try {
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
      pendingIceRef.current.clear();
      seenEventIdsRef.current.clear();
      if (speakingTimerRef.current) {
        clearInterval(speakingTimerRef.current);
        speakingTimerRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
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
      if (sbChannelRef.current) {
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

  // If user logs out cleanly, terminate call
  useEffect(() => {
    if (!profile?.id && activeCallRef.current) {
      leaveCall();
    }
  }, [profile?.id, leaveCall]);

  // Cleanup only if the root provider itself unmounts (page unload)
  useEffect(() => {
    return () => {
      teardownMediaAndSockets(true);
    };
  }, [teardownMediaAndSockets]);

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
        if (!opts?.forceRecreate && existing.connectionState !== 'closed' && existing.connectionState !== 'failed') {
          return existing;
        }
        cleanupPeer(peerId);
      }

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peerConnsRef.current.set(peerId, pc);
      let iceRestartAttempted = false;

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
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' && !iceRestartAttempted) {
          iceRestartAttempted = true;
          try {
            pc.restartIce();
            return;
          } catch {
            // fall through to cleanup
          }
        }
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeer(peerId);
        }
      };

      return pc;
    },
    [cleanupPeer, sendSignal]
  );

  const handleSignalMessage = useCallback(
    async (evt: { type?: string; eventId?: string; payload?: Record<string, unknown> }) => {
      const call = activeCallRef.current;
      const myId = currentUserIdRef.current;
      if (!call || !evt?.type) return;
      if (evt.eventId) {
        if (seenEventIdsRef.current.has(evt.eventId)) return;
        seenEventIdsRef.current.add(evt.eventId);
        if (seenEventIdsRef.current.size > 300) {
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
        case 'webrtc:voice-peers': {
          if (Array.isArray(p.peers)) {
            const list = p.peers as GlobalVoicePeer[];
            setVoicePeers(list);
            // Safety net: if an existing peer didn't initiate an offer within 1.1s, initiate from our side
            for (const vp of list) {
              if (!vp.userId || vp.userId === myId) continue;
              if (peerConnsRef.current.has(vp.userId) || fallbackOfferTimersRef.current.has(vp.userId)) {
                continue;
              }
              const targetId = vp.userId;
              const timer = setTimeout(() => {
                fallbackOfferTimersRef.current.delete(targetId);
                if (!activeCallRef.current || activeCallRef.current.roomId !== call.roomId) return;
                if (peerConnsRef.current.has(targetId)) return;
                const pc = createPeerConnection(targetId);
                void (async () => {
                  try {
                    const offer = await pc.createOffer();
                    await pc.setLocalDescription(offer);
                    sendSignal('webrtc:offer', { targetUserId: targetId, sdp: pc.localDescription });
                  } catch {
                    cleanupPeer(targetId);
                  }
                })();
              }, 1100);
              fallbackOfferTimersRef.current.set(targetId, timer);
            }
          }
          break;
        }
        case 'room:presence': {
          if (Array.isArray(p.voicePeers)) {
            setVoicePeers(p.voicePeers as GlobalVoicePeer[]);
          }
          break;
        }
        case 'webrtc:voice-state': {
          if (Array.isArray(p.peers)) {
            setVoicePeers(p.peers as GlobalVoicePeer[]);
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
            setVoicePeers(p.peers as GlobalVoicePeer[]);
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
              showToast('Un moderador ha silenciado tu micrófono en la sala.', 'info');
            }
          }
          break;
        }
        case 'webrtc:peer-joined': {
          if (Array.isArray(p.peers)) {
            setVoicePeers(p.peers as GlobalVoicePeer[]);
          }
          const peerId = String(p.userId || '');
          if (!peerId || peerId === myId) return;
          const pendingTimer = fallbackOfferTimersRef.current.get(peerId);
          if (pendingTimer) {
            clearTimeout(pendingTimer);
            fallbackOfferTimersRef.current.delete(peerId);
          }
          const pc = createPeerConnection(peerId, { forceRecreate: true });
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendSignal('webrtc:offer', { targetUserId: peerId, sdp: pc.localDescription });
          } catch {
            cleanupPeer(peerId);
          }
          break;
        }
        case 'webrtc:peer-left': {
          if (Array.isArray(p.peers)) {
            setVoicePeers(p.peers as GlobalVoicePeer[]);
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
            const polite = Boolean(myId && fromId && myId < fromId);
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
          if (pc && p.sdp) {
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
    [cleanupPeer, createPeerConnection, flushPendingIce, leaveCall, sendSignal, showToast]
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

      await connect(0);

      // Multi-instance Supabase broadcast fallback listener for WebRTC signaling
      const sb = await getSupabaseBrowserClient();
      if (sb && activeCallRef.current?.roomId === roomId) {
        const ch = sb.channel(`mystudent-room:${roomId}`);
        ch.on('broadcast', { event: 'mystudent_event' }, (msg) => {
          if (msg?.payload) {
            void handleSignalMessage(
              msg.payload as { type?: string; eventId?: string; payload?: Record<string, unknown> }
            );
          }
        }).subscribe();
        sbChannelRef.current = ch;
      }
    },
    [handleSignalMessage]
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
        const myId = currentUserIdRef.current;
        const myName = currentDisplayNameRef.current || 'Tú';
        const seededPeers = [...initialPeers];
        if (myId && !seededPeers.some((vp) => vp.userId === myId)) {
          seededPeers.push({
            userId: myId,
            displayName: myName,
            muted: startMuted,
            speaking: false,
          });
        }
        setVoicePeers(seededPeers);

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
                setLocalSpeaking(false);
                sendSignal('webrtc:voice-state', { muted: true, speaking: false });
              }
              return;
            }
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) sum += data[i];
            const avg = sum / data.length;
            const isSpeaking = avg > 18;
            if (isSpeaking !== lastSpeaking) {
              lastSpeaking = isSpeaking;
              setLocalSpeaking(isSpeaking);
              sendSignal('webrtc:voice-state', {
                muted: mutedRef.current,
                speaking: isSpeaking,
              });
            }
          }, 260);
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
    [openPersistentVoiceSocket, sendSignal, showToast, teardownMediaAndSockets]
  );

  const toggleMute = useCallback(() => {
    if (voiceMutedByModRef.current && mutedRef.current) {
      showToast('Estás silenciado por moderación de la sala.', 'error');
      return;
    }
    const nextMuted = !mutedRef.current;
    setMuted(nextMuted);
    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getAudioTracks()) {
        t.enabled = !nextMuted;
      }
    }
    if (nextMuted) setLocalSpeaking(false);
    sendSignal('webrtc:voice-state', {
      muted: nextMuted,
      speaking: !nextMuted && localSpeaking,
    });
  }, [localSpeaking, sendSignal, showToast]);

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
        setMuted(true);
        setLocalSpeaking(false);
        if (localStreamRef.current) {
          for (const t of localStreamRef.current.getAudioTracks()) t.enabled = false;
        }
        sendSignal('webrtc:voice-state', { muted: true, speaking: false });
      }
    },
    [leaveCall, sendSignal, showToast]
  );

  return (
    <VoiceCallContext.Provider
      value={{
        activeCall,
        inVoice: Boolean(activeCall),
        connecting,
        muted,
        localSpeaking,
        statusError,
        voicePeers,
        remoteStreams,
        peerVolumes,
        joinCall,
        leaveCall,
        toggleMute,
        setPeerVolume,
        syncRoomModeration,
      }}
    >
      {children}

      {/* Persistent WebRTC Remote Audio Output — stays mounted across all routes */}
      {Object.entries(remoteStreams).map(([peerId, stream]) => (
        <PersistentRemoteAudio
          key={peerId}
          stream={stream}
          volume={peerVolumes[peerId] ?? 1}
        />
      ))}
    </VoiceCallContext.Provider>
  );
}

function PersistentRemoteAudio({ stream, volume }: { stream: MediaStream; volume: number }) {
  const ref = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    el.muted = false;

    let retryCleanup: (() => void) | null = null;
    const tryPlay = () => {
      void el.play().catch(() => {
        const unlock = () => {
          void el.play().catch(() => {});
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

    tryPlay();
    return () => {
      if (retryCleanup) retryCleanup();
    };
  }, [stream]);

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
