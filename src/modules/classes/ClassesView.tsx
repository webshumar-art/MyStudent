import React, { useCallback, useEffect, useState } from 'react';
import { Copy, GraduationCap, KeyRound, Link2, LogOut, Plus, Share2, Trash2, UserMinus, Users } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import { Modal } from '../../components/ui/Modal.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { LoadingState } from '../../components/ui/LoadingState.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { CreatorBadge } from '../../components/creator/CreatorBadge.tsx';
import { ShareResourceModal } from '../../components/ui/ShareResourceModal.tsx';
import { PollsSection } from '../social/PollsSection.tsx';
import { EventsSection } from '../social/EventsSection.tsx';

interface ClassSummary {
  id: string;
  name: string;
  description: string;
  educationLevel: string;
  course: string;
  ownerId: string;
  myRole: string;
  memberCount: number;
  createdAt: string;
}

interface ClassDetail {
  class: ClassSummary;
  myRole: string;
  members: Array<{
    memberId: string;
    role: string;
    joinedAt: string;
    profileId: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    level: number;
    xp: number;
    rankTitle: string;
    course: string;
    creatorRank?: string | null;
  }>;
  invitations: Array<{
    id: string;
    code: string;
    isRevoked: boolean;
    useCount: number;
    createdAt: string;
  }>;
}

