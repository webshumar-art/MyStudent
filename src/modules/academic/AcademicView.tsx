import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BellRing,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  Clock,
  Edit3,
  FileText,
  GraduationCap,
  Layers,
  Link2,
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
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { ShareResourceModal } from '../../components/ui/ShareResourceModal.tsx';
import { AcademicAnalytics, type AnalyticsData } from './AcademicAnalytics.tsx';
import { AcademicCalendar } from './AcademicCalendar.tsx';
import type {
  AcademicTask,
  CalendarCommunityEvent,
  CalendarEvent,
  Exam,
  Grade,
  Note,
  NoteShareItem,
  SharedNoteItem,
  Subject,
} from '../../types/mystudent.ts';

type AcademicTab =
  | 'overview'
  | 'subjects'
  | 'tasks'
  | 'exams'
  | 'calendar'
  | 'notes'
  | 'grades';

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

export function AcademicView({ initialTab }: { initialTab?: string }) {
  const { refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AcademicTab>(
    (initialTab as AcademicTab) || 'tasks'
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

  // Interactive Detail Modals
  const [detailTask, setDetailTask] = useState<AcademicTask | null>(null);
  const [detailExam, setDetailExam] = useState<Exam | null>(null);
  const [detailNote, setDetailNote] = useState<Note | null>(null);
  const [updatingExamPrep, setUpdatingExamPrep] = useState(false);

  // Form states
  const [subjName, setSubjName] = useState('');
  const [subjColor, setSubjColor] = useState(SUBJECT_COLORS[0]);
  const [subjTeacher, setSubjTeacher] = useState('');
  const [subjClassroom, setSubjClassroom] = useState('');
  const [subjDesc, setSubjDesc] = useState('');
  const [knownTeachers, setKnownTeachers] = useState<string[]>([]);
  const [teacherSearch, setTeacherSearch] = useState('');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskSubjId, setTaskSubjId] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskPriority, setTaskPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [taskStatus, setTaskStatus] = useState<'PENDING' | 'IN_PROGRESS' | 'COMPLETED'>('PENDING');

  const [examTitle, setExamTitle] = useState('');
  const [examSubjId, setExamSubjId] = useState('');
  const [examDate, setExamDate] = useState('');
  const [examTime, setExamTime] = useState('');
  const [examSyllabus, setExamSyllabus] = useState('');
  const [examDesc, setExamDesc] = useState('');
  const [examPrep, setExamPrep] = useState<'NOT_STARTED' | 'IN_PROGRESS' | 'READY'>('NOT_STARTED');

  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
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

  useEffect(() => {
    if (initialTab) setTab(initialTab as AcademicTab);
  }, [initialTab]);

  const loadAll = useCallback(async () => {
    try {
      const [subRes, taskRes, examRes, calRes, noteRes, sharedRes, gradeRes, anRes, teachersRes] = await Promise.all([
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
      ]);
      setSubjects(subRes.subjects);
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

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  // ========== SUBJECTS HANDLERS ==========
  const openSubjectForm = (editing: Subject | null = null) => {
    setSubjName(editing?.name || '');
    setSubjColor(editing?.color || SUBJECT_COLORS[0]);
    setSubjTeacher(editing?.teacher || '');
    setSubjClassroom(editing?.classroom || '');
    setSubjDesc(editing?.description || '');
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

  const deleteSubject = async (id: string) => {
    try {
      await apiFetch(`/api/academic/subjects/${id}`, { method: 'DELETE' });
      showToast('Asignatura eliminada.', 'info');
      loadAll();
    } catch {
      showToast('No se pudo eliminar la asignatura.', 'error');
    }
  };

  // ========== TASKS HANDLERS ==========
  const openTaskForm = (editing: AcademicTask | null = null) => {
    setTaskTitle(editing?.title || '');
    setTaskDesc(editing?.description || '');
    setTaskSubjId(editing?.subjectId || '');
    setTaskDueDate(editing?.dueDate ? editing.dueDate.slice(0, 10) : '');
    setTaskPriority(editing?.priority || 'MEDIUM');
    setTaskStatus(editing?.status || 'PENDING');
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

  const toggleTaskComplete = async (task: AcademicTask) => {
    const nextStatus = task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    try {
      const res = await apiFetch<{ reward?: { xpAdded: number } | null }>(
        `/api/academic/tasks/${task.id}`,
        { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) }
      );
      if (res.reward?.xpAdded) {
        showToast(`¡Tarea completada! +${res.reward.xpAdded} XP`, 'success');
        refreshProfile();
      }
      loadAll();
    } catch {
      showToast('No se pudo actualizar la tarea.', 'error');
    }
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
  const openExamForm = (editing: Exam | null = null) => {
    setExamTitle(editing?.title || '');
    setExamSubjId(editing?.subjectId || '');
    setExamDate(editing?.examDate ? editing.examDate.slice(0, 10) : '');
    setExamTime(editing?.examTime || '');
    setExamSyllabus(editing?.syllabus || '');
    setExamDesc(editing?.description || '');
    setExamPrep(editing?.prepStatus || 'NOT_STARTED');
    setExamModal({ open: true, editing });
  };

  const submitExam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        title: examTitle,
        subjectId: examSubjId || null,
        examDate: new Date(`${examDate}T09:00:00`).toISOString(),
        examTime: examTime || null,
        syllabus: examSyllabus,
        description: examDesc,
        prepStatus: examPrep,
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

  // ========== NOTES HANDLERS ==========
  const openNoteForm = (editing: Note | null = null) => {
    setNoteTitle(editing?.title || '');
    setNoteContent(editing?.content || '');
    setNoteCategory(editing?.category || 'Resumen');
    setNoteSubjId(editing?.subjectId || '');
    setNoteAttachUrl(editing?.attachmentUrl || null);
    setNoteAttachName(editing?.attachmentName || null);
    setNoteModal({ open: true, editing });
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
      const res = await apiFetch<{ reward?: { xpAdded: number } | null }>('/api/academic/grades', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: gradeSubjId,
          assessmentName: gradeName,
          score: Number(gradeScore),
          maxScore: Number(gradeMax),
          gradedAt: new Date(`${gradeDate}T12:00:00`).toISOString(),
          comment: gradeComment,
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
      if (q && !n.title.toLowerCase().includes(q) && !n.content.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [notes, noteSearch, noteCategoryFilter]);

  if (loading) return <LoadingState rows={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Módulo Académico
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Organiza tus asignaturas, deberes, exámenes, apuntes, calendario y calificaciones reales.
          </p>
        </div>
      </div>

      {/* Segmented Navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
        {(
          [
            ['tasks', 'Deberes'],
            ['exams', 'Exámenes'],
            ['calendar', 'Calendario'],
            ['notes', 'Apuntes'],
            ['grades', 'Notas'],
            ['subjects', 'Asignaturas'],
            ['overview', 'Estadísticas'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              tab === k
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB: OVERVIEW / ANALYTICS */}
      {tab === 'overview' && (
        <AcademicAnalytics analytics={analytics} onJumpTab={(t) => setTab(t as AcademicTab)} />
      )}

      {/* TAB: SUBJECTS */}
      {tab === 'subjects' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => openSubjectForm(null)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva asignatura</span>
            </button>
          </div>

          {subjects.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="w-5 h-5" />}
              title="Aún no has creado asignaturas"
              description="Añade tus materias del curso para organizar tareas, apuntes, exámenes y medias."
              actionLabel="Crear primera asignatura"
              onAction={() => openSubjectForm(null)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {subjects.map((subj) => {
                const relTasks = tasks.filter((t) => t.subjectId === subj.id);
                const relExams = exams.filter((e) => e.subjectId === subj.id);
                return (
                  <div
                    key={subj.id}
                    className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="h-3 w-3 rounded-full shrink-0"
                            style={{ backgroundColor: subj.color }}
                          />
                          <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                            {subj.name}
                          </h3>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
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
                      {subj.description && (
                        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                          {subj.description}
                        </p>
                      )}
                      {(subj.teacher || subj.classroom) && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                          {subj.teacher && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 px-2 py-0.5 text-[11px] font-medium border border-blue-100 dark:border-blue-900/40">
                              <User className="w-3 h-3 text-blue-500" />
                              <span className="truncate max-w-[130px]">{subj.teacher}</span>
                            </span>
                          )}
                          {subj.classroom && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 text-[11px]">
                              <MapPin className="w-3 h-3 text-slate-400" />
                              <span className="truncate max-w-[100px]">{subj.classroom}</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3 text-xs text-slate-500 tabular-nums">
                      <span>{relTasks.length} tareas</span>
                      <span aria-hidden="true">·</span>
                      <span>{relExams.length} exámenes</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: TASKS */}
      {tab === 'tasks' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={taskStatusFilter}
                onChange={(e) => setTaskStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
              >
                <option value="ALL">Todos los estados</option>
                <option value="PENDING">Pendientes</option>
                <option value="IN_PROGRESS">En progreso</option>
                <option value="COMPLETED">Completadas</option>
              </select>
              <select
                value={taskSubjectFilter}
                onChange={(e) => setTaskSubjectFilter(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
              >
                <option value="ALL">Todas las asignaturas</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => openTaskForm(null)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva tarea</span>
            </button>
          </div>

          {filteredTasks.length === 0 ? (
            <EmptyState
              icon={<Check className="w-5 h-5" />}
              title="No hay tareas que mostrar"
              description="Todavía no has añadido deberes o no coinciden con los filtros seleccionados."
              actionLabel="Crear primera tarea"
              onAction={() => openTaskForm(null)}
            />
          ) : (
            <div className="glass-panel rounded-2xl divide-y divide-slate-200/70 dark:divide-slate-800">
              {filteredTasks.map((t) => {
                const subj = t.subjectId ? subjectMap.get(t.subjectId) : null;
                return (
                  <div
                    key={t.id}
                    onClick={() => setDetailTask(t)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setDetailTask(t);
                      }
                    }}
                    className="p-4 flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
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
                          className={`text-sm font-medium ${
                            t.status === 'COMPLETED'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {t.title}
                        </p>
                        {t.description && (
                          <p className="mt-0.5 text-xs text-slate-500 line-clamp-1">
                            {t.description}
                          </p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{subj?.name || 'General'}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t.status === 'COMPLETED'
                              ? 'Completada'
                              : t.status === 'IN_PROGRESS'
                              ? 'En progreso'
                              : 'Pendiente'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t.priority === 'HIGH'
                              ? 'Alta'
                              : t.priority === 'LOW'
                              ? 'Baja'
                              : 'Media'}
                          </span>
                          {t.dueDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                Entrega {new Date(t.dueDate).toLocaleDateString('es-ES')}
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
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600"
                        >
                          <BellRing className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openTaskForm(t)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTask(t.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600"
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

      {/* TAB: EXAMS */}
      {tab === 'exams' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => openExamForm(null)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Añadir examen</span>
            </button>
          </div>
          {exams.length === 0 ? (
            <EmptyState
              icon={<Clock className="w-5 h-5" />}
              title="No tienes exámenes registrados"
              description="Registra tus fechas de examen, temario y estado de preparación para verlos en tu calendario."
              actionLabel="Añadir primer examen"
              onAction={() => openExamForm(null)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {exams.map((ex) => {
                const subj = ex.subjectId ? subjectMap.get(ex.subjectId) : null;
                const linkedCount = notes.filter(
                  (n) => !ex.subjectId || n.subjectId === ex.subjectId
                ).length;
                return (
                  <div
                    key={ex.id}
                    onClick={() => setDetailExam(ex)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setDetailExam(ex);
                      }
                    }}
                    className="glass-panel rounded-2xl p-5 space-y-3 cursor-pointer hover:border-blue-400/70 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                          {ex.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {subj?.name || 'General'} ·{' '}
                          <span className="font-mono tabular-nums">
                            {new Date(ex.examDate).toLocaleDateString('es-ES')}
                            {ex.examTime ? ` · ${ex.examTime}` : ''}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => createQuickExamReminder(ex)}
                          title="Recordar 1 día antes"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600"
                        >
                          <BellRing className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openExamForm(ex)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteExam(ex.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {ex.syllabus && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        <span className="font-medium">Temario:</span> {ex.syllabus}
                      </p>
                    )}
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="text-xs font-medium text-blue-600 dark:text-blue-400 tabular-nums">
                        Estado:{' '}
                        {ex.prepStatus === 'READY'
                          ? 'Preparado'
                          : ex.prepStatus === 'IN_PROGRESS'
                          ? 'Repasando'
                          : 'Sin empezar'}
                        {linkedCount > 0 ? ` · ${linkedCount} apuntes` : ''}
                      </div>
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
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/40 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 whitespace-nowrap"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Preparar con IA</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: CALENDAR */}
      {tab === 'calendar' && (
        <AcademicCalendar
          events={events}
          communityEvents={communityEvents}
          tasks={tasks}
          exams={exams}
          subjects={subjects}
          onReload={loadAll}
        />
      )}

      {/* TAB: NOTES */}
      {tab === 'notes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setNoteScopeTab('mine')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  noteScopeTab === 'mine'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Mis apuntes ({notes.length})
              </button>
              <button
                type="button"
                onClick={() => setNoteScopeTab('shared')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  noteScopeTab === 'shared'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Compartidos conmigo ({sharedNotes.length})
              </button>
            </div>

            {noteScopeTab === 'mine' && (
              <button
                type="button"
                onClick={() => openNoteForm(null)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Nuevo apunte</span>
              </button>
            )}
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
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs"
                  />
                </div>
                <select
                  value={noteCategoryFilter}
                  onChange={(e) => setNoteCategoryFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
                >
                  <option value="ALL">Todas las categorías</option>
                  {noteCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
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
                    return (
                      <article
                        key={n.id}
                        onClick={() => setDetailNote(n)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setDetailNote(n);
                          }
                        }}
                        className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer hover:border-blue-400/70 transition-colors"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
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
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteNote(n.id)}
                                className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span>
                              {subj?.name || 'General'} · {n.category}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5" />
                              {isShared ? `Compartido (${n.shareCount || 1})` : 'Privado'}
                            </span>
                          </div>
                          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap line-clamp-4">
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
                              <span className="truncate">{n.attachmentName || 'Archivo adjunto'}</span>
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
                                    aiPrompt: `${n.title}\n\n${n.content || ''}`.slice(0, 4000),
                                  },
                                })
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-blue-300 hover:text-blue-600 whitespace-nowrap shrink-0"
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
                  className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        {sn.title}
                      </h3>
                      <span className="rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 px-2 py-0.5 text-[11px] font-medium shrink-0">
                        {sn.permission === 'DOWNLOAD' ? 'Descarga permitida' : 'Solo lectura'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      De {sn.owner?.displayName || 'Estudiante'} · {sn.subjectName || 'General'} ·{' '}
                      {sn.category}
                    </p>
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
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
                        <span>Adjunto bloqueado (solo lectura): {sn.attachmentName}</span>
                      </span>
                    )
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: GRADES */}
      {tab === 'grades' && (
        <div className="space-y-6">
          <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
            <div>
              <p className="text-xs font-medium text-slate-500">Media general calculada</p>
              <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                {overallAvg !== null ? `${overallAvg} / 10` : '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (subjects.length === 0) {
                  showToast('Crea primero al menos una asignatura.', 'info');
                  setTab('subjects');
                  return;
                }
                setGradeSubjId(subjects[0].id);
                setGradeModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar calificación</span>
            </button>
          </div>

          {bySubjectAvg.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {bySubjectAvg.map((b) => (
                <div
                  key={b.subject.id}
                  className="glass-panel rounded-xl p-4"
                >
                  <p className="text-xs font-medium text-slate-500 truncate">{b.subject.name}</p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {b.averageOnTen !== null ? `${b.averageOnTen}/10` : '—'}
                  </p>
                  <p className="text-[11px] text-slate-400">{b.count} evaluaciones</p>
                </div>
              ))}
            </div>
          )}

          {grades.length === 0 ? (
            <EmptyState
              icon={<Award className="w-5 h-5" />}
              title="Sin calificaciones registradas"
              description="Añade las notas de tus exámenes o trabajos para calcular tus medias reales."
              actionLabel="Registrar primera nota"
              onAction={() => {
                if (subjects.length === 0) setTab('subjects');
                else {
                  setGradeSubjId(subjects[0].id);
                  setGradeModal(true);
                }
              }}
            />
          ) : (
            <div className="glass-panel rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Evaluación</th>
                    <th className="px-4 py-3 font-medium">Asignatura</th>
                    <th className="px-4 py-3 font-medium">Fecha</th>
                    <th className="px-4 py-3 font-medium text-right">Nota</th>
                    <th className="px-4 py-3 font-medium text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {grades.map((g) => (
                    <tr key={g.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {g.assessmentName}
                        </p>
                        {g.comment && <p className="text-xs text-slate-500">{g.comment}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {g.subject?.name || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500">
                        {new Date(g.gradedAt).toLocaleDateString('es-ES')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                        {g.score} / {g.maxScore}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => deleteGrade(g.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== MODALS ==================== */}
      <Modal
        open={subjectModal.open}
        onClose={() => setSubjectModal({ open: false, editing: null })}
        title={subjectModal.editing ? 'Editar asignatura' : 'Nueva asignatura'}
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
        title={taskModal.editing ? 'Editar tarea' : 'Nueva tarea'}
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
            <div>
              <label className="block text-xs font-medium mb-1">Asignatura</label>
              <select
                value={taskSubjId}
                onChange={(e) => setTaskSubjId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">General</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fecha de entrega</label>
              <input
                type="date"
                value={taskDueDate}
                onChange={(e) => setTaskDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Prioridad</label>
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="LOW">Baja</option>
                <option value="MEDIUM">Media</option>
                <option value="HIGH">Alta</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Estado</label>
              <select
                value={taskStatus}
                onChange={(e) =>
                  setTaskStatus(e.target.value as 'PENDING' | 'IN_PROGRESS' | 'COMPLETED')
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="PENDING">Pendiente</option>
                <option value="IN_PROGRESS">En progreso</option>
                <option value="COMPLETED">Completada</option>
              </select>
            </div>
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
        title={examModal.editing ? 'Editar examen' : 'Nuevo examen'}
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Asignatura</label>
              <select
                value={examSubjId}
                onChange={(e) => setExamSubjId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">General</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fecha</label>
              <input
                type="date"
                required
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Hora (opcional)</label>
              <input
                type="time"
                value={examTime}
                onChange={(e) => setExamTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Estado de preparación</label>
            <select
              value={examPrep}
              onChange={(e) =>
                setExamPrep(e.target.value as 'NOT_STARTED' | 'IN_PROGRESS' | 'READY')
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="NOT_STARTED">Sin empezar</option>
              <option value="IN_PROGRESS">Repasando</option>
              <option value="READY">Preparado</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Temario</label>
            <textarea
              rows={2}
              value={examSyllabus}
              onChange={(e) => setExamSyllabus(e.target.value)}
              placeholder="Temas, páginas o conceptos clave..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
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
        title={noteModal.editing ? 'Editar apunte' : 'Nuevo apunte'}
        maxWidthClass="max-w-2xl"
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Asignatura</label>
              <select
                value={noteSubjId}
                onChange={(e) => setNoteSubjId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">General</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Categoría</label>
              <input
                type="text"
                required
                value={noteCategory}
                onChange={(e) => setNoteCategory(e.target.value)}
                placeholder="Resumen, Fórmulas, Esquema..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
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
          <div className="flex items-center justify-between gap-3">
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

      <Modal open={gradeModal} onClose={() => setGradeModal(false)} title="Registrar calificación">
        <form onSubmit={submitGrade} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Asignatura</label>
            <select
              required
              value={gradeSubjId}
              onChange={(e) => setGradeSubjId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Nombre de la evaluación</label>
            <input
              type="text"
              required
              value={gradeName}
              onChange={(e) => setGradeName(e.target.value)}
              placeholder="Examen Trimestre 1"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Calificación</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={gradeScore}
                onChange={(e) => setGradeScore(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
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
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fecha</label>
              <input
                type="date"
                required
                value={gradeDate}
                onChange={(e) => setGradeDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Comentario (opcional)</label>
            <input
              type="text"
              value={gradeComment}
              onChange={(e) => setGradeComment(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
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
              <div>
                <label className="block text-xs font-medium mb-1">Compartir con</label>
                <select
                  value={shareTargetType}
                  onChange={(e) => {
                    const next = e.target.value as 'USER' | 'GROUP' | 'CLASS';
                    setShareTargetType(next);
                    const list =
                      next === 'USER'
                        ? shareCandidates.friends
                        : next === 'GROUP'
                        ? shareCandidates.groups
                        : shareCandidates.classes;
                    setShareTargetId(list[0]?.id || '');
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="USER">Amigo</option>
                  <option value="GROUP">Grupo de estudio</option>
                  <option value="CLASS">Clase académica</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Destinatario</label>
                <select
                  required
                  value={shareTargetId}
                  onChange={(e) => setShareTargetId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="">Selecciona...</option>
                  {(shareTargetType === 'USER'
                    ? shareCandidates.friends
                    : shareTargetType === 'GROUP'
                    ? shareCandidates.groups
                    : shareCandidates.classes
                  ).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Permisos</label>
              <select
                value={sharePermission}
                onChange={(e) => setSharePermission(e.target.value as 'READ_ONLY' | 'DOWNLOAD')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="READ_ONLY">Solo lectura (sin descarga de adjuntos)</option>
                <option value="DOWNLOAD">Permitir descargar adjuntos</option>
              </select>
            </div>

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
        {detailTask && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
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

            {detailTask.description ? (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-4 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {detailTask.description}
              </div>
            ) : (
              <p className="text-xs text-slate-400">Sin descripción adicional.</p>
            )}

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
        )}
      </Modal>

      {/* DETAIL MODAL: EXAM PREP + LINKED NOTES & DAILY LOGS */}
      <Modal
        open={Boolean(detailExam)}
        onClose={() => setDetailExam(null)}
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

          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                  {daysLeft > 0
                    ? `Faltan ${daysLeft} días`
                    : daysLeft === 0
                    ? 'El examen es hoy'
                    : `Realizado hace ${Math.abs(daysLeft)} días`}
                </span>

                <select
                  disabled={updatingExamPrep}
                  value={detailExam.prepStatus}
                  onChange={(e) =>
                    void quickUpdateExamPrep(
                      detailExam,
                      e.target.value as 'NOT_STARTED' | 'IN_PROGRESS' | 'READY'
                    )
                  }
                  aria-label="Estado de preparación"
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium"
                >
                  <option value="NOT_STARTED">Sin empezar</option>
                  <option value="IN_PROGRESS">Repasando</option>
                  <option value="READY">Preparado</option>
                </select>
              </div>

              {(detailExam.syllabus || detailExam.description) && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2 text-xs text-slate-700 dark:text-slate-200">
                  {detailExam.syllabus && (
                    <p>
                      <strong className="text-slate-900 dark:text-white">Temario:</strong>{' '}
                      {detailExam.syllabus}
                    </p>
                  )}
                  {detailExam.description && <p>{detailExam.description}</p>}
                </div>
              )}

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
                          setDetailNote(ln);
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

      {/* DETAIL MODAL: NOTE */}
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
          <div className="space-y-4">
            {detailNote.topicTags && detailNote.topicTags.length > 0 && (
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                Temas: {detailNote.topicTags.join(' · ')}
              </p>
            )}

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-4 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-80 overflow-y-auto">
              {detailNote.content || 'Sin contenido de texto.'}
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
                        aiPrompt: `${detailNote.title}\n\n${detailNote.content || ''}`.slice(0, 4000),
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
                        aiTool: 'whiteboard',
                        subjectId: detailNote.subjectId || null,
                        aiPrompt: `${detailNote.title}\n\n${detailNote.content || ''}`.slice(0, 3000),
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
      </Modal>
    </div>
  );
}
