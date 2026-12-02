import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  FileUp,
  Flag,
  FolderOpen,
  ListChecks,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings2,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react';
import { apiFetch, getAuthHeaders } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import type {
  Note,
} from '../../types/mystudent.ts';
import type {
  RoomChallengeQuestion,
  RoomPublicMember,
  StudyRoomChallengeItem,
  StudyRoomMaterialItem,
  StudyRoomTaskItem,
  StudyRoomTimerState,
} from '../../types/studyRooms.ts';

interface StudyRoomToolsDrawerProps {
  roomId: string;
  currentUserId: string;
  isHostOrMod: boolean;
  allowChallenges: boolean;
  allowParticipantMaterials: boolean;
  allowParticipantTasks: boolean;
  members: RoomPublicMember[];
  materials: StudyRoomMaterialItem[];
  challenges: StudyRoomChallengeItem[];
  tasks: StudyRoomTaskItem[];
  timer: StudyRoomTimerState | null;
  activeSubTab: 'materials' | 'challenges' | 'tasks';
  onSwitchSubTab: (tab: 'materials' | 'challenges' | 'tasks') => void;
  onRefreshRoom: () => Promise<void>;
  onAskAiAboutMaterial: (materialTitle: string) => void;
  onReportTarget: (targetType: 'STUDY_ROOM_MATERIAL', targetId: string, label: string) => void;
}