export function ClassesView() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [selected, setSelected] = useState<ClassDetail | null>(null);
  const [classSubTab, setClassSubTab] = useState<'info' | 'polls' | 'events'>('info');
  const [shareClassModal, setShareClassModal] = useState<ClassSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [educationLevel, setEducationLevel] = useState(profile?.educationLevel || 'ESO');
  const [course, setCourse] = useState(profile?.course || '');
  const [joinCode, setJoinCode] = useState('');

  const loadClasses = useCallback(async () => {
    try {
      const res = await apiFetch<{ classes: ClassSummary[] }>('/api/classes');
      setClasses(res.classes);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron cargar las clases.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadClassDetail = async (id: string) => {
    try {
      const res = await apiFetch<ClassDetail>(`/api/classes/${id}`);
      setSelected(res);
      setClassSubTab('info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar la clase.', 'error');
    }
  };

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ class: ClassSummary; invitation: { code: string } }>(
        '/api/classes',
        {
          method: 'POST',
          body: JSON.stringify({ name, description, educationLevel, course }),
        }
      );
      showToast(`Clase creada. Código de invitación: ${res.invitation.code}`, 'success');
      setCreateOpen(false);
      setName('');
      setDescription('');
      await loadClasses();
      loadClassDetail(res.class.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la clase.', 'error');
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ class: ClassSummary }>('/api/classes/join', {
        method: 'POST',
        body: JSON.stringify({ code: joinCode.trim().toUpperCase() }),
      });
      showToast(`Te has unido a ${res.class.name}.`, 'success');
      setJoinOpen(false);
      setJoinCode('');
      await loadClasses();
      loadClassDetail(res.class.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Código no válido.', 'error');
    }
  };

  const generateNewCode = async (classId: string) => {
    try {
      await apiFetch(`/api/classes/${classId}/invitations`, { method: 'POST' });
      showToast('Nuevo código generado.', 'success');
      loadClassDetail(classId);
    } catch {
      showToast('No se pudo generar el código.', 'error');
    }
  };

  const revokeCode = async (classId: string, invId: string) => {
    try {
      await apiFetch(`/api/classes/${classId}/invitations/${invId}/revoke`, { method: 'PATCH' });
      showToast('Código revocado.', 'info');
      loadClassDetail(classId);
    } catch {
      showToast('No se pudo revocar el código.', 'error');
    }
  };

  const kickMember = async (classId: string, targetUserId: string) => {
    try {
      await apiFetch(`/api/classes/${classId}/members/${targetUserId}`, { method: 'DELETE' });
      showToast('Miembro expulsado de la clase.', 'info');
      loadClassDetail(classId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo expulsar.', 'error');
    }
  };

  const leaveClass = async (classId: string) => {
    try {
      await apiFetch(`/api/classes/${classId}/leave`, { method: 'POST' });
      showToast('Has salido de la clase.', 'info');
      setSelected(null);
      loadClasses();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo salir.', 'error');
    }
  };

  const deleteClass = async (classId: string) => {
    try {
      await apiFetch(`/api/classes/${classId}`, { method: 'DELETE' });
      showToast('Clase eliminada.', 'info');
      setSelected(null);
      loadClasses();
    } catch {
      showToast('No se pudo eliminar la clase.', 'error');
    }
  };

  if (loading) return <LoadingState rows={4} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Clases académicas
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Crea aulas para tu curso o únete mediante un código de invitación seguro.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setJoinOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Unirse con código</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Crear clase</span>
          </button>
        </div>
      </div>

      {classes.length === 0 ? (
        <EmptyState
          icon={<GraduationCap className="w-5 h-5" />}
          title="No perteneces a ninguna clase todavía"
          description="Crea una clase para compartir con tus compañeros o introduce un código de invitación."
          actionLabel="Unirse con código"
          onAction={() => setJoinOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            {classes.map((cls) => (
              <button
                key={cls.id}
                type="button"
                onClick={() => loadClassDetail(cls.id)}
                className={`w-full text-left rounded-2xl border p-4 transition-colors ${
                  selected?.class.id === cls.id
                    ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="notranslate text-sm font-semibold text-slate-900 dark:text-white" translate="no">
                    {cls.name}
                  </h3>
                  <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                    {cls.myRole === 'OWNER' ? 'Propietario' : 'Miembro'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  <span className="notranslate" translate="no">{cls.educationLevel} · {cls.course}</span> · {cls.memberCount} miembros
                </p>
              </button>
            ))}
          </div>

          <div className="lg:col-span-7">
            {!selected ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
                Selecciona una clase para consultar sus miembros, ranking e invitaciones.
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <div>
                    <h2 className="notranslate text-lg font-bold text-slate-900 dark:text-white" translate="no">
                      {selected.class.name}
                    </h2>
                    <p className="notranslate text-xs text-slate-500" translate="no">
                      {selected.class.educationLevel} · {selected.class.course}
                    </p>
                    {selected.class.description && (
                      <p className="notranslate mt-2 text-sm text-slate-600 dark:text-slate-300" translate="no">
                        {selected.class.description}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShareClassModal(selected.class)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Compartir enlace</span>
                    </button>
                    {selected.myRole === 'OWNER' ? (
                      <button
                        type="button"
                        onClick={() => deleteClass(selected.class.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Eliminar clase</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => leaveClass(selected.class.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Abandonar</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 w-fit">
                  {(
                    [
                      ['info', 'Miembros e invitaciones'],
                      ['polls', 'Encuestas'],
                      ['events', 'Eventos'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setClassSubTab(k)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                        classSubTab === k
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {classSubTab === 'info' && (
                  <>
                    {/* Invitations Manager */}
                    {(selected.myRole === 'OWNER' || selected.myRole === 'ADMIN') && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                            Códigos de invitación
                          </h3>
                          <button
                            type="button"
                            onClick={() => generateNewCode(selected.class.id)}
                            className="text-xs font-medium text-blue-600 hover:underline"
                          >
                            Generar nuevo código
                          </button>
                        </div>
                        <div className="space-y-2">
                          {selected.invitations.map((inv) => (
                            <div
                              key={inv.id}
                              className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs"
                            >
                              <div className="flex items-center gap-3">
                                <span
                                  className={`font-mono font-semibold ${
                                    inv.isRevoked ? 'line-through text-slate-400' : 'text-slate-900 dark:text-white'
                                  }`}
                                >
                                  {inv.code}
                                </span>
                                <span className="text-slate-400 tabular-nums">
                                  Usos: {inv.useCount}
                                </span>
                                {inv.isRevoked && <span className="text-red-500">Revocado</span>}
                              </div>
                              {!inv.isRevoked && (
                                <div className="flex items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const url = `${window.location.origin}/?invite=${encodeURIComponent(
                                        inv.code
                                      )}`;
                                      navigator.clipboard.writeText(url);
                                      showToast('Enlace directo copiado.', 'success');
                                    }}
                                    className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                                    title="Copiar enlace directo"
                                  >
                                    <Link2 className="w-3.5 h-3.5" />
                                    <span>Enlace</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(inv.code);
                                      showToast('Código copiado.', 'success');
                                    }}
                                    className="text-slate-500 hover:text-slate-900 dark:hover:text-white"
                                    title="Copiar código"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => revokeCode(selected.class.id, inv.id)}
                                    className="text-red-500 hover:underline"
                                  >
                                    Revocar
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Members */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-slate-500" />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Miembros ({selected.members.length})
                        </h3>
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {selected.members.map((m) => (
                          <div key={m.memberId} className="py-2.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar name={m.displayName} src={m.avatarUrl} size="md" />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <p className="notranslate text-sm font-medium text-slate-900 dark:text-white truncate" translate="no">
                                    {m.displayName}
                                  </p>
                                  <CreatorBadge rank={m.creatorRank} size="xs" />
                                </div>
                                <p className="text-xs text-slate-500">
                                  <span className="notranslate" translate="no">@{m.username}</span> · Nivel {m.level} ·{' '}
                                  <span className="font-mono tabular-nums">{m.xp} XP</span>
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs text-slate-400">
                                {m.role === 'OWNER' ? 'Propietario' : 'Estudiante'}
                              </span>
                              {(selected.myRole === 'OWNER' || selected.myRole === 'ADMIN') &&
                                m.role !== 'OWNER' &&
                                m.profileId !== profile?.id && (
                                  <button
                                    type="button"
                                    onClick={() => kickMember(selected.class.id, m.profileId)}
                                    title="Expulsar miembro"
                                    className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                                  >
                                    <UserMinus className="w-4 h-4" />
                                  </button>
                                )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {classSubTab === 'polls' && (
                  <PollsSection fixedScopeType="CLASS" fixedScopeId={selected.class.id} />
                )}

                {classSubTab === 'events' && (
                  <EventsSection fixedScopeType="CLASS" fixedScopeId={selected.class.id} />
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Crear nueva clase">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Nombre de la clase</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="4º ESO B · Ciencias"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Nivel educativo</label>
              <input
                type="text"
                required
                value={educationLevel}
                onChange={(e) => setEducationLevel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Curso</label>
              <input
                type="text"
                required
                value={course}
                onChange={(e) => setCourse(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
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
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Crear clase
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={joinOpen} onClose={() => setJoinOpen(false)} title="Unirse a una clase">
        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Código de invitación</label>
            <input
              type="text"
              required
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="CLS-A1B2C3"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono uppercase"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setJoinOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Unirse
            </button>
          </div>
        </form>
      </Modal>
      {shareClassModal && (
        <ShareResourceModal
          open={Boolean(shareClassModal)}
          onClose={() => setShareClassModal(null)}
          resourceType="CLASS"
          resourceId={shareClassModal.id}
          resourceTitle={shareClassModal.name}
        />
      )}
    </div>
  );
}
