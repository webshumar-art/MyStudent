import React, { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { History, Maximize2, Minimize2, Settings, Sparkles, X } from 'lucide-react';
import { useVoiceMode } from '../VoiceProvider.tsx';
import {
  acquireBodyScrollLock,
  ensurePortalRoot,
  isTopMostModal,
  registerModalInStack,
  releaseBodyScrollLock,
  unregisterModalFromStack,
} from '../../components/ui/GlobalModalSystem.tsx';
import { VoiceOrb } from './VoiceOrb.tsx';
import { VoiceVisualizer } from './VoiceVisualizer.tsx';
import { VoiceControls } from './VoiceControls.tsx';
import { VoiceTranscript } from './VoiceTranscript.tsx';
import { VoiceSettings } from './VoiceSettings.tsx';
import { VoiceHistory } from './VoiceHistory.tsx';

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const PROVIDER_LABELS: Record<string, string> = {
  openai_realtime: 'OpenAI Realtime WebRTC',
  gemini_live: 'Gemini Live Streaming',
  stt_tts_fallback: 'Voz IA estándar',
};

export function VoiceModalBody() {
  const {
    isSessionActive,
    uiState,
    activeProvider,
    micEnabled,
    pttActive,
    micLevel,
    outputLevel,
    elapsedSeconds,
    creditsRemaining,
    creditCostPerTurn,
    config,
    preferences,
    voices,
    transcript,
    pendingProposals,
    contextSnapshot,
    historySessions,
    selectedHistoryMessages,
    loadingHistory,
    errorMessage,
    closeVoiceModal,
    minimizeVoice,
    updateContextSnapshot,
    startSession,
    endSession,
    toggleMic,
    startPushToTalk,
    stopPushToTalk,
    interruptAssistant,
    sendTextTurn,
    confirmActionProposal,
    dismissActionProposal,
    updatePreferences,
    loadHistory,
    loadSessionMessages,
    deleteSession,
  } = useVoiceMode();

  const [tab, setTab] = useState<'chat' | 'history' | 'settings'>('chat');
  const [expandedFull, setExpandedFull] = useState(false);
  const modalId = useId();

  useEffect(() => {
    registerModalInStack(modalId);
    acquireBodyScrollLock();
    const onKey = (e: KeyboardEvent) => {
      if (!isTopMostModal(modalId)) return;
      if (e.key === 'Escape') {
        const popoverRoot = ensurePortalRoot('popover');
        if (popoverRoot && popoverRoot.childElementCount > 0) return;
        e.preventDefault();
        e.stopPropagation();
        closeVoiceModal();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      unregisterModalFromStack(modalId);
      releaseBodyScrollLock();
    };
  }, [modalId, closeVoiceModal]);

  const portalRoot = ensurePortalRoot('modal');
  if (!portalRoot) return null;

  const onGamesRoute = contextSnapshot.route === 'games';
  const surfaceClass = onGamesRoute
    ? 'bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 shadow-2xl'
    : 'ms-spotlight-glass';
  const backdropClass = onGamesRoute ? 'bg-slate-950/75' : 'bg-slate-950/55 backdrop-blur-xs';

  return createPortal(
    <div
      className={`fixed inset-0 z-[9100] flex items-end sm:items-center justify-center p-0 sm:p-4 ${backdropClass}`}
      role="dialog"
      aria-modal="true"
      aria-label="MyStudent Voice Mode"
      onClick={closeVoiceModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${
          expandedFull
            ? 'max-w-3xl h-[92dvh] sm:rounded-3xl'
            : 'sm:max-w-xl max-h-[90dvh] rounded-t-3xl sm:rounded-3xl'
        } ${surfaceClass} flex flex-col overflow-hidden`}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                MyStudent Voice
              </h2>
              {isSessionActive && (
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  · {formatElapsed(elapsedSeconds)}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {activeProvider
                ? PROVIDER_LABELS[activeProvider] || activeProvider
                : 'Tutor educativo por voz en tiempo real'}
              {contextSnapshot.roomName
                ? ` · Sala: ${contextSnapshot.roomName} (${
                    contextSnapshot.roomScope === 'SHARED' ? 'Compartido' : 'Privado'
                  })`
                : contextSnapshot.subjectName
                ? ` · ${contextSnapshot.subjectName}`
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {creditsRemaining !== null && (
              <span className="hidden sm:inline-block rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {creditsRemaining} cr · {creditCostPerTurn}/turno
              </span>
            )}
            <button
              type="button"
              onClick={() => setExpandedFull((v) => !v)}
              aria-label={expandedFull ? 'Vista compacta' : 'Ampliar ventana'}
              className="hidden sm:flex rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {expandedFull ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            {isSessionActive && (
              <button
                type="button"
                onClick={minimizeVoice}
                aria-label="Minimizar conversación"
                title="Minimizar sin cortar la llamada"
                className="rounded-xl px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Minimizar
              </button>
            )}
            <button
              type="button"
              onClick={closeVoiceModal}
              aria-label="Cerrar Voice Mode"
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-2 flex items-center gap-5 border-b border-[var(--ms-border-subtle)] text-xs">
          {[
            { id: 'chat' as const, label: 'Conversación', icon: <Sparkles className="w-3.5 h-3.5" /> },
            { id: 'history' as const, label: 'Historial', icon: <History className="w-3.5 h-3.5" /> },
            { id: 'settings' as const, label: 'Ajustes', icon: <Settings className="w-3.5 h-3.5" /> },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative inline-flex items-center gap-1.5 pb-2.5 pt-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[var(--ms-text)]'
                    : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--ms-electric)]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Main Content */}
        <div className="p-5 space-y-4 overflow-y-auto overscroll-contain flex-1">
          {errorMessage && uiState === 'error' && (
            <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
              {errorMessage}
            </div>
          )}

          {tab === 'chat' && (
            <>
              <div className="flex flex-col items-center py-1 space-y-1">
                <VoiceOrb state={uiState} micLevel={micLevel} outputLevel={outputLevel} />
                <VoiceVisualizer state={uiState} micLevel={micLevel} outputLevel={outputLevel} />
              </div>

              <VoiceControls
                isSessionActive={isSessionActive}
                uiState={uiState}
                micEnabled={micEnabled}
                pttActive={pttActive}
                preferences={preferences}
                contextSnapshot={contextSnapshot}
                onStartSession={() => void startSession()}
                onEndSession={() => void endSession()}
                onToggleMic={() => void toggleMic()}
                onStartPtt={() => void startPushToTalk()}
                onStopPtt={stopPushToTalk}
                onInterrupt={interruptAssistant}
                onUpdatePreferences={(patch) => void updatePreferences(patch)}
                onUpdateContext={updateContextSnapshot}
              />

              <VoiceTranscript
                entries={transcript}
                pendingProposals={pendingProposals}
                onSendText={(txt) => void sendTextTurn(txt)}
                onConfirmProposal={(id) => void confirmActionProposal(id)}
                onDismissProposal={dismissActionProposal}
              />
            </>
          )}

          {tab === 'history' && (
            <VoiceHistory
              sessions={historySessions}
              messages={selectedHistoryMessages}
              loading={loadingHistory}
              onLoadHistory={() => void loadHistory()}
              onSelectSession={(id) => void loadSessionMessages(id)}
              onDeleteSession={(id) => void deleteSession(id)}
            />
          )}

          {tab === 'settings' && (
            <VoiceSettings
              preferences={preferences}
              voices={voices}
              capabilities={config?.capabilities}
              allowedProviders={config?.systemConfig.allowedProviders}
              onUpdate={(patch) => void updatePreferences(patch)}
            />
          )}
        </div>
      </div>
    </div>,
    portalRoot
  );
}
