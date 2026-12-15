import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';
import { useVoiceCall } from '../contexts/VoiceCallContext.tsx';
import { VoiceAudioEngine } from './VoiceAudioEngine.ts';
import { VoiceRealtimeClient } from './VoiceRealtimeClient.ts';
import type {
  CreateVoiceSessionResponse,
  VoiceConfigResponse,
  VoiceContextSnapshot,
  VoiceInputMode,
  VoicePrebuiltVoice,
  VoicePreferencesState,
  VoiceProviderMode,
  VoiceSessionRecord,
  VoiceToolProposal,
  VoiceTranscriptMessage,
  VoiceUiState,
} from './types.ts';

export interface VoiceTranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  final: boolean;
  timestamp: string;
  interrupted?: boolean;
}

const DEFAULT_PREFS: VoicePreferencesState = {
  enabled: true,
  preferredProvider: 'auto',
  preferredVoice: 'Zephyr',
  speechRate: 1.0,
  vadSensitivity: 0.55,
  inputMode: 'VAD',
  autoPlayAudio: true,
  saveTranscripts: true,
  noiseSuppression: true,
  languageOverride: 'auto',
};

interface VoiceContextValue {
  isModalOpen: boolean;
  isMinimized: boolean;
  isSessionActive: boolean;
  uiState: VoiceUiState;
  activeProvider: VoiceProviderMode | null;
  activeModel: string | null;
  activeSession: VoiceSessionRecord | null;
  micEnabled: boolean;
  pttActive: boolean;
  micLevel: number;
  outputLevel: number;
  elapsedSeconds: number;
  creditsRemaining: number | null;
  creditCostPerTurn: number;
  config: VoiceConfigResponse | null;
  preferences: VoicePreferencesState;
  voices: VoicePrebuiltVoice[];
  transcript: VoiceTranscriptEntry[];
  pendingProposals: VoiceToolProposal[];
  contextSnapshot: VoiceContextSnapshot;
  historySessions: VoiceSessionRecord[];
  selectedHistoryMessages: VoiceTranscriptMessage[];
  loadingHistory: boolean;
  errorMessage: string | null;
  openVoiceModal: (opts?: Partial<VoiceContextSnapshot> & { autoStart?: boolean }) => void;
  closeVoiceModal: () => void;
  minimizeVoice: () => void;
  expandVoice: () => void;
  updateContextSnapshot: (patch: Partial<VoiceContextSnapshot>) => void;
  startSession: (overrideCtx?: Partial<VoiceContextSnapshot>) => Promise<void>;
  endSession: () => Promise<void>;
  toggleMic: () => Promise<void>;
  startPushToTalk: () => Promise<void>;
  stopPushToTalk: () => void;
  interruptAssistant: () => void;
  sendTextTurn: (text: string) => Promise<void>;
  confirmActionProposal: (proposalId: string) => Promise<void>;
  dismissActionProposal: (proposalId: string) => void;
  updatePreferences: (patch: Partial<VoicePreferencesState>) => Promise<void>;
  loadHistory: () => Promise<void>;
  loadSessionMessages: (sessionId: string) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

export function VoiceProvider({
  currentRoute,
  currentSubTab,
  children,
}: {
  currentRoute: string;
  currentSubTab?: string;
  children: React.ReactNode;
}) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const { inVoice: inPeerCall, muted: peerCallMuted, setMuted: setPeerCallMuted } = useVoiceCall();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [uiState, setUiState] = useState<VoiceUiState>('idle');
  const [activeProvider, setActiveProvider] = useState<VoiceProviderMode | null>(null);
  const [activeModel, setActiveModel] = useState<string | null>(null);
  const [activeSession, setActiveSession] = useState<VoiceSessionRecord | null>(null);
  const [micEnabled, setMicEnabled] = useState(false);
  const [pttActive, setPttActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [creditsRemaining, setCreditsRemaining] = useState<number | null>(null);
  const [creditCostPerTurn, setCreditCostPerTurn] = useState(1);

  const [config, setConfig] = useState<VoiceConfigResponse | null>(null);
  const [preferences, setPreferences] = useState<VoicePreferencesState>(DEFAULT_PREFS);
  const [transcript, setTranscript] = useState<VoiceTranscriptEntry[]>([]);
  const [pendingProposals, setPendingProposals] = useState<VoiceToolProposal[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [historySessions, setHistorySessions] = useState<VoiceSessionRecord[]>([]);
  const [selectedHistoryMessages, setSelectedHistoryMessages] = useState<VoiceTranscriptMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [contextSnapshot, setContextSnapshot] = useState<VoiceContextSnapshot>({
    route: currentRoute,
    subTab: currentSubTab,
    language: 'es',
    practiceMode: false,
  });

  const audioEngineRef = useRef<VoiceAudioEngine | null>(null);
  const clientRef = useRef<VoiceRealtimeClient | null>(null);
  const activeSessionRef = useRef<VoiceSessionRecord | null>(null);
  activeSessionRef.current = activeSession;
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const uiStateRef = useRef(uiState);
  uiStateRef.current = uiState;
  const contextRef = useRef(contextSnapshot);
  contextRef.current = contextSnapshot;
  const activeProviderRef = useRef<VoiceProviderMode | null>(activeProvider);
  activeProviderRef.current = activeProvider;
  const pttHoldingRef = useRef(false);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);

  const isSessionActive = Boolean(activeSession && uiState !== 'idle');

  const getAudioEngine = useCallback((): VoiceAudioEngine => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new VoiceAudioEngine();
    }
    return audioEngineRef.current;
  }, []);

  // Keep route & subTab synced with AppContent + inform server silently if active
  useEffect(() => {
    setContextSnapshot((prev) => {
      if (prev.route === currentRoute && prev.subTab === currentSubTab) return prev;
      const next = { ...prev, route: currentRoute, subTab: currentSubTab };
      if (activeSessionRef.current && clientRef.current) {
        clientRef.current.sendContextUpdate(next);
      }
      return next;
    });
  }, [currentRoute, currentSubTab]);

  // Listen to custom context updates from Workspace modules
  useEffect(() => {
    const onCtx = (evt: Event) => {
      const patch = (evt as CustomEvent<Partial<VoiceContextSnapshot>>).detail;
      if (!patch) return;
      setContextSnapshot((prev) => {
        const next = { ...prev, ...patch };
        if (activeSessionRef.current && clientRef.current) {
          clientRef.current.sendContextUpdate(next);
        }
        return next;
      });
    };
    window.addEventListener('mystudent:voice-context', onCtx as EventListener);
    return () => window.removeEventListener('mystudent:voice-context', onCtx as EventListener);
  }, []);

  // Coordinate GlobalAudioContext ducking / pausing and GlobalActivityManager while Voice session is active
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('mystudent:ai-voice-activity', { detail: { active: isSessionActive } })
    );
    window.dispatchEvent(
      new CustomEvent('mystudent:voice-ai-state', {
        detail: {
          active: isSessionActive,
          uiState,
          elapsedSeconds,
          isMinimized,
          route: currentRoute,
        },
      })
    );
  }, [isSessionActive, uiState, elapsedSeconds, isMinimized, currentRoute]);

  // Session duration timer
  useEffect(() => {
    if (!isSessionActive) {
      if (elapsedTimerRef.current) {
        clearInterval(elapsedTimerRef.current);
        elapsedTimerRef.current = null;
      }
      return;
    }
    startTimeRef.current = Date.now();
    setElapsedSeconds(0);
    elapsedTimerRef.current = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000));
    }, 1000);
    return () => {
      if (elapsedTimerRef.current) {
        clearInterval(elapsedTimerRef.current);
        elapsedTimerRef.current = null;
      }
    };
  }, [isSessionActive]);

  // Cleanup on logout or unmount
  useEffect(() => {
    if (!profile?.id) {
      clientRef.current?.close();
      clientRef.current = null;
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
      setActiveSession(null);
      setUiState('idle');
      setMicEnabled(false);
    }
  }, [profile?.id]);

  useEffect(() => {
    return () => {
      clientRef.current?.close();
      audioEngineRef.current?.dispose();
    };
  }, []);

  const loadConfig = useCallback(async (): Promise<VoiceConfigResponse | null> => {
    if (!profile?.id) return null;
    try {
      const res = await apiFetch<VoiceConfigResponse>('/api/voice/config');
      setConfig(res);
      setPreferences(res.preferences);
      setCreditsRemaining(res.credits.creditsRemaining);
      setCreditCostPerTurn(res.credits.creditCostPerTurn);
      return res;
    } catch {
      return null;
    }
  }, [profile?.id]);

  const upsertTranscript = useCallback(
    (role: 'user' | 'assistant' | 'system', text: string, final: boolean, turnId?: string) => {
      const clean = text.trim();
      if (!clean) return;
      setTranscript((prev) => {
        const key = `${role}:${turnId || 'live'}`;
        const existingIdx = prev.findIndex((item) => item.id === key);
        if (existingIdx >= 0) {
          const updated = [...prev];
          updated[existingIdx] = {
            ...updated[existingIdx],
            text: clean,
            final,
          };
          return updated;
        }
        return [
          ...prev.slice(-60),
          {
            id: turnId ? key : `${role}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
            role,
            text: clean,
            final,
            timestamp: new Date().toISOString(),
          },
        ];
      });
    },
    []
  );

  const endSession = useCallback(async () => {
    const current = activeSessionRef.current;
    const duration = startTimeRef.current
      ? Math.max(0, Math.round((Date.now() - startTimeRef.current) / 1000))
      : elapsedSeconds;

    clientRef.current?.close();
    clientRef.current = null;
    audioEngineRef.current?.stopMicrophone();
    audioEngineRef.current?.interruptPlayback();
    audioEngineRef.current?.setOutputLevelListener(null);

    setActiveSession(null);
    setActiveProvider(null);
    setActiveModel(null);
    setUiState('idle');
    setMicEnabled(false);
    setPttActive(false);
    setMicLevel(0);
    setOutputLevel(0);

    if (current) {
      await apiFetch(`/api/voice/sessions/${encodeURIComponent(current.id)}/close`, {
        method: 'POST',
        body: JSON.stringify({ durationSeconds: duration }),
      }).catch(() => {});
    }
  }, [elapsedSeconds]);

  const startSession = useCallback(
    async (overrideCtx?: Partial<VoiceContextSnapshot>) => {
      if (!profile?.id) return;
      const engine = getAudioEngine();
      await engine.unlock();
      engine.setOutputMuted(!prefsRef.current.autoPlayAudio);
      engine.setOutputLevelListener((lvl) => setOutputLevel(lvl));

      if (activeSessionRef.current) {
        await endSession();
      }

      // Prevent acoustic feedback with Study Room WebRTC peer calls
      if (inPeerCall && !peerCallMuted) {
        setPeerCallMuted(true);
        showToast(
          'Tu micrófono de la llamada de sala se ha silenciado temporalmente mientras usas Voz IA.',
          'info'
        );
      }

      const mergedCtx: VoiceContextSnapshot = {
        ...contextRef.current,
        ...(overrideCtx || {}),
      };
      setContextSnapshot(mergedCtx);
      setErrorMessage(null);
      setUiState('connecting');
      setPendingProposals([]);
      setTranscript([]);

      try {
        const effLang =
          mergedCtx.practiceMode && mergedCtx.learningLanguage
            ? mergedCtx.learningLanguage
            : prefsRef.current.languageOverride !== 'auto'
            ? prefsRef.current.languageOverride
            : mergedCtx.language || 'es';

        const sessionData = await apiFetch<CreateVoiceSessionResponse>('/api/voice/sessions', {
          method: 'POST',
          body: JSON.stringify({
            provider: prefsRef.current.preferredProvider,
            mode: prefsRef.current.inputMode,
            language: effLang,
            voiceName: prefsRef.current.preferredVoice,
            context: mergedCtx,
          }),
        });

        setActiveSession(sessionData.session);
        setActiveProvider(sessionData.session.providerKey);
        setActiveModel(sessionData.session.modelKey);
        setCreditsRemaining(sessionData.creditsRemaining);
        setCreditCostPerTurn(sessionData.creditCostPerTurn);

        if (sessionData.fallbackNotice) {
          showToast(sessionData.fallbackNotice, 'info');
        }

        const client = new VoiceRealtimeClient(engine, {
          onState: (nextState, detail) => {
            setUiState(nextState);
            if (nextState === 'error' && detail) {
              setErrorMessage(detail);
            }
          },
          onUserTranscript: (text, final, turnId) => {
            upsertTranscript('user', text, final, turnId);
          },
          onAssistantTranscript: (text, final, turnId) => {
            upsertTranscript('assistant', text, final, turnId);
          },
          onToolProposal: (proposal) => {
            setPendingProposals((prev) => [...prev, proposal]);
          },
          onNavigateRequest: (destRoute, destSubTab) => {
            window.dispatchEvent(
              new CustomEvent('mystudent:navigate', {
                detail: { route: destRoute, subTab: destSubTab },
              })
            );
          },
          onTurnDone: (info) => {
            if (typeof info.creditsRemaining === 'number') {
              setCreditsRemaining(info.creditsRemaining);
            }
          },
          onProviderChanged: (prov, mod, notice) => {
            setActiveProvider(prov);
            setActiveModel(mod);
            if (notice) showToast(notice, 'info');
          },
          onError: (message) => {
            setErrorMessage(message);
            showToast(message, 'error');
          },
        });
        clientRef.current = client;

        let micStream: MediaStream | null = null;
        try {
          micStream = await engine.startMicrophone({
            noiseSuppression: prefsRef.current.noiseSuppression,
            vadSensitivity: prefsRef.current.vadSensitivity,
            onMicLevel: (lvl) => setMicLevel(lvl),
            onPcm16kChunk: (base64) => {
              client.sendPcmChunk(base64);
            },
            onSpeechActivity: (speaking) => {
              if (speaking && uiStateRef.current === 'speaking') {
                // Instant barge-in!
                client.interrupt();
              } else if (!speaking && prefsRef.current.inputMode === 'VAD') {
                if (activeProviderRef.current === 'stt_tts_fallback') {
                  const wav = engine.finishSnippetCaptureWavBase64();
                  if (wav) {
                    void client.sendFallbackAudioSnippet(
                      wav,
                      contextRef.current,
                      effLang,
                      prefsRef.current.preferredVoice
                    );
                    engine.startSnippetCapture();
                  }
                } else {
                  client.commitAudioInput();
                }
              }
            },
          });
          setMicEnabled(true);
          if (prefsRef.current.inputMode === 'PUSH_TO_TALK') {
            engine.setMicPaused(true);
            setMicEnabled(false);
          } else if (sessionData.session.providerKey === 'stt_tts_fallback') {
            engine.startSnippetCapture();
          }
        } catch (micErr) {
          setMicEnabled(false);
          showToast(
            micErr instanceof Error
              ? `${micErr.message} Puedes escribir por texto debajo.`
              : 'Micrófono no disponible; usa el chat de texto.',
            'info'
          );
        }

        await client.connect(sessionData, {
          micStream,
          speechRate: prefsRef.current.speechRate,
          autoPlayAudio: prefsRef.current.autoPlayAudio,
        });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo iniciar la sesión de MyStudent Voice.';
        setErrorMessage(msg);
        setUiState('error');
        setActiveSession(null);
        showToast(msg, 'error');
      }
    },
    [
      profile?.id,
      getAudioEngine,
      endSession,
      inPeerCall,
      peerCallMuted,
      setPeerCallMuted,
      showToast,
      upsertTranscript,
    ]
  );

  const openVoiceModal = useCallback(
    (opts?: Partial<VoiceContextSnapshot> & { autoStart?: boolean }) => {
      if (opts) {
        const { autoStart: _auto, ...patch } = opts;
        if (Object.keys(patch).length > 0) {
          setContextSnapshot((prev) => ({ ...prev, ...patch }));
        }
      }
      setIsModalOpen(true);
      setIsMinimized(false);
      void loadConfig();
      if (opts?.autoStart && !activeSessionRef.current) {
        void startSession(opts);
      }
    },
    [loadConfig, startSession]
  );

  // Global custom trigger listener (used by AppShell & StudyRooms)
  useEffect(() => {
    const onOpenVoice = (evt: Event) => {
      const detail = (evt as CustomEvent<Partial<VoiceContextSnapshot> & { autoStart?: boolean }>)
        .detail;
      openVoiceModal(detail);
    };
    window.addEventListener('mystudent:open-voice-mode', onOpenVoice as EventListener);
    return () =>
      window.removeEventListener('mystudent:open-voice-mode', onOpenVoice as EventListener);
  }, [openVoiceModal]);

  const closeVoiceModal = useCallback(() => {
    if (activeSessionRef.current) {
      // Minimize cleanly instead of losing active conversation; use endSession button to terminate
      setIsMinimized(true);
      setIsModalOpen(false);
    } else {
      setIsModalOpen(false);
      setIsMinimized(false);
    }
  }, []);

  const minimizeVoice = useCallback(() => {
    setIsModalOpen(false);
    setIsMinimized(true);
  }, []);

  const expandVoice = useCallback(() => {
    setIsMinimized(false);
    setIsModalOpen(true);
    void loadConfig();
  }, [loadConfig]);

  const updateContextSnapshot = useCallback((patch: Partial<VoiceContextSnapshot>) => {
    setContextSnapshot((prev) => {
      const next = { ...prev, ...patch };
      if (activeSessionRef.current && clientRef.current) {
        clientRef.current.sendContextUpdate(next);
      }
      return next;
    });
  }, []);

  const toggleMic = useCallback(async () => {
    const engine = getAudioEngine();
    await engine.unlock();
    if (!activeSessionRef.current) {
      await startSession();
      return;
    }
    const nextEnabled = !micEnabled;
    try {
      if (nextEnabled) {
        await engine.startMicrophone({
          noiseSuppression: prefsRef.current.noiseSuppression,
          vadSensitivity: prefsRef.current.vadSensitivity,
          onMicLevel: (lvl) => setMicLevel(lvl),
          onPcm16kChunk: (base64) => clientRef.current?.sendPcmChunk(base64),
        });
        engine.setMicPaused(false);
        if (activeProviderRef.current === 'stt_tts_fallback') {
          engine.startSnippetCapture();
        }
      } else {
        engine.setMicPaused(true);
        clientRef.current?.commitAudioInput();
      }
      setMicEnabled(nextEnabled);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo acceder al micrófono.', 'error');
    }
  }, [getAudioEngine, micEnabled, startSession, showToast]);

  const startPushToTalk = useCallback(async () => {
    if (pttHoldingRef.current) return;
    pttHoldingRef.current = true;
    const engine = getAudioEngine();
    await engine.unlock();
    if (!activeSessionRef.current) {
      await startSession();
    }
    if (uiStateRef.current === 'speaking') {
      clientRef.current?.interrupt();
    }
    try {
      await engine.startMicrophone({
        noiseSuppression: prefsRef.current.noiseSuppression,
        vadSensitivity: prefsRef.current.vadSensitivity,
        onMicLevel: (lvl) => setMicLevel(lvl),
        onPcm16kChunk: (base64) => clientRef.current?.sendPcmChunk(base64),
      });
      engine.setMicPaused(false);
      if (activeProviderRef.current === 'stt_tts_fallback') {
        engine.startSnippetCapture();
      }
      setMicEnabled(true);
      setPttActive(true);
    } catch {
      pttHoldingRef.current = false;
    }
  }, [getAudioEngine, startSession]);

  const stopPushToTalk = useCallback(() => {
    if (!pttHoldingRef.current) return;
    pttHoldingRef.current = false;
    setPttActive(false);
    const engine = audioEngineRef.current;
    if (!engine) return;

    if (activeProviderRef.current === 'stt_tts_fallback') {
      const wav = engine.finishSnippetCaptureWavBase64();
      if (wav && clientRef.current) {
        const lang =
          contextRef.current.practiceMode && contextRef.current.learningLanguage
            ? contextRef.current.learningLanguage
            : prefsRef.current.languageOverride !== 'auto'
            ? prefsRef.current.languageOverride
            : 'es';
        void clientRef.current.sendFallbackAudioSnippet(
          wav,
          contextRef.current,
          lang,
          prefsRef.current.preferredVoice
        );
      }
    } else {
      clientRef.current?.commitAudioInput();
    }
    engine.setMicPaused(true);
    setMicEnabled(false);
  }, []);

  // Spacebar Push-to-Talk shortcut while modal is open
  useEffect(() => {
    if (!isModalOpen || preferences.inputMode !== 'PUSH_TO_TALK') return;
    const isEditable = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !isEditable(e.target)) {
        e.preventDefault();
        void startPushToTalk();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && pttHoldingRef.current) {
        e.preventDefault();
        stopPushToTalk();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isModalOpen, preferences.inputMode, startPushToTalk, stopPushToTalk]);

  const interruptAssistant = useCallback(() => {
    clientRef.current?.interrupt();
  }, []);

  const sendTextTurn = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const engine = getAudioEngine();
      await engine.unlock();
      if (!activeSessionRef.current || !clientRef.current) {
        // Auto-create session without forcing mic so text/TTS works smoothly
        const lang =
          contextRef.current.practiceMode && contextRef.current.learningLanguage
            ? contextRef.current.learningLanguage
            : prefsRef.current.languageOverride !== 'auto'
            ? prefsRef.current.languageOverride
            : contextRef.current.language || 'es';
        try {
          setUiState('thinking');
          upsertTranscript('user', clean, true);
          const res = await apiFetch<{
            turnId: string;
            assistantTranscript: string;
            audioBase64: string | null;
            creditsRemaining?: number;
          }>('/api/voice/turn', {
            method: 'POST',
            body: JSON.stringify({
              text: clean,
              language: lang,
              voiceName: prefsRef.current.preferredVoice,
              context: contextRef.current,
            }),
          });
          if (res.assistantTranscript) {
            upsertTranscript('assistant', res.assistantTranscript, true, res.turnId);
          }
          if (typeof res.creditsRemaining === 'number') {
            setCreditsRemaining(res.creditsRemaining);
          }
          if (prefsRef.current.autoPlayAudio && res.assistantTranscript) {
            setUiState('speaking');
            if (res.audioBase64) {
              await engine.playEncodedAudioBase64(
                res.audioBase64,
                prefsRef.current.speechRate,
                () => setUiState('idle')
              );
            } else {
              engine.speakBrowserText(
                res.assistantTranscript,
                lang,
                prefsRef.current.speechRate,
                () => setUiState('idle')
              );
            }
          } else {
            setUiState('idle');
          }
        } catch (err) {
          setUiState('error');
          const msg = err instanceof Error ? err.message : 'No se pudo procesar la consulta.';
          setErrorMessage(msg);
          showToast(msg, 'error');
        }
        return;
      }

      const lang =
        contextRef.current.practiceMode && contextRef.current.learningLanguage
          ? contextRef.current.learningLanguage
          : prefsRef.current.languageOverride !== 'auto'
          ? prefsRef.current.languageOverride
          : 'es';
      await clientRef.current.sendTextTurn(
        clean,
        contextRef.current,
        lang,
        prefsRef.current.preferredVoice
      );
    },
    [getAudioEngine, upsertTranscript, showToast]
  );

  const confirmActionProposal = useCallback(
    async (proposalId: string) => {
      const prop = pendingProposals.find((p) => p.proposalId === proposalId);
      if (!prop) return;
      try {
        await apiFetch('/api/voice/actions/execute', {
          method: 'POST',
          body: JSON.stringify({
            sessionId: activeSessionRef.current?.id,
            actionName: prop.actionName,
            payload: prop.payload,
            confirmed: true,
          }),
        });
        setPendingProposals((prev) => prev.filter((p) => p.proposalId !== proposalId));
        upsertTranscript('system', `Confirmado: ${prop.summary}`, true);
        showToast('Acción guardada correctamente.', 'success');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudo ejecutar la acción confirmada.',
          'error'
        );
      }
    },
    [pendingProposals, upsertTranscript, showToast]
  );

  const dismissActionProposal = useCallback((proposalId: string) => {
    setPendingProposals((prev) => prev.filter((p) => p.proposalId !== proposalId));
  }, []);

  const updatePreferences = useCallback(
    async (patch: Partial<VoicePreferencesState>) => {
      const optimistic = { ...prefsRef.current, ...patch };
      setPreferences(optimistic);
      audioEngineRef.current?.setOutputMuted(!optimistic.autoPlayAudio);
      audioEngineRef.current?.updateCaptureOptions({
        vadSensitivity: optimistic.vadSensitivity,
        noiseSuppression: optimistic.noiseSuppression,
      });
      clientRef.current?.updatePlaybackPrefs({
        speechRate: optimistic.speechRate,
        autoPlayAudio: optimistic.autoPlayAudio,
      });

      if (patch.inputMode && activeSessionRef.current && audioEngineRef.current) {
        const nextMode: VoiceInputMode = patch.inputMode;
        if (nextMode === 'PUSH_TO_TALK') {
          audioEngineRef.current.setMicPaused(true);
          setMicEnabled(false);
        }
      }

      try {
        const res = await apiFetch<{ preferences: VoicePreferencesState }>('/api/voice/preferences', {
          method: 'PUT',
          body: JSON.stringify(patch),
        });
        if (res.preferences) setPreferences(res.preferences);
      } catch {
        // keep optimistic local state
      }
    },
    []
  );

  const loadHistory = useCallback(async () => {
    if (!profile?.id) return;
    setLoadingHistory(true);
    try {
      const res = await apiFetch<{ sessions: VoiceSessionRecord[] }>('/api/voice/sessions?limit=25');
      setHistorySessions(res.sessions || []);
    } catch {
      // non-fatal
    } finally {
      setLoadingHistory(false);
    }
  }, [profile?.id]);

  const loadSessionMessages = useCallback(async (sessionId: string) => {
    setLoadingHistory(true);
    try {
      const res = await apiFetch<{ messages: VoiceTranscriptMessage[] }>(
        `/api/voice/sessions/${encodeURIComponent(sessionId)}/messages`
      );
      setSelectedHistoryMessages(res.messages || []);
    } catch {
      setSelectedHistoryMessages([]);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const deleteSession = useCallback(
    async (sessionId: string) => {
      try {
        await apiFetch(`/api/voice/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'DELETE',
        });
        setHistorySessions((prev) => prev.filter((s) => s.id !== sessionId));
        setSelectedHistoryMessages([]);
        showToast('Sesión eliminada del historial.', 'success');
      } catch {
        showToast('No se pudo eliminar la sesión.', 'error');
      }
    },
    [showToast]
  );

  const voices = useMemo(
    () =>
      config?.voices || [
        { id: 'Zephyr', label: 'Zephyr (Clara y equilibrada)', openaiVoice: 'alloy' },
        { id: 'Puck', label: 'Puck (Dinámica y cercana)', openaiVoice: 'verse' },
        { id: 'Kore', label: 'Kore (Serena y didáctica)', openaiVoice: 'sage' },
        { id: 'Charon', label: 'Charon (Grave y pausada)', openaiVoice: 'ash' },
        { id: 'Fenrir', label: 'Fenrir (Firme y directa)', openaiVoice: 'ballad' },
      ],
    [config?.voices]
  );

  useEffect(() => {
    const onCmd = (evt: Event) => {
      const detail = (evt as CustomEvent<{ action?: 'expand' | 'end' }>).detail;
      if (detail?.action === 'expand') {
        expandVoice();
      } else if (detail?.action === 'end') {
        void endSession();
      }
    };
    window.addEventListener('mystudent:voice-ai-command', onCmd as EventListener);
    return () =>
      window.removeEventListener('mystudent:voice-ai-command', onCmd as EventListener);
  }, [expandVoice, endSession]);

  const value = useMemo<VoiceContextValue>(
    () => ({
      isModalOpen,
      isMinimized,
      isSessionActive,
      uiState,
      activeProvider,
      activeModel,
      activeSession,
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
      openVoiceModal,
      closeVoiceModal,
      minimizeVoice,
      expandVoice,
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
    }),
    [
      isModalOpen,
      isMinimized,
      isSessionActive,
      uiState,
      activeProvider,
      activeModel,
      activeSession,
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
      openVoiceModal,
      closeVoiceModal,
      minimizeVoice,
      expandVoice,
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
    ]
  );

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}

export function useVoiceMode() {
  const ctx = useContext(VoiceContext);
  if (!ctx) {
    throw new Error('useVoiceMode must be used within VoiceProvider');
  }
  return ctx;
}
