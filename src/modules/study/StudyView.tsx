import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Camera,
  Clock,
  Edit3,
  FileText,
  Filter,
  Globe2,
  Layers,
  Loader2,
  MessageSquare,
  Paperclip,
  Pause,
  Play,
  Plus,
  Presentation,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, uploadFileToServer } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import { HomeworkCameraModal } from '../ai/HomeworkCameraModal.tsx';
import { DictionaryView } from '../dictionary/DictionaryView.tsx';
import { playUiSfx } from '../../services/sfx.ts';
import {
  useActivityClock,
  useGlobalActivities,
} from '../../services/activityPersistence/GlobalActivityManager.tsx';
import {
  computeTimerElapsedMs,
  computeTimerRemainingMs,
} from '../../services/activityPersistence/PersistentActivityState.ts';
import { formatDurationMs } from '../../services/activityPersistence/ActivityRegistry.ts';
import type { StudySession, StudyStats, Subject } from '../../types/mystudent.ts';

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(
    2,
    '0'
  )}`;
}

function formatDurationHuman(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${s}s`;
}

interface DailyLogAttachment {
  url: string;
  name: string;
  mimeType?: string;
}

interface PendingAttachment extends DailyLogAttachment {
  localId: string;
  file?: File;
}

interface DailyLogItem {
  id: string;
  title: string;
  content: string;
  subjectId: string | null;
  attachmentUrl: string | null;
  attachmentName: string | null;
  topicTags?: string[];
  learnedDate?: string | null;
  attachmentsJson?: DailyLogAttachment[];
  createdAt: string;
}

