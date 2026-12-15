import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Mic,
  MicOff,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  VolumeX,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Select } from '../../components/ui/FormControls.tsx';

interface AdminStudyRoomDetail {
  id: string;
  slug: string;
  name: string;
  description: string;
  topic: string;
  subjectLabel: string;
  language: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  status: 'ACTIVE' | 'PAUSED' | 'DISABLED';
  lockNewJoins: boolean;
  maxParticipants: number;
  allowVoice: boolean;
  allowChallenges: boolean;
  allowParticipantMaterials: boolean;
  allowParticipantTasks: boolean;
  whiteboardEditMode: 'ALL' | 'SELECTED' | 'HOSTS_ONLY';
  creatorId: string;
  creatorName: string;
  creatorUsername: string | null;
  activeInvitationsCount: number;
  lastActivityAt: string;
  createdAt: string;
}

interface AdminStudyRoomMember {
  memberId: string;
  userId: string;
  role: 'OWNER' | 'MODERATOR' | 'MEMBER';
  status: 'ACTIVE' | 'LEFT' | 'KICKED' | 'BANNED';
  canEditWhiteboard: boolean;
  voiceMutedByMod: boolean;
  bannedReason?: string;
  joinedAt: string;
  lastSeenAt: string;
  displayName: string;
  username: string | null;
  email: string | null;
}

