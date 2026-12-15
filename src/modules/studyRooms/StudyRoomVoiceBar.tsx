import { useEffect } from 'react';
import { Headphones, Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import { useVoiceCall } from '../../contexts/VoiceCallContext.tsx';
import { playUiSfx } from '../../services/sfx.ts';
import type { VoicePeerInfo } from './useRoomRealtime.ts';

interface StudyRoomVoiceBarProps {
  roomId: string;
  roomName: string;
  subjectLabel?: string;
  currentUserId: string;
  allowVoice: boolean;
  voiceMutedByMod: boolean;
  realtimeConnected: boolean;
  voicePeers: VoicePeerInfo[];
}

export function StudyRoomVoiceBar({
  roomId,
  roomName,
  subjectLabel,
  currentUserId,
  allowVoice,
  voiceMutedByMod,
  realtimeConnected,
  voicePeers,
}: StudyRoomVoiceBarProps) {
  const {
    activeCall,
    connecting,
    muted,
    localSpeaking,
    statusError,
    voicePeers: callVoicePeers,
    remoteStreams,
    peerVolumes,
    joinCall,
    leaveCall,
    toggleMute,
    setPeerVolume,
    syncRoomModeration,
  } = useVoiceCall();

  const inThisRoomVoice = activeCall?.roomId === roomId;
  const inOtherRoomVoice = Boolean(activeCall && activeCall.roomId !== roomId);
  const displayedPeers = inThisRoomVoice
    ? callVoicePeers.length >= voicePeers.length
      ? callVoicePeers
      : voicePeers
    : voicePeers;

  useEffect(() => {
    if (inThisRoomVoice) {
      syncRoomModeration({ roomId, allowVoice, voiceMutedByMod });
    }
  }, [inThisRoomVoice, roomId, allowVoice, voiceMutedByMod, syncRoomModeration]);

  const handleJoin = () => {
    playUiSfx('toggle');
    void joinCall({
      roomId,
      roomName,
      subjectLabel,
      allowVoice,
      voiceMutedByMod,
      initialPeers: voicePeers,
    });
  };

  return (
    <div className="rounded-2xl ms-surface border border-slate-200/80 dark:border-slate-700/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
          <Headphones className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Audio de sala</span>
        </div>

        {!allowVoice ? (
          <span className="text-[11px] text-slate-400">Desactivado por el anfitrión</span>
        ) : displayedPeers.length === 0 && !inThisRoomVoice ? (
          <span className="text-[11px] text-slate-500">Nadie en canal de voz aún</span>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {displayedPeers.map((vp) => {
              const isSelf = vp.userId === currentUserId;
              const speaking =
                isSelf && inThisRoomVoice ? localSpeaking && !muted : vp.speaking && !vp.muted;
              const isMuted = isSelf && inThisRoomVoice ? muted : vp.muted;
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
                  <span className="truncate max-w-[110px]">{vp.displayName}</span>
                  {inThisRoomVoice && !isSelf && remoteStreams[vp.userId] && (
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.1}
                      value={peerVolumes[vp.userId] ?? 1}
                      onChange={(e) => setPeerVolume(vp.userId, Number(e.target.value))}
                      title="Volumen del participante"
                      className="w-12 accent-blue-600"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {inThisRoomVoice && statusError && (
          <span className="text-[11px] text-amber-700 dark:text-amber-300">{statusError}</span>
        )}
        {inOtherRoomVoice && activeCall && (
          <span className="text-[11px] text-blue-700 dark:text-blue-300">
            Llamada activa en «{activeCall.roomName}»
          </span>
        )}
      </div>

      {/* Persistent Voice Controls */}
      {allowVoice && (
        <div className="flex items-center gap-2 shrink-0">
          {!inThisRoomVoice ? (
            <button
              type="button"
              disabled={connecting || !realtimeConnected}
              onClick={handleJoin}
              className="inline-flex items-center gap-1.5 liquid-btn-primary rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold disabled:opacity-50"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>
                {connecting
                  ? 'Conectando…'
                  : inOtherRoomVoice
                  ? 'Cambiar a este audio'
                  : 'Unirse al audio'}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  playUiSfx('toggle');
                  toggleMute();
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 min-h-[40px] text-xs font-semibold ${
                  muted
                    ? 'bg-red-600 text-white'
                    : 'ms-surface-inset text-slate-800 dark:text-slate-100'
                }`}
              >
                {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{muted ? 'Silenciado' : 'Micrófono activo'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiSfx('click');
                  leaveCall();
                }}
                aria-label="Salir de la llamada"
                className="inline-flex items-center gap-1 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 px-3 py-2 min-h-[40px] text-xs font-semibold"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>Salir voz</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
