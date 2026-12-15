import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  FolderOpen,
  GraduationCap,
  MoreVertical,
  RefreshCw,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import type { AcademicTask, Exam, Note, Subject } from '../../types/mystudent.ts';

interface ClassItem {
  id: string;
  name: string;
  description?: string;
  course?: string;
  educationLevel?: string;
  memberCount?: number;
}

type ClassroomTab = 'stream' | 'classwork' | 'notes';

export function ClassroomQuickSwitchView({ customTitle }: { customTitle?: string }) {
  const { profile } = useAuth();
  const [tab, setTab] = useState<ClassroomTab>('stream');
  const [loading, setLoading] = useState(true);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [tasks, setTasks] = useState<AcademicTask[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('ALL');

  const loadData = useCallback(async () => {
    setLoading(true);
    const [subRes, taskRes, examRes, noteRes, clsRes] = await Promise.allSettled([
      apiFetch<{ subjects?: Subject[] }>('/api/academic/subjects'),
      apiFetch<{ tasks?: AcademicTask[] }>('/api/academic/tasks'),
      apiFetch<{ exams?: Exam[] }>('/api/academic/exams'),
      apiFetch<{ notes?: Note[] }>('/api/academic/notes'),
      apiFetch<{ classes?: ClassItem[] }>('/api/classes'),
    ]);

    if (subRes.status === 'fulfilled') setSubjects(subRes.value.subjects || []);
    if (taskRes.status === 'fulfilled') setTasks(taskRes.value.tasks || []);
    if (examRes.status === 'fulfilled') setExams(examRes.value.exams || []);
    if (noteRes.status === 'fulfilled') setNotes(noteRes.value.notes || []);
    if (clsRes.status === 'fulfilled') setClasses(clsRes.value.classes || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const subjectMap = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of subjects) map.set(s.id, s);
    return map;
  }, [subjects]);

  const filteredTasks = useMemo(
    () =>
      selectedSubjectId === 'ALL'
        ? tasks
        : tasks.filter((t) => t.subjectId === selectedSubjectId),
    [tasks, selectedSubjectId]
  );

  const filteredExams = useMemo(
    () =>
      selectedSubjectId === 'ALL'
        ? exams
        : exams.filter((e) => e.subjectId === selectedSubjectId),
    [exams, selectedSubjectId]
  );

  const filteredNotes = useMemo(
    () =>
      selectedSubjectId === 'ALL'
        ? notes
        : notes.filter((n) => n.subjectId === selectedSubjectId),
    [notes, selectedSubjectId]
  );

  const pendingTasks = useMemo(
    () => filteredTasks.filter((t) => t.status !== 'COMPLETED'),
    [filteredTasks]
  );

  const activeSubject =
    selectedSubjectId !== 'ALL' ? subjectMap.get(selectedSubjectId) : undefined;
  const headerBannerTitle =
    customTitle?.trim() ||
    activeSubject?.name ||
    classes[0]?.name ||
    `${profile?.course || 'Estudios'} · Aula Virtual`;
  const headerSubtitle =
    activeSubject?.teacher
      ? `Docente: ${activeSubject.teacher}`
      : profile?.educationLevel
      ? `${profile.educationLevel}${profile.course ? ` · ${profile.course}` : ''}`
      : 'Espacio de asignaturas y entregas';

  if (loading) {
    return <LoadingState rows={4} label="Cargando aula y entregas..." />;
  }

  return (
    <div className="space-y-5">
      {/* Classroom Navigation Strip */}
      <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2 pb-3 text-sm font-bold text-slate-800 dark:text-slate-100">
              <GraduationCap className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span>Classroom</span>
            </div>

            <nav aria-label="Navegación del aula" className="flex items-center gap-1">
              {(
                [
                  ['stream', 'Tablón'],
                  ['classwork', 'Trabajo de clase'],
                  ['notes', 'Material y apuntes'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`px-4 pb-3 pt-1 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                    tab === id
                      ? 'border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2 pb-2.5">
            {subjects.length > 0 && (
              <div className="min-w-[190px]">
                <Select
                  value={selectedSubjectId}
                  onChange={setSelectedSubjectId}
                  options={[
                    { value: 'ALL', label: `Todas las asignaturas (${subjects.length})` },
                    ...subjects.map((s) => ({ value: s.id, label: s.name })),
                  ]}
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => void loadData()}
              title="Actualizar datos del aula"
              className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Hero Subject Banner */}
        <div className="p-5 sm:p-6">
          <div className="rounded-2xl bg-gradient-to-r from-emerald-700 via-teal-700 to-sky-700 text-white p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4 shadow-sm">
            <div className="space-y-1">
              <p className="text-xs font-medium text-emerald-100/90 uppercase tracking-wider">
                Curso activo
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                {headerBannerTitle}
              </h2>
              <p className="text-sm text-emerald-50/90">{headerSubtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums">
              <span className="rounded-xl bg-white/15 backdrop-blur px-3 py-1.5">
                {subjects.length} asignaturas
              </span>
              <span className="rounded-xl bg-white/15 backdrop-blur px-3 py-1.5">
                {pendingTasks.length} entregas pendientes
              </span>
              <span className="rounded-xl bg-white/15 backdrop-blur px-3 py-1.5">
                {filteredNotes.length} apuntes
              </span>
            </div>
          </div>

          {/* Body */}
          {tab === 'stream' && (
            <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Sidebar: Upcoming Deadlines */}
              <aside className="lg:col-span-4 space-y-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Próximas entregas
                    </h3>
                    <CalendarClock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  {pendingTasks.length === 0 && filteredExams.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                      No tienes entregas ni exámenes pendientes en este filtro.
                    </p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {pendingTasks.slice(0, 4).map((t) => (
                        <div
                          key={t.id}
                          className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2"
                        >
                          <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {t.title}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                            {t.dueDate
                              ? `Fecha límite: ${new Date(t.dueDate).toLocaleDateString('es-ES')}`
                              : 'Sin fecha límite'}
                          </p>
                        </div>
                      ))}
                      {filteredExams.slice(0, 3).map((ex) => (
                        <div
                          key={ex.id}
                          className="rounded-xl border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20 px-3 py-2"
                        >
                          <p className="font-semibold text-amber-900 dark:text-amber-200 truncate">
                            Examen: {ex.title}
                          </p>
                          <p className="text-[11px] text-amber-700 dark:text-amber-300 tabular-nums mt-0.5">
                            {new Date(ex.examDate).toLocaleDateString('es-ES')}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setTab('classwork')}
                    className="w-full text-right text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Ver todo →
                  </button>
                </div>

                {classes.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      <span>Mis grupos de clase</span>
                    </h3>
                    <div className="space-y-1.5 text-xs">
                      {classes.slice(0, 4).map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-950/60 px-3 py-2"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {c.name}
                          </span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {c.memberCount ?? 0} miembros
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </aside>

              {/* Right Stream: Real Assignments, Exams & Notes Feed */}
              <div className="lg:col-span-8 space-y-3">
                {filteredTasks.length === 0 &&
                filteredExams.length === 0 &&
                filteredNotes.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
                    <BookOpen className="w-7 h-7 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      El tablón está al día
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tus asignaturas, tareas y apuntes reales aparecerán aquí organizados automáticamente.
                    </p>
                  </div>
                ) : (
                  <>
                    {filteredTasks.slice(0, 6).map((t) => {
                      const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
                      const done = t.status === 'COMPLETED';
                      return (
                        <div
                          key={`task-${t.id}`}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-start justify-between gap-3 hover:border-emerald-300 dark:hover:border-emerald-800 transition-colors"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                                done
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                  : 'bg-teal-600 text-white'
                              }`}
                            >
                              {done ? (
                                <CheckCircle2 className="w-5 h-5" />
                              ) : (
                                <ClipboardList className="w-5 h-5" />
                              )}
                            </div>
                            <div className="min-w-0 space-y-1">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {subj ? `${subj.name}: ` : 'Tarea publicada: '}
                                {t.title}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                                {t.description || 'Actividad asignada en el plan académico de estudio.'}
                              </p>
                              <p className="text-[11px] text-slate-400 tabular-nums">
                                {done ? 'Completada' : 'Pendiente'} · Prioridad {t.priority || 'MEDIA'}
                                {t.dueDate
                                  ? ` · Entrega ${new Date(t.dueDate).toLocaleDateString('es-ES')}`
                                  : ''}
                              </p>
                            </div>
                          </div>
                          <MoreVertical className="w-4 h-4 text-slate-400 shrink-0" />
                        </div>
                      );
                    })}

                    {filteredNotes.slice(0, 4).map((n) => {
                      const subj = n.subjectId ? subjectMap.get(n.subjectId) : undefined;
                      return (
                        <div
                          key={`note-${n.id}`}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-start justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 space-y-1">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                Material: {n.title}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                                {n.content || 'Apuntes de clase y material de repaso.'}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {subj?.name || n.category || 'Material académico'}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'classwork' && (
            <div className="mt-6 space-y-4">
              {filteredTasks.length === 0 && filteredExams.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No hay tareas ni evaluaciones registradas todavía.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {filteredTasks.map((t) => {
                    const subj = t.subjectId ? subjectMap.get(t.subjectId) : undefined;
                    return (
                      <div
                        key={t.id}
                        className="px-4 py-3.5 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ClipboardList className="w-4 h-4 text-emerald-600 shrink-0" />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              {t.title}
                            </p>
                            <p className="text-slate-500 truncate">
                              {subj?.name || 'General'} · {t.status}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-slate-500 tabular-nums shrink-0">
                          {t.dueDate ? new Date(t.dueDate).toLocaleDateString('es-ES') : 'Abierta'}
                        </span>
                      </div>
                    );
                  })}
                  {filteredExams.map((ex) => {
                    const subj = ex.subjectId ? subjectMap.get(ex.subjectId) : undefined;
                    return (
                      <div
                        key={ex.id}
                        className="px-4 py-3.5 bg-amber-50/40 dark:bg-amber-950/15 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <GraduationCap className="w-4 h-4 text-amber-600 shrink-0" />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              Evaluación: {ex.title}
                            </p>
                            <p className="text-slate-500 truncate">
                              {subj?.name || 'General'} · Estado {ex.prepStatus}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                          {new Date(ex.examDate).toLocaleDateString('es-ES')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'notes' && (
            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredNotes.length === 0 ? (
                <p className="col-span-full text-xs text-slate-500 py-8 text-center">
                  No hay apuntes guardados todavía en tu biblioteca académica.
                </p>
              ) : (
                filteredNotes.map((n) => {
                  const subj = n.subjectId ? subjectMap.get(n.subjectId) : undefined;
                  return (
                    <article
                      key={n.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>{subj?.name || n.category || 'Apunte'}</span>
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {new Date(n.updatedAt || n.createdAt).toLocaleDateString('es-ES')}
                        </span>
                      </div>
                      <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {n.title}
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap line-clamp-4 leading-relaxed">
                        {n.content || 'Sin contenido textual.'}
                      </p>
                    </article>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
