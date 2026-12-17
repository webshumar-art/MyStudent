import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Edit3,
  Flame,
  FolderPlus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Star,
  Target,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { GlobalModal, ModalFormField } from '../../components/ui/GlobalModalSystem.tsx';

interface AdminAdvancedOverview {
  quizArena: {
    activeRooms: any[];
    recentMatchesCount: number;
    quizzes: any[];
    categories: any[];
    events: any[];
    reports: any[];
    moderationLogs: any[];
  };
  seasons: any[];
  seasonProposals: any[];
  missions: any[];
  portfolios: {
    reports: any[];
  };
  resourceExchange: {
    resources: any[];
    categories: any[];
    reports: any[];
    logs: any[];
  };
}

const QUESTION_TYPES = [
  { value: 'MULTIPLE_CHOICE', label: 'Opción múltiple' },
  { value: 'TRUE_FALSE', label: 'Verdadero / Falso' },
  { value: 'SHORT_ANSWER', label: 'Respuesta corta' },
  { value: 'SEQUENCE', label: 'Ordenar secuencia' },
  { value: 'IMAGE_QUIZ', label: 'Pregunta visual' },
  { value: 'MEMORY', label: 'Memoria' },
  { value: 'OBSERVATION', label: 'Observación visual' },
];

const MISSION_ACTION_TYPES = [
  'PLAY_QUIZ_ARENA',
  'WIN_QUIZ_ARENA',
  'COMPLETE_POMODORO',
  'COMPLETE_TASK',
  'CREATE_QUIZ',
  'UPDATE_PORTFOLIO',
  'PUBLISH_RESOURCE',
  'RATE_OR_SAVE_RESOURCE',
  'EARN_SEASON_POINTS',
];

