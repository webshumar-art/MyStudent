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
import { CalendarDatePicker } from '../../components/ui/CalendarDatePicker.tsx';
import { TimePicker } from '../../components/ui/TimePicker.tsx';
import {
  Button,
  Input,
  SegmentedControl,
  Select,
  Textarea,
} from '../../components/ui/FormControls.tsx';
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
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ms-text)]">
            Recordatorios inteligentes
          </h1>
          <p className="text-sm text-[var(--ms-text-muted)]">
            Configura avisos con anticipación para exámenes, deberes, eventos, estudio y objetivos académicos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={syncing}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />}
            onClick={syncNow}
          >
            Comprobar avisos
          </Button>

          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => openModal(null, 'EXAM')}
          >
            Nuevo recordatorio
          </Button>
        </div>
      </div>

      {/* Honest Delivery Infrastructure Notice */}
      <div className="ms-surface rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--ms-text-muted)]">
        <div className="flex items-start gap-3">
          <BellRing className="w-4 h-4 text-[var(--ms-electric)] shrink-0 mt-0.5" />
          <p>
            Los avisos vencidos se entregan automáticamente en tu{' '}
            <strong className="font-semibold text-[var(--ms-text)]">
              Centro de Notificaciones
            </strong>{' '}
            y, si los activas en tu cuenta, por{' '}
            <strong className="font-semibold text-[var(--ms-text)]">
              Web Push
            </strong>{' '}
            en este dispositivo.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent('mystudent:open-settings', { detail: { tab: 'notifications' } })
            )
          }
        >
          Configurar Push y Correo
        </Button>
      </div>

      {/* Smart Suggestions from Real Upcoming Tasks/Exams */}
      {suggestions.length > 0 && (
        <section className="rounded-2xl border border-[rgba(var(--ms-accent-rgb),0.28)] bg-[rgba(var(--ms-accent-rgb),0.06)] p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ms-electric)]">
            <Sparkles className="w-4 h-4" />
            <span>Sugerencias basadas en tu agenda próxima</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {suggestions.map((s) => (
              <div
                key={s.key}
                className="ms-surface rounded-xl p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--ms-text)] truncate">
                    {s.title}
                  </p>
                  <p className="text-xs text-[var(--ms-text-muted)] truncate">{s.reason}</p>
                </div>
                <Button variant="primary" size="sm" onClick={() => acceptSuggestion(s)}>
                  Activar aviso
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filter Tabs */}
      <SegmentedControl<'ALL' | 'ACTIVE' | ReminderType>
        size="sm"
        value={filterType}
        onChange={setFilterType}
        className="w-full sm:w-auto overflow-x-auto"
        options={[
          { value: 'ALL', label: 'Todos' },
          { value: 'ACTIVE', label: 'Activos' },
          { value: 'EXAM', label: 'Exámenes' },
          { value: 'TASK', label: 'Deberes' },
          { value: 'STUDY', label: 'Estudio' },
          { value: 'EVENT', label: 'Eventos' },
          { value: 'GOAL', label: 'Objetivos' },
        ]}
      />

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
        <div className="ms-surface rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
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
            <Select
              label="Tipo"
              value={reminderType}
              onChange={(val) => {
                setReminderType(val as ReminderType);
                setTargetId('');
              }}
              options={[
                { value: 'EXAM', label: 'Examen' },
                { value: 'TASK', label: 'Deberes / Tarea' },
                { value: 'EVENT', label: 'Evento' },
                { value: 'STUDY', label: 'Sesión de estudio' },
                { value: 'GOAL', label: 'Objetivo académico' },
              ]}
            />

            <Select
              label="Frecuencia"
              value={frequency}
              onChange={(val) => setFrequency(val as ReminderFrequency)}
              options={[
                { value: 'ONCE', label: 'Una vez' },
                { value: 'DAILY', label: 'Diario' },
                { value: 'WEEKLY', label: 'Semanal' },
              ]}
            />
          </div>

          {/* Link existing exam/task/event if applicable */}
          {reminderType === 'EXAM' && exams.length > 0 && (
            <Select
              label="Vincular examen (opcional)"
              value={targetId}
              onChange={handleLinkTarget}
              options={[
                { value: '', label: 'Personalizado' },
                ...exams.map((ex) => ({
                  value: ex.id,
                  label: `${ex.title} (${new Date(ex.examDate).toLocaleDateString('es-ES')})`,
                })),
              ]}
            />
          )}

          {reminderType === 'TASK' && tasks.length > 0 && (
            <Select
              label="Vincular tarea pendiente (opcional)"
              value={targetId}
              onChange={handleLinkTarget}
              options={[
                { value: '', label: 'Personalizado' },
                ...tasks.map((t) => ({
                  value: t.id,
                  label: `${t.title}${t.dueDate ? ` (${new Date(t.dueDate).toLocaleDateString('es-ES')})` : ''}`,
                })),
              ]}
            />
          )}

          {reminderType === 'EVENT' && events.length > 0 && (
            <Select
              label="Vincular evento del calendario (opcional)"
              value={targetId}
              onChange={handleLinkTarget}
              options={[
                { value: '', label: 'Personalizado' },
                ...events.map((ev) => ({
                  value: ev.id,
                  label: `${ev.title} (${new Date(ev.startAt).toLocaleDateString('es-ES')})`,
                })),
              ]}
            />
          )}

          <Input
            label="Título del recordatorio"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Repasar Física antes del examen"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <CalendarDatePicker
              label="Fecha"
              value={(targetAtInput || '').slice(0, 10)}
              onChange={(dateStr) => {
                const timePart = (targetAtInput.split('T')[1] || '09:00').slice(0, 5);
                setTargetAtInput(`${dateStr}T${timePart}`);
              }}
              required
            />

            <TimePicker
              label="Hora"
              value={(targetAtInput.split('T')[1] || '09:00').slice(0, 5)}
              onChange={(hhmm) => {
                const datePart = (targetAtInput || '').slice(0, 10) || toLocalDateTimeInput(new Date()).slice(0, 10);
                setTargetAtInput(`${datePart}T${hhmm}`);
              }}
              required
            />

            <Select
              label="Anticipación"
              value={String(offsetMinutes)}
              onChange={(val) => setOffsetMinutes(Number(val))}
              options={OFFSET_OPTIONS.map((o) => ({
                value: String(o.minutes),
                label: o.label,
              }))}
            />
          </div>

          {subjects.length > 0 && (
            <Select
              label="Asignatura (opcional)"
              value={subjectId}
              onChange={setSubjectId}
              options={[
                { value: '', label: 'Ninguna' },
                ...subjects.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
          )}

          <Textarea
            label="Nota adicional (opcional)"
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Detalles para incluir en la notificación..."
          />

          {previewTriggerDate && (
            <div className="ms-surface-inset rounded-xl px-3.5 py-2.5 text-xs text-[var(--ms-text)] font-mono tabular-nums">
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
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {saving ? 'Guardando...' : editing ? 'Guardar cambios' : 'Crear recordatorio'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