export function StudyRoomToolsDrawer({
  roomId,
  currentUserId,
  isHostOrMod,
  allowChallenges,
  allowParticipantMaterials,
  allowParticipantTasks,
  members,
  materials,
  challenges,
  tasks,
  timer,
  activeSubTab,
  onSwitchSubTab,
  onRefreshRoom,
  onAskAiAboutMaterial,
  onReportTarget,
}: StudyRoomToolsDrawerProps) {
  const { showToast } = useToast();

  // Materials state
  const [uploadingMat, setUploadingMat] = useState(false);
  const [allowDownload, setAllowDownload] = useState(true);
  const [shareNoteOpen, setShareNoteOpen] = useState(false);
  const [myNotes, setMyNotes] = useState<Note[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [previewMaterial, setPreviewMaterial] = useState<StudyRoomMaterialItem | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [downloadingMatId, setDownloadingMatId] = useState<string | null>(null);

  // Challenges state
  const [createChallengeOpen, setCreateChallengeOpen] = useState(false);
  const [chalTitle, setChalTitle] = useState('');
  const [chalTopic, setChalTopic] = useState('');
  const [chalMode, setChalMode] = useState<'COLLABORATIVE' | 'INDIVIDUAL' | 'TEAM'>('COLLABORATIVE');
  const [chalQuestionPrompt, setChalQuestionPrompt] = useState('');
  const [chalQuestionType, setChalQuestionType] = useState<'MULTIPLE_CHOICE' | 'SHORT_ANSWER'>(
    'MULTIPLE_CHOICE'
  );
  const [chalOptionsText, setChalOptionsText] = useState('Opción A\nOpción B\nOpción C\nOpción D');
  const [chalExpected, setChalExpected] = useState('Opción A');
  const [draftAnswers, setDraftAnswers] = useState<Record<string, Record<string, string>>>({});
  const [draftTeams, setDraftTeams] = useState<Record<string, string>>({});
  const [submittingChalId, setSubmittingChalId] = useState<string | null>(null);

  // Tasks & Pomodoro state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);
  const [timerConfigOpen, setTimerConfigOpen] = useState(false);
  const [focusMinsInput, setFocusMinsInput] = useState(timer?.focusMinutes || 25);
  const [breakMinsInput, setBreakMinsInput] = useState(timer?.breakMinutes || 5);
  const [tickNow, setTickNow] = useState(() => Date.now());
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [claimingStudy, setClaimingStudy] = useState(false);

  useEffect(() => {
    if (timer?.serverTime) {
      setClockOffsetMs(new Date(timer.serverTime).getTime() - Date.now());
    }
    if (timer?.focusMinutes) setFocusMinsInput(timer.focusMinutes);
    if (timer?.breakMinutes) setBreakMinsInput(timer.breakMinutes);
  }, [timer?.serverTime, timer?.focusMinutes, timer?.breakMinutes]);

  useEffect(() => {
    if (!timer || timer.status !== 'RUNNING') return;
    const id = setInterval(() => setTickNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer]);

  useEffect(() => {
    if (!previewMaterial || !previewMaterial.mimeType.startsWith('image/') || !previewMaterial.fileUrl) {
      setPreviewImageUrl(null);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    void (async () => {
      try {
        const headers = await getAuthHeaders(false);
        const res = await fetch(previewMaterial.fileUrl!, { headers });
        if (!res.ok || !active) return;
        const blob = await res.blob();
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewImageUrl(objectUrl);
      } catch {
        // ignore preview failure
      }
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewMaterial]);

  const liveTimerDisplay = useMemo(() => {
    if (!timer) {
      return {
        phase: 'FOCUS' as const,
        status: 'IDLE' as const,
        remainingSeconds: 1500,
        elapsedSeconds: 0,
        durationSeconds: 1500,
        alreadyLogged: false,
      };
    }
    let elapsed = Number(timer.accumulatedSeconds || 0);
    if (timer.status === 'RUNNING' && timer.lastResumedAt) {
      const serverNow = tickNow + clockOffsetMs;
      const delta = Math.max(0, Math.floor((serverNow - new Date(timer.lastResumedAt).getTime()) / 1000));
      elapsed += delta;
    }
    const dur = Math.max(60, Number(timer.durationSeconds || 1500));
    const capped = Math.min(elapsed, dur);
    const remaining = Math.max(0, dur - capped);
    const alreadyLogged = Boolean(timer.completedSummaryJson?.loggedUserIds?.includes(currentUserId));
    return {
      phase: timer.phase,
      status: timer.status,
      remainingSeconds: remaining,
      elapsedSeconds: capped,
      durationSeconds: dur,
      alreadyLogged,
    };
  }, [timer, tickNow, clockOffsetMs, currentUserId]);

  const formatMmSs = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Materials handlers
  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingMat(true);
    try {
      for (const file of Array.from(files)) {
        if (file.size > 5 * 1024 * 1024) {
          showToast(`"${file.name}" supera el límite de 5 MB.`, 'error');
          continue;
        }
        const dataBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
          reader.readAsDataURL(file);
        });
        await apiFetch(`/api/study-rooms/${roomId}/materials`, {
          method: 'POST',
          body: JSON.stringify({
            sourceType: 'UPLOAD',
            fileName: file.name,
            title: file.name,
            mimeType: file.type || 'application/octet-stream',
            dataBase64,
            allowDownload,
          }),
        });
      }
      showToast('Material compartido en la sala.', 'success');
      await onRefreshRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo subir el archivo.', 'error');
    } finally {
      setUploadingMat(false);
    }
  };

  const openShareNoteModal = async () => {
    setShareNoteOpen(true);
    setLoadingNotes(true);
    try {
      const res = await apiFetch<{ notes: Note[] }>('/api/academic/notes');
      setMyNotes(res.notes || []);
    } catch {
      showToast('No se pudieron cargar tus apuntes personales.', 'error');
    } finally {
      setLoadingNotes(false);
    }
  };

  const shareNoteSnapshot = async (noteId: string) => {
    try {
      await apiFetch(`/api/study-rooms/${roomId}/materials`, {
        method: 'POST',
        body: JSON.stringify({ sourceType: 'NOTE_SHARE', noteId, allowDownload }),
      });
      setShareNoteOpen(false);
      showToast('Copia de apunte compartida en la sala.', 'success');
      await onRefreshRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo compartir el apunte.', 'error');
    }
  };

  const deleteMaterial = async (matId: string) => {
    try {
      await apiFetch(`/api/study-rooms/${roomId}/materials/${matId}`, { method: 'DELETE' });
      showToast('Material eliminado de la sala.', 'success');
      await onRefreshRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar.', 'error');
    }
  };

  const downloadMaterial = async (mat: StudyRoomMaterialItem) => {
    if (!mat.fileUrl) return;
    setDownloadingMatId(mat.id);
    try {
      const headers = await getAuthHeaders(false);
      const res = await fetch(mat.fileUrl, { headers });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'No se pudo descargar el material.');
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = mat.fileName || 'material';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al descargar.', 'error');
    } finally {
      setDownloadingMatId(null);
    }
  };

  // Challenge handlers
  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    const qPrompt = chalQuestionPrompt.trim();
    if (!chalTitle.trim() || !qPrompt) return;
    const options =
      chalQuestionType === 'MULTIPLE_CHOICE'
        ? chalOptionsText
            .split('\n')
            .map((o) => o.trim())
            .filter(Boolean)
            .slice(0, 5)
        : [];
    const question: RoomChallengeQuestion = {
      index: 0,
      type: chalQuestionType,
      prompt: qPrompt,
      options,
      expectedAnswer: chalExpected.trim(),
      concept: chalTopic.trim() || 'Práctica en sala',
    };
    try {
      await apiFetch(`/api/study-rooms/${roomId}/challenges`, {
        method: 'POST',
        body: JSON.stringify({
          title: chalTitle.trim(),
          subjectTopic: chalTopic.trim(),
          mode: chalMode,
          questionsJson: [question],
        }),
      });
      setCreateChallengeOpen(false);
      setChalTitle('');
      setChalQuestionPrompt('');
      showToast('Reto lanzado al grupo.', 'success');
      await onRefreshRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el reto.', 'error');
    }
  };

  const handleSubmitChallenge = async (chal: StudyRoomChallengeItem) => {
    setSubmittingChalId(chal.id);
    try {
      const answers = draftAnswers[chal.id] || {};
      const res = await apiFetch<{ xpEarned: number }>(
        `/api/study-rooms/${roomId}/challenges/${chal.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({
            answers,
            teamName: chal.mode === 'TEAM' ? draftTeams[chal.id] || 'Equipo A' : undefined,
          }),
        }
      );
      showToast(`Reto corregido (+${res.xpEarned} XP).`, 'success');
      await onRefreshRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo enviar tu respuesta.', 'error');
    } finally {
      setSubmittingChalId(null);
    }
  };

  // Tasks & Timer handlers
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setCreatingTask(true);
    try {
      await apiFetch(`/api/study-rooms/${roomId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          priority: taskPriority,
          assignedTo: taskAssignee || null,
        }),
      });
      setTaskTitle('');
      setTaskDesc('');
      setTaskAssignee('');
      showToast('Objetivo añadido a la sala.', 'success');
      await onRefreshRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la tarea.', 'error');
    } finally {
      setCreatingTask(false);
    }
  };

  const toggleTaskStatus = async (task: StudyRoomTaskItem) => {
    const nextStatus = task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    try {
      await apiFetch(`/api/study-rooms/${roomId}/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await onRefreshRoom();
    } catch {
      showToast('No se pudo actualizar la tarea.', 'error');
    }
  };

  const exportTaskPersonal = async (taskId: string, addToCalendar: boolean) => {
    try {
      await apiFetch(`/api/study-rooms/${roomId}/tasks/${taskId}/export-personal`, {
        method: 'POST',
        body: JSON.stringify({ addToCalendar }),
      });
      showToast(
        addToCalendar
          ? 'Añadida a tus tareas y a tu calendario personal.'
          : 'Copiada a tu lista de tareas personales.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo copiar.', 'error');
    }
  };

  const deleteRoomTask = async (taskId: string) => {
    try {
      await apiFetch(`/api/study-rooms/${roomId}/tasks/${taskId}`, { method: 'DELETE' });
      await onRefreshRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar.', 'error');
    }
  };

  const triggerTimerAction = async (
    action: 'start' | 'pause' | 'resume' | 'reset' | 'switch_phase' | 'configure',
    extra?: Record<string, unknown>
  ) => {
    try {
      await apiFetch(`/api/study-rooms/${roomId}/timer/action`, {
        method: 'POST',
        body: JSON.stringify({ action, ...extra }),
      });
      await onRefreshRoom();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al controlar el temporizador.', 'error');
    }
  };

  const claimPersonalStudySession = async () => {
    setClaimingStudy(true);
    try {
      const res = await apiFetch<{ minutesLogged: number; xpEarned: number }>(
        `/api/study-rooms/${roomId}/timer/claim-personal`,
        { method: 'POST' }
      );
      showToast(
        `Registrados ${res.minutesLogged} min en tu estudio personal (+${res.xpEarned} XP).`,
        'success'
      );
      await onRefreshRoom();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo registrar en tu estudio personal.',
        'error'
      );
    } finally {
      setClaimingStudy(false);
    }
  };

  return (
    <div className="rounded-3xl glass-panel border border-slate-200/80 dark:border-slate-700/80 overflow-hidden flex flex-col">
      {/* Tool Switcher */}
      <div className="p-2 border-b border-slate-200/70 dark:border-white/10 bg-white/75 dark:bg-slate-950/60 grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => onSwitchSubTab('materials')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 min-h-[40px] text-xs font-semibold transition-colors ${
            activeSubTab === 'materials'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span className="truncate">Materiales ({materials.length})</span>
        </button>

        <button
          type="button"
          onClick={() => onSwitchSubTab('challenges')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 min-h-[40px] text-xs font-semibold transition-colors ${
            activeSubTab === 'challenges'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Trophy className="w-3.5 h-3.5" />
          <span className="truncate">Retos ({challenges.length})</span>
        </button>

        <button
          type="button"
          onClick={() => onSwitchSubTab('tasks')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 min-h-[40px] text-xs font-semibold transition-colors ${
            activeSubTab === 'tasks'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <ListChecks className="w-3.5 h-3.5" />
          <span className="truncate">Tareas y Pomodoro</span>
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* TAB: MATERIALS */}
        {activeSubTab === 'materials' && (
          <div className="space-y-4">
            {(allowParticipantMaterials || isHostOrMod) && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/60 dark:border-white/10">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 liquid-btn-primary rounded-xl px-3.5 py-2 min-h-[42px] text-xs font-semibold cursor-pointer">
                    {uploadingMat ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileUp className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingMat ? 'Subiendo…' : 'Subir archivo (máx 5 MB)'}</span>
                    <input
                      type="file"
                      accept=".pdf,.docx,.txt,.md,.csv,image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={uploadingMat}
                      onChange={(e) => {
                        void handleFileUpload(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => void openShareNoteModal()}
                    className="inline-flex items-center gap-1.5 rounded-xl glass-control px-3.5 py-2 min-h-[42px] text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Compartir apunte personal</span>
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDownload}
                    onChange={(e) => setAllowDownload(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Permitir descarga al grupo</span>
                </label>
              </div>
            )}

            {materials.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                No hay materiales compartidos aún. Sube apuntes, PDFs o imágenes para estudiar juntos o analizarlos con MyStudent AI.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {materials.map((mat) => (
                  <div
                    key={mat.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white/75 dark:bg-slate-900/75 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {mat.title || mat.fileName}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {mat.uploaderName} · {Math.max(1, Math.round(mat.sizeBytes / 1024))} KB
                          {mat.sourceType === 'NOTE_SHARE' ? ' · Apunte' : ''}
                        </p>
                      </div>
                      <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setPreviewMaterial(mat)}
                        className="rounded-lg glass-control px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                      >
                        Ver contenido
                      </button>

                      <button
                        type="button"
                        onClick={() => onAskAiAboutMaterial(mat.title || mat.fileName)}
                        className="inline-flex items-center gap-1 rounded-lg glass-control px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Usar con IA</span>
                      </button>

                      {mat.fileUrl && (mat.allowDownload || mat.uploadedBy === currentUserId || isHostOrMod) && (
                        <button
                          type="button"
                          disabled={downloadingMatId === mat.id}
                          onClick={() => void downloadMaterial(mat)}
                          className="inline-flex items-center gap-1 rounded-lg glass-control px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50"
                        >
                          <Download className="w-3 h-3" />
                          <span>{downloadingMatId === mat.id ? 'Descargando…' : 'Descargar'}</span>
                        </button>
                      )}

                      {(mat.uploadedBy === currentUserId || isHostOrMod) && (
                        <button
                          type="button"
                          onClick={() => void deleteMaterial(mat.id)}
                          aria-label="Eliminar material"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {mat.uploadedBy !== currentUserId && (
                        <button
                          type="button"
                          onClick={() => onReportTarget('STUDY_ROOM_MATERIAL', mat.id, mat.title)}
                          aria-label="Reportar material"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: CHALLENGES */}
        {activeSubTab === 'challenges' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/60 dark:border-white/10">
              <p className="text-xs text-slate-500">
                Resuelve ejercicios colaborativos, individuales (nota privada) o por equipos.
              </p>
              {(allowChallenges || isHostOrMod) && (
                <button
                  type="button"
                  onClick={() => setCreateChallengeOpen(true)}
                  className="inline-flex items-center gap-1.5 liquid-btn-primary rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nuevo reto manual</span>
                </button>
              )}
            </div>

            {challenges.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                No hay retos activos todavía. Crea uno manual o pídele a MyStudent AI grupal que genere un ejercicio.
              </p>
            ) : (
              <div className="space-y-4">
                {challenges.map((chal) => {
                  const ans = draftAnswers[chal.id] || {};
                  return (
                    <div
                      key={chal.id}
                      className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/80 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span className="font-semibold text-blue-700 dark:text-blue-300">
                              {chal.mode === 'INDIVIDUAL'
                                ? 'Modo individual (feedback privado)'
                                : chal.mode === 'TEAM'
                                ? 'Por equipos'
                                : 'Colaborativo'}
                            </span>
                            <span>·</span>
                            <span>{chal.subjectTopic || 'General'}</span>
                            <span>·</span>
                            <span className="tabular-nums">
                              {chal.participantsCompletedCount} entregas
                            </span>
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                            {chal.title}
                          </h3>
                        </div>
                        {chal.myAttempt && (
                          <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            <Award className="w-4 h-4" />
                            {chal.myAttempt.scorePercent}%
                          </span>
                        )}
                      </div>

                      {chal.teamScores && chal.teamScores.length > 0 && (
                        <div className="flex flex-wrap gap-3 text-xs bg-slate-50 dark:bg-slate-950/60 rounded-xl px-3 py-2">
                          {chal.teamScores.map((ts) => (
                            <span key={ts.teamName} className="font-mono tabular-nums">
                              <strong>{ts.teamName}:</strong> {ts.averagePercent}% ({ts.submissions})
                            </span>
                          ))}
                        </div>
                      )}

                      {!chal.myAttempt && chal.mode === 'TEAM' && (
                        <div className="flex items-center gap-2 text-xs">
                          <label className="text-slate-500">Tu equipo:</label>
                          <select
                            value={draftTeams[chal.id] || 'Equipo A'}
                            onChange={(e) =>
                              setDraftTeams((p) => ({ ...p, [chal.id]: e.target.value }))
                            }
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                          >
                            <option value="Equipo A">Equipo A</option>
                            <option value="Equipo B">Equipo B</option>
                            <option value="Equipo C">Equipo C</option>
                          </select>
                        </div>
                      )}

                      <div className="space-y-3">
                        {chal.questionsJson.map((q) => {
                          const myVal = chal.myAttempt
                            ? chal.myAttempt.answersJson[String(q.index)] || ''
                            : ans[String(q.index)] || '';
                          const fb = chal.myAttempt?.aiFeedbackJson?.[String(q.index)];

                          return (
                            <div
                              key={q.index}
                              className="rounded-xl border border-slate-200/70 dark:border-slate-800 p-3 space-y-2 text-xs"
                            >
                              <p className="font-medium text-slate-900 dark:text-white">
                                {q.index + 1}. {q.prompt}
                              </p>

                              {q.type === 'MULTIPLE_CHOICE' && q.options.length > 0 ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  {q.options.map((opt) => (
                                    <button
                                      key={opt}
                                      type="button"
                                      disabled={Boolean(chal.myAttempt)}
                                      onClick={() =>
                                        setDraftAnswers((prev) => ({
                                          ...prev,
                                          [chal.id]: {
                                            ...(prev[chal.id] || {}),
                                            [String(q.index)]: opt,
                                          },
                                        }))
                                      }
                                      className={`text-left rounded-xl border px-3 py-2 min-h-[40px] transition-colors ${
                                        myVal === opt
                                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 font-medium'
                                          : 'border-slate-200 dark:border-slate-700 hover:border-blue-300'
                                      }`}
                                    >
                                      {opt}
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <input
                                  type="text"
                                  disabled={Boolean(chal.myAttempt)}
                                  value={myVal}
                                  onChange={(e) =>
                                    setDraftAnswers((prev) => ({
                                      ...prev,
                                      [chal.id]: {
                                        ...(prev[chal.id] || {}),
                                        [String(q.index)]: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder="Escribe tu respuesta..."
                                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                                />
                              )}

                              {fb && (
                                <div
                                  className={`rounded-xl px-3 py-2 text-[11px] ${
                                    fb.isCorrect
                                      ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                                      : 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                                  }`}
                                >
                                  <p className="font-semibold">
                                    {fb.isCorrect ? 'Correcto' : 'Mejorable'} · {fb.score}%
                                  </p>
                                  <p>{fb.feedback}</p>
                                  {!fb.isCorrect && fb.correctAnswer && (
                                    <p className="mt-0.5 font-medium">
                                      Respuesta esperada: {fb.correctAnswer}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {!chal.myAttempt ? (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={submittingChalId === chal.id}
                            onClick={() => void handleSubmitChallenge(chal)}
                            className="liquid-btn-primary rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold disabled:opacity-50"
                          >
                            {submittingChalId === chal.id
                              ? 'Corrigiendo…'
                              : 'Enviar y corregir con IA'}
                          </button>
                        </div>
                      ) : (
                        chal.myAttempt.aiSummary && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/60 rounded-xl px-3 py-2">
                            {chal.myAttempt.aiSummary}
                          </p>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB: SHARED TASKS & SYNCHRONIZED POMODORO */}
        {activeSubTab === 'tasks' && (
          <div className="space-y-5">
            {/* Synchronized Group Pomodoro Timer */}
            <div className="rounded-2xl border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-300">
                  <Clock className="w-4 h-4" />
                  <span>
                    Pomodoro sincronizado ·{' '}
                    {liveTimerDisplay.phase === 'FOCUS' ? 'Bloque de enfoque' : 'Descanso'}
                  </span>
                </div>
                <p className="font-mono text-3xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                  {formatMmSs(liveTimerDisplay.remainingSeconds)}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {timer?.completedSummaryJson?.completedCycles || 0} ciclos completados en la sala ·{' '}
                  {Math.round(liveTimerDisplay.elapsedSeconds / 60)} min en el bloque actual
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isHostOrMod && (
                  <>
                    {liveTimerDisplay.status === 'IDLE' || liveTimerDisplay.status === 'COMPLETED' ? (
                      <button
                        type="button"
                        onClick={() => void triggerTimerAction('start')}
                        className="inline-flex items-center gap-1.5 liquid-btn-primary rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Iniciar</span>
                      </button>
                    ) : liveTimerDisplay.status === 'RUNNING' ? (
                      <button
                        type="button"
                        onClick={() => void triggerTimerAction('pause')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 text-white px-3.5 py-2 min-h-[40px] text-xs font-semibold"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pausar</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void triggerTimerAction('resume')}
                        className="inline-flex items-center gap-1.5 liquid-btn-primary rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Reanudar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void triggerTimerAction('switch_phase')}
                      title="Cambiar entre Enfoque y Descanso"
                      className="inline-flex items-center gap-1 rounded-xl glass-control px-3 py-2 min-h-[40px] text-xs font-medium"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{liveTimerDisplay.phase === 'FOCUS' ? 'Ir a descanso' : 'Ir a enfoque'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void triggerTimerAction('reset')}
                      title="Reiniciar reloj"
                      className="rounded-xl glass-control p-2 min-h-[40px]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setTimerConfigOpen(true)}
                      title="Configurar minutos"
                      className="rounded-xl glass-control p-2 min-h-[40px]"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {liveTimerDisplay.phase === 'FOCUS' && liveTimerDisplay.elapsedSeconds >= 60 && (
                  <button
                    type="button"
                    disabled={claimingStudy || liveTimerDisplay.alreadyLogged}
                    onClick={() => void claimPersonalStudySession()}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold ${
                      liveTimerDisplay.alreadyLogged
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {liveTimerDisplay.alreadyLogged
                        ? 'Registrado en mi estudio'
                        : claimingStudy
                        ? 'Guardando…'
                        : 'Registrar en mi estudio personal'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Shared Goals / Tasks */}
            {(allowParticipantTasks || isHostOrMod) && (
              <form
                onSubmit={handleCreateTask}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white/65 dark:bg-slate-900/65 p-3.5 space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Nuevo objetivo o tarea compartida..."
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 min-h-[40px] text-xs"
                  />
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    <option value="LOW">Prioridad Baja</option>
                    <option value="MEDIUM">Prioridad Media</option>
                    <option value="HIGH">Prioridad Alta</option>
                  </select>
                  <select
                    value={taskAssignee}
                    onChange={(e) => setTaskAssignee(e.target.value)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    <option value="">Sin asignar (grupal)</option>
                    {members
                      .filter((m) => m.status === 'ACTIVE')
                      .map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.displayName}
                        </option>
                      ))}
                  </select>
                  <button
                    type="submit"
                    disabled={creatingTask}
                    className="liquid-btn-primary rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold whitespace-nowrap"
                  >
                    {creatingTask ? 'Guardando…' : 'Añadir'}
                  </button>
                </div>
                <input
                  type="text"
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="Detalle breve opcional..."
                  className="w-full rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white/80 dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
              </form>
            )}

            {tasks.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">
                No hay objetivos compartidos todavía.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/60 dark:divide-white/10">
                {tasks.map((t) => (
                  <div
                    key={t.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={t.status === 'COMPLETED'}
                        onChange={() => void toggleTaskStatus(t)}
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <div className="min-w-0">
                        <p
                          className={`font-medium ${
                            t.status === 'COMPLETED'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {t.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {t.priority} {t.assigneeName ? `· Asignada a ${t.assigneeName}` : ''}
                          {t.description ? ` · ${t.description}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void exportTaskPersonal(t.id, true)}
                        className="inline-flex items-center gap-1 rounded-lg glass-control px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300"
                        title="Copiar a mis tareas y calendario personal"
                      >
                        <CalendarPlus className="w-3 h-3" />
                        <span>A mi agenda</span>
                      </button>

                      {(t.createdBy === currentUserId || isHostOrMod) && (
                        <button
                          type="button"
                          onClick={() => void deleteRoomTask(t.id)}
                          aria-label="Eliminar tarea"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Share Personal Note Snapshot Modal */}
      <Modal
        open={shareNoteOpen}
        onClose={() => setShareNoteOpen(false)}
        title="Compartir copia de un apunte personal"
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Solo se compartirá una copia estática del apunte que elijas. Los demás miembros no tendrán acceso al resto de tus apuntes privados.
          </p>
          {loadingNotes ? (
            <p className="text-xs text-slate-500">Cargando tus apuntes…</p>
          ) : myNotes.length === 0 ? (
            <p className="text-xs text-slate-500">No tienes apuntes creados aún en Académico.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {myNotes.map((n) => (
                <div key={n.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-white truncate">{n.title}</p>
                    <p className="text-[11px] text-slate-500">{n.category}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void shareNoteSnapshot(n.id)}
                    className="liquid-btn-primary rounded-lg px-3 py-1.5 text-[11px] font-semibold shrink-0"
                  >
                    Compartir copia
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Material Content Preview Modal */}
      <Modal
        open={Boolean(previewMaterial)}
        onClose={() => setPreviewMaterial(null)}
        title={previewMaterial?.title || 'Vista previa de material'}
      >
        {previewMaterial && (
          <div className="space-y-3">
            {previewMaterial.mimeType.startsWith('image/') && previewImageUrl && (
              <img
                src={previewImageUrl}
                alt={previewMaterial.title}
                className="max-h-72 mx-auto rounded-xl object-contain"
              />
            )}
            <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
              {previewMaterial.extractedText || 'Sin texto extraído.'}
            </div>
          </div>
        )}
      </Modal>

      {/* Create Challenge Modal */}
      <Modal
        open={createChallengeOpen}
        onClose={() => setCreateChallengeOpen(false)}
        title="Crear reto o ejercicio en la sala"
      >
        <form onSubmit={handleCreateChallenge} className="space-y-3 text-xs">
          <input
            type="text"
            required
            value={chalTitle}
            onChange={(e) => setChalTitle(e.target.value)}
            placeholder="Título del reto..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={chalTopic}
              onChange={(e) => setChalTopic(e.target.value)}
              placeholder="Tema / asignatura"
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
            <select
              value={chalMode}
              onChange={(e) =>
                setChalMode(e.target.value as 'COLLABORATIVE' | 'INDIVIDUAL' | 'TEAM')
              }
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            >
              <option value="COLLABORATIVE">Colaborativo</option>
              <option value="INDIVIDUAL">Individual (nota privada)</option>
              <option value="TEAM">Por equipos</option>
            </select>
          </div>
          <textarea
            rows={2}
            required
            value={chalQuestionPrompt}
            onChange={(e) => setChalQuestionPrompt(e.target.value)}
            placeholder="Enunciado de la pregunta o ejercicio..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />
          <select
            value={chalQuestionType}
            onChange={(e) =>
              setChalQuestionType(e.target.value as 'MULTIPLE_CHOICE' | 'SHORT_ANSWER')
            }
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          >
            <option value="MULTIPLE_CHOICE">Tipo test (opciones)</option>
            <option value="SHORT_ANSWER">Respuesta corta (evaluada por IA)</option>
          </select>
          {chalQuestionType === 'MULTIPLE_CHOICE' && (
            <textarea
              rows={3}
              value={chalOptionsText}
              onChange={(e) => setChalOptionsText(e.target.value)}
              placeholder="Una opción por línea"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono"
            />
          )}
          <input
            type="text"
            value={chalExpected}
            onChange={(e) => setChalExpected(e.target.value)}
            placeholder="Respuesta correcta esperada"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateChallengeOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 font-medium"
            >
              Cancelar
            </button>
            <button type="submit" className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold">
              Publicar reto
            </button>
          </div>
        </form>
      </Modal>

      {/* Configure Pomodoro Modal */}
      <Modal
        open={timerConfigOpen}
        onClose={() => setTimerConfigOpen(false)}
        title="Configurar Pomodoro de la sala"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setTimerConfigOpen(false);
            void triggerTimerAction('configure', {
              focusMinutes: focusMinsInput,
              breakMinutes: breakMinsInput,
            });
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="text-slate-500">Minutos enfoque</span>
              <input
                type="number"
                min={5}
                max={120}
                value={focusMinsInput}
                onChange={(e) => setFocusMinsInput(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-slate-500">Minutos descanso</span>
              <input
                type="number"
                min={1}
                max={30}
                value={breakMinsInput}
                onChange={(e) => setBreakMinsInput(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTimerConfigOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2"
            >
              Cancelar
            </button>
            <button type="submit" className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold">
              Aplicar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