function toDateInputValue(raw?: string | Date | null, fallbackDaysFromNow = 0) {
  const d = raw ? new Date(raw) : new Date(Date.now() + fallbackDaysFromNow * 86400000);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export const AdminAdvancedSystemsPanel: React.FC = () => {
  const { showToast } = useToast();
  const [data, setData] = useState<AdminAdvancedOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'QUIZ_ARENA' | 'SEASONS' | 'PROPOSALS' | 'MISSIONS' | 'EXCHANGE' | 'PORTFOLIO'>('QUIZ_ARENA');

  // Quiz Arena filters & modals
  const [quizFilter, setQuizFilter] = useState<'ALL' | 'UNDER_REVIEW' | 'OFFICIAL' | 'PUBLISHED'>('ALL');
  const [showQuizModal, setShowQuizModal] = useState(false);
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [qTitle, setQTitle] = useState('');
  const [qDescription, setQDescription] = useState('');
  const [qSubject, setQSubject] = useState('Matemáticas');
  const [qCategoryId, setQCategoryId] = useState('');
  const [qLanguage, setQLanguage] = useState('es');
  const [qDifficulty, setQDifficulty] = useState('MEDIUM');
  const [qIsOfficial, setQIsOfficial] = useState(true);
  const [qQuestions, setQQuestions] = useState<Array<{
    questionType: string;
    prompt: string;
    options: string[];
    correctAnswer: string;
    explanation: string;
    timeLimitSec: number;
    pointsBase: number;
  }>>([
    {
      questionType: 'MULTIPLE_CHOICE',
      prompt: '',
      options: ['', '', '', ''],
      correctAnswer: '',
      explanation: '',
      timeLimitSec: 20,
      pointsBase: 100,
    },
  ]);
  const [savingQuiz, setSavingQuiz] = useState(false);

  const [rejectQuizId, setRejectQuizId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Categories quick add
  const [newQaCatName, setNewQaCatName] = useState('');
  const [newExCatName, setNewExCatName] = useState('');

  // Seasons modals
  const [showSeasonModal, setShowSeasonModal] = useState(false);
  const [editingSeasonId, setEditingSeasonId] = useState<string | null>(null);
  const [sName, setSName] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sTheme, setSTheme] = useState('aurora');
  const [sColor, setSColor] = useState('#2563EB');
  const [sStart, setSStart] = useState(toDateInputValue(null, 0));
  const [sEnd, setSEnd] = useState(toDateInputValue(null, 45));
  const [sStatus, setSStatus] = useState('UPCOMING');
  const [sGoal, setSGoal] = useState('15000');
  const [sAutoAct, setSAutoAct] = useState(true);
  const [sAutoFin, setSAutoFin] = useState(true);
  const [sLinkedQuizzes, setSLinkedQuizzes] = useState<string[]>([]);
  const [savingSeason, setSavingSeason] = useState(false);

  // Season rewards modal
  const [rewardsSeason, setRewardsSeason] = useState<any | null>(null);
  const [rwTier, setRwTier] = useState('1');
  const [rwPoints, setRwPoints] = useState('200');
  const [rwTitle, setRwTitle] = useState('');
  const [rwType, setRwType] = useState('BADGE');
  const [rwSlug, setRwSlug] = useState('');
  const [rwCoins, setRwCoins] = useState('35');
  const [rwXp, setRwXp] = useState('60');

  // Proposal moderation & conversion
  const [proposalFilter, setProposalFilter] = useState('ALL');
  const [activeProposal, setActiveProposal] = useState<any | null>(null);
  const [pStatus, setPStatus] = useState('IN_REVIEW');
  const [pPublicComment, setPPublicComment] = useState('');
  const [pRejectionReason, setPRejectionReason] = useState('');
  const [pInternalNotes, setPInternalNotes] = useState('');
  const [convertSeasonName, setConvertSeasonName] = useState('');
  const [convertStart, setConvertStart] = useState(toDateInputValue(null, 1));
  const [convertEnd, setConvertEnd] = useState(toDateInputValue(null, 45));
  const [convertGoal, setConvertGoal] = useState('15000');
  const [convertActivateNow, setConvertActivateNow] = useState(false);
  const [processingProposal, setProcessingProposal] = useState(false);

  // Missions modal
  const [showMissionModal, setShowMissionModal] = useState(false);
  const [editingMissionId, setEditingMissionId] = useState<string | null>(null);
  const [mTitle, setMTitle] = useState('');
  const [mDesc, setMDesc] = useState('');
  const [mFreq, setMFreq] = useState('DAILY');
  const [mAction, setMAction] = useState('PLAY_QUIZ_ARENA');
  const [mTarget, setMTarget] = useState('2');
  const [mXp, setMXp] = useState('60');
  const [mCoins, setMCoins] = useState('20');
  const [mSeasonPts, setMSeasonPts] = useState('40');
  const [mSeasonId, setMSeasonId] = useState('');
  const [mCategory, setMCategory] = useState('GENERAL');
  const [savingMission, setSavingMission] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const res = await apiFetch<AdminAdvancedOverview>('/api/admin/advanced/overview');
      setData(res);
    } catch {
      showToast('No se pudo cargar la consola avanzada', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  // ==================== QUIZ ARENA HANDLERS ====================
  const handleCloseRoom = async (roomId: string) => {
    try {
      await apiFetch(`/api/admin/advanced/quiz-arena/rooms/${roomId}/close`, { method: 'POST' });
      showToast('Sala cerrada por moderación', 'info');
      await fetchData();
    } catch {
      showToast('Error al cerrar sala', 'error');
    }
  };

  const openCreateQuiz = () => {
    setEditingQuizId(null);
    setQTitle('');
    setQDescription('');
    setQSubject('Matemáticas');
    setQCategoryId(data?.quizArena.categories?.[0]?.id || '');
    setQLanguage('es');
    setQDifficulty('MEDIUM');
    setQIsOfficial(true);
    setQQuestions([
      {
        questionType: 'MULTIPLE_CHOICE',
        prompt: '',
        options: ['', '', '', ''],
        correctAnswer: '',
        explanation: '',
        timeLimitSec: 20,
        pointsBase: 100,
      },
    ]);
    setShowQuizModal(true);
  };

  const openEditQuiz = async (quizId: string) => {
    try {
      const detail = await apiFetch<{ quiz: any; questions: any[] }>(`/api/admin/advanced/quiz-arena/quizzes/${quizId}`);
      setEditingQuizId(detail.quiz.id);
      setQTitle(detail.quiz.title);
      setQDescription(detail.quiz.description || '');
      setQSubject(detail.quiz.subject || 'General');
      setQCategoryId(detail.quiz.categoryId || '');
      setQLanguage(detail.quiz.language || 'es');
      setQDifficulty(detail.questions?.[0]?.difficulty || 'MEDIUM');
      setQIsOfficial(Boolean(detail.quiz.isOfficial));
      setQQuestions(
        (detail.questions || []).map((q) => {
          const optsRaw = Array.isArray(q.options) ? q.options : Array.isArray(q.optionsJson) ? q.optionsJson : [];
          const optTexts = optsRaw.map((o: any) => (typeof o === 'string' ? o : String(o?.text || '')));
          while (optTexts.length < 4 && q.questionType !== 'TRUE_FALSE' && q.questionType !== 'SHORT_ANSWER') {
            optTexts.push('');
          }
          const ca = q.correctAnswer || q.correctAnswerJson || {};
          let correctStr = '';
          if (q.questionType === 'SHORT_ANSWER') {
            correctStr = Array.isArray(ca.accepted) ? ca.accepted.join(', ') : String(ca.text || '');
          } else if (q.questionType === 'SEQUENCE') {
            const ord = Array.isArray(ca.order) ? ca.order : [];
            correctStr = ord
              .map((oid: string) => {
                const found = optsRaw.find((o: any) => o?.id === oid);
                return found?.text || oid;
              })
              .join(', ');
          } else {
            const optId = String(ca.optionId || '');
            const found = optsRaw.find((o: any) => o?.id === optId);
            correctStr = found ? String(found.text) : optTexts[0] || '';
          }
          return {
            questionType: q.questionType || 'MULTIPLE_CHOICE',
            prompt: q.prompt || '',
            options: optTexts.length > 0 ? optTexts : ['', '', '', ''],
            correctAnswer: correctStr,
            explanation: q.explanation || '',
            timeLimitSec: q.timeLimitSec || 20,
            pointsBase: q.pointsBase || 800,
          };
        })
      );
      setShowQuizModal(true);
    } catch {
      showToast('No se pudo cargar el detalle del quiz', 'error');
    }
  };

  const handleSaveAdminQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qTitle.trim()) return showToast('El título es obligatorio', 'error');
    const cleanQuestions = qQuestions
      .filter((q) => q.prompt.trim().length > 0)
      .map((q) => {
        const qType = q.questionType || 'MULTIPLE_CHOICE';
        const rawTexts =
          qType === 'TRUE_FALSE'
            ? ['Verdadero', 'Falso']
            : q.options.map((o) => o.trim()).filter(Boolean);
        const formattedOptions = rawTexts.map((txt, idx) => ({
          id: `opt_${idx + 1}`,
          text: txt,
        }));

        let correctAnswer: Record<string, unknown>;
        if (qType === 'SHORT_ANSWER') {
          const accepted = q.correctAnswer
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          correctAnswer = {
            accepted: accepted.length > 0 ? accepted : [q.correctAnswer.trim() || 'Respuesta'],
            text: accepted[0] || q.correctAnswer.trim() || 'Respuesta',
          };
        } else if (qType === 'SEQUENCE') {
          correctAnswer = { order: formattedOptions.map((o) => o.id) };
        } else {
          const targetLower = q.correctAnswer.trim().toLowerCase();
          const matched = formattedOptions.find((o) => o.text.toLowerCase() === targetLower);
          correctAnswer = { optionId: matched?.id || formattedOptions[0]?.id || 'opt_1' };
        }

        return {
          questionType: qType,
          prompt: q.prompt.trim(),
          options: formattedOptions,
          correctAnswer,
          explanation: q.explanation.trim(),
          difficulty: qDifficulty,
          timeLimitSec: Math.min(60, Math.max(8, Number(q.timeLimitSec || 20))),
          pointsBase: Math.min(1500, Math.max(300, Number(q.pointsBase || 800))),
        };
      });
    if (cleanQuestions.length === 0) return showToast('Añade al menos una pregunta válida', 'error');

    setSavingQuiz(true);
    try {
      const payload = {
        title: qTitle.trim(),
        description: qDescription.trim(),
        subject: qSubject.trim(),
        categoryId: qCategoryId || null,
        language: qLanguage,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
        isOfficial: qIsOfficial,
        questions: cleanQuestions,
      };
      if (editingQuizId) {
        await apiFetch(`/api/admin/advanced/quiz-arena/quizzes/${editingQuizId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Quiz oficial actualizado', 'success');
      } else {
        await apiFetch('/api/admin/advanced/quiz-arena/quizzes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Quiz publicado desde administración', 'success');
      }
      setShowQuizModal(false);
      await fetchData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar quiz', 'error');
    } finally {
      setSavingQuiz(false);
    }
  };

  const handlePatchQuiz = async (quizId: string, body: Record<string, unknown>, toastMsg: string) => {
    try {
      await apiFetch(`/api/admin/advanced/quiz-arena/quizzes/${quizId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      showToast(toastMsg, 'success');
      await fetchData();
    } catch {
      showToast('No se pudo actualizar el quiz', 'error');
    }
  };

  const handleRejectQuizSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectQuizId) return;
    await handlePatchQuiz(
      rejectQuizId,
      { status: 'REJECTED', moderationReason: rejectReason.trim() || 'Requiere revisión de contenido' },
      'Quiz devuelto con observaciones'
    );
    setRejectQuizId(null);
    setRejectReason('');
  };

  const handleDeleteQuiz = async (quizId: string) => {
    try {
      await apiFetch(`/api/admin/advanced/quiz-arena/quizzes/${quizId}`, { method: 'DELETE' });
      showToast('Quiz archivado/eliminado', 'info');
      await fetchData();
    } catch {
      showToast('No se pudo eliminar el quiz', 'error');
    }
  };

  const handleAddQaCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQaCatName.trim()) return;
    try {
      await apiFetch('/api/admin/advanced/quiz-arena/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newQaCatName.trim() }),
      });
      setNewQaCatName('');
      showToast('Categoría creada', 'success');
      await fetchData();
    } catch {
      showToast('Error al crear categoría', 'error');
    }
  };

  const handleToggleQaEvent = async (ev: any) => {
    try {
      await apiFetch(`/api/admin/advanced/quiz-arena/events/${ev.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !ev.isActive }),
      });
      showToast('Evento actualizado', 'success');
      await fetchData();
    } catch {
      showToast('No se pudo actualizar el evento', 'error');
    }
  };

  const handleResolveQaReport = async (reportId: string, status: 'RESOLVED' | 'DISMISSED') => {
    try {
      await apiFetch(`/api/admin/advanced/quiz-arena/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast('Reporte actualizado', 'success');
      await fetchData();
    } catch {
      showToast('No se pudo resolver el reporte', 'error');
    }
  };

  // ==================== SEASONS HANDLERS ====================
  const openCreateSeason = () => {
    setEditingSeasonId(null);
    setSName('');
    setSDesc('');
    setSTheme('aurora');
    setSColor('#2563EB');
    setSStart(toDateInputValue(null, 0));
    setSEnd(toDateInputValue(null, 45));
    setSStatus('UPCOMING');
    setSGoal('15000');
    setSAutoAct(true);
    setSAutoFin(true);
    setSLinkedQuizzes([]);
    setShowSeasonModal(true);
  };

  const openEditSeason = (s: any) => {
    setEditingSeasonId(s.id);
    setSName(s.name || '');
    setSDesc(s.description || '');
    setSTheme(s.themeKey || 'aurora');
    setSColor(s.colorAccent || '#2563EB');
    setSStart(toDateInputValue(s.startsAt));
    setSEnd(toDateInputValue(s.endsAt, 45));
    setSStatus(s.status || 'UPCOMING');
    setSGoal(String(s.collectiveGoalTarget || 15000));
    setSAutoAct(Boolean(s.autoActivate));
    setSAutoFin(Boolean(s.autoFinalize));
    setSLinkedQuizzes(Array.isArray(s.linkedQuizIdsJson) ? s.linkedQuizIdsJson : []);
    setShowSeasonModal(true);
  };

  const handleSaveSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim()) return showToast('El nombre de temporada es obligatorio', 'error');
    setSavingSeason(true);
    try {
      const payload = {
        name: sName.trim(),
        description: sDesc.trim(),
        themeKey: sTheme,
        colorAccent: sColor,
        startsAt: new Date(`${sStart}T00:00:00Z`).toISOString(),
        endsAt: new Date(`${sEnd}T23:59:59Z`).toISOString(),
        status: sStatus,
        collectiveGoalTarget: Number(sGoal || 0),
        autoActivate: sAutoAct,
        autoFinalize: sAutoFin,
        linkedQuizIds: sLinkedQuizzes,
      };
      if (editingSeasonId) {
        await apiFetch(`/api/admin/advanced/seasons/${editingSeasonId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Temporada actualizada', 'success');
      } else {
        await apiFetch('/api/admin/advanced/seasons', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Temporada creada', 'success');
      }
      setShowSeasonModal(false);
      await fetchData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al guardar temporada', 'error');
    } finally {
      setSavingSeason(false);
    }
  };

  const handleSeasonPatch = async (seasonId: string, patch: Record<string, unknown>, msg: string) => {
    try {
      await apiFetch(`/api/admin/advanced/seasons/${seasonId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast(msg, 'success');
      await fetchData();
    } catch {
      showToast('No se pudo actualizar la temporada', 'error');
    }
  };

  const handleDuplicateSeason = async (seasonId: string) => {
    try {
      await apiFetch(`/api/admin/advanced/seasons/${seasonId}/duplicate`, { method: 'POST' });
      showToast('Temporada duplicada como borrador', 'success');
      await fetchData();
    } catch {
      showToast('No se pudo duplicar', 'error');
    }
  };

  const handleArchiveSeason = async (seasonId: string) => {
    try {
      await apiFetch(`/api/admin/advanced/seasons/${seasonId}/archive`, { method: 'POST' });
      showToast('Temporada archivada', 'info');
      await fetchData();
    } catch {
      showToast('No se pudo archivar', 'error');
    }
  };

  const handleFinalizeSeason = async (seasonId: string) => {
    try {
      await apiFetch(`/api/admin/advanced/seasons/${seasonId}/finalize`, { method: 'POST' });
      showToast('Temporada finalizada y recompensas entregadas', 'success');
      await fetchData();
    } catch {
      showToast('Error al finalizar temporada', 'error');
    }
  };

  const handleAddSeasonReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rewardsSeason || !rwTitle.trim()) return;
    try {
      await apiFetch(`/api/admin/advanced/seasons/${rewardsSeason.id}/rewards`, {
        method: 'POST',
        body: JSON.stringify({
          tierLevel: Number(rwTier || 1),
          requiredPoints: Number(rwPoints || 150),
          title: rwTitle.trim(),
          rewardType: rwType,
          rewardSlug: rwSlug.trim() || undefined,
          coinAmount: Number(rwCoins || 0),
          xpAmount: Number(rwXp || 0),
        }),
      });
      setRwTitle('');
      setRwSlug('');
      showToast('Recompensa añadida', 'success');
      const updatedRes = await apiFetch<{ rewards: any[] }>(`/api/admin/advanced/seasons/${rewardsSeason.id}/rewards`);
      setRewardsSeason({ ...rewardsSeason, rewards: updatedRes.rewards });
      await fetchData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo añadir la recompensa', 'error');
    }
  };

  const handleDeleteSeasonReward = async (seasonId: string, rewardId: string) => {
    try {
      await apiFetch(`/api/admin/advanced/seasons/${seasonId}/rewards/${rewardId}`, { method: 'DELETE' });
      showToast('Recompensa eliminada', 'info');
      setRewardsSeason((prev: any) =>
        prev ? { ...prev, rewards: (prev.rewards || []).filter((r: any) => r.id !== rewardId) } : null
      );
      await fetchData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar', 'error');
    }
  };

  // ==================== PROPOSALS HANDLERS ====================
  const openProposalReview = (prop: any) => {
    setActiveProposal(prop);
    setPStatus(prop.status || 'IN_REVIEW');
    setPPublicComment(prop.adminPublicComment || '');
    setPRejectionReason(prop.rejectionReason || '');
    setPInternalNotes(prop.adminInternalNotes || '');
    setConvertSeasonName(prop.title || '');
    setConvertStart(toDateInputValue(null, 1));
    setConvertEnd(toDateInputValue(null, 45));
    setConvertGoal('15000');
    setConvertActivateNow(false);
  };

  const handleUpdateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProposal) return;
    setProcessingProposal(true);
    try {
      await apiFetch(`/api/admin/advanced/season-proposals/${activeProposal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: pStatus,
          adminPublicComment: pPublicComment.trim(),
          rejectionReason: pRejectionReason.trim(),
          adminInternalNotes: pInternalNotes.trim(),
        }),
      });
      showToast('Propuesta actualizada', 'success');
      setActiveProposal(null);
      await fetchData();
    } catch {
      showToast('Error al actualizar propuesta', 'error');
    } finally {
      setProcessingProposal(false);
    }
  };

  const handleConvertProposal = async () => {
    if (!activeProposal) return;
    setProcessingProposal(true);
    try {
      await apiFetch(`/api/admin/advanced/season-proposals/${activeProposal.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({
          name: convertSeasonName.trim() || activeProposal.title,
          description: activeProposal.description || activeProposal.generalIdea,
          themeKey: activeProposal.themeKey || 'aurora',
          startsAt: new Date(`${convertStart}T00:00:00Z`).toISOString(),
          endsAt: new Date(`${convertEnd}T23:59:59Z`).toISOString(),
          collectiveGoalTarget: Number(convertGoal || 15000),
          activateNow: convertActivateNow,
          adminPublicComment: pPublicComment.trim() || undefined,
        }),
      });
      showToast('¡Propuesta convertida en Temporada Oficial (+150 XP y +60 Coins al autor)!', 'success');
      setActiveProposal(null);
      await fetchData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo convertir la propuesta', 'error');
    } finally {
      setProcessingProposal(false);
    }
  };

  // ==================== MISSIONS HANDLERS ====================
  const openCreateMission = () => {
    setEditingMissionId(null);
    setMTitle('');
    setMDesc('');
    setMFreq('DAILY');
    setMAction('PLAY_QUIZ_ARENA');
    setMTarget('2');
    setMXp('60');
    setMCoins('20');
    setMSeasonPts('40');
    setMSeasonId('');
    setMCategory('GENERAL');
    setShowMissionModal(true);
  };

  const openEditMission = (m: any) => {
    setEditingMissionId(m.id);
    setMTitle(m.title || '');
    setMDesc(m.description || '');
    setMFreq(m.frequency || 'DAILY');
    setMAction(m.actionType || 'PLAY_QUIZ_ARENA');
    setMTarget(String(m.targetCount || 1));
    setMXp(String(m.xpReward || 50));
    setMCoins(String(m.coinReward || 15));
    setMSeasonPts(String(m.seasonPointsReward || 0));
    setMSeasonId(m.seasonId || '');
    setMCategory(m.category || 'GENERAL');
    setShowMissionModal(true);
  };

  const handleSaveMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim()) return showToast('El título es obligatorio', 'error');
    setSavingMission(true);
    try {
      const payload = {
        title: mTitle.trim(),
        description: mDesc.trim(),
        frequency: mFreq,
        actionType: mAction,
        targetCount: Number(mTarget || 1),
        xpReward: Number(mXp || 50),
        coinReward: Number(mCoins || 0),
        seasonPointsReward: Number(mSeasonPts || 0),
        seasonId: mSeasonId || null,
        category: mCategory,
      };
      if (editingMissionId) {
        await apiFetch(`/api/admin/advanced/missions/${editingMissionId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Misión actualizada', 'success');
      } else {
        await apiFetch('/api/admin/advanced/missions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Misión creada', 'success');
      }
      setShowMissionModal(false);
      await fetchData();
    } catch {
      showToast('Error al guardar misión', 'error');
    } finally {
      setSavingMission(false);
    }
  };

  const handleToggleMission = async (missionId: string, currentActive: boolean) => {
    try {
      await apiFetch(`/api/admin/advanced/missions/${missionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !currentActive }),
      });
      showToast('Estado de la misión actualizado', 'success');
      await fetchData();
    } catch {
      showToast('Error al actualizar misión', 'error');
    }
  };

  const handleDeleteMission = async (missionId: string) => {
    try {
      await apiFetch(`/api/admin/advanced/missions/${missionId}`, { method: 'DELETE' });
      showToast('Misión eliminada/desactivada', 'info');
      await fetchData();
    } catch {
      showToast('No se pudo eliminar la misión', 'error');
    }
  };

  // ==================== EXCHANGE & PORTFOLIO HANDLERS ====================
  const handleAddExCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExCatName.trim()) return;
    try {
      await apiFetch('/api/admin/advanced/resource-exchange/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newExCatName.trim() }),
      });
      setNewExCatName('');
      showToast('Categoría creada', 'success');
      await fetchData();
    } catch {
      showToast('Error al crear categoría', 'error');
    }
  };

  const handleToggleExFlag = async (resourceId: string, patch: { isFeatured?: boolean; isOfficial?: boolean }) => {
    try {
      await apiFetch(`/api/admin/advanced/resource-exchange/resources/${resourceId}/flags`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showToast('Distintivo actualizado', 'success');
      await fetchData();
    } catch {
      showToast('Error al actualizar distintivo', 'error');
    }
  };

  const handleModerateExStatus = async (resourceId: string, status: 'PUBLISHED' | 'REMOVED' | 'REJECTED') => {
    try {
      await apiFetch(`/api/admin/advanced/resource-exchange/resources/${resourceId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reason: 'Moderación administrativa' }),
      });
      showToast('Estado del recurso actualizado', 'success');
      await fetchData();
    } catch {
      showToast('Error al moderar recurso', 'error');
    }
  };

  const handleResolveExReport = async (reportId: string, status: 'RESOLVED' | 'DISMISSED') => {
    try {
      await apiFetch(`/api/admin/advanced/resource-exchange/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast('Reporte actualizado', 'success');
      await fetchData();
    } catch {
      showToast('Error al resolver reporte', 'error');
    }
  };

  const handlePortfolioRestrict = async (portfolioId: string, restricted: boolean) => {
    try {
      await apiFetch(`/api/admin/advanced/portfolios/${portfolioId}/restriction`, {
        method: 'PATCH',
        body: JSON.stringify({ restricted }),
      });
      showToast(restricted ? 'Portfolio restringido a privado' : 'Restricción levantada', 'info');
      await fetchData();
    } catch {
      showToast('Error al actualizar restricción', 'error');
    }
  };

  const handleResolvePortReport = async (reportId: string, status: 'RESOLVED' | 'DISMISSED') => {
    try {
      await apiFetch(`/api/admin/advanced/portfolio-reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast('Reporte actualizado', 'success');
      await fetchData();
    } catch {
      showToast('No se pudo actualizar reporte', 'error');
    }
  };

  if (loading && !data) {
    return (
      <div className="min-h-[300px] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const pendingQuizReviews = (data?.quizArena.quizzes || []).filter((q) => q.status === 'UNDER_REVIEW').length;
  const pendingProposals = (data?.seasonProposals || []).filter((p) => p.status === 'PENDING' || p.status === 'IN_REVIEW').length;

  const filteredQuizzes = (data?.quizArena.quizzes || []).filter((q) => {
    if (quizFilter === 'UNDER_REVIEW') return q.status === 'UNDER_REVIEW';
    if (quizFilter === 'OFFICIAL') return q.isOfficial;
    if (quizFilter === 'PUBLISHED') return q.status === 'PUBLISHED';
    return true;
  });

  const filteredProposals = (data?.seasonProposals || []).filter((p) =>
    proposalFilter === 'ALL' ? true : p.status === proposalFilter
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Sub Tabs */}
      <div className="flex items-center justify-between gap-3 flex-wrap border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            { id: 'QUIZ_ARENA', label: `Quiz Arena${pendingQuizReviews ? ` (${pendingQuizReviews})` : ''}` },
            { id: 'SEASONS', label: `Temporadas (${data?.seasons.length || 0})` },
            { id: 'PROPOSALS', label: `Propuestas${pendingProposals ? ` (${pendingProposals})` : ''}` },
            { id: 'MISSIONS', label: `Misiones (${data?.missions.length || 0})` },
            { id: 'EXCHANGE', label: 'Biblioteca y Recursos' },
            { id: 'PORTFOLIO', label: 'Portfolios' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as typeof activeTab)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                activeTab === t.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void fetchData()}
          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-xs font-semibold flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Actualizar
        </button>
      </div>

      {/* 1: QUIZ ARENA */}
      {activeTab === 'QUIZ_ARENA' && (
        <div className="flex flex-col gap-6">
          {/* Active Rooms */}
          <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-3">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              Salas Multijugador Activas ({data?.quizArena.activeRooms.length || 0}) · Historial ({data?.quizArena.recentMatchesCount || 0})
            </h3>
            {data?.quizArena.activeRooms.length === 0 ? (
              <p className="text-xs text-slate-400 py-1">No hay salas abiertas en este instante.</p>
            ) : (
              <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data?.quizArena.activeRooms.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold font-mono text-indigo-600 mr-2">[{r.code}]</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{r.title}</span>
                      <span className="text-slate-400 ml-2">· {r.quizTitle} · Host: {r.hostName} ({r.status})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCloseRoom(r.id)}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold text-[11px]"
                    >
                      Cerrar Sala
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quizzes catalog & moderation */}
          <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-teal-600" />
                  Catálogo y Moderación ({filteredQuizzes.length})
                </h3>
                {(['ALL', 'UNDER_REVIEW', 'OFFICIAL', 'PUBLISHED'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setQuizFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                      quizFilter === f ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {f === 'ALL' ? 'Todos' : f === 'UNDER_REVIEW' ? `Pendientes (${pendingQuizReviews})` : f === 'OFFICIAL' ? 'Oficiales' : 'Publicados'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={openCreateQuiz}
                className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Crear Quiz Oficial
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredQuizzes.map((q) => (
                <div key={q.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${q.isOfficial ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                        {q.isOfficial ? 'OFICIAL' : 'COMUNIDAD'}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        q.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-700' :
                        q.status === 'UNDER_REVIEW' ? 'bg-amber-100 text-amber-700' :
                        'bg-rose-100 text-rose-700'
                      }`}>
                        {q.status}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">{q.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {q.subject} · {q.language?.toUpperCase()} · {q.questionCount} preguntas · Autor: {q.creatorName} · {q.playCount} partidas
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {q.status === 'UNDER_REVIEW' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePatchQuiz(q.id, { status: 'PUBLISHED' }, 'Quiz aprobado y publicado')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold"
                        >
                          Aprobar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectQuizId(q.id);
                            setRejectReason('');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold"
                        >
                          Rechazar
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePatchQuiz(q.id, { isOfficial: !q.isOfficial }, 'Sello oficial actualizado')}
                      className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold"
                    >
                      {q.isOfficial ? 'Quitar Oficial' : 'Hacer Oficial'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditQuiz(q.id)}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      title="Editar quiz"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuiz(q.id)}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                      title="Archivar / Eliminar"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Categories + Events + Reports */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col gap-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-indigo-600" /> Categorías Quiz Arena
              </h3>
              <form onSubmit={handleAddQaCategory} className="flex gap-2">
                <input
                  type="text"
                  value={newQaCatName}
                  onChange={(e) => setNewQaCatName(e.target.value)}
                  placeholder="Nueva categoría..."
                  className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <button type="submit" className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold">
                  Añadir
                </button>
              </form>
              <div className="flex flex-wrap gap-1.5">
                {data?.quizArena.categories.map((cat) => (
                  <span key={cat.id} className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium">
                    {cat.name}
                  </span>
                ))}
              </div>

              <h4 className="font-bold text-xs text-slate-700 dark:text-slate-300 mt-2 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-amber-500" /> Eventos Multiplicadores
              </h4>
              {data?.quizArena.events.map((ev) => (
                <div key={ev.id} className="flex items-center justify-between text-xs rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{ev.title} (x{ev.multiplier})</p>
                    <p className="text-[11px] text-slate-400">{ev.eventType}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleQaEvent(ev)}
                    className={`px-2.5 py-1 rounded-lg font-semibold ${ev.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}
                  >
                    {ev.isActive ? 'Activo' : 'Inactivo'}
                  </button>
                </div>
              ))}
            </div>

            <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col gap-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-500" /> Reportes Quiz Arena ({data?.quizArena.reports.length || 0})
              </h3>
              {data?.quizArena.reports.length === 0 ? (
                <p className="text-xs text-slate-400">Sin reportes pendientes.</p>
              ) : (
                <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-60 overflow-y-auto">
                  {data?.quizArena.reports.map((rep) => (
                    <div key={rep.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-800 dark:text-slate-200">{rep.reason}</p>
                        <p className="text-[11px] text-slate-400">{rep.details || 'Sin detalles'} · {rep.status}</p>
                      </div>
                      {rep.status === 'OPEN' && (
                        <div className="flex gap-1">
                          <button type="button" onClick={() => handleResolveQaReport(rep.id, 'RESOLVED')} className="px-2 py-1 rounded bg-emerald-50 text-emerald-700 font-semibold">
                            Resolver
                          </button>
                          <button type="button" onClick={() => handleResolveQaReport(rep.id, 'DISMISSED')} className="px-2 py-1 rounded bg-slate-100 text-slate-600 font-semibold">
                            Descartar
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2: SEASONS */}
      {activeTab === 'SEASONS' && (
        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" />
              Control de Temporadas ({data?.seasons.length || 0})
            </h3>
            <button
              type="button"
              onClick={openCreateSeason}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Nueva Temporada
            </button>
          </div>

          <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {data?.seasons.map((s) => (
              <div key={s.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: s.colorAccent || '#2563EB' }} />
                    <span className="font-bold text-sm text-slate-900 dark:text-white">{s.name}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      s.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' :
                      s.status === 'UPCOMING' ? 'bg-sky-100 text-sky-800' :
                      s.status === 'PAUSED' ? 'bg-amber-100 text-amber-800' :
                      'bg-slate-100 text-slate-600'
                    }`}>
                      {s.status}
                    </span>
                  </div>
                  <p className="text-slate-400 text-[11px] mt-0.5">
                    {new Date(s.startsAt).toLocaleDateString()} — {new Date(s.endsAt).toLocaleDateString()} · {s.participantCount} participantes · Meta: {s.collectiveGoalProgress}/{s.collectiveGoalTarget} · {s.rewards?.length || 0} recompensas
                  </p>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setRewardsSeason(s)}
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold flex items-center gap-1"
                  >
                    <Award className="w-3.5 h-3.5" /> Recompensas
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditSeason(s)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 font-semibold"
                  >
                    Editar
                  </button>
                  {s.status === 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => handleSeasonPatch(s.id, { isPaused: true }, 'Temporada pausada')}
                      className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold flex items-center gap-1"
                    >
                      <Pause className="w-3 h-3" /> Pausar
                    </button>
                  )}
                  {(s.status === 'PAUSED' || s.status === 'UPCOMING' || s.status === 'DRAFT') && (
                    <button
                      type="button"
                      onClick={() => handleSeasonPatch(s.id, { status: 'ACTIVE' }, 'Temporada activada')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold flex items-center gap-1"
                    >
                      <Play className="w-3 h-3" /> Activar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDuplicateSeason(s.id)}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800"
                    title="Duplicar temporada"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {s.status === 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => handleFinalizeSeason(s.id)}
                      className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold"
                    >
                      Finalizar
                    </button>
                  )}
                  {s.status !== 'ARCHIVED' && s.status !== 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => handleArchiveSeason(s.id)}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-500"
                      title="Archivar"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3: STUDENT SEASON PROPOSALS */}
      {activeTab === 'PROPOSALS' && (
        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-600" />
              Propuestas de Temporadas de Estudiantes ({filteredProposals.length})
            </h3>
            <select
              value={proposalFilter}
              onChange={(e) => setProposalFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="ALL">Todos los estados</option>
              <option value="PENDING">Pendientes</option>
              <option value="IN_REVIEW">En revisión</option>
              <option value="NEEDS_CHANGES">Requiere cambios</option>
              <option value="APPROVED">Aprobadas</option>
              <option value="CONVERTED">Convertidas en temporada</option>
              <option value="REJECTED">Rechazadas</option>
            </select>
          </div>

          {filteredProposals.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No hay propuestas en este estado.</p>
          ) : (
            <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredProposals.map((p) => (
                <div key={p.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="max-w-2xl">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        p.status === 'CONVERTED' ? 'bg-purple-100 text-purple-800' :
                        p.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                        p.status === 'REJECTED' ? 'bg-rose-100 text-rose-700' :
                        'bg-amber-100 text-amber-800'
                      }`}>
                        {p.status}
                      </span>
                      <span className="font-bold text-sm text-slate-900 dark:text-white">{p.title}</span>
                      <span className="text-slate-400">· {p.themeKey}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">{p.description || p.generalIdea}</p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Autor: <strong>{p.authorName}</strong> (Niv. {p.authorLevel} · {p.authorTotalProposals} propuestas)
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openProposalReview(p)}
                    className="px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold"
                  >
                    Revisar / Convertir
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4: MISSIONS */}
      {activeTab === 'MISSIONS' && (
        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Target className="w-4 h-4 text-indigo-600" />
              Misiones Dinámicas ({data?.missions.length || 0})
            </h3>
            <button
              type="button"
              onClick={openCreateMission}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Nueva Misión
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {data?.missions.map((m) => (
              <div key={m.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{m.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-500">
                      {m.frequency}
                    </span>
                    <span className="text-[10px] font-semibold text-indigo-600">
                      +{m.xpReward} XP · +{m.coinReward} Coins {m.seasonPointsReward > 0 ? `· +${m.seasonPointsReward} pts temp.` : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {m.description} · {m.participantsCount} participaciones
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditMission(m)}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800"
                    title="Editar misión"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleMission(m.id, m.isActive)}
                    className={`px-3 py-1 rounded-lg font-bold ${
                      m.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {m.isActive ? 'Activa' : 'Inactiva'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteMission(m.id)}
                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                    title="Eliminar misión"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5: RESOURCE EXCHANGE */}
      {activeTab === 'EXCHANGE' && (
        <div className="flex flex-col gap-6">
          <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-600" />
                Recursos Publicados ({data?.resourceExchange.resources.length || 0})
              </h3>
              <form onSubmit={handleAddExCategory} className="flex gap-2">
                <input
                  type="text"
                  value={newExCatName}
                  onChange={(e) => setNewExCatName(e.target.value)}
                  placeholder="Nueva categoría..."
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <button type="submit" className="px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-semibold">
                  Añadir Categoría
                </button>
              </form>
            </div>

            <div className="max-h-96 overflow-y-auto flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data?.resourceExchange.resources.map((r) => (
                <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-slate-900 dark:text-white">{r.title}</span>
                      <span className="text-[10px] font-mono uppercase text-slate-400">({r.resourceType})</span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        r.status === 'PUBLISHED' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}>
                        {r.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Por {r.authorName} · {r.subjectName} · {r.downloadsCount} descargas
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleToggleExFlag(r.id, { isFeatured: !r.isFeatured })}
                      className={`px-2 py-1 rounded-lg font-semibold ${r.isFeatured ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                    >
                      <Star className="w-3 h-3 inline mr-1" /> {r.isFeatured ? 'Destacado' : 'Destacar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleExFlag(r.id, { isOfficial: !r.isOfficial })}
                      className={`px-2 py-1 rounded-lg font-semibold ${r.isOfficial ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-600'}`}
                    >
                      {r.isOfficial ? 'Oficial' : 'Hacer Oficial'}
                    </button>
                    {r.status === 'PUBLISHED' ? (
                      <button
                        type="button"
                        onClick={() => handleModerateExStatus(r.id, 'REMOVED')}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold"
                      >
                        Retirar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleModerateExStatus(r.id, 'PUBLISHED')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold"
                      >
                        Publicar
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-3">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
              Reportes de Recursos ({data?.resourceExchange.reports.length || 0})
            </h3>
            {data?.resourceExchange.reports.length === 0 ? (
              <p className="text-xs text-slate-400">Sin reportes pendientes.</p>
            ) : (
              <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {data?.resourceExchange.reports.map((rep) => (
                  <div key={rep.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800 dark:text-slate-200">{rep.reason}</p>
                      <p className="text-[11px] text-slate-400">{rep.details || 'Sin detalles'} · {rep.status}</p>
                    </div>
                    {rep.status === 'OPEN' && (
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => handleResolveExReport(rep.id, 'RESOLVED')} className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 font-semibold">
                          Resolver
                        </button>
                        <button type="button" onClick={() => handleResolveExReport(rep.id, 'DISMISSED')} className="px-2.5 py-1 rounded bg-slate-100 text-slate-600 font-semibold">
                          Descartar
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6: PORTFOLIO MODERATION */}
      {activeTab === 'PORTFOLIO' && (
        <div className="rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-4">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            Reportes de Portfolios ({data?.portfolios.reports.length || 0})
          </h3>
          {data?.portfolios.reports.length === 0 ? (
            <p className="text-xs text-slate-400 py-2">No hay reportes de portfolios pendientes.</p>
          ) : (
            <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data?.portfolios.reports.map((r) => (
                <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {r.portfolioAlias || 'Portfolio'} · <span className="font-mono text-[10px]">{r.status}</span>
                    </p>
                    <p className="text-slate-500 text-[11px]">Motivo: {r.reason} {r.details ? `— ${r.details}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handlePortfolioRestrict(r.portfolioId, !r.publicRestrictions)}
                      className={`px-2.5 py-1 rounded-lg font-semibold ${
                        r.publicRestrictions ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {r.publicRestrictions ? 'Desbloquear público' : 'Restringir a privado'}
                    </button>
                    {r.status === 'OPEN' && (
                      <>
                        <button type="button" onClick={() => handleResolvePortReport(r.id, 'RESOLVED')} className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 font-semibold">
                          Resolver
                        </button>
                        <button type="button" onClick={() => handleResolvePortReport(r.id, 'DISMISSED')} className="px-2.5 py-1 rounded bg-slate-100 text-slate-600 font-semibold">
                          Descartar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: CREATE / EDIT ADMIN QUIZ */}
      <GlobalModal
        open={showQuizModal}
        onClose={() => setShowQuizModal(false)}
        maxWidthClass="max-w-2xl"
        icon={<BookOpen className="w-5 h-5" />}
        eyebrow="Administración · Quiz Arena"
        title={editingQuizId ? 'Editar Quiz desde Administración' : 'Crear Quiz Oficial'}
        subtitle="Configura preguntas, respuestas correctas y nivel de dificultad."
        isDirty={Boolean(qTitle.trim())}
      >
        <form onSubmit={handleSaveAdminQuiz} className="flex flex-col gap-3">
          <ModalFormField label="Título del quiz" required>
            <input
              type="text"
              value={qTitle}
              onChange={(e) => setQTitle(e.target.value)}
              placeholder="Ej: Repaso Historia Contemporánea"
              className="w-full px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              required
            />
          </ModalFormField>
          <ModalFormField label="Descripción breve">
            <textarea
              rows={2}
              value={qDescription}
              onChange={(e) => setQDescription(e.target.value)}
              placeholder="Descripción breve..."
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-xs text-[var(--ms-text)]"
            />
          </ModalFormField>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <input
              type="text"
              value={qSubject}
              onChange={(e) => setQSubject(e.target.value)}
              placeholder="Asignatura"
              className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]"
            />
            <select
              value={qCategoryId}
              onChange={(e) => setQCategoryId(e.target.value)}
              className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]"
            >
              <option value="">Sin categoría</option>
              {data?.quizArena.categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select value={qDifficulty} onChange={(e) => setQDifficulty(e.target.value)} className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]">
              <option value="EASY">Fácil</option>
              <option value="MEDIUM">Media</option>
              <option value="HARD">Difícil</option>
            </select>
            <select value={qLanguage} onChange={(e) => setQLanguage(e.target.value)} className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]">
              <option value="es">Español</option>
              <option value="ca">Català</option>
              <option value="en">English</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--ms-text)]">
            <input type="checkbox" checked={qIsOfficial} onChange={(e) => setQIsOfficial(e.target.checked)} />
            Marcar como Quiz Oficial de MyStudent
          </label>

          <div className="flex flex-col gap-3 pt-2 border-t ms-hairline">
            {qQuestions.map((q, idx) => (
              <div key={idx} className="rounded-2xl ms-surface-inset p-3.5 flex flex-col gap-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--ms-text)]">Pregunta {idx + 1}</span>
                  <div className="flex items-center gap-2">
                    <select
                      value={q.questionType}
                      onChange={(e) => {
                        const next = [...qQuestions];
                        next[idx] = { ...next[idx], questionType: e.target.value };
                        setQQuestions(next);
                      }}
                      className="px-2 py-1 rounded-lg ms-surface text-[var(--ms-text)]"
                    >
                      {QUESTION_TYPES.map((qt) => (
                        <option key={qt.value} value={qt.value}>{qt.label}</option>
                      ))}
                    </select>
                    {qQuestions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setQQuestions(qQuestions.filter((_, i) => i !== idx))}
                        className="text-rose-500 font-semibold"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                </div>

                <input
                  type="text"
                  value={q.prompt}
                  onChange={(e) => {
                    const next = [...qQuestions];
                    next[idx] = { ...next[idx], prompt: e.target.value };
                    setQQuestions(next);
                  }}
                  placeholder="Enunciado de la pregunta *"
                  className="px-3 py-1.5 rounded-lg ms-surface text-[var(--ms-text)]"
                />

                {q.questionType !== 'TRUE_FALSE' && q.questionType !== 'SHORT_ANSWER' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {q.options.map((opt, oi) => (
                      <input
                        key={oi}
                        type="text"
                        value={opt}
                        onChange={(e) => {
                          const next = [...qQuestions];
                          const opts = [...next[idx].options];
                          opts[oi] = e.target.value;
                          next[idx] = { ...next[idx], options: opts };
                          setQQuestions(next);
                        }}
                        placeholder={`Opción ${oi + 1}`}
                        className="px-2.5 py-1 rounded-lg ms-surface text-[var(--ms-text)]"
                      />
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={q.correctAnswer}
                    onChange={(e) => {
                      const next = [...qQuestions];
                      next[idx] = { ...next[idx], correctAnswer: e.target.value };
                      setQQuestions(next);
                    }}
                    placeholder={
                      q.questionType === 'SHORT_ANSWER'
                        ? 'Respuestas válidas (separadas por coma)'
                        : q.questionType === 'SEQUENCE'
                        ? 'Orden correcto: Opción 1 → Opción 4'
                        : q.questionType === 'TRUE_FALSE'
                        ? 'Verdadero o Falso'
                        : 'Texto exacto de la opción correcta'
                    }
                    className="px-2.5 py-1 rounded-lg border border-emerald-500/40 bg-[var(--ms-surface)] text-[var(--ms-text)]"
                  />
                  <input
                    type="text"
                    value={q.explanation}
                    onChange={(e) => {
                      const next = [...qQuestions];
                      next[idx] = { ...next[idx], explanation: e.target.value };
                      setQQuestions(next);
                    }}
                    placeholder="Explicación didáctica"
                    className="px-2.5 py-1 rounded-lg ms-surface text-[var(--ms-text)]"
                  />
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                setQQuestions([
                  ...qQuestions,
                  {
                    questionType: 'MULTIPLE_CHOICE',
                    prompt: '',
                    options: ['', '', '', ''],
                    correctAnswer: '',
                    explanation: '',
                    timeLimitSec: 20,
                    pointsBase: 800,
                  },
                ])
              }
              className="self-start px-3 py-1.5 rounded-xl ms-surface-inset text-xs font-semibold text-[var(--ms-text)] flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Añadir pregunta
            </button>
          </div>

          <button
            type="submit"
            disabled={savingQuiz}
            className="mt-2 py-2.5 rounded-xl liquid-btn-primary text-white text-sm font-semibold"
          >
            {savingQuiz ? 'Guardando...' : editingQuizId ? 'Guardar Cambios' : 'Publicar Quiz Oficial'}
          </button>
        </form>
      </GlobalModal>

      {/* MODAL: REJECT QUIZ REASON */}
      <GlobalModal
        open={Boolean(rejectQuizId)}
        onClose={() => setRejectQuizId(null)}
        maxWidthClass="max-w-md"
        icon={<AlertTriangle className="w-5 h-5 text-rose-500" />}
        eyebrow="Moderación de quizzes"
        title="Motivo del rechazo o revisión"
      >
        <form onSubmit={handleRejectQuizSubmit} className="flex flex-col gap-3">
          <textarea
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Indica al autor qué debe corregir para aprobar el quiz..."
            className="px-3.5 py-2.5 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            required
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejectQuizId(null)} className="px-3.5 py-2 rounded-xl ms-surface text-xs font-semibold text-[var(--ms-text)]">
              Cancelar
            </button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold">
              Confirmar Rechazo
            </button>
          </div>
        </form>
      </GlobalModal>

      {/* MODAL: CREATE / EDIT SEASON */}
      <GlobalModal
        open={showSeasonModal}
        onClose={() => setShowSeasonModal(false)}
        maxWidthClass="max-w-lg"
        icon={<Sparkles className="w-5 h-5" />}
        eyebrow="Temporadas de MyStudent"
        title={editingSeasonId ? 'Editar Temporada' : 'Nueva Temporada'}
        isDirty={Boolean(sName.trim())}
      >
        <form onSubmit={handleSaveSeason} className="flex flex-col gap-3">
          <ModalFormField label="Nombre de la temporada" required>
            <input
              type="text"
              value={sName}
              onChange={(e) => setSName(e.target.value)}
              placeholder="Ej: Temporada Primavera"
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
              required
            />
          </ModalFormField>
          <ModalFormField label="Descripción y narrativa">
            <textarea
              rows={2}
              value={sDesc}
              onChange={(e) => setSDesc(e.target.value)}
              placeholder="Descripción y narrativa..."
              className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]"
            />
          </ModalFormField>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-[var(--ms-text)]">
              Inicio
              <input type="date" value={sStart} onChange={(e) => setSStart(e.target.value)} className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]" required />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--ms-text)]">
              Fin
              <input type="date" value={sEnd} onChange={(e) => setSEnd(e.target.value)} className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]" required />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <select value={sStatus} onChange={(e) => setSStatus(e.target.value)} className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]">
              <option value="DRAFT">Borrador</option>
              <option value="UPCOMING">Próxima</option>
              <option value="ACTIVE">Activa ahora</option>
              <option value="PAUSED">Pausada</option>
            </select>
            <input type="number" value={sGoal} onChange={(e) => setSGoal(e.target.value)} placeholder="Meta colectiva" className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]" />
            <input type="color" value={sColor} onChange={(e) => setSColor(e.target.value)} className="w-full h-9 rounded-xl cursor-pointer" />
          </div>
          <div className="flex gap-4 text-xs text-[var(--ms-text)]">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={sAutoAct} onChange={(e) => setSAutoAct(e.target.checked)} /> Auto-activar
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={sAutoFin} onChange={(e) => setSAutoFin(e.target.checked)} /> Auto-finalizar
            </label>
          </div>
          <button type="submit" disabled={savingSeason} className="mt-1 py-2.5 rounded-xl liquid-btn-primary text-white text-sm font-semibold">
            {savingSeason ? 'Guardando...' : editingSeasonId ? 'Guardar Temporada' : 'Crear Temporada'}
          </button>
        </form>
      </GlobalModal>

      {/* MODAL: SEASON REWARDS MANAGER */}
      <GlobalModal
        open={Boolean(rewardsSeason)}
        onClose={() => setRewardsSeason(null)}
        maxWidthClass="max-w-lg"
        icon={<Award className="w-5 h-5" />}
        eyebrow="Recompensas de temporada"
        title={rewardsSeason ? `Recompensas: ${rewardsSeason.name}` : 'Recompensas'}
      >
        {rewardsSeason && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              {(rewardsSeason.rewards || []).map((rw: any) => (
                <div key={rw.id} className="rounded-xl ms-surface-inset p-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-[var(--ms-text)]">
                      Nivel {rw.tierLevel}: {rw.title} ({rw.rewardType})
                    </p>
                    <p className="text-[11px] text-[var(--ms-text-muted)] tabular-nums">
                      {rw.requiredPoints} pts · +{rw.coinAmount} Coins · +{rw.xpAmount} XP
                    </p>
                  </div>
                  <button type="button" onClick={() => handleDeleteSeasonReward(rewardsSeason.id, rw.id)} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddSeasonReward} className="rounded-2xl ms-surface p-3.5 flex flex-col gap-2 text-xs">
              <p className="font-bold text-[var(--ms-text)]">Añadir Recompensa</p>
              <div className="grid grid-cols-3 gap-2">
                <input type="number" value={rwTier} onChange={(e) => setRwTier(e.target.value)} placeholder="Nivel" className="px-2.5 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)]" />
                <input type="number" value={rwPoints} onChange={(e) => setRwPoints(e.target.value)} placeholder="Puntos req." className="px-2.5 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)]" />
                <select value={rwType} onChange={(e) => setRwType(e.target.value)} className="px-2.5 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)]">
                  <option value="BADGE">Insignia</option>
                  <option value="FRAME">Marco</option>
                  <option value="TITLE">Título</option>
                  <option value="CARD_BG">Fondo</option>
                </select>
              </div>
              <input type="text" value={rwTitle} onChange={(e) => setRwTitle(e.target.value)} placeholder="Título de la recompensa *" className="px-3 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)]" required />
              <div className="grid grid-cols-3 gap-2">
                <input type="text" value={rwSlug} onChange={(e) => setRwSlug(e.target.value)} placeholder="Slug opcional" className="px-2.5 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)]" />
                <input type="number" value={rwCoins} onChange={(e) => setRwCoins(e.target.value)} placeholder="Coins" className="px-2.5 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)]" />
                <input type="number" value={rwXp} onChange={(e) => setRwXp(e.target.value)} placeholder="XP" className="px-2.5 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)]" />
              </div>
              <button type="submit" className="py-2 rounded-xl liquid-btn-primary text-white font-semibold">
                Añadir Recompensa
              </button>
            </form>
          </div>
        )}
      </GlobalModal>

      {/* MODAL: REVIEW & CONVERT PROPOSAL */}
      <GlobalModal
        open={Boolean(activeProposal)}
        onClose={() => setActiveProposal(null)}
        maxWidthClass="max-w-2xl"
        icon={<Crown className="w-5 h-5" />}
        eyebrow="Propuesta comunitaria de temporada"
        title={activeProposal ? activeProposal.title : 'Propuesta'}
        subtitle={
          activeProposal
            ? `Autor: ${activeProposal.authorName} · Tema: ${activeProposal.themeKey} · Categoría: ${activeProposal.category}`
            : undefined
        }
      >
        {activeProposal && (
          <div className="flex flex-col gap-4">
            <div className="rounded-2xl ms-surface-inset p-4 text-xs">
              <p className="font-semibold text-[var(--ms-text)] leading-relaxed">
                {activeProposal.description || activeProposal.generalIdea}
              </p>
            </div>

            <form onSubmit={handleUpdateProposal} className="flex flex-col gap-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 font-semibold text-[var(--ms-text)]">
                  Estado de revisión
                  <select value={pStatus} onChange={(e) => setPStatus(e.target.value)} className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]">
                    <option value="PENDING">Pendiente</option>
                    <option value="IN_REVIEW">En revisión</option>
                    <option value="NEEDS_CHANGES">Requiere cambios</option>
                    <option value="APPROVED">Aprobada</option>
                    <option value="REJECTED">Rechazada</option>
                    <option value="ARCHIVED">Archivada</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 font-semibold text-[var(--ms-text)]">
                  Motivo rechazo / cambio
                  <input type="text" value={pRejectionReason} onChange={(e) => setPRejectionReason(e.target.value)} className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]" />
                </label>
              </div>
              <textarea rows={2} value={pPublicComment} onChange={(e) => setPPublicComment(e.target.value)} placeholder="Comentario público para el estudiante..." className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]" />
              <textarea rows={2} value={pInternalNotes} onChange={(e) => setPInternalNotes(e.target.value)} placeholder="Notas internas del equipo (no visibles al estudiante)..." className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]" />

              <button type="submit" disabled={processingProposal} className="py-2.5 rounded-xl ms-surface font-semibold text-[var(--ms-text)] hover:border-[var(--ms-electric)]">
                Guardar Moderación
              </button>
            </form>

            {activeProposal.status !== 'CONVERTED' && (
              <div className="rounded-2xl border border-purple-500/30 bg-purple-500/10 p-4 flex flex-col gap-2.5 text-xs">
                <h4 className="font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-purple-500" /> Convertir en Temporada Oficial (+150 XP / +60 Coins al autor)
                </h4>
                <input type="text" value={convertSeasonName} onChange={(e) => setConvertSeasonName(e.target.value)} placeholder="Nombre oficial de la temporada" className="px-3 py-2 rounded-xl ms-surface text-[var(--ms-text)]" />
                <div className="grid grid-cols-3 gap-2">
                  <input type="date" value={convertStart} onChange={(e) => setConvertStart(e.target.value)} className="px-2.5 py-1.5 rounded-lg ms-surface text-[var(--ms-text)]" />
                  <input type="date" value={convertEnd} onChange={(e) => setConvertEnd(e.target.value)} className="px-2.5 py-1.5 rounded-lg ms-surface text-[var(--ms-text)]" />
                  <input type="number" value={convertGoal} onChange={(e) => setConvertGoal(e.target.value)} placeholder="Meta pts" className="px-2.5 py-1.5 rounded-lg ms-surface text-[var(--ms-text)]" />
                </div>
                <label className="flex items-center gap-2 font-semibold text-[var(--ms-text)]">
                  <input type="checkbox" checked={convertActivateNow} onChange={(e) => setConvertActivateNow(e.target.checked)} />
                  Activar inmediatamente como Temporada Actual
                </label>
                <button
                  type="button"
                  disabled={processingProposal}
                  onClick={handleConvertProposal}
                  className="py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Convertir en Temporada Oficial
                </button>
              </div>
            )}
          </div>
        )}
      </GlobalModal>

      {/* MODAL: CREATE / EDIT MISSION */}
      <GlobalModal
        open={showMissionModal}
        onClose={() => setShowMissionModal(false)}
        maxWidthClass="max-w-lg"
        icon={<Target className="w-5 h-5" />}
        eyebrow="Misiones dinámicas"
        title={editingMissionId ? 'Editar Misión Dinámica' : 'Nueva Misión Dinámica'}
        isDirty={Boolean(mTitle.trim())}
      >
        <form onSubmit={handleSaveMission} className="flex flex-col gap-3">
          <ModalFormField label="Título de la misión" required>
            <input type="text" value={mTitle} onChange={(e) => setMTitle(e.target.value)} placeholder="Ej: Racha de estudio semanal" className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]" required />
          </ModalFormField>
          <ModalFormField label="Descripción">
            <input type="text" value={mDesc} onChange={(e) => setMDesc(e.target.value)} placeholder="Descripción" className="w-full px-3.5 py-2 rounded-xl ms-surface-inset text-sm text-[var(--ms-text)]" />
          </ModalFormField>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <select value={mFreq} onChange={(e) => setMFreq(e.target.value)} className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]">
              <option value="DAILY">Diaria</option>
              <option value="WEEKLY">Semanal</option>
              <option value="SEASONAL">Temporada</option>
            </select>
            <select value={mAction} onChange={(e) => setMAction(e.target.value)} className="px-3 py-2 rounded-xl ms-surface-inset text-[var(--ms-text)]">
              {MISSION_ACTION_TYPES.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-4 gap-2 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-[var(--ms-text)]">Meta
              <input type="number" value={mTarget} onChange={(e) => setMTarget(e.target.value)} className="px-2.5 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)] tabular-nums" />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--ms-text)]">XP
              <input type="number" value={mXp} onChange={(e) => setMXp(e.target.value)} className="px-2.5 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)] tabular-nums" />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--ms-text)]">Coins
              <input type="number" value={mCoins} onChange={(e) => setMCoins(e.target.value)} className="px-2.5 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)] tabular-nums" />
            </label>
            <label className="flex flex-col gap-1 font-semibold text-[var(--ms-text)]">Pts Temp.
              <input type="number" value={mSeasonPts} onChange={(e) => setMSeasonPts(e.target.value)} className="px-2.5 py-1.5 rounded-lg ms-surface-inset text-[var(--ms-text)] tabular-nums" />
            </label>
          </div>
          <select value={mSeasonId} onChange={(e) => setMSeasonId(e.target.value)} className="px-3 py-2 rounded-xl ms-surface-inset text-xs text-[var(--ms-text)]">
            <option value="">Sin vincular a temporada</option>
            {data?.seasons.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.status})</option>
            ))}
          </select>
          <button type="submit" disabled={savingMission} className="mt-1 py-2.5 rounded-xl liquid-btn-primary text-white text-sm font-semibold">
            {savingMission ? 'Guardando...' : editingMissionId ? 'Guardar Cambios' : 'Crear Misión'}
          </button>
        </form>
      </GlobalModal>
    </div>
  );
};
