import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BellRing,
  BookOpen,
  Calendar as CalendarIcon,
  CalendarClock,
  Check,
  CheckSquare,
  Clock,
  Edit3,
  FileText,
  Globe2,
  GraduationCap,
  Layers,
  Link2,
  ListChecks,
  Lock,
  MapPin,
  MessageSquare,
  Paperclip,
  Plus,
  Presentation,
  Search,
  Share2,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { apiFetch, uploadFileToServer } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import {
  ModalFormField,
  ModalOptionCard,
} from '../../components/ui/GlobalModalSystem.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import { FocusExpandable, FocusTriggerButton } from '../../components/ui/FocusMode.tsx';
import { ShareResourceModal } from '../../components/ui/ShareResourceModal.tsx';
import { CalendarDatePicker, type CalendarDateIndicator } from '../../components/ui/CalendarDatePicker.tsx';
import { getClassesForDate } from '../../lib/timetableUtils.ts';
import { AcademicAnalytics, type AnalyticsData } from './AcademicAnalytics.tsx';
import { GradingWorkspace } from './GradingWorkspace.tsx';
import { DictionaryView } from '../dictionary/DictionaryView.tsx';
import type {
  AcademicTask,
  AcademicTaskSubtask,
  CalendarCommunityEvent,
  CalendarEvent,
  Exam,
  ExamStatus,
  ExamTopicItem,
  Grade,
  GradeType,
  GradingCategory,
  Note,
  NoteShareItem,
  NoteStudyStatus,
  ScheduleEntry,
  SharedNoteItem,
  Subject,
} from '../../types/mystudent.ts';

function resolveAnchorId(raw?: string): string | null {
  if (raw === 'tasks' || raw === 'exams' || raw === 'agenda') return 'academic-global-agenda';
  if (raw === 'notes') return 'academic-global-notes';
  if (raw === 'grades' || raw === 'overview') return 'academic-global-grades';
  if (raw === 'subjects') return 'academic-subjects-grid';
  return null;
}

const SUBJECT_COLORS = [
  '#2563EB',
  '#0F766E',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#0284C7',
  '#059669',
  '#334155',
];