export function StudyView({ embedded = false }: { embedded?: boolean }) {
  const { refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);

  const [activeSession, setActiveSession] = useState<StudySession | null>(null);
  const [history, setHistory] = useState<StudySession[]>([]);
  const [stats, setStats] = useState<StudyStats | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);

  // Timer inputs
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [description, setDescription] = useState('');
  const [historySubjectFilter, setHistorySubjectFilter] = useState('ALL');
  const [busyAction, setBusyAction] = useState(false);

  // Smart Study Daily Log inputs
  const [dailySubjectId, setDailySubjectId] = useState('');
  const [dailyTitle, setDailyTitle] = useState('');
  const [dailyLearnedDate, setDailyLearnedDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [dailyContent, setDailyContent] = useState('');
  const [dailyTagInput, setDailyTagInput] = useState('');
  const [dailyTopicTags, setDailyTopicTags] = useState<string[]>([]);
  const [dailyAttachments, setDailyAttachments] = useState<PendingAttachment[]>([]);

  const [dailyLogs, setDailyLogs] = useState<DailyLogItem[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [analyzingPhotos, setAnalyzingPhotos] = useState(false);
  const [analyzeRetakeReason, setAnalyzeRetakeReason] = useState<string | null>(null);
  const [analyzeUncertainParts, setAnalyzeUncertainParts] = useState<string[]>([]);
  const [submittingLog, setSubmittingLog] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [dictionaryOpen, setDictionaryOpen] = useState(false);

  // Daily Log filters
  const [logFilterSubject, setLogFilterSubject] = useState('ALL');
  const [logFilterDate, setLogFilterDate] = useState('');
  const [logFilterTopic, setLogFilterTopic] = useState('');

  // Edit / Delete modal state
  const [editingLog, setEditingLog] = useState<DailyLogItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubjectId, setEditSubjectId] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editTagsText, setEditTagsText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(null);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);

  const {
    activeStudySession: globalStudySession,
    timers,
    syncStudySessionFromServer,
    startTimer,
    pauseTimer,
    resumeTimer,
    resetTimer,
    stopTimer,
  } = useGlobalActivities();
  const [countdownMinutes, setCountdownMinutes] = useState(20);
  const [pomodoroWorkMin, setPomodoroWorkMin] = useState(25);
  const [pomodoroBreakMin, setPomodoroBreakMin] = useState(5);

  // Clock offset between client & server so live timer stays accurate
  const [serverSkewMs, setServerSkewMs] = useState(0);
  const nowMs = useActivityClock();

  const loadStudyData = useCallback(async () => {
    try {
      const tzOffsetMinutes = new Date().getTimezoneOffset();
      const [studyRes, subjRes, logsRes] = await Promise.all([
        apiFetch<{
          activeSession: StudySession | null;
          history: StudySession[];
          stats: StudyStats;
        }>(`/api/study?tzOffsetMinutes=${tzOffsetMinutes}`),
        apiFetch<{ subjects: Subject[] }>('/api/academic/subjects'),
        apiFetch<{ dailyLogs: DailyLogItem[] }>('/api/study/daily-logs').catch(() => ({
          dailyLogs: [],
        })),
      ]);

      setActiveSession(studyRes.activeSession);
      syncStudySessionFromServer(studyRes.activeSession);
      if (studyRes.activeSession?.serverTime) {
        setServerSkewMs(Date.parse(studyRes.activeSession.serverTime) - Date.now());
      }
      setHistory(studyRes.history);
      setStats(studyRes.stats);
      setSubjects(subjRes.subjects);
      setDailyLogs(logsRes.dailyLogs || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar el estudio.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, syncStudySessionFromServer]);

  useEffect(() => {
    void loadStudyData();
  }, [loadStudyData]);

  // If study session was finalized from the global Mini Panel while viewing StudyView, refresh
  useEffect(() => {
    if (activeSession && !globalStudySession) {
      void loadStudyData();
    }
  }, [activeSession, globalStudySession, loadStudyData]);

  const liveElapsedSeconds = useMemo(() => {
    if (!activeSession) return 0;
    const base = activeSession.accumulatedSeconds || 0;
    if (activeSession.status !== 'ACTIVE' || !activeSession.lastResumedAt) {
      return base;
    }
    const resumedMs = Date.parse(activeSession.lastResumedAt);
    const adjustedNow = nowMs + serverSkewMs;
    const delta = Math.max(0, Math.floor((adjustedNow - resumedMs) / 1000));
    return base + delta;
  }, [activeSession, nowMs, serverSkewMs]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      const res = await apiFetch<{ session: StudySession }>('/api/study/start', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: selectedSubjectId || null,
          description: description.trim(),
        }),
      });
      setActiveSession(res.session);
      syncStudySessionFromServer(res.session);
      if (res.session.serverTime) {
        setServerSkewMs(Date.parse(res.session.serverTime) - Date.now());
      }
      setDescription('');
      playUiSfx('toggle');
      window.dispatchEvent(
        new CustomEvent('mystudent:pomodoro-state', { detail: { state: 'STARTED' } })
      );
      showToast('Sesión de estudio iniciada.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo iniciar la sesión.',
        'error'
      );
      await loadStudyData();
    } finally {
      setBusyAction(false);
    }
  };

  const handlePause = async () => {
    if (!activeSession) return;
    setBusyAction(true);
    try {
      const res = await apiFetch<{ session: StudySession }>(
        `/api/study/${activeSession.id}/pause`,
        { method: 'POST' }
      );
      const nextSession = { ...activeSession, ...res.session };
      setActiveSession(nextSession);
      syncStudySessionFromServer(nextSession);
      playUiSfx('toggle');
      window.dispatchEvent(
        new CustomEvent('mystudent:pomodoro-state', { detail: { state: 'PAUSED' } })
      );
      showToast('Sesión pausada.', 'info');
    } catch {
      showToast('No se pudo pausar la sesión.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleResume = async () => {
    if (!activeSession) return;
    setBusyAction(true);
    try {
      const res = await apiFetch<{ session: StudySession }>(
        `/api/study/${activeSession.id}/resume`,
        { method: 'POST' }
      );
      if (res.session.serverTime) {
        setServerSkewMs(Date.parse(res.session.serverTime) - Date.now());
      }
      const nextSession = { ...activeSession, ...res.session };
      setActiveSession(nextSession);
      syncStudySessionFromServer(nextSession);
      playUiSfx('toggle');
      window.dispatchEvent(
        new CustomEvent('mystudent:pomodoro-state', { detail: { state: 'RESUMED' } })
      );
      showToast('Sesión reanudada.', 'success');
    } catch {
      showToast('No se pudo reanudar la sesión.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleFinish = async () => {
    if (!activeSession) return;
    setBusyAction(true);
    try {
      const res = await apiFetch<{
        session: StudySession;
        reward?: { xpAdded: number } | null;
      }>(`/api/study/${activeSession.id}/finish`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setActiveSession(null);
      syncStudySessionFromServer(null);
      playUiSfx('pomodoroDone');
      window.dispatchEvent(
        new CustomEvent('mystudent:pomodoro-state', { detail: { state: 'FINISHED' } })
      );
      if (res.reward?.xpAdded) {
        showToast(
          `Sesión finalizada (${formatDurationHuman(res.session.durationSeconds)}) · +${res.reward.xpAdded} XP`,
          'success'
        );
        void refreshProfile();
      } else {
        showToast(
          `Sesión guardada (${formatDurationHuman(res.session.durationSeconds)}).`,
          'success'
        );
      }
      await loadStudyData();
    } catch {
      showToast('No se pudo finalizar la sesión.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteSession = async (id: string) => {
    try {
      await apiFetch(`/api/study/${id}`, { method: 'DELETE' });
      setConfirmDeleteSessionId(null);
      showToast('Sesión eliminada.', 'success');
      await loadStudyData();
    } catch {
      showToast('No se pudo eliminar la sesión.', 'error');
    }
  };

  const addDailyFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setUploadingFiles(true);
    setAnalyzeRetakeReason(null);
    try {
      const uploaded: PendingAttachment[] = [];
      for (const file of files.slice(0, 6)) {
        const res = await uploadFileToServer(file, 'notes');
        uploaded.push({
          localId: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          url: res.url,
          name: res.fileName,
          mimeType: file.type,
          file,
        });
      }
      setDailyAttachments((prev) => [...prev, ...uploaded].slice(0, 10));
      showToast(
        uploaded.length === 1
          ? `Archivo "${uploaded[0].name}" adjuntado.`
          : `${uploaded.length} archivos adjuntados.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo adjuntar el archivo.', 'error');
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleAnalyzeWithAI = async () => {
    const analyzableFiles = dailyAttachments.filter((a) => a.file);
    if (analyzableFiles.length === 0 && !dailyContent.trim()) {
      showToast(
        'Adjunta al menos una foto/documento o escribe unas líneas antes de analizar con IA.',
        'info'
      );
      return;
    }

    setAnalyzingPhotos(true);
    setAnalyzeRetakeReason(null);
    setAnalyzeUncertainParts([]);
    const tempDocIds: string[] = [];
    try {
      for (const att of analyzableFiles) {
        if (!att.file) continue;
        const dataBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
          reader.readAsDataURL(att.file!);
        });
        const uploaded = await apiFetch<{ document: { id: string } }>('/api/ai/documents', {
          method: 'POST',
          body: JSON.stringify({
            fileName: att.name,
            mimeType: att.mimeType || 'image/jpeg',
            dataBase64,
            subjectId: dailySubjectId || null,
            storageMode: 'TEMPORARY',
            expiresInMinutes: 60,
          }),
        });
        if (uploaded.document?.id) {
          tempDocIds.push(uploaded.document.id);
        }
      }

      const analysis = await apiFetch<{
        needsRetake: boolean;
        retakeReason?: string;
        suggestedTitle: string;
        extractedExplanation: string;
        suggestedTopics: string[];
        uncertainParts?: string[];
      }>('/api/study/daily-log/analyze', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: dailySubjectId || null,
          documentIds: tempDocIds,
          draftText: dailyContent.trim(),
        }),
      });

      if (analysis.needsRetake) {
        setAnalyzeRetakeReason(
          analysis.retakeReason ||
            'La imagen no se lee con nitidez. Repite la foto con buena iluminación para un mejor resultado.'
        );
      }
      if (Array.isArray(analysis.uncertainParts) && analysis.uncertainParts.length > 0) {
        setAnalyzeUncertainParts(analysis.uncertainParts.filter(Boolean));
      }
      if (analysis.suggestedTitle && !dailyTitle.trim()) {
        setDailyTitle(analysis.suggestedTitle);
      }
      if (analysis.extractedExplanation) {
        setDailyContent(analysis.extractedExplanation);
      }
      if (Array.isArray(analysis.suggestedTopics) && analysis.suggestedTopics.length > 0) {
        setDailyTopicTags((prev) =>
          Array.from(new Set([...prev, ...analysis.suggestedTopics])).slice(0, 10)
        );
      }
      showToast('Contenido extraído y listo para revisar antes de guardar.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudieron analizar las fotos con IA.',
        'error'
      );
    } finally {
      setAnalyzingPhotos(false);
    }
  };

  const addTagFromInput = () => {
    const clean = dailyTagInput.trim();
    if (!clean) return;
    setDailyTopicTags((prev) => Array.from(new Set([...prev, clean])).slice(0, 10));
    setDailyTagInput('');
  };

  const handleSaveDailyLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dailyContent.trim() && dailyAttachments.length === 0) {
      showToast('Escribe lo que has aprendido o adjunta al menos una foto o archivo.', 'error');
      return;
    }
    setSubmittingLog(true);
    try {
      const attachmentsPayload = dailyAttachments.map(({ url, name, mimeType }) => ({
        url,
        name,
        mimeType,
      }));
      const res = await apiFetch<{ dailyLog: DailyLogItem }>('/api/study/daily-log', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: dailySubjectId || null,
          title: dailyTitle.trim() || undefined,
          learnedDate: dailyLearnedDate,
          topicTags: dailyTopicTags,
          content: dailyContent.trim(),
          attachments: attachmentsPayload,
        }),
      });
      setDailyLogs((prev) => [res.dailyLog, ...prev]);
      setDailyTitle('');
      setDailyContent('');
      setDailyTopicTags([]);
      setDailyAttachments([]);
      setAnalyzeRetakeReason(null);
      setAnalyzeUncertainParts([]);
      showToast('Registro diario guardado en tus apuntes (+15 XP).', 'success');
      void refreshProfile();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el registro.', 'error');
    } finally {
      setSubmittingLog(false);
    }
  };

  const openEditLog = (log: DailyLogItem) => {
    setEditingLog(log);
    setEditTitle(log.title);
    setEditSubjectId(log.subjectId || '');
    setEditDate(log.learnedDate || new Date(log.createdAt).toISOString().slice(0, 10));
    setEditContent(log.content);
    setEditTagsText((log.topicTags || []).join(', '));
  };

  const handleSaveEditLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog) return;
    setSavingEdit(true);
    try {
      const tags = editTagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 10);
      const res = await apiFetch<{ dailyLog: DailyLogItem }>(
        `/api/study/daily-log/${editingLog.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title: editTitle.trim(),
            subjectId: editSubjectId || null,
            learnedDate: editDate,
            content: editContent,
            topicTags: tags,
          }),
        }
      );
      setDailyLogs((prev) =>
        prev.map((item) => (item.id === editingLog.id ? { ...item, ...res.dailyLog } : item))
      );
      setEditingLog(null);
      showToast('Registro actualizado.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar el registro.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteDailyLog = async (id: string) => {
    try {
      await apiFetch(`/api/study/daily-log/${id}`, { method: 'DELETE' });
      setDailyLogs((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteLogId(null);
      showToast('Registro diario eliminado.', 'success');
    } catch {
      showToast('No se pudo eliminar el registro.', 'error');
    }
  };

  const filteredHistory = useMemo(() => {
    if (historySubjectFilter === 'ALL') return history;
    if (historySubjectFilter === 'GENERAL') return history.filter((s) => !s.subjectId);
    return history.filter((s) => s.subjectId === historySubjectFilter);
  }, [history, historySubjectFilter]);

  const filteredDailyLogs = useMemo(() => {
    const q = logFilterTopic.trim().toLowerCase();
    return dailyLogs.filter((log) => {
      if (logFilterSubject !== 'ALL') {
        if (logFilterSubject === 'GENERAL' && log.subjectId) return false;
        if (logFilterSubject !== 'GENERAL' && log.subjectId !== logFilterSubject) return false;
      }
      const itemDate = log.learnedDate || new Date(log.createdAt).toISOString().slice(0, 10);
      if (logFilterDate && itemDate !== logFilterDate) return false;
      if (q) {
        const hay = `${log.title} ${log.content} ${(log.topicTags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dailyLogs, logFilterSubject, logFilterDate, logFilterTopic]);

  if (loading) {
    return <LoadingState rows={4} variant="workspace" label="Cargando centro de estudio..." />;
  }

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  return (
    <div className="space-y-8">
      {!embedded && (
        <header>
          <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
            <BookOpen className="w-4 h-4" />
            <span>Centro de Estudio y Smart Study</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
            Estudiar y Registrar Aprendizaje
          </h1>
        </header>
      )}

      {/* LIVE TIMER + SESSION CONTROLS */}
      <div className="space-y-6">
          <div className="ms-surface rounded-[var(--ms-radius-card)] p-6 md:p-8 space-y-6">
            {activeSession ? (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span
                      className={
                        activeSession.status === 'ACTIVE'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }
                    >
                      {activeSession.status === 'ACTIVE' ? 'Sesión en curso' : 'En pausa'}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    {activeSession.subject ? (
                      <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: activeSession.subject.color }}
                        />
                        {activeSession.subject.name}
                      </span>
                    ) : (
                      <span className="text-slate-500">Estudio general</span>
                    )}
                  </div>

                  <div className="font-mono text-4xl sm:text-6xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                    {formatClock(liveElapsedSeconds)}
                  </div>

                  {activeSession.description && (
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {activeSession.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {activeSession.status === 'ACTIVE' ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handlePause}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-3 min-h-[44px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
                    >
                      <Pause className="w-4 h-4" />
                      <span>Pausar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleResume}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 min-h-[44px] text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      <Play className="w-4 h-4" />
                      <span>Reanudar</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleFinish}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 min-h-[44px] text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 shadow-sm"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>Finalizar y Guardar</span>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleStart} className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Clock className="w-4 h-4 text-blue-600" />
                  <span>Iniciar nueva sesión de estudio</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-1 space-y-1.5">
                    <Select
                      label="Asignatura"
                      value={selectedSubjectId}
                      onChange={setSelectedSubjectId}
                      options={[
                        { value: '', label: 'Estudio general / Sin asignatura' },
                        ...subjects.map((s) => ({ value: s.id, label: s.name })),
                      ]}
                    />
                  </div>

                  <div className="md:col-span-2 space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Objetivo o tema de la sesión (opcional)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Ej. Repasar integrales definidas para el examen..."
                        className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 min-h-[44px] text-sm text-slate-900 dark:text-white"
                        maxLength={400}
                      />
                      <button
                        type="submit"
                        disabled={busyAction}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 min-h-[44px] text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 shrink-0 shadow-sm"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Empezar</span>
                      </button>
                    </div>
                  </div>
                </div>
              </form>
            )}
          </div>

          {/* PERSISTENT POMODORO, COUNTDOWN & STOPWATCH */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Pomodoro */}
            <div className="ms-surface rounded-[var(--ms-radius-card)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Pomodoro continuo
                </span>
                {timers.POMODORO && (
                  <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                    Ciclo {timers.POMODORO.cycleIndex}
                  </span>
                )}
              </div>
              {timers.POMODORO ? (
                <>
                  <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatDurationMs(computeTimerRemainingMs(timers.POMODORO, nowMs))}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {timers.POMODORO.label}
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    {timers.POMODORO.status === 'ACTIVE' ? (
                      <button
                        type="button"
                        onClick={() => pauseTimer('POMODORO')}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Pausar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => resumeTimer('POMODORO')}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        Reanudar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => resetTimer('POMODORO')}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Reiniciar
                    </button>
                    <button
                      type="button"
                      onClick={() => stopTimer('POMODORO')}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      Cerrar
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <label className="flex items-center gap-1">
                      <span>Enfoque</span>
                      <input
                        type="number"
                        min={5}
                        max={90}
                        value={pomodoroWorkMin}
                        onChange={(e) => setPomodoroWorkMin(Math.max(5, Math.min(90, Number(e.target.value) || 25)))}
                        className="w-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-center tabular-nums"
                      />
                      <span>m</span>
                    </label>
                    <label className="flex items-center gap-1">
                      <span>Descanso</span>
                      <input
                        type="number"
                        min={2}
                        max={30}
                        value={pomodoroBreakMin}
                        onChange={(e) => setPomodoroBreakMin(Math.max(2, Math.min(30, Number(e.target.value) || 5)))}
                        className="w-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-center tabular-nums"
                      />
                      <span>m</span>
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      startTimer('POMODORO', {
                        label: `Pomodoro (${pomodoroWorkMin}/${pomodoroBreakMin})`,
                        workDurationMs: pomodoroWorkMin * 60_000,
                        shortBreakMs: pomodoroBreakMin * 60_000,
                      })
                    }
                    className="w-full rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    Iniciar Pomodoro
                  </button>
                </div>
              )}
            </div>

            {/* Countdown */}
            <div className="ms-surface rounded-[var(--ms-radius-card)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Cuenta atrás
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Global</span>
              </div>
              {timers.COUNTDOWN ? (
                <>
                  <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatDurationMs(computeTimerRemainingMs(timers.COUNTDOWN, nowMs))}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {timers.COUNTDOWN.label}
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    {timers.COUNTDOWN.status === 'ACTIVE' ? (
                      <button
                        type="button"
                        onClick={() => pauseTimer('COUNTDOWN')}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Pausar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => resumeTimer('COUNTDOWN')}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Reanudar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => stopTimer('COUNTDOWN')}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      Detener
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    {[15, 25, 45, 60].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setCountdownMinutes(m)}
                        className={`rounded-lg px-2 py-1 text-xs font-medium tabular-nums border ${
                          countdownMinutes === m
                            ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      startTimer('COUNTDOWN', {
                        label: `Cuenta atrás (${countdownMinutes} min)`,
                        durationMs: countdownMinutes * 60_000,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    Iniciar {countdownMinutes} min
                  </button>
                </div>
              )}
            </div>

            {/* Stopwatch */}
            <div className="ms-surface rounded-[var(--ms-radius-card)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  Cronómetro libre
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Persistente</span>
              </div>
              {timers.STOPWATCH ? (
                <>
                  <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {formatDurationMs(computeTimerElapsedMs(timers.STOPWATCH, nowMs), {
                      includeHoursAlways: true,
                    })}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {timers.STOPWATCH.status === 'PAUSED' ? 'En pausa' : 'Midiendo tiempo'}
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    {timers.STOPWATCH.status === 'ACTIVE' ? (
                      <button
                        type="button"
                        onClick={() => pauseTimer('STOPWATCH')}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Pausar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => resumeTimer('STOPWATCH')}
                        className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Reanudar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => resetTimer('STOPWATCH')}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      A cero
                    </button>
                    <button
                      type="button"
                      onClick={() => stopTimer('STOPWATCH')}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      Cerrar
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Sigue contando mientras navegas o cambias de sección.
                  </p>
                  <button
                    type="button"
                    onClick={() => startTimer('STOPWATCH', { label: 'Cronómetro de estudio' })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    Iniciar cronómetro
                  </button>
                </div>
              )}
            </div>
          </div>

          {stats && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 ms-surface rounded-[var(--ms-radius-card)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Evolución semanal
                  </h2>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    Total semana: {formatDurationHuman(stats.weekSeconds)}
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-2 h-40 pt-4 items-end">
                  {stats.weeklyEvolution.map((day) => {
                    const maxSec = Math.max(...stats.weeklyEvolution.map((d) => d.seconds), 3600);
                    const pct = Math.min(100, Math.max(6, Math.round((day.seconds / maxSec) * 100)));
                    return (
                      <div key={day.dateKey} className="flex flex-col items-center gap-2 h-full justify-end">
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                          {day.minutes > 0 ? `${day.minutes}m` : ''}
                        </span>
                        <div className="w-full max-w-[36px] flex-1 flex items-end bg-slate-200/70 dark:bg-slate-800/60 rounded-lg overflow-hidden">
                          <div
                            className="w-full rounded-t-lg bg-blue-600 transition-all duration-300"
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="lg:col-span-5 ms-surface rounded-[var(--ms-radius-card)] p-6">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
                  Tiempo por asignatura
                </h2>

                {stats.bySubject.length === 0 ? (
                  <EmptyState
                    icon={<BookOpen className="w-5 h-5" />}
                    title="Sin datos por asignatura"
                    description="Cuando finalices tu primera sesión verás el reparto real de horas por materia."
                  />
                ) : (
                  <div className="space-y-4">
                    {stats.bySubject.map((item) => {
                      const share =
                        stats.totalSeconds > 0
                          ? Math.round((item.totalSeconds / stats.totalSeconds) * 100)
                          : 0;
                      return (
                        <div key={item.subjectId || 'general'} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {item.subjectName}
                              </span>
                            </div>
                            <span className="font-mono text-xs tabular-nums text-slate-500 shrink-0">
                              {formatDurationHuman(item.totalSeconds)} ({share}%)
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ width: `${share}%`, backgroundColor: item.color }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* Session History */}
          <section className="ms-surface rounded-[var(--ms-radius-card)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Historial de sesiones
              </h2>

              <Select
                value={historySubjectFilter}
                onChange={setHistorySubjectFilter}
                options={[
                  { value: 'ALL', label: 'Todas las asignaturas' },
                  { value: 'GENERAL', label: 'Estudio general' },
                  ...subjects.map((s) => ({ value: s.id, label: s.name })),
                ]}
                className="min-w-[200px]"
              />
            </div>

            {filteredHistory.length === 0 ? (
              <EmptyState
                icon={<Clock className="w-5 h-5" />}
                title="Aún no hay sesiones completadas"
                description="Inicia el cronómetro arriba y guarda tu primera sesión de estudio."
              />
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {filteredHistory.map((sess) => (
                  <div key={sess.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: sess.subject?.color || '#64748B' }}
                        />
                        <span className="text-sm font-medium text-slate-900 dark:text-white">
                          {sess.subject?.name || 'Estudio general'}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-slate-400">
                          {new Date(sess.startedAt).toLocaleDateString('es-ES', {
                            day: '2-digit',
                            month: 'short',
                          })}{' '}
                          ·{' '}
                          {new Date(sess.startedAt).toLocaleTimeString('es-ES', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {sess.endedAt
                            ? ` – ${new Date(sess.endedAt).toLocaleTimeString('es-ES', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}`
                            : ''}
                        </span>
                      </div>
                      {sess.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {sess.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono text-sm font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                        {formatClock(sess.durationSeconds)}
                      </span>
                      {confirmDeleteSessionId === sess.id ? (
                        <div className="flex items-center gap-1 text-xs">
                          <button
                            type="button"
                            onClick={() => void handleDeleteSession(sess.id)}
                            className="rounded-lg bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-700"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSessionId(null)}
                            className="rounded-lg px-2 py-1 text-slate-500 hover:text-slate-800 dark:hover:text-white"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSessionId(sess.id)}
                          title="Eliminar sesión"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

      {/* SMART STUDY DAILY LEARNING LOG (Unified directly below Timer) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-5">
            <div className="ms-surface rounded-[var(--ms-radius-card)] p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400 mb-1">
                    <Sparkles className="w-4 h-4" />
                    <span>Diario de Aprendizaje Inteligente</span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    ¿Qué has hecho hoy en clase?
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Guarda explicaciones, fotos de la pizarra o fichas. MyStudent los integra en tus apuntes y los utiliza automáticamente en el Tutor, Resúmenes y Tests.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDictionaryOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Globe2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Diccionario</span>
                </button>
              </div>

              <form onSubmit={handleSaveDailyLog} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Select
                      label="Asignatura"
                      value={dailySubjectId}
                      onChange={setDailySubjectId}
                      options={[
                        { value: '', label: 'Clase general / Sin asignatura' },
                        ...subjects.map((s) => ({ value: s.id, label: s.name })),
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Fecha de la clase
                    </label>
                    <input
                      type="date"
                      value={dailyLearnedDate}
                      onChange={(e) => setDailyLearnedDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 min-h-[44px] text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Título del tema (editable o sugerido por IA)
                  </label>
                  <input
                    type="text"
                    value={dailyTitle}
                    onChange={(e) => setDailyTitle(e.target.value)}
                    placeholder="Ej. Ecuaciones de segundo grado y discriminante"
                    maxLength={140}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 min-h-[44px] text-sm text-slate-900 dark:text-white"
                  />
                </div>

                {/* Attachments & Camera */}
                <div className="space-y-2.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                    Fotos de pizarra, apuntes o documentos (varios archivos)
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingFiles}
                      onClick={() => setCameraOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 min-h-[44px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>Fotografiar pizarra</span>
                    </button>

                    <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 min-h-[44px] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
                      {uploadingFiles ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>{uploadingFiles ? 'Subiendo...' : 'Subir archivos'}</span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.txt,.md,image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          const list = Array.from(e.target.files || []);
                          e.target.value = '';
                          void addDailyFiles(list);
                        }}
                        className="hidden"
                      />
                    </label>

                    {(dailyAttachments.some((a) => a.file) || dailyContent.trim()) && (
                      <button
                        type="button"
                        disabled={analyzingPhotos || uploadingFiles}
                        onClick={() => void handleAnalyzeWithAI()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 px-3.5 py-2 min-h-[44px] text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                      >
                        {analyzingPhotos ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>{analyzingPhotos ? 'Analizando...' : 'Extraer y organizar con IA'}</span>
                      </button>
                    )}
                  </div>

                  {analyzeRetakeReason && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>{analyzeRetakeReason}</span>
                    </div>
                  )}

                  {analyzeUncertainParts.length > 0 && (
                    <div className="rounded-xl border border-amber-300/80 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/25 p-3 space-y-1.5 text-xs text-amber-900 dark:text-amber-200">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Partes poco legibles o dudosas detectadas (revísalas antes de guardar):</span>
                      </div>
                      <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                        {analyzeUncertainParts.map((part, idx) => (
                          <li key={idx}>{part}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {dailyAttachments.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                      {dailyAttachments.map((att) => {
                        const isImage =
                          att.mimeType?.startsWith('image/') ||
                          /\.(png|jpe?g|webp)$/i.test(att.name);
                        return (
                          <div
                            key={att.localId}
                            className="relative rounded-xl border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 overflow-hidden"
                          >
                            {isImage ? (
                              <img
                                src={att.url}
                                alt={att.name}
                                className="w-full h-24 object-cover"
                              />
                            ) : (
                              <div className="h-24 flex flex-col items-center justify-center gap-1 p-2 text-center">
                                <FileText className="w-5 h-5 text-blue-600" />
                                <span className="text-[11px] text-slate-700 dark:text-slate-300 truncate w-full">
                                  {att.name}
                                </span>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setDailyAttachments((prev) =>
                                  prev.filter((item) => item.localId !== att.localId)
                                )
                              }
                              aria-label="Quitar archivo"
                              className="absolute top-1.5 right-1.5 rounded-full bg-slate-950/75 text-white p-1 hover:bg-red-600"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Explicación editable de lo aprendido
                  </label>
                  <textarea
                    rows={5}
                    value={dailyContent}
                    onChange={(e) => setDailyContent(e.target.value)}
                    placeholder="Ej. Hoy en matemáticas vimos ecuaciones de segundo grado, discriminante Δ = b² - 4ac y 3 ejemplos resueltos..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                {/* Editable Topic Tags */}
                <div className="space-y-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                    Temas / etiquetas clave (opcional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={dailyTagInput}
                      onChange={(e) => setDailyTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addTagFromInput();
                        }
                      }}
                      placeholder="Añade un concepto (ej. Discriminante)"
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={addTagFromInput}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Añadir</span>
                    </button>
                  </div>
                  {dailyTopicTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {dailyTopicTags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setDailyTopicTags((prev) => prev.filter((t) => t !== tag))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 hover:border-red-300"
                          title="Quitar tema"
                        >
                          <span>{tag}</span>
                          <X className="w-3 h-3 text-slate-400" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submittingLog || uploadingFiles}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl liquid-btn-primary px-4 py-3 min-h-[44px] text-sm font-semibold text-white disabled:opacity-50"
                >
                  {submittingLog ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {submittingLog
                      ? 'Guardando...'
                      : 'Guardar en mis apuntes y diario (+15 XP)'}
                  </span>
                </button>
              </form>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div className="ms-surface rounded-[var(--ms-radius-card)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Filter className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Historial de clase ({filteredDailyLogs.length})</span>
                </h2>
                {(logFilterSubject !== 'ALL' || logFilterDate || logFilterTopic) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogFilterSubject('ALL');
                      setLogFilterDate('');
                      setLogFilterTopic('');
                    }}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <Select
                  value={logFilterSubject}
                  onChange={setLogFilterSubject}
                  options={[
                    { value: 'ALL', label: 'Todas las asignaturas' },
                    { value: 'GENERAL', label: 'Clase general' },
                    ...subjects.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />

                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={logFilterDate}
                    onChange={(e) => setLogFilterDate(e.target.value)}
                    aria-label="Filtrar por fecha"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-2.5 py-2"
                  />
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={logFilterTopic}
                    onChange={(e) => setLogFilterTopic(e.target.value)}
                    placeholder="Buscar tema o palabra..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-2.5 py-2"
                  />
                </div>
              </div>
            </div>

            {filteredDailyLogs.length === 0 ? (
              <EmptyState
                icon={<FileText className="w-5 h-5" />}
                title="No hay registros para mostrar"
                description="Registra lo que has trabajado hoy en clase o ajusta los filtros de búsqueda."
              />
            ) : (
              <div className="space-y-3">
                {filteredDailyLogs.map((log) => {
                  const subj = log.subjectId ? subjectMap.get(log.subjectId) : null;
                  const attachments =
                    log.attachmentsJson && log.attachmentsJson.length > 0
                      ? log.attachmentsJson
                      : log.attachmentUrl
                      ? [{ url: log.attachmentUrl, name: log.attachmentName || 'Archivo adjunto' }]
                      : [];
                  const displayDate = log.learnedDate
                    ? new Date(`${log.learnedDate}T12:00:00`).toLocaleDateString('es-ES', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })
                    : new Date(log.createdAt).toLocaleDateString('es-ES', {
                        day: 'numeric',
                        month: 'short',
                      });

                  return (
                    <article key={log.id} className="ms-surface rounded-[var(--ms-radius-card)] p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            {subj && (
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: subj.color }}
                              />
                            )}
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {subj?.name || 'Clase general'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{displayDate}</span>
                          </div>
                          <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                            {log.title}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditLog(log)}
                            aria-label="Editar registro"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteLogId === log.id ? (
                            <div className="flex items-center gap-1 text-[11px]">
                              <button
                                type="button"
                                onClick={() => void handleDeleteDailyLog(log.id)}
                                className="rounded bg-red-600 px-2 py-1 font-semibold text-white"
                              >
                                Borrar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLogId(null)}
                                className="px-1.5 py-1 text-slate-500"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteLogId(log.id)}
                              aria-label="Eliminar registro"
                              className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {log.topicTags && log.topicTags.length > 0 && (
                        <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                          Temas: {log.topicTags.join(' · ')}
                        </p>
                      )}

                      {log.content && (
                        <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {log.content}
                        </p>
                      )}

                      {attachments.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {attachments.map((att, idx) => {
                            const isImg =
                              att.mimeType?.startsWith('image/') ||
                              att.url.startsWith('data:image/') ||
                              /\.(png|jpe?g|webp)$/i.test(att.name);
                            return isImg ? (
                              <a
                                key={idx}
                                href={att.url}
                                target="_blank"
                                rel="noreferrer"
                                className="block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 max-h-40 bg-slate-950/5"
                              >
                                <img
                                  src={att.url}
                                  alt={att.name}
                                  className="w-full h-full object-cover"
                                />
                              </a>
                            ) : (
                              <a
                                key={idx}
                                href={att.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline truncate"
                              >
                                <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{att.name}</span>
                              </a>
                            );
                          })}
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent('mystudent:navigate', {
                                detail: {
                                  route: 'ai',
                                  aiTool: 'whiteboard',
                                  subjectId: log.subjectId || null,
                                  aiNoteId: log.id,
                                  aiPrompt: `${log.title}\n\n${log.content || ''}`.slice(0, 3000),
                                },
                              })
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg liquid-btn-primary px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          <Presentation className="w-3.5 h-3.5" />
                          <span>Explicar en Pizarra IA</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent('mystudent:navigate', {
                                detail: {
                                  route: 'ai',
                                  aiTool: 'summarize',
                                  subjectId: log.subjectId || null,
                                  aiNoteId: log.id,
                                  aiPrompt: `Haz un resumen estructurado con los puntos clave de esta clase sobre "${log.title}":\n\n${(
                                    log.content || ''
                                  ).slice(0, 2200)}`,
                                },
                              })
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Resumir con IA</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent('mystudent:navigate', {
                                detail: {
                                  route: 'ai',
                                  aiTool: 'flashcards',
                                  subjectId: log.subjectId || null,
                                  aiNoteId: log.id,
                                  aiPrompt: `Crea 8 flashcards de repaso sobre "${log.title}":\n\n${(
                                    log.content || ''
                                  ).slice(0, 2200)}`,
                                },
                              })
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Flashcards IA</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent('mystudent:navigate', {
                                detail: {
                                  route: 'ai',
                                  aiTool: 'chat',
                                  subjectId: log.subjectId || null,
                                  aiNoteId: log.id,
                                  aiPrompt: `Ayúdame a repasar lo que vimos en clase sobre "${log.title}":\n\n${(
                                    log.content || ''
                                  ).slice(0, 2200)}`,
                                },
                              })
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Repasar con Tutor IA</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>

      {/* Camera Modal */}
      <HomeworkCameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => addDailyFiles([file])}
      />

      {/* Edit Daily Log Modal */}
      <Modal
        open={Boolean(editingLog)}
        onClose={() => setEditingLog(null)}
        title="Editar registro diario"
      >
        <form onSubmit={handleSaveEditLog} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Título</label>
            <input
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Select
                label="Asignatura"
                value={editSubjectId}
                onChange={setEditSubjectId}
                options={[
                  { value: '', label: 'Clase general' },
                  ...subjects.map((s) => ({ value: s.id, label: s.name })),
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fecha</label>
              <input
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              Temas (separados por comas)
            </label>
            <input
              type="text"
              value={editTagsText}
              onChange={(e) => setEditTagsText(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Explicación</label>
            <textarea
              rows={5}
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingLog(null)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="rounded-xl liquid-btn-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {savingEdit ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={dictionaryOpen}
        onClose={() => setDictionaryOpen(false)}
        title="Diccionario rápido"
        maxWidthClass="max-w-4xl"
      >
        <DictionaryView
          compact
          onInsertWord={(formatted) => {
            setDailyContent((prev) => (prev.trim() ? `${prev.trimEnd()}\n${formatted}` : formatted));
            setDictionaryOpen(false);
          }}
        />
      </Modal>
    </div>
  );
}
