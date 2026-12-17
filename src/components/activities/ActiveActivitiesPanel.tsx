import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronDown,
  Clock,
  Gamepad2,
  Headphones,
  Mic,
  Pause,
  PhoneCall,
  Play,
  Presentation,
  Sparkles,
  Square,
  Trophy,
  X,
} from 'lucide-react';
import {
  useActivityClock,
  useGlobalActivities,
} from '../../services/activityPersistence/GlobalActivityManager.tsx';
import {
  activityKindLabel,
  type ActivityKind,
  type PersistentActivityItem,
  type PersistentTimerState,
} from '../../services/activityPersistence/ActivityRegistry.ts';

function renderKindIcon(kind: ActivityKind) {
  switch (kind) {
    case 'STUDY_ROOM':
      return <Presentation className="w-3.5 h-3.5 text-sky-500" />;
    case 'PARTY_MATCH':
      return <Sparkles className="w-3.5 h-3.5 text-violet-500" />;
    case 'HIDE_SEEK_MATCH':
      return <Gamepad2 className="w-3.5 h-3.5 text-amber-500" />;
    case 'QUIZ_ARENA_MATCH':
      return <Trophy className="w-3.5 h-3.5 text-indigo-500" />;
    case 'STUDY_SESSION':
      return <BookOpen className="w-3.5 h-3.5 text-blue-500" />;
    case 'TIMER':
      return <Clock className="w-3.5 h-3.5 text-emerald-500" />;
    case 'VOICE_CALL':
      return <PhoneCall className="w-3.5 h-3.5 text-emerald-500" />;
    case 'VOICE_AI':
      return <Mic className="w-3.5 h-3.5 text-indigo-500" />;
    case 'AUDIO_PLAYER':
      return <Headphones className="w-3.5 h-3.5 text-cyan-500" />;
  }
}

export function ActiveActivitiesPanel() {
  const {
    activities,
    openActivity,
    stopActivity,
    pauseStudySession,
    resumeStudySession,
    pauseTimer,
    resumeTimer,
    getActivityElapsedLabel,
  } = useGlobalActivities();
  const nowMs = useActivityClock();

  const [open, setOpen] = useState(false);
  const [quickSwitchPrivacy, setQuickSwitchPrivacy] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onQuickSwitch = (evt: Event) => {
      const active = Boolean((evt as CustomEvent<{ active?: boolean }>).detail?.active);
      setQuickSwitchPrivacy(active);
    };
    window.addEventListener('mystudent:party-quick-switch', onQuickSwitch as EventListener);
    return () =>
      window.removeEventListener('mystudent:party-quick-switch', onQuickSwitch as EventListener);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, [open]);

  if (activities.length === 0) return null;

  const primary = activities[0];
  const primaryClock = getActivityElapsedLabel(primary, nowMs);
  const isMaskedGame =
    quickSwitchPrivacy &&
    (primary.kind === 'PARTY_MATCH' ||
      primary.kind === 'HIDE_SEEK_MATCH' ||
      primary.kind === 'QUIZ_ARENA_MATCH');
  const triggerLabel = isMaskedGame
    ? 'Estudio activo'
    : primaryClock || `${activities.length} ${activities.length === 1 ? 'activa' : 'activas'}`;

  const handleTogglePause = (item: PersistentActivityItem) => {
    if (item.kind === 'STUDY_SESSION') {
      if (item.status === 'PAUSED') {
        void resumeStudySession();
      } else {
        void pauseStudySession();
      }
      return;
    }
    if (item.kind === 'TIMER') {
      const ts = item.state as unknown as PersistentTimerState;
      if (!ts?.mode) return;
      if (ts.status === 'PAUSED') {
        resumeTimer(ts.mode);
      } else {
        pauseTimer(ts.mode);
      }
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Ver actividades activas"
        aria-expanded={open}
        title="Actividades activas en curso"
        className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 min-h-[36px] sm:min-h-[38px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
          open
            ? 'liquid-btn-primary text-white'
            : 'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.38)]'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            primary.status === 'PAUSED'
              ? 'bg-amber-400'
              : primary.status === 'RECONNECTING'
              ? 'bg-sky-400'
              : 'bg-emerald-500'
          }`}
          aria-hidden="true"
        />
        <span className="hidden sm:inline-flex items-center">
          {renderKindIcon(isMaskedGame ? 'STUDY_SESSION' : primary.kind)}
        </span>
        <span className="font-mono text-[11px] sm:text-xs tabular-nums">{triggerLabel}</span>
        {activities.length > 1 && (
          <span
            className={`inline-flex items-center justify-center rounded-md px-1 text-[10px] font-mono tabular-nums ${
              open
                ? 'bg-white/20 text-white'
                : 'bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-electric)]'
            }`}
          >
            +{activities.length - 1}
          </span>
        )}
        <ChevronDown className="w-3 h-3 opacity-70" />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl ms-spotlight-glass p-2 z-50 space-y-1.5">
          <div className="flex items-center justify-between px-2.5 pt-1 pb-1.5 border-b ms-hairline">
            <div className="flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[var(--ms-electric)]" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ms-text-muted)]">
                Actividades activas ({activities.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar panel de actividades"
              className="p-1 rounded-lg text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto space-y-1 pr-0.5">
            {activities.map((item) => {
              const clock = getActivityElapsedLabel(item, nowMs);
              const maskedItem =
                quickSwitchPrivacy &&
                (item.kind === 'PARTY_MATCH' ||
                  item.kind === 'HIDE_SEEK_MATCH' ||
                  item.kind === 'QUIZ_ARENA_MATCH');
              const displayTitle = maskedItem ? 'Sesión de repaso' : item.title;
              const displaySubtitle = maskedItem
                ? 'Actividad en segundo plano'
                : item.subtitle || activityKindLabel(item.kind);
              const canPauseResume = item.kind === 'STUDY_SESSION' || item.kind === 'TIMER';

              return (
                <div
                  key={item.activityKey}
                  className="rounded-xl ms-surface-inset p-2.5 flex items-center justify-between gap-2 transition-colors hover:border-[rgba(var(--ms-accent-rgb),0.32)]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      openActivity(item);
                    }}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                  >
                    <span className="w-8 h-8 rounded-lg bg-[rgba(var(--ms-accent-rgb),0.09)] flex items-center justify-center shrink-0">
                      {renderKindIcon(maskedItem ? 'STUDY_SESSION' : item.kind)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-[var(--ms-text)] truncate">
                        {displayTitle}
                      </span>
                      <span className="block text-[11px] text-[var(--ms-text-muted)] truncate">
                        {displaySubtitle}
                      </span>
                    </span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {clock && !maskedItem && (
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--ms-electric)] pr-1">
                        {clock}
                      </span>
                    )}

                    {canPauseResume && (
                      <button
                        type="button"
                        onClick={() => handleTogglePause(item)}
                        title={item.status === 'PAUSED' ? 'Reanudar' : 'Pausar'}
                        aria-label={item.status === 'PAUSED' ? 'Reanudar actividad' : 'Pausar actividad'}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ms-text-muted)] hover:text-[var(--ms-text)] hover:bg-[rgba(var(--ms-accent-rgb),0.1)]"
                      >
                        {item.status === 'PAUSED' ? (
                          <Play className="w-3.5 h-3.5" />
                        ) : (
                          <Pause className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        void stopActivity(item);
                      }}
                      title="Finalizar o salir"
                      aria-label={`Finalizar ${displayTitle}`}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-500/10"
                    >
                      <Square className="w-3 h-3 fill-current" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
