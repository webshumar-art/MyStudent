import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Clock,
  Coffee,
  Copy,
  Edit3,
  Layers,
  MapPin,
  Plus,
  Repeat,
  Trash2,
  User,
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
  Checkbox,
  Input,
  SegmentedControl,
  Select,
} from '../../components/ui/FormControls.tsx';
import type { ScheduleEntry, Subject } from '../../types/mystudent.ts';

const DAYS: Array<{ day: number; short: string; label: string }> = [
  { day: 1, short: 'Lun', label: 'Lunes' },
  { day: 2, short: 'Mar', label: 'Martes' },
  { day: 3, short: 'Mié', label: 'Miércoles' },
  { day: 4, short: 'Jue', label: 'Jueves' },
  { day: 5, short: 'Vie', label: 'Viernes' },
  { day: 6, short: 'Sáb', label: 'Sábado' },
  { day: 7, short: 'Dom', label: 'Domingo' },
];

const COLOR_PALETTE = [
  '#2563EB',
  '#0F766E',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#0284C7',
  '#059669',
  '#334155',
];

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(mins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, mins));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function ScheduleView() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [showWeekends, setShowWeekends] = useState(false);
  const [alternatingEnabled, setAlternatingEnabled] = useState(false);
  const [weekAStart, setWeekAStart] = useState('2026-01-05');
  const [weekFilter, setWeekFilter] = useState<'ALL' | 'A' | 'B'>('ALL');

  // Mobile active day (1=Mon..7=Sun)
  const [mobileDay, setMobileDay] = useState<number>(() => {
    const jsDay = new Date().getDay();
    const iso = jsDay === 0 ? 7 : jsDay;
    return iso <= 5 ? iso : 1;
  });

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'single' | 'bulk'>('single');
  const [editing, setEditing] = useState<ScheduleEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [forceSubmit, setForceSubmit] = useState(false);

  // Form fields
  const [entryType, setEntryType] = useState<'CLASS' | 'BREAK'>('CLASS');
  const [weekPattern, setWeekPattern] = useState<'ALL' | 'A' | 'B'>('ALL');
  const [subjectId, setSubjectId] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [classroom, setClassroom] = useState('');
  const [teacher, setTeacher] = useState('');
  const [color, setColor] = useState(COLOR_PALETTE[0]);
  const [notes, setNotes] = useState('');

  // Bulk creation fields
  const [bulkDays, setBulkDays] = useState<number[]>([1, 3, 5]);
  const [customHoursPerDay, setCustomHoursPerDay] = useState(false);
  const [dayHours, setDayHours] = useState<Record<number, { startTime: string; endTime: string }>>({});

  // Copy day modal state
  const [copyDayModalOpen, setCopyDayModalOpen] = useState(false);
  const [copyFromDay, setCopyFromDay] = useState(1);
  const [copyToDays, setCopyToDays] = useState<number[]>([]);
  const [copyingDay, setCopyingDay] = useState(false);

  // Duplicate single entry modal
  const [dupTarget, setDupTarget] = useState<ScheduleEntry | null>(null);
  const [dupDays, setDupDays] = useState<number[]>([]);
  const [duplicating, setDuplicating] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ScheduleEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadSchedule = useCallback(async () => {
    try {
      const res = await apiFetch<{
        entries: ScheduleEntry[];
        subjects: Subject[];
        showWeekends: boolean;
        alternatingEnabled?: boolean;
        weekAStart?: string | null;
      }>('/api/schedule');
      setEntries(res.entries);
      setSubjects(res.subjects);
      setShowWeekends(res.showWeekends);
      setAlternatingEnabled(Boolean(res.alternatingEnabled));
      if (res.weekAStart) setWeekAStart(res.weekAStart);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar el horario.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadSchedule();
  }, [loadSchedule]);

  const visibleDays = useMemo(
    () => (showWeekends ? DAYS : DAYS.slice(0, 5)),
    [showWeekends]
  );

  useEffect(() => {
    if (!showWeekends && mobileDay > 5) {
      setMobileDay(1);
    }
  }, [showWeekends, mobileDay]);

  const toggleWeekends = async () => {
    const next = !showWeekends;
    setShowWeekends(next);
    try {
      await apiFetch('/api/schedule/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ showWeekends: next }),
      });
    } catch {
      setShowWeekends(!next);
      showToast('No se pudo actualizar la preferencia.', 'error');
    }
  };

  const toggleAlternating = async () => {
    const next = !alternatingEnabled;
    setAlternatingEnabled(next);
    if (!next) setWeekFilter('ALL');
    try {
      await apiFetch('/api/schedule/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ alternatingEnabled: next, weekAStart }),
      });
    } catch {
      setAlternatingEnabled(!next);
      showToast('No se pudo actualizar la configuración de semanas alternas.', 'error');
    }
  };

  const updateWeekAStart = async (nextDate: string) => {
    setWeekAStart(nextDate);
    try {
      await apiFetch('/api/schedule/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ weekAStart: nextDate }),
      });
    } catch {
      showToast('No se pudo guardar la fecha base de Semana A.', 'error');
    }
  };

  const openForm = (
    entry: ScheduleEntry | null = null,
    presetDay = 1,
    presetStart = '09:00',
    mode: 'single' | 'bulk' = 'single'
  ) => {
    setEditing(entry);
    setModalMode(mode);
    setForceSubmit(false);
    if (entry) {
      setEntryType(entry.entryType === 'BREAK' ? 'BREAK' : 'CLASS');
      setWeekPattern(entry.weekPattern === 'A' || entry.weekPattern === 'B' ? entry.weekPattern : 'ALL');
      setSubjectId(entry.subjectId || '');
      setSubjectName(entry.subjectName);
      setDayOfWeek(entry.dayOfWeek);
      setStartTime(entry.startTime);
      setEndTime(entry.endTime);
      setClassroom(entry.classroom || '');
      setTeacher(entry.teacher || '');
      setColor(entry.color || COLOR_PALETTE[0]);
      setNotes(entry.notes || '');
    } else {
      setEntryType('CLASS');
      setWeekPattern(weekFilter !== 'ALL' ? weekFilter : 'ALL');
      if (subjects.length > 0) {
        const first = subjects[0];
        setSubjectId(first.id);
        setSubjectName(first.name);
        setColor(first.color || COLOR_PALETTE[0]);
        setClassroom(first.classroom || '');
        setTeacher(first.teacher || '');
      } else {
        setSubjectId('');
        setSubjectName('');
        setColor(COLOR_PALETTE[0]);
        setClassroom('');
        setTeacher('');
      }
      setDayOfWeek(presetDay);
      setStartTime(presetStart);
      setEndTime(minutesToTime(timeToMinutes(presetStart) + 60));
      setNotes('');
      setBulkDays([presetDay]);
      setCustomHoursPerDay(false);
      setDayHours({});
    }
    setModalOpen(true);
  };

  const handleSelectEntryType = (nextType: 'CLASS' | 'BREAK') => {
    setEntryType(nextType);
    if (nextType === 'BREAK') {
      setSubjectId('');
      if (!subjectName || subjects.some((s) => s.name === subjectName)) {
        setSubjectName('Descanso / Recreo');
      }
      setColor('#64748B');
      setClassroom('');
      setTeacher('');
    } else {
      if (subjectName === 'Descanso / Recreo') {
        if (subjects.length > 0) {
          handleSelectSubject(subjects[0].id);
        } else {
          setSubjectName('');
          setColor(COLOR_PALETTE[0]);
        }
      }
    }
  };

  const handleSelectSubject = (id: string) => {
    setSubjectId(id);
    if (id) {
      const found = subjects.find((s) => s.id === id);
      if (found) {
        setSubjectName(found.name);
        setColor(found.color || COLOR_PALETTE[0]);
        if (found.classroom) setClassroom(found.classroom);
        if (found.teacher) setTeacher(found.teacher);
      }
    }
  };

  const toggleBulkDay = (day: number) => {
    setBulkDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const patternsOverlap = (w1: string | undefined | null, w2: string | undefined | null) => {
    const a = w1 || 'ALL';
    const b = w2 || 'ALL';
    return a === 'ALL' || b === 'ALL' || a === b;
  };

  // Conflict detection for single class form
  const activeConflict = useMemo(() => {
    if (modalMode !== 'single') return null;
    if (!dayOfWeek || !startTime || !endTime || endTime <= startTime) return null;
    return entries.find(
      (e) =>
        e.id !== editing?.id &&
        e.dayOfWeek === dayOfWeek &&
        startTime < e.endTime &&
        endTime > e.startTime &&
        patternsOverlap(weekPattern, e.weekPattern)
    );
  }, [entries, editing, dayOfWeek, startTime, endTime, modalMode, weekPattern]);

  // Conflict detection for bulk class form
  const bulkConflicts = useMemo(() => {
    if (modalMode !== 'bulk') return [];
    const list: Array<{ day: number; existing: ScheduleEntry }> = [];
    for (const d of bulkDays) {
      const sTime = customHoursPerDay && dayHours[d]?.startTime ? dayHours[d].startTime : startTime;
      const eTime = customHoursPerDay && dayHours[d]?.endTime ? dayHours[d].endTime : endTime;
      if (eTime <= sTime) continue;
      const match = entries.find(
        (e) =>
          e.dayOfWeek === d &&
          sTime < e.endTime &&
          eTime > e.startTime &&
          patternsOverlap(weekPattern, e.weekPattern)
      );
      if (match) {
        list.push({ day: d, existing: match });
      }
    }
    return list;
  }, [entries, bulkDays, customHoursPerDay, dayHours, startTime, endTime, modalMode, weekPattern]);

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectName.trim()) {
      showToast('El nombre de la materia o bloque es obligatorio.', 'error');
      return;
    }

    if (modalMode === 'single') {
      if (endTime <= startTime) {
        showToast('La hora de finalización debe ser posterior a la de inicio.', 'error');
        return;
      }
      if (activeConflict && !forceSubmit) {
        showToast('Conflicto detectado con otra clase en esa misma franja.', 'error');
        return;
      }
      setSaving(true);
      try {
        const payload = {
          entryType,
          weekPattern: alternatingEnabled ? weekPattern : 'ALL',
          subjectId: entryType === 'BREAK' ? null : subjectId || null,
          subjectName: subjectName.trim(),
          dayOfWeek,
          startTime,
          endTime,
          classroom: entryType === 'BREAK' ? '' : classroom.trim(),
          teacher: entryType === 'BREAK' ? '' : teacher.trim(),
          color: entryType === 'BREAK' ? '#64748B' : color,
          notes: notes.trim(),
          force: forceSubmit,
        };
        if (editing) {
          await apiFetch(`/api/schedule/${editing.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
          showToast('Clase actualizada en el horario.', 'success');
        } else {
          await apiFetch('/api/schedule', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          showToast('Clase añadida al horario.', 'success');
        }
        setModalOpen(false);
        await loadSchedule();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo guardar la clase.', 'error');
      } finally {
        setSaving(false);
      }
    } else {
      // Bulk multi-session creation
      if (bulkDays.length === 0) {
        showToast('Selecciona al menos un día para programar las clases.', 'error');
        return;
      }
      if (bulkConflicts.length > 0 && !forceSubmit) {
        showToast('Se han detectado solapamientos de horario en algunos días.', 'error');
        return;
      }
      setSaving(true);
      try {
        let sessionsPayload: Array<{ dayOfWeek: number; startTime: string; endTime: string }> | undefined;
        if (customHoursPerDay) {
          sessionsPayload = bulkDays.map((d) => ({
            dayOfWeek: d,
            startTime: dayHours[d]?.startTime || startTime,
            endTime: dayHours[d]?.endTime || endTime,
          }));
        }

        const payload = {
          entryType,
          weekPattern: alternatingEnabled ? weekPattern : 'ALL',
          subjectId: entryType === 'BREAK' ? null : subjectId || null,
          subjectName: subjectName.trim(),
          days: bulkDays,
          startTime,
          endTime,
          sessions: sessionsPayload,
          classroom: entryType === 'BREAK' ? '' : classroom.trim(),
          teacher: entryType === 'BREAK' ? '' : teacher.trim(),
          color: entryType === 'BREAK' ? '#64748B' : color,
          notes: notes.trim(),
          force: forceSubmit,
        };

        const res = await apiFetch<{ count: number }>('/api/schedule/bulk', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(`Se han creado ${res.count} clases en el horario semanal.`, 'success');
        setModalOpen(false);
        await loadSchedule();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudieron crear las clases.', 'error');
      } finally {
        setSaving(false);
      }
    }
  };

  const confirmDeleteEntry = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/schedule/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Clase eliminada del horario.', 'info');
      setDeleteTarget(null);
      await loadSchedule();
    } catch {
      showToast('No se pudo eliminar la clase.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const openDuplicateModal = (entry: ScheduleEntry) => {
    setDupTarget(entry);
    setDupDays([]);
  };

  const toggleDupDay = (day: number) => {
    setDupDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const submitDuplicate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dupTarget || dupDays.length === 0) return;
    setDuplicating(true);
    try {
      const res = await apiFetch<{ count: number }>(`/api/schedule/${dupTarget.id}/duplicate`, {
        method: 'POST',
        body: JSON.stringify({ days: dupDays }),
      });
      showToast(
        res.count > 0
          ? `Clase duplicada en ${res.count} día(s).`
          : 'La clase ya existía en los días seleccionados.',
        'success'
      );
      setDupTarget(null);
      await loadSchedule();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo duplicar la clase.', 'error');
    } finally {
      setDuplicating(false);
    }
  };

  const openCopyDayModal = (fromDay = 1) => {
    setCopyFromDay(fromDay);
    setCopyToDays([]);
    setCopyDayModalOpen(true);
  };

  const toggleCopyToDay = (day: number) => {
    setCopyToDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const submitCopyDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (copyToDays.length === 0) {
      showToast('Selecciona al menos un día de destino.', 'error');
      return;
    }
    setCopyingDay(true);
    try {
      const res = await apiFetch<{ count: number }>('/api/schedule/copy-day', {
        method: 'POST',
        body: JSON.stringify({
          fromDay: copyFromDay,
          toDays: copyToDays,
          force: true,
        }),
      });
      showToast(
        `Jornada copiada: ${res.count} clases añadidas sin duplicar.`,
        'success'
      );
      setCopyDayModalOpen(false);
      await loadSchedule();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo copiar la jornada.', 'error');
    } finally {
      setCopyingDay(false);
    }
  };

  const filteredEntries = useMemo(() => {
    if (!alternatingEnabled || weekFilter === 'ALL') return entries;
    return entries.filter((e) => !e.weekPattern || e.weekPattern === 'ALL' || e.weekPattern === weekFilter);
  }, [entries, alternatingEnabled, weekFilter]);

  // Compute grid hours dynamically (default 08:00 -> 20:00, expanded if needed)
  const { startHour, endHour } = useMemo(() => {
    let minH = 8;
    let maxH = 20;
    for (const entry of filteredEntries) {
      if (!showWeekends && entry.dayOfWeek > 5) continue;
      const sh = Math.floor(timeToMinutes(entry.startTime) / 60);
      const eh = Math.ceil(timeToMinutes(entry.endTime) / 60);
      if (sh < minH) minH = sh;
      if (eh > maxH) maxH = eh;
    }
    return { startHour: minH, endHour: Math.max(minH + 4, maxH) };
  }, [filteredEntries, showWeekends]);

  const hoursList = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  const PX_PER_HOUR = 64;
  const gridStartMin = startHour * 60;
  const gridTotalHeight = hoursList.length * PX_PER_HOUR;

  const entriesByDay = useMemo(() => {
    const map = new Map<number, ScheduleEntry[]>();
    for (const d of DAYS) map.set(d.day, []);
    for (const e of filteredEntries) {
      if (!map.has(e.dayOfWeek)) map.set(e.dayOfWeek, []);
      map.get(e.dayOfWeek)!.push(e);
    }
    return map;
  }, [filteredEntries]);

  if (loading) return <LoadingState rows={5} label="Cargando horario semanal" />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ms-text)]">
            Horario semanal
          </h1>
          <p className="text-sm text-[var(--ms-text-muted)]">
            Configuración rápida y visual de clases con sincronización automática de asignaturas, profesores y aulas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={alternatingEnabled ? 'tertiary' : 'secondary'}
            size="sm"
            leftIcon={<Repeat className="w-3.5 h-3.5" />}
            onClick={toggleAlternating}
          >
            {alternatingEnabled ? 'Semanas A/B activas' : 'Semanas alternas A/B'}
          </Button>

          <Button
            variant={showWeekends ? 'tertiary' : 'secondary'}
            size="sm"
            onClick={toggleWeekends}
          >
            {showWeekends ? 'Fin de semana activo' : 'Activar fin de semana'}
          </Button>

          {entries.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Copy className="w-3.5 h-3.5" />}
              onClick={() => openCopyDayModal(mobileDay)}
            >
              Copiar jornada
            </Button>
          )}

          <Button
            variant="tertiary"
            size="sm"
            leftIcon={<Layers className="w-4 h-4" />}
            onClick={() => openForm(null, mobileDay, '08:00', 'bulk')}
          >
            Varios días
          </Button>

          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => openForm(null, mobileDay, '09:00', 'single')}
          >
            Nuevo bloque
          </Button>
        </div>
      </div>

      {alternatingEnabled && (
        <div className="ms-surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[var(--ms-text)]">
              Visualizando:
            </span>
            <SegmentedControl<'ALL' | 'A' | 'B'>
              size="sm"
              value={weekFilter}
              onChange={setWeekFilter}
              options={[
                { value: 'ALL', label: 'Todas las semanas' },
                { value: 'A', label: 'Semana A' },
                { value: 'B', label: 'Semana B' },
              ]}
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-[var(--ms-text-muted)] whitespace-nowrap">
              Inicio Semana A:
            </span>
            <div className="w-48">
              <CalendarDatePicker
                value={weekAStart}
                onChange={(val) => void updateWeekAStart(val)}
              />
            </div>
          </div>
        </div>
      )}

      {entries.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="w-5 h-5" />}
          title="Tu horario semanal está vacío"
          description="Añade tus clases individuales o utiliza la creación en varios días para armar tu semana completa en segundos."
          actionLabel="Añadir primera clase"
          onAction={() => openForm(null, 1, '09:00', 'single')}
        />
      ) : (
        <>
          {/* DESKTOP WEEKLY TIMETABLE GRID */}
          <div className="hidden md:block ms-surface rounded-2xl overflow-hidden">
            {/* Column Headers */}
            <div
              className="grid border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50"
              style={{
                gridTemplateColumns: `72px repeat(${visibleDays.length}, minmax(0, 1fr))`,
              }}
            >
              <div className="px-3 py-3 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                Hora
              </div>
              {visibleDays.map((d) => {
                const count = (entriesByDay.get(d.day) || []).length;
                return (
                  <div
                    key={d.day}
                    className="px-3 py-2.5 border-l border-slate-200 dark:border-slate-800 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {d.label}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 bg-slate-200/60 dark:bg-slate-700/60 rounded px-1.5 py-0.5 tabular-nums">
                        {count}
                      </span>
                    </div>
                    {count > 0 && (
                      <button
                        type="button"
                        onClick={() => openCopyDayModal(d.day)}
                        title={`Copiar clases del ${d.label} a otros días`}
                        className="rounded p-1 text-slate-400 hover:text-blue-600 hover:bg-slate-200/50 dark:hover:bg-slate-700 transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Time Grid Body */}
            <div className="overflow-x-auto">
              <div
                className="grid relative"
                style={{
                  gridTemplateColumns: `72px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                  height: `${gridTotalHeight}px`,
                }}
              >
                {/* Hours Column */}
                <div className="relative bg-slate-50/40 dark:bg-slate-900/40 select-none">
                  {hoursList.map((hour) => (
                    <div
                      key={hour}
                      className="border-b border-slate-100 dark:border-slate-800/80 px-3 pt-1.5 text-[11px] font-mono tabular-nums text-slate-400"
                      style={{ height: `${PX_PER_HOUR}px` }}
                    >
                      {String(hour).padStart(2, '0')}:00
                    </div>
                  ))}
                </div>

                {/* Day Columns */}
                {visibleDays.map((d) => {
                  const dayEntries = entriesByDay.get(d.day) || [];
                  return (
                    <div
                      key={d.day}
                      className="relative border-l border-slate-200 dark:border-slate-800"
                    >
                      {/* Clickable hourly backdrop slots */}
                      {hoursList.map((hour) => (
                        <button
                          key={hour}
                          type="button"
                          onClick={() =>
                            openForm(null, d.day, `${String(hour).padStart(2, '0')}:00`, 'single')
                          }
                          title={`Añadir clase el ${d.label} a las ${String(hour).padStart(2, '0')}:00`}
                          className="block w-full border-b border-slate-100 dark:border-slate-800/80 hover:bg-blue-50/30 dark:hover:bg-blue-950/20 transition-colors text-left"
                          style={{ height: `${PX_PER_HOUR}px` }}
                        />
                      ))}

                      {/* Positioned Class Blocks */}
                      {dayEntries.map((entry) => {
                        const startMin = timeToMinutes(entry.startTime);
                        const endMin = timeToMinutes(entry.endTime);
                        const topPx = ((startMin - gridStartMin) / 60) * PX_PER_HOUR;
                        const heightPx = Math.max(
                          38,
                          ((endMin - startMin) / 60) * PX_PER_HOUR - 2
                        );
                        const compact = heightPx < 60;
                        const isBreak = entry.entryType === 'BREAK';

                        return (
                          <div
                            key={entry.id}
                            onClick={() => openForm(entry, entry.dayOfWeek, entry.startTime, 'single')}
                            className={`group absolute left-1 right-1 rounded-xl overflow-hidden flex flex-col justify-between px-2.5 py-1.5 z-10 hover:z-20 transition-all hover:shadow-md cursor-pointer ${
                              isBreak
                                ? 'border border-dashed border-slate-300 dark:border-slate-600 bg-slate-100/90 dark:bg-slate-800/70'
                                : 'border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800/95 shadow-sm'
                            }`}
                            style={{
                              top: `${topPx + 1}px`,
                              height: `${heightPx}px`,
                              ...(isBreak
                                ? {}
                                : {
                                    borderLeftWidth: '4px',
                                    borderLeftColor: entry.color || '#2563EB',
                                  }),
                            }}
                          >
                            <div className="min-w-0">
                              <div className="flex items-start justify-between gap-1">
                                <div className="flex items-center gap-1 min-w-0">
                                  {isBreak && <Coffee className="w-3 h-3 text-slate-500 shrink-0" />}
                                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                    {entry.subjectName}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {entry.weekPattern && entry.weekPattern !== 'ALL' && (
                                    <span className="rounded bg-indigo-100 dark:bg-indigo-950/60 px-1 py-0.5 text-[9px] font-bold text-indigo-700 dark:text-indigo-300">
                                      Sem. {entry.weekPattern}
                                    </span>
                                  )}
                                  <div className="hidden group-hover:flex items-center gap-0.5 shrink-0 bg-white/95 dark:bg-slate-800/95 rounded-md pl-1">
                                    <button
                                      type="button"
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        openDuplicateModal(entry);
                                      }}
                                      title="Duplicar en otros días"
                                      className="rounded p-1 text-slate-400 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-700"
                                    >
                                      <Copy className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        openForm(entry, entry.dayOfWeek, entry.startTime, 'single');
                                      }}
                                      title="Editar bloque"
                                      className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        setDeleteTarget(entry);
                                      }}
                                      title="Eliminar bloque"
                                      className="rounded p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                              <p className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                                {entry.startTime} – {entry.endTime}
                              </p>
                            </div>

                            {!compact && !isBreak && (entry.classroom || entry.teacher) && (
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                {entry.classroom && (
                                  <span className="inline-flex items-center gap-0.5 truncate">
                                    <MapPin className="w-2.5 h-2.5 shrink-0 text-slate-400" />
                                    {entry.classroom}
                                  </span>
                                )}
                                {entry.teacher && (
                                  <span className="inline-flex items-center gap-0.5 truncate">
                                    <User className="w-2.5 h-2.5 shrink-0 text-blue-500" />
                                    {entry.teacher}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* MOBILE DAY-BY-DAY SCHEDULE VIEW */}
          <div className="md:hidden space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 min-w-0">
                {visibleDays.map((d) => {
                  const count = (entriesByDay.get(d.day) || []).length;
                  const active = mobileDay === d.day;
                  return (
                    <button
                      key={d.day}
                      type="button"
                      onClick={() => setMobileDay(d.day)}
                      className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span>{d.short}</span>
                      {count > 0 && (
                        <span
                          className={`font-mono text-[10px] px-1.5 py-0.5 rounded-md ${
                            active
                              ? 'bg-blue-500 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {(entriesByDay.get(mobileDay) || []).length > 0 && (
                <button
                  type="button"
                  onClick={() => openCopyDayModal(mobileDay)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-500 hover:text-blue-600 shrink-0"
                  title="Copiar este día a otros días"
                >
                  <Copy className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="space-y-3">
              {(entriesByDay.get(mobileDay) || []).length === 0 ? (
                <div className="ms-surface rounded-2xl p-6 text-center space-y-3">
                  <p className="text-sm text-slate-500">
                    Sin clases registradas para el {DAYS.find((d) => d.day === mobileDay)?.label}.
                  </p>
                  <button
                    type="button"
                    onClick={() => openForm(null, mobileDay, '09:00', 'single')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 min-h-[44px] text-xs font-semibold text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Añadir clase</span>
                  </button>
                </div>
              ) : (
                (entriesByDay.get(mobileDay) || []).map((entry) => {
                  const isBreak = entry.entryType === 'BREAK';
                  return (
                  <div
                    key={entry.id}
                    onClick={() => openForm(entry, entry.dayOfWeek, entry.startTime, 'single')}
                    className={`rounded-2xl p-4 flex items-start justify-between gap-3 cursor-pointer ${
                      isBreak
                        ? 'border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/60'
                        : 'ms-surface'
                    }`}
                    style={
                      isBreak
                        ? undefined
                        : {
                            borderLeftWidth: '4px',
                            borderLeftColor: entry.color || '#2563EB',
                          }
                    }
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        {isBreak && <Coffee className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {entry.subjectName}
                        </p>
                        {entry.weekPattern && entry.weekPattern !== 'ALL' && (
                          <span className="rounded bg-indigo-100 dark:bg-indigo-950/60 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                            Semana {entry.weekPattern}
                          </span>
                        )}
                      </div>
                      <p className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          {entry.startTime} – {entry.endTime}
                        </span>
                      </p>
                      {!isBreak && (entry.classroom || entry.teacher) && (
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                          {entry.classroom && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-400" />
                              {entry.classroom}
                            </span>
                          )}
                          {entry.teacher && (
                            <span className="inline-flex items-center gap-1">
                              <User className="w-3.5 h-3.5 text-blue-500" />
                              {entry.teacher}
                            </span>
                          )}
                        </div>
                      )}
                      {entry.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">{entry.notes}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openDuplicateModal(entry)}
                        title="Duplicar en otros días"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openForm(entry, entry.dayOfWeek, entry.startTime, 'single')}
                        title="Editar"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(entry)}
                        title="Eliminar"
                        className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}

      {/* CREATE / EDIT MODAL WITH SINGLE & MULTI-DAY TABS */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? 'Editar clase del horario'
            : modalMode === 'bulk'
            ? 'Añadir clase en varios días'
            : 'Añadir clase al horario'
        }
      >
        <form onSubmit={submitForm} className="space-y-4">
          {!editing && (
            <SegmentedControl<'single' | 'bulk'>
              value={modalMode}
              onChange={setModalMode}
              className="w-full grid grid-cols-2"
              options={[
                { value: 'single', label: 'Una sola clase' },
                {
                  value: 'bulk',
                  label: 'Varios días (Rápido)',
                  icon: <Layers className="w-3.5 h-3.5" />,
                },
              ]}
            />
          )}

          {/* Conflict Warning Banner */}
          {modalMode === 'single' && activeConflict && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Solapamiento de horario detectado</span>
              </div>
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Se cruza con <strong>{activeConflict.subjectName}</strong> ({activeConflict.startTime} –{' '}
                {activeConflict.endTime})
                {activeConflict.classroom ? ` en ${activeConflict.classroom}` : ''}.
              </p>
              <Checkbox
                checked={forceSubmit}
                onChange={setForceSubmit}
                label="Guardar de todos modos (permitir solapamiento)"
              />
            </div>
          )}

          {modalMode === 'bulk' && bulkConflicts.length > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Conflictos detectados en {bulkConflicts.length} día(s)</span>
              </div>
              <ul className="text-[11px] list-disc list-inside space-y-0.5 text-amber-800 dark:text-amber-300">
                {bulkConflicts.map((c, i) => (
                  <li key={i}>
                    {DAYS.find((d) => d.day === c.day)?.label}: choca con{' '}
                    <strong>{c.existing.subjectName}</strong> ({c.existing.startTime}–{c.existing.endTime})
                  </li>
                ))}
              </ul>
              <Checkbox
                checked={forceSubmit}
                onChange={setForceSubmit}
                label="Crear todas las sesiones omitiendo conflictos"
              />
            </div>
          )}

          {/* Entry Type & Alternating Week Pattern */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--ms-text)] mb-1.5">
                Tipo de bloque
              </label>
              <SegmentedControl<'CLASS' | 'BREAK'>
                size="sm"
                value={entryType}
                onChange={handleSelectEntryType}
                className="w-full grid grid-cols-2"
                options={[
                  { value: 'CLASS', label: 'Clase' },
                  { value: 'BREAK', label: 'Descanso', icon: <Coffee className="w-3.5 h-3.5" /> },
                ]}
              />
            </div>

            {alternatingEnabled && (
              <Select
                label="Frecuencia semanal"
                value={weekPattern}
                onChange={(val) => setWeekPattern(val as 'ALL' | 'A' | 'B')}
                options={[
                  { value: 'ALL', label: 'Todas las semanas' },
                  { value: 'A', label: 'Solo Semana A' },
                  { value: 'B', label: 'Solo Semana B' },
                ]}
              />
            )}
          </div>

          {/* Subject selector (only for CLASS) */}
          {entryType === 'CLASS' && subjects.length > 0 && (
            <Select
              label="Seleccionar asignatura existente (Carga profesor y aula automáticamente)"
              value={subjectId}
              onChange={handleSelectSubject}
              options={[
                ...subjects.map((s) => ({
                  value: s.id,
                  label: s.name,
                  description: [s.teacher, s.classroom].filter(Boolean).join(' · ') || undefined,
                })),
                { value: '', label: 'Personalizada (Escribir nombre nuevo)' },
              ]}
            />
          )}

          <Input
            label={entryType === 'BREAK' ? 'Nombre del descanso / recreo' : 'Nombre de la asignatura'}
            type="text"
            required
            value={subjectName}
            onChange={(e) => setSubjectName(e.target.value)}
            placeholder={entryType === 'BREAK' ? 'Ej. Recreo / Comida' : 'Ej. Matemáticas II'}
          />

          {/* Single mode: single day selector */}
          {modalMode === 'single' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select
                label="Día"
                value={String(dayOfWeek)}
                onChange={(val) => setDayOfWeek(Number(val))}
                options={visibleDays.map((d) => ({ value: String(d.day), label: d.label }))}
              />
              <TimePicker
                label="Hora inicio"
                value={startTime}
                onChange={setStartTime}
                required
              />
              <TimePicker
                label="Hora fin"
                value={endTime}
                onChange={setEndTime}
                required
              />
            </div>
          ) : (
            /* Bulk mode: multi-day selector */
            <div className="space-y-3 rounded-xl border border-[rgba(var(--ms-accent-rgb),0.25)] bg-[rgba(var(--ms-accent-rgb),0.05)] p-3.5">
              <div>
                <label className="block text-xs font-semibold text-[var(--ms-text)] mb-1.5">
                  Selecciona los días en que tienes esta clase:
                </label>
                <div className="grid grid-cols-5 sm:grid-cols-7 gap-1.5">
                  {visibleDays.map((d) => {
                    const active = bulkDays.includes(d.day);
                    return (
                      <button
                        key={d.day}
                        type="button"
                        onClick={() => toggleBulkDay(d.day)}
                        className={`py-2 px-1 rounded-lg text-xs font-semibold border transition-all text-center ${
                          active
                            ? 'liquid-btn-primary text-white border-transparent shadow-sm'
                            : 'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)]'
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-medium text-[var(--ms-text)]">
                  Horario de las sesiones:
                </span>
                <Checkbox
                  checked={customHoursPerDay}
                  onChange={setCustomHoursPerDay}
                  label="Distinto horario por día"
                />
              </div>

              {!customHoursPerDay ? (
                <div className="grid grid-cols-2 gap-3">
                  <TimePicker
                    label="Hora inicio para todos"
                    value={startTime}
                    onChange={setStartTime}
                    required
                  />
                  <TimePicker
                    label="Hora fin para todos"
                    value={endTime}
                    onChange={setEndTime}
                    required
                  />
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {bulkDays.map((d) => {
                    const dayLabel = DAYS.find((item) => item.day === d)?.label || `Día ${d}`;
                    const curStart = dayHours[d]?.startTime || startTime;
                    const curEnd = dayHours[d]?.endTime || endTime;
                    return (
                      <div
                        key={d}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl ms-surface-inset text-xs"
                      >
                        <span className="font-semibold text-[var(--ms-text)] w-24 truncate">
                          {dayLabel}
                        </span>
                        <div className="grid grid-cols-2 gap-2 flex-1">
                          <TimePicker
                            value={curStart}
                            onChange={(val) =>
                              setDayHours((prev) => ({
                                ...prev,
                                [d]: { startTime: val, endTime: curEnd },
                              }))
                            }
                          />
                          <TimePicker
                            value={curEnd}
                            onChange={(val) =>
                              setDayHours((prev) => ({
                                ...prev,
                                [d]: { startTime: curStart, endTime: val },
                              }))
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Teacher, classroom and color (hidden for BREAK blocks) */}
          {entryType === 'CLASS' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Profesor (cargado de la materia o editable)"
                  type="text"
                  leftIcon={<User className="w-3.5 h-3.5" />}
                  value={teacher}
                  onChange={(e) => setTeacher(e.target.value)}
                  placeholder="Ej. Prof. García"
                />
                <Input
                  label="Aula (cargada de la materia o editable)"
                  type="text"
                  leftIcon={<MapPin className="w-3.5 h-3.5" />}
                  value={classroom}
                  onChange={(e) => setClassroom(e.target.value)}
                  placeholder="Ej. Aula 102"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--ms-text)] mb-1.5">
                  Color identificativo
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`h-7 w-7 rounded-full border-2 transition-transform ${
                        color === c
                          ? 'border-[var(--ms-text)] scale-110 shadow-sm'
                          : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
              </div>
            </>
          )}

          <Input
            label="Notas opcionales"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej. Traer material o prácticas de laboratorio"
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {saving
                ? 'Guardando...'
                : editing
                ? 'Guardar cambios'
                : modalMode === 'bulk'
                ? `Crear en ${bulkDays.length} días`
                : 'Añadir al horario'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* COPY ENTIRE DAY MODAL */}
      <Modal
        open={copyDayModalOpen}
        onClose={() => setCopyDayModalOpen(false)}
        title="Copiar jornada completa"
        subtitle={`Copiar todas las clases de ${DAYS.find((d) => d.day === copyFromDay)?.label} a otros días`}
      >
        <form onSubmit={submitCopyDay} className="space-y-4">
          <Select
            label="Día de origen"
            value={String(copyFromDay)}
            onChange={(val) => setCopyFromDay(Number(val))}
            options={visibleDays.map((d) => ({
              value: String(d.day),
              label: `${d.label} (${(entriesByDay.get(d.day) || []).length} clases)`,
            }))}
          />

          <div>
            <label className="block text-xs font-semibold text-[var(--ms-text)] mb-1.5">
              Días de destino (donde duplicar la jornada):
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {visibleDays.map((d) => {
                const isOrigin = d.day === copyFromDay;
                const selected = copyToDays.includes(d.day);
                return (
                  <button
                    key={d.day}
                    type="button"
                    disabled={isOrigin}
                    onClick={() => toggleCopyToDay(d.day)}
                    className={`rounded-xl border p-2.5 text-xs font-medium text-left transition-all ${
                      isOrigin
                        ? 'border-[var(--ms-border-subtle)] bg-[var(--ms-pearl)] text-[var(--ms-text-muted)]/50 cursor-not-allowed'
                        : selected
                        ? 'border-[var(--ms-electric)] bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-electric)] font-semibold'
                        : 'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span>{d.label}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-[var(--ms-electric)]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] text-[var(--ms-text-muted)]">
            Las clases ya existentes en los días de destino no se duplicarán accidentalmente.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCopyDayModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={copyingDay}
              disabled={copyToDays.length === 0}
            >
              {copyingDay ? 'Copiando...' : 'Copiar jornada'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* DUPLICATE SINGLE CLASS MODAL */}
      <Modal
        open={Boolean(dupTarget)}
        onClose={() => setDupTarget(null)}
        title="Duplicar clase en otros días"
        subtitle={
          dupTarget
            ? `${dupTarget.subjectName} (${dupTarget.startTime} – ${dupTarget.endTime})`
            : undefined
        }
      >
        <form onSubmit={submitDuplicate} className="space-y-4">
          <p className="text-xs text-[var(--ms-text-muted)]">
            Selecciona los días de la semana en los que quieres repetir esta franja horaria:
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {visibleDays.map((d) => {
              const isSourceDay = dupTarget?.dayOfWeek === d.day;
              const selected = dupDays.includes(d.day);
              return (
                <button
                  key={d.day}
                  type="button"
                  disabled={isSourceDay}
                  onClick={() => toggleDupDay(d.day)}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                    isSourceDay
                      ? 'border-[var(--ms-border-subtle)] bg-[var(--ms-pearl)] text-[var(--ms-text-muted)]/50 cursor-not-allowed'
                      : selected
                      ? 'border-[var(--ms-electric)] bg-[rgba(var(--ms-accent-rgb),0.12)] text-[var(--ms-electric)] font-semibold'
                      : 'ms-surface-inset text-[var(--ms-text)] hover:border-[rgba(var(--ms-accent-rgb),0.45)]'
                  }`}
                >
                  {d.label} {isSourceDay ? '(actual)' : ''}
                </button>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setDupTarget(null)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={duplicating}
              disabled={dupDays.length === 0}
            >
              {duplicating ? 'Duplicando...' : 'Duplicar clase'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* CONFIRM DELETE MODAL */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Eliminar clase del horario"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--ms-text)]">
            ¿Confirmas que deseas eliminar del horario la clase de{' '}
            <strong>{deleteTarget?.subjectName}</strong> del día{' '}
            <strong>{DAYS.find((d) => d.day === deleteTarget?.dayOfWeek)?.label}</strong> (
            {deleteTarget?.startTime} – {deleteTarget?.endTime})?
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" loading={deleting} onClick={confirmDeleteEntry}>
              {deleting ? 'Eliminando...' : 'Eliminar clase'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
