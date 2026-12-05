import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Presentation,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import type {
  AcademicTask,
  CalendarCommunityEvent,
  CalendarEvent,
  Exam,
  Subject,
} from '../../types/mystudent.ts';

type CalView = 'month' | 'week' | 'day';

interface CalendarProps {
  events: CalendarEvent[];
  communityEvents?: CalendarCommunityEvent[];
  tasks: AcademicTask[];
  exams: Exam[];
  subjects: Subject[];
  onReload: () => void;
}

interface UnifiedItem {
  id: string;
  rawId: string;
  kind: 'TASK' | 'EXAM' | 'EVENT' | 'COMMUNITY_EVENT';
  title: string;
  dateStr: string; // YYYY-MM-DD
  timeStr: string | null;
  meta: string;
  detailText: string;
  subjectId: string | null;
  subjectColor?: string;
  deletable: boolean;
}

function toDateKey(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalDateTimeInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function AcademicCalendar({
  events,
  communityEvents = [],
  tasks,
  exams,
  subjects,
  onReload,
}: CalendarProps) {
  const { showToast } = useToast();
  const [view, setView] = useState<CalView>('month');
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<UnifiedItem | null>(null);
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventType, setEventType] = useState<'PERSONAL' | 'STUDY' | 'OTHER'>('PERSONAL');
  const [subjectId, setSubjectId] = useState('');
  const [startAt, setStartAt] = useState(() => toLocalDateTimeInput(new Date()));
  const [saving, setSaving] = useState(false);

  // Inline edit state for selectedItem (EVENT)
  const [editingEvent, setEditingEvent] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editEventType, setEditEventType] = useState<'PERSONAL' | 'STUDY' | 'OTHER'>('PERSONAL');
  const [editSubjectId, setEditSubjectId] = useState('');
  const [editStartAt, setEditStartAt] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const eventMap = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);

  const itemsByDay = useMemo(() => {
    const map = new Map<string, UnifiedItem[]>();
    const pushItem = (item: UnifiedItem) => {
      if (subjectFilter !== 'ALL') {
        if (subjectFilter === 'GENERAL' && item.subjectId !== null) return;
        if (subjectFilter !== 'GENERAL' && item.subjectId !== subjectFilter) return;
      }
      if (!map.has(item.dateStr)) map.set(item.dateStr, []);
      map.get(item.dateStr)!.push(item);
    };

    for (const t of tasks) {
      if (!t.dueDate) continue;
      const d = new Date(t.dueDate);
      if (isNaN(d.getTime())) continue;
      const subj = t.subjectId ? subjectMap.get(t.subjectId) : null;
      pushItem({
        id: `t-${t.id}`,
        rawId: t.id,
        kind: 'TASK',
        title: t.title,
        dateStr: toDateKey(d),
        timeStr: null,
        meta: `Deber · ${subj?.name || 'General'}`,
        detailText: t.description || '',
        subjectId: t.subjectId,
        subjectColor: subj?.color,
        deletable: false,
      });
    }

    for (const ex of exams) {
      if (!ex.examDate) continue;
      const d = new Date(ex.examDate);
      if (isNaN(d.getTime())) continue;
      const subj = ex.subjectId ? subjectMap.get(ex.subjectId) : null;
      pushItem({
        id: `e-${ex.id}`,
        rawId: ex.id,
        kind: 'EXAM',
        title: ex.title,
        dateStr: toDateKey(d),
        timeStr: ex.examTime,
        meta: `Examen · ${subj?.name || 'General'}`,
        detailText: ex.syllabus || ex.description || '',
        subjectId: ex.subjectId,
        subjectColor: subj?.color,
        deletable: false,
      });
    }

    for (const ev of events) {
      if (!ev.startAt) continue;
      const d = new Date(ev.startAt);
      if (isNaN(d.getTime())) continue;
      const subj = ev.subjectId ? subjectMap.get(ev.subjectId) : null;
      pushItem({
        id: ev.id,
        rawId: ev.id,
        kind: 'EVENT',
        title: ev.title,
        dateStr: toDateKey(d),
        timeStr: d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
        meta: `${ev.eventType === 'STUDY' ? 'Sesión de estudio' : 'Evento personal'}${
          subj ? ` · ${subj.name}` : ''
        }`,
        detailText: ev.description || '',
        subjectId: ev.subjectId,
        subjectColor: subj?.color,
        deletable: true,
      });
    }

    for (const cev of communityEvents) {
      if (!cev.startsAt) continue;
      const d = new Date(cev.startsAt);
      if (isNaN(d.getTime())) continue;
      pushItem({
        id: `ce-${cev.id}`,
        rawId: cev.id,
        kind: 'COMMUNITY_EVENT',
        title: cev.title,
        dateStr: toDateKey(d),
        timeStr: d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
        meta: `Evento comunidad${cev.location ? ` · ${cev.location}` : ''}`,
        detailText: cev.description || '',
        subjectId: null,
        deletable: false,
      });
    }

    return map;
  }, [tasks, exams, events, communityEvents, subjectMap, subjectFilter]);

  const openCreateForDate = (d: Date) => {
    const preset = new Date(d);
    const now = new Date();
    preset.setHours(now.getHours(), Math.floor(now.getMinutes() / 15) * 15, 0, 0);
    setStartAt(toLocalDateTimeInput(preset));
    setModalOpen(true);
  };

  const shiftCursor = (dir: number) => {
    const next = new Date(cursor);
    if (view === 'month') next.setMonth(next.getMonth() + dir);
    else if (view === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setDate(next.getDate() + dir);
    setCursor(next);
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/academic/calendar-events', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          eventType,
          subjectId: subjectId || null,
          startAt: new Date(startAt).toISOString(),
        }),
      });
      showToast('Evento guardado en el calendario.', 'success');
      setTitle('');
      setDescription('');
      setModalOpen(false);
      onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el evento.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      await apiFetch(`/api/academic/calendar-events/${id}`, { method: 'DELETE' });
      showToast('Evento eliminado.', 'info');
      setSelectedItem(null);
      setEditingEvent(false);
      onReload();
    } catch {
      showToast('No se pudo eliminar el evento.', 'error');
    }
  };

  const openItemDetail = (item: UnifiedItem) => {
    setSelectedItem(item);
    setEditingEvent(false);
    if (item.kind === 'EVENT') {
      const ev = eventMap.get(item.rawId);
      if (ev) {
        setEditTitle(ev.title);
        setEditDescription(ev.description || '');
        setEditEventType(
          (['PERSONAL', 'STUDY', 'OTHER'].includes(ev.eventType)
            ? ev.eventType
            : 'PERSONAL') as 'PERSONAL' | 'STUDY' | 'OTHER'
        );
        setEditSubjectId(ev.subjectId || '');
        const dt = new Date(ev.startAt);
        const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
        setEditStartAt(localIso);
      }
    }
  };

  const handleUpdateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || selectedItem.kind !== 'EVENT') return;
    setSavingEdit(true);
    try {
      await apiFetch(`/api/academic/calendar-events/${selectedItem.rawId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDescription,
          eventType: editEventType,
          subjectId: editSubjectId || null,
          startAt: new Date(editStartAt).toISOString(),
        }),
      });
      showToast('Evento actualizado.', 'success');
      setEditingEvent(false);
      setSelectedItem(null);
      onReload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar el evento.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const kindColor = (kind: UnifiedItem['kind']) => {
    if (kind === 'EXAM')
      return 'bg-red-50/90 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900';
    if (kind === 'TASK')
      return 'bg-blue-50/90 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-900';
    if (kind === 'COMMUNITY_EVENT')
      return 'bg-indigo-50/90 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-900';
    return 'bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900';
  };

  const monthGrid = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const start = new Date(year, month, 1 - startOffset);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursor]);

  const weekDays = useMemo(() => {
    const offset = (cursor.getDay() + 6) % 7;
    const monday = new Date(cursor);
    monday.setDate(cursor.getDate() - offset);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
  }, [cursor]);

  const todayKey = toDateKey(new Date());

  return (
    <div className="space-y-4">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftCursor(-1)}
            aria-label="Anterior"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date())}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={() => shiftCursor(1)}
            aria-label="Siguiente"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <h3 className="ml-2 text-sm sm:text-base font-semibold text-slate-900 dark:text-white capitalize">
            {cursor.toLocaleDateString('es-ES', {
              month: 'long',
              year: 'numeric',
              ...(view === 'day' ? { day: 'numeric' } : {}),
            })}
          </h3>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 glass-control p-1 rounded-lg">
            {(
              [
                ['month', 'Mes'],
                ['week', 'Semana'],
                ['day', 'Día'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setView(k)}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  view === k
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nuevo evento</span>
          </button>
        </div>
      </div>

      {/* Subject Filter Strip */}
      {subjects.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 px-1">
          <button
            type="button"
            onClick={() => setSubjectFilter('ALL')}
            className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
              subjectFilter === 'ALL'
                ? 'bg-slate-900 dark:bg-blue-600 text-white'
                : 'glass-control text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            Todas
          </button>
          <button
            type="button"
            onClick={() => setSubjectFilter('GENERAL')}
            className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
              subjectFilter === 'GENERAL'
                ? 'bg-slate-900 dark:bg-blue-600 text-white'
                : 'glass-control text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
            }`}
          >
            General
          </button>
          {subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSubjectFilter(s.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                subjectFilter === s.id
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'glass-control text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
              }`}
            >
              <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
              <span>{s.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 px-1">
        <span>Leyenda:</span>
        <span className="font-medium text-blue-600 dark:text-blue-400">Azul = Deberes</span>
        <span aria-hidden="true">·</span>
        <span className="font-medium text-red-600 dark:text-red-400">Rojo = Exámenes</span>
        <span aria-hidden="true">·</span>
        <span className="font-medium text-emerald-600 dark:text-emerald-400">Verde = Eventos personales</span>
        <span aria-hidden="true">·</span>
        <span className="font-medium text-indigo-600 dark:text-indigo-400">Índigo = Eventos comunidad</span>
      </div>

      {view === 'month' && (
        <div className="glass-panel rounded-2xl overflow-x-auto">
          <div className="min-w-[660px]">
            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-center text-xs font-medium text-slate-500 py-2">
              {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
              {monthGrid.map((dateObj) => {
                const key = toDateKey(dateObj);
                const inMonth = dateObj.getMonth() === cursor.getMonth();
                const dayItems = itemsByDay.get(key) || [];
                const isToday = key === todayKey;
                return (
                  <div
                    key={key}
                    className={`group min-h-[96px] p-2 ${
                      inMonth ? 'bg-white/60 dark:bg-slate-900/50' : 'bg-slate-50/50 dark:bg-slate-950/40'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          isToday
                            ? 'inline-flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white font-semibold'
                            : inMonth
                            ? 'text-slate-700 dark:text-slate-300'
                            : 'text-slate-400'
                        }`}
                      >
                        {dateObj.getDate()}
                      </span>
                      <button
                        type="button"
                        onClick={() => openCreateForDate(dateObj)}
                        aria-label={`Añadir evento el ${dateObj.toLocaleDateString('es-ES')}`}
                        title="Añadir evento este día"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 rounded p-0.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/50 transition-opacity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="space-y-1">
                      {dayItems.slice(0, 3).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => openItemDetail(item)}
                          className={`w-full text-left rounded border px-1.5 py-0.5 text-[11px] truncate hover:brightness-95 transition-all ${kindColor(
                            item.kind
                          )}`}
                          title={`${item.title} (${item.meta})`}
                        >
                          {item.title}
                        </button>
                      ))}
                      {dayItems.length > 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCursor(dateObj);
                            setView('day');
                          }}
                          className="text-[10px] text-blue-600 dark:text-blue-400 font-medium hover:underline"
                        >
                          +{dayItems.length - 3} más
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {view === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((dateObj) => {
            const key = toDateKey(dateObj);
            const dayItems = itemsByDay.get(key) || [];
            const isToday = key === todayKey;
            return (
              <div
                key={key}
                className={`glass-panel rounded-xl p-3 min-h-[220px] ${
                  isToday ? 'ring-2 ring-blue-500/60' : ''
                }`}
              >
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-3 capitalize">
                  {dateObj.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })}
                </div>
                <div className="space-y-2">
                  {dayItems.length === 0 ? (
                    <p className="text-xs text-slate-400">Sin actividad</p>
                  ) : (
                    dayItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => openItemDetail(item)}
                        className={`w-full text-left rounded-lg border p-2 text-xs hover:brightness-95 transition-all ${kindColor(
                          item.kind
                        )}`}
                      >
                        <p className="font-medium leading-snug">{item.title}</p>
                        <p className="mt-0.5 text-[11px] opacity-80">{item.meta}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {view === 'day' && (
        <div className="glass-panel rounded-2xl p-6">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-4 capitalize">
            {cursor.toLocaleDateString('es-ES', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </h4>
          {(() => {
            const dayItems = itemsByDay.get(toDateKey(cursor)) || [];
            if (dayItems.length === 0) {
              return (
                <p className="text-sm text-slate-500 py-6 text-center">
                  No hay tareas, exámenes ni eventos programados para este día.
                </p>
              );
            }
            return (
              <div className="space-y-2.5">
                {dayItems.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => openItemDetail(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openItemDetail(item);
                      }
                    }}
                    className={`rounded-xl border p-3.5 flex items-center justify-between gap-4 cursor-pointer hover:brightness-95 transition-all ${kindColor(
                      item.kind
                    )}`}
                  >
                    <div>
                      <p className="text-sm font-semibold">{item.title}</p>
                      <p className="text-xs opacity-85">
                        {item.meta}
                        {item.timeStr ? ` · ${item.timeStr}` : ''}
                      </p>
                    </div>
                    {item.deletable && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteEvent(item.id);
                        }}
                        className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10"
                        title="Eliminar evento"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* DETAIL MODAL FOR CLICKED CALENDAR ITEM */}
      <Modal
        open={Boolean(selectedItem)}
        onClose={() => {
          setSelectedItem(null);
          setEditingEvent(false);
        }}
        title={selectedItem?.title || ''}
        subtitle={
          selectedItem
            ? `${selectedItem.meta}${selectedItem.timeStr ? ` · ${selectedItem.timeStr}` : ''}`
            : undefined
        }
      >
        {selectedItem && (
          <div className="space-y-4">
            {editingEvent && selectedItem.kind === 'EVENT' ? (
              <form onSubmit={handleUpdateEvent} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Título</label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Tipo</label>
                    <select
                      value={editEventType}
                      onChange={(e) => setEditEventType(e.target.value as 'PERSONAL' | 'STUDY' | 'OTHER')}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    >
                      <option value="PERSONAL">Evento personal</option>
                      <option value="STUDY">Sesión de estudio</option>
                      <option value="OTHER">Otro</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Fecha y hora</label>
                    <input
                      type="datetime-local"
                      required
                      value={editStartAt}
                      onChange={(e) => setEditStartAt(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Asignatura</label>
                  <select
                    value={editSubjectId}
                    onChange={(e) => setEditSubjectId(e.target.value)}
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
                <div>
                  <label className="block text-xs font-medium mb-1">Descripción</label>
                  <textarea
                    rows={2}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingEvent(false)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {savingEdit ? 'Guardando...' : 'Guardar cambios'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Fecha:{' '}
                  {new Date(`${selectedItem.dateStr}T12:00:00`).toLocaleDateString('es-ES', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </p>

                {selectedItem.detailText ? (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-4 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                    {selectedItem.detailText}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">Sin notas adicionales.</p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  {selectedItem.kind === 'EXAM' && (
                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('mystudent:navigate', {
                            detail: {
                              route: 'ai',
                              aiTool: 'assessments',
                              subjectId: selectedItem.subjectId || null,
                              aiPrompt: `${selectedItem.title}${
                                selectedItem.detailText ? ` — ${selectedItem.detailText}` : ''
                              }`,
                            },
                          })
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl liquid-btn-primary px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Preparar examen con IA</span>
                    </button>
                  )}

                  {selectedItem.kind === 'TASK' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedItem(null);
                        window.dispatchEvent(
                          new CustomEvent('mystudent:navigate', {
                            detail: { route: 'study', subTab: 'tasks' },
                          })
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span>Ir a Deberes</span>
                    </button>
                  )}

                  {selectedItem.kind === 'EXAM' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedItem(null);
                        window.dispatchEvent(
                          new CustomEvent('mystudent:navigate', {
                            detail: { route: 'study', subTab: 'exams' },
                          })
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span>Ir a Exámenes</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent('mystudent:navigate', {
                          detail: {
                            route: 'ai',
                            aiTool: 'whiteboard',
                            subjectId: selectedItem.subjectId || null,
                            aiPrompt: `${selectedItem.title}${
                              selectedItem.detailText ? `\n\n${selectedItem.detailText}` : ''
                            }`,
                          },
                        })
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Presentation className="w-3.5 h-3.5" />
                    <span>Abrir en Pizarra IA</span>
                  </button>

                  {selectedItem.deletable && (
                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        onClick={() => setEditingEvent(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar evento</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteEvent(selectedItem.rawId)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900 px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Eliminar</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Nuevo evento en calendario">
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Título
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Repaso de historia o tutoría"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tipo
              </label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as 'PERSONAL' | 'STUDY' | 'OTHER')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="PERSONAL">Evento personal</option>
                <option value="STUDY">Sesión de estudio</option>
                <option value="OTHER">Otro</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Fecha y hora
              </label>
              <input
                type="datetime-local"
                required
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>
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
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Descripción
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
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
              {saving ? 'Guardando...' : 'Guardar evento'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