export function AdminStudyRoomManageModal({
  roomId,
  isAdmin,
  onClose,
  onChanged,
}: {
  roomId: string | null;
  isAdmin: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'members' | 'settings'>('members');
  const [room, setRoom] = useState<AdminStudyRoomDetail | null>(null);
  const [members, setMembers] = useState<AdminStudyRoomMember[]>([]);

  // Add member state
  const [addIdentifier, setAddIdentifier] = useState('');
  const [addRole, setAddRole] = useState<'MEMBER' | 'MODERATOR'>('MEMBER');
  const [addingMember, setAddingMember] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Settings form state
  const [name, setName] = useState('');
  const [subjectLabel, setSubjectLabel] = useState('');
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState('es');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [status, setStatus] = useState<'ACTIVE' | 'PAUSED' | 'DISABLED'>('ACTIVE');
  const [maxParticipants, setMaxParticipants] = useState(12);
  const [whiteboardEditMode, setWhiteboardEditMode] = useState<'ALL' | 'SELECTED' | 'HOSTS_ONLY'>('ALL');
  const [lockNewJoins, setLockNewJoins] = useState(false);
  const [allowVoice, setAllowVoice] = useState(true);
  const [allowChallenges, setAllowChallenges] = useState(true);
  const [allowParticipantMaterials, setAllowParticipantMaterials] = useState(true);
  const [allowParticipantTasks, setAllowParticipantTasks] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingRoom, setDeletingRoom] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ room: AdminStudyRoomDetail; members: AdminStudyRoomMember[] }>(
        `/api/admin/study-rooms/${roomId}`
      );
      setRoom(res.room);
      setMembers(Array.isArray(res.members) ? res.members : []);
      setName(res.room.name);
      setSubjectLabel(res.room.subjectLabel);
      setTopic(res.room.topic);
      setDescription(res.room.description);
      setLanguage(res.room.language || 'es');
      setVisibility(res.room.visibility);
      setStatus(res.room.status);
      setMaxParticipants(res.room.maxParticipants);
      setWhiteboardEditMode(res.room.whiteboardEditMode);
      setLockNewJoins(res.room.lockNewJoins);
      setAllowVoice(res.room.allowVoice);
      setAllowChallenges(res.room.allowChallenges);
      setAllowParticipantMaterials(res.room.allowParticipantMaterials);
      setAllowParticipantTasks(res.room.allowParticipantTasks);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar la sala.', 'error');
    } finally {
      setLoading(false);
    }
  }, [roomId, showToast]);

  useEffect(() => {
    if (roomId) {
      setTab('members');
      setConfirmDelete(false);
      void loadDetail();
    } else {
      setRoom(null);
      setMembers([]);
    }
  }, [roomId, loadDetail]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId || !addIdentifier.trim()) return;
    setAddingMember(true);
    try {
      await apiFetch(`/api/admin/study-rooms/${roomId}/members`, {
        method: 'POST',
        body: JSON.stringify({ identifier: addIdentifier.trim(), role: addRole }),
      });
      showToast('Usuario añadido/readmitido en la sala.', 'success');
      setAddIdentifier('');
      await loadDetail();
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo añadir al usuario.', 'error');
    } finally {
      setAddingMember(false);
    }
  };

  const handleMemberAction = async (
    targetUserId: string,
    action: 'readmit' | 'unban' | 'kick' | 'ban' | 'mute_voice' | 'set_role',
    extra: Record<string, unknown> = {}
  ) => {
    if (!roomId) return;
    setBusyUserId(targetUserId);
    try {
      await apiFetch(`/api/admin/study-rooms/${roomId}/members/${targetUserId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action, ...extra }),
      });
      showToast('Participante actualizado.', 'success');
      await loadDetail();
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar al miembro.', 'error');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId) return;
    setSavingSettings(true);
    try {
      await apiFetch(`/api/admin/study-rooms/${roomId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          subjectLabel,
          topic,
          description,
          language,
          visibility,
          status,
          maxParticipants,
          whiteboardEditMode,
          lockNewJoins,
          allowVoice,
          allowChallenges,
          allowParticipantMaterials,
          allowParticipantTasks,
        }),
      });
      showToast('Ajustes de sala guardados.', 'success');
      await loadDetail();
      onChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron guardar los ajustes.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!roomId) return;
    setDeletingRoom(true);
    try {
      await apiFetch(`/api/admin/study-rooms/${roomId}`, { method: 'DELETE' });
      showToast('Sala de estudio eliminada.', 'success');
      onChanged();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar la sala.', 'error');
    } finally {
      setDeletingRoom(false);
    }
  };

  const activeMembers = members.filter((m) => m.status === 'ACTIVE');
  const excludedMembers = members.filter((m) => m.status === 'KICKED' || m.status === 'BANNED');
  const leftMembers = members.filter((m) => m.status === 'LEFT');

  return (
    <Modal
      open={Boolean(roomId)}
      onClose={onClose}
      title={room ? `Gestionar sala: ${room.name}` : 'Gestionar sala de estudio'}
      subtitle={
        room
          ? `Anfitrión: ${room.creatorName} · ${room.visibility} · ${room.status} · Código ${room.slug}`
          : ''
      }
      maxWidthClass="max-w-4xl"
    >
      {loading || !room ? (
        <LoadingState label="Cargando gestión completa de la sala..." />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-5 border-b border-[var(--ms-border-subtle)]" role="tablist">
            {(
              [
                ['members', `Miembros y readmisión (${members.length})`, Users],
                ['settings', 'Configuración y estado', Save],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(id)}
                  className={`relative inline-flex items-center gap-1.5 pb-2.5 pt-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[var(--ms-electric)]'
                      : 'text-[var(--ms-text-muted)] hover:text-[var(--ms-text)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                  {active && (
                    <span className="pointer-events-none absolute left-0 right-0 -bottom-px h-[2px] rounded-full bg-[var(--ms-electric)]" />
                  )}
                </button>
              );
            })}
          </div>

          {tab === 'members' && (
            <div className="space-y-5 text-xs">
              {isAdmin && (
                <form
                  onSubmit={handleAddMember}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end"
                >
                  <div className="flex-1 space-y-1">
                    <label className="block font-semibold text-slate-700 dark:text-slate-200">
                      Añadir o readmitir usuario manualmente (email o @usuario)
                    </label>
                    <input
                      type="text"
                      value={addIdentifier}
                      onChange={(e) => setAddIdentifier(e.target.value)}
                      placeholder="Ej. @maria o maria@correo.com"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                    />
                  </div>
                  <Select
                    label="Rol"
                    value={addRole}
                    onChange={(val) => setAddRole(val as 'MEMBER' | 'MODERATOR')}
                    className="min-w-[140px]"
                    options={[
                      { value: 'MEMBER', label: 'MEMBER' },
                      { value: 'MODERATOR', label: 'MODERATOR' },
                    ]}
                  />
                  <button
                    type="submit"
                    disabled={addingMember || !addIdentifier.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{addingMember ? 'Añadiendo...' : 'Añadir / Admitir'}</span>
                  </button>
                </form>
              )}

              {/* Active members */}
              <div className="space-y-2">
                <h4 className="font-semibold text-slate-900 dark:text-white">
                  Miembros activos ({activeMembers.length}/{room.maxParticipants})
                </h4>
                {activeMembers.length === 0 ? (
                  <p className="text-slate-500">No hay participantes activos en este momento.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                    {activeMembers.map((m) => (
                      <div
                        key={m.memberId}
                        className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {m.displayName}{' '}
                            <span className="font-normal text-slate-500">
                              @{m.username || 'usuario'} · {m.role}
                            </span>
                            {m.voiceMutedByMod && (
                              <span className="ml-2 text-amber-600 font-semibold">· Micro silenciado</span>
                            )}
                          </p>
                          {m.email && <p className="text-[11px] text-slate-400">{m.email}</p>}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {isAdmin && (
                            <Select
                              value={m.role}
                              disabled={busyUserId === m.userId}
                              onChange={(val) =>
                                void handleMemberAction(m.userId, 'set_role', { role: val })
                              }
                              className="min-w-[125px]"
                              options={[
                                { value: 'OWNER', label: 'OWNER' },
                                { value: 'MODERATOR', label: 'MODERATOR' },
                                { value: 'MEMBER', label: 'MEMBER' },
                              ]}
                            />
                          )}
                          <button
                            type="button"
                            disabled={busyUserId === m.userId}
                            onClick={() =>
                              void handleMemberAction(m.userId, 'mute_voice', { muted: !m.voiceMutedByMod })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {m.voiceMutedByMod ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                            <span>{m.voiceMutedByMod ? 'Permitir voz' : 'Silenciar'}</span>
                          </button>
                          {m.role !== 'OWNER' && (
                            <>
                              <button
                                type="button"
                                disabled={busyUserId === m.userId}
                                onClick={() => void handleMemberAction(m.userId, 'kick')}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 px-2 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                              >
                                <VolumeX className="w-3 h-3" />
                                <span>Expulsar</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyUserId === m.userId}
                                onClick={() => void handleMemberAction(m.userId, 'ban')}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-300 dark:border-red-800 px-2 py-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30"
                              >
                                <ShieldAlert className="w-3 h-3" />
                                <span>Vetar</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Kicked & Banned members -> Readmit directly */}
              <div className="space-y-2">
                <h4 className="font-semibold text-rose-700 dark:text-rose-300">
                  Expulsados y vetados ({excludedMembers.length})
                </h4>
                {excludedMembers.length === 0 ? (
                  <p className="text-slate-400">Ningún usuario expulsado ni vetado en esta sala.</p>
                ) : (
                  <div className="divide-y divide-rose-100 dark:divide-rose-900/40 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/15">
                    {excludedMembers.map((m) => (
                      <div
                        key={m.memberId}
                        className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {m.displayName}{' '}
                            <span className="font-normal text-slate-500">@{m.username || 'usuario'}</span>{' '}
                            <span className="ml-1 font-mono text-[10px] uppercase text-rose-700 dark:text-rose-300">
                              [{m.status === 'BANNED' ? 'VETADO' : 'EXPULSADO'}]
                            </span>
                          </p>
                          {m.bannedReason && (
                            <p className="text-[11px] text-slate-500">Motivo: {m.bannedReason}</p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyUserId === m.userId}
                            onClick={() => void handleMemberAction(m.userId, 'readmit')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Readmitir ahora</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyUserId === m.userId}
                            onClick={() => void handleMemberAction(m.userId, 'unban')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Permitir entrar</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Left members */}
              {leftMembers.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-semibold text-slate-600 dark:text-slate-300">
                    Salieron anteriormente ({leftMembers.length})
                  </h4>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                    {leftMembers.map((m) => (
                      <div key={m.memberId} className="p-2.5 flex items-center justify-between gap-2">
                        <span className="text-slate-700 dark:text-slate-300">
                          {m.displayName} (@{m.username || 'usuario'})
                        </span>
                        <button
                          type="button"
                          disabled={busyUserId === m.userId}
                          onClick={() => void handleMemberAction(m.userId, 'readmit')}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Readmitir</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
              {!isAdmin && (
                <p className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3 py-2 text-amber-800 dark:text-amber-200">
                  Como moderador puedes gestionar participantes y pausar/deshabilitar salas, pero la edición de configuración completa requiere rol ADMIN o SUPERADMIN.
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nombre de la sala
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Asignatura / Etiqueta
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={subjectLabel}
                    onChange={(e) => setSubjectLabel(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Tema</label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Idioma</label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Descripción</label>
                <textarea
                  rows={2}
                  disabled={!isAdmin}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Select
                  label="Visibilidad"
                  disabled={!isAdmin}
                  value={visibility}
                  onChange={(val) => setVisibility(val as 'PUBLIC' | 'PRIVATE')}
                  options={[
                    { value: 'PUBLIC', label: 'PUBLIC' },
                    { value: 'PRIVATE', label: 'PRIVATE' },
                  ]}
                />
                <Select
                  label="Estado"
                  disabled={!isAdmin}
                  value={status}
                  onChange={(val) => setStatus(val as 'ACTIVE' | 'PAUSED' | 'DISABLED')}
                  options={[
                    { value: 'ACTIVE', label: 'ACTIVE' },
                    { value: 'PAUSED', label: 'PAUSED' },
                    { value: 'DISABLED', label: 'DISABLED' },
                  ]}
                />
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Aforo máx.</label>
                  <input
                    type="number"
                    min={2}
                    max={50}
                    disabled={!isAdmin}
                    value={maxParticipants}
                    onChange={(e) => setMaxParticipants(Number(e.target.value || 12))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums"
                  />
                </div>
                <Select
                  label="Pizarra"
                  disabled={!isAdmin}
                  value={whiteboardEditMode}
                  onChange={(val) =>
                    setWhiteboardEditMode(val as 'ALL' | 'SELECTED' | 'HOSTS_ONLY')
                  }
                  options={[
                    { value: 'ALL', label: 'Todos' },
                    { value: 'SELECTED', label: 'Seleccionados' },
                    { value: 'HOSTS_ONLY', label: 'Solo anfitrión/mod' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {[
                  { label: 'Bloquear nuevos ingresos (candado)', checked: lockNewJoins, set: setLockNewJoins },
                  { label: 'Permitir chat de voz', checked: allowVoice, set: setAllowVoice },
                  { label: 'Permitir retos colaborativos', checked: allowChallenges, set: setAllowChallenges },
                  {
                    label: 'Permitir subir materiales a participantes',
                    checked: allowParticipantMaterials,
                    set: setAllowParticipantMaterials,
                  },
                  {
                    label: 'Permitir crear tareas a participantes',
                    checked: allowParticipantTasks,
                    set: setAllowParticipantTasks,
                  },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      disabled={!isAdmin}
                      checked={opt.checked}
                      onChange={(e) => opt.set(e.target.checked)}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              {isAdmin && (
                <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800 px-3 py-2 font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Eliminar sala</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deletingRoom}
                          onClick={() => void handleDeleteRoom()}
                          className="rounded-lg bg-red-600 px-3 py-2 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {deletingRoom ? 'Eliminando...' : 'Confirmar borrado definitivo'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2"
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingSettings ? 'Guardando...' : 'Guardar ajustes de sala'}</span>
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </Modal>
  );
}