export function AcademicView({
  initialTab,
  embedded = false,
}: {
  initialTab?: string;
  embedded?: boolean;
}) {
  const { refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [agendaFilter, setAgendaFilter] = useState<'ALL' | 'TASKS' | 'EXAMS'>(
    initialTab === 'exams' ? 'EXAMS' : initialTab === 'tasks' ? 'TASKS' : 'ALL'
  );
  const [loading, setLoading] = useState(true);

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [tasks, setTasks] = useState<AcademicTask[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [communityEvents, setCommunityEvents] = useState<CalendarCommunityEvent[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [sharedNotes, setSharedNotes] = useState<SharedNoteItem[]>([]);
  const [noteScopeTab, setNoteScopeTab] = useState<'mine' | 'shared'>('mine');
  const [grades, setGrades] = useState<Grade[]>([]);
  const [overallAvg, setOverallAvg] = useState<number | null>(null);
  const [bySubjectAvg, setBySubjectAvg] = useState<
    Array<{ subject: Subject; count: number; averageOnTen: number | null }>
  >([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);

  // Filters
  const [taskStatusFilter, setTaskStatusFilter] = useState<string>('ALL');
  const [taskSubjectFilter, setTaskSubjectFilter] = useState<string>('ALL');
  const [noteSearch, setNoteSearch] = useState('');
  const [noteCategoryFilter, setNoteCategoryFilter] = useState('ALL');
  const [noteSubjectFilter, setNoteSubjectFilter] = useState('ALL');
  const [noteStatusFilter, setNoteStatusFilter] = useState<'ALL' | NoteStudyStatus>('ALL');

  // Note Sharing Modal
  const [shareNoteModal, setShareNoteModal] = useState<Note | null>(null);
  const [shareNoteLinkModal, setShareNoteLinkModal] = useState<Note | null>(null);
  const [noteSharesList, setNoteSharesList] = useState<NoteShareItem[]>([]);
  const [shareTargetType, setShareTargetType] = useState<'USER' | 'GROUP' | 'CLASS'>('USER');
  const [shareTargetId, setShareTargetId] = useState('');
  const [sharePermission, setSharePermission] = useState<'READ_ONLY' | 'DOWNLOAD'>('READ_ONLY');
  const [shareCandidates, setShareCandidates] = useState<{
    friends: Array<{ id: string; name: string }>;
    groups: Array<{ id: string; name: string }>;
    classes: Array<{ id: string; name: string }>;
  }>({ friends: [], groups: [], classes: [] });

  // Modals
  const [subjectModal, setSubjectModal] = useState<{ open: boolean; editing: Subject | null }>({
    open: false,
    editing: null,
  });
  const [taskModal, setTaskModal] = useState<{ open: boolean; editing: AcademicTask | null }>({
    open: false,
    editing: null,
  });
  const [examModal, setExamModal] = useState<{ open: boolean; editing: Exam | null }>({
    open: false,
    editing: null,
  });
  const [noteModal, setNoteModal] = useState<{ open: boolean; editing: Note | null }>({
    open: false,
    editing: null,
  });
  const [gradeModal, setGradeModal] = useState(false);
  const [dictionaryModal, setDictionaryModal] = useState<{
    open: boolean;
    target: 'noteModal' | 'detailNote' | null;
  }>({ open: false, target: null });

  // Interactive Detail State & All-in-One Subject Panel
  const [detailSubject, setDetailSubject] = useState<Subject | null>(null);
  const [subjectTopicDraft, setSubjectTopicDraft] = useState('');
  const [savingSubjectTopics, setSavingSubjectTopics] = useState(false);
  const pendingSubjectWorkspaceIdRef = useRef<string | null>(null);

  const [detailTask, setDetailTask] = useState<AcademicTask | null>(null);
  const [detailTaskNewSubtask, setDetailTaskNewSubtask] = useState('');

  const [detailExam, setDetailExam] = useState<Exam | null>(null);
  const [updatingExamPrep, setUpdatingExamPrep] = useState(false);
  const [examRecordGradeOpen, setExamRecordGradeOpen] = useState(false);
  const [examGradeScore, setExamGradeScore] = useState('');
  const [examGradeMax, setExamGradeMax] = useState('10');
  const [examGradeComment, setExamGradeComment] = useState('');
  const [savingExamGrade, setSavingExamGrade] = useState(false);

  const [detailNote, setDetailNote] = useState<Note | null>(null);
  const [detailNoteContentDraft, setDetailNoteContentDraft] = useState('');
  const [detailNoteSummaryDraft, setDetailNoteSummaryDraft] = useState('');
  const [detailNoteSaveState, setDetailNoteSaveState] = useState<'IDLE' | 'SAVING' | 'SAVED' | 'ERROR'>('IDLE');
  const noteAutosaveTimerRef = useRef<number | null>(null);

  // Form states
  const [subjName, setSubjName] = useState('');
  const [subjColor, setSubjColor] = useState(SUBJECT_COLORS[0]);
  const [subjTeacher, setSubjTeacher] = useState('');
  const [subjClassroom, setSubjClassroom] = useState('');
  const [subjDesc, setSubjDesc] = useState('');
  const [subjTopics, setSubjTopics] = useState<string[]>([]);
  const [subjTopicInput, setSubjTopicInput] = useState('');
  const [knownTeachers, setKnownTeachers] = useState<string[]>([]);
  const [teacherSearch, setTeacherSearch] = useState('');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskSubjId, setTaskSubjId] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskPriority, setTaskPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [taskStatus, setTaskStatus] = useState<'PENDING' | 'IN_PROGRESS' | 'COMPLETED'>('PENDING');
  const [taskSubtasks, setTaskSubtasks] = useState<AcademicTaskSubtask[]>([]);
  const [taskSubtaskInput, setTaskSubtaskInput] = useState('');

  const [examTitle, setExamTitle] = useState('');
  const [examSubjId, setExamSubjId] = useState('');
  const [examDate, setExamDate] = useState('');
  const [examTime, setExamTime] = useState('');
  const [examSyllabus, setExamSyllabus] = useState('');
  const [examDesc, setExamDesc] = useState('');
  const [examPrep, setExamPrep] = useState<'NOT_STARTED' | 'IN_PROGRESS' | 'READY'>('NOT_STARTED');
  const [examTopics, setExamTopics] = useState<ExamTopicItem[]>([]);
  const [examTopicInput, setExamTopicInput] = useState('');

  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteSummary, setNoteSummary] = useState('');
  const [noteStudyStatus, setNoteStudyStatus] = useState<NoteStudyStatus>('RAW');
  const [noteCategory, setNoteCategory] = useState('Resumen');
  const [noteSubjId, setNoteSubjId] = useState('');
  const [noteAttachUrl, setNoteAttachUrl] = useState<string | null>(null);
  const [noteAttachName, setNoteAttachName] = useState<string | null>(null);
  const [uploadingNoteFile, setUploadingNoteFile] = useState(false);

  const [gradeSubjId, setGradeSubjId] = useState('');
  const [gradeName, setGradeName] = useState('');
  const [gradeScore, setGradeScore] = useState('');
  const [gradeMax, setGradeMax] = useState('10');
  const [gradeDate, setGradeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [gradeComment, setGradeComment] = useState('');
  const [gradeTerm, setGradeTerm] = useState<1 | 2 | 3>(1);
  const [gradeCategoryId, setGradeCategoryId] = useState('');
  const [gradeType, setGradeType] = useState<GradeType>('NUMERIC');
  const [gradeLabel, setGradeLabel] = useState('Apto');
  const [gradeCountsAvg, setGradeCountsAvg] = useState(true);
  const [gradeFamilyPubType, setGradeFamilyPubType] = useState<'IMMEDIATE' | 'SCHEDULED' | 'MANUAL'>('IMMEDIATE');
  const [gradeFamilyPubAt, setGradeFamilyPubAt] = useState('');
  const [gradingCategories, setGradingCategories] = useState<GradingCategory[]>([]);

  const [examStartTime, setExamStartTime] = useState('');
  const [examEndTime, setExamEndTime] = useState('');
  const [examTerm, setExamTerm] = useState<1 | 2 | 3>(1);
  const [examStatus, setExamStatus] = useState<ExamStatus>('UPCOMING');
  const [examObservations, setExamObservations] = useState('');

  const [scheduleEntries, setScheduleEntries] = useState<ScheduleEntry[]>([]);
  const [alternatingEnabled, setAlternatingEnabled] = useState(false);
  const [scheduleWeekAStart, setScheduleWeekAStart] = useState<string | null>(null);

  const scrollToSection = useCallback((anchorId: string | null) => {
    if (!anchorId) return;
    window.setTimeout(() => {
      document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }, []);

  useEffect(() => {
    if (initialTab === 'exams') setAgendaFilter('EXAMS');
    else if (initialTab === 'tasks') setAgendaFilter('TASKS');
    else setAgendaFilter('ALL');
  }, [initialTab]);

  const loadAll = useCallback(async () => {
    try {
      const [subRes, taskRes, examRes, calRes, noteRes, sharedRes, gradeRes, anRes, teachersRes, schedRes, gradingOvRes] = await Promise.all([
        apiFetch<{ subjects: Subject[] }>('/api/academic/subjects'),
        apiFetch<{ tasks: AcademicTask[] }>('/api/academic/tasks'),
        apiFetch<{ exams: Exam[] }>('/api/academic/exams'),
        apiFetch<{ events: CalendarEvent[]; communityEvents?: CalendarCommunityEvent[] }>(
          '/api/academic/calendar'
        ),
        apiFetch<{ notes: Note[] }>('/api/academic/notes'),
        apiFetch<{ sharedNotes: SharedNoteItem[] }>('/api/academic/notes/shared-with-me').catch(
          () => ({ sharedNotes: [] })
        ),
        apiFetch<{
          grades: Grade[];
          overallAverage: number | null;
          bySubject: Array<{ subject: Subject; count: number; averageOnTen: number | null }>;
        }>('/api/academic/grades'),
        apiFetch<AnalyticsData>('/api/academic/analytics'),
        apiFetch<{ teachers: string[] }>('/api/academic/subjects/teachers').catch(() => ({ teachers: [] })),
        apiFetch<{ entries: ScheduleEntry[]; alternatingEnabled?: boolean; weekAStart?: string | null }>('/api/schedule').catch(
          (): { entries: ScheduleEntry[]; alternatingEnabled?: boolean; weekAStart?: string | null } => ({
            entries: [],
            alternatingEnabled: false,
            weekAStart: null,
          })
        ),
        apiFetch<{ subjectsOverview?: Array<{ categories: GradingCategory[] }> }>('/api/academic/grading/overview').catch(() => ({ subjectsOverview: [] })),
      ]);
      setSubjects(subRes.subjects);
      setDetailSubject((prev) =>
        prev ? subRes.subjects.find((s) => s.id === prev.id) || null : null
      );
      if (pendingSubjectWorkspaceIdRef.current) {
        const target = subRes.subjects.find((s) => s.id === pendingSubjectWorkspaceIdRef.current);
        if (target) {
          setDetailSubject(target);
          pendingSubjectWorkspaceIdRef.current = null;
        }
      }
      setTasks(taskRes.tasks);
      setExams(examRes.exams);
      setEvents(calRes.events);
      setCommunityEvents(calRes.communityEvents || []);
      setNotes(noteRes.notes);
      setSharedNotes(sharedRes.sharedNotes);
      setGrades(gradeRes.grades);
      setOverallAvg(gradeRes.overallAverage);
      setBySubjectAvg(gradeRes.bySubject);
      setAnalytics(anRes);
      setScheduleEntries(schedRes.entries || []);
      setAlternatingEnabled(Boolean(schedRes.alternatingEnabled));
      setScheduleWeekAStart(schedRes.weekAStart || null);
      const allCats = (gradingOvRes.subjectsOverview || []).flatMap((ov) => ov.categories || []);
      setGradingCategories(allCats);

      // Merge unique teachers from both endpoint and loaded subjects
      const combinedTeachers = new Set<string>(teachersRes.teachers || []);
      for (const s of subRes.subjects) {
        if (s.teacher && s.teacher.trim()) combinedTeachers.add(s.teacher.trim());
      }
      setKnownTeachers(Array.from(combinedTeachers).sort((a, b) => a.localeCompare(b, 'es')));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al cargar módulo académico.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onRefresh = () => {
      void loadAll();
    };
    window.addEventListener('mystudent:academic-refresh', onRefresh);
    return () => window.removeEventListener('mystudent:academic-refresh', onRefresh);
  }, [loadAll]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const gradeMap = useMemo(() => new Map(grades.map((g) => [g.id, g])), [grades]);

  const dateIndicators = useMemo(() => {
    const ind: Record<string, CalendarDateIndicator> = {};
    const mark = (iso: string | null | undefined, key: keyof CalendarDateIndicator) => {
      if (!iso) return;
      const dt = new Date(iso);
      if (isNaN(dt.getTime())) return;
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const d = String(dt.getDate()).padStart(2, '0');
      const dateStr = `${y}-${m}-${d}`;
      if (!ind[dateStr]) ind[dateStr] = {};
      ind[dateStr][key] = true;
    };
    for (const ex of exams) mark(ex.examDate, 'exam');
    for (const t of tasks) mark(t.dueDate, 'task');
    for (const ev of events) mark(ev.startAt, 'event');
    return ind;
  }, [exams, tasks, events]);

  const examDayClasses = useMemo(
    () =>
      getClassesForDate({
        entries: scheduleEntries,
        dateStr: examDate,
        alternatingEnabled,
        weekAStart: scheduleWeekAStart,
      }),
    [scheduleEntries, examDate, alternatingEnabled, scheduleWeekAStart]
  );

  const taskDayClasses = useMemo(
    () =>
      getClassesForDate({
        entries: scheduleEntries,
        dateStr: taskDueDate,
        alternatingEnabled,
        weekAStart: scheduleWeekAStart,
      }),
    [scheduleEntries, taskDueDate, alternatingEnabled, scheduleWeekAStart]
  );

  const availableGradeCategories = useMemo(
    () =>
      gradingCategories.filter(
        (c) => c.subjectId === gradeSubjId && c.term === gradeTerm
      ),
    [gradingCategories, gradeSubjId, gradeTerm]
  );

  const openNewGradeModal = useCallback(
    (presetSubjectId?: string, presetTerm?: 1 | 2 | 3) => {
      const targetSubj = presetSubjectId || subjects[0]?.id || '';
      if (!targetSubj) {
        showToast('Crea primero al menos una asignatura.', 'info');
        return;
      }
      setGradeSubjId(targetSubj);
      setGradeTerm(presetTerm || 1);
      setGradeCategoryId('');
      setGradeType('NUMERIC');
      setGradeLabel('Apto');
      setGradeCountsAvg(true);
      setGradeScore('');
      setGradeMax('10');
      setGradeName('');
      setGradeComment('');
      setGradeDate(new Date().toISOString().slice(0, 10));
      setGradeFamilyPubType('IMMEDIATE');
      setGradeFamilyPubAt('');
      setGradeModal(true);
    },
    [subjects, showToast]
  );

  const openNoteDetail = (n: Note) => {
    if (noteAutosaveTimerRef.current) {
      window.clearTimeout(noteAutosaveTimerRef.current);
      noteAutosaveTimerRef.current = null;
    }
    setDetailNote(n);
    setDetailNoteContentDraft(n.content || '');
    setDetailNoteSummaryDraft(n.summary || '');
    setDetailNoteSaveState('IDLE');
  };

  useEffect(() => {
    return () => {
      if (noteAutosaveTimerRef.current) window.clearTimeout(noteAutosaveTimerRef.current);
    };
  }, []);

  const applyAcademicLaunch = useCallback(
    (payload: { subTab?: string; action?: 'create'; subjectId?: string } | null | undefined) => {
      if (!payload) return;
      const targetTab = payload.subTab;
      if (targetTab === 'calendar') {
        window.dispatchEvent(new CustomEvent('mystudent:navigate', { detail: 'calendar' }));
        return;
      }
      if (targetTab === 'exams') setAgendaFilter('EXAMS');
      else if (targetTab === 'tasks') setAgendaFilter('TASKS');
      else setAgendaFilter('ALL');

      if (payload.action === 'create') {
        setDetailSubject(null);
        if (targetTab === 'notes') openNoteForm(null, payload.subjectId);
        else if (targetTab === 'tasks') openTaskForm(null, payload.subjectId);
        else if (targetTab === 'exams') openExamForm(null, payload.subjectId);
        else if (targetTab === 'subjects') openSubjectForm(null);
        else if (targetTab === 'grades') {
          setGradeSubjId(payload.subjectId || subjects[0]?.id || '');
          setGradeModal(true);
        }
      } else if (payload.subjectId) {
        const found = subjects.find((s) => s.id === payload.subjectId);
        if (found) {
          setDetailSubject(found);
        } else {
          pendingSubjectWorkspaceIdRef.current = payload.subjectId;
        }
      } else {
        setDetailSubject(null);
        scrollToSection(resolveAnchorId(targetTab));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [subjects, scrollToSection]
  );

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('mystudent_academic_launch');
      if (raw) {
        sessionStorage.removeItem('mystudent_academic_launch');
        const parsed = JSON.parse(raw) as {
          subTab?: string;
          action?: 'create';
          subjectId?: string;
          ts?: number;
        };
        if (!parsed.ts || Date.now() - parsed.ts < 15000) {
          applyAcademicLaunch(parsed);
        }
      }
    } catch {
      // ignore storage issues
    }
    const onLaunch = (e: Event) => {
      const custom = e as CustomEvent<{ subTab?: string; action?: 'create'; subjectId?: string }>;
      try {
        sessionStorage.removeItem('mystudent_academic_launch');
      } catch {
        // ignore
      }
      applyAcademicLaunch(custom.detail);
    };
    window.addEventListener('mystudent:academic-launch', onLaunch);
    return () => window.removeEventListener('mystudent:academic-launch', onLaunch);
  }, [applyAcademicLaunch]);

  // ========== SUBJECTS HANDLERS ==========
  const openSubjectForm = (editing: Subject | null = null) => {
    setSubjName(editing?.name || '');
    setSubjColor(editing?.color || SUBJECT_COLORS[0]);
    setSubjTeacher(editing?.teacher || '');
    setSubjClassroom(editing?.classroom || '');
    setSubjDesc(editing?.description || '');
    setSubjTopics(Array.isArray(editing?.topicsJson) ? editing.topicsJson : []);
    setSubjTopicInput('');
    setTeacherSearch('');
    setSubjectModal({ open: true, editing });
  };

  const submitSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        name: subjName.trim(),
        color: subjColor,
        teacher: subjTeacher.trim(),
        classroom: subjClassroom.trim(),
        description: subjDesc.trim(),
        topicsJson: subjTopics,
      };
      if (subjectModal.editing) {
        await apiFetch(`/api/academic/subjects/${subjectModal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Asignatura actualizada y sincronizada en el horario.', 'success');
      } else {
        await apiFetch('/api/academic/subjects', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Asignatura creada.', 'success');
      }
      setSubjectModal({ open: false, editing: null });
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la asignatura.', 'error');
    }
  };

  const updateSubjectTopicsDirect = async (subj: Subject, nextTopics: string[]) => {
    setSavingSubjectTopics(true);
    try {
      const res = await apiFetch<{ subject: Subject }>(`/api/academic/subjects/${subj.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ topicsJson: nextTopics }),
      });
      const updated = { ...subj, ...res.subject, topicsJson: nextTopics };
      setDetailSubject(updated);
      setSubjects((prev) => prev.map((s) => (s.id === subj.id ? updated : s)));
    } catch {
      showToast('No se pudo actualizar el temario de la asignatura.', 'error');
    } finally {
      setSavingSubjectTopics(false);
    }
  };

  const deleteSubject = async (id: string) => {
    try {
      await apiFetch(`/api/academic/subjects/${id}`, { method: 'DELETE' });
      showToast('Asignatura eliminada.', 'info');
      if (detailSubject?.id === id) setDetailSubject(null);
      loadAll();
    } catch {
      showToast('No se pudo eliminar la asignatura.', 'error');
    }
  };

  // ========== TASKS HANDLERS ==========
  const openTaskForm = (editing: AcademicTask | null = null, presetSubjectId?: string) => {
    setTaskTitle(editing?.title || '');
    setTaskDesc(editing?.description || '');
    setTaskSubjId(editing?.subjectId ?? presetSubjectId ?? '');
    setTaskDueDate(editing?.dueDate ? editing.dueDate.slice(0, 10) : '');
    setTaskPriority(editing?.priority || 'MEDIUM');
    setTaskStatus(editing?.status || 'PENDING');
    setTaskSubtasks(Array.isArray(editing?.subtasksJson) ? editing.subtasksJson : []);
    setTaskSubtaskInput('');
    setTaskModal({ open: true, editing });
  };

  const submitTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        title: taskTitle,
        description: taskDesc,
        subjectId: taskSubjId || null,
        dueDate: taskDueDate ? new Date(`${taskDueDate}T23:59:00`).toISOString() : null,
        priority: taskPriority,
        status: taskStatus,
        subtasksJson: taskSubtasks,
      };
      if (taskModal.editing) {
        const res = await apiFetch<{ reward?: { xpAdded: number } | null }>(
          `/api/academic/tasks/${taskModal.editing.id}`,
          { method: 'PATCH', body: JSON.stringify(payload) }
        );
        if (res.reward?.xpAdded) {
          showToast(`Tarea completada (+${res.reward.xpAdded} XP)`, 'success');
          refreshProfile();
        } else {
          showToast('Tarea actualizada.', 'success');
        }
      } else {
        const res = await apiFetch<{ reward?: { xpAdded: number } | null }>(
          '/api/academic/tasks',
          { method: 'POST', body: JSON.stringify(payload) }
        );
        if (res.reward?.xpAdded) {
          showToast(`Tarea completada (+${res.reward.xpAdded} XP)`, 'success');
          refreshProfile();
        } else {
          showToast('Tarea creada.', 'success');
        }
      }
      setTaskModal({ open: false, editing: null });
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la tarea.', 'error');
    }
  };

  const updateTaskSubtasksDirect = async (task: AcademicTask, nextSubtasks: AcademicTaskSubtask[]) => {
    const optimistic = { ...task, subtasksJson: nextSubtasks };
    setDetailTask(optimistic);
    setTasks((prev) => prev.map((t) => (t.id === task.id ? optimistic : t)));
    try {
      await apiFetch(`/api/academic/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ subtasksJson: nextSubtasks }),
      });
    } catch {
      showToast('No se pudieron guardar las subtareas.', 'error');
      loadAll();
    }
  };

  const quickUpdateTaskStatus = async (
    task: AcademicTask,
    nextStatus: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'
  ) => {
    try {
      const res = await apiFetch<{ reward?: { xpAdded: number } | null }>(
        `/api/academic/tasks/${task.id}`,
        { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) }
      );
      if (detailTask?.id === task.id) {
        setDetailTask({ ...task, status: nextStatus });
      }
      if (res.reward?.xpAdded) {
        showToast(`¡Tarea completada! +${res.reward.xpAdded} XP`, 'success');
        refreshProfile();
      } else {
        showToast('Estado de tarea actualizado.', 'success');
      }
      loadAll();
    } catch {
      showToast('No se pudo actualizar la tarea.', 'error');
    }
  };

  const toggleTaskComplete = async (task: AcademicTask) => {
    const nextStatus = task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    await quickUpdateTaskStatus(task, nextStatus);
  };

  const deleteTask = async (id: string) => {
    try {
      await apiFetch(`/api/academic/tasks/${id}`, { method: 'DELETE' });
      showToast('Tarea eliminada.', 'info');
      loadAll();
    } catch {
      showToast('No se pudo eliminar.', 'error');
    }
  };

  const createQuickTaskReminder = async (task: AcademicTask) => {
    if (!task.dueDate) {
      showToast('Añade primero una fecha límite a esta tarea para programar un aviso.', 'info');
      return;
    }
    try {
      await apiFetch('/api/reminders', {
        method: 'POST',
        body: JSON.stringify({
          reminderType: 'TASK',
          targetId: task.id,
          subjectId: task.subjectId,
          title: task.title,
          targetAt: task.dueDate,
          offsetMinutes: 1440,
          frequency: 'ONCE',
        }),
      });
      showToast('Recordatorio creado (1 día antes de la entrega).', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el recordatorio.', 'error');
    }
  };

  const createQuickExamReminder = async (exam: Exam) => {
    try {
      const dt = new Date(exam.examDate);
      if (exam.examTime && /^\d{2}:\d{2}/.test(exam.examTime)) {
        const [hh, mm] = exam.examTime.split(':').map(Number);
        dt.setHours(hh, mm, 0, 0);
      }
      await apiFetch('/api/reminders', {
        method: 'POST',
        body: JSON.stringify({
          reminderType: 'EXAM',
          targetId: exam.id,
          subjectId: exam.subjectId,
          title: exam.title,
          targetAt: dt.toISOString(),
          offsetMinutes: 1440,
          frequency: 'ONCE',
        }),
      });
      showToast('Recordatorio creado (1 día antes del examen).', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el recordatorio.', 'error');
    }
  };

  // ========== EXAMS HANDLERS ==========
  const openExamForm = (editing: Exam | null = null, presetSubjectId?: string) => {
    setExamTitle(editing?.title || '');
    setExamSubjId(editing?.subjectId ?? presetSubjectId ?? '');
    setExamDate(editing?.examDate ? editing.examDate.slice(0, 10) : '');
    const start = editing?.startTime || editing?.examTime || '';
    setExamTime(start);
    setExamStartTime(start);
    setExamEndTime(editing?.endTime || '');
    setExamTerm((editing?.term as 1 | 2 | 3) || 1);
    setExamStatus((editing?.status as ExamStatus) || (editing?.linkedGradeId ? 'GRADED' : 'UPCOMING'));
    setExamObservations(editing?.observations || '');
    setExamSyllabus(editing?.syllabus || '');
    setExamDesc(editing?.description || '');
    setExamPrep(editing?.prepStatus || 'NOT_STARTED');
    setExamTopics(Array.isArray(editing?.topicsJson) ? editing.topicsJson : []);
    setExamTopicInput('');
    setExamModal({ open: true, editing });
  };

  const submitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examDate) {
      showToast('Selecciona la fecha del examen.', 'error');
      return;
    }
    try {
      const effectiveStart = examStartTime || examTime || null;
      const payload = {
        title: examTitle,
        subjectId: examSubjId || null,
        examDate: new Date(`${examDate}T${effectiveStart || '09:00'}:00`).toISOString(),
        examTime: effectiveStart,
        startTime: effectiveStart,
        endTime: examEndTime || null,
        term: examTerm,
        status: examStatus,
        observations: examObservations,
        syllabus: examSyllabus,
        description: examDesc,
        prepStatus: examPrep,
        topicsJson: examTopics,
      };
      if (examModal.editing) {
        await apiFetch(`/api/academic/exams/${examModal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Examen actualizado.', 'success');
      } else {
        await apiFetch('/api/academic/exams', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Examen registrado.', 'success');
      }
      setExamModal({ open: false, editing: null });
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el examen.', 'error');
    }
  };

  const deleteExam = async (id: string) => {
    try {
      await apiFetch(`/api/academic/exams/${id}`, { method: 'DELETE' });
      showToast('Examen eliminado.', 'info');
      if (detailExam?.id === id) setDetailExam(null);
      loadAll();
    } catch {
      showToast('No se pudo eliminar el examen.', 'error');
    }
  };

  const quickUpdateExamPrep = async (
    exam: Exam,
    nextPrep: 'NOT_STARTED' | 'IN_PROGRESS' | 'READY'
  ) => {
    setUpdatingExamPrep(true);
    try {
      await apiFetch(`/api/academic/exams/${exam.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ prepStatus: nextPrep }),
      });
      setDetailExam({ ...exam, prepStatus: nextPrep });
      showToast('Estado de preparación actualizado.', 'success');
      loadAll();
    } catch {
      showToast('No se pudo actualizar el estado.', 'error');
    } finally {
      setUpdatingExamPrep(false);
    }
  };

  const updateExamTopicsDirect = async (exam: Exam, nextTopics: ExamTopicItem[]) => {
    const optimistic = { ...exam, topicsJson: nextTopics };
    setDetailExam(optimistic);
    setExams((prev) => prev.map((ex) => (ex.id === exam.id ? optimistic : ex)));
    try {
      await apiFetch(`/api/academic/exams/${exam.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ topicsJson: nextTopics }),
      });
    } catch {
      showToast('No se pudo guardar la lista de repaso del examen.', 'error');
      loadAll();
    }
  };

  const handleRecordExamGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailExam) return;
    setSavingExamGrade(true);
    try {
      const res = await apiFetch<{ grade: Grade; exam?: Exam; reward?: { xpAdded: number } | null }>(
        `/api/academic/exams/${detailExam.id}/record-grade`,
        {
          method: 'POST',
          body: JSON.stringify({
            score: Number(examGradeScore),
            maxScore: Number(examGradeMax || 10),
            comment: examGradeComment.trim(),
          }),
        }
      );
      if (res.reward?.xpAdded) {
        showToast(`Nota del examen registrada (+${res.reward.xpAdded} XP)`, 'success');
        refreshProfile();
      } else {
        showToast('Nota del examen registrada y vinculada.', 'success');
      }
      setDetailExam({
        ...detailExam,
        prepStatus: 'READY',
        linkedGradeId: res.grade.id,
      });
      setExamRecordGradeOpen(false);
      setExamGradeScore('');
      setExamGradeComment('');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo registrar la calificación.', 'error');
    } finally {
      setSavingExamGrade(false);
    }
  };

  // ========== NOTES HANDLERS ==========
  const openNoteForm = (editing: Note | null = null, presetSubjectId?: string) => {
    setNoteTitle(editing?.title || '');
    setNoteContent(editing?.content || '');
    setNoteSummary(editing?.summary || '');
    setNoteStudyStatus(editing?.studyStatus || 'RAW');
    setNoteCategory(editing?.category || 'Resumen');
    setNoteSubjId(editing?.subjectId ?? presetSubjectId ?? '');
    setNoteAttachUrl(editing?.attachmentUrl || null);
    setNoteAttachName(editing?.attachmentName || null);
    setNoteModal({ open: true, editing });
  };

  const scheduleDetailNoteAutosave = (
    noteId: string,
    nextContent: string,
    nextSummary: string
  ) => {
    if (noteAutosaveTimerRef.current) {
      window.clearTimeout(noteAutosaveTimerRef.current);
    }
    setDetailNoteSaveState('SAVING');
    noteAutosaveTimerRef.current = window.setTimeout(async () => {
      try {
        await apiFetch(`/api/academic/notes/${noteId}`, {
          method: 'PATCH',
          body: JSON.stringify({ content: nextContent, summary: nextSummary }),
        });
        setNotes((prev) =>
          prev.map((n) =>
            n.id === noteId ? { ...n, content: nextContent, summary: nextSummary } : n
          )
        );
        setDetailNote((prev) =>
          prev && prev.id === noteId
            ? { ...prev, content: nextContent, summary: nextSummary }
            : prev
        );
        setDetailNoteSaveState('SAVED');
      } catch {
        setDetailNoteSaveState('ERROR');
      }
    }, 700);
  };

  const quickUpdateNoteStudyStatus = async (note: Note, nextStatus: NoteStudyStatus) => {
    setDetailNote({ ...note, studyStatus: nextStatus });
    setNotes((prev) => prev.map((n) => (n.id === note.id ? { ...n, studyStatus: nextStatus } : n)));
    try {
      await apiFetch(`/api/academic/notes/${note.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ studyStatus: nextStatus }),
      });
    } catch {
      showToast('No se pudo actualizar el estado del apunte.', 'error');
      loadAll();
    }
  };

  const handleNoteFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingNoteFile(true);
    try {
      const res = await uploadFileToServer(file, 'notes');
      setNoteAttachUrl(res.url);
      setNoteAttachName(res.fileName);
      showToast('Archivo adjuntado.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo adjuntar el archivo.', 'error');
    } finally {
      setUploadingNoteFile(false);
    }
  };

  const submitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        title: noteTitle,
        content: noteContent,
        summary: noteSummary,
        studyStatus: noteStudyStatus,
        category: noteCategory,
        subjectId: noteSubjId || null,
        attachmentUrl: noteAttachUrl,
        attachmentName: noteAttachName,
      };
      if (noteModal.editing) {
        await apiFetch(`/api/academic/notes/${noteModal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Apunte actualizado.', 'success');
      } else {
        const res = await apiFetch<{ reward?: { xpAdded: number } | null }>(
          '/api/academic/notes',
          { method: 'POST', body: JSON.stringify(payload) }
        );
        if (res.reward?.xpAdded) {
          showToast(`Apunte guardado (+${res.reward.xpAdded} XP)`, 'success');
          refreshProfile();
        } else {
          showToast('Apunte guardado.', 'success');
        }
      }
      setNoteModal({ open: false, editing: null });
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el apunte.', 'error');
    }
  };

  const deleteNote = async (id: string) => {
    try {
      await apiFetch(`/api/academic/notes/${id}`, { method: 'DELETE' });
      showToast('Apunte eliminado.', 'info');
      loadAll();
    } catch {
      showToast('No se pudo eliminar.', 'error');
    }
  };

  const openShareNote = async (note: Note) => {
    setShareNoteModal(note);
    try {
      const [sharesRes, friendsRes, groupsRes, classesRes] = await Promise.all([
        apiFetch<{ shares: NoteShareItem[] }>(`/api/academic/notes/${note.id}/shares`),
        apiFetch<{ friends: Array<{ user: { id: string; displayName: string } | null }> }>(
          '/api/social/friends'
        ).catch(() => ({ friends: [] })),
        apiFetch<{ groups: Array<{ id: string; name: string }> }>('/api/social/groups').catch(
          () => ({ groups: [] })
        ),
        apiFetch<{ classes: Array<{ id: string; name: string }> }>('/api/classes').catch(() => ({
          classes: [],
        })),
      ]);
      setNoteSharesList(sharesRes.shares);
      const friendOpts = friendsRes.friends
        .map((f) => f.user)
        .filter((u): u is { id: string; displayName: string } => Boolean(u))
        .map((u) => ({ id: u.id, name: u.displayName }));
      const groupOpts = groupsRes.groups.map((g) => ({ id: g.id, name: g.name }));
      const classOpts = classesRes.classes.map((c) => ({ id: c.id, name: c.name }));
      setShareCandidates({ friends: friendOpts, groups: groupOpts, classes: classOpts });

      if (friendOpts.length > 0) {
        setShareTargetType('USER');
        setShareTargetId(friendOpts[0].id);
      } else if (groupOpts.length > 0) {
        setShareTargetType('GROUP');
        setShareTargetId(groupOpts[0].id);
      } else if (classOpts.length > 0) {
        setShareTargetType('CLASS');
        setShareTargetId(classOpts[0].id);
      } else {
        setShareTargetId('');
      }
    } catch {
      showToast('No se pudieron cargar las opciones de compartición.', 'error');
    }
  };

  const addNoteShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareNoteModal || !shareTargetId) return;
    try {
      await apiFetch(`/api/academic/notes/${shareNoteModal.id}/shares`, {
        method: 'POST',
        body: JSON.stringify({
          shareTargetType,
          targetId: shareTargetId,
          permission: sharePermission,
        }),
      });
      showToast('Apunte compartido correctamente.', 'success');
      const sharesRes = await apiFetch<{ shares: NoteShareItem[] }>(
        `/api/academic/notes/${shareNoteModal.id}/shares`
      );
      setNoteSharesList(sharesRes.shares);
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo compartir.', 'error');
    }
  };

  const revokeNoteShare = async (shareId: string) => {
    if (!shareNoteModal) return;
    try {
      await apiFetch(`/api/academic/notes/${shareNoteModal.id}/shares/${shareId}`, {
        method: 'DELETE',
      });
      showToast('Acceso revocado.', 'info');
      setNoteSharesList((prev) => prev.filter((s) => s.id !== shareId));
      loadAll();
    } catch {
      showToast('No se pudo revocar el acceso.', 'error');
    }
  };

  // ========== GRADES HANDLERS ==========
  const submitGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const numericScore =
        gradeType === 'NUMERIC'
          ? Number(gradeScore)
          : gradeType === 'PASS_FAIL'
          ? gradeLabel === 'Apto'
            ? 10
            : 0
          : gradeLabel === 'Sobresaliente'
          ? 9.5
          : gradeLabel === 'Notable'
          ? 8
          : gradeLabel === 'Bien'
          ? 6.5
          : gradeLabel === 'Suficiente'
          ? 5
          : 3;
      const numericMax = gradeType === 'NUMERIC' ? Number(gradeMax || 10) : 10;

      const res = await apiFetch<{ reward?: { xpAdded: number } | null }>('/api/academic/grades', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: gradeSubjId,
          assessmentName: gradeName,
          score: numericScore,
          maxScore: numericMax,
          gradedAt: new Date(`${gradeDate}T12:00:00`).toISOString(),
          comment: gradeComment,
          term: gradeTerm,
          categoryId: gradeCategoryId || null,
          gradeType,
          gradeLabel: gradeType === 'NUMERIC' ? null : gradeLabel,
          countsTowardAverage: gradeCountsAvg,
          publication: {
            publicationType: gradeFamilyPubType,
            scheduledAt:
              gradeFamilyPubType === 'SCHEDULED' && gradeFamilyPubAt
                ? new Date(gradeFamilyPubAt).toISOString()
                : null,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid',
          },
        }),
      });
      if (res.reward?.xpAdded) {
        showToast(`Calificación registrada (+${res.reward.xpAdded} XP)`, 'success');
        refreshProfile();
      } else {
        showToast('Calificación registrada.', 'success');
      }
      setGradeModal(false);
      setGradeName('');
      setGradeScore('');
      setGradeComment('');
      setGradeFamilyPubType('IMMEDIATE');
      setGradeFamilyPubAt('');
      loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo registrar la nota.', 'error');
    }
  };

  const deleteGrade = async (id: string) => {
    try {
      await apiFetch(`/api/academic/grades/${id}`, { method: 'DELETE' });
      showToast('Calificación eliminada.', 'info');
      loadAll();
    } catch {
      showToast('No se pudo eliminar la nota.', 'error');
    }
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (taskStatusFilter !== 'ALL' && t.status !== taskStatusFilter) return false;
      if (taskSubjectFilter !== 'ALL' && t.subjectId !== taskSubjectFilter) return false;
      return true;
    });
  }, [tasks, taskStatusFilter, taskSubjectFilter]);

  const noteCategories = useMemo(
    () => Array.from(new Set(notes.map((n) => n.category))),
    [notes]
  );

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return notes.filter((n) => {
      if (noteCategoryFilter !== 'ALL' && n.category !== noteCategoryFilter) return false;
      if (noteSubjectFilter !== 'ALL') {
        if (noteSubjectFilter === 'GENERAL' && n.subjectId) return false;
        if (noteSubjectFilter !== 'GENERAL' && n.subjectId !== noteSubjectFilter) return false;
      }
      if (noteStatusFilter !== 'ALL' && (n.studyStatus || 'RAW') !== noteStatusFilter) {
        return false;
      }
      if (
        q &&
        !n.title.toLowerCase().includes(q) &&
        !n.content.toLowerCase().includes(q) &&
        !(n.summary || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [notes, noteSearch, noteCategoryFilter, noteSubjectFilter, noteStatusFilter]);

  if (loading) return <LoadingState rows={5} />;

  const pendingTasksTotal = tasks.filter((t) => t.status !== 'COMPLETED').length;
  const upcomingExamsTotal = exams.filter(
    (ex) =>
      ex.status !== 'CANCELLED' &&
      (ex.effectiveStatus === 'UPCOMING' ||
        new Date(ex.examDate).setHours(0, 0, 0, 0) >= new Date().setHours(0, 0, 0, 0))
  ).length;

  const renderExamStatusPill = (ex: Exam) => {
    const st = ex.effectiveStatus || ex.status || (ex.linkedGradeId ? 'GRADED' : 'UPCOMING');
    if (st === 'PENDING_GRADE') {
      return (
        <span className="inline-flex items-center rounded-md bg-amber-100 dark:bg-amber-950/60 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
          Pendiente de nota
        </span>
      );
    }
    if (st === 'GRADED') {
      return (
        <span className="inline-flex items-center rounded-md bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-200">
          Evaluado
        </span>
      );
    }
    if (st === 'CANCELLED') {
      return (
        <span className="inline-flex items-center rounded-md bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
          No realizado
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-md bg-blue-100 dark:bg-blue-950/60 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">
        Próximo
      </span>
    );
  };

  return (
    <div className="space-y-8">
      {!embedded && (
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Módulo Académico
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Entra en cualquier asignatura para ver todo su espacio junto o gestiona tu agenda global.
          </p>
        </div>
      )}

      {/* ==================== ALL-IN-ONE UNIFIED SUBJECT PANEL ==================== */}
      {detailSubject ? (() => {
        const sTasks = tasks.filter((t) => t.subjectId === detailSubject.id);
        const sExams = exams.filter((e) => e.subjectId === detailSubject.id);
        const sNotes = notes.filter((n) => n.subjectId === detailSubject.id);
        const sGrades = grades.filter((g) => g.subjectId === detailSubject.id);
        const sAvg = bySubjectAvg.find((b) => b.subject.id === detailSubject.id);
        const topicsList = detailSubject.topicsJson || [];
        const sPendingTasks = sTasks.filter((t) => t.status !== 'COMPLETED').length;

        const launchSubjectAI = (
          tool: 'chat' | 'whiteboard' | 'flashcards' | 'assessments' | 'study_plan',
          prompt: string
        ) => {
          window.dispatchEvent(
            new CustomEvent('mystudent:navigate', {
              detail: {
                route: 'ai',
                aiTool: tool,
                subjectId: detailSubject.id,
                aiPrompt: prompt,
              },
            })
          );
        };

        return (
          <div className="space-y-6">
            {/* Top Bar: Back + Quick Subject Switcher + Edit */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDetailSubject(null)}
                  className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Todas las asignaturas</span>
                </button>

                {subjects.length > 1 && (
                  <Select
                    value={detailSubject.id}
                    onChange={(val) => {
                      const next = subjects.find((s) => s.id === val);
                      if (next) {
                        setDetailSubject(next);
                        setSubjectTopicDraft('');
                      }
                    }}
                    options={subjects.map((s) => ({ value: s.id, label: s.name }))}
                    className="min-w-[190px]"
                  />
                )}
              </div>

              <button
                type="button"
                onClick={() => openSubjectForm(detailSubject)}
                className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Editar asignatura</span>
              </button>
            </div>

            {/* Hero Subject Card + Integrated AI Studio Bar */}
            <section
              className="ms-surface rounded-3xl overflow-hidden"
              style={{
                backgroundImage: `radial-gradient(600px 240px at 100% 0%, ${detailSubject.color}18, transparent 70%)`,
              }}
            >
              <div className="h-1.5 w-full" style={{ backgroundColor: detailSubject.color }} />
              <div className="p-5 sm:p-7 space-y-6">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: detailSubject.color }}
                      />
                      <span>
                        {[
                          detailSubject.teacher ? `Prof. ${detailSubject.teacher}` : 'Sin profesor asignado',
                          detailSubject.classroom ? `Aula ${detailSubject.classroom}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {detailSubject.name}
                    </h2>
                    {detailSubject.description && (
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                        {detailSubject.description}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
                    <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-4 py-3">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Media</p>
                      <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {sAvg?.averageOnTen !== null && sAvg?.averageOnTen !== undefined
                          ? `${sAvg.averageOnTen}/10`
                          : '—'}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-4 py-3">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Deberes</p>
                      <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {sPendingTasks} pend.
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-4 py-3">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Exámenes</p>
                      <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {sExams.length}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 px-4 py-3">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Apuntes</p>
                      <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {sNotes.length}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Scoped MyStudent AI Toolbar for this Subject */}
                <div className="pt-4 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      launchSubjectAI(
                        'chat',
                        `Ayúdame a estudiar y resolver dudas de ${detailSubject.name}${
                          topicsList.length > 0 ? `. Temario: ${topicsList.join(', ')}` : ''
                        }`
                      )
                    }
                    className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold text-white whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Tutor IA de {detailSubject.name}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      launchSubjectAI(
                        'whiteboard',
                        `Explica visualmente en pizarra los conceptos clave de ${detailSubject.name}${
                          topicsList.length > 0 ? `: ${topicsList.join(', ')}` : ''
                        }`
                      )
                    }
                    className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Presentation className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Pizarra IA</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      launchSubjectAI(
                        'flashcards',
                        `Genera un mazo de 8 flashcards activas de ${detailSubject.name}${
                          topicsList.length > 0 ? ` sobre ${topicsList.join(', ')}` : ''
                        }`
                      )
                    }
                    className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Layers className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Flashcards IA</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      launchSubjectAI(
                        'assessments',
                        `Prepara un test interactivo de repaso de ${detailSubject.name}${
                          topicsList.length > 0 ? `. Temas: ${topicsList.join(', ')}` : ''
                        }`
                      )
                    }
                    className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <GraduationCap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Test de repaso</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      launchSubjectAI(
                        'study_plan',
                        `Diseña un plan de estudio semanal para ${detailSubject.name}${
                          sExams.length > 0 ? ` teniendo en cuenta mis ${sExams.length} exámenes próximos` : ''
                        }`
                      )
                    }
                    className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <CalendarIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Plan de estudio</span>
                  </button>
                </div>
              </div>
            </section>

            {/* ROW 1: TEMARIO + EVALUACIONES DE LA ASIGNATURA */}
            <div className="space-y-6">
              <section className="ms-surface rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <ListChecks className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>Temario ({topicsList.length})</span>
                    </h3>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={subjectTopicDraft}
                      onChange={(e) => setSubjectTopicDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const clean = subjectTopicDraft.trim();
                          if (clean && !topicsList.includes(clean)) {
                            setSubjectTopicDraft('');
                            void updateSubjectTopicsDirect(detailSubject, [...topicsList, clean]);
                          }
                        }
                      }}
                      placeholder="Añadir tema o unidad didáctica..."
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-950 px-3.5 py-2 text-xs min-h-[40px]"
                    />
                    <button
                      type="button"
                      disabled={savingSubjectTopics || !subjectTopicDraft.trim()}
                      onClick={() => {
                        const clean = subjectTopicDraft.trim();
                        if (clean && !topicsList.includes(clean)) {
                          setSubjectTopicDraft('');
                          void updateSubjectTopicsDirect(detailSubject, [...topicsList, clean]);
                        }
                      }}
                      className="rounded-xl bg-blue-600 px-4 py-2 min-h-[40px] text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                    >
                      Añadir tema
                    </button>
                  </div>

                  {topicsList.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                      Añade las unidades del temario para repasar tema por tema con MyStudent AI.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                      {topicsList.map((tp, idx) => (
                        <div key={`${tp}-${idx}`} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono text-xs font-semibold tabular-nums text-slate-400 shrink-0">
                              {String(idx + 1).padStart(2, '0')}.
                            </span>
                            <span className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                              {tp}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                launchSubjectAI(
                                  'whiteboard',
                                  `Explica en pizarra paso a paso el tema "${tp}" de ${detailSubject.name}`
                                )
                              }
                              className="rounded-lg px-2.5 py-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap"
                            >
                              Pizarra
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                launchSubjectAI(
                                  'assessments',
                                  `Hazme un test de práctica de 5 preguntas sobre "${tp}" (${detailSubject.name})`
                                )
                              }
                              className="rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              Test
                            </button>
                            <button
                              type="button"
                              disabled={savingSubjectTopics}
                              aria-label={`Quitar tema ${tp}`}
                              onClick={() =>
                                void updateSubjectTopicsDirect(
                                  detailSubject,
                                  topicsList.filter((_, i) => i !== idx)
                                )
                              }
                              className="rounded-lg p-1 text-slate-400 hover:text-red-500"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              <GradingWorkspace
                subjects={subjects}
                grades={grades}
                fixedSubjectId={detailSubject.id}
                onOpenNewGrade={openNewGradeModal}
                onDataChanged={loadAll}
              />
            </div>

            {/* ROW 2: DEBERES + EXÁMENES DE LA ASIGNATURA */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <section className="lg:col-span-6 ms-surface rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Deberes y tareas ({sTasks.length})</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => openTaskForm(null, detailSubject.id)}
                    className="ms-surface-inset inline-flex items-center gap-1 rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nueva tarea</span>
                  </button>
                </div>

                {sTasks.length === 0 ? (
                  <EmptyState
                    icon={<CheckSquare className="w-5 h-5" />}
                    title={`Sin tareas en ${detailSubject.name}`}
                    description="Añade entregas o ejercicios de esta asignatura."
                    actionLabel="Crear tarea"
                    onAction={() => openTaskForm(null, detailSubject.id)}
                  />
                ) : (
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                    {sTasks.map((t) => {
                      const subtasks = t.subtasksJson || [];
                      const doneSubtasks = subtasks.filter((st) => st.done).length;
                      return (
                        <div
                          key={t.id}
                          onClick={() => {
                            setDetailTask(t);
                            setDetailTaskNewSubtask('');
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDetailTask(t);
                              setDetailTaskNewSubtask('');
                            }
                          }}
                          className="py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-blue-50/40 dark:hover:bg-slate-800/40 rounded-xl px-2 -mx-2 transition-colors"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void toggleTaskComplete(t);
                              }}
                              aria-label={t.status === 'COMPLETED' ? 'Marcar pendiente' : 'Completar tarea'}
                              className={`mt-0.5 h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                t.status === 'COMPLETED'
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-300 dark:border-slate-600 hover:border-blue-600'
                              }`}
                            >
                              {t.status === 'COMPLETED' && <Check className="w-3.5 h-3.5" />}
                            </button>
                            <div className="min-w-0">
                              <p
                                className={`text-sm font-medium truncate notranslate ${
                                  t.status === 'COMPLETED'
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900 dark:text-white'
                                }`}
                                translate="no"
                              >
                                {t.title}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {t.dueDate
                                  ? `Entrega ${new Date(t.dueDate).toLocaleDateString('es-ES')}`
                                  : 'Sin fecha límite'}
                                {' · '}
                                {t.priority === 'HIGH' ? 'Alta' : t.priority === 'LOW' ? 'Baja' : 'Media'}
                                {subtasks.length > 0 ? ` · ${doneSubtasks}/${subtasks.length} pasos` : ''}
                              </p>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {t.status !== 'COMPLETED' && t.dueDate && (
                              <button
                                type="button"
                                onClick={() => createQuickTaskReminder(t)}
                                title="Recordar 1 día antes"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-blue-600"
                              >
                                <BellRing className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openTaskForm(t)}
                              aria-label="Editar tarea"
                              className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteTask(t.id)}
                              aria-label="Eliminar tarea"
                              className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="lg:col-span-6 ms-surface rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Exámenes ({sExams.length})</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => openExamForm(null, detailSubject.id)}
                    className="ms-surface-inset inline-flex items-center gap-1 rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nuevo examen</span>
                  </button>
                </div>

                {sExams.length === 0 ? (
                  <EmptyState
                    icon={<Clock className="w-5 h-5" />}
                    title={`Sin exámenes en ${detailSubject.name}`}
                    description="Programa fechas de examen y controla el temario que llevas preparado."
                    actionLabel="Añadir examen"
                    onAction={() => openExamForm(null, detailSubject.id)}
                  />
                ) : (
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                    {sExams.map((ex) => {
                      const linkedGrade = ex.linkedGradeId ? gradeMap.get(ex.linkedGradeId) : null;
                      return (
                        <div
                          key={ex.id}
                          onClick={() => {
                            setDetailExam(ex);
                            setExamRecordGradeOpen(false);
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDetailExam(ex);
                              setExamRecordGradeOpen(false);
                            }
                          }}
                          className="py-3 space-y-1.5 cursor-pointer hover:bg-blue-50/40 dark:hover:bg-slate-800/40 rounded-xl px-2 -mx-2 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                                  {ex.title}
                                </p>
                                {renderExamStatusPill(ex)}
                              </div>
                              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                                {new Date(ex.examDate).toLocaleDateString('es-ES')}
                                {ex.startTime || ex.examTime
                                  ? ` · ${ex.startTime || ex.examTime}${ex.endTime ? `–${ex.endTime}` : ''}`
                                  : ''}
                                {ex.term ? ` · Eval. ${ex.term}` : ''} ·{' '}
                                {ex.prepStatus === 'READY'
                                  ? 'Preparado'
                                  : ex.prepStatus === 'IN_PROGRESS'
                                  ? 'Repasando'
                                  : 'Sin empezar'}
                                {linkedGrade ? ` · Nota ${linkedGrade.score}/${linkedGrade.maxScore}` : ''}
                              </p>
                            </div>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  launchSubjectAI(
                                    'assessments',
                                    `${ex.title}${ex.syllabus ? ` — Temario: ${ex.syllabus}` : ''}`
                                  )
                                }
                                className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap"
                              >
                                Preparar IA
                              </button>
                              <button
                                type="button"
                                onClick={() => openExamForm(ex)}
                                aria-label="Editar examen"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteExam(ex.id)}
                                aria-label="Eliminar examen"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {ex.syllabus && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                              Temario: {ex.syllabus}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* ROW 3: APUNTES Y MATERIALES DE LA ASIGNATURA */}
            <section className="ms-surface rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Apuntes y materiales ({sNotes.length})</span>
                </h3>
                <button
                  type="button"
                  onClick={() => openNoteForm(null, detailSubject.id)}
                  className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold text-white whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nuevo apunte</span>
                </button>
              </div>

              {sNotes.length === 0 ? (
                <EmptyState
                  icon={<FileText className="w-5 h-5" />}
                  title={`Sin apuntes en ${detailSubject.name}`}
                  description="Crea apuntes de esta asignatura o guárdalos desde el Diario de clase para usarlos con MyStudent AI."
                  actionLabel="Crear apunte"
                  onAction={() => openNoteForm(null, detailSubject.id)}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {sNotes.map((n) => (
                    <article
                      key={n.id}
                      onClick={() => openNoteDetail(n)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openNoteDetail(n);
                        }
                      }}
                      className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/75 p-4 flex flex-col justify-between gap-3 cursor-pointer liquid-card-interactive"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1 notranslate" translate="no">
                            {n.title}
                          </h4>
                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => openShareNote(n)}
                              title="Compartir apunte"
                              className="rounded-lg p-1 text-slate-400 hover:text-blue-600"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openNoteForm(n)}
                              title="Editar apunte"
                              className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteNote(n.id)}
                              title="Eliminar apunte"
                              className="rounded-lg p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {n.category} ·{' '}
                          {n.studyStatus === 'MASTERED'
                            ? 'Dominado'
                            : n.studyStatus === 'REVIEWED'
                            ? 'Repasado'
                            : 'Borrador'}
                        </p>

                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3 whitespace-pre-wrap leading-relaxed">
                          {n.summary || n.content || 'Sin contenido aún.'}
                        </p>
                      </div>

                      <div
                        className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent('mystudent:navigate', {
                                detail: {
                                  route: 'ai',
                                  aiTool: 'summarize',
                                  subjectId: detailSubject.id,
                                  aiNoteId: n.id,
                                  aiPrompt: `${n.title}\n\n${n.content || ''}`.slice(0, 4000),
                                },
                              })
                            )
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Resumir / Flashcards IA</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openNoteDetail(n)}
                          className="text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
                        >
                          Abrir
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        );
      })() : (
        /* ==================== SUBJECT-FIRST OVERVIEW (ZERO INNER TABS) ==================== */
        <div className="space-y-8">
          {/* Quick Actions & Overview KPIs */}
          <section className="ms-surface rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Tus asignaturas y espacio académico
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Pulsa cualquier asignatura para abrir todo su temario, tareas, exámenes, apuntes y tutor IA en un solo panel.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openSubjectForm(null)}
                  className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 min-h-[40px] text-xs font-semibold text-white whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nueva asignatura</span>
                </button>
                <button
                  type="button"
                  onClick={() => openTaskForm(null)}
                  className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Tarea</span>
                </button>
                <button
                  type="button"
                  onClick={() => openExamForm(null)}
                  className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-600" />
                  <span>Examen</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNoteForm(null)}
                  className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-blue-600" />
                  <span>Apunte</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDictionaryModal({ open: true, target: null })}
                  className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 min-h-[40px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Globe2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Diccionario</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => scrollToSection('academic-subjects-grid')}
                className="text-left rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-4 hover:border-blue-400/60 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Asignaturas</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {subjects.length}
                </p>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('academic-global-agenda')}
                className="text-left rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-4 hover:border-blue-400/60 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Deberes pendientes</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {pendingTasksTotal}
                </p>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('academic-global-agenda')}
                className="text-left rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-4 hover:border-blue-400/60 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Próximos exámenes</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {upcomingExamsTotal}
                </p>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('academic-global-grades')}
                className="text-left rounded-2xl bg-white/75 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-4 hover:border-blue-400/60 transition-colors"
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Media general</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {overallAvg !== null ? `${overallAvg}/10` : '—'}
                </p>
              </button>
            </div>
          </section>

          {/* PRIMARY GRID: ALL SUBJECTS */}
          <section id="academic-subjects-grid" className="space-y-4">
            {subjects.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="w-5 h-5" />}
                title="Aún no has creado asignaturas"
                description="Añade tus materias del curso para abrir cada asignatura como un espacio completo con temario, tareas, apuntes, exámenes e IA."
                actionLabel="Crear primera asignatura"
                onAction={() => openSubjectForm(null)}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {subjects.map((subj) => {
                  const relTasks = tasks.filter((t) => t.subjectId === subj.id);
                  const pendingSubjTasks = relTasks.filter((t) => t.status !== 'COMPLETED').length;
                  const relExams = exams.filter((e) => e.subjectId === subj.id);
                  const relNotes = notes.filter((n) => n.subjectId === subj.id);
                  const avgEntry = bySubjectAvg.find((b) => b.subject.id === subj.id);
                  const topicCount = subj.topicsJson?.length || 0;
                  const metaLine = [
                    subj.teacher ? `Prof. ${subj.teacher}` : '',
                    subj.classroom ? `Aula ${subj.classroom}` : '',
                    topicCount > 0 ? `${topicCount} temas` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <div
                      key={subj.id}
                      onClick={() => {
                        setDetailSubject(subj);
                        setSubjectTopicDraft('');
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setDetailSubject(subj);
                          setSubjectTopicDraft('');
                        }
                      }}
                      className="ms-surface liquid-card-interactive rounded-3xl overflow-hidden flex flex-col justify-between cursor-pointer group"
                      style={{
                        backgroundImage: `radial-gradient(320px 140px at 100% 0%, ${subj.color}14, transparent 70%)`,
                      }}
                    >
                      <div className="h-1.5 w-full" style={{ backgroundColor: subj.color }} />
                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="h-3 w-3 rounded-full shrink-0"
                                style={{ backgroundColor: subj.color }}
                              />
                              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                                {subj.name}
                              </h3>
                            </div>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => openSubjectForm(subj)}
                                aria-label="Editar asignatura"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteSubject(subj.id)}
                                aria-label="Eliminar asignatura"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {metaLine && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {metaLine}
                            </p>
                          )}

                          {subj.description && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                              {subj.description}
                            </p>
                          )}
                        </div>

                        <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                          <div className="text-slate-500 dark:text-slate-400 tabular-nums truncate">
                            {pendingSubjTasks > 0 ? `${pendingSubjTasks} pend.` : `${relTasks.length} tareas`}
                            {' · '}
                            {relExams.length} exám.
                            {' · '}
                            {relNotes.length} apuntes
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {avgEntry?.averageOnTen !== null && avgEntry?.averageOnTen !== undefined && (
                              <span className="font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                                {avgEntry.averageOnTen}/10
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 group-hover:translate-x-0.5 transition-transform">
                              <span>Abrir</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* GLOBAL AGENDA: DEBERES Y EXÁMENES */}
          <section id="academic-global-agenda" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Agenda global de deberes y exámenes
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Vista unificada de todas tus entregas y próximas evaluaciones.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl ms-surface-inset">
                  {(
                    [
                      ['ALL', 'Todo'],
                      ['TASKS', `Deberes (${tasks.length})`],
                      ['EXAMS', `Exámenes (${exams.length})`],
                    ] as const
                  ).map(([fk, flabel]) => (
                    <button
                      key={fk}
                      type="button"
                      onClick={() => setAgendaFilter(fk)}
                      className={`px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap tabular-nums ${
                        agendaFilter === fk
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {flabel}
                    </button>
                  ))}
                </div>

                {agendaFilter !== 'EXAMS' && (
                  <>
                    <Select
                      value={taskStatusFilter}
                      onChange={setTaskStatusFilter}
                      options={[
                        { value: 'ALL', label: 'Todos los estados' },
                        { value: 'PENDING', label: 'Pendientes' },
                        { value: 'IN_PROGRESS', label: 'En progreso' },
                        { value: 'COMPLETED', label: 'Completadas' },
                      ]}
                      className="min-w-[165px]"
                    />
                    <Select
                      value={taskSubjectFilter}
                      onChange={setTaskSubjectFilter}
                      options={[
                        { value: 'ALL', label: 'Todas las asignaturas' },
                        ...subjects.map((s) => ({ value: s.id, label: s.name })),
                      ]}
                      className="min-w-[180px]"
                    />
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {agendaFilter !== 'EXAMS' && (
                <div className={agendaFilter === 'ALL' ? 'lg:col-span-6 space-y-3' : 'lg:col-span-12 space-y-3'}>
                  {filteredTasks.length === 0 ? (
                    <EmptyState
                      icon={<Check className="w-5 h-5" />}
                      title="No hay tareas que mostrar"
                      description="Todavía no has añadido deberes o no coinciden con los filtros seleccionados."
                      actionLabel="Crear tarea"
                      onAction={() => openTaskForm(null)}
                    />
                  ) : (
                    <div className="ms-surface rounded-2xl divide-y divide-slate-200/70 dark:divide-slate-800">
                      {filteredTasks.map((t) => {
                        const subj = t.subjectId ? subjectMap.get(t.subjectId) : null;
                        const subtasks = t.subtasksJson || [];
                        const doneSubtasks = subtasks.filter((st) => st.done).length;
                        return (
                          <div
                            key={t.id}
                            onClick={() => {
                              setDetailTask(t);
                              setDetailTaskNewSubtask('');
                            }}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setDetailTask(t);
                                setDetailTaskNewSubtask('');
                              }
                            }}
                            className="p-4 flex items-center justify-between gap-4 cursor-pointer hover:bg-blue-50/35 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void toggleTaskComplete(t);
                                }}
                                aria-label={t.status === 'COMPLETED' ? 'Marcar pendiente' : 'Completar tarea'}
                                className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-md border transition-colors shrink-0 ${
                                  t.status === 'COMPLETED'
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-slate-300 dark:border-slate-600 hover:border-blue-600'
                                }`}
                              >
                                {t.status === 'COMPLETED' && <Check className="w-3.5 h-3.5" />}
                              </button>
                              <div className="min-w-0">
                                <p
                                  className={`text-sm font-medium notranslate ${
                                    t.status === 'COMPLETED'
                                      ? 'line-through text-slate-400'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                  translate="no"
                                >
                                  {t.title}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                  <span className={subj?.name ? 'notranslate' : ''} translate={subj?.name ? 'no' : undefined}>{subj?.name || 'General'}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {t.priority === 'HIGH' ? 'Alta' : t.priority === 'LOW' ? 'Baja' : 'Media'}
                                  </span>
                                  {subtasks.length > 0 && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                                        {doneSubtasks}/{subtasks.length} pasos
                                      </span>
                                    </>
                                  )}
                                  {t.dueDate && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums">
                                        {new Date(t.dueDate).toLocaleDateString('es-ES')}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {t.status !== 'COMPLETED' && t.dueDate && (
                                <button
                                  type="button"
                                  onClick={() => createQuickTaskReminder(t)}
                                  title="Recordar 1 día antes"
                                  className="rounded-lg p-1.5 text-slate-400 hover:text-blue-600"
                                >
                                  <BellRing className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openTaskForm(t)}
                                aria-label="Editar tarea"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteTask(t.id)}
                                aria-label="Eliminar tarea"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {agendaFilter !== 'TASKS' && (
                <div className={agendaFilter === 'ALL' ? 'lg:col-span-6 space-y-3' : 'lg:col-span-12 space-y-3'}>
                  {exams.length === 0 ? (
                    <EmptyState
                      icon={<Clock className="w-5 h-5" />}
                      title="No tienes exámenes registrados"
                      description="Registra tus fechas de examen y temario para prepararlos con la IA."
                      actionLabel="Añadir examen"
                      onAction={() => openExamForm(null)}
                    />
                  ) : (
                    <div className="ms-surface rounded-2xl divide-y divide-slate-200/70 dark:divide-slate-800">
                      {exams.map((ex) => {
                        const subj = ex.subjectId ? subjectMap.get(ex.subjectId) : null;
                        const linkedGrade = ex.linkedGradeId ? gradeMap.get(ex.linkedGradeId) : null;
                        return (
                          <div
                            key={ex.id}
                            onClick={() => {
                              setDetailExam(ex);
                              setExamRecordGradeOpen(false);
                            }}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setDetailExam(ex);
                                setExamRecordGradeOpen(false);
                              }
                            }}
                            className="p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-blue-50/35 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate notranslate" translate="no">
                                  {ex.title}
                                </p>
                                {renderExamStatusPill(ex)}
                              </div>
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                <span className={subj?.name ? 'notranslate' : ''} translate={subj?.name ? 'no' : undefined}>{subj?.name || 'General'}</span> · {new Date(ex.examDate).toLocaleDateString('es-ES')}
                                {ex.startTime || ex.examTime
                                  ? ` · ${ex.startTime || ex.examTime}${ex.endTime ? `–${ex.endTime}` : ''}`
                                  : ''}
                                {ex.term ? ` · Eval. ${ex.term}` : ''} ·{' '}
                                {ex.prepStatus === 'READY'
                                  ? 'Preparado'
                                  : ex.prepStatus === 'IN_PROGRESS'
                                  ? 'Repasando'
                                  : 'Sin empezar'}
                                {linkedGrade ? ` · Nota ${linkedGrade.score}/${linkedGrade.maxScore}` : ''}
                              </p>
                            </div>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  window.dispatchEvent(
                                    new CustomEvent('mystudent:navigate', {
                                      detail: {
                                        route: 'ai',
                                        aiTool: 'assessments',
                                        subjectId: ex.subjectId || null,
                                        aiPrompt: `${ex.title}${ex.syllabus ? ` — Temario: ${ex.syllabus}` : ''}`,
                                      },
                                    })
                                  )
                                }
                                className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap"
                              >
                                Preparar IA
                              </button>
                              <button
                                type="button"
                                onClick={() => createQuickExamReminder(ex)}
                                title="Recordar 1 día antes"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-blue-600"
                              >
                                <BellRing className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openExamForm(ex)}
                                aria-label="Editar examen"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteExam(ex.id)}
                                aria-label="Eliminar examen"
                                className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* BIBLIOTECA DE APUNTES */}
          <section id="academic-global-notes" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Biblioteca de apuntes
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Apuntes personales, registros de clase y documentos compartidos contigo.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl ms-surface-inset">
                  <button
                    type="button"
                    onClick={() => setNoteScopeTab('mine')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                      noteScopeTab === 'mine'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Mis apuntes ({notes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteScopeTab('shared')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                      noteScopeTab === 'shared'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Compartidos ({sharedNotes.length})
                  </button>
                </div>

                {noteScopeTab === 'mine' && (
                  <button
                    type="button"
                    onClick={() => openNoteForm(null)}
                    className="liquid-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nuevo apunte</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDictionaryModal({ open: true, target: null })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Globe2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Diccionario</span>
                </button>
              </div>
            </div>

            {noteScopeTab === 'mine' ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={noteSearch}
                      onChange={(e) => setNoteSearch(e.target.value)}
                      placeholder="Buscar apuntes..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
                    />
                  </div>
                  <Select
                    value={noteSubjectFilter}
                    onChange={setNoteSubjectFilter}
                    options={[
                      { value: 'ALL', label: 'Todas las asignaturas' },
                      { value: 'GENERAL', label: 'General' },
                      ...subjects.map((s) => ({ value: s.id, label: s.name })),
                    ]}
                    className="min-w-[175px]"
                  />
                  <Select
                    value={noteCategoryFilter}
                    onChange={setNoteCategoryFilter}
                    options={[
                      { value: 'ALL', label: 'Todas las categorías' },
                      ...noteCategories.map((c) => ({ value: c, label: c })),
                    ]}
                    className="min-w-[175px]"
                  />
                  <Select
                    value={noteStatusFilter}
                    onChange={(val) => setNoteStatusFilter(val as 'ALL' | NoteStudyStatus)}
                    options={[
                      { value: 'ALL', label: 'Todos los estados' },
                      { value: 'RAW', label: 'Borrador' },
                      { value: 'REVIEWED', label: 'Repasado' },
                      { value: 'MASTERED', label: 'Dominado' },
                    ]}
                    className="min-w-[160px]"
                  />
                </div>

                {filteredNotes.length === 0 ? (
                  <EmptyState
                    icon={<FileText className="w-5 h-5" />}
                    title="No tienes apuntes guardados"
                    description="Crea apuntes organizados por asignatura y categoría o adjunta documentos de apoyo."
                    actionLabel="Crear primer apunte"
                    onAction={() => openNoteForm(null)}
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredNotes.map((n) => {
                      const subj = n.subjectId ? subjectMap.get(n.subjectId) : null;
                      const isShared = n.visibility === 'SHARED' || (n.shareCount || 0) > 0;
                      const st = n.studyStatus || 'RAW';
                      const stLabel =
                        st === 'MASTERED' ? 'Dominado' : st === 'REVIEWED' ? 'Repasado' : 'Borrador';
                      return (
                        <article
                          key={n.id}
                          onClick={() => openNoteDetail(n)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openNoteDetail(n);
                            }
                          }}
                          className="ms-surface liquid-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-base font-semibold text-slate-900 dark:text-white notranslate" translate="no">
                                {n.title}
                              </h3>
                              <div
                                className="flex items-center gap-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => openShareNote(n)}
                                  title="Compartir apunte"
                                  className={`rounded-lg p-1.5 ${
                                    isShared
                                      ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/30'
                                      : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <Share2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openNoteForm(n)}
                                  aria-label="Editar apunte"
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteNote(n.id)}
                                  aria-label="Eliminar apunte"
                                  className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                              <span className={subj?.name ? 'notranslate' : ''} translate={subj?.name ? 'no' : undefined}>{subj?.name || 'General'}</span> · {n.category} · {stLabel} ·{' '}
                              {isShared ? `Compartido (${n.shareCount || 1})` : 'Privado'}
                            </p>
                            {n.summary && (
                              <p className="mt-2 text-xs font-medium text-blue-700 dark:text-blue-300 line-clamp-2 notranslate" translate="no">
                                {n.summary}
                              </p>
                            )}
                            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap line-clamp-3 notranslate" translate="no">
                              {n.content}
                            </p>
                          </div>
                          <div
                            className="flex items-center justify-between gap-2 pt-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {n.attachmentUrl ? (
                              <a
                                href={n.attachmentUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline min-w-0"
                              >
                                <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{n.attachmentName || 'Adjunto'}</span>
                              </a>
                            ) : (
                              <span />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                window.dispatchEvent(
                                  new CustomEvent('mystudent:navigate', {
                                    detail: {
                                      route: 'ai',
                                      aiTool: 'summarize',
                                      subjectId: n.subjectId || null,
                                      aiNoteId: n.id,
                                      aiPrompt: `${n.title}\n\n${n.content || ''}`.slice(0, 4000),
                                    },
                                  })
                                )
                              }
                              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>Resumir con IA</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            ) : sharedNotes.length === 0 ? (
              <EmptyState
                icon={<Share2 className="w-5 h-5" />}
                title="Ningún apunte compartido contigo todavía"
                description="Cuando un amigo, grupo de estudio o clase comparta apuntes contigo aparecerán aquí."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {sharedNotes.map((sn) => (
                  <article
                    key={sn.id}
                    className="ms-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white notranslate" translate="no">
                          {sn.title}
                        </h3>
                        <span className="text-[11px] font-medium text-blue-700 dark:text-blue-300 shrink-0">
                          {sn.permission === 'DOWNLOAD' ? 'Descargable' : 'Solo lectura'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        De <span className="notranslate" translate="no">{sn.owner?.displayName || 'Estudiante'}</span> · <span className={sn.subjectName ? 'notranslate' : ''} translate={sn.subjectName ? 'no' : undefined}>{sn.subjectName || 'General'}</span> ·{' '}
                        {sn.category}
                      </p>
                      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap notranslate" translate="no">
                        {sn.content}
                      </p>
                    </div>
                    {sn.attachmentName && (
                      sn.permission === 'DOWNLOAD' && sn.attachmentUrl ? (
                        <a
                          href={sn.attachmentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          <span className="truncate">Descargar: {sn.attachmentName}</span>
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Adjunto bloqueado: {sn.attachmentName}</span>
                        </span>
                      )
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* CALIFICACIONES Y PROGRESO */}
          <section id="academic-global-grades" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Evaluaciones, calificaciones y evolución
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Gestiona categorías ponderadas, redondeo, notas oficiales por trimestre y comparación anual.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (subjects.length === 0) {
                    showToast('Crea primero al menos una asignatura.', 'info');
                    openSubjectForm(null);
                    return;
                  }
                  openNewGradeModal(subjects[0].id, 1);
                }}
                className="ms-surface-inset inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[40px] text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Registrar calificación</span>
              </button>
            </div>

            {subjects.length > 0 && (
              <GradingWorkspace
                subjects={subjects}
                grades={grades}
                onOpenNewGrade={openNewGradeModal}
                onDataChanged={loadAll}
              />
            )}

            {analytics && (
              <AcademicAnalytics
                analytics={analytics}
                onJumpTab={(t) => {
                  if (t === 'grades') {
                    if (subjects.length === 0) openSubjectForm(null);
                    else openNewGradeModal(subjects[0].id, 1);
                  } else {
                    scrollToSection('academic-subjects-grid');
                  }
                }}
              />
            )}
          </section>
        </div>
      )}

      {/* ==================== MODALS ==================== */}
      <Modal
        open={subjectModal.open}
        onClose={() => setSubjectModal({ open: false, editing: null })}
        eyebrow="Académico · Asignaturas"
        title={subjectModal.editing ? 'Editar asignatura' : 'Nueva asignatura'}
        subtitle="Define el nombre, color identificador, docente y temario base."
        icon={<BookOpen className="w-5 h-5" />}
        isDirty={Boolean(subjName.trim() || subjDesc.trim() || subjTopics.length > 0)}
      >
        <form onSubmit={submitSubject} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Nombre</label>
            <input
              type="text"
              required
              value={subjName}
              onChange={(e) => setSubjName(e.target.value)}
              placeholder="Matemáticas"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Color identificativo</label>
            <div className="flex flex-wrap gap-2">
              {SUBJECT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSubjColor(c)}
                  className={`h-7 w-7 rounded-full border-2 ${
                    subjColor === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          {/* Selector de Profesor Asignado */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium">Profesor asignado (opcional)</label>
              {subjTeacher && (
                <button
                  type="button"
                  onClick={() => {
                    setSubjTeacher('');
                    setTeacherSearch('');
                  }}
                  className="text-[11px] text-slate-500 hover:text-red-500 transition-colors inline-flex items-center gap-0.5"
                >
                  <X className="w-3 h-3" /> Dejar sin asignar
                </button>
              )}
            </div>

            {subjTeacher ? (
              <div className="flex items-center justify-between rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 p-2.5 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white shrink-0 text-[10px] font-bold">
                    {subjTeacher.charAt(0).toUpperCase()}
                  </div>
                  <div className="truncate">
                    <p className="font-semibold text-blue-950 dark:text-blue-100 truncate">{subjTeacher}</p>
                    <p className="text-[10px] text-blue-600 dark:text-blue-400">Profesor titular de la asignatura</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTeacherSearch(subjTeacher);
                    setSubjTeacher('');
                  }}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline shrink-0 ml-2"
                >
                  Cambiar
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={teacherSearch}
                    onChange={(e) => {
                      setTeacherSearch(e.target.value);
                      setSubjTeacher(e.target.value);
                    }}
                    placeholder="Escribir o buscar profesor..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                {knownTeachers.length > 0 && (
                  <div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mb-1 font-medium">
                      Profesores registrados:
                    </p>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                      {knownTeachers
                        .filter((t) =>
                          teacherSearch ? t.toLowerCase().includes(teacherSearch.toLowerCase()) : true
                        )
                        .map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => {
                              setSubjTeacher(t);
                              setTeacherSearch('');
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:border-blue-300 transition-colors"
                          >
                            <User className="w-3 h-3 text-slate-400" />
                            <span>{t}</span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Aula */}
          <div>
            <label className="block text-xs font-medium mb-1">Aula habitual (opcional)</label>
            <div className="relative">
              <MapPin className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={subjClassroom}
                onChange={(e) => setSubjClassroom(e.target.value)}
                placeholder="Ej. Aula 102, Lab Ciencias..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Temario base (opcional)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={subjTopicInput}
                onChange={(e) => setSubjTopicInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const clean = subjTopicInput.trim();
                    if (clean && !subjTopics.includes(clean)) {
                      setSubjTopics((prev) => [...prev, clean].slice(0, 40));
                      setSubjTopicInput('');
                    }
                  }
                }}
                placeholder="Ej. Tema 1: Límites y continuidad"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = subjTopicInput.trim();
                  if (clean && !subjTopics.includes(clean)) {
                    setSubjTopics((prev) => [...prev, clean].slice(0, 40));
                    setSubjTopicInput('');
                  }
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium"
              >
                Añadir
              </button>
            </div>
            {subjTopics.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {subjTopics.map((tp, idx) => (
                  <span
                    key={`${tp}-${idx}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px]"
                  >
                    <span>{tp}</span>
                    <button
                      type="button"
                      onClick={() => setSubjTopics((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Descripción (opcional)</label>
            <textarea
              rows={2}
              value={subjDesc}
              onChange={(e) => setSubjDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSubjectModal({ open: false, editing: null })}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Guardar
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={taskModal.open}
        onClose={() => setTaskModal({ open: false, editing: null })}
        eyebrow="Planificador · Tareas"
        title={taskModal.editing ? 'Editar tarea' : 'Nueva tarea'}
        subtitle="Organiza entrega, prioridad y subtareas para seguir tu progreso."
        icon={<CheckSquare className="w-5 h-5" />}
        maxWidthClass="max-w-xl"
        isDirty={Boolean(taskTitle.trim() || taskDesc.trim() || taskSubtasks.length > 0)}
      >
        <form onSubmit={submitTask} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Título</label>
            <input
              type="text"
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Ejercicios de derivadas"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Asignatura"
              value={taskSubjId}
              onChange={setTaskSubjId}
              options={[
                { value: '', label: 'General' },
                ...subjects.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
            <div>
              <CalendarDatePicker
                label="Fecha de entrega"
                value={taskDueDate}
                onChange={setTaskDueDate}
                indicators={dateIndicators}
                allowClear
              />
            </div>
          </div>

          {taskDueDate && taskDayClasses.length > 0 && (
            <div className="rounded-xl border border-blue-200/70 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/30 p-3 space-y-2">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-800 dark:text-blue-200">
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Elegir clase de tu horario de ese día</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {taskDayClasses.map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => {
                      if (cls.subjectId) setTaskSubjId(cls.subjectId);
                    }}
                    className="rounded-lg border border-blue-200 dark:border-blue-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium hover:border-blue-500 transition-colors"
                  >
                    <span className="font-semibold">{cls.subjectName}</span>{' '}
                    <span className="font-mono text-slate-500">
                      {cls.startTime}–{cls.endTime}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="space-y-3">
            <ModalFormField label="Prioridad">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'LOW', label: 'Baja', desc: 'Sin urgencia' },
                  { id: 'MEDIUM', label: 'Media', desc: 'Planificada' },
                  { id: 'HIGH', label: 'Alta', desc: 'Prioritaria' },
                ].map((opt) => (
                  <ModalOptionCard
                    key={opt.id}
                    selected={taskPriority === opt.id}
                    onClick={() => setTaskPriority(opt.id as 'LOW' | 'MEDIUM' | 'HIGH')}
                    title={opt.label}
                    description={opt.desc}
                  />
                ))}
              </div>
            </ModalFormField>
            <Select
              label="Estado"
              value={taskStatus}
              onChange={(val) =>
                setTaskStatus(val as 'PENDING' | 'IN_PROGRESS' | 'COMPLETED')
              }
              options={[
                { value: 'PENDING', label: 'Pendiente' },
                { value: 'IN_PROGRESS', label: 'En progreso' },
                { value: 'COMPLETED', label: 'Completada' },
              ]}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Subtareas / Checklist (opcional)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={taskSubtaskInput}
                onChange={(e) => setTaskSubtaskInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const clean = taskSubtaskInput.trim();
                    if (clean) {
                      setTaskSubtasks((prev) => [
                        ...prev,
                        { id: `st-${Date.now()}-${prev.length}`, title: clean, done: false },
                      ].slice(0, 30));
                      setTaskSubtaskInput('');
                    }
                  }
                }}
                placeholder="Ej. Repasar ejercicios 1 al 5"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = taskSubtaskInput.trim();
                  if (clean) {
                    setTaskSubtasks((prev) => [
                      ...prev,
                      { id: `st-${Date.now()}-${prev.length}`, title: clean, done: false },
                    ].slice(0, 30));
                    setTaskSubtaskInput('');
                  }
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium"
              >
                Añadir
              </button>
            </div>
            {taskSubtasks.length > 0 && (
              <div className="mt-2 space-y-1 max-h-28 overflow-y-auto">
                {taskSubtasks.map((st, idx) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1 text-xs"
                  >
                    <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={st.done}
                        onChange={() =>
                          setTaskSubtasks((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, done: !item.done } : item))
                          )
                        }
                      />
                      <span className={`truncate ${st.done ? 'line-through text-slate-400' : ''}`}>
                        {st.title}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setTaskSubtasks((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Descripción</label>
            <textarea
              rows={2}
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTaskModal({ open: false, editing: null })}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Guardar
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={examModal.open}
        onClose={() => setExamModal({ open: false, editing: null })}
        eyebrow="Académico · Evaluaciones"
        title={examModal.editing ? 'Editar examen' : 'Nuevo examen'}
        subtitle="Vincula horario, temario y estado de preparación en un solo lugar."
        icon={<GraduationCap className="w-5 h-5" />}
        maxWidthClass="max-w-xl"
        isDirty={Boolean(examTitle.trim() || examSyllabus.trim() || examTopics.length > 0)}
      >
        <form onSubmit={submitExam} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Nombre del examen</label>
            <input
              type="text"
              required
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder="Parcial Tema 1-3"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Asignatura"
              value={examSubjId}
              onChange={setExamSubjId}
              options={[
                { value: '', label: 'General' },
                ...subjects.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
            <div>
              <CalendarDatePicker
                label="Fecha del examen"
                value={examDate}
                onChange={setExamDate}
                indicators={dateIndicators}
                required
              />
            </div>
          </div>

          {examDate && examDayClasses.length > 0 && (
            <div className="rounded-xl border border-blue-200/70 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/30 p-3 space-y-2">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-800 dark:text-blue-200">
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Elegir clase de tu horario para ese día</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {examDayClasses.map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => {
                      if (cls.subjectId) setExamSubjId(cls.subjectId);
                      setExamStartTime(cls.startTime);
                      setExamTime(cls.startTime);
                      setExamEndTime(cls.endTime);
                    }}
                    className="rounded-lg border border-blue-200 dark:border-blue-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium hover:border-blue-500 transition-colors"
                  >
                    <span className="font-semibold">{cls.subjectName}</span>{' '}
                    <span className="font-mono text-slate-500">
                      {cls.startTime}–{cls.endTime}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Hora inicio</label>
              <input
                type="time"
                value={examStartTime}
                onChange={(e) => {
                  setExamStartTime(e.target.value);
                  setExamTime(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Hora fin (opc.)</label>
              <input
                type="time"
                value={examEndTime}
                onChange={(e) => setExamEndTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <Select
              label="Evaluación"
              value={String(examTerm)}
              onChange={(val) => setExamTerm(Number(val) as 1 | 2 | 3)}
              options={[
                { value: '1', label: '1.ª Evaluación' },
                { value: '2', label: '2.ª Evaluación' },
                { value: '3', label: '3.ª Evaluación' },
              ]}
            />
            <Select
              label="Estado"
              value={examStatus}
              onChange={(val) => setExamStatus(val as ExamStatus)}
              options={[
                { value: 'UPCOMING', label: 'Próximo' },
                { value: 'PENDING_GRADE', label: 'Pendiente de nota' },
                { value: 'GRADED', label: 'Evaluado' },
                { value: 'CANCELLED', label: 'No realizado' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Estado de preparación"
              value={examPrep}
              onChange={(val) =>
                setExamPrep(val as 'NOT_STARTED' | 'IN_PROGRESS' | 'READY')
              }
              options={[
                { value: 'NOT_STARTED', label: 'Sin empezar' },
                { value: 'IN_PROGRESS', label: 'Repasando' },
                { value: 'READY', label: 'Preparado' },
              ]}
            />
            <div>
              <label className="block text-xs font-medium mb-1">Observaciones (aula, material...)</label>
              <input
                type="text"
                value={examObservations}
                onChange={(e) => setExamObservations(e.target.value)}
                placeholder="Ej. Llevar calculadora científica"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Temario (texto resumen)</label>
            <textarea
              rows={2}
              value={examSyllabus}
              onChange={(e) => setExamSyllabus(e.target.value)}
              placeholder="Temas, páginas o conceptos clave..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Checklist de puntos a repasar (opcional)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={examTopicInput}
                onChange={(e) => setExamTopicInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const clean = examTopicInput.trim();
                    if (clean) {
                      setExamTopics((prev) => [
                        ...prev,
                        { id: `et-${Date.now()}-${prev.length}`, title: clean, done: false },
                      ].slice(0, 30));
                      setExamTopicInput('');
                    }
                  }
                }}
                placeholder="Ej. Dominar regla de la cadena"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = examTopicInput.trim();
                  if (clean) {
                    setExamTopics((prev) => [
                      ...prev,
                      { id: `et-${Date.now()}-${prev.length}`, title: clean, done: false },
                    ].slice(0, 30));
                    setExamTopicInput('');
                  }
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium"
              >
                Añadir
              </button>
            </div>
            {examTopics.length > 0 && (
              <div className="mt-2 space-y-1 max-h-24 overflow-y-auto">
                {examTopics.map((tp, idx) => (
                  <div
                    key={tp.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1 text-xs"
                  >
                    <span className="truncate">{tp.title}</span>
                    <button
                      type="button"
                      onClick={() => setExamTopics((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setExamModal({ open: false, editing: null })}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Guardar
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={noteModal.open}
        onClose={() => setNoteModal({ open: false, editing: null })}
        eyebrow="Biblioteca de estudio"
        title={noteModal.editing ? 'Editar apunte' : 'Nuevo apunte'}
        subtitle="Redacta resúmenes, fórmulas o adjunta material clave de clase."
        icon={<FileText className="w-5 h-5" />}
        maxWidthClass="max-w-2xl"
        isDirty={Boolean(noteTitle.trim() || noteContent.trim() || noteSummary.trim())}
      >
        <form onSubmit={submitNote} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Título</label>
            <input
              type="text"
              required
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label="Asignatura"
              value={noteSubjId}
              onChange={setNoteSubjId}
              options={[
                { value: '', label: 'General' },
                ...subjects.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
            <div>
              <label className="block text-xs font-medium mb-1">Categoría</label>
              <input
                type="text"
                required
                value={noteCategory}
                onChange={(e) => setNoteCategory(e.target.value)}
                placeholder="Resumen, Fórmulas, Esquema..."
                className="w-full rounded-xl ms-surface-inset px-3 py-2 text-sm text-[var(--ms-text)]"
              />
            </div>
            <Select
              label="Estado de repaso"
              value={noteStudyStatus}
              onChange={(val) => setNoteStudyStatus(val as NoteStudyStatus)}
              options={[
                { value: 'RAW', label: 'Borrador' },
                { value: 'REVIEWED', label: 'Repasado' },
                { value: 'MASTERED', label: 'Dominado' },
              ]}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Idea clave / Resumen corto (opcional)</label>
            <input
              type="text"
              value={noteSummary}
              onChange={(e) => setNoteSummary(e.target.value)}
              placeholder="1 o 2 frases con la idea central del apunte..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Contenido</label>
            <textarea
              rows={7}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Escribe tus apuntes..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">
                <Paperclip className="w-3.5 h-3.5" />
                <span>{uploadingNoteFile ? 'Subiendo...' : noteAttachName || 'Adjuntar archivo (PDF/img/txt)'}</span>
                <input
                  type="file"
                  accept=".pdf,.txt,.md,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleNoteFile}
                  disabled={uploadingNoteFile}
                />
              </label>
              <button
                type="button"
                onClick={() => setDictionaryModal({ open: true, target: 'noteModal' })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Globe2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Diccionario</span>
              </button>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setNoteModal({ open: false, editing: null })}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Guardar apunte
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={gradeModal}
        onClose={() => setGradeModal(false)}
        eyebrow="Académico · Calificaciones"
        title="Registrar calificación"
        subtitle="Calcula tu media ponderada y decide su visibilidad familiar."
        icon={<Award className="w-5 h-5" />}
        maxWidthClass="max-w-xl"
        isDirty={Boolean(gradeName.trim() || gradeScore || gradeComment.trim())}
      >
        <form onSubmit={submitGrade} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Asignatura"
              required
              value={gradeSubjId}
              onChange={(val) => {
                setGradeSubjId(val);
                setGradeCategoryId('');
              }}
              options={subjects.map((s) => ({ value: s.id, label: s.name }))}
            />
            <Select
              label="Evaluación / Trimestre"
              value={String(gradeTerm)}
              onChange={(val) => {
                setGradeTerm(Number(val) as 1 | 2 | 3);
                setGradeCategoryId('');
              }}
              options={[
                { value: '1', label: '1.ª Evaluación' },
                { value: '2', label: '2.ª Evaluación' },
                { value: '3', label: '3.ª Evaluación' },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Nombre de la evaluación</label>
              <input
                type="text"
                required
                value={gradeName}
                onChange={(e) => setGradeName(e.target.value)}
                placeholder="Examen Parcial o Práctica 1"
                className="w-full rounded-xl ms-surface-inset px-3 py-2 text-sm text-[var(--ms-text)]"
              />
            </div>
            <Select
              label="Categoría ponderada (opcional)"
              value={gradeCategoryId}
              onChange={setGradeCategoryId}
              options={[
                { value: '', label: 'Sin categoría' },
                ...availableGradeCategories.map((cat) => ({
                  value: cat.id,
                  label: `${cat.name} (${cat.weightPct}%)`,
                })),
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Formato de nota"
              value={gradeType}
              onChange={(val) => {
                const next = val as GradeType;
                setGradeType(next);
                if (next === 'PASS_FAIL') setGradeLabel('Apto');
                if (next === 'QUALITATIVE') setGradeLabel('Notable');
              }}
              options={[
                { value: 'NUMERIC', label: 'Numérica (ej. 8.5 / 10)' },
                { value: 'PASS_FAIL', label: 'Apto / No apto' },
                { value: 'QUALITATIVE', label: 'Cualitativa' },
              ]}
            />
            <div>
              <CalendarDatePicker
                label="Fecha"
                value={gradeDate}
                onChange={setGradeDate}
                indicators={dateIndicators}
                required
              />
            </div>
          </div>

          {gradeType === 'NUMERIC' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Calificación</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={gradeScore}
                  onChange={(e) => setGradeScore(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Nota máxima</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={gradeMax}
                  onChange={(e) => setGradeMax(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
          ) : (
            <Select
              label="Valoración"
              value={gradeLabel}
              onChange={setGradeLabel}
              options={
                gradeType === 'PASS_FAIL'
                  ? [
                      { value: 'Apto', label: 'Apto' },
                      { value: 'No apto', label: 'No apto' },
                    ]
                  : [
                      { value: 'Sobresaliente', label: 'Sobresaliente' },
                      { value: 'Notable', label: 'Notable' },
                      { value: 'Bien', label: 'Bien' },
                      { value: 'Suficiente', label: 'Suficiente' },
                      { value: 'Insuficiente', label: 'Insuficiente' },
                    ]
              }
            />
          )}

          <label className="inline-flex items-center gap-2 text-xs text-[var(--ms-text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={gradeCountsAvg}
              onChange={(e) => setGradeCountsAvg(e.target.checked)}
              className="rounded text-blue-600"
            />
            <span>Incluir esta nota en el cálculo de la media de la evaluación</span>
          </label>

          <div>
            <label className="block text-xs font-medium mb-1">Comentario (opcional)</label>
            <input
              type="text"
              value={gradeComment}
              onChange={(e) => setGradeComment(e.target.value)}
              className="w-full rounded-xl ms-surface-inset px-3 py-2 text-sm text-[var(--ms-text)]"
            />
          </div>

          <div className="rounded-xl ms-surface-inset p-3 space-y-2">
            <Select
              label="Visibilidad para MyStudent Family (tutores vinculados)"
              value={gradeFamilyPubType}
              onChange={(val) =>
                setGradeFamilyPubType(val as 'IMMEDIATE' | 'SCHEDULED' | 'MANUAL')
              }
              options={[
                { value: 'IMMEDIATE', label: 'Publicar inmediatamente (si tienen permiso)' },
                { value: 'SCHEDULED', label: 'Programar publicación para fecha y hora' },
                { value: 'MANUAL', label: 'Mantener privada hasta que la publique manualmente' },
              ]}
            />
            {gradeFamilyPubType === 'SCHEDULED' && (
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Fecha y hora de publicación familiar
                </label>
                <input
                  type="datetime-local"
                  required
                  value={gradeFamilyPubAt}
                  onChange={(e) => setGradeFamilyPubAt(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setGradeModal(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Guardar nota
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(shareNoteModal)}
        onClose={() => setShareNoteModal(null)}
        title={`Compartir apunte: ${shareNoteModal?.title || ''}`}
      >
        <div className="space-y-5">
          <form onSubmit={addNoteShare} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Compartir con"
                value={shareTargetType}
                onChange={(val) => {
                  const next = val as 'USER' | 'GROUP' | 'CLASS';
                  setShareTargetType(next);
                  const list =
                    next === 'USER'
                      ? shareCandidates.friends
                      : next === 'GROUP'
                      ? shareCandidates.groups
                      : shareCandidates.classes;
                  setShareTargetId(list[0]?.id || '');
                }}
                options={[
                  { value: 'USER', label: 'Amigo' },
                  { value: 'GROUP', label: 'Grupo de estudio' },
                  { value: 'CLASS', label: 'Clase académica' },
                ]}
              />
              <Select
                label="Destinatario"
                required
                value={shareTargetId}
                onChange={setShareTargetId}
                placeholder="Selecciona..."
                options={(shareTargetType === 'USER'
                  ? shareCandidates.friends
                  : shareTargetType === 'GROUP'
                  ? shareCandidates.groups
                  : shareCandidates.classes
                ).map((item) => ({ value: item.id, label: item.name }))}
              />
            </div>

            <Select
              label="Permisos"
              value={sharePermission}
              onChange={(val) => setSharePermission(val as 'READ_ONLY' | 'DOWNLOAD')}
              options={[
                { value: 'READ_ONLY', label: 'Solo lectura (sin descarga de adjuntos)' },
                { value: 'DOWNLOAD', label: 'Permitir descargar adjuntos' },
              ]}
            />

            <button
              type="submit"
              disabled={!shareTargetId}
              className="w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Conceder acceso
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Accesos actuales ({noteSharesList.length})
            </p>
            {noteSharesList.length === 0 ? (
              <p className="text-xs text-slate-400">Este apunte es completamente privado.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {noteSharesList.map((s) => (
                  <div key={s.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-medium text-slate-800 dark:text-slate-200">
                        {s.targetName}
                      </p>
                      <p className="text-slate-400">
                        {s.shareTargetType === 'USER'
                          ? 'Amigo'
                          : s.shareTargetType === 'GROUP'
                          ? 'Grupo'
                          : 'Clase'}{' '}
                        · {s.permission === 'DOWNLOAD' ? 'Descarga permitida' : 'Solo lectura'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => revokeNoteShare(s.id)}
                      className="text-red-600 hover:underline font-medium"
                    >
                      Revocar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {shareNoteModal && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Enlace seguro directo (solo si está compartido)
              </p>
              <button
                type="button"
                onClick={() => setShareNoteLinkModal(shareNoteModal)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
              >
                <Link2 className="w-3.5 h-3.5 text-blue-600" />
                <span>Enlaces del apunte</span>
              </button>
            </div>
          )}
        </div>
      </Modal>

      {shareNoteLinkModal && (
        <ShareResourceModal
          open={Boolean(shareNoteLinkModal)}
          onClose={() => setShareNoteLinkModal(null)}
          resourceType="NOTE"
          resourceId={shareNoteLinkModal.id}
          resourceTitle={shareNoteLinkModal.title}
          noteVisibility={noteSharesList.length > 0 ? 'SHARED' : 'PRIVATE'}
        />
      )}

      {/* Integrated Subject Workspace rendered inside Subjects tab above */}

      {/* DETAIL MODAL: TASK */}
      <Modal
        open={Boolean(detailTask)}
        onClose={() => setDetailTask(null)}
        title={detailTask?.title || ''}
        subtitle={
          detailTask
            ? `${detailTask.subjectId ? subjectMap.get(detailTask.subjectId)?.name || 'General' : 'General'} · ${
                detailTask.status === 'COMPLETED'
                  ? 'Completada'
                  : detailTask.status === 'IN_PROGRESS'
                  ? 'En progreso'
                  : 'Pendiente'
              }`
            : undefined
        }
      >
        {detailTask && (() => {
          const subtasks = detailTask.subtasksJson || [];
          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    Prioridad:{' '}
                    <strong>
                      {detailTask.priority === 'HIGH'
                        ? 'Alta'
                        : detailTask.priority === 'LOW'
                        ? 'Baja'
                        : 'Media'}
                    </strong>
                  </span>
                  {detailTask.dueDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Entrega: {new Date(detailTask.dueDate).toLocaleDateString('es-ES')}
                      </span>
                    </>
                  )}
                </div>
                <Select
                  value={detailTask.status}
                  onChange={(val) =>
                    void quickUpdateTaskStatus(
                      detailTask,
                      val as 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'
                    )
                  }
                  options={[
                    { value: 'PENDING', label: 'Pendiente' },
                    { value: 'IN_PROGRESS', label: 'En progreso' },
                    { value: 'COMPLETED', label: 'Completada' },
                  ]}
                  className="min-w-[145px]"
                />
              </div>

              {detailTask.description ? (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-4 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {detailTask.description}
                </div>
              ) : (
                <p className="text-xs text-slate-400">Sin descripción adicional.</p>
              )}

              {/* Interactive Subtasks Checklist */}
              <div className="space-y-2 border-t border-slate-200/70 dark:border-slate-800 pt-3">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                  <span>
                    Checklist de subtareas ({subtasks.filter((s) => s.done).length}/{subtasks.length})
                  </span>
                </p>
                {subtasks.length > 0 && (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {subtasks.map((st, idx) => (
                      <label
                        key={st.id}
                        className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/50 px-3 py-2 text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={st.done}
                          onChange={() =>
                            void updateTaskSubtasksDirect(
                              detailTask,
                              subtasks.map((item, i) =>
                                i === idx ? { ...item, done: !item.done } : item
                              )
                            )
                          }
                        />
                        <span className={st.done ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}>
                          {st.title}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={detailTaskNewSubtask}
                    onChange={(e) => setDetailTaskNewSubtask(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clean = detailTaskNewSubtask.trim();
                        if (clean) {
                          setDetailTaskNewSubtask('');
                          void updateTaskSubtasksDirect(detailTask, [
                            ...subtasks,
                            { id: `st-${Date.now()}-${subtasks.length}`, title: clean, done: false },
                          ]);
                        }
                      }
                    }}
                    placeholder="Añadir paso o subtarea..."
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={!detailTaskNewSubtask.trim()}
                    onClick={() => {
                      const clean = detailTaskNewSubtask.trim();
                      if (clean) {
                        setDetailTaskNewSubtask('');
                        void updateTaskSubtasksDirect(detailTask, [
                          ...subtasks,
                          { id: `st-${Date.now()}-${subtasks.length}`, title: clean, done: false },
                        ]);
                      }
                    }}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                  >
                    Añadir
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const t = detailTask;
                    setDetailTask(null);
                    void toggleTaskComplete(t);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {detailTask.status === 'COMPLETED' ? 'Marcar pendiente' : 'Completar tarea'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent('mystudent:navigate', {
                        detail: {
                          route: 'ai',
                          aiTool: 'whiteboard',
                          subjectId: detailTask.subjectId || null,
                          aiPrompt: `Ayúdame con esta tarea paso a paso: ${detailTask.title}${
                            detailTask.description ? `\n\n${detailTask.description}` : ''
                          }`,
                        },
                      })
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl liquid-btn-primary px-3.5 py-2 text-xs font-semibold text-white"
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
                          aiTool: 'homework',
                          subjectId: detailTask.subjectId || null,
                          aiPrompt: `${detailTask.title}${
                            detailTask.description ? `\n${detailTask.description}` : ''
                          }`,
                        },
                      })
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Ayuda Deberes IA</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const t = detailTask;
                    setDetailTask(null);
                    openTaskForm(t);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 ml-auto"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* DETAIL MODAL: EXAM PREP + CHECKLIST + GRADE LINKING + LINKED NOTES */}
      <Modal
        open={Boolean(detailExam)}
        onClose={() => {
          setDetailExam(null);
          setExamRecordGradeOpen(false);
        }}
        title={detailExam?.title || ''}
        subtitle={
          detailExam
            ? `${detailExam.subjectId ? subjectMap.get(detailExam.subjectId)?.name || 'General' : 'General'} · ${new Date(
                detailExam.examDate
              ).toLocaleDateString('es-ES', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}${detailExam.examTime ? ` a las ${detailExam.examTime}` : ''}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {detailExam && (() => {
          const daysLeft = Math.ceil(
            (new Date(detailExam.examDate).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) /
              86400_000
          );
          const linkedNotes = notes.filter(
            (n) => !detailExam.subjectId || n.subjectId === detailExam.subjectId
          );
          const examPrompt = `${detailExam.title}${
            detailExam.syllabus ? ` — Temario: ${detailExam.syllabus}` : ''
          }`;
          const topicsList = detailExam.topicsJson || [];
          const linkedGrade = detailExam.linkedGradeId ? gradeMap.get(detailExam.linkedGradeId) : null;

          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {renderExamStatusPill(detailExam)}
                  <span className="text-xs font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                    {daysLeft > 0
                      ? `Faltan ${daysLeft} días`
                      : daysLeft === 0
                      ? 'El examen es hoy'
                      : `Fecha hace ${Math.abs(daysLeft)} días`}
                  </span>
                  {detailExam.term && (
                    <span className="text-xs text-slate-500">· {detailExam.term}.ª Evaluación</span>
                  )}
                </div>

                <Select
                  disabled={updatingExamPrep}
                  value={detailExam.prepStatus}
                  onChange={(val) =>
                    void quickUpdateExamPrep(
                      detailExam,
                      val as 'NOT_STARTED' | 'IN_PROGRESS' | 'READY'
                    )
                  }
                  options={[
                    { value: 'NOT_STARTED', label: 'Sin empezar' },
                    { value: 'IN_PROGRESS', label: 'Repasando' },
                    { value: 'READY', label: 'Preparado' },
                  ]}
                  className="min-w-[145px]"
                />
              </div>

              {(detailExam.syllabus || detailExam.description || detailExam.observations) && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2 text-xs text-slate-700 dark:text-slate-200">
                  {detailExam.syllabus && (
                    <p>
                      <strong className="text-slate-900 dark:text-white">Temario:</strong>{' '}
                      {detailExam.syllabus}
                    </p>
                  )}
                  {detailExam.observations && (
                    <p>
                      <strong className="text-slate-900 dark:text-white">Observaciones:</strong>{' '}
                      {detailExam.observations}
                    </p>
                  )}
                  {detailExam.description && <p>{detailExam.description}</p>}
                </div>
              )}

              {/* Checklist de temario del examen */}
              {topicsList.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <ListChecks className="w-3.5 h-3.5 text-blue-600" />
                    <span>
                      Checklist del temario ({topicsList.filter((t) => t.done).length}/{topicsList.length})
                    </span>
                  </p>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {topicsList.map((tp, idx) => (
                      <label
                        key={tp.id}
                        className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/50 px-3 py-2 text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={tp.done}
                          onChange={() =>
                            void updateExamTopicsDirect(
                              detailExam,
                              topicsList.map((item, i) =>
                                i === idx ? { ...item, done: !item.done } : item
                              )
                            )
                          }
                        />
                        <span className={tp.done ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}>
                          {tp.title}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Vinculación directa con Calificación */}
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <GraduationCap className="w-4 h-4 text-emerald-600" />
                    {linkedGrade ? (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        Calificación vinculada: {linkedGrade.score} / {linkedGrade.maxScore}
                        {linkedGrade.comment ? ` · ${linkedGrade.comment}` : ''}
                      </span>
                    ) : (
                      <span className="text-slate-600 dark:text-slate-300">
                        Sin calificación vinculada todavía
                      </span>
                    )}
                  </div>
                  {!linkedGrade && (
                    <button
                      type="button"
                      onClick={() => {
                        setExamGradeScore('');
                        setExamGradeMax('10');
                        setExamGradeComment('');
                        setExamRecordGradeOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>Registrar calificación del examen</span>
                    </button>
                  )}
                </div>

                {examRecordGradeOpen && !linkedGrade && (
                  <form onSubmit={handleRecordExamGrade} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1 text-xs">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={examGradeScore}
                      onChange={(e) => setExamGradeScore(e.target.value)}
                      placeholder="Nota (ej. 8.5)"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      required
                      value={examGradeMax}
                      onChange={(e) => setExamGradeMax(e.target.value)}
                      placeholder="Máximo (10)"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                    />
                    <input
                      type="text"
                      value={examGradeComment}
                      onChange={(e) => setExamGradeComment(e.target.value)}
                      placeholder="Comentario (opc.)"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                    />
                    <button
                      type="submit"
                      disabled={savingExamGrade}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {savingExamGrade ? 'Guardando...' : 'Guardar nota'}
                    </button>
                  </form>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Preparar examen con MyStudent AI
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent('mystudent:navigate', {
                          detail: {
                            route: 'ai',
                            aiTool: 'assessments',
                            subjectId: detailExam.subjectId || null,
                            aiPrompt: examPrompt,
                          },
                        })
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl liquid-btn-primary px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Generar Test IA</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent('mystudent:navigate', {
                          detail: {
                            route: 'ai',
                            aiTool: 'flashcards',
                            subjectId: detailExam.subjectId || null,
                            aiPrompt: examPrompt,
                          },
                        })
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Flashcards</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent('mystudent:navigate', {
                          detail: {
                            route: 'ai',
                            aiTool: 'study_plan',
                            subjectId: detailExam.subjectId || null,
                            aiPrompt: examPrompt,
                          },
                        })
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <CalendarIcon className="w-3.5 h-3.5" />
                    <span>Plan de estudio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent('mystudent:navigate', {
                          detail: {
                            route: 'ai',
                            aiTool: 'whiteboard',
                            subjectId: detailExam.subjectId || null,
                            aiPrompt: `Explícame en pizarra los puntos clave para el examen: ${examPrompt}`,
                          },
                        })
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Presentation className="w-3.5 h-3.5" />
                    <span>Repasar en Pizarra IA</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-200/70 dark:border-slate-800 pt-4">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Apuntes y Diario de clase vinculados ({linkedNotes.length})
                </p>
                {linkedNotes.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Aún no hay apuntes ni registros diarios guardados en esta asignatura. La IA usará los que añadas en Estudiar o Apuntes.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-48 overflow-y-auto">
                    {linkedNotes.slice(0, 8).map((ln) => (
                      <button
                        key={ln.id}
                        type="button"
                        onClick={() => {
                          setDetailExam(null);
                          openNoteDetail(ln);
                        }}
                        className="w-full py-2.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 rounded-lg"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {ln.title}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {ln.category} · {ln.content.slice(0, 90)}
                          </p>
                        </div>
                        <span className="text-[11px] text-blue-600 dark:text-blue-400 shrink-0">
                          Abrir
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    const ex = detailExam;
                    setDetailExam(null);
                    openExamForm(ex);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar examen</span>
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* DETAIL MODAL: NOTE WITH DEBOUNCED AUTOSAVE & STUDY STATUS */}
      <Modal
        open={Boolean(detailNote)}
        onClose={() => setDetailNote(null)}
        title={detailNote?.title || ''}
        subtitle={
          detailNote
            ? `${detailNote.subjectId ? subjectMap.get(detailNote.subjectId)?.name || 'General' : 'General'} · ${
                detailNote.category
              }`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {detailNote && (
          <FocusExpandable
            title={detailNote.title}
            subtitle={`${
              detailNote.subjectId ? subjectMap.get(detailNote.subjectId)?.name || 'General' : 'General'
            } · ${detailNote.category}`}
            mode="workspace"
            maxWidthClass="max-w-5xl"
          >
            {({ isFocused, toggleFocus }) => (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-slate-500">Estado:</span>
                    {(['RAW', 'REVIEWED', 'MASTERED'] as NoteStudyStatus[]).map((st) => {
                      const active = (detailNote.studyStatus || 'RAW') === st;
                      const lbl =
                        st === 'MASTERED' ? 'Dominado' : st === 'REVIEWED' ? 'Repasado' : 'Borrador';
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => void quickUpdateNoteStudyStatus(detailNote, st)}
                          className={`rounded-lg px-2.5 py-1.5 min-h-[34px] font-medium transition-colors ${
                            active
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-500">
                      {detailNoteSaveState === 'SAVING'
                        ? 'Guardando…'
                        : detailNoteSaveState === 'SAVED'
                        ? 'Guardado automáticamente'
                        : detailNoteSaveState === 'ERROR'
                        ? 'Error al guardar'
                        : 'Autoguardado activo'}
                    </span>
                    <FocusTriggerButton
                      isFocused={isFocused}
                      onClick={toggleFocus}
                      label="Modo Focus"
                      exitLabel="Reducir"
                    />
                  </div>
                </div>

                {detailNote.topicTags && detailNote.topicTags.length > 0 && (
                  <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                    Temas: {detailNote.topicTags.join(' · ')}
                  </p>
                )}

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-500">
                    Idea clave / Resumen rápido
                  </label>
                  <input
                    type="text"
                    value={detailNoteSummaryDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDetailNoteSummaryDraft(val);
                      scheduleDetailNoteAutosave(detailNote.id, detailNoteContentDraft, val);
                    }}
                    placeholder="Resumen breve del apunte..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-500">
                    Contenido (autoguardado en 0.7 s)
                  </label>
                  <textarea
                    rows={isFocused ? 18 : 8}
                    value={detailNoteContentDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDetailNoteContentDraft(val);
                      scheduleDetailNoteAutosave(detailNote.id, val, detailNoteSummaryDraft);
                    }}
                    placeholder="Escribe o edita tu apunte aquí..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-4 text-sm text-slate-700 dark:text-slate-200 leading-relaxed"
                  />
                </div>

                {detailNote.attachmentUrl && (
                  <a
                    href={detailNote.attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>{detailNote.attachmentName || 'Abrir archivo adjunto'}</span>
                  </a>
                )}

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent('mystudent:navigate', {
                      detail: {
                        route: 'ai',
                        aiTool: 'summarize',
                        subjectId: detailNote.subjectId || null,
                        aiNoteId: detailNote.id,
                        aiPrompt: `${detailNote.title}\n\n${detailNoteContentDraft || ''}`.slice(0, 4000),
                      },
                    })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl liquid-btn-primary px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Sparkles className="w-3.5 h-3.5" />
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
                        subjectId: detailNote.subjectId || null,
                        aiNoteId: detailNote.id,
                        aiPrompt: `Crea 8 flashcards de repaso sobre "${detailNote.title}":\n\n${(
                          detailNoteContentDraft || ''
                        ).slice(0, 3000)}`,
                      },
                    })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Flashcards IA</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent('mystudent:navigate', {
                      detail: {
                        route: 'ai',
                        aiTool: 'whiteboard',
                        subjectId: detailNote.subjectId || null,
                        aiNoteId: detailNote.id,
                        aiPrompt: `${detailNote.title}\n\n${detailNoteContentDraft || ''}`.slice(0, 3000),
                      },
                    })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Presentation className="w-3.5 h-3.5" />
                <span>Explicar en Pizarra IA</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const n = detailNote;
                  setDetailNote(null);
                  void openShareNote(n);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Compartir</span>
              </button>

                <button
                  type="button"
                  onClick={() => setDictionaryModal({ open: true, target: 'detailNote' })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Globe2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Diccionario</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const n = detailNote;
                    setDetailNote(null);
                    openNoteForm(n);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 ml-auto"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
              </div>
            </div>
            )}
          </FocusExpandable>
        )}
      </Modal>

      {/* DICCIONARIO RÁPIDO EN APUNTES */}
      <Modal
        open={dictionaryModal.open}
        onClose={() => setDictionaryModal({ open: false, target: null })}
        title="Diccionario multilingüe"
        maxWidthClass="max-w-4xl"
      >
        <DictionaryView
          compact
          onInsertWord={
            dictionaryModal.target
              ? (formatted) => {
                  if (dictionaryModal.target === 'noteModal') {
                    setNoteContent((prev) =>
                      prev.trim() ? `${prev.trimEnd()}\n${formatted}` : formatted
                    );
                  } else if (dictionaryModal.target === 'detailNote' && detailNote) {
                    const nextContent = detailNoteContentDraft.trim()
                      ? `${detailNoteContentDraft.trimEnd()}\n${formatted}`
                      : formatted;
                    setDetailNoteContentDraft(nextContent);
                    scheduleDetailNoteAutosave(
                      detailNote.id,
                      nextContent,
                      detailNoteSummaryDraft
                    );
                  }
                  setDictionaryModal({ open: false, target: null });
                }
              : undefined
          }
        />
      </Modal>
    </div>
  );
}
