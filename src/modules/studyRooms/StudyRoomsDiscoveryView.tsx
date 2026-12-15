import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Globe,
  Headphones,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trophy,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import type { Subject } from '../../types/mystudent.ts';
import type {
  StudyRoomInvitationItem,
  StudyRoomSummary,
  WhiteboardEditMode,
} from '../../types/studyRooms.ts';

interface StudyRoomsDiscoveryViewProps {
  loading: boolean;
  schemaRequired: boolean;
  myRooms: StudyRoomSummary[];
  previousPrivateRooms?: StudyRoomSummary[];
  publicRooms: StudyRoomSummary[];
  pendingInvitations: StudyRoomInvitationItem[];
  subjects: Subject[];
  onRefresh: () => Promise<void>;
  onEnterRoom: (roomId: string) => void;
  filters: { q: string; language: string; onlyAvailable: boolean };
  onFiltersChange: (next: { q: string; language: string; onlyAvailable: boolean }) => void;
}

export function StudyRoomsDiscoveryView({
  loading,
  schemaRequired,
  myRooms,
  previousPrivateRooms = [],
  publicRooms,
  pendingInvitations,
  subjects,
  onRefresh,
  onEnterRoom,
  filters,
  onFiltersChange,
}: StudyRoomsDiscoveryViewProps) {
  const { showToast } = useToast();

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joiningByCode, setJoiningByCode] = useState(false);
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [subjectLabel, setSubjectLabel] = useState('');
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState('es');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [maxParticipants, setMaxParticipants] = useState(12);
  const [allowVoice, setAllowVoice] = useState(true);
  const [allowChallenges, setAllowChallenges] = useState(true);
  const [allowParticipantMaterials, setAllowParticipantMaterials] = useState(true);
  const [allowParticipantTasks, setAllowParticipantTasks] = useState(true);
  const [whiteboardEditMode, setWhiteboardEditMode] = useState<WhiteboardEditMode>('ALL');

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCodeInput.trim();
    if (!code) return;
    setJoiningByCode(true);
    try {
      const res = await apiFetch<{ roomId?: string; room?: StudyRoomSummary }>(
        '/api/study-rooms/join-by-code',
        {
          method: 'POST',
          body: JSON.stringify({ code }),
        }
      );
      const targetId = res.roomId || res.room?.id;
      setJoinCodeInput('');
      showToast('Te uniste a la sala privada.', 'success');
      if (targetId) onEnterRoom(targetId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Código no válido o expirado.', 'error');
    } finally {
      setJoiningByCode(false);
    }
  };

  const handleJoinRoom = async (room: StudyRoomSummary) => {
    if (room.myMembership?.status === 'ACTIVE') {
      onEnterRoom(room.id);
      return;
    }
    setJoiningRoomId(room.id);
    try {
      await apiFetch(`/api/study-rooms/${room.id}/join`, { method: 'POST' });
      onEnterRoom(room.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo entrar a la sala.', 'error');
    } finally {
      setJoiningRoomId(null);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const res = await apiFetch<{ room: StudyRoomSummary }>('/api/study-rooms', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          subjectId: subjectId || null,
          subjectLabel: subjectLabel.trim() || 'General',
          topic: topic.trim(),
          language,
          visibility,
          maxParticipants,
          allowVoice,
          allowChallenges,
          allowParticipantMaterials,
          allowParticipantTasks,
          whiteboardEditMode,
        }),
      });
      setCreateOpen(false);
      setName('');
      setDescription('');
      setTopic('');
      showToast('Sala de estudio creada.', 'success');
      await onRefresh();
      onEnterRoom(res.room.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la sala.', 'error');
    } finally {
      setCreating(false);
    }
  };

  if (schemaRequired) {
    return (
      <div className="rounded-3xl ms-surface border border-amber-300/70 dark:border-amber-800 p-8 max-w-2xl mx-auto space-y-4">
        <div className="flex items-center gap-3 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="w-6 h-6 shrink-0" />
          <h1 className="font-display text-lg font-bold">
            Migración SQL de Salas de Estudio pendiente
          </h1>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Para activar <strong>MyStudent Study Rooms</strong> en tu base de datos, aplica primero el script SQL no destructivo{' '}
          <code className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
            supabase/manual_migrations/202601010019_study_rooms.sql
          </code>{' '}
          en tu Supabase SQL Editor y después recarga esta vista.
        </p>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="liquid-btn-primary rounded-xl px-4 py-2.5 text-xs font-semibold"
        >
          Comprobar de nuevo
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <section className="rounded-3xl ms-surface p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            MyStudent Study Rooms
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Salas colaborativas en tiempo real con pizarra compartida, MyStudent AI grupal aislada al grupo, audio en directo, retos y Pomodoro sincronizado.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
            <div className="relative flex-1">
              <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                placeholder="Código de sala privada..."
                className="w-full sm:w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 pl-8 pr-3 py-2.5 min-h-[44px] text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={joiningByCode || !joinCodeInput.trim()}
              className="rounded-xl ms-surface-inset px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-50"
            >
              {joiningByCode ? 'Entrando…' : 'Entrar'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center justify-center gap-2 liquid-btn-primary rounded-xl px-4 py-2.5 min-h-[44px] text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Crear sala de estudio</span>
          </button>
        </div>
      </section>

      {/* Pending Direct Invitations */}
      {pendingInvitations.length > 0 && (
        <section className="rounded-3xl ms-surface p-5 space-y-3 border border-blue-200/70 dark:border-blue-800/50">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Invitaciones directas pendientes ({pendingInvitations.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingInvitations.map((inv) => (
              <div
                key={inv.id}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/80 p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {inv.roomName || 'Sala privada'}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    Invita {inv.inviterName} · {inv.roomSubjectLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await apiFetch<{ roomId?: string; room?: StudyRoomSummary }>(
                        '/api/study-rooms/join-by-code',
                        {
                          method: 'POST',
                          body: JSON.stringify({ code: inv.inviteCode }),
                        }
                      );
                      const targetId = res.roomId || res.room?.id;
                      if (targetId) onEnterRoom(targetId);
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'No se pudo aceptar.', 'error');
                    }
                  }}
                  className="liquid-btn-primary rounded-xl px-3.5 py-2 text-xs font-semibold shrink-0"
                >
                  Unirse
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Active Rooms of Current User */}
      {myRooms.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white px-1">
            Tus salas activas ({myRooms.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {myRooms.map((room) => (
              <RoomCard
                key={room.id}
                room={room}
                joining={joiningRoomId === room.id}
                onSelect={() => void handleJoinRoom(room)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Recently joined private rooms (allows easy rejoin if left) */}
      {previousPrivateRooms.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white px-1">
            Salas privadas anteriores ({previousPrivateRooms.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {previousPrivateRooms.map((room) => (
              <RoomCard
                key={room.id}
                room={room}
                joining={joiningRoomId === room.id}
                onSelect={() => void handleJoinRoom(room)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Public Rooms Discovery */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Explorar salas públicas ({publicRooms.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filters.q}
                onChange={(e) => onFiltersChange({ ...filters, q: e.target.value })}
                placeholder="Buscar asignatura o tema..."
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 pl-8 pr-3 py-2 text-xs w-52"
              />
            </div>

            <Select
              value={filters.language}
              onChange={(val) => onFiltersChange({ ...filters, language: val })}
              className="w-36"
              options={[
                { value: 'ALL', label: 'Todos idiomas' },
                { value: 'es', label: 'Español' },
                { value: 'en', label: 'Inglés' },
                { value: 'ca', label: 'Catalán' },
                { value: 'eu', label: 'Euskera' },
                { value: 'gl', label: 'Gallego' },
              ]}
            />

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={filters.onlyAvailable}
                onChange={(e) =>
                  onFiltersChange({ ...filters, onlyAvailable: e.target.checked })
                }
                className="rounded border-slate-300"
              />
              <span>Solo con plazas</span>
            </label>

            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              title="Actualizar salas"
              className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {loading ? (
          <LoadingState rows={3} label="Cargando salas públicas..." />
        ) : publicRooms.length === 0 ? (
          <div className="space-y-3">
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="No hay salas públicas que coincidan"
              description="Crea una nueva sala pública o privada para empezar a estudiar en grupo."
            />
            {(filters.q || filters.language !== 'ALL' || filters.onlyAvailable) && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => onFiltersChange({ q: '', language: 'ALL', onlyAvailable: false })}
                  className="rounded-xl ms-surface-inset px-3.5 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400"
                >
                  Limpiar filtros de búsqueda
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {publicRooms.map((room) => (
              <RoomCard
                key={room.id}
                room={room}
                joining={joiningRoomId === room.id}
                onSelect={() => void handleJoinRoom(room)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Create Room Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Crear nueva sala de estudio"
      >
        <form onSubmit={handleCreateRoom} className="space-y-3.5 text-xs">
          <div className="space-y-1">
            <label className="font-medium text-slate-700 dark:text-slate-200">Nombre de la sala *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Repaso Derivadas 2º Bachillerato"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Asignatura"
              value={subjectId}
              onChange={(id) => {
                setSubjectId(id);
                const found = subjects.find((s) => s.id === id);
                if (found) setSubjectLabel(found.name);
              }}
              options={[
                { value: '', label: 'Tema general / libre' },
                ...subjects.map((s) => ({ value: s.id, label: s.name })),
              ]}
            />

            <div className="space-y-1">
              <label className="font-medium text-slate-700 dark:text-slate-200">Etiqueta visible de materia</label>
              <input
                type="text"
                value={subjectLabel}
                onChange={(e) => setSubjectLabel(e.target.value)}
                placeholder="Ej: Matemáticas, Física..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1 sm:col-span-2">
              <label className="font-medium text-slate-700 dark:text-slate-200">Tema u objetivo</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Ej: Resolver exámenes PAU"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <Select
              label="Idioma"
              value={language}
              onChange={setLanguage}
              options={[
                { value: 'es', label: 'Español' },
                { value: 'en', label: 'Inglés' },
                { value: 'ca', label: 'Catalán' },
                { value: 'eu', label: 'Euskera' },
                { value: 'gl', label: 'Gallego' },
              ]}
            />
          </div>

          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descripción breve o reglas del grupo..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
          />

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Select
              label="Visibilidad"
              value={visibility}
              onChange={(val) => setVisibility(val as 'PUBLIC' | 'PRIVATE')}
              options={[
                { value: 'PUBLIC', label: 'Pública' },
                { value: 'PRIVATE', label: 'Privada (código/invitación)' },
              ]}
            />

            <div className="space-y-1">
              <label className="font-medium text-slate-700 dark:text-slate-200">Capacidad máx.</label>
              <input
                type="number"
                min={2}
                max={50}
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <Select
                label="Edición de pizarra"
                value={whiteboardEditMode}
                onChange={(val) => setWhiteboardEditMode(val as WhiteboardEditMode)}
                options={[
                  { value: 'ALL', label: 'Todos los miembros' },
                  { value: 'SELECTED', label: 'Solo autorizados' },
                  { value: 'HOSTS_ONLY', label: 'Solo anfitrión/mods' },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-slate-600 dark:text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allowVoice}
                onChange={(e) => setAllowVoice(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Permitir audio en vivo</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allowChallenges}
                onChange={(e) => setAllowChallenges(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Permitir retos</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allowParticipantMaterials}
                onChange={(e) => setAllowParticipantMaterials(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Subida de materiales</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allowParticipantTasks}
                onChange={(e) => setAllowParticipantTasks(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Tareas compartidas</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creating}
              className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold disabled:opacity-50"
            >
              {creating ? 'Creando sala…' : 'Crear y entrar'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function RoomCard({
  room,
  joining,
  onSelect,
}: {
  room: StudyRoomSummary;
  joining: boolean;
  onSelect: () => void;
}) {
  const isMember = room.myMembership?.status === 'ACTIVE';
  const isFull = room.activeMembersCount >= room.maxParticipants;

  return (
    <div className="rounded-3xl ms-surface border border-slate-200/80 dark:border-slate-700/80 p-5 flex flex-col justify-between gap-4 hover:border-blue-300 dark:hover:border-blue-700 transition-colors">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-blue-300">
            {room.visibility === 'PRIVATE' ? (
              <Lock className="w-3 h-3" />
            ) : (
              <Globe className="w-3 h-3" />
            )}
            <span>{room.visibility === 'PRIVATE' ? 'Privada' : 'Pública'}</span>
            <span>·</span>
            <span>{room.subjectLabel || 'General'}</span>
          </span>

          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {room.activeMembersCount}/{room.maxParticipants}
          </span>
        </div>

        <div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
            {room.name}
          </h3>
          {room.topic && (
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
              {room.topic}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
          {room.allowVoice && (
            <span className="inline-flex items-center gap-1">
              <Headphones className="w-3 h-3" /> Audio
            </span>
          )}
          {room.allowChallenges && (
            <span className="inline-flex items-center gap-1">
              <Trophy className="w-3 h-3" /> Retos
            </span>
          )}
          {room.hasActiveTimer && (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
              <Clock className="w-3 h-3" /> Pomodoro en curso
            </span>
          )}
        </div>
      </div>

      <div className="pt-3 border-t border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Avatar
            name={room.creatorPublic?.displayName || 'Anfitrión'}
            src={room.creatorPublic?.avatarUrl || null}
            size="sm"
          />
          <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
            {room.creatorPublic?.displayName || 'Anfitrión'}
          </span>
        </div>

        <button
          type="button"
          disabled={joining || (!isMember && (isFull || room.lockNewJoins))}
          onClick={onSelect}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-semibold shrink-0 disabled:opacity-50 ${
            isMember
              ? 'liquid-btn-primary text-white'
              : 'ms-surface-inset text-slate-800 dark:text-slate-100 hover:bg-blue-50 dark:hover:bg-slate-800'
          }`}
        >
          <span>
            {joining
              ? 'Entrando…'
              : isMember
              ? 'Abrir sala'
              : isFull
              ? 'Completa'
              : room.lockNewJoins
              ? 'Bloqueada'
              : 'Unirse'}
          </span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
