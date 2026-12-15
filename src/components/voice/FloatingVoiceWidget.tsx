import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Headphones,
  Mic,
  MicOff,
  PhoneOff,
  Users,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useVoiceCall } from '../../contexts/VoiceCallContext.tsx';
import { playUiSfx } from '../../services/sfx.ts';

const WIDGET_POS_KEY = 'mystudent_floating_voice_pos';

function clampPosition(x: number, y: number, expanded: boolean) {
  if (typeof window === 'undefined') return { x: 16, y: 80 };
  const width = expanded ? 300 : 264;
  const height = expanded ? 280 : 72;
  const maxX = Math.max(8, window.innerWidth - width - 12);
  const maxY = Math.max(12, window.innerHeight - height - 88);
  return {
    x: Math.max(8, Math.min(maxX, x)),
    y: Math.max(12, Math.min(maxY, y)),
  };
}

export function FloatingVoiceWidget() {
  const { profile } = useAuth();
  const {
    activeCall,
    muted,
    localSpeaking,
    audioBlocked,
    voicePeers,
    remoteStreams,
    peerVolumes,
    toggleMute,
    leaveCall,
    setPeerVolume,
    unlockAudio,
  } = useVoiceCall();

  const [expanded, setExpanded] = useState(false);
  const [quickSwitchActive, setQuickSwitchActive] = useState(false);

  useEffect(() => {
    const onQuickSwitch = (evt: Event) => {
      const detail = (evt as CustomEvent<{ active?: boolean }>).detail;
      setQuickSwitchActive(Boolean(detail?.active));
    };
    window.addEventListener('mystudent:party-quick-switch', onQuickSwitch as EventListener);
    return () =>
      window.removeEventListener('mystudent:party-quick-switch', onQuickSwitch as EventListener);
  }, []);

  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = localStorage.getItem(WIDGET_POS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { x?: number; y?: number };
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return clampPosition(parsed.x, parsed.y, false);
        }
      }
    } catch {
      // ignore
    }
    const defaultX = typeof window !== 'undefined' ? Math.max(12, window.innerWidth - 290) : 16;
    return clampPosition(defaultX, 76, false);
  });

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const onResize = () => {
      setPos((cur) => clampPosition(cur.x, cur.y, expanded));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [expanded]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest('button, input, a')) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: pos.x,
        origY: pos.y,
        moved: false,
      };
    },
    [pos.x, pos.y]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        dragRef.current.moved = true;
      }
      const next = clampPosition(dragRef.current.origX + dx, dragRef.current.origY + dy, expanded);
      setPos(next);
    },
    [expanded]
  );

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    if (dragRef.current.moved) {
      setPos((cur) => {
        try {
          localStorage.setItem(WIDGET_POS_KEY, JSON.stringify(cur));
        } catch {
          // ignore
        }
        return cur;
      });
    }
    dragRef.current = null;
  }, []);

  if (!activeCall || !profile) return null;

  const anySpeaking =
    (localSpeaking && !muted) ||
    voicePeers.some((vp) => vp.userId !== profile.id && vp.speaking && !vp.muted);

  const activeSpeakerNames = voicePeers
    .filter((vp) => (vp.userId === profile.id ? localSpeaking && !muted : vp.speaking && !vp.muted))
    .map((vp) => vp.displayName);

  return (
    <div
      style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      role="region"
      aria-label="Llamada de voz activa"
      className={`fixed top-0 left-0 z-40 touch-none select-none transition-shadow duration-200 ${
        expanded ? 'w-[300px]' : 'w-[264px]'
      } rounded-3xl ms-spotlight-glass border ${
        anySpeaking
          ? 'border-emerald-400/80 shadow-[0_14px_34px_rgba(16,185,129,0.22)]'
          : 'border-blue-200/80 dark:border-slate-700/80 shadow-[0_14px_34px_rgba(15,23,42,0.16)]'
      } p-3 backdrop-blur-2xl`}
    >
      {/* Compact Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 cursor-grab active:cursor-grabbing">
          <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <div
            className={`w-8 h-8 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
              anySpeaking
                ? 'bg-emerald-500 text-white'
                : 'bg-blue-600/12 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400'
            }`}
          >
            <Headphones className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {quickSwitchActive && activeCall.roomId.startsWith('party:')
                ? 'Canal de audio · Estudio'
                : activeCall.roomName}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
              {activeSpeakerNames.length > 0
                ? `Hablando: ${activeSpeakerNames[0]}`
                : `${Math.max(1, voicePeers.length)} en voz`}
            </p>
            {audioBlocked && (
              <button
                type="button"
                onClick={unlockAudio}
                className="mt-1 inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white"
              >
                <Volume2 className="w-3 h-3" />
                Activar sonido
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              playUiSfx('toggle');
              toggleMute();
            }}
            title={muted ? 'Activar micrófono' : 'Silenciar micrófono'}
            aria-label={muted ? 'Activar micrófono' : 'Silenciar micrófono'}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
              muted
                ? 'bg-red-600 text-white'
                : 'ms-surface-inset text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800'
            }`}
          >
            {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              playUiSfx('click');
              setExpanded((v) => !v);
            }}
            title={expanded ? 'Minimizar llamada' : 'Ver participantes de voz'}
            aria-label={expanded ? 'Minimizar llamada' : 'Ver participantes de voz'}
            className="w-8 h-9 rounded-xl ms-surface-inset flex items-center justify-center text-slate-600 dark:text-slate-300"
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              playUiSfx('click');
              leaveCall();
            }}
            title="Salir de la llamada"
            aria-label="Salir de la llamada"
            className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white flex items-center justify-center transition-colors"
          >
            <PhoneOff className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Expanded Details */}
      {expanded && (
        <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1 font-medium">
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Participantes ({Math.max(1, voicePeers.length)})</span>
            </span>
            <button
              type="button"
              onClick={() => {
                playUiSfx('click');
                window.dispatchEvent(
                  new CustomEvent('mystudent:navigate', {
                    detail: activeCall.roomId.startsWith('party:')
                      ? {
                          route: 'party',
                          subTab: activeCall.roomId.slice(6),
                          roomId: activeCall.roomId,
                        }
                      : {
                          route: 'study',
                          subTab: 'study_rooms',
                          roomId: activeCall.roomId,
                        },
                  })
                );
              }}
              className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              <span>Ir a la sala</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
            {voicePeers.length === 0 ? (
              <div className="flex items-center justify-between text-xs px-2 py-1.5 rounded-xl bg-white/60 dark:bg-slate-900/60">
                <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                  {profile.displayName} (Tú)
                </span>
                {muted ? (
                  <MicOff className="w-3.5 h-3.5 text-red-500" />
                ) : (
                  <Volume2 className={`w-3.5 h-3.5 ${localSpeaking ? 'text-emerald-500' : 'text-blue-500'}`} />
                )}
              </div>
            ) : (
              voicePeers.map((vp) => {
                const isSelf = vp.userId === profile.id;
                const peerMuted = isSelf ? muted : vp.muted;
                const peerSpeaking = isSelf ? localSpeaking && !muted : vp.speaking && !vp.muted;
                return (
                  <div
                    key={vp.userId}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs ${
                      peerSpeaking
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'border-slate-200/70 dark:border-slate-800 bg-white/65 dark:bg-slate-900/60'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {peerMuted ? (
                        <MicOff className="w-3 h-3 text-red-500 shrink-0" />
                      ) : (
                        <Volume2
                          className={`w-3 h-3 shrink-0 ${
                            peerSpeaking ? 'text-emerald-600' : 'text-blue-600'
                          }`}
                        />
                      )}
                      <span className="truncate text-slate-800 dark:text-slate-100 font-medium">
                        {vp.displayName}
                        {isSelf ? ' (Tú)' : ''}
                      </span>
                    </div>
                    {!isSelf && remoteStreams[vp.userId] && (
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={peerVolumes[vp.userId] ?? 1}
                        onChange={(e) => setPeerVolume(vp.userId, Number(e.target.value))}
                        aria-label={`Volumen de ${vp.displayName}`}
                        className="w-16 accent-blue-600"
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              playUiSfx('click');
              leaveCall();
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white py-2 text-xs font-semibold transition-colors"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span>Salir de la llamada</span>
          </button>
        </div>
      )}
    </div>
  );
}
