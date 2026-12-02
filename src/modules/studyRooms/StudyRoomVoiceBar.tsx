import { useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { RoomRealtimeEvent, VoicePeerInfo } from './useRoomRealtime.ts';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

interface StudyRoomVoiceBarProps {
  roomId: string;
  currentUserId: string;
  allowVoice: boolean;
  voiceMutedByMod: boolean;
  realtimeConnected: boolean;
  voicePeers: VoicePeerInfo[];
  sendWebRtcSignal: (type: string, payload: Record<string, unknown>) => boolean;
  registerSignalHandler: (handler: (evt: RoomRealtimeEvent) => void) => () => void;
}

export function StudyRoomVoiceBar({
  roomId,
  currentUserId,
  allowVoice,
  voiceMutedByMod,
  realtimeConnected,
  voicePeers,
  sendWebRtcSignal,
  registerSignalHandler,
}: StudyRoomVoiceBarProps) {
  const { showToast } = useToast();

  const [inVoice, setInVoice] = useState(false);
  const [muted, setMuted] = useState(false);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});

  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inVoiceRef = useRef(inVoice);
  inVoiceRef.current = inVoice;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const cleanupPeer = useCallback((peerId: string) => {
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

  const leaveVoice = useCallback(() => {
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    for (const peerId of Array.from(peerConnsRef.current.keys())) {
      cleanupPeer(peerId);
    }
    if (inVoiceRef.current) {
      sendWebRtcSignal('webrtc:leave-voice', { roomId });
    }
    setInVoice(false);
    setLocalSpeaking(false);
  }, [cleanupPeer, roomId, sendWebRtcSignal]);

  useEffect(() => {
    return () => {
      leaveVoice();
    };
  }, [leaveVoice]);

  // Respect moderator force-mute immediately
  useEffect(() => {
    if (voiceMutedByMod && inVoice) {
      setMuted(true);
      if (localStreamRef.current) {
        for (const t of localStreamRef.current.getAudioTracks()) t.enabled = false;
      }
      sendWebRtcSignal('webrtc:voice-state', { muted: true, speaking: false });
    }
  }, [voiceMutedByMod, inVoice, sendWebRtcSignal]);

  const createPeerConnection = useCallback(
    (peerId: string) => {
      const existing = peerConnsRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peerConnsRef.current.set(peerId, pc);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendWebRtcSignal('webrtc:ice', {
            targetUserId: peerId,
            candidate: e.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (e) => {
        const stream = e.streams[0];
        if (stream) {
          setRemoteStreams((prev) => ({ ...prev, [peerId]: stream }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeer(peerId);
        }
      };

      return pc;
    },
    [cleanupPeer, sendWebRtcSignal]
  );

  // Handle WebRTC signaling events over WebSocket
  useEffect(() => {
    return registerSignalHandler(async (evt) => {
      const p = (evt.payload || {}) as Record<string, unknown>;
      if (!inVoiceRef.current) {
        if (evt.type === 'room:kicked' || evt.type === 'room:moderated') {
          leaveVoice();
        }
        return;
      }

      if (evt.type === 'webrtc:force-muted') {
        setMuted(true);
        if (localStreamRef.current) {
          for (const t of localStreamRef.current.getAudioTracks()) t.enabled = false;
        }
        showToast('Un moderador ha silenciado tu micrófono en la sala.', 'info');
        return;
      }

      if (evt.type === 'webrtc:peer-joined') {
        const peerId = String(p.userId || '');
        if (!peerId || peerId === currentUserId) return;
        const pc = createPeerConnection(peerId);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWebRtcSignal('webrtc:offer', { targetUserId: peerId, sdp: pc.localDescription });
        } catch {
          cleanupPeer(peerId);
        }
        return;
      }

      if (evt.type === 'webrtc:peer-left') {
        const peerId = String(p.userId || '');
        if (peerId) cleanupPeer(peerId);
        return;
      }

      if (evt.type === 'webrtc:offer') {
        const fromId = String(p.fromUserId || '');
        if (!fromId || !p.sdp) return;
        const pc = createPeerConnection(fromId);
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(p.sdp as RTCSessionDescriptionInit));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendWebRtcSignal('webrtc:answer', { targetUserId: fromId, sdp: pc.localDescription });
        } catch {
          cleanupPeer(fromId);
        }
        return;
      }

      if (evt.type === 'webrtc:answer') {
        const fromId = String(p.fromUserId || '');
        const pc = peerConnsRef.current.get(fromId);
        if (pc && p.sdp) {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(p.sdp as RTCSessionDescriptionInit));
          } catch {
            // ignore mismatched state
          }
        }
        return;
      }

      if (evt.type === 'webrtc:ice') {
        const fromId = String(p.fromUserId || '');
        const pc = peerConnsRef.current.get(fromId);
        if (pc && p.candidate) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(p.candidate as RTCIceCandidateInit));
          } catch {
            // ignore transient ICE candidate error
          }
        }
      }
    });
  }, [
    registerSignalHandler,
    currentUserId,
    createPeerConnection,
    cleanupPeer,
    sendWebRtcSignal,
    leaveVoice,
    showToast,
  ]);

  const joinVoice = async () => {
    setStatusError(null);
    if (!allowVoice) {
      setStatusError('El anfitrión desactivó el audio en esta sala.');
      return;
    }
    if (!realtimeConnected) {
      setStatusError('Esperando conexión en tiempo real para señalización de audio.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setStatusError('Tu navegador no soporta captura de audio WebRTC.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      const startMuted = Boolean(voiceMutedByMod);
      setMuted(startMuted);
      for (const t of stream.getAudioTracks()) {
        t.enabled = !startMuted;
      }

      // Real speaking detector via Web Audio API AnalyserNode
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        let lastSpeaking = false;

        speakingTimerRef.current = setInterval(() => {
          if (mutedRef.current) {
            if (lastSpeaking) {
              lastSpeaking = false;
              setLocalSpeaking(false);
              sendWebRtcSignal('webrtc:voice-state', { muted: true, speaking: false });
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
            sendWebRtcSignal('webrtc:voice-state', { muted: mutedRef.current, speaking: isSpeaking });
          }
        }, 250);
      }

      setInVoice(true);
      sendWebRtcSignal('webrtc:join-voice', { muted: startMuted });
    } catch {
      setStatusError('Permiso de micrófono denegado o dispositivo no disponible.');
    }
  };

  const toggleMute = () => {
    if (voiceMutedByMod && muted) {
      showToast('Estás silenciado por moderación de la sala.', 'error');
      return;
    }
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getAudioTracks()) {
        t.enabled = !nextMuted;
      }
    }
    if (nextMuted) setLocalSpeaking(false);
    sendWebRtcSignal('webrtc:voice-state', {
      muted: nextMuted,
      speaking: !nextMuted && localSpeaking,
    });
  };

  return (
    <div className="rounded-2xl glass-panel border border-slate-200/80 dark:border-slate-700/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
          <Headphones className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Audio de sala</span>
        </div>

        {!allowVoice ? (
          <span className="text-[11px] text-slate-400">Desactivado por el anfitrión</span>
        ) : voicePeers.length === 0 && !inVoice ? (
          <span className="text-[11px] text-slate-500">Nadie en canal de voz aún</span>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {voicePeers.map((vp) => {
              const isSelf = vp.userId === currentUserId;
              const speaking = isSelf ? localSpeaking && !muted : vp.speaking && !vp.muted;
              const isMuted = isSelf ? muted : vp.muted;
              return (
                <div
                  key={vp.userId}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${
                    speaking
                      ? 'border-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-medium'
                      : 'border-slate-200 dark:border-slate-700 bg-white/75 dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {isMuted ? (
                    <MicOff className="w-3 h-3 text-red-500" />
                  ) : (
                    <Volume2 className={`w-3 h-3 ${speaking ? 'text-emerald-600' : 'text-blue-600'}`} />
                  )}
                  <span className="truncate max-w-[100px]">{vp.displayName}</span>
                  {!isSelf && remoteStreams[vp.userId] && (
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.1}
                      value={peerVolumes[vp.userId] ?? 1}
                      onChange={(e) =>
                        setPeerVolumes((p) => ({ ...p, [vp.userId]: Number(e.target.value) }))
                      }
                      title="Volumen del participante"
                      className="w-12 accent-blue-600"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {statusError && (
          <span className="text-[11px] text-amber-700 dark:text-amber-300">{statusError}</span>
        )}
      </div>

      {/* Voice Controls */}
      {allowVoice && (
        <div className="flex items-center gap-2 shrink-0">
          {!inVoice ? (
            <button
              type="button"
              onClick={() => void joinVoice()}
              className="inline-flex items-center gap-1.5 liquid-btn-primary rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Unirse al audio</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMute}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 min-h-[40px] text-xs font-semibold ${
                  muted
                    ? 'bg-red-600 text-white'
                    : 'glass-control text-slate-800 dark:text-slate-100'
                }`}
              >
                {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{muted ? 'Silenciado' : 'Micrófono activo'}</span>
              </button>

              <button
                type="button"
                onClick={leaveVoice}
                aria-label="Salir del audio"
                className="inline-flex items-center gap-1 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 px-3 py-2 min-h-[40px] text-xs font-semibold"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>Salir voz</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Hidden Audio Output Elements for Active WebRTC Peers */}
      {Object.entries(remoteStreams).map(([peerId, stream]) => (
        <RemoteAudioPlayer
          key={peerId}
          stream={stream}
          volume={peerVolumes[peerId] ?? 1}
        />
      ))}
    </div>
  );
}

function RemoteAudioPlayer({ stream, volume }: { stream: MediaStream; volume: number }) {
  const ref = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  useEffect(() => {
    if (ref.current) {
      ref.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [volume]);

  return <audio ref={ref} autoPlay playsInline className="hidden" />;
}
