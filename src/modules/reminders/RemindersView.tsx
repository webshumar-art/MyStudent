import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  Edit3,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import type {
  AcademicTask,
  CalendarEvent,
  Exam,
  ReminderFrequency,
  ReminderItem,
  ReminderType,
  SmartReminderSuggestion,
  Subject,
} from '../../types/mystudent.ts';

const TYPE_LABELS: Record<ReminderType, string> = {
  EXAM: 'Examen',
  TASK: 'Deberes',
  EVENT: 'Evento',
  STUDY: 'Estudio',
  GOAL: 'Objetivo',
};

const FREQ_LABELS: Record<ReminderFrequency, string> = {
  ONCE: 'Una vez',
  DAILY: 'Diario',
  WEEKLY: 'Semanal',
};

const OFFSET_OPTIONS: Array<{ minutes: number; label: string }> = [
  { minutes: 0, label: 'A la hora exacta' },
  { minutes: 15, label: '15 minutos antes' },
  { minutes: 30, label: '30 minutos antes' },
  { minutes: 60, label: '1 hora antes' },
  { minutes: 180, label: '3 horas antes' },
  { minutes: 1440, label: '1 día antes' },
  { minutes: 2880, label: '2 días antes' },
];

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function RemindersView() {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [suggestions, setSuggestions] = useState<SmartReminderSuggestion[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [tasks, setTasks] = useState<AcademicTask[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);

  const [filterType, setFilterType] = useState<'ALL' | 'ACTIVE' | ReminderType>('ALL');
  const [syncing, setSyncing] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ReminderItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [reminderType, setReminderType] = useState<ReminderType>('EXAM');
  const [targetId, setTargetId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetAtInput, setTargetAtInput] = useState(() => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return toLocalDateTimeInput(d);
  });
  const [offsetMinutes, setOffsetMinutes] = useState(1440);
  const [frequency, setFrequency] = useState<ReminderFrequency>('ONCE');

  const loadAll = useCallback(async () => {
    try {
      const res = await apiFetch<{
        reminders: ReminderItem[];
        suggestions: SmartReminderSuggestion[];
        subjects: Subject[];
        tasks: AcademicTask[];
        exams: Exam[];
        events: CalendarEvent[];
      }>('/api/reminders');
      setReminders(res.reminders);
      setSuggestions(res.suggestions);
      setSubjects(res.subjects);
      setTasks(res.tasks);
      setExams(res.exams);
      setEvents(res.events);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron cargar los recordatorios.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openModal = (item: ReminderItem | null = null, presetType: ReminderType = 'EXAM') => {
    setEditing(item);
    if (item) {
      setReminderType(item.reminderType);
      setTargetId(item.targetId || '');
      setSubjectId(item.subjectId || '');
      setTitle(item.title);
      setMessage(item.message || '');
      const baseDt = item.targetAt || item.nextTriggerAt;
      setTargetAtInput(baseDt ? toLocalDateTimeInput(new Date(baseDt)) : toLocalDateTimeInput(new Date()));
      setOffsetMinutes(item.offsetMinutes ?? 0);
      setFrequency(item.frequency || 'ONCE');
    } else {
      setReminderType(presetType);
      setTargetId('');
      setSubjectId('');
      setTitle('');
      setMessage('');
      setTargetAtInput(toLocalDateTimeInput(new Date(Date.now() + 24 * 60 * 60 * 1000)));
      setOffsetMinutes(presetType === 'STUDY' || presetType === 'GOAL' ? 0 : 1440);
      setFrequency(presetType === 'STUDY' ? 'DAILY' : 'ONCE');
    }
    setModalOpen(true);
  };

  const handleLinkTarget = (id: string) => {
    setTargetId(id);
    if (!id) return;

    if (reminderType === 'EXAM') {
      const ex = exams.find((e) => e.id === id);
      if (ex) {
        setTitle(ex.title);
        setSubjectId(ex.subjectId || '');
        const dt = new Date(ex.examDate);
        if (ex.examTime && /^\d{2}:\d{2}/.test(ex.examTime)) {
          const [hh, mm] = ex.examTime.split(':').map(Number);
          dt.setHours(hh, mm, 0, 0);
        }
        setTargetAtInput(toLocalDateTimeInput(dt));
      }
    } else if (reminderType === 'TASK') {
      const t = tasks.find((tk) => tk.id === id);
      if (t) {
        setTitle(t.title);
        setSubjectId(t.subjectId || '');
        if (t.dueDate) setTargetAtInput(toLocalDateTimeInput(new Date(t.dueDate)));
      }
    } else if (reminderType === 'EVENT') {
      const ev = events.find((e) => e.id === id);
      if (ev) {
        setTitle(ev.title);
        setSubjectId(ev.subjectId || '');
        setTargetAtInput(toLocalDateTimeInput(new Date(ev.startAt)));
      }
    }
  };

  const previewTriggerDate = useMemo(() => {
    if (!targetAtInput) return null;
    const base = new Date(targetAtInput);
    if (isNaN(base.getTime())) return null;
    return new Date(base.getTime() - offsetMinutes * 60000);
  }, [targetAtInput, offsetMinutes]);

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetAtInput) return;
    setSaving(true);
    try {
      const targetIso = new Date(targetAtInput).toISOString();
      const payload = {
        reminderType,
        targetId: targetId || null,
        subjectId: subjectId || null,
        title: title.trim(),
        message: message.trim(),
        targetAt: targetIso,
        offsetMinutes,
        frequency,
      };
      if (editing) {
        await apiFetch(`/api/reminders/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Recordatorio actualizado.', 'success');
      } else {
        await apiFetch('/api/reminders', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Recordatorio guardado.', 'success');
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el recordatorio.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const acceptSuggestion = async (s: SmartReminderSuggestion) => {
    try {
      await apiFetch('/api/reminders', {
        method: 'POST',
        body: JSON.stringify({
          reminderType: s.reminderType,
          targetId: s.targetId,
          subjectId: s.subjectId,
          title: s.title,
          message: s.reason,
          targetAt: s.targetAt,
          offsetMinutes: s.suggestedOffsetMinutes,
          frequency: 'ONCE',
        }),
      });
      showToast(`Recordatorio creado para "${s.title}".`, 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el recordatorio.', 'error');
    }
  };

  const toggleActive = async (item: ReminderItem) => {
    try {
      await apiFetch(`/api/reminders/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      await loadAll();
    } catch {
      showToast('No se pudo actualizar el estado.', 'error');
    }
  };

  const deleteReminder = async (id: string) => {
    try {
      await apiFetch(`/api/reminders/${id}`, { method: 'DELETE' });
      showToast('Recordatorio eliminado.', 'info');
      await loadAll();
    } catch {
      showToast('No se pudo eliminar.', 'error');
    }
  };

  const syncNow = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch<{ triggeredCount: number }>('/api/reminders/sync', {
        method: 'POST',
      });
      showToast(
        res.triggeredCount > 0
          ? `${res.triggeredCount} aviso(s) enviado(s) al Centro de Notificaciones.`
          : 'No hay avisos vencidos en este momento.',
        res.triggeredCount > 0 ? 'success' : 'info'
      );
      await loadAll();
    } catch {
      showToast('Error al comprobar recordatorios.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const filtered = useMemo(() => {
    return reminders.filter((r) => {
      if (filterType === 'ACTIVE') return r.isActive;
      if (filterType !== 'ALL' && r.reminderType !== filterType) return false;
      return true;
    });
  }, [reminders, filterType]);

  if (loading) return <LoadingState rows={5} label="Cargando recordatorios" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Recordatorios inteligentes
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configura avisos con anticipación para exámenes, deberes, eventos, estudio y objetivos académicos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncing}
            onClick={syncNow}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Comprobar avisos</span>
          </button>

          <button
            type="button"
            onClick={() => openModal(null, 'EXAM')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo recordatorio</span>
          </button>
        </div>
      </div>

      {/* Honest Delivery Infrastructure Notice */}
      <div className="glass-panel rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
        <div className="flex items-start gap-3">
          <BellRing className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <p>
            Los avisos vencidos se entregan automáticamente en tu{' '}
            <strong className="font-medium text-slate-900 dark:text-slate-200">
              Centro de Notificaciones
            </strong>{' '}
            y, si los activas en tu cuenta, por{' '}
            <strong className="font-medium text-slate-900 dark:text-slate-200">
              Web Push
            </strong>{' '}
            en este dispositivo.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent('mystudent:open-settings', { detail: { tab: 'notifications' } })
            )
          }
          className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          Configurar Push y Correo
        </button>
      </div>

      {/* Smart Suggestions from Real Upcoming Tasks/Exams */}
      {suggestions.length > 0 && (
        <section className="rounded-2xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-300">
            <Sparkles className="w-4 h-4" />
            <span>Sugerencias basadas en tu agenda próxima</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {suggestions.map((s) => (
              <div
                key={s.key}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {s.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{s.reason}</p>
                </div>
                <button
                  type="button"
                  onClick={() => acceptSuggestion(s)}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  Activar aviso
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filter Tabs */}
      <div className="glass-control flex items-center gap-1 overflow-x-auto p-1 rounded-xl">
        {(
          [
            ['ALL', 'Todos'],
            ['ACTIVE', 'Activos'],
            ['EXAM', 'Exámenes'],
            ['TASK', 'Deberes'],
            ['STUDY', 'Estudio'],
            ['EVENT', 'Eventos'],
            ['GOAL', 'Objetivos'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilterType(k)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              filterType === k
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Reminders List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-5 h-5" />}
          title="No hay recordatorios en esta vista"
          description="Crea un recordatorio para exámenes, deberes, sesiones de estudio u objetivos académicos."
          actionLabel="Crear recordatorio"
          onAction={() => openModal(null, 'EXAM')}
        />
      ) : (
        <div className="glass-panel rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((item) => {
            const offsetLabel =
              OFFSET_OPTIONS.find((o) => o.minutes === item.offsetMinutes)?.label ||
              `${item.offsetMinutes} min antes`;

            return (
              <div key={item.id} className="p-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleActive(item)}
                    title={item.isActive ? 'Pausar recordatorio' : 'Reactivar recordatorio'}
                    className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-md border shrink-0 transition-colors ${
                      item.isActive
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 dark:border-slate-600 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-medium ${
                          item.isActive
                            ? 'text-slate-900 dark:text-white'
                            : 'text-slate-400 line-through'
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {TYPE_LABELS[item.reminderType]}
                        {item.subject ? ` · ${item.subject.name}` : ''}
                      </span>
                    </div>

                    {item.message && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{item.message}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        {item.nextTriggerAt
                          ? `Próximo aviso: ${new Date(item.nextTriggerAt).toLocaleString('es-ES', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : item.lastTriggeredAt
                          ? `Enviado el ${new Date(item.lastTriggeredAt).toLocaleDateString('es-ES')}`
                          : 'Inactivo'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{offsetLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{FREQ_LABELS[item.frequency]}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openModal(item)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Editar"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteReminder(item.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                    title="Eliminar"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT REMINDER MODAL */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar recordatorio' : 'Nuevo recordatorio inteligente'}
      >
        <form onSubmit={submitForm} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tipo
              </label>
              <select
                value={reminderType}
                onChange={(e) => {
                  setReminderType(e.target.value as ReminderType);
                  setTargetId('');
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="EXAM">Examen</option>
                <option value="TASK">Deberes / Tarea</option>
                <option value="EVENT">Evento</option>
                <option value="STUDY">Sesión de estudio</option>
                <option value="GOAL">Objetivo académico</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Frecuencia
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as ReminderFrequency)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="ONCE">Una vez</option>
                <option value="DAILY">Diario</option>
                <option value="WEEKLY">Semanal</option>
              </select>
            </div>
          </div>

          {/* Link existing exam/task/event if applicable */}
          {reminderType === 'EXAM' && exams.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Vincular examen (opcional)
              </label>
              <select
                value={targetId}
                onChange={(e) => handleLinkTarget(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Personalizado</option>
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({new Date(ex.examDate).toLocaleDateString('es-ES')})
                  </option>
                ))}
              </select>
            </div>
          )}

          {reminderType === 'TASK' && tasks.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Vincular tarea pendiente (opcional)
              </label>
              <select
                value={targetId}
                onChange={(e) => handleLinkTarget(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Personalizado</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                    {t.dueDate ? ` (${new Date(t.dueDate).toLocaleDateString('es-ES')})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {reminderType === 'EVENT' && events.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Vincular evento del calendario (opcional)
              </label>
              <select
                value={targetId}
                onChange={(e) => handleLinkTarget(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Personalizado</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({new Date(ev.startAt).toLocaleDateString('es-ES')})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Título del recordatorio
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Repasar Física antes del examen"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Fecha y hora de referencia
              </label>
              <input
                type="datetime-local"
                required
                value={targetAtInput}
                onChange={(e) => setTargetAtInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Anticipación
              </label>
              <select
                value={offsetMinutes}
                onChange={(e) => setOffsetMinutes(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {OFFSET_OPTIONS.map((o) => (
                  <option key={o.minutes} value={o.minutes}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {subjects.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Asignatura (opcional)
              </label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Ninguna</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Nota adicional (opcional)
            </label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Detalles para incluir en la notificación..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          {previewTriggerDate && (
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
              Aviso programado para:{' '}
              {previewTriggerDate.toLocaleString('es-ES', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Guardando...' : editing ? 'Guardar cambios' : 'Crear recordatorio'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
