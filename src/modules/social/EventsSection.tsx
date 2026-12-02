import React, { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Edit3, MapPin, Plus, Share2, Trash2, Upload, Users } from 'lucide-react';
import { apiFetch, uploadFileToServer } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { ShareResourceModal } from '../../components/ui/ShareResourceModal.tsx';
import type { CommunityEventItem } from '../../types/mystudent.ts';

interface ScopeItem {
  id: string;
  name: string;
}

export function EventsSection({
  fixedScopeType,
  fixedScopeId,
}: {
  fixedScopeType?: 'GROUP' | 'CLASS';
  fixedScopeId?: string;
}) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [events, setEvents] = useState<CommunityEventItem[]>([]);
  const [groups, setGroups] = useState<ScopeItem[]>([]);
  const [classes, setClasses] = useState<ScopeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedParticipants, setExpandedParticipants] = useState<Record<string, boolean>>({});

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CommunityEventItem | null>(null);
  const [shareEventModal, setShareEventModal] = useState<CommunityEventItem | null>(null);

  const [scopeType, setScopeType] = useState<'FRIENDS' | 'GROUP' | 'CLASS'>(
    fixedScopeType || 'FRIENDS'
  );
  const [scopeId, setScopeId] = useState(fixedScopeId || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (fixedScopeType) params.set('scopeType', fixedScopeType);
      if (fixedScopeId) params.set('scopeId', fixedScopeId);
      const q = params.toString() ? `?${params.toString()}` : '';
      const res = await apiFetch<{ events: CommunityEventItem[] }>(`/api/community/events${q}`);
      setEvents(res.events);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error cargando eventos.', 'error');
    } finally {
      setLoading(false);
    }
  }, [fixedScopeType, fixedScopeId, showToast]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    if (fixedScopeType && fixedScopeId) {
      setScopeType(fixedScopeType);
      setScopeId(fixedScopeId);
      return;
    }
    Promise.all([
      apiFetch<{ groups: ScopeItem[] }>('/api/social/groups').catch(() => ({ groups: [] })),
      apiFetch<{ classes: ScopeItem[] }>('/api/classes').catch(() => ({ classes: [] })),
    ]).then(([gRes, cRes]) => {
      setGroups(gRes.groups);
      setClasses(cRes.classes);
    });
  }, [fixedScopeType, fixedScopeId]);

  const openModal = (ev: CommunityEventItem | null = null) => {
    setEditing(ev);
    setTitle(ev?.title || '');
    setDescription(ev?.description || '');
    setLocation(ev?.location || '');
    setStartsAt(ev ? new Date(ev.startsAt).toISOString().slice(0, 16) : '');
    setEndsAt(ev?.endsAt ? new Date(ev.endsAt).toISOString().slice(0, 16) : '');
    setImageUrl(ev?.imageUrl || null);
    if (!fixedScopeType) {
      setScopeType(ev?.scopeType || 'FRIENDS');
      setScopeId(ev?.groupId || ev?.classId || '');
    }
    setModalOpen(true);
  };

  const handleUploadImg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const res = await uploadFileToServer(f, 'groups');
      setImageUrl(res.url);
      showToast('Imagen subida.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo subir la imagen.', 'error');
    }
  };

  const saveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const effectiveScope = fixedScopeType || scopeType;
      const effectiveScopeId = fixedScopeId || scopeId;
      if (editing) {
        await apiFetch(`/api/community/events/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title,
            description,
            location,
            startsAt: new Date(startsAt).toISOString(),
            endsAt: endsAt ? new Date(endsAt).toISOString() : null,
            imageUrl,
          }),
        });
        showToast('Evento actualizado.', 'success');
      } else {
        await apiFetch('/api/community/events', {
          method: 'POST',
          body: JSON.stringify({
            scopeType: effectiveScope,
            groupId: effectiveScope === 'GROUP' ? effectiveScopeId : null,
            classId: effectiveScope === 'CLASS' ? effectiveScopeId : null,
            title,
            description,
            location,
            startsAt: new Date(startsAt).toISOString(),
            endsAt: endsAt ? new Date(endsAt).toISOString() : null,
            imageUrl,
          }),
        });
        showToast('Evento creado y sincronizado.', 'success');
      }
      setModalOpen(false);
      await loadEvents();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el evento.', 'error');
    }
  };

  const rsvp = async (eventId: string, status: 'GOING' | 'MAYBE' | 'NOT_GOING') => {
    try {
      await apiFetch(`/api/community/events/${eventId}/rsvp`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      showToast(
        status === 'GOING'
          ? 'Has confirmado tu asistencia.'
          : status === 'MAYBE'
          ? 'Marcado como Quizás.'
          : 'Has salido del evento.',
        'info'
      );
      await loadEvents();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar tu asistencia.', 'error');
    }
  };

  const deleteEvent = async (eventId: string) => {
    try {
      await apiFetch(`/api/community/events/${eventId}`, { method: 'DELETE' });
      showToast('Evento eliminado.', 'info');
      await loadEvents();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar.', 'error');
    }
  };

  if (loading) return <LoadingState rows={3} />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Eventos y actividades ({events.length})
          </h3>
          <p className="text-xs text-slate-500">
            Organiza quedadas de estudio, repasos grupales o actividades con amigos, grupos o clases.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal(null)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nuevo evento</span>
        </button>
      </div>

      {events.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="w-5 h-5" />}
          title="No hay eventos próximos"
          description="Crea una sesión de estudio grupal o actividad para tus amigos, grupos o clases."
          actionLabel="Crear primer evento"
          onAction={() => openModal(null)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {events.map((ev) => {
            const isCreator = ev.creatorId === profile?.id || profile?.role === 'ADMIN';
            const showList = expandedParticipants[ev.id] || false;

            return (
              <div
                key={ev.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {ev.imageUrl && (
                    <img
                      src={ev.imageUrl}
                      alt={ev.title}
                      className="h-36 w-full object-cover border-b border-slate-100 dark:border-slate-800"
                    />
                  )}
                  <div className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block rounded bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 mb-1">
                          {ev.scopeName || 'Comunidad'}
                        </span>
                        <h4 className="text-base font-semibold text-slate-900 dark:text-white">
                          {ev.title}
                        </h4>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {new Date(ev.startsAt).toLocaleString('es-ES', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                          {ev.endsAt &&
                            ` — ${new Date(ev.endsAt).toLocaleTimeString('es-ES', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`}
                        </p>
                      </div>
                      {isCreator && (
                        <div className="flex items-center gap-1 shrink-0">
                          {ev.creatorId === profile?.id && (
                            <button
                              type="button"
                              onClick={() => setShareEventModal(ev)}
                              title="Compartir enlace seguro"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 hover:text-blue-600"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openModal(ev)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteEvent(ev.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {ev.location && (
                      <p className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        <span>{ev.location}</span>
                      </p>
                    )}

                    {ev.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                        {ev.description}
                      </p>
                    )}

                    <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                      <span>Organiza: {ev.creator?.displayName || 'Estudiante'}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedParticipants((prev) => ({ ...prev, [ev.id]: !showList }))
                        }
                        className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          {ev.goingCount} confirmados{ev.maybeCount ? ` · ${ev.maybeCount} quizás` : ''}
                        </span>
                      </button>
                    </div>

                    {showList && ev.participants.length > 0 && (
                      <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-2.5 space-y-1.5">
                        {ev.participants.map(
                          (p) =>
                            p.user && (
                              <div key={p.userId} className="flex items-center gap-2 text-xs">
                                <Avatar name={p.user.displayName} src={p.user.avatarUrl} size="sm" />
                                <span className="font-medium">{p.user.displayName}</span>
                              </div>
                            )
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 bg-slate-50/50 dark:bg-slate-900/50">
                  <button
                    type="button"
                    onClick={() => rsvp(ev.id, 'GOING')}
                    className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      ev.myStatus === 'GOING'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Asistiré
                  </button>
                  <button
                    type="button"
                    onClick={() => rsvp(ev.id, 'MAYBE')}
                    className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      ev.myStatus === 'MAYBE'
                        ? 'bg-amber-500 text-white'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Quizás
                  </button>
                  {ev.myStatus && (
                    <button
                      type="button"
                      onClick={() => rsvp(ev.id, 'NOT_GOING')}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-500 hover:text-red-600"
                    >
                      Abandonar
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar evento' : 'Nuevo evento comunitario'}
      >
        <form onSubmit={saveEvent} className="space-y-4">
          {!editing && !fixedScopeType && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Para</label>
                <select
                  value={scopeType}
                  onChange={(e) => {
                    const next = e.target.value as 'FRIENDS' | 'GROUP' | 'CLASS';
                    setScopeType(next);
                    if (next === 'GROUP') setScopeId(groups[0]?.id || '');
                    else if (next === 'CLASS') setScopeId(classes[0]?.id || '');
                    else setScopeId('');
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="FRIENDS">Mis amigos</option>
                  <option value="GROUP" disabled={groups.length === 0}>
                    Grupo de estudio
                  </option>
                  <option value="CLASS" disabled={classes.length === 0}>
                    Clase académica
                  </option>
                </select>
              </div>
              {scopeType !== 'FRIENDS' && (
                <div>
                  <label className="block text-xs font-medium mb-1">Seleccionar</label>
                  <select
                    required
                    value={scopeId}
                    onChange={(e) => setScopeId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {(scopeType === 'GROUP' ? groups : classes).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">Nombre del evento</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Maratón de repaso de Matemáticas"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Inicio</label>
              <input
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fin (opcional)</label>
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Ubicación o enlace (opcional)</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Biblioteca municipal / Sala virtual"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Descripción</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium">
              <Upload className="w-3.5 h-3.5" />
              <span>{imageUrl ? 'Imagen subida' : 'Imagen opcional'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleUploadImg}
              />
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Guardar evento
            </button>
          </div>
        </form>
      </Modal>
      {shareEventModal && (
        <ShareResourceModal
          open={Boolean(shareEventModal)}
          onClose={() => setShareEventModal(null)}
          resourceType="EVENT"
          resourceId={shareEventModal.id}
          resourceTitle={shareEventModal.title}
        />
      )}
    </div>
  );
}
